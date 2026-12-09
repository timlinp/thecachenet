// Service screen: the service schedule, recurring bills, and car settings (rename / delete).
import { live, upsert, remove, uid, PRIORITIES, POWERTRAINS, POWERTRAIN_LABEL, powertrainOf, lifeOf } from './model.js';
import { serviceStatus, setAside, MANDATORY_KINDS, everyOf, repeatLabel, paymentFor } from './calc.js';
import { h, field, money, openSheet, closeSheet, toast } from './ui.js';
import { PRIORITY_LABEL } from './home.js';
import { KIND_LABEL } from './forms.js';
import { notOnSchedule, addItem } from './schedules.js';

// Remove a service or bill from the car (past entries stay in history). Used here and on Home.
export function removeItem(ctx, source, x) {
  const name = source === 'service' ? x.item : x.label;
  if (!confirm(`Remove ${name} from this car’s ${source === 'service' ? 'schedule' : 'bills'}? Past entries stay in history.`)) return;
  const car = structuredClone(ctx.state.car);
  if (source === 'service') car.services = remove(car.services, x.id, ctx.now()); else car.bills = remove(car.bills, x.id, ctx.now());
  ctx.commit(car); toast(`${name} removed.`);
}
export const minusButton = (ctx, source, x) => h('button', { class: 'ghost mini pm', 'aria-label': `Remove ${source === 'service' ? x.item : x.label}`,
  onclick: e => { e.preventDefault(); e.stopPropagation(); removeItem(ctx, source, x); } }, '−');

const everyText = r => [r.everyMiles ? Number(r.everyMiles).toLocaleString() + ' mi' : '', r.everyMonths ? r.everyMonths + ' mo' : ''].filter(Boolean).join(' / ');

// "+ Add item": pick a recommendation for this car's engine type, optionally say when it was last
// done, Confirm. Every field can stay blank; the item then saves from today at its steady rate.
export function openAddItem(ctx) {
  const car = ctx.state.car, recs = notOnSchedule(car);
  const body = h('div', { class: 'additem' });
  const list = () => {
    body.replaceChildren(h('p', { class: 'small' }, `Typical intervals and costs for a ${POWERTRAIN_LABEL[powertrainOf(car)].toLowerCase()} car. Your owner’s manual is the final word.`),
      recs.length ? h('div', {}, PRIORITIES.filter(p => recs.some(r => r.priority === p)).map(p => h('div', { class: 'grp' },
        h('div', { class: 'grp-h p-' + p }, PRIORITY_LABEL[p]),
        h('div', { class: 'list' }, recs.filter(r => r.priority === p).map(r => h('div', { class: 'entry', role: 'button', tabindex: '0',
          onclick: () => details(r), onkeydown: e => { if (e.key === 'Enter') details(r); } },
          h('span', {}, r.item, h('small', {}, `every ${everyText(r)} · typical ${money(r.cost)}`), h('small', {}, r.why)),
          h('span', { class: 'amt' }, h('span', { class: 'pm-add', 'aria-hidden': 'true' }, '+')))))))) : h('p', {}, `Every recommended item for a ${POWERTRAIN_LABEL[powertrainOf(car)].toLowerCase()} car is on the schedule.`));
  };
  const details = r => {
    const date = h('input', { type: 'date', max: ctx.today() });
    const odo = num('', { step: '1', placeholder: 'from the dash' });
    const est = num(r.cost, { step: '0.01' });
    const err = h('p', { class: 'err', role: 'alert' });
    body.replaceChildren(h('form', { class: 'form', onsubmit: e => {
      e.preventDefault();
      if (date.value && date.value > ctx.today()) { err.textContent = 'Last done can’t be in the future.'; return; }
      const next = addItem(structuredClone(car), r, { lastDate: date.value, lastOdo: nOrNull(odo), estimate: est.value === '' ? r.cost : Number(est.value),
        today: ctx.today(), now: ctx.now(), by: ctx.state.device.nickname || 'Me' });
      closeSheet();
      if (!ctx.commit(next)) return;
      const added = next.services.find(s => s.item === r.item && !s.deleted);
      const it = setAside(next, ctx.today()).find(i => i.ref === added?.id);
      toast(`${r.item} added: saving ${money(it?.perWeek || 0)}/wk to start.`);
    } }, h('p', {}, h('b', {}, r.item), h('small', {}, ` · every ${everyText(r)}`)),
      h('p', { class: 'small' }, 'When was it last done? Skip it if you don’t know: the app starts saving today and works out a due date as you log fuel and mileage.'),
      h('div', { class: 'grid2' }, field('Last done (date)', date), field('Odometer then', odo)),
      field('Cost estimate ($)', est, 'Typical cost; change it to your quote.'), err,
      h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, 'Confirm'), h('button', { type: 'button', class: 'ghost', onclick: list }, 'Back'))));
    date.focus();
  };
  list();
  openSheet('Add item', body);
}

