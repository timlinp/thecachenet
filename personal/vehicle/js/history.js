// History: every entry, newest first, filterable; tap to edit; Mark done for open deferred repairs.
import { live } from './model.js';
import { h, money } from './ui.js';
import { KIND_LABEL, markDone } from './forms.js';

export function renderHistory(main, ctx) {
  const car = ctx.state.car;
  const filter = ctx.state.historyFilter || '';
  const sel = h('select', { 'aria-label': 'Filter by type', onchange: e => { ctx.state.historyFilter = e.target.value; ctx.render(); } },
    h('option', { value: '' }, 'All types'), Object.entries(KIND_LABEL).map(([k, l]) => h('option', { value: k, selected: k === filter }, l)));
  const entries = live(car.entries).filter(e => !filter || e.kind === filter)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const total = entries.filter(e => e.kind !== 'deferred').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  main.append(h('section', { class: 'box' }, h('h2', {}, 'History'),
    h('div', { class: 'field' }, sel),
    h('p', { class: 'small' }, `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} · ${money(total)} paid`),
    h('div', { class: 'list' }, entries.length ? entries.map(e => {
      const isOpen = e.kind === 'deferred' && e.status !== 'done';
      const detail = [e.date, e.by, e.odometer ? Number(e.odometer).toLocaleString() + ' mi' : '', e.gallons ? e.gallons + ' gal' : '',
        e.kind === 'deferred' ? (isOpen ? (e.targetDate ? 'by ' + e.targetDate : 'no date') : 'done') : '', e.notes].filter(Boolean).join(' · ');
      return h('div', { class: 'entry', role: 'button', tabindex: '0', onclick: () => ctx.openEntryForm(e.kind, { entry: e }),
        onkeydown: ev => { if (ev.key === 'Enter') ctx.openEntryForm(e.kind, { entry: e }); } },
        h('span', {}, `${KIND_LABEL[e.kind]}${e.item ? ': ' + e.item : ''}`, h('small', {}, detail)),
        h('span', { class: 'amt' }, e.kind === 'deferred' ? money(e.estimate) + ' est.' : money(e.amount),
          isOpen ? h('button', { class: 'ghost mini', onclick: ev => { ev.stopPropagation(); markDone(ctx, e); } }, 'Mark done') : null));
    }) : h('p', { class: 'small' }, 'No entries yet. Use Log or Quick Fuel.'))));
}
