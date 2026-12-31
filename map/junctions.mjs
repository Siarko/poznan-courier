// Tidies junctions and bridge approaches in the finished tiles, in place. Run it once, on fresh tiles.
// usage: node junctions.mjs DIR [--check]   (--check only counts the faults)
import fs from 'fs'; import zlib from 'zlib'; import { taperLines } from '../game/city/markings.js';
const T = 500, R = 9000, GN = 100, dir = process.argv[2], CHECK = process.argv.includes('--check');
const { abs, hypot, floor, ceil, round, min, max } = Math;
const ROAD_GAP = .6, SAME_LEVEL = 1.3, STEP = .5; // ROAD_GAP: a free span is wider than its road by this much on each side (prep.py)

const files = {}, tiles = new Map(), HM = new Map();
for (const f of fs.readdirSync(dir).filter(f => /^r\d.*json$/.test(f)).sort()) { files[f] = JSON.parse(fs.readFileSync(dir + '/' + f)); for (const t of files[f]) tiles.set(t.i + ',' + t.j, t); }
for (const [key, t] of tiles) {
  const b = zlib.inflateSync(Buffer.from(t.h, 'base64')), d = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = GN + 1, a = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0, s = 0; i < n; i++, k++) { s += d[k]; a[k] = s + (j ? a[k - n] : 0); }
  for (let i = 0; i < (t.v || []).length; i += 2) a[t.v[i]] = t.v[i + 1]; HM.set(key, a.map(v => v / 100));
}
const tileOf = v => min(35, max(0, floor((v + R) / T)));
const hAt = (x, z) => { const i = tileOf(x), j = tileOf(z), h = HM.get(i + ',' + j), u = min(GN - 1e-4, max(0, (x + R - i * T) / 5)), v = min(GN - 1e-4, max(0, (z + R - j * T) / 5)), a = u | 0, b = v | 0, f = u - a, g = v - b, k = b * (GN + 1) + a, n = GN + 1; return f + g <= 1 ? h[k] + (h[k + 1] - h[k]) * f + (h[k + n] - h[k]) * g : h[k + n + 1] + (h[k + n] - h[k + n + 1]) * (1 - f) + (h[k + 1] - h[k + n + 1]) * (1 - g); };

class Grid {
  constructor() { this.m = new Map(); }
  add(o, pad) { for (let i = floor((min(o.ax, o.bx) - pad) / 20); i <= floor((max(o.ax, o.bx) + pad) / 20); i++) for (let j = floor((min(o.az, o.bz) - pad) / 20); j <= floor((max(o.az, o.bz) + pad) / 20); j++) { const k = i * 4096 + j, l = this.m.get(k); l ? l.push(o) : this.m.set(k, [o]); } }
  at(x, z) { return this.m.get(floor(x / 20) * 4096 + floor(z / 20)) || []; }
}
const line = (o) => { o.L = hypot(o.bx - o.ax, o.bz - o.az) || 1e-3; o.ux = (o.bx - o.ax) / o.L; o.uz = (o.bz - o.az) / o.L; return o; };
const along = (o, x, z) => (x - o.ax) * o.ux + (z - o.az) * o.uz, across = (o, x, z) => (z - o.az) * o.ux - (x - o.ax) * o.uz;

