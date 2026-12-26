// Configuration: environment variables only. No secrets in code.
//
// Secret-bearing fields (BharatData API key, Twilio SID/token/from-number, dashboard credentials,
// DATABASE_URL) are defined as NON-ENUMERABLE properties so that JSON.stringify(config),
// console.log(config) and util.inspect(config) never print them. Never log these values.

import { DEFAULT_LANG, normalizeLang } from './i18n.js';

function toPort(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : fallback;
}

function toTimeout(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Positive number (integers or decimals such as 0.5 tokens/second); anything else -> fallback. */
function toPositive(value, fallback) {
  const n = Number(String(value ?? '').trim());
  return String(value ?? '').trim() !== '' && Number.isFinite(n) && n > 0 ? n : fallback;
}

function toHops(value) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
}

function clean(value) {
  const v = typeof value === 'string' ? value.trim() : '';
  return v === '' ? undefined : v;
}

function secret(target, name, value) {
  Object.defineProperty(target, name, {
    value,
    enumerable: false,
    writable: false,
    configurable: false,
  });
}

/** Build a frozen config object from a given env (handy for tests). */
export function buildConfig(env = {}) {
  const publicBaseUrl = clean(env.PUBLIC_BASE_URL);
  const config = {
    port: toPort(env.PORT, 3000),
    publicBaseUrl: (publicBaseUrl ?? 'http://localhost:3000').replace(/\/+$/, ''),
    // True only when PUBLIC_BASE_URL was set explicitly (the default above is a local-dev placeholder).
    publicBaseUrlSet: publicBaseUrl !== undefined,
    dataMode: String(env.DATA_MODE ?? '').trim().toLowerCase() === 'live' ? 'live' : 'sample',
    bharatdataBaseUrl: (clean(env.BHARATDATA_BASE_URL) ?? 'http://127.0.0.1:8000').replace(/\/+$/, ''),
    bharatdataTimeoutMs: toTimeout(env.BHARATDATA_TIMEOUT_MS, 4000),
    twilioLanguage: clean(env.TWILIO_LANGUAGE) ?? 'hi-IN',
    twilioVoice: clean(env.TWILIO_VOICE),
    // 'hinglish' (default, Roman script), 'hindi' (Devanagari) or 'english'. Callers can switch per call.
    defaultLang: normalizeLang(env.DEFAULT_LANG) ?? DEFAULT_LANG,
    // ':memory:' = never touch disk (used by tests and as an explicit opt-out).
    storePath: clean(env.STORE_PATH) ?? './data/store.json',
    // Per-IP token buckets. burst = bucket size, perSec = refill rate. RATE_LIMIT=off disables both.
    rateLimit: Object.freeze({
      enabled: String(env.RATE_LIMIT ?? '').trim().toLowerCase() !== 'off',
      webhook: Object.freeze({
        burst: toPositive(env.RATE_LIMIT_WEBHOOK_BURST, 120),
        perSec: toPositive(env.RATE_LIMIT_WEBHOOK_PER_SEC, 30),
      }),
      api: Object.freeze({
        burst: toPositive(env.RATE_LIMIT_API_BURST, 60),
        perSec: toPositive(env.RATE_LIMIT_API_PER_SEC, 2),
      }),
    }),
    // Number of trusted reverse-proxy hops in front of this server (0 = none: use the socket address).
    trustProxy: toHops(env.TRUST_PROXY),
    // UNSAFE escape hatch for local testing: allow SMS even though webhooks are not signature-validated.
    // Only the exact value "1" counts.
    allowUnsignedSms: clean(env.ALLOW_UNSIGNED_SMS) === '1',
  };
  secret(config, 'bharatdataApiKey', clean(env.BHARATDATA_API_KEY));
  secret(config, 'twilioAccountSid', clean(env.TWILIO_ACCOUNT_SID));
  secret(config, 'twilioAuthToken', clean(env.TWILIO_AUTH_TOKEN));
  secret(config, 'twilioFromNumber', clean(env.TWILIO_FROM_NUMBER));
  secret(config, 'dashboardUser', clean(env.DASHBOARD_USER));
  secret(config, 'dashboardPassword', clean(env.DASHBOARD_PASSWORD));
  secret(config, 'databaseUrl', clean(env.DATABASE_URL));
  return Object.freeze(config);
}

/** 'enabled' | 'disabled' | 'misconfigured' (only one of DASHBOARD_USER / DASHBOARD_PASSWORD is set). */
export function dashboardAuthMode(config) {
  const u = Boolean(config?.dashboardUser);
  const p = Boolean(config?.dashboardPassword);
  if (u && p) return 'enabled';
  if (!u && !p) return 'disabled';
  return 'misconfigured';
}

/** Twilio signature validation is enforced only with BOTH an auth token and an explicit PUBLIC_BASE_URL. */
export function signatureEnforced(config) {
  return Boolean(config?.twilioAuthToken && config?.publicBaseUrlSet);
}

export const config = buildConfig(process.env);
