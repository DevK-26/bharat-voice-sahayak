import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AQI_TEXT, LANGS, MONTHS, STRINGS, nameOf, normalizeLang, speechLocale, t } from '../src/i18n.js';
import { GREETING, handleTurn, initialState, sanitizeState, speakDate, spokenPlace } from '../src/conversation.js';
import { createDataClient } from '../src/data/bharatdata.js';
import { buildConfig } from '../src/config.js';
import { buildActionUrl, parseStateFromQuery } from '../src/twiml.js';
import { startApp } from '../test-helpers/app.js';

const client = createDataClient({ config: buildConfig({ DATA_MODE: 'sample' }) });
const DEVANAGARI = /[ऀ-ॿ]/;

test('every key exists in every language, with the same placeholders', () => {
  const keys = Object.keys(STRINGS.hinglish);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), [...keys].sort(), `${lang} key set`);
    for (const key of keys) {
      assert.equal(typeof STRINGS[lang][key], 'string', `${lang}.${key}`);
      assert.ok(STRINGS[lang][key].length > 0, `${lang}.${key} empty`);
      const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      assert.equal(ph(STRINGS[lang][key]), ph(STRINGS.hinglish[key]), `${lang}.${key} placeholders`);
    }
  }
});

test('hinglish stays Roman script; hindi is Devanagari; english is plain English', () => {
  for (const key of Object.keys(STRINGS.hinglish)) {
    assert.doesNotMatch(STRINGS.hinglish[key], DEVANAGARI, `hinglish.${key}`);
    assert.doesNotMatch(STRINGS.english[key], DEVANAGARI, `english.${key}`);
  }
  for (const key of ['greeting', 'intent_prompt', 'goodbye', 'sample_notice', 'mandi_not_found', 'booking_demo_notice', 'error_apology', 'busy']) {
    assert.match(STRINGS.hindi[key], DEVANAGARI, `hindi.${key}`);
  }
});

test('the SAMPLE disclosure and the demo-callback notice exist in every language', () => {
  for (const lang of LANGS) {
    assert.match(STRINGS[lang].sample_notice, /SAMPLE/, lang);
    assert.ok(STRINGS[lang].booking_demo_notice.length > 20, lang);
  }
});

test('t(): fills placeholders, falls back to hinglish, never reads a key name or brace aloud', () => {
  assert.equal(t('hinglish', 'shortcut_aqi', { city: 'Delhi' }), 'Delhi ka AQI');
  assert.equal(t('english', 'shortcut_aqi', { city: 'Delhi' }), 'the AQI of Delhi');
  assert.equal(t('klingon', 'goodbye'), STRINGS.hinglish.goodbye);
  assert.equal(t('hindi', 'no_such_key'), '');
  assert.doesNotMatch(t('hinglish', 'shortcut_aqi', {}), /[{}]/);
});

test('normalizeLang accepts names and a few aliases; unknown -> undefined; speechLocale', () => {
  assert.equal(normalizeLang(' English '), 'english');
  assert.equal(normalizeLang('HI'), 'hindi');
  assert.equal(normalizeLang('hinglish'), 'hinglish');
  assert.equal(normalizeLang('klingon'), undefined);
  assert.equal(normalizeLang(undefined), undefined);
  assert.equal(speechLocale('english', 'hi-IN'), 'en-IN');
  assert.equal(speechLocale('hindi', 'hi-IN'), 'hi-IN');
  assert.equal(speechLocale('hinglish', 'xx-YY'), 'xx-YY');
});

test('DEFAULT_LANG selects the default; invalid values fall back to hinglish', () => {
  assert.equal(buildConfig({}).defaultLang, 'hinglish');
  assert.equal(buildConfig({ DEFAULT_LANG: 'hindi' }).defaultLang, 'hindi');
  assert.equal(buildConfig({ DEFAULT_LANG: 'english' }).defaultLang, 'english');
  assert.equal(buildConfig({ DEFAULT_LANG: 'bogus' }).defaultLang, 'hinglish');
});

test('existing Hinglish behaviour is the default: GREETING export is the greeting plus the language offer', async () => {
  const turn = await handleTurn({ state: initialState(), dataClient: client });
  assert.equal(turn.replyText, GREETING);
  assert.match(GREETING, /^Namaste! Bharat Voice Sahayak mein aapka swagat hai\./);
  assert.match(GREETING, /English, press eight\. Hindi mein sunne ke liye nau dabaiye\.$/);
  assert.equal(turn.lang, 'hinglish');
  assert.equal('lang' in turn.state, false, 'no lang in the state (and so none in the action URL) until the caller chooses');
});

