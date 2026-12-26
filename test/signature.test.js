import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-helpers/app.js';
import { safeEqual, twilioSignature, validateTwilioSignature } from '../src/security.js';
import { buildConfig, signatureEnforced } from '../src/config.js';

// Known vector: the worked example in Twilio's webhook-security documentation (as I recall it; I could not fetch the
// page in this environment). The same value was reproduced independently with `openssl dgst -sha1 -hmac` over the
// hand-built string, so it is not just this implementation agreeing with itself.
const VECTOR = {
  token: '12345',
  url: 'https://mycompany.com/myapp.php?foo=1&bar=2',
  params: { CallSid: 'CA1234567890ABCDE', Caller: '+14158675310', Digits: '1234', From: '+14158675310', To: '+18005551212' },
  signature: 'GvWf1cFY/Q7PnoempGyD5oXAezc=',
};

test('known vector: HMAC-SHA1 over URL + sorted key/value pairs matches the documented signature', () => {
  assert.equal(twilioSignature(VECTOR.token, VECTOR.url, VECTOR.params), VECTOR.signature);
  // parameter order must not matter
  const shuffled = Object.fromEntries(Object.entries(VECTOR.params).reverse());
  assert.equal(twilioSignature(VECTOR.token, VECTOR.url, shuffled), VECTOR.signature);
  assert.equal(twilioSignature(VECTOR.token, VECTOR.url, new URLSearchParams(VECTOR.params)), VECTOR.signature);
});

test('validateTwilioSignature: genuine passes; tampered param, URL or token fails; missing/empty header fails', () => {
  const base = { authToken: VECTOR.token, url: VECTOR.url, params: VECTOR.params, header: VECTOR.signature };
  assert.equal(validateTwilioSignature(base), true);
  assert.equal(validateTwilioSignature({ ...base, params: { ...VECTOR.params, Digits: '9999' } }), false, 'tampered value');
  assert.equal(validateTwilioSignature({ ...base, params: { ...VECTOR.params, Extra: 'x' } }), false, 'added param');
  assert.equal(validateTwilioSignature({ ...base, url: 'https://evil.example/myapp.php?foo=1&bar=2' }), false, 'different URL');
  assert.equal(validateTwilioSignature({ ...base, authToken: 'other' }), false, 'wrong token');
  assert.equal(validateTwilioSignature({ ...base, header: undefined }), false, 'missing header');
  assert.equal(validateTwilioSignature({ ...base, header: '' }), false, 'empty header');
  assert.equal(validateTwilioSignature({ ...base, header: 'short' }), false, 'wrong length is a plain mismatch, not a throw');
  assert.equal(validateTwilioSignature({ ...base, authToken: '' }), false, 'no token never validates');
});

test('repeated parameter names are included, values sorted', () => {
  const a = twilioSignature('t', 'https://h/p', new URLSearchParams('a=2&a=1&b=3'));
  assert.equal(a, twilioSignature('t', 'https://h/p', new URLSearchParams('b=3&a=1&a=2')));
  assert.equal(a, twilioSignature('t', 'https://h/p', { a: ['1', '2'], b: '3' }));
  assert.notEqual(a, twilioSignature('t', 'https://h/p', new URLSearchParams('a=1&b=3')));
});

test('safeEqual is true only for identical strings and never throws on length differences', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
  assert.equal(safeEqual(undefined, ''), true, 'null-ish values compare as empty strings');
});

test('enforcement needs BOTH TWILIO_AUTH_TOKEN and an explicit PUBLIC_BASE_URL', () => {
  assert.equal(signatureEnforced(buildConfig({})), false);
  assert.equal(signatureEnforced(buildConfig({ TWILIO_AUTH_TOKEN: 't' })), false, 'default base URL is a placeholder');
  assert.equal(signatureEnforced(buildConfig({ PUBLIC_BASE_URL: 'https://x.test' })), false);
  assert.equal(signatureEnforced(buildConfig({ TWILIO_AUTH_TOKEN: 't', PUBLIC_BASE_URL: 'https://x.test' })), true);
});

// ---- over HTTP ---------------------------------------------------------------------------------

