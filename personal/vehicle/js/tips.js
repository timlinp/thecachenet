// Tips: every piece of advice the app gives lives here, so the tone can be checked in one place.
//
// TONE RULE: tips are practical things someone can do this week, said like a friend would say them
// (call the lender, ask to move the due date, ask about a short plan). Never "make more money",
// "get a better job", "budget better", "cut back" or "spend less". tests/tips.test.js checks this.
import { h, money, openSheet, closeSheet } from './ui.js';

const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function whoToCall(kind, lender) {
  if (kind === 'carpayment') return lender || 'your lender';
  if (kind === 'insurance') return lender || 'your insurance company';
  return lender || 'them';
}

export function tipOverpaid({ kind, extra, amount, lender }) {
  if (kind === 'carpayment') {
    return `You paid ${money(extra)} more than the ${money(amount)} due. Call ${whoToCall(kind, lender)} and ask them to put the extra toward principal. Otherwise it may just count as early payment of next month.`;
  }
  return `You paid ${money(extra)} extra. Check your next statement shows it as a credit, or call ${whoToCall(kind, lender)} to make sure.`;
}

export function tipShort({ kind, stillDue, dueDate, lender }) {
  return `${money(stillDue)} is still due by ${day(dueDate)}. If that’s hard to cover, call ${whoToCall(kind, lender)} before the due date. Many will move the date or set up a short plan, and calling first usually avoids a late fee.`;
}

export function tipBeforePayday({ kind, dueDate, lender }) {
  return `Short? Call ${whoToCall(kind, lender)} before ${day(dueDate)}. Ask to move the due date or for a short plan.`;
}

/** A tip that stays until "Got it" (toasts vanish too fast). Does nothing when tips are turned off. */
export function showTip(ctx, title, text) {
  if (ctx.state.device.tips === false) return;
  openSheet(title, h('div', { class: 'form' }, h('p', {}, text),
    h('p', { class: 'small' }, 'You can turn tips off in ⚙ Pay & saving.'),
    h('div', { class: 'btnrow' }, h('button', { type: 'button', onclick: closeSheet }, 'Got it'))));
}
