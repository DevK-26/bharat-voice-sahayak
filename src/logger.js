// Structured logging: one JSON object per line on stdout.
//
//   {"ts":"2026-12-25T10:00:00.000Z","level":"info","event":"request","route":"POST /voice", ...}
//
// Guarantees (tested):
//  - Phone numbers are never written in full: any string that looks like one is masked to its last 4 digits.
//  - Fields whose NAME looks secret (token, secret, password, authorization, api key, signature, sid) are
//    replaced with "[redacted]" whatever their value.
//  - The logger never throws and never blocks the call path.
//
// This file deliberately imports nothing from the rest of the app so any module can use it.

const SECRET_KEY = /(token|secret|password|passwd|authorization|api[_-]?key|signature|sid|cookie|database[_-]?url)/i;
const PHONE_KEY = /^(from|to|phone|caller|msisdn)$/i;
// "+919876543210", "919876543210", "9876543210": 10-15 digits, optionally with a leading +.
const PHONE_IN_TEXT = /(?<![\w.])\+?\d{10,15}(?![\w])/g;
const MAX_STRING = 200;
const MAX_DEPTH = 4;

function maskDigits(match) {
  const digits = match.replace(/\D/g, '');
  return `${match.startsWith('+') ? '+' : ''}${'X'.repeat(Math.max(digits.length - 4, 0))}${digits.slice(-4)}`;
}

/** Mask anything that looks like a phone number inside free text. */
export function maskPhonesInText(text) {
  return String(text).replace(PHONE_IN_TEXT, maskDigits);
}

function scrubValue(value, key, depth) {
  if (key && SECRET_KEY.test(key)) return '[redacted]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    // Already-masked values (+XXXXXXXX3210) pass through unchanged; a raw number in a phone field is masked.
    const text = key && PHONE_KEY.test(key) && /^\+?\d{7,15}$/.test(value.trim()) ? maskDigits(value.trim()) : value;
    return maskPhonesInText(text).slice(0, MAX_STRING);
  }
  if (Array.isArray(value)) return depth >= MAX_DEPTH ? '[array]' : value.slice(0, 20).map((v) => scrubValue(v, '', depth + 1));
  if (typeof value === 'object') {
    if (depth >= MAX_DEPTH) return '[object]';
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrubValue(v, k, depth + 1);
    return out;
  }
  return String(value).slice(0, MAX_STRING);
}

/** Exposed for tests: the scrubbed copy of a fields object. */
export function scrubFields(fields = {}) {
  return scrubValue(fields, '', 0);
}

const writeStdout = (line) => process.stdout.write(`${line}\n`);

/**
 * @param {{ write?: (line: string) => void, now?: () => Date }} [options]
 *   `write` receives one complete JSON line (no trailing newline).
 */
export function createLogger({ write = writeStdout, now = () => new Date() } = {}) {
  function emit(level, event, fields) {
    try {
      const line = { ts: now().toISOString(), level, event: String(event).slice(0, 60), ...scrubFields(fields) };
      // Reserved keys must not be overridden by caller-supplied fields.
      line.level = level;
      line.event = String(event).slice(0, 60);
      write(JSON.stringify(line));
    } catch {
      // logging must never break a request
    }
  }
  return {
    info: (event, fields) => emit('info', event, fields),
    warn: (event, fields) => emit('warn', event, fields),
    error: (event, fields) => emit('error', event, fields),
    /** Compatibility with modules that take `{ log(message) }` (store, sms). */
    log: (message) => emit('info', 'log', { msg: String(message) }),
  };
}

/** A logger that records parsed lines (for tests): `const { logger, lines } = memoryLogger()`. */
export function memoryLogger() {
  const lines = [];
  const logger = createLogger({ write: (line) => lines.push(JSON.parse(line)) });
  return { logger, lines };
}

export const silentLogger = createLogger({ write() {} });