const num = (value, attrs = {}) => h('input', { type: 'number', inputmode: 'decimal', min: '0', value: value ?? '', ...attrs });
const nOrNull = el => (el.value === '' ? null : Number(el.value));

function editService(ctx, s = null) {
  const item = h('input', { value: s?.item || '', maxLength: 60, placeholder: 'e.g. Tires, Coolant flush' });
  const miles = num(s?.everyMiles, { step: '500' }), months = num(s?.everyMonths, { step: '1' });
  const est = num(s?.estimate, { step: '0.01' });
  const pri = h('select', {}, PRIORITIES.filter(p => p !== 'mandatory').map(p => h('option', { value: p, selected: p === (s?.priority || 'needed') }, PRIORITY_LABEL[p])));
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!item.value.trim()) { err.textContent = 'Name the service.'; return; }
    if (!miles.value && !months.value) { err.textContent = 'Set miles, months, or both.'; return; }
    const car = structuredClone(ctx.state.car);
    car.services = upsert(car.services, { id: s?.id || uid(), include: s?.include ?? true, ...s, item: item.value.trim(), everyMiles: nOrNull(miles),
      everyMonths: nOrNull(months), estimate: nOrNull(est), priority: pri.value }, ctx.now());
    closeSheet(); ctx.commit(car);
  } }, field('Service', item), h('div', { class: 'grid2' }, field('Every (miles)', miles), field('Every (months)', months)),
    field('Priority', pri), field('Cost estimate ($)', est, 'Blank = use what it cost last time.'), err,
    h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, 'Save'),
      s ? h('button', { type: 'button', class: 'danger', onclick: () => {
        if (!confirm(`Remove ${s.item} from the schedule? Past entries stay in history.`)) return;
        const car = structuredClone(ctx.state.car); car.services = remove(car.services, s.id, ctx.now()); closeSheet(); ctx.commit(car);
      } }, 'Remove') : null));
  openSheet(s ? 'Edit service' : 'Add service', form);
}

const REPEAT_OPTIONS = [['weekly', 'Weekly'], ['2weeks', 'Every 2 weeks'], ['monthly', 'Monthly'], ['yearly', 'Yearly'], ['none', 'One time'], ['custom', 'Custom…']];
// "Repeats" picker shared by bills and car payments. Custom reveals "Every [n] [weeks|months]".
export function scheduleFields(b, fallback, label = 'Repeats') {
  const repeat = h('select', {}, REPEAT_OPTIONS.map(([v, l]) => h('option', { value: v, selected: v === (b?.repeat || fallback) }, l)));
  const ev = everyOf(b || {});
  const n = num(b?.repeat === 'custom' ? ev.n : 1, { step: '1', min: '1', max: '52' });
  const unit = h('select', {}, [['weeks', 'weeks'], ['months', 'months']].map(([v, l]) => h('option', { value: v, selected: v === ev.unit }, l)));
  const custom = h('div', { class: 'grid2' }, field('Every', n), field('Unit', unit));
  const sync = () => { custom.hidden = repeat.value !== 'custom'; };
  repeat.onchange = sync; sync();
  return {
    repeatField: field(label, repeat), custom,
    read: () => (repeat.value === 'custom' ? { repeat: 'custom', every: everyOf({ every: { n: Number(n.value), unit: unit.value } }) } : { repeat: repeat.value, every: undefined }),
  };
}

