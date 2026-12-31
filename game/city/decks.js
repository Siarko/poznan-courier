/* Bridges and everything that lies above the ground: { id, kind: 'bridge', name, style: a number from the map or a key of bridge-styles.js, foot, rail, model: key of SITES, pylon: [x, z, y], deck: [[x, z, height, left edge, right edge, direction to the right x, z], …],
   path: [{ x, z, y: height, w: width, skew: angle by which the cross-section is turned, radians }, …] of a bridge shaped by hand, whose deck is made from it }.
   The edges are metres to the right of the point, so the left one is negative. An edit of a bridge of the map carries `was` with the whole deck. No three.js here: the worker uses it too. */
import { lanesOf } from './markings.js'; import { lineOf, smooth as eased } from './tunnels.js'; import { spanStyle, spanCount } from './bridge-styles.js';
const { min, max, abs, hypot, floor, ceil, round } = Math, T = 500, R = 9000, NT = 36, SAME = 1.3, STEP = .5, TOP = .05, NONE = 0, KERB = 1, RAIL = 2; // heights closer than SAME are one level; metres of a step along an edge; a row keeps the deck this much higher than it is drawn
/* a street or a bridge as it was on the map and as it is now, null when it is not there */
export const before = e => e.kind ? null : e.was, after = e => e.gone ? null : e.kind ? e : { ...e.was, ...e.set };
export const isBridge = e => e.kind == 'bridge' || !!e.was?.deck;
export const spanGap = c => c < 4 ? .6 : .3; // a free span is wider than its road on each side
export function checkBridge(e) { for (const q of [before(e), after(e)]) if (q && (!Array.isArray(q.deck) || q.deck.length < 2 || q.deck.some(p => p.length != 7 || !p.every(Number.isFinite) || p[4] <= p[3]))) throw new Error('damaged bridge ' + e.id); for (const q of [before(e), after(e)]) if (q?.path && (!Array.isArray(q.path) || q.path.length < 2 || q.path.some(p => ![p.x, p.z, p.y, p.w, p.skew ?? 0].every(Number.isFinite) || !(p.w > 0)))) throw new Error('damaged bridge ' + e.id); }
const sums = xy => { const s = [0]; for (let i = 1; i < xy.length; i++) s.push(s[i - 1] + hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1])); return s; }, PIECE = 6; // metres of a part of a deck
/* the deck of a path, and the metres of its points from the start */
function laid(path) {
  const { xy, at } = lineOf(path), s = sums(xy), U = at.map(i => s[i]), Y = eased(U, path.map(p => p.y)), W = eased(U, path.map(p => p.w)), Q = eased(U, path.map(p => p.skew || 0)), deck = [], station = u => { let i = 1; while (i < s.length - 1 && s[i] < u) i++; const [a, b] = [xy[i - 1], xy[i]], t = (u - s[i - 1]) / (s[i] - s[i - 1] || 1), p = xy[max(0, i - 2)], q = xy[min(xy.length - 1, i + 1)], l = hypot(q[0] - p[0], q[1] - p[1]) || 1, dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, k = Q(u), c = Math.cos(k), n = Math.sin(k), w = W(u) / 2 / c; deck.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Y(u), -w, w, -dz * c - dx * n, dx * c - dz * n]); };
  for (let i = 0; i + 1 < U.length; i++) { const n = max(1, ceil((U[i + 1] - U[i]) / PIECE - .01)); for (let k = 0; k < n; k++) station(U[i] + (U[i + 1] - U[i]) * k / n); } station(U.at(-1)); return { deck, U };
}
export const deckOf = path => laid(path).deck;
/* the path of a bridge of the map, one point for each of its deck */
export function pathOfBridge(b) { if (b.path) return b.path; const mid = b.deck.map(p => { const m = (p[3] + p[4]) / 2; return [p[0] + p[5] * m, p[1] + p[6] * m]; }), n = mid.length; return b.deck.map((p, i) => { const a = mid[max(0, i - 1)], c = mid[min(n - 1, i + 1)], l = hypot(c[0] - a[0], c[1] - a[1]) || 1, dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, skew = Math.atan2(-(p[5] * dx + p[6] * dz), -p[5] * dz + p[6] * dx); return { x: mid[i][0], z: mid[i][1], y: p[2], w: (p[4] - p[3]) * Math.cos(skew), ...(abs(skew) > .005 && { skew }) }; }); }
/* where a point on the first bridge is after its points moved: [x, z, height] */
export function carriedBy(was, now, x, z) {
  const a = laid(was.path || pathOfBridge(was)), b = laid(now.path), place = deck => { const s = sums(deck); let best = 1e9, r = null; for (let i = 1; i < deck.length; i++) { const p = deck[i - 1], q = deck[i], dx = q[0] - p[0], dz = q[1] - p[1], L = hypot(dx, dz) || 1, t = ((x - p[0]) * dx + (z - p[1]) * dz) / L / L, k = min(i == deck.length - 1 ? 1e9 : 1, max(i == 1 ? -1e9 : 0, t)), d = hypot(x - p[0] - dx * k, z - p[1] - dz * k); if (d < best) { best = d; r = [s[i - 1] + k * L, ((z - p[1]) * dx - (x - p[0]) * dz) / L]; } } return r; }, [u, v] = place(a.deck);
  let i = 0; while (i < a.U.length - 2 && u > a.U[i + 1]) i++; const same = a.U.length == b.U.length, to = same ? b.U[i] + (u - a.U[i]) * (b.U[i + 1] - b.U[i]) / (a.U[i + 1] - a.U[i] || 1) : u / a.U.at(-1) * b.U.at(-1), s = sums(b.deck); let k = 1; while (k < s.length - 1 && s[k] < to) k++; const p = b.deck[k - 1], q = b.deck[k], L = s[k] - s[k - 1] || 1, t = (to - s[k - 1]) / L, dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L; return [p[0] + dx * (to - s[k - 1]) - dz * v, p[1] + dz * (to - s[k - 1]) + dx * v, p[2] + (q[2] - p[2]) * min(1, max(0, t))];
}

