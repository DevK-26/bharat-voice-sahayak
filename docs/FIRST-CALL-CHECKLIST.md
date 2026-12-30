# First-call checklist: deploy day

Ordered steps from "deployed in SAMPLE mode, no number connected" to "one real call has been made and the docs say so". The Render
service was created on 30 Dec 2026 (free tier, SAMPLE mode; `/health` and the 401 on `/dashboard` were checked). Nothing else here
has been done yet: `PUBLIC_BASE_URL` and the `TWILIO_*` variables are unset, no Twilio number points at this code, and no real call or SMS has happened. Every
step marked **[needs your account]** requires the maintainer's Render or Twilio login; none of it can be done from the repo.

Related: the wider submission plan is [SUBMISSION-CHECKLIST.md](SUBMISSION-CHECKLIST.md); the runbook for afterwards is
[OPERATIONS.md](OPERATIONS.md); spoken-line doubts are in [HINDI-REVIEW.md](HINDI-REVIEW.md).

**Secrets.** Variable *names* only appear in this file. Choose the values yourself, keep them in a password manager, and
never paste them into a chat, a commit, a screenshot or a log. If a token leaks, rotate it in the Twilio console.

## 0. Before you start

- [ ] `git status` is clean and `npm test` and `npm run judge` pass on the commit you will deploy (the Render service builds
      from the public repo's `main`, so push first). **[needs your approval to push]**
- [ ] You have: a Render account, a Twilio account, a voice-capable Twilio number, and one phone you can call from.
- [ ] Trial accounts: Twilio's trial pages say a trial account can only call and receive from verified numbers, plays a
      trial message before your greeting, and limits where calls can go. Read Twilio's current trial page before you
      choose the phone. These limits were read from Twilio's documentation, not tried. Also check Twilio's current
      requirements for the number you hold in India or elsewhere: that was not looked up.
- [ ] Decide the Hindi voice question below before you record anything.

**The Hindi voice question (unknown, decides the demo).** The default language speaks Roman-script Hinglish through a
`hi-IN` voice. Nobody has heard how a Twilio voice reads it. On the first call, listen for English-style pronunciation of
words like "dabaiye" and "bhaav". If it is wrong, set `DEFAULT_LANG=hindi` (Devanagari) and listen again. `TWILIO_VOICE`
is unset by default; pick a Hindi-capable voice from Twilio's docs and compare by ear.

## 1. Create the Render service  **[needs your account]**

- [ ] Render dashboard, **New**, **Web Service**, **Public Git Repository**: `https://github.com/DevK-26/bharat-voice-sahayak`.
- [ ] Branch `main`. Runtime **Docker** (it finds the `Dockerfile`). Instance type **Free**.
- [ ] Health Check Path: `/health`.
- [ ] Alternative: apply `render.yaml` as a Blueprint. It is untested, and it asks for a value for every listed variable; if
      Render insists on values for the optional ones, use the manual route above and add variables in the Environment tab.
- [ ] Note the service URL Render gives you (`https://<name>.onrender.com`). You need it in step 3.

## 2. First environment variables  **[needs your account]**

Set these **before** the first successful deploy. Leave `PUBLIC_BASE_URL` and the Twilio variables for later.

| Name | Value | Why |
|---|---|---|
| `DATA_MODE` | `sample` | Explicit. The demo must never run on anything else yet |
| `DASHBOARD_USER` | your choice | Set both, or the dashboard is open to anyone |
| `DASHBOARD_PASSWORD` | your choice, long | Secret |
| `TRUST_PROXY` | `1` | One proxy hop on Render, so rate limits and logs see the real client |

Leave unset: `ALLOW_UNSIGNED_SMS` (unsafe, local testing only), `DATABASE_URL` (the Postgres adapter is a stub),
`BHARATDATA_*` (live mode has never been run).

## 3. Verify `/health`, then lock down the URL

- [ ] Wait for "Live" in Render. Then:
      `curl -s https://<name>.onrender.com/health`
      Expect: `{"ok":true,"service":"bharat-voice-sahayak","dataMode":"sample","storage":"file","sms":"dry_run"}`
- [ ] `curl -i https://<name>.onrender.com/dashboard` answers **401** (it asks for the login), and the same URL with
      `-u 'USER:PASSWORD'` answers 200. `curl -i .../api/stats` without credentials answers 401.
- [ ] Set `PUBLIC_BASE_URL` to the exact public URL (`https://<name>.onrender.com`, no path). Without it the TwiML
      action URLs point at `localhost:3000` and calls dead-end. Wait for the redeploy.
- [ ] Only now set `TWILIO_AUTH_TOKEN` (from the Twilio console; secret). Setting it with `PUBLIC_BASE_URL` turns on
      signature validation. Wait for the redeploy.
- [ ] Render logs show the `listening` line with `webhookAuth":"twilio_signature"` and `dashboardAuth":"enabled"`. If
      `webhookAuth` says `none`, one of the two variables is missing.
- [ ] Optional now, before SMS: `TWILIO_VOICE`, `TWILIO_LANGUAGE` (default `hi-IN`).

## 4. Point the Twilio number at the server  **[needs your account]**

- [ ] Twilio console, Phone Numbers, Active numbers, your number, **Voice Configuration**.
- [ ] **A call comes in**: Webhook, URL `PUBLIC_BASE_URL/voice`, HTTP **POST**.
- [ ] **Call status changes** (optional): `PUBLIC_BASE_URL/voice/status`, POST. It only logs the status.
- [ ] Save. The URL must match `PUBLIC_BASE_URL` character for character (scheme, host, no extra path), or every call fails
      the signature check.
- [ ] If you use a trial account, add your own phone as a **verified caller ID** first.

## 5. Wake the service, then one real call  **[needs your phone and account]**

Free Render services sleep after a period of inactivity (check Render's current wording for the exact time). The first
request after a sleep can take tens of seconds, and Twilio's webhook timeout is short (15 seconds by default), so a cold
service can drop the first call.

- [ ] One minute before dialling: `curl -s https://<name>.onrender.com/health` until it answers.
- [ ] Have the dashboard open (logged in) in a browser, and the Render log view open.
- [ ] Start a screen or voice recording if you want the footage (see [../DEMO-SCRIPT.md](../DEMO-SCRIPT.md)).

Call the number and follow this script. Write down what you actually hear next to each step.

| # | You do | Expected (SAMPLE data) | Heard OK? |
|---|---|---|---|
| 1 | Dial. Wait through any trial message | Greeting: "Namaste! Bharat Voice Sahayak mein aapka swagat hai..." with the menu. Listen to the pronunciation | |
| 2 | Say "Meerut mein gehun ka bhaav" | "yeh SAMPLE data hai, sirf demo ke liye", then 2350 to 2550, modal 2450, 1 December 2026, a source | |
| 3 | Say "Delhi ka AQI" | AQI 245, category Poor, advice, date and source, with the SAMPLE notice first | |
| 4 | Say "Patna mein chawal ka bhaav" | "Mujhe Patna mein chawal ka bhaav nahi mila." and **no number** | |
| 5 | Press `3`, then say "shaam" | Slot prompt, then "shaam ka callback note kar liya hai ... asli callback nahi aayega" | |
| 6 | Press `0` | "Dhanyavaad! ..." and the call ends | |
| 7 | Call again from the same phone | "Namaste! ... dobara swagat hai. Pichhli baar aapne Delhi ka AQI poochha tha..." (the last answered question is the Delhi AQI) | |
| 8 | Press `1` | The Delhi AQI answer again | |
| 9 | Optional: new call, press `9` at the greeting, then `8` on another call | Devanagari Hindi wording; English wording | |
| 10 | Optional: stay silent twice | A short prompt each time, then the polite goodbye after two failures | |

Notes to take: how long until the greeting started, whether any word was mispronounced, whether numbers were read sensibly
("2350"), and whether speech was recognised or you needed the keypad.

- [ ] **No 403.** In the logs the `/voice` requests show `status":200`. A `signature_rejected` line for Twilio's own call
      means `PUBLIC_BASE_URL` differs from the console URL: compare them character by character. This is the first test of the
      signature code against a request Twilio really sent, so record the result either way.
- [ ] The dashboard shows the calls, one booking (a SAMPLE tag on the row), and masked numbers (`+XXXXXXXX3210`).

## 6. Forged-request check (signature validation)

With signature validation on, a request that did not come from Twilio must be refused. From your own machine:

```sh
URL=https://<name>.onrender.com
curl -i -X POST "$URL/voice" -d 'From=+911234567890'
# expect: HTTP 403 and {"error":"invalid_signature"}
curl -i -X POST "$URL/voice" -H 'X-Twilio-Signature: AAAAAAAAAAAAAAAAAAAAAAAAAAA=' -d 'From=+911234567890'
# expect: HTTP 403 and {"error":"invalid_signature"}
```

- [ ] Both are 403. The logs show `signature_rejected` with `reason":"missing_header"` and `reason":"mismatch"`.
- [ ] Step 5 (Twilio's own call) was answered, so the same server accepts real Twilio and refuses forgeries. Record both.

## 7. SMS: dry run versus sent

SMS is a **dry run** unless all of `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER` are set **and**
signature validation is on (`PUBLIC_BASE_URL` set). A dry run is logged and never counted as sent.

- [ ] Dry-run state (no SMS variables): `/health` says `"sms":"dry_run"`, no text arrives, and the dashboard's **SMS summaries** tile
      reads `0 sent / N dry-run / 0 failed` (`not_configured` in `/api/stats`).
- [ ] To test sending: set `TWILIO_ACCOUNT_SID` and `TWILIO_FROM_NUMBER` **[needs your account]**. Then `/health` says
      `"sms":"configured"`. Make one call that gets an answer. A text should reach the verified phone (a trial account
      prefixes its own notice). The tile then shows it under `sent`.
- [ ] If `/health` says `configured` and no text arrives, read the Render log for `sms: not sent (http_...)`. A `failed` count
      on the dashboard means Twilio refused it.
- [ ] Do **not** call an SMS "sent" in any copy unless the dashboard shows `sent` and a phone received it.

## 8. Free-tier sleep, before judging

- [ ] Judges may call at any hour. A sleeping service can fail the first call. Before judging opens, and before every
      recorded take, open `/health` and wait for the reply.
- [ ] The disk is ephemeral. A restart or redeploy erases caller memory and bookings, so the "returning caller" demo only
      works inside one awake session. Rehearse and record without restarting in between.
- [ ] A keep-awake monitor was **not** set up. If you add one, say so in [OPERATIONS.md](OPERATIONS.md), and do not claim
      an uptime figure.

## 9. Update the status lines afterwards (with the date; the data is still SAMPLE)

Do this only for what actually happened. Write the date (for example "first real call made on DD Month 2027") and keep
"sample data" next to every figure. Phrases that tests pin are marked: change the test in the same edit and say so.

- [ ] `README.md`: the **Status, plainly** quote at the top; the **Status** section (its pinned line "Deployed on Render's free tier in SAMPLE
      mode (30 Dec 2026). No phone number connected. Not yet exercised on a live phone call"); the **Links** table (Live phone number; Live dashboard); **Deploy (server deployed 30 Dec 2026; phone number not connected)** and
      **Twilio console steps still to do**; the **What is and is not verified** list (move the real-call items over only
      once measured); the mermaid node for the Render service (already IMPLEMENTED for the deployment; reword it for the first call, and make the same edit in
      `docs/ARCHITECTURE.md`: the diagrams must stay identical and `test/docs.test.js` pins `Render web service` as IMPLEMENTED).
- [ ] `docs/ARCHITECTURE.md`: the status banner and the Hosting row.
- [ ] `docs/OPERATIONS.md`: the intro ("was deployed on Render's free tier on 30 Dec 2026" is pinned) and the Render notes it says have not been measured.
- [ ] `SECURITY.md`: "local tests only" (pinned) once signature validation has met a real Twilio request.
- [ ] `docs/index.html`: the hero **Status** line, the Status section, the "Can I call it right now?" FAQ, and the JSON-LD
      `creativeWorkStatus` and `description` (their "not yet live" wording is pinned by `test/docs.test.js`). Add the number
      only when it is live and will stay live through judging. Then `npm run sync:landing`, `npm test`, push, and follow the
      checklist in [OPERATIONS.md](OPERATIONS.md#9-the-landing-page-docs-is-live-on-github-pages).
- [ ] `DEVPOST.md` (the "Where it stands today" paragraph and Links), `DEMO-SCRIPT.md`, and the status line in `CHANGELOG.md`.
- [ ] Do not add latency, accuracy or usage numbers unless they were measured, and do not remove a SAMPLE label until live
      data has actually been run and checked.
