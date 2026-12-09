// Home: alert bar, Quick Fuel, actual vs suggested weekly, set-aside breakdown, due this week, projections.
import { summary, alerts, fuelStats, budgetOf, paycheckWeeks, nextPayday, jarPlan, allocate, paydayWarnings } from './calc.js';
import { tipBeforePayday } from './tips.js';
import { openBudgetSettings } from './budget.js';
import { PRIORITIES, newEntry } from './model.js';
import { h, money, field, openSheet, closeSheet, toast } from './ui.js';
import { minusButton, openAddItem } from './services.js';
import { openCostSheet } from './costscreen.js';

// Schedule items and bills can be taken off the car right from Home.
function removable(ctx, car, i) {
  const x = i.source === 'service' ? car.services.find(s => s.id === i.ref) : i.source === 'bill' ? car.bills.find(b => b.id === i.ref) : null;
  return x ? minusButton(ctx, i.source, x) : null;
}

const nextPayText = (pay, today) => (pay.paydaySet ? 'next payday ' + payDay(nextPayday(pay, today)) : 'tap ⚙ to set your payday');
const payDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// The car's cost per paycheck: weekly suggestion × 1 or 2, split into fuel and set-aside.
function paycheckRow(ctx, s, today, plan) {
  const pay = budgetOf(ctx.state.device, today), n = paycheckWeeks(pay);
  const settings = h('button', { class: 'ghost mini', onclick: () => openBudgetSettings(ctx) }, '⚙ Pay & saving');
  if (plan) return h('div', { class: 'paycheck' },
    h('div', { class: 'row-line' }, h('span', {}, h('b', {}, 'Suggested this paycheck'), h('small', {}, ' · savings jars')), h('span', {}, h('b', {}, money(plan.suggested)))),
    h('div', { class: 'row-line small' }, h('span', {}, `plus fuel ~${money(s.fuelAvg * n)} as you go · ${nextPayText(pay, today)}`), settings),
    h('div', { class: 'btnrow' }, h('button', { onclick: () => openSetAside(ctx, plan) }, 'Set aside…')));
  return h('div', { class: 'paycheck' },
    h('div', { class: 'row-line' }, h('span', {}, h('b', {}, 'Per paycheck'), h('small', {}, n === 2 ? ' · every 2 weeks' : ' · weekly')), h('span', {}, h('b', {}, money(s.suggested * n)))),
    h('div', { class: 'row-line small' }, h('span', {}, `fuel ${money(s.fuelAvg * n)} + set aside ${money(s.saveForUpcoming * n)} · ${nextPayText(pay, today)}`), settings));
}

// Payday in jar mode: record whatever was put aside; the app splits it across jars.
function openSetAside(ctx, plan) {
  const amt = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: '0.01', value: plan.suggested.toFixed(2) });
  const date = h('input', { type: 'date', value: ctx.today(), max: ctx.today() });
  const err = h('p', { class: 'err', role: 'alert' });
  openSheet('Set aside', h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    const amount = Number(amt.value);
    if (!(amount > 0)) { err.textContent = 'Enter how much you put aside (more than $0).'; return; }
    if (!date.value || date.value > ctx.today()) { err.textContent = 'Pick today or an earlier date.'; return; }
    const alloc = allocate(amount, plan);
    const car = structuredClone(ctx.state.car);
    car.entries.push(newEntry('saving', { date: date.value, amount: Math.round(amount * 100) / 100, alloc }, ctx.state.device.nickname || 'Me', ctx.now()));
    closeSheet();
    if (!ctx.commit(car)) return;
    const n = Object.keys(alloc).filter(k => k !== 'buffer').length;
    toast(`Set aside ${money(amount)}: split across ${n} item${n === 1 ? '' : 's'}${alloc.buffer ? `, ${money(alloc.buffer)} to buffer` : ''}.`);
  } }, h('p', { class: 'small' }, `Suggested ${money(plan.suggested)}. Any amount is fine, more or less: it fills the most important jars first.`),
    h('div', { class: 'grid2' }, field('How much did you put aside? ($)', amt), field('Date', date)), err, h('button', { type: 'submit' }, 'Confirm')));
}

export const PRIORITY_LABEL = { mandatory: 'Mandatory', safety: 'Safety', needed: 'Needed', comfort: 'Comfort' };
const PRIORITY_HINT = { mandatory: 'required to drive', safety: 'unsafe to skip', needed: 'keeps the car alive', comfort: 'nice to have' };

