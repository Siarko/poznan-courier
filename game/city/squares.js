/* Squares: areas where one walks freely, such as squares, wide pavements and platforms. The network gets lines between the ways that reach a square and round what stands on it; routes are then pulled straight.
   data/squares.json (map/squares.py): squares: [[number in OpenStreetMap, name, bits: 1 platform, 2 bikes, level, outline, hole, …], …], the rings as decimetres from the previous point.
   Edits: { id: 'square:…', kind: 'square', name, use: [who, as in rules.js], rings: [[x, z, …], …], closed, level }, or a change of one from the map, { id, set, was } and { id, gone: true, was }. Metres of the map; no three.js. */
import { bitsOf } from './rules.js';
const { hypot, min, max, floor, ceil, abs } = Math, CELL = 40;
export const REACH = .6, REACH_END = 1.5, TOUCH = .3, STRAY = 1.6; // metres: how far from a square a node belongs to it, the end of a path, another square; how far from it a line inside may begin
const DETOUR = 1.12, BEND = .17, OFF = .25, MANY = 40, NEXT = 16; // a line is left out when the others are at most this much longer; sine of the smallest corner that counts; metres from a corner to the line round it; with more than MANY places only the NEXT nearest ones are looked at from each
export const isSquare = q => q?.kind == 'square' || !!q?.id?.startsWith?.('square:'), squareNow = q => q.gone ? null : q.set ? { ...q.was, ...q.set, id: q.id, kind: 'square' } : q;

export function squareOf([number, name, bits, level, ...rings]) { return { id: 'square:' + number, kind: 'square', name, use: bits & 2 ? ['walk', 'bike'] : ['walk'], ...(bits & 1 && { platform: true }), ...(level && { level }), rings: rings.map(r => { let x = 0, z = 0; return r.map((v, i) => (i % 2 ? z += v : x += v) / 10); }) }; }
/* the squares of a world with the changes; each with `box` and `allow`, and `made` when it was drawn by hand */
const rows = new WeakMap(); // squares of the map made once for each row of the file
export function readSquares(file, edits = [], movers = []) {
  const changed = new Map(edits.filter(isSquare).map(q => [q.id, q])), out = [], add = (q, made) => { if (!q?.rings?.[0] || q.rings[0].length < 6) return; const box = boxed(q.rings[0]), o = made || {}; out.push(Object.assign(o, q, { box, usual: bitsOf(q.use, movers), allow: q.closed ? 0 : bitsOf(q.use, movers) })); return o; };
  for (const row of file?.squares || []) { if (!changed.has('square:' + row[0])) { const o = rows.get(row); if (o) { out.push(o); continue; } const q = squareOf(row); if (add(q, q)) rows.set(row, q); } } for (const q of changed.values()) add({ ...squareNow(q), made: !q.set && !q.gone }); return out;
}

