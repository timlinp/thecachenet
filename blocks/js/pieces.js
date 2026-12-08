// Base pieces. Cell pieces sit in a 1x1 cell (Y up, 1 = one floor); triangle pieces hang off a cell side.
// rot r turns the piece so its high side faces DIRS[r] (corner/inner: DIRS[r] and DIRS[r+1]).


export const PIECES = {
  cube:       { name: 'Cube',              color: '#9aa3ad' },
  half:       { name: 'Half cube',         color: '#5fb0e6' },
  steep:      { name: 'Steep ramp (1:1)',  color: '#e8a33a' },
  gentleLow:  { name: 'Gentle ramp – low', color: '#86d07a' },
  gentleHigh: { name: 'Gentle ramp – high',color: '#3a9a55' },
  corner:     { name: 'Corner slope',      color: '#e0636a' },
  inner:      { name: 'Inner corner',      color: '#a77fd6' },
  // Round corners: a quarter circle of radius 1 block centred on the cell's corner (rot picks the corner).
  roundFound: { name: 'Round foundation',  color: '#c9a46b', outline: true },
  roundFloor: { name: 'Round floor',       color: '#7cc7a4', outline: true },
  roundFloorOut: { name: 'Round floor – outer', color: '#a9d9c4', outline: true },
  // Edge pieces: equilateral triangles hung off a cell's side (rot = which side), not stored in cells.
  triBlock:   { name: 'Triangle foundation', color: '#d8b25a', tri: true, edge: true },
  triTile:    { name: 'Triangle floor (flat)', color: '#4fc2b0', tri: true, edge: true },
  // Angled squares: any cell piece (cube, ramps...) can also hang off any 1-block edge, such as a triangle's slanted
  // side; those are stored with the triangles as { a, b, y, piece, rot }. This floor exists only that way.
  sqTile:     { name: 'Square floor (angled)', color: '#6cc9d8', edge: true },
  // Walls live on cell edges (straight) or along the round-corner arc, in their own layer.
  wall:       { name: 'Wall',            color: '#8a6f55', wall: true },
  wallHalf:   { name: 'Half wall',       color: '#b08d6a', wall: true },
  wallRound:  { name: 'Round wall',      color: '#6f5a8a', wall: true, round: true },
  wallRoundHalf: { name: 'Half round wall', color: '#9580b0', wall: true, round: true },
};
export const CELL_PIECES = Object.keys(PIECES).filter(k => !PIECES[k].edge && !PIECES[k].wall);
export const WALL_PIECES = Object.keys(PIECES).filter(k => PIECES[k].wall);

export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

// Real size of one grid cell, in metres. Dune's foundation (SM_Foundation) is 512 x 512 x 386 game units (cm).
// Pieces are modelled in a unit cell; heights are drawn and exported at layer/cell of the width.
// Base claim (player figures): 10 x 10 foundations and 14 storeys, centred on the console (about 7 up, 7 down).
// Each horizontal stake snaps another 10 x 10 onto a side (max 5: 600 tiles, e.g. 20 x 30); each vertical
// stake adds about 9.15 storeys (max 5).
export const GAME = { name: 'Dune: Awakening', cell: 5.12, layer: 3.86,
  claim: { w: 10, d: 10, floors: 14, maxH: 5, vFloors: 9.15, maxV: 5, up: 7, down: 7, vUp: 5.25, vDown: 3.9 } };
export const LAYER_H = GAME.layer / GAME.cell; // 0.754: a layer is about 3/4 as tall as a block is wide

