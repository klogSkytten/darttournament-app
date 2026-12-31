const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

async function createApp() {
  const element = () => ({
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    setAttribute() {},
    querySelector(selector) { return selector === 'svg' ? element() : null; },
    querySelectorAll() { return []; }
  });
  const ids = [
    'notice', 'tournamentCount', 'runningCount', 'finishedCount', 'tournamentsList',
    'tournamentEmptyTemplate', 'tournamentParticipantCount', 'tournamentGroupCount',
    'tournamentGamesPerPlayer', 'tournamentGroupGames', 'tournamentLuckyGames', 'tournamentFinalGames',
    'tournamentGroupDuration', 'tournamentLuckyDuration', 'tournamentFinalDuration',
    'workflowStatusBadge', 'workflowStatusLabel', 'workflowTournamentName',
    'refreshButton',
    'backendHealthStatus', 'databaseHealthStatus', 'broadcastStatus', 'clientsStatus'
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, element()]));
  const selectors = Object.fromEntries([
    '[data-step-content]', '[data-step-nav]', '[data-step-previous]',
    '[data-step-next]', '.step-controls'
  ].map((selector) => [selector, element()]));
  const responses = {
    '/api/tournaments': [],
    '/api/persons': [],
    '/api/teams': [],
    '/api/tournament-entries': [],
    '/api/settings': {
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
    }
  };
  const requests = [];
  const documentHandlers = {};
  const windowHandlers = {};
  const context = vm.createContext({
    document: {
      getElementById: (id) => elements[id] || null,
      querySelector: (selector) => selectors[selector] || null,
      querySelectorAll: () => [],
      addEventListener(event, callback) { (documentHandlers[event] ||= []).push(callback); }
    },
    window: {
      setInterval() {}, setTimeout() {}, clearTimeout() {},
      addEventListener(event, callback) { windowHandlers[event] = callback; }
    },
    fetch: async (url, options = {}) => {
      requests.push({ url, options });
      const data = Object.hasOwn(responses, url)
        ? responses[url]
        : url.endsWith('/draw') ? null : [];
      return {
        ok: true,
        json: async () => ({ ok: true, data, checks: { database: 'ok' } })
      };
    },
    console
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  vm.runInContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));
  return { context, responses, requests, elements, selectors, documentHandlers, windowHandlers };
}

test('broadcast options are restored per tournament and highscores can be enabled', async () => {
  const { context, responses } = await createApp();
  responses['/api/tournaments'] = [
    { id: 'one', name: 'One', status: 'open', broadcast_options: { broadcastNextMatches: false } },
    { id: 'two', name: 'Two', status: 'open', broadcast_options: { broadcastCurrentMatches: false } }
  ];
  await vm.runInContext('loadData()', context);
  await vm.runInContext("openTournament('one')", context);
  assert.equal(vm.runInContext('state.configuration.broadcastNextMatches', context), false);
  await vm.runInContext("openTournament('two')", context);
  assert.equal(vm.runInContext('state.configuration.broadcastNextMatches', context), undefined);
  assert.equal(vm.runInContext('state.configuration.broadcastCurrentMatches', context), false);
  const markup = vm.runInContext("renderBroadcastingStep({id: 9, title: 'Broadcasting'})", context);
  assert.doesNotMatch(markup, /id="broadcastHighscores"[^>]* disabled>/);
  assert.match(markup, /id="broadcastPlacementQualification"[^>]* disabled>/);
  assert.match(markup, /Siegerpräsentation/);
  assert.match(markup, /id="broadcastWinnerPresentation"[^>]* checked>/);
});

test('opening the draw notifies broadcasting only for the active tournament', async () => {
  const { context, responses, requests } = await createApp();
  vm.runInContext("state.currentTournamentId = 't'; state.configuration.groupCount = '3'", context);
  responses['/api/client/tournament'] = { id: 't' };
  await vm.runInContext("activateBroadcastDraw('t')", context);
  const sent = requests.find((request) => request.url === '/api/tournaments/t/broadcast');
  assert.deepEqual(JSON.parse(sent.options.body), { drawOpened: true, preview: { groupPhaseEnabled: true, groupCount: 3 } });
  responses['/api/client/tournament'] = { id: 'other' };
  const count = requests.length;
  await vm.runInContext("activateBroadcastDraw('t')", context);
  assert.equal(requests.slice(count).filter((request) => request.url.endsWith('/broadcast')).length, 0);
});

test('client results refresh in place without disturbing an open result dialog', async () => {
  const { context, responses, requests, elements, selectors } = await createApp();
  const section = selectors['[data-step-content]'];
  const dialog = { open: false };
  elements.matchResultDialog = dialog;
  section.innerHTML = 'existing view and inputs';
  const firstScore = { textContent: '' };
  const secondScore = { textContent: '' };
  const button = {
    dataset: { matchId: 'match', matchNumber: '01' },
    querySelector: (selector) => selector === '[data-score-slot="1"]' ? firstScore : secondScore,
    getAttribute: () => button.ariaLabel,
    setAttribute: (_name, value) => { button.ariaLabel = value; }
  };
  section.querySelectorAll = () => [button];
  const updated = {
    id: 'match', winnerEntryId: 'a',
    rules: { setsToWin: 1 },
    participants: [{ setsWon: 1, legsWon: 3 }, { setsWon: 0, legsWon: 1 }]
  };
  responses['/api/tournaments/t/matches'] = { matches: [updated], activePhase: null };
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.currentTournamentStatus = 'running';
    state.activeView = 3;
    state.currentStep = 10;
    state.tournamentMatches = [];
  `, context);
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(firstScore.textContent, '3');
  assert.equal(secondScore.textContent, '1');
  assert.match(button.ariaLabel, /Legs 3:1/);
  updated.rules.setsToWin = 2;
  updated.participants[0].setsWon = 2;
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(firstScore.textContent, '2');
  assert.equal(secondScore.textContent, '0');
  assert.match(button.ariaLabel, /Sets 2:0/);
  assert.equal(section.innerHTML, 'existing view and inputs');
  const requestCount = requests.length;
  dialog.open = true;
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(requests.length, requestCount);

  dialog.open = false;
  let resolveResponse;
  context.fetch = () => new Promise((resolve) => { resolveResponse = resolve; });
  const pending = vm.runInContext('refreshTournamentMatches()', context);
  dialog.open = true;
  resolveResponse({
    ok: true, json: async () => ({ ok: true, data: { matches: [], activePhase: null } })
  });
  await pending;
  assert.equal(vm.runInContext('state.tournamentMatches.length', context), 1);
  assert.equal(firstScore.textContent, '2');
  assert.equal(secondScore.textContent, '0');
  assert.equal(section.innerHTML, 'existing view and inputs');
});

test('schedule places only the winning format scores beside versus', async () => {
  const { context } = await createApp();
  const markup = vm.runInContext(`
    state.currentTournamentStatus = 'running';
    state.tournamentMatches = [
      { id: 'one', matchNumber: 1, phaseStatus: 'in_progress', winnerEntryId: 'a', rules: { setsToWin: 1 },
        participants: [{ setsWon: 1, legsWon: 3 }, { setsWon: 0, legsWon: 2 }] },
      { id: 'two', matchNumber: 2, phaseStatus: 'in_progress', winnerEntryId: 'b', rules: { setsToWin: 2 },
        participants: [{ setsWon: 1, legsWon: 5 }, { setsWon: 2, legsWon: 6 }] },
      { id: 'three', matchNumber: 3, phaseStatus: 'in_progress', winnerEntryId: null, rules: { setsToWin: 1 },
        participants: [{ setsWon: 0, legsWon: 0 }, { setsWon: 0, legsWon: 0 }] }
    ];
    renderMatchSchedule([1, 2, 3].map(number => ({
      number, phase: 'Gruppenphase', label: 'Gruppe A', first: 'Ada', second: 'Ben'
    })));
  `, context);
  const rows = markup.match(/<button[\s\S]*?<\/button>/g);
  assert.match(rows[0], /data-score-slot="1">3<\/span><span class="match-versus">vs\.<\/span><span class="match-score" data-score-slot="2">2<\/span>/);
  assert.match(rows[1], /data-score-slot="1">1<\/span><span class="match-versus">vs\.<\/span><span class="match-score" data-score-slot="2">2<\/span>/);
  assert.match(rows[2], /data-score-slot="1"><\/span><span class="match-versus">vs\.<\/span><span class="match-score" data-score-slot="2"><\/span>/);
  assert.match(rows[0], /Legs 3:2/);
  assert.match(rows[1], /Sets 1:2/);
});

test('schedule includes newly created decision matches with their resolved participants', async () => {
  const { context } = await createApp();
  const markup = vm.runInContext(`
    state.currentTournamentStatus = 'running';
    state.tournamentMatches = [{
      id: 'decision', matchNumber: 4, roundNumber: 1, label: 'Entscheidungsspiel',
      phaseName: 'Entscheidungsspiele · Qualifikation', status: 'scheduled', phaseStatus: 'in_progress',
      participants: [
        { slot: 1, name: 'Ada', setsWon: 0, legsWon: 0 },
        { slot: 2, name: 'Bea', setsWon: 0, legsWon: 0 }
      ]
    }];
    renderMatchSchedule([{
      number: 1, phase: 'Gruppenphase', label: 'Gruppe A', first: 'Ada', second: 'Bea'
    }]);
  `, context);

  assert.match(markup, /<li class="match-row" data-match-number="04"><button/);
  assert.match(markup, /data-match-id="decision"/);
  assert.match(markup, /Entscheidungsspiele · Qualifikation · Entscheidungsspiel/);
  assert.match(markup, /<span class="match-number">04<\/span>/);
  assert.match(markup, /Ada<\/span>[\s\S]*Bea<\/span>/);
});

test('schedule shows resolved future participants while leaving unknown opponents as placeholders', async () => {
  const { context } = await createApp();
  const markup = vm.runInContext(`
    state.entries = [
      { id: 'a', person_first_name: 'Ada' }, { id: 'b', person_first_name: 'Bea' },
      { id: 'c', person_first_name: 'Chris' }, { id: 'd', team_name: 'Darts Team' }
    ];
    state.tournamentMatches = [{
      matchNumber: 1, status: 'completed', participants: [
        { tournamentEntryId: 'a', name: 'Ada A' }, { tournamentEntryId: 'b', name: 'Bea B' }
      ]
    }];
    state.plannedMatches = [
      { matchNumber: 2, participants: [{ slot: 1, tournamentEntryId: 'a' }, { slot: 2, tournamentEntryId: 'b' }] },
      { matchNumber: 3, participants: [{ slot: 1, tournamentEntryId: 'c' }, { slot: 2, tournamentEntryId: 'd' }] },
      { matchNumber: 4, participants: [{ slot: 2, tournamentEntryId: 'b' }] }
    ];
    renderMatchSchedule([
      { number: 2, phase: 'Endrunde', label: 'Finale', first: '1. Gruppe A', second: 'Zusatz-Qualifikant 1' },
      { number: 3, phase: 'Lucky Losers', label: 'Finale', first: 'Lucky 1', second: 'Lucky 2' },
      { number: 4, phase: 'Endrunde', label: 'Finale', first: 'Sieger 2', second: 'Sieger 3' }
    ]);
  `, context);
  const rows = [...markup.matchAll(/<li class="match-row" data-match-number="(\d+)">([\s\S]*?)<\/li>/g)];
  assert.match(rows[0][2], /Ada A<\/span>[\s\S]*Bea B<\/span>/);
  assert.match(rows[1][2], /Chris<\/span>[\s\S]*Darts Team<\/span>/);
  assert.match(rows[2][2], /Sieger 2<\/span>[\s\S]*Bea B<\/span>/);
  assert.ok(rows.every((row) => row[2].includes('match-row-static')));
});

test('refresh updates resolved future participants in place and preserves an open result dialog', async () => {
  const { context, responses, elements, selectors } = await createApp();
  context.renderCount = 0;
  const section = selectors['[data-step-content]'];
  section.innerHTML = 'existing view';
  const labels = [{ textContent: 'Lucky 1' }, { textContent: 'Lucky 2' }];
  const row = {
    dataset: { matchNumber: '02' },
    querySelector: (selector) => labels[selector === '[data-participant-slot="1"]' ? 0 : 1],
  };
  section.querySelectorAll = (selector) => selector === '.match-table > [data-match-number]' ? [row] : [];
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.currentTournamentStatus = 'running';
    state.activeView = 3;
    state.currentStep = 10;
    state.entries = [{ id: 'a', person_first_name: 'Ada' }];
    buildMatchSchedule = () => [{ number: 2, phase: 'Lucky Losers', label: 'Finale', first: 'Lucky 1', second: 'Lucky 2' }];
    renderStep = () => { renderCount += 1; };
  `, context);
  responses['/api/tournaments/t/matches'] = { matches: [], activePhase: null, plannedMatches: [] };
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(context.renderCount, 0);
  responses['/api/tournaments/t/matches'].plannedMatches = [
    { matchNumber: 2, participants: [{ slot: 1, tournamentEntryId: 'a' }] },
  ];
  elements.matchResultDialog = { open: true };
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(context.renderCount, 0);
  elements.matchResultDialog.open = false;
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(context.renderCount, 0);
  assert.equal(section.innerHTML, 'existing view');
  assert.deepEqual(labels.map((label) => label.textContent), ['Ada', 'Lucky 2']);
  assert.equal(vm.runInContext('state.plannedMatches[0].participants[0].tournamentEntryId', context), 'a');
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.equal(context.renderCount, 0);
  responses['/api/tournaments/t/matches'].plannedMatches = [];
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.deepEqual(labels.map((label) => label.textContent), ['Lucky 1', 'Lucky 2']);
});

