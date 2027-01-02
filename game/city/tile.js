// Pure functions: they run in a worker, or on the main thread as a fallback.
// Data and meshes are in metres; city.js applies the city scale.
import { reopened } from './reopen.js'; import { keep, replaced, build, NOFENCE, NODECK } from './landmarks.js';
import { NOTREE } from './landmarks2.js';
import { readData } from './data-source.js'; import earcut from './earcut.js'; import { clearMouths } from './tunnels.js'; import { isCurve, layStreets, stripName, BARE } from './roads.js'; import { isBridge, spanGap } from './decks.js'; import { spanStyle } from './bridge-styles.js'; import { drawSpan, drawPier } from './bridge-look.js'; import { PATCH, LEVEL, inside, isJunction } from './crossroads.js'; import { whole } from './markings.js';
import { furnish, overGarage, dropGarages } from './garages.js';
import { faceOf, mapper, repeatOf, roofFrame, onRoof, plain, ROOF_FACE } from './surface.js';
import { applyCuts, gone, fenceId, objectsAt, makerOf, textures, materials } from './edits.js';
import { readBase, compileTile, sitsOn, WALLS } from './world.js'; import { DECK_LAYER, builtOf } from './built-textures.js';
import { terrainLevels, levelIndex } from './terrain-mesh.js'; import { boxAround } from './pose.js'; import { refine, shapeGrid, isShaped, riseAt, drawCovers } from './relief.js';
export const T = 500, R = 9000, NT = 36, REG = 4;   // tile edge, data radius, ground level, tile count, tiles per file
const hex = h => [1, 3, 5].map(i => 255 * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), pal = a => a.map(hex);
export const WALL = [pal(['#ead9bd', '#e2c9a0', '#d9b98c', '#e8dccb', '#d3c8b4', '#dcb7a0', '#cdd1bd', '#e6cf9a', '#d8c3b0', '#f2e9da']), pal(['#ebe7dd', '#dcd6ca', '#e9dfc8', '#d6dbd8', '#efe3cf', '#ddc9b0']), pal(['#ffffff', '#e8d6cc', '#ffe6d6', '#dccac4']), pal(['#ffffff', '#dfe9f2', '#f2e6d8']), pal(['#d3d6d6', '#bcc5c9', '#dcd7cb', '#aab6b0']), pal(['#cfc8ba', '#b9b1a3', '#d8cfbd', '#a99f90'])];
export const ROOF = [pal(['#8a8782', '#77746f', '#98938b', '#a29c92']), pal(['#a5533a', '#93462f', '#b0614a']), pal(['#5b5855', '#504f51']), pal(['#7a5645', '#6b4c3e'])];
const MARKET_COLORS = pal(['#b98650', '#a2574a', '#7b9279', '#c9ae66', '#c2a184', '#a5767a', '#8797a5', '#cdbd92', '#9a5a4b', '#959a6c', '#c8a578', '#b7b1a2']), onMarketSquare = (r, ox, oz) => { const x = r[0] / 10 + ox, z = r[1] / 10 + oz; return x > -112 && x < 98 && z > -100 && z < 112; };
/* lane lines, metres: length and gap; 0 middle of the road, 1 between lanes, 2 double solid */
const DASH = [[4, 5], [3, 6], [1e3, 0], [1e3, 0], [2, 2]];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const GN = 100;   // terrain cells per tile edge (every 5 m)
/* second differences in cm, deflate, base64 → metres */
export async function terrain(D) {
  const o = new Float32Array((GN + 1) ** 2); if (!D || !D.h) return o; const b = Uint8Array.from(atob(D.h), c => c.charCodeAt(0)), d = new Int16Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), n = GN + 1, a = new Int32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0, s = 0; i < n; i++, k++) { s += d[k]; a[k] = s + (j ? a[k - n] : 0); }
  for (let k = 0; k < a.length; k++) o[k] = a[k] / 100; for (let i = 0; i < (D.fill?.length || 0); i += 2) o[D.fill[i]] = D.fill[i + 1] / 100; return o;
}
/* cells along the edge of a height grid: GN, or FINE where the ground was changed by hand */
export const cellsOf = h => Math.round(Math.sqrt(h.length)) - 1;
export const sampler = h => { const N = cellsOf(h), M = N - 1e-4; return (x, z) => { const u = Math.min(M, Math.max(0, x / T * N)), v = Math.min(M, Math.max(0, z / T * N)), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * (N + 1) + i, a = h[k], b = h[k + 1], c = h[k + N + 1], d = h[k + N + 2]; return f + g <= 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g); }; };

/* first layer of the textures from the atlas, see city.js */
export const FH = [1.5, 1.8, 1.4, 1.4, .8, 4.5, .9]; // metres, usual heights of FENCES
export const OWN = 25;
const LV = (m, sd, lev) => m == 0 ? (lev <= 2 ? 12 : [0, 8, 9][sd % 3]) : m == 1 ? [1, 10, 1, 11][sd % 4] : m == 3 ? [3, 13][sd % 2] : m;

/* HM has the trenches of tunnels cut in it, D.v holds the ground lying above them: [grid point, cm, ...] */
const surfaceOf = (D, HM) => { if (!D.v) return HM; const o = HM.slice(); for (let i = 0; i < D.v.length; i += 2) o[D.v[i]] = D.v[i + 1] / 100; return o; };
const TUBE = 4.9;   // clearance, as CLEAR in map/tunnels.py

/* { h: ground to drive on, top: with what lies above the tunnels, flat: 5 m grid without the changes, only where there are any, base: the same for h } */
export async function groundOf(D, i, j) { const h = await terrain(D), top = D ? surfaceOf(D, h) : h; if (!isShaped(i, j)) return { h, top }; const f = shapeGrid(refine(h), null, i, j), t = top == h ? f : shapeGrid(refine(top), null, i, j); return { h: f, top: t, flat: top, base: h }; }
/* rows that hold heights of their own go up and down with the ground, except what is not lying on it */
function raise(D, { top, flat }) {
  if (!flat) return D; const ox = D.i * T - R, oz = D.j * T - R, was = sampler(flat), now = sampler(top), up = (x, z, y) => riseAt(x + ox, z + oz, y), lies = (x, z, y) => Math.abs(y - was(x, z)) < 1.2;
  const b = D.b.map(q => { if (q.fresh || !q[9].some((v, i) => i % 2 == 0 && up(v / 10, q[9][i + 1] / 10, -999))) return q; const outline = [q[9].map(v => v / 10)], a = sitsOn(outline, was), c = sitsOn(outline, (x, z) => { const y = was(x, z); return y + up(x, z, y); }), r = Object.assign(q.slice(), { own: q.own }); r[8] = [Math.round(q[8][0] + (c[0] - a[0]) * 10), Math.round(q[8][1] + (c[1] - a[1]) * 10), ...q[8].slice(2)]; return r; });
  const rt = (D.rt || []).flatMap(q => { const [c, x0, z0, y0, x1, z1, y1] = q, n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 20) || 1, P = []; let any = false; for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t, d = lies(x / 10, z / 10, y / 100) ? up(x / 10, z / 10, y / 100) : 0; any ||= d != 0; P.push([x, z, y + d * 100]); } return any ? P.slice(1).map((p, i) => [c, ...P[i], ...p]) : [q]; });
  const lift = (x, z, y) => y + up(x / 10, z / 10, y / 10) * 10, e = D.e?.map(([ax, az, ay, bx, bz, by]) => [ax, az, lift(ax, az, ay), bx, bz, lift(bx, bz, by)]); return { ...D, b, ...(D.rt && { rt }), ...(e && { e }) };
}

