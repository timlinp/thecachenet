import { test, eq, ok, throws } from './harness.js';
import {
  uid, safeName, newCar, newEntry, upsert, remove, live,
  carToFiles, filesToCars, folderFor, MONTHLY_KINDS, MAINT_KINDS,
} from '../js/model.js';

const NOW = '2026-12-09T15:00:00.000Z';
const car = () => newCar({ name: 'Daily Driver', model: 'Civic', by: 'Pat', now: NOW });

test('uid is random and long enough', () => {
  const a = uid(), b = uid();
  ok(a.length >= 12, 'length'); ok(a !== b, 'unique');
});

test('safeName replaces unsafe characters and trims spaces/dots', () => {
  eq(safeName('My/Car: "1"? '), 'My-Car- -1--');
  eq(safeName('..Truck..'), 'Truck');
});

test('kind lists match spec', () => {
  eq(MONTHLY_KINDS, ['fuel', 'insurance', 'subscription', 'other']);
  eq(MAINT_KINDS, ['maintenance', 'registration', 'tags', 'inspection', 'emissions', 'deferred']);
});

test('newCar has default services and car fields', () => {
  const c = car();
  eq(c.units, 'us'); eq(c.currency, 'USD'); eq(c.drivers, ['Pat']);
  eq(c.services.map(s => [s.item, s.everyMiles, s.everyMonths, s.priority, s.include]), [
    ['Oil change', 10000, 12, 'needed', true],
    ['Timing belt', 50000, null, 'needed', true],
    ['Brakes', 100000, null, 'safety', true],
  ]);
  ok(c.services.every(s => s.id), 'service ids');
});

test('newEntry rejects unknown kinds', () => {
  throws(() => newEntry('bogus', {}, 'Pat', NOW));
});

test('upsert replaces by id and remove leaves a tombstone', () => {
  let list = [];
  const e = newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW);
  list = upsert(list, e, NOW);
  list = upsert(list, { ...e, amount: 45 }, '2026-12-09T16:00:00.000Z');
  eq(list.length, 1); eq(list[0].amount, 45);
  list = remove(list, e.id, '2026-12-09T17:00:00.000Z');
  eq(list[0].deleted, true); eq(list[0].date, '2026-12-03');
  eq(live(list).length, 0);
});

test('carToFiles routes entries to month and maintenance files', () => {
  const c = car();
  c.entries.push(newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW));
  c.entries.push(newEntry('maintenance', { date: '2026-06-01', item: 'Oil change', amount: 45 }, 'Pat', NOW));
  const files = carToFiles(c);
  const m = files['Daily Driver/Daily Driver_2026-12.json'];
  ok(m, 'month file'); eq(m.entries.length, 1); eq(m.month, '2026-12');
  const mt = files['Daily Driver/Daily Driver_Maintenance.json'];
  eq(mt.entries.length, 1); eq(mt.entries[0].item, 'Oil change');
  const cf = files['Daily Driver/Daily Driver_Car.json'];
  eq([cf.format, cf.version, cf.carId], ['thecache.vehicle', 2, c.carId]);
  ok(Array.isArray(cf.services) && Array.isArray(cf.bills) && Array.isArray(cf.drivers), 'car arrays');
  eq(cf.entries, undefined);
  ok(Object.values(files).every(f => f.format === 'thecache.vehicle' && f.version === 2 && f.carId === c.carId), 'common fields');
});

test('files round-trip back to the same car, tombstones included', () => {
  const c = car();
  const a = newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW);
  const b = newEntry('deferred', { date: '2026-12-01', item: 'AC', estimate: 1200 }, 'Pat', NOW);
  c.entries = remove(upsert(upsert([], a, NOW), b, NOW), a.id, NOW);
  const back = filesToCars(carToFiles(c));
  eq(back.length, 1);
  const sort = l => l.slice().sort((x, y) => (x.date + x.id).localeCompare(y.date + y.id));
  eq(back[0], { ...c, entries: sort(c.entries) });
});

test('filesToCars ignores foreign files', () => {
  eq(filesToCars({ 'x/y.json': { format: 'other', carId: 'z' } }), []);
});

test('folderFor gives colliding names distinct folders', () => {
  const b = newCar({ name: 'A/B', model: '', by: 'Pat', now: NOW });
  const f = folderFor(b, new Set(['A-B']));
  ok(f !== 'A-B', 'distinct'); eq(f, `A-B (${b.carId.slice(0, 4)})`);
  eq(folderFor(b, new Set()), 'A-B');
});
