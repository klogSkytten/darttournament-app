const sectionDefinitions = [
  { id: 3, short: 'Stammdaten', icon: '<circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" />', title: 'Stammdaten', description: 'Gib deinem Turnier einen Namen und lege die wichtigsten Eckdaten fest.' },
  { id: 8, short: 'Clients', icon: '<rect width="10" height="14" x="3" y="8" rx="2" /><path d="M5 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-2.4" /><path d="M8 18h.01" />', title: 'Client-Verwaltung', description: 'Registriere und verwalte Clients, um dein Turnier von mobilen Endgeräten zu steuern.' },
  { id: 9, short: 'Broadcasting', icon: '<path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" /><path d="M2 12a9 9 0 0 1 8 8" /><path d="M2 16a5 5 0 0 1 4 4" /><line x1="2" x2="2.01" y1="20" y2="20" />', title: 'Broadcasting', description: 'Konfiguriere die Einstellungen für die Slideshow deines Turniers.' },
  { id: 4, short: 'Teilnehmer', icon: '<path d="M18 21a8 8 0 0 0-16 0" /><circle cx="10" cy="8" r="5" /><path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" />', title: 'Teilnehmer', description: 'Verwalte die Teilnehmer deines Turniers.' },
  { id: 5, short: 'Turnierphasen', icon: '<path d="m10.586 5.414-5.172 5.172" /><path d="m18.586 13.414-5.172 5.172" /><path d="M6 12h12" /><circle cx="12" cy="20" r="2" /><circle cx="12" cy="4" r="2" /><circle cx="20" cy="12" r="2" /><circle cx="4" cy="12" r="2" />', title: 'Turnierphasen', description: 'Konfiguriere die Phase deines Turniers.' },
  { id: 6, short: 'Regeln', icon: '<path d="M12 3v18" /><path d="m19 8 3 8a5 5 0 0 1-6 0zV7" /><path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1" /><path d="m5 8 3 8a5 5 0 0 1-6 0zV7" /><path d="M7 21h10" />', title: 'Regeln', description: 'Lege die Regeln für jede Turnierphase individuell fest.' },
  { id: 7, short: 'Auslosung', icon: '<rect width="12" height="12" x="2" y="10" rx="2" ry="2" /><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6" /><path d="M6 18h.01" /><path d="M10 14h.01" /><path d="M15 6h.01" /><path d="M18 9h.01" />', title: 'Auslosung', description: 'Lose aus, wer gegen wen antreten muss' },
  { id: 10, short: 'Turnier starten', icon: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />', title: 'Turnierstart & Ergebnisse', description: 'Starte das Turnier und behalte Begegnungen und Resultate im Blick.' }
];

const DEFAULT_GENERAL_SETTINGS = {
  rules: {
    groupPhase: { startingScore: 301, setsToWin: 1, legsToWin: 2, startRule: 'single_in', checkoutRule: 'single_out', bullOutRule: 'classic' },
    groupRanking: ['placement', 'wins', 'leg_difference', 'three_dart_average'],
    luckyLosers: { startingScore: 301, setsToWin: 1, legsToWin: 3, startRule: 'single_in', checkoutRule: 'single_out', bullOutRule: 'classic' },
    endRound: { startingScore: 301, setsToWin: 1, legsToWin: 3, startRule: 'single_in', checkoutRule: 'single_out', bullOutRule: 'classic' },
    endRoundSemifinal: { startingScore: 501, setsToWin: 1, legsToWin: 3, startRule: 'single_in', checkoutRule: 'double_out', bullOutRule: 'classic' },
    endRoundFinal: { startingScore: 501, setsToWin: 1, legsToWin: 4, startRule: 'single_in', checkoutRule: 'double_out', bullOutRule: 'classic' }
  },
  timings: {
    baseMinutesPerLeg: 5,
    doubleInMasterInSurchargeMinutes: 3,
    doubleOutMasterOutSurchargeMinutes: 3,
    additionalMinutesPer200Points: 2
  },
  clientTimeouts: { offlineMinutes: 5, reservationMinutes: 15 },
  broadcasting: { slideDurationSeconds: 10 }
};

const ruleSelectOptions = {
  startingScore: [['301', '301'], ['501', '501'], ['701', '701'], ['901', '901']],
  setsToWin: [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']],
  legsToWin: [['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']],
  startRule: [['single_in', 'Single In'], ['double_in', 'Double In'], ['master_in', 'Master In']],
  checkoutRule: [['single_out', 'Single Out'], ['double_out', 'Double Out'], ['master_out', 'Master Out']],
  bullOutRule: [['no_bullout', 'no Bull-Off'], ['classic', 'Classic Bull-Off'], ['pdc', 'PDC']]
};

const rankingOptionLabels = {
  placement: 'Platzierung',
  wins: 'Siege',
  leg_difference: 'Leg-Differenz',
  three_dart_average: '3-Dart-Average'
};

const state = {
  tournaments: [],
  persons: [],
  teams: [],
  entries: [],
  activeView: 1,
  currentStep: 3,
  currentTournamentId: null,
  currentTournamentName: 'Neues Turnier',
  currentTournamentDate: null,
  currentTournamentStatus: 'draft',
  participationFeeEnabled: true,
  generalSettings: DEFAULT_GENERAL_SETTINGS,
  drawGroups: null,
  drawBracketEntries: null,
  drawBracketSlots: null,
  tournamentMatches: [],
  plannedMatches: [],
  activeTournamentPhase: null,
  clientConnections: [],
  configuration: {}
};

const noticeElement = document.getElementById('notice');
const stepContentElement = document.querySelector('[data-step-content]');
const stepNavigationElement = document.querySelector('[data-step-nav]');
let broadcastIsActive = false;
let noticeTimeout;

const statusIcons = {
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2" /><rect width="20" height="8" x="2" y="14" rx="2" ry="2" /><line x1="6" x2="6.01" y1="6" y2="6" /><line x1="6" x2="6.01" y1="18" y2="18" />',
  serverOff: '<path d="M7 2h13a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-5" /><path d="M10 10 2.5 2.5C2 2 2 2.5 2 5v3a2 2 0 0 0 2 2h6z" /><path d="M22 17v-1a2 2 0 0 0-2-2h-1" /><path d="M4 14a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h16.5l1-.5.5.5-8-8H4z" /><path d="M6 18h.01" /><path d="m2 2 20 20" />',
  databaseCheck: '<path d="m16 19 2 2 4-4" /><path d="M21 13.127V5" /><path d="M3 12A9 3 0 0 0 21 12" /><path d="M3 5V19A9 3 0 0 0 13.318 21.968" /><ellipse cx="12" cy="5" rx="9" ry="3" />',
  databaseX: '<path d="m17 17 5 5" /><path d="M19.323 13.744A9 3 0 0 0 21 12" /><path d="M21 13.127V5" /><path d="m22 17-5 5" /><path d="M3 12A9 3 0 0 0 13.563 14.954" /><path d="M3 5V19A9 3 0 0 0 13 21.981" /><ellipse cx="12" cy="5" rx="9" ry="3" />'
};

function setServiceStatus(element, status, label, detail, icon) {
  element.classList.remove('is-muted', 'is-checking', 'is-idle', 'is-available', 'is-unavailable');
  element.classList.add(status);
  const title = detail ? `${label} · ${detail}` : label;
  element.setAttribute('aria-label', title);
  element.title = title;
  if (icon) element.querySelector('svg').innerHTML = icon;
}

async function refreshClientStatus() {
  const indicator = document.getElementById('clientsStatus');
  try {
    const active = await apiRequest('/api/client/tournament');
    const clients = active.data ? (await apiRequest(`/api/tournaments/${encodeURIComponent(active.data.id)}/clients`)).data : [];
    const count = clients.filter((client) => client.online).length;
    setServiceStatus(indicator, count ? 'is-available' : 'is-muted',
      count ? `${count} Clients verbunden` : 'Keine Clients verbunden', '', null);
  } catch (error) {
    setServiceStatus(indicator, 'is-unavailable', 'Client-Status nicht verfügbar', error.message, null);
  }
}

async function checkJsonEndpoint(url, isAvailable) {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return { available: false, detail: `HTTP ${response.status}` };
    const data = await response.json();
    return isAvailable(data)
      ? { available: true, detail: '' }
      : { available: false, detail: 'Dienst meldet nicht bereit' };
  } catch (error) {
    return { available: false, detail: error.message || 'Verbindung fehlgeschlagen' };
  }
}

async function checkBroadcastEndpoint() {
  try {
    const response = await fetch('/display/status', { cache: 'no-store' });
    if (!response.ok) return { available: false, detail: `HTTP ${response.status}` };
    const data = await response.json();
    return { available: true, active: data.active === true, detail: '' };
  } catch (error) {
    return { available: false, detail: error.message || 'Verbindung fehlgeschlagen' };
  }
}

async function refreshHeaderStatuses() {
  const [backend, database, broadcast] = await Promise.all([
    checkJsonEndpoint('/api/health', (data) => data.status === 'ok' && data.service === 'backend'),
    checkJsonEndpoint('/api/ready', (data) => data.ok === true && data.checks?.database === 'ok'),
    checkBroadcastEndpoint()
  ]);

  setServiceStatus(
    document.getElementById('backendHealthStatus'),
    backend.available ? 'is-available' : 'is-unavailable',
    `Backend: ${backend.available ? 'erreichbar' : 'nicht erreichbar'}`,
    backend.detail,
    backend.available ? statusIcons.server : statusIcons.serverOff
  );
  setServiceStatus(
    document.getElementById('databaseHealthStatus'),
    database.available ? 'is-available' : 'is-unavailable',
    `Datenbank: ${database.available ? 'erreichbar' : 'nicht erreichbar'}`,
    database.detail,
    database.available ? statusIcons.databaseCheck : statusIcons.databaseX
  );

  const broadcastStatus = document.getElementById('broadcastStatus');
  broadcastIsActive = broadcast.active === true;
  const broadcastState = broadcast.available
    ? (broadcastIsActive ? 'is-available' : 'is-idle')
    : 'is-unavailable';
  const broadcastLabel = !broadcast.available
    ? 'Broadcasting: nicht erreichbar'
    : broadcastIsActive
      ? 'Broadcasting: aktiv'
      : 'Broadcasting: erreichbar, nicht aktiv';
  setServiceStatus(broadcastStatus, broadcastState, broadcastLabel, broadcast.detail, null);
  broadcastStatus.disabled = !broadcast.available;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function avatarThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    primaryColor: styles.getPropertyValue('--prime').trim(),
    secondaryColor: styles.getPropertyValue('--sec').trim()
  };
}

function showNotice(message, kind = 'success') {
  window.clearTimeout(noticeTimeout);
  noticeElement.textContent = message;
  noticeElement.className = `notice alert alert-${kind} show`;
  noticeTimeout = window.setTimeout(() => {
    noticeElement.className = 'notice alert alert-info';
  }, 4200);
}

function statusLabel(status) {
  return ({
    draft: 'Entwurf',
    open: 'offen',
    running: 'laufend',
    finished: 'beendet'
  })[status] || status || 'Entwurf';
}

function statusClass(status) {
  return ({
    open: 'is-open',
    running: 'is-running',
    finished: 'is-finished'
  })[status] || '';
}

function formatDate(value) {
  if (!value) return 'noch offen';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(date);
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Der Server hat eine ungültige Antwort zurückgegeben.');
  }

  if (!response.ok) {
    const error = new Error(data.message || 'Anfrage fehlgeschlagen.');
    error.code = data.code;
    throw error;
  }
  return data;
}

function setActiveView(viewId) {
  const parsedId = Number(viewId);
  if (parsedId === 1 || parsedId === 2) {
    state.activeView = parsedId;
  } else if (parsedId >= 3 && parsedId <= 10) {
    state.activeView = 3;
    state.currentStep = parsedId;
    renderStep();
  } else {
    return;
  }

  document.querySelectorAll('[data-view-panel]').forEach((panel) => {
    const active = Number(panel.dataset.viewPanel) === state.activeView;
    panel.hidden = !active;
    panel.classList.toggle('is-active', active);
  });

  if (state.activeView === 3) {
    renderStepNavigation();
    document.getElementById('workflowTournamentName').textContent = state.currentTournamentName;
    if (state.currentStep === 8) void refreshClientConnections();
  }
  if (state.activeView === 2) loadSettingsView();
  hideNotice();
  if (parsedId === 7 && state.currentTournamentId
    && !['running', 'finished'].includes(state.currentTournamentStatus)) {
    void activateBroadcastDraw(state.currentTournamentId);
  }
}

async function activateBroadcastDraw(tournamentId) {
  try {
    const active = await apiRequest('/api/client/tournament');
    if (active.data?.id !== tournamentId || state.currentTournamentId !== tournamentId) return;
    await apiRequest(`/api/tournaments/${encodeURIComponent(tournamentId)}/broadcast`, {
      method: 'PATCH',
      body: JSON.stringify({
        drawOpened: true,
        preview: { groupPhaseEnabled: state.configuration.groupPhaseEnabled !== false, groupCount: currentGroupCount() }
      })
    });
  } catch (error) {
    showNotice(`Dashboard-Auslosung konnte nicht aktiviert werden: ${error.message}`, 'error');
  }
}

function settingsSelect(name, label, value, options) {
  return `
    <div class="settings-field">
      <label for="setting-${name}">${escapeHtml(label)}</label>
      <select id="setting-${name}" data-setting="${escapeHtml(name)}">
        ${options.map(([optionValue, optionLabel]) => `
          <option value="${escapeHtml(optionValue)}"${String(value) === optionValue ? ' selected' : ''}>${escapeHtml(optionLabel)}</option>
        `).join('')}
      </select>
    </div>
  `;
}

function renderRulePresetCard(key, title) {
  const preset = state.generalSettings.rules[key];
  return `
    <article class="settings-rule-card">
      <h3>${escapeHtml(title)}</h3>
      <div class="settings-rule-fields">
        ${settingsSelect(`rules.${key}.startingScore`, 'Punkte', preset.startingScore, ruleSelectOptions.startingScore)}
        ${settingsSelect(`rules.${key}.setsToWin`, 'Sets · First to', preset.setsToWin, ruleSelectOptions.setsToWin)}
        ${settingsSelect(`rules.${key}.legsToWin`, 'Legs · First to', preset.legsToWin, ruleSelectOptions.legsToWin)}
        ${settingsSelect(`rules.${key}.startRule`, 'Check In', preset.startRule, ruleSelectOptions.startRule)}
        ${settingsSelect(`rules.${key}.checkoutRule`, 'Check Out', preset.checkoutRule, ruleSelectOptions.checkoutRule)}
        ${settingsSelect(`rules.${key}.bullOutRule`, 'Bull-Off', preset.bullOutRule, ruleSelectOptions.bullOutRule)}
      </div>
    </article>
  `;
}

