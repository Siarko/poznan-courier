/* The traffic of the game without a browser. SEED=n makes a run repeatable. */
import fs from 'node:fs'; import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){return n(s=='three'?${JSON.stringify(new URL('./node_modules/three/build/three.module.min.js', import.meta.url).href)}:s,c)}`));
globalThis.fetch = async u => ({ json: async () => JSON.parse(fs.readFileSync(new URL(u))) });
if (process.env.SEED) { let s = +process.env.SEED; Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export async function loadTraffic() {
const THREE = await import('three');
const { createTraffic } = await import(process.env.TRAFFIC || '../game/traffic.js');
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M4 = (x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(a, b, c)), V(sx, sy, sz));
class Batch { constructor() { this.g = []; } geom(g, m, c) { const q = g.index ? g.toNonIndexed() : g.clone(); q.applyMatrix4(m); const n = q.attributes.position.count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.g.push(q); } box(x, y, z, w, h, l, c) { this.geom(new THREE.BoxGeometry(w, h, l), M4(x, y + h / 2, z), c); } build() { const o = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3]]) { const t = this.g.reduce((n, g) => n + g.attributes[k].array.length, 0), a = new Float32Array(t); let i = 0; for (const g of this.g) { a.set(g.attributes[k].array, i); i += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, s)); } return o; } }
const st = { p: V(0, 500, 0) }, T = createTraffic({ scene: new THREE.Scene(), Batch, M4, CYL: new THREE.CylinderGeometry(1, 1, 1, 10), V, st, smashFx: { deb() { }, boom() { }, score() { } }, base: new URL('../game/', import.meta.url).href });
T.group.visible = true; await T.load; if (T.err) throw new Error(T.err); return { T, st };
}
export const PLACES = { rynek: [0, 0], kaponiera: [-1450, 60], rataje: [1600, 1500], grunwald: [-3300, 1500], naramowice: [1300, -4500], strzeszyn: [-4500, -5000] },
  TIMES = [['peak 16', { hr: 16, st: 0, sun: [0, .3] }], ['noon 12', { hr: 12, st: 0, sun: [0, .9] }], ['night 23', { hr: 23, st: 1, sun: [0, .5] }]];
