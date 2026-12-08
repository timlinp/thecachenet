// Prebuilt shapes: named groups of shapes the user keeps and reuses. Stored with their lowest corner at 0,0,0;
// placing one copies its shapes to a chosen corner as one group, so they can be moved together.
import { SHAPE_TYPES } from './model.js';

const MAX_DIM = 200, MAX_POS = 999, MAX_WALL = 20, MAX_ENTRIES = 100, MAX_SHAPES = 200;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const int = (v, d, lo, hi) => Number.isFinite(+v) ? clamp(Math.round(+v), lo, hi) : d;
const dim = (v) => int(v, 1, 1, MAX_DIM);

// One shape's stored fields (no id or group: those belong to a plan, not the library).
function cleanShape(o) {
  const type = SHAPE_TYPES[o?.type] ? o.type : 'box';
  return {
    name: String(o?.name ?? SHAPE_TYPES[type]).slice(0, 60), type, mode: o?.mode === 'cut' ? 'cut' : 'add',
    x: int(o?.x, 0, -MAX_POS, MAX_POS), y: int(o?.y, 0, -MAX_POS, MAX_POS), z: int(o?.z, 0, -MAX_POS, MAX_POS),
    w: dim(o?.w), d: dim(o?.d), h: dim(o?.h), lock: !!o?.lock,
    ratio: Array.isArray(o?.ratio) && o.ratio.length === 3 ? o.ratio.map(dim) : null,
    hollow: !!o?.hollow, wall: int(o?.wall, 1, 1, MAX_WALL),
  };
}

const sh = (o) => cleanShape(o);
export const STARTERS = [
  { id: 'p_foundation', name: 'Foundation 12 × 10', shapes: [sh({ name: 'Foundation', w: 12, d: 10, h: 2 })] },
  { id: 'p_domed_hall', name: 'Domed hall 8 × 8', shapes: [
    sh({ name: 'Main hall', w: 8, d: 8, h: 4, hollow: true }),
    sh({ name: 'Doorway', mode: 'cut', z: 3, w: 1, d: 2, h: 2 }),
    sh({ name: 'Hall dome', type: 'dome', y: 4, w: 8, d: 8, h: 3 })] },
  { id: 'p_watch_tower', name: 'Watch tower', shapes: [
    sh({ name: 'Watch tower', type: 'cylinder', w: 4, d: 4, h: 7, lock: true, ratio: [4, 4, 7] }),
    sh({ name: 'Tower cap', type: 'cone', y: 7, w: 4, d: 4, h: 3 })] },
  { id: 'p_entry_ramp', name: 'Entry ramp', shapes: [sh({ name: 'Entry ramp', type: 'ramp', w: 4, d: 2, h: 2 })] },
];

// Save shapes (from a plan) as a prebuilt: moved so their lowest corner is 0,0,0, spacing kept.
export function makePrebuilt(name, shapes) {
  const list = shapes.slice(0, MAX_SHAPES).map(cleanShape);
  const min = (f) => Math.min(...list.map(s => s[f]));
  const [mx, my, mz] = list.length ? [min('x'), min('y'), min('z')] : [0, 0, 0];
  return {
    id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: String(name || 'Prebuilt').trim().slice(0, 60) || 'Prebuilt',
    shapes: list.map(s => ({ ...s, x: s.x - mx, y: s.y - my, z: s.z - mz })),
  };
}

// Copies of a prebuilt's shapes with their 0,0,0 corner at `at`, all tagged with `group`.
export function placePrebuilt(pb, at, group) {
  return pb.shapes.map(s => ({ ...cleanShape(s), x: s.x + at.x, y: s.y + at.y, z: s.z + at.z, ratio: s.ratio && [...s.ratio], group }));
}

// Shift every shape in `group` by delta (in place).
export function moveGroup(shapes, group, { x = 0, y = 0, z = 0 }) {
  for (const s of shapes) if (group && s.group === group) {
    s.x = clamp(s.x + x, -MAX_POS, MAX_POS); s.y = clamp(s.y + y, -MAX_POS, MAX_POS); s.z = clamp(s.z + z, -MAX_POS, MAX_POS);
  }
  return shapes;
}

// A stored library, cleaned: bad or duplicate entries dropped.
export function cleanLibrary(list) {
  const out = [], ids = new Set();
  for (const p of Array.isArray(list) ? list.slice(0, MAX_ENTRIES) : []) {
    if (!p || !/^p_[\w-]{1,40}$/.test(p.id) || ids.has(p.id) || !Array.isArray(p.shapes) || !p.shapes.length) continue;
    const name = String(p.name ?? '').trim().slice(0, 60); if (!name) continue;
    ids.add(p.id);
    out.push({ id: p.id, name, shapes: p.shapes.slice(0, MAX_SHAPES).filter(s => s && typeof s === 'object').map(cleanShape) });
  }
  return out;
}
