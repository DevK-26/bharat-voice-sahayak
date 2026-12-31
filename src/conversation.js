import { LANG_DIGITS, LANG_WORDS, DEFAULT_LANG, MONTHS, AQI_TEXT, nameOf, normalizeLang, t } from './i18n.js';

// Conversation logic: PURE, no I/O except through the injected data client.
// Replies are Hinglish (Roman script) by default; Hindi (Devanagari) and English are selectable (see i18n.js).
//
// State (stateless across webhooks; carried in action-URL query params):
//   { step, intent, crop, city, retries, lang? }   lang is present only after the caller switched language
//   step: start | await_intent | await_shortcut | await_crop_city | await_city | await_slot | done
//
// Every turn also carries an optional `event` ({ intent, outcome, dataSource, ... }) that the server
// turns into call-log / caller-memory / booking / SMS side effects. This module stays pure.

export const MAX_RETRIES = 2;

// Spoken text lives in src/i18n.js (hinglish default, hindi, english). These constants are the Hinglish
// originals, kept as exports because tests and other modules compare against them.
export const GREETING = t('hinglish', 'greeting') + t('hinglish', 'lang_offer');
export const INTENT_PROMPT = t('hinglish', 'intent_prompt');
export const SLOT_PROMPT = t('hinglish', 'slot_prompt');
// Nothing in this app actually phones anyone back, so the caller is told so. Drop this line only once
// a real callback process exists.
export const BOOKING_DEMO_NOTICE = t('hinglish', 'booking_demo_notice');
export const RETRY_TEXT = t('hinglish', 'retry');
export const GIVE_UP_TEXT = t('hinglish', 'give_up');
export const GOODBYE_TEXT = t('hinglish', 'goodbye');

// ------------------------------------------------------------ text handling

export function normalizeText(input) {
  return String(input ?? '')
    .normalize('NFC')
    .replace(/[​-‍﻿]/g, '')
    .toLowerCase()
    .replace(/\u093c/g, '') // nukta: प्याज़ == प्याज
    .replace(/\u0901/g, '\u0902') // chandrabindu -> anusvara: गेहूँ == गेहूं
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ') // punctuation incl. Devanagari danda
    .replace(/\s+/g, ' ')
    .trim();
}

const norm = (words) => words.map(normalizeText);

const CROPS = [
  { key: 'wheat', hindi: 'gehun', words: norm(['gehun', 'gehu', 'gehoon', 'gahu', 'genhu', 'kanak', 'wheat', 'गेहूं', 'गेहूँ', 'गेहु', 'गेंहू', 'कनक']) },
  { key: 'tomato', hindi: 'tamatar', words: norm(['tamatar', 'tamaatar', 'tamater', 'tamato', 'tomato', 'tometo', 'टमाटर', 'टमाटो', 'टमेटो']) },
  { key: 'onion', hindi: 'pyaaz', words: norm(['pyaaz', 'pyaz', 'pyaj', 'pyaaj', 'piyaz', 'piyaj', 'kanda', 'onion', 'प्याज', 'प्याज़', 'पियाज', 'पियाज़', 'कांदा']) },
  { key: 'potato', hindi: 'aalu', words: norm(['aalu', 'aaloo', 'aloo', 'alu', 'allu', 'potato', 'patato', 'आलू', 'आलु']) },
  { key: 'rice', hindi: 'chawal', words: norm(['chawal', 'chaawal', 'chaaval', 'chaval', 'rice', 'चावल', 'चांवल']) },
  { key: 'paddy', hindi: 'dhaan', words: norm(['dhaan', 'dhan', 'paddy', 'padi', 'धान', 'पैडी', 'पेडी']) },
];

