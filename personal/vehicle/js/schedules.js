// Recommended maintenance schedules: general intervals people can add to a car's schedule with
// one tap, then edit. Nothing here is forced on a car; the owner's manual always wins.
import { live, upsert, uid } from './model.js';

export const RECOMMENDED = [
  { item: 'Brake pads', priority: 'safety', everyMiles: 50000, everyMonths: null, aka: ['brakes'], why: 'Check at every tire rotation; replace when worn.' },
  { item: 'Brake fluid', priority: 'safety', everyMiles: 30000, everyMonths: 24, why: 'Absorbs water over time, which weakens braking.' },
  { item: 'Tire rotation', priority: 'safety', everyMiles: 7500, everyMonths: 6, why: 'Even wear keeps grip and makes tires last.' },
  { item: 'Tires', priority: 'safety', everyMiles: 50000, everyMonths: 72, why: 'Replace at 2/32" tread or about six years old.' },
  { item: 'Wiper blades', priority: 'safety', everyMiles: null, everyMonths: 12, why: 'Streaking blades cut visibility in rain.' },
  { item: 'Battery', priority: 'safety', everyMiles: null, everyMonths: 48, why: 'Most last 3–5 years; a test is usually free.' },
  { item: 'Oil change', priority: 'needed', everyMiles: 5000, everyMonths: 6, why: 'Many newer cars go 7,500–10,000 mi; see the manual.' },
  { item: 'Engine air filter', priority: 'needed', everyMiles: 15000, everyMonths: 24, why: 'Cheap and quick; sooner on dusty roads.' },
  { item: 'Coolant flush', priority: 'needed', everyMiles: 60000, everyMonths: 60, why: 'Old coolant corrodes the radiator and water pump.' },
  { item: 'Transmission fluid', priority: 'needed', everyMiles: 60000, everyMonths: null, why: 'Fresh fluid helps an automatic last.' },
  { item: 'Spark plugs', priority: 'needed', everyMiles: 100000, everyMonths: null, why: 'Older cars may need them at 30,000 mi.' },
  { item: 'Timing belt', priority: 'needed', everyMiles: 100000, everyMonths: 84, why: 'Only if the engine has a belt, not a chain. A broken belt can wreck the engine.' },
  { item: 'Serpentine belt', priority: 'needed', everyMiles: 60000, everyMonths: 60, why: 'Runs the alternator and water pump.' },
  { item: 'Cabin air filter', priority: 'comfort', everyMiles: 15000, everyMonths: 12, why: 'Keeps the air inside clean.' },
  { item: 'AC service', priority: 'comfort', everyMiles: null, everyMonths: 24, why: 'Recharge and check before summer.' },
  { item: 'Wash & wax', priority: 'comfort', everyMiles: null, everyMonths: 6, why: 'Protects the paint from rust and sun.' },
];

const norm = s => String(s ?? '').trim().toLowerCase();
const names = r => [r.item, ...(r.aka || [])].map(norm);

// The live service on this car that covers a recommendation (same name, or a known alias), if any.
export const onSchedule = (car, rec) => live(car.services || []).find(s => names(rec).includes(norm(s.item))) || null;

export const notOnSchedule = car => RECOMMENDED.filter(r => !onSchedule(car, r));

export function addRecommended(car, rec, now) {
  if (onSchedule(car, rec)) return car;
  const { item, priority, everyMiles, everyMonths } = rec;
  return { ...car, services: upsert(car.services, { id: uid(), item, priority, everyMiles, everyMonths, estimate: null, include: true }, now) };
}
