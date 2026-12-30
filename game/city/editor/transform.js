import * as THREE from 'three';
import { alongLine, onLevel, bearing } from './gizmo.js';
import { number } from './names.js';
const { cos, sin, PI, round, hypot, abs } = Math, STEP = .5, TURN = 15, FINE = .1;

/* Moving and turning of the selection with the mouse or typed numbers. Nothing is written until finish(); then the whole drag is one step. */
export function createTransform({ city, cam, objects, bodies }) {
  let op = null; const ground = (x, z) => city.ground(x * city.scale, z * city.scale) / city.scale, from = () => cam.position;
  /* the point by which objects are held: { x, z, y }, metres */
  function pivotOf(list) { let x = 0, z = 0, y = 1e9; for (const o of list) { x += o.x; z += o.z; y = Math.min(y, objects.heightOf(o)); } return { x: x / list.length, z: z / list.length, y }; }
  const world = p => new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(city.scale), axisOf = (axis, rot) => { const a = rot * PI / 180; return axis == 'z' ? new THREE.Vector3(0, 1, 0) : axis == 'x' ? new THREE.Vector3(cos(a), 0, sin(a)) : new THREE.Vector3(sin(a), 0, -cos(a)); };
  /* kind: move | turn; axis: x | y | z | null; screen: turning follows the pointer around the point on the screen */
  function begin(kind, list, { axis = null, rot = 0, way = null, at = null, screen = false, level = null }) {
    const items = list.filter(o => !o.fixed).map(o => { const y = objects.heightOf(o), g = ground(o.x, o.z); return { o, y, g, free: o.y != null || abs(y - g) > .6 && o.kind != 'building' && o.kind != 'landmark' }; }); if (!items.length) return false;
    op = { kind, axis, rot, items, pivot: pivotOf(items.map(i => i.o)), screen, level, last: null, sum: [0, 0, 0], typed: '', moved: false }; if (way || at) follow(way, at, {}); return true;
  }
  /* reading of the pointer in metres or degrees */
  function read(way, at) {
    const p = world(op.pivot), K = city.scale; if (op.kind == 'turn') { if (op.screen) { const c = p.project(cam); return [atan(at, (c.x + 1) / 2 * innerWidth, (1 - c.y) / 2 * innerHeight), 0, 0]; } const q = onLevel(from(), way, p.y); return q && [bearing(p, q), 0, 0]; }
    if (op.axis) { const d = axisOf(op.axis, op.rot), t = alongLine(from(), way, p, d); return t == null || abs(t) > 3e3 ? null : d.multiplyScalar(t / K).toArray(); } const q = onLevel(from(), way, op.level ?? p.y, 3e3); return q && [q.x / K, 0, q.z / K];
  }
  const atan = (at, x, y) => (cam.position.y < op.pivot.y * city.scale ? -1 : 1) * Math.atan2(at.y - y, at.x - x) * 180 / PI;
  function follow(way, at, { fine = false, snap = false }) {
    if (!op) return; const now = read(way, at); if (!now) return; if (op.last) now.forEach((v, i) => { let d = v - op.last[i]; if (op.kind == 'turn') d = ((d + 180) % 360 + 360) % 360 - 180; op.sum[i] += d * (fine ? FINE : 1); }); op.last = now; op.fine = fine; op.snap = snap; if (!op.typed) apply();
  }
  /* what the operation amounts to now: [x east, y up, z south] or [angle] */
  function amount() {
    const n = op.typed && parseFloat(op.typed); if (op.kind == 'turn') { const v = Number.isFinite(n) ? n : op.sum[0], s = op.fine ? 1 : TURN; return [op.snap && !op.typed ? round(v / s) * s : v]; } if (Number.isFinite(n)) return axisOf(op.axis || 'x', op.rot).multiplyScalar(n).toArray(); if (!op.snap) return op.sum; const s = op.fine ? .1 : STEP;
    if (op.axis) { const d = axisOf(op.axis, op.rot), t = d.x * op.sum[0] + d.y * op.sum[1] + d.z * op.sum[2]; return d.multiplyScalar(round(t / s) * s).toArray(); } return op.sum.map(v => round(v / s) * s);
  }
  function apply() {
    const v = amount(), { pivot } = op; op.moved ||= v.some(q => abs(q) > .004); if (!op.moved) return;
    for (const i of op.items) {
      const { o } = i, p = i.p = { x: o.x, z: o.z, y: null, rot: o.rot }; if (op.kind == 'turn') { const a = v[0] * PI / 180, u = o.x - pivot.x, w = o.z - pivot.z; p.x = pivot.x + u * cos(a) - w * sin(a); p.z = pivot.z + u * sin(a) + w * cos(a); p.rot = o.rot + v[0]; } else { p.x += v[0]; p.z += v[2]; }
      const up = op.kind == 'move' ? v[1] : 0; if (i.free || abs(up) > .004) p.y = i.y + up; bodies.move(o, { ...p, y: p.y ?? (o.k ? null : i.y - i.g + ground(p.x, p.z)) });
    }
  }
  /* the change ends where it began */
  function cancel() { if (!op) return; const { items, moved } = op; op = null; if (moved) for (const { o, y } of items) { const p = { x: o.x, z: o.z, y: o.k ? o.y : y, rot: o.rot }; bodies.move(o, p); bodies.land(o, p, true); } }
  function finish() { if (!op) return false; const { items, moved, kind } = op; op = null; if (!moved) return false; objects.place(items.map(i => [i.o, i.p]), kind == 'turn' ? 'Obrót' : 'Przesunięcie'); for (const { o, p } of items) bodies.land(o, p); return true; }
  return {
    begin, follow, finish, cancel, pivotOf, world, axisOf, get op() { return op; },
    /* the point that moves with the selection during a drag */
    get at() { if (!op) return null; if (op.kind == 'turn' || !op.moved) return op.pivot; const l = op.items.filter(i => i.p), n = l.length; return { x: l.reduce((s, i) => s + i.p.x, 0) / n, z: l.reduce((s, i) => s + i.p.z, 0) / n, y: Math.min(...l.map(i => i.p.y ?? i.y - i.g + ground(i.p.x, i.p.z))) }; },
    lock(axis) { op.axis = op.axis == axis ? null : axis; op.sum = [0, 0, 0]; op.last = null; op.typed = ''; op.moved = true; apply(); },
    type(c) { if (c == '⌫') op.typed = op.typed.slice(0, -1); else if (c == '-') op.typed = op.typed[0] == '-' ? op.typed.slice(1) : '-' + op.typed; else op.typed += c == ',' ? '.' : c; op.moved = true; apply(); },
    text() { if (!op) return ''; const v = amount(); if (op.kind == 'turn') return `Obrót ${number(v[0])}°`; const a = [['X', v[0]], ['Y', -v[2]], ['Z', v[1]]].filter(([n, d]) => op.axis && !op.rot ? n.toLowerCase() == op.axis : abs(d) > .004); return a.map(([n, d]) => `${n} ${d > 0 ? '+' : ''}${number(d, 2)} m`).join('   ') || `${number(hypot(...v), 2)} m`; },
  };
}
