'use strict';

const page = document.getElementById('display');
const errorBox = document.getElementById('error');
const random = new Uint8Array(16);
crypto.getRandomValues(random);
const displayId = Array.from(random, (value) => value.toString(16).padStart(2, '0')).join('');
let data = null;
let sequence = [];
let position = 0;
let nextSlideAt = 0;
let phaseKey = '';
let refreshing = false;
let renderedHtml = '';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const chunks = (items, size) => {
  const result = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result.length ? result : [[]];
};
const groupLabel = (index) => {
  let value = index + 1;
  let result = '';
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + value % 26) + result;
    value = Math.floor(value / 26);
  }
  return result;
};
const entryName = (entry) => entry?.team_name || entry?.person_nickname
  || entry?.person_first_name || [entry?.person_first_name, entry?.person_last_name].filter(Boolean).join(' ')
  || 'Teilnehmer';
const average = (points, darts) => darts ? (3 * points / darts).toFixed(2) : '–';

async function request(url, options) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

async function heartbeat(leaving = false) {
  const body = JSON.stringify({ id: displayId, leaving });
  if (leaving && navigator.sendBeacon) {
    navigator.sendBeacon('/display/heartbeat', new Blob([body], { type: 'application/json' }));
    return;
  }
  const response = await fetch('/display/heartbeat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body
  });
  if (!response.ok) throw new Error(`Dashboard-Status: HTTP ${response.status}`);
}

function showError(error) {
  errorBox.hidden = false;
  errorBox.textContent = `Verbindung unterbrochen: ${error.message}`;
}

function statsFor(entry, match) {
  const stats = match.snapshot?.playerStats || {};
  return (entry.members || []).reduce((total, member) => {
    const player = stats[member.person_id];
    if (player) {
      total.points += Number(player.points) || 0;
      total.darts += Number(player.darts) || 0;
    }
    return total;
  }, { points: 0, darts: 0 });
}

function compareRows(a, b, criteria, includePlacement) {
  for (const criterion of criteria) {
    let difference = 0;
    if (criterion === 'Platzierung' && includePlacement) difference = a.place - b.place;
    if (criterion === 'Siege') difference = b.wins - a.wins;
    if (criterion === 'Leg-Differenz') difference = b.legDifference - a.legDifference;
    if (criterion === '3-Dart-Average') {
      const aAverage = a.darts ? a.points / a.darts : 0;
      const bAverage = b.darts ? b.points / b.darts : 0;
      difference = bAverage - aAverage;
    }
    if (difference) return difference;
  }
  return 0;
}

