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

test('client updates the active tournament and reports connection failures', async () => {
  const elements = Object.fromEntries(['connection', 'heading', 'message'].map((id) => [id, { textContent: '' }]));
  const responses = [
    { ok: true, data: null },
    { ok: true, data: { name: 'Turnier A', status: 'open' } },
    { ok: true, data: { name: 'Turnier A', status: 'running' } },
  ];
  let nextUpdate;
  const context = vm.createContext({
    document: { getElementById: (id) => elements[id] },
    window: { setTimeout: (callback) => { nextUpdate = callback; } },
    fetch: async () => {
      if (!responses.length) throw new Error('offline');
      return { ok: true, json: async () => responses.shift() };
    },
    console: { error() {} },
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  vm.runInContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.heading.textContent, 'Aktuell ist kein Turnier aktiv.');
  await nextUpdate();
  assert.equal(elements.heading.textContent, 'Turnier A');
  assert.match(elements.message.textContent, /Client-Registrierung/);
  await nextUpdate();
  assert.match(elements.message.textContent, /Spielmodus/);
  await nextUpdate();
  assert.equal(elements.connection.textContent, 'Keine Verbindung');
});
