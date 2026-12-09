// Service screen: the service schedule, recurring bills, and car settings (rename / delete).
import { live, upsert, remove, uid, PRIORITIES, POWERTRAINS, POWERTRAIN_LABEL, powertrainOf } from './model.js';
import { serviceStatus, MANDATORY_KINDS } from './calc.js';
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

function editBill(ctx, b = null) {
  const kinds = ['insurance', 'registration', 'tags', 'inspection', 'emissions', 'other'];
  const kind = h('select', { disabled: !!b }, kinds.map(k => h('option', { value: k, selected: k === (b?.kind || 'registration') }, KIND_LABEL[k])));
  const label = h('input', { value: b?.label || '', maxLength: 40, placeholder: 'Optional label' });
  const amt = num(b?.amount, { step: '0.01' });
  const repeat = h('select', {}, [['monthly', 'Monthly'], ['yearly', 'Yearly'], ['none', 'One time']].map(([v, l]) => h('option', { value: v, selected: v === (b?.repeat || 'yearly') }, l)));
  const next = h('input', { type: 'date', value: b?.nextDue || '' });
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!next.value) { err.textContent = 'Set the next due date.'; return; }
    if (amt.value === '' || Number(amt.value) < 0) { err.textContent = 'Enter an amount of 0 or more.'; return; }
    const car = structuredClone(ctx.state.car);
    car.bills = upsert(car.bills, { id: b?.id || uid(), include: true, ...b, kind: kind.value, label: label.value.trim() || KIND_LABEL[kind.value],
      amount: Number(amt.value), repeat: repeat.value, nextDue: next.value }, ctx.now());
    closeSheet(); ctx.commit(car);
  } }, field('Type', kind), field('Label', label), h('div', { class: 'grid2' }, field('Amount ($)', amt), field('Repeats', repeat)), field('Next due', next), err,
    h('div', { class: 'btnrow' }, h('button', { type: 'submit' }, 'Save'),
      b ? h('button', { type: 'button', class: 'danger', onclick: () => {
        if (!confirm(`Remove the ${b.label} bill? Past payments stay in history.`)) return;
        const car = structuredClone(ctx.state.car); car.bills = remove(car.bills, b.id, ctx.now()); closeSheet(); ctx.commit(car);
      } }, 'Remove') : null));
  openSheet(b ? 'Edit bill' : 'Add bill', form);
}