function renderGeneralSettingsContent(selectedPersonId = '') {
  const selectedPerson = state.persons.find((person) => person.id === selectedPersonId);
  const personOptions = state.persons.map((person) => {
    const name = [person.first_name, person.last_name].filter(Boolean).join(' ');
    const label = person.nickname ? `${name} (${person.nickname})` : name;
    return `<option value="${escapeHtml(person.id)}"${person.id === selectedPersonId ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');
  const avatarDisplayName = selectedPerson?.nickname || selectedPerson?.first_name || '';
  const avatarPreview = selectedPerson && window.Avatar
    ? window.Avatar.playerUrl(avatarDisplayName, {
      size: 64,
      gender: selectedPerson.gender,
      letters: 1,
      color: avatarThemeColors().primaryColor
    })
    : window.Avatar
      ? window.Avatar.personUrl({ size: 64 })
      : '/logo-mark.svg?v=2';
  const avatarPreviewAlt = avatarDisplayName
    ? `Avatar für ${avatarDisplayName}`
    : 'Geschlechtsspezifischer Standardavatar';
  const rankingOptions = Object.entries(rankingOptionLabels)
    .map(([value, label]) => [value, label]);
  const timings = state.generalSettings.timings;

  return `
    <div class="general-settings-grid">
      <article class="surface settings-category settings-user-category">
        <h2>Benutzerverwaltung</h2>
        <p class="settings-help">Wähle einen Spieler aus, um seine gespeicherten Daten zu bearbeiten.</p>
        <form id="personSettingsForm">
          <div class="settings-user-header">
            <div class="settings-field">
              <label for="settingsPersonSelect">Spieler</label>
              <select id="settingsPersonSelect" ${state.persons.length ? '' : 'disabled'}>
                <option value="">${state.persons.length ? 'Spieler auswählen …' : 'Noch keine Spieler vorhanden'}</option>
                ${personOptions}
              </select>
            </div>
            <div class="settings-avatar-editor">
              <div class="settings-avatar-preview">
                <img id="settingsPersonAvatar" src="${escapeHtml(avatarPreview)}" alt="${escapeHtml(avatarPreviewAlt)}">
                <div><strong>Vorschau</strong><span>Avatar wird aus Name und Geschlecht erzeugt.</span></div>
              </div>
              <button class="logo-upload-control" id="settingsAvatarChangeButton" type="button" disabled title="Eigene Avatarbilder werden noch nicht unterstützt.">Avatar ändern</button>
            </div>
          </div>
          <div class="settings-person-fields">
            <div class="settings-field">
              <label for="settingsPersonFirstName">Vorname</label>
              <input id="settingsPersonFirstName" name="firstName" autocomplete="given-name" required disabled>
            </div>
            <div class="settings-field">
              <label for="settingsPersonLastName">Nachname</label>
              <input id="settingsPersonLastName" name="lastName" autocomplete="family-name" required disabled>
            </div>
            <div class="settings-field">
              <label for="settingsPersonNickname">Spitzname</label>
              <input id="settingsPersonNickname" name="nickname" disabled>
            </div>
            <div class="settings-field">
              <label for="settingsPersonGender">Geschlecht</label>
              <select id="settingsPersonGender" name="gender" required disabled>
                <option value="m">Männlich</option>
                <option value="w">Weiblich</option>
              </select>
            </div>
          </div>
          <div class="settings-form-actions">
            <button class="button button-primary" type="submit" id="savePersonSettingsButton" disabled>Spielerdaten speichern</button>
          </div>
        </form>
      </article>

      <form class="settings-form" id="generalRulesForm">
        <section class="surface settings-category settings-rules-category">
          <h2>Regeln</h2>
          <p class="settings-help">Diese Standardwerte werden beim Anlegen eines Turniers vorausgewählt.</p>
          <div class="settings-rule-grid">
            ${renderRulePresetCard('groupPhase', 'Gruppenphase')}
            <article class="settings-rule-card settings-ranking">
              <h3>Gruppenwertung</h3>
              <p class="settings-help">Reihenfolge der Kriterien für die Gruppenplatzierung.</p>
              <div class="settings-ranking-grid">
                ${state.generalSettings.rules.groupRanking.map((criterion, index) => `
                  <div class="settings-field">
                    <label for="settingsGroupRanking-${index}">${index + 1}. Kriterium</label>
                    <select id="settingsGroupRanking-${index}" data-ranking-index="${index}">
                      ${settingsSelectOptions(rankingOptions, criterion)}
                    </select>
                  </div>
                `).join('')}
              </div>
            </article>
            ${renderRulePresetCard('luckyLosers', 'Lucky Losers')}
            ${renderRulePresetCard('endRound', 'Endrunde')}
            ${renderRulePresetCard('endRoundSemifinal', 'Endrunde · Halbfinale')}
            ${renderRulePresetCard('endRoundFinal', 'Endrunde · Finale')}
          </div>
          <div class="settings-form-actions">
            <button class="button button-primary" type="submit">Regeln speichern</button>
          </div>
        </section>
      </form>

      <form class="settings-form" id="generalTimingsForm">
        <section class="surface settings-category">
          <h2>Spielzeiten</h2>
          <p class="settings-help">Zusätzliche Minuten werden zur Grundzeit pro Leg addiert.</p>
          <div class="settings-timing-grid">
            ${settingsNumberInput('timings.baseMinutesPerLeg', 'Minuten pro Leg (301 Single In/Out)', timings.baseMinutesPerLeg, 1)}
            ${settingsNumberInput('timings.doubleInMasterInSurchargeMinutes', 'Aufschlag Double In / Master In', timings.doubleInMasterInSurchargeMinutes)}
            ${settingsNumberInput('timings.doubleOutMasterOutSurchargeMinutes', 'Aufschlag Double Out / Master Out', timings.doubleOutMasterOutSurchargeMinutes)}
            ${settingsNumberInput('timings.additionalMinutesPer200Points', 'Aufschlag je 200 Punkte mehr', timings.additionalMinutesPer200Points)}
          </div>
          <div class="settings-form-actions">
            <button class="button button-primary" type="submit">Spielzeiten speichern</button>
          </div>
        </section>
      </form>

      <form class="surface settings-category" id="generalClientTimeoutsForm">
        <h2>Client-Timeouts</h2>
        <p class="settings-help">Die Timeout-Anzeige gilt sofort; die Board-Freigabe übernimmt Änderungen beim nächsten Heartbeat. Maximal 24 Stunden.</p>
        <div class="settings-timeouts-grid">
          ${settingsNumberInput('clientTimeouts.offlineMinutes', 'Timeout-Anzeige (Minuten)', state.generalSettings.clientTimeouts.offlineMinutes, 1, 1439)}
          ${settingsNumberInput('clientTimeouts.reservationMinutes', 'Board-Freigabe (Minuten)', state.generalSettings.clientTimeouts.reservationMinutes, 2, 1440)}
        </div>
        <div class="settings-form-actions">
          <button class="button button-primary" type="submit">Client-Timeouts speichern</button>
        </div>
      </form>

      <form class="surface settings-category" id="generalBroadcastingForm">
        <h2>Anzeigedauer Slides</h2>
        <p class="settings-help">Standarddauer für die spätere Broadcasting-Slideshow.</p>
        ${settingsNumberInput('broadcasting.slideDurationSeconds', 'Anzeigedauer (Sekunden)', state.generalSettings.broadcasting.slideDurationSeconds, 1)}
        <div class="settings-form-actions">
          <button class="button button-primary" type="submit">Anzeigedauer speichern</button>
        </div>
      </form>

      <article class="surface settings-category">
        <h2>Datenbank-Backup</h2>
        <p class="settings-help">Die Eingabe von URL und Port für ein externes Backup wird zu einem späteren Zeitpunkt ergänzt.</p>
      </article>

      <article class="surface settings-category">
        <h2>Lokale Datenbank</h2>
        <p class="settings-help">Löscht vergangene, noch nicht begonnene Turniere sowie nicht angemeldete Spieler und Teams ohne gespielte Partien, oder die komplette Datenbank. Diese Aktionen können nicht rückgängig gemacht werden.</p>
        <div class="database-actions">
          <button class="button button-danger" id="cleanupLocalDatabaseButton" type="button">Datenbank bereinigen</button>
          <button class="button button-danger" id="resetLocalDatabaseButton" type="button">Datenbank zurücksetzen</button>
        </div>
      </article>
    </div>
  `;
}

function settingsSelectOptions(options, selected) {
  return options.map(([value, label]) => `
    <option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>
  `).join('');
}

function settingsNumberInput(name, label, value, min = 0, max = null) {
  return `
    <div class="settings-field">
      <label for="setting-${name}">${escapeHtml(label)}</label>
      <input id="setting-${name}" data-setting="${escapeHtml(name)}" type="number" min="${min}"${max === null ? '' : ` max="${max}"`} step="1" value="${value}" required>
    </div>
  `;
}

const cleanupConfirmationMessage = 'Die Bereinigung löscht Daten unwiderruflich. Möchtest du die lokale Datenbank wirklich bereinigen?';

function bindGeneralSettingsForms(root) {
  const personForm = root.querySelector('#personSettingsForm');
  const personSelect = root.querySelector('#settingsPersonSelect');
  const personFields = [
    root.querySelector('#settingsPersonFirstName'),
    root.querySelector('#settingsPersonLastName'),
    root.querySelector('#settingsPersonNickname'),
    root.querySelector('#settingsPersonGender')
  ];
  const savePersonButton = root.querySelector('#savePersonSettingsButton');
  const personAvatar = root.querySelector('#settingsPersonAvatar');
  const updateAvatarPreview = () => {
    if (!window.Avatar || !personAvatar) return;
    const firstName = personFields[0].value.trim();
    const nickname = personFields[2].value.trim();
    const displayName = nickname || firstName;
    personAvatar.src = window.Avatar.playerUrl(displayName, {
      size: 64,
      gender: personFields[3].value,
      letters: 1,
      color: avatarThemeColors().primaryColor
    });
    personAvatar.alt = displayName
      ? `Avatar für ${displayName}`
      : 'Geschlechtsspezifischer Standardavatar';
  };
  const setPersonFields = () => {
    const person = state.persons.find((item) => item.id === personSelect.value);
    personFields.forEach((field) => {
      field.disabled = !person;
      if (!person) field.value = '';
    });
    savePersonButton.disabled = !person;
    if (!person) {
      updateAvatarPreview();
      return;
    }
    personFields[0].value = person.first_name;
    personFields[1].value = person.last_name;
    personFields[2].value = person.nickname || '';
    personFields[3].value = person.gender;
    updateAvatarPreview();
  };
  personSelect.addEventListener('change', setPersonFields);
  [personFields[0], personFields[2], personFields[3]].forEach((field) => {
    field.addEventListener('input', updateAvatarPreview);
    field.addEventListener('change', updateAvatarPreview);
  });
  setPersonFields();

  personForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const personId = personSelect.value;
    if (!personId) return;
    const payload = {
      firstName: personFields[0].value,
      lastName: personFields[1].value,
      nickname: personFields[2].value,
      gender: personFields[3].value
    };
    try {
      const result = await apiRequest(`/api/persons/${encodeURIComponent(personId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      state.persons = state.persons.map((person) => person.id === personId ? result.data : person);
      renderSettingsView(personId);
      showNotice('Die Spielerdaten wurden gespeichert.', 'success');
    } catch (error) {
      showNotice(error.message, 'error');
    }
  });

  const rulesForm = root.querySelector('#generalRulesForm');
  const getRuleSettings = () => {
    const getValue = (name) => rulesForm.querySelector(`[data-setting="${name}"]`).value;
    const getRule = (key) => ({
      startingScore: Number(getValue(`rules.${key}.startingScore`)),
      setsToWin: Number(getValue(`rules.${key}.setsToWin`)),
      legsToWin: Number(getValue(`rules.${key}.legsToWin`)),
      startRule: getValue(`rules.${key}.startRule`),
      checkoutRule: getValue(`rules.${key}.checkoutRule`),
      bullOutRule: getValue(`rules.${key}.bullOutRule`)
    });
    return {
      ...state.generalSettings,
      rules: {
        groupPhase: getRule('groupPhase'),
        groupRanking: Array.from({ length: 4 }, (_item, index) =>
          rulesForm.querySelector(`[data-ranking-index="${index}"]`).value),
        luckyLosers: getRule('luckyLosers'),
        endRound: getRule('endRound'),
        endRoundSemifinal: getRule('endRoundSemifinal'),
        endRoundFinal: getRule('endRoundFinal')
      }
    };
  };
  const timingsForm = root.querySelector('#generalTimingsForm');
  const getTimingSettings = () => {
    const getValue = (name) => timingsForm.querySelector(`[data-setting="${name}"]`).value;
    return {
      ...state.generalSettings,
      timings: {
        baseMinutesPerLeg: Number(getValue('timings.baseMinutesPerLeg')),
        doubleInMasterInSurchargeMinutes: Number(getValue('timings.doubleInMasterInSurchargeMinutes')),
        doubleOutMasterOutSurchargeMinutes: Number(getValue('timings.doubleOutMasterOutSurchargeMinutes')),
        additionalMinutesPer200Points: Number(getValue('timings.additionalMinutesPer200Points'))
      }
    };
  };
  const saveSettings = async (payload, successMessage) => {
    try {
      const result = await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      state.generalSettings = result.data;
      showNotice(successMessage, 'success');
    } catch (error) {
      showNotice(error.message, 'error');
    }
  };

  rulesForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await saveSettings(getRuleSettings(), 'Die Regeln wurden gespeichert.');
  });
  timingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await saveSettings(getTimingSettings(), 'Die Spielzeiten wurden gespeichert.');
  });
  const clientTimeoutsForm = root.querySelector('#generalClientTimeoutsForm');
  clientTimeoutsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const offlineMinutes = Number(clientTimeoutsForm.querySelector('[data-setting="clientTimeouts.offlineMinutes"]').value);
    const reservationMinutes = Number(clientTimeoutsForm.querySelector('[data-setting="clientTimeouts.reservationMinutes"]').value);
    if (offlineMinutes >= reservationMinutes) {
      showNotice('Die Board-Freigabe muss später als die Timeout-Anzeige erfolgen.', 'error');
      return;
    }
    await saveSettings({
      ...state.generalSettings,
      clientTimeouts: { offlineMinutes, reservationMinutes }
    }, 'Die Client-Timeouts wurden gespeichert.');
  });
  const broadcastingForm = root.querySelector('#generalBroadcastingForm');
  broadcastingForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const slideDurationSeconds = Number(broadcastingForm.querySelector('[data-setting="broadcasting.slideDurationSeconds"]').value);
    await saveSettings({
      ...state.generalSettings,
      broadcasting: { slideDurationSeconds }
    }, 'Die Anzeigedauer wurde gespeichert.');
  });

  root.querySelector('#cleanupLocalDatabaseButton').addEventListener('click', async (event) => {
    if (!window.confirm(cleanupConfirmationMessage)) {
      return;
    }
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await apiRequest('/api/database/cleanup', {
        method: 'POST',
        body: JSON.stringify({ confirmed: true })
      });
      await loadData();
      const { deletedTournaments, deletedTeams, deletedPersons } = result.data;
      showNotice(`Bereinigung abgeschlossen: ${deletedTournaments} Turniere, ${deletedTeams} Teams und ${deletedPersons} Spieler gelöscht.`, 'success');
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector('#resetLocalDatabaseButton').addEventListener('click', async (event) => {
    if (!window.confirm(cleanupConfirmationMessage)
      || !window.confirm('Sicher? Du setzt damit die komplette Datenbank zurück.')) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await apiRequest('/api/database/reset', {
        method: 'POST',
        body: JSON.stringify({ confirmed: true, resetConfirmed: true })
      });
      window.location.reload();
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
}

function renderSettingsView(selectedPersonId = '') {
  const root = document.getElementById('generalSettingsContent');
  root.innerHTML = renderGeneralSettingsContent(selectedPersonId);
  bindGeneralSettingsForms(root);
}

async function loadSettingsView() {
  const root = document.getElementById('generalSettingsContent');
  root.innerHTML = '<div class="loading-state">Einstellungen werden geladen …</div>';
  try {
    const [settings, persons] = await Promise.all([
      apiRequest('/api/settings'),
      apiRequest('/api/persons')
    ]);
    state.generalSettings = settings.data;
    state.persons = persons.data;
    renderSettingsView();
  } catch (error) {
    console.error('Could not load general settings:', error);
    root.innerHTML = `
      <div class="surface settings-category" role="alert">
        <p>Die Einstellungen konnten nicht geladen werden: ${escapeHtml(error.message)}</p>
        <button class="button button-quiet" id="retrySettingsLoadButton" type="button">Erneut versuchen</button>
      </div>
    `;
    root.querySelector('#retrySettingsLoadButton').addEventListener('click', loadSettingsView);
  }
}

async function loadGeneralSettings() {
  try {
    const result = await apiRequest('/api/settings');
    state.generalSettings = result.data;
    if (state.activeView === 3 && state.currentStep === 6) renderStep();
    else updateTournamentMetrics();
  } catch (error) {
    console.error('Could not load general settings:', error);
    showNotice(`Die allgemeinen Einstellungen konnten nicht geladen werden: ${error.message}`, 'error');
  }
}

function hideNotice() {
  noticeElement.className = 'notice alert alert-info';
}

function renderStepNavigation() {
  stepNavigationElement.innerHTML = sectionDefinitions.map((section) => `
    <button class="step-nav-button" type="button" data-view="${section.id}" aria-label="${escapeHtml(section.short)}" title="${escapeHtml(section.short)}" aria-current="${state.currentStep === section.id ? 'step' : 'false'}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${section.icon}</svg>
      <span class="step-nav-label">${escapeHtml(section.short)}</span>
    </button>
  `).join('');
}

function stepHeading(section) {
  return `<div class="step-heading"><h1 id="viewTitle-${section.id}">${escapeHtml(section.title)}</h1><p>${escapeHtml(section.description)}</p></div>`;
}

function renderTournamentRow(tournament) {
  const winner = tournament.status === 'finished'
    ? `<span class="row-value row-winner"><span class="row-label">Sieger</span>${escapeHtml(tournament.winner_name || 'noch nicht festgelegt')}</span>`
    : '<span class="row-winner"></span>';
  return `
    <article class="tournament-row">
      <strong class="tournament-name">${escapeHtml(tournament.name)}</strong>
      <span class="row-value row-date"><span class="row-label">Datum</span>${escapeHtml(formatDate(tournament.tournament_date))}</span>
      ${winner}
      <span class="row-status"><span class="row-label">Status</span><span class="status-pill ${statusClass(tournament.status)}">${escapeHtml(statusLabel(tournament.status))}</span></span>
      <button class="row-open" type="button" data-open-tournament="${escapeHtml(tournament.id)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
        öffnen
      </button>
    </article>`;
}

function renderTournaments() {
  const running = state.tournaments.filter((item) => item.status === 'running').length;
  const finished = state.tournaments.filter((item) => item.status === 'finished').length;
  document.getElementById('tournamentCount').textContent = String(state.tournaments.length).padStart(2, '0');
  document.getElementById('runningCount').textContent = String(running).padStart(2, '0');
  document.getElementById('finishedCount').textContent = String(finished).padStart(2, '0');

  const list = document.getElementById('tournamentsList');
  if (!state.tournaments.length) {
    list.innerHTML = document.getElementById('tournamentEmptyTemplate').innerHTML;
    return;
  }
  const statusOrder = { running: 0, open: 1, draft: 1, finished: 2 };
  const sortedTournaments = [...state.tournaments].sort((left, right) => {
    const statusDifference = (statusOrder[left.status] ?? 3) - (statusOrder[right.status] ?? 3);
    if (statusDifference !== 0) return statusDifference;

    const leftDate = left.tournament_date || '';
    const rightDate = right.tournament_date || '';
    if (!leftDate) return rightDate ? 1 : 0;
    if (!rightDate) return -1;
    return leftDate.localeCompare(rightDate);
  });
  list.innerHTML = sortedTournaments.map(renderTournamentRow).join('');
}

function renderEntryTiles() {
  const entries = currentTournamentEntries();
  const { primaryColor, secondaryColor } = avatarThemeColors();
  if (!entries.length) return '<div class="table-empty">Für dieses Turnier sind noch keine Teilnehmer eingetragen.</div>';
  const tiles = entries.map((entry) => {
    let name;
    let type;
    let avatar;
    if (entry.person) {
      const person = entry.person;
      name = `${person.firstName} ${person.lastName}${person.nickname ? ` (${person.nickname})` : ''}`;
      type = 'Einzel';
      avatar = window.Avatar.playerUrl(person.nickname || person.firstName, {
        size: 44,
        gender: person.gender,
        letters: 1,
        color: primaryColor
      });
    } else if (entry.team) {
      name = entry.team.name;
      type = 'Team';
      avatar = window.Avatar.teamUrl(entry.team.members, {
        size: 44,
        layout: 'stack',
        letters: 1,
        primaryColor,
        secondaryColor
      });
    } else if (entry.person_id) {
      const person = state.persons.find((item) => item.id === entry.person_id);
      const firstName = person?.first_name || entry.person_first_name || '';
      const lastName = person?.last_name || entry.person_last_name || '';
      name = `${firstName} ${lastName}${person?.nickname ? ` (${person.nickname})` : ''}`.trim();
      type = 'Einzel';
      avatar = window.Avatar.playerUrl(person?.nickname || firstName, {
        size: 44,
        gender: person?.gender,
        letters: 1,
        color: primaryColor
      });
    } else {
      const team = state.teams.find((item) => item.id === entry.team_id);
      name = team?.name || entry.team_name || 'Team';
      type = 'Team';
      const members = team
        ? [team.member_low_person_id, team.member_high_person_id].map((id, index) => {
          const person = state.persons.find((item) => item.id === id);
          const firstName = person?.first_name || team[`${index === 0 ? 'low' : 'high'}_first_name`] || '';
          const lastName = person?.last_name || team[`${index === 0 ? 'low' : 'high'}_last_name`] || '';
          return { name: person?.nickname || `${firstName} ${lastName}`.trim(), gender: person?.gender };
        })
        : [{ name: name, gender: null }, { name: name, gender: null }];
      avatar = window.Avatar.teamUrl(members, {
        size: 44,
        layout: 'stack',
        letters: 1,
        primaryColor,
        secondaryColor
      });
    }
    return `<article class="participant-tile">
      <img class="participant-tile-avatar${type === 'Team' ? ' is-team' : ''}" src="${avatar}" alt="" aria-hidden="true">
      <div class="participant-tile-copy"><strong>${escapeHtml(name)}</strong></div>
      <button class="participant-tile-remove" type="button" data-entry-delete="${escapeHtml(entry.id)}" aria-label="${escapeHtml(name)} entfernen" title="Vom Turnier entfernen">x</button>
    </article>`;
  }).join('');
  return `<div class="participant-tiles">${tiles}</div>`;
}

function currentTournamentParticipants() {
  const participants = new Map();
  currentTournamentEntries().forEach((entry) => {
    (entry.members || []).forEach((member) => participants.set(member.person_id, member));
  });
  return [...participants.values()].sort((left, right) =>
    `${left.first_name} ${left.last_name}`.localeCompare(`${right.first_name} ${right.last_name}`, 'de')
  );
}

function renderParticipationFeeBadge(person) {
  const paid = person.participation_fee_paid === true;
  const icon = paid
    ? '<rect width="20" height="12" x="2" y="6" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" /><path d="m16 19 2 2 4-4" />'
    : '<rect width="20" height="12" x="2" y="6" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" />';
  return `<button class="draw-player-badge participation-fee-badge${paid ? ' is-paid' : ''}" type="button" data-participation-fee-person="${escapeHtml(person.person_id)}" data-paid="${paid}" aria-pressed="${paid}" aria-label="${paid ? 'Teilnahmegebühr bezahlt' : 'Teilnahmegebühr noch offen'}: ${escapeHtml(`${person.first_name} ${person.last_name}`)}" title="${paid ? 'Als nicht bezahlt markieren' : 'Als bezahlt markieren'}">
    <span>${escapeHtml(`${person.first_name} ${person.last_name}`)}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>
  </button>`;
}

function renderParticipationFeeSection() {
  const enabled = state.participationFeeEnabled;
  const participants = currentTournamentParticipants();
  return `<article class="surface-inset form-section participation-fee-card${enabled ? ' is-enabled' : ''}">
    <div class="form-section-header">
      <div><h2>Teilnahmegebühr</h2></div>
      <label class="toggle" aria-label="Teilnahmegebühr aktivieren">
        <input id="participationFeeEnabled" type="checkbox"${enabled ? ' checked' : ''}${state.currentTournamentId ? '' : ' disabled'}>
        <span class="toggle-track"></span>
      </label>
    </div>
    ${enabled ? `<div class="participation-fee-badges">
      ${participants.length
    ? participants.map(renderParticipationFeeBadge).join('')
    : '<span class="table-empty">Für dieses Turnier sind noch keine Teilnehmer eingetragen.</span>'}
    </div>` : ''}
  </article>`;
}

function bindParticipationFeeActions(card) {
  if (!card) return;
  const toggle = card.querySelector('#participationFeeEnabled');
  toggle?.addEventListener('change', async () => {
    const tournamentId = state.currentTournamentId;
    toggle.disabled = true;
    try {
      const result = await apiRequest(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/participation-fee`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled: toggle.checked })
        }
      );
      const tournament = state.tournaments.find((item) => item.id === tournamentId);
      if (tournament) tournament.participation_fee_enabled = result.data.participation_fee_enabled;
      if (state.currentTournamentId !== tournamentId) return;
      state.participationFeeEnabled = result.data.participation_fee_enabled;
      if (state.currentStep === 7) {
        renderStep();
        return;
      }
      if (state.currentStep !== 4 || !card.isConnected) return;
      const template = document.createElement('template');
      template.innerHTML = renderParticipationFeeSection();
      const updatedCard = template.content.firstElementChild;
      card.replaceWith(updatedCard);
      bindParticipationFeeActions(updatedCard);
    } catch (error) {
      if (state.currentTournamentId === tournamentId) {
        toggle.checked = state.participationFeeEnabled;
        toggle.disabled = false;
      }
      showNotice(error.message, 'error');
    }
  });

  card.addEventListener('click', async (event) => {
    const badge = event.target.closest('[data-participation-fee-person]');
    if (!badge || !card.contains(badge)) return;
    const tournamentId = state.currentTournamentId;
    const personId = badge.dataset.participationFeePerson;
    const paid = badge.dataset.paid !== 'true';
    badge.disabled = true;
    try {
      await apiRequest(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/participants/${encodeURIComponent(personId)}/fee`,
        {
          method: 'PATCH',
          body: JSON.stringify({ paid })
        }
      );
      state.entries.filter((entry) => entry.tournament_id === tournamentId).forEach((entry) => {
        const member = entry.members?.find((person) => person.person_id === personId);
        if (member) member.participation_fee_paid = paid;
      });
      if (state.currentTournamentId !== tournamentId) return;
      if (state.currentStep === 7) {
        renderStep();
        return;
      }
      if (state.currentStep !== 4 || !card.isConnected) return;
      const participant = currentTournamentParticipants().find((person) => person.person_id === personId);
      if (participant) badge.outerHTML = renderParticipationFeeBadge(participant);
    } catch (error) {
      if (state.currentTournamentId === tournamentId) badge.disabled = false;
      showNotice(error.message, 'error');
    }
  });
}

function drawEntryBadge(entry) {
  const currentEntry = state.entries.find((item) => item.id === entry.id) || entry;
  const unpaid = state.participationFeeEnabled
    && currentEntry.members?.some((member) => member.participation_fee_paid !== true);
  return `<span class="draw-player-badge${unpaid ? ' is-disqualified' : ''}">${escapeHtml(drawEntryLabel(entry))}</span>`;
}

function tournamentTeamMemberIds() {
  const teamIds = new Set(currentTournamentEntries().map((entry) => entry.team_id).filter(Boolean));
  return new Set(state.teams
    .filter((team) => teamIds.has(team.id))
    .flatMap((team) => [team.member_low_person_id, team.member_high_person_id]));
}

function personOption(person) {
  const label = `${person.first_name} ${person.last_name}${person.nickname ? ` (${person.nickname})` : ''}`;
  return `<option value="${escapeHtml(person.id)}">${escapeHtml(label)}</option>`;
}

function optionsForUnregisteredParticipants() {
  const registeredIds = new Set(currentTournamentEntries().map((entry) => entry.person_id).filter(Boolean));
  const teamMemberIds = tournamentTeamMemberIds();
  return state.persons
    .filter((person) => !registeredIds.has(person.id) && !teamMemberIds.has(person.id))
    .map(personOption)
    .join('');
}

function optionsForTeamPartners(participantId) {
  const teamMemberIds = tournamentTeamMemberIds();
  return state.persons
    .filter((person) => person.id !== participantId && !teamMemberIds.has(person.id))
    .map(personOption)
    .join('');
}

function teamForPersonPair(firstPersonId, secondPersonId) {
  if (!firstPersonId || !secondPersonId) return null;
  const [memberLowId, memberHighId] = [firstPersonId, secondPersonId].sort();
  return state.teams.find((team) =>
    team.member_low_person_id === memberLowId && team.member_high_person_id === memberHighId
  ) || null;
}

function renderParticipantsStep(section) {
  return `${stepHeading(section)}
    <div class="form-section surface-inset">
      <div class="form-section-header"><div><h2>Teilnehmer auswählen oder anlegen</h2></div></div>
      <form id="personForm" class="inline-form person-form">
        <div class="field"><label for="participantChoice">Teilnehmer auswählen</label><select id="participantChoice" name="participantChoice" required><option value="" selected> </option><option value="new">Teilnehmer anlegen</option>${optionsForUnregisteredParticipants()}</select></div>
        <div class="field participant-preview-field" hidden>
          <!--span class="field-label"></span-->
          <div class="participant-preview" aria-live="polite">
            <img id="participantPreviewAvatar" src="/logo-mark.svg?v=2" alt="">
            <span id="participantPreviewName"> </span>
          </div>
        </div>
        <div class="field person-first-name" hidden><label for="firstName">Vorname</label><input id="firstName" name="firstName" autocomplete="given-name"></div>
        <div class="field person-last-name" hidden><label for="lastName">Nachname</label><input id="lastName" name="lastName" autocomplete="family-name"></div>
        <div class="field person-nickname" hidden><label for="nickname">Spitzname <span class="muted">(optional)</span></label><input id="nickname" name="nickname"></div>
        <div class="field person-gender" hidden><label for="gender">Geschlecht</label><select id="gender" name="gender"><option value="m">Männlich</option><option value="w">Weiblich</option></select></div>
        <div class="field person-image" hidden>
          <span class="field-label">Avatar</span>
          <div class="person-avatar-control">
            <img id="personAvatar" src="/logo-mark.svg?v=2" alt="Geschlechtsspezifischer Standardavatar">
            <button class="logo-upload-control" type="button" disabled>Avatar ändern</button>
          </div>
        </div>
        <div class="field person-team" hidden><label for="joinTeam">Team bilden</label><span class="field-hint" id="teamPartnerHint">Bilde ein Team mit einem bestehenden Teilnehmer.</span><select id="joinTeam" name="joinTeam" aria-describedby="teamPartnerHint"><option value="" selected> </option></select></div>
        <div class="field person-team-name" hidden><label for="newTeamName">Teamname</label><input id="newTeamName" name="newTeamName"></div>
        <div class="field team-preview-field" hidden>
          <!--span class="field-label"></span-->
          <div class="participant-preview">
            <img id="teamPreviewAvatar" src="/logo-mark.svg?v=2" alt="">
            <span id="teamPreviewName"> </span>
          </div>
        </div>
        <div class="form-actions field full-width" hidden><button class="button button-primary" type="submit">zum Turnier hinzufügen</button></div>
      </form>
    </div>
    <div class="surface-inset form-section">
      <div class="form-section-header"><div><h2>Turnierteilnehmer <span class="muted" id="entriesCount">(${currentTournamentEntries().length})</span></h2></div></div>
      <div id="entriesList">${renderEntryTiles()}</div>
    </div>
    ${renderParticipationFeeSection()}`;
}

function renderBasicsStep(section) {
  const today = new Date();
  const defaultDate = state.currentTournamentDate || [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')
  ].join('-');
  const submitLabel = state.currentTournamentId ? 'Änderungen speichern' : 'Turnier anlegen';
  return `${stepHeading(section)}
    <div class="surface-inset form-section">
      <div class="form-section-header"><div><h2>Turnierdetails</h2><p class="subtle-copy">Diese Angaben kannst du später jederzeit anpassen.</p></div></div>
      <form id="tournamentForm" class="form-grid tournament-form">
        <div class="field tournament-name"><label for="tournamentName">Turniername</label><input id="tournamentName" name="name" placeholder="z. B. Sommer Open 2026" required value="${escapeHtml(state.currentTournamentId ? state.currentTournamentName : '')}"></div>
        <div class="field tournament-date"><label for="tournamentDate">Datum</label><input id="tournamentDate" name="tournamentDate" type="date" value="${defaultDate}"></div>
        <div class="field logo-field">
          <span class="field-label">Turnierlogo</span>
          <div class="logo-upload-card">
            <img src="/logo-icon.svg?v=2" alt="" aria-hidden="true">
            <button class="logo-upload-control" type="button" disabled>Logo ändern</button>
          </div>
        </div>
        <div class="tournament-actions"><div class="form-actions"><button class="button button-primary" type="submit"${state.currentTournamentId ? ' disabled' : ''}>${submitLabel}</button></div></div>
      </form>
    </div>`;
}

function selectOptions(values, selected) {
  return values.map((value) => `<option${value === selected ? ' selected' : ''}>${escapeHtml(value)}</option>`).join('');
}

function compactSelect(id, label, options, selected = options[0], legacyId) {
  const value = Object.hasOwn(state.configuration, id)
    ? state.configuration[id]
    : legacyId && Object.hasOwn(state.configuration, legacyId)
      ? state.configuration[legacyId]
      : selected;
  return `<div class="compact-field"><label for="${id}">${label}</label><select id="${id}" data-config>${selectOptions(options, value)}</select></div>`;
}

function radioOptions(name, label, options, selected, legacyName) {
  const value = Object.hasOwn(state.configuration, name)
    ? state.configuration[name]
    : legacyName && Object.hasOwn(state.configuration, legacyName)
      ? state.configuration[legacyName]
      : selected;
  return `<fieldset class="radio-field">
    <legend>${label}</legend>
    <div class="radio-options">${options.map((option, index) => {
      const id = `${name}-${index}`;
      return `<label for="${id}"><input id="${id}" name="${name}" type="radio" value="${escapeHtml(option)}" data-config${option === value ? ' checked' : ''}><span>${escapeHtml(option)}</span></label>`;
    }).join('')}</div>
  </fieldset>`;
}

function renderModeStep(section) {
  const participantCount = currentTournamentEntries().length;
  const maxGroups = maxGroupCount(participantCount);
  const maxQualifierCount = largestQualifierPower(participantCount);
  const configuredQualifierCount = Number(state.configuration.qualifierCount ?? Math.max(4, maxQualifierCount));
  const qualifierCount = maxQualifierCount >= 4
    ? largestQualifierPower(Math.min(configuredQualifierCount, maxQualifierCount)) || 4
    : 4;
  state.configuration.qualifierCount = String(qualifierCount);
  const groupNumberInput = (id, label, value, max) => `
    <div class="field">
      <label for="${id}">${label}</label>
      <input id="${id}" type="number" min="1" ${max ? `max="${max}"` : ''} step="1" value="${escapeHtml(value)}" data-config>
    </div>`;
  return `${stepHeading(section)}
    <div class="mode-card-grid">
      <article class="surface-inset">
        <div class="form-section-header phase-card-header">
          <div><h2>Gruppenphase</h2></div>
          <div class="phase-card-tools">
            <button class="icon-button phase-reset-button" type="button" data-reset-group aria-label="Gruppenphase zurücksetzen" title="Standardwerte wiederherstellen">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" /><path d="M3 3v5h5" /></svg>
            </button>
            <label class="toggle" aria-label="Gruppenphase aktivieren"><input id="groupPhaseEnabled" type="checkbox" data-config checked><span class="toggle-track"></span></label>
          </div>
        </div>
        <div class="group-settings">
          ${groupNumberInput('groupCount', 'Gruppen', currentGroupCount(), maxGroups)}
          ${groupNumberInput('gamesPerPair', 'Spiele gegeneinander', state.configuration.gamesPerPair ?? 1)}
          <div class="field" id="qualifierCountField">
            <label for="qualifierCount">Qualifikanten für Endrunde</label>
            <input id="qualifierCount" type="number" min="4" max="${Math.max(maxQualifierCount, 4)}" step="1" value="${qualifierCount}" data-config${maxQualifierCount < 4 || state.configuration.placementPhaseEnabled === false ? ' disabled' : ''}>
          </div>
        </div>
      </article>
      <article class="surface-inset">
        <div class="form-section-header phase-card-header"><div><h2>Endrunde</h2></div><label class="toggle" aria-label="Endrunde aktivieren"><input id="placementPhaseEnabled" type="checkbox" data-config checked><span class="toggle-track"></span></label></div>
        <div class="option-row"><div class="option-copy"><strong>Zusätzliche Platzierungsspiele</strong><span>Platzierungsspiele nach dem Ausscheiden in der Endrunde.</span></div><label class="toggle"><input id="placementGames" type="checkbox" data-config><span class="toggle-track"></span></label></div>
      </article>
      <article class="surface-inset">
        <div class="form-section-header phase-card-header"><div><h2>Lucky Losers</h2><p class="subtle-copy">Separate Platzierungsspiele für diejenigen, die sich nicht für die Endrunde qualifiziert haben.</p></div><label class="toggle" aria-label="Lucky Losers aktivieren"><input id="luckyLosers" type="checkbox" data-config checked><span class="toggle-track"></span></label></div>
      </article>
    </div>
    `;
}

function largestQualifierPower(participantCount) {
  let power = 0;
  for (let candidate = 4; candidate <= participantCount; candidate *= 2) {
    power = candidate;
  }
  return power;
}

function normalizeQualifierCount(value, maximum, previousValue) {
  const maxPower = largestQualifierPower(maximum);
  if (maxPower < 4) return 4;

  const choices = [];
  for (let candidate = 4; candidate <= maxPower; candidate *= 2) {
    choices.push(candidate);
  }
  const boundedValue = Math.min(maxPower, Math.max(4, Number.isFinite(value) ? value : previousValue));

  if (boundedValue > previousValue) {
    return choices.find((candidate) => candidate >= boundedValue) || maxPower;
  }
  if (boundedValue < previousValue) {
    return [...choices].reverse().find((candidate) => candidate <= boundedValue) || 4;
  }
  return choices.reduce((closest, candidate) =>
    Math.abs(candidate - boundedValue) < Math.abs(closest - boundedValue) ? candidate : closest
  );
}

function syncPhaseDependencies() {
  const root = stepContentElement;
  const groupEnabled = Boolean(state.configuration.groupPhaseEnabled
    ?? root.querySelector('#groupPhaseEnabled')?.checked
    ?? true);
  const placementEnabled = Boolean(state.configuration.placementPhaseEnabled
    ?? root.querySelector('#placementPhaseEnabled')?.checked
    ?? true);
  const participantCount = currentTournamentEntries().length;
  const qualifierCount = Number(state.configuration.qualifierCount) || 4;
  const disableLuckyLosers = !groupEnabled || participantCount - qualifierCount <= 1;
  const luckyToggle = root.querySelector('#luckyLosers');

  if (disableLuckyLosers) {
    state.configuration.luckyLosers = false;
    if (luckyToggle) luckyToggle.checked = false;
  }
  if (luckyToggle) luckyToggle.disabled = disableLuckyLosers;

  const qualifierInput = root.querySelector('#qualifierCount');
  if (qualifierInput) qualifierInput.disabled = !placementEnabled || participantCount < 4;

  root.querySelectorAll('.group-settings input').forEach((input) => {
    input.readOnly = !groupEnabled;
  });
  const groupReset = root.querySelector('[data-reset-group]');
  if (groupReset) groupReset.disabled = !groupEnabled;

  const placementGamesToggle = root.querySelector('#placementGames');
  if (placementGamesToggle) placementGamesToggle.disabled = !placementEnabled;

  const rulePhases = {
    group: groupEnabled,
    placement: placementEnabled,
    lucky: !disableLuckyLosers && Boolean(state.configuration.luckyLosers ?? true)
  };
  root.querySelectorAll('[data-rule-phase]').forEach((card) => {
    card.hidden = !rulePhases[card.dataset.rulePhase];
  });
  const endRoundEntryCount = groupEnabled ? qualifierCount : participantCount;
  root.querySelectorAll('[data-min-qualifiers], [data-exact-qualifiers], [data-additional-placement-games]').forEach((card) => {
    const minQualifiers = Number(card.dataset.minQualifiers);
    const exactQualifiers = Number(card.dataset.exactQualifiers);
    const meetsMinimum = !card.hasAttribute('data-min-qualifiers') || endRoundEntryCount >= minQualifiers;
    const matchesExact = !card.hasAttribute('data-exact-qualifiers') || endRoundEntryCount === exactQualifiers;
    const needsPlacementGames = !card.hasAttribute('data-additional-placement-games')
      || Boolean(state.configuration.placementGames);
    card.hidden = !(meetsMinimum && matchesExact && needsPlacementGames);
  });
}

function generalSettingsKeyForPhase(name, rulePhase) {
  if (rulePhase === 'group') return 'groupPhase';
  if (rulePhase === 'lucky') return 'luckyLosers';
  if (name === 'Halbfinale') return 'endRoundSemifinal';
  if (name === 'Finale') return 'endRoundFinal';
  return 'endRound';
}

function getConfiguredRulePreset(settingsKey, phaseKey) {
  const preset = state.generalSettings.rules[settingsKey];
  const legacySuffix = { group: '0', lucky: '2', 'round-1': '1' }[phaseKey];
  const getValue = (field, fallback) => {
    const key = `${field}-${phaseKey}`;
    if (Object.hasOwn(state.configuration, key)) return state.configuration[key];
    const legacyKey = legacySuffix ? `${field}-${legacySuffix}` : null;
    if (legacyKey && Object.hasOwn(state.configuration, legacyKey)) return state.configuration[legacyKey];
    return fallback;
  };
  const inputRuleValues = {
    'Single In': 'single_in',
    'Double In': 'double_in',
    'Master In': 'master_in',
    'Single Out': 'single_out',
    'Double Out': 'double_out',
    'Master Out': 'master_out',
    'no Bull-Off': 'no_bullout',
    classic: 'classic',
    PDC: 'pdc'
  };
  const startRule = getValue('in', preset.startRule);
  const checkoutRule = getValue('out', preset.checkoutRule);
  const bullOutRule = getValue('bull', preset.bullOutRule);
  return {
    startingScore: Number(getValue('start', preset.startingScore)),
    setsToWin: Number(getValue('sets', preset.setsToWin)),
    legsToWin: Number(getValue('legs', preset.legsToWin)),
    startRule: inputRuleValues[startRule] || startRule,
    checkoutRule: inputRuleValues[checkoutRule] || checkoutRule,
    bullOutRule: inputRuleValues[bullOutRule] || bullOutRule
  };
}

function placementBracketRuleCounts(entryCount, placementGames) {
  if (!Number.isSafeInteger(entryCount) || entryCount < 2) return {};
  const matches = [];
  addPlacementBracket(
    matches,
    'Endrunde',
    Array.from({ length: entryCount }, (_item, index) => `Teilnehmer ${index + 1}`),
    placementGames
  );
  return matches.reduce((counts, match) => {
    const roundKey = match.ruleKey;
    counts[roundKey] = (counts[roundKey] || 0) + 1;
    return counts;
  }, {});
}

function estimateMatchDurationMinutes(preset, timings) {
  const maxLegs = (2 * preset.setsToWin - 1) * (2 * preset.legsToWin - 1);
  const countedLegs = Math.max(0, maxLegs - 1);
  const scoreSurcharge = Math.ceil(Math.max(0, preset.startingScore - 301) / 200)
    * timings.additionalMinutesPer200Points;
  const startSurcharge = preset.startRule === 'single_in' ? 0 : timings.doubleInMasterInSurchargeMinutes;
  const checkoutSurcharge = preset.checkoutRule === 'single_out' ? 0 : timings.doubleOutMasterOutSurchargeMinutes;
  return countedLegs * (
    timings.baseMinutesPerLeg + scoreSurcharge + startSurcharge + checkoutSurcharge
  );
}

function roundDurationMinutes(minutes, boardCount) {
  if (!Number.isFinite(minutes) || !Number.isFinite(boardCount) || boardCount < 1) return null;
  return Math.round(minutes / boardCount / 10) * 10;
}

function estimateDurationMinutes(gameCount, preset, boardCount, timings) {
  if (!Number.isFinite(gameCount) || gameCount < 0) return null;
  if (gameCount === 0) return 0;
  return roundDurationMinutes(gameCount * estimateMatchDurationMinutes(preset, timings), boardCount);
}

function estimatePlacementDurationMinutes(entryCount, placementGames, boardCount, timings) {
  if (!Number.isSafeInteger(entryCount) || entryCount < 0) return null;
  const ruleCounts = placementBracketRuleCounts(entryCount, placementGames);
  if (Object.keys(ruleCounts).length === 0) return 0;
  const minutes = Object.entries(ruleCounts).reduce((total, [roundKey, gameCount]) => {
    const settingsKey = roundKey === 'round-5'
      ? 'endRoundSemifinal'
      : roundKey === 'round-6'
        ? 'endRoundFinal'
        : 'endRound';
    const preset = getConfiguredRulePreset(settingsKey, roundKey);
    return total + gameCount * estimateMatchDurationMinutes(preset, timings);
  }, 0);
  return roundDurationMinutes(minutes, boardCount);
}

function formatDurationMinutes(minutes) {
  if (minutes === null) return '–';
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

function renderRulesStep(section) {
  const placementRounds = [
    { name: '256er-Runde', key: 'round-256', minQualifiers: 129 },
    { name: '128er-Runde', key: 'round-128', minQualifiers: 65 },
    { name: '1. Runde', key: 'round-1', minQualifiers: 33, legacyKey: '1' },
    { name: '2. Runde', key: 'round-2', minQualifiers: 17 },
    { name: '3. Runde', key: 'round-3', minQualifiers: 9 },
    { name: 'Viertelfinale', key: 'round-4', minQualifiers: 5 },
    { name: 'Halbfinale', key: 'round-5' },
    { name: 'Finale', key: 'round-6' },
    { name: 'Platzierungsspiele', key: 'round-7', additionalPlacementGames: true }
  ];
  const phases = [
    { name: 'Gruppenphase', key: 'group', legacyKey: '0', includeRanking: true, rulePhase: 'group' },
    { name: 'Lucky Losers', key: 'lucky', legacyKey: '2', rulePhase: 'lucky' }
  ];
  const ruleLabels = {
    single_in: 'Single In',
    double_in: 'Double In',
    master_in: 'Master In',
    single_out: 'Single Out',
    double_out: 'Double Out',
    master_out: 'Master Out',
    no_bullout: 'no Bull-Off',
    classic: 'classic',
    pdc: 'PDC'
  };
  const renderPhaseCard = ({ name, key, legacyKey, includeRanking, rulePhase, minQualifiers, exactQualifiers, additionalPlacementGames }) => {
    const configId = (field) => `${field}-${key}`;
    const legacyId = (field) => legacyKey ? `${field}-${legacyKey}` : undefined;
    const preset = getConfiguredRulePreset(generalSettingsKeyForPhase(name, rulePhase), key);
    const defaults = {
      start: String(preset.startingScore),
      sets: String(preset.setsToWin),
      legs: String(preset.legsToWin),
      in: ruleLabels[preset.startRule],
      out: ruleLabels[preset.checkoutRule],
      bull: ruleLabels[preset.bullOutRule]
    };
    const visibilityAttributes = [
      `data-rule-key="${key}"`,
      rulePhase ? `data-rule-phase="${rulePhase}"` : '',
      minQualifiers ? `data-min-qualifiers="${minQualifiers}"` : '',
      exactQualifiers ? `data-exact-qualifiers="${exactQualifiers}"` : '',
      additionalPlacementGames ? 'data-additional-placement-games' : ''
    ].filter(Boolean).join(' ');
    return `
    <article class="phase-card" ${visibilityAttributes}>
      <div class="phase-title"><strong>${name}</strong></div>
      <div class="phase-controls">
        ${compactSelect(configId('start'), 'Start', ['301', '501', '701', '901'], defaults.start, legacyId('start'))}
        ${compactSelect(configId('sets'), 'Sets · First to', ['1', '2', '3', '4'], defaults.sets, legacyId('sets'))}
        ${compactSelect(configId('legs'), 'Legs · First to', ['2', '3', '4', '5', '6'], defaults.legs, legacyId('legs'))}
        ${radioOptions(configId('in'), 'Check In', ['Single In', 'Double In', 'Master In'], defaults.in, legacyId('in'))}
        ${radioOptions(configId('out'), 'Check Out', ['Single Out', 'Double Out', 'Master Out'], defaults.out, legacyId('out'))}
        ${radioOptions(configId('bull'), 'Bull-Off', ['no Bull-Off', 'classic', 'PDC'], defaults.bull, legacyId('bull'))}
      </div>
      ${includeRanking ? `
        <div class="group-scoring">
          <div class="form-section-header"><div><h3>Wertung der Gruppen</h3><p class="subtle-copy">Die Gruppenplatzierung richtet sich nach gewonnenen Sets, Legs und Average. Die folgenden Kriterien bestimmen die gruppenübergreifende Wertung.</p></div></div>
          <div class="summary-strip">
            ${[
              'Platzierung',
              'Siege',
              'Leg-Differenz',
              '3-Dart-Average'
            ].map((label, index) => {
              const criterion = state.generalSettings.rules.groupRanking[index];
              const selected = Object.hasOwn(state.configuration, `groupRanking-${index}`)
                ? state.configuration[`groupRanking-${index}`]
                : rankingOptionLabels[criterion];
              return `
              <div class="compact-field">
                <label for="groupRanking-${index}">${index + 1}. Kriterium</label>
                <select id="groupRanking-${index}" data-config>${selectOptions(['', 'Platzierung', 'Siege', 'Leg-Differenz', '3-Dart-Average'], selected)}</select>
              </div>
            `;
            }).join('')}
          </div>
          <div class="alert alert-error group-ranking-error" id="groupRankingError" role="alert" hidden><strong>Fehler:</strong> Kriterien dürfen nur einmal vorkommen und müssen nacheinander definiert sein.</div>
          <div class="alert alert-info info-banner"><strong>Info:</strong> Bleibt ein Gleichstand um einen Qualifikationsplatz bestehen, entscheiden zusätzliche Spiele.</div>
        </div>
      ` : ''}
    </article>
  `;
  };
  const [groupCard, luckyCard] = phases.map(renderPhaseCard);
  const placementCard = `
    <article class="phase-card placement-phase-card" data-rule-phase="placement">
      <div class="phase-title"><strong>Endrunde</strong></div>
      <div class="placement-rounds">
        ${placementRounds.map(renderPhaseCard).join('')}
      </div>
    </article>
  `;
  return `${stepHeading(section)}
    <div class="alert alert-info info-banner"><strong>Info:</strong> Regeln lassen sich anpassen, solange die jeweilige Phase noch nicht begonnen hat.</div>
    <div class="phase-card-grid" data-rules-grid>${groupCard}${placementCard}${luckyCard}</div>`;
}

function currentTournamentEntries() {
  return state.entries.filter((entry) => entry.tournament_id === state.currentTournamentId);
}

function defaultGroupCount(participantCount) {
  return Math.max(1, Math.floor(participantCount / 4));
}

// Every group needs at least two participants to have a game.
function maxGroupCount(participantCount) {
  return Math.max(1, Math.floor(participantCount / 2));
}

function resetPhaseDefaults(participantCount) {
  const qualifierCount = Math.max(4, largestQualifierPower(participantCount));
  Object.assign(state.configuration, {
    groupPhaseEnabled: true,
    groupCount: String(defaultGroupCount(participantCount)),
    gamesPerPair: '1',
    qualifierCount: String(qualifierCount),
    placementPhaseEnabled: participantCount >= 4,
    placementGames: true,
    luckyLosers: participantCount - qualifierCount > 1
  });
}

function resetTournamentRuleConfiguration() {
  Object.keys(state.configuration).forEach((key) => {
    if (/^(start|sets|legs|in|out|bull)-(group|lucky|round-\d+|0|1|2)$/.test(key)
      || /^groupRanking-\d+$/.test(key)) {
      delete state.configuration[key];
    }
  });
}

function currentGroupCount() {
  return Number(state.configuration.groupCount ?? defaultGroupCount(currentTournamentEntries().length));
}

function drawEntryLabel(entry) {
  if (entry.team) return entry.team.name;
  if (entry.person) return entry.person.nickname || entry.person.firstName || 'Teilnehmer';
  if (entry.team_id) {
    const team = state.teams.find((item) => item.id === entry.team_id);
    return team?.name || entry.team_name || 'Team';
  }
  if (entry.person_id) {
    const person = state.persons.find((item) => item.id === entry.person_id);
    return person?.nickname || person?.first_name || entry.person_first_name || 'Teilnehmer';
  }
  return entry.team_name || entry.person_first_name || 'Teilnehmer';
}

function hasDraw() {
  return state.drawGroups !== null || state.drawBracketEntries !== null;
}

function resetDraw() {
  state.drawGroups = null;
  state.drawBracketEntries = null;
  state.drawBracketSlots = null;
}

function drawSeedLabel(seed) {
  if (!seed) return 'Freilos';
  if (seed.type === 'group') return `${seed.place}. Gruppe ${groupLabel(seed.groupIndex)}`;
  if (seed.type === 'additional') return `Zusatz-Qualifikant ${seed.index}`;
  return `Lucky ${seed.index}`;
}

function seedRank(seed, highestGroupPlace) {
  if (seed.type === 'group') return seed.place;
  if (seed.type === 'additional') return highestGroupPlace + seed.index;
  return highestGroupPlace + 100 + seed.index;
}

function createSeededBracketSlots(seeds) {
  if (!seeds.length) return [];
  const groupSeeds = seeds.filter((seed) => seed.type === 'group');
  const highestGroupPlace = Math.max(0, ...groupSeeds.map((seed) => seed.place));
  const groupOrder = [...new Set(groupSeeds.map((seed) => seed.groupIndex))];
  for (let index = groupOrder.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [groupOrder[index], groupOrder[swapIndex]] = [groupOrder[swapIndex], groupOrder[index]];
  }
  const groupPriority = new Map(groupOrder.map((groupIndex, index) => [groupIndex, index]));
  const rankedSeeds = seeds.slice().sort((left, right) =>
    seedRank(left, highestGroupPlace) - seedRank(right, highestGroupPlace)
      || (groupPriority.get(left.groupIndex) ?? Number.MAX_SAFE_INTEGER)
        - (groupPriority.get(right.groupIndex) ?? Number.MAX_SAFE_INTEGER)
      || (left.index || 0) - (right.index || 0)
  );
  const bracketSize = nextBracketSize(seeds.length);
  const byeCount = bracketSize - seeds.length;
  const pairs = rankedSeeds.slice(0, byeCount).map((seed) => [seed, null]);
  const remaining = rankedSeeds.slice(byeCount);
  while (remaining.length) {
    const first = remaining.shift();
    let opponentIndex = remaining.length - 1;
    if (first.type === 'group') {
      let differentGroup = -1;
      for (let index = remaining.length - 1; index >= 0; index -= 1) {
        if (remaining[index].type !== 'group' || remaining[index].groupIndex !== first.groupIndex) {
          differentGroup = index;
          break;
        }
      }
      if (differentGroup >= 0) opponentIndex = differentGroup;
    }
    pairs.push([first, remaining.splice(opponentIndex, 1)[0]]);
  }

  const matchByGroupPlace = new Map();
  pairs.forEach((pair, matchIndex) => {
    pair.forEach((seed) => {
      if (seed?.type === 'group' && seed.place <= 2) {
        const key = `${seed.groupIndex}:${seed.place}`;
        matchByGroupPlace.set(key, matchIndex);
      }
    });
  });
  const graph = pairs.map(() => new Set());
  groupSeeds.forEach((seed) => {
    if (seed.place !== 1) return;
    const firstMatch = matchByGroupPlace.get(`${seed.groupIndex}:1`);
    const secondMatch = matchByGroupPlace.get(`${seed.groupIndex}:2`);
    if (firstMatch !== undefined && secondMatch !== undefined && firstMatch !== secondMatch) {
      graph[firstMatch].add(secondMatch);
      graph[secondMatch].add(firstMatch);
    }
  });
  const colors = Array(pairs.length).fill(-1);
  const components = [];
  let bipartite = true;
  for (let start = 0; start < pairs.length; start += 1) {
    if (colors[start] !== -1) continue;
    const component = [];
    const queue = [start];
    colors[start] = 0;
    while (queue.length) {
      const current = queue.shift();
      component.push(current);
      graph[current].forEach((neighbor) => {
        if (colors[neighbor] === -1) {
          colors[neighbor] = 1 - colors[current];
          queue.push(neighbor);
        } else if (colors[neighbor] === colors[current]) {
          bipartite = false;
        }
      });
    }
    components.push(component);
  }
  if (bipartite) {
    const halfSize = pairs.length / 2;
    let firstHalfCount = 0;
    components.forEach((component) => {
      const colorZeroCount = component.filter((index) => colors[index] === 0).length;
      const colorOneCount = component.length - colorZeroCount;
      const keepColors = Math.abs(firstHalfCount + colorZeroCount - halfSize)
        <= Math.abs(firstHalfCount + colorOneCount - halfSize);
      if (!keepColors) component.forEach((index) => { colors[index] = 1 - colors[index]; });
      firstHalfCount += keepColors ? colorZeroCount : colorOneCount;
    });
  } else {
    pairs.forEach((_pair, index) => { colors[index] = index % 2; });
  }
  const orderedPairs = [
    ...pairs.filter((_pair, index) => colors[index] === 0),
    ...pairs.filter((_pair, index) => colors[index] === 1)
  ];
  return orderedPairs.flat();
}

function createGroupBracketSlots(groups, qualifierCount, luckyLosers) {
  if (!groups.length || qualifierCount < 2) return { endRound: null, luckyLosers: null };
  const perGroup = Math.min(
    Math.floor(qualifierCount / groups.length),
    ...groups.map((group) => group.length)
  );
  const finalists = groups.flatMap((group, groupIndex) =>
    Array.from({ length: perGroup }, (_item, placeIndex) => ({
      type: 'group',
      groupIndex,
      place: placeIndex + 1
    }))
  );
  const additionalCount = qualifierCount - finalists.length;
  finalists.push(...Array.from({ length: additionalCount }, (_item, index) => ({
    type: 'additional',
    index: index + 1
  })));
  const luckyCount = groups.reduce((total, group) => total + group.length, 0) - qualifierCount;
  const luckySeeds = luckyLosers && luckyCount > 1
    ? Array.from({ length: luckyCount }, (_item, index) => ({ type: 'lucky', index: index + 1 }))
    : [];
  return {
    endRound: state.configuration.placementPhaseEnabled === true
      ? createSeededBracketSlots(finalists)
      : null,
    luckyLosers: luckySeeds.length ? createSeededBracketSlots(luckySeeds) : null
  };
}

function tournamentDrawPayload() {
  return {
    version: 1,
    configuration: {
      groupPhaseEnabled: state.configuration.groupPhaseEnabled !== false,
      groupCount: currentGroupCount(),
      gamesPerPair: Number(state.configuration.gamesPerPair) || 1,
      qualifierCount: Math.max(4, Number(state.configuration.qualifierCount) || 4),
      placementPhaseEnabled: state.configuration.placementPhaseEnabled === true,
      placementGames: state.configuration.placementGames === true,
      luckyLosers: state.configuration.luckyLosers === true
    },
    groups: state.drawGroups?.map((group) => group.map((entry) => entry.id)) ?? null,
    directBracketEntries: state.drawBracketEntries?.map((entry) => entry?.id ?? null) ?? null,
    brackets: state.drawBracketSlots || { endRound: null, luckyLosers: null }
  };
}

function restoreTournamentDraw(draw) {
  if (!draw || draw.version !== 1 || !draw.configuration
    || !draw.brackets || typeof draw.brackets !== 'object') {
    throw new Error('Die gespeicherte Auslosung hat ein ungültiges Format.');
  }
  const entriesById = new Map(currentTournamentEntries().map((entry) => [entry.id, entry]));
  const configuration = draw.configuration;
  let groups = null;
  let directBracketEntries = null;
  if (configuration.groupPhaseEnabled) {
    if (!Array.isArray(draw.groups) || draw.groups.length !== configuration.groupCount) {
      throw new Error('Die gespeicherten Gruppen sind ungültig.');
    }
    groups = draw.groups.map((group) => {
      if (!Array.isArray(group)) throw new Error('Eine gespeicherte Gruppe ist ungültig.');
      return group.map((entryId) => {
        const entry = entriesById.get(entryId);
        if (!entry) throw new Error('Die gespeicherte Auslosung passt nicht mehr zu den Turnierteilnehmern.');
        return entry;
      });
    });
    const assignedIds = groups.flatMap((group) => group.map((entry) => entry.id));
    if (assignedIds.length !== entriesById.size || new Set(assignedIds).size !== entriesById.size) {
      throw new Error('Die gespeicherte Gruppenzuteilung passt nicht mehr zu den Turnierteilnehmern.');
    }
    const qualifierCount = Math.min(entriesById.size, Number(configuration.qualifierCount));
    const luckyCount = entriesById.size - qualifierCount;
    if (configuration.placementPhaseEnabled
      && (!Array.isArray(draw.brackets.endRound)
        || draw.brackets.endRound.length !== nextBracketSize(qualifierCount))) {
      throw new Error('Die gespeicherte Endrunden-Auslosung ist ungültig.');
    }
    if (!configuration.placementPhaseEnabled && draw.brackets.endRound !== null) {
      throw new Error('Die gespeicherte Endrunden-Auslosung passt nicht zu den Phaseneinstellungen.');
    }
    if (configuration.luckyLosers && luckyCount > 1
      && (!Array.isArray(draw.brackets.luckyLosers)
        || draw.brackets.luckyLosers.length !== nextBracketSize(luckyCount))) {
      throw new Error('Die gespeicherte Lucky-Losers-Auslosung ist ungültig.');
    }
    if ((!configuration.luckyLosers || luckyCount <= 1) && draw.brackets.luckyLosers !== null) {
      throw new Error('Die gespeicherte Lucky-Losers-Auslosung passt nicht zu den Phaseneinstellungen.');
    }
  } else {
    if (!Array.isArray(draw.directBracketEntries)
      || draw.directBracketEntries.length !== nextBracketSize(entriesById.size)
      || draw.brackets.endRound !== null
      || draw.brackets.luckyLosers !== null) {
      throw new Error('Die gespeicherte Endrunden-Auslosung ist ungültig.');
    }
    directBracketEntries = draw.directBracketEntries.map((entryId) => {
      if (entryId === null) return null;
      const entry = entriesById.get(entryId);
      if (!entry) throw new Error('Die gespeicherte Auslosung passt nicht mehr zu den Turnierteilnehmern.');
      return entry;
    });
    if (directBracketEntries.filter(Boolean).length !== entriesById.size
      || new Set(directBracketEntries.filter(Boolean).map((entry) => entry.id)).size !== entriesById.size) {
      throw new Error('Die gespeicherte Endrunden-Auslosung ist ungültig.');
    }
  }
  state.configuration = {
    ...state.configuration,
    groupPhaseEnabled: configuration.groupPhaseEnabled,
    groupCount: String(configuration.groupCount),
    gamesPerPair: String(configuration.gamesPerPair),
    qualifierCount: String(configuration.qualifierCount),
    placementPhaseEnabled: configuration.placementPhaseEnabled,
    placementGames: configuration.placementGames,
    luckyLosers: configuration.luckyLosers
  };
  state.drawGroups = groups;
  state.drawBracketEntries = directBracketEntries;
  state.drawBracketSlots = configuration.groupPhaseEnabled ? draw.brackets : null;
  return true;
}

async function performTournamentDraw() {
  if (!state.currentTournamentId) throw new Error('Bitte zuerst ein Turnier auswählen.');
  const entries = currentTournamentEntries();
  if (!entries.length) throw new Error('Für die Auslosung werden Teilnehmer benötigt.');
  const shuffledEntries = entries.slice();
  for (let index = shuffledEntries.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffledEntries[index], shuffledEntries[swapIndex]] = [shuffledEntries[swapIndex], shuffledEntries[index]];
  }
  if (state.configuration.groupPhaseEnabled === false) {
    state.drawBracketEntries = createDirectBracketEntries(shuffledEntries);
    state.drawGroups = null;
    state.drawBracketSlots = null;
  } else {
    const groupCount = currentGroupCount();
    state.drawGroups = Array.from({ length: groupCount }, () => []);
    const groupBaseSize = Math.floor(shuffledEntries.length / groupCount);
    const extraGroupCount = shuffledEntries.length % groupCount;
    let entryIndex = 0;
    state.drawGroups.forEach((group, index) => {
      const groupSize = groupBaseSize + (index < extraGroupCount ? 1 : 0);
      group.push(...shuffledEntries.slice(entryIndex, entryIndex + groupSize));
      entryIndex += groupSize;
    });
    state.drawBracketEntries = null;
    state.drawBracketSlots = createGroupBracketSlots(
      state.drawGroups,
      Math.min(entries.length, Number(state.configuration.qualifierCount)),
      state.configuration.luckyLosers === true
    );
  }
  try {
    await apiRequest(`/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/draw`, {
      method: 'PUT',
      body: JSON.stringify(tournamentDrawPayload())
    });
  } catch (error) {
    resetDraw();
    throw error;
  }
}

function nextBracketSize(entryCount) {
  let size = 1;
  while (size < entryCount) size *= 2;
  return size;
}

function groupLabel(index) {
  let number = index + 1;
  let label = '';
  while (number > 0) {
    number -= 1;
    label = String.fromCharCode(65 + number % 26) + label;
    number = Math.floor(number / 26);
  }
  return label;
}

function createDirectBracketEntries(entries) {
  const bracketSize = nextBracketSize(entries.length);
  const byeCount = bracketSize - entries.length;
  const matches = [];
  let entryIndex = 0;

  for (let index = 0; index < byeCount; index += 1) {
    matches.push([entries[entryIndex], null]);
    entryIndex += 1;
  }
  while (entryIndex < entries.length) {
    matches.push([entries[entryIndex], entries[entryIndex + 1]]);
    entryIndex += 2;
  }
  for (let index = matches.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [matches[index], matches[swapIndex]] = [matches[swapIndex], matches[index]];
  }
  matches.forEach((match) => {
    if (Math.random() < 0.5) match.reverse();
  });
  return matches.flat();
}

function renderDrawBracket(qualifierCount, directEntries = null, labelPrefix = 'Qualifikant') {
  if (qualifierCount < 2) {
    return `<p class="subtle-copy">Für ${escapeHtml(labelPrefix === 'Qualifikant' ? 'die Endrunde' : 'Lucky Losers')} werden mindestens zwei Teilnehmer benötigt.</p>`;
  }

  const bracketSize = nextBracketSize(qualifierCount);
  const firstRoundMatchCount = bracketSize / 2;
  const sideMatchCount = Math.ceil(firstRoundMatchCount / 2);
  const byeCount = bracketSize - qualifierCount;
  const matches = directEntries
    ? Array.from({ length: firstRoundMatchCount }, (_, index) => [
      directEntries[index * 2] || null,
      directEntries[index * 2 + 1] || null
    ])
    : [];
  if (!directEntries) {
    const entries = Array.from({ length: qualifierCount }, (_, index) => `${labelPrefix} ${index + 1}`);
    let entryIndex = 0;
    for (let index = 0; index < byeCount; index += 1) {
      matches.push([entries[entryIndex], null]);
      entryIndex += 1;
    }
    while (entryIndex < qualifierCount) {
      matches.push([entries[entryIndex], entries[entryIndex + 1]]);
      entryIndex += 2;
    }
  }
  const renderMatches = (startIndex, endIndex) => Array.from(
    { length: endIndex - startIndex },
    (_, index) => {
      const matchIndex = startIndex + index;
      const [firstEntry, secondEntry] = matches[matchIndex];
      const firstLabel = firstEntry
        ? escapeHtml(directEntries
          ? typeof firstEntry === 'string' ? firstEntry : drawEntryLabel(firstEntry)
          : firstEntry)
        : 'Freilos';
      const secondLabel = secondEntry
        ? escapeHtml(directEntries
          ? typeof secondEntry === 'string' ? secondEntry : drawEntryLabel(secondEntry)
          : secondEntry)
        : 'Freilos';
      const firstClass = firstEntry ? '' : ' draw-player-badge-bye';
      const secondClass = secondEntry ? '' : ' draw-player-badge-bye';
      return `<div class="bracket-match"><span class="draw-player-badge${firstClass}">${firstLabel}</span><span class="bracket-vs">vs.</span><span class="draw-player-badge${secondClass}">${secondLabel}</span></div>`;
    }
  ).join('');

  const hasOmittedRounds = bracketSize > 2;
  return `<div class="draw-bracket${hasOmittedRounds ? '' : ' draw-bracket-single-round'}">
    <section class="bracket-side"><div class="bracket-matches">${renderMatches(0, sideMatchCount)}</div></section>
    ${hasOmittedRounds ? '<div class="bracket-omitted-rounds" aria-label="Weitere Endrunden"></div>' : ''}
    <section class="bracket-side"><div class="bracket-matches">${renderMatches(sideMatchCount, firstRoundMatchCount)}</div></section>
  </div>`;
}

function bracketRoundName(bracketSize, depth) {
  const roundEntryCount = bracketSize / (2 ** depth);
  return ({
    2: 'Finale',
    4: 'Halbfinale',
    8: 'Viertelfinale',
    16: 'Achtelfinale',
    32: 'Sechzehntelfinale',
    64: 'Zweiunddreißigstelfinale'
  })[roundEntryCount] || `Runde ${depth + 1}`;
}

function matchParticipants(match, cache = new Map(), resolving = new Set()) {
  if (!match || cache.has(match)) return cache.get(match) || new Set();
  if (resolving.has(match)) return new Set();
  resolving.add(match);
  const participants = new Set();
  [match.first, match.second].forEach((entry) => {
    if (entry && typeof entry === 'object' && entry.match && typeof entry.match === 'object') {
      matchParticipants(entry.match, cache, resolving).forEach((participant) => participants.add(participant));
    } else if (entry) {
      participants.add(typeof entry === 'string'
        ? entry
        : `entry:${entry.id ?? drawEntryLabel(entry)}`);
    }
  });
  resolving.delete(match);
  cache.set(match, participants);
  return participants;
}

function appendMatchesAvoidingConsecutiveParticipants(matches, ordered, cache = new Map()) {
  const pending = matches.slice();
  while (pending.length) {
    const previousParticipants = ordered.length
      ? matchParticipants(ordered[ordered.length - 1], cache)
      : new Set();
    const nextIndex = pending.findIndex((match) => {
      const participants = matchParticipants(match, cache);
      return [...participants].every((participant) => !previousParticipants.has(participant));
    });
    ordered.push(pending.splice(nextIndex < 0 ? 0 : nextIndex, 1)[0]);
  }
}

function orderBracketMatches(matches) {
  const rounds = new Map();
  matches.forEach((match) => {
    if (!rounds.has(match.bracketRound)) rounds.set(match.bracketRound, []);
    rounds.get(match.bracketRound).push(match);
  });
  const ordered = [];
  const participantCache = new Map();
  let previousPhase = 'Endrunde';
  [...rounds.keys()].sort((left, right) => left - right).forEach((round) => {
    const roundMatches = rounds.get(round);
    const ranks = [...new Set(roundMatches.map((match) => match.rankStart))]
      .sort((left, right) => right - left);
    ranks.forEach((rankStart) => {
      const preferredMatches = [];
      const queues = new Map(['Lucky Losers', 'Endrunde'].map((phase) => [
        phase,
        roundMatches.filter((match) => match.rankStart === rankStart && match.phase === phase)
      ]));
      while (queues.get('Lucky Losers').length || queues.get('Endrunde').length) {
        const preferred = previousPhase === 'Lucky Losers' ? 'Endrunde' : 'Lucky Losers';
        const phase = queues.get(preferred).length
          ? preferred
          : preferred === 'Endrunde' ? 'Lucky Losers' : 'Endrunde';
        preferredMatches.push(queues.get(phase).shift());
        previousPhase = phase;
      }
      appendMatchesAvoidingConsecutiveParticipants(preferredMatches, ordered, participantCache);
    });
  });
  const thirdPlaceIndex = ordered.findIndex((match) =>
    match.phase === 'Endrunde' && match.label === 'Spiel um Platz 3');
  const finalIndex = ordered.findIndex((match) =>
    match.phase === 'Endrunde' && match.label === 'Finale');
  const endRoundFinals = [thirdPlaceIndex, finalIndex]
    .filter((index) => index >= 0)
    .map((index) => ordered[index]);
  const schedule = ordered.filter((match) =>
    !(match.phase === 'Endrunde' && ['Spiel um Platz 3', 'Finale'].includes(match.label)));
  return [...schedule, ...endRoundFinals];
}

function renderDrawStep(section) {
  const entries = currentTournamentEntries();
  const groupCount = currentGroupCount();
  const groupPhaseEnabled = state.configuration.groupPhaseEnabled !== false;
  if (groupPhaseEnabled && state.drawGroups && state.drawGroups.length !== groupCount) resetDraw();
  const groups = state.drawGroups || Array.from({ length: groupCount }, () => []);
  const groupCards = groups.map((players, index) => {
    const letter = groupLabel(index);
    const badges = players.length
      ? players.map(drawEntryBadge).join('')
      : '<span class="draw-empty"></span>';
    return `<article class="group-card"><h3><span class="group-letter">${letter}</span></h3><div class="group-players">${badges}</div></article>`;
  }).join('');
  const placementPhaseEnabled = state.configuration.placementPhaseEnabled !== false;
  const qualifierCount = groupPhaseEnabled
    ? Math.min(entries.length, Number(state.configuration.qualifierCount) || entries.length)
    : entries.length;
  const roundName = ({
    2: 'Halbfinale',
    4: 'Halbfinale',
    8: 'Viertelfinale',
    16: 'Achtelfinale'
  })[qualifierCount] || `Erste Runde · ${qualifierCount} Teilnehmer`;
  const drawn = hasDraw();
  const endRoundSlots = drawn && groupPhaseEnabled
    ? state.drawBracketSlots?.endRound?.map((seed) => seed ? drawSeedLabel(seed) : null)
    : null;
  const luckyLoserSlots = drawn
    ? state.drawBracketSlots?.luckyLosers?.map((seed) => seed ? drawSeedLabel(seed) : null)
    : null;
  const bracket = placementPhaseEnabled
    ? renderDrawBracket(
      qualifierCount,
      groupPhaseEnabled ? endRoundSlots : state.drawBracketEntries
    )
    : '<p class="subtle-copy">Die Endrunde ist deaktiviert.</p>';
  const luckyLoserCount = entries.length - qualifierCount;
  const showLuckyLosers = groupPhaseEnabled
    && placementPhaseEnabled
    && Boolean(state.configuration.luckyLosers ?? true)
    && luckyLoserCount > 1;
  return `${stepHeading(section)}
    <div class="draw-workspace">
      <article class="surface-inset draw-entries-panel">
        <div class="form-section-header">
          <div><h2>Turnierteilnehmer</h2></div>
          <button class="button button-primary" type="button" id="drawButton" ${entries.length ? '' : 'disabled'}>
            ${drawn
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" /><path d="M3 3v5h5" /></svg> zurücksetzen'
    : `<svg viewBox="0 0 24 24" aria-hidden="true">${sectionDefinitions.find((item) => item.id === 7).icon}</svg> auslosen`}
          </button>
        </div>
        <div class="draw-participant-badges"${drawn ? ' hidden' : ''}>
          ${entries.length
    ? entries.map(drawEntryBadge).join('')
    : '<span class="draw-empty">Noch keine Teilnehmer eingetragen.</span>'}
        </div>
      </article>
      ${groupPhaseEnabled ? `<section class="draw-section">
        <h2>Gruppen</h2>
        <div class="draw-groups" id="drawGroups">${groupCards}</div>
      </section>` : ''}
      ${showLuckyLosers
    ? `<div class="draw-bracket-pair">
        <section class="draw-section">
          <h2>Lucky Losers</h2>
          ${renderDrawBracket(luckyLoserCount, luckyLoserSlots, 'Lucky')}
        </section>
        <div class="draw-bracket-divider" aria-hidden="true"></div>
        <section class="draw-section">
          <h2>${escapeHtml(roundName)}</h2>
          ${bracket}
        </section>
      </div>`
    : `<section class="draw-section">
        <h2>${placementPhaseEnabled ? escapeHtml(roundName) : ''}</h2>
        ${bracket}
      </section>`}
    </div>`;
}

function renderClientsStep(section) {
  const clientUrl = new URL('/client', window.location.origin).href;
  const connectionRows = state.clientConnections.length
    ? state.clientConnections.map(renderClientConnection).join('')
    : '<div class="client-connections-empty">Noch keine Clients verbunden.</div>';
  return `${stepHeading(section)}
    <div class="board-layout">
      <article class="surface-inset board-settings-card">
        <div class="form-section-header"><div><h2>Dartboards</h2><p class="subtle-copy">Lege fest, mit wie vielen Dartboards dein Turnier stattfindet. Pro Board muss ein Client (z.B. Tablet oder Smartphone) verbunden werden.</p></div></div>
        <div class="board-setup-content">
          <div class="field board-number"><label for="boardCount">Anzahl Dartboards</label><input id="boardCount" type="number" min="1" value="${escapeHtml(state.configuration.boardCount ?? '1')}" data-config></div>
          <div class="client-qr-panel">
            <div class="client-qr-code" id="clientQrCode" role="img" aria-label="QR-Code zur Client-Registrierung"></div>
            <div class="client-qr-copy"><a id="clientUrl" href="${escapeHtml(clientUrl)}">${escapeHtml(clientUrl)}</a></div>
          </div>
        </div>
      </article>
      <article class="surface-inset client-connections-card">
        <div class="form-section-header"><div><h2>Verbindungen</h2><p class="subtle-copy">Status der registrierten Clients.</p></div></div>
        <div class="client-connections">
          <div class="client-connection-row client-connection-header"><span>Dartboard</span><span>Client-ID</span><span></span><span></span></div>
          <div id="clientConnectionRows">${connectionRows}</div>
        </div>
      </article>
    </div>`;
}

function renderClientConnection(client) {
  const clientId = String(client.clientId);
  return `<div class="client-connection-row">
    <span class="client-board-label">Dartboard ${escapeHtml(String(client.boardNumber))}</span>
    <code class="client-id">${escapeHtml(clientId)}</code>
    <span class="client-connection-status ${client.online ? 'is-online' : 'is-timeout'}" role="img" aria-label="${client.online ? 'Online' : 'Timeout'}" title="${client.online ? 'Online' : 'Timeout'}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l2-2a5 5 0 0 0-7.07-7.07l-.72.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-2 2a5 5 0 0 0 7.07 7.07l.71-.71" /></svg>
    </span>
    <button class="icon-button client-disconnect-button" type="button" data-disconnect-client="${escapeHtml(clientId)}" aria-label="Client ${escapeHtml(clientId)} trennen" title="Verbindung trennen">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m19 5 3-3" /><path d="m2 22 3-3" /><path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z" /><path d="M7.5 13.5 10 11" /><path d="M10.5 16.5 13 14" /><path d="m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z" /></svg>
    </button>
  </div>`;
}

async function refreshClientConnections() {
  const tournamentId = state.currentTournamentId;
  if (!tournamentId || state.activeView !== 3 || state.currentStep !== 8) return;
  try {
    const result = await apiRequest(`/api/tournaments/${encodeURIComponent(tournamentId)}/clients`);
    if (state.currentTournamentId !== tournamentId || state.currentStep !== 8 || state.activeView !== 3) return;
    state.clientConnections = result.data;
    const rows = document.getElementById('clientConnectionRows');
    if (rows) {
      rows.innerHTML = state.clientConnections.length
        ? state.clientConnections.map(renderClientConnection).join('')
        : '<div class="client-connections-empty">Noch keine Clients verbunden.</div>';
    }
  } catch (error) {
    if (state.currentTournamentId === tournamentId && state.currentStep === 8 && state.activeView === 3) {
      const rows = document.getElementById('clientConnectionRows');
      if (rows) rows.innerHTML = '<div class="client-connections-empty">Client-Status konnte nicht geladen werden.</div>';
      console.error('Could not load client connections:', error);
    }
  }
}

function renderClientQrCode() {
  const target = document.getElementById('clientQrCode');
  if (!target) return;

  const clientUrl = new URL('/client', window.location.origin).href;
  const link = document.getElementById('clientUrl');
  link.href = clientUrl;
  link.textContent = clientUrl;

  try {
    const qrCode = qrcode(0, 'M');
    qrCode.addData(clientUrl);
    qrCode.make();
    target.innerHTML = qrCode.createSvgTag(4, 2, `Client-Web-App: ${clientUrl}`);
  } catch (error) {
    target.textContent = 'QR-Code konnte nicht erzeugt werden.';
    showNotice(`Der QR-Code konnte nicht erzeugt werden: ${error.message}`, 'error');
  }
}

function renderBroadcastingStep(section) {
  const groupPhaseEnabled = state.configuration.groupPhaseEnabled !== false;
  const placementPhaseEnabled = state.configuration.placementPhaseEnabled !== false;
  const luckyLosersEnabled = state.configuration.luckyLosers !== false;
  const broadcastOptions = [
    { id: 'broadcastWelcomeMessage', label: 'Willkommens-Nachricht', description: 'Zeigt eine Willkommensnachricht.' },
    { id: 'broadcastDraw', label: 'Auslosung', description: 'Zeigt die Auslosung.' },
    { id: 'broadcastNextMatches', label: 'Nächste Partien', description: 'Zeigt die Partien, die als nächstes anstehen.' },
    { id: 'broadcastCurrentMatches', label: 'Aktuelle Spiele', description: 'Zeigt den Zwischenstand der Partien, die gerade laufen.' },
    { id: 'broadcastHighscores', label: 'Highscores', description: 'Zeigt Spielerstatistiken und die höchsten Scores.' },
    { id: 'broadcastCurrentResults', label: 'Ergebnisse Gruppenphase', description: 'Zeigt die Ergebnisse der Gruppenphase.', disabled: !groupPhaseEnabled },
    { id: 'broadcastPlacementQualification', label: 'Endrunden-Qualifikation', description: 'Wird später verfügbar sein.', disabled: true },
    { id: 'broadcastLuckyLosers', label: 'Ergebnisse Lucky Losers', description: 'Zeigt die Ergebnisse der Lucky Loosers.', disabled: !luckyLosersEnabled },
    { id: 'broadcastPlacementRound', label: 'Ergebnisse Endrunde', description: 'Zeigt die Ergebnisse der Endrunde.', disabled: !placementPhaseEnabled },
    { id: 'broadcastWinnerPresentation', label: 'Siegerpräsentation', description: 'Zeigt den Turniersieger mit seinen Statistiken.' }
  ];
  return `${stepHeading(section)}
    <article class="surface-inset form-section broadcast-settings-card">
      <div class="form-section-header"></div>
      <div class="broadcast-options">
        ${broadcastOptions.map(({ id, label, description, disabled }) => `
          <div class="option-row">
            <div class="option-copy"><strong>${label}</strong><span>${description}</span></div>
            <label class="toggle" aria-label="${label} anzeigen"><input id="${id}" type="checkbox" data-config${disabled ? ' disabled' : ''}${['broadcastHighscores', 'broadcastPlacementQualification'].includes(id) ? '' : ' checked'}><span class="toggle-track"></span></label>
          </div>
        `).join('')}
      </div>
    </article>`;
}

function groupRoundRobin(players) {
  if (players.length < 2) return [];
  const rotation = [...players];
  if (rotation.length % 2 !== 0) rotation.push(null);
  const rounds = [];
  for (let round = 0; round < rotation.length - 1; round += 1) {
    const matches = [];
    for (let index = 0; index < rotation.length / 2; index += 1) {
      const first = rotation[index];
      const second = rotation[rotation.length - 1 - index];
      if (first && second) matches.push([first, second]);
    }
    rounds.push(matches);
    rotation.splice(1, 0, rotation.pop());
  }
  return rounds;
}

function balanceGroupPairings(pairings) {
  if (!pairings.length) return [];
  // Eulerian orientation balances first-listed counts; dummy edges handle odd player degrees.
  const dummy = {};
  const adjacency = new Map();
  const addEdge = (left, right, index) => {
    const edge = { index, left, right, used: false };
    if (!adjacency.has(left)) adjacency.set(left, []);
    if (!adjacency.has(right)) adjacency.set(right, []);
    adjacency.get(left).push(edge);
    adjacency.get(right).push(edge);
  };
  pairings.forEach(([left, right], index) => addEdge(left, right, index));
  const participants = [...new Set(pairings.flat())];
  const oddDegreePlayers = participants.filter((player) => adjacency.get(player).length % 2);
  oddDegreePlayers.forEach((player) => addEdge(player, dummy, null));

  const orientedPairings = new Array(pairings.length);
  let startingPlayer = participants.find((player) => adjacency.get(player).some((edge) => !edge.used));
  while (startingPlayer) {
    const stack = [{ player: startingPlayer, incoming: null }];
    const reversedCircuit = [];
    while (stack.length) {
      const current = stack[stack.length - 1];
      const edge = adjacency.get(current.player).find((candidate) => !candidate.used);
      if (edge) {
        edge.used = true;
        const next = edge.left === current.player ? edge.right : edge.left;
        stack.push({ player: next, incoming: { edge, from: current.player } });
      } else {
        const { incoming } = stack.pop();
        if (incoming) reversedCircuit.push(incoming);
      }
    }
    reversedCircuit.reverse().forEach(({ edge, from }) => {
      if (edge.index === null) return;
      orientedPairings[edge.index] = edge.left === from
        ? [edge.left, edge.right]
        : [edge.right, edge.left];
    });
    startingPlayer = participants.find((player) => adjacency.get(player).some((edge) => !edge.used));
  }
  return orientedPairings;
}

function addPlacementBracket(matches, phase, seeds, placementGames, firstRoundSlots = null) {
  if (seeds.length < 2) return;
  const bracketSize = nextBracketSize(seeds.length);
  let brackets = [{ seeds, rankStart: 1, slots: firstRoundSlots, depth: 0 }];
  while (brackets.length) {
    const nextBrackets = [];
    brackets.forEach((bracket) => {
      if (bracket.seeds.length < 2) return;
      const size = nextBracketSize(bracket.seeds.length);
      const byeCount = size - bracket.seeds.length;
      const slots = bracket.slots || [
        ...bracket.seeds.slice(0, byeCount).flatMap((seed) => [seed, null]),
        ...bracket.seeds.slice(byeCount)
      ];
      // Freilose rücken ohne Spiel weiter; Sieger und Verlierer bilden eigene Platzierungsraster.
      const winners = [];
      const losers = [];
      for (let index = 0; index < slots.length; index += 2) {
        const first = slots[index];
        const second = slots[index + 1];
        if (!first || !second) {
          if (first || second) winners.push(first || second);
          continue;
        }
        const baseRoundName = bracketRoundName(bracketSize, bracket.depth);
        const isPlacementGame = bracket.rankStart > 1;
        const remainingEntries = bracketSize / (2 ** bracket.depth);
        const ruleKey = isPlacementGame ? 'round-7'
          : remainingEntries >= 128 ? `round-${remainingEntries}`
            : `round-${7 - Math.log2(remainingEntries)}`;
        const match = {
          phase,
          label: bracket.seeds.length === 2
            ? bracket.rankStart === 1
              ? 'Finale'
              : `Spiel um Platz ${bracket.rankStart}`
            : `${baseRoundName}${isPlacementGame ? ' Platzierungsspiele' : ''}`,
          first,
          second,
          bracketRound: bracket.depth,
          rankStart: bracket.rankStart,
          ruleKey,
          firstEntryId: first && typeof first === 'object' && !first.match ? first.id : null,
          secondEntryId: second && typeof second === 'object' && !second.match ? second.id : null
        };
        matches.push(match);
        winners.push({ match, outcome: 'Sieger' });
        if (placementGames) losers.push({ match, outcome: 'Verlierer' });
      }
      if (winners.length > 1) {
        nextBrackets.push({
          seeds: winners,
          rankStart: bracket.rankStart,
          depth: bracket.depth + 1
        });
      }
      if (losers.length > 1) {
        nextBrackets.push({
          seeds: losers,
          rankStart: bracket.rankStart + size / 2,
          depth: bracket.depth + 1
        });
      }
    });
    brackets = nextBrackets;
  }
}

function buildMatchSchedule() {
  const entries = currentTournamentEntries();
  const participantCount = entries.length;
  const groupEnabled = state.configuration.groupPhaseEnabled !== false;
  const placementEnabled = state.configuration.placementPhaseEnabled === true;
  const groupMatches = [];
  const bracketMatches = [];
  let groups = [];
  if (groupEnabled) {
    const count = currentGroupCount();
    const baseSize = Math.floor(participantCount / count);
    const extraGroups = participantCount % count;
    groups = Array.from({ length: Math.min(count, participantCount) }, (_, index) => {
      const size = baseSize + (index < extraGroups ? 1 : 0);
      const label = groupLabel(index);
      const drawn = state.drawGroups?.[index];
      const players = Array.from({ length: size }, (_, playerIndex) =>
        ({
          entryId: drawn ? drawn[playerIndex].id : null,
          label: drawn ? drawEntryLabel(drawn[playerIndex]) : `${label}${playerIndex + 1}`
        })
      );
      return {
        label,
        size,
        rounds: groupRoundRobin(players),
        orientedPairings: [],
        pairingIndex: 0
      };
    });
    const roundCount = Math.max(0, ...groups.map((group) => group.rounds.length));
    const repetitions = Number(state.configuration.gamesPerPair);
    groups.forEach((group) => {
      const pairings = [];
      for (let repetition = 0; repetition < repetitions; repetition += 1) {
        for (let round = 0; round < group.rounds.length; round += 1) {
          pairings.push(...(group.rounds[round] || []));
        }
      }
      group.orientedPairings = balanceGroupPairings(pairings);
    });
    for (let repetition = 0; repetition < repetitions; repetition += 1) {
      for (let round = 0; round < roundCount; round += 1) {
        const roundMatchCount = Math.max(0, ...groups.map((group) => (group.rounds[round] || []).length));
        for (let game = 0; game < roundMatchCount; game += 1) {
          groups.forEach((group) => {
            const pairing = group.rounds[round]?.[game];
            if (pairing) {
              const [first, second] = group.orientedPairings[group.pairingIndex];
              group.pairingIndex += 1;
              groupMatches.push({
                phase: 'Gruppenphase',
                label: `Gruppe ${group.label}`,
                first: first.label,
                second: second.label,
                firstEntryId: first.entryId,
                secondEntryId: second.entryId,
                groupIndex: groups.indexOf(group),
                roundNumber: repetition * roundCount + round + 1,
                ruleKey: 'group'
              });
            }
          });
        }
      }
    }
  }

  const matches = [];
  appendMatchesAvoidingConsecutiveParticipants(groupMatches, matches);
  if (!hasDraw()) {
    matches.forEach((match, index) => { match.number = index + 1; });
    return matches;
  }

  const qualifierCount = groupEnabled
    ? Math.min(participantCount, Number(state.configuration.qualifierCount))
    : participantCount;
  let finalists;
  let luckySeeds;
  let finalSlots;
  let luckySlots;
  if (groupEnabled) {
    finalSlots = state.drawBracketSlots?.endRound || null;
    luckySlots = state.drawBracketSlots?.luckyLosers || null;
    if (finalSlots) {
      finalists = finalSlots.filter(Boolean).map(drawSeedLabel);
    } else {
      const perGroup = groups.length
        ? Math.min(Math.floor(qualifierCount / groups.length), ...groups.map((group) => group.size))
        : 0;
      finalists = Array.from({ length: perGroup }, (_, index) =>
        groups.map((group) => `${index + 1}. Gruppe ${group.label}`)
      ).flat();
      const extraQualifiers = qualifierCount - finalists.length;
      finalists.push(...Array.from({ length: extraQualifiers }, (_, index) => `Zusatz-Qualifikant ${index + 1}`));
    }
    if (luckySlots) {
      luckySeeds = luckySlots.filter(Boolean).map(drawSeedLabel);
    } else {
      luckySeeds = Array.from({ length: Math.max(0, participantCount - qualifierCount) }, (_, index) =>
        `Lucky ${index + 1}`
      );
    }
  } else {
    finalists = state.drawBracketEntries?.filter(Boolean) || [];
    luckySeeds = [];
    finalSlots = null;
    luckySlots = null;
  }

  if (groupEnabled && state.configuration.luckyLosers === true) {
    const slots = luckySlots?.map((seed) => seed ? drawSeedLabel(seed) : null) || null;
    addPlacementBracket(bracketMatches, 'Lucky Losers', luckySeeds, true, slots);
  }
  if (placementEnabled) {
    const slots = groupEnabled
      ? finalSlots?.map((seed) => seed ? drawSeedLabel(seed) : null) || null
      : state.drawBracketEntries
        ? state.drawBracketEntries
        : null;
    addPlacementBracket(bracketMatches, 'Endrunde', finalists, state.configuration.placementGames === true, slots);
  }
  matches.push(...orderBracketMatches(bracketMatches));
  matches.forEach((match, index) => { match.number = index + 1; });
  return matches;
}

function scheduleParticipantNames() {
  const names = new Map(state.entries.map((entry) => [entry.id, drawEntryLabel(entry)]));
  state.tournamentMatches.forEach((match) => (match.participants || []).forEach((participant) => {
    if (participant.tournamentEntryId && participant.name) names.set(participant.tournamentEntryId, participant.name);
  }));
  return names;
}

function scheduleParticipantLabels(match, record, planned, names, matches) {
  const label = (entry) => {
    if (typeof entry === 'string') return entry;
    if (entry.match) {
      return `${entry.outcome} ${formatMatchNumber(entry.match.number, matches.length)}`;
    }
    return drawEntryLabel(entry);
  };
  const participants = record?.participants?.slice().sort((left, right) => left.slot - right.slot) || [];
  const plannedName = (slot) => names.get(
    planned?.participants.find((participant) => participant.slot === slot)?.tournamentEntryId
  );
  return participants.length === 2
    ? [participants[0].name, participants[1].name]
    : [plannedName(1) || label(match.first), plannedName(2) || label(match.second)];
}

function renderMatchSchedule(matches) {
  const matchRecords = new Map(state.tournamentMatches.map((match) => [match.matchNumber, match]));
  const plannedMatches = new Map(state.plannedMatches.map((match) => [match.matchNumber, match]));
  const participantNames = scheduleParticipantNames();
  const scheduleNumbers = new Set(matches.map((match) => match.number));
  const extraMatches = state.tournamentMatches
    .filter((record) => !scheduleNumbers.has(record.matchNumber))
    .map((record) => {
      const participants = record.participants?.slice().sort((left, right) => left.slot - right.slot) || [];
      return {
        number: record.matchNumber,
        phase: record.phaseName || 'Entscheidungsspiele',
        label: record.label || 'Entscheidungsspiel',
        first: participants[0]?.name || 'Teilnehmer offen',
        second: participants[1]?.name || 'Teilnehmer offen'
      };
    });
  const allMatches = [...matches, ...extraMatches];
  if (!allMatches.length) return '<div class="match-placeholder">Für die aktuellen Einstellungen sind keine Spiele vorgesehen.</div>';
  const totalMatches = Math.max(0, ...allMatches.map((match) => match.number));
  const sortedMatches = allMatches.sort((first, second) =>
    compareScheduleMatches(first.number, matchRecords.get(first.number), second.number, matchRecords.get(second.number)));
  return `<ol class="match-table" aria-label="Spielplan">${sortedMatches.map((match) => {
    const record = matchRecords.get(match.number);
    const result = matchResult(record);
    const number = formatMatchNumber(match.number, totalMatches);
    const [firstLabel, secondLabel] = scheduleParticipantLabels(
      match, record, plannedMatches.get(match.number), participantNames, matches
    );
    const content = `
      <span class="match-number">${number}</span>
      <span class="match-phase">${escapeHtml(match.phase)} · ${escapeHtml(match.label)}</span>
      <span class="match-players"><span data-participant-slot="1">${escapeHtml(firstLabel)}</span><span class="match-center"><span class="match-score" data-score-slot="1">${result ? escapeHtml(result.first) : ''}</span><span class="match-versus">vs.</span><span class="match-score" data-score-slot="2">${result ? escapeHtml(result.second) : ''}</span></span><span data-participant-slot="2">${escapeHtml(secondLabel)}</span></span>`;
    const editable = record
      && state.currentTournamentStatus === 'running'
      && record.phaseStatus === 'in_progress';
    return `<li class="match-row${record?.status === 'in_progress' ? ' is-running' : ''}${record?.status === 'completed' ? ' is-completed' : ''}" data-match-number="${number}">${editable
      ? `<button class="match-row-action" type="button" data-match-id="${escapeHtml(record.id)}" data-match-number="${number}" aria-label="${matchResultLabel(number, result, record.status)}">${content}</button>`
      : `<div class="match-row-static">${content}</div>`}</li>`;
  }).join('')}</ol>`;
}

function matchResult(record) {
  const participants = record?.participants || [];
  if ((!record?.winnerEntryId && record?.status !== 'in_progress') || participants.length !== 2) return null;
  const sets = record.rules?.setsToWin > 1;
  return {
    first: sets ? participants[0].setsWon : participants[0].legsWon,
    second: sets ? participants[1].setsWon : participants[1].legsWon,
    unit: sets ? 'Sets' : 'Legs'
  };
}

function matchResultLabel(number, result, status) {
  return `Ergebnis von Spiel ${number} bearbeiten${status === 'in_progress' ? ' · läuft' : ''}${result ? ` · ${result.unit} ${result.first}:${result.second}` : ''}`;
}

function compareScheduleMatches(firstNumber, first, secondNumber, second) {
  const firstIsActive = first?.phaseStatus === 'in_progress' && first.status !== 'completed';
  const secondIsActive = second?.phaseStatus === 'in_progress' && second.status !== 'completed';
  return Number(secondIsActive) - Number(firstIsActive)
    || Number(first?.status === 'completed') - Number(second?.status === 'completed')
    || firstNumber - secondNumber;
}

function updateMatchScheduleOrder(records) {
  const table = stepContentElement.querySelector('.match-table');
  if (!table) return;
  const rows = Array.from(table.children);
  rows.forEach((row) => {
    const record = records.get(Number(row.dataset.matchNumber));
    row.classList.toggle('is-running', record?.status === 'in_progress');
    row.classList.toggle('is-completed', record?.status === 'completed');
  });
  const sorted = [...rows].sort((first, second) => {
    const firstNumber = Number(first.dataset.matchNumber);
    const secondNumber = Number(second.dataset.matchNumber);
    return compareScheduleMatches(firstNumber, records.get(firstNumber), secondNumber, records.get(secondNumber));
  });
  const focused = table.contains(document.activeElement) ? document.activeElement : null;
  sorted.forEach((row, index) => {
    if (table.children[index] !== row) table.insertBefore(row, table.children[index]);
  });
  if (focused && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

function formatMatchNumber(number, totalMatches) {
  const width = Math.max(2, String(totalMatches).length);
  return String(number).padStart(width, '0');
}

function tournamentStartPayload() {
  const groupPhaseEnabled = state.configuration.groupPhaseEnabled !== false;
  const matches = buildMatchSchedule();
  const activePhaseName = groupPhaseEnabled ? 'Gruppenphase' : 'Endrunde';
  const activeMatches = matches.filter((match) =>
    match.phase === activePhaseName && match.firstEntryId && match.secondEntryId
      && (groupPhaseEnabled || match.bracketRound === 0)
  );
  const firstMatch = activeMatches[0];
  if (!firstMatch) throw new Error('Für die aktive Phase wurden keine startbaren Spiele gefunden.');

  const ruleKey = groupPhaseEnabled ? 'group' : firstMatch.ruleKey;
  const rulesKey = groupPhaseEnabled
    ? 'groupPhase'
    : ruleKey === 'round-5'
      ? 'endRoundSemifinal'
      : ruleKey === 'round-6'
        ? 'endRoundFinal'
        : 'endRound';
  const groupRanking = groupPhaseEnabled
    ? Array.from({ length: 4 }, (_, index) =>
      state.configuration[`groupRanking-${index}`]
        || rankingOptionLabels[state.generalSettings.rules.groupRanking[index]]
    ).filter(Boolean)
    : [];
  const activeNumbers = new Set(activeMatches.map((match) => match.number));
  const progressionMatches = matches.filter((match) =>
    match.phase !== 'Gruppenphase' && !activeNumbers.has(match.number)
  );
  const progressionRules = {};
  progressionMatches.forEach((match) => {
    const configRuleKey = match.phase === 'Lucky Losers' ? 'lucky' : match.ruleKey;
    const settingsKey = match.phase === 'Lucky Losers'
      ? 'luckyLosers'
      : match.ruleKey === 'round-5'
        ? 'endRoundSemifinal'
        : match.ruleKey === 'round-6'
          ? 'endRoundFinal'
          : 'endRound';
    progressionRules[`${match.phase}:${match.ruleKey}`] =
      getConfiguredRulePreset(settingsKey, configRuleKey);
  });
  const progressionSource = (entry, phaseName) => {
    if (typeof entry === 'string') {
      const slots = phaseName === 'Lucky Losers'
        ? state.drawBracketSlots?.luckyLosers
        : state.drawBracketSlots?.endRound;
      const seed = slots?.find((candidate) => candidate && drawSeedLabel(candidate) === entry);
      if (!seed) throw new Error(`Der Turnierplan enthält einen unbekannten Startplatz: ${entry}`);
      return seed;
    }
    if (entry?.match) {
      return {
        type: 'outcome',
        matchNumber: entry.match.number,
        outcome: entry.outcome === 'Sieger' ? 'winner' : 'loser'
      };
    }
    if (entry?.id) return { type: 'entry', entryId: entry.id };
    throw new Error('Der Turnierplan enthält eine ungültige Spielpaarung.');
  };
  return {
    ruleKey,
    rules: getConfiguredRulePreset(rulesKey, ruleKey),
    groupRanking,
    matches: activeMatches.map((match) => ({
      number: match.number,
      roundNumber: match.roundNumber || (match.bracketRound ?? 0) + 1,
      groupIndex: match.groupIndex ?? null,
      label: match.label,
      firstEntryId: match.firstEntryId,
      secondEntryId: match.secondEntryId
    })),
    progressionPlan: {
      matches: progressionMatches.map((match) => ({
        number: match.number,
        phaseName: match.phase,
        label: match.label,
        roundNumber: match.bracketRound + 1,
        bracketRound: match.bracketRound,
        ruleKey: match.ruleKey,
        first: progressionSource(match.first, match.phase),
        second: progressionSource(match.second, match.phase)
      })),
      rulesByPhase: progressionRules
    }
  };
}

function applyTournamentPhaseRules(phase) {
  if (!phase) return;
  const settings = phase.settings || {};
  const ruleKey = settings.ruleKey;
  if (ruleKey && Number.isSafeInteger(phase.starting_score)) {
    state.configuration[`start-${ruleKey}`] = String(phase.starting_score);
    state.configuration[`sets-${ruleKey}`] = String(phase.sets_to_win);
    state.configuration[`legs-${ruleKey}`] = String(phase.legs_to_win);
    const ruleLabels = {
      single_in: 'Single In',
      double_in: 'Double In',
      master_in: 'Master In',
      single_out: 'Single Out',
      double_out: 'Double Out',
      master_out: 'Master Out',
      no_bullout: 'no Bull-Off',
      classic: 'classic',
      pdc: 'PDC'
    };
    state.configuration[`in-${ruleKey}`] = ruleLabels[phase.start_rule];
    state.configuration[`out-${ruleKey}`] = ruleLabels[phase.checkout_rule];
    state.configuration[`bull-${ruleKey}`] = ruleLabels[phase.bull_out_rule];
  }
  if (Array.isArray(settings.groupRanking)) {
    settings.groupRanking.forEach((criterion, index) => {
      state.configuration[`groupRanking-${index}`] = criterion;
    });
  }
}

let matchDataGeneration = 0;
async function loadTournamentMatches() {
  matchDataGeneration += 1;
  if (!state.currentTournamentId) {
    state.tournamentMatches = [];
    state.plannedMatches = [];
    state.activeTournamentPhase = null;
    return;
  }
  const result = await apiRequest(
    `/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/matches`
  );
  state.currentTournamentStatus = result.data.tournamentStatus || state.currentTournamentStatus;
  state.tournamentMatches = result.data.matches || [];
  state.plannedMatches = result.data.plannedMatches || [];
  state.activeTournamentPhase = result.data.activePhase || null;
  applyTournamentPhaseRules(state.activeTournamentPhase);
}

let matchRefreshPending = false;
let matchRefreshFailed = false;
async function refreshTournamentMatches() {
  const tournamentId = state.currentTournamentId;
  const dialog = document.getElementById('matchResultDialog');
  if (matchRefreshPending || !tournamentId || state.activeView !== 3 || state.currentStep !== 10
    || state.currentTournamentStatus !== 'running' || dialog?.open) return;
  matchRefreshPending = true;
  const generation = dataGeneration;
  const matchGeneration = matchDataGeneration;
  try {
    const result = await apiRequest(`/api/tournaments/${encodeURIComponent(tournamentId)}/matches`);
    if (generation !== dataGeneration || matchGeneration !== matchDataGeneration
      || state.currentTournamentId !== tournamentId || state.activeView !== 3 || state.currentStep !== 10
      || state.currentTournamentStatus !== 'running' || document.getElementById('matchResultDialog')?.open) return;
    if (!Array.isArray(result.data?.matches)
      || (result.data.plannedMatches !== undefined && !Array.isArray(result.data.plannedMatches))) {
      throw new Error('Die Spielliste hat ein ungültiges Format.');
    }
    matchRefreshFailed = false;
    const previousPhaseId = state.activeTournamentPhase?.id || null;
    const previousStatus = state.currentTournamentStatus;
    const plannedParticipantsChanged = JSON.stringify(state.plannedMatches) !== JSON.stringify(result.data.plannedMatches || []);
    const plannedMatches = buildMatchSchedule();
    const plannedNumbers = new Set(plannedMatches.map((match) => match.number));
    const hasDrawnSchedule = hasDraw() && plannedMatches.length > 0;
    const previousUnplannedIds = new Set(state.tournamentMatches
      .filter((match) => !plannedNumbers.has(match.matchNumber))
      .map((match) => match.id));
    state.currentTournamentStatus = result.data.tournamentStatus || state.currentTournamentStatus;
    state.tournamentMatches = result.data.matches;
    state.plannedMatches = result.data.plannedMatches || [];
    state.activeTournamentPhase = result.data.activePhase || null;
    applyTournamentPhaseRules(state.activeTournamentPhase);
    const hasNewUnplannedMatches = hasDrawnSchedule && state.tournamentMatches.some((match) =>
      !plannedNumbers.has(match.matchNumber) && !previousUnplannedIds.has(match.id));
    if (previousStatus !== state.currentTournamentStatus
      || previousPhaseId !== (state.activeTournamentPhase?.id || null)
      || hasNewUnplannedMatches) {
      const tournament = state.tournaments.find((item) => item.id === tournamentId);
      if (tournament) tournament.status = state.currentTournamentStatus;
      renderStep();
      return;
    }
    if (plannedParticipantsChanged) {
      const scheduleByNumber = new Map(plannedMatches.map((match) => [match.number, match]));
      const recordsByNumber = new Map(state.tournamentMatches.map((match) => [match.matchNumber, match]));
      const previewsByNumber = new Map(state.plannedMatches.map((match) => [match.matchNumber, match]));
      const names = scheduleParticipantNames();
      stepContentElement.querySelectorAll('.match-table > [data-match-number]').forEach((row) => {
        const number = Number(row.dataset.matchNumber);
        const match = scheduleByNumber.get(number);
        if (!match) return;
        const labels = scheduleParticipantLabels(match, recordsByNumber.get(number), previewsByNumber.get(number), names, plannedMatches);
        labels.forEach((label, index) => {
          const element = row.querySelector(`[data-participant-slot="${index + 1}"]`);
          if (element && element.textContent !== label) element.textContent = label;
        });
      });
    }
    const records = new Map(state.tournamentMatches.map((match) => [match.id, match]));
    stepContentElement.querySelectorAll('.match-table [data-match-id]').forEach((button) => {
      const record = records.get(button.dataset.matchId);
      const score = matchResult(record);
      const first = button.querySelector('[data-score-slot="1"]');
      const second = button.querySelector('[data-score-slot="2"]');
      const firstText = score ? String(score.first) : '';
      const secondText = score ? String(score.second) : '';
      if (first && first.textContent !== firstText) first.textContent = firstText;
      if (second && second.textContent !== secondText) second.textContent = secondText;
      const ariaLabel = matchResultLabel(button.dataset.matchNumber, score, record?.status);
      if (button.getAttribute('aria-label') !== ariaLabel) button.setAttribute('aria-label', ariaLabel);
    });
    updateMatchScheduleOrder(new Map(state.tournamentMatches.map((match) => [match.matchNumber, match])));
  } catch (error) {
    console.error('Could not synchronize tournament matches:', error);
    if (!matchRefreshFailed) {
      showNotice('Die Spielergebnisse konnten nicht aktualisiert werden.', 'error');
      matchRefreshFailed = true;
    }
  } finally {
    matchRefreshPending = false;
  }
}

function openMatchResultDialog(matchId) {
  const record = state.tournamentMatches.find((match) => match.id === matchId);
  const dialog = document.getElementById('matchResultDialog');
  const form = document.getElementById('matchResultForm');
  if (!record || record.participants?.length !== 2 || !dialog || !form) {
    showNotice('Die Spielteilnehmer konnten nicht geladen werden.', 'error');
    return;
  }

  const participants = record.participants.slice().sort((left, right) => left.slot - right.slot);
  const values = [
    participants[0].setsWon,
    participants[0].legsWon,
    participants[1].setsWon,
    participants[1].legsWon
  ];
  document.getElementById('matchResultTitle').textContent =
    `Ergebnis von Spiel ${formatMatchNumber(
      record.matchNumber,
      Math.max(buildMatchSchedule().length, ...state.tournamentMatches.map((item) => item.matchNumber))
    )}`;
  document.getElementById('matchResultParticipants').textContent =
    `${participants[0].name} gegen ${participants[1].name}`;
  document.getElementById('matchResultFirstLabel').textContent = participants[0].name;
  document.getElementById('matchResultSecondLabel').textContent = participants[1].name;
  [
    'matchResultFirstSets',
    'matchResultFirstLegs',
    'matchResultSecondSets',
    'matchResultSecondLegs'
  ].forEach((id, index) => { document.getElementById(id).value = String(values[index]); });
  document.getElementById('matchResultError').hidden = true;
  form.dataset.matchId = record.id;
  dialog.showModal();
}

function renderMatchResultDialog() {
  return `<dialog class="match-result-dialog" id="matchResultDialog" aria-labelledby="matchResultTitle">
    <form id="matchResultForm">
      <div class="form-section-header">
        <div><h2 id="matchResultTitle">Ergebnis eingeben</h2><p class="subtle-copy" id="matchResultParticipants"></p></div>
        <button class="icon-button" type="button" data-close-match-result aria-label="Ergebnisdialog schließen">×</button>
      </div>
      <div class="match-result-grid">
        <div class="match-result-header"><span></span><span>Sets</span><span>Legs</span></div>
        <label class="match-result-row"><span id="matchResultFirstLabel">Teilnehmer 1</span>
          <input id="matchResultFirstSets" name="firstSets" type="number" min="0" step="1" required aria-label="Sets Teilnehmer 1">
          <input id="matchResultFirstLegs" name="firstLegs" type="number" min="0" step="1" required aria-label="Legs Teilnehmer 1">
        </label>
        <label class="match-result-row"><span id="matchResultSecondLabel">Teilnehmer 2</span>
          <input id="matchResultSecondSets" name="secondSets" type="number" min="0" step="1" required aria-label="Sets Teilnehmer 2">
          <input id="matchResultSecondLegs" name="secondLegs" type="number" min="0" step="1" required aria-label="Legs Teilnehmer 2">
        </label>
      </div>
      <p class="subtle-copy">Erfasse für beide Seiten die gewonnenen Sets und Legs.</p>
      <div class="alert alert-error match-result-error" id="matchResultError" role="alert" hidden></div>
      <div class="form-actions">
        <button class="button button-quiet" type="button" data-close-match-result>Abbrechen</button>
        <button class="button button-primary" type="submit">Ergebnis speichern</button>
      </div>
    </form>
  </dialog>`;
}

function renderResultsStep(section) {
  const entryCount = currentTournamentEntries().length;
  const tournament = state.tournaments.find((item) => item.id === state.currentTournamentId);
  const tournamentStarted = state.currentTournamentStatus === 'running';
  const tournamentFinished = state.currentTournamentStatus === 'finished';
  const schedule = buildMatchSchedule();
  const groupPhaseEnabled = state.configuration.groupPhaseEnabled !== false;
  const hasBoards = Number(state.configuration.boardCount) >= 1;
  const readyToStart = entryCount >= 2 && entryCount <= 256 && hasDraw() && hasBoards
    && schedule.some((match) => match.phase === (groupPhaseEnabled ? 'Gruppenphase' : 'Endrunde')
      && match.firstEntryId && match.secondEntryId && (groupPhaseEnabled || match.bracketRound === 0));
  const startMessage = !hasDraw()
    ? 'Für den Start ist die Auslosung erforderlich!'
    : !hasBoards
      ? 'Für den Start muss mindestens ein Dartboard konfiguriert sein.'
    : tournamentStarted
      ? 'Das Turnier läuft. Ergebnisse aktiver Spiele können eingegeben oder geändert werden.'
      : tournamentFinished
        ? 'Das Turnier ist beendet.'
      : readyToStart
        ? 'Die Auslosung liegt vor. Das Turnier kann gestartet werden.'
      : 'Für den Turnierstart werden mindestens zwei Teilnehmer und startbare Spiele benötigt.';
  return `${stepHeading(section)}
    <div class="surface-inset form-section">
      <div class="form-section-header"><div><h2>Spielplan & Ergebnisse</h2><p class="subtle-copy">${startMessage}</p></div>${tournamentStarted || tournamentFinished ? '' : `<button class="button button-primary" id="startTournamentButton" type="button" ${readyToStart ? '' : 'disabled'}>Turnier starten</button>`}</div>
      ${tournament
    ? `${tournamentStarted || tournamentFinished ? '' : '<p class="subtle-copy">Spielplan-Vorschau · Noch nicht gespeichert.</p>'}${renderMatchSchedule(schedule)}`
    : '<div class="match-placeholder">Lege zuerst ein Turnier an, um Begegnungen und Ergebnisse zu verwalten.</div>'}
    </div>
    ${renderMatchResultDialog()}`;
}

function renderStep() {
  const section = sectionDefinitions.find((item) => item.id === state.currentStep);
  if (!section) return;
  const renderers = {
    3: renderBasicsStep,
    4: renderParticipantsStep,
    5: renderModeStep,
    6: renderRulesStep,
    7: renderDrawStep,
    8: renderClientsStep,
    9: renderBroadcastingStep,
    10: renderResultsStep
  };
  stepContentElement.innerHTML = renderers[section.id](section);
  const tournamentLocked = ['running', 'finished'].includes(state.currentTournamentStatus);
  if (tournamentLocked && [3, 4, 5, 7].includes(section.id)) {
    stepContentElement.querySelectorAll('input, select, button').forEach((control) => {
      control.disabled = true;
    });
  }
  if (tournamentLocked && section.id === 6) {
    if (state.currentTournamentStatus === 'finished') {
      stepContentElement.querySelectorAll('[data-config]').forEach((control) => {
        control.disabled = true;
      });
    } else {
      const activeRuleKey = state.activeTournamentPhase?.settings?.ruleKey;
      if (activeRuleKey) {
      stepContentElement.querySelectorAll('[data-rule-key]').forEach((card) => {
        if (card.dataset.ruleKey === activeRuleKey) {
          card.querySelectorAll('input, select, button').forEach((control) => {
            control.disabled = true;
          });
        }
      });
      }
    }
  }
  updateStepControls();
  updateWorkflowStatus();
  renderStepNavigation();
  bindStepActions();
  updateTournamentMetrics();
  renderClientQrCode();
}

function placementBracketMetrics(entryCount) {
  if (entryCount < 2) return { games: 0, min: 0, max: 0 };
  const bracketSize = nextBracketSize(entryCount);
  const firstRoundGames = entryCount - bracketSize / 2;
  const winners = placementBracketMetrics(bracketSize / 2);
  const losers = placementBracketMetrics(firstRoundGames);
  const hasBye = entryCount < bracketSize;
  return {
    games: firstRoundGames + winners.games + losers.games,
    min: Math.min(winners.min + (hasBye ? 0 : 1), losers.min + 1),
    max: Math.max(winners.max + 1, losers.max + 1)
  };
}

function calculateTournamentMetrics(participantCount, groupCount, gamesPerPair, configuration) {
  const groupEnabled = configuration.groupPhaseEnabled !== false;
  const finalEnabled = configuration.placementPhaseEnabled === true;
  const qualifiers = groupEnabled ? configuration.qualifierCount : participantCount;
  const validQualifiers = qualifiers !== null;
  const finalEntries = validQualifiers ? Math.min(participantCount, qualifiers) : null;
  const luckyEntries = validQualifiers ? participantCount - finalEntries : null;
  const luckyEnabled = groupEnabled && configuration.luckyLosers === true;

  let groupGames = 0;
  let groupMin = 0;
  let groupMax = 0;
  if (groupEnabled && participantCount > 0) {
    if (groupCount === null || gamesPerPair === null) {
      groupGames = groupMin = groupMax = null;
    } else {
      const smallSize = Math.floor(participantCount / groupCount);
      const largeGroups = participantCount % groupCount;
      const largeSize = smallSize + (largeGroups > 0 ? 1 : 0);
      const gamesInGroup = (size) => size * (size - 1) / 2 * gamesPerPair;
      groupGames = (groupCount - largeGroups) * gamesInGroup(smallSize)
        + largeGroups * gamesInGroup(smallSize + 1);
      groupMin = Math.max(0, smallSize - 1) * gamesPerPair;
      groupMax = Math.max(0, largeSize - 1) * gamesPerPair;
    }
  }

  let finalGames = 0;
  let luckyGames = 0;
  let min = groupMin;
  let max = groupMax;
  if (participantCount > 0) {
    if (!validQualifiers) {
      if (finalEnabled || luckyEnabled) min = max = null;
      if (finalEnabled) finalGames = null;
      if (luckyEnabled) luckyGames = null;
    } else {
      const final = finalEnabled
        ? configuration.placementGames
          ? placementBracketMetrics(finalEntries)
          : {
            games: Math.max(0, finalEntries - 1),
            min: finalEntries >= 2 ? 1 : 0,
            max: finalEntries >= 2 ? Math.ceil(Math.log2(finalEntries)) : 0
          }
        : { games: 0, min: 0, max: 0 };
      const lucky = luckyEnabled ? placementBracketMetrics(luckyEntries) : { games: 0, min: 0, max: 0 };
      finalGames = final.games;
      luckyGames = lucky.games;
      const routes = [];
      if (finalEntries > 0) routes.push(final);
      if (luckyEntries > 0) routes.push(lucky);
      if (groupMin !== null) min = groupMin + Math.min(...routes.map((route) => route.min));
      if (groupMax !== null) max = groupMax + Math.max(...routes.map((route) => route.max));
    }
  }
  return { groupGames, finalGames, luckyGames, min, max };
}

function updateTournamentMetrics() {
  const inputValue = (id, fallback, isValid = () => true) => {
    const input = document.getElementById(id);
    if (!input) return fallback;
    const value = Number(input.value);
    return input.value && input.validity.valid && isValid(value) ? value : null;
  };
  const groupCount = inputValue('groupCount', currentGroupCount());
  const gamesPerPair = inputValue('gamesPerPair', Number(state.configuration.gamesPerPair));
  const qualifierCount = inputValue('qualifierCount', Number(state.configuration.qualifierCount),
    (value) => largestQualifierPower(value) === value);
  const boardCount = inputValue('boardCount', Number(state.configuration.boardCount ?? '1'),
    (value) => Number.isSafeInteger(value) && value >= 1);
  const participantCountValue = currentTournamentEntries().length;
  const metrics = calculateTournamentMetrics(currentTournamentEntries().length, groupCount, gamesPerPair, {
    ...state.configuration,
    qualifierCount
  });
  const timings = state.generalSettings.timings;
  const groupDuration = estimateDurationMinutes(
    metrics.groupGames,
    getConfiguredRulePreset('groupPhase', 'group'),
    boardCount,
    timings
  );
  const luckyDuration = estimateDurationMinutes(
    metrics.luckyGames,
    getConfiguredRulePreset('luckyLosers', 'lucky'),
    boardCount,
    timings
  );
  const finalEntries = state.configuration.groupPhaseEnabled === false
    ? participantCountValue
    : qualifierCount === null ? null : Math.min(participantCountValue, qualifierCount);
  const finalDuration = metrics.finalGames === null
    ? null
    : metrics.finalGames === 0
      ? 0
      : estimatePlacementDurationMinutes(
        finalEntries,
        state.configuration.placementGames === true,
        boardCount,
        timings
      );
  const display = (value) => value === null ? '–' : String(value);
  const participantCount = document.getElementById('tournamentParticipantCount');
  if (participantCount) participantCount.textContent = String(currentTournamentEntries().length);
  const groupBadge = document.getElementById('tournamentGroupCount');
  if (groupBadge) groupBadge.textContent = groupCount === null
    ? '– Gruppen'
    : `${groupCount} ${groupCount === 1 ? 'Gruppe' : 'Gruppen'}`;
  const gamesPerPlayer = document.getElementById('tournamentGamesPerPlayer');
  if (gamesPerPlayer) gamesPerPlayer.textContent = `${display(metrics.min)}|${display(metrics.max)} Spiele/Spieler`;
  const groupGames = document.getElementById('tournamentGroupGames');
  if (groupGames) groupGames.textContent = display(metrics.groupGames);
  const luckyGames = document.getElementById('tournamentLuckyGames');
  if (luckyGames) luckyGames.textContent = display(metrics.luckyGames);
  const finalGames = document.getElementById('tournamentFinalGames');
  if (finalGames) finalGames.textContent = display(metrics.finalGames);
  const groupDurationBadge = document.getElementById('tournamentGroupDuration');
  if (groupDurationBadge) groupDurationBadge.textContent = formatDurationMinutes(groupDuration);
  const luckyDurationBadge = document.getElementById('tournamentLuckyDuration');
  if (luckyDurationBadge) luckyDurationBadge.textContent = formatDurationMinutes(luckyDuration);
  const finalDurationBadge = document.getElementById('tournamentFinalDuration');
  if (finalDurationBadge) finalDurationBadge.textContent = formatDurationMinutes(finalDuration);
}

function updateStepControls() {
  const sectionIndex = sectionDefinitions.findIndex((item) => item.id === state.currentStep);
  const previousButton = document.querySelector('[data-step-previous]');
  const nextButton = document.querySelector('[data-step-next]');
  previousButton.hidden = state.currentStep === 3;
  previousButton.disabled = sectionIndex <= 0;
  document.querySelector('.step-controls').classList.toggle('is-first-step', state.currentStep === 3);
  nextButton.hidden = sectionIndex === sectionDefinitions.length - 1;
  nextButton.disabled = state.currentStep === 3 && state.currentTournamentStatus === 'draft';
  nextButton.textContent = 'weiter';
}

function updateWorkflowStatus() {
  const badge = document.getElementById('workflowStatusBadge');
  const label = document.getElementById('workflowStatusLabel');
  if (!badge || !label) return;
  badge.dataset.status = state.currentTournamentStatus;
  label.textContent = statusLabel(state.currentTournamentStatus);
}

function bindStepActions() {
  bindParticipationFeeActions(stepContentElement.querySelector('.participation-fee-card'));

  const personAvatar = document.getElementById('personAvatar');
  const participantPreviewAvatar = document.getElementById('participantPreviewAvatar');
  const participantPreviewName = document.getElementById('participantPreviewName');
  const teamPreviewAvatar = document.getElementById('teamPreviewAvatar');
  const teamPreviewName = document.getElementById('teamPreviewName');
  const personForm = document.getElementById('personForm');
  const participantChoice = document.getElementById('participantChoice');
  const joinTeam = document.getElementById('joinTeam');
  const teamNameInput = document.getElementById('newTeamName');
  const firstName = document.getElementById('firstName');
  const lastName = document.getElementById('lastName');
  const nickname = document.getElementById('nickname');
  const gender = document.getElementById('gender');
  const participantFields = {
    preview: personForm?.querySelector('.participant-preview-field'),
    firstName: personForm?.querySelector('.person-first-name'),
    lastName: personForm?.querySelector('.person-last-name'),
    nickname: personForm?.querySelector('.person-nickname'),
    gender: personForm?.querySelector('.person-gender'),
    avatar: personForm?.querySelector('.person-image'),
    team: personForm?.querySelector('.person-team'),
    teamName: personForm?.querySelector('.person-team-name'),
    teamPreview: personForm?.querySelector('.team-preview-field'),
    actions: personForm?.querySelector('.form-actions')
  };
  let teamPairKey = null;
  let suggestedTeamName = '';
  let teamNameEdited = false;
  const updateTeamMode = () => {
    const selectedPartner = state.persons.find((person) => person.id === joinTeam?.value);
    const selectedParticipant = state.persons.find((person) => person.id === participantChoice?.value);
    const isNewParticipant = participantChoice?.value === 'new';
    const selectedTeam = teamForPersonPair(selectedParticipant?.id, selectedPartner?.id);
    const { primaryColor, secondaryColor } = avatarThemeColors();
    const hasPartner = Boolean(selectedPartner);
    const selectedFirstName = isNewParticipant ? firstName.value.trim() : selectedParticipant?.first_name || '';
    const selectedLastName = isNewParticipant ? lastName.value.trim() : selectedParticipant?.last_name || '';
    const selectedNickname = isNewParticipant ? nickname.value.trim() : selectedParticipant?.nickname || '';
    const selectedGender = isNewParticipant ? gender.value : selectedParticipant?.gender;
    const partnerDisplayName = selectedPartner
      ? selectedPartner.nickname || `${selectedPartner.first_name} ${selectedPartner.last_name}`
      : '';
    const participantDisplayName = selectedNickname || `${selectedFirstName} ${selectedLastName}`.trim();
    const defaultParticipantName = selectedNickname || selectedFirstName;
    const defaultPartnerName = selectedPartner?.nickname || selectedPartner?.first_name || '';
    const pairKey = `${selectedParticipant?.id || (isNewParticipant ? 'new' : '')}:${selectedPartner?.id || ''}`;
    const pairChanged = pairKey !== teamPairKey;
    if (pairChanged) teamNameEdited = false;
    teamPairKey = pairKey;

    participantFields.teamName.hidden = !hasPartner;
    participantFields.teamPreview.hidden = !hasPartner;
    teamNameInput.required = hasPartner;
    suggestedTeamName = selectedTeam?.name || (hasPartner ? `${defaultParticipantName} | ${defaultPartnerName}` : '');
    if (pairChanged || !teamNameEdited) teamNameInput.value = suggestedTeamName;
    teamPreviewName.textContent = teamNameInput.value;
    if (!hasPartner || !window.Avatar) return;
    const members = [
      { name: participantDisplayName, gender: selectedGender },
      {
        name: partnerDisplayName,
        gender: selectedPartner.gender
      }
    ];
    teamPreviewAvatar.src = window.Avatar.teamUrl(members, {
      size: 41,
      layout: 'stack',
      letters: 1,
      primaryColor,
      secondaryColor
    });
    teamPreviewAvatar.alt = `Avatare für ${members.map((member) => member.name).join(' und ')}`;
  };
  const updateParticipantMode = () => {
    if (!participantChoice) return;
    const selectedPerson = state.persons.find((person) => person.id === participantChoice.value);
    const isNew = participantChoice.value === 'new';
    const hasSelection = isNew || Boolean(selectedPerson);
    [participantFields.preview, participantFields.team, participantFields.actions].forEach((field) => {
      field.hidden = !hasSelection;
    });
    [participantFields.firstName, participantFields.lastName, participantFields.nickname, participantFields.gender, participantFields.avatar]
      .forEach((field) => {
        field.hidden = !isNew;
      });
    firstName.value = selectedPerson?.first_name || '';
    lastName.value = selectedPerson?.last_name || '';
    nickname.value = selectedPerson?.nickname || '';
    gender.value = selectedPerson?.gender || 'm';
    firstName.required = isNew;
    lastName.required = isNew;
    [firstName, lastName, nickname].forEach((input) => {
      input.readOnly = Boolean(selectedPerson);
    });
    gender.disabled = Boolean(selectedPerson);
    joinTeam.innerHTML = `<option value="" selected> </option>${optionsForTeamPartners(selectedPerson?.id)}`;
    teamNameInput.value = '';
    teamNameInput.required = false;
    updatePersonAvatar();
    updateTeamMode();
  };
  const updatePersonAvatar = () => {
    if (!personAvatar || !window.Avatar) return;
    const firstName = document.getElementById('firstName').value.trim();
    const nickname = document.getElementById('nickname').value.trim();
    const gender = document.getElementById('gender').value;
    const displayName = nickname || firstName;
    const { primaryColor } = avatarThemeColors();
    personAvatar.src = window.Avatar.playerUrl(displayName, {
      size: 64,
      gender,
      letters: 1,
      color: primaryColor
    });
    personAvatar.alt = displayName
      ? `Avatar für ${displayName}`
      : 'Geschlechtsspezifischer Standardavatar';
    participantPreviewAvatar.src = personAvatar.src;
    participantPreviewName.textContent = [
      [firstName, document.getElementById('lastName').value.trim()].filter(Boolean).join(' '),
      nickname ? `(${nickname})` : ''
    ].filter(Boolean).join(' ');
  };
  participantChoice?.addEventListener('change', updateParticipantMode);
  joinTeam?.addEventListener('change', updateTeamMode);
  teamNameInput?.addEventListener('input', () => {
    teamNameEdited = teamNameInput.value !== suggestedTeamName;
    teamPreviewName.textContent = teamNameInput.value;
  });
  updateParticipantMode();
  [firstName, lastName, nickname, gender].forEach((input) => {
    input?.addEventListener('input', () => {
      updatePersonAvatar();
      updateTeamMode();
    });
    input?.addEventListener('change', () => {
      updatePersonAvatar();
      updateTeamMode();
    });
  });
  updatePersonAvatar();

  const tournamentForm = document.getElementById('tournamentForm');
  const tournamentSubmit = tournamentForm?.querySelector('button[type="submit"]');
  tournamentForm?.addEventListener('input', () => { tournamentSubmit.disabled = false; });
  tournamentForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = {
      name: formData.get('name'),
      tournamentDate: formData.get('tournamentDate') || null,
      status: 'open'
    };
    const isEditing = Boolean(state.currentTournamentId);
    tournamentSubmit.disabled = true;

    try {
      const result = await apiRequest(
        isEditing
          ? `/api/tournaments/${encodeURIComponent(state.currentTournamentId)}`
          : '/api/tournaments',
        {
          method: isEditing ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        }
      );
      const tournament = result.data;
      state.currentTournamentId = tournament.id;
      state.currentTournamentName = tournament.name;
      state.currentTournamentDate = tournament.tournament_date;
      state.currentTournamentStatus = tournament.status || 'draft';
      if (!isEditing) void reportTournamentOpen(tournament.id, true);
      state.participationFeeEnabled = tournament.participation_fee_enabled === true;
      state.configuration.boardCount = tournament.dartboard_count ? String(tournament.dartboard_count) : '';
      if (!isEditing) {
        state.clientConnections = [];
        Object.keys(state.configuration).filter((key) => key.startsWith('broadcast'))
          .forEach((key) => { delete state.configuration[key]; });
        Object.assign(state.configuration, tournament.broadcast_options || {});
      }
      await loadData();
      if (!isEditing) {
        try {
          const activation = await activateClientTournament(tournament.id);
          setActiveView(8);
          if (!activation.activated && activation.reason === 'running_tournament') {
            showNotice('Turnier angelegt. Ein anderes Turnier bleibt für die Clients aktiv.', 'warning');
            return;
          }
        } catch (error) {
          setActiveView(8);
          showNotice(`Turnier angelegt, aber nicht für Clients aktiviert: ${error.message}`, 'error');
          return;
        }
      }
      showNotice(isEditing ? 'Änderungen wurden gespeichert.' : 'Turnier wurde angelegt.', 'success');
    } catch (error) {
      tournamentSubmit.disabled = false;
      showNotice(error.message, 'error');
    }
  });

  personForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (!state.currentTournamentId) {
      showNotice('Bitte zuerst ein Turnier auswählen.', 'error');
      return;
    }

    const selectedPerson = state.persons.find((person) => person.id === formData.get('participantChoice'));
    const isNewPerson = formData.get('participantChoice') === 'new';
    const teamPartnerId = formData.get('joinTeam') || null;
    const payload = {
      tournamentId: state.currentTournamentId,
      ...(selectedPerson
        ? { personId: selectedPerson.id }
        : isNewPerson
          ? {
            newPerson: {
              firstName: formData.get('firstName'),
              lastName: formData.get('lastName'),
              nickname: formData.get('nickname') || null,
              gender: formData.get('gender')
            }
          }
          : {}),
      ...(teamPartnerId
        ? { teamPartnerId, teamName: formData.get('newTeamName') }
        : {})
    };

    try {
      const result = await apiRequest('/api/tournament-participants', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      resetDraw();
      form.reset();
      await loadData();
      renderStep();
      showNotice(
        result.data.team
          ? `Team "${result.data.team.name}" wurde zum Turnier hinzugefügt.`
          : 'Teilnehmer wurde zum Turnier hinzugefügt.',
        'success'
      );
    } catch (error) {
      showNotice(error.message, 'error');
    }
  });

  document.querySelectorAll('[data-config]').forEach((control) => {
    const key = control.type === 'radio' ? control.name : control.id;
    if (key && Object.hasOwn(state.configuration, key)) {
      if (control.type === 'checkbox') control.checked = state.configuration[key];
      else if (control.type === 'radio') control.checked = control.value === state.configuration[key];
      else control.value = state.configuration[key];
    }
    if (['groupCount', 'gamesPerPair', 'qualifierCount', 'boardCount'].includes(key)) {
      control.addEventListener('input', updateTournamentMetrics);
    }
    control.addEventListener('change', async () => {
      const configKey = control.type === 'radio' ? control.name : control.id;
      if (!configKey || (control.type === 'radio' && !control.checked)) return;
      if (configKey.startsWith('broadcast')) {
        const previousValue = state.configuration[configKey] !== false;
        const tournamentId = state.currentTournamentId;
        if (!tournamentId) {
          control.checked = previousValue;
          showNotice('Bitte zuerst ein Turnier auswählen.', 'warning');
          return;
        }
        control.disabled = true;
        try {
          await apiRequest(`/api/tournaments/${encodeURIComponent(tournamentId)}/broadcast`, {
            method: 'PATCH',
            body: JSON.stringify({ option: configKey, enabled: control.checked })
          });
          const tournament = state.tournaments.find((item) => item.id === tournamentId);
          if (tournament) {
            tournament.broadcast_options = { ...tournament.broadcast_options, [configKey]: control.checked };
          }
          if (state.currentTournamentId === tournamentId) state.configuration[configKey] = control.checked;
        } catch (error) {
          control.checked = previousValue;
          showNotice(`Broadcasting-Einstellung konnte nicht gespeichert werden: ${error.message}`, 'error');
        } finally {
          control.disabled = false;
        }
        return;
      }
      if (configKey === 'boardCount') {
        const previousValue = state.configuration.boardCount ?? '';
        const tournamentId = state.currentTournamentId;
        const count = Number(control.value);
        if (!control.value || !control.validity.valid || !Number.isInteger(count)) {
          control.value = previousValue;
          updateTournamentMetrics();
          showNotice('Bitte eine gültige Boardanzahl ab 1 eingeben.', 'warning');
          return;
        }
        control.disabled = true;
        try {
          await apiRequest(`/api/tournaments/${encodeURIComponent(tournamentId)}/boards`, {
            method: 'PUT',
            body: JSON.stringify({ count })
          });
          const tournament = state.tournaments.find((item) => item.id === tournamentId);
          if (tournament) tournament.dartboard_count = count;
          if (state.currentTournamentId === tournamentId) {
            state.configuration.boardCount = String(count);
            showNotice('Die Boardanzahl wurde gespeichert.', 'success');
            void refreshClientConnections();
          }
        } catch (error) {
          control.value = previousValue;
          showNotice(
            error.message,
            error.code === 'ACTIVE_GAMES_PREVENT_BOARD_REDUCTION' ? 'warning' : 'error',
          );
        } finally {
          control.disabled = false;
        }
        updateTournamentMetrics();
        return;
      }
      const previousGroupPhaseEnabled = state.configuration.groupPhaseEnabled !== false;
      if (configKey === 'groupCount' && (!control.value || !control.validity.valid)) {
        control.value = String(currentGroupCount());
        updateTournamentMetrics();
        showNotice(`Bitte eine Gruppenzahl von 1 bis ${control.max} eingeben.`, 'warning');
        return;
      }
      if (configKey === 'gamesPerPair' && (!control.value || !control.validity.valid)) {
        control.value = state.configuration.gamesPerPair;
        updateTournamentMetrics();
        showNotice('Bitte eine gültige Anzahl an Spielen ab 1 eingeben.', 'warning');
        return;
      }
      const drawConfigurationKeys = [
        'groupCount', 'gamesPerPair', 'qualifierCount', 'groupPhaseEnabled',
        'placementPhaseEnabled', 'placementGames', 'luckyLosers'
      ];
      const phaseChanged = configKey === 'groupPhaseEnabled'
        && control.checked !== previousGroupPhaseEnabled;
      if (hasDraw() && (drawConfigurationKeys.includes(configKey))
        && (configKey !== 'groupPhaseEnabled' || phaseChanged)) {
        try {
          await apiRequest(`/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/draw`, {
            method: 'DELETE'
          });
        } catch (error) {
          if (control.type === 'checkbox') control.checked = state.configuration[configKey] === true;
          else control.value = String(state.configuration[configKey] ?? '');
          showNotice(error.message, 'error');
          return;
        }
        resetDraw();
        showNotice('Die Auslosung wurde wegen geänderter Phaseneinstellungen zurückgesetzt.', 'warning');
      }
      if (configKey === 'qualifierCount') {
        const previousValue = Number(state.configuration.qualifierCount);
        const nextValue = normalizeQualifierCount(
          Number(control.value),
          Number(control.max),
          Number.isFinite(previousValue) ? previousValue : Number(control.value)
        );
        control.value = String(nextValue);
        state.configuration[configKey] = String(nextValue);
      } else {
        state.configuration[configKey] = control.type === 'checkbox' ? control.checked : control.value;
      }
      if (configKey === 'groupCount') {
        updateTournamentMetrics();
      }
      if (configKey === 'groupPhaseEnabled' && previousGroupPhaseEnabled !== state.configuration.groupPhaseEnabled) {
        updateTournamentMetrics();
      }
      if (configKey === 'groupPhaseEnabled' && !state.configuration.groupPhaseEnabled) {
        state.configuration.luckyLosers = false;
        state.configuration.placementPhaseEnabled = true;
        const placementToggle = stepContentElement.querySelector('#placementPhaseEnabled');
        if (placementToggle) placementToggle.checked = true;
        const luckyToggle = stepContentElement.querySelector('#luckyLosers');
        if (luckyToggle) luckyToggle.checked = false;
      }
      if (control.matches('[id^="groupRanking-"]')) validateGroupRanking();
      syncPhaseDependencies();
      updateTournamentMetrics();
    });
  });
  validateGroupRanking();

  document.querySelector('[data-reset-group]')?.addEventListener('click', () => {
    const participantCount = currentTournamentEntries().length;
    const defaults = {
      groupCount: String(defaultGroupCount(participantCount)),
      gamesPerPair: '1',
      qualifierCount: String(Math.max(4, largestQualifierPower(participantCount)))
    };
    Object.entries(defaults).forEach(([id, value]) => {
      const input = document.getElementById(id);
      if (!input) return;
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
  syncPhaseDependencies();

  document.getElementById('drawButton')?.addEventListener('click', async () => {
    if (hasDraw()) {
      try {
        await apiRequest(`/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/draw`, {
          method: 'DELETE'
        });
      } catch (error) {
        showNotice(error.message, 'error');
        return;
      }
      resetDraw();
      renderStep();
      showNotice('Die Auslosung wurde zurückgesetzt.', 'success');
      return;
    }
    try {
      await performTournamentDraw();
      renderStep();
      showNotice('Die Auslosung wurde erstellt und gespeichert.', 'success');
    } catch (error) {
      renderStep();
      showNotice(error.message, 'error');
    }
  });

  document.getElementById('startTournamentButton')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await apiRequest(
        `/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/start`,
        { method: 'POST', body: JSON.stringify(tournamentStartPayload()) }
      );
      state.currentTournamentStatus = result.data.status;
      state.activeTournamentPhase = result.data.activePhase;
      const tournament = state.tournaments.find((item) => item.id === state.currentTournamentId);
      if (tournament) tournament.status = result.data.status;
      await loadData();
      await loadTournamentMatches();
      renderStep();
      showNotice('Das Turnier wurde gestartet.', 'success');
    } catch (error) {
      button.disabled = false;
      showNotice(error.message, 'error');
    }
  });

  stepContentElement.querySelectorAll('[data-match-id]').forEach((button) => {
    button.addEventListener('click', () => openMatchResultDialog(button.dataset.matchId));
  });
  stepContentElement.querySelectorAll('[data-close-match-result]').forEach((button) => {
    button.addEventListener('click', () => document.getElementById('matchResultDialog')?.close());
  });
  document.getElementById('matchResultForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const record = state.tournamentMatches.find((match) => match.id === form.dataset.matchId);
    if (!record || record.participants?.length !== 2) {
      showNotice('Die Spielteilnehmer konnten nicht geladen werden.', 'error');
      return;
    }
    const participants = record.participants.slice().sort((left, right) => left.slot - right.slot);
    const values = [
      'matchResultFirstSets',
      'matchResultFirstLegs',
      'matchResultSecondSets',
      'matchResultSecondLegs'
    ].map((id) => Number(document.getElementById(id).value));
    if (!values.every(Number.isSafeInteger)) {
      showNotice('Bitte gültige Set- und Leg-Ergebnisse eingeben.', 'error');
      return;
    }
    const submitButton = form.querySelector('[type="submit"]');
    const errorPanel = document.getElementById('matchResultError');
    submitButton.disabled = true;
    errorPanel.hidden = true;
    try {
      await apiRequest(
        `/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/matches/${encodeURIComponent(record.id)}/result`,
        {
          method: 'PUT',
          body: JSON.stringify({
            results: participants.map((participant, index) => ({
              tournamentEntryId: participant.tournamentEntryId,
              setsWon: values[index * 2],
              legsWon: values[index * 2 + 1]
            }))
          })
        }
      );
      document.getElementById('matchResultDialog').close();
      await loadTournamentMatches();
      renderStep();
      showNotice('Das Ergebnis wurde gespeichert.', 'success');
    } catch (error) {
      errorPanel.textContent = error.message;
      errorPanel.hidden = false;
    } finally {
      submitButton.disabled = false;
    }
  });

  stepContentElement.querySelectorAll('[data-entry-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.dataset.entryDelete;
      if (!window.confirm('Diese Turnierteilnahme wirklich entfernen?')) return;
      try {
        await apiRequest(`/api/tournament-entries/${encodeURIComponent(id)}`, { method: 'DELETE' });
        resetDraw();
        showNotice('Teilnahme wurde entfernt.', 'success');
        await loadData();
        renderStep();
      } catch (error) {
        showNotice(error.message, error.code === 'CLIENT_HAS_ACTIVE_GAME' ? 'warning' : 'error');
      }
    });
  });
}

