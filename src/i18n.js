// String table for everything the caller HEARS. Three variants per key:
//   hinglish (default, Roman script), hindi (Devanagari), english.
// SMS summaries are deliberately NOT here: they stay ASCII Hinglish (GSM-7, cheaper, readable everywhere).
//
// Rules:
//  - the hinglish strings are the original, tested wording: change them only on purpose;
//  - every key exists in every language (test/i18n.test.js enforces it);
//  - `{name}` placeholders are filled by t(lang, key, vars); a missing key falls back to hinglish, never to
//    reading a key name aloud;
//  - nothing here is data: prices, AQI values, dates and sources are filled in by the caller of t().

export const LANGS = ['hinglish', 'hindi', 'english'];
export const DEFAULT_LANG = 'hinglish';

const ALIASES = {
  hinglish: 'hinglish', 'hi-latn': 'hinglish',
  hindi: 'hindi', hi: 'hindi', 'hi-in': 'hindi',
  english: 'english', en: 'english', 'en-in': 'english',
};

/** 'English ' -> 'english'; anything unknown -> undefined (so callers can apply their own default). */
export function normalizeLang(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return Object.hasOwn(ALIASES, v) ? ALIASES[v] : undefined;
}

/** Twilio `language` attribute for a spoken language. English uses en-IN; Hinglish/Hindi use TWILIO_LANGUAGE. */
export function speechLocale(lang, configured = 'hi-IN') {
  return lang === 'english' ? 'en-IN' : configured;
}

const hinglish = {
  // greeting and menus
  greeting:
    'Namaste! Bharat Voice Sahayak mein aapka swagat hai. ' +
    'Mandi bhaav ke liye ek dabaiye ya mandi boliye. ' +
    'Hawa ki quality, yaani AQI, ke liye do dabaiye ya AQI boliye. ' +
    'Callback book karne ke liye teen dabaiye ya callback boliye. ' +
    'Khatam karne ke liye shoonya dabaiye.',
  lang_offer: ' For English, press eight. Hindi mein sunne ke liye nau dabaiye.',
  greeting_returning: 'Namaste! Bharat Voice Sahayak mein aapka dobara swagat hai.',
  intent_prompt:
    'Mandi bhaav ke liye ek dabaiye ya mandi boliye. AQI ke liye do dabaiye ya AQI boliye. ' +
    'Callback ke liye teen dabaiye.',
  slot_prompt:
    'Aapko callback kis samay chahiye? Subah ke liye ek dabaiye, dopahar ke liye do, shaam ke liye teen. Ya subah, dopahar ya shaam boliye.',
  booking_demo_notice: 'Dhyan dijiye, yeh abhi demo service hai, isliye asli callback nahi aayega.',
  retry: 'Samajh nahi aaya, phir se boliye.',
  give_up: 'Maaf kijiye, mujhe samajh nahi aaya. Kripya thodi der baad dobara call kijiye. Dhanyavaad!',
  goodbye: 'Dhanyavaad! Bharat Voice Sahayak istemal karne ke liye shukriya. Namaste!',
  help:
    'Main mandi ke bhaav aur shehar ka AQI bata sakta hoon, aur callback ka samay note kar sakta hoon. ' +
    'Jaise, Meerut mein gehun ka bhaav, ya Delhi ka AQI.',
  follow_up: 'Aur kuch jaanna hai? ',
  no_input: 'Mujhe koi jawab nahi mila.',
  // slot filling prompts
  prompt_crop: 'Kaun si fasal ka bhaav chahiye? Jaise gehun, tamatar, pyaaz ya aalu.',
  prompt_crop_city: 'Kaun si fasal, aur kaun si mandi ya shehar? Jaise, Meerut mein gehun.',
  prompt_city_aqi: 'Kaun se shehar ka AQI chahiye? Jaise Delhi ya Meerut.',
  prompt_city_mandi: 'Kaun si mandi ya shehar mein? Jaise Meerut ya Delhi.',
  // returning-caller shortcut
  shortcut_mandi: '{city} mein {crop} ka bhaav',
  shortcut_aqi: '{city} ka AQI',
  shortcut_prompt:
    'Pichhli baar aapne {asked} poochha tha. Wahi phir se sunne ke liye ek dabaiye. ' +
    'Kuch aur poochne ke liye do dabaiye. Khatam karne ke liye shoonya dabaiye.',
  // answers
  sample_notice: 'Dhyan dijiye, yeh SAMPLE data hai, sirf demo ke liye. Yeh asli jaankari nahi hai. ',
  live_unavailable: 'Live data abhi nahi mil paya. ',
  mandi_head: '{crop} ka bhaav, {where} mandi mein, {date} ka. ',
  mandi_range: 'Kam se kam {min} rupaye, zyada se zyada {max} rupaye. ',
  mandi_modal: 'Aam bhaav {modal} rupaye prati quintal hai. ',
  aqi_head: '{city} ka AQI {aqi} hai{when}. ',
  aqi_when: ', {date} ka',
  aqi_category: 'Category: {category}. {advice} ',
  source: 'Source: {source}.',
  mandi_not_found:
    'Mujhe {city} mein {crop} ka bhaav nahi mila. Main andaaza nahi laga sakta. Aap dobara koshish kar sakte hain.',
  aqi_not_found: 'Mujhe {city} ka AQI nahi mila. Main andaaza nahi laga sakta. Aap dobara koshish kar sakte hain.',
  booked: 'Theek hai. Maine aapke liye {slot} ka callback note kar liya hai. {notice} ',
  // dates
  date_time: '{date}, {hh}:{mm} baje',
  date_format: '{d} {month} {y}',
  // errors
  error_apology: 'Maaf kijiye, kuch gadbad ho gayi. Kripya thodi der baad dobara call kijiye.',
  busy: 'Abhi bahut zyada calls hain. Kripya thodi der baad dobara call kijiye. Dhanyavaad!',
};

