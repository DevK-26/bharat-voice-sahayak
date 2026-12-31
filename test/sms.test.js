import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig } from '../src/config.js';
import { buildSummary, createSmsSender, isSmsConfigured, smsBlockReason } from '../src/sms.js';

const full = { TWILIO_ACCOUNT_SID: 'ACtest0000000000000000000000000000', TWILIO_AUTH_TOKEN: 'tok-secret-123', TWILIO_FROM_NUMBER: '+15005550006' };
// Signature validation on (token + explicit PUBLIC_BASE_URL): the only way SMS sends without ALLOW_UNSIGNED_SMS=1.
const signed = { ...full, PUBLIC_BASE_URL: 'https://voice.example.test' };
const logs = [];
const logger = { log: (m) => logs.push(m) };
const TO = '+919876543210';

const sampleMandi = {
  type: 'mandi', cropHindi: 'gehun', cityDisplay: 'Meerut',
  result: { found: true, isSample: true, source: 'SAMPLE data (demo only)', mandi: 'Meerut', state: 'Uttar Pradesh', minPrice: 2350, maxPrice: 2550, modalPrice: 2450, date: '2026-12-01' },
};
const liveMandi = { ...sampleMandi, result: { ...sampleMandi.result, isSample: false, source: 'BharatData, daily mandi prices (Agmarknet)', date: '2026-12-20' } };
const sampleAqi = {
  type: 'aqi', cityDisplay: 'Delhi',
  result: { found: true, isSample: true, source: 'SAMPLE data (demo only)', city: 'Delhi', aqi: 245, category: 'Poor', advice: 'Hawa kharab hai.', timestamp: '2026-12-01T09:00:00+05:30' },
};

test('isSmsConfigured needs all three values', () => {
  assert.equal(isSmsConfigured(buildConfig(full)), true);
  for (const missing of Object.keys(full)) {
    const env = { ...full };
    delete env[missing];
    assert.equal(isSmsConfigured(buildConfig(env)), false, missing);
  }
  assert.equal(isSmsConfigured(buildConfig({})), false);
});

test('not configured: dry run, nothing sent, fetch never called, honest result', async () => {
  logs.length = 0;
  let called = 0;
  const sender = createSmsSender({ config: buildConfig({}), fetchImpl: async () => { called += 1; }, logger });
  assert.equal(sender.configured, false);
  const result = await sender.send({ to: TO, body: 'hello' });
  assert.deepEqual(result, { sent: false, reason: 'not_configured' });
  assert.equal(called, 0);
  assert.ok(logs.some((l) => /dry-run/.test(l)));
  assert.ok(logs.every((l) => !l.includes(TO) && !l.includes('hello')), 'no numbers or text in logs');
});

test('partially configured is still a dry run', async () => {
  const sender = createSmsSender({ config: buildConfig({ TWILIO_ACCOUNT_SID: full.TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN: full.TWILIO_AUTH_TOKEN }), fetchImpl: async () => { throw new Error('must not call'); }, logger });
  assert.deepEqual(await sender.send({ to: TO, body: 'x' }), { sent: false, reason: 'not_configured' });
});

test('configured: POSTs to the Twilio Messages API with Basic auth and a form body', async () => {
  logs.length = 0;
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return { status: 201, json: async () => ({ sid: 'SMabc123', status: 'queued' }) };
  };
  const sender = createSmsSender({ config: buildConfig(signed), fetchImpl, logger });
  assert.equal(sender.configured, true);
  const result = await sender.send({ to: TO, body: 'Namaste & dhanyavaad' });
  assert.deepEqual(result, { sent: true, sid: 'SMabc123' });
  assert.equal(seen.url, `https://api.twilio.com/2010-04-01/Accounts/${full.TWILIO_ACCOUNT_SID}/Messages.json`);
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers.Authorization, `Basic ${Buffer.from(`${full.TWILIO_ACCOUNT_SID}:${full.TWILIO_AUTH_TOKEN}`).toString('base64')}`);
  const form = new URLSearchParams(seen.init.body);
  assert.equal(form.get('To'), TO);
  assert.equal(form.get('From'), full.TWILIO_FROM_NUMBER);
  assert.equal(form.get('Body'), 'Namaste & dhanyavaad');
  assert.ok(!JSON.stringify(logs).includes(full.TWILIO_AUTH_TOKEN));
});

