# Changelog

All notable changes to this project are recorded here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The project is pre-release and has no tagged releases yet;
version numbers match `package.json`.

Everything below describes behaviour verified only by automated tests and `curl` on a development machine, except the
deployment recorded in the first entry. No real phone call or SMS has happened yet. All prices/AQI in demos are made-up SAMPLE data.

## [Unreleased] - 2026-12-31: browser text demo

A visitor can now type to the real conversation engine from the landing page. It is a **text simulation** of the engine that
answers phone calls, on SAMPLE data. It is **not a call**: no phone number is connected, no real call or SMS has happened and
nobody has used it yet. The route exists in this checkout only: the Render instance deployed on 2026-12-30 runs the earlier
version, so the widget on the published page falls back to its message pointing at the recorded sample call until the server is
redeployed. Tests: 294 -> 325 (new file `test/demo.test.js`; 254 -> 325 since the 0.4.0 count above).

### Added
- `POST /api/demo/turn` (`src/server.js`, sessions in `src/demo.js`). Request `{ sessionId, text, lang? }`, response
  `{ sessionId, replyText, action, lang, sample, dataMode }`. `replyText` and `action` come from the same `handleTurn()` as `/voice`;
  nothing is duplicated or canned. Route kind `api`: it uses the existing API rate limiter, is public (not dashboard-protected) and
  answers CORS (`*`, no credentials, preflight included) so the GitHub Pages page can call it. No new environment variable.
- Sessions are in memory only: 10 minute idle TTL, at most 500 live (least recently used dropped first), random ids. An unknown,
  expired or ended session starts a fresh call with the greeting. A single typed digit is treated as a keypress.
- Demo turns write nothing (no bookings, call log, stats or caller memory) and send no SMS; a booking ends with the existing
  no-real-callback notice. Input is validated: non-JSON, wrong types, text over 300 characters or a body over 4 KB give a clean
  `400 {"error": "<code>"}`. What was typed is never logged.
- Landing page: a "Try it in your browser" section (`docs/index.html`): a small chat widget in vanilla JS, keyboard accessible, laid
  out down to 360 px, reduced-motion aware. Nothing is sent until the visitor presses Start. A patient "waking the server" state, a
  75 second timeout, and a fallback message pointing at the recorded sample call on the page. Later sections renumbered 03 to 09.
- Docs: README, DEVPOST, `docs/ARCHITECTURE.md` (route row, public role, identical diagram node) and the landing Status and FAQ text.

### Fixed
- `escapeXml` (`src/twiml.js`) now drops characters XML 1.0 cannot carry (C0 controls except tab, newline and carriage return;
  U+FFFE and U+FFFF; unpaired surrogates), so a stray control character in a reply can no longer make the TwiML invalid.
- A spoken price answer no longer says a place twice ("Delhi, Delhi mandi mein"): the state is left out when it repeats the mandi
  name or the mandi name already contains it (`spokenPlace` in `src/conversation.js`, all three languages). The SMS summary
  (`buildSummary` in `src/sms.js`) uses the same helper, so it says "pyaaz ka bhaav, Delhi, data date ..." too. No spoken or SMS line was
  reworded; `docs/HINDI-REVIEW.md` records the change.

### Tests
- Docs test: the test count is now pinned only in public files (README badge, README tests section, CHANGELOG); it no longer reads the
  git-ignored `private/` folder, so `npm test` passes on a fresh clone and in CI.
- New: `test/demo.test.js` (21 tests), two SMS place tests in `test/sms.test.js`, plus tests in `twiml`, `i18n`, `landing` and `docs` for the control-character fix, the place
  de-duplication, the new section (honest copy, patient timeout, fallback, no request on page load) and a hype-vocabulary guard.
- `docs/index.html` shows the new `npm test` count. Not run: the widget against the deployed Render host, real devices.
  Run in headless Chromium at 360 px against a local server.

## [Unreleased] - 2026-12-30: deployed on Render (SAMPLE mode, no number connected)

The server was deployed on Render's free tier at https://bharat-voice-sahayak.onrender.com. `/health` returned
`{"ok":true,"service":"bharat-voice-sahayak","dataMode":"sample","storage":"file","sms":"dry_run"}` and `/dashboard` returned 401
without credentials. `PUBLIC_BASE_URL` and all `TWILIO_*` variables are still unset, no phone number is connected, no real call or
SMS has happened and nobody has used it yet. The free instance sleeps when idle. Status wording only; no change to `src/`.
Test count unchanged at 294.