/* TOP: the ground above the tunnels, when it is not to be worked out from D.v */
export function buildTile(D, HM, hi = false, TOP = null) {
  const N = cellsOf(HM), SIZE = T / N;
  D.k = D.k.filter(q => !NODECK.some(([x, z, r]) => Math.hypot((q[2] + q[5]) / 20 + D.i * T - R - x, (q[3] + q[6]) / 20 + D.j * T - R - z) < r));
  const DB = D.b.filter(b => b.own || keep(b, D.i * T - R, D.j * T - R)), SURF = TOP || surfaceOf(D, HM), hAt = sampler(SURF), trenchAt = sampler(HM); let ymin = 1e9; for (let k = 0; k < HM.length; k++) if (HM[k] < ymin) ymin = HM[k];
  let cap = 4096, nv = 0, ni = 0, pos = new Float32Array(cap * 3), nor = new Int8Array(cap * 4), uv = new Float32Array(cap * 2), cl = new Uint8Array(cap * 4), idx = new Uint32Array(cap * 3), top = ymin + 4;
  const grow = () => { cap *= 2; const f = (T_, a, n) => { const b = new T_(cap * n); b.set(a); return b; }; pos = f(Float32Array, pos, 3); nor = f(Int8Array, nor, 4); uv = f(Float32Array, uv, 2); cl = f(Uint8Array, cl, 4); idx = f(Uint32Array, idx, 3); };
  const v = (x, y, z, nx, ny, nz, u, w, c, l) => { if (nv + 1 > cap) grow(); pos[nv * 3] = x; pos[nv * 3 + 1] = y; pos[nv * 3 + 2] = z; nor[nv * 4] = nx * 127; nor[nv * 4 + 1] = ny * 127; nor[nv * 4 + 2] = nz * 127; uv[nv * 2] = u; uv[nv * 2 + 1] = w; cl[nv * 4] = c[0]; cl[nv * 4 + 1] = c[1]; cl[nv * 4 + 2] = c[2]; cl[nv * 4 + 3] = l; if (y > top) top = y; return nv++; };
  const tri = (a, b, c) => { if (ni + 3 > cap * 3) grow(); idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; };
  const nrm = p => { const [a, b, d] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const L = Math.hypot(nx, ny, nz) || 1; return [nx / L, ny / L, nz / L]; };
  /* how a texture looks on a building: layer, colour it is multiplied by, average colour (none = that of the building) */
  const skinOf = (key, sd, wc, own) => { const t = textures.get(key), q = builtOf(key); if (t) return { l: OWN + t.slot, c: t.tint ? own || wc : WHITE, mean: t.tint ? null : hex(t.mean) }; if (!q) return null; const c = own && q.use != 'ground' ? own : q.use == 'wall' ? WALL[q.m][sd % WALL[q.m].length] : q.use == 'roof' ? ROOF[q.roof][sd % ROOF[q.roof].length] : hex(q.land != null ? LAND[q.land] : ROAD[q.road]); return { l: q.layer, c, mean: c, wall: q.use == 'wall' }; };
  // box rotated by (ux,uz); a: half length, b: half width; texture scale 1/26 matches the facade voxel size
  const box = (cx, cz, ux, uz, a, b, y0, y1, c, l = 5, c2 = c, l2 = l, bot = false, at = null) => {
    const P = (s, t, y) => [cx + ux * s - uz * t, y, cz + uz * s + ux * t], k = 1 / 26, H = (y1 - y0) * k, side = (p, q, n, L) => { const s = nv; v(...P(...q, y0), ...n, 0, 0, c, l); v(...P(...p, y0), ...n, L * k, 0, c, l); v(...P(...p, y1), ...n, L * k, H, c, l); v(...P(...q, y1), ...n, 0, H, c, l); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); };
    if (at) { /* the picture goes over the edge and down the sides */ const d = y1 - y0, fold = (p, q, n, e, f) => { const s = nv; for (const [r, y, k] of [[q, y0, 1], [p, y0, 1], [p, y1, 0], [q, y1, 0]]) v(...P(...r, y), ...n, ...at(r[0] + e * d * k, r[1] + f * d * k), c, l); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); }; fold([a, b], [-a, b], [-uz, 0, ux], 0, 1); fold([-a, -b], [a, -b], [uz, 0, -ux], 0, -1); fold([a, -b], [a, b], [ux, 0, uz], 1, 0); fold([-a, b], [-a, -b], [-ux, 0, -uz], -1, 0); }
    else { side([a, b], [-a, b], [-uz, 0, ux], 2 * a); side([-a, -b], [a, -b], [uz, 0, -ux], 2 * a); side([a, -b], [a, b], [ux, 0, uz], 2 * b); side([-a, b], [-a, -b], [-ux, 0, -uz], 2 * b); }
    let s = nv; for (const [e, f] of [[-a, b], [a, b], [a, -b], [-a, -b]]) v(...P(e, f, y1), 0, 1, 0, ...(at ? at(e, f) : [e * k, f * k]), c2, l2); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3);
    if (bot) { s = nv; for (const [e, f] of [[-a, -b], [a, -b], [a, b], [-a, b]]) v(...P(e, f, y0), 0, -1, 0, e * k, f * k, c, l); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); }
  };
  /* a: half width, y0/y1 relative to the ends */
  const beam = (ax, ay, az, bx, by, bz, a, y0, y1, c, l = 5, c2 = c, l2 = l, bot = false, uvw = 0) => {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-3, ux = dx / L, uz = dz / L, k = 1 / 26, H = (y1 - y0) * k, P = (e, t, y) => e ? [bx - uz * t, by + y, bz + ux * t] : [ax - uz * t, ay + y, az + ux * t];
    for (const t of [a, -a]) { const n = [-uz * Math.sign(t), 0, ux * Math.sign(t)], s = nv, [p, q] = t > 0 ? [0, 1] : [1, 0]; v(...P(p, t, y0), ...n, 0, 0, c, l); v(...P(q, t, y0), ...n, L * k, 0, c, l); v(...P(q, t, y1), ...n, L * k, H, c, l); v(...P(p, t, y1), ...n, 0, H, c, l); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); }
    let s = nv; const W = uvw || 2 * a * k, V0 = uvw ? L * 5 / 128 : L * k; for (const [e, t, g, h] of [[0, a, 0, 0], [1, a, 0, V0], [1, -a, W, V0], [0, -a, W, 0]]) v(...P(e, t, y1), 0, 1, 0, g, h, c2, l2); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3);
    if (bot) { s = nv; for (const [e, t] of [[0, -a], [1, -a], [1, a], [0, a]]) v(...P(e, t, y0), 0, -1, 0, 0, 0, c, l); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); }
  };
  const WHITE = [255, 255, 255], rng = new Int32Array(DB.length * 2); let bi = -1;
  const ox = D.i * T - R, oz = D.j * T - R, sol = [], BRICK = hex('#8d5a48'), UNIT = hex('#b4b2ac'), LEDGE = hex('#e9e0cf'), RAIL = [hex('#c98f52'), hex('#8fa7a0'), hex('#d3cbbb'), hex('#a9b7c4')], DARK = hex('#3c4046');
  for (const b of DB) {
    const [H, m0, sd, rt, rh, mn, rf, geo, bs] = b, of = b.own?.look.map(v => v * 10) || b[9], [fx, fz] = b.own?.from || [ox, oz], market = onMarketSquare(of, fx, fz) && (rf >> 2) > 2, key = bs[2] || (market ? null : materials[WALLS[m0]]), built = builtOf(key), ry = market && !built?.m, m = built?.m != null ? built.m : ry ? 0 : m0, gd = bs[0] / 10, gm = bs[1] / 10, rc = rf & 3, h = gd + H / 10, plint = !mn && gd - gm > .3, y0 = gd + (mn ? mn / 10 : plint ? 0 : -.4), faces = bs[3], wallOwn = bs[4] && hex(bs[4]), roofOwn = bs[5] && hex(bs[5]), base = wallOwn || (ry ? MARKET_COLORS[Math.abs(Math.round(of[0] * 3 + of[1] * 7)) % MARKET_COLORS.length] : WALL[m][sd % WALL[m].length]), skin = key && built?.m == null ? skinOf(key, sd, base, wallOwn) : null, wc = skin?.mean || base, floors = rf >> 2, lay = built?.m != null ? built.layer : LV(m, sd, floors), fh = (h - gd - mn / 10) / floors, uo = (sd % 8) / 8, rings = [], old = (m == 0 || m == 2) && floors >= 3; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; rng[++bi * 2] = ni;
    const par = !rt && m != 5 && !mn ? (old ? .5 : .8) : 0, ht = h + par;
    for (let k = 9; k < b.length; k++) {
      const r = b[k], n = r.length / 2, w = new Float32Array(n * 2); let u = uo, along = 0;
      for (let i = 0; i < n; i++) {
        const ax = r[i * 2] / 10, az = r[i * 2 + 1] / 10, q = (i + 1) % n, bx = r[q * 2] / 10, bz = r[q * 2 + 1] / 10, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L, win = L > 2.3 ? Math.max(1, Math.round(L / 3.25)) : 0, face = faces?.[faceOf(k - 9, i)], fs = face && skinOf(face.texture, sd, base, wallOwn), F = fs || skin, W = fs?.wall && plain(face) && win > 0, l = F ? F.l : win ? lay : 5, paint = F ? F.c : wc, start = fs ? 0 : u, u1 = u + (win ? win / 8 : L / 26);
        const at = F && mapper(fs ? face : { u: -along }, repeatOf(fs ? face.texture : key, win ? L / win : undefined, fh), L, h - gd), [A0, B0, C0, D0] = at ? [at(L, y0 - gd), at(0, y0 - gd), at(0, h - gd), at(L, h - gd)] : [[u1, 0], [u, 0], [u, floors / 8], [u1, floors / 8]]; along += L;
        w[i * 2] = ax + ox; w[i * 2 + 1] = az + oz; if (ax < x0) x0 = ax; if (ax > x1) x1 = ax; if (az < z0) z0 = az; if (az > z1) z1 = az;
        const a = v(bx, y0, bz, nx, 0, nz, ...A0, paint, l); v(ax, y0, az, nx, 0, nz, ...B0, paint, l); v(ax, h, az, nx, 0, nz, ...C0, paint, l); v(bx, h, bz, nx, 0, nz, ...D0, paint, l); tri(a, a + 1, a + 2); tri(a, a + 2, a + 3);
        if (plint) { const s = nv; v(bx, gm - .5, bz, nx, 0, nz, L / 26, 0, wc, 5); v(ax, gm - .5, az, nx, 0, nz, 0, 0, wc, 5); v(ax, gd, az, nx, 0, nz, 0, .1, wc, 5); v(bx, gd, bz, nx, 0, nz, L / 26, .1, wc, 5); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); }
        if (par && !hi) { // from afar the parapet is one sloping strip, bright from the street and from above
          const s = nv, e = nx * .6, f = nz * .6; v(bx, h - .1, bz, nx * .8, .6, nz * .8, 0, 0, wc, 5); v(ax, h - .1, az, nx * .8, .6, nz * .8, L / 26, 0, wc, 5); v(ax - e, ht, az - f, nx * .8, .6, nz * .8, L / 26, .03, wc, 5); v(bx - e, ht, bz - f, nx * .8, .6, nz * .8, 0, .03, wc, 5); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3);
        }
        if (hi) {
          const ux = dx / L, uz = dz / L, mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (par) box(mx - nx * .2, mz - nz * .2, ux, uz, L / 2, .2, h - .02, ht, wc, 5);
          if (old && win && !mn && (!F || W)) { box(mx + nx * .2, mz + nz * .2, ux, uz, L / 2 + .2, .25, h - .55, h - .05, LEDGE, 5, LEDGE, 5, true); box(mx + nx * .08, mz + nz * .08, ux, uz, L / 2, .1, gd + fh - .2, gd + fh + .12, LEDGE, 5, LEDGE, 5, true); }
          if (win && (!F || W) && !mn && k == 9 && (l == 1 || l == 10 || l == 11 || old && sd % 4 == 1)) for (let c = 0; c < win; c++) { // same columns as the balconies on the texture
            const g = (Math.round(start * 8) + c) % 8; if (old ? g % 4 != 2 || win < 4 : g % 4 != 2) continue; const t = (c + .5) / win * L, px = ax + ux * t, pz = az + uz * t, bw = L / win * .46, ra = RAIL[(sd + (g >> 2)) % 4];
            for (let f = 1; f < (old ? Math.min(floors, 4) : floors); f++) { const y = gd + f * fh; box(px + nx * .55, pz + nz * .55, ux, uz, bw, .55, y - .12, y + .08, UNIT, 5, UNIT, 5, true); box(px + nx * 1.05, pz + nz * 1.05, ux, uz, bw, .07, y + .08, y + 1, old ? DARK : ra, 5); }
          }
        }
        if (win) u = u1;
      }
      rings.push(w);
    }
    const rs = faces?.[ROOF_FACE] && skinOf(faces[ROOF_FACE].texture, sd, base, roofOwn), c = rs?.mean || roofOwn || ROOF[rc][sd % ROOF[rc].length], rl = rs ? rs.l : rt ? 7 : 6, rp = rs ? rs.c : c, frame = rs && roofFrame(b[9].map(v => v / 10), rt ? [geo[0] / 10, geo[1] / 10, geo[2] / 10, geo[3] / 10, geo[4] / 1000] : null), over = rs && mapper(faces[ROOF_FACE], repeatOf(faces[ROOF_FACE].texture), frame.L, frame.W); let y1 = h;
    if (!rt) { // the data comes already triangulated
      const s = nv; for (let k = 9; k < b.length; k++) for (let i = 0; i < b[k].length; i += 2) v(b[k][i] / 10, h, b[k][i + 1] / 10, 0, 1, 0, ...(rs ? over(...onRoof(frame, b[k][i] / 10, b[k][i + 1] / 10)) : [b[k][i] / 260, b[k][i + 1] / 260]), rp, rl);
      const spots = []; for (let i = 0; i < geo.length; i += 3) { const a = geo[i] + s, d = geo[i + 1] + s, e = geo[i + 2] + s, cr = (pos[d * 3 + 2] - pos[a * 3 + 2]) * (pos[e * 3] - pos[a * 3]) - (pos[d * 3] - pos[a * 3]) * (pos[e * 3 + 2] - pos[a * 3 + 2]); cr > 0 ? tri(a, d, e) : tri(a, e, d); if (hi && Math.abs(cr) > 50) spots.push([(pos[a * 3] + pos[d * 3] + pos[e * 3]) / 3, (pos[a * 3 + 2] + pos[d * 3 + 2] + pos[e * 3 + 2]) / 3, Math.abs(cr)]); }
      if (hi && m != 5 && !mn && spots.length) {
        spots.sort((a, d) => d[2] - a[2]); const r = b[9], dx = r[2] - r[0], dz = r[3] - r[1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        spots.slice(0, old ? 3 : 4).forEach(([x, z, A], i) => { const q = (sd * 7 + i * 13) % 10 / 10; if (old) { box(x, z, ux, uz, .75, .4, h, h + 1.7 + q, BRICK, 5, DARK); if (q > .4 && A > 90) box(x + ux * 2.2, z + uz * 2.2, ux, uz, .4, .4, h, h + 1.5, BRICK, 5, DARK); } else if (floors > 4 && i == 0) { box(x, z, ux, uz, 2.6, 1.8, h, h + 2.8, wc, 5, UNIT); box(x + ux * .8, z + uz * .8, ux, uz, .08, .08, h + 2.8, h + 6.5, DARK, 5); } else { box(x, z, ux, uz, 1.1 + q, .9, h, h + 1.2 + q * .7, UNIT, 5, DARK); if (A > 200) box(x + uz * 3.4, z - ux * 3.4, ux, uz, .8, .8, h, h + 1, UNIT, 5); } });
      } if (hi) y1 = ht;
    } else {
      const cx = geo[0] / 10, cz = geo[1] / 10, hx = geo[2] / 10, hz = geo[3] / 10, an = geo[4] / 1000, ca = Math.cos(an), sa = Math.sin(an), rH = rh / 10; y1 = h + rh / 25;
      if (hi) {
        const N = Math.max(2, Math.min(14, Math.round(rH / .5))), st = rH / N; for (let i = 0; i < N; i++) { const k = 1 - i / N, w = (hz + .35) * k + .12, l = rt == 2 ? Math.max(.2, hx + .35 - (hz + .35) * (1 - k) * .95) : hx + .25; box(cx, cz, ca, sa, l, w, h - .1 + i * st, h - .1 + (i + 1) * st, rp, rl, rp, rl, i == 0, rs && ((s, t) => over(s + hx, t + hz))); }
        const chim = old ? 3 : 1; for (let i = 0; i < chim; i++) { const q = (sd * 3 + i * 5) % 10 / 10, s = (i - (chim - 1) / 2) * hx * .62 + (q - .5) * 1.4, t = hz * (.12 + q * .3) * (i % 2 ? 1 : -1); box(cx + ca * s - sa * t, cz + sa * s + ca * t, ca, sa, old ? .7 : .4, .4, h + rH * .3, h + rH + .9, BRICK, 5, DARK); }
        if (rH > 2.4 && (old || sd % 3 == 0)) { const n = Math.floor(hx / 2.6); for (let i = 0; i < n; i++) for (const sg of [-1, 1]) { const s = (i - (n - 1) / 2) * 5.2, t = sg * hz * .62; if (Math.abs(s) < hx - 1.2) { const px = cx + ca * s - sa * t, pz = cz + sa * s + ca * t; box(px, pz, ca, sa, .75, hz * .22 + .3, h + rH * .16, h + rH * .16 + 1.5, wc, 5, c, 7); box(px - sa * sg * (hz * .22 + .31), pz + ca * sg * (hz * .22 + .31), ca, sa, .5, .05, h + rH * .16 + .35, h + rH * .16 + 1.25, DARK, 5); } } }
      } else {
        const P = (a, y, d) => [cx + a * ca - d * sa, y, cz + a * sa + d * ca], e = .35, g = h - .15, t = h + rH, rx = rt == 2 ? Math.max(0, hx - hz * .95) : hx + e, face = (p, col, l, sl) => { const q = nrm(p); let s = nv; if (rs && col == rp) sl = p.map(a => over(...onRoof(frame, a[0], a[2]))); const flip = col == rp ? q[1] < 0 : (q[0] * (p[0][0] - cx) + q[2] * (p[0][2] - cz)) < 0, k = flip ? -1 : 1; p.forEach((a, i) => v(a[0], a[1], a[2], q[0] * k, q[1] * k, q[2] * k, sl[i][0], sl[i][1], col, l)); for (let i = 1; i < p.length - 1; i++) flip ? tri(s, s + i + 1, s + i) : tri(s, s + i, s + i + 1); };
        const U = hx / 13, S = Math.hypot(hz, rH) / 26, X = hx + e, Zz = hz + e; for (const s of [-1, 1]) face([P(-X, g, s * Zz), P(X, g, s * Zz), P(rx, t, 0), P(-rx, t, 0)], rp, rl, [[-U, 0], [U, 0], [rx / 13, S], [-rx / 13, S]]);
        for (const s of [-1, 1]) if (rt == 2) face([P(s * X, g, -Zz), P(s * X, g, Zz), P(s * rx, t, 0)], rp, rl, [[0, 0], [hz / 13, 0], [hz / 26, S]]); else face([P(s * hx, h - .05, -hz), P(s * hx, h - .05, hz), P(s * hx, t - .1, 0)], wc, 5, [[0, 0], [hz / 13, 0], [hz / 26, S]]);
      }
    }
    rng[bi * 2 + 1] = ni - rng[bi * 2]; if (!hi) sol.push({ x0: x0 + ox, z0: z0 + oz, x1: x1 + ox, z1: z1 + oz, y0: mn ? y0 : gm - (overGarage((x0 + x1) / 2 + ox, (z0 + z1) / 2 + oz, 20) ? .5 : 2), y1, rings, bi, col: wc, rc: c, gd, fh, mat: m });
  }
  const ASPHALT = hex(ROAD[0]), SERVICE = hex(ROAD[4]), TRACKS = hex('#625f65'), BED = hex('#80756a'), side = hex('#a9a297'), PAVE = hex('#b3aca0'), KERB = hex('#d9d3c6'), STEEL = hex('#8b8f94'), BALL = hex('#ffffff'), LINE = hex('#e8e2d4'), GREEN = hex('#5d7f3a'), POST = hex('#6b6f73'), TOPS = { green: hex(LAND[0]), grass_track: hex(LAND[0]), gravel_track: BED, cycle: hex('#9c4f43'), parking: SERVICE };
  const segs = [], beds = (D.st || []).filter(l => ['parking', 'lane'].includes(stripName(l[0]))).map(l => [3, l[1], -1, 0, ...l.slice(2)]); for (const r of D.r) if (!(r[3] & 2)) for (let i = 6; i < r.length; i += 2) segs.push([r[i - 2] / 10, r[i - 1] / 10, r[i] / 10, r[i + 1] / 10, r[1] / 20, r[0]]);
  const sd2 = (q, x, z) => { const dx = q[2] - q[0], dz = q[3] - q[1], t = Math.min(1, Math.max(0, ((x - q[0]) * dx + (z - q[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t); };
  const rails = (ax, ay, az, bx, by, bz, y, tr) => { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L; for (const g of [-.75, .75]) beam(ax + nx * g, ay, az + nz * g, bx + nx * g, by, bz + nz * g, tr ? .06 : .05, y, y + (tr ? .05 : .15), STEEL, 5); };
  /* one slab per bridge outline; roads, tracks and pavements lie on it as thin strips */
  const quad = (a, b, c, d, n, col, l = 5) => { const s = nv, k = 1 / 26, W = Math.hypot(b[0] - a[0], b[2] - a[2]) * k, H = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) * k; v(...a, ...n, 0, 0, col, l); v(...b, ...n, W, 0, col, l); v(...c, ...n, W, H, col, l); v(...d, ...n, 0, H, col, l); tri(s, s + 1, s + 2); tri(s, s + 2, s + 3); };
  const TRUSS = hex('#6d7c78'), GIRD = hex('#8d877c'), CAB = hex('#d9dcd8');
  const drawing = { quad, beam, box, sol, hi, ox, oz, paint: key => { if (key[0] == '#') return [hex(key), 5]; const s = skinOf(key, 0, side); return s ? [s.c, s.l] : [side, 5]; } };
  for (const [mi, q] of (D.m || []).entries()) {
    const S = q.look && spanStyle(q.look), [body, bodyLayer] = S ? drawing.paint(S.main) : [side, 5];
    const st = q[0] & 7, own = q[0] > 7, fl = q[1], rail = fl & 4, foot = fl & 8, ax = q[2] / 10, az = q[3] / 10, ay = q[4] / 100 - .05, bx = q[5] / 10, bz = q[6] / 10, by = q[7] / 100 - .05, na = [q[12] / 1000, q[13] / 1000], nb = [q[14] / 1000, q[15] / 1000], s0 = q[16] / 10, LL = q[17] / 10, th = S ? S.deep : own ? .5 : foot ? .5 : rail ? 1.3 : 1.1;
    const A = o => [ax + na[0] * o, ay, az + na[1] * o], B = o => [bx + nb[0] * o, by, bz + nb[1] * o], up = ([x, y, z], h) => [x, y + h, z], [la, ra, lb, rb] = [q[8], q[9], q[10], q[11]].map(o => o / 10), L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, al = A(la), ar = A(ra), bl = B(lb), br = B(rb), wide = (ra - la + rb - lb) / 2;
    quad(ar, br, bl, al, [0, 1, 0], PAVE, 6); quad(up(al, -th), up(bl, -th), up(br, -th), up(ar, -th), [0, -1, 0], body, bodyLayer); quad(up(br, -th), up(ar, -th), ar, br, [-uz, 0, ux], body, bodyLayer); quad(up(al, -th), up(bl, -th), bl, al, [uz, 0, -ux], body, bodyLayer); if (fl & 1) quad(up(ar, -th), up(al, -th), al, ar, [-ux, 0, -uz], body, bodyLayer); if (fl & 2) quad(up(bl, -th), up(br, -th), br, bl, [ux, 0, uz], body, bodyLayer);
    sol.push({ x: (al[0] + ar[0] + bl[0] + br[0]) / 4 + ox, z: (al[2] + ar[2] + bl[2] + br[2]) / 4 + oz, y0: Math.min(ay, by) - th, y1: Math.max(ay, by), ya: ay, yb: by, hx: wide / 2, hz: L / 2 + .2, s: ux, c: uz }); if (hi) sol.pop();
    if (foot) for (const e of [1, 2]) if (fl & e) {
      const [px, pz, py, n, l0, r0, d] = e == 1 ? [ax, az, ay, na, la, ra, -1] : [bx, bz, by, nb, lb, rb, 1], g0 = hAt(px + ux * d * 3, pz + uz * d * 3), gap = py - g0; if (gap < .08 || gap > 3) continue; let W = Math.max(3, gap * 7); const qx = px + ux * d * W, qz = pz + uz * d * W, qy = Math.min(py, hAt(qx, qz) + .02), P = (o, f) => f ? [qx + n[0] * o, qy, qz + n[1] * o] : [px + n[0] * o, py, pz + n[1] * o], [a, b, c, f] = d > 0 ? [P(l0, 0), P(r0, 0), P(r0, 1), P(l0, 1)] : [P(l0, 1), P(r0, 1), P(r0, 0), P(l0, 0)];
      quad(b, c, f, a, [0, 1, 0], PAVE, 6); quad(up(c, -2), up(b, -2), b, c, [-uz, 0, ux], side); quad(up(a, -2), up(f, -2), f, a, [uz, 0, -ux], side); if (!hi) { const m = (l0 + r0) / 2, y0_ = d > 0 ? py : qy, y1_ = d > 0 ? qy : py; sol.push({ x: (px + qx) / 2 + n[0] * m + ox, z: (pz + qz) / 2 + n[1] * m + oz, y0: Math.min(y0_, y1_) - 1, y1: Math.max(y0_, y1_), ya: y0_, yb: y1_, hx: (r0 - l0) / 2, hz: W / 2 + .1, s: ux, c: uz }); } }
    if (S) { drawSpan(drawing, S, { at: (t, o) => { const p = A(o), r = B(o); return [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t]; }, left: t => la + (lb - la) * t, right: t => ra + (rb - ra) * t, L, ux, uz, s0, whole: LL, edges: D.me?.[mi] || [0, 0, 1000, 1, 0, 1000], pylon: q.length > 18 ? [q[18] / 10, q[19] / 10, q[20] / 100] : null, n: na }); continue; }
    const line = (f, oa, ob, a, y0, y1, c) => { const p = A(oa), r = B(ob); beam(p[0], p[1], p[2], r[0], r[1], r[2], a, y0, y1, c, 5, c, 5, f); };
    if (!own) for (const k of [0, 1]) {
      const oa = k ? ra - .2 : la + .2, ob = k ? rb - .2 : lb + .2; const at = t => { const p = A(oa), r = B(ob); return [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t]; }, e = D.me?.[mi] || [k, 0, 1000];
      line(true, oa, ob, .24, -th * .55, 0, foot ? PAVE : side); if (st != 2) { for (let j = 0; j < e.length; j += 3) if (e[j] == k) { const p = at(e[j + 1] / 1000), r = at(e[j + 2] / 1000), l = Math.hypot(r[0] - p[0], r[2] - p[2]); beam(...p, ...r, .24, -.02, foot ? .16 : .3, foot ? PAVE : side, 5); beam(...p, ...r, .05, .98, 1.1, POST, 5); if (hi) { beam(...p, ...r, .03, .6, .66, POST, 5); const n = Math.max(1, Math.round(l / 2)); for (let i = 0; i < n; i++) { const t = (i + .5) / n, y = p[1] + (r[1] - p[1]) * t; box(p[0] + (r[0] - p[0]) * t, p[2] + (r[2] - p[2]) * t, ux, uz, .06, .06, y + .1, y + 1, POST, 5); } } } }
      else {
        const H = foot ? 2.6 : 6.2, n = Math.max(1, Math.round(L / (foot ? 3 : 6))), w = foot ? .1 : .24, P = (t, h) => { const p = A(oa), r = B(ob); return [p[0] + (r[0] - p[0]) * t, ay + (by - ay) * t + h, p[2] + (r[2] - p[2]) * t]; }, first = fl & 1, last = fl & 2, bar = (p, r, a = w) => beam(...p, ...r, a, -a, a, TRUSS, 5, TRUSS, 5, true); bar(P(0, .5), P(1, .5)); bar(P(first ? 1 / n : 0, H), P(last ? 1 - 1 / n : 1, H)); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; if (i || !first) { const p = P(a, 0); box(p[0], p[2], ux, uz, w * .8, w * .8, p[1] + .4, p[1] + H, TRUSS, 5); } if (first && !i) bar(P(a, .5), P(b, H)); else if (last && i == n - 1) bar(P(a, H), P(b, .5)); else i % 2 ? bar(P(a, H), P(b, .5), w * .8) : bar(P(a, .5), P(b, H), w * .8); if (k && !foot && (i || !first)) { const p = A(la + .2), r = P(a, 0), f = B(lb + .2); beam(p[0] + (f[0] - p[0]) * a, r[1] + H, p[2] + (f[2] - p[2]) * a, r[0], r[1] + H, r[2], w * .7, -w, w * .4, TRUSS, 5, TRUSS, 5, true); } }
      }
    }
    if (hi && !own && !foot && st != 2) { const n = Math.max(2, Math.round(wide / 3.4)); for (let i = 0; i < n; i++) { const t = (i + .5) / n; line(true, la + (ra - la) * t, lb + (rb - lb) * t, .34, -th - .85, -th + .05, GIRD); } }
    if (st == 4 && q.length > 18) {
      const px = q[18] / 10, pz = q[19] / 10, py = q[20] / 100, H = foot ? Math.min(20, LL * .22 + 5) : Math.min(44, LL * .2 + 9), n = Math.max(1, Math.round(L / (foot ? 5 : 8))); for (const k of [0, 1]) { const oa = k ? ra - .2 : la + .2, ob = k ? rb - .2 : lb + .2, w = foot ? .05 : .1; for (let i = 0; i < n; i++) { const t = (i + .5) / n, p = A(oa), r = B(ob), d = Math.abs(s0 + L * t - LL / 2) / (LL / 2); if (d < .12) continue; const x = p[0] + (r[0] - p[0]) * t, z = p[2] + (r[2] - p[2]) * t; beam(x, ay + (by - ay) * t + .3, z, px + na[0] * oa * .5, py + H * (.62 + .34 * d), pz + na[1] * oa * .5, w, -w, w, CAB, 5, CAB, 5, true); } }
      if (s0 <= LL / 2 && s0 + L > LL / 2) { const w = foot ? .4 : 1.1; for (const o of [la, ra]) for (let i = 0; i < 4; i++) { const f = 1 - i * .125, g = 1 - (i + 1) * .125; beam(px + na[0] * o * f * 1.04, py + H * i / 4 - (i ? 0 : 4), pz + na[1] * o * f * 1.04, px + na[0] * o * g * 1.04, py + H * (i + 1) / 4, pz + na[1] * o * g * 1.04, w, -w, w, CAB, 5, CAB, 5, true); box(px + na[0] * o * (f + g) * .52, pz + na[1] * o * (f + g) * .52, ux, uz, w, w, py + H * i / 4 - (i ? .2 : 6), py + H * (i + 1) / 4, CAB, 5); } box(px, pz, na[0], na[1], (ra - la) * .28, w * .8, py + H * .9, py + H, CAB, 5, CAB, 5, true); }
    }
  }
  /* a raised surface that slopes is drawn and driven on in squares, whose corners take their heights from `level` */
  const levelled = j => { if (!j.level) return null; const [x0, z0, n, ...y] = j.level, s = LEVEL * 10, m = y.length / n; return (x, z) => { const u = Math.min(n - 1.001, Math.max(0, (x - x0) / s)), w = Math.min(m - 1.001, Math.max(0, (z - z0) / s)), i = Math.floor(u), k = Math.floor(w), a = u - i, b = w - k, at = (p, q) => y[q * n + p]; return (at(i, k) * (1 - a) + at(i + 1, k) * a) * (1 - b) + (at(i, k + 1) * (1 - a) + at(i + 1, k + 1) * a) * b; }; };
  const halve = (l, n, v, side) => { const out = []; l.forEach((a, i) => { const b = l[(i + 1) % l.length], p = (a[n] - v) * side, q = (b[n] - v) * side; if (p >= 0) out.push(a); if (p * q < 0) { const t = p / (p - q); out.push(a.map((w, k) => w + (b[k] - w) * t)); } }); return out; };
  const squares = (l, j) => { const h = levelled(j); if (!h) return [l]; const s = LEVEL * 10, part = (l, n, o) => { const a = Math.floor((Math.min(...l.map(p => p[n])) - o) / s), b = Math.ceil((Math.max(...l.map(p => p[n])) - o) / s), out = []; for (let i = a; i < b; i++) { const q = halve(halve(l, n, o + i * s, 1), n, o + (i + 1) * s, -1); if (q.length > 2) out.push(q); } return out; }, edge = new Set(l.map(p => p[0] + ',' + p[1])); return part(l, 0, j.level[0]).flatMap(q => part(q, 1, j.level[1])).map(q => q.map(p => edge.has(p[0] + ',' + p[1]) ? p : [p[0], p[1], h(p[0], p[1])])); };
  for (const j of D.jn || []) if (j.raised && !hi) for (let z = Math.floor(j.box[1] / 10); z < j.box[3] / 10; z++) { // what carries a junction above the ground, in rows of a metre
    const Z = z * 10 + 5, l = []; for (let i = 0, k = j.fill.length - 1; i < j.fill.length; k = i++) { const a = j.fill[i], b = j.fill[k]; if (a[1] > Z != b[1] > Z) { const t = (Z - a[1]) / (b[1] - a[1]); l.push([(a[0] + (b[0] - a[0]) * t) / 10, a[2] + (b[2] - a[2]) * t]); } } l.sort((a, b) => a[0] - b[0]); const h = levelled(j); for (let i = 0; i + 1 < l.length; i += 2) { const from = l[i], to = l[i + 1], n = h ? Math.ceil((to[0] - from[0]) / LEVEL) || 1 : 1, P = Array.from({ length: n + 1 }, (_, k) => { const x = from[0] + (to[0] - from[0]) * k / n; return k ? k < n ? [x, h(x * 10, Z)] : to : from; }); for (let k = 0; k < n; k++) { const [a, b] = [P[k], P[k + 1]]; if (b[0] - a[0] > .2) sol.push({ x: (a[0] + b[0]) / 2 + ox, z: z + .5 + oz, y0: Math.min(a[1], b[1]) - .5, y1: Math.max(a[1], b[1]) + .03, ya: a[1] + .03, yb: b[1] + .03, hx: .5, hz: (b[0] - a[0]) / 2, s: 1, c: 0 }); } } }
  for (const j of D.jn || []) if (j.raised) {
    const flat = (l, h, col, layer = 5) => { const s = nv; for (const [x, z, y] of l) v(x / 10, y + h, z / 10, 0, 1, 0, x / 260, z / 260, col, layer); const t = earcut(l.flatMap(p => [p[0], p[1]])); for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], up = (l[b][0] - l[a][0]) * (l[c][1] - l[a][1]) - (l[b][1] - l[a][1]) * (l[c][0] - l[a][0]) < 0; up ? tri(s + a, s + b, s + c) : tri(s + a, s + c, s + b); } }, wall = (l, h, d) => l.forEach((p, i) => { const q = l[(i + 1) % l.length], a = [p[0] / 10, p[2] + h, p[1] / 10], b = [q[0] / 10, q[2] + h, q[1] / 10], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L > .02) quad([a[0], a[1] - d, a[2]], [b[0], b[1] - d, b[2]], b, a, [(b[2] - a[2]) / L, 0, (a[0] - b[0]) / L], side); });
    const wide = (l, ...more) => { for (const q of squares(l, j)) flat(q, ...more); }; wide(j.fill, .05, j.c == 4 ? SERVICE : ASPHALT, DECK_LAYER); wall(j.fill, .05, .8); for (const [k, ...l] of j.patches) { /* arrows lie on the street itself, and those without a height are painted on the ground */ if (PATCH[k] == 'stripe') { const on = arrowOn(D, j, l); if (on) flat(on, .075, LINE); continue; } const h = ['island', 'lawn', 'walk', 'cycle'].includes(PATCH[k]) ? .08 : .065; wide(l, h, { walk: PAVE, cycle: TOPS.cycle, green: TOPS.green, parking: SERVICE, island: PAVE, lawn: TOPS.green, stripe: LINE }[PATCH[k]], PATCH[k] == 'walk' ? 6 : 5); wall(l, h, .8); }
    /* tracks, and roads for buses along them, go through the middle of a roundabout */
    const lawns = j.patches.filter(p => PATCH[p[0]] == 'lawn').map(p => p.slice(1)), top = lawns.length && (levelled(j) || ((x, z) => { let y = 0, w = 0; for (const p of j.fill) { const k = 1 / ((p[0] - x) ** 2 + (p[1] - z) ** 2 + 1); y += p[2] * k; w += k; } return y / w; })), bed = (c, w, x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 8)), nx = -(z1 - z0) / (L || 1) * w / 2, nz = (x1 - x0) / (L || 1) * w / 2; for (let i = 0; i < n; i++) { const [a, b] = [i / n, (i + 1) / n].map(t => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]); if (lawns.some(l => inside(l, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2))) flat([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]].map(([x, z]) => [x, z, top(x, z)]), c == 9 ? .12 : .11, c == 9 ? TRACKS : SERVICE), c == 9 && hi && rails.push([a, b]); } }, rails = [];
    if (lawns.length) for (const c of [4, 9]) { for (const r of D.r) if (r[0] == c) for (let i = 6; i < r.length; i += 2) bed(c, c == 9 ? 24 : r[1], r[i - 2], r[i - 1], r[i], r[i + 1]); for (const q of D.k || []) if (q[0] == c) bed(c, c == 9 ? 24 : q[1], q[2], q[3], q[5], q[6]); }
    for (const [a, b] of rails) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const o of [-7.2, 7.2]) flat([o - .5, o + .5].flatMap((v, i) => (i ? [b, a] : [a, b]).map(p => [p[0] - (b[1] - a[1]) / L * v, p[1] + (b[0] - a[0]) / L * v, top(...p)])), .15, STEEL); }
    const line = (x0, z0, y0, x1, z1, y1, w, h) => { const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L * w, nz = (x1 - x0) / L * w; flat([[x0 + nx, z0 + nz, y0], [x1 + nx, z1 + nz, y1], [x1 - nx, z1 - nz, y1], [x0 - nx, z0 - nz, y0]].map(([x, z, y]) => [x * 10, z * 10, y]), h, LINE); };
    if (hi) for (const [k, ...l] of j.lines || []) { const [dash, gap] = DASH[k] || [1e4, 0]; let s = 0; for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) / 10 || .01, at = t => [0, 1, 2].map(n => (a[n] + (b[n] - a[n]) * t / L) / (n < 2 ? 10 : 1)); for (let t = -(s % (dash + gap)); t < L; t += dash + gap) { const p = Math.max(0, t), q = Math.min(L, t + dash); if (q - p > .05) line(...at(p), ...at(q), .07, .09); } s += L; } }
    if (hi) { for (const [a, b] of j.stops) line(a[0] / 10, a[1] / 10, a[2], b[0] / 10, b[1] / 10, b[2], .25, .09); for (const [X, Z, a, w, y] of j.zebras) { const dx = Math.sin(a), dz = Math.cos(a), x = X - ox, z = Z - oz; for (let t = -w / 2 + .6; t < w / 2 - .3; t += 1.05) line(x + dz * t - dx * 1.9, z - dx * t - dz * 1.9, y, x + dz * t + dx * 1.9, z - dx * t + dz * 1.9, y, .26, .1); } }
  }
  for (const row of D.q || []) { const [k, X, Z, Y, nx_, nz_, hw, ...cs] = row; if (row.look) { drawPier(drawing, spanStyle(row.look), { x: X / 10, z: Z / 10, y: Y / 100, nx: nx_ / 1000, nz: nz_ / 1000, w: hw / 10, feet: cs.map((v, i) => v / (i % 3 < 2 ? 10 : 100)) }); continue; } const x = X / 10, z = Z / 10, y = Y / 100, nx = nx_ / 1000, nz = nz_ / 1000, w = hw / 10, f = k == 1, cap = f ? .35 : .9, r = f ? .24 : k == 2 ? .7 : .52; if (cs.length > 3 || f) box(x, z, nx, nz, w * (f ? .8 : .9), f ? .3 : .6, y - cap, y + .06, side, 5, side, 5, true); for (let i = 0; i < cs.length; i += 3) { const a = cs[i] / 10, b = cs[i + 1] / 10, g = cs[i + 2] / 100; box(a, b, nx, nz, cs.length > 3 || f ? r : Math.min(2.6, w * .7), r, g - 1, y - (cs.length > 3 || f ? cap : 0) + .06, side, 5); if (hi && cs.length > 3) box(a, b, (nx - nz) * .7071, (nz + nx) * .7071, r, r, g - 1, y - cap, side, 5); if (!hi) sol.push({ x: a + ox, z: b + oz, y0: g - 1, y1: y, hx: r, hz: r, s: 0, c: 1 }); } }
  D.k.forEach(([c, hw, ax, az, ay, bx, bz, by, hm, inn, edges, marks, deep], n_, all) => {
    const n = all[n_].n ?? n_; edges ||= [];
    ax /= 10; az /= 10; bx /= 10; bz /= 10; ay /= 100; by /= 100; const w = hw / 10, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, e = .25 + w * .06, foot = c > 4 && c < 8, th = deep ? deep / 10 : foot ? .5 : c == 8 ? 1.3 : 1, sl = (by - ay) / L; const A = [ax - ux * e, ay - sl * e, az - uz * e], B = [bx + ux * e, by + sl * e, bz + uz * e];
    beam(...A, ...B, w, inn ? -.05 : -th, foot ? .06 : c == 4 ? .01 : c == 9 ? .02 : .03, side, 5, TOPS[all[n_].kind] || (c == 8 ? BED : foot ? PAVE : c == 4 ? SERVICE : ASPHALT), c == 8 || foot ? 6 : c < 4 ? DECK_LAYER : 5, !inn);
    const on = (t, o, h = 0) => [ax + ux * t - uz * o, ay + sl * t + h, az + uz * t + ux * o];
    for (let i = 0; i < edges.length; i += 4) { // side, 1 = kerb, 2 = parapet with a railing, from, to; runs that reach the end of a span overlap the next one
      const o = edges[i], rail = edges[i + 1] > 1, t0 = edges[i + 2] < 2 ? -e : edges[i + 2] / 10, t1 = edges[i + 3] > L * 10 - 2 ? L + e : edges[i + 3] / 10;
      if (!rail) { if (c < 4 && deep) { /* as along the street on the ground: the span is wider than its road */ const out = o * (w - spanGap(c)); beam(...on(t0, out), ...on(t1, out), .12, 0, .13, KERB, 5); beam(...on(t0, o * (w - .22)), ...on(t1, o * (w - .22)), .26, 0, .06, KERB, 5); } else if (c < 4) beam(...on(t0, o * (w - .3)), ...on(t1, o * (w - .3)), .3, 0, .17, KERB, 5); continue; }
      const p = on(t0, o * (w - .14)), q = on(t1, o * (w - .14)); beam(...p, ...q, .14, 0, foot || c > 7 ? .35 : .55, side, 5); if (hi || t1 - t0 > 6) beam(...p, ...q, .05, .95, 1.07, POST, 5); if (hi) for (let t = Math.max(t0, 0) + 1; t < Math.min(t1, L); t += 2.2) { const [x, y, z] = on(t, o * (w - .14)); box(x, z, ux, uz, .06, .06, y + .3, y + 1, POST, 5); }
    }
    if (c == 8) { beam(...A, ...B, 1.5, .02, .1, BALL, 6, BALL, 14, false, .125); rails(...A, ...B, .1, false); } else if (c == 9) rails(...A, ...B, .03, true);
    if (hi && marks) for (let i = 1; i < marks.length; i += 4) { const [style, off, m0, m1] = marks.slice(i, i + 4), [dash, gap] = DASH[style], P = dash + gap, a = style == 2 ? .08 : style == 4 ? .18 : .13, f = marks[0] / 10; for (const o of style == 2 ? [-.17, .17] : [0]) for (let t = whole(style) ? m0 / 10 : Math.floor((m0 / 10 + f) / P) * P - f; t < m1 / 10; t += P) { const t0 = Math.max(t, m0 / 10), t1 = Math.min(t + dash, m1 / 10, L), q = off / 10 + o; if (t1 - t0 > 1.5) quad(on(t0, q + a, .045), on(t1, q + a, .045), on(t1, q - a, .045), on(t0, q - a, .045), [0, 1, 0], LINE); } }
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, my = (ay + by) / 2, g0 = hAt(mx, mz); if (!inn && !deep && my - g0 > 3 && (n % 3 == 1 || foot && n % 2)) {
      let ok = true; for (const q of segs) if ((q[5] < 7 || q[5] > 7) && sd2(q, mx, mz) < q[4] + 1.1) { ok = false; break; } if (ok) { const pw = foot ? .3 : Math.min(w * .62, 3.2); box(mx, mz, -uz, ux, pw, foot ? .3 : .55, g0 - 1, my - th + .05, side, 5); if (!foot) box(mx, mz, -uz, ux, Math.min(w * .92, 5.5), .7, my - th - .8, my - th + .02, side, 5, side, 5, true); } }
    if (!hi) sol.push({ x: mx + ox, z: mz + oz, y0: Math.min(ay, by) - th, y1: Math.max(ay, by) + .03, ya: A[1] + .03, yb: B[1] + .03, hx: w, hz: L / 2 + e, s: ux, c: uz });
  });
  for (const [k, h, ...p] of D.eg || []) for (let i = 3; i < p.length; i += 3) {
    const a = [p[i - 3] / 10, p[i - 1] / 100, p[i - 2] / 10], b = [p[i] / 10, p[i + 2] / 100, p[i + 1] / 10], H = h / 100, L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < .05) continue; const ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L, wide = [.12, .16, .06][k];
    if (k < 2) beam(...a, ...b, wide, -.3, H, k ? side : KERB, 5); else { beam(...a, ...b, .04, H - .32, H, STEEL, 5); if (hi) for (let t = .6; t < L; t += 2) box(a[0] + ux * t, a[2] + uz * t, ux, uz, .05, .05, a[1] + (b[1] - a[1]) * t / L - .3, a[1] + (b[1] - a[1]) * t / L + H - .1, POST, 5); }
    if (k && !hi) sol.push({ x: (a[0] + b[0]) / 2 + ox, z: (a[2] + b[2]) / 2 + oz, y0: Math.min(a[1], b[1]) - .3, y1: Math.max(a[1], b[1]) + H, hx: wide, hz: L / 2, s: ux, c: uz });
  }
  const roof = { pos: [], uv: [], idx: [] }, LIT = hex('#fff1d6'), TILE = hex('#b9b6aa'), CONC = hex('#7f7b74');
  for (const [c, fl, s0, hw, X0, Z0, Y0, X1, Z1, Y1, nax, naz, nbx, nbz, ...rest] of D.g || []) {
    const w = hw / 10, n = rest.length / 3, off = rest.slice(0, n).map(v => v / 10), ta = rest.slice(n, 2 * n).map(v => v / 100), tb = rest.slice(2 * n).map(v => v / 100), ay = Y0 / 100, by = Y1 / 100;
    const A = (o, h) => [X0 / 10 + nax / 1000 * o, ay + h, Z0 / 10 + naz / 1000 * o], B = (o, h) => [X1 / 10 + nbx / 1000 * o, by + h, Z1 / 10 + nbz / 1000 * o], dx = (X1 - X0) / 10, dz = (Z1 - Z0) / 10, L = Math.hypot(dx, dz) || 1e-3, ux = dx / L, uz = dz / L, mx = (X0 + X1) / 20, mz = (Z0 + Z1) / 20, my = (ay + by) / 2, rail = c > 7;
    quad(A(w, .04), B(w, .04), B(-w, .04), A(-w, .04), [0, 1, 0], rail ? BED : ASPHALT); quad(A(-w, TUBE), B(-w, TUBE), B(w, TUBE), A(w, TUBE), [0, -1, 0], CONC);
    for (const [bit, o] of [[1, -w], [2, w]]) {
      if (!rail) beam(...A(o - Math.sign(o) * .5, 0), ...B(o - Math.sign(o) * .5, 0), .5, -.1, .18, PAVE, 5); if (!(fl & bit)) continue;
      for (const [y0, y1, col] of [[-.6, 3, TILE], [3, TUBE, CONC]]) o > 0 ? quad(B(o, y0), A(o, y0), A(o, y1), B(o, y1), [uz, 0, -ux], col) : quad(A(o, y0), B(o, y0), B(o, y1), A(o, y1), [-uz, 0, ux], col);
      if (!hi) sol.push({ x: mx - uz * (o + Math.sign(o) * .3) + ox, z: mz + ux * (o + Math.sign(o) * .3) + oz, y0: Math.min(ay, by) - 1, y1: Math.max(ay, by) + TUBE + .1, hx: .3, hz: L / 2 + .05, s: ux, c: uz });
    }
    if (Math.floor(s0 / 55) % 2 == 0) for (const o of w > 5 ? [-w * .45, w * .45] : [0]) box(mx - uz * o, mz + ux * o, ux, uz, 1.1, .16, my + TUBE - .14, my + TUBE - .02, LIT, 15, LIT, 15, true);
    if (rail) rails(...A(0, .04), ...B(0, .04), .04, c == 9);
    else if (hi && fl & 256) { const f = fl >> 2 & 7, b = fl >> 5 & 7, W = w - 1, s = s0 / 10; for (let i = 1; i < f + b; i++) { const o = -W + 2 * W * i / (f + b), style = i != b ? 1 : f + b > 3 ? 2 : 0, [dash, gap] = DASH[style], P = dash + gap; for (const q of style == 2 ? [-.17, .17] : [0]) for (let t = Math.floor(s / P) * P; t < s + L; t += P) { const t0 = Math.max(t, s) - s, t1 = Math.min(t + dash, s + L) - s, a = style == 2 ? .08 : .13; if (t1 - t0 < .05) continue; const at = (t, o) => { const p = A(o, .06), r = B(o, .06); return p.map((v, k) => v + (r[k] - v) * t / L); }; quad(at(t0, o + q + a), at(t1, o + q + a), at(t1, o + q - a), at(t0, o + q - a), [0, 1, 0], LINE); } } }
    if (hi) continue;
    const s = roof.pos.length / 3; for (let i = 0; i < n; i++) for (const [p, y] of [[A(off[i], 0), ta[i]], [B(off[i], 0), tb[i]]]) { roof.pos.push(p[0], y, p[2]); roof.uv.push(p[0] / T, p[2] / T); }
    for (let i = 0; i + 1 < n; i++) {
      const k = s + i * 2; roof.idx.push(k + 2, k + 3, k + 1, k + 2, k + 1, k); const over = off[i + 1] > -w && off[i] < w, m = Math.max(1, Math.ceil(Math.max(Math.abs(ta[i + 1] - ta[i]), Math.abs(tb[i + 1] - tb[i])) / .3));
      for (let j = 0; j < m; j++) { const f = (j + .5) / m, a = ta[i] + (ta[i + 1] - ta[i]) * f, b = tb[i] + (tb[i + 1] - tb[i]) * f, o = off[i] + (off[i + 1] - off[i]) * f, th = over ? Math.max(.2, Math.min(a - ay, b - by) - TUBE) : 1.5; sol.push({ x: mx - uz * o + ox, z: mz + ux * o + oz, y0: Math.min(a, b) - th, y1: Math.max(a, b), ya: a, yb: b, hx: (off[i + 1] - off[i]) / m / 2 + .02, hz: L / 2 + .1, s: ux, c: uz }); }
    }
  }
  for (const [X, Z, ux, uz, half, y0, y1] of D.gw || []) { box(X / 10, Z / 10, ux / 1000, uz / 1000, half / 10, .3, y0 / 100, y1 / 100, side, 5, side, 5, true); if (!hi) sol.push({ x: X / 10 + ox, z: Z / 10 + oz, y0: y0 / 100, y1: y1 / 100, hx: .3, hz: half / 10, s: ux / 1000, c: uz / 1000 }); }
  for (const [ax, az, ay, bx, bz, by] of D.e || []) {
    const x0 = ax / 10, z0 = az / 10, x1 = bx / 10, z1 = bz / 10, dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, y = t => ay / 10 + 25 + (by - ay) / 10 * t - 4 * t * (1 - t) * Math.min(9, L * .03);
    for (const [o, u] of [[-5.5, 0], [5.5, 0], [0, 6]]) for (let i = 0; i < 5; i++) { const t = i / 5, q = t + .2, a = -dz / L * o, b = dx / L * o; beam(x0 + dx * t + a, y(t) + u, z0 + dz * t + b, x0 + dx * q + a, y(q) + u, z0 + dz * q + b, .06, -.06, .06, DARK, 5); }
  }
  for (const row of D.p || []) if (row[0] > 3 && row[0] < 7) {
    const [k, X, Z, ya, hg] = row, x = X / 10, z = Z / 10, y = row.own?.y ?? hAt(x, z), u = Math.sin(ya / 100), w = Math.cos(ya / 100), H = hg > 20 ? hg / 10 : k == 4 ? 32 : k == 5 ? 45 : 28;
    if (k == 4) { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let i = 0; i < 4; i++) { const f = 2.4 - i * .55, g = 2.4 - (i + 1) * .55, y0 = i * 7.5, y1 = y0 + 7.5; box(x + (f + g) / 2 * a * .7, z + (f + g) / 2 * b * .7, 1, 0, .16, .16, y + y0, y + y1, STEEL, 5); } for (let i = 1; i < 5; i++) box(x, z, w, -u, 2.6 - i * .5, .1, y + i * 7.3 - .1, y + i * 7.3 + .1, STEEL, 5); box(x, z, w, -u, 6, .22, y + 25.2, y + 25.6, STEEL, 5); box(x, z, w, -u, .3, .3, y + 29, y + 32.4, STEEL, 5); }
    else if (k == 5) { const n = Math.ceil(H / 6); for (let i = 0; i < n; i++) box(x, z, 1, 0, 1.9 - i / n * .7, 1.9 - i / n * .7, y + i * H / n - .3, y + (i + 1) * H / n, i > n - 4 && (n - i) % 2 ? hex('#b8452e') : i > n - 4 ? hex('#efe9dc') : BRICK, 5); }
    else { box(x, z, 1, 0, .5, .5, y - .3, y + H * .6, STEEL, 5); box(x, z, 1, 0, .28, .28, y + H * .6, y + H, hex('#b8452e'), 5); }
    if (!hi) sol.push({ x: x + ox, z: z + oz, y0: y - 1, y1: y + H, hx: k == 5 ? 1.8 : k == 4 ? 1.3 : .5, hz: k == 5 ? 1.8 : k == 4 ? 1.3 : .5, s: 0, c: 1 });
  }
  const fr = [];
  /* parts of a kerb line, as [from, to], that no road or track covers */
  const level = beds.length ? [...segs, ...beds.flatMap(r => { const o = []; for (let i = 6; i < r.length; i += 2) o.push([r[i - 2] / 10, r[i - 1] / 10, r[i] / 10, r[i + 1] / 10, r[1] / 20, 3]); return o; })] : segs, openRoadside = (x, z, ux, uz, l, mx, mz) => {
    const cut = []; for (const g of level) {
      if (g[5] > 4 && g[5] < 8 || sd2(g, mx, mz) > g[4] + l + w0) continue; const dx = g[2] - g[0], dz = g[3] - g[1], D = Math.hypot(dx, dz) || 1, vx = dx / D, vz = dz / D, h = g[4] + (g[5] == 4 ? .3 : g[5] > 7 ? 0 : .02), a0 = (x - g[0]) * vx + (z - g[1]) * vz, da = ux * vx + uz * vz, c0 = (z - g[1]) * vx - (x - g[0]) * vz, dc = uz * vx - ux * vz; let lo = 0, hi_ = l;
      for (const [q, dq, m0, m1] of [[a0, da, -.15, D + .15], [c0, dc, -h, h]]) { if (Math.abs(dq) < 1e-6) { if (q < m0 || q > m1) lo = 1e9; continue; } const s = (m0 - q) / dq, t = (m1 - q) / dq; lo = Math.max(lo, Math.min(s, t)); hi_ = Math.min(hi_, Math.max(s, t)); } if (hi_ - lo > .02) cut.push([lo, hi_]);
    }
    for (const j of D.jn || []) if (mx * 10 > j.box[0] - 60 && mz * 10 > j.box[1] - 60 && mx * 10 < j.box[2] + 60 && mz * 10 < j.box[3] + 60) for (let t = 0; t < l; t += .25) { const m = Math.min(t + .125, l); if (inside(j.fill, (x + ux * m) * 10, (z + uz * m) * 10)) cut.push([t, Math.min(l, t + .25)]); }
    cut.sort((a, b) => a[0] - b[0]); const out = []; let p = 0; for (const [a, b] of cut) { if (a - p > .15) out.push([p, a]); p = Math.max(p, b); } if (l - p > .15) out.push([p, l]); return out;
  }, w0 = 8;
  if (hi) {
    const inT = (x, z) => x >= 0 && z >= 0 && x < T && z < T;
    for (const r of beds.length ? [...D.r, ...beds] : D.r) {
      const c = r[0], br = r[3] & 2, hAt_ = r[3] & 512 ? trenchAt : hAt; if (br || c > 3) continue; const w = r[1] / 20;
      for (let i = 6; i < r.length; i += 2) {
        const ax = r[i - 2] / 10, az = r[i - 1] / 10, bx = r[i] / 10, bz = r[i + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < .3) continue; const n = Math.ceil(L / (N > GN ? 2 : 5)), dx = (bx - ax) / n, dz = (bz - az) / n, l = L / n, nx = -dz / l, nz = dx / l;
        for (let q = 0; q < n; q++) {
          const x0 = ax + dx * q, z0 = az + dz * q, x1 = x0 + dx, z1 = z0 + dz, mx = x0 + dx / 2, mz = z0 + dz / 2; if (!inT(mx, mz)) continue;
          for (const s of [-1, 1]) { const o = s * (w + .14), X0 = x0 + nx * o, Z0 = z0 + nz * o; for (const [p, q] of openRoadside(X0, Z0, dx / l, dz / l, l, mx, mz)) { const a = X0 + dx / l * p, b = Z0 + dz / l * p, e = X0 + dx / l * q, f = Z0 + dz / l * q; beam(a, hAt_(a, b), b, e, hAt_(e, f), f, .15, -.1, .15, KERB, 5); } }
        }
      }
    }
    for (const [c, X0, Z0, Y0, X1, Z1, Y1] of D.rt || []) { const x0 = X0 / 10, z0 = Z0 / 10, x1 = X1 / 10, z1 = Z1 / 10, y0 = Y0 / 100, y1 = Y1 / 100, k = .12 / (Math.hypot(x1 - x0, z1 - z0) || 1), ex = (x1 - x0) * k, ey = (y1 - y0) * k, ez = (z1 - z0) * k, P = [x0 - ex, y0 - ey, z0 - ez, x1 + ex, y1 + ey, z1 + ez]; if (c == 8) beam(...P, 1.5, -.3, .1, BALL, 6, BALL, 14, false, .125); rails(...P, c == 8 ? .1 : .05, c == 9); }
    const FC = [hex('#8f9a94'), hex('#c9c0b0'), hex('#b3aca0'), GREEN, hex('#c3c8cb'), hex('#a5674e'), hex('#b9b5ad')], FW = [.05, .14, .2, .4, .08, .5, .22];
    for (const [fo, f] of (D.f || []).entries()) { const up = f.own?.up || 0, hF = (x, z) => hAt(x, z) + up; if (!f.own && f.some((q, i) => i > 3 && i % 2 && NOFENCE.some(([x, z, r]) => Math.hypot(f[i - 1] / 10 + ox - x, q / 10 + oz - z) < r))) continue; const t = f[0], H = f[1] > 3 ? Math.min(6, f[1] / 10) : FH[t], w = FW[t], dark = t == 0 && (f[2] + f[3]) % 3;
      for (let i = 4; i < f.length; i += 2) { const ax = f[i - 2] / 10, az = f[i - 1] / 10, bx = f[i] / 10, bz = f[i + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < .4) continue; const n = Math.ceil(L / 6), ux = (bx - ax) / L, uz = (bz - az) / L;
        for (let q = 0; q < n; q++) { const x0 = ax + (bx - ax) * q / n, z0 = az + (bz - az) * q / n, x1 = ax + (bx - ax) * (q + 1) / n, z1 = az + (bz - az) * (q + 1) / n, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, st = ni, id = fenceId(mx + ox, mz + oz); if (gone.fences.has(id)) continue; let y0 = hF(x0, z0), y1 = hF(x1, z1), bot = -.4, tp = H;
          if (t == 2) { const a = hF(mx - uz * 3.4, mz + ux * 3.4), b = hF(mx + uz * 3.4, mz - ux * 3.4), hi_ = Math.max(a, b), lo_ = Math.min(a, b); y0 = y1 = hi_; bot = lo_ - hi_ - .5; tp = Math.max(.25, H - (hi_ - lo_) > 1 ? .5 : .25); }
          if (t == 0) { if (dark) { beam(x0, y0, z0, x1, y1, z1, .03, .15, .24, POST, 5); beam(x0, y0, z0, x1, y1, z1, .03, H - .2, H - .1, POST, 5); for (let k = .3; k < L / n; k += .55) box(x0 + ux * k, z0 + uz * k, ux, uz, .035, .035, hF(x0 + ux * k, z0 + uz * k), y0 + (y1 - y0) * k / (L / n) + H, POST, 5); } else { beam(x0, y0, z0, x1, y1, z1, w, .1, H, [hex('#7d6a52'), hex('#9aa39a')][(f[2] + f[3]) & 1], 7); box(x0, z0, ux, uz, .1, .1, y0 - .3, y0 + H + .15, POST, 5); } }
          else if (t == 4) { beam(x0, y0, z0, x1, y1, z1, w, .42, .76, FC[4], 5, FC[4], 5, true); box(x0, z0, ux, uz, .07, .07, y0 - .2, y0 + .7, POST, 5); }
          else { beam(x0, y0, z0, x1, y1, z1, w, bot, tp, FC[t], t == 3 ? 6 : 5); if (t == 1 || t == 5) beam(x0, y0, z0, x1, y1, z1, w + .07, tp, tp + .12, side, 5); }
          const lo_ = Math.min(y0, y1) + bot, hi_ = Math.max(y0, y1) + tp; sol.push({ x: mx + ox, z: mz + oz, y0: lo_, y1: hi_, hx: Math.max(.12, w), hz: L / n / 2, s: ux, c: uz, fi: fr.length / 2, fo, id, brk: [5, 13, 18, 3, 12, 30, 20][t], col: t == 0 ? POST : FC[t] }); fr.push(st, ni - st); } } }
  }
  /* index ranges for detail levels: buildings (same order as rng), then runs of up to 40 m, then fences (same order as fr) */
  const parts = Array.from(rng), restEnd = fr.length ? fr[0] : ni; let run = bi < 0 ? 0 : rng[bi * 2] + rng[bi * 2 + 1];
  for (let i = run; i < restEnd; i += 3) { const a = idx[run] * 3, b = idx[i] * 3; if (Math.hypot(pos[a] - pos[b], pos[a + 2] - pos[b + 2]) > 40) { parts.push(run, i - run); run = i; } } if (run < restEnd) parts.push(run, restEnd - run);
  const fenceAt = parts.length / 2; for (const q of fr) parts.push(q);
  const items = new Float32Array(parts.length * 2); for (let q = 0; q < parts.length; q += 2) { const lo = [1e9, 1e9, 1e9], hi_ = [-1e9, -1e9, -1e9], s = parts[q], n = parts[q + 1]; if (!n) continue; for (let i = s; i < s + n; i++) for (let k = 0; k < 3; k++) { const w = pos[idx[i] * 3 + k]; if (w < lo[k]) lo[k] = w; if (w > hi_[k]) hi_[k] = w; } items.set([(lo[0] + hi_[0]) / 2, (lo[1] + hi_[1]) / 2, (lo[2] + hi_[2]) / 2, Math.hypot(hi_[0] - lo[0], hi_[1] - lo[1], hi_[2] - lo[2]) / 2], q * 2); }
  const out = { partItems: items, partRanges: Int32Array.from(parts), fenceAt, pos: pos.slice(0, nv * 3), nor: nor.slice(0, nv * 4), uv: uv.slice(0, nv * 2), cl: cl.slice(0, nv * 4), idx: idx.slice(0, ni), top, low: ymin, sol, rng };
  const F = (a, n, d) => { const o = new Float32Array((a || []).length * n); (a || []).forEach((r, i) => { for (let k = 0; k < n; k++) o[i * n + k] = r[k] / d[k]; }); return o; };
  const DK = new Map(); for (let i = 0; i < (D.d || []).length; i += 3) DK.set(D.d[i] + ',' + D.d[i + 1], D.d[i + 2] / 100);
  const Y = (rows = [], turn = 0) => { const n = 3, a = F(turn ? rows.map(q => [q[0], q[1], q[2] + turn]) : rows, 3, [10, 10, 100]), m = a.length / n, o = new Float32Array(m * 4); for (let i = 0; i < m; i++) { const x = a[i * n], z = a[i * n + 1]; o.set([x, z, a[i * n + 2], rows[i].own?.y ?? (DK.size ? DK.get(Math.round(x * 10) + ',' + Math.round(z * 10)) ?? hAt(x, z) : hAt(x, z))], i * 4); } return o; }; // x, z, angle, height
  const leans = rows => { const o = {}; rows?.forEach((q, i) => { if (q.own?.lean) o[i] = q.own.lean; }); return o; }; out.lean = { c: leans(D.c), t: {} };
  const from = (q, a) => { a.own = q.own; return a; }, looks = rows => { const o = {}; rows?.forEach((q, i) => { if (q.own?.look) o[i] = q.own.look; }); return o; }; out.look = { c: looks(D.c), t: {} };
  out.c = Y(D.c); out.hole = D.hole;
  if (hi) {
    out.fr = Int32Array.from(fr); out.o = Y(D.o); out.s = Y(D.s); out.u = Y(D.u, 157); out.p = [0, 1, 2, 3].map(k => { const l = (D.p || []).filter(q => q[0] == k).map(q => from(q, q.slice(1, 4))); out.lean['bklx'[k]] = leans(l); return Y(l); }); for (const k of 'ou') out.lean[k] = leans(D[k]);
    { const zb = []; for (const q of D.z || []) (zb[q[0]] ||= []).push(from(q, q.slice(1, 4))); out.z = []; zb.forEach((a, k) => { out.z.push([k, Y(a)]); out.look['z' + k] = looks(a); out.lean['z' + k] = leans(a); }); }
    for (let i = 0; i < out.c.length; i += 4) { const [x, z, a, y] = out.c.subarray(i, i + 4), lean = out.lean.c[i / 4], { half: [hx, hy, hz], middle: [mx, my, mz] } = lean ? boxAround(lean, a, { x: .92, y: .725, z: 2.15 }) : { half: [.92, .725, 2.15], middle: [0, .725, 0] }; sol.push({ x: x + ox + mx, z: z + oz + mz, y0: y + my - hy, y1: y + my + hy, hx, hz, s: Math.sin(a), c: Math.cos(a), ci: i / 4, brk: 7 }); } return out;
  }
  /* 5 m cells; the terrain at the bank hides their jagged edge */
  const wm = new Uint8Array(GN * GN), wl = [], wp = []; for (const w of D.w) { const lv = w[0] / 100; if (lv < .05) continue; let id = wl.indexOf(lv); if (id < 0) id = wl.push(lv) - 1; const C = T / GN, inn = new Uint8Array((GN + 1) ** 2);
    for (let j = 0; j <= GN; j++) { const z = j * C, X = []; for (let q = 1; q < w.length; q++) { const r = w[q]; for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) { const z0 = r[k + 1] / 10, z1 = r[i + 1] / 10; if (z0 > z != z1 > z) X.push((r[k] + (r[i] - r[k]) * (z - z0) / (z1 - z0)) / 10); } } X.sort((a, b) => a - b); for (let q = 0; q + 1 < X.length; q += 2) for (let i = Math.max(0, Math.ceil(X[q] / C)); i <= Math.min(GN, X[q + 1] / C); i++) inn[j * (GN + 1) + i] = 1; }
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const k = j * (GN + 1) + i; if (inn[k] | inn[k + 1] | inn[k + GN + 1] | inn[k + GN + 2]) wm[j * GN + i] = id + 1; } }
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN;) { const a = wm[j * GN + i]; let e = i + 1; while (e < GN && wm[j * GN + e] == a) e++; if (a) wp.push(i * 5, j * 5, e * 5, j * 5 + 5, wl[a - 1]); i = e; }
  if (roof.idx.length) out.roof = { pos: new Float32Array(roof.pos), uv: new Float32Array(roof.uv), idx: new Uint32Array(roof.idx) };
  if (wl.length) { out.wm = wm; out.wl = wl; out.wp = Float32Array.from(wp); }
  /* the skirt hides gaps between levels of detail */
  { const n = N + 1, V = n * n + 4 * n, D2 = 2 * SIZE, gp = new Float32Array(V * 3), gn = new Int8Array(V * 4); let k = 0;
    const slope = (H, i, j, to, at) => { const r = j * n, a = (H[r + Math.max(0, i - 1)] - H[r + Math.min(N, i + 1)]) / D2, b = (H[Math.max(0, j - 1) * n + i] - H[Math.min(N, j + 1) * n + i]) / D2, q = 127 / Math.hypot(a, 1, b); to[at] = a * q; to[at + 1] = q; to[at + 2] = b * q; };
    const put = (i, j, d) => { slope(HM, i, j, gn, k * 4); gp[k * 3] = i * SIZE; gp[k * 3 + 1] = HM[j * n + i] - d; gp[k * 3 + 2] = j * SIZE; k++; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(i, j, 0); for (let i = 0; i < n; i++) put(i, 0, 7); for (let i = 0; i < n; i++) put(i, N, 7); for (let i = 0; i < n; i++) put(0, i, 7); for (let i = 0; i < n; i++) put(N, i, 7); out.gp = gp; out.gn = gn;
    let shade = gn; if (SURF != HM) { shade = gn.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) slope(SURF, i, j, shade, (j * n + i) * 4); } out.normalMap = Uint8Array.from(shade.subarray(0, n * n * 4), v => Math.round((v / 127 + 1) * 127.5));
    const levels = terrainLevels(HM, n), { index, ranges } = levelIndex(levels); out.gi = index; out.ranges = ranges; out.levels = levels.map(t => ({ tri: (n > 255 ? Uint32Array : Uint16Array).from(t.tri), half: Int32Array.from(t.half) })); }
  D.t = D.t.filter((v, i) => { i &= ~1; const x = D.t[i] + D.i * T - R, z = D.t[i + 1] + D.j * T - R; return D.ownTrees?.has(D.t[i] + ',' + D.t[i + 1]) || !NOTREE.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2]); });
  out.trees = new Float32Array(D.t.length / 2 * 3); for (let i = 0; i < D.t.length / 2; i++) { const x = D.t[i * 2], z = D.t[i * 2 + 1], own = D.ownTrees?.get(x + ',' + z); if (own) { out.look.t[i] = [...own.look, own.rot || 0]; if (own.lean) out.lean.t[i] = own.lean; } out.trees.set([x, z, own?.y ?? hAt(x, z)], i * 3); } out.h = HM; out.names = D.n; out.rs = [];
  for (const r of D.r) if (r[0] < 5) { const c = new Float32Array(r.length - 4); for (let i = 4; i < r.length; i += 2) { c[i - 4] = r[i] / 10 + ox; c[i - 3] = r[i + 1] / 10 + oz; } out.rs.push([r[0], r[2], c]); }
  return out;
}

