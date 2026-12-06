export const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => {
  res(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : r);
}));
export const LABEL = { PROTECTED: 'Protected', PROTECTION_DISABLED: 'Protection disabled',
  PROTECTION_ERROR: 'Protection error', SETUP_REQUIRED: 'Setup required' };
export const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  kids.flat().forEach(k => n.append(k)); return n;
};
const CAT = { confirmed_config_change: 'Confirmed change', possible_bypass: 'Possible bypass',
  accidental_failure: 'Technical failure', unknown: 'Unknown' };
export const catLabel = (c) => CAT[c] || 'Unknown';
export const fmt = (ts) => new Date(ts).toLocaleString();

// Friction dialog: reason -> cooldown countdown -> confirm. Always cancellable.
export function guardedChange(patch, title, onDone) {
  const dlg = el('dialog', { ariaLabelledby: 'gt' });
  const h = el('h2', { id: 'gt', textContent: title });
  const msg = el('p', { textContent: 'Changing protection is your choice. Taking a moment first helps protect the decision you made when you felt strongest.' });
  const reason = el('textarea', { rows: 3, maxLength: 280, placeholder: 'Optional: what is going on right now?', ariaLabel: 'Reason (optional)' });
  const status = el('p', { role: 'status' });
  const go = el('button', { textContent: 'Continue' });
  const confirm = el('button', { textContent: 'Confirm change', disabled: true });
  const cancel = el('button', { className: 'ghost', textContent: 'Keep protection as it is' });
  let timer;
  const close = async () => { clearInterval(timer); await send({ cmd: 'cancelUnlock' }); dlg.close(); dlg.remove(); };
  cancel.onclick = close;
  go.onclick = async () => {
    go.disabled = true; reason.disabled = true;
    const p = await send({ cmd: 'requestUnlock', reason: reason.value });
    const tick = () => {
      const left = Math.ceil((p.unlockAt - Date.now()) / 1000);
      if (left > 0) { status.textContent = `Please wait ${left}s. You can still cancel.`; }
      else { clearInterval(timer); status.textContent = 'You can confirm now.'; confirm.disabled = false; }
    };
    tick(); timer = setInterval(tick, 500);
  };
  confirm.onclick = async () => {
    confirm.disabled = true;
    const r = await send({ cmd: 'updateConfig', patch });
    status.textContent = r.ok ? 'Done.' : `Could not apply: ${r.error || 'unknown error'}`;
    status.className = r.ok ? 'ok' : 'err';
    if (r.ok) { setTimeout(async () => { dlg.close(); dlg.remove(); onDone?.(); }, 400); }
  };
  dlg.append(h, msg, reason, status, el('div', { className: 'row' }, go, confirm, cancel));
  document.body.append(dlg); dlg.showModal();
}