### Changed
- Status lines updated from "not deployed" to "deployed on Render's free tier in SAMPLE mode, no phone number connected":
  `docs/index.html` (hero line, Status section, link to the URL), `README.md` (status quote, Links table, Status, diagram node,
  hosting row), `docs/ARCHITECTURE.md` (banner, identical diagram node, Hosting row), `docs/OPERATIONS.md`, `docs/SUBMISSION-CHECKLIST.md`,
  `docs/FIRST-CALL-CHECKLIST.md`, `SECURITY.md`, `DEVPOST.md`, `DEMO-SCRIPT.md`.

### Tests edited (assertions only; no test added or removed)
- `test/docs.test.js`: the pinned status line now reads "Deployed on Render's free tier in SAMPLE mode (30 Dec 2026). No phone
  number connected. Not yet exercised on a live phone call"; `Render web service` and the Hosting row are now required to be
  IMPLEMENTED (and name the URL) instead of PLANNED; the OPERATIONS pin follows its new intro.
- `test/landing.test.js`: the external-URL allowlist includes the deployed server's address.

## [Unreleased] - 2026-12-30: submission-readiness pass

Docs, landing page and deploy files only; no change to `src/`. Still verified by local tests only: nothing is deployed and no
real call or SMS has happened. Test count unchanged at 294.

### Changed
- Landing page (`docs/index.html`) redesigned: wheat-paper and field-green palette with chilli red reserved for SAMPLE stamps,
  serif display type, speaker-labelled transcripts, a who-calls table, the exact spoken lines (checked against the server by
  `test/landing.test.js`), no gradients, blurred header, shadows, scroll reveals or icon cards. Status stated plainly: not
  deployed, no number yet. Canonical link and `og:url` now carry https://devk-26.github.io/bharat-voice-sahayak/; `docs/sitemap.xml`
  and `docs/robots.txt` updated; no `og:image` (none exists).
- README: first screen reordered (what, who, status, a call, two-minute judge quickstart); badge alt text 280 to 294; the
  landing-page section rewritten as live; the "published CDN-served landing page" removed from PLANNED; CDN row and diagram node
  marked IMPLEMENTED (live on GitHub Pages) in README and `docs/ARCHITECTURE.md`.
- `DEVPOST.md` rewritten as paste-ready text with a field map. `DEMO-SCRIPT.md` rewritten with a real-call cut and a simulated
  fallback cut. `docs/OPERATIONS.md` section 9 now records Pages as live and holds a verify-after-change checklist.
- `render.yaml` comments now match `src/config.js` (defaults, the must-set variables, Twilio timeout wording).
  `.dockerignore` widened (`.env.*`, `docs`, `scripts`, `.github`).
- `docs/CONVERSATION-RELAY.md`: a personal name replaced by "the maintainer".

### Added
- `docs/SUBMISSION-CHECKLIST.md`, `docs/FIRST-CALL-CHECKLIST.md`, `docs/HINDI-REVIEW.md` (every spoken line, flagged for a
  native reader; no spoken line was changed), and a dated section in `docs/DESIGN-RESEARCH.md`.

### Tests edited (assertions only; no test added or removed)
- `test/docs.test.js`: the diagram test no longer expects the landing page node to be PLANNED; the SEO test now requires the live
  canonical and `og:url` instead of TODO comments; the robots/sitemap test requires the real address; the ARCHITECTURE test
  requires the CDN / landing page row to be IMPLEMENTED and to name the URL. These assertions were stale once the page was published.
- `test/landing.test.js`: the URL allowlist includes the page's own address; the existing tests now also check that the
  lines quoted in the page are lines the server says, and that the `npm test` count shown on the page is the real count;
  the privacy file list includes the new docs and `docs/CONVERSATION-RELAY.md`.

## [0.4.0] - Phase 5: benchmark quality checklist (unreleased)

Verified by automated tests on a development machine only: no real Twilio call, SMS, Postgres, browser, crawler or deployment.

