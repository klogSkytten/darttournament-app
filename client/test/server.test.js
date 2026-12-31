const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { createServer } = require('node:net');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function makeElements() {
  const ids = [
    'boardLabel', 'tournamentCard', 'heading', 'message', 'retry', 'registration', 'registrationForm',
    'participantChoice', 'joinTeam', 'newPersonFields', 'firstName', 'lastName',
    'nickname', 'gender', 'registerParticipant', 'registrationStatus',
    'teamMode', 'teamFields', 'entryCount', 'entriesList', 'tournamentDate',
    'tournamentStatus', 'gameMode', 'matchListView', 'matchList',
    'gameView', 'gameContent', 'backToMatches',
    'backendHealthStatus', 'databaseHealthStatus',
    'fullscreenToggle', 'fullscreenStatus',
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, {
    textContent: '', hidden: false, value: '', options: [], handlers: {}, attributes: {},
    addEventListener(event, callback) { this.handlers[event] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    svg: { innerHTML: '' },
    querySelector(selector) { return selector === 'svg' ? this.svg : null; },
    replaceChildren() { this.options = []; this.value = ''; },
    add(option) { this.options.push(option); },
  }]));
  elements.gender.value = 'm';
  elements.gameView.hidden = true;
  elements.teamMode.checked = false;
  elements.registrationForm.reset = () => {
    for (const id of ['participantChoice', 'joinTeam', 'firstName', 'lastName', 'nickname']) elements[id].value = '';
    elements.gender.value = 'm';
  };
  return elements;
}

test('client route and its assets are served without capturing unrelated paths', async () => {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, ['src/index.js'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  try {
    const base = `http://127.0.0.1:${port}`;
    let response;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) break;
      try {
        response = await fetch(`${base}/client`);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    assert.ok(response, `Client did not start: ${output}`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Dartturnier Client/);
    const page = await (await fetch(`${base}/client`)).text();
    assert.match(page, new RegExp(`v${require('../package.json').version.replaceAll('.', '\\.')}`));
    assert.doesNotMatch(page, /Deine Spiele/);
    assert.match(page, /id="fullscreenToggle"[^>]+aria-label="Vollbild aktivieren"/);
    assert.equal((await fetch(`${base}/client/app.js`)).status, 200);
    for (const asset of ['logo-wordmark.svg', 'logo-icon.svg', 'bg-board.css', 'avatar.global.js']) {
      assert.equal((await fetch(`${base}/client/${asset}`)).status, 200);
    }
    assert.equal((await fetch(`${base}/clients`)).status, 404);
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  }
});

test('fullscreen control enters and exits fullscreen while keeping its accessible state in sync', async () => {
  const elements = makeElements();
  const documentHandlers = {};
  let fullscreenElement = null;
  const document = {
    fullscreenEnabled: true,
    get fullscreenElement() { return fullscreenElement; },
    getElementById: (id) => elements[id],
    addEventListener(event, callback) { documentHandlers[event] = callback; },
    documentElement: {
      requestFullscreen: async () => {
        fullscreenElement = document.documentElement;
        documentHandlers.fullscreenchange();
      },
    },
    exitFullscreen: async () => {
      fullscreenElement = null;
      documentHandlers.fullscreenchange();
    },
  };
  const context = vm.createContext({
    document,
    window: {
      setTimeout() {},
      setInterval() {},
      Avatar: { playerUrl: () => 'avatar', teamUrl: () => 'team-avatar' },
    },
    Date,
    Intl,
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url) => {
      const results = {
        '/api/health': { status: 'ok', service: 'backend' },
        '/api/ready': { ok: true, checks: { database: 'ok' } },
        '/api/client/tournament': { ok: true, data: { id: 't', name: 'Test', status: 'open' } },
        '/api/client/session': { ok: true, data: { tournament: { id: 't', name: 'Test', status: 'open' }, boardNumber: 1 } },
        '/api/client/registration-options': { ok: true, data: { persons: [], entries: [] } },
      };
      return { ok: true, json: async () => results[url] };
    },
    console,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(elements.fullscreenToggle.disabled, false);
  assert.equal(elements.fullscreenToggle.attributes['aria-pressed'], 'false');
  await elements.fullscreenToggle.handlers.click();
  assert.equal(fullscreenElement, document.documentElement);
  assert.equal(elements.fullscreenToggle.attributes['aria-label'], 'Vollbild beenden');
  assert.equal(elements.fullscreenToggle.attributes['aria-pressed'], 'true');
  await elements.fullscreenToggle.handlers.click();
  assert.equal(fullscreenElement, null);
  assert.equal(elements.fullscreenToggle.attributes['aria-label'], 'Vollbild aktivieren');
  assert.equal(elements.fullscreenToggle.attributes['aria-pressed'], 'false');
});

test('registration refresh synchronizes entries without losing the form and keeps singles available for teams', async () => {
  const elements = makeElements();
  const ada = { id: 'ada', first_name: 'Ada', last_name: 'Test', registered: true };
  const bea = { id: 'bea', first_name: 'Bea', last_name: 'Test', registered: false };
  let data = {
    persons: [ada, bea],
    entries: [{ person_id: 'ada', team_name: null, members: [{ ...ada, gender: 'w' }] }]
  };
  let now = 0;
  let nextUpdate;
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: {
      setTimeout: (callback) => { nextUpdate = callback; },
      setInterval() {},
      Avatar: { playerUrl: () => 'avatar', teamUrl: () => 'team-avatar' }
    },
    Date: Object.assign(function (...args) { return new globalThis.Date(...args); }, { now: () => now }),
    Intl,
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url) => {
      const results = {
        '/api/health': { status: 'ok', service: 'backend' },
        '/api/ready': { ok: true, checks: { database: 'ok' } },
        '/api/client/tournament': { ok: true, data: { id: 't', name: 'Test', status: 'open', tournament_date: '2026-12-02' } },
        '/api/client/session': { ok: true, data: { tournament: { id: 't', name: 'Test', status: 'open' }, boardNumber: 1 } },
        '/api/client/registration-options': { ok: true, data }
      };
      return { ok: true, json: async () => results[url] };
    },
    console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(elements.participantChoice.options.map((option) => option.value), ['', 'new', 'bea']);
  assert.equal(elements.entryCount.textContent, '(1)');
  assert.match(elements.entriesList.innerHTML, /Ada Test/);
  assert.equal(elements.tournamentStatus.textContent, 'offen');
  assert.equal(elements.tournamentDate.textContent, '02.12.2026');
  context.updateTournamentDetails({ status: 'open', tournament_date: null });
  assert.equal(elements.tournamentDate.textContent, 'noch nicht terminiert');
  elements.teamMode.checked = true;
  elements.teamMode.handlers.change();
  assert.ok(!elements.participantChoice.options.some((option) => option.value === 'ada'));
  assert.ok(elements.joinTeam.options.some((option) => option.value === 'ada'));
  assert.equal(elements.joinTeam.options.find((option) => option.value === 'ada').text, 'Ada Test');
  elements.participantChoice.value = 'bea';
  data = { persons: [ada, { ...bea, registered: true }], entries: [] };
  now = 5000;
  await nextUpdate();
  assert.ok(!elements.participantChoice.options.some((option) => option.value === 'bea'));
  assert.equal(elements.participantChoice.value, '');
  assert.ok(elements.joinTeam.options.some((option) => option.value === 'bea'));
  elements.participantChoice.value = 'new';
  elements.firstName.value = 'Unfinished';
  data = { persons: [ada], entries: [
    { person_id: null, team_name: '<Team>', members: [{ ...ada, gender: 'w' }, { ...bea, gender: 'w' }] }
  ] };
  now = 10000;
  await nextUpdate();
  assert.equal(elements.firstName.value, 'Unfinished');
  assert.equal(elements.participantChoice.value, 'new');
  assert.match(elements.entriesList.innerHTML, /&lt;Team&gt;/);
  assert.doesNotMatch(elements.entriesList.innerHTML, /<Team>/);
  assert.equal(elements.entryCount.textContent, '(1)');
});

test('client registers, reports lost assignments and permits an explicit retry', async () => {
  const elements = makeElements();
  const tournament = { id: 'first', name: 'Turnier A', status: 'open' };
  const responses = [
    [200, { ok: true, data: null }],
    [200, { ok: true, data: tournament }],
    [201, { ok: true, data: { tournament, boardNumber: 1 } }],
    [200, { ok: true, data: { persons: [], entries: [] } }],
    [200, { ok: true, data: tournament }],
    [403, { code: 'BOARD_ASSIGNMENT_LOST', detail: 'Zuordnung verloren' }],
    [200, { ok: true, data: tournament }],
    [200, { ok: true, data: tournament }],
    [201, { ok: true, data: { tournament, boardNumber: 2 } }],
  ];
  const requests = [];
  let now = 0;
  let nextUpdate;
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout: (callback) => { nextUpdate = callback; }, setInterval() {} },
    Date: { now: () => now },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url, options) => {
      if (url === '/api/health') return { ok: true, json: async () => ({ status: 'ok', service: 'backend' }) };
      if (url === '/api/ready') return { ok: true, json: async () => ({ ok: true, checks: { database: 'ok' } }) };
      requests.push({ url, options });
      if (!responses.length) throw new Error('offline');
      const [status, data] = responses.shift();
      return { ok: status < 400, status, json: async () => data };
    },
    console: { error() {} },
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  vm.runInContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.heading.textContent, 'Aktuell ist kein Turnier aktiv.');
  assert.equal(elements.boardLabel.hidden, true);
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Turnier A');
  assert.equal(elements.boardLabel.textContent, 'Dartboard 1');
  assert.equal(elements.boardLabel.hidden, false);
  assert.equal(elements.message.textContent, '');
  assert.equal(elements.registration.hidden, false);
  now += 15000;
  await nextUpdate();
  assert.equal(elements.message.textContent, 'Zuordnung verloren');
  assert.equal(elements.boardLabel.hidden, true);
  assert.equal(elements.retry.hidden, false);
  await nextUpdate();
  assert.equal(requests.filter((request) => request.url === '/api/client/session').length, 2);
  elements.retry.handlers.click();
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Turnier A');
  assert.equal(elements.boardLabel.textContent, 'Dartboard 2');
  assert.equal(JSON.parse(requests.filter((request) => request.url === '/api/client/session').at(-1).options.body).retry, true);
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Verbindung zum Backend fehlgeschlagen.');
});

