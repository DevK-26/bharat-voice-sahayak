# Bharat Voice Sahayak

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)](package.json)
[![Tests: 325 passing (local run)](https://img.shields.io/badge/tests-325%20passing%20(local%20run)-brightgreen)](#tests)
[![Dependencies: 0](https://img.shields.io/badge/npm%20dependencies-0-success)](package.json)
[![Status: pre-release](https://img.shields.io/badge/status-pre--release-orange)](#status)
[![Demo data: SAMPLE](https://img.shields.io/badge/demo%20data-SAMPLE%20(labelled)-yellow)](#-sample-data-warning)

<!-- Test-count badge is static: update it when the count changes (see Tests). Replace it with a CI badge
     once .github/workflows/ci.yml has been seen running on GitHub. -->

**Government data, spoken over a plain phone call.**

Bharat Voice Sahayak is a Hindi/Hinglish voice agent built on Twilio Voice webhooks. A caller asks for **mandi (crop market)
prices** or **their city's air quality (AQI)**, or **books a callback**, by speaking or pressing keys. The agent answers
aloud with the **data date and the source**, remembers returning callers, and can text a short summary. No app, no
smartphone, no typing. It is for farmers, shopkeepers and families on basic phones, and for anyone who would rather ask in
Hindi than read a dashboard. Built for the Twilio Voice AI Hackathon; the submission text is in [DEVPOST.md](DEVPOST.md).

> **Status, plainly.** As of 30 Dec 2026 the server is **deployed on Render's free tier in SAMPLE mode**
> (https://bharat-voice-sahayak.onrender.com; `/health` checked) but **no phone number is connected**: **no real phone call or SMS has
> happened and nobody has used it yet.** The free instance sleeps when idle, so its first response can be slow. Every price and AQI in the demo is **made-up SAMPLE data**, announced as such on every answer. The landing page
> and a simulated call are live on GitHub Pages: https://devk-26.github.io/bharat-voice-sahayak/ . The page also has a **text simulation** you can type to (`POST /api/demo/turn`): the same conversation engine as a call, SAMPLE data, **not a call**; it works once this version is deployed to Render.

## A call, start to finish

```text
CALLER  Meerut mein gehun ka bhaav
AGENT   Dhyan dijiye, yeh SAMPLE data hai, sirf demo ke liye. ... gehun ka bhaav, Meerut, Uttar Pradesh mandi mein,
        1 December 2026 ka. Kam se kam 2350 rupaye, zyada se zyada 2550 rupaye. Aam bhaav 2450 rupaye prati quintal hai.
        Source: SAMPLE data demo only. Aur kuch jaanna hai? ...
CALLER  Patna mein chawal ka bhaav            (no data for this: no number is spoken)
AGENT   Mujhe Patna mein chawal ka bhaav nahi mila. Main andaaza nahi laga sakta. ...
```

That transcript is real server output (SAMPLE demo data, see below). Reproduce it in a second with `npm run judge`.

## Judge quickstart (two minutes)

Needs Node.js 18 or newer. Nothing to install, no accounts, no network.

```sh
npm run judge     # about a second: plays a whole scripted call against the real server and checks the promises
npm test          # the full automated suite, including end-to-end runs of the real server process
npm start         # then open http://localhost:3000/dashboard (calls, bookings, outcomes; numbers masked)
```

`npm run judge` starts the real webhook server on a loopback port with SAMPLE data and an in-memory store, drives a call over
HTTP the way Twilio would (greeting, mandi, AQI, an unknown crop, a keypad-then-speech callback booking, goodbye, then a
second call from the same number), prints what the caller would hear and checks, on the actual output, that: every answer
announces SAMPLE and speaks a date and source; an unknown crop or city gets "not found" with no number; the booking says no
real callback is made; each SMS summary carries the SAMPLE label and the data date (a dry run, never sent); and the second
call gets the returning-caller shortcut. Exit code 1 if any check fails. It is **not** a real phone call: no Twilio, speech
recognition or text-to-speech is involved. The browser demo on the landing page plays the same recorded call.

## Who it serves

Open data on crop prices and air quality lives on websites and apps. These people never reach it:

- **Farmers** deciding whether to take a crop to the mandi today: one number, the modal price, and how fresh it is.
- **Elderly callers and families** deciding whether it is a day to keep children and grandparents indoors.
- **Small shopkeepers** who need today's wholesale price without leaving the counter.

A phone call is the interface almost everyone already has. (These are the situations the agent is designed around, not testimonials.)

## What makes it different

| | |
|---|---|
| **Hindi, Hinglish and Devanagari together** | Callers mix languages mid-sentence and speech recognition may return Roman or Devanagari spellings. Synonym maps, nukta/chandrabindu folding and speech hints handle both; Hinglish, Hindi and English can be chosen per call. |
| **Open data, with its receipt** | Every answer speaks the data date and the source. |
| **It never invents a price** | No matching row means "not found" with no number in the reply. Demo data is announced as SAMPLE out loud, in the SMS and on the dashboard. |
| **Caller memory** | The caller ID is the memory key: a returning caller gets "press 1 to hear your last question again". |
| **An SMS to keep** | A short Hinglish summary (with the data date) after an answer or booking. Sending never delays or breaks the call. |
| **Failure never reaches the caller** | Data outage, disk error, SMS error: each falls back and the call continues. Any unexpected error still returns valid TwiML. |

## Links

| | |
|---|---|
| Landing page + interactive demo (`docs/index.html`) | https://devk-26.github.io/bharat-voice-sahayak/ |
| Source code | https://github.com/DevK-26/bharat-voice-sahayak |
| Live phone number | Not connected yet. It goes live for judging; this row and the landing page will carry it then |
| Deployed server (Render free tier, SAMPLE mode, 30 Dec 2026) | https://bharat-voice-sahayak.onrender.com (`/health` returned `ok`; sleeps when idle, so the first request can be slow) |
| Live dashboard (`/dashboard`) | On the deployed server at `/dashboard`; it answers 401 without the dashboard login, see [Security](#security) |
| Demo video | Not yet recorded ([DEMO-SCRIPT.md](DEMO-SCRIPT.md) is the shot list, with a fallback cut) |
| Architecture (diagram, implemented-vs-planned, roles) | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Operations runbook (deploy, env, logs, backup, uptime, incidents) | [docs/OPERATIONS.md](docs/OPERATIONS.md) |
| Background-work design (all PLANNED) | [docs/WORKERS.md](docs/WORKERS.md) |
| Landing-page design research | [docs/DESIGN-RESEARCH.md](docs/DESIGN-RESEARCH.md) |
| Submission checklist, deploy-day steps, Hindi review notes | [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md), [docs/FIRST-CALL-CHECKLIST.md](docs/FIRST-CALL-CHECKLIST.md), [docs/HINDI-REVIEW.md](docs/HINDI-REVIEW.md) |
| Security policy and known gaps | [SECURITY.md](SECURITY.md) |


## Status

> **Pre-release: the agent is complete. Deployed on Render's free tier in SAMPLE mode (30 Dec 2026). No phone number connected. Not yet exercised on a live phone call.**

| Shipped | Next |
|---|---|
| Voice agent: mandi prices, city AQI, callback booking, three spoken languages, caller memory, speech or keypad on every turn | Public phone line: connect a Twilio number to the deployed server; confirm request signatures and speech recognition on real calls |
| SMS summaries through the Twilio REST API (dry run until credentials are set) | Live open data: connect BharatData (live mode is written and stub-tested) |
| Authenticated dashboard, JSON and CSV export, structured logs, rate limits, request-signature validation | A real callback process behind the booking feature |
| Automated suite with end-to-end runs of the real server; zero npm dependencies; landing page and simulated call published on GitHub Pages; a browser text simulation of the same engine (SAMPLE data, not a call) | More crops, mandis and cities; Marathi and Punjabi; recognition tuning from real call data |

What the evidence is today, stated plainly:

- Everything is exercised by automated tests (a loopback server, stub `fetch`, in-memory or temp-dir stores) and `curl`.
- **No** real Twilio call or SMS has been made yet; the server is deployed on Render's free tier (SAMPLE mode, `/health` checked on 30 Dec 2026) with no phone number connected; **live BharatData has not been queried yet**.
- **No** latency, accuracy or usage figures exist, so none are claimed anywhere in this repo.
- Hardening (Twilio signature validation, dashboard login, rate limiting, structured logs, CSV export, analytics) is **implemented and tested locally**. The signature check, for example, is verified against the worked example in Twilio's documentation and requests signed by the tests, **not** against a request Twilio actually sent.
- An **end-to-end smoke suite** starts the real `node src/server.js` process and drives a whole call over HTTP. It proves the pieces work together on a development machine, not that Twilio, Render or a browser agree.
- **PLANNED, not built:** a live Postgres connection (an adapter stub exists, tested with a fake client only), Redis, object storage for recordings, background workers (design note only). See [Architecture](#architecture) and [Production stack](#production-stack-implemented-vs-planned).

Details: [What is and is not verified](#what-is-and-is-not-verified).

## ⚠️ SAMPLE data warning

Demo-data transparency: by default (`DATA_MODE=sample`) every price and AQI value comes from
`src/data/sample-data.js`. **Those numbers are made up for demos. They are not
real prices or real AQI.** The agent says so aloud ("yeh SAMPLE data hai, sirf
demo ke liye"), results carry `isSample: true`, and the source label is
`SAMPLE data (demo only)`. The same label appears in the **SMS summary**
(`[SAMPLE DATA - sirf demo ke liye, asli bhaav/AQI nahi hai]`), on the **dashboard**
(a SAMPLE banner, SAMPLE tags on rows and a separate sample-vs-live counter) and in the
**simulated call on the landing page** and in the **browser text simulation** (every reply is the engine's own, so it opens with the same SAMPLE notice).
In `live` mode, if BharatData fails or has no matching row, the agent falls back to
SAMPLE data and announces that live data was not available. If neither has the answer
it says so and offers a retry. It never invents a value.

## Features

| Feature | What it does | Status |
|---|---|---|
| **Mandi prices** | Speech or keypad. Price range + modal price per quintal + data date + source. | Tested locally (SAMPLE data) |
| **City AQI** | AQI + CPCB category + Hindi health advice + data date + source. | Tested locally (SAMPLE data) |
| **Callback booking** | Menu 3 / "callback". Slot: 1 subah, 2 dopahar, 3 shaam (or say it). Stored. **Nothing phones the caller back**; the spoken confirmation says it is a demo. | Tested locally |
| **Caller memory** | Looks up the incoming `From` number; a returning caller is offered "Pichhli baar aapne Meerut mein gehun ka bhaav poochha tha. Wahi phir se sunne ke liye ek dabaiye." Press 2 for the normal menu. | Tested locally |
| **SMS summary** | Hinglish SMS via the Twilio REST API (plain `fetch`) after an answer or booking. Only when all three Twilio SMS variables are set and webhook signature validation is on (or the unsafe `ALLOW_UNSIGNED_SMS=1` is set); otherwise a logged dry run that is never counted as sent. Never blocks the call. | Tested with a **mocked** `fetch` only |
| **Dashboard** | `GET /dashboard`: self-contained page (inline CSS/JS) refreshing from `GET /api/stats` every 5 s. | Tested against a fake DOM, not a real browser |
| **Hinglish speech handling** | Devanagari + Roman synonyms for 6 crops and 12 cities, nukta/chandrabindu folding, Twilio speech `hints`, `bargeIn`. | Parsing tested; recognition on real calls **not tested** |
| **Live data mode** | `DATA_MODE=live` queries BharatData with a timeout, falls back to labelled SAMPLE data on any failure. | Tested with stubs only; **never run against BharatData** |
| **Twilio signature validation** | `X-Twilio-Signature` (HMAC-SHA1, timing-safe) on all voice webhooks, enforced when `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` are both set. | Tested against a documentation vector and self-signed requests; **never against real Twilio** |
| **Dashboard login** | HTTP Basic via `DASHBOARD_USER` + `DASHBOARD_PASSWORD`, timing-safe, protects `/dashboard`, `/api/stats`, `/api/bookings.csv`. | Tested locally |
| **Rate limiting** | Per-IP token buckets (webhook vs dashboard/API), env-tunable, 429 with `Retry-After`. | Tested locally; in-memory, per process |
| **Structured logs** | One JSON line per request on stdout; numbers masked; secrets redacted. | Tested locally |
| **Languages** | Hinglish (default), Hindi (Devanagari), English; `DEFAULT_LANG` or press 8/9 / say the name at the greeting. | Text and flow tested; **spoken quality and recognition on real calls not tested** |
| **Bookings CSV** | `GET /api/bookings.csv`, escaped, formula-safe, masked numbers, demo rows flagged. | Tested locally |
| **Analytics** | Intent/outcome breakdown, sample-vs-live share, average latency, last-7-days call counts (dashboard + `/api/stats`). | Tested locally; **no real numbers exist yet** |
| **Storage adapter** | Store interface; JSON file default; Postgres adapter **stub** that only activates with `DATABASE_URL` and a `pg`-compatible driver. | Stub tested with a **fake client**; **never run against Postgres** |
| **End-to-end smoke suite** | `test/e2e.test.js` starts the real server process on an ephemeral port and runs greeting, mandi, AQI, booking, SMS dry run, stats, CSV, dashboard, health, restart and the admin/public split over HTTP, checking TwiML structure and SAMPLE labels. Zero dependencies (`node:test` + `fetch`). | Passes locally; **no real Twilio or browser; not run against the deployed host** |
| **Demo data** | `npm run seed` (`scripts/seed-demo.js`): "Demo Caller N" rows, SAMPLE answers and bookings; `--reset` / `--clear` touch demo rows only. | Tested locally; not a measurement of anything |
| **Deploy prep** | `Dockerfile` (node:20-alpine, non-root), `render.yaml`. | **Not built or run on the dev machine.** The Render deployment (30 Dec 2026, SAMPLE mode) is recorded in the Hosting row below |
| **Landing page** | `docs/index.html`: one self-contained page (inline CSS/JS, no external assets, light/dark, reduced-motion aware) with a who-calls table, the exact spoken lines, an architecture diagram and an interactive simulated call. The call lines are recorded from the real server and a test fails if they drift. | Contrast, structure and drift checked by tests; screenshots reviewed in headless Chromium; **not** tested on real devices or other browsers |
| **Browser text demo** | `POST /api/demo/turn` (`src/demo.js`, wired in `src/server.js`): a visitor types, the server runs the **same `handleTurn()`** that answers `/voice` and returns the reply it would speak. The landing page widget ("Try it in your browser") calls it. In-memory sessions (10 min idle TTL, 500 cap, 300-character text cap, 4 KB body cap); **no store writes (no bookings, stats or caller memory), no SMS, no logging of what was typed**; a booking ends with the usual "no real callback" notice. SAMPLE answers carry the same spoken SAMPLE notice, date and source. | Tested locally, and clicked through in headless Chromium at 360 px against a local server. **A text simulation, not a call: no voice, no speech recognition, no phone number, no real call.** Not yet run against the deployed host, which must be redeployed to include this route; the free instance can take up to a minute to wake |
| **Judge quickstart** | `npm run judge` (`scripts/judge-quickstart.js`): a scripted call against the real server with 12 checks on the product promises; `--json` prints the transcript the landing page embeds (`npm run sync:landing` refreshes it). | Passes locally; **not** a real phone call |

## Architecture

Every layer is labelled. **IMPLEMENTED** = code exists and is covered by the local test suite (that does not mean it has
run against the real outside service). **PLANNED** = documented intent only, or a stub with no live service behind it.

The same diagram, the request flow, the data model, the roles and a fuller implemented-vs-planned table live in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); a test keeps the two diagrams identical.

```mermaid
flowchart LR
    Caller(["Caller (any phone)"]) -- "speech or keys" --> Twilio["Twilio Voice, Gather<br/>hi-IN / en-IN, hints, bargeIn<br/>IMPLEMENTED (TwiML side; no real call yet)"]
    Twilio -- "POST + X-Twilio-Signature" --> Edge

    subgraph server ["Node server, zero dependencies (src/server.js)"]
      direction TB
      Edge["Edge: per-IP rate limit, body cap 64 KB,<br/>signature validation, Basic auth for dashboard<br/>IMPLEMENTED"]
      Conv["Conversation state machine + i18n<br/>hinglish / hindi / english<br/>IMPLEMENTED"]
      Log["Structured JSON logs to stdout<br/>IMPLEMENTED"]
      Edge --> Conv
      Edge -.-> Log
    end
    Conv -- "TwiML Say + Gather" --> Twilio

    Conv --> Data["Data layer: BharatData client<br/>IMPLEMENTED (stub-tested; never run live)"]
    Data --> Sample[("SAMPLE data, labelled, made up<br/>IMPLEMENTED")]
    Data -. "live mode" .-> BD[("BharatData API<br/>external; never queried yet")]

    Conv -. "after the reply is built" .-> StoreIF{{"Store interface<br/>IMPLEMENTED"}}
    StoreIF --> Json[("JSON file store<br/>default, single process<br/>IMPLEMENTED")]
    StoreIF -. "only with DATABASE_URL + driver" .-> Pg[("Postgres, e.g. Neon<br/>PLANNED: adapter stub, fake-client tests only")]
    Edge -. "shared limits across instances" .-> Redis[("Redis, e.g. Upstash<br/>PLANNED")]
    Conv -. "fire-and-forget" .-> SMS["SMS summary, Twilio REST via fetch<br/>IMPLEMENTED (mock-tested; dry run unless configured)"]
    Conv -. "only if recording is ever added, with consent" .-> Obj[("Object storage, Cloudinary or R2<br/>PLANNED: call recordings / transcripts only")]
    Conv -. "after the reply, durable" .-> Work["Background workers: SMS retry, reminders, data refresh<br/>PLANNED: design only (docs/WORKERS.md), nothing built"]

    Browser(["Browser"]) --> Dash["/dashboard, /api/stats, /api/bookings.csv<br/>IMPLEMENTED"]
    Dash --> StoreIF
    Browser -- "typed text" --> Demo["POST /api/demo/turn: browser text simulation, same engine, SAMPLE data,<br/>no store writes, no SMS, not a call<br/>IMPLEMENTED (needs this version deployed)"]
    Demo --> Conv
    Pages["Landing page docs/index.html on GitHub Pages CDN<br/>IMPLEMENTED: live at devk-26.github.io/bharat-voice-sahayak"] -.-> Browser
    Render["Render web service<br/>IMPLEMENTED: deployed on free tier, SAMPLE mode, no phone number connected"] -.- server
```

- Node.js (ES modules), `node:http`, **zero npm dependencies** (Node >= 18).
- Conversation state is **stateless across webhooks**: it travels in the action-URL query params (`step`, `intent`,
  `crop`, `city`, `retries`, and `lang` once a caller has chosen a language). The store is *not* used for in-call state,
  only for memory across calls, bookings and the log.
- `src/conversation.js` stays pure: each turn returns an `event` (intent, outcome, data source, what to remember, SMS
  payload, booking). `src/server.js` turns events into side effects, after the reply is built, and wraps every one of
  them so a store or SMS problem cannot break the call.
- Request pipeline: route → rate limit → (webhooks) body read + signature check → (dashboard/API) Basic auth → handler.
  Any unexpected error ends in a fallback: webhooks speak a short apology and hang up with a valid TwiML 200, browser
  routes get a friendly HTML page, API routes a generic JSON 500.

| Module | Role |
|---|---|
| `src/server.js` | HTTP routing, request pipeline, event to side-effect wiring, error fences |
| `src/conversation.js` | Intent/crop/city/slot parsing, state machine, language switching |
| `src/i18n.js` | Every spoken string in hinglish / hindi / english, vocabulary, AQI wording |
| `src/twiml.js` | TwiML builders, action-URL state encoding |
| `src/security.js` | Twilio signature, Basic auth, timing-safe compare, client IP |
| `src/ratelimit.js` | Per-key token bucket |
| `src/logger.js` | Structured JSON logger with phone masking and secret redaction |
| `src/data/bharatdata.js`, `src/data/sample-data.js` | Live client (timeout, tolerant parsing) + the made-up SAMPLE rows |
| `src/store.js` | JSON store: atomic writes, corrupt-file recovery, memory fallback, sanitizers |
| `src/storage/index.js` | Store interface check + `createStorage` (JSON default, Postgres only with `DATABASE_URL` and a driver) |
| `src/storage/postgres.js`, `src/storage/schema.js` | Postgres adapter stub and schema (fake-client tests only) |
| `src/storage/stats.js`, `src/csv.js` | Shared analytics and CSV export (formula-injection safe) |
| `src/sms.js` | Summary text + Twilio REST sender (dry run unless configured) |
| `src/dashboard.js` | The self-contained dashboard page, error pages and CSP |
| `src/config.js` | Environment-only config; secrets are non-enumerable |
| `scripts/seed-demo.js` | Developer tool: labelled demo rows in the JSON store (not in the Docker image) |

## Conversation flow

1. **Greeting**: "Namaste! ... mandi bhaav ke liye 1, AQI ke liye 2, callback ke liye 3, khatam karne ke liye 0."
   Returning callers first hear their shortcut (1 = repeat, 2 = normal menu, 0 = goodbye).
2. **Intent** (speech or DTMF: `1` mandi, `2` AQI, `3` callback, `0` goodbye).
   - **Language** (at the greeting and the returning-caller menu only): `8` = English, `9` = Hindi (Devanagari), or say
     "English" / "Hindi" / "Hinglish". The choice rides in the action URL (`lang=`) for the rest of the call. The default is
     `DEFAULT_LANG` (Hinglish). English uses the `en-IN` speech locale; Hinglish and Hindi use `TWILIO_LANGUAGE`.
     SMS summaries stay ASCII Hinglish in every language.
   - Mandi: ask crop and mandi/city. If both are said in one sentence, the follow-up is skipped.
   - AQI: ask city.
   - Callback: ask slot (`1`/`2`/`3` or subah/dopahar/shaam). "Shaam ko callback chahiye" books directly.
3. **Answer**: sample answers are announced as SAMPLE; the data date and source are spoken.
4. "Aur kuch jaanna hai?" then back to step 2, or goodbye.
5. Unknown/empty input: "Samajh nahi aaya, phir se boliye." At most 2 retries, then a graceful goodbye. (Digits 8 and 9 are the language keys at the menu; elsewhere they are just invalid input.)

Crops: gehun/wheat, tamatar/tomato, pyaaz/onion, aalu/potato, chawal/rice, dhaan/paddy,
each with several Hinglish spellings and Devanagari forms (गेहूं, टमाटर, प्याज, आलू, चावल, धान, ...).
Cities: Meerut, Delhi, Agra, Mumbai, Bengaluru, Lucknow, Jaipur, Patna, Kolkata, Chennai,
Hyderabad, Pune (मेरठ, दिल्ली, लखनऊ, आगरा, जयपुर, ... also "dilli", "new delhi", "bombay", ...).
Devanagari nukta and chandrabindu spellings are folded together (प्याज़ = प्याज, गेहूँ = गेहूं).
The bundled SAMPLE data covers only a few combinations (wheat/tomato in Meerut, onion in Delhi,
potato in Agra; AQI for Meerut, Delhi, Mumbai, Bengaluru). Other combinations get the "not found" answer.

## Quickstart

Needs Node.js >= 18. No `npm install` is required.

```sh
npm test      # node --test: no network, no credentials, no files written outside the OS temp dir
npm start     # listens on PORT (default 3000), DATA_MODE=sample, store at ./data/store.json
```

With the server running (everything below is SAMPLE data):

```sh
curl -s localhost:3000/health            # JSON status: dataMode, storage (file|memory), sms (configured|dry_run)
open http://localhost:3000/dashboard     # or visit it in a browser; JSON at /api/stats, CSV at /api/bookings.csv

# incoming-call webhook: greeting TwiML (From is what enables caller memory)
curl -s -X POST localhost:3000/voice -d 'CallSid=CAtest' --data-urlencode 'From=+919876543210'

# one-shot mandi question (SAMPLE answer), Devanagari works too
curl -s -X POST 'localhost:3000/voice/respond?step=await_intent' --data-urlencode 'From=+919876543210' \
  --data-urlencode 'SpeechResult=मेरठ में गेहूं का भाव'

# callback: DTMF 3, then the slot using the action URL from the reply
curl -s -X POST 'localhost:3000/voice/respond?step=await_intent' -d 'Digits=3'
curl -s -X POST 'localhost:3000/voice/respond?step=await_slot&intent=booking&retries=0' --data-urlencode 'From=+919876543210' -d 'Digits=3'
```

With a dashboard login set (`DASHBOARD_USER=me DASHBOARD_PASSWORD=... npm start`), the protected routes need credentials:

```sh
curl -s -u 'me:...' localhost:3000/api/stats
curl -s -u 'me:...' localhost:3000/api/bookings.csv
```

Call `POST /voice` again with the same `From` and the greeting becomes the returning-caller shortcut.

To keep the store out of `./data/`, run `STORE_PATH=:memory: npm start`.

Want the dashboard to have something on it before any real call? Stop the server, then:

```sh
npm run seed                    # adds "Demo Caller 1..5" data (SAMPLE answers, SAMPLE-flagged bookings, dry-run SMS)
npm run seed -- --reset         # replace the demo data with a fresh set
npm run seed -- --clear         # remove demo data only; real rows are never touched
```

Demo callers use the fake numbers `+910000000001`..`+910000000005`. Seeded latency is 0 and is **not a measurement**:
do not present a seeded dashboard as real usage. Details in [docs/OPERATIONS.md](docs/OPERATIONS.md#8-demo-data).

## Landing page (GitHub Pages)

The landing page is **live** at https://devk-26.github.io/bharat-voice-sahayak/, published from `main` / `/docs`.
`docs/index.html` is a single self-contained page: inline CSS and JS, system fonts, no external requests, light and dark
themes, reduced-motion aware, laid out down to 360 px wide. It has a hero with a recorded sample call, an interactive
**simulated** call, a **"Try it in your browser"** text simulation of the same engine (SAMPLE data, not a call; it shows a patient "waking the server" state and falls back to the recorded call if the free server does not answer), a who-calls table, the exact lines a caller hears, the rules the agent keeps, an architecture diagram,
the judge quickstart, a status section and an FAQ. Everything that looks like a number is SAMPLE data and labelled so.

The simulated call is **recorded from the real server** (`npm run sync:landing` rewrites the embedded JSON from
`scripts/judge-quickstart.js`). `test/landing.test.js` fails if the recording or the lines quoted in the page drift from
the server's output, if the `npm test` count shown on the page is wrong, if a text/background colour pair drops below WCAG
AA contrast, or if an external asset or personal detail appears. The design reasoning, and what was and was not researched,
is in [docs/DESIGN-RESEARCH.md](docs/DESIGN-RESEARCH.md).

**SEO:** the page has a meta description, a canonical link and `og:url` set to the address above, Open Graph and Twitter
card tags, and JSON-LD `SoftwareApplication` data whose status reads "Pre-release (agent complete; public phone line not
yet live)", with no author, rating, review, user count, price or download link. `docs/sitemap.xml` has the real URL.
`docs/robots.txt` is ignored under a project path (crawlers read only the host root). There is no `og:image`, because
no real image exists. No crawler, social-card preview or rich-results tool has been run against the page. After any change
under `docs/`, follow the checklist in [docs/OPERATIONS.md](docs/OPERATIONS.md#9-the-landing-page-docs-is-live-on-github-pages).

## API / webhook reference

All bodies from Twilio are `application/x-www-form-urlencoded`. Request bodies over 64 KB are refused on every POST route
with `413` (webhooks answer with a valid TwiML apology, the payload is never echoed or stored). Every response carries
`X-Content-Type-Options: nosniff`. Unknown routes return `404 {"error":"not_found"}` (a friendly HTML page when the
request comes from a browser, i.e. `Accept: text/html` outside `/api/`); an unexpected error returns `500
{"error":"internal_error"}` (HTML for browser routes) with no internal detail. A **webhook** error never returns
that: it returns `200` TwiML that apologises and hangs up.

| Endpoint | Request | Response |
|---|---|---|
| `POST /voice` | Form: `From` (E.164, enables memory), `CallerName` (optional, only stored if present), `CallSid` (unused). Header `X-Twilio-Signature` when validation is enforced. | `200 text/xml` greeting TwiML (`<Gather input="speech dtmf" ...>` whose `action` is `PUBLIC_BASE_URL/voice/respond?step=await_intent&retries=0`). Returning callers get the shortcut greeting. |
| `POST /voice/respond` | Query: `step`, `intent`, `crop`, `city`, `retries`, `lang` (the carried state; sanitised, unknown values fall back to safe defaults). Form: `SpeechResult`, `Digits`, `From`. | `200 text/xml`: `<Say>` + next `<Gather>`, or `<Say>` + `<Hangup/>` at the end. On an internal error: an apology + `<Hangup/>`, logged as outcome `error`. |
| `POST /voice/status` | Form: `CallStatus`. | `200` empty. Logs the sanitised status only. |
| `GET /health` (also `HEAD`) | | `{ ok, service, dataMode, storage, sms }`. No secrets. `storage` is `file`, `memory` or `postgres`; `sms` is `configured` or `dry_run`. Exempt from rate limits and auth. |
| `GET /api/stats` | Basic auth if configured. | JSON: `generatedAt`, `storage`, `totals` (calls, turnsLogged, uniqueCallers, returningCallers, bookings), `outcomes`, `intents`, `dataSources` (`sample` / `live`), `sampleShare` (0..1, `null` until an answer exists), `bookingsBySlot`, `sms`, `avgLatencyMs`, `last7Days` (7 UTC days, `{date, calls}`), `window` (`turnsLogged`, `capacity`, `truncated`), `recentCalls`, `recentBookings`. Numbers masked (`+XXXXXXXX3210`); names never included. `Cache-Control: no-store`. |
| `GET /api/bookings.csv` | Basic auth if configured. | `text/csv` attachment. Columns: `id, time_utc, caller_masked, slot, status, data_mode, sample_flag, note`. `sample_flag` is `SAMPLE` (made while `DATA_MODE=sample`), `live-mode`, or `unknown` (stored before the mode was recorded). Every row says nobody phones the caller back. RFC 4180 quoting; cells starting with `= + - @` are neutralised against spreadsheet formula injection. |
| `POST /api/demo/turn` | **Public** (no dashboard auth), API rate limiter, CORS `*` without credentials. JSON `{ "sessionId": string\|null, "text": string, "lang"?: string }`; `text` at most 300 characters (an empty string just opens the session), body at most 4 KB. A single typed digit is a keypress. `lang` only picks the language of a new session. | `200 { sessionId, replyText, action, lang, sample, dataMode }` where `replyText` and `action` (`gather` or `hangup`) come from the same conversation engine as `/voice`. Unknown, expired or ended sessions start a fresh call with the greeting under a new id. Bad input: `400 {"error": "invalid_json" \| "invalid_text" \| "text_too_long" \| "invalid_session" \| "invalid_lang" \| "body_too_large"}`. No store writes, no SMS, no text in logs. |
| `GET /dashboard` | Basic auth if configured. | `200 text/html`. All data is written with `textContent` (no `innerHTML`); nonce-based CSP, `frame-ancestors 'none'`. |

Other status codes you can see: `401` (+ `WWW-Authenticate: Basic`) wrong/missing dashboard credentials; `403
{"error":"invalid_signature"}` failed Twilio signature; `413` body too large; `429` rate limited (+ `Retry-After`; TwiML
for webhooks, JSON for the API, HTML for the dashboard); `503` only one of the two dashboard variables is set.

Example reply to `POST /voice/respond?step=await_intent` with `SpeechResult=Delhi ka AQI` (SAMPLE data;
`hints` omitted here, the real reply lists the whole vocabulary):

```xml
<Response>
  <Gather input="speech dtmf" language="hi-IN" speechTimeout="auto" numDigits="1" bargeIn="true" hints="..."
          action="https://YOUR-HOST/voice/respond?step=await_intent&amp;retries=0" method="POST">
    <Say language="hi-IN">Dhyan dijiye, yeh SAMPLE data hai, sirf demo ke liye. ... Delhi ka AQI 245 hai, 1 December 2026, 09:00 baje ka. Category: Poor. ... Source: SAMPLE data demo only. Aur kuch jaanna hai? ...</Say>
  </Gather>
  <Say language="hi-IN">Mujhe koi jawab nahi mila.</Say>
  <Redirect method="POST">https://YOUR-HOST/voice/respond?step=await_intent&amp;retries=0</Redirect>
</Response>
```

**Analytics caveat:** the call log is a capped window (the latest 500 turns). When the window is full the dashboard says so,
and every count describes that window, not all time. Days are UTC. Nothing is estimated: an empty log shows zeros and `-`.

**Latency** on the dashboard is the server's time to build one TwiML reply (including the data
lookup). It is **not** the end-to-end delay a caller hears (Twilio speech recognition, network and
text-to-speech are not included).

## Environment variables

Configuration is environment-only (see `.env.example`; the app does not load `.env`
files itself, so export the variables or use `node --env-file=.env src/server.js` on Node >= 20.6).
Secret values are never logged and are non-enumerable on the config object.

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | Render provides its own. |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Used to build action URLs in TwiML. Must be the public HTTPS URL when Twilio calls it. |
| `DATA_MODE` | `sample` | `sample` or `live`. |
| `BHARATDATA_BASE_URL` | `http://127.0.0.1:8000` | Live mode only. |
| `BHARATDATA_API_KEY` | unset | Optional, secret. Sent as `Authorization: Bearer ...` only if set. |
| `BHARATDATA_TIMEOUT_MS` | `4000` | Live request timeout (AbortController). |
| `STORE_PATH` | `./data/store.json` | JSON store. `:memory:` = never write to disk. |
| `TWILIO_ACCOUNT_SID` | unset | SMS only. |
| `TWILIO_AUTH_TOKEN` | unset | Secret. Used for SMS **and** for Twilio signature validation (see below). |
| `TWILIO_FROM_NUMBER` | unset | SMS only. A Twilio number you own, E.164 (`+1...`). |
| `ALLOW_UNSIGNED_SMS` | unset | **UNSAFE, local testing only.** Exactly `1` lets SMS send although webhooks are not signature-validated (anyone who can reach the server can then make it text any number). Leave unset. |
| `TWILIO_LANGUAGE` | `hi-IN` | `language` for `<Say>`/`<Gather>`. |
| `TWILIO_VOICE` | unset | Optional `<Say voice>` for Hinglish/Hindi. English calls use Twilio's default `en-IN` voice. Pick a Hindi-capable voice from the Twilio docs. |
| `DEFAULT_LANG` | `hinglish` | `hinglish`, `hindi` or `english`. Callers can switch at the greeting. |
| `DASHBOARD_USER` | unset | Secret. With `DASHBOARD_PASSWORD`, turns on Basic auth for `/dashboard`, `/api/stats`, `/api/bookings.csv`. |
| `DASHBOARD_PASSWORD` | unset | Secret. Set **both** or neither: neither = open (warning logged); only one = those routes answer `503`. |
| `RATE_LIMIT` | `on` | `off` disables rate limiting (a warning is logged). |
| `RATE_LIMIT_WEBHOOK_BURST` | `120` | Webhook bucket size per IP. |
| `RATE_LIMIT_WEBHOOK_PER_SEC` | `30` | Webhook refill rate per IP (decimals allowed). Generous on purpose: Twilio sends many calls from few addresses. |
| `RATE_LIMIT_API_BURST` | `60` | Dashboard/API bucket size per IP. |
| `RATE_LIMIT_API_PER_SEC` | `2` | Dashboard/API refill rate per IP. The dashboard polls once per 5 s. |
| `TRUST_PROXY` | `0` | Reverse-proxy hops in front of the server. `1` behind Render, so limits are per visitor, not per proxy. Leave `0` when exposed directly (otherwise `X-Forwarded-For` could be spoofed). |
| `DATABASE_URL` | unset | Secret. **PLANNED/stub:** only used with a `pg`-compatible driver, which this repo does not ship; otherwise a warning is logged and the JSON store stays in use. |

**Signature validation turns on by itself** when `TWILIO_AUTH_TOKEN` is set *and* `PUBLIC_BASE_URL` was set explicitly (the
`http://localhost:3000` default does not count). Setting the token for SMS therefore also protects the webhooks, and a
wrong `PUBLIC_BASE_URL` makes every call fail with 403 (fail closed). See [Security](#security).

**Set `PUBLIC_BASE_URL` whenever you set the Twilio token.** With the token but no explicit `PUBLIC_BASE_URL`, validation stays
off and the webhooks are unauthenticated. SMS is therefore **disabled** in that state (a forged `From` can no longer make the
server text that number), unless you set the unsafe `ALLOW_UNSIGNED_SMS=1`. Check `webhookAuth` in the start-up log: it must say `twilio_signature`.

SMS is sent **only if all three** of `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
are set **and** signature validation is on (`TWILIO_AUTH_TOKEN` + an explicit `PUBLIC_BASE_URL`). With the SMS variables
set but no `PUBLIC_BASE_URL`, SMS is disabled: a dry run with reason `unsigned_webhooks` (logged as
`sms: dry-run, not sent (unsigned_webhooks)`) and a `sms_disabled_unsigned_webhooks` warning at start-up. The unsafe
override `ALLOW_UNSIGNED_SMS=1` re-enables it for local testing (logs `unsigned_sms_allowed`). `/health` shows `sms: "configured"` or `"dry_run"`, and the dashboard counts
`sent` / `dry-run` / `failed` separately: a dry run is never counted as sent.

Live mode calls `GET {BHARATDATA_BASE_URL}/v1/datasets/daily-mandi-prices-agmarknet/rows?limit=50`
and `.../realtime-aqi-by-station/rows?limit=100`, then filters rows client-side.
Field names and `{rows: [...]}` / bare-array shapes are handled tolerantly. **Live mode has
only been exercised against stub `fetch` in tests, never against a real BharatData server.**

## Stored data and privacy

`src/store.js` keeps one JSON file (mode 0600, temp-file + rename writes). It holds, per caller
**phone number**: last intent/city/crop, call count, first/last call time, and a name only if Twilio
supplies `CallerName` (needs Twilio's paid Caller Name lookup; the app never asks callers for a name).
Also: bookings (number, slot, time, and whether the server was in `sample` or `live` mode) and a capped call log (500 turns; number, intent, outcome,
latency, data source, SMS status). No secrets, tokens, speech transcripts or message bodies are stored.

- A corrupt file is moved to `store.json.corrupt-<time>` and the store starts empty.
- If the file cannot be written, the app keeps working in memory (`/health` shows `storage: "memory"`); it retries the file on the next write.
- `data/` is git-ignored. On Render's free plan the disk is ephemeral, so memory and bookings reset on restart/redeploy.
- Phone numbers are real personal data once real people call: keep the file private, and think about consent before keeping it or texting callers.
- Logs (stdout) never contain a full number: only the last four digits. Security events (`rate_limited`, `auth_failed`, `signature_rejected`) also log the client IP address. Credentials, tokens, speech text and message bodies are never logged.
- The JSON store is **single-writer**: run one instance, or two processes will overwrite each other's updates (the file itself stays valid; see tests). It has no encryption at rest and no automatic retention or delete-on-request.
- Every answer or booking triggers one SMS when SMS is configured: a caller asking five questions gets five texts, and each costs money. Trial accounts can only text verified numbers.

## Security

Read this before exposing the server publicly. Report vulnerabilities as described in [SECURITY.md](SECURITY.md).

| Area | State today |
|---|---|
| **Twilio request signature** (`X-Twilio-Signature`) | **Implemented.** HMAC-SHA1 over `PUBLIC_BASE_URL + path + query` followed by the sorted POST parameters (name immediately followed by value), base64, compared timing-safely. Enforced on `/voice`, `/voice/respond` and `/voice/status` when `TWILIO_AUTH_TOKEN` **and** an explicit `PUBLIC_BASE_URL` are set. Mismatch or missing header: `403`, logged as `signature_rejected` (no signature or token in the log). **Not configured: requests are allowed and a `signature_validation_disabled` warning is logged at start-up and on the first webhook** (local dev only; do not deploy like that). |
| **Dashboard authentication** | **Implemented.** HTTP Basic with `DASHBOARD_USER` + `DASHBOARD_PASSWORD` on `/dashboard`, `/api/stats`, `/api/bookings.csv`; both fields compared timing-safely (hashed first, so lengths do not leak), `401` + `WWW-Authenticate`. **Not configured: open, with a `dashboard_auth_disabled` warning.** Only one variable set: `503` (fails closed). Basic auth sends the password on every request, so use HTTPS (Render provides it). One shared login, no roles. |
| **Rate limiting** | **Implemented.** Per-IP token buckets: webhook (default burst 120, 30/s) and dashboard/API (burst 60, 2/s), env-tunable, `429` + `Retry-After`. `/health` is exempt. In-memory and per process: with several instances each has its own buckets (a shared limit would need Redis: PLANNED). Set `TRUST_PROXY=1` behind one proxy, or every visitor shares the proxy's bucket. Not verified behind Render. |
| **Roles** | **Two, minimal and honest:** *public* (`/health`; `POST /api/demo/turn`, the SAMPLE-data text demo that writes nothing; webhooks, which still need a valid Twilio signature) and *admin* (the one shared dashboard login: read-only `/dashboard`, `/api/stats`, `/api/bookings.csv`). No sign-up, per-user accounts, role editing, write access or audit trail. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#roles); `test/e2e.test.js` checks the split against a real running server. |
| Body size | `64 KB` cap on every POST (`4 KB` on `POST /api/demo/turn`, which answers `400 body_too_large`), enforced from `Content-Length` and while streaming; `413`. Slow-body timeouts (15 s headers / 30 s request). |
| Secrets | Environment-only; non-enumerable on the config object; never logged (the logger also redacts any field *named* token/secret/password/authorization/key/signature/sid); none in the repo. |
| Logging | One JSON line per request on stdout (timestamp, route, status, intent, outcome, latencyMs, sample flag, language). Phone numbers masked to the last 4 digits; no bodies, speech text or headers. IP addresses appear only on security events. |
| Dashboard rendering | `textContent` only, nonce-based CSP, `frame-ancestors 'none'`; checked against a fake DOM. Error pages are escaped and carry the same kind of CSP. |
| Input handling | Call state in the URL is whitelisted (`sanitizeState`); caller-controlled text (speech, `From`, `CallerName`) is never stored or logged except the sanitised phone number and name; invalid UTF-8 and malformed forms are tolerated; hostile text from a data source is XML-escaped in TwiML. CSV cells are formula-injection safe. |
| Failure behaviour | A webhook error never reaches the caller as a crash: valid TwiML apology + hangup. Store, SMS and data failures are fenced. |
| Phone numbers | Masked in `/api/stats`, the CSV and the dashboard. Stored in full in the JSON file (mode 0600). |

**Honest limits.** All of this is verified by local tests only. The signature code reproduces the example worked in Twilio's
documentation (and the same value from `openssl`), but it has never validated a request that Twilio really sent: the
likely real-world snags are a `PUBLIC_BASE_URL` that differs from the URL configured in the Twilio console (scheme, host,
port or query string), or a proxy that rewrites the URL. A mismatch fails closed, which is safe but means calls break until
fixed. Also not covered: brute-force lockout beyond the rate limit, per-user accounts, audit trails, encryption at rest, data
retention/deletion, and anything about the hosting platform itself.

## Deploy (server deployed 30 Dec 2026; phone number not connected)

`Dockerfile`: `node:20-alpine`, runs as the non-root `node` user, reads `PORT`, store at `/app/data/store.json`.
`render.yaml`: free web service from that Dockerfile, health check `/health`, every env var listed with `sync: false` (no values in the repo).

```sh
docker build -t bharat-voice-sahayak .            # untested on the dev machine: no Docker here
docker run --rm -p 3000:3000 bharat-voice-sahayak
```

Free-plan caveats: the service sleeps when idle and its first response after sleeping is slow
(Twilio's webhook timeout is short, 15 seconds by default), so wake it (open `/health`) right before any demo or test call.

## Production stack: IMPLEMENTED vs PLANNED

This section exists so nobody reads a buzzword as a claim. A service is called **integrated** only if code talks to it and
that was run against the real thing. **Nothing below the first row has been run against a real service.**

| Layer | Today | Status | Trigger to move |
|---|---|---|---|
| Store: JSON file (`src/store.js`) | atomic writes, corrupt-file recovery, memory fallback, caps (500 turns, 500 bookings, 5000 callers), single process | **IMPLEMENTED** | - |
| Store interface (`src/storage/index.js`) | one method list both adapters satisfy, checked by tests | **IMPLEMENTED** | - |
| Postgres (e.g. Neon free tier) | adapter + schema written, parameterized SQL, tested with a **fake client**; activates only with `DATABASE_URL` **and** a `pg`-compatible driver, which this repo does not ship | **PLANNED** (stub) | real callers whose bookings must survive a redeploy (Render's free disk is ephemeral), or more than one instance |
| Redis (e.g. Upstash) | nothing | **PLANNED** | a second instance (shared rate limits), or repeated BharatData fetches worth caching |
| Background workers (SMS retry, reminders, data refresh, retention) | nothing; only in-request fire-and-forget (`track`). Design in [docs/WORKERS.md](docs/WORKERS.md); the SMS retry queue was deliberately **not** built (a retry can text the caller twice, and no real failure has been observed) | **PLANNED** (design only) | observed transient SMS failures; a person actually performing callbacks; measured data-lookup latency; real callers (retention) |
| Object storage (Cloudinary or Cloudflare R2) | nothing | **PLANNED**, only for call recordings/transcripts | the day a recording feature exists, with caller consent |
| CDN / static hosting | GitHub Pages serves `docs/` (the landing page) from its own CDN, live at https://devk-26.github.io/bharat-voice-sahayak/ | **IMPLEMENTED** (live) | - |
| Hosting (Render) | Deployed on Render's free tier on 30 Dec 2026 in SAMPLE mode, `/health` checked, no phone number connected (https://bharat-voice-sahayak.onrender.com). `Dockerfile` + `render.yaml` written. Runbook: [docs/OPERATIONS.md](docs/OPERATIONS.md) | **IMPLEMENTED** (free tier, SAMPLE mode, no calls yet) | a real number and calls; durable storage (the free disk is ephemeral) |

### Postgres upgrade path (Neon)

The server only uses the store through the interface: `getCaller, touchCaller, updateCaller, addBooking, listBookings,
logCall, updateCall, stats` (sync or async). `createStorage()` picks the adapter at start-up. Schema (idempotent, from
`src/storage/schema.js`; **never run against a real database**):

```sql
CREATE TABLE IF NOT EXISTS callers (
  phone TEXT PRIMARY KEY,              -- E.164, the memory key
  name TEXT NOT NULL DEFAULT '',       -- only if Twilio supplied CallerName
  call_count INTEGER NOT NULL DEFAULT 0 CHECK (call_count >= 0),
  first_call_at TIMESTAMPTZ, last_call_at TIMESTAMPTZ,
  last_intent TEXT NOT NULL DEFAULT '' CHECK (last_intent IN ('', 'mandi', 'aqi')),
  last_city TEXT NOT NULL DEFAULT '', last_crop TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY, ts TIMESTAMPTZ NOT NULL, phone TEXT NOT NULL DEFAULT '',
  slot TEXT NOT NULL CHECK (slot IN ('morning', 'afternoon', 'evening')),
  status TEXT NOT NULL DEFAULT 'requested',
  data_mode TEXT NOT NULL DEFAULT '' CHECK (data_mode IN ('', 'sample', 'live'))
);
CREATE INDEX IF NOT EXISTS bookings_ts_idx ON bookings (ts DESC);
CREATE TABLE IF NOT EXISTS calls (            -- one row per logged turn, same shape as the JSON call log
  id TEXT PRIMARY KEY, ts TIMESTAMPTZ NOT NULL, phone TEXT NOT NULL DEFAULT '',
  intent TEXT NOT NULL, outcome TEXT NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  data_source TEXT CHECK (data_source IN ('sample', 'live')),
  crop TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
  sms TEXT CHECK (sms IN ('sent', 'not_configured', 'failed'))
);
CREATE INDEX IF NOT EXISTS calls_ts_idx ON calls (ts DESC);
```

Design notes: three tables mirror the three JSON collections; the CHECK constraints repeat the sanitizers so a bad write
fails in the database too; `touchCaller` is one statement (a data-modifying CTE) so "previous record" and "increment" are
atomic across instances; there is no foreign key because a call or booking can come from an unknown number (`phone = ''`).
Open design choices, not decided: hash the phone key (keyed HMAC) so a leaked table is not a list of numbers, and a retention
job that deletes old `calls` rows.

To try it you would add a driver yourself (for example `pg`, or Neon's serverless driver wrapped to expose `query(text,
params)`), set `DATABASE_URL`, and watch the start-up log for `storage_fallback` (means it did **not** activate). Adding a
driver ends the "zero npm dependencies" property for that deployment, so it is a deliberate step, not a default.

### Redis (Upstash): where it would help

Only when there is more than one instance: the per-IP rate limiter is in-process, so N instances allow N times the
limit; a shared token bucket in Redis fixes that. A short-TTL cache of BharatData rows would cut repeated upstream calls
(and keep the data date visible). It would **not** be used for call state: that already rides in the action URL.

### Recordings and transcripts (Cloudinary or R2): only if the feature exists

There is no recording today and no plan to record without consent. If a feature ever needs it: Twilio records (`<Record>`
or call recording) and posts a recording-status callback; the server fetches the file and writes it to object storage under
a random key; the `calls` row stores that key, never a public URL; access is by short-lived signed URL; a retention job
deletes old objects; callers are told at the start of the call. R2 is plain S3-compatible storage; Cloudinary is aimed at
media delivery and transformation, which a private audio archive does not need, so R2 is the default guess. Prices have not
been compared and neither has been tried.

### CDN

The landing page (`docs/index.html`) is static and self-contained, and GitHub Pages serves it from its CDN. The dashboard and `/api/*` are authenticated and `Cache-Control: no-store`: they are deliberately **not** cacheable
and would not benefit from a CDN.

## Twilio console steps still to do

None of this has been done. The ordered, deploy-day version of these steps is [docs/FIRST-CALL-CHECKLIST.md](docs/FIRST-CALL-CHECKLIST.md).

1. Buy or claim a voice-capable Twilio phone number (trial accounts can use their verified/trial number).
2. Make this server reachable over **public HTTPS** (Render, or a tunnel such as ngrok/cloudflared for dev), and set `PUBLIC_BASE_URL` to that URL.
3. In the number's configuration, set **"A call comes in"** to Webhook, `POST`, `PUBLIC_BASE_URL/voice`.
4. Set the **status callback** to `POST` `PUBLIC_BASE_URL/voice/status` (it only logs `CallStatus`).
5. For SMS: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`. Trial accounts only text verified numbers, and prefix a trial notice.
6. Trial accounts only call/receive from verified numbers, and play a trial message first.
7. This build uses classic TwiML `<Gather>`, which works on any account tier. Conversation Relay was researched and is not used; the reasoning and a migration plan (nothing built) are in [docs/CONVERSATION-RELAY.md](docs/CONVERSATION-RELAY.md).
8. Before going public: set `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` (exactly the URL configured in the console) so signature validation is on, set `DASHBOARD_USER`/`DASHBOARD_PASSWORD`, and on Render set `TRUST_PROXY=1`. Then make one real test call and check that `/voice` is **not** answered with 403: that is the first real test of the signature code. If it is, compare `PUBLIC_BASE_URL` with the console URL character by character.

## What is and is not verified

Verified by `npm test` (automated; no network, no credentials):

- conversation flows (mandi, AQI, booking, returning-caller shortcut, retries, Devanagari/Hinglish parsing), TwiML output including `hints`/`bargeIn`;
- store: persistence across instances, corrupt-file recovery, unwritable-path fallback, sanitizing, caps (including the caller cap), masking;
- SMS: dry run, the signature gate (no `PUBLIC_BASE_URL` = not sent with a reported reason; both set or `ALLOW_UNSIGNED_SMS=1` = sends, **mocked** `fetch`), Twilio request shape with a **mocked** `fetch`, HTTP/network/timeout failure, SAMPLE label and date in summaries, no secrets in logs/results;
- server: webhooks, `From` handling, SMS never blocks the TwiML reply, store/SMS/data failure never breaks a call, oversized bodies (413), 404/500 handling (JSON, HTML and TwiML variants), `/health`, `/api/stats`, `/api/bookings.csv`, `/dashboard` (CSP, no external assets, XSS-safe rendering checked against a fake DOM, landmark/ARIA/focus checks on the markup);
- security: signature validation (documentation vector, tampering, missing header, disabled mode), Basic auth (every branch incl. misconfigured), rate limits (per IP, refill, `/health` exempt, proxy handling), log hygiene (no full numbers or secrets in any log line);
- edge/load: 50 parallel callers against an in-memory and a file store, concurrent store writers, malformed and invalid-UTF-8 bodies, oversize bodies, hostile strings in TwiML/SMS/stats/logs/CSV;
- languages: key completeness across hinglish/hindi/english, switching by key and by speech, end-to-end Hindi and English calls (text only);
- storage: the interface contract, the Postgres adapter against a **fake client** (parameterized SQL, row mapping, fallbacks), and that the server runs on an async store;
- end to end (`test/e2e.test.js`): the real `node src/server.js` process on an ephemeral port with a file store, a full call over HTTP with signed webhooks (greeting, mandi, AQI, booking, goodbye), TwiML structure checked by a small in-repo validator, SAMPLE labels, SMS counted as dry run, stats/CSV/dashboard/health, a real restart, the admin/public split, clean SIGTERM, and no secret or full number on stdout;
- browser text demo (`test/demo.test.js`): greeting, SAMPLE mandi and AQI answers with date and source, a booking that persists nothing and sends no SMS, session continuity, TTL expiry and the session cap, input validation, no typed text in logs, the API rate-limit bucket, CORS;
- demo seeder: labelled rows only, idempotent, `--reset`/`--clear` leave real rows untouched, corrupt files refused, and the real server serves a seeded file;
- docs: the README and ARCHITECTURE diagrams are identical, planned services are never labelled implemented, SEO tags and JSON-LD claim no ratings or users, every log event named in the runbook exists in the code.

Also checked by hand: starting `npm start` with a temp `STORE_PATH`, driving it with `curl`, restarting it and seeing the returning-caller greeting.

**Not verified:** any real Twilio call (including whether Twilio's real signature matches ours, and en-IN/hi-IN speech and voice quality for the new languages); any real Postgres, Neon, Redis, Cloudinary or R2 service (none is integrated); behaviour behind Render's proxy; Twilio's hi-IN speech recognition with Hinglish/Devanagari input, and
whether `hints` help; text-to-speech quality; a real SMS (the REST request shape is checked against the
documented API, not against Twilio); BharatData live mode; the dashboard in a real browser (only its script against a fake DOM, plus static checks for external assets and `innerHTML`);
the browser text demo against the deployed Render host (it has only been run against a local server) and its "waking the server" timeout against a real cold start; the landing page on real devices and in browsers other than headless Chromium (it was reviewed there as screenshots plus a scripted click-through of the demo; contrast, structure, drift and external-asset checks run in `npm test`);
`docker build` and `render.yaml` (neither has been run on the dev machine); whether Twilio accepts the TwiML (the in-repo validator checks structure, not Twilio's rules); the SEO tags in any crawler, social-card preview or rich-results tool; the runbook's incident steps (no incident has ever happened) and Render-specific advice (read, not operated).

## Tests

```sh
npm test
```

325 tests across 29 files using the built-in `node:test` runner; no network, no credentials. Some tests listen on a loopback port or start the real server process (`test/e2e.test.js`, `test/process.test.js`, `test/seed.test.js`), and the store and seed tests write only under the OS temp directory. There is no Playwright or other browser test: that would add dependencies, and the browser pages are covered by fake-DOM tests only.
(Update the badge at the top of this file if the count changes.)

## Roadmap

1. **Public phone line.** Deploy, connect a Twilio number, run the first real test calls; confirm request-signature validation against a real Twilio request; tune the Hindi voice and speech recognition.
2. **Live open data.** Point `DATA_MODE=live` at BharatData and fix any field-name mismatches; speak the source and date on every answer.
3. **Demo video and write-up.** Recorded from real calls ([DEMO-SCRIPT.md](DEMO-SCRIPT.md), [DEVPOST.md](DEVPOST.md)).
4. **Real callbacks.** A follow-up process behind the booking feature.
5. **Reach.** District/state-level fallbacks, more crops, mandis and cities, more languages (Marathi, Punjabi), Conversation Relay where the account allows it, a live Postgres store, Redis-backed shared rate limits, consented call recording, and measuring recognition accuracy on real calls.

## Contributing

Issues and pull requests are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md). The ground rules in short:
keep zero npm dependencies, keep `npm test` green, and never add a made-up price/AQI without the SAMPLE label.
Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). See [CHANGELOG.md](CHANGELOG.md) for what changed and when.

## License

MIT, see `LICENSE`. Not affiliated with or endorsed by Twilio.
