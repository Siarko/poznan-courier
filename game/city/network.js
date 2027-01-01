/* The network of streets for traffic after changes made in the editor. traffic.json, flow.json and signals.json describe the map from OpenStreetMap;
   changed streets leave it, their new lines join it at the same points, and junctions they touch get stop lines, signals and crossings of routes worked out again.
   `node` below is a number used in traffic.json or a new one, `point` a point of a curve with an id. No three.js: tests use it too. */
import { pathOf, lengths, lineDistance, beside, beside as aside, classOf, profile, isCurve, tilesOfCurve } from './roads.js';
import { before, after, risesOf } from './decks.js'; import { isJunction } from './crossroads.js'; import { Grid, createRules, on, strew } from './signal-rules.js'; import { inherit } from './laws.js';
const { min, max, abs, hypot, round, ceil } = Math, USUAL = [1835, 1434, 631, 34]; // median of flow.json for each class
const DRIVEN = 4, SHORT = 45; // classes below it carry traffic; a gap in a route that is simply driven across

export const forTraffic = list => list.filter(q => isCurve(q) || isJunction(q));
/* tiles whose ground the new streets lie on */
export const tilesUnder = edits => [...new Set(edits.filter(q => isCurve(q) && !q.gone).flatMap(tilesOfCurve))];

const lineOf = pts => { const n = pts.length, p = new Float32Array(n * 3), l = new Float32Array(n); pts.forEach((q, i) => { p.set(q, i * 3); if (i) l[i] = l[i - 1] + hypot(q[0] - pts[i - 1][0], q[2] - pts[i - 1][2]); }); return { p, l, L: l[n - 1], n }; };
const pointsOf = q => Array.from({ length: q.n }, (_, i) => [q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]]);
const boxOf = xy => xy.reduce((b, [x, z]) => [min(b[0], x), min(b[1], z), max(b[2], x), max(b[3], z)], [1e9, 1e9, -1e9, -1e9]);
const sectionAt = (q, i) => q.sections.findLast(s => max(0, q.points.findIndex(p => p.id == s.at)) <= i) || q.sections[0], typeOf = (q, s) => classOf(s.type ? s : q);
const lanesIn = s => s.strips.some(k => k.kind == 'lane'), tunnelled = q => q?.sections.some(s => s.on == 'tunnel');

/* the lanes of a section as streets of the network: { o: metres to the right of the line, w, fwd, back, one }; directions with something between them are two one-way streets */
export function carriageways(s) {
  let x = 0; const at = s.strips.map(k => [x, x += k.width]), first = s.strips.findIndex(k => k.kind == 'lane' || k.kind == 'bus'), last = s.strips.findLastIndex(k => k.kind == 'lane' || k.kind == 'bus'); if (first < 0) return []; const mid = (at[first][0] + at[last][1]) / 2;
  const span = d => { const l = at.filter((_, i) => s.strips[i].kind == 'lane' && Math.sign(s.strips[i].dir || 0) == d); return l.length ? { a: l[0][0] - mid, b: l.at(-1)[1] - mid, n: min(7, l.length) } : null; }, F = span(1), B = span(-1), both = span(0);
  if (!F && !B) return both ? [{ o: (both.a + both.b) / 2, w: both.b - both.a, fwd: 0, back: 0, one: 0 }] : []; const way = (q, d) => ({ o: (q.a + q.b) / 2, w: q.b - q.a, fwd: q.n, back: 0, one: 8, d });
  if (F && B) { if (max(F.a - B.b, B.a - F.b) < .6) { const a = min(F.a, B.a), b = max(F.b, B.b); return [{ o: (a + b) / 2, w: b - a, fwd: F.n, back: B.n, one: 0 }]; } return [way(F, 1), way(B, -1)]; } return [F ? way(F, 1) : way(B, -1)];
}

/* { E, lines, daily, signals } as they are read from the files, edits of curves and junctions, H(x, z): height of the ground. The result has the same fields and `finish` for the junctions made from it.
   reroute(i, r, gaps): the line of the route i of a list that may be longer than `lines`, or null when r, its course after the changes of streets, stays; gaps: the parts of the old line that were lost, or null */
