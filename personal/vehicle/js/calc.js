// Pure calculations: averages, set-aside, projections, alerts. Every function takes `today`.
import { live, PRIORITIES, upsert, remove, powertrainOf } from "./model.js";
import { typicalCost } from "./schedules.js";

export const MANDATORY_KINDS = ['carpayment', 'insurance', 'registration', 'tags', 'inspection', 'emissions'];
const DAY = 86400000;
const t = d => Date.parse(d + 'T12:00:00Z');
const iso = ms => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(t(d) + n * DAY);
export const daysBetween = (a, b) => Math.round((t(b) - t(a)) / DAY);
export function addMonths(d, n) {
  const [y, m, day] = d.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return iso(target.getTime());
}
const weeksUntil = (due, today) => { const d = daysBetween(today, due); return d <= 0 ? 1 : Math.max(1, Math.ceil(d / 7)); };
const rank = p => { const i = PRIORITIES.indexOf(p); return i < 0 ? PRIORITIES.length : i; };

export function weekStart(date) {
  const day = new Date(t(date)).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

// Money actually spent: not open repair estimates, not money set aside into jars.
export const paid = car => live(car.entries).filter(e => e.kind !== 'deferred' && e.kind !== 'saving');

export function weekly(car, today) {
  const end = weekStart(today), start = addDays(end, -56);
  const bars = Array.from({ length: 8 }, (_, i) => ({ week: addDays(start, i * 7), amount: 0 }));
  let fuel = 0, other = 0;
  const entries = paid(car);
  // Recurring bills count at their weekly share, not in whichever week they happened to be paid.
  const recurring = live(car.bills || []).filter(isRecurring);
  const isBillPayment = e => recurring.some(b => e.billId === b.id || (b.kind !== 'other' && !e.billId && e.kind === b.kind));
  for (const e of entries) {
    if (!e.date || e.date < start || e.date >= end) continue;
    const i = Math.floor(daysBetween(start, e.date) / 7);
    bars[i].amount += Number(e.amount) || 0;
    if (e.kind === 'fuel') fuel += Number(e.amount) || 0;
    if (!isBillPayment(e)) other += Number(e.amount) || 0;
  }
  const weeksWithData = bars.filter(b => b.amount > 0).length;
  const div = Math.max(1, weeksWithData);
  const billShare = recurring.reduce((s, b) => {
    const cycleDays = 365 / (periodsPerYear(b.repeat, b.every) || 12);
    const paidRecently = entries.some(e => e.date && e.date <= today && daysBetween(e.date, today) <= 2 * cycleDays &&
      (e.billId === b.id || (b.kind !== 'other' && e.kind === b.kind)));
    return s + (paidRecently ? billWeekly(b, today) : 0);
  }, 0);
  // Fuel from how far the car goes once MPG is known; until then, what was spent at the pump.
  const fs = fuelStats(car), mpw = milesPerWeek(car);
  const fuelAvg = fs.mpg && fs.fullFills >= 3 && mpw && fs.pricePerGal ? mpw / fs.mpg * fs.pricePerGal : fuel / div;
  const first = entries.map(e => e.date).filter(Boolean).sort()[0];
  return { avgActual: other / div + billShare, fuelAvg, weeksWithData, enoughData: !!first && daysBetween(first, today) >= 30, bars };
}

export function fuelStats(car) {
  // Walk fills in date order. A fill whose odometer does not move forward is treated as a typo:
  // its gallons still count, but it does not start a new span.
  const fills = live(car.entries).filter(e => e.kind === "fuel" && Number(e.gallons) > 0)
    .sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
  let dist = 0, gal = 0, prevFull = null, sinceGal = 0, fullFills = 0;
  for (const f of fills) {
    const odo = Number(f.odometer) > 0 ? Number(f.odometer) : null;
    if (prevFull !== null) sinceGal += Number(f.gallons);
    if (!f.full || odo === null || (prevFull !== null && odo <= prevFull)) continue;
    if (prevFull !== null && odo - prevFull <= 2000) { dist += odo - prevFull; gal += sinceGal; }
    prevFull = odo; sinceGal = 0; fullFills++;
  }
  const latest = live(car.entries).filter(e => e.kind === 'fuel' && Number(e.gallons) > 0)
    .sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id)).at(-1);
  return { mpg: gal > 0 ? dist / gal : null, pricePerGal: latest ? Number(latest.amount) / Number(latest.gallons) : null, fullFills };
}

const readings = car => live(car.entries).filter(e => Number(e.odometer) > 0 && e.date)
  .map(e => ({ date: e.date, odo: Number(e.odometer) })).sort((a, b) => a.date.localeCompare(b.date) || a.odo - b.odo);

