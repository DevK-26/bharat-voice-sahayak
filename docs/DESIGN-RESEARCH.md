# Design research: landing page and submission

Short note on what was studied before redesigning `docs/index.html`, which patterns were applied, and what the research
did **not** establish. Patterns only: no assets, copy, layouts or code were copied from any site named here.

## What was consulted (and how much of it)

| Source | What was read | Used for |
|---|---|---|
| ElevenLabs homepage (fetched, structure summarised) | Hero with short headline + dense sub-line, two-button CTA pattern, interface-mockup demos instead of live embeds, repeated eyebrow / statement-headline / short paragraph / feature-grid template, a safety section | Section template; mockup-style demo; calm hierarchy |
| Vapi homepage (fetched, structure summarised) | Demo placed **immediately after the hero**, with a use-case switcher and a call button; a "hear for yourself" phone-number CTA; stats band; compliance/enterprise grid | Demo placement; "try it" as the primary action |
| Retell AI landing page (a third-party page breakdown in search results; the direct fetch failed) | Large-type headline beside a small live sample (transcript bubble and a "get a call" button) | Hero pairing of headline + sample transcript |
| Other voice-agent pages from search results (callback widget, "live demo, no sign-up, runs in your browser" labelling) | Demo labelling that tells the visitor the cost of trying it up front | "SIMULATION . SAMPLE data" badge on the demo |
| A hackathon judge's notes ("What judges actually score", dev.to) | Plain one-line opening, specific target user, a working demo over slides, honest known weaknesses, polish beyond readable UI does not move scores | Positioning, status section, audit below |
| WCAG 2.2 (Quick Reference and Understanding 2.5.8) | 1.4.3 text contrast 4.5:1, 1.4.11 non-text contrast 3:1, 1.4.10 reflow at 320 px, 1.4.12 text spacing, 2.5.8 target size at least 24x24 CSS px | Colour tokens, focus ring, tap targets, reflow |
| web.dev (`prefers-reduced-motion`; Core Web Vitals thresholds) | Make decorative motion opt-in under `no-preference`; JS animation needs `matchMedia`; LCP 2.5 s, CLS 0.1, INP 200 ms "good" thresholds | Motion policy; performance budget |

**Not established by this research** (said plainly so nothing here reads as more than it is):

- Awwwards' pages returned only listings, no analysis, so no "award-winning" typography or spacing numbers were taken from it.
- The Material 3 type-scale page returned no usable data. The type and spacing scales below are **our own decisions**
  (a roughly 1.25 modular scale and a 4 px base), not figures cited from a design system.
- Retell, and any live product behaviour (animation timing, copy), were not observed first-hand in a browser.
- Core Web Vitals were **not measured** for this page; the numbers above are targets taken from web.dev.

## Patterns applied

| Pattern | Where it shows up |
|---|---|
| **Typography.** System font stack with Devanagari fallbacks (no web-font request, works offline); ~1.25 modular scale as fluid `clamp()` steps; tight tracking on display sizes, 1.65 line height for body; `lang` attributes on Hindi/Latin-script Hindi spans | `--t-*` tokens; headings; `lang="hi"` on Devanagari text |
| **Spacing rhythm.** 4 px base, steps 4/8/12/16/24/32/48/64/96; sections at 96 px (64 px on small screens) so each idea gets its own screen | `--s1..s9` |
| **Colour.** Warm paper neutral, one brand green (fields / "go"), one saffron signal used sparingly; a distinct amber for SAMPLE so demo data is never mistaken for real data; full dark theme via `prefers-color-scheme` plus a manual toggle | `:root` tokens; `.tag`, `.badge` |
| **Hero composition.** One plain sentence of what it is and for whom, one supporting paragraph, one primary and one secondary action, then a phone with a real transcript so the product is visible without scrolling | `#top` |
| **Demo presentation.** The interactive call sits directly after the problem and call-flow sections, is labelled a simulation up front, uses chips for what the caller says/presses, shows the SMS as a dashed bubble, and ends with "call again" to demonstrate memory | `#demo` |
| **Architecture visual.** A single SVG with a text alternative (`role="img"`, title and desc) **plus** a numbered request-path list beside it, so the diagram is not the only carrier of meaning and mobile has a readable version | `#architecture` |
| **Call-flow visual.** Four numbered moves with branches, collapsing to a vertical sequence on small screens | `#call` |
| **Trust signals.** Only ones that exist: the recorded-from-real-code demo, a one-command reviewer check, test-backed claims, explicit shipped/next status, data-transparency statement. No logos, testimonials, ratings or usage numbers | `#why`, `#judges`, `#status` |
| **Motion.** Wave bars and the hero transcript loop run only under `prefers-reduced-motion: no-preference`; reduced motion gets one complete static frame; scroll reveal is a slide only (never opacity), so content is never hidden from print, screenshots or link previews | `@media (prefers-reduced-motion)`, `playHero()` |
| **Mobile.** Single column below 980 px, 48 px primary buttons, 40 px chips, nav collapsed to brand + demo + theme, diagram scrolls inside its own container, no horizontal page scroll at 390 px | media queries; verified by screenshot |
| **Accessibility.** Skip link, landmarks, one h1 and no skipped heading levels, 3 px focus ring (3:1 on every surface), native `details` FAQ, live region for the transcript, text-only DOM writes | `test/landing.test.js` |
| **Performance budget.** One file, inline CSS/JS, no external requests, no images, under 120 KB (about 74 KB raw, about 20 KB gzip today); targets from web.dev: LCP 2.5 s, CLS 0.1, INP 200 ms | size test; targets not measured |

