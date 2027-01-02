/* Links between lanes that people made: for one way into a junction, or into any other node, the whole list of the lanes that it leads on to. Kept among the objects of edits.json; no three.js.
   { id, kind: 'links', who: a key of WHO, hub: the junction is many nodes, from: END, to: [END + { lanes: LINKS }, …] all ways out that there were, also those that nothing leads to }
   END: { way: id of the curve, x, z: its node, at: point of the curve there, spot: [x, z, dx, dz] a place on it and the way one drives there, n: how many lanes go that way }
   LINKS: [[lane from, lane to, both counted from the left as the driver sees them, cut before the node, cut after it, metres, bends or nothing], …]; bends: [[part of the way from one end of the link to the other, distance to the right as a part of that way], …]
   The ways out may lie anywhere near, not only in the same junction.
   seam: where people divided a link: { id, kind: 'seam', who, x, z, dir: [dx, dz] the way one drives there, both: used in both directions, in: PIECES, out: PIECES }, a piece: { end: END, seat, cut, bends, back: { end, seat } the same lane for who drives the other way } or, in `in` only, { seam: id of the one before, bends }
   cut: { id, kind: 'cut', way, x, z }: a place where a line of the map is divided, so that links may begin and end there.
   A way in whose number of lanes has changed, and a way out like that or one that is new, go back to the usual links (lane-links.js). */
