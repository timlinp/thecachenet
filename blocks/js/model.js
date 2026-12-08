// Shapes -> cube cells -> smoothed pieces.
import { DIRS, PIECES, GAME, pieceTriangles, triPrism } from './pieces.js';

export const SHAPE_TYPES = {
  box: 'Box', cylinder: 'Cylinder', cone: 'Cone / taper', dome: 'Dome',
  ramp: 'Ramp', arch: 'Arch', hull: 'Tapered hull',
};

const sq = (n) => n * n;
// u: along width (x), v: along depth (z), t: along height (y); all 0..1
const INSIDE = {
  box: () => true,
  cylinder: (u, v) => sq(2*u - 1) + sq(2*v - 1) <= 1,
  cone: (u, v, t) => sq(2*u - 1) + sq(2*v - 1) <= sq(1 - t),
  dome: (u, v, t) => sq(2*u - 1) + sq(2*v - 1) + sq(t) <= 1,
  ramp: (u, v, t) => t <= u,
  arch: (u, v, t) => !(sq((2*v - 1) / 0.6) + sq(t / 0.7) < 1),
  hull: (u, v) => Math.abs(2*v - 1) <= (u < 0.55 ? 1 : 1 - Math.pow((u - 0.55) / 0.45, 1.5) * 0.85),
};

export const key = (x, y, z) => `${x},${y},${z}`;
export const parseKey = (k) => k.split(',').map(Number);

export const MAX_SHAPE_VOLUME = 1_000_000; // cells scanned per shape; bigger shapes are skipped and flagged

function shapeCells(s) {
  const dim = (n) => Math.max(1, Math.floor(+n) || 1);
  const w = dim(s.w), d = dim(s.d), h = dim(s.h);
  if (w * d * h > MAX_SHAPE_VOLUME) return null;
  const test = INSIDE[s.type] || INSIDE.box;
  const inside = new Set();
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++)
    if (test((i + 0.5) / w, (k + 0.5) / d, (j + 0.5) / h)) inside.add(key(i, j, k));
  if (inside.size === 0) inside.add(key(w >> 1, h >> 1, d >> 1));

  let cells = [...inside];
  if (s.hollow) {
    const wall = Math.max(1, s.wall | 0);
    cells = cells.filter(c => {
      const [i, j, k] = parseKey(c);
      for (let n = 1; n <= wall; n++)
        for (const [a, b, e] of [[n,0,0],[-n,0,0],[0,n,0],[0,-n,0],[0,0,n],[0,0,-n]])
          if (!inside.has(key(i + a, j + b, k + e))) return true;
      return false;
    });
  }
  return cells.map(c => { const [i, j, k] = parseKey(c); return [s.x + i, s.y + j, s.z + k]; });
}

function smooth(base, mode) {
  const out = new Map(base);
  const has = (x, y, z) => base.has(key(x, y, z));
  // a "step up" is exactly one block high (a wall two+ high beside a floor is not a step)
  const step = (x, y, z) => has(x, y + 1, z) && !has(x, y + 2, z);
  const ups = (x, y, z) => DIRS.map(([dx, dz], r) => step(x + dx, y, z + dz) ? r : -1).filter(r => r >= 0);
  const assigned = new Set();
  const exposed = [];
  for (const k of base.keys()) {
    const [x, y, z] = parseKey(k);
    if (!has(x, y + 1, z)) exposed.push([x, y, z, k]);
  }
  // Pass 1: ramps (one step-up direction)
  for (const [x, y, z, k] of exposed) {
    const u = ups(x, y, z);
    if (u.length !== 1 || assigned.has(k)) continue;
    const r = u[0], [dx, dz] = DIRS[r];
    const bx = x - dx, bz = z - dz, bk = key(bx, y, bz);
    if (mode === 'all' && has(bx, y, bz) && !has(bx, y + 1, bz) && !assigned.has(bk)
        && ups(bx, y, bz).length === 0 && !has(bx - dx, y, bz - dz)) {
      out.set(k, { piece: 'gentleHigh', rot: r });
      out.set(bk, { piece: 'gentleLow', rot: r });
      assigned.add(bk);
    } else {
      out.set(k, { piece: 'steep', rot: r });
    }
    assigned.add(k);
  }
  // Pass 2: corners
  for (const [x, y, z, k] of exposed) {
    if (assigned.has(k)) continue;
    const u = ups(x, y, z);
    if (u.length === 2) {
      const [a, b] = u;
      if (b - a === 1) out.set(k, { piece: 'inner', rot: a });
      else if (a === 0 && b === 3) out.set(k, { piece: 'inner', rot: 3 });
    } else if (u.length === 0) {
      for (let r = 0; r < 4; r++) {
        const [ax, az] = DIRS[r], [bx, bz] = DIRS[(r + 1) % 4];
        if (step(x + ax + bx, y, z + az + bz) && !has(x + ax, y + 1, z + az) && !has(x + bx, y + 1, z + bz)) { out.set(k, { piece: 'corner', rot: r }); break; }
      }
    }
  }
  return out;
}

