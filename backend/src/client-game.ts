import { Router } from 'express';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import {
  average,
  checkoutRate,
  isValidTeamOrder,
  parseDarts,
  replayGame,
} from './game-engine.js';
import { refreshMatchStatistics } from './match-statistics.js';
import type {
  ComputedVisit,
  GameDart,
  GameParty,
  GameRules,
  GameVisitRecord,
} from './game-engine.js';
import { database } from './database.js';
import { lockClientAssignment, problem } from './clients.js';
import { advanceTournament } from './tournament-progression.js';

export const clientGameRouter = Router();

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class GameHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type MatchContext = {
  id: string;
  tournament_id: string;
  board_number: number;
  match_status: string;
  phase_status: string;
  tournament_status: string;
  sets_to_win: number;
  legs_to_win: number;
  starting_score: number;
  start_rule: GameRules['startRule'];
  checkout_rule: GameRules['checkoutRule'];
  bull_out_rule: GameRules['bullOutRule'];
};

type ClientGameParty = Omit<GameParty, 'members'> & {
  members: Array<GameParty['members'][number] & { firstName: string; lastName: string }>;
};

async function getMatchContext(
  client: PoolClient,
  matchId: string,
  tournamentId: string,
  boardNumber: number,
  lock = false,
  allowCompleted = false,
): Promise<MatchContext> {
  const result = await client.query(
    `SELECT tm.id, tm.tournament_id, tm.board_number, tm.status AS match_status,
            tp.status AS phase_status, t.status AS tournament_status,
            tpr.sets_to_win, tpr.legs_to_win, tpr.starting_score,
            tpr.start_rule, tpr.checkout_rule, tpr.bull_out_rule
     FROM tournament_matches tm
     JOIN tournaments t ON t.id = tm.tournament_id
     JOIN tournament_phases tp ON tp.id = tm.phase_id
     JOIN tournament_phase_rules tpr ON tpr.phase_id = tp.id
     WHERE tm.id = $1 AND tm.tournament_id = $2 AND tm.board_number = $3
     ${lock ? 'FOR UPDATE OF tm, tp, t' : ''}`,
    [matchId, tournamentId, boardNumber],
  );
  if (!result.rowCount) throw new GameHttpError(404, 'MATCH_NOT_FOUND', 'Das Spiel ist diesem Dartboard nicht zugewiesen.');
  const match = result.rows[0] as MatchContext;
  if (match.tournament_status !== 'running' || match.phase_status !== 'in_progress') {
    throw new GameHttpError(409, 'MATCH_NOT_ACTIVE', 'Das Spiel ist in dieser Turnierphase nicht verfügbar.');
  }
  if (!['scheduled', 'in_progress'].includes(match.match_status)
    && !(allowCompleted && match.match_status === 'completed')) {
    throw new GameHttpError(409, 'MATCH_NOT_ACTIVE', 'Das Spiel wurde bereits abgeschlossen.');
  }
  return match;
}

async function getParties(client: PoolClient, matchId: string): Promise<ClientGameParty[]> {
  const entries = await client.query(
    `SELECT tmp.tournament_entry_id AS id, tmp.slot,
            COALESCE(team.name, NULLIF(person.nickname, ''), concat_ws(' ', person.first_name, person.last_name)) AS name
     FROM tournament_match_participants tmp
     JOIN tournament_entries te ON te.id = tmp.tournament_entry_id
     LEFT JOIN teams team ON team.id = te.team_id
     LEFT JOIN persons person ON person.id = te.person_id
     WHERE tmp.match_id = $1 ORDER BY tmp.slot`,
    [matchId],
  );
  const entryIds = entries.rows.map((row) => row.id as string);
  if (entryIds.length !== 2) throw new GameHttpError(409, 'MATCH_NOT_READY', 'Für dieses Spiel stehen nicht beide Parteien fest.');
  const members = await client.query(
    `SELECT tem.tournament_entry_id AS entry_id, p.id, p.first_name, p.last_name, p.nickname
     FROM tournament_entry_members tem
     JOIN persons p ON p.id = tem.person_id
     WHERE tem.tournament_entry_id = ANY($1::uuid[])
     ORDER BY tem.tournament_entry_id, p.first_name, p.last_name, p.id`,
    [entryIds],
  );
  return entries.rows.map((entry) => ({
    id: entry.id as string,
    slot: Number(entry.slot) as 1 | 2,
    name: entry.name as string,
    members: members.rows
      .filter((member) => member.entry_id === entry.id)
      .map((member) => ({
        id: member.id as string,
        name: `${member.first_name} ${member.last_name}`,
        firstName: member.first_name as string,
        lastName: member.last_name as string,
        nickname: member.nickname as string | null,
      })),
  }));
}

