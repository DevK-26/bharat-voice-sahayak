import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-helpers/app.js';
import { checkBasicAuth, parseBasicAuth, clientIp } from '../src/security.js';
import { buildConfig, dashboardAuthMode } from '../src/config.js';

const CREDS = { DASHBOARD_USER: 'dashadmin', DASHBOARD_PASSWORD: 'p@ss:w0rd/with:colons' };
const basic = (user, pass) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
const PROTECTED = ['/dashboard', '/api/stats', '/api/bookings.csv'];

test('parseBasicAuth: valid, password containing colons, malformed and non-Basic headers', () => {
  assert.deepEqual(parseBasicAuth(basic('a', 'b:c')), { user: 'a', password: 'b:c' });
  assert.deepEqual(parseBasicAuth(`basic ${Buffer.from('a:b').toString('base64')}`), { user: 'a', password: 'b' }, 'scheme is case-insensitive');
  for (const bad of [undefined, null, '', 'Basic', 'Basic !!!', 'Bearer abc', `Basic ${Buffer.from('nocolon').toString('base64')}`]) {
    assert.equal(parseBasicAuth(bad), null, String(bad));
  }
});

test('checkBasicAuth: right pair passes; wrong user, wrong password, empty, prefix/suffix variants fail', () => {
  const u = 'dashadmin';
  const p = 'secret-pass';
  assert.equal(checkBasicAuth(basic(u, p), u, p), true);
  for (const [user, pass] of [['dashadmin', 'wrong'], ['other', p], ['', ''], ['dashadmin', 'secret-pas'], ['dashadmin', `${p}x`], ['DASHADMIN', p]]) {
    assert.equal(checkBasicAuth(basic(user, pass), u, p), false, `${user}:${pass}`);
  }
  assert.equal(checkBasicAuth(undefined, u, p), false);
});

test('dashboardAuthMode: enabled / disabled / misconfigured', () => {
  assert.equal(dashboardAuthMode(buildConfig({})), 'disabled');
  assert.equal(dashboardAuthMode(buildConfig(CREDS)), 'enabled');
  assert.equal(dashboardAuthMode(buildConfig({ DASHBOARD_USER: 'x' })), 'misconfigured');
  assert.equal(dashboardAuthMode(buildConfig({ DASHBOARD_PASSWORD: 'x' })), 'misconfigured');
  assert.equal(dashboardAuthMode(buildConfig({ DASHBOARD_USER: '  ', DASHBOARD_PASSWORD: '' })), 'disabled', 'blank values count as unset');
});

test('credentials are non-enumerable on the config object', () => {
  const c = buildConfig(CREDS);
  assert.ok(!JSON.stringify(c).includes('dashadmin') && !JSON.stringify(c).includes('p@ss'));
  assert.ok(!Object.keys(c).some((k) => /password|user/i.test(k)));
});

test('enabled: every protected route answers 401 + WWW-Authenticate without credentials', async () => {
  const app = await startApp({ env: CREDS });
  try {
    for (const path of PROTECTED) {
      const res = await fetch(`${app.base}${path}`);
      assert.equal(res.status, 401, path);
      assert.match(res.headers.get('www-authenticate'), /^Basic realm="[^"]+"/, path);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      const text = await res.text();
      assert.ok(!/SAMPLE data warning|"totals"|time_utc/.test(text), 'no data in the 401 body');
    }
    // API gets JSON, the dashboard gets a friendly page
    assert.deepEqual(await (await fetch(`${app.base}/api/stats`)).json(), { error: 'unauthorized' });
    assert.match(await (await fetch(`${app.base}/dashboard`)).text(), /Sign in required/);
  } finally {
    await app.stop();
  }
});

