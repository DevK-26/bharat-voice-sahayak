# Hindi and Hinglish review notes (for a native reader)

Every line a caller can hear, with what it is for and whether it sounds natural. **No spoken line has been rewritten.**
The one change since this review was written (31 Dec 2026) is in code, not wording: the place in a price answer is now built by
`spokenPlace` in `src/conversation.js`, which leaves out the state when it only repeats the mandi name, so the Delhi onion row is
spoken "Delhi mandi mein" instead of "Delhi, Delhi mandi mein" (K32). The SMS summary (S1) uses the same helper, so its place
reads "Delhi" rather than "Delhi, Delhi". Every line below still reads as written, and native review is still pending.
This is a list of questions for a native Hindi speaker (ideally one who has used a bank or government phone menu), not a
set of corrections. A suggestion below is a starting point for that reviewer, not an answer.

Sources: `src/i18n.js` (Hinglish in Roman script, Hindi in Devanagari, English), the AQI advice in `src/data/bharatdata.js`
(Hinglish) and `src/i18n.js` (`AQI_TEXT`, Hindi), the SMS text in `src/sms.js`, and the Hindi on the landing page.
English lines are not reviewed here.

Verdicts: **OK** reads natural. **CHECK** a native reader should decide. **FIX?** most likely to cause confusion or sound wrong.