const CITIES = [
  { key: 'meerut', display: 'Meerut', words: norm(['meerut', 'merath', 'mirath', 'merut', 'meeruth', 'मेरठ', 'मेरट', 'मीरठ']) },
  { key: 'delhi', display: 'Delhi', words: norm(['delhi', 'dilli', 'dehli', 'new delhi', 'दिल्ली', 'दिलली', 'नई दिल्ली', 'देहली', 'डेल्ही']) },
  { key: 'agra', display: 'Agra', words: norm(['agra', 'aagra', 'आगरा', 'आगरे', 'अगरा']) },
  { key: 'mumbai', display: 'Mumbai', words: norm(['mumbai', 'mumbay', 'bombay', 'मुंबई', 'मुम्बई', 'बंबई', 'बॉम्बे', 'बम्बई']) },
  { key: 'bengaluru', display: 'Bengaluru', words: norm(['bengaluru', 'bangalore', 'banglore', 'bengalore', 'bengalooru', 'bangaluru', 'बेंगलुरु', 'बैंगलोर', 'बंगलौर', 'बेंगलुरू', 'बेंगलूरु', 'बैंगलुरु', 'बंगलुरु', 'बंगलोर']) },
  { key: 'lucknow', display: 'Lucknow', words: norm(['lucknow', 'lakhnau', 'laknau', 'lucknaw', 'luknow', 'लखनऊ', 'लखनउ', 'लखनौ']) },
  { key: 'jaipur', display: 'Jaipur', words: norm(['jaipur', 'jaypur', 'jaepur', 'jeypur', 'जयपुर', 'जयपूर', 'जैपुर']) },
  { key: 'patna', display: 'Patna', words: norm(['patna', 'patana', 'पटना']) },
  { key: 'kolkata', display: 'Kolkata', words: norm(['kolkata', 'calcutta', 'kolkatta', 'kolkota', 'कोलकाता', 'कलकत्ता', 'कोलकत्ता', 'कोलकता']) },
  { key: 'chennai', display: 'Chennai', words: norm(['chennai', 'madras', 'chenai', 'चेन्नई', 'चेन्नै', 'मद्रास']) },
  { key: 'hyderabad', display: 'Hyderabad', words: norm(['hyderabad', 'haidarabad', 'hydrabad', 'हैदराबाद', 'हेदराबाद', 'हैदरबाद']) },
  { key: 'pune', display: 'Pune', words: norm(['pune', 'poona', 'पुणे', 'पुने', 'पूना', 'पुना']) },
];

const KEYWORDS = {
  mandi: norm(['bhaav', 'bhav', 'bhaw', 'bhao', 'price', 'prices', 'rate', 'mandi', 'daam', 'dam', 'kimat', 'keemat', 'fasal', 'crop', 'भाव', 'मंडी', 'दाम', 'कीमत', 'रेट', 'फसल', 'मण्डी']),
  aqi: norm(['aqi', 'hawa', 'pollution', 'pradushan', 'vayu', 'air', 'हवा', 'प्रदूषण', 'वायु', 'एक्यूआई', 'एक्यूआइ']),
  goodbye: norm(['bye', 'goodbye', 'dhanyavaad', 'dhanyawad', 'dhanyavad', 'shukriya', 'thanks', 'thank', 'bas', 'khatam', 'band', 'nahi', 'nahin', 'no', 'धन्यवाद', 'शुक्रिया', 'बस', 'खत्म', 'नहीं', 'अलविदा']),
  help: norm(['help', 'madad', 'sahayata', 'सहायता', 'मदद']),
  booking: norm(['callback', 'call back', 'booking', 'book', 'appointment', 'sampark', 'wapas call', 'कॉलबैक', 'कॉल बैक', 'कालबैक', 'बुकिंग', 'बुक', 'अपॉइंटमेंट', 'संपर्क', 'वापस कॉल']),
  yes: norm(['haan', 'han', 'haa', 'ha', 'ji', 'jee', 'yes', 'yeah', 'wahi', 'wahee', 'vahi', 'theek', 'thik', 'ok', 'okay', 'हाँ', 'हां', 'हा', 'जी', 'वही', 'ठीक', 'सही']),
  no: norm(['nahi', 'nahin', 'no', 'naya', 'nayi', 'nahee', 'नहीं', 'नही', 'नया', 'नयी']),
};

