import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateGroupStandings, orderAdditionalQualifiers, plannedProgressionMatches } from '../dist/tournament-progression.js';

function standing(entryId, groupIndex, place, wins) {
  return {
    entryId,
    groupIndex,
    place,
    wins,
    legDifference: 0,
    points: 0,
    darts: 0,
  };
}

test('group placement uses sets and legs, then a direct comparison when an average is incomplete', () => {
  const match = (winner, first, second, firstSets, secondSets, firstLegs, secondLegs) => ({
    winnerEntryId: winner, hasStatistics: false, playerStats: {},
    participants: [
      { entryId: first, setsWon: firstSets, legsWon: firstLegs },
      { entryId: second, setsWon: secondSets, legsWon: secondLegs },
    ],
  });
  const matches = [
    match('a', 'a', 'b', 1, 0, 2, 1),
    match('c', 'a', 'c', 0, 1, 1, 2),
    match('b', 'b', 'c', 1, 0, 2, 0),
  ];
  const rows = calculateGroupStandings([['a', 'b', 'c']], new Map(), matches, ['Siege'])[0];
  assert.deepEqual(rows.map((row) => [row.entryId, row.place]), [['a', 1], ['b', 2], ['c', 3]]);
  assert.ok(rows.every((row) => !row.averageComplete));
});

test('group placement compares averages only within equal sets and legs', () => {
  const participants = [
    { entryId: 'a', setsWon: 1, legsWon: 2 },
    { entryId: 'b', setsWon: 0, legsWon: 1 },
  ];
  const matches = [
    { winnerEntryId: 'a', participants, hasStatistics: true,
      playerStats: { a: { points: 90, darts: 3 }, b: { points: 60, darts: 3 } } },
    { winnerEntryId: 'b', participants: [
      { entryId: 'a', setsWon: 0, legsWon: 1 }, { entryId: 'b', setsWon: 1, legsWon: 2 },
    ], hasStatistics: true, playerStats: { a: { points: 90, darts: 3 }, b: { points: 60, darts: 3 } } },
  ];
  const members = new Map([['a', ['a']], ['b', ['b']]]);
  assert.deepEqual(calculateGroupStandings([['a', 'b']], members, matches, [])[0].map((row) => row.place), [1, 2]);
  matches[1].hasStatistics = false;
  assert.deepEqual(calculateGroupStandings([['a', 'b']], members, matches, [])[0].map((row) => row.place), [1, 1]);
});

test('three tied entries use their complete mini-league when averages are missing', () => {
  const game = (winner, loser) => ({
    winnerEntryId: winner, hasStatistics: false, playerStats: {},
    participants: [
      { entryId: winner, setsWon: 1, legsWon: 2 },
      { entryId: loser, setsWon: 0, legsWon: 0 },
    ],
  });
  const matches = [
    game('a', 'b'), game('a', 'c'), game('b', 'c'), game('d', 'a'),
    game('e', 'a'), game('b', 'd'), game('c', 'd'), game('c', 'e'),
  ];
  const rows = calculateGroupStandings([['a', 'b', 'c', 'd', 'e']], new Map(), matches, [])[0];
  assert.deepEqual(rows.slice(0, 3).map((row) => [row.entryId, row.place]), [['a', 1], ['b', 2], ['c', 3]]);
});

test('group-crossing qualification ties reserve only the remaining places', () => {
  const standings = [
    [standing('a1', 0, 1, 2), standing('a2', 0, 2, 0)],
    [standing('b1', 1, 1, 2), standing('b2', 1, 2, 0)],
  ];

  const qualification = orderAdditionalQualifiers(standings, 3, ['Platzierung', 'Siege']);

  assert.deepEqual(qualification.qualifiers, ['a1', 'b1']);
  assert.deepEqual(qualification.tiedQualifierIds, ['a2', 'b2']);
  assert.equal(qualification.qualifyingSlots, 1);
});