export function buildGrid(shapes, opts = {}, overrides = {}, tris = [], walls = []) {
  let grid = new Map(), truncated = false;
  for (const s of shapes) {
    const cells = shapeCells(s);
    if (!cells) { truncated = true; continue; }
    for (const [x, y, z] of cells) {
      const k = key(x, y, z);
      if (s.mode === 'cut') grid.delete(k); else grid.set(k, { piece: 'cube', rot: 0 });
    }
  }
  if (opts.smooth === 'steep' || opts.smooth === 'all') grid = smooth(grid, opts.smooth);
  for (const [k, o] of Object.entries(overrides || {})) {
    if (!o || !o.piece) grid.delete(k);
    else if (PIECES[o.piece] && !PIECES[o.piece].edge) grid.set(k, { piece: o.piece, rot: ((o.rot | 0) % 4 + 4) % 4 });
  }
  grid.truncated = truncated;
  grid.tris = cleanTris(tris);
  grid.walls = cleanWalls(walls);
  return grid;
}

// ---------- triangles (edge pieces) ----------
// A triangle is { a:[x,z], b:[x,z], y, piece }: an equilateral triangle, side 1, standing on floor y.
// a->b is one edge; the third corner is to the right of a->b. Corners are free (not tied to the grid),
// so triangles can hang off square edges or off each other (hexagons, angled walls).
const R3 = Math.sqrt(3) / 2;
const rnd = (n) => Math.round(n * 1e6) / 1e6;
const fin = (n) => Number.isFinite(n) && Math.abs(n) < 1e5;

// Corners in order, with the piece on the right of each edge. Any other piece is an angled square (no piece: a triangle): the
// square on the right of a->b.
export function triVerts(t) {
  const [ax, az] = t.a, [bx, bz] = t.b, dx = bx - ax, dz = bz - az;
  if (t.piece && !PIECES[t.piece]?.tri) return [[ax, az], [bx, bz], [bx + dz, bz - dx], [ax + dz, az - dx]];
  return [[ax, az], [bx, bz], [(ax + bx) / 2 + dz * R3, (az + bz) / 2 - dx * R3]];
}
const sidesOf = (p) => PIECES[p]?.tri ? 3 : 4;
const triKey = (t) => t.y + (PIECES[t.piece]?.tri ? "" : "|s") + '|' + triVerts(t).map(p => p.map(n => n.toFixed(3)).join(',')).sort().join('|');

// Triangle hung on side `side` of grid cell (x,z), pointing out of the cell.
function fromGrid(x, z, side) {
  const turn = ([px, pz]) => { let dx = px - 0.5, dz = pz - 0.5; for (let i = 0; i < side; i++) [dx, dz] = [-dz, dx]; return [rnd(x + dx + 0.5), rnd(z + dz + 0.5)]; };
  return { a: turn([1, 0]), b: turn([1, 1]) };
}

export function cleanTris(tris) {
  const m = new Map();
  for (const t of Array.isArray(tris) ? tris : []) {
    if (!t) continue;
    const piece = t.piece === 'sqBlock' ? 'cube' : t.piece; // the first angled foundations were their own piece
    if (!PIECES[piece] || PIECES[piece].wall || !Number.isInteger(t.y)) continue;
    let e = null;
    if (Array.isArray(t.a) && Array.isArray(t.b)) e = { a: [+t.a[0], +t.a[1]], b: [+t.b[0], +t.b[1]] };
    else if (PIECES[piece].tri && [t.x, t.z, t.side].every(Number.isInteger) && t.side >= 0 && t.side <= 3) e = fromGrid(t.x, t.z, t.side);
    if (!e || ![...e.a, ...e.b].every(fin) || Math.abs(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) - 1) > 1e-3) continue;
    const c = { a: e.a.map(rnd), b: e.b.map(rnd), y: t.y, piece };
    if (!PIECES[piece].edge) c.rot = [0, 1, 2, 3].includes(t.rot) ? t.rot : 0;
    m.set(triKey(c), c);
  }
  return [...m.values()];
}