/* marks: [x, z, dx, dz] places in the middle of streets where links made by hand begin or end, so that the street has to be divided there */
export function rewire({ E, lines, daily, signals }, edits, H, reroute = null, count = lines.length, marks = []) {
  const olds = [], news = [], was = new Map(), points = new Map(); for (const e of edits) if (isCurve(e)) { const a = before(e), b = after(e); if (tunnelled(b)) continue; if (a?.points) { olds.push({ q: a, now: b?.type == 'line' ? null : b, xy: pathOf(a).xy, c: classOf(a) }); for (const p of a.points) was.set(p.id, p); } if (b && b.type != 'line') { news.push({ ...b, id: e.id }); for (const p of b.points) points.set(p.id, p); } }
  for (const o of olds) o.box = boxOf(o.xy); const joints = edits.filter(e => isJunction(e) && !e.off && !e.gone);

  /* ---- old streets ---- */
  const lost = new Uint8Array(E.length), traces = new Grid();
  for (const o of olds) if (o.c < DRIVEN) for (const q of E) { const n = q.n * 3 - 3; if (lost[q.i] || !roomIn(o.box, q.p[0], q.p[2], 1) || !roomIn(o.box, q.p[n], q.p[n + 2], 1)) continue; let ok = true; for (let i = 0; ok && i < q.n; i++) { ok = lineDistance(o.xy, q.p[i * 3], q.p[i * 3 + 2]) < .6; if (ok && i) ok = lineDistance(o.xy, (q.p[i * 3] + q.p[i * 3 - 3]) / 2, (q.p[i * 3 + 2] + q.p[i * 3 - 1]) / 2) < .9; } if (ok) lost[q.i] = 1; }
  for (const q of E) if (lost[q.i]) for (let s = 2; s < q.L; s += 6) { const [x, , z, dx, dz] = on(q, 1, s, 0); traces.add(x, z, [x, z, dx, dz, q]); }
  let kept = E.filter(q => !lost[q.i]).map(q => ({ ...q, was: q.i })), top = 0; const ends = new Grid(), fresh = new Set(), signalled = [], lit = new Set();
  for (const q of E) { const n = q.n * 3 - 3; top = max(top, q.a, q.b); if (q.sb) lit.add(q.b); if (q.sa && !q.one) lit.add(q.a); ends.add(q.p[0], q.p[2], [q.p[0], q.p[2], q.a]); ends.add(q.p[n], q.p[n + 2], [q.p[n], q.p[n + 2], q.b]); if (lost[q.i]) { fresh.add(q.a); fresh.add(q.b); if (q.sb) signalled.push([q.p[n], q.p[n + 2]]); if (q.sa) signalled.push([q.p[0], q.p[2]]); } }
  const degree = new Map(), more = (n, k) => degree.set(n, (degree.get(n) || 0) + k); for (const q of kept) { more(q.a, 1); more(q.b, 1); }

  /* ---- points that streets share ---- */
  const known = new Map(), splits = []; const nodeAt = (x, z) => { let best = null, d = .4; for (const [u, v, n] of ends.near(x, z, 1)) { const e = hypot(u - x, v - z); if (e < d) { d = e; best = n; } } return best; };
  function split(x, z) { // a street of the map that runs through the point without ending there
    let q = null, d = .6; for (const e of kept) { const b = e.box ||= boxOf(pointsOf(e).map(p => [p[0], p[2]])); if (!roomIn(b, x, z, 1)) continue; const v = lineDistance(e.flat ||= pointsOf(e).map(p => [p[0], p[2]]), x, z); if (v < d) { d = v; q = e; } } if (!q) return null;
    const P = pointsOf(q); let i = 1, best = 1e9; for (let k = 1; k < P.length; k++) { const v = lineDistance([[P[k - 1][0], P[k - 1][2]], [P[k][0], P[k][2]]], x, z); if (v < best) { best = v; i = k; } } const a = P[i - 1], b = P[i], t = min(1, max(0, ((x - a[0]) * (b[0] - a[0]) + (z - a[2]) * (b[2] - a[2])) / (hypot(b[0] - a[0], b[2] - a[2]) ** 2 || 1))), m = [x, a[1] + (b[1] - a[1]) * t, z], n = ++top, side = (pts, o) => ({ ...q, ...lineOf(pts), box: null, flat: null, part: true, ...o });
    const one = side([...P.slice(0, i), m], { b: n, sb: 0 }), two = side([m, ...P.slice(i)], { a: n, sa: 0 }); if (one.L < .5 || two.L < .5) { top--; return one.L < .5 ? q.a : q.b; } kept.splice(kept.indexOf(q), 1, one, two); more(n, 2); splits.push(q.was); return n;
  }
  function node(id, x, z) { let n = known.get(id); if (n != null) return n; if (id.startsWith('osm:')) { const p = was.get(id); if (p) [x, z] = [p.x, p.z]; n = nodeAt(x, z); if (n == null && !p) n = split(x, z); } known.set(id, n ??= ++top); return n; }

  /* ---- new streets ---- */
  const added = [], arms = new Map(), streets = news.filter(q => q.sections.some(s => typeOf(q, s) < DRIVEN && lanesIn(s))); for (const q of streets) q.points.forEach((p, i) => arms.set(p.id, (arms.get(p.id) || 0) + (i && i < q.points.length - 1 ? 2 : 1)));
  const heights = new Map(), layout = q => { let r = heights.get(q); if (!r) { const { xy, at } = pathOf(q), s = lengths(xy), high = risesOf(q.points, at.map(i => s[i]), H); heights.set(q, r = { xy, at, s, L: s.at(-1), level: (v, x, z) => high?.(v) ?? H(x, z) }); } return r; };
  /* the line from one length to another, in either direction, `off` metres to its right as the points go */
  function stretch(q, from, to, off = 0) { const { xy, s, level } = layout(q), a = min(from, to), b = max(from, to), v = [a, ...s.filter(t => t > a + .05 && t < b - .05), b], full = [v[0]]; for (let i = 1; i < v.length; i++) { const n = ceil((v[i] - v[i - 1]) / 12); for (let k = 1; k <= n; k++) full.push(v[i - 1] + (v[i] - v[i - 1]) * k / n); } let i = 1; const flat = full.map(t => { while (i < s.length - 1 && s[i] < t) i++; const u = (t - s[i - 1]) / (s[i] - s[i - 1] || 1); return [xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * u, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * u]; }), out = beside(flat, off).map(([x, z], k) => [x, level(full[k], ...flat[k]), z]); return from > to ? out.reverse() : out; }
  const volume = (x, z, dx, dz) => { let best = 0; for (const [u, v, ex, ez, q] of traces.near(x, z, 25)) { const dot = dx * ex + dz * ez; if (abs(dot) < .8 || hypot(u - x, v - z) > 25) continue; best = max(best, dot > 0 ? daily[q.i * 2] : q.one ? 0 : daily[q.i * 2 + 1]); } return best; };
  /* the street of the map that ran here: [street, 1 = the same way] */
  const heir = (x, z, dx, dz) => { let best = null, d = 25; for (const [u, v, ex, ez, q] of traces.near(x, z, 25)) { const e = hypot(u - x, v - z), dot = dx * ex + dz * ez; if (e < d && abs(dot) > .8) { d = e; best = [q, dot > 0 ? 1 : -1]; } } return best; };
  for (const q of streets) {
    const P = q.points, last = P.length - 1, { at, s } = layout(q), starts = new Set(q.sections.map(k => max(0, P.findIndex(p => p.id == k.at)))), N = P.map(p => arms.get(p.id) > 2 || was.has(p.id) || p.id.startsWith('osm:') || starts.size ? node(p.id, p.x, p.z) : null), meets = P.map((p, i) => arms.get(p.id) + (degree.get(N[i]) || 0) > (i && i < last ? 2 : 1)), cuts = P.map((_, i) => i).filter(i => !i || i == last || starts.has(i) || meets[i]);
    for (let k = 1; k < cuts.length; k++) {
      const i = cuts[k - 1], j = cuts[k], sec = sectionAt(q, i), c = typeOf(q, sec); if (c >= DRIVEN || sec.type == 'line' || s[at[j]] - s[at[i]] < .5) continue; const ways = carriageways(sec), end = (i, d) => ways.length > 1 && !meets[i] && i && i < last ? known.get(P[i].id + d) ?? (known.set(P[i].id + d, ++top), top) : N[i];
      for (const w of ways) { const pts = stretch(q, s[at[i]], s[at[j]], w.o), back = w.d == -1, A = end(i, w.d || 0), B = end(j, w.d || 0); if (back) pts.reverse(); const e = { ...lineOf(pts), a: back ? B : A, b: back ? A : B, c, one: w.one, sa: 0, sb: 0, w: w.w, mid: (sec.shift || 0) * (back ? -1 : 1), fwd: w.fwd, back: w.back }; if (e.L < .5) continue; const [x, , z, dx, dz] = on(e, 1, e.L / 2, 0); e.day = [volume(x, z, dx, dz) || USUAL[c], w.one ? 0 : volume(x, z, -dx, -dz) || USUAL[c]]; const old = q.id.startsWith('osm:') && heir(x, z, dx, dz); if (old) inherit(e, ...old); added.push(e); fresh.add(e.a); fresh.add(e.b); }
    }
  }
  for (const [x, z, dx, dz] of marks) for (const list of [kept, added]) {
    const q = list.find(q => { const l = q.flat ||= pointsOf(q).map(p => [p[0], p[2]]), b = q.box ||= boxOf(l); if (!roomIn(b, x, z, 2) || lineDistance(l, x, z) > 1.5) return false; const h = hitOf(q, x, z); return abs(h.dx * dx + h.dz * dz) > .9 && h.s > 3 && h.s < q.L - 3; }); if (!q) continue;
    const { i, m } = hitOf(q, x, z), P = pointsOf(q), n = ++top, side = (pts, o) => ({ ...q, ...lineOf(pts), box: null, flat: null, part: true, ...o }); list.splice(list.indexOf(q), 1, side([...P.slice(0, i), m], { b: n, sb: 0 }), side([m, ...P.slice(i)], { a: n, sa: 0 })); break;
  }
  for (const q of kept) if (q.part) { fresh.add(q.a); fresh.add(q.b); }
  const sites = joints.map(j => ({ j, nodes: [...new Set(j.nodes.map((id, i) => { const p = points.get(id) || was.get(id), at = j.spots?.[i] || (j.nodes.length < 2 ? [j.x, j.z] : null); return known.get(id) ?? (p ? node(id, p.x, p.z) : at ? node(id, ...at) : null); }).filter(n => n != null))] })); for (const o of sites) for (const n of o.nodes) fresh.add(n);
  for (const o of sites) if (o.j.round) o.nodes = roundabout(o, kept, added, fresh, () => ++top);
  const all = [...kept, ...added]; all.forEach((q, i) => { q.i = i; });

  /* ---- lights ---- */
  const place = new Map(), touching = new Map(); for (const q of all) { const n = q.n * 3 - 3; place.set(q.a, [q.p[0], q.p[2]]); place.set(q.b, [q.p[n], q.p[n + 2]]); for (const k of [q.a, q.b]) (touching.get(k) || touching.set(k, []).get(k)).push(q); }
  const light = (n, on) => { for (const q of touching.get(n) || []) { if (q.b == n) q.sb = on ? 16 : 0; if (q.a == n) q.sa = on ? 32 : 0; } }, decided = new Set();
  for (const { j, nodes } of sites) { if (j.round) { for (const n of nodes) { decided.add(n); light(n, false); } continue; } const on = j.lights ?? nodes.some(n => place.has(n) && (lit.has(n) || touching.get(n).some(q => q.b == n ? q.sb : q.sa) || signalled.some(([x, z]) => hypot(x - place.get(n)[0], z - place.get(n)[1]) < 30))); for (const n of nodes) { decided.add(n); light(n, on); } }
  for (const n of fresh) if (!decided.has(n) && (lit.has(n) || touching.get(n)?.length > 2 && signalled.some(([x, z]) => hypot(x - place.get(n)[0], z - place.get(n)[1]) < 12))) light(n, true);

  /* ---- what is still true of the old signals ---- */
  const id = (i, k) => i * 2 + k, volumes = new Float32Array(all.length * 2), stop = {}, tracks = {}; for (const q of all) for (const k of [0, 1]) volumes[id(q.i, k)] = q.day ? q.day[k] : daily[id(q.was, k)];
  const moved = lines.map(r => moveRoute(r, olds, news, all, { stretch, layout })); if (reroute) for (let i = 0; i < count; i++) { const line = reroute(i, moved[i]?.line || lines[i], moved[i]?.cut || null); if (line) moved[i] = { line, keep: [], fresh: line.L ? [[0, line.L]] : [], whole: true }; }
  const shifted = (n, m) => { const o = moved[n]; if (!o) return m; const k = o.keep.find(([a, b]) => m >= a && m <= b); return k ? m + k[2] : null; };
  if (signals) for (const q of kept) for (const k of [0, 1]) { const from = id(q.was, k), to = id(q.i, k), s = signals.stop[from]; if (s != null && !(q.part && !(k ? q.sa : q.sb))) stop[to] = s; const l = signals.tracks[from]; if (l && !q.part) { const o = []; for (let i = 0; i < l.length; i += 4) { const m = shifted(l[i + 2], l[i + 3] / 10); if (m != null) o.push(l[i], l[i + 1], l[i + 2], round(m * 10)); } if (o.length) tracks[to] = o; } }
  const routes = Array.from({ length: count }, (_, i) => moved[i]?.line || lines[i]);
  return { E: all, daily: volumes, lines: routes, joined: sites.filter(o => o.nodes.length > 1 && !o.j.round).map(o => o.nodes), cut: new Map(moved.map((o, i) => [i, o?.cut]).filter(o => o[1])), signals: signals && { streets: all.length, stop, tracks, flip: [] }, finish: (net, flow) => finish({ net, flow, routes, moved, signals, stop, tracks, fresh, sites, shifted, all }) };
}

