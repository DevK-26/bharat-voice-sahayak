// Request authentication helpers: Twilio signature validation, dashboard Basic auth, client IP.
// Node built-ins only (node:crypto). Nothing here logs; callers decide what to record (never secrets).

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// ------------------------------------------------------------ constant-time comparison

/**
 * Timing-safe string equality that does not leak the length: both sides are hashed to 32 bytes first, so
 * timingSafeEqual always compares equal-length buffers.
 */
export function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a ?? ''), 'utf8').digest();
  const hb = createHash('sha256').update(String(b ?? ''), 'utf8').digest();
  return timingSafeEqual(ha, hb);
}

// ------------------------------------------------------- Twilio request signature

/**
 * Twilio's documented algorithm for form-encoded webhooks:
 *   1. take the full URL Twilio requested (scheme, host, path and query string);
 *   2. sort the POST parameters by name and append each name immediately followed by its value;
 *   3. HMAC-SHA1 the result with the account Auth Token and base64-encode it.
 * `params` is a URLSearchParams or a plain object. A repeated name contributes its values in sorted order.
 */
export function twilioSignature(authToken, url, params) {
  const groups = new Map();
  const entries = params instanceof URLSearchParams ? [...params.entries()] : Object.entries(params ?? {}).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]));
  for (const [k, v] of entries) {
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(String(v));
  }
  let data = String(url);
  for (const key of [...groups.keys()].sort()) {
    for (const value of groups.get(key).sort()) data += key + value;
  }
  return createHmac('sha1', String(authToken)).update(data, 'utf8').digest('base64');
}

/** @returns {boolean} true only for a present header equal to the expected signature (timing-safe). */
export function validateTwilioSignature({ authToken, url, params, header }) {
  if (!authToken || typeof header !== 'string' || header === '') return false;
  return safeEqual(twilioSignature(authToken, url, params), header);
}

// ------------------------------------------------------------- dashboard Basic auth

export const DASHBOARD_REALM = 'Bharat Voice Sahayak dashboard';

/** Parse "Basic base64(user:password)" -> { user, password } | null. The password may contain ':'. */
export function parseBasicAuth(header) {
  if (typeof header !== 'string') return null;
  const m = /^Basic +([A-Za-z0-9+/=_-]+)$/i.exec(header.trim());
  if (!m) return null;
  let decoded;
  try {
    decoded = Buffer.from(m[1], 'base64').toString('utf8');
  } catch {
    return null;
  }
  const i = decoded.indexOf(':');
  if (i < 0) return null;
  return { user: decoded.slice(0, i), password: decoded.slice(i + 1) };
}

/**
 * Check a Basic Authorization header against the configured credentials. Both fields are always compared
 * (no early exit on a wrong user name) with timing-safe comparisons.
 */
export function checkBasicAuth(header, user, password) {
  const given = parseBasicAuth(header);
  const userOk = safeEqual(given?.user ?? '', user);
  const passOk = safeEqual(given?.password ?? '', password);
  return Boolean(given) && userOk && passOk;
}

// ------------------------------------------------------------------- client address

/**
 * The address to rate-limit / log. Without a trusted proxy this is the socket address (X-Forwarded-For is
 * client-controlled and ignored). With `trustProxy` = N hops, the N-th entry from the RIGHT of X-Forwarded-For
 * is used: that is the one appended by your own outermost proxy, so a client cannot spoof it by adding entries.
 */
export function clientIp(req, trustProxy = 0) {
  const socketIp = req.socket?.remoteAddress ?? 'unknown';
  if (!trustProxy) return socketIp;
  const forwarded = String(req.headers?.['x-forwarded-for'] ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const hit = forwarded[forwarded.length - trustProxy];
  return hit ? hit.slice(0, 64) : socketIp;
}
