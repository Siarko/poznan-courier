import * as THREE from 'three';
import { settle } from '../world.js';
import { textures, materials } from '../edits.js';
import { builtOf, BUILT } from '../built-textures.js';
import { OWN } from '../tile.js';
import { faceOf, mapper, repeatOf, roofFrame, onRoof, windowsIn, ROOF_FACE } from '../surface.js';
const { round, abs, max } = Math, CLOSE = .012, cm = v => round(v * 100) / 100; // metres the preview lies in front of the wall

/* Walls and roofs of buildings as things to paint: what is under the pointer, their texture and its place.
   A surface is { o, key: 'ring:edge' | 'roof', roof, L, H: size in metres, window, storey, s, t: the pointed place }. */
export function createSurfaces({ scene, cam, city, objects }) {
  const V = (...a) => new THREE.Vector3(...a);
  const bodyFor = o => { const raw = objects.drawn(o); return raw?.b ? raw : null; };
  /* the frame of a surface in the world: a point on it, directions of s and t, the normal */
  function frameOf(o, key) {
    const raw = bodyFor(o); if (!raw) return null; const { b } = raw, K = city.scale, q = settle(o.q), base = b.gd, top = b.gd + o.q.height * K, floors = q.floors || max(1, round(q.height / 3.2)); if (key == ROOF_FACE) { const f = roofFrame(b.rings[0].map(v => v / K), q.roof && q.roof != 'flat' ? q.ridge : null); return { b, roof: true, L: f.L, H: f.W, plan: f, at: V(f.x * K, top, f.z * K), along: V(f.ux, 0, f.uz), up: V(-f.uz, 0, f.ux), n: V(0, 1, 0) }; }
    const [ring, edge] = key.split(':').map(Number), r = b.rings[ring]; if (!r || edge * 2 >= r.length) return null; const j = (edge * 2 + 2) % r.length, dx = r[j] - r[edge * 2], dz = r[j + 1] - r[edge * 2 + 1], l = Math.hypot(dx, dz) || 1, L = l / K, n = windowsIn(L); let before = 0; for (let i = 0; i < edge * 2; i += 2) before += Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]) / K;
    return { b, roof: false, L, H: (top - base) / K, low: b.y0, window: n ? L / n : undefined, storey: (top - base) / K / floors, before, at: V(r[edge * 2], base, r[edge * 2 + 1]), along: V(dx / l, 0, dz / l), up: V(0, 1, 0), n: V(dz / l, 0, -dx / l) };
  }
  const place = (f, p) => { const K = city.scale, d = p.clone().sub(f.at); return { s: d.dot(f.along) / K, t: d.dot(f.up) / K }; };
  /* where a ray meets the plane of a surface; level: height for roofs, which are not flat */
  function onPlane(f, way, level = null) { const at = f.roof && level != null ? f.at.clone().setY(level) : f.at.clone(), d = way.dot(f.n); if (abs(d) < 1e-3) return null; const t = at.sub(cam.position).dot(f.n) / d; return t > 0 ? cam.position.clone().addScaledVector(way, t) : null; }
  /* o: building under the pointer, hit: the point that a ray from the camera reached */
  function under(o, way, hit) {
    const raw = bodyFor(o); if (!raw) return null; const { b } = raw, K = city.scale, top = b.gd + o.q.height * K, reach = hit.distanceTo(cam.position) + 1.5 * K; let best = null, near = reach;
    b.rings.forEach((r, ring) => { for (let i = 0; i < r.length; i += 2) { const f = frameOf(o, faceOf(ring, i / 2)); if (!f || way.dot(f.n) > -1e-3) continue; const p = onPlane(f, way); if (!p) continue; const d = p.distanceTo(cam.position), q = place(f, p); if (d < near && q.s > -.05 && q.s < f.L + .05 && p.y > b.y0 - 2 * K && p.y < top) { near = d; best = { o, key: faceOf(ring, i / 2), ...f, ...q }; } } });
    if (best) return best; const f = frameOf(o, ROOF_FACE); return { o, key: ROOF_FACE, ...f, ...place(f, hit), level: hit.y };
  }
  const layerOf = g => g.attributes.cl.array[g.index.array[0] * 4 + 3], WALL_LAYERS = new Map(Object.entries(BUILT).filter(e => e[1].use == 'wall').map(([k, q]) => [q.layer, 'built:' + k]));
  /* the texture on a surface now, with its place, also when it comes from the whole building or the whole city; own: it was put on this surface */
  function lookOf(o, key) {
    const own = o.q.faces?.[key]; if (own) return { ...own, own: true }; if (key == ROOF_FACE) return { texture: 'built:roof-' + (o.q.cover || 'felt') }; const g = shape(o, key), layer = g ? layerOf(g) : 5, all = o.q.texture || materials[o.q.wall]; g?.dispose();
    /* houses on the market square do not follow the city, short walls have no windows */
    if (all && layerFor(all) == layer) return builtOf(all)?.use == 'wall' ? { texture: all } : { texture: all, u: -cm((frameOf(o, key)?.before || 0) % repeatOf(all)[0]) }; return { texture: WALL_LAYERS.get(layer) || 'built:smooth' };
  }
  /* triangles of one surface (null: of all walls and the roof, 'walls': of all walls), as a geometry in the coordinates of its tile */
  function shape(o, key) {
    const raw = bodyFor(o); if (!raw) return null; const t = raw.t || raw.b.t, body = city.bodyOf(raw), g = body.mesh.geometry, K = city.scale, pos = g.attributes.position.array, cl = g.attributes.cl.array, ix = g.index.array, out = [], inv = t.g.matrixWorld.clone().invert(), f = key && key != 'walls' ? frameOf(o, key) : null, top = (raw.b.gd + o.q.height * K) / K, roofLayer = key == ROOF_FACE ? layerFor(lookRoof(o)) : -1;
    const at = f && f.at.clone().applyMatrix4(inv), pitched = o.q.ridge && o.q.roof != 'flat';
    for (let i = 0; i < ix.length; i += 3) {
      let ok = true; if (f || key == 'walls') for (let q = 0; q < 3 && ok; q++) { const k = ix[i + q], x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2]; if (key == ROOF_FACE) ok = y > top - .6 && cl[k * 4 + 3] == roofLayer && (pitched || abs(y - top) < .02); else if (key == 'walls') ok = y < top + .03; else { const s = (x - at.x) * f.along.x + (z - at.z) * f.along.z, d = (x - at.x) * f.n.x + (z - at.z) * f.n.z; ok = abs(d) < .02 && s > -.05 && s < f.L + .05 && y < top + .03 && y > at.y - .45; } }
      if (ok) out.push(ix[i], ix[i + 1], ix[i + 2]);
    }
    body.dispose(); if (!out.length) { g.dispose(); return null; } const r = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'fuv', 'cl']) r.setAttribute(n, g.attributes[n]); r.setIndex(out); r.computeBoundingSphere(); r.matrix = t.g.matrixWorld.clone(); r.tile = t; return r;
  }
  const lookRoof = o => o.q.faces?.[ROOF_FACE]?.texture || 'built:roof-' + (o.q.cover || 'felt'), layerFor = key => textures.has(key) ? OWN + textures.get(key).slot : builtOf(key)?.layer;

  /* ---- a texture being moved: a copy of the surface just in front of it, until the tile is built again ---- */
  let ghost = null;
  function preview(o, key, look) {
    const f = frameOf(o, key), g = shape(o, key); if (!f || !g) return null; const pos = g.attributes.position.array.slice(), used = new Set(g.index.array), K = city.scale, inv = g.matrix.clone().invert(), n = f.n.clone(), at = f.at.clone().applyMatrix4(inv), uv = new Float32Array(g.attributes.fuv.array), places = new Map(), plan = f.roof ? roofFrame(f.b.rings[0].map(v => v / K), settle(o.q).roof != 'flat' ? settle(o.q).ridge : null) : null, tx = g.tile.i * 500 - 9000, tz = g.tile.j * 500 - 9000;
    for (const k of used) { const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2]; places.set(k, f.roof ? onRoof(plan, x + tx, z + tz) : [(x - at.x) * f.along.x + (z - at.z) * f.along.z, y - at.y]); for (let q = 0; q < 3; q++) pos[k * 3 + q] += n.getComponent(q) * CLOSE; }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); for (const a of ['normal', 'cl']) geometry.setAttribute(a, g.attributes[a]); geometry.setAttribute('fuv', new THREE.BufferAttribute(uv, 2)); geometry.setIndex(g.index); const mesh = new THREE.Mesh(geometry, city.wallMaterial); mesh.matrixAutoUpdate = false; mesh.matrix.copy(g.matrix); mesh.receiveShadow = true; g.dispose(); scene.add(mesh);
    const ghost = { mesh, tile: g.tile, show(look) { const m = mapper(look, repeatOf(look.texture, f.window, f.storey), f.L, f.H); for (const [k, [s, t]] of places) uv.set(m(s, t), k * 2); geometry.attributes.fuv.needsUpdate = true; }, drop() { scene.remove(mesh); geometry.dispose(); } }; ghost.show(look); return ghost;
  }
  return {
    under, lookOf, shape, frameOf,
    grab(f) { const look = lookOf(f.o, f.key), { own, ...from } = look; ghost?.drop(); ghost = preview(f.o, f.key, from); return ghost && { f, from, now: from }; },
    drag(op, way, snap) { const { f } = op, p = onPlane(frameOf(f.o, f.key), way, f.level); if (!p) return; const q = place(frameOf(f.o, f.key), p), step = v => snap ? round(v * 2) / 2 : v; op.now = { ...op.from, u: cm((op.from.u || 0) + step(q.s - f.s)), v: cm((op.from.v || 0) + step(q.t - f.t)) }; ghost?.show(op.now); },
    /* wait: the change has been written and shows when the tile is ready */
    release(wait) { if (!ghost) return; if (wait) ghost.waiting = true; else { ghost.drop(); ghost = null; } },
    tick() { if (ghost?.waiting && ![...city.tiles.values()].some(t => t == ghost.tile)) { ghost.drop(); ghost = null; } },
    /* change: { texture } or numbers of the place; null takes the texture off */
    write(o, key, change, name) { const { own, ...now } = lookOf(o, key), next = { ...(o.q.faces || {}) }; if (!change) delete next[key]; else { const f = change.texture ? { ...change } : { ...now, ...change }; for (const k of ['u', 'v', 'rot']) if (!f[k]) delete f[k]; if ((f.size ?? 1) == 1) delete f.size; next[key] = f; } objects.set([o], { faces: Object.keys(next).length ? next : null }, name); },
    /* the size at which a whole number of repeats fits the surface */
    fit(o, key, what) { const f = frameOf(o, key), { size = 1, texture } = lookOf(o, key), [w, h] = repeatOf(texture, f.window, f.storey); if (what == 'width') { const n = max(1, round(f.L / (w * size))); return { size: f.L / (n * w), u: 0, rot: 0 }; } const step = f.roof ? f.H : f.storey, n = f.roof ? max(1, round(f.H / (h * size))) : max(1, round(h * size / f.storey)); return { size: f.roof ? f.H / (n * h) : n * step / h, v: 0, rot: 0 }; },
  };
}
