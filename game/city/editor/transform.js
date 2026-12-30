import * as THREE from 'three';
import { alongLine, onPlane } from './gizmo.js';
import { number } from './names.js';
import { matrixOf, anglesOf, turnAbout, times, put } from '../pose.js';
const { PI, round, hypot, abs, max } = Math, STEP = .5, TURN = 15, GROW = .1, FINE = .1, REACH = 60, V = (...a) => new THREE.Vector3(...a), NAMES = { move: 'Przesunięcie', turn: 'Obrót', scale: 'Zmiana wielkości' };

/* Moving, turning and scaling of the selection with the mouse or typed numbers. Nothing is written until finish(); then the whole drag is one step.
   Axes: x east, y north, z up; frame: matrix of pose.js by which they are turned, or null. */
export function createTransform({ city, cam, objects, bodies }) {
  let op = null; const ground = (x, z) => city.ground(x * city.scale, z * city.scale) / city.scale, from = () => cam.position;
  /* the point by which objects are held: { x, z, y }, metres */
  function pivotOf(list) { let x = 0, z = 0, y = 1e9; for (const o of list) { x += o.x; z += o.z; y = Math.min(y, objects.heightOf(o)); } return { x: x / list.length, z: z / list.length, y }; }
  const world = p => V(p.x, p.y, p.z).multiplyScalar(city.scale), axisOf = (axis, frame) => { const d = { x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] }[axis]; return V(...frame ? put(frame, ...d) : d); };
  /* kind: move | turn | scale; axis: x | y | z | null; screen: turning follows the pointer around the point on the screen */
  function begin(kind, list, { axis = null, frame = null, way = null, at = null, screen = false, level = null }) {
    const items = list.filter(o => !o.fixed).map(o => { const y = objects.heightOf(o), g = ground(o.x, o.z); return { o, y, g, tall: objects.heightNow(o), free: o.y != null || abs(y - g) > .6 && o.kind != 'building' && o.kind != 'landmark' }; }); if (!items.length) return false;
    op = { kind, axis, frame, items, pivot: pivotOf(items.map(i => i.o)), screen, level, last: null, sum: [0, 0, 0], typed: '', moved: false }; if (way || at) follow(way, at, {}); return true;
  }
  const spin = () => axisOf(op.axis || 'z', op.frame), onScreen = p => { const c = p.clone().project(cam); return [(c.x + 1) / 2 * innerWidth, (1 - c.y) / 2 * innerHeight]; };
  /* turning around the vertical axis counts clockwise, like a compass; around the others right-handed */
  const sense = () => (op.axis || 'z') == 'z' ? 1 : -1;
  /* reading of the pointer in metres, degrees or pixels from the pivot */
  function read(way, at) {
    const p = world(op.pivot), K = city.scale; if (op.kind == 'scale') { const [x, y] = onScreen(p); return [hypot(at.x - x, at.y - y), 0, 0]; }
    if (op.kind == 'turn') {
      const n = spin(), flat = abs(from().clone().sub(p).normalize().dot(n)) < .2; if (op.screen || flat) { const [x, y] = onScreen(p), side = from().clone().sub(p).dot(n) < 0 ? -1 : 1; return [side * sense() * Math.atan2(at.y - y, at.x - x) * 180 / PI, 0, 0]; }
      const q = onPlane(from(), way, p, n); if (!q) return null; const u = V(1, 0, 0).cross(n).lengthSq() > .1 ? V(1, 0, 0).cross(n).normalize() : V(0, 0, 1).cross(n).normalize(), v = n.clone().cross(u), d = q.sub(p); return [-sense() * Math.atan2(d.dot(v), d.dot(u)) * 180 / PI, 0, 0];
    }
    if (op.axis) { const d = axisOf(op.axis, op.frame), t = alongLine(from(), way, p, d); return t == null || abs(t) > 3e3 ? null : d.multiplyScalar(t / K).toArray(); } const q = onPlane(from(), way, V(0, op.level ?? p.y, 0), V(0, 1, 0), 3e3); return q && [q.x / K, 0, q.z / K];
  }
  function follow(way, at, { fine = false, snap = false }) {
    if (!op) return; const now = read(way, at); if (!now) return; op.start ??= max(REACH, now[0]); if (op.last) now.forEach((v, i) => { let d = v - op.last[i]; if (op.kind == 'turn') d = ((d + 180) % 360 + 360) % 360 - 180; if (op.kind == 'scale') d /= op.start; op.sum[i] += d * (fine ? FINE : 1); }); op.last = now; op.fine = fine; op.snap = snap; if (!op.typed) apply();
  }
  /* what the operation amounts to now: [x east, y up, z south], [angle] or [times larger] */
  function amount() {
    const n = op.typed ? parseFloat(op.typed) : NaN, typed = Number.isFinite(n), snapped = (v, s) => op.snap && !op.typed ? round(v / s) * s : v;
    if (op.kind == 'turn') return [typed ? n : snapped(op.sum[0], op.fine ? 1 : TURN)]; if (op.kind == 'scale') return [max(.05, typed ? n : snapped(1 + op.sum[0], op.fine ? .01 : GROW))]; if (typed) return axisOf(op.axis || 'x', op.frame).multiplyScalar(n).toArray(); if (!op.snap) return op.sum; const s = op.fine ? .1 : STEP;
    if (op.axis) { const d = axisOf(op.axis, op.frame), t = d.x * op.sum[0] + d.y * op.sum[1] + d.z * op.sum[2]; return d.multiplyScalar(round(t / s) * s).toArray(); } return op.sum.map(v => round(v / s) * s);
  }
  function apply() {
    const v = amount(), { pivot, kind, axis } = op; op.moved ||= kind == 'scale' ? abs(v[0] - 1) > .002 : v.some(q => abs(q) > .004); if (!op.moved) return; const turn = kind == 'turn' && turnAbout(spin().toArray(), -sense() * v[0]), level = turn && abs(turn[4] - 1) < 1e-9;
    for (const i of op.items) {
      const { o } = i, p = i.p = { x: o.x, z: o.z, y: null, rot: o.rot, pitch: o.pitch, roll: o.roll, scale: o.scale }, u = o.x - pivot.x, h = i.y - pivot.y, w = o.z - pivot.z; let up = 0;
      if (turn) { const d = put(turn, u, h, w); p.x = pivot.x + d[0]; p.z = pivot.z + d[2]; if (level) up = 0; else up = d[1] - h; if (level && !o.pitch && !o.roll) p.rot = o.rot + v[0]; else if (level || objects.canTilt(o)) Object.assign(p, anglesOf(times(turn, matrixOf(o)))); }
      else if (kind == 'scale') { const [f] = v, r = objects.sized(o, axis == 'z' ? 1 : f, axis == 'x' || axis == 'y' ? 1 : f, i.tall); Object.assign(p, r); if (!axis) { p.x = pivot.x + u * f; p.z = pivot.z + w * f; if (i.free) up = h * (f - 1); } }
      else { p.x += v[0]; p.z += v[2]; [, up] = v; }
      if (i.free || abs(up) > .004) p.y = i.y + up; bodies.move(o, { ...p, tall: p.height ? p.height / i.tall : 1, y: p.y ?? (o.k ? null : i.y - i.g + ground(p.x, p.z)) });
    }
  }
  const stand = o => ({ rot: o.rot, pitch: o.pitch, roll: o.roll, scale: o.scale });
  /* the change ends where it began */
  function cancel() { if (!op) return; const { items, moved } = op; op = null; if (moved) for (const { o, y } of items) { const p = { x: o.x, z: o.z, y: o.k ? o.y : y, ...stand(o) }; bodies.move(o, p); bodies.land(o, p, true); } }
  function finish() { if (!op) return false; const { items, moved, kind } = op; op = null; if (!moved) return false; objects.place(items.map(i => [i.o, i.p]), NAMES[kind]); for (const { o, p } of items) bodies.land(o, p); return true; }
  return {
    begin, follow, finish, cancel, pivotOf, world, axisOf, get op() { return op; },
    /* the point that moves with the selection during a drag */
    get at() { if (!op) return null; if (op.kind != 'move' || !op.moved) return op.pivot; const l = op.items.filter(i => i.p), n = l.length; return { x: l.reduce((s, i) => s + i.p.x, 0) / n, z: l.reduce((s, i) => s + i.p.z, 0) / n, y: Math.min(...l.map(i => i.p.y ?? i.y - i.g + ground(i.p.x, i.p.z))) }; },
    lock(axis) { op.axis = op.axis == axis ? null : axis; op.sum = [0, 0, 0]; op.last = null; op.start = undefined; op.typed = ''; op.moved = true; apply(); },
    type(c) { if (c == '⌫') op.typed = op.typed.slice(0, -1); else if (c == '-') op.typed = op.typed[0] == '-' ? op.typed.slice(1) : '-' + op.typed; else op.typed += c == ',' ? '.' : c; op.moved = true; apply(); },
    text() {
      if (!op) return ''; const v = amount(); if (op.kind == 'turn') return `Obrót ${(op.axis || 'z').toUpperCase()} ${number(v[0])}°`; if (op.kind == 'scale') return `${op.axis == 'z' ? 'Wysokość' : op.axis ? 'Szerokość' : 'Skala'} × ${number(v[0], 2)}`;
      const a = [['X', v[0]], ['Y', -v[2]], ['Z', v[1]]].filter(([n, d]) => op.axis && !op.frame ? n.toLowerCase() == op.axis : abs(d) > .004); return a.map(([n, d]) => `${n} ${d > 0 ? '+' : ''}${number(d, 2)} m`).join('   ') || `${number(hypot(...v), 2)} m`;
    },
  };
}