const line = o => { o.L = hypot(o.bx - o.ax, o.bz - o.az) || 1e-3; o.ux = (o.bx - o.ax) / o.L; o.uz = (o.bz - o.az) / o.L; return o; }, along = (o, x, z) => (x - o.ax) * o.ux + (z - o.az) * o.uz, across = (o, x, z) => (z - o.az) * o.ux - (x - o.ax) * o.uz;
export const spanY = (o, s) => o.ay + (o.by - o.ay) * min(1, max(0, s / o.L));
const built = new WeakMap();
/* parts of a deck between two of its points, with the heights at which it is drawn */
export function slabsOf(b) { let l = built.get(b); if (l) return l; let s = 0; l = b.deck.slice(1).map((q, i) => { const p = b.deck[i], o = line({ ax: p[0], az: p[1], ay: p[2] - TOP, bx: q[0], bz: q[1], by: q[2] - TOP, l: [p[3], q[3]], r: [p[4], q[4]], n: [p[5], p[6], q[5], q[6]], own: !!b.model, foot: !!b.foot, bridge: b, i, s }); s += o.L; return o; }); built.set(b, l); return l; }
/* height of a deck at a point, or null; its cross-sections are not square to the axis, so the place is solved on them */
export function slabY(o, x, z, inset = 0) {
  let t = along(o, x, z) / o.L, v = 0; for (let i = 0; i < 4; i++) { const nx = o.n[0] + (o.n[2] - o.n[0]) * t, nz = o.n[1] + (o.n[3] - o.n[1]) * t; v = (x - o.ax - (o.bx - o.ax) * t) * nx + (z - o.az - (o.bz - o.az) * t) * nz; t += along(o, x - nx * v, z - nz * v) / o.L - t; }
  if (!(t > -.001 && t < 1.001)) return null; return v < o.l[0] + (o.l[1] - o.l[0]) * t + inset || v > o.r[0] + (o.r[1] - o.r[0]) * t - inset ? null : o.ay + (o.by - o.ay) * t;
}
/* height of the surface of a bridge at a point of the map, or null */
export function deckAt(b, x, z, inset = 0) { for (const o of slabsOf(b)) { const y = slabY(o, x, z, inset); if (y != null) return y; } return null; }
/* the same for a point of a street that ends just behind the bridge */
export function deckBy(b, x, z) { const y = deckAt(b, x, z, -.8); if (y != null) return y; const m = b.deck[b.deck.length >> 1], L = hypot(m[0] - x, m[1] - z); return L < 5 ? null : deckAt(b, x + (m[0] - x) * 2.5 / L, z + (m[1] - z) * 2.5 / L, -.8); }
export const lengthOf = b => { const o = slabsOf(b).at(-1); return o.s + o.L; };
export const borderOf = b => { const side = k => b.deck.map(p => [p[0] + p[5] * p[k], p[1] + p[6] * p[k], p[2]]); return [...side(4), ...side(3).reverse()]; };
/* how a whole bridge was moved: the angle by which it turned (radians, clockwise), its first point before and after */
export const turnOf = (was, now) => { const dir = b => { const p = b.deck[0], q = b.deck.at(-1); return Math.atan2(q[1] - p[1], q[0] - p[0]); }; return { a: dir(now) - dir(was), from: was.deck[0], to: now.deck[0] }; };
const touched = new WeakMap(); export function tilesOfBridge(e) { let l = touched.get(e); if (l) return l; const s = new Set(); for (const b of [before(e), after(e)]) if (b?.deck) for (const o of slabsOf(b)) { const w = max(...o.l.map(abs), ...o.r.map(abs)) + 20, at = v => min(NT - 1, max(0, floor((v + R) / T))); for (let i = at(min(o.ax, o.bx) - w); i <= at(max(o.ax, o.bx) + w); i++) for (let j = at(min(o.az, o.bz) - w); j <= at(max(o.az, o.bz) + w); j++) s.add(i + '_' + j); } touched.set(e, l = [...s]); return l; }

