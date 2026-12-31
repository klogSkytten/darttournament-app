const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function dashboard(page = { innerHTML: '', querySelector: () => null }, handlers = {}) {
  const error = { hidden: true, textContent: '' };
  const context = vm.createContext({
    document: { getElementById: (id) => id === 'display' ? page : error },
    crypto: { getRandomValues: (array) => array },
    navigator: {},
    window: { addEventListener(event, handler) { handlers[event] = handler; } },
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

test('winner presentation requires a finished tournament and completed final and respects its option', () => {
  const context = dashboard();
  context.input = fixture();
  const match = {
    phaseType: 'knockout', phaseName: 'Endrunde · Finale', label: 'Finale',
    status: 'in_progress', winnerEntryId: 'a', participants: [],
  };
  context.input.matches.matches.push(match);
  const hasWinner = () => vm.runInContext("slidePages(input).some(page => page.kind === 'winner')", context);
  assert.equal(hasWinner(), false);
  match.status = 'completed';
  assert.equal(hasWinner(), false);
  context.input.tournament.status = 'finished';
  assert.equal(hasWinner(), true);
  context.input.tournament.broadcast_options.broadcastWinnerPresentation = false;
  assert.equal(hasWinner(), false);
  delete context.input.tournament.broadcast_options.broadcastWinnerPresentation;
  match.phaseType = 'lucky_losers';
  assert.equal(hasWinner(), false);
  match.phaseType = 'knockout';
  context.input.matches.phases.push({ name: match.phaseName, settings: { qualificationTieBreak: {} } });
  assert.equal(hasWinner(), false);
  context.input.matches.phases.pop();
  match.winnerEntryId = 'unknown';
  assert.equal(hasWinner(), false);
});

test('completed end-round final limits slides and only includes lucky losers if played', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.broadcast_options.broadcastHighscores = true;
  const final = {
    matchNumber: 10, phaseType: 'knockout', phaseName: 'Endrunde · Finale',
    label: 'Finale', status: 'in_progress', winnerEntryId: 'a', participants: [],
  };
  const lucky = { matchNumber: 8, phaseType: 'lucky_losers', status: 'scheduled', participants: [] };
  context.input.matches.matches = [
    { matchNumber: 1, phaseType: 'group', status: 'completed', participants: [] }, final, lucky,
  ];
  const kinds = () => vm.runInContext("slidePages(input).map(page => page.kind).join(',')", context);
  assert.equal(kinds(), 'next,current,highscores,lucky,final');
  final.status = 'completed';
  assert.equal(kinds(), 'highscores,final');
  context.input.tournament.status = 'finished';
  assert.equal(kinds(), 'highscores,final,winner');
  lucky.status = 'completed';
  assert.equal(kinds(), 'highscores,lucky,final,winner');
  lucky.status = 'in_progress';
  assert.equal(kinds(), 'highscores,lucky,final,winner');
  context.input.tournament.broadcast_options.broadcastLuckyLosers = false;
  context.input.tournament.broadcast_options.broadcastHighscores = false;
  context.input.tournament.broadcast_options.broadcastPlacementRound = false;
  context.input.tournament.broadcast_options.broadcastWinnerPresentation = false;
  assert.equal(kinds(), '');
  context.input.matches.phases.push({ name: final.phaseName, settings: { qualificationTieBreak: {} } });
  assert.equal(kinds(), 'next,current');
});

test('finished final removes obsolete slides from the current cycle immediately', async () => {
  const context = dashboard();
  await new Promise(setImmediate);
  context.input = fixture();
  context.input.settings = { broadcasting: { slideDurationSeconds: 10 } };
  context.input.tournament.broadcast_options.broadcastHighscores = true;
  context.input.matches.matches = [
    { matchNumber: 1, phaseType: 'group', status: 'completed', participants: [] },
    { matchNumber: 10, phaseType: 'knockout', label: 'Finale', status: 'completed', participants: [] },
    { matchNumber: 11, phaseType: 'lucky_losers', status: 'scheduled', participants: [] },
  ];
  context.fetch = async (url) => ({
    ok: true,
    json: async () => ({
      data: url === '/api/broadcast/tournament' ? context.input.tournament
        : url === '/api/settings' ? context.input.settings
          : url.endsWith('/entries') ? context.input.entries
            : url.endsWith('/highscores') ? { players: [], scores: [], checkoutScores: [] } : context.input.matches,
    }),
  });
  vm.runInContext(`
    data = input; phaseKey = 't:running:undefined';
    sequence = [{ kind: 'next' }, { kind: 'current' }, { kind: 'highscores' }, { kind: 'lucky' }, { kind: 'final' }];
    position = 1; nextSlideAt = 0;
  `, context);
  await vm.runInContext('refresh()', context);
  assert.equal(vm.runInContext("sequence.map(slide => slide.kind).join(',')", context), 'highscores,final');
  assert.equal(vm.runInContext('sequence[position].kind', context), 'highscores');
  assert.ok(vm.runInContext('nextSlideAt', context) > Date.now());
});

test('winner presentation combines team statistics and handles names and missing values', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.status = 'finished';
  context.input.matches.matches = [{
    phaseType: 'knockout', label: 'Finale', status: 'completed', winnerEntryId: 'a',
  }];
  const winner = context.input.entries[0];
  winner.person_id = 'a';
  winner.person_first_name = 'Alex';
  winner.person_last_name = 'Müller';
  context.input.highscores = { players: [
    { personId: 'a', points: 400, darts: 18, highestScore: 140, checkoutAttempts: 4, checkouts: 1 },
    { personId: 'b', points: 200, darts: 12, highestScore: 180, checkoutAttempts: 1, checkouts: 1 },
    { personId: 'c', points: 999, darts: 3, highestScore: 170, checkoutAttempts: 1, checkouts: 1 },
  ] };
  let html = vm.runInContext("renderSlide({kind:'winner'}, input)", context);
  assert.match(html, /<h1>Alex<\/h1>/);
  assert.match(html, /66\.67/);
  assert.match(html, /140/);
  assert.match(html, /25\.00 %/);
  assert.doesNotMatch(html, /<header/);
  winner.person_nickname = '<Ace>';
  assert.match(vm.runInContext("renderSlide({kind:'winner'}, input)", context), /&lt;Ace&gt;/);
  winner.person_nickname = null;
  context.input.entries[1].person_first_name = 'alex';
  assert.match(vm.runInContext("renderSlide({kind:'winner'}, input)", context), /<h1>Alex Müller<\/h1>/);
  winner.team_name = 'Die Gewinner';
  winner.members.push({ person_id: 'b' });
  html = vm.runInContext("renderSlide({kind:'winner'}, input)", context);
  assert.match(html, /<h1>Die Gewinner<\/h1>/);
  assert.match(html, /60\.00/);
  assert.match(html, /180/);
  assert.match(html, /40\.00 %/);
  context.input.highscores.players = [];
  html = vm.runInContext("renderSlide({kind:'winner'}, input)", context);
  assert.equal((html.match(/<strong>–<\/strong>/g) || []).length, 3);
});

test('winner statistics load even when the highscore slide is disabled', async () => {
  const context = dashboard();
  await new Promise(setImmediate);
  context.input = fixture();
  context.input.tournament.status = 'finished';
  context.input.matches.matches = [{
    phaseType: 'knockout', label: 'Finale', status: 'completed', winnerEntryId: 'a',
  }];
  context.input.settings = { broadcasting: { slideDurationSeconds: 10 } };
  const requests = [];
  context.fetch = async (url) => {
    requests.push(url);
    return { ok: true, json: async () => ({
      data: url === '/api/broadcast/tournament' ? context.input.tournament
        : url === '/api/settings' ? context.input.settings
          : url.endsWith('/entries') ? context.input.entries
            : url.endsWith('/highscores') ? { players: [] } : context.input.matches,
    }) };
  };
  await vm.runInContext('refresh()', context);
  assert.ok(requests.some((url) => url.endsWith('/highscores')));
  assert.equal(vm.runInContext("sequence.some(slide => slide.kind === 'winner')", context), true);
  context.input.tournament.broadcast_options.broadcastWinnerPresentation = false;
  vm.runInContext('sequence = [];', context);
  requests.length = 0;
  await vm.runInContext('refresh()', context);
  assert.equal(requests.some((url) => url.endsWith('/highscores')), false);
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

test('group tables add won legs from completed group matches', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.matches = [
    { phaseType: 'group', status: 'completed', winnerEntryId: 'a', participants: [
      { tournamentEntryId: 'a', setsWon: 1, legsWon: 2 }, { tournamentEntryId: 'b', setsWon: 0, legsWon: 1 },
    ] },
    { phaseType: 'group', status: 'completed', winnerEntryId: 'b', participants: [
      { tournamentEntryId: 'a', setsWon: 0, legsWon: 1 }, { tournamentEntryId: 'b', setsWon: 1, legsWon: 3 },
    ] },
    { phaseType: 'group', status: 'in_progress', participants: [
      { tournamentEntryId: 'a', legsWon: 5 }, { tournamentEntryId: 'b', legsWon: 0 },
    ] },
    { phaseType: 'knockout', status: 'completed', participants: [
      { tournamentEntryId: 'a', legsWon: 8 }, { tournamentEntryId: 'b', legsWon: 0 },
    ] },
  ];
  assert.equal(vm.runInContext("groupStandings(input)[0].find(row => row.id === 'a').legsWon", context), 3);
  assert.equal(vm.runInContext("groupStandings(input)[0].find(row => row.id === 'b').legsWon", context), 4);
  assert.equal(vm.runInContext("groupStandings(input)[1].find(row => row.id === 'c').legsWon", context), 0);
  const html = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 0, rowPage: 0}, input)", context);
  assert.match(html, /<th aria-label="Platzierung"><\/th><th aria-label="Name"><\/th><th>M<\/th><th>S<\/th><th>L<\/th><th>Ø<\/th>/);
  assert.match(html, /class="group-legend-mark"[^>]*><\/span>\s*<span>für Endrunde qualifiziert<\/span>/);
  assert.match(html, /<td>a<\/td><td>2<\/td><td>1<\/td>\s*<td>3<\/td>/);
  assert.match(html, /<td>b<\/td><td>2<\/td><td>1<\/td>\s*<td>4<\/td>/);
});