async function loadGameState(client: PoolClient, match: MatchContext) {
  await client.query(
    `INSERT INTO tournament_match_game_states (match_id, tournament_id)
     VALUES ($1, $2) ON CONFLICT (match_id) DO NOTHING`,
    [match.id, match.tournament_id],
  );
  const stateResult = await client.query(
    `SELECT revision, status, setup, snapshot, winner_tournament_entry_id
     FROM tournament_match_game_states WHERE match_id = $1`,
    [match.id],
  );
  const visitResult = await client.query(
    `SELECT id, turn_number, darts FROM tournament_match_visits
     WHERE match_id = $1 ORDER BY turn_number`,
    [match.id],
  );
  return {
    revision: Number(stateResult.rows[0].revision),
    status: stateResult.rows[0].status as string,
    setup: stateResult.rows[0].setup as Record<string, unknown>,
    visits: visitResult.rows.map((visit) => ({
      id: visit.id as string,
      turnNumber: Number(visit.turn_number),
      darts: visit.darts as GameDart[],
    })),
    winnerEntryId: stateResult.rows[0].winner_tournament_entry_id as string | null,
  };
}

function getRules(match: MatchContext): GameRules {
  return {
    startingScore: Number(match.starting_score),
    setsToWin: Number(match.sets_to_win),
    legsToWin: Number(match.legs_to_win),
    startRule: match.start_rule,
    checkoutRule: match.checkout_rule,
    bullOutRule: match.bull_out_rule,
  };
}

function getStatistics(snapshot: ReturnType<typeof replayGame>['snapshot'], parties: GameParty[]) {
  return parties.map((party) => {
    const members = party.members.map((member) => {
      const stats = snapshot.playerStats[member.id];
      return {
        personId: member.id,
        name: member.nickname || member.name,
        points: stats.points,
        darts: stats.darts,
        average: average(stats),
        bouncers: stats.bouncers,
        checkoutAttempts: stats.checkoutAttempts,
        successfulCheckouts: stats.successfulCheckouts,
        checkoutRate: checkoutRate(stats),
      };
    });
    const combined = members.reduce((stats, member) => ({
      points: stats.points + member.points,
      darts: stats.darts + member.darts,
      checkoutAttempts: stats.checkoutAttempts + member.checkoutAttempts,
      successfulCheckouts: stats.successfulCheckouts + member.successfulCheckouts,
    }), { points: 0, darts: 0, checkoutAttempts: 0, successfulCheckouts: 0 });
    return {
      tournamentEntryId: party.id,
      members,
      points: combined.points,
      darts: combined.darts,
      average: average(combined),
      checkoutAttempts: combined.checkoutAttempts,
      successfulCheckouts: combined.successfulCheckouts,
      checkoutRate: checkoutRate(combined),
    };
  });
}

function currentVisitPayload(visits: ComputedVisit[]) {
  const latest = new Map<string, ComputedVisit>();
  for (const visit of visits) latest.set(visit.tournamentEntryId, visit);
  return [...latest.values()];
}

async function buildGamePayload(client: PoolClient, match: MatchContext) {
  const parties = await getParties(client, match.id);
  const state = await loadGameState(client, match);
  const replay = replayGame(getRules(match), parties, state.setup, state.visits);
  const checkoutRouteResult = await client.query<{
    score: number;
    darts_required: number;
    route: string[];
  }>(
    `SELECT score, darts_required, route
     FROM checkout_routes
     ORDER BY score, darts_required`,
  );
  return {
    match: {
      id: match.id,
      status: match.match_status,
      rules: getRules(match),
      parties: parties.map((party) => ({
        id: party.id,
        slot: party.slot,
        name: party.name,
        members: party.members.map((member) => ({
          id: member.id,
          name: member.name,
          firstName: member.firstName,
          lastName: member.lastName,
          nickname: member.nickname,
        })),
      })),
    },
    game: {
      status: state.status,
      revision: state.revision,
      setup: state.setup,
      snapshot: replay.snapshot,
      visits: replay.visits,
      lastVisits: currentVisitPayload(replay.visits),
      statistics: getStatistics(replay.snapshot, parties),
      checkoutRoutes: checkoutRouteResult.rows.map((route) => ({
        score: Number(route.score),
        dartsRequired: Number(route.darts_required),
        route: route.route,
      })),
      winnerEntryId: replay.snapshot.winnerEntryId,
    },
  };
}

