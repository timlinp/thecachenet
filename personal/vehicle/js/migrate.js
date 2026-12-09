// Converts the old single-page tracker's data (thecache.vehicle.v1, also its downloaded
// vehicle-cost-data.json) into v2 cars. Ids are derived from the old ids, so bringing the same
// old data in twice merges instead of duplicating.
import { newCar, newEntry, uid } from './model.js';

const KIND = { Fuel: 'fuel', Insurance: 'insurance', Maintenance: 'maintenance', Registration: 'registration',
  Inspection: 'inspection', Subscription: 'subscription', Other: 'other', 'Deferred repair': 'deferred' };
const num = v => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const clean = v => String(v ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isV1 = o => !!o && typeof o === 'object' && Array.isArray(o.vehicles) && !o.format;

// skipped: optional array; gets one line per old entry that could not be brought over.
export function migrateV1(oldState, by, now, { skipped = [], today = now.slice(0, 10) } = {}) {
  return (oldState?.vehicles || []).map(v => {
    const car = newCar({ name: v.name || 'Car', model: v.model || '', by, now });
    const stable = clean(v.id);
    if (stable) {
      car.carId = 'v1' + stable;
      car.services.forEach((s, i) => { s.id = `v1s${i}${stable}`; });
    }
    const sid = (tag, fallback) => (stable && fallback ? `v1${tag}${fallback}` : uid());
    for (const e of v.entries || []) {
      const kind = KIND[e.kind];
      const label = `${car.name}: ${e.kind || 'entry'} on ${e.date || 'no date'}`;
      if (!kind) { skipped.push(`${label} (unknown kind)`); continue; }
      if (!DATE.test(String(e.date || ''))) { skipped.push(`${label} (missing or bad date)`); continue; }
      const who = e.driver && e.driver !== 'Unassigned' ? e.driver : by;
      const f = { date: e.date };
      if (e.notes) f.notes = e.notes;
      const amount = Number(e.amount) || 0;
      if (kind === 'fuel') {
        Object.assign(f, { amount, gallons: Number(e.gallons) || 0, full: true, ...(e.odo > 0 ? { odometer: Number(e.odo) } : {}) });
        if (e.miles > 0) { f.tripMiles = Number(e.miles); f.notes = [f.notes, `${f.tripMiles} mi on this tank`].filter(Boolean).join(' · '); }
      }
      else if (kind === 'insurance') Object.assign(f, { amount, policyAmount: num(e.policyTotal) ?? amount, carsOnPolicy: Number(e.split) || 1 });
      else if (kind === 'maintenance') Object.assign(f, { amount, priority: 'needed', item: e.notes || 'other' });
      else if (kind === 'deferred') Object.assign(f, { estimate: amount, status: 'open', priority: 'needed', item: e.notes || 'Repair' });
      else if (kind === 'subscription' || kind === 'other') Object.assign(f, { amount, item: e.notes || kind });
      else Object.assign(f, { amount });
      const entry = newEntry(kind, f, who, now);
      entry.id = sid('e', clean(e.id) && stable + clean(e.id));
      car.entries.push(entry);
      if (who && !car.drivers.includes(who)) car.drivers.push(who);
    }
    const r = v.rem || {};
    for (const [key, kind] of [['reg', 'registration'], ['inspect', 'inspection']])
      if (r[key]) car.bills.push({ id: sid(key, stable), kind, label: kind[0].toUpperCase() + kind.slice(1), amount: 0, repeat: 'yearly', nextDue: r[key], include: true, updatedAt: now });
    const oil = car.services.find(s => s.item === 'Oil change');
    if (num(r.oilMiles)) oil.everyMiles = num(r.oilMiles);
    if (num(r.oilMonths)) oil.everyMonths = num(r.oilMonths);
    if (r.oilDate || num(r.oilLast)) {
      const done = newEntry('maintenance', { date: r.oilDate || today, item: 'Oil change', serviceId: oil.id, priority: 'needed', amount: 0,
        ...(num(r.oilLast) ? { odometer: num(r.oilLast) } : {}), notes: 'Imported from the old tracker' }, by, now);
      done.id = sid('oil', stable);
      car.entries.push(done);
    }
    return car;
  });
}

// Before merging an old-tracker import into a car already on this device: data brought over
// earlier (automatic migration) has different ids, so match services by name, bills by kind and
// due date, and skip entries that look the same, rather than doubling them.
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const sig = e => [e.kind, e.date, Number(e.amount) || 0, Number(e.estimate) || 0, Number(e.gallons) || 0, String(e.item ?? '').toLowerCase()].join('|');
export function alignToLocal(local, incoming) {
  const inc = structuredClone(incoming);
  const idMap = new Map();
  inc.services = inc.services.filter(s => {
    const m = local.services.find(x => !x.deleted && x.id !== s.id && same(x.item, s.item));
    if (m) idMap.set(s.id, m.id);
    return !m;
  });
  inc.bills = inc.bills.filter(b => !local.bills.some(x => !x.deleted && x.id !== b.id && x.kind === b.kind && x.nextDue === b.nextDue));
  const localIds = new Set(local.entries.map(e => e.id));
  const looks = new Map();
  for (const e of local.entries) if (!e.deleted) looks.set(sig(e), (looks.get(sig(e)) || 0) + 1);
  let dropped = 0;
  inc.entries = inc.entries.filter(e => {
    if (e.serviceId && idMap.has(e.serviceId)) e.serviceId = idMap.get(e.serviceId);
    if (localIds.has(e.id)) return true;
    const n = looks.get(sig(e)) || 0;
    if (n > 0) { looks.set(sig(e), n - 1); dropped++; return false; }
    return true;
  });
  return { car: inc, dropped };
}
