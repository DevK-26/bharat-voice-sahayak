#!/usr/bin/env node
// Judge quickstart: one command, about a second, no network, no credentials, nothing written to disk.
//
//   npm run judge                 play a scripted call against the real server and check the promises
//   npm run judge -- --json       print the transcript as JSON (the landing page demo is generated from this shape)
//
// What it does: starts the real HTTP server in this process on an ephemeral loopback port (SAMPLE data,
// in-memory store, a capturing SMS sender), then plays a call the way Twilio would: POST /voice, then one
// POST /voice/respond per turn, following the action URL each reply hands back. It prints what the caller
// would HEAR (the <Say> text) and checks the product promises on the actual output:
//
//   1. every price / AQI answer announces SAMPLE and speaks a data date and a source
//   2. an unknown crop/city gets a "not found" reply that contains no number at all
//   3. a keypad works as well as speech (the callback booking is done with keys)
//   4. a second call from the same number is greeted with a shortcut to the last question (caller memory)
//   5. each answer produces an SMS summary that carries the SAMPLE label and the data date (dry run, never sent)
//
// This is NOT a real phone call: no Twilio, no speech recognition, no text-to-speech. It proves the webhook
// logic end to end on this machine and says so in its output. Exit code 1 if any check fails.

import { pathToFileURL } from 'node:url';
import { buildConfig } from '../src/config.js';
import { createServer } from '../src/server.js';
import { createStore } from '../src/store.js';
import { memoryLogger } from '../src/logger.js';

// A number from the reserved fake range used by scripts/seed-demo.js (never a real subscriber).
export const JUDGE_PHONE = '+910000000099';

/** The scripted caller. `via` is how the caller answered: speech (as Twilio would transcribe it) or a key. */
export const SCRIPT = Object.freeze([
  { id: 'mandi', via: 'speech', input: 'Meerut mein gehun ka bhaav' },
  { id: 'aqi', via: 'speech', input: 'दिल्ली का AQI' },
  { id: 'notfound', via: 'speech', input: 'Patna mein chawal ka bhaav' },
  { id: 'callback', via: 'key', input: '3' },
  { id: 'evening', via: 'speech', input: 'shaam' },
  { id: 'bye', via: 'key', input: '0' },
]);

const decodeXml = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]);

/** What the caller hears: the first <Say> in the reply (the one inside <Gather>, or the goodbye). */
export function spokenText(xml) {
  const m = /<Say\b[^>]*>([\s\S]*?)<\/Say>/.exec(xml);
  return m ? decodeXml(m[1]) : '';
}

function nextAction(xml) {
  const m = /<Gather\b[^>]* action="([^"]+)"/.exec(xml);
  if (!m) return null;
  const u = new URL(decodeXml(m[1]));
  return `${u.pathname}${u.search}`;
}

/**
 * Play the scripted call plus a second call from the same number. Returns the transcript and the server's own
 * stats. Starts and stops its own server; never touches the disk or the network beyond loopback.
 */
export async function runScriptedCall({ phone = JUDGE_PHONE } = {}) {
  const config = buildConfig({ DATA_MODE: 'sample', PUBLIC_BASE_URL: 'http://localhost:3000', STORE_PATH: ':memory:' });
  const store = createStore({ path: ':memory:', logger: { log() {} } });
  const { logger } = memoryLogger();
  const smsBodies = [];
  const smsSender = {
    configured: false,
    blockReason: 'not_configured',
    async send({ body }) {
      smsBodies.push(body);
      return { sent: false, reason: 'not_configured' }; // a dry run: nothing is ever sent from here
    },
  };
  const server = createServer({ config, store, smsSender, logger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body) =>
    (await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    })).text();

  try {
    const turns = [];

    // Call 1: greeting, then every scripted turn.
    let xml = await post('/voice', { From: phone });
    turns.push({ id: 'greet', caller: null, agent: spokenText(xml) });
    let next = nextAction(xml);
    for (const step of SCRIPT) {
      if (!next) throw new Error(`the call ended before step "${step.id}"`);
      const before = smsBodies.length;
      xml = await post(next, { From: phone, ...(step.via === 'key' ? { Digits: step.input } : { SpeechResult: step.input }) });
      await server.idle();
      turns.push({
        id: step.id,
        caller: { via: step.via, text: step.input },
        agent: spokenText(xml),
        sms: smsBodies.length > before ? smsBodies[smsBodies.length - 1] : null,
      });
      next = nextAction(xml);
    }
    const callEnded = next === null;

    // Call 2, same number: the greeting should now be the returning-caller shortcut.
    const again = await post('/voice', { From: phone });
    const returning = { id: 'returning', caller: null, agent: spokenText(again) };

    const stats = await (await fetch(`${base}/api/stats`)).json();
    return { turns, returning, callEnded, stats };
  } finally {
    await server.idle();
    await new Promise((resolve) => server.close(resolve));
  }
}