async function lockGameSession(client: PoolClient, req: Request) {
  const assignment = await lockClientAssignment(client, req);
  if (!assignment) throw new GameHttpError(401, 'CLIENT_UNAUTHORIZED', 'Die Client-Zuordnung ist nicht mehr gültig.');
  const sessionId = req.get('x-client-session');
  if (!sessionId || !uuidPattern.test(sessionId)) {
    throw new GameHttpError(400, 'CLIENT_SESSION_REQUIRED', 'Die Browser-Session ist ungültig. Bitte lade die Seite neu.');
  }
  const session = await client.query(
    'SELECT active_session_id FROM tournament_board_clients WHERE id = $1',
    [assignment.clientId],
  );
  if (session.rows[0]?.active_session_id !== sessionId) {
    throw new GameHttpError(409, 'CLIENT_SESSION_REPLACED', 'Diese Browser-Session wurde durch eine neuere Session ersetzt.');
  }
  return assignment;
}

function validateRevision(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) {
    throw new GameHttpError(400, 'VALIDATION_ERROR', 'Die Spielrevision ist ungültig.');
  }
  return Number(value);
}

function checkRevision(actual: number, expected: number) {
  if (actual !== expected) {
    throw new GameHttpError(409, 'GAME_REVISION_CONFLICT', 'Der Spielstand wurde zwischenzeitlich geändert. Bitte aktualisiere die Ansicht.');
  }
}

async function openTransaction(res: Response) {
  try {
    const client = await database.connect();
    await client.query('BEGIN');
    return client;
  } catch (error) {
    console.error('Failed to connect while handling client game:', error);
    problem(res, 500, 'INTERNAL_ERROR', 'Der Spielstand konnte nicht geladen werden.');
    return null;
  }
}

async function finishRequest(
  client: PoolClient,
  res: Response,
  operation: (client: PoolClient) => Promise<unknown>,
) {
  try {
    const data = await operation(client);
    await client.query('COMMIT');
    return res.json({ ok: true, data });
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Failed to roll back client game transaction:', rollbackError);
    }
    if (error instanceof GameHttpError) {
      return problem(res, error.status, error.code, error.message);
    }
    if (error instanceof Error && (
      error.message.startsWith('Bull-Off')
      || error.message.startsWith('Game has already ended')
      || error.message.startsWith('A visit must')
      || error.message.startsWith('A visit cannot')
    )) {
      return problem(res, 400, 'INVALID_GAME_ACTION', error.message);
    }
    console.error('Failed to handle client game:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Der Spielstand konnte nicht gespeichert werden.');
  } finally {
    client.release();
  }
}

async function ensureBoardAvailable(client: PoolClient, match: MatchContext) {
  const activeMatch = await client.query(
    `SELECT 1 FROM tournament_matches
     WHERE tournament_id = $1 AND board_number = $2 AND status = 'in_progress' AND id <> $3
     LIMIT 1`,
    [match.tournament_id, match.board_number, match.id],
  );
  if (activeMatch.rowCount) {
    throw new GameHttpError(409, 'BOARD_BUSY', 'Auf diesem Dartboard läuft bereits ein anderes Spiel.');
  }
}

async function requireMatch(
  client: PoolClient,
  req: Request,
  matchId: string,
  lock = false,
  allowCompleted = false,
) {
  if (!uuidPattern.test(matchId)) throw new GameHttpError(400, 'VALIDATION_ERROR', 'Die Spiel-ID ist ungültig.');
  const assignment = await lockGameSession(client, req);
  const match = await getMatchContext(
    client,
    matchId,
    assignment.tournamentId,
    assignment.boardNumber,
    lock,
    allowCompleted,
  );
  if (match.match_status === 'scheduled') {
    await ensureBoardAvailable(client, match);
  }
  return match;
}

clientGameRouter.get('/api/client/matches/:matchId/game', async (req, res) => {
  const client = await openTransaction(res);
  if (!client) return;
  return finishRequest(client, res, async (transaction) => {
    const match = await requireMatch(transaction, req, req.params.matchId);
    return buildGamePayload(transaction, match);
  });
});