test('running tournament displays the assigned board match list', async () => {
  const elements = makeElements();
  const tournament = { id: 'tournament', name: 'Finale', status: 'running' };
  const match = {
    id: 'match-7',
    matchNumber: 7,
    roundNumber: 1,
    status: 'scheduled',
    phaseName: 'Gruppenphase',
    rules: {
      setsToWin: 1, legsToWin: 3, startingScore: 501,
      startRule: 'single_in', checkoutRule: 'double_out', bullOutRule: 'classic',
    },
    participants: [
      { slot: 1, name: '<Alex>', setsWon: 1, legsWon: 2 },
      { slot: 2, name: 'Bea', setsWon: 0, legsWon: 1 },
    ],
  };
  const setMatch = {
    ...match,
    id: 'match-8',
    matchNumber: 8,
    status: 'scheduled',
    rules: { ...match.rules, setsToWin: 2 },
    participants: [
      { slot: 1, name: 'Chris', setsWon: 1, legsWon: 3 },
      { slot: 2, name: 'Dana', setsWon: 0, legsWon: 2 },
    ],
  };
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout() {}, setInterval() {} },
    Date: { now: () => 1 },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url) => {
      const responses = {
        '/api/health': { ok: true, json: async () => ({ status: 'ok', service: 'backend' }) },
        '/api/ready': { ok: true, json: async () => ({ ok: true, checks: { database: 'ok' } }) },
        '/api/client/tournament': { ok: true, json: async () => ({ ok: true, data: tournament }) },
        '/api/client/session': { ok: true, json: async () => ({ ok: true, data: { tournament, boardNumber: 2 } }) },
        '/api/client/matches': { ok: true, json: async () => ({ ok: true, data: { boardNumber: 2, totalMatches: 100, matches: [match, setMatch] } }) },
      };
      return responses[url];
    },
    console: { error() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.registration.hidden, true);
  assert.equal(elements.gameMode.hidden, false);
  assert.equal(elements.matchListView.hidden, false);
  assert.equal(elements.gameView.hidden, true);
  context.renderMatches([match, { ...setMatch, status: 'in_progress' }], 100);
  const cards = elements.matchList.innerHTML.match(/<button[\s\S]*?<\/button>/g);
  assert.equal(cards.length, 2);
  assert.match(cards[0], /aria-label="Spiel 007 öffnen:/);
  assert.match(cards[0], /<span class="match-card-number" aria-hidden="true"[^>]*>007<\/span>/);
  assert.match(cards[1], /<span class="match-card-number" aria-hidden="true"[^>]*>008<\/span>/);
  assert.match(cards[0], /<strong>&lt;Alex&gt;<\/strong>\s*<span class="match-card-score">2<\/span>\s*<span class="match-card-center">vs\.<\/span>\s*<span class="match-card-score">1<\/span>\s*<strong>Bea<\/strong>/);
  assert.match(cards[1], /<strong>Chris<\/strong>\s*<span class="match-card-score">1<\/span>\s*<span class="match-card-center">vs\.<\/span>\s*<span class="match-card-score">0<\/span>\s*<strong>Dana<\/strong>/);
  assert.match(cards[1], /class="match-card is-running"[^>]+data-match-id="match-8"/);
  assert.match(cards[0], / disabled title="Ein anderes Spiel läuft bereits auf diesem Dartboard\."/);
  assert.doesNotMatch(cards[1], / disabled/);
  elements.matchList.handlers.click({ target: { closest: () => ({ disabled: true, dataset: { matchId: match.id } }) } });
  assert.equal(elements.gameView.hidden, true);
  context.renderMatches([match, setMatch], 99);
  assert.doesNotMatch(elements.matchList.innerHTML, / disabled/);
  assert.match(elements.matchList.innerHTML, /class="match-card-number" aria-hidden="true"[^>]*>07<\/span>/);
  assert.match(elements.matchList.innerHTML, /&lt;Alex&gt;/);
  assert.doesNotMatch(elements.matchList.innerHTML, /<Alex>/);
  assert.doesNotMatch(elements.matchList.innerHTML, /Spiel 7|Gruppenphase|X01 501|Double Out/);
});

