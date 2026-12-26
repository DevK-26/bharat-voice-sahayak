# Launch checklist: from local prototype to a live URL, first users, and a defensible story

**Draft for Khushi. Nothing here has been done, posted or published.** No user, caller or metric exists yet, so none
appears in this file; every number below is either a *target* (labelled) or a placeholder in `[brackets]`.

Legend: **[K]** = only Khushi can do it (accounts, payments, consent, posting, console clicks, her own voice).
**[A]** = already done / can be done by the assistant in the repo (code, tests, docs, drafts). **[K+A]** = Khushi does the
click, the repo already supports it.

Dates: exams until **10 Jan 2027**. Internal submit **24 Jan 2027**. Hackathon deadline **26 Jan 2027**.

---

## Stage 0: pre-flight (do before anything public)

- [ ] **[A]** `npm test` is green (the README states the exact count). Re-run it yourself: `npm test`.
- [ ] **[K]** Decide the public name/handle you want attached to this repo (it will show your name).
- [ ] **[K]** Read `README.md` "Honest status" and `SECURITY.md` once so you can say them from memory.
- [ ] **[K]** Secrets hygiene: `.env` stays untracked (it is git-ignored); never paste a Twilio token into a chat, issue or screenshot.
- [ ] **[K]** Generate the dashboard password with a tool, not by hand: `openssl rand -base64 24`. Keep it in a password manager.

## Stage 1: repository + GitHub Pages

- [ ] **[K]** Create a **public** GitHub repository (empty, no template files).
- [ ] **[K]** Push the code. (The assistant does not commit or push.) If the push is rejected because of `.github/workflows/ci.yml`, add that file in the web UI (header of the file explains why).
- [ ] **[K]** Settings → Pages → Deploy from a branch → `main` / `/docs`. Wait for the URL; open it on your phone.
- [ ] **[K]** Settings → Security → enable **private vulnerability reporting** (SECURITY.md points to it).
- [ ] **[K+A]** Fill every `[TODO]` link in `README.md` (Pages URL, repo URL) and `OWNER/REPO` in `.github/ISSUE_TEMPLATE/config.yml`. Replace the static test badge with the CI badge once Actions has run once.
- [ ] **[K]** Look at the landing page at desktop and phone width, light and dark (never checked in a real browser so far).
- Done when: the Pages URL loads and the CI run on `main` is green. Not before.

## Stage 2: Render backend (free plan)

- [ ] **[K]** Render → New → Blueprint → select the repo (`render.yaml`). Do **not** type secrets into the YAML; Render asks for each `sync: false` variable.
- [ ] **[K]** First deploy with only: `DATA_MODE=sample`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`, `TRUST_PROXY=1`. Leave `PUBLIC_BASE_URL` and the Twilio variables unset for the first boot.
- [ ] **[K]** Copy the service URL (`https://<name>.onrender.com`), set `PUBLIC_BASE_URL` to exactly that (no trailing slash needed, it is trimmed), redeploy.
- [ ] **[K]** Check by hand: `curl https://<name>.onrender.com/health` → `{"ok":true,...,"storage":...}`; `/dashboard` asks for the password; without the login `/api/stats` is 401.
- [ ] **[K]** In the Render logs, confirm the start-up line shows `dashboardAuth: "enabled"` and **no** `dashboard_auth_disabled` warning. Expect `signature_validation_disabled` until Stage 3.
- [ ] **[K]** Remember: the free plan sleeps and its disk is ephemeral. Wake it (open `/health`) before any call; bookings reset on redeploy.
- Not verified until you do it: Docker build, Render deploy, `TRUST_PROXY=1` being the right value behind Render's proxy (check that two different networks get separate rate-limit buckets, or just watch `rate_limited` events).

## Stage 3: Twilio number

- [ ] **[K]** Trial account: verify your own phone and any test caller's phone in the Twilio console (trial can only call/text verified numbers and plays a trial message first).
- [ ] **[K]** Claim a voice-capable number. Set **A call comes in** → Webhook → `POST` → `https://<name>.onrender.com/voice`. Set the status callback → `POST` → `.../voice/status`.
- [ ] **[K]** Set `TWILIO_AUTH_TOKEN` on Render (value from the Twilio console; never paste it elsewhere). Redeploy. Signature validation is now **on** (token + explicit `PUBLIC_BASE_URL`).
- [ ] **[K]** **First real call from a verified phone.** This is the first time the signature code meets real Twilio. If `/voice` answers 403, compare `PUBLIC_BASE_URL` with the console URL character by character (scheme, host, port, path, query). Log event: `signature_rejected`.
- [ ] **[K]** Say "Meerut mein gehun ka bhaav", then press 2, then 3, then 8 (English). Note anything misheard. Check `/dashboard`: the call, the SAMPLE tag and the booking should appear.
- [ ] **[K]** SMS (optional): set `TWILIO_ACCOUNT_SID` and `TWILIO_FROM_NUMBER`; trial SMS only reaches verified numbers.
- Do not claim "live" anywhere until one real call has worked end to end and you have seen it in the dashboard.

