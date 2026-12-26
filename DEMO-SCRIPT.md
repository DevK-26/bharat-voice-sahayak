# Demo video script (target 2:40, hard limit under 3:00)

**Rule for this whole video:** the data is SAMPLE (made-up). Say so out loud once, and keep the on-screen
caption "SAMPLE DATA - demo only" visible whenever a price or AQI is heard. Do not describe numbers as real prices.

> Not rehearsed on a real phone yet. Do at least one full dry run, with the trial-account behaviour below, and
> adjust the timings.

## Before you record (checklist)

1. Server deployed (or tunnelled) with `PUBLIC_BASE_URL` set, `DATA_MODE=sample`. **Open `/health` a minute before** (free hosting sleeps; a cold start can exceed Twilio's webhook patience and the call would drop).
2. The phone you dial *from* is a **verified** number (trial accounts only call/receive verified numbers). A trial account plays a short Twilio message before our greeting: practise the opening with it so the greeting still starts inside ~15 s, or record the call once, then use that clip.
3. For the SMS shot: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` set, and the caller number verified. If not set up, **skip the SMS shot and do not mention an SMS arriving**; show nothing instead of faking it.
4. Screen layout: phone on speaker in frame (or screen-mirrored), plus the dashboard (`/dashboard`) open on a second window. Start with a clean store (new `STORE_PATH` or restart the service) so counts are small and readable. Make sure the demo number has **no** earlier call from the same phone (otherwise it will be greeted as returning at 0:15).
5. Quiet room, speaker volume up, speak slowly. Have the keypad fallback ready (digits work on every turn).

## Script

| Time | On screen | You say / do (exact) | Agent says |
|---|---|---|---|
| **0:00-0:15** | Phone dialling the number, speaker on. Caption: *Bharat Voice Sahayak, live call* | **Voice-over, while dialling:** "Yeh ek normal phone call hai, koi app nahi. Main abhi call kar raha hoon." (If you are not Hindi-speaking in the video: "This is a plain phone call, no app. I'm calling it right now.") | (ringing, then trial notice if any, then) "Namaste! Bharat Voice Sahayak mein aapka swagat hai..." |
| 0:15-0:40 | Caption: *SAMPLE DATA - demo only* | **Say into the phone:** "Meerut mein gehun ka bhaav" | Spoken sample answer: SAMPLE notice, range and modal price, data date, source |
| | | **Voice-over (English):** "Note it tells the caller this is sample demo data, and it gives the data date and source. The real design uses BharatData open data; the numbers you hear today are made up." | |
| 0:40-1:00 | | **Say:** "Delhi ka AQI" | AQI answer with category and advice, again labelled SAMPLE |
| 1:00-1:30 | | **Press `3`** (callback). Then **say:** "shaam" (or press `3` again) | "Theek hai. Maine aapke liye shaam ka callback note kar liya hai. Dhyan dijiye, yeh abhi demo service hai, isliye asli callback nahi aayega." |
| | | **Voice-over:** "It books a callback slot and is honest that it only records the request for now." | |
| 1:30-1:40 | | **Press `0`** to hang up. | "Dhanyavaad..." |
| 1:40-1:55 | Phone shows the incoming SMS (**only if SMS is really configured**) | **Voice-over:** "After an answer, it can text a short summary. The text carries the same SAMPLE label." | |
| 1:55-2:20 | Dial again. | **Voice-over:** "Same number again: it remembers me." Then **press `1`** | "Pichhli baar aapne ... poochha tha. Wahi phir se sunne ke liye ek dabaiye..." then repeats the answer |
| 2:20-2:45 | Switch to `/dashboard` | **Voice-over:** "Every turn is logged. The dashboard shows calls, the callback booking, outcomes, how many answers came from sample versus live data, and the server's processing time per turn. Phone numbers are masked." Point at the SAMPLE banner and counters. | |
| 2:45-2:55 | Architecture slide (one line: Caller -> Twilio `<Gather>` -> Node webhook -> BharatData / SAMPLE) | **Voice-over:** "Built on Twilio Voice and SMS with zero dependencies. Next: real BharatData, real callbacks, more languages." | |

Total about 2:55 at the slowest. If you run long, cut the SMS shot (1:40-1:55) and the second AQI query first.
Do not claim accuracy, latency numbers, user counts or "live prices" in the voice-over: none of these have been measured.

## If speech recognition mishears

Use the keypad on the spot: it is part of the design. Menu `1` mandi, `2` AQI, `3` callback, `0` end.
Say one line, "Agar boli samajh na aaye to number dabaa sakte hain" ("if speech isn't understood, you can press a key"), and carry on.

## Fallback if the live call fails

Decide in advance; do not improvise.

1. **First 15 seconds fail (no ring, drops, cold start):** stop, open `/health` until it answers, retry once. If it fails twice, switch to option 2.
2. **Pre-recorded call (best):** the day before, record one clean successful call (screen-record the phone on speaker, with dashboard). Use that clip, and put a small caption "recorded call". Do not present a recording as live.
3. **No working Twilio setup at all:** show the same flow by simulating Twilio's webhooks locally, and *say that is what it is*: "Twilio isn't in the loop in this clip; I'm sending the same requests Twilio would send." Terminal commands (server on `localhost:3000`):

   ```sh
   curl -s -X POST localhost:3000/voice --data-urlencode 'From=+919876543210'
   curl -s -X POST 'localhost:3000/voice/respond?step=await_intent&retries=0' \
     --data-urlencode 'From=+919876543210' --data-urlencode 'SpeechResult=Meerut mein gehun ka bhaav'
   curl -s -X POST 'localhost:3000/voice/respond?step=await_intent&retries=0' \
     --data-urlencode 'From=+919876543210' -d 'Digits=3'
   curl -s -X POST 'localhost:3000/voice' --data-urlencode 'From=+919876543210'   # now the returning-caller greeting
   ```
   then open `http://localhost:3000/dashboard`. In the voice-over, read the TwiML text lines aloud so the video still shows what the caller would hear.
4. **SMS did not arrive:** say nothing about SMS, or show the dashboard's SMS counter (`dry-run`) and say "SMS needs credentials; here it is in dry-run".
