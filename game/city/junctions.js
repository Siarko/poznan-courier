/* Junctions: which nodes form one, who may drive through it and when. Works on the street network alone;
   stop lines, signal posts and the places where bus and tram routes cross a junction come from signals.json (map/signals.mjs). */

export const CYCLE = 60, YELLOW = 3, CLEAR = 2; // seconds; every junction has the same cycle, so the lamps' shader needs one clock
const LINK_LIT = 30, LINK = 14, SPAN = 62;      // metres: longest street inside a junction (with and without lights), its greatest extent
const PRE = 30, POST = 16, APART = 2.4, LEVEL = 3.5, MERGED = 6;
const { min, max, abs, sqrt, floor } = Math;

/* A car keeps its place across the carriageway as a fraction: 0 the leftmost lane, 1 the rightmost. The number of lanes changes from street to street. */
export const lanes = (e, d) => (d > 0 ? e.fwd : e.back) || (e.fwd || e.back ? 1 : e.w > (e.one ? 6 : 12) ? 2 : 1);
export const laneOf = (e, d, ln) => { const n = lanes(e, d); return n < 2 ? 0 : Math.round(ln * (n - 1)); };
/* offset of the lane's axis to the right of the street's axis, as seen by the driver; mid: metres by which the middle of the carriageway lies to the right of that axis */
export function laneOffset(e, d, ln) {
  const i = laneOf(e, d, ln), n = e.fwd + e.back, mid = (e.mid || 0) * d; if (n) return mid - e.w / 2 + ((d > 0 ? e.back : e.fwd) + i + .5) * e.w / n;
  return mid + (e.one ? (e.w > 6 ? (i ? 1 : -1) * e.w / 4 : 0) : e.w > 12 ? (i ? e.w / 2 - 1.9 : 1.8) : e.w / 4); // lane counts unknown
}

/* A place `s` metres along streets [[street, direction], …], where some are links made by hand (`via`, see linkStreets in manual-links.js), and a car that starts on lane ln:
   [street, direction, metres along it, place on a link or null, lane there]; the curve of a link takes the ends of the streets beside it */
export function laneAlong(list, s, ln) {
  let i = 0; while (i < list.length - 1 && s > list[i][0].L) { if (list[i][0].via) ln = list[i][0].ln; s -= list[i++][0].L; }
  const [q, d] = list[i], next = list[i + 1]?.[0], last = list[i - 1]?.[0]; if (q.via) return [q, d, s, [s], ln]; if (next?.via && s > q.L - next.cut[0]) return [next, 1, s - q.L, [s - q.L], ln]; if (last?.via && s < last.cut[1]) return [last, 1, last.L + s, [last.L + s], ln]; return [q, d, s, null, ln];
}

