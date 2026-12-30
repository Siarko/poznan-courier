import { CELL, WALLS, THINGS, DEEPEST, SIDE, gone, masks, gates, gateOf, models, fencePlace, tileKey, siteOf } from '../edits.js';
import { matrixOf, put, tilted } from '../pose.js';
const R = 9000, { abs, floor, ceil, min, max, hypot, cos, sin, PI, round } = Math;

/* Painting of openings into the masks of edits.js. settings(): { size: width in metres, walls, things, depth, from, to: only between these heights, null = all of them }
   A cell here is one number: the byte of the mask and above it the gate */
export function createBrush({ city, history, settings, changed }) {
  let stroke = null;
  const layers = (walls, things, deep, gate = 0) => { if (walls && gate) { const rest = layers(false, things, deep); return old => old & WALLS ? rest(old) : rest(old) & 255 | gate << 8; } const bits = (walls ? WALLS : 0) | (things ? THINGS : 0), d = min(DEEPEST, max(0, deep)) / CELL; return old => (walls ? 0 : old & ~255) | old & 3 | bits | max(old >> 2 & 63, round(d)) << 2; };
  /* f(old value, x, z) → new value, for cells with centres in the area */
  function paint(area, f, before) {
    const [x0, z0, x1, z1] = area.map(v => (v + R) / CELL), last = R * 2 / CELL - 1; let n = 0;
    for (let v = max(0, floor(z0)); v <= min(last, z1); v++) for (let u = max(0, floor(x0)); u <= min(last, x1); u++) { const k = tileKey(floor(u / SIDE), floor(v / SIDE)), i = (v % SIDE) * SIDE + u % SIDE, m = masks.get(k), h = gates.get(k), old = (m ? m[i] : 0) | (h ? h[i] << 8 : 0), q = f(old, (u + .5) * CELL - R, (v + .5) * CELL - R); if (q === old) continue; before(k); (m || masks.set(k, new Uint8Array(SIDE * SIDE)).get(k))[i] = q & 255; if (h || q >> 8) (h || gates.set(k, new Uint16Array(SIDE * SIDE)).get(k))[i] = q >> 8; n++; } return n;
  }
  class Edit { // one step of the history
    constructor(name) { this.name = name; this.open = false; this.keys = new Set(); this.area = [1e9, 1e9, -1e9, -1e9]; }
    begin() { if (!this.open) { this.open = true; history.begin(this.name); } }
    paint(area, f) { const n = paint(area, f, k => { this.begin(); if (!this.keys.has(k)) { this.keys.add(k); history.keep(k); } }); if (n) this.area = this.area.map((v, i) => (i < 2 ? min : max)(v, area[i])); return n; }
    done() { if (!this.open) return; if (this.keys.size) city.applyCuts(this.area, [...this.keys]); changed(); }
  }
  /* pieces of fences removed one by one are not in the masks, the brush brings back those it touches */
  function restore(x, z, r) { const fences = [...gone.fences].filter(id => { const [u, v] = fencePlace(id); return hypot(u - x, v - z) > r + 1; }); if (fences.length < gone.fences.size) { stroke.edit.begin(); city.setGone({ ...gone, fences }); } }
  function dab(x, z) { const s = settings(), r = s.size / 2, f = stroke.mend ? () => 0 : layers(s.walls, s.things, s.depth, s.to != null && gateOf(s.from, s.to)), a = [x - r, z - r, x + r, z + r]; if (stroke.mend) restore(x, z, r); return stroke.edit.paint(a, (old, u, v) => hypot(u - x, v - z) <= r ? f(old) : old) ? a : null; }
  function to(p) { const { at } = stroke, d = hypot(p.x - at.x, p.z - at.z), n = max(1, ceil(d / max(.5, settings().size / 4))); for (let i = 1; i <= n; i++) { const a = dab(at.x + (p.x - at.x) * i / n, at.z + (p.z - at.z) * i / n); if (a) stroke.show = stroke.show ? stroke.show.map((v, k) => (k < 2 ? min : max)(v, a[k])) : a; } stroke.at = p; }
  /* the opening follows the shape of a placed model */
  function cutUnder(id) {
    const p = models.get(id), l = city.lm.L[siteOf(id)]; if (!l?.ready) return null; const m = { ...p, S: l.V, lo: l.lo, N: l.N, cells: l.shape ? l.shape.o.cells : l.cells }, a = m.rot * PI / 180, [c, s] = [cos(a), sin(a)], [X, Y, Z] = m.N, low = new Int16Array(X * Z).fill(-1); for (let z = 0; z < Z; z++) for (let y = Y - 1; y >= 0; y--) for (let x = 0; x < X; x++) if (m.cells[(z * Y + y) * X + x]) low[z * X + x] = y;
    if (tilted(p)) return cutTilted(p, l, m);
    /* the ground stays up to the walls of the model, so that no gap shows around it */
    const reach = hypot(X, Z) * m.S, e = new Edit('Otwór pod modelem'), K = city.scale, lowest = (x, z) => { let y = 1e9, all = true; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const p = x + i * CELL * .75 - m.x, q = z + j * CELL * .75 - m.z, u = floor((p * c + q * s) / m.S - m.lo[0]), v = floor((q * c - p * s) / m.S - m.lo[2]); if (u >= 0 && v >= 0 && u < X && v < Z && low[v * X + u] >= 0) y = min(y, (low[v * X + u] + m.lo[1]) * m.S); else all = false; } return [y, all]; };
    const n = e.paint([m.x - reach, m.z - reach, m.x + reach, m.z + reach], (old, x, z) => { const [y, all] = lowest(x, z); if (y > 1e8) return old; const deep = city.ground(x * K, z * K) / K - (l.gy + y); return layers(true, true, all && deep > .3 ? ceil(deep / CELL - .01) * CELL : 0)(old); }); e.done(); return n;
  }
  /* the lowest voxel over every quarter of a metre */
  function cutTilted(p, l, m) {
    const G = .25, r = matrixOf(p), size = l.V, wide = [0, 6].map(i => (abs(r[i]) + abs(r[i + 1]) + abs(r[i + 2])) * size / 2), low = new Map(), [X, Y, Z] = m.N; let reach = 0;
    for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) { if (!m.cells[(z * Y + y) * X + x]) continue; const [a, h, b] = put(r, (x + m.lo[0] + .5) * size, (y + m.lo[1] + .5) * size, (z + m.lo[2] + .5) * size); reach = max(reach, abs(a) + 1, abs(b) + 1); for (let i = floor((a - wide[0]) / G); i <= (a + wide[0]) / G; i++) for (let j = floor((b - wide[1]) / G); j <= (b + wide[1]) / G; j++) { const k = i * 1e5 + j; if (!(low.get(k) <= h)) low.set(k, h); } }
    const e = new Edit('Otwór pod modelem'), K = city.scale, n = e.paint([p.x - reach, p.z - reach, p.x + reach, p.z + reach], (old, x, z) => { const h = low.get(floor((x - p.x) / G) * 1e5 + floor((z - p.z) / G)); if (h == null) return old; const deep = city.ground(x * K, z * K) / K - (l.gy + h); return layers(true, true, deep > .3 ? ceil(deep / CELL - .01) * CELL : 0)(old); }); e.done(); return n;
  }
  /* fills the openings of a whole tile */
  function fill(key) { const e = new Edit('Zamalowanie otworów'), [i, j] = key.split('_').map(v => v * 500 - R); e.paint([i, j, i + 499.9, j + 499.9], () => 0); e.done(); }
  return {
    cutUnder, fill, get stroke() { return stroke; },
    begin(p, y, mend) { stroke = { edit: new Edit(mend ? 'Zamalowanie otworu' : 'Otwór'), mend, y, at: p, show: null }; to(p); }, to(p) { to(p); },
    /* the part of the stroke that has not been shown yet */
    show() { if (stroke?.show) { city.showCuts(stroke.show); stroke.show = null; } }, end() { if (!stroke) return; const s = stroke; stroke = null; s.edit.done(); },
  };
}
