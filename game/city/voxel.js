import * as THREE from 'three';

/* the colour key is a palette index; 1 = interior */
export function voxelize(geo, size) {
  const P = geo.attributes.position, C = geo.attributes.color, I = geo.index, n = I ? I.count : P.count, a = new THREE.Vector3(), b = a.clone(), c = a.clone(), S = size;
  geo.computeBoundingBox(); const B = geo.boundingBox, lo = [B.min.x, B.min.y, B.min.z].map(v => Math.round(v / S) - 1), hi = [B.max.x, B.max.y, B.max.z].map(v => Math.round(v / S) + 1), N = lo.map((v, i) => hi[i] - v + 1), cells = new Uint8Array(N[0] * N[1] * N[2]), pal = [[0, 0, 0], [.035, .033, .032]], keys = new Map(), at = (x, y, z) => ((z - lo[2]) * N[1] + (y - lo[1])) * N[0] + x - lo[0];
  for (let i = 0; i < n; i += 3) {
    const q = k => I ? I.getX(i + k) : i + k, A = q(0); a.fromBufferAttribute(P, A); b.fromBufferAttribute(P, q(1)); c.fromBufferAttribute(P, q(2));
    const col = C ? [C.getX(A), C.getY(A), C.getZ(A)] : [.5, .5, .5], k = col.map(v => Math.round(v * 60)).join(); let id = keys.get(k); if (id == null) { id = Math.min(255, pal.length); if (pal.length < 256) pal.push(col); keys.set(k, id); }
    const nu = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (S * .42)));
    for (let u = 0; u <= nu; u++) for (let v = 0; v <= nu - u; v++) { const w = nu - u - v, x = (a.x * u + b.x * v + c.x * w) / nu, y = (a.y * u + b.y * v + c.y * w) / nu, z = (a.z * u + b.z * v + c.z * w) / nu; cells[at(Math.round(x / S), Math.round(y / S), Math.round(z / S))] = id; }
  }
  // flood from outside; empty cells the air did not reach are interior
  const out = new Uint8Array(cells.length), st = [0]; out[0] = 1; const [X, Y] = N, XY = X * Y;
  while (st.length) { const i = st.pop(), x = i % X, y = (i / X | 0) % Y, z = i / XY | 0; for (const [ok, j] of [[x > 0, i - 1], [x < X - 1, i + 1], [y > 0, i - X], [y < Y - 1, i + X], [z > 0, i - XY], [z < N[2] - 1, i + XY]]) if (ok && !out[j] && !cells[j]) { out[j] = 1; st.push(j); } }
  for (let i = 0; i < cells.length; i++) if (!cells[i] && !out[i]) cells[i] = 1;
  return { S, lo, N, cells, pal };
}
export const cloneVox = v => ({ ...v, cells: v.cells.slice() });