function groupStandings(current) {
  const draw = current.tournament.draw;
  const groups = draw?.groups || [];
  const entries = new Map(current.entries.map((entry) => [entry.id, entry]));
  const criteria = current.matches.phases.find((phase) => phase.phase_type === 'group')?.settings?.groupRanking
    || ['Platzierung', 'Siege', 'Leg-Differenz', '3-Dart-Average'];
  const rows = groups.map((group, groupIndex) => {
    const groupRows = group.map((id) => ({
      id, entry: entries.get(id), groupIndex, played: 0, wins: 0,
      setsWon: 0, legsWon: 0, legDifference: 0, points: 0, darts: 0,
      averageComplete: true, place: 0, qualified: false
    }));
    const byId = new Map(groupRows.map((row) => [row.id, row]));
    for (const match of current.matches.matches) {
      if (match.phaseType !== 'group' || match.status !== 'completed') continue;
      const participants = match.participants || [];
      if (participants.length !== 2 || !participants.every((participant) => byId.has(participant.tournamentEntryId))) continue;
      participants.forEach((participant, index) => {
        const row = byId.get(participant.tournamentEntryId);
        const opponent = participants[1 - index];
        const stats = statsFor(row.entry || {}, match);
        row.played += 1;
        if (match.winnerEntryId === row.id) row.wins += 1;
        row.setsWon += Number(participant.setsWon || 0);
        row.legsWon += Number(participant.legsWon);
        row.legDifference += Number(participant.legsWon) - Number(opponent.legsWon);
        row.points += stats.points;
        row.darts += stats.darts;
        if (!match.snapshot || match.snapshot.winnerEntryId !== match.winnerEntryId
          || participants.some((item) => Number(match.snapshot.setsWon?.[item.tournamentEntryId]) !== Number(item.setsWon)
            || Number(match.snapshot.legsWon?.[item.tournamentEntryId]) !== Number(item.legsWon))) {
          row.averageComplete = false;
        }
      });
    }
    groupRows.sort((a, b) => b.setsWon - a.setsWon || b.legsWon - a.legsWon);
    for (let start = 0; start < groupRows.length;) {
      let end = start + 1;
      while (end < groupRows.length && groupRows[end].setsWon === groupRows[start].setsWon
        && groupRows[end].legsWon === groupRows[start].legsWon) end += 1;
      const tied = groupRows.slice(start, end);
      const canCompareAverage = tied.every((row) => row.averageComplete && row.darts > 0);
      const mini = new Map(tied.map((row) => [row.id, { sets: 0, legs: 0 }]));
      const allMet = tied.every((row, index) => tied.slice(index + 1).every((opponent) =>
        current.matches.matches.some((match) => match.phaseType === 'group' && match.status === 'completed'
          && match.participants?.some((participant) => participant.tournamentEntryId === row.id)
          && match.participants?.some((participant) => participant.tournamentEntryId === opponent.id))));
      if (!canCompareAverage && allMet) {
        for (const match of current.matches.matches) {
          if (match.phaseType !== 'group' || match.status !== 'completed'
            || match.participants?.length !== 2
            || !match.participants.every((participant) => mini.has(participant.tournamentEntryId))) continue;
          for (const participant of match.participants) {
            const score = mini.get(participant.tournamentEntryId);
            score.sets += Number(participant.setsWon || 0);
            score.legs += Number(participant.legsWon || 0);
          }
        }
      }
      const compare = (a, b) => canCompareAverage ? b.points / b.darts - a.points / a.darts
        : mini.get(b.id).sets - mini.get(a.id).sets || mini.get(b.id).legs - mini.get(a.id).legs;
      tied.sort(compare);
      tied.forEach((row, index) => {
        row.place = index && compare(row, tied[index - 1]) === 0
          ? tied[index - 1].place : start + index + 1;
        groupRows[start + index] = row;
      });
      start = end;
    }
    return groupRows;
  });

  if (!draw?.configuration.placementPhaseEnabled || !rows.length) return rows;
  const qualifiers = Math.min(draw.configuration.qualifierCount, current.entries.length);
  const direct = Math.min(Math.floor(qualifiers / rows.length), ...rows.map((group) => group.length));
  const candidates = [];
  let used = 0;
  rows.forEach((group) => {
    group.forEach((row, index) => {
      const tiedEnd = group.findIndex((other, otherIndex) => otherIndex > index && other.place !== row.place);
      const end = tiedEnd < 0 ? group.length : tiedEnd;
      if (end <= direct) { row.qualified = true; used += 1; }
      else if (index >= direct || row.place <= direct) candidates.push(row);
    });
  });
  const averageIndex = criteria.indexOf('3-Dart-Average');
  const beforeAverage = averageIndex < 0 ? criteria : criteria.slice(0, averageIndex);
  const compareCandidates = (a, b) => {
    const difference = compareRows(a, b, beforeAverage, true);
    if (difference || averageIndex < 0) return difference;
    const cohort = candidates.filter((row) => compareRows(a, row, beforeAverage, true) === 0);
    return cohort.some((row) => !row.averageComplete || !row.darts) ? 0 : compareRows(a, b, criteria, true);
  };
  candidates.sort(compareCandidates);
  const remaining = qualifiers - used;
  candidates.forEach((row, index) => {
    let end = index + 1;
    while (end < candidates.length && compareCandidates(row, candidates[end]) === 0) end += 1;
    if (end <= remaining) row.qualified = true;
  });
  return rows;
}

function groupsComplete(current) {
  if (!current.tournament.draw?.configuration.groupPhaseEnabled) return true;
  const matches = current.matches.matches.filter((match) => match.phaseType === 'group');
  return matches.length > 0 && matches.every((match) => match.status === 'completed');
}

function eliminationStarted(current) {
  const tieBreakPhases = new Set(current.matches.phases
    .filter((phase) => phase.settings?.qualificationTieBreak)
    .map((phase) => phase.name));
  return current.matches.matches.some((match) =>
    ['knockout', 'lucky_losers'].includes(match.phaseType)
      && !tieBreakPhases.has(match.phaseName)
      && ['in_progress', 'completed'].includes(match.status));
}