## Stage 4: data

- [ ] **[K+A]** Keep `DATA_MODE=sample` until you have a real BharatData instance. In sample mode every answer says it is SAMPLE: **do not invite anyone who might act on a price or AQI**.
- [ ] **[K]** Later: set `DATA_MODE=live`, `BHARATDATA_BASE_URL`, key; make test calls; fix any field-name mismatch (never run live before). Only then change the wording about data in the README/landing page.

## Stage 5: real test calls and what you learned

- [ ] **[K]** Run the first-10-callers plan below. Keep a plain notes file: date, who (initials, with permission), what they asked, what went wrong.
- [ ] **[K]** Fill "What we learned" in `DEVPOST.md` with only what you observed.
- [ ] **[K]** Only after real calls: update the README status line and the "after it is live" lines in `RESUME-KIT.md`.

## Stage 6: demo video

- [ ] **[K]** Follow `DEMO-SCRIPT.md`. Record a real call on speaker (screen capture of the dashboard beside it). Say "SAMPLE data" out loud as the script does.
- [ ] **[K]** Upload (e.g. unlisted YouTube), put the link in the README Links table, the landing page, and Devpost. Check the audio is intelligible on a phone speaker.

## Stage 7: analytics (honest ones only)

- The **dashboard is the product analytics**: calls, outcomes, intents, bookings, sample-vs-live share, last 7 days, from your own call log. It counts the latest 500 turns only and says so.
- **GitHub → Insights → Traffic** shows repo/Pages views and clones for the last 14 days. Screenshot it on a schedule if you want a history (GitHub does not keep it).
- Do **not** add third-party web analytics to `docs/index.html` without updating the README's "no external assets" claim, and only if you want it.
- Never report "page views" as "users", and never report a count without its date and source.

## Stage 8: feedback link

- [ ] **[K]** Pick one: GitHub Discussions on the repo, or a short Google Form (3 questions: what did you ask, was the answer clear, would you use it). Put the link on the landing page and README.
- [ ] **[K]** Do not publish a quote without the person's permission in writing (a message is fine).

## Stage 9: uptime check

- [ ] **[K]** Create a free monitor (UptimeRobot or similar) on `https://<name>.onrender.com/health` every 5 minutes, alert to your email. `/health` (GET or HEAD) is exempt from rate limiting.
- [ ] **[K]** Know the trade-off: on a free plan a monitor keeps the service awake, which is what you want for calls; check Render's current free-plan limits yourself.
- [ ] **[K]** Only report uptime you can show from the monitor's own history, with the date range.

## Stage 10: submission

- [ ] **[K]** Finish the Devpost entry from `DEVPOST.md` (replace every `[TODO]`), by the internal date 24 Jan.
- [ ] **[K]** Submit before 26 Jan 2027. A placement is only ever stated after it is announced.

---

## First users: channels and plan (all drafts; nothing posted)

**Rule 1:** until live data is verified, every caller must be told it is SAMPLE/demo data (the agent says it too). **Rule 2:**
only people who agreed beforehand call; get permission before quoting anyone. **Rule 3:** log only what the dashboard records;
do not invent a user count.

| Channel | Why | Action [K] | Notes |
|---|---|---|---|
| Hackathon community (Devpost page, any official Discord/forum) | People who understand the project's context and may test it | Read the rules; post the demo link once the video exists | Only post where the rules allow promotion |
| Family and local test callers | Real phones, real accents, real speech-recognition feedback | Ask in person; explain it is a demo; get a yes before a quote | They must be added as verified numbers on a trial account |
| Friends/peers (college, IIT Madras BS student groups) | Fast feedback on the repo and README | Check each group's rules before posting | Ask for repo feedback, not "users" |
| LinkedIn (build-in-public) | Visibility with recruiters and the open-data community | Draft below; post after Stage 3 works | Post only true statements |
| X (build-in-public thread) | Open-data / Twilio / hackathon audience | Draft below | Same rule |
| Open-data communities (BharatData, civic-tech groups) | Relevant to the data source | Share the repo after Stage 5 | Be clear it is a prototype |