let spans, slabs, ground, G;
function index() {
  spans = []; slabs = []; ground = []; G = { spans: new Grid(), slabs: new Grid(), ground: new Grid() };
  for (const t of tiles.values()) {
    const ox = t.i * T - R, oz = t.j * T - R;
    for (const q of t.k) { const o = line({ t, q, c: q[0], w: q[1] / 10, road: q[1] / 10 - (q[9] ? 0 : q[0] < 4 ? ROAD_GAP : .3), ax: q[2] / 10 + ox, az: q[3] / 10 + oz, ay: q[4] / 100, bx: q[5] / 10 + ox, bz: q[6] / 10 + oz, by: q[7] / 100, on: q[9] }); spans.push(o); G.spans.add(o, o.w + 1); }
    for (const q of t.m || []) { const o = line({ t, q, ax: q[2] / 10 + ox, az: q[3] / 10 + oz, ay: q[4] / 100 - .05, bx: q[5] / 10 + ox, bz: q[6] / 10 + oz, by: q[7] / 100 - .05, l: [q[8] / 10, q[10] / 10], r: [q[9] / 10, q[11] / 10], n: q.slice(12, 16).map(v => v / 1000), own: q[0] > 7, foot: q[1] & 8 }); slabs.push(o); G.slabs.add(o, max(...q.slice(8, 12).map(abs)) / 10 + 2); }
    for (const r of t.r) if (!(r[3] & 2)) for (let i = 6; i < r.length; i += 2) { const o = line({ t, r, c: r[0], w: r[1] / 20, ax: r[i - 2] / 10 + ox, az: r[i - 1] / 10 + oz, bx: r[i] / 10 + ox, bz: r[i + 1] / 10 + oz }); if (o.L < .05) continue; ground.push(o); G.ground.add(o, o.w + 2); }
  }
}
const spanY = (o, s) => o.ay + (o.by - o.ay) * min(1, max(0, s / o.L));
/* slab height at a point, or null; its cross-sections are not square to the axis, so solve on the quad's own parameters */
function slabY(o, x, z, inset = 0) {
  let t = along(o, x, z) / o.L, v = 0;
  for (let i = 0; i < 4; i++) { const nx = o.n[0] + (o.n[2] - o.n[0]) * t, nz = o.n[1] + (o.n[3] - o.n[1]) * t, px = o.ax + (o.bx - o.ax) * t, pz = o.az + (o.bz - o.az) * t; v = (x - px) * nx + (z - pz) * nz; t += along(o, x - nx * v, z - nz * v) / o.L - t; }
  if (t < -.001 || t > 1.001) return null; const l = o.l[0] + (o.l[1] - o.l[0]) * t, r = o.r[0] + (o.r[1] - o.r[0]) * t;
  return v < l + inset || v > r - inset ? null : o.ay + (o.by - o.ay) * t;
}
const isCarriageway = c => c < 5 || c > 7;
/* what lies at (x, z) at height y: 'way' = traffic goes through here, 'path' = pedestrians do, 'deck' = another deck next to this one */
function cover(x, z, y, self, inset = .35) {
  let path = false;
  for (const o of G.spans.at(x, z)) { if (o == self) continue; const s = along(o, x, z), v = abs(across(o, x, z)); if (s < 0 || s > o.L || v > o.w - inset || abs(spanY(o, s) - y) > SAME_LEVEL) continue; if (isCarriageway(o.c)) return 'way'; path = true; }
  for (const o of G.slabs.at(x, z)) if (o != self) { const h = slabY(o, x, z, inset); if (h != null && abs(h - y) < SAME_LEVEL) return 'way'; }
  const near = abs(hAt(x, z) - y);
  if (near < SAME_LEVEL) for (const o of G.ground.at(x, z)) { const s = along(o, x, z), v = abs(across(o, x, z)); if (s < -.3 || s > o.L + .3) continue; if (isCarriageway(o.c)) { if (v < o.w - .05) return 'way'; } else if (v < o.w + .3 && near < .8) path = true; }
  return path ? 'path' : null;
}
/* height of the nearest surface just outside the edge; tells whether anyone can fall there */
function drop(x, z, y, self) {
  let h = hAt(x, z);
  for (const o of G.spans.at(x, z)) { if (o == self) continue; const s = along(o, x, z); if (s < -.3 || s > o.L + .3 || abs(across(o, x, z)) > o.w) continue; const q = spanY(o, s); if (q < y + .7 && q > h) h = q; }
  for (const o of G.slabs.at(x, z)) if (o != self) { const q = slabY(o, x, z); if (q != null && q < y + .7 && q > h) h = q; }
  return y - h;
}
const NONE = 0, KERB = 1, RAIL = 2;
function edgeKind(x, z, y, nx, nz, self) {
  const c = cover(x, z, y, self); if (c == 'way') return NONE;
  const d = max(drop(x + nx * .9, z + nz * .9, y, self), drop(x + nx * 1.8, z + nz * 1.8, y, self));
  return c == 'path' || d < .7 ? KERB : RAIL;
}
function runs(a) { const o = []; for (let i = 0; i < a.length;) { let j = i; while (j < a.length && a[j] == a[i]) j++; o.push([a[i], i, j]); i = j; } return o; }
/* railings shorter than 3 m and gaps shorter than 3 m look like litter */
function smooth(a) {
  const n = 3 / STEP; let l = runs(a); l.forEach(([k, i, j], q) => { if (k == KERB && j - i < n && l[q - 1]?.[0] == RAIL && l[q + 1]?.[0] == RAIL) a.fill(RAIL, i, j); });
  for (const [k, i, j] of runs(a)) if (k == RAIL && j - i < n) a.fill(KERB, i, j);
  for (const [k, i, j] of runs(a)) if (k == KERB && j - i < 1 / STEP) a.fill(NONE, i, j); return a;
}

