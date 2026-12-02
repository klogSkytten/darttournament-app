const connection = document.getElementById('connection');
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

let tournamentId = null;
let nextHeartbeat = 0;
let assignmentLost = false;
let retryRequested = false;
let assignedBoard = null;
let optionsLoaded = false;
let registrationGeneration = 0;

function resetRegistration() {
  registrationGeneration += 1;
  form.reset();
  newPersonFields.hidden = true;
  firstName.required = false;
  lastName.required = false;
  registrationStatus.textContent = '';
  optionsLoaded = false;
}

function updatePersonFields() {
  const isNew = choice.value === 'new';
  newPersonFields.hidden = !isNew;
  firstName.required = isNew;
  lastName.required = isNew;
  for (const option of partner.options) {
    option.hidden = Boolean(option.value && option.value === choice.value);
  }
  if (partner.value && partner.value === choice.value) partner.value = '';
}

choice.addEventListener('change', updatePersonFields);

function fillOptions(select, people, defaultLabel, extraOption) {
  select.replaceChildren();
  select.add(new Option(defaultLabel, ''));
  if (extraOption) select.add(new Option('Teilnehmer anlegen', 'new'));
  for (const person of people) {
    const label = `${person.first_name} ${person.last_name}${person.nickname ? ` (${person.nickname})` : ''}`;
    select.add(new Option(label, person.id));
  }
}

async function loadRegistrationOptions() {
  const generation = registrationGeneration;
  optionsLoaded = false;
  try {
    const response = await fetch('/api/client/registration-options', { cache: 'no-store' });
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
        retryButton.hidden = false;
      }
      throw new Error(result.detail || 'Die Auswahl konnte nicht geladen werden.');
    }
    fillOptions(choice, result.data.persons, 'Bitte auswählen', true);
    fillOptions(partner, result.data.persons, 'Kein Team', false);
    optionsLoaded = true;
    updatePersonFields();
    registration.hidden = false;
    registerButton.disabled = false;
    return true;
  } catch (error) {
    if (generation === registrationGeneration) {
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
  const payload = choice.value === 'new'
    ? { newPerson: { firstName: firstName.value, lastName: lastName.value, nickname: nickname.value || null, gender: gender.value } }
    : { personId: choice.value };
  if (partner.value) payload.teamPartnerId = partner.value;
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
    registerButton.disabled = !optionsLoaded;
  }
});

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
    connection.textContent = 'Verbunden';
    if (!result.data) {
      if (tournamentId !== null) resetRegistration();
      tournamentId = null;
      assignedBoard = null;
      registration.hidden = true;
      assignmentLost = false;
      retryButton.hidden = true;
      heading.textContent = 'Aktuell ist kein Turnier aktiv.';
      message.textContent = 'Warte, bis ein Turnier im Admin-Frontend geöffnet wird.';
    } else {
      if (tournamentId !== result.data.id) {
        resetRegistration();
        registration.hidden = true;
        tournamentId = result.data.id;
        assignedBoard = null;
        nextHeartbeat = 0;
        assignmentLost = false;
        retryButton.hidden = true;
      }
      if (result.data.status === 'running') {
        if (!registration.hidden || optionsLoaded) resetRegistration();
        registration.hidden = true;
        if (assignedBoard !== null) {
          heading.textContent = `${result.data.name} – Dartboard ${assignedBoard}`;
          message.textContent = 'Das Turnier läuft. Der Spielmodus wird noch eingerichtet.';
        }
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
          assignedBoard = null;
          registration.hidden = true;
          heading.textContent = result.data.name;
          message.textContent = session.detail;
        } else if (session.data && session.data.tournament.id === tournamentId) {
          assignedBoard = session.data.boardNumber;
          heading.textContent = `${session.data.tournament.name} – Dartboard ${session.data.boardNumber}`;
          message.textContent = session.data.tournament.status === 'running'
            ? 'Das Turnier läuft. Der Spielmodus wird noch eingerichtet.'
            : 'Das Turnier ist geöffnet.';
          if (session.data.tournament.status === 'running') {
            if (!registration.hidden || optionsLoaded) resetRegistration();
            registration.hidden = true;
          } else if (!optionsLoaded) {
            registerButton.disabled = false;
            await loadRegistrationOptions();
          } else {
            registration.hidden = false;
          }
        } else {
          nextHeartbeat = 0;
        }
      }
    }
  } catch (error) {
    connection.textContent = 'Keine Verbindung';
    heading.textContent = 'Verbindung zum Backend fehlgeschlagen.';
    message.textContent = 'Die Verbindung wird automatisch erneut geprüft.';
    console.error('Could not update client connection:', error);
    nextHeartbeat = 0;
  } finally {
    window.setTimeout(updateTournament, 2000);
  }
}

updateTournament();
