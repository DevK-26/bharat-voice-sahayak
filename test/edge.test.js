import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { startApp } from '../test-helpers/app.js';
import { createStore, MAX_CALLS } from '../src/store.js';
import { MAX_BODY_BYTES } from '../src/server.js';

// Edge and load behaviour. Loopback only; no network, no credentials.

const quiet = { log() {} };
const phone = (i) => `+9198${String(10000000 + i)}`;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bvs-edge-'));
const validTwiml = (xml) => /^<\?xml[^>]*\?><Response>[\s\S]*<\/Response>$/.test(xml);

// ---- concurrency ---------------------------------------------------------------------------

test('50 parallel webhook calls all succeed and the store is consistent (in memory)', async () => {
  const app = await startApp();
  try {
    const results = await Promise.all(
      Array.from({ length: 50 }, async (_, i) => {
        const g = await app.turn('/voice', { From: phone(i), CallSid: `CA${i}` });
        const a = await app.turn(g.next, { From: phone(i), SpeechResult: i % 2 ? 'Delhi AQI' : 'Meerut mein gehun ka bhaav' });
        return { g, a };
      }),
    );
    for (const { g, a } of results) {
      assert.match(g.xml, /Namaste/);
      assert.ok(validTwiml(g.xml) && validTwiml(a.xml));
      assert.match(a.xml, /SAMPLE/);
    }
    await app.server.idle();
    const s = await app.stats();
    assert.equal(s.totals.calls, 50);
    assert.equal(s.totals.uniqueCallers, 50);
    assert.equal(s.totals.turnsLogged, 100);
    assert.deepEqual(s.intents, { greeting: 50, mandi: 25, aqi: 25 });
    assert.deepEqual(s.dataSources, { sample: 50, live: 0 });
    const webhookLines = app.logs.filter((l) => l.event === 'request' && l.route.startsWith('voice'));
    assert.equal(webhookLines.length, 100);
    assert.equal(webhookLines.filter((l) => l.status !== 200).length, 0, 'default rate limits do not throttle 50 parallel callers');
  } finally {
    await app.stop();
  }
});

test('50 parallel calls against a FILE store: every record reaches the disk and survives a restart', async () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  const store = createStore({ path: file, logger: quiet });
  const app = await startApp({ store });
  try {
    await Promise.all(
      Array.from({ length: 50 }, async (_, i) => {
        const g = await app.turn('/voice', { From: phone(i) });
        await app.turn(g.next, { From: phone(i), SpeechResult: 'subah callback' });
      }),
    );
    await app.server.idle();
  } finally {
    await app.stop();
  }
  const reopened = createStore({ path: file, logger: quiet });
  const s = reopened.stats();
  assert.equal(s.storage.mode, 'file');
  assert.equal(s.totals.uniqueCallers, 50);
  assert.equal(s.totals.bookings, 50);
  assert.equal(s.totals.calls, 50);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).bookings.length, 50);
  assert.deepEqual(fs.readdirSync(dir), ['store.json'], 'no temp files left behind');
});

test('the same caller hitting the webhook in parallel counts every call exactly once', async () => {
  const app = await startApp();
  try {
    await Promise.all(Array.from({ length: 40 }, () => app.post('/voice', { From: phone(1) }).then((r) => r.text())));
    await app.server.idle();
    assert.equal(app.db.getCaller(phone(1)).callCount, 40);
  } finally {
    await app.stop();
  }
});

test('store: 300 interleaved async writers on one file store lose nothing and leave valid JSON', async () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  const store = createStore({ path: file, logger: quiet });
  const task = async (i) => {
    await new Promise((r) => setImmediate(r));
    store.touchCaller(phone(i));
    await new Promise((r) => setImmediate(r));
    store.addBooking({ from: phone(i), slot: ['morning', 'afternoon', 'evening'][i % 3], dataMode: 'sample' });
    await Promise.resolve();
    store.logCall({ from: phone(i), intent: 'mandi', outcome: 'answered', dataSource: 'sample' });
  };
  await Promise.all(Array.from({ length: 300 }, (_, i) => task(i)));
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(Object.keys(onDisk.callers).length, 300);
  assert.equal(onDisk.bookings.length, 300);
  assert.equal(onDisk.calls.length, 300);
  assert.deepEqual(fs.readdirSync(dir), ['store.json']);
  const again = createStore({ path: file, logger: quiet });
  assert.equal(again.stats().totals.uniqueCallers, 300);
});

