const boardLabel = document.getElementById('boardLabel');
const tournamentCard = document.getElementById('tournamentCard');
const heading = document.getElementById('heading');
const message = document.getElementById('message');
const retryButton = document.getElementById('retry');
const registration = document.getElementById('registration');
const form = document.getElementById('registrationForm');
const choice = document.getElementById('participantChoice');
const partner = document.getElementById('joinTeam');
const newPersonFields = document.getElementById('newPersonFields');
const firstName = document.getElementById('firstName');
const lastName = document.getElementById('lastName');
const nickname = document.getElementById('nickname');
const gender = document.getElementById('gender');
const registerButton = document.getElementById('registerParticipant');
const registrationStatus = document.getElementById('registrationStatus');
const teamMode = document.getElementById('teamMode');
const teamFields = document.getElementById('teamFields');
const entryCount = document.getElementById('entryCount');
const entriesList = document.getElementById('entriesList');
const gameMode = document.getElementById('gameMode');
const matchListView = document.getElementById('matchListView');
const matchList = document.getElementById('matchList');
const gameView = document.getElementById('gameView');
const gameContent = document.getElementById('gameContent');
const backToMatches = document.getElementById('backToMatches');
const tournamentDate = document.getElementById('tournamentDate');
const tournamentStatus = document.getElementById('tournamentStatus');
const fullscreenToggle = document.getElementById('fullscreenToggle');
const fullscreenStatus = document.getElementById('fullscreenStatus');

let tournamentId = null;
let nextHeartbeat = 0;
let assignmentLost = false;
let retryRequested = false;
let assignedBoard = null;
let optionsLoaded = false;
let registrationGeneration = 0;
let registrationRequest = 0;
let nextOptionsRefresh = 0;
let submitting = false;
let connectionFailed = false;
let nextMatchRefresh = 0;
let nextGameRefresh = 0;
let currentMatchId = null;
let currentMatch = null;
let currentGame = null;
let currentDraft = [];
let suspendedDraft = null;
let selectedMultiplier = 1;
let selectedCurrentDraftDart = null;
let correctionTurn = null;
let selectedCorrectionDart = 0;
let correctionStartScore = null;
let correctionOpened = false;
let pendingVisit = null;
let pendingNeedsRefresh = false;
let gameBusy = false;
let selectedBullWinnerEntryId = null;
let selectedFirstThrowers = {};
let gameError = '';
let gameErrorCode = '';
let autoResumeGame = true;

function makeSessionId() {
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const clientSessionId = makeSessionId();
let claimSessionPending = true;

function storedGameId() {
  try { return window.sessionStorage?.getItem('dart-client-open-match') || null; }
  catch { return null; }
}

function storeGameId(matchId) {
  try {
    if (matchId) window.sessionStorage?.setItem('dart-client-open-match', matchId);
    else window.sessionStorage?.removeItem('dart-client-open-match');
  } catch (error) {
    console.error('Could not persist the open client game:', error);
  }
}

function setAssignedBoard(board) {
  assignedBoard = board;
  boardLabel.hidden = board === null;
  boardLabel.textContent = board === null ? '' : `Dartboard ${board}`;
}

function updateFullscreenToggle() {
  const isFullscreen = Boolean(document.fullscreenElement);
  const label = isFullscreen ? 'Vollbild beenden' : 'Vollbild aktivieren';
  fullscreenToggle.setAttribute('aria-label', label);
  fullscreenToggle.setAttribute('aria-pressed', String(isFullscreen));
  fullscreenToggle.title = label;
  fullscreenToggle.innerHTML = isFullscreen
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3"></path><path d="M21 8h-3a2 2 0 0 1-2-2V3"></path><path d="M3 16h3a2 2 0 0 1 2 2v3"></path><path d="M16 21v-3a2 2 0 0 1 2-2h3"></path></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"></path><path d="M21 8V5a2 2 0 0 0-2-2h-3"></path><path d="M3 16v3a2 2 0 0 0 2 2h3"></path><path d="M16 21h3a2 2 0 0 0 2-2v-3"></path></svg>';
}

const fullscreenSupported = Boolean(
  document.fullscreenEnabled
  && typeof document.documentElement?.requestFullscreen === 'function'
  && typeof document.exitFullscreen === 'function',
);
fullscreenToggle.disabled = !fullscreenSupported;
updateFullscreenToggle();
if (fullscreenSupported) {
  document.addEventListener('fullscreenchange', () => {
    fullscreenStatus.textContent = '';
    updateFullscreenToggle();
  });
  fullscreenToggle.addEventListener('click', async () => {
    fullscreenStatus.textContent = '';
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.error('Could not toggle client fullscreen:', error);
      fullscreenStatus.textContent = 'Vollbildmodus konnte nicht geändert werden.';
    }
  });
} else {
  const message = 'Vollbildmodus wird von diesem Browser nicht unterstützt';
  fullscreenToggle.setAttribute('aria-label', message);
  fullscreenToggle.title = message;
}

function resetRegistration() {
  registrationGeneration += 1;
  registrationRequest += 1;
  form.reset();
  newPersonFields.hidden = true;
  firstName.required = false;
  lastName.required = false;
  registrationStatus.textContent = '';
  optionsLoaded = false;
  entriesList.replaceChildren();
  entryCount.textContent = '(0)';
  nextOptionsRefresh = 0;
  teamFields.hidden = true;
  partner.required = false;
}

function updatePersonFields() {
  const isNew = choice.value === 'new';
  newPersonFields.hidden = !isNew;
  firstName.required = isNew;
  lastName.required = isNew;
  teamFields.hidden = !teamMode.checked;
  partner.required = teamMode.checked;
  if (!teamMode.checked) partner.value = '';
  for (const option of partner.options) {
    option.hidden = Boolean(option.value && option.value === choice.value);
  }
  if (partner.value && partner.value === choice.value) partner.value = '';
}

choice.addEventListener('change', updatePersonFields);
teamMode.addEventListener('change', () => {
  updatePersonFields();
});

