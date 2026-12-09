// Share: show this car's code (QR + text), scan or paste another phone's code, send records, import a file.
import { newCar, mergeCars } from './model.js';
import { qrPayload, parseQr, makeBundle, parseImport, adoptCarId } from './share.js';
import { h, field, openSheet, closeSheet, toast } from './ui.js';
import { renderQr } from './qr.js';

let qrRender = renderQr; // vendored qrcode-generator; falls back to the text code if it throws
export function setQrRenderer(fn) { qrRender = fn; }

export function downloadText(filename, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function sendBundle(ctx, cars) {
  const { filename, text } = makeBundle(cars, id => ctx.repo.folderOf(id));
  const file = new File([text], filename, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename, text: 'Vehicle records from TheCache Vehicle Cost Tracker' }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  downloadText(filename, text);
  toast(`Downloaded ${filename}. Attach it to an email.`, 6000);
}

function carPicker(ctx, exceptId) {
  return h('select', {}, ctx.state.cars.filter(c => c.carId !== exceptId).map(c => h('option', { value: c.carId }, c.name)));
}

function onScanned(ctx, text) {
  const code = parseQr(text);
  if (!code) { toast('That isn’t a TheCache car code.'); return; }
  const existing = ctx.state.cars.find(c => c.carId === code.id);
  if (existing) { toast(`${existing.name} is already linked on this device.`); return; }
  const pick = carPicker(ctx);
  const body = h('div', { class: 'form' },
    h('p', {}, h('b', {}, code.name), code.by ? ` from ${code.by}` : ''),
    ctx.state.cars.length ? h('div', { class: 'box' }, h('p', {}, 'Merge with a car already on this phone. Records you send each other by file will then combine.'),
      field('Car on this phone', pick),
      h('button', { onclick: () => {
        const local = ctx.state.cars.find(c => c.carId === pick.value);
        const linked = adoptCarId(structuredClone(local), code.id);
        if (code.by && !linked.drivers.includes(code.by)) linked.drivers.push(code.by);
        const res = ctx.repo.relink(local.carId, linked);
        closeSheet();
        if (!res.ok) { toast(res.error, 9000); return; }
        ctx.state.cars = ctx.state.cars.map(c => (c.carId === local.carId ? linked : c));
        ctx.state.car = linked; ctx.setDevice({ lastCarId: linked.carId }); ctx.render();
        toast(`${linked.name} is now linked with ${code.by || 'the other phone'}.`);
      } }, 'Merge')) : null,
    h('div', { class: 'box' }, h('p', {}, 'Or keep it as your own, separate car.'),
      h('button', { class: 'ghost', onclick: () => {
        const car = newCar({ name: code.name, by: ctx.state.device.nickname || 'Me', now: ctx.now() });
        closeSheet(); ctx.commit(car); toast(`Added ${car.name}.`);
      } }, 'Keep as my own')));
  openSheet('Scanned car', body);
}

async function startScan(ctx, slot) {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) return false;
  let stream;
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const video = h('video', { playsinline: true, muted: true, class: 'scanvid' });
    video.srcObject = stream; slot.replaceChildren(video, h('button', { class: 'ghost', onclick: () => stop() }, 'Stop camera'));
    await video.play();
    let live = true;
    const stop = () => { live = false; stream.getTracks().forEach(t => t.stop()); slot.replaceChildren(); };
    ctx.state.stopCamera = stop;
    const tick = async () => {
      if (!live || !document.body.contains(video)) { stop(); return; }
      try { const codes = await detector.detect(video); if (codes[0]) { stop(); onScanned(ctx, codes[0].rawValue); return; } } catch { /* keep trying */ }
      setTimeout(tick, 300);
    };
    tick();
    return true;
  } catch {
    stream?.getTracks().forEach(t => t.stop());
    return false;
  }
}

