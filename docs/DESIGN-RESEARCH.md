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