## Hackathon-judge audit (findings, and what was done)

| Gap found in the previous version | Response |
|---|---|
| Positioning led with status caveats and process instead of the user problem | Rewritten around who it serves, then what a caller does; status moved to a neutral Shipped / Next section |
| No concrete "who" beyond a generic problem statement | Three situations (farmer, elderly caller, shopkeeper), labelled as design scenarios, not testimonials |
| A judge could not verify the claims quickly | `npm run judge`: one second, no setup, 12 checks on the real server's output |
| The simulated call's lines were hand-typed copies of the real replies | Recorded from the real server; `test/landing.test.js` fails on drift; `npm run sync:landing` regenerates |
| The demo showed only the happy path | Includes the unknown-crop "no number" case, keypad plus speech, SMS preview and the returning-caller call |
| Visuals were serviceable but flat: no hierarchy, no call-flow visual | New type scale, tokens, hero phone, call-flow, differentiators section |
| Personal details and apologetic framing in README, licence, structured data and supporting docs | Removed; private career/launch notes moved to the git-ignored `private/` folder |

## Still open (needs things only a live deployment can supply)

A real phone number, a demo video recorded from real calls, real BharatData output, and any usage evidence. These cannot
be produced by editing docs and are deliberately not simulated.

---

## 2026-12-30: submission-readiness pass

### How this section was produced (read this first)

**No web access was available in this pass.** The page fetch tool was not granted, so none of the sites below were opened,
and nothing here is a fresh observation of how they look today. The patterns come from the first pass above (which did
fetch ElevenLabs and Vapi and read third-party breakdowns) plus working knowledge of the other sites, and they are
described at the level of structure and habit, not pixels or copy. Where I am less sure of a detail it says "from memory".
No copy, asset, layout or code was taken from any of them. Re-check each against the live site before quoting any of it.

### Patterns adopted (each one is traced to a change in `docs/index.html`)

