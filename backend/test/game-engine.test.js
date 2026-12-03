import assert from 'node:assert/strict';
import test from 'node:test';
import { average, checkoutRate, parseDarts, replayGame } from '../dist/game-engine.js';

const player = (id) => ({ id, name: id });
const rules = (overrides = {}) => ({
  startingScore: 301,
  setsToWin: 1,
  legsToWin: 1,
  startRule: 'single_in',
  checkoutRule: 'double_out',
  bullOutRule: 'no_bullout',
  ...overrides,
});
const parties = (members = [['a'], ['b']]) => [
  { id: 'entry-a', slot: 1, members: members[0].map(player) },
  { id: 'entry-b', slot: 2, members: members[1].map(player) },
];
const setup = {
  teamFirstThrowers: { 'entry-a': 'a', 'entry-b': 'b' },
  bullOffWinnerEntryId: null,
};
const number = (value, multiplier = 1) => ({ kind: 'number', value, multiplier });

test('parses only valid darts and rejects unsupported multipliers', () => {
  assert.deepEqual(parseDarts([number(20, 3), { kind: 'bull', multiplier: 2 }, { kind: 'bouncer' }]), [
    number(20, 3), { kind: 'bull', multiplier: 2 }, { kind: 'bouncer' },
  ]);
  assert.equal(parseDarts([number(21)]), null);
  assert.equal(parseDarts([number(0, 2)]), null);
  assert.equal(parseDarts([{ kind: 'bull', multiplier: 3 }]), null);
});

test('a bust restores the visit score while a zero at one remaining is not a bust', () => {
  const game = replayGame(
    rules({ startingScore: 2 }),
    parties(),
    setup,
    [
      { id: 'visit-1', turnNumber: 1, darts: [number(1)] },
      { id: 'visit-2', turnNumber: 2, darts: [number(0), number(0), number(0)] },
    ],
  );
  assert.equal(game.visits[0].wasBust, true);
  assert.equal(game.visits[0].endScore, 2);
  assert.equal(game.visits[0].awardedPoints, 0);
  assert.equal(game.visits[1].wasBust, false);
  assert.equal(game.snapshot.remainingScores['entry-b'], 2);
});

test('a visit cannot include darts thrown after a bust or checkout', () => {
  assert.throws(() => replayGame(
    rules({ startingScore: 40 }),
    parties(),
    setup,
    [{ id: 'visit-1', turnNumber: 1, darts: [number(20, 2), number(0), number(0)] }],
  ), /cannot contain darts after/);
});

test('double-in ignores earlier darts and rotates team throwers after every visit', () => {
  const game = replayGame(
    rules({ startRule: 'double_in' }),
    parties([['a1', 'a2'], ['b']]),
    {
      teamFirstThrowers: { 'entry-a': 'a1', 'entry-b': 'b' },
      bullOffWinnerEntryId: null,
    },
    [
      { id: 'visit-1', turnNumber: 1, darts: [number(20), number(20), number(20)] },
      { id: 'visit-2', turnNumber: 2, darts: [number(0), number(0), number(0)] },
      { id: 'visit-3', turnNumber: 3, darts: [number(20, 2), number(20), number(20)] },
    ],
  );
  assert.equal(game.visits[0].awardedPoints, 0);
  assert.equal(game.snapshot.playerStats.a1.darts, 3);
  assert.equal(game.visits[2].playerId, 'a2');
  assert.equal(game.visits[2].awardedPoints, 80);
  assert.equal(game.snapshot.remainingScores['entry-a'], 221);
});

test('master-in opens on the outer bull and master-out accepts it as a checkout', () => {
  const outerBull = { kind: 'bull', multiplier: 1 };
  const opened = replayGame(
    rules({ startingScore: 100, startRule: 'master_in' }),
    parties(),
    setup,
    [{ id: 'visit-1', turnNumber: 1, darts: [outerBull, number(1), number(1)] }],
  );
  assert.equal(opened.snapshot.openedEntries['entry-a'], true);
  assert.equal(opened.snapshot.remainingScores['entry-a'], 73);

  const finished = replayGame(
    rules({ startingScore: 25, checkoutRule: 'master_out' }),
    parties(),
    setup,
    [{ id: 'visit-1', turnNumber: 1, darts: [outerBull] }],
  );
  assert.equal(finished.visits[0].checkout, true);
  assert.equal(finished.snapshot.winnerEntryId, 'entry-a');
});

test('single-out counts every finishable dart as an attempt and computes match statistics', () => {
  const game = replayGame(
    rules({ startingScore: 40, checkoutRule: 'single_out' }),
    parties(),
    setup,
    [{ id: 'visit-1', turnNumber: 1, darts: [number(20), number(10), number(10)] }],
  );
  const stats = game.snapshot.playerStats.a;
  assert.equal(game.visits[0].checkout, true);
  assert.equal(game.visits[0].checkoutAttempts, 3);
  assert.equal(stats.points, 40);
  assert.equal(average(stats), 40);
  assert.equal(checkoutRate(stats), 33.33);
  assert.equal(game.snapshot.winnerEntryId, 'entry-a');
});

test('first-to rules finish sets and alternate the starting party between legs', () => {
  const game = replayGame(
    rules({ startingScore: 40, setsToWin: 2, legsToWin: 1 }),
    parties(),
    setup,
    [
      { id: 'visit-1', turnNumber: 1, darts: [number(20, 2)] },
      { id: 'visit-2', turnNumber: 2, darts: [number(0), number(0), number(0)] },
      { id: 'visit-3', turnNumber: 3, darts: [number(20, 2)] },
    ],
  );
  assert.equal(game.visits[2].tournamentEntryId, 'entry-a');
  assert.equal(game.visits[2].setNumber, 2);
  assert.equal(game.snapshot.setsWon['entry-a'], 2);
  assert.equal(game.snapshot.winnerEntryId, 'entry-a');
});
