/* Links between lanes that people made: for one way into a junction, or into any other node, the whole list of the lanes that it leads on to. Kept among the objects of edits.json; no three.js.
   { id, kind: 'links', who: a key of WHO, hub: the junction is many nodes, from: END, to: [END + { lanes: LINKS }, …] all ways out that there were, also those that nothing leads to }
   END: { way: id of the curve, x, z: its node, at: point of the curve there, spot: [x, z, dx, dz] a place on it and the way one drives there, n: how many lanes go that way }
   LINKS: [[lane from, lane to, both counted from the left as the driver sees them, cut before the node, cut after it, metres, bends or nothing], …]; bends: [[part of the way from one end of the link to the other, distance to the right as a part of that way], …]
   A way in whose number of lanes has changed, and a way out like that or one that is new, go back to the usual links (lane-links.js). */
import { DRIVEN, isCurve, after } from './roads.js'; import { laneOffset } from './junctions.js';
const { min, max, abs, hypot, round, atan2 } = Math, NEAR = 1.5, FAR = 25, MOST = 6; // metres: from a remembered node to the one of now; from the place on a street to its end; the most bends
export const WHO = { car: { fits: q => DRIVEN.has(q.kind), bits: 33 }, tram: { fits: q => q.layer == 4, bits: 8 }, rail: { fits: q => q.layer == 5, bits: 16 } }; // bits of `allow` in graph.js
export const isLinks = q => q.kind == 'links';
export function checkLinks(q) {
  const n = l => l.every(Number.isFinite), end = e => e && typeof e.way == 'string' && n([e.x, e.z]) && Array.isArray(e.spot) && e.spot.length == 4 && n(e.spot) && e.n > 0, link = l => Array.isArray(l) && n(l.slice(0, 4)) && l.length > 3 && (l[4] == null || Array.isArray(l[4]) && l[4].length <= MOST && l[4].every(p => Array.isArray(p) && p.length == 2 && n(p)));
  if (!WHO[q.who] || !end(q.from) || !Array.isArray(q.to) || !q.to.every(e => end(e) && Array.isArray(e.lanes) && e.lanes.every(link))) throw new Error('damaged links ' + q.id);
}
/* numbers of the lanes of a cross-section on which somebody goes along the line (1) or back (-1), from the left */
export function seatsOf(form, d, who) { const l = []; form.lanes.forEach((q, k) => { if (WHO[who].fits(q) && (!q.dir || q.dir == d)) l.push(k); }); return d > 0 ? l : l.reverse(); }

/* The curve from place a to place b, each { x, y, z, dx, dz: away from the node }, through the bends: [[x, y, z], …] */
export function curveOf(a, b, bends) {
  const X = b.x - a.x, Z = b.z - a.z, D = hypot(X, Z); if (D < .02) return [[a.x, a.y, a.z], [b.x, b.y, b.z]];
  if (bends?.length) {
    const P = [[a.x, a.z], ...bends.map(([u, v]) => [a.x + X * u - Z * v, a.z + Z * u + X * v]), [b.x, b.z]], L = P.map((p, i) => i ? hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0), last = P.length - 1, whole = L.reduce((s, v) => s + v, 0) || 1, T = P.map((p, i) => { if (!i) return [-a.dx, -a.dz]; if (i == last) return [b.dx, b.dz]; const x = P[i + 1][0] - P[i - 1][0], z = P[i + 1][1] - P[i - 1][1], l = hypot(x, z) || 1; return [x / l, z / l]; }), out = []; let run = 0;
    for (let i = 1; i <= last; i++) { const p = P[i - 1], q = P[i], s = T[i - 1], t = T[i], l = L[i], n = min(16, max(4, round(l / 1.3))); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const v = k / n, h = v * v * (3 - 2 * v), m = v * (1 - v) * (1 - v) * l, w = v * v * (v - 1) * l; out.push([p[0] + (q[0] - p[0]) * h + s[0] * m + t[0] * w, a.y + (b.y - a.y) * (run + l * v) / whole, p[1] + (q[1] - p[1]) * h + s[1] * m + t[1] * w]); } run += l; } return out;
  }
  /* handles that reach towards the place where both directions meet do not overshoot a corner */
  const cos = -a.dx * b.dx - a.dz * b.dz, sin = a.dz * b.dx - a.dx * b.dz; let k = D * .4, m = k; if (abs(sin) > .2) { const s = (X * b.dz - Z * b.dx) / sin, t = (X * a.dz - Z * a.dx) / sin; if (s > 0 && t > 0) { k = min(s * .6, D); m = min(t * .6, D); } } const n = min(16, max(cos > .97 ? 2 : 8, round(D / 1.3))), out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, E = t * t * t; out.push([A * a.x + B * (a.x - a.dx * k) + C * (b.x - b.dx * m) + E * b.x, a.y + (b.y - a.y) * t, A * a.z + B * (a.z - a.dz * k) + C * (b.z - b.dz * m) + E * b.z]); } return out;
}

