import type { Pool, PoolClient } from 'pg';

const STATISTICS_VERSION = 3;

type Visit = {
  person_id: string;
  set_number: number;
  leg_number: number;
  turn_number: number;
  awarded_points: number;
  darts_thrown: number;
  darts: Array<{ kind: string }>;
  start_score: number;
  checkout: boolean;
  checkout_attempts: number;
};

type PlayerStatistics = {
  personId: string;
  points: number;
  darts: number;
  first9Points: number;
  first9Darts: number;
  checkoutAttempts: number;
  checkouts: number;
  bouncers: number;
  highestScore: number | null;
  highestScoreCount: number;
  highestCheckout: number | null;
};

type Score = { personId: string; score: number; count: number };
type MatchStatistics = { players: PlayerStatistics[]; scores: Score[]; checkoutScores: Score[] };

function addScore(scores: Map<string, Score>, personId: string, score: number, count: number): void {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Invalid score occurrence count');
  const key = `${personId}:${score}`;
  const existing = scores.get(key);
  if (existing) existing.count += count;
  else scores.set(key, { personId, score, count });
}

export function calculateMatchStatistics(visits: Visit[]): MatchStatistics {
  const players = new Map<string, PlayerStatistics>();
  const visitsPerLeg = new Map<string, number>();
  const scores = new Map<string, Score>();
  const checkoutScores = new Map<string, Score>();
  for (const visit of visits) {
    let player = players.get(visit.person_id);
    if (!player) {
      player = {
        personId: visit.person_id, points: 0, darts: 0, first9Points: 0, first9Darts: 0,
        checkoutAttempts: 0, checkouts: 0, bouncers: 0, highestScore: null,
        highestScoreCount: 0, highestCheckout: null,
      };
      players.set(visit.person_id, player);
    }
    const leg = `${visit.person_id}:${visit.set_number}:${visit.leg_number}`;
    const visitCount = visitsPerLeg.get(leg) || 0;
    visitsPerLeg.set(leg, visitCount + 1);
    player.points += visit.awarded_points;
    player.darts += visit.darts_thrown;
    if (visitCount < 3) {
      player.first9Points += visit.awarded_points;
      player.first9Darts += visit.darts_thrown;
    }
    player.checkoutAttempts += visit.checkout_attempts;
    player.checkouts += Number(visit.checkout);
    player.bouncers += visit.darts.filter((dart) => dart.kind === 'bouncer').length;
    if (player.highestScore === null || visit.awarded_points > player.highestScore) {
      player.highestScore = visit.awarded_points;
      player.highestScoreCount = 1;
    } else if (visit.awarded_points === player.highestScore) {
      player.highestScoreCount += 1;
    }
    addScore(scores, visit.person_id, visit.awarded_points, 1);
    if (visit.checkout) {
      player.highestCheckout = Math.max(player.highestCheckout ?? 0, visit.start_score);
      addScore(checkoutScores, visit.person_id, visit.start_score, 1);
    }
  }
  return { players: [...players.values()], scores: [...scores.values()], checkoutScores: [...checkoutScores.values()] };
}

export async function refreshMatchStatistics(client: PoolClient, matchId: string): Promise<void> {
  const state = await client.query<{ revision: number }>(
    'SELECT revision FROM tournament_match_game_states WHERE match_id = $1 FOR UPDATE', [matchId],
  );
  if (!state.rowCount) throw new Error(`Missing game state for match ${matchId}`);
  const visits = await client.query<Visit>(
    `SELECT person_id, set_number, leg_number, turn_number, awarded_points, darts_thrown,
            darts, start_score, checkout, checkout_attempts
     FROM tournament_match_visits WHERE match_id = $1 ORDER BY turn_number`, [matchId],
  );
  const statistics = calculateMatchStatistics(visits.rows);
  await client.query(
    `INSERT INTO tournament_match_statistics (match_id, source_revision, version, statistics)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (match_id) DO UPDATE SET source_revision = EXCLUDED.source_revision,
       version = EXCLUDED.version, statistics = EXCLUDED.statistics`,
    [matchId, state.rows[0].revision, STATISTICS_VERSION, JSON.stringify(statistics)],
  );
}

