import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig } from '../src/config.js';
import {
  aqiCategory,
  createDataClient,
  extractRows,
  normalizeAqiRow,
  normalizeMandiRow,
} from '../src/data/bharatdata.js';
import { SAMPLE_AQI_ROWS, SAMPLE_MANDI_ROWS } from '../src/data/sample-data.js';

const liveConfig = (extra = {}) =>
  buildConfig({ DATA_MODE: 'live', BHARATDATA_BASE_URL: 'http://bd.test', ...extra });
const sampleConfig = buildConfig({ DATA_MODE: 'sample' });

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

test('config: defaults, frozen, secrets not enumerable', () => {
  const c = buildConfig({});
  assert.equal(c.port, 3000);
  assert.equal(c.publicBaseUrl, 'http://localhost:3000');
  assert.equal(c.dataMode, 'sample');
  assert.equal(c.bharatdataBaseUrl, 'http://127.0.0.1:8000');
  assert.equal(c.twilioLanguage, 'hi-IN');
  assert.equal(c.twilioVoice, undefined);
  assert.ok(Object.isFrozen(c));

  const s = buildConfig({ BHARATDATA_API_KEY: 'k-secret', TWILIO_AUTH_TOKEN: 't-secret', TWILIO_ACCOUNT_SID: 'sid-secret' });
  assert.equal(s.bharatdataApiKey, 'k-secret');
  const dumped = JSON.stringify(s);
  for (const v of ['k-secret', 't-secret', 'sid-secret']) assert.ok(!dumped.includes(v));
  assert.equal(buildConfig({ DATA_MODE: 'LIVE' }).dataMode, 'live');
  assert.equal(buildConfig({ DATA_MODE: 'bogus' }).dataMode, 'sample');
});

test('sample data: every row is flagged isSample with a fixed date', () => {
  for (const r of [...SAMPLE_MANDI_ROWS, ...SAMPLE_AQI_ROWS]) assert.equal(r.isSample, true);
  assert.ok(SAMPLE_MANDI_ROWS.every((r) => r.date === '2026-12-01'));
});

test('sample mode: mandi answers carry isSample, source and date', async () => {
  const client = createDataClient({ config: sampleConfig });
  const r = await client.getMandiPrice({ crop: 'wheat', city: 'meerut' });
  assert.equal(r.found, true);
  assert.equal(r.isSample, true);
  assert.equal(r.source, 'SAMPLE data (demo only)');
  assert.equal(r.date, '2026-12-01');
  assert.equal(r.modalPrice, 2450);
  assert.equal(r.fallbackReason, undefined);

  const hindi = await client.getMandiPrice({ crop: 'aalu', city: 'Agra' });
  assert.equal(hindi.found, true);
  assert.equal(hindi.modalPrice, 1100);
});

test('sample mode: AQI answers carry isSample, source, timestamp, category, advice', async () => {
  const client = createDataClient({ config: sampleConfig });
  const r = await client.getAqi({ city: 'Delhi' });
  assert.equal(r.found, true);
  assert.equal(r.isSample, true);
  assert.equal(r.source, 'SAMPLE data (demo only)');
  assert.ok(r.timestamp);
  assert.equal(r.category, 'Poor');
  assert.ok(r.advice.length > 0);
});

test('not found anywhere: { found: false } with no invented numbers', async () => {
  const client = createDataClient({ config: sampleConfig });
  const m = await client.getMandiPrice({ crop: 'rice', city: 'patna' });
  assert.equal(m.found, false);
  assert.equal(m.modalPrice, undefined);
  const a = await client.getAqi({ city: 'pune' });
  assert.equal(a.found, false);
  assert.equal(a.aqi, undefined);
  // empty queries must not match everything
  assert.equal((await client.getMandiPrice({ crop: '', city: '' })).found, false);
  assert.equal((await client.getAqi({ city: '' })).found, false);
  assert.equal((await client.getAqi()).found, false);
});

test('live mode: stub fetch success (rows wrapper, tolerant field names)', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return okResponse({
      rows: [
        { Commodity: 'Wheat', Market: 'Meerut', State: 'Uttar Pradesh', min_price: '2,300', max_price: 2500, modalPrice: 2400, arrival_date: '2026-12-20' },
        { commodity: 'Wheat', market: 'Meerut', min_price: 2000, max_price: 2100, modal_price: 2050, arrival_date: '2026-12-10' },
        { commodity: 'Tomato', market: 'Meerut', modal_price: 999, arrival_date: '2026-12-21' },
      ],
    });
  };
  const client = createDataClient({ config: liveConfig(), fetchImpl });
  const r = await client.getMandiPrice({ crop: 'wheat', city: 'meerut' });
  assert.equal(r.found, true);
  assert.equal(r.isSample, false);
  assert.equal(r.modalPrice, 2400); // newest matching row
  assert.equal(r.minPrice, 2300);
  assert.equal(r.date, '2026-12-20');
  assert.match(r.source, /BharatData/);
  assert.equal(calls[0].url, 'http://bd.test/v1/datasets/daily-mandi-prices-agmarknet/rows?limit=50');
  assert.equal(calls[0].opts.headers.Authorization, undefined); // no key => no auth header
});