// Callback time slots: DTMF 1/2/3 or spoken words.
export const SLOTS = {
  morning: { digit: '1', hindi: 'subah', words: norm(['subah', 'subha', 'savere', 'sawere', 'morning', 'सुबह', 'सवेरे', 'सबेरे']) },
  afternoon: { digit: '2', hindi: 'dopahar', words: norm(['dopahar', 'dophar', 'dupahar', 'afternoon', 'दोपहर', 'दुपहर']) },
  evening: { digit: '3', hindi: 'shaam', words: norm(['shaam', 'sham', 'saam', 'evening', 'sandhya', 'शाम', 'सायं', 'संध्या']) },
};

const padded = (text) => ` ${text} `;

function firstMatch(text, entries) {
  const p = padded(text);
  let best = null;
  let bestIdx = Infinity;
  for (const entry of entries) {
    for (const w of entry.words) {
      const i = p.indexOf(` ${w} `);
      if (i !== -1 && i < bestIdx) {
        best = entry;
        bestIdx = i;
      }
    }
  }
  return best;
}

const hasAny = (text, words) => {
  const p = padded(text);
  return words.some((w) => p.includes(` ${w} `));
};

/** -> { key, hindi } | null */
export function extractCrop(utterance) {
  const hit = firstMatch(normalizeText(utterance), CROPS);
  return hit ? { key: hit.key, hindi: hit.hindi } : null;
}

/** -> { key, display } | null */
export function extractCity(utterance) {
  const hit = firstMatch(normalizeText(utterance), CITIES);
  return hit ? { key: hit.key, display: hit.display } : null;
}

/** -> 'morning' | 'afternoon' | 'evening' | null (first slot word in the utterance wins) */
export function extractSlot(utterance) {
  const hit = firstMatch(normalizeText(utterance), Object.entries(SLOTS).map(([key, v]) => ({ key, words: v.words })));
  return hit ? hit.key : null;
}

/** -> 'mandi' | 'aqi' | 'booking' | 'goodbye' | 'help' | 'unknown' */
export function detectIntent(utterance) {
  const text = normalizeText(utterance);
  if (!text) return 'unknown';
  if (firstMatch(text, CROPS)) return 'mandi';
  if (hasAny(text, KEYWORDS.aqi)) return 'aqi';
  if (hasAny(text, KEYWORDS.booking)) return 'booking';
  if (hasAny(text, KEYWORDS.mandi)) return 'mandi';
  if (hasAny(text, KEYWORDS.help)) return 'help';
  if (hasAny(text, KEYWORDS.goodbye)) return 'goodbye';
  return 'unknown';
}

/**
 * Vocabulary handed to Twilio's speech recognizer as <Gather hints="...">: crop/city names (Roman and
 * Devanagari), intent words and slot words. Phrases contain no commas (commas separate hints).
 */
export const SPEECH_HINTS = [
  ...new Set(
    [
      ...CROPS.flatMap((c) => c.words),
      ...CITIES.flatMap((c) => c.words),
      ...Object.values(SLOTS).flatMap((v) => v.words),
      ...KEYWORDS.mandi,
      ...KEYWORDS.aqi,
      ...KEYWORDS.booking,
      ...KEYWORDS.yes,
      ...KEYWORDS.no,
      ...Object.values(LANG_WORDS).flat().map(normalizeText),
    ].filter((w) => w && !w.includes(',')),
  ),
];

// ------------------------------------------------------------------- state

const STEPS = ['start', 'await_intent', 'await_shortcut', 'await_crop_city', 'await_city', 'await_slot', 'done'];

export const initialState = () => ({ step: 'start', intent: '', crop: '', city: '', retries: 0 });

