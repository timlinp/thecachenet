import { PIECES, DIRS, CELL_PIECES, GAME, LAYER_H, pieceTriangles, triPrism, triPrismEdges, registerPiece, unregisterPiece } from './pieces.js';
import { SHAPE_TYPES, buildGrid, bounds, countPieces, key, parseKey, cleanTris, triVerts, triTarget, applyTri, claimPlan, cleanWalls, wallTarget, applyWall, wallTris, wallPoint, wallRot, floorRange, edgeFrame, edgeTris } from './model.js';
import { toOBJ, toSTL, visibleTriangles } from './export.js';
import { parseFModel, MAX_TRIS } from './fmodel.js';
import { planSheetSVG, fmtM } from './sheet.js';
import { STARTERS, makePrebuilt, placePrebuilt, cleanLibrary, moveGroup } from './library.js';
const MAX_DIM = 200, MAX_POS = 999, MAX_WALL = 20;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const $ = (id) => document.getElementById(id);
const STORE = 'blockplanner.v1';
const BUILTIN = new Set(Object.keys(PIECES));
let tool = 'cells';
let moveTogether = true; // editing X/Z/Up of a placed prebuilt's shape moves all its shapes
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- state ----------
let uid = 1;
const mk = (o) => {
  const s = Object.assign({ name: SHAPE_TYPES[o.type || 'box'], type: 'box', mode: 'add',
    x: 0, y: 0, z: 0, w: 4, d: 4, h: 4, lock: false, ratio: null, hollow: false, wall: 1 }, o);
  if (!s.id) s.id = 's' + (uid++);
  return s;
};

// A new plan: one foundation to build on. The old demo pieces now live in the Prebuilt shapes list.
function demo() {
  return {
    smooth: 'all', floor: 1, overrides: {}, custom: [], walls: [], consoleFloor: null, tris: [],
    shapes: [mk({ name: 'Foundation', w: 12, d: 10, h: 2 })],
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.shapes)) return sanitize(s);
  } catch (e) { /* fall through */ }
  return demo();
}
function sanitize(s) {
  const num = (v, d, min = -MAX_POS, max = MAX_POS) => Number.isFinite(+v) ? clamp(Math.round(+v), min, max) : d;
  const dim = (v) => num(v, 1, 1, MAX_DIM);
  const seen = new Set();
  const shapes = s.shapes.filter(o => o && typeof o === 'object').map(o => mk({
    id: /^s\d+$/.test(o.id) && !seen.has(o.id) ? (seen.add(o.id), uid = Math.max(uid, +o.id.slice(1) + 1), o.id) : undefined,
    name: String(o.name ?? 'Shape').slice(0, 60), type: SHAPE_TYPES[o.type] ? o.type : 'box', mode: o.mode === 'cut' ? 'cut' : 'add',
    x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0), w: dim(o.w), d: dim(o.d), h: dim(o.h),
    lock: !!o.lock, ratio: Array.isArray(o.ratio) && o.ratio.length === 3 ? o.ratio.map(dim) : null, hollow: !!o.hollow, wall: num(o.wall, 1, 1, MAX_WALL),
    group: /^g[\w-]{1,24}$/.test(o.group) ? o.group : undefined,
  }));
  const custom = cleanCustom(s.custom);
  syncCustom(custom);
  const overrides = {};
  for (const [k, v] of Object.entries(s.overrides || {}))
    if (/^-?\d+,-?\d+,-?\d+$/.test(k) && v && (v.piece === null || CELL_PIECES.includes(v.piece) || custom.some(c => c.id === v.piece))) overrides[k] = { piece: v.piece, rot: num(v.rot, 0, 0) % 4 };
  const tris = cleanTris((Array.isArray(s.tris) ? s.tris : []).slice(0, 50000).map(t => t && typeof t === "object" && { ...t, y: num(t.y, NaN) }));
  const walls = cleanWalls(s.walls);
  const consoleFloor = s.consoleFloor === null || s.consoleFloor === undefined || s.consoleFloor === '' ? null : num(s.consoleFloor, null);
  return { shapes, overrides, tris, walls, consoleFloor, custom, smooth: ['off', 'steep', 'all'].includes(s.smooth) ? s.smooth : 'all', floor: num(s.floor, 0) };
}

// ---------- imported pieces (from FModel) ----------
// state.custom = [{ id: 'c_SM_Foundation', name, color, tris }]; tris in cell coords, as parseFModel returns them.
const okPt = (p) => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(n) && Math.abs(n) <= 20);
function cleanCustom(list) {
  const out = [], ids = new Set();
  for (const c of Array.isArray(list) ? list.slice(0, 100) : []) {
    if (!c || !/^c_[\w-]{1,60}$/.test(c.id) || ids.has(c.id) || !Array.isArray(c.tris)) continue;
    const tris = c.tris.slice(0, MAX_TRIS).filter(t => Array.isArray(t) && t.length === 3 && t.every(okPt));
    if (!tris.length) continue;
    ids.add(c.id);
    out.push({ id: c.id, name: String(c.name ?? c.id).slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#c97b4a', tris,
      ...(c.note ? { note: String(c.note).slice(0, 200) } : {}) });
  }
  return out;
}
function syncCustom(list) {
  for (const id of Object.keys(PIECES)) if (PIECES[id].custom && !list.some(c => c.id === id)) unregisterPiece(id);
  for (const c of list) registerPiece(c.id, c);
}
const PALETTE = ['#c97b4a', '#6f8fd8', '#b5a642', '#d35d9b', '#4aa7a0', '#8c6bd1', '#d08f3a', '#5fa35f'];
function sizeOf(tris) {
  const v = tris.flat(), span = (i) => Math.max(...v.map(p => p[i])) - Math.min(...v.map(p => p[i]));
  const r = (n) => (Math.round(n * 100) / 100).toString();
  return `${r(span(0) * GAME.cell)} × ${r(span(2) * GAME.cell)} m, ${r(span(1) * GAME.layer)} m tall`;
}

let state = load();
let sel = state.shapes[0]?.id || null;
let grid = new Map(), bnd = null, claim = null;
const undoStack = []; let lastPush = 0;

function snapshot() { return JSON.stringify(state); }
function pushUndo(force) {
  const now = performance.now();
  if (!force && now - lastPush < 700) return;
  lastPush = now; undoStack.push(snapshot()); if (undoStack.length > 60) undoStack.shift();
  $('undo').disabled = false;
}
function undo() {
  const s = undoStack.pop(); if (!s) return;
  state = sanitize(JSON.parse(s)); if (!state.shapes.find(x => x.id === sel)) sel = state.shapes[0]?.id || null;
  $('undo').disabled = !undoStack.length; lastPush = 0; refresh(true);
}
function save() { try { localStorage.setItem(STORE, snapshot()); } catch (e) { /* storage off */ } }

