import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { GREETING } from '../src/conversation.js';

// Documentation honesty checks: the docs must not drift from the code or overclaim.

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const readme = read('README.md');
// RESUME-KIT.md and LAUNCH-CHECKLIST.md are maintainer-private notes kept in the git-ignored private/ folder (they hold
// personal career details that do not belong in the public project). Their checks run when the files are present locally.
const privateDoc = (f) => (existsSync(new URL(`../private/${f}`, import.meta.url)) ? readFileSync(new URL(`../private/${f}`, import.meta.url), 'utf8') : null);
const hasPrivate = (f) => ({ skip: privateDoc(f) === null ? `private/${f} not present` : false });
const mermaid = /```mermaid\n([\s\S]*?)```/.exec(readme)[1];
const nodeLines = mermaid.split('\n').filter((l) => /\["|\[\("|\{\{"|\(\[?"/.test(l) && /<br\/>|IMPLEMENTED|PLANNED/.test(l));

test('architecture diagram: every service layer is labelled, and planned services are never marked implemented', () => {
  assert.match(mermaid, /IMPLEMENTED/);
  assert.match(mermaid, /PLANNED/);
  const planned = ['Postgres', 'Redis', 'Object storage', 'Background workers']; // the landing page left this list when it went live on GitHub Pages; the Render service left it when it was deployed (30 Dec 2026)
  for (const name of planned) {
    const line = mermaid.split('\n').find((l) => l.includes(name));
    assert.ok(line, `diagram has a node for ${name}`);
    assert.match(line, /PLANNED/, `${name} must be PLANNED`);
    assert.doesNotMatch(line, /IMPLEMENTED/, `${name} must not claim IMPLEMENTED`);
  }
  for (const name of ['Edge:', 'Conversation state machine', 'JSON file store', 'Store interface', 'SMS summary', 'Structured JSON logs', 'dashboard', 'Landing page', 'Render web service']) {
    const line = mermaid.split('\n').find((l) => l.includes(name));
    assert.ok(line, `diagram has a node for ${name}`);
    assert.match(line, /IMPLEMENTED/, `${name} should be labelled IMPLEMENTED`);
  }
  assert.ok(nodeLines.length >= 10);
});

test('README never claims a planned service is integrated or live', () => {
  for (const svc of ['Neon', 'Upstash', 'Cloudinary', 'R2', 'Redis', 'Postgres']) {
    for (const line of readme.split('\n').filter((l) => l.includes(svc))) {
      assert.doesNotMatch(line, /\b(integrated with|we use|uses) (Neon|Upstash|Cloudinary|R2|Redis|Postgres)\b/i, line);
    }
  }
  assert.match(readme, /\*\*Nothing below the first row has been run against a real service\.\*\*/);
  assert.match(readme, /fake client/);
});

test('every document keeps the honest status: deployed in SAMPLE mode with no number connected, not yet exercised on a live call, SAMPLE labelled', () => {
  assert.match(readme, /Deployed on Render's free tier in SAMPLE mode \(30 Dec 2026\)\. No phone number connected\. Not yet exercised on a live phone call/);
  assert.match(readme, /SAMPLE data warning/);
  assert.match(read('SECURITY.md'), /local tests only/);
});

test('RESUME-KIT has 20 numbered questions, the three required storage answers, both scripts and a Targets section', hasPrivate('RESUME-KIT.md'), () => {
  const kit = privateDoc('RESUME-KIT.md');
  const qs = [...kit.matchAll(/^\*\*Q(\d+)\./gm)].map((m) => Number(m[1]));
  assert.deepEqual(qs, Array.from({ length: 20 }, (_, i) => i + 1));
  assert.match(kit, /\*\*Q13\. Why a JSON store now, and when would you move to Postgres\?\*\*/);
  assert.match(kit, /\*\*Q14\. Where would Redis help here\?\*\*/);
  assert.match(kit, /\*\*Q15\. How would call recordings be stored\?\*\*/);
  assert.match(kit, /### 2-minute version/);
  assert.match(kit, /### 10-minute version/);
  assert.match(kit, /## 3c\. Targets \(TARGETS, not claims\)/);
  assert.match(kit, /Hostile: /);
  assert.ok(!/\| \*\*Met\*\* \|/.test(kit), 'no target is marked met');
});

test('LAUNCH-CHECKLIST: every stage, the channel list, who-does-what and a Targets section that claims nothing', hasPrivate('LAUNCH-CHECKLIST.md'), () => {
  const doc = privateDoc('LAUNCH-CHECKLIST.md');
  for (const stage of ['Stage 1: repository', 'Stage 2: Render', 'Stage 3: Twilio number', 'Stage 6: demo video', 'Stage 7: analytics', 'Stage 8: feedback link', 'Stage 9: uptime check']) {
    assert.ok(doc.includes(stage), stage);
  }
  assert.match(doc, /## Targets \(TARGETS, not claims\)/);
  assert.match(doc, /## First users: channels and plan/);
  assert.match(doc, /## Who does what/);
  const targets = doc.slice(doc.indexOf('## Targets (TARGETS'), doc.indexOf('**Quality bar'));
  const statusCells = targets.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Target') && !l.startsWith('|---')).map((l) => l.split('|').filter(Boolean).at(-1).trim());
  assert.ok(statusCells.length >= 6);
  for (const cell of statusCells) assert.match(cell, /^\*\*(Not met|In progress)/, cell);
});

test('docs invent no figures: no unfilled placeholders, no "N users" / uptime / accuracy claims', () => {
  for (const f of ['README.md', 'SECURITY.md', 'CHANGELOG.md', 'DEVPOST.md', 'docs/OPERATIONS.md', 'docs/ARCHITECTURE.md', 'docs/WORKERS.md']) {
    const text = read(f);
    assert.doesNotMatch(text, /@@\w+@@/, `${f} has an unfilled placeholder`);
    assert.doesNotMatch(text, /\b\d[\d,]*\+? (active )?(users|callers) (so far|have|called)/i, f);
    assert.doesNotMatch(text, /\b\d+(\.\d+)?% (uptime|accuracy)/i, f);
  }
});

test('the landing page greeting is the real greeting (the simulated call must not drift from the code)', () => {
  const html = read('docs/index.html');
  assert.ok(html.includes(GREETING), 'docs/index.html greeting differs from conversation.js GREETING');
});

test('the test count stated in the public files (README badge, README tests section, CHANGELOG) matches the suite', () => {
  const files = readdirSync(new URL('../test/', import.meta.url)).filter((f) => f.endsWith('.test.js'));
  let count = 0;
  for (const f of files) count += (readFileSync(new URL(`../test/${f}`, import.meta.url), 'utf8').match(/^test\(/gm) ?? []).length;
  assert.match(readme, new RegExp(`tests-${count}%20passing`), `README badge should say ${count}`);
  assert.match(readme, new RegExp(`\\b${count} tests across ${files.length} files`), `README should say ${count} tests across ${files.length} files`);
  assert.match(read('CHANGELOG.md'), new RegExp(`254 -> ${count}`), 'CHANGELOG newest entry should say 254 -> ' + count);
});

// ----------------------------------------------------------------------------- Phase 5: SEO, ops docs, roles

test('landing page SEO: description, Open Graph, Twitter card, and a canonical URL and og:url that are the real GitHub Pages address', () => {
  const html = read('docs/index.html');
  const head = html.slice(0, html.indexOf('</head>'));
  const PAGE = 'https://devk-26.github.io/bharat-voice-sahayak/';
  assert.match(head, /<meta name="description" content="[^"]{80,}"/);
  for (const p of ['og:type', 'og:site_name', 'og:title', 'og:description']) assert.match(head, new RegExp(`<meta property="${p}" content="[^"]+"`), p);
  assert.match(head, /<meta name="twitter:card" content="summary">/);
  assert.match(head, /<meta name="twitter:title" content="[^"]+"/);
  // the page is published, so canonical and og:url are live tags with the real address (no placeholder left anywhere)
  const live = head.replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(live.includes(`<link rel="canonical" href="${PAGE}">`), 'canonical link');
  assert.ok(live.includes(`<meta property="og:url" content="${PAGE}">`), 'og:url');
  assert.doesNotMatch(html, /TODO-DOMAIN/, 'no domain placeholder left');
  // still no og:image / twitter:image: there is no real image, and none is invented
  assert.doesNotMatch(live, /og:image|twitter:image/, 'no image tags until a real image exists');
  // the preview text must not overclaim either
  for (const m of head.matchAll(/(?:name="description"|og:description"|twitter:description") content="([^"]+)"/g)) assert.match(m[1], /SAMPLE/, m[1]);
});

test('JSON-LD is valid, honest about status, and carries no rating, review, user count, price or download claim', () => {
  const html = read('docs/index.html');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const ld = JSON.parse(blocks[0][1]);
  assert.equal(ld['@context'], 'https://schema.org');
  assert.equal(ld['@type'], 'SoftwareApplication');
  assert.match(ld.creativeWorkStatus, /Pre-release/);
  assert.match(ld.creativeWorkStatus, /not yet live/i);
  assert.match(ld.description, /not yet live/i);
  assert.match(ld.description, /SAMPLE/);
  assert.equal(ld.softwareVersion, JSON.parse(read('package.json')).version, 'version matches package.json');
  const forbidden = ['aggregateRating', 'review', 'offers', 'price', 'ratingValue', 'ratingCount', 'reviewCount', 'interactionStatistic', 'userInteractionCount', 'downloadUrl', 'installUrl', 'url', 'author', 'creator', 'publisher'];
  const keys = [];
  const walk = (v) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); } };
  walk(ld);
  for (const k of forbidden) assert.ok(!keys.includes(k), `JSON-LD must not contain "${k}"`);
});

test('robots.txt and sitemap.xml carry the real GitHub Pages address (Sitemap line stays commented: robots.txt is ignored under a project path)', () => {
  const robots = read('docs/robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.doesNotMatch(robots, /TODO/, 'no placeholder left in robots.txt');
  assert.match(robots, /live on GitHub Pages under a project path/);
  assert.doesNotMatch(robots, /^Sitemap:/m, 'the Sitemap line stays commented out: crawlers ignore robots.txt below the host root');
  assert.match(robots, /^# Sitemap: https:\/\/devk-26\.github\.io\/bharat-voice-sahayak\/sitemap\.xml$/m);
  assert.match(robots, /not a security control|Nothing here is a security control/);
  const map = read('docs/sitemap.xml');
  assert.match(map, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(map, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.equal([...map.matchAll(/<loc>([^<]+)<\/loc>/g)].length, 1, 'a one-page site has one URL');
  assert.match(map, /<loc>https:\/\/devk-26\.github\.io\/bharat-voice-sahayak\/<\/loc>/);
  assert.doesNotMatch(map, /TODO/);
  assert.doesNotMatch(map, /<lastmod>|<priority>|<changefreq>/, 'no invented metadata');
});

test('docs/ARCHITECTURE.md: its diagram is identical to the README diagram, and every planned layer is labelled PLANNED', () => {
  const arch = read('docs/ARCHITECTURE.md');
  const archDiagram = /```mermaid\n([\s\S]*?)```/.exec(arch)[1];
  assert.equal(archDiagram, mermaid, 'ARCHITECTURE.md diagram drifted from README.md: copy it over');
  const rows = arch.split('\n').filter((l) => l.startsWith('| ') && /\*\*(IMPLEMENTED|PLANNED)/.test(l));
  assert.ok(rows.length >= 14, 'the implemented-vs-planned table is there');
  for (const layer of ['Database (relational)', 'Cache', 'Object storage', 'Background workers']) {
    const row = rows.find((l) => l.startsWith(`| ${layer} `));
    assert.ok(row, `row for ${layer}`);
    assert.match(row, /\*\*PLANNED/, `${layer} must be PLANNED`);
    assert.doesNotMatch(row, /\*\*IMPLEMENTED/, `${layer} must not claim IMPLEMENTED`);
  }
  const cdn = rows.find((l) => l.startsWith('| CDN / landing page '));
  assert.ok(cdn && /\*\*IMPLEMENTED/.test(cdn) && cdn.includes('https://devk-26.github.io/bharat-voice-sahayak/'), 'the landing page row is IMPLEMENTED and names the live URL');
  const hosting = rows.find((l) => l.startsWith('| Hosting '));
  assert.ok(hosting && /\*\*IMPLEMENTED/.test(hosting) && hosting.includes('https://bharat-voice-sahayak.onrender.com') && /SAMPLE mode/.test(hosting) && /no phone number is connected/i.test(hosting), 'the hosting row is IMPLEMENTED, names the deployed URL and says SAMPLE mode with no number');
  for (const layer of ['Web server', 'Database |', 'Edge protections', 'Roles']) assert.ok(rows.find((l) => l.startsWith(`| ${layer}`) || l.startsWith(`| ${layer.replace(' |', '')} |`)), layer);
  assert.match(arch, /Deployed on Render's free tier in SAMPLE mode \(30 Dec 2026\)\. No phone number connected\. Not yet exercised on a live phone call/);
});

test('docs/WORKERS.md is design only: says nothing is built, every worker is PLANNED, and the SMS retry decision is explained', () => {
  const doc = read('docs/WORKERS.md');
  assert.match(doc, /\*\*Status: nothing in this file is built\.\*\*/);
  const table = doc.split('\n').filter((l) => /^\| \d \|/.test(l));
  assert.equal(table.length, 5);
  for (const row of table) {
    assert.match(row, /\*\*PLANNED/, row);
    assert.doesNotMatch(row, /IMPLEMENTED/, row);
  }
  assert.match(doc, /why it is \*not\* implemented/);
  assert.match(doc, /text the caller twice/);
  // the code really has no queue or retry, so the doc is not hiding something
  const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/sms.js', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /\bretryQueue\b|\bsetInterval\b|\bcron\b/i);
});

test('docs/OPERATIONS.md: all required runbook sections exist and every log event / env var it names exists in the code', () => {
  const ops = read('docs/OPERATIONS.md');
  for (const h of ['## 1. Deploy', '## 2. Environment', '## 3. Logs', '## 4. Backup and restore', '## 5. Uptime check', '## 6. Incident steps', '## 8. Demo data']) assert.ok(ops.includes(h), h);
  assert.match(ops, /was deployed on Render's free tier on 30 Dec 2026 in\nSAMPLE mode/);
  assert.match(ops, /has no phone number connected and has not taken a\nlive phone call/);
  const source = ['server.js', 'storage/index.js', 'logger.js'].map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');
  const logSection = ops.slice(ops.indexOf('## 3. Logs'), ops.indexOf('## 4. Backup'));
  const events = [...logSection.matchAll(/^\| ((?:`[a-z_]+`(?:, )?)+) \|/gm)].flatMap((m) => [...m[1].matchAll(/`([a-z_]+)`/g)].map((x) => x[1])).filter((e) => e !== 'event');
  assert.ok(events.length >= 12, 'the event table is there');
  for (const e of events) assert.ok(source.includes(`'${e}'`), `log event ${e} is documented but not in the code`);
  const config = readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
  const envSection = ops.slice(ops.indexOf('## 2. Environment'), ops.indexOf('## 3. Logs'));
  for (const v of new Set(envSection.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? [])) assert.ok(config.includes(v), `env var ${v} is documented but not read by config.js`);
});

test('SECURITY.md matches the code: each protection it names exists, and the forged-From SMS gap is stated', () => {
  const sec = read('SECURITY.md');
  const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  const config = readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
  for (const v of new Set(sec.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? [])) assert.ok(config.includes(v), `${v} named in SECURITY.md is not read by config.js`);
  for (const route of ['/api/stats', '/api/bookings.csv']) assert.ok(sec.includes(route) && server.includes(route), route);
  assert.ok(/dashboard/i.test(sec) && server.includes("'GET /dashboard'"));
  for (const evt of ['rate_limited', 'auth_failed', 'signature_rejected']) assert.ok(sec.includes(evt) && server.includes(`'${evt}'`), evt);
  assert.match(sec, /64 KB/);
  assert.match(sec, /0600/);
  assert.match(sec, /Signature validation needs an explicit `PUBLIC_BASE_URL`/);
  assert.match(sec, /no per-user accounts/);
  assert.match(sec, /seed-demo\.js/);
  assert.match(sec, /client IP/);
  assert.ok(readme.includes('Set `PUBLIC_BASE_URL` whenever you set the Twilio token'), 'README carries the same warning');
});

test('README links the new docs and the seed/e2e work; the roles section is honest about being minimal', () => {
  for (const link of ['docs/ARCHITECTURE.md', 'docs/OPERATIONS.md', 'docs/WORKERS.md', 'docs/DESIGN-RESEARCH.md', 'SECURITY.md']) {
    assert.ok(readme.includes(`](${link}`), `README links ${link}`);
    assert.ok(readFileSync(new URL(`../${link}`, import.meta.url)).length > 500, `${link} exists`);
  }
  assert.match(readme, /npm run seed/);
  assert.equal(JSON.parse(read('package.json')).scripts.seed, 'node scripts/seed-demo.js');
  assert.deepEqual(Object.keys(JSON.parse(read('package.json')).dependencies ?? {}), [], 'still zero npm dependencies');
  assert.deepEqual(Object.keys(JSON.parse(read('package.json')).devDependencies ?? {}), []);
  assert.match(readme, /No sign-up, per-user accounts, role editing, write access or audit trail/);
});

// ----------------------------------------------------------------------------- Professional rework: positioning docs

test('docs/DESIGN-RESEARCH.md cites its sources, lists applied patterns and states what the research did not establish', () => {
  const doc = read('docs/DESIGN-RESEARCH.md');
  for (const heading of ['## What was consulted', '## Patterns applied', '## Hackathon-judge audit']) assert.ok(doc.includes(heading), heading);
  assert.match(doc, /\*\*Not established by this research\*\*/);
  assert.match(doc, /not measured/i, 'performance numbers are targets, not measurements');
  for (const src of ['WCAG 2.2', 'web.dev', 'Vapi', 'ElevenLabs']) assert.ok(doc.includes(src), src);
  assert.match(doc, /no assets|No assets/);
});

test('DEVPOST.md follows the README positioning: users, differentiators, judge quickstart; no unverifiable numbers or placeholders', () => {
  const dev = read('DEVPOST.md');
  for (const h of ['## The problem', '## What it does', '### Demo-data transparency', '## Try it in a minute', '## What\'s next']) assert.ok(dev.includes(h), h);
  for (const phrase of ['farmer', 'shopkeeper', 'npm run judge', 'date and source', 'never invents']) assert.ok(dev.toLowerCase().includes(phrase.toLowerCase()), phrase);
  assert.doesNotMatch(dev, /\[TODO/);
  assert.doesNotMatch(dev, /\b\d{2,}\s+automated tests\b/, 'no stale pinned test count');
  assert.ok(readme.includes('## Judge quickstart') && readme.includes('## Who it serves') && readme.includes('## What makes it different'));
});

test('the browser demo is documented as what it is: a text simulation of the same engine, SAMPLE data, no number, no real call', () => {
  const readme = read('README.md');
  const arch = read('docs/ARCHITECTURE.md');
  const devpost = read('DEVPOST.md');
  const changelog = read('CHANGELOG.md');
  for (const [name, text] of [['README.md', readme], ['docs/ARCHITECTURE.md', arch], ['DEVPOST.md', devpost], ['CHANGELOG.md', changelog]]) {
    assert.match(text, /\/api\/demo\/turn/, `${name} names the demo route`);
  }
  for (const [name, text] of [['README.md', readme], ['DEVPOST.md', devpost]]) {
    assert.match(text, /text simulation/i, `${name} calls it a text simulation`);
    assert.match(text, /same (conversation )?engine/i, `${name} says it is the same engine`);
    assert.match(text, /not a (phone )?call|no real call/i, `${name} says it is not a call`);
  }
  // an API-reference row, a rate-limit/role mention, and an architecture-table row
  assert.match(readme, /\| `POST \/api\/demo\/turn` \|/);
  assert.match(arch, /\| Browser text demo \| `POST \/api\/demo\/turn`/);
  assert.match(arch, /`POST \/api\/demo\/turn`[^\n]*public/i, 'ARCHITECTURE lists the demo route as public');
  // the newest changelog entry is the dated one for this feature
  assert.match(changelog, /## \[Unreleased\] - 2026-12-31: browser text demo/);
  assert.ok(changelog.indexOf('2026-12-31: browser text demo') < changelog.indexOf('2026-12-30: deployed on Render'), 'newest entry first');
  // the demo route never claims to place calls or send texts
  const demoRow = readme.split('\n').find((l) => l.startsWith('| `POST /api/demo/turn`'));
  assert.match(demoRow, /no store writes|writes nothing/i);
  assert.match(demoRow, /no SMS/i);
});