test('running matches show current legs or sets including zero without showing scores for scheduled matches', async () => {
  const { context } = await createApp();
  const markup = vm.runInContext(`
    state.currentTournamentStatus = 'running';
    state.tournamentMatches = [
      { id: 'one', matchNumber: 1, phaseStatus: 'in_progress', status: 'in_progress', winnerEntryId: null, rules: { setsToWin: 1 },
        participants: [{ setsWon: 0, legsWon: 2 }, { setsWon: 0, legsWon: 0 }] },
      { id: 'two', matchNumber: 2, phaseStatus: 'in_progress', status: 'in_progress', winnerEntryId: null, rules: { setsToWin: 2 },
        participants: [{ setsWon: 1, legsWon: 4 }, { setsWon: 0, legsWon: 3 }] },
      { id: 'three', matchNumber: 3, phaseStatus: 'in_progress', status: 'scheduled', winnerEntryId: null, rules: { setsToWin: 1 },
        participants: [{ setsWon: 0, legsWon: 0 }, { setsWon: 0, legsWon: 0 }] }
    ];
    renderMatchSchedule([1, 2, 3].map(number => ({
      number, phase: 'Gruppenphase', label: 'Gruppe A', first: 'Ada', second: 'Ben'
    })));
  `, context);
  const rows = markup.match(/<button[\s\S]*?<\/button>/g);
  assert.match(rows[0], /läuft · Legs 2:0/);
  assert.match(rows[1], /läuft · Sets 1:0/);
  assert.match(rows[2], /data-score-slot="1"><\/span><span class="match-versus">vs\.<\/span><span class="match-score" data-score-slot="2"><\/span>/);
});

test('refresh displays and updates a running score without replacing the view', async () => {
  const { context, responses, selectors } = await createApp();
  const section = selectors['[data-step-content]'];
  section.innerHTML = 'existing view';
  const scores = [{ textContent: '' }, { textContent: '' }];
  const button = {
    dataset: { matchId: 'live', matchNumber: '01' },
    querySelector: (selector) => scores[selector === '[data-score-slot="1"]' ? 0 : 1],
    getAttribute: () => button.ariaLabel,
    setAttribute: (_name, value) => { button.ariaLabel = value; }
  };
  section.querySelectorAll = () => [button];
  const match = {
    id: 'live', matchNumber: 1, status: 'in_progress', winnerEntryId: null,
    rules: { setsToWin: 1 },
    participants: [{ legsWon: 0, setsWon: 0 }, { legsWon: 0, setsWon: 0 }]
  };
  responses['/api/tournaments/t/matches'] = { matches: [match], activePhase: null };
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.currentTournamentStatus = 'running';
    state.activeView = 3;
    state.currentStep = 10;
  `, context);
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.deepEqual(scores.map((score) => score.textContent), ['0', '0']);
  match.participants[0].legsWon = 1;
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.deepEqual(scores.map((score) => score.textContent), ['1', '0']);
  assert.match(button.ariaLabel, /läuft · Legs 1:0/);
  assert.equal(section.innerHTML, 'existing view');
});

test('schedule sorts completed matches last and marks running matches', async () => {
  const { context } = await createApp();
  const markup = vm.runInContext(`
    state.currentTournamentStatus = 'running';
    state.tournamentMatches = [
      { id: 'one', matchNumber: 1, status: 'completed' },
      { id: 'two', matchNumber: 2, status: 'in_progress', phaseStatus: 'in_progress' },
      { id: 'four', matchNumber: 4, status: 'completed' }
    ];
    renderMatchSchedule([4, 3, 1, 2].map(number => ({
      number, phase: 'Gruppenphase', label: 'Gruppe A', first: 'Ada', second: 'Ben'
    })));
  `, context);
  const rows = [...markup.matchAll(/<li class="([^"]*)" data-match-number="([^"]+)"/g)];
  assert.deepEqual(rows.map((row) => row[2]), ['02', '03', '01', '04']);
  assert.equal(rows[0][1], 'match-row is-running');
  assert.equal(rows[1][1], 'match-row');
  assert.ok(rows.slice(2).every((row) => row[1] === 'match-row is-completed'));
  assert.match(markup, /Ergebnis von Spiel 02 bearbeiten · läuft/);
});

test('refresh updates highlighting and order without recreating rows or losing focus', async () => {
  const { context, responses, elements, selectors } = await createApp();
  const section = selectors['[data-step-content]'];
  const rows = ['01', '02', '03'].map((number) => ({
    dataset: { matchNumber: number },
    running: false,
    completed: false,
    classList: { toggle(name, enabled) { rowFor(number)[name === 'is-running' ? 'running' : 'completed'] = enabled; } }
  }));
  const rowFor = (number) => rows.find((row) => row.dataset.matchNumber === number);
  const focus = { focus() { context.document.activeElement = focus; } };
  context.document.activeElement = focus;
  const table = {
    children: [...rows],
    contains: (element) => element === focus,
    insertBefore(row, before) {
      this.children.splice(this.children.indexOf(row), 1);
      this.children.splice(this.children.indexOf(before), 0, row);
      context.document.activeElement = null;
    }
  };
  section.querySelector = (selector) => selector === '.match-table' ? table : null;
  section.querySelectorAll = () => [];
  responses['/api/tournaments/t/matches'] = {
    matches: [
      { id: 'a', matchNumber: 1, status: 'completed' },
      { id: 'b', matchNumber: 2, status: 'in_progress' }
    ], activePhase: null
  };
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.currentTournamentStatus = 'running';
    state.activeView = 3;
    state.currentStep = 10;
  `, context);
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.deepEqual(table.children.map((row) => row.dataset.matchNumber), ['02', '03', '01']);
  assert.equal(rows[1].running, true);
  assert.equal(rows[0].completed, true);
  assert.equal(context.document.activeElement, focus);
  const dialog = { open: true };
  elements.matchResultDialog = dialog;
  responses['/api/tournaments/t/matches'].matches[1].status = 'completed';
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.deepEqual(table.children.map((row) => row.dataset.matchNumber), ['02', '03', '01']);
  assert.equal(rows[1].running, true);
  dialog.open = false;
  await vm.runInContext('refreshTournamentMatches()', context);
  assert.deepEqual(table.children.map((row) => row.dataset.matchNumber), ['03', '01', '02']);
  assert.equal(rows[1].running, false);
  assert.equal(context.document.activeElement, focus);
});

