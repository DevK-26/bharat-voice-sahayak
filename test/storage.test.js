import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORE_METHODS, assertStoreInterface, createStorage } from '../src/storage/index.js';
import { createPostgresStore } from '../src/storage/postgres.js';
import { SCHEMA_STATEMENTS } from '../src/storage/schema.js';
import { createStore } from '../src/store.js';
import { buildConfig } from '../src/config.js';
import { memoryLogger } from '../src/logger.js';
import { startApp } from '../test-helpers/app.js';

const quiet = { log() {} };
const FROM = '+919876543210';
const NOW = () => new Date('2026-12-25T10:00:00.000Z');
const URL_SECRET = 'postgres://appuser:s3cr3tpw@db.example.test:5432/sahayak';

/** A fake `pg`-style client: records every query and answers from a list of [regex, rows-or-fn] rules. */
function fakeClient(rules = []) {
  const calls = [];
  return {
    calls,
    async query(text, params = []) {
      calls.push({ text, params });
      for (const [re, answer] of rules) {
        if (re.test(text)) {
          const rows = typeof answer === 'function' ? answer(text, params) : answer;
          if (rows instanceof Error) throw rows;
          return { rows };
        }
      }
      return { rows: [] };
    },
  };
}

// ---- the interface ---------------------------------------------------------------------------

test('both adapters satisfy the same store interface', () => {
  assertStoreInterface(createStore({ path: ':memory:', logger: quiet }));
  assertStoreInterface(createPostgresStore({ client: fakeClient(), now: NOW }));
  assert.throws(() => assertStoreInterface({ mode: 'x', info: {} }), /missing: .*touchCaller/);
  assert.throws(() => assertStoreInterface(null), TypeError);
  assert.deepEqual(STORE_METHODS, ['getCaller', 'touchCaller', 'updateCaller', 'addBooking', 'listBookings', 'logCall', 'updateCall', 'stats']);
});

test('createPostgresStore requires a client with query()', () => {
  assert.throws(() => createPostgresStore({}), TypeError);
  assert.throws(() => createPostgresStore({ client: {} }), TypeError);
});

// ---- Postgres adapter, fake client ---------------------------------------------------------------

test('schema is created once (even for concurrent first calls), idempotent DDL only', async () => {
  const client = fakeClient();
  const pg = createPostgresStore({ client, now: NOW });
  await Promise.all([pg.getCaller(FROM), pg.getCaller(FROM), pg.listBookings()]);
  const ddl = client.calls.filter((c) => /^\s*(CREATE|ALTER|DROP)/i.test(c.text));
  assert.equal(ddl.length, SCHEMA_STATEMENTS.length);
  for (const c of ddl) assert.match(c.text, /^\s*CREATE (TABLE|INDEX) IF NOT EXISTS/);
  assert.ok(ddl.every((c) => !/DROP|TRUNCATE|DELETE/i.test(c.text)));
  assert.match(SCHEMA_STATEMENTS.join('\n'), /CREATE TABLE IF NOT EXISTS callers[\s\S]*bookings[\s\S]*calls/);
});

test('a failed schema step is reported and retried on the next call (not cached as success)', async () => {
  let fail = true;
  const client = fakeClient([[/CREATE TABLE IF NOT EXISTS callers/, () => (fail ? Object.assign(new Error('nope'), { code: '42501' }) : [])]]);
  const pg = createPostgresStore({ client, now: NOW });
  await assert.rejects(() => pg.getCaller(FROM), /nope/);
  assert.equal(pg.info.reason, '42501');
  fail = false;
  assert.equal(await pg.getCaller(FROM), null);
});

