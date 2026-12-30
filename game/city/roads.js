/* Streets, paths and tracks as curves: { id, kind: 'curve', type, name, points: [{ id, x, z }], sections: [{ at: id of the point where it starts, strips, marked, blend }], smooth, ends }.
   Curves that meet share the id of the point. Strips go from left to right: { kind, width, dir: 1 along the points, -1 against, 0 both ways }; the line of the points is the middle of the carriageway.
   blend: metres over which the width of the section before turns into this one. ends: widths to which the first and the last metres narrow, or null.
   An edit of a curve of the map always carries `was` with all its points and sections, so the tiles can be changed without the base. No three.js here: the worker uses it too. */
import { linesOf } from './markings.js';
const { min, max, abs, hypot, floor, ceil, round } = Math, T = 500, R = 9000, NT = 36, MARGIN = 12, WIDE = 30; // rows of a tile reach MARGIN metres outside; a change is felt WIDE metres away
/* type of OpenStreetMap → class of a row, width of a new one (or of its lane), lanes along and against */
export const TYPES = {
  motorway: [0, 3.5, 2, 0], trunk: [0, 3.5, 2, 0], motorway_link: [0, 4.5, 1, 0], trunk_link: [0, 4.5, 1, 0], primary: [1, 3.25, 2, 2], secondary: [1, 3.25, 1, 1], primary_link: [1, 4.5, 1, 0], secondary_link: [1, 4.5, 1, 0], tertiary: [2, 3, 1, 1], tertiary_link: [2, 4, 1, 0],
  unclassified: [3, 2.75, 1, 1], residential: [3, 2.75, 1, 1], living_street: [3, 2.5, 1, 1], service: [4, 4], construction: [4, 6], pedestrian: [5, 6], track: [6, 3], footway: [7, 2], path: [7, 1.8], cycleway: [7, 2.2], steps: [7, 2], rail: [8, 3], tram: [9, 2.4], light_rail: [9, 2.4], narrow_gauge: [9, 2.4],
};
export const classOf = q => q.footway == 'sidewalk' || q.footway == 'crossing' ? 7 : (TYPES[q.type] || TYPES.service)[0];
export const isCurve = e => e.kind == 'curve' || !!e.was?.points;
/* the curve as it was on the map and as it is now, null when it is not there */
export const before = e => e.kind ? null : e.was, after = e => e.gone ? null : e.kind ? e : { ...e.was, ...e.set };
export const DRIVEN = new Set(['lane', 'bus']);
/* { lanes, left, right: strips beside the carriageway from the inside out, width, f, b } */
export function profile(s) {
  const l = s.strips, a = l.findIndex(q => DRIVEN.has(q.kind)); if (a < 0) return { lanes: l, left: [], right: [], width: l.reduce((n, q) => n + q.width, 0), f: 0, b: 0 }; let b = l.length; while (!DRIVEN.has(l[b - 1].kind)) b--; const lanes = l.slice(a, b);
  return { lanes, left: l.slice(0, a).reverse(), right: l.slice(b), width: lanes.reduce((n, q) => n + q.width, 0), f: lanes.filter(q => q.dir > 0).length, b: lanes.filter(q => q.dir < 0).length };
}
/* [x, z] of the line and, for each point, its place in it */
export function pathOf(q) {
  const P = q.points, xy = [], at = []; for (let i = 0; i < P.length; i++) { at.push(xy.length); xy.push([P[i].x, P[i].z]); if (!q.smooth || i + 1 == P.length || P.length < 3) continue; const b = P[i], c = P[i + 1], a = P[i - 1] || { x: 2 * b.x - c.x, z: 2 * b.z - c.z }, d = P[i + 2] || { x: 2 * c.x - b.x, z: 2 * c.z - b.z }, L = hypot(c.x - b.x, c.z - b.z), n = min(40, ceil(L / 2.5)), ka = max(.5, hypot(b.x - a.x, b.z - a.z)), kd = max(.5, hypot(d.x - c.x, d.z - c.z)), half = f => { const m = (c[f] - b[f]) / (L || 1); return [((b[f] - a[f]) / ka + m) / 2 * L, ((d[f] - c[f]) / kd + m) / 2 * L]; }, [mx, nx] = half('x'), [mz, nz] = half('z');
    for (let k = 1; k < n; k++) { const t = k / n, u = t * t, v = u * t, h0 = 2 * v - 3 * u + 1, h1 = v - 2 * u + t, h2 = 3 * u - 2 * v, h3 = v - u; xy.push([h0 * b.x + h1 * mx + h2 * c.x + h3 * nx, h0 * b.z + h1 * mz + h2 * c.z + h3 * nz]); } }
  return { xy, at };
}
const lengths = xy => { const s = [0]; for (let i = 1; i < xy.length; i++) s.push(s[i - 1] + hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1])); return s; };
function part(xy, s, a, b) { const o = [], at = v => { let i = 1; while (i < s.length - 1 && s[i] < v) i++; const t = (v - s[i - 1]) / (s[i] - s[i - 1] || 1); return [xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * t, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * t]; }; o.push(at(a)); for (let i = 0; i < xy.length; i++) if (s[i] > a + .05 && s[i] < b - .05) o.push(xy[i]); o.push(at(b)); return o; }
/* a line moved to the right of its direction by off metres */
export function beside(xy, off) { if (!off) return xy; return xy.map((p, i) => { const a = xy[max(0, i - 1)], b = xy[min(xy.length - 1, i + 1)], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], unit = w => { const l = hypot(...w); return l ? [w[0] / l, w[1] / l] : null; }, U = unit(u) || unit(v) || [1, 0], V = unit(v) || U, m = unit([U[0] + V[0], U[1] + V[1]]) || U, k = off / max(.5, m[0] * U[0] + m[1] * U[1]); return [p[0] - m[1] * k, p[1] + m[0] * k]; }); }