test('defaultLang option changes the first greeting; each language offers the others only where useful', async () => {
  const hi = await handleTurn({ state: initialState(), dataClient: client, defaultLang: 'hindi' });
  assert.match(hi.replyText, /^नमस्ते! भारत वॉइस सहायक/);
  assert.match(hi.replyText, /अंग्रेज़ी के लिए आठ दबाइए।$/);
  const en = await handleTurn({ state: initialState(), dataClient: client, defaultLang: 'english' });
  assert.match(en.replyText, /^Hello! Welcome to Bharat Voice Sahayak\./);
  assert.match(en.replyText, /press nine\.$/);
});

test('DTMF 8 / 9 at the menu switches the call language and the choice is carried in the state', async () => {
  const greet = await handleTurn({ state: initialState(), dataClient: client });
  const eng = await handleTurn({ state: greet.state, digits: '8', dataClient: client });
  assert.equal(eng.state.lang, 'english');
  assert.equal(eng.state.step, 'await_intent');
  assert.match(eng.replyText, /For mandi prices, press one/);
  assert.equal(eng.event.outcome, 'language_changed');
  // the next turn answers in English and keeps the language
  const answer = await handleTurn({ state: eng.state, utterance: 'Meerut wheat price', dataClient: client });
  assert.match(answer.replyText, /this is SAMPLE data, for demo only/);
  assert.match(answer.replyText, /wheat price, in /);
  assert.match(answer.replyText, /per quintal/);
  assert.equal(answer.state.lang, 'english');
  assert.equal(answer.lang, 'english');
  // and so does a later hang-up
  const bye = await handleTurn({ state: answer.state, digits: '0', dataClient: client });
  assert.match(bye.replyText, /Goodbye/);
  const hin = await handleTurn({ state: greet.state, digits: '9', dataClient: client });
  assert.equal(hin.state.lang, 'hindi');
  assert.match(hin.replyText, /मंडी भाव के लिए एक दबाइए/);
});

test('speaking a language name at the menu switches too; ordinary requests that mention nothing else do not', async () => {
  const at = { ...initialState(), step: 'await_intent' };
  for (const [said, lang] of [['english', 'english'], ['English please', 'english'], ['अंग्रेज़ी', 'english'], ['hindi', 'hindi'], ['हिंदी', 'hindi'], ['hinglish', 'hinglish']]) {
    const turn = await handleTurn({ state: at, utterance: said, dataClient: client });
    assert.equal(turn.state.lang, lang, said);
  }
  const normal = await handleTurn({ state: at, utterance: 'Delhi AQI in english please', dataClient: client });
  assert.equal(normal.event.intent, 'aqi', 'a real request is not hijacked by a language word');
  assert.equal(normal.state.lang, undefined);
});

test('language digits never interrupt slot filling or a booking (8/9 there are just invalid input)', async () => {
  const slot = { ...initialState(), step: 'await_slot', intent: 'booking' };
  const turn = await handleTurn({ state: slot, digits: '9', dataClient: client });
  assert.equal(turn.state.step, 'await_slot');
  assert.equal(turn.event.outcome, 'retry');
  assert.equal(turn.state.lang, undefined);
});

test('Hindi answers: Devanagari wording, SAMPLE disclosed, data date, localized crop/city and AQI advice, no invented number', async () => {
  const state = { ...initialState(), step: 'await_intent', lang: 'hindi' };
  const mandi = await handleTurn({ state, utterance: 'मेरठ में गेहूं का भाव', dataClient: client });
  assert.match(mandi.replyText, /यह SAMPLE डेटा है/);
  assert.match(mandi.replyText, /गेहूं का भाव/);
  assert.match(mandi.replyText, /2450/);
  assert.match(mandi.replyText, /क्विंटल/);
  assert.match(mandi.replyText, /स्रोत: SAMPLE data demo only/);
  assert.match(mandi.replyText, /दिसंबर 2026/, 'month spoken in Hindi');
  const aqi = await handleTurn({ state, utterance: 'दिल्ली का AQI', dataClient: client });
  assert.match(aqi.replyText, /दिल्ली का AQI 245 है/);
  assert.match(aqi.replyText, /श्रेणी: ख़राब/);
  assert.match(aqi.replyText, /हवा ख़राब है/);
  const missing = await handleTurn({ state, utterance: 'पटना में चावल का भाव', dataClient: client });
  assert.match(missing.replyText, /नहीं मिला/);
  assert.doesNotMatch(missing.replyText, /रुपये/, 'not found carries no price');
});