/* an arrow before a junction above the ground, with the heights of what it lies on: the spans of its street, or the junction itself. null = on the ground, false = in another tile */
function arrowOn(D, j, l) {
  const x = l.reduce((n, p) => n + p[0], 0) / l.length, z = l.reduce((n, p) => n + p[1], 0) / l.length, y = l[0][2]; if (x < 0 || z < 0 || x >= T * 10 || z >= T * 10) return false;
  const at = (x, z, far) => { let best = null, d = 1e9; for (const [c, hw, ax, az, ay, bx, bz, by] of D.k || []) { if (c > 4) continue; const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, t = ((x - ax) * dx + (z - az) * dz) / L / L; if (Math.abs((x - ax) * dz - (z - az) * dx) / L > hw || t * L < -far || t * L > L + far) continue; const h = (ay + (by - ay) * t) / 100, e = Math.abs(h - (y ?? h)) + Math.max(0, -t, t - 1); if (e < d) { d = e; best = h; } } return best; };
  if (at(x, z, 3) != null) return l.map(p => [p[0], p[1], at(p[0], p[1], 3) ?? at(p[0], p[1], 60) ?? at(x, z, 3)]); return y != null && inside(j.fill, x, z) ? l : null;
}
export const LAND = ['#7d9a48', '#58763a', '#b8a55a', '#a09a7e', '#a29a8f', '#5c9455', '#85934f', '#cdb68a', '#a9a298', '#73874e', '#8a7f74'], ROAD = ['#57545b', '#57545b', '#57545b', '#57545b', '#78736f', '#b3a28e', '#9d8862', '#bab09e'];
export function drawGround(g, S, D) {
  const k = S / (T * 10); g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#94966a'; g.fillRect(0, 0, T * 10, T * 10); g.lineJoin = g.lineCap = 'round'; if (!D) return;
  const path = (r, close) => { g.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]); if (close) g.closePath(); };
  for (const l of D.l) { g.beginPath(); for (let i = 1; i < l.length; i++) path(l[i], 1); g.fillStyle = LAND[l[0]]; g.fill('evenodd'); if (l[0] == 5) { g.strokeStyle = '#e9e6da'; g.lineWidth = 3; g.stroke(); } }
  for (const w of D.w) { g.beginPath(); for (let i = 1; i < w.length; i++) path(w[i], 1); g.strokeStyle = '#8d8a5c'; g.lineWidth = 40; g.stroke(); g.fillStyle = '#4c5f50'; g.fill('evenodd'); }
  /* the ground above a tunnel, by its portals: the round end of the ramp must not be painted there */
  const portals = [], ends = new Map(), end = (x, z) => x + ',' + z; for (const q of D.g || []) for (const k of [end(q[4], q[5]), end(q[7], q[8])]) ends.set(k, (ends.get(k) || 0) + 1);
  const mouths = [...ends].filter(e => e[1] == 1).map(e => e[0].split(',').map(Number));
  for (const q of D.g || []) for (const m of mouths) if (Math.hypot(m[0] - (q[4] + q[7]) / 2, m[1] - (q[5] + q[8]) / 2) < 95 && Math.abs((m[0] - q[4]) * q[10] + (m[1] - q[5]) * q[11]) < q[3] * 1000) { // the asphalt goes half a metre in, so that no grass shows at the joint
    const w = q[3] + 16, L = Math.hypot(q[7] - q[4], q[8] - q[5]) || 1, dx = (q[7] - q[4]) / L * 5, dz = (q[8] - q[5]) / L * 5, a = ends.get(end(q[4], q[5])) == 1 ? 1 : 0, b = ends.get(end(q[7], q[8])) == 1 ? 1 : 0, corner = (x, z, nx, nz, s) => [x + nx * w * s / 1000, z + nz * w * s / 1000], A = s => corner(q[4] + dx * a, q[5] + dz * a, q[10], q[11], s), B = s => corner(q[7] - dx * b, q[8] - dz * b, q[12], q[13], s); portals.push([m, [...A(1), ...B(1), ...B(-1), ...A(-1)]]);
  }
  /* streets end square inside a junction: a round end would reach over its edge; null = both ends are round */
  const whole = (D.jn || []).filter(j => !j.soft && !j.raised), flatEnds = r => { const l = whole.length && r[0] < 5 && [[r[4], r[5]], [r[r.length - 2], r[r.length - 1]]].map(([x, z]) => whole.some(j => x > j.box[0] && z > j.box[1] && x < j.box[2] && z < j.box[3] && inside(j.fill, x, z))); return l && (l[0] || l[1]) ? l : null; };
  const R_ = D.r.filter(r => S < 300 || !(r[3] & 2)).map(r => ({ c: r[0], w: r[1], bare: r[3] & BARE, ramp: r[3] & 512 && portals.filter(([m]) => [4, r.length - 2].some(i => Math.hypot(r[i] - m[0], r[i + 1] - m[1]) < 20)), p: r.slice(4), flat: flatEnds(r) })), line = (r, w, c) => { if (r.ramp) { g.save(); for (const [, q] of r.ramp) { g.beginPath(); g.rect(0, 0, T * 10, T * 10); path(q, 1); g.clip('evenodd'); } } g.lineCap = r.flat ? 'butt' : 'round'; g.beginPath(); path(r.p); g.lineWidth = w; g.strokeStyle = c; g.stroke(); g.lineCap = 'round'; if (r.flat) { g.fillStyle = c; r.flat.forEach((flat, e) => { if (flat) return; const i = e ? r.p.length - 2 : 0; g.beginPath(); g.arc(r.p[i], r.p[i + 1], w / 2, 0, 7); g.fill(); }); } if (r.ramp) g.restore(); };
  if (S > 300) for (const b of D.b) { if (!b.own && gone.sites.size && replaced(b, D.i * T - R, D.j * T - R, gone.sites)) continue; g.beginPath(); for (let i = 9; i < b.length; i++) path(b[i], 1); g.fillStyle = '#4a454059'; g.strokeStyle = '#3a353026'; g.lineWidth = 34; g.stroke(); g.fill(); }
  for (const c of [7, 6]) for (const r of R_) if (r.c == c) line(r, Math.max(r.w, 14), ROAD[c]);
  for (const r of R_) if (!r.bare && (r.c < 4 || r.c == 5)) line(r, r.w + 46, '#b3aca0');
  const rim = (j, w, c) => { g.beginPath(); path(j.fill.flat(), 1); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }, soft = (D.jn || []).filter(j => j.soft && j.c < 4); for (const j of soft) if (!j.bare) rim(j, 46, '#b3aca0');
  for (const r of R_) if (r.c < 4) line(r, r.w + 7, '#d6d0c3'); for (const j of soft) rim(j, 7, '#d6d0c3');
  const strip = l => { const kind = stripName(l[0]), w = l[1], stroke = (width, colour) => { g.lineWidth = width; g.strokeStyle = colour; g.stroke(); }; g.lineCap = 'butt'; g.beginPath(); path(l.slice(2)); stroke(w, { walk: '#b3aca0', cycle: '#9c4f43', parking: ROAD[4], green: LAND[0], track: '#625f65', lane: ROAD[0], bus: '#7a4a45', grass_track: LAND[0], gravel_track: '#80756a' }[kind]); if (S > 300 && kind == 'parking') { g.setLineDash([2, 53]); stroke(w, '#e8e2d4'); g.setLineDash([]); } if (S > 300 && kind.endsWith('track')) { if (kind == 'gravel_track') { g.setLineDash([2.5, 4]); stroke(24, '#5f564c'); g.setLineDash([]); } stroke(17, '#4a4542'); stroke(12.5, { track: '#625f65', grass_track: LAND[0], gravel_track: '#80756a' }[kind]); } g.lineCap = 'round'; }, above = l => ['track', 'bus'].includes(stripName(l[0]));
  for (const j of D.jn || []) if (j.c < 4 && !j.raised && !j.soft) for (const [w, c] of [[46, '#b3aca0'], [7, '#d6d0c3']]) if (w < 46 || !j.bare) rim(j, w, c);
  for (const l of D.st || []) if (!above(l)) strip(l);
  for (const r of R_) if (r.c == 8) line(r, 44, '#80756a');
  for (const c of [5, 4, 3, 2, 1, 0]) for (const r of R_) if (r.c == c) line(r, r.w, ROAD[c]);
  for (const j of D.jn || []) { g.fillStyle = ROAD[j.c]; for (const [x, z, l] of j.near || []) g.fillRect(x - 1, z - 1, l + 2, 12); }
  for (const j of D.jn || []) if (j.raised) { g.fillStyle = '#e8e2d4'; for (const [k, ...l] of j.patches) if (PATCH[k] == 'stripe' && arrowOn(D, j, l) == null) { g.beginPath(); path(l.flatMap(p => [p[0], p[1]]), 1); g.fill(); } }
  for (const j of D.jn || []) if (!j.raised) {
    const area = l => { g.beginPath(); path(l.flat(), 1); }; area(j.fill); g.fillStyle = ROAD[j.c]; g.fill(); g.lineCap = 'butt'; for (const [k, ...l] of j.patches) { area(l); g.fillStyle = { walk: '#b3aca0', cycle: '#9c4f43', green: LAND[0], parking: ROAD[4], island: '#c9c3b6', lawn: LAND[0], stripe: '#e8e2d4' }[PATCH[k]]; g.fill(); /* tracks, and roads for buses along them, go through the middle of a roundabout */ if (PATCH[k] == 'lawn') { g.save(); g.clip(); for (const r of R_) if (r.c == 4) line(r, r.w, ROAD[4]); for (const r of R_) if (r.c == 9) line(r, 24, '#625f65'); g.restore(); g.lineCap = 'butt'; } }
    const rails = (l, ground) => { g.save(); area(l); g.clip(); for (const l of D.st || []) if (/_track/.test(stripName(l[0]))) { g.beginPath(); path(l.slice(2)); for (const [w, c] of [[17, '#4a4542'], [12.5, ground]]) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); } } g.restore(); }; rails(j.fill, '#625f65'); for (const [k, ...l] of j.patches) if (PATCH[k] == 'lawn') rails(l, LAND[0]); else if (j.bare && PATCH[k] == 'island') rails(l, '#c9c3b6'); g.strokeStyle = '#e8e2d4'; g.lineWidth = 5; for (const l of j.stops) { g.beginPath(); path(l.flat()); g.stroke(); } g.lineCap = 'round';
  }
  for (const l of D.st || []) if (above(l)) strip(l);
  if (S > 300) {
    g.lineCap = 'butt'; for (const l of D.y || []) { const [dash, gap] = DASH[l[0]]; g.beginPath(); path(l.slice(1)); g.strokeStyle = '#e8e2d4'; if (l[0] == 2) { g.lineWidth = 5.4; g.stroke(); g.strokeStyle = ROAD[0]; g.lineWidth = 1.8; } else { g.setLineDash([dash * 10, gap * 10]); g.lineWidth = l[0] == 4 ? 3.8 : 2.6; } g.stroke(); g.setLineDash([]); } g.lineCap = 'round';
    for (const r of R_) if (r.c > 7) { line(r, r.c == 8 ? 18 : 17, '#4a4542'); line(r, r.c == 8 ? 12 : 12.5, r.c == 8 ? '#80756a' : '#625f65'); }
  }
  if (S > 300) {
    g.fillStyle = '#ece8dc'; for (const [x, z, a, w] of D.x || []) { g.save(); g.translate(x, z); g.rotate(-a / 100); for (let t = -w / 2 + 6; t < w / 2 - 3; t += 10.5) g.fillRect(t - 2.6, -19, 5.2, 38); g.restore(); }
  }
}

