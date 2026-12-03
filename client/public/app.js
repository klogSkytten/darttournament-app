const boardLabel = document.getElementById('boardLabel');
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
const matchListHeading = document.getElementById('matchListHeading');
const matchList = document.getElementById('matchList');
const tournamentDate = document.getElementById('tournamentDate');
const tournamentStatus = document.getElementById('tournamentStatus');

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

function setAssignedBoard(board) {
  assignedBoard = board;
  boardLabel.hidden = board === null;
  boardLabel.textContent = board === null ? '' : `Dartboard ${board}`;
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

function renderMatches(matches) {
  if (!matches.length) {
    matchList.textContent = 'Diesem Dartboard sind derzeit keine Spiele zugewiesen.';
    return;
  }
  const ruleLabels = {
    single_in: 'Single In',
    double_in: 'Double In',
    master_in: 'Master In',
    single_out: 'Single Out',
    double_out: 'Double Out',
    master_out: 'Master Out',
    no_bullout: 'Kein Bull-Off',
    classic: 'Klassisches Bull-Off',
    pdc: 'PDC-Bull-Off'
  };
  matchList.innerHTML = `<div class="match-list">${matches.map((match) => {
    const participants = match.participants || [];
    const first = participants.find((participant) => participant.slot === 1);
    const second = participants.find((participant) => participant.slot === 2);
    const rules = match.rules;
    const format = rules
      ? `X01 ${rules.startingScore} · ${rules.setsToWin > 1
        ? `Sets: First to ${rules.setsToWin} · Legs: First to ${rules.legsToWin}`
        : `Legs: First to ${rules.legsToWin}`} · ${ruleLabels[rules.startRule]} · ${ruleLabels[rules.checkoutRule]} · ${ruleLabels[rules.bullOutRule]}`
      : 'Regeln werden geladen.';
    const score = (participant) => participant
      ? `<span class="match-card-score">Sets ${participant.setsWon} · Legs ${participant.legsWon}</span>`
      : '';
    return `<article class="match-card">
      <div class="match-card-header"><span class="match-card-title">Spiel ${match.matchNumber} · ${escapeHtml(match.phaseName)}</span>${match.status === 'in_progress' ? '<span class="match-card-status">Läuft</span>' : ''}</div>
      <div class="match-card-participants">
        <strong>${escapeHtml(first?.name || 'Teilnehmer 1')}${score(first)}</strong>
        <span>vs.</span>
        <strong>${escapeHtml(second?.name || 'Teilnehmer 2')}${score(second)}</strong>
      </div>
      <p class="match-card-rules">${escapeHtml(format)}</p>
    </article>`;
  }).join('')}</div>`;
}

async function loadAssignedMatches() {
  try {
    const response = await fetch('/api/client/matches', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Die Spiele konnten nicht geladen werden.');
    if (!Array.isArray(result.data?.matches)) throw new Error('Die Spielliste hat ein ungültiges Format.');
    matchListHeading.textContent = `Spiele · Dartboard ${result.data.boardNumber}`;
    renderMatches(result.data.matches);
  } catch (error) {
    matchList.textContent = error.message || 'Die Spiele konnten nicht geladen werden.';
    console.error('Could not load client matches:', error);
  } finally {
    nextMatchRefresh = Date.now() + 2000;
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
  tournamentDate.textContent = `Datum: ${date ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(`${date}T00:00:00`)) : 'noch offen'}`;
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
          body: JSON.stringify({ retry: retryRequested })
        });
        const session = await sessionResponse.json();
        retryRequested = false;
        nextHeartbeat = Date.now() + 15000;
        if (!sessionResponse.ok) {
          if (session.code === 'BOARD_ASSIGNMENT_LOST') {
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
