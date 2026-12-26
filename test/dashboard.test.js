import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { DASHBOARD_SCRIPT, renderDashboard } from '../src/dashboard.js';
import { startApp } from '../test-helpers/app.js';

const FROM = '+919876543210';
const noSms = { configured: false, send: async () => ({ sent: false, reason: 'not_configured' }) };

test('GET /dashboard: self-contained HTML, SAMPLE warning, strict CSP, no external assets', async () => {
  const app = await startApp({ smsSender: noSms });
  try {
    const res = await fetch(`${app.base}/dashboard`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const html = await res.text();
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /SAMPLE data warning/);
    assert.match(html, /\/api\/stats/);

    const csp = res.headers.get('content-security-policy');
    const nonce = /nonce-([\w-]+)/.exec(csp)[1];
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /connect-src 'self'/);
    assert.ok(html.includes(`<script nonce="${nonce}">`) && html.includes(`<style nonce="${nonce}">`));
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);

    // self-contained: no remote URLs, no external script/style/img references, no inline style attributes/handlers
    assert.doesNotMatch(html, /https?:\/\//);
    assert.doesNotMatch(html, /<script[^>]*\ssrc=|<link\b|<img\b|<iframe\b|@import|url\(/i);
    assert.doesNotMatch(html, /\sstyle=|\son\w+=/i);

    // a fresh nonce per response
    const again = await fetch(`${app.base}/dashboard`);
    assert.notEqual(/nonce-([\w-]+)/.exec(again.headers.get('content-security-policy'))[1], nonce);
  } finally {
    await app.stop();
  }
});

