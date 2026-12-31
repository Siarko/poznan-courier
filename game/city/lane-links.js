/* How lanes go on past the nodes of the graph (graph.js): over a junction, round a bend, and where lanes come or go. Made from the graph whenever it is asked for, never stored. No three.js.
   A lane ends `cut` metres before a node when something leads on from it, and a curve joins it with the lanes that it goes on as. Where the number of lanes changes, lanes go on as cars do in the traffic: 3 → 2 is left → left, middle and right → right. */
import { DRIVEN, beside } from './roads.js';
const { min, max, abs, hypot, atan2, round, PI } = Math, LEFT = 1, ON = 2, RIGHT = 4, SIDE = 35 * PI / 180, BACK = 150 * PI / 180, MOST = 16, SHIFT = 9, LEVEL = .3; // metres: the longest cut, that of a change of lanes, and an offset that needs none

/* links(node) → [{ from, to: { line, end: 0 = the line begins at the node, 1 = it ends there, lane: number in form.lanes, cut }, turn: radians, positive = right, both: used in both directions, p: [[x, y (NaN = on the ground), z], …] }, …]; cut(line, end, lane) → metres */
export function createLaneLinks(g) {
  const made = new Map(), bans = new Map(); for (let k = 0; k < g.bans.length; k += 5) { const key = g.bans[k] + (g.bans[k + 1] > 0 ? '+' : '-') + g.bans[k + 2] + (g.bans[k + 3] > 0 ? '+' : '-'); bans.set(key, bans.get(key) | g.bans[k + 4]); }
  const formOf = i => g.forms[g.form[i]], banned = (a, b) => bans.get(a.i + (a.end ? '+' : '-') + b.i + (b.end ? '-' : '+')) & 1;
  /* where a lane is `cut` metres from an end of its line, and the direction away from the node */
  function at(i, end, off, cut) {
    const s = g.start[i], n = g.start[i + 1] - s, P = k => { const j = end ? s + n - 1 - k : s + k; return [g.px[j], g.py[j], g.pz[j]]; }, o = end ? -off : off; let k = 1, run = 0, L = 0; for (; ; k++) { const a = P(k - 1), b = P(k); L = hypot(b[0] - a[0], b[2] - a[2]); if (run + L >= cut || k == n - 1) break; run += L; }
    const a = P(k - 1), b = P(k), t = min(1, L ? (cut - run) / L : 0), x = (b[0] - a[0]) / (L || 1), z = (b[2] - a[2]) / (L || 1), xy = []; for (let j = max(0, k - 2); j <= min(n - 1, k + 1); j++) xy.push([P(j)[0], P(j)[2]]); const l = beside(xy, o), v = l[k > 1 ? 2 : 1], u = l[k > 1 ? 1 : 0]; return { x: u[0] + (v[0] - u[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: u[1] + (v[1] - u[1]) * t, dx: x, dz: z };
  }
  const armsOf = e => { const out = [], seen = new Set(); for (let k = g.near[e]; k < g.near[e + 1]; k++) { const i = g.joints[k], end = g.from[i] == e && !seen.has(i) ? 0 : 1; seen.add(i); const f = formOf(i), h = at(i, end, 0, min(6, g.len[i])), o = at(i, end, 0, 0), l = hypot(h.x - o.x, h.z - o.z) || 1; out.push({ i, end, f, x: (h.x - o.x) / l, z: (h.z - o.z) / l }); } return out; };
  /* lanes on which one comes to the node (into) or leaves it, from the left as their driver sees them: [number in form.lanes, …] */
  const lanesOf = (a, into, fits) => { const d = into == !!a.end ? 1 : -1, l = []; a.f.lanes.forEach((q, n) => { if (fits(q) && (!q.dir || q.dir == d)) l.push(n); }); return d > 0 ? l : l.reverse(); };
  const angle = (a, b) => { const x = -a.x, z = -a.z; return atan2(x * b.z - z * b.x, x * b.x + z * b.z); }, half = a => max(...a.f.lanes.map(q => abs(q.o) + (q.width || 3) / 2));

  function links(e) {
    let out = made.get(e); if (out) return out; made.set(e, out = []); const arms = armsOf(e); if (arms.length < 2) return out;
    const room = a => { let r = 0; for (const b of arms) if (b != a && abs(a.x * b.z - a.z * b.x) > .35) r = max(r, half(b) + 4); return min(max(r, 3), MOST); }, add = (a, n, b, m, turn, r) => { const both = !a.f.lanes[n].dir && !b.f.lanes[m].dir; if (both && out.some(q => q.from.line == b.i && q.from.end == b.end && q.from.lane == m && q.to.line == a.i && q.to.end == a.end && q.to.lane == n)) return; if (!out.some(q => q.from.line == a.i && q.from.end == a.end && q.from.lane == n && q.to.line == b.i && q.to.end == b.end && q.to.lane == m)) out.push({ from: { line: a.i, end: a.end, lane: n, cut: r[0] }, to: { line: b.i, end: b.end, lane: m, cut: r[1] }, turn, both }); };
    const shift = (a, n, b, m) => { const u = a.f.lanes[n].o * (a.end ? 1 : -1), v = b.f.lanes[m].o * (b.end ? -1 : 1); return abs(u - v); }, smooth = (a, b, l) => arms.length > 2 ? [room(a), room(b)] : l.every(([n, m]) => shift(a, n, b, m) < LEVEL) ? [2, 2] : [SHIFT, SHIFT];

    /* cars and buses */
    const car = q => DRIVEN.has(q.kind), roads = arms.filter(a => a.f.allow & 33 && a.f.lanes.some(car));
    for (const a of roads) {
      const from = lanesOf(a, true, car), n = from.length; if (!n) continue; const exits = roads.filter(b => b != a && !(a.f.allow & b.f.allow & 1 && banned(a, b))).map(b => ({ b, turn: angle(a, b), to: lanesOf(b, false, car) })).filter(q => q.to.length && (abs(q.turn) < BACK || roads.length == 2)).sort((p, q) => p.turn - q.turn); if (!exits.length) continue;
      const on = exits.filter(q => abs(q.turn) < SIDE), arrows = from.map(k => a.f.lanes[k].arrows || 0), marked = arrows.some(v => v);
      for (const q of exits) {
        const side = abs(q.turn) < SIDE ? 0 : q.turn < 0 ? -1 : 1, bit = side < 0 ? LEFT : side > 0 ? RIGHT : ON, m = q.to.length; let own = marked ? from.filter((_, k) => arrows[k] & bit) : [], l;
        if (exits.length == 1) own = from; if (side && exits.length > 1) { if (!own.length) own = [side < 0 ? from[0] : from[n - 1]]; const c = min(own.length, m); l = own.map((k, i) => side < 0 ? [k, q.to[min(i, c - 1)]] : [k, q.to[m - 1 - min(own.length - 1 - i, c - 1)]]); }
        else {
          if (!own.length) own = from; let to = q.to; const k = on.indexOf(q); if (on.length > 1 && !marked) own = k == 0 ? own.slice(0, m) : k == on.length - 1 ? own.slice(-m) : own;
          /* streets that come together share the lanes in which they go on */
          const others = side ? [] : roads.filter(o => o != q.b && abs(angle(o, q.b)) < SIDE && lanesOf(o, true, car).length).sort((o, p) => angle(o, q.b) - angle(p, q.b)), s = others.indexOf(a); if (others.length > 1 && s >= 0) to = s == others.length - 1 ? to.slice(0, own.length) : s == 0 ? to.slice(-own.length) : to;
          const u = own.length, v = to.length; l = u >= v ? own.map((k, i) => [k, to[u < 2 ? 0 : round(i / (u - 1) * (v - 1))]]) : to.map((k, i) => [own[round(i / (v - 1) * (u - 1))], k]);
        } const r = smooth(a, q.b, l); for (const [k, i] of l) add(a, k, q.b, i, q.turn, r);
      }
      /* a lane that neither arrows nor the number of lanes ahead gave a way joins its neighbours */
      const best = exits.reduce((p, q) => abs(q.turn) < abs(p.turn) ? q : p); for (const k of from) if (!out.some(l => l.from.line == a.i && l.from.end == a.end && l.from.lane == k || l.both && l.to.line == a.i && l.to.end == a.end && l.to.lane == k)) { const m = best.to.reduce((x, y) => shift(a, k, best.b, y) < shift(a, k, best.b, x) ? y : x); add(a, k, best.b, m, best.turn, smooth(a, best.b, [[k, m]])); }
    }
    /* tracks, which do not bend sharply */
    for (const kind of [4, 5]) { const own = q => q.layer == kind; for (const a of arms) for (const b of arms) { if (a == b || a.x * b.x + a.z * b.z > -.5) continue; const from = lanesOf(a, true, own), to = lanesOf(b, false, own); from.forEach((k, i) => { const m = to[min(i, to.length - 1)]; if (m != null) add(a, k, b, m, angle(a, b), smooth(a, b, [[k, m]])); }); } }
    /* pavements and cycle lanes beside a street: on along it, or round the corner to the next street. Paths of their own meet in the node */
    for (const kind of [2, 3]) {
      const own = arms.map(a => ({ a, l: a.f.lanes.map((q, n) => ({ q, n, o: q.o * (a.end ? -1 : 1) })).filter(({ q, o }) => q.layer == kind && abs(o) > .5) })).filter(o => o.l.length).sort((p, q) => atan2(p.a.z, p.a.x) - atan2(q.a.z, q.a.x)); if (own.length < 2) continue;
      own.forEach(({ a, l }, i) => { const { a: b, l: m } = own[(i + 1) % own.length]; const u = l.filter(q => q.o > 0).sort((p, q) => p.o - q.o)[0], v = m.filter(q => q.o < 0).sort((p, q) => q.o - p.o)[0]; if (u && v && a != b) { const back = u.q.dir && u.q.dir == (a.end ? -1 : 1); const [p, s, q, t] = back ? [b, v, a, u] : [a, u, b, v]; add(p, s.n, q, t.n, angle(p, q), smooth(p, q, [[s.n, t.n]])); } });
    }
    /* the farthest cut that a lane was given is that of all its links, so that they begin at one place */
    const most = new Map(), key = q => q.line + '/' + q.end + '/' + q.lane; for (const q of out) for (const s of [q.from, q.to]) most.set(key(s), max(most.get(key(s)) || 0, min(s.cut, g.len[s.line] * .45))); for (const q of out) { for (const s of [q.from, q.to]) s.cut = most.get(key(s)); q.p = curve(q); } return out;
  }
  const spot = s => at(s.line, s.end, formOf(s.line).lanes[s.lane].o, s.cut);
  function curve({ from, to }) {
    const a = spot(from), b = spot(to), D = hypot(b.x - a.x, b.z - a.z), cos = -a.dx * b.dx - a.dz * b.dz, sin = a.dz * b.dx - a.dx * b.dz, X = b.x - a.x, Z = b.z - a.z; /* handles that reach towards the place where both directions meet do not overshoot a corner */ let k = D * .4, m = k; if (abs(sin) > .2) { const s = (X * b.dz - Z * b.dx) / sin, t = (X * a.dz - Z * a.dx) / sin; if (s > 0 && t > 0) { k = min(s * .6, D); m = min(t * .6, D); } } const n = min(16, max(cos > .97 ? 2 : 8, round(D / 1.3))), out = []; if (D < .02) return [[a.x, a.y, a.z], [b.x, b.y, b.z]];
    for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, E = t * t * t; out.push([A * a.x + B * (a.x - a.dx * k) + C * (b.x - b.dx * m) + E * b.x, a.y + (b.y - a.y) * t, A * a.z + B * (a.z - a.dz * k) + C * (b.z - b.dz * m) + E * b.z]); } return out;
  }
  return { links, cut(line, end, lane) { for (const q of links(end ? g.to[line] : g.from[line])) for (const s of [q.from, q.to]) if (s.line == line && s.end == end && s.lane == lane) return s.cut; return 0; } };
}
