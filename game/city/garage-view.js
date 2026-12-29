import * as THREE from 'three';
import { VOXFRAG, voxMaterial } from './voxel.js';
import { GARAGES, COLORS, THICK, toMap, toPlan, rampY, zoneAt, zoneY, floorUnder } from './garages.js';
const { min, max, abs, floor, ceil, hypot, atan2, sign } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* 3 x 5 pixels, rows from the top, bits from the left */
const FONT = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [7, 4, 4, 4, 7], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [7, 4, 5, 5, 7], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7], P: [7, 5, 7, 4, 4], R: [7, 5, 6, 5, 5], S: [7, 4, 7, 1, 7], W: [5, 5, 5, 7, 5], M: [5, 7, 5, 5, 5], ' ': [0, 0, 0, 0, 0] };
const VOXEL = .2, CELL = .5, OUT = { cream: '#d9cfb4', plinth: '#8b9488', pave: '#97958f', ivy: ['#22361f', '#2c4526', '#1b2b1a', '#3a5530'], dark: '#232528', yellow: '#f0c21c', blue: '#1f56a8', white: '#f4f3ee', red: '#b3261e', gate: '#c9ccca' };

/* boxes in the axes of the plan; the mesh has x = -v, z = u, which keeps it right-handed */
class Shell {
  pos = []; nor = []; col = []; idx = []; tint = new THREE.Color();
  quad(p, n, c) { const o = this.pos.length / 3; if (Array.isArray(c)) this.tint.setRGB(...c); else this.tint.set(c); for (const [u, y, v] of p) { this.pos.push(-v, y, u); this.nor.push(-n[2] * 127, n[1] * 127, n[0] * 127, 0); this.col.push(this.tint.r, this.tint.g, this.tint.b); } this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  box(a, b, c, d, y, t, col, bottom = true) {
    this.quad([[a, t, c], [a, t, d], [b, t, d], [b, t, c]], [0, 1, 0], col); if (bottom) this.quad([[b, y, c], [b, y, d], [a, y, d], [a, y, c]], [0, -1, 0], col);
    this.quad([[a, y, c], [a, t, c], [a, t, d], [a, y, d]].reverse(), [-1, 0, 0], col); this.quad([[b, y, c], [b, t, c], [b, t, d], [b, y, d]], [1, 0, 0], col);
    this.quad([[a, y, c], [a, t, c], [b, t, c], [b, y, c]], [0, 0, -1], col); this.quad([[a, y, d], [a, t, d], [b, t, d], [b, y, d]].reverse(), [0, 0, 1], col);
  }
  flat(a, b, c, d, y, col) { this.quad([[a, y, c], [a, y, d], [b, y, d], [b, y, c]], [0, 1, 0], col); }
  text([s, u, v, y, k, col, way]) {
    const w = s.length * 4 - 1; [...s].forEach((ch, i) => FONT[ch].forEach((row, r) => { for (let a = 0; a < 3; a++) { if (!(row & 4 >> a)) continue; let b = a; while (b < 2 && row & 2 >> b) b++; const x0 = (i * 4 + a - w / 2) * k, x1 = (i * 4 + b + 1 - w / 2) * k, h = (5 - r) * k; a = b;
      if (way[0] == 'f') { const e = way.endsWith('+') ? 1 : -1, q = [u - e * x0, u - e * x1], z = [v + e * (h - k * 2.5), v + e * (h - k * 3.5)]; this.flat(min(...q), max(...q), min(...z), max(...z), y + .022, col); }
      else if (way[0] == 'u') this.box(u, u + .02, v + x0, v + x1, y + h - k, y + h, col); else { const e = way == 'v+' ? 1 : -1, q = [u + e * x0, u + e * x1]; this.box(min(...q), max(...q), min(v, v + e * .02), max(v, v + e * .02), y + h - k, y + h, col); } } }));
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos.map(v => v + VOXEL / 2), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.nor), 4, true)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('vs', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3).fill(VOXEL), 1)); g.setIndex(this.idx); return g; }
}

/* Light of the tubes and daylight from the gate, worked out once: the halls look the same at any time of day and cost no real lights.
   Red = tubes, green = daylight, blue = shade under parked cars. */
