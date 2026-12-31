import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildActionUrl, escapeXml, parseStateFromQuery, sayGather, sayHangup } from '../src/twiml.js';
import { sanitizeState } from '../src/conversation.js';
import { checkTwiml } from '../test-helpers/twiml-check.js';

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

// XML 1.0 allows only #x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD] | [#x10000-#x10FFFF].
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

test('escapeXml strips characters XML 1.0 cannot carry, and keeps tab, newline, carriage return and real text', () => {
  const control = Array.from({ length: 32 }, (_, i) => String.fromCharCode(i)).join('');
  const cleaned = escapeXml(`a${control}b`);
  assert.equal(cleaned, 'a\t\n\rb', 'only tab, newline and CR survive of the C0 controls');
  assert.equal(escapeXml('x\u0000y\u0007z\u001Bw\u000B\u000C'), 'xyzw');
  assert.equal(escapeXml('a\uFFFEb\uFFFFc'), 'abc', 'non-characters are not legal XML either');
  assert.equal(escapeXml('lone \uD83D high and \uDE00 low'), 'lone  high and  low', 'unpaired surrogates are dropped');
  assert.equal(escapeXml('दिल्ली 😀 \u0085 \u00A0'), 'दिल्ली 😀 \u0085 \u00A0', 'Devanagari, a valid surrogate pair and C1/NBSP are untouched');
  assert.equal(escapeXml('<\u0000script>'), '&lt;script&gt;', 'stripping happens before escaping and cannot reassemble markup');
  assert.equal(escapeXml('&\u0001amp;'), '&amp;amp;');
});

test('a stray control character in a reply, a URL, a voice or a hint never makes the TwiML invalid', () => {
  const dirty = 'Meerut\u0000 mein\u0008 gehun\u001F ka bhaav\uFFFE';
  const gather = sayGather({ text: dirty, actionUrl: 'https://x.test/voice/respond?step=a\u0003b', language: 'hi-IN\u0000', voice: 'Polly\u0001', noInputText: 'koi\u0002 jawab', hints: ['gehun\u0004', 'tamatar'] });
  const hangup = sayHangup({ text: dirty });
  for (const xml of [gather, hangup]) {
    assert.doesNotMatch(xml, XML_INVALID);
    checkTwiml(xml);
  }
  assert.match(gather, /<Say voice="Polly" language="hi-IN">Meerut mein gehun ka bhaav<\/Say>/);
  assert.match(gather, /<Gather input="speech dtmf" language="hi-IN"/);
  assert.match(gather, /action="https:\/\/x\.test\/voice\/respond\?step=ab"/);
});
