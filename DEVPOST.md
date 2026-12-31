# Bharat Voice Sahayak: Devpost submission

Paste-ready. Each `##` section below is one Devpost field (the table maps them). Re-read the status lines and the
**Links** section just before pasting: they must match what is true that day.

| Devpost field | Section here |
|---|---|
| Project name | the title above |
| Elevator pitch | Tagline |
| Inspiration | The problem |
| What it does | What it does |
| How we built it | How we built it, How it works with Twilio |
| Challenges we ran into | Challenges |
| Accomplishments that we're proud of | Accomplishments |
| What we learned | What we learned |
| What's next | What's next |
| Built with | Built with |
| Try it out links | Links |

## Tagline

Mandi prices and city air quality over a plain phone call, in Hindi and Hinglish. Every answer speaks its date and source,
and the agent never invents a number.

## The problem

Government open data on crop market (mandi) prices and on air quality exists, but it sits on websites and in apps. The
people who could use it most are often the ones who never open those: a farmer deciding whether a trip to the mandi is worth
it today, a family deciding whether the children should stay indoors, a shopkeeper pricing stock. Many of them have a basic
phone, a thin data plan, or a plain preference for speaking Hindi over navigating a dashboard. They need one fact, in their
own words, now. A phone call is the screen almost everyone already has.

## What it does

A caller dials a number and talks, or presses keys. Four things work:

- **Mandi price.** "Meerut mein gehun ka bhaav" returns the price range and the modal price per quintal, the **date of the
  data and its source**.
- **City AQI.** "Delhi ka AQI" returns the number, the CPCB category and a line of plain-Hindi advice, again with date and
  source.
- **Callback booking.** Press 3, then pick morning, afternoon or evening by voice or key. The request is recorded and shows
  on the dashboard. Nobody phones back yet, and the agent tells the caller exactly that.
- **Caller memory.** Ring again from the same number and the greeting becomes: last time you asked about Delhi's AQI, press 1
  to hear it again.

After an answer or a booking, a short Hinglish SMS repeats it with the data date, so nobody has to hold a number in their
head. The dashboard shows calls, bookings, outcomes and how many answers came from sample versus live data, with phone
numbers masked. It speaks Hinglish in Roman script by default, and can switch to Hindi in Devanagari or English per call.

### Demo-data transparency

The prices and AQI values in the demo are **made-up SAMPLE data with a fixed date** (1 December 2026). Every spoken sample
answer begins "yeh SAMPLE data hai, sirf demo ke liye", and the SMS and the dashboard carry the same label. The design reads
BharatData government open data. A `live` mode that does that, and falls back to clearly announced SAMPLE data on any
failure, is written and tested against stubbed responses; it has never been run against the real service. If nothing matches
a question, the agent says it could not find an answer. It never invents a figure.

