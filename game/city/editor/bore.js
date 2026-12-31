import * as THREE from 'three';
import { objects as edits } from '../edits.js'; import { styleOf } from '../tunnel-styles.js';
import { planOf, survey, place, plans, modern, heightOf, floorAt, lineAt, widthAt, tallAt, sectionAt, sharesAt, checkTunnel, frontOf, STEP, ROOF } from '../tunnels.js';
import { alongLine, onPlane } from './gizmo.js'; import { newId, number } from './names.js';
const { hypot, cos, sin, atan2, PI, min, max, abs, round, ceil } = Math, SHORTEST = 6, OUT = 1.5, FAR = 90, DOT = 13, LINE = 9, SNAP = .5; // metres that a passage sticks out of a building, the longest one made with one click; pixels in which a point and the line are caught; metres of a step with Ctrl
export const LIMITS = { r: [1, 15], h: [2, 20] }, STEEP = 20; // per cent
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, [a, b]) => max(a, min(b, v)), cm = v => round(v * 100) / 100, V = (...a) => new THREE.Vector3(...a);

/* The tunnel tool: picks a tunnel and its points, moves, widens and raises them, draws new tunnels, makes a passage through a building with one click on its wall.
   While something is dragged only `live` changes; the edit is written when the button goes up. groundUnder(way): the point of the ground under the pointer, metres */
