// Configurable, bounded friction. Always finite so users are never trapped.
export const FRICTION_DEFAULTS = Object.freeze({
  enabled: true, baseSeconds: 30, perRepeatSeconds: 30, maxSeconds: 300, windowHours: 24
});
export const HARD_CAP_SECONDS = 600;

export function cooldownSeconds(cfg, recentWeakeningCount) {
  const c = { ...FRICTION_DEFAULTS, ...(cfg || {}) };
  if (!c.enabled) return 0;
  const n = Math.max(0, Number(recentWeakeningCount) || 0);
  const num = (v, d) => (Number.isFinite(+v) ? +v : d);
  const raw = num(c.baseSeconds, 30) + num(c.perRepeatSeconds, 30) * n;
  const cap = Math.min(Math.max(0, num(c.maxSeconds, 300)), HARD_CAP_SECONDS);
  return Math.max(0, Math.min(raw, cap));
}
export function countRecent(events, windowHours, now = Date.now()) {
  const since = now - windowHours * 3600 * 1000;
  return events.filter(e => e.weakening && e.ts >= since).length;
}
