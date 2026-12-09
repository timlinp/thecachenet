import { test, eq, ok, near } from './harness.js';
import { newCar, newEntry } from '../js/model.js';
import * as C from '../js/calc.js';
import { addItem, recommendedFor } from '../js/schedules.js';

const NOW = '2025-12-31T18:00:00.000Z', T = '2025-12-31';
const add = (c, kind, f) => { c.entries.push(newEntry(kind, f, 'Pat', NOW)); };
const svcId = (c, item) => c.services.find(s => s.item === item && !s.deleted).id;

// The spec's hand-check car: a 2025 CR-V driven 420 mi a week at 30 mpg and $3.10 a gallon.
function crv() {
  let c = newCar({ name: 'CR-V', by: 'Pat', now: NOW });
  for (let k = 0; k <= 50; k++) add(c, 'fuel', { date: C.addDays('2025-12-30', -7 * k), odometer: 21980 - 420 * k, gallons: 14, amount: 43.4, full: true });
  c.bills.push({ id: 'L', kind: 'carpayment', label: 'Car payment', amount: 350, repeat: 'monthly', nextDue: '2026-01-01', include: true, loan: { down: 3000, apr: 9, termMonths: 60 } });
  for (let i = 0; i < 11; i++) { const d = C.addMonths('2025-02-01', i); add(c, 'carpayment', { date: d, amount: 350, billId: 'L', forDue: d }); }
  c.bills.push({ id: 'I', kind: 'insurance', label: 'Insurance', amount: 150, repeat: 'monthly', nextDue: '2026-01-01', include: true });
  c.bills.push({ id: 'N', kind: 'inspection', label: 'Inspection', amount: 40, repeat: 'yearly', nextDue: '2026-01-01', include: true });
  for (const r of recommendedFor('gas')) if (r.item !== 'Oil change') c = addItem(c, r, { lastDate: '2025-01-01', lastOdo: 120, estimate: r.cost, today: '2025-01-01', now: NOW, by: 'Pat' });
  const done = (item, date, odometer, amount) => add(c, 'maintenance', { date, odometer, amount, serviceId: svcId(c, item), item, priority: 'needed' });
  done('Oil change', '2025-11-30', 20120, 70);
  done('Tire rotation', '2025-09-09', 15240, 30);
  done('Engine air filter', '2025-09-08', 15160, 40);
  done('Cabin air filter', '2025-09-08', 15160, 40);
  add(c, 'maintenance', { date: '2025-07-01', amount: 60, serviceId: svcId(c, 'Wash & wax'), item: 'Wash & wax', priority: 'comfort' });
  return c;
}

test('CR-V 5-year projection matches hand math', () => {
  const p = C.project(crv(), T);
  near(p.mid, 45175, 50);
  eq([p.payoff?.date, p.years.length, p.noFuelYet], ['2030-01-01', 5, false]);
  near(p.endMiles, 131540, 200);
  ok(p.low <= p.mid && p.mid <= p.high, 'mid inside the range');
  near(p.years.reduce((s, y) => s + y.total, 0), p.mid, 0.5);
});

test('life-span projection to 200,000 mi', () => {
  const p = C.project(crv(), T, { toMiles: 200000 });
  eq(p.endDate.slice(0, 7), '2034-02');
  near(p.mid, 62550, 62550 * 0.03);
});

test('after the loan ends the weekly cost drops by the payment', () => {
  const p = C.project(crv(), T);
  ok(p.payoff.weeklyAfter > 80 && p.payoff.weeklyAfter < 130, String(p.payoff.weeklyAfter));
});

test('brand-new car projects bills and month-based services only', () => {
  const c = newCar({ name: 'New', by: 'Pat', now: NOW });
  c.bills.push({ id: 'I', kind: 'insurance', label: 'Insurance', amount: 150, repeat: 'monthly', nextDue: '2026-01-01', include: true });
  const p = C.project(c, T);
  eq([p.noFuelYet, p.years.every(y => y.gas === 0)], [true, true]);
  ok([p.mid, p.low, p.high].every(Number.isFinite), 'finite');
  ok(p.mid >= 9000, 'insurance for 5 years at least');
});

test('a car past its life miles projects nothing to that mileage', () => {
  const c = newCar({ name: 'Old', by: 'Pat', now: NOW });
  add(c, 'fuel', { date: '2025-11-01', odometer: 259000, gallons: 14, amount: 40, full: true });
  add(c, 'fuel', { date: '2025-12-20', odometer: 260000, gallons: 14, amount: 40, full: true });
  const p = C.project(c, T, { toMiles: 250000 });
  eq([p.years.length, p.mid], [0, 0]);
});

