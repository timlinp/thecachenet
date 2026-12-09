// Import log: a record of each file imported on this device (kept in device settings, last 20),
// shown after every import and on the Data screen, so you can check what came in.
import { h } from './ui.js';

export const LOG_LIMIT = 20;
export const FORMAT_LABEL = { old: 'Old tracker log', bundle: 'Vehicle bundle', car: 'Car file' };

export function saveImportLog(ctx, rec) {
  const rest = (ctx.state.device.importLog || []).filter(r => r.id !== rec.id);
  ctx.setDevice({ importLog: [structuredClone(rec), ...rest].slice(0, LOG_LIMIT) });
}

export const clearImportLog = ctx => ctx.setDevice({ importLog: [] });

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const when = iso => { const d = new Date(iso); return Number.isNaN(+d) ? iso : d.toLocaleString(); };

export function carLine(c) {
  if (c.action === 'not imported') return `${c.name}: not imported (closed without choosing)`;
  if (c.action === 'failed') return `${c.name}: not saved (${c.error || 'storage error'})`;
  const bits = [`${plural(c.added, 'new entry', 'new entries')}`];
  if (c.already) bits.push(`${c.already} already here`);
  if (c.lookalikes) bits.push(`${plural(c.lookalikes, 'matching entry', 'matching entries')} skipped`);
  const verb = c.action === 'merged' ? `merged into ${c.into}` : c.action === 'restored' ? 'restored' : 'added as a new car';
  return `${c.name}: ${verb} · ${bits.join(' · ')}`;
}

export function renderImportRecord(rec) {
  return h('div', { class: 'importrec' },
    h('p', {}, h('b', {}, rec.file || 'File'), h('small', {}, ` · ${FORMAT_LABEL[rec.format] || 'Unknown format'} · ${when(rec.at)}${rec.mode === 'restore' ? ' · restore' : ''}`)),
    rec.error ? h('p', { class: 'err' }, rec.error) : null,
    rec.cars?.length ? h('ul', {}, rec.cars.map(c => h('li', {}, carLine(c)))) : null,
    rec.skipped?.length ? h('details', {}, h('summary', { class: 'small' }, `${plural(rec.skipped.length, 'line')} in the file skipped`),
      h('ul', { class: 'small' }, rec.skipped.map(s => h('li', {}, s)))) : null,
    rec.noOdometer ? h('p', { class: 'small' }, 'Old tracker fuel logs have no odometer readings, so MPG can’t be worked out from them. Miles per tank are kept in each entry’s notes.') : null);
}