// Real Dune collision shapes (from FModel exports of /Game/Dune/Environment/PlayerBuilt/Template/Meshes),
// in cell coords (x,z: 1 = 5.12 m; y: 1 = one 3.86 m floor). Ramps are sloped slabs about 0.8 m thick whose
// low edge sinks into the block below, exactly as the game builds them. As exported they rise toward -z.
const REAL = {"ramp":[[[1,-0.2073,1],[1,0.9948,0],[1,0,1]],[[1,-0.2073,1],[1,0.7876,0],[1,0.9948,0]],[[0,-0.2073,1],[1,0,1],[0,0,1]],[[0,-0.2073,1],[1,-0.2073,1],[1,0,1]],[[0,0.9948,0],[1,0,1],[1,0.9948,0]],[[0,0.9948,0],[0,0,1],[1,0,1]],[[0,0.7876,0],[1,-0.2073,1],[0,-0.2073,1]],[[0,0.7876,0],[1,0.7876,0],[1,-0.2073,1]],[[1,0.7876,0],[0,0.9948,0],[1,0.9948,0]],[[1,0.7876,0],[0,0.7876,0],[0,0.9948,0]],[[0,-0.2073,1],[0,0.9948,0],[0,0.7876,0]],[[0,-0.2073,1],[0,0,1],[0,0.9948,0]]],"rampHalf":[[[1,-0.1658,1],[0,0.3316,0],[1,0.3316,0]],[[1,-0.1658,1],[0,-0.1658,1],[0,0.3316,0]],[[1,0.4974,0],[0,0.3316,0],[0,0.4974,0]],[[1,0.4974,0],[1,0.3316,0],[0,0.3316,0]],[[0,0,1],[0,0.3316,0],[0,-0.1658,1]],[[0,0,1],[0,0.4974,0],[0,0.3316,0]],[[1,0.3316,0],[1,0,1],[1,-0.1658,1]],[[1,0.3316,0],[1,0.4974,0],[1,0,1]],[[1,0,1],[0,-0.1658,1],[1,-0.1658,1]],[[1,0,1],[0,0,1],[0,-0.1658,1]],[[0,0.4974,0],[1,0,1],[1,0.4974,0]],[[0,0.4974,0],[0,0,1],[1,0,1]]],"rampCorner":[[[0,0.7876,0],[0,0,1],[0,0.9948,0]],[[0,0.7876,0],[0,-0.2073,1],[0,0,1]],[[0,-0.2073,1],[1,0,1],[0,0,1]],[[0,-0.2073,1],[1,-0.2073,1],[1,0,1]],[[1,0,1],[0,0.9948,0],[0,0,1]],[[0,0.7876,0],[1,-0.2073,1],[0,-0.2073,1]],[[1,0,1],[0,0.7876,0],[0,0.9948,0]],[[1,0,1],[1,-0.2073,1],[0,0.7876,0]],[[1,-0.2073,1],[0,0.9948,0],[0,0.7876,0]],[[1,-0.2073,1],[1,0,1],[0,0.9948,0]],[[1,-0.2073,0],[1,-0.2073,1],[0,0.7876,0]],[[1,0,0],[0,0.7876,0],[0,0.9948,0]],[[1,0,0],[1,-0.2073,0],[0,0.7876,0]],[[1,-0.2073,0],[1,0,1],[1,-0.2073,1]],[[1,-0.2073,0],[1,0,0],[1,0,1]],[[1,0,0],[0,0.9948,0],[1,0,1]]],"rampCornerIn":[[[1,0.9948,0],[0,0.7876,0],[0,0.9948,0]],[[1,0.9948,0],[1,0.7876,0],[0,0.7876,0]],[[1,0,1],[1,0.9948,0],[0,0.9948,0]],[[1,-0.2073,1],[0,0.9948,0],[0,0.7876,0]],[[1,-0.2073,1],[1,0,1],[0,0.9948,0]],[[1,0,1],[1,0.7876,0],[1,0.9948,0]],[[1,0,1],[1,-0.2073,1],[1,0.7876,0]],[[1,-0.2073,1],[0,0.7876,0],[1,0.7876,0]],[[0,0.7876,0],[0,0.9948,1],[0,0.9948,0]],[[0,0.7876,0],[0,0.7876,1],[0,0.9948,1]],[[1,0,1],[0,0.9948,0],[0,0.9948,1]],[[1,-0.2073,1],[0,0.9948,1],[0,0.7876,1]],[[1,-0.2073,1],[1,0,1],[0,0.9948,1]],[[1,0,1],[0,0.7876,0],[0,0.9948,0]],[[1,0,1],[1,-0.2073,1],[0,0.7876,0]],[[0,0.7876,0],[1,-0.2073,1],[0,0.7876,1]]]};
// Turn a real shape (quarter turns, same as rot) and lift it, into our convention (high side toward DIRS[0]).
const real = (k, turns, dy = 0) => ({ tris: REAL[k].map(t => t.map(p => { const [x, y, z] = rotate(p, turns); return [x, y + dy, z]; })) });
// SM_FloorWedge: 0.66 m thick, top flush with the floor line (y -0.1658 .. 0.0052).
export const TRI_Y = { triBlock: [0, 1], triTile: [-0.1658, 0.0052], sqTile: [-0.1658, 0.0052] };