function editBill(ctx, b = null) {
  const kinds = ['insurance', 'registration', 'tags', 'inspection', 'emissions', 'other'];
  const kind = h('select', { disabled: !!b }, kinds.map(k => h('option', { value: k, selected: k === (b?.kind || 'registration') }, KIND_LABEL[k])));
  const label = h('input', { value: b?.label || '', maxLength: 40, placeholder: 'Optional label' });
  const amt = num(b?.amount, { step: '0.01' });
  const sched = scheduleFields(b, 'yearly');
  const next = h('input', { type: 'date', value: b?.nextDue || '' });
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!next.value) { err.textContent = 'Set the next due date.'; return; }
    if (amt.value === '' || Number(amt.value) < 0) { err.textContent = 'Enter an amount of 0 or more.'; return; }
    const car = structuredClone(ctx.state.car);
    const bill = { id: b?.id || uid(), include: true, ...b, kind: kind.value, label: label.value.trim() || KIND_LABEL[kind.value],
      amount: Number(amt.value), ...sched.read(), nextDue: next.value };
    if (!bill.every) delete bill.every;
    car.bills = upsert(car.bills, bill, ctx.now());
    closeSheet(); ctx.commit(car);
  } }, field('Type', kind), field('Label', label), h('div', { class: 'grid2' }, field('Amount ($)', amt), sched.repeatField), sched.custom, field('Next due', next), err,
    h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, 'Save'),
      b ? h('button', { type: 'button', class: 'danger', onclick: () => {
        if (!confirm(`Remove the ${b.label} bill? Past payments stay in history.`)) return;
        const car = structuredClone(ctx.state.car); car.bills = remove(car.bills, b.id, ctx.now()); closeSheet(); ctx.commit(car);
      } }, 'Remove') : null));
  openSheet(b ? 'Edit bill' : 'Add bill', form);
}

