/* The network of everything that moves: nodes and the lines between them, made from the curves of streets, paths and tracks and from the edits of them. It is never stored, so it cannot differ from the streets.
   Data: data/ways.json (map/ways.mjs). Coordinates in metres of the map. No three.js here: it runs in a worker, on a page and in node.
   A curve is cut into lines where it meets another one and where its cross-section changes. */
import { TYPES, DRIVEN, before, after, isCurve, pathOf, profile } from './roads.js'; import { expandCurve } from './world.js'; import { ruleGraph, allowed, bitsOf, moversOf } from './rules.js'; import { lawsOf, underLaw, turnsUnderLaw, topOf } from './laws.js';
const { min, hypot, floor, ceil, round, sign } = Math, EDGE = 9000, BORDER = 60, CELL = 500, N = EDGE * 2 / CELL; // metres; what ends nearer than BORDER to the edge of the map goes on outside of it
export const LAYERS = ['car', 'service', 'walk', 'bike', 'tram', 'rail', 'own'], CELLS = N; // own: paths drawn by hand, which only the network has
export const CAR = 1, WALK = 2, BIKE = 4, TRAM = 8, RAIL = 16, BUS = 32; // who may use a line, as bits
export const PROBLEMS = ['gap', 'piece', 'trap', 'end'], GAP = 5, SCRAP = 10; // most metres between the end of a path and the way that it does not reach; a shorter piece on its own, such as steps by a door, is `minor`
const FAST = /^(motorway|trunk)/, USERS = [CAR, WALK, BIKE, TRAM, RAIL, BUS], MAIN = [CAR, CAR, WALK, BIKE, TRAM, RAIL];

/* the strips on which something moves: { layer, kind, width, dir, o: metres to the right of the line } */
export function lanesOf(type, section) {
  const p = profile(section), l = section.strips; let x = -p.width / 2 - p.left.reduce((n, q) => n + q.width, 0); const out = [];
  for (const q of l) { const o = x + q.width / 2; x += q.width; const layer = DRIVEN.has(q.kind) ? type == 'service' || type == 'track' ? 1 : 0 : { walk: 2, cycle: 3, track: type == 'rail' ? 5 : 4 }[q.kind]; if (layer != null) out.push({ layer, kind: q.kind, width: q.width, dir: sign(q.dir || 0), o }); } return out;
}
/* what a cross-section means for the traffic: { lanes, layer, allow, dir: 1 along, -1 against, 0 both ways, driven: number of lanes } */
export function meaningOf(type, section) {
  if (type == 'construction' || type == 'line') return null; const lanes = lanesOf(type, section); if (!lanes.length) return null; const driven = lanes.filter(q => DRIVEN.has(q.kind)), has = k => lanes.some(q => q.kind == k), tracks = lanes.some(q => q.kind == 'track');
  const layer = driven.length ? driven[0].layer : min(...lanes.map(q => q.layer)); let allow = 0; if (driven.length) allow |= (has('lane') ? CAR | BUS : BUS) | (FAST.test(type) ? 0 : WALK | BIKE); if (has('walk')) allow |= WALK; if (has('cycle') || type == 'path') allow |= BIKE; if (tracks) allow |= type == 'rail' ? RAIL : TRAM;
  const f = driven.some(q => q.dir > 0), b = driven.some(q => q.dir < 0), both = driven.some(q => !q.dir); return { lanes, layer, allow, dir: both || f == b ? 0 : f ? 1 : -1, driven: driven.length, type, section };
}
/* a path of its own: a curve of the type `line` with `use` */
export const isPath = q => q?.type == 'line' && Array.isArray(q.use);
const meaningOfPath = (q, movers) => { const dir = sign(q.sections[0].strips[0].dir || 0), usual = bitsOf(q.use, movers); return { lanes: [{ layer: 6, kind: 'line', width: 1, dir, o: 0 }], layer: 6, allow: q.closed ? 0 : usual, usual, dir, driven: 0, type: 'line', section: q.sections[0], own: true, speed: q.speed || null, tags: q.tags, closed: !!q.closed }; };
const grow = (Type, n) => { let a = new Type(n), k = 0; return { push(v) { if (k == a.length) { const b = new Type(k * 2); b.set(a); a = b; } a[k++] = v; }, get n() { return k; }, done: () => a.slice(0, k) }; };
const spot = (u, v) => (u + 131072) * 262144 + v + 131072, spotOf = p => spot(round(p.x * 10), round(p.z * 10)); // a place in decimetres as one number
const cellOf = (x, z) => { const at = v => min(N - 1, Math.max(0, floor((v + EDGE) / CELL))); return at(x) * N + at(z); }, outside = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > EDGE - BORDER;
/* parents with path halving; join(a, b), root(a) */
function sets(n) { const p = new Int32Array(n).map((_, i) => i), root = a => { while (p[a] != a) a = p[a] = p[p[a]]; return a; }; return { root, join(a, b) { a = root(a); b = root(b); if (a != b) p[b] = a; } }; }