clientGameRouter.put('/api/client/matches/:matchId/start', async (req, res) => {
  const client = await openTransaction(res);
  if (!client) return;
  return finishRequest(client, res, async (transaction) => {
    const expectedRevision = validateRevision(req.body?.expectedRevision);
    const match = await requireMatch(transaction, req, req.params.matchId, true);
    const state = await loadGameState(transaction, match);
    checkRevision(state.revision, expectedRevision);
    if (state.status !== 'ready' || state.visits.length) {
      throw new GameHttpError(409, 'GAME_ALREADY_STARTED', 'Dieses Spiel wurde bereits gestartet.');
    }
    const parties = await getParties(transaction, match.id);
    const teamFirstThrowers = req.body?.teamFirstThrowers;
    if (!isValidTeamOrder(parties, teamFirstThrowers)) {
      throw new GameHttpError(400, 'VALIDATION_ERROR', 'Bitte wähle für jede Partei einen Anfangswerfer aus.');
    }
    const bullOffWinnerEntryId = req.body?.bullOffWinnerEntryId;
    if (match.bull_out_rule === 'no_bullout') {
      if (bullOffWinnerEntryId !== undefined && bullOffWinnerEntryId !== null) {
        throw new GameHttpError(400, 'VALIDATION_ERROR', 'Für dieses Spiel ist kein Bull-Off aktiviert.');
      }
    } else if (typeof bullOffWinnerEntryId !== 'string'
      || !parties.some((party) => party.id === bullOffWinnerEntryId)) {
      throw new GameHttpError(400, 'VALIDATION_ERROR', 'Bitte wähle die Gewinnerpartei des Bull-Offs aus.');
    }
    await ensureBoardAvailable(transaction, match);
    const setup = { teamFirstThrowers, bullOffWinnerEntryId: bullOffWinnerEntryId || null };
    const replay = replayGame(getRules(match), parties, setup, []);
    const gameStatus = match.bull_out_rule === 'no_bullout' ? 'ready' : 'playing';
    await transaction.query(
      `UPDATE tournament_match_game_states
       SET revision = revision + 1, status = $2, setup = $3::jsonb,
           snapshot = $4::jsonb, winner_tournament_entry_id = NULL, updated_at = now()
       WHERE match_id = $1`,
      [match.id, gameStatus, JSON.stringify(setup), JSON.stringify(replay.snapshot)],
    );
    if (match.bull_out_rule !== 'no_bullout') {
      await transaction.query(
        `UPDATE tournament_matches
         SET status = 'in_progress', started_at = COALESCE(started_at, now()), updated_at = now()
         WHERE id = $1 AND status = 'scheduled'`,
        [match.id],
      );
    }
    return buildGamePayload(transaction, match);
  });
});

clientGameRouter.put('/api/client/matches/:matchId/bull-off', async (req, res) => {
  const client = await openTransaction(res);
  if (!client) return;
  return finishRequest(client, res, async (transaction) => {
    const expectedRevision = validateRevision(req.body?.expectedRevision);
    const match = await requireMatch(transaction, req, req.params.matchId, true);
    const state = await loadGameState(transaction, match);
    checkRevision(state.revision, expectedRevision);
    if (match.bull_out_rule === 'no_bullout' || state.status !== 'playing' || state.visits.length) {
      throw new GameHttpError(409, 'BULL_OFF_LOCKED', 'Das Bull-Off kann nicht mehr geändert werden.');
    }
    const parties = await getParties(transaction, match.id);
    const winnerEntryId = req.body?.bullOffWinnerEntryId;
    if (typeof winnerEntryId !== 'string' || !parties.some((party) => party.id === winnerEntryId)) {
      throw new GameHttpError(400, 'VALIDATION_ERROR', 'Bitte wähle eine gültige Gewinnerpartei aus.');
    }
    const setup = { ...state.setup, bullOffWinnerEntryId: winnerEntryId };
    const replay = replayGame(getRules(match), parties, setup, []);
    await transaction.query(
      `UPDATE tournament_match_game_states
       SET revision = revision + 1, setup = $2::jsonb, snapshot = $3::jsonb, updated_at = now()
       WHERE match_id = $1`,
      [match.id, JSON.stringify(setup), JSON.stringify(replay.snapshot)],
    );
    return buildGamePayload(transaction, match);
  });
});

