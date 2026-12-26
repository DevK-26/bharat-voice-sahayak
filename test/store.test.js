import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_CALLS, createStore, maskPhone, normalizePhone } from '../src/store.js';

const quiet = { log() {} };
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bvs-store-'));
const open = (file, extra = {}) => createStore({ path: file, logger: quiet, ...extra });

test('normalizePhone accepts E.164 only; maskPhone hides all but the last 4 digits', () => {
  assert.equal(normalizePhone(' +91 98765-43210 '), '+919876543210');
  assert.equal(normalizePhone('anonymous'), '');
  assert.equal(normalizePhone('client:abc'), '');
  assert.equal(normalizePhone('9876543210'), '');
  assert.equal(normalizePhone(undefined), '');
  assert.equal(maskPhone('+919876543210'), '+XXXXXXXX3210');
  assert.equal(maskPhone('junk'), 'unknown');
});

test('creates missing directories and persists across instances', () => {
  const file = path.join(tmpDir(), 'deep', 'nested', 'store.json');
  const a = open(file);
  assert.equal(a.mode, 'file');
  assert.equal(a.touchCaller('+919876543210', { name: 'Ramesh' }), null);
  a.updateCaller('+919876543210', { lastIntent: 'mandi', lastCity: 'meerut', lastCrop: 'wheat' });
  a.addBooking({ from: '+919876543210', slot: 'evening' });
  a.logCall({ from: '+919876543210', intent: 'mandi', outcome: 'answered', latencyMs: 12, dataSource: 'sample' });

  const b = open(file);
  const caller = b.getCaller('+919876543210');
  assert.equal(caller.name, 'Ramesh');
  assert.equal(caller.callCount, 1);
  assert.equal(caller.lastCity, 'meerut');
  assert.equal(caller.lastCrop, 'wheat');
  assert.equal(caller.lastIntent, 'mandi');
  assert.ok(caller.lastCallAt);
  const stats = b.stats();
  assert.equal(stats.totals.bookings, 1);
  assert.equal(stats.recentCalls.length, 1);
  assert.equal(fs.readdirSync(path.dirname(file)).filter((f) => f.endsWith('.tmp')).length, 0, 'no temp files left');
});

test('touchCaller returns the PREVIOUS record and counts calls', () => {
  const s = open(':memory:');
  assert.equal(s.touchCaller('+911111111111'), null);
  s.updateCaller('+911111111111', { lastIntent: 'aqi', lastCity: 'delhi' });
  const prev = s.touchCaller('+911111111111');
  assert.equal(prev.lastCity, 'delhi');
  assert.equal(prev.callCount, 1);
  assert.equal(s.getCaller('+911111111111').callCount, 2);
  assert.equal(s.touchCaller('anonymous'), null); // unusable numbers are ignored
  assert.equal(s.stats().totals.uniqueCallers, 1);
  assert.equal(s.stats().totals.returningCallers, 1);
});

test('corrupt file is moved aside and the store starts empty', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'store.json');
  fs.writeFileSync(file, '{ this is not json');
  const s = open(file);
  assert.equal(s.info.recoveredFromCorrupt, true);
  assert.equal(s.stats().totals.uniqueCallers, 0);
  assert.equal(s.mode, 'file');
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('store.json.corrupt-')), 'corrupt copy kept for inspection');
  s.touchCaller('+912222222222');
  assert.equal(open(file).getCaller('+912222222222').callCount, 1);
});

test('valid JSON with the wrong shape counts as corrupt', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'store.json');
  fs.writeFileSync(file, JSON.stringify({ callers: [], bookings: {}, calls: 3 }));
  assert.equal(open(file).info.recoveredFromCorrupt, true);
});

test('hand-edited junk entries are dropped on load, not trusted', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'store.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      callers: { 'not-a-phone': { callCount: 1 }, '+913333333333': { callCount: 2, lastCity: '../x', name: '<b>Sita</b>' } },
      bookings: [null, { slot: 'midnight', ts: '2026-12-01T00:00:00Z' }, { slot: 'morning', ts: '2026-12-01T00:00:00Z', from: '+913333333333' }],
      calls: [42, { ts: 'garbage' }, { ts: '2026-12-01T00:00:00Z', intent: 'mandi', outcome: 'answered', latencyMs: 5 }],
    }),
  );
  const s = open(file);
  const caller = s.getCaller('+913333333333');
  assert.equal(caller.callCount, 2);
  assert.equal(caller.lastCity, '');
  assert.equal(caller.name, 'bSitab'); // markup characters stripped, letters kept
  assert.doesNotMatch(caller.name, /[<>/]/);
  assert.equal(s.stats().totals.bookings, 1);
  assert.equal(s.stats().totals.turnsLogged, 1);
  assert.equal(s.stats().totals.uniqueCallers, 1);
});

