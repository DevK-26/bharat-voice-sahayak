import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, toCsv } from '../src/csv.js';
import { BOOKING_CSV_HEADERS, bookingsCsv, computeStats, lastSevenDays } from '../src/storage/stats.js';
import { MAX_CALLS, createStore } from '../src/store.js';
import { startApp } from '../test-helpers/app.js';

const quiet = { log() {} };
const FROM = '+919876543210';

// ---- CSV ------------------------------------------------------------------------------------

test('csvCell: plain values unchanged; comma, quote, CR/LF force quoting with doubled quotes', () => {
  assert.equal(csvCell('abc'), 'abc');
  assert.equal(csvCell(42), '42');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell('a\r\nb'), '"a\r\nb"');
  assert.equal(csvCell('नमस्ते'), 'नमस्ते', 'non-ASCII passes through (the file is UTF-8)');
});

test('csvCell: spreadsheet formula injection is neutralised (= + - @ tab CR lead characters)', () => {
  for (const evil of ['=cmd|" /C calc"!A0', '+1+1', '-2+3', '@SUM(1)', '\tTAB', '\rCR']) {
    const cell = csvCell(evil);
    assert.ok(cell.startsWith("'") || cell.startsWith('"\''), `${JSON.stringify(evil)} -> ${JSON.stringify(cell)}`);
  }
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('a=b'), 'a=b', 'only a LEADING trigger character matters');
});

test('toCsv: CRLF rows, trailing newline, header first, rectangular', () => {
  const out = toCsv(['a', 'b'], [[1, 'x,y'], [2, '']]);
  assert.equal(out, 'a,b\r\n1,"x,y"\r\n2,\r\n');
});