test('a $0 or interval-less service adds nothing and the projection ends', () => {
  const base = crv(), withOdd = crv();
  withOdd.services.push({ id: 'Z1', item: 'Mystery', priority: 'needed', everyMiles: null, everyMonths: null, estimate: 500, include: true });
  withOdd.services.push({ id: 'Z2', item: 'Free check', priority: 'needed', everyMiles: null, everyMonths: 1, estimate: 0, include: true });
  near(C.project(withOdd, T).mid, C.project(base, T).mid, 0.01);
});

const steady = (odoEnd, price = () => 3) => {
  const c = newCar({ name: 'S', by: 'Pat', now: NOW });
  for (let k = 0; k <= 12; k++) add(c, 'fuel', { date: C.addDays('2025-12-30', -7 * k), odometer: odoEnd - 420 * k, gallons: 14, amount: Math.round(14 * price(k) * 100) / 100, full: true });
  return c;
};

test('range widens past 150,000 mi', () => {
  const lowMiles = C.project(steady(49000), T, { years: 2 }), highMiles = C.project(steady(149000), T, { years: 2 });
  ok(highMiles.high - highMiles.mid > lowMiles.high - lowMiles.mid + 1, `${highMiles.high - highMiles.mid} vs ${lowMiles.high - lowMiles.mid}`);
});

test('range uses the lowest and highest price paid', () => {
  const p = C.project(steady(50000, k => (k % 2 ? 3.3 : 2.8)), T);
  eq(p.drivers.gas.map(x => Math.round(x * 100) / 100), [2.8, 3.3]);
});

test('each driver says how many dollars it can move the total', () => {
  const p = C.project(steady(50000, k => (k % 2 ? 3.3 : 2.8)), T);
  ok(p.spread.gas > 0, 'gas price varies');
  near(p.spread.miles, 0, 0.01, 'steady driving');
  ok(p.spread.repairs > 0, 'no repair history: ±20%');
});

test('a projection started mid-December still shows 5 twelve-month rows', () => {
  const p = C.project(crv(), '2025-12-09');
  eq(p.years.map(y => y.until), ['2026-12-09', '2027-12-09', '2028-12-09', '2029-12-09', '2030-12-09']);
  ok(p.years.every(y => y.miles > 20000), 'every row is a full year of driving');
});

// Final review fixes.
test('an overdue months-only service is charged once, then yearly', () => {
  const mk = withSvc => {
    const c = newCar({ name: 'O', by: 'Pat', now: NOW });
    c.bills.push({ id: 'I', kind: 'insurance', label: 'Insurance', amount: 150, repeat: 'monthly', nextDue: '2026-01-01', include: true });
    if (withSvc) {
      c.services.push({ id: 'S', item: 'Coolant', priority: 'needed', everyMonths: 12, estimate: 100, include: true });
      add(c, 'maintenance', { date: '2022-01-01', amount: 0, serviceId: 'S', item: 'Coolant', priority: 'needed' });
    }
    return c;
  };
  near(C.project(mk(true), T).mid - C.project(mk(false), T).mid, 500, 0.01);
});

test('an overdue miles-only service is charged once, then every interval', () => {
  const mk = withSvc => {
    const c = steady(50000);
    if (withSvc) {
      c.services.push({ id: 'S', item: 'Belt', priority: 'needed', everyMiles: 5000, estimate: 100, include: true });
      add(c, 'maintenance', { date: '2020-01-01', odometer: 20000, amount: 0, serviceId: 'S', item: 'Belt', priority: 'needed' });
    }
    return c;
  };
  near(C.project(mk(true), T, { years: 2 }).mid - C.project(mk(false), T, { years: 2 }).mid, 900, 0.01);
});

const cashOnly = () => {
  const c = newCar({ name: 'Cash', by: 'Pat', now: NOW });
  for (let i = 0; i < 8; i++) add(c, 'fuel', { date: C.addDays('2025-11-03', i * 7), amount: 40, tripMiles: 420 });
  return c;
};

test('fill-ups without gallons still project gas', () => {
  const p = C.project(cashOnly(), T);
  eq(p.noFuelYet, false);
  ok(p.years.every(y => y.gas > 1900), p.years.map(y => Math.round(y.gas)).join());
});

test('no odometer reading means no life-of-the-car projection', () => {
  eq(C.project(cashOnly(), T, { toMiles: 200000 }).years.length, 0);
});