export function sanitizeState(state) {
  const s = state && typeof state === 'object' ? state : {};
  const retries = Number.parseInt(s.retries, 10);
  const slot = (v) => (typeof v === 'string' && /^[a-z]{1,20}$/.test(v) ? v : '');
  const lang = normalizeLang(s.lang);
  return {
    step: STEPS.includes(s.step) ? s.step : 'start',
    intent: s.intent === 'mandi' || s.intent === 'aqi' || s.intent === 'booking' ? s.intent : '',
    crop: slot(s.crop),
    city: slot(s.city),
    retries: Number.isInteger(retries) ? Math.min(Math.max(retries, 0), MAX_RETRIES) : 0,
    ...(lang ? { lang } : {}), // only present once the caller has chosen a language
  };
}

// ----------------------------------------------------------- spoken output

/** Speak an ISO-ish date/timestamp; unknown formats are read back as given (never guessed). */
export function speakDate(value, lang = DEFAULT_LANG) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if (!m) return s;
  const month = (MONTHS[lang] ?? MONTHS[DEFAULT_LANG])[Number(m[2]) - 1];
  if (!month) return s;
  const date = t(lang, 'date_format', { d: Number(m[3]), month, y: m[1] });
  return m[4] ? t(lang, 'date_time', { date, hh: m[4], mm: m[5] }) : date;
}

const speakSource = (source) => String(source ?? '').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();

function sampleNotice(result, lang) {
  const live = result.fallbackReason ? t(lang, 'live_unavailable') : '';
  return `${live}${t(lang, 'sample_notice')}`;
}

/**
 * "<mandi>, <state>" as spoken in a price answer. The state is dropped when it only repeats the mandi name (the sample
 * Delhi row has mandi "Delhi" and state "Delhi", which used to be said "Delhi, Delhi mandi mein"), or when the mandi name
 * already contains it ("Azadpur, Delhi"). Matching is on whole words, ignoring case, spacing and punctuation.
 */
export function spokenPlace(mandi, state) {
  const m = String(mandi ?? '').trim();
  const s = String(state ?? '').trim();
  if (!m || !s) return m || s;
  const ns = normalizeText(s);
  if (!ns || padded(normalizeText(m)).includes(padded(ns))) return m;
  return `${m}, ${s}`;
}

function mandiAnswer(result, cropKey, lang) {
  const parts = [];
  if (result.isSample) parts.push(sampleNotice(result, lang));
  const where = spokenPlace(result.mandi, result.state);
  parts.push(t(lang, 'mandi_head', { crop: nameOf(lang, 'crop', cropKey), where, date: speakDate(result.date, lang) }));
  const { minPrice, maxPrice, modalPrice } = result;
  if (Number.isFinite(minPrice) && Number.isFinite(maxPrice)) parts.push(t(lang, 'mandi_range', { min: minPrice, max: maxPrice }));
  parts.push(t(lang, 'mandi_modal', { modal: modalPrice }));
  parts.push(t(lang, 'source', { source: speakSource(result.source) }));
  return parts.join('');
}

/** Category label + advice: Hinglish uses the data layer's wording; hindi/english use the i18n table by CPCB band. */
function aqiWording(result, lang) {
  const band = String(result.category ?? '').toLowerCase().replace(/\s+/g, '_');
  const local = lang === DEFAULT_LANG ? null : AQI_TEXT[lang]?.[band];
  return local ? { category: local.label, advice: local.advice } : { category: result.category, advice: result.advice };
}

function aqiAnswer(result, cityKey, lang) {
  const parts = [];
  if (result.isSample) parts.push(sampleNotice(result, lang));
  const when = speakDate(result.timestamp, lang);
  const city = lang === DEFAULT_LANG ? result.city || nameOf(lang, 'city', cityKey) : nameOf(lang, 'city', cityKey);
  parts.push(t(lang, 'aqi_head', { city, aqi: Math.round(result.aqi), when: when ? t(lang, 'aqi_when', { date: when }) : '' }));
  parts.push(t(lang, 'aqi_category', aqiWording(result, lang)));
  parts.push(t(lang, 'source', { source: speakSource(result.source) }));
  return parts.join('');
}

// ---------------------------------------------------------------- turn helpers