| # | Pattern (source) | What we do with it | Where |
|---|---|---|---|
| P1 | **Product output next to the headline** (Stripe's homepage and docs pair an explanation with a real request and response) | The hero's right column is the product's actual response: a transcript recorded from the running server, with a data-date and source slip under each answer | `#top` |
| P2 | **Speaker-labelled transcript instead of chat bubbles** (ElevenLabs agent demos and Retell's call views label each turn; third-party breakdowns, not re-fetched) | Turns are rows with a small caps label (CALLER, SAHAYAK, SMS) and no rounded bubbles. The caller's utterance is a highlighted phrase, the agent's line has a left rule | `.b`, hero card, `#demo` |
| P3 | **Demo straight after the hero, labelled for what it costs the visitor** (Vapi; "no sign-up, runs in your browser" style labels) | `#demo` is the second section. Its badge says "Simulation, SAMPLE data" and the line under it says it is recorded server output and no call is made | `#demo` |
| P4 | **Hairlines and one accent, not shadows and cards** (Linear) | Sections are separated by a 2 px ink rule; boxes use 1 px lines and no box-shadow; green is the only action colour | tokens, `section` |
| P5 | **Display type carries the hierarchy; tight tracking, long measure for body** (Linear, Stripe) | Serif display stack for headings (system serifs, no font request), system sans for body at 1.65, headings at -0.02em, text capped near 62 characters | `h1`, `h2`, `.lead` |
| P6 | **Dense plain tables with tabular figures, no hero imagery** (Zerodha) | The "who calls" section is a table (who, what they say, what they hear) with `tabular-nums`, not three icon cards | `#who` |
| P7 | **The data's own table shape** (Agmarknet-style price lists report Min, Max and Modal per commodity per market per date; AQI reports follow the CPCB bands) | Answers are shown as range, modal, mandi, date and source, in the order a mandi price list uses, so a reader who knows the format recognises it | `#who`, hero slip |
| P8 | **Keys as keycaps** (Raycast shows shortcuts as keycap glyphs) | The phone keypad menu (1 mandi, 2 AQI, 3 callback, 0 end, 8 English, 9 Hindi) is drawn as keycaps, because the keys are the interface | `#call` |
| P9 | **Quickstart as numbered steps plus a copyable terminal block with real output** (Twilio's docs and quickstarts) | `#check` keeps the three steps and the copy button, and the terminal shows output from `npm run judge` | `#check` |
| P10 | **Proof without logos: a changelog, a test run and a repo link** (Linear and Stripe publish changelogs; this project has `CHANGELOG.md`, `npm run judge`, and 325 tests) | Trust comes from checks a visitor can run. The page names the test count (asserted equal to the real count by `test/landing.test.js`) and links the source | `#check`, `#status` |
| P11 | **Colour taken from the subject, one signal reserved for the thing that must not be missed** | Wheat-paper background, earth-brown ink, field green for actions, chilli red used for SAMPLE stamps and focus rings only. Dark theme keeps the same roles | `:root` tokens |
| P12 | **Motion only for state change** (Linear, Stripe docs) | No scroll reveals, no animated waveform, no hover lifts. Transitions on button colour, and the hero transcript loop, run only under `prefers-reduced-motion: no-preference` | `@media` blocks |

Type scale: a 1.25 modular scale as before. Spacing: 4 px base, 96 px between sections. Both are our own decisions, not
figures from a design system.

### Patterns rejected, and why

| # | Pattern (where it is common) | Why not here |
|---|---|---|
| R1 | **Customer-logo wall and "trusted by N businesses" stat band** (Razorpay, Vapi, Retell and most B2B pages) | There are no customers, users or usage numbers. A logo row or a stat band would be invented |
| R2 | **Gradient or glow hero with frosted cards** (the common dark "AI product" look) | It is the main template tell, it carries no information, and the first version of this page had soft radial glows and a blurred header that are now removed |
| R3 | **Voice orb or animated waveform as the hero** (ElevenLabs and Vapi style) | No audio exists to visualise. An animated waveform implies a live voice that has not been recorded |
| R4 | **"Call me now" widget or phone-number input** (Vapi and Retell demo widgets) | No number is connected and no real call has happened. The page must not offer one |
| R5 | **Scroll-triggered reveals, parallax and a sticky blurred header** (common on Stripe-like marketing pages) | Content slides in after paint, which hurts screenshots, link previews and print, and adds motion for no meaning. Header is solid and static |

Also left out: a pricing section (nothing is sold), an enterprise or compliance grid (no certifications are held), and a
customer-quote carousel (no quotes exist; the scenarios on the page are labelled as scenarios).

### Type choice, justified

The previous version used one system sans for everything. The headings now use a serif system stack
(`"Iowan Old Style", "Palatino Linotype", Palatino, "Noto Serif", Georgia, serif`) because the subject is printed price
lists and newspaper commodity tables, and a text serif reads as a ledger rather than as a SaaS dashboard. Body text stays
on the system sans, so Devanagari falls back to the OS's own Hindi font and there is no web-font request, no layout shift
from font loading, and the page still works offline. Prices and dates use tabular figures so columns line up.

### Not done, still open

Core Web Vitals were not measured. The page was not tested on real phones or in browsers other than headless Chromium.
Serif fallback differs by operating system (the stack was chosen so every fallback is a text serif); the 360 px layout was
checked in Chromium only.