test('dashboard script never uses HTML-injecting APIs', () => {
  assert.doesNotMatch(DASHBOARD_SCRIPT, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setTimeout\(\s*['"`]/);
});

test('GET /api/stats: empty store', async () => {
  const app = await startApp({ smsSender: noSms });
  try {
    const res = await fetch(`${app.base}/api/stats`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    const s = await res.json();
    assert.equal(s.avgLatencyMs, null);
    assert.deepEqual(s.totals, { calls: 0, turnsLogged: 0, uniqueCallers: 0, returningCallers: 0, bookings: 0 });
    assert.deepEqual(s.dataSources, { sample: 0, live: 0 });
    assert.deepEqual(s.recentCalls, []);
    assert.deepEqual(s.recentBookings, []);
    assert.equal(s.storage.mode, 'memory');
  } finally {
    await app.stop();
  }
});

test('GET /api/stats reflects calls, bookings, outcomes and sample-vs-live counts', async () => {
  const live = {
    getMandiPrice: async () => ({ found: true, isSample: false, source: 'BharatData', crop: 'Wheat', mandi: 'Meerut', state: 'UP', minPrice: 1, maxPrice: 3, modalPrice: 2, date: '2026-12-20' }),
    getAqi: async () => ({ found: true, isSample: true, source: 'SAMPLE data (demo only)', city: 'Delhi', aqi: 245, category: 'Poor', advice: 'x', timestamp: '2026-12-01' }),
  };
  const app = await startApp({ smsSender: noSms, dataClient: live });
  try {
    const g = await app.turn('/voice', { From: FROM });
    await app.turn(g.next, { From: FROM, SpeechResult: 'Meerut gehun' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'Delhi AQI' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'subah callback' });
    const s = await app.stats();
    assert.deepEqual(s.dataSources, { sample: 1, live: 1 });
    assert.equal(s.totals.calls, 1);
    assert.equal(s.totals.bookings, 1);
    assert.equal(s.outcomes.answered, 2);
    assert.equal(s.outcomes.booked, 1);
    assert.equal(s.recentCalls.length, 4);
    assert.equal(s.recentCalls[0].intent, 'booking', 'newest first');
  } finally {
    await app.stop();
  }
});

test('GET /health returns JSON status with no secrets', async () => {
  const app = await startApp({ env: { TWILIO_AUTH_TOKEN: 'tok-secret', TWILIO_ACCOUNT_SID: 'ACsecret', TWILIO_FROM_NUMBER: '+15005550006' } });
  try {
    const res = await fetch(`${app.base}/health`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(JSON.parse(text).ok, true);
    assert.ok(!/tok-secret|ACsecret|5005550006/.test(text));
  } finally {
    await app.stop();
  }
});

// ---- run the page's own script against a minimal fake DOM -------------------------------------

function makeDom() {
  const byId = new Map();
  const make = (tag) => {
    let text = '';
    const el = {
      tag, children: [], className: '', attrs: {},
      appendChild(c) { this.children.push(c); return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      get textContent() { return text; },
      set textContent(v) { text = String(v); this.children = []; },
    };
    // Any attempt to inject markup is a test failure.
    for (const bad of ['innerHTML', 'outerHTML']) {
      Object.defineProperty(el, bad, { set() { throw new Error(`${bad} used`); }, get() { return ''; } });
    }
    el.insertAdjacentHTML = () => { throw new Error('insertAdjacentHTML used'); };
    return el;
  };
  return {
    byId,
    document: {
      getElementById(id) { if (!byId.has(id)) byId.set(id, make('div')); return byId.get(id); },
      createElement: make,
      write() { throw new Error('document.write used'); },
    },
  };
}

const allText = (el) => [el.textContent, ...el.children.map(allText)].join('|');
const allTags = (el) => [el.tag, ...el.children.flatMap(allTags)];

test('page script renders hostile strings as text only (XSS-safe) and shows SAMPLE tags', () => {
  const { document, byId } = makeDom();
  const evil = '<img src=x onerror=alert(1)>';
  let fetchCalls = 0;
  let timers = 0;
  const ctx = vm.createContext({
    document,
    fetch: () => { fetchCalls += 1; return new Promise(() => {}); },
    setInterval: () => { timers += 1; },
    String, Object,
  });
  vm.runInContext(DASHBOARD_SCRIPT, ctx);
  assert.equal(fetchCalls, 1, 'loads stats on start');
  assert.equal(timers, 1, 'auto-refreshes');

  ctx.render({
    generatedAt: evil,
    storage: { mode: 'memory', reason: evil },
    totals: { calls: 1, uniqueCallers: 1, returningCallers: 0, bookings: 1 },
    outcomes: { [evil]: 2 },
    dataSources: { sample: 3, live: 0 },
    sms: { sent: 0, not_configured: 3, failed: 0 },
    avgLatencyMs: 12,
    recentCalls: [{ ts: evil, from: evil, intent: evil, outcome: evil, latencyMs: 5, dataSource: 'sample', crop: evil, city: evil, sms: evil }],
    recentBookings: [{ ts: evil, from: evil, slot: evil, status: evil }],
  });

  assert.equal(byId.get('t-sample').textContent, '3');
  assert.equal(byId.get('t-latency').textContent, '12 ms');
  assert.match(byId.get('status').textContent, new RegExp(evil.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const calls = byId.get('calls');
  assert.ok(allText(calls).includes(evil), 'hostile text is displayed verbatim as text');
  assert.ok(allText(calls).includes('SAMPLE'));
  // no element other than table/tr/th/td/span was created from data
  const tags = new Set([...allTags(calls), ...allTags(byId.get('bookings')), ...allTags(byId.get('outcomes'))]);
  assert.ok([...tags].every((t) => ['div', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td', 'span', 'meter'].includes(t)), [...tags].join());
});

test('page script handles an empty stats payload', () => {
  const { document, byId } = makeDom();
  const ctx = vm.createContext({ document, fetch: () => new Promise(() => {}), setInterval() {}, String, Object });
  vm.runInContext(DASHBOARD_SCRIPT, ctx);
  ctx.render({ totals: {}, storage: { mode: 'file' }, recentCalls: [], recentBookings: [], avgLatencyMs: null });
  assert.equal(byId.get('t-latency').textContent, '-');
  assert.match(allText(byId.get('calls')), /Nothing yet/);
});

test('renderDashboard strips anything odd from the nonce', () => {
  const html = renderDashboard('abc"><script>alert(1)</script>');
  assert.doesNotMatch(html, /<script>alert/);
});