function finalMatchStartedWithNoUpcoming(current) {
  const matches = current.matches.matches;
  const tieBreakPhases = new Set(current.matches.phases
    .filter((phase) => phase.settings?.qualificationTieBreak).map((phase) => phase.name));
  const finalStarted = matches.some((match) => match.phaseType === 'knockout'
    && match.label === 'Finale' && !tieBreakPhases.has(match.phaseName)
    && ['in_progress', 'completed'].includes(match.status));
  if (!finalStarted || matches.some((match) => match.status === 'scheduled')) return false;
  const existingNumbers = new Set(matches.map((match) => match.matchNumber));
  return !(current.matches.plannedMatches || []).some((match) => !existingNumbers.has(match.matchNumber))
    && !current.matches.phases.some((phase) => (phase.settings?.progressionPlan?.matches || [])
      .some((match) => !existingNumbers.has(match.number)));
}

function completedEndRoundFinal(current) {
  const tieBreakPhases = new Set(current.matches.phases
    .filter((phase) => phase.settings?.qualificationTieBreak).map((phase) => phase.name));
  return current.matches.matches.find((match) => match.phaseType === 'knockout'
    && match.label === 'Finale' && match.status === 'completed'
    && !tieBreakPhases.has(match.phaseName));
}

function tournamentWinner(current) {
  if (current.tournament.status !== 'finished') return null;
  const final = completedEndRoundFinal(current);
  return current.entries.find((entry) => entry.id === final?.winnerEntryId) || null;
}

function allowedAfterFinal(slide, current) {
  if (!completedEndRoundFinal(current)) return true;
  if (slide.kind === 'lucky') {
    return current.matches.matches.some((match) => match.phaseType === 'lucky_losers'
      && ['in_progress', 'completed'].includes(match.status));
  }
  return ['highscores', 'final', 'winner'].includes(slide.kind);
}

function winnerName(entry, entries) {
  if (entry.team_name) return entry.team_name;
  if (entry.person_nickname?.trim()) return entry.person_nickname.trim();
  const first = entry.person_first_name?.trim();
  if (!first) return [entry.person_first_name, entry.person_last_name].filter(Boolean).join(' ') || 'Teilnehmer';
  const duplicate = entries.some((other) => other.id !== entry.id && !other.team_name
    && !other.person_nickname?.trim()
    && other.person_first_name?.trim().toLocaleLowerCase('de-DE') === first.toLocaleLowerCase('de-DE'));
  return duplicate ? [first, entry.person_last_name].filter(Boolean).join(' ') : first;
}

function winnerStatistics(entry, highscores) {
  const ids = new Set((entry.members || []).map((member) => member.person_id));
  if (entry.person_id) ids.add(entry.person_id);
  const players = (highscores?.players || []).filter((player) => ids.has(player.personId));
  const totals = players.reduce((result, player) => {
    result.points += player.points;
    result.darts += player.darts;
    result.checkouts += player.checkouts;
    result.checkoutAttempts += player.checkoutAttempts;
    if (player.highestScore !== null) result.highestScore = Math.max(result.highestScore ?? 0, player.highestScore);
    return result;
  }, { points: 0, darts: 0, checkouts: 0, checkoutAttempts: 0, highestScore: null });
  return {
    average: totals.darts ? (3 * totals.points / totals.darts).toFixed(2) : '–',
    highestScore: totals.highestScore ?? '–',
    checkout: totals.checkoutAttempts ? `${(100 * totals.checkouts / totals.checkoutAttempts).toFixed(2)} %` : '–',
  };
}

function drawGroupPages(tournament) {
  const groups = tournament.draw?.groups || (tournament.broadcast_draw_preview?.groupPhaseEnabled
    ? Array.from({ length: tournament.broadcast_draw_preview.groupCount }, () => [])
    : []);
  const pages = [];
  chunks(groups.map((group, index) => ({ group, index })), 5).forEach((batch) => {
    const height = Math.max(1, ...batch.map(({ group }) => chunks(group, 4).length));
    for (let rowPage = 0; rowPage < height; rowPage += 1) pages.push({ batch, rowPage });
  });
  return pages;
}

function bracketPageCount(count, perPage = 16) {
  let total = 0;
  do {
    count = Math.ceil(count / perPage);
    total += Math.max(1, count);
  } while (count > 1);
  return total;
}

