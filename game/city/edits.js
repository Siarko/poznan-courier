/* Changes made to the map in the editor: added models and cut-outs. Runs on the page and in the worker, each with its own copy.
   A cut-out is one byte per half metre of a map tile: bit 1 removes buildings, bridges and fences, bit 2 small things
   (trees, cars, benches, lamps), the rest is the depth of a pit in the ground in half metres. */
import { SITES, Vol } from './landmarks.js';
import { overGarage } from './garages.js';
import { FORMAT, tilesOf } from './world.js';
export const CELL = .5, WALLS = 1, THINGS = 2, DEEPEST = 31.5, SIDE = 1000;
const TILE = SIDE * CELL, R = 9000;
/* the map asks about single points very often, hence the plain array next to the keys */
const flat = new Array(36 * 36).fill(null), slot = k => { const [i, j] = k.split('_'); return i * 36 + +j; };
class Masks extends Map { set(k, m) { flat[slot(k)] = m; return super.set(k, m); } delete(k) { flat[slot(k)] = null; return super.delete(k); } }
/* sites: keys of SITES; fences: numbers from fenceId() */
export const gone = { sites: new Set(), fences: new Set() };
const SPAN = 2e5, HALF = SPAN / 2;
/* a fence is removed by pieces up to 6 m long, each known by its middle in decimetres; x, z in metres of the map */
export const fenceId = (x, z) => (Math.round(x * 10) + HALF) * SPAN + Math.round(z * 10) + HALF, fencePlace = id => [(Math.floor(id / SPAN) - HALF) / 10, (id % SPAN - HALF) / 10];
/* edits of single objects of the map by id, and which tiles they change; kept: parts of the file that are only written back */
export const objects = new Map(), objectsAt = new Map(); let kept = {};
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
export function applyEdit({ models: a = [], masks: b = [], gone: c, objects: d, kept: e }) { if (e) kept = e; if (d) { objects.clear(); objectsAt.clear(); for (const q of d) { objects.set(q.id, q); for (const k of tilesOf(q)) objectsAt.has(k) ? objectsAt.get(k).push(q) : objectsAt.set(k, [q]); } } if (c) { gone.sites = new Set(c.sites); gone.fences = new Set(c.fences); } for (const [id, m] of a) setModel(id, m); for (const [k, m] of b) setMask(k, m); }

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

/* the file: { version, atlas: { models: { key: { name, S, lo, N, pal, cells } } }, objects, cuts: { tile: runs } }
   objects: placed models { id, kind: 'model', model, name, x, z, y (null = on the ground), rot (degrees clockwise) }, and edits of map objects (see world.js),
   where `landmark:key` is a model from SITES and `fence@x,z` a piece of a fence with this middle. What this version does not understand is kept and written back. */
const print = (cells, rest) => { let a = 2166136261, b = 5381; const add = v => { a = Math.imul(a ^ v, 16777619); b = Math.imul(b, 33) + v | 0; }; for (const c of JSON.stringify(rest)) add(c.charCodeAt(0)); cells.forEach(add); return [a, b].map(v => (v >>> 0).toString(16).padStart(8, '0')).join(''); };
export async function encodeEdits(models, masks) {
  const cuts = {}, shapes = {}, list = [], packed = new Map(); for (const [k, m] of masks) { const r = packMask(m); if (r.length) cuts[k] = r; }
  for (const [id, m] of models) {
    const { name, x, z, y, rot, S, lo, N, pal, cells } = m; let key = packed.get(cells); if (!key) { key = print(cells, [S, lo, N, pal]); packed.set(cells, key); shapes[key] ||= { name, S, lo, N, pal, cells: toText(await through(cells, new CompressionStream('deflate'))) }; }
    list.push({ id: 'u:' + id, kind: 'model', model: key, name, x, z, y, rot });
  }
  for (const k of gone.sites) list.push({ id: 'landmark:' + k, gone: true }); for (const id of gone.fences) list.push({ id: 'fence@' + fencePlace(id).join(), gone: true });
  return { ...kept, version: FORMAT, atlas: { ...kept.atlas, models: shapes }, objects: [...list, ...objects.values()], cuts };
}
/* version 1: { models: [placement and shape together], cuts, removed: { landmarks, fences: numbers from fenceId() } } */
function fromFirst({ models = [], cuts, removed }) {
  const atlas = { models: {} }, objects = models.map(({ id, name, x, z, y, rot, ...shape }) => { atlas.models[id] = { name, ...shape }; return { id: 'u:' + id, kind: 'model', model: id, name, x, z, y, rot }; });
  for (const k of removed?.landmarks || []) objects.push({ id: 'landmark:' + k, gone: true }); for (const n of removed?.fences || []) if (Number.isSafeInteger(n)) objects.push({ id: 'fence@' + fencePlace(n).join(), gone: true }); return { version: FORMAT, atlas, objects, cuts };
}
export async function decodeEdits(file) {
  const o = file?.version === 1 && Array.isArray(file.models) ? fromFirst(file) : file; if (o?.version > FORMAT) throw new Error('made by a newer editor'); if (o?.version !== FORMAT || !Array.isArray(o.objects)) throw new Error('not a file with map edits');
  const { version, atlas, objects: all, cuts, ...kept } = o, shapes = new Map(), models = new Map(), masks = new Map(), sites = [], fences = [], objects = []; if (atlas) { const { models: _, ...others } = atlas; if (Object.keys(others).length) kept.atlas = others; }
  for (const [k, m] of Object.entries(atlas?.models || {})) { const cells = await through(Uint8Array.from(atob(m.cells), c => c.charCodeAt(0)), new DecompressionStream('deflate')); if (cells.length != m.N[0] * m.N[1] * m.N[2] || !Number.isFinite(m.S)) throw new Error('damaged model ' + k); shapes.set(k, { name: m.name, S: m.S, lo: m.lo, N: m.N, pal: m.pal, cells }); }
  for (const q of all) {
    if (typeof q.id != 'string') throw new Error('object without an id'); const landmark = q.id.startsWith('landmark:') && q.id.slice(9);
    if (q.kind == 'model') { const m = shapes.get(q.model); if (!m || ![q.x, q.z, q.rot].every(Number.isFinite)) throw new Error('damaged model ' + q.id); models.set(q.id.replace(/^u:/, ''), { ...m, name: String(q.name ?? m.name), x: q.x, z: q.z, y: q.y ?? null, rot: q.rot }); }
    else if (q.gone && landmark && SITES[landmark] && !SITES[landmark].added) sites.push(landmark); else if (q.gone && q.id.startsWith('fence@')) fences.push(fenceId(...q.id.slice(6).split(',').map(Number))); else objects.push(q);
  }
  for (const k in cuts || {}) if (/^\d+_\d+$/.test(k) && k.split('_').every(n => n < 36)) masks.set(k, unpackMask(cuts[k])); return { models, masks, gone: { sites, fences }, objects, kept };
}