### First 10 test callers (a plan, not a result)

1. [K] List up to 10 people you can ask. For each: ask permission, explain it is a demo with made-up data, add their number as a verified caller in Twilio.
2. [K] Give them 3 things to try (a price, an AQI, a callback), and ask them to also try English (press 8) if relevant.
3. [K] After each call check the dashboard (the numbers are masked), then ask 3 questions: what did you ask, was the answer clear, what confused you.
4. [K] Write the answers in your notes file the same day. Count a caller only if there is a matching call in the dashboard.
5. [K] Ask: "May I quote you (first name only)?" Record the yes/no.

Consent line to say or send: *"This is a student demo phone line. The prices and air-quality numbers it gives are made-up
sample data, not real. If you call, I'll see that a call happened (your number is masked on my dashboard) and I'd like your
feedback. May I also quote your feedback, by first name?"*

### Build-in-public drafts (edit; post only when true)

**LinkedIn #1 (kickoff).** The longer draft lives in `RESUME-KIT.md` section 4. Keep the "honest status" paragraph.

**X thread (draft):**
1. I'm building Bharat Voice Sahayak: call a number, ask "Meerut mein gehun ka bhaav" or "Delhi ka AQI", hear the answer in Hinglish with its data date and source. No app needed. [repo link]
2. The rule I'm strictest about: it never invents a number. Demo data is labelled SAMPLE out loud, in the SMS and on the dashboard; a missing record means "not found", no number.
3. Under the hood: Node.js, Twilio Voice webhooks, zero npm dependencies, stateless call state in the URL, [N] automated tests. `[N = the real count printed by npm test]`
4. Status, honestly: prototype, not tested on a real phone call yet. Next: deploy, real test calls, a demo video. `[add the link only when it exists]`

**LinkedIn #2 (after the first real call, only then):** what actually happened on the first real call, one thing that
broke, one thing you fixed. No numbers you did not observe.

---

## Targets (TARGETS, not claims)

| Target | Measure | Deadline | Status |
|---|---|---|---|
| Live Twilio number answering a real call | One call visible in the dashboard and the logs | before 24 Jan 2027 | **Not met** |
| Demo video published | A link in the README | before 24 Jan 2027 | **Not met** |
| First 10 test callers, with permission | 10 distinct people, each matched to a dashboard call; quotes only with permission | before 24 Jan 2027 | **Not met (0)** |
| Hackathon result (target: placement) | The organisers' announcement | after 26 Jan 2027 | **Not met** |
| Solo projects: own-brand proof beyond the Code.SCRIET portal's 550+ users (stretch) | Measured unique users of my own solo projects, from real analytics, with dates | open-ended | **Not met; no verified count exists in this repo** |
| Production-grade quality bar | README, demo, tests, security notes checkable by a reviewer | continuous | **In progress** |

**Quality bar (what a reviewer should be able to verify without trusting me):** `npm test` passes with the stated count;
README states exactly what is and is not verified; SAMPLE data is labelled on every surface; security notes list real limits;
no secrets in the repo; the architecture diagram labels IMPLEMENTED vs PLANNED. A club portal can have more users; this
should visibly have more engineering evidence per claim.

Reminder on Code.SCRIET: you were Platform Lead and contributed to parts (code playground, recruitment portal, UI design) with no domain or
database access. Keep the approved wording from `RESUME-KIT.md`, under Experience, never under solo Projects, and never beside
"I built". The 550+ figure is the club's reach, not yours.

---

## Who does what (summary)

**Only Khushi (accounts, money, consent, posting, console clicks, her voice):** create the repo and push; enable Pages and
private reporting; create the Render service and enter env vars; buy/verify the Twilio number and paste the webhook URLs;
set the Twilio token on Render; make the first real call; ask test callers and get consent; record and upload the demo;
create the monitor and feedback form; submit to Devpost; post anything.

**Already in the repo / assistant can do on request:** the code, the tests (`npm test`), the env template and `render.yaml`,
README/security/architecture docs, the demo script, Devpost and LinkedIn/X drafts, this checklist, and re-running the
checks after any change. **No one can automate** a real phone call, a person's permission, or a measured result.
