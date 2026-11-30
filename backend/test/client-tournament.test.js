import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { Pool } from 'pg';

const databaseUrl = process.env.TEST_DATABASE_URL;

test('active client tournament is persistent, unique, and protected during play', {
  skip: !databaseUrl && 'Set TEST_DATABASE_URL to run PostgreSQL integration tests.',
}, async () => {
  const admin = new Pool({ connectionString: databaseUrl });
  const schema = `client_tournament_${randomUUID().replaceAll('-', '')}`;
  let child;
  let listener;
  let output = '';
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(databaseUrl);
    url.searchParams.set('options', `-c search_path=${schema},public`);
    listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const port = listener.address().port;
    await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    listener = null;
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ['dist/index.js'], {
      env: { ...process.env, DATABASE_URL: url.toString(), PORT: String(port), NODE_ENV: 'test' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) break;
      try {
        if ((await fetch(`${base}/api/ready`)).ok) {
          ready = true;
          break;
        }
      } catch {
        // The server may not have started listening yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Backend did not start: ${output}`);
    const request = async (path, method, body) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, ...(await response.json()) };
    };
    assert.equal((await request('/api/client/tournament', 'GET')).data, null);
    const first = (await request('/api/tournaments', 'POST', { name: 'First' })).data;
    const second = (await request('/api/tournaments', 'POST', { name: 'Second' })).data;
    const activationPath = (id) => `/api/tournaments/${id}/client-activation`;
    const results = await Promise.all([
      request(activationPath(first.id), 'PUT'),
      request(activationPath(second.id), 'PUT'),
    ]);
    assert.ok(results.every((result) => result.status === 200 && result.data.activated));
    const active = await request('/api/client/tournament', 'GET');
    assert.ok([first.id, second.id].includes(active.data.id));
    assert.equal((await admin.query(`SELECT count(*)::int AS count FROM "${schema}".tournaments WHERE client_active`)).rows[0].count, 1);
    assert.equal((await request(activationPath(first.id), 'PUT')).data.activated, true);
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);

    await admin.query(`UPDATE "${schema}".tournaments SET status = 'running' WHERE id = $1`, [first.id]);
    const blocked = await request(activationPath(second.id), 'PUT');
    assert.deepEqual(blocked.data, { activated: false, reason: 'running_tournament' });
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);
    const start = await request(`/api/tournaments/${second.id}/start`, 'POST', {
      matches: [{
        number: 1,
        roundNumber: 1,
        groupIndex: 0,
        firstEntryId: randomUUID(),
        secondEntryId: randomUUID(),
      }],
      rules: {
        setsToWin: 1,
        legsToWin: 2,
        startingScore: 301,
        startRule: 'single_in',
        checkoutRule: 'single_out',
        bullOutRule: 'classic',
      },
      ruleKey: 'group',
      groupRanking: ['wins'],
    });
    assert.equal(start.status, 409);
    assert.equal(start.message, 'Another tournament is already running');
    assert.equal((await request('/api/client/tournament', 'GET')).data.id, first.id);
  } finally {
    if (listener) await new Promise((resolve) => listener.close(resolve));
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
