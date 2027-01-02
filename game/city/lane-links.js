/* How lanes go on past the nodes of the graph (graph.js): over a junction, round a bend, and where lanes come or go. Made from the graph whenever it is asked for, never stored. No three.js.
   A lane ends `cut` metres before a node when something leads on from it, and a curve joins it with the lanes that it goes on as. Where the number of lanes changes, lanes go on as cars do in the traffic: 3 → 2 is left → left, middle and right → right.
   loose: keep junctions whose curves leave the streets, for who makes the surface from the curves
   A junction of streets with two carriageways is many nodes with short pieces of streets between them. They count as one: a single curve leads from every way in to every way out, and the pieces inside have no lanes of their own. */
import { DRIVEN, beside } from './roads.js'; import { WHO, seatsOf, curveOf, linkCurve } from './manual-links.js';
const { min, max, abs, hypot, atan2, round, cos, PI } = Math, LEFT = 1, ON = 2, RIGHT = 4, SIDE = 35 * PI / 180, BACK = 150 * PI / 180, MOST = 16, SHIFT = 9, LEVEL = .3, NEAR = 14, MEDIAN = 45, THROUGH = 75, SPREAD = 80, ASTRAY = 6, AROUND = 10, PATH = 2.5, OPEN = 18; // metres: the longest cut, that of a change of lanes, an offset that needs none; pieces of streets inside a junction: any, between two carriageways, between places that already belong to it; its size, and how far from the streets its curves may go, and from the space between its nodes; the cut of a path; the way on which a lane opens beside another

/* links(node) → curves of a node, those of a whole junction at one of its nodes only; around(node) → the same with all curves of its junction; everything(node) → those of all its nodes; inside(line) → does it lie in a junction; cut is Infinity there.
   A curve: { from, to: { line, end: 0 = the line begins at the node, 1 = it ends there, lane: number in form.lanes, cut }, turn: radians, positive = right, both: used in both directions, own: id of the rule when it was made by hand, with its bends, p: [[x, y (NaN = on the ground), z], …] }; cut(line, end, lane) → metres */