test('store: two instances on one file never leave a torn or corrupt file (single-writer limit: updates may be lost, the file stays valid)', async () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  const a = createStore({ path: file, logger: quiet });
  const b = createStore({ path: file, logger: quiet });
  await Promise.all(
    Array.from({ length: 200 }, async (_, i) => {
      await new Promise((r) => setImmediate(r));
      (i % 2 ? a : b).logCall({ from: phone(i), intent: 'greeting', outcome: 'greeted' });
    }),
  );
  const text = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(text); // must not throw
  assert.ok(Array.isArray(parsed.calls) && parsed.calls.length >= 100 && parsed.calls.length <= MAX_CALLS);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.includes('corrupt')), []);
  const reopened = createStore({ path: file, logger: quiet });
  assert.equal(reopened.info.recoveredFromCorrupt, false);
});

// ---- malformed / hostile input ----------------------------------------------------------------

const MALFORMED = [
  '', '%', '%zz=1', 'a', '=&=&', '&&&&', 'x=%E0%A4%A', 'From=%2B91', 'From=', 'SpeechResult', '{"SpeechResult":"gehun"}', '<xml/>',
  'a=1&a=2&a=3', `${'k='.repeat(2000)}`, 'Digits=%00', 'SpeechResult=%F0%9F%98%80%F0%9F%98%80', 'From=%2B919876543210&From=%2B911111111111', '\u0000\u0001\u0002',
];

test('malformed form bodies never crash a webhook: always valid TwiML, status 200', async () => {
  const app = await startApp();
  try {
    for (const body of MALFORMED) {
      for (const [p, ctype] of [['/voice', 'application/x-www-form-urlencoded'], ['/voice/respond?step=await_intent', 'application/json'], ['/voice/respond?step=await_city&intent=aqi', 'text/plain'], ['/voice/respond', undefined]]) {
        const res = await fetch(`${app.base}${p}`, { method: 'POST', headers: ctype ? { 'Content-Type': ctype } : {}, body });
        assert.equal(res.status, 200, `${p} <- ${JSON.stringify(body).slice(0, 40)}`);
        assert.ok(validTwiml(await res.text()), p);
      }
      const status = await fetch(`${app.base}/voice/status`, { method: 'POST', body });
      assert.equal(status.status, 200);
    }
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
  } finally {
    await app.stop();
  }
});

test('missing parameters and absurd query state fall back to safe defaults', async () => {
  const app = await startApp();
  try {
    const queries = [
      '', '?', '?step=', '?step=<script>alert(1)</script>', '?step=await_slot&intent=booking&retries=-5', '?retries=abc', '?retries=99999999999999999999',
      '?intent=../../etc/passwd', "?crop=' OR 1=1 --&city=<img src=x onerror=alert(1)>&step=await_city", '?step=await_crop_city&city=%00', `?step=await_intent&${'x=1&'.repeat(500)}`, '?lang=klingon', '?lang=<b>',
    ];
    for (const q of queries) {
      const res = await app.post(`/voice/respond${q}`, {});
      assert.equal(res.status, 200, q);
      const xml = await res.text();
      assert.ok(validTwiml(xml), q);
      assert.doesNotMatch(xml, /<script|<img/, q);
    }
  } finally {
    await app.stop();
  }
});

