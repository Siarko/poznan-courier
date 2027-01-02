/* Bus, tram and train routes: which stops they have, and their courses where people changed them or something is closed. data/transit.json (map/transit.py) describes the rows `t` of traffic.json in the same order: { stops: [[id, name, x, z in decimetres], …], routes: [{ id, ends: [from, to], color, night, stops: [numbers of stops] }, …] }. No three.js.
   Edits: { id, set, was } of a stop or a route of the map, { id, gone }, or a whole new one:
   stop: { id: 'stop:…', kind: 'stop', x, z, name, wait: seconds }
   route: { id: 'route:…', kind: 'route', use: 'bus' | 'tram' | 'rail', ref, ends, color, night, count: vehicles, stops: [ids in their order], points: [[x, z], …] places it goes through, between which the network finds the way; without them the course is that of the map } */
import { along } from './routing.js'; import { Grid } from './signal-rules.js';
const { min, max, abs, hypot, round, ceil } = Math;
export const KIND = { bus: 'b', tram: 't', rail: 'p' }, USE = { b: 'bus', t: 'tram', p: 'rail' }, isStop = q => q.kind == 'stop' || q.id.startsWith('stop:'), isRoute = q => q.kind == 'route' || q.id.startsWith('route:'), isTransit = q => isStop(q) || isRoute(q);
export const GAP = { b: 4500, t: 3300, p: 5200 }, countOf = q => q.L < 1 ? 0 : q.count ?? max(1, round(q.L / GAP[q.k])); // metres between vehicles of a route
export function checkTransit(q) { const o = q.kind ? q : q.set || {}, list = l => l == null || Array.isArray(l); if (q.gone) return; if (isStop(q) ? q.kind && ![o.x, o.z].every(Number.isFinite) : !list(o.stops) || !list(o.points) || o.points && !(o.points.length > 1 && o.points.every(p => Array.isArray(p) && p.slice(0, 2).every(Number.isFinite))) || q.kind && (!KIND[o.use] || !o.points)) throw new Error('damaged stop or route ' + q.id); }

/* file: transit.json; rows: kinds and numbers of the routes in traffic.json. The result: { stops: Map(id → { id, name, x, z, wait, own }), routes: [{ id, use, ref, ends, color, night, count, stops, points, own, gone, edited }, …] } with the routes of the file first */
export function transitOf(file, rows, edits = []) {
  const stops = new Map(file.stops.map(([id, name, x, z]) => [id, { id, name, x: x / 10, z: z / 10 }])), names = file.stops.map(q => q[0]), routes = rows.map((r, i) => { const q = file.routes[i] || { id: 'route:' + i, ends: ['', ''], stops: [] }; return { ...q, use: USE[r.k], ref: r.ref, stops: q.stops.map(k => names[k]) }; }), at = new Map(routes.map((q, i) => [q.id, i]));
  for (const e of edits) if (isStop(e)) { if (e.kind) stops.set(e.id, { ...e, own: true }); else if (e.gone) stops.delete(e.id); else if (stops.has(e.id)) Object.assign(stops.get(e.id), e.set, { edited: true }); } else if (isRoute(e)) { const i = at.get(e.id); if (e.kind) routes.push({ ...e, stops: e.stops || [], own: true }); else if (i != null) e.gone ? routes[i].gone = true : Object.assign(routes[i], e.set, { edited: true }); }
  return { stops, routes };
}

