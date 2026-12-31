# Architecture

**Status: pre-release. Deployed on Render's free tier in SAMPLE mode (30 Dec 2026). No phone number connected. Not yet exercised on a live phone call.** This page consolidates the architecture diagram, the
request flow, the data model and an implemented-versus-planned table in one place. It does not add claims: the README is
the status of record, and `test/docs.test.js` checks that the diagram below is **identical** to the README's and that no
planned service is ever labelled implemented.

**IMPLEMENTED** = code exists and is covered by the local test suite (this does *not* mean it has run against the real outside
service). **PLANNED** = documented intent only, or a stub with no live service behind it.

## Diagram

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

## One call, end to end

1. Twilio `POST /voice` (form body, `X-Twilio-Signature`). The edge checks, in order: route, per-IP rate limit, 64 KB body cap, signature (when enforced).
2. `src/conversation.js` (pure: no I/O) turns the state + what the caller said/pressed into a reply, the next state and an `event` (intent, outcome, data source, what to remember, SMS payload, booking).
3. `src/twiml.js` renders `<Say>` + `<Gather>` (or `<Say>` + `<Hangup/>`). **The reply is sent first.**
4. Only then does `src/server.js` act on the `event`: call log, caller memory, booking, SMS. Each side effect is fenced (`safely` / `track`): a store or SMS failure is logged and never reaches the caller.
5. The next webhook arrives at `/voice/respond?step=...&intent=...&crop=...&city=...&retries=...&lang=...`. **Call state travels in that query string**, validated by `sanitizeState` on every turn. The store is not used for in-call state, so any instance can serve any turn.

Steps of the conversation: `start` → `await_intent` (or `await_shortcut` for a returning caller) → `await_crop_city` / `await_city` / `await_slot` → answer → `await_intent` again, or `done`. After two retries on unrecognised input the call ends politely.

## Data model (JSON store)

| Collection | Holds | Cap |
|---|---|---|
| callers | per phone number: last intent/city/crop, call count, first/last call time, a name only if Twilio supplied one | 5,000 (least recent dropped) |
| bookings | slot (morning / afternoon / evening), time, number, `status: requested`, whether the server was in `sample` or `live` mode | 500 |
| calls | one row per logged turn: intent, outcome, server-side latency, data source, SMS status | 500 |

No secrets, speech transcripts or message bodies are stored. A booking is a *request*: nothing in this app phones anyone back.
The Postgres adapter and schema (`src/storage/`) mirror these three collections; they are PLANNED (see below).

## Implemented vs planned

