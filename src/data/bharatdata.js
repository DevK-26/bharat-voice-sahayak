// Data layer: BharatData (live) with SAMPLE fallback.
//
// Rules:
//  - never throws to the caller,
//  - never invents a price/AQI (no match anywhere => { found: false }),
//  - anything that comes from sample data carries `isSample: true`.

import { SAMPLE_AQI_ROWS, SAMPLE_MANDI_ROWS, SAMPLE_SOURCE_LABEL } from './sample-data.js';

export const LIVE_MANDI_SOURCE_LABEL = 'BharatData, daily mandi prices (Agmarknet)';
export const LIVE_AQI_SOURCE_LABEL = 'BharatData, realtime AQI by station';

const MANDI_PATH = '/v1/datasets/daily-mandi-prices-agmarknet/rows?limit=50';
const AQI_PATH = '/v1/datasets/realtime-aqi-by-station/rows?limit=100';

// City names that may appear differently in live data.
const CITY_ALIASES = {
  bengaluru: ['bengaluru', 'bangalore'],
  mumbai: ['mumbai', 'bombay'],
  kolkata: ['kolkata', 'calcutta'],
};

// ---------------------------------------------------------------- AQI bands

const AQI_BANDS = [
  { max: 50, band: 'good', label: 'Good', advice: 'Hawa saaf hai. Bahar aaram se ghoom sakte hain.' },
  { max: 100, band: 'satisfactory', label: 'Satisfactory', advice: 'Hawa theek hai. Saans ke mareez thoda dhyan rakhein.' },
  { max: 200, band: 'moderate', label: 'Moderate', advice: 'Dama ya dil ke mareez, bacche aur bujurg bahar zyada der na rahein.' },
  { max: 300, band: 'poor', label: 'Poor', advice: 'Hawa kharab hai. Bahar zyada der rehne se bachein, aur bacche aur bujurg ghar mein rahein.' },
  { max: 400, band: 'very_poor', label: 'Very Poor', advice: 'Hawa bahut kharab hai. Bahar jaana kam karein aur mask pehnein.' },
  { max: Infinity, band: 'severe', label: 'Severe', advice: 'Hawa bahut khatarnaak hai. Ghar ke andar rahein, bahar na niklein.' },
];

/** Indian CPCB AQI band + plain-Hindi (Roman script) health advice. null if aqi is not a valid number. */
export function aqiCategory(aqi) {
  const n = typeof aqi === 'number' ? aqi : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  const { band, label, advice } = AQI_BANDS.find((b) => n <= b.max);
  return { band, label, advice };
}

// ---------------------------------------------------------- tolerant parsing

const keyOf = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');

/** Case/underscore-insensitive field lookup: pick(row, ['modal_price', 'modalPrice']). */
function pick(row, names) {
  const map = new Map();
  for (const [k, v] of Object.entries(row)) map.set(keyOf(k), v);
  for (const name of names) {
    const v = map.get(keyOf(name));
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

function toNumber(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

/** Sortable ms value from ISO or dd/mm/yyyy style dates; 0 if unparseable. */
function dateMs(v) {
  const s = str(v);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  const ms = dmy ? Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]) : Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
}

/** Accept a bare array or an object wrapping rows. */
export function extractRows(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') {
    for (const k of ['rows', 'data', 'results', 'items']) {
      if (Array.isArray(body[k])) return body[k];
    }
  }
  return [];
}

export function normalizeMandiRow(row) {
  if (!row || typeof row !== 'object') return null;
  const crop = str(pick(row, ['commodity', 'crop', 'commodity_name']));
  const mandi = str(pick(row, ['market', 'mandi', 'market_name']));
  const modalPrice = toNumber(pick(row, ['modal_price', 'modalPrice', 'modal']));
  if (!crop || !mandi || modalPrice === null) return null; // never guess missing values
  return {
    crop,
    mandi,
    district: str(pick(row, ['district'])),
    state: str(pick(row, ['state'])),
    minPrice: toNumber(pick(row, ['min_price', 'minPrice', 'min'])),
    maxPrice: toNumber(pick(row, ['max_price', 'maxPrice', 'max'])),
    modalPrice,
    date: str(pick(row, ['arrival_date', 'arrivalDate', 'date', 'price_date'])),
  };
}

export function normalizeAqiRow(row) {
  if (!row || typeof row !== 'object') return null;
  const city = str(pick(row, ['city']));
  const aqi = toNumber(pick(row, ['aqi', 'AQI', 'aqi_value']));
  if (!city || aqi === null || aqi < 0) return null;
  return {
    city,
    station: str(pick(row, ['station', 'station_name'])),
    aqi,
    pollutant: str(pick(row, ['prominent_pollutant', 'prominentPollutant', 'pollutant'])),
    timestamp: str(pick(row, ['last_update', 'lastUpdate', 'timestamp', 'updated_at'])),
  };
}

// ------------------------------------------------------------------ matching