test('every query is parameterized: hostile values never appear in the SQL text', async () => {
  const evil = "x'); DROP TABLE callers;--";
  const client = fakeClient([[/RETURNING phone\)/, []], [/UPDATE calls/, [{ id: 'c1' }]]]);
  const pg = createPostgresStore({ client, now: NOW });
  await pg.touchCaller(FROM, { name: `Asha ${evil}` });
  await pg.updateCaller(FROM, { lastIntent: 'mandi', lastCity: evil, lastCrop: 'wheat' });
  await pg.addBooking({ from: FROM, slot: 'morning', dataMode: 'sample' });
  await pg.logCall({ from: FROM, intent: evil, outcome: evil, city: evil, crop: evil });
  await pg.updateCall('c1', { sms: 'sent' });
  await pg.getCaller(evil);
  const dml = client.calls.filter((c) => !/^\s*CREATE/i.test(c.text));
  assert.ok(dml.length >= 5);
  for (const c of dml) {
    assert.ok(!/DROP TABLE|x'\)/.test(c.text), `injection text reached SQL: ${c.text.slice(0, 80)}`);
    assert.ok(!c.text.includes(FROM) && !c.text.includes('Asha'), 'no value is concatenated into the query text');
    assert.ok(/\$1/.test(c.text), 'placeholders used');
  }
  // values are sanitized with the same rules as the JSON store before they are bound
  const logCall = dml.find((c) => /INSERT INTO calls/.test(c.text));
  assert.equal(logCall.params[3], 'unknown', 'intent slug sanitized');
  assert.equal(logCall.params[7], '', 'crop sanitized');
  const touch = dml.find((c) => /INSERT INTO callers/.test(c.text));
  assert.ok(!/[;()]/.test(touch.params[1]), 'caller name cleaned of statement punctuation (an apostrophe may remain, e.g. O\'Brien, and is safe because it is bound, not concatenated)');
});

test('touchCaller: new caller -> null (previous), returning caller -> the previous record; invalid numbers are ignored without a query', async () => {
  let prevRow = { phone: null };
  const client = fakeClient([[/WITH prev AS/, () => [prevRow]]]);
  const pg = createPostgresStore({ client, now: NOW });
  assert.equal(await pg.touchCaller(FROM), null);
  prevRow = { phone: FROM, name: '', call_count: 2, first_call_at: new Date('2026-12-01T00:00:00Z'), last_call_at: '2026-12-20T00:00:00.000Z', last_intent: 'aqi', last_city: 'delhi', last_crop: '' };
  const prev = await pg.touchCaller(FROM);
  assert.deepEqual([prev.callCount, prev.lastIntent, prev.lastCity, prev.firstCallAt], [2, 'aqi', 'delhi', '2026-12-01T00:00:00.000Z']);
  const before = client.calls.length;
  assert.equal(await pg.touchCaller('anonymous'), null);
  assert.equal(client.calls.length, before, 'no query for a non-E.164 number');
});

test('addBooking / logCall return sanitized rows and refuse invalid input without querying', async () => {
  const client = fakeClient();
  const pg = createPostgresStore({ client, now: NOW });
  const b = await pg.addBooking({ from: FROM, slot: 'evening', dataMode: 'sample' });
  assert.deepEqual([b.slot, b.status, b.dataMode, b.ts], ['evening', 'requested', 'sample', '2026-12-25T10:00:00.000Z']);
  const insert = client.calls.find((c) => /INSERT INTO bookings/.test(c.text));
  assert.deepEqual(insert.params.slice(1), ['2026-12-25T10:00:00.000Z', FROM, 'evening', 'requested', 'sample']);
  const n = client.calls.length;
  assert.equal(await pg.addBooking({ from: FROM, slot: 'midnight' }), null);
  assert.equal(client.calls.length, n);
  const c = await pg.logCall({ from: FROM, intent: 'mandi', outcome: 'answered', latencyMs: 12.7, dataSource: 'sample', city: 'meerut', crop: 'wheat' });
  assert.deepEqual([c.latencyMs, c.dataSource, c.sms], [13, 'sample', null]);
  assert.equal(await pg.updateCall('x', { sms: 'bogus' }), false);
  assert.equal(await pg.updateCall(42, { sms: 'sent' }), false);
});

