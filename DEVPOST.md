# Bharat Voice Sahayak: Devpost submission

## Tagline

Government data, spoken over a plain phone call. A Hindi/Hinglish voice agent that gives mandi prices and city air quality,
with the date and source on every answer, and never invents a number.

## The problem

Government open data on crop market (mandi) prices and air quality exists, but it lives on websites and apps. A farmer
deciding whether to take a crop to the mandi today, an elderly caller deciding whether the air is safe for the family, or a
small shopkeeper buying stock needs **one fact, in their own language, right now**. Many of them have a basic phone, a
patchy data plan, or simply prefer speaking Hindi to navigating a dashboard. A phone call is the interface almost
everybody already has.

## What it does

A caller dials a number and talks (or presses keys). In about the time it takes to ask:

- **Mandi price.** "Meerut mein gehun ka bhaav" returns the price range and the modal price per quintal, **the date of the
  data and its source**.
- **City AQI.** "Delhi ka AQI" returns the number, the CPCB category and plain-Hindi health advice, again with date and source.
- **Callback booking.** Press 3, choose morning / afternoon / evening by voice or key. The request is recorded and appears
  on the dashboard; the agent states plainly that no outbound call is placed yet.
- **Caller memory.** Call again from the same number: "Last time you asked about Delhi's AQI. Press 1 to hear it again."
- **SMS summary.** After an answer or booking, a short Hinglish text repeats it with the data date, so numbers do not have to
  be held in memory. Sending never delays the call.
- **Dashboard.** Calls, bookings, outcomes, sample-versus-live answer counts and server-side processing time per turn, behind a
  login, with phone numbers masked.

It speaks Hinglish in Roman script (any text-to-speech voice can read it), can switch to Hindi in Devanagari or English per
call, and understands both Roman and Devanagari speech-recognition output (गेहूं, प्याज, मेरठ, लखनऊ, ...).

### Demo-data transparency

The prices and AQI values in the demo are **made-up SAMPLE data with a fixed date**. Every spoken sample answer, SMS and
dashboard row says SAMPLE. The production design reads BharatData government open data; a `live` mode that queries it (and
falls back to clearly announced SAMPLE data on any failure) is written and tested against stubbed responses, and connecting
it to the live service is the next milestone. If nothing matches, the agent says it could not find an answer rather than guess.

## How it works with Twilio

- **Programmable Voice with TwiML webhooks.** Twilio sends each incoming call to `POST /voice`; the server answers with TwiML.
- **`<Gather input="speech dtmf">`** takes speech *or* keypad input on every turn, so a mis-heard word never traps a caller.
  `language="hi-IN"`, `speechTimeout="auto"`, a `hints` list with the crop/city/slot vocabulary in Roman and Devanagari, and
  `bargeIn` so people can interrupt a long answer.
- **`<Say>`** speaks replies; `<Redirect>` handles silence (retry, then a polite goodbye).
- **Caller ID (`From`)** is what makes memory and callbacks possible.
- **Programmable SMS (REST API)** sends the summary, called with plain `fetch` (no SDK), only when credentials are present.
- **Request-signature validation** (`X-Twilio-Signature`, HMAC-SHA1, timing-safe) protects every voice webhook.
- Classic TwiML rather than Conversation Relay: it is simple, cheap and robust on poor lines, and works on any account tier.

## How it is built

Zero npm dependencies: Node.js 18+ built-ins only (`node:http`, `fetch`, `node:fs`, `node:test`).

```
Caller -> Twilio -> webhook server -> conversation (pure state machine) -> data layer -> BharatData | SAMPLE
                          |                 |
                          |                 +--> events: call log, caller memory, booking, SMS payload
                          +--> store (JSON file)   +--> SMS (Twilio REST)   +--> /dashboard, /api/stats
```

- **Stateless calls.** Conversation state travels in each webhook's action-URL query string, so any instance can serve any turn.
- **Pure conversation core.** State and what the caller said in; reply, next state and an event out. Exhaustively testable without a phone.
- **Side effects are fenced off.** Persistence and SMS happen after the TwiML is built and every failure there is swallowed so
  the call continues. A test uses an SMS sender that never answers to prove the reply does not wait for it.
- **Data honesty by construction.** Results carry `isSample`; spoken text, SMS and dashboard all key off it. "Not found"
  answers contain no numbers.
- **Hardened edge.** Per-IP rate limits, a 64 KB body cap, signature validation, a login on the dashboard, a strict CSP.
- **Tested.** An automated suite (see the README for the current count) covers flows, Devanagari parsing, the store
  (including corrupt and unwritable files), SMS against a mocked `fetch`, every endpoint, XSS-safety of the dashboard, and
  end-to-end runs of the real server process.

## Try it in a minute

```sh
npm run judge   # plays a whole call against the real server and checks the product promises (about a second)
npm test        # the full suite
npm start       # then open /dashboard
```

The landing page has an interactive simulated call whose lines are recorded from the real server and checked by a test.

## Challenges

- **Understanding Hinglish speech.** Callers mix Hindi and English, and recognition may return Roman or Devanagari text with
  spelling variants. Synonym maps for crops and cities, Devanagari spelling-variant folding and vocabulary hints handle it.
  Recognition accuracy on real calls is the first thing to measure on the live line.
- **No trustworthy data means no answer.** The rule we kept: never invent a price or AQI; label anything that is demo data;
  say "not found" otherwise.
- **Voice UX.** Long numeric answers are hard to follow by ear, so replies are short, give the date and source, then offer
  the next step, and an SMS carries the numbers.
- **Privacy.** Remembering callers means storing phone numbers. Only the minimum is stored (no transcripts, no message
  bodies, no secrets); numbers are masked on the dashboard and in logs; consent, retention and encryption at rest are
  documented as the next deployment concerns.

## Accomplishments

- A complete call loop (ask, answer, remember, summarise, book) with nothing to install.
- Tests that keep the "never invent data / always label SAMPLE" rule honest across voice, SMS and dashboard.
- Graceful degradation: live data fails -> labelled sample data; disk fails -> memory; SMS fails -> the call is unaffected.
- A one-command reviewer check (`npm run judge`) and a landing page whose demo cannot drift from the code.

## What's next

- **Public phone line:** deploy, connect a Twilio number, run real test calls, measure recognition accuracy, tune hints and voice.
- **Live open data:** run `live` mode against BharatData.
- **Real callbacks:** a follow-up process behind the booking feature.
- **Reach:** more crops, mandis and cities; district/state fallbacks; Marathi and Punjabi.

## Built with

Twilio Programmable Voice (TwiML `<Gather>`, `<Say>`), Twilio Programmable SMS, Node.js, BharatData open data, Docker, Render.

## Links

- Landing page and interactive demo: https://devk-26.github.io/bharat-voice-sahayak/
- Source code: https://github.com/DevK-26/bharat-voice-sahayak
- Demo video: add once recorded ([DEMO-SCRIPT.md](DEMO-SCRIPT.md))
- Live number: add only once one is live and stays live for judging
