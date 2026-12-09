import { test, eq, ok } from './harness.js';
import { parseImport, LEGACY_STAMP } from '../js/share.js';
import { migrateV1, alignToLocal } from '../js/migrate.js';
import { mergeCars, live } from '../js/model.js';
import { carLine, renderImportRecord } from '../js/importlog.js';
import { CHANGELOG, APP_VERSION } from '../js/version.js';

const NOW = '2026-12-09T15:00:00.000Z';
// Same shape as a vehicle-cost-data.json downloaded from the old tracker.
const OLD = JSON.stringify({
  vehicles: [{
    id: 'abc123', name: 'Daily', model: 'Wagon', shared: false,
    entries: [
      { id: 'e1', kind: 'Fuel', date: '2026-12-09', amount: 50, policyTotal: null, split: 1, driver: 'Unassigned', notes: '', gallons: 15.25, miles: 249.9, odo: 0 },
      { id: 'e2', kind: 'Deferred repair', date: '2026-12-01', amount: 1200, policyTotal: null, split: 1, driver: 'Unassigned', notes: 'AC/Repair', gallons: 0, miles: 0, odo: 0 },
      { id: 'e3', kind: 'Teleport', date: '2026-12-02', amount: 9 },
    ],
    rem: { oilMiles: '5000', oilLast: '', oilDate: '2026-12-01', oilMonths: '6', reg: '2026-12-01', inspect: '2026-12-01' },
  }],
  active: 'abc123',
});

test('old tracker log file imports, keeping miles per tank and listing skipped lines', () => {
  const r = parseImport(OLD, { by: 'Pat', today: '2026-12-09' });
  eq(r.format, 'old');
  const [car] = r.cars;
  eq([car.carId, car.name, car.model], ['v1abc123', 'Daily', 'Wagon']);
  const fuel = car.entries.find(e => e.kind === 'fuel');
  eq([fuel.amount, fuel.gallons, fuel.tripMiles, fuel.odometer], [50, 15.25, 249.9, undefined]);
  ok(fuel.notes.includes('249.9 mi'), 'miles in notes');
  eq(car.entries.find(e => e.kind === 'deferred').estimate, 1200);
  eq(r.skipped.length, 1); ok(r.skipped[0].includes('Teleport'), r.skipped[0]);
  ok(car.entries.every(e => e.updatedAt === LEGACY_STAMP), 'stamped old so local edits win');
});

test('importing the same old file twice adds nothing the second time', () => {
  const [a] = parseImport(OLD).cars, [b] = parseImport(OLD).cars;
  eq(b.entries.map(e => e.id), a.entries.map(e => e.id));
  eq(b.services.map(s => s.id), a.services.map(s => s.id));
  const once = mergeCars(a, a);
  eq(mergeCars(once, b), once);
});

test('old file merged over data migrated earlier (different ids) does not double it', () => {
  const [earlier] = migrateV1(JSON.parse(OLD), 'Pat', NOW);
  // Simulate the earlier automatic migration, which gave random ids.
  earlier.entries.forEach((e, i) => { e.id = 'rand' + i; });
  earlier.services.forEach((s, i) => { s.id = 'rs' + i; });
  earlier.bills.forEach((b, i) => { b.id = 'rb' + i; });
  earlier.entries.filter(e => e.serviceId).forEach(e => { e.serviceId = 'rs0'; });
  const [inc] = parseImport(OLD, { by: 'Pat' }).cars;
  const { car, dropped } = alignToLocal(earlier, inc);
  eq(dropped, inc.entries.length);
  const m = mergeCars(earlier, car);
  eq(live(m.entries).length, earlier.entries.length);
  eq(m.services.length, earlier.services.length);
  eq(m.bills.length, earlier.bills.length);
});

test('import log lines read clearly', () => {
  eq(carLine({ name: 'Daily', action: 'merged', into: 'Daily', added: 2, already: 1, lookalikes: 0 }), 'Daily: merged into Daily · 2 new entries · 1 already here');
  eq(carLine({ name: 'Van', action: 'added', added: 1 }), 'Van: added as a new car · 1 new entry');
  eq(carLine({ name: 'X', action: 'not imported' }), 'X: not imported (closed without choosing)');
  const el = renderImportRecord({ file: 'vehicle-cost-data.json', format: 'old', at: NOW, cars: [{ name: 'Daily', action: 'added', added: 3 }], skipped: ['a'], noOdometer: true });
  ok(el.textContent.includes('Old tracker log') && el.textContent.includes('MPG'), el.textContent);
});

test('version journal: newest entry first and matches APP_VERSION', () => {
  eq(APP_VERSION, CHANGELOG[0].version);
  const n = v => v.split('.').map(Number);
  for (let i = 1; i < CHANGELOG.length; i++) {
    const [a, b] = [n(CHANGELOG[i - 1].version), n(CHANGELOG[i].version)];
    ok(a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2]))), `${CHANGELOG[i - 1].version} after ${CHANGELOG[i].version}`);
    ok(CHANGELOG[i - 1].date >= CHANGELOG[i].date, 'dates newest first');
  }
  ok(CHANGELOG.every(v => /^\d{4}-\d{2}-\d{2}$/.test(v.date) && v.changes.length), 'each has a date and changes');
});