function fillOptions(select, people, defaultLabel, extraOption, showRegisteredStatus = true) {
  const previous = select.value;
  select.replaceChildren();
  select.add(new Option(defaultLabel, ''));
  if (extraOption) select.add(new Option('Teilnehmer anlegen', 'new'));
  for (const person of people) {
    const label = `${person.first_name} ${person.last_name}${person.nickname ? ` (${person.nickname})` : ''}${showRegisteredStatus && person.registered ? ' – bereits angemeldet' : ''}`;
    select.add(new Option(label, person.id));
  }
  if (Array.from(select.options).some((option) => option.value === previous)) select.value = previous;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function renderEntries(entries) {
  entryCount.textContent = `(${entries.length})`;
  if (!entries.length) {
    entriesList.textContent = 'Für dieses Turnier sind noch keine Teilnehmer eingetragen.';
    return;
  }
  entriesList.innerHTML = `<div class="participant-tiles">${entries.map((entry) => {
    const members = entry.members;
    const name = entry.team_name || members.map((person) =>
      `${person.first_name} ${person.last_name}${person.nickname ? ` (${person.nickname})` : ''}`).join(' ');
    const avatar = entry.team_name
      ? window.Avatar.teamUrl(members.map((person) => ({
        name: person.nickname || `${person.first_name} ${person.last_name}`, gender: person.gender
      })), { size: 36, layout: 'stack', letters: 1, primaryColor: '#12355b', secondaryColor: '#d4af37' })
      : window.Avatar.playerUrl(members[0]?.nickname || members[0]?.first_name || name,
        { size: 36, gender: members[0]?.gender, letters: 1, color: '#12355b' });
    return `<article class="participant-tile"><img${entry.team_name ? ' class="is-team"' : ''} src="${escapeHtml(avatar)}" alt="" aria-hidden="true"><strong>${escapeHtml(name)}</strong></article>`;
  }).join('')}</div>`;
}

function renderMatches(matches, totalMatches) {
  if (!matches.length) {
    matchList.textContent = 'Diesem Dartboard sind derzeit keine Spiele zugewiesen.';
    return;
  }
  const activeMatch = matches.find((match) => match.status === 'in_progress');
  matchList.innerHTML = `<div class="match-list">${matches.map((match) => {
    const participants = match.participants || [];
    const first = participants.find((participant) => participant.slot === 1);
    const second = participants.find((participant) => participant.slot === 2);
    const showSets = match.rules?.setsToWin > 1;
    const scoreType = showSets ? 'Sets' : 'Legs';
    const score = (participant) => showSets
      ? participant?.setsWon || 0
      : participant?.legsWon || 0;
    const firstName = first?.name || 'Teilnehmer 1';
    const secondName = second?.name || 'Teilnehmer 2';
    const firstScore = score(first);
    const secondScore = score(second);
    const number = String(match.matchNumber).padStart(Math.max(2, String(totalMatches).length), '0');
    const unavailable = activeMatch && match.id !== activeMatch.id;
    return `<button type="button" class="match-card${match.status === 'in_progress' ? ' is-running' : ''}" data-match-id="${escapeHtml(match.id)}" aria-label="Spiel ${number} öffnen: ${escapeHtml(firstName)} ${scoreType} ${firstScore} gegen ${escapeHtml(secondName)} ${scoreType} ${secondScore}"${unavailable ? ' disabled title="Ein anderes Spiel läuft bereits auf diesem Dartboard."' : ''}>
      <span class="match-card-number" aria-hidden="true" style="--match-number-digits: ${number.length}">${number}</span>
      <strong>${escapeHtml(firstName)}</strong>
      <span class="match-card-score">${firstScore}</span>
      <span class="match-card-center">vs.</span>
      <span class="match-card-score">${secondScore}</span>
      <strong>${escapeHtml(secondName)}</strong>
    </button>`;
  }).join('')}</div>`;
}

async function loadAssignedMatches() {
  try {
    const response = await fetch('/api/client/matches', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Die Spiele konnten nicht geladen werden.');
    if (!Array.isArray(result.data?.matches) || !Number.isSafeInteger(result.data.totalMatches)
      || result.data.totalMatches < 0
      || result.data.matches.some((match) => !Number.isSafeInteger(match.matchNumber)
        || match.matchNumber < 1 || match.matchNumber > result.data.totalMatches)) {
      throw new Error('Die Spielliste hat ein ungültiges Format.');
    }
    renderMatches(result.data.matches, result.data.totalMatches);
    if (currentMatchId && currentDraft.length === 0 && !gameBusy && Date.now() >= nextGameRefresh) {
      await refreshCurrentGame();
    } else if (!currentMatchId && autoResumeGame) {
      const resumeId = storedGameId();
      const resumeMatch = result.data.matches.find((match) => match.status === 'in_progress')
        || result.data.matches.find((match) => match.id === resumeId);
      if (resumeMatch) await openGame(resumeMatch.id);
    }
  } catch (error) {
    matchList.textContent = error.message || 'Die Spiele konnten nicht geladen werden.';
    console.error('Could not load client matches:', error);
  } finally {
    nextMatchRefresh = Date.now() + 2000;
  }
}

matchList.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-match-id]');
  if (button && !button.disabled) void openGame(button.dataset.matchId);
});

backToMatches.addEventListener('click', () => {
  if (suspendedDraft) return;
  closeGameView();
  matchList.textContent = 'Spiele werden geladen …';
  void loadAssignedMatches();
});

function requestHeaders() {
  return { 'Content-Type': 'application/json', 'X-Client-Session': clientSessionId };
}

async function requestGame(url, method = 'GET', body) {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: requestHeaders(),
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.detail || 'Das Spiel konnte nicht geladen werden.');
    error.code = result.code;
    throw error;
  }
  return result.data;
}

function setGameError(error) {
  gameError = error.message || 'Die Spielaktion ist fehlgeschlagen.';
  gameErrorCode = error.code || '';
  if (error.code === 'CLIENT_SESSION_REPLACED') {
    assignmentLost = true;
    retryButton.hidden = false;
    message.textContent = gameError;
  }
}

function partyName(party) {
  return party.name || party.members.map((member) => member.nickname
    ? `${member.name} (${member.nickname})` : member.name).join(' & ');
}

function currentPlayerName(member, parties) {
  const nickname = member.nickname?.trim();
  if (nickname) return nickname;
  const normalize = (value) => value.normalize('NFC').toLocaleLowerCase('de-DE');
  const firstName = normalize(member.firstName);
  const initial = Array.from(member.lastName.normalize('NFC'))[0];
  const sameFirstName = parties.flatMap((party) => party.members).filter((other) =>
    other.id !== member.id && !other.nickname?.trim() && normalize(other.firstName) === firstName);
  if (!sameFirstName.length) return member.firstName;
  if (sameFirstName.some((other) => normalize(Array.from(other.lastName.normalize('NFC'))[0]) === normalize(initial))) {
    return member.name;
  }
  return `${member.firstName} ${initial}.`;
}

function renderGameInfo(rules) {
  const matchFormat = `First to ${rules.legsToWin} Legs${rules.setsToWin > 1 ? ` · First to ${rules.setsToWin} Sets` : ''}`;
  const gameRules = `${ruleLabel(rules.startRule)} · ${ruleLabel(rules.checkoutRule)}`;
  return `<section class="game-panel game-info">
    <h1 class="game-start-score">${rules.startingScore}</h1>
    <div class="game-rule-details"><p>${escapeHtml(matchFormat)}</p><p>${escapeHtml(gameRules)}</p></div>
  </section>`;
}

function ruleLabel(rule) {
  return ({
    single_in: 'Single-In',
    double_in: 'Double-In',
    master_in: 'Master-In',
    single_out: 'Single-Out',
    double_out: 'Double-Out',
    master_out: 'Master-Out',
    no_bullout: 'Kein Bull-Off',
    classic: 'Klassisches Bull-Off',
    pdc: 'PDC-Bull-Off'
  })[rule] || rule;
}

