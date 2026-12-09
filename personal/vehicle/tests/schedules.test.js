import { test, eq, ok } from './harness.js';
import { newCar, remove, PRIORITIES, DEFAULT_SERVICES } from '../js/model.js';
import * as S from '../js/schedules.js';

const NOW = '2026-12-09T15:00:00.000Z', TODAY = '2026-12-09';
const car = (powertrain = 'gas') => newCar({ name: 'Daily', by: 'Pat', now: NOW, powertrain });
const rec = (name, pt = 'gas') => S.recommendedFor(pt).find(r => r.item === name);
const names = pt => S.recommendedFor(pt).map(r => r.item);
const opts = (extra = {}) => ({ estimate: 250, today: TODAY, now: NOW, by: 'Pat', ...extra });

const SPEC_ITEMS = ['Brake pads', 'Brake fluid', 'Tire rotation', 'Tires', 'Wiper blades', 'Battery (12-volt)', 'Oil change', 'Engine air filter',
  'Coolant flush', 'Transmission fluid', 'Spark plugs', 'Timing belt', 'Serpentine belt', 'Fuel filter', 'DEF (diesel exhaust fluid)',
  'Cabin air filter', 'AC service', 'Wash & wax'];

test('catalog matches the spec table', () => {
  eq(S.RECOMMENDED.map(r => r.item), SPEC_ITEMS);
  ok(S.RECOMMENDED.every(r => r.cost > 0 && r.for.length && (r.everyMiles || r.everyMonths)), 'cost, engines, interval');
  ok(S.RECOMMENDED.every(r => PRIORITIES.includes(r.priority) && r.priority !== 'mandatory'), 'priorities');
});

test('electric cars get no engine-oil items, and their own intervals', () => {
  const n = names('electric');
  for (const x of ['Oil change', 'Spark plugs', 'Timing belt', 'Serpentine belt', 'Engine air filter', 'Transmission fluid', 'Fuel filter', 'DEF (diesel exhaust fluid)'])
    ok(!n.includes(x), x + ' should not be offered');
  eq(rec('Tire rotation', 'electric').everyMiles, 6000);
  eq(rec('Brake pads', 'electric').everyMiles, 70000);
  eq(rec('Tires', 'electric').everyMiles, 40000);
  const c = rec('Coolant flush', 'electric');
  eq([c.everyMiles, c.everyMonths], [120000, 96]);
  ok(!('electric' in c) && !('for' in c), 'resolved entries carry no override keys');
});

test('hybrid brakes last longer; diesel adds fuel filter and DEF and a pricier oil change', () => {
  eq(rec('Brake pads', 'hybrid').everyMiles, 70000);
  ok(names('diesel').includes('Fuel filter') && names('diesel').includes('DEF (diesel exhaust fluid)'), 'diesel items');
  const oil = rec('Oil change', 'diesel');
  eq([oil.everyMiles, oil.cost], [7500, 120]);
});

test('gas omits diesel-only items', () => {
  ok(!names('gas').includes('Fuel filter') && !names('gas').includes('DEF (diesel exhaust fluid)'), 'no diesel items');
  eq(rec('Oil change').cost, 70);
});

test('typicalCost finds an item by name or alias', () => {
  eq(S.typicalCost('brakes'), 250);
  eq(S.typicalCost('Oil change', 'diesel'), 120);
  eq(S.typicalCost('battery'), 200);
  eq(S.typicalCost('Spaceship'), null);
});

test('a new car has oil change on the schedule and the rest offered', () => {
  const c = car();
  ok(S.onSchedule(c, rec('Oil change')), 'oil is on');
  eq(S.notOnSchedule(c).length, names('gas').length - 1);
  eq(S.notOnSchedule(car('electric')).length, names('electric').length);
});

test('addItem with nothing entered adds the service only, with addedAt = today', () => {
  const c = S.addItem(car(), rec('Brake pads'), opts());
  const s = c.services.find(x => x.item === 'Brake pads');
  eq([s.priority, s.everyMiles, s.everyMonths, s.estimate, s.include, s.addedAt], ['safety', 50000, null, 250, true, TODAY]);
  eq(c.entries.length, 0);
  eq(S.addItem(c, rec('Brake pads'), opts()).services.filter(x => x.item === 'Brake pads').length, 1);
});

test('addItem with a date or odometer also logs the last-done entry', () => {
  let c = S.addItem(car(), rec('Brake fluid'), opts({ lastDate: '2025-06-01', estimate: 120 }));
  const s = c.services.find(x => x.item === 'Brake fluid');
  const e = c.entries.find(x => x.serviceId === s.id);
  eq([e.kind, e.date, e.amount, e.notes, e.odometer], ['maintenance', '2025-06-01', 0, 'Last done, entered when added', undefined]);
  c = S.addItem(car(), rec('Tires'), opts({ lastOdo: 62000 }));
  const t = c.entries.find(x => x.item === 'Tires');
  eq([t.date, t.odometer], [TODAY, 62000]);
});

test('removed services are offered again; older "Brakes" counts as Brake pads', () => {
  let c = S.addItem(car(), rec('Tire rotation'), opts());
  const id = c.services.find(x => x.item === 'Tire rotation').id;
  c = { ...c, services: remove(c.services, id, NOW) };
  ok(S.notOnSchedule(c).some(r => r.item === 'Tire rotation'), 'offered again after removal');
  c.services.push({ id: 'b', item: 'Brakes', priority: 'safety', everyMiles: 100000 });
  ok(S.onSchedule(c, rec('Brake pads')), 'alias matches');
});

test('recommended oil change matches the new-car default: 10,000 mi / 12 months (diesel 7,500)', () => {
  const gas = S.recommendedFor('gas').find(r => r.item === 'Oil change');
  const def = DEFAULT_SERVICES.find(s => s.item === 'Oil change');
  eq([gas.everyMiles, gas.everyMonths], [10000, 12]);
  eq([def.everyMiles, def.everyMonths], [10000, 12]);
  eq(S.recommendedFor('diesel').find(r => r.item === 'Oil change').everyMiles, 7500);
});
