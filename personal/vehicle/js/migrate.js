// Converts the old single-page tracker's browser data (thecache.vehicle.v1) into v2 cars.
import { newCar, newEntry, uid } from './model.js';

const KIND = { Fuel: 'fuel', Insurance: 'insurance', Maintenance: 'maintenance', Registration: 'registration',
  Inspection: 'inspection', Subscription: 'subscription', Other: 'other', 'Deferred repair': 'deferred' };
const num = v => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

export function migrateV1(oldState, by, now) {
  return (oldState?.vehicles || []).map(v => {
    const car = newCar({ name: v.name || "Car", model: v.model || "", by, now });
    const stable = String(v.id ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 24);
    if (stable) car.carId = "v1" + stable;
    for (const e of v.entries || []) {
      const kind = KIND[e.kind];
      if (!kind) continue;
      const who = e.driver && e.driver !== 'Unassigned' ? e.driver : by;
      const f = { date: e.date };
      if (e.notes) f.notes = e.notes;
      const amount = Number(e.amount) || 0;
      if (kind === 'fuel') Object.assign(f, { amount, gallons: Number(e.gallons) || 0, full: true, ...(e.odo > 0 ? { odometer: Number(e.odo) } : {}) });
      else if (kind === 'insurance') Object.assign(f, { amount, policyAmount: num(e.policyTotal) ?? amount, carsOnPolicy: Number(e.split) || 1 });
      else if (kind === 'maintenance') Object.assign(f, { amount, priority: 'needed', item: e.notes || 'other' });
      else if (kind === 'deferred') Object.assign(f, { estimate: amount, status: 'open', priority: 'needed', item: e.notes || 'Repair' });
      else if (kind === 'subscription' || kind === 'other') Object.assign(f, { amount, item: e.notes || kind });
      else Object.assign(f, { amount });
      car.entries.push(newEntry(kind, f, who, now));
      if (who && !car.drivers.includes(who)) car.drivers.push(who);
    }
    const r = v.rem || {};
    for (const [key, kind] of [['reg', 'registration'], ['inspect', 'inspection']])
      if (r[key]) car.bills.push({ id: uid(), kind, label: kind[0].toUpperCase() + kind.slice(1), amount: 0, repeat: 'yearly', nextDue: r[key], include: true, updatedAt: now });
    const oil = car.services.find(s => s.item === 'Oil change');
    if (num(r.oilMiles)) oil.everyMiles = num(r.oilMiles);
    if (num(r.oilMonths)) oil.everyMonths = num(r.oilMonths);
    if (r.oilDate || num(r.oilLast)) {
      car.entries.push(newEntry('maintenance', { date: r.oilDate || now.slice(0, 10), item: 'Oil change', serviceId: oil.id, priority: 'needed', amount: 0,
        ...(num(r.oilLast) ? { odometer: num(r.oilLast) } : {}), notes: 'Imported from the old tracker' }, by, now));
    }
    return car;
  });
}
