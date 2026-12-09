// Pay & saving settings (per device): how often you're paid, your first payday, and how saving
// is worked out (steady amount, or savings jars you fill with whatever you can each payday).
import { budgetOf } from './calc.js';
import { h, field, openSheet, closeSheet, toast } from './ui.js';

export const JARS_READY = true;

export function openBudgetSettings(ctx) {
  const b = budgetOf(ctx.state.device, ctx.today());
  const every = h('select', {}, [['week', 'Weekly'], ['2weeks', 'Every 2 weeks']].map(([v, l]) => h('option', { value: v, selected: v === b.every }, l)));
  const start = h('input', { type: 'date', value: b.start, required: true });
  const tips = h('input', { type: 'checkbox', checked: ctx.state.device.tips !== false });
  const radio = (value, title, text, disabled = false) => h('label', { class: 'choice' + (disabled ? ' off' : '') },
    h('input', { type: 'radio', name: 'method', value, checked: b.method === value, disabled }), h('span', {}, h('b', {}, title), h('small', {}, text)));
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!start.value) return;
    const method = form.querySelector('input[name=method]:checked')?.value || 'steady';
    ctx.setDevice({ pay: { every: every.value, start: start.value }, method, tips: tips.checked });
    closeSheet(); ctx.render(); toast('Pay & saving updated.');
  } }, h('div', { class: 'grid2' }, field('Paid', every), field('A payday', start, 'Any past or upcoming payday.')),
    h('fieldset', { class: 'choices' }, h('legend', {}, 'Saving method'),
      radio('steady', 'Steady', 'The same amount every paycheck, worked out from each item’s cost and how often it comes up.'),
      radio('jars', 'Savings jars', JARS_READY ? 'Put aside what you can each payday ($20 one time, $3 the next); the app splits it by priority and tracks each jar.'
        : 'Coming in the next update: put aside what you can each payday and the app splits it.', !JARS_READY)),
    h('label', { class: 'field row' }, tips, h('span', {}, 'Show tips after payments and before paydays')),
    h('button', { type: 'submit' }, 'Save'));
  openSheet('Pay & saving', form);
}
