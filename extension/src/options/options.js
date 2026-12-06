import { send, el, LABEL, guardedChange, catLabel, fmt } from '../lib/client.js';
import { normalizeDomain } from '../lib/rules.js';
const app = document.getElementById('app');
const ORIGINS = { origins: ['http://*/*', 'https://*/*'] };

async function render() {
  const s = await send({ cmd: 'getState' });
  app.replaceChildren();
  if (!s || s.error) { app.append(el('p', { className: 'err', textContent: 'Could not reach the SafeGuard background service. Reload the extension.' })); return; }
  app.append(el('span', { className: `badge ${s.status}`, textContent: LABEL[s.status] }));
  if (!s.config.setupComplete) return renderSetup(s);
  renderStatus(s); renderLists(s); renderFriction(s); renderEvents(s); renderLater(); renderPrivacy();
}

function renderSetup(s) {
  const status = el('p', { role: 'status' });
  const btn = el('button', { textContent: 'Allow on-page blocking and start protection', onclick: async () => {
    const granted = await chrome.permissions.request(ORIGINS);
    status.textContent = granted ? 'Permission granted.' : 'Permission declined. Basic blocking will be used (browser error page, no search protection).';
    await send({ cmd: 'updateConfig', patch: { setupComplete: true, enabled: true } });
    render();
  } });
  app.append(el('div', { className: 'card' },
    el('h2', { textContent: 'Set up protection' }),
    el('p', { textContent: 'SafeGuard blocks sites in this browser only. It cannot filter other browsers, apps, or devices, and it cannot stop you from removing it. Accountability, not force, is the design.' }),
    el('p', { textContent: 'The optional permission lets SafeGuard show its own block page and add safe-search settings. SafeGuard never reads or stores page content, URLs you visit, or search terms.' }),
    btn, status));
}

function renderStatus(s) {
  const c = s.config;
  const toggle = c.enabled
    ? el('button', { className: 'ghost', textContent: 'Turn protection off…', onclick: () => guardedChange({ enabled: false }, 'Turn protection off?', render) })
    : el('button', { textContent: 'Turn protection on', onclick: async () => { await send({ cmd: 'updateConfig', patch: { enabled: true } }); render(); } });
  const rows = [el('div', { className: 'row' }, toggle)];
  if (!s.redirectPermission) rows.push(el('p', {}, 'Extra permission not granted: using basic blocking, no safe-search. ',
    el('button', { className: 'ghost', textContent: 'Grant', onclick: async () => { await chrome.permissions.request(ORIGINS); render(); } })));
  rows.push(el('label', {}, el('input', { type: 'checkbox', checked: c.safeSearch, disabled: !s.redirectPermission,
    onchange: (e) => e.target.checked ? send({ cmd: 'updateConfig', patch: { safeSearch: true } }).then(render)
      : (e.target.checked = true, guardedChange({ safeSearch: false }, 'Turn off search protection?', render)) }),
    ' Search protection (Google safe=active, Bing adlt=strict, DuckDuckGo kp=1). Best effort: engines can ignore or change these.'));
  rows.push(el('p', { textContent: `Blocked page loads this session-independent counter: ${c.blockedCount}` }));
  app.append(el('div', { className: 'card' }, el('h2', { textContent: 'Protection' }), rows));
}

