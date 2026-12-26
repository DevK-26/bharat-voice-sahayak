// Postgres storage adapter: a STUB in the sense that no driver ships with this repo and it has never been run
// against a real database. It is written against the smallest possible client contract,
//
//     client.query(text: string, params?: unknown[]) -> Promise<{ rows: object[] }>
//
// which `pg`'s Pool/Client satisfy, and it is unit-tested with a fake client (test/storage.test.js). All SQL is
// parameterized (values never get concatenated into query text). It implements the same async interface as the
// JSON store; see src/storage/index.js.

import { randomUUID } from 'node:crypto';
import { normalizePhone } from '../phone.js';
import { SCHEMA_STATEMENTS } from './schema.js';
import { computeStats } from './stats.js';
import { SMS_VALUES, cleanBooking, cleanCall, cleanCaller, MAX_BOOKINGS } from '../store.js';

const STATS_CALL_ROWS = 5000; // how many recent call rows feed the analytics (the JSON store caps at MAX_CALLS)

const iso = (v) => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : '');

const callerFromRow = (r) => ({
  name: r.name ?? '',
  callCount: Number(r.call_count) || 0,
  firstCallAt: iso(r.first_call_at),
  lastCallAt: iso(r.last_call_at),
  lastIntent: r.last_intent ?? '',
  lastCity: r.last_city ?? '',
  lastCrop: r.last_crop ?? '',
});

const callFromRow = (r) =>
  cleanCall({
    id: r.id, ts: iso(r.ts), from: r.phone, intent: r.intent, outcome: r.outcome, latencyMs: r.latency_ms,
    dataSource: r.data_source, crop: r.crop, city: r.city, sms: r.sms,
  });

const bookingFromRow = (r) => cleanBooking({ id: r.id, ts: iso(r.ts), from: r.phone, slot: r.slot, dataMode: r.data_mode });

/**
 * @param {{ client: { query: Function }, now?: () => Date, logger?: { log: Function } }} options
 */
export function createPostgresStore({ client, now = () => new Date(), logger = { log() {} } } = {}) {
  if (!client || typeof client.query !== 'function') throw new TypeError('createPostgresStore needs a client with query(text, params)');
  const q = (text, params = []) => client.query(text, params);
  let ready = null;
  let lastError = '';

  /** Create tables once. Called by the factory; also lazily before the first query. */
  const init = () => (ready ??= (async () => {
    for (const statement of SCHEMA_STATEMENTS) await q(statement);
  })().catch((err) => {
    ready = null; // allow a retry on the next call
    lastError = err?.code ?? 'schema_error';
    throw err;
  }));

  const run = async (text, params) => {
    await init();
    return q(text, params);
  };

  return {
    mode: 'postgres',
    get info() {
      return { mode: 'postgres', reason: lastError, recoveredFromCorrupt: false };
    },
    init,

    async getCaller(phone) {
      const p = normalizePhone(phone);
      if (!p) return null;
      const { rows } = await run('SELECT * FROM callers WHERE phone = $1', [p]);
      return rows[0] ? callerFromRow(rows[0]) : null;
    },

    /** Register an incoming call; returns the record from BEFORE this call (null if new). One atomic statement. */
    async touchCaller(phone, { name } = {}) {
      const p = normalizePhone(phone);
      if (!p) return null;
      const at = now().toISOString();
      const cleanedName = cleanCaller({ name }).name;
      const { rows } = await run(
        `WITH prev AS (SELECT * FROM callers WHERE phone = $1),
              up AS (
                INSERT INTO callers (phone, name, call_count, first_call_at, last_call_at)
                VALUES ($1, $2, 1, $3, $3)
                ON CONFLICT (phone) DO UPDATE
                  SET name = COALESCE(NULLIF($2, ''), callers.name),
                      call_count = callers.call_count + 1,
                      last_call_at = $3
                RETURNING phone)
         SELECT prev.* FROM up LEFT JOIN prev ON prev.phone = up.phone`,
        [p, cleanedName, at],
      );
      const prev = rows[0];
      return prev && prev.phone ? callerFromRow(prev) : null;
    },

    async updateCaller(phone, fields = {}) {
      const p = normalizePhone(phone);
      if (!p) return;
      const c = cleanCaller({ lastIntent: fields.lastIntent, lastCity: fields.lastCity, lastCrop: fields.lastCrop });
      const given = (k) => (fields[k] !== undefined ? c[k] : null);
      await run(
        `UPDATE callers SET last_intent = COALESCE($2, last_intent), last_city = COALESCE($3, last_city),
                            last_crop = COALESCE($4, last_crop) WHERE phone = $1`,
        [p, given('lastIntent'), given('lastCity'), given('lastCrop')],
      );
    },

    async addBooking({ from, slot, dataMode } = {}) {
      const b = cleanBooking({ id: randomUUID(), ts: now().toISOString(), from, slot, dataMode });
      if (!b) return null;
      await run('INSERT INTO bookings (id, ts, phone, slot, status, data_mode) VALUES ($1, $2, $3, $4, $5, $6)', [
        b.id, b.ts, b.from, b.slot, b.status, b.dataMode,
      ]);
      return { ...b };
    },

    async logCall(entry = {}) {
      const c = cleanCall({ ts: now().toISOString(), ...entry });
      if (!c) return null;
      await run(
        `INSERT INTO calls (id, ts, phone, intent, outcome, latency_ms, data_source, crop, city, sms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [c.id, c.ts, c.from, c.intent, c.outcome, c.latencyMs, c.dataSource, c.crop, c.city, c.sms],
      );
      return { ...c };
    },

    async updateCall(id, { sms } = {}) {
      if (!SMS_VALUES.includes(sms) || typeof id !== 'string') return false;
      const { rows } = await run('UPDATE calls SET sms = $2 WHERE id = $1 RETURNING id', [id, sms]);
      return rows.length > 0;
    },

    /** Bookings, oldest first. */
    async listBookings() {
      const { rows } = await run('SELECT * FROM (SELECT * FROM bookings ORDER BY ts DESC LIMIT $1) t ORDER BY ts ASC', [MAX_BOOKINGS]);
      return rows.map(bookingFromRow).filter(Boolean);
    },

    async stats() {
      const [callRows, counts] = await Promise.all([
        run('SELECT * FROM (SELECT * FROM calls ORDER BY ts DESC LIMIT $1) t ORDER BY ts ASC', [STATS_CALL_ROWS]),
        run('SELECT count(*) AS unique_callers, count(*) FILTER (WHERE call_count > 1) AS returning_callers FROM callers'),
      ]);
      const bookings = await this.listBookings();
      const c = counts.rows[0] ?? {};
      return computeStats({
        calls: callRows.rows.map(callFromRow).filter(Boolean),
        bookings,
        callerTotals: { unique: Number(c.unique_callers) || 0, returning: Number(c.returning_callers) || 0 },
        storage: this.info,
        now: now(),
        callCap: STATS_CALL_ROWS,
      });
    },

    async close() {
      if (typeof client.end === 'function') await client.end();
    },
  };
}
