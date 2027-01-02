/* A junction of the map taken over: the streets that meet there end before it, and what led from lane to lane becomes links (paving.js). Works on the curves around alone, so that the editor and node can use it. No three.js.
   taken, kept in the junction, is what it needs to go back: [{ id: the street as it was, left, right: ids of what remains of it before and after the piece that went, or null, points, sections: of that piece, whole: the street when nothing remains }, …] */
import { buildGraph } from '../graph.js'; import { createLaneLinks } from '../lane-links.js'; import { DRIVEN, classOf, lengths, lineDistance, pathOf } from '../roads.js'; import { layoutOfCurve, nearestOn } from '../paving.js'; import { ringLinks, middleOf } from './rings.js';
const { min, max, abs, hypot, round } = Math, cm = v => round(v * 100) / 100, r4 = v => round(v * 1e4) / 1e4, STREET = 5, MOST = 34, WANT = 6, NEED = 1.5, LEAST = 3, INNER = 32, LEVEL = .16, ON = Math.PI / 3, BEND = 66 * Math.PI / 180, ROUND = 320; // metres: farthest place where a street is cut; from its edge to another street there, wished and necessary; the shortest rest of a street; a piece between two points of a junction is part of it; points of the graph are moved by less; radians: a street that goes on, one that goes round; metres: the longest ring
const MOVES = new Set(['lane', 'bus', 'track', 'walk', 'cycle']), LINKED = new Set(['lane', 'bus', 'track']), NOTHING = { ways: [], types: [], names: [], forms: [], slips: null };

/* the network of these streets: [[id, curve], …]. A street closed to cars has links too, as its surface goes on all the same */
export function localNetwork(near, laws, rules = [], slips = null) { const g = buildGraph({ ...NOTHING, slips }, [...near.map(([id, q]) => ({ ...q, id, kind: 'curve' })), ...rules], laws); for (const f of g.forms) if (f.lanes.some(k => DRIVEN.has(k.kind))) f.allow |= 33; return { g, links: createLaneLinks(g, { loose: true }) }; }

/* streets without pieces of them: gone: id → [[from, to] in metres, …]. parts: id → curve or null, taken: as above, where: [{ id: the street before, u, end, part }, …] every end that is there now */
export function pieces(curves, gone, newId, high = () => null) {
  const parts = new Map(), taken = [], where = [];
  for (const [id, list] of gone) {
    const q = curves.get(id), o = layoutOfCurve(q), marks = pathOf(q).at.map(i => o.s[i]), closed = q.points[0].id == q.points.at(-1).id, cuts = []; for (const [a, b] of list.sort((p, q) => p[0] - q[0])) { const l = cuts.at(-1); if (l && a < l[1] + .5) l[1] = max(l[1], b); else cuts.push([a < .5 ? 0 : a, b]); } if (o.L - cuts.at(-1)[1] < .5) cuts.at(-1)[1] = o.L;
    const kept = []; let from = 0; for (const c of [...cuts, [o.L, o.L]]) { if (c[0] - from > .5) kept.push([from, c[0]]); from = c[1]; } const fresh = u => { const k = marks.findIndex(m => abs(m - u) < .05); if (k >= 0) return { ...q.points[k], id: 'u:' + newId() }; const p = o.at(u), x = cm(p.x), z = cm(p.z), y = high(q, x, z); return { id: 'u:' + newId(), x, z, ...(y != null && { y }) }; };
    const sectionsOf = (pts, a) => { const ids = new Map(pts.map((p, i) => [p.id, i])), { blend, tail, ...start } = o.sectionAt(a + .02); return [{ ...start, at: pts[0].id }, ...o.sections.filter(s => ids.get(s.at) > 0 && ids.get(s.at) < pts.length - 1)]; }, made = kept.map(([a, b], n) => {
      const pts = [a < .05 ? q.points[0] : fresh(a), ...q.points.filter((_, i) => marks[i] > a + .3 && marks[i] < b - .3), b > o.L - .05 ? q.points.at(-1) : fresh(b)], part = { ...q, points: pts, sections: sectionsOf(pts, a) }; delete part.ends; if (n) { part.from = q.from || id; delete part.id; } if (q.joins) { part.joins = [a < .05 ? q.joins[0] : null, b > o.L - .05 ? q.joins[1] : null]; if (!part.joins.some(Boolean)) delete part.joins; } const own = n ? 'u:' + newId() : id; where.push({ id, u: a, end: 0, part: own }, { id, u: b, end: 1, part: own }); return { id: own, a, b, part }; });
    if (!made.length) { parts.set(id, null); taken.push({ id, left: null, right: null, whole: q }); continue; } for (const m of made) parts.set(m.id, m.part);
    for (const [a, b] of cuts) { const rest = new Set(made.flatMap(m => m.part.points.slice(m.a < .05 ? 0 : 1, m.b > o.L - .05 ? undefined : -1))), pts = q.points.filter((p, i) => marks[i] > a - .31 && marks[i] < b + .31 && !rest.has(p)), ids = new Set(pts.map(p => p.id)); taken.push({ id, left: made.find(m => abs(m.b - a) < .1)?.id || null, right: made.find(m => abs(m.a - b) < .1)?.id || null, points: pts, sections: o.sections.filter(s => ids.has(s.at)), ...(q.joins && { joins: q.joins }), ...(closed && { closed }) }); }
  }
  return { parts, taken, where };
}

