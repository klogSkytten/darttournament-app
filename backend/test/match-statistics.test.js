import assert from 'node:assert/strict';
import test from 'node:test';
import { backfillMatchStatistics, calculateMatchStatistics, tournamentStatistics } from '../dist/match-statistics.js';

test('statistics count each player’s first three visits per leg and preserve score occurrences', () => {
  const visit = (person, turn, leg, points, extra = {}) => ({
    person_id: person, set_number: 1, leg_number: leg, turn_number: turn,
    awarded_points: points, darts_thrown: 3, darts: [{ kind: 'number' }, { kind: 'number' }, { kind: 'number' }],
    start_score: 301, checkout: false, checkout_attempts: 0, ...extra,
  });

  const result = calculateMatchStatistics([
    visit('a', 1, 1, 180),
    visit('b', 2, 1, 60),
    visit('a', 3, 1, 180),
    visit('a', 4, 1, 40, { darts: [{ kind: 'bouncer' }, { kind: 'number' }, { kind: 'number' }] }),
    visit('a', 5, 1, 0, { checkout_attempts: 2 }),
    visit('a', 6, 2, 80, { darts_thrown: 2, checkout: true, checkout_attempts: 1, start_score: 80 }),
  ]);
  const player = result.players.find((item) => item.personId === 'a');
  assert.deepEqual(player, {
    personId: 'a', points: 480, darts: 14, first9Points: 480, first9Darts: 11,
    checkoutAttempts: 3, checkouts: 1, bouncers: 1, highestScore: 180,
    highestScoreCount: 2, highestCheckout: 80,
  });
  assert.deepEqual(result.scores.find((score) => score.personId === 'a' && score.score === 180),
    { personId: 'a', score: 180, count: 2 });
  assert.deepEqual(result.checkoutScores, [{ personId: 'a', score: 80, count: 1 }]);
});

test('tournament top ten aggregates repeated scores across matches without losing lower scores', async () => {
  const visits = Array.from({ length: 24 }, (_, index) => ({
    person_id: 'a', set_number: 1, leg_number: 1, turn_number: index + 1,
    awarded_points: index < 12 ? 180 : 172 - index, darts_thrown: 3,
    darts: [{ kind: 'number' }, { kind: 'number' }, { kind: 'number' }],
    start_score: 40, checkout: index < 3, checkout_attempts: index < 3 ? 1 : 0,
  }));
  const first = calculateMatchStatistics(visits);
  const second = calculateMatchStatistics([
    ...visits.slice(0, 2),
    { ...visits[0], person_id: 'b' },
  ]);
  const database = {
    async query(sql) {
      return sql.includes('FROM tournament_match_statistics')
        ? { rows: [{ match_id: 'first', statistics: first }, { match_id: 'second', statistics: second }] }
        : { rows: [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Ada' }] };
    },
  };
  const result = await tournamentStatistics(database, 'tournament');
  assert.equal(result.scores.length, 10);
  assert.deepEqual(result.scores.slice(0, 3).map(({ personId, score, count }) => [personId, score, count]),
    [['a', 180, 14], ['b', 180, 1], ['a', 160, 1]]);
  assert.deepEqual(result.checkoutScores.map(({ personId, score, count }) => [personId, score, count]),
    [['a', 40, 5], ['b', 40, 1]]);
  assert.equal(result.players[0].highestScoreCount, 14);
  assert.equal(result.players[0].highestCheckout, 40);
  assert.equal(result.players[0].checkoutRate, 100);
});

test('score and checkout top tens rank equal scores by occurrence count before selecting entries', async () => {
  const visits = Array.from({ length: 11 }, (_, person) =>
    Array.from({ length: person + 1 }, (_, index) => ({
      person_id: String(person), set_number: 1, leg_number: 1, turn_number: index + 1,
      awarded_points: 180, darts_thrown: 3, darts: [], start_score: 40,
      checkout: true, checkout_attempts: 1,
    }))).flat();
  const statistics = calculateMatchStatistics(visits);
  const database = {
    async query(sql) {
      return sql.includes('FROM tournament_match_statistics')
        ? { rows: [{ match_id: 'match', statistics }] }
        : { rows: Array.from({ length: 11 }, (_, index) => ({ id: String(index), name: `Player ${index}` })) };
    },
  };
  const result = await tournamentStatistics(database, 'tournament');
  for (const ranking of [result.scores, result.checkoutScores]) {
    assert.deepEqual(ranking.map(({ count }) => count), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  }
});

test('backfill refreshes older match statistics with complete score counts', async () => {
  let version;
  let saved;
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push(sql);
      if (sql.includes('SELECT gs.match_id')) {
        version = params[0];
        return { rows: [{ match_id: 'match' }] };
      }
      if (sql.includes('SELECT revision')) return { rowCount: 1, rows: [{ revision: 7 }] };
      if (sql.includes('FROM tournament_match_visits')) return { rows: Array.from({ length: 12 }, (_, index) => ({
        person_id: 'a', set_number: 1, leg_number: 1, turn_number: index + 1,
        awarded_points: 180, darts_thrown: 3, darts: [], start_score: 40,
        checkout: false, checkout_attempts: 0,
      })) };
      if (sql.includes('INSERT INTO tournament_match_statistics')) saved = params;
      return { rows: [] };
    },
    release() {},
  };
  await backfillMatchStatistics({ connect: async () => client });
  assert.ok(version > 2);
  assert.equal(saved[2], version);
  assert.deepEqual(JSON.parse(saved[3]).scores, [{ personId: 'a', score: 180, count: 12 }]);
  assert.ok(queries.includes('COMMIT'));
});