test('opening a match starts its game view and submits a complete visit with the active session', async () => {
  const elements = makeElements();
  const tournament = { id: 'tournament', name: 'Finale', status: 'running' };
  const match = {
    id: 'match-7',
    status: 'scheduled',
    rules: {
      setsToWin: 1, legsToWin: 3, startingScore: 501,
      startRule: 'single_in', checkoutRule: 'double_out', bullOutRule: 'pdc',
    },
    parties: [
      { id: 'entry-a', slot: 1, name: 'Team Ada', members: [
        { id: 'person-a', name: 'Ada Test', firstName: 'Ada', lastName: 'Test', nickname: null },
        { id: 'person-aa', name: 'Alex Aster', firstName: 'Alex', lastName: 'Aster', nickname: null },
      ] },
      { id: 'entry-b', slot: 2, name: 'Bea', members: [{ id: 'person-b', name: 'Bea Berg', firstName: 'Bea', lastName: 'Berg', nickname: null }] },
    ],
  };
  const snapshot = {
    currentSet: 1, currentLeg: 1, currentEntryId: 'entry-a', currentPlayerId: 'person-a',
    legStartingEntryId: 'entry-a',
    remainingScores: { 'entry-a': 100, 'entry-b': 100 },
    openedEntries: { 'entry-a': true, 'entry-b': false },
    nextTeamPlayerIds: { 'entry-a': 'person-a', 'entry-b': 'person-b' },
    setsWon: { 'entry-a': 0, 'entry-b': 0 },
    legsWon: { 'entry-a': 0, 'entry-b': 0 },
    legsInSet: { 'entry-a': 0, 'entry-b': 0 },
    winnerEntryId: null, playerStats: {}, lastVisits: {},
  };
  const gamePayload = (status, revision) => {
    const visit = {
      id: 'visit-a', turnNumber: 1, setNumber: 1, legNumber: 1,
      tournamentEntryId: 'entry-a', playerId: 'person-a',
      darts: [{ kind: 'number', value: 0, multiplier: 1 }, { kind: 'number', value: 0, multiplier: 1 }, { kind: 'number', value: 0, multiplier: 1 }],
      startScore: 501, endScore: 501, awardedPoints: 0, dartsThrown: 3,
      wasBust: false, checkout: false, checkoutAttempts: 0, openedAtStart: true,
    };
    return { match, game: {
      status, revision, setup: revision === 0 ? {} : {
        teamFirstThrowers: { 'entry-a': 'person-a', 'entry-b': 'person-b' },
        bullOffWinnerEntryId: null,
      },
      snapshot, visits: revision >= 2 ? [visit] : [],
      lastVisits: revision >= 2 ? [visit] : [], winnerEntryId: null,
      checkoutRoutes: [
        { score: 80, dartsRequired: 2, route: ['T20', 'D10'] },
        { score: 100, dartsRequired: 2, route: ['T20', 'D20'] },
      ],
      statistics: match.parties.map((party) => ({
        tournamentEntryId: party.id, points: 0, darts: 0,
        average: party.id === 'entry-a' ? 42.5 : null,
        checkoutAttempts: 0, successfulCheckouts: 0, checkoutRate: null,
        members: party.members.map((member, index) => ({
          personId: member.id, name: member.name, points: 0, darts: 0,
          average: index === 0 ? 99.99 : null,
        })),
      })),
    } };
  };
  let game = gamePayload('ready', 0);
  const requests = [];
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout() {}, setInterval() {} },
    Date: { now: () => 1 },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url, options = {}) => {
      if (url === '/api/health') return { ok: true, json: async () => ({ status: 'ok', service: 'backend' }) };
      if (url === '/api/ready') return { ok: true, json: async () => ({ ok: true, checks: { database: 'ok' } }) };
      if (url === '/api/client/tournament') return { ok: true, json: async () => ({ ok: true, data: tournament }) };
      if (url === '/api/client/session') return { ok: true, json: async () => ({
        ok: true, data: { tournament, boardNumber: 1, activeSessionId: JSON.parse(options.body).sessionId }
      }) };
      if (url === '/api/client/matches') return { ok: true, json: async () => ({
        ok: true, data: { boardNumber: 1, totalMatches: 1, matches: [{
          id: match.id, matchNumber: 1, status: 'scheduled', participants: [
            { slot: 1, name: 'Ada', setsWon: 0, legsWon: 0 },
            { slot: 2, name: 'Bea', setsWon: 0, legsWon: 0 },
          ]
        }] }
      }) };
      requests.push({ url, options });
      if (url.endsWith('/game')) return { ok: true, json: async () => ({ ok: true, data: game }) };
      if (url.endsWith('/start')) {
        game = gamePayload(match.rules.bullOutRule === 'no_bullout' ? 'ready' : 'playing', 1);
        return { ok: true, json: async () => ({ ok: true, data: game }) };
      }
      if (url.endsWith('/visits')) {
        game = gamePayload('playing', 2);
        return { ok: true, json: async () => ({ ok: true, data: game }) };
      }
      if (url.endsWith('/visits/1')) {
        game = gamePayload('playing', 3);
        return { ok: true, json: async () => ({ ok: true, data: game }) };
      }
      throw new Error(`Unexpected request: ${url}`);
    },
    console: { error() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));

  elements.matchList.handlers.click({ target: { closest: () => ({ dataset: { matchId: match.id } }) } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.matchListView.hidden, true);
  assert.equal(elements.gameView.hidden, false);
  assert.equal(elements.tournamentCard.hidden, true);
  assert.match(elements.gameContent.innerHTML, /Spiel starten/);
  assert.match(elements.gameContent.innerHTML, /game-start-score">501<\/h1>/);
  assert.doesNotMatch(elements.gameContent.innerHTML, /X01 501|PDC-Bull-Off/);
  assert.match(elements.gameContent.innerHTML, /Wurf auf das Bullseye\. Es muss das Bullseye oder Single Bull getroffen werden\. Das höhere Feld fängt an\./);
  assert.doesNotMatch(elements.gameContent.innerHTML, /Wähle die Partei, die das Bull-Off gewonnen hat\./);
  assert.match(elements.gameContent.innerHTML, /class="game-setup-entries"/);
  assert.match(elements.gameContent.innerHTML, /class="game-actions game-start-actions"/);

  match.rules.bullOutRule = 'classic';
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /Wurf auf das Bullseye\. Wer näher dran ist, fängt an\./);
  match.rules.bullOutRule = 'pdc';

  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'start-game' } }) } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(elements.gameContent.innerHTML, /class="game-score-record">0 Sets - 0 Legs/);
  assert.match(elements.gameContent.innerHTML, /class="game-score-average">[\s\S]*<span>42\.50<\/span>/);
  assert.doesNotMatch(elements.gameContent.innerHTML, /99\.99|Statistik|Letzte Aufnahmen|Dart auswählen/);
  assert.doesNotMatch(elements.gameContent.innerHTML, /data-action="correct-visit"/);
  assert.match(elements.gameContent.innerHTML, /class="game-current-turn"><strong>Ada<\/strong> ist an der Reihe/);
  assert.match(elements.gameContent.innerHTML, /class="game-score-name">Team Ada<\/strong>/);
  const [ada, teammate] = match.parties[0].members;
  const opponent = match.parties[1].members[0];
  const originalMembers = [ada, teammate, opponent].map((member) => ({ ...member }));
  ada.nickname = '<Ass>';
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /class="game-current-turn"><strong>&lt;Ass&gt;<\/strong> ist an der Reihe/);
  ada.nickname = null;
  Object.assign(opponent, { firstName: 'Ada', lastName: 'Berg', name: 'Ada Berg' });
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /class="game-current-turn"><strong>Ada T\.<\/strong> ist an der Reihe/);
  Object.assign(teammate, { firstName: 'Ada', lastName: 'Thiel', name: 'Ada Thiel' });
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /class="game-current-turn"><strong>Ada Test<\/strong> ist an der Reihe/);
  teammate.nickname = 'Alex';
  opponent.nickname = 'Bea';
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /class="game-current-turn"><strong>Ada<\/strong> ist an der Reihe/);
  Object.assign(ada, { firstName: 'Anna Maria', lastName: 'Test', name: 'Anna Maria Test' });
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /class="game-current-turn"><strong>Anna Maria<\/strong> ist an der Reihe/);
  [ada, teammate, opponent].forEach((member, index) => Object.assign(member, originalMembers[index]));
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /class="game-checkout-route"[^>]+aria-label="Checkout-Weg: T20, D20"[\s\S]*<span>T20<\/span><span>D20<\/span>/);
  assert.equal((elements.gameContent.innerHTML.match(/class="game-checkout-route"/g) || []).length, 2);
  assert.match(elements.gameContent.innerHTML, /<span class="game-checkout-route" aria-hidden="true"><\/span>/);
  const emptyDarts = elements.gameContent.innerHTML.match(/<div class="game-darts">([\s\S]*?)<\/div>/);
  assert.ok(emptyDarts);
  assert.equal(emptyDarts[1], '');
  const keypad = elements.gameContent.innerHTML.match(/<div class="game-keypad">([\s\S]*?)<\/div>/)[1];
  assert.equal((keypad.match(/<button\b/g) || []).length, 21);
  assert.match(keypad, />20<\/button>\s*<button[^>]+data-action="bull"/);
  assert.match(elements.gameContent.innerHTML, /class="game-controls">[\s\S]*>Double<\/button>[\s\S]*>Triple<\/button>[\s\S]*>0<\/button>[\s\S]*>Bouncer<\/button>/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '0' } }) } });
  assert.match(elements.gameContent.innerHTML, /class="game-darts"><button[^>]+class="game-dart"/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'select-current-dart', index: '0' } }) } });
  assert.match(elements.gameContent.innerHTML, /class="game-dart is-selected" data-action="select-current-dart"/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '20' } }) } });
  assert.match(elements.gameContent.innerHTML, /class="game-darts"><button[^>]+>S20<\/button><\/div>/);
  assert.match(elements.gameContent.innerHTML, /aria-label="Checkout-Weg: T20, D10"[\s\S]*<span>T20<\/span><span>D10<\/span>/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'select-current-dart', index: '0' } }) } });
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '0' } }) } });
  assert.match(elements.gameContent.innerHTML, /aria-label="Checkout-Weg: T20, D20"[\s\S]*<span>T20<\/span><span>D20<\/span>/);
  assert.equal((elements.gameContent.innerHTML.match(/data-action="select-current-dart"/g) || []).length, 1);
  for (let index = 1; index < 3; index += 1) {
    elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '0' } }) } });
    if (index === 1) {
      assert.match(elements.gameContent.innerHTML, /<span class="game-checkout-route" aria-hidden="true"><\/span>/);
    }
  }
  await new Promise((resolve) => setImmediate(resolve));
  const visitRequest = requests.find((request) => request.url.endsWith('/visits'));
  assert.ok(visitRequest);
  assert.deepEqual(JSON.parse(visitRequest.options.body).darts, [
    { kind: 'number', value: 0, multiplier: 1 },
    { kind: 'number', value: 0, multiplier: 1 },
    { kind: 'number', value: 0, multiplier: 1 },
  ]);
  assert.match(visitRequest.options.headers['X-Client-Session'], /^[0-9a-f-]{36}$/);
  assert.match(elements.gameContent.innerHTML, /<button class="game-score is-current" type="button" data-action="correct-visit" data-turn="1">[\s\S]*?<strong class="game-score-name">Team Ada<\/strong>[\s\S]*?<span class="game-score-last-visit">[\s\S]*?<span class="visually-hidden">Letzte Aufnahme korrigieren<\/span>[\s\S]*?<\/button>/);
  assert.match(elements.gameContent.innerHTML, /<div class="game-score">\s*<strong class="game-score-name">Bea<\/strong>/);

  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'correct-visit', turn: '1' } }) } });
  assert.match(elements.gameContent.innerHTML, /<h2>Aufnahme korrigieren<\/h2>/);
  assert.doesNotMatch(elements.gameContent.innerHTML, /Aufnahme 1 korrigieren|Korrekturmodus:/);
  assert.match(elements.gameContent.innerHTML, /class="game-correction-row">[\s\S]*class="game-correction-actions">[\s\S]*data-action="cancel-correction"[\s\S]*aria-label="Abbrechen"[\s\S]*data-action="save-correction"[\s\S]*aria-label="Korrektur bestätigen"/);
  assert.doesNotMatch(elements.gameContent.innerHTML, /<div class="game-actions">/);
  const cancelButton = elements.gameContent.innerHTML.match(/<button[^>]+game-correction-cancel[^>]*>([\s\S]*?)<\/button>/);
  const confirmButton = elements.gameContent.innerHTML.match(/<button[^>]+game-correction-save[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(cancelButton && /<svg/.test(cancelButton[1]));
  assert.ok(confirmButton && /<svg/.test(confirmButton[1]));
  assert.equal(cancelButton[1].replace(/<[^>]*>/g, '').trim(), '');
  assert.equal(confirmButton[1].replace(/<[^>]*>/g, '').trim(), '');
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'cancel-correction' } }) } });

  const opponentVisit = {
    ...game.game.visits[0], turnNumber: 2, tournamentEntryId: 'entry-b',
    darts: [{ kind: 'number', value: 17, multiplier: 1 }],
  };
  game.game.visits.push(opponentVisit);
  game.game.lastVisits.push(opponentVisit);
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /<button class="game-score" type="button" data-action="correct-visit" data-turn="2">[\s\S]*?<strong class="game-score-name">Bea<\/strong>/);
  elements.gameContent.handlers.click({ target: { closest: (selector) => {
    assert.equal(selector, '[data-action]');
    return { dataset: { action: 'correct-visit', turn: '2' } };
  } } });
  assert.match(elements.gameContent.innerHTML, /<h2>Aufnahme korrigieren<\/h2>[\s\S]*>S17<\/button>/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'cancel-correction' } }) } });
  game.game.visits.pop();
  game.game.lastVisits.pop();

  game = gamePayload('awaiting_confirmation', 2);
  game.game.winnerEntryId = 'entry-a';
  game.game.visits[0].startScore = 40;
  game.game.visits[0].darts = [{ kind: 'number', value: 20, multiplier: 2 }];
  await context.openGame(match.id);
  assert.match(elements.gameContent.innerHTML, /Spiel beendet/);
  assert.match(elements.gameContent.innerHTML, /Team Ada hat gewonnen\./);
  game.game.winnerEntryId = 'entry-b';
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /Bea hat gewonnen\./);
  opponent.nickname = '<Bea>';
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /&lt;Bea&gt; hat gewonnen\./);
  Object.assign(opponent, { nickname: null, firstName: 'Ada', lastName: 'Berg', name: 'Ada Berg' });
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /Ada B\. hat gewonnen\./);
  Object.assign(opponent, { lastName: 'Thiel', name: 'Ada Thiel' });
  context.renderGame();
  assert.match(elements.gameContent.innerHTML, /Ada Thiel hat gewonnen\./);
  Object.assign(opponent, originalMembers[2]);
  game.game.winnerEntryId = 'entry-a';
  context.renderGame();
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'continue-correction' } }) } });
  assert.match(elements.gameContent.innerHTML, /Aufnahme korrigieren/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'cancel-correction' } }) } });
  assert.match(elements.gameContent.innerHTML, /Spiel beendet/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'continue-correction' } }) } });
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '20' } }) } });
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '5' } }) } });
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'number', value: '5' } }) } });
  assert.match(elements.gameContent.innerHTML, />S20<\/button>[\s\S]*>S5<\/button>[\s\S]*>S5<\/button>/);
  elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action: 'save-correction' } }) } });
  await new Promise((resolve) => setImmediate(resolve));
  const correctionRequest = requests.find((request) => request.url.endsWith('/visits/1'));
  assert.equal(correctionRequest.options.method, 'PUT');
  assert.deepEqual(JSON.parse(correctionRequest.options.body).darts, [
    { kind: 'number', value: 20, multiplier: 1 },
    { kind: 'number', value: 5, multiplier: 1 },
    { kind: 'number', value: 5, multiplier: 1 },
  ]);
  assert.match(elements.gameContent.innerHTML, /<h2>Aufnahme<\/h2>/);
  assert.doesNotMatch(elements.gameContent.innerHTML, /Spiel beendet/);

  elements.backToMatches.handlers.click();
  assert.equal(elements.tournamentCard.hidden, false);
});