export async function backfillMatchStatistics(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(827364827365)');
    const missing = await client.query<{ match_id: string }>(
      `SELECT gs.match_id FROM tournament_match_game_states gs
       JOIN tournament_matches m ON m.id = gs.match_id
       LEFT JOIN tournament_match_statistics s ON s.match_id = gs.match_id
       WHERE m.status = 'completed' AND gs.status = 'completed'
         AND (s.match_id IS NULL OR s.version <> $1 OR s.source_revision <> gs.revision)
       ORDER BY gs.match_id`, [STATISTICS_VERSION],
    );
    for (const row of missing.rows) await refreshMatchStatistics(client, row.match_id);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function tournamentStatistics(pool: Pool, tournamentId: string) {
  const rows = await pool.query<{ match_id: string; statistics: MatchStatistics }>(
    `SELECT s.match_id, s.statistics FROM tournament_match_statistics s
     JOIN tournament_matches m ON m.id = s.match_id
     WHERE m.tournament_id = $1 AND m.status = 'completed' ORDER BY m.match_number`, [tournamentId],
  );
  const persons = await pool.query<{ id: string; name: string }>(
    `SELECT DISTINCT p.id, COALESCE(NULLIF(p.nickname, ''), concat_ws(' ', p.first_name, p.last_name)) AS name
     FROM persons p JOIN tournament_entry_members em ON em.person_id = p.id
     JOIN tournament_entries e ON e.id = em.tournament_entry_id WHERE e.tournament_id = $1`, [tournamentId],
  );
  const names = new Map(persons.rows.map((person) => [person.id, person.name]));
  const totals = new Map<string, PlayerStatistics>();
  const scores = new Map<string, Score>();
  const checkoutScores = new Map<string, Score>();
  for (const row of rows.rows) {
    for (const player of row.statistics.players) {
      const total = totals.get(player.personId) || {
        personId: player.personId, points: 0, darts: 0, first9Points: 0, first9Darts: 0,
        checkoutAttempts: 0, checkouts: 0, bouncers: 0, highestScore: null,
        highestScoreCount: 0, highestCheckout: null,
      };
      for (const key of ['points', 'darts', 'first9Points', 'first9Darts', 'checkoutAttempts', 'checkouts', 'bouncers'] as const) {
        total[key] += player[key];
      }
      if (player.highestScore !== null
        && (total.highestScore === null || player.highestScore > total.highestScore)) {
        total.highestScore = player.highestScore;
        total.highestScoreCount = player.highestScoreCount;
      } else if (player.highestScore !== null && player.highestScore === total.highestScore) {
        total.highestScoreCount += player.highestScoreCount;
      }
      if (player.highestCheckout !== null) {
        total.highestCheckout = Math.max(total.highestCheckout ?? 0, player.highestCheckout);
      }
      totals.set(player.personId, total);
    }
    for (const [source, target] of [[row.statistics.scores, scores], [row.statistics.checkoutScores, checkoutScores]] as const) {
      for (const score of source) addScore(target, score.personId, score.score, score.count);
    }
  }
  const topScores = (values: Map<string, Score>) => [...values.values()]
    .map((score) => ({ ...score, name: names.get(score.personId) || 'Teilnehmer' }))
    .sort((a, b) => b.score - a.score || b.count - a.count
      || a.name.localeCompare(b.name) || a.personId.localeCompare(b.personId))
    .slice(0, 10);
  const players = [...totals.values()].map((player) => {
    return {
      ...player, name: names.get(player.personId) || 'Teilnehmer',
      average: player.darts ? 3 * player.points / player.darts : null,
      first9Average: player.first9Darts ? 3 * player.first9Points / player.first9Darts : null,
      checkoutRate: player.checkoutAttempts ? 100 * player.checkouts / player.checkoutAttempts : null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { players, scores: topScores(scores), checkoutScores: topScores(checkoutScores) };
}