test('group tables show shared places only for the first entry, including across pages', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.draw.groups = [['a', 'b', 'c', 'd', 'e']];
  context.input.matches.matches = [{
    phaseType: 'group', status: 'completed', winnerEntryId: 'a',
    participants: [{ tournamentEntryId: 'a', legsWon: 2 }, { tournamentEntryId: 'b', legsWon: 0 }],
  }];
  const html = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 0, rowPage: 0}, input)", context);
  const placements = Array.from(html.matchAll(/<tr class="[^"]*">\s*<td>(\d*)<\/td><td>([^<]+)<\/td>/g),
    (match) => [match[2], match[1]]);
  assert.deepEqual(placements, [['a', '1'], ['b', '2'], ['c', ''], ['d', ''], ['e', '']]);

  context.input.tournament.draw.groups = [['a', 'b', 'c', 'd', 'e', 'f']];
  context.input.matches.matches = [];
  const firstPage = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 0, rowPage: 0}, input)", context);
  const secondPage = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 0, rowPage: 1}, input)", context);
  assert.match(firstPage, /<td>1<\/td><td>a<\/td>/);
  assert.match(secondPage, /<td><\/td><td>f<\/td>/);
});

test('group slides remain until the first final-round or lucky-losers match starts', async () => {
  const context = dashboard();
  await new Promise(setImmediate);
  context.input = fixture();
  context.input.settings = { broadcasting: { slideDurationSeconds: 10 } };
  context.input.matches.phases[0].status = 'in_progress';
  context.input.matches.matches = [{
    phaseType: 'group', status: 'completed', winnerEntryId: 'a',
    participants: [{ tournamentEntryId: 'a', legsWon: 2 }, { tournamentEntryId: 'b', legsWon: 0 }],
  }];
  assert.equal(vm.runInContext("slidePages(input).some(slide => slide.kind === 'groups')", context), true);
  context.input.matches.phases[0].status = 'completed';
  context.input.matches.matches.push(
    { phaseType: 'knockout', phaseName: 'Endrunde · Halbfinale', status: 'scheduled' },
    { phaseType: 'lucky_losers', phaseName: 'Lucky Losers · Finale', status: 'scheduled' },
    { phaseType: 'knockout', phaseName: 'Entscheidungsspiele · Qualifikation', status: 'in_progress' },
  );
  context.input.matches.phases.push({
    phase_type: 'knockout', name: 'Entscheidungsspiele · Qualifikation',
    settings: { qualificationTieBreak: {} },
  });
  assert.equal(vm.runInContext("slidePages(input).some(slide => slide.kind === 'groups')", context), true);
  for (const index of [1, 2]) {
    for (const status of ['in_progress', 'completed']) {
      context.input.matches.matches[index].status = status;
      assert.equal(vm.runInContext("slidePages(input).some(slide => slide.kind === 'groups')", context), false);
    }
    context.input.matches.matches[index].status = 'scheduled';
  }
  context.input.tournament.broadcast_options.broadcastCurrentResults = false;
  assert.equal(vm.runInContext("slidePages(input).some(slide => slide.kind === 'groups')", context), false);
  context.input.tournament.broadcast_options.broadcastCurrentResults = true;

  context.fetch = async (url) => ({
    ok: true,
    json: async () => ({
      data: url === '/api/broadcast/tournament' ? context.input.tournament
        : url === '/api/settings' ? context.input.settings
          : url.endsWith('/entries') ? context.input.entries : context.input.matches,
    }),
  });
  context.input.tournament.broadcast_options.broadcastCurrentMatches = false;
  vm.runInContext(`
    data = input; phaseKey = 't:running:undefined';
    sequence = [{ kind: 'next' }, { kind: 'groups' }, { kind: 'groups' }, { kind: 'current' }];
    position = 0; nextSlideAt = 123;
  `, context);
  await vm.runInContext('refresh()', context);
  assert.equal(vm.runInContext("sequence.map(slide => slide.kind).join(',')", context), 'next,groups,groups,current');
  assert.equal(vm.runInContext('nextSlideAt', context), 123);
  context.input.matches.matches[2].status = 'in_progress';
  await vm.runInContext('refresh()', context);
  assert.equal(vm.runInContext("sequence.map(slide => slide.kind).join(',')", context), 'next,current');
  assert.equal(vm.runInContext('sequence[position].kind', context), 'next');
  assert.equal(vm.runInContext('nextSlideAt', context), 123);

  vm.runInContext(`
    sequence = [{ kind: 'next' }, { kind: 'groups' }, { kind: 'groups' }, { kind: 'current' }];
    position = 1; nextSlideAt = 0;
  `, context);
  await vm.runInContext('refresh()', context);
  assert.equal(vm.runInContext('sequence[position].kind', context), 'current');
  assert.ok(vm.runInContext('nextSlideAt', context) > Date.now());

  context.input.tournament.broadcast_options = {
    broadcastNextMatches: false, broadcastCurrentMatches: false,
    broadcastLuckyLosers: false, broadcastPlacementRound: false,
  };
  vm.runInContext("sequence = [{ kind: 'groups' }]; position = 0;", context);
  await vm.runInContext('refresh()', context);
  assert.equal(vm.runInContext('sequence.length', context), 0);
});