### Added
- `scripts/judge-quickstart.js` (`npm run judge`): plays a scripted call against the real server (SAMPLE data, in-memory store, capturing SMS sender) and runs 12 checks on the product promises. `scripts/sync-landing.js` (`npm run sync:landing`) records that call into the landing page so the simulated demo cannot drift from the code.
- `test/judge.test.js`, `test/landing.test.js`: the judge script, demo-drift, WCAG AA contrast computed from the page's own colour tokens, semantics/accessibility, no-external-assets and size budget, no personal details in public files.
- `test/e2e.test.js`: end-to-end smoke suite. Starts the real `node src/server.js` process on an ephemeral port with a file store and drives it only over HTTP: signed webhooks for greeting, mandi, AQI, booking and goodbye, then `/voice/status`, `/api/stats`, `/api/bookings.csv`, `/dashboard`, `/health`, a real restart (returning-caller greeting), the public/admin split, clean `SIGTERM`, and no secret or full number on stdout. TwiML is checked by a small zero-dependency validator (`test-helpers/twiml-check.js`, itself tested against broken documents). No Playwright: zero npm dependencies kept.
- `scripts/seed-demo.js` (`npm run seed`): clearly labelled demo data ("Demo Caller N", fake numbers `+9100000000NN`, SAMPLE answers, SAMPLE-flagged bookings, SMS as dry runs, latency 0). `--reset` and `--clear` remove demo rows only; a corrupt store file is refused and left untouched. Tests in `test/seed.test.js`, including a real child-process run followed by the real server serving the seeded file.
- Landing page SEO (`docs/index.html`): meta description, Open Graph and Twitter card tags, JSON-LD `SoftwareApplication` with an honest status and no rating, review, user count, price or download link; `docs/robots.txt` and `docs/sitemap.xml`. The canonical link, `og:url` and the domain are `[TODO]` placeholders (commented out) until the page has a real address; there is no `og:image`.
- `docs/OPERATIONS.md` (deploy, environment, logs, backup/restore of `store.json`, uptime check, incident steps; the local commands in it were run), `docs/ARCHITECTURE.md` (the diagram, request flow, data model, roles, implemented-vs-planned table), `docs/WORKERS.md` (background-work design, all PLANNED).
- Docs tests: ARCHITECTURE and README diagrams must be identical, planned layers can never be labelled implemented, every log event and environment variable named in the runbook and SECURITY.md must exist in the code, the SEO/JSON-LD claims stay honest.
- A background "worker" was considered and **not built**: an in-process SMS retry queue (a retry can text the caller twice, most failures are permanent, no real failure has been observed, and an in-memory queue would be lost on restart). Reasoning in `docs/WORKERS.md`.

### Security
- SMS sending is now **disabled** (dry run, result reason `unsigned_webhooks`, `sms_disabled_unsigned_webhooks` warning at start-up) unless webhook signature validation is on (`TWILIO_AUTH_TOKEN` + explicit `PUBLIC_BASE_URL`). Previously SMS credentials without `PUBLIC_BASE_URL` left SMS on with unauthenticated webhooks, so a forged `From` could make the server attempt a text to that number. New env `ALLOW_UNSIGNED_SMS=1` (UNSAFE, local testing only) overrides the gate and logs `unsigned_sms_allowed`. `/health` reports `sms: "dry_run"` while blocked. README env table, `.env.example` and `SECURITY.md` updated. Verified by tests with a mocked `fetch` only; no real SMS was sent.

### Changed
- `SECURITY.md` brought in line with the code and extended: signature validation needs an explicit `PUBLIC_BASE_URL` (with SMS credentials set and no `PUBLIC_BASE_URL`, a forged `From` makes the server attempt a text to that number: found and confirmed on a local test server, documented in SECURITY.md and the README, **not changed in code**); no password lockout beyond the rate limit; `/health` is public; `TRUST_PROXY` must match reality; client IPs are logged on security events; roles; demo-data tool.
- README: links, honest status, features, roles, production-stack table (workers row), verified / not verified, and a diagram node for background workers (PLANNED).
- Presentation rework: README, `DEVPOST.md` and the landing page now lead with who the agent serves, what a caller does, the differentiators, an architecture visual and a judge quickstart; status is stated as Shipped / Next. Personal details and apologetic framing removed everywhere (licence holder is now "Bharat Voice Sahayak contributors"); maintainer-private career and launch notes moved to a git-ignored `private/` folder.
- Landing page (`docs/index.html`) redesigned: type and spacing scales, light/dark tokens, hero phone, call-flow and architecture visuals, interactive demo (now with an unknown-crop case and a "call again" caller-memory scene), FAQ, reduced-motion support. Research and audit in `docs/DESIGN-RESEARCH.md`.
- Tests: 254 -> 294 (new files: e2e, seed, judge, landing; new docs tests; 4 tests for the SMS signature gate). Version 0.4.0.

## [0.3.0] - Phase 4: hardening (unreleased)

Verified by automated tests on a development machine only: no real Twilio call, SMS, Postgres or deployment.

