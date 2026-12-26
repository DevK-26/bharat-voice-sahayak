# Background work: design only

**Status: nothing in this file is built.** Every worker below is **PLANNED**. This is a design note, written so that the
day one of these is needed it is a small, deliberate step and not a guess. There is no queue, no scheduler and no retry in
the codebase today, and nothing here has been run.

## What exists today

The only asynchronous work is fire-and-forget **inside a request**, in `src/server.js`:

- `track(promise)` keeps a set of in-flight jobs (the call-log write, caller memory, booking, and the SMS send), turns any
  rejection into a `background_task_failed` log line, and never lets one become an unhandled rejection.
- `safely(op, fn)` wraps each side effect so a store or SMS error is logged (`side_effect_failed`, error code only) and never
  reaches the caller.
- `server.idle()` waits for those jobs; the `SIGTERM` handler uses it so a deploy lets in-flight work finish.

That is deliberately all. The reply is already on its way to Twilio before any of it runs, so none of it can slow or break a call.
It is **not** a queue: jobs live in memory, run once, and are lost if the process dies.

## Candidate workers

| # | Worker | Why it might be needed | Status | Trigger to build it |
|---|---|---|---|---|
| 1 | **SMS retry** for failed summaries | A transient failure (network error, timeout, 5xx, 429) loses the text for good today | **PLANNED** | Real `sms.failed` counts with **transient** reasons, observed on a deployed server |
| 2 | **Callback reminders** | A booking is only a *request* (`status: requested`); nothing phones the caller back | **PLANNED** (needs a product decision first) | The day a person or process actually performs callbacks |
| 3 | **Data refresh** (cache BharatData rows) | Avoid fetching 50-100 rows on every call; keep latency down | **PLANNED** | Measured live-mode lookups that hurt call latency (nothing measured yet) |
| 4 | **Retention / deletion job** | Old call-log rows and callers are personal data; SECURITY.md lists "no retention or delete-on-request" as a known gap | **PLANNED** | Real callers exist, or a deletion request arrives |
| 5 | Recording post-processing | Move a consented recording to object storage | **PLANNED**, only if recording is ever added | There is no recording feature and none is planned without consent |

### 1. SMS retry (why it is *not* implemented here)

A tiny in-process retry queue is easy to write and easy to test with zero dependencies. I decided against building it now,
because for *this* app it would add behaviour I cannot yet justify:

- **A retry can text the caller twice.** `sms.send` returns `reason: 'timeout'` when *we* gave up after 5 s, which says nothing about whether Twilio accepted the message. Retrying that case can duplicate a text, and each text costs money. I have not verified whether Twilio's Messages API offers an idempotency mechanism that would make it safe.
- **Most failures should not be retried.** The ones I can predict on a trial account (`http_400`/`http_401`/`http_403`: unverified recipient, bad credentials) are permanent. Only a narrow set (`network_error`, `timeout`, `http_5xx`, `http_429`) is a retry candidate, and I have never seen a real failure, because **no real SMS has ever been sent**. Deciding the policy now would be guessing.
- **An in-memory queue promises more than it delivers.** On Render's free plan the process restarts, sleeps and redeploys; queued retries would vanish silently. A durable queue needs the planned database (or Redis).
- The summary is a convenience; the caller has already *heard* the answer.

**Shape it would take** (so the decision is easy later): an in-memory list capped at ~100 entries; at most 2 retries with a
fixed back-off (for example 30 s then 2 min) driven by `setTimeout(...).unref()`; only the transient reasons above; jobs
dropped on restart and said so in the log; a `retry` count and the final result written through the existing
`updateCall(id, { sms })` (which would need a `retrying`-style status, or simply stay `failed` after the last attempt); `server.idle()` extended to drain it
on `SIGTERM`. Tests would use a fake `sms.send` and an injectable clock, as the rate-limiter tests do. If, after real
traffic, failures turn out to be mostly permanent, the right fix is a clearer message on the dashboard, not a queue.

### 2. Callback reminders

Needs a decision before any code: **who is reminded, and who calls?** Today the confirmation says it is a demo and "nobody
phones the caller back". Two honest options:

- *Reminder to the operator* (me) that a booking is waiting: a scheduled check that lists `requested` bookings whose slot is near, and sends one summary SMS or email to the operator's own number. Needs a `done`/`cancelled` status and a way to set it (new dashboard write path, new auth question) or the same booking would be reminded forever.
- *Outbound call or SMS to the caller at their slot*: the caller must consent to being contacted, this is the first outbound voice feature, and it costs money per attempt.

Either one needs a **scheduler that is actually running at the slot time**. A sleeping free-plan web service cannot guarantee
that; this needs an always-on process or the platform's cron/worker service (I have not checked which Render plans include
one).

### 3. Data refresh

Prefer a **lazy TTL cache** in the data layer (serve the cached rows while fresh, refetch on the first call after expiry,
keep the data date in the answer so the caller still hears how old it is) over a scheduled refresher: no timer, nothing to
keep alive, and it works on a sleeping host. A scheduled refresher is only worth it if the first-caller-after-expiry latency
is measured to be a problem. Per-process memory is enough for one instance; Redis (PLANNED) matters only at two or more.
The cache must never replace a missing value with an old one without saying so: stale or sample data stays labelled.

### 4. Retention / deletion

A small scheduled (or manually run) job: delete `calls` older than N days and `callers` not seen for N days, and delete one
number on request. Decide N with the consent wording. With the JSON store this is a script run with the server stopped
(like `scripts/seed-demo.js --clear`, which removes demo rows only); with Postgres it is a `DELETE ... WHERE ts < now() - interval`
statement. Not built; the gap is already listed in SECURITY.md.

## Constraints that shape every option

- **Zero npm dependencies.** No BullMQ/Agenda/etc. In-process timers are possible; durable queues are not without the planned Postgres or Redis.
- **One instance, free-plan host that sleeps.** Anything time-driven must tolerate the process being asleep or restarted.
- **The call must never wait for or fail because of background work.** Keep the existing rule: reply first, side effects after, every one fenced.
- **No invented metrics.** A worker that counts retries or refreshes reports what it counted, with the period, or nothing.