/* ---- in the graph ---- */
/* points of changed curves that the ends of links stand at */
export function movedPoints(edits) { const at = new Set(edits.filter(isLinks).flatMap(q => [q.from, ...q.to].map(e => e.at)).filter(Boolean)), m = new Map(); if (at.size) for (const e of edits) if (isCurve(e)) for (const p of after(e)?.points || []) if (at.has(p.id)) m.set(p.id, p); return m; }
/* g.links: [{ id, who, hub, a: [line, direction], to: [{ b, lanes, odd: its lanes are not what they were }, …] }, …]; g.placed: [id, a, [b or null, …]] for every rule, also one that rests */
export function graphLinks(g, edits) {
  g.links = []; g.placed = []; const l = edits.filter(isLinks); if (!l.length) return; const points = movedPoints(edits), ways = new Set(l.flatMap(q => [q.from, ...q.to].map(e => e.way))), of = new Map(), taken = new Set(); for (let i = 0; i < g.way.length; i++) { const id = g.ids[g.way[i]]; if (ways.has(id)) of.has(id) ? of.get(id).push(i) : of.set(id, [i]); }
  const place = (e, into) => { const node = points.get(e.at) || e, [x, z, dx, dz] = e.spot; let best = null, d = 1e9; for (const i of of.get(e.way) || []) for (const end of [0, 1]) { const n = end ? g.to[i] : g.from[i]; if (hypot(g.X[n] - node.x, g.Z[n] - node.z) > NEAR) continue; const s = end ? g.start[i + 1] - 1 : g.start[i], k = end ? s - 1 : s + 1, u = g.px[k] - g.px[s], v = g.pz[k] - g.pz[s], w = hypot(u, v) || 1, same = (u * dx + v * dz) / w * (into ? -1 : 1), far = hypot(g.px[s] + u / w * 4 - x, g.pz[s] + v / w * 4 - z) - same; if (far < d) { d = far; best = [i, (end == 1) == into ? 1 : -1]; } } return best; };
  const seats = (b, who) => seatsOf(g.forms[g.form[b[0]]], b[1], who).length;
  for (const q of l) { const a = place(q.from, true), to = q.to.map(e => place(e, false)), key = a && a.join() + q.who; g.placed.push([q.id, a, to]); if (!a || taken.has(key) || seats(a, q.who) != q.from.n) continue; taken.add(key); g.links.push({ id: q.id, who: q.who, hub: !!q.hub, a, to: q.to.flatMap((e, k) => to[k] ? [{ b: to[k], lanes: e.lanes, odd: seats(to[k], q.who) != e.n }] : []) }); }
}

/* ---- for routes: Map(state → [{ bits, hub, known: Set(states), ways: [states] }, …]), state as in routing.js ---- */
const state = ([i, d]) => i * 2 + (d < 0);
export function leadsOf(links) { if (!links?.length) return null; const m = new Map(); for (const q of links) { const k = state(q.a), l = m.get(k) || []; l.push({ bits: WHO[q.who].bits, hub: q.hub, known: new Set(q.to.filter(e => !e.odd).map(e => state(e.b))), ways: q.to.filter(e => e.odd ? q.hub : e.lanes.length).map(e => state(e.b)) }); m.set(k, l); } return m; }

