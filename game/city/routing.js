/* Finding the way over a network of lines: the nearest line, the best route, the distance from everywhere to one place, moving along a route. The networks come from streetsWeb and graphWeb.
   Metres of the map and seconds. No three.js: it runs in a worker and in node.
   web: { m, from, to, len, start, px, pz, py, along, X, Y, Z, near, joints } with the points start[i] … start[i + 1] of the line i, along = metres from the start of its line, py and Y NaN = on the ground; info(i), allow(i), dir(i), shut[i] = closed */
import { CAR, WALK, BIKE, TRAM, RAIL, BUS } from './graph.js'; import { classOf } from './roads.js'; import { DRIVE as MEAN, pace, GUESTS } from './laws.js'; import { leadsOf, curveOf } from './manual-links.js'; import { squareFinder, sees, straighten, around } from './squares.js';
const { min, max, abs, hypot, atan2, floor, ceil, PI } = Math, CELL = 60, N = 304, HALF = N / 2, WIDE = 8; // cells of 60 m cover the map and a margin
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };

/* who moves. fastest: m/s; bit: which lines of the graph; bend: smallest cosine of a turn; rate(line, d): seconds for a metre along (1) or against (-1) the line, Infinity = no way */
const DRIVE = MEAN.map(v => v / 3.6), byCar = (q, d) => against(q, d) ? Infinity : (q.guests ? GUESTS : 1) * 3.6 / (q.speed || pace(min(4, q.rank ?? classOf(q)), q.limit)), against = (q, d) => q.dir && q.dir != d;
export const USES = {
  street: { fastest: DRIVE[0], rate: (q, d) => q.one && d < 0 || q.barred ? Infinity : (q.guests ? GUESTS : 1) * 3.6 / (q.limit || pace(min(3, q.c), q.sign)) }, // the streets of the traffic, without service roads
  car: { fastest: DRIVE[0], bit: CAR, rate: byCar },
  bus: { fastest: DRIVE[0], bit: BUS, rate: byCar },
  walk: { fastest: 1.35, bit: WALK, rate: q => (q.layer == 0 ? q.lanes.some(l => l.kind == 'walk') ? 1.1 : classOf(q) > 2 ? 1.25 : 2 : q.layer == 1 ? 1.1 : 1) / 1.35 },
  bike: { fastest: 4.7, bit: BIKE, rate: (q, d) => { const lanes = q.lanes.filter(l => l.kind == 'cycle'), own = lanes.some(l => !l.dir || l.dir == d); if (lanes.length && !own && !q.driven) return Infinity; return (own ? 1 : q.type == 'steps' ? 8 : q.driven ? against(q, d) && !q.contra ? Infinity : [9, 2, 1.5, 1.15, 1.2][min(4, classOf(q))] : 1.3) / 4.7; } },
  tram: { fastest: 9, bit: TRAM, bend: .5, rate: () => 1 / 9 },
  rail: { fastest: 22, bit: RAIL, bend: .7, rate: () => 1 / 22 },
};

/* forbidden turns, [line, direction, line, direction, bits, …], as Map(state → Map(state → bits)); state = line * 2, + 1 against the line */
function banned(l) { if (!l.length) return null; const m = new Map(), state = (i, d) => i * 2 + (d < 0); for (let k = 0; k < l.length; k += 5) { const a = state(l[k], l[k + 1]), b = state(l[k + 2], l[k + 3]); m.has(a) || m.set(a, new Map()); m.get(a).set(b, l[k + 4]); } return m; }
function joined(web) { const { m, from, to } = web, n = web.X.length, near = new Int32Array(n + 1); for (let i = 0; i < m; i++) { near[from[i] + 1]++; near[to[i] + 1]++; } for (let i = 0; i < n; i++) near[i + 1] += near[i]; const at = near.slice(), joints = new Int32Array(m * 2); for (let i = 0; i < m; i++) { joints[at[from[i]]++] = i; joints[at[to[i]]++] = i; } web.near = near; web.joints = joints; return web; }