test('enabled: wrong user, wrong password and a malformed header are 401; the right pair is served', async () => {
  const app = await startApp({ env: CREDS });
  try {
    for (const path of PROTECTED) {
      for (const header of [basic('dashadmin', 'nope'), basic('nope', CREDS.DASHBOARD_PASSWORD), basic('', ''), 'Basic %%%', 'Bearer abc']) {
        const res = await fetch(`${app.base}${path}`, { headers: { Authorization: header } });
        assert.equal(res.status, 401, `${path} ${header}`);
        assert.ok(res.headers.get('www-authenticate'));
      }
      const ok = await fetch(`${app.base}${path}`, { headers: { Authorization: basic(CREDS.DASHBOARD_USER, CREDS.DASHBOARD_PASSWORD) } });
      assert.equal(ok.status, 200, path);
    }
  } finally {
    await app.stop();
  }
});

test('enabled: failed attempts are logged (route, reason, never the credentials); /health and webhooks need no password', async () => {
  const app = await startApp({ env: CREDS });
  try {
    await fetch(`${app.base}/api/stats`);
    await fetch(`${app.base}/api/stats`, { headers: { Authorization: basic('dashadmin', 'guess-123') } });
    const failed = app.logs.filter((l) => l.event === 'auth_failed');
    assert.deepEqual(failed.map((l) => l.reason), ['missing_credentials', 'bad_credentials']);
    const all = JSON.stringify(app.logs);
    assert.ok(!all.includes('guess-123') && !all.includes(CREDS.DASHBOARD_PASSWORD) && !all.includes(Buffer.from('dashadmin:guess-123').toString('base64')));
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
    assert.equal((await app.post('/voice', { From: '+919876543210' })).status, 200);
    assert.equal(app.logs.some((l) => l.event === 'dashboard_auth_disabled'), false, 'no "disabled" warning when auth is on');
  } finally {
    await app.stop();
  }
});

test('disabled: routes are open, and a clear warning is logged at start-up and on first use', async () => {
  const app = await startApp();
  try {
    assert.equal(app.logs.filter((l) => l.event === 'dashboard_auth_disabled').length, 1);
    for (const path of PROTECTED) assert.equal((await fetch(`${app.base}${path}`)).status, 200, path);
    const warns = app.logs.filter((l) => l.event === 'dashboard_auth_disabled');
    assert.equal(warns.length, 2);
    assert.equal(warns[0].level, 'warn');
    assert.match(warns[0].msg, /DASHBOARD_USER/);
  } finally {
    await app.stop();
  }
});

test('misconfigured (only one variable set): fails closed with 503, never silently open', async () => {
  for (const env of [{ DASHBOARD_USER: 'dashadmin' }, { DASHBOARD_PASSWORD: 'x' }]) {
    const app = await startApp({ env });
    try {
      assert.ok(app.logs.some((l) => l.event === 'dashboard_auth_misconfigured' && l.level === 'error'));
      for (const path of PROTECTED) {
        const res = await fetch(`${app.base}${path}`);
        assert.equal(res.status, 503, path);
        assert.ok(!res.headers.get('www-authenticate'));
      }
      assert.equal((await fetch(`${app.base}/health`)).status, 200);
    } finally {
      await app.stop();
    }
  }
});

test('clientIp: socket address by default; X-Forwarded-For only with trusted hops, taken from the right', () => {
  const req = (xff) => ({ socket: { remoteAddress: '10.0.0.9' }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });
  assert.equal(clientIp(req('1.2.3.4'), 0), '10.0.0.9', 'ignored when no proxy is trusted');
  assert.equal(clientIp(req('1.2.3.4'), 1), '1.2.3.4');
  assert.equal(clientIp(req('6.6.6.6, 1.2.3.4'), 1), '1.2.3.4', 'a client-supplied leading entry cannot override the proxy-appended one');
  assert.equal(clientIp(req('6.6.6.6, 5.5.5.5, 1.2.3.4'), 2), '5.5.5.5');
  assert.equal(clientIp(req(undefined), 1), '10.0.0.9', 'falls back to the socket');
  assert.equal(clientIp(req('1.2.3.4'), 3), '10.0.0.9', 'fewer entries than hops falls back');
});
