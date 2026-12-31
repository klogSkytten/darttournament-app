import type { PoolClient } from 'pg';
import type { DrawSeed, TournamentDraw } from './match-schedule.js';

export type TournamentMatchRules = {
  setsToWin: number;
  legsToWin: number;
  startingScore: number;
  startRule: 'single_in' | 'double_in' | 'master_in';
  checkoutRule: 'single_out' | 'double_out' | 'master_out';
  bullOutRule: 'no_bullout' | 'classic' | 'pdc';
};

export type ProgressionSource =
  | DrawSeed
  | { type: 'entry'; entryId: string }
  | { type: 'outcome'; matchNumber: number; outcome: 'winner' | 'loser' };

export type ProgressionMatch = {
  number: number;
  phaseName: 'Endrunde' | 'Lucky Losers';
  label: string;
  roundNumber: number;
  bracketRound: number;
  ruleKey: string;
  first: ProgressionSource;
  second: ProgressionSource;
};

export type TournamentProgressionPlan = {
  matches: ProgressionMatch[];
  rulesByPhase: Record<string, TournamentMatchRules>;
};

export type GroupStanding = {
  entryId: string;
  groupIndex: number;
  place: number;
  wins: number;
  legDifference: number;
  points: number;
  darts: number;
  averageComplete?: boolean;
};

type QualificationResult = {
  qualifiers: string[];
  additionalQualifiers: string[];
  luckyLosers: string[];
  tiedQualifierIds: string[];
  qualifyingSlots: number;
  tieBreakRankingIds?: string[];
};

type QualificationTieBreak = {
  format: 'knockout2' | 'knockout4' | 'roundRobin';
  stage: 'final' | 'roundRobin' | 'semifinals' | 'placements';
  tiedQualifierIds: string[];
  qualifyingSlots: number;
  startAfterMatchNumber: number;
  rules: TournamentMatchRules;
  rankingCriteria: string[];
};

type PendingQualification = {
  standings: GroupStanding[][];
  qualifierCount: number;
  criteria: string[];
  tiedQualifierIds: string[];
  qualifyingSlots: number;
};

type ProgressionPhase = {
  phase_type: string;
  status: string;
  settings: {
    progressionPlan?: TournamentProgressionPlan;
    resolvedSeeds?: Record<string, string>;
    qualificationTieBreak?: QualificationTieBreak;
  } | null;
};

type ProgressionResult = {
  matchNumber: number;
  status: string;
  winnerEntryId: string | null;
  participants: Array<{ tournamentEntryId: string }>;
};

type GroupResultMatch = {
  winnerEntryId: string;
  participants: Array<{ entryId: string; setsWon: number; legsWon: number }>;
  playerStats: Record<string, { points: number; darts: number }>;
  hasStatistics: boolean;
};

const allowedRankingCriteria = ['Platzierung', 'Siege', 'Leg-Differenz', '3-Dart-Average'];

export function isTournamentProgressionPlan(
  value: unknown,
  draw: TournamentDraw,
  activeMatchNumbers: number[],
): value is TournamentProgressionPlan {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const plan = value as Record<string, unknown>;
  if (!Array.isArray(plan.matches) || !plan.rulesByPhase
    || typeof plan.rulesByPhase !== 'object' || Array.isArray(plan.rulesByPhase)) return false;

  const matches = plan.matches;
  const numbers = new Set(activeMatchNumbers);
  const allNumbers = new Set(activeMatchNumbers);
  const maxActiveNumber = Math.max(0, ...activeMatchNumbers);
  for (const valueMatch of matches) {
    if (!valueMatch || typeof valueMatch !== 'object' || Array.isArray(valueMatch)) return false;
    const match = valueMatch as Record<string, unknown>;
    if (!Number.isSafeInteger(match.number) || Number(match.number) <= maxActiveNumber
      || numbers.has(Number(match.number))
      || !Number.isSafeInteger(match.roundNumber) || Number(match.roundNumber) < 1
      || !Number.isSafeInteger(match.bracketRound) || Number(match.bracketRound) < 0
      || typeof match.label !== 'string' || !match.label.trim()
      || !['Endrunde', 'Lucky Losers'].includes(String(match.phaseName))
      || typeof match.ruleKey !== 'string'
      || !isProgressionSource(match.first) || !isProgressionSource(match.second)) return false;
    numbers.add(Number(match.number));
    allNumbers.add(Number(match.number));
  }

  const expectedNumbers = Array.from({ length: allNumbers.size }, (_item, index) => index + 1);
  if (expectedNumbers.some((number) => !allNumbers.has(number))) return false;

  const phaseRules = plan.rulesByPhase as Record<string, unknown>;
  for (const matchValue of matches) {
    const match = matchValue as ProgressionMatch;
    if (!isTournamentMatchRules(phaseRules[`${match.phaseName}:${match.ruleKey}`])) return false;
    for (const source of [match.first, match.second]) {
      if (source.type === 'outcome') {
        if (source.matchNumber >= match.number || !allNumbers.has(source.matchNumber)) return false;
      } else if (source.type === 'entry') {
        if (!draw.directBracketEntries?.includes(source.entryId)) return false;
      } else if (!isDrawSeedInPhase(source, match.phaseName, draw)) {
        return false;
      }
    }
  }
  return true;
}

function isProgressionSource(value: unknown): value is ProgressionSource {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const source = value as Record<string, unknown>;
  if (source.type === 'group') {
    return Number.isSafeInteger(source.groupIndex) && Number(source.groupIndex) >= 0
      && Number.isSafeInteger(source.place) && Number(source.place) > 0;
  }
  if (source.type === 'additional' || source.type === 'lucky') {
    return Number.isSafeInteger(source.index) && Number(source.index) > 0;
  }
  if (source.type === 'entry') return typeof source.entryId === 'string';
  return source.type === 'outcome'
    && Number.isSafeInteger(source.matchNumber)
    && Number(source.matchNumber) > 0
    && ['winner', 'loser'].includes(String(source.outcome));
}

function isDrawSeedInPhase(
  source: DrawSeed,
  phaseName: ProgressionMatch['phaseName'],
  draw: TournamentDraw,
): boolean {
  const slots = phaseName === 'Lucky Losers' ? draw.brackets.luckyLosers : draw.brackets.endRound;
  return Array.isArray(slots) && slots.some((seed) =>
    seed !== null && seed.type === source.type
      && (seed.type === 'group'
        ? source.type === 'group' && seed.groupIndex === source.groupIndex && seed.place === source.place
        : source.type !== 'group' && seed.index === source.index)
  );
}