/* the place on a street nearest to x, z: number of the point after it, the place, metres from the start, direction */
function hitOf(q, x, z) { let best = null, d = 1e9; for (let i = 1; i < q.n; i++) { const a = i * 3 - 3, u = q.p[a + 3] - q.p[a], v = q.p[a + 5] - q.p[a + 2], l = hypot(u, v) || 1e-6, t = min(1, max(0, ((x - q.p[a]) * u + (z - q.p[a + 2]) * v) / (l * l))), m = [q.p[a] + u * t, q.p[a + 1] + (q.p[a + 4] - q.p[a + 1]) * t, q.p[a + 2] + v * t], e = hypot(m[0] - x, m[2] - z); if (e < d) { d = e; best = { i, m, s: q.l[i - 1] + l * t, dx: u / l, dz: v / l }; } } return best; }
/* streets end at the ring instead of the middle of the junction, and the ring becomes one-way streets, anticlockwise; the result is its nodes */
function roundabout({ j, nodes }, kept, added, fresh, number) {
  const R = j.round.r - j.round.ring / 2, own = new Set(nodes), spots = [], lists = [kept, added], out = p => hypot(p[0] - j.x, p[2] - j.z) > R; let c = 9;
  for (const l of lists) for (let i = l.length - 1; i >= 0; i--) { const q = l[i], A = own.has(q.a), B = own.has(q.b); if (!A && !B) continue; let P = pointsOf(q); const cut = P => { const k = P.findIndex(out); if (k < 1) return k ? null : P; const a = P[k - 1], b = P[k]; let lo = 0, hi = 1, m; for (let n = 0; n < 20; n++) { const t = (lo + hi) / 2; m = a.map((v, f) => v + (b[f] - v) * t); out(m) ? hi = t : lo = t; } return [m, ...P.slice(k)]; }, ends = {}; if (A) P = cut(P); if (P && B) P = cut(P.reverse())?.reverse(); if (!P || lineOf(P).L < 1) { l.splice(i, 1); continue; } c = min(c, q.c);
    for (const [k, p] of [A && ['a', P[0]], B && ['b', P.at(-1)]].filter(Boolean)) { const t = Math.atan2(p[2] - j.z, p[0] - j.x); let o = spots.find(o => abs(Math.atan2(Math.sin(o.t - t), Math.cos(o.t - t))) * R < 1.5); if (!o) spots.push(o = { t, p, n: number() }); ends[k] = o.n; fresh.add(o.n); } l[i] = { ...q, ...lineOf(P), ...ends, sa: A ? 0 : q.sa, sb: B ? 0 : q.sb, box: null, flat: null, part: q.was != null }; }
  if (spots.length < 2) return spots.map(o => o.n); spots.sort((a, b) => b.t - a.t); spots.forEach((a, i) => { const b = spots[(i + 1) % spots.length], turn = (a.t - b.t + 4 * Math.PI) % (2 * Math.PI) || 2 * Math.PI, n = max(2, ceil(turn * R / 3)), pts = Array.from({ length: n + 1 }, (_, k) => { const t = a.t - turn * k / n; return [j.x + Math.cos(t) * R, a.p[1] + (b.p[1] - a.p[1]) * k / n, j.z + Math.sin(t) * R]; }), wide = j.round.ring >= 7; added.push({ ...lineOf(pts), a: a.n, b: b.n, c, one: 8, sa: 0, sb: 0, w: j.round.ring, fwd: wide ? 2 : 1, back: 0, day: [USUAL[min(3, c)], 0] }); }); return spots.map(o => o.n);
}

