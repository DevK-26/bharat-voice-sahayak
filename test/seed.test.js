import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEMO_CALLER_COUNT, DEMO_PHONE_PREFIX, demoName, demoPhone, isDemoPhone, main, seedDemo } from '../scripts/seed-demo.js';
import { createStore, normalizePhone } from '../src/store.js';
import { bookingsCsv } from '../src/storage/stats.js';

const NOW = new Date('2026-12-25T10:00:00.000Z');
const REAL = '+919876543210';
const quiet = { log() {} };
const tmp = () => mkdtempSync(path.join(tmpdir(), 'bvs-seed-'));
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const capture = () => {
  const out = [];
  const err = [];
  return { io: { out: (s) => out.push(s), err: (s) => err.push(s) }, out, err };
};

test('demo numbers are a reserved fake range: valid E.164 for the store, never matching a real number', () => {
  for (let n = 1; n <= DEMO_CALLER_COUNT; n += 1) {
    assert.equal(normalizePhone(demoPhone(n)), demoPhone(n), 'the store accepts it');
    assert.ok(isDemoPhone(demoPhone(n)));
    assert.ok(demoPhone(n).startsWith(DEMO_PHONE_PREFIX));
  }
  assert.ok(!isDemoPhone(REAL));
  assert.ok(!isDemoPhone('+919876543299'));
  assert.ok(!isDemoPhone(`${DEMO_PHONE_PREFIX}012`), 'a longer number sharing the prefix is not demo');
  assert.ok(!isDemoPhone(''));
  assert.ok(!isDemoPhone(undefined));
});