test('English answers cover mandi, AQI, not-found, booking and the demo-callback notice', async () => {
  const state = { ...initialState(), step: 'await_intent', lang: 'english' };
  const aqi = await handleTurn({ state, utterance: 'Delhi AQI', dataClient: client });
  assert.match(aqi.replyText, /The AQI of Delhi is 245/);
  assert.match(aqi.replyText, /Category: Poor\. The air is bad\./);
  const missing = await handleTurn({ state, utterance: 'rice price in Patna', dataClient: client });
  assert.match(missing.replyText, /I could not find the rice price in Patna\. I cannot guess\./);
  const booked = await handleTurn({ state, utterance: 'callback in the evening', dataClient: client });
  assert.equal(booked.event.outcome, 'booked');
  assert.match(booked.replyText, /noted your evening callback\./);
  assert.match(booked.replyText, /no real callback will come/);
});

test('SMS summaries stay ASCII Hinglish whatever the call language', async () => {
  const state = { ...initialState(), step: 'await_intent', lang: 'hindi' };
  const turn = await handleTurn({ state, utterance: 'मेरठ में गेहूं का भाव', dataClient: client });
  const { buildSummary } = await import('../src/sms.js');
  const body = buildSummary(turn.event.sms);
  assert.doesNotMatch(body, DEVANAGARI);
  assert.match(body, /gehun ka bhaav/);
  assert.match(body, /SAMPLE DATA/);
});

test('speakDate and AQI tables: months, labels and advice exist for every band in every non-default language', () => {
  assert.equal(speakDate('2026-12-01T09:00', 'hinglish'), '1 December 2026, 09:00 baje');
  assert.equal(speakDate('2026-12-01T09:00', 'english'), '1 December 2026, 09:00');
  assert.equal(speakDate('2026-12-01', 'hindi'), '1 दिसंबर 2026');
  assert.equal(speakDate('not a date', 'hindi'), 'not a date', 'unknown formats are read back, never guessed');
  for (const lang of LANGS) assert.equal(MONTHS[lang].length, 12);
  for (const lang of ['hindi', 'english']) {
    assert.deepEqual(Object.keys(AQI_TEXT[lang]), ['good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe']);
  }
  assert.equal(nameOf('hindi', 'city', 'meerut'), 'मेरठ');
  assert.equal(nameOf('english', 'crop', 'onion'), 'onion');
  assert.equal(nameOf('hindi', 'crop', 'unknownthing'), 'unknownthing');
});

test('lang rides in the action URL only after a choice; a forged value is ignored', () => {
  assert.equal(buildActionUrl('https://h', { step: 'await_intent', retries: 0 }), 'https://h/voice/respond?step=await_intent&retries=0');
  assert.match(buildActionUrl('https://h', { step: 'await_intent', retries: 0, lang: 'english' }), /lang=english/);
  const parsed = sanitizeState(parseStateFromQuery(new URLSearchParams('step=await_intent&lang=english')));
  assert.equal(parsed.lang, 'english');
  assert.equal('lang' in sanitizeState({ step: 'await_intent', lang: '<script>' }), false);
});

test('end to end over HTTP: press 8 at the greeting, then the whole call is English with an en-IN voice', async () => {
  const app = await startApp();
  try {
    const g = await app.turn('/voice', { From: '+919876543210' });
    assert.match(g.xml, /language="hi-IN"/);
    const e = await app.turn(g.next, { From: '+919876543210', Digits: '8' });
    assert.match(e.xml, /language="en-IN"/);
    assert.match(e.xml, /For mandi prices, press one/);
    assert.match(e.next, /lang=english/);
    assert.match(e.xml, /I did not get any answer\./, 'the no-input fallback is English too');
    const a = await app.turn(e.next, { From: '+919876543210', SpeechResult: 'Delhi AQI' });
    assert.match(a.xml, /The AQI of Delhi is 245/);
    const stats = await app.stats();
    assert.ok(stats.intents.language >= 1, 'language switches are counted');
  } finally {
    await app.stop();
  }
});

test('DEFAULT_LANG=hindi end to end: Devanagari greeting, language="hi-IN", no lang in the action URL', async () => {
  const app = await startApp({ env: { DEFAULT_LANG: 'hindi' } });
  try {
    const g = await app.turn('/voice', { From: '+919876543210' });
    assert.match(g.xml, /नमस्ते! भारत वॉइस सहायक/);
    assert.doesNotMatch(g.next, /lang=/);
    const a = await app.turn(g.next, { From: '+919876543210', SpeechResult: 'Delhi AQI' });
    assert.match(a.xml, /दिल्ली का AQI 245 है/);
  } finally {
    await app.stop();
  }
});

