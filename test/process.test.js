import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

// Runs the REAL entry point (node src/server.js) as a child process: start-up log, request, graceful SIGTERM.
// Loopback only; PORT=0 picks a free port; the store is in memory.

const SECRETS = { TWILIO_AUTH_TOKEN: 'proc-token-abc123', DASHBOARD_PASSWORD: 'proc-pass-xyz789', DASHBOARD_USER: 'procuser' };

test('node src/server.js: JSON start-up line with real port and states, enforced protections, clean SIGTERM, no secret on stdout/stderr', async () => {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, PORT: '0', STORE_PATH: ':memory:', PUBLIC_BASE_URL: 'https://voice.example.test', ...SECRETS },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const exited = once(child, 'exit');
  try {
    const deadline = Date.now() + 8000;
    while (!/"event":"listening"/.test(out) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    const listening = JSON.parse(out.split('\n').find((l) => l.includes('"event":"listening"')));
    assert.ok(listening.port > 0, 'real bound port is logged');
    assert.equal(listening.webhookAuth, 'twilio_signature');
    assert.equal(listening.dashboardAuth, 'enabled');
    assert.equal(listening.rateLimit, true);
    assert.equal(listening.storage, 'memory');
    const base = `http://127.0.0.1:${listening.port}`;
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/api/stats`)).status, 401);
    assert.equal((await fetch(`${base}/voice`, { method: 'POST', body: 'From=%2B919876543210' })).status, 403);
  } finally {
    child.kill('SIGTERM');
  }
  const [code] = await exited;
  assert.equal(code, 0, 'SIGTERM exits cleanly');
  const lines = out.trim().split('\n');
  for (const line of lines) assert.doesNotThrow(() => JSON.parse(line), `stdout line is not JSON: ${line}`);
  assert.ok(lines.some((l) => l.includes('"event":"shutdown"')));
  for (const secret of Object.values(SECRETS)) assert.ok(!out.includes(secret) && !err.includes(secret), 'secret leaked');
  assert.ok(!out.includes('9876543210'));
  assert.equal(err, '', 'nothing on stderr');
});

test('node src/server.js with nothing configured: starts, warns loudly about each missing protection, serves a call', async () => {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, PORT: '0', STORE_PATH: ':memory:' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const exited = once(child, 'exit');
  try {
    const deadline = Date.now() + 8000;
    while (!/"event":"listening"/.test(out) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    const listening = JSON.parse(out.split('\n').find((l) => l.includes('"event":"listening"')));
    const res = await fetch(`http://127.0.0.1:${listening.port}/voice`, { method: 'POST', body: 'From=%2B919876543210' });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Namaste/);
  } finally {
    child.kill('SIGTERM');
  }
  await exited;
  const events = out.trim().split('\n').map((l) => JSON.parse(l));
  for (const name of ['signature_validation_disabled', 'dashboard_auth_disabled', 'sample_data_mode']) {
    const e = events.find((x) => x.event === name);
    assert.ok(e, name);
    assert.equal(e.level, 'warn');
  }
  assert.equal(events.find((x) => x.event === 'listening').webhookAuth, 'none');
});