const nodeKey = (x, z) => round(x * 5) + ',' + round(z * 5), count = {}, tally = (k, n = 1) => count[k] = (count[k] || 0) + n;
function chains(list) { // spans of one way, end to end
  const from = new Map(), used = new Set(), out = [], id = (o, x, z) => o.c + ':' + round(o.w * 10) + ':' + nodeKey(x, z); for (const o of list) from.set(id(o, o.ax, o.az), o);
  const to = new Set(list.map(o => id(o, o.bx, o.bz))); for (const pass of [0, 1]) for (const o of list) { if (used.has(o) || !pass && to.has(id(o, o.ax, o.az))) continue; const l = []; let q = o; while (q && !used.has(q)) { used.add(q); l.push(q); q = from.get(id(q, q.bx, q.bz)); } out.push(l); } return out;
}

/* roads over water that the map does not mark as bridges, and decks that end above the ground */
function missingSpans() {
  const inRing = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z != p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
  const wet = (x, z) => { const i = tileOf(x), j = tileOf(z), t = tiles.get(i + ',' + j), a = (x + R - i * T) * 10, b = (z + R - j * T) * 10; return t.w.some(w => inRing(w[1], a, b) && !w.slice(2).some(h => inRing(h, a, b))); };
  const add = (c, half, x0, z0, y0, x1, z1, y1) => { const i = tileOf((x0 + x1) / 2), j = tileOf((z0 + z1) / 2), t = tiles.get(i + ',' + j), X = v => round((v + R - i * T) * 10), Z = v => round((v + R - j * T) * 10); t.k.push([c, round(half * 10), X(x0), Z(z0), round(y0 * 100), X(x1), Z(z1), round(y1 * 100), round(hAt((x0 + x1) / 2, (z0 + z1) / 2) * 100), 0]); };
  const decked = (x, z, y) => cover(x, z, y, null, 0) && [...G.spans.at(x, z)].some(o => { const s = along(o, x, z); return s >= -.5 && s <= o.L + .5 && abs(across(o, x, z)) < 1; }) || G.slabs.at(x, z).some(o => slabY(o, x, z) != null);
  const seen = new Set();
  for (const t of tiles.values()) for (const r of t.r) {
    if (r[3] & 2 || !isCarriageway(r[0])) continue; const ox = t.i * T - R, oz = t.j * T - R, P = [];
    for (let i = 4, s = 0; i < r.length; i += 2) { const x = r[i] / 10 + ox, z = r[i + 1] / 10 + oz, q = P.at(-1); if (q) { const L = hypot(x - q[0], z - q[1]), n = ceil(L / 2); for (let k = 1; k <= n; k++) P.push([q[0] + (x - q[0]) * k / n, q[1] + (z - q[1]) * k / n]); } else P.push([x, z]); }
    const w = P.map(p => wet(...p)); let a = w.indexOf(true); if (a < 0) continue; let b = w.lastIndexOf(true); const m = P[(a + b) >> 1]; if (b - a > 40 || tileOf(m[0]) != t.i || tileOf(m[1]) != t.j || decked(...m, hAt(...m))) continue;
    const key = nodeKey(...m); if (seen.has(key)) continue; seen.add(key); a = max(0, a - 9); b = min(P.length - 1, b + 9); let top = max(hAt(...P[a]), hAt(...P[b])); if (top - min(...P.slice(a, b + 1).map(p => hAt(...p))) < .3) continue;
    const y0 = hAt(...P[a]), y1 = hAt(...P[b]), n = b - a; for (let k = a; k < b; k += 4) { const e = min(b, k + 4), Y = i => y0 + (y1 - y0) * (i - a) / n; add(r[0], r[1] / 20 + (r[0] < 4 ? ROAD_GAP : .3), ...P[k], Y(k), ...P[e], Y(e)); } tally('bridges added over water'); if (process.env.V) console.log('  added over water', r[0], ...m.map(round));
  }
  const E = new Map(); for (const o of spans) for (const e of [0, 1]) { const k = nodeKey(e ? o.bx : o.ax, e ? o.bz : o.az), l = E.get(k); l ? l.push([o, e]) : E.set(k, [[o, e]]); }
  for (const l of E.values()) if (l.length == 1) {
    const [o, e] = l[0]; if (o.c > 4) continue; const x = e ? o.bx : o.ax, z = e ? o.bz : o.az, y = e ? o.by : o.ay, d = e ? 1 : -1, gap = y - hAt(x, z); if (gap < .12 || gap > 1.6) continue;
    const go = G.ground.at(x, z).filter(g => g.c == o.c && abs(across(g, x, z)) < .4 && along(g, x, z) > -.4 && along(g, x, z) < g.L + .4); if (!go.length) continue; let best = null; for (const g of go) for (const s of [1, -1]) { const c = (g.ux * o.ux + g.uz * o.uz) * s * d; if (c > .8 && (!best || c > best[0])) best = [c, g.ux * s, g.uz * s]; } if (!best) continue;
    const L = max(5, gap * 14), X = x + best[1] * L, Z = z + best[2] * L; if (G.spans.at(x + best[1] * 2, z + best[2] * 2).some(q => q != o && cover(x + best[1] * 2, z + best[2] * 2, y, o))) continue; add(o.c, o.on ? o.w + (o.c < 4 ? ROAD_GAP : .3) : o.w, x, z, y, X, Z, hAt(X, Z) + .01); tally('ramps added at deck ends');
  }
}