function importFile(ctx, file, { replaceAll = false } = {}) {
  const reader = new FileReader();
  reader.onload = () => {
    const r = parseImport(String(reader.result));
    if (r.error) { toast(r.error, 8000); return; }
    if (replaceAll) {
      if (!confirm(`Replace everything on this device with the ${r.cars.length} car(s) in this file? Cars not in the file will be deleted.`)) return;
      const res = ctx.repo.replaceAll(r.cars);
      if (!res.ok) { toast(res.error + ' Your existing data was kept.', 9000); return; }
      ctx.state.cars = ctx.repo.loadAll(); ctx.state.car = ctx.state.cars[0] || null;
      if (ctx.state.car) ctx.setDevice({ lastCarId: ctx.state.car.carId });
      ctx.render(); toast('Restored from backup.');
      return;
    }
    const pending = [];
    for (const inc of r.cars) {
      const local = ctx.state.cars.find(c => c.carId === inc.carId);
      if (local) { ctx.commit(mergeCars(local, inc)); toast(`Merged records into ${local.name}.`); }
      else pending.push(inc);
    }
    const next = () => {
      const inc = pending.shift();
      if (!inc) return;
      const pick = carPicker(ctx);
      openSheet('Import car', h('div', { class: 'form' },
        h('p', {}, h('b', {}, inc.name), ` · ${inc.entries.filter(e => !e.deleted).length} entries`),
        h('button', { onclick: () => { closeSheet(); ctx.commit(inc); toast(`Added ${inc.name}.`); next(); } }, 'Add as a new car'),
        ctx.state.cars.length ? h('div', { class: 'box' }, field('Or merge into', pick), h('button', { class: 'ghost', onclick: () => {
          const local = ctx.state.cars.find(c => c.carId === pick.value);
          closeSheet(); ctx.commit(mergeCars(local, adoptCarId(inc, local.carId))); toast(`Merged into ${local.name}.`); next();
        } }, 'Merge')) : null));
    };
    next();
  };
  reader.onerror = () => toast('Could not read that file.');
  reader.readAsText(file);
}
export { importFile };

export function renderShare(main, ctx) {
  const car = ctx.state.car, nick = ctx.state.device.nickname;
  if (car) {
    const payload = qrPayload(car, nick);
    const qrBox = h('div', { class: 'qr' });
    if (qrRender) { try { qrBox.append(qrRender(payload)); } catch { /* fall back to text */ } }
    main.append(h('section', { class: 'box' }, h('h2', {}, 'Show code'),
      h('p', {}, 'Let another phone scan this to link ', h('b', {}, car.name), '. It holds only the car’s name and your nickname. No costs, no notes.'),
      qrBox, h('p', { class: 'center small' }, `${car.name} · from ${nick}`),
      h('details', {}, h('summary', { class: 'small' }, 'Code as text (for copy & paste)'), h('pre', { class: 'code' }, payload),
        h('button', { class: 'ghost mini', onclick: () => navigator.clipboard?.writeText(payload).then(() => toast('Code copied.'), () => toast('Copy failed: select the text instead.')) }, 'Copy'))));
  }

  const camSlot = h('div', { class: 'camslot' });
  const paste = h('textarea', { rows: 3, placeholder: 'Paste a car code here' });
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Scan a code'),
    h('p', {}, 'Scan the code on the other phone to link the same car. The camera is only used while scanning and nothing is saved.'),
    h('button', { onclick: async () => { if (!(await startScan(ctx, camSlot))) toast('Camera scanning isn’t available in this browser. Paste the code text below instead.', 6000); } }, 'Scan with camera'),
    camSlot, field('Or paste code text', paste), h('button', { class: 'ghost', onclick: () => onScanned(ctx, paste.value) }, 'Use pasted code')));

  if (car) main.append(h('section', { class: 'box' }, h('h2', {}, 'Send records'),
    h('p', {}, `Sends all of ${car.name}’s records as one file (${car.name}.tcvehicle.json). The other phone opens it with Import, and records merge without duplicates.`),
    h('button', { onclick: () => sendBundle(ctx, [car]) }, 'Send by email')));

  const file = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: e => { if (e.target.files[0]) importFile(ctx, e.target.files[0]); e.target.value = ''; } });
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Import a file'),
    h('p', {}, 'Open a .tcvehicle.json file someone sent you (or a backup). Matching cars merge; others can be added or merged.'),
    file, h('button', { class: 'ghost', onclick: () => file.click() }, 'Choose file…')));
}
export { sendBundle };