function slidePages(current) {
  const { tournament, entries, matches } = current;
  const options = tournament.broadcast_options || {};
  const enabled = (key) => options[key] !== false;
  const pages = [];
  const add = (kind, count) => {
    for (let index = 0; index < count; index += 1) pages.push({ kind, index });
  };
  if (tournament.status !== 'running' && tournament.status !== 'finished') {
    const kind = tournament.broadcast_draw_opened ? 'draw' : 'welcome';
    const option = kind === 'draw' ? 'broadcastDraw' : 'broadcastWelcomeMessage';
    if (enabled(option)) add(kind, kind === 'welcome'
      ? chunks(entries, 30).length : Math.max(
        chunks(entries, 10).length,
        drawGroupPages(tournament).length,
        bracketPageCount((tournament.draw?.directBracketEntries || (
          tournament.broadcast_draw_preview?.groupPhaseEnabled === false
            ? Array.from({ length: 2 ** Math.ceil(Math.log2(Math.max(2, entries.length))) }) : []
        )).length, 8)
      ));
    return pages;
  }
  const config = tournament.draw?.configuration || {};
  const running = matches.matches.filter((match) => match.status === 'in_progress');
  if (enabled('broadcastNextMatches') && !finalMatchStartedWithNoUpcoming(current)) add('next', 1);
  if (enabled('broadcastCurrentMatches')) add('current', chunks(running, 10).length);
  if (options.broadcastHighscores === true
    && matches.matches.some((match) => match.status === 'completed')) {
    add('highscores', 1);
  }
  if (config.groupPhaseEnabled && !eliminationStarted(current) && enabled('broadcastCurrentResults')) {
    const groups = groupStandings(current);
    const groupBatches = chunks(groups, 5);
    groupBatches.forEach((batch, batchIndex) => {
      const verticalPages = Math.max(1, ...batch.map((group) => chunks(group, 5).length));
      for (let rowPage = 0; rowPage < verticalPages; rowPage += 1) {
        pages.push({ kind: 'groups', batchIndex, rowPage });
      }
    });
  }
  if (groupsComplete(current)) {
    if (config.groupPhaseEnabled && config.luckyLosers && enabled('broadcastLuckyLosers')) {
      add('lucky', bracketPageCount((tournament.draw?.brackets?.luckyLosers || []).length));
    }
    if (config.placementPhaseEnabled && enabled('broadcastPlacementRound')) {
      const slots = config.groupPhaseEnabled ? tournament.draw?.brackets?.endRound : tournament.draw?.directBracketEntries;
      add('final', bracketPageCount((slots || []).length));
    }
  }
  if (enabled('broadcastWinnerPresentation') && tournamentWinner(current)) add('winner', 1);
  return pages.filter((slide) => allowedAfterFinal(slide, current));
}

function badges(entries) {
  return `<div class="badges">${entries.map((entry) => `<span class="badge">${escapeHtml(entryName(entry))}</span>`).join('')}</div>`;
}

function header(title, current, subtitle = '') {
  return `<header><img src="/logo-wordmark.svg" alt="Dart Tournament"><div><h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(subtitle || current.tournament.name)}</p></div><span class="slide-timer" aria-hidden="true"></span></header>`;
}

function seedName(seed, entries) {
  if (!seed) return 'Freilos';
  if (typeof seed === 'string') return entryName(entries.get(seed));
  if (seed.type === 'group') return `${seed.place}. Gruppe ${groupLabel(seed.groupIndex)}`;
  if (seed.type === 'additional') return `Zusatz-Qualifikant ${seed.index}`;
  if (seed.type === 'placeholder') return `Platz ${seed.index}`;
  return `Lucky ${seed.index}`;
}