const hindi = {
  greeting:
    'नमस्ते! भारत वॉइस सहायक में आपका स्वागत है। ' +
    'मंडी भाव के लिए एक दबाइए या मंडी बोलिए। ' +
    'हवा की गुणवत्ता, यानी AQI, के लिए दो दबाइए या AQI बोलिए। ' +
    'कॉलबैक बुक करने के लिए तीन दबाइए या कॉलबैक बोलिए। ' +
    'खत्म करने के लिए शून्य दबाइए।',
  lang_offer: ' अंग्रेज़ी के लिए आठ दबाइए।',
  greeting_returning: 'नमस्ते! भारत वॉइस सहायक में आपका दोबारा स्वागत है।',
  intent_prompt: 'मंडी भाव के लिए एक दबाइए या मंडी बोलिए। AQI के लिए दो दबाइए या AQI बोलिए। कॉलबैक के लिए तीन दबाइए।',
  slot_prompt: 'आपको कॉलबैक किस समय चाहिए? सुबह के लिए एक दबाइए, दोपहर के लिए दो, शाम के लिए तीन। या सुबह, दोपहर या शाम बोलिए।',
  booking_demo_notice: 'ध्यान दीजिए, यह अभी डेमो सेवा है, इसलिए असली कॉलबैक नहीं आएगा।',
  retry: 'समझ नहीं आया, फिर से बोलिए।',
  give_up: 'माफ़ कीजिए, मुझे समझ नहीं आया। कृपया थोड़ी देर बाद दोबारा कॉल कीजिए। धन्यवाद!',
  goodbye: 'धन्यवाद! भारत वॉइस सहायक इस्तेमाल करने के लिए शुक्रिया। नमस्ते!',
  help:
    'मैं मंडी के भाव और शहर का AQI बता सकता हूं, और कॉलबैक का समय नोट कर सकता हूं। ' +
    'जैसे, मेरठ में गेहूं का भाव, या दिल्ली का AQI।',
  follow_up: 'और कुछ जानना है? ',
  no_input: 'मुझे कोई जवाब नहीं मिला।',
  prompt_crop: 'कौन सी फसल का भाव चाहिए? जैसे गेहूं, टमाटर, प्याज या आलू।',
  prompt_crop_city: 'कौन सी फसल, और कौन सी मंडी या शहर? जैसे, मेरठ में गेहूं।',
  prompt_city_aqi: 'किस शहर का AQI चाहिए? जैसे दिल्ली या मेरठ।',
  prompt_city_mandi: 'कौन सी मंडी या शहर में? जैसे मेरठ या दिल्ली।',
  shortcut_mandi: '{city} में {crop} का भाव',
  shortcut_aqi: '{city} का AQI',
  shortcut_prompt:
    'पिछली बार आपने {asked} पूछा था। वही फिर से सुनने के लिए एक दबाइए। ' +
    'कुछ और पूछने के लिए दो दबाइए। खत्म करने के लिए शून्य दबाइए।',
  sample_notice: 'ध्यान दीजिए, यह SAMPLE डेटा है, सिर्फ़ डेमो के लिए। यह असली जानकारी नहीं है। ',
  live_unavailable: 'लाइव डेटा अभी नहीं मिल पाया। ',
  mandi_head: '{crop} का भाव, {where} मंडी में, {date} का। ',
  mandi_range: 'कम से कम {min} रुपये, ज़्यादा से ज़्यादा {max} रुपये। ',
  mandi_modal: 'आम भाव {modal} रुपये प्रति क्विंटल है। ',
  aqi_head: '{city} का AQI {aqi} है{when}। ',
  aqi_when: ', {date} का',
  aqi_category: 'श्रेणी: {category}। {advice} ',
  source: 'स्रोत: {source}।',
  mandi_not_found: 'मुझे {city} में {crop} का भाव नहीं मिला। मैं अंदाज़ा नहीं लगा सकता। आप दोबारा कोशिश कर सकते हैं।',
  aqi_not_found: 'मुझे {city} का AQI नहीं मिला। मैं अंदाज़ा नहीं लगा सकता। आप दोबारा कोशिश कर सकते हैं।',
  booked: 'ठीक है। मैंने आपके लिए {slot} का कॉलबैक नोट कर लिया है। {notice} ',
  date_time: '{date}, {hh}:{mm} बजे',
  date_format: '{d} {month} {y}',
  error_apology: 'माफ़ कीजिए, कुछ गड़बड़ हो गई। कृपया थोड़ी देर बाद दोबारा कॉल कीजिए।',
  busy: 'अभी बहुत ज़्यादा कॉल हैं। कृपया थोड़ी देर बाद दोबारा कॉल कीजिए। धन्यवाद!',
};