const gather = (state, replyText, event = null) => ({ state, replyText, action: 'gather', event });
const hangup = (lang, key = 'goodbye', outcome = 'goodbye') => ({
  state: { ...initialState(), step: 'done' },
  replyText: t(lang, key),
  action: 'hangup',
  event: { intent: 'goodbye', outcome },
});
const fresh = () => ({ ...initialState(), step: 'await_intent' });

const findCrop = (key) => CROPS.find((c) => c.key === key);
const findCity = (key) => CITIES.find((c) => c.key === key);

/** Remembered query -> { intent, crop, city } if it is still something we can answer, else null. */
function shortcutTarget(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.intent === 'mandi' && findCrop(m.crop) && findCity(m.city)) return { intent: 'mandi', crop: m.crop, city: m.city };
  if (m.intent === 'aqi' && findCity(m.city)) return { intent: 'aqi', crop: '', city: m.city };
  return null;
}

function shortcutPrompt(target, lang) {
  const city = nameOf(lang, 'city', target.city);
  const asked =
    target.intent === 'mandi'
      ? t(lang, 'shortcut_mandi', { city, crop: nameOf(lang, 'crop', target.crop) })
      : t(lang, 'shortcut_aqi', { city });
  return t(lang, 'shortcut_prompt', { asked });
}

function promptFor(s, lang) {
  switch (s.step) {
    case 'await_shortcut': {
      const target = shortcutTarget(s);
      return target ? shortcutPrompt(target, lang) : t(lang, 'intent_prompt');
    }
    case 'await_crop_city':
      return s.city ? t(lang, 'prompt_crop') : t(lang, 'prompt_crop_city');
    case 'await_city':
      return s.intent === 'aqi' ? t(lang, 'prompt_city_aqi') : t(lang, 'prompt_city_mandi');
    case 'await_slot':
      return t(lang, 'slot_prompt');
    default:
      return t(lang, 'intent_prompt');
  }
}

function retry(s, lang) {
  if (s.retries >= MAX_RETRIES) return hangup(lang, 'give_up', 'gave_up');
  const next = { ...s, retries: s.retries + 1 };
  return gather(next, `${t(lang, 'retry')} ${promptFor(next, lang)}`, { intent: s.intent || 'unknown', outcome: 'retry' });
}

const followUp = (lang) => `${t(lang, 'follow_up')}${t(lang, 'intent_prompt')}`;

async function answerMandi(cropKey, cityKey, dataClient, lang) {
  const result = await dataClient.getMandiPrice({ crop: cropKey, city: cityKey });
  const found = Boolean(result?.found);
  const cropName = nameOf(lang, 'crop', cropKey);
  const cityName = nameOf(lang, 'city', cityKey);
  const text = found ? mandiAnswer(result, cropKey, lang) : t(lang, 'mandi_not_found', { city: cityName, crop: cropName });
  const event = {
    intent: 'mandi',
    outcome: found ? 'answered' : 'not_found',
    dataSource: found ? (result.isSample ? 'sample' : 'live') : null,
    crop: cropKey,
    city: cityKey,
    remember: found ? { lastIntent: 'mandi', lastCity: cityKey, lastCrop: cropKey } : null,
    // SMS stays ASCII Hinglish whatever language the call is in (see i18n.js).
    sms: found ? { type: 'mandi', cropHindi: nameOf('hinglish', 'crop', cropKey), cityDisplay: nameOf('hinglish', 'city', cityKey), result } : null,
  };
  return gather(fresh(), `${text} ${followUp(lang)}`, event);
}

async function answerAqi(cityKey, dataClient, lang) {
  const result = await dataClient.getAqi({ city: cityKey });
  const found = Boolean(result?.found);
  const text = found ? aqiAnswer(result, cityKey, lang) : t(lang, 'aqi_not_found', { city: nameOf(lang, 'city', cityKey) });
  const event = {
    intent: 'aqi',
    outcome: found ? 'answered' : 'not_found',
    dataSource: found ? (result.isSample ? 'sample' : 'live') : null,
    crop: '',
    city: cityKey,
    remember: found ? { lastIntent: 'aqi', lastCity: cityKey } : null,
    sms: found ? { type: 'aqi', cityDisplay: nameOf('hinglish', 'city', cityKey), result } : null,
  };
  return gather(fresh(), `${text} ${followUp(lang)}`, event);
}

