// Persistence: one small JSON file, written atomically (temp file + rename).
//
//  - STORE_PATH selects the file (default ./data/store.json); ':memory:' or an empty path = never touch disk.
//  - A corrupt file is moved aside (<file>.corrupt-<time>) and the store starts empty.
//  - If the file cannot be written (read-only disk, bad path, ...) the store keeps working in
//    memory and retries the file on the next write. It never throws to the caller.
//  - Only whitelisted, length-capped fields are stored. NEVER pass secrets/tokens in here.
//
// Synchronous fs calls are deliberate: the data is tiny and this keeps writes ordered and simple.

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createLogger } from './logger.js';
import { maskPhone, normalizePhone } from './phone.js';
import { computeStats } from './storage/stats.js';

export const MEMORY_PATH = ':memory:';
export const MAX_CALLS = 500;
export const MAX_BOOKINGS = 500;
export const MAX_CALLERS = 5000;

// ------------------------------------------------------------------ sanitizers

export const slug = (v, max = 20) => (typeof v === 'string' && new RegExp(`^[a-z_]{1,${max}}$`).test(v) ? v : '');

export { maskPhone, normalizePhone };

export function cleanName(value) {
  return String(value ?? '')
    .replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

const isoOrEmpty = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : '');
const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

export function cleanCaller(c) {
  if (!c || typeof c !== 'object') return null;
  return {
    name: cleanName(c.name),
    callCount: count(c.callCount),
    firstCallAt: isoOrEmpty(c.firstCallAt),
    lastCallAt: isoOrEmpty(c.lastCallAt),
    lastIntent: c.lastIntent === 'mandi' || c.lastIntent === 'aqi' ? c.lastIntent : '',
    lastCity: slug(c.lastCity),
    lastCrop: slug(c.lastCrop),
  };
}

export const SMS_VALUES = ['sent', 'not_configured', 'failed'];
export const SOURCES = ['sample', 'live'];

export function cleanCall(c) {
  if (!c || typeof c !== 'object') return null;
  const ts = isoOrEmpty(c.ts);
  if (!ts) return null;
  const latency = Number(c.latencyMs);
  return {
    id: typeof c.id === 'string' && /^[\w-]{1,40}$/.test(c.id) ? c.id : randomUUID(),
    ts,
    from: normalizePhone(c.from),
    intent: slug(c.intent) || 'unknown',
    outcome: slug(c.outcome) || 'unknown',
    latencyMs: Number.isFinite(latency) && latency >= 0 ? Math.min(Math.round(latency), 600000) : 0,
    dataSource: SOURCES.includes(c.dataSource) ? c.dataSource : null,
    crop: slug(c.crop),
    city: slug(c.city),
    sms: SMS_VALUES.includes(c.sms) ? c.sms : null,
  };
}

export const SLOT_KEYS = ['morning', 'afternoon', 'evening'];

export function cleanBooking(b) {
  if (!b || typeof b !== 'object' || !SLOT_KEYS.includes(b.slot)) return null;
  const ts = isoOrEmpty(b.ts);
  if (!ts) return null;
  return {
    id: typeof b.id === 'string' && /^[\w-]{1,40}$/.test(b.id) ? b.id : randomUUID(),
    ts,
    from: normalizePhone(b.from),
    slot: b.slot,
    status: 'requested', // nothing in this app performs the callback; see README
    // Which DATA_MODE the server was in when the booking was made ('' = recorded before this field existed).
    dataMode: SOURCES.includes(b.dataMode) ? b.dataMode : '',
  };
}

// ------------------------------------------------------------------ the store

const emptyData = () => ({ callers: Object.create(null), bookings: [], calls: [] });

function parseData(raw) {
  const body = JSON.parse(raw);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad_shape');
  if (typeof body.callers !== 'object' || body.callers === null || Array.isArray(body.callers)) throw new Error('bad_shape');
  if (!Array.isArray(body.bookings) || !Array.isArray(body.calls)) throw new Error('bad_shape');
  const data = emptyData();
  for (const [phone, rec] of Object.entries(body.callers)) {
    const p = normalizePhone(phone);
    const c = cleanCaller(rec);
    if (p && c) data.callers[p] = c;
  }
  data.bookings = body.bookings.map(cleanBooking).filter(Boolean).slice(-MAX_BOOKINGS);
  data.calls = body.calls.map(cleanCall).filter(Boolean).slice(-MAX_CALLS);
  return data;
}

/**
 * @param {{ path?: string, now?: () => Date, logger?: { log: Function } }} [options]
 */
