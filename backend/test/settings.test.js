import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_GENERAL_SETTINGS, parseGeneralSettings } from '../dist/settings.js';

test('general settings defaults satisfy the API schema', () => {
  assert.deepEqual(parseGeneralSettings(DEFAULT_GENERAL_SETTINGS), DEFAULT_GENERAL_SETTINGS);
  assert.deepEqual({
    luckyLosers: DEFAULT_GENERAL_SETTINGS.rules.luckyLosers.legsToWin,
    endRound: DEFAULT_GENERAL_SETTINGS.rules.endRound.legsToWin,
    endRoundSemifinal: {
      startingScore: DEFAULT_GENERAL_SETTINGS.rules.endRoundSemifinal.startingScore,
      legsToWin: DEFAULT_GENERAL_SETTINGS.rules.endRoundSemifinal.legsToWin,
    },
    endRoundFinal: DEFAULT_GENERAL_SETTINGS.rules.endRoundFinal.legsToWin,
  }, {
    luckyLosers: 3,
    endRound: 3,
    endRoundSemifinal: { startingScore: 501, legsToWin: 3 },
    endRoundFinal: 4,
  });
});

test('general settings reject invalid rule values, duplicate ranking criteria, and negative time values', () => {
  const invalidRule = structuredClone(DEFAULT_GENERAL_SETTINGS);
  invalidRule.rules.groupPhase.startingScore = 999;
  assert.equal(parseGeneralSettings(invalidRule), null);

  const duplicateRanking = structuredClone(DEFAULT_GENERAL_SETTINGS);
  duplicateRanking.rules.groupRanking[1] = 'placement';
  assert.equal(parseGeneralSettings(duplicateRanking), null);

  const negativeTiming = structuredClone(DEFAULT_GENERAL_SETTINGS);
  negativeTiming.timings.additionalMinutesPer200Points = -1;
  assert.equal(parseGeneralSettings(negativeTiming), null);
});

test('general settings parser returns only the supported setting shape', () => {
  const parsed = parseGeneralSettings({ ...DEFAULT_GENERAL_SETTINGS, extra: true });
  assert.ok(parsed);
  assert.equal('extra' in parsed, false);
});

test('timeouts and slide duration must be positive whole numbers with reservation after timeout', () => {
  for (const [section, key, value] of [
    ['clientTimeouts', 'offlineMinutes', 0],
    ['clientTimeouts', 'offlineMinutes', 15],
    ['clientTimeouts', 'reservationMinutes', 1441],
    ['broadcasting', 'slideDurationSeconds', 0],
    ['broadcasting', 'slideDurationSeconds', 1.5],
  ]) {
    const settings = structuredClone(DEFAULT_GENERAL_SETTINGS);
    settings[section][key] = value;
    assert.equal(parseGeneralSettings(settings), null);
  }
  const valid = structuredClone(DEFAULT_GENERAL_SETTINGS);
  valid.clientTimeouts = { offlineMinutes: 2, reservationMinutes: 4 };
  valid.broadcasting.slideDurationSeconds = 25;
  assert.deepEqual(parseGeneralSettings(valid), valid);
});
