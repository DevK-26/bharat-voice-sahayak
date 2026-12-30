# Conversation Relay: research note and migration plan

**Status of this document: research only.** Conversation Relay is **not implemented** in this repository and nothing here
has been run against it. Every call this project handles today goes through the classic TwiML `<Gather>` path. This note
records what the upgrade would change, what blocks it today, and the steps if it is ever built.

Labels used below, in the same sense as the rest of the docs:

- **IMPLEMENTED**: in the code and covered by `npm test` (local tests only; no real Twilio call has ever been made).
- **PLANNED**: not built.
- **FROM TWILIO DOCS**: read on the Twilio documentation pages listed under [Sources](#sources), on 2026-12-26. Twilio changes
  these pages; re-check before relying on any of it.
- **NOT VERIFIED**: could not be established from documentation, or needs a real call or account to confirm.

## 1. What the project does today (IMPLEMENTED, Gather)

| Aspect | Today | Where |
|---|---|---|
| Call entry | `POST /voice` returns greeting TwiML; Twilio then POSTs each caller turn to `POST /voice/respond` | `src/server.js` |
| Turn shape | One HTTP request/response per turn: `<Gather input="speech dtmf" ...>` wrapping a `<Say>`, then a no-input `<Say>` and `<Redirect>` | `src/twiml.js` |
| Speech recognition | Twilio's own `<Gather>` recognition, `language` `hi-IN` (`TWILIO_LANGUAGE`) or `en-IN` for English, `speechTimeout="auto"`, `hints` taken from `SPEECH_HINTS` | `src/twiml.js`, `src/conversation.js`, `src/i18n.js` |
| Speech output | `<Say>` with an optional `TWILIO_VOICE`, text in **Roman-script Hinglish** so any TTS can read it | `src/twiml.js`, `src/i18n.js` |
| Keypad | 1 / 2 / 3 menu works by `numDigits="1"` | `src/twiml.js` |
| Conversation state | Carried **in the action URL's query string** (`step`, `intent`, `crop`, `city`, `retries`, `lang`) and sanitised on every request; the server keeps no per-call memory | `buildActionUrl`, `parseStateFromQuery` |
| Logic | `handleTurn` in `src/conversation.js` is a **pure, deterministic state machine**: no I/O, no language model | `src/conversation.js` |
| Security | `X-Twilio-Signature` validation on the HTTP webhooks, per-IP rate limits, 64 KB body cap | `src/security.js`, `src/ratelimit.js` |
| Reported latency | Server time to build one TwiML reply only. It does not include Twilio's speech recognition, TTS or network time, and **no real figure exists** | `docs/OPERATIONS.md` |

Worth knowing before comparing: Sahayak has no language model. Its answers are fixed templates filled from a data lookup.
Most of Conversation Relay's marketing is about connecting a language model to a call; that part would add nothing here.
What it could add is better voices, a persistent socket and different interruption handling (below).

**One thing to check in the existing code (NOT VERIFIED).** `sayGather` sets `bargeIn="true"` on `<Gather>`. The Gather
reference page, as retrieved for this note, does not list a `bargeIn` attribute; it describes speech or a key press
interrupting a nested `<Say>` as the normal behaviour. An unknown attribute is probably ignored and harmless, but the
README and ARCHITECTURE diagram present `bargeIn` as a feature. Confirm on a real call before repeating that claim. No
code was changed for this note.

## 2. What Conversation Relay changes

Conversation Relay (TwiML `<Connect><ConversationRelay url="wss://...">`) makes Twilio run the speech-to-text and
text-to-speech and hold a **WebSocket** to your server for the whole call. Your server exchanges JSON text with Twilio;
it never touches audio. All details in this section are FROM TWILIO DOCS.

| | Gather (today) | Conversation Relay (PLANNED, not built) |
|---|---|---|
| Transport | HTTP webhook per turn (new request, new signature check, state re-sent in the URL) | One `wss://` connection per call; `setup` message first, then `prompt` messages as the caller speaks |
| Server receives | `SpeechResult` / `Digits` form fields | `prompt` (`voicePrompt`, `lang`, `last`), `dtmf` (`digit`), `interrupt`, `info`, `error` |
| Server sends | TwiML (`<Say>`, `<Gather>`, `<Hangup/>`) | `text` (`token`, `last`, `lang`, `interruptible`, `preemptible`), `play`, `sendDigits`, `language`, `config`, `hints`, `end` |
| Ending the call | `<Hangup/>` | an `end` message (optional `handoffData`, returned to the `<Connect>` action URL) |
| Speech recognition | Gather's recognition (`speechModel` default `default`; Twilio can pick the provider) | Chosen with `transcriptionProvider`: **Deepgram** (default; **Google** for accounts that used it before 2025-09-12) or Google, plus `speechModel` |
| Speech output | `<Say>` voices | `ttsProvider`: **ElevenLabs** (default), Google or Amazon, plus `voice` |
| Language | one `language` attribute | `language`, or `ttsLanguage` and `transcriptionLanguage` separately; nested `<Language>` elements per language; a `language` message switches mid-call; `multi` (auto-detect) needs Deepgram plus ElevenLabs |
| Hints | `hints` attribute (up to 500 entries of 100 characters) | `hints` attribute and a `hints` message (comma-separated; a limit was not found in the pages read) |
| Keypad | on by default | **off by default**: needs `dtmfDetection="true"`, then arrives as `dtmf` messages |
| Turn-taking | `speechTimeout` seconds or `auto` | `speechTimeout` (`auto` or 600 to 5000 ms) and an optional `turnDetection` model (documented as not PCI or HIPAA eligible); `partialPrompts` for unfinalised text |
| Output streaming | whole `<Say>` at once | tokens can be streamed (`last: true` on the final one) |

### Interruption (barge-in)

Under Gather, interruption is the behaviour of a nested `<Say>`: speech or a key press ends the prompt, then the next turn
is a fresh webhook. Under Relay it is explicit and controllable:

- `interruptible` (`none`, `dtmf`, `speech`, `any`; default `any`) on the TwiML tag, and per `text` or `play` message,
  where the message value wins. `interruptSensitivity` (`high` by default), `welcomeGreetingInterruptible`, `preemptible`.
- When a caller interrupts, the server gets an `interrupt` message with `utteranceUntilInterrupt` (what the caller
  actually heard) and `durationUntilInterruptMs`. This matters for a language model that must trim its history. Sahayak's
  state machine has no history to trim, so the useful part for it is the per-message control: for example, make a
  legal-style notice or the SAMPLE-data warning **non-interruptible**, which Gather cannot do per sentence.
- Echo and filler handling: `echoPromptFiltering`, `ignoreBackchannel` and `reportInputDuringAgentSpeech`, all off by
  default. Phone lines with echo may need them; whether Sahayak's callers would is NOT VERIFIED.

### Hindi, Hinglish and Indian English (NOT VERIFIED beyond defaults)

- The Twilio voice-configuration page lists default **ElevenLabs** voices for both `hi-IN` and `en-IN`, with Deepgram
  `nova-3-general` for transcription. It lists no Google or Amazon voice for either, and does not say which ElevenLabs
  model covers Hindi. A full language list is not on the pages read.
- Sahayak speaks **Roman-script Hinglish** (`src/i18n.js`). A voice chosen for `hi-IN` reading Roman-script text, and
  recognition of Hindi, English and mixed speech from the same caller, are both unproven here. Nothing in Twilio's docs
  read for this note discusses Hinglish or code-switching. This needs listening tests on a real call, in every one of the
  three languages (`hinglish`, `hindi`, `english`). Gather's own Hindi quality is equally unmeasured.

## 3. Trial and promo constraints

| Item | What is known | Label |
|---|---|---|
| Conversation Relay on a trial account | Twilio's trial page lists Speech Recognition and Text-to-Speech as allowed on trial. Conversation Relay appears **only in the table of free units granted after upgrade** (30 units), not among trial features. No page read says in a sentence that trials are blocked, but the README's statement is consistent with that table | FROM TWILIO DOCS, indirect. The only way to be certain is to try it on the account |
| Onboarding step | The AI/ML terms must be accepted first: Console, **Voice, Settings, Privacy & Security** (legacy console: the Predictive and Generative AI/ML Features Addendum under General settings). This is an account-level legal acceptance, so it is the maintainer's decision, not a code change | FROM TWILIO DOCS |
| Other trial limits that apply to every voice path | Calls only to verified numbers (the trial page says up to 5), only within the sign-up country, 75 free call minutes, trial ends after 30 days; the README also notes a trial message plays first | FROM TWILIO DOCS (the trial-message line is from the README, not re-read) |
| The "$25 promo credit" and "identity verification" in the README | Not something Twilio's public pages describe; Twilio's own pricing FAQ mentions $15 of trial credit, a different thing. Whether a promo credit or a completed identity check **lifts the trial restrictions** (as an upgrade would) cannot be answered from documentation. The Console's trial banner and the account status will say | NOT VERIFIED. Needs a look at the console |
| What stays true on trial | The Gather path works within the limits above, which is why it is the one implemented | per the README, not exercised |

## 4. Cost and latency trade-offs

**Cost.** Twilio's pricing page ("current as of December 2026") lists Conversation Relay at **$0.07 per minute**, pay as
you go, with voice (call) charges **calculated separately**. The page does not say whether the speech-to-text and
text-to-speech providers are included in that rate, and says nothing India-specific. Gather's speech recognition rate
was not on the pages read, and no India per-minute voice rates were retrieved. So **no total per-call figure is claimed
here**. To compare, take the current rates for both paths from the console pricing pages for your number type and add:
(call minutes, at the voice rate) plus (Relay minutes at the Relay rate, or Gather recognition at its rate). Do the sum
with real call lengths from the dashboard once calls exist.

**Latency.** Twilio's best-practices page gives **no measured latency figures**, and neither does this project, so any
number quoted for either path would be invented. Qualitatively, from the docs and the architecture:

- Gather pays for a new HTTP request per turn, plus a signature check and TwiML parse. Relay keeps one socket open, so
  per-turn connection overhead goes away. Sahayak's own work per turn is small and in-process (a state-machine step and,
  in live mode, a BharatData lookup), so it is likely **the data lookup, speech recognition end-pointing and TTS start**
  that dominate, not the transport. NOT VERIFIED.