clientGameRouter.post('/api/client/matches/:matchId/visits', async (req, res) => {
  const client = await openTransaction(res);
  if (!client) return;
  return finishRequest(client, res, async (transaction) => {
    const expectedRevision = validateRevision(req.body?.expectedRevision);
    const match = await requireMatch(transaction, req, req.params.matchId, true);
    const state = await loadGameState(transaction, match);
    checkRevision(state.revision, expectedRevision);
    const configuredWithoutBullOff = state.status === 'ready'
      && match.bull_out_rule === 'no_bullout'
      && isValidTeamOrder(await getParties(transaction, match.id), state.setup.teamFirstThrowers);
    if (state.status !== 'playing' && !configuredWithoutBullOff) {
      throw new GameHttpError(409, 'GAME_NOT_PLAYING', 'Dieses Spiel nimmt derzeit keine Aufnahmen entgegen.');
    }
    const darts = parseDarts(req.body?.darts);
    if (!darts) throw new GameHttpError(400, 'VALIDATION_ERROR', 'Die Dart-Aufnahme ist ungültig.');
    const parties = await getParties(transaction, match.id);
    const replay = replayGame(getRules(match), parties, state.setup, [
      ...state.visits,
      { id: '', turnNumber: state.visits.length + 1, darts },
    ]);
    const visit = replay.visits[replay.visits.length - 1];
    if (!visit) throw new GameHttpError(400, 'INVALID_GAME_ACTION', 'Die Aufnahme konnte nicht berechnet werden.');

    await ensureBoardAvailable(transaction, match);
    await transaction.query(
      `INSERT INTO tournament_match_visits
         (match_id, turn_number, set_number, leg_number, tournament_entry_id, person_id,
          darts, start_score, end_score, awarded_points, darts_thrown, was_bust, checkout, checkout_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)`,
      [
        match.id, visit.turnNumber, visit.setNumber, visit.legNumber,
        visit.tournamentEntryId, visit.playerId, JSON.stringify(visit.darts),
        visit.startScore, visit.endScore, visit.awardedPoints, visit.dartsThrown,
        visit.wasBust, visit.checkout, visit.checkoutAttempts,
      ],
    );
    const status = replay.snapshot.winnerEntryId ? 'awaiting_confirmation' : 'playing';
    await transaction.query(
      `UPDATE tournament_match_game_states
       SET revision = revision + 1, status = $2, snapshot = $3::jsonb,
           winner_tournament_entry_id = $4, updated_at = now()
       WHERE match_id = $1`,
      [match.id, status, JSON.stringify(replay.snapshot), replay.snapshot.winnerEntryId],
    );
    await transaction.query(
      `UPDATE tournament_matches
       SET status = 'in_progress', started_at = COALESCE(started_at, now()), updated_at = now()
       WHERE id = $1 AND status = 'scheduled'`,
      [match.id],
    );
    return buildGamePayload(transaction, match);
  });
});

