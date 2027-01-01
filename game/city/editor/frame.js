import * as THREE from 'three';
import { settle } from '../world.js';
const { abs, hypot } = Math, FAR = 1500, CORNERS = [0, 1, 2, 3, 4, 5, 6, 7], SIDES = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]], TALL = ['pylon', 'chimney', 'mast'];

/* Tests of what a frame on the screen covers, in units of the scene; rect: [left, top, right, bottom] in pixels.
   Shapes are cut in clip space, so those that reach beyond the screen or behind the camera are right too. */
export function createSieve(cam, [l, t, r, b]) {
  cam.updateMatrixWorld(); const M = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), m = M.elements, x0 = l / innerWidth * 2 - 1, x1 = r / innerWidth * 2 - 1, y0 = 1 - b / innerHeight * 2, y1 = 1 - t / innerHeight * 2;
  const planes = [[0, 0, 1, 1], [1, 0, 0, -x0], [-1, 0, 0, x1], [0, 1, 0, -y0], [0, -1, 0, y1]], side = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
  const clip = (x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
  const cut = pts => { let l = pts.map(p => clip(...p)); for (const p of planes) { const out = []; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], u = side(p, a), v = side(p, b); if (u >= 0) out.push(a); if (u >= 0 != v >= 0) { const s = u / (u - v); out.push(a.map((q, k) => q + (b[k] - q) * s)); } } l = out; if (!l.length) break; } return l; };
  const area = l => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] / a[3] * (b[1] / b[3]) - b[0] / b[3] * (a[1] / a[3]); } return abs(s) / 2; };
  /* the same planes in the scene, of unit length */
  const walls = planes.map(p => { const q = [0, 1, 2, 3].map(k => p[0] * m[k * 4] + p[1] * m[k * 4 + 1] + p[2] * m[k * 4 + 2] + p[3] * m[k * 4 + 3]), n = hypot(q[0], q[1], q[2]); return q.map(v => v / n); });
  const self = {
    /* false only when the ball is surely outside; r = 0: a point */
    ball: (x, y, z, r = 0) => walls.every(p => p[0] * x + p[1] * y + p[2] * z + p[3] >= -r),
    /* a convex polygon, a segment or a point */
    touches: pts => cut(pts).length > 0,
    /* rings: an outline of any shape and its holes, whose edges are not touched */
    covers: ([outer, ...holes]) => area(cut(outer)) - holes.reduce((s, h) => s + area(cut(h)), 0) > 1e-9,
    box({ min, max }, matrix) { const v = new THREE.Vector3(), c = CORNERS.map(i => v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(matrix).toArray()); return SIDES.some(s => self.touches(s.map(i => c[i]))); },
  }; return self;
}

/* The objects that a frame touches, nearest first: everything a click could select, and trees beyond the detailed tiles.
   hidden: layers that are switched off */
