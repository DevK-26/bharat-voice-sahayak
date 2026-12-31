// node:http webhook server.
//
// Request pipeline (each step can end the request):
//   1. classify the route            webhook | page | api | health | other
//   2. per-IP rate limit             (not for /health)             -> 429
//   3. webhook only: read the body (64 KB cap -> 413), then validate X-Twilio-Signature (when enforced) -> 403
//   4. dashboard/stats/CSV only: Basic auth (when configured)      -> 401 / 503
//   5. the route itself
// POST /api/demo/turn (the browser demo, src/demo.js) is an `api` route: it shares the API rate limiter, is public (no dashboard
// auth) and answers CORS for the landing page. It runs the same handleTurn() as /voice but records nothing and sends nothing.
// Any unexpected error ends in a fallback: webhooks get a spoken apology + hangup (HTTP 200, valid TwiML), browser
// routes get a friendly HTML page, API routes a generic JSON 500. Nothing internal ever leaks.
//
// Logging: one structured JSON line per request (see src/logger.js). Bodies, headers and secrets are never logged.

import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config as defaultConfig, dashboardAuthMode, signatureEnforced } from './config.js';
import { createDataClient } from './data/bharatdata.js';
import { SPEECH_HINTS, handleTurn, initialState } from './conversation.js';
import { dashboardCsp, renderDashboard, renderErrorPage } from './dashboard.js';
import { normalizeLang, speechLocale, t } from './i18n.js';
import { DEMO_MAX_BODY_BYTES, DEMO_MAX_TEXT_CHARS, createDemoSessions } from './demo.js';
import { createLogger } from './logger.js';
import { createRateLimiter } from './ratelimit.js';
import { DASHBOARD_REALM, checkBasicAuth, clientIp, validateTwilioSignature } from './security.js';
import { buildSummary, createSmsSender, isSmsConfigured, smsBlockReason } from './sms.js';
import { bookingsCsv } from './storage/stats.js';
import { createStorage } from './storage/index.js';
import { createStore, normalizePhone, maskPhone } from './store.js';
import { buildActionUrl, parseStateFromQuery, sayGather, sayHangup } from './twiml.js';

export const MAX_BODY_BYTES = 64 * 1024;
const DRAIN_LIMIT_BYTES = 1024 * 1024; // keep discarding an oversized upload up to here so the client can read our 413
const MEMORY_LOOKUP_TIMEOUT_MS = 1500; // caller-memory lookup must never stall the greeting

class BodyTooLarge extends Error {}
class BodyAborted extends Error {}

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    let size = 0;
    let tooLarge = Number.isFinite(declared) && declared > limit;
    const chunks = [];
    if (tooLarge) reject(new BodyTooLarge());
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit && !tooLarge) {
        tooLarge = true;
        chunks.length = 0;
        reject(new BodyTooLarge());
      }
      if (tooLarge) {
        if (size > DRAIN_LIMIT_BYTES) req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    // Invalid UTF-8 never throws: bad bytes become U+FFFD.
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
    // 'close' after 'end' is a no-op (already resolved); before it, the client went away mid-body.
    req.on('close', () => reject(new BodyAborted()));
  });
}

/** route table: "METHOD /path" -> [name, kind] */
const ROUTES = {
  'POST /voice': ['voice', 'webhook'],
  'POST /voice/respond': ['voice_respond', 'webhook'],
  'POST /voice/status': ['voice_status', 'webhook'],
  'GET /health': ['health', 'health'],
  'HEAD /health': ['health', 'health'],
  'GET /dashboard': ['dashboard', 'page'],
  'GET /api/stats': ['api_stats', 'api'],
  'GET /api/bookings.csv': ['api_bookings_csv', 'api'],
  'POST /api/demo/turn': ['demo_turn', 'api'],
  'OPTIONS /api/demo/turn': ['demo_preflight', 'api'],
};
const PROTECTED = new Set(['dashboard', 'api_stats', 'api_bookings_csv']);