function latestReading(car) {
  const r = readings(car);
  return r.length ? r.reduce((m, x) => (x.odo > m.odo ? x : m)) : null;
}
export const latestOdometer = car => latestReading(car)?.odo ?? null;

// Miles per day from odometer readings in the last 13 weeks (so an old "last done" reading with a
// guessed date can't skew it); falls back to all readings when the recent ones aren't enough.
export const RECENT_DAYS = 91;
export function milesPerDay(car) {
  const all = readings(car);
  if (all.length < 2) return null;
  const newest = all.at(-1).date, recent = all.filter(x => daysBetween(x.date, newest) <= RECENT_DAYS);
  const r = recent.length >= 2 && daysBetween(recent[0].date, newest) >= 14 ? recent : all;
  const a = r[0], b = r.at(-1), days = daysBetween(a.date, b.date);
  return days >= 14 && b.odo > a.odo ? (b.odo - a.odo) / days : null;
}

// Miles driven per week: from odometer readings, else from trip miles on fuel entries (the first
// fill's miles were driven before the span starts, so they don't count). null when unknown.
export function milesPerWeek(car) {
  const mpd = milesPerDay(car);
  if (mpd) return mpd * 7;
  const trips = live(car.entries).filter(e => e.kind === 'fuel' && Number(e.tripMiles) > 0 && e.date).sort((a, b) => a.date.localeCompare(b.date));
  if (trips.length < 2) return null;
  const days = daysBetween(trips[0].date, trips.at(-1).date);
  if (days < 14) return null;
  return trips.slice(1).reduce((s, e) => s + Number(e.tripMiles), 0) / (days / 7);
}

// How many weeks one cycle of a service lasts: the sooner of its months and miles intervals,
// or 52 weeks (save 1/52 a week) when neither can be worked out yet.
export const FALLBACK_CYCLE_WEEKS = 52;
export function cycleWeeks(service, mpw) {
  const known = [];
  if (Number(service.everyMonths) > 0) known.push(Number(service.everyMonths) * 52 / 12);
  if (Number(service.everyMiles) > 0 && mpw > 0) known.push(Number(service.everyMiles) / mpw);
  return known.length ? Math.min(...known) : FALLBACK_CYCLE_WEEKS;
}

export const serviceEstimate = (car, service, st) =>
  Number(service.estimate) || st?.lastCost || typicalCost(service.item, powertrainOf(car)) || 0;

const CATCH_UP_DAYS = 56;

export function serviceStatus(car, service, today) {
  const done = live(car.entries).filter(e => e.serviceId === service.id && e.date)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.odometer || 0) - (b.odometer || 0));
  const last = done.at(-1);
  if (!last) return null;
  const lastOdo = Number(last.odometer) > 0 ? Number(last.odometer) : null;
  const latest = latestReading(car), mpd = milesPerDay(car);
  const dueMiles = lastOdo !== null && service.everyMiles ? lastOdo + Number(service.everyMiles) : null;
  const milesLeft = dueMiles !== null && latest ? dueMiles - latest.odo : null;
  const byMonths = service.everyMonths ? addMonths(last.date, Number(service.everyMonths)) : null;
  let byMiles = null;
  if (milesLeft !== null && mpd) {
    byMiles = addDays(latest.date, Math.floor(Math.max(0, milesLeft) / mpd));
    if (byMiles < today) byMiles = today;
  }
  const dueDate = [byMonths, byMiles].filter(Boolean).sort()[0] ?? null;
  const overdue = (milesLeft !== null && milesLeft <= 0) || (byMonths !== null && byMonths < today);
  return { lastDate: last.date, lastOdo, lastCost: Number(last.amount) || null, dueDate, dueMiles, milesLeft, overdue, anchor: `${dueMiles ?? ''}|${byMonths ?? ''}` };
}

export const laterDue = (bill, date) => [bill.nextDue, date].filter(Boolean).sort().at(-1) ?? null;
export function settleBill(bills, billId, forDue, now) {
  const b = bills.find(x => x.id === billId && !x.deleted);
  if (!b) return bills;
  if (!isRecurring(b)) return remove(bills, billId, now);
  return upsert(bills, { ...b, nextDue: laterDue(b, nextDueAfter(b, forDue)) }, now);
}

const cents = x => Math.round((Number(x) || 0) * 100);
const paidToward = (car, billId, forDue, skipId) => live(car.entries || []).filter(e => e.billId === billId && e.forDue === forDue && e.id !== skipId)
  .reduce((s, e) => s + cents(e.amount), 0);

/** What's been paid toward a bill's current due date, and what's still due. */
export function billStatus(car, bill) {
  const paid = paidToward(car, bill.id, bill.nextDue);
  return { forDue: bill.nextDue, paidSoFar: paid / 100, stillDue: Math.max(0, cents(bill.amount) - paid) / 100 };
}

