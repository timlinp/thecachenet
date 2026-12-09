// Recommended maintenance schedules: typical intervals and costs, filtered by engine type, that
// people add to a car's schedule with one tap and then adjust. Nothing here is forced on a car;
// the owner's manual always wins. Engine keys (gas, diesel, hybrid, electric) hold overrides.
import { live, upsert, uid, newEntry, powertrainOf } from './model.js';

const ALL = ['gas', 'diesel', 'hybrid', 'electric'];
const ENGINE = ['gas', 'diesel', 'hybrid'];

export const RECOMMENDED = [
  { item: 'Brake pads', priority: 'safety', everyMiles: 50000, everyMonths: null, cost: 250, for: ALL, aka: ['brakes'], hybrid: { everyMiles: 70000 }, electric: { everyMiles: 70000 },
    why: 'Check at every tire rotation; replace when worn. Regenerative braking makes them last longer on hybrids and EVs.' },
  { item: 'Brake fluid', priority: 'safety', everyMiles: 30000, everyMonths: 24, cost: 120, for: ALL, why: 'Absorbs water over time, which weakens braking.' },
  { item: 'Tire rotation', priority: 'safety', everyMiles: 7500, everyMonths: 6, cost: 30, for: ALL, electric: { everyMiles: 6000 }, why: 'Even wear keeps grip and makes tires last.' },
  { item: 'Tires', priority: 'safety', everyMiles: 50000, everyMonths: 72, cost: 700, for: ALL, electric: { everyMiles: 40000 }, why: 'Replace at 2/32" tread or about six years old.' },
  { item: 'Wiper blades', priority: 'safety', everyMiles: null, everyMonths: 12, cost: 40, for: ALL, why: 'Streaking blades cut visibility in rain.' },
  { item: 'Battery (12-volt)', priority: 'safety', everyMiles: null, everyMonths: 48, cost: 200, for: ALL, aka: ['battery'], why: 'Most last 3–5 years; a test is usually free.' },
  { item: 'Oil change', priority: 'needed', everyMiles: 10000, everyMonths: 12, cost: 70, for: ENGINE, diesel: { everyMiles: 7500, cost: 120 },
    why: 'Most cars on synthetic oil. Older cars, short trips, towing or dusty roads: every 5,000 mi. See the manual.' },
  { item: 'Engine air filter', priority: 'needed', everyMiles: 15000, everyMonths: 24, cost: 40, for: ENGINE, why: 'Cheap and quick; sooner on dusty roads.' },
  { item: 'Coolant flush', priority: 'needed', everyMiles: 60000, everyMonths: 60, cost: 150, for: ALL, electric: { everyMiles: 120000, everyMonths: 96 }, why: 'Old coolant corrodes the radiator, pump or battery cooling.' },
  { item: 'Transmission fluid', priority: 'needed', everyMiles: 60000, everyMonths: null, cost: 200, for: ENGINE, why: 'Fresh fluid helps an automatic last.' },
  { item: 'Spark plugs', priority: 'needed', everyMiles: 100000, everyMonths: null, cost: 250, for: ['gas', 'hybrid'], why: 'Older cars may need them at 30,000 mi.' },
  { item: 'Timing belt', priority: 'needed', everyMiles: 100000, everyMonths: 84, cost: 800, for: ENGINE, why: 'Only if the engine has a belt, not a chain. A broken belt can wreck the engine.' },
  { item: 'Serpentine belt', priority: 'needed', everyMiles: 60000, everyMonths: 60, cost: 150, for: ENGINE, why: 'Runs the alternator and water pump.' },
  { item: 'Fuel filter', priority: 'needed', everyMiles: 20000, everyMonths: 24, cost: 150, for: ['diesel'], why: 'Diesel injectors are sensitive to dirty fuel.' },
  { item: 'DEF (diesel exhaust fluid)', priority: 'needed', everyMiles: 7500, everyMonths: null, cost: 30, for: ['diesel'], aka: ['def'], why: 'The truck limits power if the tank runs dry.' },
  { item: 'Cabin air filter', priority: 'comfort', everyMiles: 15000, everyMonths: 12, cost: 40, for: ALL, why: 'Keeps the air inside clean.' },
  { item: 'AC service', priority: 'comfort', everyMiles: null, everyMonths: 24, cost: 150, for: ALL, why: 'Recharge and check before summer.' },
  { item: 'Wash & wax', priority: 'comfort', everyMiles: null, everyMonths: 6, cost: 60, for: ALL, why: 'Protects the paint from rust and sun.' },
];

// The catalog for one engine type, overrides applied and engine keys stripped.
export function recommendedFor(powertrain) {
  return RECOMMENDED.filter(r => r.for.includes(powertrain)).map(r => {
    const { for: _f, gas, diesel, hybrid, electric, ...base } = r;
    return { ...base, ...({ gas, diesel, hybrid, electric }[powertrain] || {}) };
  });
}

const norm = s => String(s ?? '').trim().toLowerCase();
const names = r => [r.item, ...(r.aka || [])].map(norm);

// The live service on this car that covers a recommendation (same name, or a known alias), if any.
export const onSchedule = (car, rec) => live(car.services || []).find(s => names(rec).includes(norm(s.item))) || null;

export const notOnSchedule = car => recommendedFor(powertrainOf(car)).filter(r => !onSchedule(car, r));

export function typicalCost(itemName, powertrain = 'gas') {
  const n = norm(itemName);
  const r = recommendedFor(powertrain).find(x => names(x).includes(n)) || recommendedFor('gas').find(x => names(x).includes(n));
  return r ? r.cost : null;
}

// Add a recommendation to the car. Last-done date/odometer are optional; given either, a past
// maintenance entry is logged so the item gets a due date.
export function addItem(car, rec, { lastDate = '', lastOdo = null, estimate, today, now, by }) {
  if (onSchedule(car, rec)) return car;
  const { item, priority, everyMiles, everyMonths } = rec;
  const service = { id: uid(), item, priority, everyMiles, everyMonths, estimate: estimate ?? rec.cost ?? null, include: true, addedAt: today };
  const next = { ...car, services: upsert(car.services, service, now) };
  if (lastDate || Number(lastOdo) > 0) {
    next.entries = [...next.entries, newEntry('maintenance', { date: lastDate || today, item, serviceId: service.id, priority, amount: 0,
      ...(Number(lastOdo) > 0 ? { odometer: Number(lastOdo) } : {}), notes: 'Last done, entered when added' }, by, now)];
  }
  return next;
}
