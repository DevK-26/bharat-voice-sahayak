import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { checkPromises, runScriptedCall } from '../scripts/judge-quickstart.js';
import { recordedCall } from '../scripts/sync-landing.js';
import { GREETING } from '../src/conversation.js';

// The landing page (docs/index.html) is what a reviewer sees first. These tests keep it honest (the simulated call is the
// real server output), accessible (contrast is computed from the page's own colour tokens), self-contained (no external
// assets) and free of personal details.

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = read('docs/index.html');
const style = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
const callBlock = /<script type="application\/json" id="call-data">([\s\S]*?)<\/script>/.exec(html);

test('the simulated call on the landing page is exactly what the real server says (run `npm run sync:landing` if this fails)', async () => {
  assert.ok(callBlock, 'call-data block exists');
  const embedded = JSON.parse(callBlock[1]);
  const real = await recordedCall();
  assert.deepEqual(embedded, real);
  assert.equal(embedded.turns[0].agent, GREETING, 'first agent line is the real greeting');
  assert.ok(embedded.turns.some((t) => /SAMPLE/.test(t.agent)), 'sample answers are announced');
  // Lines printed statically in the page (marked data-recorded) must be words the server really said, so the
  // "exactly what the caller hears" section cannot drift from the code either.
  const said = [...embedded.turns, embedded.returning].map((t) => t.agent.replace(/\s+/g, ' '));
  const marked = [...html.matchAll(/<p class="said-line" data-recorded[^>]*>([\s\S]*?)<\/p>/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
  assert.ok(marked.length >= 5, 'the page quotes the greeting, booking, returning-caller and not-found lines');
  for (const line of marked) assert.ok(said.some((a) => a.includes(line)), `page quotes a line the server never says: ${line}`);
});

test('the quickstart section matches the real command: the check count and the npm scripts it names exist', async () => {
  const checks = checkPromises(await runScriptedCall());
  assert.ok(checks.every((c) => c.ok), checks.filter((c) => !c.ok).map((c) => c.label).join('; '));
  assert.match(html, new RegExp(`<span id="checkCount">${checks.length}</span>`), `landing page should say ${checks.length} checks`);
  const scripts = JSON.parse(read('package.json')).scripts;
  for (const name of ['judge', 'test', 'start']) assert.ok(scripts[name], `npm ${name} exists`);
  assert.match(html, /npm run judge/);
  // the `npm test` output shown on the page states the real number of tests (counted the way docs.test.js counts them)
  const dir = new URL('./', import.meta.url);
  let real = 0;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.test.js'))) real += (readFileSync(new URL(f, dir), 'utf8').match(/^test\(/gm) ?? []).length;
  const shown = /ℹ tests (\d+)\nℹ pass (\d+)\nℹ fail 0/.exec(html);
  assert.ok(shown, 'page shows npm test output');
  assert.equal(Number(shown[1]), real, 'page shows the real test count');
  assert.equal(shown[1], shown[2]);
});

// ---------------------------------------------------------------- contrast (WCAG 2.2 AA, computed from the tokens)

const tokens = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const light = tokens(/:root\{([\s\S]*?)\n\}/.exec(style)[1]);
const dark = { ...light, ...tokens(/:root\[data-theme="dark"\]\{([\s\S]*?)\n\}/.exec(style)[1]) };

const TEXT_PAIRS = [
  ['ink', 'bg'], ['ink', 'bg2'], ['ink', 'card'], ['muted', 'bg'], ['muted', 'bg2'], ['muted', 'card'],
  ['brand', 'bg'], ['brand', 'bg2'], ['brand', 'card'], ['brand', 'brand-soft'], ['brand-ink', 'brand'],
  ['bubble-caller-ink', 'bubble-caller'], ['ink', 'bubble-agent'], ['muted', 'bubble-agent'],
  ['sample-ink', 'sample-bg'], ['signal', 'signal-soft'], ['signal', 'bg'], ['signal', 'bg2'],
  ['code-ink', 'code-bg'], ['code-muted', 'code-bg'], ['code-ok', 'code-bg'],
];
test('contrast (light and dark themes): every text pair meets 4.5:1 and the focus ring meets 3:1', () => {
  for (const [name, theme] of [['light', light], ['dark', dark]]) {
    for (const [fg, bg] of TEXT_PAIRS) {
      assert.ok(theme[fg] && theme[bg], `token ${fg}/${bg} exists`);
      const r = ratio(theme[fg], theme[bg]);
      assert.ok(r >= 4.5, `${name}: ${fg} ${theme[fg]} on ${bg} ${theme[bg]} is ${r.toFixed(2)}:1`);
    }
    for (const bg of ['bg', 'bg2', 'card']) {
      const r = ratio(theme.signal, theme[bg]);
      assert.ok(r >= 3, `${name}: focus ring on ${bg} is ${r.toFixed(2)}:1`);
    }
  }
});

// ---------------------------------------------------------------- structure, accessibility, performance

test('semantics: lang, viewport, one h1, landmarks, skip link, labelled sections, unique ids, valid in-page links', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  for (const tag of ['header', 'nav', 'main', 'footer']) assert.match(html, new RegExp(`<${tag}[\\s>]`), tag);
  assert.match(html, /<a class="skip" href="#main">/);
  for (const m of html.matchAll(/<section[^>]*aria-labelledby="([\w-]+)"/g)) assert.match(html, new RegExp(`id="${m[1]}"`), `heading ${m[1]}`);
  const ids = [...html.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  for (const m of html.matchAll(/href="#([\w-]+)"/g)) assert.ok(ids.includes(m[1]), `link target #${m[1]} exists`);
  // headings never skip a level (h1 -> h2 -> h3)
  const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i += 1) assert.ok(levels[i] - levels[i - 1] <= 1, `heading level jumps from h${levels[i - 1]} to h${levels[i]}`);
  assert.doesNotMatch(html, /tabindex="[1-9]/, 'no positive tabindex');
  assert.ok((html.match(/<details>/g) ?? []).length >= 6, 'FAQ uses native details/summary');
});

test('accessibility: visible focus, reduced motion, colour-scheme support, live regions, labelled controls, tap targets', () => {
  assert.match(style, /:focus-visible\{outline:3px solid/);
  assert.match(style, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(style, /prefers-reduced-motion:no-preference/, 'decorative animation is opt-in');
  assert.match(style, /@media \(prefers-color-scheme:dark\)/);
  assert.match(html, /<div class="chat" id="chat" role="log" aria-live="polite" aria-label="[^"]+"/);
  for (const m of html.matchAll(/<button[^>]*>/g)) assert.ok(/aria-label=|type="button"/.test(m[0]), m[0]);
  // decorative SVG icons are hidden from assistive tech; the diagram is named
  assert.match(html, /<div class="diagram" role="img" aria-labelledby="dg-t dg-d">/);
  assert.match(style, /\.btn\{[^}]*min-height:48px/);
  assert.match(style, /\.chip\{[^}]*min-height:40px/, 'WCAG 2.2 target size (min 24px) with room to spare');
  // JS animations honour the preference too
  assert.match(script, /prefers-reduced-motion: reduce/);
});

test('self-contained and fast: no external assets, no frameworks, inline CSS/JS, small payload, text-only DOM writes', () => {
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/);
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<(img|iframe|video|audio|object|embed)\b/);
  assert.doesNotMatch(style, /@import|url\(\s*['"]?https?:/);
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)|cdn\.|unpkg|jsdelivr|cdnjs/);
  // the only absolute URLs are: schema.org context, the license page, the source repository, the deployed server (linked from the status line), and this page's own address
  // (canonical link and og:url: the page is published on GitHub Pages)
  const urls = new Set([...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/https?:\/\/[^\s"'<)]+/g)].map((m) => m[0]));
  for (const u of urls) assert.match(u, /^https?:\/\/(schema\.org|opensource\.org\/license\/mit|github\.com\/DevK-26\/bharat-voice-sahayak|bharat-voice-sahayak\.onrender\.com|devk-26\.github\.io\/bharat-voice-sahayak\/|www\.w3\.org\/2000\/svg)/, u);
  assert.ok(statSync(new URL('../docs/index.html', import.meta.url)).size < 120 * 1024, 'page stays under 120 KB');
  // all text the page's script puts on screen goes through textContent: nothing is parsed as HTML
  assert.doesNotMatch(script, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  assert.match(style, /font:var\(--t-base\)\/1\.65 system-ui/, 'system font stack, no web fonts');
});

test('honest status on the page: no live number or live data claimed, SAMPLE labelled, no invented users or ratings', () => {
  const text = html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<script[\s\S]*?<\/script>/g, '');
  assert.match(text, /SAMPLE/);
  assert.match(text, /public phone line is (the )?next|Public phone line/i);
  assert.doesNotMatch(text, /call (us|now) (at|on)|\+91\s?\d{5}|1800[- ]?\d/i, 'no phone number');
  assert.doesNotMatch(text, /\b\d[\d,]*\+? (active )?(users|callers|farmers) (so far|have|called|served)/i);
  assert.doesNotMatch(text, /\b\d+(\.\d+)?% (uptime|accuracy|faster)/i);
  assert.doesNotMatch(text, /testimonial\b(?!s)|★|stars? rating/i);
  assert.match(text, /not testimonials/);
});

test('privacy of the project presentation: no personal details, institution names or apologetic "student" framing in public files', () => {
  const FORBIDDEN = /scriet|khushi|iit madras|\bb\.?tech\b|\bstudents?\b|end-term|\bexams?\b|college|solo project|solo-maintained|my own|local prototype|hackathon prototype|unreleased prototype|\bprototype\b/i;
  const files = ['README.md', 'DEVPOST.md', 'DEMO-SCRIPT.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', 'LICENSE', 'package.json', 'docs/index.html', 'docs/ARCHITECTURE.md', 'docs/OPERATIONS.md', 'docs/WORKERS.md', 'docs/DESIGN-RESEARCH.md', 'docs/CONVERSATION-RELAY.md', 'docs/SUBMISSION-CHECKLIST.md', 'docs/FIRST-CALL-CHECKLIST.md', 'docs/HINDI-REVIEW.md', 'docs/robots.txt', 'docs/sitemap.xml', '.env.example', 'render.yaml'];
  for (const f of files) {
    const hit = FORBIDDEN.exec(read(f));
    assert.equal(hit, null, `${f} contains "${hit?.[0]}"`);
  }
  assert.doesNotMatch(html, /"author"/, 'no author in structured data');
});

// ---------------------------------------------------------------- "Try it in your browser" (the text simulation)

const trySection = /<section id="try"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
const tryText = trySection.replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '.').replace(/&rsquo;/g, "'").replace(/\s+/g, ' ');

test('browser demo section: present, labelled, linked from the nav, and its copy says exactly what it is', () => {
  assert.ok(trySection, 'section#try exists');
  assert.match(trySection, /aria-labelledby="h-try"/);
  assert.match(trySection, /<h2 id="h-try">Try it in your browser/);
  assert.match(html, /<nav class="links"[\s\S]*?<a href="#try">Try it<\/a>/);
  assert.match(tryText, /text simulation/i);
  assert.match(tryText, /same conversation engine that answers phone calls/i);
  assert.match(tryText, /not a call/i);
  assert.match(tryText, /no phone number is connected yet/i);
  assert.match(tryText, /SAMPLE data/);
  assert.match(tryText, /up to a minute/i, 'warns that the free server may take a minute to wake');
  assert.match(tryText, /Nothing is sent until you press Start/i);
  assert.match(tryText, /nobody will phone back/i, 'the callback line stays honest');
  assert.match(tryText, /not stored or written to logs/i);
  // never presented as a real call or a live line
  assert.doesNotMatch(tryText, /\b(call us|dial|ring us|live line|real call (works|answered)|talk to (a|the) (farmer|person))\b/i);
  assert.doesNotMatch(tryText, /\b\d[\d,]*\+? (users|callers|farmers)\b/i);
  // the section order on the page: recorded call, then the browser demo, then who it is for
  assert.ok(html.indexOf('id="demo"') < html.indexOf('id="try"') && html.indexOf('id="try"') < html.indexOf('id="who"'));
  // the numbered section labels stay in sequence
  const labels = [...html.matchAll(/<div class="idx">(\d\d) &middot;/g)].map((m) => Number(m[1]));
  assert.deepEqual(labels, labels.map((_, i) => i + 1));
});

test('browser demo widget: labelled input, keyboard-submittable form, live log, 360px-safe layout, reduced motion respected', () => {
  assert.match(trySection, /<label for="tryInput">/);
  assert.match(trySection, /<input[^>]*id="tryInput"[^>]*type="text"[^>]*maxlength="300"/);
  assert.match(trySection, /<form[^>]*id="tryForm"/);
  assert.match(trySection, /<button type="submit"[^>]*id="trySend"[^>]*aria-label="Send[^"]*"/);
  assert.match(trySection, /<div class="chat try-chat" id="tryLog" role="log" aria-live="polite" aria-label="[^"]+" tabindex="0">/);
  assert.match(trySection, /id="tryState" role="status"/);
  // 16px input text so phones do not zoom on focus; the input can shrink inside a 360px row; the grid collapses
  assert.match(style, /\.try-input\{[^}]*min-width:0[^}]*font-size:1rem/);
  assert.match(style, /\.try-input\{[^}]*min-height:48px/);
  assert.match(/@media \(max-width:980px\)\{([\s\S]*?)\n\}/.exec(style)[1], /\.try,/);
  // the waiting pulse is opt-in motion; nothing in the script animates
  assert.match(style, /@media \(prefers-reduced-motion:no-preference\)\{\.status-dot\.wait\{animation:/);
  assert.doesNotMatch(style.replace(/@media \(prefers-reduced-motion:no-preference\)\{[^\n]*\}\}/g, ''), /\.status-dot\.wait\{[^}]*animation/, 'no animation outside the no-preference query');
  assert.doesNotMatch(script, /requestAnimationFrame|\.animate\(/);
});

test('browser demo script: posts to the deployed demo route, waits patiently, never fires on page load, falls back to the sample call', () => {
  assert.match(script, /var DEMO_URL = 'https:\/\/bharat-voice-sahayak\.onrender\.com\/api\/demo\/turn';/);
  assert.match(script, /method: 'POST'/);
  assert.match(script, /credentials: 'omit'/, 'no cookies are sent to the other origin');
  assert.match(script, /JSON\.stringify\(\{ sessionId: trySession, text: text \}\)/);
  // patient: a "waking" state, and a timeout longer than a cold start
  assert.match(script, /waking the server/);
  assert.match(script, /new AbortController\(\)/);
  const timeout = /TIMEOUT_MS = (\d+)/.exec(script);
  assert.ok(timeout && Number(timeout[1]) >= 60000 && Number(timeout[1]) <= 120000, 'timeout covers a ~1 minute cold start');
  assert.match(script, /did not answer within about a minute and a quarter/);
  // every failure path points at the recorded call already on the page
  assert.match(script, /function tryFallback[\s\S]*?setAttribute\('href', '#demo'\)/);
  for (const reason of ['timeout', 'rate', 'network', 'server']) assert.match(script, new RegExp(`'${reason}'`), reason);
  // the only call to tryTurn that is not inside a click or submit handler would fire on load: there is none
  const calls = [...script.matchAll(/tryTurn\(/g)].length;
  assert.equal(calls, 4, 'definition + chip click + start click + submit, nothing at top level');
  assert.match(script, /tryStart\.addEventListener\('click'/);
  assert.doesNotMatch(script, /^ {2}tryTurn\(/m, 'no statement at the top level of the page script calls it');
});

// ---------------------------------------------------------------- banned framing and vocabulary (public tree)

test('no hype vocabulary and no gradient/glass styling anywhere in the public files', () => {
  const HYPE = /revolutioni[sz]e|revolutionary|seamless|effortless|game[- ]chang|cutting[- ]edge|supercharge/i;
  const files = ['README.md', 'DEVPOST.md', 'DEMO-SCRIPT.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', 'docs/index.html', 'docs/ARCHITECTURE.md', 'docs/OPERATIONS.md', 'docs/WORKERS.md', 'docs/CONVERSATION-RELAY.md', 'docs/SUBMISSION-CHECKLIST.md', 'docs/FIRST-CALL-CHECKLIST.md', 'docs/HINDI-REVIEW.md', 'src/server.js', 'src/demo.js'];
  for (const f of files) {
    const hit = HYPE.exec(read(f));
    assert.equal(hit, null, `${f} contains "${hit?.[0]}"`);
  }
  assert.doesNotMatch(style, /gradient\(|backdrop-filter|box-shadow/, 'flat paper styling: no gradients, blur or shadows');
});