test('HTTP error from Twilio: sent=false with a reason, never claims success', async () => {
  for (const status of [400, 401, 429, 500]) {
    const sender = createSmsSender({ config: buildConfig(signed), fetchImpl: async () => ({ status, json: async () => ({ message: 'nope' }) }), logger });
    assert.deepEqual(await sender.send({ to: TO, body: 'x' }), { sent: false, reason: `http_${status}` });
  }
});

test('network failure and timeout: sent=false, no throw, no secret in the result or logs', async () => {
  logs.length = 0;
  const down = createSmsSender({ config: buildConfig(signed), fetchImpl: async () => { throw new Error(`boom ${full.TWILIO_AUTH_TOKEN}`); }, logger });
  const r1 = await down.send({ to: TO, body: 'x' });
  assert.deepEqual(r1, { sent: false, reason: 'network_error' });

  const slow = createSmsSender({
    config: buildConfig(signed),
    timeoutMs: 20,
    logger,
    fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))),
  });
  assert.deepEqual(await slow.send({ to: TO, body: 'x' }), { sent: false, reason: 'timeout' });
  assert.ok(!JSON.stringify([r1, logs]).includes(full.TWILIO_AUTH_TOKEN));
});

test('bad recipient or empty body is rejected before any request', async () => {
  const sender = createSmsSender({ config: buildConfig(signed), fetchImpl: async () => { throw new Error('must not call'); }, logger });
  assert.deepEqual(await sender.send({ to: 'anonymous', body: 'x' }), { sent: false, reason: 'invalid_recipient' });
  assert.deepEqual(await sender.send({ to: TO, body: '  ' }), { sent: false, reason: 'empty_body' });
});

test('2xx with an unreadable body still counts as sent (Twilio accepted it)', async () => {
  const sender = createSmsSender({ config: buildConfig(signed), fetchImpl: async () => ({ status: 201, json: async () => { throw new Error('bad json'); } }), logger });
  assert.deepEqual(await sender.send({ to: TO, body: 'x' }), { sent: true });
});

test('SMS configured but PUBLIC_BASE_URL unset: NOT sent, reason reported, no fetch, no secrets/numbers logged', async () => {
  logs.length = 0;
  const config = buildConfig(full);
  assert.equal(isSmsConfigured(config), true, 'credentials alone are complete');
  assert.equal(smsBlockReason(config), 'unsigned_webhooks');
  const sender = createSmsSender({ config, fetchImpl: async () => { throw new Error('must not call'); }, logger });
  assert.equal(sender.configured, false);
  assert.equal(sender.blockReason, 'unsigned_webhooks');
  assert.deepEqual(await sender.send({ to: TO, body: 'hello' }), { sent: false, reason: 'unsigned_webhooks' });
  assert.ok(logs.some((l) => /dry-run.*unsigned_webhooks/.test(l)));
  assert.ok(logs.every((l) => !l.includes(TO) && !l.includes(full.TWILIO_AUTH_TOKEN)));
  // The default PUBLIC_BASE_URL placeholder does not count, and a blank/other ALLOW_UNSIGNED_SMS value does not open the gate.
  for (const flag of ['', '0', 'true', 'yes', 'on']) {
    assert.equal(smsBlockReason(buildConfig({ ...full, ALLOW_UNSIGNED_SMS: flag })), 'unsigned_webhooks', `ALLOW_UNSIGNED_SMS=${JSON.stringify(flag)}`);
  }
});

test('SMS configured with token AND explicit PUBLIC_BASE_URL: sends (mocked fetch)', async () => {
  let calls = 0;
  const config = buildConfig(signed);
  assert.equal(smsBlockReason(config), null);
  const sender = createSmsSender({ config, fetchImpl: async () => { calls += 1; return { status: 201, json: async () => ({ sid: 'SMok1' }) }; }, logger });
  assert.equal(sender.configured, true);
  assert.deepEqual(await sender.send({ to: TO, body: 'x' }), { sent: true, sid: 'SMok1' });
  assert.equal(calls, 1);
});