export function renderHome(main, ctx) {
  const { state } = ctx, car = state.car, today = ctx.today();
  const s = summary(car, today);
  const budget = budgetOf(state.device, today), dismissed = state.device.dismissed || {};
  const allWarns = paydayWarnings(car, today, budget, budget.method === 'jars' ? jarPlan(car, today, budget) : null);
  const warns = allWarns.filter(w => dismissed[w.key] === undefined);
  // A bill with a before-payday warning (shown or dismissed) doesn't also get the plain "due" alert.
  const al = alerts(car, today, dismissed).filter(a => !allWarns.some(w => a.key === 'bill:' + w.billId));

  if (warns.length) main.append(h('div', { class: 'alerts', role: 'status' }, warns.map(w =>
    h('div', { class: 'alert p-mandatory' }, h('span', { class: 'bang', 'aria-hidden': 'true' }, '!'),
      h('span', {}, w.text, state.device.tips === false ? null : h('small', {}, ' ' + tipBeforePayday(w))),
      h('button', { class: 'icon', 'aria-label': 'Dismiss: ' + w.text, onclick: () => {
        ctx.setDevice({ dismissed: { ...dismissed, [w.key]: w.dueDate } }); ctx.render();
      } }, '×')))));

  if (al.length) main.append(h('div', { class: 'alerts', role: 'status' }, al.map(a =>
    h('div', { class: 'alert p-' + a.priority }, h('span', { class: 'bang', 'aria-hidden': 'true' }, '!'), h('span', {}, a.text),
      h('button', { class: 'icon', 'aria-label': 'Dismiss: ' + a.text, onclick: () => {
        ctx.setDevice({ dismissed: { ...(state.device.dismissed || {}), [a.key]: a.anchor } }); ctx.render();
      } }, '×')))));

  main.append(h('button', { class: 'quick', onclick: () => ctx.openEntryForm('fuel') }, '+ QUICK FUEL'));

  const groups = PRIORITIES.map(p => [p, s.items.filter(i => i.priority === p)]).filter(([, l]) => l.length);
  const jars = budgetOf(state.device, today).method === 'jars' ? jarPlan(car, today, budgetOf(state.device, today)) : null;
  const jarOf = i => jars?.items.find(j => j.key === i.key);
  // Steady mode shows $/wk; jar mode shows what each jar holds (the catch-up note is steady-only).
  const amountCell = i => {
    if (!jars) return i.perWeek ? money(i.perWeek) + '/wk' : '—';
    const j = jarOf(i);
    return !j ? '—' : j.covered ? 'covered' : `jar ${money(j.balance)} of ${money(j.amount)}`;
  };
  const noteOf = i => (jars && i.catchUp ? '' : i.note);
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Weekly'),
    h('div', { class: 'big2' },
      h('div', {}, h('small', {}, 'Avg actual weekly'), h('strong', {}, s.enoughData || s.avgActual ? money(s.avgActual) : '—')),
      h('div', { class: 'hl' }, h('small', {}, 'Suggested weekly'), h('strong', {}, money(s.suggested)))),
    h('div', { class: 'row-line' }, h('span', {}, 'Fuel (avg)'), h('span', {}, money(s.fuelAvg))),
    paycheckRow(ctx, s, today, jars),
    h('details', { class: 'setaside', open: state.openSetAside ?? true, ontoggle: e => { state.openSetAside = e.target.open; } },
      h('summary', { class: 'row-line' }, h('span', {}, 'Save for upcoming'), h('span', {}, money(s.saveForUpcoming))),
      groups.length ? groups.map(([p, items]) => h('div', { class: 'grp' },
        h('div', { class: 'grp-h p-' + p }, PRIORITY_LABEL[p], h('small', {}, ' · ' + PRIORITY_HINT[p])),
        items.map(i => h('label', { class: 'item' + (i.include ? '' : ' off') },
          h('input', { type: 'checkbox', checked: i.include, disabled: i.locked, onchange: e => ctx.setInclude(i, e.target.checked) }),
          h('span', { class: 'what' }, i.label, h('small', {}, [i.amount ? money(i.amount) : '', i.dueDate ? 'by ' + i.dueDate : '', noteOf(i)].filter(Boolean).join(' · '))),
          h('span', { class: 'amt' + (jarOf(i)?.covered ? ' ok' : '') }, amountCell(i), removable(ctx, car, i)))))) : h('p', { class: 'small' }, 'Nothing coming up yet. Add bills, services or deferred repairs.'),
      h('div', { class: 'btnrow' }, h('button', { class: 'ghost mini', onclick: () => openAddItem(ctx) }, '+ Add item')))));

  main.append(h('section', { class: 'box' }, h('h2', {}, 'Due this week'),
    s.dueThisWeek.length ? s.dueThisWeek.map(i => h('label', { class: 'item' },
      h('input', { type: 'checkbox', onchange: e => { e.target.checked = false; ctx.payItem ? ctx.payItem(i) : ctx.openEntryForm(i.kind); } }),
      h('span', { class: 'what' }, i.label, h('small', {}, (i.note === 'overdue' ? 'overdue · ' : 'due ') + (i.dueDate || '') + (i.stillDue ? ` · ${money(i.stillDue)} still due` : ''))),
      h('span', { class: 'amt' }, money(i.stillDue ?? i.amount)))) : h('p', { class: 'small' }, 'Nothing due in the next 7 days.')));

  const f = fuelStats(car);
  const proj = (label, sug, act) => h('tr', {}, h('th', {}, label), h('td', {}, money(sug)), h('td', {}, s.enoughData ? money(act) : 'need more data'));
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Projections'),
    h('table', { class: 'proj' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Suggested'), h('th', {}, 'Actual'))),
      h('tbody', {}, proj('Daily', s.daily, s.actualDaily), proj('Monthly', s.monthly, s.actualMonthly), proj('Yearly', s.yearly, s.actualYearly))),
    h('div', { class: 'row-line' }, h('span', {}, 'Fuel economy'), h('span', {}, f.mpg ? f.mpg.toFixed(1) + ' MPG' : '—')),
    h('div', { class: 'row-line' }, h('span', {}, 'Last price'), h('span', {}, f.pricePerGal ? money(f.pricePerGal) + '/gal' : '—')),
    h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'ghost', onclick: () => openCostSheet(ctx) }, 'What this car costs →'))));

  const max = Math.max(1, ...s.bars.map(b => b.amount));
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Last 8 weeks'),
    h('div', { class: 'bars' }, s.bars.map(b => h('div', { class: 'barrow' },
      h('span', { class: 'wk' }, b.week.slice(5)),
      h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(b.amount / max * 100).toFixed(1)}%` })),
      h('span', { class: 'amt' }, money(b.amount)))))));
}