/* no line is shorter than the way between its nodes, or the search would take it for a short cut */
const spanning = (len, { from, to, X, Z }) => len.map((l, i) => max(l, hypot(X[from[i]] - X[to[i]], Z[from[i]] - Z[to[i]])));
/* E: from readStreets in flow.js; a line of the web is the street with the same number */
export function streetsWeb(E, bans = [], links = null) {
  const m = E.length, number = new Map(), X = [], Y = [], Z = [], start = new Int32Array(m + 1); E.forEach((q, i) => { start[i + 1] = start[i] + q.n; }); const size = start[m], web = { m, start, from: new Int32Array(m), to: new Int32Array(m), len: Float64Array.from(E, q => q.L), px: new Float32Array(size), py: new Float32Array(size), pz: new Float32Array(size), along: new Float32Array(size), shut: Uint8Array.from(E, q => q.closed ? 1 : 0), top: E.reduce((n, q) => max(n, q.limit || pace(0, q.sign)), 0) / 3.6, bans: banned(bans), leads: leadsOf(links), info: i => E[i], allow: () => -1, dir: i => E[i].one ? 1 : 0 };
  /* a slip road ends in its lane, so the place of a node is the one that two streets agree on */
  const sure = [], node = (k, q, i) => { let n = number.get(k); if (n === undefined) number.set(k, n = X.length); if (sure[n]) return n; sure[n] = X[n] !== undefined && hypot(X[n] - q.p[i], Z[n] - q.p[i + 2]) < .2; X[n] = q.p[i]; Y[n] = q.p[i + 1]; Z[n] = q.p[i + 2]; return n; };
  E.forEach((q, i) => { const s = start[i]; for (let k = 0; k < q.n; k++) { web.px[s + k] = q.p[k * 3]; web.py[s + k] = q.p[k * 3 + 1]; web.pz[s + k] = q.p[k * 3 + 2]; } web.along.set(q.l, s); web.from[i] = node(q.a, q, 0); web.to[i] = node(q.b, q, q.n * 3 - 3); });
  web.X = Float32Array.from(X); web.Y = Float32Array.from(Y); web.Z = Float32Array.from(Z); web.span = spanning(web.len, web); return joined(web);
}
/* g: from buildGraph. info: { i, id, type, name, on, L, w: width of the carriageway or path, one, …the cross-section from meaningOf } */
export function graphWeb(g) {
  const m = g.from.length, made = new Map(), form = i => g.forms[g.form[i]], along = new Float32Array(g.px.length), Y = new Float32Array(g.X.length).fill(NaN); for (let i = 0; i < m; i++) { for (let k = g.start[i] + 1; k < g.start[i + 1]; k++) along[k] = along[k - 1] + hypot(g.px[k] - g.px[k - 1], g.pz[k] - g.pz[k - 1]); for (const [e, k] of [[g.from[i], g.start[i]], [g.to[i], g.start[i + 1] - 1]]) if (Number.isNaN(Y[e])) Y[e] = g.py[k]; }
  const info = i => { let q = made.get(i); if (!q) { const f = form(i), l = f.driven ? f.lanes.filter(l => l.kind == 'lane' || l.kind == 'bus') : f.lanes; made.set(i, q = { ...f, i, id: g.ids[g.way[i]], type: g.types[g.way[i]], name: g.names[g.way[i]], on: g.on[i], L: g.len[i], w: max(...l.map(l => l.o + l.width / 2)) - min(...l.map(l => l.o - l.width / 2)), one: f.dir ? 1 : 0 }); } return q; };
  return { m, from: g.from, to: g.to, len: g.len, span: spanning(g.len, g), start: g.start, px: g.px, py: g.py, pz: g.pz, along, X: g.X, Y, Z: g.Z, near: g.near, joints: g.joints, shut: new Uint8Array(m), movers: g.movers || [], top: (g.top || 0) / 3.6, bans: banned(g.bans || []), leads: leadsOf(g.links, k => { const i = k >> 1, n = k & 1 ? g.from[i] : g.to[i]; for (let q = g.near[n]; q < g.near[n + 1]; q++) { const j = g.joints[q]; if (j != i && g.way[j] == g.way[i]) return j * 2 + (g.to[j] != n); } return null; }), squares: g.squares || [], lost: i => !!g.piece?.[i] && form(i).square && !form(i).made, info, form: i => g.form[i], forms: g.forms, allow: i => form(i).allow, dir: i => form(i).dir };
}