/* an end of an older link, or of what an older junction took, in the streets as they are now, null when it went */
export const mover = (where, curves) => e => { const l = where.filter(w => w.id == e.way); if (!l.length) return e; const o = layoutOfCurve(curves.get(e.way)), u = e.end == null ? nearestOn(o, e.x, e.z).u : e.end ? o.L : 0, w = e.end == null ? l.find((w, i) => !w.end && w.u <= u && l[i + 1].u >= u) : l.find(w => w.end == e.end && abs(w.u - u) < .05); return w ? { ...e, way: w.part } : null; };

/* nodes: [{ x, z }, …] points of streets that belong to the junction. Returns { parts: [[id, curve or null], …], links, taken, x, z } or null when fewer than two streets are left to join */
export function adopted({ nodes, near, net, newId, high = () => null }) {
  const { g, links: L } = net, curves = new Map(near), idOf = i => g.ids[g.way[i]], find = p => { let e = -1, d = LEVEL; for (let i = 0; i < g.X.length; i++) { const v = hypot(g.X[i] - p.x, g.Z[i] - p.z); if (v < d) { d = v; e = i; } } return e; }, S = new Set(nodes.map(find).filter(e => e >= 0).flatMap(e => L.meeting(e))); if (!S.size) return null;
  const car = i => { const q = curves.get(idOf(i)), f = g.forms[g.form[i]]; return q && q.type != 'line' && f.layer < 2 && f.lanes.some(k => DRIVEN.has(k.kind)) && g.on[i] != 2; }, at = new Map(); for (let i = 0; i < g.from.length; i++) if (car(i)) for (const e of new Set([g.from[i], g.to[i]])) (at.get(e) || at.set(e, []).get(e)).push(i);
  const ring = ringAt(), round_ = new Set(ring?.map(r => r.i)); if (ring) { S.clear(); for (const r of ring) S.add(r.e); }
  /* metres along the curve at both ends of a line */
  const spans = new Map(), spanOf = i => { let s = spans.get(i); if (s) return s; const o = layoutOfCurve(curves.get(idOf(i))), a = g.start[i], b = g.start[i + 1] - 1, u = nearestOn(o, g.px[a], g.pz[a]).u; spans.set(i, s = [u, min(o.L, u + g.len[i])]); if (abs(s[1] - o.L) < .3) s[1] = o.L; return s; }, inner = i => ring ? round_.has(i) : S.has(g.from[i]) && S.has(g.to[i]) && (L.inside(i) || g.len[i] < INNER);
  const gone = new Map(), take = (i, a, b) => { const id = idOf(i), [u, v] = spanOf(i); (gone.get(id) || gone.set(id, []).get(id)).push([a ?? u, b ?? v]); };

  /* ways out of it: each a chain of lines up to the next junction */
  const arms = []; for (const e of S) for (const i of at.get(e) || []) { if (inner(i)) continue; for (const end of g.from[i] == g.to[i] ? [0, 1] : [g.from[i] == e ? 0 : 1]) {
    const chain = [], seen = new Set(); let n = i, k = end, D = 0; for (; ;) { chain.push({ i: n, end: k, u: D }); seen.add(n); D += g.len[n]; const far = k ? g.from[n] : g.to[n], l = at.get(far); if (D > MOST + 20 || S.has(far) || l.length != 2) { chain.stop = S.has(far) || l.length > 2; break; } const m = l.find(q => q != n); if (m == null || seen.has(m)) break; const t = aim(n, 1 - k), v = aim(m, g.from[m] == far ? 0 : 1); if (Math.acos(max(-1, min(1, -t[0] * v[0] - t[1] * v[1]))) > ON) break; k = g.from[m] == far ? 0 : 1; n = m; }
    const line = [], sides = []; for (const c of chain) { const a = g.start[c.i], m = g.start[c.i + 1] - a, f = g.forms[g.form[c.i]].lanes.filter(k => DRIVEN.has(k.kind)), lo = min(...f.map(k => k.o - k.width / 2)), hi = max(...f.map(k => k.o + k.width / 2)); for (let p = line.length ? 1 : 0; p < m; p++) { const j = c.end ? a + m - 1 - p : a + p; line.push([g.px[j], g.pz[j]]); sides.push(c.end ? [-hi, -lo] : [lo, hi]); } } arms.push({ e, chain, D, line, s: lengths(line), sides, main: classOf(curves.get(idOf(i))) < STREET && g.forms[g.form[i]].layer == 0 });
  } }
  /* a street driven in one direction that comes back to where it began without a sharp turn: [{ i: line, e: the node where one comes to it, d: 1 when its points go the way one drives }, …] */
  function ringAt() {
    const way = i => { const d = new Set(g.forms[g.form[i]].lanes.filter(k => DRIVEN.has(k.kind)).map(k => k.dir)); return d.size == 1 ? [...d][0] : 0; }; let steps = 0; const go = (i, e, s, out, run) => {
      const d = way(i); if (!d || (d > 0 ? g.from[i] : g.to[i]) != e || (run += g.len[i]) > ROUND || steps++ > 4000) return null; out = [...out, { i, e, d }]; const far = d > 0 ? g.to[i] : g.from[i], a = aim(i, d > 0 ? 1 : 0); if (far == s) return run > 20 && turned(out) ? out : null; if (out.some(q => q.e == far)) return null;
      for (const k of at.get(far)) { const w = way(k); if (k == i || !w || (w > 0 ? g.from[k] : g.to[k]) != far) continue; const b = aim(k, w > 0 ? 0 : 1); if (a[0] * b[0] + a[1] * b[1] > -Math.cos(BEND)) continue; const r = go(k, far, s, out, run); if (r) return r; } return null;
    }; for (const s of S) for (const first of at.get(s) || []) { const r = go(first, s, s, [], 0); if (r) return r; } return null;
  }
  /* all the way round, and not a block of houses with one-way streets */
  function turned(l) { let area = 0, x0 = 0, z0 = 0; for (const { i, d } of l) for (let k = g.start[i] + 1; k < g.start[i + 1]; k++) { const a = d > 0 ? k - 1 : k, b = d > 0 ? k : k - 1; area += (g.px[a] * g.pz[b] - g.px[b] * g.pz[a]) / 2; } const L = l.reduce((s, q) => s + g.len[q.i], 0); return 4 * Math.PI * abs(area) / L / L > .8; }
  function aim(i, end) { const a = g.start[i], b = g.start[i + 1] - 1, [p, q] = end ? [b, b - 1] : [a, a + 1], x = g.px[q] - g.px[p], z = g.pz[q] - g.pz[p], l = hypot(x, z) || 1; return [x / l, z / l]; }
  if (arms.length < 2) return null; const inside = []; for (const e of S) for (const i of at.get(e) || []) if (inner(i) && g.from[i] == e) { take(i); const a = g.start[i], f = g.forms[g.form[i]].lanes.filter(k => DRIVEN.has(k.kind)); inside.push({ line: Array.from({ length: g.start[i + 1] - a }, (_, k) => [g.px[a + k], g.pz[a + k]]), h: max(...f.map(k => abs(k.o) + k.width / 2)) }); }

  /* where each of them ends */
  const edgeAt = (a, u) => { let i = 1; while (i < a.s.length - 1 && a.s[i] < u) i++; const [p, q] = [a.line[i - 1], a.line[i]], l = a.s[i] - a.s[i - 1] || 1, dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, x = p[0] + dx * (u - a.s[i - 1]), z = p[1] + dz * (u - a.s[i - 1]), [lo, hi] = a.sides[i]; return [[x - dz * lo, z + dx * lo], [x - dz * hi, z + dx * hi], [x, z]]; };
  const halfOf = a => max(...a.sides.map(([l, h]) => max(-l, h))), clear = (a, u, line, h) => min(...edgeAt(a, u).map(p => lineDistance(line, ...p))) - h;
  for (const a of arms) {
    const others = [...arms.filter(b => b != a).map(b => ({ line: b.line, h: halfOf(b), main: b.main })), ...inside.map(b => ({ ...b, main: true }))].filter(b => b.main || !a.main), end = min(a.s.at(-1), MOST); const reach = gap => { let c = 0; for (const b of others) { if (clear(a, end, b.line, b.h) < gap) continue; let u = end; while (u > 0 && clear(a, u - .5, b.line, b.h) >= gap) u -= .5; c = max(c, u); } return c; };
    const need = max(1, reach(NEED)), want = max(need, reach(a.main ? WANT : 3)), room = a.chain.stop ? max(a.D * .4, a.D - LEAST - 12) : a.D - LEAST; let c = min(want, max(room, min(need, a.D * .45)));
    /* a piece of a street that would be very short goes as a whole, or the cut comes before it */
    const k = a.chain.findLastIndex(q => q.u <= c), q = a.chain[k], next = a.chain[k + 1], rest = q.u + g.len[q.i] - c; if (next && rest < LEAST && idOf(next.i) != idOf(q.i)) c = next.u; else if (!next && rest < LEAST) c = max(a.D * .45, c - (LEAST - rest));
    a.k = a.chain.findLastIndex(q => q.u <= c + .01); a.c = c; a.chain.slice(0, a.k).forEach(q => take(q.i)); const last = a.chain[a.k], v = c - last.u, [u0, u1] = spanOf(last.i); a.u = last.end ? u1 - v : u0 + v; a.id = idOf(last.i); if (v > .01) last.end ? take(last.i, a.u, u1) : take(last.i, u0, a.u);
  }
  const { parts, taken, where } = pieces(curves, gone, newId, high);
  for (const a of arms) { const last = a.chain[a.k], w = where.filter(w => w.id == a.id && w.end == last.end && abs(w.u - a.u) < .6).sort((p, q) => abs(p.u - a.u) - abs(q.u - a.u))[0]; a.part = w ? { way: w.part, end: w.end } : { way: a.id, end: last.end }; }

  /* ---- a ring: one closed street in place of its pieces ---- */
  let round0 = null; if (ring) {
    const id = 'u:' + newId(), points = [], sections = [], flat = s => JSON.stringify([s.strips, s.shift, s.edges]); for (const { i, d } of ring) {
      const q = curves.get(idOf(i)), o = layoutOfCurve(q), [a, b] = spanOf(i), marks = pathOf(q).at.map(k => o.s[k]), mine = q.points.filter((_, k) => marks[k] > a + .05 && marks[k] < b - .05), end = k => { const j = g.start[i] + (k ? g.start[i + 1] - g.start[i] - 1 : 0), x = cm(g.px[j]), z = cm(g.pz[j]), y = high(q, x, z); return { x, z, ...(y != null && { y }) }; }, l = [end(0), ...mine.map(({ x, z, y, g: ground }) => ({ x, z, ...(y != null && { y }), ...(ground != null && { g: ground }) })), end(1)]; if (d < 0) l.reverse(); l.pop(); const own = l.map(p => ({ ...p, id: 'u:' + newId() })); points.push(...own);
      const { blend, tail, at: _, ...s } = o.sectionAt(a + .02), turned = d > 0 ? s : { ...s, strips: s.strips.map(k => k.dir ? { ...k, dir: -k.dir } : k).reverse(), ...(s.shift && { shift: -s.shift }), ...(s.edges && { edges: [...s.edges].reverse() }) }; if (!sections.length || flat(sections.at(-1)) != flat(turned)) sections.push({ ...turned, at: own[0].id });
    }
    points.push({ ...points[0] }); const big = ring.reduce((a, b) => g.len[b.i] > g.len[a.i] ? b : a), { type, name } = curves.get(idOf(big.i)), q = { type, name, smooth: true, points, sections }; parts.set(id, q); taken.push({ id, left: null, right: null, whole: null }); round0 = { id, q };
  }
  /* ---- links ---- */
  const stripOf = (i, lane) => { const s = curves.get(idOf(i)), o = layoutOfCurve(s), strips = o.sectionAt(spanOf(i)[0] + .02).strips; let n = -1; return strips.findIndex(k => MOVES.has(k.kind) && ++n == lane); };
  /* lanes at the end of an arm that lead to a lane at the junction, or that it leads to */
  const through = (a, lane, into) => { let l = [lane]; for (let k = 0; k < a.k; k++) { const q = a.chain[k], n = a.chain[k + 1], e = q.end ? g.from[q.i] : g.to[q.i], all = L.everything(e).flatMap(o => o.both ? [o, { ...o, from: o.to, to: o.from }] : [o]), next = new Set(); for (const o of all) { const [x, y] = into ? [o.from, o.to] : [o.to, o.from]; if (x.line == n.i && x.end == n.end && y.line == q.i && y.end == 1 - q.end && l.includes(y.lane)) next.add(x.lane); } l = [...next]; } return l; };
  const armOf = s => arms.find(a => a.chain[0].i == s.line && a.chain[0].end == s.end), out = ring ? ringLinks(round0.id, round0.q, arms.map(a => ({ ...a.part, at: a.line[0] })), id => parts.get(id) || curves.get(id), newId) : [], done = new Set(), A = new Set([...S].map(e => L.meeting(e)[0])), list = [...new Set([...S].flatMap(e => L.everything(e)))];
  if (!ring) for (const q of list) for (const [from, to, back] of q.both ? [[q.from, q.to], [q.to, q.from, true]] : [[q.from, q.to]]) {
    const a = armOf(from), b = armOf(to); if (!a || !b || a == b) continue; const kind = g.forms[g.form[from.line]].lanes[from.lane].kind; if (!LINKED.has(kind) || back && kind == 'track') continue; for (const m of through(a, from.lane, true)) for (const n of through(b, to.lane, false)) { const s = stripOf(a.chain[a.k].i, m), t = stripOf(b.chain[b.k].i, n); if (s < 0 || t < 0) continue; const key = [a.part.way, a.part.end, s, b.part.way, b.part.end, t].join(); if (done.has(key)) continue; done.add(key); const l = { id: 'l' + newId(), a: { way: a.part.way, strip: s, end: a.part.end }, b: { way: b.part.way, strip: t, end: b.part.end } }; if (q.own && (q.bends?.length || q.via)) l.bends = bent(q, back); out.push(l); }
  }
  function bent(q, back) { let b = q.bends; if (!b?.length) { const p = back ? [...q.p].reverse() : q.p, [x, , z] = p[0], X = p.at(-1)[0] - x, Z = p.at(-1)[2] - z, D = X * X + Z * Z || 1; return [1, 2, 3].map(k => p[round((p.length - 1) * k / 4)]).map(([u, , v]) => [r4(((u - x) * X + (v - z) * Z) / D), r4(((v - z) * X - (u - x) * Z) / D)]); } return back ? b.map(([u, v]) => [r4(1 - u), r4(-v)]).reverse() : b; }
  if (!out.length) return null; const X = [...S];
  const moved = mover(where, curves);
  return { parts: [...parts], links: out, taken, arms, moved, spots: [...S].map(e => [cm(g.X[e]), cm(g.Z[e])]), ...(ring && { ring: round0.id, areas: [{ x: cm(middleOf(round0.q).x), z: cm(middleOf(round0.q).z), kind: 'green' }] }), x: cm(X.reduce((s, e) => s + g.X[e], 0) / X.length), z: cm(X.reduce((s, e) => s + g.Z[e], 0) / X.length) };
}