function validateGroupRanking() {
  const controls = [...stepContentElement.querySelectorAll('[id^="groupRanking-"]')];
  if (!controls.length) return;

  const values = controls.map((control) => control.value);
  const nonBlankValues = values.filter(Boolean);
  const duplicateValues = new Set(nonBlankValues.filter((value, index) => nonBlankValues.indexOf(value) !== index));
  const firstBlankIndex = values.indexOf('');
  const hasGap = firstBlankIndex !== -1 && values.slice(firstBlankIndex + 1).some(Boolean);
  const error = stepContentElement.querySelector('#groupRankingError');

  controls.forEach((control, index) => {
    const invalid = duplicateValues.has(values[index])
      || (firstBlankIndex !== -1 && index > firstBlankIndex && values[index] !== '');
    control.classList.toggle('is-invalid', invalid);
    if (invalid) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
  });
  if (error) error.hidden = duplicateValues.size === 0 && !hasGap;
}

async function loadData() {
  dataGeneration += 1;
  refreshHeaderStatuses();
  refreshClientStatus();
  try {
    const previousEntryCount = currentTournamentEntries().length;
    const [tournaments, persons, teams, entries] = await Promise.all([
      apiRequest('/api/tournaments'),
      apiRequest('/api/persons'),
      apiRequest('/api/teams'),
      apiRequest('/api/tournament-entries')
    ]);
    state.tournaments = tournaments.data || [];
    state.persons = persons.data || [];
    state.teams = teams.data || [];
    state.entries = entries.data || [];
    const entryCountChanged = previousEntryCount !== currentTournamentEntries().length;
    const drawnEntryIds = [
      ...(state.drawGroups || []).flat(),
      ...(state.drawBracketEntries || []).filter(Boolean)
    ].map((entry) => entry.id);
    const currentEntryIds = new Set(currentTournamentEntries().map((entry) => entry.id));
    const drawParticipantsChanged = hasDraw()
      && (drawnEntryIds.length !== currentEntryIds.size
        || drawnEntryIds.some((entryId) => !currentEntryIds.has(entryId)));
    if (entryCountChanged) {
      resetPhaseDefaults(currentTournamentEntries().length);
    }
    if (entryCountChanged || drawParticipantsChanged) {
      resetDraw();
    }
    renderTournaments();
    const currentTournament = state.tournaments.find((item) => item.id === state.currentTournamentId);
    if (currentTournament) {
      state.currentTournamentName = currentTournament.name;
      state.currentTournamentDate = currentTournament.tournament_date;
      state.currentTournamentStatus = currentTournament.status || state.currentTournamentStatus;
      state.participationFeeEnabled = currentTournament.participation_fee_enabled === true;
      if (['running', 'finished'].includes(state.currentTournamentStatus)) {
        await loadTournamentMatches();
      } else {
        state.tournamentMatches = [];
        state.plannedMatches = [];
        state.activeTournamentPhase = null;
      }
      updateWorkflowStatus();
      updateStepControls();
    }
    if (state.currentTournamentId && !state.tournaments.some((item) => item.id === state.currentTournamentId)) {
      state.currentTournamentId = null;
      state.participationFeeEnabled = true;
      state.tournamentMatches = [];
      state.plannedMatches = [];
      state.activeTournamentPhase = null;
      resetTournamentRuleConfiguration();
      resetPhaseDefaults(0);
    }
    updateTournamentMetrics();
    if (state.currentStep === 4 || state.currentStep === 7 || state.currentStep === 10 || (state.currentStep === 5 && entryCountChanged)) {
      renderStep();
    }
  } catch (error) {
    document.getElementById('tournamentsList').innerHTML = '<div class="loading-state">Turniere konnten nicht geladen werden. Prüfe die Verbindung und aktualisiere die Ansicht.</div>';
    showNotice(`Die Verwaltungsdaten konnten nicht vollständig geladen werden: ${error.message}`, 'error');
  }
}

