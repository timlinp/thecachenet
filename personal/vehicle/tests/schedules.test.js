import { test, eq, ok } from './harness.js';
import { newCar, remove, PRIORITIES } from '../js/model.js';
import { RECOMMENDED, onSchedule, notOnSchedule, addRecommended } from '../js/schedules.js';

const NOW = '2026-12-09T15:00:00.000Z';
const car = () => newCar({ name: 'Daily', by: 'Pat', now: NOW });
const rec = name => RECOMMENDED.find(r => r.item === name);

test('recommended schedules are well formed and unique', () => {
  ok(RECOMMENDED.length >= 10, 'a useful list');
  eq(new Set(RECOMMENDED.map(r => r.item.toLowerCase())).size, RECOMMENDED.length);
  ok(RECOMMENDED.every(r => PRIORITIES.includes(r.priority) && r.priority !== 'mandatory'), 'priorities');
  ok(RECOMMENDED.every(r => r.everyMiles || r.everyMonths), 'each has an interval');
  ok(RECOMMENDED.some(r => r.priority === 'safety'), 'has safety items');
});

test('a new car has oil change on the schedule and the rest offered', () => {
  const c = car();
  ok(onSchedule(c, rec('Oil change')), 'oil is on');
  ok(!notOnSchedule(c).some(r => r.item === 'Oil change'), 'oil not offered again');
  eq(notOnSchedule(c).length, RECOMMENDED.length - 1);
});

test('adding a recommendation puts it on the schedule once', () => {
  let c = addRecommended(car(), rec('Brake fluid'), NOW);
  const s = c.services.find(x => x.item === 'Brake fluid');
  eq([s.priority, s.everyMiles, s.everyMonths, s.include], ['safety', 30000, 24, true]);
  c = addRecommended(c, rec('Brake fluid'), NOW);
  eq(c.services.filter(x => x.item === 'Brake fluid').length, 1);
});

test('removed services are offered again; older "Brakes" counts as Brake pads', () => {
  let c = addRecommended(car(), rec('Tire rotation'), NOW);
  const id = c.services.find(x => x.item === 'Tire rotation').id;
  c = { ...c, services: remove(c.services, id, NOW) };
  ok(notOnSchedule(c).some(r => r.item === 'Tire rotation'), 'offered again after removal');
  c.services.push({ id: 'b', item: 'Brakes', priority: 'safety', everyMiles: 100000 });
  ok(onSchedule(c, rec('Brake pads')), 'alias matches');
});
