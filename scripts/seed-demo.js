#!/usr/bin/env node
// Seed the JSON store with clearly labelled DEMO data, so the dashboard, /api/stats and the bookings CSV have
// something to show before any real call exists.
//
//   node scripts/seed-demo.js                add demo data (does nothing if demo data is already there)
//   node scripts/seed-demo.js --reset        remove existing demo data, then add a fresh set
//   node scripts/seed-demo.js --clear        remove demo data only
//   node scripts/seed-demo.js --store FILE   use FILE instead of $STORE_PATH / ./data/store.json
//
// What is "demo": callers named "Demo Caller N" whose numbers are +9100000000NN (an unassigned range, never a
// real subscriber), and every call-log row and booking made from those numbers. Everything else in the file is
// left exactly as it was, which is what makes --reset/--clear safe to run next to real data.
//
// Honesty rules baked in:
//   - every answer is SAMPLE (dataSource 'sample'), every booking has dataMode 'sample' (CSV flag: SAMPLE),
//     every SMS status is 'not_configured' (a dry run, never "sent");
//   - latency is stored as 0: these are NOT measurements, so the average latency of a seeded dashboard means
//     nothing. Do not screenshot a seeded dashboard as evidence of usage.
//
// Only the JSON store is handled. The Postgres adapter (a PLANNED stub) is not touched. Stop the server first:
// it keeps its own copy in memory and would overwrite this file on its next write. This script is not copied
// into the Docker image (the Dockerfile ships src/ only): run it from a checkout.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createStore, normalizePhone } from '../src/store.js';

export const DEMO_PHONE_PREFIX = '+9100000000'; // + two digits = 13 characters
export const DEMO_CALLER_COUNT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

export const demoPhone = (n) => `${DEMO_PHONE_PREFIX}${String(n).padStart(2, '0')}`;
export const demoName = (n) => `Demo Caller ${n}`;
export const isDemoPhone = (value) => {
  const p = normalizePhone(value);
  return p.length === DEMO_PHONE_PREFIX.length + 2 && p.startsWith(DEMO_PHONE_PREFIX);
};

// One entry per demo call, oldest first. Only combinations the SAMPLE data actually has (see src/data/sample-data.js).
const SCENARIOS = [
  { caller: 1, daysAgo: 6, steps: [{ mandi: ['wheat', 'meerut'] }] },
  { caller: 2, daysAgo: 5, steps: [{ aqi: 'delhi' }] },
  { caller: 1, daysAgo: 4, steps: [{ mandi: ['wheat', 'meerut'] }, { booking: 'morning' }] },
  { caller: 3, daysAgo: 3, steps: [{ mandi: ['onion', 'delhi'] }] },
  { caller: 4, daysAgo: 2, steps: [{ aqi: 'meerut' }, { booking: 'evening' }] },
  { caller: 2, daysAgo: 1, steps: [{ mandi: ['tomato', 'meerut'] }] },
  { caller: 5, daysAgo: 1, steps: [{ aqi: 'mumbai' }, { mandi: ['potato', 'agra'] }, { booking: 'afternoon' }] },
  { caller: 3, daysAgo: 0, steps: [{ aqi: 'bengaluru' }] },
];

// ------------------------------------------------------------------ raw file access (for removal only)

class UnreadableStore extends Error {}

function readRaw(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw new UnreadableStore(`cannot read ${file} (${err?.code ?? 'error'})`);
  }
  try {
    const body = JSON.parse(text);
    const ok = body && typeof body === 'object' && body.callers && typeof body.callers === 'object' && !Array.isArray(body.callers) && Array.isArray(body.bookings) && Array.isArray(body.calls);
    if (!ok) throw new Error('shape');
    return body;
  } catch {
    // Never "repair" by overwriting: the user may want to look at this file.
    throw new UnreadableStore(`${file} is not a valid store file; leaving it untouched`);
  }
}