async function correctionFixture() {
  const elements = makeElements();
  const match = {
    id: 'match-1',
    rules: { setsToWin: 1, legsToWin: 3, startingScore: 501, startRule: 'single_in', checkoutRule: 'double_out', bullOutRule: 'pdc' },
    parties: [
      { id: 'a', name: 'Team Ada', members: [
        { id: 'ada', name: 'Ada A', firstName: 'Ada', lastName: 'A' },
        { id: 'alex', name: 'Alex A', firstName: 'Alex', lastName: 'A' },
      ] },
      { id: 'b', name: 'Bea', members: [{ id: 'bea', name: 'Bea B', firstName: 'Bea', lastName: 'B' }] },
    ],
  };
  const visit = {
    turnNumber: 1, tournamentEntryId: 'b', startScore: 100, openedAtStart: true,
    darts: Array.from({ length: 3 }, () => ({ kind: 'number', value: 0, multiplier: 1 })),
  };
  let game = {
    status: 'playing', revision: 1, setup: {}, winnerEntryId: null,
    snapshot: {
      currentSet: 1, currentLeg: 1, currentEntryId: 'a', currentPlayerId: 'ada',
      remainingScores: { a: 100, b: 100 }, openedEntries: { a: true, b: true },
      setsWon: { a: 0, b: 0 }, legsWon: { a: 0, b: 0 },
    },
    visits: [visit], lastVisits: [visit], statistics: [], checkoutRoutes: [],
  };
  let correctionResponse = null;
  let failCorrection = false;
  let failVisit = false;
  let failRefresh = false;
  const requests = [];
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout() {}, setInterval() {} },
    Date: { now: () => 1 },
    fetch: async (url, options = {}) => {
      if (url === '/api/client/tournament') return { ok: true, json: async () => ({ ok: true, data: null }) };
      if (url === '/api/health') return { ok: true, json: async () => ({ status: 'ok', service: 'backend' }) };
      if (url === '/api/ready') return { ok: true, json: async () => ({ ok: true, checks: { database: 'ok' } }) };
      requests.push({ url, options });
      if (url.endsWith('/game')) {
        if (failRefresh) return { ok: false, json: async () => ({ detail: 'Aktualisierung fehlgeschlagen' }) };
        return { ok: true, json: async () => ({ data: { match, game: structuredClone(game) } }) };
      }
      if (url.endsWith('/visits/1')) {
        if (failCorrection) return { ok: false, json: async () => ({
          detail: 'Übertragung fehlgeschlagen', code: failCorrection === true ? undefined : failCorrection,
        }) };
        game = correctionResponse ? structuredClone(correctionResponse) : structuredClone(game);
        game.revision += 1;
        return { ok: true, json: async () => ({ data: { match, game: structuredClone(game) } }) };
      }
      if (url.endsWith('/visits')) {
        if (failVisit) return { ok: false, json: async () => ({
          detail: 'Übertragung fehlgeschlagen', code: failVisit === true ? undefined : failVisit,
        }) };
        return { ok: true, json: async () => ({ data: { match, game: structuredClone(game) } }) };
      }
      throw new Error(`Unexpected request: ${url}`);
    },
    console: { error() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  await context.openGame(match.id);
  return {
    elements, requests, game, match, context,
    click(action, extra = {}) {
      elements.gameContent.handlers.click({ target: { closest: () => ({ dataset: { action, ...extra } }) } });
    },
    respondWith(nextGame) { correctionResponse = nextGame; },
    failCorrection(value) { failCorrection = value; },
    failVisit(value) { failVisit = value; },
    failRefresh(value) { failRefresh = value; },
    setServerGame(value) { game = structuredClone(value); },
  };
}

