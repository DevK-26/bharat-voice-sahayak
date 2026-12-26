import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GREETING, handleTurn, initialState } from '../src/conversation.js';
import { buildConfig } from '../src/config.js';
import { createDataClient } from '../src/data/bharatdata.js';

const client = createDataClient({ config: buildConfig({ DATA_MODE: 'sample' }) });
const mandiMemory = { lastIntent: 'mandi', lastCity: 'meerut', lastCrop: 'wheat' };
const greet = (memory) => handleTurn({ state: initialState(), dataClient: client, memory });

test('new caller (no memory) gets the unchanged standard greeting', async () => {
  for (const memory of [undefined, null, {}, { lastIntent: '', lastCity: '', lastCrop: '' }]) {
    const turn = await greet(memory);
    assert.equal(turn.replyText, GREETING);
    assert.equal(turn.state.step, 'await_intent');
    assert.equal(turn.event.outcome, 'greeted');
  }
});

test('returning mandi caller is offered their last crop+city as press-1', async () => {
  const turn = await greet(mandiMemory);
  assert.equal(turn.action, 'gather');
  assert.equal(turn.state.step, 'await_shortcut');
  assert.deepEqual([turn.state.intent, turn.state.crop, turn.state.city], ['mandi', 'wheat', 'meerut']);
  assert.match(turn.replyText, /Pichhli baar aapne Meerut mein gehun ka bhaav poochha tha/);
  assert.match(turn.replyText, /Wahi phir se sunne ke liye ek dabaiye/);
  assert.equal(turn.event.outcome, 'returning_greeted');
});

test('returning AQI caller is offered their last city', async () => {
  const turn = await greet({ lastIntent: 'aqi', lastCity: 'delhi', lastCrop: 'wheat' });
  assert.match(turn.replyText, /Pichhli baar aapne Delhi ka AQI poochha tha/);
  assert.equal(turn.state.crop, '', 'a stale crop is not mixed into an AQI shortcut');
});

test('memory that cannot be answered (unknown/tampered keys) falls back to the normal greeting', async () => {
  for (const memory of [
    { lastIntent: 'mandi', lastCity: 'atlantis', lastCrop: 'wheat' },
    { lastIntent: 'mandi', lastCity: 'meerut', lastCrop: '' },
    { lastIntent: 'booking', lastCity: 'meerut', lastCrop: 'wheat' },
    'junk',
  ]) {
    assert.equal((await greet(memory)).replyText, GREETING);
  }
});

const shortcutState = { step: 'await_shortcut', intent: 'mandi', crop: 'wheat', city: 'meerut', retries: 0 };

test('press 1 (or "haan"/"wahi"/Devanagari yes) repeats the remembered query, SAMPLE disclosed', async () => {
  for (const input of [{ digits: '1' }, { utterance: 'haan' }, { utterance: 'wahi' }, { utterance: 'हाँ' }, { utterance: 'ji' }]) {
    const turn = await handleTurn({ state: shortcutState, dataClient: client, ...input });
    assert.match(turn.replyText, /2450/, JSON.stringify(input));
    assert.match(turn.replyText, /SAMPLE/);
    assert.equal(turn.event.outcome, 'answered');
    assert.equal(turn.state.step, 'await_intent');
  }
  const aqi = await handleTurn({ state: { ...shortcutState, intent: 'aqi', crop: '', city: 'delhi' }, digits: '1', dataClient: client });
  assert.match(aqi.replyText, /Delhi ka AQI 245/);
});

test('press 2 (or "nahi"/"naya") goes to the normal menu instead of ending the call', async () => {
  for (const input of [{ digits: '2' }, { utterance: 'nahi' }, { utterance: 'नहीं' }, { utterance: 'naya' }]) {
    const turn = await handleTurn({ state: shortcutState, dataClient: client, ...input });
    assert.equal(turn.action, 'gather', JSON.stringify(input));
    assert.equal(turn.state.step, 'await_intent');
    assert.match(turn.replyText, /Mandi bhaav ke liye ek/);
  }
});

test('a returning caller can still say or press something different', async () => {
  const aqi = await handleTurn({ state: shortcutState, utterance: 'Delhi ka AQI batao', dataClient: client });
  assert.match(aqi.replyText, /245/);
  const booking = await handleTurn({ state: shortcutState, digits: '3', dataClient: client });
  assert.equal(booking.state.step, 'await_slot');
  const bye = await handleTurn({ state: shortcutState, utterance: 'nahi bas dhanyavaad', dataClient: client });
  assert.equal(bye.action, 'hangup');
  assert.equal((await handleTurn({ state: shortcutState, digits: '0', dataClient: client })).action, 'hangup');
});

test('unclear input in the shortcut step re-offers the shortcut, then gives up', async () => {
  let state = shortcutState;
  for (let i = 1; i <= 2; i += 1) {
    const turn = await handleTurn({ state, utterance: 'xyzzy', dataClient: client });
    assert.equal(turn.state.step, 'await_shortcut');
    assert.equal(turn.state.retries, i);
    assert.match(turn.replyText, /Pichhli baar aapne Meerut mein gehun/);
    state = turn.state;
  }
  assert.equal((await handleTurn({ state, digits: '5', dataClient: client })).action, 'hangup');
});

test('tampered shortcut state is not trusted', async () => {
  const turn = await handleTurn({ state: { ...shortcutState, city: 'atlantis' }, digits: '1', dataClient: client });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.state.step, 'await_intent');
  assert.doesNotMatch(turn.replyText, /rupaye/);
});
