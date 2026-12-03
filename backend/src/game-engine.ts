export type GameRules = {
  startingScore: number;
  setsToWin: number;
  legsToWin: number;
  startRule: 'single_in' | 'double_in' | 'master_in';
  checkoutRule: 'single_out' | 'double_out' | 'master_out';
  bullOutRule: 'no_bullout' | 'classic' | 'pdc';
};

export type GameDart =
  | { kind: 'number'; value: number; multiplier: 1 | 2 | 3 }
  | { kind: 'bull'; multiplier: 1 | 2 }
  | { kind: 'bouncer' };

export type GameParty = {
  id: string;
  slot: 1 | 2;
  name?: string;
  members: Array<{ id: string; name: string; nickname?: string | null }>;
};

export type GameVisitRecord = {
  id: string;
  turnNumber: number;
  darts: GameDart[];
};

type PlayerStats = {
  points: number;
  darts: number;
  bouncers: number;
  checkoutAttempts: number;
  successfulCheckouts: number;
};

export type GameSnapshot = {
  currentSet: number;
  currentLeg: number;
  currentEntryId: string | null;
  currentPlayerId: string | null;
  legStartingEntryId: string | null;
  remainingScores: Record<string, number>;
  openedEntries: Record<string, boolean>;
  nextTeamPlayerIds: Record<string, string>;
  setsWon: Record<string, number>;
  legsWon: Record<string, number>;
  legsInSet: Record<string, number>;
  winnerEntryId: string | null;
  playerStats: Record<string, PlayerStats>;
  lastVisits: Record<string, Record<string, unknown>>;
};

export type ComputedVisit = {
  id: string;
  turnNumber: number;
  setNumber: number;
  legNumber: number;
  tournamentEntryId: string;
  playerId: string;
  darts: GameDart[];
  startScore: number;
  endScore: number;
  awardedPoints: number;
  dartsThrown: number;
  wasBust: boolean;
  checkout: boolean;
  checkoutAttempts: number;
  openedAtStart: boolean;
};

export function parseDarts(value: unknown): GameDart[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) return null;
  const darts: GameDart[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const dart = raw as Record<string, unknown>;
    if (dart.kind === 'bouncer') {
      darts.push({ kind: 'bouncer' });
    } else if (dart.kind === 'bull' && (dart.multiplier === 1 || dart.multiplier === 2)) {
      darts.push({ kind: 'bull', multiplier: dart.multiplier });
    } else if (dart.kind === 'number'
      && Number.isSafeInteger(dart.value)
      && Number(dart.value) >= 0
      && Number(dart.value) <= 20
      && (dart.multiplier === 1 || dart.multiplier === 2 || dart.multiplier === 3)
      && (dart.value !== 0 || dart.multiplier === 1)) {
      darts.push({
        kind: 'number',
        value: dart.value as number,
        multiplier: dart.multiplier,
      });
    } else {
      return null;
    }
  }
  return darts;
}

export function isValidTeamOrder(
  parties: GameParty[],
  teamFirstThrowers: unknown,
): teamFirstThrowers is Record<string, string> {
  if (!teamFirstThrowers || typeof teamFirstThrowers !== 'object' || Array.isArray(teamFirstThrowers)) {
    return false;
  }
  const selection = teamFirstThrowers as Record<string, unknown>;
  return parties.every((party) => party.members.some((member) => member.id === selection[party.id]))
    && Object.keys(selection).every((entryId) => parties.some((party) => party.id === entryId));
}

function otherEntry(entryId: string, parties: GameParty[]): string {
  return parties.find((party) => party.id !== entryId)?.id || entryId;
}

function dartPoints(dart: GameDart): number {
  if (dart.kind === 'bouncer') return 0;
  if (dart.kind === 'bull') return dart.multiplier === 2 ? 50 : 25;
  return dart.value * dart.multiplier;
}

function isDouble(dart: GameDart): boolean {
  return dart.kind === 'bull' ? dart.multiplier === 2 : dart.kind === 'number' && dart.multiplier === 2;
}

function opensIn(dart: GameDart, rule: GameRules['startRule']): boolean {
  if (rule === 'single_in') return dart.kind !== 'bouncer';
  if (dart.kind === 'bull' && rule === 'master_in') return true;
  if (rule === 'double_in') return isDouble(dart);
  return isDouble(dart)
    || (dart.kind === 'number' && dart.multiplier === 3);
}

