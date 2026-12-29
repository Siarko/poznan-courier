import * as THREE from 'three';
import { voxGeo, voxelize, meshVox, voxMaterial, shadowInstanced } from './voxel.js';
import { FULL, withBand, buildKit, kitDepthMaterial } from './lod.js';
import { createFlow } from './flow.js';
import { FLEET, KINDS, paletteOf, pickKind, buildVehicle } from './fleet.js';
const SHADOWS = 290, SWITCH = [120, 132], MARGIN = 25; // world units from the camera; the margin covers its distance from the car
const { min, max, abs, atan2, PI, floor, random, sign } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, rr = (a, b) => a + random() * (b - a), hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // Math.hypot is slow and allocates

export function createTraffic({ scene, Batch, M4, CYL, V, st, smashFx, base }) {
  const NC = 230, RAD = 560, CS = 200, group = new THREE.Group(); scene.add(group); group.visible = false; const NT = { value: 0 }, ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  /* paint tints only white voxels; lights and windows keep their own colour and glow at night */
  const makeMat = () => { const mat = voxMaterial({ roughness: .6 }), f = mat.onBeforeCompile, L = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; }; mat.onBeforeCompile = s => { f(s); s.uniforms.nt = NT; s.vertexShader = 'varying vec3 vRw;\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvRw=color;if(min(color.r,min(color.g,color.b))<.95)vColor.xyz=color;'); s.fragmentShader = 'varying vec3 vRw;uniform float nt;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `if(distance(vRw,${L('#fff6d8')})<.02)totalEmissiveRadiance+=vec3(1.,.9,.65)*(.25+nt*3.2);else if(distance(vRw,${L('#c5221a')})<.02)totalEmissiveRadiance+=vec3(1.,.06,.03)*(.15+nt*1.8);else if(distance(vRw,${L('#ffb52e')})<.02)totalEmissiveRadiance+=vec3(1.,.5,.06)*(.3+nt*1.4);else if(distance(vRw,${L('#2b3a46')})<.0012)totalEmissiveRadiance+=vec3(1.,.78,.45)*smoothstep(.5,1.,nt)*.8;`); }; mat.customProgramCacheKey = () => 'traffic'; return mat; }, levels = kit => [withBand(makeMat(), [-2, -1, ...SWITCH], kit), withBand(makeMat(), [...SWITCH, ...FULL.slice(2)], kit)], painted = levels(true), plain = levels(false);
  let E = null, flow = null, hour = 12, routes = [], K = 1, time = 0; const cars = [], pt = [], boxes = [], pool = [];
  const B = (b, x, y, z, w, h, l, c) => b.box(x, y, z, w, h, l, c), wheels = (b, zs, x, r = .4) => { for (const z of zs) for (const s of [-1, 1]) b.geom(CYL, M4(s * x, r, z, 0, 0, PI / 2, r, .28, r), '#17181a'); };
  const coach = (L, body, stripe, roof, o = {}) => { const b = new Batch(), w = o.w || 2.5, h = o.h || 3; B(b, 0, .35, 0, w, h * .36, L, body); B(b, 0, .35 + h * .36, 0, w - .08, h * .36, L - .1, '#2b3a46'); for (let z = -L / 2 + 1.1; z < L / 2 - .5; z += 1.6) for (const s of [-1, 1]) B(b, s * (w / 2 - .06), .35 + h * .36, z, .12, h * .36, .22, body); B(b, 0, .35 + h * .72, 0, w, h * .16, L, roof); B(b, 0, .35 + h * .3, 0, w + .06, .18, L + .04, stripe); if (o.panto) { B(b, 0, .35 + h * .88, 0, 1.5, .3, L * .5, '#8a9094'); } if (o.front) { for (const s of [-1, 1]) B(b, s * w * .34, .6, L / 2, .34, .22, .1, '#fff6d8'); B(b, 0, h * .86, L / 2, 1.5, .28, .08, '#ffb52e'); } if (o.rear) for (const s of [-1, 1]) B(b, s * w * .36, .8, -L / 2, .3, .26, .1, '#c5221a'); wheels(b, o.wh || [-L * .3, L * .3], w / 2 - .08, o.r || .45); return b; };
  const MOD = { bus: [coach(12, '#f0ede4', '#3f7a3a', '#5a9a45', { front: 1, rear: 1, wh: [-3.4, 3.7] }), .2, 12, 5], tf: [coach(7.6, '#5a9a45', '#f2d34a', '#e9e6dc', { front: 1, w: 2.4, h: 3.1, r: .33 }), .18, 7.6, 5], tm: [coach(7.6, '#5a9a45', '#f2d34a', '#e9e6dc', { panto: 1, w: 2.4, h: 3.1, r: .33 }), .18, 7.6, 5], tr: [coach(7.6, '#5a9a45', '#f2d34a', '#e9e6dc', { rear: 1, w: 2.4, h: 3.1, r: .33 }), .18, 7.6, 5], pf: [coach(19, '#e9e6dc', '#c2492e', '#8f9599', { front: 1, w: 2.85, h: 3.7, wh: [-6.5, -4.5, 4.5, 6.5] }), .26, 19, 9], pm: [coach(19, '#e9e6dc', '#c2492e', '#8f9599', { panto: 1, w: 2.85, h: 3.7, wh: [-6.5, -4.5, 4.5, 6.5] }), .26, 19, 9], pr: [coach(19, '#e9e6dc', '#c2492e', '#8f9599', { rear: 1, w: 2.85, h: 3.7, wh: [-6.5, -4.5, 4.5, 6.5] }), .26, 19, 9] };
  const pieces = ({ S, lo, N, cells: c, pal }) => { const P = []; for (let z = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++) { const q = c[(z * N[1] + y) * N[0] + x]; if (q > 1) P.push([(x + lo[0]) * S, (y + lo[1]) * S, (z + lo[2]) * S, pal[q]]); } return P; };
  const instanced = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; group.add(m); return m; };
  for (const k in MOD) { const [b, s, L, hp] = MOD[k], g = b.build(), v = voxelize(g, s); MOD[k] = { m: [meshVox(v), voxGeo(g, s * 2)].map((geo, i) => shadowInstanced(instanced(geo, plain[i], 260))), L, hp, P: pieces(v), w: k[0] == 'p' ? 1.45 : 1.25, h: k[0] == 'p' ? 4 : 3.4 }; }
  /* Two kits: every instance costs the vertices of its whole kit, so the many cars must not carry the few big vehicles. */
  const kitDepth = kitDepthMaterial(), makeKit = (geometries, material) => { const geo = buildKit(geometries), m = instanced(geo, material, NC); geo.setAttribute('pick', new THREE.InstancedBufferAttribute(new Float32Array(NC * 3), 3)); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.customDepthMaterial = kitDepth; m.casters = 0; m.onBeforeShadow = () => { m.total = m.count; m.count = m.casters; }; m.onAfterShadow = () => { m.count = m.total; }; return m; };
  for (const big of [false, true]) {
    const kinds = KINDS.filter(k => (FLEET[k].length > 7 || FLEET[k].length < 3) == big), farKinds = kinds.filter(k => !FLEET[k].far), near = [], far = [];
    for (const k of kinds) { const f = FLEET[k], size = f.length > 7 ? .2 : f.length < 3 ? .1 : .14, g = buildVehicle(k, { Batch, M4, CYL }), v = voxelize(g, size); near.push(meshVox(v)); if (!f.far) far.push(voxGeo(g, big ? size * 2 : .3)); MOD[k] = { L: f.length, w: f.width / 2, h: f.height, P: pieces(v), pace: f.pace || 1, crush: f.crush || 9, shots: f.shots || 6, extra: max(0, f.length - 4.6) / 2, paint: paletteOf(k).map(c => new THREE.Color(c)) }; }
    const m = [makeKit(near, painted[0]), makeKit(far, painted[1])];
    kinds.forEach((k, i) => { const f = FLEET[k], o = FLEET[f.far]; Object.assign(MOD[k], { m, part: [i, farKinds.indexOf(f.far || k)], stretch: o && V(f.width / o.width, f.height / o.height, f.length / o.length) }); });
  }

  const dec = (r, o) => { const n = (r.length - o) / 3, p = new Float32Array(n * 3), l = new Float32Array(n); let x = 0, z = 0, y = 0; for (let i = 0; i < n; i++) { x += r[o + i * 3]; z += r[o + i * 3 + 1]; y += r[o + i * 3 + 2]; p.set([x / 10, y / 100, z / 10], i * 3); if (i) l[i] = l[i - 1] + hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]); } return { p, l, L: l[n - 1], n }; };
  const load = Promise.all(['traffic', 'flow'].map(f => fetch(base + `poznan/${f}.json`).then(r => r.json()))).then(([D, daily]) => {
    E = D.e.map((r, i) => { const q = dec(r, 4); q.a = r[0]; q.b = r[1]; q.c = r[2] & 7; q.one = r[2] & 8; q.sb = r[2] & 16; q.sa = r[2] & 32; q.w = r[3] / 10; q.i = i; return q; });
    flow = createFlow(E, daily, { reach: RAD, limit: NC, cell: CS }); flow.setHour(hour);
    for (const r of D.t) { const q = dec(r, 2); q.k = r[0]; q.ref = r[1]; routes.push(q); const gap = q.k == 'p' ? 5200 : q.k == 't' ? 2500 : 2300, n = max(1, Math.round(q.L / gap)); for (let i = 0; i < n; i++) pt.push({ r: q, k: q.k, s: (i + random() * .6) / n * q.L, v: 0, vm: q.k == 'p' ? rr(19, 26) : q.k == 't' ? rr(9.5, 12) : rr(10, 13), stop: rr(100, 500), hold: 0, id: pt.length, ty: q.k == 'p' ? ['pf', 'pm', 'pm', 'pr'] : q.k == 't' ? ['tf', 'tm', 'tm', 'tr'] : ['bus'], dead: 0, hp: [], ix: 0 }); }
  }).catch(e => { api.err = String(e); });

  /* o: shift to the right of the direction of travel */
  const PT = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }, SEEK = { ix: 1 }, seek = () => { SEEK.ix = 1; return SEEK; };
  function at(q, s, d, o, u) { s = clamp(s, 0, q.L); if (d < 0) s = q.L - s; let i = u.ix || 1; if (i >= q.n || i < 1) i = 1; while (i < q.n - 1 && q.l[i] < s) i++; while (i > 1 && q.l[i - 1] > s) i--; u.ix = i; const a = i * 3 - 3, b = i * 3, l = q.l[i] - q.l[i - 1] || 1e-6, t = (s - q.l[i - 1]) / l, dx = (q.p[b] - q.p[a]) / l * d, dz = (q.p[b + 2] - q.p[a + 2]) / l * d; PT.x = q.p[a] + (q.p[b] - q.p[a]) * t - dz * o; PT.y = q.p[a + 1] + (q.p[b + 1] - q.p[a + 1]) * t; PT.z = q.p[a + 2] + (q.p[b + 2] - q.p[a + 2]) * t + dx * o; PT.dx = dx; PT.dz = dz; return PT; }
  const lane = (e, d, l) => e.one ? (e.w > 6 ? (l ? 1 : -1) * e.w / 4 : 0) : e.w > 9 ? (l ? e.w / 2 - 1.9 : 1.8) : e.w / 4;
  function spawn(px, pz, first) {
    const o = flow.spot(); if (!o || o.q.L < 14) return; const e = o.q, d = o.d, s = clamp(o.s, 4, e.L - 4), ln = random() < .5; at(e, s, d, lane(e, d, ln), {}); const D = hypot(PT.x - px, PT.z - pz); if (D > RAD || !first && D < 260) return; const m = pickKind(e.c), { paint, pace, extra } = MOD[m]; for (const c of cars) if (c.e == e && c.d == d && abs(c.s - s) < 13 + MOD[c.m].extra + extra) return;
    cars.push({ e, d, s, v: 6, m, ln, col: paint[random() * paint.length | 0], vm: [24, 16, 14, 9.5][e.c] * pace * rr(.85, 1.15), u: {}, u2: {}, nx: null, nn: null, ended: false, wait: 0, bend: 0, ax: null, w: 0, x: PT.x, y: PT.y, z: PT.z, a: 0 });
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(0, 0, 0, 'YXZ'), P0 = V(), S1 = V(1, 1, 1), F = {}, G = {};
  const pose = (o, fx, fy, fz, bx, by, bz) => { o.x = (fx + bx) / 2; o.y = (fy + by) / 2; o.z = (fz + bz) / 2; const L = hypot(fx - bx, fz - bz) || 1e-3; o.a = atan2(fx - bx, fz - bz); o.p = -atan2(fy - by, L); return M.compose(P0.set(o.x, o.y + .03, o.z), Q.setFromEuler(EU.set(o.p, o.a, 0)), S1); };
  const axle = (c, s, R) => { const over = s - c.e.L; if (over > 0 && c.nn && over > c.nx[0].L) at(c.nn[0], over - c.nx[0].L, c.nn[1], lane(c.nn[0], c.nn[1], c.ln), seek()); else if (over > 0 && c.nx) at(c.nx[0], over, c.nx[1], lane(c.nx[0], c.nx[1], c.ln), c.u2); else if (s < 0 && c.pv) at(c.pv[0], c.pv[0].L + s, c.pv[1], lane(c.pv[0], c.pv[1], c.ln), seek()); else at(c.e, s, c.d, lane(c.e, c.d, c.ln), c.u); R.x = PT.x; R.y = PT.y; R.z = PT.z; return R; };
  /* The path has corners and steps sideways between streets, so the front axle only chases a point ahead of it, and the rear axle is towed. */
  function steer(c, h, dt) {
    const look = 3.5 + c.v * .2, A = c.ax; axle(c, c.s - h, G); if (!A) { axle(c, c.s + h, F); c.ax = [F.x, F.y, F.z, G.x, G.y, G.z]; return; }
    if (c.v < .01) return; axle(c, c.s + h + look, F); const k = min(1, c.v * dt / look); A[0] += (F.x - A[0]) * k; A[1] += (F.y - A[1]) * k; A[2] += (F.z - A[2]) * k;
    const x = A[0] - A[3], z = A[2] - A[5], l = 2 * h / (hypot(x, z) || 1), aim = hypot(F.x - A[0], F.z - A[2]) || 1; A[3] = A[0] - x * l; A[4] = G.y; A[5] = A[2] - z * l;
    c.bend = 1 - ((F.x - A[0]) * x + (F.z - A[2]) * z) * l / (2 * h * aim);
  }
  const lists = new Map(), player = V();
  const newBox = () => { const b = { b: {}, ref: null, i: 0, m: null, v: [0, 0], hit: v => hit(b, v) }; return b; };
  const box = (o, m, ref, i) => { const b = pool[boxes.length] ||= newBox(), q = b.b; q.x = o.x * K; q.z = o.z * K; q.y0 = (o.y - .3) * K; q.y1 = (o.y + m.h) * K; q.hx = m.w * K; q.hz = m.L / 2 * K; q.c = Math.cos(o.a); q.s = Math.sin(o.a); b.ref = ref; b.i = i; b.m = m; boxes.push(b); };
  function burst(m, M_, col, n, v, vx, vz, hot) { const k = min(m.P.length, n), p = V(); for (let i = 0; i < k; i++) { const q = m.P[random() * m.P.length | 0]; p.set(q[0], q[1], q[2]).applyMatrix4(M_).multiplyScalar(K); const c = col && q[3][0] > .9 && q[3][2] > .9 ? [col.r, col.g, col.b] : q[3]; smashFx.deb(p.x, p.y, p.z, vx * K + rr(-v, v), rr(.1, 1) * v, vz * K + rr(-v, v), .3 * K * rr(.6, 1.2), c, random() < hot ? rr(.5, 1) : 0, rr(3, 7)); } }
  function kill(ref, i, power = 1) {
    if (ref.r) { const m = MOD[ref.ty[i]]; ref.hp[i] = (ref.hp[i] ?? m.hp) - power * 3; const M_ = ref.M?.[i]; if (!M_) return false; if (ref.hp[i] > 0) { burst(m, M_, null, 40, 7, 0, 0, .2); ref.hold = max(ref.hold, 5); return false; } ref.gone ||= []; if (ref.gone[i]) return false; ref.gone[i] = 1; ref.hold = 1e9; ref.dead = time; const vx = Math.sin(ref.O[i].a) * ref.v * .6, vz = Math.cos(ref.O[i].a) * ref.v * .6; burst(m, M_, null, 240, 13, vx, vz, .3); smashFx.boom(V(ref.O[i].x * K, (ref.O[i].y + 1.5) * K, ref.O[i].z * K), 1.2); return true; }
    if (ref.gone) return false; ref.gone = 1; const m = MOD[ref.m]; pose(F, ...ref.ax); burst(m, M, ref.col, 130, 11, Math.sin(ref.a) * ref.v * .7, Math.cos(ref.a) * ref.v * .7, .3); smashFx.boom(V(ref.x * K, (ref.y + 1) * K, ref.z * K), .8); return true;
  }
  function hit(b, v) { if (v < 5) return; const r = b.ref; if (!r.r) { if (v > b.m.crush) { kill(r, 0); smashFx.score('car'); } else { r.w = 3; r.v = 0; burst(b.m, pose(F, ...r.ax), r.col, 12, 5, 0, 0, 0); } } else if (v > 14 && kill(r, b.i, v / 26)) smashFx.score(r.k); }

  const bySpot = (a, b) => a.s - b.s, close = [], slow = [];
  /* distance ahead of o to a point inside its lane, or Infinity */
  const ahead = (o, fx, fz, look, x, y, z, w) => { const ex = x - o.x, ez = z - o.z, h = ex * fx + ez * fz; return h > 0 && h < look && abs(ex * fz - ez * fx) < w && abs(y - o.y) < 3.2 ? h : Infinity; };
  const upload = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
  function draw({ m }, o, px, py, pz) { const d = hypot(o.x - px, o.y - py, o.z - pz) * K; for (let i = 0; i < 2; i++) { const q = m[i]; if ((i ? d < SWITCH[0] - MARGIN : d > SWITCH[1] + MARGIN) || q.count >= q.instanceMatrix.count) continue; q.setMatrixAt(q.count++, M); } }
  const move3 = (a, from, to) => a.copyWithin(to * 3, from * 3, from * 3 + 3);
  /* shadow casters stay at the front of the buffers, so the shadow pass can stop after them */
  function drawCar(m, c, px, py, pz) {
    const d = hypot(c.x - px, c.y - py, c.z - pz) * K; for (let i = 0; i < 2; i++) {
      if (i ? d < SWITCH[0] - MARGIN : d > SWITCH[1] + MARGIN) continue; const q = m.m[i], A = q.instanceMatrix.array, B = q.instanceColor.array, P = q.geometry.attributes.pick.array; let n = q.count++;
      if (d < SHADOWS) { const f = q.casters++; if (f < n) { A.copyWithin(n * 16, f * 16, f * 16 + 16); move3(B, f, n); move3(P, f, n); n = f; } } if (i && m.stretch) M.scale(m.stretch); q.setMatrixAt(n, M); q.setColorAt(n, c.col); P[n * 3] = m.part[i];
    }
  }
  const wide = e => e.w > (e.one ? 6 : 9), sameLane = (e, a, b) => a.ln == b.ln || !wide(e);
  /* distance to the rear of the last car already on edge e, counted from its start */
  const tail = (c, e, d) => { const l = lists.get(flow.id(e, d)); if (l) for (const o of l) if (o != c && sameLane(e, o, c)) return o.s - MOD[o.m].extra; return Infinity; };
  const mustYield = c => { for (const y of flow.yields(c.e, c.d)) { const l = lists.get(y.k); if (l) for (const o of l) { const r = y.L - o.s; if (r < o.v * 2.2 + 3 && r < 30 && o.v > .5) return true; } } return false; };
  const follow = c => { if (!c.nx && !c.ended) { c.nx = flow.next(c.e, c.d); c.ended = !c.nx; } if (c.nx && !c.nn) c.nn = flow.next(c.nx[0], c.nx[1]); };
  function driveCar(c, dt, px, py, pz) {
    follow(c); const L = c.e.L, l = lists.get(flow.id(c.e, c.d)), left = L - c.s; let gap = 99, go = c.vm; for (const o of l) if (o != c && o.s > c.s && sameLane(c.e, o, c)) { gap = min(gap, o.s - c.s - MOD[o.m].extra); break; }
    if (left < 45 && c.nx) { gap = min(gap, left + tail(c, c.nx[0], c.nx[1])); if (c.nn && left + c.nx[0].L < 30) gap = min(gap, left + c.nx[0].L + tail(c, c.nn[0], c.nn[1])); at(c.nx[0], 0, c.nx[1], 0, seek()); const tx = PT.dx, tz = PT.dz; at(c.e, L, c.d, 0, seek()); const tn = PT.dx * tx + PT.dz * tz; if (tn < .75) go = min(go, 5.5 + max(0, left - 5) * .35); if (left > 5 && !(c.inside && L < 35) && flow.red(c.e, c.d, time)) gap = min(gap, left - 2); else if (left < 16 && left > 4 && c.wait < 4 && mustYield(c)) { gap = min(gap, left + 1.5); c.wait += dt; } }
    if (c.bend > .06) go = min(go, max(4.5, 9 - c.bend * 12));
    const fx = Math.sin(c.a), fz = Math.cos(c.a), ox = player.x - c.x, oz = player.z - c.z, ah = ox * fx + oz * fz; if (ah > 0 && ah < 16 && abs(ox * fz - oz * fx) < 2.4 && player.y - c.y < 3.4 && player.y > c.y - 2) gap = min(gap, ah);
    for (const q of slow) { const ex = q.x - c.x, ez = q.z - c.z; if (ex * ex + ez * ez > 500) continue; const h = ex * fx + ez * fz; if (h > 2 && h < 19 && abs(ex * fz - ez * fx) < 4.4 && abs(q.y - c.y) < 3) gap = min(gap, h - 3); }
    if ((c.w -= dt) > 0) gap = 0; go = min(go, max(0, (gap - 6.5 - MOD[c.m].extra) * .9)); c.v += clamp(go - c.v, -11 * dt, 3.2 * dt); c.s += c.v * dt; if (c.v < .2) c.idle = (c.idle || 0) + dt; else c.idle = 0; if (c.idle > 30 && hypot(px - c.x, pz - c.z) > 90) c.gone = 1;
    if (c.s > L) { if (!c.nx) { c.gone = 1; return; } c.pv = [c.e, c.d]; c.inside = flow.lit(c.e, c.d); c.s -= L; [c.e, c.d] = c.nx; c.nx = c.nn; c.nn = null; c.wait = 0; c.u = c.u2; c.u2 = {}; c.vm = [24, 16, 14, 9.5][c.e.c] * MOD[c.m].pace * rr(.85, 1.15); follow(c); }
    const m = MOD[c.m], h = m.L * .32; steer(c, h, dt); const A = c.ax; pose(c, A[0], A[1], A[2], A[3], A[4], A[5]); drawCar(m, c, px, py, pz); if (abs(c.x - px) < 34 && abs(c.z - pz) < 34) box(c, m, c, 0);
  }
  function driveTransit(c, dt, px, py, pz) {
    const q = c.r, tr = c.ty.length, m0 = MOD[c.ty[0]]; if (c.dead && time - c.dead > 25) { if (!c.near) { c.dead = 0; c.gone = null; c.hp = []; c.hold = 0; c.s = random() * q.L; } }
    if ((c.hold -= dt) > 0) c.v = max(0, c.v - 4 * dt); else { let go = c.vm; if ((c.stop -= c.v * dt) < 40 && c.k != 'p') go = max(1.5, c.stop * .3); if (c.stop < 1) { c.hold = c.k == 'p' ? 12 : rr(5, 9); c.stop = c.k == 'p' ? rr(2500, 5000) : rr(330, 620); }
      if (c.near) { const f = c.O[0], fx = Math.sin(f.a), fz = Math.cos(f.a), look = c.k == 'p' ? 70 : 26, stop = h => { go = min(go, max(0, (h - m0.L / 2 - 5) * .7)); }; stop(ahead(f, fx, fz, look, player.x, player.y, player.z, 2.2)); for (const o of close) if (o != c && o.k == c.k && o.near) for (const e of o.O) { const ex = e.x - f.x, ez = e.z - f.z; if (abs(ex) > look || abs(ez) > look) continue; if (o.id < c.id && ex * ex + ez * ez < 9) go = 0; if (Math.cos(e.a - f.a) > .3) stop(ahead(f, fx, fz, look, e.x, e.y, e.z, 2)); } if (c.k != 'p') for (const o of cars) if (abs(o.x - f.x) < look && abs(o.z - f.z) < look && (c.k == 't' || Math.cos(o.a - f.a) > .5)) stop(ahead(f, fx, fz, look, o.x, o.y, o.z, 1.9) - MOD[o.m].extra); }
      c.v += clamp(go - c.v, -5 * dt, (c.k == 'p' ? .8 : 1.5) * dt); }
    c.s += c.v * dt; if (c.s > q.L) { c.s = 0; c.v = 0; } at(q, c.s, 1, 0, c); c.near = hypot(PT.x - px, PT.z - pz) < 1100; if (!c.near) { c.O = c.M = null; return; }
    c.O ||= c.ty.map(() => ({})); c.M ||= c.ty.map(() => new THREE.Matrix4()); let s = c.s; for (let i = 0; i < tr; i++) { const m = MOD[c.ty[i]], h = m.L * .34; c.us ||= []; const u = c.us[i] ||= {}; at(q, s - m.L / 2 + h, 1, 0, u); F.x = PT.x; F.y = PT.y; F.z = PT.z; at(q, s - m.L / 2 - h, 1, 0, u); const y = c.k == 'p' ? .28 : .05; c.M[i].copy(pose(c.O[i], F.x, F.y + y, F.z, PT.x, PT.y + y, PT.z)); s -= m.L + (c.k == 'p' ? .7 : .35); if (s < 0 || c.gone?.[i]) { c.O[i].x = c.O[i].x + (c.gone?.[i] ? 0 : 0); if (c.gone?.[i]) continue; } draw(m, c.O[i], px, py, pz); if (abs(c.O[i].x - px) < 44 && abs(c.O[i].z - pz) < 44) box(c.O[i], m, c, i); }
  }
  function update(dt, eye = st.p) {
    if (!E || !group.visible) return; time += dt; const px = eye.x / K, pz = eye.z / K, py = eye.y / K; player.copy(st.p).divideScalar(K); boxes.length = 0;
    for (let i = cars.length - 1; i >= 0; i--) if (cars[i].gone || hypot(cars[i].x - px, cars[i].z - pz) > RAD + 60) cars.splice(i, 1);
    flow.around(px, pz); const first = api.fresh, want = flow.target(); api.fresh = false; for (let i = 0; i < (first ? 1600 : 7) && cars.length < want; i++) spawn(px, pz, first);
    if (cars.length > want * 1.15 + 3) { const c = cars[random() * cars.length | 0]; if (hypot(c.x - px, c.z - pz) > 300) c.gone = 1; }
    for (const [k, l] of lists) if (l.length) l.length = 0; else lists.delete(k); for (const c of cars) { const k = flow.id(c.e, c.d); (lists.get(k) || lists.set(k, []).get(k)).push(c); } for (const l of lists.values()) if (l.length > 1) l.sort(bySpot);
    for (const m of group.children) m.count = m.casters = 0; close.length = slow.length = 0; for (const b of pt) if (b.near && b.O) { close.push(b); if (b.v > .4) for (const q of b.O) slow.push(q); }
    for (const c of cars) driveCar(c, dt, px, py, pz);
    for (const c of pt) driveTransit(c, dt, px, py, pz);
    for (const m of group.children) { m.visible = m.count > 0; if (!m.count) continue; upload(m.instanceMatrix, m.count); if (m.instanceColor) { upload(m.instanceColor, m.count); upload(m.geometry.attributes.pick, m.count); } }
  }
  const each = f => { for (const c of cars) if (!c.gone) f(c, MOD[c.m], c, 0); for (const c of pt) if (c.near && c.O) c.O.forEach((o, i) => { if (!c.gone?.[i]) f(o, MOD[c.ty[i]], c, i); }); };
  const api = {
    group, load, net: () => ({ E, flow }), update, boxes, cars, pt, err: '', fresh: true, setTime(t) { NT.value = t.st ? 1 : t.sun[1] < .4 ? .25 : 0; hour = t.hr; if (flow?.setHour(hour)) api.reset(); }, setScale(k) { K = k; group.scale.setScalar(k); cars.length = 0; api.fresh = true; }, reset() { cars.length = 0; api.fresh = true; },
    hitAt(x, y, z, r = .3) { x /= K; y /= K; z /= K; let h = false; each((o, m) => { if (h || abs(o.x - x) > 12 || abs(o.z - z) > 12 || y < o.y - r || y > o.y + m.h + r) return; const dx = x - o.x, dz = z - o.z, s = Math.sin(o.a), c = Math.cos(o.a); if (abs(dx * c - dz * s) < m.w + r && abs(dx * s + dz * c) < m.L / 2 + r) h = true; }); return h; },
    under(x, y, z, r) { x /= K; y /= K; z /= K; let f = null; each((o, m, ref, i) => { if (f || abs(o.x - x) > 12 || abs(o.z - z) > 12 || y < o.y - r || y > o.y + m.h + r) return; const dx = x - o.x, dz = z - o.z, s = Math.sin(o.a), c = Math.cos(o.a); if (abs(dx * c - dz * s) < m.w + r && abs(dx * s + dz * c) < m.L / 2 + r) f = [ref, i, m]; }); return f; },
    shot(x, y, z) { const f = api.under(x, y, z, .1); if (!f) return false; const [c, i] = f; c.dm = (c.dm || 0) + 1; if (c.r) { if (c.dm % 5 == 0) kill(c, i, .6); } else if (c.dm >= f[2].shots) kill(c, 0); return true; },
    /* 1 = wrecked, 2 = it holds */
    ram(x, y, z, r, v) { const f = api.under(x, y, z, r / K * .4); if (!f) return 0; if (f[0].r) return 2; if (v > f[2].crush) kill(f[0], 0); else { f[0].w = 2; f[0].v = 0; return 2; } return 1; },
    blast(p, r) { const x = p.x / K, y = p.y / K, z = p.z / K; let n = 0; const l = []; each((o, m, ref, i) => { const dx = x - o.x, dz = z - o.z, s = Math.sin(o.a), c = Math.cos(o.a), a = clamp(dx * s + dz * c, -m.L / 2, m.L / 2); if (hypot(dx - s * a, dz - c * a, y - o.y - 1) < r + 1) l.push([ref, i]); }); for (const [ref, i] of l) if (kill(ref, i, 1.4)) n++; return n; },
    stats: () => ({ vehicles: cars.length, transit: pt.length, nearby: pt.filter(c => c.near).length, stopped: cars.filter(c => c.v < .3).length }),
  }; return api;
}
