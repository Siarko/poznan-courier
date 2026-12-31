/* The traffic of the game without a browser. SEED=n makes a run repeatable. */
import fs from 'node:fs'; import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){return n(s=='three'?${JSON.stringify(new URL('./node_modules/three/build/three.module.min.js', import.meta.url).href)}:s,c)}`));
globalThis.fetch = async u => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL(u))) });
if (process.env.SEED) { let s = +process.env.SEED; Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export async function loadTraffic(edits = null) {
const THREE = await import('three');
const { createTraffic } = await import(process.env.TRAFFIC || '../game/city/traffic.js');
const st = { p: new THREE.Vector3(0, 500, 0) }, T = createTraffic({ scene: new THREE.Scene(), driver: st.p, edits, smashFx: { deb() { }, boom() { }, score() { } } });
T.group.visible = true; await T.load; if (T.err) throw new Error(T.err); return { T, st };
}
export const PLACES = { rynek: [0, 0], kaponiera: [-1450, 60], rataje: [1600, 1500], grunwald: [-3300, 1500], naramowice: [1300, -4500], strzeszyn: [-4500, -5000] },
  TIMES = [['peak 16', { hr: 16, st: 0, sun: [0, .3] }], ['noon 12', { hr: 12, st: 0, sun: [0, .9] }], ['night 23', { hr: 23, st: 1, sun: [0, .5] }]];