export function boxed(r) { const box = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 2) { box[0] = min(box[0], r[i]); box[1] = min(box[1], r[i + 1]); box[2] = max(box[2], r[i]); box[3] = max(box[3], r[i + 1]); } return box; }
export function checkSquare(q) { const o = q.kind ? q : q.set || {}, list = l => Array.isArray(l) && l.every(k => typeof k == 'string'), sound = l => Array.isArray(l) && l.length > 0 && l.every(r => Array.isArray(r) && r.length > 5 && r.length % 2 == 0 && r.every(Number.isFinite)); if (q.gone) return; if (q.kind ? !sound(o.rings) || !list(o.use) : !sound(q.was?.rings) || o.rings && !sound(o.rings) || o.use && !list(o.use)) throw new Error('damaged square ' + q.id); }
export function areaOf(rings) { return rings.reduce((s, r, n) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return s + (n ? -1 : 1) * abs(a) / 2; }, 0); }
export function contains(q, x, z) { if (x < q.box[0] || z < q.box[1] || x > q.box[2] || z > q.box[3]) return false; let c = false; for (const r of q.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z != r[j + 1] > z && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }
/* [distance, x, z] of the nearest place of the outline or of a hole that is closer than `most` */
export function edgeOf(q, x, z, most = Infinity) {
  let d = most, u = x, v = z; for (const [r, from, to, x0, z0, x1, z1] of q.chunks || chunked(q)) { if (x < x0 - d || x > x1 + d || z < z0 - d || z > z1 + d) continue; const e = (from || r.length) - 2; let ax = r[e], az = r[e + 1]; for (let i = from; i < to; i += 2) { const bx = r[i], bz = r[i + 1], dx = bx - ax, dz = bz - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), w = hypot(x - ax - dx * t, z - az - dz * t); if (w < d) { d = w; u = ax + dx * t; v = az + dz * t; } ax = bx; az = bz; } } return [d, u, v];
}
export const awayFrom = (q, x, z, most) => contains(q, x, z) ? 0 : edgeOf(q, x, z, most)[0];
/* stretches of the rings with their boxes, so that most of a big outline is skipped */
function chunked(q) { return q.chunks = q.rings.flatMap(r => { const out = []; for (let a = 0; a < r.length; a += 32) { const b = min(r.length, a + 32), c = [r, a, b, 1e9, 1e9, -1e9, -1e9]; for (let i = a - 2; i < b; i += 2) { const j = (i + r.length) % r.length; c[3] = min(c[3], r[j]); c[4] = min(c[4], r[j + 1]); c[5] = max(c[5], r[j]); c[6] = max(c[6], r[j + 1]); } out.push(c); } return out; }); }
/* whether one can go straight from a to b, [x, z]; both may lie a little outside. inA, inB: that they do not, when it is known */
export function sees(q, a, b, inA = contains(q, a[0], a[1]), inB = contains(q, b[0], b[1])) {
  const ax = a[0], az = a[1], dx = b[0] - ax, dz = b[1] - az, L = hypot(dx, dz); if (L < .05) return true; const ux = dx / L, uz = dz / L, A = inA ? .02 : STRAY, B = L - (inB ? .02 : STRAY);
  const x0 = min(ax, b[0]), x1 = max(ax, b[0]), z0 = min(az, b[1]), z1 = max(az, b[1]); for (const [r, from, to, u0, v0, u1, v1] of q.chunks || chunked(q)) { if (u0 > x1 || u1 < x0 || v0 > z1 || v1 < z0) continue; const e = (from || r.length) - 2; let x = r[e], z = r[e + 1], sj = (x - ax) * uz - (z - az) * ux; for (let i = from; i < to; i += 2) { const u = r[i], v = r[i + 1], si = (u - ax) * uz - (v - az) * ux; if (si > .02 && sj < -.02 || si < -.02 && sj > .02) { const t = sj / (sj - si), s = (x + (u - x) * t - ax) * ux + (z + (v - z) * t - az) * uz; if (s > A && s < B) return false; } x = u; z = v; sj = si; } }
  if (inA && inB && L < 60) return true; /* without a crossing it is inside from end to end, unless it goes exactly through a corner */ const from = inA ? 0 : A, to = inB ? L : B, n = min(8, ceil((to - from) / 4)); for (let i = 0; i < n; i++) { const s = from + (to - from) * (i + .5) / n, x = ax + ux * s, z = az + uz * s; if (!contains(q, x, z) && edgeOf(q, x, z, 1)[0] > .05) return false; } return true;
}

