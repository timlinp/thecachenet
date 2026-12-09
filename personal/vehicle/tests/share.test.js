import { test, eq, ok } from './harness.js';
import { newCar, newEntry, upsert, remove, mergeCars, live } from '../js/model.js';
import { qrPayload, parseQr, makeBundle, parseImport, adoptCarId } from '../js/share.js';

const T1 = '2026-12-09T15:00:00.000Z', T2 = '2026-12-09T16:00:00.000Z', T3 = '2026-12-09T17:00:00.000Z';
const clone = x => JSON.parse(JSON.stringify(x));
function pair() {
  const a = newCar({ name: 'Daily Driver', by: 'Pat', now: T1 });
  a.entries.push(newEntry('fuel', { date: '2026-12-01', amount: 40 }, 'Pat', T1));
  const b = clone(a); b.drivers = ['Sam'];
  b.entries.push(newEntry('fuel', { date: '2026-12-02', amount: 30 }, 'Sam', T1));
  return [a, b];
}

test('merge is idempotent', () => {
  const [a, b] = pair();
  eq(mergeCars(a, a), a);
  const ab = mergeCars(a, b);
  eq(mergeCars(ab, b), ab);
  eq(live(ab.entries).length, 2); eq(ab.drivers, ['Pat', 'Sam']);
});

test('newer edit wins and a newer tombstone stays deleted', () => {
  const [a, b] = pair();
  const e = a.entries[0];
  b.entries = upsert(b.entries, { ...e, amount: 45 }, T2);
  eq(mergeCars(a, b).entries.find(x => x.id === e.id).amount, 45);
  a.entries = remove(a.entries, e.id, T3);
  eq(mergeCars(a, b).entries.find(x => x.id === e.id).deleted, true);
  eq(mergeCars(b, a).entries.find(x => x.id === e.id).deleted, true);
});

test('name comes from the newer rename; carId stays local', () => {
  const [a, b] = pair();
  const b2 = { ...b, carId: 'other', name: 'Family Car', nameUpdatedAt: T2 };
  const m = mergeCars(a, b2);
  eq([m.name, m.carId], ['Family Car', a.carId]);
});

test('same bill paid on both phones counts once', () => {
  const [a, b] = pair();
  const bill = { id: 'X', kind: 'insurance', label: 'Insurance', amount: 96, repeat: 'monthly', nextDue: '2026-12-15', updatedAt: T1 };
  a.bills = [{ ...bill, nextDue: '2027-01-15', updatedAt: T2 }];
  b.bills = [{ ...bill, nextDue: '2027-01-15', updatedAt: T3 }];
  a.entries.push(newEntry('insurance', { date: '2026-12-09', amount: 96, billId: 'X', forDue: '2026-12-15' }, 'Pat', T2));
  b.entries.push(newEntry('insurance', { date: '2026-12-09', amount: 96, billId: 'X', forDue: '2026-12-15' }, 'Sam', T3));
  const m = mergeCars(a, b);
  eq(live(m.entries).filter(e => e.billId === 'X').length, 1);
  eq(m.bills[0].nextDue, '2027-01-15');
  const stale = { ...b, bills: [{ ...bill, updatedAt: T3 }] };
  eq(mergeCars(a, stale).bills[0].nextDue, '2027-01-15', 'later nextDue kept even when the other side edited later');
});

test('QR payload round-trips and rejects junk', () => {
  const [a] = pair();
  const text = qrPayload(a, 'Pat');
  ok(text.length < 200, 'small payload');
  eq(parseQr(text), { id: a.carId, name: 'Daily Driver', by: 'Pat' });
  eq(parseQr('hello'), null);
  eq(parseQr('{"t":"other"}'), null);
});

test('bundle round-trips through parseImport', () => {
  const [a] = pair();
  const { filename, text } = makeBundle([a], () => 'Daily Driver');
  eq(filename, 'Daily Driver.tcvehicle.json');
  eq(parseImport(text).cars, [a]);
  eq(makeBundle([a, pair()[1]], () => null).filename, 'TheCache-vehicles.tcvehicle.json');
});

test('parseImport explains bad files', () => {
  const [a] = pair();
  const { text } = makeBundle([a], () => 'Daily Driver');
  for (const bad of ['{not json', '{"format":"other"}', text.slice(0, text.length / 2), '{"format":"thecache.vehicle.bundle","version":2}', '[]', 'null']) {
    const r = parseImport(bad);
    ok(r.error && r.error.length > 10 && !r.cars, 'error for ' + bad.slice(0, 30));
  }
});

test('adoptCarId rewrites the id only', () => {
  const [a] = pair();
  const c = adoptCarId(a, 'new-id');
  eq([c.carId, c.name, c.entries.length], ['new-id', a.name, a.entries.length]);
});

test('FIX1/2: parseImport rejects bad entries and malformed car fields', () => {
  const [a] = pair();
  const mk = mut => { const files = JSON.parse(makeBundle([a], () => 'D').text); mut(files.files); return JSON.stringify(files); };
  const month = f => Object.values(f).find(x => x.month);
  const carF = f => Object.values(f).find(x => x.services);
  const cases = {
    noDate: mk(f => { month(f).entries[0] = { id: 'x', kind: 'fuel', amount: 5 }; }),
    badKind: mk(f => { month(f).entries[0].kind = 'rocket'; }),
    noId: mk(f => { delete month(f).entries[0].id; }),
    billsString: mk(f => { carF(f).bills = 'oops'; }),
    servicesNumber: mk(f => { carF(f).services = 5; }),
  };
  for (const [name, text] of Object.entries(cases)) ok(parseImport(text).error, name + ' should be rejected');
  ok(parseImport(mk(f => { month(f).entries.push({ id: 'z', kind: 'fuel', date: '2026-12-01', deleted: true, updatedAt: T1 }); })).cars, 'tombstones are fine');
});

test('saving entries survive a bundle round-trip', () => {
  const [a] = pair();
  a.entries.push(newEntry('saving', { date: '2026-12-05', amount: 20, alloc: { buffer: 20 } }, 'Pat', T1));
  const back = parseImport(makeBundle([a], () => 'Daily Driver').text);
  ok(!back.error, back.error);
  const s = back.cars[0].entries.find(e => e.kind === 'saving');
  eq([s.amount, s.alloc], [20, { buffer: 20 }]);
});

test('merge keeps two partial payments for the same due date', () => {
  const [a, b] = pair();
  a.entries.push(newEntry('carpayment', { date: '2026-12-09', amount: 100, billId: 'L', forDue: '2026-12-15', partial: true }, 'Pat', T2));
  b.entries.push(newEntry('carpayment', { date: '2026-12-09', amount: 100, billId: 'L', forDue: '2026-12-15', partial: true }, 'Sam', T3));
  eq(live(mergeCars(a, b).entries).filter(e => e.billId === 'L').length, 2);
});
