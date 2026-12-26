import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { checkPromises, main, runScriptedCall, spokenText, JUDGE_PHONE, SCRIPT } from '../scripts/judge-quickstart.js';
import { isDemoPhone } from '../scripts/seed-demo.js';

// scripts/judge-quickstart.js (`npm run judge`): a reviewer's one-command check of the product promises.

test('judge quickstart: a scripted call against the real server passes every promise check', async () => {
  const result = await runScriptedCall();
  const checks = checkPromises(result);
  assert.ok(checks.length >= 10);
  assert.deepEqual(checks.filter((c) => !c.ok).map((c) => c.label), []);
  assert.equal(result.turns.length, SCRIPT.length + 1, 'greeting plus every scripted turn');
  assert.ok(result.callEnded);
  assert.ok(isDemoPhone(JUDGE_PHONE), 'it only ever uses the reserved fake number range');
});

test('judge quickstart: the checks really bite (a reply that speaks a number for an unknown crop, or drops SAMPLE, fails)', async () => {
  const good = await runScriptedCall();
  const bad = structuredClone(good);
  bad.turns.find((t) => t.id === 'notfound').agent += ' Aam bhaav 2450 rupaye.';
  bad.turns.find((t) => t.id === 'mandi').agent = bad.turns.find((t) => t.id === 'mandi').agent.replaceAll('SAMPLE', 'real');
  const failed = checkPromises(bad).filter((c) => !c.ok).map((c) => c.label);
  assert.ok(failed.some((l) => /not found/.test(l)), 'number in a not-found reply is caught');
  assert.ok(failed.some((l) => /announces SAMPLE/.test(l)), 'a missing SAMPLE label is caught');
});

test('judge quickstart CLI: prints the call and exits 0; --json is machine-readable; nothing is written to disk', async () => {
  const out = [];
  assert.equal(await main([], { out: (s) => out.push(s) }), 0);
  const text = out.join('');
  assert.match(text, /SIMULATED/);
  assert.match(text, /No phone, Twilio, speech recognition or text-to-speech is involved/);
  assert.match(text, /CALLER \(speech\): Meerut mein gehun ka bhaav/);
  assert.match(text, /All \d+ checks passed\./);
  assert.doesNotMatch(text, /FAIL/);
  const json = [];
  assert.equal(await main(['--json'], { out: (s) => json.push(s) }), 0);
  const data = JSON.parse(json.join(''));
  assert.equal(data.turns[0].id, 'greet');
  assert.match(data.returning.agent, /Pichhli baar/);
  // as a real process via the npm script entry point
  const proc = spawnSync(process.execPath, ['scripts/judge-quickstart.js'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 20000 });
  assert.equal(proc.status, 0, proc.stderr);
  assert.match(proc.stdout, /All \d+ checks passed\./);
});

test('spokenText reads the first <Say> and decodes entities', () => {
  assert.equal(spokenText('<Response><Say language="hi-IN">Tom &amp; Jerry &lt;3</Say><Say>x</Say></Response>'), 'Tom & Jerry <3');
  assert.equal(spokenText('<Response><Hangup/></Response>'), '');
});
