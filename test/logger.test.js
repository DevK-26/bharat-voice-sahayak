import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, maskPhonesInText, memoryLogger, scrubFields } from '../src/logger.js';
import { startApp } from '../test-helpers/app.js';

test('every event is exactly one parseable JSON line with ts, level and event', () => {
  const out = [];
  const log = createLogger({ write: (l) => out.push(l), now: () => new Date('2026-12-25T10:00:00Z') });
  log.info('request', { route: 'voice', latencyMs: 4.2, sample: true });
  log.warn('w', { msg: 'multi\nline "quoted"' });
  assert.equal(out.length, 2);
  for (const line of out) assert.ok(!line.includes('\n'), 'no raw newline inside a line');
  assert.deepEqual(JSON.parse(out[0]), { ts: '2026-12-25T10:00:00.000Z', level: 'info', event: 'request', route: 'voice', latencyMs: 4.2, sample: true });
  assert.equal(JSON.parse(out[1]).msg, 'multi\nline "quoted"');
});

test('phone numbers are masked to the last 4 digits wherever they appear', () => {
  assert.equal(maskPhonesInText('call from +919876543210 now'), 'call from +XXXXXXXX3210 now');
  assert.equal(maskPhonesInText('9876543210'), 'XXXXXX3210');
  assert.equal(maskPhonesInText('order 12345'), 'order 12345', 'short numbers are not phone numbers');
  const f = scrubFields({ from: '+919876543210', caller: '919876543210', note: 'user +14158675310 called', nested: { to: '+919876543210' }, list: ['+919876543210'] });
  const text = JSON.stringify(f);
  assert.ok(!/9876543210|4158675310/.test(text), text);
  assert.equal(f.from, '+XXXXXXXX3210');
  assert.equal(f.nested.to, '+XXXXXXXX3210');
});

test('secret-looking fields are redacted whatever the value', () => {
  const f = scrubFields({
    authToken: 'tok-123', TWILIO_AUTH_TOKEN: 'tok-123', password: 'pw', Authorization: 'Basic abc', apiKey: 'k', api_key: 'k',
    signature: 'sig', accountSid: 'ACxxx', DATABASE_URL: 'postgres://u:p@h/db', ok: 'visible',
  });
  for (const [k, v] of Object.entries(f)) if (k !== 'ok') assert.equal(v, '[redacted]', k);
  assert.equal(f.ok, 'visible');
});

test('logger cannot be tricked into overriding level/event, never throws, truncates huge strings', () => {
  const out = [];
  const log = createLogger({ write: (l) => out.push(JSON.parse(l)) });
  log.info('real', { level: 'debug', event: 'fake' });
  assert.equal(out[0].level, 'info');
  assert.equal(out[0].event, 'real');
  const circular = {};
  circular.self = circular;
  assert.doesNotThrow(() => log.info('circ', circular));
  log.info('big', { text: 'x'.repeat(10_000) });
  assert.ok(out.at(-1).text.length <= 200);
  const broken = createLogger({ write() { throw new Error('stdout closed'); } });
  assert.doesNotThrow(() => broken.info('x'));
});

test('compat: log(message) emits a structured "log" event (used by the store and SMS sender)', () => {
  const { logger, lines } = memoryLogger();
  logger.log('store: corrupt file moved aside; starting empty');
  assert.equal(lines[0].event, 'log');
  assert.equal(lines[0].msg, 'store: corrupt file moved aside; starting empty');
});

test('server: one request line per request with route, status, latencyMs; voice turns add intent/outcome/sample/lang and a MASKED caller', async () => {
  const app = await startApp();
  try {
    const g = await app.turn('/voice', { From: '+919876543210', CallSid: 'CAsecretsid123' });
    await app.turn(g.next, { From: '+919876543210', SpeechResult: 'Meerut mein gehun ka bhaav' });
    await app.turn(g.next, { From: '+919876543210', SpeechResult: 'subah callback' });
    await fetch(`${app.base}/health`);
    const reqs = app.logs.filter((l) => l.event === 'request');
    assert.equal(reqs.length, 4);
    for (const r of reqs) {
      assert.equal(typeof r.ts, 'string');
      assert.equal(typeof r.latencyMs, 'number');
      assert.ok(r.latencyMs >= 0);
      assert.equal(typeof r.status, 'number');
      assert.ok(r.route && r.method);
    }
    assert.deepEqual([reqs[0].route, reqs[0].intent, reqs[0].outcome, reqs[0].sample], ['voice', 'greeting', 'greeted', null]);
    assert.deepEqual([reqs[1].route, reqs[1].intent, reqs[1].outcome, reqs[1].sample, reqs[1].lang], ['voice_respond', 'mandi', 'answered', true, 'hinglish']);
    assert.deepEqual([reqs[2].intent, reqs[2].outcome, reqs[2].sample], ['booking', 'booked', null]);
    assert.equal(reqs[1].caller, '+XXXXXXXX3210');
    assert.equal(reqs[3].route, 'health');
  } finally {
    await app.stop();
  }
});

test('server logs never contain a full phone number, a call SID, the speech text or any secret', async () => {
  const env = { TWILIO_AUTH_TOKEN: 'tok-secret-123', TWILIO_ACCOUNT_SID: 'ACsecretsid00000000000000000000000', TWILIO_FROM_NUMBER: '+15005550006', DASHBOARD_USER: 'u1', DASHBOARD_PASSWORD: 'pw-secret-9' };
  const app = await startApp({ env });
  try {
    const g = await app.turn('/voice', { From: '+919876543210', CallSid: 'CAsecretsid123', CallerName: 'Asha Verma' });
    await app.turn(g.next, { From: '+919876543210', SpeechResult: 'mera number 9876543210 hai gehun Meerut' });
    await fetch(`${app.base}/api/stats`, { headers: { Authorization: `Basic ${Buffer.from('u1:pw-secret-9').toString('base64')}` } });
    await fetch(`${app.base}/api/stats`);
    await app.post('/voice/status', { CallStatus: 'completed', From: '+919876543210' });
    const all = JSON.stringify(app.logs);
    assert.ok(app.logs.length >= 6);
    for (const secret of ['9876543210', 'tok-secret-123', 'ACsecretsid', '15005550006', 'pw-secret-9', 'CAsecretsid123', 'Asha Verma', 'mera number']) {
      assert.ok(!all.includes(secret), `leaked: ${secret}`);
    }
    assert.ok(all.includes('3210'), 'the masked last 4 digits are present');
  } finally {
    await app.stop();
  }
});

test('the default logger writes to stdout and nothing else in src/ uses console.log', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const dir = new URL('../src/', import.meta.url);
  const files = [];
  const walk = async (d) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      if (e.isDirectory()) await walk(new URL(`${e.name}/`, d));
      else if (e.name.endsWith('.js')) files.push(new URL(e.name, d));
    }
  };
  await walk(dir);
  for (const f of files) {
    const text = await readFile(f, 'utf8');
    const code = text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /console\.(log|error|warn|info)\(/, f.pathname);
  }
});
