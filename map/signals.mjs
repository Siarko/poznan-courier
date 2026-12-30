// Stop lines, signal posts, and where bus and tram routes cross junctions, from the finished tiles and traffic.json. Run it last.
// usage: node signals.mjs DIR   (writes DIR/signals.json; it only fits the traffic.json it was made from)
import fs from 'fs'; import { createFlow, readStreets, readRoutes, turnRound } from '../game/city/flow.js'; import { createJunctions, lanes } from '../game/city/junctions.js';
const T = 500, R = 9000, dir = process.argv[2], read = f => JSON.parse(fs.readFileSync(dir + '/' + f)), { min, max, abs, hypot, floor, round } = Math;
const D = read('traffic.json'), E = readStreets(D), lines = readRoutes(D), flow = createFlow(E, read('flow.json'), { reach: 500, limit: 200 }), net = createJunctions(E, flow);

class Grid {
  constructor() { this.m = new Map(); }
  add(x, z, o) { const k = floor(x / 20) * 4096 + floor(z / 20), l = this.m.get(k); l ? l.push(o) : this.m.set(k, [o]); }
  *near(x, z, r) { for (let i = floor((x - r) / 20); i <= floor((x + r) / 20); i++) for (let j = floor((z - r) / 20); j <= floor((z + r) / 20); j++) yield* this.m.get(i * 4096 + j) || []; }
}
const zebras = new Grid(), posts = new Grid(), roads = new Grid();
for (const f of fs.readdirSync(dir).filter(f => /^r\d.*json$/.test(f))) for (const t of read(f)) {
  const ox = t.i * T - R, oz = t.j * T - R; for (const q of t.x) zebras.add(q[0] / 10 + ox, q[1] / 10 + oz, [q[0] / 10 + ox, q[1] / 10 + oz]); for (const q of t.s) posts.add(q[0] / 10 + ox, q[1] / 10 + oz, [q[0] / 10 + ox, q[1] / 10 + oz]);
  for (const r of t.r) if (!(r[3] & 2) && !(r[3] & 512) && (r[0] < 5 || r[0] > 7)) for (let i = 6; i < r.length; i += 2) { const a = [r[i - 2] / 10 + ox, r[i - 1] / 10 + oz], b = [r[i] / 10 + ox, r[i + 1] / 10 + oz], n = max(1, Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; roads.add(x, z, [x, z, r[1] / 20]); } }
}
/* point `back` metres before the end of an approach and `side` metres to the right of its axis: x, y, z, direction */
function on(q, d, s, side) { s = min(q.L, max(0, d > 0 ? s : q.L - s)); let i = 1; while (i < q.n - 1 && q.l[i] < s) i++; const a = i * 3, l = q.l[i] - q.l[i - 1] || 1e-6, t = (s - q.l[i - 1]) / l, p = q.p, dx = (p[a] - p[a - 3]) / l * d, dz = (p[a + 2] - p[a - 1]) / l * d; return [p[a - 3] + (p[a] - p[a - 3]) * t - dz * side, p[a - 2] + (p[a + 1] - p[a - 2]) * t, p[a - 1] + (p[a + 2] - p[a - 1]) * t + dx * side, dx, dz]; }
/* how far before the end of the approach something stands, looking only at things beside or on its carriageway */
function farthest(grid, a, reach, side) { let best = 0; const { q, d } = a, n = grid.near(on(q, d, q.L, 0)[0], on(q, d, q.L, 0)[2], reach); for (const [x, z] of n) for (let b = 0; b < min(reach, q.L); b += .5) { const p = on(q, d, q.L - b, 0), v = (x - p[0]) * -p[4] + (z - p[2]) * p[3], u = (x - p[0]) * p[3] + (z - p[2]) * p[4]; if (abs(u) < .4 && abs(v) < q.w / 2 + side) best = max(best, b); } return best; }

/* bus routes that mostly run against one-way streets are listed backwards */
const oneWay = new Grid(), flip = []; for (const q of E) if (q.one) for (let s = 0; s < q.L; s += 4) { const p = on(q, 1, s, 0); oneWay.add(p[0], p[2], [...p, q.w]); }
lines.forEach((r, i) => { if (r.k != 'b') return; let against = 0; for (let s = 0; s < r.L; s += 6) { const [x, , z, dx, dz] = on(r, 1, s, 0); let near = 1e9, dot = 0; for (const [u, , v, ex, ez, w] of oneWay.near(x, z, 8)) { const d = hypot(u - x, v - z); if (d < w / 2 + 2 && d < near) { near = d; dot = dx * ex + dz * ez; } } if (dot < -.8) against += 6; } if (against > r.L * .25) { flip.push(i); turnRound(r); } });