/* A movement is a path through a junction. Its points are 1 m apart; point i lies `from + i` metres past the node where the approach ends. */
function sample(from, to, point) {
  const n = max(2, floor(to - from) + 1), raw = new Float32Array(n * 3), p = new Float32Array(n * 3), box = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) raw.set(point(from + i), i * 3);
  /* cars cut the corners of the street axes, so the path is smoothed */
  for (let i = 0; i < n; i++) { const r = min(4, i, n - 1 - i); let x = 0, z = 0; for (let j = i - r; j <= i + r; j++) { x += raw[j * 3]; z += raw[j * 3 + 2]; } x /= 2 * r + 1; z /= 2 * r + 1; p[i * 3] = x; p[i * 3 + 1] = raw[i * 3 + 1]; p[i * 3 + 2] = z; box[0] = min(box[0], x); box[1] = min(box[1], z); box[2] = max(box[2], x); box[3] = max(box[3], z); }
  return { p, n, from, to: from + n - 1, box };
}
/* where two movements get in each other's way: [first, last on a, first, last on b], or null */
function cross(a, b) {
  const A = a.box, B = b.box; if (A[0] > B[2] + APART || B[0] > A[2] + APART || A[1] > B[3] + APART || B[1] > A[3] + APART) return null;
  let part = 0; const follows = a.a && a.a == b.a && a.lane == b.lane, shared = again => Object.assign([a.from, part + a.from, a.from, part + a.from], { along: true, again }); if (follows) { let k = 0; while (k < a.n && k < b.n && (a.p[k * 3] - b.p[k * 3]) ** 2 + (a.p[k * 3 + 2] - b.p[k * 3 + 2]) ** 2 < APART * APART) k++; part = k; } // one behind the other until they part
  const same = a.exit && a.exit == b.exit && a.exitDir == b.exitDir, p = a.p, q = b.p; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, along = true;
  for (let i = part && part + 3; i < a.n; i++) for (let j = part && part + 3; j < b.n; j++) {
    const x = p[i * 3] - q[j * 3], z = p[i * 3 + 2] - q[j * 3 + 2]; if (x * x + z * z > APART * APART || abs(p[i * 3 + 1] - q[j * 3 + 1]) > LEVEL) continue;
    const u = a.from + i, v = b.from + j; if (same && u > a.out + MERGED && v > b.out + MERGED) continue;
    const i0 = min(i, a.n - 2) * 3, j0 = min(j, b.n - 2) * 3, dx = p[i0 + 3] - p[i0], dz = p[i0 + 5] - p[i0 + 2], ex = q[j0 + 3] - q[j0], ez = q[j0 + 5] - q[j0 + 2];
    const cos = (dx * ex + dz * ez) / (sqrt((dx * dx + dz * dz) * (ex * ex + ez * ez)) || 1); if (cos < -.93 && (u < 0 || u > a.out) && (v < 0 || v > b.out)) continue; // cars passing each other in a narrow street
    if (cos < .8) along = false; if (u < a0) a0 = u; if (u > a1) a1 = u; if (v < b0) b0 = v; if (v > b1) b1 = v;
  }
  const z = a0 > a1 ? null : Object.assign([a0, a1, b0, b1], { along }); return follows ? shared(z) : z;
}

const mirror = z => Object.assign([z[2], z[3], z[0], z[1]], { along: z.along, again: z.again && mirror(z.again) });