clientGameRouter.put('/api/client/matches/:matchId/visits/:turnNumber', async (req, res) => {
  const client = await openTransaction(res);
  if (!client) return;
  return finishRequest(client, res, async (transaction) => {
    const expectedRevision = validateRevision(req.body?.expectedRevision);
    const turnNumber = Number(req.params.turnNumber);
    if (!Number.isSafeInteger(turnNumber) || turnNumber < 1) {
      throw new GameHttpError(400, 'VALIDATION_ERROR', 'Die Aufnahmenummer ist ungültig.');
    }
    const match = await requireMatch(transaction, req, req.params.matchId, true);
    const state = await loadGameState(transaction, match);
    checkRevision(state.revision, expectedRevision);
    if (!['playing', 'awaiting_confirmation'].includes(state.status)) {
      throw new GameHttpError(409, 'GAME_NOT_EDITABLE', 'Dieses Spiel kann nicht mehr korrigiert werden.');
    }
    const darts = parseDarts(req.body?.darts);
    if (!darts) throw new GameHttpError(400, 'VALIDATION_ERROR', 'Die Dart-Aufnahme ist ungültig.');
    const parties = await getParties(transaction, match.id);
    const replay = replayGame(getRules(match), parties, state.setup, state.visits);
    const allowedTurns = new Set(replay.snapshot.lastVisits
      ? Object.values(replay.snapshot.lastVisits).map((visit) => Number(visit.turnNumber))
      : []);
    if (!allowedTurns.has(turnNumber)) {
      throw new GameHttpError(409, 'VISIT_NOT_EDITABLE', 'Nur die jeweils letzte Aufnahme beider Parteien kann korrigiert werden.');
    }
    const updatedVisits = state.visits.map((visit) => visit.turnNumber === turnNumber
      ? { ...visit, darts } : visit);
    let updatedReplay;
    try {
      updatedReplay = replayGame(getRules(match), parties, state.setup, updatedVisits);
    } catch (error) {
      if (error instanceof Error) {
        throw new GameHttpError(400, 'INVALID_CORRECTION', error.message);
      }
      throw error;
    }
    for (const visit of updatedReplay.visits) {
      await transaction.query(
        `UPDATE tournament_match_visits
         SET set_number = $3, leg_number = $4, tournament_entry_id = $5, person_id = $6,
             darts = $7::jsonb, start_score = $8, end_score = $9, awarded_points = $10,
             darts_thrown = $11, was_bust = $12, checkout = $13,
             checkout_attempts = $14, updated_at = now()
         WHERE match_id = $1 AND turn_number = $2`,
        [
          match.id, visit.turnNumber, visit.setNumber, visit.legNumber,
          visit.tournamentEntryId, visit.playerId, JSON.stringify(visit.darts),
          visit.startScore, visit.endScore, visit.awardedPoints, visit.dartsThrown,
          visit.wasBust, visit.checkout, visit.checkoutAttempts,
        ],
      );
    }
    const status = updatedReplay.snapshot.winnerEntryId ? 'awaiting_confirmation' : 'playing';
    await transaction.query(
      `UPDATE tournament_match_game_states
       SET revision = revision + 1, status = $2, snapshot = $3::jsonb,
           winner_tournament_entry_id = $4, updated_at = now()
       WHERE match_id = $1`,
      [match.id, status, JSON.stringify(updatedReplay.snapshot), updatedReplay.snapshot.winnerEntryId],
    );
    return buildGamePayload(transaction, match);
  });
});

clientGameRouter.post('/api/client/matches/:matchId/complete', async (req, res) => {
  const client = await openTransaction(res);
  if (!client) return;
  return finishRequest(client, res, async (transaction) => {
    const expectedRevision = validateRevision(req.body?.expectedRevision);
    const match = await requireMatch(transaction, req, req.params.matchId, true, true);
    const state = await loadGameState(transaction, match);
    checkRevision(state.revision, expectedRevision);
    if (state.status === 'completed') {
      return { winnerEntryId: state.winnerEntryId, alreadyCompleted: true };
    }
    if (state.status !== 'awaiting_confirmation') {
      throw new GameHttpError(409, 'GAME_NOT_COMPLETE', 'Das Spiel ist noch nicht bereit zum Abschließen.');
    }
    const parties = await getParties(transaction, match.id);
    const replay = replayGame(getRules(match), parties, state.setup, state.visits);
    const winnerEntryId = replay.snapshot.winnerEntryId;
    if (!winnerEntryId) {
      throw new GameHttpError(409, 'GAME_NOT_COMPLETE', 'Der Spielstand enthält keine Gewinnbedingung.');
    }
    for (const party of parties) {
      await transaction.query(
        `INSERT INTO tournament_match_entry_results (match_id, tournament_entry_id, sets_won, legs_won)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (match_id, tournament_entry_id) DO UPDATE
         SET sets_won = EXCLUDED.sets_won, legs_won = EXCLUDED.legs_won`,
        [match.id, party.id, replay.snapshot.setsWon[party.id], replay.snapshot.legsWon[party.id]],
      );
    }
    await transaction.query(
      `INSERT INTO tournament_match_results (match_id, tournament_entry_id)
       VALUES ($1, $2)
       ON CONFLICT (match_id) DO UPDATE
       SET tournament_entry_id = EXCLUDED.tournament_entry_id, recorded_at = now()`,
      [match.id, winnerEntryId],
    );
    await transaction.query(
      `UPDATE tournament_matches
       SET status = 'completed', started_at = COALESCE(started_at, now()),
           completed_at = now(), updated_at = now()
       WHERE id = $1`,
      [match.id],
    );
    await transaction.query(
      `UPDATE tournament_match_game_states
       SET revision = revision + 1, status = 'completed',
           winner_tournament_entry_id = $2, snapshot = $3::jsonb, updated_at = now()
       WHERE match_id = $1`,
      [match.id, winnerEntryId, JSON.stringify(replay.snapshot)],
    );
    await refreshMatchStatistics(transaction, match.id);
    await advanceTournament(transaction, match.tournament_id);
    return { winnerEntryId, alreadyCompleted: false };
  });
});
