// Printable plan sheets: every floor drawn top-down at a standard architect scale, in millimetres,
// so printing the SVG at 100% gives a true-scale drawing. X runs right, Z runs down (same as the app's plan).
import { PIECES, DIRS, GAME, pieceTriangles } from './pieces.js';
import { bounds, countPieces, parseKey, triVerts, claimPlan, wallTris } from './model.js';

const SCALES = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000];
const n2 = (n) => String(+n.toFixed(2));
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmtM = (m) => `${n2(m)} m`;

// The closest (most detailed) standard scale at which `metres` fits in `maxMm` of paper.
export function pickScale(metres, maxMm) {
  return SCALES.find(s => (metres * 1000) / s <= maxMm) || SCALES[SCALES.length - 1];
}

const A3 = { w: 420, h: 297 }; // landscape, mm
const M = 12;                  // page margin
const GUT = { l: 8, t: 12, r: 16, b: 16 }; // room round each panel for its title and dimension lines
const INK = '#222', MUTE = '#777', LINE = '#c8c8c8';

export function planSheetSVG(grid, { title = 'Block Planner', consoleFloor } = {}) {
  const b = bounds(grid);
  if (!b) throw new Error('The build is empty: add a shape first.');
  const w = b.maxX - b.minX + 1, d = b.maxZ - b.minZ + 1;
  const floors = []; for (let y = b.minY; y <= b.maxY; y++) floors.push(y);
  const all = countPieces(grid);
  const parts = Object.keys(PIECES).filter(p => all[p]).map(p => [PIECES[p], all[p]]);
  const partCols = 3, partRows = Math.ceil(parts.length / partCols), tbH = 4 + 36 + partRows * 5;
  // A panel is at most 180 mm across; then coarsen the scale until every floor fits on one A3 landscape page
  // (panels wrap into a grid). A build too big even at the coarsest scale just gets a bigger sheet.
  const layout = (scale) => {
    const cs = (GAME.cell * 1000) / scale, pw = w * cs + GUT.l + GUT.r, ph = d * cs + GUT.t + GUT.b;
    const cols = Math.max(1, Math.min(floors.length, Math.floor((A3.w - 2 * M) / pw))), rows = Math.ceil(floors.length / cols);
    return { scale, cs, pw, ph, cols, rows, fits: 2 * M + cols * pw <= A3.w && 2 * M + rows * ph + tbH <= A3.h };
  };
  const first = SCALES.indexOf(pickScale(Math.max(w, d) * GAME.cell, 180));
  const L = SCALES.slice(first).map(layout).find(l => l.fits) || layout(SCALES[SCALES.length - 1]);
  const { scale, cs, pw, ph, cols, rows } = L;   // cs: one block on paper, mm

  // cells grouped by floor
  const byFloor = new Map(floors.map(y => [y, []]));
  for (const [k, c] of grid) { const p = parseKey(k); byFloor.get(p[1])?.push([p[0], p[2], c]); }

  const X = (x) => n2((x - b.minX) * cs), Z = (z) => n2((z - b.minZ) * cs);
  const panels = floors.map((y, i) => {
    const ox = M + (i % cols) * pw + GUT.l, oy = M + Math.floor(i / cols) * ph + GUT.t;
    const out = [`<g data-floor="${y}" transform="translate(${n2(ox)} ${n2(oy)})">`];
    out.push(`<text x="0" y="-5" font-size="4" font-weight="600">Floor ${y} · ${y >= 0 ? '+' : ''}${fmtM(y * GAME.layer)}</text>`);
    // floor below, faint, so walls and stairs can be lined up
    const here = new Set(byFloor.get(y).map(([x, z]) => `${x},${z}`));
    for (const [x, z] of byFloor.get(y - 1) || []) if (!here.has(`${x},${z}`)) out.push(`<rect x="${X(x)}" y="${Z(z)}" width="${n2(cs)}" height="${n2(cs)}" fill="${MUTE}" opacity=".15"/>`);
    for (const [x, z, c] of byFloor.get(y)) {
      const P = PIECES[c.piece]; if (!P) continue;
      if (P.custom || P.outline) {
        for (const t of pieceTriangles(c.piece, c.rot).slice(0, 2000)) out.push(`<polygon points="${t.map(([vx, , vz]) => `${X(x + vx)},${Z(z + vz)}`).join(' ')}" fill="${P.color}"/>`);
        if (P.custom) out.push(`<rect x="${X(x)}" y="${Z(z)}" width="${n2(cs)}" height="${n2(cs)}" fill="none" stroke="${INK}" stroke-width=".15" stroke-dasharray=".8 .8"/>`);
      } else {
        out.push(`<rect x="${X(x)}" y="${Z(z)}" width="${n2(cs)}" height="${n2(cs)}" fill="${P.color}" stroke="${INK}" stroke-width=".2"/>`);
        out.push(mark(c, (x - b.minX) * cs, (z - b.minZ) * cs, cs));
      }
    }
    for (const t of grid.tris || []) {
      if (t.y !== y || !PIECES[t.piece]) continue;
      out.push(`<polygon points="${triVerts(t).map(([vx, vz]) => `${X(vx)},${Z(vz)}`).join(' ')}" fill="${PIECES[t.piece].color}" stroke="${INK}" stroke-width=".25"${t.piece === 'triTile' || t.piece === 'sqTile' ? ' stroke-dasharray="1 .7"' : ''}/>`);
    }
    // walls: their top faces seen from above
    for (const w of grid.walls || []) {
      if (w.y !== y || !PIECES[w.piece]) continue;
      const col = PIECES[w.piece].color;
      for (const t of upFaces(wallTris(w))) out.push(`<polygon points="${t.map(([vx, , vz]) => `${X(vx)},${Z(vz)}`).join(' ')}" fill="${col}" stroke="${col}" stroke-width=".15"/>`);
    }
    // block grid
    const g = [];
    for (let i2 = 0; i2 <= w; i2++) g.push(`M${n2(i2 * cs)} 0V${n2(d * cs)}`);
    for (let k = 0; k <= d; k++) g.push(`M0 ${n2(k * cs)}H${n2(w * cs)}`);
    out.push(`<path d="${g.join('')}" fill="none" stroke="${LINE}" stroke-width=".1"/>`);
    out.push(dims(w, d, cs));
    out.push('</g>');
    return out.join('');
  });

  // title block: name, size, scale bar, parts list
  const tbY = M + rows * ph + 4;
  const sheetW = Math.max(M * 2 + cols * pw, 200), sheetH = M + rows * ph + tbH + M;
  const claim = claimPlan(grid, { consoleFloor });
  const bar = 4 * cs <= 80 ? 4 : 1;   // scale bar of 4 blocks, or 1 if blocks are huge on paper
  const tb = [`<g transform="translate(${M} ${n2(tbY)})">`,
    `<line x1="0" y1="0" x2="${n2(sheetW - 2 * M)}" y2="0" stroke="${INK}" stroke-width=".3"/>`,
    `<text x="0" y="7" font-size="5" font-weight="700">${esc(title)}</text>`,
    `<text x="0" y="13" font-size="3.4">${esc(GAME.name)} · ${w} × ${d} blocks, ${floors.length} floor${floors.length > 1 ? 's' : ''} · ${fmtM(w * GAME.cell)} × ${fmtM(d * GAME.cell)}, ${fmtM(floors.length * GAME.layer)} tall</text>`,
    `<text x="0" y="18.5" font-size="3.4">Scale 1:${scale} when printed at 100% · 1 block = ${fmtM(GAME.cell)} · 1 floor = ${fmtM(GAME.layer)} · X → right, Z ↓ down</text>`,
    `<text x="0" y="24.5" font-size="3.4" font-weight="700"${claim.fits ? '' : ' fill="#b03a2e"'}>Base claim: ${esc(claim.text)} (claim is 10 × 10 blocks, 14 floors, before stakes)</text>`];
  const bx = sheetW - 2 * M - bar * cs;
  for (let i = 0; i < bar; i++) tb.push(`<rect x="${n2(bx + i * cs)}" y="4" width="${n2(cs)}" height="2" fill="${i % 2 ? '#fff' : INK}" stroke="${INK}" stroke-width=".2"/>`);
  tb.push(`<text x="${n2(bx)}" y="10.5" font-size="3" text-anchor="middle">0</text><text x="${n2(bx + bar * cs)}" y="10.5" font-size="3" text-anchor="middle">${fmtM(bar * GAME.cell)}</text>`);
  parts.forEach(([P, n], i) => {
    const px = (i % partCols) * 70, py = 32 + Math.floor(i / partCols) * 5;
    tb.push(`<rect x="${px}" y="${py - 2.6}" width="3" height="3" fill="${P.color}" stroke="${INK}" stroke-width=".15"/><text x="${px + 4.5}" y="${py}" font-size="3.2">${esc(P.name)}: ${n}</text>`);
  });
  tb.push('</g>');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(sheetW)}mm" height="${n2(sheetH)}mm" viewBox="0 0 ${n2(sheetW)} ${n2(sheetH)}" font-family="Helvetica, Arial, sans-serif" fill="${INK}">`
    + `<rect width="100%" height="100%" fill="#fff"/>` + panels.join('') + tb.join('') + '</svg>';
}