/* a road lies on its slab, never under it */
function liftOntoSlabs() {
  const up = new Map(), ends = o => [nodeKey(o.ax, o.az), nodeKey(o.bx, o.bz)], level = (k, y) => k + ':' + round(y / 3), raise = (k, d) => up.set(k, max(up.get(k) || 0, d));
  for (const o of spans) if (isCarriageway(o.c)) { const [a, b] = ends(o); for (const e of [0, .25, .5, .75, 1]) for (const v of [-1, 0, 1]) { const s = o.L * e, w = o.road * .95 * v, x = o.ax + o.ux * s - o.uz * w, z = o.az + o.uz * s + o.ux * w, y = spanY(o, s); for (const m of G.slabs.at(x, z)) { const h = slabY(m, x, z), d = h + .05 - y; if (h == null || d < .02 || d > .55) continue; if (e < 1) raise(level(a, o.ay), d); if (e > 0) raise(level(b, o.by), d); } } }
  for (const o of spans) { const [a, b] = ends(o), p = up.get(level(a, o.ay)) || 0, q = up.get(level(b, o.by)) || 0; if (p || q) { o.q[4] += round(p * 100); o.q[7] += round(q * 100); tally('spans lifted onto the slab'); } }
  for (const t of tiles.values()) for (const q of t.rt || []) for (const e of [1, 4]) { const d = up.get(level(nodeKey(q[e] / 10 + t.i * T - R, q[e + 1] / 10 + t.j * T - R), q[e + 2] / 100)); if (d) q[e + 2] += round(d * 100); }
  if (process.env.V) { const l = [...up.values()].sort((a, b) => a - b); console.log('lifts', l.length, 'median', l[l.length >> 1], '90%', l[floor(l.length * .9)], 'max', l.at(-1)); }
}

