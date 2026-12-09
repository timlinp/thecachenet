import { test, eq, ok } from './harness.js';
import { newCar, newEntry } from '../js/model.js';
import { webBackend, createRepo, migrateIfNeeded, pickStorage } from '../js/storage.js';

const NOW = '2026-12-09T15:00:00.000Z';
function fakeLS({ failWrites = false } = {}) {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (failWrites) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    _map: m,
  };
}
const repoWith = ls => createRepo(webBackend(ls));

test('save then loadAll round-trips a car', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const car = newCar({ name: 'Daily Driver', by: 'Pat', now: NOW });
  car.entries.push(newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW));
  eq(repo.saveCar(car).ok, true);
  const [back] = repoWith(ls).loadAll();
  eq(back, car);
  ok(ls.getItem('thecache.vt2:Daily Driver/Daily Driver_2026-12.json'), 'file key');
  eq(repo.folderOf(car.carId), 'Daily Driver');
});

test('renaming a car moves its files', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const car = newCar({ name: 'Old', by: 'Pat', now: NOW });
  car.entries.push(newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW));
  repo.saveCar(car);
  repo.saveCar({ ...car, name: 'New' });
  const keys = [...ls._map.keys()];
  ok(!keys.some(k => k.startsWith('thecache.vt2:Old/')), 'no old keys: ' + keys.join(', '));
  ok(keys.includes('thecache.vt2:New/New_2026-12.json'), 'new month file');
});

test('stale month files are removed when entries move', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const car = newCar({ name: 'C', by: 'Pat', now: NOW });
  const e = newEntry('fuel', { date: '2026-11-03', amount: 40 }, 'Pat', NOW);
  car.entries.push(e); repo.saveCar(car);
  car.entries = [{ ...e, date: '2026-12-03' }]; repo.saveCar(car);
  eq(repo.files().map(f => f.path).filter(p => p.includes('2026-11')), []);
});

test('cars whose names sanitize alike both survive', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const a = newCar({ name: 'A-B', by: 'Pat', now: NOW }), b = newCar({ name: 'A/B', by: 'Pat', now: NOW });
  repo.saveCar(a); repo.saveCar(b); repo.saveCar(a);
  const names = repoWith(ls).loadAll().map(c => c.name).sort();
  eq(names, ['A-B', 'A/B']);
});

test('storage full reports failure instead of throwing', () => {
  const repo = repoWith(fakeLS({ failWrites: true }));
  const r = repo.saveCar(newCar({ name: 'X', by: 'Pat', now: NOW }));
  eq(r.ok, false); ok(r.error && r.error.length > 5, 'message: ' + r.error);
});

test('device settings live outside car files', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  repo.device.set({ nickname: 'Pat' });
  eq(repoWith(ls).device.get().nickname, 'Pat');
  eq(repo.files(), []);
});

test('migrateIfNeeded runs once and keeps the v1 key', () => {
  const ls = fakeLS();
  const v1 = JSON.stringify({ vehicles: [{ id: 'v', name: 'Truck', entries: [], rem: {} }], active: 'v' });
  ls.setItem('thecache.vehicle.v1', v1);
  const repo = repoWith(ls);
  eq(migrateIfNeeded(repo, ls, 'Pat', NOW), 1);
  eq(migrateIfNeeded(repo, ls, 'Pat', NOW), 0);
  eq(ls.getItem('thecache.vehicle.v1'), v1);
  eq(repo.loadAll().map(c => c.name), ['Truck']);
});

test('FIX1: replaceAll keeps old data when the new data cannot be saved', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const old = newCar({ name: 'Old', by: 'Pat', now: NOW }); repo.saveCar(old);
  const failing = { ...ls, setItem: () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } };
  const r = createRepo(webBackend(failing)).replaceAll([newCar({ name: 'New', by: 'Pat', now: NOW })]);
  eq(r.ok, false);
  eq(repoWith(ls).loadAll().map(c => c.name), ['Old']);
  eq(repo.replaceAll([newCar({ name: 'New', by: 'Pat', now: NOW })]).ok, true);
  eq(repoWith(ls).loadAll().map(c => c.name), ['New']);
});

test('FIX4: relink saves the linked car before removing the old id', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const car = newCar({ name: 'Daily Driver', by: 'Pat', now: NOW });
  car.entries.push(newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW));
  repo.saveCar(car);
  eq(repo.relink(car.carId, { ...car, carId: 'wife01' }).ok, true);
  const cars = repoWith(ls).loadAll();
  eq(cars.map(c => [c.carId, c.entries.length]), [['wife01', 1]]);
  eq(repo.folderOf('wife01'), 'Daily Driver');
  const failing = { ...ls, setItem: () => { throw new Error('quota'); } };
  eq(createRepo(webBackend(failing)).relink('wife01', { ...car, carId: 'x2' }).ok, false);
  eq(repoWith(ls).loadAll().map(c => c.carId), ['wife01']);
});

test('FIX3: duplicate entries across files de-duplicate on load (newest wins)', () => {
  const ls = fakeLS(), repo = repoWith(ls);
  const car = newCar({ name: 'A', by: 'Pat', now: NOW });
  const e = newEntry('fuel', { date: '2026-12-03', amount: 40 }, 'Pat', NOW);
  car.entries.push(e); repo.saveCar(car);
  const stray = { format: 'thecache.vehicle', version: 2, carId: car.carId, month: '2026-12', entries: [{ ...e, amount: 99, updatedAt: '2026-12-10T00:00:00.000Z' }] };
  ls.setItem('thecache.vt2:Old/Old_2026-12.json', JSON.stringify(stray));
  const [back] = repoWith(ls).loadAll();
  eq(back.entries.map(x => x.amount), [99]);
});

test('FIX5: pickStorage keeps a full-but-readable storage, falls back only when blocked', () => {
  const full = fakeLS({ failWrites: true });
  eq(pickStorage(full).ok, true);
  const blocked = { get length() { throw new Error('SecurityError'); }, getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
  eq(pickStorage(blocked).ok, false);
});

test('FIX9: v1 migration is retry-safe and never throws', () => {
  const ls = fakeLS();
  ls.setItem('thecache.vehicle.v1', JSON.stringify({ vehicles: [{ id: 'v1', name: 'A', entries: [], rem: {} }, { id: 'v2', name: 'B', entries: [], rem: {} }] }));
  let writes = 0;
  const flaky = { ...ls, get length() { return ls.length; }, key: ls.key, getItem: ls.getItem, removeItem: ls.removeItem,
    setItem: (k, v) => { if (++writes > 3) throw new Error('quota'); ls.setItem(k, v); } };
  eq(migrateIfNeeded(createRepo(webBackend(flaky)), flaky, 'Pat', NOW), -1);
  eq(migrateIfNeeded(repoWith(ls), ls, 'Pat', NOW), 2);
  eq(repoWith(ls).loadAll().map(c => c.name).sort(), ['A', 'B']);
});