/* pieces of one width: { c, w, flags, xy } and strips beside them: { kind, w, xy } */
export function piecesOf(q) {
  const c = classOf(q), { xy, at } = pathOf(q), s = lengths(xy), L = s.at(-1), roads = [], strips = []; if (L < .3) return { roads, strips };
  const starts = q.sections.map(k => { const i = q.points.findIndex(p => p.id == k.at); return i < 0 ? 0 : s[at[i]]; }); starts[0] = 0; let last = null;
  q.sections.forEach((k, i) => {
    const a = starts[i], b = i + 1 < starts.length ? starts[i + 1] : L, p = profile(k); if (b - a < .3) { last = p; return; } const back = p.b && !p.f && c < 5, one = c < 5 && (p.f > 0 != p.b > 0 || p.lanes.length == 1 && p.lanes[0].dir == 1), flags = (one ? 1 : 0) + (c < 4 ? (min(7, back ? p.b : p.f) << 2) + (min(7, back ? 0 : p.b) << 5) : 0), marked = c < 4 && k.marked ? 256 : 0, put = (w, u, v, f) => { const l = part(xy, s, u, v); roads.push({ c, w, flags: f, xy: back ? l.reverse() : l }); };
    let from = a, to = b; const narrow = (w, l, end) => { const n = max(1, round(l / 3)); for (let j = 0; j < n; j++) { const u = l * j / n, v = l * (j + 1) / n, W = w + (p.width - w) * (j + .5) / n; end ? put(W, b - v, b - u, flags) : put(W, a + u, a + v, flags); } end ? to = b - l : from = a + l; };
    const first = i ? last?.width : q.ends?.[0], final = i + 1 == starts.length ? q.ends?.[1] : null; if (first != null && abs(first - p.width) > .1) narrow(first, min(i ? k.blend ?? 15 : (p.width - first) * 5, (b - a) / (final != null ? 2 : 1), 60)); if (final != null && abs(final - p.width) > .1) narrow(final, min((p.width - final) * 5, (b - from) / (first != null ? 1 : 2), 30), true);
    if (to - from > .1) put(p.width, from, to, flags + marked); const l = part(xy, s, a, b); for (const [side, list] of [[-1, p.left], [1, p.right]]) { let o = p.width / 2; for (const t of list) { strips.push({ kind: t.kind, w: t.width, xy: beside(l, side * (o + t.width / 2)) }); o += t.width; } } last = p;
  }); return { roads, strips };
}
export const reach = q => Math.max(...q.sections.map(s => s.strips.reduce((n, k) => n + k.width, 0))) / 2;
function tilesNear(xy, room, into) { for (let i = 0; i < xy.length; i++) { const a = xy[max(0, i - 1)], b = xy[i], at = v => min(NT - 1, max(0, floor((v + R) / T))); for (let x = at(min(a[0], b[0]) - room); x <= at(max(a[0], b[0]) + room); x++) for (let z = at(min(a[1], b[1]) - room); z <= at(max(a[1], b[1]) + room); z++) into.add(x + '_' + z); } }
/* tiles that look different because of an edit */
const known = new WeakMap(); export function tilesOfCurve(e) { let l = known.get(e); if (l) return l; const s = new Set(); for (const q of [before(e), after(e)]) if (q?.points) tilesNear(pathOf(q).xy, WIDE + reach(q), s); known.set(e, l = [...s]); return l; }