export function createBore({ city, history, changed, note, cam, groundUnder, streets }) {
  let tube = null; const rough = new WeakMap(); // the tunnel of the map that is chosen, and plans of such tunnels
  let picked = null, point = null, drag = null, live = null, drawn = null, shape = null, tries = 0, next = { r: 3, style: 'arch', texture: null, lamps: true };
  const K = () => city.scale, ground = (x, z) => city.ground(x * K(), z * K()) / K(), now = () => { const o = edits.get(picked); return o ? modern(o) : null; }, current = () => live || now(), list = () => [...edits.values()].filter(q => q.kind == 'tunnel');
  const world = (x, y, z) => V(x, y, z).multiplyScalar(K()), pixel = v => { const p = v.clone().project(cam); return p.z > 1 || p.z < -1 ? null : { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; }, off = (at, v) => { const p = pixel(v); return p ? hypot(p.x - at.x, p.y - at.y) : 1e9; };
  /* heights of the ground are kept in the points that lie on it, for the workers that see only one tile */
  function settled(o) { const points = o.points.map(p => ({ ...p, x: cm(p.x), z: cm(p.z), y: p.y == null ? null : cm(p.y), r: cm(p.r), h: p.h == null ? null : cm(p.h), g: cm(ground(p.x, p.z)) })), a = points[0], b = points.at(-1); return { ...o, x: cm((a.x + b.x) / 2), z: cm((a.z + b.z) / 2), points }; }
  function write(name, id, o) { if (o) { o = settled(o); checkTunnel(o); } const l = streets().threaded(id, o); live = null; if (l.length) return streets().write(name, l, null, new Map([[id, o]])); history.begin(name); city.setObjects([...[...edits.values()].filter(q => q.id != id), ...(o ? [o] : [])]); live = null; changed(); }
  const onGround = o => ({ ...o, points: o.points.map(p => p.y == null ? { ...p, g: ground(p.x, p.z) } : p) }), lengthOf = P => P.reduce((s, p, i) => i ? s + hypot(p.x - P[i - 1].x, p.z - P[i - 1].z) : 0, 0), fits = P => lengthOf(P) >= SHORTEST && P.every((p, i) => !i || hypot(p.x - P[i - 1].x, p.z - P[i - 1].z) > .8);
  /* the surveyed plan and the mesh of what is shown now, or null when the city around it is not loaded */
  function shapeNow() { const o = current(); if (!o) return shape = null; if (shape?.o == o && (shape.q || ++tries % 20)) return shape.q ? shape : null; const r = city.previewTunnel(o); shape = { o, q: r?.q, geometry: r?.geometry }; return r ? shape : null; }
  /* the way from p along d out of the building that p stands in */
  function leave(p, d) { let last = 0; for (let s = 0; s <= FAR && s - last <= OUT; s += .25) if (city.house(p[0] + d[0] * s, p[1] + d[1] * s)) last = s; return last ? [p[0] + d[0] * (last + OUT), p[1] + d[1] * (last + OUT)] : p; }
  function outside(P) { const l = P.map(p => ({ ...p })), end = (i, j) => { const a = l[i], b = l[j], L = hypot(a.x - b.x, a.z - b.z); if (L < .5) return; const [x, z] = leave([a.x, a.z], [(a.x - b.x) / L, (a.z - b.z) / L]); a.x = x; a.z = z; }; end(0, 1); end(l.length - 1, l.length - 2); return l; }
  /* both ends of a passage square to the wall under the pointer, or null */
  function through(p) {
    if (!p?.above) return null; let b = null; for (let i = 0; i < 8 && !b; i++) b = city.house(p.x + cos(i * PI / 4) * .4, p.z + sin(i * PI / 4) * .4); if (!b) return null; const k = K(); let d = .6, n = null;
    for (const r of b.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const ax = r[j] / k, az = r[j + 1] / k, dx = r[i] / k - ax, dz = r[i + 1] / k - az, L = hypot(dx, dz) || 1, t = max(0, min(1, ((p.x - ax) * dx + (p.z - az) * dz) / L / L)), e = hypot(p.x - ax - dx * t, p.z - az - dz * t); if (e < d) { d = e; n = [-dz / L, dx / L]; } }
    if (!n) return null; if (!city.house(p.x + n[0], p.z + n[1])) n = [-n[0], -n[1]]; const end = leave([p.x + n[0], p.z + n[1]], n); return hypot(end[0] - p.x, end[1] - p.z) < 2 ? null : [[p.x - n[0] * OUT, p.z - n[1] * OUT], end];
  }
  /* the points of a new tunnel: both ends on the ground, the ones between them on the line from end to end, so that a hill is bored through */
  function laid(P) { const L = lengthOf(P) || 1, y0 = ground(P[0].x, P[0].z), y1 = ground(P.at(-1).x, P.at(-1).z); let s = 0; return P.map((p, i) => { if (i) s += hypot(p.x - P[i - 1].x, p.z - P[i - 1].z); return { r: next.r, h: null, ...p, y: i && i < P.length - 1 ? min(y0 + (y1 - y0) * s / L, ground(p.x, p.z)) : null }; }); }
  const fresh = (P, id) => settled({ id, kind: 'tunnel', style: next.style, texture: next.texture, lamps: next.lamps, ...(next.ends && { ends: next.ends }), points: laid(outside(P)) });
  function tell(o) { const q = survey(planOf(o), ground, city.house); if (q.house.includes(1)) return note('Powstał przejazd przez budynek. Klik w punkt pokazuje strzałki i promień.'); if (!q.cover.includes(1)) note('Nad tunelem jest za mało ziemi, więc powstał otwarty wykop. Użyj „Schowaj pod ziemię” albo obniż punkty w przekroju na dole.'); }
  /* `width`: metres that a street needs on both sides of the middle; the tunnel gets wide enough for it */
  const roomy = (o, width) => ({ ...o, points: o.points.map((p, i) => { const S = styleOf(p.style || o.style), r = min(LIMITS.r[1], max(p.r, (width + .4) / (S.foot || 1))); return r - p.r < .01 ? p : { ...p, r: cm(r), h: cm(max(3.5, p.h ?? p.r * S.tall)) }; }) });
  function dig(P) { P = P.map(p => Array.isArray(p) ? { x: p[0], z: p[1] } : p); const id = 'u:' + newId(), o = P.length > 1 && fresh(P, id); if (!o || !fits(o.points)) { note(`Tunel musi mieć co najmniej ${SHORTEST} m.`); return null; } picked = id; point = null; drawn = null; write('Tunel', id, o); tell(o); return id; }
  function finish() { const P = drawn; drawn = null; if (!P) return null; if (P.length < 2) { note('Tunel musi mieć co najmniej dwa punkty.'); return null; } return dig(P); }

  /* the tunnel with the points between its ends lowered until the ground covers it */
  function sunk(o) {
    let P = o.points.map(p => ({ ...p })), q = planOf(o); const deep = max(...q.H) + ROOF + .4, low = (a, b) => { let y = 1e9; for (let u = a; u <= b; u += 1) for (const v of [-1, 0, 1]) y = min(y, ground(...place(q, u, v * widthAt(q, u)))); return y - deep; };
    const run = min(q.L * .4, deep / .13), u0 = run, u1 = q.L - run, at = (u, y, i) => { const [x, z] = place(q, u, 0), { mode, style } = P[i]; return { x, z, y, r: widthAt(q, u), h: P[i].h, ...(mode && { mode }), ...(style && { style }) }; };
    if (P.length == 2) { const y0 = low(u0, u0), y1 = low(u1, u1), line = u => y0 + (y1 - y0) * (u - u0) / (u1 - u0); let over = 0; for (let u = u0; u <= u1; u++) over = max(over, line(u) - low(u, u)); P = [P[0], at(run, line(u0) - over, 0), at(q.L - run, line(u1) - over, 0), P[1]]; }
    else {
      const l = P.map((p, i) => ({ p, u: q.U[i] })); for (const u of [u0, u1]) if (!l.some(o => abs(o.u - u) < 6)) { const i = l.findIndex(o => o.u > u), p = at(u, 0, P.indexOf(l[i - 1].p) < 0 ? 0 : P.indexOf(l[i - 1].p)); p.y = 1e3; l.splice(i, 0, { p, u }); }
      const deepAt = (o, i) => min(o.p.y == 1e3 ? 1e3 : heightOf(o.p), low(max(u0 - 6, (l[i - 1].u + o.u) / 2), min(u1 + 6, (o.u + l[i + 1].u) / 2))), n = l.length - 1, inner = o => o.u > u0 - 6 && o.u < u1 + 6, Y = l.map((o, i) => i && i < n && inner(o) ? deepAt(o, i) : null), a = Y.findIndex(y => y != null), b = Y.findLastIndex(y => y != null), slope = (i, e, k) => mix(heightOf(l[e].p), Y[k], abs(l[i].u - l[e].u) / abs(l[k].u - l[e].u));
      P = l.map(({ p }, i) => !i || i == n ? p : { ...p, y: Y[i] ?? (i < a ? slope(i, 0, a) : slope(i, n, b)) });
    }
    return { ...o, points: P };
  }

  /* ---- what can be caught ---- */
  const spotOf = i => { const s = shapeNow(), o = current(), p = o.points[i]; return world(p.x, s ? floorAt(s.q, s.q.U[i], 0, ground) : heightOf(p), p.z); };
  /* handles of the chosen point: the ways to the side and up, half of the width and height there */
  function handles() { const s = point != null && shapeNow(); if (!s) return null; const { q } = s, u = q.U[point], k = min(q.n, round(u / STEP)), side = V(q.RX[k], 0, q.RZ[k]).normalize(), at = spotOf(point), w = widthAt(q, u), h = tallAt(q, u); return { at, side, w, h, r: at.clone().addScaledVector(side, w * K()).add(V(0, h * .4 * K(), 0)), top: at.clone().add(V(0, h * K(), 0)) }; }
  /* grips in front of the fronts: e: which end, u: metres along, way: out of the tunnel */
  function fronts() { const s = current() && shapeNow(); if (!s) return []; const { q } = s, k = K(); return [0, 1].flatMap(e => { const j = frontOf(q, e), p = e ? q.points.length - 2 : 0; if (j < 0 || q.modes[p] == 'open') return []; const d = e ? 1 : -1, way = V(q.AX[j] * d, 0, q.AZ[j] * d), u = min(q.L, j * STEP); return [{ e, u, way, at: world(q.X[j], floorAt(q, u, 0, ground) + q.H[j] * .55, q.Z[j]).addScaledVector(way, k) }]; }); }
  /* metres from an end to the front that stays at the slope */
  function atSlope(o, e) { const mouths = [...(o.mouths || [null, null])]; mouths[e] = -1; const q = survey(planOf({ ...o, mouths }), ground, city.house), k = frontOf(q, e); return k < 0 ? 0 : e ? q.L - min(q.L, k * STEP) : k * STEP; }
  const withMouth = (o, e, m) => { const mouths = [...(o.mouths || [null, null])]; mouths[e] = m; return { ...o, mouths }; };
  /* an end that is pulled away from a steep hill over flat ground takes the front along, unless somebody has decided where the front stands */
  function following(o, e) {
    if (o.mouths?.[e] != null || o.points.at(-e).pt) return o; const q = survey(planOf(o), ground, city.house), j = frontOf(q, e), n = e ? q.n - j : j; if (j < 0 || n < 3) return o;
    for (let i = 0; i < max(1, n - 4); i++) { const k = e ? q.n - i : i; if (abs(ground(q.X[k], q.Z[k]) - q.Y[k]) > .35) return o; } return withMouth(o, e, 0);
  }
  const middle = () => { const o = current(), n = o.points.length; return world(o.points.reduce((s, p) => s + p.x, 0) / n, o.points.reduce((s, p) => s + heightOf(p), 0) / n, o.points.reduce((s, p) => s + p.z, 0) / n); };
  /* the arrows of a whole tunnel stand over the ground, so that they do not cover its line */
  const above = () => { const m = middle(), k = K(), p = current().points[0]; m.y = max(m.y + 2 * p.r * k, city.ground(m.x, m.z)) + 2 * k; return m; };
  function dotAt(at) { const o = current(); let best = null, d = DOT; o?.points.forEach((_, i) => { const e = off(at, spotOf(i)); if (e < d) { d = e; best = i; } }); return best; }
  const gripAt = at => { const h = handles(); return !h ? null : off(at, h.r) < DOT ? 'r' : off(at, h.top) < DOT ? 'h' : null; };
  /* the place on the line of the chosen tunnel under the pointer: metres from its start */
  function lineUnder(at, room = LINE) { const s = shapeNow(); if (!s) return null; const { q } = s; let best = null, d = room, a = null; for (let k = 0; k <= q.n; k += 2) { const b = pixel(world(q.X[k], q.Y[k], q.Z[k])); if (a && b) { const dx = b.x - a.x, dy = b.y - a.y, t = max(0, min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1))), e = hypot(at.x - a.x - dx * t, at.y - a.y - dy * t); if (e < d) { d = e; best = min(q.L, (k - 2 + 2 * t) * STEP); } } a = b; } return best; }
  /* the tunnel under the pointer, also through the ground */
  function bodyAt(at, more = null, l = list()) { let best = null, far = 1e9; for (const o of l) { const q = o.q ? tubePlan(o.q) : plans.get(o.id) || planOf(o); for (let k = 0; k <= q.n; k += 3) { const c = world(q.X[k], q.Y[k] + q.H[k] / 2, q.Z[k]), p = pixel(c); if (!p) continue; const l = c.distanceTo(cam.position), r = max(12, q.W[k] * K() / l * innerHeight / 2 / Math.tan(cam.fov * PI / 360)); if (l < far && hypot(p.x - at.x, p.y - at.y) < min(r, 400)) { far = l; best = o.id; if (more) Object.assign(more, { q, k }); } } } return best; }

  const tubePlan = q => { let r = rough.get(q); if (!r) rough.set(q, r = planOf({ id: q.id, style: 'box', points: q.points.map(p => ({ x: p.x, z: p.z, y: p.y, r: max(1.5, q.sections[0].strips.reduce((n, k) => n + k.width, 0) / 2 + 1), h: 4.9, corner: true })) })); return r; };
  /* the tunnel of the map under the pointer */
  const tubeAt = at => bodyAt(at, null, streets().tubes().map(q => ({ id: q.id, q })));
  /* o with one more point u metres along, and the number of that point */
  function withPoint(o, u) { const q = planOf(o), n = q.partAt(u), [x, z] = place(q, u, 0), { mode, style } = o.points[n], p = { x, z, y: lineAt(q, u), r: widthAt(q, u), h: null, ...(mode && { mode }), ...(style && { style }) }; return [{ ...o, points: [...o.points.slice(0, n + 1), p, ...o.points.slice(n + 1)] }, n + 1, p]; }

  /* ---- dragging ---- */
  const change = (i, f) => { live = onGround({ ...drag.base, points: drag.base.points.map((p, k) => k == i ? { ...p, ...f } : p) }); };
  function start(kind, at, more = {}) { drag = { kind, x: at.x, y: at.y, base: now(), moved: false, ...more }; }
  const AXES = { x: V(1, 0, 0), y: V(0, 0, -1), z: V(0, 1, 0) };
  function reading(way, d) { const from = cam.position; if (d.axis == 'plane') { const p = onPlane(from, way, d.at, V(0, 1, 0)); return p; } if (d.axis == 'turnZ') { const p = onPlane(from, way, d.at, V(0, 1, 0)); return p && atan2(p.z - d.at.z, p.x - d.at.x); } return alongLine(from, way, d.at, AXES[d.axis]); }
  const api = {
    get picked() { return now(); }, get current() { return current(); }, get point() { return current()?.points[point] ? point : null; }, get drag() { return drag; }, get drawing() { return drawn; }, get next() { return next; }, get shape() { return shapeNow(); }, ground, roomy, settled, sunk, handles, fronts, spotOf, middle, finish, dig, through,
    stale() { shape = null; if (picked && !edits.has(picked)) picked = point = null; if (point != null && !now()?.points[point]) point = null; },
    pick(id, i = null) { picked = edits.get(id)?.kind == 'tunnel' ? id : null; point = i; drawn = tube = null; }, get tube() { return tube && !edits.has(tube) ? tube : null; }, pickPoint(i) { point = i; },
    gizmoAt: () => current() ? point != null && current().points[point] ? spotOf(point) : above() : null,
    /* grip: the arrow under the pointer, or null */
    under(at, grip) { if (!current()) return null; const g = gripAt(at); if (g) return { grip: g }; const i = dotAt(at); if (i != null && (i != point || !grip)) return { dot: i }; const f = fronts().find(f => off(at, f.at) < DOT); if (f) return { front: f }; const u = lineUnder(at); if (grip && (grip != 'plane' || u == null)) return { axis: grip }; return u == null ? null : { line: u }; },
    /* p: point of the map under the pointer, grip: the arrow under it; true when a new tunnel was finished */
    down(way, at, tool, p, grip) {
      if (tool == 'dig') { if (!drawn) { const l = through(p); if (l) return !!dig(l); } const last = drawn?.at(-1); if (last && off(at, world(last.x, ground(last.x, last.z), last.z)) < DOT) return !!finish(); if (p) (drawn ||= []).push({ x: p.x, z: p.z }); return false; }
      const h = api.under(at, grip); if (h?.grip) return start(h.grip, at, { i: point, h: handles() }); if (h?.dot != null) { point = h.dot; return start('dot', at, { i: h.dot, at: spotOf(h.dot) }); } if (h?.front) return start('front', at, { ...h.front, m: h.front.e ? shapeNow().q.L - h.front.u : h.front.u, rest: atSlope(now(), h.front.e) }); if (h?.axis) { const d = { axis: h.axis, at: api.gizmoAt() }; return start('axis', at, { i: point, ...d, from: reading(way, d) }); }
      const hit = bodyAt(at); if (h?.line != null && hit == picked) return start('line', at, { u: h.line }); if (hit != picked || !hit) picked = hit; point = null; tube = hit ? null : tubeAt(at);
    },
    /* a point pulled up or down in the profile */
    beginRaise(i, at) { point = i; start('raise', at, { i }); }, raise(y) { if (!drag) return; drag.moved = true; change(drag.i, { y }); },
    to(way, at, { snap = false } = {}) {
      if (!drag || drag.kind == 'raise') return; if (!drag.moved && hypot(at.x - drag.x, at.y - drag.y) < 4) return; const { kind, i, base } = drag, k = K(), step = v => snap ? round(v / SNAP) * SNAP : v;
      if (kind == 'line') { const [o, i, p] = withPoint(base, drag.u); drag = { ...drag, kind: 'dot', i, at: world(p.x, p.y, p.z), base: o }; point = i; return api.to(way, at, { snap }); }
      drag.moved = true;
      if (kind == 'dot') { const p = base.points[i]; if (p.y == null) { const g = groundUnder(way); if (g) { change(i, { x: step(g.x), z: step(g.z) }); if (!i || i == base.points.length - 1) live = following(live, i ? 1 : 0); } } else { const g = onPlane(cam.position, way, drag.at, V(0, 1, 0), 3e3); if (g) change(i, { x: step(g.x / k), z: step(g.z / k) }); } return; }
      if (kind == 'front') { const t = alongLine(cam.position, way, drag.at, drag.way); if (t == null) return; const { e, way: w } = drag, m = step(drag.m - t / k), end = e ? base.points.length - 1 : 0; if (m >= 0) live = withMouth(base, e, m > drag.rest - .3 ? -1 : cm(m)); else { change(end, { x: base.points[end].x - w.x * m, z: base.points[end].z - w.z * m }); live = withMouth(live, e, 0); } return; }
      if (kind == 'r' || kind == 'h') { const { h } = drag, t = alongLine(cam.position, way, kind == 'r' ? h.r : h.top, kind == 'r' ? h.side : AXES.z); if (t != null) change(i, kind == 'r' ? { r: clamp(step(h.w + t / k), LIMITS.r) } : { h: clamp(step(h.h + t / k), LIMITS.h) }); return; }
      const v = reading(way, drag); if (v == null || drag.from == null) return; if (drag.axis == 'turnZ') { let a = v - drag.from; if (snap) a = round(a / PI * 12) * PI / 12; const c = drag.at, X = c.x / k, Z = c.z / k; live = { ...base, points: base.points.map(p => ({ ...p, x: X + (p.x - X) * cos(a) - (p.z - Z) * sin(a), z: Z + (p.x - X) * sin(a) + (p.z - Z) * cos(a) })) }; live = onGround(live); return; }
      const d = drag.axis == 'plane' ? v.clone().sub(drag.from).divideScalar(k) : AXES[drag.axis].clone().multiplyScalar(step((v - drag.from) / k)); if (drag.axis == 'plane') d.set(step(d.x), 0, step(d.z)); const go = p => ({ ...p, x: p.x + d.x, z: p.z + d.z, y: d.y ? heightOf(p) + d.y : p.y }); live = onGround({ ...base, points: base.points.map((p, n) => i == null || n == i ? go(p) : p) });
    },
    up() { const d = drag; drag = null; if (!d?.moved || !live) { live = null; if (d?.kind == 'line') api.insert(d.u); return; } if (!fits(live.points)) { api.revert(); return note('Punkty tunelu leżą za blisko siebie.'); } write({ r: 'Promień tunelu', h: 'Wysokość tunelu', axis: d.i == null ? 'Przesunięcie tunelu' : 'Przesunięcie punktu', raise: 'Wysokość nawierzchni', front: 'Wysunięcie wlotu' }[d.kind] || 'Przesunięcie punktu', picked, live); },
    revert() { live = null; shape = null; if (point != null && !now()?.points[point]) point = null; shapeNow(); },
    /* false when there was nothing to give up */
    cancel() { if (drag) { drag = null; api.revert(); return true; } if (drawn) { drawn = null; return true; } if (point != null) { point = null; return true; } const had = !!picked; picked = null; return had; }, back() { if (drawn?.length > 1) drawn.pop(); else drawn = null; },
    /* a change of the chosen point, or of all points when none is chosen; `end` names what belongs to the part behind the point */
    set(f, name = 'Zmiana tunelu') { for (const k in LIMITS) if (f[k] != null) f = { ...f, [k]: clamp(f[k], LIMITS[k]) }; const o = now(); if (!o) { if ('r' in f) next = { ...next, r: f.r }; return; } write(name, o.id, { ...o, points: o.points.map((p, i) => point == null || i == point ? { ...p, ...f } : p) }); },
    setPart(f, name = 'Zmiana odcinka') { const o = now(); if (!o) return; const n = point == null ? null : min(point, o.points.length - 2); write(name, o.id, { ...o, points: o.points.map((p, i) => n == null || i == n ? { ...p, ...f } : p) }); },
    /* the part or the mouth of a tunnel that a style dropped here would change; mouth: for a style of mouths */
    aimAt(at, mouth) { const m = {}, id = bodyAt(at, m); if (!id) return null; const { q } = m; let k = m.k, d = 1e9; for (let i = 0; i <= q.n; i += 2) { const p = pixel(world(q.X[i], q.Y[i] + q.H[i] / 2, q.Z[i])), e = p ? hypot(p.x - at.x, p.y - at.y) : 1e9; if (e < d) { d = e; k = i; } } const u = min(q.L, k * STEP); return { id, q, ...(mouth ? { end: u < q.L / 2 ? 0 : 1 } : { part: q.partAt(u) }) }; },
    dress({ id, part, end }, key) { const o = modern(edits.get(id)); picked = id; point = null; if (end != null) { const ends = [...(o.ends || [null, null])]; ends[end] = key; write('Zakończenie tunelu', id, { ...o, ends }); } else if (o.points.length == 2) write('Styl tunelu', id, { ...o, style: key, points: o.points.map(({ style, ...p }) => p) }); else write('Styl odcinka', id, { ...o, points: o.points.map((p, i) => i == part ? { ...p, style: key } : p) }); },
    restyle() { shape = null; },
    setAll(f, name = 'Zmiana tunelu') { next = { ...next, ...f }; const o = now(); if (o) write(name, o.id, { ...o, ...f, ...('style' in f && { points: o.points.map(({ style, ...p }) => p) }) }); },
    /* of the part behind the chosen point, or of the whole tunnel */
    setStyle(style) { if (now() && point != null) api.setPart({ style }, 'Styl odcinka'); else api.setAll({ style }, 'Styl tunelu'); },
    /* of the chosen end, or of both; null = as the style of the tunnel wants */
    setEnd(key) { const o = now(), n = o?.points.length, l = [...((o || next).ends || [null, null])]; if (o && point > 0 && point < n - 1) return; for (const i of [0, 1]) if (!o || point == null || i == (point ? 1 : 0)) l[i] = key; api.setAll({ ends: l.some(Boolean) ? l : null }, 'Zakończenie tunelu'); },
    pulled() { const { e, rest, base } = drag, o = current(), m = o.mouths?.[e] ?? -1, a = o.points.at(-e), b = base.points.at(-e); return m < 0 ? 'Wlot przy zboczu' : `Wlot ${number(max(0, rest + hypot(a.x - b.x, a.z - b.z) - m))} m od zbocza`; },
    /* where the front of an end stands: 'slope', 'end' or metres from the end of the line */
    mouthAt(e) { const m = now()?.mouths?.[e]; return m == null || m < 0 ? 'slope' : m || 'end'; },
    setMouth(v) { let o = now(); if (!o) return; const n = o.points.length - 1; for (const e of [0, 1]) if (point == null || point == (e ? n : 0)) o = withMouth(o, e, v == 'end' ? 0 : -1); write('Miejsce wlotu', o.id, o); },
    insert(u) { const o = now(); if (!o) return; const [q, i] = withPoint(o, u); if (!fits(q.points)) return note('Punkty tunelu leżałyby za blisko siebie.'); point = i; write('Nowy punkt', o.id, q); }, lineSpot(u) { const { q } = shapeNow(), [x, z] = place(q, u, 0); return world(x, floorAt(q, u, 0, ground), z); },
    addPoint() { const o = now(); if (!o) return; const q = planOf(o), n = min(point ?? 0, o.points.length - 2); api.insert((q.U[n] + q.U[n + 1]) / 2); },
    /* lowers the points between the ends until the ground covers the tunnel */
    sink() {
      const o = now(); if (!o) return; const made = sunk(o); write('Schowanie pod ziemię', o.id, made); const m = api.measure(made); if (m.slope > STEEP) note(`Tunel jest krótki, więc zjazd ma ${round(m.slope)}%. Odsuń końce, żeby był łagodniejszy.`);
    },
    remove(id = picked) { const o = edits.get(id); if (!o) return; if (id == picked && point != null && o.points?.length > 2) { const i = point; if (i && i < o.points.length - 1 && streets().ties(id, o.points[i].pt)) return note('W tym punkcie droga wjeżdża do tunelu albo łączy się z następną, więc zostaje. Możesz go przesunąć.'); point = null; const P = o.points.filter((_, k) => k != i), { pt } = o.points[i]; if (pt && (!i || i == P.length)) { const e = i ? P.length - 1 : 0; P[e] = { ...P[e], pt }; } return write('Usunięcie punktu', id, { ...o, points: P }); } if (id == picked) picked = point = null; write('Usunięcie tunelu', id, null); },
    removeAll(id = picked) { point = null; api.remove(id); },
    /* points lying on the ground move with it when it was just shaped; joins the step of the history that is already open */
    follow() { const moved = []; for (const o of [...edits.values()]) { if (o.kind != 'tunnel') continue; const q = settled(modern(o)); if (modern(o).points.every((p, i) => p.y != null || abs((p.g ?? 0) - q.points[i].g) < .05)) continue; moved.push([o.id, q]); } if (moved.length) streets().rethread(moved); shape = null; },
    /* length, length under the ground and in buildings, steepest slope in per cent */
    measure(o) { let q = plans.get(o.id); if (!q?.cover || modern(q.o) != modern(o)) q = survey(planOf(o), ground, city.house); const sum = l => l.reduce((s, v) => s + v, 0) * STEP; let slope = 0; for (let k = 2; k <= q.n; k++) slope = max(slope, abs(floorAt(q, min(q.L, k * STEP), 0, ground) - floorAt(q, (k - 2) * STEP, 0, ground)) / 2 / STEP * 100); return { L: q.L, under: sum(q.cover), house: sum(q.house), slope }; },
    /* closed loops to draw, in units of the scene; p: where the pointer is */
    marks(p, at, tool, aim = null) {
      const loops = [], k = K(), dot = (x, y, z) => [x * k, y * k, z * k], there = l => [...l, ...l.slice(1, -1).reverse()].flat(), around = (q, u) => sectionAt(q, u, sharesAt(q, u, u)).flatMap(([v, h]) => { const [x, z] = place(q, u, v); return dot(x, lineAt(q, u) + h, z); }), strip = (q, lift = .25) => { const l = [], n = max(2, min(90, round(q.L / 2))); for (const s of [-1, 1]) for (let i = 0; i <= n; i++) { const u = q.L * (s < 0 ? i : n - i) / n, [x, z] = place(q, u, s * widthAt(q, u)); l.push(...dot(x, ground(x, z) + lift, z)); } loops.push(l); };
      if (aim) { const { q } = aim, [a, b] = aim.end == null ? [q.U[aim.part], q.U[aim.part + 1]] : aim.end ? [max(0, q.L - 1), q.L] : [0, min(q.L, 1)], n = max(1, ceil((b - a) / 3)); for (let i = 0; i <= n; i++) loops.push(around(q, a + (b - a) * i / n)); return loops; }
      if (tool == 'dig') { if (drawn) { const l = [...drawn, ...(p && hypot(p.x - drawn.at(-1).x, p.z - drawn.at(-1).z) > 1 ? [{ x: p.x, z: p.z }] : [])]; if (l.length > 1) strip(planOf(fresh(l, 'new'))); } else { const l = through(p); if (l) strip(planOf(fresh(l.map(([x, z]) => ({ x, z })), 'new'))); } return loops; }
      const s = shapeNow(); if (s) { const { q } = s, l = [], n = max(1, ceil(q.n / 160)); for (let i = 0; i <= q.n; i += n) l.push(dot(q.X[i], floorAt(q, min(q.L, i * STEP), 0, ground) + .06, q.Z[i])); if (l.length > 1) loops.push(there(l)); const h = handles(); if (h) { const u = q.U[point], c = h.at; loops.push(sectionAt(q, u, sharesAt(q, u, u)).flatMap(([v, y]) => [c.x + h.side.x * v * k, c.y + y * k, c.z + h.side.z * v * k])); } }
      if (tube && streets().tube(tube) && !edits.has(tube)) strip(tubePlan(streets().tube(tube))); const id = !drag && at && bodyAt(at); if (!id && !drag && at) { const t = tubeAt(at); if (t && t != tube) strip(tubePlan(streets().tube(t))); } if (id && id != picked) strip(plans.get(id) || planOf(edits.get(id))); return loops;
    },
  }; return api;
}
