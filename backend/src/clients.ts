import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { database } from './database.js';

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
): Promise<{ tournamentId: string; boardNumber: number } | null> {
  const token = tokenFromCookie(req);
  if (!token) return null;
  await client.query('SELECT pg_advisory_xact_lock(827364827365)');
  const tournament = await client.query(
    `SELECT id FROM tournaments WHERE client_active AND status IN ('draft', 'open', 'running') FOR UPDATE`,
  );
  if (!tournament.rowCount) return null;
  const assignment = await client.query(
    `SELECT board_number FROM tournament_board_clients
     WHERE tournament_id = $1 AND client_secret_hash = $2 AND revoked_at IS NULL
       AND board_number IS NOT NULL AND reservation_expires_at > clock_timestamp() AND token_expires_at > clock_timestamp()
     FOR UPDATE`,
    [tournament.rows[0].id, hashToken(token)],
  );
  return assignment.rowCount ? {
    tournamentId: tournament.rows[0].id as string,
    boardNumber: assignment.rows[0].board_number as number,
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
    const result = await client.query(
      `SELECT
         tm.id, tm.match_number, tm.round_number, tm.status AS match_status,
         tp.phase_type, tp.name AS phase_name, tp.status AS phase_status,
         tpr.sets_to_win, tpr.legs_to_win, tpr.starting_score,
         tpr.start_rule, tpr.checkout_rule, tpr.bull_out_rule,
         tmp.slot, tmp.tournament_entry_id,
         COALESCE(team.name, concat_ws(' ', person.first_name, person.last_name)) AS participant_name,
         COALESCE(ter.sets_won, 0) AS sets_won,
         COALESCE(ter.legs_won, 0) AS legs_won,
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
       LEFT JOIN tournament_match_results tmr ON tmr.match_id = tm.id
       WHERE tm.tournament_id = $1 AND tm.board_number = $2
         AND tm.status IN ('scheduled', 'in_progress')
       ORDER BY tm.match_number, tmp.slot`,
      [assignment.tournamentId, assignment.boardNumber],
    );
    const matchesById = new Map<string, Record<string, unknown> & { participants: unknown[] }>();
    for (const row of result.rows) {
      let match = matchesById.get(row.id as string);
      if (!match) {
        match = {
          id: row.id,
          matchNumber: row.match_number,
          roundNumber: row.round_number,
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
      data: { boardNumber: assignment.boardNumber, matches: [...matchesById.values()] },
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
    const tournament = await client.query('SELECT id FROM tournaments WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!tournament.rowCount) {
      await client.query('ROLLBACK');
      return problem(res, 404, 'TOURNAMENT_NOT_FOUND', 'Turnier nicht gefunden.');
    }
    await releaseExpired(client, req.params.id);
    const occupied = await client.query(
      'SELECT 1 FROM tournament_board_clients WHERE tournament_id = $1 AND board_number > $2 LIMIT 1',
      [req.params.id, count],
    );
    if (occupied.rowCount) {
      await client.query('ROLLBACK');
      return problem(res, 409, 'BOARD_IN_USE', 'Die Boardanzahl kann nicht reduziert werden, solange höhere Boards belegt oder reserviert sind.');
    }
    await client.query('UPDATE tournaments SET dartboard_count = $2, updated_at = now() WHERE id = $1', [req.params.id, count]);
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
              last_heartbeat_at > now() - interval '5 minutes' AS online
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
  try {
    const result = await database.query(
      `UPDATE tournament_board_clients
       SET board_number = NULL, revoked_at = now(), updated_at = now()
       WHERE tournament_id = $1 AND id = $2 AND revoked_at IS NULL AND board_number IS NOT NULL
       RETURNING id`,
      [req.params.id, req.params.clientId],
    );
    if (!result.rowCount) return problem(res, 404, 'CLIENT_NOT_FOUND', 'Client nicht gefunden.');
    return res.json({ ok: true, data: null });
  } catch (error) {
    console.error('Failed to disconnect client:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Der Client konnte nicht getrennt werden.');
  }
});

clientRouter.post('/api/client/session', async (req, res) => {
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
        const renewed = await client.query(
          `UPDATE tournament_board_clients
           SET last_heartbeat_at = now(), reservation_expires_at = now() + interval '15 minutes', updated_at = now()
           WHERE id = $1 AND revoked_at IS NULL AND board_number IS NOT NULL
             AND reservation_expires_at > now() AND token_expires_at > now()
           RETURNING id, board_number`,
          [assignment.id],
        );
        if (renewed.rowCount) {
          await client.query('COMMIT');
          return res.json({ ok: true, data: { tournament, boardNumber: renewed.rows[0].board_number } });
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
         (tournament_id, client_secret_hash, board_number, last_heartbeat_at, reservation_expires_at, token_expires_at)
       VALUES ($1, $2, $3, now(), now() + interval '15 minutes', now() + interval '24 hours')`,
      [tournament.id, hashToken(newToken), board],
    );
    await client.query('COMMIT');
    setToken(res, req, newToken);
    return res.status(201).json({ ok: true, data: { tournament, boardNumber: board } });
  } catch (error) {
    await rollback(client);
    console.error('Failed to register client:', error);
    return problem(res, 500, 'INTERNAL_ERROR', 'Die Client-Verbindung konnte nicht hergestellt werden.');
  } finally {
    client.release();
  }
});
