// Entry forms for every kind, plus paying a due item. Saves through ctx.commit.
import { newEntry, upsert, remove, uid, PRIORITIES } from './model.js';
import { validateEntry, nextDueAfter, addMonths, MANDATORY_KINDS, laterDue, applyBillPayment, billStatus } from './calc.js';
import { h, field, openSheet, closeSheet, toast, money } from './ui.js';
import { PRIORITY_LABEL } from './home.js';
import { showTip, tipOverpaid, tipShort } from './tips.js';

export const KIND_LABEL = { fuel: 'Fuel', insurance: 'Insurance', maintenance: 'Maintenance', registration: 'Registration', tags: 'Tags',
  inspection: 'Inspection', emissions: 'Emissions', deferred: 'Deferred repair', subscription: 'Subscription', other: 'Other', saving: 'Set aside', carpayment: 'Car payment' };
const PAPERWORK = ['registration', 'tags', 'inspection', 'emissions'];
const DEFAULT_PRIORITY = { tires: 'safety', brakes: 'safety', 'oil change': 'needed', 'timing belt': 'needed', battery: 'needed', ac: 'comfort', 'a/c': 'comfort' };
export const guessPriority = item => DEFAULT_PRIORITY[String(item || '').trim().toLowerCase()] || 'needed';

const inp = (attrs = {}) => h('input', { autocomplete: 'off', ...attrs });
const numIn = (value, step = '0.01', attrs = {}) => inp({ type: 'number', inputmode: 'decimal', min: '0', step, value: value ?? '', ...attrs });
const val = el => (el.value === '' ? '' : Number(el.value));
const prioritySelect = value => h('select', {}, PRIORITIES.filter(p => p !== 'mandatory').map(p => h('option', { value: p, selected: p === value }, PRIORITY_LABEL[p])));

function nextDayOfMonth(after, day) {
  const [y, m] = after.split('-').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = addMonths(`${y}-${String(m).padStart(2, '0')}-01`, i);
    const last = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
    const cand = d.slice(0, 8) + String(Math.min(day, last)).padStart(2, '0');
    if (cand > after) return cand;
  }
  return addMonths(after, 1);
}