function displayedScores(fixture) {
  return Array.from(
    fixture.elements.gameContent.innerHTML.matchAll(/<strong class="game-score-remaining">(\d+)<\/strong>/g),
    (match) => Number(match[1]),
  );
}

test('bust highlights each dart of the last visit without adding a visible badge', async () => {
  const fixture = await correctionFixture();
  vm.runInContext(`
    currentGame.lastVisits = [
      { tournamentEntryId: 'a', turnNumber: 2, wasBust: true,
        darts: [{ kind: 'number', value: 20, multiplier: 3 }, { kind: 'number', value: 5, multiplier: 1 }] },
      { tournamentEntryId: 'b', turnNumber: 1, wasBust: false,
        darts: [{ kind: 'number', value: 19, multiplier: 1 }] },
    ];
    renderGame();
  `, fixture.context);
  const html = fixture.elements.gameContent.innerHTML;
  assert.match(html, /<span class="game-dart is-bust">T20<\/span><span class="game-dart is-bust">S5<\/span>/);
  assert.match(html, /<span class="visually-hidden">Überworfen<\/span>/);
  assert.match(html, /<span class="game-dart">S19<\/span>/);
  assert.doesNotMatch(html, />Bust</);
  assert.equal((html.match(/class="game-dart is-bust"/g) || []).length, 2);

  vm.runInContext('currentGame.lastVisits[0].darts.pop(); renderGame();', fixture.context);
  assert.equal((fixture.elements.gameContent.innerHTML.match(/class="game-dart is-bust"/g) || []).length, 1);
});

