import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkTwiml } from '../test-helpers/twiml-check.js';
import { twilioSignature } from '../src/security.js';
import { BOOKING_DEMO_NOTICE, GREETING } from '../src/conversation.js';

// End-to-end smoke suite. Each test starts the REAL entry point (`node src/server.js`) as a child process on an
// ephemeral loopback port and talks to it only over HTTP, the way Twilio and a browser would. No mocks: the
// store is a real file in the OS temp dir, signatures are real HMACs, SMS is the genuine dry run (no Twilio
// credentials are set, so nothing can leave the machine). What this does NOT prove: any real Twilio call,
// real BharatData, a real browser, or Docker/Render (see README "What is and is not verified").

const PUBLIC = 'https://voice.example.test'; // what Twilio would be configured with; we only sign against it
const TOKEN = 'e2e-token-abc123';
const DASH = { user: 'e2euser', pass: 'e2e-pass-xyz789' };
const CALLER = '+919876543210';
const secrets = [TOKEN, DASH.pass];
const basic = (u = DASH.user, p = DASH.pass) => ({ Authorization: `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}` });

async function boot(storeFile, env = {}) {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url),
    env: {
      PATH: process.env.PATH,
      PORT: '0',
      STORE_PATH: storeFile,
      PUBLIC_BASE_URL: PUBLIC,
      TWILIO_AUTH_TOKEN: TOKEN, // enables signature validation; SMS stays a dry run (no SID / from-number)
      DASHBOARD_USER: DASH.user,
      DASHBOARD_PASSWORD: DASH.pass,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  const exited = once(child, 'exit');
  const deadline = Date.now() + 8000;
  while (!/"event":"listening"/.test(stdout) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
  const line = stdout.split('\n').find((l) => l.includes('"event":"listening"'));
  assert.ok(line, `server did not start: ${stderr}`);
  const base = `http://127.0.0.1:${JSON.parse(line).port}`;

  /** POST a webhook signed the way Twilio signs it (against PUBLIC, not the loopback address). */
  const post = async (pathAndQuery, params = {}, headers = {}) => {
    const signature = twilioSignature(TOKEN, `${PUBLIC}${pathAndQuery}`, new URLSearchParams(params));
    const res = await fetch(`${base}${pathAndQuery}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': signature, ...headers },
      body: new URLSearchParams(params).toString(),
    });
    return { res, xml: await res.text() };
  };
  /** One call turn: POST, require 200 + valid TwiML, and return the parsed TwiML with the next action path. */
  const turn = async (pathAndQuery, params) => {
    const { res, xml } = await post(pathAndQuery, params);
    assert.equal(res.status, 200, `${pathAndQuery} -> ${res.status}`);
    assert.match(res.headers.get('content-type'), /^text\/xml/);
    const twiml = checkTwiml(xml); // throws on invalid TwiML
    let next = null;
    if (twiml.gather) {
      const u = new URL(twiml.gather.action);
      assert.equal(u.origin, PUBLIC, 'action URLs are built from PUBLIC_BASE_URL');
      next = `${u.pathname}${u.search}`;
    }
    // says[0] is the prompt/answer; a Gather is followed by a second <Say> (the no-input fallback).
    return { twiml, text: twiml.says[0], next };
  };
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM');
    const [code] = await exited;
    return { code, stdout, stderr };
  };
  return { base, post, turn, stop, child };
}

/** The reply is built before side effects run, so poll the stats until the call log has caught up. */
async function waitForStats(base, ready) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const res = await fetch(`${base}/api/stats`, { headers: basic() });
    const stats = await res.json();
    if (ready(stats) || Date.now() > deadline) return stats;
    await new Promise((r) => setTimeout(r, 25));
  }
}

const tmp = () => mkdtempSync(path.join(tmpdir(), 'bvs-e2e-'));

test('e2e journey: greeting -> mandi -> AQI -> booking -> SMS dry run -> stats, CSV, dashboard, health, clean shutdown', async () => {
  const dir = tmp();
  const store = path.join(dir, 'store.json');
  const app = await boot(store);
  let result;
  try {
    // 1. health: a fresh server on SAMPLE data, file-backed, SMS not configured
    const health = await (await fetch(`${app.base}/health`)).json();
    assert.deepEqual(health, { ok: true, service: 'bharat-voice-sahayak', dataMode: 'sample', storage: 'file', sms: 'dry_run' });

    // 2. greeting: valid TwiML, the real greeting, a Gather that points back at /voice/respond
    const greeting = await app.turn('/voice', { From: CALLER, CallSid: 'CAe2e0001' });
    assert.equal(greeting.text, GREETING);
    assert.equal(greeting.twiml.gather.attrs.input, 'speech dtmf');
    assert.match(greeting.next, /^\/voice\/respond\?step=await_intent&retries=0$/);

    // 3. mandi answer: spoken value + date + source, and the SAMPLE label (spoken)
    const mandi = await app.turn(greeting.next, { From: CALLER, SpeechResult: 'Meerut mein gehun ka bhaav' });
    assert.match(mandi.text, /SAMPLE/);
    assert.match(mandi.text, /2450/);
    assert.match(mandi.text, /1 December 2026/, 'the data date is spoken');
    assert.match(mandi.text, /Source: SAMPLE data demo only/);

    // 4. AQI answer, same rules
    const aqi = await app.turn(mandi.next, { From: CALLER, SpeechResult: 'Delhi ka AQI' });
    assert.match(aqi.text, /SAMPLE/);
    assert.match(aqi.text, /245/);

    // 5. booking: menu key 3, then slot key 3 (evening). The confirmation must say it is only a demo.
    const askSlot = await app.turn(aqi.next, { From: CALLER, Digits: '3' });
    assert.match(askSlot.next, /step=await_slot/);
    const booked = await app.turn(askSlot.next, { From: CALLER, Digits: '3' });
    assert.ok(booked.text.includes(BOOKING_DEMO_NOTICE), 'booking confirmation carries the demo notice');

    // 6. goodbye ends with <Hangup/> and no further Gather
    const bye = await app.turn(booked.next, { From: CALLER, Digits: '0' });
    assert.equal(bye.twiml.hangup, true);
    assert.equal(bye.next, null);

    // 7. status callback: empty 200
    const status = await app.post('/voice/status', { CallStatus: 'completed', From: CALLER });
    assert.equal(status.res.status, 200);
    assert.equal(status.xml, '');

    // 8. stats (admin): SMS ran as a DRY RUN for all three answers; nothing is counted as sent
    const stats = await waitForStats(app.base, (s) => s.sms.not_configured >= 3);
    assert.deepEqual(stats.sms, { sent: 0, not_configured: 3, failed: 0 });
    assert.equal(stats.totals.calls, 1);
    assert.equal(stats.totals.bookings, 1);
    assert.equal(stats.totals.uniqueCallers, 1);
    assert.deepEqual(stats.dataSources, { sample: 2, live: 0 });
    assert.equal(stats.sampleShare, 1);
    assert.deepEqual(stats.bookingsBySlot, { evening: 1 });
    assert.equal(stats.storage.mode, 'file');
    const raw = JSON.stringify(stats);
    assert.ok(!raw.includes('9876543210'.slice(0, 6)), 'no full number in /api/stats');
    assert.ok(raw.includes('+XXXXXXXX3210'), 'numbers are masked');
    for (const c of stats.recentCalls.filter((x) => x.dataSource)) assert.equal(c.dataSource, 'sample');

    // 9. CSV (admin): masked, SAMPLE-flagged, and every row says nobody phones back
    const csvRes = await fetch(`${app.base}/api/bookings.csv`, { headers: basic() });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type'), /^text\/csv/);
    const rows = (await csvRes.text()).trim().split('\r\n');
    assert.equal(rows[0], 'id,time_utc,caller_masked,slot,status,data_mode,sample_flag,note');
    assert.equal(rows.length, 2);
    assert.match(rows[1], /\+XXXXXXXX3210,evening,requested,sample,SAMPLE,Demo service: nobody phones the caller back$/);

    // 10. dashboard (admin): HTML with a nonce CSP and the SAMPLE banner
    const dash = await fetch(`${app.base}/dashboard`, { headers: { ...basic(), Accept: 'text/html' } });
    assert.equal(dash.status, 200);
    assert.match(dash.headers.get('content-type'), /^text\/html/);
    assert.match(dash.headers.get('content-security-policy'), /script-src 'nonce-/);
    assert.equal(dash.headers.get('cache-control'), 'no-store');
    assert.match(await dash.text(), /SAMPLE/);

    // 11. the store file really exists, so a restart can find it
    assert.ok(existsSync(store));
  } finally {
    result = await app.stop();
    rmSync(dir, { recursive: true, force: true });
  }

  // 12. shutdown and log hygiene: clean exit, JSON-only stdout, nothing on stderr, no secret or full number anywhere
  assert.equal(result.code, 0, 'SIGTERM exits cleanly');
  assert.equal(result.stderr, '');
  const lines = result.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(lines.some((l) => l.event === 'shutdown'));
  assert.ok(lines.some((l) => l.event === 'sample_data_mode' && l.level === 'warn'), 'the SAMPLE-mode warning is logged');
  const requests = lines.filter((l) => l.event === 'request' && String(l.route).startsWith('voice'));
  assert.ok(requests.length >= 7, 'every webhook turn produced a request line');
  for (const secret of secrets) assert.ok(!result.stdout.includes(secret), 'a secret reached stdout');
  assert.ok(!result.stdout.includes(CALLER), 'a full phone number reached stdout');
});

test('e2e restart: a real process restart keeps the store, so the next call is greeted as a returning caller', async () => {
  const dir = tmp();
  const store = path.join(dir, 'store.json');
  try {
    const first = await boot(store);
    try {
      const g = await first.turn('/voice', { From: CALLER });
      await first.turn(g.next, { From: CALLER, SpeechResult: 'Meerut mein gehun ka bhaav' });
      await waitForStats(first.base, (s) => s.totals.turnsLogged >= 2);
    } finally {
      assert.equal((await first.stop()).code, 0);
    }
    const second = await boot(store);
    try {
      const again = await second.turn('/voice', { From: CALLER });
      assert.match(again.text, /Pichhli baar aapne Meerut mein gehun ka bhaav poochha tha/);
      assert.match(again.next, /step=await_shortcut/);
      const other = await second.turn('/voice', { From: '+918888888888' });
      assert.equal(other.text, GREETING, 'a different caller is unaffected');
    } finally {
      assert.equal((await second.stop()).code, 0);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('e2e roles: public routes need no login, admin routes need the dashboard login, webhooks need a Twilio signature', async () => {
  const dir = tmp();
  const app = await boot(path.join(dir, 'store.json'));
  try {
    const status = async (p, opts) => (await fetch(`${app.base}${p}`, opts)).status;
    // public: anyone may check health; HEAD works for uptime monitors
    assert.equal(await status('/health'), 200);
    assert.equal(await status('/health', { method: 'HEAD' }), 200);
    // admin: no credentials, wrong user, wrong password -> 401; right credentials -> 200
    for (const p of ['/dashboard', '/api/stats', '/api/bookings.csv']) {
      assert.equal(await status(p), 401, `${p} without login`);
      assert.equal(await status(p, { headers: basic('nobody', DASH.pass) }), 401, `${p} wrong user`);
      assert.equal(await status(p, { headers: basic(DASH.user, 'wrong') }), 401, `${p} wrong password`);
      assert.equal(await status(p, { headers: basic() }), 200, `${p} with login`);
    }
    const challenge = await fetch(`${app.base}/api/stats`);
    assert.match(challenge.headers.get('www-authenticate'), /^Basic realm=/);
    // the dashboard login does not open the webhooks, and an unsigned or forged webhook is refused
    assert.equal(await status('/voice', { method: 'POST', headers: basic(), body: `From=${encodeURIComponent(CALLER)}` }), 403);
    const forged = await fetch(`${app.base}/voice`, { method: 'POST', headers: { 'X-Twilio-Signature': 'AAAA', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'From=%2B919876543210' });
    assert.equal(forged.status, 403);
    assert.deepEqual(await forged.json(), { error: 'invalid_signature' });
    // a correctly signed webhook works with no dashboard login at all
    assert.equal((await app.post('/voice', { From: CALLER })).res.status, 200);
    // unknown routes: JSON 404 for API clients
    assert.deepEqual(await (await fetch(`${app.base}/nope`)).json(), { error: 'not_found' });
  } finally {
    await app.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ the TwiML checker itself

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';

test('twiml checker accepts the shapes this app emits and decodes entities', () => {
  const gather = `${HEAD}<Response><Gather input="speech dtmf" action="https://x.test/voice/respond?a=1&amp;b=2" method="POST"><Say language="hi-IN">Tom &amp; Jerry &lt;3</Say></Gather><Say>Nothing heard</Say><Redirect method="POST">https://x.test/r?a=1&amp;b=2</Redirect></Response>`;
  const g = checkTwiml(gather);
  assert.deepEqual(g.says, ['Tom & Jerry <3', 'Nothing heard']);
  assert.equal(g.gather.action, 'https://x.test/voice/respond?a=1&b=2');
  assert.equal(g.redirect, 'https://x.test/r?a=1&b=2');
  const bye = checkTwiml(`${HEAD}<Response><Say>Bye</Say><Hangup/></Response>`);
  assert.equal(bye.hangup, true);
  assert.equal(bye.gather, null);
});

test('twiml checker rejects broken documents (so a passing journey really means valid output)', () => {
  const bad = {
    'no declaration': '<Response><Say>x</Say></Response>',
    'unclosed tag': `${HEAD}<Response><Say>x</Say>`,
    'mismatched tag': `${HEAD}<Response><Say>x</Gather></Response>`,
    'unknown tag': `${HEAD}<Response><Dial>x</Dial></Response>`,
    'raw ampersand in text': `${HEAD}<Response><Say>Tom & Jerry</Say></Response>`,
    'raw < in text': `${HEAD}<Response><Say>1 < 2</Say></Response>`,
    'raw ampersand in attribute': `${HEAD}<Response><Gather action="/a?x=1&y=2"><Say>x</Say></Gather></Response>`,
    'unquoted attribute': `${HEAD}<Response><Gather action=/a><Say>x</Say></Gather></Response>`,
    'text outside Response': `${HEAD}hello<Response><Say>x</Say></Response>`,
    'two roots': `${HEAD}<Response><Say>x</Say></Response><Response><Say>y</Say></Response>`,
    'nothing to say': `${HEAD}<Response><Hangup/></Response>`,
    'Say outside Response': `${HEAD}<Say>x</Say>`,
  };
  for (const [name, xml] of Object.entries(bad)) assert.throws(() => checkTwiml(xml), Error, name);
});
