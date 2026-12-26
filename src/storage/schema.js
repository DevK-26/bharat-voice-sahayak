// Postgres schema for the (PLANNED) Postgres adapter. Idempotent: safe to run on every start.
// NOT yet run against a real database: it is checked only by reading it and by the fake-client unit tests.
// Phone numbers are stored as given (E.164) because caller memory looks callers up by number; see README
// "Production stack" for the privacy options (hashing the key, retention).

export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS callers (
  phone         TEXT PRIMARY KEY,
  name          TEXT NOT NULL DEFAULT '',
  call_count    INTEGER NOT NULL DEFAULT 0 CHECK (call_count >= 0),
  first_call_at TIMESTAMPTZ,
  last_call_at  TIMESTAMPTZ,
  last_intent   TEXT NOT NULL DEFAULT '' CHECK (last_intent IN ('', 'mandi', 'aqi')),
  last_city     TEXT NOT NULL DEFAULT '',
  last_crop     TEXT NOT NULL DEFAULT ''
)`,
  `CREATE TABLE IF NOT EXISTS bookings (
  id        TEXT PRIMARY KEY,
  ts        TIMESTAMPTZ NOT NULL,
  phone     TEXT NOT NULL DEFAULT '',
  slot      TEXT NOT NULL CHECK (slot IN ('morning', 'afternoon', 'evening')),
  status    TEXT NOT NULL DEFAULT 'requested',
  data_mode TEXT NOT NULL DEFAULT '' CHECK (data_mode IN ('', 'sample', 'live'))
)`,
  'CREATE INDEX IF NOT EXISTS bookings_ts_idx ON bookings (ts DESC)',
  `CREATE TABLE IF NOT EXISTS calls (
  id          TEXT PRIMARY KEY,
  ts          TIMESTAMPTZ NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',
  intent      TEXT NOT NULL,
  outcome     TEXT NOT NULL,
  latency_ms  INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  data_source TEXT CHECK (data_source IN ('sample', 'live')),
  crop        TEXT NOT NULL DEFAULT '',
  city        TEXT NOT NULL DEFAULT '',
  sms         TEXT CHECK (sms IN ('sent', 'not_configured', 'failed'))
)`,
  'CREATE INDEX IF NOT EXISTS calls_ts_idx ON calls (ts DESC)',
];