function displayDart(dart) {
  if (dart.kind === 'bouncer') return 'Bouncer';
  if (dart.kind === 'bull') return dart.multiplier === 2 ? 'DBULL' : 'SBULL';
  if (dart.value === 0) return 'S0';
  return `${dart.multiplier === 1 ? 'S' : dart.multiplier === 2 ? 'D' : 'T'}${dart.value}`;
}

function dartPoints(dart) {
  if (dart.kind === 'bouncer') return 0;
  if (dart.kind === 'bull') return dart.multiplier === 2 ? 50 : 25;
  return dart.value * dart.multiplier;
}

function opensIn(dart, rule) {
  if (rule === 'single_in') return dart.kind !== 'bouncer';
  if (dart.kind === 'bull') return rule === 'master_in' || dart.multiplier === 2;
  if (dart.kind !== 'number') return false;
  return dart.multiplier === 2 || (rule === 'master_in' && dart.multiplier === 3);
}

function legalOut(dart, rule) {
  if (dart.kind === 'bouncer') return false;
  if (rule === 'single_out') return true;
  if (dart.kind === 'bull') return rule === 'master_out' || dart.multiplier === 2;
  return dart.multiplier === 2 || (rule === 'master_out' && dart.multiplier === 3);
}

function inspectDarts(darts, startScore, startOpened) {
  let score = startScore;
  let opened = startOpened;
  for (let index = 0; index < darts.length; index += 1) {
    const dart = darts[index];
    if (!opened && opensIn(dart, currentMatch.rules.startRule)) opened = true;
    if (!opened) continue;
    const next = score - dartPoints(dart);
    if (next === 0) {
      const checkout = legalOut(dart, currentMatch.rules.checkoutRule);
      return {
        status: checkout ? 'checkout' : 'bust',
        processed: index + 1,
        remainingScore: checkout ? 0 : startScore,
        opened,
      };
    }
    if (next < 0 || (next === 1 && score !== 1 && currentMatch.rules.checkoutRule !== 'single_out')) {
      return { status: 'bust', processed: index + 1, remainingScore: startScore, opened };
    }
    score = next;
  }
  return { status: darts.length === 3 ? 'complete' : null, processed: darts.length, remainingScore: score, opened };
}

function suspendedDraftProblem() {
  if (!suspendedDraft) return '';
  const snapshot = currentGame.snapshot;
  if (currentGame.status !== 'playing') return 'Das Spiel läuft nicht mehr.';
  if (snapshot.currentEntryId !== suspendedDraft.entryId
    || snapshot.currentPlayerId !== suspendedDraft.playerId
    || snapshot.currentSet !== suspendedDraft.setNumber
    || snapshot.currentLeg !== suspendedDraft.legNumber
    || currentGame.visits.length !== suspendedDraft.visitCount) {
    return 'Spieler, Leg oder Wurfreihenfolge haben sich geändert.';
  }
  const score = snapshot.remainingScores[suspendedDraft.entryId];
  const opened = snapshot.openedEntries?.[suspendedDraft.entryId];
  if (!Number.isFinite(score) || typeof opened !== 'boolean') {
    return 'Der aktuelle Spielstand kann nicht geprüft werden.';
  }
  const outcome = inspectDarts(suspendedDraft.darts, score, opened).status;
  if (outcome === 'bust' || outcome === 'checkout' || outcome === 'complete') {
    return 'Die Aufnahme wäre mit dem neuen Spielstand bereits beendet.';
  }
  return '';
}

function restoreSuspendedDraft() {
  if (!suspendedDraft || suspendedDraftProblem()) return;
  currentDraft = suspendedDraft.darts;
  selectedCurrentDraftDart = suspendedDraft.selectedDart;
  selectedMultiplier = suspendedDraft.multiplier;
  suspendedDraft = null;
}

function openVisitCorrection(visit) {
  if (!visit || gameBusy || pendingVisit || correctionTurn !== null) return;
  if (currentDraft.length && !suspendedDraft) {
    const snapshot = currentGame.snapshot;
    suspendedDraft = {
      darts: currentDraft.map((dart) => ({ ...dart })),
      entryId: snapshot.currentEntryId,
      playerId: snapshot.currentPlayerId,
      setNumber: snapshot.currentSet,
      legNumber: snapshot.currentLeg,
      visitCount: currentGame.visits.length,
      selectedDart: selectedCurrentDraftDart,
      multiplier: selectedMultiplier,
    };
  }
  correctionTurn = visit.turnNumber;
  currentDraft = visit.darts.map((dart) => ({ ...dart }));
  selectedCurrentDraftDart = null;
  selectedMultiplier = 1;
  correctionStartScore = visit.startScore;
  correctionOpened = visit.openedAtStart;
  selectedCorrectionDart = 0;
  gameError = '';
  renderGame();
}

function beginDart(dart) {
  const configuredNoBullOff = currentGame?.status === 'ready'
    && currentMatch?.rules.bullOutRule === 'no_bullout'
    && currentGame.setup?.teamFirstThrowers;
  if (!currentGame || gameBusy || pendingVisit || (suspendedDraft && correctionTurn === null)
    || (currentGame.status !== 'playing' && !configuredNoBullOff
      && !(correctionTurn !== null && currentGame.status === 'awaiting_confirmation'))) return;
  if (correctionTurn !== null) {
    if (selectedCorrectionDart < currentDraft.length) currentDraft[selectedCorrectionDart] = dart;
    else if (currentDraft.length < 3) currentDraft.push(dart);
    selectedMultiplier = 1;
    const inspected = inspectDarts(currentDraft, correctionStartScore, correctionOpened);
    if (inspected.status === 'bust' || inspected.status === 'checkout') {
      currentDraft = currentDraft.slice(0, inspected.processed);
    }
    selectedCorrectionDart = Math.min(
      selectedCorrectionDart + 1,
      currentDraft.length < 3 ? currentDraft.length : currentDraft.length - 1,
    );
    renderGame();
    return;
  }
  if (selectedCurrentDraftDart !== null && selectedCurrentDraftDart < currentDraft.length) {
    currentDraft[selectedCurrentDraftDart] = dart;
    selectedCurrentDraftDart = null;
  } else {
    selectedCurrentDraftDart = null;
    currentDraft.push(dart);
  }
  selectedMultiplier = 1;
  const entryId = currentGame.snapshot.currentEntryId;
  const outcome = inspectDarts(
    currentDraft,
    currentGame.snapshot.remainingScores[entryId],
    currentGame.snapshot.openedEntries[entryId],
  ).status;
  renderGame();
  if (outcome) void submitVisit(currentDraft.slice());
}