export function createStore({ path: storePath, now = () => new Date(), logger = createLogger() } = {}) {
  const file = !storePath || storePath === MEMORY_PATH ? null : path.resolve(storePath);
  let data = emptyData();
  let writable = false; // true once a write to `file` has succeeded (or after a clean load)
  let lastError = file ? '' : 'memory_only';
  let recoveredFromCorrupt = false;

  function noteError(code) {
    if (code !== lastError) logger.log(`store: file not writable (${code}); using in-memory data`);
    lastError = code;
    writable = false;
  }

  function load() {
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err?.code !== 'ENOENT') noteError(err?.code ?? 'read_error');
      return; // missing file = fresh store
    }
    try {
      data = parseData(raw);
    } catch {
      recoveredFromCorrupt = true;
      data = emptyData();
      const aside = `${file}.corrupt-${now().getTime()}`;
      try {
        fs.renameSync(file, aside);
        logger.log('store: corrupt file moved aside; starting empty');
      } catch {
        logger.log('store: corrupt file could not be moved aside; starting empty');
      }
    }
  }

  function persist() {
    if (!file) return;
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
      fs.renameSync(tmp, file);
      writable = true;
      lastError = '';
    } catch (err) {
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        // ignore
      }
      noteError(err?.code ?? 'write_error');
    }
  }

  if (file) {
    load();
    persist(); // startup probe: creates dirs/file and tells us right away whether the disk is writable
  }

  const iso = () => now().toISOString();

  function pruneCallers() {
    const phones = Object.keys(data.callers);
    if (phones.length <= MAX_CALLERS) return;
    phones.sort((a, b) => Date.parse(data.callers[a].lastCallAt) - Date.parse(data.callers[b].lastCallAt));
    for (const p of phones.slice(0, phones.length - MAX_CALLERS)) delete data.callers[p];
  }

  return {
    get mode() {
      return file && writable ? 'file' : 'memory';
    },
    get info() {
      return { mode: this.mode, reason: this.mode === 'file' ? '' : lastError, recoveredFromCorrupt };
    },

    getCaller(phone) {
      const c = data.callers[normalizePhone(phone)];
      return c ? { ...c } : null;
    },

    /** Register an incoming call. Returns the caller's record from BEFORE this call (null if new). */
    touchCaller(phone, { name } = {}) {
      const p = normalizePhone(phone);
      if (!p) return null;
      const prev = data.callers[p] ? { ...data.callers[p] } : null;
      const at = iso();
      data.callers[p] = {
        ...(prev ?? cleanCaller({})),
        name: cleanName(name) || prev?.name || '',
        callCount: (prev?.callCount ?? 0) + 1,
        firstCallAt: prev?.firstCallAt || at,
        lastCallAt: at,
      };
      pruneCallers();
      persist();
      return prev;
    },

    /** Remember what the caller last asked for ({ lastIntent, lastCity, lastCrop }). */
    updateCaller(phone, fields = {}) {
      const p = normalizePhone(phone);
      if (!p) return;
      const cur = data.callers[p] ?? { ...cleanCaller({}), firstCallAt: iso(), lastCallAt: iso() };
      data.callers[p] = cleanCaller({
        ...cur,
        ...(fields.lastIntent !== undefined ? { lastIntent: fields.lastIntent } : {}),
        ...(fields.lastCity !== undefined ? { lastCity: fields.lastCity } : {}),
        ...(fields.lastCrop !== undefined ? { lastCrop: fields.lastCrop } : {}),
      });
      persist();
    },

    addBooking({ from, slot, dataMode } = {}) {
      const b = cleanBooking({ ts: iso(), from, slot, dataMode });
      if (!b) return null;
      data.bookings.push(b);
      if (data.bookings.length > MAX_BOOKINGS) data.bookings.splice(0, data.bookings.length - MAX_BOOKINGS);
      persist();
      return { ...b };
    },

    /** Append a call-log entry. `from`/`latencyMs` etc. are sanitized. Returns the stored entry. */
    logCall(entry = {}) {
      const c = cleanCall({ ts: iso(), ...entry });
      if (!c) return null;
      data.calls.push(c);
      if (data.calls.length > MAX_CALLS) data.calls.splice(0, data.calls.length - MAX_CALLS);
      persist();
      return { ...c };
    },

    /** Patch the `sms` field of an earlier entry (SMS finishes after the TwiML has been sent). */
    updateCall(id, { sms } = {}) {
      const c = data.calls.find((x) => x.id === id);
      if (!c || !SMS_VALUES.includes(sms)) return false;
      c.sms = sms;
      persist();
      return true;
    },

    /** All stored bookings, oldest first (full numbers: mask before showing/exporting). */
    listBookings() {
      return data.bookings.map((b) => ({ ...b }));
    },

    /** Everything the dashboard needs. Phone numbers are masked; names are never included. */
    stats() {
      const callers = Object.values(data.callers);
      return computeStats({
        calls: data.calls,
        bookings: data.bookings,
        callerTotals: { unique: callers.length, returning: callers.filter((c) => c.callCount > 1).length },
        storage: this.info,
        now: now(),
        callCap: MAX_CALLS,
      });
    },
  };
}