test('match refresh ignores a response superseded by a newer data load', async () => {
  const { context } = await createApp();
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.currentTournamentStatus = 'running';
    state.activeView = 3;
    state.currentStep = 10;
    state.tournamentMatches = [{ id: 'current' }];
  `, context);
  let resolveResponse;
  context.fetch = () => new Promise((resolve) => { resolveResponse = resolve; });
  const pending = vm.runInContext('refreshTournamentMatches()', context);
  vm.runInContext('matchDataGeneration += 1', context);
  resolveResponse({
    ok: true, json: async () => ({ ok: true, data: { matches: [{ id: 'stale' }] } })
  });
  await pending;
  assert.equal(vm.runInContext('state.tournamentMatches[0].id', context), 'current');
});

test('phase defaults follow participant count at qualifier boundaries', async () => {
  const { context } = await createApp();
  for (const [count, qualifiers, placement, lucky] of [
    [0, 4, false, false], [3, 4, false, false], [4, 4, true, false],
    [5, 4, true, false], [6, 4, true, true], [8, 8, true, false],
    [10, 8, true, true], [16, 16, true, false], [18, 16, true, true],
    [32, 32, true, false], [34, 32, true, true]
  ]) {
    const actual = vm.runInContext(`resetPhaseDefaults(${count}); JSON.stringify(state.configuration)`, context);
    assert.deepEqual(JSON.parse(actual), {
      groupPhaseEnabled: true,
      groupCount: String(Math.max(1, Math.floor(count / 4))),
      gamesPerPair: '1',
      qualifierCount: String(qualifiers),
      placementPhaseEnabled: placement,
      placementGames: true,
      luckyLosers: lucky
    });
  }
});

test('opening an unstarted tournament activates it for clients', async () => {
  const { context, responses, requests } = await createApp();
  responses['/api/tournaments/first/client-activation'] = { activated: true };
  vm.runInContext(`state.tournaments = [{ id: 'first', name: 'First', status: 'open' }]`, context);
  await vm.runInContext(`openTournament('first')`, context);
  const activation = requests.find((request) => request.url === '/api/tournaments/first/client-activation');
  assert.equal(activation.options.method, 'PUT');
});

test('creating a tournament locks the button and continues to the clients step', async () => {
  const { context, responses, requests, elements } = await createApp();
  const handlers = {};
  const button = { disabled: false };
  elements.tournamentForm = {
    addEventListener(event, callback) { handlers[event] = callback; },
    querySelector: () => button
  };
  context.FormData = class { get(name) { return name === 'name' ? 'New' : ''; } };
  responses['/api/tournaments'] = { id: 'new', name: 'New', status: 'open' };
  responses['/api/tournaments/new/client-activation'] = { activated: true };
  vm.runInContext('setActiveView(3)', context);
  // loadData expects the list again once the tournament has been created.
  const submit = handlers.submit({ preventDefault() {}, currentTarget: elements.tournamentForm });
  assert.equal(button.disabled, true);
  responses['/api/tournaments'] = [{ id: 'new', name: 'New', status: 'open' }];
  await submit;
  assert.ok(requests.some((request) => request.url === '/api/tournaments/new/client-activation'));
  assert.equal(vm.runInContext('state.currentStep', context), 8);
});

test('the dashboard is told which tournament is open until the tab closes', async () => {
  const { context, requests, windowHandlers } = await createApp();
  vm.runInContext(`state.tournaments = [{ id: 'done', name: 'Done', status: 'finished' }]`, context);
  await vm.runInContext(`openTournament('done')`, context);
  windowHandlers.pagehide();
  const reports = requests.filter((request) => request.url === '/api/tournaments/done/frontend-open');
  assert.deepEqual(reports.map((request) => JSON.parse(request.options.body).open), [true, false]);
  assert.equal(reports[1].options.keepalive, true);
});

test('header client status counts online clients of the active tournament', async () => {
  const { context, responses, elements } = await createApp();
  const indicator = elements.clientsStatus;
  const classes = new Set();
  indicator.classList = {
    add: (value) => classes.add(value),
    remove: (...values) => values.forEach((value) => classes.delete(value))
  };
  responses['/api/client/tournament'] = { id: 'active' };
  responses['/api/tournaments/active/clients'] = [{ online: true }, { online: false }, { online: true }];
  await vm.runInContext('refreshClientStatus()', context);
  assert.equal(indicator.title, '2 Clients verbunden');
  assert.ok(classes.has('is-available'));
  responses['/api/tournaments/active/clients'] = [{ online: false }];
  await vm.runInContext('refreshClientStatus()', context);
  assert.equal(indicator.title, 'Keine Clients verbunden');
  assert.ok(classes.has('is-muted'));
  responses['/api/client/tournament'] = null;
  await vm.runInContext('refreshClientStatus()', context);
  assert.equal(indicator.title, 'Keine Clients verbunden');
});

test('participant view refreshes registrations without rebuilding its form', async () => {
  const { context, responses, elements } = await createApp();
  elements.entriesList = { innerHTML: '' };
  elements.entriesCount = { textContent: '' };
  responses['/api/persons'] = [{ id: 'p' }];
  responses['/api/teams'] = [];
  responses['/api/tournament-entries'] = [{ id: 'e', person_id: 'p', tournament_id: 't' }];
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.activeView = 3;
    state.currentStep = 4;
    renderEntryTiles = () => 'updated tiles';
    updateTournamentMetrics = () => {};
  `, context);
  await vm.runInContext('refreshParticipants()', context);
  assert.equal(elements.entriesList.innerHTML, 'updated tiles');
  assert.equal(elements.entriesCount.textContent, '(1)');
  assert.equal(vm.runInContext('state.entries[0].id', context), 'e');
});

test('opening a running tournament does not activate a different client tournament', async () => {
  const { context, requests } = await createApp();
  vm.runInContext(`state.tournaments = [{ id: 'running', name: 'Running', status: 'running' }]`, context);
  await vm.runInContext(`openTournament('running')`, context);
  assert.equal(requests.some((request) => request.url.endsWith('/client-activation')), false);
});

test('opening a tournament restores its own board count without carrying over client rows', async () => {
  const { context } = await createApp();
  vm.runInContext(`
    state.tournaments = [
      { id: 'first', name: 'First', status: 'open', dartboard_count: 4 },
      { id: 'second', name: 'Second', status: 'open', dartboard_count: 0 }
    ];
  `, context);
  await vm.runInContext(`openTournament('first')`, context);
  assert.equal(vm.runInContext('state.configuration.boardCount', context), '4');
  vm.runInContext(`state.clientConnections = [{ clientId: 'old', boardNumber: 1 }]`, context);
  await vm.runInContext(`openTournament('second')`, context);
  assert.equal(vm.runInContext('state.configuration.boardCount', context), '');
  assert.equal(vm.runInContext('state.clientConnections.length', context), 0);
});

test('creating a tournament initializes one board instead of reusing the previous count', async () => {
  const { context, documentHandlers } = await createApp();
  vm.runInContext(`state.configuration.boardCount = '8'; setActiveView = () => {};`, context);
  documentHandlers.click[0]({
    preventDefault() {},
    target: { closest: (selector) => selector === '[data-new-tournament]' ? {} : null }
  });
  assert.equal(vm.runInContext('state.configuration.boardCount', context), '1');
});

test('client connections show an accessible online or timeout icon beside disconnect', async () => {
  const { context } = await createApp();
  for (const [online, status, style] of [[true, 'Online', 'is-online'], [false, 'Timeout', 'is-timeout']]) {
    const html = vm.runInContext(`renderClientConnection({clientId: 'client-1', boardNumber: 1, online: ${online}})`, context);
    assert.match(html, new RegExp(`class="client-connection-status ${style}" role="img" aria-label="${status}" title="${status}"`));
    assert.match(html, /M10 13a5 5 0 0 0 7\.54\.54/);
    assert.ok(html.indexOf('client-connection-status') < html.indexOf('client-disconnect-button'));
    assert.doesNotMatch(html, /Offline|<br>/);
  }
  context.URL = URL;
  context.window.location = { origin: 'http://localhost' };
  const markup = vm.runInContext(`renderClientsStep({ id: 8, title: 'Clients', description: '' })`, context);
  assert.match(markup, /<span>Client-ID<\/span>/);
  assert.doesNotMatch(markup, /Client-ID \/ Status/);
});

