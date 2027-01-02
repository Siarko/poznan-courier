/* Where vehicles stop before junctions, where signals stand and where bus and tram routes cross junctions and rails.
   map/signals.mjs works it out for the whole map, network.js again for junctions with changed streets. No three.js. */
import { lanes } from './junctions.js';
const { min, max, abs, hypot, floor, round, ceil } = Math, RAIL = 1.8;

export class Grid {
  constructor() { this.m = new Map(); }
  add(x, z, o) { const k = floor(x / 20) * 4096 + floor(z / 20), l = this.m.get(k); l ? l.push(o) : this.m.set(k, [o]); }
  *near(x, z, r) { for (let i = floor((x - r) / 20); i <= floor((x + r) / 20); i++) for (let j = floor((z - r) / 20); j <= floor((z + r) / 20); j++) yield* this.m.get(i * 4096 + j) || []; }
}
/* point `back` metres before the end of an approach and `side` metres to the right of the middle of its carriageway: x, y, z, direction */
export function on(q, d, s, side) { side += (q.mid || 0) * d; s = min(q.L, max(0, d > 0 ? s : q.L - s)); let i = 1; while (i < q.n - 1 && q.l[i] < s) i++; const a = i * 3, l = q.l[i] - q.l[i - 1] || 1e-6, t = (s - q.l[i - 1]) / l, p = q.p, dx = (p[a] - p[a - 3]) / l * d, dz = (p[a + 2] - p[a - 1]) / l * d; return [p[a - 3] + (p[a] - p[a - 3]) * t - dz * side, p[a - 2] + (p[a + 1] - p[a - 2]) * t, p[a - 1] + (p[a + 2] - p[a - 1]) * t + dx * side, dx, dz]; }
/* how far before the end of the approach something stands, looking only at things beside or on its carriageway */
export function farthest(grid, a, reach, side) { let best = 0; const { q, d } = a, n = grid.near(on(q, d, q.L, 0)[0], on(q, d, q.L, 0)[2], reach); for (const [x, z] of n) for (let b = 0; b < min(reach, q.L); b += .5) { const p = on(q, d, q.L - b, 0), v = (x - p[0]) * -p[4] + (z - p[2]) * p[3], u = (x - p[0]) * p[3] + (z - p[2]) * p[4]; if (abs(u) < .4 && abs(v) < q.w / 2 + side) best = max(best, b); } return best; }
/* carriageways as points every two metres: [x, z, half of the width] */
export function strew(grid, l, half) { for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], n = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; grid.add(x, z, [x, z, half]); } } }