/* curves from the file and from the edits in one form: { id, type, name, n, x(i), z(i), y(i), key(i), node: numbers of the points that others may share, parts: [[point, form], …], under(i) } */
function gather(file, edits, formOf, pathForm, lawOf) {
  const out = [], changed = new Set(), origin = new Map(), pattern = new Map(); edits = edits.filter(isCurve); for (const e of edits) { changed.add(e.id); for (const p of before(e)?.points || []) origin.set(p.id, spotOf(p)); }
  for (const [number, t, name, f, line, y] of file.ways) {
    const id = 'osm:w' + number; if (changed.has(id)) continue; const type = file.types[t], law = lawOf(number), key = (law + 1) * 2 ** 20 + t * 4096 + f; let form = pattern.get(key);
    if (form === undefined) { const { level, footway, ...section } = file.forms[f]; pattern.set(key, form = formOf(type, expandCurve({ type, nodes: [0, 1], xz: [0, 0, 1, 1], section }).sections[0], { level, footway }, law)); } if (form < 0) continue;
    const n = line.length / 2, x = new Float64Array(n), z = new Float64Array(n), keys = new Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { a += line[i * 2]; b += line[i * 2 + 1]; x[i] = a / 10; z[i] = b / 10; keys[i] = spot(a, b); }
    out.push({ id, type, name: file.names[name], x, z, y, keys, at: null, parts: [[0, form]] });
  }
  /* a street that nobody edited still has its points where they were, so a point of the map is found by its first place */
  for (const e of edits) {
    const q = after(e); if (!q?.points || q.type == 'line' && !isPath(q)) continue; const { xy, at } = pathOf(q), P = q.points, y = P.some(p => p.y != null) ? new Array(xy.length).fill(null) : null;
    if (y) P.forEach((p, i) => { const b = P[i + 1]; y[at[i]] = p.y ?? null; if (b && (p.y != null || b.y != null)) { const u = p.y ?? p.g, v = b.y ?? b.g; if (u != null && v != null) for (let k = at[i] + 1; k < at[i + 1]; k++) y[k] = u + (v - u) * (k - at[i]) / (at[i + 1] - at[i]); } });
    const parts = isPath(q) ? [[0, pathForm(q)]] : q.sections.map(s => [Math.max(0, P.findIndex(p => p.id == s.at)), formOf(s.type || q.type, s, { level: q.level, footway: q.footway }, e.id.startsWith('osm:w') ? lawOf(+e.id.slice(5)) : -1)]); parts[0][0] = 0;
    out.push({ id: e.id, type: q.type, name: q.name || '', x: Float64Array.from(xy, p => p[0]), z: Float64Array.from(xy, p => p[1]), y, keys: P.map(p => origin.get(p.id) ?? (p.id.startsWith('osm:') ? spotOf(p) : p.id)), at, parts, points: P });
  } tie(out); return out;
}
/* points of own paths with `tie` go to the nearest place of the curve with that id, which gets a point there */
const TIED = 3; // metres; an end taken farther away was meant to come loose
function tie(out) {
  let by = null; for (const q of out) for (const e of q.points && q.at && isPathEntry(q) ? q.points.keys() : []) {
    const id = q.points[e].tie; if (!id) continue; by ||= new Map(out.map(o => [o.id, o])); const o = by.get(id); if (!o || o == q) continue; const x = q.x[q.at[e]], z = q.z[q.at[e]]; let d = TIED, k = -1, t = 0;
    for (let i = 1; i < o.x.length; i++) { const dx = o.x[i] - o.x[i - 1], dz = o.z[i] - o.z[i - 1], u = min(1, Math.max(0, ((x - o.x[i - 1]) * dx + (z - o.z[i - 1]) * dz) / (dx * dx + dz * dz || 1))), v = hypot(o.x[i - 1] + dx * u - x, o.z[i - 1] + dz * u - z); if (v < d) { d = v; k = i; t = u; } } if (k < 0) continue;
    const L = hypot(o.x[k] - o.x[k - 1], o.z[k] - o.z[k - 1]), at = i => o.at ? o.at.indexOf(i) : i, close = L * t < .15 ? k - 1 : L * (1 - t) < .15 ? k : -1; let v = close, n = close < 0 ? -1 : at(close);
    if (n < 0) { if (v < 0) { v = k; const put = (a, w) => { const l = Array.from(a); l.splice(k, 0, w); return l; }, mix = a => a[k - 1] + (a[k] - a[k - 1]) * t; if (o.y) { const a = o.y[k - 1], b = o.y[k]; o.y = put(o.y, a == null || b == null ? a ?? b : a + (b - a) * t); } const u = mix(o.x), w = mix(o.z); o.x = Float64Array.from(put(o.x, u)); o.z = Float64Array.from(put(o.z, w)); if (o.at) o.at = o.at.map(i => i >= k ? i + 1 : i); }
      n = o.at ? o.at.findIndex(i => i > v) : v; if (o.at) o.at = [...o.at.slice(0, n), v, ...o.at.slice(n)]; o.keys = [...o.keys.slice(0, n), `tie:${q.id}/${q.points[e].id}`, ...o.keys.slice(n)]; if (o.points) o.points = [...o.points.slice(0, n), { ...o.points[n - 1], tie: null }, ...o.points.slice(n)]; o.parts = o.parts.map(([i, f]) => [i >= n ? i + 1 : i, f]); }
    q.keys[e] = o.keys[n]; q.x[q.at[e]] = o.x[v]; q.z[q.at[e]] = o.z[v]; const y = o.y?.[v]; if (y != null && q.points[e].y == null) (q.y ||= new Array(q.x.length).fill(null))[q.at[e]] = y;
  }
}
const isPathEntry = q => q.type == 'line';

