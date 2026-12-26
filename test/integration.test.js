import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSmsSender } from '../src/sms.js';
import { startApp } from '../test-helpers/app.js';

const FROM = '+919876543210';
const smsEnv = { TWILIO_ACCOUNT_SID: 'ACtest0000000000000000000000000000', TWILIO_AUTH_TOKEN: 'tok-secret-123', TWILIO_FROM_NUMBER: '+15005550006' };
const recorder = (result = { sent: true }) => {
  const sent = [];
  return { configured: true, sent, send: async (m) => { sent.push(m); return typeof result === 'function' ? result(m) : result; } };
};

test('returning caller: first call standard greeting, second call offers the shortcut, press 1 answers', async () => {
  const app = await startApp({ smsSender: recorder() });
  try {
    const first = await app.turn('/voice', { From: FROM, CallSid: 'CA1' });
    assert.match(first.xml, /Namaste! Bharat Voice Sahayak mein aapka swagat hai/);
    assert.doesNotMatch(first.xml, /Pichhli baar/);

    const answer = await app.turn(first.next, { From: FROM, SpeechResult: 'Meerut mein gehun ka bhaav' });
    assert.match(answer.xml, /2450/);

    const second = await app.turn('/voice', { From: FROM, CallSid: 'CA2' });
    assert.match(second.xml, /Pichhli baar aapne Meerut mein gehun ka bhaav poochha tha/);
    assert.match(second.next, /step=await_shortcut/);
    assert.match(second.next, /crop=wheat/);
    assert.match(second.next, /city=meerut/);

    const repeat = await app.turn(second.next, { From: FROM, Digits: '1' });
    assert.match(repeat.xml, /2450/);
    assert.match(repeat.xml, /SAMPLE/);

    // a different caller is unaffected
    const other = await app.turn('/voice', { From: '+918888888888' });
    assert.doesNotMatch(other.xml, /Pichhli baar/);

    const caller = app.db.getCaller(FROM);
    assert.equal(caller.callCount, 2);
    assert.equal(caller.lastCity, 'meerut');
  } finally {
    await app.stop();
  }
});

test('anonymous/missing From: call works, nothing remembered, no SMS attempted', async () => {
  const sms = recorder();
  const app = await startApp({ smsSender: sms });
  try {
    const first = await app.turn('/voice', { From: 'anonymous' });
    const answer = await app.turn(first.next, { From: 'anonymous', SpeechResult: 'Delhi AQI' });
    assert.match(answer.xml, /245/);
    assert.equal((await app.stats()).totals.uniqueCallers, 0);
    await app.server.smsIdle();
    assert.equal(sms.sent.length, 0);
  } finally {
    await app.stop();
  }
});

test('booking by DTMF is stored, confirmed aloud and logged', async () => {
  const sms = recorder();
  const app = await startApp({ smsSender: sms });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    const ask = await app.turn(greet.next, { From: FROM, Digits: '3' });
    assert.match(ask.xml, /Subah ke liye ek/);
    const done = await app.turn(ask.next, { From: FROM, Digits: '3' });
    assert.match(done.xml, /shaam ka callback note kar liya/);
    await app.server.smsIdle();

    const stats = await app.stats();
    assert.equal(stats.totals.bookings, 1);
    assert.deepEqual(stats.recentBookings.map((b) => [b.slot, b.status]), [['evening', 'requested']]);
    assert.equal(stats.outcomes.booked, 1);
    assert.equal(sms.sent.length, 1);
    assert.match(sms.sent[0].body, /shaam ke liye note/);
    assert.equal(sms.sent[0].to, FROM);
  } finally {
    await app.stop();
  }
});

test('call log records greeting, answers, outcome, latency and data source', async () => {
  const app = await startApp({ smsSender: recorder() });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    const a = await app.turn(greet.next, { From: FROM, SpeechResult: 'Delhi AQI' });
    await app.turn(a.next, { From: FROM, SpeechResult: 'chawal Patna' });
    await app.turn(a.next, { From: FROM, Digits: '0' });
    const s = await app.stats();
    assert.deepEqual(s.recentCalls.map((c) => c.outcome).reverse(), ['greeted', 'answered', 'not_found', 'goodbye']);
    assert.equal(s.totals.calls, 1);
    assert.equal(s.dataSources.sample, 1);
    assert.equal(s.dataSources.live, 0);
    assert.ok(Number.isInteger(s.avgLatencyMs) && s.avgLatencyMs >= 0);
    assert.ok(s.recentCalls.every((c) => Number.isInteger(c.latencyMs) && c.from === '+XXXXXXXX3210'));
    assert.doesNotMatch(JSON.stringify(s), /919876543210/);
  } finally {
    await app.stop();
  }
});

test('SMS is not sent for not-found answers', async () => {
  const sms = recorder();
  const app = await startApp({ smsSender: sms });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    await app.turn(greet.next, { From: FROM, SpeechResult: 'chawal Patna' });
    await app.server.smsIdle();
    assert.equal(sms.sent.length, 0);
  } finally {
    await app.stop();
  }
});

test('SMS summary after an answer carries the SAMPLE label and data date', async () => {
  const sms = recorder();
  const app = await startApp({ smsSender: sms });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    await app.turn(greet.next, { From: FROM, SpeechResult: 'Meerut gehun' });
    await app.server.smsIdle();
    assert.equal(sms.sent.length, 1);
    assert.match(sms.sent[0].body, /SAMPLE DATA/);
    assert.match(sms.sent[0].body, /1 December 2026/);
    assert.equal((await app.stats()).sms.sent, 1);
  } finally {
    await app.stop();
  }
});