function isTournamentMatchRules(value: unknown): value is TournamentMatchRules {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rules = value as Record<string, unknown>;
  return Number.isSafeInteger(rules.setsToWin)
    && Number(rules.setsToWin) >= 1
    && Number(rules.setsToWin) <= 4
    && Number.isSafeInteger(rules.legsToWin)
    && Number(rules.legsToWin) >= 2
    && Number(rules.legsToWin) <= 6
    && [301, 501, 701, 901].includes(Number(rules.startingScore))
    && ['single_in', 'double_in', 'master_in'].includes(String(rules.startRule))
    && ['single_out', 'double_out', 'master_out'].includes(String(rules.checkoutRule))
    && ['no_bullout', 'classic', 'pdc'].includes(String(rules.bullOutRule));
}

export function calculateGroupStandings(
  groups: string[][],
  membersByEntry: Map<string, string[]>,
  matches: GroupResultMatch[],
  _criteria: string[],
): GroupStanding[][] {
  const standings = groups.map((group, groupIndex) => {
    const rows = group.map((entryId) => ({
      entryId,
      groupIndex,
      place: 0,
      wins: 0,
      setsWon: 0,
      legsWon: 0,
      legDifference: 0,
      points: 0,
      darts: 0,
      averageComplete: true,
    }));
    const byId = new Map(rows.map((row) => [row.entryId, row]));
    matches.forEach((match) => {
      if (match.participants.length !== 2
        || !match.participants.every((participant) => byId.has(participant.entryId))) return;
      match.participants.forEach((participant, index) => {
        const row = byId.get(participant.entryId);
        const opponent = match.participants[1 - index];
        if (!row || !opponent) return;
        if (match.winnerEntryId === row.entryId) row.wins += 1;
        row.setsWon += participant.setsWon;
        row.legsWon += participant.legsWon;
        row.legDifference += participant.legsWon - opponent.legsWon;
        if (!match.hasStatistics) row.averageComplete = false;
        for (const memberId of membersByEntry.get(row.entryId) || []) {
          const stats = match.playerStats[memberId];
          if (stats) {
            row.points += stats.points;
            row.darts += stats.darts;
          }
        }
      });
    });

    rows.sort((a, b) => b.setsWon - a.setsWon || b.legsWon - a.legsWon);
    for (let start = 0; start < rows.length;) {
      let end = start + 1;
      while (end < rows.length && rows[end].setsWon === rows[start].setsWon
        && rows[end].legsWon === rows[start].legsWon) end += 1;
      const tied = rows.slice(start, end);
      const canCompareAverage = tied.every((row) => row.averageComplete && row.darts > 0);
      const mini = new Map(tied.map((row) => [row.entryId, { sets: 0, legs: 0 }]));
      const allMet = tied.every((row, index) => tied.slice(index + 1).every((opponent) =>
        matches.some((match) => match.participants.some((participant) => participant.entryId === row.entryId)
          && match.participants.some((participant) => participant.entryId === opponent.entryId))));
      if (!canCompareAverage && allMet) {
        for (const match of matches) {
          if (!match.participants.every((participant) => mini.has(participant.entryId))) continue;
          for (const participant of match.participants) {
            const score = mini.get(participant.entryId);
            if (score) { score.sets += participant.setsWon; score.legs += participant.legsWon; }
          }
        }
      }
      const compare = (a: typeof rows[number], b: typeof rows[number]) => {
        if (canCompareAverage) return b.points / b.darts - a.points / a.darts;
        const left = mini.get(a.entryId)!;
        const right = mini.get(b.entryId)!;
        return right.sets - left.sets || right.legs - left.legs;
      };
      tied.sort(compare);
      tied.forEach((row, index) => {
        row.place = index && compare(row, tied[index - 1]) === 0
          ? tied[index - 1].place : start + index + 1;
        rows[start + index] = row;
      });
      start = end;
    }
    return rows;
  });
  return standings;
}

function compareGroupStanding(
  left: GroupStanding,
  right: GroupStanding,
  criteria: string[],
  includePlacement: boolean,
): number {
  for (const criterion of criteria) {
    let difference = 0;
    if (criterion === 'Platzierung' && includePlacement) difference = left.place - right.place;
    if (criterion === 'Siege') difference = right.wins - left.wins;
    if (criterion === 'Leg-Differenz') difference = right.legDifference - left.legDifference;
    if (criterion === '3-Dart-Average') {
      const leftAverage = left.darts ? left.points / left.darts : 0;
      const rightAverage = right.darts ? right.points / right.darts : 0;
      difference = rightAverage - leftAverage;
    }
    if (difference) return difference;
  }
  return 0;
}

