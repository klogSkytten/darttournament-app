import assert from 'node:assert/strict';
import test from 'node:test';
import { orderAdditionalQualifiers, plannedProgressionMatches } from '../dist/tournament-progression.js';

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