function isLegalOut(dart: GameDart, rule: GameRules['checkoutRule']): boolean {
  if (dart.kind === 'bouncer') return false;
  if (rule === 'single_out') return true;
  if (dart.kind === 'bull' && rule === 'master_out') return true;
  if (rule === 'double_out') return isDouble(dart);
  return isDouble(dart) || (dart.kind === 'number' && dart.multiplier === 3);
}

function canCheckoutInOne(score: number, rule: GameRules['checkoutRule']): boolean {
  if (score <= 0) return false;
  for (let value = 1; value <= 20; value += 1) {
    for (const multiplier of [1, 2, 3] as const) {
      const dart: GameDart = { kind: 'number', value, multiplier };
      if (dartPoints(dart) === score && isLegalOut(dart, rule)) return true;
    }
  }
  for (const multiplier of [1, 2] as const) {
    const dart: GameDart = { kind: 'bull', multiplier };
    if (dartPoints(dart) === score && isLegalOut(dart, rule)) return true;
  }
  return false;
}

function initialSnapshot(
  rules: GameRules,
  parties: GameParty[],
  setup: Record<string, unknown>,
): GameSnapshot {
  const teamFirstThrowers = setup.teamFirstThrowers as Record<string, string>;
  const bullOffWinner = typeof setup.bullOffWinnerEntryId === 'string'
    ? setup.bullOffWinnerEntryId : null;
  const firstEntry = bullOffWinner
    || (rules.bullOutRule === 'no_bullout' ? parties.find((party) => party.slot === 1)?.id : null)
    || null;
  const scores = Object.fromEntries(parties.map((party) => [party.id, rules.startingScore]));
  const counters = Object.fromEntries(parties.map((party) => [party.id, 0]));
  const members = Object.fromEntries(parties.map((party) => [
    party.id,
    teamFirstThrowers?.[party.id] || party.members[0]?.id || '',
  ]));
  const playerStats = Object.fromEntries(parties.flatMap((party) => party.members.map((member) => [
    member.id, { points: 0, darts: 0, bouncers: 0, checkoutAttempts: 0, successfulCheckouts: 0 },
  ])));
  return {
    currentSet: 1,
    currentLeg: 1,
    currentEntryId: firstEntry,
    currentPlayerId: firstEntry ? members[firstEntry] || null : null,
    legStartingEntryId: firstEntry,
    remainingScores: scores,
    openedEntries: Object.fromEntries(parties.map((party) => [
      party.id, rules.startRule === 'single_in',
    ])),
    nextTeamPlayerIds: members,
    setsWon: { ...counters },
    legsWon: { ...counters },
    legsInSet: { ...counters },
    winnerEntryId: null,
    playerStats,
    lastVisits: {},
  };
}

