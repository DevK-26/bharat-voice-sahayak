# Bharat Voice Sahayak: Devpost submission draft

> **Draft.** Fill the `[TODO]` items and re-read the hackathon's required fields before pasting;
> I have not seen the Devpost form, so section names below are a guess.
> **Honest status at the time of writing:** not deployed, no real phone call or SMS tested yet.
> Delete or update the "Status" and "Demo data" lines once that changes.

## Tagline

A Hindi/Hinglish phone agent: call a normal phone number, say what you need, hear mandi prices or
your city's air quality, and book a callback. No app, no smartphone, no typing.

## Inspiration / the problem

Government open data on crop market (mandi) prices and air quality exists, but it lives on
websites and apps. Someone who only has a basic phone, or who is more comfortable speaking Hindi than
reading a dashboard, never sees it. A farmer deciding whether to take a crop to the mandi today,
or a family deciding whether it is a day to keep children indoors, needs one fact, in their
language, right now. A phone call is the interface almost everybody already has.

## What it does

Call the number and talk (or press keys):

- **Mandi bhaav**: "Meerut mein gehun ka bhaav" gives the price range and the usual (modal) price per
  quintal, **the date of the data, and the source**.
- **AQI**: "Delhi ka AQI" gives the number, the CPCB category and plain-Hindi health advice.
- **Callback booking**: press 3, choose subah / dopahar / shaam by voice or keypad, hear it confirmed.
  The booking is stored. *Nothing calls the user back in this prototype*, and the agent says so.
- **Remembers you**: call again from the same number and it offers "Pichhli baar aapne Meerut mein gehun ka
  bhaav poochha tha, wahi phir se? ek dabaiye."
- **SMS summary**: after an answer or booking it can text a short Hinglish summary (with the data date)
  so the caller has it in writing. This only happens when Twilio SMS credentials are configured;
  otherwise it is a logged dry run and the app never claims a text was sent.
- **Dashboard**: a web page with recent calls, bookings, outcomes, sample-vs-live answer counts and
  average server-side processing time per turn.

It speaks Hinglish in Roman script, so any text-to-speech voice can read it, and understands both Roman
and Devanagari speech-recognition output (गेहूं, प्याज, मेरठ, लखनऊ, ...).

### Demo data (important)

**The prices and AQI values in the demo are made-up SAMPLE data, not real.** Every spoken sample answer,
every SMS and every dashboard row says SAMPLE. The agent is built around BharatData government open
data; a `live` mode that queries BharatData (falling back to clearly-announced SAMPLE data on any
failure) is written and unit-tested against stubbed responses, but **has not been run against a real
BharatData server**. If no data matches, the agent says it could not find an answer instead of guessing.
`[TODO: if live mode is working before submission, replace this paragraph with what was actually verified.]`

## How we use Twilio

- **Programmable Voice with TwiML webhooks.** Twilio sends each incoming call to our `POST /voice`; we
  answer with TwiML.
- **`<Gather input="speech dtmf">`** takes speech *or* keypad input on every turn, so callers who are
  not understood can fall back to pressing digits. `language="hi-IN"`, `speechTimeout="auto"`, a
  `hints` list with our crop/city/slot vocabulary in Roman and Devanagari, and `bargeIn` so people
  can interrupt a long answer.
- **`<Say>`** speaks replies; `<Redirect>` handles silence (retry, then a polite goodbye).
- **Caller ID (`From`)** is what makes memory and callbacks possible.
- **Programmable SMS (REST API)** sends the summary, called with plain `fetch` (no SDK) and only when credentials are present.
- Classic TwiML rather than Conversation Relay, because we are on a trial account, where Conversation Relay
  is not available. `[TODO: update if the account is upgraded before submission.]`

## How we built it

Zero npm dependencies: Node.js >= 18 built-ins only (`node:http`, `fetch`, `node:fs`, `node:test`).

```
Caller -> Twilio -> webhook server -> conversation (pure state machine) -> data layer -> BharatData | SAMPLE
                          |                 |
                          |                 +--> events: call log, caller memory, booking, SMS payload
                          +--> store (JSON file)   +--> SMS (Twilio REST)   +--> /dashboard, /api/stats
```

- **Stateless calls.** Conversation state travels in each webhook's action-URL query string, so the server
  needs no session store and any instance can serve any turn.
- **Pure conversation module.** Takes the state plus what the caller said, returns the reply, the next state
  and an `event`. Easy to test exhaustively without a phone.
- **Side effects are fenced off.** Persistence and SMS happen after the TwiML is built, and every failure there is
  swallowed so the call continues. A test uses an SMS sender that never answers to prove the reply does not wait for it.
- **Data honesty by construction.** Data results carry `isSample`; the spoken text, SMS and dashboard all key off it.
  "Not found" answers contain no numbers.
- **Tests.** 121 automated tests (count at the time of this draft; re-run `npm test` before submitting) cover flows, Devanagari parsing, the store
  (including corrupt and unwritable files), SMS with a mocked `fetch` (success, errors, timeout), the endpoints, and
  XSS-safety of the dashboard.

## Challenges

- **Understanding Hinglish speech.** Callers mix Hindi and English, and speech recognition may return Roman or
  Devanagari text with spelling variants. We built synonym maps for crops and cities, folded Devanagari spelling
  variants together and passed vocabulary hints. **We have not yet measured recognition accuracy on real calls.**
- **No trustworthy data means no answer.** It is tempting to fill gaps. The rule we kept: never invent a price or AQI;
  label anything that is demo data; say "not found" otherwise.
- **Voice UX in text.** Long numeric answers are hard to follow by ear, so replies are short, give the date and source,
  then offer the next step.
- **Privacy.** Remembering callers means storing phone numbers. We store only the minimum (no transcripts, no secrets),
  mask numbers on the dashboard and in logs, added dashboard login, rate limits and Twilio request-signature validation
  (all tested locally, none yet exercised against real Twilio), and document what a real deployment still needs (consent,
  retention, encryption at rest).
- **Trial-account limits.** Verified numbers only, a trial message before the call, no Conversation Relay.

## Accomplishments we're proud of

- A complete call loop (ask, answer, remember, summarise, book) with no dependencies to install.
- A test suite that keeps the "never invent data / always label SAMPLE" rule honest across voice, SMS and dashboard.
- Graceful degradation: live data fails -> labelled sample data; disk fails -> in-memory; SMS fails -> call unaffected.

## What we learned

`[TODO: write after real test calls. Do not fill this with anything that was not actually observed.]`

## What's next

- Deploy, connect a Twilio number, and run real test calls; measure recognition accuracy and tune `hints` and the voice.
- Run `live` mode against real BharatData and fix field-name mismatches.
- Confirm the already-written Twilio request-signature validation against a real Twilio request; set the dashboard login before sharing the URL.
- A real callback process behind the booking feature (today bookings are only stored).
- More crops, mandis and cities; district/state-level fallbacks; more languages (Marathi, Punjabi, ...).
- Optional: Conversation Relay for lower-latency, more natural conversation once the account allows it.

## Built with

Twilio Programmable Voice (TwiML `<Gather>`, `<Say>`), Twilio Programmable SMS, Node.js, BharatData open data (live mode, untested), Docker, Render (planned).

## Status and links

- Status: prototype. **Not deployed. No real call tested yet.** `[TODO: update]`
- Demo video: `[TODO]`
- Code: `[TODO: repository URL]`
- Try it: `[TODO: only if a number will stay live for judges; remember a trial account can only be called from verified numbers]`