function writeRaw(file, body) {
  const tmp = `${file}.${process.pid}.seed.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(body), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** Remove demo rows from the store file. Returns what was removed and how much non-demo data was left alone. */
function removeDemo(file) {
  const body = readRaw(file);
  const none = { callers: 0, calls: 0, bookings: 0 };
  if (!body) return { removed: none, untouched: none };
  const keep = (row) => !isDemoPhone(row?.from);
  const callers = Object.fromEntries(Object.entries(body.callers).filter(([phone]) => !isDemoPhone(phone)));
  const calls = body.calls.filter(keep);
  const bookings = body.bookings.filter(keep);
  const removed = {
    callers: Object.keys(body.callers).length - Object.keys(callers).length,
    calls: body.calls.length - calls.length,
    bookings: body.bookings.length - bookings.length,
  };
  if (removed.callers || removed.calls || removed.bookings) writeRaw(file, { ...body, callers, calls, bookings });
  return { removed, untouched: { callers: Object.keys(callers).length, calls: calls.length, bookings: bookings.length } };
}

function hasDemo(file) {
  const body = readRaw(file);
  return Boolean(body) && Object.keys(body.callers).some(isDemoPhone);
}

// ------------------------------------------------------------------ seeding

/**
 * @param {{ file: string, reset?: boolean, clear?: boolean, now?: Date }} options
 * @returns {{ action: 'seeded'|'cleared'|'skipped', removed: object, untouched: object, added: object }}
 */
export function seedDemo({ file, reset = false, clear = false, now = new Date() } = {}) {
  if (!file) throw new TypeError('file is required');
  const empty = { callers: 0, calls: 0, bookings: 0 };
  let removed = empty;
  let untouched = empty;

  if (reset || clear) ({ removed, untouched } = removeDemo(file));
  if (clear) return { action: 'cleared', removed, untouched, added: empty };
  if (!reset && hasDemo(file)) return { action: 'skipped', removed, untouched, added: empty };

  let clock = now;
  const store = createStore({ path: file, now: () => clock, logger: { log() {} } });
  const startCalls = store.stats().totals.turnsLogged;
  const startBookings = store.listBookings().length;
  const noon = (daysAgo) => {
    const d = new Date(now.getTime() - daysAgo * DAY_MS);
    d.setUTCHours(12, 0, 0, 0);
    return d;
  };
  const seen = new Set();

  for (const [i, sc] of SCENARIOS.entries()) {
    // Noon UTC of that day, one minute apart per scenario; never in the future.
    clock = new Date(Math.min(noon(sc.daysAgo).getTime() + i * 60000, now.getTime() - 1000));
    const from = demoPhone(sc.caller);
    const returning = seen.has(sc.caller);
    seen.add(sc.caller);
    store.touchCaller(from, { name: demoName(sc.caller) });
    store.logCall({ from, intent: 'greeting', outcome: returning ? 'returning_greeted' : 'greeted' });

    for (const step of sc.steps) {
      if (step.booking) {
        store.logCall({ from, intent: 'booking', outcome: 'booked', sms: 'not_configured' });
        store.addBooking({ from, slot: step.booking, dataMode: 'sample' });
        continue;
      }
      const [crop, city] = step.mandi ?? ['', step.aqi];
      const intent = step.mandi ? 'mandi' : 'aqi';
      store.logCall({ from, intent, outcome: 'answered', dataSource: 'sample', crop, city, sms: 'not_configured' });
      store.updateCaller(from, { lastIntent: intent, lastCity: city, lastCrop: crop });
    }
  }

  return {
    action: 'seeded',
    removed,
    untouched,
    added: {
      callers: seen.size,
      calls: store.stats().totals.turnsLogged - startCalls,
      bookings: store.listBookings().length - startBookings,
    },
  };
}

// ------------------------------------------------------------------ command line

const USAGE = `Usage: node scripts/seed-demo.js [--reset | --clear] [--store FILE]
  (no flag)     add demo data; does nothing if demo data is already in the store
  --reset       remove existing demo data, then add a fresh set
  --clear       remove demo data only
  --store FILE  store file (default: $STORE_PATH, else ./data/store.json)`;

export function main(argv, env = {}, io = { out: console.log, err: console.error }) {
  let reset = false;
  let clear = false;
  let file = '';
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--reset') reset = true;
    else if (a === '--clear') clear = true;
    else if (a === '--store' && argv[i + 1]) file = argv[(i += 1)];
    else if (a === '--help' || a === '-h') { io.out(USAGE); return 0; }
    else { io.err(`Unknown argument: ${a}\n${USAGE}`); return 2; }
  }
  if (reset && clear) { io.err(`Use --reset or --clear, not both.\n${USAGE}`); return 2; }
  file ||= (env.STORE_PATH ?? '').trim() || './data/store.json';
  if (file === ':memory:') {
    io.err('STORE_PATH is :memory: (nothing is written to disk), so there is nothing to seed. Point --store at a file.');
    return 1;
  }
  const resolved = path.resolve(file);

  let r;
  try {
    r = seedDemo({ file: resolved, reset, clear });
  } catch (err) {
    io.err(err instanceof UnreadableStore ? err.message : `seed failed (${err?.code ?? 'error'})`);
    return 1;
  }
  const n = (o) => `${o.callers} callers, ${o.calls} call-log rows, ${o.bookings} bookings`;
  io.out(`Store: ${resolved}`);
  if (r.removed.callers || r.removed.calls || r.removed.bookings) io.out(`Removed demo data: ${n(r.removed)}.`);
  if (reset || clear) io.out(`Left untouched (not demo): ${n(r.untouched)}.`);
  if (r.action === 'skipped') io.out('Demo data is already in this store; nothing changed. Use --reset to replace it.');
  if (r.action === 'cleared') io.out('Demo data cleared.');
  if (r.action === 'seeded') {
    io.out(`Seeded DEMO data: ${n(r.added)}.`);
    io.out(`  Callers are "Demo Caller 1..${DEMO_CALLER_COUNT}" with numbers ${demoPhone(1)}..${demoPhone(DEMO_CALLER_COUNT)} (not real numbers).`);
    io.out('  Every answer is SAMPLE data, every booking is flagged SAMPLE, every SMS is a dry run, latency is 0 (not a measurement).');
    io.out('  Remove it with: node scripts/seed-demo.js --clear');
  }
  io.out('Stop the server before seeding, and restart it afterwards: a running server holds its own copy of the store.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2), process.env);
}