/* ---- rows of tiles as spans and slabs in metres ---- */
const readSpan = (q, D, ox, oz) => line({ q, D, c: q[0], w: q[1] / 10, road: q[1] / 10 - (q[9] ? 0 : spanGap(q[0])), ax: q[2] / 10 + ox, az: q[3] / 10 + oz, ay: q[4] / 100, bx: q[5] / 10 + ox, bz: q[6] / 10 + oz, by: q[7] / 100, on: !!q[9] });
const readSlab = (q, D, ox, oz) => line({ q, D, ax: q[2] / 10 + ox, az: q[3] / 10 + oz, ay: q[4] / 100 - TOP, bx: q[5] / 10 + ox, bz: q[6] / 10 + oz, by: q[7] / 100 - TOP, l: [q[8] / 10, q[10] / 10], r: [q[9] / 10, q[11] / 10], n: q.slice(12, 16).map(v => v / 1000), own: q[0] > 7, foot: !!(q[1] & 8) });
class Grid {
  constructor() { this.m = new Map(); }
  add(o, pad) { for (let i = floor((min(o.ax, o.bx) - pad) / 20); i <= floor((max(o.ax, o.bx) + pad) / 20); i++) for (let j = floor((min(o.az, o.bz) - pad) / 20); j <= floor((max(o.az, o.bz) + pad) / 20); j++) { const k = i * 4096 + j, l = this.m.get(k); l ? l.push(o) : this.m.set(k, [o]); } }
  at(x, z) { return this.m.get(floor(x / 20) * 4096 + floor(z / 20)) || []; }
}
const reachOf = o => o.l ? max(...o.l.map(abs), ...o.r.map(abs)) : o.w, isWay = c => c < 5 || c > 7;
/* what lies above the ground on a tile and just around it. near: rows of the tiles around; H: height of the ground, only inside the tile */
export function layers(D, near, H) {
  const spans = [], slabs = []; for (const t of [D, ...near]) { const ox = t.i * T - R, oz = t.j * T - R; (t.k || []).forEach((q, n) => { const o = readSpan(q, t, ox, oz); o.n = n; spans.push(o); }); (t.m || []).forEach((q, n) => { const o = readSlab(q, t, ox, oz); o.edges = t.me?.[n]; slabs.push(o); }); }
  const x0 = D.i * T - R, z0 = D.j * T - R, ground = (x, z) => H(min(x0 + T - .01, max(x0, x)), min(z0 + T - .01, max(z0, z))), inside = (x, z) => x >= x0 && z >= z0 && x < x0 + T && z < z0 + T, here = o => inside((o.ax + o.bx) / 2, (o.az + o.bz) / 2);
  return { spans, slabs, ground, inside, here };
}
const same = (o, p, q, room) => hypot(o.ax - p[0], o.az - p[1]) < room && hypot(o.bx - q[0], o.bz - q[1]) < room;
/* is this row a part of the bridge */
export const partOf = (o, b) => slabsOf(b).some(s => abs(s.ay - o.ay) < .1 && same(o, [s.ax, s.az], [s.bx, s.bz], .15));
/* does a span lie on the line of a street? distance: from a point to that line; spans added at the ends of bridges lie less exactly */
export function spanOf(o, c, distance) { if (o.c != c) return false; const a = distance(o.ax, o.az), b = distance(o.bx, o.bz); if (min(a, b) > .3) return false; const m = distance((o.ax + o.bx) / 2, (o.az + o.bz) / 2); return max(a, b, m) < .3 || max(a, b, m) < 1.2 && o.L < 30; }
/* the deck at a point nearest to a height, not farther than `room` from it */
export function deckUnder(slabs, x, z, y, room = 2.4) { let best = null, d = room; for (const o of slabs) { const h = slabY(o, x, z); if (h != null && abs(h - y) < d) { d = abs(h - y); best = h; } } return best; }

