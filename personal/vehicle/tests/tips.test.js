import { test, ok } from './harness.js';
import { tipOverpaid, tipShort, tipBeforePayday, whoToCall } from '../js/tips.js';

const has = (text, ...parts) => parts.forEach(p => ok(text.includes(p), `"${text}" should mention ${p}`));

test('overpaid car payment tip mentions principal and the lender', () => {
  has(tipOverpaid({ kind: 'carpayment', extra: 50, amount: 350, lender: 'Westlake Financial' }), '$50.00', 'principal', 'Westlake Financial');
});

test('overpaid other bill tip asks to check for a credit', () => {
  has(tipOverpaid({ kind: 'other', extra: 20, amount: 60 }), '$20.00', 'credit');
});

test('short tip names the amount, date and who to call', () => {
  has(tipShort({ kind: 'carpayment', stillDue: 50, dueDate: '2026-12-15' }), '$50.00', 'Dec 15', 'your lender', 'before');
  has(tipShort({ kind: 'insurance', stillDue: 40, dueDate: '2026-12-15' }), 'your insurance company');
});

test('before-payday tip suggests calling before the date', () => {
  has(tipBeforePayday({ kind: 'carpayment', dueDate: '2026-12-10', lender: 'Ally' }), 'Ally', 'before', 'Dec 10');
  ok(whoToCall('registration') === 'them');
});

test('tips never tell people to earn more or budget better', () => {
  const all = [
    tipOverpaid({ kind: 'carpayment', extra: 50, amount: 350 }), tipOverpaid({ kind: 'other', extra: 5, amount: 10 }),
    tipShort({ kind: 'carpayment', stillDue: 50, dueDate: '2026-12-15' }), tipShort({ kind: 'other', stillDue: 5, dueDate: '2026-12-15' }),
    tipBeforePayday({ kind: 'carpayment', dueDate: '2026-12-10' }), tipBeforePayday({ kind: 'insurance', dueDate: '2026-12-10' }),
  ];
  for (const t of all) for (const w of ['earn', 'income', 'job', 'budget', 'cut back', 'spend less']) ok(!t.toLowerCase().includes(w), `"${t}" contains "${w}"`);
});

test('cost screen sentences follow the tone rule', async () => {
  const { COST_TEXT } = await import('../js/costscreen.js');
  const all = Object.values(COST_TEXT);
  ok(all.length >= 8, 'has its sentences');
  for (const t of all) for (const w of ['earn', 'income', 'job', 'budget', 'cut back', 'spend less']) ok(!t.toLowerCase().includes(w), `"${t}" contains "${w}"`);
});