const english = {
  greeting:
    'Hello! Welcome to Bharat Voice Sahayak. ' +
    'For mandi crop prices, press one or say mandi. ' +
    'For air quality, AQI, press two or say AQI. ' +
    'To book a callback, press three or say callback. ' +
    'To end the call, press zero.',
  lang_offer: ' For Hindi, press nine.',
  greeting_returning: 'Hello! Welcome back to Bharat Voice Sahayak.',
  intent_prompt: 'For mandi prices, press one or say mandi. For AQI, press two or say AQI. For a callback, press three.',
  slot_prompt:
    'When would you like the callback? Press one for morning, two for afternoon, three for evening. Or say morning, afternoon or evening.',
  booking_demo_notice: 'Please note, this is a demo service for now, so no real callback will come.',
  retry: 'Sorry, I did not understand. Please say it again.',
  give_up: 'Sorry, I could not understand. Please call again in a little while. Thank you!',
  goodbye: 'Thank you for using Bharat Voice Sahayak. Goodbye!',
  help:
    'I can tell you mandi crop prices and a city AQI, and note down a callback time. ' +
    'For example, wheat price in Meerut, or Delhi AQI.',
  follow_up: 'Would you like to know anything else? ',
  no_input: 'I did not get any answer.',
  prompt_crop: 'Which crop price do you want? For example wheat, tomato, onion or potato.',
  prompt_crop_city: 'Which crop, and which mandi or city? For example, wheat in Meerut.',
  prompt_city_aqi: 'Which city AQI do you want? For example Delhi or Meerut.',
  prompt_city_mandi: 'Which mandi or city? For example Meerut or Delhi.',
  shortcut_mandi: '{crop} price in {city}',
  shortcut_aqi: 'the AQI of {city}',
  shortcut_prompt:
    'Last time you asked for {asked}. To hear that again, press one. ' +
    'To ask something else, press two. To end the call, press zero.',
  sample_notice: 'Please note, this is SAMPLE data, for demo only. It is not real information. ',
  live_unavailable: 'Live data is not available right now. ',
  mandi_head: '{crop} price, in {where} mandi, as of {date}. ',
  mandi_range: 'Lowest {min} rupees, highest {max} rupees. ',
  mandi_modal: 'The usual price is {modal} rupees per quintal. ',
  aqi_head: 'The AQI of {city} is {aqi}{when}. ',
  aqi_when: ', as of {date}',
  aqi_category: 'Category: {category}. {advice} ',
  source: 'Source: {source}.',
  mandi_not_found: 'I could not find the {crop} price in {city}. I cannot guess. You can try again.',
  aqi_not_found: 'I could not find the AQI for {city}. I cannot guess. You can try again.',
  booked: 'Okay. I have noted your {slot} callback. {notice} ',
  date_time: '{date}, {hh}:{mm}',
  date_format: '{d} {month} {y}',
  error_apology: 'Sorry, something went wrong. Please call again in a little while.',
  busy: 'We are very busy right now. Please call again in a little while. Thank you!',
};

// ----------------------------------------------------- vocabulary (names the caller hears)

