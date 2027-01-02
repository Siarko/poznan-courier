import { onRamp } from './garages.js';
import * as THREE from 'three';
import { Batch, M4, CYL } from './batch.js';
import { voxGeo, voxelize, meshVox, voxMaterial, shadowInstanced } from './voxel.js';
import { FULL, withBand, buildKit, kitDepthMaterial } from './lod.js';
import { createFlow } from './flow.js';
import { loadStreets } from './street-network.js';
import { laneFor } from './laws.js'; import { CYCLE, createJunctions, lanes, laneOf, laneOffset, laneAlong } from './junctions.js'; import { linkStreets } from './manual-links.js';
import { haltsOf, countOf } from './transit.js'; import { FLEET, KINDS, paletteOf, pickKind, buildVehicle } from './fleet.js';
const SHADOWS = 290, SWITCH = [120, 132], MARGIN = 25; // world units from the camera; the margin covers its distance from the car
const { min, max, abs, atan2, PI, floor, random, sign } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, rr = (a, b) => a + random() * (b - a), hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // Math.hypot is slow and allocates

/* streets: result of loadStreets, when others use it too; without it, edits: a promise of the list of changes.
   driver: position of the player, whom vehicles give way to. They appear around it, unless update() gets another point */
export function createTraffic({ scene, driver, smashFx, rise = null, edits = null, streets = null }) {
  const NC = 230, RAD = 560, CS = 200, group = new THREE.Group(); scene.add(group); group.visible = false; const NT = { value: 0 }, clock = { value: 0 }, ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  /* paint tints only white voxels; lights and windows keep their own colour and glow at night */
  const makeMat = () => { const mat = voxMaterial({ roughness: .6 }), f = mat.onBeforeCompile, L = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; }; mat.onBeforeCompile = s => { f(s); s.uniforms.nt = NT; s.vertexShader = 'varying vec3 vRw;\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvRw=color;if(min(color.r,min(color.g,color.b))<.95)vColor.xyz=color;'); s.fragmentShader = 'varying vec3 vRw;uniform float nt;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `if(distance(vRw,${L('#fff6d8')})<.02)totalEmissiveRadiance+=vec3(1.,.9,.65)*(.25+nt*3.2);else if(distance(vRw,${L('#c5221a')})<.02)totalEmissiveRadiance+=vec3(1.,.06,.03)*(.15+nt*1.8);else if(distance(vRw,${L('#ffb52e')})<.02)totalEmissiveRadiance+=vec3(1.,.5,.06)*(.3+nt*1.4);else if(distance(vRw,${L('#2b3a46')})<.0012)totalEmissiveRadiance+=vec3(1.,.78,.45)*smoothstep(.5,1.,nt)*.8;`); }; mat.customProgramCacheKey = () => 'traffic'; return mat; }, levels = kit => [withBand(makeMat(), [-2, -1, ...SWITCH], kit), withBand(makeMat(), [...SWITCH, ...FULL.slice(2)], kit)], painted = levels(true), plain = levels(false);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  let frame = 0, turns = 0, E = null, flow = null, net = null, posts = [], tracks = [], hour = 12, routes = [], K = 1, time = 0; const cars = [], pt = [], boxes = [], pool = [];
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

  const load = (streets || loadStreets(edits)).then(use).catch(e => { api.err = String(e); });
  function use({ E: streets, daily, lines, signals, joined, finish, bans, links }) {
    clear(); pt.length = 0; routes = []; tracks = []; lists.clear(); E = streets;
    flow = createFlow(E, daily, { reach: RAD, limit: NC, cell: CS, bans, links: links?.length ? linkStreets(E, links) : undefined }); for (const q of E) if (onRamp(q.p)) flow.live[q.i * 2] = flow.live[q.i * 2 + 1] = 0; flow.setHour(hour); net = createJunctions(E, flow, signals, joined); if (finish) signals = finish(net, flow); posts = signals?.posts || []; for (const k in signals?.tracks) tracks[k] = signals.tracks[k];
    for (const [at, q] of lines.entries()) { q.cross = signals?.routes[at] || []; q.tracks = signals?.routeTracks[at]; q.on = []; routes.push(q); q.halts = haltsOf(q, q.stops || [], q.cross); const n = countOf(q); for (let i = 0; i < n; i++) pt.push({ r: q, k: q.k, s: (i + random() * .6) / n * q.L, v: 0, vm: q.k == 'p' ? rr(19, 26) : q.k == 't' ? rr(9.5, 12) : rr(10, 13), halt: 0, hold: 0, id: pt.length, ty: q.k == 'p' ? ['pf', 'pm', 'pm', 'pr'] : q.k == 't' ? ['tf', 'tm', 'tm', 'tr'] : ['bus'], dead: 0, hp: [], ix: 0, claims: [], next: 0, ask: 0, wait: 0, len: 0 }); if (n) q.on.push(...pt.slice(-n)); } for (const c of pt) seat(c);
  }

  /* o: shift to the right of the direction of travel */
  const PT = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }, SEEK = { ix: 1 }, seek = () => { SEEK.ix = 1; return SEEK; };
  function at(q, s, d, o, u) { s = clamp(s, 0, q.L); if (d < 0) s = q.L - s; let i = u.ix || 1; if (i >= q.n || i < 1) i = 1; while (i < q.n - 1 && q.l[i] < s) i++; while (i > 1 && q.l[i - 1] > s) i--; u.ix = i; const a = i * 3 - 3, b = i * 3, l = q.l[i] - q.l[i - 1] || 1e-6, t = (s - q.l[i - 1]) / l, dx = (q.p[b] - q.p[a]) / l * d, dz = (q.p[b + 2] - q.p[a + 2]) / l * d; PT.x = q.p[a] + (q.p[b] - q.p[a]) * t - dz * o; PT.y = q.p[a + 1] + (q.p[b + 1] - q.p[a + 1]) * t; PT.z = q.p[a + 2] + (q.p[b + 2] - q.p[a + 2]) * t + dx * o; PT.dx = dx; PT.dz = dz; if (rise) PT.y += rise(PT.x, PT.z, PT.y); return PT; }
  const usual = e => e.limit || e.sign ? (e.limit || e.sign) / 3.6 : [24, 16, 14, 9.5][e.c]; // m/s
  function spawn(px, pz, first) {
    const o = flow.spot(); if (!o || o.q.L < 14 || net.inner[o.q.i]) return; const e = o.q, d = o.d; { at(e, o.s, d, 0, seek()); const D = hypot(PT.x - px, PT.z - pz); if (D > RAD + 9 || !first && D < 250) return; } const m = pickKind(e.c), { paint, pace, extra } = MOD[m], end = e.L - (net.gate[flow.id(e, d)]?.stop || 0) - 4 - extra; if (end < 9) return;
    const s = clamp(o.s, 8, end), ln = lanes(e, d) > 1 ? (random() * lanes(e, d) | 0) / (lanes(e, d) - 1) : +(random() < .6); at(e, s, d, laneOffset(e, d, ln), {}); const D = hypot(PT.x - px, PT.z - pz); if (D > RAD || !first && D < 260) return; for (const c of cars) if (c.e == e && c.d == d && abs(c.s - s) < 13 + MOD[c.m].extra + extra) return;
    const c = { e, d, s, v: 6, m, ln, col: paint[random() * paint.length | 0], vm: usual(e) * pace * rr(.85, 1.15), u: {}, u2: {}, path: [], ended: false, turn: turns++ % 12, beside: [], od: 0, passed: -1e9, claims: [], g: null, ask: 0, wait: 0, bend: 0, ax: null, w: 0, x: PT.x, y: PT.y, z: PT.z, a: atan2(PT.dx, PT.dz) }; plan(c); seekGate(c); cars.push(c);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(0, 0, 0, 'YXZ'), P0 = V(), S1 = V(1, 1, 1), F = {}, G = {};
  const pose = (o, fx, fy, fz, bx, by, bz) => { o.x = (fx + bx) / 2; o.y = (fy + by) / 2; o.z = (fz + bz) / 2; const L = hypot(fx - bx, fz - bz) || 1e-3; o.a = atan2(fx - bx, fz - bz); o.p = -atan2(fy - by, L); return M.compose(P0.set(o.x, o.y + .03, o.z), Q.setFromEuler(EU.set(o.p, o.a, 0)), S1); };
  /* Streets that go straight on may have their axes aside from each other, for example a slip road that starts in the middle of the carriageway, so a car reaches its lane there after a few metres */
  const DRIFT = 14, drift = (ln, e, d, s, [q, b]) => { const o = laneOffset(e, d, ln); if (s >= DRIFT) return o; const [x, z] = flow.heading(q, b, true), [u, v] = flow.heading(e, d, false); return x * u + z * v < .8 ? o : o + (laneOffset(q, b, ln) - o) * (1 - s / DRIFT); };
  /* links made by hand: does one lie on the way of a car close to it, and which lane will it have on a street further on */
  const linked = c => c.e.via || c.pv?.[0].via || c.path.some(o => o[0].via), laneOn = (c, e) => { let ln = c.ln; if (c.e == e) return ln; if (c.e.via) ln = c.e.ln; for (const [q] of c.path) { if (q == e) break; if (q.via) ln = q.ln; } return ln; };
  const over = (c, s, R) => { const list = [[c.e, c.d], ...c.path]; if (c.pv) { list.unshift(c.pv); s += c.pv[0].L; } if (s < 0) s = 0; const [q, d, m, on, ln] = laneAlong(list, s, c.ln); if (on) { [R.x, R.y, R.z] = q.at(on[0]); if (rise) R.y += rise(R.x, R.z, R.y); } else { const i = list.findIndex(o => o[0] == q && o[1] == d), last = list[i - 1]; at(q, m, d, last && !last[0].via ? drift(ln, q, d, m, last) : laneOffset(q, d, ln), seek()); R.x = PT.x; R.y = PT.y; R.z = PT.z; } return R; };
  const axle = (c, s, R) => { if (c.bow) return over(c, s, R); let e = c.e, d = c.d, u = c.u, i = 0; if (s < 0 && c.pv) { [e, d] = c.pv; s += e.L; u = seek(); } else while (s > e.L && i < c.path.length) { s -= e.L; [e, d] = c.path[i]; u = i++ ? seek() : c.u2; } at(e, s, d, i || c.pv && e == c.e ? drift(c.ln, e, d, s, i > 1 ? c.path[i - 2] : i ? [c.e, c.d] : c.pv) : laneOffset(e, d, c.ln), u); R.x = PT.x; R.y = PT.y; R.z = PT.z; return R; };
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

  const bySpot = (a, b) => a.s - b.s, close = [], transit = [], trains = [], inCity = [];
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
  /* who is around changes slowly, so each vehicle looks for its neighbours in every twelfth frame */
  const near = (out, all, o, r) => { out.length = 0; for (const q of all) { const x = q.x - o.x, z = q.z - o.z; if (x < r && x > -r && z < r && z > -r) out.push(q); } };
  const half = c => 2.3 + MOD[c.m].extra, sameLane = (e, d, a, b) => laneOf(e, d, a.ln) == laneOf(e, d, b.ln), isInner = q => q.via || net.inner[q.i], goal = c => { const [q, d] = c.path[0] || []; return !q ? null : q.via ? flow.id(...q.to) * 8 + laneOf(...q.to, q.ln) : flow.id(q, d) * 8 + laneOf(q, d, c.ln); }, TAIL = { c: null };
  /* distance to the rear of the last car already on street e, counted from its start */
  const tail = (c, e, d) => { TAIL.c = null; const l = lists.get(flow.id(e, d)), ln = l && c.bow ? laneOn(c, e) : c.ln; if (l) for (const o of l) if (o != c && laneOf(e, d, o.ln) == laneOf(e, d, ln)) { TAIL.c = o; return o.s - MOD[o.m].extra; } return Infinity; };
  /* the way ahead is known far enough to stop before any junction on it, and always to the far side of a junction */
  function plan(c) {
    const p = c.path; let L = 0, last = p[p.length - 1]; for (const o of p) L += o[0].L;
    while (!c.ended && p.length < 16 && (p.length < 2 || L < 125 || isInner(last[0]))) {
      last = p[p.length - 1] || [c.e, c.d]; let o = flow.next(...last);
      if (o && net.inner[last[0].i]) { let i = p.length - 1; while (i >= 0 && net.inner[p[i][0].i]) i--; const [x, z] = flow.heading(...(i < 0 ? c.pv && net.inner[c.e.i] ? c.pv : [c.e, c.d] : p[i]), true); for (let t = 0; t < 4 && o; t++) { const [u, v] = flow.heading(...o, false); if (u * x + v * z > -.7) break; o = flow.next(...last); } }
      if (!o) { c.ended = true; break; } p.push(o); L += o[0].L; last = o;
    } c.bow = linked(c);
  }
  /* On a street that a link made by hand leads from, a car takes a link of the lane that it is on, or changes to the lane of its link; when it is too late for that, it goes where its lane leads */
  function settle(c) {
    const v = c.path[0]?.[0]; if (!v?.via || c.claims.length) return; const l = flow.ways(c.e, c.d), n = laneOf(c.e, c.d, c.ln), from = q => laneOf(c.e, c.d, q.from), put = q => { c.path[0] = [q, 1]; c.g = null; }; if (from(v) == n) return;
    const same = l.filter(q => q.to[0] == v.to[0] && q.to[1] == v.to[1]), mine = same.filter(q => from(q) == n); if (mine.length) return put(mine[random() * mine.length | 0]);
    const best = same.reduce((a, b) => abs(b.from - c.ln) < abs(a.from - c.ln) ? b : a), room = c.e.L - c.s - (net.gate[flow.id(c.e, c.d)]?.stop || 0), was = c.ln; if (room > 14 && (c.s > 14 || !c.pv)) { c.ln = best.from; if (!beside(c, 1.7)) return put(best); c.ln = was; } if (room > 24) return;
    const other = l.filter(q => from(q) == n); if (!other.length) { c.ln = best.from; if (!beside(c, 1.7)) return put(best); c.ln = was; return; } const q = other[random() * other.length | 0]; c.path = [[q, 1]]; c.ended = false; c.g = null; plan(c);
  }
  /* on a lane that leads nowhere: the car waits at its end for a gap on the lane that it has to change to */
  const astray = c => { const v = c.path[0]?.[0]; return v?.via && !flow.ways(c.e, c.d).some(q => laneOf(c.e, c.d, q.from) == laneOf(c.e, c.d, c.ln)); };
  /* is there a car on the lane next to this one, or one about to be */
  const beside = (c, time) => (lists.get(flow.id(c.e, c.d)) || []).some(o => o != c && abs(o.s - c.s) < 7 + MOD[o.m].extra + MOD[c.m].extra + max(0, o.s > c.s ? c.v - o.v : o.v - c.v) * time && sameLane(c.e, c.d, o, c));
  /* c.g: the next junction to ask for. Distances along the way are kept on the car's odometer (od). */
  function seekGate(c) {
    if (c.bow) settle(c); c.g = null; let end = c.od - c.s; const p = c.path;
    for (let k = -1; k < p.length; k++) {
      const [e, d] = k < 0 ? [c.e, c.d] : p[k]; end += e.L; const a = net.gate[flow.id(e, d)]; if (!a || end <= c.passed + .01) continue;
      let n = k + 1; while (n < p.length && isInner(p[n][0])) n++; if (n >= p.length) return; const way = p.slice(k + 1, n + 1); let m = net.movement(a, way, c.bow ? laneOn(c, e) : c.ln), tuned = true;
      if (way[0][0].via) tuned = k < 0 && (c.s > 14 || !c.pv); else if (lanes(e, d) > 1) { tuned = k < 0 && !c.claims.length && (c.s > 14 || !c.pv); const want = laneFor(e, d, m.turn, c.ln) ?? (m.turn < 0 ? 0 : m.turn > 0 ? 1 : c.ln); if (tuned && want != c.ln && e.L - c.s > a.stop + 14) { const was = c.ln; c.ln = want; for (const o of lists.get(flow.id(e, d)) || []) if (o != c && abs(o.s - c.s) < 7 + MOD[o.m].extra + MOD[c.m].extra + max(0, o.s > c.s ? c.v - o.v : o.v - c.v) * 1.7 && sameLane(e, d, o, c)) { c.ln = was; break; } m = net.movement(a, way, c.ln); } }
      c.g = { a, J: a.J, m, end, line: end - a.stop, tuned }; return;
    }
  }
  /* where lanes are added, a car may take any lane that its own one turns into */
  function spread(c) {
    if (c.e.via) return; const [e, d] = c.pv; if (e.via) { c.ln = e.ln; return; } const a = lanes(e, d), b = lanes(c.e, c.d); if (b <= a || c.claims.length || net.inner[e.i] || net.inner[c.e.i]) return; const i = laneOf(e, d, c.ln), from = floor(i * b / a), ln = (from + floor(random() * (floor((i + 1) * b / a - .01) - from + 1))) / (b - 1), was = c.ln;
    c.ln = ln; for (const o of lists.get(flow.id(c.e, c.d)) || []) if (o != c && sameLane(c.e, c.d, o, c) && o.s < 9 + MOD[o.m].extra + MOD[c.m].extra + max(0, c.v - o.v) * 1.7) { c.ln = was; return; } if (ln != was) c.g = null;
  }
  /* progress of the front and the rear of a vehicle along its movement */
  const front = o => o.own.r ? o.own.s - o.end : o.own.od + half(o.own) - o.end, rear = o => o.own.r ? o.own.s - o.own.len - o.end : o.own.od - half(o.own) - o.end;
  const reach = (D, v) => D <= 0 ? 0 : v > 3 ? D / v : D < 15 ? Math.sqrt(D / 1.6) : 3.1 + (D - 15) / 7; // seconds to cover D metres
  function claim(own, g) { const o = { own, J: g.J, m: g.m, end: g.end, line: g.line - g.end, n: own.next, t: time }; g.J.active.push(o); own.claims.push(o); own.wait = 0; }
  const drop = o => { o.own.claims.splice(o.own.claims.indexOf(o), 1); o.J.active.splice(o.J.active.indexOf(o), 1); };
  /* takes the right of way back from a vehicle that got stuck before its stop line */
  function revoke(o) { drop(o); const c = o.own; if (c.r) c.next = min(c.next, o.n); else { c.passed = min(c.passed, o.end - .02); c.g = null; seekGate(c); } }
  const stuck = o => o.own.idle > 2.5 && time - o.t > 2.5 && front(o) < o.line + (o.own.r ? 3 : .5), STUCK = [];
  function release(own, all) { for (let i = own.claims.length - 1; i >= 0; i--) { const o = own.claims[i]; if (all || rear(o) > o.m.out + (own.r ? 0 : 8)) drop(o); } }
  /* may this vehicle enter the junction, with its front `d` metres before the stop line */
  function mayEnter(own, g, group, d, len) {
    const { J, m, end } = g, v = own.v, light = net.light(J, group, time); if (light == 'red') return false; const wait = reach(d, v); if (light == 'yellow' && d > v * v / 9 && !(own.wait > 1 && m.turn < 0) || wait > 1 && net.light(J, group, time + wait) == 'red') return false;
    const at = front({ own, end }); let need = len + 7; STUCK.length = 0;
    for (const o of J.active) {
      if (o.own == own) continue; if (!own.r && !o.own.r) { if (o.m.exit == m.exit && o.m.exitDir == m.exitDir && rear(o) < m.out && laneOf(m.exit, m.exitDir, laneOn(o.own, m.exit)) == laneOf(m.exit, m.exitDir, laneOn(own, m.exit))) need += half(o.own) * 2 + 2.5; }
      let z = net.zone(m, o.m); if (z && m.a && m.a == o.m.a && m.lane == o.m.lane) z = z.again; if (!z || own.r && o.own.r && z.along && min(z[0], z[2]) < 1) continue; const rest = z[3] + .5 - rear(o); if (rest < 0 || o.own.v < .3 && (rest < 1 || own.wait > 15 && o.own.idle > 8) || o.own.v > 3 && rest / min(o.own.v, 4.5) + .8 < reach(z[0] - at, v)) continue; if (d < 2 && stuck(o)) { STUCK.push(o); continue; } return false;
    }
    if (own.r) { STUCK.forEach(revoke); return true; } let t = tail(own, m.exit, m.exitDir), past = m.exit.L; if (t == Infinity && past < need) { const p = own.path, i = p.findIndex(o => o[0] == m.exit), n = p[i + 1]; if (i >= 0 && n) t = past + tail(own, ...n); } if (t < need && t + TAIL.c.v * 1.5 < need) return false;
    if (own.wait < 20) for (const a of J.approaches) {
      if (a == m.a || J.lit && net.light(J, a.group, time) == 'red') continue; const l = lists.get(a.k); if (!l) continue;
      for (const o of l) { if (o.g?.a != a || o.v < .6 && o.wait > 1.5) continue; const z = net.zone(m, o.g.m); if (z && net.gives(m, o.g.m) && (z[2] + o.g.end - o.od - half(o)) / max(o.v, 3) < reach(z[1] - at + len, min(v, 8)) + .4) return false; }
    }
    STUCK.forEach(revoke); return true;
  }
  /* Free way in front of the bumper before rails that a vehicle must not enter: something is coming, or there is no room behind them.
     s: position of the front, room: distance to whatever stands ahead */
  function railGap(X, s, room, v, len) {
    for (let i = 0; i < X.length; i += 4) {
      const d = X[i] / 10 - s; if (d < -.8) continue; if (d > v * v / 6 + 5) return Infinity; const over = X[i + 1] / 10 - s; if (room < over + len && room < 40) return max(0, d);
      for (const c of routes[X[i + 2]].on) { const far = X[i + 3] / 10 - c.s; if (!c.near || c.dead || far < -c.len - 2 || far > c.v * 5 + 9 || c.v < .3 && far > 1.5) continue; if (far > 0 && far / max(c.v, 1) > reach(over + len, v) + 2) continue; return max(0, d); }
    } return Infinity;
  }
  /* has the car stood at the line, where there is a stop sign */
  function halted(c, g, d) { if (!g.a.halt || g.J.lit || c.halted == g.a) return true; if (c.v < .3 && d < 1.5) c.halted = g.a; return false; }
  function driveCar(c, dt, px, py, pz) {
    const L = c.e.L, l = lists.get(flow.id(c.e, c.d)), left = L - c.s, H = half(c), fx = Math.sin(c.a), fz = Math.cos(c.a); let gap = 99, go = c.vm, first = null, blocked = 99; const ahead1 = left < 35 && c.path[0], merging = o => ahead1 && goal(o) == goal(c);
    for (const o of l) if (o != c && o.s > c.s && (sameLane(c.e, c.d, o, c) || merging(o))) { gap = o.s - c.s - MOD[o.m].extra; first = o; break; }
    let far = left; for (const [e, d] of c.path) { if (far > 45) break; const t = tail(c, e, d); if (t < Infinity) { if (far + t < gap) { gap = far + t; first = TAIL.c; } break; } far += e.L; }
    const lead = gap; if (left < 45 && c.path.length) { const [e, d] = c.path[0][0].via ? c.path[0][0].to : c.path[0]; at(e, 0, d, 0, seek()); const tx = PT.dx, tz = PT.dz; at(c.e, L, c.d, 0, seek()); if (PT.dx * tx + PT.dz * tz < .75) go = min(go, 5.5 + max(0, left - 5) * .35); }
    if (c.bend > .06) go = min(go, max(4.5, 9 - c.bend * 12));
    const ox = player.x - c.x, oz = player.z - c.z, ah = ox * fx + oz * fz; if (ah > 0 && ah < 16 && abs(ox * fz - oz * fx) < 2.4 && player.y - c.y < 3.4 && player.y > c.y - 2) gap = min(gap, ah);
    if ((frame + c.turn) % 12 == 0) near(c.beside, inCity, c, 64); for (const q of c.beside) {
      const ex = q.x - c.x, ez = q.z - c.z; if (ex * ex + ez * ez > 3000 || abs(q.y - c.y) > 3) continue; const h = ex * fx + ez * fz, side = abs(ex * fz - ez * fx), same = Math.cos(q.a - c.a);
      if (same > .5) { if (h > 3 && h < 54 && side < 2) { gap = min(gap, h - (q.L - 4.6) / 2); blocked = min(blocked, h - q.L / 2 - H); } } else if (q.v > .4 && !c.claims.length && h > 2 && h < 12 && side < 2.6 && same > -.9) gap = min(gap, h - 3);
    }
    for (const o of c.claims) { const s = c.od - o.end; for (const q of o.J.active) if (q.own != c && q.m.a && q.m.a == o.m.a && q.m.lane == o.m.lane) { const p = q.own.od - q.end; if (p > s && rear(q) < net.zone(o.m, q.m)?.[3]) gap = min(gap, p - s - MOD[q.own.m].extra); } }
    if (c.path[0]?.[0].via && (frame + c.turn) % 12 == 0 && !c.claims.length && laneOf(c.e, c.d, c.ln) != laneOf(c.e, c.d, c.path[0][0].from)) seekGate(c);
    if (c.bow && !c.claims.length && astray(c)) { const d = L - c.s - (net.gate[flow.id(c.e, c.d)]?.stop || 3) - H - 1; if (d < c.v * c.v / 5 + 4) go = min(go, d < .3 ? 0 : Math.sqrt(5 * d)); }
    if (c.g && !c.g.tuned && !c.claims.length && c.s > 14) seekGate(c);
    const g = c.g; if (g) {
      const d = g.line - c.od - H; if (d < c.v * c.v / 5 + 4) {
        let ok = d < -3; if (!ok && !(c.bow && g.a.q == c.e && astray(c)) && halted(c, g, d) && blocked > d && (c.ask -= dt) <= 0 && !(first && lead < g.line - c.od && !g.J.active.some(o => o.own == first))) { c.ask = .12; ok = mayEnter(c, g, g.a.group, d, H * 2); }
        if (ok) {
          const waited = c.wait; claim(c, g); c.halted = null; c.passed = g.end; seekGate(c); const n = c.g; // where there is no room to wait before the next junction, both have to be free
          if (n && n.line - g.end < H * 2 + 3 && d >= -3 && c.idle < 25) { if (mayEnter(c, n, n.a.group, n.line - c.od - H, H * 2)) { claim(c, n); c.passed = n.end; seekGate(c); } else { drop(c.claims[c.claims.length - 1]); c.passed = g.end - .02; c.g = g; c.wait = waited; ok = false; } }
        }
        if (!ok) { go = min(go, d < .3 ? 0 : Math.sqrt(5 * d)); if (c.v < .5 && net.light(g.J, g.a.group, time) == 'green') c.wait += dt; }
      }
    }
    for (let i = -1, s = c.s + H; i < 1; i++) { const X = tracks[i < 0 ? flow.id(c.e, c.d) : c.path[0] ? flow.id(...c.path[0]) : -1]; if (X) { const d = railGap(X, s, gap - 4.6 - MOD[c.m].extra, c.v, H * 2); if (d < Infinity) go = min(go, d < .3 ? 0 : Math.sqrt(5 * d)); } s -= c.e.L; if (s < -30) break; }
    if ((c.w -= dt) > 0) gap = 0; go = min(go, max(0, (gap - 6.5 - MOD[c.m].extra) * .9)); c.v += clamp(go - c.v, -11 * dt, 3.2 * dt); c.s += c.v * dt; c.od += c.v * dt; if (c.v < .2) c.idle = (c.idle || 0) + dt; else c.idle = 0; if (c.idle > 80 && hypot(px - c.x, pz - c.z) > 90) c.gone = 1;
    if (c.claims.length) release(c);
    if (c.s > L) { if (!c.path.length) { c.gone = 1; return; } c.pv = [c.e, c.d]; c.s -= L; [c.e, c.d] = c.path.shift(); c.u = c.u2; c.u2 = {}; c.vm = usual(c.e) * MOD[c.m].pace * rr(.85, 1.15); plan(c); spread(c); if (!c.g) seekGate(c); }
    const m = MOD[c.m], h = m.L * .32; steer(c, h, dt); const A = c.ax; pose(c, A[0], A[1], A[2], A[3], A[4], A[5]); drawCar(m, c, px, py, pz); if (abs(c.x - px) < 34 && abs(c.z - pz) < 34) box(c, m, c, 0);
  }
  /* the speed at which a bus or a tram may go on, given the junctions on its route; `clear` = free way ahead of its front */
  const CHAIN = 3;
  function crossings(c, clear, dt) {
    const q = c.r, X = q.cross; while (c.next * 4 < X.length && X[c.next * 4 + 3] / 10 < c.s) c.next++; if (c.next * 4 >= X.length) return Infinity;
    const d = X[c.next * 4 + 2] / 10 - c.s; if (d > c.v * c.v / 5 + 6) return Infinity;
    if (d < -3) { claim(c, crossingAt(q, c.next)); c.next++; return Infinity; }
    if (clear > d && (c.ask -= dt) <= 0) { c.ask = .12; if (enterAll(c)) return Infinity; } return d < .3 ? 0 : Math.sqrt(4 * d);
  }
  function crossingAt(q, i) {
    const X = q.cross, J = net.list[X[i * 4]], end = X[i * 4 + 2] / 10; if (J.lit) net.groups(J);
    return { J, m: (q.moves ||= [])[i] ||= net.passage(s => { at(q, s, 1, 0, seek()); return [PT.x, PT.y, PT.z]; }, end, X[i * 4 + 3] / 10), end, line: end };
  }
  /* takes the next junction together with those that follow so closely that the vehicle would block one while waiting for another */
  function enterAll(c) {
    const X = c.r.cross, from = c.next, waited = c.wait, had = c.claims.length;
    for (let i = from; i * 4 < X.length && i < from + CHAIN; i++) {
      if (i > from && (c.idle > 70 || X[i * 4 + 2] - X[i * 4 - 1] > c.len * 10)) break; const g = crossingAt(c.r, i);
      if (!mayEnter(c, g, X[i * 4 + 1], g.end - c.s, c.len)) { while (c.claims.length > had) drop(c.claims[c.claims.length - 1]); c.next = from; c.wait = waited; return false; }
      claim(c, g); c.next++;
    } return true;
  }
  /* the next stop of a vehicle that was put somewhere on its route */
  function seat(c) { const i = c.r.halts.findIndex(h => h.s > c.s); c.halt = i < 0 ? c.r.halts.length : i; }
  const resting = c => c.r.night && hour > 5 && hour < 22;
  /* a jammed bus or tram goes on elsewhere on its route, out of sight */
  function leave(c, px, pz) {
    release(c, true); c.idle = c.v = c.next = 0;
    for (let i = 0; i < 20; i++) { c.s = random() * c.r.L; at(c.r, c.s, 1, 0, seek()); if (hypot(PT.x - px, PT.z - pz) > 1150) break; } seat(c);
  }
  function driveTransit(c, dt, px, py, pz) {
    if (resting(c)) { if (c.near) { c.near = false; c.O = c.M = null; release(c, true); } return; } const q = c.r, tr = c.ty.length, m0 = MOD[c.ty[0]]; c.len ||= c.ty.reduce((n, k) => n + MOD[k].L + .35, 0); if (c.dead && time - c.dead > 25) { if (!c.near) { c.dead = 0; c.gone = null; c.hp = []; c.hold = 0; c.s = random() * q.L; c.next = 0; seat(c); } }
    if ((c.hold -= dt) > 0) c.v = max(0, c.v - 4 * dt); else { c.idle = c.v < .2 ? (c.idle || 0) + dt : 0; let go = c.vm, clear = 99; const h = q.halts[c.halt], left = h ? h.s - c.s : 1e9; if (left < (c.k == 'p' ? 300 : 45)) go = min(go, max(1.2, c.k == 'p' ? Math.sqrt(1.4 * max(0, left)) : left * .3)); if (left < .6) { if (left > -4) c.hold = h.stop.wait || (c.k == 'p' ? 25 : rr(7, 13)); c.halt++; }
      if (c.near) { const f = c.O[0], fx = Math.sin(f.a), fz = Math.cos(f.a), look = c.k == 'p' ? 70 : 26, stop = h => { go = min(go, max(0, (h - m0.L / 2 - 5) * .7)); }; stop(ahead(f, fx, fz, look, player.x, player.y, player.z, 2.2)); if ((frame + c.id) % 12 == 0 || !c.beside) { near(c.beside ||= [], c.k == 'p' ? trains : transit, f, look + 14); near(c.cars ||= [], c.k == 'p' ? [] : cars, f, look + 14); } for (const e of c.beside) { const o = e.of; if (o == c) continue; const ex = e.x - f.x, ez = e.z - f.z; if (abs(ex) > look || abs(ez) > look) continue; if (ex * ex + ez * ez < 9) { const cos = Math.cos(e.a - f.a), h = ex * fx + ez * fz, lead = h + ex * Math.sin(e.a) + ez * Math.cos(e.a); if (cos < -.5) continue; if (e != o.O?.[0] ? h > 0 : cos > .3 && abs(lead) > 1 ? lead > 0 : o.id < c.id) go = 0; else continue; } if (Math.cos(e.a - f.a) > .3) stop(ahead(f, fx, fz, look, e.x, e.y, e.z, 2)); } for (const o of c.cars) if (abs(o.x - f.x) < look && abs(o.z - f.z) < look && (c.k == 't' || Math.cos(o.a - f.a) > .5)) { const h = ahead(f, fx, fz, look, o.x, o.y, o.z, c.k == 't' && c.idle > 8 && c.claims.length && Math.cos(o.a - f.a) < .7 ? 1.2 : 1.9) - MOD[o.m].extra; stop(h); clear = min(clear, h - 2.3 - m0.L / 2); } if (c.k != 'p') go = min(go, crossings(c, clear, dt)); if (q.tracks) { let i = 0; while (i < q.tracks.length && q.tracks[i + 1] / 10 < c.s) i += 4; const d = railGap(q.tracks.slice(i, i + 8), c.s, clear, c.v, c.len); if (d < Infinity) go = min(go, d < .3 ? 0 : Math.sqrt(4 * d)); } }
      c.v += clamp(go - c.v, -5 * dt, (c.k == 'p' ? .8 : 1.5) * dt); }
    if (c.idle > 80 && c.near && c.O && c.k != 'p' && hypot(c.O[0].x - px, c.O[0].z - pz) > 130) leave(c, px, pz);
    c.s += c.v * dt; if (c.claims.length) release(c, c.dead); if (c.s > q.L) { c.s = 0; c.v = 0; c.next = 0; seat(c); release(c, true); } at(q, c.s, 1, 0, c); { const was = c.near; c.near = hypot(PT.x - px, PT.z - pz) < 1100; if (c.near && !was) for (const o of close) if (o.near && o.O && o != c && (o.k == 'p') == (c.k == 'p') && abs(o.O[0].y - PT.y) < 4 && hypot(o.O[0].x - PT.x, o.O[0].z - PT.z) < 75) { c.near = false; if (!close.includes(c)) c.s += 80; break; } if (c.near && !was) close.push(c); } if (!c.near) { c.O = c.M = null; if (c.claims.length) release(c, true); return; }
    c.O ||= c.ty.map(() => ({})); c.M ||= c.ty.map(() => new THREE.Matrix4()); let s = c.s; for (let i = 0; i < tr; i++) { const m = MOD[c.ty[i]], h = m.L * .34; c.us ||= []; const u = c.us[i] ||= {}; at(q, s - m.L / 2 + h, 1, 0, u); F.x = PT.x; F.y = PT.y; F.z = PT.z; at(q, s - m.L / 2 - h, 1, 0, u); const y = c.k == 'p' ? .28 : .05; c.M[i].copy(pose(c.O[i], F.x, F.y + y, F.z, PT.x, PT.y + y, PT.z)); s -= m.L + (c.k == 'p' ? .7 : .35); if (s < 0 || c.gone?.[i]) { c.O[i].x = c.O[i].x + (c.gone?.[i] ? 0 : 0); if (c.gone?.[i]) continue; } draw(m, c.O[i], px, py, pz); if (abs(c.O[i].x - px) < 44 && abs(c.O[i].z - pz) < 44) box(c.O[i], m, c, i); }
  }
  function update(dt, eye = driver) {
    if (!E || !group.visible) return; time += dt; frame++; clock.value = time % CYCLE; const px = eye.x / K, pz = eye.z / K, py = eye.y / K; player.copy(driver).divideScalar(K); boxes.length = 0;
    for (let i = cars.length - 1; i >= 0; i--) if (cars[i].gone || hypot(cars[i].x - px, cars[i].z - pz) > RAD + 60) { release(cars[i], true); cars.splice(i, 1); }
    flow.around(px, pz); const first = api.fresh, want = flow.target(); api.fresh = false; for (let i = 0; i < (first ? 1600 : 7) && cars.length < want; i++) spawn(px, pz, first);
    if (cars.length > want * 1.15 + 3) { const c = cars[random() * cars.length | 0]; if (hypot(c.x - px, c.z - pz) > 300) c.gone = 1; }
    for (const [k, l] of lists) if (l.length) l.length = 0; else lists.delete(k); for (const c of cars) { const k = flow.id(c.e, c.d); (lists.get(k) || lists.set(k, []).get(k)).push(c); } for (const l of lists.values()) if (l.length > 1) l.sort(bySpot);
    for (const m of group.children) m.count = m.casters = 0; close.length = transit.length = trains.length = inCity.length = 0; for (const b of pt) if (b.near && b.O) { close.push(b); const all = b.k == 'p' ? trains : transit; for (let i = 0; i < b.O.length; i++) if (!b.gone?.[i]) { const q = b.O[i]; q.v = b.v; q.L = MOD[b.ty[i]].L; q.of = b; all.push(q); if (all == transit && abs(q.x - px) < RAD + 90 && abs(q.z - pz) < RAD + 90) inCity.push(q); } }
    for (const c of cars) driveCar(c, dt, px, py, pz);
    for (const c of pt) if (c.near || first) driveTransit(c, dt, px, py, pz); else if ((frame + c.id) % 8 == 0) driveTransit(c, dt * 8, px, py, pz);
    for (const m of group.children) { m.visible = m.count > 0; if (!m.count) continue; upload(m.instanceMatrix, m.count); if (m.instanceColor) { upload(m.instanceColor, m.count); upload(m.geometry.attributes.pick, m.count); } }
  }
  const each = f => { for (const c of cars) if (!c.gone) f(c, MOD[c.m], c, 0); for (const c of pt) if (c.near && c.O) c.O.forEach((o, i) => { if (!c.gone?.[i]) f(o, MOD[c.ty[i]], c, i); }); };
  const clear = () => { cars.length = 0; api.fresh = true; if (net) for (const J of net.list) J.active.length = 0; for (const c of pt) c.claims.length = 0; };
  /* signal posts: x, z, y, direction, start and length of the green light, in seconds of the clock */
  const signals = () => { const out = []; for (let i = 0; i < posts.length; i += 6) { const g = net.groups(net.list[posts[i + 4]])[posts[i + 5]]; out.push([posts[i] / 10, posts[i + 1] / 10, posts[i + 2] / 100, posts[i + 3] / 100, g.start, g.green]); } return { clock, posts: out }; };
  const api = {
    group, load, /* other streets in place of those it has: a result of loadStreets */ renew: use, size: k => MOD[k], signals, net: () => ({ E, flow, net, time }), update, boxes, cars, pt, err: '', fresh: true, setTime(t) { NT.value = t.st ? 1 : t.sun[1] < .4 ? .25 : 0; hour = t.hr; if (flow?.setHour(hour)) api.reset(); }, setScale(k) { K = k; group.scale.setScalar(k); clear(); }, reset() { clear(); },
    hitAt(x, y, z, r = .3) { x /= K; y /= K; z /= K; let h = false; each((o, m) => { if (h || abs(o.x - x) > 12 || abs(o.z - z) > 12 || y < o.y - r || y > o.y + m.h + r) return; const dx = x - o.x, dz = z - o.z, s = Math.sin(o.a), c = Math.cos(o.a); if (abs(dx * c - dz * s) < m.w + r && abs(dx * s + dz * c) < m.L / 2 + r) h = true; }); return h; },
    under(x, y, z, r) { x /= K; y /= K; z /= K; let f = null; each((o, m, ref, i) => { if (f || abs(o.x - x) > 12 || abs(o.z - z) > 12 || y < o.y - r || y > o.y + m.h + r) return; const dx = x - o.x, dz = z - o.z, s = Math.sin(o.a), c = Math.cos(o.a); if (abs(dx * c - dz * s) < m.w + r && abs(dx * s + dz * c) < m.L / 2 + r) f = [ref, i, m]; }); return f; },
    shot(x, y, z) { const f = api.under(x, y, z, .1); if (!f) return false; const [c, i] = f; c.dm = (c.dm || 0) + 1; if (c.r) { if (c.dm % 5 == 0) kill(c, i, .6); } else if (c.dm >= f[2].shots) kill(c, 0); return true; },
    /* 1 = wrecked, 2 = it holds */
    ram(x, y, z, r, v) { const f = api.under(x, y, z, r / K * .4); if (!f) return 0; if (f[0].r) return 2; if (v > f[2].crush) kill(f[0], 0); else { f[0].w = 2; f[0].v = 0; return 2; } return 1; },
    blast(p, r) { const x = p.x / K, y = p.y / K, z = p.z / K; let n = 0; const l = []; each((o, m, ref, i) => { const dx = x - o.x, dz = z - o.z, s = Math.sin(o.a), c = Math.cos(o.a), a = clamp(dx * s + dz * c, -m.L / 2, m.L / 2); if (hypot(dx - s * a, dz - c * a, y - o.y - 1) < r + 1) l.push([ref, i]); }); for (const [ref, i] of l) if (kill(ref, i, 1.4)) n++; return n; },
    stats: () => ({ vehicles: cars.length, transit: pt.length, nearby: pt.filter(c => c.near).length, stopped: cars.filter(c => c.v < .3).length }),
  }; return api;
}
