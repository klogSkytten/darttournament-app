const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function dashboard() {
  const page = { innerHTML: '' };
  const error = { hidden: true, textContent: '' };
  const context = vm.createContext({
    document: { getElementById: (id) => id === 'display' ? page : error },
    crypto: { getRandomValues: (array) => array },
    navigator: {},
    window: { addEventListener() {} },
    setInterval() {},
    fetch: async (url) => ({
      ok: true,
      json: async () => ({ data: url === '/api/broadcast/tournament' ? null : {} })
    }),
    console, Uint8Array, Date, Blob
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), context);
  return context;
}

function fixture() {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  return {
    tournament: {
      id: 't', name: 'Test', status: 'running', broadcast_options: {},
      draw: {
        configuration: { groupPhaseEnabled: true, placementPhaseEnabled: true, luckyLosers: true, qualifierCount: 4 },
        groups: [['a', 'b'], ['c', 'd'], ['e', 'f']],
        brackets: { endRound: [], luckyLosers: [] }
      }
    },
    entries: ids.map((id) => ({ id, person_first_name: id, members: [{ person_id: id }] })),
    matches: { phases: [{ phase_type: 'group', settings: { groupRanking: ['Platzierung', 'Siege', 'Leg-Differenz', '3-Dart-Average'] } }], matches: [] }
  };
}

test('pre-start pages change at draw activation and running selection is gated by completion', () => {
  const context = dashboard();
  context.input = fixture();
  assert.equal(vm.runInContext("slidePages({...input, tournament: {...input.tournament, status: 'open'}})[0].kind", context), 'welcome');
  assert.equal(vm.runInContext("slidePages({...input, tournament: {...input.tournament, status: 'open', broadcast_draw_opened: true}})[0].kind", context), 'draw');
  assert.equal(vm.runInContext("slidePages(input).some((page) => page.kind === 'final')", context), false);
  context.input.matches.matches.push({ phaseType: 'group', status: 'completed', participants: [] });
  assert.equal(vm.runInContext("slidePages(input).some((page) => page.kind === 'final')", context), true);
  context.input.tournament.broadcast_options.broadcastPlacementRound = false;
  assert.equal(vm.runInContext("slidePages(input).some((page) => page.kind === 'final')", context), false);
});

test('group qualification uses cross-group criteria without inventing results for ties', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.matches = [
    { phaseType: 'group', status: 'completed', winnerEntryId: 'a', participants: [
      { tournamentEntryId: 'a', legsWon: 2 }, { tournamentEntryId: 'b', legsWon: 0 }
    ] },
    { phaseType: 'group', status: 'completed', winnerEntryId: 'c', participants: [
      { tournamentEntryId: 'c', legsWon: 2 }, { tournamentEntryId: 'd', legsWon: 1 }
    ] },
    { phaseType: 'group', status: 'completed', winnerEntryId: 'e', participants: [
      { tournamentEntryId: 'e', legsWon: 2 }, { tournamentEntryId: 'f', legsWon: 0 }
    ] }
  ];
  assert.equal(vm.runInContext("groupStandings(input).flat().filter(row => row.qualified).map(row => row.id).sort().join(',')", context), 'a,c,d,e');
  context.input.matches.matches[1].participants[1].legsWon = 0;
  assert.equal(vm.runInContext("groupStandings(input).flat().filter(row => row.qualified).map(row => row.id).sort().join(',')", context), 'a,c,e');
});

test('missing averages do not decide places when later criteria exist', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.phases[0].settings.groupRanking = ['3-Dart-Average', 'Siege'];
  context.input.matches.matches = [{
    phaseType: 'group', status: 'completed', winnerEntryId: 'a',
    participants: [{ tournamentEntryId: 'a', legsWon: 2 }, { tournamentEntryId: 'b', legsWon: 0 }],
    snapshot: { playerStats: { a: { points: 90, darts: 3 } } }
  }];
  assert.equal(vm.runInContext("groupStandings(input)[0].map(row => row.place).join(',')", context), '1,1');
});

test('active games use live score, remaining points and combined team average', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.entries[0].members.push({ person_id: 'a2' });
  context.input.matches.matches = [{
    phaseType: 'group', status: 'in_progress', matchNumber: 1, boardNumber: 1,
    rules: { setsToWin: 1 }, participants: [{ tournamentEntryId: 'a', legsWon: 1 }],
    snapshot: { remainingScores: { a: 42 }, playerStats: { a: { points: 90, darts: 3 }, a2: { points: 30, darts: 3 } } }
  }];
  const html = vm.runInContext("renderSlide({kind: 'current'}, input)", context);
  assert.match(html, /Rest <em>42<\/em>/);
  assert.match(html, /Ø 60\.00/);
  assert.match(html, /<b>1<\/b>/);
});

test('slide selection changes at the next cycle, not during the current one', () => {
  const context = dashboard();
  context.input = fixture();
  vm.runInContext(`
    data = input;
    data.settings = { broadcasting: { slideDurationSeconds: 1 } };
    sequence = slidePages(data);
    position = 0;
    data.tournament.broadcast_options.broadcastCurrentMatches = false;
    nextSlideAt = 0;
    advance();
  `, context);
  assert.equal(vm.runInContext('sequence[position].kind', context), 'current');
  vm.runInContext('nextSlideAt = 0; advance(); nextSlideAt = 0; advance();', context);
  assert.equal(vm.runInContext("sequence.some(slide => slide.kind === 'current')", context), false);
});

test('large brackets include a page for later rounds', () => {
  const context = dashboard();
  context.input = fixture();
  assert.equal(vm.runInContext('bracketPageCount(32)', context), 3);
  assert.equal(vm.runInContext('bracketPageCount(256)', context), 17);
  assert.match(vm.runInContext("bracket(Array(32).fill({type: 'placeholder', index: 1}), input, 2)", context), /Gewinner offen/);
});

test('group tables paginate without dropping entries when space is reserved for the footer', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.draw.groups = [['a', 'b', 'c', 'd', 'e', 'f']];
  assert.equal(vm.runInContext("slidePages(input).filter(slide => slide.kind === 'groups').length", context), 2);
  const lastPage = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 0, rowPage: 1}, input)", context);
  assert.match(lastPage, /<td>f<\/td>/);
  assert.doesNotMatch(lastPage, /<td>a<\/td>/);
});

test('display routes render the persistent footer with the broadcasting package version', async () => {
  const app = require('../src/index');
  const { version } = require('../package.json');
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const route of ['/display', '/display/', '/display/index.html']) {
      const response = await fetch(`${base}${route}`);
      const html = await response.text();
      assert.equal(response.status, 200);
      assert.match(html, /<\/main>\s*<footer class="bottombar">/);
      assert.ok(html.includes(`<span class="footer-version">v${version}</span>`));
      assert.doesNotMatch(html, /__APP_VERSION__/);
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('display status tracks multiple independent displays and leave events', async () => {
  const app = require('../src/index');
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/display`;
    const send = (body) => fetch(`${url}/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const active = async () => (await (await fetch(`${url}/status`)).json()).active;
    assert.equal(await active(), false);
    assert.equal((await send({ id: 'bad' })).status, 400);
    await send({ id: 'a'.repeat(32) });
    await send({ id: 'b'.repeat(32) });
    await send({ id: 'a'.repeat(32), leaving: true });
    assert.equal(await active(), true);
    await send({ id: 'b'.repeat(32), leaving: true });
    assert.equal(await active(), false);
    await send({ id: 'c'.repeat(32) });
    const now = Date.now;
    try {
      Date.now = () => now() + 20001;
      assert.equal(await active(), false);
    } finally {
      Date.now = now;
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