test('stats() and listBookings() map rows and reuse the shared analytics (same numbers as the JSON store for the same rows)', async () => {
  const callRows = [
    { id: 'a', ts: '2026-12-25T01:00:00.000Z', phone: FROM, intent: 'greeting', outcome: 'greeted', latency_ms: 2, data_source: null, crop: '', city: '', sms: null },
    { id: 'b', ts: '2026-12-25T01:00:05.000Z', phone: FROM, intent: 'mandi', outcome: 'answered', latency_ms: 10, data_source: 'sample', crop: 'wheat', city: 'meerut', sms: 'not_configured' },
    { id: 'c', ts: 'garbage', phone: FROM, intent: 'x', outcome: 'y', latency_ms: 1 },
  ];
  const bookingRows = [{ id: 'k1', ts: new Date('2026-12-25T01:00:09Z'), phone: FROM, slot: 'morning', status: 'requested', data_mode: 'sample' }];
  const client = fakeClient([
    [/FROM calls ORDER BY/, callRows],
    [/count\(\*\) AS unique_callers/, [{ unique_callers: '3', returning_callers: '1' }]],
    [/FROM bookings ORDER BY/, bookingRows],
  ]);
  const pg = createPostgresStore({ client, now: NOW });
  const s = await pg.stats();
  assert.deepEqual(s.totals, { calls: 1, turnsLogged: 2, uniqueCallers: 3, returningCallers: 1, bookings: 1 }, 'the unparseable row is dropped, not guessed');
  assert.deepEqual(s.dataSources, { sample: 1, live: 0 });
  assert.equal(s.sampleShare, 1);
  assert.equal(s.avgLatencyMs, 6);
  assert.equal(s.storage.mode, 'postgres');
  assert.equal(s.recentBookings[0].from, '+XXXXXXXX3210');
  assert.equal(s.recentBookings[0].dataMode, 'sample');
  assert.equal(s.last7Days.at(-1).calls, 1);
  const list = await pg.listBookings();
  assert.equal(list[0].dataMode, 'sample');
  assert.equal(list[0].ts, '2026-12-25T01:00:09.000Z');
});

test('database errors propagate as rejections (the server fences them) and carry through close()', async () => {
  const client = fakeClient([[/INSERT INTO calls/, new Error('connection terminated')]]);
  client.end = async () => { client.ended = true; };
  const pg = createPostgresStore({ client, now: NOW });
  await assert.rejects(() => pg.logCall({ from: FROM, intent: 'mandi', outcome: 'answered' }), /connection terminated/);
  await pg.close();
  assert.equal(client.ended, true);
});

// ---- the factory ---------------------------------------------------------------------------------

test('no DATABASE_URL: the JSON store is used and the driver is never even imported', async () => {
  let imported = false;
  const store = await createStorage({ config: buildConfig({ STORE_PATH: ':memory:' }), importDriver: async () => { imported = true; return {}; } });
  assert.equal(imported, false);
  assert.equal(store.mode, 'memory');
});

test('DATABASE_URL set but no driver installed (the real situation in this repo): falls back to JSON, warns, never logs the URL', async () => {
  const { logger, lines } = memoryLogger();
  const store = await createStorage({ config: buildConfig({ DATABASE_URL: URL_SECRET, STORE_PATH: ':memory:' }), logger });
  assert.equal(store.mode, 'memory');
  const w = lines.find((l) => l.event === 'storage_fallback');
  assert.equal(w.level, 'warn');
  assert.deepEqual([w.wanted, w.using, w.reason], ['postgres', 'json', 'driver_not_installed']);
  assert.ok(!JSON.stringify(lines).includes('s3cr3tpw') && !JSON.stringify(lines).includes('appuser'));
});

test('DATABASE_URL + a pg-compatible driver: the Postgres adapter is used (fake driver; no real database involved)', async () => {
  const client = fakeClient();
  let seen;
  class FakePool { constructor(opts) { seen = opts; Object.assign(this, client); this.query = client.query.bind(client); } }
  const store = await createStorage({ config: buildConfig({ DATABASE_URL: URL_SECRET }), importDriver: async () => ({ default: { Pool: FakePool } }) });
  assert.equal(store.mode, 'postgres');
  assert.equal(seen.connectionString, URL_SECRET);
  assert.ok(client.calls.some((c) => /CREATE TABLE IF NOT EXISTS calls/.test(c.text)), 'schema ensured at start-up');
});

