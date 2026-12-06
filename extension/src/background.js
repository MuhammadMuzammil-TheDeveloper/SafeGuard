import { classify, HEARTBEAT_GAP_MS } from './lib/classify.js';
import { cooldownSeconds, countRecent, FRICTION_DEFAULTS } from './lib/friction.js';
import { buildRules, normalizeDomain } from './lib/rules.js';

const DEFAULT_CONFIG = {
  setupComplete: false, enabled: false, categories: { adult: true },
  customBlocked: [], allowlist: [], safeSearch: true,
  friction: { ...FRICTION_DEFAULTS }, blockedCount: 0
};
const MAX_EVENTS = 500;
const UNLOCK_WINDOW_MS = 10 * 60 * 1000;

const blocklist = async () => (await fetch(chrome.runtime.getURL('data/blocklist.json'))).json();
const load = async () => {
  const d = await chrome.storage.local.get(['config', 'events', 'lastBeat', 'rulesError', 'pending']);
  return { config: { ...DEFAULT_CONFIG, ...(d.config || {}) }, events: d.events || [],
    lastBeat: d.lastBeat || 0, rulesError: d.rulesError || null, pending: d.pending || null };
};
const canRedirect = () => chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] });

async function logEvent(signal, extra = {}) {
  const c = classify(signal);
  if (!c) return null;
  const { events } = await load();
  // Privacy: only type, category, confidence, time, and optional user-entered reason. No URLs, no queries.
  const ev = { id: crypto.randomUUID(), ts: Date.now(), type: signal.type, ...c, ...extra };
  events.push(ev);
  await chrome.storage.local.set({ events: events.slice(-MAX_EVENTS) });
  return ev;
}

async function applyRules() {
  const { config } = await load();
  try {
    const redirect = await canRedirect();
    const rules = buildRules(config, await blocklist(), chrome.runtime.getURL('/').replace(/\/$/, '/'), redirect);
    const old = await chrome.declarativeNetRequest.getDynamicRules();
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: old.map(r => r.id), addRules: rules });
    await chrome.storage.local.set({ rulesError: null });
    return true;
  } catch (e) {
    await chrome.storage.local.set({ rulesError: String(e.message || e).slice(0, 200) });
    await logEvent({ type: 'rules_update_failed' });
    return false;
  }
}

async function status() {
  const { config, rulesError } = await load();
  if (!config.setupComplete) return 'SETUP_REQUIRED';
  if (rulesError) return 'PROTECTION_ERROR';
  if (!config.enabled) return 'PROTECTION_DISABLED';
  const [installed, expected] = [
    (await chrome.declarativeNetRequest.getDynamicRules()).length,
    buildRules(config, await blocklist(), chrome.runtime.getURL('/'), await canRedirect()).length];
  return installed === expected ? 'PROTECTED' : 'PROTECTION_ERROR';
}

// Weakening changes require a cooldown (friction) and a recorded reason window.
async function requestUnlock(reason) {
  const { config, events } = await load();
  const n = countRecent(events, config.friction.windowHours || 24);
  const secs = cooldownSeconds(config.friction, n);
  const pending = { startedAt: Date.now(), unlockAt: Date.now() + secs * 1000,
    reason: String(reason || '').slice(0, 280), cooldown: secs };
  await chrome.storage.local.set({ pending });
  return pending;
}
async function consumeUnlock() {
  const { pending } = await load();
  if (!pending) return null;
  const now = Date.now();
  if (now < pending.unlockAt || now > pending.unlockAt + UNLOCK_WINDOW_MS) return null;
  await chrome.storage.local.remove('pending');
  return pending;
}

function diffWeakening(cur, next) {
  const w = [];
  if (cur.enabled && !next.enabled) w.push('protection_disabled');
  if (cur.safeSearch && !next.safeSearch) w.push('safesearch_off');
  for (const k of Object.keys(cur.categories)) if (cur.categories[k] && !next.categories[k]) w.push('category_off');
  if (cur.customBlocked.some(d => !next.customBlocked.includes(d))) w.push('custom_block_removed');
  if (next.allowlist.some(d => !cur.allowlist.includes(d))) w.push('allowlist_added');
  if (next.friction.enabled === false && cur.friction.enabled) w.push('friction_off');
  return w;
}

