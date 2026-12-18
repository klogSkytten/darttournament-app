import assert from 'node:assert/strict';
import test from 'node:test';
import { orderAdditionalQualifiers } from '../dist/tournament-progression.js';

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