export function checkCurve(e) { for (const q of [before(e), after(e)]) if (q && (!Array.isArray(q.points) || q.points.length < 2 || q.points.some(p => !p.id || ![p.x, p.z].every(Number.isFinite)) || !Array.isArray(q.sections) || !q.sections.length || q.sections.some(s => !Array.isArray(s.strips) || !s.strips.length || s.strips.some(k => !(k.width > 0))))) throw new Error('damaged curve ' + e.id); }
export const lineDistance = (xy, x, z) => { let d = 1e9; for (let i = 1; i < xy.length; i++) { const [ax, az] = xy[i - 1], dx = xy[i][0] - ax, dz = xy[i][1] - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = min(d, hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
/* does a row of the map belong to a curve? The rows were simplified by up to a metre and cut at the edges of tiles, so only their inner points are points of the curve */
export function belongs(r, c, xy, ox, oz) { if (r[0] != c || r[3] & 2) return false; for (let i = 4; i < r.length; i += 2) if (lineDistance(xy, r[i] / 10 + ox, r[i + 1] / 10 + oz) > (i == 4 || i + 2 == r.length ? 1.05 : .15)) return false; const n = (r.length - 4) / 2, m = n > 2 ? 4 + 2 * (n >> 1) : 4, mid = n > 2 ? [r[m], r[m + 1]] : [(r[4] + r[6]) / 2, (r[5] + r[7]) / 2]; return lineDistance(xy, mid[0] / 10 + ox, mid[1] / 10 + oz) < 1.05; }
/* parts of a line inside the tile and MARGIN around it */
export function clip(xy, ox, oz, room = MARGIN) {
  const lo = [ox - room, oz - room], hi = [ox + T + room, oz + T + room], out = []; let run = null; for (let i = 1; i < xy.length; i++) { const a = xy[i - 1], b = xy[i]; let t0 = 0, t1 = 1; for (const k of [0, 1]) { const d = b[k] - a[k]; if (!d) { if (a[k] < lo[k] || a[k] > hi[k]) t1 = -1; continue; } let u = (lo[k] - a[k]) / d, v = (hi[k] - a[k]) / d; if (u > v) [u, v] = [v, u]; t0 = max(t0, u); t1 = min(t1, v); } if (t0 >= t1) { run = null; continue; } const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (!run || t0 > 0) out.push(run = [at(t0)]); run.push(at(t1)); if (t1 < 1) run = null; } return out;
}
const STRIPS = ['walk', 'cycle', 'parking', 'green', 'track', 'lane']; export const stripName = i => STRIPS[i];
/* rows of a tile after the edits of its curves; H: height of the ground there. New keys: `st` [kind of strip, width, x, z, …] in decimetres */
export function layStreets(D, edits, H) {
  const ox = D.i * T - R, oz = D.j * T - R, mine = D.i + '_' + D.j, l = edits.filter(e => isCurve(e) && tilesOfCurve(e).includes(mine)); if (!l.length) return D; const out = { ...D, r: [...D.r], n: [...D.n], rt: [...D.rt || []], st: [] }, dm = xy => xy.flatMap(p => [round((p[0] - ox) * 10), round((p[1] - oz) * 10)]), fresh = [], old = [];
  for (const e of l) {
    const a = before(e), b = after(e); let ramp = 0; if (a) { const c = classOf(a), xy = pathOf(a).xy; old.push({ c, xy, w: reach(a) }); out.r = out.r.filter(r => { if (!belongs(r, c, xy, ox, oz)) return true; ramp |= r[3] & 512; return false; }); if (c > 7) out.rt = out.rt.filter(r => r[0] != c || lineDistance(xy, r[1] / 10 + ox, r[2] / 10 + oz) > .15 || lineDistance(xy, r[4] / 10 + ox, r[5] / 10 + oz) > .15); }
    if (!b) continue; const { roads, strips } = piecesOf(b); let name = -1; if (b.name && classOf(b) < 6) { name = out.n.indexOf(b.name); if (name < 0) name = out.n.push(b.name) - 1; }
    for (const q of roads) { fresh.push(q); for (const xy of clip(q.xy, ox, oz)) { out.r.push([q.c, round(q.w * 10), name, q.flags + ramp, ...dm(xy)]); if (q.c > 7) out.rt.push(...track(q.c, xy, H, ox, oz)); } }
    for (const q of strips) { fresh.push({ ...q, c: 7 }); for (const xy of clip(q.xy, ox, oz)) { out.st.push([STRIPS.indexOf(q.kind), round(q.w * 10), ...dm(xy)]); if (q.kind == 'track') out.rt.push(...track(9, xy, H, ox, oz)); } }
  }
  const driven = fresh.filter(q => q.c < 4 || q.c == 4 || q.c > 7), on = (list, x, z, room) => list.some(q => lineDistance(q.xy, x + ox, z + oz) < q.w / 2 + room), road = (x, z, room) => out.r.some(r => { if (r[0] > 3 || r[3] & 2) return false; for (let i = 6; i < r.length; i += 2) { const ax = r[i - 2] / 10, az = r[i - 1] / 10, dx = r[i] / 10 - ax, dz = r[i + 1] / 10 - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (hypot(x - ax - dx * t, z - az - dz * t) < r[1] / 20 + room) return true; } return false; });
  const lost = old.filter(q => q.c < 4).map(q => ({ xy: q.xy, w: q.w * 2 })), clear = (rows, k, room, side) => rows && rows.filter(r => { if (r.own) return true; const x = r[k] / 10, z = r[k + 1] / 10; if (on(driven, x, z, room)) return false; return !side || !on(lost, x, z, side) || road(x, z, side); });
  out.t = D.t.filter((_, i) => { const k = i & ~1, x = D.t[k], z = D.t[k + 1]; return D.ownTrees?.has(x + ',' + z) || !on(driven, x, z, .8); }); out.c = clear(D.c, 0, .3, 2.6); out.o = clear(D.o, 0, .2); out.u = clear(D.u, 0, .1); out.p = clear(D.p, 1, .1); out.z = clear(D.z, 1, .2); out.s = clear(D.s, 0, .1);
  out.x = D.x && D.x.filter(r => r.own || !on(lost, r[0] / 10, r[1] / 10, 1) || road(r[0] / 10, r[1] / 10, 0)).map(r => r.own ? r : across(r, fresh, ox, oz)); out.f = open(D.f, driven, ox, oz); out.y = linesOf(out, H); return out;
}
/* a zebra is as wide as the changed carriageway under it and square to it */
function across(r, fresh, ox, oz) {
  const x = r[0] / 10 + ox, z = r[1] / 10 + oz; let best = null; for (const q of fresh) if (q.c < 5 && !q.kind) for (let i = 1; i < q.xy.length; i++) { const [ax, az] = q.xy[i - 1], dx = q.xy[i][0] - ax, dz = q.xy[i][1] - az, L = hypot(dx, dz); if (L < .01) continue; const t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / L / L)), d = hypot(x - ax - dx * t, z - az - dz * t); if (d < q.w / 2 && (!best || d < best.d)) best = { d, x: ax + dx * t, z: az + dz * t, a: Math.atan2(dx, dz), w: q.w }; }
  return best ? [round((best.x - ox) * 10), round((best.z - oz) * 10), round(best.a * 100), round(best.w * 10), ...r.slice(4)] : r;
}
/* fences are cut open where a new carriageway goes through */
function open(rows, roads, ox, oz) {
  if (!roads.length) return rows; const out = []; for (const f of rows) { let hit = false; const P = []; for (let i = 2; i < f.length; i += 2) { const p = [f[i], f[i + 1]], q = P.at(-1); if (q) { const n = max(1, round(hypot(p[0] - q[0], p[1] - q[1]) / 5)); for (let k = 1; k < n; k++) P.push([q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n]); } P.push([...p, true]); }
    const free = P.map(p => { const v = !roads.some(q => lineDistance(q.xy, p[0] / 10 + ox, p[1] / 10 + oz) < q.w / 2); if (!v) hit = true; return v; }); if (!hit) { out.push(f); continue; } let l = null; const put = () => { if (l && l.length > 5) { const r = [f[0], f[1], ...l.flatMap((p, i) => p[2] || !i || i == l.length - 1 ? [round(p[0]), round(p[1])] : [])]; if (f.own) r.own = f.own; out.push(r); } l = null; }; P.forEach((p, i) => { if (free[i]) (l ||= []).push(p); else put(); }); put(); } return out;
}
/* tracks lie on their own smooth profile */
function track(c, xy, H, ox, oz) {
  const s = lengths(xy), n = max(1, ceil(s.at(-1) / 6)), P = part(xy, s, 0, s.at(-1)).length > n + 1 ? xy : Array.from({ length: n + 1 }, (_, i) => part(xy, s, 0, max(.01, s.at(-1) * i / n)).at(-1)), in_ = p => [min(ox + T - .01, max(ox, p[0])), min(oz + T - .01, max(oz, p[1]))], h = P.map(p => H(...in_(p))), y = h.map((_, i) => { let a = 0, k = 0; for (let j = max(0, i - 2); j <= min(h.length - 1, i + 2); j++) { a += h[j]; k++; } return i && i < h.length - 1 ? max(a / k, h[i] - .05) : h[i]; }), o = [];
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], mx = (a[0] + b[0]) / 2 - ox, mz = (a[1] + b[1]) / 2 - oz; if (mx < 0 || mz < 0 || mx >= T || mz >= T) continue; o.push([c, round((a[0] - ox) * 10), round((a[1] - oz) * 10), round(y[i - 1] * 100 + 2), round((b[0] - ox) * 10), round((b[1] - oz) * 10), round(y[i] * 100 + 2)]); } return o;
}
