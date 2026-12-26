// Test helper (not a test file): a tiny structural validator for the TwiML this app emits. Zero dependencies.
//
// It is NOT a general XML parser and it is NOT Twilio's validator. It checks what can go wrong in THIS app's
// output: a missing XML declaration, mismatched or unknown tags, unquoted attributes, and unescaped `<` or `&`
// in text or attribute values (the hostile-text case). Anything it accepts still has to be accepted by Twilio:
// that has not been verified (no real call has been made).

const ALLOWED_TAGS = new Set(['Response', 'Say', 'Gather', 'Hangup', 'Redirect']);
const TOKEN = /<\?xml[^?]*\?>|<\/([A-Za-z]+)\s*>|<([A-Za-z]+)((?:\s+[A-Za-z]+="[^"<]*")*)\s*(\/?)>|<|[^<]+/g;
const ATTR = /([A-Za-z]+)="([^"]*)"/g;
const ENTITY = /&(amp|lt|gt|quot|apos);/g;

const decode = (s) =>
  s.replace(ENTITY, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]);

/** A lone `&` (not one of the five entities) is invalid XML. */
function assertEscaped(text, where) {
  if (/&(?!(amp|lt|gt|quot|apos);)/.test(text)) throw new Error(`unescaped & in ${where}`);
}

/**
 * Validate a TwiML document. Throws an Error describing the first problem.
 * @returns {{ says: string[], gather: null | { action: string, attrs: Record<string,string> }, hangup: boolean, redirect: string }}
 */
export function checkTwiml(xml) {
  if (typeof xml !== 'string') throw new Error('TwiML is not a string');
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) throw new Error('missing XML declaration');
  const stack = [];
  const out = { says: [], gather: null, hangup: false, redirect: '' };
  let roots = 0;
  let sayText = null;
  let redirectText = null;
  const body = xml.slice(xml.indexOf('?>') + 2);
  for (const m of body.matchAll(TOKEN)) {
    const [raw, closeName, openName, attrText = '', selfClose] = m;
    if (raw === '<') throw new Error('stray < in document');
    if (closeName) {
      if (stack.pop() !== closeName) throw new Error(`mismatched </${closeName}>`);
      if (closeName === 'Say') { out.says.push(decode(sayText ?? '')); sayText = null; }
      if (closeName === 'Redirect') { out.redirect = decode(redirectText ?? ''); redirectText = null; }
      continue;
    }
    if (openName) {
      if (!ALLOWED_TAGS.has(openName)) throw new Error(`unexpected tag <${openName}>`);
      const attrs = {};
      for (const a of attrText.matchAll(ATTR)) {
        assertEscaped(a[2], `attribute ${a[1]}`);
        attrs[a[1]] = decode(a[2]);
      }
      if (openName === 'Response') {
        roots += 1;
        if (stack.length) throw new Error('Response must be the root');
      } else if (!stack.length) {
        throw new Error(`<${openName}> outside <Response>`);
      }
      if (openName === 'Gather') out.gather = { action: attrs.action ?? '', attrs };
      if (openName === 'Hangup') out.hangup = true;
      if (openName === 'Say') sayText = '';
      if (openName === 'Redirect') redirectText = '';
      if (!selfClose) stack.push(openName);
      else if (openName === 'Say') { out.says.push(''); sayText = null; }
      continue;
    }
    // text node
    if (!stack.length) {
      if (raw.trim()) throw new Error('text outside <Response>');
      continue;
    }
    assertEscaped(raw, 'text');
    const top = stack[stack.length - 1];
    if (top === 'Say') sayText += raw;
    else if (top === 'Redirect') redirectText += raw;
    else if (raw.trim()) throw new Error(`text directly inside <${top}>`);
  }
  if (stack.length) throw new Error(`unclosed <${stack.at(-1)}>`);
  if (roots !== 1) throw new Error(`expected exactly one <Response>, found ${roots}`);
  if (!out.says.length) throw new Error('no <Say>: the caller would hear nothing');
  return out;
}
