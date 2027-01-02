/* Changes made to the map in the editor: added models and cut-outs. Runs on the page and in the worker, each with its own copy.
   A cut-out is one byte per half metre of a map tile: bit 1 removes buildings, bridges and fences, bit 2 small things
   (trees, cars, benches, lamps), the rest is the depth of a pit in the ground in half metres.
   A gate removes buildings, bridges and fences only between two heights: low byte = from, high byte = to, in half metres above the
   base of the building (or above the ground where there is none); from 0 = from the very bottom, to 255 = up to the top. */
import { SITES, Vol, lin } from './landmarks.js';
import { overGarage } from './garages.js';
import { FORMAT, tilesOf, WALLS as WALL_KINDS } from './world.js'; import { builtOf } from './built-textures.js'; import { poseOf, UPRIGHT } from './pose.js'; import { isRule, checkRule } from './rules.js'; import { isSquare, checkSquare } from './squares.js'; import { isTransit, checkTransit } from './transit.js'; import { setPlans, checkTunnel, modern } from './tunnels.js'; import { linings, portals, soundLining, soundEnding } from './tunnel-styles.js'; import { isCurve, checkCurve, streetsIn } from './roads.js'; import { kinds, soundKind } from './street-kinds.js'; import { isJunction, checkJunction } from './crossroads.js'; import { isPaved, checkPaving } from './paving.js'; import { spans, soundSpan } from './bridge-styles.js'; import { isBridge, checkBridge, after, turnOf } from './decks.js'; import { relief, covers, palette, groundPictures, SPOTS, nameOf, keyOf, chunkToBytes, chunkFromBytes } from './relief.js';
export const CELL = .5, WALLS = 1, THINGS = 2, DEEPEST = 31.5, SIDE = 1000;
const TILE = SIDE * CELL, R = 9000;
/* the map asks about single points very often, hence the plain array next to the keys */
const flat = new Array(36 * 36).fill(null), slot = k => { const [i, j] = k.split('_'); return i * 36 + +j; };
const flatGates = new Array(36 * 36).fill(null), flatDoors = new Array(36 * 36).fill(null);
class Masks extends Map { constructor(flat) { super(); this.flat = flat; } set(k, m) { this.flat[slot(k)] = m; return super.set(k, m); } delete(k) { this.flat[slot(k)] = null; return super.delete(k); } }
/* sites: keys of SITES; fences: numbers from fenceId() */
export const gone = { sites: new Set(), fences: new Set() }, razed = new Set(); // razed: models of bridges that were removed
const SPAN = 2e5, HALF = SPAN / 2;
/* a fence is removed by pieces up to 6 m long, each known by its middle in decimetres; x, z in metres of the map */
export const fenceId = (x, z) => (Math.round(x * 10) + HALF) * SPAN + Math.round(z * 10) + HALF, fencePlace = id => [(Math.floor(id / SPAN) - HALF) / 10, (id % SPAN - HALF) / 10];
/* edits of single objects of the map by id, and which tiles they change; kept: parts of the file that are only written back */
export const objects = new Map(), objectsAt = new Map(); let kept = {};
/* what to check after newer map data (see carry.js), and the date of the data the edits are made on */
export const reviewed = () => kept.review || [], setReviewed = l => { const { review, ...rest } = kept; kept = l.length ? { ...rest, review: l } : rest; }, madeOn = (date, world = null) => { kept = { ...kept, map: date, ...(world && { world }) }; };
export const models = new Map(), masks = new Masks(flat), gates = new Masks(flatGates), doors = new Masks(flatDoors) /* gates made by tunnels */, siteOf = id => 'u-' + id, tileKey = (i, j) => i + '_' + j;
/* The atlas. shapes: { name, author, licence, S, lo, N, pal, cells, source: { scale, size, packed or file }, kinds: of the colours, see PAL in landmarks.js, from: landmark it was made of }; pictures: data URLs by content;
   textures: { name, author, licence, picture, px: [width, height], mean: average colour, width in metres, rough, glow, tint, slot: layer on the graphics card };
   materials: { kind of wall: texture used for it in the whole city } */
export const shapes = new Map(), textures = new Map(), pictures = new Map(), materials = {}, MOST_TEXTURES = 64;
/* folders of the library, used only by the editor: { models, textures, tunnels }, each a list of { id, name, items: [`type:key`] } or null = the starting set of shelf.js */
export const folders = { models: null, textures: null, tunnels: null, streets: null };

