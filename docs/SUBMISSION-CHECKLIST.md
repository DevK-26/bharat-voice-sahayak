# Submission checklist: Twilio Voice AI Hackathon

**Deadline: 26 January 2027, 06:30 IST** (that is 25 January, 01:00 UTC). **Internal submit target: 24 January 2027**, which
leaves a day of buffer. Confirm the deadline and its time zone on the hackathon page itself; this file only repeats it.

Where things stand: the server is deployed on Render's free tier in SAMPLE mode (https://bharat-voice-sahayak.onrender.com, 30 Dec 2026), no Twilio number is connected and no real call has happened. Everything on
the landing page is a recording of the real server's replies on SAMPLE data. The checklist is ordered, and the dates are
**suggested targets, not facts**; move them, but keep the order.

**Who** column: **repo** = can be done from this checkout; **you** = needs the maintainer's account, device or approval.
Nothing in this file has been done by the assistant: no commit, push, deploy, sign-in or account creation.

## 1. Review and publish what is already written

| # | Step | Who | Target |
|---|---|---|---|
| 1.1 | Read the diff of this pass (landing page, README, DEVPOST, the four new docs, `render.yaml`, `.dockerignore`, test updates). Check every sentence about status is still true | you | by 2 Jan |
| 1.2 | `npm test` and `npm run judge` on your machine: all green | repo | by 2 Jan |
| 1.3 | Commit and push to `main`. Pages rebuilds `docs/` | you (approval) | by 2 Jan |
| 1.4 | Follow the live-page checklist in [OPERATIONS.md](OPERATIONS.md#9-the-landing-page-docs-is-live-on-github-pages): open https://devk-26.github.io/bharat-voice-sahayak/ in a private window, at 360 px and in dark mode | you | by 3 Jan |

## 2. Backend and first real call

Detailed, ordered steps are in [FIRST-CALL-CHECKLIST.md](FIRST-CALL-CHECKLIST.md). In short:

| # | Step | Who | Target |
|---|---|---|---|
| 2.1 | Create the Render free Docker service from the public repo, set `DATA_MODE=sample`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`, `TRUST_PROXY=1` | you (Render account) | by 5 Jan |
| 2.2 | `GET /health` answers `{"ok":true,...,"dataMode":"sample"}`; `/dashboard` asks for the login | you | by 5 Jan |
| 2.3 | Set `PUBLIC_BASE_URL`, then `TWILIO_AUTH_TOKEN`; confirm signature validation is on in the logs | you | by 5 Jan |
| 2.4 | Point the Twilio number's "A call comes in" webhook at `PUBLIC_BASE_URL/voice` (POST) | you (Twilio account) | by 7 Jan |
| 2.5 | One real call, following the script (mandi, AQI, unknown crop, booking, goodbye, call again). Write down what you hear | you | by 7 Jan |
| 2.6 | Forged-request check: unsigned and wrongly signed `POST /voice` both get 403; Twilio's own call gets 200 | you | by 7 Jan |
| 2.7 | SMS: decide dry run or sent. If sent, one real text on a verified phone. If not configured, the copy must say nothing arrived | you | by 14 Jan |
| 2.8 | Record the real result in the status lines (dated, still SAMPLE), as listed in the FIRST-CALL checklist, section 9 | repo (after 2.5) | same day |

If the first real call fails, do not paper over it. Fix the cause (usually `PUBLIC_BASE_URL` against the console URL, a
cold start, or the voice) and repeat. The fallback plan for the video is in step 5.

## 3. Hindi native review

| # | Step | Who | Target |
|---|---|---|---|
| 3.1 | Hand [HINDI-REVIEW.md](HINDI-REVIEW.md) to a native Hindi speaker, with a recording of the first real call if you have one | you | 8 Jan |
| 3.2 | Decide the Roman-versus-Devanagari default by ear (is `DEFAULT_LANG` left at `hinglish` or set to `hindi`?) | you | after 2.5 |
| 3.3 | Apply the agreed wording changes in `src/i18n.js` (and `src/data/bharatdata.js` for the Hinglish AQI advice, `src/sms.js` for SMS) | repo | by 12 Jan |
| 3.4 | After any spoken-line change: `npm run sync:landing`, `npm test`, `npm run judge`. Tests quote these lines; update the quoted text, never delete the SAMPLE notice or the demo-callback notice | repo | same day |

## 4. Screenshots to capture

Capture after the real call, on the deployed system where marked. Name files `NN-name.png`. Wherever a price or AQI shows,
the SAMPLE label must be in the frame. **Never capture an environment-variable value, a token, an account SID, a full phone
number or the Twilio console's account details.** Mask or crop them.

| # | File | What must be in frame | Where from |
|---|---|---|---|
| 1 | `01-landing-hero.png` | Hero: headline, the Status line and the SAMPLE tag, the recorded transcript | live landing page, desktop |
| 2 | `02-landing-demo.png` | The simulated call mid-way: SAMPLE badge, an answer with date and source | live landing page |
| 3 | `03-landing-the-call.png` | "Exactly what the caller hears": greeting, keypad, the booking and returning-caller lines | live landing page |
| 4 | `04-landing-mobile.png` | Hero and demo at 360 px wide | live landing page |
| 5 | `05-judge-terminal.png` | `npm run judge` ending in "All 12 checks passed." | your terminal |
| 6 | `06-test-terminal.png` | `npm test` summary with the pass and fail counts | your terminal |
| 7 | `07-dashboard.png` | Dashboard after the real calls: SAMPLE banner, counters, masked numbers | deployed `/dashboard` |
| 8 | `08-bookings.png` | The callback booking row with its SAMPLE tag (numbers masked) | deployed `/dashboard` |
| 9 | `09-render-health.png` | `/health` JSON in a browser tab with the service URL visible | deployed service |
| 10 | `10-twilio-webhook.png` | The number's Voice Configuration showing the webhook URL and POST. Crop out the account details | Twilio console |
| 11 | `11-phone-call.png` | The phone on a call to the number (screen recording frame, own number covered) | your phone |
| 12 | `12-sms.png` | The received summary text. **Only if a real SMS arrived.** Otherwise skip this shot and say nothing about an SMS arriving | your phone |
| 13 | `13-architecture.png` | The architecture diagram section | live landing page |

The Devpost cover image can be shot 1. Do not make a cover image from invented art, a fake call screen or a mock-up number.

## 5. Video

Script, captions and the fallback cut are in [../DEMO-SCRIPT.md](../DEMO-SCRIPT.md).

| # | Step | Who | Target |
|---|---|---|---|
| 5.1 | Dry run with a stopwatch. Fix the timings | you | 16 Jan |
| 5.2 | Record the main cut (real call). If the first real call has not happened by 18 Jan, record the **fallback cut** (screen-recorded `npm run judge` plus the simulated call, captioned as simulated) instead. Never present it as a live call | you | by 19 Jan |
| 5.3 | Captions: SAMPLE caption on screen whenever a price or AQI is spoken | you | with 5.2 |
| 5.4 | Upload (YouTube or Vimeo, public or unlisted as the rules allow) and open the link in a private window | you (account) | by 20 Jan |

## 6. Devpost fields  **[needs your Devpost account]**

Paste from [../DEVPOST.md](../DEVPOST.md); its first table maps each section to the Devpost field.

- [ ] Project name: "Bharat Voice Sahayak".
- [ ] Elevator pitch / tagline: the Tagline section. If Devpost shows a character limit, trim without removing "date and
      source" or "never invents a number".
- [ ] Project story: Inspiration, What it does, How we built it, Challenges, Accomplishments, What we learned, What's next.
- [ ] Built with: Twilio Programmable Voice, Twilio Programmable SMS, Node.js, GitHub Pages, BharatData (say it is
      written, not yet run live). Do not list Render or Docker as "built with" unless the deployment really happened.
- [ ] Try it out links: the landing page, the source code, the video, and the live number **only if** it is live and stays
      live through judging.
- [ ] Images: screenshots from section 4, in the order of the table.
- [ ] Video URL from step 5.4.
- [ ] Anything Twilio-specific the hackathon page asks for (a number to test, judge instructions, required fields): not
      known from this checkout, so read the rules page and fill it in. If judges are to call a number, write exactly how:
      the number, "say Meerut mein gehun ka bhaav", "the data is SAMPLE", and "the free server may need a minute to wake
      up on the first call".
- [ ] Team members and the rules checkbox: you.
- [ ] Re-read every status sentence once more. The pitch must not say "live" before there is a live number and a real call,
      and no figure on any page may be called real.

## 7. Final checks (the day before, 23 January)

| # | Check | Who |
|---|---|---|
| 7.1 | `npm test` and `npm run judge` pass on the pushed commit (also look at the CI result on GitHub if the workflow runs) | you |
| 7.2 | Landing page, repository, video and Devpost project all open from a private window and from a phone on mobile data | you |
| 7.3 | README, landing page and DEVPOST agree on status. The test count in `DEVPOST.md` ("294 tests at the time of writing"), `README.md` and the landing page's `npm test` block match the real count | repo |
| 7.4 | Repository is public and shows no private notes, prompts or logs (`private/`, `prompt-*.md`, `claude-*.log`, `.env` are ignored by git; confirm with `git ls-files`) | you |
| 7.5 | Public-tree grep is clean: no club, personal or study framing, no placeholder, no marketing filler. See the Phase 5 grep list in the pass report | repo |
| 7.6 | If a number is live: wake the Render service, make one more call, check the dashboard. Plan for keeping it awake during judging (see FIRST-CALL section 8) | you |
| 7.7 | Repository "About" text, topics and licence badge look right on the GitHub page | you |

## 8. Submit

| # | Step | Who | Target |
|---|---|---|---|
| 8.1 | Freeze: no further pushes except fixes for a broken link or a false statement | you | 23 Jan |
| 8.2 | Submit on Devpost (internal submit target) | you (account) | 24 Jan |
| 8.3 | Open the submitted page as a stranger would and click every link again | you | 24 Jan |
| 8.4 | Buffer day: only fix problems found in 8.3 | you | 25 Jan |
| 8.5 | Hard deadline | | 26 Jan, 06:30 IST |

## If things slip

Cut in this order, and never cut honesty: the SMS shot, the extra languages, the dashboard shots, the second video take.
Keep: one real call if at all possible, the SAMPLE labels, and the judge quickstart. A clear, truthful "deployed in SAMPLE mode, no number connected yet"
with a working `npm run judge` is a better submission than a number that fails on the first call.
