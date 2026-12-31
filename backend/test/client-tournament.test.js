import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { Pool } from 'pg';

const databaseUrl = process.env.TEST_DATABASE_URL;

test('active client tournament is persistent, unique, and protected during play', {
  skip: !databaseUrl && 'Set TEST_DATABASE_URL to run PostgreSQL integration tests.',
}, async () => {
  const admin = new Pool({ connectionString: databaseUrl });
  const schema = `client_tournament_${randomUUID().replaceAll('-', '')}`;
  let child;
  let listener;
  let output = '';
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(databaseUrl);
    url.searchParams.set('options', `-c search_path=${schema},public`);
    listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const port = listener.address().port;
    await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    listener = null;
    const base = `http://127.0.0.1:${port}`;
    const startBackend = async () => {
      child = spawn(process.execPath, ['dist/index.js'], {
        env: { ...process.env, DATABASE_URL: url.toString(), PORT: String(port), NODE_ENV: 'test' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout.on('data', (data) => { output += data; });
      child.stderr.on('data', (data) => { output += data; });
      let ready = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (child.exitCode !== null) break;
        try {
          if ((await fetch(`${base}/api/ready`)).ok) {
            ready = true;
            break;
          }
        } catch {
          // The server may not have started listening yet.
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(ready, `Backend did not start: ${output}`);
    };
    await startBackend();
    const request = async (path, method, body) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, ...(await response.json()) };
    };
    assert.equal((await request('/api/client/tournament', 'GET')).data, null);
    assert.equal((await request('/api/client/session', 'POST', {})).data, null);
    const first = (await request('/api/tournaments', 'POST', { name: 'First' })).data;
    const second = (await request('/api/tournaments', 'POST', { name: 'Second' })).data;
    assert.equal(first.dartboard_count, 1);
    assert.equal(second.dartboard_count, 1);
    const activationPath = (id) => `/api/tournaments/${id}/client-activation`;
    const results = await Promise.all([
      request(activationPath(first.id), 'PUT'),
      request(activationPath(second.id), 'PUT'),
    ]);
    assert.ok(results.every((result) => result.status === 200 && result.data.activated));
    const active = await request('/api/client/tournament', 'GET');
    assert.ok([first.id, second.id].includes(active.data.id));
    assert.equal((await admin.query(`SELECT count(*)::int AS count FROM "${schema}".tournaments WHERE client_active`)).rows[0].count, 1);
    assert.equal((await request(activationPath(first.id), 'PUT')).data.activated, true);
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);
    const broadcastPath = `/api/tournaments/${first.id}/broadcast`;
    assert.equal((await request(broadcastPath, 'PATCH', { option: 'broadcastNextMatches', enabled: false })).status, 200);
    assert.equal((await request(broadcastPath, 'PATCH', { option: 'broadcastWinnerPresentation', enabled: false })).status, 200);
    assert.equal((await request(broadcastPath, 'PATCH', { option: 'unknown', enabled: true })).status, 400);
    assert.equal((await request(broadcastPath, 'PATCH', {
      drawOpened: true, preview: { groupPhaseEnabled: true, groupCount: 3 },
    })).status, 200);
    const broadcast = (await request('/api/broadcast/tournament', 'GET')).data;
    assert.equal(broadcast.broadcast_options.broadcastNextMatches, false);
    assert.equal(broadcast.broadcast_options.broadcastWinnerPresentation, false);
    assert.equal(broadcast.broadcast_draw_opened, true);
    assert.deepEqual(broadcast.broadcast_draw_preview, { groupPhaseEnabled: true, groupCount: 3 });

    const frontendOpen = async (open) => {
      assert.equal((await request(`/api/tournaments/${second.id}/frontend-open`, 'PUT', { open })).status, 200);
      return (await request('/api/broadcast/tournament', 'GET')).data.id;
    };
    const setSecondStatus = (status) => admin.query(`UPDATE "${schema}".tournaments SET status = $2 WHERE id = $1`, [second.id, status]);
    await setSecondStatus('finished');
    assert.equal(await frontendOpen(true), second.id);
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);
    assert.equal(await frontendOpen(false), first.id);
    await setSecondStatus('draft');

    const boardPath = `/api/tournaments/${first.id}/boards`;
    assert.equal((await request(boardPath, 'PUT', { count: 0 })).status, 422);
    const defaultSettings = (await request('/api/settings', 'GET')).data;
    const customSettings = {
      ...defaultSettings,
      clientTimeouts: { offlineMinutes: 2, reservationMinutes: 4 },
      broadcasting: { slideDurationSeconds: 23 },
    };
    assert.deepEqual((await request('/api/settings', 'PUT', customSettings)).data, customSettings);
    const initialClient = await request('/api/client/session', 'POST', {});
    assert.equal(initialClient.status, 201);
    assert.equal(initialClient.data.boardNumber, 1);
    const reservationSeconds = async (board) => (await admin.query(
      `SELECT extract(epoch FROM reservation_expires_at - last_heartbeat_at)::int AS seconds
       FROM "${schema}".tournament_board_clients
       WHERE tournament_id = $1 AND board_number = $2 AND revoked_at IS NULL`,
      [first.id, board],
    )).rows[0].seconds;
    assert.equal(await reservationSeconds(1), 240);
    assert.equal((await request('/api/settings', 'PUT', defaultSettings)).status, 200);
    assert.equal(await reservationSeconds(1), 240);
    assert.equal((await request('/api/client/session', 'POST', {})).code, 'NO_BOARD_AVAILABLE');
    const initialConnections = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    assert.equal((await request(`/api/tournaments/${first.id}/clients/${initialConnections[0].clientId}`, 'DELETE')).status, 200);
    assert.equal((await request(boardPath, 'PUT', { count: 2 })).status, 200);
    assert.equal((await request(`/api/tournaments/${first.id}`, 'GET')).data.dartboard_count, 2);
    const session = async (cookie, body = {}, extraHeaders = {}) => {
      const response = await fetch(`${base}/api/client/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
        body: JSON.stringify(body),
      });
      return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
    };
    const attempts = await Promise.all(Array.from({ length: 5 }, () => session()));
    const assigned = attempts.filter((result) => result.status === 201);
    assert.equal(assigned.length, 2);
    assert.deepEqual(assigned.map((result) => result.body.data.boardNumber).sort(), [1, 2]);
    assert.ok(attempts.filter((result) => result.status === 409).every((result) => result.body.code === 'NO_BOARD_AVAILABLE'));
    for (const result of assigned) {
      assert.match(result.cookie, /Max-Age=86400/);
      assert.match(result.cookie, /HttpOnly/);
      assert.match(result.cookie, /SameSite=Strict/);
      assert.match(result.cookie, /Path=\//);
      assert.doesNotMatch(result.cookie, /Secure/);
    }
    const firstCookie = assigned[0].cookie.split(';')[0];
    const secondCookie = assigned[1].cookie.split(';')[0];
    const storedHashes = await admin.query(
      `SELECT client_secret_hash FROM "${schema}".tournament_board_clients WHERE tournament_id = $1`,
      [first.id],
    );
    assert.ok(storedHashes.rows.every((row) => row.client_secret_hash !== firstCookie.split('=')[1]));
    const firstBoard = assigned[0].body.data.boardNumber;
    assert.equal(await reservationSeconds(firstBoard), 900);
    assert.equal((await request('/api/settings', 'PUT', customSettings)).status, 200);
    await admin.query(
      `UPDATE "${schema}".tournament_board_clients
       SET last_heartbeat_at = now() - interval '3 minutes'
       WHERE tournament_id = $1 AND board_number = $2 AND revoked_at IS NULL`,
      [first.id, firstBoard],
    );
    const timedOut = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    assert.equal(timedOut.find((client) => client.boardNumber === firstBoard).online, false);
    const heartbeat = await session(firstCookie);
    assert.equal(heartbeat.body.data.boardNumber, firstBoard);
    assert.equal(await reservationSeconds(firstBoard), 240);
    const onlineAgain = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    assert.equal(onlineAgain.find((client) => client.boardNumber === firstBoard).online, true);
    assert.equal((await request('/api/settings', 'PUT', defaultSettings)).status, 200);
    await session(firstCookie);
    assert.match(heartbeat.cookie, /Max-Age=86400/);
    child.kill();
    await once(child, 'exit');
    await startBackend();
    const restoredBroadcast = (await request('/api/broadcast/tournament', 'GET')).data;
    assert.equal(restoredBroadcast.broadcast_options.broadcastNextMatches, false);
    assert.equal(restoredBroadcast.broadcast_options.broadcastWinnerPresentation, false);
    assert.equal(restoredBroadcast.broadcast_draw_opened, true);
    assert.equal((await session(firstCookie)).body.data.boardNumber, firstBoard);
    assert.equal((await request(boardPath, 'PUT', { count: 1 })).code, 'BOARD_IN_USE');

    const clientRequest = async (path, method, body, cookie = firstCookie) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, ...(await response.json()) };
    };
    assert.equal((await clientRequest('/api/client/registration-options', 'GET', null, '')).status, 401);
    assert.equal((await clientRequest('/api/client/participants', 'POST', {
      newPerson: { firstName: 'No', lastName: 'Token', gender: 'm' },
    }, '')).status, 401);
    const ada = (await request('/api/persons', 'POST', { firstName: 'Ada', lastName: 'Test', nickname: 'A', gender: 'w' })).data;
    const bea = (await request('/api/persons', 'POST', { firstName: 'Bea', lastName: 'Test', gender: 'w' })).data;
    const dana = (await request('/api/persons', 'POST', { firstName: 'Dana', lastName: 'Test', gender: 'w' })).data;
    const team = (await request('/api/teams', 'POST', { name: 'Bestehendes Team', personIds: [ada.id, bea.id] })).data;
    assert.equal((await request('/api/tournament-participants', 'POST', { tournamentId: first.id, personId: dana.id })).status, 201);
    assert.equal((await clientRequest('/api/client/participants', 'POST', { personId: ada.id, tournamentId: second.id })).status, 201);
    const broadcastEntries = (await request(`/api/tournaments/${first.id}/entries`, 'GET')).data;
    assert.equal(broadcastEntries.find((entry) => entry.person_id === ada.id).person_nickname, 'A');
    let options = (await clientRequest('/api/client/registration-options', 'GET')).data;
    assert.equal(options.persons.find((person) => person.id === ada.id).registered, true);
    assert.equal(options.persons.find((person) => person.id === bea.id).registered, false);
    assert.equal(options.persons.find((person) => person.id === dana.id).registered, true);
    assert.deepEqual(options.entries.map((entry) => entry.members[0].first_name).sort(), ['Ada', 'Dana']);
    assert.equal((await clientRequest('/api/client/participants', 'POST', { personId: ada.id })).status, 409);
    assert.equal((await clientRequest('/api/client/participants', 'POST', { personId: bea.id })).status, 201);
    const merged = await clientRequest('/api/client/participants', 'POST', {
      personId: bea.id, teamPartnerId: ada.id, teamName: 'Unerlaubte Umbenennung',
    });
    assert.equal(merged.status, 201);
    assert.equal(merged.data.team.id, team.id);
    assert.equal(merged.data.team.name, 'Bestehendes Team');
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM "${schema}".tournament_entries WHERE tournament_id = $1`, [first.id])).rows[0].n, 2);
    options = (await clientRequest('/api/client/registration-options', 'GET')).data;
    assert.ok(!options.persons.some((person) => person.id === ada.id || person.id === bea.id));
    assert.equal(options.entries[0].team_name, 'Bestehendes Team');
    assert.deepEqual(options.entries[0].members.map((person) => person.first_name), ['Ada', 'Bea']);
    const createdTeam = await clientRequest('/api/client/participants', 'POST', {
      newPerson: { firstName: 'Chris', lastName: 'Test', gender: 'm' },
      teamPartnerId: dana.id, teamName: 'Manipuliert',
    });
    assert.equal(createdTeam.data.team.name, 'Chris | Dana');
    assert.equal((await clientRequest('/api/client/participants', 'POST', {
      newPerson: { firstName: '', lastName: 'Test', gender: 'm' },
    })).status, 400);

    const seedConnection = await admin.connect();
    try {
      await seedConnection.query('BEGIN');
      await seedConnection.query(`SET LOCAL search_path TO "${schema}", public`);
      await seedConnection.query(
        `WITH people AS (
           INSERT INTO persons (first_name, last_name, gender)
           SELECT 'Seed' || i, 'Test', 'm' FROM generate_series(1, 253) AS i RETURNING id
         )
         INSERT INTO tournament_entries (tournament_id, person_id)
         SELECT $1, id FROM people`,
        [first.id],
      );
      await seedConnection.query('COMMIT');
    } finally {
      seedConnection.release();
    }
    const boundary = await Promise.all(['One', 'Two'].map((name) =>
      clientRequest('/api/client/participants', 'POST', {
        newPerson: { firstName: name, lastName: 'Boundary', gender: 'm' },
      }),
    ));
    assert.deepEqual(boundary.map((result) => result.status).sort(), [201, 409]);
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM "${schema}".tournament_entries WHERE tournament_id = $1`, [first.id])).rows[0].n, 256);
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM "${schema}".persons WHERE last_name = 'Boundary'`)).rows[0].n, 1);
    const spare = (await request('/api/persons', 'POST', { firstName: 'Extra', lastName: 'Test', gender: 'm' })).data;
    assert.equal((await request('/api/tournament-entries', 'POST', { tournamentId: first.id, personId: spare.id })).status, 409);
    const seed = (await admin.query(`SELECT id FROM "${schema}".persons WHERE first_name = 'Seed1'`)).rows[0].id;
    assert.equal((await clientRequest('/api/client/participants', 'POST', { personId: spare.id, teamPartnerId: seed })).status, 201);
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM "${schema}".tournament_entries WHERE tournament_id = $1`, [first.id])).rows[0].n, 256);

    const startLock = await admin.connect();
    try {
      await startLock.query('BEGIN');
      await startLock.query(`UPDATE "${schema}".tournaments SET status = 'running' WHERE id = $1`, [first.id]);
      const pending = clientRequest('/api/client/participants', 'POST', {
        newPerson: { firstName: 'Too late', lastName: 'Test', gender: 'm' },
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      await startLock.query('COMMIT');
      assert.equal((await pending).code, 'TOURNAMENT_STARTED');
      assert.equal((await clientRequest('/api/client/registration-options', 'GET')).code, 'TOURNAMENT_STARTED');
    } finally {
      startLock.release();
    }
    await admin.query(`UPDATE "${schema}".tournaments SET status = 'draft' WHERE id = $1`, [first.id]);

    await admin.query(
      `UPDATE "${schema}".tournament_board_clients SET last_heartbeat_at = now() - interval '5 minutes 1 second'
       WHERE board_number = $1 AND tournament_id = $2`,
      [firstBoard, first.id],
    );
    let clients = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    assert.equal(clients.find((row) => row.boardNumber === firstBoard).online, false);
    await admin.query(
      `UPDATE "${schema}".tournament_board_clients
       SET last_heartbeat_at = now() - interval '10 minutes',
           reservation_expires_at = reservation_expires_at - interval '10 minutes'
       WHERE board_number = $1 AND tournament_id = $2`,
      [firstBoard, first.id],
    );
    clients = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    assert.equal(clients.find((row) => row.boardNumber === firstBoard).online, false);
    assert.equal((await session()).body.code, 'NO_BOARD_AVAILABLE');
    assert.equal((await session(firstCookie)).body.data.boardNumber, firstBoard);
    assert.equal(await reservationSeconds(firstBoard), 900);
    clients = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    assert.equal(clients.find((row) => row.boardNumber === firstBoard).online, true);
    const firstId = clients.find((row) => row.boardNumber === firstBoard).clientId;
    assert.equal((await request(`/api/tournaments/${first.id}/clients/${firstId}`, 'DELETE')).status, 200);
    assert.equal((await session(firstCookie)).body.code, 'BOARD_ASSIGNMENT_LOST');
    assert.equal((await clientRequest('/api/client/registration-options', 'GET')).status, 401);
    const replacement = await session(null, {}, { 'X-Forwarded-Proto': 'https' });
    assert.equal(replacement.body.data.boardNumber, firstBoard);
    assert.match(replacement.cookie, /Secure/);
    assert.equal((await session(firstCookie, { retry: true })).body.code, 'NO_BOARD_AVAILABLE');
    assert.equal((await session(secondCookie)).status, 200);

    await admin.query(
      `UPDATE "${schema}".tournament_board_clients SET reservation_expires_at = now() - interval '1 second'
       WHERE board_number = $1 AND tournament_id = $2`,
      [firstBoard, first.id],
    );
    const afterTimeout = await session();
    assert.equal(afterTimeout.body.data.boardNumber, firstBoard);
    assert.equal((await session(replacement.cookie.split(';')[0])).body.code, 'BOARD_ASSIGNMENT_LOST');
    assert.equal((await session(replacement.cookie.split(';')[0], { retry: true })).body.code, 'NO_BOARD_AVAILABLE');
    await admin.query(
      `UPDATE "${schema}".tournament_board_clients SET token_expires_at = now() - interval '1 second'
       WHERE board_number = $1 AND tournament_id = $2`,
      [firstBoard, first.id],
    );
    assert.equal((await session(afterTimeout.cookie.split(';')[0])).body.code, 'BOARD_ASSIGNMENT_LOST');
    assert.equal((await session()).body.data.boardNumber, firstBoard);
    clients = (await request(`/api/tournaments/${first.id}/clients`, 'GET')).data;
    const boardTwo = clients.find((row) => row.boardNumber === 2);
    assert.equal((await request(`/api/tournaments/${first.id}/clients/${boardTwo.clientId}`, 'DELETE')).status, 200);
    assert.equal((await request(boardPath, 'PUT', { count: 1 })).status, 200);

    assert.equal((await request(`/api/tournaments/${second.id}/boards`, 'PUT', { count: 1 })).status, 200);
    assert.equal((await request(activationPath(second.id), 'PUT')).data.activated, true);
    const newTournamentSession = await session(secondCookie);
    assert.equal(newTournamentSession.body.data.tournament.id, second.id);
    assert.notEqual(newTournamentSession.cookie.split(';')[0], secondCookie);
    assert.equal((await request(activationPath(first.id), 'PUT')).data.activated, true);

    await admin.query(`UPDATE "${schema}".tournaments SET status = 'running' WHERE id = $1`, [first.id]);
    const blocked = await request(activationPath(second.id), 'PUT');
    assert.deepEqual(blocked.data, { activated: false, reason: 'running_tournament' });
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);
    const start = await request(`/api/tournaments/${second.id}/start`, 'POST', {
      matches: [{
        number: 1,
        roundNumber: 1,
        groupIndex: 0,
        firstEntryId: randomUUID(),
        secondEntryId: randomUUID(),
      }],
      rules: {
        setsToWin: 1,
        legsToWin: 2,
        startingScore: 301,
        startRule: 'single_in',
        checkoutRule: 'single_out',
        bullOutRule: 'classic',
      },
      ruleKey: 'group',
      groupRanking: ['wins'],
      progressionPlan: { matches: [], rulesByPhase: {} },
    });
    assert.equal(start.status, 409);
    assert.equal(start.message, 'Another tournament is already running');
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);

    assert.equal((await request('/api/test-tools', 'GET')).databaseResetEnabled, false);
    assert.equal((await request('/api/database/reset', 'POST', {})).status, 400);
    assert.equal((await request('/api/database/reset', 'POST', { confirmed: true })).status, 400);
    assert.equal((await request('/api/database/reset', 'POST', { resetConfirmed: true })).status, 400);
    assert.equal((await request('/api/tournaments', 'GET')).data.length, 2);
    assert.equal((await request('/api/database/reset', 'POST', { confirmed: true, resetConfirmed: true })).status, 200);
    assert.deepEqual((await request('/api/tournaments', 'GET')).data, []);
    assert.equal((await request('/api/client/tournament', 'GET')).data, null);
    assert.deepEqual((await request('/api/settings', 'GET')).data, defaultSettings);
  } finally {
    if (listener) await new Promise((resolve) => listener.close(resolve));
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
