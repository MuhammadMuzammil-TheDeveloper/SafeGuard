import test from 'node:test'; import assert from 'node:assert/strict';
import { classify, CATEGORY, HEARTBEAT_GAP_MS } from '../extension/src/lib/classify.js';
test('UI changes are confirmed, never bypass', () => {
  for (const t of ['protection_disabled', 'config_changed', 'blocklist_modified']) {
    const c = classify({ type: t }); assert.equal(c.category, CATEGORY.CONFIRMED_CONFIG_CHANGE); assert.equal(c.confidence, 'high');
  }
});
test('network failures are never classified as bypass', () => {
  for (const t of ['network_failure', 'rules_update_failed']) assert.equal(classify({ type: t }).category, CATEGORY.ACCIDENTAL_FAILURE);
});
test('permission removal is only a possible bypass', () => {
  const c = classify({ type: 'permission_removed' }); assert.equal(c.category, CATEGORY.POSSIBLE_BYPASS); assert.notEqual(c.confidence, 'high');
});
test('small heartbeat gap yields no event; large gap is unknown/low', () => {
  assert.equal(classify({ type: 'heartbeat_gap', gapMs: 60000 }), null);
  const c = classify({ type: 'heartbeat_gap', gapMs: HEARTBEAT_GAP_MS + 1 });
  assert.equal(c.category, CATEGORY.UNKNOWN); assert.equal(c.confidence, 'low');
});
test('unknown types and bad input do not throw or claim intent', () => {
  assert.equal(classify({ type: 'zzz' }).category, CATEGORY.UNKNOWN); assert.equal(classify(null).category, CATEGORY.UNKNOWN);
});
test('no classification field implies intent', () => {
  for (const t of ['permission_removed', 'heartbeat_gap', 'rules_mismatch']) {
    const c = classify({ type: t, gapMs: 1e9 }); assert.ok(!/intentional|deliberate bypass/i.test(c.category));
  }
});