test('board count changes are saved and rejected changes restore the last saved value', async () => {
  const { context, elements, requests } = await createApp();
  const handlers = {};
  const control = {
    id: 'boardCount', type: 'number', value: '2', validity: { valid: true },
    addEventListener(event, callback) { handlers[event] = callback; }
  };
  elements.boardCount = control;
  context.document.querySelectorAll = (selector) => selector === '[data-config]' ? [control] : [];
  const originalFetch = context.fetch;
  let reject = false;
  context.fetch = async (url, options) => {
    if (!url.endsWith('/boards')) return originalFetch(url, options);
    requests.push({ url, options });
    return reject
      ? {
        ok: false,
        json: async () => ({
          message: 'Alle Boards haben ein aktives Spiel.',
          code: 'ACTIVE_GAMES_PREVENT_BOARD_REDUCTION',
        }),
      }
      : { ok: true, json: async () => ({ ok: true }) };
  };
  vm.runInContext(`
    state.currentTournamentId = 'first';
    state.tournaments = [{ id: 'first', dartboard_count: 2 }];
    state.configuration.boardCount = '2';
    bindStepActions();
  `, context);
  control.value = '4';
  await handlers.change();
  assert.equal(vm.runInContext('state.configuration.boardCount', context), '4');
  assert.deepEqual(JSON.parse(requests.at(-1).options.body), { count: 4 });
  reject = true;
  control.value = '1';
  await handlers.change();
  assert.equal(control.value, '4');
  assert.equal(vm.runInContext('state.configuration.boardCount', context), '4');
  assert.equal(elements.notice.textContent, 'Alle Boards haben ein aktives Spiel.');
  assert.equal(elements.notice.className, 'notice alert alert-warning show');
});

test('qualifier input is disabled when fewer than four participants are registered', async () => {
  const { context } = await createApp();
  for (const [count, expectedDisabled] of [[3, true], [4, false]]) {
    const disabled = vm.runInContext(`
      state.currentTournamentId = 't';
      state.entries = Array.from({ length: ${count} }, (_, id) => ({ id, tournament_id: 't' }));
      resetPhaseDefaults(${count});
      (() => {
        const input = renderModeStep({ id: 5, title: 'Turnierphasen' })
          .match(/<input id="qualifierCount"[^>]*>/)[0];
        return /\\sdisabled(?:\\s|>)/.test(input);
      })();
    `, context);
    assert.equal(disabled, expectedDisabled);
  }
});

test('group count input allows more groups than the default, with at least two participants each', async () => {
  const { context } = await createApp();
  for (const [count, expectedDefault, expectedMaximum] of [[0, 1, 1], [3, 1, 1], [4, 1, 2], [11, 2, 5], [14, 3, 7]]) {
    const input = vm.runInContext(`
      state.currentTournamentId = 't';
      state.entries = Array.from({ length: ${count} }, (_, id) => ({ id, tournament_id: 't' }));
      resetPhaseDefaults(${count});
      (() => renderModeStep({ id: 5, title: 'Turnierphasen' })
        .match(/<input id="groupCount"[^>]*>/)[0])();
    `, context);
    assert.match(input, /min="1"/);
    assert.ok(input.includes(`max="${expectedMaximum}"`));
    assert.ok(input.includes(`value="${expectedDefault}"`));
  }
});

test('rules step uses saved settings for phase and round presets', async () => {
  const { context } = await createApp();
  vm.runInContext(`
    state.generalSettings.rules.endRound.legsToWin = 4;
    state.generalSettings.rules.groupPhase.startingScore = 501;
    state.generalSettings.rules.groupRanking = ['wins', 'placement', 'leg_difference', 'three_dart_average'];
    state.generalSettings.rules.endRoundFinal.startingScore = 701;
    state.configuration['legs-group'] = '6';
    state.configuration['groupRanking-0'] = '3-Dart-Average';
    resetTournamentRuleConfiguration();
  `, context);
  const markup = vm.runInContext(`renderRulesStep({ id: 6, title: 'Regeln' })`, context);
  assert.match(markup, /<select id="start-group" data-config><option>301<\/option><option selected>501<\/option>/);
  assert.match(markup, /<select id="legs-lucky" data-config><option>2<\/option><option selected>3<\/option>/);
  assert.match(markup, /<select id="legs-round-1" data-config><option>2<\/option><option>3<\/option><option selected>4<\/option>/);
  assert.match(markup, /<select id="start-round-5" data-config><option>301<\/option><option selected>501<\/option>/);
  assert.match(markup, /<select id="legs-round-5" data-config><option>2<\/option><option selected>3<\/option><option>4<\/option>/);
  assert.match(markup, /<select id="start-round-6" data-config><option>301<\/option><option>501<\/option><option selected>701<\/option>/);
  assert.match(markup, /<select id="legs-round-6" data-config><option>2<\/option><option>3<\/option><option selected>4<\/option>/);
  assert.match(markup, /<select id="legs-round-7" data-config><option>2<\/option><option>3<\/option><option selected>4<\/option>/);
  assert.match(markup, /name="out-group" type="radio" value="Single Out" data-config checked/);
  assert.match(markup, /name="out-round-5" type="radio" value="Double Out" data-config checked/);
  assert.ok(markup.includes('id="groupRanking-0" data-config><option></option><option>Platzierung</option><option selected>Siege</option>'));
  assert.match(markup, /Regeln lassen sich anpassen, solange die jeweilige Phase noch nicht begonnen hat\./);
  assert.doesNotMatch(markup, /Frontend-Vorschau/);
});

test('general settings view contains player, rule, timing, cleanup, and backup categories', async () => {
  const { context } = await createApp();
  const defaultRules = JSON.parse(vm.runInContext('JSON.stringify(DEFAULT_GENERAL_SETTINGS.rules)', context));
  const markup = vm.runInContext('renderGeneralSettingsContent()', context);
  assert.equal(defaultRules.luckyLosers.legsToWin, 3);
  assert.equal(defaultRules.endRound.legsToWin, 3);
  assert.equal(defaultRules.endRoundSemifinal.startingScore, 501);
  assert.equal(defaultRules.endRoundSemifinal.legsToWin, 3);
  assert.equal(defaultRules.endRoundFinal.legsToWin, 4);
  for (const category of [
    'Benutzerverwaltung',
    'Regeln',
    'Spielzeiten',
    'Client-Timeouts',
    'Anzeigedauer Slides',
    'Lokale Datenbank',
    'Datenbank-Backup'
  ]) {
    assert.ok(markup.includes(category));
  }
  assert.ok(markup.includes('value="5" required'));
  assert.ok(markup.includes('value="501"'));
  assert.ok(markup.includes('id="generalRulesForm"'));
  assert.ok(markup.includes('id="generalTimingsForm"'));
  assert.ok(markup.includes('Regeln speichern'));
  assert.ok(markup.includes('Spielzeiten speichern'));
  assert.ok(!markup.includes('Grund-Regeln'));
  assert.ok(markup.includes('class="surface settings-category settings-user-category"'));
  assert.ok(markup.includes('id="settingsPersonAvatar"'));
  assert.ok(markup.includes('id="settingsAvatarChangeButton" type="button" disabled'));
  assert.ok(markup.includes('Löscht vergangene, noch nicht begonnene Turniere sowie nicht angemeldete Spieler und Teams ohne gespielte Partien, oder die komplette Datenbank. Diese Aktionen können nicht rückgängig gemacht werden.'));
  assert.match(markup, /id="cleanupLocalDatabaseButton"[^>]*>Datenbank bereinigen<\/button>\s*<button class="button button-danger" id="resetLocalDatabaseButton"[^>]*>Datenbank zurücksetzen<\/button>/);
  assert.ok(markup.indexOf('<h3>Gruppenphase</h3>') < markup.indexOf('<h3>Gruppenwertung</h3>'));
  assert.ok(markup.indexOf('<h3>Gruppenwertung</h3>') < markup.indexOf('<h3>Lucky Losers</h3>'));
  assert.ok(markup.indexOf('<h3>Lucky Losers</h3>') < markup.indexOf('<h3>Endrunde</h3>'));
  assert.ok(markup.indexOf('<h3>Endrunde</h3>') < markup.indexOf('<h3>Endrunde · Halbfinale</h3>'));
  assert.ok(markup.indexOf('<h3>Endrunde · Halbfinale</h3>') < markup.indexOf('<h3>Endrunde · Finale</h3>'));
  assert.ok(markup.indexOf('<h2>Datenbank-Backup</h2>') < markup.indexOf('<h2>Lokale Datenbank</h2>'));
  assert.ok(markup.indexOf('<h2>Spielzeiten</h2>') < markup.indexOf('<h2>Client-Timeouts</h2>'));
  assert.ok(markup.indexOf('<h2>Client-Timeouts</h2>') < markup.indexOf('<h2>Anzeigedauer Slides</h2>'));
  assert.ok(markup.indexOf('<h2>Anzeigedauer Slides</h2>') < markup.indexOf('<h2>Datenbank-Backup</h2>'));
  assert.match(markup, /data-setting="clientTimeouts.offlineMinutes"[^>]*value="5"/);
  assert.match(markup, /data-setting="clientTimeouts.reservationMinutes"[^>]*value="15"/);
  assert.match(markup, /data-setting="broadcasting.slideDurationSeconds"[^>]*value="10"/);
});