/* ---- in the streets of the traffic ---- */
/* E: streets; place: from placeIn in rules.js. As g.links, for cars only. Links between places of one street, and those far from the end of a street, are left out: there is no node there */
export function streetLinks(E, edits, place) {
  const out = []; for (const q of edits) {
    if (!isLinks(q) || q.who != 'car') continue; const at = (e, into) => { const o = place(e.spot); if (!o) return null; const [s, d] = o, k = (d > 0 == into ? s.n - 1 : 0) * 3; return s.one && d < 0 || hypot(s.p[k] - e.spot[0], s.p[k + 2] - e.spot[1]) > FAR ? null : [s.i, d]; }, count = ([i, d]) => (d > 0 ? E[i].fwd : E[i].back) || (E[i].one || !E[i].fwd && !E[i].back ? 1 : 0), changed = (b, n) => E[b[0]].was == null && E[b[0]].day && count(b) != n;
    const a = at(q.from, true); if (!a || changed(a, q.from.n)) continue; const to = q.to.flatMap(e => { const b = at(e, false); return b && b[0] != a[0] ? [{ b, lanes: e.lanes, n: e.n, odd: changed(b, e.n) }] : []; }); if (to.some(e => e.lanes.length && !e.odd)) out.push({ id: q.id, who: 'car', hub: !!q.hub, n: q.from.n, a, to });
  } return out;
}
/* The links as short one-way streets for the traffic: Map(number of a street * 2 + (1 against it) → { known: Set(such numbers), ways: [street, …] }).
   Such a street has `via: true`, `to`: [street, direction] where it leads, `from` and `ln`: places across the carriageway before and after it, `cut`: metres that its curve takes from the ends of both streets; at(s): place on the curve, s from -cut[0] to L + cut[1] */
export function linkStreets(E, links) {
  const out = new Map(); let i = E.length;
  const end = (q, d, into, ln, cut) => { cut = min(cut, q.L * .45); const far = d > 0 == into ? q.L - cut : cut; let k = 1; while (k < q.n - 1 && q.l[k] < far) k++; const a = k * 3 - 3, l = q.l[k] - q.l[k - 1] || 1e-6, t = (far - q.l[k - 1]) / l, p = q.p, x = (p[a + 3] - p[a]) / l * d, z = (p[a + 5] - p[a + 2]) / l * d, o = laneOffset(q, d, ln), s = into ? -1 : 1; return { cut, x: p[a] + (p[a + 3] - p[a]) * t - z * o, y: p[a + 1] + (p[a + 4] - p[a + 1]) * t, z: p[a + 2] + (p[a + 5] - p[a + 2]) * t + x * o, dx: x * s, dz: z * s }; };
  for (const q of links) {
    const [e, d] = [E[q.a[0]], q.a[1]], ways = []; for (const { b, lanes, n, odd } of q.to) {
      if (odd) continue; const [f, g] = [E[b[0]], b[1]]; for (const [m, k, c0, c1, bends] of lanes) {
        const from = q.n > 1 ? m / (q.n - 1) : 1, ln = n > 1 ? k / (n - 1) : 1, A = end(e, d, true, from, c0), B = end(f, g, false, ln, c1), P = curveOf(A, B, bends), l = [0]; for (let j = 1; j < P.length; j++) l[j] = l[j - 1] + hypot(P[j][0] - P[j - 1][0], P[j][2] - P[j - 1][2]); const C = l.at(-1), L = max(1, C - A.cut - B.cut), all = L + A.cut + B.cut, at = s => { const v = (s + A.cut) / all * C; let j = 1; while (j < P.length - 1 && l[j] < v) j++; const t = min(1, max(0, (v - l[j - 1]) / (l[j] - l[j - 1] || 1e-6))), u = P[j - 1], w = P[j]; return [u[0] + (w[0] - u[0]) * t, u[1] + (w[1] - u[1]) * t, u[2] + (w[2] - u[2]) * t]; };
        const count = max(2, round(L / 1.5) + 1), p = new Float32Array(count * 3), run = new Float32Array(count); for (let j = 0; j < count; j++) { run[j] = L * j / (count - 1); p.set(at(run[j]), j * 3); } const h = [-A.dx, -A.dz, B.dx, B.dz], turn = atan2(h[0] * h[3] - h[1] * h[2], h[0] * h[2] + h[1] * h[3]);
        ways.push({ via: true, i: i++, a: d > 0 ? e.b : e.a, b: g > 0 ? f.a : f.b, c: f.c, sign: f.sign, limit: f.limit, one: 8, sa: 0, sb: 0, w: 3, fwd: 1, back: 0, p, l: run, n: count, L, turn, from, ln, cut: [A.cut, B.cut], to: [f, g], at });
      }
    } if (ways.length) out.set(q.a[0] * 2 + (d < 0), { known: new Set(q.to.filter(e => !e.odd).map(e => state(e.b))), hub: q.hub, ways });
  } return out;
}
