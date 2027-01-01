import { inside } from './crossroads.js';
/* Lines on the carriageways of one tile (its key `y`): they stop where another carriageway or a zebra crosses. */
const { min, max, abs, hypot, floor, round, sign } = Math, SAME_LEVEL = 1.3;
/* way: the fourth number of a road row, with its lanes; result: [style, offset to the right of the axis] */
export function lanesOf(way, half) { const f = way >> 2 & 7, b = way >> 5 & 7, n = f + b, w = half * 2; return way & 256 && n > 1 ? Array.from({ length: n - 1 }, (_, i) => [i + 1 != b ? 1 : n > 3 ? 2 : 0, -half + w * (i + 1) / n]) : []; }
/* ends a run on a full dash; lengths as in DASH in tile.js */
export const whole = style => style == 2 || style == 3; // painted without gaps
export const wholeDashes = (n, style) => { const [dash, gap] = [[4, 5], [3, 6], , , [2, 2]][style]; return max(dash, floor((n + gap) / (dash + gap)) * (dash + gap) - gap); };
/* the middle of a row moved sideways, a point every metre: [x, z, height, direction x, z, is a corner]; ground: heights */
export function offsetLine(r, off, ox, oz, ground) {
  const P = []; for (let i = 4; i < r.length; i += 2) { const a = [r[max(4, i - 2)], r[max(5, i - 1)]], b = i + 3 < r.length ? [r[i + 2], r[i + 3]] : [r[i], r[i + 1]], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (r[i] - (b[1] - a[1]) / L * off * 10) / 10 + ox, z = (r[i + 1] + (b[0] - a[0]) / L * off * 10) / 10 + oz, q = P.at(-1); if (q) { const D = hypot(x - q[0], z - q[1]), n = max(1, round(D)), ux = (x - q[0]) / (D || 1), uz = (z - q[1]) / (D || 1); q[3] ??= ux; q[4] ??= uz; for (let k = 1; k <= n; k++) { const X = q[0] + (x - q[0]) * k / n, Z = q[1] + (z - q[1]) * k / n; P.push([X, Z, ground(X, Z), ux, uz, k == n]); } } else P.push([x, z, ground(x, z), null, null, true]); } return P;
}
/* rows of `y` for one road row; stops(x, z, y, ux, uz, off): is the line broken here */
export function linesOfRow(r, ox, oz, ground, stops, lines = r.lines || lanesOf(r[3], r[1] / 20)) {
  const out = []; for (const [style, off] of lines) { const P = offsetLine(r, off, ox, oz, ground), shown = P.map(p => !stops(p[0], p[1], p[2], p[3], p[4], off)); for (let i = 0; i < P.length;) { let e = i; while (e < P.length && shown[e] == shown[i]) e++; if (shown[i] && e - i >= 5) { const j = whole(style) ? e : min(e, i + wholeDashes(e - i, style) + 1), l = [style]; for (let k = i; k < j; k++) if (k == i || k == j - 1 || P[k][5]) l.push(round((P[k][0] - ox) * 10), round((P[k][1] - oz) * 10)); out.push(l); } i = e; } } return out;
}
/* is something broken at a place because a carriageway of this class or a wider one, or a zebra, goes through it. of: the curve that it belongs to, whose own carriageways do not count. A slip road joined to a lane breaks no line along that lane */
function crossings(D, H, most) {
  const T = 500, ox = D.i * T - 9000, oz = D.j * T - 9000, ground = (x, z) => H(min(ox + T - .01, max(ox, x)), min(oz + T - .01, max(oz, z))), cells = new Map(), segs = (k, o) => { const l = cells.get(k); l ? l.push(o) : cells.set(k, [o]); }, add = (o, pad) => { for (let a = floor((min(o.ax, o.bx) - pad) / 20); a <= floor((max(o.ax, o.bx) + pad) / 20); a++) for (let b = floor((min(o.az, o.bz) - pad) / 20); b <= floor((max(o.az, o.bz) + pad) / 20); b++) segs(a * 4096 + b, o); }, seg = (ax, az, bx, bz, w, of, ya, yb, row) => { const L = hypot(bx - ax, bz - az); if (L >= .05) add({ ax, az, bx, bz, w, L, ux: (bx - ax) / L, uz: (bz - az) / L, ya, yb, of, row }, w + 2); };
  for (const r of D.r) if (r[0] <= most && !(r[3] & 2)) for (let i = 6; i < r.length; i += 2) seg(r[i - 2] / 10 + ox, r[i - 1] / 10 + oz, r[i] / 10 + ox, r[i + 1] / 10 + oz, r[1] / 20, r.of, null, null, r);
  for (const q of D.k || []) if (q[0] <= most) seg(q[2] / 10 + ox, q[3] / 10 + oz, q[5] / 10 + ox, q[6] / 10 + oz, q[1] / 10 - (q[9] ? 0 : q[0] < 4 ? .6 : .3), q.of, q[4] / 100, q[7] / 100); const zebras = (D.x || []).map(e => [e[0] / 10 + ox, e[1] / 10 + oz]);
  const joints = (D.jn || []).filter(j => !j.soft).map(j => ({ box: j.box, areas: [j.fill, ...j.quiet] })), stops = (x, z, y, ux, uz, off, of, own) => { const X = (x - ox) * 10, Z = (z - oz) * 10; if (off != null ? joints.some(({ box, areas }) => X > box[0] && Z > box[1] && X < box[2] && Z < box[3] && areas.some(l => inside(l, X, Z))) : joints.some(({ areas }) => inside(areas[0], X, Z))) return true; for (const o of cells.get(floor(x / 20) * 4096 + floor(z / 20)) || []) { if (of && o.of == of || own?.has(o.row) || off != null && o.row?.joined && abs(o.ux * uz - o.uz * ux) < .35) continue; const s = (x - o.ax) * o.ux + (z - o.az) * o.uz, v = abs((z - o.az) * o.ux - (x - o.ax) * o.uz); if (s < 0 || s > o.L || v >= o.w + .3 || off != null && abs(o.ux * uz - o.uz * ux) < .06 && abs(v - abs(off)) < .4) continue; if (o.ya == null || abs(o.ya + (o.yb - o.ya) * s / o.L - y) < SAME_LEVEL) return true; } return zebras.some(e => hypot(x - e[0], z - e[1]) < 3); };
  return { ox, oz, ground, stops };
}
/* Lines where a street changes its width, between a row with lines and a narrower street, through the short rows that taper: the lane that is added or lost is the one by the kerb. Rows of `y` */
function tapers(D, ox, oz, ground, stops) {
  const at = new Map(), key = (x, z) => x * 65536 + z, ends = r => [key(r[4], r[5]), key(r[r.length - 2], r[r.length - 1])], out = [], rows = D.r.filter(r => r[0] < 4 && !(r[3] & 514)); for (const r of rows) for (const k of ends(r)) (at.get(k) || at.set(k, []).get(k)).push(r);
  const points = (r, from) => { const l = []; for (let i = 4; i < r.length; i += 2) l.push([r[i], r[i + 1]]); return ends(r)[0] == from ? l : l.reverse(); };
  for (const r of rows) if (r[3] & 256 && !r.lines) for (const e of [0, 1]) {
    let k = ends(r)[e], last = r, xy = null; const used = new Set([r]); for (; ;) { const q = at.get(k).find(q => !used.has(q) && !(q[3] & 256) && !q.lines && q[0] == r[0] && (q[3] & 253) == (r[3] & 253) && q[1] < last[1]); if (!q) break; const p = points(q, k); xy = xy ? [...xy, ...p.slice(1)] : p; used.add(q); last = q; const [a, b] = ends(q); k = a == k ? b : a; }
    const side = xy && at.get(k).filter(q => !used.has(q)); if (side?.length != 1) continue; const s = side[0]; if (s.lines) continue; used.add(s);
    if (!e) xy.reverse(); /* the points now go the same way as the row */ const same = (ends(s)[0] == k) == !!e, lanes = q => [q[3] >> 2 & 7, q[3] >> 5 & 7], [f, b] = lanes(r), [u, v] = same ? lanes(s) : lanes(s).reverse(), n = f + b, W = r[1] / 10, w = s[1] / 10, one = r[3] & 1; if (one && !same && s[3] & 1) continue;
    for (const [style, off] of lanesOf(r[3], W / 2)) {
      const j = Math.round((off / W + .5) * n) - b, gone = j > 0 ? j >= u : -j >= v && j, to = !j ? w * (v / (u + v || 1) - .5) : gone ? sign(j) * w / 2 : w * ((v + j) / (u + v) - .5), line = [4, 0, 0, 0]; let L = 0; const s = xy.map((p, i) => L += i ? hypot(p[0] - xy[i - 1][0], p[1] - xy[i - 1][1]) : 0);
      xy.forEach((p, i) => { const a = xy[max(0, i - 1)], c = xy[min(xy.length - 1, i + 1)], l = hypot(c[0] - a[0], c[1] - a[1]) || 1, t = e ? 1 - s[i] / L : s[i] / L, o = (to + (off - to) * t) * 10; if (gone && t < .2) return; line.push(p[0] - (c[1] - a[1]) / l * o, p[1] + (c[0] - a[0]) / l * o); });
      const P = offsetLine(line, 0, ox, oz, ground); if (P.length < 6 || P.some(p => stops(p[0], p[1], p[2], p[3], p[4], off, null, used))) continue; const m = whole(style) ? P.length : min(P.length, wholeDashes(P.length, style) + 1), l = [style]; for (let i = 0; i < m; i++) if (!i || i == m - 1 || P[i][5]) l.push(round((P[i][0] - ox) * 10), round((P[i][1] - oz) * 10)); out.push(l);
    }
  } return out;
}
/* H: height of the ground, inside the tile; more: lines that go through many rows, { style, of, row } */
export function linesOf(D, H, more = []) { const { ox, oz, ground, stops } = crossings(D, H, 3); return [...D.r.flatMap(r => r[0] > 3 || r[3] & 2 ? [] : linesOfRow(r, ox, oz, ground, r.of ? (...a) => stops(...a, r.of) : stops)), ...more.flatMap(q => linesOfRow(q.row, ox, oz, ground, q.joint ? () => false : (...a) => stops(...a, q.of), [[q.style, 0]])), ...tapers(D, ox, oz, ground, stops)]; }
export function taperLines(D, H) { const { ox, oz, ground, stops } = crossings(D, H, 3); return tapers(D, ox, oz, ground, stops); }
/* rows of `eg`: kerbs, walls and railings of changed streets, open where another carriageway goes through. posts: { kind, h, xy, of, level(x, z) } */
export function standing(D, H, posts, kinds) {
  const { ox, oz, stops } = crossings(D, H, 4), out = []; for (const { kind, h, xy, of, level, joint } of posts) {
    let run = null; const put = () => { if (run?.length > 2) { const l = [kinds.indexOf(kind), round(h * 100)]; run.forEach((p, i) => { if (!i || i == run.length - 1 || p[3] || i % 3 == 0) l.push(round((p[0] - ox) * 10), round((p[1] - oz) * 10), round(p[2] * 100)); }); out.push(l); } run = null; };
    for (let i = 1; i < xy.length; i++) { const a = xy[i - 1], b = xy[i], L = hypot(b[0] - a[0], b[1] - a[1]), n = max(1, round(L)); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n, y = level(x, z); if (joint ? D.jn.some((q, i) => i + 1 != joint && !q.soft && !q.raised == !D.jn[joint - 1].raised && inside(q.fill, (x - ox) * 10, (z - oz) * 10)) : stops(x, z, y, 0, 0, null, of)) put(); else (run ||= []).push([x, z, y, k == n]); } } put();
  } return out;
}