/** The product promises, checked against a finished run. Returns [{ ok, label, detail }]. */
export function checkPromises({ turns, returning, callEnded, stats }) {
  const byId = Object.fromEntries(turns.map((t) => [t.id, t]));
  const answers = ['mandi', 'aqi'].map((id) => byId[id]);
  const hasDigit = (s) => /\d/.test(s);
  const checks = [];
  const add = (label, ok, detail = '') => checks.push({ ok: Boolean(ok), label, detail });

  add('greeting offers the menu in Hinglish', /mandi/i.test(byId.greet.agent) && /AQI/.test(byId.greet.agent) && /callback/i.test(byId.greet.agent));
  add('every price / AQI answer announces SAMPLE', answers.every((t) => /SAMPLE/.test(t.agent)));
  add('every answer speaks its data date and a source', answers.every((t) => /\b20\d\d\b/.test(t.agent) && /Source:/.test(t.agent)));
  add('a Devanagari spoken query is understood', /Delhi ka AQI/.test(byId.aqi.agent));
  add('unknown crop/city: says "not found" and speaks no number', !hasDigit(byId.notfound.agent) && /nahi mila/.test(byId.notfound.agent), byId.notfound.agent);
  add('callback booking works by keypad then speech, and says no real callback is made', /callback/i.test(byId.evening.agent) && /demo/i.test(byId.evening.agent));
  add('goodbye by key ends the call', callEnded && /Dhanyavaad/.test(byId.bye.agent));
  add('each answer has an SMS summary with the SAMPLE label and data date (dry run)', answers.every((t) => t.sms && /SAMPLE DATA/.test(t.sms) && /data date/.test(t.sms)));
  add('the booking confirmation SMS says no real callback', Boolean(byId.evening.sms) && /asli callback abhi nahi hoga/.test(byId.evening.sms));
  add('no SMS for the not-found reply', byId.notfound.sms === null);
  add('a second call from the same number gets the returning-caller shortcut', /Pichhli baar/.test(returning.agent) && /Meerut|Delhi/.test(returning.agent));
  add('server stats: two calls, one booking, and every SMS counted as a dry run, none as sent', stats.totals.calls === 2 && stats.totals.bookings === 1 && stats.sms?.sent === 0 && stats.sms?.not_configured === 3);
  return checks;
}

function print(result, out) {
  const line = (s = '') => out(`${s}\n`);
  line('Bharat Voice Sahayak: judge quickstart');
  line('SIMULATED: the real webhook server on a loopback port, SAMPLE (made-up) data, in-memory store.');
  line('No phone, Twilio, speech recognition or text-to-speech is involved.');
  line();
  const all = [...result.turns, result.returning];
  for (const t of all) {
    if (t.id === 'returning') line('--- second call, same number ---');
    if (t.caller) line(`CALLER (${t.caller.via}): ${t.caller.text}`);
    line(`AGENT: ${t.agent}`);
    if (t.sms) line(`  [SMS dry run] ${t.sms}`);
    line();
  }
  const checks = checkPromises(result);
  for (const c of checks) line(`${c.ok ? 'PASS' : 'FAIL'}  ${c.label}${!c.ok && c.detail ? `  (${c.detail})` : ''}`);
  const failed = checks.filter((c) => !c.ok).length;
  line();
  line(failed ? `${failed} of ${checks.length} checks FAILED` : `All ${checks.length} checks passed.`);
  line('Next: `npm start`, then open http://localhost:3000/dashboard, or open docs/index.html for the browser demo.');
  return failed;
}

export async function main(argv = process.argv.slice(2), io = { out: (s) => process.stdout.write(s) }) {
  const result = await runScriptedCall();
  if (argv.includes('--json')) {
    io.out(`${JSON.stringify({ turns: result.turns, returning: result.returning }, null, 2)}\n`);
    return 0;
  }
  return print(result, io.out) ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => process.exit(code), (err) => { console.error(`judge quickstart failed: ${err.message}`); process.exit(1); });
}
