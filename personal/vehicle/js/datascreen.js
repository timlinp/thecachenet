// Your data: every file, readable as plain JSON, downloadable; full backup and restore.
import { makeBundle } from './share.js';
import { h, openSheet } from './ui.js';
import { downloadText, importFile } from './sharescreen.js';
import { renderImportRecord, clearImportLog, LOG_LIMIT } from './importlog.js';

const size = n => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

export function renderData(main, ctx) {
  const files = ctx.repo.files();
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Your data'),
    h('p', {}, 'Everything is stored as plain text JSON files, one folder per car: ', h('code', {}, '<Car>/<Car>_Car.json'), ', one ',
      h('code', {}, '<Car>_YYYY-MM.json'), ' per month, and ', h('code', {}, '<Car>_Maintenance.json'), '.'),
    h('p', {}, 'In this web version they live in this browser’s storage on this device only. Download them to keep a copy or open them in any text editor. In the Android app they’ll be in ',
      h('code', {}, 'Documents/TheCache'), ', readable with the Files app.'),
    h('p', { class: 'small' }, `No account needed. Nickname on this device: ${ctx.state.device.nickname || '—'}.`)));

  main.append(h('section', { class: 'box' }, h('h2', {}, `Files (${files.length})`),
    h('div', { class: 'list' }, files.length ? files.map(f => h('div', { class: 'entry' },
      h('span', {}, f.path.split('/').pop(), h('small', {}, `${f.path} · ${size(f.size)}`)),
      h('span', { class: 'amt' },
        h('button', { class: 'ghost mini', onclick: () => {
          let pretty = f.text; try { pretty = JSON.stringify(JSON.parse(f.text), null, 2); } catch { /* show raw */ }
          openSheet(f.path.split('/').pop(), h('pre', {}, pretty));
        } }, 'View raw'),
        h('button', { class: 'ghost mini', onclick: () => downloadText(f.path.split('/').pop(), f.text) }, 'Download')))) : h('p', { class: 'small' }, 'No files yet.'))));

  const restore = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: e => { if (e.target.files[0]) importFile(ctx, e.target.files[0], { replaceAll: true }); e.target.value = ''; } });
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Backup'),
    h('p', {}, 'Download everything as one file to move to a new phone or keep as a backup. Restoring replaces everything on this device.'),
    h('div', { class: 'btnrow' },
      h('button', { disabled: !ctx.state.cars.length, onclick: () => { const b = makeBundle(ctx.state.cars, id => ctx.repo.folderOf(id)); downloadText('TheCache-vehicles.tcvehicle.json', b.text); } }, 'Download everything'),
      restore, h('button', { class: 'danger', onclick: () => restore.click() }, 'Restore from backup…')),
    h('p', { class: 'small' }, 'To add a log from the old tracker without replacing anything, use Share → Import a file.')));

  const log = ctx.state.device.importLog || [];
  main.append(h('section', { class: 'box' }, h('h2', {}, `Import log (${log.length})`),
    h('p', { class: 'small' }, `Each file imported on this device, newest first (last ${LOG_LIMIT} kept).`),
    log.length ? h('div', { class: 'list' }, log.map((rec, i) => h('details', { class: 'importlog', open: i === 0 },
      h('summary', {}, rec.file || 'File', h('small', {}, ` · ${new Date(rec.at).toLocaleString()}${rec.error ? ' · failed' : ''}`)),
      renderImportRecord(rec)))) : h('p', { class: 'small' }, 'Nothing imported yet.'),
    log.length ? h('button', { class: 'ghost mini', onclick: () => { if (confirm('Clear the import log? Your car data is not affected.')) { clearImportLog(ctx); ctx.render(); } } }, 'Clear log') : null));
}