export function openEntryForm(ctx, kind, opts = {}) {
  const car0 = ctx.state.car, today = ctx.today();
  const e0 = opts.entry || {}, pre = { ...opts.prefill };
  const v = k => e0[k] ?? pre[k];
  const date = inp({ type: 'date', value: v('date') || today, max: kind === 'deferred' ? null : today });
  const notes = inp({ value: v('notes') || '', maxLength: 200, placeholder: 'Optional' });
  const err = h('p', { class: 'err', role: 'alert' });
  const els = [], read = {};
  let extraSave = null;

  if (kind === 'fuel') {
    const odo = numIn(v('odometer'), '1', { placeholder: 'from the dash' });
    const gal = numIn(v('gallons'), '0.001');
    const amt = numIn(v('amount'));
    const full = inp({ type: 'checkbox', checked: v('full') ?? true });
    const live = h('p', { class: 'live' });
    const upd = () => { live.textContent = Number(gal.value) > 0 && Number(amt.value) > 0 ? `→ ${money(amt.value / gal.value)}/gal` : ''; };
    gal.oninput = amt.oninput = upd; upd();
    els.push(field('Date', date), field('Odometer', odo), h('div', { class: 'grid2' }, field('Gallons', gal), field('Paid at pump ($)', amt)),
      h('label', { class: 'field row' }, full, h('span', {}, 'Filled to full (needed for MPG)')), live);
    Object.assign(read, { odometer: () => val(odo), gallons: () => val(gal), amount: () => val(amt), full: () => full.checked });
  } else if (kind === 'insurance') {
    const bill = car0.bills.find(b => !b.deleted && b.kind === 'insurance');
    const pol = numIn(v('policyAmount') ?? bill?.policyAmount ?? bill?.amount);
    const cars = numIn(v('carsOnPolicy') ?? bill?.carsOnPolicy ?? 1, '1', { min: '1' });
    const day = numIn(bill?.nextDue ? Number(bill.nextDue.slice(8)) : Number(today.slice(8)), '1', { min: '1', max: '31' });
    const live = h('p', { class: 'live' });
    const upd = () => { live.textContent = Number(pol.value) > 0 ? `This car’s share: ${money(pol.value / Math.max(1, Number(cars.value) || 1))}/month` : ''; };
    pol.oninput = cars.oninput = upd; upd();
    els.push(field('Date paid', date), field('Monthly payment, whole policy ($)', pol), h('div', { class: 'grid2' }, field('Cars on policy', cars), field('Due day of month', day)), live);
    Object.assign(read, { policyAmount: () => val(pol), carsOnPolicy: () => Math.max(1, Math.round(Number(cars.value) || 1)),
      amount: () => (pol.value === '' ? '' : Number(pol.value) / Math.max(1, Math.round(Number(cars.value) || 1))) });
    extraSave = (car, entry) => {
      const d = Math.min(31, Math.max(1, Math.round(Number(day.value) || 1)));
      const b = car.bills.find(x => !x.deleted && x.kind === 'insurance');
      // Paying from Due this week: settleBill rolls it after save. Editing an old payment: never move the due date.
      const computed = nextDayOfMonth(entry.date, d);
      const nextDue = !b ? computed : (opts.billId || e0.id) ? b.nextDue : laterDue(b, computed);
      const fields = { kind: 'insurance', label: 'Insurance', amount: entry.amount, policyAmount: entry.policyAmount, carsOnPolicy: entry.carsOnPolicy, repeat: 'monthly', nextDue };
      car.bills = upsert(car.bills, b ? { ...b, ...fields } : { id: uid(), include: true, ...fields }, ctx.now());
    };
  } else if (kind === 'maintenance') {
    const services = car0.services.filter(s => !s.deleted);
    const pick = h('select', {}, services.map(s => h('option', { value: s.id, selected: s.id === v('serviceId') }, s.item)),
      h('option', { value: '', selected: !v('serviceId') }, 'Other / repair…'));
    const item = inp({ value: v('serviceId') ? '' : (v('item') || ''), maxLength: 60, placeholder: 'e.g. Tires, Battery, Water pump' });
    const pri = prioritySelect(v('priority') || services.find(s => s.id === v('serviceId'))?.priority || guessPriority(v('item')));
    const odo = numIn(v('odometer'), '1');
    const amt = numIn(v('amount') ?? services.find(s => s.id === v('serviceId'))?.estimate);
    const shop = inp({ value: v('shop') || '', maxLength: 60, placeholder: 'Optional' });
    const itemField = field('What was done', item);
    const sync = () => {
      itemField.hidden = !!pick.value;
      const s = services.find(x => x.id === pick.value);
      if (s) pri.value = s.priority === 'mandatory' ? 'needed' : s.priority;
    };
    pick.onchange = sync; item.onchange = () => { if (!pick.value) pri.value = guessPriority(item.value); };
    sync();
    if (opts.pastService) date.removeAttribute('min');
    els.push(field('Date', date), field('Service', pick), itemField, h('div', { class: 'grid2' }, field('Odometer', odo), field('Cost ($)', amt)),
      field('Priority', pri), field('Shop', shop));
    Object.assign(read, { serviceId: () => pick.value || undefined, item: () => (pick.value ? services.find(s => s.id === pick.value).item : item.value.trim() || 'Repair'),
      priority: () => pri.value, odometer: () => val(odo), amount: () => val(amt), shop: () => shop.value.trim() || undefined });
  } else if (PAPERWORK.includes(kind)) {
    const bill = car0.bills.find(b => !b.deleted && b.kind === kind);
    const amt = numIn(v('amount') ?? bill?.amount);
    const next = inp({ type: 'date', value: v('nextDue') || (opts.forDue && bill ? nextDueAfter(bill, opts.forDue) : bill?.nextDue ? (bill.nextDue > today ? bill.nextDue : addMonths(bill.nextDue, 12)) : addMonths(today, 12)) });
    els.push(field('Date paid', date), field('Cost ($)', amt), field('Next due', next, 'Sets the reminder and the weekly set-aside.'));
    Object.assign(read, { amount: () => val(amt), nextDue: () => next.value || undefined, priority: () => 'mandatory' });
    extraSave = (car, entry) => {
      const b = car.bills.find(x => !x.deleted && x.kind === kind);
      const fields = { kind, label: KIND_LABEL[kind], amount: entry.amount, repeat: 'yearly', nextDue: entry.nextDue };
      if (e0.id) return; // editing an old payment must not move the bill's due date
      if (entry.nextDue) car.bills = upsert(car.bills, b ? { ...b, ...fields } : { id: uid(), include: true, ...fields }, ctx.now());
    };
  } else if (kind === 'deferred') {
    const item = inp({ value: v('item') || '', maxLength: 60, placeholder: 'e.g. AC, Brakes, Tires' });
    const pri = prioritySelect(v('priority') || guessPriority(v('item')));
    item.onchange = () => { if (!e0.id) pri.value = guessPriority(item.value); };
    const est = numIn(v('estimate'));
    const target = inp({ type: 'date', value: v('targetDate') || '', min: today });
    const y = Number(today.slice(0, 4)), jul = `${today.slice(5) < '07-01' ? y : y + 1}-07-01`;
    const chips = [['3 months', addMonths(today, 3)], ['6 months', addMonths(today, 6)], ['Before summer', jul]];
    const chipEls = chips.map(([l, d]) => h('button', { type: 'button', class: 'ghost' + (target.value === d ? ' sel' : ''), onclick: ev => {
      target.value = d; chipEls.forEach(c => c.classList.remove('sel')); ev.target.classList.add('sel');
    } }, l));
    els.push(field('What needs doing', item), field('Priority', pri, 'Safety: unsafe to skip · Needed: keeps the car alive · Comfort: nice to have'),
      field('Estimated cost ($)', est), h('div', { class: 'field' }, h('span', {}, 'When does it need to be done by?'), h('div', { class: 'chips' }, chipEls), target));
    Object.assign(read, { item: () => item.value.trim() || 'Repair', priority: () => pri.value, estimate: () => val(est), targetDate: () => target.value || undefined,
      status: () => e0.status || 'open', date: () => e0.date || today });
  } else {
    const item = inp({ value: v('item') || '', maxLength: 60, placeholder: kind === 'subscription' ? 'e.g. Satellite radio' : 'e.g. Car wash, parking' });
    const amt = numIn(v('amount'));
    els.push(field('Date', date), field('What', item), field('Amount ($)', amt));
    Object.assign(read, { item: () => item.value.trim() || KIND_LABEL[kind], amount: () => val(amt) });
  }
  if (kind !== 'deferred') els.push(field('Notes', notes));

  const save = addAnother => {
    const fields = { date: date.value, notes: notes.value.trim() || undefined };
    for (const [k, fn] of Object.entries(read)) fields[k] = fn();
    if (opts.billId) Object.assign(fields, { billId: opts.billId, forDue: opts.forDue });
    for (const k of Object.keys(fields)) if (fields[k] === undefined || fields[k] === '') if (!['amount', 'estimate'].includes(k)) delete fields[k];
    const problem = validateEntry({ kind, ...fields }, today);
    if (problem) { err.textContent = problem; return; }
    const car = structuredClone(ctx.state.car), now = ctx.now(), by = e0.by || ctx.state.device.nickname || 'Me';
    const entry = e0.id ? { ...e0, ...fields } : newEntry(kind, fields, by, now);
    for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
    car.entries = upsert(car.entries, entry, now);
    if (!car.drivers.includes(by)) car.drivers.push(by);
    if (extraSave) extraSave(car, entry);
    // Paperwork sets its own next due from the form; everything else paid from the list is settled here
    // (monthly/yearly roll forward, never backwards; one-time bills are cleared).
    // A new payment less than what's still due stays partial (the due date doesn't move); editing an old one never moves it.
    let paid = null;
    if (opts.billId && !e0.id && !PAPERWORK.includes(kind)) {
      paid = applyBillPayment(car, opts.billId, opts.forDue, entry, now);
      Object.assign(car, paid.car);
    }
    if (opts.onSave) opts.onSave(car, entry, now);
    if (ctx.commit(car)) toast(paid?.stillDue ? `${KIND_LABEL[kind]} saved: ${money(paid.stillDue)} still due.` : `${KIND_LABEL[kind]} saved.`);
    if (addAnother) openEntryForm(ctx, kind, { ...opts, entry: undefined, prefill: { serviceId: undefined } });
    else closeSheet();
    if (paid && (paid.extra > 0 || paid.stillDue > 0)) {
      const b = ctx.state.car.bills.find(x => x.id === opts.billId) || {};
      if (paid.extra > 0) showTip(ctx, 'You paid extra', tipOverpaid({ kind: b.kind, extra: paid.extra, amount: b.amount, lender: b.lender }));
      else showTip(ctx, 'Still due', tipShort({ kind: b.kind, stillDue: paid.stillDue, dueDate: opts.forDue, lender: b.lender }));
    }
  };

  const buttons = h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, e0.id ? 'Save changes' : 'Save'),
    opts.pastService ? h('button', { type: 'button', class: 'ghost', onclick: () => save(true) }, 'Save & add another') : null,
    e0.id ? h('button', { type: 'button', class: 'danger', onclick: () => {
      if (!confirm('Delete this entry?')) return;
      const car = structuredClone(ctx.state.car);
      car.entries = remove(car.entries, e0.id, ctx.now());
      closeSheet(); if (ctx.commit(car)) toast('Entry deleted.');
    } }, 'Delete') : null);
  const form = h('form', { class: 'form', novalidate: true, onsubmit: ev => { ev.preventDefault(); save(false); } }, els, err, buttons);
  const title = (e0.id ? 'Edit ' : opts.pastService ? 'Past ' : 'Log ') + KIND_LABEL[kind].toLowerCase();
  openSheet(title, form);
}