export function createLaneLinks(g, { loose = false } = {}) {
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

  /* ---- junctions ---- */
  const street = i => formOf(i).layer == 0 && formOf(i).allow & 33 && formOf(i).lanes.some(q => DRIVEN.has(q.kind)), wayOf = i => { let d = 0; for (const q of formOf(i).lanes) if (DRIVEN.has(q.kind)) { if (!q.dir || d && d != q.dir) return 0; d = q.dir; } return d; }, far = (i, e) => g.from[i] == e ? g.to[i] : g.from[i], streetsAt = e => { const l = []; for (let k = g.near[e]; k < g.near[e + 1]; k++) if (street(g.joints[k])) l.push(g.joints[k]); return l; };
  let hub = null; const inner = new Map(), nodes = [], sound = [];
  function gather() {
    hub = new Int32Array(g.X.length).fill(-1); const many = [], count = new Uint8Array(g.X.length); for (let i = 0; i < g.from.length; i++) if (street(i)) { count[g.from[i]]++; count[g.to[i]]++; } for (let e = 0; e < count.length; e++) if (count[e] > 2) many.push(e);
    const aim = (i, e) => { const h = at(i, g.from[i] == e ? 0 : 1, 0, min(8, g.len[i])); return [h.x - g.X[e], h.z - g.Z[e]].map((v, k, l) => v / (hypot(...l) || 1)); };
    /* a street that goes in one direction round a ring stays as it is */
    const ring = new Set(); for (const s of many) for (const i of streetsAt(s)) { const d = wayOf(i); if (!d || ring.has(i) || (d > 0 ? g.from[i] : g.to[i]) != s) continue; const path = []; let e = s, j = i, L = 0; for (let n = 0; n < 40 && L < 400; n++) { path.push(j); L += g.len[j]; e = far(j, e); const a = aim(j, e); let b = null, best = -cos(50 * PI / 180); for (const k of streetsAt(e)) { const w = wayOf(k); if (k == j || !w || (w > 0 ? g.from[k] : g.to[k]) != e) continue; const v = aim(k, e), c = v[0] * a[0] + v[1] * a[1]; if (c < best) { best = c; b = k; } } if (b == null) break; if (b == i) { for (const k of path) ring.add(k); break; } j = b; } }
    /* pieces between two crossings */
    const chains = [], seen = new Set(); for (const s of many) for (const i of streetsAt(s)) { if (seen.has(i) || ring.has(i)) continue; const lines = []; let e = s, j = i, L = 0, whole = false; for (; ;) { lines.push(j); L += g.len[j]; e = far(j, e); if (L > THROUGH || e == s) break; if (count[e] > 2) { whole = true; break; } const k = streetsAt(e).find(k => k != j); if (k == null || ring.has(k)) break; j = k; } if (!whole) continue; for (const k of lines) seen.add(k); chains.push({ a: s, b: e, L, lines, first: i, last: j }); }
    const across = (e, i) => { const [x, z] = aim(i, e); for (const k of streetsAt(e)) { const w = wayOf(k); if (k == i || !w) continue; const [u, v] = aim(k, e), c = x * v - z * u; if (abs(c) > .5) { const t = (w > 0 ? g.from[k] : g.to[k]) == e ? 1 : -1; return [u * t, v * t]; } } return null; };
    const top = new Map(), root = e => { while (top.has(e) && top.get(e) != e) e = top.get(e); return e; }, box = new Map(), boxOf = e => box.get(e) || [g.X[e], g.Z[e], g.X[e], g.Z[e]], unite = (p, q) => { const a = root(p), b = root(q), u = boxOf(a), v = boxOf(b), w = [min(u[0], v[0]), min(u[1], v[1]), max(u[2], v[2]), max(u[3], v[3])]; if (a == b) return true; if (hypot(w[2] - w[0], w[3] - w[1]) > SPREAD) return false; top.set(b, a); top.set(a, a); box.set(a, w); return true; };
    chains.sort((p, q) => p.L - q.L); for (const c of chains) { let ok = c.L <= NEAR && (wayOf(c.first) || [c.a, c.b].every(e => streetsAt(e).some(wayOf))); if (!ok && c.L <= MEDIAN) { const u = across(c.a, c.first), v = across(c.b, c.last); ok = u && v && u[0] * v[0] + u[1] * v[1] < -.7; } if (ok) c.in = unite(c.a, c.b); }
    /* where turning lanes cross each other in the middle */
    const legs = new Map(); for (const c of chains) for (const e of [c.a, c.b]) legs.set(e, [...legs.get(e) || [], c.a == e ? c.b : c.a]); for (const e of many) { const l = legs.get(e); if (top.has(e) || !l || l.length < streetsAt(e).length) continue; const r = new Set(l.map(root)); if (r.size == 1 && top.has(l[0])) unite(l[0], e); }
    const known = new Map(); for (const c of chains) if (c.in || top.has(c.a) && top.has(c.b) && root(c.a) == root(c.b)) { const r = root(c.a); let h = known.get(r); if (h == null) { known.set(r, h = nodes.length); nodes.push(new Set()); } let e = c.a; nodes[h].add(e); hub[e] = h; for (const i of c.lines) { inner.set(i, h); e = far(i, e); nodes[h].add(e); hub[e] = h; } }
    nodes.forEach((s, h) => { nodes[h] = [...s]; });
  }
  /* the junction that a node belongs to, or -1. One whose curves would leave the streets is no junction: its nodes stay on their own */
  function hubOf(e) {
    if (!hub) gather(); const h = hub[e]; if (h < 0 || sound[h]) return h; const out = []; junction(h, out); finish(out);
    const near = new Set(nodes[h].flatMap(streetsAt)), all = nodes[h].map(e => [g.X[e], g.Z[e]]).sort((p, q) => p[0] - q[0] || p[1] - q[1]), half = l => { const o = []; for (const p of l) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (p[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (p[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(p); } return o.slice(0, -1); }, hull = [...half(all), ...half(all.reverse())];
    const between = (x, z) => { let in_ = hull.length > 2, d = 1e9; hull.forEach(([u, v], i) => { const [a, b] = hull[(i + 1) % hull.length], p = a - u, q = b - v, t = min(1, max(0, ((x - u) * p + (z - v) * q) / (p * p + q * q || 1))); if (p * (z - v) - q * (x - u) < 0) in_ = false; d = min(d, hypot(x - u - p * t, z - v - q * t)); }); return in_ || d < AROUND; }, astray = ([x, , z]) => { if (between(x, z)) return false; for (const i of near) for (let k = g.start[i] + 1; k < g.start[i + 1]; k++) { const u = g.px[k - 1], v = g.pz[k - 1], a = g.px[k] - u, b = g.pz[k] - v, t = min(1, max(0, ((x - u) * a + (z - v) * b) / (a * a + b * b || 1))); if (hypot(x - u - a * t, z - v - b * t) < ASTRAY) return false; } return true; };
    if (!loose && out.some(q => street(q.from.line) && street(q.to.line) && q.p.some(astray))) { for (const n of nodes[h]) { hub[n] = -1; for (const i of streetsAt(n)) if (inner.get(i) == h) inner.delete(i); } return -1; } sound[h] = out; return h;
  }
  /* may one set out along a line from that end of it */
  const free = (i, end) => { const w = wayOf(i); return !w || (w > 0) == !end; }, barred = (i, end, j, to) => bans.get(i + (end ? '+' : '-') + j + (to ? '-' : '+')) & 1;
  /* ways out of a junction for who comes in by an arm: Map(arm → metres). Forbidden turns are known for neighbouring lines, so lines are visited, not nodes */
  function reach(a, arms) {
    const out = new Map(), open = [[0, a.i, a.end, a.e]], done = new Set(); while (open.length) {
      let n = 0; open.forEach((q, k) => { if (q[0] < open[n][0]) n = k; }); const [L, i, end, e] = open.splice(n, 1)[0], key = i + '/' + end; if (done.has(key)) continue; done.add(key); for (const b of arms) if (b.e == e && b.i != i && free(b.i, b.end) && !barred(i, end, b.i, b.end) && !out.has(b)) out.set(b, L);
      for (const j of streetsAt(e)) if (inner.has(j) && j != i) { const to = g.from[j] == e ? 0 : 1; if (free(j, to) && !barred(i, end, j, to)) open.push([L + g.len[j], j, 1 - to, far(j, e)]); }
    } return out;
  }

  /* everything that links are made with: the arms that meet, and the list that they go to */
  function joiner(arms, out) {
    const room = a => { let r = 0; for (const b of arms) if (b != a && abs(a.x * b.z - a.z * b.x) > .35) r = max(r, half(b) + 4); return min(max(r, 3), MOST); }, add = (a, n, b, m, turn, r) => { const both = !a.f.lanes[n].dir && !b.f.lanes[m].dir; if (both && out.some(q => q.from.line == b.i && q.from.end == b.end && q.from.lane == m && q.to.line == a.i && q.to.end == a.end && q.to.lane == n)) return; if (!out.some(q => q.from.line == a.i && q.from.end == a.end && q.from.lane == n && q.to.line == b.i && q.to.end == b.end && q.to.lane == m)) out.push({ from: { line: a.i, end: a.end, lane: n, cut: r[0] }, to: { line: b.i, end: b.end, lane: m, cut: r[1] }, turn, both }); };
    const shift = (a, n, b, m) => { const u = a.f.lanes[n].o * (a.end ? 1 : -1), v = b.f.lanes[m].o * (b.end ? -1 : 1); return abs(u - v); }, smooth = (a, b, l) => arms.length > 2 ? [room(a), room(b)] : l.every(([n, m]) => shift(a, n, b, m) < LEVEL) ? [2, 2] : [SHIFT, SHIFT];
    return { add, shift, smooth };
  }
  const car = q => DRIVEN.has(q.kind), drives = a => a.f.allow & 33 && a.f.lanes.some(car);
  /* cars and buses. leads: ways out for every arm, without it all arms that no rule forbids */
  function cars(roads, { add, shift, smooth }, out, leads) {
    for (const a of roads) {
      const from = lanesOf(a, true, car), n = from.length; if (!n) continue; const exits = roads.filter(b => b != a && (leads ? leads.get(a).has(b) : !(a.f.allow & b.f.allow & 1 && banned(a, b)))).map(b => ({ b, turn: angle(a, b), to: lanesOf(b, false, car) })).filter(q => q.to.length && (abs(q.turn) < BACK || !leads && roads.length == 2)).sort((p, q) => p.turn - q.turn); if (!exits.length) continue;
      const on = exits.filter(q => abs(q.turn) < SIDE), arrows = from.map(k => a.f.lanes[k].arrows || 0), marked = arrows.some(v => v);
      for (const q of exits) {
        const side = abs(q.turn) < SIDE ? 0 : q.turn < 0 ? -1 : 1, bit = side < 0 ? LEFT : side > 0 ? RIGHT : ON, m = q.to.length; let own = marked ? from.filter((_, k) => arrows[k] & bit) : [], l;
        if (exits.length == 1) own = from; if (side && exits.length > 1) { if (!own.length) own = [side < 0 ? from[0] : from[n - 1]]; const c = min(own.length, m); l = own.map((k, i) => side < 0 ? [k, q.to[min(i, c - 1)]] : [k, q.to[m - 1 - min(own.length - 1 - i, c - 1)]]); }
        else {
          if (!own.length) own = from; let to = q.to; const k = on.indexOf(q); if (on.length > 1 && !marked) own = k == 0 ? own.slice(0, m) : k == on.length - 1 ? own.slice(-m) : own;
          /* streets that come together share the lanes in which they go on */
          const others = side ? [] : roads.filter(o => o != q.b && (!leads || leads.get(o).has(q.b)) && abs(angle(o, q.b)) < SIDE && lanesOf(o, true, car).length).sort((o, p) => angle(o, q.b) - angle(p, q.b)), s = others.indexOf(a); if (others.length > 1 && s >= 0) to = s == others.length - 1 ? to.slice(0, own.length) : s == 0 ? to.slice(-own.length) : to;
          const u = own.length, v = to.length; l = u >= v ? own.map((k, i) => [k, to[u < 2 ? 0 : round(i / (u - 1) * (v - 1))]]) : to.map((k, i) => [own[round(i / (v - 1) * (u - 1))], k]);
        } const r = smooth(a, q.b, l); for (const [k, i] of l) add(a, k, q.b, i, q.turn, r);
      }
      /* a lane that neither arrows nor the number of lanes ahead gave a way joins its neighbours */
      const best = exits.reduce((p, q) => abs(q.turn) < abs(p.turn) ? q : p); for (const k of from) if (!out.some(l => l.from.line == a.i && l.from.end == a.end && l.from.lane == k || l.both && l.to.line == a.i && l.to.end == a.end && l.to.lane == k)) { const m = best.to.reduce((x, y) => shift(a, k, best.b, y) < shift(a, k, best.b, x) ? y : x); add(a, k, best.b, m, best.turn, smooth(a, best.b, [[k, m]])); }
    }
  }
  /* a drive has one way into a junction and one out of it, to the right if it can, or goes straight on as another drive */
  function side(a, b, { add, smooth }) { const from = lanesOf(a, true, car), to = lanesOf(b, false, car), turn = angle(a, b); if (!from.length || !to.length) return; const k = turn < 0 ? 0 : -1, l = [from.at(k), to.at(k)]; add(a, l[0], b, l[1], turn, smooth(a, b, [l])); }
  function junction(h, out) {
    const arms = nodes[h].flatMap(e => armsOf(e).map(a => ({ ...a, e }))).filter(a => drives(a) && !inner.has(a.i)), roads = arms.filter(a => street(a.i)), small = arms.filter(a => !street(a.i)), leads = new Map(arms.map(a => [a, free(a.i, 1 - a.end) ? reach(a, arms) : new Map()])), J = joiner(arms, out); cars(roads, J, out, leads);
    const cost = (a, b, L) => { const t = angle(a, b); return abs(t) > BACK ? 1e9 : L + (street(a.i) && street(b.i) ? 0 : t > 0 ? 0 : 30); }, best = l => l.reduce((p, q) => q[1] < (p?.[1] ?? 1e9) ? q : p, null)?.[0];
    for (const a of small) { const on = small.find(b => b != a && leads.get(a).has(b) && abs(angle(a, b)) < SIDE); const b = on || best([...leads.get(a)].filter(([b]) => street(b.i)).map(([b, L]) => [b, cost(a, b, L)])); if (b) side(a, b, J); if (small.some(b => b != a && leads.get(b).has(a) && abs(angle(b, a)) < SIDE)) continue; const c = best(roads.filter(b => leads.get(b).has(a)).map(b => [b, cost(b, a, leads.get(b).get(a))])); if (c) side(c, a, J); }
  }

  /* ---- links made by hand ---- */
  let own = null, arrive = null, dead = null; /* cuts of lanes that links from elsewhere lead to, and of those that lead nowhere since people took their links away */ const keyOf = q => q.seam ? 'seam:' + q.seam : q.line + '/' + q.end + '/' + q.lane, looseEnd = q => ({ line: q.a[0], end: (q.a[1] > 0) == q.into ? 1 : 0, lane: seatsOf(formOf(q.a[0]), q.a[1], q.who)[q.seat], cut: q.cut }), own_ = () => { if (!own) { own = new Map(); arrive = new Map(); dead = new Map(); for (const q of g.links || []) { own.set(q.who + q.a.join(), q); for (const { b: [i, d], lanes, odd } of q.to) if (!odd) { const l = seatsOf(formOf(i), d, q.who); for (const [, n, , c] of lanes) arrive.set(keyOf({ line: i, end: d > 0 ? 0 : 1, lane: l[n] }), c); } } for (const q of g.loose || []) arrive.set(keyOf(looseEnd(q)), q.cut); } return own; }, driving = (a, into) => into == !!a.end ? 1 : -1, near4 = a => arms => { let r = 0; for (const b of arms) if (b.i != a.i && abs(a.x * b.z - a.z * b.x) > .35) r = max(r, half(b) + 4); return min(max(r, arms.length > 2 ? 3 : SHIFT), MOST, g.len[a.i] * .45); };
  /* does the same link, from lane k of arm a to lane l of arm b elsewhere, lead back too? It is then in the lists of both nodes, and `mirror` in one of them */
  const twin = (a, b, k, l, who) => !a.f.lanes[k].dir && !b.f.lanes[l].dir && !!own_().get(who + b.i + ',' + driving(b, true))?.to.some(({ b: [i, d], lanes, odd }) => !odd && i == a.i && d == driving(a, false) && lanes.some(([m, n]) => seatsOf(b.f, driving(b, true), who)[m] == l && seatsOf(a.f, d, who)[n] == k));
  /* puts them in the place of the usual ones; within a junction of many nodes those of slip roads joined by the map do not count, as they end at pieces inside. arms: all that meet in a node or a junction */
  function byHand(arms, out, who) {
    const mine = arms.flatMap(a => { const q = own_().get(who + a.i + ',' + driving(a, true)); return q && !(q.id.startsWith('slip:') && q.to.some(({ b: [i] }) => inner.has(i))) ? [[a, q]] : []; }); if (!mine.length) return; const same = (s, a) => s.line == a.i && s.end == a.end, group = q => WHO[who].fits(formOf(q.from.line).lanes[q.from.lane]);
    const were = new Map(out.filter(group).flatMap(q => [q.from, q.to]).map(s => [keyOf(s), { ...s }]));
    for (const [a, q] of mine) for (const { b: [i, d], lanes, odd } of q.to) if (!odd && lanes.length && !arms.some(b => b.i == i && driving(b, false) == d)) { const b = armsOf(d > 0 ? g.from[i] : g.to[i]).find(b => b.i == i && driving(b, false) == d), to = b && seatsOf(b.f, d, who), from = seatsOf(a.f, driving(a, true), who); if (b) for (const [m, n, c0, c1, bends, via] of lanes) out.push({ from: { line: a.i, end: a.end, lane: from[m], cut: c0 }, to: { line: b.i, end: b.end, lane: to[n], cut: c1 }, turn: angle(a, b), both: false, own: q.id, paved: q.paved, bends, via, twin: twin(a, b, from[m], to[n], who) }); }
    for (const q of [...out]) if (q.both && group(q)) { q.both = false; out.push({ ...q, from: { ...q.to }, to: { ...q.from }, turn: -q.turn }); }
    for (const [a, q] of mine) {
      const from = seatsOf(a.f, driving(a, true), who); for (const { b: [i, d], lanes, odd } of q.to) {
        if (odd) continue; const b = arms.find(b => b.i == i && driving(b, false) == d); if (!b) continue; for (let k = out.length - 1; k >= 0; k--) if (same(out[k].from, a) && same(out[k].to, b) && group(out[k])) out.splice(k, 1); const to = seatsOf(b.f, d, who); if (who == 'car' && a.e == b.e && banned(a, b)) continue;
        for (const [m, n, c0, c1, bends, via] of lanes) out.push({ from: { line: a.i, end: a.end, lane: from[m], cut: c0 }, to: { line: b.i, end: b.end, lane: to[n], cut: c1 }, turn: angle(a, b), both: false, own: q.id, paved: q.paved, bends, via });
      }
    }
    for (let k = out.length - 1; k >= 0; k--) { const q = out[k]; if (q.both || !group(q) || formOf(q.from.line).lanes[q.from.lane].dir || formOf(q.to.line).lanes[q.to.lane].dir) continue; const n = out.findIndex(o => o != q && !o.both && o.from.line == q.to.line && o.from.end == q.to.end && o.from.lane == q.to.lane && o.to.line == q.from.line && o.to.end == q.from.end && o.to.lane == q.from.lane); if (n >= 0) { const [a, b] = out[n].own && !q.own ? [out[n], q] : [q, out[n]]; a.both = true; out.splice(out.indexOf(b), 1); } }
    for (const q of out) if (q.twin) { q.both = true; q.mirror = keyOf(q.from) > keyOf(q.to); }
    for (const q of out) for (const s of [q.from, q.to]) were.delete(keyOf(s)); for (const [k, s] of were) if (!arrive.has(k)) dead.set(k, s);
  }
  const meeting = e => { const h = hubOf(e); return h < 0 ? armsOf(e).map(a => ({ ...a, e })) : nodes[h].flatMap(e => armsOf(e).map(a => ({ ...a, e }))).filter(a => !inner.has(a.i)); };
  const carsAt = h => { if (sound[h].done) return sound[h]; const out = sound[h]; byHand(meeting(nodes[h][0]).filter(drives), out, 'car'); if (out.some(q => q.own)) finish(out); out.done = true; return out; };

  function links(e) {
    const h = hubOf(e); let out = made.get(e); if (out) return out; made.set(e, out = []); const arms = armsOf(e); if (h < 0 && arms.length < 2 && !own_().size) return out; const J = joiner(arms, out), { add, smooth } = J; if (h < 0) cars(arms.filter(drives), J, out); 

    /* tracks, which do not bend sharply */
    for (const kind of [4, 5]) { const own = q => q.layer == kind; for (const a of arms) for (const b of arms) { if (a == b || a.x * b.x + a.z * b.z > -.5) continue; const from = lanesOf(a, true, own), to = lanesOf(b, false, own); from.forEach((k, i) => { const m = to[min(i, to.length - 1)]; if (m != null) add(a, k, b, m, angle(a, b), smooth(a, b, [[k, m]])); }); } }
    /* paths of their own meet in the node, each with every other one */
    for (const kind of [2, 3]) { const own = arms.flatMap(a => a.f.square ? [] : a.f.lanes.flatMap((q, n) => q.layer == kind && abs(q.o) <= .5 ? [[a, n]] : [])); own.forEach(([a, n], i) => { for (const [b, m] of own.slice(i + 1)) { const back = a.f.lanes[n].dir && a.f.lanes[n].dir == (a.end ? -1 : 1), ok = (s, t) => s.every(([c, k], i) => !c.f.lanes[k].dir || c.f.lanes[k].dir == (c.end ? 1 : -1) * (i ? -1 : 1)), A = [a, n], B = [b, m]; const [p, q] = back ? [B, A] : [A, B]; if (a != b && ok([p, q])) add(p[0], p[1], q[0], q[1], angle(p[0], q[0]), [PATH, PATH]); } }); }
    /* pavements and cycle lanes beside a street: on along it, or round the corner to the next street */
    for (const kind of [2, 3]) {
      const own = arms.map(a => ({ a, l: a.f.lanes.map((q, n) => ({ q, n, o: q.o * (a.end ? -1 : 1) })).filter(({ q, o }) => q.layer == kind && abs(o) > .5) })).filter(o => o.l.length).sort((p, q) => atan2(p.a.z, p.a.x) - atan2(q.a.z, q.a.x)); if (own.length < 2) continue;
      own.forEach(({ a, l }, i) => { const { a: b, l: m } = own[(i + 1) % own.length]; const u = l.filter(q => q.o > 0).sort((p, q) => p.o - q.o)[0], v = m.filter(q => q.o < 0).sort((p, q) => q.o - p.o)[0]; if (u && v && a != b) { const back = u.q.dir && u.q.dir == (a.end ? -1 : 1); const [p, s, q, t] = back ? [b, v, a, u] : [a, u, b, v]; add(p, s.n, q, t.n, angle(p, q), smooth(p, q, [[s.n, t.n]])); } });
    }
    if (own_().size) { const all = arms.map(a => ({ ...a, e })); if (h < 0) byHand(all.filter(drives), out, 'car'); for (const k of ['tram', 'rail', 'walk', 'bike']) byHand(all, out, k); }
    finish(out); if (h >= 0 && nodes[h][0] == e) out.push(...carsAt(h)); return out;
  }
  /* the farthest cut that a lane was given is that of all its links, so that they begin at one place; those of a paved junction lie where its surface does */
  function finish(out) {
    const most = new Map(), key = q => q.line + '/' + q.end + '/' + q.lane; for (const q of out) if (!q.paved) for (const s of [q.from, q.to]) most.set(key(s), max(most.get(key(s)) || 0, min(s.cut, g.len[s.line] * .45))); for (const q of out) { if (!q.paved) for (const s of [q.from, q.to]) s.cut = most.get(key(s)); q.p = curve(q); }
  }
  const spot = s => at(s.line, s.end, formOf(s.line).lanes[s.lane].o, s.cut);
  const curve = q => linkCurve(spot(q.from), spot(q.to), q.bends, q.via);
  const around = e => { const own = links(e), h = hubOf(e), n = h < 0 ? e : nodes[h][0]; return n == e ? own : [...own, ...links(n)]; };
  /* Lanes that no curve leads to open from the lane beside them, past the node: curves as above, with opens: true, which lead along one street and only show where cars change lanes */
  const opening = new Map(); function openings(e) {
    let out = opening.get(e); if (out) return out; opening.set(e, out = []); const all = around(e), led = (a, n) => { own_(); return arrive.get(keyOf({ line: a.i, end: a.end, lane: n })); }, fed = (a, n) => led(a, n) != null || all.some(q => q.to.line == a.i && q.to.end == a.end && q.to.lane == n || q.both && q.from.line == a.i && q.from.end == a.end && q.from.lane == n);
    for (const a of armsOf(e)) { if (!drives(a) || inner.has(a.i) || g.len[a.i] < OPEN * 1.5) continue; const l = lanesOf(a, false, car), has = l.map(n => fed(a, n)); if (!has.some(v => v) || has.every(v => v)) continue; const near = has.indexOf(true), far = has.lastIndexOf(true); l.forEach((n, i) => { if (has[i] || dead?.has(keyOf({ line: a.i, end: a.end, lane: n }))) return; const step = i < near ? 1 : -1, by = l[i + step], from = has[i + step] ? max(2, led(a, by) ?? all.flatMap(q => [q.to, q.from]).find(s => s.line == a.i && s.end == a.end && s.lane == by)?.cut ?? 0) : 2 + OPEN / 2, to = min(from + OPEN, g.len[a.i] * .8), A = at(a.i, a.end, a.f.lanes[by].o, from), B = at(a.i, a.end, a.f.lanes[n].o, to); out.push({ from: { line: a.i, end: a.end, lane: by, cut: from }, to: { line: a.i, end: a.end, lane: n, cut: to }, turn: 0, both: false, opens: true, p: linkCurve({ ...A, dx: -A.dx, dz: -A.dz }, B) }); }); }
    return out;
  }
  const inside = i => { hubOf(g.from[i]); return inner.has(i); };
  const everything = e => { const h = hubOf(e); return h < 0 ? links(e) : nodes[h].flatMap(links); };
  /* links(node) as they are seen and edited: those with seams in pieces, and loose pieces. A piece: { from, to: as in a link or { seam: id }, p, line, lane: one whose colour it has, of: the whole link, at: its first and last point there } */
  const cutUp = new Map(), home = new Map(); function pieces(e) {
    let out = cutUp.get(e); if (out) return out; cutUp.set(e, out = []); const add = q => { const k = keyOf(q.from) + '>' + keyOf(q.to); if (home.has(k) && home.get(k) != e || out.some(o => o.key == k)) return; home.set(k, e); out.push(Object.assign(q, { key: k })); };
    for (const q of links(e)) { if (q.mirror) continue; if (!q.via) { q.key = keyOf(q.from) + '>' + keyOf(q.to); q.line = q.from.line; q.lane = q.from.lane; out.push(q); continue; } const stops = [0, ...q.p.marks, q.p.length - 1], ports = [q.from, ...q.via.ids.map(seam => ({ seam })), q.to]; for (let i = 1; i < stops.length; i++) add({ from: ports[i - 1], to: ports[i], p: q.p.slice(stops[i - 1], stops[i] + 1), bends: q.via.bends[i - 1] || undefined, turn: q.turn, both: q.both, own: q.own, line: q.from.line, lane: q.from.lane, of: q, at: [stops[i - 1], stops[i]] }); }
    for (const q of g.loose || []) { const s = looseEnd(q); if ((s.end ? g.to : g.from)[s.line] != e) continue; const A = spot(s), B = { x: q.x, z: q.z, y: A.y, dx: q.dir[0] * (q.into ? 1 : -1), dz: q.dir[1] * (q.into ? 1 : -1) }; add({ from: q.into ? s : { seam: q.seam }, to: q.into ? { seam: q.seam } : s, p: q.into ? curveOf(A, B, q.bends) : curveOf(B, A, q.bends), bends: q.bends, turn: 0, own: q.seam, line: s.line, lane: s.lane, loose: true }); }
    return out;
  }
  /* ends of lanes at a node that led somewhere until people changed it */
  const stubs = e => { around(e); own_(); return [...dead.values()].filter(s => (s.end ? g.to : g.from)[s.line] == e).map(s => ({ ...s, ...spot(s) })); };
  const whoOf = q => { const l = formOf(q.line).lanes[q.lane]; for (const k in WHO) if (WHO[k].fits(l)) return k; return null; };
  /* Where lanes end at a node or at its junction: [{ line, end, into: one comes to it on this lane, who, seat: number from the left, n: of so many, lane, cut, e: the node, x, y, z, dx, dz: away from the node }, …] */
  function ends(e) {
    const arms = meeting(e), all = everything(e), out = []; for (const a of arms) for (const who in WHO) { if (who == 'car' && !drives(a)) continue; for (const into of [true, false]) seatsOf(a.f, driving(a, into), who).forEach((lane, seat, l) => { const q = all.flatMap(q => [q.from, q.to]).find(s => s.line == a.i && s.end == a.end && s.lane == lane), k = keyOf({ line: a.i, end: a.end, lane }), cut = q ? q.cut : arrive?.get(k) ?? dead?.get(k)?.cut ?? min(near4(a)(arms), g.len[a.i] * .45); out.push({ line: a.i, end: a.end, d: driving(a, into), into, who, seat, n: l.length, lane, cut, e: a.e, ...at(a.i, a.end, a.f.lanes[lane].o, cut) }); }); } return out;
  }
  /* nodes in a box, and those up to r metres from a place */
  const CELL = 500, EDGE = 9000, N = round(EDGE * 2 / CELL); function nodesIn(x0, z0, x1, z1) { const out = [], at = v => min(N - 1, max(0, Math.floor((v + EDGE) / CELL))); for (let a = at(x0); a <= at(x1); a++) for (let b = at(z0); b <= at(z1); b++) for (let k = g.knot[a * N + b]; k < g.knot[a * N + b + 1]; k++) { const e = g.knots[k]; if (g.X[e] >= x0 && g.X[e] <= x1 && g.Z[e] >= z0 && g.Z[e] <= z1) out.push(e); } return out; }
  const nodesNear = (x, z, r) => new Set(nodesIn(x - r, z - r, x + r, z + r).filter(e => hypot(g.X[e] - x, g.Z[e] - z) <= r));
  /* ends of all lanes near a place, and all pieces */
  function endsNear(x, z, r) { const out = [], seen = new Set(); for (const e of nodesNear(x, z, r + SPREAD / 2)) { if (seen.has(e)) continue; const h = hubOf(e); for (const n of h < 0 ? [e] : nodes[h]) seen.add(n); for (const q of ends(e)) if (hypot(q.x - x, q.z - z) <= r) out.push(q); } return out; }
  const piecesNear = (x, z, r) => { for (const e of nodesNear(x, z, r)) links(e); return [...nodesNear(x, z, r)].flatMap(pieces); };
  return { links, around, everything, openings, pieces, endsNear, piecesNear, nodesNear, nodesIn, stubs, whoOf, inside, ends, keyOf, meeting: e => { const h = hubOf(e); return h < 0 ? [e] : nodes[h]; },
    /* after a change of g.links alone */
    again() { own = null; made.clear(); opening.clear(); cutUp.clear(); home.clear(); sound.length = 0; }, cut(line, end, lane) { if (inside(line) && car(formOf(line).lanes[lane])) return Infinity; for (const q of around(end ? g.to[line] : g.from[line])) for (const s of [q.from, q.to]) if (s.line == line && s.end == end && s.lane == lane) return s.cut; const k = keyOf({ line, end, lane }); own_(); return arrive.get(k) ?? dead.get(k)?.cut ?? openings(end ? g.to[line] : g.from[line]).find(({ to: o }) => o.line == line && o.end == end && o.lane == lane)?.to.cut ?? 0; } };
}
