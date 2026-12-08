// Read Dune piece shapes from FModel JSON exports (StaticMesh + BodySetup "Save Properties").
// We use the collision shape (AggGeom): it is the piece's true outline without decoration.
// Unreal units are cm, Z up. A grid cell is GAME.cell wide and GAME.layer tall, with the
// foundation's pivot at the centre of its base, so: x = X/cell + .5, z = Y/cell + .5, y = Z/layer.
// Swapping Y and Z also turns Unreal's left-handed axes into our right-handed ones (no mirroring).
import { GAME } from './pieces.js';

const CELL = GAME.cell * 100, LAYER = GAME.layer * 100; // in Unreal cm
export const MAX_TRIS = 6000;
export const PLACEHOLDER_NOTE = 'Placeholder: a solid box the size of the piece. The real shape (curves, openings) is not in this file. Use at your own risk.';

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const vec = (o, d = 0) => [num(o?.X, d), num(o?.Y, d), num(o?.Z, d)];

function quatRotate([x, y, z], q) {
  const qx = num(q?.X), qy = num(q?.Y), qz = num(q?.Z), qw = num(q?.W, 1);
  const l = Math.hypot(qx, qy, qz, qw) || 1, [a, b, c, w] = [qx / l, qy / l, qz / l, qw / l];
  // v' = v + 2w(q x v) + 2 q x (q x v)
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  return [x + w * tx + (b * tz - c * ty), y + w * ty + (c * tx - a * tz), z + w * tz + (a * ty - b * tx)];
}

// Unreal FRotator (degrees) applied to a vector, same as FRotationMatrix (row vectors).
function rotatorRotate([x, y, z], r) {
  const d = Math.PI / 180, P = num(r?.Pitch) * d, Y = num(r?.Yaw) * d, R = num(r?.Roll) * d;
  const sp = Math.sin(P), cp = Math.cos(P), sy = Math.sin(Y), cy = Math.cos(Y), sr = Math.sin(R), cr = Math.cos(R);
  const m0 = [cp * cy, cp * sy, sp], m1 = [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp], m2 = [-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp];
  return [0, 1, 2].map(i => x * m0[i] + y * m1[i] + z * m2[i]);
}

function boxCorners(min, max) {
  const c = [];
  for (const X of [min[0], max[0]]) for (const Y of [min[1], max[1]]) for (const Z of [min[2], max[2]]) c.push([X, Y, Z]);
  return c;
}

// Convex hull of a point set, as outward triangles. Collision elements are convex by definition, and the
// game's own IndexData can hold extra or inside triangles, so the solid is rebuilt from its points alone.
// Brute force over point triples (collision hulls have a few dozen points at most); faces sharing a plane
// are merged into one polygon and fanned, so a box gives exactly 12 triangles.
export function hullTris(pts, eps = 0.01) {
  const P = []; // drop duplicate points (the game data repeats corners)
  for (const p of pts) if (!P.some(q => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < eps)) P.push(p);
  if (P.length < 4) return [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const planes = [];
  const n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let nrm = cross(sub(P[j], P[i]), sub(P[k], P[i]));
    const l = Math.hypot(...nrm); if (l < 1e-6) continue;
    nrm = nrm.map(v => v / l);
    let d = dot(nrm, P[i]), pos = false, neg = false;
    for (const q of P) { const s = dot(nrm, q) - d; if (s > eps) pos = true; else if (s < -eps) neg = true; if (pos && neg) break; }
    if (pos && neg) continue;
    if (pos) { nrm = nrm.map(v => -v); d = -d; } // make the normal point away from the solid
    if (planes.some(pl => dot(pl.n, nrm) > 1 - 1e-6 && Math.abs(pl.d - d) < eps)) continue;
    planes.push({ n: nrm, d });
  }
  const tris = [];
  for (const { n: nrm, d } of planes) {
    const on = P.filter(q => Math.abs(dot(nrm, q) - d) < eps);
    if (on.length < 3) continue;
    const c = on.reduce((a, q) => [a[0] + q[0], a[1] + q[1], a[2] + q[2]], [0, 0, 0]).map(v => v / on.length);
    const u = sub(on[0], c), ul = Math.hypot(...u); const ux = u.map(v => v / ul), vx = cross(nrm, ux);
    on.sort((a, b) => Math.atan2(dot(sub(a, c), vx), dot(sub(a, c), ux)) - Math.atan2(dot(sub(b, c), vx), dot(sub(b, c), ux)));
    for (let i = 1; i < on.length - 1; i++) tris.push([on[0], on[i], on[i + 1]]); // counter-clockwise about nrm = outward
  }
  return tris;
}

function convexTris(el) {
  const tf = el.Transform || {}, s = vec(tf.Scale3D, 1), t = vec(tf.Translation);
  const pts = (el.VertexData || []).slice(0, 256).map(p => { const r = quatRotate(vec(p).map((n, i) => n * s[i]), tf.Rotation); return [r[0] + t[0], r[1] + t[1], r[2] + t[2]]; });
  return hullTris(pts);
}

