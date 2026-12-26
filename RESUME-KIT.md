# Resume kit: Bharat Voice Sahayak

Drafts for Khushi. **Nothing here has been posted or published.** Every claim below is something the repo can back up
today. Items that are not true yet are in `[brackets]` and must stay out until they are.

## Read first: what you may and may not say

**True today (verifiable in the repo):**
- Solo project: a Hindi/Hinglish phone agent on Twilio Voice (TwiML `<Gather>`, speech + keypad) in Node.js with **zero npm dependencies**.
- Mandi price / city AQI / callback booking flows, caller memory, SMS summary (dry run unless configured), dashboard.
- Phase 4 hardening, **tested locally only**: Twilio signature validation, dashboard login, per-IP rate limits, structured JSON logs with masked numbers, Hinglish/Hindi/English spoken strings, CSV export, analytics, a storage interface with a Postgres adapter **stub** (fake-client tests only).
- **280 automated tests** (`npm test`, built-in `node:test`), passing on the dev machine.
- Every demo value is labelled **SAMPLE** (spoken, SMS, dashboard, landing page). Results carry `isSample`.

**Not true yet. Do not claim:**
- Deployed, live, or "callable" (no number, no hosting). No real phone call or SMS has ever been made.
- Live BharatData integration "working" (written and stub-tested only).
- Any **users, callers, accuracy, latency, uptime or cost** figure. None exist. Never write one.
- That Twilio signature validation "works with Twilio": it matches a documentation example and my own signed requests, not a request Twilio sent.
- That it uses Postgres, Redis, Cloudinary/R2 or a CDN. Only the JSON store is real; the rest is PLANNED (see README, "Production stack").
- A hackathon result (the deadline is 26 Jan 2027; internal submit 24 Jan 2027).
- That it uses an LLM or a trained model. It does not (see Q7 and the ML/GenAI bullets).

**Upgrade the bullets only after these happen** (each unlocks specific wording, see the "after it is live" lines):
1. A live number + deployed server + one real recorded call.
2. A demo video link.
3. A hackathon result.

## Code.SCRIET: exact scope (correction, keep it exactly like this)

The Code.SCRIET portal/playground is **not** Khushi's solo build. She contributed as **Platform Lead**: the in-browser
code playground, the club recruitment portal, UI design and some other parts. She has **no domain or database access**.
Never present it, or its 550+ users, as her solo project, in this kit, a portfolio or any doc.

Approved wording:

> **Platform Lead, Code.SCRIET**: contributed to the in-browser code playground and recruitment portal (UI design and
> feature development) for a club platform serving 550+ students.

Put it under **Experience / Leadership**, not under **Projects**, and never in a ranked list of solo projects. Do not
attach the 550+ figure to any sentence where "I built" or "my" is the subject.

## Portfolio ordering (solo projects)

Order follows how strong the proof is, not how big the project is:

| Rank | Project | Why this rank | What it needs to climb |
|---|---|---|---|
| 1 | **CSV Doctor** (flagship) | A deployed, usable thing is proof by itself. | Keep it deployed. |
| 2 | **Bharat Voice Sahayak** (solo) | Substantial and well-tested, but nothing is live yet. | A live number, a demo video, the hackathon result. |
| 3 | **BharatData** (solo) | Needs a live deploy and a real API key before it can be shown. | Live deploy + real API key. |

Code.SCRIET goes in the Experience section, with the approved wording above. Never invent users or metrics for a
project that is not deployed.

---

## 1. Resume bullets (pick one angle per resume; keep it to 2 bullets max for this project)

Header line for the project entry:
**Bharat Voice Sahayak** | Node.js, Twilio Voice/SMS, TwiML | solo project, hackathon prototype | `[repo link]`

### A. Backend / systems angle

