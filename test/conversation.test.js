import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GREETING,
  MAX_RETRIES,
  detectIntent,
  extractCity,
  extractCrop,
  handleTurn,
  initialState,
  normalizeText,
  speakDate,
} from '../src/conversation.js';
import { buildConfig } from '../src/config.js';
import { createDataClient } from '../src/data/bharatdata.js';

const sampleClient = () => createDataClient({ config: buildConfig({ DATA_MODE: 'sample' }) });
const at = (step, extra = {}) => ({ ...initialState(), step, ...extra });

test('normalizeText lowercases, strips punctuation and Devanagari danda', () => {
  assert.equal(normalizeText('  Meerut, KA  Bhaav!! '), 'meerut ka bhaav');
  assert.equal(normalizeText('दिल्ली का AQI।'), 'दिल्ली का aqi');
  assert.equal(normalizeText(undefined), '');
});

test('intent detection: Hinglish and Devanagari', () => {
  assert.equal(detectIntent('mandi bhaav batao'), 'mandi');
  assert.equal(detectIntent('gehun ka rate kya hai'), 'mandi');
  assert.equal(detectIntent('मंडी भाव बताइए'), 'mandi');
  assert.equal(detectIntent('टमाटर'), 'mandi');
  assert.equal(detectIntent('AQI batao'), 'aqi');
  assert.equal(detectIntent('aaj hawa kaisi hai'), 'aqi');
  assert.equal(detectIntent('हवा की क्वालिटी'), 'aqi');
  assert.equal(detectIntent('pollution kitna hai'), 'aqi');
  assert.equal(detectIntent('dhanyavaad'), 'goodbye');
  assert.equal(detectIntent('bas, bye'), 'goodbye');
  assert.equal(detectIntent('धन्यवाद'), 'goodbye');
  assert.equal(detectIntent('madad chahiye'), 'help');
  assert.equal(detectIntent('blah blah'), 'unknown');
  assert.equal(detectIntent(''), 'unknown');
});

test('entity extraction: crops', () => {
  const cases = {
    'gehun ka bhaav': 'wheat',
    'Wheat price': 'wheat',
    'गेहूं': 'wheat',
    tamatar: 'tomato',
    'टमाटर का दाम': 'tomato',
    pyaaz: 'onion',
    'प्याज़': 'onion',
    'प्याज': 'onion',
    aalu: 'potato',
    'आलू': 'potato',
    chawal: 'rice',
    dhaan: 'paddy',
  };
  for (const [input, key] of Object.entries(cases)) {
    assert.equal(extractCrop(input)?.key, key, input);
  }
  assert.equal(extractCrop('kuch aur'), null);
  assert.equal(extractCrop('प्यास'), null);
});

test('entity extraction: cities', () => {
  const cases = {
    'meerut mein': 'meerut',
    'मेरठ': 'meerut',
    'दिल्ली ka AQI': 'delhi',
    Delhi: 'delhi',
    'आगरा': 'agra',
    Bangalore: 'bengaluru',
    'bengaluru': 'bengaluru',
    Mumbai: 'mumbai',
    lucknow: 'lucknow',
    jaipur: 'jaipur',
    patna: 'patna',
    kolkata: 'kolkata',
    chennai: 'chennai',
    hyderabad: 'hyderabad',
    pune: 'pune',
  };
  for (const [input, key] of Object.entries(cases)) {
    assert.equal(extractCity(input)?.key, key, input);
  }
  assert.equal(extractCity('gehun'), null);
});

test('speakDate reads ISO dates/timestamps and never guesses unknown formats', () => {
  assert.equal(speakDate('2026-12-01'), '1 December 2026');
  assert.equal(speakDate('2026-12-01T09:00:00+05:30'), '1 December 2026, 09:00 baje');
  assert.equal(speakDate('01/12/2026'), '01/12/2026');
  assert.equal(speakDate(''), '');
});

test('start: greeting asks mandi or AQI and waits for intent', async () => {
  const turn = await handleTurn({ state: initialState(), dataClient: sampleClient() });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.replyText, GREETING);
  assert.equal(turn.state.step, 'await_intent');
  assert.match(turn.replyText, /AQI/);
  assert.match(turn.replyText, /mandi/i);
});

