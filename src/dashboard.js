// Dashboard: one self-contained HTML page (inline CSS + JS, no external assets) that polls /api/stats.
//
// XSS safety: the page never uses innerHTML/insertAdjacentHTML/document.write/eval. Every value from
// /api/stats is written with `textContent`, so a hostile string is displayed, never interpreted.
// The server also sends a CSP that only allows this page's own inline script/style (via a nonce).
//
// Accessibility: landmarks (header/main), a skip link, one h1 and h2 per section, real <table>s with <caption>,
// <thead> and scope="col", <dl> for the figures, <meter> for ratios (value is also given as text), a polite live
// region for status, visible :focus-visible outlines, keyboard-scrollable table regions, light/dark colours.

import { escapeXml } from './twiml.js';

const REFRESH_MS = 5000;

export const PAGE_STYLE_BASE = `
:root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--ink:#1b1f24;--muted:#56616b;--line:#d5dbe0;--accent:#1f6f6b;--warn-bg:#fff4d6;--warn-ink:#6b4a00}
@media (prefers-color-scheme:dark){:root{--bg:#14181c;--card:#1d2328;--ink:#e8ecef;--muted:#a3afb8;--line:#333d45;--accent:#5fc4bd;--warn-bg:#3a2f0f;--warn-ink:#f1d98a}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1000px;margin:0 auto;padding:20px 16px 48px}
a{color:var(--accent)}
a:focus-visible,button:focus-visible,[tabindex]:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:4px}
`;

const STYLE = `${PAGE_STYLE_BASE}
.skip{position:absolute;left:8px;top:-60px;background:var(--card);color:var(--ink);padding:8px 12px;border:2px solid var(--accent);border-radius:6px;z-index:2}
.skip:focus{top:8px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
h1{font-size:20px;margin:0 0 4px}
h2{font-size:15px;margin:28px 0 8px}
.sub{color:var(--muted);font-size:13px;margin:0 0 14px}
.banner{background:var(--warn-bg);color:var(--warn-ink);border-radius:8px;padding:10px 12px;font-size:14px;margin-bottom:16px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0}
.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column}
.tile dt{color:var(--muted);font-size:13px;order:2}
.tile dd{margin:0;font-size:26px;font-weight:600;font-variant-numeric:tabular-nums;order:1}
.tile.sample dd{color:var(--warn-ink)}
.tile.small dd{font-size:15px}
.tile meter{order:3;width:100%;margin-top:6px}
.wrap{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:10px}
table{border-collapse:collapse;width:100%;font-size:13px}
caption{text-align:left;padding:8px 10px;color:var(--muted);font-size:12px}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
th{color:var(--muted);font-weight:600}
tbody tr:last-child td{border-bottom:0}
td.num{font-variant-numeric:tabular-nums;text-align:right}
td meter{width:120px}
.tag{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:0 8px;font-size:12px}
.tag.sample{background:var(--warn-bg);color:var(--warn-ink);border-color:transparent;font-weight:600}
.empty{color:var(--muted);padding:12px}
.note{color:var(--muted);font-size:13px;margin:8px 0 0}
#status{color:var(--muted);font-size:12px;margin-top:18px}
`;