/** Record a new payment toward a bill. Less than what's still due: kept as partial, the due date
 *  stays. Enough (or more): the bill settles exactly once. Returns the extra and what's still due. */
export function applyBillPayment(car, billId, forDue, entry, now) {
  const b = (car.bills || []).find(x => x.id === billId && !x.deleted);
  const before = paidToward(car, billId, forDue, entry.id), due = b ? cents(b.amount) : 0, after = before + cents(entry.amount);
  const partial = !!b && after < due;
  const e = { ...entry };
  if (partial) e.partial = true; else delete e.partial;
  let out = { ...car, entries: upsert(car.entries || [], e, now) };
  if (b && !partial && b.nextDue === forDue) out ={ ...out, bills: settleBill(out.bills, billId, forDue, now) };
  return { car: out, extra: b ? Math.max(0, after - Math.max(due, before)) / 100 : 0, stillDue: partial ? (due - after) / 100 : 0 };
}

export const REPEATS =['weekly', '2weeks', 'monthly', 'yearly', 'none', 'custom'];
export const isRecurring = bill => ['weekly', '2weeks', 'monthly', 'yearly', 'custom'].includes(bill.repeat);
export function everyOf(bill) {
  const n = Math.round(Number(bill.every?.n));
  return { n: Number.isFinite(n) && n >= 1 ? Math.min(52, n) : 1, unit: bill.every?.unit === 'weeks' ? 'weeks' : 'months' };
}

export function nextDueAfter(bill, paidForDue) {
  if (bill.repeat === 'weekly') return addDays(paidForDue, 7);
  if (bill.repeat === '2weeks') return addDays(paidForDue, 14);
  if (bill.repeat === 'monthly') return addMonths(paidForDue, 1);
  if (bill.repeat === 'yearly') return addMonths(paidForDue, 12);
  if (bill.repeat === 'custom') { const { n, unit } = everyOf(bill); return unit === 'weeks' ? addDays(paidForDue, 7 * n) : addMonths(paidForDue, n); }
  return paidForDue;
}

/** Weekly share of a bill's cost, for any schedule. */
export function billWeekly(bill, today) {
  const amount = Number(bill.amount) || 0;
  switch (bill.repeat) {
    case 'weekly': return amount;
    case '2weeks': return amount / 2;
    case 'monthly': return amount * 12 / 52;
    case 'yearly': return amount / 52;
    case 'custom': { const { n, unit } = everyOf(bill); return unit === 'weeks' ? amount / n : amount * 12 / (n * 52); }
    default: return amount / weeksUntil(bill.nextDue, today);
  }
}

/** Payments per year for a schedule; null for one-time. */
export function periodsPerYear(repeat, every) {
  if (repeat === 'custom') { const { n, unit } = everyOf({ every }); return unit === 'weeks' ? 52 / n : 12 / n; }
  return { weekly: 52, '2weeks': 26, monthly: 12, yearly: 1 }[repeat] ?? null;
}

/** Loan payment from what the person knows. An estimate: their contract has the real number. */
export function paymentFor({ price, down = 0, apr = 0, termMonths } = {}, repeat, every) {
  const ppy = periodsPerYear(repeat, every);
  const principal = (Number(price) || 0) - (Number(down) || 0);
  if (!(Number(price) > 0) || !(Number(termMonths) > 0) || !ppy || principal <= 0) return null;
  const n = Number(termMonths) * ppy / 12, r = (Number(apr) || 0) / 100 / ppy;
  const pay = r > 0 ? principal * r / (1 - Math.pow(1 + r, -n)) : principal / n;
  return Math.round(pay * 100) / 100;
}

export function repeatLabel(bill) {
  if (bill.repeat === 'custom') {
    const { n, unit } = everyOf(bill);
    return n === 1 ? (unit === 'weeks' ? 'Every week' : 'Every month') : `Every ${n} ${unit}`;
  }
  return { weekly: 'Weekly', '2weeks': 'Every 2 weeks', monthly: 'Monthly', yearly: 'Yearly', none: 'One time' }[bill.repeat] || 'One time';
}

const includeFor = (priority, stored) => (priority === 'mandatory' ? true : typeof stored === 'boolean' ? stored : priority !== 'comfort');

