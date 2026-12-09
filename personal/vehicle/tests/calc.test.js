import { test, eq, ok, near } from './harness.js';
import { newCar, newEntry } from '../js/model.js';
import {
  weekStart, weekly, fuelStats, latestOdometer, milesPerDay, serviceStatus,
  nextDueAfter, setAside, summary, alerts, validateEntry, settleBill, laterDue,
} from '../js/calc.js';

const NOW = '2026-12-09T15:00:00.000Z';
const TODAY = '2026-12-09';
// Test car with the oil change every new car gets, plus two services added by hand.
const mk = () => {
  const c = newCar({ name: 'Daily Driver', by: 'Pat', now: NOW });
  c.services.push({ id: 'tb', item: 'Timing belt', priority: 'needed', everyMiles: 50000, everyMonths: null, estimate: null, include: true, updatedAt: NOW },
    { id: 'br', item: 'Brakes', priority: 'safety', everyMiles: 100000, everyMonths: null, estimate: null, include: true, updatedAt: NOW });
  return c;
};
const add = (car, kind, f) => { const e = newEntry(kind, f, 'Pat', NOW); car.entries.push(e); return e; };
const bill = (kind, amount, repeat, nextDue, extra = {}) => ({ id: kind + nextDue, kind, label: kind, amount, repeat, nextDue, ...extra });
const svc = (car, item) => car.services.find(s => s.item === item);

test('weekStart returns the Monday', () => {
  eq(weekStart('2026-12-09'), '2026-12-07');
  eq(weekStart('2026-12-07'), '2026-12-07');
  eq(weekStart('2026-12-13'), '2026-12-07');
});

