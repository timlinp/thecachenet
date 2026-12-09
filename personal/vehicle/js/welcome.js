// One-time note for people trying the web alpha: what to test, and where to send problems and
// suggestions (Ko-fi). Shown once per device, after the nickname is set.
import { h, openSheet, closeSheet } from './ui.js';

export const FEEDBACK_URL = 'https://ko-fi.com/thecachenet';

export const TESTER_TEXT = {
  title: 'Thanks for testing!',
  lead: 'This is an early web alpha. It works, but it’s still being built, and you’re one of the first to try it.',
  ask: 'Please test it the way you’d really use it: add your car, log a fill-up, add your car payment and insurance, and see if the weekly numbers make sense.',
  report: 'Found a problem, something confusing, or have a suggestion? Send a message on Ko-fi. Every note gets read.',
  note: 'Your data stays on this device. Nothing is sent anywhere unless you share it yourself.',
  later: 'You can find this link any time at the bottom of the app: “Report a problem or suggestion”.',
};

export const shouldShowTester = device => !!device?.nickname && !device.testerSeen;

export function openTesterNote(ctx) {
  const done = () => { ctx.setDevice({ testerSeen: true }); closeSheet(); };
  openSheet(TESTER_TEXT.title, h('div', { class: 'form' },
    h('p', {}, TESTER_TEXT.lead),
    h('p', {}, TESTER_TEXT.ask),
    h('p', {}, TESTER_TEXT.report),
    h('p', { class: 'small' }, TESTER_TEXT.note),
    h('p', { class: 'small' }, TESTER_TEXT.later),
    h('div', { class: 'btnrow' },
      h('a', { class: 'btn', href: FEEDBACK_URL, target: '_blank', rel: 'noopener', onclick: () => ctx.setDevice({ testerSeen: true }) }, 'Open Ko-fi'),
      h('button', { type: 'button', class: 'ghost', onclick: done }, 'Start testing'))));
}