// Car payment: only the payment, how often and the next due date are needed. The loan details are
// optional and only used to work out a payment someone doesn't know.
function editCarPayment(ctx, b = null) {
  const amt = num(b?.amount, { step: '0.01' });
  const sched = scheduleFields(b, 'monthly', 'How often');
  const next = h('input', { type: 'date', value: b?.nextDue || '' });
  const lender = h('input', { value: b?.lender || '', maxLength: 60, placeholder: 'Optional, e.g. the finance company' });
  const loan = b?.loan || {};
  const price = num(loan.price, { step: '0.01' }), down = num(loan.down, { step: '0.01' });
  const apr = num(loan.apr, { step: '0.01' }), term = num(loan.termMonths, { step: '1' });
  const workErr = h('p', { class: 'small' });
  const readLoan = () => {
    const l = { price: nOrNull(price), down: nOrNull(down), apr: nOrNull(apr), termMonths: nOrNull(term) };
    for (const k of Object.keys(l)) if (l[k] == null) delete l[k];
    return Object.keys(l).length ? l : undefined;
  };
  const workOut = () => {
    const s = sched.read();
    const p = paymentFor(readLoan() || {}, s.repeat, s.every);
    if (p == null) { workErr.textContent = s.repeat === 'none' ? 'Pick how often you pay to work it out.' : 'Need price and length to work it out.'; return; }
    amt.value = p.toFixed(2);
    workErr.textContent = `About ${money(p)} each payment. Estimate: your contract has the real number.`;
  };
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (amt.value === '' || !(Number(amt.value) > 0)) { err.textContent = 'Enter the payment, or price, APR and length so we can work it out.'; return; }
    if (!next.value) { err.textContent = 'Set the next due date.'; return; }
    const car = structuredClone(ctx.state.car);
    const bill = { id: b?.id || uid(), ...b, include: true, kind: 'carpayment', label: b?.label || 'Car payment', amount: Number(amt.value),
      ...sched.read(), nextDue: next.value, lender: lender.value.trim() || undefined, loan: readLoan() };
    for (const k of ['every', 'lender', 'loan']) if (bill[k] === undefined) delete bill[k];
    car.bills = upsert(car.bills, bill, ctx.now());
    closeSheet(); ctx.commit(car); toast('Car payment saved.');
  } }, h('div', { class: 'grid2' }, field('Payment ($)', amt), sched.repeatField), sched.custom, field('Next due', next), field('Lender', lender),
    h('details', { class: 'workout', open: false },
      h('summary', {}, 'Don’t know the payment? Work it out'),
      h('div', { class: 'grid2' }, field('Price ($)', price), field('Down payment ($)', down)),
      h('div', { class: 'grid2' }, field('APR %', apr), field('Length (months)', term)),
      h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'ghost', onclick: workOut }, 'Work it out')), workErr),
    err,
    h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, 'Save'),
      b ? h('button', { type: 'button', class: 'danger', onclick: () => {
        if (!confirm('Remove the car payment? Past payments stay in history.')) return;
        const car = structuredClone(ctx.state.car); car.bills = remove(car.bills, b.id, ctx.now()); closeSheet(); ctx.commit(car);
      } }, 'Remove') : null));
  openSheet(b ? 'Edit car payment' : 'Add car payment', form);
}

const openBill = (ctx, b) => (b.kind === 'carpayment' ? editCarPayment(ctx, b) : editBill(ctx, b));

function editCar(ctx) {
  const car0 = ctx.state.car;
  const name = h('input', { value: car0.name, maxLength: 60 }), model = h('input', { value: car0.model || '', maxLength: 60 });
  const engine = engineSelect(powertrainOf(car0));
  const life = lifeOf(car0);
  const lifeLo = num(life.low, { step: '1000' }), lifeHi = num(life.high, { step: '1000' });
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!name.value.trim()) return;
    const lo = Number(lifeLo.value), hi = Number(lifeHi.value);
    if (!(lo > 0) || !(hi >= lo)) { err.textContent = 'Enter two mileages, the first no bigger than the second.'; return; }
    const car = { ...structuredClone(car0), name: name.value.trim(), model: model.value.trim(), powertrain: engine.value, lifeMiles: { low: lo, high: hi }, nameUpdatedAt: ctx.now() };
    closeSheet(); ctx.commit(car); toast('Car updated. Its files were renamed to match.');
  } }, field('Car name', name), field('Make / model', model), field('Engine', engine, 'Changing it never removes items already on the schedule.'),
    h('div', { class: 'grid2' }, field('Expected life from (mi)', lifeLo), field('to (mi)', lifeHi)),
    h('p', { class: 'small' }, 'Used for the life-of-the-car cost. Most cars last 200,000–250,000 mi with regular care.'), err,
    h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, 'Save'),
      h('button', { type: 'button', class: 'danger', onclick: () => {
        if (!confirm(`Delete ${car0.name} and all its records from this device? Download a backup first if you might want them. This can’t be undone.`)) return;
        ctx.repo.deleteCar(car0.carId);
        ctx.state.cars = ctx.state.cars.filter(c => c.carId !== car0.carId);
        ctx.state.car = ctx.state.cars[0] || null;
        closeSheet(); ctx.render(); toast('Car deleted.');
      } }, 'Delete car')));
  openSheet('Car settings', form);
}