test('remaining scores preview the active visit without sending individual darts', async (t) => {
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const sentVisits = (fixture) => fixture.requests.filter((request) => request.url.endsWith('/visits'));
  await t.test('updates and corrects individual darts before submitting the complete visit', async () => {
    const f = await correctionFixture();
    assert.deepEqual(displayedScores(f), [100, 100]);
    f.click('number', { value: '20' });
    assert.deepEqual(displayedScores(f), [80, 100]);
    assert.equal(vm.runInContext('currentGame.snapshot.remainingScores.a', f.context), 100);
    assert.equal(sentVisits(f).length, 0);

    f.click('number', { value: '5' });
    assert.deepEqual(displayedScores(f), [75, 100]);
    assert.equal(sentVisits(f).length, 0);
    f.click('select-current-dart', { index: '1' });
    f.click('number', { value: '10' });
    assert.deepEqual(displayedScores(f), [70, 100]);
    assert.equal(sentVisits(f).length, 0);

    f.click('bouncer');
    assert.deepEqual(displayedScores(f), [70, 100]);
    assert.equal(sentVisits(f).length, 1);
    assert.deepEqual(JSON.parse(sentVisits(f)[0].options.body).darts, [
      { kind: 'number', value: 20, multiplier: 1 },
      { kind: 'number', value: 10, multiplier: 1 },
      { kind: 'bouncer' },
    ]);
    await settle();
    assert.deepEqual(displayedScores(f), [100, 100]);
  });

  for (const { rule, multiplier, expected } of [
    { rule: 'double_in', multiplier: '2', expected: 60 },
    { rule: 'master_in', multiplier: '3', expected: 40 },
  ]) {
    await t.test(`${rule} ignores darts before opening and counts the opening dart`, async () => {
      const f = await correctionFixture();
      f.match.rules.startRule = rule;
      const game = structuredClone(f.game);
      game.snapshot.openedEntries.a = false;
      const lastDart = expected === 60 ? 'D20' : 'D10';
      game.checkoutRoutes = [{ score: expected, dartsRequired: 2, route: ['S20', lastDart] }];
      f.setServerGame(game);
      await f.context.openGame('match-1');
      f.click('number', { value: '20' });
      assert.deepEqual(displayedScores(f), [100, 100]);
      f.click('select-current-dart', { index: '0' });
      f.click('multiplier', { value: multiplier });
      f.click('number', { value: '20' });
      assert.deepEqual(displayedScores(f), [expected, 100]);
      assert.match(f.elements.gameContent.innerHTML, new RegExp(`Checkout-Weg: S20, ${lastDart}`));
      f.click('number', { value: '0' });
      assert.deepEqual(displayedScores(f), [expected, 100]);
      assert.equal(sentVisits(f).length, 0);
    });
  }

  await t.test('a bust restores the visit start score and is submitted immediately', async () => {
    const f = await correctionFixture();
    const game = structuredClone(f.game);
    game.snapshot.remainingScores.a = 40;
    f.setServerGame(game);
    await f.context.openGame('match-1');
    f.click('number', { value: '20' });
    assert.deepEqual(displayedScores(f), [20, 100]);
    assert.equal(sentVisits(f).length, 0);
    f.click('number', { value: '20' });
    assert.deepEqual(displayedScores(f), [40, 100]);
    assert.equal(sentVisits(f).length, 1);
    assert.equal(JSON.parse(sentVisits(f)[0].options.body).darts.length, 2);
    await settle();
  });

  await t.test('a checkout displays zero and is submitted immediately', async () => {
    const f = await correctionFixture();
    const game = structuredClone(f.game);
    game.snapshot.remainingScores.a = 40;
    f.setServerGame(game);
    await f.context.openGame('match-1');
    f.click('multiplier', { value: '2' });
    f.click('number', { value: '20' });
    assert.deepEqual(displayedScores(f), [0, 100]);
    assert.equal(sentVisits(f).length, 1);
    assert.equal(JSON.parse(sentVisits(f)[0].options.body).darts.length, 1);
    await settle();
  });

  await t.test('also previews the first visit before a no-bull-off game starts', async () => {
    const f = await correctionFixture();
    f.match.rules.bullOutRule = 'no_bullout';
    const game = structuredClone(f.game);
    game.status = 'ready';
    game.setup.teamFirstThrowers = { a: 'ada', b: 'bea' };
    f.setServerGame(game);
    await f.context.openGame('match-1');
    f.click('number', { value: '20' });
    assert.deepEqual(displayedScores(f), [80, 100]);
    assert.equal(sentVisits(f).length, 0);
  });

  await t.test('does not apply an unconfirmed visit to a refreshed player or retry', async () => {
    const f = await correctionFixture();
    f.failVisit('GAME_REVISION_CONFLICT');
    f.click('number', { value: '20' });
    f.click('number', { value: '5' });
    f.click('number', { value: '10' });
    assert.deepEqual(displayedScores(f), [65, 100]);
    await settle();
    assert.deepEqual(displayedScores(f), [100, 100]);
    assert.match(f.elements.gameContent.innerHTML, /Übertragung fehlgeschlagen/);
    const updated = structuredClone(f.game);
    updated.revision += 1;
    updated.snapshot.currentEntryId = 'b';
    updated.snapshot.currentPlayerId = 'bea';
    updated.snapshot.remainingScores.b = 95;
    f.setServerGame(updated);
    f.click('refresh-game');
    await settle();
    assert.deepEqual(displayedScores(f), [100, 95]);
    f.failVisit(false);
    f.click('retry-visit');
    assert.deepEqual(displayedScores(f), [100, 95]);
    await settle();
  });
});