/* corners that a way inside goes round: [x, z, fits(x, z): a line from there touches the corner and does not cut it] */
function corners(q) {
  const out = []; q.rings.forEach((r, k) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; const way = (a > 0 ? 1 : -1) * (k ? -1 : 1), n = r.length;
    for (let i = 0; i < n; i += 2) { const px = r[(i - 2 + n) % n], pz = r[(i - 1 + n) % n], x = r[i], z = r[i + 1], nx = r[(i + 2) % n], nz = r[(i + 3) % n], ax = x - px, az = z - pz, bx = nx - x, bz = nz - z, la = hypot(ax, az) || 1, lb = hypot(bx, bz) || 1; if ((ax * bz - az * bx) / la / lb * way > -BEND) continue;
      const mx = ax / la - bx / lb, mz = az / la - bz / lb, l = hypot(mx, mz) || 1, X = x + mx / l * OFF, Z = z + mz / l * OFF; out.push([X, Z, (u, v) => ((px - X) * (v - Z) - (pz - Z) * (u - X)) * ((nx - X) * (v - Z) - (nz - Z) * (u - X)) >= -1e-6]); } }); return out;
}
/* spots: [[x, z], …], where ways reach the square → { more: corners added to the spots, lines: [number of a spot, number, …] }, few lines, but no way through them much longer than it must be */
const woven = new WeakMap(); // the last result for each square, because an edit of a street changes few of them
export function weave(q, spots) { const key = spots.join(' '), had = woven.get(q); if (had?.key == key) return had.made; const made = lay(q, spots); woven.set(q, { key, made }); return made; }
function lay(q, spots) {
  const n = spots.length, all = [...spots, ...corners(q).filter(p => contains(q, p[0], p[1]))], inside = all.map(([x, z], i) => i >= n || contains(q, x, z)), next = all.map(() => []), D = new Float64Array(all.length).fill(Infinity), far = (i, j) => hypot(all[i][0] - all[j][0], all[i][1] - all[j][1]), fits = (i, j) => (i < n || all[i][2](...all[j])) && (j < n || all[j][2](...all[i])), see = (i, j) => sees(q, all[i], all[j], inside[i], inside[j]);
  const shorter = (a, b, most) => { const open = [a], seen = [a]; let found = false; D[a] = 0; while (open.length) { let k = 0; for (let i = 1; i < open.length; i++) if (D[open[i]] < D[open[k]]) k = i; const u = open[k]; open[k] = open.at(-1); open.pop(); if (u == b) { found = true; break; } for (const [v, d] of next[u]) { const c = D[u] + d; if (c < D[v] && c + far(v, b) <= most) { if (D[v] == Infinity) { open.push(v); seen.push(v); } D[v] = c; } } } for (const v of seen) D[v] = Infinity; return found; };
  const pairs = m => { const l = [], had = new Set(), ds = new Float64Array(m); for (let i = 0; i < m; i++) { let most = Infinity; if (m > MANY) { let n = 0; for (let j = 0; j < m; j++) if (j != i) { const d = far(i, j); if (d < 90 || m < 200) ds[n++] = d; } if (n > 60) most = ds.subarray(0, n).sort()[60]; } const near = []; for (let j = 0; j < (m > MANY ? m : i); j++) { if (j == i) continue; const d = far(i, j); if (d <= most && fits(i, j)) near.push([i, j, d]); } if (near.length > NEXT && m > MANY) near.sort((a, b) => a[2] - b[2]).length = NEXT; for (const e of near) { const k = max(i, e[1]) * m + min(i, e[1]); if (m > MANY && had.has(k)) continue; had.add(k); l.push(e); } } return l.sort((a, b) => a[2] - b[2]); }, link = (i, j, d) => { next[i].push([j, d]); next[j].push([i, d]); };
  const net = m => { let hidden = false; for (const [i, j, d] of pairs(m)) if (!shorter(i, j, d * DETOUR + .1)) if (see(i, j)) link(i, j, d); else hidden = true; return hidden; };
  if (net(n) && all.length > n) { for (const l of next) l.length = 0; net(all.length); } const used = all.map((_, i) => i < n || next[i].length > 0);
  /* parts that the corners did not bring together, in narrow places */
  const part = all.map((_, i) => i), root = i => { while (part[i] != i) i = part[i] = part[part[i]]; return i; }, list = all.map((_, i) => i).filter(i => used[i]); next.forEach((l, i) => { for (const [j] of l) part[root(i)] = root(j); });
  for (let left = new Set(list.map(root)).size, most = 24; left > 1; most *= 4) { const size = new Map(); for (const i of list) size.set(root(i), (size.get(root(i)) || 0) + 1); const main = [...size].sort((a, b) => b[1] - a[1])[0][0], l = []; for (const i of list) if (root(i) != main) l.push(...list.filter(j => root(j) != root(i)).map(j => [i, j, far(i, j)]).sort((a, b) => a[2] - b[2]).slice(0, most));
    l.sort((a, b) => a[2] - b[2]); for (const strict of most < 90 && most < list.length ? [true] : [true, false]) for (const [i, j, d] of l) if (root(i) != root(j) && (!strict || see(i, j))) { link(i, j, d); part[root(i)] = root(j); left--; } }
  /* a corner from which only one line goes leads nowhere */
  const spare = []; for (let i = n; i < all.length; i++) if (next[i].length == 1) spare.push(i); while (spare.length) { const i = spare.pop(), [j] = next[i][0] || []; if (j === undefined) continue; next[i] = []; next[j] = next[j].filter(([k]) => k != i); if (j >= n && next[j].length == 1) spare.push(j); }
  const number = new Map(), more = [], lines = [], of = i => { if (i < n) return i; if (!number.has(i)) { number.set(i, n + more.length); more.push([all[i][0], all[i][1]]); } return number.get(i); }; next.forEach((l, i) => { for (const [j] of l) if (j < i) lines.push(of(i), of(j)); }); return { more, lines };
}

