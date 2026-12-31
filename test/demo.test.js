import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-helpers/app.js';
import { BOOKING_DEMO_NOTICE, GREETING } from '../src/conversation.js';
import { t } from '../src/i18n.js';

// POST /api/demo/turn: the browser demo. It drives the SAME handleTurn() that answers /voice, with the session state kept in
// memory on the server, and it must never write to the store, never send an SMS and never log what was typed.

const URL_PATH = '/api/demo/turn';
const send = (app, body, headers = {}) =>
  fetch(`${app.base}${URL_PATH}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const turn = async (app, body) => {
  const res = await send(app, body);
  return { res, json: await res.json() };
};
const spySms = () => {
  const sent = [];
  return { sent, configured: true, send: async (m) => { sent.push(m); return { sent: true }; } };
};

test('demo: a new session gets the real greeting, a random session id and honest SAMPLE metadata', async () => {
  const app = await startApp();
  try {
    const { res, json } = await turn(app, { sessionId: null, text: '' });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.equal(json.replyText, GREETING, 'the greeting is the one /voice speaks, not a copy');
    assert.equal(json.action, 'gather');
    assert.equal(json.lang, 'hinglish');
    assert.equal(json.sample, true);
    assert.equal(json.dataMode, 'sample');
    assert.match(json.sessionId, /^[A-Za-z0-9_-]{16,}$/);
    const again = await turn(app, { sessionId: null, text: '' });
    assert.notEqual(again.json.sessionId, json.sessionId, 'ids are random, not sequential');
    assert.deepEqual(Object.keys(json).sort(), ['action', 'dataMode', 'lang', 'replyText', 'sample', 'sessionId']);
  } finally {
    await app.stop();
  }
});

test('demo: a mandi price question gets the SAMPLE-labelled answer with its date and source', async () => {
  const app = await startApp();
  try {
    const first = (await turn(app, { sessionId: null, text: '' })).json;
    const { json } = await turn(app, { sessionId: first.sessionId, text: 'Meerut mein gehun ka bhaav' });
    assert.equal(json.sessionId, first.sessionId);
    assert.match(json.replyText, /SAMPLE/);
    assert.match(json.replyText, /1 December 2026/, 'the data date is spoken');
    assert.match(json.replyText, /Source: /, 'the source is spoken');
    assert.match(json.replyText, /gehun/i);
    assert.match(json.replyText, /2450/);
    assert.equal(json.sample, true);
  } finally {
    await app.stop();
  }
});

test('demo: an AQI question works, in Devanagari too', async () => {
  const app = await startApp();
  try {
    const first = (await turn(app, { sessionId: null, text: '' })).json;
    const aqi = (await turn(app, { sessionId: first.sessionId, text: 'दिल्ली का AQI' })).json;
    assert.match(aqi.replyText, /SAMPLE/);
    assert.match(aqi.replyText, /AQI/);
    assert.match(aqi.replyText, /Source: /);
    assert.match(aqi.replyText, /Delhi/);
  } finally {
    await app.stop();
  }
});

test('demo: a booking walks the whole flow, ends with the no-real-callback notice, and writes nothing and sends no SMS', async () => {
  const sms = spySms();
  const app = await startApp({ smsSender: sms });
  try {
    const quiet = async () => ({ ...(await app.db.stats()), generatedAt: undefined }); // everything but the clock
    const before = await quiet();
    const s = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    const ask = (await turn(app, { sessionId: s, text: 'callback chahiye' })).json;
    assert.match(ask.replyText, /Subah ke liye ek/);
    const booked = (await turn(app, { sessionId: s, text: 'shaam' })).json;
    assert.ok(booked.replyText.includes(BOOKING_DEMO_NOTICE), 'the existing demo / no-real-callback notice is spoken');
    assert.match(booked.replyText, /shaam ka callback note kar liya/);
    // plus a price lookup, which is the other thing a call records
    await turn(app, { sessionId: s, text: 'Meerut mein gehun ka bhaav' });
    await app.server.idle();
    assert.deepEqual(await app.db.listBookings(), [], 'no booking is persisted');
    assert.deepEqual(await quiet(), before, 'no call log / stats rows are written');
    assert.equal(before.totals.calls, 0);
    assert.equal(sms.sent.length, 0, 'no SMS is sent');
    assert.equal(app.db.getCaller('+919876543210'), null);
  } finally {
    await app.stop();
  }
});

test('demo: the conversation continues across turns using the session, not the request', async () => {
  const app = await startApp();
  try {
    const s = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    const q = (await turn(app, { sessionId: s, text: 'mandi bhaav' })).json;
    assert.match(q.replyText, /Kaun si fasal/, 'the engine asks which crop and place');
    const a = (await turn(app, { sessionId: s, text: 'tamatar Meerut' })).json;
    assert.match(a.replyText, /tamatar/i);
    assert.match(a.replyText, /2200/);
    // choosing a language at the menu sticks for the rest of the session
    const en = (await turn(app, { sessionId: s, text: 'English' })).json;
    assert.equal(en.lang, 'english');
    const price = (await turn(app, { sessionId: s, text: 'wheat price in Meerut' })).json;
    assert.equal(price.lang, 'english');
    assert.match(price.replyText, /The usual price is 2450 rupees per quintal/);
  } finally {
    await app.stop();
  }
});

test('demo: a single typed digit is a keypress, like pressing the key on a call', async () => {
  const app = await startApp();
  try {
    const s = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    assert.match((await turn(app, { sessionId: s, text: '2' })).json.replyText, /Kaun se shehar ka AQI/, '2 = AQI, as the greeting says');
    const bye = (await turn(app, { sessionId: s, text: ' 0 ' })).json;
    assert.equal(bye.action, 'hangup', '0 ends the call');
    const s2 = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    assert.equal((await turn(app, { sessionId: s2, text: '8' })).json.lang, 'english', '8 switches to English, as the greeting says');
    assert.equal((await turn(app, { sessionId: s2, text: '12' })).json.action, 'gather', 'two digits are not a keypress');
  } finally {
    await app.stop();
  }
});

test('demo: ending the call (goodbye) closes the session, and the same id then starts a fresh call', async () => {
  const app = await startApp();
  try {
    const s = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    const bye = (await turn(app, { sessionId: s, text: 'dhanyavaad' })).json;
    assert.equal(bye.action, 'hangup');
    assert.equal(bye.replyText, t('hinglish', 'goodbye'));
    const next = (await turn(app, { sessionId: s, text: 'Meerut mein gehun ka bhaav' })).json;
    assert.equal(next.replyText, GREETING, 'a closed session restarts with the greeting');
    assert.notEqual(next.sessionId, s);
  } finally {
    await app.stop();
  }
});

test('demo: an unknown or malformed session id starts a fresh conversation with the greeting', async () => {
  const app = await startApp();
  try {
    for (const sessionId of ['does-not-exist-0123456789', 'x', '../../etc/passwd', 'A'.repeat(500)]) {
      const { res, json } = await turn(app, { sessionId, text: 'Meerut mein gehun ka bhaav' });
      assert.equal(res.status, 200, sessionId.slice(0, 20));
      assert.equal(json.replyText, GREETING);
      assert.notEqual(json.sessionId, sessionId);
    }
    // sessionId may also be left out entirely
    assert.equal((await turn(app, { text: '' })).json.replyText, GREETING);
  } finally {
    await app.stop();
  }
});

test('demo: a session expires after its TTL of inactivity, and activity keeps it alive', async () => {
  let now = 1_000_000;
  const app = await startApp({ demo: { now: () => now, ttlMs: 10 * 60 * 1000, maxSessions: 100 } });
  try {
    const s = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    now += 9 * 60 * 1000;
    assert.match((await turn(app, { sessionId: s, text: 'mandi' })).json.replyText, /Kaun si fasal/, 'still alive after 9 minutes');
    now += 9 * 60 * 1000; // 18 minutes after creation but only 9 since the last turn
    assert.match((await turn(app, { sessionId: s, text: 'tamatar Meerut' })).json.replyText, /tamatar/i, 'a turn renews the session');
    now += 10 * 60 * 1000 + 1;
    const expired = (await turn(app, { sessionId: s, text: 'Meerut mein gehun ka bhaav' })).json;
    assert.equal(expired.replyText, GREETING, 'expired: starts over with the greeting');
    assert.notEqual(expired.sessionId, s);
  } finally {
    await app.stop();
  }
});

test('demo: the number of live sessions is hard-capped (oldest idle session is dropped first)', async () => {
  const app = await startApp({ demo: { now: () => 5000, ttlMs: 600000, maxSessions: 2 } });
  try {
    const a = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    const b = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    assert.match((await turn(app, { sessionId: a, text: 'mandi' })).json.replyText, /Kaun si fasal/, 'a is touched, so b is now the oldest');
    const c = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    assert.equal(app.server.demoSessionCount(), 2, 'never above the cap');
    assert.equal((await turn(app, { sessionId: b, text: 'mandi' })).json.replyText, GREETING, 'b was dropped, so it restarts');
    assert.ok(app.server.demoSessionCount() <= 2);
    assert.ok(c);
  } finally {
    await app.stop();
  }
});

test('demo: the optional lang picks the language of a NEW session only', async () => {
  const app = await startApp();
  try {
    const hi = (await turn(app, { sessionId: null, text: '', lang: 'hindi' })).json;
    assert.equal(hi.lang, 'hindi');
    assert.match(hi.replyText, /[ऀ-ॿ]/, 'Devanagari greeting');
    const en = (await turn(app, { sessionId: null, text: '', lang: 'english' })).json;
    assert.equal(en.lang, 'english');
    // an unrecognised language is ignored rather than failing the request
    assert.equal((await turn(app, { sessionId: null, text: '', lang: 'klingon' })).json.lang, 'hinglish');
    // a different lang on a later turn does not flip a running session
    const again = (await turn(app, { sessionId: hi.sessionId, text: 'mandi', lang: 'english' })).json;
    assert.equal(again.lang, 'hindi');
  } finally {
    await app.stop();
  }
});

test('demo: bad input gets a clean JSON 400 with no stack trace and no echo of the input', async () => {
  const app = await startApp();
  try {
    const cases = [
      ['not json', 'this is {not json', 'invalid_json'],
      ['empty body', '', 'invalid_json'],
      ['json null', 'null', 'invalid_json'],
      ['json array', '[1,2]', 'invalid_json'],
      ['numeric text', { sessionId: null, text: 42 }, 'invalid_text'],
      ['object text', { sessionId: null, text: { a: 1 } }, 'invalid_text'],
      ['missing text', { sessionId: null }, 'invalid_text'],
      ['numeric session id', { sessionId: 7, text: '' }, 'invalid_session'],
      ['non-string lang', { sessionId: null, text: '', lang: 5 }, 'invalid_lang'],
      ['text too long', { sessionId: null, text: 'a'.repeat(301) }, 'text_too_long'],
      ['oversized body', { sessionId: null, text: 'ok', pad: 'z'.repeat(20_000) }, 'body_too_large'],
    ];
    for (const [label, body, code] of cases) {
      const res = await send(app, body);
      assert.equal(res.status, 400, label);
      assert.match(res.headers.get('content-type'), /application\/json/, label);
      const raw = await res.text();
      assert.deepEqual(JSON.parse(raw), { error: code }, label);
      assert.doesNotMatch(raw, /at .*\.js|node_modules|SyntaxError|Unexpected/, `${label}: no internals`);
    }
    // the limit itself is allowed
    assert.equal((await send(app, { sessionId: null, text: 'a'.repeat(300) })).status, 200);
  } finally {
    await app.stop();
  }
});

test('demo: what the visitor typed is never logged, only the route, intent and outcome', async () => {
  const app = await startApp();
  try {
    const secret = 'zq-private-words-98765';
    const s = (await turn(app, { sessionId: null, text: '' })).json.sessionId;
    await turn(app, { sessionId: s, text: `Meerut mein gehun ka bhaav ${secret}` });
    await send(app, `{"text": "${secret}`); // invalid JSON containing it
    assert.doesNotMatch(JSON.stringify(app.logs), new RegExp(secret));
    const line = app.logs.filter((l) => l.event === 'request' && l.route === 'demo_turn').at(-2);
    assert.equal(line.status, 200);
    assert.equal(line.intent, 'mandi');
    assert.equal(line.outcome, 'answered');
    assert.equal(line.sample, true);
    assert.equal(line.caller, undefined);
  } finally {
    await app.stop();
  }
});

