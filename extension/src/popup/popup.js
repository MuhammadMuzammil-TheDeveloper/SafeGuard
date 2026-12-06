import { send, el, LABEL, guardedChange, catLabel, fmt } from '../lib/client.js';
const app = document.getElementById('app');
async function render() {
  const s = await send({ cmd: 'getState' });
  app.replaceChildren();
  if (!s || s.error) { app.append(el('p', { className: 'err', textContent: 'Could not reach SafeGuard. Try reloading the extension.' })); return; }
  app.append(el('span', { className: `badge ${s.status}`, textContent: LABEL[s.status] }));
  if (s.status === 'SETUP_REQUIRED') {
    app.append(el('div', { className: 'card' }, el('p', { textContent: 'Finish setup to start protecting your decisions.' }),
      el('button', { textContent: 'Open setup', onclick: () => chrome.runtime.openOptionsPage() })));
    return;
  }
  const c = s.config;
  app.append(el('div', { className: 'card' },
    el('p', { textContent: `Blocking: ${s.redirectPermission ? 'with SafeGuard block page' : 'basic (browser error page)'}` }),
    el('p', { textContent: `Search protection: ${c.safeSearch && s.redirectPermission ? 'on' : 'off'}` })));
  if (s.status === 'PROTECTION_ERROR') app.append(el('p', { className: 'err', textContent: 'Protection rules are not fully applied. SafeGuard retries automatically; you can also open the dashboard.' }));
  app.append(c.enabled
    ? el('button', { className: 'ghost', textContent: 'Turn protection off…', onclick: () => guardedChange({ enabled: false }, 'Turn protection off?', render) })
    : el('button', { textContent: 'Turn protection on', onclick: async () => { await send({ cmd: 'updateConfig', patch: { enabled: true } }); render(); } }));
  const ev = s.events[0];
  if (ev) app.append(el('div', { className: 'card' }, el('p', { textContent: 'Latest event' }),
    el('span', { className: 'tag', textContent: catLabel(ev.category) }), ' ', el('span', { textContent: `${ev.type.replace(/_/g, ' ')} · ${fmt(ev.ts)}` })));
  app.append(el('p', {}, el('a', { href: '#', textContent: 'Open dashboard', onclick: (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); } })));
}
render();