function bracket(slots, current, index, perPage = 16, phaseType = null) {
  const entries = new Map(current.entries.map((entry) => [entry.id, entry]));
  const group = current.matches.phases.find((phase) => phase.phase_type === 'group');
  const tieBreakActive = current.matches.phases.some((phase) =>
    phase.status === 'in_progress' && phase.settings?.qualificationTieBreak);
  const resolvedSeeds = phaseType && group?.status === 'completed' && !tieBreakActive
    ? group.settings?.resolvedSeeds : null;
  const tieBreakPhases = new Set(current.matches.phases
    .filter((phase) => phase.settings?.qualificationTieBreak).map((phase) => phase.name));
  let seeds = slots.map((seed) => {
    const key = seed?.type === 'group' ? `group:${seed.groupIndex}:${seed.place}`
      : seed?.type === 'additional' || seed?.type === 'lucky' ? `${seed.type}:${seed.index}` : null;
    const resolvedId = key && resolvedSeeds?.[key];
    const id = typeof seed === 'string' ? seed : entries.has(resolvedId) ? resolvedId : null;
    return { id, label: id ? entryName(entries.get(id)) : seedName(seed, entries), bye: seed === null };
  });
  const pages = [];
  do {
    const parents = [];
    for (const batch of chunks(seeds, perPage)) {
      let round = batch;
      const columns = [];
      while (round.length > 1) {
        const next = [];
        columns.push(`<div class="bracket-round">${chunks(round, 2).map((pair) => {
          const match = current.matches.matches.find((candidate) => candidate.phaseType !== 'group'
            && (!phaseType || candidate.phaseType === phaseType)
            && !tieBreakPhases.has(candidate.phaseName)
            && pair.length === 2 && pair.every((seed) => seed.id
              && candidate.participants.some((participant) => participant.tournamentEntryId === seed.id)));
          const winner = match?.winnerEntryId ? pair.find((seed) => seed.id === match.winnerEntryId) : null;
          const byeWinner = pair.length === 2 && pair.some((seed) => seed.bye)
            ? pair.find((seed) => !seed.bye) : null;
          next.push(winner || byeWinner || { id: null, label: phaseType ? '' : 'Gewinner offen' });
          return `<div class="bracket-match${phaseType && match?.status === 'in_progress' ? ' is-running' : ''}">${pair.map((seed) => {
            const participant = match?.participants.find((item) => item.tournamentEntryId === seed.id);
            const score = participant && (match.status === 'completed' || match.status === 'in_progress')
              ? (match.rules?.setsToWin > 1 ? participant.setsWon : participant.legsWon) : '';
            return `<div><span>${escapeHtml(seed.label)}</span><b>${escapeHtml(score)}</b></div>`;
          }).join('')}</div>`;
        }).join('')}</div>`);
        round = next;
      }
      if (round.length) parents.push(round[0]);
      pages.push(`<div class="bracket">${columns.join('')}</div>`);
    }
    seeds = parents;
  } while (seeds.length > 1);
  return pages[index] || '';
}