test('demo: it is a public demo route, so dashboard credentials are not needed', async () => {
  const app = await startApp({ env: { DASHBOARD_USER: 'owner', DASHBOARD_PASSWORD: 'correct horse battery' } });
  try {
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 401, 'the real dashboard API is still protected');
    const { res, json } = await turn(app, { sessionId: null, text: '' });
    assert.equal(res.status, 200);
    assert.equal(json.replyText, GREETING);
  } finally {
    await app.stop();
  }
});

test('demo: it sits behind the API rate limiter (kind api), not the webhook one, and the 429 is JSON', async () => {
  const env = { RATE_LIMIT_WEBHOOK_BURST: '50', RATE_LIMIT_WEBHOOK_PER_SEC: '0.001', RATE_LIMIT_API_BURST: '3', RATE_LIMIT_API_PER_SEC: '0.001' };
  const app = await startApp({ env });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await send(app, { sessionId: null, text: '' })).status, 200);
    const res = await send(app, { sessionId: null, text: '' });
    assert.equal(res.status, 429);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.ok(Number(res.headers.get('retry-after')) >= 1);
    const body = await res.json();
    assert.equal(body.error, 'rate_limited');
    assert.ok(body.retryAfterSec >= 1);
    assert.equal(res.headers.get('access-control-allow-origin'), '*', 'the browser can read the 429');
    assert.ok(app.logs.some((l) => l.event === 'rate_limited' && l.route === 'demo_turn'));
    // the webhook bucket was not touched by demo traffic
    assert.equal((await app.post('/voice', { From: '+919876543210' })).status, 200);
    // and the stats API shares the same (exhausted) API bucket, which is what "kind api" means
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 429);
  } finally {
    await app.stop();
  }
});