/* file: contents of ways.json; edits: a list, of which only curves and rules (rules.js) count; laws: contents of laws.json or null. The result is made of typed arrays, so that a worker can hand it over:
   nodes: X, Z, and the lines of the node i are joints[near[i]] … joints[near[i + 1]]
   lines: from, to, way, form, len, on (0 ground, 1 bridge, 2 tunnel), piece (0 = in the main part of its network, otherwise a problem + 1); the points start[i] … start[i + 1] of px, pz, py (NaN = on the ground)
   ways: ids, types, names; forms: from meaningOf; law: turns forbidden on the map, bans: those together with the rules of people, [line, direction, line, direction, bits, …]; cells: [line, first point, last point, …] of the cell c from first[c] to first[c + 1]
   movers: own kinds of traffic (rules.js); problems: { kind, layer, x, z, line, size: metres, x2, z2, way, minor } */
export function buildGraph(file, edits = [], laws = null) {
  const lawBy = lawsOf(laws), lawOf = n => lawBy.get(n) ?? -1, forms = [], known = new Map(), formOf = (type, section, more, law) => { const key = JSON.stringify([type, section.strips, section.on, section.marked, more, law]); let i = known.get(key); if (i === undefined) { let m = meaningOf(type, section); if (m && law >= 0) m = underLaw(m, laws.forms[law]); known.set(key, i = m ? forms.push({ ...m, ...more, on: section.on }) - 1 : -1); } return i; };
  const movers = moversOf(edits), pathForm = q => { const f = meaningOfPath(q, movers), key = JSON.stringify(f); let i = known.get(key); if (i === undefined) known.set(key, i = forms.push(f) - 1); return i; };
  const list = gather(file, edits, formOf, pathForm, lawOf), uses = new Map(), use = k => uses.set(k, (uses.get(k) || 0) + 1); for (const q of list) { for (const k of q.keys) use(k); use(q.keys[0]); use(q.keys.at(-1)); }
  const nodes = new Map(), X = grow(Float32Array, 65536), Z = grow(Float32Array, 65536), from = grow(Int32Array, 65536), to = grow(Int32Array, 65536), way = grow(Int32Array, 65536), form = grow(Uint16Array, 65536), len = grow(Float32Array, 65536), on = grow(Uint8Array, 65536), start = grow(Int32Array, 65536), px = grow(Float32Array, 262144), pz = grow(Float32Array, 262144), py = grow(Float32Array, 262144);
  const node = (k, x, z) => { let i = nodes.get(k); if (i === undefined) { nodes.set(k, i = X.n); X.push(x); Z.push(z); } return i; };
  list.forEach((q, w) => {
    const last = q.keys.length - 1, point = i => q.at ? q.at[i] : i; let part = 0, a = 0; for (let i = 1; i <= last; i++) {
      const next = q.parts[part + 1]?.[0] == i; if (i < last && !next && uses.get(q.keys[i]) < 2) continue; const f = q.parts[part][1], u = point(a), v = point(i);
      if (f >= 0) { let L = 0, high = false; start.push(px.n); for (let k = u; k <= v; k++) { if (k > u) L += hypot(q.x[k] - q.x[k - 1], q.z[k] - q.z[k - 1]); const y = q.y?.[k]; if (y != null) high = true; px.push(q.x[k]); pz.push(q.z[k]); py.push(y ?? NaN); } from.push(node(q.keys[a], q.x[u], q.z[u])); to.push(node(q.keys[i], q.x[v], q.z[v])); way.push(w); form.push(f); len.push(L); const P = q.points, g = forms[f].on; on.push(g == 'tunnel' || P?.[a].in && P[a].in == P[a + 1].in ? 2 : high || !P && g == 'bridge' ? 1 : 0); }
      a = i; if (next) part++;
    }
  }); start.push(px.n);
  const g = { X: X.done(), Z: Z.done(), from: from.done(), to: to.done(), way: way.done(), form: form.done(), len: len.done(), on: on.done(), start: start.done(), px: px.done(), pz: pz.done(), py: py.done(), ids: list.map(q => q.id), types: list.map(q => q.type), names: list.map(q => q.name), forms, movers };
  const { n, m } = { n: g.X.length, m: g.from.length }, near = new Int32Array(n + 1); for (let i = 0; i < m; i++) { near[g.from[i] + 1]++; near[g.to[i] + 1]++; } for (let i = 0; i < n; i++) near[i + 1] += near[i]; const fill = near.slice(), joints = new Int32Array(m * 2); for (let i = 0; i < m; i++) { joints[fill[g.from[i]]++] = i; joints[fill[g.to[i]]++] = i; } Object.assign(g, { near, joints });
  g.law = laws ? turnsUnderLaw(g, laws.turns, (x, z) => nodes.get(spot(x, z))) : []; ruleGraph(g, edits, (f, q) => { const key = JSON.stringify([forms.indexOf(f), q]); let i = known.get(key); if (i === undefined) known.set(key, i = forms.push({ ...f, usual: f.allow, allow: q.closed ? 0 : allowed(f.allow, q.allow, movers), ...(f.open && { open: q.closed ? 0 : allowed(f.open, q.allow, movers) }), rank: q.rank ?? null, speed: q.speed || null, closed: !!q.closed, tags: q.tags, ruled: true }) - 1); return i; }); for (const f of forms) if (f.own && f.speed > g.top) g.top = f.speed; g.top = Math.max(g.top, topOf(forms));
  g.problems = check(g); Object.assign(g, sorted(g)); return g;
}

