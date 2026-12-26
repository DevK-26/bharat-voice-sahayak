import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-helpers/app.js';
import { renderDashboard, renderErrorPage } from '../src/dashboard.js';

const browser = { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
const boom = () => { throw new Error('boom: /home/secret/path stack detail'); };

test('browser 404: a friendly HTML page with a way back; API/curl clients still get JSON', async () => {
  const app = await startApp();
  try {
    const res = await fetch(`${app.base}/nope`, { headers: browser });
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const html = await res.text();
    assert.match(html, /<!doctype html>/);
    assert.match(html, /<h1>Page not found<\/h1>/);
    assert.match(html, /href="\/dashboard"/);
    assert.match(html, /<html lang="en">/);
    assert.doesNotMatch(html, /https?:\/\/|<script/);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    // same path without a browser Accept header -> JSON, as before
    const api = await fetch(`${app.base}/nope`);
    assert.deepEqual(await api.json(), { error: 'not_found' });
    // /api/* is always JSON, even for a browser
    const apiBrowser = await fetch(`${app.base}/api/nope`, { headers: browser });
    assert.match(apiBrowser.headers.get('content-type'), /application\/json/);
  } finally {
    await app.stop();
  }
});

test('error pages escape their text (a hostile message cannot inject markup)', () => {
  const html = renderErrorPage({ nonce: 'n"><script>x</script>', status: '404"><b>', title: '<img src=x onerror=1>', message: '<script>alert(1)</script>' });
  assert.doesNotMatch(html, /<script>|<img|<b>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('browser 500 on a page route: friendly HTML with no internals; the server keeps serving', async () => {
  const app = await startApp({ limiterNow: boom }); // forces an unexpected error inside the request pipeline
  try {
    const res = await fetch(`${app.base}/dashboard`, { headers: browser });
    assert.equal(res.status, 500);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const html = await res.text();
    assert.match(html, /<h1>Something went wrong<\/h1>/);
    assert.doesNotMatch(html, /boom|secret|stack|Error:/);
    assert.equal((await fetch(`${app.base}/health`)).status, 200);
    const line = app.logs.filter((l) => l.event === 'request').find((l) => l.route === 'dashboard');
    assert.equal(line.status, 500);
    assert.equal(line.error, 'unhandled');
    assert.ok(!JSON.stringify(app.logs).includes('secret/path'), 'the error message is not logged');
  } finally {
    await app.stop();
  }
});

test('API 500 stays generic JSON', async () => {
  const app = await startApp({ limiterNow: boom });
  try {
    const res = await fetch(`${app.base}/api/stats`, { headers: browser });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'internal_error' });
  } finally {
    await app.stop();
  }
});

test('CATCH-ALL: whatever breaks inside a webhook, Twilio still gets 200 + valid TwiML (Hinglish apology + hangup)', async () => {
  const app = await startApp({ limiterNow: boom });
  try {
    for (const p of ['/voice', '/voice/respond?step=await_intent', '/voice/status']) {
      const res = await app.post(p, { From: '+919876543210', SpeechResult: 'gehun' });
      assert.equal(res.status, 200, p);
      assert.match(res.headers.get('content-type'), /text\/xml/);
      const xml = await res.text();
      assert.match(xml, /^<\?xml[^>]*\?><Response><Say[^>]*>Maaf kijiye, kuch gadbad ho gayi\./);
      assert.match(xml, /<Hangup\s*\/><\/Response>$/);
      assert.doesNotMatch(xml, /boom|secret|stack/);
    }
    // the apology follows the language the call already chose
    const en = await (await app.post('/voice/respond?step=await_intent&lang=english', {})).text();
    assert.match(en, /language="en-IN"/);
    assert.match(en, /Sorry, something went wrong/);
    const hi = await (await app.post('/voice/respond?step=await_intent&lang=hindi', {})).text();
    assert.match(hi, /माफ़ कीजिए, कुछ गड़बड़ हो गई/);
    assert.ok(app.logs.filter((l) => l.event === 'request' && l.route === 'voice').every((l) => l.error === 'unhandled'));
  } finally {
    await app.stop();
  }
});

test('a crash inside a conversation turn also speaks the apology (and logs an error outcome)', async () => {
  const dataClient = { getMandiPrice: async () => { throw new Error('upstream down'); }, getAqi: async () => { throw new Error('x'); } };
  const app = await startApp({ dataClient });
  try {
    const res = await app.post('/voice/respond?step=await_intent&lang=english', { From: '+919876543210', SpeechResult: 'Meerut gehun' });
    assert.equal(res.status, 200);
    const xml = await res.text();
    assert.match(xml, /Sorry, something went wrong/);
    assert.match(xml, /<Hangup/);
    await app.server.idle();
    assert.equal((await app.stats()).recentCalls[0].outcome, 'error');
    assert.equal(app.logs.filter((l) => l.event === 'request' && l.route === 'voice_respond').at(-1).outcome, 'error');
  } finally {
    await app.stop();
  }
});

// ---- dashboard accessibility (static checks on the served HTML) ----------------------------------

test('dashboard HTML: landmarks, skip link, labelled sections, live status region, focus styles, meter labels', async () => {
  const html = renderDashboard('abc');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<a class="skip" href="#main">/);
  assert.match(html, /<header>[\s\S]*<h1>[\s\S]*<\/header>\s*<main id="main">/);
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  const sections = [...html.matchAll(/<section aria-labelledby="([\w-]+)">\s*<h2 id="([\w-]+)">/g)];
  assert.ok(sections.length >= 6, `sections: ${sections.length}`);
  for (const [, ref, id] of sections) assert.equal(ref, id, 'aria-labelledby points at its heading');
  assert.match(html, /<p id="status" role="status" aria-live="polite">/);
  assert.match(html, /<dl class="tiles">/);
  assert.match(html, /:focus-visible\{outline:3px solid/);
  assert.match(html, /prefers-color-scheme:dark/);
  for (const m of html.matchAll(/<meter\b[^>]*>/g)) assert.match(m[0], /aria-label="[^"]+"/);
  // scrollable table regions are keyboard reachable and named
  for (const m of html.matchAll(/<div class="wrap"[^>]*>/g)) {
    assert.match(m[0], /role="region"/);
    assert.match(m[0], /aria-label="[^"]+"/);
    assert.match(m[0], /tabindex="0"/);
  }
  assert.doesNotMatch(html, /tabindex="[1-9]/, 'no positive tabindex');
  // ids are unique
  const ids = [...html.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  // every id the script writes to exists in the markup
  const { DASHBOARD_SCRIPT } = await import('../src/dashboard.js');
  for (const m of DASHBOARD_SCRIPT.matchAll(/(?:setText|\$|fill)\('([\w-]+)'/g)) assert.ok(ids.includes(m[1]), `script targets missing id ${m[1]}`);
  // tables are built with caption + thead + scope="col"
  assert.match(DASHBOARD_SCRIPT, /createElement\('caption'\)/);
  assert.match(DASHBOARD_SCRIPT, /createElement\('thead'\)/);
  assert.match(DASHBOARD_SCRIPT, /setAttribute\('scope', 'col'\)/);
});

test('dashboard links to the CSV export and shows the analytics sections', () => {
  const html = renderDashboard('abc');
  assert.match(html, /href="\/api\/bookings\.csv" download/);
  for (const id of ['days', 'intents', 'outcomes', 'calls', 'bookings', 't-share', 'm-share', 'window-note']) assert.match(html, new RegExp(`id="${id}"`), id);
});