export function setAside(car, today) {
  const items = [];
  for (const b of live(car.bills || [])) {
    const priority = MANDATORY_KINDS.includes(b.kind) ? 'mandatory' : (b.priority || 'needed');
    const amount = Number(b.amount) || 0;
    const perWeek = billWeekly(b, today);
    items.push({ key: 'bill:' + b.id, source: 'bill', ref: b.id, kind: b.kind, label: b.label || b.kind, priority, amount, dueDate: b.nextDue || null,
      perWeek, include: includeFor(priority, b.include), locked: priority === 'mandatory', note: b.nextDue && b.nextDue < today ? 'overdue' : '', anchor: b.nextDue || '' });
    const st = billStatus(car, b);
    if (st.paidSoFar > 0 && st.stillDue > 0) {
      const it = items.at(-1);
      it.stillDue = st.stillDue;
      if (!it.note) it.note = `$${st.stillDue.toFixed(2)} still due`;
    }
  }
  const mpw = milesPerWeek(car);
  for (const s of live(car.services || [])) {
    const st = serviceStatus(car, s, today);
    const priority = s.priority || 'needed';
    const estimate = serviceEstimate(car, s, st);
    const cycle = cycleWeeks(s, mpw);
    const perWeek = estimate / cycle;
    let note = !estimate ? 'add a cost estimate' : !st ? 'saving from today; add when it was last done for a due date' : st.overdue ? 'overdue' : '';
    let catchUp;
    if (estimate && st?.dueDate && !st.overdue && daysBetween(today, st.dueDate) <= CATCH_UP_DAYS) {
      const short = estimate - perWeek * weeksUntil(st.dueDate, today);
      if (short > 0) { catchUp = short; note = `due soon, may need about $${Math.round(short)} extra`; }
    }
    items.push({ key: 'service:' + s.id, source: 'service', ref: s.id, kind: 'maintenance', label: s.item, priority, locked: false,
      amount: estimate, cycle, perWeek, dueDate: st ? st.dueDate : null, milesLeft: st ? st.milesLeft : undefined,
      include: includeFor(priority, s.include), note, catchUp, anchor: st ? st.anchor : '', overdue: st ? st.overdue : false });
  }
  for (const e of live(car.entries).filter(e => e.kind === 'deferred' && e.status !== 'done')) {
    const priority = e.priority || 'needed', estimate = Number(e.estimate) || 0;
    const weeks = e.targetDate ? weeksUntil(e.targetDate, today) : 12;
    items.push({ key: 'deferred:' + e.id, source: 'deferred', ref: e.id, kind: 'deferred', label: e.item || 'Repair', priority, amount: estimate,
      dueDate: e.targetDate || null, perWeek: estimate / weeks, include: includeFor(priority, e.include), locked: false,
      note: !e.targetDate ? 'set a needed-by date' : e.targetDate < today ? 'overdue' : '', anchor: e.targetDate || '' });
  }
  return items.sort((a, b) => rank(a.priority) - rank(b.priority) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
}

export function summary(car, today) {
  const w = weekly(car, today), items = setAside(car, today);
  const saveForUpcoming = items.filter(i => i.include).reduce((s, i) => s + i.perWeek, 0);
  const suggested = w.fuelAvg + saveForUpcoming;
  const soon = addDays(today, 7);
  const dueThisWeek = items.filter(i => i.source !== 'deferred' && i.dueDate && (i.dueDate <= soon || i.overdue));
  return {
    avgActual: w.avgActual, fuelAvg: w.fuelAvg, saveForUpcoming, suggested,
    daily: suggested / 7, monthly: suggested * 52 / 12, yearly: suggested * 52,
    actualDaily: w.avgActual / 7, actualMonthly: w.avgActual * 52 / 12, actualYearly: w.avgActual * 52,
    enoughData: w.enoughData, items, dueThisWeek, bars: w.bars,
  };
}

export function alerts(car, today, dismissed = {}) {
  const soon = addDays(today, 7), out = [];
  for (const i of setAside(car, today)) {
    if (i.source === 'service' && i.dueDate === null && i.milesLeft === undefined) continue;
    const nearMiles = typeof i.milesLeft === 'number' && i.milesLeft > 0 && i.milesLeft <= 300;
    const overdue = i.source === 'service' ? i.overdue : !!i.dueDate && i.dueDate < today;
    const dueSoon = !!i.dueDate && i.dueDate <= soon && (i.source !== 'service' || nearMiles || overdue || i.milesLeft == null);
    if (!(overdue || nearMiles || dueSoon)) continue;
    if (dismissed[i.key] !== undefined && dismissed[i.key] === i.anchor) continue;
    const text = overdue ? `${i.label} is overdue. Worth scheduling when you can.`
      : nearMiles ? `${i.label} due in about ${Math.round(i.milesLeft)} mi.`
      : `${i.label} due ${i.dueDate}.`;
    out.push({ key: i.key, text, priority: i.priority, dueDate: i.dueDate, anchor: i.anchor });
  }
  return out.sort((a, b) => rank(a.priority) - rank(b.priority) || (a.dueDate || '').localeCompare(b.dueDate || ''));
}

export function validateEntry(entry, today) {
  if (!entry.date || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return 'Enter a date.';
  if (entry.kind !== 'deferred' && entry.date > today) return 'Date can’t be in the future.';
  const amt = entry.kind === 'deferred' ? entry.estimate : entry.amount;
  if (amt === '' || amt === null || amt === undefined || !Number.isFinite(Number(amt)) || Number(amt) < 0) return 'Enter an amount of 0 or more.';
  if (entry.kind === 'fuel' && entry.gallons !== undefined && entry.gallons !== '' && !(Number(entry.gallons) >= 0)) return 'Gallons must be 0 or more.';
  return null;
}

// Pay schedule and saving method (device settings), with defaults: weekly, from today, steady.
export const budgetOf = (device = {}, today) => ({
  every: device.pay?.every === '2weeks' ? '2weeks' : 'week',
  start: /^\d{4}-\d{2}-\d{2}$/.test(device.pay?.start || '') ? device.pay.start : today,
  method: device.method === 'jars' ? 'jars' : 'steady',
  paydaySet: /^\d{4}-\d{2}-\d{2}$/.test(device.pay?.start || ''),
});

export const paycheckWeeks = pay => (pay.every === '2weeks' ? 2 : 1);

// First payday on or after today: the start itself, or the next date on its 7/14-day grid.
export function nextPayday(pay, today) {
  if (pay.start >= today) return pay.start;
  const step = 7 * paycheckWeeks(pay);
  return addDays(pay.start, Math.ceil(daysBetween(pay.start, today) / step) * step);
}

// Savings jars. Each 'saving' entry records an amount and how it was split: alloc { itemKey: $ }.
// A jar holds what was put in, minus what was paid for that item since the jar started. Derived,
// never stored, so deleting a deposit or a payment simply changes the balance.
const paymentsFor = (car, i) => live(car.entries).filter(e => e.kind !== 'saving' && e.date &&
  (i.source === 'service' ? e.serviceId === i.ref : i.source === 'bill' ? e.billId === i.ref : false));

export function jarBalances(car, items) {
  const savings = live(car.entries).filter(e => e.kind === 'saving' && e.alloc && e.date);
  const out = {};
  for (const i of items) {
    const mine = savings.filter(e => Number(e.alloc[i.key]) > 0);
    if (!mine.length) { out[i.key] = 0; continue; }
    const first = mine.map(e => e.date).sort()[0];
    const added = mine.reduce((s, e) => s + Number(e.alloc[i.key]), 0);
    const spent = paymentsFor(car, i).filter(p => p.date >= first).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    out[i.key] = Math.max(0, added - spent);
  }
  return out;
}

// What each included item still needs, spread over the paychecks left until it's due (or over
// its cycle when there's no due date). suggested = the total for this paycheck.
export function jarPlan(car, today, budget) {
  const n = paycheckWeeks(budget);
  const included = setAside(car, today).filter(i => i.include);
  const bal = jarBalances(car, included);
  const items = included.map(i => {
    const balance = bal[i.key] || 0, need = Math.max(0, i.amount - balance);
    const weeks = i.cycle || (i.source === 'deferred' ? 12 : FALLBACK_CYCLE_WEEKS);
    const left = i.dueDate ? Math.max(1, Math.ceil(daysBetween(today, i.dueDate) / (7 * n))) : Math.max(1, weeks / n);
    return { key: i.key, label: i.label, priority: i.priority, dueDate: i.dueDate, amount: i.amount, need, balance, perPaycheck: need / left, covered: i.amount > 0 && balance >= i.amount };
  });
  return { items, suggested: items.reduce((s, i) => s + i.perPaycheck, 0) };
}

// Split a deposit: mandatory, safety, needed, comfort, earliest due first; first up to each item's
// share for this paycheck, then up to what it still needs; anything left goes to 'buffer'. Cents.
export function allocate(amount, plan) {
  let left = Math.round((Number(amount) || 0) * 100);
  if (left <= 0) return {};
  const order = plan.items.slice().sort((a, b) => rank(a.priority) - rank(b.priority) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  const got = {};
  const give = (key, cap) => { const c = Math.min(left, Math.max(0, cap)); if (c > 0) { got[key] = (got[key] || 0) + c; left -= c; } };
  for (const i of order) give(i.key, Math.round(i.perPaycheck * 100));
  for (const i of order) give(i.key, Math.round(i.need * 100) - (got[i.key] || 0));
  if (left > 0) got.buffer = left;
  return Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v / 100]));
}