let dataGeneration = 0;
let participantsRefreshPending = false;
async function refreshParticipants() {
  const tournamentId = state.currentTournamentId;
  if (participantsRefreshPending || !tournamentId || state.activeView !== 3 || state.currentStep !== 4) return;
  participantsRefreshPending = true;
  const generation = dataGeneration;
  try {
    const [persons, teams, entries] = await Promise.all([
      apiRequest('/api/persons'), apiRequest('/api/teams'), apiRequest('/api/tournament-entries')
    ]);
    if (generation !== dataGeneration || state.currentTournamentId !== tournamentId
      || state.activeView !== 3 || state.currentStep !== 4) return;
    if (JSON.stringify([persons.data, teams.data, entries.data])
      === JSON.stringify([state.persons, state.teams, state.entries])) return;
    const previousIds = currentTournamentEntries().map((entry) => entry.id).sort();
    state.persons = persons.data;
    state.teams = teams.data;
    state.entries = entries.data;
    const currentIds = currentTournamentEntries().map((entry) => entry.id).sort();
    if (previousIds.length !== currentIds.length) resetPhaseDefaults(currentIds.length);
    if (JSON.stringify(previousIds) !== JSON.stringify(currentIds)) resetDraw();
    updateTournamentMetrics();
    const entriesList = document.getElementById('entriesList');
    const count = document.getElementById('entriesCount');
    if (entriesList) entriesList.innerHTML = renderEntryTiles();
    if (count) count.textContent = `(${currentIds.length})`;
    const choice = document.getElementById('participantChoice');
    const partner = document.getElementById('joinTeam');
    if (choice && partner) {
      const selected = choice.value;
      const selectedPartner = partner.value;
      choice.innerHTML = `<option value=""> </option><option value="new">Teilnehmer anlegen</option>${optionsForUnregisteredParticipants()}`;
      choice.value = selected;
      if (selected && !choice.value) {
        choice.dispatchEvent(new Event('change'));
      } else {
        partner.innerHTML = `<option value=""> </option>${optionsForTeamPartners(selected)}`;
        partner.value = selectedPartner;
        if (selectedPartner && !partner.value) partner.dispatchEvent(new Event('change'));
      }
    }
    const feeCard = document.querySelector('.participation-fee-card');
    if (feeCard) {
      const template = document.createElement('template');
      template.innerHTML = renderParticipationFeeSection();
      feeCard.replaceWith(template.content.firstElementChild);
      bindParticipationFeeActions(document.querySelector('.participation-fee-card'));
    }
  } catch (error) {
    console.error('Could not synchronize tournament participants:', error);
    showNotice('Die Turnierteilnehmer konnten nicht aktualisiert werden.', 'error');
  } finally {
    participantsRefreshPending = false;
  }
}