/* junctions touched by the changes; posts, routes, tracks and routeTracks as in signals.json */
function finish({ net, flow, routes, moved, signals, tracks, fresh, sites, shifted, all }) {
  const again = new Set(), rules = createRules({ net, flow, lines: routes }), zebras = new Grid(), none = new Grid(), roads = new Grid(), marks = new Map(), around = new Grid(); for (const J of net.list) if (J.approaches.length) around.add(J.x, J.z, J); for (const n of fresh) { const J = net.of.get(n); if (J?.approaches.length) again.add(J); }
  for (const { j, nodes } of sites) { if (!j.shape) continue; for (const n of nodes) { const J = net.of.get(n); if (J) marks.set(J, j.shape); } for (const z of j.shape.zebras) zebras.add(z[0], z[1], z); }
  /* junctions that only a new course of a route goes through keep their stop lines and signals */
  const met = new Set(), rails = new Grid(); moved.forEach((o, i) => { if (o) for (const [a, b] of o.fresh) { const r = routes[i]; for (let s = a; s <= b; s += 12) { const p = on(r, 1, s, 0); if (r.k != 'b') rails.add(p[0], p[2], p); for (const J of around.near(p[0], p[2], 40)) if (!again.has(J) && !met.has(J) && hypot(p[0] - J.x, p[2] - J.z) < 40) (o.whole ? met : again).add(J); } } }); for (const J of again) met.delete(J);
  for (const J of again) if (!rules.examine(J)) again.delete(J); for (const J of met) if (!rules.examine(J)) met.delete(J); const within = list => (x, z, r) => { for (const J of list) if (hypot(x - J.x, z - J.z) < J.r + r) return true; return false; }, near = within(again), nearAny = met.size ? within([...again, ...met]) : near;
  for (const q of all) { const p = pointsOf(q), m = p[p.length >> 1]; if (near(m[0], m[2], 60 + q.L / 2)) strew(roads, aside(p.map(p => [p[0], p[2]]), q.mid || 0), q.w / 2); }
  const painted = (a, shape) => { let best = 0; for (const [x0, z0, x1, z1] of shape?.stops || []) for (let b = 0; b < min(35, a.q.L); b += .5) { const p = on(a.q, a.d, a.q.L - b, 0), x = (x0 + x1) / 2 - p[0], z = (z0 + z1) / 2 - p[2]; if (abs(x * p[3] + z * p[4]) < .3 && abs(z * p[3] - x * p[4]) < a.q.w / 2 + .5 && abs((x1 - x0) * p[3] + (z1 - z0) * p[4]) < .5 * hypot(x1 - x0, z1 - z0)) best = max(best, b); } return best; };
  const fixed = new Set(); for (const J of again) J.approaches.forEach((a, i) => { const b = painted(a, marks.get(J)); if (b) { a.stop = min(b + .3, max(1, a.room - 5)); fixed.add(a); } else rules.stopLine(J, i, zebras, none); }); for (let k = 0; k < 2; k++) routes.forEach((r, i) => { if (passes(r, nearAny)) rules.clearRoute(r, () => { }); });
  if (!signals) return null; const now = signals.nodes?.map(n => { const J = net.of.get(n); return J && !again.has(J) ? J.i : -1; }) || [], posts = []; for (let i = 0; i < signals.posts.length; i += 6) { const J = now[signals.posts[i + 4]]; if (J >= 0) posts.push(...signals.posts.slice(i, i + 4), J, signals.posts[i + 5]); }
  for (const J of again) if (J.lit) { net.groups(J); for (const a of J.approaches) posts.push(...rules.postsOf(a, roads).flat()); }
  const cross = routes.map((r, i) => {
    const l = signals.routes[i] || [], out = []; for (let k = 0; k < l.length; k += 4) { const J = now[l[k]], a = shifted(i, l[k + 2] / 10), b = shifted(i, l[k + 3] / 10); if (J >= 0 && a != null && b != null) out.push([J, l[k + 1], round(a * 10), round(b * 10)]); } if (passes(r, moved[i]?.whole ? nearAny : near)) out.push(...rules.passages(r).filter(p => moved[i]?.whole || again.has(net.list[p[0]]))); return out.sort((a, b) => a[2] - b[2]).flat();
  });
  const beside = r => { if (rails.m.size) for (let s = 0; s <= r.L; s += 8) { const p = on(r, 1, s, 0); for (const [x, , z] of rails.near(p[0], p[2], 13)) if (hypot(x - p[0], z - p[2]) < 13) return true; } return false; };
  for (const q of all) if (q.was == null || q.part || !net.inner[q.i] && beside(q)) for (const d of q.one ? [1] : [1, -1]) if (!net.inner[q.i]) { const l = rules.tracksOf(q, d), k = flow.id(q, d); if (l.length) tracks[k] = l; else delete tracks[k]; }
  const routeTracks = {}; routes.forEach((r, i) => { if (r.k != 'b') return; const l = signals.routeTracks[i], out = []; if (moved[i] || beside(r)) { const all = rules.routeTracksOf(r, cross[i]); if (all.length) routeTracks[i] = all; return; } for (let k = 0; k < (l?.length || 0); k += 4) { const m = shifted(l[k + 2], l[k + 3] / 10); if (m != null) out.push(l[k], l[k + 1], l[k + 2], round(m * 10)); } if (out.length) routeTracks[i] = out; });
  return { posts, routes: cross, tracks, routeTracks, changed: again };
}
const passes = (r, near) => { for (let s = 0, i = 1; s < r.L; s += 25) { while (i < r.n - 1 && r.l[i] < s) i++; const a = i * 3, t = (s - r.l[i - 1]) / (r.l[i] - r.l[i - 1] || 1e-6), p = r.p; if (near(p[a - 3] + (p[a] - p[a - 3]) * t, p[a - 1] + (p[a + 2] - p[a - 1]) * t, 25)) return true; } return false; };