export function renderServices(main, ctx) {
  const car = ctx.state.car, today = ctx.today();
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Service schedule'),
    h('p', { class: 'small' }, 'Maintenance that keeps the car alive, due by miles or months, whichever comes first.'),
    h('div', { class: 'list' }, live(car.services).map(s => {
      const st = serviceStatus(car, s, today);
      const every = [s.everyMiles ? Number(s.everyMiles).toLocaleString() + ' mi' : '', s.everyMonths ? s.everyMonths + ' mo' : ''].filter(Boolean).join(' / ');
      const status = !st ? 'due date unknown · saving from today' : [st.overdue ? 'OVERDUE' : '', st.dueDate ? 'due ~' + st.dueDate : '',
        st.milesLeft != null ? Math.round(st.milesLeft).toLocaleString() + ' mi left' : ''].filter(Boolean).join(' · ');
      return h('div', { class: 'entry', role: 'button', tabindex: '0', onclick: () => editService(ctx, s), onkeydown: e => { if (e.key === 'Enter') editService(ctx, s); } },
        h('span', {}, s.item, h('small', {}, `${PRIORITY_LABEL[s.priority] || ''} · every ${every}`), h('small', { class: st?.overdue ? 'warn' : '' }, status)),
        h('span', { class: 'amt' }, s.estimate ? money(s.estimate) : st?.lastCost ? money(st.lastCost) : '—',
          !st ? h('button', { class: 'ghost mini', onclick: e => { e.stopPropagation(); ctx.openEntryForm('maintenance', { pastService: true, prefill: { serviceId: s.id } }); } }, 'Log last') : null,
          minusButton(ctx, 'service', s)));
    })),
    live(car.services).length ? null : h('p', { class: 'small' }, 'Nothing on the schedule yet. Tap + Add item to pick from recommended maintenance.'),
    h('div', { class: 'btnrow' }, h('button', { onclick: () => openAddItem(ctx) }, '+ Add item'),
      h('button', { class: 'ghost', onclick: () => editService(ctx) }, '+ Add your own'),
      h('button', { class: 'ghost', onclick: () => ctx.openEntryForm('maintenance', { pastService: true }) }, '+ Add past service'))));

  main.append(h('section', { class: 'box' }, h('h2', {}, 'Bills'),
    h('p', { class: 'small' }, 'Car payment, insurance, registration, tags, inspection and emissions. Mandatory bills always count toward set-aside.'),
    h('div', { class: 'list' }, live(car.bills).length ? live(car.bills).map(b => h('div', { class: 'entry', role: 'button', tabindex: '0', onclick: () => openBill(ctx, b), onkeydown: e => { if (e.key === 'Enter') openBill(ctx, b); } },
      h('span', {}, b.label, h('small', {}, `${repeatLabel(b)} · next due ${b.nextDue || '—'}${MANDATORY_KINDS.includes(b.kind) ? ' · mandatory' : ''}`)),
      h('span', { class: 'amt' }, money(b.amount), minusButton(ctx, 'bill', b)))) : h('p', { class: 'small' }, 'No bills yet.')),
    h('div', { class: 'btnrow' }, h('button', { class: 'ghost', onclick: () => editCarPayment(ctx) }, '+ Add car payment'), h('button', { class: 'ghost', onclick: () => editBill(ctx) }, '+ Add bill'))));

  main.append(h('section', { class: 'box' }, h('h2', {}, 'This car'),
    h('div', { class: 'row-line' }, h('span', {}, car.name), h('span', { class: 'small' }, car.model || '')),
    h('div', { class: 'row-line' }, h('span', {}, 'Drivers'), h('span', { class: 'small' }, (car.drivers || []).join(', ') || '—')),
    h('div', { class: 'btnrow' }, h('button', { class: 'ghost', onclick: () => editCar(ctx) }, 'Rename / delete car'))));
}

// Engine type picker for Add car and Car settings.
export const engineSelect = value => h('select', {}, POWERTRAINS.map(p => h('option', { value: p, selected: p === value }, POWERTRAIN_LABEL[p])));
