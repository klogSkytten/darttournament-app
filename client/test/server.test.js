const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { createServer } = require('node:net');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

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
  let retry;
  const elements = Object.fromEntries(['connection', 'heading', 'message', 'retry'].map((id) => [id, {
    textContent: '', hidden: false, addEventListener(_event, callback) { retry = callback; },
  }]));
  const tournament = { id: 'first', name: 'Turnier A', status: 'open' };
  const responses = [
    [200, { ok: true, data: null }],
    [200, { ok: true, data: tournament }],
    [201, { ok: true, data: { tournament, boardNumber: 1 } }],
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
  assert.match(elements.message.textContent, /Teilnehmerregistrierung/);
  now += 15000;
  await nextUpdate();
  assert.equal(elements.message.textContent, 'Zuordnung verloren');
  assert.equal(elements.retry.hidden, false);
  await nextUpdate();
  assert.equal(requests.filter((request) => request.url === '/api/client/session').length, 2);
  retry();
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Turnier A – Dartboard 2');
  assert.equal(JSON.parse(requests.at(-1).options.body).retry, true);
  await nextUpdate();
  assert.equal(elements.connection.textContent, 'Keine Verbindung');
});
