# Demo video script (target 2:50, hard limit 3:00)

Two cuts. Use **Cut A** only if a real call to a real number has succeeded. Otherwise use **Cut B**, which is honest about
being a simulation. Decide by 18 January and do not mix them.

**Rules for both cuts**

1. The data is SAMPLE (made up). A caption reading **SAMPLE DATA, demo only** stays on screen for as long as any price or
   AQI is on screen or being spoken. The agent also says it aloud; the video does not have to.
2. Never say or caption: "live prices", "real users", "tested with farmers", any speed, accuracy or uptime figure, or
   "available now" unless the number is genuinely live.
3. Never show a token, an environment variable value, an account SID or a full phone number. Cover your own number.
4. No SMS shot unless a real SMS arrived. If it did not, say nothing about a text.
5. Status wording if you need it: "This is a Twilio Voice webhook server. Today it answers sample data."

Related: [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) (shots to capture), [docs/FIRST-CALL-CHECKLIST.md](docs/FIRST-CALL-CHECKLIST.md).

## Before you record (both cuts)

- Quiet room, speaker volume up, speak slowly. Keypad is the backup for every voice step (1 mandi, 2 AQI, 3 callback, 0 end).
- Do one full dry run with a stopwatch. Write the real timings over the ones below.
- Browser: landing page open at 1280 px wide, light theme. Terminal font large (at least 18 pt), dark background.
- Cut A only: server awake (open `/health` one minute before), dashboard open and logged in on a second window, a clean
  store (restart the service once, then do not restart again) so counts are small, and the calling phone has **no** earlier
  call on record (otherwise it is greeted as a returning caller at 0:30). Trial accounts play a Twilio message before the
  greeting: practise the opening so the greeting still lands, or trim it in the edit.

## Cut A: real call (use only after a real call has worked)

| Time | Shot | Caption on screen | Spoken line (exact) | What the agent says (real) |
|---|---|---|---|---|
| 0:00 to 0:12 | Landing page hero, then slow scroll to the transcript | *Bharat Voice Sahayak* | VO: "Mandi prices and air quality are published as open data. But a farmer, a shopkeeper or a family with a basic phone never reaches the website. So we made it a phone call." | |
| 0:12 to 0:20 | Title card, plain text | *Built for the Twilio Voice AI Hackathon.* then *Today's data is SAMPLE (made up).* | none | |
| 0:20 to 0:35 | Phone on speaker on a table, dialling. Own number covered | *A real call to a Twilio number* | VO: "A normal phone call. No app to install." | Greeting and menu: "Namaste! Bharat Voice Sahayak mein aapka swagat hai. Mandi bhaav ke liye ek dabaiye..." |
| 0:35 to 1:00 | Same shot, phone in frame | **SAMPLE DATA, demo only** | CALLER: "Meerut mein gehun ka bhaav." Then VO over the answer: "First it says the data is sample. Then the lowest and highest price, the modal price, the date of the data and the source." | "Dhyan dijiye, yeh SAMPLE data hai... Kam se kam 2350 rupaye, zyada se zyada 2550 rupaye. Aam bhaav 2450 rupaye..." |
| 1:00 to 1:15 | Same | *No matching row: no number* | CALLER: "Patna mein chawal ka bhaav." VO: "There is no such row, so it says it could not find it. It does not guess." | "Mujhe Patna mein chawal ka bhaav nahi mila. Main andaaza nahi laga sakta..." |
| 1:15 to 1:35 | Same | **SAMPLE DATA, demo only** | CALLER: "Delhi ka AQI." VO: "Air quality: the number, the category, a line of advice, the date and the source." | "...Delhi ka AQI 245 hai... Category: Poor. Hawa kharab hai..." |
| 1:35 to 2:00 | Same | *Callback is recorded. No one phones back yet.* | CALLER: presses **3**, then says "shaam." VO: "It books an evening slot, and it tells the caller that no real callback happens yet." | "Aapko callback kis samay chahiye?..." then "Theek hai. Maine aapke liye shaam ka callback note kar liya hai... asli callback nahi aayega." |
| 2:00 to 2:08 | Same | | CALLER presses **0**. | "Dhanyavaad!..." |
| 2:08 to 2:25 | Dial again, same phone | *Same number: it remembers* | VO: "Calling again from the same number." CALLER presses **1**. | "...dobara swagat hai. Pichhli baar aapne Delhi ka AQI poochha tha. Wahi phir se sunne ke liye ek dabaiye..." then the Delhi answer |
| 2:25 to 2:42 | Dashboard in the browser: counters, the booking row | **SAMPLE DATA, demo only**; *Numbers are masked* | VO: "Every turn is logged. Phone numbers are masked, and sample answers are counted apart from live ones." | |
| 2:42 to 2:50 | Terminal: `npm run judge`, ending on "All 12 checks passed." | *Run it yourself in about a second* | VO: "Twilio Voice and SMS, and a Node server with no dependencies. You can check the promises yourself with one command." | |
| 2:50 to 2:55 | End card: landing URL and repository URL | https://devk-26.github.io/bharat-voice-sahayak/ | none | |