function bookSlot(slotKey, lang) {
  const text =
    t(lang, 'booked', { slot: nameOf(lang, 'slot', slotKey), notice: t(lang, 'booking_demo_notice') }) + followUp(lang);
  const event = {
    intent: 'booking',
    outcome: 'booked',
    dataSource: null,
    crop: '',
    city: '',
    booking: { slot: slotKey },
    sms: { type: 'booking', slot: slotKey },
  };
  return gather(fresh(), text, event);
}

/** Decide what to ask next for mandi, or answer if crop and city are both known. */
async function advanceMandi(cropKey, cityKey, dataClient, lang) {
  if (cropKey && cityKey) return answerMandi(cropKey, cityKey, dataClient, lang);
  const next = { step: cityKey ? 'await_crop_city' : cropKey ? 'await_city' : 'await_crop_city', intent: 'mandi', crop: cropKey, city: cityKey, retries: 0 };
  return gather(next, promptFor(next, lang));
}

function advanceAqi(cityKey, dataClient, lang) {
  if (cityKey) return answerAqi(cityKey, dataClient, lang);
  const next = { step: 'await_city', intent: 'aqi', crop: '', city: '', retries: 0 };
  return Promise.resolve(gather(next, promptFor(next, lang)));
}

function advanceBooking(slotKey, lang) {
  if (slotKey) return Promise.resolve(bookSlot(slotKey, lang));
  const next = { step: 'await_slot', intent: 'booking', crop: '', city: '', retries: 0 };
  return Promise.resolve(gather(next, promptFor(next, lang)));
}

function answerShortcut(target, dataClient, lang) {
  return target.intent === 'mandi' ? answerMandi(target.crop, target.city, dataClient, lang) : answerAqi(target.city, dataClient, lang);
}

const isNoOnly = (text) => text !== '' && text.split(' ').every((w) => KEYWORDS.no.includes(w));

/** A short utterance that is only a language name ("English", "हिंदी please") -> 'english' | 'hindi' | 'hinglish' | null. */
function langFromSpeech(text) {
  if (!text || text.split(' ').length > 3 || detectIntent(text) !== 'unknown') return null;
  for (const [lang, words] of Object.entries(LANG_WORDS)) {
    if (hasAny(text, words.map(normalizeText))) return lang;
  }
  return null;
}

// -------------------------------------------------------------------- main

/**
 * One conversational turn.
 * `memory` (optional, only used on the first turn of a call) is what we remember about the caller:
 * { lastIntent, lastCity, lastCrop }. A returning caller is offered that query as a "press 1" shortcut.
 * `defaultLang` is the language of a call that has not chosen one (DEFAULT_LANG); a caller can switch at the
 * menu with 8 (English) / 9 (Hindi) or by saying the language name, and the choice rides in `state.lang`.
 * @returns {Promise<{ state: object, replyText: string, action: 'gather'|'hangup', event: object|null, lang: string }>}
 */
export async function handleTurn({ state, utterance, digits, dataClient, memory, defaultLang } = {}) {
  const s = sanitizeState(state);
  const lang = s.lang ?? normalizeLang(defaultLang) ?? DEFAULT_LANG;
  const turn = await dispatchTurn({ s, lang, utterance, digits, dataClient, memory });
  // Carry the caller's explicit language choice forward (a switch sets it itself).
  if (s.lang && turn.state.lang === undefined) turn.state = { ...turn.state, lang: s.lang };
  return { ...turn, lang: turn.state.lang ?? lang };
}