test('mandi flow, one-shot: crop + city in a single utterance skips follow-up', async () => {
  const turn = await handleTurn({
    state: at('await_intent'),
    utterance: 'Meerut mein gehun ka bhaav',
    dataClient: sampleClient(),
  });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.state.step, 'await_intent');
  assert.match(turn.replyText, /gehun/);
  assert.match(turn.replyText, /Meerut/);
  assert.match(turn.replyText, /2450/); // modal
  assert.match(turn.replyText, /2350/); // min
  assert.match(turn.replyText, /2550/); // max
  assert.match(turn.replyText, /1 December 2026/);
  assert.match(turn.replyText, /Source: SAMPLE data/);
  assert.match(turn.replyText, /Aur kuch/);
});

test('mandi flow, two-step: intent, then crop+city question, then answer', async () => {
  const client = sampleClient();
  let turn = await handleTurn({ state: at('await_intent'), utterance: 'mandi bhaav', dataClient: client });
  assert.equal(turn.state.step, 'await_crop_city');
  assert.equal(turn.state.intent, 'mandi');
  assert.match(turn.replyText, /fasal/);

  turn = await handleTurn({ state: turn.state, utterance: 'pyaaz Delhi', dataClient: client });
  assert.match(turn.replyText, /pyaaz/);
  assert.match(turn.replyText, /1700/);
  assert.equal(turn.state.step, 'await_intent');
});

test('mandi flow: crop first, then city question, then answer', async () => {
  const client = sampleClient();
  let turn = await handleTurn({ state: at('await_intent'), utterance: 'aalu ka bhaav', dataClient: client });
  assert.equal(turn.state.step, 'await_city');
  assert.equal(turn.state.crop, 'potato');
  turn = await handleTurn({ state: turn.state, utterance: 'Agra', dataClient: client });
  assert.match(turn.replyText, /1100/);
  assert.match(turn.replyText, /Agra/);
});

test('mandi flow: Devanagari utterances work end to end', async () => {
  const turn = await handleTurn({
    state: at('await_intent'),
    utterance: 'मेरठ में गेहूं का भाव',
    dataClient: sampleClient(),
  });
  assert.match(turn.replyText, /2450/);
});

test('AQI flow: city asked, then answered with category, advice, timestamp, source', async () => {
  const client = sampleClient();
  let turn = await handleTurn({ state: at('await_intent'), utterance: 'AQI batao', dataClient: client });
  assert.equal(turn.state.step, 'await_city');
  assert.equal(turn.state.intent, 'aqi');

  turn = await handleTurn({ state: turn.state, utterance: 'Delhi', dataClient: client });
  assert.match(turn.replyText, /Delhi ka AQI 245/);
  assert.match(turn.replyText, /Poor/);
  assert.match(turn.replyText, /Hawa kharab hai/);
  assert.match(turn.replyText, /1 December 2026/);
  assert.match(turn.replyText, /Source: SAMPLE data/);
  assert.match(turn.replyText, /Aur kuch/);
});

test('AQI flow, one-shot: city in the same utterance', async () => {
  const turn = await handleTurn({ state: at('await_intent'), utterance: 'दिल्ली का AQI', dataClient: sampleClient() });
  assert.match(turn.replyText, /245/);
});

test('sample data is disclosed in every spoken sample answer', async () => {
  const client = sampleClient();
  const mandi = await handleTurn({ state: at('await_intent'), utterance: 'tamatar Meerut', dataClient: client });
  const aqi = await handleTurn({ state: at('await_intent'), utterance: 'AQI Mumbai', dataClient: client });
  for (const turn of [mandi, aqi]) {
    assert.match(turn.replyText, /SAMPLE/);
    assert.match(turn.replyText, /demo/);
  }
});

test('live (non-sample) answers are not labelled SAMPLE', async () => {
  const stub = {
    getMandiPrice: async () => ({
      found: true, isSample: false, source: 'BharatData, daily mandi prices (Agmarknet)',
      crop: 'Wheat', mandi: 'Meerut', state: 'Uttar Pradesh', minPrice: 2300, maxPrice: 2500, modalPrice: 2400, date: '2026-12-20',
    }),
  };
  const turn = await handleTurn({ state: at('await_intent'), utterance: 'gehun Meerut', dataClient: stub });
  assert.doesNotMatch(turn.replyText, /SAMPLE/);
  assert.match(turn.replyText, /20 December 2026/);
  assert.match(turn.replyText, /BharatData/);
});

