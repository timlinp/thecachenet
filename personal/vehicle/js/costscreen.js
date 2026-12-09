// "What this car costs": per week now, what's been spent, the loan start to finish, the next
// 5 years and the life of the car, each with what drives it.
// Tone rule (same as tips.js): plain numbers and what moves them. Never "spend less", "cut back",
// "budget", "earn", "income" or "job".
import { weeklyBreakdown, spentSoFar, loanTotals, project, latestOdometer } from './calc.js';
import { lifeOf, live } from './model.js';
import { h, money, openSheet } from './ui.js';

export const COST_TEXT = {
  intro: 'Worked out from what you’ve logged. The more you log, the closer these get.',
  noLoanLength: 'Add the loan length to see the loan total.',
  noFuelYet: 'Gas shows once you’ve logged a few fill-ups.',
  noSpending: 'Nothing logged yet.',
  highMileage: 'Past 150,000 mi, most cars also need repairs like a water pump, shocks and struts or an alternator. The high end of the range allows for that.',
  needOdometer: 'Log an odometer reading with a fill-up to see the cost to the end of the car’s life.',
  pastLife: 'This car is already past its expected life. Every mile from here is extra; the next-5-years view still applies.',
  gas: 'Gas price: from the lowest to the highest you paid in the last year.',
  miles: 'Miles driven: from your slowest to your busiest 4 weeks lately.',
  repairs: 'Repair costs: how your shop bills compared with the estimates (±20% until a few are logged).',
  rangeNote: 'Payments, insurance and other fixed bills don’t change the range.',
};

const whole = n => money(Math.round(n)).replace(/\.00$/, '');
const miles = n => Math.round(n).toLocaleString('en-US');
const cents = n => (n * 100).toFixed(1) + '¢';
const nice = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const monthYear = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
const line = (a, b) => h('div', { class: 'row-line' }, h('span', {}, a), h('span', {}, b));
const box = (title, ...kids) => h('section', { class: 'box' }, h('h2', {}, title), ...kids);
const small = t => h('p', { class: 'small' }, t);

export function openCostSheet(ctx) {
  const car = ctx.state.car, today = ctx.today();
  const wk = weeklyBreakdown(car, today), spent = spentSoFar(car, today);
  const five = project(car, today, { years: 5 });
  const parts = [['payment', wk.payment], ['insurance', wk.insurance], ['gas', wk.gas], ['upkeep', wk.upkeep], ['other', wk.other]]
    .filter(([, v]) => v > 0).map(([k, v]) => `${k} ${money(v)}`).join(' · ');

  const out = [small(COST_TEXT.intro)];
  out.push(box('Per week now',
    h('p', {}, `About ${money(wk.total)} a week${parts ? ': ' + parts : ''}`),
    line('Per month', money(wk.perMonth)),
    line('Per mile', wk.perMile ? cents(wk.perMile) : '—'),
    five.noFuelYet ? small(COST_TEXT.noFuelYet) : null));

  out.push(box('What you’ve actually spent', ...(spent.since ? [
    line(`Since ${nice(spent.since)}`, money(spent.total)),
    line('Per month', money(spent.perMonth)),
    line('Per mile', spent.perMile ? cents(spent.perMile) : '—'),
  ] : [small(COST_TEXT.noSpending)])));

  const loanBill = live(car.bills || []).find(b => b.kind === 'carpayment');
  if (loanBill) {
    const t = loanTotals(loanBill, car);
    out.push(box('The loan, start to finish', ...(t ? [
      h('p', {}, `${t.termCount} payments × ${money(t.payment)} = ${whole(t.total)}`),
      line(`Paid so far (${t.paidCount})`, money(t.paid)),
      line(`Left (${t.leftCount})`, money(t.left)),
      line('Last payment', t.lastDate ? nice(t.lastDate) : 'paid off'),
      t.borrowed != null ? small(`Borrowed about ${whole(t.borrowed)} · interest about ${whole(t.interest)}` +
        (Number(loanBill.loan.down) > 0 ? ` · with ${whole(Number(loanBill.loan.down))} down, the car costs ${whole(t.allIn)} in all.` : '.')) : null,
    ] : [small(COST_TEXT.noLoanLength)])));
  }

  out.push(box('Next 5 years',
    h('p', {}, h('strong', {}, whole(five.mid)), h('span', { class: 'small' }, `  range ${whole(five.low)} – ${whole(five.high)}`)),
    ...five.years.map(y => line(`Year to ${monthYear(y.until)}`, `${whole(y.total)} · ${miles(y.miles)} mi`)),
    five.payoff && five.payoff.date <= five.endDate
      ? small(`Car payments end ${nice(five.payoff.date)}. After that, about ${whole(five.payoff.weeklyAfter)} a week.`) : null));

  const life = lifeOf(car), odo0 = latestOdometer(car), odo = odo0 || 0;
  const lifeLines = [life.low, life.high].filter((m, i, a) => a.indexOf(m) === i && m > odo).map(m => {
    const p = project(car, today, { toMiles: m }), driven = p.endMiles - odo;
    if (!p.years.length) return small(`To ${miles(m)} mi: needs a few odometer readings first.`);
    return line(`To ${miles(m)} mi (about ${monthYear(p.endDate)})`, `${whole(p.mid)}${driven > 0 ? ' · ' + cents(p.mid / driven) + ' a mile' : ''}`);
  });
  out.push(box('Life of the car', ...(odo0 == null ? [small(COST_TEXT.needOdometer)] : lifeLines.length ? lifeLines : [small(COST_TEXT.pastLife)]), small(COST_TEXT.highMileage)));

  const pm = (lo, hi, f) => `${f(lo)} – ${f(hi)}`;
  out.push(box('What could move these numbers',
    line(COST_TEXT.gas, `± ${whole(five.spread.gas / 2)}`), small(pm(five.drivers.gas[0], five.drivers.gas[1], v => money(v) + '/gal')),
    line(COST_TEXT.miles, `± ${whole(five.spread.miles / 2)}`), small(pm(five.drivers.miles[0], five.drivers.miles[1], v => miles(v) + ' mi/wk')),
    line(COST_TEXT.repairs, `± ${whole(five.spread.repairs / 2)}`), small(pm(five.drivers.repairs[0], five.drivers.repairs[1], v => Math.round(v * 100) + '%') + ' of estimates'),
    small(COST_TEXT.rangeNote)));

  openSheet(`What ${car.name} costs`, h('div', { class: 'cost' }, ...out.filter(Boolean)));
}