// The place in a price answer is "<mandi>, <state>". When the state only repeats what the mandi name already says
// (the sample Delhi row has mandi "Delhi", state "Delhi"), it is spoken once.
const askPrice = async (lang, row) => {
  const dataClient = { getMandiPrice: async () => ({ found: true, isSample: true, crop: 'onion', minPrice: 1, maxPrice: 3, modalPrice: 2, date: '2026-12-01', source: 'SAMPLE data (demo only)', ...row }) };
  return handleTurn({ state: { ...initialState(), step: 'await_intent', lang }, utterance: 'Delhi pyaaz', dataClient });
};

test('spokenPlace says a place once when the state repeats the mandi, and keeps both when they differ', () => {
  assert.equal(spokenPlace('Delhi', 'Delhi'), 'Delhi');
  assert.equal(spokenPlace('delhi', 'DELHI'), 'delhi', 'case does not matter');
  assert.equal(spokenPlace('  Delhi ', 'Delhi.'), 'Delhi', 'spacing and punctuation do not matter');
  assert.equal(spokenPlace('Azadpur, Delhi', 'Delhi'), 'Azadpur, Delhi', 'the mandi name already contains the state');
  assert.equal(spokenPlace('Delhi (Azadpur)', 'Delhi'), 'Delhi (Azadpur)');
  assert.equal(spokenPlace('दिल्ली', 'दिल्ली'), 'दिल्ली');
  assert.equal(spokenPlace('Meerut', 'Uttar Pradesh'), 'Meerut, Uttar Pradesh', 'different places are untouched');
  assert.equal(spokenPlace('Mandi', 'Himachal Pradesh'), 'Mandi, Himachal Pradesh');
  assert.equal(spokenPlace('Newark', 'New'), 'Newark, New', 'a word inside another word is not a repeat');
  assert.equal(spokenPlace('Agra', ''), 'Agra');
  assert.equal(spokenPlace('', 'Uttar Pradesh'), 'Uttar Pradesh');
  assert.equal(spokenPlace(undefined, undefined), '');
});

test('hinglish price answer: "Delhi mandi mein", not "Delhi, Delhi mandi mein"; other places keep their state', async () => {
  const same = await askPrice('hinglish', { mandi: 'Delhi', state: 'Delhi' });
  assert.match(same.replyText, /bhaav, Delhi mandi mein, 1 December 2026 ka\./);
  assert.doesNotMatch(same.replyText, /Delhi, Delhi/);
  const other = await askPrice('hinglish', { mandi: 'Meerut', state: 'Uttar Pradesh' });
  assert.match(other.replyText, /Meerut, Uttar Pradesh mandi mein/, 'unchanged when the state adds information');
});

test('english price answer: "in Delhi mandi", not "in Delhi, Delhi mandi"', async () => {
  const same = await askPrice('english', { mandi: 'Delhi', state: 'Delhi' });
  assert.match(same.replyText, /price, in Delhi mandi, as of 1 December 2026\./);
  assert.doesNotMatch(same.replyText, /Delhi, Delhi/);
  const other = await askPrice('english', { mandi: 'Meerut', state: 'Uttar Pradesh' });
  assert.match(other.replyText, /in Meerut, Uttar Pradesh mandi, as of/);
});

test('hindi price answer says the place once too, and its wording is untouched', async () => {
  const same = await askPrice('hindi', { mandi: 'Delhi', state: 'Delhi' });
  assert.match(same.replyText, /का भाव, Delhi मंडी में, 1 दिसंबर 2026 का।/);
  assert.doesNotMatch(same.replyText, /Delhi, Delhi/);
  const other = await askPrice('hindi', { mandi: 'Meerut', state: 'Uttar Pradesh' });
  assert.match(other.replyText, /Meerut, Uttar Pradesh मंडी में/);
});

test('the real sample Delhi onion row is spoken once in all three languages', async () => {
  for (const [lang, said] of [['hinglish', /Delhi mandi mein/], ['english', /in Delhi mandi/], ['hindi', /Delhi मंडी में/]]) {
    const turn = await handleTurn({ state: { ...initialState(), step: 'await_intent', lang }, utterance: 'Delhi mein pyaaz ka bhaav', dataClient: client });
    assert.match(turn.replyText, said, lang);
    assert.doesNotMatch(turn.replyText, /Delhi, Delhi/, lang);
  }
});