// ---------- shapes panel ----------
$('newType').innerHTML = Object.entries(SHAPE_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
function renderList() {
  $('shapeList').innerHTML = state.shapes.map(s => `<li data-id="${s.id}" class="${s.id === sel ? 'on' : ''}">
    <span class="nm">${esc(s.name)}</span><span class="tag ${s.mode === 'cut' ? 'cut' : ''}">${s.mode === 'cut' ? 'cut' : SHAPE_TYPES[s.type]}</span></li>`).join('')
    || '<li class="hint">No shapes yet — add one below.</li>';
}
$('shapeList').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) { sel = li.dataset.id; renderList(); renderEditor(); } });

const gcd = (a, b) => b ? gcd(b, a % b) : a;
function ratioText(s) { const g = gcd(gcd(s.w, s.d), s.h) || 1; return `${s.w / g} : ${s.d / g} : ${s.h / g}`; }

function renderEditor() {
  const s = state.shapes.find(x => x.id === sel);
  const ed = $('editor');
  if (!s) { ed.innerHTML = '<p class="hint">Select a shape to edit it.</p>'; return; }
  const n = (f, l) => `<label>${l}<input type="number" data-f="${f}" value="${s[f]}" ${'wdh'.includes(f) || f === 'wall' ? 'min="1"' : ''} max="200"></label>`;
  ed.innerHTML = `
    <label class="lbl">Name<input type="text" data-f="name" value="${esc(s.name)}" maxlength="60"></label>
    <label class="lbl">Shape<select data-f="type">${Object.entries(SHAPE_TYPES).map(([k, v]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="seg" role="group" aria-label="Add or cut"><button data-mode="add" class="${s.mode === 'add' ? 'on' : ''}">Add blocks</button><button data-mode="cut" class="${s.mode === 'cut' ? 'on' : ''}">Cut away</button></div>
    <div><div class="lbl">Position (corner, in cubes)</div><div class="g3">${n('x', 'X')}${n('z', 'Z')}${n('y', 'Up (Y)')}</div>
      ${s.group ? `<label class="chk"><input type="checkbox" id="moveGroup" ${moveTogether ? 'checked' : ''}> Move its whole prebuilt (${state.shapes.filter(o => o.group === s.group).length} shapes)</label>` : ''}</div>
    <div><div class="lbl">Size (cubes)</div><div class="g3">${n('w', 'Width')}${n('d', 'Depth')}${n('h', 'Height')}</div></div>
    <div class="row" style="align-items:center;justify-content:space-between">
      <label class="chk"><input type="checkbox" data-f="lock" ${s.lock ? 'checked' : ''}> Lock ratio</label>
      <span><span class="hint">W : D : H</span> <span class="ratio" id="ratioOut">${ratioText(s)}</span></span>
    </div>
    <div class="row" style="align-items:center">
      <label class="chk"><input type="checkbox" data-f="hollow" ${s.hollow ? 'checked' : ''}> Hollow</label>
      <label class="chk" style="margin-left:auto">Wall <input type="number" data-f="wall" value="${s.wall}" min="1" max="20" style="width:70px" ${s.hollow ? '' : 'disabled'}></label>
    </div>
    <div class="row">
      <button class="btn ghost small" data-act="up">Move up</button><button class="btn ghost small" data-act="down">Move down</button>
      <button class="btn ghost small" data-act="dup">Duplicate</button><button class="btn ghost small" data-act="del">Delete</button>
    </div>`;
}

function editShape(s, f, raw) {
  pushUndo();
  if (f === 'name') s.name = raw;
  else if (f === 'type') { if (s.name === SHAPE_TYPES[s.type]) s.name = SHAPE_TYPES[raw]; s.type = raw; }
  else if (f === 'lock') { s.lock = raw; s.ratio = raw ? [s.w, s.d, s.h] : null; }
  else if (f === 'hollow') s.hollow = raw;
  else {
    let v = Math.round(+raw); if (!Number.isFinite(v)) return;
    v = 'wdh'.includes(f) ? clamp(v, 1, MAX_DIM) : f === 'wall' ? clamp(v, 1, MAX_WALL) : clamp(v, -MAX_POS, MAX_POS);
    if ('xyz'.includes(f) && s.group && moveTogether) moveGroup(state.shapes, s.group, { [f]: v - s[f] });
    else if (s.lock && s.ratio && 'wdh'.includes(f)) {
      const i = 'wdh'.indexOf(f), k = v / s.ratio[i];
      ['w', 'd', 'h'].forEach((g, j) => { s[g] = j === i ? v : clamp(Math.round(s.ratio[j] * k), 1, MAX_DIM); });
    } else s[f] = v;
  }
  refresh();
}
$('editor').addEventListener('input', e => {
  const t = e.target, s = state.shapes.find(x => x.id === sel); if (!s || !t.dataset.f) return;
  if (t.type === 'checkbox' || t.tagName === 'SELECT') return;
  if (t.type === 'number' && t.value === '') return;
  editShape(s, t.dataset.f, t.value);
  if (t.dataset.f === 'name') renderList();
  else syncEditorNumbers(s, t);
});
$('editor').addEventListener('change', e => {
  const t = e.target, s = state.shapes.find(x => x.id === sel); if (!s || !t.dataset.f) return;
  if (t.type === 'checkbox') { editShape(s, t.dataset.f, t.checked); renderEditor(); renderList(); }
  else if (t.tagName === 'SELECT') { editShape(s, t.dataset.f, t.value); renderList(); renderEditor(); }
  else if (t.type === 'number') { if (t.value === '') t.value = s[t.dataset.f]; lastPush = 0; }
});
function syncEditorNumbers(s, except) {
  for (const inp of $('editor').querySelectorAll('input[type=number]')) if (inp !== except) inp.value = s[inp.dataset.f];
  $('ratioOut').textContent = ratioText(s);
}
$('editor').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = state.shapes.findIndex(x => x.id === sel); if (i < 0) return;
  const s = state.shapes[i]; pushUndo(true);
  if (b.dataset.mode) { s.mode = b.dataset.mode; }
  else if (b.dataset.act === 'up' && i > 0) state.shapes.splice(i - 1, 0, state.shapes.splice(i, 1)[0]);
  else if (b.dataset.act === 'down' && i < state.shapes.length - 1) state.shapes.splice(i + 1, 0, state.shapes.splice(i, 1)[0]);
  else if (b.dataset.act === 'dup') { const c = mk({ ...s, id: undefined, group: undefined, name: s.name + ' copy', x: s.x + 2, ratio: s.ratio && [...s.ratio] }); state.shapes.splice(i + 1, 0, c); sel = c.id; }
  else if (b.dataset.act === 'del') { state.shapes.splice(i, 1); sel = state.shapes[Math.min(i, state.shapes.length - 1)]?.id || null; }
  renderList(); renderEditor(); refresh();
});
$('addShape').addEventListener('click', () => {
  pushUndo(true);
  const t = $('newType').value, b = bnd;
  const s = mk({ type: t, x: b ? b.maxX + 2 : 0, z: b ? b.minZ : 0, y: 0 });
  state.shapes.push(s); sel = s.id; renderList(); renderEditor(); refresh();
});

