import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import test from 'node:test';
import { Pool } from 'pg';
import { backfillMatchStatistics } from '../dist/match-statistics.js';
import { plannedMatchCount } from '../dist/match-schedule.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test('planned match count includes group games and all future placement brackets', () => {
  const draw = {
    version: 1,
    configuration: {
      groupPhaseEnabled: true, groupCount: 4, gamesPerPair: 2, qualifierCount: 16,
      placementPhaseEnabled: true, placementGames: true, luckyLosers: true,
    },
    groups: Array.from({ length: 4 }, () => Array(5).fill('entry')),
    directBracketEntries: null,
    brackets: {
      endRound: Array(16).fill({ type: 'additional', index: 1 }),
      luckyLosers: Array(4).fill({ type: 'lucky', index: 1 }),
    },
  };
  assert.equal(plannedMatchCount(draw), 116);
  draw.configuration.placementGames = false;
  assert.equal(plannedMatchCount(draw), 99);
  draw.configuration.groupPhaseEnabled = false;
  draw.configuration.placementGames = true;
  draw.directBracketEntries = ['a', null, 'b', 'c', 'd', 'e', null, null];
  assert.equal(plannedMatchCount(draw), 5);
});

test('renaming a reused team preserves its identity and rolls back name conflicts', {
  skip: !testDatabaseUrl && 'Set TEST_DATABASE_URL to run PostgreSQL integration tests.',
}, async () => {
  const admin = new Pool({ connectionString: testDatabaseUrl });
  const schema = `team_rename_test_${randomUUID().replaceAll('-', '')}`;
  let server;
  let child;
  let scopedDatabase;
  let output = '';
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(testDatabaseUrl);
    url.searchParams.set('options', `-c search_path=${schema},public`);
    scopedDatabase = new Pool({ connectionString: url.toString() });

    server = createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = server.address().port;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    server = null;
    child = spawn(process.execPath, ['dist/index.js'], {
      env: { ...process.env, DATABASE_URL: url.toString(), PORT: String(port), NODE_ENV: 'test' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) break;
      try {
        const response = await fetch(`${base}/api/ready`);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {
        // The server may not have started listening yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Backend did not start: ${output}`);

    const post = async (path, body, status = 201) => {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    };

    const patch = async (path, body, status = 200) => {
      const response = await fetch(`${base}${path}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    };

    const put = async (path, body, status = 200) => {
      const response = await fetch(`${base}${path}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    };

    const firstTournament = (await post('/api/tournaments', { name: 'First tournament' })).data;
    const secondTournament = (await post('/api/tournaments', { name: 'Second tournament' })).data;
    const initialSettings = await (await fetch(`${base}/api/settings`)).json();
    assert.equal(initialSettings.data.rules.groupPhase.startingScore, 301);
    const changedSettings = structuredClone(initialSettings.data);
    changedSettings.rules.groupPhase.startingScore = 501;
    changedSettings.timings.baseMinutesPerLeg = 6;
    const savedSettings = await put('/api/settings', changedSettings);
    assert.equal(savedSettings.data.rules.groupPhase.startingScore, 501);
    assert.equal(savedSettings.data.timings.baseMinutesPerLeg, 6);
    await put('/api/settings', { rules: {}, timings: {} }, 400);

    const people = [];
    for (const firstName of ['Alex', 'Bea', 'Chris', 'Dana']) {
      people.push((await post('/api/persons', { firstName, lastName: 'Test', gender: 'm' })).data);
    }
    const updatedPerson = await put(`/api/persons/${people[0].id}`, {
      firstName: 'Alexandra',
      lastName: 'Updated',
      nickname: 'Ally',
      gender: 'w',
    });
    assert.equal(updatedPerson.data.first_name, 'Alexandra');
    assert.equal(updatedPerson.data.nickname, 'Ally');
    await put(`/api/persons/${people[0].id}`, { firstName: '', lastName: 'Updated', gender: 'w' }, 400);

    const team = (await post('/api/teams', {
      name: 'Original team',
      personIds: [people[0].id, people[1].id],
    })).data;
    await post('/api/tournament-entries', { tournamentId: firstTournament.id, teamId: team.id });
    let entries = await (await fetch(`${base}/api/tournament-entries`)).json();
    assert.deepEqual(
      entries.data.find((entry) => entry.tournament_id === firstTournament.id).members
        .map((member) => member.person_id).sort(),
      [people[0].id, people[1].id].sort(),
    );
    await post('/api/teams', { name: 'Taken name', personIds: [people[2].id, people[3].id] });

    await post('/api/tournament-participants', {
      tournamentId: secondTournament.id,
      personId: people[0].id,
    });
    await post('/api/tournament-participants', {
      tournamentId: secondTournament.id,
      personId: people[1].id,
    });
    entries = await (await fetch(`${base}/api/tournament-entries`)).json();
    const secondTournamentEntries = entries.data
      .filter((entry) => entry.tournament_id === secondTournament.id)
      .map((entry) => entry.id);
    const draw = {
      version: 1,
      configuration: {
        groupPhaseEnabled: true,
        groupCount: 1,
        gamesPerPair: 1,
        qualifierCount: 4,
        placementPhaseEnabled: true,
        placementGames: true,
        luckyLosers: false,
      },
      groups: [secondTournamentEntries],
      directBracketEntries: null,
      brackets: {
        endRound: [
          { type: 'group', groupIndex: 0, place: 1 },
          { type: 'group', groupIndex: 0, place: 2 },
        ],
        luckyLosers: null,
      },
    };
    const savedDraw = await put(`/api/tournaments/${secondTournament.id}/draw`, draw);
    assert.deepEqual(savedDraw.data, draw);
    const loadedDraw = await (await fetch(`${base}/api/tournaments/${secondTournament.id}/draw`)).json();
    assert.deepEqual(loadedDraw.data, draw);
    await put(`/api/tournaments/${secondTournament.id}/draw`, {
      ...draw,
      groups: [[secondTournamentEntries[0], secondTournamentEntries[0]]],
    }, 400);
    const unchangedDraw = await (await fetch(`${base}/api/tournaments/${secondTournament.id}/draw`)).json();
    assert.deepEqual(unchangedDraw.data, draw);
    const resetDrawResponse = await fetch(`${base}/api/tournaments/${secondTournament.id}/draw`, {
      method: 'DELETE',
    });
    assert.equal(resetDrawResponse.status, 200);
    assert.equal((await resetDrawResponse.json()).data, null);
    await put(`/api/tournaments/${secondTournament.id}/draw`, draw);
    await patch(`/api/tournaments/${secondTournament.id}/participants/${people[0].id}/fee`, { paid: true });
    await patch(`/api/tournaments/${secondTournament.id}/participation-fee`, { enabled: true });
    let tournaments = await (await fetch(`${base}/api/tournaments`)).json();
    assert.equal(
      tournaments.data.find((item) => item.id === secondTournament.id).participation_fee_enabled,
      true,
    );

    await post('/api/tournament-participants', {
      tournamentId: secondTournament.id,
      personId: people[1].id,
      teamPartnerId: people[0].id,
      teamName: '  taken NAME  ',
    }, 409);
    let teams = await (await fetch(`${base}/api/teams`)).json();
    assert.equal(teams.data.find((item) => item.id === team.id).name, 'Original team');
    entries = await (await fetch(`${base}/api/tournament-entries`)).json();
    assert.equal(entries.data.filter((entry) => entry.tournament_id === secondTournament.id).length, 2);

    const registration = await post('/api/tournament-participants', {
      tournamentId: secondTournament.id,
      personId: people[1].id,
      teamPartnerId: people[0].id,
      teamName: '  Renamed team  ',
    });
    assert.equal(registration.data.team.id, team.id);
    assert.equal(registration.data.team.name, 'Renamed team');
    teams = await (await fetch(`${base}/api/teams`)).json();
    assert.equal(teams.data.find((item) => item.id === team.id).name, 'Renamed team');
    entries = await (await fetch(`${base}/api/tournament-entries`)).json();
    assert.deepEqual(
      entries.data.filter((entry) => entry.team_id === team.id)
        .map((entry) => [entry.tournament_id, entry.team_name]).sort(),
      [[firstTournament.id, 'Renamed team'], [secondTournament.id, 'Renamed team']].sort(),
    );
    const invalidatedDraw = await (await fetch(`${base}/api/tournaments/${secondTournament.id}/draw`)).json();
    assert.equal(invalidatedDraw.data, null);
    assert.deepEqual(
      entries.data.find((entry) => entry.tournament_id === secondTournament.id).members
        .map((member) => [member.person_id, member.participation_fee_paid]).sort(),
      [[people[0].id, true], [people[1].id, false]].sort(),
    );
    await patch(
      `/api/tournaments/${secondTournament.id}/participants/${people[1].id}/fee`,
      { paid: 'true' },
      400,
    );
    await patch(
      `/api/tournaments/${secondTournament.id}/participants/${people[1].id}/fee`,
      { paid: true },
    );
    entries = await (await fetch(`${base}/api/tournament-entries`)).json();
    assert.ok(entries.data.find((entry) => entry.tournament_id === secondTournament.id)
      .members.every((member) => member.participation_fee_paid));

    await post('/api/database/cleanup', {}, 400);
    await post('/api/tournaments', {
      name: 'Past unstarted tournament',
      tournamentDate: '2000-01-01',
    });
    const cleanupResult = await post('/api/database/cleanup', { confirmed: true }, 200);
    assert.deepEqual(cleanupResult.data, {
      deletedTournaments: 1,
      deletedTeams: 1,
      deletedPersons: 2,
    });
    const remainingPeople = await (await fetch(`${base}/api/persons`)).json();
    assert.equal(remainingPeople.data.length, 2);

    const runningTournament = (await post('/api/tournaments', { name: 'Running tournament' })).data;
    const runningPeople = [];
    for (const firstName of ['Eli', 'Finn', 'Gray', 'Harper', 'Indigo']) {
      runningPeople.push((await post('/api/persons', {
        firstName,
        lastName: 'Tournament',
        gender: 'm',
      })).data);
    }
    for (const person of runningPeople.slice(0, 4)) {
      await post('/api/tournament-participants', {
        tournamentId: runningTournament.id,
        personId: person.id,
      });
    }
    entries = await (await fetch(`${base}/api/tournament-entries`)).json();
    const runningEntryIds = entries.data
      .filter((entry) => entry.tournament_id === runningTournament.id)
      .map((entry) => entry.id);
    const runningDraw = {
      version: 1,
      configuration: {
        groupPhaseEnabled: true,
        groupCount: 1,
        gamesPerPair: 1,
        qualifierCount: 4,
        placementPhaseEnabled: true,
        placementGames: true,
        luckyLosers: false,
      },
      groups: [runningEntryIds],
      directBracketEntries: null,
      brackets: {
        endRound: [1, 2, 3, 4].map((place) => ({ type: 'group', groupIndex: 0, place })),
        luckyLosers: null,
      },
    };
    await put(`/api/tournaments/${runningTournament.id}/draw`, runningDraw);
    const schedule = [];
    for (let first = 0; first < runningEntryIds.length; first += 1) {
      for (let second = first + 1; second < runningEntryIds.length; second += 1) {
        schedule.push({
          number: schedule.length + 1,
          roundNumber: Math.floor(schedule.length / 2) + 1,
          groupIndex: 0,
          firstEntryId: runningEntryIds[first],
          secondEntryId: runningEntryIds[second],
        });
      }
    }
    const rules = {
      setsToWin: 1,
      legsToWin: 3,
      startingScore: 301,
      startRule: 'single_in',
      checkoutRule: 'single_out',
      bullOutRule: 'classic',
    };
    const progressionPlan = {
      matches: [
        {
          number: 7, phaseName: 'Endrunde', label: 'Halbfinale', roundNumber: 1, bracketRound: 0,
          ruleKey: 'round-5',
          first: { type: 'group', groupIndex: 0, place: 1 },
          second: { type: 'group', groupIndex: 0, place: 4 },
        },
        {
          number: 8, phaseName: 'Endrunde', label: 'Halbfinale', roundNumber: 1, bracketRound: 0,
          ruleKey: 'round-5',
          first: { type: 'group', groupIndex: 0, place: 2 },
          second: { type: 'group', groupIndex: 0, place: 3 },
        },
        {
          number: 9, phaseName: 'Endrunde', label: 'Spiel um Platz 3', roundNumber: 2, bracketRound: 1,
          ruleKey: 'round-7',
          first: { type: 'outcome', matchNumber: 7, outcome: 'loser' },
          second: { type: 'outcome', matchNumber: 8, outcome: 'loser' },
        },
        {
          number: 10, phaseName: 'Endrunde', label: 'Finale', roundNumber: 2, bracketRound: 1,
          ruleKey: 'round-6',
          first: { type: 'outcome', matchNumber: 7, outcome: 'winner' },
          second: { type: 'outcome', matchNumber: 8, outcome: 'winner' },
        },
      ],
      rulesByPhase: {
        'Endrunde:round-5': rules,
        'Endrunde:round-6': rules,
        'Endrunde:round-7': rules,
      },
    };
    await put(`/api/tournaments/${runningTournament.id}/boards`, { count: 2 });
    const started = await post(`/api/tournaments/${runningTournament.id}/start`, {
      ruleKey: 'group',
      rules,
      groupRanking: ['Platzierung', 'Siege'],
      matches: schedule,
      progressionPlan,
    }, 200);
    assert.equal(started.data.status, 'running');
    assert.equal(started.data.activePhase.status, 'in_progress');

    const savedMatches = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
    assert.equal(savedMatches.data.activePhase.name, 'Gruppenphase');
    assert.equal(savedMatches.data.matches.length, 6);
    assert.deepEqual(savedMatches.data.matches.map((match) => match.boardNumber), [1, 2, 1, 2, 1, 2]);
    const clientSessions = await Promise.all(Array.from({ length: 2 }, () => fetch(`${base}/api/client/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })));
    assert.ok(clientSessions.every((response) => response.status === 201));
    const boardMatchLists = await Promise.all(clientSessions.map(async (response) => {
      const session = await response.json();
      const cookie = response.headers.get('set-cookie').split(';')[0];
      const matchesResponse = await fetch(`${base}/api/client/matches`, { headers: { Cookie: cookie } });
      return { cookie, session: session.data, ...(await matchesResponse.json()) };
    }));
    assert.deepEqual(boardMatchLists.map((list) => list.data.matches.map((match) => match.matchNumber)), [[1, 3, 5], [2, 4, 6]]);
    assert.ok(boardMatchLists.every((list) => list.data.boardNumber === list.session.boardNumber));
    assert.ok(boardMatchLists.every((list) => list.data.totalMatches === 10));
    assert.equal(boardMatchLists[0].data.matches[0].rules.startingScore, 301);
    assert.equal((await fetch(`${base}/api/client/matches`)).status, 401);
    const firstMatch = savedMatches.data.matches[0];
    const resultPath = `/api/tournaments/${runningTournament.id}/matches/${firstMatch.id}/result`;
    const resultFor = (firstLegs, secondLegs) => [
      { tournamentEntryId: firstMatch.participants[0].tournamentEntryId, setsWon: firstLegs > secondLegs ? 1 : 0, legsWon: firstLegs },
      { tournamentEntryId: firstMatch.participants[1].tournamentEntryId, setsWon: secondLegs > firstLegs ? 1 : 0, legsWon: secondLegs },
    ];
    await put(resultPath, { results: resultFor(2, 1) }, 400);
    const firstSavedResult = await put(resultPath, { results: resultFor(3, 1) });
    assert.equal(firstSavedResult.data.winnerEntryId, firstMatch.participants[0].tournamentEntryId);
    const editedResult = await put(resultPath, { results: resultFor(2, 3) });
    assert.equal(editedResult.data.winnerEntryId, firstMatch.participants[1].tournamentEntryId);

    const matchesAfterEdit = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
    const editedMatch = matchesAfterEdit.data.matches.find((match) => match.id === firstMatch.id);
    assert.equal(editedMatch.participants[0].legsWon, 2);
    assert.equal(editedMatch.participants[1].legsWon, 3);
    assert.equal(editedMatch.winnerEntryId, firstMatch.participants[1].tournamentEntryId);

    await put(`/api/tournaments/${runningTournament.id}/draw`, runningDraw, 409);
    await post('/api/tournament-participants', {
      tournamentId: runningTournament.id,
      personId: runningPeople[4].id,
    }, 409);

    const activeMatch = matchesAfterEdit.data.matches.find(
      (match) => match.boardNumber === 2 && match.status === 'scheduled',
    );
    const otherBoardMatch = matchesAfterEdit.data.matches.find(
      (match) => match.boardNumber === 1 && match.status === 'scheduled',
    );
    const clientsBeforeReduction = await (await fetch(
      `${base}/api/tournaments/${runningTournament.id}/clients`,
    )).json();
    const activeClient = clientsBeforeReduction.data.find((entry) => entry.boardNumber === 2);
    const idleClient = clientsBeforeReduction.data.find((entry) => entry.boardNumber === 1);
    const activeCookie = boardMatchLists.find((list) => list.session.boardNumber === 2).cookie;
    const idleCookie = boardMatchLists.find((list) => list.session.boardNumber === 1).cookie;
    await admin.query(
      `UPDATE "${schema}".tournament_matches SET status = 'in_progress' WHERE id = ANY($1::uuid[])`,
      [[activeMatch.id, otherBoardMatch.id]],
    );
    const activeDisconnect = await fetch(
      `${base}/api/tournaments/${runningTournament.id}/clients/${activeClient.clientId}`,
      { method: 'DELETE' },
    );
    assert.equal(activeDisconnect.status, 409);
    assert.equal((await activeDisconnect.json()).code, 'CLIENT_HAS_ACTIVE_GAME');
    const blockedReduction = await put(`/api/tournaments/${runningTournament.id}/boards`, { count: 1 }, 409);
    assert.equal(blockedReduction.code, 'ACTIVE_GAMES_PREVENT_BOARD_REDUCTION');
    const countBeforeSuccessfulReduction = await (await fetch(`${base}/api/tournaments/${runningTournament.id}`)).json();
    assert.equal(countBeforeSuccessfulReduction.data.dartboard_count, 2);

    await admin.query(
      `UPDATE "${schema}".tournament_matches SET status = 'scheduled' WHERE id = $1`,
      [otherBoardMatch.id],
    );
    await admin.query(
      `UPDATE "${schema}".tournament_board_clients
       SET last_heartbeat_at = now() - interval '10 minutes' WHERE id = $1`,
      [idleClient.clientId],
    );
    await put(`/api/tournaments/${runningTournament.id}/boards`, { count: 1 });
    const countAfterReduction = await (await fetch(`${base}/api/tournaments/${runningTournament.id}`)).json();
    assert.equal(countAfterReduction.data.dartboard_count, 1);
    const matchesAfterReduction = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
    assert.equal(matchesAfterReduction.data.matches.find((match) => match.id === activeMatch.id).status, 'in_progress');
    assert.equal(matchesAfterReduction.data.matches.find((match) => match.id === activeMatch.id).boardNumber, 1);
    assert.ok(matchesAfterReduction.data.matches
      .filter((match) => match.status === 'scheduled')
      .every((match) => match.boardNumber === 1));
    const clientMatches = await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: activeCookie },
    });
    const activeClientMatches = await clientMatches.json();
    assert.equal(activeClientMatches.data.boardNumber, 1);
    assert.ok(activeClientMatches.data.matches.some(
      (match) => match.id === activeMatch.id && match.status === 'in_progress',
    ));
    assert.equal((await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: idleCookie },
    })).status, 401);
    const retainedClient = await admin.query(
      `SELECT board_number FROM "${schema}".tournament_board_clients WHERE id = $1`,
      [activeClient.clientId],
    );
    assert.equal(retainedClient.rows[0].board_number, 1);

    const activeSessionId = randomUUID();
    await admin.query(
      `UPDATE "${schema}".tournament_phase_rules SET legs_to_win = 1
       WHERE phase_id = (SELECT phase_id FROM "${schema}".tournament_matches WHERE id = $1)`,
      [activeMatch.id],
    );
    const activeSession = await fetch(`${base}/api/client/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: activeCookie },
      body: JSON.stringify({ sessionId: activeSessionId, claimSession: true }),
    });
    assert.equal(activeSession.status, 200);
    const gamePath = `${base}/api/client/matches/${activeMatch.id}`;
    const gameHeaders = {
      'Content-Type': 'application/json', Cookie: activeCookie, 'X-Client-Session': activeSessionId,
    };
    const initialGameResponse = await fetch(`${gamePath}/game`, { headers: gameHeaders });
    assert.equal(initialGameResponse.status, 200);
    const initialGame = (await initialGameResponse.json()).data;
    for (const party of initialGame.match.parties) {
      for (const member of party.members) {
        assert.equal(typeof member.firstName, 'string');
        assert.equal(typeof member.lastName, 'string');
        assert.equal(member.name, `${member.firstName} ${member.lastName}`);
      }
    }
    const blockedMatch = matchesAfterReduction.data.matches.find((match) => match.status === 'scheduled');
    const blockedGameResponse = await fetch(`${base}/api/client/matches/${blockedMatch.id}/game`, {
      headers: gameHeaders,
    });
    assert.equal(blockedGameResponse.status, 409);
    assert.equal((await blockedGameResponse.json()).code, 'BOARD_BUSY');
    const teamFirstThrowers = Object.fromEntries(initialGame.match.parties
      .map((party) => [party.id, party.members[0].id]));
    const startGame = await fetch(`${gamePath}/start`, {
      method: 'PUT',
      headers: gameHeaders,
      body: JSON.stringify({
        expectedRevision: 0,
        teamFirstThrowers,
        bullOffWinnerEntryId: activeMatch.participants[0].tournamentEntryId,
      }),
    });
    const startGameBody = await startGame.json();
    assert.equal(startGame.status, 200, JSON.stringify(startGameBody));
    const visitResponse = await fetch(`${gamePath}/visits`, {
      method: 'POST',
      headers: gameHeaders,
      body: JSON.stringify({
        expectedRevision: 1,
        darts: Array.from({ length: 3 }, () => ({ kind: 'number', value: 20, multiplier: 3 })),
      }),
    });
    const visitBody = await visitResponse.json();
    assert.equal(visitResponse.status, 200, JSON.stringify(visitBody));
    const savedGame = visitBody.data.game;
    const liveAdminMatches = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
    assert.equal(Object.hasOwn(liveAdminMatches.data.matches.find((match) => match.id === activeMatch.id), 'snapshot'), false);
    const broadcastMatches = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches?broadcast=1`)).json();
    const broadcastSnapshot = broadcastMatches.data.matches.find((match) => match.id === activeMatch.id).snapshot;
    for (const key of ['remainingScores', 'playerStats', 'legsWon', 'setsWon']) {
      assert.deepEqual(broadcastSnapshot[key], savedGame.snapshot[key]);
    }

    await admin.query(
      `UPDATE "${schema}".tournament_board_clients
       SET reservation_expires_at = now() - interval '1 second'
       WHERE id = $1`,
      [activeClient.clientId],
    );
    const expiredClients = await (await fetch(
      `${base}/api/tournaments/${runningTournament.id}/clients`,
    )).json();
    assert.equal(expiredClients.data.length, 0);
    const expiredSession = await fetch(`${base}/api/client/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: activeCookie },
      body: JSON.stringify({}),
    });
    assert.equal((await expiredSession.json()).code, 'BOARD_ASSIGNMENT_LOST');
    const replacementSessionId = randomUUID();
    const replacementResponse = await fetch(`${base}/api/client/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: replacementSessionId }),
    });
    assert.equal(replacementResponse.status, 201);
    assert.equal((await replacementResponse.json()).data.boardNumber, 1);
    const replacementCookie = replacementResponse.headers.get('set-cookie').split(';')[0];
    const replacementMatches = await (await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: replacementCookie },
    })).json();
    assert.equal(replacementMatches.data.boardNumber, 1);
    assert.ok(replacementMatches.data.matches.some(
      (match) => match.id === activeMatch.id && match.status === 'in_progress',
    ));
    const restoredGameResponse = await fetch(`${gamePath}/game`, {
      headers: { Cookie: replacementCookie, 'X-Client-Session': replacementSessionId },
    });
    assert.equal(restoredGameResponse.status, 200);
    const restoredGame = (await restoredGameResponse.json()).data.game;
    assert.equal(restoredGame.revision, savedGame.revision);
    assert.deepEqual(restoredGame.snapshot, savedGame.snapshot);
    assert.deepEqual(restoredGame.visits, savedGame.visits);
    const replacementHeaders = {
      'Content-Type': 'application/json', Cookie: replacementCookie, 'X-Client-Session': replacementSessionId,
    };
    const otherVisit = await fetch(`${gamePath}/visits`, {
      method: 'POST',
      headers: replacementHeaders,
      body: JSON.stringify({
        expectedRevision: restoredGame.revision,
        darts: Array.from({ length: 3 }, () => ({ kind: 'number', value: 0, multiplier: 1 })),
      }),
    });
    assert.equal(otherVisit.status, 200);
    const checkout = await fetch(`${gamePath}/visits`, {
      method: 'POST',
      headers: replacementHeaders,
      body: JSON.stringify({
        expectedRevision: restoredGame.revision + 1,
        darts: [
          { kind: 'number', value: 20, multiplier: 3 },
          { kind: 'number', value: 11, multiplier: 3 },
          { kind: 'number', value: 14, multiplier: 2 },
        ],
      }),
    });
    const checkoutBody = await checkout.json();
    assert.equal(checkout.status, 200, JSON.stringify(checkoutBody));
    assert.equal(checkoutBody.data.game.status, 'awaiting_confirmation');
    const correction = await fetch(`${gamePath}/visits/3`, {
      method: 'PUT',
      headers: replacementHeaders,
      body: JSON.stringify({
        expectedRevision: checkoutBody.data.game.revision,
        darts: [
          { kind: 'number', value: 20, multiplier: 3 },
          { kind: 'number', value: 11, multiplier: 3 },
          { kind: 'number', value: 14, multiplier: 1 },
        ],
      }),
    });
    const correctionBody = await correction.json();
    assert.equal(correction.status, 200, JSON.stringify(correctionBody));
    assert.equal(correctionBody.data.game.status, 'playing');
    assert.equal(correctionBody.data.game.winnerEntryId, null);
    const oldSession = await fetch(`${base}/api/client/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: activeCookie },
      body: JSON.stringify({ retry: true }),
    });
    assert.equal(oldSession.status, 409);
    assert.equal((await oldSession.json()).code, 'NO_BOARD_AVAILABLE');
    assert.equal((await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: activeCookie },
    })).status, 401);

    await admin.query(
      `UPDATE "${schema}".tournament_board_clients
       SET token_expires_at = now() - interval '1 second'
       WHERE tournament_id = $1 AND board_number = 1`,
      [runningTournament.id],
    );
    const nextSessionId = randomUUID();
    const nextResponse = await fetch(`${base}/api/client/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: nextSessionId }),
    });
    assert.equal(nextResponse.status, 201);
    assert.equal((await nextResponse.json()).data.boardNumber, 1);
    const nextCookie = nextResponse.headers.get('set-cookie').split(';')[0];
    const nextMatches = await (await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: nextCookie },
    })).json();
    assert.equal(nextMatches.data.boardNumber, 1);
    assert.ok(nextMatches.data.matches.some(
      (match) => match.id === activeMatch.id && match.status === 'in_progress',
    ));
    assert.equal((await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: replacementCookie },
    })).status, 401);

    const nextHeaders = {
      'Content-Type': 'application/json', Cookie: nextCookie, 'X-Client-Session': nextSessionId,
    };
    const restoredCheckout = await fetch(`${gamePath}/visits/3`, {
      method: 'PUT',
      headers: nextHeaders,
      body: JSON.stringify({
        expectedRevision: correctionBody.data.game.revision,
        darts: [
          { kind: 'number', value: 20, multiplier: 3 },
          { kind: 'number', value: 11, multiplier: 3 },
          { kind: 'number', value: 14, multiplier: 2 },
        ],
      }),
    });
    const restoredCheckoutBody = await restoredCheckout.json();
    assert.equal(restoredCheckout.status, 200, JSON.stringify(restoredCheckoutBody));
    const completeResponse = await fetch(`${gamePath}/complete`, {
      method: 'POST',
      headers: nextHeaders,
      body: JSON.stringify({ expectedRevision: restoredCheckoutBody.data.game.revision }),
    });
    const completed = await completeResponse.json();
    assert.equal(completeResponse.status, 200, JSON.stringify(completed));
    const highscoresPath = `${base}/api/tournaments/${runningTournament.id}/highscores`;
    const highscoresResponse = await fetch(highscoresPath);
    assert.equal(highscoresResponse.status, 200);
    const highscores = (await highscoresResponse.json()).data;
    const winnerStats = highscores.players.find((player) => player.personId === teamFirstThrowers[activeMatch.participants[0].tournamentEntryId]);
    assert.equal(winnerStats.average, 150.5);
    assert.equal(winnerStats.first9Average, 150.5);
    assert.equal(winnerStats.highestScore, 180);
    assert.equal(winnerStats.highestCheckout, 121);
    assert.deepEqual(highscores.scores.map((score) => score.score), [180, 121, 0]);
    assert.deepEqual(highscores.checkoutScores.map((score) => score.score), [121]);
    await scopedDatabase.query('DELETE FROM tournament_match_statistics WHERE match_id = $1', [activeMatch.id]);
    await backfillMatchStatistics(scopedDatabase);
    assert.deepEqual((await (await fetch(highscoresPath)).json()).data, highscores);
    await scopedDatabase.query(
      `UPDATE tournament_match_statistics SET version = 2,
       statistics = '{"players":[],"scores":[],"checkoutScores":[]}'::jsonb WHERE match_id = $1`,
      [activeMatch.id],
    );
    await backfillMatchStatistics(scopedDatabase);
    assert.deepEqual((await (await fetch(highscoresPath)).json()).data, highscores);
    await backfillMatchStatistics(scopedDatabase);
    assert.deepEqual((await (await fetch(highscoresPath)).json()).data, highscores);
    const adminMatches = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
    const completedMatch = adminMatches.data.matches.find((match) => match.id === activeMatch.id);
    assert.equal(completedMatch.status, 'completed');
    assert.equal(completedMatch.winnerEntryId, activeMatch.participants[0].tournamentEntryId);
    assert.deepEqual(completedMatch.participants.map(({ setsWon, legsWon }) => [setsWon, legsWon]), [[1, 1], [0, 0]]);
    const afterCompletion = await (await fetch(`${base}/api/client/matches`, {
      headers: { Cookie: nextCookie },
    })).json();
    assert.equal(afterCompletion.data.totalMatches, 10);
    assert.ok(!afterCompletion.data.matches.some((match) => match.id === activeMatch.id));

    await put(`/api/tournaments/${runningTournament.id}/matches/${activeMatch.id}/result`, {
      results: [
        { tournamentEntryId: activeMatch.participants[0].tournamentEntryId, setsWon: 0, legsWon: 0 },
        { tournamentEntryId: activeMatch.participants[1].tournamentEntryId, setsWon: 1, legsWon: 1 },
      ],
    });
    const correctedMatches = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
    const correctedMatch = correctedMatches.data.matches.find((match) => match.id === activeMatch.id);
    assert.equal(correctedMatch.winnerEntryId, activeMatch.participants[1].tournamentEntryId);
    assert.deepEqual(correctedMatch.participants.map(({ setsWon, legsWon }) => [setsWon, legsWon]), [[0, 0], [1, 1]]);

    await admin.query(
      `UPDATE "${schema}".tournament_phase_rules SET sets_to_win = 2
       WHERE phase_id = (SELECT phase_id FROM "${schema}".tournament_matches WHERE id = $1)`,
      [activeMatch.id],
    );
    const liveMatch = afterCompletion.data.matches.find((match) => match.status === 'scheduled');
    const livePath = `${base}/api/client/matches/${liveMatch.id}`;
    const liveInitialResponse = await fetch(`${livePath}/game`, { headers: nextHeaders });
    assert.equal(liveInitialResponse.status, 200);
    const liveInitial = (await liveInitialResponse.json()).data;
    const liveSetup = await fetch(`${livePath}/start`, {
      method: 'PUT', headers: nextHeaders,
      body: JSON.stringify({
        expectedRevision: 0,
        teamFirstThrowers: Object.fromEntries(liveInitial.match.parties.map((party) => [party.id, party.members[0].id])),
        bullOffWinnerEntryId: liveMatch.participants[0].tournamentEntryId,
      }),
    });
    assert.equal(liveSetup.status, 200);
    const liveVisit = async (revision, darts) => {
      const response = await fetch(`${livePath}/visits`, {
        method: 'POST', headers: nextHeaders, body: JSON.stringify({ expectedRevision: revision, darts }),
      });
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      return body.data.game;
    };
    await liveVisit(1, Array.from({ length: 3 }, () => ({ kind: 'number', value: 20, multiplier: 3 })));
    await liveVisit(2, Array.from({ length: 3 }, () => ({ kind: 'number', value: 0, multiplier: 1 })));
    const liveAfterCheckout = await liveVisit(3, [
      { kind: 'number', value: 20, multiplier: 3 },
      { kind: 'number', value: 11, multiplier: 3 },
      { kind: 'number', value: 14, multiplier: 2 },
    ]);
    assert.equal(liveAfterCheckout.status, 'playing');
    const liveAdminMatch = async () => {
      const matches = await (await fetch(`${base}/api/tournaments/${runningTournament.id}/matches`)).json();
      return matches.data.matches.find((match) => match.id === liveMatch.id);
    };
    const liveScore = await liveAdminMatch();
    assert.equal(liveScore.status, 'in_progress');
    assert.equal(liveScore.winnerEntryId, null);
    assert.deepEqual(liveScore.participants.map(({ setsWon, legsWon }) => [setsWon, legsWon]), [[1, 1], [0, 0]]);
    const liveCorrection = await fetch(`${livePath}/visits/3`, {
      method: 'PUT', headers: nextHeaders,
      body: JSON.stringify({
        expectedRevision: liveAfterCheckout.revision,
        darts: [
          { kind: 'number', value: 20, multiplier: 3 },
          { kind: 'number', value: 11, multiplier: 3 },
          { kind: 'number', value: 14, multiplier: 1 },
        ],
      }),
    });
    assert.equal(liveCorrection.status, 200);
    assert.deepEqual((await liveAdminMatch()).participants.map(({ setsWon, legsWon }) => [setsWon, legsWon]), [[0, 0], [0, 0]]);

    await admin.query(`UPDATE "${schema}".tournaments SET status = 'finished' WHERE id = $1`, [runningTournament.id]);
    const progressionTournament = (await post('/api/tournaments', { name: 'Progression test' })).data;
    for (const person of runningPeople.slice(0, 4)) {
      await post('/api/tournament-participants', {
        tournamentId: progressionTournament.id,
        personId: person.id,
      });
    }
    const progressionEntries = (await (await fetch(`${base}/api/tournament-entries`)).json()).data
      .filter((entry) => entry.tournament_id === progressionTournament.id)
      .map((entry) => entry.id);
    const progressionDraw = {
      ...runningDraw,
      groups: [progressionEntries],
    };
    await put(`/api/tournaments/${progressionTournament.id}/draw`, progressionDraw);
    await put(`/api/tournaments/${progressionTournament.id}/boards`, { count: 2 });
    const progressionSchedule = [];
    for (let first = 0; first < progressionEntries.length; first += 1) {
      for (let second = first + 1; second < progressionEntries.length; second += 1) {
        progressionSchedule.push({
          number: progressionSchedule.length + 1,
          roundNumber: Math.floor(progressionSchedule.length / 2) + 1,
          groupIndex: 0,
          label: 'Gruppe A',
          firstEntryId: progressionEntries[first],
          secondEntryId: progressionEntries[second],
        });
      }
    }
    await post(`/api/tournaments/${progressionTournament.id}/start`, {
      ruleKey: 'group',
      rules,
      groupRanking: ['Siege', 'Leg-Differenz'],
      matches: progressionSchedule,
      progressionPlan,
    }, 200);
    const progressionMatches = (await (await fetch(
      `${base}/api/tournaments/${progressionTournament.id}/matches`,
    )).json()).data.matches;
    const rankByEntry = new Map(progressionEntries.map((entryId, index) => [entryId, index]));
    for (const match of progressionMatches) {
      const [first, second] = match.participants;
      const firstWins = rankByEntry.get(first.tournamentEntryId) < rankByEntry.get(second.tournamentEntryId);
      await put(`/api/tournaments/${progressionTournament.id}/matches/${match.id}/result`, {
        results: [
          {
            tournamentEntryId: first.tournamentEntryId,
            setsWon: firstWins ? 1 : 0,
            legsWon: firstWins ? 3 : 1,
          },
          {
            tournamentEntryId: second.tournamentEntryId,
            setsWon: firstWins ? 0 : 1,
            legsWon: firstWins ? 1 : 3,
          },
        ],
      });
    }
    const semifinals = (await (await fetch(
      `${base}/api/tournaments/${progressionTournament.id}/matches`,
    )).json()).data;
    assert.equal(semifinals.activePhase.name, 'Endrunde · Halbfinale');
    assert.deepEqual(semifinals.matches.filter((match) => match.phaseStatus === 'in_progress')
      .map((match) => match.matchNumber), [7, 8]);
    for (const match of semifinals.matches.filter((item) => item.phaseStatus === 'in_progress')) {
      const winner = match.participants[0];
      const loser = match.participants[1];
      await put(`/api/tournaments/${progressionTournament.id}/matches/${match.id}/result`, {
        results: [
          { tournamentEntryId: winner.tournamentEntryId, setsWon: 1, legsWon: 3 },
          { tournamentEntryId: loser.tournamentEntryId, setsWon: 0, legsWon: 1 },
        ],
      });
    }
    let activeProgression = (await (await fetch(
      `${base}/api/tournaments/${progressionTournament.id}/matches`,
    )).json()).data;
    assert.equal(activeProgression.activePhase.name, 'Endrunde · Spiel um Platz 3');
    let placementMatch = activeProgression.matches.find((match) => match.phaseStatus === 'in_progress');
    await put(`/api/tournaments/${progressionTournament.id}/matches/${placementMatch.id}/result`, {
      results: [
        { tournamentEntryId: placementMatch.participants[0].tournamentEntryId, setsWon: 1, legsWon: 3 },
        { tournamentEntryId: placementMatch.participants[1].tournamentEntryId, setsWon: 0, legsWon: 1 },
      ],
    });
    activeProgression = (await (await fetch(
      `${base}/api/tournaments/${progressionTournament.id}/matches`,
    )).json()).data;
    assert.equal(activeProgression.activePhase.name, 'Endrunde · Finale');
    const finalMatch = activeProgression.matches.find((match) => match.phaseStatus === 'in_progress');
    const finalWinnerId = finalMatch.participants[0].tournamentEntryId;
    await put(`/api/tournaments/${progressionTournament.id}/matches/${finalMatch.id}/result`, {
      results: [
        { tournamentEntryId: finalWinnerId, setsWon: 1, legsWon: 3 },
        { tournamentEntryId: finalMatch.participants[1].tournamentEntryId, setsWon: 0, legsWon: 1 },
      ],
    });
    const finishedProgression = (await (await fetch(
      `${base}/api/tournaments/${progressionTournament.id}/matches`,
    )).json()).data;
    assert.equal(finishedProgression.tournamentStatus, 'finished');
    assert.equal(finishedProgression.winnerEntryId, finalWinnerId);

    const previewTournament = (await post('/api/tournaments', { name: 'Qualification preview' })).data;
    const sixthPerson = (await post('/api/persons', { firstName: 'Jules', lastName: 'Tournament', gender: 'm' })).data;
    for (const person of [...runningPeople, sixthPerson]) {
      await post('/api/tournament-participants', { tournamentId: previewTournament.id, personId: person.id });
    }
    const previewEntries = (await (await fetch(`${base}/api/tournament-entries`)).json()).data
      .filter((entry) => entry.tournament_id === previewTournament.id).map((entry) => entry.id);
    await put(`/api/tournaments/${previewTournament.id}/draw`, {
      ...runningDraw,
      configuration: { ...runningDraw.configuration, qualifierCount: 4, luckyLosers: true },
      groups: [previewEntries],
      brackets: {
        endRound: [1, 2, 3, 4].map((place) => ({ type: 'group', groupIndex: 0, place })),
        luckyLosers: [1, 2].map((index) => ({ type: 'lucky', index })),
      },
    });
    await put(`/api/tournaments/${previewTournament.id}/boards`, { count: 2 });
    const previewSchedule = [];
    for (let first = 0; first < previewEntries.length; first += 1) {
      for (let second = first + 1; second < previewEntries.length; second += 1) {
        previewSchedule.push({
          number: previewSchedule.length + 1, roundNumber: Math.floor(previewSchedule.length / 2) + 1,
          groupIndex: 0, label: 'Gruppe A',
          firstEntryId: previewEntries[first], secondEntryId: previewEntries[second],
        });
      }
    }
    await post(`/api/tournaments/${previewTournament.id}/start`, {
      ruleKey: 'group', rules, groupRanking: ['Siege', 'Leg-Differenz'], matches: previewSchedule,
      progressionPlan: {
        matches: [
          { number: 16, phaseName: 'Endrunde', label: 'Halbfinale', roundNumber: 1, bracketRound: 0,
            ruleKey: 'round-5', first: { type: 'group', groupIndex: 0, place: 1 },
            second: { type: 'group', groupIndex: 0, place: 4 } },
          { number: 17, phaseName: 'Endrunde', label: 'Halbfinale', roundNumber: 1, bracketRound: 0,
            ruleKey: 'round-5', first: { type: 'group', groupIndex: 0, place: 2 },
            second: { type: 'group', groupIndex: 0, place: 3 } },
          { number: 18, phaseName: 'Lucky Losers', label: 'Finale', roundNumber: 1, bracketRound: 0,
            ruleKey: 'lucky', first: { type: 'lucky', index: 1 }, second: { type: 'lucky', index: 2 } },
          { number: 19, phaseName: 'Endrunde', label: 'Finale', roundNumber: 2, bracketRound: 1,
            ruleKey: 'round-6', first: { type: 'outcome', matchNumber: 16, outcome: 'winner' },
            second: { type: 'outcome', matchNumber: 17, outcome: 'winner' } },
        ],
        rulesByPhase: { 'Endrunde:round-5': rules, 'Endrunde:round-6': rules, 'Lucky Losers:lucky': rules },
      },
    }, 200);
    const previewPath = `/api/tournaments/${previewTournament.id}/matches`;
    const previewUrl = `${base}${previewPath}`;
    const duringGroups = (await (await fetch(previewUrl)).json()).data;
    assert.deepEqual(duringGroups.plannedMatches, []);
    const previewRank = new Map(previewEntries.map((entryId, index) => [entryId, index]));
    for (const match of duringGroups.matches) {
      const [first, second] = match.participants;
      const firstWins = previewRank.get(first.tournamentEntryId) < previewRank.get(second.tournamentEntryId);
      await put(`${previewPath}/${match.id}/result`, {
        results: [
          { tournamentEntryId: first.tournamentEntryId, setsWon: firstWins ? 1 : 0, legsWon: firstWins ? 3 : 1 },
          { tournamentEntryId: second.tournamentEntryId, setsWon: firstWins ? 0 : 1, legsWon: firstWins ? 1 : 3 },
        ],
      });
    }
    const afterGroups = (await (await fetch(previewUrl)).json()).data;
    assert.equal(afterGroups.activePhase.name, 'Endrunde · Halbfinale');
    assert.deepEqual(afterGroups.plannedMatches, [{
      matchNumber: 18, phaseName: 'Lucky Losers', label: 'Finale',
      participants: [{ slot: 1, tournamentEntryId: previewEntries[4] }, { slot: 2, tournamentEntryId: previewEntries[5] }],
    }]);
    assert.equal(afterGroups.matches.some((match) => match.matchNumber === 18), false);
    assert.deepEqual((await (await fetch(`${previewUrl}?broadcast=1`)).json()).data.plannedMatches, afterGroups.plannedMatches);
    const previewSemifinals = afterGroups.matches.filter((match) => [16, 17].includes(match.matchNumber));
    for (const match of previewSemifinals) {
      await put(`${previewPath}/${match.id}/result`, {
        results: [
          { tournamentEntryId: match.participants[0].tournamentEntryId, setsWon: 1, legsWon: 3 },
          { tournamentEntryId: match.participants[1].tournamentEntryId, setsWon: 0, legsWon: 1 },
        ],
      });
    }
    const luckyActivated = (await (await fetch(previewUrl)).json()).data;
    assert.deepEqual(luckyActivated.plannedMatches, [{
      matchNumber: 19, phaseName: 'Endrunde', label: 'Finale',
      participants: previewSemifinals.map((match, index) => ({
        slot: index + 1, tournamentEntryId: match.participants[0].tournamentEntryId,
      })),
    }]);
    const luckyFinal = luckyActivated.matches.find((match) => match.matchNumber === 18);
    assert.deepEqual(luckyFinal.participants.map((participant) => participant.tournamentEntryId), [previewEntries[4], previewEntries[5]]);
    await put(`${previewPath}/${luckyFinal.id}/result`, {
      results: [
        { tournamentEntryId: luckyFinal.participants[0].tournamentEntryId, setsWon: 1, legsWon: 3 },
        { tournamentEntryId: luckyFinal.participants[1].tournamentEntryId, setsWon: 0, legsWon: 1 },
      ],
    });
    const finalActivated = (await (await fetch(previewUrl)).json()).data;
    assert.deepEqual(finalActivated.plannedMatches, []);
    const previewFinal = finalActivated.matches.find((match) => match.matchNumber === 19);
    await put(`${previewPath}/${previewFinal.id}/result`, {
      results: [
        { tournamentEntryId: previewFinal.participants[0].tournamentEntryId, setsWon: 1, legsWon: 3 },
        { tournamentEntryId: previewFinal.participants[1].tournamentEntryId, setsWon: 0, legsWon: 1 },
      ],
    });

    const largeTournament = (await post('/api/tournaments', { name: 'Large group' })).data;
    const peopleResult = await scopedDatabase.query(`
      INSERT INTO "${schema}".persons (first_name, last_name, gender)
      SELECT 'Player ' || n, 'Large', 'm' FROM generate_series(1, 256) AS n
      RETURNING id
    `);
    const largeEntries = await scopedDatabase.query(`
      INSERT INTO "${schema}".tournament_entries (tournament_id, person_id)
      SELECT $1, id FROM "${schema}".persons WHERE id = ANY($2::uuid[])
      RETURNING id
    `, [largeTournament.id, peopleResult.rows.map((row) => row.id)]);
    const largeIds = largeEntries.rows.map((row) => row.id);
    const drawWithGroups = (groupCount) => ({
      version: 1,
      configuration: {
        groupPhaseEnabled: true, groupCount, gamesPerPair: 1, qualifierCount: 4,
        placementPhaseEnabled: false, placementGames: false, luckyLosers: false,
      },
      groups: Array.from({ length: groupCount }, (_, group) =>
        largeIds.filter((_id, index) => index % groupCount === group)),
      directBracketEntries: null,
      brackets: { endRound: null, luckyLosers: null },
    });
    await put(`/api/tournaments/${largeTournament.id}/draw`, drawWithGroups(129), 400);
    await put(`/api/tournaments/${largeTournament.id}/draw`, drawWithGroups(128));
    const largeDraw = {
      version: 1,
      configuration: {
        groupPhaseEnabled: true, groupCount: 1, gamesPerPair: 1, qualifierCount: 4,
        placementPhaseEnabled: false, placementGames: false, luckyLosers: false,
      },
      groups: [largeIds],
      directBracketEntries: null,
      brackets: { endRound: null, luckyLosers: null },
    };
    await put(`/api/tournaments/${largeTournament.id}/draw`, largeDraw);
    const largeSchedule = [];
    for (let first = 0; first < largeIds.length; first += 1) {
      for (let second = first + 1; second < largeIds.length; second += 1) {
        largeSchedule.push({
          number: largeSchedule.length + 1, roundNumber: first + 1, groupIndex: 0,
          firstEntryId: largeIds[first], secondEntryId: largeIds[second],
        });
      }
    }
    const largeStart = {
      ruleKey: 'group',
      rules,
      groupRanking: [],
      matches: largeSchedule,
      progressionPlan: { matches: [], rulesByPhase: {} },
    };
    await post(`/api/tournaments/${largeTournament.id}/start`, {
      ...largeStart, matches: largeSchedule.slice(1),
    }, 400);
    await post(`/api/tournaments/${largeTournament.id}/start`, largeStart, 200);
    const counts = await admin.query(`
      SELECT
        (SELECT count(*)::int FROM "${schema}".tournament_matches WHERE tournament_id = $1) AS matches,
        (SELECT count(*)::int FROM "${schema}".tournament_match_participants WHERE tournament_id = $1) AS participants
    `, [largeTournament.id]);
    assert.deepEqual(counts.rows[0], { matches: 32640, participants: 65280 });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    if (scopedDatabase) await scopedDatabase.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
