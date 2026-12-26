// Pure analytics over call-log / booking rows. Shared by every storage adapter, so the JSON store and the
// Postgres adapter report identical numbers for identical rows. Nothing here invents a value: an empty log
// gives zeros, null averages and a null ratio, never a placeholder.

import { maskPhone } from '../phone.js';
import { toCsv } from '../csv.js';

const RECENT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Count rows by a string field into a plain object (null-prototype-safe keys come from sanitized slugs). */
function countBy(rows, field) {
  const out = {};
  for (const r of rows) out[r[field]] = (out[r[field]] ?? 0) + 1;
  return out;
}

/** Calls (greeting turns) per UTC day for the 7 days ending today, oldest first. Zero days are included. */
export function lastSevenDays(calls, now) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = [];
  for (let i = 6; i >= 0; i -= 1) days.push({ date: new Date(today - i * DAY_MS).toISOString().slice(0, 10), calls: 0 });
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const c of calls) {
    if (c.intent !== 'greeting') continue;
    const day = byDate.get(String(c.ts).slice(0, 10));
    if (day) day.calls += 1;
  }
  return days;
}

/**
 * @param {{ calls: object[], bookings: object[], callerTotals: { unique: number, returning: number },
 *           storage: object, now: Date, callCap: number }} input  rows are already-sanitized store rows
 */
export function computeStats({ calls, bookings, callerTotals, storage, now, callCap }) {
  const answers = calls.filter((c) => c.dataSource);
  const sample = answers.filter((c) => c.dataSource === 'sample').length;
  const live = answers.filter((c) => c.dataSource === 'live').length;
  const sms = { sent: 0, not_configured: 0, failed: 0 };
  for (const c of calls) if (c.sms) sms[c.sms] += 1;
  const latencies = calls.map((c) => c.latencyMs);
  const view = (c) => ({
    ts: c.ts,
    from: maskPhone(c.from),
    intent: c.intent,
    outcome: c.outcome,
    latencyMs: c.latencyMs,
    dataSource: c.dataSource,
    crop: c.crop,
    city: c.city,
    sms: c.sms,
  });
  return {
    generatedAt: now.toISOString(),
    storage,
    totals: {
      calls: calls.filter((c) => c.intent === 'greeting').length,
      turnsLogged: calls.length,
      uniqueCallers: callerTotals.unique,
      returningCallers: callerTotals.returning,
      bookings: bookings.length,
    },
    outcomes: countBy(calls, 'outcome'),
    // Logged turns by intent ("greeting" = a call started, "language" = a language switch, "unknown" = not understood).
    intents: countBy(calls, 'intent'),
    dataSources: { sample, live },
    // Share of data answers that came from SAMPLE data; null until at least one answer exists.
    sampleShare: answers.length ? sample / answers.length : null,
    bookingsBySlot: countBy(bookings, 'slot'),
    sms,
    avgLatencyMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
    last7Days: lastSevenDays(calls, now),
    // The call log is a capped window, so older activity may be missing from every count above.
    window: { turnsLogged: calls.length, capacity: callCap, truncated: calls.length >= callCap },
    recentCalls: calls.slice(-RECENT).reverse().map(view),
    recentBookings: bookings
      .slice(-RECENT)
      .reverse()
      .map((b) => ({ ts: b.ts, from: maskPhone(b.from), slot: b.slot, status: b.status, dataMode: b.dataMode ?? '' })),
  };
}

export const BOOKING_CSV_HEADERS = ['id', 'time_utc', 'caller_masked', 'slot', 'status', 'data_mode', 'sample_flag', 'note'];
const BOOKING_NOTE = 'Demo service: nobody phones the caller back';

/**
 * Bookings as CSV. Numbers are masked. `sample_flag` is SAMPLE when the booking was made while the server ran
 * on DATA_MODE=sample, "live-mode" when it ran on live data, and "unknown" for rows stored before the mode was
 * recorded. Every row also says that no callback is performed.
 */
export function bookingsCsv(bookings) {
  const flag = (mode) => (mode === 'sample' ? 'SAMPLE' : mode === 'live' ? 'live-mode' : 'unknown');
  return toCsv(
    BOOKING_CSV_HEADERS,
    bookings.map((b) => [b.id, b.ts, maskPhone(b.from), b.slot, b.status, b.dataMode || 'unknown', flag(b.dataMode), BOOKING_NOTE]),
  );
}