function renderGameSetup() {
  const match = currentMatch;
  const rules = match.rules;
  const parties = match.parties;
  if (!selectedBullWinnerEntryId) selectedBullWinnerEntryId = parties[0].id;
  for (const party of parties) {
    if (!selectedFirstThrowers[party.id]) selectedFirstThrowers[party.id] = party.members[0]?.id;
  }
  const teamSelect = (party) => party.members.length > 1
    ? `<label class="game-setup-party">Anfangswerfer: ${escapeHtml(partyName(party))}
        <select data-first-thrower="${escapeHtml(party.id)}">${party.members.map((member) =>
          `<option value="${escapeHtml(member.id)}"${selectedFirstThrowers[party.id] === member.id ? ' selected' : ''}>${escapeHtml(member.nickname || member.name)}</option>`
        ).join('')}</select>
      </label>`
    : '';
  const bullOffHint = rules.bullOutRule === 'classic'
    ? 'Wurf auf das Bullseye. Wer näher dran ist, fängt an.'
    : rules.bullOutRule === 'pdc'
      ? 'Wurf auf das Bullseye. Es muss das Bullseye oder Single Bull getroffen werden. Das höhere Feld fängt an.'
      : '';
  const bullChoice = rules.bullOutRule === 'no_bullout' ? '' : `
    <div class="game-panel">
      <h3>Bull-Off: Wer hat gewonnen?</h3>
      <div class="game-bull-options">${parties.map((party) =>
        `<button type="button" class="button ${selectedBullWinnerEntryId === party.id ? 'button-primary' : 'button-secondary'}" data-action="bull-winner" data-entry-id="${escapeHtml(party.id)}">${escapeHtml(partyName(party))}</button>`
      ).join('')}</div>
    </div>`;
  gameContent.innerHTML = `
    ${renderGameInfo(rules)}
    <section class="game-panel game-setup-parties">
      <h2>Wer wirft zuerst?</h2>
      ${bullOffHint ? `<p class="game-setup-hint">${escapeHtml(bullOffHint)}</p>` : ''}
      <div class="game-setup-entries">${parties.map((party) =>
        `<div class="game-setup-entry"><strong>${escapeHtml(partyName(party))}</strong>${teamSelect(party)}</div>`
      ).join('')}</div>
    </section>
    ${bullChoice}
    <div class="game-actions game-start-actions"><button type="button" class="button button-primary" data-action="start-game"${gameBusy ? ' disabled' : ''}>Spiel starten</button></div>
    ${gameError ? `<p class="game-notice" role="alert">${escapeHtml(gameError)}</p>` : ''}`;
}