// Each piece at rot 0. Real pieces carry ready-made triangles; the rest are vertices + convex faces (winding fixed automatically).
const H = 0.5;
const SHAPES = {
  cube: box(1),                        // = SM_Foundation, 512 x 512 x 386
  half: box(H),                        // no Dune equivalent; kept for planning
  steep: real('ramp', 1),              // SM_Ramp: up one floor over one block
  gentleLow: real('rampHalf', 1),      // SM_Ramp_Half: up half a floor over one block
  gentleHigh: real('rampHalf', 1, H),  // the second SM_Ramp_Half of a gentle slope, half a floor up
  corner: real('rampCorner', 2),       // SM_RampCorner
  inner: real('rampCornerIn', 2),      // SM_RampCorner_Inward
  triBlock: tri(...TRI_Y.triBlock),    // = SM_FoundationWedge
  triTile: tri(...TRI_Y.triTile),      // = SM_FloorWedge
  sqTile: slabY(...TRI_Y.sqTile),      // square floor, as thin as the floor wedge
  // Measured from the FModel exports: the arcs are 7 straight segments, walls 0.64 m (0.125 block) thick.
  roundFound: quarterDisc(0, 1),                 // SM_FoundationRoundCorner
  roundFloor: quarterDisc(...TRI_Y.triTile),     // SM_FloorRound
  roundFloorOut: outsideQuarter(...TRI_Y.triTile), // SM_FloorRound_Inverted
  wall: slab(0.9948),                            // SM_Wall, centred on the cell's -z edge
  wallHalf: slab(0.4974),                        // SM_Wall_Half
  wallRound: arcWall(0.9948),                    // SM_WallRoundCorner
  wallRoundHalf: arcWall(0.5003),                // SM_WallRoundCorner_Half
};

// ---- solids from flat outlines (x,z), each face given with its outward direction ----
// (function declarations, not consts: SHAPES above calls these while the module is still loading)
function arc(r) { return Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 14; return [r * Math.cos(a), r * Math.sin(a)]; }); }
function solid(faces) {
  const tris = [];
  for (const { pts, n } of faces) for (let i = 1; i < pts.length - 1; i++) {
    let t = [pts[0], pts[i], pts[i + 1]];
    const u = [t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]], v = [t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]];
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) t = [t[0], t[2], t[1]];
    tris.push(t);
  }
  return { tris };
}
function up(poly, y) { return poly.map(([x, z]) => [x, y, z]); }
function side([ax, az], [bx, bz], y0, y1, n) { return { pts: [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], n }; }
function quarterDisc(y0, y1) {
  const a = arc(1), poly = [[0, 0], ...a], f = [{ pts: up(poly, y1), n: [0, 1, 0] }, { pts: up(poly, y0), n: [0, -1, 0] },
    side([0, 0], a[0], y0, y1, [0, 0, -1]), side([0, 0], a[7], y0, y1, [-1, 0, 0])];
  for (let k = 0; k < 7; k++) { const m = (k + .5) * Math.PI / 14; f.push(side(a[k], a[k + 1], y0, y1, [Math.cos(m), 0, Math.sin(m)])); }
  return solid(f);
}
function outsideQuarter(y0, y1) {
  const a = arc(1), f = [side([1, 0], [1, 1], y0, y1, [1, 0, 0]), side([1, 1], [0, 1], y0, y1, [0, 0, 1])];
  for (let k = 0; k < 7; k++) {
    const m = (k + .5) * Math.PI / 14;
    f.push(side(a[k], a[k + 1], y0, y1, [-Math.cos(m), 0, -Math.sin(m)]));
    f.push({ pts: up([[1, 1], a[k], a[k + 1]], y1), n: [0, 1, 0] }, { pts: up([[1, 1], a[k], a[k + 1]], y0), n: [0, -1, 0] });
  }
  return solid(f);
}
function slab(h) {
  const t = 0.0625;
  return solid([{ pts: up([[0, -t], [1, -t], [1, t], [0, t]], h), n: [0, 1, 0] }, { pts: up([[0, -t], [1, -t], [1, t], [0, t]], 0), n: [0, -1, 0] },
    side([0, -t], [1, -t], 0, h, [0, 0, -1]), side([0, t], [1, t], 0, h, [0, 0, 1]), side([0, -t], [0, t], 0, h, [-1, 0, 0]), side([1, -t], [1, t], 0, h, [1, 0, 0])]);
}
function arcWall(h) {
  const o = arc(1.0625), i = arc(0.9375), f = [side(i[0], o[0], 0, h, [0, 0, -1]), side(i[7], o[7], 0, h, [-1, 0, 0])];
  for (let k = 0; k < 7; k++) {
    const m = (k + .5) * Math.PI / 14, r = [Math.cos(m), 0, Math.sin(m)];
    f.push(side(o[k], o[k + 1], 0, h, r), side(i[k], i[k + 1], 0, h, r.map(v => -v)));
    const q = [i[k], o[k], o[k + 1], i[k + 1]];
    f.push({ pts: up(q, h), n: [0, 1, 0] }, { pts: up(q, 0), n: [0, -1, 0] });
  }
  return solid(f);
}

// Equilateral triangle, side 1: base on the cell's +x edge, point sticking out 0.866 past it, from y0 to y1.
function tri(y0, y1) {
  const a = 1 + Math.sqrt(3) / 2;
  return {
    v: [[1,y0,0],[1,y0,1],[a,y0,0.5],[1,y1,0],[1,y1,1],[a,y1,0.5]],
    f: [[0,1,2],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]],
  };
}

