import * as THREE from 'three';

const SHADOW_HALF = 130, NEVER = 1e9;
export const FULL = [-2, -1, NEVER, NEVER + 1];

/* Band [in0, in1, out0, out1]: camera distances in world units between which a level fades in and out.
   Neighbouring levels share an edge and use the same noise; the 1.3 overlap hides pinholes where their surfaces differ. */
export function withBand(material, band) {
  const inner = material.onBeforeCompile, key = material.customProgramCacheKey(), uniform = { value: new THREE.Vector4(...band) };
  material.band = uniform.value;
  material.onBeforeCompile = (s, r) => {
    inner.call(material, s, r); s.uniforms.lodBand = uniform;
    s.vertexShader = 'varying vec3 vLodP;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vLodP=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
#else
vLodP=(modelMatrix*vec4(position,1.)).xyz;
#endif`);
    s.fragmentShader = 'varying vec3 vLodP;uniform vec4 lodBand;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{float d_=distance(vLodP,cameraPosition),n_=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
if(n_>=(d_-lodBand.x)/(lodBand.y-lodBand.x)*1.3||n_<(d_-lodBand.z)/(lodBand.w-lodBand.z)*1.3-.3)discard;}`);
  };
  material.customProgramCacheKey = () => 'lod|' + key; return material;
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

/* One level of detail of many items sharing a parent. items: x, y, z, radius in the parent's space.
   Shadow casters go first in the buffer, so the shadow pass can stop after them. */
class Level {
  constructor({ parent, band, items, gone, cast = true, byCentre = false, keep = null, minStep = 12 }) {
    Object.assign(this, { parent, band, items, gone, cast, byCentre, keep, minStep }); this.n = items.length / 4; this.list = new Int32Array(this.n); this.count = this.casters = 0; this.enabled = true; this.dirty = true;
    this.camAt = new THREE.Vector3(); this.lightAt = new THREE.Vector3(); this.step = this.lightStep = 0; this.sun = -1; this.sphere = new THREE.Sphere(); BOX.makeEmpty();
    for (let i = 0; i < this.n; i++) { C.fromArray(items, i * 4); BOX.expandByPoint(C); } BOX.getCenter(this.sphere.center); let r = 0; for (let i = 0; i < this.n; i++) r = Math.max(r, C.fromArray(items, i * 4).distanceTo(this.sphere.center) + items[i * 4 + 3]); this.sphere.radius = r;
  }
  update(view) {
    if (!this.dirty && this.sun == view.sun && view.cam.distanceToSquared(this.camAt) < this.step ** 2 && view.target.distanceToSquared(this.lightAt) < this.lightStep ** 2) return;
    const { parent, items, band, sphere, gone, keep } = this, dirty = this.dirty; parent.updateWorldMatrix(true, false); const K = parent.matrixWorld.getMaxScaleOnAxis(); INV.copy(parent.matrixWorld).invert();
    this.camAt.copy(view.cam); this.lightAt.copy(view.target); this.sun = view.sun; this.dirty = false;
    C.copy(view.cam).applyMatrix4(INV); L.copy(view.target).applyMatrix4(INV); Rt.copy(view.right).transformDirection(INV); Up.copy(view.up).transformDirection(INV);
    const D = C.distanceTo(sphere.center) * K, R = sphere.radius * K, step = this.step = Math.min(60, Math.max(this.minStep, (D - R) * .06, (D - R - band[3]) * .5, (band[0] - D - R) * .5));
    const inLight = (x, y, z, r, m) => { x -= L.x; y -= L.y; z -= L.z; const h = SHADOW_HALF / K + r + m; return Math.abs(x * Rt.x + y * Rt.y + z * Rt.z) < h && Math.abs(x * Up.x + y * Up.y + z * Up.z) < h; };
    const { center: q } = sphere, lit = this.cast && inLight(q.x, q.y, q.z, sphere.radius, 50 / K), margin = this.lightStep = lit ? 14 : 48;
    let n = 0, casters = 0, same = !dirty; const { list } = this;
    if (this.enabled && D - R < band[3] + step && D + R > band[0] - step) {
      const i0 = (band[0] - step) / K, o1 = (band[3] + step) / K, c0 = ((band[0] + band[1]) / 2 - step) / K, c1 = ((band[2] + band[3]) / 2 + step) / K, rest = [];
      for (let i = 0, k = 0; i < this.n; i++, k += 4) {
        if (gone?.[i] || keep && !keep(i)) continue; const x = items[k], y = items[k + 1], z = items[k + 2], r = items[k + 3], d = Math.hypot(x - C.x, y - C.y, z - C.z), e = this.byCentre ? 0 : r;
        if (d + e < i0 || d - e > o1) continue;
        if (lit && d + e >= c0 && d - e < c1 && inLight(x, y, z, r, margin / K)) { if (list[n] != i) { list[n] = i; same = false; } n++; } else rest.push(i);
      }
      casters = n; for (const i of rest) { if (list[n] != i) { list[n] = i; same = false; } n++; }
    }
    if (same && n == this.count && casters == this.casters) return; this.count = n; this.casters = casters; this.write(n);
  }
  bounds(n, out) { BOX.makeEmpty(); const { items, list } = this; for (let k = 0; k < n; k++) { const i = list[k] * 4, r = items[i + 3]; BOX.min.min(C.set(items[i] - r, items[i + 1] - r, items[i + 2] - r)); BOX.max.max(C.set(items[i] + r, items[i + 1] + r, items[i + 2] + r)); } return BOX.getBoundingSphere(out); }
}

export class InstanceLevel extends Level {
  constructor(o) { super({ ...o, byCentre: true, minStep: 6 }); this.geometry = o.geometry; this.material = o.material; this.matrices = o.matrices; this.colors = o.colors; this.scale = o.scale || 1; this.receive = o.receive !== false; this.mesh = null; }
  write(n) {
    let m = this.mesh; if (!n) { if (m) m.visible = false; return; }
    if (!m || m.instanceMatrix.count < n) {
      if (m) { this.parent.remove(m); m.dispose(); } const size = Math.min(this.n, Math.ceil(n * 1.4) + 8);
      m = this.mesh = new THREE.InstancedMesh(this.geometry, this.material, size); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (this.colors) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
      m.receiveShadow = this.receive; m.boundingSphere = new THREE.Sphere(); m.onBeforeShadow = () => { m.count = this.casters; }; m.onAfterShadow = () => { m.count = this.count; }; this.parent.add(m);
    }
    const a = m.instanceMatrix.array, c = m.instanceColor?.array, { matrices: s, colors: t, list, scale } = this;
    for (let k = 0; k < n; k++) { const i = list[k] * 16, o = k * 16; for (let q = 0; q < 16; q++) a[o + q] = q < 12 ? s[i + q] * scale : s[i + q]; if (c) { const j = list[k] * 3; c[k * 3] = t[j]; c[k * 3 + 1] = t[j + 1]; c[k * 3 + 2] = t[j + 2]; } }
    m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; if (c) { m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true; }
    m.count = n; m.visible = true; m.castShadow = this.casters > 0; this.bounds(n, m.boundingSphere);
  }
  meshes() { return this.mesh ? [this.mesh] : []; }
  dispose() { this.mesh?.dispose(); }
}

/* Items are index ranges [start, count] of one geometry; only the ranges in use are copied to the GPU index. */
export class IndexLevel extends Level {
  constructor(o) {
    super(o); this.ranges = o.ranges; this.gone ||= new Uint8Array(this.n); const g = this.geometry = o.geometry; this.source = g.index.array; g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.source.length), 1).setUsage(THREE.DynamicDrawUsage)); g.boundingSphere = new THREE.Sphere(); g.setDrawRange(0, 0);
    const m = this.mesh = new THREE.Mesh(g, o.material); m.receiveShadow = true; m.visible = false; m.onBeforeShadow = () => g.setDrawRange(0, this.shadowIndices); m.onAfterShadow = () => g.setDrawRange(0, this.indices); this.parent.add(m);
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

/* The same instances drawn at several levels. levels: [{ geometry, material, band, cast, scale, keep }] */
export class Instances {
  constructor({ parent, matrices, colors = null, radius, levels, receive }) {
    const n = matrices.length / 16, items = new Float32Array(n * 4); for (let i = 0; i < n; i++) items.set([matrices[i * 16 + 12], matrices[i * 16 + 13], matrices[i * 16 + 14], radius], i * 4);
    this.gone = new Uint8Array(n); this.levels = levels.map(l => new InstanceLevel({ parent, items, matrices, colors, receive, gone: this.gone, ...l }));
  }
  update(view) { for (const l of this.levels) l.update(view); }
  hide(i) { this.gone[i] = 1; for (const l of this.levels) l.dirty = true; }
  set enabled(on) { for (const l of this.levels) if (l.enabled != on) { l.enabled = on; l.dirty = true; } }
  meshes() { return this.levels.flatMap(l => l.meshes()); }
  dispose() { for (const l of this.levels) l.dispose(); }
}