function renderGame() {
  if (!currentGame || !currentMatch) return;
  backToMatches.disabled = Boolean(suspendedDraft);
  const configuredNoBullOff = currentGame.status === 'ready'
    && currentMatch.rules.bullOutRule === 'no_bullout'
    && currentGame.setup?.teamFirstThrowers;
  if (currentGame.status === 'ready' && !configuredNoBullOff) {
    renderGameSetup();
    return;
  }
  const snapshot = currentGame.snapshot;
  const parties = currentMatch.parties;
  const currentEntryId = snapshot.currentEntryId;
  const currentParty = parties.find((party) => party.id === currentEntryId);
  const currentMember = currentParty?.members.find((member) => member.id === snapshot.currentPlayerId);
  const winnerParty = parties.find((party) => party.id === currentGame.winnerEntryId);
  const statisticsByEntry = new Map((currentGame.statistics || [])
    .map((stats) => [stats.tournamentEntryId, stats]));
  const lastVisitsByEntry = new Map((currentGame.lastVisits || [])
    .map((visit) => [visit.tournamentEntryId, visit]));
  const scoreboard = parties.map((party) => {
    const partyAverage = statisticsByEntry.get(party.id)?.average;
    const averageText = partyAverage === null || partyAverage === undefined
      ? '–' : Number(partyAverage).toFixed(2);
    const lastVisit = lastVisitsByEntry.get(party.id);
    const remainingScore = Number(snapshot.remainingScores[party.id]);
    const hasActiveDraft = (currentGame.status === 'playing' || configuredNoBullOff)
      && correctionTurn === null
      && !suspendedDraft
      && (!pendingVisit || (gameBusy && pendingVisit.showPreview))
      && party.id === currentEntryId;
    const availableDarts = hasActiveDraft ? Math.max(0, 3 - currentDraft.length) : 3;
    const draftOutcome = hasActiveDraft && currentDraft.length
      ? inspectDarts(currentDraft, remainingScore, snapshot.openedEntries?.[party.id])
      : null;
    const checkoutScore = draftOutcome ? draftOutcome.remainingScore : remainingScore;
    const opened = draftOutcome ? draftOutcome.opened : snapshot.openedEntries?.[party.id];
    const checkoutRoute = opened
      && !['awaiting_confirmation', 'completed'].includes(currentGame.status)
      && !['bust', 'checkout'].includes(draftOutcome?.status)
      ? (currentGame.checkoutRoutes || [])
        .filter((route) => Number(route.score) === checkoutScore
          && Number(route.dartsRequired) <= availableDarts)
        .sort((first, second) => Number(first.dartsRequired) - Number(second.dartsRequired))[0]
      : null;
    const lastVisitDisplay = lastVisit ? `
      <span class="game-score-last-visit">
        ${lastVisit.darts.map((dart) => `<span class="game-dart${lastVisit.wasBust ? ' is-bust' : ''}">${escapeHtml(displayDart(dart))}</span>`).join('')}
        ${lastVisit.wasBust ? '<span class="visually-hidden">Überworfen</span>' : ''}
      </span>` : '';
    const checkoutRouteBadges = `<span class="game-checkout-route"${checkoutRoute
      ? ` aria-label="Checkout-Weg: ${escapeHtml(checkoutRoute.route.join(', '))}"`
      : ' aria-hidden="true"'}>${checkoutRoute
        ? checkoutRoute.route.map((dart) => `<span>${escapeHtml(dart)}</span>`).join('')
        : ''}</span>`;
    const scoreTag = lastVisit ? 'button' : 'div';
    const correctionAttributes = lastVisit
      ? ` type="button" data-action="correct-visit" data-turn="${lastVisit.turnNumber}"${gameBusy || pendingVisit || correctionTurn !== null ? ' disabled' : ''}`
      : '';
    return `<${scoreTag} class="game-score${party.id === currentEntryId ? ' is-current' : ''}"${correctionAttributes}>
      <strong class="game-score-name">${escapeHtml(partyName(party))}</strong>
      <strong class="game-score-record">${snapshot.setsWon[party.id]} Sets - ${snapshot.legsWon[party.id]} Legs</strong>
      <span class="game-score-average">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m4.93 4.93 14.14 14.14"></path></svg>
        <span>${averageText}</span>
      </span>
      <strong class="game-score-remaining">${checkoutScore}</strong>
      ${lastVisitDisplay}
      ${checkoutRouteBadges}
      ${lastVisit ? '<span class="visually-hidden">Letzte Aufnahme korrigieren</span>' : ''}
    </${scoreTag}>`;
  }).join('');
  const currentTurn = currentParty && currentMember
    ? currentPlayerName(currentMember, parties)
    : '';
  const winnerName = winnerParty && (winnerParty.members.length === 1
    ? currentPlayerName(winnerParty.members[0], parties)
    : partyName(winnerParty));
  const currentTurnCard = currentTurn ? `
    <div class="game-current-turn"><strong>${escapeHtml(currentTurn)}</strong> ist an der Reihe</div>` : '';
  const correctionOutcome = correctionTurn === null ? null
    : inspectDarts(currentDraft, correctionStartScore, correctionOpened).status;
  const draftBlocked = Boolean(suspendedDraft && correctionTurn === null);
  const inputDisabled = gameBusy || pendingVisit || draftBlocked;
  const canSaveCorrection = correctionTurn !== null
    && (currentDraft.length === 3 || correctionOutcome === 'bust' || correctionOutcome === 'checkout');
  const draft = currentDraft.map((dart, index) => {
    const selected = correctionTurn !== null
      ? index === selectedCorrectionDart
      : index === selectedCurrentDraftDart;
    const action = correctionTurn !== null ? 'select-dart' : 'select-current-dart';
    return `<button type="button" class="game-dart${selected ? ' is-selected' : ''}" data-action="${action}" data-index="${index}" aria-pressed="${selected}"${gameBusy || pendingVisit ? ' disabled' : ''}>${escapeHtml(displayDart(dart))}</button>`;
  }).join('') + (correctionTurn !== null && currentDraft.length < 3
    ? `<button type="button" class="game-dart${selectedCorrectionDart === currentDraft.length ? ' is-selected' : ''}" data-action="add-dart"${gameBusy || pendingVisit ? ' disabled' : ''}>+ Dart</button>`
    : '');
  const draftArea = correctionTurn !== null ? `
      <div class="game-correction-row">
        <div class="game-darts">${draft}</div>
        <div class="game-correction-actions">
          <button type="button" class="game-correction-button game-correction-cancel" data-action="cancel-correction"
            aria-label="Abbrechen" title="Abbrechen"${gameBusy || pendingVisit ? ' disabled' : ''}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m15 9-6 6"></path><path d="m9 9 6 6"></path></svg>
          </button>
          <button type="button" class="game-correction-button game-correction-save" data-action="save-correction"
            aria-label="Korrektur bestätigen" title="Korrektur bestätigen"${gameBusy || pendingVisit || !canSaveCorrection ? ' disabled' : ''}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>
          </button>
        </div>
      </div>` : `<div class="game-darts">${draft}</div>`;
  const input = !draftBlocked && (currentGame.status === 'playing' || configuredNoBullOff || correctionTurn !== null) ? `
    <section class="game-panel">
      <h2>${correctionTurn === null ? 'Aufnahme' : 'Aufnahme korrigieren'}</h2>
      ${draftArea}
      <div class="game-keypad">${Array.from({ length: 20 }, (_, index) => index + 1).map((value) =>
        `<button type="button" class="game-key" data-action="number" data-value="${value}"${inputDisabled ? ' disabled' : ''}>${value}</button>`
      ).join('')}
        <button type="button" class="game-key" data-action="bull"${selectedMultiplier === 3 || inputDisabled ? ' disabled' : ''}>BULL</button>
      </div>
      <div class="game-controls">
        <button type="button" class="game-key${selectedMultiplier === 2 ? ' is-selected' : ''}" data-action="multiplier" data-value="2"${inputDisabled ? ' disabled' : ''}>Double</button>
        <button type="button" class="game-key${selectedMultiplier === 3 ? ' is-selected' : ''}" data-action="multiplier" data-value="3"${inputDisabled ? ' disabled' : ''}>Triple</button>
        <button type="button" class="game-key" data-action="number" data-value="0"${selectedMultiplier !== 1 || inputDisabled ? ' disabled' : ''}>0</button>
        <button type="button" class="game-key" data-action="bouncer"${inputDisabled ? ' disabled' : ''}>Bouncer</button>
      </div>
    </section>` : '';
  const result = currentGame.status === 'awaiting_confirmation' && correctionTurn === null ? `
    <section class="game-panel">
      <h2>Spiel beendet</h2>
      <p class="game-result">${escapeHtml(winnerName)} hat gewonnen.</p>
      <div class="game-actions game-result-actions"><button type="button" class="button button-secondary" data-action="continue-correction"${gameBusy || pendingVisit ? ' disabled' : ''}>Korrektur</button><button type="button" class="button button-primary" data-action="complete-game"${gameBusy || pendingVisit || suspendedDraft ? ' disabled' : ''}>Abschließen</button></div>
    </section>` : '';
  const bullCorrection = currentGame.status === 'playing' && !currentGame.visits.length
    && currentMatch.rules.bullOutRule !== 'no_bullout' ? `
      <section class="game-panel"><h3>Bull-Off-Ergebnis</h3><div class="game-bull-options">${parties.map((party) =>
        `<button type="button" class="button ${currentGame.setup.bullOffWinnerEntryId === party.id ? 'button-primary' : 'button-secondary'}" data-action="correct-bull" data-entry-id="${escapeHtml(party.id)}">${escapeHtml(partyName(party))}</button>`
      ).join('')}</div></section>` : '';
  const pending = pendingVisit ? `
    <section class="game-panel game-pending">
      <p class="game-notice" role="alert">${escapeHtml(gameError || 'Aufnahme noch nicht bestätigt.')}</p>
      <div class="game-darts">${pendingVisit.darts.map((dart) => `<span class="game-dart">${escapeHtml(displayDart(dart))}</span>`).join('')}</div>
      ${gameErrorCode === 'GAME_REVISION_CONFLICT' || pendingNeedsRefresh
        ? '<button type="button" class="button button-primary" data-action="refresh-game">Spielstand aktualisieren</button>'
        : `<button type="button" class="button button-primary" data-action="retry-visit"${gameBusy ? ' disabled' : ''}>Erneut übertragen</button>`}
      ${pendingNeedsRefresh ? '<p class="game-notice">Aktualisiere zuerst den Spielstand, damit die zwischengespeicherte Aufnahme geprüft werden kann.</p>' : ''}
      <button type="button" class="button button-secondary" data-action="discard-pending"${gameBusy || pendingNeedsRefresh ? ' disabled' : ''}>Aufnahme verwerfen</button>
    </section>` : '';
  const suspendedParty = suspendedDraft && parties.find((party) => party.id === suspendedDraft.entryId);
  const suspendedPlayer = suspendedParty?.members.find((member) => member.id === suspendedDraft.playerId);
  const suspended = draftBlocked ? `
    <section class="game-panel game-suspended-draft">
      <h2>Zwischengespeicherte Aufnahme</h2>
      <p class="game-notice" role="alert">${escapeHtml(suspendedDraftProblem())} Die Aufnahme wurde nicht übernommen. Korrigiere den Spielstand erneut oder verwirf die Aufnahme.</p>
      ${suspendedPlayer ? `<p>Aufnahme von ${escapeHtml(currentPlayerName(suspendedPlayer, parties))}</p>` : ''}
      <div class="game-darts">${suspendedDraft.darts.map((dart) => `<span class="game-dart">${escapeHtml(displayDart(dart))}</span>`).join('')}</div>
      <button type="button" class="button button-secondary" data-action="discard-suspended-draft">Aufnahme verwerfen</button>
    </section>` : '';
  gameContent.innerHTML = `
    ${renderGameInfo(currentMatch.rules)}
    <section class="game-scoreboard">${scoreboard}</section>
    ${currentTurnCard}
    ${suspended}
    ${input}
    ${result}
    ${pending}
    ${bullCorrection}
    ${gameError && !pendingVisit ? `<p class="game-notice" role="alert">${escapeHtml(gameError)}</p>` : ''}`;
}

