#!/usr/bin/env node
// Rewrite the recorded call inside docs/index.html from the real server.
//
//   npm run sync:landing           update the block in place
//   npm run sync:landing -- --check  exit 1 if the block is out of date (does not write)
//
// The landing page's simulated call plays the replies the server actually produced for a scripted call
// (scripts/judge-quickstart.js). Copy never gets typed into the page by hand, so it cannot drift from the code:
// test/landing.test.js runs the same comparison on every `npm test`.

import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { runScriptedCall } from './judge-quickstart.js';

export const LANDING_FILE = fileURLToPath(new URL('../docs/index.html', import.meta.url));
const BLOCK = /(<script type="application\/json" id="call-data">)([\s\S]*?)(<\/script>)/;

/** The JSON the page embeds: the turns of the scripted call plus the returning-caller greeting. */
export async function recordedCall() {
  const { turns, returning } = await runScriptedCall();
  return { turns, returning };
}

export const serialize = (data) => JSON.stringify(data, null, 1).replace(/</g, '\\u003c');

export async function main(argv = process.argv.slice(2), file = LANDING_FILE, out = (s) => process.stdout.write(s)) {
  const html = fs.readFileSync(file, 'utf8');
  if (!BLOCK.test(html)) throw new Error('docs/index.html has no <script id="call-data"> block');
  const body = serialize(await recordedCall());
  const next = html.replace(BLOCK, (_, open, _old, close) => `${open}${body}${close}`);
  if (argv.includes('--check')) {
    if (next === html) { out('landing page call data is up to date\n'); return 0; }
    out('landing page call data is OUT OF DATE: run `npm run sync:landing`\n');
    return 1;
  }
  if (next !== html) fs.writeFileSync(file, next);
  out(next === html ? 'landing page call data already up to date\n' : 'landing page call data updated\n');
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => process.exit(code), (err) => { console.error(`sync-landing failed: ${err.message}`); process.exit(1); });
}