const lc = (s) => str(s).toLowerCase();

function cityNames(city) {
  const c = lc(city);
  return CITY_ALIASES[c] ?? [c];
}

// Empty query strings must never match (''.includes('') is true).
const matchesCity = (field, city) => {
  const f = lc(field);
  return f !== '' && lc(city) !== '' && cityNames(city).some((n) => f.includes(n));
};

function matchesCrop(row, crop, cropHindi) {
  const q = lc(crop);
  if (q === '') return false;
  const c = lc(row.crop);
  return c.includes(q) || (cropHindi ? lc(cropHindi) === q : false);
}

const newestFirst = (a, b) => dateMs(b.date ?? b.timestamp) - dateMs(a.date ?? a.timestamp);

// -------------------------------------------------------------------- client

class LiveError extends Error {}

export function createDataClient({ config, fetchImpl = globalThis.fetch } = {}) {
  const live = config?.dataMode === 'live';
  const baseUrl = String(config?.bharatdataBaseUrl ?? '').replace(/\/+$/, '');
  const timeoutMs = config?.bharatdataTimeoutMs ?? 4000;
  const apiKey = config?.bharatdataApiKey; // sent as Bearer only if set; never logged

  async function fetchRows(path) {
    if (typeof fetchImpl !== 'function') throw new LiveError('live_fetch_unavailable');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { Accept: 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const res = await fetchImpl(`${baseUrl}${path}`, { headers, signal: controller.signal });
      if (!res || res.status !== 200) throw new LiveError(`live_http_${res?.status ?? 'none'}`);
      let body;
      try {
        body = await res.json();
      } catch {
        throw new LiveError('live_bad_response');
      }
      return extractRows(body);
    } catch (err) {
      if (err instanceof LiveError) throw err;
      // Only a coarse reason is kept: error text could echo URLs/headers.
      throw new LiveError(err?.name === 'AbortError' ? 'live_timeout' : 'live_network_error');
    } finally {
      clearTimeout(timer);
    }
  }

  function sampleMandi({ crop, city }) {
    const row = SAMPLE_MANDI_ROWS.find(
      (r) => matchesCrop(r, crop, r.cropHindi) && (!city || matchesCity(r.mandi, city)),
    );
    if (!row) return null;
    const { isSample: _ignored, ...fields } = row;
    return { found: true, isSample: true, source: SAMPLE_SOURCE_LABEL, ...fields };
  }

  function sampleAqi({ city }) {
    const row = SAMPLE_AQI_ROWS.find((r) => matchesCity(r.city, city));
    if (!row) return null;
    const cat = aqiCategory(row.aqi);
    return {
      found: true,
      isSample: true,
      source: SAMPLE_SOURCE_LABEL,
      city: row.city,
      aqi: row.aqi,
      category: cat.label,
      advice: cat.advice,
      pollutant: row.pollutant,
      timestamp: row.timestamp,
    };
  }

  async function liveMandi({ crop, city }) {
    const rows = (await fetchRows(MANDI_PATH)).map(normalizeMandiRow).filter(Boolean);
    const hits = rows
      .filter((r) => matchesCrop(r, crop) && (!city || matchesCity(r.mandi, city) || matchesCity(r.district, city)))
      .sort(newestFirst);
    if (hits.length === 0) throw new LiveError('live_no_matching_row');
    return { found: true, isSample: false, source: LIVE_MANDI_SOURCE_LABEL, ...hits[0] };
  }

  async function liveAqi({ city }) {
    const rows = (await fetchRows(AQI_PATH)).map(normalizeAqiRow).filter(Boolean);
    const hits = rows.filter((r) => matchesCity(r.city, city)).sort(newestFirst);
    if (hits.length === 0) throw new LiveError('live_no_matching_row');
    const cat = aqiCategory(hits[0].aqi);
    return {
      found: true,
      isSample: false,
      source: LIVE_AQI_SOURCE_LABEL,
      ...hits[0],
      category: cat.label,
      advice: cat.advice,
    };
  }

  async function answer({ liveFn, sampleFn, query }) {
    let fallbackReason;
    if (live) {
      try {
        return await liveFn(query);
      } catch (err) {
        fallbackReason = err instanceof LiveError ? err.message : 'live_error';
      }
    }
    let result = null;
    try {
      result = sampleFn(query);
    } catch {
      result = null;
    }
    if (result) return fallbackReason ? { ...result, fallbackReason } : result;
    return { found: false, isSample: false, ...query, ...(fallbackReason ? { fallbackReason } : {}) };
  }

  return {
    mode: live ? 'live' : 'sample',
    getMandiPrice: ({ crop, city } = {}) =>
      answer({ liveFn: liveMandi, sampleFn: sampleMandi, query: { crop: str(crop), city: str(city) } }),
    getAqi: ({ city } = {}) => answer({ liveFn: liveAqi, sampleFn: sampleAqi, query: { city: str(city) } }),
  };
}