async function openGame(matchId) {
  currentMatchId = matchId;
  storeGameId(matchId);
  autoResumeGame = false;
  currentDraft = [];
  suspendedDraft = null;
  backToMatches.disabled = false;
  selectedCurrentDraftDart = null;
  pendingVisit = null;
  pendingNeedsRefresh = false;
  correctionTurn = null;
  correctionStartScore = null;
  correctionOpened = false;
  gameError = '';
  gameErrorCode = '';
  tournamentCard.hidden = true;
  matchListView.hidden = true;
  gameView.hidden = false;
  gameContent.textContent = 'Spiel wird geladen …';
  try {
    const payload = await requestGame(`/api/client/matches/${encodeURIComponent(matchId)}/game`);
    currentMatch = payload.match;
    currentGame = payload.game;
    selectedFirstThrowers = { ...(currentGame.setup?.teamFirstThrowers || {}) };
    selectedBullWinnerEntryId = currentGame.setup?.bullOffWinnerEntryId || currentMatch.parties[0].id;
    renderGame();
  } catch (error) {
    setGameError(error);
    gameContent.textContent = gameError;
    console.error('Could not open client game:', error);
  }
}

function closeGameView() {
  currentMatchId = null;
  currentMatch = null;
  currentGame = null;
  currentDraft = [];
  suspendedDraft = null;
  backToMatches.disabled = false;
  selectedCurrentDraftDart = null;
  pendingVisit = null;
  pendingNeedsRefresh = false;
  correctionTurn = null;
  correctionStartScore = null;
  correctionOpened = false;
  autoResumeGame = false;
  storeGameId(null);
  tournamentCard.hidden = false;
  gameView.hidden = true;
  matchListView.hidden = false;
}

async function refreshCurrentGame(force = false) {
  if (!currentMatchId || gameBusy || (!force && (currentDraft.length || suspendedDraft || correctionTurn !== null || pendingVisit))) return;
  try {
    const payload = await requestGame(`/api/client/matches/${encodeURIComponent(currentMatchId)}/game`);
    if (payload.game.revision !== currentGame?.revision || payload.game.status !== currentGame?.status) {
      currentMatch = payload.match;
      currentGame = payload.game;
    }
    pendingNeedsRefresh = false;
    gameErrorCode = '';
    gameError = pendingVisit
      ? 'Spielstand aktualisiert. Prüfe die Aufnahme, bevor du sie erneut überträgst.'
      : '';
    renderGame();
  } catch (error) {
    setGameError(error);
    if (error.code === 'MATCH_NOT_FOUND' || error.code === 'MATCH_NOT_ACTIVE') closeGameView();
    else renderGame();
  } finally {
    nextGameRefresh = Date.now() + 2000;
  }
}

async function submitVisit(darts, turnNumber = null) {
  if (gameBusy || !currentGame) return;
  // A retry may follow a refresh that changed the player or game state.
  pendingVisit = { darts: darts.slice(), turnNumber, showPreview: !pendingVisit && turnNumber === null };
  gameBusy = true;
  gameError = '';
  renderGame();
  const url = turnNumber === null
    ? `/api/client/matches/${encodeURIComponent(currentMatchId)}/visits`
    : `/api/client/matches/${encodeURIComponent(currentMatchId)}/visits/${turnNumber}`;
  try {
    const payload = await requestGame(url, turnNumber === null ? 'POST' : 'PUT', {
      expectedRevision: currentGame.revision,
      darts
    });
    currentMatch = payload.match;
    currentGame = payload.game;
    currentDraft = [];
    selectedCurrentDraftDart = null;
    pendingVisit = null;
    pendingNeedsRefresh = false;
    correctionTurn = null;
    correctionStartScore = null;
    correctionOpened = false;
    selectedCorrectionDart = 0;
    if (turnNumber !== null) restoreSuspendedDraft();
    gameError = '';
    gameErrorCode = '';
  } catch (error) {
    setGameError(error);
    if (suspendedDraft && error.code === 'GAME_REVISION_CONFLICT') pendingNeedsRefresh = true;
    console.error('Could not save client visit:', error);
  } finally {
    gameBusy = false;
    nextGameRefresh = Date.now() + 2000;
    renderGame();
  }
}

async function startGame() {
  if (gameBusy || !currentGame) return;
  gameBusy = true;
  gameError = '';
  renderGame();
  try {
    const payload = await requestGame(`/api/client/matches/${encodeURIComponent(currentMatchId)}/start`, 'PUT', {
      expectedRevision: currentGame.revision,
      teamFirstThrowers: selectedFirstThrowers,
      bullOffWinnerEntryId: currentMatch.rules.bullOutRule === 'no_bullout' ? null : selectedBullWinnerEntryId
    });
    currentMatch = payload.match;
    currentGame = payload.game;
    gameErrorCode = '';
  } catch (error) {
    setGameError(error);
  } finally {
    gameBusy = false;
    renderGame();
  }
}

async function completeGame() {
  if (gameBusy || !currentGame || suspendedDraft) return;
  gameBusy = true;
  gameError = '';
  renderGame();
  try {
    await requestGame(`/api/client/matches/${encodeURIComponent(currentMatchId)}/complete`, 'POST', {
      expectedRevision: currentGame.revision
    });
    closeGameView();
    await loadAssignedMatches();
  } catch (error) {
    setGameError(error);
    renderGame();
  } finally {
    gameBusy = false;
  }
}

