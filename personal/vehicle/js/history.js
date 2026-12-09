// History: every entry, newest first, filterable; tap to edit; Mark done for open deferred repairs.
import { live, remove } from './model.js';
import { h, money, openSheet, closeSheet } from './ui.js';
import { KIND_LABEL, markDone } from './forms.js';

// A "Set aside" deposit: how it was split across jars. Read-only; it can be deleted.
function showSaving(ctx, e) {
  const car = ctx.state.car;
  const labelOf = key => {
    if (key === 'buffer') return 'Buffer (not yet needed)';
    const [src, id] = key.split(':');
    const x = src === 'service' ? car.services.find(s => s.id === id) : src === 'bill' ? car.bills.find(b => b.id === id) : car.entries.find(d => d.id === id);
    return x ? (x.item || x.label || 'Item') + (x.deleted ? ' (removed)' : '') : 'Removed item';
  };
  openSheet('Set aside', h('div', {},
    h('p', {}, h('b', {}, money(e.amount)), h('small', {}, ` · ${e.date}${e.by ? ' · ' + e.by : ''}`)),
    h('div', { class: 'list' }, Object.entries(e.alloc || {}).map(([k, v]) => h('div', { class: 'row-line' }, h('span', {}, labelOf(k)), h('span', {}, money(v))))),
    h('div', { class: 'btnrow' }, h('button', { class: 'danger', onclick: () => {
      if (!confirm('Delete this set-aside record? The jars it filled go back down.')) return;
      const next = structuredClone(car); next.entries = remove(next.entries, e.id, ctx.now()); closeSheet(); ctx.commit(next);
    } }, 'Delete'))));
}

export function renderHistory(main, ctx) {
  const car = ctx.state.car;
  const filter = ctx.state.historyFilter || '';
  const sel = h('select', { 'aria-label': 'Filter by type', onchange: e => { ctx.state.historyFilter = e.target.value; ctx.render(); } },
    h('option', { value: '' }, 'All types'), Object.entries(KIND_LABEL).map(([k, l]) => h('option', { value: k, selected: k === filter }, l)));
  const entries = live(car.entries).filter(e => !filter || e.kind === filter)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const total = entries.filter(e => e.kind !== 'deferred' && e.kind !== 'saving').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  main.append(h('section', { class: 'box' }, h('h2', {}, 'History'),
    h('div', { class: 'field' }, sel),
    h('p', { class: 'small' }, `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} · ${money(total)} paid`),
    h('div', { class: 'list' }, entries.length ? entries.map(e => {
      const isOpen = e.kind === 'deferred' && e.status !== 'done';
      const detail = [e.date, e.by, e.odometer ? Number(e.odometer).toLocaleString() + ' mi' : '', e.gallons ? e.gallons + ' gal' : '',
        e.kind === 'deferred' ? (isOpen ? (e.targetDate ? 'by ' + e.targetDate : 'no date') : 'done') : '', e.notes].filter(Boolean).join(' · ');
      const open = () => (e.kind === 'saving' ? showSaving(ctx, e) : ctx.openEntryForm(e.kind, { entry: e }));
      return h('div', { class: 'entry', role: 'button', tabindex: '0', onclick: open, onkeydown: ev => { if (ev.key === 'Enter') open(); } },
        h('span', {}, `${KIND_LABEL[e.kind]}${e.item ? ': ' + e.item : ''}`, h('small', {}, detail)),
        h('span', { class: 'amt' }, e.kind === 'deferred' ? money(e.estimate) + ' est.' : money(e.amount),
          isOpen ? h('button', { class: 'ghost mini', onclick: ev => { ev.stopPropagation(); markDone(ctx, e); } }, 'Mark done') : null));
    }) : h('p', { class: 'small' }, 'No entries yet. Use Log or Quick Fuel.'))));
}
