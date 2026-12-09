// Vehicle Cost Tracker data model: cars, entries, and the per-car JSON file layout.
export const FORMAT = 'thecache.vehicle';
export const VERSION = 2;
export const MONTHLY_KINDS = ['fuel', 'insurance', 'subscription', 'other'];
export const MAINT_KINDS = ['maintenance', 'registration', 'tags', 'inspection', 'emissions', 'deferred'];
export const PRIORITIES = ['mandatory', 'safety', 'needed', 'comfort'];
export const DEFAULT_SERVICES = [
  { item: 'Oil change', priority: 'needed', everyMiles: 10000, everyMonths: 12, estimate: null },
  { item: 'Timing belt', priority: 'needed', everyMiles: 50000, everyMonths: null, estimate: null },
  { item: 'Brakes', priority: 'safety', everyMiles: 100000, everyMonths: null, estimate: null },
];
const CAR_FIELDS = ['carId', 'name', 'model', 'nameUpdatedAt', 'drivers', 'units', 'currency', 'services', 'bills'];

export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

export function safeName(name) {
  const s = String(name ?? '').replace(/[\\/:*?"<>|]/g, '-').replace(/^[\s.]+|[\s.]+$/g, '');
  return s || 'Car';
}

export function newCar({ name, model = '', by, now }) {
  return {
    carId: uid(), name: String(name).trim(), model: String(model ?? '').trim(), nameUpdatedAt: now,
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
    if (!cars.has(id)) cars.set(id, { carId: id, name: 'Imported car', model: '', nameUpdatedAt: '', drivers: [], units: 'us', currency: 'USD', services: [], bills: [], entries: [] });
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
    if (e.deleted || !e.billId || !e.forDue) continue;
    const k = e.billId + '|' + e.forDue, cur = best.get(k);
    if (!cur || (e.updatedAt + e.id) > (cur.updatedAt + cur.id)) best.set(k, e);
  }
  entries = entries.filter(e => e.deleted || !e.billId || !e.forDue || best.get(e.billId + '|' + e.forDue) === e);
  return {
    ...local,
    name: renamed ? incoming.name : local.name,
    model: renamed ? incoming.model : local.model,
    nameUpdatedAt: renamed ? incoming.nameUpdatedAt : local.nameUpdatedAt,
    drivers: [...new Set([...(local.drivers || []), ...(incoming.drivers || [])])],
    services: unionById(local.services, incoming.services),
    bills,
    entries: sortEntries(entries),
  };
}