gameContent.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-action]');
  if (!button) return;
  const { action, value, entryId, turn, index } = button.dataset;
  if (gameBusy) return;
  if (action === 'start-game') void startGame();
  else if (action === 'bull-winner') {
    selectedBullWinnerEntryId = entryId;
    renderGame();
  } else if (action === 'multiplier') {
    if (pendingVisit || (suspendedDraft && correctionTurn === null)) return;
    const nextMultiplier = Number(value);
    selectedMultiplier = selectedMultiplier === nextMultiplier ? 1 : nextMultiplier;
    renderGame();
  } else if (action === 'number') {
    beginDart({ kind: 'number', value: Number(value), multiplier: selectedMultiplier });
  } else if (action === 'bull') {
    beginDart({ kind: 'bull', multiplier: selectedMultiplier === 2 ? 2 : 1 });
  } else if (action === 'bouncer') {
    beginDart({ kind: 'bouncer' });
  } else if (action === 'select-current-dart') {
    selectedCurrentDraftDart = selectedCurrentDraftDart === Number(index) ? null : Number(index);
    renderGame();
  } else if (action === 'select-dart') {
    selectedCorrectionDart = Number(index);
    renderGame();
  } else if (action === 'add-dart') {
    selectedCorrectionDart = currentDraft.length;
    renderGame();
  } else if (action === 'correct-visit') {
    const visit = currentGame.visits.find((candidate) => candidate.turnNumber === Number(turn));
    openVisitCorrection(visit);
  } else if (action === 'save-correction') {
    void submitVisit(currentDraft.slice(), correctionTurn);
  } else if (action === 'cancel-correction') {
    if (pendingVisit) return;
    correctionTurn = null;
    currentDraft = [];
    selectedCurrentDraftDart = null;
    correctionStartScore = null;
    correctionOpened = false;
    restoreSuspendedDraft();
    gameError = '';
    renderGame();
  } else if (action === 'retry-visit' && pendingVisit && !pendingNeedsRefresh) {
    void submitVisit(pendingVisit.darts, pendingVisit.turnNumber);
  } else if (action === 'refresh-game') {
    void refreshCurrentGame(true);
  } else if (action === 'discard-pending') {
    if (pendingNeedsRefresh) return;
    pendingVisit = null;
    currentDraft = [];
    selectedCurrentDraftDart = null;
    correctionTurn = null;
    correctionStartScore = null;
    correctionOpened = false;
    restoreSuspendedDraft();
    gameError = '';
    gameErrorCode = '';
    renderGame();
  } else if (action === 'continue-correction') {
    const lastVisit = currentGame.visits[currentGame.visits.length - 1];
    openVisitCorrection(lastVisit);
  } else if (action === 'discard-suspended-draft' && suspendedDraft && correctionTurn === null && !pendingVisit) {
    suspendedDraft = null;
    selectedMultiplier = 1;
    renderGame();
  } else if (action === 'complete-game') void completeGame();
  else if (action === 'correct-bull') void correctBullOff(entryId);
});

gameContent.addEventListener('change', (event) => {
  const select = event.target.closest?.('[data-first-thrower]');
  if (select) {
    selectedFirstThrowers[select.dataset.firstThrower] = select.value;
  }
});

async function correctBullOff(winnerEntryId) {
  if (gameBusy || !currentGame) return;
  gameBusy = true;
  gameError = '';
  try {
    const payload = await requestGame(`/api/client/matches/${encodeURIComponent(currentMatchId)}/bull-off`, 'PUT', {
      expectedRevision: currentGame.revision,
      bullOffWinnerEntryId: winnerEntryId
    });
    currentMatch = payload.match;
    currentGame = payload.game;
  } catch (error) {
    setGameError(error);
  } finally {
    gameBusy = false;
    renderGame();
  }
}

async function loadRegistrationOptions() {
  const generation = registrationGeneration;
  const request = ++registrationRequest;
  try {
    const response = await fetch('/api/client/registration-options', { cache: 'no-store' });
    const result = await response.json();
    if (generation !== registrationGeneration || request !== registrationRequest) return false;
    if (!response.ok) {
      if (result.code === 'TOURNAMENT_STARTED') {
        registration.hidden = true;
        resetRegistration();
        nextHeartbeat = 0;
        return;
      }
      if (result.code === 'CLIENT_UNAUTHORIZED') {
        registration.hidden = true;
        assignmentLost = true;
        setAssignedBoard(null);
        retryButton.hidden = false;
      }
      throw new Error(result.detail || 'Die Auswahl konnte nicht geladen werden.');
    }
    fillOptions(choice, result.data.persons.filter((person) => !person.registered), 'Bitte auswählen', true);
    fillOptions(partner, result.data.persons, 'Bitte auswählen', false, false);
    renderEntries(result.data.entries);
    optionsLoaded = true;
    nextOptionsRefresh = Date.now() + 5000;
    updatePersonFields();
    registration.hidden = false;
    registerButton.disabled = false;
    return true;
  } catch (error) {
    if (generation === registrationGeneration && request === registrationRequest) {
      optionsLoaded = false;
      nextOptionsRefresh = Date.now() + 5000;
      registrationStatus.textContent = error.message || 'Die Auswahl konnte nicht geladen werden.';
      registration.hidden = assignmentLost;
      if (assignmentLost) message.textContent = registrationStatus.textContent;
      registerButton.disabled = true;
    }
    return false;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const generation = registrationGeneration;
  registrationRequest += 1;
  submitting = true;
  const payload = choice.value === 'new'
    ? { newPerson: { firstName: firstName.value, lastName: lastName.value, nickname: nickname.value || null, gender: gender.value } }
    : { personId: choice.value };
  if (teamMode.checked && partner.value) payload.teamPartnerId = partner.value;
  registerButton.disabled = true;
  try {
    const response = await fetch('/api/client/participants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (generation !== registrationGeneration) return;
    if (!response.ok) {
      if (result.code === 'TOURNAMENT_STARTED') {
        registration.hidden = true;
        resetRegistration();
        nextHeartbeat = 0;
        return;
      }
      if (result.code === 'CLIENT_UNAUTHORIZED') {
        registration.hidden = true;
        assignmentLost = true;
        setAssignedBoard(null);
        retryButton.hidden = false;
        message.textContent = result.detail;
      }
      throw new Error(result.detail || result.message || 'Die Anmeldung ist fehlgeschlagen.');
    }
    form.reset();
    updatePersonFields();
    const loaded = await loadRegistrationOptions();
    if (generation === registrationGeneration) {
      const confirmation = result.data.team
        ? `Team "${result.data.team.name}" wurde zum Turnier hinzugefügt.`
        : 'Teilnehmer wurde zum Turnier hinzugefügt.';
      registrationStatus.textContent = loaded ? confirmation : `${confirmation} ${registrationStatus.textContent}`;
    }
  } catch (error) {
    if (generation === registrationGeneration) {
      registrationStatus.textContent = error.message || 'Die Anmeldung ist fehlgeschlagen.';
    }
  } finally {
    submitting = false;
    registerButton.disabled = !optionsLoaded;
  }
});

function updateTournamentDetails(tournament) {
  tournamentStatus.hidden = !tournament;
  tournamentDate.hidden = !tournament;
  if (!tournament) return;
  tournamentStatus.textContent = ({ draft: 'Entwurf', open: 'offen', running: 'laufend' })[tournament.status] || tournament.status;
  tournamentStatus.className = `status-pill${tournament.status === 'open' ? ' is-open' : tournament.status === 'running' ? ' is-running' : ''}`;
  const date = tournament.tournament_date;
  tournamentDate.textContent = date
    ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(`${date}T00:00:00`))
    : 'noch nicht terminiert';
}

