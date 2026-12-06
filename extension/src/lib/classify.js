// Pure logic: classify an observed signal. Never labels uncertain events as intentional.
export const CATEGORY = Object.freeze({
  CONFIRMED_CONFIG_CHANGE: 'confirmed_config_change',
  POSSIBLE_BYPASS: 'possible_bypass',
  ACCIDENTAL_FAILURE: 'accidental_failure',
  UNKNOWN: 'unknown'
});
export const HEARTBEAT_GAP_MS = 5 * 60 * 1000;

export function classify(signal) {
  const s = signal || {};
  switch (s.type) {
    case 'protection_disabled':
    case 'protection_enabled':
    case 'config_changed':
    case 'blocklist_modified':
      return r(CATEGORY.CONFIRMED_CONFIG_CHANGE, 'high',
        'Change made through the SafeGuard interface. Intent is not judged.');
    case 'permission_removed':
      return r(CATEGORY.POSSIBLE_BYPASS, 'medium',
        'A permission SafeGuard needs was removed in browser settings. This may be deliberate or accidental.');
    case 'rules_mismatch':
      return r(CATEGORY.UNKNOWN, 'low',
        'Installed blocking rules do not match expectations and no error was reported.');
    case 'rules_update_failed':
    case 'network_failure':
      return r(CATEGORY.ACCIDENTAL_FAILURE, 'medium',
        'A technical failure occurred. Failures are never treated as intentional bypass.');
    case 'heartbeat_gap':
      if (!(s.gapMs > HEARTBEAT_GAP_MS)) return null;
      return r(CATEGORY.UNKNOWN, 'low',
        'SafeGuard was not running for a while. Browser closed, sleep, or the extension being disabled look identical from inside the extension.');
    default:
      return r(CATEGORY.UNKNOWN, 'low', 'Unrecognised event.');
  }
}
function r(category, confidence, explanation) { return { category, confidence, explanation }; }