function deckEdges() {
  for (const l of chains(spans.filter(o => !o.on))) for (const side of [-1, 1]) {
    const cells = [], at = []; l.forEach((o, k) => { const off = o.w - .14, n = max(1, round(o.L / STEP)); at.push([cells.length, n]); for (let i = 0; i < n; i++) { const s = (i + .5) / n * o.L, nx = -o.uz * side, nz = o.ux * side; cells.push(edgeKind(o.ax + o.ux * s + nx * off, o.az + o.uz * s + nz * off, spanY(o, s), nx, nz, o)); } }); smooth(cells);
    l.forEach((o, k) => { const [b, n] = at[k], e = o.e ||= []; for (const [kind, i, j] of runs(cells.slice(b, b + n))) if (kind) e.push(side, kind, round(i / n * o.L * 10), round(j / n * o.L * 10)); else tally('metres of deck railing removed', (j - i) * STEP); });
  }
  for (const o of spans) { o.q.length = 10; o.q[9] = o.on ? 1 : 0; if (o.e) o.q[10] = o.e; }
  for (const o of slabs) {
    const e = []; if (!o.own) for (const side of [0, 1]) { const n = max(1, round(o.L / STEP)), cells = []; for (let i = 0; i < n; i++) { const t = (i + .5) / n, nx = o.n[0] + (o.n[2] - o.n[0]) * t, nz = o.n[1] + (o.n[3] - o.n[1]) * t, b = side ? o.r : o.l, v = b[0] + (b[1] - b[0]) * t + (side ? -.2 : .2), sg = side ? 1 : -1; cells.push(edgeKind(o.ax + (o.bx - o.ax) * t + nx * v, o.az + (o.bz - o.az) * t + nz * v, o.ay + (o.by - o.ay) * t, nx * sg, nz * sg, o) == RAIL ? 1 : 0); } for (const [k, i, j] of runs(cells)) if (k) e.push(side, round(i / n * 1000), round(j / n * 1000)); else tally('metres of slab railing removed', (j - i) * STEP); }
    (o.t.me ||= []).push(e);
  }
}