// The landing page (GitHub Pages) calls the demo route from another origin. The route is public, uses no cookies or
// credentials and returns only SAMPLE-mode demo text, so any origin may read it. No other route gets these headers.
const DEMO_ROUTES = new Set(['demo_turn', 'demo_preflight']);
const DEMO_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'Retry-After',
  'Access-Control-Max-Age': '600',
};

const withTimeout = (promise, ms, fallback) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });

export function createServer({ config = defaultConfig, dataClient, store, smsSender, logger, clock = () => performance.now(), limiterNow, demo = {} } = {}) {
  const log = logger ?? createLogger();
  const client = dataClient ?? createDataClient({ config });
  const db = store ?? createStore({ path: config.storePath, logger: log });
  const sms = smsSender ?? createSmsSender({ config, logger: log });
  const pending = new Set(); // in-flight SMS sends and turn recordings
  const demoSessions = createDemoSessions(demo); // browser demo only; never touches `db` or `sms`

  const signatureOn = signatureEnforced(config);
  const authMode = dashboardAuthMode(config);
  const limiters = config.rateLimit?.enabled
    ? {
        webhook: createRateLimiter({ ...config.rateLimit.webhook, ...(limiterNow ? { now: limiterNow } : {}) }),
        api: createRateLimiter({ ...config.rateLimit.api, ...(limiterNow ? { now: limiterNow } : {}) }),
      }
    : null;

  const warned = { signature: false, auth: false };
  const warnSignatureDisabled = () =>
    log.warn('signature_validation_disabled', {
      msg: 'TWILIO_AUTH_TOKEN and PUBLIC_BASE_URL are not both set: webhook requests are NOT authenticated. Fine for local development; set both before exposing this server.',
    });
  const warnAuthDisabled = () =>
    log.warn('dashboard_auth_disabled', {
      msg: 'DASHBOARD_USER and DASHBOARD_PASSWORD are not set: /dashboard, /api/stats and /api/bookings.csv are open to anyone who can reach this server.',
    });
  // Warn at start-up and once more on the first affected request, so the line is easy to find in a log.
  if (!signatureOn) warnSignatureDisabled();
  if (authMode === 'disabled') warnAuthDisabled();
  if (authMode === 'misconfigured') {
    log.error('dashboard_auth_misconfigured', { msg: 'Only one of DASHBOARD_USER / DASHBOARD_PASSWORD is set. Protected routes answer 503 until both are set.' });
  }
  // SMS safety gate (src/sms.js): credentials alone are not enough while webhooks are unauthenticated.
  if (smsBlockReason(config) === 'unsigned_webhooks') {
    log.warn('sms_disabled_unsigned_webhooks', {
      msg: 'Twilio SMS variables are set but webhook signature validation is OFF (needs TWILIO_AUTH_TOKEN and an explicit PUBLIC_BASE_URL), so a forged From could make this server text any number. SMS is DISABLED (dry run). Set PUBLIC_BASE_URL, or ALLOW_UNSIGNED_SMS=1 for local testing only (unsafe).',
    });
  } else if (isSmsConfigured(config) && !signatureOn && config.allowUnsignedSms) {
    log.warn('unsigned_sms_allowed', {
      msg: 'ALLOW_UNSIGNED_SMS=1: SMS is ON while webhooks are NOT authenticated. UNSAFE: anyone who can reach this server can make it text any number. Local testing only.',
    });
  }
  if (!limiters) log.warn('rate_limit_disabled', { msg: 'RATE_LIMIT=off: no per-IP rate limiting.' });

  // ------------------------------------------------------------------- helpers

  // Background work (recording a turn, sending an SMS) must never become an unhandled rejection, which would
  // crash the process on Node >= 15.
  const track = (promise) => {
    const job = Promise.resolve(promise)
      .catch(() => log.warn('background_task_failed', { op: 'track' }))
      .finally(() => pending.delete(job));
    pending.add(job);
    return job;
  };

  /** Persistence and SMS must never break the call: swallow everything here (and note it, without detail). */
  const safely = async (op, fn) => {
    try {
      return await fn();
    } catch (err) {
      log.warn('side_effect_failed', { op, code: typeof err?.code === 'string' ? err.code.slice(0, 40) : 'error' });
      return undefined;
    }
  };

  const langOf = (state) => normalizeLang(state?.lang) ?? config.defaultLang;

  const twimlFor = (lang) => ({
    language: speechLocale(lang, config.twilioLanguage),
    // A configured voice is picked for the Hindi locale; English falls back to Twilio's default en-IN voice.
    voice: lang === 'english' ? undefined : config.twilioVoice,
  });

  const apology = (lang, key = 'error_apology') => sayHangup({ text: t(lang, key), ...twimlFor(lang) });

  function renderTurn(turn) {
    const lang = turn.lang;
    if (turn.action === 'hangup') return sayHangup({ text: turn.replyText, ...twimlFor(lang) });
    return sayGather({
      text: turn.replyText,
      actionUrl: buildActionUrl(config.publicBaseUrl, turn.state),
      hints: SPEECH_HINTS,
      noInputText: t(lang, 'no_input'),
      ...twimlFor(lang),
    });
  }

  const json = (status, body, headers) => ({ status, type: 'application/json; charset=utf-8', body: JSON.stringify(body), headers });
  const xml = (body, status = 200, headers) => ({ status, type: 'text/xml; charset=utf-8', body, headers });

  function htmlPage(status, title, message, headers = {}) {
    const nonce = randomBytes(16).toString('base64url');
    return {
      status,
      type: 'text/html; charset=utf-8',
      body: renderErrorPage({ nonce, status, title, message }),
      headers: {
        'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        'Cache-Control': 'no-store',
        ...headers,
      },
    };
  }

  const acceptsHtml = (req, pathname) => !pathname.startsWith('/api/') && /text\/html/i.test(String(req.headers.accept ?? ''));

  /** An error response shaped for who is asking: browsers get a page, API clients get JSON. */
  function errorOut(req, pathname, kind, status, code, title, message, headers) {
    if (kind === 'page' || (kind === 'other' && acceptsHtml(req, pathname))) return htmlPage(status, title, message, headers);
    return json(status, { error: code, ...(code === 'rate_limited' && headers?.['Retry-After'] ? { retryAfterSec: Number(headers['Retry-After']) } : {}) }, headers);
  }

  function sendSummary(from, payload, callId) {
    const body = buildSummary(payload);
    if (!from || !body) return;
    track(
      sms
        .send({ to: from, body })
        .catch(() => ({ sent: false, reason: 'error' }))
        .then(async (result) => {
          const dryRun = result.reason === 'not_configured' || result.reason === 'unsigned_webhooks';
          const status = result.sent ? 'sent' : dryRun ? 'not_configured' : 'failed';
          if (callId) await safely('update_call', () => db.updateCall(callId, { sms: status }));
        }),
    );
  }

  /** Record what happened on this turn (call log, caller memory, booking) and queue the SMS. Runs after the reply is built. */
  async function recordTurn({ from, turn, startedAt }) {
    const event = turn.event;
    if (!event) return;
    const entry = await safely('log_call', () =>
      db.logCall({
        from,
        intent: event.intent,
        outcome: event.outcome,
        latencyMs: clock() - startedAt,
        dataSource: event.dataSource ?? null,
        crop: event.crop ?? '',
        city: event.city ?? '',
      }),
    );
    if (from && event.remember) await safely('update_caller', () => db.updateCaller(from, event.remember));
    if (from && event.booking) await safely('add_booking', () => db.addBooking({ from, slot: event.booking.slot, dataMode: config.dataMode }));
    if (event.sms) sendSummary(from, event.sms, entry?.id);
  }

  /** Fields for the request log line. Numbers are masked; nothing the caller said is included. */
  function noteTurn(meta, turn, from) {
    const e = turn.event;
    meta.intent = e?.intent ?? null;
    meta.outcome = e?.outcome ?? null;
    meta.sample = e?.dataSource === 'sample' ? true : e?.dataSource === 'live' ? false : null;
    meta.lang = turn.lang;
    if (from) meta.caller = maskPhone(from);
  }

  // -------------------------------------------------------------------- routes

  async function handle(req, meta) {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      meta.route = 'bad_url';
      return json(400, { error: 'bad_request' });
    }
    const pathname = url.pathname;
    const [name, kind] = ROUTES[`${req.method} ${pathname}`] ?? ['not_found', 'other'];
    meta.route = name;
    if (name === 'not_found') meta.path = pathname.slice(0, 80);
    const ip = clientIp(req, config.trustProxy);
    const queryLang = normalizeLang(url.searchParams.get('lang')) ?? config.defaultLang;

    // 2. rate limit (health checks are exempt so uptime monitors never get throttled)
    if (limiters && kind !== 'health') {
      const verdict = (kind === 'webhook' ? limiters.webhook : limiters.api).take(ip);
      if (!verdict.allowed) {
        meta.outcome = 'rate_limited';
        log.warn('rate_limited', { route: name, ip, retryAfterSec: verdict.retryAfterSec });
        const headers = { 'Retry-After': String(verdict.retryAfterSec) };
        if (kind === 'webhook') return { ...xml(apology(queryLang, 'busy'), 429), headers };
        return errorOut(req, pathname, kind, 429, 'rate_limited', 'Too many requests', 'You are sending requests too quickly. Please wait a moment and try again.', headers);
      }
    }

    // 3. webhook: body + signature
    let form = null;
    if (kind === 'webhook') {
      try {
        form = new URLSearchParams(await readBody(req));
      } catch (err) {
        if (!(err instanceof BodyTooLarge)) throw err;
        meta.outcome = 'payload_too_large';
        return { ...xml(apology(queryLang), 413), headers: { Connection: 'close' } };
      }
      if (signatureOn) {
        const ok = validateTwilioSignature({
          authToken: config.twilioAuthToken,
          url: `${config.publicBaseUrl}${req.url}`,
          params: form,
          header: req.headers['x-twilio-signature'],
        });
        if (!ok) {
          meta.outcome = 'signature_rejected';
          log.warn('signature_rejected', { route: name, ip, reason: req.headers['x-twilio-signature'] ? 'mismatch' : 'missing_header' });
          return json(403, { error: 'invalid_signature' });
        }
      } else if (!warned.signature) {
        warned.signature = true;
        warnSignatureDisabled();
      }
    }

    // 4. dashboard / stats / CSV: Basic auth
    if (PROTECTED.has(name)) {
      if (authMode === 'misconfigured') {
        meta.outcome = 'auth_misconfigured';
        return errorOut(req, pathname, kind, 503, 'dashboard_auth_misconfigured', 'Dashboard unavailable', 'The dashboard login is not configured correctly. The server owner needs to set both DASHBOARD_USER and DASHBOARD_PASSWORD.');
      }
      if (authMode === 'enabled') {
        const header = req.headers.authorization;
        if (!checkBasicAuth(header, config.dashboardUser, config.dashboardPassword)) {
          meta.outcome = 'unauthorized';
          log.warn('auth_failed', { route: name, ip, reason: header ? 'bad_credentials' : 'missing_credentials' });
          return errorOut(req, pathname, kind, 401, 'unauthorized', 'Sign in required', 'This page needs a user name and password.', {
            'WWW-Authenticate': `Basic realm="${DASHBOARD_REALM}", charset="UTF-8"`,
          });
        }
      } else if (!warned.auth) {
        warned.auth = true;
        warnAuthDisabled();
      }
    }

    // 5. the route
    switch (name) {
      case 'health':
        return json(200, {
          ok: true,
          service: 'bharat-voice-sahayak',
          dataMode: config.dataMode,
          storage: db.mode,
          sms: sms.configured ? 'configured' : 'dry_run',
        });

      case 'api_stats':
        return json(200, await db.stats(), { 'Cache-Control': 'no-store' });

      case 'api_bookings_csv': {
        const csv = bookingsCsv(await db.listBookings());
        return { status: 200, type: 'text/csv; charset=utf-8', body: csv, headers: { 'Content-Disposition': 'attachment; filename="bookings.csv"', 'Cache-Control': 'no-store' } };
      }

      case 'dashboard': {
        const nonce = randomBytes(16).toString('base64url');
        return {
          status: 200,
          type: 'text/html; charset=utf-8',
          body: renderDashboard(nonce),
          headers: { 'Content-Security-Policy': dashboardCsp(nonce), 'Cache-Control': 'no-store' },
        };
      }

      case 'demo_preflight':
        return { status: 204, type: 'text/plain; charset=utf-8', body: '' };

      case 'demo_turn': {
        let raw;
        try {
          raw = await readBody(req, DEMO_MAX_BODY_BYTES);
        } catch (err) {
          if (!(err instanceof BodyTooLarge)) throw err;
          meta.outcome = 'payload_too_large';
          return errorOut(req, pathname, kind, 400, 'body_too_large', '', '', { Connection: 'close' });
        }
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          body = null;
        }
        // Reject by field, with a short machine code and never an echo of what was sent.
        const reject = (code) => {
          meta.outcome = 'bad_request';
          return errorOut(req, pathname, kind, 400, code, '', '');
        };
        if (!body || typeof body !== 'object' || Array.isArray(body)) return reject('invalid_json');
        const { sessionId, text, lang } = body;
        if (typeof text !== 'string') return reject('invalid_text');
        if (text.length > DEMO_MAX_TEXT_CHARS) return reject('text_too_long');
        if (sessionId != null && typeof sessionId !== 'string') return reject('invalid_session');
        if (lang != null && typeof lang !== 'string') return reject('invalid_lang');

        // Same engine as /voice. A single typed digit is a keypress ("press one"), anything else is speech.
        const input = /^\s*\d\s*$/.test(text) ? { digits: text.trim() } : { utterance: text };
        const live = demoSessions.get(sessionId);
        let id = sessionId;
        let turn;
        if (live) {
          turn = await handleTurn({ state: live.state, ...input, dataClient: client, defaultLang: live.defaultLang });
        } else {
          // Unknown, expired or missing session: a fresh call. Whatever was typed is not answered; the greeting is.
          const defaultLang = normalizeLang(lang) ?? config.defaultLang;
          turn = await handleTurn({ state: initialState(), dataClient: client, defaultLang });
          id = demoSessions.create({ state: turn.state, defaultLang });
        }
        if (turn.action === 'hangup') demoSessions.end(id);
        else if (live) demoSessions.update(id, turn.state);
        noteTurn(meta, turn, null); // intent, outcome, sample, lang only: never the text
        return json(
          200,
          {
            sessionId: id,
            replyText: turn.replyText,
            action: turn.action,
            lang: turn.lang,
            sample: config.dataMode !== 'live' || turn.event?.dataSource === 'sample',
            dataMode: config.dataMode,
          },
          { 'Cache-Control': 'no-store' },
        );
      }

      case 'voice': {
        const startedAt = clock();
        const from = normalizePhone(form.get('From'));
        // Look the caller up BEFORE counting this call, so "returning" means a previous call exists.
        const previous = from ? await withTimeout((async () => db.touchCaller(from, { name: form.get('CallerName') ?? '' }))(), MEMORY_LOOKUP_TIMEOUT_MS, null) : null;
        const turn = await handleTurn({ state: initialState(), dataClient: client, memory: previous ?? undefined, defaultLang: config.defaultLang });
        const out = xml(renderTurn(turn));
        noteTurn(meta, turn, from);
        track(recordTurn({ from, turn, startedAt }));
        return out;
      }

      case 'voice_respond': {
        const startedAt = clock();
        const from = normalizePhone(form.get('From'));
        const state = parseStateFromQuery(url.searchParams);
        try {
          const turn = await handleTurn({
            state,
            utterance: form.get('SpeechResult') ?? '',
            digits: form.get('Digits') ?? '',
            dataClient: client,
            defaultLang: config.defaultLang,
          });
          const out = xml(renderTurn(turn));
          noteTurn(meta, turn, from);
          track(recordTurn({ from, turn, startedAt }));
          return out;
        } catch {
          // Fail gracefully on the call itself; never leak internals.
          meta.intent = 'unknown';
          meta.outcome = 'error';
          track(safely('log_call', () => db.logCall({ from, intent: 'unknown', outcome: 'error', latencyMs: clock() - startedAt })));
          return xml(apology(langOf(state)));
        }
      }

      case 'voice_status': {
        const status = (form.get('CallStatus') ?? '').replace(/[^\w-]/g, '').slice(0, 30);
        if (status) log.info('call_status', { status });
        return { status: 200, type: 'text/plain; charset=utf-8', body: '' };
      }

      default:
        return errorOut(req, pathname, kind, 404, 'not_found', 'Page not found', 'We could not find that page. The dashboard link below should help.');
    }
  }

  /** Last resort when `handle` throws. Never reveals the error. */
  function fallback(req) {
    let pathname = '';
    let lang = config.defaultLang;
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      pathname = url.pathname;
      lang = normalizeLang(url.searchParams.get('lang')) ?? lang;
    } catch {
      // keep defaults
    }
    const kind = (ROUTES[`${req.method} ${pathname}`] ?? [])[1] ?? 'other';
    // Twilio must still get valid TwiML: the caller hears an apology, not a crash.
    if (kind === 'webhook') return xml(apology(lang));
    return errorOut(req, pathname, kind, 500, 'internal_error', 'Something went wrong', 'Something went wrong on our side. Please try again in a moment.');
  }

  const server = http.createServer(async (req, res) => {
    const startedAt = clock();
    const meta = { route: 'unmatched' };
    let out;
    try {
      out = await handle(req, meta);
    } catch (err) {
      meta.error = typeof err?.code === 'string' ? err.code.slice(0, 40) : 'unhandled';
      out = fallback(req);
    }
    if (DEMO_ROUTES.has(meta.route)) out = { ...out, headers: { ...DEMO_CORS, ...out.headers } }; // errors and 429s too, so the page can read them
    try {
      res.writeHead(out.status, {
        'Content-Type': out.type,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        ...out.headers,
      });
      res.end(out.body);
    } catch {
      res.destroy();
    }
    log.info('request', {
      method: req.method,
      ...meta,
      status: out.status,
      latencyMs: Math.round((clock() - startedAt) * 100) / 100,
    });
  });
  // Slow-body protection (a Twilio webhook body arrives in one packet).
  server.headersTimeout = 15000;
  server.requestTimeout = 30000;

  /** Resolves when all queued SMS sends and turn recordings have finished (tests; graceful shutdown). */
  server.idle = async () => {
    while (pending.size > 0) await Promise.allSettled([...pending]);
  };
  server.smsIdle = server.idle; // older name, kept for existing tests
  server.demoSessionCount = () => demoSessions.size; // tests
  server.store = db;
  server.log = log;
  return server;
}

// Only listen when run directly (node src/server.js), not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const log = createLogger();
  const store = await createStorage({ config: defaultConfig, logger: log });
  const server = createServer({ config: defaultConfig, store, logger: log });
  server.listen(defaultConfig.port, () => {
    log.info('listening', {
      port: server.address().port,
      dataMode: defaultConfig.dataMode,
      storage: store.mode,
      lang: defaultConfig.defaultLang,
      sms: smsBlockReason(defaultConfig) === null ? 'configured' : 'dry_run',
      webhookAuth: signatureEnforced(defaultConfig) ? 'twilio_signature' : 'none',
      dashboardAuth: dashboardAuthMode(defaultConfig),
      rateLimit: Boolean(defaultConfig.rateLimit.enabled),
    });
    if (defaultConfig.dataMode === 'sample') {
      log.warn('sample_data_mode', { msg: 'Running on SAMPLE data only. Answers are demo values, not real prices/AQI.' });
    }
  });
  // Render sends SIGTERM on deploys: stop accepting, let in-flight work finish, then exit.
  process.on('SIGTERM', () => {
    log.info('shutdown', { signal: 'SIGTERM' });
    server.close();
    server.idle().finally(() => process.exit(0));
  });
}