function slabY(y0, y1) {
  return {
    v: [[0,y0,0],[1,y0,0],[1,y0,1],[0,y0,1],[0,y1,0],[1,y1,0],[1,y1,1],[0,y1,1]],
    f: [[0,1,2,3],[4,5,6,7],[0,1,5,4],[3,2,6,7],[0,3,7,4],[1,2,6,5]],
  };
}

function box(h) {
  return {
    v: [[0,0,0],[1,0,0],[1,0,1],[0,0,1],[0,h,0],[1,h,0],[1,h,1],[0,h,1]],
    f: [[0,1,2,3],[4,5,6,7],[0,1,5,4],[3,2,6,7],[0,3,7,4],[1,2,6,5]],
  };
}

const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

function rotate([x, y, z], rot) {
  let dx = x - 0.5, dz = z - 0.5;
  for (let i = 0; i < rot; i++) [dx, dz] = [-dz, dx];
  return [dx + 0.5, y, dz + 0.5];
}

// Does the piece completely cover the cell side at axis (0=x,1=y,2=z) = v (0 or 1)?
const fullCache = new Map();
export function hasFullFace(piece, rot, axis, v) {
  const k = `${piece}${rot}${axis}${v}`;
  if (fullCache.has(k)) return fullCache.get(k);
  let area = 0;
  for (const t of pieceTriangles(piece, rot)) {
    if (t.every(p => p[axis] === v)) area += Math.hypot(...cross(sub(t[1], t[0]), sub(t[2], t[0]))) / 2;
  }
  const r = area > 0.999;
  fullCache.set(k, r);
  return r;
}

const cache = new Map();
export function pieceTriangles(piece, rot = 0) {
  rot = ((rot % 4) + 4) % 4;
  const key = piece + rot;
  if (cache.has(key)) return cache.get(key);
  const s = SHAPES[piece];
  if (!s) throw new Error('unknown piece ' + piece);
  const tris = s.tris ? s.tris.map(t => t.map(p => rotate(p, rot))) : facesToTris(s.v.map(p => rotate(p, rot)), s.f);
  cache.set(key, tris);
  return tris;
}

function facesToTris(v, faces) {
  const c = v.reduce((a, p) => [a[0]+p[0], a[1]+p[1], a[2]+p[2]], [0,0,0]).map(n => n / v.length);
  const tris = [];
  for (const face of faces) {
    for (let i = 1; i < face.length - 1; i++) {
      let t = [v[face[0]], v[face[i]], v[face[i+1]]];
      const n = cross(sub(t[1], t[0]), sub(t[2], t[0]));
      if (dot(n, sub(t[0], c)) < 0) t = [t[0], t[2], t[1]];
      tris.push(t);
    }
  }
  return tris;
}

// ---------- imported (custom) pieces ----------
// tris: ready-made outward triangles in cell coords. They live in cells like a cube and turn with rot.
const CUSTOM_COLORS = ['#c97b4a', '#6f8fd8', '#b5a642', '#d35d9b', '#4aa7a0', '#8c6bd1', '#d08f3a', '#5fa35f'];
let customN = 0;
export function registerPiece(id, { name, tris, color }) {
  unregisterPiece(id);
  PIECES[id] = { name, color: color || CUSTOM_COLORS[customN++ % CUSTOM_COLORS.length], custom: true };
  SHAPES[id] = { tris };
}
export function unregisterPiece(id) {
  if (!PIECES[id]?.custom) return;
  delete PIECES[id]; delete SHAPES[id];
  for (let r = 0; r < 4; r++) { cache.delete(id + r); for (let a = 0; a < 3; a++) for (const v of [0, 1]) fullCache.delete(`${id}${r}${a}${v}`); }
}

// World-space triangles of an edge piece (triangle or angled square) standing on floor y, from its corners [[x,z],...].
export function triPrism(piece, corners, y = 0) {
  const [y0, y1] = TRI_Y[piece] || [0, 1], n = corners.length, ix = [...Array(n).keys()];
  const v = [...corners.map(([x, z]) => [x, y + y0, z]), ...corners.map(([x, z]) => [x, y + y1, z])];
  return facesToTris(v, [ix, ix.map(i => i + n), ...ix.map(i => [i, (i + 1) % n, (i + 1) % n + n, i + n])]);
}
// The outline edges of that prism (3 per corner), flat [x,y,z, x,y,z, ...].
export function triPrismEdges(piece, corners, y = 0) {
  const [y0, y1] = TRI_Y[piece] || [0, 1], out = [], a = y + y0, b = y + y1, n = corners.length;
  for (let i = 0; i < n; i++) {
    const [x, z] = corners[i], [x2, z2] = corners[(i + 1) % n];
    out.push(x, a, z, x2, a, z2, x, b, z, x2, b, z2, x, a, z, x, b, z);
  }
  return out;
}