/* lane lines stop where another carriageway or a zebra crosses */
const crossings = new Grid();
/* way: r[3] of the road, with its lanes; offsets from the axis to the right of its direction */
function lanes(way, half) { const f = way >> 2 & 7, b = way >> 5 & 7, n = f + b, w = half * 2; return way & 256 && n > 1 ? Array.from({ length: n - 1 }, (_, i) => [i + 1 != b ? 1 : n > 3 ? 2 : 0, -half + w * (i + 1) / n]) : []; }
function interrupted(x, z, y, ux, uz, off) { // off: distance of this line from the middle of its own road
  const hit = (o, half) => { const s = along(o, x, z), v = abs(across(o, x, z)); return s >= 0 && s <= o.L && v < half + .3 && !(abs(o.ux * uz - o.uz * ux) < .06 && abs(v - abs(off)) < .4); };
  for (const o of G.spans.at(x, z)) if (o.c < 4 && abs(spanY(o, along(o, x, z)) - y) < SAME_LEVEL && hit(o, o.road)) return true;
  if (abs(hAt(x, z) - y) < SAME_LEVEL) { for (const o of G.ground.at(x, z)) if (o.c < 4 && hit(o, o.w)) return true; for (const o of crossings.at(x, z)) if (hypot(x - o.ax, z - o.az) < 3) return true; } return false;
}
/* ends a run on a full dash; lengths as in DASH in tile.js */
const wholeDashes = (n, style) => { const [dash, gap] = style ? [3, 6] : [4, 5]; return max(dash, floor((n + gap) / (dash + gap)) * (dash + gap) - gap); };
const wayAt = new Map();
function markings() {
  for (const t of tiles.values()) for (const e of t.x) { const x = e[0] / 10 + t.i * T - R, z = e[1] / 10 + t.j * T - R; crossings.add({ ax: x, az: z, bx: x, bz: z }, 3); }
  const visible = (pts, off, ux, uz) => { const cells = pts.map(p => interrupted(p[0], p[1], p[2], ux(p), uz(p), off) ? 0 : 1); return runs(cells).filter(r => r[0]); };
  for (const t of tiles.values()) {
    const ox = t.i * T - R, oz = t.j * T - R; t.y = [];
    for (const r of t.r) {
      const way = r[3]; if (r[0] > 3) continue; if (r[3] & 2) { for (let i = 4; i < r.length; i += 2) wayAt.set(nodeKey(r[i] / 10 + ox, r[i + 1] / 10 + oz) + ':' + r[0], way); continue; } for (let i = 4; i < r.length; i += 2) wayAt.set(nodeKey(r[i] / 10 + ox, r[i + 1] / 10 + oz) + ':' + r[0], way);
      for (const [style, off] of lanes(way, r[1] / 20)) {
        const P = []; for (let i = 4; i < r.length; i += 2) { const a = [r[max(4, i - 2)], r[max(5, i - 1)]], b = i + 3 < r.length ? [r[i + 2], r[i + 3]] : [r[i], r[i + 1]], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (r[i] - (b[1] - a[1]) / L * off * 10) / 10 + ox, z = (r[i + 1] + (b[0] - a[0]) / L * off * 10) / 10 + oz, q = P.at(-1); if (q) { const D = hypot(x - q[0], z - q[1]), n = max(1, round(D)), ux = (x - q[0]) / (D || 1), uz = (z - q[1]) / (D || 1); q[3] ??= ux; q[4] ??= uz; for (let k = 1; k <= n; k++) { const X = q[0] + (x - q[0]) * k / n, Z = q[1] + (z - q[1]) * k / n; P.push([X, Z, hAt(X, Z), ux, uz, k == n]); } } else P.push([x, z, hAt(x, z), null, null, true]); }
        for (const [, i, e] of visible(P, off, p => p[3], p => p[4])) if (e - i >= 5) { const j = style == 2 ? e : min(e, i + wholeDashes(e - i, style) + 1); const l = [style]; for (let k = i; k < j; k++) if (k == i || k == j - 1 || P[k][5]) l.push(round((P[k][0] - ox) * 10), round((P[k][1] - oz) * 10)); t.y.push(l); }
      }
    }
  }
  for (const t of tiles.values()) t.y.push(...taperLines(t, hAt));
  for (const l of chains(spans.filter(o => o.c < 4))) {
    let phase = 0; const votes = l.map(o => wayAt.get(nodeKey(o.ax, o.az) + ':' + o.c) ?? wayAt.get(nodeKey(o.bx, o.bz) + ':' + o.c)).filter(v => v != null);
    // spans are cut every 11 m, so only some of their ends are nodes of the way
    const way = votes.length ? votes[0] : null;
    for (const o of l) { const m = []; const own = way ?? wayUnder(o); for (const [style, off] of lanes(own, o.road)) { const n = max(1, round(o.L)), P = Array.from({ length: n + 1 }, (_, i) => { const s = i / n * o.L; return [o.ax + o.ux * s - o.uz * off, o.az + o.uz * s + o.ux * off, spanY(o, s)]; }); for (const [, i, j] of visible(P, off, () => o.ux, () => o.uz)) if (j - i > 1) m.push(style, round(off * 10), round(i / n * o.L * 10), round((j - 1) / n * o.L * 10)); } o.q[10] ||= []; if (m.length) o.q[11] = [round(phase * 10) % 900, ...m]; phase += o.L; }
  }
}
function wayUnder(o) { const x = (o.ax + o.bx) / 2, z = (o.az + o.bz) / 2, i = tileOf(x), j = tileOf(z), t = tiles.get(i + ',' + j), X = (x + R - i * T) * 10, Z = (z + R - j * T) * 10; let b = [30, 0]; for (const r of t.r) if (r[0] == o.c) for (let k = 6; k < r.length; k += 2) { const dx = r[k] - r[k - 2], dz = r[k + 1] - r[k - 1], s = min(1, max(0, ((X - r[k - 2]) * dx + (Z - r[k - 1]) * dz) / (dx * dx + dz * dz || 1))), d = hypot(X - r[k - 2] - dx * s, Z - r[k - 1] - dz * s); if (d < b[0]) b = [d, r[3]]; } return b[1]; }

