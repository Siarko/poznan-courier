import * as THREE from 'three';
import { voxelize, meshVox, cloneVox, carve, voxMaterial, voxGeo, createDebris } from './city/voxel.js';
import { storage } from './storage.js';
import { createRack } from './rack.js';

export const CFG = {
  hp: 100, rockets: 8, reload: 1.7, fireGap: .32, rail: { t: .2, acc: 90 }, flares: 4, flareReload: 7, repairHidden: 5, lockTime: .55, lockRange: 800, reticle: 260, aimRange: 900,
  // v: m/s, turn: rad/s, life: s, fuse: proximity radius, blast: damage radius
  shot: {
    homing: { v: 115, v0: 42, acc: 75, turn: .3, blind: .26, life: 7.5, dmg: 20, fuse: 4.2, blast: 11 },
    rocket: { v: 125, v0: 55, acc: 130, turn: 0, life: 5, dmg: 12, fuse: 3.4, blast: 9 },
    shell: { v: 160, v0: 160, acc: 0, turn: 0, life: 4.5, dmg: 23, fuse: 3.2, blast: 10 },
    flak: { v: 145, v0: 145, acc: 0, turn: 0, life: 3.2, dmg: 6, fuse: 3.4, blast: 6 },
    mine: { v: 250, v0: 90, acc: 280, turn: 2.6, life: 5, dmg: 60, fuse: 5, blast: 10 },
  },
  caps: [null, { heli: 1, jet: 0, tank: 0, ship: 0 }, { heli: 2, jet: 0, tank: 1, ship: 1 }, { heli: 2, jet: 1, tank: 2, ship: 1 }, { heli: 2, jet: 2, tank: 2, ship: 2 }, { heli: 3, jet: 3, tank: 3, ship: 2 }],
  foe: { heli: { hp: 60, r: 4.6, pts: 100, n: 'śmigłowiec' }, jet: { hp: 55, r: 6, pts: 150, n: 'odrzutowiec' }, tank: { hp: 120, r: 4, pts: 120, n: 'czołg' }, ship: { hp: 300, r: 14, pts: 400, n: 'okręt' }, van: { hp: 95, r: 2.8, pts: 40, n: 'furgonetka', f: 1 }, sedan: { hp: 60, r: 2.5, pts: 30, n: 'auto pościgowe', o: 1 } },
  lostAfter: 20, wreck: .5, turbo: 8, turboRefill: 10, flareChance: .2,
};
const { hypot, atan2, sin, cos, min, max, abs, sqrt, random, PI } = Math;
const rr = (a, b) => a + random() * (b - a), clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export function createCombat(g) {
  const { scene, cam, st, f, u, V, M4, Batch, flat, CYL, ICO, clouds, $ } = g;
  const S = { mode: 'free', hp: 100, rockets: 8, flares: 4, turbo: 1, dry: false, heat: 0, level: 1, score: 0, kills: 0, time: 0, dead: false, over: false, seen: 99, state: 'calm', calm: 9, last: V(), foes: [], shots: [], decoys: [], lock: null, lockT: 0, fire: 0, trig: false, hurt: 0, spawnT: 0, best: 0 };
  try { S.best = +storage.getItem('auto-rekord') || 0; } catch { }
  const a1 = V(), a2 = V(), a3 = V(), q1 = new THREE.Quaternion();

  const PN = g.coarse ? 900 : 2600, P = []; for (let i = 0; i < PN; i++) P.push({ l: 0 }); let pi = 0; const glows = [];
  const pg = new THREE.InstancedBufferGeometry(); pg.index = new THREE.PlaneGeometry(2, 2).index; pg.setAttribute('position', new THREE.PlaneGeometry(2, 2).attributes.position);
  const GN = PN + 200, ip = new Float32Array(GN * 4), ic = new Float32Array(GN * 4), ix = new Float32Array(GN * 2), at = (n, a, s) => { const b = new THREE.InstancedBufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); pg.setAttribute(n, b); return b; };
  const A1 = at('ip', ip, 4), A2 = at('ic', ic, 4), A3 = at('ix', ix, 2);
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `attribute vec4 ip,ic;attribute vec2 ix;varying vec2 p;varying vec4 c;varying float ad,nr;void main(){vec4 m=viewMatrix*vec4(ip.xyz,1.);float a=ix.y;p=position.xy;m.xy+=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy*ip.w;nr=smoothstep(1.,5.,-m.z);c=ic;ad=ix.x;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 p;varying vec4 c;varying float ad,nr;uniform vec3 tint;void main(){vec2 pq=floor(p*(ad>.5?5.:4.)+.5)/(ad>.5?5.:4.);float r=length(pq);float w=.08*sin(p.x*7.+p.y*3.)+.07*sin(p.y*9.-p.x*4.);float s=smoothstep(1.,ad>.5?0.:.25,r+(ad>.5?0.:w));float a=s*(ad>.5?s:1.)*c.a*nr;if(a<.003)discard;gl_FragColor=vec4(c.rgb*mix(tint,vec3(1.),ad)*a,a*(1.-ad));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  const pMesh = new THREE.Mesh(pg, pm); pMesh.frustumCulled = false; pMesh.layers.set(1); pMesh.renderOrder = 5; scene.add(pMesh);
  const part = (x, y, z, vx, vy, vz, dur, s0, s1, r, gg, b, a, add = 0, drag = 1.5) => { const q = P[pi = (pi + 1) % PN]; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.l = q.d = dur; q.s0 = s0; q.s1 = s1; q.r = r; q.g = gg; q.b = b; q.a = a; q.add = add; q.k = drag; q.rot = random() * 6.3; };
  const glow = (p, s, r, gg, b, a = 1) => glows.push(p.x, p.y, p.z, s, r, gg, b, a);
  function drawParts(dt) {
    let n = 0; const put = (x, y, z, s, r, gg, b, a, ad, ro) => { if (n >= GN) return; ip[n * 4] = x; ip[n * 4 + 1] = y; ip[n * 4 + 2] = z; ip[n * 4 + 3] = s; ic[n * 4] = r; ic[n * 4 + 1] = gg; ic[n * 4 + 2] = b; ic[n * 4 + 3] = a; ix[n * 2] = ad; ix[n * 2 + 1] = ro; n++; };
    for (const q of P) if (q.l > 0) { q.l -= dt; const k = 1 - q.l / q.d, e = Math.exp(-q.k * dt); q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vx *= e; q.vy *= e; q.vz *= e; put(q.x, q.y, q.z, mix(q.s0, q.s1, sqrt(k)), q.r, q.g, q.b, q.a * (1 - k) * min(1, k * 12 + .4), q.add, q.rot + k); }
    for (let i = 0; i < glows.length; i += 8) put(glows[i], glows[i + 1], glows[i + 2], glows[i + 3], glows[i + 4], glows[i + 5], glows[i + 6], glows[i + 7], 1, 0); glows.length = 0;
    pg.instanceCount = n; for (const a of [A1, A2, A3]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  const flash = new THREE.PointLight(0xffa860, 0, 160, 1.6); flash.layers.enable(1); scene.add(flash); let flashT = 0;
  const veil = p => clouds.through(cam.position, p, 14);

  const OL = '#5b6147', DK = '#23262a', GR = '#7d858c', RD = '#d8402a', B3 = (b, x, y, z, sx, sy, sz, c, yaw) => b.box(x, y, z, sx, sy, sz, c, yaw || 0);
  const SPH = new THREE.SphereGeometry(1, 14, 10), geo = b => b.build();
  const heliB = new Batch().geom(SPH, M4(0, 0, .6, 0, 0, 0, 1.25, 1.35, 3), OL).geom(SPH, M4(0, .25, 2.1, 0, 0, 0, 1, .95, 1.6), DK).geom(new THREE.CylinderGeometry(.22, .55, 6, 8), M4(0, .35, -4.4, -PI / 2), OL);
  B3(heliB, 0, .3, -7.2, .16, 2, .9, OL); B3(heliB, 0, .35, -6.8, 2.2, .1, .7, OL); B3(heliB, 0, 1, .3, 1.2, .7, 2.4, OL); B3(heliB, 0, -.35, .4, 4.4, .14, .9, OL);
  for (const s of [-1, 1]) { heliB.geom(CYL, M4(s * 1.9, -.62, .5, PI / 2, 0, 0, .3, 1.7, .3), DK); B3(heliB, s * .95, -1.75, .4, .12, .12, 4, DK); B3(heliB, s * .85, -1.7, 1.4, .08, .7, .08, DK); B3(heliB, s * .85, -1.7, -.6, .08, .7, .08, DK); }
  const rotB = new Batch(); for (let k = 0; k < 2; k++) rotB.geom(new THREE.BoxGeometry(12, .07, .34), M4(0, 0, 0, 0, k * PI / 2), DK);
  const jetB = new Batch().geom(new THREE.ConeGeometry(.62, 3.6, 10), M4(0, 0, 6, PI / 2), GR).geom(new THREE.CylinderGeometry(.62, .85, 7, 10), M4(0, 0, .7, PI / 2), GR).geom(SPH, M4(0, .55, 2.9, 0, 0, 0, .42, .5, 1.5), DK).geom(new THREE.CylinderGeometry(.62, .5, 1.2, 10), M4(0, 0, -3.3, PI / 2), DK);
  for (const s of [-1, 1]) {
    const w = (a, b, c, d) => { const p = [a, b, c, d].map(q => V(q[0] * s, q[1], q[2])); jetB.quad(p[0], p[1], p[2], p[3], GR).quad(p[3], p[2], p[1], p[0], GR); };
    w([.6, 0, 2.4], [4.8, 0, -2.2], [4.8, 0, -3], [.6, 0, -2.8]); w([.6, .05, -2.4], [2.4, .05, -4.2], [2.4, .05, -4.8], [.6, .05, -4]); w([.5, .4, -1.8], [1.1, 2.3, -3.6], [1.1, 2.3, -4.3], [.5, .4, -3.8]);
    B3(jetB, s * .85, -.5, 1.2, .6, .9, 2.4, GR); jetB.geom(CYL, M4(s * 3, -.25, -.9, PI / 2, 0, 0, .13, 2.4, .13), '#eceae2'); B3(jetB, s * 4.8, -.05, -2.6, .12, .12, .7, RD);
  }
  const tankB = new Batch(); B3(tankB, 0, .55, 0, 2.6, .85, 5.6, OL); B3(tankB, 0, 1.3, -.3, 3.4, .35, 5, OL);
  for (const s of [-1, 1]) { B3(tankB, s * 1.5, .1, 0, .7, 1, 6, DK); for (let k = -2; k < 3; k++) tankB.geom(CYL, M4(s * 1.88, .55, k * 1.15, 0, 0, PI / 2, .44, .08, .44), '#4a4e40'); }
  const turB = new Batch(); B3(turB, 0, 0, -.2, 2.3, .8, 2.9, OL); B3(turB, .5, .8, -.4, .7, .25, .7, DK); const barB = new Batch().geom(new THREE.CylinderGeometry(.13, .16, 4.4, 9), M4(0, 0, 2.2, PI / 2), DK).geom(CYL, M4(0, 0, 4.3, PI / 2, 0, 0, .21, .6, .21), DK);
  const shipB = new Batch(); { const s = new THREE.Shape(); s.moveTo(-6, -30); s.lineTo(6, -30); s.lineTo(6.4, 8); s.quadraticCurveTo(5, 24, 0, 34); s.quadraticCurveTo(-5, 24, -6.4, 8); s.closePath(); shipB.geom(new THREE.ExtrudeGeometry(s, { depth: 5.4, bevelEnabled: false }), new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, 4, 0), '#6d7880').geom(new THREE.ExtrudeGeometry(s, { depth: .5, bevelEnabled: false }), new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, .4, 0), '#8c2f26'); }
  B3(shipB, 0, 4, -4, 9, 4, 20, '#87929a'); B3(shipB, 0, 8, 0, 7, 3.4, 9, '#939ea6'); B3(shipB, 0, 9.4, 4.55, 6.4, 1.1, .1, DK); B3(shipB, 0, 8, -10, 4, 5, 5, '#6d7880'); B3(shipB, 0, 11.4, 0, 1, 9, 1, '#6d7880'); B3(shipB, 0, 17, 0, 6, .3, .3, DK); B3(shipB, 0, 4, 14, 5, .8, 5, DK); for (let k = 0; k < 6; k++) B3(shipB, (k % 2 - .5) * 2, 4.8, 12.6 + (k >> 1) * 1.5, 1.2, .1, 1, '#c9ced1');
  const manB = (b, x, y, z) => { B3(b, x, y, z, .5, .55, .32, '#2f3a4a'); B3(b, x, y + .55, z, .3, .3, .3, '#d9a77f'); B3(b, x, y + .78, z, .34, .12, .34, '#1c1d20'); B3(b, x + .2, y + .32, z + .35, .13, .13, .6, '#2f3a4a'); B3(b, x + .2, y + .34, z + .74, .08, .16, .26, '#0d0e10'); };
  const wheels4 = (b, zs, x, r) => { for (const z of zs) for (const s of [-1, 1]) b.geom(CYL, M4(s * x, r, z, 0, 0, PI / 2, r, .3, r), '#121315'); };
  const vanB = new Batch(); { const C = '#3a4048', D = '#1d2329'; B3(vanB, 0, .35, 0, 2, .55, 5.2, C); B3(vanB, 0, .9, -.55, 2, 1.35, 4.1, C); B3(vanB, 0, .9, 1.85, 1.96, .3, 1.3, C); B3(vanB, 0, 1.2, 1.5, 1.8, .85, .7, D); B3(vanB, 0, 1.45, .55, 2.04, .5, .8, D); B3(vanB, 0, .8, 0, 2.05, .14, 5.1, '#c2351f'); B3(vanB, 0, .3, 2.7, 2.05, .35, .3, '#15171a'); B3(vanB, 0, .3, -2.65, 2, .25, .2, '#15171a'); for (const s of [-1, 1]) { B3(vanB, s * .72, .72, 2.55, .4, .24, .14, '#fff6d8'); B3(vanB, s * .8, .9, -2.6, .26, .5, .1, '#c5221a'); } wheels4(vanB, [-1.6, 1.7], .92, .42); B3(vanB, 0, 2.22, -.5, 1, .08, .9, D); manB(vanB, 0, 2.2, -.5); }
  const sedB = new Batch(); { const C = '#17181c', D = '#0b0e12'; B3(sedB, 0, .3, 0, 1.85, .55, 4.6, C); B3(sedB, 0, .85, -.3, 1.6, .5, 2.4, '#2b3a46'); B3(sedB, 0, 1.3, -.4, 1.5, .12, 1.7, C); B3(sedB, 0, .62, 0, 1.9, .1, 4.5, '#d9a21b'); B3(sedB, 0, .25, 2.4, 1.9, .4, .3, '#8a9299'); B3(sedB, 0, .86, 1.5, .6, .14, .9, D); for (const s of [-1, 1]) { B3(sedB, s * .65, .58, 2.3, .4, .18, .12, '#fff6d8'); B3(sedB, s * .65, .62, -2.32, .4, .18, .1, '#c5221a'); } wheels4(sedB, [-1.4, 1.45], .84, .38); }
  /* voxel size in metres */
  const VX = { heli: voxelize(geo(heliB), .3), jet: voxelize(geo(jetB), .28), tank: voxelize(geo(tankB), .27), tur: voxelize(geo(turB), .27), bar: voxelize(geo(barB), .2), ship: voxelize(geo(shipB), .9), van: voxelize(geo(vanB), .13), sedan: voxelize(geo(sedB), .12) }, G = {}; for (const k in VX) G[k] = meshVox(VX[k]); G.rot = voxGeo(geo(rotB), .3);
  const VM = voxMaterial(), burnt = voxMaterial({}, .22), mesh = k => { const o = new THREE.Mesh(G[k], VM); o.castShadow = o.receiveShadow = true; o.vk = k; return o; };
  const mk = { heli() { const o = mesh('heli'), r = mesh('rot'); r.position.y = 1.9; o.add(r); const t = mesh('rot'); t.scale.setScalar(.17); t.rotation.z = PI / 2; t.position.set(.2, 1.5, -7.3); o.add(t); o.rot = [r, t]; return o; }, jet: () => mesh('jet'), tank() { const o = mesh('tank'), t = mesh('tur'), b = mesh('bar'); t.position.y = 1.65; b.position.set(0, .45, 1.1); t.add(b); o.add(t); o.tur = t; o.bar = b; return o; }, ship: () => mesh('ship'), van: () => mesh('van'), sedan: () => mesh('sedan') };
  const debris = createDebris({ scene, max: g.coarse ? 500 : 5200, ground: (x, z, y) => max(g.groundH(x, z, y), g.waterY(x, z)) });
  /* p in world coordinates; p = null: the whole model */
  const lp = V(), wp = V(), wn = V();
  function chew(e, p, r, push = 12, keep = 0, cap = 420) {
    e.o.updateMatrixWorld(true); for (const o of [e.o, e.o.tur, e.o.bar]) {
      if (!o || !VX[o.vk]) continue; if (!o.vox) { o.vox = cloneVox(VX[o.vk]); o.vox.full = o.vox.left = o.vox.cells.reduce((n, c) => n + (c ? 1 : 0), 0); } if (p) o.worldToLocal(lp.copy(p)); const S = o.vox.S, list = [], cut = carve(o.vox, p ? lp : null, r, (x, y, z, c, id) => list.push([x, y, z, c, id]), keep); if (!cut) continue; o.vox.left -= cut;
      const q = min(1, cap / list.length), sz = S * min(1.9, Math.cbrt(1 / q)); for (const [x, y, z, c, id] of list) { if (random() > q) continue; wp.set(x, y, z).applyMatrix4(o.matrixWorld); wn.copy(wp).sub(p || e.p).normalize(); const v = push * rr(.35, 1.3); debris.add(wp.x, wp.y, wp.z, e.v.x * .75 + wn.x * v + rr(-2, 2), e.v.y * .75 + wn.y * v + rr(1, 7), e.v.z * .75 + wn.z * v + rr(-2, 2), sz * rr(.8, 1.05), c, id == 1 || random() < .3 ? rr(.5, 1.1) : 0, rr(3, 6.5)); }
      if (o.own) o.geometry.dispose(); o.geometry = meshVox(o.vox); o.own = true;
    }
  }
  const imesh = (gg, c, n) => { const o = new THREE.InstancedMesh(gg, c, n); o.frustumCulled = false; o.count = 0; scene.add(o); return o; };
  const missB = new Batch().geom(new THREE.CylinderGeometry(.17, .17, 2.6, 8), M4(0, 0, 0, PI / 2), '#f2efe8').geom(new THREE.ConeGeometry(.17, .6, 8), M4(0, 0, 1.6, PI / 2), RD); B3(missB, 0, -.45, -1.1, .05, .9, .5, DK); B3(missB, 0, -.025, -1.1, .9, .05, .5, DK);
  const rack = createRack({ g, imesh, VM, S, CFG, snd: () => snd }), iMiss = imesh(voxGeo(geo(missB), .12), VM, 70), iShell = imesh(new THREE.BoxGeometry(.28, .28, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, .7) }), 160);

  const say = (t, d) => g.msg(t, d), ground = (x, z) => max(g.groundH(x, z, 1e4), g.waterY(x, z)), seaD = (x, z) => g.terrainH(x, z) - g.waterY(x, z), dist = (a, b) => hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  function clear(a, b) { const L = dist(a, b), n = min(70, Math.ceil(L / 9)); for (let i = 1; i < n; i++) { const t = i / n, x = mix(a.x, b.x, t), y = mix(a.y, b.y, t), z = mix(a.z, b.z, t); if (g.terrainH(x, z, y) > y || g.blocked(x, y, z, 0)) return false; } return true; }
  const turnTo = (dir, to, m) => { const c = clamp(dir.dot(to), -1, 1), an = Math.acos(c); if (an < 1e-4) return dir; a3.crossVectors(dir, to); if (a3.lengthSq() < 1e-8) a3.set(0, 1, 0); return dir.applyAxisAngle(a3.normalize(), min(an, m)).normalize(); };
  const snd = {
    noise(fr, q, vol, dur, type = 'lowpass', end = fr * .3) { const au = g.au(); if (!au || g.muted()) return; const { a, out, nb } = au, s = a.createBufferSource(), l = a.createBiquadFilter(), e = a.createGain(), t = a.currentTime; s.buffer = nb; s.loop = true; l.type = type; l.Q.value = q; l.frequency.setValueAtTime(fr, t); l.frequency.exponentialRampToValueAtTime(max(30, end), t + dur); e.gain.setValueAtTime(vol, t); e.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(l).connect(e).connect(out); s.start(t, random()); s.stop(t + dur); },
    boom(p, k = 1) { const d = dist(p, st.p), v = clamp(1.7 * k / (1 + d / 90), 0, 1.5); if (v > .03) snd.noise(700 - min(500, d), .7, v, 1.1 + k * .5); },
    beep(fr, v = .12, d = .07) { const au = g.au(); if (!au || g.muted()) return; const { a, out } = au, o = a.createOscillator(), e = a.createGain(), t = a.currentTime; o.type = 'square'; o.frequency.value = fr; e.gain.setValueAtTime(v, t); e.gain.setValueAtTime(v, t + d); e.gain.linearRampToValueAtTime(0, t + d + .02); o.connect(e).connect(out); o.start(t); o.stop(t + d + .03); },
  };
  let loop = null; function loops() { const au = g.au(); if (!au) return; if (!loop) { const { a, out, nb } = au, s = a.createBufferSource(), l = a.createBiquadFilter(), e = a.createGain(), o = a.createOscillator(), m = a.createGain(), e2 = a.createGain(); s.buffer = nb; s.loop = true; l.type = 'lowpass'; l.frequency.value = 260; o.type = 'sawtooth'; o.frequency.value = 13; m.gain.value = .5; e.gain.value = .5; o.connect(m).connect(e.gain); e2.gain.value = 0; s.connect(l).connect(e).connect(e2).connect(out); s.start(); o.start(); loop = e2; } let d = 1e9; for (const e of S.foes) if (e.k == 'heli' && !e.dead) d = min(d, dist(e.p, st.p)); loop.gain.setTargetAtTime(d < 600 && !S.paused ? 1.6 / (1 + d / 45) : 0, au.a.currentTime, .15); }

  function boom(p, k = 1, debris = 1) {
    const vis = max(.15, veil(p)), n = g.coarse ? 8 : 16; snd.boom(p, k); if (k > .5) { flash.position.copy(p); flashT = 1; flash.userData.k = k * vis; }
    part(p.x, p.y, p.z, 0, 0, 0, .16, 5 * k, 13 * k, 6, 4, 2, vis, 1);
    for (let i = 0; i < n; i++) { a1.randomDirection(); const v = rr(3, 17) * k; part(p.x, p.y, p.z, a1.x * v, a1.y * v + 3, a1.z * v, rr(.35, .8), 1.4 * k, rr(3, 6) * k, 4.5, rr(1.1, 2.2), .3, .8 * vis, 1, 2.6); }
    for (let i = 0; i < n * .8; i++) { a1.randomDirection(); const v = rr(2, 10) * k, c = rr(.09, .2); part(p.x, p.y, p.z, a1.x * v, a1.y * v + rr(2, 6), a1.z * v, rr(1.2, 2.8), 2 * k, rr(5, 9) * k, c, c * .95, c * .9, .6 * vis, 0, 1.6); }
    if (debris) for (let i = 0; i < 7; i++) { a1.randomDirection(); part(p.x, p.y, p.z, a1.x * 34, abs(a1.y) * 30, a1.z * 34, rr(.5, 1), .5, .12, 6, 3, .8, vis, 1, .8); }
  }

  function shoot(kind, p, dir, mine, target, vel) {
    const c = CFG.shot[kind], s = { kind, c, mine, p: p.clone(), d: dir.clone().normalize(), v: c.v0, life: c.life, tgt: target, t: 0, trail: 0, vis: 1, visT: 0, near: 1e9, warned: false }; if (vel) s.v += max(0, vel.dot(s.d)) * .8; S.shots.push(s);
    if (kind != 'flak' && kind != 'shell') { snd.noise(mine ? 1500 : 1000, .8, mine ? .5 : clamp(1.1 / (1 + dist(p, st.p) / 120), 0, .5), .7, 'bandpass', 300); if (!mine) part(p.x, p.y, p.z, 0, 0, 0, .12, 1.5, 4, 5, 3.4, 1.6, veil(p), 1); } else if (kind == 'shell') { snd.boom(p, .7); part(p.x, p.y, p.z, 0, 0, 0, .14, 2, 7, 6, 4, 1.6, veil(p), 1); }
    return s;
  }
  function hitFoe(e, dmg, why, at = null) {
    if (e.dead) return; e.hp -= dmg; e.flash = .12; const big = e.k == 'ship'; if (e.hp > 0) { chew(e, at || e.p, (big ? 4.6 : e.ctl ? .75 : 1.1) + dmg * (big ? .02 : .012), 9); if (!e.ctl || e.o.vox.left > e.o.vox.full * CFG.wreck) return; e.hp = 0; }
    chew(e, at || e.p, big ? 11 : CFG.foe[e.k].r * .62, 17, .12); e.dead = true; e.dt = 0; const c = CFG.foe[e.k]; S.kills++; S.heat += .28; S.score += c.pts * (why == 'ram' ? 2 : 1); boom(e.p, e.k == 'ship' ? 2.2 : e.ctl ? .85 : 1.35);
    e.spin = rr(-3, 3); e.o.traverse(m => { if (m.isMesh && e.k != 'ship') m.material = burnt; }); if (e.o.rot) { e.o.rot[0].visible = false; for (let i = 0; i < 46; i++) debris.add(e.p.x + rr(-5, 5), e.p.y + 2, e.p.z + rr(-5, 5), e.v.x + rr(-22, 22), rr(2, 14), e.v.z + rr(-22, 22), .3, [.02, .024, .028], 0, rr(3, 6)); } if (e.dyn) { const i = g.dyn.indexOf(e.dyn); if (i >= 0) g.dyn.splice(i, 1); }
    const q = c.f ? 'a' : c.o ? 'e' : 'y', zl = S.mode == 'courier' ? ' zł' : ''; say(why == 'ram' ? `Staranowan${q} ${c.n}  +${c.pts * 2}${zl}` : why == 'crash' ? `Rozbił${c.f ? 'a' : c.o ? 'o' : ''} się ${c.n}  +${c.pts}${zl}` : `Zniszczon${q} ${c.n}  +${c.pts}${zl}`, 1.7); g.ding(520, .3);
  }
  function hurt(d, from) { if (S.dead || S.mode == 'free') return; S.hp -= d; S.hurt = min(1, S.hurt + .25 + d / 45); S.quiet = 0; if (d > 4) chips(min(26, 4 + d * .7 | 0), 9); if (from) S.hurtFrom = from.clone(); if (S.hp <= 0) die(); }
  function explode(s, direct) {
    const small = s.kind == 'flak'; if (small) { const v = veil(s.p); part(s.p.x, s.p.y, s.p.z, 0, 0, 0, .15, 1, 3.4, 5, 3, 1, v, 1); part(s.p.x, s.p.y, s.p.z, 0, 1, 0, 1.4, 1.4, 4.5, .12, .12, .12, .55 * v); snd.boom(s.p, .3); } else boom(s.p, .8, 1);
    if (s.mine) { for (const e of S.foes) { const d = max(0, dist(e.p, s.p) - CFG.foe[e.k].r); if (e == direct || d < s.c.blast) hitFoe(e, e == direct ? s.c.dmg : s.c.dmg * (1 - d / s.c.blast) * .8, 'rocket', s.p); } }
    else { const d = dist(st.p, s.p); if (d < s.c.blast) { const k = direct == st ? 1 : clamp(1.25 - d / s.c.blast, 0, 1); hurt(s.c.dmg * k, s.p); a1.subVectors(st.p, s.p).normalize(); st.v.addScaledVector(a1, 9 * k * (small ? .15 : 1)); if (!small) st.w.add(a2.randomDirection().multiplyScalar(1.6 * k)); } }
    s.life = -1; if (!small) g.impact(s.p, s.kind, s.mine);
  }
  const solidAt = p => p.y < max(g.terrainH(p.x, p.z, p.y), g.waterY(p.x, p.z)) || g.hitAny(p.x, p.y, p.z, .1);
  /* what the reticle covers on screen; a ray from the camera, because the rockets start beside and below it */
  function aimPoint() {
    const o = cam.position, d = V().copy(st.p).addScaledVector(f, CFG.reticle).sub(o).normalize(), p = V(), start = max(4, a1.subVectors(st.p, o).dot(d) + 3), on = t => p.copy(o).addScaledVector(d, t); let far = CFG.aimRange, foe = null;
    for (const e of S.foes) { if (e.dead || e.k == 'ship') continue; a1.subVectors(e.p, o); const t = a1.dot(d); if (t > start && t < far && a1.lengthSq() - t * t < (CFG.foe[e.k].r * 1.15) ** 2) { far = t; foe = e; } }
    const ships = S.foes.filter(e => e.k == 'ship' && !e.dead);
    for (let t = start; t < far; t += 2) if (solidAt(on(t)) || ships.some(e => inShip(e, p, 0))) { for (let k = 0; k < 4 && t > start; k++) { t -= .5; if (!solidAt(on(t))) break; } return { p: on(t), o: o.clone(), d, foe: null }; }
    return { p: on(far), o: o.clone(), d, foe };
  }
  const flight = (c, v0, D) => { const t = (c.v - v0) / c.acc, d = (v0 + c.v) / 2 * t; return D > d ? t + (D - d) / c.v : (sqrt(v0 * v0 + 2 * c.acc * D) - v0) / c.acc; };
  /* joining the line of sight early keeps the rocket off things the player sees over from the camera */
  const sightPoint = (s, out) => { const { o, d } = s.sight; const t = out.subVectors(s.p, o).dot(d) + max(12, s.v * .08); return out.copy(o).addScaledVector(d, t); };
  /* on the rail the rocket moves with the car; it gets its own course when it leaves the drawer */
  function rail(s, dt) {
    s.rail += dt; const R = CFG.rail, x = .5 * R.acc * s.rail ** 2; s.p.copy(s.slot); s.p.z += x; s.p.applyQuaternion(st.q).add(st.p); s.d.copy(f); if (random() < dt * 90) { a1.copy(s.p).addScaledVector(f, -.6); part(a1.x, a1.y, a1.z, st.v.x - f.x * 9, st.v.y - f.y * 9, st.v.z - f.z * 9, .5, .12, .7, .8, .78, .74, .5); }
    a1.copy(s.p).addScaledVector(f, -.6); glow(a1, .45 + random() * .2, 6, 3, 1, .9); if (s.rail < R.t) return;
    s.rail = null; s.t = 0; const v = max(0, st.v.dot(f)) + R.acc * R.t, T = s.tgt;
    if (T && !T.dead) { a2.subVectors(T.p, s.p).normalize(); s.d.lerp(a2, .5).normalize(); }
    else { const e = s.aim.foe; if (!e || e.dead) { s.sight = s.aim; sightPoint(s, a1); } else { a1.copy(e.p); for (let i = 0; i < 2; i++) { const t = flight(s.c, v, dist(a1, s.p)); a1.copy(e.p).addScaledVector(e.v, t); } } a1.sub(s.p).normalize(); if (a1.dot(f) > .5) s.d.copy(a1); else s.sight = null; }
    s.v = max(R.acc * R.t, st.v.dot(s.d) + R.acc * R.t);
  }
  function launch(q) {
    const slot = rack.take(), p = slot.clone().applyQuaternion(st.q).add(st.p), s = shoot('mine', p, f, true, q.tgt, null); Object.assign(s, { rail: 0, slot, aim: q.aim }); S.rockets--; S.fire = CFG.fireGap;
    a1.copy(p).addScaledVector(f, -.6); part(a1.x, a1.y, a1.z, st.v.x, st.v.y, st.v.z, .12, .4, 1.1, 5, 3.4, 1.6, 1, 1, 0);
  }
  function moveShots(dt) {
    let inc = null, iT = 1e9;
    for (const s of S.shots) {
      if (s.rail != null) { rail(s, dt); continue; }
      s.t += dt; s.life -= dt; const c = s.c; s.v = min(s.v + c.acc * dt, max(c.v, s.v - 40 * dt)); const old = a2.copy(s.p).clone();
      if (c.turn && s.tgt) {
        const T = s.tgt, tp = T === st ? st.p : T.p, tv = T === st ? st.v : T.v || a3.set(0, 0, 0); if (T.dead || T.life <= 0) s.tgt = null; else {
          const D = dist(s.p, tp); a1.subVectors(tp, s.p).multiplyScalar(1 / (D || 1)); const cl = max(35, (s.mine ? s.v : max(s.v, c.v * .8)) - tv.dot(a1)), t = min(s.mine ? 1.4 : 3, D / cl); a1.copy(tp).addScaledVector(tv, t).sub(s.p).normalize();
          if (s.t > .22 && (s.mine || D > s.v * c.blind)) turnTo(s.d, a1, c.turn * dt * (s.mine ? 1 : min(1, .35 + s.t)));
          if (T === st) {
            if (s.see == null || (s.seeT -= dt) < 0) { s.seeT = .2; s.see = clouds.through(s.p, st.p, 22); if (s.see < .12 && random() < .5) { s.tgt = null; s.lost = true; } }
            for (const q of S.decoys) if (!q.tried?.has(s) && dist(q.p, s.p) < 260) { (q.tried ??= new Set()).add(s); if (random() < CFG.flareChance) { s.tgt = q; break; } }
          }
          if (D < s.near) s.near = D; else if (D > s.near + 14 && s.near < 70 && s.t > .8) { s.tgt = null; s.life = min(s.life, 1.6); if (!s.mine && T === st) S.dodged = (S.dodged || 0) + 1, S.score += 10; }
        }
      }
      if (s.sight) s.d.copy(sightPoint(s, a1).sub(s.p).normalize());
      if (s.kind == 'shell') s.d.y -= 9 / s.v * dt, s.d.normalize();
      s.p.addScaledVector(s.d, s.v * dt); const seg = s.v * dt;
      if ((s.visT -= dt) < 0) { s.visT = .12; s.vis = veil(s.p); }
      if (s.kind != 'flak' && s.kind != 'shell') { s.trail += seg; const st_ = g.coarse ? 6 : 2.6, tl = s.mine ? .55 * rack.scale(s.t) : 1.6; while (s.trail > st_) { s.trail -= st_; const x = s.p.x - s.d.x * (s.trail + tl), y = s.p.y - s.d.y * (s.trail + tl), z = s.p.z - s.d.z * (s.trail + tl), w = s.mine ? .8 : .72; part(x, y, z, rr(-.6, .6), rr(-.3, .8), rr(-.6, .6), s.mine ? .9 : 1.7, s.mine ? min(.4, .15 + s.t) : .4, s.mine ? 1.6 : 2.3, w, w * .97, w * .93, .5 * s.vis, 0, 1); } const D = dist(s.p, cam.position); a1.copy(s.p).addScaledVector(s.d, -tl); glow(a1, max(s.mine ? min(1.1, .5 + s.t * 2) : 1.1, D * .011), 6, 3, 1, .9 * s.vis); }
      else { const D = dist(s.p, cam.position); glow(s.p, max(s.kind == 'shell' ? 1.4 : .7, D * (s.kind == 'shell' ? .012 : .006)), 5, 2.4, .5, .8 * s.vis); }
      // nearest point of the segment covered this frame, so fast shots cannot skip a target
      const near = (c0, rad) => { a1.subVectors(c0, old); const k = clamp(a1.dot(s.d), 0, seg); return a1.addScaledVector(s.d, -k).lengthSq() < rad * rad; };
      if (s.mine) { for (const e of S.foes) if (!e.dead && (e.k == 'ship' ? inShip(e, s.p, 3) : near(e.p, CFG.foe[e.k].r))) { explode(s, e); break; } }
      else { if (!S.dead && near(st.p, c.fuse)) explode(s, st); else { const d = dist(s.p, st.p); a1.subVectors(st.p, s.p); const cl = a1.dot(s.d) / d * s.v - st.v.dot(a1) / d; if (cl > 10 && s.kind != 'flak' && (s.tgt === st || a1.normalize().dot(s.d) > .985)) { s.eta = d / cl; if (s.eta < iT) { iT = s.eta; inc = s; } } else s.eta = null; } for (const q of S.decoys) if (s.life > 0 && s.tgt == q && near(q.p, 6)) { q.life = 0; explode(s, q); } }
      if (s.mine && s.life > 0) { const n = Math.ceil(seg); for (let i = 1; i <= n; i++) { a1.copy(old).addScaledVector(s.d, seg * i / n); if (solidAt(a1)) { s.p.copy(a1); old.copy(a1).addScaledVector(s.d, -seg / n); break; } } }
      if (s.life > 0 && (s.mine || s.t > .08)) { const h = g.terrainH(s.p.x, s.p.z, s.p.y), wy = g.waterY(s.p.x, s.p.z); if (s.p.y < max(h, wy) || g.hitAny(s.p.x, s.p.y, s.p.z, .1)) { if (h < wy && s.p.y < wy) for (let i = 0; i < 6; i++) part(s.p.x + rr(-1, 1), wy + .5, s.p.z + rr(-1, 1), rr(-3, 3), rr(9, 18), rr(-3, 3), 1, 1, 3.5, .8, .9, .95, .6); s.p.copy(old); explode(s); } }
      if (s.life <= 0 && s.life > -.9 && s.kind != 'flak') explode(s); else if (s.life <= 0 && s.kind == 'flak' && s.life > -.9) explode(s);
    }
    S.shots = S.shots.filter(s => s.life > 0); S.inc = inc; S.eta = iT;
    if (inc && !S.dead) { S.bt = (S.bt || 0) - dt; if (S.bt < 0) { S.bt = clamp(iT * .16, .07, .5); snd.beep(iT < 1 ? 1500 : 1050, .1, .05); } } else S.bt = 0;
    let m = 0, n = 0; for (const s of S.shots) { q1.setFromUnitVectors(Z, s.d); const M = mt.compose(s.p, q1, one); if (s.kind == 'flak' || s.kind == 'shell') { if (n < 160) iShell.setMatrixAt(n++, M); } else if (s.mine) rack.put(s.p, s.rail == null ? q1 : st.q, rack.scale(s.rail == null ? s.t : 0)); else if (m < 70) iMiss.setMatrixAt(m++, M); } rack.commit(); iMiss.count = m; iShell.count = n; iMiss.instanceMatrix.needsUpdate = iShell.instanceMatrix.needsUpdate = true;
  }
  const mt = new THREE.Matrix4(), one = V(1, 1, 1);
  const inShip = (e, p, m) => { const dx = p.x - e.p.x, dz = p.z - e.p.z, c = cos(e.yaw), s = sin(e.yaw); return abs(dx * c - dz * s) < 6.5 + m && abs(dx * s + dz * c) < 32 + m && p.y < e.p.y + 13 + m; };

  function add(k, p) { const e = { k, p: p.clone(), v: V(), hp: CFG.foe[k].hp, o: mk[k](), yaw: atan2(st.p.x - p.x, st.p.z - p.z), cd: rr(2, 4), see: 0, seeT: random() * .2, t: 0, side: random() < .5 ? 1 : -1, d: V(), flash: 0, q: new THREE.Quaternion() }; e.d.subVectors(st.p, p).normalize(); scene.add(e.o); if (k == 'tank' || k == 'ship') { e.dyn = { b: { x: p.x, z: p.z, y0: p.y, y1: p.y + (k == 'tank' ? 2.4 : 11), hx: k == 'tank' ? 1.9 : 6, hz: k == 'tank' ? 3 : 31, c: 1, s: 0 }, hit(v) { if (v > 5 && !(e.ramT > 0)) { e.ramT = .5; hitFoe(e, v * (k == 'tank' ? 2.7 : 1.6), 'ram', st.p); hurt(min(60, v * .95), e.p); boom(st.p, .45, 1); } } }; g.dyn.push(e.dyn); } S.foes.push(e); return e; }
  const flatSea = (x, z) => { for (const [a, b] of [[0, 0], [48, 0], [-48, 0], [0, 48], [0, -48]]) if (seaD(x + a, z + b) > -4) return false; return true; };
  function spawn(k) {
    for (let i = 0; i < 40; i++) {
      const a = rr(0, 2 * PI), air = k == 'heli' || k == 'jet', R = k == 'heli' ? rr(420, 620) : k == 'jet' ? rr(1000, 1400) : k == 'tank' ? rr(170, 420) : rr(330, 950), lead = k == 'tank' ? 3 : 0; let x = st.p.x + st.v.x * lead + sin(a) * R, z = st.p.z + st.v.z * lead + cos(a) * R;
      if (air) return add(k, V(x, max(ground(x, z) + 45, st.p.y + rr(10, 60)), z));
      if (k == 'ship') { if (flatSea(x, z) && !S.foes.some(e => e.k == 'ship' && dist(e.p, a1.set(x, 0, z)) < 160)) return add(k, V(x, g.waterY(x, z), z)); continue; }
      if (g.inCity(x, z, 6)) { const c = g.C, q = c.x - c.h, w = c.z - c.h; if (random() < .5) x = q + 84 * Math.round((x - q) / 84); else z = w + 84 * Math.round((z - w) / 84); }
      const h = g.terrainH(x, z); if (h - g.waterY(x, z) < .9 || h < 1 || h > 125 || abs(g.terrainH(x + 5, z) - h) + abs(g.terrainH(x, z + 5) - h) > 2.6 || g.blocked(x, h + 1.5, z, 3.5)) continue; const e = add(k, V(x, h, z)); e.city = g.inCity(x, z, 6); return e;
    } return null;
  }
  const lead = (e, v, out, err = 0) => { const d = dist(e.p, st.p), t = min(3, d / v); out.copy(st.p).addScaledVector(st.v, t); const k = err * d; out.x += rr(-k, k); out.y += rr(-k, k); out.z += rr(-k, k); return out; };
  const homingNow = () => S.shots.reduce((n, s) => n + (!s.mine && s.kind == 'homing' && s.tgt === st), 0);
  const goal = V(), acc = V(), aim = V();
  function where(e, dt) { if (S.state == 'hunt') return goal.copy(st.p); if (!e.sp || (e.spT -= dt) < 0 || dist(e.p, e.sp) < 45) { const R = 60 + min(260, S.seen * 14); e.spT = rr(4, 7); e.sp = V(S.last.x + rr(-R, R), S.last.y + rr(-50, 40), S.last.z + rr(-R, R)); } return goal.copy(e.sp); }

  function foes(dt) {
    let any = false;
    for (const e of S.foes) {
      const c = CFG.foe[e.k], D = dist(e.p, st.p); e.t += dt; e.cd -= dt; e.ramT = (e.ramT || 0) - dt; e.flash -= dt;
      if (e.dead) { wreck(e, dt); continue; }
      if ((e.seeT -= dt) < 0) { e.seeT = .22; const far = e.k == 'ship' ? 1100 : e.k == 'jet' ? 1200 : 900; a2.copy(e.p); a2.y += e.k == 'ship' ? 12 : 2.5; e.tr = D < far ? clouds.through(a2, st.p, 34) : 0; e.see = e.tr > .13 && clear(a2, st.p) ? 1 : 0; }
      if (e.see && !S.dead) any = true; const hunt = S.state == 'hunt' && !S.dead;
      if (S.leave) { a1.subVectors(e.p, st.p).setY(0).normalize(); if (D > 1000 || e.t > e.bye) { drop(e); continue; } }

      if (e.ctl) { e.ctl(e, dt, D); if (!e.gone && !e.dead && e.hp < c.hp * .5 && random() < dt * 18) part(e.p.x, e.p.y + 1.6, e.p.z, 0, 2, 0, 1.2, .5, 2, .12, .12, .12, .5); continue; }
      if (e.k == 'heli') {
        where(e, dt); if (S.leave) goal.copy(e.p).addScaledVector(a1, 300); else if (hunt || S.state == 'hunt') { a1.subVectors(e.p, st.p).setY(0); const h = a1.length() || 1; a1.multiplyScalar(1 / h); if (h > 170) { goal.addScaledVector(a1.applyAxisAngle(Y, e.side * .4), 120); goal.y += 10; } else { goal.copy(e.p).addScaledVector(a1.set(a1.z * e.side, 0, -a1.x * e.side), 22); goal.y = st.p.y + 6; } }
        let need = 0; for (const q of [0, 1, 2, 3]) need = max(need, ground(e.p.x + e.v.x * q * .8, e.p.z + e.v.z * q * .8)); const floor = need + 17; goal.y = max(goal.y, floor); acc.subVectors(goal, e.p).multiplyScalar(.55); if (hunt && D > 170) acc.addScaledVector(st.v, .5); const vm = D > 420 ? 54 : D > 170 ? 38 : 13; if (acc.length() > vm) acc.setLength(vm); if (floor > e.p.y + 8) { acc.x *= .25; acc.z *= .25; acc.y = 26; }
        for (const o of S.foes) if (o != e && !o.dead && (o.k == 'heli' || o.k == 'jet')) { const d = dist(o.p, e.p); if (d < 45) acc.addScaledVector(a1.subVectors(e.p, o.p).normalize(), (45 - d) * .9); }
        acc.sub(e.v); const am = floor > e.p.y ? 17 : 8; if (acc.length() > am) acc.setLength(am); e.v.addScaledVector(acc, dt); e.p.addScaledVector(e.v, dt);
        const face = hunt ? atan2(st.p.x - e.p.x, st.p.z - e.p.z) : atan2(e.v.x, e.v.z); let dy = (face - e.yaw + 3 * PI) % (2 * PI) - PI; e.yaw += clamp(dy, -1.05 * dt, 1.05 * dt); const cy = cos(e.yaw), sy = sin(e.yaw); e.ax = mix(e.ax || 0, acc.x + e.v.x * .22, dt * 3); e.az = mix(e.az || 0, acc.z + e.v.z * .22, dt * 3); const fw = e.ax * sy + e.az * cy, rt = e.ax * cy - e.az * sy; e.o.rotation.set(clamp(fw * .022, -.45, .45), e.yaw, clamp(-rt * .022, -.5, .5), 'YXZ'); e.o.rot[0].rotation.y += dt * 34; e.o.rot[1].rotation.x += dt * 40;
        if (hunt && e.see && D < 480 && abs(dy) < .3) { if (e.cd < 0) { if (S.level > 1 && random() < .4 && homingNow() < S.level) { shoot('homing', a1.copy(e.p).addScaledVector(a2.set(cy, 0, -sy), 1.9), a2.subVectors(st.p, e.p), false, st, e.v); e.cd = rr(4, 6) - S.level * .3; } else { e.burst = 2 + (S.level > 2); e.bt = 0; e.cd = rr(3.4, 5) - S.level * .25; } } }
        if (e.burst > 0 && (e.bt -= dt) < 0) { e.bt = .28; e.burst--; lead(e, 118, aim, .035); shoot('rocket', a1.copy(e.p).addScaledVector(a2.set(cy, 0, -sy), e.burst % 2 ? 1.9 : -1.9), aim.sub(e.p), false, null, e.v); }
        if (g.blocked(e.p.x, e.p.y, e.p.z, .5) || e.p.y < g.terrainH(e.p.x, e.p.z) + 1) { hitFoe(e, 999, 'crash'); continue; }
      } else if (e.k == 'jet') {
        where(e, dt); e.sp_ = e.sp_ || 95; if (e.out > 0) { e.out -= dt; goal.copy(e.p).addScaledVector(e.d, 300); goal.y = max(st.p.y + 60, 160); goal.addScaledVector(a1.set(e.d.z, 0, -e.d.x), e.side * 130); } else if (!S.leave) { if (hunt) lead(e, 110, goal); if (D < 170 || (e.d.dot(a1.subVectors(st.p, e.p).normalize()) < -.1 && D < 600)) { e.out = rr(3.4, 5.5); e.side = -e.side; } }
        if (S.leave) goal.copy(e.p).addScaledVector(e.d, 500).setY(500); let up = 0; for (const q of [.6, 1.4, 2.4, 3.4]) { const h = ground(e.p.x + e.d.x * e.sp_ * q, e.p.z + e.d.z * e.sp_ * q) + 28; up = max(up, (h - (e.p.y + e.d.y * e.sp_ * q)) / (e.sp_ * q)); } a2.subVectors(goal, e.p).normalize(); if (up > 0) { a2.y = max(a2.y, up * 1.6 + .1); a2.normalize(); }
        const old = a3.copy(e.d).clone(); turnTo(e.d, a2, dt * (up > 0 ? 1.5 : .82)); if (e.d.y > .8) { e.d.y = .8; e.d.normalize(); } e.sp_ = mix(e.sp_, e.out > 0 ? 112 : 98, dt * .5); e.v.copy(e.d).multiplyScalar(e.sp_); e.p.addScaledVector(e.v, dt);
        const tr = (old.x * e.d.z - old.z * e.d.x) / max(dt, .001); e.bank = mix(e.bank || 0, clamp(tr * 1.6, -1.25, 1.25), min(1, dt * 4)); e.o.rotation.set(-Math.asin(clamp(e.d.y, -1, 1)), atan2(e.d.x, e.d.z), e.bank, 'YXZ'); a1.copy(e.p).addScaledVector(e.d, -4.3); if ((e.vT = (e.vT || 0) - dt) < 0) { e.vT = .15; e.vis = veil(e.p); } glow(a1, 1.5, 4, 1.8, .7, .9 * e.vis);
        if (e.see && random() < dt * 40) part(a1.x, a1.y, a1.z, 0, 0, 0, 1.3, .3, .9, .85, .88, .9, .25 * e.vis);
        const ang = e.d.dot(a1.subVectors(st.p, e.p).normalize()); if (hunt && e.see && e.cd < 0 && D < 700 && D > 190 && ang > .95 && homingNow() < 1 + S.level) { const n = S.level > 3 ? 2 : 1; for (let i = 0; i < n; i++) shoot('homing', a1.copy(e.p).addScaledVector(a2.set(e.d.z, 0, -e.d.x), i ? 3 : -3), e.d, false, st, e.v); e.cd = rr(4.5, 7); }
        if (hunt && e.see && S.level > 2 && D < 420 && ang > .985 && (e.gt = (e.gt || 0) - dt) < 0) { e.gt = .11; lead(e, 145, aim, .012); shoot('flak', e.p, aim.sub(e.p), false, null); }
        if (e.p.y < g.terrainH(e.p.x, e.p.z) + 1 || g.blocked(e.p.x, e.p.y, e.p.z, 0)) { hitFoe(e, 999, 'crash'); continue; }
      } else if (e.k == 'tank') {
        const to = atan2(st.p.x - e.p.x, st.p.z - e.p.z), HD = hypot(st.p.x - e.p.x, st.p.z - e.p.z); if (!e.city) { let want = HD > 130 ? to : to + PI / 2 * e.side; if ((e.av = (e.av || 0) - dt) > 0) want = e.yaw + e.side; let dy = (want - e.yaw + 3 * PI) % (2 * PI) - PI; e.yaw += clamp(dy, -.7 * dt, .7 * dt); const nx = e.p.x + sin(e.yaw) * 6, nz = e.p.z + cos(e.yaw) * 6, h = g.terrainH(nx, nz); if (h > g.waterY(nx, nz) + .6 && abs(h - e.p.y) < 3 && !g.blocked(nx, h + 1.4, nz, 1.8)) { e.p.x += sin(e.yaw) * 8 * dt; e.p.z += cos(e.yaw) * 8 * dt; e.v.set(sin(e.yaw) * 8, 0, cos(e.yaw) * 8); if (random() < dt * 9) part(e.p.x - sin(e.yaw) * 3, e.p.y + .4, e.p.z - cos(e.yaw) * 3, 0, 1, 0, 1.4, .8, 2.6, .5, .42, .3, .35); } else { e.av = 1.5; e.v.set(0, 0, 0); } }
        e.p.y = g.terrainH(e.p.x, e.p.z) + (e.city ? .05 : 0); a1.set(g.terrainH(e.p.x - 2, e.p.z) - g.terrainH(e.p.x + 2, e.p.z), 4, g.terrainH(e.p.x, e.p.z - 2) - g.terrainH(e.p.x, e.p.z + 2)).normalize(); e.o.quaternion.setFromUnitVectors(Y, a1).multiply(q1.setFromAxisAngle(Y, e.yaw));
        lead(e, 160, aim); a1.subVectors(aim, a2.copy(e.p).setY(e.p.y + 2.2)); const ty = atan2(a1.x, a1.z) - e.yaw, el = atan2(a1.y + 9 * (D / 160) ** 2 * .5, hypot(a1.x, a1.z)); let dt_ = ((hunt ? ty : 0) - e.o.tur.rotation.y + 5 * PI) % (2 * PI) - PI; e.o.tur.rotation.y += clamp(dt_, -1.3 * dt, 1.3 * dt); e.o.bar.rotation.x = mix(e.o.bar.rotation.x, -clamp(el, -.12, 1.05), min(1, dt * 3));
        if (hunt && e.see && e.cd < 0 && D < 560 && abs(dt_) < .06 && el < 1.05) { e.o.updateMatrixWorld(true); a1.set(0, 0, 4.8).applyMatrix4(e.o.bar.matrixWorld); a2.set(rr(-.012, .012), rr(-.012, .012), 1).transformDirection(e.o.bar.matrixWorld); shoot('shell', a1, a2, false, null); e.cd = rr(3.6, 5.2) - S.level * .2; }
        const b = e.dyn.b; b.x = e.p.x; b.z = e.p.z; b.y0 = e.p.y; b.y1 = e.p.y + 2.4; b.c = cos(e.yaw); b.s = sin(e.yaw);
      } else {
        const nx = e.p.x + sin(e.yaw) * 90, nz = e.p.z + cos(e.yaw) * 90; if (seaD(nx, nz) > -4) e.yaw += .16 * e.side * dt * 2; else e.yaw += .03 * e.side * dt; if (seaD(e.p.x + sin(e.yaw) * 42, e.p.z + cos(e.yaw) * 42) < -3) { e.p.x += sin(e.yaw) * 7 * dt; e.p.z += cos(e.yaw) * 7 * dt; } e.o.rotation.set(sin(e.t * .7) * .012, e.yaw, sin(e.t * .5) * .02, 'YXZ'); if (random() < dt * 14) part(e.p.x + sin(e.yaw) * 30 + rr(-3, 3), e.p.y + .4, e.p.z + cos(e.yaw) * 30 + rr(-3, 3), rr(-2, 2), 2, rr(-2, 2), 1.4, 1, 3.5, .85, .92, .95, .35);
        const b = e.dyn.b; b.x = e.p.x; b.z = e.p.z; b.c = cos(e.yaw); b.s = sin(e.yaw); a2.copy(e.p); a2.y += 6;
        if (hunt && e.see) { if (e.cd < 0 && D < 950 && homingNow() < 1 + S.level) { a1.copy(a2).addScaledVector(a3.set(sin(e.yaw), 0, cos(e.yaw)), 14); aim.subVectors(st.p, a1).normalize().multiplyScalar(.45); aim.y += 1; shoot('homing', a1, aim, false, st); e.cd = rr(4.5, 7) - S.level * .3; } if (D < 480) { if ((e.gt = (e.gt || 0) - dt) < 0) { e.gn = ((e.gn || 0) + 1) % 7; e.gt = e.gn ? .16 : 2.4; const d = dist(a2, st.p); aim.copy(st.p).addScaledVector(st.v, d / 145); const k = .03 * d; aim.x += rr(-k, k); aim.y += rr(-k, k); aim.z += rr(-k, k); a1.copy(a2); a1.y = 14; shoot('flak', a1, aim.sub(a1), false, null); } } }
      }
      e.o.position.copy(e.p); if (e.k == 'tank') e.o.position.y -= .1;
      if (e.hp < c.hp * .5 && random() < dt * 16) part(e.p.x, e.p.y + 1, e.p.z, 0, 2, 0, 1.5, .8, 3, .12, .12, .12, .5);
      if (!S.dead && (e.k == 'heli' || e.k == 'jet') && D < c.r + (e.k == 'heli' ? 3 : 2) && !(e.ramT > 0)) { a1.subVectors(st.v, e.v); const v = a1.length(); e.ramT = .6; a2.subVectors(st.p, e.p).normalize(); st.v.addScaledVector(a2, max(6, v * .3)); st.v.multiplyScalar(.82); st.w.add(a3.randomDirection().multiplyScalar(min(3.5, v * .05))); hurt(clamp(v * .55, 8, 48), e.p); boom(st.p, .5, 1); hitFoe(e, max(20, v * 2.4), 'ram', st.p); }
      if (!S.leave && D > (e.k == 'jet' ? 2600 : e.k == 'heli' ? 1900 : 1250)) drop(e);
    }
    S.foes = S.foes.filter(e => !e.gone); return any;
  }
  function drop(e) { if (e.gone) return; e.gone = true; scene.remove(e.o); e.o.traverse(m => { if (m.own) m.geometry.dispose(); }); if (e.dyn) { const i = g.dyn.indexOf(e.dyn); if (i >= 0) g.dyn.splice(i, 1); } }
  function wreck(e, dt) {
    e.dt += dt; if (e.k == 'ship') { e.p.y -= dt * 1.3; e.o.rotation.z += dt * .06; e.o.rotation.x -= dt * .02; e.o.position.copy(e.p); if (random() < dt * 20) part(e.p.x + rr(-8, 8), max(3, e.p.y + 8), e.p.z + rr(-14, 14), 0, 6, 0, 2.4, 2, 9, .1, .1, .1, .6); if (random() < dt * 1.5) boom(a1.set(e.p.x + rr(-10, 10), 5, e.p.z + rr(-18, 18)).clone(), .8); if (e.dt > 13) drop(e); return; }
    if (e.ctl) { if (!e.hop) { e.hop = 1; e.vy = rr(5, 9); e.rx = rr(-2, 2); e.rz = rr(-3.4, 3.4); } const gh = g.groundH(e.p.x, e.p.z, e.p.y + 1.5); e.vy -= 20 * dt; e.p.y += e.vy * dt; const up = e.p.y > gh + .1; if (!up) { e.p.y = gh; if (e.vy < -5) { e.vy *= -.25; e.rx *= .4; e.rz *= .4; } else { e.vy = 0; e.rx = e.rz = 0; } } e.v.multiplyScalar(Math.exp(-dt * (up ? .2 : 3))); if (!g.blocked(e.p.x + e.v.x * dt, e.p.y + 1.3, e.p.z + e.v.z * dt, .9)) { e.p.x += e.v.x * dt; e.p.z += e.v.z * dt; } else e.v.multiplyScalar(-.2); e.o.rotation.x += e.rx * dt; e.o.rotation.z += e.rz * dt; e.o.position.copy(e.p); if (random() < dt * 20) part(e.p.x, e.p.y + 1.2, e.p.z, 0, 5, 0, 1.6, .8, 4, .1, .1, .1, .6); if (random() < dt * 16) part(e.p.x, e.p.y + .8, e.p.z, 0, 3.5, 0, .5, .8, 1.8, 4, 1.6, .3, .7, 1); if (e.dt > 11 || hypot(e.p.x - st.p.x, e.p.z - st.p.z) > 350) drop(e); return; }
    if (e.k == 'tank') { if (random() < dt * 22) part(e.p.x, e.p.y + 2, e.p.z, 0, 6, 0, 1.8, 1, 5, .1, .1, .1, .6); if (random() < dt * 14) part(e.p.x, e.p.y + 1.6, e.p.z, 0, 4, 0, .5, 1, 2.2, 4, 1.6, .3, .7, 1); if (e.dt > 14) drop(e); return; }
    e.v.y -= 20 * dt; e.v.multiplyScalar(1 - .25 * dt); e.p.addScaledVector(e.v, dt); e.o.rotation.y += e.spin * dt; e.o.rotation.z += e.spin * .4 * dt; e.o.position.copy(e.p); if (random() < dt * 60) { part(e.p.x, e.p.y, e.p.z, 0, 1, 0, 2, 1.2, 4.5, .1, .1, .1, .6); part(e.p.x, e.p.y, e.p.z, 0, 1, 0, .4, 1.2, 2.4, 4, 1.7, .3, .7, 1); }
    if (e.p.y < max(g.waterY(e.p.x, e.p.z), g.terrainH(e.p.x, e.p.z, e.p.y)) || g.blocked(e.p.x, e.p.y, e.p.z, 0) || e.dt > 12) { boom(e.p, 1.2); g.impact(e.p, 'wreck'); chew(e, null, 0, 15, 0, 520); drop(e); }
  }

  function target(dt) {
    let best = null, bs = 1e9; if (!S.dead) for (const e of S.foes) { if (e.dead) continue; a1.copy(e.p); if (e.k == 'ship') a1.y += 5; a1.sub(st.p); const D = a1.length(); if (D > CFG.lockRange || !e.see && D > 60) continue; a1.multiplyScalar(1 / D); const an = min(Math.acos(clamp(a1.dot(f), -1, 1)), Math.acos(clamp(a1.dot(look()), -1, 1)) + .04); if (an > .42) continue; const s = an * 900 + D * .35 - (e == S.lock ? 90 : 0); if (s < bs) { bs = s; best = e; } }
    if (best != S.lock) { S.lock = best; S.lockT = 0; } else if (best) { const p = S.lockT; S.lockT += dt; if (p < CFG.lockTime && S.lockT >= CFG.lockTime) snd.beep(880, .07, .09); }
  }
  const lk = V(), look = () => cam.getWorldDirection(lk);
  function fire() {
    if (S.mode == 'courier') return;
    if (S.dead || S.queued || S.fire > 0) return; if (S.rockets < 1) { if (S.fire < -.4) { S.fire = 0; snd.beep(220, .08, .05); say('Rakiety się ładują', .8); } return; }
    S.queued = { aim: aimPoint(), tgt: S.lock && S.lockT >= CFG.lockTime ? S.lock : null };
  }
  function flare() { if (S.dead || S.mode == 'courier') return; if (S.flares < 1) { snd.beep(220, .08, .05); return; } S.flares--; snd.noise(2600, .9, .35, .5, 'bandpass', 900); for (let i = 0; i < 6; i++) { const q = { p: st.p.clone(), v: V((i - 2.5) * 7, rr(-6, 3), rr(-16, -8)).applyQuaternion(st.q).addScaledVector(st.v, .55), life: rr(2.2, 3), dead: false }; S.decoys.push(q); } }
  function flares(dt) { for (const q of S.decoys) { q.life -= dt; q.v.y -= 7 * dt; q.v.multiplyScalar(1 - .7 * dt); q.p.addScaledVector(q.v, dt); const v = 1; glow(q.p, 2.6 + random(), 7, 5, 3, v); if (random() < dt * 45) part(q.p.x, q.p.y, q.p.z, 0, .6, 0, 1.3, .4, 1.7, .85, .83, .8, .45); } S.decoys = S.decoys.filter(q => q.life > 0); }
  const CARC = [[.58, .05, .012], [.58, .05, .012], [.02, .02, .022], [.8, .72, .55], [.03, .04, .05]];
  function chips(n, v, hot = .4) { for (let i = 0; i < n; i++) { a1.randomDirection(); debris.add(st.p.x + a1.x * .8, st.p.y + a1.y * .5, st.p.z + a1.z * 1.4, st.v.x * .8 + a1.x * v, st.v.y * .8 + abs(a1.y) * v, st.v.z * .8 + a1.z * v, rr(.1, .22), CARC[random() * 5 | 0], random() < hot ? 1 : 0, rr(2.5, 5)); } }
  function die() {
    S.dead = true; S.hp = 0; S.dieT = 0; boom(st.p, 1.7); chips(170, 17, .5); st.w.add(a1.randomDirection().multiplyScalar(3)); if (S.mode == 'chase' && S.score > S.best) { S.best = S.score; S.rec = true; try { storage.setItem('auto-rekord', S.best); } catch { } } say('Trafiony!', 2);
  }
  const fmt = s => `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}`;
  function panel(kind) {
    const o = $('over'); S.over = true; o.hidden = false; const end = kind == 'end'; o.innerHTML = `<div><h2>${end ? 'Dorwali cię' : 'Pauza'}</h2>${S.mode == 'chase' ? `<dl><dt>Wynik</dt><dd>${S.score}${S.rec && end ? ' (rekord!)' : ''}</dd><dt>Rekord</dt><dd>${max(S.best, S.score)}</dd><dt>Czas ucieczki</dt><dd>${fmt(S.time)}</dd><dt>Zniszczeni wrogowie</dt><dd>${S.kills}</dd></dl>` : ''}<div class="row">${end ? '' : '<button id="o-res">Wracam do gry</button>'}<button id="o-new">${S.mode == 'chase' && end ? 'Jeszcze raz' : 'Nowy pościg'}</button><button id="o-free" class="alt">Swobodny lot</button><button id="o-map" class="alt">Zmień mapę</button></div></div>`;
    if (!end) $('o-res').onclick = () => pause(false); $('o-new').onclick = () => begin('chase'); $('o-free').onclick = () => begin('free'); $('o-map').onclick = () => { begin('free'); g.menu(); }; o.querySelector('button').focus({ preventScroll: true });
  }
  function hidePanel() { $('over').hidden = true; S.over = false; S.paused = false; document.activeElement?.blur?.(); }
  function pause(on = !S.paused) { if (S.mode == 'courier') { g.co.pause(on); return; } if (S.dead) return; if (on) { S.paused = true; panel('pause'); } else hidePanel(); }
  const fresh = () => ({ hp: 100, rockets: CFG.rockets, flares: CFG.flares, turbo: 1, dry: false, heat: 0, level: 1, score: 0, kills: 0, time: 0, dead: false, foes: [], shots: [], decoys: [], lock: null, seen: 0, state: 'calm', calm: 11, leave: false, hurt: 0, rec: false, inc: null, spawnT: 0, quiet: 0, noBoost: false, queued: null });
  function reset() { for (const e of S.foes) drop(e); Object.assign(S, fresh()); hT = 0; }
  function begin(mode) {
    g.co?.off(); hidePanel(); debris.clear(); for (const e of S.foes) drop(e); Object.assign(S, fresh(), { mode }); hT = 0; g.onMode(mode); g.home(); for (const o of g.rings) g.ringOn(o); $('combat').hidden = mode == 'free'; if (mode == 'courier') return;
    say(mode == 'chase' ? 'Zaraz cię namierzą. Rozpędź się i wzbij w powietrze!' : 'Swobodny lot, nikt cię nie goni', 4);
  }
  function ring(o) { if (S.mode != 'chase') return false; S.hp = min(100, S.hp + 30); S.rockets = CFG.rockets; S.flares = CFG.flares; S.turbo = 1; S.dry = false; o.back = 40; say('Naprawa i pełna amunicja', 1.5); return true; }

  function update(dt) {
    loops(); if (S.paused) return; if (g.inp.boost && S.mode != 'free') { S.turbo -= dt / CFG.turbo; if (S.turbo <= 0) { S.turbo = 0; S.dry = true; } } else { S.turbo = min(1, S.turbo + dt / CFG.turboRefill); if (S.turbo > .25) S.dry = false; } S.fire -= dt; if (S.trig) fire(); if (S.mode != 'courier') target(dt); if (S.rockets < CFG.rockets) S.rockets = min(CFG.rockets, S.rockets + dt / CFG.reload); if (S.flares < CFG.flares) S.flares = min(CFG.flares, S.flares + dt / CFG.flareReload);
    flares(dt); debris.update(dt); const any = foes(dt); if (S.dead) S.queued = null; if (rack.update(dt, !!S.queued) && S.queued) { launch(S.queued); S.queued = null; } moveShots(dt); S.hurt = max(0, S.hurt - dt * 1.4); flashT = max(0, flashT - dt * 5); flash.intensity = flashT * flashT * 9000 * (flash.userData.k || 0);
    for (const o of g.rings) if (o.back > 0 && (o.back -= dt) <= 0) g.ringOn(o);
    S.fog = clouds.density(st.p.x, st.p.y, st.p.z); if (S.mode == 'free') return; if (S.mode == 'courier') g.co.update(dt);
    if (S.dead) { S.dieT += dt; if (random() < dt * 50) { part(st.p.x, st.p.y, st.p.z, 0, 3, 0, 1.8, 1, 4, .08, .08, .08, .7); part(st.p.x, st.p.y, st.p.z, 0, 3, 0, .4, 1, 2, 4, 1.6, .3, .7, 1); } if (S.dieT > 2.8 && !S.over && S.mode == 'chase') panel('end'); return; } if (S.mode != 'chase') return;
    S.time += dt; S.pt = (S.pt || 0) + dt; if (S.pt > 1) { S.pt -= 1; S.score += S.level; }
    const alive = S.foes.filter(e => !e.dead); if (alive.length && !S.leave) S.heat += dt / 55; const lv = clamp(1 + Math.floor(S.heat), 1, 5); if (lv > S.level) { say(`Alarm ${lv}`, 1.8); snd.beep(420, .14, .3); } S.level = lv;
    if (S.leave) { if (!alive.length) { S.leave = false; S.state = 'calm'; S.calm = rr(9, 14); } }
    else if (S.state == 'calm') { S.calm -= dt; if (S.calm <= 0) { S.state = 'hunt'; S.seen = 0; S.last.copy(st.p); S.spawnT = 0; say('Namierzyli cię!', 1.8); snd.beep(620, .14, .25); } }
    else {
      if (any) { S.seen = 0; S.last.copy(st.p); if (S.state == 'search') { S.state = 'hunt'; say('Znaleźli cię!', 1.2); snd.beep(700, .12, .15); } } else S.seen += dt;
      if (S.state == 'hunt' && S.seen > 1.3 && alive.length) { S.state = 'search'; say('Zniknąłeś im z oczu', 1.4); }
      if (S.state == 'search' && S.seen > CFG.lostAfter) { S.leave = true; for (const e of S.foes) e.bye = e.t + 14; S.heat = max(0, S.heat - 1); S.score += 250; say('Zgubiłeś ich!  +250', 2.4); g.ding(440, .5); }
      const cap = CFG.caps[S.level]; if ((S.spawnT -= dt) < 0 && !S.leave && S.state == 'hunt') { const miss = Object.keys(cap).filter(k => alive.filter(e => e.k == k).length < cap[k]); S.spawnT = 1.5; if (miss.length) { const k = miss[random() * miss.length | 0]; if (spawn(k)) S.spawnT = max(3, 7.5 - S.level); } }
    }
    S.quiet = (S.quiet || 0) + dt; if (S.state != 'hunt' && S.quiet > 3) S.hp = min(100, S.hp + CFG.repairHidden * dt);
    if (S.hp < 35 && random() < dt * 14) part(st.p.x, st.p.y + .4, st.p.z, 0, 1.5, 0, 1.2, .5, 2, .14, .13, .13, .4);
  }

  const cv = $('ov'), c = cv.getContext('2d'); let W = 0, H = 0; const size = () => { const q = min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * q; cv.height = H * q; c.setTransform(q, 0, 0, q, 0, 0); }; size(); addEventListener('resize', size);
  const scr = (p, dy = 0) => { a1.copy(p); a1.y += dy; a1.applyMatrix4(cam.matrixWorldInverse); const back = a1.z > -1, vx = a1.x, vy = a1.y; a1.applyMatrix4(cam.projectionMatrix); return { x: (a1.x * .5 + .5) * W, y: (.5 - a1.y * .5) * H, off: back || abs(a1.x) > .96 || abs(a1.y) > .94, an: atan2(-vy, vx) }; };
  const FONT = (s, w = 600) => c.font = `${w} ${s}px "Saira Condensed","Arial Narrow",sans-serif`;
  function overlay() {
    c.clearRect(0, 0, W, H); if (S.paused || S.over) return; c.lineJoin = 'round'; c.textAlign = 'center';
    const chase = S.mode == 'chase', arrow = (an, rx, ry, s, col) => { const x = W / 2 + cos(an) * rx, y = H / 2 + sin(an) * ry; c.save(); c.translate(x, y); c.rotate(an); c.fillStyle = col; c.strokeStyle = '#1b1220'; c.lineWidth = 2; c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * .7, s * .75); c.lineTo(-s * .3, 0); c.lineTo(-s * .7, -s * .75); c.closePath(); c.fill(); c.stroke(); c.restore(); return [x, y]; };
    if (S.mode == 'courier') g.co.overlay(c, W, H, { scr, FONT });
    if (!S.dead && S.mode != 'courier') { const p = scr(a2.copy(st.p).addScaledVector(f, CFG.reticle)); if (!p.off) { c.strokeStyle = '#fff6e6'; c.lineWidth = 2; c.globalAlpha = .75; c.beginPath(); c.arc(p.x, p.y, 9, 0, 7); c.moveTo(p.x - 17, p.y); c.lineTo(p.x - 11, p.y); c.moveTo(p.x + 11, p.y); c.lineTo(p.x + 17, p.y); c.stroke(); c.globalAlpha = 1; } }
    if (!S.dead) for (const e of S.foes) { if (e.dead) continue; const D = dist(e.p, st.p), p = scr(e.p, e.k == 'ship' ? 7 : e.k == 'tank' || e.ctl ? 1.3 : 0), vis = e.see; if (p.off) { if (vis) arrow(p.an, W * .42, H * .4, 9, '#ffc58d'); continue; } if (!vis && S.lock != e) continue; const s = clamp(5200 / D * (e.k == 'ship' ? 2.4 : 1), 11, 60); c.strokeStyle = S.lock == e ? '#ff8a3c' : '#fff6e6b0'; c.lineWidth = S.lock == e ? 3 : 1.5; const k = S.lock == e ? 1 + max(0, 1 - S.lockT / CFG.lockTime) * .9 : 1, q = s * k, l = q * .4; c.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(p.x + i * q, p.y + j * (q - l)); c.lineTo(p.x + i * q, p.y + j * q); c.lineTo(p.x + i * (q - l), p.y + j * q); } c.stroke(); FONT(14); c.fillStyle = '#fff6e6'; c.fillText(Math.round(D) + ' m', p.x, p.y + q + 16); const hp = e.hp / CFG.foe[e.k].hp; if (hp < 1) { c.fillStyle = '#1b1220'; c.fillRect(p.x - 18, p.y - q - 9, 36, 5); c.fillStyle = '#ff8a3c'; c.fillRect(p.x - 18, p.y - q - 9, 36 * hp, 5); } if (S.lock == e && S.lockT >= CFG.lockTime && S.mode != 'courier') { FONT(14, 800); c.fillStyle = '#ff8a3c'; c.fillText('Namierzony', p.x, p.y - q - 14); } }
    if (!S.dead) for (const s of S.shots) { if (s.mine || s.eta == null || s.eta > 5) continue; const p = scr(s.p), hot = s.eta < 1.1, col = hot ? '#ff2f1c' : '#ffb52e'; if (p.off) arrow(p.an, min(W, H) * .3, min(W, H) * .3, hot ? 20 : 14, col); else { const q = clamp(10 + s.eta * 9, 12, 46); c.save(); c.translate(p.x, p.y); c.rotate(PI / 4); c.strokeStyle = col; c.lineWidth = hot ? 4 : 2.5; c.strokeRect(-q / 2, -q / 2, q, q); c.restore(); } }
    if (S.inc && !S.dead) { FONT(24, 800); c.fillStyle = S.eta < 1.1 ? '#ff2f1c' : '#ffb52e'; c.strokeStyle = '#1b1220'; c.lineWidth = 4; const t = S.inc.kind == 'homing' ? 'Rakieta!  X: flary' : 'Uważaj, pocisk!', y = g.coarse ? H * .72 : H - 152; c.strokeText(t, W / 2, y); c.fillText(t, W / 2, y); }
    if (S.hurt > 0) { const gr = c.createRadialGradient(W / 2, H / 2, min(W, H) * .3, W / 2, H / 2, max(W, H) * .65); gr.addColorStop(0, '#d8201000'); gr.addColorStop(1, `rgba(216,32,16,${S.hurt * .65})`); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
  }
  let hT = 0; function hud() {
    if (S.mode == 'free') return; $('tub').style.width = S.turbo * 100 + '%'; $('tur').className = S.dry ? 'dry' : ''; $('tur').style.visibility = S.noBoost ? 'hidden' : ''; $('hpb').style.width = S.hp + '%'; $('hpb').style.background = S.hp < 35 ? '#ff2f1c' : '#ff8a3c'; $('hpt').textContent = Math.ceil(S.hp); if (S.mode == 'courier') { g.co.hud(); return; } const r = Math.floor(S.rockets), fl = Math.floor(S.flares), key = r + '|' + fl + '|' + S.level + '|' + S.state + S.leave + '|' + S.score + '|' + (S.fog > .25); if (key == hT) return; hT = key;
    $('amm').textContent = `Rakiety ${r}   Flary ${fl}`; $('lev').innerHTML = [1, 2, 3, 4, 5].map(i => `<i class="${i <= S.level && S.state != 'calm' ? 'on' : ''}"></i>`).join(''); $('sco').textContent = S.score;
    const t = $('sta'); t.textContent = S.leave ? 'Zgubieni, odlatują' : S.state == 'calm' ? 'Spokój' : S.state == 'hunt' ? (S.fog > .25 ? 'Jesteś w chmurze' : 'Widzą cię') : 'Szukają cię'; t.className = S.state == 'hunt' && !S.leave ? 'bad' : '';
  }
  function radar(mg, z) { if (S.mode == 'courier') g.co.radar(mg, z); for (const e of S.foes) { if (e.dead) continue; mg.fillStyle = e.see || S.state != 'search' ? '#ff2f1c' : '#b0685c'; mg.beginPath(); const s = 4.6 / z; if (e.k == 'ship' || e.k == 'tank') mg.rect(e.p.x - s, e.p.z - s, s * 2, s * 2); else mg.arc(e.p.x, e.p.z, s, 0, 7); mg.fill(); } for (const s of S.shots) if (!s.mine && s.kind != 'flak') { mg.fillStyle = '#ffe14a'; mg.beginPath(); mg.arc(s.p.x, s.p.z, 2.6 / z, 0, 7); mg.fill(); } }
  return { snd, clear, drop, reset, boost: b => b && !S.noBoost && (S.mode == 'free' || !S.dry) ? 1 : 0, S, CFG, debris, part, rumble(p, k) { snd.boom(p, k); snd.noise(160, .6, clamp(1.6 * k / (1 + dist(p, st.p) / 120), 0, 1.4), 2.6); }, chew, hitFoe, update, drawParts, overlay, hud, radar, begin, pause, ring, fire, flare, shoot, spawn, add, hurt, boom, clear, veil, setTint(t) { pm.uniforms.tint.value.set(t.st ? '#4a5478' : t.fog).lerp(new THREE.Color(1, 1, 1), t.st ? 0 : .55); }, crash(v) { if (S.mode == 'courier' && v > 15) hurt(min(32, (v - 14) * .7)); if (S.mode == 'chase' && v > 19) hurt(min(55, (v - 17) * .9)); } };
}
