import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { database } from './database.js';
import { plannedMatchCount } from './match-schedule.js';
import type { TournamentDraw } from './match-schedule.js';

export const clientRouter = Router();

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cookieName = 'dart_client';
const tokenPattern = /^[a-f0-9]{64}$/;

export function problem(res: Response, status: number, code: string, detail: string) {
  return res.status(status).type('application/problem+json').json({
    type: 'about:blank', title: detail, status, detail, code, message: detail,
  });
}

function tokenFromCookie(req: Request): string | null {
  const cookies = (req.get('cookie') || '').split(';');
  const cookie = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`));
  const value = cookie?.slice(cookieName.length + 1);
  return value && tokenPattern.test(value) ? value : null;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function lockClientAssignment(
  client: PoolClient,
  req: Request,
): Promise<{ tournamentId: string; boardNumber: number; clientId: string } | null> {
  const token = tokenFromCookie(req);
  if (!token) return null;
  await client.query('SELECT pg_advisory_xact_lock(827364827365)');
  const tournament = await client.query(
    `SELECT id FROM tournaments WHERE client_active AND status IN ('draft', 'open', 'running') FOR UPDATE`,
  );
  if (!tournament.rowCount) return null;
  const assignment = await client.query(
    `SELECT id, board_number FROM tournament_board_clients
     WHERE tournament_id = $1 AND client_secret_hash = $2 AND revoked_at IS NULL
       AND board_number IS NOT NULL AND reservation_expires_at > clock_timestamp() AND token_expires_at > clock_timestamp()
     FOR UPDATE`,
    [tournament.rows[0].id, hashToken(token)],
  );
  return assignment.rowCount ? {
    tournamentId: tournament.rows[0].id as string,
    boardNumber: assignment.rows[0].board_number as number,
    clientId: assignment.rows[0].id as string,
  } : null;
}

export async function lockClientTournament(client: PoolClient, req: Request): Promise<string | null> {
  const assignment = await lockClientAssignment(client, req);
  return assignment?.tournamentId || null;
}

function setToken(res: Response, req: Request, token: string) {
  const secure = req.secure || req.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
  res.cookie(cookieName, token, { httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge: 86400000 });
}

clientRouter.get('/api/client/matches', async (req, res) => {
  let client: PoolClient;
  try {
    client = await database.connect();
  } catch (error) {
    console.error('Failed to connect while loading client matches:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Spiele konnten nicht geladen werden.');
  }
  try {
    await client.query('BEGIN');
    const assignment = await lockClientAssignment(client, req);
    if (!assignment) {
      await client.query('ROLLBACK');
      return problem(res, 401, 'CLIENT_UNAUTHORIZED', 'Die Client-Zuordnung ist nicht mehr gültig.');
    }
    await rebalanceTournamentMatches(client, assignment.tournamentId);
    const currentAssignment = await lockClientAssignment(client, req);
    if (!currentAssignment) {
      await client.query('ROLLBACK');
      return problem(res, 401, 'CLIENT_UNAUTHORIZED', 'Die Client-Zuordnung ist nicht mehr gültig.');
    }
    const tournamentResult = await client.query<{ draw: TournamentDraw | null; status: string }>(
      'SELECT draw, status FROM tournaments WHERE id = $1',
      [currentAssignment.tournamentId],
    );
    const tournament = tournamentResult.rows[0];
    if (!tournament || (tournament.status === 'running' && !tournament.draw)) {
      throw new Error('Running tournament has no saved draw');
    }
    const matchCountResult = await client.query(
      'SELECT COALESCE(max(match_number), 0) AS match_count FROM tournament_matches WHERE tournament_id = $1',
      [currentAssignment.tournamentId],
    );
    const totalMatches = Math.max(
      tournament.draw ? plannedMatchCount(tournament.draw) : 0,
      Number(matchCountResult.rows[0].match_count),
    );
    const result = await client.query(
      `SELECT
         tm.id, tm.match_number, tm.round_number, tm.display_label, tm.status AS match_status,
         tp.phase_type, tp.name AS phase_name, tp.status AS phase_status,
         tpr.sets_to_win, tpr.legs_to_win, tpr.starting_score,
         tpr.start_rule, tpr.checkout_rule, tpr.bull_out_rule,
         tmp.slot, tmp.tournament_entry_id,
         COALESCE(team.name, NULLIF(person.nickname, ''), concat_ws(' ', person.first_name, person.last_name)) AS participant_name,
         COALESCE((tmgs.snapshot->'setsWon'->>tmp.tournament_entry_id::text)::int, ter.sets_won, 0) AS sets_won,
         COALESCE((tmgs.snapshot->'legsWon'->>tmp.tournament_entry_id::text)::int, ter.legs_won, 0) AS legs_won,
         tmgs.status AS game_status,
         tmr.tournament_entry_id AS winner_entry_id
       FROM tournament_matches tm
       JOIN tournament_phases tp ON tp.id = tm.phase_id
       LEFT JOIN tournament_phase_rules tpr ON tpr.phase_id = tp.id
       LEFT JOIN tournament_match_participants tmp ON tmp.match_id = tm.id
       LEFT JOIN tournament_entries te ON te.id = tmp.tournament_entry_id
       LEFT JOIN persons person ON person.id = te.person_id
       LEFT JOIN teams team ON team.id = te.team_id
       LEFT JOIN tournament_match_entry_results ter
         ON ter.match_id = tm.id AND ter.tournament_entry_id = tmp.tournament_entry_id
       LEFT JOIN tournament_match_game_states tmgs ON tmgs.match_id = tm.id
       LEFT JOIN tournament_match_results tmr ON tmr.match_id = tm.id
       WHERE tm.tournament_id = $1 AND tm.board_number = $2
         AND tm.status IN ('scheduled', 'in_progress')
       ORDER BY tm.match_number, tmp.slot`,
      [currentAssignment.tournamentId, currentAssignment.boardNumber],
    );
    const matchesById = new Map<string, Record<string, unknown> & { participants: unknown[] }>();
    for (const row of result.rows) {
      let match = matchesById.get(row.id as string);
      if (!match) {
        match = {
          id: row.id,
          matchNumber: row.match_number,
          roundNumber: row.round_number,
          label: row.display_label,
          status: row.match_status,
          phaseType: row.phase_type,
          phaseName: row.phase_name,
          phaseStatus: row.phase_status,
          rules: row.sets_to_win === null ? null : {
            setsToWin: row.sets_to_win,
            legsToWin: row.legs_to_win,
            startingScore: row.starting_score,
            startRule: row.start_rule,
            checkoutRule: row.checkout_rule,
            bullOutRule: row.bull_out_rule,
          },
          winnerEntryId: row.winner_entry_id,
          gameStatus: row.game_status || 'ready',
          participants: [],
        };
        matchesById.set(row.id as string, match);
      }
      if (row.tournament_entry_id) {
        match.participants.push({
          slot: row.slot,
          tournamentEntryId: row.tournament_entry_id,
          name: row.participant_name,
          setsWon: row.sets_won,
          legsWon: row.legs_won,
        });
      }
    }
    await client.query('COMMIT');
    return res.json({
      ok: true,
      data: { boardNumber: currentAssignment.boardNumber, totalMatches, matches: [...matchesById.values()] },
    });
  } catch (error) {
    await rollback(client);
    console.error('Failed to load client matches:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Spiele konnten nicht geladen werden.');
  } finally {
    client.release();
  }
});

async function rollback(client: PoolClient) {
  try {
    await client.query('ROLLBACK');
  } catch (error) {
    console.error('Failed to roll back client transaction:', error);
  }
}

async function releaseExpired(client: PoolClient, tournamentId: string) {
  await client.query(
    `UPDATE tournament_board_clients
     SET board_number = NULL, revoked_at = now(), updated_at = now()
     WHERE tournament_id = $1 AND board_number IS NOT NULL
       AND (reservation_expires_at <= now() OR token_expires_at <= now())`,
    [tournamentId],
  );
}

async function rebalanceTournamentMatches(
  client: PoolClient,
  tournamentId: string,
  options: { targetBoardCount?: number; compactClients?: boolean } = {},
): Promise<boolean> {
  const tournamentResult = await client.query(
    'SELECT status, dartboard_count FROM tournaments WHERE id = $1 FOR UPDATE',
    [tournamentId],
  );
  if (!tournamentResult.rowCount || tournamentResult.rows[0].status !== 'running') return true;

  const boardCount = options.targetBoardCount ?? tournamentResult.rows[0].dartboard_count as number;
  await releaseExpired(client, tournamentId);
  const activeBoardsResult = await client.query(
    `SELECT DISTINCT board_number
     FROM tournament_matches
     WHERE tournament_id = $1 AND status = 'in_progress' AND board_number IS NOT NULL
     ORDER BY board_number`,
    [tournamentId],
  );
  const activeBoards = activeBoardsResult.rows.map((row) => Number(row.board_number));
  if (options.compactClients && activeBoards.length > boardCount) return false;

  const assignedClients = await client.query(
    `SELECT id, board_number,
            COALESCE(last_heartbeat_at > now() - (SELECT (settings->'clientTimeouts'->>'offlineMinutes')::int FROM general_settings WHERE id = 1) * interval '1 minute', false)
              AND reservation_expires_at > now() AND token_expires_at > now() AS online
     FROM tournament_board_clients
     WHERE tournament_id = $1 AND board_number IS NOT NULL AND revoked_at IS NULL
     ORDER BY board_number
     FOR UPDATE`,
    [tournamentId],
  );

  let boardMapping = new Map<number, number>();
  let clientsForScheduling = assignedClients.rows;
  if (options.compactClients) {
    const activeBoardSet = new Set(activeBoards);
    const pinnedClients = assignedClients.rows.filter((row) => activeBoardSet.has(Number(row.board_number)));
    const idleClients = assignedClients.rows
      .filter((row) => !activeBoardSet.has(Number(row.board_number)))
      .sort((first, second) => Number(second.online) - Number(first.online)
        || Number(first.board_number) - Number(second.board_number));
    const retainedIdleClients = idleClients.slice(0, boardCount - activeBoards.length);
    const removedClientIds = idleClients.slice(boardCount - activeBoards.length).map((row) => row.id as string);
    let nextBoardNumber = 1;
    for (const boardNumber of activeBoards) boardMapping.set(boardNumber, nextBoardNumber++);
    for (const row of retainedIdleClients) boardMapping.set(Number(row.board_number), nextBoardNumber++);

    await client.query(
      `UPDATE tournament_board_clients
       SET board_number = NULL, updated_at = now()
       WHERE tournament_id = $1 AND board_number IS NOT NULL`,
      [tournamentId],
    );
    if (removedClientIds.length) {
      await client.query(
        `UPDATE tournament_board_clients
         SET revoked_at = now(), updated_at = now()
         WHERE id = ANY($1::uuid[])`,
        [removedClientIds],
      );
    }
    for (const row of [...pinnedClients, ...retainedIdleClients]) {
      const newBoardNumber = boardMapping.get(Number(row.board_number));
      await client.query(
        'UPDATE tournament_board_clients SET board_number = $2, updated_at = now() WHERE id = $1',
        [row.id, newBoardNumber],
      );
    }
    for (const [oldBoardNumber, newBoardNumber] of boardMapping) {
      await client.query(
        `UPDATE tournament_matches SET board_number = $3, updated_at = now()
         WHERE tournament_id = $1 AND board_number = $2 AND status = 'in_progress'`,
        [tournamentId, oldBoardNumber, newBoardNumber],
      );
    }
    clientsForScheduling = [
      ...pinnedClients.map((row) => ({
        ...row,
        board_number: boardMapping.get(Number(row.board_number)),
      })),
      ...retainedIdleClients.map((row) => ({
        ...row,
        board_number: boardMapping.get(Number(row.board_number)),
      })),
    ];
  }

  const activeBoardNumbers = activeBoards.map((boardNumber) => (
    options.compactClients ? boardMapping.get(boardNumber) as number : boardNumber
  ));
  const onlineBoardNumbers = clientsForScheduling
    .filter((row) => row.online)
    .map((row) => Number(row.board_number));
  const availableBoards = [...new Set([...activeBoardNumbers, ...onlineBoardNumbers])]
    .sort((first, second) => first - second);

  if (availableBoards.length) {
    await client.query(
      `WITH plan AS (
         SELECT tm.id,
                allocation.board_numbers[
                  ((tm.match_number - 1) % cardinality(allocation.board_numbers)) + 1
                ] AS board_number
         FROM tournament_matches tm
         CROSS JOIN (SELECT $2::integer[] AS board_numbers) allocation
         WHERE tm.tournament_id = $1 AND tm.status = 'scheduled'
       )
       UPDATE tournament_matches tm
       SET board_number = plan.board_number, updated_at = now()
       FROM plan
       WHERE tm.id = plan.id AND tm.board_number IS DISTINCT FROM plan.board_number`,
      [tournamentId, availableBoards],
    );
  } else {
    await client.query(
      `UPDATE tournament_matches
       SET board_number = ((match_number - 1) % $2) + 1, updated_at = now()
       WHERE tournament_id = $1 AND status = 'scheduled'
         AND board_number IS DISTINCT FROM ((match_number - 1) % $2) + 1`,
      [tournamentId, boardCount],
    );
  }
  return true;
}

clientRouter.get('/api/client/registration-options', async (req, res) => {
  let client: PoolClient;
  try {
    client = await database.connect();
  } catch (error) {
    console.error('Failed to connect while loading registration options:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Auswahl konnte nicht geladen werden.');
  }
  try {
    await client.query('BEGIN');
    const tournamentId = await lockClientTournament(client, req);
    if (!tournamentId) {
      await client.query('ROLLBACK');
      return problem(res, 401, 'CLIENT_UNAUTHORIZED', 'Die Client-Zuordnung ist nicht mehr gültig.');
    }
    const tournament = await client.query('SELECT status FROM tournaments WHERE id = $1', [tournamentId]);
    if (!['draft', 'open'].includes(tournament.rows[0].status)) {
      await client.query('ROLLBACK');
      return problem(res, 409, 'TOURNAMENT_STARTED', 'Das Turnier wurde bereits gestartet.');
    }
    const people = await client.query(
      `SELECT p.id, p.first_name, p.last_name, p.nickname,
              EXISTS (SELECT 1 FROM tournament_entries te
                      WHERE te.tournament_id = $1 AND te.person_id = p.id) AS registered
       FROM persons p
       WHERE NOT EXISTS (
         SELECT 1 FROM tournament_entries te JOIN teams t ON t.id = te.team_id
         WHERE te.tournament_id = $1 AND p.id IN (t.member_low_person_id, t.member_high_person_id)
       )
       ORDER BY p.last_name, p.first_name, p.id`,
      [tournamentId],
    );
    const entries = await client.query(
      `SELECT te.id, te.person_id, team.name AS team_name,
              COALESCE(json_agg(json_build_object(
                'first_name', p.first_name, 'last_name', p.last_name,
                'nickname', p.nickname, 'gender', p.gender
              ) ORDER BY p.first_name, p.last_name) FILTER (WHERE p.id IS NOT NULL), '[]'::json) AS members
       FROM tournament_entries te
       LEFT JOIN teams team ON team.id = te.team_id
       LEFT JOIN tournament_entry_members tem ON tem.tournament_entry_id = te.id
       LEFT JOIN persons p ON p.id = tem.person_id
       WHERE te.tournament_id = $1
       GROUP BY te.id, team.name
       ORDER BY te.created_at DESC, te.id`,
      [tournamentId],
    );
    await client.query('COMMIT');
    return res.json({ ok: true, data: { persons: people.rows, entries: entries.rows } });
  } catch (error) {
    await rollback(client);
    console.error('Failed to load registration options:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Auswahl konnte nicht geladen werden.');
  } finally {
    client.release();
  }
});

clientRouter.put('/api/tournaments/:id/boards', async (req, res) => {
  const count = req.body?.count;
  if (!uuidPattern.test(req.params.id) || !Number.isInteger(count) || count < 1 || count > 2147483647) {
    return problem(res, 422, 'VALIDATION_ERROR', 'Bitte eine gültige Boardanzahl ab 1 eingeben.');
  }
  let client: PoolClient;
  try {
    client = await database.connect();
  } catch (error) {
    console.error('Failed to connect while saving board count:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Boardanzahl konnte nicht gespeichert werden.');
  }
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(827364827365)');
    const tournament = await client.query(
      'SELECT id, status, dartboard_count FROM tournaments WHERE id = $1 FOR UPDATE',
      [req.params.id],
    );
    if (!tournament.rowCount) {
      await client.query('ROLLBACK');
      return problem(res, 404, 'TOURNAMENT_NOT_FOUND', 'Turnier nicht gefunden.');
    }
    const previousCount = Number(tournament.rows[0].dartboard_count);
    const running = tournament.rows[0].status === 'running';
    if (!running || count >= previousCount) {
      await releaseExpired(client, req.params.id);
      const occupied = await client.query(
        'SELECT 1 FROM tournament_board_clients WHERE tournament_id = $1 AND board_number > $2 LIMIT 1',
        [req.params.id, count],
      );
      if (occupied.rowCount) {
        await client.query('ROLLBACK');
        return problem(res, 409, 'BOARD_IN_USE', 'Die Boardanzahl kann nicht reduziert werden, solange höhere Boards belegt oder reserviert sind.');
      }
    }
    await client.query('UPDATE tournaments SET dartboard_count = $2, updated_at = now() WHERE id = $1', [req.params.id, count]);
    if (running) {
      const rebalanced = await rebalanceTournamentMatches(client, req.params.id, {
        targetBoardCount: count,
        compactClients: count < previousCount,
      });
      if (!rebalanced) {
        await client.query('ROLLBACK');
        return problem(
          res,
          409,
          'ACTIVE_GAMES_PREVENT_BOARD_REDUCTION',
          'Die Boardanzahl kann nicht reduziert werden, da auf zu vielen Dartboards Spiele aktiv sind.',
        );
      }
    }
    await client.query('COMMIT');
    return res.json({ ok: true, data: { count } });
  } catch (error) {
    await rollback(client);
    console.error('Failed to save board count:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Boardanzahl konnte nicht gespeichert werden.');
  } finally {
    client.release();
  }
});

clientRouter.get('/api/tournaments/:id/clients', async (req, res) => {
  if (!uuidPattern.test(req.params.id)) return problem(res, 422, 'VALIDATION_ERROR', 'Turnier-ID ist ungültig.');
  try {
    const tournament = await database.query('SELECT id FROM tournaments WHERE id = $1', [req.params.id]);
    if (!tournament.rowCount) return problem(res, 404, 'TOURNAMENT_NOT_FOUND', 'Turnier nicht gefunden.');
    const result = await database.query(
      `SELECT id AS "clientId", board_number AS "boardNumber",
              last_heartbeat_at > now() - (SELECT (settings->'clientTimeouts'->>'offlineMinutes')::int FROM general_settings WHERE id = 1) * interval '1 minute' AS online
       FROM tournament_board_clients
       WHERE tournament_id = $1 AND board_number IS NOT NULL AND revoked_at IS NULL
         AND reservation_expires_at > now() AND token_expires_at > now()
       ORDER BY board_number`,
      [req.params.id],
    );
    return res.json({ ok: true, data: result.rows });
  } catch (error) {
    console.error('Failed to load board clients:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Clients konnten nicht geladen werden.');
  }
});

clientRouter.delete('/api/tournaments/:id/clients/:clientId', async (req, res) => {
  if (!uuidPattern.test(req.params.id) || !uuidPattern.test(req.params.clientId)) {
    return problem(res, 422, 'VALIDATION_ERROR', 'Turnier- oder Client-ID ist ungültig.');
  }
  let client: PoolClient;
  try {
    client = await database.connect();
  } catch (error) {
    console.error('Failed to connect while disconnecting client:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Der Client konnte nicht getrennt werden.');
  }
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(827364827365)');
    const assignment = await client.query(
      `SELECT board_number FROM tournament_board_clients
       WHERE tournament_id = $1 AND id = $2 AND revoked_at IS NULL AND board_number IS NOT NULL
       FOR UPDATE`,
      [req.params.id, req.params.clientId],
    );
    if (!assignment.rowCount) {
      await client.query('ROLLBACK');
      return problem(res, 404, 'CLIENT_NOT_FOUND', 'Client nicht gefunden.');
    }
    const activeMatch = await client.query(
      `SELECT 1 FROM tournament_matches
       WHERE tournament_id = $1 AND board_number = $2 AND status = 'in_progress'
       LIMIT 1`,
      [req.params.id, assignment.rows[0].board_number],
    );
    if (activeMatch.rowCount) {
      await client.query('ROLLBACK');
      return problem(res, 409, 'CLIENT_HAS_ACTIVE_GAME', 'Der Client kann nicht getrennt werden, solange ein Spiel aktiv ist.');
    }
    await client.query(
      `UPDATE tournament_board_clients
       SET board_number = NULL, revoked_at = now(), updated_at = now()
       WHERE tournament_id = $1 AND id = $2`,
      [req.params.id, req.params.clientId],
    );
    await rebalanceTournamentMatches(client, req.params.id);
    await client.query('COMMIT');
    return res.json({ ok: true, data: null });
  } catch (error) {
    await rollback(client);
    console.error('Failed to disconnect client:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Der Client konnte nicht getrennt werden.');
  } finally {
    client.release();
  }
});

clientRouter.post('/api/client/session', async (req, res) => {
  const sessionId = req.body?.sessionId;
  if (sessionId !== undefined && (typeof sessionId !== 'string' || !uuidPattern.test(sessionId))) {
    return problem(res, 400, 'VALIDATION_ERROR', 'Die Browser-Session ist ungültig.');
  }
  const token = tokenFromCookie(req);
  let client: PoolClient;
  try {
    client = await database.connect();
  } catch (error) {
    console.error('Failed to connect while registering client:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Client-Verbindung konnte nicht hergestellt werden.');
  }
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(827364827365)');
    const active = await client.query(
      `SELECT id, name, status, dartboard_count FROM tournaments
       WHERE client_active AND status IN ('draft', 'open', 'running') FOR UPDATE`,
    );
    if (!active.rowCount) {
      await client.query('COMMIT');
      return res.json({ ok: true, data: null });
    }
    const tournament = active.rows[0];
    if (token) {
      const previous = await client.query(
        'SELECT * FROM tournament_board_clients WHERE client_secret_hash = $1 ORDER BY created_at DESC LIMIT 1',
        [hashToken(token)],
      );
      const assignment = previous.rows[0];
      if (assignment && assignment.tournament_id === tournament.id) {
        if (sessionId && assignment.active_session_id
          && assignment.active_session_id !== sessionId
          && req.body?.claimSession !== true) {
          await client.query('COMMIT');
          return problem(res, 409, 'CLIENT_SESSION_REPLACED', 'Diese Browser-Session wurde durch eine neuere Session ersetzt.');
        }
        const renewed = await client.query(
          `UPDATE tournament_board_clients
           SET last_heartbeat_at = now(), reservation_expires_at = now() + (SELECT (settings->'clientTimeouts'->>'reservationMinutes')::int FROM general_settings WHERE id = 1) * interval '1 minute',
               active_session_id = COALESCE($2::uuid, active_session_id),
               token_expires_at = now() + interval '24 hours', updated_at = now()
           WHERE id = $1 AND revoked_at IS NULL AND board_number IS NOT NULL
             AND reservation_expires_at > now() AND token_expires_at > now()
           RETURNING id, board_number`,
          [assignment.id, sessionId || null],
        );
        if (renewed.rowCount) {
          await rebalanceTournamentMatches(client, tournament.id);
          const currentAssignment = await client.query(
            'SELECT board_number, active_session_id FROM tournament_board_clients WHERE id = $1',
            [renewed.rows[0].id],
          );
          await client.query('COMMIT');
          setToken(res, req, token);
          return res.json({
            ok: true,
            data: {
              tournament,
              boardNumber: currentAssignment.rows[0].board_number,
              activeSessionId: currentAssignment.rows[0].active_session_id,
            },
          });
        }
        if (req.body?.retry !== true) {
          await client.query('COMMIT');
          return problem(res, 403, 'BOARD_ASSIGNMENT_LOST', 'Die Board-Zuordnung ist nicht mehr gültig.');
        }
        await client.query(
          `UPDATE tournament_board_clients SET board_number = NULL, revoked_at = now(), updated_at = now()
           WHERE id = $1 AND (revoked_at IS NOT NULL OR reservation_expires_at <= now() OR token_expires_at <= now())`,
          [assignment.id],
        );
      }
    }
    await releaseExpired(client, tournament.id);
    const free = await client.query(
      `SELECT min(candidate)::int AS board FROM (
         SELECT 1 AS candidate
         UNION
         SELECT board_number + 1 FROM tournament_board_clients
         WHERE tournament_id = $1 AND board_number IS NOT NULL AND board_number < $2
       ) candidates
       WHERE candidate <= $2 AND NOT EXISTS (
         SELECT 1 FROM tournament_board_clients WHERE tournament_id = $1 AND board_number = candidate
       )`,
      [tournament.id, tournament.dartboard_count],
    );
    const board = free.rows[0].board;
    if (board === null) {
      await client.query('COMMIT');
      return problem(res, 409, 'NO_BOARD_AVAILABLE', 'Aktuell ist kein Dartboard frei.');
    }
    const newToken = randomBytes(32).toString('hex');
    await client.query(
      `INSERT INTO tournament_board_clients
        (tournament_id, client_secret_hash, board_number, active_session_id,
         last_heartbeat_at, reservation_expires_at, token_expires_at)
       VALUES ($1, $2, $3, $4, now(), now() + (SELECT (settings->'clientTimeouts'->>'reservationMinutes')::int FROM general_settings WHERE id = 1) * interval '1 minute', now() + interval '24 hours')`,
      [tournament.id, hashToken(newToken), board, sessionId || null],
    );
    await rebalanceTournamentMatches(client, tournament.id);
    const currentAssignment = await client.query(
      `SELECT board_number, active_session_id FROM tournament_board_clients
       WHERE tournament_id = $1 AND client_secret_hash = $2 AND revoked_at IS NULL`,
      [tournament.id, hashToken(newToken)],
    );
    await client.query('COMMIT');
    setToken(res, req, newToken);
    return res.status(201).json({
      ok: true,
      data: {
        tournament,
        boardNumber: currentAssignment.rows[0].board_number,
        activeSessionId: currentAssignment.rows[0].active_session_id,
      },
    });
  } catch (error) {
    await rollback(client);
    console.error('Failed to register client:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Client-Verbindung konnte nicht hergestellt werden.');
  } finally {
    client.release();
  }
});