// ---------- prebuilt shapes (the user's own library, kept apart from any one plan) ----------
const LIB = 'blockplanner.lib.v1';
let library = (() => { try { const v = JSON.parse(localStorage.getItem(LIB)); if (Array.isArray(v)) return cleanLibrary(v); } catch (e) { /* none yet */ } return cleanLibrary(STARTERS); })();
function saveLib() { try { localStorage.setItem(LIB, JSON.stringify(library)); } catch (e) { $('pbMsg').textContent = 'Could not save the list in this browser.'; } }
function pbSize(p) {
  const hi = (f, d) => Math.max(...p.shapes.map(s => s[f] + s[d]));
  return `${hi('x', 'w')} × ${hi('z', 'd')} blocks, ${hi('y', 'h')} floor${hi('y', 'h') > 1 ? 's' : ''} tall`;
}
let armedDelete = null;
function renderLib() {
  $('pbList').innerHTML = library.map(p => `<li data-id="${esc(p.id)}"><span class="nm">${esc(p.name)}<br><span class="meta">${p.shapes.length} shape${p.shapes.length > 1 ? 's' : ''} · ${pbSize(p)}</span></span>
    <button type="button" class="btn small" data-pb="add">Add</button><button type="button" class="btn ghost small" data-pb="del">${armedDelete === p.id ? 'Delete?' : '×'}</button></li>`).join('')
    || '<li class="hint">No prebuilts. Save some shapes below, or restore the starters.</li>';
}
$('pbList').addEventListener('click', e => {
  const b = e.target.closest('button[data-pb]'), li = b && b.closest('li[data-id]'); if (!li) return;
  const p = library.find(x => x.id === li.dataset.id); if (!p) return;
  if (b.dataset.pb === 'del') {
    if (armedDelete !== p.id) { armedDelete = p.id; renderLib(); return; } // ask once: click again to delete
    library = library.filter(x => x !== p); armedDelete = null; saveLib(); renderLib(); $('pbMsg').textContent = `Deleted "${p.name}".`; return;
  }
  armedDelete = null; pushUndo(true);
  const b0 = bnd, group = 'g' + Date.now().toString(36);
  const added = placePrebuilt(p, { x: b0 ? b0.maxX + 2 : 0, y: b0 ? b0.minY : 0, z: b0 ? b0.minZ : 0 }, group).map(s => mk(s));
  state.shapes.push(...added); sel = added[0].id; moveTogether = true;
  renderList(); renderEditor(); renderLib(); refresh();
  $('pbMsg').textContent = `Added "${p.name}" beside the build. Change its X, Z or Up to move all its parts together.`;
});
function savePrebuilt(shapes, fallback) {
  if (!shapes.length) { $('pbMsg').textContent = 'Nothing to save yet.'; return; }
  if (library.length >= 100) { $('pbMsg').textContent = 'The list is full (100). Delete one first.'; return; }
  const name = $('pbName').value.trim() || fallback;
  library.push(makePrebuilt(name, shapes)); saveLib(); renderLib();
  $('pbName').value = ''; $('pbMsg').textContent = `Saved "${name.slice(0, 60)}" to your prebuilts.`;
}
$('pbSaveSel').addEventListener('click', () => {
  const s = state.shapes.find(x => x.id === sel);
  if (!s) { $('pbMsg').textContent = 'Select a shape first.'; return; }
  savePrebuilt(s.group ? state.shapes.filter(o => o.group === s.group) : [s], s.name); // a placed prebuilt saves whole
});
$('pbSaveAll').addEventListener('click', () => savePrebuilt(state.shapes, 'My build'));
$('pbRestore').addEventListener('click', () => {
  const have = new Set(library.map(p => p.id)), back = STARTERS.filter(p => !have.has(p.id));
  library = cleanLibrary([...back, ...library]);
  saveLib(); renderLib(); $('pbMsg').textContent = back.length ? `Restored ${back.length} starter${back.length > 1 ? 's' : ''}.` : 'All starters are already in the list.';
});
$('newPlan').addEventListener('click', () => {
  // blank: no shapes, walls, triangles or hand edits; imported pieces, the console floor and the Edges choice stay
  pushUndo(true);
  state = { ...demo(), shapes: [], floor: 0, custom: state.custom, consoleFloor: state.consoleFloor, smooth: state.smooth };
  sel = null; refresh(true);
  $('pbMsg').textContent = 'Started a blank plan (Undo brings the old one back). Add a shape or a prebuilt to begin.';
});
$('editor').addEventListener('change', e => { if (e.target.id === 'moveGroup') moveTogether = e.target.checked; });
renderLib();

// ---------- header controls ----------
$('smooth').addEventListener('change', e => { pushUndo(true); state.smooth = e.target.value; refresh(); });
$('undo').addEventListener('click', undo);
// Controls box: remember whether it was hidden.
try { if (localStorage.getItem('blockplanner.help') === 'closed') $('help').open = false; } catch (e) { /* storage off */ }
$('help').addEventListener('toggle', () => { try { localStorage.setItem('blockplanner.help', $('help').open ? 'open' : 'closed'); } catch (e) { /* storage off */ } });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.matches('input[type=text],input[type=number]')) { e.preventDefault(); undo(); }
});
$('clearEdits').addEventListener('click', () => { pushUndo(true); state.overrides = {}; refresh(); });
$('consoleFloor').addEventListener('change', e => {
  const v = e.target.value.trim(), n = Math.round(+v);
  pushUndo(true); state.consoleFloor = v === '' || !Number.isFinite(n) ? null : clamp(n, -MAX_POS, MAX_POS);
  e.target.value = state.consoleFloor ?? ''; refresh();
});

// ---------- floors ----------
function setFloor(f) {
  const { lo, hi } = floorRange(bnd);
  state.floor = Math.max(lo, Math.min(hi, f));
  $('floor').min = lo; $('floor').max = hi; $('floor').value = state.floor;
  const empty = bnd && (state.floor > bnd.maxY || state.floor < bnd.minY);
  $('floorLbl').textContent = `Floor ${state.floor}` + (!bnd ? '' : empty ? ' (new, empty)' : ` of ${bnd.minY}–${bnd.maxY}`);
  drawPlan(); renderParts(); scene3d?.update(grid, bnd, state.floor); save();
}
$('floor').addEventListener('input', e => setFloor(+e.target.value));
$('floorUp').addEventListener('click', () => setFloor(state.floor + 1));
$('floorDown').addEventListener('click', () => setFloor(state.floor - 1));

