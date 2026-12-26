import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildActionUrl, escapeXml, parseStateFromQuery, sayGather, sayHangup } from '../src/twiml.js';
import { sanitizeState } from '../src/conversation.js';

test('escapeXml escapes all five XML special characters', () => {
  assert.equal(escapeXml(`<a href="x" t='y'>&</a>`), '&lt;a href=&quot;x&quot; t=&apos;y&apos;&gt;&amp;&lt;/a&gt;');
  assert.equal(escapeXml(undefined), '');
  assert.equal(escapeXml(42), '42');
});

test('sayGather produces a Gather with speech+dtmf, Say inside, and a no-input fallback', () => {
  const xml = sayGather({ text: 'Namaste & swagat', actionUrl: 'https://x.test/voice/respond?step=await_intent&retries=1' });
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?><Response>/);
  assert.match(xml, /<Gather input="speech dtmf" language="hi-IN" speechTimeout="auto"/);
  assert.match(xml, /method="POST"/);
  assert.match(xml, /action="https:\/\/x\.test\/voice\/respond\?step=await_intent&amp;retries=1"/);
  assert.match(xml, /<Gather[^>]*><Say language="hi-IN">Namaste &amp; swagat<\/Say><\/Gather>/);
  // fallback if nothing is said/pressed: a Say then a Redirect to the same action URL
  assert.match(xml, /<\/Gather><Say language="hi-IN">[^<]+<\/Say><Redirect method="POST">https:\/\/x\.test\/voice\/respond\?step=await_intent&amp;retries=1<\/Redirect><\/Response>$/);
});

test('sayGather honours language and voice, and escapes them', () => {
  const xml = sayGather({ text: 'hi', actionUrl: 'http://h/a', language: 'en-IN', voice: 'Polly."X' });
  assert.match(xml, /<Gather input="speech dtmf" language="en-IN"/);
  assert.match(xml, /<Say voice="Polly\.&quot;X" language="en-IN">hi<\/Say>/);
});

test('sayHangup says the text then hangs up', () => {
  const xml = sayHangup({ text: 'Dhanyavaad <3' });
  assert.match(xml, /<Response><Say language="hi-IN">Dhanyavaad &lt;3<\/Say><Hangup\/><\/Response>$/);
  assert.doesNotMatch(xml, /<Gather/);
});

test('buildActionUrl encodes state and parseStateFromQuery round-trips it', () => {
  const state = { step: 'await_city', intent: 'mandi', crop: 'wheat', city: '', retries: 1 };
  const url = new URL(buildActionUrl('https://example.test/', state));
  assert.equal(url.origin + url.pathname, 'https://example.test/voice/respond');
  assert.equal(url.searchParams.get('step'), 'await_city');
  assert.equal(url.searchParams.get('crop'), 'wheat');
  assert.equal(url.searchParams.has('city'), false); // empty values omitted

  const back = sanitizeState(parseStateFromQuery(url));
  assert.deepEqual(back, { step: 'await_city', intent: 'mandi', crop: 'wheat', city: '', retries: 1 });
});

test('parseStateFromQuery defaults to await_intent when step is missing', () => {
  const state = parseStateFromQuery(new URLSearchParams(''));
  assert.equal(state.step, 'await_intent');
});
