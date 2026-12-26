import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-helpers/app.js';
import { buildSummary } from '../src/sms.js';
import { createStore, MAX_CALLERS } from '../src/store.js';

// Gap-filling tests for Phase 2 code paths that the earlier suites did not reach.
// Local loopback only, in-memory stores, no network, no credentials.

test('/voice/respond: a data-layer crash speaks a Hinglish apology, hangs up and logs an error outcome', async () => {
  const dataClient = {
    getMandiPrice: async () => { throw new Error('boom: secret-internal-detail'); },
    getAqi: async () => { throw new Error('boom'); },
  };
  const app = await startApp({ dataClient });
  try {
    const res = await app.post('/voice/respond?step=await_intent', { From: '+919876543210', SpeechResult: 'Meerut mein gehun ka bhaav' });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/xml/);
    const xml = await res.text();
    assert.match(xml, /<Hangup\s*\/>/);
    assert.match(xml, /Maaf kijiye/);
    assert.doesNotMatch(xml, /boom|secret-internal-detail/, 'internal error text must never reach the caller');
    const stats = await app.stats();
    assert.equal(stats.recentCalls[0].outcome, 'error');
  } finally {
    await app.stop();
  }
});

test('a crash in a browser/API route returns a generic 500 JSON and the server keeps serving', async () => {
  const store = createStore({ path: ':memory:', logger: { log() {} } });
  store.stats = () => { throw new Error('stats exploded: internal detail'); };
  const app = await startApp({ store });
  try {
    const res = await fetch(`${app.base}/api/stats`);
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { error: 'internal_error' });
    assert.doesNotMatch(text, /exploded|internal detail/);
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
  } finally {
    await app.stop();
  }
});

test('an oversized (>64KB) body is refused without taking the server down', async () => {
  const app = await startApp();
  try {
    const big = 'x'.repeat(70 * 1024);
    let status = null;
    try {
      status = (await app.post('/voice/respond?step=await_intent', { SpeechResult: big })).status;
    } catch {
      // The server may drop the connection instead of answering: also an acceptable refusal.
    }
    if (status !== null) assert.ok(status >= 400, `oversized body must not be accepted (got ${status})`);
    const health = await fetch(`${app.base}/health`);
    assert.equal(health.status, 200, 'server still healthy afterwards');
    const after = await app.post('/voice', { From: '+919876543210' });
    assert.match(await after.text(), /Namaste/);
  } finally {
    await app.stop();
  }
});

test('/voice with an oversized body is rejected with 413 and a valid TwiML apology; the next call is fine', async () => {
  const app = await startApp();
  try {
    let res = null;
    try {
      res = await app.post('/voice', { CallSid: 'CA1', Junk: 'y'.repeat(70 * 1024) });
    } catch {
      // dropped connection is also acceptable; the server must stay up
    }
    if (res) {
      assert.equal(res.status, 413);
      assert.match(res.headers.get('content-type'), /text\/xml/);
      assert.match(await res.text(), /<Hangup\s*\/>/);
    }
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
    assert.match(await (await app.post('/voice', { From: '+919876543210' })).text(), /Namaste/);
  } finally {
    await app.stop();
  }
});

test('unknown routes and wrong methods return 404 JSON, not a crash', async () => {
  const app = await startApp();
  try {
    for (const [method, path] of [['GET', '/nope'], ['GET', '/voice'], ['POST', '/health'], ['DELETE', '/dashboard']]) {
      const res = await fetch(`${app.base}${path}`, { method });
      assert.equal(res.status, 404, `${method} ${path}`);
      assert.deepEqual(await res.json(), { error: 'not_found' });
    }
  } finally {
    await app.stop();
  }
});

test('buildSummary returns an empty string for unknown or empty payloads (never a made-up message)', () => {
  assert.equal(buildSummary({ type: 'weather', result: { found: true } }), '');
  assert.equal(buildSummary(null), '');
  assert.equal(buildSummary('text'), '');
  assert.equal(buildSummary({ type: 'mandi', result: { found: false } }), '');
  assert.equal(buildSummary({ type: 'booking', slot: 'midnight' }), '');
});

test('store caps the number of remembered callers, dropping the least recently called first', () => {
  let t = Date.UTC(2026, 0, 1);
  const store = createStore({ path: ':memory:', now: () => new Date((t += 1000)), logger: { log() {} } });
  const phone = (i) => `+91${String(9000000000 + i)}`;
  for (let i = 0; i < MAX_CALLERS + 5; i++) store.touchCaller(phone(i));
  // Oldest five are gone; the newest remains and is recognised as returning.
  assert.equal(store.touchCaller(phone(0)), null, 'oldest caller was pruned, so there is no previous record');
  assert.ok(store.touchCaller(phone(MAX_CALLERS + 4)), 'newest caller kept (returns its previous record)');
});