// ---------- plan ----------
const plan = $('plan'); const pctx = plan.getContext('2d');
let planGeo = null;
// Resolve a CSS colour variable to rgb() (canvas and three.js cannot read light-dark()).
const probe = document.createElement('i'); probe.hidden = true; document.body.appendChild(probe);
function cssVar(n) { probe.style.color = `var(${n})`; return getComputedStyle(probe).color; }
function drawPlan() {
  const W = plan.clientWidth, H = plan.clientHeight, dpr = devicePixelRatio || 1;
  if (!W) return;
  plan.width = W * dpr; plan.height = H * dpr; pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pctx.clearRect(0, 0, W, H);
  const b = bnd || { minX: 0, maxX: 7, minZ: 0, maxZ: 7 };
  const x0 = b.minX - 1, z0 = b.minZ - 1, nx = b.maxX - b.minX + 3, nz = b.maxZ - b.minZ + 3;
  // left/top: block numbers; right/bottom: metre dimension lines and the scale bar
  const pad = 22, padR = 24, padB = 40;
  const cs = Math.max(4, Math.min((W - pad - padR) / nx, (H - pad - padB) / nz));
  const ox = pad + ((W - pad - padR) - cs * nx) / 2, oz = pad + ((H - pad - padB) - cs * nz) / 2;
  planGeo = { x0, z0, nx, nz, cs, ox, oz }; plan.dataset.geo = JSON.stringify(planGeo);
  const ink = cssVar('--ink'), line = cssVar('--line'), mute = cssVar('--mute');
  const y = state.floor;
  // only visit cells on this floor and the one below (cost follows the build, not its spread)
  const here = [], below = [];
  for (const [k, c] of grid) { const p = parseKey(k); if (p[1] === y) here.push([p, c, k]); else if (p[1] === y - 1) below.push(p); }
  pctx.fillStyle = mute; pctx.globalAlpha = .18;
  for (const [x, , z] of below) if (!grid.has(key(x, y, z))) pctx.fillRect(ox + (x - x0) * cs, oz + (z - z0) * cs, cs, cs);
  pctx.globalAlpha = 1;
  for (const [[x, , z], c, k] of here) {
    const px = ox + (x - x0) * cs, pz = oz + (z - z0) * cs;
    if (PIECES[c.piece].custom || PIECES[c.piece].outline) drawFootprint(c, px, pz, cs);
    else { pctx.fillStyle = PIECES[c.piece].color; pctx.fillRect(px, pz, cs, cs); drawMark(c, px, pz, cs); }
    if (state.overrides[k]) { pctx.strokeStyle = ink; pctx.lineWidth = 2; pctx.strokeRect(px + 2, pz + 2, cs - 4, cs - 4); }
  }
  drawTris(y, ox, oz, x0, z0, cs, ink);
  drawMetres(b, ox, oz, x0, z0, nx, nz, cs, ink, mute);
  // base-claim tiles (10 x 10 each), clipped to the plan area
  if (claim?.tiles.length) {
    pctx.save(); pctx.beginPath(); pctx.rect(ox, oz, nx * cs, nz * cs); pctx.clip();
    pctx.strokeStyle = claim.fits ? '#2e7d6b' : '#b03a2e'; pctx.lineWidth = 2; pctx.setLineDash([6, 4]);
    for (const t of claim.tiles) pctx.strokeRect(ox + (t.x - x0) * cs, oz + (t.z - z0) * cs, t.w * cs, t.d * cs);
    pctx.restore();
  }
  // grid lines: skip when cells are too small to read
  if (cs < 5) { pctx.strokeStyle = line; pctx.strokeRect(ox, oz, nx * cs, nz * cs); drawWalls(y, ox, oz, x0, z0, cs, ink); return; }
  // grid
  pctx.strokeStyle = line; pctx.lineWidth = 1; pctx.beginPath();
  for (let i = 0; i <= nx; i++) { pctx.moveTo(ox + i * cs + .5, oz); pctx.lineTo(ox + i * cs + .5, oz + nz * cs); }
  for (let k = 0; k <= nz; k++) { pctx.moveTo(ox, oz + k * cs + .5); pctx.lineTo(ox + nx * cs, oz + k * cs + .5); }
  pctx.stroke();
  // labels
  pctx.fillStyle = mute; pctx.font = '11px "IBM Plex Sans", sans-serif'; pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
  const step = cs < 14 ? 5 : cs < 22 ? 2 : 1;
  for (let i = 0; i < nx; i++) if ((x0 + i) % step === 0) pctx.fillText(x0 + i, ox + (i + .5) * cs, oz - 10);
  for (let k = 0; k < nz; k++) if ((z0 + k) % step === 0) pctx.fillText(z0 + k, ox - 11, oz + (k + .5) * cs);
  pctx.textAlign = 'left'; pctx.fillText('X →', 4, 8);
  drawWalls(y, ox, oz, x0, z0, cs, ink); // last, so grid lines don't cut through them
}
// Architect-style overall dimensions of the build (in metres) plus a scale bar.
function drawMetres(b, ox, oz, x0, z0, nx, nz, cs, ink, mute) {
  if (!bnd) return;
  const L = ox + (b.minX - x0) * cs, R = ox + (b.maxX + 1 - x0) * cs, T = oz + (b.minZ - z0) * cs, B = oz + (b.maxZ + 1 - z0) * cs;
  const gy = oz + nz * cs + 12, gx = ox + nx * cs + 12, t = 4;
  pctx.strokeStyle = ink; pctx.fillStyle = ink; pctx.lineWidth = 1; pctx.beginPath();
  pctx.moveTo(L, gy - t * 1.5); pctx.lineTo(L, gy + t); pctx.moveTo(R, gy - t * 1.5); pctx.lineTo(R, gy + t); pctx.moveTo(L, gy); pctx.lineTo(R, gy);
  pctx.moveTo(L - t, gy + t); pctx.lineTo(L + t, gy - t); pctx.moveTo(R - t, gy + t); pctx.lineTo(R + t, gy - t);
  pctx.moveTo(gx - t * 1.5, T); pctx.lineTo(gx + t, T); pctx.moveTo(gx - t * 1.5, B); pctx.lineTo(gx + t, B); pctx.moveTo(gx, T); pctx.lineTo(gx, B);
  pctx.moveTo(gx - t, T + t); pctx.lineTo(gx + t, T - t); pctx.moveTo(gx - t, B + t); pctx.lineTo(gx + t, B - t);
  pctx.stroke();
  pctx.font = '600 11px "IBM Plex Sans", sans-serif'; pctx.textAlign = 'center'; pctx.textBaseline = 'bottom';
  const wTxt = fmtM((b.maxX - b.minX + 1) * GAME.cell), dTxt = fmtM((b.maxZ - b.minZ + 1) * GAME.cell);
  const bg = (txt, x, y2) => { const m = pctx.measureText(txt).width; pctx.clearRect(x - m / 2 - 3, y2 - 13, m + 6, 13); pctx.fillText(txt, x, y2); };
  bg(wTxt, (L + R) / 2, gy + 6);
  pctx.save(); pctx.translate(gx, (T + B) / 2); pctx.rotate(Math.PI / 2); bg(dTxt, 0, 6); pctx.restore();
  // scale bar: alternating blocks, as many as fit in about a third of the width
  const n = Math.max(1, Math.min(10, Math.floor(plan.clientWidth / 3 / cs))), sy = gy + 14, sx = ox;
  for (let i = 0; i < n; i++) { pctx.fillStyle = i % 2 ? '#fff' : ink; pctx.fillRect(sx + i * cs, sy, cs, 5); }
  pctx.strokeStyle = ink; pctx.strokeRect(sx + .5, sy + .5, n * cs - 1, 5);
  pctx.fillStyle = mute; pctx.font = '11px "IBM Plex Sans", sans-serif'; pctx.textAlign = 'left'; pctx.textBaseline = 'middle';
  pctx.fillText(`${fmtM(n * GAME.cell)}  (1 square = ${fmtM(GAME.cell)})`, sx + n * cs + 6, sy + 3);
}
// Triangles on this floor, drawn from their real (top-down) footprint. Floors get a dashed outline.
function drawTris(y, ox, oz, x0, z0, cs, ink) {
  const path = (v) => { pctx.beginPath(); v.forEach(([vx, vz], i) => pctx[i ? 'lineTo' : 'moveTo'](ox + (vx - x0) * cs, oz + (vz - z0) * cs)); pctx.closePath(); };
  for (const t of grid.tris || []) {
    if (t.y !== y) continue;
    path(triVerts(t));
    pctx.fillStyle = PIECES[t.piece].color; pctx.fill();
    pctx.strokeStyle = ink; pctx.lineWidth = 1.5; pctx.setLineDash(t.piece === 'triTile' || t.piece === 'sqTile' ? [4, 3] : []); pctx.stroke(); pctx.setLineDash([]);
    if (!PIECES[t.piece].tri) angledMark(t, ox, oz, x0, z0, cs);
  }
  // hover preview: where a click would place (or which triangle it would remove)
  if (hoverTri && (isTriTool(tool) || tool === 'cells')) {
    // cells tool: angled squares (a click on one steps it to the next piece, after the last it goes)
    const put = tool === 'cells' ? (hoverTri.hit ? nextAngled(hoverTri.hit.piece) || hoverTri.hit.piece : 'cube') : tool;
    const v = hoverTri.hit ? triVerts(hoverTri.hit) : hoverTri.spot && triVerts({ ...hoverTri.spot, piece: put });
    if (v) {
      path(v);
      const removing = hoverTri.hit && (tool === 'cells' ? !nextAngled(hoverTri.hit.piece) : hoverTri.hit.piece === tool);
      pctx.globalAlpha = .45; pctx.fillStyle = removing ? '#c0392b' : PIECES[put].color; pctx.fill(); pctx.globalAlpha = 1;
      pctx.strokeStyle = removing ? '#c0392b' : ink; pctx.lineWidth = 2; pctx.setLineDash([3, 3]); pctx.stroke(); pctx.setLineDash([]);
    }
  }
}
let hoverTri = null;
// How triangles and angled squares snap: to pieces on this floor (grid squares included); the cells tool only
// places angled squares that do not line up with the grid.
const snapOpts = () => tool === 'cells' ? { piece: 'cube', grid, offGrid: true } : { piece: tool, grid };
const isTriTool = (t) => !!PIECES[t]?.tri;
// What a click on an angled square turns it into: the cell pieces in order, then the angled floor, then nothing.
const ANGLED = [...CELL_PIECES, 'sqTile'];
const nextAngled = (p) => ANGLED[ANGLED.indexOf(p) + 1] || null;
// An angled ramp's direction arrow: the usual cell mark, drawn in the square's own turned frame.
function angledMark(t, ox, oz, x0, z0, cs) {
  if (t.piece === 'sqTile') return;
  const m = edgeFrame(t), [px, , pz] = m([0, 0, 0]), [ux, , uz] = m([1, 0, 0]), [wx, , wz] = m([0, 0, 1]);
  pctx.save();
  pctx.transform(ux - px, uz - pz, wx - px, wz - pz, ox + (px - x0) * cs, oz + (pz - z0) * cs);
  drawMark({ piece: t.piece, rot: t.rot || 0 }, 0, 0, cs);
  pctx.restore();
}
// Imported pieces: draw their real top-down outline (it may not fill the cell, e.g. a wall).
function drawFootprint(c, px, pz, cs) {
  // fill each face's shadow on its own: top and bottom faces wind opposite ways and would cancel in one path
  pctx.fillStyle = PIECES[c.piece].color;
  for (const t of pieceTriangles(c.piece, c.rot).slice(0, 2000)) {
    pctx.beginPath();
    t.forEach(([vx, , vz], i) => pctx[i ? 'lineTo' : 'moveTo'](px + vx * cs, pz + vz * cs));
    pctx.closePath(); pctx.fill();
  }
  if (PIECES[c.piece].custom) { pctx.strokeStyle = 'rgba(0,0,0,.45)'; pctx.lineWidth = 1; pctx.setLineDash([2, 2]); pctx.strokeRect(px + .5, pz + .5, cs - 1, cs - 1); pctx.setLineDash([]); }
}
// Walls on this floor, seen from above (their top faces), plus the hover preview for the Walls tool.
let hoverWall = null;
function drawWalls(y, ox, oz, x0, z0, cs, ink) {
  const poly = (w, fill, alpha = 1) => {
    pctx.globalAlpha = alpha; pctx.fillStyle = fill; pctx.strokeStyle = fill; pctx.lineWidth = 1;
    for (const t of wallTris(w)) {
      const [a, b, c] = t; if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) <= 1e-9) continue; // top faces only
      pctx.beginPath(); t.forEach(([vx, , vz], i) => pctx[i ? 'lineTo' : 'moveTo'](ox + (vx - x0) * cs, oz + (vz - z0) * cs)); pctx.closePath(); pctx.fill(); pctx.stroke();
    }
    pctx.globalAlpha = 1;
  };
  for (const w of grid.walls || []) if (w.y === y) poly(w, PIECES[w.piece].color);
  if (hoverWall && tool === 'walls') {
    const removing = hoverWall.hit && hoverWall.hit.piece === $('wallPick').value;
    poly(removing ? hoverWall.hit : hoverWall.spot, removing ? '#c0392b' : PIECES[hoverWall.spot.piece].color, .55);
  }
}
function drawMark(c, px, pz, cs) {
  if (cs < 9) return;
  const cx = px + cs / 2, cz = pz + cs / 2;
  pctx.strokeStyle = 'rgba(0,0,0,.6)'; pctx.fillStyle = 'rgba(0,0,0,.55)'; pctx.lineWidth = Math.max(1.2, cs / 14);
  if (c.piece === 'half') { pctx.fillRect(px + cs * .2, cz - cs * .06, cs * .6, cs * .12); return; }
  if (c.piece === 'cube') return;
  let [dx, dz] = DIRS[c.rot];
  if (c.piece === 'corner' || c.piece === 'inner') { const [ex, ez] = DIRS[(c.rot + 1) % 4]; dx += ex; dz += ez; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
  const L = cs * .32, tx = cx + dx * L, tz = cz + dz * L;
  pctx.beginPath(); pctx.moveTo(cx - dx * L, cz - dz * L); pctx.lineTo(tx, tz);
  const a = cs * .16; pctx.moveTo(tx - dx * a - dz * a, tz - dz * a + dx * a); pctx.lineTo(tx, tz); pctx.lineTo(tx - dx * a + dz * a, tz - dz * a - dx * a);
  pctx.stroke();
  if (c.piece === 'gentleLow' || c.piece === 'gentleHigh') { pctx.beginPath(); pctx.arc(cx - dx * L, cz - dz * L, cs * .07, 0, 7); pctx.fill(); }
  if (c.piece === 'inner') { pctx.strokeRect(px + cs * .18, pz + cs * .18, cs * .64, cs * .64); }
}
function cellPos(e) {
  if (!planGeo) return null;
  const r = plan.getBoundingClientRect(), g = planGeo;
  const fi = (e.clientX - r.left - g.ox) / g.cs, fk = (e.clientY - r.top - g.oz) / g.cs;
  const i = Math.floor(fi), k = Math.floor(fk);
  if (i < 0 || k < 0 || i >= g.nx || k >= g.nz) return null;
  return { x: g.x0 + i, z: g.z0 + k, fx: fi - i, fz: fk - k };
}
function cellAt(e) { const p = cellPos(e); return p && key(p.x, state.floor, p.z); }
// World (x,z) under the mouse, as floats, for triangle snapping.
function worldAt(e) { const p = cellPos(e); return p && [p.x + p.fx, p.z + p.fz]; }
const HINTS = {
  cells: 'Click a cell to change its piece · right-click to rotate · shift-click to remove or reset. Faint cells are the floor below. Point just past a triangle\'s slanted edge to hang an angled square there; click it to step through the pieces (ramps, half cube, corners... then a flat floor, then off) and right-click to turn it.',
  tri: 'Point where you want a triangle: it snaps to the open edges of pieces already on this floor (the outline shows where); on an empty floor it uses the grid. Click to place · click a triangle to remove it (red) or swap its kind.',
  custom: 'Click a cell to place the chosen imported piece · click it again to take it away · right-click to turn it.',
  walls: 'Point at a square\'s edge or a triangle\'s edge to place a wall there (round walls: point at the corner the curve goes round). Click to place · click the same wall again to remove it · shift-click removes any wall there.',
};
plan.addEventListener('mousemove', e => {
  if (tool === 'walls') {
    const w = worldAt(e), next = w ? wallTarget(grid.walls || [], w[0], w[1], state.floor, $('wallPick').value, grid.tris || []) : null;
    if (JSON.stringify(next) !== JSON.stringify(hoverWall)) { hoverWall = next; drawPlan(); }
    return;
  }
  if (!isTriTool(tool) && tool !== 'cells') return;
  const w = worldAt(e); let next = w ? triTarget(grid.tris || [], w[0], w[1], state.floor, snapOpts()) : null;
  if (next && !next.hit && !next.spot) next = null;
  if (JSON.stringify(next) !== JSON.stringify(hoverTri)) { hoverTri = next; drawPlan(); }
});
plan.addEventListener('mouseleave', () => { if (hoverTri || hoverWall) { hoverTri = hoverWall = null; drawPlan(); } });
function setTool(t) {
  tool = t;
  for (const b of $('tool').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tool === t);
  $('planHint').textContent = HINTS[isTriTool(t) ? 'tri' : t];
  $('customPickWrap').hidden = t !== 'custom';
  $('wallPickWrap').hidden = t !== 'walls';
  if ((!isTriTool(t) && t !== 'cells' && hoverTri) || (t !== 'walls' && hoverWall)) { hoverTri = hoverWall = null; drawPlan(); }
}
$('wallPick').addEventListener('change', () => { hoverWall = null; drawPlan(); });
$('tool').addEventListener('click', e => { const b = e.target.closest('button[data-tool]'); if (b) setTool(b.dataset.tool); });
setTool('cells');
plan.addEventListener('click', e => {
  if (tool === 'walls') {
    const w = worldAt(e); if (!w) return;
    const piece = $('wallPick').value, tg = wallTarget(state.walls, w[0], w[1], state.floor, piece, state.tris);
    if (e.shiftKey) { if (!tg.hit) return; pushUndo(true); state.walls = applyWall(state.walls, tg, tg.hit.piece); }
    else { pushUndo(true); state.walls = applyWall(state.walls, tg, piece); }
    hoverWall = null; refresh(); return;
  }
  if (tool === 'custom') {
    const k = cellAt(e), id = $('customPick').value; if (!k || !PIECES[id]) return; pushUndo(true);
    if (state.overrides[k]?.piece === id) delete state.overrides[k];
    else state.overrides[k] = { piece: id, rot: state.overrides[k]?.rot || 0 };
    refresh(); return;
  }
  if (isTriTool(tool)) {
    const w = worldAt(e); if (!w) return;
    const tg = triTarget(state.tris, w[0], w[1], state.floor, snapOpts());
    if (tg.blocked || (e.shiftKey && !tg.hit)) return;
    if (!tg.hit && !tg.spot) return;
    pushUndo(true);
    state.tris = applyTri(state.tris, tg, e.shiftKey ? tg.hit.piece : tool);
    hoverTri = null; refresh(); return;
  }
  { // angled squares first: on one, or just past a triangle's slanted edge
    const w = worldAt(e), tg = w && triTarget(state.tris, w[0], w[1], state.floor, snapOpts());
    if (tg?.blocked) return;
    if (tg?.hit || (tg?.spot && !e.shiftKey)) {
      pushUndo(true);
      const rest = state.tris.filter(t => t !== tg.hit);
      const nx = tg.hit && nextAngled(tg.hit.piece);
      if (tg.spot) state.tris = applyTri(state.tris, tg, 'cube');
      else state.tris = e.shiftKey || !nx ? rest : [...rest, { ...tg.hit, piece: nx, rot: tg.hit.rot || 0 }];
      hoverTri = null; refresh(); return;
    }
  }
  const k = cellAt(e); if (!k) return; pushUndo(true);
  const cur = grid.get(k);
  if (e.shiftKey) { if (state.overrides[k]) delete state.overrides[k]; else state.overrides[k] = { piece: null }; }
  else if (!cur) state.overrides[k] = { piece: 'cube', rot: 0 };
  else { const i = CELL_PIECES.indexOf(cur.piece); state.overrides[k] = i === CELL_PIECES.length - 1 ? { piece: null } : { piece: CELL_PIECES[i + 1], rot: cur.rot }; }
  refresh();
});
plan.addEventListener('contextmenu', e => {
  e.preventDefault(); if (isTriTool(tool) || tool === 'walls') return;
  if (tool === 'cells') { // turn an angled square
    const w = worldAt(e), tg = w && triTarget(state.tris, w[0], w[1], state.floor, snapOpts());
    if (tg?.blocked) return;
    if (tg?.hit) {
      if (PIECES[tg.hit.piece].edge) return;
      pushUndo(true); state.tris = [...state.tris.filter(t => t !== tg.hit), { ...tg.hit, rot: ((tg.hit.rot || 0) + 1) % 4 }]; refresh(); return;
    }
  }
  const k = cellAt(e); const cur = k && grid.get(k); if (!cur) return;
  pushUndo(true); state.overrides[k] = { piece: cur.piece, rot: (cur.rot + 1) % 4 }; refresh();
});
new ResizeObserver(() => drawPlan()).observe(plan);

// ---------- parts ----------
function renderParts() {
  const all = countPieces(grid), fl = countPieces(grid, state.floor);
  let ta = 0, tf = 0;
  $('parts').innerHTML = Object.keys(PIECES).filter(p => BUILTIN.has(p) || all[p]).map(p => { ta += all[p]; tf += fl[p];
    return `<tr><td><span class="sw" style="background:${PIECES[p].color}"></span>${esc(PIECES[p].name)}</td><td class="n">${fl[p]}</td><td class="n">${all[p]}</td></tr>`; }).join('')
    + `<tr class="tot"><td>Total</td><td class="n">${tf}</td><td class="n">${ta}</td></tr>`;
  const b = bnd;
  const m = (n, s) => (n * s).toFixed(1).replace(/\.0$/, "");
  $("stats").textContent = (b ? `Build: ${b.maxX - b.minX + 1} wide × ${b.maxZ - b.minZ + 1} deep × ${b.maxY - b.minY + 1} floors · ${m(b.maxX - b.minX + 1, GAME.cell)} × ${m(b.maxZ - b.minZ + 1, GAME.cell)} m, ${m(b.maxY - b.minY + 1, GAME.layer)} m tall · ${ta} pieces · ${claim?.text || ''}` : "Empty build — add a shape")
    + (grid.truncated ? ' · A shape over 1 million cubes was skipped — make it smaller' : '');
  $('claimTxt').textContent = claim?.text ? `Now: ${claim.text}.` : '';
}

// ---------- refresh ----------
let raf = 0;
function refresh(full) {
  if (full) { $('smooth').value = state.smooth; $('consoleFloor').value = state.consoleFloor ?? ''; renderList(); renderEditor(); renderCustom(); }
  clearTimeout(raf);
  raf = setTimeout(() => {
    grid = buildGrid(state.shapes, { smooth: state.smooth }, state.overrides, state.tris, state.walls);
    bnd = bounds(grid); claim = claimPlan(grid, { consoleFloor: state.consoleFloor ?? undefined });
    setFloor(state.floor);
  });
}

// ---------- export ----------
const dlg = $('exportDlg');
$('exportBtn').addEventListener('click', () => { $('exMsg').textContent = ''; dlg.showModal(); });
const exportData = (t) => t === 'obj' ? toOBJ(grid) : t === 'stl' ? toSTL(grid) : t === 'svg' ? planSheetSVG(grid, { consoleFloor: state.consoleFloor ?? undefined }) : JSON.stringify(state, null, 1);
const dlApi = (async () => { try { return window.claude?.use ? await window.claude.use('downloads') : null; } catch (e) { return null; } })();
dlg.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const msg = $('exMsg');
  if (b.dataset.ex) {
    const t = b.dataset.ex, filename = t === 'svg' ? 'block-plan-sheets.svg' : `block-plan.${t}`;
    let data; try { data = exportData(t); } catch (err) { msg.textContent = err.message; return; }
    const api = await dlApi;
    try {
      if (api) { await api.save({ filename, data }); msg.textContent = `Saved ${filename}.`; }
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: t === 'svg' ? 'image/svg+xml' : 'text/plain' })); a.download = filename; a.click(); msg.textContent = `Downloading ${filename}… If nothing happens, use Copy instead.`; }
    } catch (err) { msg.textContent = 'Save was blocked or cancelled. Use Copy and paste into a text file instead.'; }
  } else if (b.dataset.copy) {
    try { await navigator.clipboard.writeText(exportData(b.dataset.copy)); msg.textContent = 'Copied. Paste into a text file and save it with the matching extension.'; }
    catch (err) { msg.textContent = 'Copy was blocked by the browser.'; }
  }
});
$('importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const s = JSON.parse(await f.text()); if (!Array.isArray(s.shapes)) throw 0;
    pushUndo(true); state = sanitize(s); sel = state.shapes[0]?.id || null; refresh(true); $('exMsg').textContent = `Opened ${f.name}.`;
  } catch (err) { $('exMsg').textContent = 'That file is not a Block Planner plan.'; }
  e.target.value = '';
});