const SCRIPT = `
var REFRESH_MS = ${REFRESH_MS};
function $(id){return document.getElementById(id);}
function setText(id, value){$(id).textContent = String(value);}
function cell(tr, value, cls){
  var td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = value === null || value === undefined || value === '' ? '-' : String(value);
  tr.appendChild(td);
  return td;
}
function sourceCell(tr, source){
  var td = document.createElement('td');
  var tag = document.createElement('span');
  tag.className = source === 'sample' ? 'tag sample' : 'tag';
  tag.textContent = source === 'sample' ? 'SAMPLE' : source === 'live' ? 'live' : '-';
  td.appendChild(tag);
  tr.appendChild(td);
}
function meterCell(tr, value, max, label){
  var td = document.createElement('td');
  var m = document.createElement('meter');
  m.setAttribute('min', '0');
  m.setAttribute('max', String(max));
  m.setAttribute('value', String(value));
  m.setAttribute('aria-label', label);
  td.appendChild(m);
  tr.appendChild(td);
}
function fill(id, caption, headers, rows, build){
  var box = $(id);
  box.textContent = '';
  if (!rows || rows.length === 0){
    var p = document.createElement('div');
    p.className = 'empty';
    p.textContent = 'Nothing yet.';
    box.appendChild(p);
    return;
  }
  var table = document.createElement('table');
  var cap = document.createElement('caption');
  cap.textContent = caption;
  table.appendChild(cap);
  var thead = document.createElement('thead');
  var head = document.createElement('tr');
  headers.forEach(function(h){
    var th = document.createElement('th');
    th.setAttribute('scope', 'col');
    th.textContent = h;
    head.appendChild(th);
  });
  thead.appendChild(head);
  table.appendChild(thead);
  var tbody = document.createElement('tbody');
  rows.forEach(function(r){var tr = document.createElement('tr'); build(tr, r); tbody.appendChild(tr);});
  table.appendChild(tbody);
  box.appendChild(table);
}
function countRows(map){
  var m = map || {};
  return Object.keys(m).sort(function(a, b){return (m[b] - m[a]) || (a < b ? -1 : a > b ? 1 : 0);});
}
function pct(x){return x === null || x === undefined ? '-' : Math.round(x * 100) + '%';}
function render(stats){
  var t = stats.totals || {};
  var ds = stats.dataSources || {};
  var sms = stats.sms || {};
  setText('t-calls', t.calls);
  setText('t-callers', t.uniqueCallers);
  setText('t-returning', t.returningCallers);
  setText('t-bookings', t.bookings);
  setText('t-latency', stats.avgLatencyMs === null || stats.avgLatencyMs === undefined ? '-' : stats.avgLatencyMs + ' ms');
  setText('t-sample', ds.sample);
  setText('t-live', ds.live);
  setText('t-share', pct(stats.sampleShare));
  $('m-share').setAttribute('value', String(stats.sampleShare === null || stats.sampleShare === undefined ? 0 : stats.sampleShare));
  setText('t-sms', (sms.sent || 0) + ' sent / ' + (sms.not_configured || 0) + ' dry-run / ' + (sms.failed || 0) + ' failed');
  var win = stats.window || {};
  setText('window-note', win.truncated ? 'The call log keeps only the most recent ' + win.capacity + ' turns, so older activity is not counted above.' : '');
  var storage = stats.storage || {};
  setText('status', 'Storage: ' + storage.mode + (storage.reason ? ' (' + storage.reason + ')' : '') + ' | updated ' + stats.generatedAt);

  var days = stats.last7Days || [];
  var top = 1;
  days.forEach(function(d){ if (d.calls > top) top = d.calls; });
  fill('days', 'Calls per day, last 7 days (UTC)', ['Date (UTC)', 'Calls', 'Share of busiest day'], days, function(tr, d){
    cell(tr, d.date); cell(tr, d.calls, 'num'); meterCell(tr, d.calls || 0, top, d.calls + ' calls on ' + d.date);
  });
  var intents = stats.intents || {};
  fill('intents', 'Logged turns by intent', ['Intent', 'Turns'], countRows(intents), function(tr, name){cell(tr, name); cell(tr, intents[name], 'num');});
  var outcomes = stats.outcomes || {};
  fill('outcomes', 'Logged turns by outcome', ['Outcome', 'Turns'], countRows(outcomes), function(tr, name){cell(tr, name); cell(tr, outcomes[name], 'num');});
  fill('calls', 'Most recent logged turns, newest first', ['Time', 'Caller', 'Intent', 'Outcome', 'Data', 'Crop', 'City', 'SMS', 'Latency'], stats.recentCalls, function(tr, c){
    cell(tr, c.ts); cell(tr, c.from); cell(tr, c.intent); cell(tr, c.outcome); sourceCell(tr, c.dataSource);
    cell(tr, c.crop); cell(tr, c.city); cell(tr, c.sms); cell(tr, c.latencyMs + ' ms', 'num');
  });
  fill('bookings', 'Most recent callback bookings, newest first', ['Time', 'Caller', 'Slot', 'Status', 'Mode'], stats.recentBookings, function(tr, b){
    cell(tr, b.ts); cell(tr, b.from); cell(tr, b.slot); cell(tr, b.status); cell(tr, b.dataMode);
  });
}
function load(){
  fetch('/api/stats', {headers: {Accept: 'application/json'}, cache: 'no-store'})
    .then(function(res){ if (!res.ok) throw new Error('http_' + res.status); return res.json(); })
    .then(render)
    .catch(function(){ setText('status', 'Could not load /api/stats. Retrying...'); });
}
load();
setInterval(load, REFRESH_MS);
`;