export function createFrame({ city, cam, objects, bodies, hidden }) {
  const unit = new THREE.Matrix4(), BOX = new THREE.Box3(new THREE.Vector3(-.5, -.5, -.5), new THREE.Vector3(.5, .5, .5)), layerOf = o => o.k ? null : o.kind == 'building' || o.kind == 'fence' || TALL.includes(o.kind) ? 'buildings' : o.kind == 'tree' ? 'trees' : 'props';
  const lift = (r, y) => { const K = city.scale, l = []; for (let i = 0; i < r.length; i += 2) l.push([r[i] * K, (typeof y == 'number' ? y : y(r[i], r[i + 1])) * K, r[i + 1] * K]); return l; }, wall = (s, low, high, closed) => low.some((p, i) => (i || closed) && s.touches([low.at(i - 1), p, high[i], high.at(i - 1)]));
  function building(o, s) { const K = city.scale, q = settle(o.q), b = objects.drawn(o)?.b, y = b ? b.gd / K : objects.heightOf(o), top = b ? b.y1 / K : y + q.height, roof = q.outline.map(r => lift(r, top)); return q.outline.some((r, i) => wall(s, lift(r, y), roof[i], true)) || s.covers(roof); }
  function fence(o, s) { const K = city.scale, { line } = settle(o.q), y = (x, z) => o.y ?? city.ground(x * K, z * K) / K, h = objects.heightNow(o); return wall(s, lift(line, y), lift(line, (x, z) => y(x, z) + h), false); }
  function voxels(l, s) {
    l.g.updateWorldMatrix(true, false); const { S, lo, N, cells } = l, m = unit.copy(l.g.matrixWorld).elements, half = S * hypot(m[0], m[1], m[2]) / 2, [nx, ny, nz] = N; if (!s.box(new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...lo.map((v, i) => v + N[i]))), new THREE.Matrix4().makeScale(S, S, S).premultiply(l.g.matrixWorld))) return false;
    for (let k = 0, n = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) if (cells[n]) { const x = (lo[0] + i + .5) * S, y = (lo[1] + j + .5) * S, z = (lo[2] + k + .5) * S; if (s.ball(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], half)) return true; } return false;
  }
  function touched(o, s) {
    const K = city.scale, y = o.y ?? city.ground(o.x * K, o.z * K) / K, tall = objects.heightNow(o);
    if (o.k) { const l = city.lm.L[o.k]; return l?.ready ? voxels(l, s) : s.ball(o.x * K, (y + 1) * K, o.z * K); }
    if (o.kind == 'building') return building(o, s); if (o.kind == 'fence') return fence(o, s); if (TALL.includes(o.kind)) return s.box(BOX, bodies.pole(o));
    const d = objects.drawn(o); if (!d) return s.touches([[o.x * K, y * K, o.z * K], [o.x * K, (y + (o.kind == 'tree' ? 5 : 1) * o.scale) * K, o.z * K]]); d.geometry.boundingBox || d.geometry.computeBoundingBox(); return s.box(d.geometry.boundingBox, d.matrix);
  }
  /* a ball around an object, metres */
  const sizes = new WeakMap(), sizeOf = o => { if (o.k) { const l = city.lm.L[o.k]; return l?.ready ? hypot(...l.N, ...l.lo) * l.S * (o.scale || 1) : 60; } let r = o.q && sizes.get(o.q); if (!o.q) return 14; if (r == null) { const m = settle(o.q), l = m.outline?.[0] || m.line; r = 0; if (l) for (let i = 0; i < l.length; i += 2) r = Math.max(r, hypot(l[i] - o.x, l[i + 1] - o.z)); sizes.set(o.q, r = l || TALL.includes(o.kind) ? r + (o.q.height || 50) + 15 : 14 * o.scale); } return r; };
  const tileBox = t => { const K = city.scale, x = (t.i * 500 - 9000) * K, z = (t.j * 500 - 9000) * K; return new THREE.Box3(new THREE.Vector3(x, -30 * K, z), new THREE.Vector3(x + 500 * K, 200 * K, z + 500 * K)); };
  return async function frame(rect) {
    const s = createSieve(cam, rect), K = city.scale, c = cam.position.clone(), still = new THREE.Matrix4(), tiles = [...city.tiles.values()].filter(t => t.ok && t.sol).map(t => [t, tileBox(t)]).filter(([, b]) => b.distanceToPoint(c) < FAR && (b.containsPoint(c) || s.box(b.expandByScalar(60 * K), still))).map(q => q[0]); await Promise.all(tiles.map(t => objects.loadTile(t.i + '_' + t.j)));
    const out = [], take = o => { if (hidden.has(layerOf(o)) || !objects.shown(o)) return; const y = o.y ?? city.ground(o.x * K, o.z * K) / K, x = o.x * K, z = o.z * K, far = hypot(x - c.x, y * K - c.y, z - c.z), r = sizeOf(o) * K; if (far - r < FAR && s.ball(x, y * K, z, r) && touched(o, s)) out.push([far, o]); };
    for (const t of tiles) { for (const o of objects.list(t.i + '_' + t.j) || []) if (t.hi || o.kind == 'building' || o.kind == 'tree' || TALL.includes(o.kind)) take(o); if (t.hi) for (const o of objects.signals(t)) take(o); }
    for (const o of [...objects.landmarks(), ...objects.placed()]) take(o); return out.sort((a, b) => a[0] - b[0]).map(q => q[1]);
  };
}