/* inside the carriageway of any road at height y; m: how deep */
function onRoad(x, z, y, m = 0, maxC = 3) {
  for (const o of G.spans.at(x, z)) { const s = along(o, x, z); if (o.c <= maxC && s >= 0 && s <= o.L && abs(across(o, x, z)) < o.road - m && abs(spanY(o, s) - y) < SAME_LEVEL) return true; }
  if (abs(hAt(x, z) - y) < SAME_LEVEL) for (const o of G.ground.at(x, z)) { const s = along(o, x, z); if (o.c <= maxC && s >= -.2 && s <= o.L + .2 && abs(across(o, x, z)) < o.w - m) return true; } return false;
}
function objects() {
  const lights = []; const names = { o: 'lamps', s: 'traffic lights', u: 'stops', c: 'parked cars', p: 'street furniture', z: 'details' };
  for (const t of tiles.values()) {
    const ox = t.i * T - R, oz = t.j * T - R, D = new Map(); for (let i = 0; i < (t.d || []).length; i += 3) D.set(t.d[i] + ',' + t.d[i + 1], t.d[i + 2] / 100);
    for (const key of ['o', 'u', 'c', 'p', 'z', 's']) {
      const a = key == 'p' || key == 'z' ? 1 : 0, out = [];
      for (const e of t[key] || []) {
        const x = e[a] / 10 + ox, z = e[a + 1] / 10 + oz, dy = D.get(e[a] + ',' + e[a + 1]), y = dy ?? hAt(x, z);
        if (key == 's') {
          const crowded = (X, Z) => lights.some(q => abs(q[0] - X) < 2.2 && abs(q[1] - Z) < 2.2), fine = (X, Z) => !onRoad(X, Z, y, -.4) && !crowded(X, Z), ux = Math.sin(e[2] / 100), uz = Math.cos(e[2] / 100); let put = null;
          for (let d = 0; d <= 14 && !put; d++) for (const s of d ? [1, -1] : [1]) if (!put && fine(x + ux * d * s, z + uz * d * s)) put = [x + ux * d * s, z + uz * d * s, d];
          if (!put) { tally('traffic lights removed'); continue; } if (put[2]) { tally('traffic lights moved off the road'); e[0] = round((put[0] - ox) * 10); e[1] = round((put[1] - oz) * 10); if (dy != null) t.d.push(e[0], e[1], round(dy * 100)); }
          lights.push(put); out.push(e); continue;
        }
        if (key == 'p' && (e[0] == 2 || e[0] > 3) || !onRoad(x, z, y, key == 'c' ? .5 : .1)) out.push(e); else tally(names[key] + ' removed from the road');
      }
      if (t[key]) t[key] = out;
    }
    const tr = []; for (let i = 0; i < t.t.length; i += 2) { const x = t.t[i] + ox, z = t.t[i + 1] + oz; if (onRoad(x, z, hAt(x, z), -.4)) tally('trees removed from the road'); else tr.push(t.t[i], t.t[i + 1]); } t.t = tr;
  }
}

function fences() {
  for (const t of tiles.values()) {
    const ox = t.i * T - R, oz = t.j * T - R, out = [];
    for (const f of t.f) {
      const P = []; for (let i = 2; i < f.length; i += 2) { const x = f[i], z = f[i + 1], q = P.at(-1); if (q) { const L = hypot(x - q[0], z - q[1]), n = max(1, round(L / 5)); for (let k = 1; k <= n; k++) P.push([q[0] + (x - q[0]) * k / n, q[1] + (z - q[1]) * k / n, k == n, (x - q[0]) / (L || 1), (z - q[1]) / (L || 1)]); } else P.push([x, z, true]); } if (P[1]) P[0].push(P[1][3], P[1][4]);
      const cells = P.map(([a, b, , ux, uz]) => { const x = a / 10 + ox, z = b / 10 + oz, y = hAt(x, z); if (onRoad(x, z, y, 0, 4)) return 0; if (f[0] == 2) return 1; for (const o of G.ground.at(x, z)) { const s = along(o, x, z), v = abs(across(o, x, z)); if (s < -.2 || s > o.L + .2) continue; if (o.c > 7 && v < 1.5 && abs(o.ux * uz - o.uz * ux) > .4 || o.c > 4 && o.c < 8 && v < o.w + .25 && abs(o.ux * uz - o.uz * ux) > .5) return 0; } return 1; });
      if (cells.every(v => v)) { out.push(f); continue; } tally('fences opened at roads and paths');
      for (const [k, i, j] of runs(cells)) if (k && j - i > 3) { const l = [f[0], f[1]]; for (let q = i; q < j; q++) if (q == i || q == j - 1 || P[q][2]) l.push(round(P[q][0]), round(P[q][1])); out.push(l); }
    }
    t.f = out;
  }
}

index(); missingSpans(); index(); liftOntoSlabs(); index(); for (const t of tiles.values()) if (t.m) t.me = [];
deckEdges(); markings(); objects(); fences();
console.log(Object.entries(count).map(([k, v]) => k + ': ' + round(v)).join('\n'));
if (!CHECK) for (const f in files) fs.writeFileSync(dir + '/' + f, '[\n' + files[f].map(t => JSON.stringify(t)).join(',\n') + '\n]\n');