async function dispatchTurn({ s, lang, utterance, digits, dataClient, memory }) {
  const text = normalizeText(utterance);
  const digit = String(digits ?? '').trim();

  if (s.step === 'done') return hangup(lang);
  if (s.step === 'start' && !text && !digit) {
    const target = shortcutTarget({ intent: memory?.lastIntent, crop: memory?.lastCrop, city: memory?.lastCity });
    if (target) {
      const next = { step: 'await_shortcut', ...target, retries: 0 };
      return gather(next, `${t(lang, 'greeting_returning')} ${shortcutPrompt(target, lang)}`, { intent: 'greeting', outcome: 'returning_greeted' });
    }
    return gather(fresh(), t(lang, 'greeting') + t(lang, 'lang_offer'), { intent: 'greeting', outcome: 'greeted' });
  }
  if (digit === '0') return hangup(lang);

  // Language choice: only at the menu steps, so it can never derail slot filling or a booking.
  if (s.step === 'start' || s.step === 'await_intent' || s.step === 'await_shortcut') {
    const chosen = digit ? LANG_DIGITS[digit] : langFromSpeech(text);
    if (chosen) {
      const next = s.step === 'await_shortcut' ? { ...s, retries: 0, lang: chosen } : { ...fresh(), lang: chosen };
      return gather(next, promptFor(next, chosen), { intent: 'language', outcome: 'language_changed' });
    }
  }

  if (s.step === 'await_shortcut') {
    const target = shortcutTarget(s);
    if (!target) return gather(fresh(), t(lang, 'intent_prompt'));
    const intent = digit ? '' : detectIntent(text);
    const saysIntent = ['mandi', 'aqi', 'booking', 'help'].includes(intent);
    if (digit === '1' || (!digit && !saysIntent && hasAny(text, KEYWORDS.yes))) return answerShortcut(target, dataClient, lang);
    if (digit === '2' || (!digit && isNoOnly(text))) return gather(fresh(), t(lang, 'intent_prompt'));
    // Digit 3 (callback) and spoken requests fall through to normal routing; anything else is a retry.
    if (digit !== '3' && (digit || intent === 'unknown')) return retry(s, lang);
  }

  if (s.step === 'await_slot') {
    const slotKey = digit ? Object.keys(SLOTS).find((k) => SLOTS[k].digit === digit) : extractSlot(text);
    if (slotKey) return bookSlot(slotKey, lang);
    if (!digit && detectIntent(text) === 'goodbye') return hangup(lang);
    if (!digit && detectIntent(text) === 'help') return gather(s, `${t(lang, 'help')} ${promptFor(s, lang)}`);
    return retry(s, lang);
  }

  if (s.step === 'start' || s.step === 'await_intent' || s.step === 'await_shortcut') {
    const intent = digit ? (digit === '1' ? 'mandi' : digit === '2' ? 'aqi' : digit === '3' ? 'booking' : 'unknown') : detectIntent(text);
    const crop = digit ? null : extractCrop(text);
    const city = digit ? null : extractCity(text);
    switch (intent) {
      case 'mandi':
        return advanceMandi(crop?.key ?? '', city?.key ?? '', dataClient, lang);
      case 'aqi':
        return advanceAqi(city?.key ?? '', dataClient, lang);
      case 'booking':
        return advanceBooking(digit ? null : extractSlot(text), lang);
      case 'goodbye':
        return hangup(lang);
      case 'help':
        return gather({ ...fresh(), retries: s.retries }, `${t(lang, 'help')} ${t(lang, 'intent_prompt')}`);
      default:
        return retry({ ...s, step: 'await_intent' }, lang);
    }
  }

  // Slot-filling steps: await_crop_city / await_city
  const crop = digit ? null : extractCrop(text);
  const city = digit ? null : extractCity(text);
  if (s.intent === 'aqi') {
    if (city) return answerAqi(city.key, dataClient, lang);
  } else if (crop || city) {
    return advanceMandi(crop?.key || s.crop, city?.key || s.city, dataClient, lang);
  }
  if (!digit && detectIntent(text) === 'goodbye') return hangup(lang);
  if (!digit && detectIntent(text) === 'help') return gather(s, `${t(lang, 'help')} ${promptFor(s, lang)}`);
  return retry(s, lang);
}