test('group results remain visible when a tournament has no final round or lucky losers', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.status = 'finished';
  context.input.tournament.draw.configuration.placementPhaseEnabled = false;
  context.input.tournament.draw.configuration.luckyLosers = false;
  context.input.matches.phases[0].status = 'completed';
  assert.equal(vm.runInContext("slidePages(input).some(slide => slide.kind === 'groups')", context), true);
  context.input.tournament.draw.configuration.groupPhaseEnabled = false;
  assert.equal(vm.runInContext("slidePages(input).some(slide => slide.kind === 'groups')", context), false);
});

test('won legs decide group places even when averages are missing', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.phases[0].settings.groupRanking = ['3-Dart-Average', 'Siege'];
  context.input.matches.matches = [{
    phaseType: 'group', status: 'completed', winnerEntryId: 'a',
    participants: [{ tournamentEntryId: 'a', legsWon: 2 }, { tournamentEntryId: 'b', legsWon: 0 }],
    snapshot: { playerStats: { a: { points: 90, darts: 3 } } }
  }];
  assert.equal(vm.runInContext("groupStandings(input)[0].map(row => row.place).join(',')", context), '1,2');
});

test('missing match averages use the direct comparison and display a dash', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.draw.groups = [['a', 'b', 'c']];
  const match = (winner, first, second, firstSets, secondSets, firstLegs, secondLegs) => ({
    phaseType: 'group', status: 'completed', winnerEntryId: winner,
    participants: [
      { tournamentEntryId: first, setsWon: firstSets, legsWon: firstLegs },
      { tournamentEntryId: second, setsWon: secondSets, legsWon: secondLegs },
    ],
  });
  context.input.matches.matches = [
    match('a', 'a', 'b', 1, 0, 2, 1),
    match('c', 'a', 'c', 0, 1, 1, 2),
    match('b', 'b', 'c', 1, 0, 2, 0),
  ];
  assert.equal(vm.runInContext("groupStandings(input)[0].map(row => row.id + row.place).join(',')", context), 'a1,b2,c3');
  const html = vm.runInContext("renderSlide({kind:'groups', batchIndex:0}, input)", context);
  assert.match(html, /<td>a<\/td><td>2<\/td><td>1<\/td>\s*<td>3<\/td><td>–<\/td>/);
});