// Before-payday warning: a mandatory bill due before the next payday, with money still owed on it.
// Steady mode always warns; jar mode warns only when that bill's jar can't cover it.
const usd = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const shortDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export function paydayWarnings(car, today, budget, plan = null) {
  if (!budget?.paydaySet) return [];
  const payday = nextPayday(budget, today), out = [];
  for (const b of live(car.bills || [])) {
    if (!MANDATORY_KINDS.includes(b.kind) || !b.nextDue || b.nextDue < today || b.nextDue >= payday) continue;
    const { stillDue } = billStatus(car, b);
    if (!(stillDue > 0)) continue;
    const label = b.label || b.kind;
    let text = `${label} ${usd(stillDue)} due ${shortDay(b.nextDue)}, before payday ${shortDay(payday)}.`, short = stillDue;
    if (plan) {
      const balance = plan.items.find(i => i.key === 'bill:' + b.id)?.balance || 0;
      if (balance >= stillDue) continue;
      short = Math.round((stillDue - balance) * 100) / 100;
      text += ` Jar has ${usd(balance)}, short ${usd(short)}.`;
    }
    out.push({ key: `payday:${b.id}|${b.nextDue}`, billId: b.id, kind: b.kind, lender: b.lender, label, amount: stillDue, dueDate: b.nextDue, short, text });
  }
  return out;
}