export function orderAdditionalQualifiers(
  standings: GroupStanding[][],
  qualifierCount: number,
  criteria: string[],
): QualificationResult {
  const rows = standings.flat();
  const perGroup = Math.min(
    Math.floor(qualifierCount / standings.length),
    ...standings.map((group) => group.length),
  );
  const directQualifiers: string[] = [];
  const tiedQualifierIds: string[] = [];
  let directTieSlots = 0;
  const candidates: GroupStanding[] = [];
  standings.forEach((group) => {
    for (let start = 0; start < group.length;) {
      let end = start + 1;
      while (end < group.length && group[end].place === group[start].place) end += 1;
      const slotsBeforeCutoff = Math.max(0, Math.min(end, perGroup) - start);
      if (slotsBeforeCutoff === end - start) {
        directQualifiers.push(...group.slice(start, end).map((row) => row.entryId));
      } else if (slotsBeforeCutoff > 0) {
        tiedQualifierIds.push(...group.slice(start, end).map((row) => row.entryId));
        directTieSlots += slotsBeforeCutoff;
      } else {
        candidates.push(...group.slice(start, end));
      }
      start = end;
    }
  });
  const remaining = Math.max(0, qualifierCount - directQualifiers.length - directTieSlots);
  const averageIndex = criteria.indexOf('3-Dart-Average');
  const beforeAverage = averageIndex < 0 ? criteria : criteria.slice(0, averageIndex);
  const compareCandidates = (left: GroupStanding, right: GroupStanding) => {
    const difference = compareGroupStanding(left, right, beforeAverage, true);
    if (difference || averageIndex < 0) return difference;
    const cohort = candidates.filter((row) => compareGroupStanding(left, row, beforeAverage, true) === 0);
    if (cohort.some((row) => row.darts === 0 || row.averageComplete === false)) return 0;
    return compareGroupStanding(left, right, criteria, true);
  };
  candidates.sort((left, right) =>
    compareCandidates(left, right)
      || left.groupIndex - right.groupIndex
      || left.entryId.localeCompare(right.entryId)
  );
  let qualifiedAdditional = 0;
  let tiedStartIndex = -1;
  for (let index = 0; index < candidates.length;) {
    let end = index + 1;
    while (end < candidates.length
      && compareCandidates(candidates[index], candidates[end]) === 0) end += 1;
    const tieSize = end - index;
    if (qualifiedAdditional < remaining && qualifiedAdditional + tieSize > remaining) {
      tiedStartIndex = index;
      tiedQualifierIds.push(...candidates.slice(index, end).map((row) => row.entryId));
      break;
    } else if (qualifiedAdditional + tieSize <= remaining) {
      qualifiedAdditional += tieSize;
    }
    index = end;
  }

  const additional = candidates.slice(0, tiedStartIndex >= 0 ? tiedStartIndex : remaining)
    .map((row) => row.entryId);
  const qualifiers = [...directQualifiers, ...additional];
  const qualified = new Set(qualifiers);
  return {
    qualifiers: [...qualified],
    additionalQualifiers: additional,
    luckyLosers: rows.filter((row) => !qualified.has(row.entryId))
      .sort((left, right) =>
        compareGroupStanding(left, right, criteria, true)
          || left.groupIndex - right.groupIndex
          || left.entryId.localeCompare(right.entryId)
      )
      .map((row) => row.entryId),
    tiedQualifierIds: [...new Set(tiedQualifierIds)],
    qualifyingSlots: directTieSlots + Math.max(0, remaining - qualifiedAdditional),
  };
}

