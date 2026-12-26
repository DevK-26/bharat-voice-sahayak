import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-helpers/app.js';
import { createRateLimiter } from '../src/ratelimit.js';
import { buildConfig } from '../src/config.js';

test('token bucket: burst allowed, then blocked with a retry-after, then refills over time', () => {
  let t = 0;
  const lim = createRateLimiter({ burst: 3, perSec: 1, now: () => t });
  assert.deepEqual([lim.take('a').allowed, lim.take('a').allowed, lim.take('a').allowed], [true, true, true]);
  const blocked = lim.take('a');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSec, 1);
  t += 1000;
  assert.equal(lim.take('a').allowed, true, 'one token refilled after 1 s');
  assert.equal(lim.take('a').allowed, false);
  t += 60_000;
  assert.equal(lim.take('a').remaining, 2, 'refill is capped at the burst size');
});

test('token bucket: keys are independent and memory stays bounded', () => {
  let t = 0;
  const lim = createRateLimiter({ burst: 1, perSec: 0.5, now: () => t, maxKeys: 50 });
  assert.equal(lim.take('a').allowed, true);
  assert.equal(lim.take('a').allowed, false);
  assert.equal(lim.take('b').allowed, true, 'another IP is unaffected');
  assert.equal(lim.take('a').retryAfterSec, 2, 'half a token per second -> 2 s');
  for (let i = 0; i < 500; i++) lim.take(`ip-${i}`);
  assert.ok(lim.size <= 51, `table size ${lim.size}`);
});

test('config: defaults, env overrides, invalid values fall back, RATE_LIMIT=off', () => {
  const d = buildConfig({}).rateLimit;
  assert.deepEqual([d.enabled, d.webhook.burst, d.webhook.perSec, d.api.burst, d.api.perSec], [true, 120, 30, 60, 2]);
  const c = buildConfig({ RATE_LIMIT_WEBHOOK_BURST: '5', RATE_LIMIT_WEBHOOK_PER_SEC: '0.5', RATE_LIMIT_API_BURST: 'abc', RATE_LIMIT_API_PER_SEC: '-3' }).rateLimit;
  assert.deepEqual([c.webhook.burst, c.webhook.perSec, c.api.burst, c.api.perSec], [5, 0.5, 60, 2]);
  assert.equal(buildConfig({ RATE_LIMIT: 'off' }).rateLimit.enabled, false);
  assert.equal(buildConfig({ TRUST_PROXY: '1' }).trustProxy, 1);
  assert.equal(buildConfig({ TRUST_PROXY: 'lots' }).trustProxy, 0);
});

const tight = { RATE_LIMIT_WEBHOOK_BURST: '3', RATE_LIMIT_WEBHOOK_PER_SEC: '0.001', RATE_LIMIT_API_BURST: '2', RATE_LIMIT_API_PER_SEC: '0.001' };

test('webhook over the limit: 429 with Retry-After and a valid TwiML apology (not JSON), logged', async () => {
  const app = await startApp({ env: tight });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await app.post('/voice', { From: '+919876543210' })).status, 200);
    const res = await app.post('/voice', { From: '+919876543210' });
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get('retry-after')) >= 1);
    assert.match(res.headers.get('content-type'), /text\/xml/);
    const xml = await res.text();
    assert.match(xml, /<Say[^>]*>[^<]*bahut zyada calls/);
    assert.match(xml, /<Hangup\s*\/>/);
    assert.ok(app.logs.some((l) => l.event === 'rate_limited' && l.route === 'voice'));
    assert.equal(app.logs.filter((l) => l.event === 'request').at(-1).outcome, 'rate_limited');
  } finally {
    await app.stop();
  }
});

test('API and dashboard have their own bucket: JSON 429 for the API, a friendly page for the dashboard', async () => {
  const app = await startApp({ env: tight });
  try {
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 200);
    assert.equal((await fetch(`${app.base}/dashboard`)).status, 200);
    const api = await fetch(`${app.base}/api/stats`);
    assert.equal(api.status, 429);
    assert.match(api.headers.get('content-type'), /application\/json/);
    const body = await api.json();
    assert.equal(body.error, 'rate_limited');
    assert.ok(body.retryAfterSec >= 1);
    assert.ok(api.headers.get('retry-after'));
    const page = await fetch(`${app.base}/dashboard`);
    assert.equal(page.status, 429);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(await page.text(), /Too many requests/);
    // the webhook bucket is untouched by dashboard traffic
    assert.equal((await app.post('/voice', { From: '+919876543210' })).status, 200);
  } finally {
    await app.stop();
  }
});

test('/health is exempt so uptime monitors are never throttled', async () => {
  const app = await startApp({ env: tight });
  try {
    for (let i = 0; i < 30; i++) assert.equal((await fetch(`${app.base}/health`)).status, 200);
    assert.equal((await fetch(`${app.base}/health`, { method: 'HEAD' })).status, 200);
  } finally {
    await app.stop();
  }
});

test('limits are per client IP: with a trusted proxy, different X-Forwarded-For addresses have separate buckets', async () => {
  const app = await startApp({ env: { ...tight, TRUST_PROXY: '1' } });
  try {
    const hit = (ip) => fetch(`${app.base}/api/stats`, { headers: { 'X-Forwarded-For': ip } });
    assert.equal((await hit('1.1.1.1')).status, 200);
    assert.equal((await hit('1.1.1.1')).status, 200);
    assert.equal((await hit('1.1.1.1')).status, 429);
    assert.equal((await hit('2.2.2.2')).status, 200, 'another client is not affected');
    // spoofing a leading entry does not escape the bucket: the proxy-appended (right-most) entry counts
    assert.equal((await hit('9.9.9.9, 1.1.1.1')).status, 429);
  } finally {
    await app.stop();
  }
});

test('without a trusted proxy X-Forwarded-For is ignored, so it cannot be used to dodge the limit', async () => {
  const app = await startApp({ env: tight });
  try {
    const hit = (ip) => fetch(`${app.base}/api/stats`, { headers: { 'X-Forwarded-For': ip } });
    assert.equal((await hit('1.1.1.1')).status, 200);
    assert.equal((await hit('2.2.2.2')).status, 200);
    assert.equal((await hit('3.3.3.3')).status, 429);
  } finally {
    await app.stop();
  }
});

test('RATE_LIMIT=off disables limiting (and says so in the log)', async () => {
  const app = await startApp({ env: { ...tight, RATE_LIMIT: 'off' } });
  try {
    for (let i = 0; i < 10; i++) assert.equal((await fetch(`${app.base}/api/stats`)).status, 200);
    assert.ok(app.logs.some((l) => l.event === 'rate_limit_disabled'));
  } finally {
    await app.stop();
  }
});

test('the injected clock refills buckets inside the server', async () => {
  let now = 0;
  const app = await startApp({ env: tight, limiterNow: () => now });
  try {
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 200);
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 200);
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 429);
    now += 2_000_000; // plenty at 0.001 tokens/s
    assert.equal((await fetch(`${app.base}/api/stats`)).status, 200);
  } finally {
    await app.stop();
  }
});
