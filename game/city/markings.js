import { inside } from './crossroads.js';
/* Lines on the carriageways of one tile (its key `y`): they stop where another carriageway or a zebra crosses. */
const { min, max, abs, hypot, floor, round } = Math, SAME_LEVEL = 1.3;
/* way: the fourth number of a road row, with its lanes; result: [style, offset to the right of the axis] */
export function lanesOf(way, half) { const f = way >> 2 & 7, b = way >> 5 & 7, n = f + b, w = half * 2; return way & 256 && n > 1 ? Array.from({ length: n - 1 }, (_, i) => [i + 1 != b ? 1 : n > 3 ? 2 : 0, -half + w * (i + 1) / n]) : []; }
/* ends a run on a full dash; lengths as in DASH in tile.js */
export const wholeDashes = (n, style) => { const [dash, gap] = style ? [3, 6] : [4, 5]; return max(dash, floor((n + gap) / (dash + gap)) * (dash + gap) - gap); };
/* the middle of a row moved sideways, a point every metre: [x, z, height, direction x, z, is a corner]; ground: heights */
export function offsetLine(r, off, ox, oz, ground) {
  const P = []; for (let i = 4; i < r.length; i += 2) { const a = [r[max(4, i - 2)], r[max(5, i - 1)]], b = i + 3 < r.length ? [r[i + 2], r[i + 3]] : [r[i], r[i + 1]], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (r[i] - (b[1] - a[1]) / L * off * 10) / 10 + ox, z = (r[i + 1] + (b[0] - a[0]) / L * off * 10) / 10 + oz, q = P.at(-1); if (q) { const D = hypot(x - q[0], z - q[1]), n = max(1, round(D)), ux = (x - q[0]) / (D || 1), uz = (z - q[1]) / (D || 1); q[3] ??= ux; q[4] ??= uz; for (let k = 1; k <= n; k++) { const X = q[0] + (x - q[0]) * k / n, Z = q[1] + (z - q[1]) * k / n; P.push([X, Z, ground(X, Z), ux, uz, k == n]); } } else P.push([x, z, ground(x, z), null, null, true]); } return P;
}
/* rows of `y` for one road row; stops(x, z, y, ux, uz, off): is the line broken here */
export function linesOfRow(r, ox, oz, ground, stops) {
  const out = []; for (const [style, off] of r.lines || lanesOf(r[3], r[1] / 20)) { const P = offsetLine(r, off, ox, oz, ground), shown = P.map(p => !stops(p[0], p[1], p[2], p[3], p[4], off)); for (let i = 0; i < P.length;) { let e = i; while (e < P.length && shown[e] == shown[i]) e++; if (shown[i] && e - i >= 5) { const j = style > 1 ? e : min(e, i + wholeDashes(e - i, style) + 1), l = [style]; for (let k = i; k < j; k++) if (k == i || k == j - 1 || P[k][5]) l.push(round((P[k][0] - ox) * 10), round((P[k][1] - oz) * 10)); out.push(l); } i = e; } } return out;
}
/* is something broken at a place because a carriageway of this class or a wider one, or a zebra, goes through it. of: the curve that it belongs to, whose own carriageways do not count */
function crossings(D, H, most) {
  const T = 500, ox = D.i * T - 9000, oz = D.j * T - 9000, ground = (x, z) => H(min(ox + T - .01, max(ox, x)), min(oz + T - .01, max(oz, z))), cells = new Map(), segs = (k, o) => { const l = cells.get(k); l ? l.push(o) : cells.set(k, [o]); }, add = (o, pad) => { for (let a = floor((min(o.ax, o.bx) - pad) / 20); a <= floor((max(o.ax, o.bx) + pad) / 20); a++) for (let b = floor((min(o.az, o.bz) - pad) / 20); b <= floor((max(o.az, o.bz) + pad) / 20); b++) segs(a * 4096 + b, o); }, seg = (ax, az, bx, bz, w, of, ya, yb) => { const L = hypot(bx - ax, bz - az); if (L >= .05) add({ ax, az, bx, bz, w, L, ux: (bx - ax) / L, uz: (bz - az) / L, ya, yb, of }, w + 2); };
  for (const r of D.r) if (r[0] <= most && !(r[3] & 2)) for (let i = 6; i < r.length; i += 2) seg(r[i - 2] / 10 + ox, r[i - 1] / 10 + oz, r[i] / 10 + ox, r[i + 1] / 10 + oz, r[1] / 20, r.of);
  for (const q of D.k || []) if (q[0] <= most) seg(q[2] / 10 + ox, q[3] / 10 + oz, q[5] / 10 + ox, q[6] / 10 + oz, q[1] / 10 - (q[9] ? 0 : q[0] < 4 ? .6 : .3), q.of, q[4] / 100, q[7] / 100); const zebras = (D.x || []).map(e => [e[0] / 10 + ox, e[1] / 10 + oz]);
  const joints = (D.jn || []).map(j => ({ box: j.box, areas: [j.fill, ...j.quiet] })), stops = (x, z, y, ux, uz, off, of) => { const X = (x - ox) * 10, Z = (z - oz) * 10; if (off != null ? joints.some(({ box, areas }) => X > box[0] && Z > box[1] && X < box[2] && Z < box[3] && areas.some(l => inside(l, X, Z))) : joints.some(({ areas }) => inside(areas[0], X, Z))) return true; for (const o of cells.get(floor(x / 20) * 4096 + floor(z / 20)) || []) { if (of && o.of == of) continue; const s = (x - o.ax) * o.ux + (z - o.az) * o.uz, v = abs((z - o.az) * o.ux - (x - o.ax) * o.uz); if (s < 0 || s > o.L || v >= o.w + .3 || off != null && abs(o.ux * uz - o.uz * ux) < .06 && abs(v - abs(off)) < .4) continue; if (o.ya == null || abs(o.ya + (o.yb - o.ya) * s / o.L - y) < SAME_LEVEL) return true; } return zebras.some(e => hypot(x - e[0], z - e[1]) < 3); };
  return { ox, oz, ground, stops };
}
/* H: height of the ground, inside the tile */
export function linesOf(D, H) { const { ox, oz, ground, stops } = crossings(D, H, 3); return D.r.flatMap(r => r[0] > 3 || r[3] & 2 ? [] : linesOfRow(r, ox, oz, ground, r.of ? (...a) => stops(...a, r.of) : stops)); }
/* rows of `eg`: kerbs, walls and railings of changed streets, open where another carriageway goes through. posts: { kind, h, xy, of, level(x, z) } */
export function standing(D, H, posts, kinds) {
  const { ox, oz, stops } = crossings(D, H, 4), out = []; for (const { kind, h, xy, of, level, joint } of posts) {
    let run = null; const put = () => { if (run?.length > 2) { const l = [kinds.indexOf(kind), round(h * 100)]; run.forEach((p, i) => { if (!i || i == run.length - 1 || p[3] || i % 3 == 0) l.push(round((p[0] - ox) * 10), round((p[1] - oz) * 10), round(p[2] * 100)); }); out.push(l); } run = null; };
    for (let i = 1; i < xy.length; i++) { const a = xy[i - 1], b = xy[i], L = hypot(b[0] - a[0], b[1] - a[1]), n = max(1, round(L)); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n, y = level(x, z); if (joint ? D.jn.some((q, i) => i + 1 != joint && !q.raised == !D.jn[joint - 1].raised && inside(q.fill, (x - ox) * 10, (z - oz) * 10)) : stops(x, z, y, 0, 0, null, of)) put(); else (run ||= []).push([x, z, y, k == n]); } } put();
  } return out;
}