function sorted(g) {
  const runs = Array.from({ length: N * N }, () => []); for (let i = 0; i < g.from.length; i++) { let c = -1, a = g.start[i]; const end = g.start[i + 1] - 1; for (let k = a; k < end; k++) { const d = cellOf((g.px[k] + g.px[k + 1]) / 2, (g.pz[k] + g.pz[k + 1]) / 2); if (d != c) { if (c >= 0) runs[c].push(i, a, k); c = d; a = k; } } if (c >= 0) runs[c].push(i, a, end); }
  const first = new Int32Array(N * N + 1), cells = new Int32Array(runs.reduce((s, l) => s + l.length, 0)); let k = 0; runs.forEach((l, c) => { cells.set(l, k); k += l.length; first[c + 1] = k; }); return { first, cells };
}

function check(g) {
  const { X, Z, from, to, form, forms, len, on, near, joints, start, px, pz } = g, n = X.length, m = from.length, out = [], piece = g.piece = new Int32Array(m), layer = i => forms[form[i]].layer, allow = i => forms[form[i]].open ?? forms[form[i]].allow, middle = i => { const k = start[i] + start[i + 1] >> 1; return { x: px[k], z: pz[k] }; };
  /* parts of a network that cannot be reached from the biggest one */
  const main = new Uint8Array(m); for (const user of USERS) {
    const s = sets(n), size = new Map(), touch = new Set(); for (let i = 0; i < m; i++) if (allow(i) & user) s.join(from[i], to[i]); for (let i = 0; i < m; i++) if (allow(i) & user) { const r = s.root(from[i]); size.set(r, (size.get(r) || 0) + len[i]); for (const e of [from[i], to[i]]) if (outside(X[e], Z[e])) touch.add(r); }
    let best = -1; for (const [r, v] of size) if (best < 0 || v > size.get(best)) best = r; const found = new Map(); for (let i = 0; i < m; i++) { if (MAIN[layer(i)] != user) continue; const r = s.root(from[i]); if (r == best) main[i] = 1; if (r == best || touch.has(r)) continue; let q = found.get(r); if (!q) { found.set(r, q = { kind: 'piece', layer: layer(i), ...middle(i), line: i, size: 0, longest: 0 }); q.number = out.push(q); } q.size += len[i]; piece[i] = q.number; if (len[i] > q.longest) Object.assign(q, { longest: len[i], line: i, layer: layer(i), ...middle(i) }); }
  } for (const q of out) { delete q.longest; delete q.number; if (q.size < SCRAP) q.minor = true; }
  /* places which one-way streets let in and not out, or the other way round */
  const walk = (s, back) => { const seen = new Uint8Array(n), l = [s]; seen[s] = 1; while (l.length) { const a = l.pop(); for (let k = near[a]; k < near[a + 1]; k++) { const i = joints[k]; if (!(allow(i) & CAR)) continue; const d = forms[form[i]].dir * (back ? -1 : 1), b = from[i] == a && d >= 0 ? to[i] : to[i] == a && d <= 0 ? from[i] : -1; if (b >= 0 && !seen[b]) { seen[b] = 1; l.push(b); } } } return seen; };
  let F = null, B = null, most = 0; for (let i = 0, tries = 0; i < m && tries < 8; i += ceil(m / 400)) { if (!main[i] || layer(i) || forms[form[i]].dir) continue; tries++; const a = walk(from[i], false), b = walk(from[i], true); let c = 0; for (let k = 0; k < n; k++) c += a[k] & b[k]; if (c > most) { most = c; F = a; B = b; } if (c > n * .2) break; }
  if (F) { const s = sets(n), state = k => F[k] + 2 * B[k], cars = i => main[i] && allow(i) & CAR; for (let i = 0; i < m; i++) if (cars(i) && state(from[i]) == state(to[i])) s.join(from[i], to[i]); const groups = new Map(), touch = new Set(); for (let i = 0; i < m; i++) if (cars(i)) for (const e of [from[i], to[i]]) { const v = state(e); if (v == 3) continue; const r = s.root(e); if (outside(X[e], Z[e])) touch.add(r); const q = groups.get(r) || { kind: 'trap', layer: layer(i), x: X[e], z: Z[e], line: i, size: 0, way: v == 1 ? 'out' : v == 2 ? 'in' : 'both', seen: new Set() }; groups.set(r, q); if (!q.seen.has(i)) { q.seen.add(i); q.size += len[i]; } }
    for (const [r, q] of groups) if (!touch.has(r)) { delete q.seen; out.push(q); } }
  /* ends: of streets and tracks, and of paths that stop just before another way */
  const ends = new Map(), G = 2 * GAP, put = (e, i) => { for (const u of new Set([floor((X[e] - GAP) / G), floor((X[e] + GAP) / G)])) for (const v of new Set([floor((Z[e] - GAP) / G), floor((Z[e] + GAP) / G)])) { const k = u * 8192 + v; ends.has(k) ? ends.get(k).push(q_(e, i)) : ends.set(k, [q_(e, i)]); } }, all = new Map(), q_ = (e, i) => { let q = all.get(e); if (!q) all.set(e, q = { e, i, d: GAP }); return q; };
  for (let e = 0; e < n; e++) { if (near[e + 1] - near[e] != 1 || outside(X[e], Z[e])) continue; const i = joints[near[e]], k = layer(i); if (k == 2 || k == 3) put(e, i); else if (k != 1 && k != 6) out.push({ kind: 'end', layer: k, x: X[e], z: Z[e], line: i, size: 0 }); }
  for (let i = 0; i < m; i++) { if (layer(i) > 3 || !(allow(i) & (WALK | BIKE))) continue; for (let k = start[i]; k < start[i + 1] - 1; k++) {
    const ax = px[k], az = pz[k], dx = px[k + 1] - ax, dz = pz[k + 1] - az, l2 = dx * dx + dz * dz || 1, parts = ceil(Math.sqrt(l2) / 2) || 1; let was = NaN; for (let j = 0; j <= parts; j++) { const c = floor((ax + dx * j / parts) / G) * 8192 + floor((az + dz * j / parts) / G); if (c === was) continue; was = c; for (const q of ends.get(c) || []) {
      if (q.i == i || on[q.i] != on[i] || !(allow(q.i) & allow(i))) continue; const t = min(1, Math.max(0, ((X[q.e] - ax) * dx + (Z[q.e] - az) * dz) / l2)), x = ax + dx * t, z = az + dz * t, d = hypot(X[q.e] - x, Z[q.e] - z); if (d >= q.d) continue;
      const other = from[q.i] == q.e ? to[q.i] : from[q.i]; if ((from[i] == other || to[i] == other) && len[q.i] < 3 * d + 1) continue; q.d = d; q.x = x; q.z = z; } } } }
  for (const q of all.values()) if (q.d < GAP) out.push({ kind: 'gap', layer: layer(q.i), x: X[q.e], z: Z[q.e], line: q.i, size: q.d, x2: q.x, z2: q.z }); return out;
}