function renderSlide(slide, current) {
  if (!slide || !current) return '';
  const { tournament, entries, matches } = current;
  const index = slide.index || 0;
  if (slide.kind === 'winner') {
    const winner = tournamentWinner(current);
    if (!winner) return '';
    const stats = winnerStatistics(winner, current.highscores);
    return `<section class="winner-presentation">
      <span class="winner-trophy" role="img" aria-label="Pokal"></span>
      <h1>${escapeHtml(winnerName(winner, entries))}</h1>
      <div class="winner-stats">
        <div aria-label="Average"><span class="winner-average-icon" aria-hidden="true">Ø</span><strong>${escapeHtml(stats.average)}</strong></div>
        <div aria-label="Höchster Wurf"><span class="winner-stat-icon winner-score-icon" aria-hidden="true"></span><strong>${escapeHtml(stats.highestScore)}</strong></div>
        <div aria-label="Checkout-Quote"><span class="winner-stat-icon winner-checkout-icon" aria-hidden="true"></span><strong>${escapeHtml(stats.checkout)}</strong></div>
      </div>
    </section>`;
  }
  if (slide.kind === 'highscores') {
    const players = current.highscores?.players || [];
    const ranking = (key, positiveOnly = false) => players
      .filter((player) => player[key] != null && Number.isFinite(player[key])
        && (!positiveOnly || player[key] > 0))
      .slice().sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name))
      .slice(0, 10).map((player) => ({ name: player.name, score: player[key] }));
    const categories = [
      { title: 'Average', entries: ranking('average'), format: (score) => score.toFixed(2) },
      { title: 'First-9-Average', entries: ranking('first9Average'), format: (score) => score.toFixed(2) },
      { title: 'Score', entries: (current.highscores?.scores || []).slice(0, 10), format: (score) => score },
      { title: 'Checkout', entries: ranking('checkoutRate'), format: (score) => `${score.toFixed(2)} %` },
      { title: 'Checkout-Score', entries: (current.highscores?.checkoutScores || []).slice(0, 10), format: (score) => score },
      { title: 'Bouncer', entries: ranking('bouncers', true), format: (score) => score },
    ].filter((category) => category.entries.length);
    return `${header('Highscores', current)}<div class="content highscore-content">
      ${categories.length ? `<div class="highscore-grid">${categories.map((category) => {
        let place = 0;
        let previous;
        let previousCount;
        const rows = category.entries.map((entry, index) => {
          const value = category.format(entry.score);
          const tied = index > 0 && value === previous && entry.count === previousCount;
          if (!tied) place = index + 1;
          previous = value;
          previousCount = entry.count;
          const count = entry.count > 1 ? `${entry.count}*` : '';
          return `<li><span class="highscore-rank">${tied ? '' : `${place}.`}</span><span class="highscore-name">${escapeHtml(entry.name)}</span><span class="highscore-count">${escapeHtml(count)}</span><strong class="highscore-value">${escapeHtml(value)}</strong></li>`;
        }).join('');
        return `<section class="card highscore-card"><h2>${category.title}</h2><ol class="highscore-list"></ol>
          <template>${rows}</template></section>`;
      }).join('')}</div>` : '<p class="empty">Noch keine aufgezeichneten Ergebnisse vorhanden.</p>'}</div>`;
  }
  if (slide.kind === 'welcome') {
    return `<section class="welcome"><img src="/logo-wordmark.svg" alt="Dart Tournament">
      <div><p>Willkommen zu</p><h1>${escapeHtml(tournament.name)}</h1></div>
      ${badges(chunks(entries, 30)[index] || [])}</section>`;
  }
  if (slide.kind === 'draw') {
    const draw = tournament.draw;
    let content = '<p class="empty">Die Auslosung wurde noch nicht durchgeführt.</p>';
    if (draw?.groups || tournament.broadcast_draw_preview?.groupPhaseEnabled) {
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const groupPages = drawGroupPages(tournament);
      const groupPage = groupPages[index % groupPages.length];
      content = `<div class="grid draw-groups">${(groupPage?.batch || []).map(({ group, index: groupIndex }) =>
        `<article class="card"><h2>Gruppe ${groupLabel(groupIndex)}</h2>${badges((chunks(group, 4)[groupPage.rowPage] || []).map((id) => byId.get(id)).filter(Boolean))}</article>`
      ).join('')}</div>`;
    } else if (draw?.directBracketEntries) {
      content = bracket(draw.directBracketEntries, current, index % bracketPageCount(draw.directBracketEntries.length, 8), 8);
    } else if (tournament.broadcast_draw_preview) {
      const size = 2 ** Math.ceil(Math.log2(Math.max(2, entries.length)));
      const placeholders = Array.from({ length: size }, (_, slot) => ({ type: 'placeholder', index: slot + 1 }));
      content = bracket(placeholders, current, index % bracketPageCount(placeholders.length, 8), 8);
    }
    return `${header('Auslosung', current)}${badges(chunks(entries, 10)[index] || [])}<div class="content">${content}</div>`;
  }
  if (slide.kind === 'next') {
    const existingNumbers = new Set(matches.matches.map((match) => match.matchNumber));
    const items = [
      ...matches.matches.filter((match) => match.status === 'scheduled'),
      ...(matches.plannedMatches || []).filter((match) =>
        !existingNumbers.has(match.matchNumber) && match.participants.length === 2),
    ].sort((first, second) => first.matchNumber - second.matchNumber);
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    return `${header('Nächste Partien', current)}<div class="content">${items.length ? `<div class="match-list"></div><template class="next-match-rows">${items.map((match) =>
      `<article class="match-row"><span>#${match.matchNumber}<small>${escapeHtml(match.phaseName)}</small></span>
      <strong>${escapeHtml(byId.has(match.participants[0]?.tournamentEntryId) ? entryName(byId.get(match.participants[0].tournamentEntryId)) : 'Offen')}</strong><span>vs.</span>
      <strong>${escapeHtml(byId.has(match.participants[1]?.tournamentEntryId) ? entryName(byId.get(match.participants[1].tournamentEntryId)) : 'Offen')}</strong>
      <span>Board ${match.boardNumber || '–'}</span></article>`
    ).join('')}</template>` : '<p class="empty">Keine Partien vorhanden.</p>'}</div>`;
  }
  if (slide.kind === 'current') {
    const running = matches.matches.filter((match) => match.status === 'in_progress');
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    const batch = chunks(running, 10)[index] || [];
    return `${header('Aktuelle Spiele', current)}<div class="content">${batch.length
      ? `<div class="grid current-games">${batch.map((match) => `<article class="card game">
          <h2 class="game-heading">Board ${match.boardNumber || '–'} · Spiel ${match.matchNumber}</h2>
          ${match.participants.map((participant) => {
            const id = participant.tournamentEntryId;
            const stats = statsFor(byId.get(id) || {}, match);
            const showSets = match.rules?.setsToWin > 1;
            const score = showSets ? participant.setsWon : participant.legsWon;
            const remaining = match.snapshot?.remainingScores?.[id];
            return `<div class="player${showSets ? ' has-sets' : ''}">
              <strong class="player-name">${escapeHtml(entryName(byId.get(id)))}</strong>
              <b class="player-score">${escapeHtml(score ?? '–')}</b>
              ${showSets ? `<b class="player-legs">${escapeHtml(participant.legsWon ?? '–')}</b>` : ''}
              <b class="player-remaining">${escapeHtml(remaining ?? '–')}</b>
              <span class="player-average">Ø ${average(stats.points, stats.darts)}</span>
              <span class="player-score-label">${showSets ? 'Sets' : 'Legs'}</span>
              ${showSets ? '<span class="player-legs-label">Legs</span>' : ''}
              <span class="player-remaining-label">Rest</span>
            </div>`;
          }).join('')}</article>`).join('')}</div>` : '<p class="empty">Aktuell läuft kein Spiel.</p>'}</div>`;
  }
  if (slide.kind === 'groups') {
    const groups = chunks(groupStandings(current), 5)[slide.batchIndex] || [];
    const rowPage = slide.rowPage || 0;
    return `${header('Ergebnisse Gruppenphase', current)}<div class="content group-results"><div class="grid group-tables">
      ${groups.map((group, offset) => `<article class="card"><h2>Gruppe ${groupLabel(slide.batchIndex * 5 + offset)}</h2>
        <table><thead><tr><th aria-label="Platzierung"></th><th aria-label="Name"></th><th>M</th><th>S</th><th>L</th><th>Ø</th></tr></thead>
        <tbody>${(chunks(group, 5)[rowPage] || []).map((row, rowIndex) => `<tr class="${row.qualified ? 'qualified' : ''}">
          <td>${group[rowPage * 5 + rowIndex - 1]?.place === row.place ? '' : row.place}</td><td>${escapeHtml(entryName(row.entry))}</td><td>${row.played}</td><td>${row.setsWon}</td>
          <td>${row.legsWon}</td><td>${row.averageComplete ? average(row.points, row.darts) : '–'}</td></tr>`).join('')}</tbody></table></article>`).join('')}
      </div><div class="group-legend"><span class="group-legend-mark" aria-hidden="true"></span>
      <span>für Endrunde qualifiziert</span></div></div>`;
  }
  const slots = slide.kind === 'lucky' ? tournament.draw?.brackets?.luckyLosers
    : tournament.draw?.configuration.groupPhaseEnabled ? tournament.draw?.brackets?.endRound
      : tournament.draw?.directBracketEntries;
  const phaseType = slide.kind === 'lucky' ? 'lucky_losers' : 'knockout';
  const available = matches.matches.some((match) => match.phaseType === phaseType);
  return `${header(slide.kind === 'lucky' ? 'Ergebnisse Lucky Losers' : 'Ergebnisse Endrunde', current)}
    <div class="content">${bracket(slots || [], current, index, 16, phaseType)}</div>
    ${available ? '' : '<p class="empty">Ergebnisse sind noch nicht verfügbar.</p>'}`;
}