function bake(q) {
  const u0 = min(...q.zones.map(z => z[0])) - 1, v0 = min(...q.zones.map(z => z[2])) - 1, W = ceil((max(...q.zones.map(z => z[1])) + 1 - u0) / CELL), H = ceil((max(...q.zones.map(z => z[3])) + 1 - v0) / CELL), wall = new Uint8Array(W * H), lit = new Float32Array(W * H), day = new Float32Array(W * H), shade = new Float32Array(W * H).fill(1);
  for (const [a, b, c, d, y, t, , solid] of q.blocks) if (solid && t - y > 2.3) for (let j = max(0, floor((c - v0) / CELL + .5)); j < min(H, (d - v0) / CELL - .3); j++) for (let i = max(0, floor((a - u0) / CELL + .5)); i < min(W, (b - u0) / CELL - .3); i++) wall[j * W + i] = 1;
  const clear = (u, v, x, z) => { const n = ceil(hypot(x - u, z - v) / CELL); for (let k = 1; k < n; k++) { const i = floor((u + (x - u) * k / n - u0) / CELL), j = floor((v + (z - v) * k / n - v0) / CELL); if (wall[j * W + i]) return false; } return true; };
  const spread = (map, u, v, reach, f) => { for (let j = max(0, floor((v - reach - v0) / CELL)); j < min(H, (v + reach - v0) / CELL); j++) for (let i = max(0, floor((u - reach - u0) / CELL)); i < min(W, (u + reach - u0) / CELL); i++) { const x = u0 + (i + .5) * CELL, z = v0 + (j + .5) * CELL, d = hypot(x - u, z - v); if (d < reach && !wall[j * W + i] && clear(u, v, x, z)) map[j * W + i] += f(d) * (1 - d / reach); } };
  for (const [u, v] of q.lamps) spread(lit, u, v, 12, d => 1.5 / (1 + d * d * .22)); for (const v of [-1.8, 0, 1.8]) spread(day, .3, v, 16, d => .5 / (1 + d * d * .05));
  for (const [u, v] of q.cars) for (let j = floor((v - 2.5 - v0) / CELL); j < (v + 2.5 - v0) / CELL; j++) for (let i = floor((u - 1.2 - u0) / CELL); i < (u + 1.2 - u0) / CELL; i++) shade[j * W + i] = min(shade[j * W + i], .4 + .6 * max(0, max(abs(u0 + (i + .5) * CELL - u) / 1.2, abs(v0 + (j + .5) * CELL - v) / 2.5) - .45) / .55);
  const px = new Uint8Array(W * H * 4); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let l = 0, y = 0, n = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, z = j + b; if (x < 0 || z < 0 || x >= W || z >= H || wall[z * W + x]) continue; l += lit[z * W + x]; y += day[z * W + x]; n++; } const o = (j * W + i) * 4; px[o] = min(255, 255 * (n ? 1 - Math.exp(-l / n * 1.1) : 0)); px[o + 1] = min(255, 255 * (n ? y / n : 0)); px[o + 2] = 255 * shade[j * W + i]; px[o + 3] = 255; }
  const t = new THREE.DataTexture(px, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return { t, box: new THREE.Vector4(u0, v0, 1 / (W * CELL), 1 / (H * CELL)) };
}
function innerMaterial(light, day, car) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.customProgramCacheKey = () => 'garage';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { lm: { value: light.t }, lb: { value: light.box }, day, car }); s.vertexShader = 'varying vec3 vQ;varying vec3 vNo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position;vNo=normal;');
    s.fragmentShader = 'varying vec3 vQ;varying vec3 vNo;uniform sampler2D lm;uniform vec4 lb;uniform vec3 day;uniform vec4 car[2];\n' + VOXFRAG + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