function sanitize(patch, cur) {
  const n = structuredClone(cur);
  if ('enabled' in patch) n.enabled = !!patch.enabled;
  if ('safeSearch' in patch) n.safeSearch = !!patch.safeSearch;
  if ('setupComplete' in patch) n.setupComplete = !!patch.setupComplete;
  if (patch.categories) for (const k of Object.keys(cur.categories)) if (k in patch.categories) n.categories[k] = !!patch.categories[k];
  for (const key of ['customBlocked', 'allowlist']) if (Array.isArray(patch[key]))
    n[key] = [...new Set(patch[key].slice(0, 500).map(normalizeDomain).filter(Boolean))];
  if (patch.friction) {
    const f = patch.friction;
    n.friction = { enabled: f.enabled !== false,
      baseSeconds: clamp(f.baseSeconds, 0, 600, 30), perRepeatSeconds: clamp(f.perRepeatSeconds, 0, 300, 30),
      maxSeconds: clamp(f.maxSeconds, 0, 600, 300), windowHours: clamp(f.windowHours, 1, 168, 24) };
  }
  return n;
}
const clamp = (v, lo, hi, d) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d;

async function updateConfig(patch) {
  const { config } = await load();
  const next = sanitize(patch, config);
  const weak = diffWeakening(config, next);
  let reason;
  if (weak.length) {
    const unlock = await consumeUnlock();
    if (!unlock) return { ok: false, error: 'cooldown_required' };
    reason = unlock.reason;
  }
  await chrome.storage.local.set({ config: next });
  const ok = await applyRules();
  const type = weak.includes('protection_disabled') ? 'protection_disabled'
    : (!config.enabled && next.enabled) ? 'protection_enabled'
    : (JSON.stringify([config.customBlocked, config.allowlist]) !== JSON.stringify([next.customBlocked, next.allowlist])) ? 'blocklist_modified'
    : 'config_changed';
  if (config.setupComplete) await logEvent({ type }, { weakening: weak.length > 0, changes: weak, reason });
  await scheduleReminder();
  return { ok, status: await status() };
}

async function scheduleReminder() {
  const { config } = await load();
  if (config.setupComplete && !config.enabled) chrome.alarms.create('reminder', { periodInMinutes: 30 });
  else chrome.alarms.clear('reminder');
}

async function heartbeat() {
  const { lastBeat } = await load();
  const now = Date.now();
  if (lastBeat) await logEventIfGap(now - lastBeat);
  await chrome.storage.local.set({ lastBeat: now });
}
async function logEventIfGap(gapMs) { await logEvent({ type: 'heartbeat_gap', gapMs }, { gapMs }); }

chrome.runtime.onInstalled.addListener(async () => {
  const { config } = await load();
  await chrome.storage.local.set({ config });
  chrome.alarms.create('heartbeat', { periodInMinutes: 1 });
  await applyRules();
});
chrome.runtime.onStartup.addListener(async () => {
  chrome.alarms.create('heartbeat', { periodInMinutes: 1 });
  await heartbeat(); await applyRules(); await scheduleReminder();
});
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === 'heartbeat') {
    await heartbeat();
    if ((await status()) === 'PROTECTION_ERROR') await applyRules();
  }
  if (a.name === 'reminder') chrome.notifications.create({ type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: 'SafeGuard protection is off', message: 'Ready to turn it back on? Open SafeGuard.' });
});
chrome.permissions.onRemoved.addListener(async () => {
  await logEvent({ type: 'permission_removed' }); await applyRules();
});
chrome.permissions.onAdded.addListener(() => applyRules());

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (sender.id !== chrome.runtime.id) return;
  (async () => {
    switch (msg?.cmd) {
      case 'getState': { const s = await load();
        return { status: await status(), config: s.config, events: s.events.slice(-100).reverse(),
          pending: s.pending, redirectPermission: await canRedirect() }; }
      case 'requestUnlock': return requestUnlock(msg.reason);
      case 'updateConfig': return updateConfig(msg.patch || {});
      case 'cancelUnlock': await chrome.storage.local.remove('pending'); return { ok: true };
      case 'deleteEvents': await chrome.storage.local.set({ events: [] }); return { ok: true };
      default: return { ok: false, error: 'unknown_command' };
    }
  })().then(send).catch(e => send({ ok: false, error: String(e.message || e) }));
  return true;
});