const enforced = { TWILIO_AUTH_TOKEN: 'tok-secret-123', PUBLIC_BASE_URL: 'https://voice.example.test' };
const rawPost = (app, path, body, headers = {}) =>
  fetch(`${app.base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body });
const sign = (path, body) => twilioSignature(enforced.TWILIO_AUTH_TOKEN, `${enforced.PUBLIC_BASE_URL}${path}`, new URLSearchParams(body));

test('enforced: a correctly signed webhook (with a query string and params) is served', async () => {
  const app = await startApp({ env: enforced });
  try {
    const path = '/voice/respond?step=await_intent&retries=0';
    const body = 'Digits=2&From=%2B919876543210';
    const res = await rawPost(app, path, body, { 'X-Twilio-Signature': sign(path, body) });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<Gather/);
    const greet = await rawPost(app, '/voice', 'From=%2B919876543210', { 'X-Twilio-Signature': sign('/voice', 'From=%2B919876543210') });
    assert.equal(greet.status, 200);
  } finally {
    await app.stop();
  }
});

test('enforced: tampered param, tampered query, missing header and garbage header are all 403 and logged without the secret', async () => {
  const app = await startApp({ env: enforced });
  try {
    const path = '/voice/respond?step=await_intent&retries=0';
    const body = 'Digits=2';
    const good = sign(path, body);
    const cases = [
      ['tampered param', path, 'Digits=1', good],
      ['tampered query', '/voice/respond?step=await_city&retries=0', body, good],
      ['missing header', path, body, undefined],
      ['garbage header', path, body, 'not-a-signature'],
    ];
    for (const [label, p, b, header] of cases) {
      const res = await rawPost(app, p, b, header ? { 'X-Twilio-Signature': header } : {});
      assert.equal(res.status, 403, label);
      assert.deepEqual(await res.json(), { error: 'invalid_signature' }, label);
    }
    const rejected = app.logs.filter((l) => l.event === 'signature_rejected');
    assert.equal(rejected.length, 4);
    assert.deepEqual(rejected.map((l) => l.reason), ['mismatch', 'mismatch', 'missing_header', 'mismatch']);
    assert.ok(!JSON.stringify(app.logs).includes(enforced.TWILIO_AUTH_TOKEN), 'token never logged');
    assert.ok(!JSON.stringify(app.logs).includes(good), 'valid signature value never logged');
    // nothing from the rejected requests reached the store
    assert.equal((await app.stats()).totals.turnsLogged, 0);
  } finally {
    await app.stop();
  }
});

test('enforced: /voice/status is protected too, but /health and the dashboard routes are not signature-gated', async () => {
  const app = await startApp({ env: enforced });
  try {
    assert.equal((await rawPost(app, '/voice/status', 'CallStatus=completed')).status, 403);
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
    assert.equal((await fetch(`${app.base}/dashboard`)).status, 200);
  } finally {
    await app.stop();
  }
});

test('disabled (no token): requests are allowed and a clear warning is logged at start-up and on the first webhook', async () => {
  const app = await startApp();
  try {
    assert.equal(app.logs.filter((l) => l.event === 'signature_validation_disabled').length, 1, 'start-up warning');
    const res = await rawPost(app, '/voice', 'From=%2B919876543210');
    assert.equal(res.status, 200);
    await rawPost(app, '/voice', 'From=%2B919876543210');
    const warns = app.logs.filter((l) => l.event === 'signature_validation_disabled');
    assert.equal(warns.length, 2, 'one more on the first webhook, not on every request');
    assert.equal(warns[0].level, 'warn');
    assert.match(warns[0].msg, /NOT authenticated/);
  } finally {
    await app.stop();
  }
});

test('disabled (token set but PUBLIC_BASE_URL not explicit): allowed with a warning, never a guess at the URL', async () => {
  const app = await startApp({ env: { TWILIO_AUTH_TOKEN: 'tok', PUBLIC_BASE_URL: '' } });
  try {
    assert.ok(app.logs.some((l) => l.event === 'signature_validation_disabled'));
    assert.equal((await rawPost(app, '/voice', 'From=%2B919876543210')).status, 200);
  } finally {
    await app.stop();
  }
});

test('enforced: a request signed for a different public URL is rejected (misconfigured PUBLIC_BASE_URL fails closed)', async () => {
  const app = await startApp({ env: enforced });
  try {
    const sig = twilioSignature(enforced.TWILIO_AUTH_TOKEN, 'https://other-host.example/voice', new URLSearchParams('From=%2B919876543210'));
    assert.equal((await rawPost(app, '/voice', 'From=%2B919876543210', { 'X-Twilio-Signature': sig })).status, 403);
  } finally {
    await app.stop();
  }
});