function fitGrid(selector) {
  const grid = page.querySelector(selector);
  if (!grid) return;
  grid.style.fontSize = '';
  const bounds = grid.getBoundingClientRect();
  const bottom = selector === '.group-tables' ? page.querySelector('.group-legend').getBoundingClientRect().top
    : grid.parentElement.getBoundingClientRect().bottom;
  const availableHeight = bottom - bounds.top;
  const cells = selector === '.group-tables' ? Array.from(grid.querySelectorAll('th, td')) : [];
  const fits = () => grid.getBoundingClientRect().height <= availableHeight
    && cells.every((cell) => cell.scrollWidth <= cell.clientWidth);
  if (availableHeight > 0 && !fits()) {
    let min = 0;
    let max = 100;
    for (let i = 0; i < 16; i += 1) {
      const size = (min + max) / 2;
      grid.style.fontSize = `${size}%`;
      if (fits()) min = size;
      else max = size;
    }
    grid.style.fontSize = `${min}%`;
  }
}

function fitNextMatches() {
  const list = page.querySelector('.match-list');
  if (!list) return;
  const rows = page.querySelector('.next-match-rows').content.children;
  const bottom = list.parentElement.getBoundingClientRect().bottom;
  list.replaceChildren();
  for (const row of rows) {
    const item = row.cloneNode(true);
    list.append(item);
    if (item.getBoundingClientRect().bottom > bottom) {
      item.remove();
      break;
    }
  }
}