- Built a Hindi/Hinglish phone agent on Twilio Voice webhooks in Node.js with zero npm dependencies: stateless call flow (state carried in action-URL query params), a pure conversation module, and fenced-off side effects so store, SMS or data failures never interrupt a call; covered by 280 automated tests.
- Designed graceful degradation across layers (live data → labelled sample data, disk store → in-memory, SMS failure → call unaffected) and a JSON store with atomic writes, corrupt-file recovery and masked phone numbers.

Short form: *Built a zero-dependency Node.js Twilio Voice webhook with stateless call state, failure-isolated side effects and 280 automated tests.*

### B. Data / open-data angle

- Built a voice interface to government open data (mandi prices, city AQI via the BharatData API) where every spoken answer carries its **data date and source**, demo values are explicitly labelled SAMPLE end-to-end (voice, SMS, dashboard), and a missing record yields "not found" with no number rather than a guess.
- Added a call log and analytics dashboard (outcomes, sample-vs-live answer counts, per-turn server processing time, masked numbers) with XSS-safe rendering and a nonce-based CSP.

Short form: *Turned open mandi-price and AQI data into a phone-call interface with provenance (date + source) on every answer and a strict never-invent-data rule.*

### C. ML / GenAI / voice-AI angle

(This project is **rule-based by design**: speech recognition is Twilio's, and there is no LLM. Do not imply otherwise.)

- Built the language layer of a Hindi/Hinglish voice agent: intent, crop, city and slot extraction over Roman and Devanagari speech-recognition output (synonym tables, nukta/chandrabindu normalisation, recognition `hints`, three spoken languages), with deterministic, testable behaviour and bounded retries before a graceful hang-up.
- Enforced grounded answers in a voice AI pipeline: results carry an `isSample` flag that drives spoken disclaimers, SMS and dashboard labels, and the agent declines to answer rather than fabricate.

Short form: *Built a grounded, rule-based Hindi/Hinglish voice agent on Twilio with Devanagari/Roman input handling and a refuse-rather-than-invent policy.*

### After it is live (use only once each is true)

- Live number: replace `[repo link]` with *"Live demo number: `[number]` (verified callers only)"* only if that is the truth.
- Real calls: *"Validated on `[N]` real test calls"* only with the real N you personally ran, and only the findings you observed.
- Hackathon: *"Submitted to the Twilio Voice AI Hackathon"* after you submit; a placement only after it is announced.

---

## 2. Project descriptions

**One line**
> A Hindi/Hinglish phone agent that answers mandi-price and city-AQI questions from open data, with date and source, and books callbacks, built on Twilio Voice with zero npm dependencies (prototype; demo data is labelled SAMPLE).

**Three lines**
> Bharat Voice Sahayak lets someone with any phone call a number, say "Meerut mein gehun ka bhaav" or "Delhi ka AQI" (or press keys), and hear the answer in Hinglish with its data date and source. It also books callback slots, remembers returning callers, texts a short summary and exposes a dashboard.
> Built solo in Node.js on Twilio TwiML webhooks with no npm dependencies: stateless call state, a pure conversation module, failure-isolated side effects and 280 automated tests.
> Status: local prototype for the Twilio Voice AI Hackathon; all demo prices/AQI are SAMPLE data, and it has not yet been tested on a real phone call.

---

## 3. Interview Q&A (honest answers)

**Q1. Why TwiML `<Gather>` and not Conversation Relay?**
Two reasons, one practical and one design. Practical: my Twilio account is a trial, where Conversation Relay isn't available, and the credit and identity verification that would change that are still pending. Design: the questions here are narrow (a crop and a city, or a number), so speech-or-keypad `<Gather>` with recognition `hints` is enough, and the keypad fallback means a misheard word never traps a caller. The cost is turn-by-turn interaction: no streaming audio and no free-form conversation. If the account is upgraded and I want a more natural, lower-latency dialogue (or an LLM), Conversation Relay is the next step; the pure conversation module would be what I'd reuse. I haven't built or measured that.

**Q2. How does the stateless state design work, and what are its limits?**
Each webhook's action URL carries the call state as query params (`step`, `intent`, `crop`, `city`, `retries`). The server holds no per-call session, so any instance can handle any turn and a restart mid-call doesn't lose it. The store is only for memory across calls, bookings and the log. Limits: the state is client-visible and therefore forgeable, so `sanitizeState` whitelists every field and clamps `retries`; at worst a forged state picks a different step, never executes anything. It also has to stay small (URL length). And because anyone can POST to a webhook URL, I validate `X-Twilio-Signature` (HMAC-SHA1 over the URL plus sorted params, timing-safe) when the auth token and public URL are configured. I tested it against a documentation example and my own signed requests; I have **not** yet seen it accept a request Twilio really sent, so the first real call is its real test.

**Q3. Explain the "never invent data" rule and how it is enforced.**
A voice agent that sounds confident about a made-up price is worse than no agent. The rule has three parts: (1) results carry `isSample`, and the spoken text, SMS and dashboard all key off it, so demo data is announced as SAMPLE every time; (2) data lookup returns `found: false` when nothing matches, and the "not found" reply contains no numbers; (3) live mode falls back to labelled sample data only if it has a matching row, and says live data wasn't available. Tests assert these on all three surfaces. It's not magic: it guarantees I don't fabricate, not that the upstream data is correct or fresh. That's why every answer includes the data date and source.

**Q4. What about latency?**
I haven't measured end-to-end latency, so I can't give you a number. What I can say: the dashboard's latency figure is only the server's time to build one TwiML reply, including the data lookup. The delay a caller actually feels also includes Twilio's speech recognition, the network and text-to-speech, none of which I've measured. Known risks: a free-tier host that sleeps (cold start can exceed Twilio's patience with a webhook), and a slow data source, which is why live calls have a 4 s timeout and fall back. The design keeps the call path short by building the reply first and doing persistence and SMS afterwards, fire-and-forget; a test uses an SMS sender that never answers to prove the reply doesn't wait for it.

**Q5. How would you scale it?**
Calls are stateless, so the web tier scales horizontally behind a load balancer. The bottlenecks I'd expect are the JSON-file store (single-writer; I'd move to Postgres or Redis behind the existing store interface), the upstream data API (cache rows with a short TTL and the data date, rather than fetching 50-100 rows per call), and SMS (queue it and cap texts per caller; today every answer sends one). The per-IP rate limiter is in-process, so a second instance would need a shared one (Redis). The edge protections (signature validation, dashboard login, rate limits) already exist. I've only run 50 parallel callers over loopback in tests; scaling here is a design path, not something I've demonstrated.

**Q6. Why zero npm dependencies?**
It keeps the attack surface and the install step at zero, makes the project run anywhere Node 18+ exists, and forced me to understand the pieces: `node:http` routing, `fetch` for the Twilio REST call, `node:test` for the suite. The trade-off is that I wrote small things myself (form parsing via `URLSearchParams`, a hand-rolled TwiML builder, a store). For a bigger service I'd happily use Express/Fastify and the official Twilio SDK, which would also give signature validation helpers.

**Q7. Where is the AI/ML in this? Do you use an LLM?**
No LLM and no trained model of mine. Speech-to-text is Twilio's. My language layer is deterministic: normalisation (Devanagari nukta/chandrabindu folding), synonym tables for 6 crops and 12 cities in Roman and Devanagari, and intent keyword rules. I chose that because the domain is tiny and I wanted testable, explainable behaviour and a hard guarantee against fabricated numbers. Its weakness is coverage: anything outside the tables gets a retry. I have **not** measured recognition accuracy on real calls. An LLM could handle free-form phrasing, but I'd keep it as a parser only, with answers still coming from data, so the never-invent rule holds.

**Q8. What happens when things fail?**
The call must not break. Store, SMS and data failures are fenced: persistence and SMS run after the TwiML is built, and errors there are swallowed and recorded in the log. Live data failing or timing out falls back to labelled SAMPLE data and says so; an unwritable disk falls back to memory (and `/health` shows it); a corrupt store file is moved aside and the app starts empty; a crash inside a turn, or anywhere in a webhook, speaks a short apology and hangs up with a valid 200 TwiML. Each of these has a test (e.g. a data client that throws gets a 200 TwiML apology and an `error` outcome in the log, with no internal text leaking).

**Q9. What are the weaknesses, including security and privacy?**
Known and documented: the protections are env-gated and **off when unconfigured** (a warning is logged), so a deployment that forgets them is open; the dashboard is one shared Basic-auth login; rate limits are per process; the signature check has not met real Twilio traffic. Privacy: remembering callers means storing phone numbers; I store the minimum (no transcripts, no message bodies, no secrets), keep the file mode 0600, and mask numbers on the dashboard, but real use would need consent and proper storage. Functionally, "callback booking" only records a slot; nothing calls the user back, and the agent says so aloud.

**Q10. How do you test a voice app without a phone, and what is *not* verified?**
The conversation module is pure, so I test it directly with utterances and digits; the server is tested over a loopback port with a stubbed data client, a mocked `fetch` for Twilio and BharatData, and temp or in-memory stores; the dashboard is tested for CSP and XSS-safe rendering against a fake DOM. That's 280 tests. What I have **not** verified: a real Twilio call, real hi-IN recognition of Hinglish/Devanagari speech, text-to-speech quality, a real SMS, BharatData live mode, the dashboard in a real browser, and the Docker/Render files. I'd rather say that up front than let a demo discover it.

**Q11. Walk me through the architecture, following one call.** *(architecture walkthrough)*
A caller dials the Twilio number. Twilio POSTs to `/voice` with the caller's number. The server runs a fixed pipeline: rate limit by IP, read the body (64 KB cap), validate `X-Twilio-Signature` if configured, then the handler. The handler looks up the caller (memory), asks the pure conversation module for the first turn, and returns TwiML: a `<Say>` inside a `<Gather>` that accepts speech or a key, whose `action` URL carries the call state in its query string. Twilio recognises speech (its hi-IN or en-IN recogniser, not mine) and POSTs `/voice/respond` with `SpeechResult` or `Digits`. The conversation module maps text to intent/crop/city, asks the data layer (BharatData, falling back to labelled SAMPLE data), and returns the spoken answer plus an `event`. The server builds the TwiML first, *then* records the event (call log, memory, booking) and fires the SMS, all fenced so failures cannot reach the caller. Mermaid diagram with IMPLEMENTED/PLANNED labels is in the README; I'd draw it on a whiteboard in that order.

**Q12. Decision log: why these choices?** *(why-this-choice)*
- **`<Gather>` over Conversation Relay:** trial account, narrow questions, keypad fallback (Q1).
- **State in the URL, not a session store:** any instance can serve any turn; cost is a client-visible state, so it is whitelisted.
- **Pure conversation module + event objects:** testable without a phone; side effects live in one place.
- **Rules, not an LLM:** the domain is tiny and I wanted a hard guarantee against invented numbers (Q7). Cost: coverage is limited to my synonym tables.
- **Zero npm dependencies:** nothing to install or audit; cost is hand-written pieces (Q6).
- **JSON store behind an interface:** simplest thing that survives a restart; Postgres is the planned upgrade (Q13).
- **Env-gated security (signature, dashboard login):** local dev stays zero-config; cost is that a forgotten variable means "open", so there are warnings and a fail-closed 503 for half-configured login.
- **SMS in ASCII Hinglish regardless of call language:** keeps messages in GSM-7 (cheaper, renders everywhere); cost: a Hindi caller gets a Roman-script text.
- **Fail closed on a wrong `PUBLIC_BASE_URL`:** a signature mismatch returns 403 rather than silently skipping validation.

**Q13. Why a JSON store now, and when would you move to Postgres?**
Now: one process, a few thousand rows at most, no real callers yet, and a JSON file with atomic writes, corrupt-file recovery and a memory fallback is the least moving parts while the data model is still changing. It has real limits, and I have tests for them: it is single-writer (two processes overwrite each other's updates, though the file never tears), it has no query power beyond what I compute in memory, no retention tooling, and on Render's free plan its disk is ephemeral. I would move when (a) bookings or caller memory must survive a redeploy for real people, or (b) I need more than one instance, or (c) I need retention/deletion. The code is ready in shape, not in proof: there is a store interface, a schema, and a Postgres adapter with parameterized SQL, but it was only run against a **fake client**; nothing has touched a real database, Neon or otherwise, and the repo ships no driver. Saying "I have Postgres" would be false; "I have the interface and an untested-live adapter" is true.

**Q14. Where would Redis help here?**
Two places, both only once there is more than one instance. First, rate limiting: mine is per-process, so N instances allow N times the limit; a shared token bucket in Redis (Upstash, say) makes the limit global. Second, a short-TTL cache of BharatData rows, so repeated lookups don't each hit the upstream API (I'd keep the data date with the cache entry so answers never look fresher than they are). It would not hold call state, because that already travels in the action URL. Today it is PLANNED: no Redis code exists, and with a single instance it would add a moving part for no gain.

**Q15. How would call recordings be stored?**
They aren't: nothing records today and I would not record without telling the caller. If a feature needed it (say, reviewing misheard calls): Twilio does the recording and posts a status callback; my server fetches the audio and writes it to object storage (Cloudflare R2 would be my first guess: plain S3-compatible storage; Cloudinary is built for media delivery and transformation, which a private archive doesn't need; I haven't compared prices or tried either) under a random key; the `calls` row keeps only that key; access is via short-lived signed URLs; a retention job deletes old files; and the caller hears a consent notice at the start. Transcripts would get the same retention. The honest status in the architecture diagram is PLANNED, tied only to that feature.

**Q16. How does Twilio signature validation work, and what can go wrong?** *(failure modes)*
Twilio signs each request: base64 of HMAC-SHA1, keyed by the account auth token, over the full URL it requested followed by the POST parameters sorted by name, each name directly followed by its value. I recompute it and compare with `timingSafeEqual` (after hashing both sides so lengths don't leak). What can go wrong: the URL I rebuild (`PUBLIC_BASE_URL` + path + query) differs from what Twilio used (scheme, host, port, a proxy rewriting the path), which makes every call 403, which is safe (fails closed) but breaks the service until fixed; the token is rotated; or the env isn't set, in which case validation silently isn't on, which is why a warning is logged. I tested it against the worked example from Twilio's documentation (also reproduced with `openssl`), tampered parameters, a missing header and a wrong URL. I have not tested it against a real Twilio request.

**Q17. What failures did you actually hit building it, and how were they fixed?** *(failure modes + fixes)*
Real ones from this repo's history: (1) A body over 64 KB to `/voice/respond` returned a JSON 500, so a caller would have heard Twilio's error. Fixed: every POST route returns 413, webhooks with a valid TwiML apology, plus a catch-all so any unexpected webhook error speaks an apology and hangs up. (2) When I made the caller-memory lookup async-capable (for a future database), a store that throws synchronously escaped it and the existing "broken store never breaks the call" test failed; the fix was to wrap the lookup so any throw or hang (1.5 s timeout) falls back to the normal greeting. (3) Turning on signature validation when `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` were set made an older SMS test fail with 403s: the test helper now signs requests like Twilio, and I noted in the README that setting the token for SMS also enforces signatures. (4) Adding language keys 8/9 collided with an old test that used 8 as an "invalid key"; I changed that test's digit rather than the feature, and said so in the changelog. Each is covered by a test now. `[Khushi: these four came up during the Phase 4 build. Check them in CHANGELOG.md and reproduce one yourself (for example, revert the `try` around the memory lookup and run the "broken store" test) so you can describe it first-hand.]`

**Q18. Hostile: "This is just a Twilio wrapper. Is it production-grade?"**
No, and I wouldn't call it that. It is *production-minded*: input validation, failure isolation, request authentication, rate limits, structured logs with masked numbers, and tests for the edge cases, all in a codebase with no dependencies. Production-*proven* needs things I don't have: a deployment, real traffic, real Twilio signatures, a real database, monitoring over time, and incident history. What is hard here isn't the Twilio call; it's making a voice flow safe when speech recognition is unreliable, when data may be missing or fake, and when side effects fail, without the caller ever hearing a crash. That is what the tests lock down.

**Q19. Hostile: "How many users does it have? Is it live? How fast is it?"**
Zero users, not live, no speed figure, because none of those exist yet. It has never taken a real phone call. I can show you the tests, the SAMPLE labelling, and the code, and I can tell you the plan: deploy after my exams, make real test calls with people who agree to it, record a demo, and then report what I actually measure. If any number ever appears in my resume or README it will come from the dashboard or the logs, with its date.

**Q20. Hostile: "The club platform you worked on has 550+ users and this has none. Why is this the better project?"**
I wouldn't claim it is better by reach: it isn't, today. They are different things. On the club platform I was Platform Lead for specific parts (the in-browser code playground, the recruitment portal and UI design); I did not build all of it solo and I had no domain or database access, so I don't present its user count as mine. This project is entirely mine, so I can walk through every file and every trade-off, and its bar is engineering quality I can demonstrate: tests, security, honest docs. My target is to earn my own measured proof on solo projects, including real callers here, but that is a target, not a result.

> **Also be ready for:** "Did you use AI tools to build this?" Answer plainly and truthfully about how you used them, and be able to explain every file and design choice yourself. `[Khushi: write your own honest answer here.]`

---

## 3b. Explain-it scripts (honest versions, read them aloud once)

### 2-minute version

> "Bharat Voice Sahayak is a phone agent for people who can't or don't want to use an app. You call a number, say something like 'Meerut mein gehun ka bhaav' or 'Delhi ka AQI', or press a key, and it answers in Hinglish with the data's date and source. It can also note a callback slot and text a summary.
>
> It runs on Twilio Voice webhooks in Node.js with no npm dependencies. The key design idea is that each call turn is stateless: the conversation state rides in the webhook URL, so any server can take any turn, and the conversation logic is a pure module I can test without a phone.
>
> The rule I care most about is: never invent data. Anything from demo data is spoken, texted and shown as SAMPLE, and a missing record gives 'not found' with no number.
>
> I hardened it recently: Twilio signature validation, a dashboard login, rate limits, structured logs that never contain a full phone number, and Hinglish, Hindi and English prompts. There are [280] automated tests, including 50 parallel callers and hostile input.
>
> Honest status: it is a prototype. It has not taken a real call yet, the data is SAMPLE, and the signature check has only been tested against examples, not real Twilio traffic. Next I deploy it, make real test calls with people who agree, and report only what I measure."

### 10-minute version (with a screen share; keep the SAMPLE banner visible)

| Minutes | What you do | What you say (gist) |
|---|---|---|
| 0:00-1:00 | Landing page, simulated call | The problem; the one-line description; "this simulated call uses SAMPLE data, not a live service." |
| 1:00-3:00 | README architecture diagram | Walk Q11's path; point at the IMPLEMENTED vs PLANNED labels and say what each means. |
| 3:00-5:00 | `src/conversation.js` and a test | Pure state machine, event objects, stateless URL state, never-invent rule, `isSample`. Run one conversation test. |
| 5:00-6:30 | `src/server.js` pipeline + `src/security.js` | Rate limit, body cap, signature, auth, fallbacks; timing-safe compare; why env-gated; the fail-closed cases. |
| 6:30-8:00 | `npm test` (let it run) and the edge tests | 50 parallel callers, malformed/huge/invalid-UTF-8 bodies, log-hygiene test. State the exact count printed. |
| 8:00-9:00 | `/dashboard` with the login, `/api/bookings.csv` | Analytics, masked numbers, SAMPLE flag column, accessibility basics. |
| 9:00-10:00 | Limits and next steps | Read the "NOT verified" list; the plan (deploy, real calls with consent, demo video); the Targets as targets. |

---

## 3c. Targets (TARGETS, not claims)

Everything in this table is something I **aim** to achieve. None of it has happened. Do not move a row into a resume bullet
until its status says met and the evidence exists.

| Target | How it is measured (so it cannot be inflated) | Status |
|---|---|---|
| **Sahayak: live number** answering real calls | A deployed server, a Twilio number, and one real call visible in the dashboard/logs | **Not met** |
| **Sahayak: demo video** | A recorded call and walkthrough, published, link in the README | **Not met** |
| **First 10 test callers, with permission** | 10 distinct people who agreed beforehand; counted from the call log, not memory; quotes only with their OK | **Not met (0)** |
| **Hackathon result** (target: placement) | The organisers' published result | **Not met**; deadline 26 Jan 2027 (internal submit 24 Jan) |
| **Solo projects: own-brand proof that exceeds the Code.SCRIET portal's 550+ users** (stretch) | Measured unique users of *my own solo projects* from real analytics, with dates; page views do not count | **Not met; no verified user count exists for any solo project in this repo** |
| **Quality bar: visibly production-grade** | README, demo, tests, security notes that a reviewer can check against the repo (see `LAUNCH-CHECKLIST.md`) | **In progress** |

Rules for using this section: say "my goal is...", never "I have..."; keep the Code.SCRIET wording exactly as the correction
above (Platform Lead, contributed to parts; never attach 550+ to an "I built" sentence); never quote the stretch target as if
it were a result.

---

## 4. LinkedIn post (draft, not posted)

> **Draft. Do not post until the bracketed items are true or removed.**

I'm building **Bharat Voice Sahayak**: a phone agent for people who can't (or don't want to) use apps.

You call a number and say "Meerut mein gehun ka bhaav" or "Delhi ka AQI", and it answers in Hinglish with the **data date and source**. It can also book a callback slot and text a short summary.

A few decisions I'm happy with:
- **Never invent data.** Demo values are labelled SAMPLE in the voice, the SMS and the dashboard, and "not found" means no number.
- **Stateless calls.** Conversation state rides in the webhook URL, so any server instance can take any turn.
- **Zero npm dependencies**, 280 automated tests.

Honest status: it's a prototype for the Twilio Voice AI Hackathon. It hasn't been tested on a real phone call yet, and all the numbers in my demo are made-up SAMPLE data. `[Add: demo video link / live number, only when they exist.]`

Next: deploy, real test calls, BharatData live data, and the first real Twilio request through the signature check.

Code: `[repo link]` · Landing page and simulated call: `[Pages link]`

#TwilioVoiceAI #Hackathon #OpenData #NodeJS #Hindi

---

## 5. Devpost tagline options

Pick one (the Devpost field is usually short). None of them claims users, accuracy or a live service.

1. Open data for people who can't use apps: just call and ask, in Hinglish.
2. Call a number, ask for the mandi bhaav or your city's AQI, and hear it with its date and source.
3. A phone call is the interface everyone already has. Bharat Voice Sahayak puts open data on it.
4. Mandi prices, AQI and callbacks by voice: no app, no smartphone, no guessing.
5. A Hinglish voice agent that says "I couldn't find it" instead of making a number up.
6. Hindi/Hinglish phone agent on Twilio Voice, with data date, source and honest SAMPLE labels.
