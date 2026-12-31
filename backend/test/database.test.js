import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Pool } from 'pg';
import { bootstrapDatabase, cleanupLocalData, database, resetDatabase } from '../dist/database.js';
import { DEFAULT_GENERAL_SETTINGS } from '../dist/settings.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test('database bootstrap is repeatable and enforces core relationships', {
  skip: !testDatabaseUrl && 'Set TEST_DATABASE_URL to run PostgreSQL integration tests.',
}, async () => {
  const adminPool = new Pool({ connectionString: testDatabaseUrl });
  const schemaName = `bootstrap_test_${randomUUID().replaceAll('-', '')}`;
  const upgradeSchemaName = `bootstrap_upgrade_${randomUUID().replaceAll('-', '')}`;
  let testPool;
  let upgradePool;

  try {
    await adminPool.query(`CREATE SCHEMA "${schemaName}"`);
    testPool = new Pool({
      connectionString: testDatabaseUrl,
      options: `-c search_path=${schemaName},public`,
    });

    await bootstrapDatabase(testPool);
    const initializedTables = await testPool.query(
      `
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = $1
      `,
      [schemaName],
    );
    assert.deepEqual(
      initializedTables.rows.map((row) => row.table_name).sort(),
      [
        'checkout_routes',
        'general_settings',
        'persons',
        'schema_migrations',
        'teams',
        'tournament_board_clients',
        'tournament_entries',
        'tournament_entry_members',
        'tournament_match_entry_results',
        'tournament_match_game_states',
        'tournament_match_participants',
        'tournament_match_results',
        'tournament_match_statistics',
        'tournament_match_visits',
        'tournament_matches',
        'tournament_phase_entries',
        'tournament_phase_groups',
        'tournament_phase_rules',
        'tournament_phases',
        'tournaments',
      ].sort(),
    );
    const checkoutRouteCount = await testPool.query(
      'SELECT count(*)::integer AS count FROM checkout_routes',
    );
    assert.equal(checkoutRouteCount.rows[0].count, 168);
    const maximumCheckout = await testPool.query(
      'SELECT route FROM checkout_routes WHERE score = 170 AND darts_required = 3',
    );
    assert.deepEqual(maximumCheckout.rows[0].route, ['T20', 'T20', 'BULL']);
    const defaultSettings = await testPool.query('SELECT settings FROM general_settings WHERE id = 1');
    assert.equal(defaultSettings.rows[0].settings.rules.groupPhase.startingScore, 301);
    assert.equal(defaultSettings.rows[0].settings.rules.luckyLosers.legsToWin, 3);
    assert.equal(defaultSettings.rows[0].settings.rules.endRound.legsToWin, 3);
    assert.equal(defaultSettings.rows[0].settings.rules.endRoundSemifinal.startingScore, 501);
    assert.equal(defaultSettings.rows[0].settings.rules.endRoundSemifinal.legsToWin, 3);
    assert.equal(defaultSettings.rows[0].settings.rules.endRoundFinal.legsToWin, 4);
    await testPool.query(
      'UPDATE general_settings SET settings = $1::jsonb WHERE id = 1',
      [JSON.stringify({ custom: true })],
    );
    const tournamentColumns = await testPool.query(
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'tournaments'
      `,
      [schemaName],
    );
    const tournamentColumnNames = tournamentColumns.rows.map((row) => row.column_name);
    assert.ok(tournamentColumnNames.includes('winner_tournament_entry_id'));
    assert.ok(tournamentColumnNames.includes('participation_fee_enabled'));
    assert.ok(!tournamentColumnNames.includes('description'));

    const tournamentResult = await testPool.query(
      `INSERT INTO tournaments (name) VALUES ('Bootstrap test') RETURNING id, participation_fee_enabled`,
    );
    const tournamentId = tournamentResult.rows[0].id;
    assert.equal(tournamentResult.rows[0].participation_fee_enabled, true);

    const personResult = await testPool.query(`
      INSERT INTO persons (first_name, last_name, gender)
      VALUES ('Alex', 'One', 'm'), ('Sam', 'Two', 'w'), ('Lee', 'Three', 'm')
      RETURNING id
    `);
    const [personOne, personTwo, personThree] = personResult.rows.map((row) => row.id).sort();

    const teamResult = await testPool.query(
      `
        INSERT INTO teams (name, member_low_person_id, member_high_person_id)
        VALUES ('Alex | Sam', $1, $2)
        RETURNING id
      `,
      [personOne, personTwo],
    );
    const teamId = teamResult.rows[0].id;

    await assert.rejects(
      testPool.query(
        `
          INSERT INTO teams (name, member_low_person_id, member_high_person_id)
          VALUES ('Duplicate pair', $1, $2)
        `,
        [personOne, personTwo],
      ),
      { code: '23505' },
    );

    await assert.rejects(
      testPool.query(
        `
          INSERT INTO teams (name, member_low_person_id, member_high_person_id)
          VALUES (' alex | sam ', $1, $2)
        `,
        [personOne, personThree],
      ),
      { code: '23505' },
    );

    const entryResult = await testPool.query(
      `
        INSERT INTO tournament_entries (tournament_id, team_id)
        VALUES ($1, $2)
        RETURNING id
      `,
      [tournamentId, teamId],
    );
    const entryId = entryResult.rows[0].id;
    const membership = await testPool.query(
      'SELECT person_id FROM tournament_entry_members WHERE tournament_entry_id = $1 ORDER BY person_id',
      [entryId],
    );
    assert.equal(membership.rows.length, 2);
    await testPool.query(
      'UPDATE tournament_entry_members SET participation_fee_paid = true WHERE tournament_entry_id = $1 AND person_id = $2',
      [entryId, membership.rows[0].person_id],
    );
    await testPool.query(
      'UPDATE tournaments SET winner_tournament_entry_id = $1 WHERE id = $2',
      [entryId, tournamentId],
    );

    const phaseResult = await testPool.query(
      `
        INSERT INTO tournament_phases (tournament_id, phase_type, name, phase_order)
        VALUES ($1, 'group', 'Group stage', 1)
        RETURNING id
      `,
      [tournamentId],
    );
    const phaseId = phaseResult.rows[0].id;
    await testPool.query(
      `
        INSERT INTO tournament_phase_entries (tournament_id, phase_id, tournament_entry_id)
        VALUES ($1, $2, $3)
      `,
      [tournamentId, phaseId, entryId],
    );
    await testPool.query(
      `
        INSERT INTO tournament_phase_rules
          (phase_id, sets_to_win, legs_to_win, starting_score, start_rule, checkout_rule, bull_out_rule)
        VALUES ($1, 1, 3, 501, 'single_in', 'double_out', 'classic')
      `,
      [phaseId],
    );

    const matchResult = await testPool.query(
      `
        INSERT INTO tournament_matches (tournament_id, phase_id, round_number, match_number)
        VALUES ($1, $2, 1, 1)
        RETURNING id
      `,
      [tournamentId, phaseId],
    );
    const matchId = matchResult.rows[0].id;
    await testPool.query(
      `
        INSERT INTO tournament_match_participants
          (tournament_id, phase_id, match_id, tournament_entry_id, slot)
        VALUES ($1, $2, $3, $4, 1)
      `,
      [tournamentId, phaseId, matchId, entryId],
    );

    await assert.rejects(
      testPool.query(
        `
          INSERT INTO tournament_match_participants
            (tournament_id, phase_id, match_id, tournament_entry_id, slot)
          VALUES ($1, $2, $3, $4, 2)
        `,
        [randomUUID(), phaseId, matchId, randomUUID()],
      ),
      { code: '23503' },
    );

    await testPool.query(
      `
        INSERT INTO tournament_match_results (match_id, tournament_entry_id)
        VALUES ($1, $2)
      `,
      [matchId, entryId],
    );
    await testPool.query(
      `
        INSERT INTO tournament_match_entry_results
          (match_id, tournament_entry_id, sets_won, legs_won)
        VALUES ($1, $2, 1, 3)
      `,
      [matchId, entryId],
    );

    await testPool.query(
      `UPDATE tournament_matches SET status = 'completed', started_at = now(), completed_at = now() WHERE id = $1`,
      [matchId],
    );
    const oldTournament = await testPool.query(
      `
        INSERT INTO tournaments (name, tournament_date, status)
        VALUES ('Old unstarted tournament', CURRENT_DATE - INTERVAL '1 day', 'draft')
        RETURNING id
      `,
    );
    await testPool.query(
      'INSERT INTO tournament_entries (tournament_id, person_id) VALUES ($1, $2)',
      [oldTournament.rows[0].id, personThree],
    );
    const unusedPersons = await testPool.query(`
      INSERT INTO persons (first_name, last_name, gender)
      VALUES ('Unused One', 'Test', 'm'), ('Unused Two', 'Test', 'w')
      RETURNING id
    `);
    const [unusedPersonOne, unusedPersonTwo] = unusedPersons.rows.map((row) => row.id).sort();
    await testPool.query(
      `
        INSERT INTO teams (name, member_low_person_id, member_high_person_id)
        VALUES ('Unused team', $1, $2)
      `,
      [unusedPersonOne, unusedPersonTwo],
    );
    assert.deepEqual(await cleanupLocalData(testPool), {
      deletedTournaments: 1,
      deletedTeams: 1,
      deletedPersons: 3,
    });
    const preservedParticipants = await testPool.query(
      'SELECT id FROM persons WHERE id = ANY($1::uuid[]) ORDER BY id',
      [[personOne, personTwo]],
    );
    assert.equal(preservedParticipants.rows.length, 2);
    const remainingOldTournament = await testPool.query(
      'SELECT id FROM tournaments WHERE id = $1',
      [oldTournament.rows[0].id],
    );
    assert.equal(remainingOldTournament.rows.length, 0);

    await testPool.query(
      `
        INSERT INTO tournament_board_clients (tournament_id, client_secret_hash, board_number)
        VALUES ($1, 'test-hash', 1)
      `,
      [tournamentId],
    );
    await assert.rejects(
      testPool.query(
        `
          INSERT INTO tournament_board_clients
            (tournament_id, client_secret_hash, board_number)
          VALUES ($1, 'other-test-hash', 1)
        `,
        [tournamentId],
      ),
      { code: '23505' },
    );

    await testPool.query('UPDATE tournaments SET client_active = true WHERE id = $1', [tournamentId]);
    await bootstrapDatabase(testPool);
    const persistedSettings = await testPool.query('SELECT settings FROM general_settings WHERE id = 1');
    assert.deepEqual(persistedSettings.rows[0].settings, { custom: true });
    await testPool.query(
      'UPDATE tournaments SET participation_fee_enabled = false, dartboard_count = 0 WHERE id = $1',
      [tournamentId],
    );
    await testPool.query(
      'ALTER TABLE tournaments ALTER COLUMN participation_fee_enabled SET DEFAULT false',
    );
    await bootstrapDatabase(testPool);
    const persistedTournament = await testPool.query(
      'SELECT name, dartboard_count, winner_tournament_entry_id, participation_fee_enabled, client_active FROM tournaments WHERE id = $1',
      [tournamentId],
    );
    assert.deepEqual(persistedTournament.rows, [{
      name: 'Bootstrap test',
      dartboard_count: 0,
      winner_tournament_entry_id: entryId,
      participation_fee_enabled: false,
      client_active: true,
    }]);
    const newTournament = await testPool.query(
      `INSERT INTO tournaments (name) VALUES ('Default fee setting test') RETURNING participation_fee_enabled, dartboard_count`,
    );
    assert.equal(newTournament.rows[0].participation_fee_enabled, true);
    assert.equal(newTournament.rows[0].dartboard_count, 1);
    const persistedFee = await testPool.query(
      'SELECT participation_fee_paid FROM tournament_entry_members WHERE tournament_entry_id = $1 AND person_id = $2',
      [entryId, membership.rows[0].person_id],
    );
    assert.equal(persistedFee.rows[0].participation_fee_paid, true);

    await resetDatabase(testPool);
    const remainingTournaments = await testPool.query('SELECT count(*)::integer AS count FROM tournaments');
    const remainingPersons = await testPool.query('SELECT count(*)::integer AS count FROM persons');
    assert.equal(remainingTournaments.rows[0].count, 0);
    assert.equal(remainingPersons.rows[0].count, 0);

    await testPool.query(`INSERT INTO tournaments (name) VALUES ('Reset test')`);
    await testPool.query(`INSERT INTO persons (first_name, last_name, gender) VALUES ('Reset', 'Player', 'm')`);
    await testPool.query('UPDATE general_settings SET settings = $1::jsonb WHERE id = 1', [JSON.stringify({ custom: true })]);
    await testPool.query("UPDATE checkout_routes SET route = '[\"S20\",\"T20\",\"BULL\"]'::jsonb WHERE score = 170 AND darts_required = 3");
    const migrationsBeforeReset = await testPool.query('SELECT count(*)::integer AS count FROM schema_migrations');
    await testPool.query(`
      CREATE FUNCTION reject_reset_settings() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'Reset test failure'; END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER reject_reset_settings BEFORE INSERT ON general_settings
      FOR EACH ROW EXECUTE FUNCTION reject_reset_settings();
    `);
    await assert.rejects(resetDatabase(testPool), /Reset test failure/);
    assert.equal((await testPool.query('SELECT count(*)::integer AS count FROM tournaments')).rows[0].count, 1);
    assert.equal((await testPool.query('SELECT count(*)::integer AS count FROM persons')).rows[0].count, 1);
    assert.deepEqual((await testPool.query('SELECT settings FROM general_settings WHERE id = 1')).rows[0].settings, { custom: true });
    await testPool.query('DROP TRIGGER reject_reset_settings ON general_settings');
    await resetDatabase(testPool);
    assert.equal((await testPool.query('SELECT count(*)::integer AS count FROM tournaments')).rows[0].count, 0);
    assert.equal((await testPool.query('SELECT count(*)::integer AS count FROM persons')).rows[0].count, 0);
    assert.deepEqual((await testPool.query('SELECT settings FROM general_settings WHERE id = 1')).rows[0].settings, DEFAULT_GENERAL_SETTINGS);
    assert.deepEqual((await testPool.query('SELECT route FROM checkout_routes WHERE score = 170 AND darts_required = 3')).rows[0].route, ['T20', 'T20', 'BULL']);
    assert.equal((await testPool.query('SELECT count(*)::integer AS count FROM schema_migrations')).rows[0].count, migrationsBeforeReset.rows[0].count);

    await adminPool.query(`CREATE SCHEMA "${upgradeSchemaName}"`);
    upgradePool = new Pool({
      connectionString: testDatabaseUrl,
      options: `-c search_path=${upgradeSchemaName},public`,
    });
    const existingSettings = structuredClone(DEFAULT_GENERAL_SETTINGS);
    delete existingSettings.clientTimeouts;
    delete existingSettings.broadcasting;
    existingSettings.timings.baseMinutesPerLeg = 8;
    existingSettings.rules.luckyLosers.legsToWin = 2;
    existingSettings.rules.endRound.legsToWin = 2;
    existingSettings.rules.endRoundSemifinal.startingScore = 301;
    existingSettings.rules.endRoundSemifinal.legsToWin = 2;
    existingSettings.rules.endRoundFinal.legsToWin = 2;
    await upgradePool.query(`
      CREATE TABLE general_settings (
        id SMALLINT PRIMARY KEY,
        settings JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await upgradePool.query(
      'INSERT INTO general_settings (id, settings) VALUES (1, $1::jsonb)',
      [JSON.stringify(existingSettings)],
    );
    await upgradePool.query(`
      CREATE TABLE tournaments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        tournament_date DATE,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        participation_fee_enabled BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const existingTournament = await upgradePool.query(
      `INSERT INTO tournaments (name) VALUES ('Existing tournament') RETURNING id`,
    );
    await bootstrapDatabase(upgradePool);
    const upgradedTournament = await upgradePool.query(
      'SELECT name, dartboard_count, participation_fee_enabled FROM tournaments WHERE id = $1',
      [existingTournament.rows[0].id],
    );
    assert.deepEqual(upgradedTournament.rows, [
      { name: 'Existing tournament', dartboard_count: 0, participation_fee_enabled: false },
    ]);
    const newUpgradedTournament = await upgradePool.query(
      `INSERT INTO tournaments (name) VALUES ('New tournament') RETURNING dartboard_count`,
    );
    assert.equal(newUpgradedTournament.rows[0].dartboard_count, 1);
    const migratedSettings = await upgradePool.query('SELECT settings FROM general_settings WHERE id = 1');
    assert.deepEqual(migratedSettings.rows[0].settings.clientTimeouts, { offlineMinutes: 5, reservationMinutes: 15 });
    assert.deepEqual(migratedSettings.rows[0].settings.broadcasting, { slideDurationSeconds: 10 });
    assert.equal(migratedSettings.rows[0].settings.timings.baseMinutesPerLeg, 8);
    assert.equal(migratedSettings.rows[0].settings.rules.luckyLosers.legsToWin, 3);
    assert.equal(migratedSettings.rows[0].settings.rules.endRound.legsToWin, 3);
    assert.equal(migratedSettings.rows[0].settings.rules.endRoundSemifinal.startingScore, 501);
    assert.equal(migratedSettings.rows[0].settings.rules.endRoundSemifinal.legsToWin, 3);
    assert.equal(migratedSettings.rows[0].settings.rules.endRoundFinal.legsToWin, 4);
    assert.equal(migratedSettings.rows[0].settings.rules.groupPhase.legsToWin, 2);
    const upgradeDefault = await upgradePool.query(
      `SELECT column_default FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'tournaments' AND column_name = 'participation_fee_enabled'`,
      [upgradeSchemaName],
    );
    assert.equal(upgradeDefault.rows[0].column_default, 'true');
    const oldDescription = await upgradePool.query(
      `
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'tournaments' AND column_name = 'description'
      `,
      [upgradeSchemaName],
    );
    assert.equal(oldDescription.rows.length, 0);
  } finally {
    if (testPool) {
      await testPool.end();
    }

    if (upgradePool) {
      await upgradePool.end();
    }

    await adminPool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await adminPool.query(`DROP SCHEMA IF EXISTS "${upgradeSchemaName}" CASCADE`);
    await adminPool.end();
    await database.end();
  }
});
