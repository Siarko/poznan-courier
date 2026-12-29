import * as THREE from 'three';
import { shadowInstanced } from './voxel.js';

const SHADOW_HALF = 130, NEVER = 1e9;
export const FULL = [-2, -1, NEVER, NEVER + 1];

/* A kit is one geometry holding several props, so that one draw call serves them all. `part` numbers the prop a vertex
   belongs to; `pick` is per instance: the prop to show and its own fade-out distances. The other props collapse to a point. */
export function pickPart(s) { s.vertexShader = 'attribute float part;attribute vec3 pick;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif(abs(part-pick.x)>.5)transformed=vec3(0.);'); }
export const kitDepthMaterial = () => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = pickPart; m.customProgramCacheKey = () => 'kit depth'; return m; }, kitDepth = kitDepthMaterial();
export function buildKit(geometries) {
  const names = ['position', 'normal', 'color', 'vs'], out = new THREE.BufferGeometry(), total = geometries.reduce((n, g) => n + g.attributes.position.count, 0), index = [], part = new Float32Array(total); let v = 0;
  for (const n of names) { const { itemSize, array, normalized } = geometries[0].attributes[n], a = new array.constructor(total * itemSize); let o = 0; for (const g of geometries) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; } out.setAttribute(n, new THREE.BufferAttribute(a, itemSize, normalized)); }
  geometries.forEach((g, k) => { for (const i of g.index.array) index.push(v + i); part.fill(k, v, v += g.attributes.position.count); }); out.setAttribute('part', new THREE.BufferAttribute(part, 1)); out.setIndex(index); return out;
}

/* Band [in0, in1, out0, out1]: camera distances in world units between which a level fades in and out.
   Neighbouring levels share an edge and use the same noise; the 1.3 overlap hides pinholes where their surfaces differ. */