const stop = {}, out = [], count = { lit: 0, approaches: 0, posts: 0, hidden: 0, passages: 0 }, moves = new Map();
for (const J of net.list) {
  if (!J.approaches.some(a => net.gate[a.k])) continue; const all = J.approaches.map(a => net.routes(a).flatMap(p => { const n = max(lanes(a.q, a.d), ...p.map(o => lanes(...o))); return Array.from({ length: n }, (_, i) => net.movement(a, p, n > 1 ? i / (n - 1) : 1)); })); moves.set(J, all);
  J.approaches.forEach((a, i) => {
    let clash = -2; for (const m of all[i]) all.forEach((l, j) => { if (j != i) for (const o of l) { const z = net.zone(m, o); if (z) clash = max(clash, -z[0]); } });
    let s = clash + 1.5; if (J.lit) { const z = farthest(zebras, a, 30, 1), p = farthest(posts, a, 27, 2.5); if (z && z < s + 12) s = max(s, z + 3); if (p && p < s + 12) s = max(s, p); }
    a.stop = min(max(s, 1), max(1, a.room - 5), 29); stop[a.k] = round(a.stop * 10);
  });
}
/* a car waiting at a stop line must not stand in the way of a tram or of a turning bus */
const at = new Grid(); for (const J of moves.keys()) { J.r = max(...J.nodes.map(n => hypot(n.x - J.x, n.z - J.z))) + 26; at.add(J.x, J.z, J); }
for (const r of [...lines, ...lines]) if (r.k != 'p') for (let s = 0; s < r.L; s += 1.5) { // twice, because a line moved back may reach the next rails
  const [x, y, z, dx, dz] = on(r, 1, s, 0); for (const J of at.near(x, z, 90)) if (hypot(x - J.x, z - J.z) < J.r) for (const a of J.approaches) if (abs(a.x * dx + a.z * dz) < .92) for (const m of moves.get(J)[J.approaches.indexOf(a)]) {
    const B = m.box; if (x < B[0] - 2.4 || x > B[2] + 2.4 || z < B[1] - 2.4 || z > B[3] + 2.4) continue; for (let i = max(0, Math.ceil(min(-24, -a.stop - 1) - m.from)); m.from + i < -a.stop + 2.5; i++) if ((m.p[i * 3] - x) ** 2 + (m.p[i * 3 + 2] - z) ** 2 < 5.8 && abs(m.p[i * 3 + 1] - y) < 3.5) { a.stop = min(max(a.stop, 2.5 - m.from - i), max(1, a.room - 5)); stop[a.k] = round(a.stop * 10); break; }
  }
}
/* signal posts: right of the carriageway at the stop line, and left of it on wide one-way streets */
for (const J of net.list) if (J.lit && moves.has(J)) {
  count.lit++; const G = net.groups(J); for (const a of J.approaches) {
    count.approaches++; let placed = 0; for (const side of a.q.one && a.q.w > 6 ? [1, -1] : [1]) {
      let spot = null; for (const ahead of [0, 1, 2, -1, -2, 3.5, -4, 5, -6]) { for (const off of [.9, 1.5, 2.3]) { const p = on(a.q, a.d, a.q.L - max(.5, a.stop - .8 + ahead), side * (a.q.w / 2 + off)); let ok = true; for (const [x, z, w] of roads.near(p[0], p[2], 12)) if (hypot(x - p[0], z - p[2]) < w + .35) { ok = false; break; } if (ok) { spot = p; break; } } if (spot) break; }
      if (!spot) continue; placed++; count.posts++; out.push(round(spot[0] * 10), round(spot[2] * 10), round(spot[1] * 100), round(Math.atan2(-spot[3], -spot[4]) * 100), J.i, a.group);
    } if (!placed) count.hidden++;
  }
}
/* routes: [junction, group, first metre of the crossing (the front stops there), last metre] */
const paths = lines.map(r => {
  if (r.k == 'p') return []; const runs = new Map(), done = [];
  for (let s = 0; s < r.L; s += 1.5) {
    const [x, y, z, dx, dz] = on(r, 1, s, 0); for (const J of at.near(x, z, 90)) {
      if (hypot(x - J.x, z - J.z) > J.r) continue; let hit = false;
      for (const l of moves.get(J)) for (const m of l) { const B = m.box; if (hit || x < B[0] - 2.4 || x > B[2] + 2.4 || z < B[1] - 2.4 || z > B[3] + 2.4) continue; const i0 = max(0, Math.ceil(-m.a.stop - m.from)), i1 = min(m.n, Math.ceil(m.out + 6 - m.from)); for (let i = i0; i < i1; i++) if ((m.p[i * 3] - x) ** 2 + (m.p[i * 3 + 2] - z) ** 2 < 5.8 && abs(m.p[i * 3 + 1] - y) < 3.5) { hit = true; break; } }
      if (!hit) continue; const o = runs.get(J); if (o && s - o.s1 < 20) o.s1 = s; else { const n = { J, s0: s, s1: s, dx, dz }; runs.set(J, n); done.push(n); }
    }
  }
  return done.sort((a, b) => a.s0 - b.s0).flatMap(({ J, s0, s1, dx, dz }) => {
    let group = -1, best = .6; if (J.lit) { net.groups(J); for (const w of [1, -1]) if (group < 0) for (const a of J.approaches) { const v = (a.x * dx + a.z * dz) * w; if (v > best) { best = v; group = a.group; } } }
    count.passages++; return [J.i, group, round(max(0, s0 - (r.k == 't' ? 2.5 : .5)) * 10), round((s1 + 1) * 10)];
  });
});
/* where streets and bus routes cross rails: [from, to, route, metre of that route] */
const rails = new Grid(), RAIL = 1.8; lines.forEach((r, n) => { if (r.k != 'b') for (let i = 1; i < r.n; i++) { const a = i * 3, x = r.p[a - 3], z = r.p[a - 1], u = r.p[a] - x, v = r.p[a + 2] - z, l = hypot(u, v), m = max(1, Math.ceil(l / 20)); if (l) for (let k = 0; k < m; k++) rails.add(x + u * k / m, z + v * k / m, [n, r.k, x + u * k / m, r.p[a - 2] + (r.p[a + 1] - r.p[a - 2]) * k / m, z + v * k / m, u / m, v / m, r.l[i - 1] + l * k / m, l / m]); } });
function crossings(q, from, to, side) {
  const found = []; for (let i = 1; i < q.n; i++) {
    const a = i * 3, x = q.p[a - 3], z = q.p[a - 1], u = q.p[a] - x, v = q.p[a + 2] - z, l = q.l[i] - q.l[i - 1]; if (!l) continue; const seen = new Set();
    for (let k = 0; k <= l; k += 15) for (const o of rails.near(x + u * k / l, z + v * k / l, 38)) { if (seen.has(o)) continue; seen.add(o); const [n, kind, X, Y, Z, U, V, s, L] = o, D = u * V - v * U, sin = abs(D) / (l * L), t = ((X - x) * V - (Z - z) * U) / D, w = ((X - x) * v - (Z - z) * u) / D; if (sin < .3 || t < 0 || t >= 1 || w < 0 || w >= 1 || abs(q.p[a - 2] + (q.p[a + 1] - q.p[a - 2]) * t - Y) > 3) continue; const m = q.l[i - 1] + l * t, r = (kind == 'p' ? 2.6 : RAIL) / sin + side * Math.sqrt(1 - sin * sin) / sin; if (m > from && m < to) found.push([m - r, m + r, n, s + L * w]); }
  } return found.sort((a, b) => a[0] - b[0]);
}
const tracks = {}, routeTracks = {}, pack = l => l.flatMap(o => o.map((v, i) => i == 2 ? v : round(v * 10))); let level = 0;
for (const q of E) for (const d of q.one ? [1] : [1, -1]) { // those inside a junction belong to its passages
  if (net.inner[q.i]) continue; const k = flow.id(q, d), J = net.gate[k]?.J, back = net.gate[flow.id(q, -d)], l = crossings(q, 0, q.L, q.w / 4).map(([a, b, n, s]) => d > 0 ? [a, b, n, s] : [q.L - b, q.L - a, n, s]).filter(([a, b]) => b < q.L - (J ? net.gate[k].stop : 0) + .5 && a > -1).sort((a, b) => a[0] - b[0]); if (l.length) { tracks[k] = pack(l); level += l.length; }
}
lines.forEach((r, i) => { if (r.k != 'b') return; const l = crossings(r, 0, r.L, 0).filter(([a, b]) => { for (let j = 0; j < paths[i].length; j += 4) if (a < paths[i][j + 3] / 10 && b > paths[i][j + 2] / 10) return false; return true; }); if (l.length) routeTracks[i] = pack(l); });
fs.writeFileSync(dir + '/signals.json', JSON.stringify({ streets: E.length, stop, posts: out, routes: paths, flip, tracks, routeTracks })); console.log(count, 'rail crossings', level, 'turned routes', flip.length, 'roundabout streets', net.ring.reduce((a, b) => a + b, 0), 'MB', fs.statSync(dir + '/signals.json').size / 1e6);