export async function advanceTournament(
  client: PoolClient,
  tournamentId: string,
): Promise<void> {
  const activePhaseResult = await client.query(
    `SELECT id, phase_type, name, phase_order, settings
     FROM tournament_phases
     WHERE tournament_id = $1 AND status = 'in_progress'
     ORDER BY phase_order
     LIMIT 1
     FOR UPDATE`,
    [tournamentId],
  );
  if (!activePhaseResult.rows.length) return;
  const activePhase = activePhaseResult.rows[0];
  const incompleteMatches = await client.query(
    `SELECT 1 FROM tournament_matches
     WHERE phase_id = $1 AND status <> 'completed'
     LIMIT 1`,
    [activePhase.id],
  );
  if (incompleteMatches.rows.length) return;

  await client.query(
    `UPDATE tournament_phases
     SET status = 'completed', completed_at = now(), updated_at = now()
     WHERE id = $1`,
    [activePhase.id],
  );

  const sourcePhaseResult = await client.query(
    `SELECT id, settings FROM tournament_phases
     WHERE tournament_id = $1
     ORDER BY phase_order
     LIMIT 1`,
    [tournamentId],
  );
  const sourceSettings = sourcePhaseResult.rows[0]?.settings as Record<string, unknown> | undefined;
  const plan = sourceSettings?.progressionPlan as TournamentProgressionPlan | undefined;
  const drawResult = await client.query(
    `SELECT draw, winner_tournament_entry_id, dartboard_count
     FROM tournaments WHERE id = $1 FOR UPDATE`,
    [tournamentId],
  );
  const draw = drawResult.rows[0]?.draw as TournamentDraw | null;
  if (!draw || !sourcePhaseResult.rows.length) {
    throw new Error('Tournament progression data is missing');
  }

  let resolvedSeeds = (sourceSettings?.resolvedSeeds as Record<string, string> | undefined) || {};
  const tieBreak = activePhase.settings?.qualificationTieBreak as QualificationTieBreak | undefined;
  if (tieBreak) {
    if (tieBreak.format === 'knockout4' && tieBreak.stage === 'semifinals') {
      const firstFinalist = await resolveProgressionSource(
        client, tournamentId,
        { type: 'outcome', matchNumber: tieBreak.startAfterMatchNumber + 1, outcome: 'winner' },
        {},
      );
      const secondFinalist = await resolveProgressionSource(
        client, tournamentId,
        { type: 'outcome', matchNumber: tieBreak.startAfterMatchNumber + 2, outcome: 'winner' },
        {},
      );
      const firstThirdPlace = await resolveProgressionSource(
        client, tournamentId,
        { type: 'outcome', matchNumber: tieBreak.startAfterMatchNumber + 1, outcome: 'loser' },
        {},
      );
      const secondThirdPlace = await resolveProgressionSource(
        client, tournamentId,
        { type: 'outcome', matchNumber: tieBreak.startAfterMatchNumber + 2, outcome: 'loser' },
        {},
      );
      if (!firstFinalist || !secondFinalist || !firstThirdPlace || !secondThirdPlace) {
        throw new Error('Qualification tie-break semifinal results are incomplete');
      }
      await insertTieBreakPhase(
        client,
        tournamentId,
        tieBreak,
        'placements',
        [
          { firstEntryId: firstFinalist, secondEntryId: secondFinalist, label: 'Entscheidungsspiel-Finale' },
          { firstEntryId: firstThirdPlace, secondEntryId: secondThirdPlace, label: 'Entscheidungsspiel-3. Platz' },
        ],
        Number(drawResult.rows[0].dartboard_count),
        tieBreak.rules,
      );
      return;
    }

    const pending = sourceSettings?.pendingQualification as PendingQualification | undefined;
    if (!pending) throw new Error('Qualification tie-break data is missing');
    const rankedTieEntries = await rankQualificationTieBreak(
      client,
      tournamentId,
      activePhase.id as string,
      tieBreak,
    );
    const qualification = finalizeTieBreakQualification(
      pending.standings,
      pending.qualifierCount,
      pending.criteria,
      pending.tiedQualifierIds,
      rankedTieEntries,
      rankedTieEntries.slice(0, pending.qualifyingSlots),
    );
    resolvedSeeds = resolveDrawSeeds(draw, pending.standings, qualification);
    await client.query(
      `UPDATE tournament_phases
       SET settings = jsonb_set(settings, '{resolvedSeeds}', $2::jsonb, true),
           updated_at = now()
       WHERE id = $1`,
      [sourcePhaseResult.rows[0].id, JSON.stringify(resolvedSeeds)],
    );
  } else if (activePhase.phase_type === 'group') {
    const rankingCriteria = Array.isArray(activePhase.settings?.groupRanking)
      ? activePhase.settings.groupRanking as string[]
      : [];
    const groupData = await loadGroupData(client, tournamentId, activePhase.id, draw);
    const standings = calculateGroupStandings(
      draw.groups || [],
      groupData.membersByEntry,
      groupData.matches,
      rankingCriteria,
    );
    const qualification = orderAdditionalQualifiers(
      standings,
      Math.min(draw.configuration.qualifierCount, groupData.membersByEntry.size),
      rankingCriteria,
    );
    if (qualification.tiedQualifierIds.length) {
      const startAfterMatchNumber = Math.max(
        ...((plan?.matches || []).map((match) => match.number)),
        Number((await client.query(
          'SELECT COALESCE(max(match_number), 0) AS match_number FROM tournament_matches WHERE tournament_id = $1',
          [tournamentId],
        )).rows[0].match_number),
      );
      resolvedSeeds = resolveDrawSeeds(draw, standings, qualification);
      const pendingQualification: PendingQualification = {
        standings,
        qualifierCount: Math.min(draw.configuration.qualifierCount, groupData.membersByEntry.size),
        criteria: rankingCriteria,
        tiedQualifierIds: qualification.tiedQualifierIds,
        qualifyingSlots: qualification.qualifyingSlots,
      };
      await client.query(
        `UPDATE tournament_phases
         SET settings = jsonb_set(
           jsonb_set(settings, '{resolvedSeeds}', $2::jsonb, true),
           '{pendingQualification}', $3::jsonb, true
         ), updated_at = now()
         WHERE id = $1`,
        [sourcePhaseResult.rows[0].id, JSON.stringify(resolvedSeeds), JSON.stringify(pendingQualification)],
      );
      const groupRules = await loadPhaseRules(client, activePhase.id as string);
      await activateTieBreakPhase(
        client,
        tournamentId,
        draw,
        qualification.tiedQualifierIds,
        qualification.qualifyingSlots,
        startAfterMatchNumber,
        Number(drawResult.rows[0].dartboard_count),
        groupRules,
        rankingCriteria,
      );
      return;
    }
    resolvedSeeds = resolveDrawSeeds(draw, standings, qualification);
    await client.query(
      `UPDATE tournament_phases
       SET settings = jsonb_set(settings, '{resolvedSeeds}', $2::jsonb, true),
           updated_at = now()
       WHERE id = $1`,
      [sourcePhaseResult.rows[0].id, JSON.stringify(resolvedSeeds)],
    );
  }

  if (!plan || !plan.matches.length) {
    const winnerEntryId = draw.configuration.groupPhaseEnabled
      ? null
      : await determineTournamentWinner(client, tournamentId, resolvedSeeds);
    await finishTournament(client, tournamentId, winnerEntryId);
    return;
  }

  const completedMatchNumbers = await client.query(
    'SELECT match_number FROM tournament_matches WHERE tournament_id = $1',
    [tournamentId],
  );
  const createdNumbers = new Set(completedMatchNumbers.rows.map((row) => Number(row.match_number)));
  const nextStageMatches: Array<{
    match: ProgressionMatch;
    firstEntryId: string;
    secondEntryId: string;
  }> = [];
  for (const match of plan.matches.slice().sort((left, right) => left.number - right.number)) {
    if (createdNumbers.has(match.number)) continue;
    const firstEntryId = await resolveProgressionSource(client, tournamentId, match.first, resolvedSeeds);
    const secondEntryId = await resolveProgressionSource(client, tournamentId, match.second, resolvedSeeds);
    if (firstEntryId && secondEntryId) {
      nextStageMatches.push({ match, firstEntryId, secondEntryId });
    }
  }

  if (!nextStageMatches.length) {
    const plannedNumbers = plan.matches.map((match) => match.number);
    if (plannedNumbers.every((number) => createdNumbers.has(number))) {
      const winnerEntryId = await determineTournamentWinner(client, tournamentId, resolvedSeeds);
      await finishTournament(client, tournamentId, winnerEntryId);
    }
    return;
  }

  const firstMatch = nextStageMatches[0].match;
  const stageMatches = nextStageMatches.filter(({ match }) =>
    match.phaseName === firstMatch.phaseName
      && match.roundNumber === firstMatch.roundNumber
      && match.ruleKey === firstMatch.ruleKey
  );
  const nextPhaseOrderResult = await client.query(
    'SELECT COALESCE(max(phase_order), 0) + 1 AS phase_order FROM tournament_phases WHERE tournament_id = $1',
    [tournamentId],
  );
  const ruleKey = firstMatch.phaseName === 'Lucky Losers' ? 'lucky' : firstMatch.ruleKey;
  const phaseRules = plan.rulesByPhase[`${firstMatch.phaseName}:${firstMatch.ruleKey}`];
  const groupRanking = Array.isArray(sourceSettings?.groupRanking)
    ? sourceSettings.groupRanking
    : [];
  const phaseSettings = {
    ruleKey,
    groupRanking,
    progressionPlan: plan,
    resolvedSeeds,
  };
  const phaseResult = await client.query(
    `INSERT INTO tournament_phases
       (tournament_id, phase_type, name, phase_order, round_number, status, started_at, settings)
     VALUES ($1, $2, $3, $4, $5, 'in_progress', now(), $6::jsonb)
     RETURNING id`,
    [
      tournamentId,
      firstMatch.phaseName === 'Lucky Losers' ? 'lucky_losers' : 'knockout',
      `${firstMatch.phaseName} · ${firstMatch.label}`,
      nextPhaseOrderResult.rows[0].phase_order,
      firstMatch.roundNumber,
      JSON.stringify(phaseSettings),
    ],
  );
  const phaseId = phaseResult.rows[0].id as string;
  await insertPhaseRules(client, phaseId, phaseRules);
  const matches = stageMatches.map(({ match }) => ({
    number: match.number,
    roundNumber: match.roundNumber,
    label: match.label,
    boardNumber: ((match.number - 1) % Number(drawResult.rows[0].dartboard_count || 1)) + 1,
  }));
  const insertedMatches = await client.query(
    `INSERT INTO tournament_matches
       (tournament_id, phase_id, round_number, match_number, board_number, display_label)
     SELECT $1, $2, x.round_number, x.match_number, x.board_number, x.display_label
     FROM jsonb_to_recordset($3::jsonb) AS x(
       match_number integer, round_number integer, board_number integer, display_label text
     )
     RETURNING id, match_number`,
    [
      tournamentId,
      phaseId,
      JSON.stringify(matches.map((match) => ({
        match_number: match.number,
        round_number: match.roundNumber,
        board_number: match.boardNumber,
        display_label: match.label,
      }))),
    ],
  );
  const matchIds = new Map(insertedMatches.rows.map((row) => [
    Number(row.match_number),
    row.id as string,
  ]));
  const participants = stageMatches.flatMap(({ match, firstEntryId, secondEntryId }) => [
    { matchId: matchIds.get(match.number), entryId: firstEntryId, slot: 1 },
    { matchId: matchIds.get(match.number), entryId: secondEntryId, slot: 2 },
  ]);
  const entries = [...new Set(participants.map((participant) => participant.entryId))];
  await client.query(
    `INSERT INTO tournament_phase_entries (tournament_id, phase_id, tournament_entry_id)
     SELECT $1, $2, entry_id::uuid FROM unnest($3::uuid[]) AS entry_id
     ON CONFLICT (phase_id, tournament_entry_id) DO NOTHING`,
    [tournamentId, phaseId, entries],
  );
  await client.query(
    `INSERT INTO tournament_match_participants
       (tournament_id, phase_id, match_id, tournament_entry_id, slot)
     SELECT $1, $2, x.match_id::uuid, x.entry_id::uuid, x.slot
     FROM jsonb_to_recordset($3::jsonb) AS x(match_id text, entry_id text, slot smallint)`,
    [
      tournamentId,
      phaseId,
      JSON.stringify(participants.map((participant) => ({
        match_id: participant.matchId,
        entry_id: participant.entryId,
        slot: participant.slot,
      }))),
    ],
  );
}

