// Export a grid to OBJ (with vertex colors, one group per piece) or ASCII STL.
import { PIECES, GAME, pieceTriangles, hasFullFace, triPrism } from './pieces.js';
import { key, parseKey, edgeTris, wallTris } from './model.js';

const f = (n) => +n.toFixed(4);

// Triangles of one cell (cell-local coords) minus faces pressed flat against a neighbour's full side.
// counts(nx, ny, nz) may say a neighbour should be ignored (e.g. hidden floors in the 3D view).
export function visibleTriangles(grid, x, y, z, cell, counts) {
  const out = [];
  for (const t of pieceTriangles(cell.piece, cell.rot)) {
    let hidden = false;
    for (let ax = 0; ax < 3 && !hidden; ax++) {
      const v = t[0][ax];
      if ((v === 0 || v === 1) && t[1][ax] === v && t[2][ax] === v) {
        const n = [x, y, z]; n[ax] += v ? 1 : -1;
        const nb = grid.get(key(n[0], n[1], n[2]));
        hidden = !!nb && hasFullFace(nb.piece, nb.rot, ax, 1 - v) && (!counts || counts(n[0], n[1], n[2]));
      }
    }
    if (!hidden) out.push(t);
  }
  return out;
}

// All visible triangles in metres (x/z: GAME.cell per block, y: GAME.layer per floor).
function worldTris(grid, piece) {
  const tris = [];
  const m = ([a, b, e]) => [a * GAME.cell, b * GAME.layer, e * GAME.cell];
  for (const [k, c] of grid) {
    if (piece && c.piece !== piece) continue;
    const [x, y, z] = parseKey(k);
    for (const t of visibleTriangles(grid, x, y, z, c)) tris.push(t.map(([a, b, e]) => m([a + x, b + y, e + z])));
  }
  for (const tr of grid.tris || []) {
    if (piece && tr.piece !== piece) continue;
    for (const t of edgeTris(tr)) tris.push(t.map(m));
  }
  for (const w of grid.walls || []) {
    if (piece && w.piece !== piece) continue;
    for (const t of wallTris(w)) tris.push(t.map(m));
  }
  return tris;
}

export function toOBJ(grid) {
  const lines = ['# Block Planner export', '# Units: metres (Dune: 1 block = 5.12 m wide, 1 floor = 3.86 m tall)'];
  let n = 0;
  for (const [id, p] of Object.entries(PIECES)) {
    const tris = worldTris(grid, id);
    if (!tris.length) continue;
    const rgb = [1, 3, 5].map(i => f(parseInt(p.color.slice(i, i + 2), 16) / 255)).join(' ');
    lines.push(`g ${id}`);
    const idx = new Map();
    const faces = [];
    for (const t of tris) {
      faces.push(t.map(v => {
        const k = v.map(f).join(' ');
        if (!idx.has(k)) { idx.set(k, ++n); lines.push(`v ${k} ${rgb}`); }
        return idx.get(k);
      }));
    }
    for (const fc of faces) lines.push(`f ${fc.join(' ')}`);
  }
  return lines.join('\n') + '\n';
}

export function toSTL(grid) {
  const out = ['solid blockplan'];
  for (const [a, b, c] of worldTris(grid)) {
    const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
    let nx = u[1]*v[2]-u[2]*v[1], ny = u[2]*v[0]-u[0]*v[2], nz = u[0]*v[1]-u[1]*v[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    out.push(`facet normal ${f(nx/l)} ${f(ny/l)} ${f(nz/l)}`, ' outer loop',
      ...[a, b, c].map(p => `  vertex ${p.map(f).join(' ')}`), ' endloop', 'endfacet');
  }
  out.push('endsolid blockplan');
  return out.join('\n') + '\n';
}