test('fallback from a live failure is announced', async () => {
  const stub = {
    getAqi: async () => ({
      found: true, isSample: true, fallbackReason: 'live_timeout', source: 'SAMPLE data (demo only)',
      city: 'Delhi', aqi: 245, category: 'Poor', advice: 'Hawa kharab hai.', timestamp: '2026-12-01T09:00:00+05:30',
    }),
  };
  const turn = await handleTurn({ state: at('await_intent'), utterance: 'Delhi AQI', dataClient: stub });
  assert.match(turn.replyText, /Live data abhi nahi mil paya/);
  assert.match(turn.replyText, /SAMPLE/);
});

test('not-found answer does not invent a price and offers a retry', async () => {
  const turn = await handleTurn({
    state: at('await_intent'),
    utterance: 'chawal Patna',
    dataClient: sampleClient(),
  });
  assert.equal(turn.action, 'gather');
  assert.match(turn.replyText, /bhaav nahi mila/);
  assert.match(turn.replyText, /dobara koshish/);
  assert.doesNotMatch(turn.replyText, /\d{3,}/); // no price-like numbers
  assert.doesNotMatch(turn.replyText, /rupaye/);
  assert.equal(turn.state.step, 'await_intent');

  const aqi = await handleTurn({ state: at('await_intent'), utterance: 'AQI Pune', dataClient: sampleClient() });
  assert.match(aqi.replyText, /AQI nahi mila/);
  assert.doesNotMatch(aqi.replyText, /\d{2,}/);
});

test('unknown input: polite retry, then graceful goodbye after max retries', async () => {
  const client = sampleClient();
  let state = at('await_intent');
  for (let i = 1; i <= MAX_RETRIES; i += 1) {
    const turn = await handleTurn({ state, utterance: 'xyzzy plugh', dataClient: client });
    assert.equal(turn.action, 'gather');
    assert.match(turn.replyText, /Samajh nahi aaya, phir se boliye/);
    assert.equal(turn.state.retries, i);
    state = turn.state;
  }
  const last = await handleTurn({ state, utterance: 'xyzzy plugh', dataClient: client });
  assert.equal(last.action, 'hangup');
  assert.match(last.replyText, /Dhanyavaad/);
});

test('empty input (no speech, no digits) counts as a retry', async () => {
  const turn = await handleTurn({ state: at('await_intent'), utterance: '', digits: '', dataClient: sampleClient() });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.state.retries, 1);
});

test('retries also end gracefully inside slot-filling steps', async () => {
  const client = sampleClient();
  let state = at('await_city', { intent: 'aqi' });
  let turn;
  for (let i = 0; i <= MAX_RETRIES; i += 1) {
    turn = await handleTurn({ state, utterance: 'hmm', dataClient: client });
    state = turn.state;
  }
  assert.equal(turn.action, 'hangup');
});

test('DTMF: 1 = mandi, 2 = AQI, 0 = goodbye', async () => {
  const client = sampleClient();
  const one = await handleTurn({ state: at('await_intent'), digits: '1', dataClient: client });
  assert.equal(one.state.step, 'await_crop_city');
  assert.equal(one.state.intent, 'mandi');

  const two = await handleTurn({ state: at('await_intent'), digits: '2', dataClient: client });
  assert.equal(two.state.step, 'await_city');
  assert.equal(two.state.intent, 'aqi');

  const zero = await handleTurn({ state: at('await_intent'), digits: '0', dataClient: client });
  assert.equal(zero.action, 'hangup');

  const other = await handleTurn({ state: at('await_intent'), digits: '7', dataClient: client });
  assert.equal(other.action, 'gather');
  assert.equal(other.state.retries, 1);
});

test('goodbye by speech ends the call; done step always hangs up', async () => {
  const client = sampleClient();
  const bye = await handleTurn({ state: at('await_intent'), utterance: 'nahi bas, dhanyavaad', dataClient: client });
  assert.equal(bye.action, 'hangup');
  const done = await handleTurn({ state: at('done'), utterance: 'gehun', dataClient: client });
  assert.equal(done.action, 'hangup');
});

test('help intent explains capabilities without burning a retry', async () => {
  const turn = await handleTurn({ state: at('await_intent'), utterance: 'madad', dataClient: sampleClient() });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.state.retries, 0);
  assert.match(turn.replyText, /AQI/);
});

test('tampered state is sanitized, not trusted', async () => {
  const turn = await handleTurn({
    state: { step: 'bogus', intent: 'x', crop: '../../etc', city: 'A'.repeat(500), retries: '99' },
    utterance: '',
    dataClient: sampleClient(),
  });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.replyText, GREETING);
});
