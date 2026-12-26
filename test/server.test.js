import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig } from '../src/config.js';
import { createServer } from '../src/server.js';
import { createStore } from '../src/store.js';
import { silentLogger } from '../src/logger.js';

// Local loopback only; sample mode; no external network, no credentials.
const config = buildConfig({ DATA_MODE: 'sample', PUBLIC_BASE_URL: 'https://voice.example.test', STORE_PATH: ':memory:' });
let server;
let base;

const form = (obj) => new URLSearchParams(obj).toString();
const post = (path, body = '') =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

before(async () => {
  // Keep test output quiet: the server logs one line per request.
  server = createServer({ config, store: createStore({ path: ':memory:', logger: silentLogger }), logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /health returns status JSON (data mode, storage, sms) and no secrets', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await res.json(), {
    ok: true,
    service: 'bharat-voice-sahayak',
    dataMode: 'sample',
    storage: 'memory',
    sms: 'dry_run',
  });
});

test('POST /voice returns greeting TwiML with a Gather pointing at /voice/respond', async () => {
  const res = await post('/voice', form({ CallSid: 'CA_test', From: '+10000000000' }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/xml/);
  const xml = await res.text();
  assert.match(xml, /<Response>/);
  assert.match(xml, /<Gather input="speech dtmf"/);
  assert.match(xml, /action="https:\/\/voice\.example\.test\/voice\/respond\?step=await_intent&amp;retries=0"/);
  assert.match(xml, /Namaste/);
  assert.match(xml, /bargeIn="true"/);
  assert.match(xml, /hints="[^"]*gehun[^"]*"/);
});

test('POST /voice/respond with SpeechResult returns the answer TwiML (SAMPLE disclosed)', async () => {
  const res = await post(
    '/voice/respond?step=await_intent',
    form({ SpeechResult: 'Meerut mein gehun ka bhaav', Confidence: '0.9' }),
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/xml/);
  const xml = await res.text();
  assert.match(xml, /2450/);
  assert.match(xml, /SAMPLE/);
  assert.match(xml, /<Gather input="speech dtmf"/);
});

test('POST /voice/respond carries state across turns via the action URL', async () => {
  const first = await (await post('/voice/respond?step=await_intent', form({ Digits: '2' }))).text();
  const action = /action="([^"]+)"/.exec(first)[1].replace(/&amp;/g, '&');
  assert.match(action, /step=await_city/);
  assert.match(action, /intent=aqi/);

  const u = new URL(action);
  const second = await (await post(`${u.pathname}${u.search}`, form({ SpeechResult: 'Delhi' }))).text();
  assert.match(second, /245/);
  assert.match(second, /SAMPLE/);
});

test('POST /voice/respond hangs up on DTMF 0', async () => {
  const xml = await (await post('/voice/respond?step=await_intent', form({ Digits: '0' }))).text();
  assert.match(xml, /<Hangup\/>/);
  assert.doesNotMatch(xml, /<Gather/);
});

test('POST /voice/respond with no input retries, then hangs up at the retry limit', async () => {
  const retry = await (await post('/voice/respond?step=await_intent&retries=1')).text();
  assert.match(retry, /Samajh nahi aaya/);
  assert.match(retry, /retries=2/);
  const done = await (await post('/voice/respond?step=await_intent&retries=2')).text();
  assert.match(done, /<Hangup\/>/);
});

test('POST /voice/status returns 200 with empty body', async () => {
  const res = await post('/voice/status', form({ CallStatus: 'completed' }));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
});

test('unknown routes return 404 JSON', async () => {
  const res = await fetch(`${base}/nope`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'not_found' });
  const wrongMethod = await fetch(`${base}/health`, { method: 'POST' });
  assert.equal(wrongMethod.status, 404);
});