export function meshVox(v) {
  const { S, lo, N, cells, pal } = v, pos = [], nor = [], col = [], vs = [], idx = [], st = [1, N[0], N[0] * N[1]];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, w = (d + 2) % 3, Nu = N[u], Nw = N[w], mask = new Uint8Array(Nu * Nw);
    for (const s of [-1, 1]) for (let k = 0; k < N[d]; k++) {
      let any = 0; for (let j = 0; j < Nw; j++) for (let i = 0; i < Nu; i++) { const p = k * st[d] + i * st[u] + j * st[w], c = cells[p], o = k + s < 0 || k + s >= N[d] ? 0 : cells[p + s * st[d]]; mask[j * Nu + i] = c && !o ? c : 0; any |= mask[j * Nu + i]; }
      if (!any) continue;
      for (let j = 0; j < Nw; j++) for (let i = 0; i < Nu; i++) {
        const c = mask[j * Nu + i]; if (!c) continue; let a = 1, b = 1; while (i + a < Nu && mask[j * Nu + i + a] == c) a++; grow: while (j + b < Nw) { for (let q = 0; q < a; q++) if (mask[(j + b) * Nu + i + q] != c) break grow; b++; }
        for (let y = 0; y < b; y++) mask.fill(0, (j + y) * Nu + i, (j + y) * Nu + i + a);
        const base = pos.length / 3, P = (x, y) => { const p = [0, 0, 0]; p[d] = (lo[d] + k + s * .5) * S; p[u] = (lo[u] + x - .5) * S; p[w] = (lo[w] + y - .5) * S; pos.push(...p); const n = [0, 0, 0]; n[d] = s * 127; nor.push(...n, 0); col.push(...pal[c]); vs.push(S); };
        P(i, j); P(i + a, j); P(i + a, j + b); P(i, j + b); s > 0 ? idx.push(base, base + 1, base + 2, base, base + 2, base + 3) : idx.push(base, base + 2, base + 1, base, base + 3, base + 2); i += a - 1;
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('vs', new THREE.Float32BufferAttribute(vs, 1)); g.setIndex(idx); return g;
}
export const voxGeo = (geo, size) => meshVox(voxelize(geo, size));

/* local coordinates; each(x,y,z,color) receives the removed voxels */
export function carve(v, p, r, each, keep = 0) {
  const { S, lo, N, cells, pal } = v; let n = 0;
  for (let z = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++) { const i = (z * N[1] + y) * N[0] + x, c = cells[i]; if (!c) continue; const X = (x + lo[0]) * S, Y = (y + lo[1]) * S, Z = (z + lo[2]) * S, d = p ? Math.hypot(X - p.x, Y - p.y, Z - p.z) : 0; if (p && d > r * (.75 + Math.random() * .45)) continue; if (keep && Math.random() < keep) continue; cells[i] = 0; n++; each?.(X, Y, Z, pal[c], c); }
  return n;
}

const GLSL = `float vh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}\n`;
export const VOXFRAG = GLSL + `vec3 voxShade(vec3 q,vec3 n){vec3 a=abs(n);vec3 c=floor(q+.5-n*.02);vec3 f=abs(fract(q+.5)-.5)*2.;f=mix(f,vec3(0.),step(.5,a));float e=max(f.x,max(f.y,f.z)),w=max(length(fwidth(q)),1e-4),k=clamp(1.25-w*3.2,0.,1.);return vec3((.9+.17*vh(c+7.))*mix(1.,mix(1.,.74,smoothstep(.86-w,.93+w,e)),k));}\n`;
export function voxMaterial(o = {}, dark = 1) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, ...o });
  m.onBeforeCompile = s => { s.vertexShader = 'attribute float vs;varying vec3 vQ;varying vec3 vNo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position/vs;vNo=normal;'); s.fragmentShader = 'varying vec3 vQ;varying vec3 vNo;\n' + VOXFRAG + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb*=voxShade(vQ,normalize(vNo))*${dark.toFixed(2)};`); };
  m.customProgramCacheKey = () => 'vox' + dark; return m;
}

/* three.js rebuilds the program parameters every time one material alternates between plain, instanced and tinted instanced meshes, so each kind gets its own depth material (and the callers keep separate colour materials) */
const depthMaterial = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), DEPTH = { plain: depthMaterial(), tinted: depthMaterial() };
export const shadowInstanced = m => { m.customDepthMaterial = m.instanceColor ? DEPTH.tinted : DEPTH.plain; return m; };

export function createDebris({ scene, max, ground }) {
  const g = new THREE.BoxGeometry(1, 1, 1), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .8 }), max), D = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(); m.frustumCulled = false; m.castShadow = true; m.count = 0; m.setColorAt(0, c); shadowInstanced(m); scene.add(m); let head = 0;
  return {
    list: D, add(x, y, z, vx, vy, vz, size, col, hot = 0, life = 4) { const o = { x, y, z, vx, vy, vz, s: size, c: col, hot, l: life, L: life, rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - .5) * 14, wy: (Math.random() - .5) * 14, g: null, t: Math.random() * .15 | 0 }; if (D.length < max) D.push(o); else D[head = (head + 1) % max] = o; },
    update(dt) {
      let n = 0; for (let i = D.length - 1; i >= 0; i--) if (D[i].l <= 0) { D[i] = D[D.length - 1]; D.pop(); }
      for (const o of D) {
        o.l -= dt; o.vy -= 20 * dt; const k = Math.exp(-.35 * dt); o.vx *= k; o.vz *= k; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (o.g == null || (o.t -= dt) < 0) { o.t = .22 + Math.random() * .1; o.g = ground(o.x, o.z, o.y + 1.5); }
        if (o.y < o.g + o.s * .4) { o.y = o.g + o.s * .4; if (o.vy < -3) { o.vy *= -.34; o.vx *= .62; o.vz *= .62; o.wx *= .5; o.wy *= .5; } else { o.vy = 0; const f = Math.exp(-5 * dt); o.vx *= f; o.vz *= f; o.wx = o.wy = 0; o.rx = Math.round(o.rx / 1.5708) * 1.5708; } }
        o.rx += o.wx * dt; o.ry += o.wy * dt; o.hot = Math.max(0, o.hot - dt * 1.3); const z = o.s * Math.min(1, o.l * 1.8); m.setMatrixAt(n, M.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e.set(o.rx, o.ry, 0)), s.setScalar(z))); c.setRGB(o.c[0] + o.hot * 3.2, o.c[1] + o.hot * 1.1, o.c[2] + o.hot * .15); m.setColorAt(n, c); n++;
      }
      m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    },
    clear() { D.length = 0; },
  };
}
