import * as THREE from 'three';
import { onPlane } from './gizmo.js';
import { settle } from '../world.js';
import { wound, area, faultOf, roofFor, facesAfter } from './footprint.js';
import { number, parseNumber } from './names.js';
const { hypot, abs, atan2, cos, sin, max, min, round, PI, tan } = Math, NEAR = 10, GRAB = 11, AROUND = 70, LONGEST = 500, cm = v => round(v * 100) / 100, UP = new THREE.Vector3(0, 1, 0); // NEAR, GRAB: pixels
export const STOREY = 3.2, SHAPES = { box: 'prostokąt', free: 'dowolny', round: 'okrągły' };

/* Drawing of new buildings and courtyards (tool `build`), changing the outline of a building (tool `edges`).
   groundUnder(way): point of the ground in metres; done(id): a building was added */
export function createBuilder({ city, cam, objects, history, note, groundUnder, done, refresh }) {
  const next = { shape: 'box', floors: 3, height: 10.2, wall: 'plaster', roof: 'flat', cover: 'felt', texture: null };
  let pts = [], aim = null, typed = '', yard = null, corner = null, drag = null, fresh = null, shown = null, place = null, around = null;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), ground = (x, z) => city.ground(x * city.scale, z * city.scale) / city.scale, pixel = p => { const q = p.clone().project(cam); return q.z > 1 ? [-1e5, -1e5] : [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; };
  /* metres that a number of pixels covers there */
  const reach = (x, y, z, px) => V(x, y, z).multiplyScalar(city.scale).distanceTo(cam.position) / city.scale * 2 * tan(cam.fov * PI / 360) / innerHeight * px;

  /* ---- where the pointer sticks: corners and walls of other buildings, right angles ---- */
  function neighbours(p, but) {
    if (around && around.but == but && hypot(around.x - p.x, around.z - p.z) < 15 && performance.now() - around.at < 2000) return around.rings; const rings = [], keys = new Set(); for (const u of [-AROUND, AROUND]) for (const v of [-AROUND, AROUND]) keys.add(Math.floor((p.x + u + 9000) / 500) + '_' + Math.floor((p.z + v + 9000) / 500));
    for (const k of keys) for (const o of objects.list(k) || []) if (o.kind == 'building' && o.id != but && abs(o.x - p.x) < AROUND + 60 && abs(o.z - p.z) < AROUND + 60 && objects.shown(o)) rings.push(...settle(o.q).outline); around = { x: p.x, z: p.z, but, rings, at: performance.now() }; return rings;
  }
  const project = (l, p) => { const c = cos(l.a), s = sin(l.a), t = (p.x - l.x) * c + (p.z - l.z) * s; return { x: l.x + c * t, z: l.z + s * t }; }, away = (l, p) => { const q = project(l, p); return hypot(q.x - p.x, q.z - p.z); };
  const meet = (l, m) => { const d = sin(m.a - l.a); if (abs(d) < .05) return null; const t = ((m.x - l.x) * sin(m.a) - (m.z - l.z) * cos(m.a)) / d; return { x: l.x + cos(l.a) * t, z: l.z + sin(l.a) * t }; };
  /* lines: [{ x, z, a, main }]; the point goes to a corner nearby, else to one or two of the lines */
  function stick(p, lines, r, but) {
    let best = null, d = r; const walls = []; for (const q of neighbours(p, but)) for (let i = 0; i < q.length; i += 2) { const e = hypot(q[i] - p.x, q[i + 1] - p.z); if (e < d) { d = e; best = { x: q[i], z: q[i + 1], stuck: true }; } const j = (i + 2) % q.length, w = { x: q[i], z: q[i + 1], a: atan2(q[j + 1] - q[i + 1], q[j] - q[i]) }, L = hypot(q[j] - q[i], q[j + 1] - q[i + 1]), t = (p.x - w.x) * cos(w.a) + (p.z - w.z) * sin(w.a); if (t > -r && t < L + r && away(w, p) < r) walls.push(w); }
    if (best) return best; const l = [...lines.filter(l => away(l, p) < r * (l.main ? 1.6 : 1)), ...walls].sort((a, b) => !!b.main - !!a.main || away(a, p) - away(b, p)); if (!l.length) return p; for (const m of l.slice(1)) { const q = meet(l[0], m); if (q && hypot(q.x - p.x, q.z - p.z) < r * 2) return { ...q, stuck: true }; } return { ...project(l[0], p), stuck: true };
  }
  /* the direction of the nearest wall or street, for the first edge */
  function leading(p) { let a = null, d = 40; for (const q of neighbours(p, null)) for (let i = 0; i < q.length; i += 2) { const j = (i + 2) % q.length, dx = q[j] - q[i], dz = q[j + 1] - q[i + 1], t = min(1, max(0, ((p.x - q[i]) * dx + (p.z - q[i + 1]) * dz) / (dx * dx + dz * dz || 1))), e = hypot(q[i] + dx * t - p.x, q[i + 1] + dz * t - p.z); if (e < d) { d = e; a = atan2(dz, dx); } } if (a != null) return a; const s = city.road(p.x * city.scale, p.z * city.scale, 4), K = city.scale; return s && s.d < 60 * K ? PI / 2 - s.yaw : 0; }
  const rays = (p, a, main) => [0, 1, 2, 3].map(i => ({ x: p.x, z: p.z, a: a + i * PI / 4, main: main && !(i & 1) }));

  /* ---- drawing ---- */
  /* where the clicks fall: the ground, or the roof into which a courtyard is cut */
  const floorAt = p => { const o = yard && objects.get(yard); return o ? level(o) : ground(p.x, p.z) + .2; };
  const last = () => pts.at(-1), shape = () => next.shape, across = p => { const [a, b] = pts, L = hypot(b.x - a.x, b.z - a.z) || 1; return ((p.x - a.x) * -(b.z - a.z) + (p.z - a.z) * (b.x - a.x)) / L; };
  function aimAt(way, { free = false, snap = false } = {}) {
    const o = yard && objects.get(yard), g = o ? flat(way, level(o)) : groundUnder(way); if (!g) return aim = null; let p = { x: g.x, z: g.z }; const r = reach(p.x, floorAt(p), p.z, NEAR), n = pts.length, length = typed && parseNumber(typed); if (n > 2 && shape() == 'free' && hypot(p.x - pts[0].x, p.z - pts[0].z) < r * 1.3) return aim = { ...pts[0], closes: true };
    if (!free) { const lines = !n ? [] : shape() == 'free' ? [...rays(last(), n > 1 ? atan2(last().z - pts[n - 2].z, last().x - pts[n - 2].x) : place.lead, true), ...(n > 1 ? rays(pts[0], atan2(pts[1].z - pts[0].z, pts[1].x - pts[0].x)).filter((_, i) => !(i & 1)) : [])] : shape() == 'box' && n == 1 ? rays(last(), place.lead, true) : []; p = stick(p, lines, r, null); }
    const along = L => { const a = last(), d = hypot(p.x - a.x, p.z - a.z) || 1; p = { x: a.x + (p.x - a.x) * L / d, z: a.z + (p.z - a.z) * L / d }; };
    if (n && !(shape() == 'box' && n == 2)) { if (length > 0) along(length); else if (snap) along(max(.5, round(hypot(p.x - last().x, p.z - last().z) * 2) / 2)); } else if (n == 2) { let d = across(p); if (length > 0) d = (d < 0 ? -1 : 1) * length; else if (snap) d = round(d * 2) / 2; const [a, b] = pts, L = hypot(b.x - a.x, b.z - a.z) || 1; p = { x: b.x - (b.z - a.z) / L * d, z: b.z + (b.x - a.x) / L * d }; } return aim = p;
  }
  /* the ring that would be made if the next click fell on p */
  function ringTo(p) {
    if (!pts.length) return null; const [a, b] = pts; if (shape() == 'round') { if (!p) return null; const r = hypot(p.x - a.x, p.z - a.z), n = min(48, max(8, round(r * 2.4))), o = []; for (let i = 0; i < n; i++) o.push(a.x + cos(i * 2 * PI / n) * r, a.z + sin(i * 2 * PI / n) * r); return o; }
    if (shape() == 'box' && b && p) return [a.x, a.z, b.x, b.z, p.x, p.z, p.x + a.x - b.x, p.z + a.z - b.z]; return [...pts, ...(p && !p.closes ? [p] : [])].flatMap(q => [q.x, q.z]);
  }
  function finish(ring = ringTo(null)) {
    if (!pts.length) return false; if (shape() != 'free' && ring.length < 6) { note('Kliknij jeszcze jedno miejsce, żeby dokończyć kształt.'); return false; } const r = ring.map(cm), o = yard && objects.get(yard), rings = o ? [...settle(o.q).outline, wound(r, true)] : [wound(r)], fault = faultOf(rings) || (ring.some((v, i) => abs(v - ring[i & 1]) > LONGEST) ? 'Obrys jest za duży.' : null); if (fault) { note(fault); return false; }
    if (o) { const kept = objects.reshape(o, rings, { name: 'Nowy dziedziniec' }); clear(); yard = null; done(o.id, false); note('Dodano dziedziniec.' + (kept ? '' : ' Dach jest teraz płaski, bo spadzisty pasuje tylko do prostokąta.')); return true; }
    const { shape: _, roof, ...look } = next, top = roofFor(rings, roof, { floors: look.floors }) || { ...roofFor(rings, 'flat'), cover: 'felt' }, xs = rings[0].filter((_, i) => !(i & 1)), zs = rings[0].filter((_, i) => i & 1), q = { kind: 'building', outline: rings, ...look, ...top, seed: Math.floor(Math.random() * 997), x: (min(...xs) + max(...xs)) / 2, z: (min(...zs) + max(...zs)) / 2, y: null, rot: 0 }; for (const k in q) if (q[k] == null && k != 'y') delete q[k];
    const [id] = objects.add([q], 'Nowy budynek'); clear(); fresh = { id, until: performance.now() + 2e4 }; done(id, true); note(top.roof != roof ? 'Postawiono budynek z płaskim dachem, bo spadzisty pasuje tylko do kształtu zbliżonego do prostokąta.' : 'Postawiono budynek. Rogi i ściany przesuniesz narzędziem „Obrys”.'); return true;
  }
  function clear() { pts = []; typed = ''; aim = place = null; }
  function click(way, keys) { const p = aimAt(way, keys); if (p) take(p); }
  function take(p) {
    if (p.closes) return finish(); const n = pts.length; if (!n) place = { lead: leading(p) }; if (shape() == 'round' && n || shape() == 'box' && n == 2) return finish(ringTo(p)); if (n && hypot(p.x - last().x, p.z - last().z) < .3) return n > 2 && shape() == 'free' ? finish() : undefined; pts.push({ x: cm(p.x), z: cm(p.z) }); typed = ''; around = null; refresh();
  }

  /* ---- the outline of a building that stands ---- */
  const target = () => { const o = shown && objects.get(shown); return o?.kind == 'building' ? o : null; }, ringsOf = o => drag?.rings || settle(o.q).outline;
  /* the height at which the outline is held: the roof when the camera sees it from above */
  const level = o => { const K = city.scale, b = objects.drawn(o)?.b, foot = b ? b.gd / K : objects.heightOf(o), top = foot + o.q.height; return cam.position.y / K > top + 1 ? top : foot + .2; };
  function under(at) {
    const o = target(); if (!o) return null; const y = level(o) * city.scale, K = city.scale, rings = ringsOf(o); let best = null, d = GRAB; rings.forEach((r, n) => { for (let i = 0; i < r.length; i += 2) { const [u, v] = pixel(V(r[i] * K, y, r[i + 1] * K)), e = hypot(u - at.x, v - at.y); if (e < d) { d = e; best = { ring: n, corner: i / 2 }; } } }); if (best) return best;
    d = GRAB - 3; rings.forEach((r, n) => { for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, a = pixel(V(r[i] * K, y, r[i + 1] * K)), b = pixel(V(r[j] * K, y, r[j + 1] * K)); if (a[0] < -1e4 || b[0] < -1e4) continue; const dx = b[0] - a[0], dz = b[1] - a[1], t = min(1, max(0, ((at.x - a[0]) * dx + (at.y - a[1]) * dz) / (dx * dx + dz * dz || 1))), e = hypot(a[0] + dx * t - at.x, a[1] + dz * t - at.y); if (e < d) { d = e; best = { ring: n, edge: i / 2 }; } } }); return best;
  }
  const flat = (way, y) => { const K = city.scale, q = onPlane(cam.position, way, V(0, y * K, 0), UP, 3e3); return q && { x: q.x / K, z: q.z / K }; }, ends = (r, i) => { const n = r.length, j = (i * 2 + 2) % n; return [i * 2, j]; };
  function down(way, at) {
    const o = target(), h = o && under(at); if (!h) return false; const y = level(o), p = flat(way, y); if (!p) return false; corner = h.corner != null ? { ring: h.ring, i: h.corner } : null; drag = { ...h, o, y, from: p, at, was: settle(o.q).outline, rings: null }; return true;
  }
  function to(way, at, { fine = false, snap = false } = {}) {
    if (!drag || !drag.rings && hypot(at.x - drag.at.x, at.y - drag.at.y) < 4) return; const p = flat(way, drag.y); if (!p) return; const { was, ring, o } = drag, rings = was.map(r => r.slice()), r = rings[ring], old = was[ring], n = old.length, r_ = reach(p.x, drag.y, p.z, NEAR), lineAt = (i, j) => ({ x: old[i], z: old[i + 1], a: atan2(old[j + 1] - old[i + 1], old[j] - old[i]) });
    if (drag.corner != null) { const i = drag.corner * 2, a = (i + n - 2) % n, b = (i + 2) % n, la = lineAt(a, i), lb = lineAt(b, i); let q = fine ? p : stick(p, [la, lb, { ...la, a: la.a + PI / 2 }, { ...lb, a: lb.a + PI / 2 }], r_, o.id); if (snap) q = { x: round(q.x * 2) / 2, z: round(q.z * 2) / 2 }; r[i] = cm(q.x); r[i + 1] = cm(q.z); }
    else { /* the wall stays parallel, its ends slide along the walls next to it */
      const [i, j] = ends(old, drag.edge), l = lineAt(i, j), nx = -sin(l.a), nz = cos(l.a); let d = (p.x - drag.from.x) * nx + (p.z - drag.from.z) * nz; if (snap) d = round(d * 2) / 2; else if (!fine) { const mid = { x: (old[i] + old[j]) / 2 + nx * d, z: (old[i + 1] + old[j + 1]) / 2 + nz * d }; for (const q of neighbours(mid, o.id)) for (let k = 0; k < q.length; k += 2) { const m = (k + 2) % q.length, a = atan2(q[m + 1] - q[k + 1], q[m] - q[k]), e = (q[k] - mid.x) * nx + (q[k + 1] - mid.z) * nz; if (abs(sin(a - l.a)) < .02 && abs(e) < r_ && hypot(q[k] - mid.x, q[k + 1] - mid.z) < 60) { d += e; mid.x += nx * e; mid.z += nz * e; } } }
      const moved = { x: l.x + nx * d, z: l.z + nz * d, a: l.a }; for (const [k, beside] of [[i, lineAt((i + n - 2) % n, i)], [j, lineAt((j + 2) % n, j)]]) { const q = abs(sin(beside.a - l.a)) > .25 && meet(moved, beside) || { x: old[k] + nx * d, z: old[k + 1] + nz * d }; r[k] = cm(q.x); r[k + 1] = cm(q.z); } drag.by = d;
    } drag.rings = rings; drag.fault = faultOf(rings);
  }
  const told = kept => { if (!kept) note('Dach jest teraz płaski, bo spadzisty pasuje tylko do prostokąta.'); };
  function up() {
    const d = drag; if (!d) return; if (d.rings) { drag = null; if (d.fault) return note(d.fault + ' Obrys został bez zmian.'); told(objects.reshape(d.o, d.rings)); around = null; return; }
    if (d.edge != null) { const r = d.was[d.ring], [i, j] = ends(r, d.edge), dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], t = ((d.from.x - r[i]) * dx + (d.from.z - r[i + 1]) * dz) / (dx * dx + dz * dz), rings = d.was.map(r => r.slice()); if (t * hypot(dx, dz) > .3 && (1 - t) * hypot(dx, dz) > .3) { rings[d.ring].splice(i + 2, 0, cm(r[i] + dx * t), cm(r[i + 1] + dz * t)); drag = null; objects.reshape(d.o, rings, { faces: facesAfter(d.o.q.faces, { ring: d.ring, split: d.edge }), name: 'Nowy róg' }); corner = { ring: d.ring, i: d.edge + 1 }; } } drag = null;
  }
  function remove() {
    const o = target(); if (!o || !corner) return false; const rings = settle(o.q).outline.map(r => r.slice()), r = rings[corner.ring], n = r.length / 2; let change = { ring: corner.ring, corner: corner.i, of: n };
    if (n > 3) r.splice(corner.i * 2, 2); else if (corner.ring) { rings.splice(corner.ring, 1); change = { ring: corner.ring, gone: true }; } else { note('Budynek musi mieć co najmniej trzy rogi.'); return true; } const fault = faultOf(rings); if (fault) { note(fault + ' Róg został.'); return true; } told(objects.reshape(o, rings, { faces: facesAfter(o.q.faces, change), name: change.gone ? 'Usunięcie dziedzińca' : 'Usunięcie rogu' })); corner = null; return true;
  }

  /* ---- what is drawn: { loops in the world, color, dots: [{ at, on, hot }], plus } ---- */
  const lift = (r, y) => { const K = city.scale, o = []; for (let i = 0; i < r.length; i += 2) o.push(r[i] * K, y * K, r[i + 1] * K); return o; };
  function cage(r, y0, y1) { const low = lift(r, y0), high = lift(r, y1), l = [low, high]; for (let i = 0; i < low.length && low.length < 60; i += 3) l.push([...low.slice(i, i + 3), ...high.slice(i, i + 3)]); return l; }
  const mark = (r, i, y) => V(r[i] * city.scale, y * city.scale, r[i + 1] * city.scale);
  function drawing(way, keys) {
    if (way) aimAt(way, keys); else aim = null; const r = ringTo(aim), dots = pts.map(p => ({ at: V(p.x, floorAt(p), p.z).multiplyScalar(city.scale) })); if (aim) dots.push({ at: V(aim.x, floorAt(aim), aim.z).multiplyScalar(city.scale), on: !!(aim.stuck || aim.closes) }); if (!r || r.length < 4) return { loops: [], dots, color: '#ffffff' };
    const o = yard && objects.get(yard), foot = o ? level(o) : max(...r.filter((_, i) => !(i & 1)).map((x, i) => ground(x, r[i * 2 + 1]))) + .15, top = o ? foot : foot + next.height, whole = r.length > 4; return { loops: !whole ? [lift(r, foot)] : o ? [lift(r, foot)] : cage(r, foot, top), dots, color: whole && shape() == 'free' && faultOf([wound(r)]) ? '#ff5a4e' : '#ffffff' };
  }
  function outline(at) {
    const o = target(); if (!o) return { loops: [], dots: [], color: '#ffffff' }; const hot = drag || !at ? null : under(at), y = level(o), rings = ringsOf(o), dots = rings.flatMap((r, n) => { const l = []; for (let i = 0; i < r.length; i += 2) l.push({ at: mark(r, i, y), on: corner?.ring == n && corner.i == i / 2, hot: hot?.corner == i / 2 && hot.ring == n }); return l; }), foot = y - (y - objects.heightOf(o) > 1 ? o.q.height : 0), loops = drag?.rings ? rings.flatMap(r => cage(r, foot, foot + o.q.height)) : rings.map(r => lift(r, y)); return { loops, dots, hot, color: drag?.fault ? '#ff5a4e' : '#ffffff' };
  }
  const lengths = () => { if (drag?.rings) { const r = drag.rings[drag.ring], n = r.length, L = (i, j) => number(hypot(r[j] - r[i], r[j + 1] - r[i + 1]), 2) + ' m'; if (drag.corner != null) { const i = drag.corner * 2; return `${L((i + n - 2) % n, i)}   ${L(i, (i + 2) % n)}`; } return `${drag.by > 0 ? '+' : ''}${number(drag.by || 0, 2)} m`; }
    if (!pts.length || !aim) return ''; const n = pts.length, d = shape() == 'box' && n == 2 ? abs(across(aim)) : hypot(aim.x - last().x, aim.z - last().z), size = typed ? typed.replace('.', ',') : number(d, 2); return `${shape() == 'round' ? 'promień ' : ''}${size} m${typed ? '  ⌨' : ''}`; };
  return {
    next, get drawing() { return pts.length > 0; }, get yard() { return yard; }, get corner() { return corner; }, get drag() { return drag; }, get points() { return pts.length; }, clear, click, finish, down, to, up, remove, target, lengths, under,
    /* a typed length puts the next corner, else the shape is done */
    enter() { typed && aim ? take(aim) : finish(); },
    /* change of what the next building will be */
    set(change) { if (change.shape && change.shape != next.shape) clear(); if (change.floors) change.height = round((change.floors * STOREY + .6) * 10) / 10; else if (change.height) change.floors = max(1, round(change.height / STOREY)); if (change.roof && !('cover' in change)) change.cover = change.roof == 'flat' ? 'felt' : next.cover == 'felt' ? 'tiles' : next.cover; Object.assign(next, change); refresh(); },
    back() { if (typed) typed = typed.slice(0, -1); else pts.pop(); }, type(c) { if (pts.length) typed += c == ',' ? '.' : c; }, drop() { if (typed) { typed = ''; return true; } if (pts.length) { clear(); return true; } if (yard) { yard = null; return true; } return false; }, beginYard(id) { clear(); yard = id; }, endYard() { yard = null; },
    show(id) { if (shown != id) { shown = id; corner = drag = null; } }, forget() { corner = null; },
    marks(tool, way, at, keys) {
      if (fresh) { const o = objects.get(fresh.id); if (!o || objects.drawn(o) || performance.now() > fresh.until) fresh = null; } const l = tool == 'build' ? drawing(way, keys) : tool == 'edges' ? outline(at) : { loops: [], dots: [], color: '#ffffff' }; if (fresh) { const o = objects.get(fresh.id), y = objects.heightOf(o); l.loops.push(...settle(o.q).outline.flatMap(r => cage(r, y, y + o.q.height))); } return l;
    },
    /* the middle of an edge on which a click would make a corner */
    spotOn(hot, way) { const o = target(), y = o && level(o), p = o && flat(way, y); if (!p) return null; const r = ringsOf(o)[hot.ring], [i, j] = ends(r, hot.edge), dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], t = min(1, max(0, ((p.x - r[i]) * dx + (p.z - r[i + 1]) * dz) / (dx * dx + dz * dz || 1))); return V(r[i] + dx * t, y, r[i + 1] + dz * t).multiplyScalar(city.scale); },
    areaOf: o => settle(o.q).outline.reduce((s, r) => s + area(r), 0),
  };
}
