import test from 'node:test'; import assert from 'node:assert/strict';
import { buildRules, normalizeDomain } from '../extension/src/lib/rules.js';
import fs from 'node:fs';
const bl = JSON.parse(fs.readFileSync(new URL('../extension/data/blocklist.json', import.meta.url)));
const base = { enabled: true, categories: { adult: true }, customBlocked: [], allowlist: [], safeSearch: true };
test('disabled yields no rules', () => assert.deepEqual(buildRules({ ...base, enabled: false }, bl, 'chrome-extension://x/', true), []));
test('without host permission uses plain block and no search rules', () => {
  const r = buildRules(base, bl, 'chrome-extension://x/', false);
  assert.ok(r.every(x => x.action.type === 'block'));
});
test('with permission redirects to block page and adds search rules', () => {
  const r = buildRules(base, bl, 'chrome-extension://x/', true);
  assert.ok(r.some(x => x.action.type === 'redirect' && x.action.redirect.regexSubstitution?.includes('blocked.html')));
  assert.equal(r.filter(x => x.action.type === 'allow').length, 3);
});
test('rule ids are unique and ints', () => {
  const r = buildRules({ ...base, customBlocked: ['a.com'], allowlist: ['b.com'] }, bl, 'chrome-extension://x/', true);
  const ids = r.map(x => x.id); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every(Number.isInteger));
});
test('normalizeDomain accepts urls and rejects junk/injection', () => {
  assert.equal(normalizeDomain('https://www.Example.com/path?q=1'), 'example.com');
  for (const bad of ['', 'localhost', 'a b.com', '../x', '*', 5, null, '<script>.com']) assert.equal(normalizeDomain(bad), null);
});
test('safe-search never reads queries: only static params', () => {
  const r = buildRules(base, bl, 'chrome-extension://x/', true).filter(x => x.action.redirect?.transform);
  assert.ok(r.every(x => x.action.redirect.transform.queryTransform.addOrReplaceParams.length === 1));
});