- Relay's end-of-speech wait is tunable (`speechTimeout`, `turnDetection`); Gather's is `speechTimeout="auto"` or seconds.
  Shorter waits answer sooner but can cut a caller off mid-sentence, which matters for slow or hesitant speakers.
- A wrong or slow TTS provider adds more than the transport saves. Twilio notes ElevenLabs has word-level timing that
  helps echo filtering, and that disabling ElevenLabs text normalisation (`elevenlabsTextNormalization="off"`) lowers
  latency at the cost of control over how numbers are read. That second point matters here: prices are spoken as numbers.
- **How to find out:** run the same scripted calls through both paths and record time from the end of the caller's speech
  to the start of the reply, by ear or by call recording with the caller's consent. The dashboard's `avgLatencyMs` cannot
  answer this, because it measures only server build time.

**Operational cost of the upgrade.**

- The project has a **zero npm dependencies** rule (`CONTRIBUTING.md`). Node has no built-in WebSocket *server*. A socket
  endpoint therefore needs either a hand-written RFC 6455 implementation or an explicit exception for a library such as
  `ws`. This is a decision for the maintainer, not a detail.
- State moves from the URL to per-call memory on the server, which a free host that sleeps or restarts mid-call would
  lose. Conversely, signature checks and rate limits move from "every request" to "the handshake".
