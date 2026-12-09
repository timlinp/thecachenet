// Small DOM helpers. User data only ever goes in via textContent / attributes, never innerHTML.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const money = n => (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export function toast(msg, ms = 4000) {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: 'toast' }, msg);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

let current = null;
export function closeSheet() { if (current) current(); }
export function openSheet(title, content) {
  closeSheet();
  return new Promise(resolve => {
    const prevFocus = document.activeElement;
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); current = null; prevFocus?.focus?.(); resolve(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-bar' }, h('b', {}, title), h('button', { class: 'icon', 'aria-label': 'Close', onclick: close }, '×')),
      h('div', { class: 'sheet-body' }, content));
    const wrap = h('div', { class: 'backdrop', onclick: e => { if (e.target === wrap) close(); } }, panel);
    document.body.append(wrap);
    document.addEventListener('keydown', onKey);
    current = close;
    (panel.querySelector('input,select,textarea,button:not(.icon)') || panel).focus?.();
  });
}

export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('small', {}, hint) : null);
export const localToday = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