test('database reset requires both confirmations before posting and reloading', async () => {
  const { context, requests, elements } = await createApp();
  const controls = {};
  context.testRoot = {
    querySelector(selector) {
      if (!controls[selector]) controls[selector] = {
        handlers: {},
        addEventListener(event, callback) { this.handlers[event] = callback; },
        querySelector() { return null; }
      };
      return controls[selector];
    }
  };
  vm.runInContext('bindGeneralSettingsForms(testRoot)', context);
  const messages = [];
  let answers = [];
  let reloads = 0;
  context.window.confirm = (message) => { messages.push(message); return answers.shift(); };
  context.window.location = { reload() { reloads += 1; } };
  const button = controls['#resetLocalDatabaseButton'];
  const click = () => button.handlers.click({ currentTarget: button });
  const resetRequests = () => requests.filter((request) => request.url === '/api/database/reset');

  answers = [false];
  await click();
  assert.deepEqual(messages, [vm.runInContext('cleanupConfirmationMessage', context)]);
  assert.equal(resetRequests().length, 0);
  messages.length = 0;
  answers = [true, false];
  await click();
  assert.deepEqual(messages, [
    vm.runInContext('cleanupConfirmationMessage', context),
    'Sicher? Du setzt damit die komplette Datenbank zurück.',
  ]);
  assert.equal(resetRequests().length, 0);
  assert.equal(reloads, 0);
  answers = [true, true];
  await click();
  assert.equal(resetRequests().length, 1);
  assert.deepEqual(JSON.parse(resetRequests()[0].options.body), { confirmed: true, resetConfirmed: true });
  assert.equal(reloads, 1);
  context.fetch = async () => ({ ok: false, json: async () => ({ message: 'Reset fehlgeschlagen' }) });
  answers = [true, true];
  await click();
  assert.equal(reloads, 1);
  assert.equal(button.disabled, false);
  assert.equal(elements.notice.textContent, 'Reset fehlgeschlagen');
});

test('new settings forms save their values without resetting other settings', async () => {
  const { context, responses, requests } = await createApp();
  const fields = {
    '[data-setting="clientTimeouts.offlineMinutes"]': { value: '3' },
    '[data-setting="clientTimeouts.reservationMinutes"]': { value: '8' },
    '[data-setting="broadcasting.slideDurationSeconds"]': { value: '20' }
  };
  const elements = {};
  const root = {
    querySelector(selector) {
      if (!elements[selector]) {
        elements[selector] = {
          value: '', handlers: {},
          addEventListener(event, callback) { this.handlers[event] = callback; },
          querySelector: (field) => fields[field]
        };
      }
      return elements[selector];
    }
  };
  context.testRoot = root;
  vm.runInContext('bindGeneralSettingsForms(testRoot)', context);
  const event = { preventDefault() {} };
  await elements['#generalClientTimeoutsForm'].handlers.submit(event);
  let payload = JSON.parse(requests.filter((request) => request.url === '/api/settings' && request.options.method === 'PUT').at(-1).options.body);
  assert.deepEqual(payload.clientTimeouts, { offlineMinutes: 3, reservationMinutes: 8 });
  assert.deepEqual(payload.broadcasting, { slideDurationSeconds: 10 });
  assert.deepEqual(payload.rules, responses['/api/settings'].rules);
  responses['/api/settings'] = payload;
  fields['[data-setting="clientTimeouts.offlineMinutes"]'].value = '8';
  const requestCount = requests.length;
  await elements['#generalClientTimeoutsForm'].handlers.submit(event);
  assert.equal(requests.length, requestCount);
  vm.runInContext('state.generalSettings = ' + JSON.stringify(payload), context);
  await elements['#generalBroadcastingForm'].handlers.submit(event);
  payload = JSON.parse(requests.filter((request) => request.url === '/api/settings' && request.options.method === 'PUT').at(-1).options.body);
  assert.deepEqual(payload.broadcasting, { slideDurationSeconds: 20 });
  assert.deepEqual(payload.clientTimeouts, { offlineMinutes: 3, reservationMinutes: 8 });
});

test('reloading preserves manual settings unless the participant count changes', async () => {
  const { context, responses } = await createApp();
  const tournament = { id: 't1', name: 'Test', status: 'open' };
  const entries = (count) => Array.from({ length: count }, (_, id) => ({
    id: String(id), tournament_id: tournament.id
  }));
  responses['/api/tournaments'] = [tournament];
  responses['/api/tournament-entries'] = entries(10);
  vm.runInContext(`
    state.currentTournamentId = 't1';
    state.entries = ${JSON.stringify(entries(10))};
    resetPhaseDefaults(10);
    Object.assign(state.configuration, {
      groupCount: '5', gamesPerPair: '3', qualifierCount: '4',
      groupPhaseEnabled: false, placementGames: false
    });
  `, context);
  await vm.runInContext('loadData()', context);
  assert.equal(vm.runInContext('state.configuration.gamesPerPair', context), '3');
  assert.equal(vm.runInContext('state.configuration.groupPhaseEnabled', context), false);
  responses['/api/tournament-entries'] = entries(6);
  await vm.runInContext('loadData()', context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(state.configuration)', context)), {
    groupPhaseEnabled: true,
    groupCount: '1',
    gamesPerPair: '1',
    qualifierCount: '4',
    placementPhaseEnabled: true,
    placementGames: true,
    luckyLosers: true
  });
  responses['/api/tournament-entries'] = entries(3);
  await vm.runInContext('loadData()', context);
  assert.equal(vm.runInContext('state.configuration.qualifierCount', context), '4');
  assert.equal(vm.runInContext('state.configuration.placementPhaseEnabled', context), false);
  assert.equal(vm.runInContext('state.configuration.luckyLosers', context), false);
});

test('switching tournaments uses defaults for the selected tournament', async () => {
  const { context } = await createApp();
  await vm.runInContext(`
    (async () => {
      state.tournaments = [
        { id: 'a', name: 'A', status: 'open' },
        { id: 'b', name: 'B', status: 'open' }
      ];
      state.entries = Array.from({ length: 10 }, (_, id) => ({ id, tournament_id: 'b' }));
      await openTournament('a');
      state.configuration['start-group'] = '701';
      state.configuration['groupRanking-0'] = 'Siege';
      state.configuration.gamesPerPair = '3';
      await openTournament('b');
    })()
  `, context);
  assert.equal(vm.runInContext('state.configuration.gamesPerPair', context), '1');
  assert.equal(vm.runInContext('state.configuration.qualifierCount', context), '8');
  assert.equal(vm.runInContext('state.configuration.luckyLosers', context), true);
  const ruleMarkup = vm.runInContext(`renderRulesStep({ id: 6, title: 'Regeln' })`, context);
  assert.match(ruleMarkup, /<select id="start-group" data-config><option selected>301<\/option>/);
  assert.match(ruleMarkup, /id="groupRanking-0" data-config><option><\/option><option selected>Platzierung<\/option>/);
});

test('placement brackets count real matches and player paths with byes', async () => {
  const { context } = await createApp();
  for (const [entries, games, min, max] of [
    [0, 0, 0, 0], [1, 0, 0, 0], [3, 2, 1, 2],
    [4, 4, 2, 2], [5, 5, 1, 3], [6, 7, 2, 3], [7, 9, 2, 3], [8, 12, 3, 3]
  ]) {
    const result = vm.runInContext(`JSON.stringify(placementBracketMetrics(${entries}))`, context);
    assert.deepEqual(JSON.parse(result), { games, min, max });
  }
});

test('match statistics reflect uneven groups and alternative phase paths', async () => {
  const { context } = await createApp();
  const calculate = (participants, groups, games, overrides = {}) => {
    const configuration = {
      groupPhaseEnabled: true,
      placementPhaseEnabled: true,
      placementGames: true,
      luckyLosers: true,
      qualifierCount: 8,
      ...overrides
    };
    return JSON.parse(vm.runInContext(
      `JSON.stringify(calculateTournamentMetrics(${participants}, ${groups}, ${games}, ${JSON.stringify(configuration)}))`,
      context
    ));
  };
  assert.deepEqual(calculate(11, 2, 1), { groupGames: 25, finalGames: 12, luckyGames: 2, min: 5, max: 8 });
  assert.deepEqual(calculate(11, 2, 2), { groupGames: 50, finalGames: 12, luckyGames: 2, min: 9, max: 13 });
  assert.deepEqual(calculate(14, 2, 1), { groupGames: 42, finalGames: 12, luckyGames: 7, min: 8, max: 9 });
  assert.deepEqual(calculate(14, 2, 1, { placementGames: false }),
    { groupGames: 42, finalGames: 7, luckyGames: 7, min: 7, max: 9 });
  assert.deepEqual(calculate(14, 2, 1, { luckyLosers: false }),
    { groupGames: 42, finalGames: 12, luckyGames: 0, min: 6, max: 9 });
  assert.deepEqual(calculate(6, 2, 1, { qualifierCount: 4, placementPhaseEnabled: false }),
    { groupGames: 6, finalGames: 0, luckyGames: 1, min: 2, max: 3 });
  assert.deepEqual(calculate(11, 2, 1, { placementPhaseEnabled: false, luckyLosers: false }),
    { groupGames: 25, finalGames: 0, luckyGames: 0, min: 4, max: 5 });
  assert.deepEqual(calculate(8, 2, 1, { groupPhaseEnabled: false, luckyLosers: false }),
    { groupGames: 0, finalGames: 12, luckyGames: 0, min: 3, max: 3 });
  assert.deepEqual(calculate(3, 1, 1, { groupPhaseEnabled: false, luckyLosers: false }),
    { groupGames: 0, finalGames: 2, luckyGames: 0, min: 1, max: 2 });
  assert.deepEqual(calculate(0, 1, 1), { groupGames: 0, finalGames: 0, luckyGames: 0, min: 0, max: 0 });
  assert.deepEqual(calculate(3, 5, 1, { placementPhaseEnabled: false, luckyLosers: false, qualifierCount: 4 }),
    { groupGames: 0, finalGames: 0, luckyGames: 0, min: 0, max: 0 });
  assert.deepEqual(calculate(11, null, 1), { groupGames: null, finalGames: 12, luckyGames: 2, min: null, max: null });
  assert.deepEqual(calculate(11, 2, 1, { qualifierCount: null }),
    { groupGames: 25, finalGames: null, luckyGames: null, min: null, max: null });
  assert.deepEqual(calculate(11, 2, 1, { qualifierCount: null, placementPhaseEnabled: false, luckyLosers: false }),
    { groupGames: 25, finalGames: 0, luckyGames: 0, min: 4, max: 5 });
});

