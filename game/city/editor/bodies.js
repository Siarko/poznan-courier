import * as THREE from 'three';
import { homeOf } from '../world.js';
import { matrixOf } from '../pose.js';
const MOST = 600, TALL = ['pylon', 'chimney', 'mast'];

/* Copies of selected objects: they give the outline its shape and stand in for the object while it is moved, until its tile is built again.
   Landmarks and placed models need no copy, they are moved themselves. */
export function createBodies({ scene, city, objects }) {
  const bodies = new Map(), A = new THREE.Matrix4(), B = new THREE.Matrix4(), BOX = new THREE.BoxGeometry(1, 1, 1), box = new THREE.Box3();
  const refs = keys => new Map(keys.map(k => [k, objects.tileFor({ tile: k })])), rebuilt = r => [...r].every(([k, t]) => { const now = objects.tileFor({ tile: k }); return now != t && !now?.busy || !now; });
  /* p: { x, z, y, rot, pitch, roll, scale, tall: height as compared with the body }, metres */
  const standing = (m, p) => { const K = city.scale, r = matrixOf(p), s = p.scale ?? 1, t = (p.tall ?? 1) / (p.flat ? s : 1); return m.set(r[0] * s, r[1] * s, r[2] * s, p.x * K, r[3] * s * t, r[4] * s * t, r[5] * s * t, p.y * K, r[6] * s, r[7] * s, r[8] * s, p.z * K, 0, 0, 0, 1); }, poseIn = (o, y) => ({ x: o.x, z: o.z, y, rot: o.rot, pitch: o.pitch, roll: o.roll, scale: o.scale, flat: o.kind == 'building' }), same = (a, b) => ['x', 'z', 'rot', 'pitch', 'roll', 'scale'].every(k => (a[k] ?? 0) == (b[k] ?? 0));
  /* an added thing is shown at once, its tile takes a moment to be built */
  function early(o) { if (o.first && (o.kind != 'tree' || objects.tileFor(o)?.hi) || !o.q || o.k || o.kind == 'building' || TALL.includes(o.kind)) return null; const copy = { ...city.sample(o.q.look ? o.q : { ...o.q, look: [o.x, o.z] }), hide() { } }, y = objects.heightOf(o), b = { o, copy, early: true, t: null, matrix: copy.mesh.matrix.clone(), from: { x: 0, z: 0, y: 0, rot: 0 }, at: null, lifted: false, waiting: null }; pose(b, poseIn(o, y)); scene.add(copy.mesh); return b; }
  function make(o) { const raw = objects.drawn(o); if (!raw) return early(o); const copy = city.bodyOf(raw), y = objects.heightOf(o); copy.mesh.geometry.boundingBox || copy.mesh.geometry.computeBoundingBox(); return { o, copy, t: raw.t || raw.b.t, matrix: copy.mesh.matrix.clone(), from: poseIn(o, y), at: poseIn(o, y), lifted: false, waiting: null }; }
  function drop(id) { const b = bodies.get(id); if (!b) return; scene.remove(b.copy.mesh); b.copy.dispose(); bodies.delete(id); }
  function pose(b, p) { p = { ...p, flat: b.from.flat }; b.at = p; b.copy.mesh.matrix.copy(standing(A, p)).multiply(standing(B, b.from).invert()).multiply(b.matrix); b.copy.mesh.matrixWorldNeedsUpdate = true; }
  const ensure = o => { let b = bodies.get(o.id); if (!b && bodies.size < MOST) { b = make(o); if (b) bodies.set(o.id, b); } return b; };
  return {
    /* p: as above, y: real height */
    move(o, p) { if (o.k) return city.slide(o.k, p); const b = ensure(o); if (!b) return; if (!b.lifted) { b.lifted = true; b.copy.hide(); scene.add(b.copy.mesh); } b.waiting = null; pose(b, p); },
    /* the change has been written, the copy goes once the tiles are ready; build: they are not being built for any other reason */
    land(o, p, build = false) { const b = bodies.get(o.id); if (!b?.lifted) return; const keys = [...new Set([o.tile, ...(b.t ? [b.t.i + '_' + b.t.j] : []), homeOf(p.x, p.z)])]; b.waiting = refs(keys.filter(k => objects.tileFor({ tile: k }))); if (build) city.rebuild(keys); },
    /* selected: records as they are now */
    tick(selected) {
      const now = new Map(selected.map(o => [o.id, o])); for (const [id, b] of bodies) {
        /* the tile has been built meanwhile with the thing where the drag began */
        if (b.early && b.lifted && !b.waiting) { const raw = objects.drawn(b.o); if (raw) { const real = city.bodyOf(raw); real.hide(); real.dispose(); } continue; }
        if (b.lifted) { if (b.waiting && rebuilt(b.waiting)) drop(id); continue; } const o = now.get(id); if (!o) { drop(id); continue; } if (b.early) { if (objects.drawn(o)) { const next = make(o); drop(id); bodies.set(id, next); } else if (o != b.o) { b.o = o; pose(b, poseIn(o, objects.heightOf(o))); } continue; } if (objects.tileFor({ tile: b.t.i + '_' + b.t.j }) != b.t || o.tile != b.t.i + '_' + b.t.j) { const next = make(o); if (next) { drop(id); bodies.set(id, next); continue; } }
        if (o != b.o && (!same(o, b.at) || o.y != null && o.y != b.at.y)) pose(b, poseIn(o, objects.heightOf(o))); b.o = o;
      } for (const o of selected) if (!o.k) ensure(o);
    },
    parts(list) { return list.flatMap(o => { if (o.k) { const l = city.lm.L[o.k]; if (!l?.ready) return []; if (l.shape) return [[l.shape.pools[0].geometry, l.g.matrixWorld]]; const p = []; l.g.traverseVisible(m => { if (m.isMesh) p.push([m.geometry, m.matrixWorld]); }); return p; } const b = bodies.get(o.id); return b ? [[b.copy.mesh.geometry, b.copy.mesh.matrix]] : o.kind == 'pylon' || o.kind == 'chimney' || o.kind == 'mast' ? [[BOX, this.pole(o)]] : []; }); },
    /* these three have no shape of their own, they are a part of their tile */
    pole(o) { const K = city.scale, h = objects.heightNow(o), w = o.kind == 'mast' ? 1 : 3.6, y = objects.heightOf(o); return new THREE.Matrix4().makeScale(w * K, h * K, w * K).setPosition(o.x * K, (y + h / 2) * K, o.z * K); },
    /* bounds in the world, or null */
    bounds(o) {
      if (o.k) { const l = city.lm.L[o.k]; if (!l?.ready) return null; return new THREE.Box3(new THREE.Vector3(...l.lo), new THREE.Vector3(...l.lo.map((v, i) => v + l.N[i]))).applyMatrix4(A.makeScale(l.S, l.S, l.S)).applyMatrix4(l.g.matrixWorld); }
      const [part] = this.parts([o]); if (!part) return null; part[0].boundingBox || part[0].computeBoundingBox(); return box.copy(part[0].boundingBox).applyMatrix4(part[1]).clone();
    },
    lifted: id => !!bodies.get(id)?.lifted, clear() { for (const id of [...bodies.keys()]) drop(id); },
  };
}