function boxTris(el) {
  const h = [num(el.X) / 2, num(el.Y) / 2, num(el.Z) / 2], c = vec(el.Center);
  if (!(h[0] > 0 && h[1] > 0 && h[2] > 0)) return [];
  return hullTris(boxCorners(h.map(n => -n), h).map(p => { const r = rotatorRotate(p, el.Rotation); return [r[0] + c[0], r[1] + c[1], r[2] + c[2]]; }));
}

const toCell = ([X, Y, Z]) => [X / CELL + 0.5, Z / LAYER, Y / CELL + 0.5].map(n => Math.round(n * 1e4) / 1e4 + 0);

// Returns [{ name, tris (cell coords), size: { w, d, h } in metres }]. Throws Error with a plain message.
export function parseFModel(text, fileName = 'file') {
  let data;
  try { data = JSON.parse(text); } catch (e) {
    throw new Error(`${fileName} is not valid JSON. In FModel, right-click the mesh and use "Save Properties (.json)", then import that file.`);
  }
  const objs = (Array.isArray(data) ? data : [data]).filter(o => o && typeof o === 'object');
  const meshes = objs.filter(o => o.Type === 'StaticMesh' && o.Name);
  // Bodies that collide with the full visual mesh have no AggGeom; that mesh isn't in the JSON either,
  // so they become a box filling the mesh's bounds (a placeholder, flagged so the app can warn).
  const meshOnly = (o) => o.Type === 'BodySetup' && !o.Properties?.AggGeom && o.Properties?.CollisionTraceFlag === 'CTF_UseComplexAsSimple';
  const bodies = objs.filter(o => o.Properties?.AggGeom || meshOnly(o));
  const out = [];
  for (const b of bodies) {
    // Outer is "SM_X" or, in real FModel output, { ObjectName: "StaticMesh'SM_X'" }
    const outer = typeof b.Outer === 'string' ? b.Outer : (String(b.Outer?.ObjectName || '').match(/'([^']+)'/) || [])[1] || '';
    // name: its Outer mesh, else the StaticMesh that points at this BodySetup, else the file name
    const mesh = (outer && meshes.find(m => m.Name === outer))
      || meshes.find(m => { const ref = String(m.BodySetup?.ObjectName || ''); return ref.includes(`:${b.Name}'`) && (!outer || ref.includes(`'${outer}:`)); })
      || (bodies.length === 1 && meshes.length === 1 ? meshes[0] : null);
    let name = String(mesh?.Name || outer || fileName.replace(/\.json$/i, '')).slice(0, 46);
    const g = b.Properties.AggGeom;
    let tris = [], placeholder = false;
    if (g) {
      for (const el of g.ConvexElems || []) tris.push(...convexTris(el));
      for (const el of g.BoxElems || []) tris.push(...boxTris(el));
    } else {
      const eb = mesh?.Properties?.ExtendedBounds, o = vec(eb?.Origin), e = vec(eb?.BoxExtent);
      if (!(e[0] > 0 && e[1] > 0 && e[2] > 0)) continue;
      tris = hullTris(boxCorners(o.map((c, i) => c - e[i]), o.map((c, i) => c + e[i])));
      placeholder = true;
      name += ' (placeholder)';
    }
    if (!tris.length) continue;
    if (tris.length > MAX_TRIS) throw new Error(`${name} has ${tris.length} collision triangles; the limit is ${MAX_TRIS}.`);
    // Unreal (X,Y,Z) -> cell (x,y,z); swapping two axes flips handedness, so re-wind each triangle
    tris = tris.map(([a, b2, c]) => [toCell(a), toCell(c), toCell(b2)]);
    let v = tris.flat();
    const lo = (i) => Math.min(...v.map(p => p[i])), hi = (i) => Math.max(...v.map(p => p[i])), span = (i) => hi(i) - lo(i);
    // Walls, railings, door frames: thin and centred in the cell, but Dune snaps them to a cell edge.
    // Move them onto the cell's -z edge (rotating the piece then visits the other three edges).
    let edge = false;
    if (span(2) <= 0.3 && Math.abs((lo(2) + hi(2)) / 2 - 0.5) < 0.05 && span(0) >= 0.9) {
      edge = true;
      tris = tris.map(t => t.map(([x, y, z]) => [x, y, Math.round((z - 0.5) * 1e4) / 1e4 + 0]));
      v = tris.flat();
    }
    const r2 = (n) => Math.round(n * 100) / 100;
    const piece = { name, tris, edge, size: { w: r2(span(0) * GAME.cell), d: r2(span(2) * GAME.cell), h: r2(span(1) * GAME.layer) } };
    if (placeholder) Object.assign(piece, { placeholder, note: PLACEHOLDER_NOTE });
    out.push(piece);
  }
  if (!out.length) throw new Error(`No collision shape found in ${fileName}. Export the StaticMesh (SM_...) with "Save Properties (.json)"; it must include its BodySetup with AggGeom.`);
  return out;
}
