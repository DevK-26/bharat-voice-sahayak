# Bharat Voice Sahayak

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)](package.json)
[![Tests: 280 passing (local run)](https://img.shields.io/badge/tests-280%20passing%20(local%20run)-brightgreen)](#tests)
[![Dependencies: 0](https://img.shields.io/badge/npm%20dependencies-0-success)](package.json)
[![Status: prototype](https://img.shields.io/badge/status-prototype-orange)](#honest-status)
[![Data: SAMPLE](https://img.shields.io/badge/demo%20data-SAMPLE%20(not%20real)-yellow)](#-sample-data-warning)

<!-- Test-count badge is static: update it when the count changes (see Tests). Replace it with a CI badge
     once the repository is published and .github/workflows/ci.yml has been added. -->

A Hindi/Hinglish **phone agent** for people who cannot use apps. A caller asks for
**mandi (crop market) prices** or a **city's AQI**, or **books a callback slot**. The agent
speaks the answer from BharatData government open data, including the data date and the
source, remembers returning callers, and can text a short summary.

Built for the Twilio Voice AI Hackathon (deadline 26 Jan 2027, internal submit 24 Jan 2027).

## Links

| | |
|---|---|
| Landing page + simulated call (`docs/index.html`) | https://devk-26.github.io/bharat-voice-sahayak/ |
| Source code | https://github.com/DevK-26/bharat-voice-sahayak |
| Live dashboard (`/dashboard`) | `[TODO: only once deployed. Set DASHBOARD_USER and DASHBOARD_PASSWORD first, see Security]` |
| Demo video | `[TODO: not recorded yet]` |
| Phone number to call | `[TODO: none yet. A Twilio trial number can only be called from verified numbers]` |
| Architecture (diagram, implemented-vs-planned, roles) | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Operations runbook (deploy, env, logs, backup, uptime, incidents) | [docs/OPERATIONS.md](docs/OPERATIONS.md) |
| Background-work design (all PLANNED) | [docs/WORKERS.md](docs/WORKERS.md) |
| Security policy and known gaps | [SECURITY.md](SECURITY.md) |
| Launch plan (first users, accounts, checklist) | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md) |

## Honest status

> **Prototype. Feature-complete locally. NOT deployed. NOT tested on a real phone call.**

- Everything has only been exercised by automated tests (local loopback server, stub `fetch`, in-memory or temp-dir stores) and `curl`.
- **No** real Twilio call or SMS has been made; the Dockerfile and `render.yaml` have **not** been built or run; **live BharatData has never been queried**.
- **No** latency, accuracy or user numbers exist, so none are claimed anywhere in this repo.
- Phase 4 hardening is **implemented and unit/integration-tested locally**: Twilio signature validation, dashboard login, rate limiting, structured logs, three spoken languages, CSV export, analytics. None of it has met real Twilio traffic: the signature check, for example, is verified against a documentation example and my own signed requests, **not** against a request that Twilio actually sent.
- Phase 5 adds an **end-to-end smoke suite** that starts the real `node src/server.js` process and drives a whole call over HTTP, a **demo-data seeder**, SEO tags for the landing page, and the ops/architecture/worker docs. All of it is local too: the e2e suite proves the pieces work together on this machine, not that Twilio, Render or a browser agree.
- **PLANNED, not built:** a live Postgres connection (an adapter stub exists, tested with a fake client only), Redis, object storage for recordings, background workers (design note only), a published CDN-served landing page. See [Architecture](#architecture) and [Production stack](#production-stack-implemented-vs-planned).

Details: [What is and is not verified](#what-is-and-is-not-verified).

## ⚠️ SAMPLE data warning

By default (`DATA_MODE=sample`) every price and AQI value comes from
`src/data/sample-data.js`. **Those numbers are made up for demos. They are not
real prices or real AQI.** The agent says so aloud ("yeh SAMPLE data hai, sirf
demo ke liye"), results carry `isSample: true`, and the source label is
`SAMPLE data (demo only)`. The same label appears in the **SMS summary**
(`[SAMPLE DATA - sirf demo ke liye, asli bhaav/AQI nahi hai]`), on the **dashboard**
(a SAMPLE banner, SAMPLE tags on rows and a separate sample-vs-live counter) and in the
**simulated call on the landing page**.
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
| **End-to-end smoke suite** | `test/e2e.test.js` starts the real server process on an ephemeral port and runs greeting, mandi, AQI, booking, SMS dry run, stats, CSV, dashboard, health, restart and the admin/public split over HTTP, checking TwiML structure and SAMPLE labels. Zero dependencies (`node:test` + `fetch`). | Passes locally; **no real Twilio, browser or deployed host** |
| **Demo data** | `npm run seed` (`scripts/seed-demo.js`): "Demo Caller N" rows, SAMPLE answers and bookings; `--reset` / `--clear` touch demo rows only. | Tested locally; not a measurement of anything |
| **Deploy prep** | `Dockerfile` (node:20-alpine, non-root), `render.yaml`. | **Not built or run** |
| **Landing page** | `docs/index.html`: single offline page with architecture diagram and a simulated call (SAMPLE data). | Script run against a fake DOM, not a real browser |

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
    Pages["Landing page docs/index.html on GitHub Pages CDN<br/>PLANNED: page built, not published"] -.-> Browser
    Render["Render web service<br/>PLANNED: render.yaml written, not deployed"] -.- server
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

`docs/index.html` is a single self-contained page (inline CSS and JS, no external assets, works offline,
light/dark aware, mobile responsive). It includes an architecture diagram and an interactive **simulated**
call using SAMPLE data. Open the file directly in a browser to preview it.

To publish: push the repo, then GitHub **Settings → Pages → Build and deployment → Deploy from a branch →
`main` / `/docs`**. Then fill the landing-page link in the Links table above. (Not done yet.)

**SEO (prepared, not live):** `docs/index.html` has a meta description, Open Graph / Twitter card tags and JSON-LD
`SoftwareApplication` data whose status reads "Prototype (not deployed; not tested on a real phone call)": no rating,
review, user count, price or download link, because none exists. Everything that needs the real address is a `[TODO]` on
purpose: the canonical link and `og:url` are commented out, `docs/robots.txt` and `docs/sitemap.xml` contain
`[TODO-DOMAIN]`, and there is no `og:image` (no real image exists yet). The steps to finish it are in
[docs/OPERATIONS.md](docs/OPERATIONS.md#9-publish-the-landing-page-docs). No crawler, social-card preview or rich-results tool has been run against it.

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
| **Roles** | **Two, minimal and honest:** *public* (`/health`; webhooks, which still need a valid Twilio signature) and *admin* (the one shared dashboard login: read-only `/dashboard`, `/api/stats`, `/api/bookings.csv`). No sign-up, per-user accounts, role editing, write access or audit trail. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#roles); `test/e2e.test.js` checks the split against a real running server. |
| Body size | `64 KB` cap on every POST, enforced from `Content-Length` and while streaming; `413`. Slow-body timeouts (15 s headers / 30 s request). |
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

## Deploy (not done yet)

`Dockerfile`: `node:20-alpine`, runs as the non-root `node` user, reads `PORT`, store at `/app/data/store.json`.
`render.yaml`: free web service from that Dockerfile, health check `/health`, every env var listed with `sync: false` (no values in the repo).

```sh
docker build -t bharat-voice-sahayak .            # untested: no Docker on the dev machine
docker run --rm -p 3000:3000 bharat-voice-sahayak
```

Free-plan caveats: the service sleeps when idle and its first response after sleeping is slow
(Twilio gives up on a slow webhook), so wake it (open `/health`) right before any demo or test call.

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
| CDN | GitHub Pages serves `docs/` from its own CDN **once published**; not published yet | **PLANNED** | publishing the landing page |
| Hosting (Render) | `Dockerfile` + `render.yaml` written, never built or deployed. Runbook: [docs/OPERATIONS.md](docs/OPERATIONS.md) | **PLANNED** | after 10 Jan |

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
media delivery and transformation, which a private audio archive does not need, so R2 is my default guess. I have not
compared prices or tried either.

### CDN

The landing page (`docs/index.html`) is static and self-contained, so GitHub Pages can serve it from its CDN once it is
published. The dashboard and `/api/*` are authenticated and `Cache-Control: no-store`: they are deliberately **not** cacheable
and would not benefit from a CDN.

## Twilio console steps still to do

None of this has been done.

1. Buy or claim a voice-capable Twilio phone number (trial accounts can use their verified/trial number).
2. Make this server reachable over **public HTTPS** (Render, or a tunnel such as ngrok/cloudflared for dev), and set `PUBLIC_BASE_URL` to that URL.
3. In the number's configuration, set **"A call comes in"** to Webhook, `POST`, `PUBLIC_BASE_URL/voice`.
4. Set the **status callback** to `POST` `PUBLIC_BASE_URL/voice/status` (it only logs `CallStatus`).
5. For SMS: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`. Trial accounts only text verified numbers, and prefix a trial notice.
6. Trial accounts only call/receive from verified numbers, and play a trial message first.
7. **Conversation Relay is not available on trial accounts.** The $25 promo credit and identity verification are still pending, so this classic TwiML `<Gather>` path is the trial-compatible approach.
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
- demo seeder: labelled rows only, idempotent, `--reset`/`--clear` leave real rows untouched, corrupt files refused, and the real server serves a seeded file;
- docs: the README and ARCHITECTURE diagrams are identical, planned services are never labelled implemented, SEO tags and JSON-LD claim no ratings or users, every log event named in the runbook exists in the code.

Also checked by hand: starting `npm start` with a temp `STORE_PATH`, driving it with `curl`, restarting it and seeing the returning-caller greeting.

**Not verified:** any real Twilio call (including whether Twilio's real signature matches ours, and en-IN/hi-IN speech and voice quality for the new languages); any real Postgres, Neon, Redis, Cloudinary or R2 service (none is integrated); behaviour behind Render's proxy; Twilio's hi-IN speech recognition with Hinglish/Devanagari input, and
whether `hints` help; text-to-speech quality; a real SMS (the REST request shape is checked against my
reading of the API, not against Twilio); BharatData live mode; the dashboard and the landing page in a real browser
(only their scripts against a fake DOM, plus static checks for external assets and `innerHTML`);
`docker build` and `render.yaml` (neither has been run); whether Twilio accepts the TwiML (the in-repo validator checks structure, not Twilio's rules); the SEO tags in any crawler, social-card preview or rich-results tool; the runbook's incident steps (no incident has ever happened) and Render-specific advice (read, not operated).

## Tests

```sh
npm test
```

280 tests across 26 files using the built-in `node:test` runner; no network, no credentials. Some tests listen on a loopback port or start the real server process (`test/e2e.test.js`, `test/process.test.js`, `test/seed.test.js`), and the store and seed tests write only under the OS temp directory. There is no Playwright or other browser test: that would add dependencies, and the browser pages are covered by fake-DOM tests only.
(Update the badge at the top of this file if the count changes.)

## Roadmap

- **Now to 10 Jan 2027 (end-term exams):** nothing beyond this unless time is spare.
- **After 10 Jan:** deploy, Twilio number, first real test calls; point `DATA_MODE=live` at a real BharatData instance and fix field-name mismatches; tune the Hindi voice and speech recognition.
- **Mid-Jan:** confirm signature validation against a real Twilio request; consider Conversation Relay if the account is upgraded; more crops/cities.
- **24 Jan 2027:** internal submit (demo recording, write-up: drafts in `DEVPOST.md` and `DEMO-SCRIPT.md`).
- **26 Jan 2027:** hackathon deadline.
- **Later ideas:** a real callback process, district/state-level fallbacks, more languages (Marathi, Punjabi), a live Postgres store, Redis-backed shared rate limits, consented call recording, measuring recognition accuracy on real calls.

## Contributing

Issues and pull requests are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md). The ground rules in short:
keep zero npm dependencies, keep `npm test` green, and never add a made-up price/AQI without the SAMPLE label.
Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). See [CHANGELOG.md](CHANGELOG.md) for what changed and when.

## Author

Built by Khushi (B.Tech CSE; BS Data Science at IIT Madras) as a solo project.

## License

MIT, see `LICENSE`. Copyright (c) Khushi. Built for the Twilio Voice AI Hackathon; not affiliated with or endorsed by Twilio.