async function loadGroupData(
  client: PoolClient,
  tournamentId: string,
  phaseId: string,
  draw: TournamentDraw,
): Promise<{
  membersByEntry: Map<string, string[]>;
  matches: GroupResultMatch[];
}> {
  const membersResult = await client.query(
    `SELECT tem.tournament_entry_id, tem.person_id
     FROM tournament_entry_members tem
     JOIN tournament_phase_entries tpe
       ON tpe.tournament_entry_id = tem.tournament_entry_id
      AND tpe.phase_id = $2
     WHERE tem.tournament_id = $1
     ORDER BY tem.tournament_entry_id, tem.person_id`,
    [tournamentId, phaseId],
  );
  const membersByEntry = new Map<string, string[]>();
  for (const row of membersResult.rows) {
    const entryId = row.tournament_entry_id as string;
    if (!membersByEntry.has(entryId)) membersByEntry.set(entryId, []);
    membersByEntry.get(entryId)?.push(row.person_id as string);
  }
  const result = await client.query(
    `SELECT tm.id AS match_id, tmr.tournament_entry_id AS winner_entry_id,
            tmp.tournament_entry_id, ter.sets_won, ter.legs_won, tem.person_id,
            tmgs.snapshot
     FROM tournament_matches tm
     JOIN tournament_match_participants tmp ON tmp.match_id = tm.id
     LEFT JOIN tournament_match_results tmr ON tmr.match_id = tm.id
     LEFT JOIN tournament_match_entry_results ter
       ON ter.match_id = tm.id AND ter.tournament_entry_id = tmp.tournament_entry_id
     LEFT JOIN tournament_entry_members tem
       ON tem.tournament_entry_id = tmp.tournament_entry_id
     LEFT JOIN tournament_match_game_states tmgs ON tmgs.match_id = tm.id
     WHERE tm.tournament_id = $1 AND tm.phase_id = $2 AND tm.status = 'completed'
     ORDER BY tm.match_number, tmp.slot, tem.person_id`,
    [tournamentId, phaseId],
  );
  const matchesById = new Map<string, {
    winnerEntryId: string;
    participants: Array<{ entryId: string; setsWon: number; legsWon: number }>;
    playerStats: Record<string, { points: number; darts: number }>;
    hasStatistics: boolean;
  }>();
  for (const row of result.rows) {
    const matchId = row.match_id as string;
    if (!matchesById.has(matchId)) {
      matchesById.set(matchId, {
        winnerEntryId: row.winner_entry_id as string,
        participants: [],
        playerStats: {},
        hasStatistics: Boolean(row.snapshot)
          && (row.snapshot as Record<string, unknown>).winnerEntryId === row.winner_entry_id,
      });
    }
    const match = matchesById.get(matchId);
    if (!match) continue;
    const entryId = row.tournament_entry_id as string;
    const snapshot = row.snapshot as Record<string, unknown> | null;
    const snapshotSets = snapshot?.setsWon as Record<string, number> | undefined;
    const snapshotLegs = snapshot?.legsWon as Record<string, number> | undefined;
    if (!snapshotSets || !snapshotLegs
      || Number(snapshotSets[entryId]) !== Number(row.sets_won || 0)
      || Number(snapshotLegs[entryId]) !== Number(row.legs_won || 0)) match.hasStatistics = false;
    if (!match.participants.some((participant) => participant.entryId === entryId)) {
      match.participants.push({ entryId, setsWon: Number(row.sets_won || 0), legsWon: Number(row.legs_won || 0) });
    }
    if (row.person_id) {
      const playerStats = snapshot?.playerStats as Record<string, unknown> | undefined;
      const stats = playerStats?.[row.person_id as string] as Record<string, unknown> | undefined;
      if (stats) {
        match.playerStats[row.person_id as string] = {
          points: Number(stats.points || 0),
          darts: Number(stats.darts || 0),
        };
      }
    }
  }
  const knownEntries = new Set((draw.groups || []).flat());
  for (const entryId of knownEntries) {
    if (!membersByEntry.has(entryId)) membersByEntry.set(entryId, []);
  }
  return { membersByEntry, matches: [...matchesById.values()] };
}

