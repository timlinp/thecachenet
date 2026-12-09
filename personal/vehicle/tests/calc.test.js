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

test('service with no history asks when it was last done', () => {
  const it = setAside(oilCar(), TODAY).find(i => i.label === 'Timing belt');
  eq([it.include, it.note, it.perWeek], [false, 'when was this last done?', 0]);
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
  near(s.saveForUpcoming, 96 * 12 / 52 + 85 / 52);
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
