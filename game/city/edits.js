/* Changes made to the map in the editor: added models and cut-outs. Runs on the page and in the worker, each with its own copy.
   A cut-out is one byte per half metre of a map tile: bit 1 removes buildings, bridges and fences, bit 2 small things
   (trees, cars, benches, lamps), the rest is the depth of a pit in the ground in half metres. */
import { SITES, Vol } from './landmarks.js';
import { overGarage } from './garages.js';
export const CELL = .5, WALLS = 1, THINGS = 2, DEEPEST = 31.5, SIDE = 1000;
const TILE = SIDE * CELL, R = 9000, FORMAT = 1;
/* the map asks about single points very often, hence the plain array next to the keys */
const flat = new Array(36 * 36).fill(null), slot = k => { const [i, j] = k.split('_'); return i * 36 + +j; };
class Masks extends Map { set(k, m) { flat[slot(k)] = m; return super.set(k, m); } delete(k) { flat[slot(k)] = null; return super.delete(k); } }
/* sites: keys of SITES; fences: numbers from fenceId() */
export const gone = { sites: new Set(), fences: new Set() };
const SPAN = 2e5, HALF = SPAN / 2;
/* a fence is removed by pieces up to 6 m long, each known by its middle in decimetres; x, z in metres of the map */
export const fenceId = (x, z) => (Math.round(x * 10) + HALF) * SPAN + Math.round(z * 10) + HALF, fencePlace = id => [(Math.floor(id / SPAN) - HALF) / 10, (id % SPAN - HALF) / 10];
export const models = new Map(), masks = new Masks(), siteOf = id => 'u-' + id, tileKey = (i, j) => i + '_' + j;

const cell = (x, z) => { const u = Math.floor((x + R) / CELL), v = Math.floor((z + R) / CELL); if (u < 0 || v < 0 || u >= 36 * SIDE || v >= 36 * SIDE) return 0; const m = flat[Math.floor(u / SIDE) * 36 + Math.floor(v / SIDE)]; return m ? m[(v % SIDE) * SIDE + u % SIDE] : 0; };
/* x, z in metres of the map */
export const cutAt = (x, z) => masks.size ? cell(x, z) : 0, depthAt = (x, z) => (cutAt(x, z) >> 2) * CELL;

export function setMask(key, mask) { mask ? masks.set(key, mask) : masks.delete(key); }
export function setModel(id, m) {
  const k = siteOf(id); if (!m) { models.delete(id); delete SITES[k]; return; } models.set(id, m); const a = m.rot * Math.PI / 180, [w, , d] = m.N;
  SITES[k] = Object.assign(SITES[k] || {}, { n: m.name, x: m.x, z: m.z, y: m.y ?? undefined, a: [Math.cos(a), Math.sin(a)], r: Math.max(2, Math.min(w, d) * m.S / 2), skip: [], tow: [], added: id, f: () => { const v = new Vol(m.S, 0, 0, 0, 0, 0, 0); v.lo = [...m.lo]; v.N = [...m.N]; v.cells = m.cells.slice(); for (const c of m.pal) v.c(c); return v.finish(3); } });
}
/* the message with which the page tells the worker about a change */
export function applyEdit({ models: a = [], masks: b = [], gone: c }) { if (c) { gone.sites = new Set(c.sites); gone.fences = new Set(c.fences); } for (const [id, m] of a) setModel(id, m); for (const [k, m] of b) setMask(k, m); }

/* map data of a tile without the things that were cut out; positions are in decimetres, trees in metres */
export function applyCuts(D) {
  if (!masks.size) return D; const ox = D.i * TILE - R, oz = D.j * TILE - R; let near = false; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near ||= masks.has(tileKey(D.i + i, D.j + j)); if (!near) return D;
  const free = (x, z) => !(cell(x + ox, z + oz) & THINGS), at = k => q => free(q[k] / 10, q[k + 1] / 10), list = (l, k) => l && l.filter(at(k));
  return { ...D, t: D.t.filter((v, i) => { i &= ~1; return free(D.t[i], D.t[i + 1]); }), c: D.c.filter(q => at(0)(q) || overGarage(q[0] / 10 + ox, q[1] / 10 + oz, 0)), o: list(D.o, 0), s: list(D.s, 0), u: list(D.u, 0), p: list(D.p, 1), z: list(D.z, 1), b: D.b.filter(b => !covered(b, ox, oz)) };
}
export function inside(rings, x, z) { let c = false; for (const q of rings) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > z != q[j + 1] > z && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; }
function covered(b, ox, oz) {
  const rings = b.slice(9), o = rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); }
  let n = 0; for (let z = Math.floor(z0 / 5) * 5 + 2.5; z < z1; z += 5) for (let x = Math.floor(x0 / 5) * 5 + 2.5; x < x1; x += 5) if (inside(rings, x, z)) { if (!(cell(x / 10 + ox, z / 10 + oz) & WALLS)) return false; n++; } return n > 0;
}

/* runs of equal cells: [cells skipped, length, value, …] */
export function packMask(m) { const o = []; let last = 0; for (let i = 0; i < m.length;) { const v = m[i]; let e = i + 1; while (e < m.length && m[e] == v) e++; if (v) { o.push(i - last, e - i, v); last = e; } i = e; } return o; }
export function unpackMask(a) { const m = new Uint8Array(SIDE * SIDE); let i = 0; for (let k = 0; k + 2 < a.length; k += 3) { i += a[k]; m.fill(a[k + 2], i, i += a[k + 1]); } return m; }
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toText = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };

/* the file: { version, models: [{ id, name, x, z, y (null = on the ground), rot (degrees clockwise), S, lo, N, pal, cells }], cuts: { tile: runs }, removed: { landmarks, fences } } */
export async function encodeEdits(models, masks) {
  const cuts = {}; for (const [k, m] of masks) { const r = packMask(m); if (r.length) cuts[k] = r; } const list = [];
  for (const [id, m] of models) { const { name, x, z, y, rot, S, lo, N, pal, cells } = m; list.push({ id, name, x, z, y, rot, S, lo, N, pal, cells: toText(await through(cells, new CompressionStream('deflate'))) }); } return { version: FORMAT, models: list, cuts, removed: { landmarks: [...gone.sites], fences: [...gone.fences] } };
}
export async function decodeEdits(o) {
  if (o?.version !== FORMAT || !Array.isArray(o.models)) throw new Error('not a file with map edits'); const models = new Map(), masks = new Map();
  for (const m of o.models) { const cells = await through(Uint8Array.from(atob(m.cells), c => c.charCodeAt(0)), new DecompressionStream('deflate')); if (cells.length != m.N[0] * m.N[1] * m.N[2] || ![m.x, m.z, m.rot, m.S].every(Number.isFinite)) throw new Error('damaged model ' + m.id); models.set(String(m.id), { name: String(m.name), x: m.x, z: m.z, y: m.y ?? null, rot: m.rot, S: m.S, lo: m.lo, N: m.N, pal: m.pal, cells }); }
  for (const k in o.cuts || {}) if (/^\d+_\d+$/.test(k) && k.split('_').every(n => n < 36)) masks.set(k, unpackMask(o.cuts[k])); return { models, masks, gone: { sites: (o.removed?.landmarks || []).filter(k => SITES[k] && !SITES[k].added), fences: (o.removed?.fences || []).filter(Number.isSafeInteger) } };
}