test('correction preserves and revalidates the unfinished visit', async (t) => {
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  await t.test('cancelling restores darts, selection and multiplier without switching corrections', async () => {
    const f = await correctionFixture();
    f.click('number', { value: '20' });
    f.click('select-current-dart', { index: '0' });
    f.click('multiplier', { value: '2' });
    f.click('correct-visit', { turn: '1' });
    assert.deepEqual(displayedScores(f), [100, 100]);
    assert.equal(f.elements.backToMatches.disabled, true);
    f.click('number', { value: '5' });
    f.click('correct-visit', { turn: '1' });
    assert.match(f.elements.gameContent.innerHTML, />S5<\/button>/);
    f.click('cancel-correction');
    assert.deepEqual(displayedScores(f), [80, 100]);
    assert.match(f.elements.gameContent.innerHTML, /class="game-dart is-selected"[^>]*>S20<\/button>/);
    assert.equal(f.elements.backToMatches.disabled, false);
    f.click('number', { value: '2' });
    assert.match(f.elements.gameContent.innerHTML, />D2<\/button>/);
  });

  await t.test('a compatible changed score restores the draft without submitting it', async () => {
    const f = await correctionFixture();
    f.click('number', { value: '20' });
    f.click('number', { value: '5' });
    f.click('correct-visit', { turn: '1' });
    const corrected = structuredClone(f.game);
    corrected.snapshot.remainingScores.a = 80;
    f.respondWith(corrected);
    f.click('save-correction');
    await settle();
    assert.deepEqual(displayedScores(f), [55, 100]);
    assert.match(f.elements.gameContent.innerHTML, /data-action="select-current-dart"[^>]*>S20<\/button>[\s\S]*data-action="select-current-dart"[^>]*>S5<\/button>/);
    assert.equal(f.requests.filter((request) => request.url.endsWith('/visits')).length, 0);
    f.click('number', { value: '10' });
    await settle();
    assert.deepEqual(displayedScores(f), [80, 100]);
    const request = f.requests.find((item) => item.url.endsWith('/visits'));
    assert.deepEqual(JSON.parse(request.options.body).darts.map((dart) => dart.value), [20, 5, 10]);
  });

  for (const scenario of [
    { name: 'another team player', change: (game) => { game.snapshot.currentPlayerId = 'alex'; }, reason: /Spieler, Leg oder Wurfreihenfolge/ },
    { name: 'another party', change: (game) => { game.snapshot.currentEntryId = 'b'; game.snapshot.currentPlayerId = 'bea'; }, reason: /Spieler, Leg oder Wurfreihenfolge/ },
    { name: 'another leg', change: (game) => { game.snapshot.currentLeg = 2; }, reason: /Spieler, Leg oder Wurfreihenfolge/ },
    { name: 'another turn', change: (game) => { game.visits.push({ ...game.visits[0], turnNumber: 2 }); }, reason: /Spieler, Leg oder Wurfreihenfolge/ },
    { name: 'finished game', change: (game) => { game.status = 'awaiting_confirmation'; game.winnerEntryId = 'a'; }, reason: /Das Spiel läuft nicht mehr/ },
    { name: 'bust', change: (game) => { game.snapshot.remainingScores.a = 20; }, reason: /Aufnahme wäre mit dem neuen Spielstand bereits beendet/ },
    { name: 'checkout', double: true, change: (game) => { game.snapshot.remainingScores.a = 40; }, reason: /Aufnahme wäre mit dem neuen Spielstand bereits beendet/ },
  ]) {
    await t.test(`keeps the draft visible for ${scenario.name}`, async () => {
      const f = await correctionFixture();
      if (scenario.double) f.click('multiplier', { value: '2' });
      f.click('number', { value: '20' });
      f.click('correct-visit', { turn: '1' });
      const corrected = structuredClone(f.game);
      scenario.change(corrected);
      f.respondWith(corrected);
      f.click('save-correction');
      await settle();
      assert.match(f.elements.gameContent.innerHTML, scenario.reason);
      assert.match(f.elements.gameContent.innerHTML, /Aufnahme von Ada/);
      assert.match(f.elements.gameContent.innerHTML, new RegExp(`class="game-dart">${scenario.double ? 'D20' : 'S20'}<`));
      assert.equal(f.elements.backToMatches.disabled, true);
      f.click('number', { value: '1' });
      assert.equal(f.requests.filter((request) => request.url.endsWith('/visits')).length, 0);
      f.elements.backToMatches.handlers.click();
      assert.equal(f.elements.gameView.hidden, false);
      f.click('discard-suspended-draft');
      assert.doesNotMatch(f.elements.gameContent.innerHTML, /Zwischengespeicherte Aufnahme/);
      assert.equal(f.elements.backToMatches.disabled, false);
    });
  }

  await t.test('a failed correction keeps the draft through retry and cancellation', async () => {
    const f = await correctionFixture();
    f.click('number', { value: '20' });
    f.click('correct-visit', { turn: '1' });
    f.failCorrection(true);
    f.click('save-correction');
    await settle();
    assert.match(f.elements.gameContent.innerHTML, /Übertragung fehlgeschlagen/);
    f.click('correct-visit', { turn: '1' });
    f.click('cancel-correction');
    assert.match(f.elements.gameContent.innerHTML, /Übertragung fehlgeschlagen/);
    f.click('discard-pending');
    assert.match(f.elements.gameContent.innerHTML, /data-action="select-current-dart"[^>]*>S20<\/button>/);
    f.click('correct-visit', { turn: '1' });
    f.click('save-correction');
    await settle();
    f.failCorrection(false);
    f.click('retry-visit');
    await settle();
    assert.match(f.elements.gameContent.innerHTML, /data-action="select-current-dart"[^>]*>S20<\/button>/);
  });

  await t.test('another correction can make a suspended draft usable again', async () => {
    const f = await correctionFixture();
    f.click('number', { value: '20' });
    f.click('correct-visit', { turn: '1' });
    const incompatible = structuredClone(f.game);
    incompatible.snapshot.remainingScores.a = 20;
    f.respondWith(incompatible);
    f.click('save-correction');
    await settle();
    assert.match(f.elements.gameContent.innerHTML, /Zwischengespeicherte Aufnahme/);
    f.click('correct-visit', { turn: '1' });
    f.respondWith(f.game);
    f.click('save-correction');
    await settle();
    assert.doesNotMatch(f.elements.gameContent.innerHTML, /Zwischengespeicherte Aufnahme/);
    assert.match(f.elements.gameContent.innerHTML, /data-action="select-current-dart"[^>]*>S20<\/button>/);
  });

  await t.test('a revision conflict requires a successful refresh before restoring the draft', async () => {
    const f = await correctionFixture();
    f.click('number', { value: '20' });
    f.click('correct-visit', { turn: '1' });
    f.failCorrection('GAME_REVISION_CONFLICT');
    f.click('save-correction');
    await settle();
    assert.match(f.elements.gameContent.innerHTML, /data-action="discard-pending" disabled/);
    f.click('discard-pending');
    assert.match(f.elements.gameContent.innerHTML, /Spielstand aktualisieren/);
    f.failRefresh(true);
    f.click('refresh-game');
    await settle();
    assert.match(f.elements.gameContent.innerHTML, /Aktualisierung fehlgeschlagen/);
    assert.match(f.elements.gameContent.innerHTML, /data-action="discard-pending" disabled/);
    const updated = structuredClone(f.game);
    updated.revision += 1;
    updated.snapshot.currentPlayerId = 'bea';
    f.setServerGame(updated);
    f.failRefresh(false);
    f.click('refresh-game');
    await settle();
    f.click('discard-pending');
    assert.match(f.elements.gameContent.innerHTML, /Spieler, Leg oder Wurfreihenfolge/);
    assert.match(f.elements.gameContent.innerHTML, /class="game-dart">S20</);
  });
});