- Render's free web service sleeps when idle (already noted in `render.yaml`). Whether it carries long-lived WebSocket
  connections acceptably for a phone call is NOT VERIFIED.
- Extra surface to secure: the handshake should be validated with `X-Twilio-Signature` (Twilio recommends this), and
  a malformed-message policy is needed (Twilio closes after 10 consecutive malformed messages sent *to it*; the server
  should defend itself the same way).

## 5. Recommendation

1. **Keep Gather as the default and do not build Relay yet.** It is the path that works within trial limits, it is
   what the tests cover, and the project has never been exercised on a real call. First make real calls on Gather, and
   measure recognition quality and latency; that gives the baseline Relay would have to beat.
2. **Decide the upgrade only if real calls show a specific problem Relay solves**, for example poor Hindi voice quality with
   `<Say>`, callers cut off or kept waiting by end-pointing, or a need to protect the SAMPLE-data notice from interruption.
3. **Before any code**: confirm the account can use Relay at all (section 3), listen to the default `hi-IN` and `en-IN`
   voices reading a Sahayak reply, and settle the zero-dependency question.

## 6. Migration steps (PLANNED, in this order, none started)

Design goals: Gather stays working and the default; Relay is switched on by an environment variable; the state machine
is reused unchanged.

1. **Account**: accept the AI/ML terms (Console, Voice, Settings, Privacy & Security); confirm Relay works on the account;
   note the trial or upgrade status. Owner action.