test('invalid UTF-8 in the body (raw bad bytes and bad percent-escapes) is tolerated', async () => {
  const app = await startApp();
  try {
    const bodies = [
      Buffer.concat([Buffer.from('SpeechResult='), Buffer.from([0xff, 0xfe, 0xfd]), Buffer.from('&From=%2B919876543210')]),
      Buffer.from('SpeechResult=%FF%FE%C0%AF&Digits='),
      Buffer.concat([Buffer.from('SpeechResult=meerut '), Buffer.from([0xc3, 0x28]), Buffer.from(' gehun')]), // invalid 2-byte sequence between real words
      Buffer.from([0x80, 0x81, 0x82]),
    ];
    for (const body of bodies) {
      const res = await fetch(`${app.base}/voice/respond?step=await_intent`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
      assert.equal(res.status, 200);
      const xml = await res.text();
      assert.ok(validTwiml(xml));
      assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(xml), 'no XML-illegal control characters in the reply');
    }
    // the recognisable words around the bad bytes are still understood
    const res = await fetch(`${app.base}/voice/respond?step=await_intent`, { method: 'POST', body: bodies[2], headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.match(await res.text(), /2450|gehun|SAMPLE/i);
  } finally {
    await app.stop();
  }
});

// ---- payload size --------------------------------------------------------------------------------

test('a body of exactly 64 KB is accepted; one byte more is rejected with 413 + TwiML on every webhook; the server stays healthy', async () => {
  assert.equal(MAX_BODY_BYTES, 64 * 1024);
  const app = await startApp();
  try {
    const exact = `SpeechResult=${'a'.repeat(MAX_BODY_BYTES - 'SpeechResult='.length)}`;
    assert.equal(Buffer.byteLength(exact), MAX_BODY_BYTES);
    const ok = await fetch(`${app.base}/voice/respond?step=await_intent`, { method: 'POST', body: exact, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(ok.status, 200);

    const over = `${exact}a`;
    for (const p of ['/voice', '/voice/respond?step=await_intent', '/voice/status']) {
      const res = await fetch(`${app.base}${p}`, { method: 'POST', body: over, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      assert.equal(res.status, 413, p);
      assert.match(res.headers.get('content-type'), /text\/xml/);
      const xml = await res.text();
      assert.ok(validTwiml(xml));
      assert.match(xml, /<Hangup\s*\/>/);
      assert.doesNotMatch(xml, /aaaa/, 'the payload is never echoed');
    }
    // a megabyte-class body is refused too, and nothing was stored for any of them
    const huge = await fetch(`${app.base}/voice`, { method: 'POST', body: 'x'.repeat(3 * 1024 * 1024), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => null);
    if (huge) assert.equal(huge.status, 413);
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
    assert.equal((await app.stats()).totals.turnsLogged, 1, 'only the one accepted request was logged');
    assert.ok(app.logs.some((l) => l.event === 'request' && l.status === 413 && l.outcome === 'payload_too_large'));
  } finally {
    await app.stop();
  }
});

test('a lying Content-Length (huge declared size) is refused up front without waiting for the body', async () => {
  const app = await startApp();
  try {
    const port = new URL(app.base).port;
    const result = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/voice', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': String(50 * 1024 * 1024) } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.write('From=%2B919876543210'); // never finishes the promised body
      setTimeout(() => req.destroy(), 1500).unref();
    }).catch((e) => e.code);
    assert.equal(result, 413);
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
  } finally {
    await app.stop();
  }
});

// ---- hostile text: escaped in TwiML, SMS and dashboard; never reaches the store --------------------

const EVIL = `<script>alert(1)</script>'); DROP TABLE users;-- & "x" > y`;

test('hostile strings from a data source are XML-escaped in TwiML and travel as plain text in the SMS', async () => {
  const hostile = {
    getMandiPrice: async () => ({ found: true, isSample: false, source: EVIL, crop: 'Wheat', mandi: EVIL, state: "x' OR '1'='1", minPrice: 1, maxPrice: 3, modalPrice: 2, date: '2026-12-20' }),
    getAqi: async () => ({ found: false }),
  };
  let smsRequest = null;
  const smsSender = { configured: true, send: async (m) => { smsRequest = m; return { sent: true }; } };
  const app = await startApp({ dataClient: hostile, smsSender });
  try {
    const g = await app.turn('/voice', { From: phone(7) });
    const a = await app.turn(g.next, { From: phone(7), SpeechResult: 'Meerut gehun' });
    await app.server.idle();
    assert.ok(validTwiml(a.xml));
    assert.doesNotMatch(a.xml, /<script>|DROP TABLE users;--[^<]*<\/Say>.*<script/);
    assert.match(a.xml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(a.xml, /&quot;x&quot; &gt; y/);
    // SMS: plain text body, the sender gets it verbatim (it is URL-encoded by the Twilio client, so it cannot add form fields)
    assert.ok(smsRequest.body.includes('DROP TABLE users;--'));
    const encoded = new URLSearchParams({ To: smsRequest.to, From: '+15005550006', Body: smsRequest.body }).toString();
    assert.deepEqual([...new URLSearchParams(encoded).keys()], ['To', 'From', 'Body']);
    // the hostile text never reaches the store or the stats JSON
    const stats = JSON.stringify(await app.stats());
    assert.ok(!/script|DROP TABLE|OR '1'/.test(stats));
    assert.ok(!/script|DROP TABLE/.test(JSON.stringify(app.logs)));
  } finally {
    await app.stop();
  }
});

test('hostile caller-controlled values (From, CallerName, state keys, speech) never become stored text, stats text or log text', async () => {
  const app = await startApp();
  try {
    await app.post('/voice', { From: EVIL, CallerName: EVIL });
    await app.post('/voice', { From: phone(9), CallerName: `<img src=x onerror=alert(1)> Asha`, CallSid: EVIL });
    await app.post("/voice/respond?step=await_city&intent=aqi&city=<script>&crop=' OR 1=1", { From: phone(9), SpeechResult: `${EVIL} Delhi` });
    await app.post('/voice/respond?step=await_intent', { From: phone(9), SpeechResult: `${EVIL} gehun ka bhaav Meerut` });
    await app.server.idle();
    const stats = JSON.stringify(await app.stats());
    const stored = JSON.stringify([app.db.getCaller(phone(9)), app.db.listBookings()]);
    // Stats and logs never carry caller-supplied text at all.
    for (const [label, text] of [['stats', stats], ['logs', JSON.stringify(app.logs)]]) {
      assert.ok(!/<script|<img|DROP TABLE|OR 1=1|onerror|Asha/.test(text), `${label}: ${text.slice(0, 200)}`);
    }
    // The store keeps a caller name only after stripping markup characters (< > = ( ) " ; are removed, words stay inert).
    assert.ok(!/[<>=();"']/.test(app.db.getCaller(phone(9)).name), 'no markup characters in the stored name');
    assert.equal(app.db.getCaller(phone(9)).name, 'img srcx onerroralert1 Asha');
    assert.equal(app.db.getCaller(EVIL), null, 'a non-E.164 From is not a caller key');
    const csv = await (await fetch(`${app.base}/api/bookings.csv`)).text();
    assert.ok(!/<script|<img/.test(csv));
  } finally {
    await app.stop();
  }
});

test('the dashboard page is static markup: hostile data can only arrive through textContent (no data is interpolated into the HTML)', async () => {
  const app = await startApp();
  try {
    await app.post('/voice', { From: EVIL, CallerName: EVIL });
    const html = await (await fetch(`${app.base}/dashboard`)).text();
    assert.ok(!html.includes('DROP TABLE') && !html.includes('alert(1)</script>'));
    assert.equal((html.match(/<script/g) ?? []).length, 1, 'exactly one script: the dashboard\'s own');
  } finally {
    await app.stop();
  }
});

test('unusual HTTP: HEAD /health works, other methods on webhooks are 404, absurd paths do not crash, request logging survives', async () => {
  const app = await startApp();
  try {
    assert.equal((await fetch(`${app.base}/health`, { method: 'HEAD' })).status, 200);
    for (const [m, p] of [['GET', '/voice'], ['PUT', '/voice/respond'], ['DELETE', '/dashboard'], ['GET', `/${'a'.repeat(5000)}`], ['GET', '/%00'], ['GET', '/%E0%A4%A'], ['GET', '//dashboard']]) {
      const res = await fetch(`${app.base}${p}`, { method: m });
      assert.ok([404, 400].includes(res.status), `${m} ${p.slice(0, 20)} -> ${res.status}`);
    }
    const logged = app.logs.filter((l) => l.event === 'request' && l.route === 'not_found');
    assert.ok(logged.every((l) => (l.path ?? '').length <= 80), 'logged paths are length-capped');
  } finally {
    await app.stop();
  }
});

// ---- robustness of background work and aborted uploads ---------------------------------------------

test('a background failure (SMS sender that throws synchronously, summary that cannot be built) never crashes the process or the call', async () => {
  const rejections = [];
  const onRejection = (e) => rejections.push(e);
  process.on('unhandledRejection', onRejection);
  const smsSender = { configured: true, send: () => { throw new Error('sync boom'); } };
  const app = await startApp({ smsSender });
  try {
    const g = await app.turn('/voice', { From: phone(3) });
    const a = await app.turn(g.next, { From: phone(3), SpeechResult: 'Delhi AQI' });
    assert.match(a.xml, /245/);
    await app.server.idle();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(rejections, [], 'no unhandled rejection');
    assert.ok(app.logs.some((l) => l.event === 'background_task_failed'));
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
  } finally {
    process.off('unhandledRejection', onRejection);
    await app.stop();
  }
});

test('a client that disconnects mid-body does not take the server down or get logged as an oversized payload', async () => {
  const app = await startApp();
  try {
    const port = new URL(app.base).port;
    await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/voice/respond', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': '500' } });
      req.on('error', () => resolve());
      req.write('SpeechResult=gehun');
      setTimeout(() => { req.destroy(); setTimeout(resolve, 100); }, 50);
    });
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
    assert.ok(!app.logs.some((l) => l.outcome === 'payload_too_large'));
  } finally {
    await app.stop();
  }
});