/* colour of the ground with a texture drawn by code */
export const groundColor = key => { const q = builtOf(key); return q?.use == 'ground' ? q.land != null ? LAND[q.land] : ROAD[q.road] : null; };

const cache = new Map();
let most = 34;
/* one file of the data, base: see data-source.js; called ahead of time it starts the download */
export function region(base, i, j) {
  if (i < 0 || j < 0 || i >= NT || j >= NT) return null; const a = i / REG | 0, b = j / REG | 0, k = a + '_' + b; let p = cache.get(k);
  if (!p) { p = readData(`r${k}.json`, base).then(l => new Map(l.map(t => [t.i + ',' + t.j, t]))); p.catch(() => cache.delete(k)); } else cache.delete(k);
  cache.set(k, p); while (cache.size > most) cache.delete(cache.keys().next().value); return p;
}
export const keepRegions = n => { most = n; };
export async function tileData(base, i, j) { return dressed((await region(base, i, j))?.get(i + ',' + j)); }
const dressed = D => { D = reopened(D); return D ? furnish({ ...D, c: D.c.slice(), d: D.d?.slice() }) : null; }; // the rows as they came are needed again
/* rows from before map/bake.mjs shaped the streets, and what it did to them: [rows, edits] */
const plains = new Map(); async function unshaped(base, D) {
  if (!D?.pl) return [D, []]; const k = D.i + '_' + D.j; let p = plains.get(k); if (!p) { plains.set(k, p = readData(`plain/${k}.json`, base)); p.catch(() => plains.delete(k)); if (plains.size > 30) plains.delete(plains.keys().next().value); } const { rows, edits } = await p, out = { ...D }; for (const key in rows) rows[key] == null ? delete out[key] : out[key] = rows[key]; return [out, edits];
}
/* edits of people over those of bake.mjs: they start from the street as it was before it, whatever they were made from */
function over(shaped, edits) {
  const by = new Map(shaped.map(e => [e.id, e.was])), own = new Set(edits.map(e => e.id)), KEYS = ['sections', 'ends', 'joins']; return [...shaped.filter(e => !own.has(e.id)), ...edits.map(e => { const was = by.get(e.id); if (!was || !isCurve(e)) return e; if (!e.set) return { ...e, was }; const set = { ...e.set }; for (const k of KEYS) if (!(k in set) && JSON.stringify(e.was[k] ?? null) != JSON.stringify(was[k] ?? null)) set[k] = e.was[k] ?? null; return { ...e, set, was }; })];
}
/* rows of a tile with the edits of its objects; only edited tiles need the base */
const bases = new Map(), baseOf = (base, key) => { let p = bases.get(key); if (!p) { bases.set(key, p = readData(`base/${key}.json`, base).then(readBase)); p.catch(() => bases.delete(key)); if (bases.size > 12) bases.delete(bases.keys().next().value); } return p; };
async function edited(base, D, { top }) {
  const key = D.i + '_' + D.j, every = objectsAt.get(key); if (!every) return D; const l = every.filter(e => !isCurve(e) && !isBridge(e) && !isJunction(e)), h = sampler(top), ox = D.i * T - R, oz = D.j * T - R, H = (x, z) => h(x - ox, z - oz); let near = [], street = every;
  if (l.length < every.length) { const at = async (i, j) => unshaped(base, (await region(base, i, j))?.get(i + ',' + j)), around = await Promise.all([-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => at(D.i + a, D.j + b)))), [own, shaped] = around.splice(4, 1)[0]; near = around.map(q => q[0]).filter(Boolean); D = dressed(own); street = over(shaped, every); }
  if (!l.length) return layStreets(D, street, H, near); const files = new Map(); for (const k of new Set([key, ...l.map(e => e.home).filter(Boolean)])) files.set(k, await baseOf(base, k));
  return layStreets(compileTile(key, D, files, l, H), street, H, near);
}
export const EMPTY = { b: [], r: [], l: [], w: [], t: [], k: [], n: [], h: 0, x: [], o: [], s: [], u: [], c: [], f: [], p: [], e: [] };
const withoutMouths = (D, G) => G ? clearMouths(D, sampler(G.top)) : D;
export async function job(m) {
  if (m.garages === false) dropGarages();
  if (m.op == 'lm') return { id: m.id, op: 'lm', k: m.k, i: -1, j: -1, lm: build(m.k, m.k.includes('@') ? makerOf(m.k) : undefined) };
  const data = await tileData(m.base, m.i, m.j), G = m.op == 'tex' && !objectsAt.has(m.i + '_' + m.j) ? null : await groundOf(data, m.i, m.j), D = data && withoutMouths(applyCuts(G ? raise(await edited(m.base, data, G), G) : data), G), out = { id: m.id, op: m.op, i: m.i, j: m.j, S: m.S, swap: m.swap }, shape = hi => { const t = buildTile(D || { ...EMPTY, i: m.i, j: m.j }, G.h, hi, G.top); if (!hi) { t.flat = G.base; t.held = D?.v?.filter((_, i) => i % 2 == 0); } return t; }; if (m.op == 'hi') { out.t = shape(true); return out; }
  const cv = typeof OffscreenCanvas == 'function' ? new OffscreenCanvas(m.S, m.S) : Object.assign(document.createElement('canvas'), { width: m.S, height: m.S });
  if (m.op == 'tile') out.t = shape(false);
  { const g = cv.getContext('2d'); drawGround(g, m.S, D); drawCovers(g, m.S, m.i, m.j, groundColor); } out.bmp = cv.transferToImageBitmap ? cv.transferToImageBitmap() : await createImageBitmap(cv); return out;
}