const tile = (id, label, extra = '', cls = '') =>
  `<div class="tile${cls ? ` ${cls}` : ''}"><dt>${label}</dt><dd id="${id}">-</dd>${extra}</div>`;

/** Full HTML document. `nonce` must match the Content-Security-Policy sent with it. */
export function renderDashboard(nonce) {
  const n = String(nonce).replace(/[^\w-]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bharat Voice Sahayak - dashboard</title>
<style nonce="${n}">${STYLE}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the figures</a>
<header>
<h1>Bharat Voice Sahayak</h1>
<p class="sub">Call dashboard. Refreshes every ${REFRESH_MS / 1000} seconds. Phone numbers are masked.</p>
</header>
<main id="main">
<div class="banner" role="note"><strong>SAMPLE data warning:</strong> unless a row says <em>live</em>, prices and AQI come from made-up demo data (marked SAMPLE). They are not real.</div>
<section aria-labelledby="h-overview">
<h2 id="h-overview">Overview</h2>
<dl class="tiles">
${tile('t-calls', 'Calls (greetings logged)')}
${tile('t-callers', 'Unique callers')}
${tile('t-returning', 'Returning callers')}
${tile('t-bookings', 'Callback bookings')}
${tile('t-latency', 'Avg server latency per turn')}
${tile('t-sample', 'Answers from SAMPLE data', '', 'sample')}
${tile('t-live', 'Answers from live data')}
${tile('t-share', 'SAMPLE share of answers', '<meter id="m-share" min="0" max="1" value="0" aria-label="Share of answers that came from SAMPLE data"></meter>')}
${tile('t-sms', 'SMS summaries', '', 'small')}
</dl>
<p class="note" id="window-note"></p>
</section>
<section aria-labelledby="h-days">
<h2 id="h-days">Calls, last 7 days</h2>
<div class="wrap" id="days" role="region" aria-label="Calls per day table" tabindex="0"><div class="empty">Loading...</div></div>
</section>
<section aria-labelledby="h-intents">
<h2 id="h-intents">Intent breakdown</h2>
<div class="wrap" id="intents" role="region" aria-label="Intent breakdown table" tabindex="0"><div class="empty">Loading...</div></div>
</section>
<section aria-labelledby="h-outcomes">
<h2 id="h-outcomes">Outcome breakdown</h2>
<div class="wrap" id="outcomes" role="region" aria-label="Outcome breakdown table" tabindex="0"><div class="empty">Loading...</div></div>
</section>
<section aria-labelledby="h-calls">
<h2 id="h-calls">Recent calls (turns)</h2>
<div class="wrap" id="calls" role="region" aria-label="Recent calls table" tabindex="0"><div class="empty">Loading...</div></div>
</section>
<section aria-labelledby="h-bookings">
<h2 id="h-bookings">Recent callback bookings</h2>
<div class="wrap" id="bookings" role="region" aria-label="Recent callback bookings table" tabindex="0"><div class="empty">Loading...</div></div>
<p class="note"><a href="/api/bookings.csv" download>Download all bookings as CSV</a> (numbers masked; demo rows are flagged).</p>
</section>
<p id="status" role="status" aria-live="polite">Loading...</p>
</main>
<script nonce="${n}">${SCRIPT}</script>
</body>
</html>
`;
}

export const DASHBOARD_SCRIPT = SCRIPT; // exposed so tests can execute render() against a fake DOM
export function dashboardCsp(nonce) {
  const n = String(nonce).replace(/[^\w-]/g, '');
  return `default-src 'none'; script-src 'nonce-${n}'; style-src 'nonce-${n}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}

/**
 * A small friendly HTML page for browser routes (404, 401, 429, 500...). Self-contained; pass the same nonce you
 * put in the CSP. `message` is escaped.
 */
export function renderErrorPage({ nonce, status, title, message }) {
  const n = String(nonce).replace(/[^\w-]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeXml(title)} - Bharat Voice Sahayak</title>
<style nonce="${n}">${PAGE_STYLE_BASE}main{text-align:center;padding-top:15vh}h1{font-size:22px}p{color:var(--muted)}</style>
</head>
<body>
<main id="main">
<h1>${escapeXml(title)}</h1>
<p>${escapeXml(message)}</p>
<p><a href="/dashboard">Go to the dashboard</a></p>
<p><small>Error ${Number(status) || 500}</small></p>
</main>
</body>
</html>
`;
}