test('bookingsCsv: header row, masked numbers, SAMPLE / live-mode / unknown flag per row, demo note on every row', () => {
  const rows = [
    { id: 'b1', ts: '2026-12-20T05:00:00.000Z', from: FROM, slot: 'morning', status: 'requested', dataMode: 'sample' },
    { id: 'b2', ts: '2026-12-21T05:00:00.000Z', from: FROM, slot: 'evening', status: 'requested', dataMode: 'live' },
    { id: 'b3', ts: '2026-12-22T05:00:00.000Z', from: '', slot: 'afternoon', status: 'requested', dataMode: '' },
  ];
  const lines = bookingsCsv(rows).trimEnd().split('\r\n');
  assert.equal(lines[0], BOOKING_CSV_HEADERS.join(','));
  assert.equal(lines.length, 4);
  const cols = (l) => l.split(',');
  assert.equal(cols(lines[1])[6], 'SAMPLE');
  assert.equal(cols(lines[2])[6], 'live-mode');
  assert.equal(cols(lines[3])[6], 'unknown');
  assert.equal(cols(lines[3])[2], 'unknown', 'a missing number is "unknown", not blank');
  assert.ok(!bookingsCsv(rows).includes('9876543210'), 'full number never exported');
  assert.match(lines[1], /,'\+XXXXXXXX3210,/, 'masked number present; the leading + gets the formula guard apostrophe');
  for (const l of lines.slice(1)) assert.match(l, /nobody phones the caller back/);
  assert.equal(bookingsCsv([]), `${BOOKING_CSV_HEADERS.join(',')}\r\n`, 'no rows -> header only');
});

test('GET /api/bookings.csv: text/csv attachment; rows come from real bookings and carry the SAMPLE flag', async () => {
  const app = await startApp();
  try {
    const g = await app.turn('/voice', { From: FROM });
    await app.turn(g.next, { From: FROM, SpeechResult: 'subah callback' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'shaam ko callback' });
    await app.server.idle();
    const res = await fetch(`${app.base}/api/bookings.csv`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/csv; charset=utf-8/);
    assert.match(res.headers.get('content-disposition'), /attachment; filename="bookings\.csv"/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const lines = (await res.text()).trimEnd().split('\r\n');
    assert.equal(lines.length, 3);
    assert.deepEqual(lines[0].split(','), BOOKING_CSV_HEADERS);
    const first = lines[1].split(',');
    assert.deepEqual([first[3], first[4], first[5], first[6]], ['morning', 'requested', 'sample', 'SAMPLE']);
    assert.equal(lines[2].split(',')[3], 'evening');
    assert.ok(!lines.join('').includes('9876543210'));
  } finally {
    await app.stop();
  }
});

test('CSV export is auth-gated like the dashboard', async () => {
  const app = await startApp({ env: { DASHBOARD_USER: 'u', DASHBOARD_PASSWORD: 'p' } });
  try {
    assert.equal((await fetch(`${app.base}/api/bookings.csv`)).status, 401);
    const ok = await fetch(`${app.base}/api/bookings.csv`, { headers: { Authorization: `Basic ${Buffer.from('u:p').toString('base64')}` } });
    assert.equal(ok.status, 200);
  } finally {
    await app.stop();
  }
});

test('legacy bookings stored before the data mode was recorded export as "unknown", not as guessed SAMPLE or live', () => {
  const store = createStore({ path: ':memory:', logger: quiet });
  store.addBooking({ from: FROM, slot: 'morning' });
  const csv = bookingsCsv(store.listBookings());
  assert.match(csv.split('\r\n')[1], /,unknown,unknown,/);
});

// ---- analytics ------------------------------------------------------------------------------

const call = (ts, intent, outcome, extra = {}) => ({ ts, from: FROM, intent, outcome, latencyMs: 10, dataSource: null, crop: '', city: '', sms: null, ...extra });

test('lastSevenDays: exactly 7 UTC days ending today, oldest first, zero days included, older/future rows ignored, only greetings count', () => {
  const now = new Date('2026-12-25T23:30:00Z');
  const calls = [
    call('2026-12-25T00:00:01.000Z', 'greeting', 'greeted'),
    call('2026-12-25T23:00:00.000Z', 'greeting', 'greeted'),
    call('2026-12-25T23:00:00.000Z', 'mandi', 'answered'), // a turn, not a call
    call('2026-12-24T12:00:00.000Z', 'greeting', 'returning_greeted'),
    call('2026-12-19T00:00:00.000Z', 'greeting', 'greeted'), // first day of the window
    call('2026-12-18T23:59:59.000Z', 'greeting', 'greeted'), // one second too old
    call('2026-12-26T00:00:00.000Z', 'greeting', 'greeted'), // future
  ];
  const days = lastSevenDays(calls, now);
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((d) => d.date), ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  assert.deepEqual(days.map((d) => d.calls), [1, 0, 0, 0, 0, 1, 2]);
});

test('computeStats on an empty log invents nothing: zeros, null average, null ratio, seven zero days', () => {
  const s = computeStats({ calls: [], bookings: [], callerTotals: { unique: 0, returning: 0 }, storage: { mode: 'memory' }, now: new Date('2026-12-25T00:00:00Z'), callCap: MAX_CALLS });
  assert.equal(s.avgLatencyMs, null);
  assert.equal(s.sampleShare, null);
  assert.deepEqual(s.intents, {});
  assert.deepEqual(s.outcomes, {});
  assert.deepEqual(s.dataSources, { sample: 0, live: 0 });
  assert.equal(s.last7Days.length, 7);
  assert.ok(s.last7Days.every((d) => d.calls === 0));
  assert.deepEqual(s.window, { turnsLogged: 0, capacity: MAX_CALLS, truncated: false });
});

test('computeStats: intent + outcome breakdown, bookings by slot, average latency, sample-vs-live share', () => {
  const calls = [
    call('2026-12-25T01:00:00.000Z', 'greeting', 'greeted', { latencyMs: 2 }),
    call('2026-12-25T01:00:05.000Z', 'mandi', 'answered', { latencyMs: 10, dataSource: 'sample' }),
    call('2026-12-25T01:00:10.000Z', 'aqi', 'answered', { latencyMs: 12, dataSource: 'sample' }),
    call('2026-12-25T01:00:15.000Z', 'aqi', 'answered', { latencyMs: 16, dataSource: 'live' }),
    call('2026-12-25T01:00:20.000Z', 'mandi', 'not_found', { latencyMs: 20 }),
    call('2026-12-25T01:00:25.000Z', 'booking', 'booked', { latencyMs: 0 }),
  ];
  const bookings = [{ id: 'x', ts: '2026-12-25T01:00:25.000Z', from: FROM, slot: 'morning', status: 'requested', dataMode: 'sample' }];
  const s = computeStats({ calls, bookings, callerTotals: { unique: 1, returning: 0 }, storage: { mode: 'file' }, now: new Date('2026-12-25T12:00:00Z'), callCap: 500 });
  assert.deepEqual(s.intents, { greeting: 1, mandi: 2, aqi: 2, booking: 1 });
  assert.deepEqual(s.outcomes, { greeted: 1, answered: 3, not_found: 1, booked: 1 });
  assert.deepEqual(s.dataSources, { sample: 2, live: 1 });
  assert.equal(s.sampleShare, 2 / 3);
  assert.equal(s.avgLatencyMs, 10); // (2+10+12+16+20+0)/6 = 10
  assert.equal(s.totals.bookings, 1);
  assert.deepEqual(s.bookingsBySlot, { morning: 1 });
  assert.equal(s.last7Days.at(-1).calls, 1);
  assert.equal(s.recentBookings[0].dataMode, 'sample');
});

test('the call log is a capped window and the stats say so', () => {
  let t = Date.UTC(2026, 11, 25, 0, 0, 0);
  const store = createStore({ path: ':memory:', now: () => new Date((t += 10)), logger: quiet });
  for (let i = 0; i < MAX_CALLS + 20; i++) store.logCall({ from: FROM, intent: 'greeting', outcome: 'greeted' });
  const s = store.stats();
  assert.equal(s.window.truncated, true);
  assert.equal(s.window.turnsLogged, MAX_CALLS);
  assert.equal(s.totals.calls, MAX_CALLS, 'counts reflect the window, which the dashboard notes');
});

test('GET /api/stats carries the new analytics fields after a real conversation (sample answers are counted as sample)', async () => {
  const app = await startApp();
  try {
    const g = await app.turn('/voice', { From: FROM });
    await app.turn(g.next, { From: FROM, SpeechResult: 'Meerut gehun' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'Delhi AQI' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'Patna chawal' });
    await app.turn(g.next, { From: FROM, SpeechResult: 'shaam callback' });
    await app.server.idle();
    const s = await app.stats();
    assert.deepEqual(s.intents, { greeting: 1, mandi: 2, aqi: 1, booking: 1 });
    assert.deepEqual(s.outcomes, { greeted: 1, answered: 2, not_found: 1, booked: 1 });
    assert.deepEqual(s.dataSources, { sample: 2, live: 0 });
    assert.equal(s.sampleShare, 1);
    assert.equal(s.totals.bookings, 1);
    assert.equal(s.last7Days.length, 7);
    assert.equal(s.last7Days.at(-1).calls, 1);
    assert.equal(typeof s.avgLatencyMs, 'number');
    assert.equal(s.window.truncated, false);
    assert.ok(!JSON.stringify(s).includes('9876543210'), 'numbers stay masked');
  } finally {
    await app.stop();
  }
});