If you ran long, cut from the end of the list: the dashboard shot, then the returning-caller shot. Keep the SAMPLE caption.

**If speech recognition mishears on camera:** use the keypad right then. Say: "If speech isn't understood, you can press a key"
(or "Agar boli samajh na aaye to number dabaa sakte hain"), and carry on. It is part of the design, not a failure to hide.

**If an SMS really arrived:** add a 6-second shot of the phone after the booking, caption *SMS summary (carries the SAMPLE label)*.
If none arrived, leave it out.

## Cut B: simulated (use when no real call has happened by 18 January)

This is a screen recording. It must say what it is in the first ten seconds and in a caption that never leaves the screen.
Standing caption: **SIMULATED: the real server, no phone, no Twilio. SAMPLE data.**

| Time | Shot | Caption on screen | Spoken line (exact) |
|---|---|---|---|
| 0:00 to 0:15 | Landing page hero | *Bharat Voice Sahayak* | VO: "This is a Twilio Voice webhook server for Hindi and Hinglish callers. It is deployed in sample mode but has no phone number connected yet, so no phone is involved in this video. What you will see is the real server, answering the requests Twilio would send, with sample data." |
| 0:15 to 0:25 | Title card | *Built for the Twilio Voice AI Hackathon.* then *Simulated. SAMPLE data.* | none |
| 0:25 to 1:15 | Terminal, large font: `npm run judge`. Scroll slowly as it prints the call | Standing caption plus **SAMPLE DATA, demo only** | VO: "A scripted call. The caller asks for wheat in Meerut. The agent says the data is sample, gives the range and the modal price, the date and the source. An unknown crop gets 'not found' and no number. A callback is booked by keypad, then by voice." |
| 1:15 to 1:35 | Same terminal, the PASS lines and "All 12 checks passed." | *12 checks on the real output* | VO: "The same run checks, on the actual output, that every answer says sample, speaks a date and a source, and that nothing is invented." |
| 1:35 to 2:10 | Landing page, interactive demo: click **Play a full call** | Standing caption plus **SAMPLE DATA, demo only** | VO: "The page replays the same call in the browser. Those lines are recorded from the server, and a test fails if they ever change." |
| 2:10 to 2:35 | Terminal: start `npm start`, then run the four `curl` commands below; then the local `/dashboard` in the browser | Standing caption plus *Local server, simulated Twilio requests* | VO: "Here is the server running locally. I send it the requests Twilio would send, then open the dashboard. It shows the calls and the booking, with numbers masked." |
| 2:35 to 2:50 | End card: landing URL, repository URL | | VO: "A phone number goes live for judging. Until then, you can run all of this yourself." (say this only if you intend to connect one) |

Commands for the 2:10 shot (server on `localhost:3000`, store reset first with `STORE_PATH=:memory: npm start`):

```sh
curl -s -X POST localhost:3000/voice --data-urlencode 'From=+919876543210'
curl -s -X POST 'localhost:3000/voice/respond?step=await_intent&retries=0' \
  --data-urlencode 'From=+919876543210' --data-urlencode 'SpeechResult=Meerut mein gehun ka bhaav'
curl -s -X POST 'localhost:3000/voice/respond?step=await_intent&retries=0' \
  --data-urlencode 'From=+919876543210' -d 'Digits=3'
curl -s -X POST localhost:3000/voice --data-urlencode 'From=+919876543210'   # now the returning-caller greeting
```

The numbers in this dashboard come from the commands above, so they are real for a local run. Do not show a seeded
dashboard (`npm run seed`) as if it were usage; if you do show it, caption it **Seeded demo rows, not real usage**.

## If the real call fails on the day of recording

1. First 15 seconds fail (no ring, drop, cold start): stop, open `/health` until it answers, retry once.
2. Fails twice: switch to Cut B. Do not edit a recording of a failed call into a success.
3. A clean successful real call recorded earlier can be used in Cut A with the caption *Recorded call* so it is not
   presented as live.