If you change a Hinglish line, run `npm run sync:landing` (the landing page records the server's replies) and `npm test`.
Several tests quote these lines.

## Read these first (the ones most likely to matter on a real call)

1. **Will the voice read Roman-script Hinglish correctly?** The default language speaks Roman letters ("dabaiye",
   "bhaav") through a `hi-IN` voice. Whether a given Twilio voice reads those as Hindi sounds or as English phonetics is
   **unknown and untested**: no real call has been made. It decides whether the default is usable. If it sounds wrong, set
   `DEFAULT_LANG=hindi` (Devanagari) and re-listen. Choose `TWILIO_VOICE` on the first call, by ear.
2. **Gender of the speaker.** "bata sakta hoon", "andaaza nahi laga sakta" are masculine. If the chosen voice is female the
   caller hears a mismatch. See rows K10, K28 and K29.
3. **"Uttar Pradesh mandi mein"** (K32). The state is spoken as part of the mandi name ("Meerut, Uttar Pradesh mandi mein").
   The duplicate for the Delhi onion row ("Delhi, Delhi mandi mein") is fixed in code as of 31 Dec 2026, in the spoken answer and in the SMS; the word order is still open.
4. **"shoonya dabaiye"** (K1). Is "zero" more natural than "shoonya" for the caller?
5. **"Aam bhaav"** for the modal price (K34). "Aam" also means mango and "ordinary". Is there a plainer farmer's word?
6. **Numbers and times read aloud** ("2350", "09:00 baje") are handed to the voice as digits. Whether it says them in Hindi,
   in English, or digit by digit is unknown (K33, K35).

## Spoken lines

Format: key in `src/i18n.js`. Hindi (Devanagari) lines are shown only where they differ in a way worth a note.

| # | Key | What it is for | Hinglish (Roman) line | Verdict and note |
|---|---|---|---|---|
| K1 | `greeting` | First thing a caller hears: welcome and the menu | "Namaste! Bharat Voice Sahayak mein aapka swagat hai. Mandi bhaav ke liye ek dabaiye ya mandi boliye. Hawa ki quality, yaani AQI, ke liye do dabaiye ya AQI boliye. Callback book karne ke liye teen dabaiye ya callback boliye. Khatam karne ke liye shoonya dabaiye." | **CHECK.** Flow is natural and "Hawa ki quality, yaani AQI" is a good gloss. "shoonya" is formal: try "zero dabaiye". The whole greeting is long (about five options before the caller can answer); is it too long for a noisy line? The caller can interrupt (`bargeIn`). Hindi: "खत्म करने के लिए शून्य दबाइए" same note |
| K2 | `lang_offer` | Appended to the greeting to offer English or Hindi | " For English, press eight. Hindi mein sunne ke liye nau dabaiye." | **FIX?** In the Hinglish default the caller is already hearing Hindi, so "Hindi mein sunne ke liye nau" is ambiguous: key 9 changes to Devanagari wording, which may sound identical. Useful only if the Roman reading is bad (see read-first item 1). Consider dropping it from the Hinglish default, or saying what changes. The Hindi variant offers English only ("अंग्रेज़ी के लिए आठ दबाइए"), which is fine |
| K3 | `greeting_returning` | Greeting for a returning caller | "Namaste! Bharat Voice Sahayak mein aapka dobara swagat hai." | **OK.** "Phir se swagat" is also common |
| K4 | `intent_prompt` | The menu again after an answer, and after "help" | "Mandi bhaav ke liye ek dabaiye ya mandi boliye. AQI ke liye do dabaiye ya AQI boliye. Callback ke liye teen dabaiye." | **OK.** Note it does not repeat "0 to end" or language keys: intended, to keep it short |
| K5 | `slot_prompt` | Ask when the callback should be | "Aapko callback kis samay chahiye? Subah ke liye ek dabaiye, dopahar ke liye do, shaam ke liye teen. Ya subah, dopahar ya shaam boliye." | **OK.** Natural |
| K6 | `booking_demo_notice` | Honest note that no one will phone back | "Dhyan dijiye, yeh abhi demo service hai, isliye asli callback nahi aayega." | **OK.** Clear. Keep this line in any rewording: it is the honesty line |
| K7 | `retry` | Not understood, ask again | "Samajh nahi aaya, phir se boliye." | **OK.** Natural. Spoken before the question is repeated |
| K8 | `give_up` | Ending after two failed tries | "Maaf kijiye, mujhe samajh nahi aaya. Kripya thodi der baad dobara call kijiye. Dhanyavaad!" | **CHECK.** "Kripya" is formal (fine for a service line). Does it tell the caller keys work? It might help to say "ya number dabaiye" earlier, on the retry, not here |
| K9 | `goodbye` | Ending the call | "Dhanyavaad! Bharat Voice Sahayak istemal karne ke liye shukriya. Namaste!" | **CHECK.** "Dhanyavaad" and "shukriya" back to back is redundant. One thank-you would be cleaner |
| K10 | `help` | What it can do, with examples | "Main mandi ke bhaav aur shehar ka AQI bata sakta hoon, aur callback ka samay note kar sakta hoon. Jaise, Meerut mein gehun ka bhaav, ya Delhi ka AQI." | **CHECK.** Masculine "sakta hoon" (read-first item 2). Otherwise natural |
| K11 | `follow_up` | After every answer | "Aur kuch jaanna hai?" | **OK.** Natural |
| K12 | `no_input` | After silence, before the question is asked again | "Mujhe koi jawab nahi mila." | **FIX?** Reads as "I did not get any answer", which is slightly cold and unclear about who failed. Try: "Mujhe kuch sunai nahi diya" or "Aapki awaaz nahi aayi" |
| K13 | `prompt_crop` | Ask which crop | "Kaun si fasal ka bhaav chahiye? Jaise gehun, tamatar, pyaaz ya aalu." | **CHECK.** "Kaun si fasal ka" is common speech, but "Kis fasal ka" is the grammatical form (the Hindi line already says "कौन सी फसल का": confirm which you want in both) |
| K14 | `prompt_crop_city` | Ask crop and place together | "Kaun si fasal, aur kaun si mandi ya shehar? Jaise, Meerut mein gehun." | **OK.** Natural |
| K15 | `prompt_city_aqi` | Ask which city's AQI | "Kaun se shehar ka AQI chahiye? Jaise Delhi ya Meerut." | **CHECK.** Inconsistent with the Hindi line, which says "किस शहर का". "Kis shehar ka" is the better form in both |
| K16 | `prompt_city_mandi` | Ask which mandi or city | "Kaun si mandi ya shehar mein? Jaise Meerut ya Delhi." | **OK.** |
| K17 | `shortcut_mandi` | Part of the returning-caller offer | "{city} mein {crop} ka bhaav", e.g. "Meerut mein gehun ka bhaav" | **OK.** |
| K18 | `shortcut_aqi` | Part of the returning-caller offer | "{city} ka AQI", e.g. "Delhi ka AQI" | **OK.** |
| K19 | `shortcut_prompt` | Offer to repeat the last question | "Pichhli baar aapne {asked} poochha tha. Wahi phir se sunne ke liye ek dabaiye. Kuch aur poochne ke liye do dabaiye. Khatam karne ke liye shoonya dabaiye." | **CHECK.** Natural, apart from "shoonya" (K1). "Pichhli baar" is clear |
| K20 | `sample_notice` | Spoken before every sample figure | "Dhyan dijiye, yeh SAMPLE data hai, sirf demo ke liye. Yeh asli jaankari nahi hai." | **CHECK.** Clear and honest. Two doubts: the English word "SAMPLE" might be spelled out or read oddly by a Hindi voice, and "sample data" may be unfamiliar to some callers. Alternative: "yeh namoone ka data hai, asli nahi". Keep the "not real" statement whatever the wording |
| K21 | `live_unavailable` | Added before the sample notice when live data failed | "Live data abhi nahi mil paya." | **CHECK.** "Live data" is jargon. Alternative: "Taaza jaankari abhi nahi mil paayi" |
| K22 | `mandi_head` | Opens a price answer | "{crop} ka bhaav, {where} mandi mein, {date} ka." | **FIX?** See K32 and K33 |
| K23 | `mandi_range` | Lowest and highest price | "Kam se kam 2350 rupaye, zyada se zyada 2550 rupaye." | **CHECK.** Natural phrasing, but the unit ("per quintal") is only said in the next sentence. A farmer may want it here |
| K24 | `mandi_modal` | The modal price | "Aam bhaav 2450 rupaye prati quintal hai." | **FIX?** See K34 |
| K25 | `aqi_head` | Opens an AQI answer | "{city} ka AQI {aqi} hai{when}." with `{when}` = ", 1 December 2026, 09:00 baje ka" | **CHECK.** Reads as "Delhi ka AQI 245 hai, 1 December 2026, 09:00 baje ka." The trailing "ka" and the clock format are stiff (K35) |
| K26 | `aqi_category` | Category and advice | "Category: Poor. Hawa kharab hai. Bahar zyada der rehne se bachein, aur bacche aur bujurg ghar mein rahein." | **FIX?** "Category: Poor" drops into English, and "Satisfactory" and "Moderate" are not words many callers use. The advice sentence already carries the meaning. Consider the Hindi band names (the Hindi variant does: "श्रेणी: ख़राब") |
| K27 | `source` | The data source, spoken after the figures | "Source: SAMPLE data demo only." (live: "Source: BharatData, daily mandi prices Agmarknet.") | **FIX?** "Source" is an English word and the colon makes it a label, not a sentence. Alternatives: "Yeh jaankari ... se hai." The live label is also long and in English |
| K28 | `mandi_not_found` | No matching row | "Mujhe {city} mein {crop} ka bhaav nahi mila. Main andaaza nahi laga sakta. Aap dobara koshish kar sakte hain." | **CHECK.** Honest and clear. "Main andaaza nahi laga sakta" is masculine and blunt. Alternative: "Andaaza lagana theek nahi hoga" |
| K29 | `aqi_not_found` | No matching AQI | "Mujhe {city} ka AQI nahi mila. Main andaaza nahi laga sakta. Aap dobara koshish kar sakte hain." | **CHECK.** Same as K28 |
| K30 | `booked` | Callback confirmed | "Theek hai. Maine aapke liye {slot} ka callback note kar liya hai. {notice}" | **OK.** Natural ("shaam ka callback") |
| K31 | `error_apology` | Any unexpected failure | "Maaf kijiye, kuch gadbad ho gayi. Kripya thodi der baad dobara call kijiye." | **OK.** |
| K36 | `busy` | Rate limited | "Abhi bahut zyada calls hain. Kripya thodi der baad dobara call kijiye. Dhanyavaad!" | **OK.** |

### Pieces assembled into a reply (these produce the odd readings above)

| # | What | Example of what is spoken | Note |
|---|---|---|---|
| K32 | `where` = mandi + state | "Meerut, Uttar Pradesh mandi mein"; the Delhi onion row was "Delhi, Delhi mandi mein" before 31 Dec 2026 and is now "Delhi mandi mein" | **FIX?** The state sounds like part of the mandi's name. Try the mandi name, then the state after it ("Meerut mandi, Uttar Pradesh mein"). **Duplication fixed 31 Dec 2026 in the spoken answer only:** a state that repeats the mandi name, or that the mandi name already contains, is now said once (all three languages; word order untouched, so this row stays open for the native reviewer). The SMS text still builds its place the old way and says "Delhi, Delhi" |
| K33 | `date_format` | "1 December 2026" (Hindi: "1 दिसंबर 2026"), then a trailing "ka" in `mandi_head` | **CHECK.** The month stays English in Hinglish, which is probably fine, but "1 December 2026 ka." leaves the sentence hanging. Alternative: "1 December 2026 ko ... ka bhaav". Also "2026" read as a number, not digits? Unknown |
| K34 | modal price wording ("Aam bhaav") | "Aam bhaav 2450 rupaye prati quintal hai." | **FIX?** The modal price is the price at which most trades happened. "Aam" can mean "common" or "mango". Is there a farmer's phrase for it ("ausat", "zyadatar isi bhaav par")? "Prati quintal" is formal; many say "quintal" or "per quintal" |
| K35 | `date_time` | "1 December 2026, 09:00 baje" | **CHECK.** A 24-hour clock read as "09:00" may come out as "nine zero zero" or "zero nine". "Subah 9 baje" is what people say |

## AQI health advice (Hinglish, spoken in the default language)

From `src/data/bharatdata.js`. The Hindi variants are in `AQI_TEXT` in `src/i18n.js`.

| # | Band | Hinglish advice | Verdict and note |
|---|---|---|---|
| A1 | Good | "Hawa saaf hai. Bahar aaram se ghoom sakte hain." | **OK.** |
| A2 | Satisfactory | "Hawa theek hai. Saans ke mareez thoda dhyan rakhein." | **OK.** "Satisfactory" as a spoken label is the issue (K26) |
| A3 | Moderate | "Dama ya dil ke mareez, bacche aur bujurg bahar zyada der na rahein." | **OK.** |
| A4 | Poor | "Hawa kharab hai. Bahar zyada der rehne se bachein, aur bacche aur bujurg ghar mein rahein." | **OK.** Clear and useful |
| A5 | Very Poor | "Hawa bahut kharab hai. Bahar jaana kam karein aur mask pehnein." | **CHECK.** A mask is advice, but a plain cloth mask may not help against fine dust; a native or health reviewer should decide the wording. Not a language issue |
| A6 | Severe | "Hawa bahut khatarnaak hai. Ghar ke andar rahein, bahar na niklein." | **OK.** |

Hindi advice (A1 to A6 in Devanagari): reads natural. "संतोषजनक" (satisfactory) and "मध्यम" (moderate) are the formal band
names and may sound like a notice board; a plainer word might be better for a spoken label. **CHECK.**

## SMS text (Roman script, ASCII, sent after an answer or booking)

From `src/sms.js`. Not yet sent to a real phone.

| # | Line | Verdict and note |
|---|---|---|
| S1 | "Bharat Voice Sahayak: [SAMPLE DATA - sirf demo ke liye, asli bhaav/AQI nahi hai] gehun ka bhaav, Meerut, Uttar Pradesh, data date 1 December 2026. Kam se kam Rs 2350, zyada se zyada Rs 2550. Aam bhaav Rs 2450 prati quintal. Source: SAMPLE data (demo only)." | **CHECK.** Same notes as K27, K32 and K34. "data date" is English; "Source:" is English |
| S2 | "... Delhi ka AQI 245 (Poor), data date 1 December 2026, 09:00 baje. Hawa kharab hai. ... Source: ..." | **CHECK.** Same notes as K26 and K35 |
| S3 | "Bharat Voice Sahayak: aapki callback request shaam ke liye note kar li gayi hai. (Demo service: asli callback abhi nahi hoga.)" | **OK.** Natural. "request note kar li gayi" is standard in SMS Hinglish |
| S4 | the sample label: "[SAMPLE DATA - sirf demo ke liye, asli bhaav/AQI nahi hai]" | **OK.** Clear. Keep the "not real" statement |

## Names callers hear (`NAMES` in `src/i18n.js`)

Crops: gehun, tamatar, pyaaz, aalu, chawal, dhaan (Devanagari: गेहूं, टमाटर, प्याज, आलू, चावल, धान). Cities in Roman as in
English; Devanagari मेरठ, दिल्ली, आगरा, मुंबई, बेंगलुरु, लखनऊ, जयपुर, पटना, कोलकाता, चेन्नई, हैदराबाद, पुणे.
Slots: subah, dopahar, shaam (सुबह, दोपहर, शाम). **OK.** One question: "chawal" and "dhaan" are both offered; a farmer may
say "dhaan" for paddy and "chawal" for milled rice (the code treats them as separate crops, correctly).

## On the landing page

| # | Line (where) | Verdict and note |
|---|---|---|
| L1 | "गेहूं का भाव? दिल्ली की हवा? फ़ोन पर पूछिए।" (hero) | **CHECK.** Written for the page, not spoken. "फ़ोन पर पूछिए" is natural; "दिल्ली की हवा" asks about the air in general |
| L2 | "गेहूं का भाव", "gehun ka bhaav", "wheat price" (rules section) | **OK.** Three spellings of one question |
| L3 | "दिल्ली का AQI" (demo chip, who-calls table) | **OK.** Matches what a caller would say |
| L4 | "यह एक फ़ोन सेवा है। फ़ोन करके बोलिए या नंबर दबाइए, और अपनी फ़सल का मंडी भाव या शहर की हवा (AQI) पूछिए। जवाब के साथ आँकड़े की तारीख़ और जानकारी का स्रोत भी बताया जाता है। इस पेज पर दिखाए गए सारे भाव और AQI नमूने (SAMPLE) के हैं, असली नहीं। फ़ोन नंबर अभी जुड़ा नहीं है।" (hero explainer, written for a Hindi-speaking relative of a caller) | **CHECK.** Written in this pass for the page, not by a native speaker. Is "आँकड़े" the right word for figures, "जानकारी का स्रोत" clear, and "नमूने" a good Hindi for SAMPLE? Keep the last two sentences (sample, and no number yet) whatever else changes |

## Typos

**None found.** Every key in all three languages was read. No clear typo was fixed in this pass, so the spoken strings are
exactly as they were. The inconsistencies above (for example "Kaun se shehar" against "किस शहर") are
choices for the reviewer, not typos.

## Suggested review order for the reviewer

1. Listen to the real greeting on the first real call, in Hinglish and then with `DEFAULT_LANG=hindi`.
2. Decide the speaker's gender and fix K10, K28 and K29 together.
3. Settle K32 to K35 (how a price answer is phrased and how numbers and dates are said). They affect every answer.
4. Then the small ones: K1/K19 "shoonya", K9, K12, K13, K15, K20, K21, K27.