import { DRIVEN, isCurve, after } from './roads.js'; import { laneOffset } from './junctions.js'; import { slipLinks } from './slips.js'; import { pavedTraffic } from './paved-traffic.js';
const { min, max, abs, hypot, round, atan2 } = Math, NEAR = 1.5, FAR = 25, MOST = 6; // metres: from a remembered node to the one of now; from the place on a street to its end; the most bends
export const WHO = { car: { fits: q => DRIVEN.has(q.kind), bits: 33 }, tram: { fits: q => q.layer == 4, bits: 8 }, rail: { fits: q => q.layer == 5, bits: 16 }, walk: { fits: q => q.layer == 2, bits: 2 }, bike: { fits: q => q.layer == 3, bits: 4 } }; // bits of `allow` in graph.js
export const isLinks = q => q.kind == 'links', isSeam = q => q.kind == 'seam', isCut = q => q.kind == 'cut';
export function checkLinks(q) {
  const n = l => l.every(Number.isFinite), bent = l => l == null || Array.isArray(l) && l.length <= MOST && l.every(p => Array.isArray(p) && p.length == 2 && n(p)); if (isCut(q)) { if (typeof q.way != 'string' || !n([q.x, q.z])) throw new Error('damaged cut ' + q.id); return; }
  const end = e => e && typeof e.way == 'string' && n([e.x, e.z]) && Array.isArray(e.spot) && e.spot.length == 4 && n(e.spot) && e.n > 0, link = l => Array.isArray(l) && n(l.slice(0, 4)) && l.length > 3 && bent(l[4]), piece = e => e && bent(e.bends) && (typeof e.seam == 'string' || end(e.end) && n([e.seat, e.cut]) && (!e.back || end(e.back.end) && n([e.back.seat])));
  if (isSeam(q)) { if (!WHO[q.who] || !n([q.x, q.z]) || !Array.isArray(q.dir) || !n(q.dir) || ![q.in, q.out].every(l => Array.isArray(l) && l.every(piece))) throw new Error('damaged seam ' + q.id); return; }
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

/* The curve of a link that was divided: through its seams. marks: numbers of its points that lie in them */
export function linkCurve(a, b, bends, via) {
  if (!via) return curveOf(a, b, bends); const out = [], marks = [], stops = [a, ...via.at.map(([x, z, dx, dz]) => ({ x, z, y: 0, dx, dz })), b]; for (let i = 1; i < stops.length; i++) { const u = stops[i - 1], p = curveOf(i > 1 ? { ...u, y: 0, dx: -u.dx, dz: -u.dz } : { ...u, y: 0 }, { ...stops[i], y: 0 }, via.bends[i - 1]); out.push(...(i > 1 ? p.slice(1) : p)); if (i < stops.length - 1) marks.push(out.length - 1); }
  out.forEach((p, i) => { p[1] = a.y + (b.y - a.y) * i / (out.length - 1); }); return Object.assign(out, { marks });
}
export const turned = l => l?.length ? l.map(([u, v]) => [1 - u, -v]).reverse() : undefined; // bends for who drives the other way
export const sameEnd = (a, b) => a.way == b.way && hypot(a.spot[0] - b.spot[0], a.spot[1] - b.spot[1]) < .5 && a.spot[2] * b.spot[2] + a.spot[3] * b.spot[3] > 0;
/* The rules together with the links that lead through seams, as [seat, seat, cut, cut, null, via: { ids, at: [[x, z, dx, dz], …], bends: [those of each piece, …] }]; loose: pieces that lead nowhere, { who, seam, piece, into: it comes to the seam } */
export function joined(edits) {
  const paved = pavedTraffic(edits).flatMap(t => t.rules), seams = new Map(edits.filter(isSeam).map(q => [q.id, q])), rules = [...edits.filter(q => isLinks(q) && !paved.some(p => p.who == q.who && sameEnd(p.from, q.from))), ...paved]; rules.push(...slipLinks(edits.filter(q => q.kind == 'slips' || isCurve(q) && !q.gone).map(q => q.kind == 'slips' ? q : ({ ...after(q), id: q.id })), l => rules.some(q => q.who == l.who && sameEnd(q.from, l.from)))); if (!seams.size) return { rules, loose: [] }; for (const [i, q] of rules.entries()) rules[i] = { ...q, to: q.to.map(e => ({ ...e, lanes: [...e.lanes] })) };
  const pieces = [], back = e => e.seam ? e : { ...e, ...e.back }; for (const s of seams.values()) { const here = { seam: s.id }; for (const [l, into] of [[s.in, true], [s.out, false]]) for (const e of l) { if (e.seam && !seams.has(e.seam)) continue; const [a, b] = into ? [e, here] : [here, e], of = { who: s.who, seam: s.id, piece: e, into, used: false }; pieces.push({ a, b, bends: e.bends, d: 1, of }); if (s.both && (e.seam || e.back)) pieces.push({ a: back(b), b: back(a), bends: turned(e.bends), d: -1, of }); } }
  const from = new Map(); for (const p of pieces) if (p.a.seam && !p.a.end) from.has(p.a.seam) ? from.get(p.a.seam).push(p) : from.set(p.a.seam, [p]);
  const walk = (list, via) => { const p = list.at(-1); if (p.b.end) { for (const q of list) q.of.used = true; return done(list[0], p, via); } const s = seams.get(p.b.seam); if (via.ids.includes(s.id) || via.ids.length > 7) return; for (const n of from.get(s.id) || []) if (n.d == p.d) walk([...list, n], { ids: [...via.ids, s.id], at: [...via.at, [s.x, s.z, s.dir[0] * p.d, s.dir[1] * p.d]], bends: [...via.bends, n.bends || null] }); };
  const done = ({ a, of }, { b }, via) => { let q = rules.find(q => q.who == of.who && sameEnd(q.from, a.end)); if (!q) rules.push(q = { id: of.seam, kind: 'links', who: of.who, from: a.end, to: [] }); let t = q.to.find(t => sameEnd(t, b.end)); if (!t) q.to.push(t = { ...b.end, lanes: [] }); t.lanes.push([a.seat, b.seat, a.cut, b.cut, null, via]); };
  for (const p of pieces) if (p.a.end) walk([p], { ids: [], at: [], bends: [p.bends || null] }); return { rules, loose: pieces.filter(p => p.d > 0 && !p.of.used).map(p => p.of) };
}

/* ---- in the graph ---- */
/* points of changed curves that the ends of links stand at */
export function movedPoints(edits) { const at = new Set([...edits.filter(isLinks).flatMap(q => [q.from, ...q.to]), ...edits.filter(isSeam).flatMap(q => [...q.in, ...q.out].flatMap(e => e.end ? [e.end, e.back?.end] : []))].map(e => e?.at).filter(Boolean)), m = new Map(); if (at.size) for (const e of edits) if (isCurve(e)) for (const p of after(e)?.points || []) if (at.has(p.id)) m.set(p.id, p); return m; }
/* g.loose: [{ who, seam, x, z, dir, into, a: [line, direction], seat, cut, bends, id }, …], see `joined`
   g.links: [{ id, who, hub, a: [line, direction], to: [{ b, lanes, odd: its lanes are not what they were }, …] }, …]; g.placed: [id, a, [b or null, …]] for every rule, also one that rests */
export function graphLinks(g, edits) {
  g.links = []; g.placed = []; g.loose = []; const { rules: l, loose } = joined(edits); if (!l.length && !loose.length) return; const points = movedPoints(edits), ways = new Set([...l.flatMap(q => [q.from, ...q.to].map(e => e.way)), ...loose.map(q => q.piece.end?.way)]), of = new Map(), taken = new Set(); for (let i = 0; i < g.way.length; i++) { const id = g.ids[g.way[i]]; if (ways.has(id)) of.has(id) ? of.get(id).push(i) : of.set(id, [i]); }
  const place = (e, into) => { const node = points.get(e.at) || e, [x, z, dx, dz] = e.spot; let best = null, d = 1e9; for (const i of of.get(e.way) || []) for (const end of [0, 1]) { const n = end ? g.to[i] : g.from[i]; if (hypot(g.X[n] - node.x, g.Z[n] - node.z) > NEAR) continue; const s = end ? g.start[i + 1] - 1 : g.start[i], k = end ? s - 1 : s + 1, u = g.px[k] - g.px[s], v = g.pz[k] - g.pz[s], w = hypot(u, v) || 1, same = (u * dx + v * dz) / w * (into ? -1 : 1), far = hypot(g.px[s] + u / w * 4 - x, g.pz[s] + v / w * 4 - z) - same; if (far < d) { d = far; best = [i, (end == 1) == into ? 1 : -1]; } } return best; };
  const seats = (b, who) => seatsOf(g.forms[g.form[b[0]]], b[1], who).length;
  for (const q of l) { const a = place(q.from, true), to = q.to.map(e => place(e, false)), key = a && a.join() + q.who; g.placed.push([q.id, a, to]); if (!a || taken.has(key) || seats(a, q.who) != q.from.n) continue; taken.add(key); const f = g.forms[g.form[a[0]]]; g.links.push({ id: q.id, who: q.who, hub: !!q.hub, ...(q.paved && { paved: q.paved }), ...(q.from.mid && { mid: true }), a, ...(q.who == 'walk' && !f.lanes.some(WHO.car.fits) && { bits: 6 }), /* a path of its own is for bicycles too */ to: q.to.flatMap((e, k) => to[k] ? [{ b: to[k], lanes: e.lanes, ...(e.people && { people: e.people }), ...(e.mid && { mid: true }), odd: seats(to[k], q.who) != e.n }] : []) }); }
  for (const { who, seam, piece: e, into } of loose) { const a = e.end && place(e.end, into), s = edits.find(q => q.id == seam); if (a && seats(a, who) == e.end.n) g.loose.push({ who, seam, x: s.x, z: s.z, dir: s.dir, into, a, seat: e.seat, cut: e.cut, bends: e.bends }); }
}

/* ---- for routes: Map(state → [{ bits, hub, known: Set(states), ways: [states] }, …]), state as in routing.js. across(state): who comes to the same node along the same street from its other side ---- */
const state = ([i, d]) => i * 2 + (d < 0);
export function leadsOf(links, across = () => null) {
  if (!links?.length) return null; const m = new Map(), add = (k, l) => m.has(k) ? m.get(k).push(l) : m.set(k, [l]), foot = q => q.who == 'walk' || q.who == 'bike', paved = links.filter(q => q.paved);
  for (const q of links) if (!q.paved || !foot(q)) add(state(q.a), { bits: q.bits || WHO[q.who].bits, hub: q.hub, known: new Set(q.to.filter(e => !e.odd).map(e => state(e.b))), ways: q.to.filter(e => e.odd ? q.hub : e.lanes.length).map(e => state(e.b)) });
  /* people go on over several links of one junction, as over a crossing and then round a corner */
  for (const bit of paved.length ? [WHO.walk.bits, WHO.bike.bits] : []) {
    const walks = bit == WHO.walk.bits, next = new Map(), once = new Map(), rules = new Map(), put = (at, a, b) => (at.get(a) || at.set(a, new Set()).get(a)).add(b), rule = k => rules.get(k) || rules.set(k, { hub: false, known: new Set() }).get(k), sides = (k, mid) => { const o = mid ? across(k) : null; return o == null ? [k] : [k, o]; };
    for (const q of paved) { const own = foot(q) && (walks || (q.bits || WHO[q.who].bits) & bit), to = q.to.filter(e => !e.odd); if (!own && !to.some(e => e.people & bit)) continue; for (const k of own || walks ? sides(state(q.a), q.mid) : [state(q.a)]) {
      const r = rule(k); r.hub ||= !!q.hub; for (const e of to) for (const o of own || walks ? sides(state(e.b) ^ 1, e.mid) : [state(e.b) ^ 1]) { r.known.add(o ^ 1); if (!e.lanes.length || !own && !(e.people & bit)) continue; put(own || walks ? next : once, k, o ^ 1); if (walks) { rule(o); put(next, o, k ^ 1); } } } }
    for (const [k, r] of rules) { const ways = new Set(once.get(k)), l = [k]; for (let i = 0; i < l.length; i++) for (const b of next.get(l[i]) || []) { ways.add(b); if (!l.includes(b ^ 1)) l.push(b ^ 1); } ways.delete(k ^ 1); add(k, { bits: bit, hub: r.hub, known: r.known, ways: [...ways] }); }
  } return m;
}

/* ---- in the streets of the traffic ---- */
/* places in the middle of streets where the traffic needs a node: [x, z, dx, dz]. A way into a junction of many nodes keeps the ends of its streets */
export function streetMarks(edits) { const out = new Map(); for (const q of joined(edits).rules) if (q.who == 'car' && (q.paved || !q.hub)) for (const e of [q.from, ...q.to.filter(e => e.lanes.length)]) if (!q.paved || e.mid) { const [x, z] = e.m || [e.x, e.z]; out.set(round(x * 10) + ',' + round(z * 10) + ',' + e.way, [x, z, e.spot[2], e.spot[3]]); } for (const t of pavedTraffic(edits)) for (const o of t.sites.flat()) if (o.dx != null) out.set(round(o.x * 10) + ',' + round(o.z * 10), [o.x, o.z, o.dx, o.dz]); return [...out.values()]; }
/* E: streets; place: from placeIn in rules.js. As g.links, for cars only. Links between places of one street, and those far from the end of a street, are left out: there is no node there */
export function streetLinks(E, edits, place) {
  const out = [], driven = (k, { skip }) => !skip ? k : skip.includes(k) ? null : k - skip.filter(i => i < k).length, without = q => { const less = e => ({ ...e, n: e.n - (e.skip?.length || 0) }); return { ...q, from: less(q.from), to: q.to.map(e => ({ ...less(e), lanes: e.lanes.flatMap(([a, b, ...l]) => { const c = driven(a, q.from), d = driven(b, e); return c == null || d == null ? [] : [[c, d, ...l]]; }) })) }; }; for (let q of joined(edits).rules) {
    if (q.who != 'car') continue; if (q.paved) q = without(q); if (!q.from.n) continue; const at = (e, into) => { const o = place(e.spot); if (!o) return null; const [s, d] = o, k = (d > 0 == into ? s.n - 1 : 0) * 3; return s.one && d < 0 || hypot(s.p[k] - e.spot[0], s.p[k + 2] - e.spot[1]) > FAR ? null : [s.i, d]; }, count = ([i, d]) => (d > 0 ? E[i].fwd : E[i].back) || (E[i].one || !E[i].fwd && !E[i].back ? 1 : 0), changed = (b, n) => E[b[0]].was == null && E[b[0]].day && count(b) != n;
    const a = at(q.from, true); if (!a || changed(a, q.from.n)) continue; const to = q.to.flatMap(e => { const b = at(e, false); return b && b[0] != a[0] ? [{ b, lanes: e.lanes, n: e.n, odd: changed(b, e.n) }] : []; }); if (to.some(e => !e.odd)) out.push({ id: q.id, who: 'car', hub: !!q.hub, n: q.from.n, a, to });
  } return out;
}
/* The links as short one-way streets for the traffic: Map(number of a street * 2 + (1 against it) → { known: Set(such numbers), ways: [street, …] }).
   Such a street has `via: true`, `to`: [street, direction] where it leads, `from` and `ln`: places across the carriageway before and after it, `cut`: metres that its curve takes from the ends of both streets; at(s): place on the curve, s from -cut[0] to L + cut[1] */
export function linkStreets(E, links) {
  const out = new Map(); let i = E.length;
  const end = (q, d, into, ln, cut) => { cut = min(cut, q.L * .45); const far = d > 0 == into ? q.L - cut : cut; let k = 1; while (k < q.n - 1 && q.l[k] < far) k++; const a = k * 3 - 3, l = q.l[k] - q.l[k - 1] || 1e-6, t = (far - q.l[k - 1]) / l, p = q.p, x = (p[a + 3] - p[a]) / l * d, z = (p[a + 5] - p[a + 2]) / l * d, o = laneOffset(q, d, ln), s = into ? -1 : 1; return { cut, x: p[a] + (p[a + 3] - p[a]) * t - z * o, y: p[a + 1] + (p[a + 4] - p[a + 1]) * t, z: p[a + 2] + (p[a + 5] - p[a + 2]) * t + x * o, dx: x * s, dz: z * s }; };
  for (const q of links) {
    const [e, d] = [E[q.a[0]], q.a[1]], ways = []; for (const { b, lanes, n, odd } of q.to) {
      if (odd) continue; const [f, g] = [E[b[0]], b[1]]; for (const [m, k, c0, c1, bends, via] of lanes) {
        const from = q.n > 1 ? m / (q.n - 1) : 1, ln = n > 1 ? k / (n - 1) : 1, A = end(e, d, true, from, c0), B = end(f, g, false, ln, c1), P = linkCurve(A, B, bends, via), l = [0]; for (let j = 1; j < P.length; j++) l[j] = l[j - 1] + hypot(P[j][0] - P[j - 1][0], P[j][2] - P[j - 1][2]); const C = l.at(-1), L = max(1, C - A.cut - B.cut), all = L + A.cut + B.cut, at = s => { const v = (s + A.cut) / all * C; let j = 1; while (j < P.length - 1 && l[j] < v) j++; const t = min(1, max(0, (v - l[j - 1]) / (l[j] - l[j - 1] || 1e-6))), u = P[j - 1], w = P[j]; return [u[0] + (w[0] - u[0]) * t, u[1] + (w[1] - u[1]) * t, u[2] + (w[2] - u[2]) * t]; };
        const count = max(2, round(L / 1.5) + 1), p = new Float32Array(count * 3), run = new Float32Array(count); for (let j = 0; j < count; j++) { run[j] = L * j / (count - 1); p.set(at(run[j]), j * 3); } const h = [-A.dx, -A.dz, B.dx, B.dz], turn = atan2(h[0] * h[3] - h[1] * h[2], h[0] * h[2] + h[1] * h[3]);
        ways.push({ via: true, i: i++, a: d > 0 ? e.b : e.a, b: g > 0 ? f.a : f.b, c: f.c, sign: f.sign, limit: f.limit, one: 8, sa: 0, sb: 0, w: 3, fwd: 1, back: 0, p, l: run, n: count, L, turn, from, ln, cut: [A.cut, B.cut], to: [f, g], at });
      }
    } if (ways.length || q.to.every(e => !e.lanes.length)) out.set(q.a[0] * 2 + (d < 0), { known: new Set(q.to.filter(e => !e.odd).map(e => state(e.b))), hub: q.hub, ways });
  } return out;
}

/* ---- in the lines of trams, trains and buses ---- */
const ROUTE = { tram: 't', rail: 'p', car: 'b' }, ASIDE = { t: 1.5, p: 1.5, b: 8 }; // kinds of routes as in transit.js; metres from a place on the track to a line that runs there
/* rules for routes: as links, with `k`, the kind of the routes that they concern */
export const trackLinks = edits => joined(edits).rules.filter(q => !q.paved).map(q => ({ ...q, k: ROUTE[q.who] })).filter(q => q.k);
/* metres along a route at which it runs over a place, the same way */
function passes(r, [x, z, dx, dz], from = 0, to = r.L) {
  const out = []; let last = null; for (let i = 1; i < r.n; i++) { if (r.l[i] < from || r.l[i - 1] > to) continue; const a = i * 3 - 3, u = r.p[a + 3] - r.p[a], v = r.p[a + 5] - r.p[a + 2], l = hypot(u, v); if (l < 1e-6 || (u * dx + v * dz) / l < .8) continue; const t = min(1, max(0, ((x - r.p[a]) * u + (z - r.p[a + 2]) * v) / (l * l))), d = hypot(r.p[a] + u * t - x, r.p[a + 2] + v * t - z), s = r.l[i - 1] + l * t; if (d > ASIDE[r.k] || s < from || s > to) continue; if (last && s - last.s < 20) { if (d < last.d) Object.assign(last, { s, d }); } else out.push(last = { s, d }); }
  return out.map(o => o.s);
}
/* every place where a route goes from the way in of a rule to one of its ways out: [metres at the first, at the second, rule, way out] */
function uses(r, rules) { const out = []; for (const q of rules) if (q.k == r.k) for (const s of passes(r, q.from.spot)) { let best = null; for (const t of q.to) { const [e] = passes(r, t.spot, s, min(r.L, s + hypot(t.spot[0] - q.from.spot[0], t.spot[1] - q.from.spot[1]) * 1.5 + 12)); if (e != null && (!best || e < best[1])) best = [s, e, q, t]; } if (best) out.push(best); } return out.sort((a, b) => a[0] - b[0]); }
/* parts of a route over links that are not there any more: [[from, to], …] */
export const brokenBy = (r, rules) => uses(r, rules).filter(([, , , t]) => !t.lanes.length).map(([a, b]) => [a, b]);
/* the points of a route led along the curves of the links, or null when it uses none */
export function followLinks(r, rules) {
  const at = s => { let i = 1; while (i < r.n - 1 && r.l[i] < s) i++; const a = i * 3 - 3, l = r.l[i] - r.l[i - 1] || 1e-6, t = (s - r.l[i - 1]) / l; return { x: r.p[a] + (r.p[a + 3] - r.p[a]) * t, y: r.p[a + 1] + (r.p[a + 4] - r.p[a + 1]) * t, z: r.p[a + 2] + (r.p[a + 5] - r.p[a + 2]) * t, dx: (r.p[a + 3] - r.p[a]) / l, dz: (r.p[a + 5] - r.p[a + 2]) / l }; }, out = []; let done = 0, i = 0, any = false;
  for (const [a, b, q, t] of uses(r, rules)) {
    const o = t.lanes[0]; if (!o) continue; const from = a + hypot(q.from.x - q.from.spot[0], q.from.z - q.from.spot[1]) - o[2], to = b - hypot(t.x - t.spot[0], t.z - t.spot[1]) + o[3]; if (from < done || to > r.L || to - from < 1) continue;
    const A = at(from), B = at(to), c = linkCurve({ ...A, dx: -A.dx, dz: -A.dz }, B, o[4], o[5]); while (i < r.n && r.l[i] < from - .1) { if (r.l[i] > done + .1 || !i) out.push([r.p[i * 3], r.p[i * 3 + 1], r.p[i * 3 + 2]]); i++; } out.push(...c); while (i < r.n && r.l[i] < to) i++; done = to; any = true;
  } for (; any && i < r.n; i++) if (r.l[i] > done + .1) out.push([r.p[i * 3], r.p[i * 3 + 1], r.p[i * 3 + 2]]); return any ? out : null;
}
