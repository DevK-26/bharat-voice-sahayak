// TwiML helpers. Pure string building, no dependencies.

import { t } from './i18n.js';

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>';

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sayTag(text, language, voice) {
  const attrs = [];
  if (voice) attrs.push(`voice="${escapeXml(voice)}"`);
  if (language) attrs.push(`language="${escapeXml(language)}"`);
  return `<Say${attrs.length ? ` ${attrs.join(' ')}` : ''}>${escapeXml(text)}</Say>`;
}

export const NO_INPUT_TEXT = t('hinglish', 'no_input');

/**
 * Gather speech + DTMF. If the caller says/presses nothing, Twilio falls through
 * to the trailing <Say> + <Redirect>, which re-enters the same action URL with no
 * input; the conversation counts that as a retry and eventually says goodbye.
 *
 * `hints` (array or string) is passed as the Gather `hints` attribute to bias speech recognition
 * towards our vocabulary. `bargeIn="true"` lets the caller interrupt the prompt by speaking/pressing.
 */
export function sayGather({ text, actionUrl, language = 'hi-IN', voice, noInputText = NO_INPUT_TEXT, hints }) {
  const hintText = Array.isArray(hints) ? hints.join(', ') : String(hints ?? '');
  const hintAttr = hintText ? ` hints="${escapeXml(hintText)}"` : '';
  return [
    XML_HEADER,
    '<Response>',
    `<Gather input="speech dtmf" language="${escapeXml(language)}" speechTimeout="auto" numDigits="1" bargeIn="true"${hintAttr} action="${escapeXml(actionUrl)}" method="POST">`,
    sayTag(text, language, voice),
    '</Gather>',
    sayTag(noInputText, language, voice),
    `<Redirect method="POST">${escapeXml(actionUrl)}</Redirect>`,
    '</Response>',
  ].join('');
}

export function sayHangup({ text, language = 'hi-IN', voice }) {
  return [XML_HEADER, '<Response>', sayTag(text, language, voice), '<Hangup/>', '</Response>'].join('');
}

// `lang` is only present after the caller picked a language (otherwise the server's DEFAULT_LANG applies).
const STATE_KEYS = ['step', 'intent', 'crop', 'city', 'retries', 'lang'];

/** `${baseUrl}/voice/respond?step=..&intent=..` — empty values are omitted. */
export function buildActionUrl(baseUrl, state = {}) {
  const params = new URLSearchParams();
  for (const key of STATE_KEYS) {
    const v = state[key];
    if (v !== undefined && v !== null && v !== '') params.set(key, String(v));
  }
  const qs = params.toString();
  return `${String(baseUrl).replace(/\/+$/, '')}/voice/respond${qs ? `?${qs}` : ''}`;
}

/** Inverse of buildActionUrl: URLSearchParams (or URL) -> raw state (validated later by sanitizeState). */
export function parseStateFromQuery(searchParams) {
  const params = searchParams instanceof URL ? searchParams.searchParams : searchParams;
  const state = {};
  for (const key of STATE_KEYS) {
    const v = params.get(key);
    if (v !== null) state[key] = v;
  }
  // /voice/respond is only reached after the greeting, so a missing step means "waiting for intent".
  if (!state.step) state.step = 'await_intent';
  return state;
}