/* A course through places: { parts: [{ pts: [[x, y, z], …] }, …], cuts: [number of the place that cannot be reached from the one before, …] }. router: of the whole graph; level(x, z, info): height where the network has none */
export function courseOf(points, use, router, level) {
  const rail = use != 'bus', parts = [[]], cuts = [], reach = 60; let last = null, hx = 0, hz = 0;
  points.forEach(([x, z], i) => {
    const at = router.nearest(x, z, { use, reach }); if (!at || at.d > reach) { cuts.push(i); return; } if (last) {
      const back = rail ? Infinity : 240; let R = router.route(last, at, { use, hx, hz, back }); if (!R && !rail) R = router.route(last, at, { use, hx, hz, back, free: true });
      if (R) { parts.at(-1).push(...R.p); const e = along(R, R.L); hx = e[3]; hz = e[4]; } else if (hypot(at.x - last.x, at.z - last.z) > 1) { cuts.push(i); parts.push([]); hx = hz = 0; }
    } last = at;
  }); return { cuts, parts: parts.map(p => lane(p.filter((q, i) => !i || hypot(q[0] - p[i - 1][0], q[2] - p[i - 1][2]) > .05), use, level)).filter(p => p.length > 1) };
}
const AROUND = [30, 90, 200, 400, 800]; // metres before and behind a gap where the way round may begin
/* A line led round some parts of it: gaps are [from, to] in metres. The rest stays exactly where it was. Where there is no way round, the longer side is left. The result: { line: [[x, y or NaN, z], …] or null, lost: [x, z] of the first part without a way round, or null } */
export function roundOf(r, gaps, use, router, level) {
  const list = []; for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { const o = list.at(-1); if (o && a - o[1] < 200) o[1] = max(o[1], b); else list.push([a, b]); }
  const piece = (a, b) => { const out = [], put = s => { const [x, z, , , y] = spotOn(r, s); out.push([x, y, z]); }; if (b - a < 1) return out; put(a); for (let i = 1; i < r.n; i++) if (r.l[i] > a + .1 && r.l[i] < b - .1) out.push([r.p[i * 3], r.p[i * 3 + 1], r.p[i * 3 + 2]]); put(b); return out; }, chains = [[]], reach = use == 'bus' ? 9 : 2; let from = 0, lost = null;
  for (const [a, b] of list) {
    let best = null; for (const m of AROUND) for (const n of AROUND) {
      const s = a - m, e = b + n; if (s < from || e > r.L) continue; const [x, z, hx, hz] = spotOn(r, s), [u, v, gx, gz] = spotOn(r, e), A = router.nearest(x, z, { use, reach }), B = router.nearest(u, v, { use, reach }); if (!A || !B || A.d > reach || B.d > reach) continue; const R = router.route(A, B, { use, hx, hz, back: use == 'bus' ? 240 : Infinity }); if (!R || R.L < 1) continue;
      const w = along(R, R.L), way = w[3] * gx + w[4] * gz, f = along(R, 0), out = f[3] * hx + f[4] * hz, more = R.L - (e - s) + (way < .3 ? 400 : 0) + (out < .3 ? 400 : 0); if (!best || more < best.more - 20) best = { more, s, e, R };
    } if (!best) { chains.at(-1).push(...piece(from, max(from, a - 5))); chains.push([]); lost ||= spotOn(r, a).slice(0, 2); from = min(r.L, b + 5); continue; }
    chains.at(-1).push(...piece(from, best.s), ...lane(best.R.p, use, level)); from = best.e;
  } chains.at(-1).push(...piece(from, r.L)); const size = l => l.reduce((n, p, i) => i ? n + hypot(p[0] - l[i - 1][0], p[2] - l[i - 1][2]) : 0, 0), line = chains.reduce((a, b) => size(b) > size(a) ? b : a).filter((p, i, l) => !i || hypot(p[0] - l[i - 1][0], p[2] - l[i - 1][2]) > .05); return { line: line.length > 1 ? line : null, lost };
}
/* metres from the middle of a street to the lane by the kerb, to the right of the direction d */
function aside(q, d) { const l = q.lanes.filter(l => (l.kind == 'lane' || l.kind == 'bus') && l.dir * d >= 0); if (!l.length) return 0; const o = max(...l.map(l => l.o * d)), only = l.find(l => l.o * d == o); return only.dir || only.width < 5 ? o : only.width / 4; }
/* the same to the track on the right when there are two */
function track(q, d, layer) { const l = q.lanes?.filter(l => l.layer == layer && (!l.dir || l.dir == d)) || []; return l.length ? max(...l.map(l => l.o * d)) : 0; }
function lane(P, use, level) {
  const side = use == 'bus' ? aside : (q, d) => track(q, d, use == 'tram' ? 4 : 5), n = P.length, off = P.map((p, i) => (side(p[3], p[5]) + side((P[i + 1] || p)[3], (P[i + 1] || p)[5])) / 2); return P.map((p, i) => { const a = P[max(0, i - 1)], b = P[min(n - 1, i + 1)], l = hypot(b[0] - a[0], b[2] - a[2]) || 1; let o = 0, w = 0; for (let k = max(0, i - 2); k <= min(n - 1, i + 2); k++) { const v = 1 / (3 + hypot(P[k][0] - p[0], P[k][2] - p[2])); o += off[k] * v; w += v; } o /= w; return [p[0] - (b[2] - a[2]) / l * o, Number.isNaN(p[1]) || p[1] == null ? level(p[0], p[2], p[3]) : p[1], p[2] + (b[0] - a[0]) / l * o]; });
}
export const lineOf = pts => { const n = pts.length, p = new Float32Array(n * 3), l = new Float32Array(n); pts.forEach((q, i) => { p.set(q, i * 3); if (i) l[i] = l[i - 1] + hypot(q[0] - pts[i - 1][0], q[2] - pts[i - 1][2]); }); return { p, l, L: l[n - 1] || 0, n }; };
/* places every now and then on a line, enough for the network to find the same way again; without those that `skip` tells to leave out */
export function placesOn(r, skip = () => false, step = 220) { const out = [], n = max(2, ceil(r.L / step)); for (let i = 0; i <= n; i++) { const [x, z, dx, dz] = spotOn(r, r.L * i / n); if (!skip(x, z, dx, dz)) out.push([x, z]); } return out; }
export function spotOn(r, s) { let a = 1, b = r.n - 1; while (a < b) { const m = a + b >> 1; if (r.l[m] < s) a = m + 1; else b = m; } const i = a * 3, l = r.l[a] - r.l[a - 1] || 1e-6, t = (s - r.l[a - 1]) / l, dx = r.p[i] - r.p[i - 3], dz = r.p[i + 2] - r.p[i - 1]; return [r.p[i - 3] + dx * t, r.p[i - 1] + dz * t, dx / l, dz / l, r.p[i - 2] + (r.p[i + 1] - r.p[i - 2]) * t]; }

