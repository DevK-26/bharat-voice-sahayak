# Security Policy

## Project status

Bharat Voice Sahayak is **pre-release**: the agent is complete and the server is deployed on Render's free tier in SAMPLE mode (30 Dec 2026), but no phone number is connected and it has not been exercised on
live calls. There are no supported release versions yet; fixes go to the default branch.

Access model: two roles, **public** and **admin** (one shared dashboard login), described in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#roles). There are no per-user accounts.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

- Use GitHub's private vulnerability reporting: the repository's **Security** tab → **Report a vulnerability**
  (`[TODO: confirm this is enabled in the repository settings after publishing]`).
- Include what you found, steps to reproduce, and the impact you expect. Please do not include real phone numbers,
  tokens or other people's data in a report.

Reports are acknowledged as maintainer time allows. There is no formal SLA.

## Known gaps (already documented, no need to report)

Listed in the README's Security section. Phase 4 added signature validation, dashboard login, rate limiting and structured
logging, but **all of it is verified by local tests only**: nothing has run against real Twilio traffic, and the deployed host has only had a `/health` check and an unauthenticated `/dashboard` request (401).

- Signature validation has never checked a request Twilio really sent; a `PUBLIC_BASE_URL` that differs from the console URL fails closed (403).
- Validation, the dashboard login and rate limits are **off by default** when their environment variables are unset (a warning is logged). A deployment that forgets to set them is open.
- **Signature validation needs an explicit `PUBLIC_BASE_URL` as well as the token** (the `http://localhost:3000` default does not count). **SMS is disabled unless validation is on:** if the three Twilio SMS variables are set but `PUBLIC_BASE_URL` is not, a forged `From` could have made the server text that number (found and checked with a local test server before the fix). Now SMS stays a dry run (reason `unsigned_webhooks`, `sms_disabled_unsigned_webhooks` warning at start-up) until `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` are both set. The unsafe override `ALLOW_UNSIGNED_SMS=1` (exactly `1`) turns SMS back on without validation, for local testing only; it logs `unsigned_sms_allowed`, and anyone who can reach the server can then make it text any number. Never set it in production. The start-up log shows `webhookAuth` (`twilio_signature` or `none`) and `sms`: check them. Verified with local tests and a mocked `fetch` only.
- One shared dashboard login (HTTP Basic, needs HTTPS), no per-user accounts, no audit trail. There is **no lockout**: after a burst of 60 requests an address can still try about 2 passwords per second (the dashboard/API rate limit), so use a long random password (`openssl rand -base64 24`).
- `GET /health` is public and unthrottled by design (uptime monitors). It reveals `dataMode`, `storage` mode and whether SMS is configured, never a secret or a caller.
- `TRUST_PROXY` must match the real number of proxies in front of the server (`1` on Render; `0` when exposed directly). Set wrongly, a client can spoof its address through `X-Forwarded-For` and dodge the per-IP limits. Not verified behind Render.
- SMS is sent once per answer or booking, **never retried**, and every text costs money; there is no per-caller cap ([docs/WORKERS.md](docs/WORKERS.md) explains why a retry queue is not built).
- Rate limits are per process and in memory.
- The JSON store holds full phone numbers unencrypted (file mode 0600), is single-writer, and has no retention or delete-on-request tooling.
- The Postgres adapter is a stub tested with a fake client only; no database is integrated.

## What the code does to limit harm

- Secrets are read from the environment only, are non-enumerable on the config object, and are never logged (the logger also redacts any field named like a secret).
- Webhooks are authenticated with `X-Twilio-Signature` (HMAC-SHA1, timing-safe) when `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` are set; the dashboard, `/api/stats` and `/api/bookings.csv` need a login when `DASHBOARD_USER`/`DASHBOARD_PASSWORD` are set (only one set: they answer 503).
- Per-IP token-bucket rate limits on webhooks and dashboard/API; request bodies are capped at 64 KB (413).
- Logs are one JSON line per request; phone numbers are masked to the last 4 digits; bodies, speech text and headers are never logged. Security events (`rate_limited`, `auth_failed`, `signature_rejected`) also record the client IP address, which is personal data too.
- The JSON store is written with mode 0600 and holds no secrets, speech transcripts or message bodies.
- Phone numbers are masked in `/api/stats`, the CSV export and the dashboard.
- The dashboard writes data with `textContent` only and sends a nonce-based Content-Security-Policy; CSV cells are formula-injection safe.

## Demo data

`scripts/seed-demo.js` writes clearly labelled **demo** rows ("Demo Caller N", numbers `+9100000000NN`, SAMPLE answers,
SAMPLE-flagged bookings, SMS recorded as dry runs) into the JSON store. It only removes demo rows (`--reset`, `--clear`),
never real ones, and refuses a file it cannot parse. It is a developer tool: it is not in the Docker image and is not
reachable over HTTP. Seeded latency is 0 and is not a measurement. Run `--clear` before a real launch.

## If you deploy this

Treat caller phone numbers as personal data: get consent, keep the store private (and any backup of it: see [docs/OPERATIONS.md](docs/OPERATIONS.md)), and switch on every protection above before sharing the URL.
Never commit `.env`, a Twilio auth token or a BharatData API key; rotate any that were exposed.