const cell = (x, z, flat_ = flat) => { const u = Math.floor((x + R) / CELL), v = Math.floor((z + R) / CELL); if (u < 0 || v < 0 || u >= 36 * SIDE || v >= 36 * SIDE) return 0; const m = flat_[Math.floor(u / SIDE) * 36 + Math.floor(v / SIDE)]; return m ? m[(v % SIDE) * SIDE + u % SIDE] : 0; };
/* x, z in metres of the map */
export const cutAt = (x, z) => masks.size ? cell(x, z) : 0, depthAt = (x, z) => (cutAt(x, z) >> 2) * CELL, gateAt = (x, z) => gates.size && cell(x, z, flatGates) || (doors.size ? cell(x, z, flatDoors) : 0);
export const gateOf = (from, to) => Math.round(Math.max(0, from) / CELL) | (to == null ? 255 : Math.min(254, Math.max(1, Math.round(to / CELL)))) << 8;
/* the two heights of a gate, given the base; whole half metres, so that the picture and the walls agree */
export const spanOf = (gate, base) => { const up = v => Math.max(1, Math.round(base / CELL) + v) * CELL; return [gate & 255 ? up(gate & 255) : -1e4, gate >> 8 == 255 ? 1e4 : up(gate >> 8)]; };

export function setMask(key, mask, all = masks) { mask ? all.set(key, mask) : all.delete(key); }
/* m: { model: key in shapes or `landmark:key`, x, z, y, rot, and pitch, roll, scale of pose.js } */
export function setModel(id, m) {
  const k = siteOf(id); if (!m) { models.delete(id); delete SITES[k]; return; } models.set(id, m); const a = m.rot * Math.PI / 180, own = shapes.get(m.model), of = SITES[own ? own.from : landmarkOf(m.model)], r = own && !of ? Math.max(2, Math.min(own.N[0], own.N[2]) * own.S / 2) : of?.r, size = m.scale ?? 1;
  if (!own && !of) return delete SITES[k]; SITES[k] = Object.assign(SITES[k] || {}, { n: own ? own.name : of.n, x: m.x, z: m.z, y: m.y ?? undefined, a: [Math.cos(a), Math.sin(a)], ...UPRIGHT, ...poseOf(m), r: r * size, own: r, skip: [], tow: of?.tow || [], gl: of?.gl, added: id, shape: m.model + '@' + (own?.rev || 0) });
}
/* landmarks moved from the place given in SITES: key → that place */
const homes = new Map(); export const siteHome = k => homes.get(k) || SITES[k];
export const angleOf = s => { const a = Math.round(Math.atan2(s.a[1], s.a[0]) * 1800 / Math.PI) / 10; return a < 0 ? a + 360 : a; };
/* p: { x, z, y, rot, pitch, roll, scale }, all but the changed ones may be missing; null puts a landmark back. This alone does not reach the worker, which needs only the first places. */
export function placeSite(k, p) {
  const s = SITES[k]; if (!s) return; if (!s.added && !homes.has(k)) homes.set(k, { x: s.x, z: s.z, y: s.y, a: s.a, r: s.r, ...UPRIGHT }); const h = homes.get(k) || s; if (!p) { Object.assign(s, h); homes.delete(k); return; }
  s.x = p.x ?? h.x; s.z = p.z ?? h.z; s.y = 'y' in p ? p.y ?? undefined : h.y; if (p.rot != null) { const a = p.rot * Math.PI / 180; s.a = [Math.cos(a), Math.sin(a)]; } else s.a = h.a; Object.assign(s, UPRIGHT, poseOf(p)); s.r = s.added ? s.own * s.scale : h.r;
}
export const landmarkOf = key => key.startsWith('landmark:') ? key.slice(9) : null;
/* answers for a shape that has changed since are told apart by the number */
let revision = 0;
export function setShape(key, s) { const old = shapes.get(key); s ? shapes.set(key, { ...s, rev: old && old.cells == s.cells && old.S == s.S ? old.rev : ++revision }) : shapes.delete(key); for (const [id, m] of models) if (m.model == key) setModel(id, m); }
/* shape: as in SITES[…].shape; returns the function that makes its voxels */
export function makerOf(shape) {
  const key = shape.slice(0, shape.lastIndexOf('@')), of = landmarkOf(key); if (of) return SITES[of].f; const m = shapes.get(key); if (!m) throw new Error('no model ' + key);
  return () => { const v = new Vol(m.S, 0, 0, 0, 0, 0, 0); v.lo = [...m.lo]; v.N = [...m.N]; v.cells = m.cells.slice(); m.pal.forEach((c, i) => { v.pal.push(lin(c)); v.ty.push(m.kinds?.[i] ?? (m.glass?.includes(i) ? 4 : 0)); }); return v.finish(3); };
}
export function setTexture(key, t) {
  if (!t) { textures.delete(key); return; } let slot = textures.get(key)?.slot ?? t.slot; if (slot == null) { const used = new Set([...textures.values()].map(q => q.slot)); slot = 0; while (used.has(slot)) slot++; } textures.set(key, { ...t, slot });
}
/* the model of a bridge goes where its deck went */
function placeBridge(e) {
  const k = (e.was || e).model; if (!k || !SITES[k]) return; const b = after(e); if (!b) return razed.add(k); if (!e.was || !e.set?.deck) return; const h = SITES[k], { a, from, to } = turnOf(e.was, b), c = Math.cos(a), s = Math.sin(a), x = h.x - from[0], z = h.z - from[1];
  placeSite(k, { x: to[0] + x * c - z * s, z: to[1] + x * s + z * c, y: (h.y ?? 0) + to[2] - from[2], rot: angleOf(h) + a * 180 / Math.PI });
}
/* the message with which the page tells the worker about a change */
export function applyEdit({ shapes: s = [], models: a = [], masks: b = [], gone: c, objects: d, kept: e, textures: t = [], materials: w, folders: f, relief: h = [], covers: g = [], palette: l, grounds: q = [], gates: y = [], linings: u = [], portals: v = [], streets = [], spans: bridges = [] }) {
  for (const [l, all] of [[u, linings], [v, portals], [streets, kinds], [bridges, spans]]) for (const [k, s] of l) s ? all.set(k, s) : all.delete(k); if ((u.length || v.length) && !d) setPlans([...objects.values()].filter(q => q.kind == 'tunnel'), [...u, ...v].map(q => q[0]));
  if (f) Object.assign(folders, f);   if (e) kept = e; if (d) { for (const k of [...homes.keys()]) placeSite(k, null); razed.clear(); objects.clear(); objectsAt.clear(); for (const q of d) { objects.set(q.id, q); if (q.set && landmarkOf(q.id)) placeSite(landmarkOf(q.id), q.set); if (isBridge(q)) placeBridge(q); for (const k of tilesOf(q)) objectsAt.has(k) ? objectsAt.get(k).push(q) : objectsAt.set(k, [q]); } setPlans(d.filter(q => q.kind == 'tunnel'), [...u, ...v].map(q => q[0])); streetsIn.clear(); for (const e of d) if (isCurve(e)) for (const p of after(e)?.points || []) if (p.in && streetsIn.get(p.in)?.at(-1) != e) streetsIn.has(p.in) ? streetsIn.get(p.in).push(e) : streetsIn.set(p.in, [e]); } if (c) { gone.sites = new Set(c.sites); gone.fences = new Set(c.fences); }
  for (const [k, c] of h) c ? relief.set(k, c) : relief.delete(k); for (const [k, c] of g) c ? covers.set(k, c) : covers.delete(k); if (l) palette.splice(0, palette.length, ...l); for (const [k, p] of q) p ? groundPictures.set(k, p) : groundPictures.delete(k);
  for (const [k, m] of s) setShape(k, m); for (const [id, m] of a) setModel(id, m); for (const [k, m] of b) setMask(k, m); for (const [k, m] of y) setMask(k, m, gates); for (const [k, q] of t) setTexture(k, q); if (w) { for (const k in materials) delete materials[k]; Object.assign(materials, w); }
}