test('live mode: bare-array response and AQI rows; Bearer sent only when key set', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return okResponse([
      { city: 'Delhi', AQI: 310, prominent_pollutant: 'PM2.5', last_update: '2026-12-20T08:00:00+05:30' },
      { city: 'Delhi', AQI: 280, prominent_pollutant: 'PM10', last_update: '2026-12-20T07:00:00+05:30' },
    ]);
  };
  const client = createDataClient({ config: liveConfig({ BHARATDATA_API_KEY: 'k-123' }), fetchImpl });
  const r = await client.getAqi({ city: 'delhi' });
  assert.equal(r.found, true);
  assert.equal(r.isSample, false);
  assert.equal(r.aqi, 310);
  assert.equal(r.category, 'Very Poor');
  assert.equal(calls[0].url, 'http://bd.test/v1/datasets/realtime-aqi-by-station/rows?limit=100');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer k-123');
  assert.ok(!JSON.stringify(r).includes('k-123'));
});

test('live failure falls back to sample with fallbackReason (never throws)', async () => {
  const cases = {
    live_http_500: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    live_network_error: async () => { throw new TypeError('fetch failed'); },
    live_bad_response: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } }),
    live_no_matching_row: async () => okResponse({ rows: [{ commodity: 'Rice', market: 'Patna', modal_price: 3000 }] }),
  };
  for (const [reason, fetchImpl] of Object.entries(cases)) {
    const client = createDataClient({ config: liveConfig(), fetchImpl });
    const r = await client.getMandiPrice({ crop: 'wheat', city: 'meerut' });
    assert.equal(r.found, true, reason);
    assert.equal(r.isSample, true, reason);
    assert.equal(r.fallbackReason, reason);
    assert.equal(r.source, 'SAMPLE data (demo only)');
    const a = await client.getAqi({ city: 'delhi' });
    assert.equal(a.isSample, true, reason);
    assert.equal(a.fallbackReason, reason);
  }
});

test('live failure with no sample answer: found false, still no throw', async () => {
  const client = createDataClient({ config: liveConfig(), fetchImpl: async () => { throw new Error('down'); } });
  const r = await client.getMandiPrice({ crop: 'rice', city: 'patna' });
  assert.equal(r.found, false);
  assert.equal(r.fallbackReason, 'live_network_error');
});

test('live timeout aborts the request and falls back', async () => {
  const fetchImpl = (url, { signal }) =>
    new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
  const client = createDataClient({ config: liveConfig({ BHARATDATA_TIMEOUT_MS: '20' }), fetchImpl });
  const r = await client.getAqi({ city: 'mumbai' });
  assert.equal(r.isSample, true);
  assert.equal(r.fallbackReason, 'live_timeout');
});

test('fallbackReason never leaks the API key', async () => {
  const fetchImpl = async () => { throw new Error('connect failed Bearer k-leak'); };
  const client = createDataClient({ config: liveConfig({ BHARATDATA_API_KEY: 'k-leak' }), fetchImpl });
  const r = await client.getAqi({ city: 'delhi' });
  assert.ok(!JSON.stringify(r).includes('k-leak'));
});

test('normalizers: tolerant names, reject rows without a usable value', () => {
  assert.deepEqual(
    normalizeMandiRow({ crop: 'Onion', mandi: 'Delhi', modal_price: '1,700', date: '2026-12-01' }),
    { crop: 'Onion', mandi: 'Delhi', district: '', state: '', minPrice: null, maxPrice: null, modalPrice: 1700, date: '2026-12-01' },
  );
  assert.equal(normalizeMandiRow({ commodity: 'Onion', market: 'Delhi' }), null);
  assert.equal(normalizeMandiRow({ commodity: 'Onion', market: 'Delhi', modal_price: 'NA' }), null);
  assert.equal(normalizeAqiRow({ city: 'Delhi', aqi: 'NA' }), null);
  assert.equal(normalizeAqiRow({ city: 'Delhi', AQI: '150' }).aqi, 150);
  assert.equal(normalizeAqiRow(null), null);
  assert.deepEqual(extractRows({ rows: [1] }), [1]);
  assert.deepEqual(extractRows([2]), [2]);
  assert.deepEqual(extractRows({ nope: 1 }), []);
  assert.deepEqual(extractRows(null), []);
});

test('AQI bands follow CPCB and carry advice', () => {
  const expected = [
    [0, 'Good'], [50, 'Good'], [51, 'Satisfactory'], [100, 'Satisfactory'],
    [101, 'Moderate'], [200, 'Moderate'], [201, 'Poor'], [300, 'Poor'],
    [301, 'Very Poor'], [400, 'Very Poor'], [401, 'Severe'], [500, 'Severe'],
  ];
  for (const [aqi, label] of expected) {
    const c = aqiCategory(aqi);
    assert.equal(c.label, label, `aqi ${aqi}`);
    assert.ok(c.advice.length > 10, `advice for ${aqi}`);
  }
  assert.equal(aqiCategory(Number.NaN), null);
  assert.equal(aqiCategory(-1), null);
  assert.equal(aqiCategory('100'), null);
  assert.equal(new Set(expected.map(([a]) => aqiCategory(a).advice)).size, 6);
});