test('demo: CORS lets the GitHub Pages landing page call it, including the preflight, without credentials', async () => {
  const app = await startApp();
  try {
    const pre = await fetch(`${app.base}${URL_PATH}`, { method: 'OPTIONS', headers: { Origin: 'https://devk-26.github.io', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), '*');
    assert.match(pre.headers.get('access-control-allow-methods'), /POST/);
    assert.match(pre.headers.get('access-control-allow-headers'), /content-type/i);
    assert.equal(pre.headers.get('access-control-allow-credentials'), null);
    const ok = await send(app, { sessionId: null, text: '' }, { Origin: 'https://devk-26.github.io' });
    assert.equal(ok.headers.get('access-control-allow-origin'), '*');
    const bad = await send(app, 'nope');
    assert.equal(bad.headers.get('access-control-allow-origin'), '*', 'errors are readable cross-origin too');
    // no other route gets CORS headers
    assert.equal((await fetch(`${app.base}/health`)).headers.get('access-control-allow-origin'), null);
    assert.equal((await fetch(`${app.base}/api/stats`)).headers.get('access-control-allow-origin'), null);
  } finally {
    await app.stop();
  }
});

test('demo: only POST is accepted on the route; GET is the ordinary JSON 404', async () => {
  const app = await startApp();
  try {
    const res = await fetch(`${app.base}${URL_PATH}`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  } finally {
    await app.stop();
  }
});