/* map data of a tile without the things that were cut out, except those placed by hand; positions are in decimetres, trees in metres */
export function applyCuts(D) {
  if (!masks.size) return D; const ox = D.i * TILE - R, oz = D.j * TILE - R; let near = false; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near ||= masks.has(tileKey(D.i + i, D.j + j)); if (!near) return D;
  const free = (x, z) => !(cell(x + ox, z + oz) & THINGS), at = k => q => q.own || free(q[k] / 10, q[k + 1] / 10), list = (l, k) => l && l.filter(at(k));
  return { ...D, t: D.t.filter((v, i) => { i &= ~1; return D.ownTrees?.has(D.t[i] + ',' + D.t[i + 1]) || free(D.t[i], D.t[i + 1]); }), c: D.c.filter(q => at(0)(q) || overGarage(q[0] / 10 + ox, q[1] / 10 + oz, 0)), o: list(D.o, 0), s: list(D.s, 0), u: list(D.u, 0), p: list(D.p, 1), z: list(D.z, 1), b: D.b.filter(b => !covered(b, ox, oz)) };
}
export function inside(rings, x, z) { let c = false; for (const q of rings) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > z != q[j + 1] > z && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; }
function covered(b, ox, oz) {
  const rings = b.slice(9), o = rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); }
  let n = 0; for (let z = Math.floor(z0 / 5) * 5 + 2.5; z < z1; z += 5) for (let x = Math.floor(x0 / 5) * 5 + 2.5; x < x1; x += 5) if (inside(rings, x, z)) { if (!(cell(x / 10 + ox, z / 10 + oz) & WALLS)) return false; n++; } return n > 0;
}