/* Heights for new courses, from the streets and routes that already have them: level(x, z) → height or null */
export function heightsFrom(E, lines) { const g = new Grid(); for (const q of [...E, ...lines]) for (let i = 1; i < q.n; i++) { const a = i * 3, n = max(1, ceil((q.l[i] - q.l[i - 1]) / 15)); for (let k = 0; k <= n; k++) { const t = k / n; g.add(q.p[a - 3] + (q.p[a] - q.p[a - 3]) * t, q.p[a - 1] + (q.p[a + 2] - q.p[a - 1]) * t, [q.p, a]); } } return (x, z) => { let d = 4, y = null; for (const [p, a] of g.near(x, z, 20)) { const dx = p[a] - p[a - 3], dz = p[a + 2] - p[a - 1], t = min(1, max(0, ((x - p[a - 3]) * dx + (z - p[a - 1]) * dz) / (dx * dx + dz * dz || 1))), e = hypot(x - p[a - 3] - dx * t, z - p[a - 1] - dz * t); if (e < d) { d = e; y = p[a - 2] + (p[a + 1] - p[a - 2]) * t; } } return y; }; }

/* Where the front of a vehicle stands at the stops of a route: [{ s, stop }, …]. Stops farther than `reach` from the line are left out. cross: crossings of junctions as in signals.json; nobody waits on one when there is room before or behind it */
const REACH = { b: 18, t: 9, p: 14 }, FRONT = { b: 2, t: 12, p: 60 }, LONG = { b: 12.4, t: 32, p: 77 };
export function haltsOf(r, stops, cross = []) {
  const out = []; let from = 0; const len = LONG[r.k]; if (r.L < 1) return out;
  for (const q of stops) {
    let d = REACH[r.k], at = null; for (let i = 1; i < r.n; i++) { if (r.l[i] < from) continue; if (at != null && r.l[i - 1] > at + 250) break; const a = i * 3, x = r.p[a - 3], z = r.p[a - 1], dx = r.p[a] - x, dz = r.p[a + 2] - z, t = min(1, max(0, ((q.x - x) * dx + (q.z - z) * dz) / (dx * dx + dz * dz || 1))), e = hypot(q.x - x - dx * t, q.z - z - dz * t), s = r.l[i - 1] + (r.l[i] - r.l[i - 1]) * t; if (s >= from && e < d - .01) { d = e; at = s; } }
    if (at == null) continue; from = at + 1; let s = min(r.L, max(len, at + FRONT[r.k])); for (let k = 0; k < cross.length; k += 4) { const a = cross[k + 2] / 10, b = cross[k + 3] / 10; if (s <= a || s >= b + len) continue; const behind = b + len + .5, before = a - .8, fits = v => { if (v < 1 || v > r.L || abs(v - s) > 45) return false; for (let j = 0; j < cross.length; j += 4) if (v > cross[j + 2] / 10 && v < cross[j + 3] / 10 + len) return false; return true; }, l = [before, behind].filter(fits).sort((u, v) => abs(u - s) - abs(v - s)); if (l.length) s = l[0]; break; }
    const o = out.at(-1); if (o && s < o.s + len * .6) continue; out.push({ s, stop: q });
  } return out;
}