if(max(diffuseColor.r,diffuseColor.g)<1.5){vec3 n=normalize(vNo),p=vQ-${(VOXEL / 2).toFixed(3)}+n*.35;vec3 l=texture2D(lm,(vec2(p.z,-p.x)-lb.xy)*lb.zw).rgb;
float up=step(.5,n.y),k=n.y<-.5?.8:mix(mix(.72,1.,smoothstep(-1.,3.,p.y))*(abs(n.x)>.5?.92:1.),1.,up);
vec2 q=vec2(p.z-car[0].x,-p.x-car[0].y);q=abs(vec2(dot(q,car[1].xy),dot(q,vec2(-car[1].y,car[1].x))));float under=up*(1.-smoothstep(.55,1.35,max(q.x/1.75,q.y/.8)))*step(abs(p.y-.35-car[0].z),1.2)*car[0].w;
diffuseColor.rgb*=voxShade(vQ/${VOXEL.toFixed(2)},n)*(vec3(1.,.985,.94)*(.14+1.08*l.r)+day*l.g)*k*mix(1.,l.b,up)*(1.-.62*under);}`);
  }; return m;
}

function inside(q) {
  const s = new Shell(), W = COLORS; for (const b of q.blocks) s.box(...b.slice(0, 7)); for (const [a, b, c, d, y, col] of q.paint) s.flat(a, b, c, d, y + .015, col); for (const t of q.signs) s.text(t);
  for (const z of q.zones) {
    const [a, b, c, d, y0, y1, top] = z, slope = y0 != y1;
    if (slope) s.quad([[a, y0, c], [a, y1, d], [b, y1, d], [b, y0, c]], [0, 1, 0], '#7d8080'); else s.flat(a, b, c, d, y0, W.FLOOR); s.quad([[b, top, c], [b, top, d], [a, top, d], [a, top, c]], [0, -1, 0], W.CEIL);
  } return s.build();
}

/* ramp, its walls with ivy, the front of the garage and a slab that keeps the sun out of the halls; ground(u, v) = street level in the heights of the plan */
function outside(q, ground) {
  const s = new Shell(), { len, half } = q.ramp, g = q.gate, C = OUT; let sd = 7, leaf = 0; /* leaves with the same number share planes and would flicker, so they are kept apart */ const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (let u = -len; u < 0; u += .5) { const a = rampY(q, u), b = rampY(q, u + .5); s.quad([[u, a, -half], [u, a, half], [u + .5, b, half], [u + .5, b, -half]], [0, 1, 0], C.pave); }
  for (const [u, y] of [[-len + .6, rampY(q, -len + .8) + .02], [-.9, .02]]) { s.flat(u, u + .36, -half, half, y, '#3b3f42'); for (let v = -half + .1; v < half; v += .4) s.flat(u + .08, u + .28, v, v + .2, y + .005, '#17191b'); }
  const walls = []; for (const e of [-1, 1]) for (let u = -len; u < 0; u += 2.5) {
    const w = min(0, u + 2.5), top = max(ground(u, e * (half + .4)), ground(w, e * (half + .4))) + .45, low = min(rampY(q, u), rampY(q, w)), mid = min(top - .3, low + 1.1), a = e * half, b = e * (half + .35); walls.push([u, w, min(a, b), max(a, b), low - .5, top]);
    s.box(u, w, min(a, b), max(a, b), low - .3, mid, C.plinth); s.box(u, w, min(a, b), max(a, b), mid, top, C.cream); s.box(u, w, min(a, b) - .04, max(a, b) + .04, top, top + .08, '#a9a498');
    if (top - low > 1.3) for (let i = 0; i < 22; i++) { const n = leaf++ % 23, r = .2 + rnd() * .3, x = u + (i * 9 % 22 + rnd() * .5) / 22 * (2.5 - r), h = min(top - low - .5, .25 + rnd() ** 2.4 * 1.8) - n * .011, o = .08 + n * .011, out = .05 + n * 7 % 23 * .008; s.box(x, x + r, e > 0 ? a - o : b - out, e > 0 ? b + out : a + o, top + .1 - h, top + .13 + n * 5 % 23 * .011, C.ivy[rnd() * 4 | 0]); }
  }
  const roof = max(ground(0, -half), ground(0, half), ground(.6, 0)) + .5, front = [];
  front.push([-.05, THICK, -half - .33, -g.half, -.3, roof], [-.05, THICK, g.half, half + .33, -.3, roof], [-.05, THICK, -g.half, g.half, g.h, roof]); for (const f of front) s.box(...f, C.cream);
  for (const e of [-1, 1]) { const a = e * g.half, b = e * (half); for (let i = 0; i < 12; i++) s.box(-.2, -.04, min(a, b), max(a, b), i * .2, i * .2 + .2, e < 0 ? i % 2 ? C.dark : C.yellow : C.yellow); if (e > 0) s.box(-.22, -.03, a - .01, a + .12, -.02, 2.42, C.dark); }
  s.box(-.16, -.04, -g.half, g.half, g.h, g.h + .16, C.yellow); for (let i = 0; i < 80; i++) { const n = leaf++ % 23, v = -half + (i + rnd() * .5) / 80 * (half * 2 - .5), h = .2 + rnd() ** 1.7 * .85; s.box(-.09 - n * .011, .1 + n * 7 % 23 * .008, v, v + .2 + rnd() * .3, roof + .1 - h, roof + .1 + n * 5 % 23 * .011, C.ivy[rnd() * 4 | 0]); }
  for (const [v, t] of [[-.75, 'LPG'], [.45, '2 M']]) { for (const [r, h, d, c] of [[.36, .2, .1, C.red], [.2, .36, .1, C.red], [.3, .3, .1, C.red], [.27, .14, .12, C.white], [.14, .27, .12, C.white], [.22, .22, .12, C.white]]) s.box(-.2 - d, -.05, v - r, v + r, g.h + .55 - h, g.h + .55 + h, c); s.text([t, -.34, v, g.h + .48, .035, C.dark, 'u-']); }
  { const u = -.12, v = -half + .02, y = 2.45; s.box(u - .1, u, v, v + .62, y, y + .62, C.blue); s.text(['P', u - .12, v + .31, y + .1, .085, C.white, 'u-']); s.box(u - .11, u, v, v + .62, y - .3, y - .04, C.white); }
  for (const [a, b, c, d, , , top] of q.zones) s.box(a - THICK, b + THICK, c - THICK, d + THICK, top + .06, top + .16, '#6f6d68'); return { geometry: s.build(), solids: [...walls, ...front] };
}
function gateLeaf(q) { const s = new Shell(), { half, h } = q.gate, n = 5; for (let i = 0; i < n; i++) s.box(.12, .2, -half, half, -h + i * h / n, -h + (i + 1) * h / n - .03, OUT.gate); s.box(.14, .17, -half, half, -h, 0, '#8d9391'); for (let i = 0; i < 12; i++) s.box(.1, .13, -half + i * half / 6, -half + (i + 1) * half / 6, -h, -h + .16, i % 2 ? OUT.dark : OUT.yellow); return s.build(); }

export function createGarages({ scene, city, sound }) {
  const group = new THREE.Group(); scene.add(group); const day = { value: new THREE.Color() }, car = { value: [new THREE.Vector4(), new THREE.Vector4(1, 0, 0, 0)] }, outer = voxMaterial({ roughness: .9 }), sites = GARAGES.map(q => ({ q, open: 0, hold: null, K: 0, o: null, sol: [] })); let light = 0;
  function raise(g) {
    const { q } = g, K = city.scale; g.K = K; const ground = (u, v) => city.H(...toMap(q, u, v).map(a => a * K)) / K - q.y;
    g.light ??= bake(q); g.inner ??= innerMaterial(g.light, day, car); g.geo ??= [inside(q), outside(q, ground), gateLeaf(q)];
    const o = g.o = new THREE.Group(); o.position.set(q.x * K, q.y * K, q.z * K); o.rotation.y = atan2(q.s, q.c); o.scale.setScalar(K); group.add(o);
    const mesh = (geometry, material, shadow, parent = o) => { const m = new THREE.Mesh(geometry, material); m.castShadow = m.receiveShadow = shadow; m.position.setScalar(-VOXEL / 2); parent.add(m); return m; };
    g.hall = mesh(g.geo[0], g.inner, false); mesh(g.geo[1].geometry, outer, true); g.leaf = new THREE.Group(); g.leaf.position.y = q.gate.h; o.add(g.leaf); mesh(g.geo[2], outer, true, g.leaf);
    const put = (a, b, c, d, y0, y1, more) => { const [x, z] = toMap(q, (a + b) / 2, (c + d) / 2), s = city.put({ x: x * K, z: z * K, y0: (q.y + y0) * K, y1: (q.y + y1) * K, hx: (d - c) / 2 * K, hz: (b - a) / 2 * K, s: q.s, c: q.c, ...more }); g.sol.push(s); return s; };
    for (const [a, b, c, d, y0, y1, , solid] of q.blocks) if (solid) put(a, b, c, d, y0, y1); for (const w of g.geo[1].solids) put(...w); for (const [a, b, c, d, , , top, roof] of q.zones) put(a, b, c, d, top, top + roof);
    g.bar = put(.1, .22, -q.gate.half, q.gate.half, 0, q.gate.h);
  }
  function raze(g) { if (!g.o) return; group.remove(g.o); for (const b of g.sol) city.unput(b); g.sol = []; g.o = null; }
  /* tolerance around the halls must not take in the ramp */
  const hallAt = (q, u, v) => u > 0 || abs(v) > q.ramp.half + 1.4 ? zoneAt(q, u, v) : null;
  const api = {
    sites, group, of: id => sites.find(g => g.q.id == id),
    /* the plan position of a point of the game world */
    locate(g, p) { const K = city.scale, [u, v] = toPlan(g.q, p.x / K, p.z / K); return [u, v, p.y / K - g.q.y]; },
    under: p => { const K = city.scale, y = floorUnder(p.x / K, p.z / K, p.y / K); return y != null && sites.some(g => { const [u, v] = api.locate(g, p); return hallAt(g.q, u, v); }); },
    station(p) { for (const g of sites) { const [u, v, y] = api.locate(g, p), [a, b, c, d] = g.q.station; if (y > -1 && y < 2.5 && u > a && u < b && v > c && v < d) return g; } return null; },
    setTime(t) { day.value.set(t.fog).multiplyScalar(t.st ? .25 : 1.5); },
    /* p, f: position and direction of the player's car; eye: the camera. Returns 0 outside to 1 inside */
    update(dt, p, f, eye) {
      const K = city.scale; let below = false;
      for (const g of sites) {
        const { q } = g, D = min(hypot(eye.x / K - q.x, eye.z / K - q.z), hypot(p.x / K - q.x, p.z / K - q.z)); if (g.o && g.K != K) raze(g); if (!g.o) { if (D > 700 || ![[-30, 0], [64, 0], [30, 30], [30, -30]].every(([u, v]) => { const [x, z] = toMap(q, u, v); return city.at(x * K, z * K)?.ok; })) continue; raise(g); }
        g.o.visible = D < 1200; if (!g.o.visible) continue; const [u, v, y] = api.locate(g, p), [eu, ev, ey] = api.locate(g, eye), z = zoneAt(q, eu, ev), hidden = ey > 4.5 && (eu > 0 || eu < -90 || abs(ev) > 60); g.hall.visible = !hidden && D < 160 || !!z && ey < z[6];
        const near = abs(v) < 9 && u > -34 && u < 12 && y < 6, want = g.hold ?? (near ? 1 : 0), was = g.open; g.open = clamp(g.open + sign(want - g.open) * dt / 1.1, 0, 1); if (abs(want - g.open) < .02) g.open = want;
        if (floor(was * 8) != floor(g.open * 8)) sound?.(D); const e = g.open * g.open * (3 - 2 * g.open); g.leaf.scale.y = 1 - e * .95; g.bar.y0 = (q.y + e * (q.gate.h - .1)) * K;
        const own = hallAt(q, u, v), low = !!own && y < own[6]; if (low) below = true; if (low || z && ey < z[6]) { const h = low ? zoneY(own, v) : 0, l = hypot(f.x, f.z) || 1, a = (f.x * q.s + f.z * q.c) / l, b = (f.z * q.s - f.x * q.c) / l; car.value[0].set(u, v, h, low ? clamp(1.6 - (y - h), 0, 1) : 0); car.value[1].set(a, b, 0, 0); }
      }
      return light += ((below ? 1 : 0) - light) * min(1, dt * 5);
    },
    /* outline of the halls on the radar */
    radar(c, p) { const K = city.scale; for (const g of sites) { if (!api.under(p)) continue; const { q } = g; c.save(); c.fillStyle = '#1b1220b0'; c.fillRect(p.x - 700, p.z - 700, 1400, 1400); for (const [col, w] of [['#efe7d6', 1.6], ['#5f666b', 0]]) { c.fillStyle = col; for (const [a, b, e, d] of [...q.zones, [-q.ramp.len, .1, -q.ramp.half, q.ramp.half]]) { c.beginPath(); for (const [u, v] of [[a - w, e - w], [b + w, e - w], [b + w, d + w], [a - w, d + w]]) { const [x, z] = toMap(q, u, v); c.lineTo(x * K, z * K); } c.fill(); } } c.fillStyle = '#e8701f'; const [a, b, e, d] = q.station; c.beginPath(); for (const [u, v] of [[a, e], [b, e], [b, d], [a, d]]) { const [x, z] = toMap(q, u, v); c.lineTo(x * K, z * K); } c.fill(); c.restore(); } },
  };
  return api;
}