// Ramp direction arrows (rising toward the arrow head), as on the app's plan.
function mark(c, px, pz, cs) {
  if (c.piece === 'cube') return '';
  const cx = px + cs / 2, cz = pz + cs / 2, sw = n2(Math.max(.2, cs / 40));
  if (c.piece === 'half') return `<rect x="${n2(px + cs * .2)}" y="${n2(cz - cs * .05)}" width="${n2(cs * .6)}" height="${n2(cs * .1)}" fill="${INK}" opacity=".6"/>`;
  let [dx, dz] = DIRS[c.rot] || DIRS[0];
  if (c.piece === 'corner' || c.piece === 'inner') { const [ex, ez] = DIRS[(c.rot + 1) % 4]; dx += ex; dz += ez; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
  const L = cs * .32, a = cs * .16, tx = cx + dx * L, tz = cz + dz * L;
  let s = `<path d="M${n2(cx - dx * L)} ${n2(cz - dz * L)}L${n2(tx)} ${n2(tz)}M${n2(tx - dx * a - dz * a)} ${n2(tz - dz * a + dx * a)}L${n2(tx)} ${n2(tz)}L${n2(tx - dx * a + dz * a)} ${n2(tz - dz * a - dx * a)}" fill="none" stroke="${INK}" stroke-width="${sw}" opacity=".7"/>`;
  if (c.piece === 'gentleLow' || c.piece === 'gentleHigh') s += `<circle cx="${n2(cx - dx * L)}" cy="${n2(cz - dz * L)}" r="${n2(cs * .07)}" fill="${INK}" opacity=".7"/>`;
  return s;
}

// Overall width (below) and depth (right) dimension lines with end ticks.
function dims(w, d, cs) {
  const W = w * cs, D = d * cs, y = D + 7, x = W + 7, t = 1.5;
  return `<g stroke="${INK}" stroke-width=".2">`
    + `<path d="M0 ${n2(D + 2)}V${n2(y + t)}M${n2(W)} ${n2(D + 2)}V${n2(y + t)}M0 ${n2(y)}H${n2(W)}M${-t} ${n2(y + t)}L${t} ${n2(y - t)}M${n2(W - t)} ${n2(y + t)}L${n2(W + t)} ${n2(y - t)}"/>`
    + `<path d="M${n2(W + 2)} 0H${n2(x + t)}M${n2(W + 2)} ${n2(D)}H${n2(x + t)}M${n2(x)} 0V${n2(D)}M${n2(x - t)} ${t}L${n2(x + t)} ${-t}M${n2(x - t)} ${n2(D + t)}L${n2(x + t)} ${n2(D - t)}"/></g>`
    + `<text x="${n2(W / 2)}" y="${n2(y - 1.2)}" font-size="3.2" text-anchor="middle">${fmtM(w * GAME.cell)} (${w} block${w > 1 ? 's' : ''})</text>`
    + `<text transform="translate(${n2(x + 1.2)} ${n2(D / 2)}) rotate(90)" font-size="3.2" text-anchor="middle" y="-0.4">${fmtM(d * GAME.cell)} (${d} block${d > 1 ? 's' : ''})</text>`;
}

// Triangles facing up (their outline from above, without the sides).
function upFaces(tris) {
  return tris.filter(([a, b, c]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-9);
}