function resolveDrawSeeds(
  draw: TournamentDraw,
  standings: GroupStanding[][],
  qualification: QualificationResult,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  const qualifiers = new Set(qualification.qualifiers);
  const additional = qualification.additionalQualifiers;
  if (draw.configuration.groupPhaseEnabled) {
    const tieBreakOrder = new Map(
      (qualification.tieBreakRankingIds || []).map((entryId, index) => [entryId, index]),
    );
    standings.forEach((group, groupIndex) => {
      const orderedGroup = group.slice().sort((left, right) =>
        left.place - right.place
        || (tieBreakOrder.get(left.entryId) ?? Number.MAX_SAFE_INTEGER)
          - (tieBreakOrder.get(right.entryId) ?? Number.MAX_SAFE_INTEGER)
      );
      orderedGroup.forEach((row, index) => {
        if (qualifiers.has(row.entryId)) resolved[`group:${groupIndex}:${index + 1}`] = row.entryId;
      });
    });
    additional.forEach((entryId, index) => {
      resolved[`additional:${index + 1}`] = entryId;
    });
    qualification.luckyLosers.forEach((entryId, index) => {
      resolved[`lucky:${index + 1}`] = entryId;
    });
  } else {
    (draw.directBracketEntries || []).forEach((entryId, index) => {
      if (entryId) resolved[`entry:${entryId}`] = entryId;
      else resolved[`bye:${index + 1}`] = '';
    });
  }
  return resolved;
}

function resolveSeedSource(
  source: Exclude<ProgressionSource, { type: 'outcome' }>,
  resolvedSeeds: Record<string, string>,
): string | null {
  if (source.type === 'entry') return source.entryId;
  return resolvedSeeds[seedKey(source)] || null;
}

export function plannedProgressionMatches(phases: ProgressionPhase[], matches: ProgressionResult[]) {
  const group = phases.find((phase) => phase.phase_type === 'group');
  if (group?.status !== 'completed'
    || phases.some((phase) => phase.status === 'in_progress' && phase.settings?.qualificationTieBreak)) return [];
  const plan = group.settings?.progressionPlan;
  const resolvedSeeds = group.settings?.resolvedSeeds;
  if (!plan || !resolvedSeeds) return [];

  const results = new Map(matches.map((match) => [match.matchNumber, match]));
  const resolve = (source: ProgressionSource): string | null => {
    if (source.type !== 'outcome') return resolveSeedSource(source, resolvedSeeds);
    const result = results.get(source.matchNumber);
    if (!result || result.status !== 'completed' || result.participants.length !== 2
      || !result.participants.some((participant) => participant.tournamentEntryId === result.winnerEntryId)) return null;
    return source.outcome === 'winner' ? result.winnerEntryId
      : result.participants.find((participant) => participant.tournamentEntryId !== result.winnerEntryId)
        ?.tournamentEntryId || null;
  };
  return plan.matches.slice().sort((first, second) => first.number - second.number)
    .filter((match) => !results.has(match.number))
    .map((match) => ({
      matchNumber: match.number,
      phaseName: match.phaseName,
      label: match.label,
      participants: [match.first, match.second].flatMap((source, index) => {
        const tournamentEntryId = resolve(source);
        return tournamentEntryId ? [{ slot: index + 1, tournamentEntryId }] : [];
      }),
    }))
    .filter((match) => match.participants.length > 0);
}

async function resolveProgressionSource(
  client: PoolClient,
  tournamentId: string,
  source: ProgressionSource,
  resolvedSeeds: Record<string, string>,
): Promise<string | null> {
  if (source.type !== 'outcome') return resolveSeedSource(source, resolvedSeeds);
  const result = await client.query(
    `SELECT tmr.tournament_entry_id AS winner_entry_id,
            tmp.tournament_entry_id AS participant_entry_id
     FROM tournament_matches tm
     JOIN tournament_match_results tmr ON tmr.match_id = tm.id
     JOIN tournament_match_participants tmp ON tmp.match_id = tm.id
     WHERE tm.tournament_id = $1 AND tm.match_number = $2
     ORDER BY tmp.slot`,
    [tournamentId, source.matchNumber],
  );
  if (result.rows.length !== 2) return null;
  if (source.outcome === 'winner') return result.rows[0].winner_entry_id as string;
  return result.rows.find((row) => row.participant_entry_id !== result.rows[0].winner_entry_id)
    ?.participant_entry_id as string || null;
}

function seedKey(source: DrawSeed): string {
  if (source.type === 'group') return `group:${source.groupIndex}:${source.place}`;
  return `${source.type}:${source.index}`;
}

async function determineTournamentWinner(
  client: PoolClient,
  tournamentId: string,
  resolvedSeeds?: Record<string, string>,
): Promise<string | null> {
  const finalResult = await client.query(
    `SELECT tmr.tournament_entry_id
     FROM tournament_matches tm
     JOIN tournament_match_results tmr ON tmr.match_id = tm.id
     JOIN tournament_phases tp ON tp.id = tm.phase_id
     WHERE tm.tournament_id = $1 AND tm.display_label = 'Finale'
       AND tp.phase_type IN ('knockout', 'lucky_losers')
     ORDER BY tm.match_number DESC
     LIMIT 1`,
    [tournamentId],
  );
  if (finalResult.rows.length) return finalResult.rows[0].tournament_entry_id as string;
  const lastResult = await client.query(
    `SELECT tmr.tournament_entry_id
     FROM tournament_matches tm
     JOIN tournament_match_results tmr ON tmr.match_id = tm.id
     WHERE tm.tournament_id = $1
     ORDER BY tm.match_number DESC
     LIMIT 1`,
    [tournamentId],
  );
  if (lastResult.rows.length) return lastResult.rows[0].tournament_entry_id as string;
  return Object.values(resolvedSeeds || {})[0] || null;
}

async function finishTournament(
  client: PoolClient,
  tournamentId: string,
  winnerEntryId: string | null,
): Promise<void> {
  await client.query(
    `UPDATE tournaments
     SET status = 'finished', winner_tournament_entry_id = $2,
         client_active = false, updated_at = now()
     WHERE id = $1`,
    [tournamentId, winnerEntryId],
  );
}