/* lines: all routes. Junctions are worked on after examine(J) */
export function createRules({ net, flow, lines }) {
  const moves = new Map(), at = new Grid(), limit = a => max(1, a.room - 5), ONE = 1.5;
  /* metres along a route from a place to where the next junction can begin; only worth it when a few junctions are worked on */
  const hop = (x, z) => { if (moves.size > 100) return ONE; let d = 1e9; for (const J of moves.keys()) { d = min(d, hypot(x - J.x, z - J.z) - J.r); if (d < ONE) return ONE; } return floor(d / ONE) * ONE; };
  function examine(J) { if (!J.approaches.length) return null; const all = J.approaches.map(a => net.routes(a).flatMap(p => { if (p[0][0].via) return [net.movement(a, p, p[0][0].from)]; const n = max(lanes(a.q, a.d), ...p.map(o => lanes(...o))); return Array.from({ length: n }, (_, i) => net.movement(a, p, n > 1 ? i / (n - 1) : 1)); })); moves.set(J, all); J.r = max(...J.nodes.map(n => hypot(n.x - J.x, n.z - J.z))) + 26; at.add(J.x, J.z, J); return all; }
  /* the front of a waiting car: before all paths that cross its own, and before a zebra or a signal */
  function stopLine(J, i, zebras, posts) {
    const a = J.approaches[i], all = moves.get(J); let clash = -2; for (const m of all[i]) all.forEach((l, j) => { if (j != i) for (const o of l) { const z = net.zone(m, o); if (z) clash = max(clash, -z[0]); } });
    let s = clash + 1.5; if (J.lit) { const z = farthest(zebras, a, 30, 1), p = farthest(posts, a, 27, 2.5); if (z && z < s + 12) s = max(s, z + 3); if (p && p < s + 12) s = max(s, p); }
    a.stop = min(max(s, 1), limit(a), 29);
  }
  /* a car waiting at a stop line must not stand in the way of a tram or of a turning bus, but there is no room for that on a roundabout, where routes follow its bend; moved(a) hears of every change */
  function clearRoute(r, moved) {
    if (r.k == 'p') return; for (let s = 0, step; s < r.L; s += step) {
      const [x, y, z, dx, dz] = on(r, 1, s, 0); step = hop(x, z); if (step > ONE) continue; for (const J of at.near(x, z, 90)) if (hypot(x - J.x, z - J.z) < J.r) for (const a of J.approaches) if (!a.ring && abs(a.x * dx + a.z * dz) < .92) for (const m of moves.get(J)[J.approaches.indexOf(a)]) {
        const B = m.box; if (x < B[0] - 2.4 || x > B[2] + 2.4 || z < B[1] - 2.4 || z > B[3] + 2.4) continue; for (let i = max(0, ceil(min(-24, -a.stop - 1) - m.from)); m.from + i < -a.stop + 2.5; i++) if ((m.p[i * 3] - x) ** 2 + (m.p[i * 3 + 2] - z) ** 2 < 5.8 && abs(m.p[i * 3 + 1] - y) < 3.5) { a.stop = min(max(a.stop, 2.5 - m.from - i), limit(a)); moved(a); break; }
      }
    }
  }
  /* signals: right of the carriageway at the stop line, and left of it on wide one-way streets; roads: see strew(). [x, z in decimetres, height in cm, direction × 100, junction, group] */
  function postsOf(a, roads) {
    const out = []; for (const side of a.q.one && a.q.w > 6 ? [1, -1] : [1]) {
      let spot = null; for (const ahead of [0, 1, 2, -1, -2, 3.5, -4, 5, -6]) { for (const off of [.9, 1.5, 2.3]) { const p = on(a.q, a.d, a.q.L - max(.5, a.stop - .8 + ahead), side * (a.q.w / 2 + off)); let ok = true; for (const [x, z, w] of roads.near(p[0], p[2], 12)) if (hypot(x - p[0], z - p[2]) < w + .35) { ok = false; break; } if (ok) { spot = p; break; } } if (spot) break; }
      if (spot) out.push([round(spot[0] * 10), round(spot[2] * 10), round(spot[1] * 100), round(Math.atan2(-spot[3], -spot[4]) * 100), a.J.i, a.group]);
    } return out;
  }
  /* crossings of a route: [junction, group, first metre of the crossing (the front stops there), last metre], in decimetres */
  function passages(r) {
    if (r.k == 'p') return []; const runs = new Map(), done = [];
    for (let s = 0, step; s < r.L; s += step) {
      const [x, y, z, dx, dz] = on(r, 1, s, 0); step = hop(x, z); if (step > ONE) continue; for (const J of at.near(x, z, 90)) {
        if (hypot(x - J.x, z - J.z) > J.r) continue; let hit = false;
        for (const l of moves.get(J)) for (const m of l) { const B = m.box; if (hit || x < B[0] - 2.4 || x > B[2] + 2.4 || z < B[1] - 2.4 || z > B[3] + 2.4) continue; const i0 = max(0, ceil(-m.a.stop - m.from)), i1 = min(m.n, ceil(m.out + 6 - m.from)); for (let i = i0; i < i1; i++) if ((m.p[i * 3] - x) ** 2 + (m.p[i * 3 + 2] - z) ** 2 < 5.8 && abs(m.p[i * 3 + 1] - y) < 3.5) { hit = true; break; } }
        if (!hit) continue; const o = runs.get(J); if (o && s - o.s1 < 20) o.s1 = s; else { const n = { J, s0: s, s1: s, dx, dz }; runs.set(J, n); done.push(n); }
      }
    }
    return done.sort((a, b) => a.s0 - b.s0).map(({ J, s0, s1, dx, dz }) => {
      let group = -1, best = .6; if (J.lit) { net.groups(J); for (const w of [1, -1]) if (group < 0) for (const a of J.approaches) { const v = (a.x * dx + a.z * dz) * w; if (v > best) { best = v; group = a.group; } } }
      return [J.i, group, round(max(0, s0 - (r.k == 't' ? 2.5 : .5)) * 10), round((s1 + 1) * 10)];
    });
  }
  let rails = null; const railGrid = () => { if (rails) return rails; rails = new Grid(); lines.forEach((r, n) => { if (r.k != 'b') for (let i = 1; i < r.n; i++) { const a = i * 3, x = r.p[a - 3], z = r.p[a - 1], u = r.p[a] - x, v = r.p[a + 2] - z, l = hypot(u, v), m = max(1, ceil(l / 20)); if (l) for (let k = 0; k < m; k++) rails.add(x + u * k / m, z + v * k / m, [n, r.k, x + u * k / m, r.p[a - 2] + (r.p[a + 1] - r.p[a - 2]) * k / m, z + v * k / m, u / m, v / m, r.l[i - 1] + l * k / m, l / m]); } }); return rails; };
  /* where a street or a bus route crosses rails: [from, to, route, metre of that route] */
  function railsOn(q, side) {
    const found = [], rails = railGrid(); for (let i = 1; i < q.n; i++) {
      const a = i * 3, x = q.p[a - 3], z = q.p[a - 1], u = q.p[a] - x, v = q.p[a + 2] - z, l = q.l[i] - q.l[i - 1]; if (!l) continue; const seen = new Set();
      for (let k = 0; k <= l; k += 15) for (const o of rails.near(x + u * k / l, z + v * k / l, 38)) { if (seen.has(o)) continue; seen.add(o); const [n, kind, X, Y, Z, U, V, s, L] = o, D = u * V - v * U, sin = abs(D) / (l * L), t = ((X - x) * V - (Z - z) * U) / D, w = ((X - x) * v - (Z - z) * u) / D; if (sin < .3 || t < 0 || t >= 1 || w < 0 || w >= 1 || abs(q.p[a - 2] + (q.p[a + 1] - q.p[a - 2]) * t - Y) > 3) continue; const m = q.l[i - 1] + l * t, r = (kind == 'p' ? 2.6 : RAIL) / sin + side * Math.sqrt(1 - sin * sin) / sin; if (m > 0 && m < q.L) found.push([m - r, m + r, n, s + L * w]); }
    } return found.sort((a, b) => a[0] - b[0]);
  }
  const pack = l => l.flatMap(o => o.map((v, i) => i == 2 ? v : round(v * 10)));
  /* the same for one direction of a street; those inside a junction belong to its passages */
  function tracksOf(q, d) { const g = net.gate[flow.id(q, d)]; return pack(railsOn(q, q.w / 4).map(([a, b, n, s]) => d > 0 ? [a, b, n, s] : [q.L - b, q.L - a, n, s]).filter(([a, b]) => b < q.L - (g ? g.stop : 0) + .5 && a > -1).sort((a, b) => a[0] - b[0])); }
  const routeTracksOf = (r, cross) => pack(railsOn(r, 0).filter(([a, b]) => { for (let j = 0; j < cross.length; j += 4) if (a < cross[j + 3] / 10 && b > cross[j + 2] / 10) return false; return true; }));
  return { moves, examine, stopLine, clearRoute, postsOf, passages, tracksOf, routeTracksOf };
}