// Point in a convex polygon (either winding), edges included.
function inPoly([px, pz], v, eps = 1e-9) {
  let pos = true, neg = true;
  for (let i = 0; i < v.length; i++) {
    const p = v[i], q = v[(i + 1) % v.length], s = (q[0] - p[0]) * (pz - p[1]) - (q[1] - p[1]) * (px - p[0]);
    if (s < -eps) pos = false; if (s > eps) neg = false;
  }
  return pos || neg;
}
const centroid = (v) => [v.reduce((s, p) => s + p[0], 0) / v.length, v.reduce((s, p) => s + p[1], 0) / v.length];
// Two convex polygons share some area (only touching along an edge or at a corner does not count).
function overlap(A, B, eps = 1e-6) {
  for (const poly of [A, B]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], ax = q[1] - p[1], az = p[0] - q[0];
    const pr = (v) => v.map(([x, z]) => x * ax + z * az), a = pr(A), b = pr(B), l = Math.hypot(ax, az) * eps;
    if (Math.max(...a) <= Math.min(...b) + l || Math.max(...b) <= Math.min(...a) + l) return false;
  }
  return true;
}

// What a plan click at world point (px,pz) on floor y means for an edge piece of kind opts.piece (a triangle
// unless it says otherwise): { hit: the edge piece of that shape there }, { spot: a new one }, { blocked: true }
// when another-shaped edge piece is there, or {}.
// Pieces snap to pieces: a new one hangs off an open edge of an edge piece on this floor, or off an open side
// of a grid square (anything in opts.grid on this floor). The nearest such spot under the click wins, and spots
// that would overlap a piece are skipped. Only when no piece offers a spot under the click does a triangle fall
// back to the grid (the first piece of a floor, or one placed away from everything). With opts.offGrid, squares
// that line up with the grid are left out: those are ordinary grid cells.
export function triTarget(tris, px, pz, y, opts = {}) {
  const piece = opts.piece || 'triBlock', sides = sidesOf(piece), grid = opts.grid;
  const P = [px, pz], here = tris.filter(t => t.y === y);
  const under = here.find(t => inPoly(P, triVerts(t)));
  if (under) return sidesOf(under.piece) === sides ? { hit: under } : { blocked: true };
  const placed = here.map(triVerts);
  const cellAt = (x, z) => grid && grid.has(key(x, y, z));
  const free = (v) => {
    if (placed.some(pv => overlap(v, pv))) return false;
    if (grid) {
      const xs = v.map(p => p[0]), zs = v.map(p => p[1]);
      for (let x = Math.floor(Math.min(...xs)); x < Math.max(...xs); x++)
        for (let z = Math.floor(Math.min(...zs)); z < Math.max(...zs); z++)
          if (cellAt(x, z) && overlap(v, [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]])) return false;
    }
    return true;
  };
  const onGrid = (v) => v.every(p => p.every(n => Math.abs(n - Math.round(n)) < 1e-6));
  const pick = (cands) => {
    let best = null, bd = Infinity;
    for (const e of cands) {
      const v = triVerts({ ...e, piece });
      if (!inPoly(P, v) || (opts.offGrid && sides === 4 && onGrid(v)) || !free(v)) continue;
      const cc = centroid(v), d = Math.hypot(cc[0] - px, cc[1] - pz);
      if (d < bd) { bd = d; best = e; }
    }
    return best && { spot: { a: best.a.map(rnd), b: best.b.map(rnd), y } };
  };
  // every edge of a piece runs with the piece on its right, so the reversed edge hangs a new piece outward
  const cands = [];
  for (const v of placed) for (let j = 0; j < v.length; j++) cands.push({ a: v[(j + 1) % v.length], b: v[j] });
  if (grid) {
    const i = Math.floor(px), k = Math.floor(pz);
    for (let x = i - 2; x <= i + 2; x++) for (let z = k - 2; z <= k + 2; z++) {
      if (!cellAt(x, z)) continue;
      for (let s = 0; s < 4; s++) if (!cellAt(x + DIRS[s][0], z + DIRS[s][1])) cands.push(fromGrid(x, z, s));
    }
  }
  const got = pick(cands);
  if (got) return got;
  if (sides !== 3) return {};
  const i = Math.floor(px), k = Math.floor(pz), gridCands = [];
  for (let r = 0; r < 4; r++) gridCands.push(fromGrid(i + DIRS[r][0], k + DIRS[r][1], (r + 2) % 4));
  return pick(gridCands) || {};
}

