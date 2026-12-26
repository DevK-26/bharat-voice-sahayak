// SMS summary via the Twilio REST API (fetch only, no SDK).
//
// Sends ONLY when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER are all set AND webhook
// signature validation is enforced (TWILIO_AUTH_TOKEN + an explicit PUBLIC_BASE_URL), or the unsafe local-testing
// switch ALLOW_UNSIGNED_SMS=1 is set. Without validation anyone could forge `From` and make us text that number.
// Otherwise it is a dry run: nothing leaves the process and the result says so
// ({ sent: false, reason: 'not_configured' } or 'unsigned_webhooks'). `sent: true` is returned only after Twilio
// answered 2xx. The auth token is never logged and never appears in a result.
//
// Never throws; callers do not need to guard it, and the server never awaits it on the call path.

import { signatureEnforced } from './config.js';
import { SAMPLE_SOURCE_LABEL } from './data/sample-data.js';
import { SLOTS, speakDate } from './conversation.js';
import { normalizePhone } from './store.js';

const SMS_TIMEOUT_MS = 5000;
const MAX_BODY_CHARS = 600;

export function isSmsConfigured(config) {
  return Boolean(config?.twilioAccountSid && config?.twilioAuthToken && config?.twilioFromNumber);
}

/**
 * Why SMS is not going out, or null when it may. 'not_configured' = Twilio SMS variables incomplete;
 * 'unsigned_webhooks' = credentials set but webhooks are unauthenticated and ALLOW_UNSIGNED_SMS is not 1.
 */
export function smsBlockReason(config) {
  if (!isSmsConfigured(config)) return 'not_configured';
  if (!signatureEnforced(config) && !config?.allowUnsignedSms) return 'unsigned_webhooks';
  return null;
}

const SAMPLE_LABEL = '[SAMPLE DATA - sirf demo ke liye, asli bhaav/AQI nahi hai]';

/**
 * Hinglish summary (Roman script, ASCII-friendly) of what the caller was just told.
 * Includes the data date and, for sample data, an unmissable SAMPLE label. Returns '' if there is
 * nothing to summarise.
 * @param {{ type: 'mandi'|'aqi'|'booking', result?: object, cropHindi?: string, cityDisplay?: string, slot?: string }} payload
 */
export function buildSummary(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const head = 'Bharat Voice Sahayak:';

  if (payload.type === 'booking') {
    const slot = SLOTS[payload.slot];
    if (!slot) return '';
    return `${head} aapki callback request ${slot.hindi} ke liye note kar li gayi hai. (Demo service: asli callback abhi nahi hoga.)`;
  }

  const r = payload.result;
  if (!r || !r.found) return '';
  const label = r.isSample ? ` ${SAMPLE_LABEL}` : '';
  const source = r.source ?? (r.isSample ? SAMPLE_SOURCE_LABEL : '');

  if (payload.type === 'mandi') {
    const where = [r.mandi, r.state].filter(Boolean).join(', ') || payload.cityDisplay;
    const range =
      Number.isFinite(r.minPrice) && Number.isFinite(r.maxPrice) ? ` Kam se kam Rs ${r.minPrice}, zyada se zyada Rs ${r.maxPrice}.` : '';
    return (
      `${head}${label} ${payload.cropHindi} ka bhaav, ${where}, data date ${speakDate(r.date) || 'maloom nahi'}.` +
      `${range} Aam bhaav Rs ${r.modalPrice} prati quintal. Source: ${source}.`
    ).slice(0, MAX_BODY_CHARS);
  }

  if (payload.type === 'aqi') {
    const when = speakDate(r.timestamp);
    return (
      `${head}${label} ${r.city || payload.cityDisplay} ka AQI ${Math.round(r.aqi)} (${r.category})` +
      `${when ? `, data date ${when}` : ''}. ${r.advice} Source: ${source}.`
    ).slice(0, MAX_BODY_CHARS);
  }

  return '';
}

/**
 * @param {{ config: object, fetchImpl?: Function, logger?: { log: Function }, timeoutMs?: number }} options
 * @returns {{ configured: boolean, blockReason: string|null, send: (m: { to: string, body: string }) => Promise<{ sent: boolean, reason?: string, sid?: string }> }}
 */
export function createSmsSender({ config, fetchImpl = globalThis.fetch, logger = console, timeoutMs = SMS_TIMEOUT_MS } = {}) {
  const blockReason = smsBlockReason(config);
  const configured = blockReason === null;

  async function send({ to, body } = {}) {
    if (!configured) {
      logger.log(`sms: dry-run, not sent (${blockReason})`);
      return { sent: false, reason: blockReason };
    }
    const toNumber = normalizePhone(to);
    if (!toNumber) return { sent: false, reason: 'invalid_recipient' };
    const text = String(body ?? '').trim();
    if (!text) return { sent: false, reason: 'empty_body' };
    if (typeof fetchImpl !== 'function') return { sent: false, reason: 'fetch_unavailable' };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const sid = encodeURIComponent(config.twilioAccountSid);
      const auth = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString('base64');
      const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: toNumber, From: config.twilioFromNumber, Body: text }).toString(),
        signal: controller.signal,
      });
      if (!res || res.status < 200 || res.status >= 300) {
        const reason = `http_${res?.status ?? 'none'}`;
        logger.log(`sms: not sent (${reason})`);
        return { sent: false, reason };
      }
      let messageSid;
      try {
        const json = await res.json();
        if (typeof json?.sid === 'string' && /^[A-Za-z0-9]{1,64}$/.test(json.sid)) messageSid = json.sid;
      } catch {
        // 2xx but unreadable body: Twilio accepted it, we just have no message id
      }
      logger.log('sms: sent');
      return messageSid ? { sent: true, sid: messageSid } : { sent: true };
    } catch (err) {
      // Coarse reason only: error text could echo URLs or headers.
      const reason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
      logger.log(`sms: not sent (${reason})`);
      return { sent: false, reason };
    } finally {
      clearTimeout(timer);
    }
  }

  return { configured, blockReason, send };
}
