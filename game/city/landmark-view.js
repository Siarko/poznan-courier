import * as THREE from 'three';
import { SITES, CH, meshChunk } from './landmarks.js';
import { gone, razed } from './edits.js';
import { matrixOf, tilted } from './pose.js';
import { REGATTA_COURSE } from './landmarks2.js';
import { VOXFRAG } from './voxel.js';
import { FULL, withBand, IndexLevel, Pool, Scatter } from './lod.js';
const { floor, min, max, abs, hypot, atan2, sin, cos, random, PI } = Math, rr = (a, b) => a + random() * (b - a), B = 4;

export function createLandmarks({ coarse = false, group, H, ground, K, at, addSol, unSol, hooks }) {
  const L = {}, FALL = [], NT = { value: 0 };
  const makeMat = () => { const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
  mat.onBeforeCompile = s => {
    s.uniforms.nt = NT; s.vertexShader = 'attribute float mt;varying vec3 vQ;varying vec3 vNo;varying float vT;varying float vH;attribute float vsc;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position*vsc;vNo=normal;vT=mt;vH=position.y;'); s.fragmentShader = 'varying vec3 vQ;varying vec3 vNo;varying float vT;varying float vH;uniform float nt;\n' + VOXFRAG + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 N_=normalize(vNo);vec3 q_=vQ+N_*-.02;float s_=abs(N_.x)>.5?q_.z:q_.x;float far_=clamp(1.3-length(fwidth(vQ))*1.1,0.,1.);
float pat=1.;
if(vT>.5&&vT<1.5){float r_=floor(q_.y/2.);vec3 b_=vec3(floor(s_/4.+mod(r_,2.)*.5),r_,floor(dot(q_,abs(N_))));pat=.88+.24*vh(b_+3.);}
else if(vT>1.5&&vT<2.5){float r_=floor(q_.y);vec3 b_=vec3(floor(s_/2.+mod(r_,2.)*.5),r_,floor(dot(q_,abs(N_))));pat=.8+.36*vh(b_+5.);}
else if(vT>2.5&&vT<3.5)pat=(.82+.34*vh(floor(q_)+9.))*(mod(floor(q_.y),2.)<.5?1.:.9);
else if(vT>5.5)pat=(.9+.2*vh(floor(q_/vec3(3.,5.,3.))+2.))*(mod(floor(s_),4.)<.5?.86:1.);
diffuseColor.rgb*=voxShade(vQ,N_)*mix(1.,pat,far_);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(vT>3.5&&vT<4.5)roughnessFactor=.22;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if(vT>3.5&&vT<4.5){float g_=vh(floor(vQ/vec3(9.,9.,9.))+11.);totalEmissiveRadiance+=vec3(1.,.64,.27)*nt*step(.5,g_)*(.3+.6*g_);}
else if(vT>4.5&&vT<5.5)totalEmissiveRadiance+=diffuseColor.rgb*(.12+nt*1.1);
else totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.78,.5)*nt*(.36*exp(-max(vH,0.)/16.)+.07);`);
  }; mat.customProgramCacheKey = () => 'landmark'; return mat; }, mat = makeMat(), matAll = withBand(makeMat(), FULL), mats = new Map();
  const bandMat = b => { const k = b.join(); return mats.get(k) || mats.set(k, withBand(makeMat(), b)).get(k); };
  const geom = (m, S) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(m.col, 3)); g.setAttribute('mt', new THREE.BufferAttribute(m.mt, 1)); g.setAttribute('vsc', new THREE.BufferAttribute(new Float32Array(m.mt.length).fill(1 / S), 1)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); return g; }, mesh = (m, S) => { const g = geom(m, S); g.computeBoundingSphere(); const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; return o; };

  /* the switch comes where a voxel of the coarser level is about 2 px (then 1 px) tall on a 1080p screen */
  const bandsOf = S => { const u = S * 1.3, round = v => Math.round(v / 20) * 20, a = [round(u * 780), round(u * 860)], b = [round(u * 2700), round(u * 2900)]; return [[-2, -1, ...a], [...a, ...b], [...b, ...FULL.slice(2)]]; };
  function levels(l, o) {
    const all = bandsOf(l.S); return [o, ...o.far].map((v, i) => { const items = new Float32Array(v.rg.length * 4), ranges = new Int32Array(v.rg.length * 2), h = CH / 2; v.rg.forEach(([x, y, z, s, n], k) => { items.set([(v.lo[0] + x * CH + h) * v.S, (v.lo[1] + y * CH + h) * v.S, (v.lo[2] + z * CH + h) * v.S, h * v.S * 1.733], k * 4); ranges.set([s, n], k * 2); }); return new IndexLevel({ parent: l.g, geometry: geom(v.big, l.S), material: bandMat(all[i]), band: all[i], items, ranges }); });
  }
  /* the coarse levels do not know about holes */
  function damaged(l) { if (l.dmg) return; l.dmg = true; l.big.use(matAll.band.toArray(), matAll); for (const q of l.levels.slice(1)) { q.enabled = false; q.dirty = true; } }
  /* Models from the atlas: one set of voxels and three draw calls for all placements of a shape, until a placement is hit and gets its own. */
  const shapes = new Map();
  function putShape(o) {
    ask.delete(o.k); if (![...Object.values(SITES)].some(s => s.shape == o.k)) return; const C = o.N.map(q => Math.ceil(q / B)), far = [0, 1, 2].map(i => max(abs(o.lo[i]), abs(o.lo[i] + o.N[i])) * o.S), sh = { o, C, reach: null, users: new Set(), radius: hypot(...far) }; sh.reach = flood({ ...o, C });
    sh.pools = [o, ...o.far].map((v, i) => { const geometry = geom(v.big, o.S); geometry.computeBoundingBox(); return new Pool({ parent: group, geometry, material: withBand(makeMat(), bandsOf(o.S)[i]), tint: false, culled: true, cast: !coarse }); }); shapes.set(o.k, sh);
  }
  function freeShape(k) { const sh = shapes.get(k); if (!sh) return; for (const p of sh.pools) { p.dispose(); p.geometry.dispose(); p.material.dispose(); } shapes.delete(k); }
  function putCopy(k, sh) { const { o } = sh, l = L[k] = { k, s: SITES[k], S: o.S, lo: o.lo, N: o.N, cells: o.cells, cnt: o.cnt, pal: o.pal, ty: o.ty, ch: new Map(), g: new THREE.Group(), levels: [], C: sh.C, reach: sh.reach, shape: sh, ready: false }; sh.users.add(k); towers(l); place(l); }
  function detach(l) {
    const { o } = l.shape; l.scatter?.dispose(); l.scatter = null; l.shape = null; l.cells = l.cells.slice(); l.cnt = l.cnt.slice(); l.levels = levels(l, o); l.big = l.levels[0]; o.rg.forEach(([x, y, z], i) => l.ch.set(x + ',' + y + ',' + z, i));
  }
  const leave = l => { l.scatter?.dispose(); l.scatter = null; for (const [k, sh] of shapes) if (sh.users.delete(l.k) && !sh.users.size) freeShape(k); };
  function put(o) {
    if (o.k.includes('@')) return putShape(o);
    const k = o.k, s = SITES[k], l = L[k] = { ...o, s, ch: new Map(), g: new THREE.Group(), ready: false }; l.levels = levels(l, o); l.big = l.levels[0]; l.far = null; o.rg.forEach(([x, y, z], i) => l.ch.set(x + ',' + y + ',' + z, i)); l.rg = null; l.C = l.N.map(q => Math.ceil(q / B)); l.cnt = o.cnt; l.reach = null; towers(l); place(l);
  }
  function towers(l) {
    const { s, N } = l; l.tow = s.tow.map(([u, v, R, y0]) => { const T = { u, v, R, y0, n: [] }; for (let y = 0; y < N[1]; y++) T.n.push(slice(l, T, y)); return T; });
  }
  const V3 = new THREE.Vector3(), M4 = new THREE.Matrix4();
  /* Puts a group where the model of a site stands; returns the height of its origin in metres and the rotation of a tilted one.
     The ground height is known only after the map tile has loaded, null until then. */
  function stand(g, s) {
    const k = K(), [c, q] = s.a, X = s.x * k, Z = s.z * k; if (!at(X, Z)?.ok) return null; let y = 0, n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const x = (s.x + i * s.r * .4) * k, z = (s.z + j * s.r * .4) * k; if (!at(x, z)?.ok) return null; y += ground(x, z); n++; } const gy = s.y ?? y / n / k, M = tilted(s) ? matrixOf({ ...s, rot: atan2(q, c) * 180 / PI }) : null; g.position.set(X, gy * k, Z); if (M) g.quaternion.setFromRotationMatrix(M4.set(M[0], M[1], M[2], 0, M[3], M[4], M[5], 0, M[6], M[7], M[8], 0, 0, 0, 0, 1)); else g.rotation.set(0, -atan2(q, c), 0); g.scale.setScalar(k * (s.scale ?? 1)); g.updateMatrixWorld(true); return [gy, M];
  }
  let veiled = null; const veil = k => { const old = veiled; veiled = k; for (const q of [old, k]) if (L[q]?.ready) place(L[q]); };
  function place(l) {
    const { s } = l, k = K(), [c, q] = s.a, X = s.x * k, Z = s.z * k, spot = stand(l.g, s); if (!spot) return; const size = s.scale ?? 1, V = l.V = l.S * size, M = l.R = spot[1]; l.gy = spot[0]; l.g.visible = l.k != veiled; if (l.shape) l.reach = M || size != 1 ? null : l.shape.reach; else if (!l.dmg) l.reach = null; if (!l.dmg) l.foot = null; group.add(l.g); if (l.shape) { l.scatter?.dispose(); l.scatter = new Scatter(new Float32Array(l.g.matrixWorld.elements), null, l.shape.radius * k * size); if (l.k != veiled) for (const p of l.shape.pools) p.add(l.scatter); } for (const q of l.levels) q.dirty = true;
    const u0 = l.lo[0] * V, u1 = u0 + l.N[0] * V, h0 = l.lo[1] * V, h1 = h0 + l.N[1] * V, v0 = l.lo[2] * V, v1 = v0 + l.N[2] * V, F = M || [c, 0, -q, 0, 1, 0, q, 0, c]; let a = 1e9, b = -1e9, d = 1e9, e = -1e9, f = 1e9, g = -1e9; for (const u of [u0, u1]) for (const h of [h0, h1]) for (const v of [v0, v1]) { const x = F[0] * u + F[1] * h + F[2] * v, y = F[3] * u + F[4] * h + F[5] * v, z = F[6] * u + F[7] * h + F[8] * v; a = min(a, x); b = max(b, x); d = min(d, z); e = max(e, z); f = min(f, y); g = max(g, y); } const hw = max(b - a, e - d) / 4 * k; if (l.sol && !l.sol.gone) unSol(l.sol); l.sol = { vx: l, x: X + (a + b) / 2 * k, z: Z + (d + e) / 2 * k, hx: hw, hz: hw, s: 0, c: 1, y0: (l.gy + f) * k, y1: (l.gy + g) * k }; addSol({}, [l.sol], false); l.ready = true;
  }
  /* world coordinates → fractional cells; R: rotation of a tilted model (null = only turned), V: size of its voxels in metres of the map */
  const T = [0, 0, 0], cell = (l, x, y, z) => {
    const k = K(), a = x / k - l.s.x, h = y / k - l.gy, b = z / k - l.s.z, { R, V, lo } = l; if (R) { T[0] = (R[0] * a + R[3] * h + R[6] * b) / V - lo[0]; T[1] = (R[1] * a + R[4] * h + R[7] * b) / V - lo[1]; T[2] = (R[2] * a + R[5] * h + R[8] * b) / V - lo[2]; return T; }
    const [c, q] = l.s.a; T[0] = (a * c + b * q) / V - lo[0]; T[1] = h / V - lo[1]; T[2] = (b * c - a * q) / V - lo[2]; return T;
  };
  const get = (l, i, j, k) => i < 0 || j < 0 || k < 0 || i >= l.N[0] || j >= l.N[1] || k >= l.N[2] ? 0 : l.cells[(k * l.N[1] + j) * l.N[0] + i];
  function solid(l, x, y, z, m = 0) { const [a, b, c] = cell(l, x, y, z), i = floor(a), j = floor(b), k = floor(c); if (get(l, i, j, k)) return true; if (m > .15) { const r = m / (l.V * K()); for (const [p, q, s] of [[r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r], [0, r, 0], [0, -r, 0]]) if (get(l, floor(a + p), floor(b + q), floor(c + s))) return true; } return false; }
  /* highest surface not above y; -1e9 when there is none or the point is inside a wall */
  function top(l, x, z, y) { if (l.R) return below(l, x, z, y); const [a, b, c] = cell(l, x, y, z), i = floor(a), k = floor(c); if (i < 0 || k < 0 || i >= l.N[0] || k >= l.N[2] || b < 0) return -1e9; let j = min(l.N[1] - 1, floor(b)), p = (k * l.N[1] + j) * l.N[0] + i; if (l.cells[p] && b < l.N[1]) return -1e9; for (; j >= 0; j--, p -= l.N[0]) if (l.cells[p]) { let h = (j + 1 + l.lo[1]) * l.V; const g = l.s.gl?.((a + l.lo[0]) * l.S, (c + l.lo[2]) * l.S), up = g * l.V / l.S; if (g != null && abs(h - up) < l.V * 1.3) h = up; return (h + l.gy) * K(); } return -1e9; }
  /* the same for a tilted model: walks down through its cells to the first solid one */
  function below(l, x, z, y) {
    const p = [...cell(l, x, y, z)], { R, N } = l, d = [-R[3], -R[4], -R[5]]; let t = 0, end = 1e9; for (let i = 0; i < 3; i++) { if (abs(d[i]) < 1e-9) { if (p[i] < 0 || p[i] >= N[i]) return -1e9; continue; } const u = -p[i] / d[i], v = (N[i] - p[i]) / d[i]; t = max(t, min(u, v)); end = min(end, max(u, v)); } if (t >= end) return -1e9;
    const e = t + 1e-6, at = p.map((v, i) => min(N[i] - 1, max(0, floor(v + d[i] * e)))), next = p.map((v, i) => abs(d[i]) < 1e-9 ? 1e9 : (at[i] + (d[i] > 0) - v) / d[i]); if (get(l, ...at)) return t > 0 ? y - t * l.V * K() : -1e9;
    for (;;) { const i = next[0] < next[1] ? next[0] < next[2] ? 0 : 2 : next[1] < next[2] ? 1 : 2; t = next[i]; if (t >= end) return -1e9; at[i] += Math.sign(d[i]); next[i] += 1 / abs(d[i]); if (get(l, at[0], at[1], at[2])) return y - t * l.V * K(); }
  }
  /* sphere of radius ra: normal and depth; skips voxels below `low` (low steps) */
  /* a tilted surface this level (cosine) is left to the wheels: skipping its low voxels would turn a ramp into a wall */
  const SLOPE = .8;
  const HIT = { n: new THREE.Vector3(), pen: 0 };
  function touch(l, x, y, z, ra, low) {
    if (l.R && low != null) { const q = touch(l, x, y, z, ra); if (!q || q.n.y > SLOPE) return null; }
    const [a, b, c] = cell(l, x, y, z), sc = l.V * K(), r = ra / sc, { R } = l, step = low == null || !R ? -1e9 : (low / K() - l.gy) / l.V, wide = R && (abs(R[3]) + abs(R[4]) + abs(R[5])) / 2, gl = R ? null : l.s.gl?.((a + l.lo[0]) * l.S, (c + l.lo[2]) * l.S), lj = max(low == null || R ? -1e9 : cell(l, x, low, z)[1], gl == null ? -1e9 : gl / l.S - l.lo[1] + 2.2); cell(l, x, y, z); let nx = 0, ny = 0, nz = 0, pen = 0, ins = 0; for (let k = floor(c - r); k <= floor(c + r); k++) for (let j = floor(b - r); j <= floor(b + r); j++) { if (j + 1 <= lj) continue; for (let i = floor(a - r); i <= floor(a + r); i++) { if (!get(l, i, j, k) || R && R[3] * (i + l.lo[0] + .5) + R[4] * (j + l.lo[1] + .5) + R[5] * (k + l.lo[2] + .5) + wide <= step) continue; const px = a - max(i, min(a, i + 1)), py = b - max(j, min(b, j + 1)), pz = c - max(k, min(c, k + 1)), d = hypot(px, py, pz); if (d >= r) continue; if (d < 1e-3) { ins = 1; const e = [a - i - .5, b - j - .5, c - k - .5]; nx += e[0]; ny += e[1]; nz += e[2]; pen = max(pen, r); continue; } const w = (r - d) / d; nx += px * w; ny += py * w; nz += pz * w; pen = max(pen, r - d); } } if (!pen) return null;
    const q = hypot(nx, ny, nz); if (q < 1e-4) { nx = 0; ny = 1; nz = 0; } else { nx /= q; ny /= q; nz /= q; } if (R) HIT.n.set(R[0] * nx + R[1] * ny + R[2] * nz, R[3] * nx + R[4] * ny + R[5] * nz, R[6] * nx + R[7] * ny + R[8] * nz); else { const [e, f] = l.s.a; HIT.n.set(nx * e - nz * f, ny, nx * f + nz * e); } HIT.pen = pen * sc; HIT.ins = ins; return HIT;
  }
  const slice = (l, t, y) => { if (y < 0 || y >= l.N[1]) return 0; let n = 0; const r = t.R / l.S, a = t.u / l.S - l.lo[0], c = t.v / l.S - l.lo[2]; for (let k = max(0, floor(c - r)); k <= min(l.N[2] - 1, c + r); k++) for (let i = max(0, floor(a - r)); i <= min(l.N[0] - 1, a + r); i++) if (l.cells[(k * l.N[1] + y) * l.N[0] + i] > 1) n++; return n; };
  /* blocks held by the ones that stand on the ground */
  function flood(l) {
    const [X, Y, Z] = l.C, c = l.cnt, o = new Uint8Array(c.length), q = new Int32Array(c.length), XY = X * Y, V = l.V ?? l.S, { R } = l; let n = 0; const y0 = R ? Y : min(Y, Math.ceil((.6 / V - l.lo[1]) / B)), foot = R && ((x, y, z) => (R[3] * ((x + .5) * B + l.lo[0]) + R[4] * ((y + .5) * B + l.lo[1]) + R[5] * ((z + .5) * B + l.lo[2]) - (abs(R[3]) + abs(R[4]) + abs(R[5])) * B / 2) * V); 
    /* a tilted model stands on its lowest blocks, and falls when they are gone */
    if (R && l.foot == null) { let low = 1e9; for (let i = 0; i < c.length; i++) if (c[i] > 5) low = min(low, foot(i % X, (i / X | 0) % Y, i / XY | 0)); l.foot = max(.6, low + V * B); }
    for (let z = 0; z < Z; z++) for (let y = 0; y < y0; y++) for (let x = 0; x < X; x++) { const i = z * XY + y * X + x; if (c[i] > 5 && (!R || foot(x, y, z) <= l.foot)) { o[i] = 1; q[n++] = i; } } for (let h = 0; h < n; h++) { const i = q[h], x = i % X, y = (i / X | 0) % Y, z = i / XY | 0, t = j => { if (!o[j] && c[j] > 5) { o[j] = 1; q[n++] = j; } }; if (x) t(i - 1); if (x < X - 1) t(i + 1); if (y) t(i - X); if (y < Y - 1) t(i + X); if (z) t(i - XY); if (z < Z - 1) t(i + XY); } return o;
  }
  const world = (l, i, j, k, o = new THREE.Vector3()) => { const u = (i + l.lo[0] + .5) * l.V, h = (j + l.lo[1] + .5) * l.V, v = (k + l.lo[2] + .5) * l.V, [c, q] = l.s.a, s = K(), { R } = l; return R ? o.set((l.s.x + R[0] * u + R[1] * h + R[2] * v) * s, (l.gy + R[3] * u + R[4] * h + R[5] * v) * s, (l.s.z + R[6] * u + R[7] * h + R[8] * v) * s) : o.set((l.s.x + u * c - v * q) * s, (l.gy + h) * s, (l.s.z + u * q + v * c) * s); };
  function remesh(l, dirty) { for (const k of dirty) { const m = l.ch.get(k); if (m != null) { if (m.isMesh) { l.g.remove(m); m.geometry.dispose(); } else l.big.hide(m); l.ch.delete(k); } const d = meshChunk(l, ...k.split(',').map(Number)); if (d) { const q = mesh(d, l.S); q.castShadow = l.shadow !== false; l.g.add(q); l.ch.set(k, q); q.updateMatrixWorld(true); } } }
  const mark = (l, D, i, j, k) => { const a = floor(i / CH), b = floor(j / CH), c = floor(k / CH); D.add(a + ',' + b + ',' + c); if (i % CH == 0 && a) D.add((a - 1) + ',' + b + ',' + c); if (i % CH == CH - 1) D.add((a + 1) + ',' + b + ',' + c); if (j % CH == 0 && b) D.add(a + ',' + (b - 1) + ',' + c); if (j % CH == CH - 1) D.add(a + ',' + (b + 1) + ',' + c); if (k % CH == 0 && c) D.add(a + ',' + b + ',' + (c - 1)); if (k % CH == CH - 1) D.add(a + ',' + b + ',' + (c + 1)); };
  function hit(l, p, r) { // r in city metres
    l.reach ||= flood(l); const [a, b, c] = cell(l, p.x, p.y, p.z), R = r / l.V, R1 = R + 1.3 / l.V, D = new Set(), out = []; let n = 0; const { N } = l; let { cells } = l; for (let k = max(0, floor(c - R1)); k <= min(N[2] - 1, c + R1); k++) for (let j = max(0, floor(b - R1)); j <= min(N[1] - 1, b + R1); j++) for (let i = max(0, floor(a - R1)); i <= min(N[0] - 1, a + R1); i++) { const q = (k * N[1] + j) * N[0] + i, id = cells[q]; if (!id) continue; const d = hypot(i + .5 - a, j + .5 - b, k + .5 - c); if (d > (id == 1 ? R1 : l.ty[id] == 4 ? R + 1.5 : R * (.82 + random() * .3))) continue; if (l.shape) { detach(l); cells = l.cells; } cells[q] = 0; if (id > 1) { l.cnt[(floor(k / B) * l.C[1] + floor(j / B)) * l.C[0] + floor(i / B)]--; n++; if (id > 1) out.push(i, j, k, id); } mark(l, D, i, j, k); }
    if (!D.size) return 0; damaged(l); if (n) { remesh(l, D); const cap = min(90, n), s = l.V * K(); for (let i = 0; i < cap; i++) { const q = (random() * out.length / 4 | 0) * 4, w = world(l, out[q], out[q + 1], out[q + 2], V3), dx = w.x - p.x, dy = w.y - p.y, dz = w.z - p.z, d = hypot(dx, dy, dz) || 1, v = rr(3, 10); hooks.debris?.add(w.x, w.y, w.z, dx / d * v + rr(-3, 3), abs(dy / d) * v + rr(1, 6), dz / d * v + rr(-3, 3), s * rr(.8, 1.5), l.pal[out[q + 3]], random() < .25 ? rr(.4, 1) : 0, rr(3, 6)); } hooks.dust?.(p.x, p.y, p.z, r); support(l, p, b); } else remesh(l, D); return n;
  }
  function support(l, p, by) {
    const [X, Y, Z] = l.C, XY = X * Y; let kill = null; // a slender tower falls once one of its layers has too little wall left
    const [a, , c] = cell(l, p.x, p.y, p.z), hu = (a + l.lo[0]) * l.S, hv = (c + l.lo[2]) * l.S; for (const t of l.tow) { if (t.down || hypot(hu - t.u, hv - t.v) > t.R + 3 || (by + l.lo[1]) * l.S < t.y0) continue; const j0 = floor(by); for (let j = j0 - 3; j <= j0 + 3; j++) if (t.n[j] > 20 && slice(l, t, j) < t.n[j] * .5) { t.down = true; kill = { t, j: floor(j / B) + 1 }; break; } if (kill) break; }
    const now = flood(l), fall = []; if (kill) { const { t, j } = kill, r = t.R / l.S / B + .6, cu = (t.u / l.S - l.lo[0]) / B, cv = (t.v / l.S - l.lo[2]) / B; for (let z = 0; z < Z; z++) for (let y = j; y < Y; y++) for (let x = 0; x < X; x++) if (abs(x + .5 - cu) < r && abs(z + .5 - cv) < r) now[z * XY + y * X + x] = 0; }
    let x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1, y0 = 1e9; for (let i = 0; i < now.length; i++) if (l.reach[i] && !now[i]) { fall.push(i); const x = i % X, y = (i / X | 0) % Y, z = i / XY | 0; x0 = min(x0, x); x1 = max(x1, x); z0 = min(z0, z); z1 = max(z1, z); y0 = min(y0, y); } if (!fall.length) return; for (let i = 0; i < now.length; i++) if (!l.reach[i] && l.cnt[i]) { const x = i % X, y = (i / X | 0) % Y, z = i / XY | 0; if (x >= x0 - 1 && x <= x1 + 1 && z >= z0 - 1 && z <= z1 + 1 && y >= y0) fall.push(i); }
    { // an empty interior (backdrop only, no walls) falls together with the walls
      const F_ = new Set(fall), any = i => { const x = i % X * B, y = (i / X | 0) % Y * B, z = (i / XY | 0) * B; for (let k = z; k < min(l.N[2], z + B); k++) for (let j = y; j < min(l.N[1], y + B); j++) for (let q = x; q < min(l.N[0], x + B); q++) if (l.cells[(k * l.N[1] + j) * l.N[0] + q]) return true; return false; }; const { t } = kill || {}, r = t && t.R / l.S / B + .6, cu = t && (t.u / l.S - l.lo[0]) / B, cv = t && (t.v / l.S - l.lo[2]) / B;
      for (let h = 0; h < fall.length; h++) { const i = fall[h], x = i % X, y = (i / X | 0) % Y, z = i / XY | 0; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const p = x + a, q = y + b, w = z + c; if (p < x0 || p > x1 || w < z0 || w > z1 || q < y0 || q >= Y || t && (abs(p + .5 - cu) >= r || abs(w + .5 - cv) >= r)) continue; const j = w * XY + q * X + p; if (F_.has(j) || now[j] || l.cnt[j] || !any(j)) continue; F_.add(j); fall.push(j); } } }
    l.reach = now; drop(l, fall, p, kill);
  }
  function drop(l, blocks, p, kill) {
    const [X, Y] = l.C, { N, cells } = l, D = new Set(); let a = [1e9, 1e9, 1e9], b = [-1, -1, -1]; for (const q of blocks) { const c = [q % X, (q / X | 0) % Y, q / (X * Y) | 0]; for (let i = 0; i < 3; i++) { a[i] = min(a[i], c[i]); b[i] = max(b[i], c[i]); } } a = a.map(v => v * B); b = b.map((v, i) => min(N[i], v * B + B)); const M = b.map((v, i) => v - a[i]), sub = { S: l.S, lo: l.lo.map((v, i) => v + a[i]), N: M, cells: new Uint8Array(M[0] * M[1] * M[2]), pal: l.pal, ty: l.ty }, ls = []; let n = 0;
    for (const q of blocks) { const bx = q % X, by = (q / X | 0) % Y, bz = q / (X * Y) | 0; l.cnt[q] = 0; for (let k = bz * B; k < min(N[2], bz * B + B); k++) for (let j = by * B; j < min(N[1], by * B + B); j++) for (let i = bx * B; i < min(N[0], bx * B + B); i++) { const w = (k * N[1] + j) * N[0] + i, id = cells[w]; if (!id) continue; cells[w] = 0; sub.cells[((k - a[2]) * M[1] + j - a[1]) * M[0] + i - a[0]] = id; mark(l, D, i, j, k); if (id > 1) { n++; if (random() < .12 || n < 60) ls.push([i, j, k, id]); } } } remesh(l, D); if (!n) return;
    const { R } = l, s = l.V * K(), side = i => (abs(R[i]) * M[0] + abs(R[i + 1]) * M[1] + abs(R[i + 2]) * M[2]) * s, base = world(l, (a[0] + b[0]) / 2, R ? (a[1] + b[1]) / 2 : a[1], (a[2] + b[2]) / 2), h = R ? side(3) : M[1] * s, w = R ? max(side(0), side(6)) : max(M[0], M[2]) * s; if (R) base.y -= h / 2; if (n < 260) { burst(l, ls, 4, null); return; }
    const g = new THREE.Group(), o = new THREE.Group(); for (let z = 0; z * CH < M[2]; z++) for (let y = 0; y * CH < M[1]; y++) for (let x = 0; x * CH < M[0]; x++) { const m = meshChunk(sub, x, y, z); if (m) o.add(mesh(m, l.S)); } const dx = p.x - base.x, dz = p.z - base.z, d = hypot(dx, dz) || 1, dir = new THREE.Vector3(dx / d, 0, dz / d), piv = base.clone().addScaledVector(dir, min(w * .35, 5)); g.position.copy(piv); const inv = new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z); o.matrixAutoUpdate = false; o.matrix.copy(inv).multiply(l.g.matrixWorld); g.add(o); hooks.scene.add(g); g.updateMatrixWorld(true);
    FALL.push({ l, g, ls, piv, dir, ax: new THREE.Vector3(dir.z, 0, -dir.x), th: 0, om: kill ? .12 : .05, v: 0, y: 0, h, w, slim: h > w * 1.25, n, tk: 0 }); hooks.rumble?.(base, min(2, .6 + n / 9000)); hooks.fell?.(l.s.n, n, !!kill);
  }
  function burst(l, ls, v, f) { const s = l.V * K(), q = new THREE.Vector3(), cap = min(ls.length, f ? 1100 : 160); for (let i = 0; i < cap; i++) { const c = ls[random() * ls.length | 0]; world(l, c[0], c[1], c[2], q); if (f) { q.sub(f.piv).applyAxisAngle(f.ax, f.th).add(f.piv); q.y += f.y; } const h = f ? f.om * hypot(q.x - f.piv.x, q.z - f.piv.z) * .3 : 0; hooks.debris?.add(q.x, max(q.y, H(q.x, q.z) + .4), q.z, rr(-v, v) + (f ? f.dir.x * h : 0), rr(1, v * 1.3), rr(-v, v) + (f ? f.dir.z * h : 0), s * rr(1, f ? 2.6 : 1.6), l.pal[c[3]], 0, rr(5, 11)); } }
  const P = new THREE.Vector3(); function tick(dt) {
    for (let i = FALL.length - 1; i >= 0; i--) { const f = FALL[i]; if (f.slim) f.om += (.28 + sin(min(f.th, 1.5)) * 1.5 * 20 / f.h) * dt; else { f.v += 14 * dt; f.y -= f.v * dt; f.om = .06; } f.th += f.om * dt; f.g.position.y = f.piv.y + f.y; f.g.quaternion.setFromAxisAngle(f.ax, f.th); f.g.updateMatrixWorld(true); let end = f.th > 1.62 || -f.y > f.h + 40; for (const t of f.slim ? [.3, .5, .7, .85, 1] : [0]) { P.set(0, f.h * t, 0).applyAxisAngle(f.ax, f.th).add(f.piv); P.y += f.y; const low = f.w * .35 * sin(min(1.57, f.th)); if (P.y - low < H(P.x, P.z) + .3) { end = true; break; } }
      if ((f.tk -= dt) < 0) { f.tk = .08; hooks.dust?.(f.piv.x + rr(-3, 3), f.piv.y, f.piv.z + rr(-3, 3), 2.5); } if (!end) continue; burst(f.l, f.ls, 9, f); hooks.scene.remove(f.g); f.g.traverse(o => o.geometry?.dispose()); FALL.splice(i, 1); for (const t of f.slim ? [.25, .5, .75, 1] : [0]) { P.set(0, f.h * t, 0).applyAxisAngle(f.ax, f.th).add(f.piv); P.y = H(P.x, P.z) + 2; hooks.dust?.(P.x, P.y, P.z, 7); if (f.slim) hooks.smash?.(P.clone(), 3.2, 1.6); } hooks.rumble?.(P, 2); }
  }
  let buoys = null; function regatta(x, z) {
    const k = K(), [ax, az, bx, bz, nl, dl, st, wy] = REGATTA_COURSE, d = hypot((ax + bx) / 2 * k - x, (az + bz) / 2 * k - z); if (buoys && buoys.k != k) { group.remove(buoys); buoys.dispose(); buoys = null; } if (d > 3200 * k / 1.3) { if (buoys) buoys.visible = false; return; }
    if (!buoys) { const L = hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, n = floor(L / st) + 1, m = new THREE.InstancedMesh(new THREE.BoxGeometry(.9, .9, .9), new THREE.MeshStandardMaterial({ roughness: .5 }), n * nl), M = new THREE.Matrix4(), c = new THREE.Color(); let i = 0; for (let a = 0; a < n; a++) for (let b = 0; b < nl; b++, i++) { const o = (b - (nl - 1) / 2) * dl; M.makeScale(k, k, k).setPosition((ax + ux * a * st - uz * o) * k, (wy + .25) * k, (az + uz * a * st + ux * o) * k); m.setMatrixAt(i, M); m.setColorAt(i, c.set(a * st < 260 ? '#d2381f' : a % 10 ? '#f2efe6' : '#e8a91c')); } m.k = k; m.frustumCulled = false; m.matrixAutoUpdate = false; buoys = m; group.add(m); } buoys.visible = true;
  }
  function drop1(k) { const l = L[k]; if (l.sol && !l.sol.gone) unSol(l.sol); group.remove(l.g); for (const m of l.g.children) m.geometry.dispose(); delete L[k]; if (l.s.shape) leave(l); ask.delete(k); }
  let ck = 0; function update(x, z, far = 1e9) { if (ck++ % 20) return; regatta(x, z); let dmg = 0; for (const k in L) { const l = L[k], d = hypot(l.s.x * K() - x, l.s.z * K() - z);
    // a few damaged models are kept so that holes do not vanish on return
    if (d > far && !(l.dmg && dmg++ < 4)) { drop1(k); continue; } if (!l.ready) { place(l); continue; } const sh = d < 650; if (sh !== l.shadow) { l.shadow = sh; for (const m of l.ch.values()) if (m.isMesh) m.castShadow = sh; } l.g.visible = d < 3600 && k != veiled; } }
  /* what to build next; copies of a shape that is ready are put in place at once */
  const want = (x, z, far) => { let b = null, bd = far; for (const k in SITES) { const { shape } = SITES[k], sh = shapes.get(shape); if (L[k] || ask.has(shape || k) || gone.sites.has(k) || razed.has(k) || SITES[k].away) continue; const d = hypot(SITES[k].x - x, SITES[k].z - z); if (d >= (sh ? far : bd)) continue; if (sh) { putCopy(k, sh); continue; } bd = d; b = shape || k; } return b && [b, bd]; }, ask = new Set();
  const lod = view => { for (const k in L) if (L[k].ready && L[k].g.visible) for (const q of L[k].levels) q.update(view); for (const sh of shapes.values()) for (const p of sh.pools) if (p.stale(view)) p.update(view); };
  /* veil: hides one model while the editor draws it itself, null shows it again; piece: a mesh of a part made by meshChunk */
  return { L, shapes, stand, veil, piece: mesh, remove: drop1, move(k) { L[k].ready = false; place(L[k]); }, put, lod, want, ask, solid, top, touch, hit, tick, update, setTime(t) { NT.value = t.st ? 1 : t.sun[1] < .4 ? .3 : 0; }, rescale() { for (const k in L) { const l = L[k]; l.scatter?.dispose(); l.scatter = null; if (l.sol && !l.sol.gone) unSol(l.sol); group.remove(l.g); l.ready = false; } } };
}