test('driver present but the database is unreachable: falls back to JSON with a reason code only', async () => {
  const { logger, lines } = memoryLogger();
  class DeadPool { async query() { throw Object.assign(new Error(`connect ECONNREFUSED ${URL_SECRET}`), { code: 'ECONNREFUSED' }); } }
  const store = await createStorage({ config: buildConfig({ DATABASE_URL: URL_SECRET, STORE_PATH: ':memory:' }), logger, importDriver: async () => ({ Pool: DeadPool }) });
  assert.equal(store.mode, 'memory');
  assert.equal(lines.find((l) => l.event === 'storage_fallback').reason, 'ECONNREFUSED');
  assert.ok(!JSON.stringify(lines).includes('s3cr3tpw'), 'error text (which can echo the URL) is not logged');
  const noPool = await createStorage({ config: buildConfig({ DATABASE_URL: URL_SECRET, STORE_PATH: ':memory:' }), logger, importDriver: async () => ({}) });
  assert.equal(noPool.mode, 'memory');
});

test('DATABASE_URL is a non-enumerable secret', () => {
  const c = buildConfig({ DATABASE_URL: URL_SECRET });
  assert.equal(c.databaseUrl, URL_SECRET);
  assert.ok(!JSON.stringify(c).includes('s3cr3tpw'));
});

// ---- the server only needs the async-friendly interface -------------------------------------------

/** Wrap a sync store so every method returns a promise after a tick, like a network database would. */
function asyncStore(inner, delayMs = 2) {
  const wrap = (fn) => async (...args) => { await new Promise((r) => setTimeout(r, delayMs)); return fn(...args); };
  const out = { get mode() { return 'postgres'; }, get info() { return { mode: 'postgres', reason: '', recoveredFromCorrupt: false }; } };
  for (const m of STORE_METHODS) out[m] = wrap(inner[m].bind(inner));
  return out;
}

test('the server works end to end on an ASYNC store: calls, memory, bookings, stats and CSV', async () => {
  const inner = createStore({ path: ':memory:', logger: quiet });
  const app = await startApp({ store: asyncStore(inner) });
  try {
    const g = await app.turn('/voice', { From: FROM });
    await app.turn(g.next, { From: FROM, SpeechResult: 'Meerut gehun' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'subah callback' });
    await app.server.idle();
    const s = await app.stats();
    assert.equal(s.totals.calls, 1);
    assert.equal(s.totals.bookings, 1);
    assert.equal(s.dataSources.sample, 1);
    const csv = await (await fetch(`${app.base}/api/bookings.csv`)).text();
    assert.match(csv, /,SAMPLE,/);
    // returning caller recognised through the async lookup
    const again = await app.turn('/voice', { From: FROM });
    assert.match(again.xml, /Pichhli baar aapne Meerut mein gehun/);
    assert.equal((await (await fetch(`${app.base}/health`)).json()).storage, 'postgres');
  } finally {
    await app.stop();
  }
});

test('a store lookup that never answers cannot stall the greeting (timeout, then the normal greeting)', async () => {
  const inner = createStore({ path: ':memory:', logger: quiet });
  const hang = asyncStore(inner);
  hang.touchCaller = () => new Promise(() => {});
  const app = await startApp({ store: hang });
  try {
    const started = Date.now();
    const res = await app.post('/voice', { From: FROM });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Namaste/);
    assert.ok(Date.now() - started < 4000, `took ${Date.now() - started} ms`);
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
  }
});

test('a rejecting store never breaks a call or the dashboard JSON stays generic', async () => {
  const inner = createStore({ path: ':memory:', logger: quiet });
  const bad = asyncStore(inner);
  for (const m of ['logCall', 'updateCaller', 'addBooking', 'updateCall']) bad[m] = async () => { throw new Error('db down: secret-detail'); };
  const app = await startApp({ store: bad });
  try {
    const g = await app.turn('/voice', { From: FROM });
    const a = await app.turn(g.next, { From: FROM, SpeechResult: 'subah callback' });
    assert.match(a.xml, /callback note kar liya/);
    await app.server.idle();
    assert.ok(app.logs.some((l) => l.event === 'side_effect_failed' && l.op === 'log_call'));
    assert.ok(!JSON.stringify(app.logs).includes('secret-detail'));
  } finally {
    await app.stop();
  }
});