export function withBand(material, band, kit = false) {
  const inner = material.onBeforeCompile, key = material.customProgramCacheKey(), uniform = { value: new THREE.Vector4(...band) };
  material.band = uniform.value;
  material.onBeforeCompile = (s, r) => {
    inner.call(material, s, r); s.uniforms.lodBand = uniform; if (kit) pickPart(s);
    s.vertexShader = 'varying vec3 vLodP;varying vec2 vLodOut;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vLodOut=${kit ? 'pick.yz' : 'vec2(0.)'};
#ifdef USE_INSTANCING
vLodP=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
#else
vLodP=(modelMatrix*vec4(position,1.)).xyz;
#endif`);
    s.fragmentShader = 'varying vec3 vLodP;varying vec2 vLodOut;uniform vec4 lodBand;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{vec2 out_=vLodOut.y>0.?vLodOut:lodBand.zw;float d_=distance(vLodP,cameraPosition),n_=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
if(n_>=(d_-lodBand.x)/(lodBand.y-lodBand.x)*1.3||n_<(d_-out_.x)/(out_.y-out_.x)*1.3-.3)discard;}`);
  };
  material.customProgramCacheKey = () => (kit ? 'lod kit|' : 'lod|') + key; return material;
}

export function createView() {
  const m = new THREE.Matrix4(), origin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  const v = { cam: new THREE.Vector3(), target: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), sun: 0 };
  v.set = (cam, light) => {
    v.cam.copy(cam); v.target.copy(light.target.position); dir.copy(light.position).sub(v.target).normalize();
    m.lookAt(dir, origin, up); const x = v.right.x, z = v.right.z, y = v.up.y; v.right.setFromMatrixColumn(m, 0); v.up.setFromMatrixColumn(m, 1);
    if (Math.abs(x - v.right.x) + Math.abs(z - v.right.z) + Math.abs(y - v.up.y) > 1e-3) v.sun++; return v;
  };
  return v;
}

const C = new THREE.Vector3(), L = new THREE.Vector3(), Rt = new THREE.Vector3(), Up = new THREE.Vector3(), INV = new THREE.Matrix4(), BOX = new THREE.Box3();

/* One level of detail of many parts of a mesh. items: x, y, z, radius in the parent's space.
   Shadow casters go first in the buffer, so the shadow pass can stop after them. */
class Level {
  constructor({ parent, band, items, gone, cast = true, minStep = 12 }) {
    Object.assign(this, { parent, band, items, gone, cast, minStep }); this.n = items.length / 4; this.list = new Int32Array(this.n); this.count = this.casters = 0; this.enabled = this.dirty = true;
    this.camAt = new THREE.Vector3(); this.lightAt = new THREE.Vector3(); this.step = this.lightStep = 0; this.sun = -1; this.sphere = new THREE.Sphere(); BOX.makeEmpty();
    for (let i = 0; i < this.n; i++) { C.fromArray(items, i * 4); BOX.expandByPoint(C); } BOX.getCenter(this.sphere.center); let r = 0; for (let i = 0; i < this.n; i++) r = Math.max(r, C.fromArray(items, i * 4).distanceTo(this.sphere.center) + items[i * 4 + 3]); this.sphere.radius = r;
  }
  update(view) {
    if (!this.dirty && this.sun == view.sun && view.cam.distanceToSquared(this.camAt) < this.step ** 2 && view.target.distanceToSquared(this.lightAt) < this.lightStep ** 2) return;
    const { parent, items, band, sphere, gone } = this, dirty = this.dirty; parent.updateWorldMatrix(true, false); const K = parent.matrixWorld.getMaxScaleOnAxis(); INV.copy(parent.matrixWorld).invert();
    this.camAt.copy(view.cam); this.lightAt.copy(view.target); this.sun = view.sun; this.dirty = false;
    C.copy(view.cam).applyMatrix4(INV); L.copy(view.target).applyMatrix4(INV); Rt.copy(view.right).transformDirection(INV); Up.copy(view.up).transformDirection(INV);
    const D = C.distanceTo(sphere.center) * K, R = sphere.radius * K, step = this.step = Math.min(60, Math.max(this.minStep, (D - R) * .06, (D - R - band[3]) * .5, (band[0] - D - R) * .5));
    const inLight = (x, y, z, r, m) => { x -= L.x; y -= L.y; z -= L.z; const h = SHADOW_HALF / K + r + m; return Math.abs(x * Rt.x + y * Rt.y + z * Rt.z) < h && Math.abs(x * Up.x + y * Up.y + z * Up.z) < h; };
    const { center: q } = sphere, lit = this.cast && inLight(q.x, q.y, q.z, sphere.radius, 50 / K), margin = this.lightStep = lit ? 14 : 48;
    let n = 0, casters = 0, same = !dirty; const { list } = this;
    if (this.enabled && D - R < band[3] + step && D + R > band[0] - step) {
      const i0 = (band[0] - step) / K, o1 = (band[3] + step) / K, c0 = ((band[0] + band[1]) / 2 - step) / K, c1 = ((band[2] + band[3]) / 2 + step) / K, rest = [];
      for (let i = 0, k = 0; i < this.n; i++, k += 4) {
        if (gone?.[i]) continue; const x = items[k], y = items[k + 1], z = items[k + 2], r = items[k + 3], d = Math.hypot(x - C.x, y - C.y, z - C.z); if (d + r < i0 || d - r > o1) continue;
        if (lit && d + r >= c0 && d - r < c1 && inLight(x, y, z, r, margin / K)) { if (list[n] != i) { list[n] = i; same = false; } n++; } else rest.push(i);
      }
      casters = n; for (const i of rest) { if (list[n] != i) { list[n] = i; same = false; } n++; }
    }
    if (same && n == this.count && casters == this.casters) return; this.count = n; this.casters = casters; this.write(n);
  }
  bounds(n, out) { BOX.makeEmpty(); const { items, list } = this; for (let k = 0; k < n; k++) { const i = list[k] * 4, r = items[i + 3]; BOX.min.min(C.set(items[i] - r, items[i + 1] - r, items[i + 2] - r)); BOX.max.max(C.set(items[i] + r, items[i + 1] + r, items[i + 2] + r)); } return BOX.getBoundingSphere(out); }
}

/* Items are index ranges [start, count] of one geometry; only the ranges in use are copied to the GPU index. */
export class IndexLevel extends Level {
  constructor(o) {
    super(o); this.ranges = o.ranges; this.gone ||= new Uint8Array(this.n); const g = this.geometry = o.geometry; this.source = g.index.array; g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.source.length), 1).setUsage(THREE.DynamicDrawUsage)); g.boundingSphere = new THREE.Sphere(); g.setDrawRange(0, 0);
    const m = this.mesh = new THREE.Mesh(g, o.material); m.receiveShadow = true; m.visible = m.matrixAutoUpdate = false; m.onBeforeShadow = () => g.setDrawRange(0, this.shadowIndices); m.onAfterShadow = () => g.setDrawRange(0, this.indices); this.parent.add(m);
  }
  write(n) {
    const { source, ranges, list, geometry: g, mesh } = this, a = g.index.array; let p = 0; this.shadowIndices = 0;
    for (let k = 0; k < n; k++) { const i = list[k] * 2, s = ranges[i], c = ranges[i + 1]; a.set(source.subarray(s, s + c), p); p += c; if (k + 1 == this.casters) this.shadowIndices = p; }
    this.indices = p; mesh.visible = p > 0; mesh.castShadow = this.shadowIndices > 0; if (!p) return; g.index.addUpdateRange(0, p); g.index.needsUpdate = true; g.setDrawRange(0, p); this.bounds(n, g.boundingSphere);
  }
  use(band, material) { this.band = band; this.mesh.material = material; this.dirty = true; }
  hide(i) { this.gone[i] = 1; this.dirty = true; }
  meshes() { return [this.mesh]; }
  dispose() { this.geometry.dispose(); }
}


/* Instances of one prop on one map tile, in world coordinates; any number of pools may draw them. */
export class Scatter {
  constructor(matrices, colors, radius) {
    const n = this.n = matrices.length / 16; this.matrices = matrices; this.colors = colors; this.radius = radius; this.gone = new Uint8Array(n); this.pools = []; BOX.makeEmpty();
    for (let i = 0; i < n; i++) BOX.expandByPoint(C.fromArray(matrices, i * 16 + 12)); this.sphere = BOX.getBoundingSphere(new THREE.Sphere());
  }
  hide(i) { this.gone[i] = 1; for (const p of this.pools) p.dirty = true; }
  dispose() { for (const p of this.pools) p.remove(this); this.pools.length = 0; }
}

let refs = [0, 1].map(() => ({ entry: new Uint16Array(4096), item: new Uint32Array(4096) }));
const push = (k, n, e, i) => { let r = refs[k]; if (n == r.item.length) { const b = refs[k] = { entry: new Uint16Array(n * 2), item: new Uint32Array(n * 2) }; b.entry.set(r.entry); b.item.set(r.item); r = b; } r.entry[n] = e; r.item[n] = i; };

/* One draw call for one level of detail of many scatters. Shadow casters go first, as in Level. */
export class Pool {
  constructor({ parent, geometry, material, cast = true, receive = true, tint = true, kit = false, culled = false }) {
    Object.assign(this, { parent, geometry, material, cast, receive, tint, kit, culled }); this.band = material.band.toArray(); this.entries = []; this.count = this.casters = 0; this.dirty = false; this.enabled = true; this.mesh = null;
    this.step = Math.min(60, Math.max(6, this.band[0] * .08)); this.camAt = new THREE.Vector3(1e9); this.lightAt = new THREE.Vector3(1e9); this.sun = -1; this.sphere = new THREE.Sphere();
  }
  /* cast, part, out: per prop, for kits */
  add(scatter, { scale = 1, keep = null, part = 0, out = null, cast = true } = {}) { this.entries.push({ scatter, scale, keep, part, out: out || this.band.slice(2), cast }); scatter.pools.push(this); this.dirty = true; }
  remove(scatter) { this.entries = this.entries.filter(e => e.scatter != scatter); this.dirty = true; }
  stale(view) { return this.dirty || this.sun != view.sun || view.cam.distanceToSquared(this.camAt) > this.step ** 2 || this.cast && view.target.distanceToSquared(this.lightAt) > 196; }
  update(view) {
    this.camAt.copy(view.cam); this.lightAt.copy(view.target); this.sun = view.sun; this.dirty = false; const { band, entries } = this, slack = this.step * 1.5, { cam, target: t, right: a, up: b } = view; let n = 0, m = 0;
    if (this.enabled) for (let e = 0; e < entries.length; e++) {
      const { scatter: s, keep, out, cast } = entries[e], { center: q, radius: R } = s.sphere, D = q.distanceTo(cam), i0 = band[0] - slack, o1 = out[1] + slack; if (D + R < i0 || D - R > o1) continue;
      const M = s.matrices, c0 = (band[0] + band[1]) / 2 - slack, c1 = (out[0] + out[1]) / 2 + slack, h = SHADOW_HALF + s.radius + 20, lit = this.cast && cast && Math.abs((q.x - t.x) * a.x + (q.y - t.y) * a.y + (q.z - t.z) * a.z) < h + R && Math.abs((q.x - t.x) * b.x + (q.y - t.y) * b.y + (q.z - t.z) * b.z) < h + R;
      for (let i = 0, k = 12; i < s.n; i++, k += 16) {
        if (s.gone[i] || keep && !keep(i)) continue; const x = M[k], y = M[k + 1], z = M[k + 2], d = Math.sqrt((x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2); if (d < i0 || d > o1) continue;
        if (lit && d > c0 && d < c1 && Math.abs((x - t.x) * a.x + (y - t.y) * a.y + (z - t.z) * a.z) < h && Math.abs((x - t.x) * b.x + (y - t.y) * b.y + (z - t.z) * b.z) < h) push(0, n++, e, i); else push(1, m++, e, i);
      }
    }
    this.casters = n; this.count = n + m; if (!this.count) { if (this.mesh) this.mesh.visible = false; return; }
    if (!this.mesh || this.mesh.instanceMatrix.count < this.count) this.grow(this.count); this.fill(0, 0, n); this.fill(1, n, m);
    const { mesh } = this, sent = (q, size) => { if (q) { q.addUpdateRange(0, this.count * size); q.needsUpdate = true; } }; sent(mesh.instanceMatrix, 16); sent(mesh.instanceColor, 3); sent(this.kit && this.geometry.attributes.pick, 3);
    mesh.count = this.count; mesh.visible = true; mesh.castShadow = n > 0;
    if (this.culled) { BOX.makeEmpty(); const A = mesh.instanceMatrix.array; for (let i = 12; i < this.count * 16; i += 16) BOX.expandByPoint(C.fromArray(A, i)); BOX.expandByScalar(entries[0].scatter.radius); BOX.getBoundingSphere(this.sphere); }
  }
  grow(n) {
    if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); if (this.kit) this.geometry.dispose(); } const size = Math.ceil(n * 1.4) + 16, dyn = (T, k) => new T(new Float32Array(size * k), k).setUsage(THREE.DynamicDrawUsage), m = this.mesh = new THREE.InstancedMesh(this.geometry, this.material, size);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (this.tint) m.instanceColor = dyn(THREE.InstancedBufferAttribute, 3); if (this.kit) { this.geometry.setAttribute('pick', dyn(THREE.InstancedBufferAttribute, 3)); m.customDepthMaterial = kitDepth; } else shadowInstanced(m);
    m.matrixAutoUpdate = false; m.frustumCulled = this.culled; m.boundingSphere = this.sphere; m.receiveShadow = this.receive; m.onBeforeShadow = () => { m.count = this.casters; }; m.onAfterShadow = () => { m.count = this.count; }; this.parent.add(m);
  }
  fill(k, from, n) {
    const { entry, item } = refs[k], A = this.mesh.instanceMatrix.array, B = this.mesh.instanceColor?.array, P = this.kit && this.geometry.attributes.pick.array;
    for (let j = 0; j < n; j++) {
      const e = this.entries[entry[j]], s = e.scatter, i = item[j] * 16, o = (from + j) * 16, M = s.matrices, f = e.scale; for (let q = 0; q < 12; q++) A[o + q] = M[i + q] * f; for (let q = 12; q < 16; q++) A[o + q] = M[i + q];
      const c = (from + j) * 3; if (B) { const w = s.colors, u = item[j] * 3; B[c] = w ? w[u] : 1; B[c + 1] = w ? w[u + 1] : 1; B[c + 2] = w ? w[u + 2] : 1; } if (P) { P[c] = e.part; P[c + 1] = e.out[0]; P[c + 2] = e.out[1]; }
    }
  }
  dispose() { if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); } }
}