/* A bus or a tram route along changed streets: { line, keep: [[from, to, shift], …] parts as before, in metres of the old route, fresh: [[from, to], …] new parts, in metres of the new one }, or null when nothing changed.
   Where its street is gone, it takes another way; with none left only the longest part of the route remains. */
function moveRoute(r, olds, news, E, { stretch, layout }) {
  const fits = q => r.k == 'b' ? q.c < 5 : r.k == 't' ? q.c == 9 : q.c == 8, near = olds.filter(o => fits(o) && !(o.now && sameLine(o.q, o.now))); if (!near.length) return null; const b = r.box ||= boxOf(pointsOf(r).map(p => [p[0], p[2]])), l = near.filter(o => o.box[0] < b[2] + 1 && o.box[2] > b[0] - 1 && o.box[1] < b[3] + 1 && o.box[3] > b[1] - 1); if (!l.length) return null;
  /* a bus drives by the kerb, not in the middle of the street */ const wide = o => r.k != 'b' ? 1.2 : o.wide ??= max(2.2, ...o.q.sections.map(s => profile(s).width / 2 + abs(s.shift || 0))), S = []; for (let i = 1; i < r.n; i++) { const a = r.l[i - 1], n = max(1, ceil((r.l[i] - a) / 4)); for (let k = 0; k < n; k++) S.push(a + (r.l[i] - a) * k / n); } S.push(r.L);
  const at = S.map(s => on(r, 1, s, 0)), of = at.map(([x, , z, dx, dz]) => { let best = null, d = 1e9; for (const o of l) { const w = wide(o); if (!roomIn(o.box, x, z, w)) continue; for (let i = 1; i < o.xy.length; i++) { const e = lineDistance([o.xy[i - 1], o.xy[i]], x, z), u = o.xy[i][0] - o.xy[i - 1][0], v = o.xy[i][1] - o.xy[i - 1][1]; if (e < d && e < w && abs(u * dx + v * dz) > .85 * hypot(u, v)) { d = e; best = o; } } } return best; }), runs = []; let from = 0; for (let i = 1; i <= S.length; i++) if (i == S.length || of[i] != of[from]) { runs.push({ o: of[from], i: from, j: i - 1 }); from = i; } for (const q of runs) if (q.o && S[q.j] - S[q.i] < min(8, lengths(q.o.xy).at(-1) / 2)) q.o = null; if (!runs.some(q => q.o)) return null;
  const parts = []; for (const q of runs) { const moved = q.o && q.o.now && (r.k == 'b' ? q.o.now.sections.some(lanesIn) : true) ? q.o : null, kind = !q.o ? 'keep' : moved ? 'moved' : 'gone', p = parts.at(-1); if (p && p.kind == kind && kind != 'moved') { p.j = q.j; continue; } parts.push({ kind, i: q.i, j: q.j, o: moved }); }
  for (const p of parts) if (p.kind == 'keep') { const a = parts[parts.indexOf(p) - 1], b = parts[parts.indexOf(p) + 1]; p.pts = pointsOf(r).filter((_, k) => r.l[k] > S[p.i] + .01 && r.l[k] < S[p.j] - .01); p.pts = [at[p.i].slice(0, 3), ...p.pts, at[p.j].slice(0, 3)]; if (p.i == p.j) p.pts.length = 1; } else if (p.kind == 'moved') { const { q, now, xy } = p.o, place = i => { let d = 1e9, v = 0; const s = lengths(xy), [x, , z] = at[i]; for (let k = 1; k < xy.length; k++) { const [ax, az] = xy[k - 1], dx = xy[k][0] - ax, dz = xy[k][1] - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), e = hypot(x - ax - dx * t, z - az - dz * t); if (e < d) { d = e; v = s[k - 1] + (s[k] - s[k - 1]) * t; } } return v; }, f = between(q, now, layout); p.pts = stretch(now, f(place(p.i)), f(place(p.j))); if (p.pts.length < 2) p.kind = 'gone'; }
  for (const p of parts) if (p.kind == 'gone') { const k = parts.indexOf(p), a = parts[k - 1]?.pts?.at(-1), b = parts[k + 1]?.pts?.[0]; p.pts = !a || !b ? [] : hypot(a[0] - b[0], a[2] - b[2]) < SHORT ? [] : detour(r.k, a, b, E, news, stretch, layout); }
  const chains = [[]]; for (const p of parts) p.pts ? chains.at(-1).push(p) : chains.push([]); const size = c => c.reduce((n, p) => n + lineOf(p.pts.length ? p.pts : [[0, 0, 0]]).L, 0), chain = chains.reduce((a, b) => size(b) > size(a) ? b : a), pts = [], keep = [], fresh = []; let L = 0;
  for (const p of chain) {
    const start = L; let first = null; for (const q of p.pts) { const o = pts.at(-1), d = o ? hypot(q[0] - o[0], q[2] - o[2]) : 1; if (o) L += d; first ??= L; if (d >= .05) pts.push(q); else L -= d; }
    if (p.kind == 'keep') { keep.push([S[p.i], S[p.j], first - S[p.i]]); if (first > start + .5) fresh.push([start, first]); } else fresh.push([start, L]);
  }
  const cut = chains.length > 1 ? parts.filter(p => !p.pts).map(p => [S[p.i], S[p.j]]) : null; if (pts.length < 2) return { line: { ...r }, keep: [[0, r.L, 0]], fresh: [], cut }; return { line: { ...r, ...lineOf(pts), box: null }, keep, fresh, cut };
}
const roomIn = (b, x, z, r) => x > b[0] - r && z > b[1] - r && x < b[2] + r && z < b[3] + r; // is a place in a box or r metres from it
const sameLine = (a, b) => a.points.length == b.points.length && !!a.smooth == !!b.smooth && a.points.every((p, i) => p.x == b.points[i].x && p.z == b.points[i].z && p.y == b.points[i].y);
/* metres along the old line → metres along the new one, through the points both have */
function between(q, now, layout) {
  const a = pathOf(q), sa = lengths(a.xy), b = layout(now), marks = [[0, 0], [sa.at(-1), b.L]]; q.points.forEach((p, i) => { const k = now.points.findIndex(o => o.id == p.id); if (k >= 0) marks.push([sa[a.at[i]], b.s[b.at[k]]]); }); marks.sort((p, q) => p[0] - q[0]); const l = []; for (const m of marks) if (!l.length || m[0] > l.at(-1)[0] + .01) l.push(m); else l[l.length - 1] = m;
  return v => { let i = 1; while (i < l.length - 1 && l[i][0] < v) i++; const [p, x] = l[i - 1], [q, y] = l[i]; return x + (y - x) * min(1, max(0, (v - p) / (q - p || 1))); };
}
/* the way round for a route, or null: buses take streets of the network, trams and trains the tracks drawn in the editor */
function detour(kind, from, to, E, news, stretch, layout) {
  const links = new Map(), spots = new Map(), link = (a, b, L, pts) => (links.get(a) || links.set(a, []).get(a)).push([b, L, pts]), far = 2500, reach = kind == 'b' ? 60 : 15, mx = (from[0] + to[0]) / 2, mz = (from[2] + to[2]) / 2;
  if (kind == 'b') for (const q of E) { const n = q.n * 3 - 3; if (hypot(q.p[0] - mx, q.p[2] - mz) > far) continue; const pts = () => pointsOf(q); link(q.a, q.b, q.L, pts); if (!q.one) link(q.b, q.a, q.L, () => pts().reverse()); spots.set(q.a, [q.p[0], q.p[1], q.p[2]]); spots.set(q.b, [q.p[n], q.p[n + 1], q.p[n + 2]]); }
  else for (const q of news) { if (!q.sections.some(s => s.strips.some(k => k.kind == 'track')) || (classOf(q) == 8) != (kind == 'p')) continue; const { at, s } = layout(q); q.points.forEach((p, i) => { spots.set(p.id, stretch(q, s[at[i]], s[at[i]])[0]); if (!i) return; const a = s[at[i - 1]], b = s[at[i]]; link(q.points[i - 1].id, p.id, b - a, () => stretch(q, a, b)); link(p.id, q.points[i - 1].id, b - a, () => stretch(q, b, a)); }); }
  const cost = new Map(), came = new Map(), todo = [], dist = (p, q) => hypot(p[0] - q[0], p[2] - q[2]); for (const [k, p] of spots) if (dist(p, from) < reach) { cost.set(k, dist(p, from) * 3); todo.push(k); } let best = null, least = max(1500, dist(from, to) * 6);
  while (todo.length) { let i = 0; for (let k = 1; k < todo.length; k++) if (cost.get(todo[k]) < cost.get(todo[i])) i = k; const k = todo.splice(i, 1)[0], c = cost.get(k); if (c >= least) break; const d = dist(spots.get(k), to); if (d < reach && c + d * 3 < least) { least = c + d * 3; best = k; } for (const [n, L, pts] of links.get(k) || []) if (c + L < (cost.get(n) ?? 1e9)) { if (!todo.includes(n)) todo.push(n); cost.set(n, c + L); came.set(n, [k, pts]); } }
  if (best == null) return null; const out = []; let k = best; while (came.has(k)) { const [p, pts] = came.get(k); out.unshift(...pts()); k = p; } return out.length ? out : [spots.get(best)];
}