| Layer | Today | Status | Evidence / what is missing |
|---|---|---|---|
| Web server | `node:http`, zero npm dependencies | **IMPLEMENTED** | Local tests, plus a real-process e2e suite (`test/e2e.test.js`) |
| Voice flow | TwiML `<Gather>` speech + keypad, hinglish / hindi / english | **IMPLEMENTED** (text and flow) | Never met a real call; real hi-IN/en-IN recognition and voice quality unverified |
| Edge protections | Twilio signature, dashboard Basic auth, per-IP rate limit, body cap | **IMPLEMENTED** | Local tests only. Signature never checked against a request Twilio really sent |
| Logging | One JSON line per request on stdout, masked numbers | **IMPLEMENTED** | No shipping, retention or alerting |
| Database | JSON file (`src/store.js`): atomic writes, corrupt-file recovery, memory fallback, caps | **IMPLEMENTED** | Single process, single writer; ephemeral on Render free |
| Database (relational) | Postgres adapter + schema, e.g. on Neon | **PLANNED** (stub) | Fake-client tests only; no driver shipped; never run against a real database |
| Cache | none | **PLANNED** (Redis, e.g. Upstash) | Nothing exists. Would matter at 2+ instances (shared rate limits) or to cache upstream rows |
| Object storage | none | **PLANNED** (R2 or Cloudinary) | Only if call recording is ever added, with consent. There is no recording feature |
| Background workers | none; the only async work is in-request fire-and-forget (`track`) | **PLANNED** (design only) | See [WORKERS.md](WORKERS.md). No queue, no scheduler, no retry |
| SMS | Twilio REST via `fetch`; dry run unless all three Twilio values are set | **IMPLEMENTED** (mock-tested) | No real SMS ever sent; no retry on failure |
| Data source | BharatData client with timeout; labelled SAMPLE fallback | **IMPLEMENTED** (stub-tested) | Live BharatData never queried |
| Dashboard / API / CSV | `/dashboard`, `/api/stats`, `/api/bookings.csv`, one shared login | **IMPLEMENTED** | Fake-DOM tests, never a real browser |
| Browser text demo | `POST /api/demo/turn` (public, API rate limiter, CORS for the landing page) runs the same `handleTurn()` as `/voice` on typed text; sessions are in memory only (10 min idle TTL, 500 cap), nothing is written to the store, no SMS is sent, input and body size are capped | **IMPLEMENTED** (needs this version deployed to Render; the free instance sleeps, so the first reply can take up to a minute) | A text simulation, not a call: no voice, no speech recognition, no real number. Tested locally and in headless Chromium at 360 px against a local server; not yet run against the deployed host |
| Roles | admin (dashboard login) vs public; see [Roles](#roles) | **IMPLEMENTED** (minimal) | One shared login: no users, no per-user audit |
| Tests / CI | `npm test` (node:test) incl. real-process e2e; `.github/workflows/ci.yml` | **IMPLEMENTED** (tests) / **PLANNED** (CI) | The CI workflow is written; whether it has run on GitHub has not been checked from this checkout |
| Hosting | `Dockerfile` + `render.yaml`; deployed on Render's free tier at https://bharat-voice-sahayak.onrender.com | **IMPLEMENTED** (free tier, SAMPLE mode, deployed 30 Dec 2026) | `/health` checked. No phone number is connected and no real call has happened. The free instance sleeps when idle, and its disk is ephemeral |
| CDN / landing page | `docs/index.html` (+ `robots.txt`, `sitemap.xml`) on GitHub Pages, published from `main` / `/docs` at https://devk-26.github.io/bharat-voice-sahayak/ | **IMPLEMENTED** (live on GitHub Pages) | Static page only. Canonical link, `og:url` and sitemap carry that address. No crawler, social-card preview or rich-results tool has been run against it, and `robots.txt` is ignored under a project path |
| Monitoring | `/health` endpoint | **IMPLEMENTED** (endpoint) / **PLANNED** (monitor) | No external uptime monitor exists; no uptime figure is claimed |

## Roles

There are two, and only two, because that is all the product needs:

| Role | How you become one | Can use |
|---|---|---|
| **Public** | Nothing. Anyone who can reach the server | `GET/HEAD /health`. `POST /api/demo/turn`, the browser text demo (SAMPLE data, nothing stored, no SMS). Webhooks `POST /voice*` are reachable by anyone but accepted only with a valid Twilio signature (when enforced) |
| **Admin** | The shared HTTP Basic login (`DASHBOARD_USER` + `DASHBOARD_PASSWORD`) | `GET /dashboard`, `GET /api/stats`, `GET /api/bookings.csv` (read-only) |

There is no sign-up, no per-user accounts, no role editing, no write access through the dashboard and no audit trail:
one shared secret, compared in constant time. If neither variable is set the "admin" routes are open to everyone (a warning
is logged), and if only one is set they answer `503`. The roles are checked by `test/e2e.test.js` against a real running server.

## Deliberately not built

This is a focused solo product, so some things a team-scale stack would have are left out on purpose, not forgotten:
npm workspaces/monorepo layout, an ORM, a browser-automation e2e framework (the e2e suite uses `node:test` + `fetch` against the
real process instead, keeping zero dependencies), a job queue, multi-tenant accounts and a fine-grained permission system.
Each would add moving parts with no user or traffic yet to justify them; the triggers for adding the planned ones are in the
README's "Production stack" section.