// An angled square's frame: a point of a cell piece's own shape (x, h, z in 0..1) to the world. The cell's x runs
// from b back to a and its z away from the edge, so the piece is turned, never mirrored.
export function edgeFrame(t) {
  const v = triVerts(t), [bx, bz] = v[1], ux = v[0][0] - bx, uz = v[0][1] - bz, wx = v[2][0] - bx, wz = v[2][1] - bz;
  return ([x, h, z]) => [bx + x * ux + z * wx, h + t.y, bz + x * uz + z * wz];
}
// World triangles of an edge piece: a triangle's prism, or an angled square's cell piece laid in its frame.
export function edgeTris(t) {
  if (PIECES[t.piece]?.tri) return triPrism(t.piece, triVerts(t), t.y);
  const m = edgeFrame(t);
  return pieceTriangles(t.piece, t.rot || 0).map(tr => tr.map(m));
}

// Apply a click: on a triangle of the same kind removes it, of another kind swaps it; on a spot places one.
export function applyTri(tris, tg, piece) {
  if (tg.hit) {
    const rest = tris.filter(t => t !== tg.hit);
    return tg.hit.piece === piece ? rest : [...rest, { ...tg.hit, piece }];
  }
  return tg.spot ? cleanTris([...tris, { ...tg.spot, piece }]) : tris;
}

export function bounds(grid) {
  const pts = [...grid.keys()].map(parseKey);
  for (const t of grid.tris || []) {
    const v = triVerts(t), xs = v.map(p => p[0]), zs = v.map(p => p[1]);
    pts.push([Math.floor(Math.min(...xs) + 1e-6), t.y, Math.floor(Math.min(...zs) + 1e-6)],
             [Math.ceil(Math.max(...xs) - 1e-6) - 1, t.y, Math.ceil(Math.max(...zs) - 1e-6) - 1]);
  }
  for (const w of grid.walls || []) { const [x, z] = wallCell(grid, w); pts.push([x, w.y, z]); }
  if (!pts.length) return null;
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [x, y, z] of pts) {
    if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y; if (y > b.maxY) b.maxY = y;
    if (z < b.minZ) b.minZ = z; if (z > b.maxZ) b.maxZ = z;
  }
  return b;
}

export function countPieces(grid, y) {
  const c = Object.fromEntries(Object.keys(PIECES).map(p => [p, 0]));
  for (const [k, cell] of grid) {
    if (y !== undefined && parseKey(k)[1] !== y) continue;
    c[cell.piece]++;
  }
  for (const t of grid.tris || []) if (y === undefined || t.y === y) c[t.piece]++;
  for (const w of grid.walls || []) if (y === undefined || w.y === y) c[w.piece]++;
  return c;
}

