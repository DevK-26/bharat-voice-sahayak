import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOOKING_DEMO_NOTICE, GREETING, MAX_RETRIES, detectIntent, extractSlot, handleTurn, initialState } from '../src/conversation.js';
import { buildConfig } from '../src/config.js';
import { createDataClient } from '../src/data/bharatdata.js';

const client = createDataClient({ config: buildConfig({ DATA_MODE: 'sample' }) });
const at = (step, extra = {}) => ({ ...initialState(), step, ...extra });

test('greeting offers callback on 3', async () => {
  assert.match(GREETING, /Callback/);
  assert.match(GREETING, /teen dabaiye/);
});

test('DTMF 3 at the menu asks for a time slot', async () => {
  const turn = await handleTurn({ state: at('await_intent'), digits: '3', dataClient: client });
  assert.equal(turn.action, 'gather');
  assert.equal(turn.state.step, 'await_slot');
  assert.equal(turn.state.intent, 'booking');
  assert.match(turn.replyText, /Subah ke liye ek/);
  assert.match(turn.replyText, /dopahar ke liye do/);
  assert.match(turn.replyText, /shaam ke liye teen/);
  assert.equal(turn.event, null, 'asking a question is not a loggable outcome');
});

test('spoken callback request asks for a slot (Hinglish and Devanagari)', async () => {
  for (const utterance of ['callback chahiye', 'mujhe call back book karna hai', 'कॉल बैक चाहिए', 'booking karni hai']) {
    assert.equal(detectIntent(utterance), 'booking', utterance);
    const turn = await handleTurn({ state: at('await_intent'), utterance, dataClient: client });
    assert.equal(turn.state.step, 'await_slot', utterance);
  }
});

test('slot by DTMF 1/2/3: confirms aloud, emits a booking event, returns to the menu', async () => {
  const expected = { 1: ['morning', 'subah'], 2: ['afternoon', 'dopahar'], 3: ['evening', 'shaam'] };
  for (const [digit, [slot, hindi]] of Object.entries(expected)) {
    const turn = await handleTurn({ state: at('await_slot', { intent: 'booking' }), digits: digit, dataClient: client });
    assert.equal(turn.action, 'gather');
    assert.equal(turn.state.step, 'await_intent');
    assert.match(turn.replyText, new RegExp(`${hindi} ka callback note kar liya`));
    assert.match(turn.replyText, /Aur kuch/);
    assert.deepEqual(turn.event.booking, { slot });
    assert.equal(turn.event.intent, 'booking');
    assert.equal(turn.event.outcome, 'booked');
    assert.equal(turn.event.sms.type, 'booking');
  }
});

test('slot by speech, including Devanagari and Hinglish variants', async () => {
  const cases = { subah: 'morning', 'सुबह': 'morning', savere: 'morning', dopahar: 'afternoon', 'दोपहर': 'afternoon', 'shaam ko': 'evening', 'शाम': 'evening', evening: 'evening' };
  for (const [utterance, slot] of Object.entries(cases)) {
    assert.equal(extractSlot(utterance), slot, utterance);
    const turn = await handleTurn({ state: at('await_slot', { intent: 'booking' }), utterance, dataClient: client });
    assert.equal(turn.event.booking.slot, slot, utterance);
  }
  assert.equal(extractSlot('gehun'), null);
});

test('one-shot: callback and slot in the same sentence books immediately', async () => {
  const turn = await handleTurn({ state: at('await_intent'), utterance: 'shaam ko callback chahiye', dataClient: client });
  assert.equal(turn.event.booking.slot, 'evening');
});

test('the booking confirmation is honest that no real callback happens (demo)', async () => {
  const turn = await handleTurn({ state: at('await_slot', { intent: 'booking' }), digits: '1', dataClient: client });
  assert.ok(turn.replyText.includes(BOOKING_DEMO_NOTICE));
  assert.match(BOOKING_DEMO_NOTICE, /demo/);
});

test('invalid slot input retries, then gives up gracefully', async () => {
  let state = at('await_slot', { intent: 'booking' });
  for (let i = 1; i <= MAX_RETRIES; i += 1) {
    const turn = await handleTurn({ state, digits: '9', dataClient: client });
    assert.equal(turn.action, 'gather');
    assert.equal(turn.state.step, 'await_slot');
    assert.equal(turn.state.retries, i);
    assert.match(turn.replyText, /Samajh nahi aaya/);
    assert.match(turn.replyText, /Subah ke liye ek/);
    assert.equal(turn.event.outcome, 'retry');
    state = turn.state;
  }
  const last = await handleTurn({ state, utterance: 'blah', dataClient: client });
  assert.equal(last.action, 'hangup');
  assert.equal(last.event.outcome, 'gave_up');
});

test('0 or goodbye while choosing a slot ends the call without booking', async () => {
  const zero = await handleTurn({ state: at('await_slot', { intent: 'booking' }), digits: '0', dataClient: client });
  assert.equal(zero.action, 'hangup');
  assert.equal(zero.event.booking, undefined);
  const bye = await handleTurn({ state: at('await_slot', { intent: 'booking' }), utterance: 'dhanyavaad', dataClient: client });
  assert.equal(bye.action, 'hangup');
});

test('events: answers carry data source and what to remember; not-found remembers nothing', async () => {
  const mandi = await handleTurn({ state: at('await_intent'), utterance: 'Meerut gehun', dataClient: client });
  assert.deepEqual(
    { ...mandi.event, sms: undefined },
    { intent: 'mandi', outcome: 'answered', dataSource: 'sample', crop: 'wheat', city: 'meerut', remember: { lastIntent: 'mandi', lastCity: 'meerut', lastCrop: 'wheat' }, sms: undefined },
  );
  assert.equal(mandi.event.sms.type, 'mandi');
  assert.equal(mandi.event.sms.result.isSample, true);
  const missing = await handleTurn({ state: at('await_intent'), utterance: 'chawal Patna', dataClient: client });
  assert.equal(missing.event.outcome, 'not_found');
  assert.equal(missing.event.remember, null);
  assert.equal(missing.event.sms, null);
  assert.equal(missing.event.dataSource, null);
});