async function insertPhaseRules(
  client: PoolClient,
  phaseId: string,
  rules: TournamentMatchRules,
): Promise<void> {
  await client.query(
    `INSERT INTO tournament_phase_rules
       (phase_id, sets_to_win, legs_to_win, starting_score, start_rule, checkout_rule, bull_out_rule)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [phaseId, rules.setsToWin, rules.legsToWin, rules.startingScore,
      rules.startRule, rules.checkoutRule, rules.bullOutRule],
  );
}

async function loadPhaseRules(client: PoolClient, phaseId: string): Promise<TournamentMatchRules> {
  const result = await client.query(
    `SELECT sets_to_win, legs_to_win, starting_score, start_rule, checkout_rule, bull_out_rule
     FROM tournament_phase_rules WHERE phase_id = $1`,
    [phaseId],
  );
  if (!result.rows.length) throw new Error('The active phase has no match rules');
  const rules = result.rows[0];
  return {
    setsToWin: Number(rules.sets_to_win),
    legsToWin: Number(rules.legs_to_win),
    startingScore: Number(rules.starting_score),
    startRule: rules.start_rule,
    checkoutRule: rules.checkout_rule,
    bullOutRule: rules.bull_out_rule,
  };
}

async function activateTieBreakPhase(
  client: PoolClient,
  tournamentId: string,
  _draw: TournamentDraw,
  entryIds: string[],
  qualifyingSlots: number,
  startAfterMatchNumber: number,
  boardCount: number,
  rules: TournamentMatchRules,
  rankingCriteria: string[],
): Promise<void> {
  if (entryIds.length < 2 || qualifyingSlots < 1 || qualifyingSlots >= entryIds.length) {
    throw new Error('Qualification tie-break configuration is invalid');
  }
  const format: QualificationTieBreak['format'] = entryIds.length === 2
    ? 'knockout2'
    : entryIds.length === 4 ? 'knockout4' : 'roundRobin';
  const stage: QualificationTieBreak['stage'] = format === 'knockout4'
    ? 'semifinals'
    : format === 'knockout2' ? 'final' : 'roundRobin';
  const tieBreak: QualificationTieBreak = {
    format,
    stage,
    tiedQualifierIds: entryIds,
    qualifyingSlots,
    startAfterMatchNumber,
    rules,
    rankingCriteria,
  };
  const matches: TieBreakMatch[] = format === 'knockout4'
    ? [
      { firstEntryId: entryIds[0], secondEntryId: entryIds[3], label: 'Entscheidungsspiel-Halbfinale 1' },
      { firstEntryId: entryIds[1], secondEntryId: entryIds[2], label: 'Entscheidungsspiel-Halbfinale 2' },
    ]
    : tieBreakPairs(entryIds).map(([firstEntryId, secondEntryId], index) => ({
      firstEntryId,
      secondEntryId,
      label: format === 'knockout2' ? 'Entscheidungsspiel' : `Entscheidungsspiel ${index + 1}`,
    }));
  await insertTieBreakPhase(client, tournamentId, tieBreak, stage, matches, boardCount, rules);
}

type TieBreakMatch = {
  firstEntryId: string;
  secondEntryId: string;
  label: string;
};

function tieBreakPairs(entryIds: string[]): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (let first = 0; first < entryIds.length; first += 1) {
    for (let second = first + 1; second < entryIds.length; second += 1) {
      pairs.push([entryIds[first], entryIds[second]]);
    }
  }
  return pairs;
}

async function insertTieBreakPhase(
  client: PoolClient,
  tournamentId: string,
  tieBreak: QualificationTieBreak,
  stage: QualificationTieBreak['stage'],
  matches: TieBreakMatch[],
  boardCount: number,
  rules: TournamentMatchRules,
): Promise<void> {
  const phaseOrderResult = await client.query(
    'SELECT COALESCE(max(phase_order), 0) + 1 AS phase_order FROM tournament_phases WHERE tournament_id = $1',
    [tournamentId],
  );
  const phaseSettings = {
    ruleKey: 'group',
    groupRanking: tieBreak.rankingCriteria,
    qualificationTieBreak: { ...tieBreak, stage },
  };
  const phaseResult = await client.query(
    `INSERT INTO tournament_phases
       (tournament_id, phase_type, name, phase_order, round_number, status, started_at, settings)
     VALUES ($1, 'knockout', $2, $3, 1, 'in_progress', now(), $4::jsonb)
     RETURNING id`,
    [
      tournamentId,
      stage === 'semifinals' ? 'Entscheidungsspiele · Halbfinale' : 'Entscheidungsspiele · Qualifikation',
      phaseOrderResult.rows[0].phase_order,
      JSON.stringify(phaseSettings),
    ],
  );
  const phaseId = phaseResult.rows[0].id as string;
  await insertPhaseRules(client, phaseId, rules);
  const matchesToInsert = matches.map((match, index) => {
    const matchNumber = tieBreak.startAfterMatchNumber + (stage === 'placements' ? 3 : 1) + index;
    return {
      match_number: matchNumber,
      round_number: 1,
      board_number: ((matchNumber - 1) % boardCount) + 1,
      display_label: match.label,
    };
  });
  const insertedMatches = await client.query(
    `INSERT INTO tournament_matches
       (tournament_id, phase_id, round_number, match_number, board_number, display_label)
     SELECT $1, $2, x.round_number, x.match_number, x.board_number, x.display_label
     FROM jsonb_to_recordset($3::jsonb) AS x(
       match_number integer, round_number integer, board_number integer, display_label text
     )
     RETURNING id, match_number`,
    [tournamentId, phaseId, JSON.stringify(matchesToInsert)],
  );
  const matchIds = new Map(insertedMatches.rows.map((row) => [
    Number(row.match_number),
    row.id as string,
  ]));
  const participants = matches.flatMap((match, index) => {
    const matchId = matchIds.get(matchesToInsert[index].match_number);
    return [
      { matchId, entryId: match.firstEntryId, slot: 1 },
      { matchId, entryId: match.secondEntryId, slot: 2 },
    ];
  });
  const entries = [...new Set(participants.map((participant) => participant.entryId))];
  await client.query(
    `INSERT INTO tournament_phase_entries (tournament_id, phase_id, tournament_entry_id)
     SELECT $1, $2, entry_id::uuid FROM unnest($3::uuid[]) AS entry_id
     ON CONFLICT (phase_id, tournament_entry_id) DO NOTHING`,
    [tournamentId, phaseId, entries],
  );
  await client.query(
    `INSERT INTO tournament_match_participants
       (tournament_id, phase_id, match_id, tournament_entry_id, slot)
     SELECT $1, $2, x.match_id::uuid, x.entry_id::uuid, x.slot
     FROM jsonb_to_recordset($3::jsonb) AS x(match_id text, entry_id text, slot smallint)`,
    [
      tournamentId,
      phaseId,
      JSON.stringify(participants.map((participant) => ({
        match_id: participant.matchId,
        entry_id: participant.entryId,
        slot: participant.slot,
      }))),
    ],
  );
}

async function rankQualificationTieBreak(
  client: PoolClient,
  tournamentId: string,
  phaseId: string,
  tieBreak: QualificationTieBreak,
): Promise<string[]> {
  if (tieBreak.format === 'knockout2') {
    const result = await getMatchOutcome(client, tournamentId, tieBreak.startAfterMatchNumber + 1);
    return [result.winnerEntryId, result.loserEntryId];
  }
  if (tieBreak.format === 'knockout4') {
    const final = await getMatchOutcome(client, tournamentId, tieBreak.startAfterMatchNumber + 3);
    const thirdPlace = await getMatchOutcome(client, tournamentId, tieBreak.startAfterMatchNumber + 4);
    return [
      final.winnerEntryId,
      final.loserEntryId,
      thirdPlace.winnerEntryId,
      thirdPlace.loserEntryId,
    ];
  }

  const result = await client.query(
    `SELECT tmp.tournament_entry_id, ter.legs_won, tmr.tournament_entry_id AS winner_entry_id
     FROM tournament_matches tm
     JOIN tournament_match_participants tmp ON tmp.match_id = tm.id
     JOIN tournament_match_results tmr ON tmr.match_id = tm.id
     LEFT JOIN tournament_match_entry_results ter
       ON ter.match_id = tm.id AND ter.tournament_entry_id = tmp.tournament_entry_id
     WHERE tm.phase_id = $1
     ORDER BY tm.match_number, tmp.slot`,
    [phaseId],
  );
  const expectedRows = tieBreak.tiedQualifierIds.length * (tieBreak.tiedQualifierIds.length - 1);
  if (result.rows.length !== expectedRows) {
     throw new Error('Qualification round-robin results are incomplete');
  }
  const standings = new Map(tieBreak.tiedQualifierIds.map((entryId, index) => [
    entryId, { entryId, index, wins: 0, legDifference: 0 },
  ]));
  for (let index = 0; index < result.rows.length; index += 2) {
    const first = result.rows[index];
    const second = result.rows[index + 1];
    if (!first || !second) throw new Error('Qualification round-robin result is incomplete');
    const firstStanding = standings.get(first.tournament_entry_id as string);
    const secondStanding = standings.get(second.tournament_entry_id as string);
    if (!firstStanding || !secondStanding) throw new Error('Qualification round-robin has an unknown participant');
    if (first.winner_entry_id === first.tournament_entry_id) firstStanding.wins += 1;
    else secondStanding.wins += 1;
    const firstLegs = Number(first.legs_won || 0);
    const secondLegs = Number(second.legs_won || 0);
    firstStanding.legDifference += firstLegs - secondLegs;
    secondStanding.legDifference += secondLegs - firstLegs;
  }
  return [...standings.values()]
    .sort((left, right) =>
      right.wins - left.wins
      || right.legDifference - left.legDifference
      || left.index - right.index
    )
    .map((standing) => standing.entryId);
}

async function getMatchOutcome(
  client: PoolClient,
  tournamentId: string,
  matchNumber: number,
): Promise<{ winnerEntryId: string; loserEntryId: string }> {
  const result = await client.query(
    `SELECT tmr.tournament_entry_id AS winner_entry_id, tmp.tournament_entry_id
     FROM tournament_matches tm
     JOIN tournament_match_results tmr ON tmr.match_id = tm.id
     JOIN tournament_match_participants tmp ON tmp.match_id = tm.id
     WHERE tm.tournament_id = $1 AND tm.match_number = $2
     ORDER BY tmp.slot`,
    [tournamentId, matchNumber],
  );
  if (result.rows.length !== 2) throw new Error('Qualification tie-break match result is incomplete');
  const winnerEntryId = result.rows[0].winner_entry_id as string;
  const loserEntryId = result.rows.find((row) =>
    row.tournament_entry_id !== winnerEntryId)?.tournament_entry_id as string | undefined;
  if (!loserEntryId) throw new Error('Qualification tie-break winner is invalid');
  return { winnerEntryId, loserEntryId };
}

function finalizeTieBreakQualification(
  standings: GroupStanding[][],
  qualifierCount: number,
  criteria: string[],
  tiedQualifierIds: string[],
  tieBreakRankingIds: string[],
  tieBreakQualifiers: string[],
): QualificationResult {
  const initial = orderAdditionalQualifiers(standings, qualifierCount, criteria);
  const tied = new Set(tiedQualifierIds);
  const qualifiers = new Set(initial.qualifiers.filter((entryId) => !tied.has(entryId)));
  tieBreakQualifiers.forEach((entryId) => qualifiers.add(entryId));
  const rows = standings.flat();
  const perGroup = Math.min(
    Math.floor(qualifierCount / standings.length),
    ...standings.map((group) => group.length),
  );
  const tieBreakOrder = new Map(
    tieBreakRankingIds.map((entryId, index) => [entryId, index]),
  );
  const additionalQualifiers = rows
    .filter((row) => row.place > perGroup && qualifiers.has(row.entryId))
    .sort((left, right) =>
      compareGroupStanding(left, right, criteria, true)
      || (tieBreakOrder.get(left.entryId) ?? Number.MAX_SAFE_INTEGER)
        - (tieBreakOrder.get(right.entryId) ?? Number.MAX_SAFE_INTEGER)
      || left.groupIndex - right.groupIndex
      || left.entryId.localeCompare(right.entryId)
    )
    .map((row) => row.entryId);
  return {
    qualifiers: [...qualifiers],
    additionalQualifiers,
    luckyLosers: rows.filter((row) => !qualifiers.has(row.entryId))
      .sort((left, right) =>
        compareGroupStanding(left, right, criteria, true)
        || (tieBreakOrder.get(left.entryId) ?? Number.MAX_SAFE_INTEGER)
          - (tieBreakOrder.get(right.entryId) ?? Number.MAX_SAFE_INTEGER)
        || left.groupIndex - right.groupIndex
        || left.entryId.localeCompare(right.entryId)
      )
      .map((row) => row.entryId),
    tiedQualifierIds: [],
    qualifyingSlots: 0,
    tieBreakRankingIds,
  };
}