/* the shortest way inside a square between two places of a route: the corners it goes round, null when there is no such way or too many corners to try */
const bends = new WeakMap(), MOST = 120;
export function around(q, from, to) {
  const a = [from[0], from[2]], b = [to[0], to[2]]; if (sees(q, a, b)) return []; let l = bends.get(q); if (!l) bends.set(q, l = corners(q).filter(p => contains(q, p[0], p[1]))); if (l.length > MOST) return null;
  const all = [...l, a, b], A = l.length, B = A + 1, far = (i, j) => hypot(all[i][0] - all[j][0], all[i][1] - all[j][1]), fits = (i, j) => (i >= A || l[i][2](...all[j])) && (j >= A || l[j][2](...all[i])), D = new Float64Array(B + 1).fill(Infinity), back = new Int16Array(B + 1).fill(-1), open = new Set([A]), done = new Set(); D[A] = 0;
  while (open.size) { let u = -1, least = Infinity; for (const i of open) { const c = D[i] + far(i, B); if (c < least) { least = c; u = i; } } if (u == B) { const out = []; for (let i = back[B]; i != A; i = back[i]) out.push(all[i]); return out.reverse(); } open.delete(u); done.add(u); for (let v = 0; v <= B; v++) { const c = D[u] + far(u, v); if (v == A || done.has(v) || c >= D[v] || !fits(u, v) || !sees(q, all[u], all[v])) continue; D[v] = c; back[v] = u; open.add(v); } }
  return null;
}

