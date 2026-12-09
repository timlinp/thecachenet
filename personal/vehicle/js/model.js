// Vehicle Cost Tracker data model: cars, entries, and the per-car JSON file layout.
export const FORMAT = 'thecache.vehicle';
export const VERSION = 2;
// 'saving' = money set aside into savings jars; never counted as spending.
export const MONTHLY_KINDS = ['fuel', 'insurance', 'subscription', 'other', 'saving', 'carpayment'];
export const MAINT_KINDS = ['maintenance', 'registration', 'tags', 'inspection', 'emissions', 'deferred'];
export const PRIORITIES = ['mandatory', 'safety', 'needed', 'comfort'];
// A new car starts with just an oil change; everything else is added from the recommended
// schedules (schedules.js) or by hand, and anything can be removed.
export const DEFAULT_SERVICES = [
  { item: 'Oil change', priority: 'needed', everyMiles: 10000, everyMonths: 12, estimate: null },
];
export const POWERTRAINS = ['gas', 'diesel', 'hybrid', 'electric'];
export const POWERTRAIN_LABEL = { gas: 'Gas', diesel: 'Diesel', hybrid: 'Hybrid', electric: 'Electric' };
// Cars saved before 0.7.0 have no engine type: they count as gas.
export const powertrainOf = car => (POWERTRAINS.includes(car?.powertrain) ? car.powertrain : 'gas');
// Expected life of the car, for the life-span projection. Default 200,000–250,000 mi.
export const lifeOf = car => {
  const l = car?.lifeMiles, lo = Number(l?.low), hi = Number(l?.high);
  return lo > 0 && hi >= lo ? { low: lo, high: hi } : { low: 200000, high: 250000 };
};
const CAR_FIELDS = ['carId', 'name', 'model', 'powertrain', 'nameUpdatedAt', 'drivers', 'units', 'currency', 'services', 'bills', 'lifeMiles'];

export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

export function safeName(name) {
  const s = String(name ?? '').replace(/[\\/:*?"<>|]/g, '-').replace(/^[\s.]+|[\s.]+$/g, '');
  return s || 'Car';
}

export function newCar({ name, model = '', by, now, powertrain = 'gas' }) {
  return {
    carId: uid(), name: String(name).trim(), model: String(model ?? '').trim(), powertrain, nameUpdatedAt: now,
    drivers: by ? [by] : [], units: 'us', currency: 'USD',
    services: DEFAULT_SERVICES.map(s => ({ id: uid(), ...s, include: true, updatedAt: now })),
    bills: [], entries: [],
  };
}

export function newEntry(kind, fields, by, now) {
  if (!MONTHLY_KINDS.includes(kind) && !MAINT_KINDS.includes(kind)) throw new Error(`Unknown entry kind: ${kind}`);
  return { id: uid(), kind, date: fields.date, by, ...fields, updatedAt: now };
}

export function upsert(list, item, now) {
  const next = { ...item, updatedAt: now };
  const i = list.findIndex(x => x.id === item.id);
  return i < 0 ? [...list, next] : list.map((x, j) => (j === i ? next : x));
}

export function remove(list, id, now) {
  return list.map(x => (x.id === id ? { id, kind: x.kind, date: x.date, deleted: true, updatedAt: now } : x));
}

export const live = list => list.filter(x => !x.deleted);

const header = carId => ({ format: FORMAT, version: VERSION, carId });
const sortEntries = list => list.slice().sort((a, b) => ((a.date || '') + a.id).localeCompare((b.date || '') + b.id));

export function carToFiles(car, folder = safeName(car.name)) {
  const base = safeName(car.name);
  const files = {};
  const carFile = header(car.carId);
  for (const k of CAR_FIELDS.slice(1)) carFile[k] = car[k];
  files[`${folder}/${base}_Car.json`] = carFile;
  const maint = [], months = {};
  for (const e of sortEntries(car.entries)) {
    if (MAINT_KINDS.includes(e.kind)) maint.push(e);
    else (months[e.date.slice(0, 7)] ??= []).push(e);
  }
  for (const [m, entries] of Object.entries(months)) files[`${folder}/${base}_${m}.json`] = { ...header(car.carId), month: m, entries };
  files[`${folder}/${base}_Maintenance.json`] = { ...header(car.carId), entries: maint };
  return files;
}

export function filesToCars(files) {
  const cars = new Map();
  const get = id => {
    if (!cars.has(id)) cars.set(id, { carId: id, name: 'Imported car', model: '', powertrain: 'gas', nameUpdatedAt: '', drivers: [], units: 'us', currency: 'USD', services: [], bills: [], entries: [] });
    return cars.get(id);
  };
  for (const f of Object.values(files)) {
    if (!f || f.format !== FORMAT || typeof f.carId !== 'string') continue;
    const car = get(f.carId);
    if (Array.isArray(f.entries)) car.entries.push(...f.entries);
    else for (const k of CAR_FIELDS.slice(1)) if (f[k] !== undefined) car[k] = f[k];
  }
  const dedupe = list => { const m = new Map(); for (const e of list) { const x = m.get(e.id); if (!x || (e.updatedAt || "") > (x.updatedAt || "")) m.set(e.id, e); } return [...m.values()]; };
  return [...cars.values()].map(c => ({ ...c, entries: sortEntries(dedupe(c.entries)) }));
}

export function folderFor(car, takenFolders) {
  const base = safeName(car.name);
  return takenFolders.has(base) ? `${base} (${car.carId.slice(0, 4)})` : base;
}

// Merge another copy of the same car (from QR-linked phone or an imported file) into the local one.
const newer = (x, y) => ((y.updatedAt || '') > (x.updatedAt || '') ? y : x);
function unionById(local = [], incoming = [], patch) {
  const map = new Map(local.map(x => [x.id, x]));
  for (const y of incoming) {
    const x = map.get(y.id);
    map.set(y.id, x ? (patch ? patch(x, y, newer(x, y)) : newer(x, y)) : y);
  }
  return [...map.values()];
}
export function mergeCars(local, incoming) {
  const renamed = (incoming.nameUpdatedAt || '') > (local.nameUpdatedAt || '');
  const bills = unionById(local.bills, incoming.bills, (x, y, win) =>
    win.deleted || x.deleted || y.deleted ? win : { ...win, nextDue: [x.nextDue, y.nextDue].filter(Boolean).sort().at(-1) ?? win.nextDue });
  let entries = unionById(local.entries, incoming.entries);
  const best = new Map();
  for (const e of entries) {
    if (e.deleted || !e.billId || !e.forDue || e.partial) continue;
    const k = e.billId + '|' + e.forDue, cur = best.get(k);
    if (!cur || (e.updatedAt + e.id) > (cur.updatedAt + cur.id)) best.set(k, e);
  }
  // A full payment logged on two phones counts once; partial payments are each real money, so all stay.
  entries = entries.filter(e => e.deleted || !e.billId || !e.forDue || e.partial || best.get(e.billId + '|' + e.forDue) === e);
  return {
    ...local,
    name: renamed ? incoming.name : local.name,
    model: renamed ? incoming.model : local.model,
    powertrain: renamed ? incoming.powertrain ?? local.powertrain : local.powertrain,
    lifeMiles: renamed ? incoming.lifeMiles ?? local.lifeMiles : local.lifeMiles,
    nameUpdatedAt: renamed ? incoming.nameUpdatedAt : local.nameUpdatedAt,
    drivers: [...new Set([...(local.drivers || []), ...(incoming.drivers || [])])],
    services: unionById(local.services, incoming.services),
    bills,
    entries: sortEntries(entries),
  };
}
