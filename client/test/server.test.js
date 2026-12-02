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
    'connection', 'heading', 'message', 'retry', 'registration', 'registrationForm',
    'participantChoice', 'joinTeam', 'newPersonFields', 'firstName', 'lastName',
    'nickname', 'gender', 'registerParticipant', 'registrationStatus',
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, {
    textContent: '', hidden: false, value: '', options: [], handlers: {},
    addEventListener(event, callback) { this.handlers[event] = callback; },
    replaceChildren() { this.options = []; this.value = ''; },
    add(option) { this.options.push(option); },
  }]));
  elements.gender.value = 'm';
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
    assert.equal((await fetch(`${base}/client/app.js`)).status, 200);
    assert.equal((await fetch(`${base}/clients`)).status, 404);
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  }
});

test('client registers, reports lost assignments and permits an explicit retry', async () => {
  const elements = makeElements();
  const tournament = { id: 'first', name: 'Turnier A', status: 'open' };
  const responses = [
    [200, { ok: true, data: null }],
    [200, { ok: true, data: tournament }],
    [201, { ok: true, data: { tournament, boardNumber: 1 } }],
    [200, { ok: true, data: { persons: [] } }],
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
    window: { setTimeout: (callback) => { nextUpdate = callback; } },
    Date: { now: () => now },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url, options) => {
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
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Turnier A – Dartboard 1');
  assert.equal(elements.registration.hidden, false);
  now += 15000;
  await nextUpdate();
  assert.equal(elements.message.textContent, 'Zuordnung verloren');
  assert.equal(elements.retry.hidden, false);
  await nextUpdate();
  assert.equal(requests.filter((request) => request.url === '/api/client/session').length, 2);
  elements.retry.handlers.click();
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Turnier A – Dartboard 2');
  assert.equal(JSON.parse(requests.at(-1).options.body).retry, true);
  await nextUpdate();
  assert.equal(elements.connection.textContent, 'Keine Verbindung');
});

test('participant registration retains failed input and discards it on tournament start', async () => {
  const elements = makeElements();
  const tournament = { id: 'first', name: 'Turnier A', status: 'open' };
  const person = { id: 'partner', first_name: 'Bea', last_name: 'Test', nickname: null };
  const options = { persons: [person] };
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
    window: { setTimeout: (callback) => { nextUpdate = callback; } },
    Date: { now: () => 0 },
    Option: function Option(text, value) { this.text = text; this.value = value; },
    fetch: async (url, options) => {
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
  assert.match(elements.message.textContent, /Spielmodus/);
});