2. **Spike, outside the repo**: a throwaway `wss://` echo server (through a tunnel) and a TwiML App returning
   `<Connect><ConversationRelay url="wss://..." language="hi-IN" dtmfDetection="true" welcomeGreeting="..."/>`. Listen
   to Hindi, Hinglish and English replies. Record what it sounds like and what the first `prompt` says for a spoken "gehun".
3. **Dependency decision** (above). If a library is rejected, the cost is a small RFC 6455 server-side handshake and
   framing implementation with its own tests.
4. **Config**: add `VOICE_MODE=gather|relay` (default `gather`), plus `RELAY_WS_URL` (derived from `PUBLIC_BASE_URL`), and the provider settings (`RELAY_TTS_PROVIDER`, `RELAY_VOICE`, `RELAY_TRANSCRIPTION_PROVIDER`). Update `.env.example`, `render.yaml` and the README table in the same change.
5. **TwiML**: a new builder next to `sayGather` returning the `<ConversationRelay>` tag, with `hints` from the existing
   `SPEECH_HINTS`, one nested `<Language>` per language if the voices differ, and `dtmfDetection="true"` so the
   1 / 2 / 3 menu still works. Test it like `test/twiml.test.js`.
6. **Socket handler**: on `setup` create a session keyed by `sessionId` / `callSid`; on `prompt` with `last: true` run
   `handleTurn` and send one `text` message (`last: true`); on `dtmf` map the digit to the same input `handleTurn` already
   takes; on `interrupt` do nothing for the state machine; at the end send `end`. Reuse `recordTurn` and the SMS logic
   from `src/server.js` unchanged. Keep `handleTurn` pure.
7. **State**: a per-session in-memory map seeded from `initialState`, cleaned up on close; a session timeout. The
   URL-carried state stays for Gather.
8. **Security**: validate `X-Twilio-Signature` on the handshake; apply the per-IP limiter at connect time; cap message
   size and message rate per socket; mask phone numbers in logs exactly as today; never log `voicePrompt` text (speech
   transcripts are not logged today, and the policy should hold).
9. **Tests** (`node:test`): handshake accepted and rejected; one scripted call from `setup` through a data question to
   `end`; the keypad route; malformed messages; session cleanup. A WebSocket *test client* is also needed; check which
   Node versions in CI (18, 20, 22) provide one before choosing.
10. **Docs**: README Twilio steps (item 7 is currently a statement about trial accounts), ARCHITECTURE diagram (a new node
    labelled **PLANNED** until a real call works), SECURITY known gaps, OPERATIONS runbook. Do not mark anything IMPLEMENTED
    until a real call has been made.
11. **Rollout**: try on one number, side by side with Gather, using the comparison in section 4. Keep `VOICE_MODE=gather`
    as the default until the comparison favours Relay on real calls.

## Not established by this note

- Whether Conversation Relay works on this account today (section 3).
- The quality of any Hindi or Hinglish voice or recognition, on either path.
- Any latency or per-call cost figure, on either path.
- Whether `bargeIn="true"` has any effect on `<Gather>`.
- Whether Render's free tier holds a phone-call WebSocket reliably.
- Hint limits for Relay, and the current full list of supported STT and TTS languages.

## Sources

Twilio pages read on 2026-12-26 (they change; re-check before relying on any detail):

- ConversationRelay TwiML reference: https://www.twilio.com/docs/voice/twiml/connect/conversationrelay
- WebSocket messages: https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
- Voice configuration (default voices): https://www.twilio.com/docs/voice/conversationrelay/voice-configuration
- Best practices: https://www.twilio.com/docs/voice/conversationrelay/best-practices
- Onboarding: https://www.twilio.com/docs/voice/conversationrelay/onboarding
- Pricing: https://www.twilio.com/en-us/products/conversational-ai/pricing
- Trial account: https://www.twilio.com/docs/usage/trials
- `<Gather>` reference: https://www.twilio.com/docs/voice/twiml/gather