/* pieces of lines in cells: seg = number of the point where the piece ends, owner = its line */
function gridOf({ m, start, px, pz }) {
  const cell = (x, z) => clamp(floor(x / CELL) + HALF, 0, N - 1) * N + clamp(floor(z / CELL) + HALF, 0, N - 1), each = f => { for (let i = 0; i < m; i++) for (let k = start[i] + 1; k < start[i + 1]; k++) { const x = px[k - 1], z = pz[k - 1], dx = px[k] - x, dz = pz[k] - z, n = max(1, ceil(hypot(dx, dz) / 30)); let old = -1; for (let s = 0; s <= n; s++) { const c = cell(x + dx * s / n, z + dz * s / n); if (c != old) f(c, k, i); old = c; } } };
  const first = new Int32Array(N * N + 1); each(c => { first[c + 1]++; }); for (let i = 0; i < N * N; i++) first[i + 1] += first[i]; const at = first.slice(), seg = new Int32Array(first[N * N]), owner = new Int32Array(first[N * N]); each((c, k, i) => { seg[at[c]] = k; owner[at[c]++] = i; }); return { first, seg, owner };
}
function createHeap() {
  const K = [], V = []; return { get size() { return K.length; }, clear() { K.length = V.length = 0; }, push(k, v) { let i = K.length; while (i) { const p = i - 1 >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }, top: () => K[0], pop() { const r = V[0], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (k <= K[c]) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; } };
}

/* ---- a route: { p: [[x, y, z, info of its line, number of lines meeting there, 0 = not a node, 1 = along that line or -1 = against], …], l: metres to each point, L, turns: [[metres, angle, positive = right], …] } ---- */
const AT = [0, 0, 0, 0, 1, 0, null, 1];
/* [x, y, z, direction x, z, slope, info of the line, 1 along it or -1] s metres from the start; the same array every time */
export function along(R, s) { s = clamp(s, 0, R.L); let a = 1, b = R.p.length - 1; while (a < b) { const m = (a + b) >> 1; if (R.l[m] < s) a = m + 1; else b = m; } const u = R.p[a - 1], v = R.p[a], L = R.l[a] - R.l[a - 1] || 1e-6, t = (s - R.l[a - 1]) / L; AT[0] = u[0] + (v[0] - u[0]) * t; AT[1] = u[1] + (v[1] - u[1]) * t; AT[2] = u[2] + (v[2] - u[2]) * t; AT[3] = (v[0] - u[0]) / L; AT[4] = (v[2] - u[2]) / L; AT[5] = (v[1] - u[1]) / L; AT[6] = v[3]; AT[7] = v[5] || 1; return AT; }
/* where on the route is the place nearest to x, z: [metres from the start, distance]; it looks from `back` metres before s0 to `fwd` after it */
export function project(R, x, z, s0, back = 40, fwd = 160) { let bd = 1e9, bs = s0; for (let i = 1; i < R.p.length; i++) { if (R.l[i] < s0 - back) continue; if (R.l[i - 1] > s0 + fwd) break; const u = R.p[i - 1], v = R.p[i], dx = v[0] - u[0], dz = v[2] - u[2], t = clamp(((x - u[0]) * dx + (z - u[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = hypot(x - u[0] - dx * t, z - u[2] - dz * t); if (d < bd) { bd = d; bs = R.l[i - 1] + (R.l[i] - R.l[i - 1]) * t; } } return [bs, bd]; }
export function pathFrom(p) {
  const l = [0]; for (let i = 1; i < p.length; i++) l[i] = l[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]); const R = { p, l, L: l[l.length - 1], turns: [] }; if (p.length < 2) return null;
  const dir = (s0, s1) => { const a = along(R, s0), x = a[0], z = a[2], b = along(R, s1); return atan2(b[0] - x, b[2] - z); }; let last = -99;
  for (let i = 1; i < p.length - 1; i++) { if (p[i][4] < 3) continue; const s = l[i], t = wrap(dir(s + 4, s + 18) - dir(s - 18, s - 4)); if (abs(t) > .6 && s - last > 22) { R.turns.push([s, -t]); last = s; } } return R;
}
/* metres to the right of a line for someone who goes along it (d = 1) or back: on the pavement or the lane for bikes, by the left edge of a street without a pavement, on the right half of a path */
export function sideOf(q, use, d = 1) {
  if (q.square || q.own) return 0; const l = q.lanes, best = l.filter(k => k.kind == (use == 'bike' ? 'cycle' : 'walk') && (use != 'bike' || !k.dir || k.dir == d)).sort((a, b) => (b.o - a.o) * d)[0]; if (best) return best.o * d + (best.dir ? 0 : min(.6, best.width / 4)); const right = max(...l.map(k => (k.o + d * k.width / 2) * d)), left = max(...l.map(k => (d * k.width / 2 - k.o) * d)); return q.driven ? use == 'bike' ? right - .8 : .5 - left : min(.6, right / 2);
}
/* moves along a route: step(seconds) → { x, y, z, dx, dz, s, line, done }, the same object every time. side: metres to the right of the lines, or a function of the line, or 'walk' or 'bike' for the usual place of those, reached smoothly; ground(x, z): height where the line has none */
export function follow(path, { speed = 1.35, side = 0, from = 0, ground = () => 0, rise = () => 0 } = {}) {
  const usual = typeof side == 'string', offset = typeof side == 'function' ? side : () => side; let w = null; const o = { x: 0, y: 0, z: 0, dx: 0, dz: 1, s: from, line: null, done: false, speed, step(dt) { o.s = min(path.L, o.s + o.speed * dt); o.done = o.s >= path.L; let p = along(path, o.s); if (usual) { const want = sideOf(p[6], side, p[7]), most = o.speed * dt * .5; w = w == null ? want : w + clamp(want - w, -most, most); const [x, , z] = along(path, o.s + .8), q = along(path, o.s - .8), dx = x - q[0], dz = z - q[2], l = hypot(dx, dz); p = along(path, o.s); if (l > .3) { p[3] = dx / l; p[4] = dz / l; } } else w = offset(p[6]); o.x = p[0] - p[4] * w; o.z = p[2] + p[3] * w; o.y = Number.isNaN(p[1]) ? ground(o.x, o.z) : p[1] + rise(o.x, o.z, p[1]); o.dx = p[3]; o.dz = p[4]; o.line = p[6]; return o; } }; return o.step(0), o;
}

export function createRouter(web, { ground = null, rise = null } = {}) {
  const { m, from, to, len, span, start, px, py, pz, along: ps, X, Y, Z, near, joints, shut, info } = web, heap = createHeap(), tables = new Map(); /* nodes where it matters from which line one came */ const strict = new Set([web.bans, web.leads].flatMap(l => l ? [...l.keys()] : []).map(s => s & 1 ? from[s >> 1] : to[s >> 1])); let grid = null, cost = null, prev, stamp, seen, turn = 0;
  /* own kinds of traffic answer to their id and to their name */
  const uses = { ...USES }; for (const q of web.movers || []) uses[q.id] = uses[q.name] ??= { fastest: q.speed / 3.6, bit: q.bit, rate: (f, d) => against(f, d) ? Infinity : 3.6 / q.speed };
  const usable = use => { const bit = uses[use].bit; return bit ? i => !shut[i] && !!(web.allow(i) & bit) : i => !shut[i]; }, degree = n => near[n + 1] - near[n], level = (k, x, z) => Number.isNaN(py[k]) ? ground ? ground(x, z) : NaN : rise ? py[k] + rise(x, z, py[k]) : py[k];
  /* for the graph the usual rates depend on the cross-section alone */
  function rates({ use, rate, avoid }) {
    const u = uses[use], ok = usable(use), f = rate || ((q, d) => q.own ? against(q, d) ? Infinity : q.speed ? 3.6 / q.speed : 1 / u.fastest : u.rate(q, d)), slow = avoid?.length ? q => avoid.includes(q.type) ? 10 : 1 : null, plain = (i, d) => ok(i) ? f(info(i), d) * (slow ? slow(info(i)) : 1) : Infinity; if (rate || !web.forms) return plain;
    const key = use + '/' + (avoid || []).join(); let t = tables.get(key); if (!t) { t = new Float64Array(web.forms.length * 2); web.forms.forEach((q, k) => { for (const d of [1, -1]) t[k * 2 + (d < 0)] = q.allow & u.bit ? f(q, d) * (slow ? slow(q) : 1) : Infinity; }); tables.set(key, t); } return (i, d) => shut[i] ? Infinity : t[web.form(i) * 2 + (d < 0)];
  }

  /* never a square of the map that nothing leads to. { line, i: point where the piece ends, s: metres along the line, x, y, z, d: distance, info }, or null. It looks at least `reach` metres around; y tells a viaduct from the street under it */
  function nearest(x, z, { use = 'street', y = null, reach = 120, accept = null } = {}) {
    const free = within(x, z, use, reach, accept, y); if (free) return free; grid ||= gridOf(web); const ok = usable(use), r = ceil(reach / CELL), I = floor(x / CELL) + HALF, J = floor(z / CELL) + HALF; let bd = 1e9, best = null;
    for (let i = max(0, I - r); i <= min(N - 1, I + r); i++) for (let j = max(0, J - r); j <= min(N - 1, J + r); j++) for (let c = grid.first[i * N + j]; c < grid.first[i * N + j + 1]; c++) {
      const k = grid.seg[c], ax = px[k - 1], az = pz[k - 1], dx = px[k] - ax, dz = pz[k] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), X = ax + dx * t, W = az + dz * t; let d = hypot(x - X, z - W); if (d >= bd) continue; const line = grid.owner[c]; if (!ok(line) || web.lost?.(line) || accept && !accept(info(line))) continue;
      if (y != null) { const a = level(k - 1, X, W), h = a + (level(k, X, W) - a) * t; if (!Number.isNaN(h)) d += max(0, abs(y - h) - 1.5) * 4; if (d >= bd) continue; } bd = d; best = [line, k, t, X, W];
    } if (!best) return null; const [line, k, t, u, v] = best; return { line, i: k - start[line], s: ps[k - 1] + (ps[k] - ps[k - 1]) * t, x: u, y: py[k - 1] + (py[k] - py[k - 1]) * t, z: v, d: bd, info: info(line) };
  }

  /* squares are free to walk on: a place in one is used as it is, and the line is only where the search begins */
  const areas = new Map((web.squares || []).map(q => [q.id, q])), squareAt = q => q?.square ? areas.get(q.id) : null; let finder = null, inner = null;
  function within(x, z, use, reach, accept, y) {
    const bit = uses[use].bit; if (!areas.size || !bit || y != null) return null; finder ||= squareFinder([...areas.values()].filter(q => !q.level)); const q = finder.at(x, z).map(l => l[0]).find(q => q.allow & bit); if (!q) return null;
    if (!inner) { inner = new Map(); for (let i = 0; i < m; i++) if (web.forms[web.form(i)].square && !web.lost(i)) { const { id } = info(i); inner.has(id) ? inner.get(id).push(i) : inner.set(id, [i]); } }
    let best = null, d = 1e9; const l = []; for (const i of inner.get(q.id) || []) { if (shut[i] || accept && !accept(info(i))) continue; const k = start[i], dx = px[k + 1] - px[k], dz = pz[k + 1] - pz[k], t = clamp(((x - px[k]) * dx + (z - pz[k]) * dz) / (dx * dx + dz * dz || 1), 0, 1), u = px[k] + dx * t, v = pz[k] + dz * t; l.push([hypot(x - u, z - v), i, t, u, v]); }
    l.sort((a, b) => a[0] - b[0]); best = l.find(([, , , u, v]) => sees(q, [x, z], [u, v])) || l[0]; if (!best) return null; const [, i, t] = best; return { line: i, i: 1, s: len[i] * t, x, y: NaN, z, d: 0, info: info(i), free: true };
  }

  /* the part of a line from s0 to s1, in either direction */
  function piece(i, s0, s1, out, begins = true) {
    const d = s1 >= s0 ? 1 : -1, a = start[i], b = start[i + 1] - 1, L = len[i], q = info(i), node = s => s == 0 ? degree(from[i]) : s == L ? degree(to[i]) : 0, add = (x, y, z, n) => { const l = out[out.length - 1]; if (l && hypot(l[0] - x, l[2] - z) < .3) { if (n) l[4] = n; return; } if (fresh && l) gaps.add(out.length); out.push([x, y, z, q, n, d]); }, gaps = out.gaps ||= new Set(); let fresh = true;
    const at = s => { let k = a + 1; while (k < b && ps[k] < s) k++; const t = clamp((s - ps[k - 1]) / (ps[k] - ps[k - 1] || 1e-6), 0, 1); return [px[k - 1] + (px[k] - px[k - 1]) * t, py[k - 1] + (py[k] - py[k - 1]) * t, pz[k - 1] + (pz[k] - pz[k - 1]) * t]; };
    add(...at(s0), begins ? node(s0) : 0); fresh = false; if (d > 0) { for (let k = a + 1; k < b; k++) if (ps[k] > s0 && ps[k] < s1) add(px[k], py[k], pz[k], 0); } else for (let k = b - 1; k > a; k--) if (ps[k] < s0 && ps[k] > s1) add(px[k], py[k], pz[k], 0); add(...at(s1), node(s1));
  }
  /* over a gap wider than a slip road leaves, a route goes in a curve from the way in to the way out */
  function curved(p) {
    const wide = [...p.gaps].filter(k => p[k - 2] && p[k + 1] && !p.gaps.has(k - 1) && !p.gaps.has(k + 1) && hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]) > WIDE); if (!wide.length) return p; const out = [], gaps = new Set();
    p.forEach((b, k) => { if (wide.includes(k)) { const a = p[k - 1], o = p[k - 2], c = p[k + 1], way = (u, v) => { const l = hypot(v[0] - u[0], v[2] - u[2]) || 1; return [(v[0] - u[0]) / l, (v[2] - u[2]) / l]; }, [u, v] = way(o, a), [s, t] = way(b, c), [f, g] = way(a, b), l = f * u + g * v < .3 || f * s + g * t < .3 ? [] : curveOf({ x: a[0], y: a[1], z: a[2], dx: -u, dz: -v }, { x: b[0], y: b[1], z: b[2], dx: s, dz: t }); for (const q of l.slice(1, -1)) out.push([...q, b[3], 0, b[5]]); } else if (p.gaps.has(k)) gaps.add(out.length); out.push(b); }); out.gaps = gaps; return out;
  }
  /* Lines that meet may end aside from each other, as a slip road does that begins in its lane: the route goes across between them gradually. Over a junction, where links lead straight ahead, it stays */
  function eased(p, rails = false) {
    if (!p.gaps?.size) return p; if (!rails) p = curved(p); /* rails take the shape of the link itself, see followLinks */ const out = [], aside = k => { const a = p[k - 1], b = p[k], o = p[k - 2]; if (!p.gaps.has(k) || !o) return p.gaps.has(k); const x = b[0] - a[0], z = b[2] - a[2], u = a[0] - o[0], v = a[2] - o[2]; return abs(x * u + z * v) < hypot(x, z) * hypot(u, v) * .7; }; let held = 0; for (let k = 0; k < p.length; k++) {
      if (!aside(k)) { if (k >= held) out.push(p[k]); continue; } const a = p[k - 1], b = p[k], want = clamp(hypot(a[0] - b[0], a[2] - b[2]) * 2, 4, 16), cut = (last, next, stop) => { let u = last, left = want; for (let i = next; ; i += stop) { const v = p[i]; if (!v) return [u, i]; const l = hypot(v[0] - u[0], v[2] - u[2]); if (l >= left) { const t = left / l; return [[u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t, last[3], 0, last[5]], i]; } if (v[4] || p.gaps.has(stop > 0 ? i : i + 1)) return [v, i]; left -= l; u = v; } };
      const [u, i] = cut(a, k - 2, -1), [v, j] = cut(b, k + 1, 1); if (out.at(-1) == a && i >= 0) out.pop(); while (out.length > 1 && hypot(out.at(-1)[0] - a[0], out.at(-1)[2] - a[2]) < hypot(u[0] - a[0], u[2] - a[2]) + .01 && !out.at(-1)[4]) out.pop();
      if (!out.length || hypot(out.at(-1)[0] - u[0], out.at(-1)[2] - u[2]) > .3) out.push(u); out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, b[3], a[4] || b[4], b[5]]); if (v != p[j]) out.push(v); held = j;
    } return out;
  }
  /* direction in which a line leaves (or, with last, ends) when it is used that way */
  const heading = (i, d, last) => { const a = start[i], b = start[i + 1] - 1, k = d > 0 == last ? b : a + 1, x = (px[k] - px[k - 1]) * d, z = (pz[k] - pz[k - 1]) * d, l = hypot(x, z) || 1; return [x / l, z / l]; };

  /* The best route between two places from `nearest`, or null.
     rate(info, d): seconds for a metre instead of the usual ones; fastest: the greatest speed it allows, m/s, 0 = unknown; toll(info, d): seconds for entering a line; avoid: types taken only when there is no other way;
     free: forbidden turns do not count; hx, hz and back: turning round at the start costs `back` seconds */
  function route(A, B, { use = 'street', rate, fastest = rate ? 0 : max(uses[use].fastest, web.top), toll = null, avoid = null, free = false, hx = 0, hz = 0, back = 0 } = {}) {
    if (!A || !B) return null; const w = rates({ use, rate, avoid }), bend = uses[use].bend, a = A.line, b = B.line, La = len[a], Lb = len[b]; if (!cost) { cost = new Float64Array(m * 2); prev = new Int32Array(m * 2); stamp = new Int32Array(m * 2); seen = new Int32Array(X.length); } turn++; heap.clear();
    const left = n => fastest ? hypot(X[n] - B.x, Z[n] - B.z) / fastest : 0, put = (s, c, p) => { if (c < Infinity && (stamp[s] != turn || c < cost[s])) { stamp[s] = turn; cost[s] = c; prev[s] = p; heap.push(c + left(s & 1 ? from[s >> 1] : to[s >> 1]), s); } };
    const k = start[a] + A.i, dot = (px[k] - px[k - 1]) * hx + (pz[k] - pz[k - 1]) * hz, round = hypot(hx, hz) > .1 ? back : 0; put(a * 2, (La - A.s) * w(a, 1) + (dot < 0 ? round : 0), -1); put(a * 2 + 1, A.s * w(a, -1) + (dot > 0 ? round : 0), -1);
    const direct = a == b && A.s != B.s ? abs(A.s - B.s) * w(a, B.s > A.s ? 1 : -1) : a == b ? 0 : Infinity; let best = Infinity, end = -1, way = 1; const limits = (web.bans || web.leads) && !free ? { bans: web.bans, nodes: strict, bit: uses[use].bit || CAR } : null, inB = B.s * w(b, 1), inBack = (Lb - B.s) * w(b, -1);
    while (heap.size) {
      if (heap.top() >= best) break; const s = heap.pop(), i = s >> 1, d = s & 1 ? -1 : 1, n = d > 0 ? to[i] : from[i], each = bend || limits?.nodes.has(n); if (each ? stamp[s] == -turn : seen[n] == turn) continue; const c = cost[s], ban = limits?.bans?.get(s), lead = limits && web.leads?.get(s)?.find(l => l.bits & limits.bit), led = (j, e) => { const k = j * 2 + (e < 0); return !lead || !lead.known.has(k) && (!lead.hub || j == b); }; if (each) stamp[s] = -turn; else seen[n] = turn;
      const [ex, ez] = bend ? heading(i, d, true) : [0, 0], fits = (j, e) => { if (!led(j, e)) return false; if (ban && ban.get(j * 2 + (e < 0)) & limits.bit) return false; if (!bend) return true; const [x, z] = heading(j, e, false); return x * ex + z * ez >= bend; };
      if (from[b] == n && c + inB < best && fits(b, 1)) { best = c + inB; end = s; way = 1; } if (to[b] == n && c + inBack < best && fits(b, -1)) { best = c + inBack; end = s; way = -1; }
      /* over a junction whose links were made by hand, straight to the ways out that they lead to */
      if (lead) for (const o of lead.ways) { const j = o >> 1, e = o & 1 ? -1 : 1, v = w(j, e), at = e > 0 ? from[j] : to[j]; if (v == Infinity || at == n && ban && ban.get(o) & limits.bit) continue; const t = c + hypot(X[at] - X[n], Z[at] - Z[n]) * v; if (j == b && t + (e > 0 ? inB : inBack) < best) { best = t + (e > 0 ? inB : inBack); end = s; way = e; } if (stamp[o] != -turn) put(o, t + span[j] * v + (toll ? toll(info(j), e) : 0), s); }
      for (let k = near[n]; k < near[n + 1]; k++) { const j = joints[k]; if (j == i && from[j] != to[j]) continue; for (const e of from[j] == to[j] ? [1, -1] : [from[j] == n ? 1 : -1]) { const v = w(j, e); if (v == Infinity || !bend && seen[e > 0 ? to[j] : from[j]] == turn || stamp[j * 2 + (e < 0)] == -turn || !fits(j, e)) continue; put(j * 2 + (e < 0), c + span[j] * v + (toll ? toll(info(j), e) : 0), s); } }
    }
    const out = [], ready = c => {
      let p = eased(out, !!bend); if (areas.size) { const L = l => l.reduce((n, q, i) => i ? n + hypot(q[0] - l[i - 1][0], q[2] - l[i - 1][2]) : 0, 0), end = (P, q) => [P.x, NaN, P.z, info(P.line), 0, 1]; if (A.free) p = [end(A), ...p]; if (B.free) p = [...p, end(B)]; const was = L(p); p = straighten(p, squareAt); const home = A.free && B.free && squareAt(A.info), short = home && home == squareAt(B.info) && around(home, p[0], p.at(-1)); if (short) { const l = [p[0], ...short.map(([x, z]) => [x, NaN, z, B.info, 0, 1]), end(B)]; if (L(l) < L(p)) p = l; } if (p.some(q => q[3].square)) c -= (was - L(p)) / uses[use].fastest; }
      const R = pathFrom(p); if (R) R.time = max(0, c); return R; }; if (direct <= best && direct < Infinity) { piece(a, A.s, B.s, out); return ready(direct); } if (end < 0) return null;
    const chain = []; let s = end; while (prev[s] >= 0) { chain.push(s); s = prev[s]; } chain.reverse(); piece(a, A.s, s & 1 ? 0 : La, out); for (const s of chain) piece(s >> 1, s & 1 ? len[s >> 1] : 0, s & 1 ? 0 : len[s >> 1], out); piece(b, way > 0 ? 0 : Lb, B.s, out); return ready(best);
  }

  /* Metres to one place from every node closer than `limit`, for many who go there; one-way streets do not count.
     nodes(): [{ x, y, z, d, dx, dz: the way towards the place }, …]; path(A, { hx, hz, back: metres that turning round is worth, most: length after which the route may stop }) */
  let bridged = null; /* nodes that only links join: Map(node → [[node, metres], …]) */
  function over(n) { if (!bridged) { bridged = new Map(); const put = (a, b) => { const l = bridged.get(a) || bridged.set(a, []).get(a); if (!l.some(o => o[0] == b)) l.push([b, hypot(X[a] - X[b], Z[a] - Z[b])]); }; for (const [s, l] of web.leads || []) for (const q of l) for (const o of q.ways) { const a = s & 1 ? from[s >> 1] : to[s >> 1], b = o & 1 ? to[o >> 1] : from[o >> 1]; if (a != b) { put(a, b); put(b, a); } } } return bridged.get(n) || []; }
  function spread(at, { use = 'street', limit = 750 } = {}) {
    const ok = usable(use), D = new Map(), next = new Map(), done = new Set(), o = at.line, h = createHeap(), first = (n, d) => { D.set(n, d); h.push(d, n); }; first(from[o], at.s); first(to[o], len[o] - at.s);
    while (h.size) { const c = h.top(), n = h.pop(); if (c > limit) break; if (done.has(n)) continue; done.add(n); for (const [e, L] of over(n)) if (c + L < (D.get(e) ?? 1e9)) { D.set(e, c + L); next.set(e, [-1, 1, n]); h.push(c + L, e); } for (let k = near[n]; k < near[n + 1]; k++) { const i = joints[k]; if (!ok(i)) continue; const d = from[i] == n ? 1 : -1, e = d > 0 ? to[i] : from[i], v = c + len[i]; if (v < (D.get(e) ?? 1e9)) { D.set(e, v); next.set(e, [i, -d, n]); h.push(v, e); } } }
    return {
      at, nodes: () => [...D].map(([n, d]) => { const q = next.get(n), gap = q?.[0] < 0 && (hypot(X[q[2]] - X[n], Z[q[2]] - Z[n]) || 1), [dx, dz] = !q ? [0, 0] : gap ? [(X[q[2]] - X[n]) / gap, (Z[q[2]] - Z[n]) / gap] : heading(q[0], q[1], false); return { x: X[n], y: Y[n], z: Z[n], d, dx, dz }; }),
      path(A, { hx = 0, hz = 0, back = 0, most = 170 } = {}) {
        const out = [], a = A.line; if (a == o) { piece(a, A.s, at.s, out); return pathFrom(eased(out)); } const k = start[a] + A.i, fwd = (px[k] - px[k - 1]) * hx + (pz[k] - pz[k - 1]) * hz > 0, da = (D.get(from[a]) ?? 1e9) + A.s + (fwd ? back : 0), db = (D.get(to[a]) ?? 1e9) + len[a] - A.s + (fwd ? 0 : back); if (min(da, db) > 1e8) return null;
        let n = da < db ? from[a] : to[a], L = 0; piece(a, A.s, da < db ? 0 : len[a], out); for (let c = 0; c < 40 && L < most; c++) { const q = next.get(n); if (!q) { piece(o, n == from[o] ? 0 : len[o], at.s, out); break; } const [i, d, e] = q; if (i < 0) { n = e; continue; } piece(i, d > 0 ? 0 : len[i], d > 0 ? len[i] : 0, out); L += len[i]; n = e; } return pathFrom(eased(out));
      },
    };
  }
  return { web, uses, nearest, route, spread };
}