test('unwritable path: falls back to memory, keeps working, never throws', () => {
  const dir = tmpDir();
  const blocker = path.join(dir, 'a-file');
  fs.writeFileSync(blocker, 'x');
  const logs = [];
  const s = createStore({ path: path.join(blocker, 'sub', 'store.json'), logger: { log: (m) => logs.push(m) } }); // parent is a file
  assert.equal(s.mode, 'memory');
  assert.ok(s.info.reason);
  assert.doesNotThrow(() => s.touchCaller('+914444444444'));
  s.logCall({ from: '+914444444444', intent: 'aqi', outcome: 'answered', latencyMs: 3, dataSource: 'live' });
  assert.equal(s.stats().totals.uniqueCallers, 1);
  assert.equal(s.stats().dataSources.live, 1);
  assert.equal(logs.length, 1, 'the failure is logged once, not on every write');
});

test(':memory: and empty path never touch disk', () => {
  const before = fs.readdirSync(process.cwd());
  for (const p of [':memory:', '', undefined]) {
    const s = createStore({ path: p, logger: quiet });
    assert.equal(s.mode, 'memory');
    s.touchCaller('+915555555555');
  }
  assert.deepEqual(fs.readdirSync(process.cwd()), before);
});

test('call log: sanitizes fields, caps its size, updates sms status', () => {
  const s = open(':memory:');
  const e = s.logCall({ from: 'anonymous', intent: '<script>', outcome: 'answered', latencyMs: -5, dataSource: 'bogus', sms: 'maybe' });
  assert.equal(e.intent, 'unknown');
  assert.equal(e.latencyMs, 0);
  assert.equal(e.dataSource, null);
  assert.equal(e.sms, null);
  assert.equal(e.from, '');
  assert.equal(s.updateCall(e.id, { sms: 'failed' }), true);
  assert.equal(s.updateCall(e.id, { sms: 'bogus' }), false);
  assert.equal(s.updateCall('nope', { sms: 'sent' }), false);
  for (let i = 0; i < MAX_CALLS + 10; i += 1) s.logCall({ intent: 'mandi', outcome: 'answered', latencyMs: 1 });
  assert.equal(s.stats().totals.turnsLogged, MAX_CALLS);
});

test('addBooking rejects unknown slots; stats mask numbers, report avg latency, and carry no names', () => {
  const s = open(':memory:');
  assert.equal(s.addBooking({ from: '+916666666666', slot: 'midnight' }), null);
  const b = s.addBooking({ from: '+916666666666', slot: 'morning' });
  assert.equal(b.status, 'requested');
  s.touchCaller('+916666666666', { name: 'Gita' });
  s.logCall({ from: '+916666666666', intent: 'greeting', outcome: 'greeted', latencyMs: 10 });
  s.logCall({ from: '+916666666666', intent: 'mandi', outcome: 'answered', latencyMs: 30, dataSource: 'sample' });
  const stats = s.stats();
  assert.equal(stats.avgLatencyMs, 20);
  assert.equal(stats.totals.calls, 1);
  assert.equal(stats.outcomes.answered, 1);
  assert.equal(stats.recentBookings[0].from, '+XXXXXXXX6666');
  const json = JSON.stringify(stats);
  assert.doesNotMatch(json, /916666666666/);
  assert.doesNotMatch(json, /Gita/);
  assert.equal(open(':memory:').stats().avgLatencyMs, null);
});

test('the file on disk holds no secret-looking config and is private (0600)', () => {
  const file = path.join(tmpDir(), 'store.json');
  const s = open(file);
  s.touchCaller('+917777777777');
  assert.equal(fs.statSync(file).mode & 0o077, 0);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /token|secret|password|AC[0-9a-f]{32}/i);
});