// ---------- import Dune pieces (FModel JSON) ----------
const pdlg = $('piecesDlg');
function renderCustom() {
  const list = state.custom || [];
  $('customList').innerHTML = list.map(c => `<li data-id="${esc(c.id)}"><span class="sw" style="background:${c.color}"></span>
    <span class="nm">${esc(c.name)}<br><span class="meta">${sizeOf(c.tris)} · ${c.tris.length} faces</span>${c.note ? `<br><span class="warn">⚠ ${esc(c.note)}</span>` : ''}</span>
    <button type="button" class="btn small" data-place>Place</button><button type="button" class="btn ghost small" data-remove>Remove</button></li>`).join('')
    || '<li class="hint">No pieces imported yet.</li>';
  const pick = $('customPick'), keep = pick.value;
  pick.innerHTML = list.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  if (list.some(c => c.id === keep)) pick.value = keep;
  $('customTool').hidden = !list.length;
  if (!list.length && tool === 'custom') setTool('cells');
}
function addPieces(text, fileName) {
  const found = parseFModel(text, fileName); // throws a plain-language Error
  pushUndo(true);
  const list = [...(state.custom || [])];
  for (const p of found) {
    const id = 'c_' + p.name.replace(/[^\w-]/g, '_').slice(0, 60);
    const old = list.findIndex(c => c.id === id);
    const color = old >= 0 ? list[old].color : PALETTE[list.length % PALETTE.length];
    const entry = { id, name: p.name, color, tris: p.tris, ...(p.note ? { note: p.note } : {}) };
    if (old >= 0) list[old] = entry; else list.push(entry);
  }
  state.custom = cleanCustom(list); syncCustom(state.custom);
  renderCustom(); refresh();
  return found.map(p => (p.placeholder ? '⚠ ' : '') + `${p.name} (${p.size.w} × ${p.size.d} m, ${p.size.h} m tall)`);
}
$('piecesBtn').addEventListener('click', () => { $('pcMsg').textContent = ''; renderCustom(); pdlg.showModal(); });
$('pieceFiles').addEventListener('change', async e => {
  const msgs = [];
  for (const f of e.target.files) {
    try { msgs.push('Added ' + addPieces(await f.text(), f.name).join(', ')); } catch (err) { msgs.push(err.message); }
  }
  $('pcMsg').textContent = msgs.join(' · '); e.target.value = '';
});
$('pieceAddPaste').addEventListener('click', () => {
  const txt = $('piecePaste').value.trim(); if (!txt) return;
  try { $('pcMsg').textContent = 'Added ' + addPieces(txt, 'pasted JSON').join(', '); $('piecePaste').value = ''; }
  catch (err) { $('pcMsg').textContent = err.message; }
});
$('customList').addEventListener('click', e => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const id = li.dataset.id;
  if (e.target.closest('[data-place]')) { setTool('custom'); $('customPick').value = id; pdlg.close(); }
  else if (e.target.closest('[data-remove]')) {
    pushUndo(true);
    state.custom = state.custom.filter(c => c.id !== id);
    for (const [k, o] of Object.entries(state.overrides)) if (o.piece === id) delete state.overrides[k];
    syncCustom(state.custom); renderCustom(); refresh();
  }
});