async function refreshHealth() {
  const icons = {
    server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2" /><rect width="20" height="8" x="2" y="14" rx="2" ry="2" /><line x1="6" x2="6.01" y1="6" y2="6" /><line x1="6" x2="6.01" y1="18" y2="18" />',
    serverOff: '<path d="M7 2h13a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-5" /><path d="M10 10 2.5 2.5C2 2 2 2.5 2 5v3a2 2 0 0 0 2 2h6z" /><path d="M22 17v-1a2 2 0 0 0-2-2h-1" /><path d="M4 14a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h16.5l1-.5.5.5-8-8H4z" /><path d="M6 18h.01" /><path d="m2 2 20 20" />',
    databaseCheck: '<path d="m16 19 2 2 4-4" /><path d="M21 13.127V5" /><path d="M3 12A9 3 0 0 0 21 12" /><path d="M3 5V19A9 3 0 0 0 13.318 21.968" /><ellipse cx="12" cy="5" rx="9" ry="3" />',
    databaseX: '<path d="m17 17 5 5" /><path d="M19.323 13.744A9 3 0 0 0 21 12" /><path d="M21 13.127V5" /><path d="m22 17-5 5" /><path d="M3 12A9 3 0 0 0 13.563 14.954" /><path d="M3 5V19A9 3 0 0 0 13 21.981" /><ellipse cx="12" cy="5" rx="9" ry="3" />'
  };
  await Promise.all([
    ['/api/health', 'backendHealthStatus', 'Backend', (data) => data.status === 'ok' && data.service === 'backend', icons.server, icons.serverOff],
    ['/api/ready', 'databaseHealthStatus', 'Datenbank', (data) => data.ok === true && data.checks?.database === 'ok', icons.databaseCheck, icons.databaseX]
  ].map(async ([url, id, label, isAvailable, availableIcon, unavailableIcon]) => {
    const element = document.getElementById(id);
    let available = false;
    try {
      const response = await fetch(url, { cache: 'no-store' });
      available = response.ok && isAvailable(await response.json());
    } catch (error) {
      console.error(`Could not check ${label}:`, error);
    }
    element.className = `icon-button service-indicator ${available ? 'is-available' : 'is-unavailable'}`;
    element.title = `${label}: ${available ? 'erreichbar' : 'nicht erreichbar'}`;
    element.setAttribute('aria-label', element.title);
    element.querySelector('svg').innerHTML = available ? availableIcon : unavailableIcon;
  }));
}

retryButton.addEventListener('click', () => {
  assignmentLost = false;
  retryRequested = true;
  claimSessionPending = true;
  nextHeartbeat = 0;
  retryButton.hidden = true;
});

async function updateTournament() {
  try {
    const response = await fetch('/api/client/tournament', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (!result.ok) throw new Error(result.message || 'Ungültige Antwort');
    if (connectionFailed) {
      connectionFailed = false;
      void refreshHealth();
    }
    updateTournamentDetails(result.data);
    if (!result.data) {
      if (tournamentId !== null) resetRegistration();
      if (currentMatchId) closeGameView();
      tournamentId = null;
      setAssignedBoard(null);
      registration.hidden = true;
      gameMode.hidden = true;
      matchList.textContent = '';
      assignmentLost = false;
      retryButton.hidden = true;
      heading.textContent = 'Aktuell ist kein Turnier aktiv.';
      message.textContent = 'Warte, bis ein Turnier im Admin-Frontend geöffnet wird.';
    } else {
      if (tournamentId !== result.data.id) {
        resetRegistration();
        if (currentMatchId) closeGameView();
        registration.hidden = true;
        gameMode.hidden = true;
        matchList.textContent = '';
        tournamentId = result.data.id;
        setAssignedBoard(null);
        nextHeartbeat = 0;
        assignmentLost = false;
        retryButton.hidden = true;
      }
      heading.textContent = result.data.name;
      if (result.data.status === 'running') {
        if (!registration.hidden || optionsLoaded) resetRegistration();
        registration.hidden = true;
        gameMode.hidden = assignedBoard === null;
      }
      if (!assignmentLost && Date.now() >= nextHeartbeat) {
        const sessionResponse = await fetch('/api/client/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            retry: retryRequested,
            sessionId: clientSessionId,
            claimSession: claimSessionPending
          })
        });
        const session = await sessionResponse.json();
        retryRequested = false;
        nextHeartbeat = Date.now() + 15000;
        if (!sessionResponse.ok) {
          if (session.code === 'BOARD_ASSIGNMENT_LOST') {
            assignmentLost = true;
            retryButton.hidden = false;
          } else if (session.code === 'CLIENT_SESSION_REPLACED') {
            assignmentLost = true;
            retryButton.hidden = false;
          } else if (session.code !== 'NO_BOARD_AVAILABLE') {
            throw new Error(session.detail || `HTTP ${sessionResponse.status}`);
          }
          setAssignedBoard(null);
          registration.hidden = true;
          gameMode.hidden = true;
          heading.textContent = result.data.name;
          message.textContent = session.detail;
        } else if (session.data && session.data.tournament.id === tournamentId) {
          claimSessionPending = false;
          setAssignedBoard(session.data.boardNumber);
          heading.textContent = session.data.tournament.name;
          message.textContent = '';
          if (session.data.tournament.status === 'running') {
            if (!registration.hidden || optionsLoaded) resetRegistration();
            registration.hidden = true;
            gameMode.hidden = false;
          } else if (!optionsLoaded) {
            gameMode.hidden = true;
            registerButton.disabled = false;
            await loadRegistrationOptions();
          } else {
            gameMode.hidden = true;
            registration.hidden = false;
          }
        } else {
          nextHeartbeat = 0;
        }
      }
      if (assignedBoard !== null && result.data.status !== 'running' && !submitting && Date.now() >= nextOptionsRefresh) {
        await loadRegistrationOptions();
      }
      if (assignedBoard !== null && result.data.status === 'running' && Date.now() >= nextMatchRefresh) {
        gameMode.hidden = false;
        await loadAssignedMatches();
      }
    }
  } catch (error) {
    heading.textContent = 'Verbindung zum Backend fehlgeschlagen.';
    message.textContent = 'Die Verbindung wird automatisch erneut geprüft.';
    console.error('Could not update client connection:', error);
    connectionFailed = true;
    void refreshHealth();
    nextHeartbeat = 0;
  } finally {
    window.setTimeout(updateTournament, 2000);
  }
}

updateTournament();
refreshHealth();
window.setInterval(refreshHealth, 15000);