const eightWeeksFuel = () => {
  const c = mk();
  for (const d of ['2026-10-14', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18', '2026-11-25', '2026-12-02'])
    add(c, 'fuel', { date: d, amount: 50, gallons: 15, full: true });
  add(c, 'fuel', { date: '2026-12-08', amount: 999, gallons: 15, full: true });
  return c;
};

test('weekly averages use the last 8 complete weeks only', () => {
  const w = weekly(eightWeeksFuel(), TODAY);
  eq([w.fuelAvg, w.avgActual, w.weeksWithData, w.bars.length], [50, 50, 8, 8]);
  eq(w.bars[0].week, '2026-10-12');
});

test('set-aside per week for bills and a deferred repair', () => {
  const c = mk();
  c.bills.push(bill('insurance', 96, 'monthly', '2026-12-15'), bill('registration', 85, 'yearly', '2027-03-01'));
  add(c, 'deferred', { date: '2026-12-01', item: 'AC', estimate: 1200, targetDate: '2027-07-01', priority: 'comfort', include: true, status: 'open' });
  const items = setAside(c, TODAY);
  const by = k => items.find(i => i.label === k);
  near(by('insurance').perWeek, 22.15); near(by('registration').perWeek, 1.63);
  near(by('AC').perWeek, 40.00); eq(by('AC').include, true);
});

test('comfort defaults off; mandatory is locked on', () => {
  const c = mk();
  c.bills.push(bill('insurance', 96, 'monthly', '2026-12-15', { include: false }));
  add(c, 'deferred', { date: '2026-12-01', item: 'AC', estimate: 1200, targetDate: '2027-07-01', priority: 'comfort', status: 'open' });
  const items = setAside(c, TODAY);
  eq(items.find(i => i.label === 'AC').include, false);
  const ins = items.find(i => i.label === 'insurance');
  eq([ins.include, ins.locked, ins.priority], [true, true, 'mandatory']);
});

test('items ordered mandatory, safety, needed, comfort', () => {
  const c = mk();
  add(c, 'deferred', { date: '2026-12-01', item: 'AC', estimate: 100, targetDate: '2027-01-01', priority: 'comfort', status: 'open' });
  add(c, 'deferred', { date: '2026-12-01', item: 'Tires', estimate: 100, targetDate: '2027-05-01', priority: 'safety', status: 'open' });
  add(c, 'deferred', { date: '2026-12-01', item: 'Coolant', estimate: 100, targetDate: '2027-01-01', priority: 'needed', status: 'open' });
  c.bills.push(bill('tags', 40, 'yearly', '2027-06-01'));
  const order = setAside(c, TODAY).map(i => i.priority);
  const rank = p => ['mandatory', 'safety', 'needed', 'comfort'].indexOf(p);
  ok(order.every((p, i) => i === 0 || rank(order[i - 1]) <= rank(p)), 'sorted: ' + order.join(','));
});

const oilCar = () => {
  const c = mk();
  add(c, 'maintenance', { date: '2026-06-01', item: 'Oil change', serviceId: svc(c, 'Oil change').id, odometer: 80000, amount: 45, priority: 'needed' });
  add(c, 'fuel', { date: '2026-10-29', odometer: 84500, amount: 40, gallons: 12, full: true });
  return c;
};

test('service due: earlier of miles-based and months-based dates', () => {
  const c = oilCar();
  eq(latestOdometer(c), 84500); near(milesPerDay(c), 30);
  const s = serviceStatus(c, svc(c, 'Oil change'), TODAY);
  eq([s.lastOdo, s.dueMiles, s.milesLeft, s.dueDate], [80000, 90000, 5500, '2027-04-30']);
  eq(serviceStatus(c, svc(c, 'Brakes'), TODAY), null);
});


test('MPG survives messy fuel logs', () => {
  const c = mk();
  add(c, 'fuel', { date: '2026-11-01', odometer: 700, gallons: 8, amount: 30, full: false });
  add(c, 'fuel', { date: '2026-11-08', odometer: 1000, gallons: 10, amount: 35, full: true });
  add(c, 'fuel', { date: '2026-11-15', odometer: 1300, gallons: 10, amount: 35, full: true });
  add(c, 'fuel', { date: '2026-11-22', odometer: 900, gallons: 10, amount: 35, full: true });
  add(c, 'fuel', { date: '2026-11-29', odometer: 1600, gallons: 10, amount: 35, full: true });
  const { mpg } = fuelStats(c);
  ok(Number.isFinite(mpg) && mpg > 0, 'finite positive mpg, got ' + mpg);
  const one = mk();
  add(one, 'fuel', { date: '2026-11-08', odometer: 1000, gallons: 10, amount: 35, full: true });
  eq(fuelStats(one).mpg, null);
});

test('overdue bill shows once and rolls one cycle when paid', () => {
  const c = mk();
  c.bills.push(bill('insurance', 96, 'monthly', '2026-09-15'));
  const items = setAside(c, TODAY).filter(i => i.label === 'insurance');
  eq(items.length, 1); eq(items[0].note, 'overdue');
  eq(nextDueAfter(c.bills[0], '2026-09-15'), '2026-10-15');
  eq(nextDueAfter(bill('tags', 40, 'yearly', '2026-03-01'), '2026-03-01'), '2027-03-01');
  eq(nextDueAfter(bill('insurance', 96, 'monthly', '2026-01-31'), '2026-01-31'), '2026-02-28');
});

test('validateEntry rejects future paid dates and bad amounts', () => {
  ok(typeof validateEntry({ kind: 'fuel', date: '2026-12-10', amount: 40 }, TODAY) === 'string');
  ok(typeof validateEntry({ kind: 'fuel', date: '2026-12-09', amount: -1 }, TODAY) === 'string');
  ok(typeof validateEntry({ kind: 'fuel', date: '', amount: 4 }, TODAY) === 'string');
  eq(validateEntry({ kind: 'fuel', date: '2026-12-09', amount: 40 }, TODAY), null);
});

test('summary: suggested = fuel avg + set-aside, with projections', () => {
  const c = eightWeeksFuel();
  c.bills.push(bill('insurance', 96, 'monthly', '2026-12-15'), bill('registration', 85, 'yearly', '2027-03-01', {}));
  c.bills[1].include = false; // mandatory: ignored, still counted
  const s = summary(c, TODAY);
  const bills = s.items.filter(i => i.source === 'bill').reduce((t, i) => t + i.perWeek, 0);
  near(bills, 96 * 12 / 52 + 85 / 52);
  // Services with no history save from day one (0.7.0), so they add to set-aside too.
  const services = s.items.filter(i => i.source === 'service' && i.include).reduce((t, i) => t + i.perWeek, 0);
  ok(services > 0, 'services count');
  near(s.saveForUpcoming, bills + services);
  near(s.suggested, 50 + s.saveForUpcoming);
  near(s.daily, s.suggested / 7); near(s.monthly, s.suggested * 52 / 12); near(s.yearly, s.suggested * 52);
  near(s.actualYearly, 50 * 52);
  eq(s.dueThisWeek.map(i => i.label), ['insurance']);
});

test('enoughData needs 30 days of paid history', () => {
  const a = mk(); add(a, 'other', { date: '2026-11-10', amount: 5 });
  eq(weekly(a, TODAY).enoughData, false);
  const b = mk(); add(b, 'other', { date: '2026-11-09', amount: 5 });
  eq(weekly(b, TODAY).enoughData, true);
});

test('alerts: within 300 mi, dismissal tied to due date, safety first', () => {
  const c = mk();
  const oil = svc(c, 'Oil change'), brakes = svc(c, 'Brakes');
  brakes.everyMiles = 10000;
  add(c, 'maintenance', { date: '2026-08-01', item: 'Oil change', serviceId: oil.id, odometer: 80000, amount: 45 });
  add(c, 'maintenance', { date: '2026-08-01', item: 'Brakes', serviceId: brakes.id, odometer: 80000, amount: 300 });
  add(c, 'fuel', { date: '2026-12-01', odometer: 89800, amount: 40, gallons: 12, full: true });
  const a = alerts(c, TODAY, {});
  eq(a.map(x => x.priority), ['safety', 'needed']);
  ok(/200 mi/.test(a[0].text), a[0].text);
  const hidden = alerts(c, TODAY, { [a[0].key]: a[0].anchor });
  eq(hidden.length, 1);
  const back = alerts(c, TODAY, { [a[0].key]: '1999-01-01' });
  eq(back.length, 2);
});

test('FIX8: MPG ignores a backwards odometer typo but counts its gallons', () => {
  const c = mk();
  add(c, 'fuel', { date: '2026-11-01', odometer: 1000, gallons: 10, amount: 35, full: true });
  add(c, 'fuel', { date: '2026-11-08', odometer: 1300, gallons: 10, amount: 35, full: true });
  add(c, 'fuel', { date: '2026-11-15', odometer: 130, gallons: 10, amount: 35, full: true });
  add(c, 'fuel', { date: '2026-11-22', odometer: 1900, gallons: 10, amount: 35, full: true });
  near(fuelStats(c).mpg, 30);
});

test('FIX6/7: settleBill rolls forward, never backwards, and clears one-time bills', () => {
  const b = bill('insurance', 96, 'monthly', '2027-01-15');
  eq(settleBill([b], b.id, '2026-12-15', NOW)[0].nextDue, '2027-01-15', 'paying an older cycle never moves it back');
  eq(settleBill([b], b.id, '2027-01-15', NOW)[0].nextDue, '2027-02-15');
  const once = bill('other', 300, 'none', '2026-12-20');
  eq(settleBill([once], once.id, '2026-12-20', NOW)[0].deleted, true);
  eq(laterDue(b, '2026-06-01'), '2027-01-15'); eq(laterDue(b, '2027-03-01'), '2027-03-01');
});

// Steady saving (0.7.0). Namespace import so a missing export fails the test, not the whole suite.
import * as C from '../js/calc.js';
import { addItem, recommendedFor } from '../js/schedules.js';
const bare = () => newCar({ name: 'Daily', by: 'Pat', now: NOW });
const fuelAt = (c, date, f) => add(c, 'fuel', { date, amount: 40, gallons: 10, full: true, ...f });
const brakePads = c => addItem(c, recommendedFor('gas').find(r => r.item === 'Brake pads'), { estimate: 250, today: TODAY, now: NOW, by: 'Pat' });
const itemFor = (c, label) => setAside(c, TODAY).find(i => i.label === label);

test('milesPerWeek from odometer readings', () => {
  const c = bare(); fuelAt(c, '2026-11-01', { odometer: 10000 }); fuelAt(c, '2026-12-01', { odometer: 10900 });
  near(C.milesPerWeek(c), 210);
});

test('milesPerWeek from trip miles when there is no odometer', () => {
  const c = bare(); fuelAt(c, '2026-11-01', { tripMiles: 300 }); fuelAt(c, '2026-11-15', { tripMiles: 300 }); fuelAt(c, '2026-11-29', { tripMiles: 300 });
  near(C.milesPerWeek(c), 150, 0.01, 'miles after the first fill over the 4 weeks spanned');
});

test('milesPerWeek is null without a usable rate', () => {
  const one = bare(); fuelAt(one, '2026-11-01', { odometer: 10000 });
  eq(C.milesPerWeek(one), null, 'one reading');
  const close = bare(); fuelAt(close, '2026-11-01', { odometer: 10000 }); fuelAt(close, '2026-11-08', { odometer: 10300 });
  eq(C.milesPerWeek(close), null, 'readings 7 days apart');
  const back = bare(); fuelAt(back, '2026-11-01', { odometer: 10000 }); fuelAt(back, '2026-12-01', { odometer: 9000 });
  eq(C.milesPerWeek(back), null, 'odometer going down');
  const trip = bare(); fuelAt(trip, '2026-11-01', { tripMiles: 300 });
  eq(C.milesPerWeek(trip), null, 'a single trip-miles entry');
});

test('cycleWeeks: smaller of miles and months, 52 when neither is known', () => {
  eq(C.cycleWeeks({ everyMiles: 50000 }, null), 52);
  near(C.cycleWeeks({ everyMiles: 50000 }, 250), 200);
  near(C.cycleWeeks({ everyMonths: 48 }, null), 208);
  near(C.cycleWeeks({ everyMiles: 5000, everyMonths: 6 }, 250), 20);
  near(C.cycleWeeks({ everyMiles: 5000, everyMonths: 6 }, 100), 26);
});

test('steady amount starts at 1/52 for a miles-only item with unknown mileage', () => {
  const it = itemFor(brakePads(bare()), 'Brake pads');
  near(it.perWeek, 250 / 52); eq(it.include, true);
  ok(it.note.startsWith('saving from today'), it.note);
});

test('steady amount follows mileage once known', () => {
  const c = brakePads(bare()); fuelAt(c, '2026-11-01', { odometer: 10000 }); fuelAt(c, '2026-11-29', { odometer: 11000 });
  near(itemFor(c, 'Brake pads').perWeek, 1.25);
});

test('car saved by 0.6.0 still works (no engine type, no addedAt, old Brakes item)', () => {
  const c = { carId: 'old', name: 'Old', model: '', drivers: [], services: [{ id: 'br', item: 'Brakes', priority: 'safety', everyMiles: 100000, everyMonths: null, include: true }], bills: [], entries: [] };
  near(itemFor(c, 'Brakes').perWeek, 250 / 52);
});

test('unknown item with no cost saves 0 without NaN', () => {
  const c = bare(); c.services.push({ id: 'x', item: 'Spaceship', priority: 'needed', everyMiles: 1000, include: true });
  const it = itemFor(c, 'Spaceship');
  eq([it.perWeek, it.note], [0, 'add a cost estimate']);
});

test('catch-up note when an item is due before steady saving covers it', () => {
  const c = bare(); const oil = c.services[0];
  Object.assign(oil, { everyMiles: null, everyMonths: 6, estimate: 70 });
  add(c, 'maintenance', { date: '2026-07-06', item: 'Oil change', serviceId: oil.id, amount: 70 });
  const it = itemFor(c, 'Oil change');
  near(it.perWeek, 70 / 26); near(it.catchUp, 70 - 70 / 26 * 4);
  ok(/may need about \$59/.test(it.note), it.note);
});

test('budgetOf applies defaults', () => {
  eq(C.budgetOf({}, TODAY), { every: 'week', start: TODAY, method: 'steady', paydaySet: false });
  eq(C.budgetOf({ pay: { every: '2weeks', start: '2026-11-28' }, method: 'jars' }, TODAY), { every: '2weeks', start: '2026-11-28', method: 'jars', paydaySet: true });
});

test('nextPayday lands on the pay grid, on or after today', () => {
  eq(C.nextPayday({ every: 'week', start: TODAY }, TODAY), TODAY);
  eq(C.nextPayday({ every: 'week', start: '2027-01-08' }, TODAY), '2027-01-08', 'future start');
  eq(C.nextPayday({ every: 'week', start: '2026-12-05' }, TODAY), '2026-12-12');
  eq(C.nextPayday({ every: '2weeks', start: '2026-11-28' }, TODAY), '2026-12-12');
  const far = C.nextPayday({ every: '2weeks', start: '2025-01-03' }, TODAY);
  ok(far >= TODAY && C.daysBetween('2025-01-03', far) % 14 === 0 && C.daysBetween(TODAY, far) < 14, far);
});

test('paycheckWeeks is 1 weekly, 2 bi-weekly', () => {
  eq(C.paycheckWeeks({ every: 'week' }), 1);
  eq(C.paycheckWeeks({ every: '2weeks' }), 2);
});

test('saving entries are not spending', () => {
  const c = bare();
  add(c, 'fuel', { date: '2026-11-25', amount: 40, gallons: 10 });
  add(c, 'saving', { date: '2026-11-26', amount: 100, alloc: { buffer: 100 } });
  const w = weekly(c, TODAY);
  eq(w.avgActual, 40); eq(w.bars.reduce((s, b) => s + b.amount, 0), 40);
  ok(!C.paid(c).some(e => e.kind === 'saving'), 'paid() leaves out set-aside money');
});

// Savings jars (0.8.0).
const saving = (c, date, alloc) => add(c, 'saving', { date, amount: Object.values(alloc).reduce((s, v) => s + v, 0), alloc });
const WEEKLY = { every: 'week', start: TODAY, method: 'jars' }, BIWEEKLY = { ...WEEKLY, every: '2weeks' };

test('jar balance = allocations minus payments after the first allocation, never below 0', () => {
  const c = brakePads(bare()); const s = c.services.find(x => x.item === 'Brake pads'), key = 'service:' + s.id;
  add(c, 'maintenance', { date: '2026-09-01', item: 'Brake pads', serviceId: s.id, amount: 200 });
  saving(c, '2026-10-01', { [key]: 100 }); saving(c, '2026-11-01', { [key]: 50 });
  add(c, 'maintenance', { date: '2026-11-15', item: 'Brake pads', serviceId: s.id, amount: 120 });
  near(C.jarBalances(c, setAside(c, TODAY))[key], 30);
  add(c, 'maintenance', { date: '2026-12-01', item: 'Brake pads', serviceId: s.id, amount: 500 });
  eq(C.jarBalances(c, setAside(c, TODAY))[key], 0);
});

test('jarPlan spreads what is still needed over paychecks until due', () => {
  const c = bare(); c.services = [];
  c.bills.push(bill('registration', 260, 'yearly', '2027-02-17'));
  saving(c, '2026-12-01', { 'bill:registration2027-02-17': 60 });
  const p = C.jarPlan(c, TODAY, WEEKLY).items[0];
  eq([p.need, p.balance, p.covered], [200, 60, false]); near(p.perPaycheck, 20);
  near(C.jarPlan(c, TODAY, BIWEEKLY).items[0].perPaycheck, 40);
  near(C.jarPlan(c, TODAY, WEEKLY).suggested, 20);
});

test('jarPlan uses the cycle when there is no due date', () => {
  const c = brakePads(bare()); c.services = c.services.filter(s => s.item === 'Brake pads');
  near(C.jarPlan(c, TODAY, WEEKLY).items[0].perPaycheck, 250 / 52);
  near(C.jarPlan(c, TODAY, BIWEEKLY).items[0].perPaycheck, 250 / 26);
});

test('allocate fills by priority and due date, caps at need, and puts any surplus in buffer', () => {
  const plan = { items: [
    { key: 'a', priority: 'safety', dueDate: '2027-01-01', need: 100, perPaycheck: 10 },
    { key: 'm', priority: 'mandatory', dueDate: '2027-03-01', need: 50, perPaycheck: 5 },
    { key: 'c', priority: 'comfort', dueDate: null, need: 20, perPaycheck: 2 },
  ] };
  eq(C.allocate(0, plan), {});
  eq(C.allocate(3, plan), { m: 3 });
  eq(C.allocate(20, plan), { m: 8, a: 10, c: 2 });
  eq(C.allocate(1000, plan), { m: 50, a: 100, c: 20, buffer: 830 });
  const odd = C.allocate(10.01, plan);
  near(Object.values(odd).reduce((s, v) => s + v, 0), 10.01, 0.001);
});

test('budgetOf says whether a payday has been set (so Home can ask instead of showing today forever)', () => {
  eq(C.budgetOf({}, TODAY).paydaySet, false);
  eq(C.budgetOf({ pay: { every: 'week', start: '2026-12-05' } }, TODAY).paydaySet, true);
});

// Flexible bill schedules (0.9.0).
const sched = (repeat, every, extra = {}) => ({ id: 'b-' + repeat, kind: 'other', label: 'X', amount: 100, repeat, nextDue: TODAY, ...(every ? { every } : {}), ...extra });

test('nextDueAfter for every schedule', () => {
  eq(nextDueAfter(sched('weekly'), TODAY), '2026-12-16');
  eq(nextDueAfter(sched('2weeks'), TODAY), '2026-12-23');
  eq(nextDueAfter(sched('custom', { n: 3, unit: 'weeks' }), TODAY), '2026-12-30');
  eq(nextDueAfter(sched('custom', { n: 2, unit: 'months' }), TODAY), '2027-02-09');
  eq(nextDueAfter(sched('monthly'), TODAY), '2027-01-09');
  eq(nextDueAfter(sched('yearly'), TODAY), '2027-12-09');
});

test('billWeekly for every schedule', () => {
  eq(C.billWeekly(sched('weekly'), TODAY), 100);
  eq(C.billWeekly(sched('2weeks'), TODAY), 50);
  eq(C.billWeekly(sched('custom', { n: 4, unit: 'weeks' }), TODAY), 25);
  near(C.billWeekly(sched('custom', { n: 2, unit: 'months' }), TODAY), 100 * 12 / 104);
  near(C.billWeekly(sched('monthly'), TODAY), 100 * 12 / 52);
  near(C.billWeekly(sched('yearly'), TODAY), 100 / 52);
  eq(C.billWeekly(sched('none', null, { nextDue: '2027-01-06' }), TODAY), 25);
});

test('settleBill rolls weekly, 2-week and custom bills forward instead of deleting them', () => {
  for (const [b, next] of [[sched('weekly'), '2026-12-16'], [sched('2weeks'), '2026-12-23'], [sched('custom', { n: 2, unit: 'months' }), '2027-02-09']]) {
    const after = settleBill([b], b.id, TODAY, NOW);
    eq(after.filter(x => !x.deleted).map(x => x.nextDue), [next], b.repeat);
  }
  eq(settleBill([sched('none')], 'b-none', TODAY, NOW).filter(x => !x.deleted).length, 0, 'one-time bills are cleared');
});

test('custom with a bad n is treated as every 1 (or capped at 52)', () => {
  eq(C.everyOf({ repeat: 'custom', every: { n: 0 } }), { n: 1, unit: 'months' });
  eq(C.everyOf({ repeat: 'custom', every: { n: 99, unit: 'weeks' } }), { n: 52, unit: 'weeks' });
  eq(C.everyOf({ repeat: 'custom' }), { n: 1, unit: 'months' });
  ok(Number.isFinite(C.billWeekly(sched('custom', { n: 0, unit: 'weeks' }), TODAY)), 'finite');
});

test('repeatLabel reads naturally', () => {
  eq(['weekly', '2weeks', 'monthly', 'yearly', 'none'].map(r => C.repeatLabel(sched(r))), ['Weekly', 'Every 2 weeks', 'Monthly', 'Yearly', 'One time']);
  eq(C.repeatLabel(sched('custom', { n: 3, unit: 'weeks' })), 'Every 3 weeks');
  eq(C.repeatLabel(sched('custom', { n: 2, unit: 'months' })), 'Every 2 months');
  eq(C.repeatLabel(sched('custom', { n: 1, unit: 'months' })), 'Every month');
  eq(C.REPEATS, ['weekly', '2weeks', 'monthly', 'yearly', 'none', 'custom']);
});

// Car payments (0.9.0).
test('paymentFor known case', () => {
  eq(C.paymentFor({ price: 15000, apr: 9, termMonths: 60 }, 'monthly'), 311.38);
});

test('paymentFor other schedules and zero APR', () => {
  ok(Math.abs(C.paymentFor({ price: 15000, apr: 9, termMonths: 60 }, '2weeks') - 143.48) <= 0.01, '2 weeks');
  eq(C.paymentFor({ price: 12000, termMonths: 48 }, 'monthly'), 250);
  eq(C.paymentFor({ price: 12000, down: 2000, termMonths: 48 }, 'monthly'), 208.33);
  eq(C.periodsPerYear('custom', { n: 2, unit: 'weeks' }), 26);
  eq(C.periodsPerYear('none'), null);
});

test('paymentFor returns null without enough to go on', () => {
  eq(C.paymentFor({ apr: 9, termMonths: 60 }, 'monthly'), null);
  eq(C.paymentFor({ price: 15000, apr: 9 }, 'monthly'), null);
  eq(C.paymentFor({ price: 15000, down: 15000, termMonths: 60 }, 'monthly'), null);
  eq(C.paymentFor({ price: 15000, termMonths: 60 }, 'none'), null);
});

test('car payment is a mandatory kind', () => {
  ok(C.MANDATORY_KINDS.includes('carpayment'));
});

test('a car payment bill is always included in set-aside', () => {
  const c = bare();
  c.bills.push(bill('carpayment', 350, 'monthly', '2027-01-05', { include: false }));
  const it = setAside(c, TODAY).find(i => i.kind === 'carpayment');
  eq([it.include, it.priority], [true, 'mandatory']);
  near(it.perWeek, 350 * 12 / 52);
});

// Partial payments and paying more (0.9.0).
const loanCar = () => { const c = bare(); c.bills.push(bill('carpayment', 350, 'monthly', '2026-12-15', { include: true })); return c; };
const LOAN = 'carpayment2026-12-15';
const payment = (amount, forDue = '2026-12-15') => newEntry('carpayment', { date: TODAY, amount, billId: LOAN, forDue }, 'Pat', NOW);

test('billStatus sums payments toward the current due date', () => {
  const c = loanCar();
  c.entries.push(payment(300), payment(80, '2026-11-15'));
  eq(C.billStatus(c, c.bills[0]), { forDue: '2026-12-15', paidSoFar: 300, stillDue: 50 });
});

test('two partial payments that add up settle once', () => {
  let r = C.applyBillPayment(loanCar(), LOAN, '2026-12-15', payment(300), NOW);
  eq([r.car.entries.at(-1).partial, r.car.bills[0].nextDue, r.stillDue, r.extra], [true, '2026-12-15', 50, 0]);
  r = C.applyBillPayment(r.car, LOAN, '2026-12-15', payment(50), NOW);
  eq([r.car.entries.at(-1).partial, r.car.bills[0].nextDue, r.stillDue], [undefined, '2027-01-15', 0]);
  r = C.applyBillPayment(r.car, LOAN, '2026-12-15', payment(20), NOW);
  eq([r.car.entries.length, r.car.bills[0].nextDue], [3, '2027-01-15'], 'a late extra payment does not roll the date again');
});

test('paying more settles and reports the extra', () => {
  const r = C.applyBillPayment(loanCar(), LOAN, '2026-12-15', payment(400), NOW);
  eq([r.car.bills[0].nextDue, r.extra, r.stillDue], ['2027-01-15', 50, 0]);
});

test('a payment already added to the car is not counted twice', () => {
  const c = loanCar(), e = payment(300); c.entries.push(e);
  const r = C.applyBillPayment(c, LOAN, '2026-12-15', e, NOW);
  eq([r.car.entries.length, r.stillDue], [1, 50]);
});

test('set-aside and Due this week show what is still due on a partly paid bill', () => {
  const c = loanCar(); c.entries.push(payment(300));
  const it = setAside(c, TODAY).find(i => i.kind === 'carpayment');
  eq([it.amount, it.stillDue, it.note], [350, 50, '$50.00 still due']);
  eq(setAside(loanCar(), TODAY).find(i => i.kind === 'carpayment').stillDue, undefined);
});

// Before-payday warning (0.9.0). TODAY is Wed 2026-12-09; payday Fri 2026-12-11.
const FRI = { pay: { every: 'week', start: '2026-12-11' } };
const dueCar = (nextDue, amount = 350) => { const c = bare(); c.bills.push({ id: 'L', kind: 'carpayment', label: 'Car payment', amount, repeat: 'monthly', nextDue, include: true }); return c; };

test('steady mode warns when a bill is due before payday', () => {
  const w = C.paydayWarnings(dueCar('2026-12-10'), TODAY, C.budgetOf(FRI, TODAY));
  eq(w.map(x => [x.key, x.amount, x.text]), [['payday:L|2026-12-10', 350, 'Car payment $350.00 due Thu, Dec 10, before payday Fri, Dec 11.']]);
});

test('no warning without a payday set, or when due on or after payday', () => {
  eq(C.paydayWarnings(dueCar('2026-12-10'), TODAY, C.budgetOf({}, TODAY)), []);
  eq(C.paydayWarnings(dueCar('2026-12-12'), TODAY, C.budgetOf(FRI, TODAY)), []);
  const c = dueCar('2026-12-10'); c.bills[0].kind = 'other';
  eq(C.paydayWarnings(c, TODAY, C.budgetOf(FRI, TODAY)), [], 'only mandatory bills');
});

test('due today with payday later warns; due on payday does not', () => {
  eq(C.paydayWarnings(dueCar(TODAY), TODAY, C.budgetOf(FRI, TODAY)).length, 1);
  eq(C.paydayWarnings(dueCar('2026-12-11'), TODAY, C.budgetOf(FRI, TODAY)).length, 0);
});

test('jar mode warns only when the jar is short, and says by how much', () => {
  const jars = { ...FRI, method: 'jars' }, b = C.budgetOf(jars, TODAY);
  const c = dueCar('2026-12-10'); saving(c, '2026-12-05', { 'bill:L': 300 });
  const w = C.paydayWarnings(c, TODAY, b, C.jarPlan(c, TODAY, b));
  eq([w.length, w[0].short], [1, 50]);
  ok(w[0].text.includes('Jar has $300.00, short $50.00'), w[0].text);
  const full = dueCar('2026-12-10'); saving(full, '2026-12-05', { 'bill:L': 350 });
  eq(C.paydayWarnings(full, TODAY, b, C.jarPlan(full, TODAY, b)), []);
});

test('a partly paid bill warns for what is still due', () => {
  const c = dueCar('2026-12-10');
  c.entries.push(newEntry('carpayment', { date: TODAY, amount: 300, billId: 'L', forDue: '2026-12-10', partial: true }, 'Pat', NOW));
  eq(C.paydayWarnings(c, TODAY, C.budgetOf(FRI, TODAY)).map(x => x.amount), [50]);
});

test('a bill already fully paid by edited payments still settles on the next payment', () => {
  const c = loanCar(); c.entries.push({ ...payment(350), partial: true }); // a partial later edited up to the full amount
  const r = C.applyBillPayment(c, LOAN, '2026-12-15', payment(0), NOW);
  eq(r.car.bills[0].nextDue, '2027-01-15');
});

// Piece 2: steadier weekly numbers.
const drive = (c, start, days, every, { perDay = 60, mpg = 30, price = 3, odo0 = 100000 } = {}) => {
  add(c, 'fuel', { date: start, odometer: odo0, gallons: 10, amount: 30, full: true });
  for (let d = every; d <= days; d += every) {
    const gal = perDay * every / mpg;
    add(c, 'fuel', { date: C.addDays(start, d), odometer: odo0 + perDay * d, gallons: gal, amount: Math.round(gal * price * 100) / 100, full: true });
  }
  return c;
};

test('an old guessed reading does not skew miles per week', () => {
  const c = drive(bare(), '2026-09-14', 84, 7, { odo0: 230000 });
  add(c, 'maintenance', { date: '2025-07-01', odometer: 196000, item: 'Timing belt', amount: 0 });
  near(C.milesPerWeek(c), 420, 1);
});

test('fuel average comes from miles and mpg, not when gas was bought', () => {
  const a = weekly(drive(bare(), '2026-09-14', 84, 5), TODAY), b = weekly(drive(bare(), '2026-09-14', 84, 9), TODAY);
  near(a.fuelAvg, 42, 0.05); near(b.fuelAvg, 42, 0.05);
});

test('fuel average falls back to spending with fewer than 3 full fills', () => {
  const c = bare();
  add(c, 'fuel', { date: '2026-11-02', odometer: 1000, gallons: 10, amount: 30, full: true });
  add(c, 'fuel', { date: '2026-11-30', odometer: 2600, gallons: 10, amount: 50, full: true });
  near(weekly(c, TODAY).fuelAvg, 40);
});

const billCar = () => {
  const c = bare();
  c.bills.push({ id: 'P', kind: 'carpayment', label: 'Car payment', amount: 350, repeat: 'monthly', nextDue: '2026-01-01', include: true });
  c.bills.push({ id: 'I', kind: 'insurance', label: 'Insurance', amount: 150, repeat: 'monthly', nextDue: '2026-01-01', include: true });
  for (let m = 1; m <= 12; m++) {
    const d = `2025-${String(m).padStart(2, '0')}-01`;
    if (m > 1) add(c, 'carpayment', { date: d, amount: 350, billId: 'P', forDue: d });
    add(c, 'insurance', { date: d, amount: 150 });
  }
  for (let i = 0; i < 8; i++) add(c, 'fuel', { date: C.addDays('2025-11-03', i * 7), amount: 40, gallons: 13, full: true });
  return c;
};
const DEC31 = '2025-12-31';

test('avg actual counts monthly bills at their weekly share', () => {
  near(weekly(billCar(), DEC31).avgActual, 40 + 350 * 12 / 52 + 150 * 12 / 52, 0.05);
});

test('a bill paid twice still counts once; a never-paid bill counts nothing', () => {
  const c = billCar();
  add(c, 'carpayment', { date: '2025-12-02', amount: 350, billId: 'P', forDue: '2025-12-02' });
  c.bills.push({ id: 'X', kind: 'other', label: 'Parking', amount: 100, repeat: 'monthly', nextDue: '2025-12-20', include: true });
  near(weekly(c, DEC31).avgActual, 40 + 350 * 12 / 52 + 150 * 12 / 52, 0.05);
});

// Piece 2: loan totals, spending so far, weekly breakdown.
const crvLoan = (logged = 11) => {
  const c = bare();
  const b = { id: 'L', kind: 'carpayment', label: 'Car payment', amount: 350, repeat: 'monthly', nextDue: '2026-01-01', include: true, loan: { down: 3000, apr: 9, termMonths: 60 } };
  c.bills.push(b);
  for (let i = 0; i < logged; i++) add(c, 'carpayment', { date: C.addMonths('2025-02-01', i), amount: 350, billId: 'L', forDue: C.addMonths('2025-02-01', i) });
  return [b, c];
};

test('loan totals for the CR-V', () => {
  const t = C.loanTotals(...crvLoan());
  eq([t.total, t.paidCount, t.paid, t.leftCount, t.left, t.lastDate, t.allIn], [21000, 11, 3850, 49, 17150, '2030-01-01', 24000]);
  near(t.borrowed, 16860.68, 0.01); near(t.interest, 4139.32, 0.01);
});

test('more payments logged than the loan length leaves none', () => {
  const t = C.loanTotals(...crvLoan(61));
  eq([t.leftCount, t.left, t.lastDate], [0, 0, null]);
});

test('no loan length means no loan totals', () => {
  const [b, c] = crvLoan(); delete b.loan.termMonths;
  eq(C.loanTotals(b, c), null);
});

test('spent so far adds every payment since the first entry', () => {
  const s = C.spentSoFar(billCar(), DEC31);
  eq([s.total, s.since, s.miles, s.perMile], [5970, '2025-01-01', 0, null]);
  near(s.perMonth, 5970 / (364 / (365 / 12)), 0.01);
});

test('weekly breakdown sums its parts', () => {
  const w = C.weeklyBreakdown(billCar(), DEC31);
  near(w.payment, 350 * 12 / 52, 0.01); near(w.insurance, 150 * 12 / 52, 0.01); near(w.gas, 40, 0.01);
  near(w.total, w.payment + w.insurance + w.gas + w.upkeep + w.other, 0.001);
  near(w.perMonth, w.total * 52 / 12, 0.001);
});

test('a one-time bill payment still counts in avg actual', () => {
  const c = billCar();
  add(c, 'registration', { date: '2025-12-10', amount: 150, billId: 'GONE', forDue: '2025-12-10' });
  near(weekly(c, DEC31).avgActual, 40 + 150 / 8 + 350 * 12 / 52 + 150 * 12 / 52, 0.05);
});

test('spent so far ignores $0 "last done" entries with guessed dates', () => {
  const c = billCar();
  add(c, 'maintenance', { date: '2020-06-01', odometer: 1000, amount: 0, item: 'Timing belt' });
  add(c, 'fuel', { date: '2025-12-01', odometer: 50000, amount: 0.01, gallons: 1 });
  add(c, 'fuel', { date: '2025-12-15', odometer: 50400, amount: 0.01, gallons: 1 });
  const s = C.spentSoFar(c, DEC31);
  eq([s.since, s.miles], ['2025-01-01', 400]);
});