// Base claim planning. Claim tiles are 10 x 10 blocks on one shared grid; the build's footprint is lined up
// with that grid (all 100 offsets tried) to touch the fewest tiles. Each tile past the first is a horizontal
// stake; each ~9.15 floors past 14 is a vertical stake. Returns the tiles (cell corners) for drawing.
export function claimPlan(grid, { consoleFloor } = {}) {
  const C = GAME.claim, b = bounds(grid);
  if (!b) return { tiles: [], hStakes: 0, vStakes: 0, fits: true, text: '' };
  const cols = new Set();
  for (const k of grid.keys()) { const [x, , z] = parseKey(k); cols.add(x + ',' + z); }
  for (const t of grid.tris || []) {
    // each corner, nudged toward the middle so a corner on a cell line doesn't claim the next cell
    const v = triVerts(t), cx = (v[0][0] + v[1][0] + v[2][0]) / 3, cz = (v[0][1] + v[1][1] + v[2][1]) / 3;
    for (const [x, z] of v) cols.add(Math.floor(x + (cx - x) * 1e-3) + ',' + Math.floor(z + (cz - z) * 1e-3));
  }
  // walls: count the cell they stand on (the inside one, for a wall on the outer edge of a foundation)
  for (const w of grid.walls || []) cols.add(wallCell(grid, w).join(','));
  const pts = [...cols].map(s => s.split(',').map(Number));
  const fl = (n, s) => Math.floor(n / s);
  let best = null;
  // huge footprints: only try lining up with the build's own corner, to keep edits snappy
  const offs = [];
  if (pts.length > 20000) offs.push([((b.minX % C.w) + C.w) % C.w, ((b.minZ % C.d) + C.d) % C.d]);
  else for (let ox = 0; ox < C.w; ox++) for (let oz = 0; oz < C.d; oz++) offs.push([ox, oz]);
  for (const [ox, oz] of offs) {
    const set = new Set(pts.map(([x, z]) => fl(x - ox, C.w) + ',' + fl(z - oz, C.d)));
    if (!best || set.size < best.set.size) best = { set, ox, oz };
  }
  const tiles = [...best.set].map(s => { const [i, k] = s.split(',').map(Number); return { x: i * C.w + best.ox, z: k * C.d + best.oz, w: C.w, d: C.d }; });
  const floors = b.maxY - b.minY + 1;
  // height: with the console floor known, 7 floors up (its own included) and 7 down, each vertical stake adding
  // about 5.25 up and 3.9 down; without it, assume the console sits wherever suits the build best.
  const need = (over, per) => Math.max(0, Math.ceil(over / per - 1e-9));
  const vStakes = Number.isFinite(consoleFloor)
    ? Math.max(need(b.maxY - consoleFloor + 1 - C.up, C.vUp), need(consoleFloor - b.minY - C.down, C.vDown))
    : need(floors - C.floors, C.vFloors);
  const hStakes = tiles.length - 1;
  const fits = hStakes <= C.maxH && vStakes <= C.maxV;
  const s = (n, word) => `${n} ${word} stake${n === 1 ? '' : 's'}`;
  const parts = [hStakes && s(hStakes, 'horizontal') + (hStakes > C.maxH ? ` (max ${C.maxH})` : ''),
    vStakes && s(vStakes, 'vertical') + (vStakes > C.maxV ? ` (max ${C.maxV})` : '')].filter(Boolean);
  const text = !parts.length ? 'Fits one base claim' : fits ? `Needs ${parts.join(' + ')}` : `Too big for one claim: needs ${parts.join(' + ')}`;
  return { tiles, hStakes, vStakes, floors, fits, text };
}

// ---------- walls (their own layer) ----------
// A wall is { x, z, y, rot, piece } on floor y. Straight walls sit on an edge of cell (x,z), with rot as for
// pieceTriangles (0 = -z edge, 1 = +x, 2 = +z, 3 = -x), stored once per edge as rot 0 or 3 of the cell on the
// far side. Round walls follow the radius-1 arc round corner rot of the cell (0 = (0,0), 1 = (1,0), 2 = (1,1), 3 = (0,1)).
// Straight walls can also stand on any 1-block edge off the grid, such as a triangle's slanted side:
// { a:[x,z], b:[x,z], y, piece }, stored with a before b (by x, then z). An edge that lies on a grid line
// is stored in the grid form instead, so the same edge never holds two walls.
const isWall = (p) => !!PIECES[p]?.wall;
const isEdgeWall = (w) => Array.isArray(w.a);
function canonWall(w) {
  if (isEdgeWall(w)) {
    let a = w.a.map(rnd), b = w.b.map(rnd);
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) [a, b] = [b, a];
    const int = (n) => Math.abs(n - Math.round(n)) < 1e-6;
    if ([...a, ...b].every(int)) { // on a grid line: same as a grid wall
      const [ax, az] = a.map(Math.round), [bx, bz] = b.map(Math.round);
      if (az === bz && bx === ax + 1) return { x: ax, z: az, y: w.y, rot: 0, piece: w.piece };
      if (ax === bx && bz === az + 1) return { x: ax, z: az, y: w.y, rot: 3, piece: w.piece };
    }
    return { a, b, y: w.y, piece: w.piece };
  }
  let { x, z, y, rot, piece } = w;
  if (!PIECES[piece].round) { if (rot === 2) { z += 1; rot = 0; } else if (rot === 1) { x += 1; rot = 3; } }
  return { x, z, y, rot, piece };
}
const wallSlot = (w) => isEdgeWall(w) ? `${w.y}|e${w.a.map(n => n.toFixed(3))}|${w.b.map(n => n.toFixed(3))}`
  : `${w.x},${w.y},${w.z},${PIECES[w.piece].round ? 'r' : 's'}${w.rot}`;