/* finds squares by place: at(x, z, r) → those closer than r, up to `most` metres, [[square, distance], …] */
export function squareFinder(squares, most = 2) {
  const cells = new Map(), key = (a, b) => a * 4096 + b; for (const q of squares) for (let a = floor((q.box[0] - most) / CELL); a <= floor((q.box[2] + most) / CELL); a++) for (let b = floor((q.box[1] - most) / CELL); b <= floor((q.box[3] + most) / CELL); b++) { const k = key(a, b); cells.has(k) ? cells.get(k).push(q) : cells.set(k, [q]); }
  return { at(x, z, r = 0) { const out = []; for (const q of cells.get(key(floor(x / CELL), floor(z / CELL))) || []) { if (x < q.box[0] - r || z < q.box[1] - r || x > q.box[2] + r || z > q.box[3] + r) continue; const d = awayFrom(q, x, z, r + .01); if (d <= r) out.push([q, d]); } return out; } };
}
/* outlines and holes by place: crossings(ax, az, bx, bz) → [[part of the way from a to b, square], …] */
export function squareBorders(squares) {
  const cells = new Map(), key = (a, b) => a * 65536 + b, S = 12; for (const q of squares) for (const r of q.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const e = [r[j], r[j + 1], r[i], r[i + 1], q]; for (let a = floor(min(e[0], e[2]) / S); a <= floor(max(e[0], e[2]) / S); a++) for (let b = floor(min(e[1], e[3]) / S); b <= floor(max(e[1], e[3]) / S); b++) { const k = key(a, b), l = cells.get(k); l ? l.push(e) : cells.set(k, [e]); } }
  return { crossings(ax, az, bx, bz) {
    const out = [], seen = new Set(), dx = bx - ax, dz = bz - az; for (let a = floor(min(ax, bx) / S); a <= floor(max(ax, bx) / S); a++) for (let b = floor(min(az, bz) / S); b <= floor(max(az, bz) / S); b++) for (const e of cells.get(key(a, b)) || []) { if (seen.has(e)) continue; seen.add(e); const ux = e[2] - e[0], uz = e[3] - e[1], w = dx * uz - dz * ux; if (abs(w) < 1e-9) continue; const t = ((e[0] - ax) * uz - (e[1] - az) * ux) / w, u = ((e[0] - ax) * dz - (e[1] - az) * dx) / w; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([t, e[4]]); } return out;
  } };
}
/* places where two squares touch or overlap: the middle of every stretch of an outline that runs by the other one */
let old = null; // the last squares and their doors
export function portals(squares) { if (old?.squares.length != squares.length || squares.some((q, i) => old.squares[i] != q)) old = { squares, doors: doorsOf(squares) }; return old.doors; }
function doorsOf(squares) {
  const out = [], done = new Set(), S = 40, cells = new Map(); squares.forEach((q, n) => { for (let x = floor((q.box[0] - TOUCH) / S); x <= floor((q.box[2] + TOUCH) / S); x++) for (let z = floor((q.box[1] - TOUCH) / S); z <= floor((q.box[3] + TOUCH) / S); z++) { const k = x * 65536 + z; cells.has(k) ? cells.get(k).push(n) : cells.set(k, [n]); } });
  squares.forEach((q, n) => { const near = new Set(); for (let x = floor(q.box[0] / S); x <= floor(q.box[2] / S); x++) for (let z = floor(q.box[1] / S); z <= floor(q.box[3] / S); z++) for (const m of cells.get(x * 65536 + z) || []) near.add(m); for (const m of near) {
    const o = squares[m]; if (m == n || done.has(m * 1e5 + n) || (o.level || 0) != (q.level || 0) || !(o.allow & q.allow)) continue; const x0 = max(q.box[0], o.box[0]) - TOUCH, z0 = max(q.box[1], o.box[1]) - TOUCH, x1 = min(q.box[2], o.box[2]) + TOUCH, z1 = min(q.box[3], o.box[3]) + TOUCH; if (x0 > x1 || z0 > z1) continue; const r = q.rings[0]; let run = []; const end = () => { if (!run.length) return; out.push([q, o, ...run[run.length >> 1]]); done.add(n * 1e5 + m); run = []; };
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if (max(r[i], r[j]) < x0 || min(r[i], r[j]) > x1 || max(r[i + 1], r[j + 1]) < z0 || min(r[i + 1], r[j + 1]) > z1) { end(); continue; } const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], n = ceil(hypot(dx, dz) / 1.5) || 1; for (let k = 0; k < n; k++) { const x = r[j] + dx * k / n, z = r[j + 1] + dz * k / n; if (x < x0 || x > x1 || z < z0 || z > z1 || awayFrom(o, x, z, 1) > TOUCH) end(); else run.push([x, z]); } } end();
  } });
  return out;
}
/* Pulls the parts of a way that lie in one square straight. p: points of a route (routing.js), square(info) → the square of a line or null */
export function straighten(p, square) {
  const out = [p[0]]; let i = 1; while (i < p.length) { const q = square(p[i][3]); if (!q) { out.push(p[i++]); continue; } let e = i; while (e + 1 < p.length && square(p[e + 1][3]) == q) e++; let a = i - 1; const round = e > i && around(q, p[a], p[e]); if (round) { out.push(...round.map(([x, z]) => [x, NaN, z, p[e][3], 0, 1]), p[e]); i = e + 1; continue; } while (a < e) { let b = e; while (b > a + 1 && !sees(q, [p[a][0], p[a][2]], [p[b][0], p[b][2]])) b--; out.push(p[b]); a = b; } i = e + 1; } return out;
}