test('health icons reflect backend and database failures and recovery', async () => {
  const elements = makeElements();
  let backend = true;
  let database = true;
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout() {}, setInterval() {} },
    Date,
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url) => {
      if (url === '/api/client/tournament') return { ok: true, json: async () => ({ ok: true, data: null }) };
      if (!backend) throw new Error('offline');
      if (url === '/api/health') return { ok: true, json: async () => ({ status: 'ok', service: 'backend' }) };
      return { ok: database, json: async () => ({ ok: database, checks: { database: database ? 'ok' : 'error' } }) };
    },
    console: { error() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(elements.backendHealthStatus.className, /is-available/);
  assert.match(elements.backendHealthStatus.svg.innerHTML, /<rect/);
  assert.match(elements.databaseHealthStatus.svg.innerHTML, /m16 19 2 2 4-4/);
  database = false;
  await vm.runInContext('refreshHealth()', context);
  assert.match(elements.backendHealthStatus.className, /is-available/);
  assert.match(elements.databaseHealthStatus.className, /is-unavailable/);
  assert.match(elements.databaseHealthStatus.svg.innerHTML, /m17 17 5 5/);
  backend = false;
  await vm.runInContext('refreshHealth()', context);
  assert.match(elements.backendHealthStatus.className, /is-unavailable/);
  assert.match(elements.backendHealthStatus.svg.innerHTML, /m2 2 20 20/);
  assert.match(elements.databaseHealthStatus.className, /is-unavailable/);
  backend = true;
  database = true;
  await vm.runInContext('refreshHealth()', context);
  assert.match(elements.backendHealthStatus.className, /is-available/);
  assert.match(elements.databaseHealthStatus.svg.innerHTML, /m16 19 2 2 4-4/);
});

test('participant registration retains failed input and discards it on tournament start', async () => {
  const elements = makeElements();
  const tournament = { id: 'first', name: 'Turnier A', status: 'open' };
  const person = { id: 'partner', first_name: 'Bea', last_name: 'Test', nickname: null };
  const options = { persons: [person], entries: [] };
  const responses = [
    [200, { ok: true, data: tournament }],
    [201, { ok: true, data: { tournament, boardNumber: 1 } }],
    [200, { ok: true, data: options }],
    [409, { detail: 'Ein Teammitglied ist bereits angemeldet.' }],
    [201, { ok: true, data: { team: { name: 'Alex | Bea' } } }],
    [200, { ok: true, data: options }],
    [200, { ok: true, data: { ...tournament, status: 'running' } }],
  ];
  const requests = [];
  let nextUpdate;
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout: (callback) => { nextUpdate = callback; }, setInterval() {} },
    Date: { now: () => 0 },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url, options) => {
      if (url === '/api/health') return { ok: true, json: async () => ({ status: 'ok', service: 'backend' }) };
      if (url === '/api/ready') return { ok: true, json: async () => ({ ok: true, checks: { database: 'ok' } }) };
      if (url === '/api/client/matches') {
        return { ok: true, json: async () => ({ ok: true, data: { boardNumber: 1, totalMatches: 0, matches: [] } }) };
      }
      requests.push({ url, options });
      const [status, data] = responses.shift();
      return { ok: status < 400, status, json: async () => data };
    },
    console: { error() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  elements.participantChoice.value = 'new';
  elements.participantChoice.handlers.change();
  assert.equal(elements.firstName.required, true);
  elements.firstName.value = 'Alex';
  elements.lastName.value = 'Test';
  elements.teamMode.checked = true;
  elements.joinTeam.value = 'partner';
  await elements.registrationForm.handlers.submit({ preventDefault() {} });
  assert.equal(elements.firstName.value, 'Alex');
  assert.match(elements.registrationStatus.textContent, /bereits angemeldet/);
  assert.deepEqual(JSON.parse(requests.at(-1).options.body), {
    newPerson: { firstName: 'Alex', lastName: 'Test', nickname: null, gender: 'm' },
    teamPartnerId: 'partner',
  });
  await elements.registrationForm.handlers.submit({ preventDefault() {} });
  assert.equal(elements.registrationStatus.textContent, 'Team "Alex | Bea" wurde zum Turnier hinzugefügt.');
  elements.participantChoice.value = 'new';
  elements.firstName.value = 'Unsaved';
  await nextUpdate();
  assert.equal(elements.registration.hidden, true);
  assert.equal(elements.firstName.value, '');
  assert.equal(elements.gameMode.hidden, false);
  assert.match(elements.matchList.textContent, /keine Spiele zugewiesen/);
});