export function cleanWalls(list) {
  const m = new Map();
  for (const w of Array.isArray(list) ? list.slice(0, 50000) : []) {
    if (!w || !isWall(w.piece)) continue;
    let c;
    if (isEdgeWall(w)) {
      if (PIECES[w.piece].round || !Array.isArray(w.b) || !Number.isInteger(+w.y) || Math.abs(+w.y) >= 1e5) continue;
      const a = [+w.a[0], +w.a[1]], b = [+w.b[0], +w.b[1]];
      if (![...a, ...b].every(fin) || Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 1) > 1e-3) continue;
      c = canonWall({ a, b, y: +w.y, piece: w.piece });
    } else {
      const x = +w.x, z = +w.z, y = +w.y, rot = +w.rot;
      if (![x, z, y].every(n => Number.isInteger(n) && Math.abs(n) < 1e5) || ![0, 1, 2, 3].includes(rot)) continue;
      c = canonWall({ x, z, y, rot, piece: w.piece });
    }
    const k = wallSlot(c);
    m.delete(k); m.set(k, c); // a later wall on the same spot replaces the earlier one
  }
  return [...m.values()];
}
// Distance from point p to segment a-b.
function segDist([px, pz], [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
// Where a wall of this kind would go for a point (px,pz) on floor y: the nearest edge of the cell under it
// or of a triangle on this floor, or for round walls the nearest square corner. hit = the wall already there.
export function wallTarget(walls, px, pz, y, piece, tris = []) {
  const x = Math.floor(px), z = Math.floor(pz), fx = px - x, fz = pz - z;
  let spot;
  if (PIECES[piece]?.round) spot = canonWall({ x, z, y, rot: fx < .5 ? (fz < .5 ? 0 : 3) : (fz < .5 ? 1 : 2), piece });
  else {
    const d = [fz, 1 - fx, 1 - fz, fx], rot = d.indexOf(Math.min(...d));
    spot = canonWall({ x, z, y, rot, piece });
    let best = d[rot];
    for (const t of tris) {
      if (t.y !== y) continue;
      const v = triVerts(t);
      for (let j = 0; j < v.length; j++) {
        const p = v[j], q = v[(j + 1) % v.length], dd = segDist([px, pz], p, q);
        if (dd < best - 1e-9) { best = dd; spot = canonWall({ a: p, b: q, y, piece }); }
      }
    }
  }
  const k = wallSlot(spot);
  return { spot, hit: walls.find(w => wallSlot(w) === k) || null };
}
// The floor numbers the plan can show: the build's floors plus an empty one above and below, to build on.
export function floorRange(b) {
  return b ? { lo: b.minY - 1, hi: b.maxY + 1 } : { lo: 0, hi: 0 };
}
// Click: same kind there -> remove it; otherwise put this kind there (replacing whatever was in that spot).
export function applyWall(walls, tg, piece) {
  const w = canonWall({ ...tg.spot, piece }), k = wallSlot(w);
  const rest = walls.filter(o => wallSlot(o) !== k);
  return tg.hit && tg.hit.piece === piece ? rest : [...rest, w];
}
// World triangles (cell units: 1 = a block across, 1 = a floor up).
// wallPoint(w) maps a point of the wall piece's own shape to the world. An edge wall uses the rot-0 shape
// (along x from 0 to 1, centred on z = 0) laid along its edge a->b.
export function wallPoint(w) {
  if (!isEdgeWall(w)) return ([a, b, c]) => [a + w.x, b + w.y, c + w.z];
  const [ax, az] = w.a, dx = w.b[0] - ax, dz = w.b[1] - az;
  return ([u, h, v]) => [ax + u * dx - v * dz, h + w.y, az + u * dz + v * dx];
}
export const wallRot = (w) => isEdgeWall(w) ? 0 : w.rot;
export function wallTris(w) {
  const m = wallPoint(w);
  return pieceTriangles(w.piece, wallRot(w)).map(t => t.map(m));
}
// The cell a wall stands on, for sizing: a straight wall sits between two cells, so take the one with
// something under or beside it (the foundation side of an outer wall); round walls are in their own cell;
// an edge wall counts the cell under its middle.
function wallCell(grid, w) {
  if (isEdgeWall(w)) return [Math.floor((w.a[0] + w.b[0]) / 2), Math.floor((w.a[1] + w.b[1]) / 2)];
  if (PIECES[w.piece].round) return [w.x, w.z];
  const solid = (x, z) => grid.has(key(x, w.y, z)) || grid.has(key(x, w.y - 1, z));
  const other = w.rot === 0 ? [w.x, w.z - 1] : [w.x - 1, w.z];
  return !solid(w.x, w.z) && solid(...other) ? other : [w.x, w.z];
}