const NAMES = {
  hinglish: {
    crop: { wheat: 'gehun', tomato: 'tamatar', onion: 'pyaaz', potato: 'aalu', rice: 'chawal', paddy: 'dhaan' },
    city: { meerut: 'Meerut', delhi: 'Delhi', agra: 'Agra', mumbai: 'Mumbai', bengaluru: 'Bengaluru', lucknow: 'Lucknow', jaipur: 'Jaipur', patna: 'Patna', kolkata: 'Kolkata', chennai: 'Chennai', hyderabad: 'Hyderabad', pune: 'Pune' },
    slot: { morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  },
  hindi: {
    crop: { wheat: 'गेहूं', tomato: 'टमाटर', onion: 'प्याज', potato: 'आलू', rice: 'चावल', paddy: 'धान' },
    city: { meerut: 'मेरठ', delhi: 'दिल्ली', agra: 'आगरा', mumbai: 'मुंबई', bengaluru: 'बेंगलुरु', lucknow: 'लखनऊ', jaipur: 'जयपुर', patna: 'पटना', kolkata: 'कोलकाता', chennai: 'चेन्नई', hyderabad: 'हैदराबाद', pune: 'पुणे' },
    slot: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  },
  english: {
    crop: { wheat: 'wheat', tomato: 'tomato', onion: 'onion', potato: 'potato', rice: 'rice', paddy: 'paddy' },
    city: { meerut: 'Meerut', delhi: 'Delhi', agra: 'Agra', mumbai: 'Mumbai', bengaluru: 'Bengaluru', lucknow: 'Lucknow', jaipur: 'Jaipur', patna: 'Patna', kolkata: 'Kolkata', chennai: 'Chennai', hyderabad: 'Hyderabad', pune: 'Pune' },
    slot: { morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  },
};

/** Spoken name of a crop / city / slot key in `lang`; falls back to hinglish, then to the key itself. */
export function nameOf(lang, kind, key) {
  return NAMES[lang]?.[kind]?.[key] ?? NAMES.hinglish[kind]?.[key] ?? String(key ?? '');
}

export const MONTHS = {
  hinglish: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hindi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  english: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/**
 * AQI category label and health advice for the non-Hinglish languages. Hinglish keeps using the label/advice that
 * the data layer returns (unchanged wording). Keyed by the CPCB band id.
 */
export const AQI_TEXT = {
  hindi: {
    good: { label: 'अच्छी', advice: 'हवा साफ़ है। बाहर आराम से घूम सकते हैं।' },
    satisfactory: { label: 'संतोषजनक', advice: 'हवा ठीक है। सांस के मरीज़ थोड़ा ध्यान रखें।' },
    moderate: { label: 'मध्यम', advice: 'दमा या दिल के मरीज़, बच्चे और बुज़ुर्ग बाहर ज़्यादा देर न रहें।' },
    poor: { label: 'ख़राब', advice: 'हवा ख़राब है। बाहर ज़्यादा देर रहने से बचें, और बच्चे और बुज़ुर्ग घर में रहें।' },
    very_poor: { label: 'बहुत ख़राब', advice: 'हवा बहुत ख़राब है। बाहर जाना कम करें और मास्क पहनें।' },
    severe: { label: 'गंभीर', advice: 'हवा बहुत ख़तरनाक है। घर के अंदर रहें, बाहर न निकलें।' },
  },
  english: {
    good: { label: 'Good', advice: 'The air is clean. It is fine to be outdoors.' },
    satisfactory: { label: 'Satisfactory', advice: 'The air is acceptable. People with breathing problems should take some care.' },
    moderate: { label: 'Moderate', advice: 'People with asthma or heart disease, children and the elderly should not stay outdoors for long.' },
    poor: { label: 'Poor', advice: 'The air is bad. Avoid staying outside for long; children and the elderly should stay indoors.' },
    very_poor: { label: 'Very Poor', advice: 'The air is very bad. Reduce going outside and wear a mask.' },
    severe: { label: 'Severe', advice: 'The air is dangerous. Stay indoors and do not go out.' },
  },
};

// ------------------------------------------------------------------------------ lookup

export const STRINGS = { hinglish, hindi, english };

/** Fill `{name}` placeholders. Unknown placeholders become '' (never the literal braces). */
function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, name) => (vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : ''));
}

export function t(lang, key, vars) {
  const template = STRINGS[lang]?.[key] ?? STRINGS.hinglish[key];
  return typeof template === 'string' ? fill(template, vars) : '';
}

/** Words that, on their own, mean "switch the call to this language". */
export const LANG_WORDS = {
  english: ['english', 'angrezi', 'angreji', 'inglish', 'अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश', 'अंगरेजी'],
  hindi: ['hindi', 'हिंदी', 'हिन्दी'],
  hinglish: ['hinglish', 'हिंग्लिश', 'हिंगलिश'],
};

/** DTMF digits that switch language at the menu. (7 is intentionally unused; Hinglish is reachable by DEFAULT_LANG or speech.) */
export const LANG_DIGITS = { 8: 'english', 9: 'hindi' };