test('missing averages affect only cross-group candidates tied on earlier criteria', () => {
  const candidate = (id, group, wins, points, complete = true) => ({
    ...standing(id, group, 2, wins), points, darts: points ? 9 : 0, averageComplete: complete,
  });
  const candidates = [
    candidate('a2', 0, 1, 270), candidate('b2', 1, 1, 180),
    candidate('c2', 2, 0, 0, false), candidate('d2', 3, 0, 150),
  ];
  const standings = candidates.map((row, group) => [standing(`${group}1`, group, 1, 2), row]);
  const criteria = ['Platzierung', 'Siege', '3-Dart-Average'];
  assert.deepEqual(orderAdditionalQualifiers(standings, 5, criteria).additionalQualifiers, ['a2']);
  candidates[0].averageComplete = false;
  assert.deepEqual(orderAdditionalQualifiers(standings, 5, criteria).tiedQualifierIds.sort(), ['a2', 'b2']);
});

test('a tie across a group cutoff sends every tied entry to a decision phase', () => {
  const standings = [[
    standing('a1', 0, 1, 2),
    standing('a2', 0, 2, 1),
    standing('a3', 0, 2, 1),
    standing('a4', 0, 4, 0),
  ]];

  const qualification = orderAdditionalQualifiers(standings, 2, ['Platzierung', 'Siege']);

  assert.deepEqual(qualification.qualifiers, ['a1']);
  assert.deepEqual(qualification.tiedQualifierIds, ['a2', 'a3']);
  assert.equal(qualification.qualifyingSlots, 1);
});

test('planned matches expose resolved seeds and completed outcomes without creating matches', () => {
  const group = {
    phase_type: 'group', status: 'in_progress',
    settings: {
      resolvedSeeds: { 'group:0:1': 'a', 'group:0:2': 'b', 'additional:1': 'c', 'lucky:1': 'd', 'lucky:2': 'e' },
      progressionPlan: { matches: [
        { number: 7, phaseName: 'Endrunde', label: 'Halbfinale',
          first: { type: 'group', groupIndex: 0, place: 1 }, second: { type: 'group', groupIndex: 0, place: 2 } },
        { number: 8, phaseName: 'Lucky Losers', label: 'Finale',
          first: { type: 'lucky', index: 1 }, second: { type: 'lucky', index: 2 } },
        { number: 9, phaseName: 'Endrunde', label: 'Halbfinale',
          first: { type: 'group', groupIndex: 0, place: 1 }, second: { type: 'additional', index: 1 } },
        { number: 10, phaseName: 'Endrunde', label: 'Finale',
          first: { type: 'outcome', matchNumber: 7, outcome: 'winner' }, second: { type: 'entry', entryId: 'c' } },
        { number: 11, phaseName: 'Endrunde', label: 'Spiel um Platz 3',
          first: { type: 'outcome', matchNumber: 7, outcome: 'loser' },
          second: { type: 'outcome', matchNumber: 9, outcome: 'loser' } },
      ] },
    },
  };
  const match = {
    matchNumber: 7, status: 'scheduled', winnerEntryId: 'a',
    participants: [{ tournamentEntryId: 'a' }, { tournamentEntryId: 'b' }],
  };
  assert.deepEqual(plannedProgressionMatches([group], [match]), []);
  group.status = 'completed';
  const phases = [group, { phase_type: 'knockout', status: 'in_progress', settings: { qualificationTieBreak: {} } }];
  assert.deepEqual(plannedProgressionMatches(phases, [match]), []);
  phases[1].settings = {};
  assert.deepEqual(plannedProgressionMatches(phases, [match]), [
    { matchNumber: 8, phaseName: 'Lucky Losers', label: 'Finale',
      participants: [{ slot: 1, tournamentEntryId: 'd' }, { slot: 2, tournamentEntryId: 'e' }] },
    { matchNumber: 9, phaseName: 'Endrunde', label: 'Halbfinale',
      participants: [{ slot: 1, tournamentEntryId: 'a' }, { slot: 2, tournamentEntryId: 'c' }] },
    { matchNumber: 10, phaseName: 'Endrunde', label: 'Finale',
      participants: [{ slot: 2, tournamentEntryId: 'c' }] },
  ]);
  match.status = 'completed';
  const planned = plannedProgressionMatches(phases, [match]);
  assert.deepEqual(planned.find((item) => item.matchNumber === 10).participants, [
    { slot: 1, tournamentEntryId: 'a' }, { slot: 2, tournamentEntryId: 'c' },
  ]);
  assert.deepEqual(planned.find((item) => item.matchNumber === 11).participants, [
    { slot: 1, tournamentEntryId: 'b' },
  ]);
});