test('schedule includes group pairs, numbered dependencies, placements and final', async () => {
  const { context } = await createApp();
  const result = JSON.parse(vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 8 }, (_, id) => ({
      id, tournament_id: 't', person_id: id, person_first_name: 'Player ' + id
    }));
    resetPhaseDefaults(8);
    state.configuration.qualifierCount = '4';
    state.configuration.gamesPerPair = '2';
    state.configuration.luckyLosers = true;
    state.drawGroups = [state.entries.slice(0, 4), state.entries.slice(4)];
    const matches = buildMatchSchedule();
    JSON.stringify(matches.map((match) => ({
      number: match.number, phase: match.phase, label: match.label,
      first: typeof match.first === 'string' ? match.first : match.first.outcome + ' Spiel ' + match.first.match.number,
      second: typeof match.second === 'string' ? match.second : match.second.outcome + ' Spiel ' + match.second.match.number
    })));
  `, context));
  assert.equal(result.filter((match) => match.phase === 'Gruppenphase').length, 24);
  assert.equal(result.filter((match) => match.phase === 'Lucky Losers').length, 4);
  assert.equal(result.filter((match) => match.phase === 'Endrunde').length, 4);
  assert.equal(result.at(-2).label, 'Spiel um Platz 3');
  assert.equal(result.at(-1).label, 'Finale');
  assert.match(result.at(-2).first, /^Verlierer Spiel \d+$/);
  assert.match(result.at(-1).first, /^Sieger Spiel \d+$/);
  const pairs = result.filter((match) => match.phase === 'Gruppenphase')
    .map((match) => [match.first, match.second].sort().join('-'));
  assert.equal(new Set(pairs).size, 12);
  assert.ok([...new Set(pairs)].every((pair) => pairs.filter((item) => item === pair).length === 2));
  const firstGroupMatches = result.filter((match) => match.phase === 'Gruppenphase').slice(0, 4);
  assert.deepEqual(firstGroupMatches.map((match) => match.label), [
    'Gruppe A', 'Gruppe B', 'Gruppe A', 'Gruppe B'
  ]);
  const bracketMatches = result.filter((match) => match.phase !== 'Gruppenphase');
  assert.ok(bracketMatches.some((match, index) =>
    index > 0 && bracketMatches[index - 1].phase !== match.phase));
  result.forEach((match, index) => {
    assert.equal(match.number, index + 1);
    for (const entry of [match.first, match.second]) {
      const reference = entry.match(/^(?:Sieger|Verlierer) Spiel (\d+)$/);
      if (reference) assert.ok(Number(reference[1]) < match.number);
    }
  });
});

test('schedule respects the draw and uses neutral extra qualifiers', async () => {
  const { context } = await createApp();
  const result = JSON.parse(vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 14 }, (_, id) =>
      ({ id, tournament_id: 't', person_id: id, person_first_name: 'Person ' + id }));
    resetPhaseDefaults(14);
    state.drawGroups = [
      state.entries.slice(0, 5), state.entries.slice(5, 10), state.entries.slice(10)
    ];
    JSON.stringify(buildMatchSchedule().map((match) => ({
      phase: match.phase,
      first: typeof match.first === 'string' ? match.first : null,
      second: typeof match.second === 'string' ? match.second : null
    })));
  `, context));
  const groupMatches = result.filter((match) => match.phase === 'Gruppenphase');
  assert.equal(groupMatches.length, 26);
  assert.ok(groupMatches.every((match) => match.first.startsWith('Person ') && match.second.startsWith('Person ')));
  const firstFinalists = result.filter((match) => match.phase === 'Endrunde')
    .flatMap((match) => [match.first, match.second]).filter(Boolean);
  assert.ok(firstFinalists.includes('Zusatz-Qualifikant 1'));
  assert.ok(firstFinalists.includes('Zusatz-Qualifikant 2'));
  assert.ok(firstFinalists.includes('1. Gruppe A'));
  assert.equal(result.filter((match) => match.phase === 'Lucky Losers').length, 7);
});

test('pre-draw schedule contains only group placeholder matches', async () => {
  const { context } = await createApp();
  const result = JSON.parse(vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 11 }, (_, id) => ({ id, tournament_id: 't' }));
    resetPhaseDefaults(11);
    JSON.stringify(buildMatchSchedule().map((match) => [match.phase, match.first, match.second]));
  `, context));
  assert.equal(result.length, 25);
  assert.ok(result.every(([phase]) => phase === 'Gruppenphase'));
  assert.ok(result.some(([, first, second]) => first === 'A1' && second === 'A6'));
});

test('match numbers are padded to the total schedule width without the Spiel prefix', async () => {
  const { context } = await createApp();
  const numbers = JSON.parse(vm.runInContext(`JSON.stringify([
    formatMatchNumber(5, 99),
    formatMatchNumber(8, 101),
    formatMatchNumber(5, 100),
    formatMatchNumber(8, 1000)
  ])`, context));
  assert.deepEqual(numbers, ['05', '008', '005', '0008']);
  const markup = vm.runInContext(
    `renderMatchSchedule([{ number: 5, phase: 'Gruppenphase', label: 'Gruppe A', first: 'Ada', second: 'Ben' }])`,
    context
  );
  assert.ok(markup.includes('<span class="match-number">05</span>'));
  assert.doesNotMatch(markup, /class="match-number">Spiel/);
});

test('the full schedule includes future brackets when determining match-number width', async () => {
  const { context } = await createApp();
  const total = vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 20 }, (_, id) => ({ id, tournament_id: 't' }));
    resetPhaseDefaults(20);
    state.configuration.groupCount = '4';
    state.configuration.gamesPerPair = '2';
    state.configuration.qualifierCount = '16';
    state.configuration.placementGames = true;
    state.configuration.luckyLosers = true;
    state.drawGroups = Array.from({ length: 4 }, (_, index) => state.entries.slice(index * 5, index * 5 + 5));
    buildMatchSchedule().length;
  `, context);
  assert.equal(total, 116);
});

test('group schedule avoids consecutive games for the same participant when possible', async () => {
  const { context } = await createApp();
  const result = JSON.parse(vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 11 }, (_, id) => ({
      id, tournament_id: 't', person_id: id, person_first_name: 'Player ' + id
    }));
    resetPhaseDefaults(11);
    state.drawGroups = [state.entries.slice(0, 6), state.entries.slice(6)];
    JSON.stringify(buildMatchSchedule()
      .filter((match) => match.phase === 'Gruppenphase')
      .map((match) => [match.first, match.second]));
  `, context));
  assert.equal(result.length, 25);
  for (let index = 1; index < result.length; index += 1) {
    assert.ok(!result[index - 1].some((id) => result[index].includes(id)),
      `participant repeated in consecutive group matches ${index} and ${index + 1}`);
  }
});

test('group games balance first-listed appearances across participants', async () => {
  const { context } = await createApp();
  const actual = JSON.parse(vm.runInContext(`
    (() => {
      const results = [];
      for (const [participantCount, repetitions] of [[6, 2], [5, 1]]) {
        state.currentTournamentId = 't';
        state.entries = Array.from({ length: participantCount }, (_, id) => ({
          id, tournament_id: 't', person_id: id, person_first_name: 'Player ' + id
        }));
        resetPhaseDefaults(participantCount);
        state.configuration.groupCount = '1';
        state.configuration.gamesPerPair = String(repetitions);
        state.drawGroups = [state.entries];
        const matches = buildMatchSchedule()
          .filter((match) => match.phase === 'Gruppenphase');
        const appearances = new Map();
        const firstAppearances = new Map(
          state.drawGroups[0].map(drawEntryLabel).map((label) => [label, 0])
        );
        matches.forEach(({ first, second }) => {
          appearances.set(first, (appearances.get(first) || 0) + 1);
          appearances.set(second, (appearances.get(second) || 0) + 1);
          firstAppearances.set(first, (firstAppearances.get(first) || 0) + 1);
        });
        results.push({
          appearances: [...appearances.values()],
          firstAppearances: [...firstAppearances.values()]
        });
      }
      return JSON.stringify(results);
    })()
  `, context));

  for (const { appearances, firstAppearances } of actual) {
    assert.equal(new Set(appearances).size, 1);
    assert.ok(
      Math.max(...firstAppearances) - Math.min(...firstAppearances) <= 1,
      `first-listed counts differ by more than one: ${firstAppearances.join(', ')}`
    );
  }
});

test('single-match brackets omit the further-round divider', async () => {
  const { context } = await createApp();
  const twoPlayers = vm.runInContext(`renderDrawBracket(2, null, 'Lucky')`, context);
  const fourPlayers = vm.runInContext(`renderDrawBracket(4, null, 'Lucky')`, context);
  assert.match(twoPlayers, /draw-bracket-single-round/);
  assert.doesNotMatch(twoPlayers, /bracket-omitted-rounds/);
  assert.match(fourPlayers, /bracket-omitted-rounds/);
});

test('bracket scheduling uses available matches to avoid consecutive participants', async () => {
  const { context } = await createApp();
  const result = JSON.parse(vm.runInContext(`
    JSON.stringify(orderBracketMatches([
      { phase: 'Endrunde', label: 'Halbfinale', first: 'B', second: 'E', bracketRound: 0, rankStart: 1 },
      { phase: 'Endrunde', label: 'Halbfinale', first: 'F', second: 'G', bracketRound: 0, rankStart: 1 },
      { phase: 'Lucky Losers', label: 'Halbfinale', first: 'A', second: 'B', bracketRound: 0, rankStart: 1 },
      { phase: 'Lucky Losers', label: 'Halbfinale', first: 'C', second: 'D', bracketRound: 0, rankStart: 1 }
    ]).map((match) => [match.phase, match.first, match.second]));
  `, context));
  assert.equal(result.length, 4);
  for (let index = 1; index < result.length; index += 1) {
    assert.ok(!result[index - 1].slice(1).some((participant) => result[index].slice(1).includes(participant)));
  }
});

test('draw labels use short Lucky placeholders', async () => {
  const { context } = await createApp();
  const result = vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 11 }, (_, id) => ({ id, tournament_id: 't' }));
    resetPhaseDefaults(11);
    state.currentStep = 7;
    renderDrawStep({ id: 7, title: 'Auslosung', description: '' });
  `, context);
  assert.match(result, /Lucky 1/);
  assert.doesNotMatch(result, /Nicht-Qualifikant/);
});