export function replayGame(
  rules: GameRules,
  parties: GameParty[],
  setup: Record<string, unknown>,
  visits: GameVisitRecord[],
): { snapshot: GameSnapshot; visits: ComputedVisit[] } {
  const snapshot = initialSnapshot(rules, parties, setup);
  const computedVisits: ComputedVisit[] = [];
  if (!snapshot.currentEntryId && visits.length) {
    throw new Error('Bull-Off must be recorded before score visits.');
  }

  for (const visit of visits) {
    if (snapshot.winnerEntryId || !snapshot.currentEntryId) {
      throw new Error('Game has already ended before this visit.');
    }
    const entryId = snapshot.currentEntryId;
    const playerId = snapshot.nextTeamPlayerIds[entryId];
    const startScore = snapshot.remainingScores[entryId];
    let remaining = startScore;
    let opened = snapshot.openedEntries[entryId];
    const openedAtStart = opened;
    let awardedPoints = 0;
    let checkoutAttempts = 0;
    let wasBust = false;
    let checkout = false;
    let processedDarts = 0;

    for (const dart of visit.darts) {
      processedDarts += 1;
      const opens = !opened && opensIn(dart, rules.startRule);
      if ((opened || opens) && canCheckoutInOne(remaining, rules.checkoutRule)) checkoutAttempts += 1;
      if (!opened && opens) opened = true;
      if (!opened) continue;

      const nextRemaining = remaining - dartPoints(dart);
      if (nextRemaining === 0) {
        if (isLegalOut(dart, rules.checkoutRule)) {
          remaining = 0;
          awardedPoints += dartPoints(dart);
          checkout = true;
        } else {
          wasBust = true;
        }
        break;
      }
      if (nextRemaining < 0 || (
        nextRemaining === 1
        && remaining !== 1
        && rules.checkoutRule !== 'single_out'
      )) {
        wasBust = true;
        break;
      }
      remaining = nextRemaining;
      awardedPoints += dartPoints(dart);
    }

    if ((wasBust || checkout) && processedDarts !== visit.darts.length) {
      throw new Error('A visit cannot contain darts after a bust or checkout.');
    }
    if (!wasBust && !checkout && visit.darts.length !== 3) {
      throw new Error('A visit must contain three darts unless it ends in a bust or checkout.');
    }
    const endScore = wasBust ? startScore : remaining;
    if (wasBust) awardedPoints = 0;
    snapshot.remainingScores[entryId] = endScore;
    snapshot.openedEntries[entryId] = opened;

    const stats = snapshot.playerStats[playerId];
    stats.points += awardedPoints;
    stats.darts += visit.darts.length;
    stats.bouncers += visit.darts.filter((dart) => dart.kind === 'bouncer').length;
    stats.checkoutAttempts += checkoutAttempts;
    if (checkout) stats.successfulCheckouts += 1;

    const computed: ComputedVisit = {
      id: visit.id,
      turnNumber: visit.turnNumber,
      setNumber: snapshot.currentSet,
      legNumber: snapshot.currentLeg,
      tournamentEntryId: entryId,
      playerId,
      darts: visit.darts,
      startScore,
      endScore,
      awardedPoints,
      dartsThrown: visit.darts.length,
      wasBust,
      checkout,
      checkoutAttempts,
      openedAtStart,
    };
    computedVisits.push(computed);
    snapshot.lastVisits[entryId] = computed;

    const party = parties.find((candidate) => candidate.id === entryId);
    if (party && party.members.length > 1) {
      const currentIndex = party.members.findIndex((member) => member.id === playerId);
      snapshot.nextTeamPlayerIds[entryId] = party.members[(currentIndex + 1) % party.members.length].id;
    }

    if (checkout) {
      snapshot.legsWon[entryId] += 1;
      snapshot.legsInSet[entryId] += 1;
      const setWon = snapshot.legsInSet[entryId] >= rules.legsToWin;
      if (setWon) {
        snapshot.setsWon[entryId] += 1;
        snapshot.legsInSet = Object.fromEntries(parties.map((candidate) => [candidate.id, 0]));
      }
      if (setWon && snapshot.setsWon[entryId] >= rules.setsToWin) {
        snapshot.winnerEntryId = entryId;
        snapshot.currentEntryId = null;
        snapshot.currentPlayerId = null;
        continue;
      }
      if (setWon) snapshot.currentSet += 1;
      snapshot.legStartingEntryId = otherEntry(snapshot.legStartingEntryId || entryId, parties);
      snapshot.currentEntryId = snapshot.legStartingEntryId;
      snapshot.currentPlayerId = snapshot.nextTeamPlayerIds[snapshot.currentEntryId];
      snapshot.currentLeg = setWon ? 1 : snapshot.currentLeg + 1;
      snapshot.remainingScores = Object.fromEntries(parties.map((candidate) => [candidate.id, rules.startingScore]));
      snapshot.openedEntries = Object.fromEntries(parties.map((candidate) => [
        candidate.id, rules.startRule === 'single_in',
      ]));
    } else {
      snapshot.currentEntryId = otherEntry(entryId, parties);
      snapshot.currentPlayerId = snapshot.nextTeamPlayerIds[snapshot.currentEntryId];
    }
  }

  return { snapshot, visits: computedVisits };
}

export function average(stats: Pick<PlayerStats, 'points' | 'darts'>): number | null {
  return stats.darts ? Number((3 * stats.points / stats.darts).toFixed(2)) : null;
}

export function checkoutRate(stats: Pick<PlayerStats, 'checkoutAttempts' | 'successfulCheckouts'>): number | null {
  return stats.checkoutAttempts
    ? Number((100 * stats.successfulCheckouts / stats.checkoutAttempts).toFixed(2))
    : null;
}
