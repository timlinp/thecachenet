import { test, eq, ok } from './harness.js';
import { newCar, newEntry } from '../js/model.js';
import { webBackend, createRepo, migrateIfNeeded } from '../js/storage.js';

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