test('the TwiML response does NOT wait for the SMS (hung sender)', async () => {
  const never = { configured: true, send: () => new Promise(() => {}) };
  const app = await startApp({ smsSender: never });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    const started = Date.now();
    const answer = await app.turn(greet.next, { From: FROM, SpeechResult: 'Meerut gehun' });
    assert.match(answer.xml, /2450/);
    assert.ok(Date.now() - started < 1000);
  } finally {
    // do not await smsIdle here: the hung sender never settles
    await new Promise((resolve) => app.server.close(resolve));
    app.server.closeAllConnections?.();
  }
});

test('SMS failure (rejects / http error) never breaks the call and is shown as failed', async () => {
  for (const sender of [
    { configured: true, send: async () => { throw new Error('kaboom'); } },
    recorder({ sent: false, reason: 'http_401' }),
  ]) {
    const app = await startApp({ smsSender: sender });
    try {
      const greet = await app.turn('/voice', { From: FROM });
      const answer = await app.turn(greet.next, { From: FROM, SpeechResult: 'Delhi AQI' });
      assert.match(answer.xml, /245/);
      await app.server.smsIdle();
      assert.equal((await app.stats()).sms.failed, 1);
    } finally {
      await app.stop();
    }
  }
});

test('unconfigured Twilio: default sender is a dry run, shown as not_configured, never as sent', async () => {
  const app = await startApp({}); // real createSmsSender from config (no creds)
  try {
    const greet = await app.turn('/voice', { From: FROM });
    await app.turn(greet.next, { From: FROM, SpeechResult: 'Delhi AQI' });
    await app.server.smsIdle();
    const s = await app.stats();
    assert.deepEqual(s.sms, { sent: 0, not_configured: 1, failed: 0 });
    assert.equal((await (await fetch(`${app.base}/health`)).json()).sms, 'dry_run');
  } finally {
    await app.stop();
  }
});

test('configured Twilio with mocked fetch: success is recorded as sent; secrets never appear in /health or /api/stats', async () => {
  const calls = [];
  const config = (await import('../src/config.js')).buildConfig({ ...smsEnv, PUBLIC_BASE_URL: 'https://voice.example.test' });
  const smsSender = createSmsSender({
    config,
    logger: { log() {} },
    fetchImpl: async (url, init) => { calls.push({ url, init }); return { status: 201, json: async () => ({ sid: 'SMx1' }) }; },
  });
  const app = await startApp({ env: smsEnv, smsSender });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    await app.turn(greet.next, { From: FROM, SpeechResult: 'Delhi AQI' });
    await app.server.smsIdle();
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /api\.twilio\.com/);
    const stats = await app.stats();
    assert.equal(stats.sms.sent, 1);
    const health = await (await fetch(`${app.base}/health`)).json();
    assert.equal(health.sms, 'configured');
    for (const body of [JSON.stringify(stats), JSON.stringify(health), await (await fetch(`${app.base}/dashboard`)).text()]) {
      assert.ok(!body.includes(smsEnv.TWILIO_AUTH_TOKEN));
      assert.ok(!body.includes(smsEnv.TWILIO_ACCOUNT_SID));
      assert.ok(!body.includes(smsEnv.TWILIO_FROM_NUMBER));
    }
  } finally {
    await app.stop();
  }
});

test('SMS credentials without PUBLIC_BASE_URL: forged From triggers NO Twilio request, recorded as dry run, startup warning logged', async () => {
  const realFetch = globalThis.fetch;
  const outbound = [];
  globalThis.fetch = (url, init) => {
    if (String(url).includes('twilio.com')) { outbound.push(String(url)); return Promise.reject(new Error('blocked in test')); }
    return realFetch(url, init);
  };
  const app = await startApp({ env: { ...smsEnv, PUBLIC_BASE_URL: '' } }); // real createSmsSender from config
  try {
    assert.equal(app.config.publicBaseUrlSet, false);
    assert.ok(app.logs.some((l) => l.event === 'sms_disabled_unsigned_webhooks' && l.level === 'warn'), 'start-up warning');
    const greet = await app.turn('/voice', { From: '+919999900000' }); // unsigned webhook, attacker-chosen From
    await app.turn(greet.next, { From: '+919999900000', SpeechResult: 'Delhi AQI' });
    await app.server.smsIdle();
    assert.deepEqual(outbound, [], 'no request to Twilio');
    assert.deepEqual((await app.stats()).sms, { sent: 0, not_configured: 1, failed: 0 });
    assert.equal((await (await realFetch(`${app.base}/health`)).json()).sms, 'dry_run');
  } finally {
    globalThis.fetch = realFetch;
    await app.stop();
  }
});

test('a broken store never breaks the call', async () => {
  const brokenStore = new Proxy({}, { get: () => () => { throw new Error('disk on fire'); } });
  const app = await startApp({ store: brokenStore, smsSender: recorder() });
  try {
    const greet = await app.turn('/voice', { From: FROM });
    assert.match(greet.xml, /Namaste/);
    const answer = await app.turn(greet.next, { From: FROM, SpeechResult: 'Delhi AQI' });
    assert.match(answer.xml, /245/);
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
  }
});