/* joined: lists of nodes that make one junction because the editor says so. An approach can have rank (1 main road, -1 gives way), halt (stops first) and phase (1 to 3, those with the same one have green together), set by the editor through network.js */
export function createJunctions(E, { id, day, out, heading, ways }, baked, joined = []) {
  const endNode = (q, d) => d > 0 ? q.b : q.a, dirs = q => q.one ? [1] : [1, -1];
  const nodes = new Map(), node = k => nodes.get(k) || nodes.set(k, { k, deg: 0, lit: false, x: 0, z: 0, in: [], up: null, box: null }).get(k);
  for (const q of E) {
    const a = node(q.a), b = node(q.b), n = q.n * 3 - 3; a.deg++; b.deg++; a.x = q.p[0]; a.z = q.p[2]; b.x = q.p[n]; b.z = q.p[n + 2];
    b.in.push([q, 1]); if (!q.one) a.in.push([q, -1]); if (q.sb) b.lit = true; if (q.sa && !q.one) a.lit = true;
  }
  const root = n => { while (n.up) n = n.up; return n; }, boxOf = n => n.box ||= [n.x, n.z, n.x, n.z];
  const inner = new Uint8Array(E.length), members = new Map(), listOf = r => members.get(r) || members.set(r, [r]).get(r);
  function join(a, b, always) {
    a = root(a); b = root(b); if (a == b) return true; const A = boxOf(a), B = boxOf(b), x0 = min(A[0], B[0]), z0 = min(A[1], B[1]), x1 = max(A[2], B[2]), z1 = max(A[3], B[3]);
    if (!always && max(x1 - x0, z1 - z0) > SPAN) return false; const l = listOf(a), m = listOf(b); b.up = a; a.box = [x0, z0, x1, z1]; a.lit ||= b.lit; for (const n of m) l.push(n); return true;
  }
  for (const l of joined) { const own = l.map(k => nodes.get(k)).filter(Boolean); for (const n of own.slice(1)) join(own[0], n, true); if (own.length > 1) root(own[0]).made = true; }
  const short = E.filter(q => q.L < LINK_LIT && q.a != q.b).sort((a, b) => a.L - b.L), site = n => n.lit || n.deg > 2;
  const signalled = new Set(); for (const n of nodes.values()) if (n.lit) signalled.add(n);
  for (const q of short) { const a = nodes.get(q.a), b = nodes.get(q.b); if (site(a) && site(b) && (q.L < LINK || signalled.has(a) && signalled.has(b))) join(a, b); }
  for (const q of short) { // an unmarked node belongs to the lights when they stand just before it, or on both sides of it
    let a = nodes.get(q.a), b = nodes.get(q.b); if (signalled.has(a) == signalled.has(b)) continue; if (signalled.has(b)) [a, b] = [b, a]; if (b.deg < 3 || root(a) == root(b)) continue;
    const links = short.filter(o => (o.a == b.k || o.b == b.k) && root(nodes.get(o.a == b.k ? o.b : o.a)) == root(a)).length; if (a.deg < 3 || links > 1) join(a, b);
  }

  /* one-way loops that keep turning left are roundabouts */
  const ring = new Uint8Array(E.length);
  for (const q of E) if (q.one && !ring[q.i] && q.L < 90) {
    const l = [q]; let o = q, L = 0, turned = 0, ok = false;
    while (L < 280 && l.length < 26) {
      const [x, z] = heading(o, 1, true); let next = null, best = -2, bend = 0; for (const [e] of out.get(o.b) || []) { if (!e.one) continue; const [u, v] = heading(e, 1, false), dot = u * x + v * z, left = u * z - v * x; if (dot < .35) continue; if (left > best) { best = left; next = e; bend = Math.atan2(left, dot); } }
      if (!next) break; for (let i = 2; i < next.n; i++) { const p = next.p, a = i * 3, ux = p[a - 3] - p[a - 6], uz = p[a - 1] - p[a - 4], vx = p[a] - p[a - 3], vz = p[a + 2] - p[a - 1]; bend += Math.atan2(vx * uz - vz * ux, ux * vx + uz * vz); }
      turned += bend; L += next.L; if (next == q) { ok = abs(turned - Math.PI * 2) < .6; break; } if (l.includes(next)) break; l.push(next); o = next;
    }
    if (ok) for (const e of l) ring[e.i] = 1;
  }

  const list = [], gate = new Array(E.length * 2), of = new Map();
  for (const n of nodes.values()) if (!n.up && (n.made || site(n))) { const J = { i: list.length, lit: n.lit, nodes: members.get(n) || [n], approaches: [], active: [], shift: 0, groups: null, x: n.x, z: n.z }; list.push(J); for (const m of J.nodes) of.set(m.k, J); }
  for (const q of E) { const J = of.get(q.a); if (J && q.L < SPAN && q.a != q.b && J == of.get(q.b)) inner[q.i] = 1; }
  /* the approach and, when it is short, the streets that lead to it with no junction in between; a stop line may lie on any of them */
  function lead(q, d) {
    const way = [[q, d]]; let L = q.L;
    while (L < PRE) { const [e, s] = way[way.length - 1], k = endNode(e, -s), before = of.has(k) ? [] : nodes.get(k).in.filter(([o]) => !way.some(w => w[0] == o)); if (before.length != 1) break; way.push(before[0]); L += before[0][0].L; }
    return way;
  }
  for (const J of list) {
    for (const n of J.nodes) for (const [q, d] of n.in) if (!inner[q.i]) { const k = id(q, d), [x, z] = heading(q, d, true); const way = lead(q, d); J.approaches.push({ J, q, d, k, x, z, way, room: way.reduce((s, [e]) => s + e.L, 0), ring: ring[q.i], group: 0, stop: 0 }); }
    for (const a of J.approaches) gate[a.k] = a; J.shift = abs(floor(J.x * 7.3 + J.z * 3.1)) % CYCLE;
    for (const a of J.approaches) { const w = max(3, ...J.nodes.flatMap(n => n.in).filter(([q]) => q != a.q).map(([q]) => q.w)); a.stop = min(baked?.stop[a.k] / 10 || w / 2 + 2, max(1, a.room - 5)); }
  }

  const P = [0, 0, 0];
  function on(q, s, d, o) {
    s = min(q.L, max(0, d < 0 ? q.L - s : s)); let i = 1; while (i < q.n - 1 && q.l[i] < s) i++; const a = i * 3 - 3, l = q.l[i] - q.l[i - 1] || 1e-6, t = (s - q.l[i - 1]) / l, p = q.p, dx = (p[a + 3] - p[a]) / l, dz = (p[a + 5] - p[a + 2]) / l;
    P[0] = p[a] + dx * l * t - dz * d * o; P[1] = p[a + 1] + (p[a + 4] - p[a + 1]) * t; P[2] = p[a + 2] + dz * l * t + dx * d * o; return P;
  }
  const movements = new Map(); let count = 0;
  /* path: the streets after the approach, up to and including the first one outside the junction */
  function movement(a, path, ln) {
    let key = a.k + ':' + laneOf(a.q, a.d, ln), over = false, now = ln; for (const [q, d] of path) { if (q.via) { over = true; now = q.ln; } key += ',' + id(q, d) + ':' + laneOf(q, d, now); } let m = movements.get(key); if (m) return m;
    let len = 0; for (let i = 0; i < path.length - 1; i++) len += path[i][0].L; const [exit, exitDir] = path[path.length - 1], back = min(PRE, a.room), [x, z] = heading(exit, exitDir, false), dot = x * a.x + z * a.z, left = x * a.z - z * a.x;
    const whole = over && [...a.way].reverse().concat(path), before = over && a.way.reduce((n, [q]) => n + q.L, 0);
    m = sample(-back, len + min(POST, exit.L), s => { if (over) { const [q, d, m, at, k] = laneAlong(whole, s + before, ln); return at ? q.at(at[0]).slice() : on(q, m, d, laneOffset(q, d, k)); } if (s <= 0) { let i = 0; while (i < a.way.length - 1 && a.way[i][0].L + s < 0) s += a.way[i++][0].L; const [q, d] = a.way[i]; return on(q, q.L + s, d, laneOffset(q, d, ln)); } for (const [q, d] of path) { if (s <= q.L || q == exit) return on(q, s, d, laneOffset(q, d, ln)); s -= q.L; } });
    Object.assign(m, { i: count++, a, lane: laneOf(a.q, a.d, ln), exit, exitDir, out: len, turn: left > .5 && dot < .85 ? -1 : left < -.5 && dot < .85 ? 1 : 0, dot }); movements.set(key, m); return m;
  }
  /* a stretch of a bus or tram route, as a movement; s0 is where the front has to stop */
  const passage = (at, s0, s1) => Object.assign(sample(0, s1 - s0, s => at(s0 + s)), { i: count++, a: null, exit: null, out: s1 - s0 });
  const zones = new Map();
  function zone(a, b) { const k = a.i * 1e6 + b.i; let z = zones.get(k); if (z === undefined) { z = cross(a, b); zones.set(k, z); zones.set(b.i * 1e6 + a.i, z && mirror(z)); } return z; }

  function routes(a) {
    /* apart: links that lead to streets which do not begin where this one ends */
    const J = a.J, found = [], apart = (q, d) => (ways?.(q, d) || []).filter(v => endNode(v.to[0], -v.to[1]) != endNode(q, d)), walk = (n, path, seen) => { for (const v of apart(...path.at(-1) || [a.q, a.d])) { const [q, d] = v.to; if (found.length > 40 || q == a.q || path.some(o => o[0] == q)) continue; const p = [...path, [v, 1], v.to], m = endNode(q, d); if (!inner[q.i]) found.push(p); else if (!seen.includes(m)) walk(m, p, [...seen, m]); } for (const [q, d] of out.get(n) || []) { if (found.length > 40 || q == a.q || path.some(o => o[0] == q)) continue; const p = [...path, [q, d]], m = endNode(q, d); if (!inner[q.i]) found.push(p); else if (!seen.includes(m)) walk(m, p, [...seen, m]); } };
    walk(endNode(a.q, a.d), [], [endNode(a.q, a.d)]); return found;
  }
  /* Approaches whose straight-ahead paths do not meet share a phase; those turning left wait for a gap, as at a real junction. */
  function groups(J) {
    if (J.groups) return J.groups; const G = [];
    for (const a of J.approaches) { a.main = null; for (const p of routes(a)) { const m = movement(a, p, p[0][0].via ? p[0][0].from : 1); if (!a.main || m.dot > a.main.dot) a.main = m; } a.load = day[a.k] / lanes(a.q, a.d); }
    for (const a of J.approaches) if (a.phase) (G[a.phase - 1] ||= []).push(a);
    for (const a of [...J.approaches].sort((a, b) => b.load - a.load)) {
      if (a.phase) continue; const lines = g => abs(g[0].x * a.x + g[0].z * a.z), fits = g => lines(g) > .55 && g.every(b => !a.main || !b.main || !zone(a.main, b.main));
      let g = G.find(g => g && fits(g)); if (!g) { const free = [0, 1, 2].find(i => !G[i]); if (free != null) G[free] = g = []; else g = G.reduce((p, q) => lines(q) > lines(p) ? q : p); } g.push(a);
    }
    G.splice(0, 3, ...G.filter(Boolean)); const need = G.map(g => sqrt(max(300, ...g.map(a => a.load)))), sum = need.reduce((a, b) => a + b, 0), free = CYCLE - G.length * (YELLOW + CLEAR), least = free / G.length * .6; let t = 0;
    J.groups = G.map((g, i) => { const green = G.length == 1 ? CYCLE - 20 : least + (free - least * G.length) * need[i] / sum, w = { start: ((t - J.shift) % CYCLE + CYCLE) % CYCLE, green, approaches: g }; for (const a of g) a.group = i; t += green + YELLOW + CLEAR; return w; }); return J.groups;
  }
  /* 'green', 'yellow' or 'red'; the lamps in signals.js follow the same rule */
  function light(J, group, time) { if (!J.lit || group < 0) return 'green'; const g = groups(J)[group], t = ((time - g.start) % CYCLE + CYCLE) % CYCLE; return t < g.green ? 'green' : t < g.green + YELLOW ? 'yellow' : 'red'; }

  /* does movement a have to let b through, when both could go */
  function gives(a, b) {
    const p = a.a, q = b.a; if (p == q) return false;
    if (!p.J.lit) { if ((p.rank || 0) != (q.rank || 0)) return (p.rank || 0) < (q.rank || 0); if (p.ring != q.ring) return !p.ring; if (p.q.c != q.q.c) return p.q.c > q.q.c; if (day[q.k] > day[p.k] * 2.5) return true; if (day[p.k] > day[q.k] * 2.5) return false; }
    if (p.x * q.x + p.z * q.z < -.5) return a.turn < 0 && b.turn >= 0;
    return p.x * q.z - p.z * q.x < 0; // the other one comes from the right
  }
  return { list, of, gate, inner, ring, movement, passage, zone, routes, groups, light, gives };
}