function listEditor(title, key, s, weakenOnRemove, weakenOnAdd) {
  const items = s.config[key];
  const input = el('input', { type: 'text', placeholder: 'example.com', ariaLabel: `Add to ${title}` });
  const msg = el('p', { role: 'status' });
  const add = el('button', { textContent: 'Add', onclick: () => {
    const d = normalizeDomain(input.value);
    if (!d) { msg.textContent = 'Enter a valid domain like example.com'; msg.className = 'err'; return; }
    const patch = { [key]: [...items, d] };
    weakenOnAdd ? guardedChange(patch, `Allow ${d}?`, render) : send({ cmd: 'updateConfig', patch }).then(render);
  } });
  const list = items.length ? el('ul', {}, items.map(d => el('li', { className: 'row' }, el('span', { textContent: d }),
    el('button', { className: 'ghost', textContent: 'Remove', onclick: () => {
      const patch = { [key]: items.filter(x => x !== d) };
      weakenOnRemove ? guardedChange(patch, `Remove ${d}?`, render) : send({ cmd: 'updateConfig', patch }).then(render);
    } })))) : el('p', { textContent: 'Nothing here yet.' });
  return el('div', { className: 'card' }, el('h2', { textContent: title }), list, el('div', { className: 'row' }, input, add), msg);
}
function renderLists(s) {
  app.append(listEditor('Custom blocked sites', 'customBlocked', s, true, false));
  app.append(listEditor('Allowlist (sites never blocked)', 'allowlist', s, false, true));
  const cats = el('div', { className: 'card' }, el('h2', { textContent: 'Blocklist categories' }),
    el('p', { textContent: 'Starter list only; it is not complete. Add custom sites for anything it misses.' }),
    el('label', {}, el('input', { type: 'checkbox', checked: s.config.categories.adult,
      onchange: (e) => e.target.checked ? send({ cmd: 'updateConfig', patch: { categories: { adult: true } } }).then(render)
        : (e.target.checked = true, guardedChange({ categories: { adult: false } }, 'Turn off the adult content list?', render)) }), ' Adult content'));
  app.append(cats);
}

function renderFriction(s) {
  const f = s.config.friction;
  const base = el('input', { type: 'number', min: 0, max: 600, value: f.baseSeconds, ariaLabel: 'Base wait seconds' });
  const step = el('input', { type: 'number', min: 0, max: 300, value: f.perRepeatSeconds, ariaLabel: 'Extra seconds per repeat' });
  const max = el('input', { type: 'number', min: 0, max: 600, value: f.maxSeconds, ariaLabel: 'Maximum wait seconds' });
  const save = el('button', { textContent: 'Save', onclick: () => {
    const friction = { ...f, baseSeconds: +base.value, perRepeatSeconds: +step.value, maxSeconds: +max.value };
    send({ cmd: 'updateConfig', patch: { friction } }).then(render);
  } });
  app.append(el('div', { className: 'card' }, el('h2', { textContent: 'Pause before weakening protection' }),
    el('p', { textContent: 'Before protection is weakened you wait a short time. The wait grows with repeats in the last 24 hours, and is capped at 10 minutes so you are never trapped.' }),
    el('div', { className: 'row' }, 'Base', base, 'Per repeat', step, 'Max', max, save)));
}

function renderEvents(s) {
  const body = s.events.length ? el('ul', {}, s.events.slice(0, 30).map(e => el('li', {},
    el('span', { className: 'tag', textContent: `${catLabel(e.category)} · ${e.confidence} confidence` }),
    el('div', { textContent: `${e.type.replace(/_/g, ' ')} · ${fmt(e.ts)}` }),
    el('p', { textContent: e.explanation }),
    e.reason ? el('p', { textContent: `Your note: ${e.reason}` }) : ''))) : el('p', { textContent: 'No events yet. That is a good sign.' });
  app.append(el('div', { className: 'card' }, el('h2', { textContent: 'Accountability history' }), body,
    el('button', { className: 'ghost', textContent: 'Delete history', onclick: async () => { if (confirm('Delete all local event history?')) { await send({ cmd: 'deleteEvents' }); render(); } } })));
}

function renderLater() {
  app.append(el('div', { className: 'card' }, el('h2', { textContent: 'Not built yet' }),
    el('p', { textContent: 'Trusted partner, Guardian mode, financial commitment simulation, streaks and remote notifications need the backend and are not implemented in this version.' })));
}
function renderPrivacy() {
  app.append(el('div', { className: 'card' }, el('h2', { textContent: 'Privacy' }),
    el('p', { textContent: 'Data stays on this device in extension storage. Event history holds only event type, time, confidence and any note you wrote. No URLs, page content, or search terms are stored or sent anywhere.' })));
}
render();