test('one highscore slide begins after the first completed game and hides empty categories', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.broadcast_options.broadcastHighscores = true;
  context.input.highscores = {
    players: Array.from({ length: 12 }, (_, index) => ({
      name: `Player ${index}`, average: 50 + index, first9Average: 60 + index,
      checkoutRate: 20 + index, bouncers: 0,
    })),
    scores: [{ name: 'Ada', score: 180, count: 2 }],
    checkoutScores: [{ name: 'Ada', score: 121, count: 1 }],
  };
  context.input.matches.matches = [{ status: 'in_progress' }];
  assert.equal(vm.runInContext("slidePages(input).filter(item => item.kind === 'highscores').length", context), 0);
  context.input.matches.matches[0].status = 'completed';
  assert.equal(vm.runInContext("slidePages(input).filter(item => item.kind === 'highscores').length", context), 1);
  const html = vm.runInContext("renderSlide({kind:'highscores'}, input)", context);
  assert.equal((html.match(/class="card highscore-card"/g) || []).length, 5);
  assert.doesNotMatch(html, /<h2>Bouncer<\/h2>/);
  const sections = Array.from(html.matchAll(/<section class="card highscore-card"><h2>(.*?)<\/h2>([\s\S]*?)<\/section>/g));
  const average = sections.find((section) => section[1] === 'Average')[2];
  assert.equal((average.match(/<li>/g) || []).length, 10);
  assert.ok(average.indexOf('Player 11') < average.indexOf('Player 10'));
  assert.doesNotMatch(average, /Player 0</);
  assert.match(sections.find((section) => section[1] === 'Score')[2],
    /<span class="highscore-count">2\*<\/span><strong class="highscore-value">180<\/strong>/);
  context.input.highscores.players[0].bouncers = 1;
  assert.match(vm.runInContext("renderSlide({kind:'highscores'}, input)", context), /<h2>Bouncer<\/h2>/);
  context.input.highscores = { players: [], scores: [], checkoutScores: [] };
  const empty = vm.runInContext("renderSlide({kind:'highscores'}, input)", context);
  assert.match(empty, /Noch keine aufgezeichneten Ergebnisse vorhanden/);
  assert.doesNotMatch(empty, /class="card highscore-card"/);
});

test('highscore places are shared for equal displayed values and repeated scores show their count', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.highscores = {
    players: [
      { name: 'Ada', average: 75.004, first9Average: null, checkoutRate: 37.5, bouncers: 3 },
      { name: 'Bea', average: 75.003, first9Average: null, checkoutRate: 30, bouncers: 2 },
      { name: 'Cleo', average: 70, first9Average: null, checkoutRate: 30, bouncers: 2 },
      { name: 'Dan', average: 60, first9Average: null, checkoutRate: 20, bouncers: 1 },
    ],
    scores: [
      { name: 'Ada', score: 180, count: 3 }, { name: 'Bea', score: 180, count: 2 },
      { name: 'Cleo', score: 180, count: 2 }, { name: 'Dan', score: 180, count: 1 },
      { name: 'Ada', score: 140, count: 1 },
    ],
    checkoutScores: [
      { name: 'Ada', score: 121, count: 3 }, { name: 'Bea', score: 121, count: 2 },
      { name: 'Cleo', score: 121, count: 2 }, { name: 'Dan', score: 121, count: 1 },
    ],
  };
  const html = vm.runInContext("renderSlide({kind:'highscores'}, input)", context);
  const sections = Array.from(html.matchAll(/<section class="card highscore-card"><h2>(.*?)<\/h2>([\s\S]*?)<\/section>/g));
  const rows = (title) => Array.from(sections.find((section) => section[1] === title)[2]
    .matchAll(/<li><span class="highscore-rank">(\d*\.?)<\/span><span class="highscore-name">(.*?)<\/span><span class="highscore-count">(.*?)<\/span><strong class="highscore-value">(.*?)<\/strong><\/li>/g),
  (match) => match.slice(1));
  assert.deepEqual(rows('Average').slice(0, 3), [['1.', 'Ada', '', '75.00'], ['', 'Bea', '', '75.00'], ['3.', 'Cleo', '', '70.00']]);
  assert.deepEqual(rows('Bouncer'), [['1.', 'Ada', '', '3'], ['2.', 'Bea', '', '2'], ['', 'Cleo', '', '2'], ['4.', 'Dan', '', '1']]);
  assert.deepEqual(rows('Checkout').slice(0, 3), [['1.', 'Ada', '', '37.50 %'], ['2.', 'Bea', '', '30.00 %'], ['', 'Cleo', '', '30.00 %']]);
  assert.deepEqual(rows('Score'), [
    ['1.', 'Ada', '3*', '180'], ['2.', 'Bea', '2*', '180'], ['', 'Cleo', '2*', '180'],
    ['4.', 'Dan', '', '180'], ['5.', 'Ada', '', '140'],
  ]);
  assert.deepEqual(rows('Checkout-Score'), [
    ['1.', 'Ada', '3*', '121'], ['2.', 'Bea', '2*', '121'],
    ['', 'Cleo', '2*', '121'], ['4.', 'Dan', '', '121'],
  ]);
});

test('highscore lists retain only complete rows and recalculate on resize', () => {
  let bottom = 65;
  const list = {
    items: [],
    getBoundingClientRect: () => ({ bottom }),
    replaceChildren() { this.items = []; },
    append(item) { this.items.push(item); },
  };
  const rows = Array.from({ length: 4 }, () => ({
    cloneNode() {
      return {
        getBoundingClientRect() { return { bottom: 10 + (list.items.indexOf(this) + 1) * 20 }; },
        remove() { list.items.splice(list.items.indexOf(this), 1); },
      };
    },
  }));
  const card = { querySelector: (selector) => selector === '.highscore-list' ? list : { content: { children: rows } } };
  const grid = { querySelectorAll: () => [card] };
  const page = { innerHTML: '', querySelector: (selector) => selector === '.highscore-grid' ? grid : null };
  const handlers = {};
  const context = dashboard(page, handlers);
  vm.runInContext('fitHighscores()', context);
  assert.equal(list.items.length, 2);
  bottom = 90;
  handlers.resize();
  assert.equal(list.items.length, 4);
  bottom = 29;
  handlers.resize();
  assert.equal(list.items.length, 0);
});