// ---------- 3D ----------
let scene3d = null;
refresh(true);
$('undo').disabled = true;

(async () => {
  try {
    const THREE = await import('three');
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    scene3d = make3D(THREE, OrbitControls);    $('loading').remove();
    scene3d.update(grid, bnd, state.floor, true);
  } catch (e) {
    $('loading').textContent = 'The 3D view could not load (no connection to the 3D library). The floor plan and parts list still work.';
  }
})();

function make3D(THREE, OrbitControls) {
  const host = $('three');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a3020, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.6, 1, 0.35); scene.add(sun);
  const root = new THREE.Group(); scene.add(root);
  root.scale.set(1, LAYER_H, 1); // true Dune proportions: a floor is 3.86 m tall, a block 5.12 m wide
  const edgeCache = new WeakMap(); // keyed by the piece's triangle list, so a re-imported shape gets fresh edges
  // one solid + one ghost material per piece, made on first use (imported pieces arrive later), keyed by colour too
  const matCache = new Map();
  function mat(bk) {
    const ghost = bk.endsWith("~g"), p = ghost ? bk.slice(0, -2) : bk, col = PIECES[p]?.color || "#999999", k = col + (ghost ? "g" : "");
    if (!matCache.has(k)) matCache.set(k, ghost ? new THREE.MeshLambertMaterial({ color: col, transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide }));
    return matCache.get(k);
  }
  const lineMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: .35 });
  const floorMat = new THREE.MeshBasicMaterial({ color: 0x3cc6d4, transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false });

  function edgesFor(piece, rot) {
    const k = pieceTriangles(piece, rot); if (edgeCache.has(k)) return edgeCache.get(k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(k.flat(2), 3));
    const eg = new THREE.EdgesGeometry(g, 20), e = eg.attributes.position.array; g.dispose(); eg.dispose();
    edgeCache.set(k, e); return e;
  }

  function update(g, b, floor, fit) {
    for (const o of root.children) { o.geometry?.dispose(); if (o.isGridHelper) o.material.dispose(); }
    root.clear();
    const buckets = {}, lines = [];
    for (const [k, c] of g) {
      const [x, y, z] = parseKey(k);
      const ghost = y > floor;
      // a solid cell is not hidden by ghost (above-floor) neighbours
      const tris = visibleTriangles(g, x, y, z, c, ghost ? null : (nx, ny) => ny <= floor);
      if (!tris.length) continue;
      const bk = c.piece + (ghost ? '~g' : '');
      const arr = buckets[bk] || (buckets[bk] = []);
      for (const t of tris) for (const p of t) arr.push(p[0] + x, p[1] + y, p[2] + z);
      if (!ghost) { const e = edgesFor(c.piece, c.rot); for (let i = 0; i < e.length; i += 3) lines.push(e[i] + x, e[i + 1] + y, e[i + 2] + z); }
    }
    for (const t of g.tris || []) {
      const ghost = t.y > floor, bk = t.piece + (ghost ? '~g' : '');
      const arr = buckets[bk] || (buckets[bk] = []);
      for (const tri of edgeTris(t)) for (const p of tri) arr.push(p[0], p[1], p[2]);
      if (!ghost) {
        if (PIECES[t.piece].tri) lines.push(...triPrismEdges(t.piece, triVerts(t), t.y));
        else { const m = edgeFrame(t), e = edgesFor(t.piece, t.rot || 0); for (let i = 0; i < e.length; i += 3) lines.push(...m([e[i], e[i + 1], e[i + 2]])); }
      }
    }
    for (const w of g.walls || []) {
      const ghost = w.y > floor, bk = w.piece + (ghost ? '~g' : '');
      const arr = buckets[bk] || (buckets[bk] = []);
      for (const t of wallTris(w)) for (const p of t) arr.push(p[0], p[1], p[2]);
      if (!ghost) { const m = wallPoint(w), e = edgesFor(w.piece, wallRot(w)); for (let i = 0; i < e.length; i += 3) lines.push(...m([e[i], e[i + 1], e[i + 2]])); }
    }
    for (const [bk, arr] of Object.entries(buckets)) {
      if (!arr.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); geo.computeVertexNormals();
      root.add(new THREE.Mesh(geo, mat(bk)));
    }
    if (lines.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); root.add(new THREE.LineSegments(lg, lineMat)); }
    const bb = b || { minX: 0, maxX: 7, minY: 0, maxY: 0, minZ: 0, maxZ: 7 };
    const sx = bb.maxX - bb.minX + 3, sz = bb.maxZ - bb.minZ + 3;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), floorMat);
    plane.rotation.x = -Math.PI / 2; plane.position.set(bb.minX - 1 + sx / 2, floor + 0.002, bb.minZ - 1 + sz / 2); root.add(plane);
    const size = Math.max(sx, sz);
    const gh = new THREE.GridHelper(Math.ceil(size / 2) * 2 + 8, Math.ceil(size / 2) * 2 + 8, 0x887766, 0x887766);
    gh.material.transparent = true; gh.material.opacity = .25;
    gh.position.set(Math.round(bb.minX + (bb.maxX - bb.minX + 1) / 2), bb.minY - 0.001, Math.round(bb.minZ + (bb.maxZ - bb.minZ + 1) / 2)); root.add(gh);
    if (fit) {
      const c = new THREE.Vector3((bb.minX + bb.maxX + 1) / 2, (bb.minY + bb.maxY + 1) / 2 * LAYER_H, (bb.minZ + bb.maxZ + 1) / 2);
      const r = Math.max(6, Math.hypot(sx, (bb.maxY - bb.minY + 1) * LAYER_H, sz));
      controls.target.copy(c); camera.position.set(c.x + r * .9, c.y + r * .75, c.z + r * 1.1); controls.update();
    }
    render();
  }
  function render() {
    scene.background = new THREE.Color(cssVar('--bg') || '#15120e');
    renderer.render(scene, camera);
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  controls.addEventListener('change', render);
  new ResizeObserver(resize).observe(host);
  const themeObs = new MutationObserver(() => { render(); drawPlan(); });
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { render(); drawPlan(); });
  resize();
  return { update, memory: () => ({ ...renderer.info.memory }), meshCount: () => root.children.length };
}