const round2 = x => Math.round(x * 100) / 100;

/** The loan from start to finish. Null without a loan length. Borrowed is worked back from the
 *  payments at the APR, so it's right even if the price typed in doesn't match the contract. */
export function loanTotals(bill, car) {
  const l = bill?.loan;
  if (!(Number(l?.termMonths) > 0)) return null;
  const payment = Number(bill.amount) || 0, ppy = periodsPerYear(bill.repeat, bill.every) || 12;
  const termCount = Math.round(Number(l.termMonths) * ppy / 12);
  const mine = live(car.entries || []).filter(e => e.billId === bill.id);
  const paidCount = mine.filter(e => !e.partial).length;
  const leftCount = Math.max(0, termCount - paidCount);
  let lastDate = null;
  if (leftCount > 0 && bill.nextDue) { lastDate = bill.nextDue; for (let i = 1; i < leftCount; i++) lastDate = nextDueAfter(bill, lastDate); }
  const out = { payment, termCount, total: round2(payment * termCount), paidCount, paid: round2(mine.reduce((s, e) => s + (Number(e.amount) || 0), 0)),
    leftCount, left: round2(payment * leftCount), lastDate };
  if (l.apr != null && l.apr !== '') {
    const r = Number(l.apr) / 100 / ppy;
    out.borrowed = round2(r > 0 ? payment * (1 - Math.pow(1 + r, -termCount)) / r : payment * termCount);
    out.interest = round2(out.total - out.borrowed);
  }
  out.allIn = round2(out.total + (Number(l.down) || 0));
  return out;
}