/* runs of equal cells: [cells skipped, length, value, …] */
export function packMask(m) { const o = []; let last = 0; for (let i = 0; i < m.length;) { const v = m[i]; let e = i + 1; while (e < m.length && m[e] == v) e++; if (v) { o.push(i - last, e - i, v); last = e; } i = e; } return o; }
export function unpackMask(a, n = SIDE * SIDE, Kind = Uint8Array) { const m = new Kind(n); let i = 0; for (let k = 0; k + 2 < a.length; k += 3) { i += a[k]; m.fill(a[k + 2], i, i += a[k + 1]); } return m; }
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toText = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };

/* The file: { version, atlas: { models, textures, pictures, materials }, objects, cuts: { tile: runs }, gates: { tile: runs }, terrain: { chunk: relief }, ground: { palette, spots: { chunk: runs } } } (the last two in relief.js)
   atlas.models: { key: { name, author, licence, S, lo, N, pal, cells, source } }, where source is the Blockbench project: { scale, size, packed } or, in the published file, { scale, size, file }
   atlas.linings and atlas.portals: styles of tunnels and of their mouths made in the editor, by key, see tunnel-styles.js
   atlas.streets: kinds of streets made in the editor, see street-kinds.js; atlas.spans: styles of bridges, see bridge-styles.js
   atlas.textures and materials: as above; atlas.pictures: { key: data URL }, also for pictures taken out of the projects
   objects: placed models { id, kind: 'model', model, x, z, y (null = on the ground), rot (degrees clockwise), pitch, roll, scale (see pose.js) }, and edits of map objects (see world.js),
   where `landmark:key` is a model from SITES (set: x, z, y, rot) and `fence@x,z` a piece of a fence with this middle. What this version does not understand is kept and written back. */
