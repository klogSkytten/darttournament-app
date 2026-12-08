export type DrawSeed = { type: 'group'; groupIndex: number; place: number }
  | { type: 'additional' | 'lucky'; index: number };

export type TournamentDraw = {
  version: 1;
  configuration: {
    groupPhaseEnabled: boolean;
    groupCount: number;
    gamesPerPair: number;
    qualifierCount: number;
    placementPhaseEnabled: boolean;
    placementGames: boolean;
    luckyLosers: boolean;
  };
  groups: string[][] | null;
  directBracketEntries: (string | null)[] | null;
  brackets: {
    endRound: (DrawSeed | null)[] | null;
    luckyLosers: (DrawSeed | null)[] | null;
  };
};

function countBracketMatches(initialSlots: readonly unknown[], placementGames: boolean): number {
  let matches = 0;
  let brackets = [initialSlots.map((slot) => slot !== null)];
  while (brackets.length) {
    const next: boolean[][] = [];
    for (const slots of brackets) {
      if (slots.filter(Boolean).length < 2) continue;
      let winners = 0;
      let losers = 0;
      for (let index = 0; index < slots.length; index += 2) {
        if (slots[index] || slots[index + 1]) winners += 1;
        if (slots[index] && slots[index + 1]) {
          matches += 1;
          if (placementGames) losers += 1;
        }
      }
      for (const count of [winners, losers]) {
        if (count < 2) continue;
        const size = 2 ** Math.ceil(Math.log2(count));
        const byes = size - count;
        next.push([
          ...Array.from({ length: byes }, () => [true, false]).flat(),
          ...Array.from({ length: count - byes }, () => true),
        ]);
      }
    }
    brackets = next;
  }
  return matches;
}

export function plannedMatchCount(draw: TournamentDraw): number {
  const { configuration, groups, directBracketEntries, brackets } = draw;
  const groupMatches = configuration.groupPhaseEnabled
    ? (groups || []).reduce((total, group) =>
      total + group.length * (group.length - 1) / 2 * configuration.gamesPerPair, 0)
    : 0;
  const finalSlots = configuration.groupPhaseEnabled ? brackets.endRound : directBracketEntries;
  const finalMatches = configuration.placementPhaseEnabled && finalSlots
    ? countBracketMatches(finalSlots, configuration.placementGames) : 0;
  const luckyMatches = configuration.groupPhaseEnabled && configuration.luckyLosers && brackets.luckyLosers
    ? countBracketMatches(brackets.luckyLosers, true) : 0;
  return groupMatches + finalMatches + luckyMatches;
}
