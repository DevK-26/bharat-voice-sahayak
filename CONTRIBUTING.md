# Contributing to Bharat Voice Sahayak

Thanks for looking. This is a small, solo-maintained prototype, so contributions are reviewed when time allows
(the maintainer is a student; exams run until 10 Jan 2027). Small, focused pull requests are the easiest to review.

## Ground rules

1. **Zero npm dependencies.** Node.js >= 18 built-ins only (`node:http`, `node:test`, `node:crypto`, `fetch`, ...).
   A change that adds a package will not be merged.
2. **Never invent data.** Do not add a price, AQI or any other figure that is not clearly labelled SAMPLE
   (`isSample: true`, the `SAMPLE data (demo only)` source label, and the spoken/SMS/dashboard notices).
   Real values must come from the data source, with their date and source spoken. "Not found" answers contain no numbers.
3. **Keep `npm test` green.** New behaviour needs a test; a bug fix needs a test that fails without the fix.
4. **No secrets in the repo, tests or logs.** No real phone numbers, tokens or account SIDs, even in fixtures
   (use obvious fakes such as `+919876543210` or `+10000000000`).
5. **The call must never break.** Persistence, SMS and data failures are swallowed on the call path and surfaced in
   the log/dashboard instead. Keep `src/conversation.js` pure (no I/O); side effects belong in `src/server.js`.
6. **Do not claim what is not verified.** If you did not run it against real Twilio / BharatData / a real browser,
   say so in the PR and the docs.

## Setup

```sh
git clone <repo-url>
cd twilio-bharat-voice-sahayak
npm test            # no install step
npm start           # SAMPLE data on http://localhost:3000
```

Run one file: `node --test test/conversation.test.js`. Coverage (Node 20+): `node --test --experimental-test-coverage`.

## Where things live

See the module table in [README.md](README.md#architecture). Tests mirror modules (`test/<module>.test.js`);
`test-helpers/app.js` starts a loopback server with an in-memory store for endpoint tests.
`test/e2e.test.js` is the end-to-end smoke suite: it starts the real `node src/server.js` process and talks to it only over HTTP
(no browser framework: that would add dependencies). `scripts/seed-demo.js` (`npm run seed`) fills a store with labelled demo data.
Runbook, architecture and background-work design notes are in `docs/`.

## Adding a crop, city or phrase

Edit the `CROPS` / `CITIES` / `KEYWORDS` tables in `src/conversation.js`: add Roman and Devanagari spellings,
add a parsing test in `test/speech.test.js`, and remember that new crops/cities only get answers if the data layer has
rows for them (SAMPLE rows live in `src/data/sample-data.js` and must stay labelled as made up).

## Changing spoken text

Replies are Hinglish in Roman script so any TTS can read them. Keep replies short, give the data date and source, and
keep the SAMPLE notice. If you change a string that docs or the landing-page simulation quote (`docs/index.html`),
update them too.

## Pull requests

- Describe what changed and why, how you tested it, and what you did **not** test.
- Update `CHANGELOG.md` (under "Unreleased") for user-visible changes.
- CI (`.github/workflows/ci.yml`) runs `npm test` on Node 18, 20 and 22.

## Reporting bugs and ideas

Use the issue templates. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Contributions are licensed under the MIT License.
