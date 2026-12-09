// Storage adapter + repository. Web keeps each "file" as a localStorage key named by its path;
// Phase B swaps in a Capacitor Filesystem backend with the same list/read/write/remove interface.
import { carToFiles, filesToCars, folderFor } from './model.js';
import { migrateV1 } from './migrate.js';

const FILE_PREFIX = 'thecache.vt2:';
const META_PREFIX = 'thecache.vt2.';

export function webBackend(ls = globalThis.localStorage) {
  return {
    list() {
      const out = [];
      for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(FILE_PREFIX)) out.push(k.slice(FILE_PREFIX.length)); }
      return out.sort();
    },
    read: path => ls.getItem(FILE_PREFIX + path),
    write: (path, text) => ls.setItem(FILE_PREFIX + path, text),
    remove: path => ls.removeItem(FILE_PREFIX + path),
    getMeta: key => ls.getItem(META_PREFIX + key),
    setMeta: (key, text) => ls.setItem(META_PREFIX + key, text),
  };
}

const storageError = e => (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''))
  ? 'Storage is full, so this change was not saved. Download a backup from Your data, then delete old entries or cars.'
  : `Could not save to this browser's storage (${e?.message || e}). Your changes are kept until you close the page; download a backup from Your data.`);

export function createRepo(backend) {
  function readAll() {
    const files = {};
    for (const p of backend.list()) {
      try { files[p] = JSON.parse(backend.read(p)); } catch { /* unreadable file: skip, still listed in files() */ }
    }
    return files;
  }
  function pathsByCar(files = readAll()) {
    const map = new Map();
    for (const [p, f] of Object.entries(files)) if (f && typeof f.carId === 'string') (map.get(f.carId) ?? map.set(f.carId, []).get(f.carId)).push(p);
    return map;
  }
  const folderOfPath = p => p.split('/')[0];
  function folderOf(carId) {
    const paths = pathsByCar().get(carId) || [];
    const carFile = paths.find(p => p.endsWith('_Car.json')) || paths[0];
    return carFile ? folderOfPath(carFile) : null;
  }
  return {
    loadAll: () => filesToCars(readAll()),
    folderOf,
    saveCar(car) {
      try {
        const byCar = pathsByCar();
        const mine = byCar.get(car.carId) || [];
        const taken = new Set();
        for (const [id, ps] of byCar) if (id !== car.carId) ps.forEach(p => taken.add(folderOfPath(p)));
        const folder = folderFor(car, taken);
        const files = carToFiles(car, folder);
        for (const [p, f] of Object.entries(files)) backend.write(p, JSON.stringify(f, null, 2));
        for (const p of mine) if (!(p in files)) backend.remove(p);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: storageError(e) };
      }
    },
    deleteCar(carId) { for (const p of pathsByCar().get(carId) || []) backend.remove(p); },
    files: () => backend.list().map(path => { const text = backend.read(path) ?? ''; return { path, size: text.length, text }; }),
    device: {
      get() { try { return { nickname: '', lastCarId: null, dismissed: {}, ...JSON.parse(backend.getMeta('device') || '{}') }; } catch { return { nickname: '', lastCarId: null, dismissed: {} }; } },
      set(patch) { try { backend.setMeta('device', JSON.stringify({ ...this.get(), ...patch })); return true; } catch { return false; } },
    },
  };
}

export function migrateIfNeeded(repo, ls, by, now) {
  const raw = ls.getItem('thecache.vehicle.v1');
  if (!raw || ls.getItem(META_PREFIX + 'migrated')) return 0;
  let old;
  try { old = JSON.parse(raw); } catch { return 0; }
  const cars = migrateV1(old, by, now);
  for (const c of cars) if (!repo.saveCar(c).ok) return 0;
  ls.setItem(META_PREFIX + 'migrated', now);
  return cars.length;
}