**Where it stands today:** as of 30 Dec 2026 the server is deployed on Render's free tier in SAMPLE mode (https://bharat-voice-sahayak.onrender.com), but no phone number is connected, so no real call or SMS has happened and nobody has used it yet. The free instance sleeps when idle.
The landing page and a simulated call (recorded from the real server's replies) are live on GitHub Pages. The page also has a
**text simulation** ("Try it in your browser", `POST /api/demo/turn`): you type, the same conversation engine that answers phone
calls replies, on SAMPLE data. It is **not a call**: no phone number is connected, no real call has been made, and the free
server may take up to a minute to wake. It reaches the deployed server once this version is redeployed. We will connect a
number for judging and say so on the landing page and in the Links below.

## How we built it

Zero npm dependencies: Node.js 18+ built-ins only (`node:http`, `fetch`, `node:crypto`, `node:test`).

```
Caller -> Twilio -> webhook server -> conversation (pure state machine) -> data layer -> BharatData | SAMPLE
                          |                 |
                          |                 +--> events: call log, caller memory, booking, SMS payload
                          +--> store (JSON file)   +--> SMS (Twilio REST)   +--> /dashboard, /api/stats
```

- **A state machine over stateless webhooks.** Twilio sends a fresh HTTP request for every turn. The conversation state
  (`step`, `intent`, `crop`, `city`, `retries`, and `lang` once a caller picks one) travels in each action URL's query
  string, so any server instance can serve any turn and the store is not needed during a call. The server treats that query
  string as hostile and whitelists every field before use (`sanitizeState` in `src/conversation.js`).
- **A pure core.** `handleTurn` takes the state and what the caller said or pressed, and returns the reply, the next state
  and an event. No I/O happens inside it, so a whole conversation can be tested without a phone.
- **Side effects after the reply.** Logging, caller memory, booking and SMS run after the TwiML is built, and every failure
  there is swallowed so the call continues. A test uses an SMS sender that never answers to prove the reply does not wait.
- **The edge.** Per-IP rate limits, a 64 KB body cap, Twilio request-signature validation, a login on the dashboard and a
  strict content-security policy on every page the server serves.

## How it works with Twilio

- **Programmable Voice, TwiML webhooks.** Twilio posts each incoming call to `POST /voice`; the server answers with TwiML.
- **`<Gather input="speech dtmf">`** takes speech or keypad on every turn, so a misheard word never traps a caller. It sets
  `language="hi-IN"`, `speechTimeout="auto"`, a `hints` list of crop, city and slot words in Roman and Devanagari, and
  `bargeIn` so people can cut off a long answer.
- **`<Say>`** speaks the reply, and `<Redirect>` handles silence: retry, then a polite goodbye after two failures.
- **Caller ID (`From`)** is the memory key.
- **Programmable SMS** goes out through the REST API with plain `fetch`, no SDK, and only when credentials are present and
  signature validation is on.
- **Request-signature validation** (`X-Twilio-Signature`, HMAC-SHA1, timing-safe compare) guards every voice webhook.
- We used classic TwiML rather than Conversation Relay: it is simple and cheap, it holds up on poor lines, and it works on any
  account tier.

## Try it in a minute

```sh
npm run judge   # plays a whole call against the real server and checks the product promises (about a second)
npm test        # the full suite
npm start       # then open /dashboard
```

`npm run judge` needs only Node.js 18+ and prints what the caller would hear, with twelve checks on the output. The landing
page has an interactive simulated call whose lines are recorded from the real server; a test fails if they drift. It also has a
text simulation of the same engine (`POST /api/demo/turn`): SAMPLE data, nothing stored, no SMS, not a phone call.

## Challenges

- **Hinglish is not one spelling.** Speech recognition may hand back "gehun", "गेहूं", "गेहूँ" or "wheat" for the same word.
  We fold nukta and chandrabindu, strip zero-width characters, keep synonym lists for six crops and twelve cities, and
  match on whole words so that "no" cannot hide inside another word. We also learned to let crop names outrank generic words:
  "gehun" on its own is a mandi question. The order the intents are checked in is part of the design.
- **Language switching must not derail a booking.** Saying "English" is allowed only at the menu. Inside slot-filling it is
  just an unrecognised word, so nobody loses their place.
- **Date and source on every figure, and no figure when there is none.** Every price and AQI result carries a date and a
  source, and the reply speaks both. The "not found" reply is built from a template with no number slots at all, so a figure
  cannot slip in. Sample data is announced before the figure, not after it.
- **Signature validation can break your own calls.** The signature is computed over the exact URL Twilio requested, so
  `PUBLIC_BASE_URL` must match the Twilio console character for character, or every call is rejected. We verified the code
  against the worked example in Twilio's documentation and against requests we signed ourselves. It has not yet met a
  request that Twilio sent, and the first-call checklist treats that as the first thing to confirm.
- **A hole we found in our own work.** With SMS credentials set and no `PUBLIC_BASE_URL`, a forged `From` could make the
  server text any number. SMS now stays a dry run unless signature validation is on (`src/sms.js`, `SECURITY.md`).
- **Free hosting sleeps.** A cold start can outlast Twilio's webhook timeout. We wrote that into the deploy notes instead of
  hiding it: wake the service before any call.

## Accomplishments

- A complete call loop with nothing to install: ask, answer with date and source, remember, text a summary, book.
- Tests that hold the "never invent data, always label SAMPLE" rule across voice, SMS and dashboard, plus end-to-end runs of
  the real server process. 325 tests at the time of writing; the README carries the current count.
- Graceful degradation, each case tested: live data fails, so labelled sample data; the disk fails, so memory; SMS fails, so
  the caller never knows.
- A reviewer check (`npm run judge`) and a landing page whose demo cannot drift from the code, plus a browser text simulation that
  runs the real conversation engine (SAMPLE data, not a call).

## What we learned

- Writing the conversation as a pure function was forced on us by stateless webhooks, and it paid for itself: most of the
  product's behaviour is testable in milliseconds with no telephony.
- On a phone, the keypad is the dependable interface. Speech recognition is a convenience on top, and we made every
  question answerable by digits.
- A spoken answer with no date is not trustworthy, so the date and source are part of the reply, not a footnote.
- Say what is demo data before saying the number. After the number it is too late.
- Our Hindi and Hinglish lines have not yet had a native-speaker review. `docs/HINDI-REVIEW.md` lists every spoken line,
  with the ones we suspect sound stiff or ambiguous marked, so a native reviewer can go through them before real callers do.

## What's next

- **A public phone line.** Deploy the server, connect a Twilio number, make a real call, and confirm request signatures,
  speech recognition and the Hindi voice on it. Then measure recognition and tune the hints.
- **Live open data.** Run the `live` mode against BharatData.
- **Real callbacks.** A follow-up process behind the booking feature.
- **Reach.** More crops, mandis and cities, district and state fallbacks, Marathi and Punjabi.

## Built with

Twilio Programmable Voice (TwiML `<Gather>`, `<Say>`, `<Redirect>`), Twilio Programmable SMS (REST), Node.js, GitHub Pages
for the landing page. BharatData open data is the live data source; that mode is written but has not been run. A Dockerfile
and `render.yaml` for Render are written; the server is deployed on Render's free tier in SAMPLE mode (30 Dec 2026), with no number connected.

## Links

- Landing page and interactive demo: https://devk-26.github.io/bharat-voice-sahayak/
- Source code: https://github.com/DevK-26/bharat-voice-sahayak
- Demo video: add once recorded ([DEMO-SCRIPT.md](DEMO-SCRIPT.md))
- Live number: add only once one is live and stays live for judging
