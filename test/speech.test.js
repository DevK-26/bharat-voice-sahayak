import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEECH_HINTS, detectIntent, extractCity, extractCrop, handleTurn, initialState, normalizeText } from '../src/conversation.js';
import { buildConfig } from '../src/config.js';
import { createDataClient } from '../src/data/bharatdata.js';
import { sayGather } from '../src/twiml.js';

const client = createDataClient({ config: buildConfig({ DATA_MODE: 'sample' }) });

test('normalizeText collapses nukta and chandrabindu spelling variants', () => {
  assert.equal(normalizeText('प्याज़'), normalizeText('प्याज'));
  assert.equal(normalizeText('गेहूँ'), normalizeText('गेहूं'));
});

test('Devanagari crop names', () => {
  const cases = {
    'गेहूं का भाव': 'wheat', 'गेहूँ': 'wheat', 'गेंहू': 'wheat',
    'धान': 'paddy', 'धान का रेट': 'paddy',
    'आलू': 'potato', 'आलू का दाम': 'potato',
    'प्याज': 'onion', 'प्याज़': 'onion',
    'टमाटर': 'tomato', 'टमाटर का भाव': 'tomato',
    'चावल': 'rice',
  };
  for (const [input, key] of Object.entries(cases)) assert.equal(extractCrop(input)?.key, key, input);
});

test('Hinglish crop variants', () => {
  const cases = { gehu: 'wheat', gehoon: 'wheat', kanak: 'wheat', tamaatar: 'tomato', tometo: 'tomato', pyaz: 'onion', piyaz: 'onion', kanda: 'onion', aaloo: 'potato', alu: 'potato', chaval: 'rice', paddy: 'paddy' };
  for (const [input, key] of Object.entries(cases)) assert.equal(extractCrop(`${input} ka bhaav`)?.key, key, input);
});

test('Devanagari city names', () => {
  const cases = {
    'मेरठ': 'meerut', 'दिल्ली': 'delhi', 'नई दिल्ली': 'delhi', 'लखनऊ': 'lucknow', 'आगरा': 'agra', 'जयपुर': 'jaipur',
    'मुंबई': 'mumbai', 'बेंगलुरु': 'bengaluru', 'पटना': 'patna', 'कोलकाता': 'kolkata', 'चेन्नई': 'chennai', 'हैदराबाद': 'hyderabad', 'पुणे': 'pune',
  };
  for (const [input, key] of Object.entries(cases)) {
    assert.equal(extractCity(`${input} में`)?.key, key, input);
  }
});

test('Hinglish city variants', () => {
  const cases = { dilli: 'delhi', 'new delhi': 'delhi', merath: 'meerut', lakhnau: 'lucknow', aagra: 'agra', jaypur: 'jaipur', bombay: 'mumbai', calcutta: 'kolkata', madras: 'chennai', haidarabad: 'hyderabad', poona: 'pune' };
  for (const [input, key] of Object.entries(cases)) assert.equal(extractCity(`${input} mein`)?.key, key, input);
});

test('near-misses do not match', () => {
  assert.equal(extractCrop('प्यास'), null);
  assert.equal(extractCity('दिल'), null);
  assert.equal(extractCity('meerutt'), null);
});

test('end to end in Devanagari: the answers still come from SAMPLE data and say so', async () => {
  const state = { ...initialState(), step: 'await_intent' };
  const ask = (utterance) => handleTurn({ state, utterance, dataClient: client });
  const wheat = await ask('मेरठ में गेहूं का भाव बताइए');
  assert.match(wheat.replyText, /2450/);
  assert.match(wheat.replyText, /SAMPLE/);
  const potato = await ask('आगरा में आलू का दाम');
  assert.match(potato.replyText, /1100/);
  const onion = await ask('दिल्ली में प्याज का रेट');
  assert.match(onion.replyText, /1700/);
  const tomato = await ask('मेरठ टमाटर');
  assert.match(tomato.replyText, /2200/);
  const aqi = await ask('जयपुर का AQI');
  assert.match(aqi.replyText, /AQI nahi mila/, 'Jaipur has no sample row: no invented value');
  assert.doesNotMatch(aqi.replyText, /\d{2,}/);
  const lucknow = await ask('लखनऊ में धान का भाव');
  assert.equal(lucknow.event.outcome, 'not_found');
});

test('intent words in Devanagari still route', () => {
  assert.equal(detectIntent('हवा कैसी है'), 'aqi');
  assert.equal(detectIntent('मंडी भाव'), 'mandi');
});

test('speech hints: crop/city vocabulary in Roman and Devanagari, within Twilio-style size limits', () => {
  for (const w of ['gehun', 'गेहूं', 'धान', 'आलू', 'प्याज', 'टमाटर', 'मेरठ', 'दिल्ली', 'लखनऊ', 'आगरा', 'जयपुर', 'meerut', 'subah', 'शाम', 'callback']) {
    assert.ok(SPEECH_HINTS.includes(normalizeText(w)), w);
  }
  assert.equal(new Set(SPEECH_HINTS).size, SPEECH_HINTS.length, 'no duplicates');
  assert.ok(SPEECH_HINTS.length <= 500, `${SPEECH_HINTS.length} phrases`);
  assert.ok(SPEECH_HINTS.join(', ').length <= 5000);
  assert.ok(SPEECH_HINTS.every((h) => h.length <= 100 && !h.includes(',')));
});

test('sayGather emits bargeIn and an escaped hints attribute', () => {
  const xml = sayGather({ text: 'hi', actionUrl: 'http://h/a', hints: ['gehun', 'a"b', 'गेहूं'] });
  assert.match(xml, /<Gather input="speech dtmf" language="hi-IN" speechTimeout="auto" numDigits="1" bargeIn="true" hints="gehun, a&quot;b, गेहूं" action=/);
  assert.doesNotMatch(sayGather({ text: 'hi', actionUrl: 'http://h/a' }), /hints=/);
});