/** What's actually been spent on the car since the first entry. */
export function spentSoFar(car, today) {
  // Only real spending sets the start: $0 "last done" entries often carry guessed dates.
  const entries = paid(car).filter(e => e.date && e.date <= today && Number(e.amount) > 0);
  const total = round2(entries.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const since = entries.map(e => e.date).sort()[0] || null;
  const months = since ? Math.max(1, daysBetween(since, today) / (365 / 12)) : 1;
  const r = readings({ entries: entries }), miles = r.length >= 2 ? Math.max(0, Math.max(...r.map(x => x.odo)) - Math.min(...r.map(x => x.odo))) : 0;
  return { total, since, months, perMonth: total / months, miles, perMile: miles > 0 ? total / miles : null };
}

/** This week's cost of the car, split the way people think about it. */
export function weeklyBreakdown(car, today) {
  const s = summary(car, today), inc = s.items.filter(i => i.include);
  const sum = f => inc.filter(f).reduce((t, i) => t + i.perWeek, 0);
  const out = {
    payment: sum(i => i.source === 'bill' && i.kind === 'carpayment'),
    insurance: sum(i => i.source === 'bill' && i.kind === 'insurance'),
    gas: s.fuelAvg,
    upkeep: sum(i => i.source === 'service' || i.source === 'deferred'),
    other: sum(i => i.source === 'bill' && i.kind !== 'carpayment' && i.kind !== 'insurance'),
  };
  out.total = out.payment + out.insurance + out.gas + out.upkeep + out.other;
  out.perMonth = out.total * 52 / 12;
  const mpw = milesPerWeek(car);
  out.perMile = mpw ? out.total / mpw : null;
  return out;
}

// ---- Projection: the next N years, or until the car reaches a mileage ----
// Walks forward a week at a time, counting each real event: gas for the miles driven, each bill
// on its schedule (car payments stop when the loan ends), each service whenever it comes due.
// Low/high come from the person's own records: gas prices paid, how much driving varies, and how
// repair bills compared with estimates. Fixed bills carry no range.
const HIGH_MILEAGE = 150000;
export function project(car, today, { years = 5, toMiles = null } = {}) {
  const mpw = milesPerWeek(car) || 0, fs = fuelStats(car);
  const fills = live(car.entries).filter(e => e.kind === 'fuel' && Number(e.gallons) > 0 && Number(e.amount) > 0 && e.date && e.date <= today);
  const yearFills = fills.filter(e => daysBetween(e.date, today) <= 365), useFills = yearFills.length ? yearFills : fills;
  const gal = useFills.reduce((s, e) => s + Number(e.gallons), 0);
  const avgPrice = gal > 0 ? useFills.reduce((s, e) => s + Number(e.amount), 0) / gal : null;
  const noFuelYet = !live(car.entries).some(e => e.kind === 'fuel' && Number(e.amount) > 0 && e.date && e.date <= today);
  const gasPerWeek = noFuelYet ? 0 : fs.mpg && mpw && avgPrice ? mpw / fs.mpg * avgPrice : weekly(car, today).fuelAvg;
  const latest = latestReading(car);
  let odo = latest ? latest.odo : 0;
  const end = toMiles ? null : addMonths(today, 12 * years);

  // Bills: each on its own schedule; a car payment stops after the payments left on the loan.
  const bills = live(car.bills || []).filter(b => b.nextDue).map(b => {
    const lt = b.kind === 'carpayment' ? loanTotals(b, car) : null;
    return { b, due: b.nextDue < today ? today : b.nextDue, left: lt ? lt.leftCount : Infinity, lastPaid: null };
  });
  // Services: from when each was last done (or from now if never), every time it comes due.
  const services = live(car.services || []).filter(s => s.include !== false && (Number(s.everyMiles) > 0 || Number(s.everyMonths) > 0)).map(s => {
    const st = serviceStatus(car, s, today);
    return { s, est: serviceEstimate(car, s, st), lastOdo: st?.lastOdo ?? odo, lastDate: st?.lastDate ?? today };
  });
  const deferred = live(car.entries).filter(e => e.kind === 'deferred' && e.status !== 'done' && Number(e.estimate) > 0)
    .map(e => ({ when: !e.targetDate || e.targetDate < today ? (e.targetDate ? today : addDays(today, 84)) : e.targetDate, amount: Number(e.estimate) }));

  const byYear = new Map(), tot = { gas: 0, bills: 0, upkeep: 0, upkeepHigh: 0 };
  let d = today, endDate = today, weeks = 0;
  const stop = () => (toMiles ? !latest || odo >= toMiles || !mpw : d >= end) || weeks > 52 * 40;
  while (!stop()) {
    const next = addDays(d, 7);
    let frac = 1;
    if (toMiles) frac = Math.min(1, (toMiles - odo) / mpw);
    else if (next > end) frac = daysBetween(d, end) / 7;
    const odoEnd = odo + mpw * frac, until = frac < 1 ? addDays(d, Math.max(1, Math.round(7 * frac))) : next;
    // Each row is a 12-month stretch from today (so a projection started in December doesn't show
    // a 3-week first year); it's labelled by the date the stretch ends.
    let k = 0; while (addMonths(today, 12 * (k + 1)) <= addDays(d, 3)) k++;
    const yk = String(k), until0 = addMonths(today, 12 * (k + 1));
    const y = byYear.get(yk) || { year: Number(until0.slice(0, 4)), until: until0, miles: 0, gas: 0, bills: 0, upkeep: 0, total: 0 };
    y.miles += mpw * frac; y.gas += gasPerWeek * frac;
    for (const x of bills) {
      let guard = 0;
      while (x.due && x.due < until && x.left > 0 && guard++ < 8) {
        y.bills += Number(x.b.amount) || 0; x.left--; x.lastPaid = x.due;
        x.due = isRecurring(x.b) ? nextDueAfter(x.b, x.due) : null;
      }
    }
    let wkUpkeep = 0;
    for (const x of services) {
      const miles = Number(x.s.everyMiles) || 0, months = Number(x.s.everyMonths) || 0;
      const byMiles = miles && mpw && odoEnd >= x.lastOdo + miles, timeDue = months ? addMonths(x.lastDate, months) : null;
      const byTime = timeDue && timeDue < until;
      if (!byMiles && !byTime) continue;
      wkUpkeep += x.est;
      if (byMiles && (!byTime || x.lastOdo + miles <= odo + mpw * Math.max(0, daysBetween(d, timeDue)) / 7)) { x.lastOdo = Math.max(x.lastOdo + miles, odo); x.lastDate = d; }
      else { x.lastDate = timeDue > d ? timeDue : d; x.lastOdo = odo + mpw * Math.max(0, daysBetween(d, timeDue)) / 7; }
    }
    for (const x of deferred) if (x.when >= d && x.when < until) wkUpkeep += x.amount;
    y.upkeep += wkUpkeep;
    if (odo > HIGH_MILEAGE) tot.upkeepHigh += wkUpkeep;
    byYear.set(yk, y);
    odo = odoEnd; endDate = until; d = next; weeks++;
  }
  const yearsOut = [...byYear.values()].map(y => {
    y.total = y.gas + y.bills + y.upkeep; tot.gas += y.gas; tot.bills += y.bills; tot.upkeep += y.upkeep; return y;
  });
  const mid = tot.gas + tot.bills + tot.upkeep;

  // Range drivers from the person's own records.
  const prices = yearFills.map(e => Number(e.amount) / Number(e.gallons));
  const latestPrice = fs.pricePerGal || avgPrice || 0;
  const gasLoHi = prices.length >= 8 ? [Math.min(...prices), Math.max(...prices)] : [latestPrice * 0.9, latestPrice * 1.1];
  const gasRatio = avgPrice ? gasLoHi.map(p => p / avgPrice) : [1, 1];
  const milesLoHi = mileRange(car, mpw), milesRatio = mpw ? milesLoHi.map(m => m / mpw) : [1, 1];
  const ratios = live(car.entries).filter(e => e.kind === 'maintenance' && e.serviceId && Number(e.amount) > 0).map(e => {
    const s = (car.services || []).find(x => x.id === e.serviceId);
    const est = s ? Number(s.estimate) || typicalCost(s.item, powertrainOf(car)) : 0;
    return est > 0 ? Number(e.amount) / est : null;
  }).filter(r => r != null);
  const repairRatio = ratios.length >= 3 ? [Math.min(...ratios), Math.max(...ratios)] : [0.8, 1.2];
  const low = tot.bills + tot.gas * gasRatio[0] * milesRatio[0] + tot.upkeep * repairRatio[0] * milesRatio[0];
  const high = tot.bills + tot.gas * gasRatio[1] * milesRatio[1] + (tot.upkeep + tot.upkeepHigh * 0.5) * repairRatio[1] * milesRatio[1];

  // When the loan ends, and what the car costs a week after that.
  const loanBill = bills.find(x => x.b.kind === 'carpayment' && x.b.loan?.termMonths);
  const lt = loanBill ? loanTotals(loanBill.b, car) : null;
  const afterItems = setAside(car, today).filter(i => i.include && i.kind !== 'carpayment');
  const payoff = lt && lt.lastDate ? { date: lt.lastDate, weeklyAfter: gasPerWeek + afterItems.reduce((s, i) => s + i.perWeek, 0) } : null;

  return { mid, low: Math.min(low, mid), high: Math.max(high, mid), endDate, endMiles: odo, years: yearsOut, payoff,
    loanLengthMissing: bills.some(x => x.b.kind === 'carpayment' && !x.b.loan?.termMonths), noFuelYet,
    drivers: { gas: gasLoHi, miles: milesLoHi, repairs: repairRatio },
    // Dollars each driver can move the total, low end to high end.
    spread: {
      gas: tot.gas * (gasRatio[1] - gasRatio[0]),
      miles: (tot.gas + tot.upkeep) * (milesRatio[1] - milesRatio[0]),
      repairs: tot.upkeep * (repairRatio[1] - repairRatio[0]) + tot.upkeepHigh * 0.5 * repairRatio[1],
    } };
}

// Lowest and highest 4-week average of miles per week over the last 26 weeks of readings.
function mileRange(car, mpw) {
  const r = readings(car);
  if (!mpw || r.length < 2) return [mpw * 0.9, mpw * 1.1];
  const newest = r.at(-1).date, from = addDays(newest, -182), inWin = r.filter(x => x.date >= from);
  if (inWin.length < 2 || daysBetween(inWin[0].date, newest) < 56) return [mpw * 0.9, mpw * 1.1];
  const odoAt = d => { // straight line between the readings either side of the date
    let a = inWin[0], b = inWin.at(-1);
    for (const x of inWin) { if (x.date <= d) a = x; if (x.date >= d) { b = x; break; } }
    const span = daysBetween(a.date, b.date);
    return span > 0 ? a.odo + (b.odo - a.odo) * daysBetween(a.date, d) / span : a.odo;
  };
  const rates = [];
  for (let e = newest; daysBetween(inWin[0].date, e) >= 28; e = addDays(e, -28)) rates.push((odoAt(e) - odoAt(addDays(e, -28))) / 4);
  return rates.length ? [Math.min(...rates), Math.max(...rates)] : [mpw * 0.9, mpw * 1.1];
}
