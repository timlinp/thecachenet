// Home: alert bar, Quick Fuel, actual vs suggested weekly, set-aside breakdown, due this week, projections.
import { summary, alerts, fuelStats, budgetOf, paycheckWeeks, nextPayday } from './calc.js';
import { openBudgetSettings } from './budget.js';
import { PRIORITIES } from './model.js';
import { h, money } from './ui.js';
import { minusButton, openAddItem } from './services.js';

// Schedule items and bills can be taken off the car right from Home.
function removable(ctx, car, i) {
  const x = i.source === 'service' ? car.services.find(s => s.id === i.ref) : i.source === 'bill' ? car.bills.find(b => b.id === i.ref) : null;
  return x ? minusButton(ctx, i.source, x) : null;
}

const payDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// The car's cost per paycheck: weekly suggestion × 1 or 2, split into fuel and set-aside.
function paycheckRow(ctx, s, today) {
  const pay = budgetOf(ctx.state.device, today), n = paycheckWeeks(pay);
  return h('div', { class: 'paycheck' },
    h('div', { class: 'row-line' }, h('span', {}, h('b', {}, 'Per paycheck'), h('small', {}, n === 2 ? ' · every 2 weeks' : ' · weekly')), h('span', {}, h('b', {}, money(s.suggested * n)))),
    h('div', { class: 'row-line small' }, h('span', {}, `fuel ${money(s.fuelAvg * n)} + set aside ${money(s.saveForUpcoming * n)} · next payday ${payDay(nextPayday(pay, today))}`),
      h('button', { class: 'ghost mini', onclick: () => openBudgetSettings(ctx) }, '⚙ Pay & saving')));
}

export const PRIORITY_LABEL = { mandatory: 'Mandatory', safety: 'Safety', needed: 'Needed', comfort: 'Comfort' };
const PRIORITY_HINT = { mandatory: 'required to drive', safety: 'unsafe to skip', needed: 'keeps the car alive', comfort: 'nice to have' };

export function renderHome(main, ctx) {
  const { state } = ctx, car = state.car, today = ctx.today();
  const s = summary(car, today);
  const al = alerts(car, today, state.device.dismissed || {});

  if (al.length) main.append(h('div', { class: 'alerts', role: 'status' }, al.map(a =>
    h('div', { class: 'alert p-' + a.priority }, h('span', { class: 'bang', 'aria-hidden': 'true' }, '!'), h('span', {}, a.text),
      h('button', { class: 'icon', 'aria-label': 'Dismiss: ' + a.text, onclick: () => {
        ctx.setDevice({ dismissed: { ...(state.device.dismissed || {}), [a.key]: a.anchor } }); ctx.render();
      } }, '×')))));

  main.append(h('button', { class: 'quick', onclick: () => ctx.openEntryForm('fuel') }, '+ QUICK FUEL'));

  const groups = PRIORITIES.map(p => [p, s.items.filter(i => i.priority === p)]).filter(([, l]) => l.length);
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Weekly'),
    h('div', { class: 'big2' },
      h('div', {}, h('small', {}, 'Avg actual weekly'), h('strong', {}, s.enoughData || s.avgActual ? money(s.avgActual) : '—')),
      h('div', { class: 'hl' }, h('small', {}, 'Suggested weekly'), h('strong', {}, money(s.suggested)))),
    h('div', { class: 'row-line' }, h('span', {}, 'Fuel (avg)'), h('span', {}, money(s.fuelAvg))),
    paycheckRow(ctx, s, today),
    h('details', { class: 'setaside', open: state.openSetAside ?? true, ontoggle: e => { state.openSetAside = e.target.open; } },
      h('summary', { class: 'row-line' }, h('span', {}, 'Save for upcoming'), h('span', {}, money(s.saveForUpcoming))),
      groups.length ? groups.map(([p, items]) => h('div', { class: 'grp' },
        h('div', { class: 'grp-h p-' + p }, PRIORITY_LABEL[p], h('small', {}, ' · ' + PRIORITY_HINT[p])),
        items.map(i => h('label', { class: 'item' + (i.include ? '' : ' off') },
          h('input', { type: 'checkbox', checked: i.include, disabled: i.locked, onchange: e => ctx.setInclude(i, e.target.checked) }),
          h('span', { class: 'what' }, i.label, h('small', {}, [i.amount ? money(i.amount) : '', i.dueDate ? 'by ' + i.dueDate : '', i.note].filter(Boolean).join(' · '))),
          h('span', { class: 'amt' }, i.perWeek ? money(i.perWeek) + '/wk' : '—', removable(ctx, car, i)))))) : h('p', { class: 'small' }, 'Nothing coming up yet. Add bills, services or deferred repairs.'),
      h('div', { class: 'btnrow' }, h('button', { class: 'ghost mini', onclick: () => openAddItem(ctx) }, '+ Add item')))));

  main.append(h('section', { class: 'box' }, h('h2', {}, 'Due this week'),
    s.dueThisWeek.length ? s.dueThisWeek.map(i => h('label', { class: 'item' },
      h('input', { type: 'checkbox', onchange: e => { e.target.checked = false; ctx.payItem ? ctx.payItem(i) : ctx.openEntryForm(i.kind); } }),
      h('span', { class: 'what' }, i.label, h('small', {}, (i.note === 'overdue' ? 'overdue · ' : 'due ') + (i.dueDate || ''))),
      h('span', { class: 'amt' }, money(i.amount)))) : h('p', { class: 'small' }, 'Nothing due in the next 7 days.')));

  const f = fuelStats(car);
  const proj = (label, sug, act) => h('tr', {}, h('th', {}, label), h('td', {}, money(sug)), h('td', {}, s.enoughData ? money(act) : 'need more data'));
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Projections'),
    h('table', { class: 'proj' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Suggested'), h('th', {}, 'Actual'))),
      h('tbody', {}, proj('Daily', s.daily, s.actualDaily), proj('Monthly', s.monthly, s.actualMonthly), proj('Yearly', s.yearly, s.actualYearly))),
    h('div', { class: 'row-line' }, h('span', {}, 'Fuel economy'), h('span', {}, f.mpg ? f.mpg.toFixed(1) + ' MPG' : '—')),
    h('div', { class: 'row-line' }, h('span', {}, 'Last price'), h('span', {}, f.pricePerGal ? money(f.pricePerGal) + '/gal' : '—'))));

  const max = Math.max(1, ...s.bars.map(b => b.amount));
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Last 8 weeks'),
    h('div', { class: 'bars' }, s.bars.map(b => h('div', { class: 'barrow' },
      h('span', { class: 'wk' }, b.week.slice(5)),
      h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(b.amount / max * 100).toFixed(1)}%` })),
      h('span', { class: 'amt' }, money(b.amount)))))));
}