### Added
- Twilio request-signature validation (HMAC-SHA1, timing-safe), enforced only when `TWILIO_AUTH_TOKEN` and an explicit `PUBLIC_BASE_URL` are set; otherwise a logged warning.
- Dashboard HTTP Basic auth (`DASHBOARD_USER` + `DASHBOARD_PASSWORD`) for `/dashboard`, `/api/stats`, `/api/bookings.csv`; open with a warning when unset; `503` when only one is set.
- Per-IP token-bucket rate limiting (webhook and dashboard/API buckets, env-tunable, `TRUST_PROXY`), `429` + `Retry-After`.
- Structured JSON logging (`src/logger.js`): one line per request, numbers masked, secret-named fields redacted. All `console.log` calls removed from `src/`.
- `src/i18n.js`: every spoken string in hinglish (default), hindi (Devanagari) and english; `DEFAULT_LANG`; per-call switch with keys 8/9 or by saying the language name; `lang` carried in the action URL.
- `GET /api/bookings.csv` (escaped, formula-injection safe, masked numbers, `sample_flag` column); `data_mode` is now recorded on each booking.
- Analytics in `/api/stats` and the dashboard: intent and outcome breakdown, sample-vs-live share, average latency, last-7-days call counts, and a note when the capped call log is full.
- Dashboard accessibility: landmarks, skip link, labelled sections, captions and `scope` on tables, live status region, focus styles, `<meter>` elements with text values.
- Friendly HTML 404/500/401/429 pages for browser routes; webhooks always return valid TwiML on error (spoken apology + hangup).
- Store interface (`src/storage/`), a Postgres adapter **stub** (fake-client tests only; needs a driver this repo does not ship) and the schema.
- `HEAD /health`; graceful `SIGTERM` handling.
- Docs: README security/env/architecture/production-stack sections.
- Tests: 128 -> 254 (new files: signature, auth, ratelimit, logger, i18n, export, edge, pages, storage, config, docs, process).

### Changed
- **Oversized bodies (> 64 KB) are rejected with `413` on every POST route.** Previously `/voice` treated them as an empty form (greeting spoken) and `/voice/respond` returned a JSON 500. The webhook 413 carries a valid TwiML apology.
- Digits `8` and `9` at the menu now switch language (they were "invalid input" there). One existing test that used `8` as an arbitrary invalid key now uses `5`.
- Side effects (call log, memory, booking, SMS) run after the reply is built and may be asynchronous; the server awaits store calls so an async store works. The caller-memory lookup on `/voice` has a 1.5 s timeout.
- Greeting gains a short language offer (spoken in the default language). `GREETING` is still exported and still the Hinglish default.
- `STORE`/dashboard tests: fake DOM extended for the new table markup; test helper signs requests when signature validation is configured.

### Fixed
- The "body over 64 KB returns a JSON 500 on `/voice/respond`" issue.

## [0.2.1] - Phase 3: polish

### Added
- `docs/index.html`: self-contained landing page (offline, light/dark, responsive) with an inline-SVG architecture
  diagram and an interactive **simulated** call using SAMPLE data.
- README overhaul: badges, Mermaid architecture diagram, feature table with per-feature verification status, API/webhook
  reference, security status table, placeholder links clearly marked.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue templates (bug, feature), pull request template.
- `.github/workflows/ci.yml` (Node 18/20/22, `npm test`). Written locally; may need adding manually, see the file header.
- `test/hardening.test.js` (7 tests): data-layer crash on `/voice/respond` speaks an apology and logs `error`;
  generic 500 JSON from the catch-all handler; oversized request bodies; 404 for unknown routes/methods;
  `buildSummary` returns `''` for unknown payloads; caller-cap pruning in the store.

### Known issues at the time (fixed in 0.3.0)
- A request body over 64 KB to `POST /voice/respond` returned a JSON 500 instead of TwiML.
- No Twilio signature validation, dashboard authentication or rate limiting.

## [0.2.0] - 2026-12-25 (Phase 2)

### Added
- Caller memory (returning-caller "press 1" shortcut), JSON store with atomic writes, corrupt-file recovery and memory fallback.
- SMS summary through the Twilio REST API with `fetch` (dry run unless configured; never blocks the call).
- Dashboard (`/dashboard`, `/api/stats`) with SAMPLE banner, sample-vs-live counters, masked numbers, nonce-based CSP.
- Live data mode (BharatData) with timeout and labelled SAMPLE fallback (stub-tested only).
- Devanagari + Hinglish synonyms, speech `hints`, `bargeIn`.
- `Dockerfile`, `render.yaml`, `.env.example`, `DEVPOST.md`, `DEMO-SCRIPT.md`.

## [0.1.0] - 2026-12-24 (scaffold)

### Added
- Webhook server on `node:http` with TwiML `<Gather>` speech + DTMF, pure conversation state machine, SAMPLE data,
  first test suite. Zero npm dependencies.