export function payItem(ctx, item) {
  const car = ctx.state.car;
  if (item.source === 'service') {
    const s = car.services.find(x => x.id === item.ref);
    return openEntryForm(ctx, 'maintenance', { prefill: { serviceId: s.id, item: s.item, priority: s.priority, amount: item.amount || undefined } });
  }
  const b = car.bills.find(x => x.id === item.ref);
  if (!b) return;
  const kind = MANDATORY_KINDS.includes(b.kind) ? b.kind : 'other';
  const { paidSoFar, stillDue } = billStatus(car, b);
  openEntryForm(ctx, kind, { billId: b.id, forDue: b.nextDue, prefill: { amount: paidSoFar > 0 ? stillDue : b.amount, policyAmount: b.policyAmount, carsOnPolicy: b.carsOnPolicy, item: b.label } });
}

export function markDone(ctx, deferredEntry) {
  openEntryForm(ctx, 'maintenance', {
    prefill: { item: deferredEntry.item, priority: deferredEntry.priority, amount: deferredEntry.estimate },
    onSave: (car, entry, now) => { car.entries = upsert(car.entries, { ...deferredEntry, status: 'done', doneEntryId: entry.id }, now); },
  });
}

export function renderLog(main, ctx) {
  const btn = (kind, label = KIND_LABEL[kind], extra) => h('button', { class: kind === 'fuel' ? '' : 'ghost', onclick: () => ctx.openEntryForm(kind, extra) }, label);
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Log an entry'),
    h('div', { class: 'logrid' }, btn('fuel', '+ Fuel'), btn('maintenance'), btn('insurance'), btn('deferred'),
      btn('registration'), btn('tags'), btn('inspection'), btn('emissions'), btn('subscription'), btn('other'))),
  h('section', { class: 'box' }, h('h2', {}, 'Maintenance history'),
    h('p', {}, 'Load the car’s whole service record from day one: any past date and odometer. The newest entry for each service starts its countdown.'),
    btn('maintenance', '+ Add past service', { pastService: true })));
}