test('draw persists groups and seeded first rounds and restores the schedule', async () => {
  const { context, responses, requests } = await createApp();
  const entryIds = Array.from({ length: 24 }, (_, index) =>
    `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`);
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.currentTournamentName = 'Testturnier';
    state.tournaments = [{ id: 't', name: 'Testturnier', status: 'open' }];
    state.entries = ${JSON.stringify(entryIds)}.map((id) => ({ id, tournament_id: 't' }));
    resetPhaseDefaults(24);
    state.configuration.groupCount = '4';
    state.configuration.qualifierCount = '16';
    state.configuration.luckyLosers = true;
  `, context);

  await vm.runInContext('performTournamentDraw()', context);
  const save = requests.find((request) =>
    request.url === '/api/tournaments/t/draw' && request.options.method === 'PUT');
  assert.ok(save);
  const draw = JSON.parse(save.options.body);
  assert.deepEqual(draw.groups.flat().sort(), entryIds.slice().sort());
  assert.deepEqual(draw.groups.map((group) => group.length), [6, 6, 6, 6]);
  assert.equal(draw.brackets.endRound.length, 16);
  assert.equal(draw.brackets.luckyLosers.length, 8);

  const firstRoundPairs = (slots) => Array.from(
    { length: slots.length / 2 },
    (_, index) => slots.slice(index * 2, index * 2 + 2)
  );
  const endRoundPairs = firstRoundPairs(draw.brackets.endRound);
  endRoundPairs.forEach((pair) => {
    assert.ok(pair.every((seed) => seed && seed.type === 'group'));
    assert.notEqual(pair[0].groupIndex, pair[1].groupIndex);
    assert.deepEqual(pair.map((seed) => seed.place).sort(), [1, 4].includes(pair[0].place)
      ? [1, 4].sort((a, b) => a - b)
      : [2, 3]);
  });
  for (let groupIndex = 0; groupIndex < 4; groupIndex += 1) {
    const firstSeedMatch = draw.brackets.endRound.findIndex((seed) =>
      seed?.type === 'group' && seed.groupIndex === groupIndex && seed.place === 1) / 2;
    const secondSeedMatch = draw.brackets.endRound.findIndex((seed) =>
      seed?.type === 'group' && seed.groupIndex === groupIndex && seed.place === 2) / 2;
    assert.notEqual(firstSeedMatch < endRoundPairs.length / 2, secondSeedMatch < endRoundPairs.length / 2);
  }
  assert.deepEqual(
    draw.brackets.luckyLosers.filter(Boolean).map(({ type, index }) => [type, index])
      .sort((left, right) => left[1] - right[1]),
    Array.from({ length: 8 }, (_, index) => ['lucky', index + 1])
  );

  const html = vm.runInContext(
    `renderDrawStep({ id: 7, title: 'Auslosung', description: '' })`,
    context
  );
  assert.match(html, /1\. Gruppe [A-D]/);
  assert.match(html, /4\. Gruppe [A-D]/);
  assert.match(html, /Lucky [1-8]/);
  const schedule = JSON.parse(vm.runInContext(`
    JSON.stringify(buildMatchSchedule()
      .filter((match) => match.bracketRound === 0 && match.rankStart === 1)
      .map((match) => [match.phase, match.first, match.second]))
  `, context));
  const schedulePairs = (phase) => schedule
    .filter(([matchPhase]) => matchPhase === phase)
    .map(([, first, second]) => [first, second].sort().join('|'))
    .sort();
  const savedPairs = (slots) => firstRoundPairs(slots)
    .map((pair) => pair.map((seed) => vm.runInContext(`drawSeedLabel(${JSON.stringify(seed)})`, context))
      .sort().join('|'))
    .sort();
  assert.deepEqual(schedulePairs('Endrunde'), savedPairs(draw.brackets.endRound));
  assert.deepEqual(schedulePairs('Lucky Losers'), savedPairs(draw.brackets.luckyLosers));

  responses['/api/tournaments/t/draw'] = draw;
  vm.runInContext('resetDraw()', context);
  await vm.runInContext('openTournament("t")', context);
  assert.equal(vm.runInContext('hasDraw()', context), true);
  assert.deepEqual(
    JSON.parse(vm.runInContext('JSON.stringify(state.drawGroups.map((group) => group.map((entry) => entry.id)))', context)),
    draw.groups
  );
  assert.equal(vm.runInContext('state.configuration.groupCount', context), '4');
  assert.ok(requests.some((request) => request.url === '/api/tournaments/t/draw' && !request.options.method));
});

test('turnier start accepts drawn group schedules from 2 to 256 entries', async () => {
  const { context } = await createApp();
  for (const count of [2, 3, 4, 5, 16, 17, 64, 128, 256]) {
    const result = JSON.parse(vm.runInContext(`
      (() => {
        state.currentTournamentId = 't';
        state.currentTournamentStatus = 'open';
        state.tournaments = [{ id: 't', status: 'open' }];
        state.configuration.boardCount = '1';
        state.entries = Array.from({ length: ${count} }, (_, id) => ({ id: String(id), tournament_id: 't' }));
        resetPhaseDefaults(${count});
        const groupCount = currentGroupCount();
        const size = Math.floor(${count} / groupCount);
        let offset = 0;
        state.drawGroups = Array.from({ length: groupCount }, (_, index) => {
          const length = size + (index < ${count} % groupCount ? 1 : 0);
          const group = state.entries.slice(offset, offset + length);
          offset += length;
          return group;
        });
        state.drawBracketEntries = null;
        state.drawBracketSlots = createGroupBracketSlots(
          state.drawGroups, Math.min(${count}, Number(state.configuration.qualifierCount)), state.configuration.luckyLosers
        );
        const expected = state.drawGroups.reduce((total, group) => total + group.length * (group.length - 1) / 2, 0);
        const payload = tournamentStartPayload();
        const markup = renderResultsStep({ id: 10, title: 'Turnierstart', description: '' });
        return JSON.stringify({ expected, count: payload.matches.length, disabled: /id="startTournamentButton"[^>]*disabled/.test(markup) });
      })()
    `, context));
    assert.equal(result.count, result.expected, `${count} entries`);
    assert.equal(result.disabled, false, `${count} entries`);
  }
});

test('direct knockout start sends only the first round and uses rules for large brackets', async () => {
  const { context } = await createApp();
  for (const [count, ruleKey] of [[2, 'round-6'], [5, 'round-4'], [65, 'round-128'], [129, 'round-256'], [256, 'round-256']]) {
    const result = JSON.parse(vm.runInContext(`
      (() => {
        state.currentTournamentId = 't';
        state.entries = Array.from({ length: ${count} }, (_, id) => ({ id: String(id), tournament_id: 't' }));
        resetPhaseDefaults(${count});
        state.configuration.groupPhaseEnabled = false;
        state.configuration.placementPhaseEnabled = true;
        state.drawGroups = null;
        const size = nextBracketSize(${count});
        const byes = size - ${count};
        state.drawBracketEntries = [
          ...state.entries.slice(0, byes).flatMap((entry) => [entry, null]),
          ...state.entries.slice(byes)
        ];
        const payload = tournamentStartPayload();
        const laterKnown = buildMatchSchedule().filter((match) =>
          match.phase === 'Endrunde' && match.bracketRound > 0 && match.firstEntryId && match.secondEntryId).length;
        return JSON.stringify({ ruleKey: payload.ruleKey, count: payload.matches.length, laterKnown });
      })()
    `, context));
    assert.equal(result.ruleKey, ruleKey);
    assert.equal(result.count, count - (2 ** Math.ceil(Math.log2(count))) / 2);
    if (count === 5) assert.ok(result.laterKnown > 0);
  }
});

test('group winners and runners-up cannot meet before the final in supported bracket shapes', async () => {
  const { context } = await createApp();
  for (const [qualifiers, groupCount, groupSize] of [
    [8, 2, 4], [8, 3, 5], [16, 3, 6], [16, 4, 4], [16, 5, 4], [32, 4, 8]
  ]) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const slots = JSON.parse(vm.runInContext(`
        state.configuration.placementPhaseEnabled = true;
        JSON.stringify(createGroupBracketSlots(
          Array.from({ length: ${groupCount} }, () => Array(${groupSize}).fill({})),
          ${qualifiers},
          true
        ).endRound)
      `, context));
      const matchCount = slots.length / 2;
      for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
        const winnerMatch = slots.findIndex((seed) =>
          seed?.type === 'group' && seed.groupIndex === groupIndex && seed.place === 1) / 2;
        const runnerUpMatch = slots.findIndex((seed) =>
          seed?.type === 'group' && seed.groupIndex === groupIndex && seed.place === 2) / 2;
        if (winnerMatch >= 0 && runnerUpMatch >= 0) {
          assert.notEqual(winnerMatch < matchCount / 2, runnerUpMatch < matchCount / 2,
            `group ${groupIndex} meets before the final for ${qualifiers} qualifiers`);
        }
      }
    }
  }
});

test('direct knockout draw persists and restores its first-round pairings', async () => {
  const { context, responses, requests } = await createApp();
  const entryIds = Array.from({ length: 5 }, (_, index) =>
    `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`);
  vm.runInContext(`
    state.currentTournamentId = 't';
    state.tournaments = [{ id: 't', name: 'Testturnier', status: 'open' }];
    state.entries = ${JSON.stringify(entryIds)}.map((id) => ({ id, tournament_id: 't' }));
    resetPhaseDefaults(5);
    state.configuration.groupPhaseEnabled = false;
    state.configuration.luckyLosers = false;
  `, context);

  await vm.runInContext('performTournamentDraw()', context);
  const payload = JSON.parse(requests.find((request) =>
    request.url === '/api/tournaments/t/draw' && request.options.method === 'PUT').options.body);
  assert.equal(payload.groups, null);
  assert.equal(payload.directBracketEntries.length, 8);
  assert.equal(payload.directBracketEntries.filter(Boolean).length, entryIds.length);
  assert.equal(payload.directBracketEntries.filter((entry) => entry === null).length, 3);

  responses['/api/tournaments/t/draw'] = payload;
  vm.runInContext('resetDraw()', context);
  await vm.runInContext('openTournament("t")', context);
  const restored = JSON.parse(vm.runInContext(
    'JSON.stringify(state.drawBracketEntries.map((entry) => entry?.id ?? null))',
    context
  ));
  assert.deepEqual(restored, payload.directBracketEntries);
});

test('schedule counts agree with badges across phase settings and byes', async () => {
  const { context } = await createApp();
  const error = vm.runInContext(`
    (() => {
      state.currentTournamentId = 't';
      for (let count = 0; count <= 34; count += 1) {
        state.entries = Array.from({ length: count }, (_, id) => ({ id, tournament_id: 't' }));
        for (const groupEnabled of [true, false]) {
          for (const placementGames of [true, false]) {
            resetPhaseDefaults(count);
            state.configuration.groupPhaseEnabled = groupEnabled;
            state.configuration.placementPhaseEnabled = true;
            state.configuration.placementGames = placementGames;
            if (groupEnabled) {
              const groupCount = Math.min(currentGroupCount(), count);
              const baseSize = groupCount ? Math.floor(count / groupCount) : 0;
              let offset = 0;
              state.drawGroups = Array.from({ length: groupCount }, (_, index) => {
                const size = baseSize + (index < count % groupCount ? 1 : 0);
                const group = state.entries.slice(offset, offset + size);
                offset += size;
                return group;
              });
            } else {
              state.drawGroups = null;
              state.drawBracketEntries = state.entries;
            }
            const matches = buildMatchSchedule();
            const metrics = calculateTournamentMetrics(count, currentGroupCount(), 1, {
              ...state.configuration, qualifierCount: Number(state.configuration.qualifierCount)
            });
            for (const [phase, key] of [['Gruppenphase', 'groupGames'], ['Endrunde', 'finalGames'], ['Lucky Losers', 'luckyGames']]) {
              const actual = matches.filter((match) => match.phase === phase).length;
              if (actual !== metrics[key]) return JSON.stringify({ count, groupEnabled, placementGames, phase, actual, expected: metrics[key] });
            }
            for (const match of matches) {
              for (const entry of [match.first, match.second]) {
                if (entry?.match?.number >= match.number) return 'forward reference';
              }
            }
          }
        }
      }
      return null;
    })()
  `, context);
  assert.equal(error, null);
});

test('duration badges follow rules, board count, placement rounds, and ten-minute rounding', async () => {
  const { context } = await createApp();
  const actual = JSON.parse(vm.runInContext(`
    (() => {
      state.currentTournamentId = 't';
      state.entries = Array.from({ length: 8 }, (_, id) => ({ id, tournament_id: 't' }));
      resetPhaseDefaults(8);
      state.configuration.boardCount = '1';
      updateTournamentMetrics();
      const oneBoard = {
        groupGames: document.getElementById('tournamentGroupGames').textContent,
        groupDuration: document.getElementById('tournamentGroupDuration').textContent,
        finalDuration: document.getElementById('tournamentFinalDuration').textContent
      };
      state.configuration.boardCount = '3';
      updateTournamentMetrics();
      const threeBoards = {
        groupDuration: document.getElementById('tournamentGroupDuration').textContent,
        finalDuration: document.getElementById('tournamentFinalDuration').textContent
      };
      state.configuration.groupCount = '1';
      updateTournamentMetrics();
      const changedGroupCount = {
        groupGames: document.getElementById('tournamentGroupGames').textContent,
        groupDuration: document.getElementById('tournamentGroupDuration').textContent
      };
      state.configuration.groupCount = '2';
      state.configuration['legs-group'] = '3';
      updateTournamentMetrics();
      const updatedGroupRule = document.getElementById('tournamentGroupDuration').textContent;
      const surchargePreset = {
        startingScore: 501,
        setsToWin: 1,
        legsToWin: 2,
        startRule: 'double_in',
        checkoutRule: 'double_out'
      };
      return JSON.stringify({
        oneBoard,
        threeBoards,
        changedGroupCount,
        updatedGroupRule,
        surchargeDuration: formatDurationMinutes(estimateDurationMinutes(
          1, surchargePreset, 1, state.generalSettings.timings
        )),
        placementRoundCounts: placementBracketRuleCounts(8, true)
      });
    })()
  `, context));

  assert.deepEqual(actual.oneBoard, {
    groupGames: '12',
    groupDuration: '2:00',
    finalDuration: '5:20'
  });
  assert.deepEqual(actual.threeBoards, {
    groupDuration: '0:40',
    finalDuration: '1:50'
  });
  assert.deepEqual(actual.changedGroupCount, {
    groupGames: '28',
    groupDuration: '1:30'
  });
  assert.equal(actual.updatedGroupRule, '1:20');
  assert.equal(actual.surchargeDuration, '0:30');
  assert.deepEqual(actual.placementRoundCounts, {
    'round-4': 4,
    'round-5': 2,
    'round-6': 1,
    'round-7': 5
  });
});

test('the final remains last when only lucky losers are enabled', async () => {
  const { context } = await createApp();
  const lastMatches = JSON.parse(vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = Array.from({ length: 8 }, (_, id) => ({ id, tournament_id: 't' }));
    resetPhaseDefaults(8);
    state.configuration.qualifierCount = '4';
    state.configuration.placementPhaseEnabled = false;
    state.configuration.luckyLosers = true;
    state.drawGroups = [state.entries.slice(0, 4), state.entries.slice(4)];
    JSON.stringify(buildMatchSchedule().slice(-2).map((match) => [match.phase, match.label]));
  `, context));
  assert.deepEqual(lastMatches, [['Lucky Losers', 'Spiel um Platz 3'], ['Lucky Losers', 'Finale']]);
});

