import test from 'node:test'; import assert from 'node:assert/strict';
import { cooldownSeconds, countRecent, HARD_CAP_SECONDS } from '../extension/src/lib/friction.js';
test('grows with repeats', () => { assert.ok(cooldownSeconds({}, 3) > cooldownSeconds({}, 0)); });
test('disabled friction is zero', () => assert.equal(cooldownSeconds({ enabled: false }, 9), 0));
test('never exceeds hard cap even with hostile config', () => {
  assert.ok(cooldownSeconds({ maxSeconds: 1e9, baseSeconds: 1e9 }, 1e6) <= HARD_CAP_SECONDS);
});
test('handles garbage input', () => assert.ok(Number.isFinite(cooldownSeconds({ baseSeconds: NaN }, 'x'))));
test('countRecent only counts weakening events in window', () => {
  const now = 1e12; const h = 3600e3;
  const ev = [{ weakening: true, ts: now - h }, { weakening: true, ts: now - 30 * h }, { weakening: false, ts: now }];
  assert.equal(countRecent(ev, 24, now), 1);
});
