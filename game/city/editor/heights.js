/* Streets above the ground: what is too steep or too low, and the stretch that a bridge of its own can carry. No three.js. */
import { DRIVEN, lengths, lineDistance, pathOf, reach } from '../roads.js';
const { max, abs, ceil } = Math, EVERY = 12;
export const STEEP = 12, CLEAR = 4.2, TALL = 2.5; // per cent; metres: what a lorry needs under a street; higher than this above the ground a street can have a bridge

/* level(q, x, z): height of a street there; nearby: [[id, street], …]. { steep: { i: the point before, slope: per cent, needs: metres } or null, low: { id, room: metres } or null } */
export function faultsOf(id, q, level, nearby) {
  const out = { steep: null, low: null }; if (q.type == 'line' || q.points.every(p => p.y == null || p.in)) return out;
  const { xy, at } = pathOf(q), s = lengths(xy), heights = q.points.map(p => p.y ?? level(q, p.x, p.z)), drives = q => q.sections.some(k => k.strips.some(t => DRIVEN.has(t.kind) || t.kind == 'track'));
  for (let i = 0; i + 1 < q.points.length; i++) { const a = q.points[i], b = q.points[i + 1]; if (a.in || b.in || a.y == null && b.y == null) continue; const d = abs(heights[i + 1] - heights[i]), slope = d / max(.1, s[at[i + 1]] - s[at[i]]) * 100; if (slope > STEEP && !(out.steep?.slope > slope)) out.steep = { i, slope, needs: ceil(d / STEEP * 100) }; }
  for (const [other, k] of nearby) {
    if (other == id || k.type == 'line' || k.deck) continue; const line = pathOf(k).xy, both = drives(k), mine = drives(q);
    along(xy, s, 3, (x, z) => { if (lineDistance(line, x, z) > reach(k) * .8) return; const d = level(q, x, z) - level(k, x, z); if (abs(d) < 1 || !(d > 0 ? both : mine) || abs(d) >= CLEAR || out.low?.room <= abs(d)) return; out.low = { id: other, room: abs(d) }; });
  }
  return out;
}
function along(xy, s, gap, f) { const L = s.at(-1), n = max(1, ceil(L / gap)); let i = 1; for (let k = 0; k <= n; k++) { const u = L * k / n; while (i < xy.length - 1 && s[i] < u) i++; const [a, b] = [xy[i - 1], xy[i]], t = (u - s[i - 1]) / (s[i] - s[i - 1] || 1); f(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, u, i); } }

/* parts of the street that stand high on nothing but their own slab: [[from, to] in metres, …]; on(i): does the piece after the point i lie on a bridge or in a tunnel */
export function highParts(q, high, ground, on) {
  const { xy, at } = pathOf(q), s = lengths(xy), out = []; let run = null, n = 0;
  along(xy, s, 1, (x, z, u) => { while (n < at.length - 2 && s[at[n + 1]] < u) n++; const y = on(n) ? null : high?.(x, z); if (y != null && y - ground(x, z) > TALL) { if (run) run[1] = u; else out.push(run = [u, u]); } else run = null; });
  return out.filter(([a, b]) => b - a > 6);
}
/* points for a bridge under that part of the street; level(x, z): height of its surface */
export function pathUnder(q, [a, b], level) {
  const { xy, at } = pathOf(q), s = lengths(xy), w = reach(q) * 2 + .6, marks = at.map(i => s[i]).filter(u => u > a + 2 && u < b - 2), stops = [a, ...marks, b], all = []; stops.forEach((u, i) => { if (!i) return all.push(u); const v = stops[i - 1], n = ceil((u - v) / EVERY); for (let k = 1; k <= n; k++) all.push(v + (u - v) * k / n); });
  return all.map(u => { let i = 1; while (i < s.length - 1 && s[i] < u) i++; const t = (u - s[i - 1]) / (s[i] - s[i - 1] || 1), x = xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * t, z = xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * t; return { x, z, y: level(x, z), w }; });
}