test('next matches use one slide and exclude running and completed matches', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.matches = Array.from({ length: 10 }, (_, index) => ({
    status: index === 1 ? 'in_progress' : index === 3 ? 'completed' : 'scheduled',
    matchNumber: index + 1, boardNumber: 1, phaseName: 'Gruppe', participants: [],
  }));
  assert.equal(vm.runInContext("slidePages(input).filter(slide => slide.kind === 'next').length", context), 1);
  const html = vm.runInContext("renderSlide({kind: 'next'}, input)", context);
  assert.deepEqual(Array.from(html.matchAll(/<span>#(\d+)/g), (match) => Number(match[1])), [1, 3, 5, 6, 7, 8, 9, 10]);
  assert.doesNotMatch(html, /Läuft/);

  context.input.matches.matches = context.input.matches.matches.filter((match) => match.status !== 'scheduled');
  assert.equal(vm.runInContext("slidePages(input).filter(slide => slide.kind === 'next').length", context), 1);
  assert.match(vm.runInContext("renderSlide({kind: 'next'}, input)", context), /Keine Partien vorhanden/);
  context.input.tournament.broadcast_options.broadcastNextMatches = false;
  assert.equal(vm.runInContext("slidePages(input).filter(slide => slide.kind === 'next').length", context), 0);
});

test('next matches include resolved future pairings without assigning a board prematurely', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.matches = [
    { matchNumber: 2, status: 'in_progress', phaseName: 'Endrunde', boardNumber: 2, participants: [] },
    { matchNumber: 4, status: 'scheduled', phaseName: 'Endrunde', boardNumber: 1,
      participants: [{ tournamentEntryId: 'a' }, { tournamentEntryId: 'b' }] },
  ];
  context.input.matches.plannedMatches = [
    { matchNumber: 5, phaseName: 'Lucky Losers', participants: [
      { slot: 1, tournamentEntryId: 'c' }, { slot: 2, tournamentEntryId: 'd' },
    ] },
    { matchNumber: 3, phaseName: 'Endrunde', participants: [
      { slot: 1, tournamentEntryId: 'e' }, { slot: 2, tournamentEntryId: 'f' },
    ] },
    { matchNumber: 6, phaseName: 'Endrunde', participants: [{ slot: 1, tournamentEntryId: 'a' }] },
    { matchNumber: 2, phaseName: 'Endrunde', participants: [
      { slot: 1, tournamentEntryId: 'a' }, { slot: 2, tournamentEntryId: 'b' },
    ] },
  ];
  const html = vm.runInContext("renderSlide({kind: 'next'}, input)", context);
  assert.deepEqual(Array.from(html.matchAll(/<span>#(\d+)/g), (match) => Number(match[1])), [3, 4, 5]);
  assert.match(html, /#3<small>Endrunde<\/small>[\s\S]*<strong>e<\/strong>[\s\S]*<strong>f<\/strong>[\s\S]*Board –/);
  assert.match(html, /#4<small>Endrunde<\/small>[\s\S]*Board 1/);
  assert.match(html, /#5<small>Lucky Losers<\/small>[\s\S]*<strong>c<\/strong>[\s\S]*<strong>d<\/strong>[\s\S]*Board –/);
});

test('next matches disappear only after the final starts and no future matches remain', async () => {
  const context = dashboard();
  await new Promise(setImmediate);
  context.input = fixture();
  context.input.settings = { broadcasting: { slideDurationSeconds: 10 } };
  const final = { matchNumber: 10, phaseType: 'knockout', phaseName: 'Endrunde · Finale',
    label: 'Finale', status: 'scheduled', participants: [] };
  context.input.matches.matches = [final];
  const hasNext = () => vm.runInContext("slidePages(input).some(slide => slide.kind === 'next')", context);
  assert.equal(hasNext(), true);
  final.status = 'in_progress';
  assert.equal(hasNext(), false);
  final.status = 'completed';
  assert.equal(hasNext(), false);
  final.status = 'in_progress';
  final.phaseType = 'lucky_losers';
  assert.equal(hasNext(), true);
  final.phaseType = 'knockout';
  context.input.matches.phases.push({ name: final.phaseName, settings: { qualificationTieBreak: {} } });
  assert.equal(hasNext(), true);
  context.input.matches.phases.pop();
  context.input.matches.matches.push({ matchNumber: 11, status: 'scheduled' });
  assert.equal(hasNext(), true);
  context.input.matches.matches.pop();
  context.input.matches.plannedMatches = [{ matchNumber: 11, participants: [] }];
  assert.equal(hasNext(), true);
  context.input.matches.plannedMatches = [];
  context.input.matches.phases[0].settings.progressionPlan = { matches: [{ number: 10 }, { number: 11 }] };
  assert.equal(hasNext(), true);
  context.input.matches.phases[0].settings.progressionPlan.matches.pop();
  assert.equal(hasNext(), false);

  context.fetch = async (url) => ({
    ok: true,
    json: async () => ({
      data: url === '/api/broadcast/tournament' ? context.input.tournament
        : url === '/api/settings' ? context.input.settings
          : url.endsWith('/entries') ? context.input.entries : context.input.matches,
    }),
  });
  vm.runInContext(`
    data = input; phaseKey = 't:running:undefined';
    sequence = [{ kind: 'current' }, { kind: 'next' }, { kind: 'final' }];
    position = 1; nextSlideAt = 0;
  `, context);
  await vm.runInContext('refresh()', context);
  assert.equal(vm.runInContext("sequence.map(slide => slide.kind).join(',')", context), 'current,final');
  assert.equal(vm.runInContext('sequence[position].kind', context), 'final');
  assert.ok(vm.runInContext('nextSlideAt', context) > Date.now());
});

test('final and lucky loser brackets highlight only running matches', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.draw.brackets = {
    endRound: ['a', 'b', 'c', 'd'],
    luckyLosers: ['a', 'b', 'c', 'd'],
  };
  for (const [kind, phaseType] of [['final', 'knockout'], ['lucky', 'lucky_losers']]) {
    context.kind = kind;
    context.input.matches.matches = [
      { phaseType, status: 'in_progress', participants: [
        { tournamentEntryId: 'a', legsWon: 1 }, { tournamentEntryId: 'b', legsWon: 0 },
      ] },
      { phaseType, status: 'scheduled', participants: [{ tournamentEntryId: 'c' }, { tournamentEntryId: 'd' }] },
    ];
    let html = vm.runInContext('renderSlide({kind}, input)', context);
    assert.match(html, /class="bracket-match is-running"><div><span>a<\/span><b>1<\/b>/);
    assert.match(html, /class="bracket-match"><div><span>c<\/span>/);
    context.input.matches.matches[0].status = 'completed';
    context.input.matches.matches[0].winnerEntryId = 'a';
    html = vm.runInContext('renderSlide({kind}, input)', context);
    assert.doesNotMatch(html, /bracket-match is-running/);
  }
});

test('final and lucky loser brackets use resolved qualification seeds and match results', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.draw.brackets = {
    endRound: [
      { type: 'group', groupIndex: 0, place: 1 }, { type: 'group', groupIndex: 1, place: 1 },
      { type: 'additional', index: 1 }, null,
    ],
    luckyLosers: [{ type: 'lucky', index: 1 }, { type: 'lucky', index: 2 }],
  };
  context.input.matches.phases = [
    { phase_type: 'group', status: 'completed', settings: { resolvedSeeds: {
      'group:0:1': 'a', 'group:1:1': 'c', 'additional:1': 'b', 'lucky:1': 'e', 'lucky:2': 'f',
    } } },
    { phase_type: 'knockout', name: 'Qualifikation', status: 'completed', settings: { qualificationTieBreak: {} } },
  ];
  context.input.matches.matches = [
    { phaseType: 'knockout', phaseName: 'Qualifikation', status: 'completed', winnerEntryId: 'c',
      participants: [{ tournamentEntryId: 'a', legsWon: 0 }, { tournamentEntryId: 'c', legsWon: 9 }] },
    { phaseType: 'knockout', phaseName: 'Endrunde', status: 'completed', winnerEntryId: 'a',
      participants: [{ tournamentEntryId: 'a', legsWon: 2 }, { tournamentEntryId: 'c', legsWon: 1 }] },
    { phaseType: 'knockout', phaseName: 'Endrunde', status: 'in_progress',
      participants: [{ tournamentEntryId: 'a', legsWon: 1 }, { tournamentEntryId: 'b', legsWon: 0 }] },
    { phaseType: 'lucky_losers', phaseName: 'Lucky Losers', status: 'scheduled',
      participants: [{ tournamentEntryId: 'e' }, { tournamentEntryId: 'f' }] },
  ];
  const matches = context.input.matches.matches;
  context.input.matches.matches = [];
  assert.match(vm.runInContext("renderSlide({kind:'final'}, input)", context),
    /<span>a<\/span><b><\/b>[\s\S]*<span>c<\/span><b><\/b>/);
  assert.match(vm.runInContext("renderSlide({kind:'lucky'}, input)", context),
    /<span>e<\/span><b><\/b>[\s\S]*<span>f<\/span><b><\/b>/);
  context.input.matches.matches = matches;
  const final = vm.runInContext("renderSlide({kind:'final'}, input)", context);
  assert.match(final, /<span>a<\/span><b>2<\/b>[\s\S]*<span>c<\/span><b>1<\/b>/);
  assert.match(final, /<span>b<\/span><b><\/b>[\s\S]*<span>Freilos<\/span>/);
  assert.match(final, /<span>a<\/span><b>1<\/b>[\s\S]*<span>b<\/span><b>0<\/b>/);
  assert.doesNotMatch(final, /Gruppe|Zusatz-Qualifikant|<b>9<\/b>/);
  const lucky = vm.runInContext("renderSlide({kind:'lucky'}, input)", context);
  assert.match(lucky, /<span>e<\/span><b><\/b>[\s\S]*<span>f<\/span><b><\/b>/);
  assert.doesNotMatch(lucky, /Lucky 1|Lucky 2/);

  context.input.matches.matches[3].status = 'completed';
  context.input.matches.matches[3].winnerEntryId = 'e';
  context.input.matches.matches[3].participants[0].legsWon = 2;
  context.input.matches.matches[3].participants[1].legsWon = 0;
  assert.match(vm.runInContext("renderSlide({kind:'lucky'}, input)", context),
    /<span>e<\/span><b>2<\/b>[\s\S]*<span>f<\/span><b>0<\/b>/);
});

test('brackets leave qualification seeds unresolved until the backend confirms them', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.tournament.draw.brackets.endRound = [
    { type: 'group', groupIndex: 0, place: 1 }, { type: 'additional', index: 1 },
  ];
  const group = context.input.matches.phases[0];
  group.status = 'in_progress';
  group.settings.resolvedSeeds = { 'group:0:1': 'a' };
  let html = vm.runInContext("renderSlide({kind:'final'}, input)", context);
  assert.match(html, /1\. Gruppe A/);
  group.status = 'completed';
  context.input.matches.phases.push({
    name: 'Qualifikation', status: 'in_progress', settings: { qualificationTieBreak: {} },
  });
  html = vm.runInContext("renderSlide({kind:'final'}, input)", context);
  assert.match(html, /1\. Gruppe A/);
  context.input.matches.phases[1].status = 'completed';
  html = vm.runInContext("renderSlide({kind:'final'}, input)", context);
  assert.match(html, /<span>a<\/span>/);
  assert.match(html, /Zusatz-Qualifikant 1/);
});

test('final and lucky loser brackets leave undecided winners blank until their match is completed', () => {
  const context = dashboard();
  context.input = fixture();
  const group = context.input.matches.phases[0];
  group.status = 'completed';
  group.settings.resolvedSeeds = {
    'group:0:1': 'a', 'group:1:1': 'b', 'group:2:1': 'c', 'additional:1': 'd',
    'lucky:1': 'a', 'lucky:2': 'b', 'lucky:3': 'c', 'lucky:4': 'd',
  };
  context.input.tournament.draw.brackets = {
    endRound: [
      { type: 'group', groupIndex: 0, place: 1 }, { type: 'group', groupIndex: 1, place: 1 },
      { type: 'group', groupIndex: 2, place: 1 }, { type: 'additional', index: 1 },
    ],
    luckyLosers: Array.from({ length: 4 }, (_, index) => ({ type: 'lucky', index: index + 1 })),
  };
  for (const [kind, phaseType] of [['final', 'knockout'], ['lucky', 'lucky_losers']]) {
    context.kind = kind;
    context.input.matches.matches = [
      { phaseType, status: 'scheduled', participants: [{ tournamentEntryId: 'a' }, { tournamentEntryId: 'b' }] },
      { phaseType, status: 'in_progress', participants: [
        { tournamentEntryId: 'c', legsWon: 1 }, { tournamentEntryId: 'd', legsWon: 0 },
      ] },
    ];
    let html = vm.runInContext('renderSlide({kind}, input)', context);
    assert.doesNotMatch(html, /Gewinner offen/);
    assert.equal((html.match(/<span><\/span><b><\/b>/g) || []).length, 2);
    context.input.matches.matches[0].status = 'completed';
    context.input.matches.matches[0].winnerEntryId = 'a';
    context.input.matches.matches[0].participants[0].legsWon = 2;
    context.input.matches.matches[0].participants[1].legsWon = 0;
    html = vm.runInContext('renderSlide({kind}, input)', context);
    assert.equal((html.match(/<span><\/span><b><\/b>/g) || []).length, 1);
    assert.match(html, /<span>a<\/span><b><\/b>[\s\S]*<span><\/span><b><\/b>/);
  }
});

test('next matches show only complete rows and recalculate on resize', () => {
  let bottom = 239;
  const list = {
    items: [],
    parentElement: { getBoundingClientRect: () => ({ bottom }) },
    replaceChildren() { this.items = []; },
    append(item) { this.items.push(item); },
  };
  const rows = [50, 70, 80, 40].map((height) => ({
    cloneNode() {
      return {
        height,
        getBoundingClientRect() {
          const index = list.items.indexOf(this);
          return { bottom: 20 + list.items.slice(0, index + 1).reduce((sum, item) => sum + item.height, 0) + index * 10 };
        },
        remove() { list.items.splice(list.items.indexOf(this), 1); },
      };
    },
  }));
  const page = {
    innerHTML: '',
    querySelector(selector) {
      if (selector === '.match-list') return list;
      if (selector === '.next-match-rows') return { content: { children: rows } };
      return null;
    },
  };
  const handlers = {};
  const context = dashboard(page, handlers);
  vm.runInContext('fitNextMatches()', context);
  assert.deepEqual(list.items.map((item) => item.height), [50, 70]);

  bottom = 290;
  handlers.resize();
  assert.deepEqual(list.items.map((item) => item.height), [50, 70, 80, 40]);

  bottom = 240;
  handlers.resize();
  assert.deepEqual(list.items.map((item) => item.height), [50, 70, 80]);

  bottom = 69;
  handlers.resize();
  assert.equal(list.items.length, 0);
});

test('active games use live score, remaining points and combined team average', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.entries[0].members.push({ person_id: 'a2' });
  context.input.matches.matches = [{
    phaseType: 'group', status: 'in_progress', matchNumber: 1, boardNumber: 1,
    rules: { setsToWin: 1 }, participants: [
      { tournamentEntryId: 'a', legsWon: 1, setsWon: 0 },
      { tournamentEntryId: 'b', legsWon: 0, setsWon: 2 },
    ],
    snapshot: { remainingScores: { a: 42 }, playerStats: { a: { points: 90, darts: 3 }, a2: { points: 30, darts: 3 } } }
  }];
  const html = vm.runInContext("renderSlide({kind: 'current'}, input)", context);
  assert.match(html, /class="game-heading">Board 1 · Spiel 1/);
  assert.match(html, /class="player-name">a<\/strong>[\s\S]*?class="player-score">1<\/b>[\s\S]*?class="player-remaining">42<\/b>[\s\S]*?class="player-average">Ø 60\.00<\/span>[\s\S]*?class="player-score-label">Legs<\/span>[\s\S]*?class="player-remaining-label">Rest<\/span>/);
  assert.match(html, /class="player-name">b<\/strong>[\s\S]*?class="player-remaining">–<\/b>[\s\S]*?class="player-average">Ø –<\/span>/);
  assert.doesNotMatch(html, /class="player-legs(?:-label)?"/);

  context.input.matches.matches[0].rules.setsToWin = 2;
  const setsHtml = vm.runInContext("renderSlide({kind: 'current'}, input)", context);
  assert.match(setsHtml, /class="player has-sets">[\s\S]*?class="player-name">a<\/strong>[\s\S]*?class="player-score">0<\/b>[\s\S]*?class="player-legs">1<\/b>[\s\S]*?class="player-remaining">42<\/b>[\s\S]*?class="player-score-label">Sets<\/span>[\s\S]*?class="player-legs-label">Legs<\/span>/);
  assert.match(setsHtml, /class="player-name">b<\/strong>[\s\S]*?class="player-score">2<\/b>[\s\S]*?class="player-legs">0<\/b>/);
});

test('active games remain paginated without dropping games', () => {
  const context = dashboard();
  context.input = fixture();
  context.input.matches.matches = Array.from({ length: 11 }, (_, index) => ({
    status: 'in_progress', matchNumber: index + 1, boardNumber: index + 1, participants: [],
  }));
  assert.equal(vm.runInContext("slidePages(input).filter(slide => slide.kind === 'current').length", context), 2);
  const first = vm.runInContext("renderSlide({kind: 'current', index: 0}, input)", context);
  const second = vm.runInContext("renderSlide({kind: 'current', index: 1}, input)", context);
  assert.equal((first.match(/class="card game"/g) || []).length, 10);
  assert.match(second, /Board 11 · Spiel 11/);
  assert.equal((second.match(/class="card game"/g) || []).length, 1);
});

test('active game cards fit the available height and are recalculated on resize', () => {
  let height = 300;
  let bottom = 250;
  const grid = {
    style: { fontSize: '' },
    getBoundingClientRect() {
      const size = this.style.fontSize ? parseFloat(this.style.fontSize) / 100 : 1;
      return { top: 50, height: height * size };
    },
    parentElement: { getBoundingClientRect: () => ({ bottom }) },
  };
  const page = { innerHTML: '', querySelector: (selector) => selector === '.current-games' ? grid : null };
  const handlers = {};
  const context = dashboard(page, handlers);
  context.input = fixture();
  vm.runInContext("data = input; sequence = [{ kind: 'current' }]; render();", context);
  assert.ok(Math.abs(parseFloat(grid.style.fontSize) - 200 / 300 * 100) < 0.01);
  assert.ok(grid.getBoundingClientRect().height <= 200);

  bottom = 400;
  handlers.resize();
  assert.equal(grid.style.fontSize, '');

  height = 500;
  handlers.resize();
  assert.ok(Math.abs(parseFloat(grid.style.fontSize) - 350 / 500 * 100) < 0.01);
  assert.ok(grid.getBoundingClientRect().height <= 350);
});

test('group cards fit the available height and are recalculated on resize', () => {
  let bottom = 250;
  let maxWidth = 100;
  const grid = {
    style: { fontSize: '' },
    getBoundingClientRect() {
      return { top: 50, height: 300 * (this.style.fontSize ? parseFloat(this.style.fontSize) / 100 : 1) };
    },
    querySelectorAll() {
      return [{
        clientWidth: maxWidth,
        get scrollWidth() {
          return 120 * (grid.style.fontSize ? parseFloat(grid.style.fontSize) / 100 : 1);
        },
      }];
    },
    parentElement: { getBoundingClientRect: () => ({ bottom: bottom + 50 }) },
  };
  const legend = { getBoundingClientRect: () => ({ top: bottom }) };
  const page = {
    innerHTML: '',
    querySelector(selector) {
      if (selector === '.group-tables') return grid;
      if (selector === '.group-legend') return legend;
      return null;
    },
  };
  const handlers = {};
  const context = dashboard(page, handlers);
  context.input = fixture();
  vm.runInContext("data = input; sequence = [{ kind: 'groups', batchIndex: 0, rowPage: 0 }]; render();", context);
  assert.ok(Math.abs(parseFloat(grid.style.fontSize) - 200 / 300 * 100) < 0.01);
  assert.ok(grid.getBoundingClientRect().height <= 200);
  bottom = 180;
  handlers.load();
  assert.ok(grid.getBoundingClientRect().height <= 130);
  bottom = 400;
  handlers.resize();
  assert.ok(Math.abs(parseFloat(grid.style.fontSize) - 100 / 120 * 100) < 0.01);
  maxWidth = 150;
  handlers.resize();
  assert.equal(grid.style.fontSize, '');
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

  context.input.entries.push({ id: 'g', person_first_name: 'g', members: [{ person_id: 'g' }] });
  context.input.tournament.draw.groups = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => [id]);
  assert.equal(vm.runInContext("slidePages(input).filter(slide => slide.kind === 'groups').length", context), 2);
  const firstBatch = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 0, rowPage: 0}, input)", context);
  const secondBatch = vm.runInContext("renderSlide({kind: 'groups', batchIndex: 1, rowPage: 0}, input)", context);
  assert.equal((firstBatch.match(/<article class="card">/g) || []).length, 5);
  assert.match(secondBatch, /Gruppe F/);
  assert.match(secondBatch, /Gruppe G/);
  assert.equal((secondBatch.match(/<article class="card">/g) || []).length, 2);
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

test('winner icons are served locally with a filled trophy', async () => {
  const app = require('../src/index');
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/display/icons`;
    for (const name of ['trophy-filled', 'arrow-up', 'crosshair']) {
      const response = await fetch(`${base}/${name}.svg`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /image\/svg\+xml/);
      const svg = await response.text();
      assert.match(svg, /<svg/);
      if (name === 'trophy-filled') assert.match(svg, /fill="currentColor"/);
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

test('slide timer line resumes after a redraw and restarts with the next slide', async () => {
  const runs = [];
  const line = () => ({
    dataset: {},
    getAnimations: () => [],
    animate() {
      const run = { currentTime: 0 };
      runs.push(run);
      return run;
    },
  });
  let current = line();
  const page = { innerHTML: '', querySelector: (selector) => selector === '.slide-timer' ? current : null };
  const context = dashboard(page);
  await new Promise(setImmediate);
  vm.runInContext(`
    data = { settings: { broadcasting: { slideDurationSeconds: 10 } } };
    nextSlideAt = Date.now() + 6000;
    syncSlideTimer();
    syncSlideTimer();
  `, context);
  assert.equal(runs.length, 1);
  current = line();
  vm.runInContext('syncSlideTimer()', context);
  assert.ok(runs[1].currentTime >= 4000 && runs[1].currentTime < 5000);
  vm.runInContext('nextSlideAt = Date.now() + 10000; syncSlideTimer()', context);
  assert.ok(runs[2].currentTime < 1000);
});