test('direct knockout schedule uses drawn pairings and passes byes forward', async () => {
  const { context } = await createApp();
  const result = JSON.parse(vm.runInContext(`
    state.currentTournamentId = 't';
    state.entries = ['Ada', 'Ben', 'Cara'].map((name, id) => ({
      id, tournament_id: 't', person_id: id, person_first_name: name
    }));
    resetPhaseDefaults(3);
    state.configuration.groupPhaseEnabled = false;
    state.configuration.placementPhaseEnabled = true;
    state.drawBracketEntries = [state.entries[0], null, state.entries[1], state.entries[2]];
    JSON.stringify(buildMatchSchedule().map((match) => ({
      number: match.number, label: match.label,
      first: typeof match.first === 'string' ? match.first : match.first.match
        ? match.first.outcome + ' Spiel ' + match.first.match.number
        : drawEntryLabel(match.first),
      second: typeof match.second === 'string' ? match.second : match.second.match
        ? match.second.outcome + ' Spiel ' + match.second.match.number
        : drawEntryLabel(match.second)
    })));
  `, context));
  assert.deepEqual(result, [
    { number: 1, label: 'Halbfinale', first: 'Ben', second: 'Cara' },
    { number: 2, label: 'Finale', first: 'Ada', second: 'Sieger Spiel 1' }
  ]);
});