async function activateClientTournament(id) {
  const result = await apiRequest(`/api/tournaments/${encodeURIComponent(id)}/client-activation`, {
    method: 'PUT'
  });
  return result.data;
}

// Tells the dashboard which tournament is open here; keepalive lets the request outlive a closing tab.
async function reportTournamentOpen(id, open) {
  if (!id) return;
  try {
    await apiRequest(`/api/tournaments/${encodeURIComponent(id)}/frontend-open`, {
      method: 'PUT',
      body: JSON.stringify({ open }),
      keepalive: true
    });
  } catch (error) {
    showNotice(`Das Dashboard konnte nicht informiert werden: ${error.message}`, 'error');
  }
}

async function openTournament(id) {
  const tournament = state.tournaments.find((item) => item.id === id);
  if (!tournament) return;
  if (['draft', 'open'].includes(tournament.status || 'draft')) {
    try {
      const activation = await activateClientTournament(tournament.id);
      if (!activation.activated && activation.reason === 'running_tournament') {
        showNotice('Ein anderes Turnier läuft bereits und bleibt für die Clients aktiv.', 'warning');
      }
    } catch (error) {
      showNotice(`Das Turnier konnte nicht für Clients aktiviert werden: ${error.message}`, 'error');
      return;
    }
  }
  const tournamentChanged = state.currentTournamentId !== tournament.id;
  state.currentTournamentId = tournament.id;
  void reportTournamentOpen(tournament.id, true);
  if (tournamentChanged) {
    resetTournamentRuleConfiguration();
    resetPhaseDefaults(currentTournamentEntries().length);
  }
  Object.keys(state.configuration).filter((key) => key.startsWith('broadcast'))
    .forEach((key) => { delete state.configuration[key]; });
  Object.assign(state.configuration, tournament.broadcast_options || {});
  state.currentTournamentName = tournament.name;
  state.currentTournamentDate = tournament.tournament_date;
  state.currentTournamentStatus = tournament.status || 'draft';
  state.participationFeeEnabled = tournament.participation_fee_enabled === true;
  state.configuration.boardCount = tournament.dartboard_count ? String(tournament.dartboard_count) : '';
  state.clientConnections = [];
  state.currentStep = ['running', 'finished'].includes(state.currentTournamentStatus) ? 10 : 3;
  state.tournamentMatches = [];
  state.plannedMatches = [];
  state.activeTournamentPhase = null;
  resetDraw();
  try {
    const savedDraw = await apiRequest(`/api/tournaments/${encodeURIComponent(tournament.id)}/draw`);
    if (savedDraw.data) restoreTournamentDraw(savedDraw.data);
    else resetPhaseDefaults(currentTournamentEntries().length);
    if (['running', 'finished'].includes(state.currentTournamentStatus)) {
      await loadTournamentMatches();
    }
  } catch (error) {
    resetDraw();
    resetPhaseDefaults(currentTournamentEntries().length);
    showNotice(`Die gespeicherte Auslosung konnte nicht geladen werden: ${error.message}`, 'error');
  }
  setActiveView(state.currentStep);
}

