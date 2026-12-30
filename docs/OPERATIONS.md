# Operations runbook

**Status: written ahead of the first live call.** Bharat Voice Sahayak was deployed on Render's free tier on 30 Dec 2026 in
SAMPLE mode (https://bharat-voice-sahayak.onrender.com; `/health` returned `ok`, the dashboard answered 401 without credentials), has no phone number connected and has not taken a
live phone call, so nothing here comes from an incident. The commands marked *run locally* were run against a local
server while writing this; apart from that one deployment and its two checks, everything about Render or Twilio is from
reading their configuration, **not** from operating them. First-time setup steps (accounts, console clicks) are in the README's
[Twilio console steps](../README.md#twilio-console-steps-still-to-do); this file is for running the thing afterwards.

One process, one JSON file, no database, no queue: this runbook is short on purpose. See [ARCHITECTURE.md](ARCHITECTURE.md)
for what exists and what is only planned.

## 1. Deploy

| | |
|---|---|
| Artifact | `Dockerfile` (`node:20-alpine`, non-root `node` user, copies `package.json` and `src/` only, no install step) |
| Blueprint | `render.yaml`: one free Render web service, health check `/health`, every variable `sync: false` (values are typed into Render, never committed) |
| Verified | **Neither file has been built or run on the dev machine.** One Render free-tier deploy was made on 30 Dec 2026 (SAMPLE mode; `/health` returned `ok`; `/dashboard` returned 401 without credentials). Steps 3 and 4 below are not done: `PUBLIC_BASE_URL` and all `TWILIO_*` variables are unset. |

Order that avoids a locked-out first boot (see the README's Twilio console steps):

1. Deploy with `DATA_MODE=sample`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`, `TRUST_PROXY=1`. Leave `PUBLIC_BASE_URL` and the Twilio variables unset.
2. Check `GET /health` and that `/dashboard` asks for the login.
3. Set `PUBLIC_BASE_URL` to the exact public HTTPS URL, redeploy.
4. Only then set `TWILIO_AUTH_TOKEN` (turns on signature validation). Make one real test call; a `403` on `/voice` means `PUBLIC_BASE_URL` differs from the console URL.

Roll back = redeploy the previous commit. There is no migration step: the store is a JSON file that the code reads
defensively (unknown or junk entries are dropped on load, a corrupt file is moved aside).

**Free-plan caveats** (from `render.yaml`; the sleep and cold-start behaviour has not been measured): the service sleeps when idle, so the first request after a
sleep is slow and Twilio gives up on a slow webhook; wake it with `curl https://<host>/health` before any demo. The disk is
ephemeral, so `data/store.json` is reset by every restart or deploy.

## 2. Environment

The full table with defaults is in the [README](../README.md#environment-variables) and `.env.example`; the app does not
read `.env` itself. What matters operationally:

| Group | Variables | If missing |
|---|---|---|
| Must set before exposing | `PUBLIC_BASE_URL` (exact public HTTPS URL), `TWILIO_AUTH_TOKEN`, `DASHBOARD_USER` + `DASHBOARD_PASSWORD` | Webhooks are **unauthenticated**, the dashboard is **open**; both only log a warning |
| Set on Render | `TRUST_PROXY=1` | Every visitor shares the proxy's rate-limit bucket |
| Optional | `TWILIO_ACCOUNT_SID`, `TWILIO_FROM_NUMBER` | SMS stays a dry run (needs all three Twilio values **and** signature validation, i.e. `TWILIO_AUTH_TOKEN` + `PUBLIC_BASE_URL`; otherwise `sms_disabled_unsigned_webhooks` is logged at start-up) |
| Data | `DATA_MODE` (`sample` default), `BHARATDATA_BASE_URL`, `BHARATDATA_API_KEY`, `BHARATDATA_TIMEOUT_MS` | Sample mode: made-up, labelled data |
| State | `STORE_PATH` (default `./data/store.json`; `/app/data/store.json` in the image) | `:memory:` writes nothing to disk |
| Planned | `DATABASE_URL` | Ignored today: no driver is shipped, a `storage_fallback` warning is logged |

Rules: set both dashboard variables or neither (one alone makes the protected routes answer `503`); never commit `.env`;
rotate any token that was pasted somewhere it should not be; the config object never prints secrets (non-enumerable).

## 3. Logs

Every line on stdout is one JSON object (`ts`, `level`, `event`, ...). Phone numbers are masked to the last four digits;
bodies, speech text and headers are never logged. On Render, read them in the service's Logs tab. Locally, each of these
was run against a real local server (needs `jq`; plain `grep` works too):

```sh
npm start | tee -a server.log                                        # keep a local copy while testing
jq -c 'select(.level != "info") | {ts, level, event}' server.log     # warnings and errors only
jq -c 'select(.event == "request") | {route, status, outcome, latencyMs}' server.log
jq -r 'select(.event == "log") | .msg' server.log                    # SMS + store notices ("sms: not sent (http_401)")
```

| `event` | Level | Meaning |
|---|---|---|
| `listening` | info | Started. Shows port, `dataMode`, `storage`, `sms`, `webhookAuth`, `dashboardAuth`, `rateLimit`: **read this line after every deploy** |
| `request` | info | One per request: `route`, `status`, `latencyMs`, plus `intent`/`outcome`/`sample`/`lang`/`caller` (masked) for calls |
| `signature_validation_disabled`, `dashboard_auth_disabled`, `rate_limit_disabled` | warn | A protection is off. At start-up, and again on the first affected request. Should never appear in production |
| `dashboard_auth_misconfigured` | error | Only one dashboard variable is set; protected routes answer 503 |
| `sample_data_mode` | warn | Expected in sample mode |
| `signature_rejected`, `auth_failed`, `rate_limited` | warn | Security events (these include the client IP). A burst of `signature_rejected` right after a deploy means `PUBLIC_BASE_URL` is wrong |
| `side_effect_failed`, `background_task_failed` | warn | The call log, caller memory, booking or SMS step failed; the caller was not affected |
| `storage_fallback` | warn | `DATABASE_URL` was set but Postgres did not activate (expected today) |
| `log` | info | Free text from the store and SMS sender (`store: ...`, `sms: dry-run`, `sms: sent`, `sms: not sent (<reason>)`) |
| `shutdown` | info | SIGTERM received; in-flight work is allowed to finish before exit |

There is no log shipping, retention policy or alerting: the platform's log viewer is the only place logs go.

## 4. Backup and restore of `store.json`

The file holds caller phone numbers in full (mode `0600`): treat a backup as personal data. Writes are atomic (temp file
+ rename), so a plain copy is a consistent snapshot even while the server is running. *Run locally:*

```sh
mkdir -p backups
( umask 077; cp -p data/store.json "backups/store-$(date -u +%Y%m%dT%H%M%SZ).json" )
```

Restore: **stop the server first** (it holds its own copy in memory and would overwrite your restore on its next write),
copy the backup over `STORE_PATH`, start it. *Run locally:* a server started on a restored copy greeted the same caller
as a returning caller. Old entries that fail validation are dropped on load, so restore never loads junk.

Limits you should know:

- **On Render's free plan there is no usable backup path today**: the disk is ephemeral, a backup on the same disk goes with it, and I have not checked whether the free plan offers shell access to copy the file out. `/api/bookings.csv` is a *report* (numbers are masked), not a backup: it cannot be restored. Needing real durability is the stated trigger for moving to Postgres (PLANNED, see ARCHITECTURE.md).
- The store is single-writer: run **one** instance.
- The call log keeps only the last 500 turns, bookings the last 500, callers the last 5,000 by recency. Older rows are gone, not archived.
- There is no retention or delete-on-request tool. Deleting one caller today means editing the file with the server stopped.
- `scripts/seed-demo.js --clear` removes **demo** rows only and leaves real ones (tested). Run `--clear` before a real launch if you ever seeded.

## 5. Uptime check

`GET /health` (and `HEAD`) is public, exempt from rate limits and returns `{ ok, service, dataMode, storage, sms }`, no secrets.
*Run locally:*

```sh
curl -fsS -o /dev/null -w '%{http_code}\n' https://<host>/health   # 200 = process is up and serving
curl -fsS https://<host>/health | jq .storage                      # "file" is healthy; "memory" = the disk is not writable
```

Point an external monitor (UptimeRobot or similar, 5-minute interval) at that URL and alert to your own email: that is
not set up yet. `/health` proves the process answers; it does **not** prove Twilio can reach it,
that signatures verify, or that speech works. The only end-to-end check is a real call. Report an uptime figure only from
the monitor's own history, with the date range; none exists.

## 6. Incident steps

First, for any report: `curl https://<host>/health`, then read the last `listening` line and the recent warnings (section 3).

| Symptom | Likely cause | What to do |
|---|---|---|
| Callers hear "sorry" and the call ends | An unexpected error in the turn: a `request` line with `outcome: error` (mid-call) or an `error` field (greeting) | Read `side_effect_failed` / `request` lines around the time. The error text is deliberately not logged; reproduce with `curl` against `/voice/respond` and the same state |
| Every call fails; logs show `signature_rejected` (`mismatch`) | `PUBLIC_BASE_URL` differs from the URL in the Twilio console (scheme, host, port or query), or a proxy rewrites the URL | Make them identical, character for character. Emergency only: unset `TWILIO_AUTH_TOKEN` to turn validation off (calls then work, **unauthenticated**, and SMS stops because it needs the token too; the log shows the disabled warning). Turn it back on after |
| Webhook timeouts / first call slow | Free plan woke from sleep | Wake with `/health` before calls; consider a monitor (section 5) |
| `/dashboard` says `401` for the right password | Wrong user/password env vars, or both not set | Check `dashboardAuth` in the `listening` line; `503` means only one variable is set |
| `429` on the dashboard or webhooks | Per-IP limit hit (dashboard default 2/s after a burst of 60) | Wait `Retry-After` seconds. Behind a proxy without `TRUST_PROXY=1` all visitors share one bucket: set it |
| `/health` shows `storage: "memory"` | Store file not writable (read-only disk, bad path) | Fix permissions or `STORE_PATH`; data written meanwhile is only in memory and lost on restart |
| Memory and bookings vanished | Redeploy/restart on an ephemeral disk, or a corrupt file moved aside (`store.json.corrupt-<time>` next to it, plus a `store:` log line) | Restore from a backup if you have one (section 4); inspect the `.corrupt-` file before deleting it |
| SMS not arriving | Dry run (`sms: "dry_run"` in `/health`: Twilio variables incomplete), or Twilio refused it | Look for `sms: not sent (http_<status>)` lines; trial accounts only text verified numbers; the dashboard counts `sent` / dry-run / `failed` separately. **Failed texts are not retried today** (see WORKERS.md) |
| A secret was exposed (pasted, committed, screenshotted) | Human error | Rotate it at the source immediately (Twilio console, Render variables), redeploy, then check logs for unfamiliar `auth_failed` / `signature_rejected` |
| Suspected caller-data exposure | | Stop the service, rotate the dashboard password and Twilio token, keep a copy of the logs, and tell the affected callers (their numbers are in the store). SECURITY.md lists the known gaps |

After any incident write down what happened and what you changed in CHANGELOG.md; there are no incidents on record yet.

## 7. Routine checks (suggested; none automated)

- After every deploy: `/health` → `listening` line shows the protections you expect → one test call.
- Weekly while live: `jq` for `signature_rejected`, `auth_failed`, `rate_limited` spikes; a backup copy of `store.json`.
- Before a demo: wake the service; confirm `dataMode` and `sms` in `/health` say what you intend to claim.
- Before any launch: no demo data in the store (`node scripts/seed-demo.js --clear`), `sampleShare` on the dashboard matches reality.

## 8. Demo data

`node scripts/seed-demo.js` fills the JSON store with clearly labelled demo callers ("Demo Caller N", numbers
`+9100000000NN`), SAMPLE answers and SAMPLE-flagged bookings so the dashboard has something to show. `--reset` replaces
demo data, `--clear` removes it; real rows are never touched. Stop the server first. Seeded latency is 0 and is **not a
measurement**: never present a seeded dashboard as usage. The script is not in the Docker image; run it from a checkout.

## 9. The landing page (docs/) is live on GitHub Pages

The landing page is published from `main` / `/docs` at **https://devk-26.github.io/bharat-voice-sahayak/**. Its canonical
link, `og:url` and `docs/sitemap.xml` carry that address. `docs/robots.txt` is ignored under a project path (crawlers read
only the host root), so it is a placeholder for a future custom domain, not a control. There is no `og:image`: no real
artwork or screenshot exists and none is invented.

After any change under `docs/` (or any change to a spoken line, which changes the recorded call embedded in the page):

1. `npm run sync:landing`, then `npm test` and `npm run judge`. The landing tests fail if the recorded call, the quoted
   lines, the `npm test` count shown on the page or the colour contrast drift.
2. Push to `main`, wait for the Pages build (repository **Actions** tab, or **Settings, Pages**).
3. Open the live URL in a private window. Check that the greeting and the SAMPLE labels show, the demo plays, the
   canonical link is the URL above, and `/sitemap.xml` loads.
4. Look at it at 360 px wide and in dark mode.
5. If the phone line or the status changed, re-read the Status section and the FAQ: they must never say "live" before
   a real number is connected and a real call has been made.
6. Not checked yet, and worth doing once: a search-console fetch, a social-card preview and a rich-results test.