function fitHighscores() {
  const grid = page.querySelector('.highscore-grid');
  if (!grid) return;
  for (const card of grid.querySelectorAll('.highscore-card')) {
    const list = card.querySelector('.highscore-list');
    const rows = card.querySelector('template').content.children;
    list.replaceChildren();
    const bottom = list.getBoundingClientRect().bottom;
    for (const row of rows) {
      const item = row.cloneNode(true);
      list.append(item);
      if (item.getBoundingClientRect().bottom > bottom) {
        item.remove();
        break;
      }
    }
  }
}

function fitSlides() {
  fitGrid('.current-games');
  fitGrid('.group-tables');
  fitNextMatches();
  fitHighscores();
}

function removeUnavailableSlides() {
  const removeGroups = eliminationStarted(data);
  const removeNext = finalMatchStartedWithNoUpcoming(data);
  const shouldRemove = (slide) => !allowedAfterFinal(slide, data)
    || (removeGroups && slide.kind === 'groups') || (removeNext && slide.kind === 'next');
  if (!sequence.some(shouldRemove)) return;
  const currentRemoved = shouldRemove(sequence[position]);
  position -= sequence.slice(0, position).filter(shouldRemove).length;
  sequence = sequence.filter((slide) => !shouldRemove(slide));
  if (position >= sequence.length) {
    sequence = slidePages(data);
    position = 0;
  }
  if (currentRemoved) nextSlideAt = Date.now() + data.settings.broadcasting.slideDurationSeconds * 1000;
}

function render() {
  const html = renderSlide(sequence[position], data);
  if (renderedHtml !== html) {
    page.innerHTML = html;
    renderedHtml = html;
    fitSlides();
  }
  syncSlideTimer();
}

// Follows the slide deadline, so a data refresh that redraws the header does not restart the line.
function syncSlideTimer() {
  const line = page.querySelector('.slide-timer');
  if (!line || line.dataset.deadline === String(nextSlideAt)) return;
  line.dataset.deadline = String(nextSlideAt);
  const duration = data.settings.broadcasting.slideDurationSeconds * 1000;
  line.getAnimations().forEach((animation) => animation.cancel());
  const animation = line.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration, fill: 'forwards' });
  animation.currentTime = Math.min(duration, Math.max(0, duration - (nextSlideAt - Date.now())));
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const [active, settings] = await Promise.all([request('/api/broadcast/tournament'), request('/api/settings')]);
    if (!active.data) {
      data = null;
      sequence = [];
      phaseKey = '';
      render();
      errorBox.hidden = true;
      return;
    }
    const tournament = active.data;
    const [entries, matches] = await Promise.all([
      request(`/api/tournaments/${encodeURIComponent(tournament.id)}/entries`),
      request(`/api/tournaments/${encodeURIComponent(tournament.id)}/matches?broadcast=1`),
    ]);
    const needsWinnerStats = (tournament.broadcast_options?.broadcastWinnerPresentation !== false
      || sequence.some((slide) => slide.kind === 'winner'))
      && tournamentWinner({ tournament, entries: entries.data, matches: matches.data });
    const highscores = tournament.broadcast_options?.broadcastHighscores === true
      || sequence.some((slide) => slide.kind === 'highscores') || needsWinnerStats
      ? await request(`/api/tournaments/${encodeURIComponent(tournament.id)}/highscores`)
      : { data: null };
    data = { tournament, entries: entries.data, matches: matches.data, highscores: highscores.data, settings: settings.data };
    const nextPhase = `${tournament.id}:${tournament.status}:${tournament.broadcast_draw_opened}`;
    if (phaseKey !== nextPhase) {
      phaseKey = nextPhase;
      sequence = slidePages(data);
      position = 0;
      nextSlideAt = Date.now() + settings.data.broadcasting.slideDurationSeconds * 1000;
    } else {
      removeUnavailableSlides();
    }
    render();
    errorBox.hidden = true;
  } catch (error) {
    showError(error);
  } finally {
    refreshing = false;
  }
}

function advance() {
  if (!data || Date.now() < nextSlideAt) return;
  position += 1;
  if (position >= sequence.length) {
    sequence = slidePages(data);
    position = 0;
  }
  nextSlideAt = Date.now() + data.settings.broadcasting.slideDurationSeconds * 1000;
  render();
}

void heartbeat().catch(showError);
void refresh();
setInterval(() => { void heartbeat().catch(showError); }, 5000);
setInterval(() => { void refresh(); }, 2000);
setInterval(advance, 250);
window.addEventListener('pagehide', () => { void heartbeat(true); });
window.addEventListener('pageshow', () => { void heartbeat().catch(showError); });
window.addEventListener('resize', fitSlides);
window.addEventListener('load', fitSlides, true);