document.addEventListener('click', (event) => {
  const newTournamentControl = event.target.closest('[data-new-tournament]');
  if (newTournamentControl) {
    event.preventDefault();
    void reportTournamentOpen(state.currentTournamentId, false);
    state.currentTournamentId = null;
    state.currentTournamentName = 'Neues Turnier';
    state.currentTournamentDate = null;
    state.currentTournamentStatus = 'draft';
    state.participationFeeEnabled = true;
    state.configuration.boardCount = '1';
    state.clientConnections = [];
    state.tournamentMatches = [];
    state.plannedMatches = [];
    state.activeTournamentPhase = null;
    state.currentStep = 3;
    resetTournamentRuleConfiguration();
    resetPhaseDefaults(0);
    resetDraw();
    setActiveView(3);
    return;
  }

  const viewControl = event.target.closest('[data-view]');
  if (viewControl) {
    event.preventDefault();
    setActiveView(viewControl.dataset.view);
    return;
  }

  const tournamentControl = event.target.closest('[data-open-tournament]');
  if (tournamentControl) {
    void openTournament(tournamentControl.dataset.openTournament);
  }
});

stepContentElement.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-disconnect-client]');
  if (!button || !state.currentTournamentId) return;
  try {
    await apiRequest(`/api/tournaments/${encodeURIComponent(state.currentTournamentId)}/clients/${encodeURIComponent(button.dataset.disconnectClient)}`, {
      method: 'DELETE'
    });
    await refreshClientConnections();
    showNotice('Der Client wurde getrennt.', 'success');
  } catch (error) {
    showNotice(error.message, 'error');
  }
});