test('ALLOW_UNSIGNED_SMS=1 (unsafe, local testing) sends without PUBLIC_BASE_URL (mocked fetch)', async () => {
  let calls = 0;
  const config = buildConfig({ ...full, ALLOW_UNSIGNED_SMS: '1' });
  assert.equal(smsBlockReason(config), null);
  const sender = createSmsSender({ config, fetchImpl: async () => { calls += 1; return { status: 201, json: async () => ({ sid: 'SMok2' }) }; }, logger });
  assert.equal(sender.configured, true);
  assert.deepEqual(await sender.send({ to: TO, body: 'x' }), { sent: true, sid: 'SMok2' });
  assert.equal(calls, 1);
  // The switch cannot conjure credentials.
  assert.equal(smsBlockReason(buildConfig({ ALLOW_UNSIGNED_SMS: '1' })), 'not_configured');
});

test('summary: SAMPLE mandi answer is labelled SAMPLE, has the data date and source', () => {
  const text = buildSummary(sampleMandi);
  assert.match(text, /SAMPLE DATA/);
  assert.match(text, /1 December 2026/);
  assert.match(text, /gehun ka bhaav, Meerut, Uttar Pradesh/);
  assert.match(text, /Rs 2450 prati quintal/);
  assert.match(text, /Source: SAMPLE data \(demo only\)/);
});

test('summary: live answers carry no SAMPLE label but keep date and source', () => {
  const text = buildSummary(liveMandi);
  assert.doesNotMatch(text, /SAMPLE/);
  assert.match(text, /20 December 2026/);
  assert.match(text, /BharatData/);
});

test('summary: a place is said once when the state repeats the mandi ("Delhi", not "Delhi, Delhi"); other places keep their state', () => {
  const delhi = buildSummary({ ...sampleMandi, cropHindi: 'pyaaz', cityDisplay: 'Delhi', result: { ...sampleMandi.result, mandi: 'Delhi', state: 'Delhi' } });
  assert.match(delhi, /pyaaz ka bhaav, Delhi, data date 1 December 2026\./);
  assert.doesNotMatch(delhi, /Delhi, Delhi/);
  const azadpur = buildSummary({ ...sampleMandi, result: { ...sampleMandi.result, mandi: 'Azadpur, Delhi', state: 'Delhi' } });
  assert.match(azadpur, /ka bhaav, Azadpur, Delhi, data date/);
  assert.doesNotMatch(azadpur, /Delhi, Delhi/);
  assert.match(buildSummary(sampleMandi), /gehun ka bhaav, Meerut, Uttar Pradesh, data date/, 'unchanged when the state adds information');
});

test('summary: with no mandi or state the place falls back to the name the caller used', () => {
  const text = buildSummary({ ...sampleMandi, cityDisplay: 'Meerut', result: { ...sampleMandi.result, mandi: undefined, state: undefined } });
  assert.match(text, /ka bhaav, Meerut, data date/);
});

test('summary: AQI (SAMPLE) and booking, in Hinglish', () => {
  const aqi = buildSummary(sampleAqi);
  assert.match(aqi, /SAMPLE DATA/);
  assert.match(aqi, /Delhi ka AQI 245 \(Poor\), data date 1 December 2026, 09:00 baje/);
  const booking = buildSummary({ type: 'booking', slot: 'evening' });
  assert.match(booking, /shaam ke liye note/);
  assert.match(booking, /asli callback abhi nahi hoga/);
});

test('summary: nothing for not-found, unknown types or bad slots (never invents values)', () => {
  assert.equal(buildSummary({ type: 'mandi', result: { found: false } }), '');
  assert.equal(buildSummary({ type: 'booking', slot: 'midnight' }), '');
  assert.equal(buildSummary({ type: 'weather' }), '');
  assert.equal(buildSummary(null), '');
});