export function print(...parts) { let a = 2166136261, b = 5381; const add = v => { a = Math.imul(a ^ v, 16777619); b = Math.imul(b, 33) + v | 0; }; for (const p of parts) if (typeof p == 'string') for (let i = 0; i < p.length; i++) add(p.charCodeAt(i)); else p.forEach(add); return [a, b].map(v => (v >>> 0).toString(16).padStart(8, '0')).join(''); }
const pack = async bytes => toText(await through(bytes, new CompressionStream('deflate'))), unpack = text => through(Uint8Array.from(atob(text), c => c.charCodeAt(0)), new DecompressionStream('deflate')), packed = new WeakMap();
/* a picture used by several models or textures is kept once */
export function keepPicture(url) { const k = print(url); pictures.set(k, url); return k; }
const PICTURE = /^data:image\//, asProject = text => { try { return JSON.parse(text); } catch { return null; } };
export async function packProject(text) { const o = asProject(text); for (const t of o?.textures || []) if (PICTURE.test(t.source || '')) t.source = 'picture:' + keepPicture(t.source); return pack(new TextEncoder().encode(JSON.stringify(o))); }
export async function unpackProject(text) { const o = JSON.parse(new TextDecoder().decode(await unpack(text))); for (const t of o.textures || []) if (t.source?.startsWith('picture:')) t.source = pictures.get(t.source.slice(8)); return o; }
export async function picturesOf(text) { const o = JSON.parse(new TextDecoder().decode(await unpack(text))); return (o.textures || []).filter(t => t.source?.startsWith('picture:')).map(t => t.source.slice(8)); }
const inProject = new Map();
export async function encodeEdits(models, masks) {
  const cuts = {}, partial = {}, list = [], out = { models: {}, textures: {}, pictures: {}, materials: { ...materials } }; for (const [k, m] of masks) { const r = packMask(m); if (r.length) cuts[k] = r; } for (const [k, m] of gates) { const r = packMask(m); if (r.length) partial[k] = r; }
  for (const [k, { rev, cells, ...m }] of shapes) {
    if (!packed.has(cells)) packed.set(cells, await pack(cells)); out.models[k] = { ...m, cells: packed.get(cells) }; const p = m.source?.packed; if (!p) continue;
    if (!inProject.has(p)) inProject.set(p, await picturesOf(p)); for (const q of inProject.get(p)) if (pictures.has(q)) out.pictures[q] = pictures.get(q);
  }
  for (const [k, { slot, ...t }] of textures) { out.textures[k] = t; out.pictures[t.picture] = pictures.get(t.picture); }
  for (const [name, all] of [['linings', linings], ['portals', portals], ['streets', kinds], ['spans', spans]]) if (all.size) out[name] = Object.fromEntries(all);
  if (Object.values(folders).some(Boolean)) out.folders = Object.fromEntries(Object.entries(folders).filter(f => f[1])); for (const [id, { model, x, z, y, rot, ...m }] of models) list.push({ id: 'u:' + id, kind: 'model', model, x, z, y, rot, ...poseOf(m) });
  for (const k of gone.sites) list.push({ id: 'landmark:' + k, gone: true }); for (const id of gone.fences) list.push({ id: 'fence@' + fencePlace(id).join(), gone: true });
  const terrain = {}, spots = {}; for (const [k, c] of relief) { if (!packed.has(c)) { const b = chunkToBytes(c); packed.set(c, b && await pack(b)); } if (packed.get(c)) terrain[nameOf(k)] = packed.get(c); } for (const [k, c] of covers) { const r = packMask(c); if (r.length) spots[nameOf(k)] = r; }
  return { ...kept, version: FORMAT, atlas: { ...kept.atlas, ...out }, objects: [...list, ...objects.values()], cuts, ...(Object.keys(partial).length && { gates: partial }), ...(Object.keys(terrain).length && { terrain }), ...(Object.keys(spots).length && { ground: { palette: [...palette], spots } }) };
}
/* version 1: { models: [placement and shape together], cuts, removed: { landmarks, fences: numbers from fenceId() } } */
function fromFirst({ models = [], cuts, removed }) {
  const atlas = { models: {} }, objects = models.map(({ id, name, x, z, y, rot, ...shape }) => { const model = print(JSON.stringify(shape)); atlas.models[model] ||= { name, ...shape }; return { id: 'u:' + id, kind: 'model', model, x, z, y, rot }; });
  for (const k of removed?.landmarks || []) objects.push({ id: 'landmark:' + k, gone: true }); for (const n of removed?.fences || []) if (Number.isSafeInteger(n)) objects.push({ id: 'fence@' + fencePlace(n).join(), gone: true }); return { version: FORMAT, atlas, objects, cuts };
}
/* returns the message for applyEdit() and the pictures */
export async function decodeEdits(file) {
  const o = file?.version === 1 && Array.isArray(file.models) ? fromFirst(file) : file; if (o?.version > FORMAT) throw new Error('made by a newer editor'); if (o?.version !== FORMAT || !Array.isArray(o.objects)) throw new Error('not a file with map edits');
  const { version, atlas = {}, objects: all, cuts, gates: partial, terrain, ground, ...kept } = o, { models: known = {}, textures: looks = {}, pictures: images = {}, materials: walls = {}, folders: sorted = {}, linings: bodies = {}, portals: mouths = {}, streets = {}, spans: crossings = {}, ...others } = atlas, shapes = new Map(), models = [], masks = [], gates = [], sites = [], fences = [], objects = [], textures = [], materials = {}; if (Object.keys(others).length) kept.atlas = others;
  for (const [k, m] of Object.entries(known)) { const cells = await unpack(m.cells); if (cells.length != m.N[0] * m.N[1] * m.N[2] || !Number.isFinite(m.S)) throw new Error('damaged model ' + k); packed.set(cells, m.cells); shapes.set(k, { ...m, cells }); }
  for (const [k, t] of Object.entries(looks)) { if (!PICTURE.test(images[t.picture] || '') || !(t.width > 0) || !(t.px?.[0] > 0 && t.px[1] > 0) || !/^#[\da-f]{6}$/i.test(t.mean)) throw new Error('damaged texture ' + k); if (textures.length < MOST_TEXTURES) textures.push([k, t]); }
  for (const k of WALL_KINDS) if (looks[walls[k]] || builtOf(walls[k])) materials[k] = walls[k];
  for (const [all, sound] of [[bodies, soundLining], [mouths, soundEnding], [streets, soundKind], [crossings, soundSpan]]) for (const k in all) if (!sound(all[k])) throw new Error('damaged style ' + k);
  const folders = Object.fromEntries(['models', 'textures', 'tunnels', 'streets'].map(k => [k, Array.isArray(sorted[k]) ? sorted[k].filter(f => typeof f?.id == 'string' && typeof f.name == 'string' && Array.isArray(f.items)) : null]));
  for (const q of all) {
    if (typeof q.id != 'string') throw new Error('object without an id'); const landmark = landmarkOf(q.id);
    if (q.kind == 'model') { if (typeof q.model != 'string' || !shapes.has(q.model) && !SITES[landmarkOf(q.model)] || ![q.x, q.z, q.rot].every(Number.isFinite)) throw new Error('damaged model ' + q.id); models.push([q.id.replace(/^u:/, ''), { model: q.model, x: q.x, z: q.z, y: q.y ?? null, rot: q.rot, ...poseOf(q) }]); }
    else if (isCurve(q)) { checkCurve(q); objects.push(q); } else if (isBridge(q)) { checkBridge(q); objects.push(q); } else if (isJunction(q)) { checkJunction(q); if (isPaved(q)) checkPaving(q); for (const c of [...q.ways || [], ...q.own || []]) checkCurve({ ...c, kind: 'curve' }); objects.push(q); } else if (q.kind == 'tunnel') { checkTunnel(q); objects.push(modern(q)); } else if (isRule(q)) { checkRule(q); objects.push(q); } else if (isTransit(q)) { checkTransit(q); objects.push(q); } else if (isSquare(q)) { checkSquare(q); objects.push(q); } else if (q.kind == 'group') { if (![q.items, q.tiles].every(l => Array.isArray(l) && l.every(v => typeof v == 'string'))) throw new Error('damaged group ' + q.id); objects.push(q); } else if (q.gone && landmark && SITES[landmark] && !SITES[landmark].added) sites.push(landmark); else if (q.gone && q.id.startsWith('fence@')) fences.push(fenceId(...q.id.slice(6).split(',').map(Number))); else objects.push(q);
  }
  for (const k in cuts || {}) if (/^\d+_\d+$/.test(k) && k.split('_').every(n => n < 36)) masks.push([k, unpackMask(cuts[k])]); for (const k in partial || {}) if (/^\d+_\d+$/.test(k) && k.split('_').every(n => n < 36)) gates.push([k, unpackMask(partial[k], SIDE * SIDE, Uint16Array)]);
  const relief = [], covers = [], CHUNKS = 360, place = k => { if (!/^\d+_\d+$/.test(k) || k.split('_').some(n => n > CHUNKS)) throw new Error('damaged terrain ' + k); return keyOf(k); };
  for (const k in terrain || {}) { const c = chunkFromBytes(await unpack(terrain[k])); packed.set(c, terrain[k]); relief.push([place(k), c]); } const palette = (ground?.palette || []).filter(k => typeof k == 'string'); for (const k in ground?.spots || {}) covers.push([place(k), unpackMask(ground.spots[k], SPOTS * SPOTS)]);
  return { edit: { relief, covers, palette, shapes: [...shapes], models, masks, gates, gone: { sites, fences }, objects, kept, textures, materials, folders, linings: Object.entries(bodies), portals: Object.entries(mouths), streets: Object.entries(streets), spans: Object.entries(crossings) }, pictures: Object.entries(images) };
}