/* ---- heights of a street ---- */
/* points: { y: height, null = on the ground; g: height of the ground there, remembered for tiles that do not see it; deck: id of the bridge it lies on }; s: metres of the points along the line.
   Returns the height at a place along the line, null where the street just follows the ground, or null when it does so everywhere. Its `carried` tells whether the last place asked for is between two points on one bridge */
export function risesOf(points, s, H) {
  if (points.every(p => p.y == null)) return null; const n = points.length, y = points.map(p => p.y ?? p.g ?? H(p.x, p.z)), free = i => points[i].y == null && points[i + 1].y == null, k = []; for (let i = 0; i + 1 < n; i++) k.push((y[i + 1] - y[i]) / (s[i + 1] - s[i] || 1));
  const m = y.map((_, i) => { const a = i && !free(i - 1) ? k[i - 1] : null, b = i + 1 < n && !free(i) ? k[i] : null; if (a == null || b == null) return a ?? b ?? 0; return a * b <= 0 ? 0 : 2 * a * b / (a + b); });
  const high = v => { let i = 0; while (i < n - 2 && s[i + 1] < v) i++; if (free(i)) return null; high.carried = !!points[i].deck && points[i].deck == points[i + 1].deck; const L = s[i + 1] - s[i] || 1, t = min(1, max(0, (v - s[i]) / L)), u = t * t, w = u * t; return (2 * w - 3 * u + 1) * y[i] + (w - 2 * u + t) * L * m[i] + (3 * u - 2 * w) * y[i + 1] + (w - u) * L * m[i + 1]; }; return high;
}
/* the surface of a street with these heights at a place */
export function levelIn(A, high, x, z) { const y = high?.(x, z), g = A.ground(x, z); if (y == null) return g; const d = deckUnder(A.slabs, x, z, y, high.carried ? 15 : undefined); return d != null ? d + TOP : max(y, g + .02); }
const LIFT = .06, STATION = 6, DEEP = 3; // a street higher above the ground than LIFT gets a slab; metres between its heights; up to DEEP metres it stands on walls
/* cuts a line with heights into parts on the ground and spans: { ground: [line, …], spans: […] }; high(x, z): height or null */
export function layLine({ c, w, xy, flags = 0, lines, of, kind }, high, A) {
  const P = [], ground = [], spans = []; let run = null, last = null, along_ = 0;
  for (let i = 0; i < xy.length; i++) { const a = xy[i - 1], b = xy[i]; if (a) { const n = ceil(hypot(b[0] - a[0], b[1] - a[1]) / STATION); for (let k = 1; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } P.push(b); }
  for (const p of P) { let y = high(p[0], p[1]), on = false; if (y != null) { const d = deckUnder(A.slabs, p[0], p[1], y, high.carried ? 15 : undefined); if (d != null) { y = d + TOP; on = true; } else if (A.inside(p[0], p[1])) y = max(y, A.ground(p[0], p[1]) + .02); } const q = { x: p[0], z: p[1], y, on, g: A.ground(p[0], p[1]) };
    if (last) { const L = hypot(q.x - last.x, q.z - last.z); if (L > .05) { const up = last.y != null && q.y != null && (last.on || q.on || max(last.y - last.g, q.y - q.g) > LIFT);
      if (up) { const on = (last.on || max(0, last.y - last.g) < .5) && (q.on || max(0, q.y - q.g) < .5) && (last.on || q.on) && deckUnder(A.slabs, (last.x + q.x) / 2, (last.z + q.z) / 2, (last.y + q.y) / 2) != null, o = line({ c, on, road: w / 2, w: w / 2 + (on ? 0 : spanGap(c)), ax: last.x, az: last.z, ay: last.y, bx: q.x, bz: q.z, by: q.y, flags, lines, of, kind, fresh: true, phase: along_, n: spans.length % 4 == 2 ? 1 : 0 }), gap = max(last.y - last.g, q.y - q.g); if (!on && gap < DEEP) o.deep = max(1, gap + .6); spans.push(o); run = null; }
      else { if (!run) ground.push(run = [[last.x, last.z]]); run.push([q.x, q.z]); } along_ += L; } else continue; } last = q; }
  return { ground, spans };
}

/* ---- kerbs, railings and lane lines, as map/junctions.mjs makes them ---- */
function runs(a) { const o = []; for (let i = 0; i < a.length;) { let j = i; while (j < a.length && a[j] == a[i]) j++; o.push([a[i], i, j]); i = j; } return o; }
/* railings and gaps shorter than 3 m look like litter */
function smooth(a) { const n = 3 / STEP, l = runs(a); l.forEach(([k, i, j], q) => { if (k == KERB && j - i < n && l[q - 1]?.[0] == RAIL && l[q + 1]?.[0] == RAIL) a.fill(RAIL, i, j); }); for (const [k, i, j] of runs(a)) if (k == RAIL && j - i < n) a.fill(KERB, i, j); for (const [k, i, j] of runs(a)) if (k == KERB && j - i < 1 / STEP) a.fill(NONE, i, j); return a; }
/* rows: streets on the ground, as in `r`; changed(o): is something new or gone next to this one. Fills `edges` of the spans and slabs there, and `marks` of new spans */
export function finishEdges(A, rows, D, changed) {
  const G = { spans: new Grid(), slabs: new Grid(), ground: new Grid() }, ox = D.i * T - R, oz = D.j * T - R; for (const o of A.spans) G.spans.add(o, o.w + 1); for (const o of A.slabs) G.slabs.add(o, reachOf(o) + 2);
  for (const r of rows) if (!(r[3] & 2)) for (let i = 6; i < r.length; i += 2) { const o = line({ c: r[0], w: r[1] / 20, ax: r[i - 2] / 10 + ox, az: r[i - 1] / 10 + oz, bx: r[i] / 10 + ox, bz: r[i + 1] / 10 + oz }); if (o.L >= .05) G.ground.add(o, o.w + 2); }
  /* what a wheel or a foot meets behind the edge: way = traffic or another deck, path = a pavement */
  function cover(x, z, y, self) {
    let path = false; for (const o of G.spans.at(x, z)) { if (o == self) continue; const s = along(o, x, z), v = abs(across(o, x, z)); if (s < 0 || s > o.L || v > o.w - .35 || abs(spanY(o, s) - y) > SAME) continue; if (isWay(o.c)) return 'way'; path = true; }
    for (const o of G.slabs.at(x, z)) if (o != self) { const h = slabY(o, x, z, .35); if (h != null && abs(h - y) < SAME) return 'way'; } const near = abs(A.ground(x, z) - y); if (near < SAME) for (const o of G.ground.at(x, z)) { const s = along(o, x, z), v = abs(across(o, x, z)); if (s < -.3 || s > o.L + .3) continue; if (isWay(o.c)) { if (v < o.w - .05) return 'way'; } else if (v < o.w + .3 && near < .8) path = true; } return path ? 'path' : null;
  }
  function drop(x, z, y, self) { let h = A.ground(x, z); for (const o of G.spans.at(x, z)) { if (o == self) continue; const s = along(o, x, z); if (s < -.3 || s > o.L + .3 || abs(across(o, x, z)) > o.w) continue; const q = spanY(o, s); if (q < y + .7 && q > h) h = q; } for (const o of G.slabs.at(x, z)) if (o != self) { const q = slabY(o, x, z); if (q != null && q < y + .7 && q > h) h = q; } return y - h; }
  const kind = (x, z, y, nx, nz, self) => { const c = cover(x, z, y, self); if (c == 'way') return NONE; const d = max(drop(x + nx * .9, z + nz * .9, y, self), drop(x + nx * 1.8, z + nz * 1.8, y, self)); return c == 'path' || d < .7 ? KERB : RAIL; };
  const list = A.spans.filter(o => !o.on && (o.fresh || changed(o))), key = (o, x, z) => o.c + ':' + round(o.w * 10) + ':' + round(x * 5) + ',' + round(z * 5), from = new Map(list.map(o => [key(o, o.ax, o.az), o])), ends = new Set(list.map(o => key(o, o.bx, o.bz))), used = new Set(), chains = [];
  for (const pass of [0, 1]) for (const o of list) { if (used.has(o) || !pass && ends.has(key(o, o.ax, o.az))) continue; const l = []; let q = o; while (q && !used.has(q)) { used.add(q); l.push(q); q = from.get(key(q, q.bx, q.bz)); } chains.push(l); }
  for (const l of chains) { const made = new Map(l.map(o => [o, []])); for (const side of [-1, 1]) {
    const cells = [], at = []; for (const o of l) { const off = o.w - .14, n = max(1, round(o.L / STEP)), nx = -o.uz * side, nz = o.ux * side; at.push([cells.length, n]); for (let i = 0; i < n; i++) { const s = (i + .5) / n * o.L; cells.push(kind(o.ax + o.ux * s + nx * off, o.az + o.uz * s + nz * off, spanY(o, s), nx, nz, o)); } } smooth(cells);
    l.forEach((o, k) => { const [b, n] = at[k]; for (const [what, i, j] of runs(cells.slice(b, b + n))) if (what) made.get(o).push(side, what, round(i / n * o.L * 10), round(j / n * o.L * 10)); });
  } for (const [o, e] of made) o.edges = e; }
  for (const o of A.slabs) if (!o.own && (o.fresh || changed(o))) { const e = []; for (const side of [0, 1]) { const n = max(1, round(o.L / STEP)), cells = []; for (let i = 0; i < n; i++) { const t = (i + .5) / n, nx = o.n[0] + (o.n[2] - o.n[0]) * t, nz = o.n[1] + (o.n[3] - o.n[1]) * t, b = side ? o.r : o.l, v = b[0] + (b[1] - b[0]) * t + (side ? -.2 : .2), g = side ? 1 : -1; cells.push(kind(o.ax + (o.bx - o.ax) * t + nx * v, o.az + (o.bz - o.az) * t + nz * v, o.ay + (o.by - o.ay) * t, nx * g, nz * g, o) == RAIL ? 1 : 0); } for (const [k, i, j] of runs(cells)) if (k) e.push(side, round(i / n * 1000), round(j / n * 1000)); } o.edges = e; }
  for (const o of A.spans) if (o.fresh && (o.lines || o.flags & 256)) { const m = []; for (const [style, off] of o.lines || lanesOf(o.flags, o.road)) { const n = max(1, round(o.L)), cells = []; for (let i = 0; i < n; i++) { const s = (i + .5) / n * o.L, x = o.ax + o.ux * s - o.uz * off, z = o.az + o.uz * s + o.ux * off, y = spanY(o, s), hit = (q, half) => { const u = along(q, x, z), v = abs(across(q, x, z)); return u >= 0 && u <= q.L && v < half + .3 && !(abs(q.ux * o.uz - q.uz * o.ux) < .06 && abs(v - abs(off)) < .4); }; cells.push(!(G.spans.at(x, z).some(q => q != o && q.c < 4 && abs(spanY(q, along(q, x, z)) - y) < SAME && hit(q, q.road)) || abs(A.ground(x, z) - y) < SAME && G.ground.at(x, z).some(q => q.c < 4 && hit(q, q.w)))); } for (const [k, i, j] of runs(cells)) if (k) m.push(style, round(off * 10), round(i / n * o.L * 10), round(j / n * o.L * 10)); } if (m.length) o.marks = [round(o.phase * 10), ...m]; }
}

/* ---- back to rows ---- */
export function spanRow(o, D, A) {
  const ox = D.i * T - R, oz = D.j * T - R, dm = v => round(v * 10), cm = v => round(v * 100); let r; if (o.fresh) r = [o.c, dm(o.w), dm(o.ax - ox), dm(o.az - oz), cm(o.ay), dm(o.bx - ox), dm(o.bz - oz), cm(o.by), cm(A.ground((o.ax + o.bx) / 2, (o.az + o.bz) / 2)), o.on ? 1 : 0]; else { if (!o.moved && o.edges === undefined) { r = o.q; r.n = o.n; return r; } r = o.q.slice(); r[1] = dm(o.w); r[9] = o.on ? 1 : 0; }
  const edges = o.edges ?? o.q?.[10], marks = o.marks ?? o.q?.[11]; r.length = 10; r.of = o.of; r.kind = o.kind; if (edges || marks || o.deep) r[10] = edges || []; if (marks) r[11] = marks; else if (o.deep) r[11] = null; if (o.deep) r[12] = dm(o.deep); r.n = o.n; return r;
}
export function slabRow(o, D) {
  if (!o.bridge) return o.q; const b = o.bridge, ox = D.i * T - R, oz = D.j * T - R, dm = v => round(v * 10), cm = v => round(v * 100), last = o.i == b.deck.length - 2;
  const S = !b.model && spanStyle(b.style), l = S?.over?.kind == 'cables' ? slabsOf(b).find(q => q.s + q.L >= lengthOf(b) / 2) : null, t = l && (lengthOf(b) / 2 - l.s) / l.L, pylon = l ? [l.ax + (l.bx - l.ax) * t, l.az + (l.bz - l.az) * t, l.ay + (l.by - l.ay) * t] : S ? null : b.pylon;
  const r = [(S ? 0 : +b.style || 0) + (b.model ? 8 : 0), (o.i ? 0 : 1) + (last ? 2 : 0) + (b.rail ? 4 : 0) + (b.foot ? 8 : 0), dm(o.ax - ox), dm(o.az - oz), cm(o.ay + TOP), dm(o.bx - ox), dm(o.bz - oz), cm(o.by + TOP), dm(o.l[0]), dm(o.r[0]), dm(o.l[1]), dm(o.r[1]), ...o.n.map(v => round(v * 1000)), dm(o.s), dm(lengthOf(b)), ...(pylon ? [dm(pylon[0] - ox), dm(pylon[1] - oz), cm(pylon[2])] : [])]; if (S) r.look = b.style; return r;
}
/* piers under a bridge, as map/prep.py puts them: every 26 m, off the streets below. busy(x, z): does a street or a track run there */
export function pierRows(b, D, A, busy) {
  const S = !b.model && spanStyle(b.style), l = slabsOf(b), L = lengthOf(b), n = S ? spanCount(S, L) : max(1, round(L / (b.foot ? 18 : 26))), out = [], ox = D.i * T - R, oz = D.j * T - R, dm = v => round(v * 10); if (b.model && !/^(dworcowy|teatralny)/.test(b.model)) return out;
  for (let j = 1; j < n; j++) for (const off of S?.under == 'arch' ? [0] : [0, 3, -3, 6, -6, 9, -9]) {
    const d = L * j / n + off; if (d < 4 || d > L - 4) continue; const o = l.find(o => d <= o.s + o.L) || l.at(-1), t = (d - o.s) / o.L, f = (a, c) => a + (c - a) * t, x = f(o.ax, o.bx), z = f(o.az, o.bz), y = f(o.ay, o.by) + TOP - (S ? S.deep : b.foot ? .5 : 1.1), l0 = f(...o.l), r0 = f(...o.r), nx = f(o.n[0], o.n[2]), nz = f(o.n[1], o.n[3]), W = r0 - l0, m = W < 7 || S && S.piers.kind != 'columns' ? 1 : max(2, round(W / 6)), feet = [];
    for (let c = 0; c < m; c++) { const e = m == 1 ? (l0 + r0) / 2 : l0 + W * (.16 + .68 * c / (m - 1)), px = x + nx * e, pz = z + nz * e, g = A.ground(px, pz); if (y - g > (S ? .4 : 1.6) && !busy(px, pz)) feet.push([px, pz, g]); } if (feet.length < max(1, m * .6)) continue;
    if (A.inside(x, z)) out.push(Object.assign([b.foot ? 1 : b.rail ? 2 : 0, dm(x + nx * (l0 + r0) / 2 - ox), dm(z + nz * (l0 + r0) / 2 - oz), round(y * 100), round(nx * 1000), round(nz * 1000), round(W * 5), ...feet.flatMap(q => [dm(q[0] - ox), dm(q[1] - oz), round(q[2] * 100)])], S && { look: b.style })); break;
  } return out;
}