test('seeding fills the store with demo rows only, all labelled SAMPLE, none in the future', () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  try {
    const r = seedDemo({ file, now: NOW });
    assert.equal(r.action, 'seeded');
    assert.equal(r.added.callers, DEMO_CALLER_COUNT);
    assert.ok(r.added.calls > 0 && r.added.bookings > 0);

    const body = readJson(file);
    assert.equal(Object.keys(body.callers).length, r.added.callers);
    assert.equal(body.calls.length, r.added.calls);
    assert.equal(body.bookings.length, r.added.bookings);
    for (const [phone, c] of Object.entries(body.callers)) {
      assert.ok(isDemoPhone(phone), phone);
      assert.match(c.name, /^Demo Caller \d$/);
    }
    for (const c of body.calls) {
      assert.ok(isDemoPhone(c.from));
      assert.ok(Date.parse(c.ts) <= NOW.getTime(), 'no timestamp is in the future');
      if (c.dataSource) assert.equal(c.dataSource, 'sample', 'answers are SAMPLE');
      assert.notEqual(c.sms, 'sent', 'a dry run is never recorded as sent');
      assert.equal(c.latencyMs, 0, 'no invented latency');
    }
    for (const b of body.bookings) {
      assert.ok(isDemoPhone(b.from));
      assert.equal(b.dataMode, 'sample');
      assert.equal(b.status, 'requested');
    }
    assert.equal(statSync(file).mode & 0o777, 0o600, 'the file is private like every store file');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a seeded store reads back through the normal paths: stats, masked numbers and a SAMPLE-flagged CSV', () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  try {
    seedDemo({ file, now: NOW });
    const store = createStore({ path: file, now: () => NOW, logger: quiet });
    const stats = store.stats();
    assert.equal(stats.dataSources.live, 0);
    assert.ok(stats.dataSources.sample > 0);
    assert.equal(stats.sampleShare, 1);
    assert.deepEqual(stats.sms.sent, 0);
    assert.equal(stats.totals.uniqueCallers, DEMO_CALLER_COUNT);
    assert.ok(stats.totals.returningCallers >= 1, 'at least one demo caller called twice');
    assert.equal(stats.totals.bookings, store.listBookings().length);
    assert.ok(stats.last7Days.filter((d) => d.calls > 0).length >= 5, 'activity is spread over the week');
    assert.ok(JSON.stringify(stats).includes('+XXXXXXXX0001'));
    assert.ok(!JSON.stringify(stats).includes(DEMO_PHONE_PREFIX), 'numbers stay masked');
    assert.ok(!JSON.stringify(stats).includes('Demo Caller'), 'names never reach the stats');
    const rows = bookingsCsv(store.listBookings()).trim().split('\r\n').slice(1);
    assert.equal(rows.length, stats.totals.bookings);
    for (const row of rows) assert.match(row, /,sample,SAMPLE,Demo service: nobody phones the caller back$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('running twice does not duplicate: the second run is skipped and the file is byte-identical', () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  try {
    seedDemo({ file, now: NOW });
    const before = readFileSync(file, 'utf8');
    const again = seedDemo({ file, now: NOW });
    assert.equal(again.action, 'skipped');
    assert.equal(readFileSync(file, 'utf8'), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--reset replaces demo data (same size, not doubled); --clear removes it and leaves an empty store', () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  try {
    const first = seedDemo({ file, now: NOW });
    const reset = seedDemo({ file, reset: true, now: NOW });
    assert.equal(reset.action, 'seeded');
    assert.deepEqual(reset.removed, { callers: first.added.callers, calls: first.added.calls, bookings: first.added.bookings });
    assert.deepEqual(reset.added, first.added);
    assert.equal(readJson(file).calls.length, first.added.calls);

    const cleared = seedDemo({ file, clear: true, now: NOW });
    assert.equal(cleared.action, 'cleared');
    const body = readJson(file);
    assert.deepEqual([Object.keys(body.callers).length, body.calls.length, body.bookings.length], [0, 0, 0]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--reset and --clear never touch real rows: a real caller, call and booking survive both', () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  try {
    const live = createStore({ path: file, now: () => new Date('2026-12-20T08:00:00Z'), logger: quiet });
    live.touchCaller(REAL, { name: 'Real Person' });
    live.updateCaller(REAL, { lastIntent: 'mandi', lastCity: 'meerut', lastCrop: 'wheat' });
    live.logCall({ from: REAL, intent: 'mandi', outcome: 'answered', dataSource: 'live', crop: 'wheat', city: 'meerut', latencyMs: 120 });
    live.addBooking({ from: REAL, slot: 'morning', dataMode: 'live' });
    const realBefore = JSON.stringify({ c: live.getCaller(REAL), b: live.listBookings(), s: live.stats().recentCalls });

    seedDemo({ file, now: NOW });
    seedDemo({ file, reset: true, now: NOW });
    const mid = createStore({ path: file, now: () => NOW, logger: quiet });
    assert.equal(mid.getCaller(REAL).name, 'Real Person');
    assert.equal(mid.stats().totals.uniqueCallers, DEMO_CALLER_COUNT + 1);

    const cleared = seedDemo({ file, clear: true, now: NOW });
    assert.deepEqual(cleared.untouched, { callers: 1, calls: 1, bookings: 1 });
    const after = createStore({ path: file, now: () => NOW, logger: quiet });
    assert.equal(JSON.stringify({ c: after.getCaller(REAL), b: after.listBookings(), s: after.stats().recentCalls }), realBefore);
    assert.equal(after.stats().totals.uniqueCallers, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a corrupt or foreign file is refused and left byte-for-byte untouched (exit code 1)', () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  try {
    for (const junk of ['{ not json', '[1,2,3]', '{"callers":[],"bookings":[],"calls":[]}']) {
      writeFileSync(file, junk);
      for (const flags of [[], ['--reset'], ['--clear']]) {
        const c = capture();
        assert.equal(main([...flags, '--store', file], {}, c.io), 1, `${junk} ${flags}`);
        assert.match(c.err.join('\n'), /not a valid store file; leaving it untouched/);
        assert.equal(readFileSync(file, 'utf8'), junk);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('command line: STORE_PATH and --store, :memory: refused, bad flags rejected, output says DEMO and SAMPLE', () => {
  const dir = tmp();
  const viaEnv = path.join(dir, 'env.json');
  const viaFlag = path.join(dir, 'flag.json');
  try {
    let c = capture();
    assert.equal(main([], { STORE_PATH: viaEnv }, c.io), 0);
    assert.equal(Object.keys(readJson(viaEnv).callers).length, DEMO_CALLER_COUNT);
    const text = c.out.join('\n');
    assert.match(text, /Seeded DEMO data/);
    assert.match(text, /SAMPLE/);
    assert.match(text, /latency is 0 \(not a measurement\)/);
    assert.match(text, /Stop the server before seeding/);
    assert.ok(text.includes(demoPhone(1)) && text.includes(demoPhone(DEMO_CALLER_COUNT)), 'prints the fake number range');
    assert.ok(text.includes(demoName(1).replace(' 1', '')), 'says the callers are named Demo Caller');

    c = capture();
    assert.equal(main(['--store', viaFlag], { STORE_PATH: viaEnv }, c.io), 0, '--store wins over STORE_PATH');
    assert.equal(Object.keys(readJson(viaFlag).callers).length, DEMO_CALLER_COUNT);

    c = capture();
    assert.equal(main([], { STORE_PATH: viaEnv }, c.io), 0);
    assert.match(c.out.join('\n'), /already in this store; nothing changed/);

    c = capture();
    assert.equal(main(['--clear', '--store', viaFlag], {}, c.io), 0);
    assert.match(c.out.join('\n'), /Demo data cleared/);

    for (const [argv, env] of [[[], { STORE_PATH: ':memory:' }], [['--store', ':memory:'], {}]]) {
      c = capture();
      assert.equal(main(argv, env, c.io), 1);
      assert.match(c.err.join('\n'), /nothing to seed/);
    }
    for (const argv of [['--nope'], ['--reset', '--clear'], ['--store']]) {
      c = capture();
      assert.equal(main(argv, {}, c.io), 2, argv.join(' '));
      assert.match(c.err.join('\n'), /Usage:/);
    }
    c = capture();
    assert.equal(main(['--help'], {}, c.io), 0);
    assert.match(c.out.join('\n'), /--reset/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the real script (child process) seeds a file, and the real server then serves it: SAMPLE everywhere, numbers masked', async () => {
  const dir = tmp();
  const file = path.join(dir, 'store.json');
  const run = spawnSync(process.execPath, ['scripts/seed-demo.js'], { cwd: new URL('..', import.meta.url), env: { PATH: process.env.PATH, STORE_PATH: file }, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Seeded DEMO data/);
  assert.equal(run.stderr, '');

  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, PORT: '0', STORE_PATH: file },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const exited = once(child, 'exit');
  try {
    const deadline = Date.now() + 8000;
    while (!/"event":"listening"/.test(out) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    const base = `http://127.0.0.1:${JSON.parse(out.split('\n').find((l) => l.includes('"event":"listening"'))).port}`;
    const stats = await (await fetch(`${base}/api/stats`)).json();
    assert.equal(stats.totals.uniqueCallers, DEMO_CALLER_COUNT);
    assert.equal(stats.dataSources.live, 0);
    assert.equal(stats.sampleShare, 1);
    assert.ok(stats.totals.bookings > 0);
    assert.ok(!JSON.stringify(stats).includes(DEMO_PHONE_PREFIX));
    const csv = await (await fetch(`${base}/api/bookings.csv`)).text();
    for (const row of csv.trim().split('\r\n').slice(1)) assert.match(row, /,SAMPLE,/);
    const dash = await (await fetch(`${base}/dashboard`)).text();
    assert.match(dash, /SAMPLE/);
  } finally {
    child.kill('SIGTERM');
    await exited;
    rmSync(dir, { recursive: true, force: true });
  }
});
