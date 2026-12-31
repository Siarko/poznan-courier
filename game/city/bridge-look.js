/* The parts of a bridge with a style of bridge-styles.js, for one slab of its deck. to: what tile.js draws with: { quad, beam, box, sol, hi, paint(colour or texture) → [colour, layer], ox, oz } */
import { spanCount, archAt, bowAt } from './bridge-styles.js';
const { max, min, ceil, floor, round, hypot, abs } = Math, GLASS = '#9fb8bd';
/* q: { at(share along, metres right of the axis) → [x, y, z], left, right(share): edges, L, ux, uz, s0: metres from the start of the bridge, whole: its length, edges: [side, from, to, …] in thousandths that need a railing, pylon: [x, z, y] or null, n: way to the right } */
export function drawSpan(to, S, q) {
  const { quad, beam, box, sol, hi, paint } = to, { at, left, right, L, ux, uz, s0, whole } = q, [main, ml] = paint(S.main), [steel, sl] = paint(S.steel), n = spanCount(S, whole), span = whole / n, up = (p, h) => [p[0], p[1] + h, p[2]], edge = (t, side, inset = .2) => at(t, side ? right(t) - inset : left(t) + inset);
  const bar = (a, b, w) => beam(...a, ...b, w, -w, w, steel, sl, steel, sl, true), cut = (step, f) => { const m = max(1, ceil(L / step)); for (let i = 0; i < m; i++) f(i / m, (i + 1) / m); }, place = t => { const s = min(whole, max(0, s0 + L * t)), k = min(n - 1, floor(s / span)); return [k, (s - k * span) / span]; };
  if (S.rail) for (let j = 0; j < q.edges.length; j += 3) {
    const side = q.edges[j], t0 = q.edges[j + 1] / 1000, t1 = q.edges[j + 2] / 1000, a = edge(t0, side), b = edge(t1, side), l = hypot(b[0] - a[0], b[2] - a[2]), { kind, high } = S.rail; if (l < .05) continue;
    if (kind == 'wall') { beam(...a, ...b, .2, -.02, high, main, ml); beam(...a, ...b, .26, high - .12, high, main, ml); continue; }
    beam(...a, ...b, .24, -.02, .16, main, ml); beam(...a, ...b, .05, high - .12, high, steel, sl); if (kind == 'glass') { const [g, gl] = paint(GLASS); beam(...a, ...b, .03, .16, high - .12, g, gl); }
    if (hi) { if (kind == 'bars') beam(...a, ...b, .03, high * .55, high * .55 + .06, steel, sl); const m = max(1, round(l / 2)); for (let i = 0; i < m; i++) { const p = edge(t0 + (t1 - t0) * (i + .5) / m, side); box(p[0], p[2], ux, uz, .06, .06, p[1] + .1, p[1] + high - .1, steel, sl); } }
  }
  const wide = (left(0) - right(0) + left(1) - right(1)) / -2;
  if (S.under == 'girders' && hi) { const m = max(2, round(wide / 3.4)); for (let i = 0; i < m; i++) { const o = t => left(t) + (right(t) - left(t)) * (i + .5) / m; beam(...at(0, o(0)), ...at(1, o(1)), .34, -S.deep - min(.85, S.deep), -S.deep + .05, main, ml, main, ml, true); } }
  if (S.under == 'arch') cut(1.5, (a, b) => {
    const [k, ta] = place(a + 1e-4), tb = min(1, max(0, (s0 + L * b - k * span) / span)), da = archAt(S, span, ta), db = archAt(S, span, tb), A = d => side => up(edge(a, side, 0), -d), B = d => side => up(edge(b, side, 0), -d), top = S.deep - .02; if (max(da, db) < S.deep + .03) return;
    quad(B(db)(1), A(da)(1), A(top)(1), B(top)(1), [-uz, 0, ux], main, ml); quad(A(da)(0), B(db)(0), B(top)(0), A(top)(0), [uz, 0, -ux], main, ml); quad(A(da)(0), B(db)(0), B(db)(1), A(da)(1), [0, -1, 0], main, ml);
    if (!hi && (da + db) / 2 > S.deep + 1) { const c = at((a + b) / 2, (left(a) + right(a)) / 2); sol.push({ x: c[0] + to.ox, z: c[2] + to.oz, y0: c[1] - (da + db) / 2, y1: c[1] - S.deep, hx: wide / 2, hz: L * (b - a) / 2, s: ux, c: uz }); }
  });
  const { over } = S; if (!over) return;
  if (over.kind == 'truss') { const H = over.high, step = max(2, H * .95), first = q.s0 < .05, last = s0 + L > whole - .05, m = max(1, round(L / step)), w = min(.24, .06 + H * .03);
    for (const side of [0, 1]) { const P = (t, h) => up(edge(t, side), h); bar(P(0, .5), P(1, .5), w); bar(P(first ? 1 / m : 0, H), P(last ? 1 - 1 / m : 1, H), w); for (let i = 0; i < m; i++) { const a = i / m, b = (i + 1) / m; if (i || !first) { const p = P(a, 0); box(p[0], p[2], ux, uz, w * .8, w * .8, p[1] + .4, p[1] + H, steel, sl); if (side && H > 4) bar(up(edge(a, 0), H), P(a, H), w * .7); } const falls = first && !i ? 0 : last && i == m - 1 ? 1 : i % 2; bar(P(a, falls ? H : .5), P(b, falls ? .5 : H), w * .8); } } }
  if (over.kind == 'bow') { const w = .2 + min(.5, over.high * .035), high = t => bowAt(S, span, place(t)[1]);
    for (const side of [0, 1]) cut(2, (a, b) => { const ha = high(a + 1e-4), hb = high(b - 1e-4), p = edge(a, side), r = edge(b, side); bar(up(p, ha), up(r, hb), w); });
    const every = 4, from = ceil(s0 / every) * every; for (let s = from; s < s0 + L; s += every) { const t = (s - s0) / L, h = high(t); if (h < 1.5) continue; for (const side of [0, 1]) { const p = edge(t, side); box(p[0], p[2], ux, uz, .07, .07, p[1], p[1] + h, steel, sl); } if (h > 5.5 && round(s / every) % 2 == 0) bar(up(edge(t, 0), h), up(edge(t, 1), h), w * .6); } }
  if (over.kind == 'cables' && q.pylon) { const [px, pz, py] = q.pylon, H = over.high, [nx, nz] = q.n, w = .05 + min(.06, wide * .004), m = max(1, round(L / 8)), half = wide / 2;
    for (const side of [0, 1]) for (let i = 0; i < m; i++) { const t = (i + .5) / m, d = abs(s0 + L * t - whole / 2) / (whole / 2); if (d < .12) continue; const o = side ? half : -half; bar(up(edge(t, side), .3), [px + nx * o * .5, py + H * (.62 + .34 * d), pz + nz * o * .5], w); }
    if (s0 <= whole / 2 && s0 + L > whole / 2) { const w = .3 + min(.8, wide * .05); for (const o of [-half, half]) for (let i = 0; i < 4; i++) { const f = 1 - i * .125, g = 1 - (i + 1) * .125, O = o * (f + g) * .52; box(px + nx * O, pz + nz * O, nx, nz, w + abs(o) * .065, w, py + H * i / 4 - (i ? 0 : 6), py + H * (i + 1) / 4, steel, sl); } box(px, pz, nx, nz, half * .56, w * .8, py + H * .9, py + H, steel, sl, steel, sl, true); } }
}
/* feet: [x, z, ground, …] in metres of the tile */
export function drawPier(to, S, { x, z, y, nx, nz, w, feet }) {
  const { box, sol, hi, paint, ox, oz } = to, [c, l] = paint(S.pier || S.main), { kind } = S.piers, thick = kind == 'wall' ? .9 : S.foot ? .24 : .52, wide = kind == 'wall' ? max(.6, w * .86) : kind == 'single' && !S.foot ? min(2.6, w * .5) : thick;
  if (kind != 'wall' && !S.foot || feet.length > 3) box(x, z, nx, nz, w * .9, .6, y - .9, y + .06, c, l, c, l, true);
  for (let i = 0; i < feet.length; i += 3) { const [a, b, g] = feet.slice(i, i + 3); box(a, b, nx, nz, wide, thick, g - 1, y + .06, c, l); if (!hi) sol.push({ x: a + ox, z: b + oz, y0: g - 1, y1: y, hx: thick, hz: wide, s: nx, c: nz }); }
}