/* what was taken, after streets got other numbers */
export const renamed = (taken, moved) => taken?.map(t => { const left = t.left && (moved({ way: t.left, end: 1 })?.way || null), right = t.right && (moved({ way: t.right, end: 0 })?.way || null); return left == t.left && right == t.right ? t : { ...t, left, right }; });

/* The streets as they were before a junction was taken over, with what people changed in the rest of them since. { parts: [[id, curve or null], …], moved: as in adopted() } */
export function restored(taken, get) {
  const now = new Map(), name = new Map(), at = id => { while (name.has(id)) id = name.get(id); return id; }, curve = id => id && (now.has(at(id)) ? now.get(at(id)) : get(at(id))) || null, flat = s => JSON.stringify([s.strips, s.shift, s.edges, s.type]); for (const t of taken) {
    if (!t.points) { now.set(t.id, t.whole); continue; } const P = curve(t.left), Q = curve(t.right), loop = P && t.closed && at(t.left) == at(t.right), own = P || Q, mid = t.points;
    const points = loop ? [...mid, ...P.points.slice(1, -1), mid[0]] : [...(P ? P.points.slice(0, -1) : []), ...mid, ...(Q ? Q.points.slice(1) : [])].filter((p, i, l) => !i || p.id != l[i - 1].id || i == l.length - 1 && t.closed); if (points.length < 2) continue;
    const ids = new Set(points.map(p => p.id)), list = loop ? [...t.sections, ...P.sections] : [...(P?.sections || []), ...t.sections, ...(Q?.sections || [])], next = Q && !loop ? Q.points[1]?.id : loop ? P.points[1]?.id : null, sections = []; for (const s of list) { const first = !sections.length, k = !ids.has(s.at) ? { ...s, at: first ? points[0].id : next } : s; if (first ? true : k.at && flat(sections.at(-1)) != flat(k) || ids.has(s.at) && s.blend) sections.push(first && k.at != points[0].id ? { ...k, at: points[0].id } : k); }
    const id = P ? at(t.left) : Q ? at(t.right) : t.id, q = { ...(own || get(t.id) || {}), points, sections }; const joins = [P ? P.joins?.[0] : t.joins?.[0], Q ? Q.joins?.[1] : t.joins?.[1]].map(j => j || null); if (joins.some(Boolean)) q.joins = joins; else delete q.joins; delete q.ends; now.set(id, q); if (P && Q && !loop) { now.set(at(t.right), null); name.set(at(t.right), id); }
  } return { parts: [...now], moved: e => name.has(e.way) ? { ...e, way: at(e.way) } : e };
}
