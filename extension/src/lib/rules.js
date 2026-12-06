// Builds declarativeNetRequest dynamic rules from config. Pure; unit-tested.
export const ID = { BLOCK: 1000, CUSTOM: 2000, ALLOW: 3000, SAFE: 4000 };
const ENGINES = [
  { name: 'google', domains: ['google.com'], path: '/search', param: 'safe', value: 'active' },
  { name: 'bing', domains: ['bing.com'], path: '/search', param: 'adlt', value: 'strict' },
  { name: 'duckduckgo', domains: ['duckduckgo.com'], path: '/', param: 'kp', value: '1' }
];
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
export function normalizeDomain(input) {
  if (typeof input !== 'string') return null;
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#:]/)[0];
  return DOMAIN_RE.test(d) ? d : null;
}
export function buildRules(cfg, blocklist, baseUrl, canRedirect) {
  if (!cfg.enabled) return [];
  const rules = [];
  const blockAction = (cat) => canRedirect
    ? { type: 'redirect', redirect: { regexSubstitution:
        `${baseUrl}src/pages/blocked.html?c=${encodeURIComponent(cat)}&d=\\1` } }
    : { type: 'block' };
  const cond = (domains) => ({
    requestDomains: domains, resourceTypes: ['main_frame', 'sub_frame'],
    ...(canRedirect ? { regexFilter: '^https?://([^/:?#]+)' } : {})
  });
  let i = 0;
  for (const [key, cat] of Object.entries(blocklist.categories)) {
    if (!cfg.categories?.[key]) continue;
    rules.push({ id: ID.BLOCK + i++, priority: 10, action: blockAction(key), condition: cond(cat.domains) });
  }
  const custom = (cfg.customBlocked || []).map(normalizeDomain).filter(Boolean);
  if (custom.length) rules.push({ id: ID.CUSTOM, priority: 10, action: blockAction('custom'), condition: cond(custom) });
  const allow = (cfg.allowlist || []).map(normalizeDomain).filter(Boolean);
  if (allow.length) rules.push({ id: ID.ALLOW, priority: 100, action: { type: 'allowAllRequests' },
    condition: { requestDomains: allow, resourceTypes: ['main_frame'] } });
  if (cfg.safeSearch && canRedirect) {
    ENGINES.forEach((e, k) => {
      rules.push({ id: ID.SAFE + k * 2, priority: 6, action: { type: 'allow' },
        condition: { requestDomains: e.domains, resourceTypes: ['main_frame'],
          urlFilter: `${e.param}=${e.value}` } });
      rules.push({ id: ID.SAFE + k * 2 + 1, priority: 5,
        action: { type: 'redirect', redirect: { transform: { queryTransform:
          { addOrReplaceParams: [{ key: e.param, value: e.value }] } } } },
        condition: { requestDomains: e.domains, resourceTypes: ['main_frame'],
          urlFilter: `||${e.domains[0]}${e.path}` } });
    });
  }
  return rules;
}
