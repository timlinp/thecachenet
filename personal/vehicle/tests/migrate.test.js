import { test, eq, ok } from './harness.js';
import { migrateV1 } from '../js/migrate.js';

const NOW = '2026-12-09T15:00:00.000Z';
const old = {
  active: 'v1',
  vehicles: [{
    id: 'v1', name: 'Truck', model: 'F-150', shared: true,
    rem: { oilMiles: '5000', oilLast: '80000', oilDate: '2026-06-01', oilMonths: '6', reg: '2027-03-01', inspect: '2027-04-10' },
    entries: [
      { id: 'a', kind: 'Fuel', date: '2026-11-01', amount: 40, driver: 'Driver 1', notes: '', gallons: 12, miles: 300, odo: 84000 },
      { id: 'b', kind: 'Insurance', date: '2026-11-15', amount: 48, policyTotal: 96, split: 2, driver: 'Unassigned', notes: '' },
      { id: 'c', kind: 'Maintenance', date: '2026-10-01', amount: 120, driver: 'Driver 2', notes: 'Brake pads', odo: 0 },
      { id: 'd', kind: 'Registration', date: '2026-03-01', amount: 85, driver: 'Unassigned', notes: '' },
      { id: 'e', kind: 'Inspection', date: '2026-04-10', amount: 30, driver: 'Unassigned', notes: '' },
      { id: 'f', kind: 'Subscription', date: '2026-11-20', amount: 10, driver: 'Unassigned', notes: 'Satellite radio' },
      { id: 'g', kind: 'Other', date: '2026-11-21', amount: 5, driver: 'Other', notes: 'Car wash' },
      { id: 'h', kind: 'Deferred repair', date: '2026-11-22', amount: 1200, driver: 'Unassigned', notes: 'AC' },
    ],
  }],
};

test('empty v1 state migrates to nothing', () => eq(migrateV1({ vehicles: [] }, 'Pat', NOW), []));

test('v1 vehicle maps to a v2 car with every entry kind', () => {
  const [car] = migrateV1(old, 'Pat', NOW);
  eq([car.name, car.model], ['Truck', 'F-150']);
  const k = kind => car.entries.filter(e => e.kind === kind);
  const fuel = k('fuel')[0];
  eq([fuel.amount, fuel.gallons, fuel.odometer, fuel.full, fuel.by], [40, 12, 84000, true, 'Driver 1']);
  const ins = k('insurance')[0];
  eq([ins.amount, ins.policyAmount, ins.carsOnPolicy, ins.by], [48, 96, 2, 'Pat']);
  const m = k('maintenance').find(e => e.notes === 'Brake pads');
  eq([m.priority, m.item, m.odometer], ['needed', 'Brake pads', undefined]);
  eq(k('registration').length, 1); eq(k('inspection').length, 1);
  eq(k('subscription')[0].item, 'Satellite radio'); eq(k('other')[0].by, 'Other');
  const d = k('deferred')[0];
  eq([d.estimate, d.status, d.targetDate, d.item], [1200, 'open', undefined, 'AC']);
});

test('v1 reminders become bills, oil intervals and a last-done entry', () => {
  const [car] = migrateV1(old, 'Pat', NOW);
  eq(car.bills.map(b => [b.kind, b.repeat, b.nextDue, b.amount]), [
    ['registration', 'yearly', '2027-03-01', 0], ['inspection', 'yearly', '2027-04-10', 0]]);
  const oil = car.services.find(s => s.item === 'Oil change');
  eq([oil.everyMiles, oil.everyMonths], [5000, 6]);
  const last = car.entries.find(e => e.serviceId === oil.id);
  eq([last.kind, last.date, last.odometer, last.amount], ['maintenance', '2026-06-01', 80000, 0]);
});

test('migrated ids are unique', () => {
  const [car] = migrateV1(old, 'Pat', NOW);
  const ids = [...car.entries, ...car.bills, ...car.services].map(x => x.id);
  ok(new Set(ids).size === ids.length, 'unique ids');
  ok(!ids.includes('a'), 'fresh ids, not v1 ids');
});
