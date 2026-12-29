/* Traffic without a browser: where the cars are, how many stand, and what they do wrong.
   usage: node flow.mjs [minutes] [place] */
import fs from 'node:fs'; import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){return n(s=='three'?${JSON.stringify(new URL('./node_modules/three/build/three.module.min.js', import.meta.url).href)}:s,c)}`));
globalThis.fetch = async u => ({ json: async () => JSON.parse(fs.readFileSync(new URL(u))) });
const THREE = await import('three'), src = fs.readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
const { createTraffic } = await import(process.env.TRAFFIC || '../game/traffic.js');
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M4 = (x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(a, b, c)), V(sx, sy, sz));
class Batch { constructor() { this.g = []; } geom(g, m, c) { const q = g.index ? g.toNonIndexed() : g.clone(); q.applyMatrix4(m); const n = q.attributes.position.count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.g.push(q); } box(x, y, z, w, h, l, c) { this.geom(new THREE.BoxGeometry(w, h, l), M4(x, y + h / 2, z), c); } build() { const o = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3]]) { const t = this.g.reduce((n, g) => n + g.attributes[k].array.length, 0), a = new Float32Array(t); let i = 0; for (const g of this.g) { a.set(g.attributes[k].array, i); i += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, s)); } return o; } }
const st = { p: V(0, 500, 0) }, T = createTraffic({ scene: new THREE.Scene(), Batch, M4, CYL: new THREE.CylinderGeometry(1, 1, 1, 10), V, st, smashFx: { deb() { }, boom() { }, score() { } }, base: new URL('../game/', import.meta.url).href });
T.group.visible = true; await T.load; if (T.err) throw new Error(T.err); const { E } = T.net();
const deg = new Map(); for (const e of E) for (const n of [e.a, e.b]) deg.set(n, (deg.get(n) || 0) + 1);
const daily = JSON.parse(fs.readFileSync(new URL('../game/poznan/flow.json', import.meta.url))), PLACES = { rynek: [0, 0], kaponiera: [-1450, 60], rataje: [1600, 1500], grunwald: [-3300, 1500], naramowice: [1300, -4500], strzeszyn: [-4500, -5000] };
const min = +process.argv[2] || 2, dt = 1 / 30, TIMES = [['peak 16', { hr: 16, st: 0, sun: [0, .3] }], ['noon 12', { hr: 12, st: 0, sun: [0, .9] }], ['night 23', { hr: 23, st: 1, sun: [0, .5] }]];
for (const [name, [x, z]] of Object.entries(PLACES)) if (!process.argv[3] || process.argv[3] == name) for (const [tn, t] of TIMES) {
  T.setTime(t); T.reset(); st.p.set(x, 500, z); const last = new WeakMap(); let uturn = 0, dead = 0, seen = 0, stop = [0, 0, 0, 0], all = [0, 0, 0, 0], over = 0, quiet = 0, jam = 0, slides = 0, spins = 0, moved = 0, worst = 0, sharpest = 0, was = new WeakMap(), ms = 0, frames = 0;
  for (let f = 0; f < min * 60 / dt; f++) {
    const a = performance.now(); T.update(dt); ms += performance.now() - a; frames++;
    for (const c of T.cars) { const l = last.get(c); if (l && l[0] == c.e && l[1] != c.d) uturn++; if (!l || l[0] != c.e) last.set(c, [c.e, c.d]); else l[1] = c.d;
      const w = was.get(c); if (w && w[3]) { const step = Math.hypot(c.x - w[0], c.z - w[1]) - Math.max(c.v, w[4]) * dt, spin = Math.abs(Math.atan2(Math.sin(c.a - w[2]), Math.cos(c.a - w[2]))) * 57.3; moved++; if (step > .3) slides++; if (spin > 8) spins++; worst = Math.max(worst, step); sharpest = Math.max(sharpest, spin); } was.set(c, [c.x, c.z, c.a, !!c.ax, c.v]); }
    if (f % 30 || f < 20 / dt) continue; const by = new Map();
    for (const c of T.cars) { seen++; all[c.e.c]++; const s = c.v < .3; if (s) stop[c.e.c]++; if (deg.get(c.d > 0 ? c.e.b : c.e.a) == 1) dead++; if (daily[c.e.i * 2] + daily[c.e.i * 2 + 1] < 60) quiet++; if (s && c.e.c == 3) by.set(c.e.i, (by.get(c.e.i) || 0) + 1); }
    for (const n of by.values()) if (n > 2) jam++; for (let i = 0; i < T.cars.length; i++) for (let j = 0; j < i; j++) { const p = T.cars[i], q = T.cars[j]; if (Math.abs(p.x - q.x) < 2 && Math.abs(p.z - q.z) < 2 && Math.abs(p.y - q.y) < 2) over++; }
  }
  const s = (frames * dt - 20), pc = (a, b) => (100 * a / (b || 1)).toFixed(0) + '%';
  console.log(name.padEnd(11), tn.padEnd(9), 'cars', (seen / s).toFixed(0).padStart(3), '| by class', all.map(v => pc(v, seen)).join(' '), '| standing', all.map((v, i) => pc(stop[i], v)).join(' '), '| on streets under 600/day', pc(quiet, seen), '| heading into a dead end', (dead / s).toFixed(1), '| U-turns/min', (uturn / min).toFixed(1), '| side-street queues', (jam / s).toFixed(2), '| overlapping pairs', (over / s).toFixed(1), '| position jumps over 30 cm / car min', (slides / (moved * dt / 60 || 1)).toFixed(2), 'worst', worst.toFixed(1), 'm | turns over 8° a frame / car min', (spins / (moved * dt / 60 || 1)).toFixed(2), 'worst', sharpest.toFixed(0) + '° | ms', (ms / frames).toFixed(3));
}