document.querySelector('[data-step-previous]').addEventListener('click', () => {
  const sectionIndex = sectionDefinitions.findIndex((section) => section.id === state.currentStep);
  if (sectionIndex > 0) setActiveView(sectionDefinitions[sectionIndex - 1].id);
});

document.querySelector('[data-step-next]').addEventListener('click', () => {
  const sectionIndex = sectionDefinitions.findIndex((section) => section.id === state.currentStep);
  if (sectionIndex >= 0 && sectionIndex < sectionDefinitions.length - 1) {
    setActiveView(sectionDefinitions[sectionIndex + 1].id);
  }
});

document.getElementById('refreshButton').addEventListener('click', loadData);

document.getElementById('broadcastStatus').addEventListener('click', () => {
  if (document.getElementById('broadcastStatus').disabled) return;
  const displayWindow = window.open('/display', '_blank');
  if (displayWindow) displayWindow.opener = null;
  else showNotice('Das Broadcasting-Fenster wurde vom Browser blockiert.', 'error');
});

window.addEventListener('pagehide', () => { void reportTournamentOpen(state.currentTournamentId, false); });
window.addEventListener('pageshow', () => { void reportTournamentOpen(state.currentTournamentId, true); });

resetPhaseDefaults(0);
renderStepNavigation();
renderStep();
renderTournaments();
loadData();
loadGeneralSettings();
window.setInterval(refreshHeaderStatuses, 15000);
window.setInterval(refreshClientStatus, 5000);
window.setInterval(refreshClientConnections, 5000);
window.setInterval(refreshParticipants, 5000);
window.setInterval(refreshTournamentMatches, 2000);