function editCar(ctx) {
  const car0 = ctx.state.car;
  const name = h('input', { value: car0.name, maxLength: 60 }), model = h('input', { value: car0.model || '', maxLength: 60 });
  const engine = engineSelect(powertrainOf(car0));
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!name.value.trim()) return;
    const car = { ...structuredClone(car0), name: name.value.trim(), model: model.value.trim(), powertrain: engine.value, nameUpdatedAt: ctx.now() };
    closeSheet(); ctx.commit(car); toast('Car updated. Its files were renamed to match.');
  } }, field('Car name', name), field('Make / model', model), field('Engine', engine, 'Changing it never removes items already on the schedule.'),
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
      const status = !st ? 'when was this last done?' : [st.overdue ? 'OVERDUE' : '', st.dueDate ? 'due ~' + st.dueDate : '',
        st.milesLeft != null ? Math.round(st.milesLeft).toLocaleString() + ' mi left' : ''].filter(Boolean).join(' · ');
      return h('div', { class: 'entry', role: 'button', tabindex: '0', onclick: () => editService(ctx, s), onkeydown: e => { if (e.key === 'Enter') editService(ctx, s); } },
        h('span', {}, s.item, h('small', {}, `${PRIORITY_LABEL[s.priority] || ''} · every ${every}`), h('small', { class: st?.overdue ? 'warn' : '' }, status)),
        h('span', { class: 'amt' }, s.estimate ? money(s.estimate) : st?.lastCost ? money(st.lastCost) : '—',
          !st ? h('button', { class: 'ghost mini', onclick: e => { e.stopPropagation(); ctx.openEntryForm('maintenance', { pastService: true, prefill: { serviceId: s.id } }); } }, 'Log last') : null,
          minusButton(ctx, 'service', s)));
    })),
    live(car.services).length ? null : h('p', { class: 'small' }, 'Nothing on the schedule. Add from the recommended list below, or add your own.'),
    h('div', { class: 'btnrow' }, h('button', { class: 'ghost', onclick: () => editService(ctx) }, '+ Add your own'),
      h('button', { class: 'ghost', onclick: () => ctx.openEntryForm('maintenance', { pastService: true }) }, '+ Add past service'))));

  const recs = notOnSchedule(car);
  main.append(h('section', { class: 'box', id: 'recommended' }, h('h2', {}, 'Recommended schedules'),
    h('p', { class: 'small' }, 'Typical intervals for most cars. Tap + to add one to this car’s schedule, then tap it to adjust. Your owner’s manual is the final word.'),
    recs.length ? PRIORITIES.filter(p => recs.some(r => r.priority === p)).map(p => h('div', { class: 'grp' },
      h('div', { class: 'grp-h p-' + p }, PRIORITY_LABEL[p]),
      h('div', { class: 'list' }, recs.filter(r => r.priority === p).map(r => h('div', { class: 'entry' },
        h('span', {}, r.item, h('small', {}, `every ${[r.everyMiles ? r.everyMiles.toLocaleString() + ' mi' : '', r.everyMonths ? r.everyMonths + ' mo' : ''].filter(Boolean).join(' / ')}`), h('small', {}, r.why)),
        h('span', { class: 'amt' }, h('button', { class: 'ghost mini pm', 'aria-label': `Add ${r.item} to the schedule`, onclick: () => {
          ctx.commit(addItem(structuredClone(car), r, { today: ctx.today(), now: ctx.now(), by: ctx.state.device.nickname || 'Me' })); toast(`${r.item} added. Use “Log last” to say when it was last done.`);
        } }, '+'))))))) : h('p', { class: 'small' }, 'Every recommended item is on this car’s schedule.')));

  main.append(h('section', { class: 'box' }, h('h2', {}, 'Bills'),
    h('p', { class: 'small' }, 'Insurance, registration, tags, inspection and emissions. Mandatory bills always count toward set-aside.'),
    h('div', { class: 'list' }, live(car.bills).length ? live(car.bills).map(b => h('div', { class: 'entry', role: 'button', tabindex: '0', onclick: () => editBill(ctx, b), onkeydown: e => { if (e.key === 'Enter') editBill(ctx, b); } },
      h('span', {}, b.label, h('small', {}, `${b.repeat} · next due ${b.nextDue || '—'}${MANDATORY_KINDS.includes(b.kind) ? ' · mandatory' : ''}`)),
      h('span', { class: 'amt' }, money(b.amount), minusButton(ctx, 'bill', b)))) : h('p', { class: 'small' }, 'No bills yet.')),
    h('div', { class: 'btnrow' }, h('button', { class: 'ghost', onclick: () => editBill(ctx) }, '+ Add bill'))));

  main.append(h('section', { class: 'box' }, h('h2', {}, 'This car'),
    h('div', { class: 'row-line' }, h('span', {}, car.name), h('span', { class: 'small' }, car.model || '')),
    h('div', { class: 'row-line' }, h('span', {}, 'Drivers'), h('span', { class: 'small' }, (car.drivers || []).join(', ') || '—')),
    h('div', { class: 'btnrow' }, h('button', { class: 'ghost', onclick: () => editCar(ctx) }, 'Rename / delete car'))));
}

// Engine type picker for Add car and Car settings.
export const engineSelect = value => h('select', {}, POWERTRAINS.map(p => h('option', { value: p, selected: p === value }, POWERTRAIN_LABEL[p])));
