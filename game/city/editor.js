import * as THREE from 'three';
import { createViewer } from './viewer.js';
import { createHighlight } from './highlight.js';
import { hits, polyIn } from './solids.js';
import { parse, loadTextures, voxelize } from './bbmodel.js';
import { SITES, isBridge } from './landmarks.js';
import { readBase } from './world.js';
import { SIZE } from './wall-textures.js';
import { gone, fencePlace, CELL, WALLS, THINGS, DEEPEST, SIDE, models, masks, objects, shapes, textures, pictures, materials, MOST_TEXTURES, tileKey, siteOf, landmarkOf, keepPicture, packProject, unpackProject, packMask, unpackMask, encodeEdits, decodeEdits } from './edits.js';

const $ = id => document.getElementById(id), canvas = $('c'), R = 9000, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { abs, floor, ceil, min, max, hypot, cos, sin, PI, round } = Math;
let noteTimer = 0; const note = (text, stay = false) => { $('note').textContent = text; clearTimeout(noteTimer); if (!stay) noteTimer = setTimeout(() => { $('note').textContent = ''; }, 6000); };

/* the unfinished work: { file: contents of edits.json }; drafts from before the atlas also have sources: [[id of a placed model, { text, scale, size }]] */
const draft = (() => {
  const db = new Promise((ok, no) => { const q = indexedDB.open('poznan-map-editor', 1); q.onupgradeneeded = () => q.result.createObjectStore('draft'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); db.catch(() => { });
  const run = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const q = f(d.transaction('draft', mode).objectStore('draft')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
  return { read: () => run('readonly', s => s.get('now')).catch(() => null), write: v => run('readwrite', s => s.put(v, 'now')), clear: () => run('readwrite', s => s.delete('now')) };
})();
const saved = await draft.read();
const view = createViewer({ canvas, traffic: false, stencil: true, edits: saved?.file || null }), { map, cam, free, scene } = view, { city } = map; view.setTime(1); if (saved) note('Wczytano Twoje niedokończone zmiany.');

let tool = 'move', picked = null, stroke = null, looking = null, carried = null, chosen = null, shelf = 'models', facing = 0; const undo = [];

/* ---- history and saving ---- */
let saveTimer = 0; function changed() { $('undo').disabled = !undo.length; clearTimeout(saveTimer); saveTimer = setTimeout(store, 700); }
async function store() { try { await draft.write({ file: await encodeEdits(models, masks), }); } catch (e) { note('Nie udało się zapisać zmian w przeglądarce: ' + e.message + '. Pobierz plik.', true); } }
const remember = () => { undo.push({ models: new Map(models), shapes: new Map(shapes), textures: new Map(textures), materials: { ...materials }, objects: [...objects.values()], masks: [], sites: gone.sites, fences: gone.fences }); if (undo.length > 40) undo.shift(); };
/* the numbers given by edits.js do not count as a difference */
const same = (a, b) => a == b || !!a && !!b && [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => k == 'rev' || k == 'slot' || a[k] === b[k]), differing = (now, then) => [...new Set([...now.keys(), ...then.keys()])].filter(k => !same(now.get(k), then.get(k)));
function stepBack() {
  const s = undo.pop(); if (!s) return; const looks = differing(textures, s.textures), shaped = differing(shapes, s.shapes), placed = differing(models, s.models); for (const id of placed) if (!s.models.has(id)) city.removeModel(id); for (const k of shaped) city.setShape(k, s.shapes.get(k) || null); for (const id of placed) if (s.models.has(id)) city.addModel(id, s.models.get(id));
  if (looks.length || !same(materials, s.materials)) city.setTextures(looks.map(k => [k, s.textures.get(k) || null]), s.materials); if (s.objects.length != objects.size || s.objects.some(q => objects.get(q.id) != q)) city.setObjects(s.objects); if (s.sites != gone.sites || s.fences != gone.fences) city.setGone(s);
  for (const [k, runs] of s.masks) runs ? masks.set(k, unpackMask(runs)) : masks.set(k, new Uint8Array(SIDE * SIDE)); if (s.masks.length) city.applyCuts(areaOf(s.masks.map(q => q[0])), s.masks.map(q => q[0])); if (!models.has(picked)) picked = null; if (chosen && !entryOf(chosen)) chosen = null; refreshAtlas(); refreshPanel(); changed();
}
const areaOf = keys => { const r = [1e9, 1e9, -1e9, -1e9]; for (const k of keys) { const [i, j] = k.split('_').map(q => q * 500 - R); r[0] = min(r[0], i); r[1] = min(r[1], j); r[2] = max(r[2], i + 500); r[3] = max(r[3], j + 500); } return r; };

/* ---- cut-outs ---- */
/* f(old value, x, z) → new value, for cells with centres in the area; before(key) is called once ahead of the first change of a tile */
function paint(area, f, before) {
  const [x0, z0, x1, z1] = area.map(v => (v + R) / CELL), last = R * 2 / CELL - 1; let n = 0;
  for (let v = max(0, floor(z0)); v <= min(last, z1); v++) for (let u = max(0, floor(x0)); u <= min(last, x1); u++) { const k = tileKey(floor(u / SIDE), floor(v / SIDE)), i = (v % SIDE) * SIDE + u % SIDE, m = masks.get(k), old = m ? m[i] : 0, q = f(old, (u + .5) * CELL - R, (v + .5) * CELL - R); if (q === old) continue; before(k); (m || masks.set(k, new Uint8Array(SIDE * SIDE)).get(k))[i] = q; n++; } return n;
}
const layers = (walls, things, deep) => { const bits = (walls ? WALLS : 0) | (things ? THINGS : 0), d = min(DEEPEST, max(0, deep)) / CELL; return old => old & 3 | bits | max(old >> 2, round(d)) << 2; };
const brushValue = () => tool == 'mend' ? () => 0 : layers($('walls').checked, $('things').checked, $('earth').checked ? +$('depth').value || 0 : 0);
class Edit { // one step of the history
  constructor() { this.open = false; this.keys = []; this.area = [1e9, 1e9, -1e9, -1e9]; }
  paint(area, f) { const n = paint(area, f, k => { if (this.keys.includes(k)) return; this.begin(); undo.at(-1).masks.push([k, masks.has(k) ? packMask(masks.get(k)) : null]); this.keys.push(k); }); if (n) { const a = this.area; this.area = [min(a[0], area[0]), min(a[1], area[1]), max(a[2], area[2]), max(a[3], area[3])]; } return n; }
  begin() { if (!this.open) { this.open = true; remember(); } }
  setGone(next) { this.begin(); city.setGone({ ...gone, ...next }); }
  done() { if (!this.open) return; if (this.keys.length) city.applyCuts(this.area, this.keys); changed(); }
}
/* landmarks and fences are not in the masks, the brush brings back those it touches */
function restore(x, z, r) { const sites = [...gone.sites].filter(k => hypot(SITES[k].x - x, SITES[k].z - z) > r + SITES[k].r / 2), fences = [...gone.fences].filter(id => { const [u, v] = fencePlace(id); return hypot(u - x, v - z) > r + 1; }); if (sites.length < gone.sites.size || fences.length < gone.fences.size) stroke.edit.setGone({ sites, fences }); }
function dab(x, z) { const r = +$('size').value / 2; if (tool == 'mend') restore(x, z, r); const a = [x - r, z - r, x + r, z + r], f = brushValue(); return stroke.edit.paint(a, (old, u, v) => hypot(u - x, v - z) <= r ? f(old) : old) ? a : null; }
function brushTo(p) { const { at } = stroke, d = hypot(p.x - at.x, p.z - at.z), n = max(1, ceil(d / max(.5, $('size').value / 4))), all = [1e9, 1e9, -1e9, -1e9]; let any = false; for (let i = 1; i <= n; i++) { const a = dab(at.x + (p.x - at.x) * i / n, at.z + (p.z - at.z) * i / n); if (a) { any = true; for (let k = 0; k < 4; k++) all[k] = k < 2 ? min(all[k], a[k]) : max(all[k], a[k]); } } stroke.at = p; if (any) stroke.show = stroke.show ? stroke.show.map((v, k) => k < 2 ? min(v, all[k]) : max(v, all[k])) : all; }
const houseAt = p => { const K = city.scale; return city.near(p.x * K, p.z * K).find(q => q.rings && polyIn(q, p.x * K, p.z * K)); };
function cutHouse(b) {
  const K = city.scale;
  /* half a metre more takes the window sills and cornices too */
  const e = new Edit(), near = (x, z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (polyIn(b, (x + i * CELL) * K, (z + j * CELL) * K)) return true; return false; }; e.paint([b.x0 / K - 1, b.z0 / K - 1, b.x1 / K + 1, b.z1 / K + 1], (old, x, z) => near(x, z) ? old | WALLS : old); e.done();
}
const THING_NAMES = { t: 'drzewo', o: 'latarnia', s: 'sygnalizator', u: 'przystanek', c: 'auto', b: 'ławka', k: 'kosz', l: 'słupek', x: 'słup trakcyjny', f: 'odcinek płotu' };
/* what the remove tool would take: { type: thing | model | site | house, name, … }, or { type: 'fixed' } */
function targetAt(way) {
  const K = city.scale, hit = view.trace(way), q = city.pick(cam.position, way, hit ? hit.distanceTo(cam.position) + .6 * K : 300 * K); if (q) return { type: 'thing', name: THING_NAMES[q.kind] || 'drobiazg', ...q }; if (!hit) return null;
  const l = city.near(hit.x, hit.z).find(b => b.vx && hits(b, hit.x, hit.y, hit.z, 0, city.lm))?.vx; if (l) return l.s.added ? { type: 'model', name: 'model „' + l.s.n + '”', l, id: l.s.added } : isBridge(l.k) ? { type: 'fixed' } : { type: 'site', name: l.s.n, l };
  const b = houseAt(metres(hit)); return b ? { type: 'house', name: 'budynek', b } : { type: 'fixed' };
}
function removeTarget(q) {
  if (!q || q.type == 'fixed') return note('Tu nie ma nic do usunięcia. Mostów i torów nie da się jeszcze usuwać, a ulice i trawniki są namalowane na ziemi.'); if (q.type == 'model') return removeModel(q.id); if (q.type == 'house') return cutHouse(q.b);
  const e = new Edit(); if (q.type == 'site') e.setGone({ sites: [...gone.sites, q.l.k] }); else { if (q.kind == 'f') e.setGone({ fences: [...gone.fences, q.id] }); else e.paint([q.x, q.z, q.x, q.z], old => old | THINGS); city.conceal(q); } e.done();
}
function cutUnder(id) {
  const p = models.get(id), l = city.lm.L[siteOf(id)]; if (!l?.ready) return note('Model jeszcze się wczytuje.'); const m = { ...p, S: l.S, lo: l.lo, N: l.N, cells: l.shape ? l.shape.o.cells : l.cells }, a = m.rot * PI / 180, [c, s] = [cos(a), sin(a)], [X, Y, Z] = m.N, low = new Int16Array(X * Z).fill(-1); for (let z = 0; z < Z; z++) for (let y = Y - 1; y >= 0; y--) for (let x = 0; x < X; x++) if (m.cells[(z * Y + y) * X + x]) low[z * X + x] = y;
  /* the ground stays up to the walls of the model, so that no gap shows around it */
  const reach = hypot(X, Z) * m.S, e = new Edit(), K = city.scale, lowest = (x, z) => { let y = 1e9, all = true; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const p = x + i * CELL * .75 - m.x, q = z + j * CELL * .75 - m.z, u = floor((p * c + q * s) / m.S - m.lo[0]), v = floor((q * c - p * s) / m.S - m.lo[2]); if (u >= 0 && v >= 0 && u < X && v < Z && low[v * X + u] >= 0) y = min(y, (low[v * X + u] + m.lo[1]) * m.S); else all = false; } return [y, all]; };
  const n = e.paint([m.x - reach, m.z - reach, m.x + reach, m.z + reach], (old, x, z) => { const [y, all] = lowest(x, z); if (y > 1e8) return old; const deep = city.ground(x * K, z * K) / K - (l.gy + y); return layers(true, true, all && deep > .3 ? ceil(deep / CELL - .01) * CELL : 0)(old); }); e.done(); note(n ? 'Wycięto to, co kolidowało z modelem.' : 'Pod tym modelem wszystko jest już wycięte.');
}

/* ---- models ---- */
const WRONG = { compressed: 'Ten plik jest skompresowany. Zapisz projekt w Blockbench jeszcze raz bez kompresji.', 'not a model': 'To nie jest projekt Blockbench (.bbmodel).', empty: 'W tym modelu nie ma widocznych części.' };
async function shapeOf(text, { scale, size }) { const model = parse(text), pictures = await loadTextures(model), v = voxelize(model, pictures, { size, scale }), missing = (model.textures || []).length - pictures.filter(Boolean).length; return { shape: { S: v.S, lo: v.lo, N: v.N, pal: v.pal, cells: v.cells }, warn: [missing && `Bez tekstur: ${missing}. Zapisz projekt z osadzonymi teksturami.`, v.skipped && `Pominięte elementy innego rodzaju niż bryły i siatki: ${v.skipped}.`, v.S > size + 1e-6 && `Model jest duży, więc kostka ma ${round(v.S * 100)} cm.`].filter(Boolean).join(' ') }; }
async function attempt(f) { try { return await f(); } catch (e) { note(WRONG[e.message] || 'Nie udało się wczytać: ' + e.message, true); return null; } }
const ahead = () => { const p = view.trace(cam.getWorldDirection(V())), K = city.scale; return p || cam.position.clone().addScaledVector(cam.getWorldDirection(V()), 60 * K); };
const newKey = () => [...crypto.getRandomValues(new Uint8Array(4))].map(v => v.toString(16).padStart(2, '0')).join(''), entryOf = ({ type, key }) => type == 'textures' ? textures.get(key) : type == 'models' ? shapes.get(key) : SITES[key], modelOf = ({ type, key }) => type == 'models' ? key : type == 'landmarks' ? 'landmark:' + key : null, copiesOf = model => [...models].filter(([, m]) => m.model == model).map(q => q[0]);
/* key: replaces this model everywhere it stands. Otherwise the model comes to the atlas, unless it is there already, and one copy to the map; returns the id of the copy */
async function importModel(text, name, key = null) {
  const old = shapes.get(key), source = { scale: old?.source?.scale || 1, size: old?.source?.size || .2 }, r = await attempt(async () => { const q = await shapeOf(text, source); source.packed = await packProject(text); return q; }); if (!r) return null; remember();
  if (old) { city.setShape(key, { ...old, ...r.shape, source }); choose({ type: 'models', key }); changed(); note(r.warn || 'Podmieniono model we wszystkich miejscach.'); return key; }
  key = [...shapes].find(([, s]) => s.source?.packed == source.packed)?.[0]; const known = !!key; if (!known) city.setShape(key = newKey(), { name, author: '', licence: '', ...r.shape, source }); choose({ type: 'models', key }); const p = ahead(), id = put(key, p.x / city.scale, p.z / city.scale); setTool('move'); changed(); note(r.warn || (known ? 'Ten model był już w atlasie, więc na mapę trafiła jego kopia.' : 'Model jest w atlasie, a jego kopia na mapie. Złap ją myszą i przesuń.')); return id;
}
function put(model, x, z) { const id = newKey(); city.addModel(id, { model, x: +x.toFixed(2), z: +z.toFixed(2), y: null, rot: facing }); pick(id); return id; }
function place(x, z) { const model = chosen && modelOf(chosen); if (!model) { note('Najpierw wybierz model w atlasie.'); return null; } remember(); const id = put(model, x, z); refreshAtlas(); changed(); return id; }
async function projectOf({ source }) { if (!source.packed) { const f = await (await fetch(new URL('data/' + source.file, import.meta.url))).json(); for (const [k, url] of Object.entries(f.pictures || {})) pictures.set(k, url); source.packed = f.packed; delete source.file; } return JSON.stringify(await unpackProject(source.packed)); }
async function reshape(key, change) { const old = shapes.get(key), source = { ...old.source, ...change }, r = await attempt(async () => shapeOf(await projectOf({ source }), source)); if (!r) return refreshEntry(); remember(); city.setShape(key, { ...old, ...r.shape, source }); refreshAtlas(); changed(); if (r.warn) note(r.warn); }
function move(id, change, step = true) { if (step) remember(); city.addModel(id, { ...models.get(id), ...change }); if (change.rot != null) facing = change.rot; refreshPanel(); changed(); }
function removeModel(id) { remember(); city.removeModel(id); if (picked == id) picked = null; refreshAtlas(); refreshPanel(); changed(); }

/* ---- textures ---- */
/* the picture is redrawn, which also drops the camera and place data that photos carry */
async function pictureOf(blob) {
  const bmp = await createImageBitmap(blob), k = min(1, SIZE / max(bmp.width, bmp.height)), w = max(1, round(bmp.width * k)), h = max(1, round(bmp.height * k)), c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close();
  const d = g.getImageData(0, 0, w, h).data, sum = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4] += d[i]; const out = new Uint8Array(await (await c.convertToBlob(k < 1 ? { type: 'image/jpeg', quality: .9 } : { type: 'image/png' })).arrayBuffer()); let s = ''; for (const b of out) s += String.fromCharCode(b);
  return { picture: keepPicture(`data:image/${k < 1 ? 'jpeg' : 'png'};base64,` + btoa(s)), px: [w, h], mean: '#' + sum.map(v => round(v / w / h).toString(16).padStart(2, '0')).join('') };
}
async function importTexture(blob, name, key = null, more = {}) {
  if (!key && textures.size >= MOST_TEXTURES) { note(`W atlasie mieści się najwyżej ${MOST_TEXTURES} tekstur.`); return null; } let p; try { p = await pictureOf(blob); } catch { note('Nie udało się odczytać tego obrazu. Użyj pliku PNG, JPG albo WebP.', true); return null; } remember(); const old = textures.get(key); key ??= newKey();
  city.setTextures([[key, { name, author: '', licence: '', width: 6, rough: .85, glow: 0, tint: false, ...old, ...p, ...more }]]); choose({ type: 'textures', key }); changed(); note(old ? 'Podmieniono teksturę we wszystkich miejscach.' : 'Tekstura jest w atlasie. Wybierz, co ma zastąpić, albo nałóż ją na budynek.'); return key;
}
function setTexture(key, change) { remember(); city.setTextures([[key, { ...textures.get(key), ...change }]]); refreshAtlas(); changed(); }
function setMaterial(kind, key) { remember(); const next = { ...materials }; if (key) next[kind] = key; else delete next[kind]; city.setTextures([], next); refreshEntry(); changed(); }
const withTexture = (q, key) => { const { texture, ...set } = q.set || {}, { texture: _, ...was } = q.was || {}; return key ? { ...q, set: { ...set, texture: key }, was: { ...was, texture: null } } : Object.keys(set).length ? { ...q, set, was } : null; };
/* the object of the map behind a building found on it */
const bases = new Map(); async function sourceOf(b) {
  const home = tileKey(b.t.i, b.t.j), K = city.scale, x = b.rings[0][0] / K, z = b.rings[0][1] / K; if (!bases.has(home)) bases.set(home, fetch(new URL(`data/base/${home}.json`, import.meta.url)).then(r => r.json()).then(readBase)); let best = null, near = .3; for (const q of (await bases.get(home)).rows.b) { const d = hypot(q.outline[0][0] - x, q.outline[0][1] - z) + abs(q.height - (b.y1 - b.gd) / K) * 1e-3; if (d < near) { near = d; best = q; } } return best && { id: best.id, home };
}
async function dress(b, key) {
  const q = await sourceOf(b).catch(() => null); if (!q) return note('Tego budynku nie da się teraz zmienić.'); const old = objects.get(q.id), next = withTexture(old || q, key); if (!old && !next) return note('Ten budynek nie ma własnej tekstury.'); remember(); city.setObjects([...[...objects.values()].filter(o => o.id != q.id), ...(next ? [next] : [])]); refreshEntry(); changed();
}
function discard() {
  const { type, key } = chosen; if (type == 'landmarks') return; remember(); if (type == 'models') { for (const id of copiesOf(key)) city.removeModel(id); city.setShape(key, null); if (!models.has(picked)) picked = null; }
  else { const next = Object.fromEntries(Object.entries(materials).filter(q => q[1] != key)), list = [...objects.values()].map(q => q.set?.texture == key ? withTexture(q, null) : q).filter(Boolean); if (list.length != objects.size || list.some(q => objects.get(q.id) != q)) city.setObjects(list); city.setTextures([[key, null]], next); }
  chosen = null; refreshAtlas(); refreshPanel(); changed();
}

/* ---- pictures of the models ---- */
const thumbs = new Map(), asked = new Map(), painter = new Worker(new URL('./atlas-worker.js', import.meta.url), { type: 'module' }); painter.onmessage = ({ data: { id, blob } }) => { const k = asked.get(id); asked.delete(id); if (!blob) return; thumbs.set(k, URL.createObjectURL(blob)); for (const i of document.querySelectorAll('#atlas img')) if (i.of == k) i.src = thumbs.get(k); };
let asks = 0; function thumbOf(type, key) {
  if (type == 'textures') return pictures.get(textures.get(key).picture); const k = type == 'models' ? shapes.get(key).cells : key; if (thumbs.has(k) || [...asked.values()].includes(k)) return thumbs.get(k); asked.set(++asks, k); if (type == 'models') { const { source, ...shape } = shapes.get(key); painter.postMessage({ id: asks, shape }); } else painter.postMessage({ id: asks, landmark: key });
}

/* ---- panel ---- */
const kinds = [...document.querySelectorAll('[name=tool]')]; function setTool(t) { tool = t; for (const q of kinds) q.checked = q.value == t; $('brush').hidden = t != 'cut' && t != 'mend'; $('layers').hidden = t != 'cut'; $('target').hidden = t != 'remove' && t != 'place' && t != 'dress'; $('bareRow').hidden = t != 'dress'; if (t == 'place' && shelf == 'textures') openShelf('models'); if (t == 'dress' && shelf != 'textures') openShelf('textures'); }
function pick(id) { picked = id; const model = models.get(id)?.model; if (model) { facing = models.get(id).rot; choose(landmarkOf(model) ? { type: 'landmarks', key: landmarkOf(model) } : { type: 'models', key: model }); } refreshPanel(); }
function choose(q) { chosen = q; if (q) shelf = q.type; refreshAtlas(); }
function openShelf(type) { shelf = type; if (chosen?.type != type) chosen = null; refreshAtlas(); }
const SITE_KEYS = Object.keys(SITES).filter(k => !isBridge(k) && !SITES[k].added), EMPTY = { models: 'Wczytany model zostaje w atlasie i można go ustawiać wiele razy.', textures: 'Wczytany obraz może zastąpić ściany w całym mieście albo na wybranym budynku.' };
function refreshAtlas() {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.tab == shelf); $('addModel').hidden = shelf != 'models'; $('addTexture').hidden = shelf != 'textures'; const keys = shelf == 'landmarks' ? SITE_KEYS : [...(shelf == 'models' ? shapes : textures).keys()], { scrollTop } = $('atlas'); $('empty').textContent = keys.length ? '' : EMPTY[shelf];
  $('atlas').replaceChildren(...keys.map(key => { const li = document.createElement('li'), b = document.createElement('button'), i = document.createElement('img'), q = entryOf({ type: shelf, key }); i.alt = ''; i.of = shelf == 'models' ? q.cells : key; const src = thumbOf(shelf, key); if (src) i.src = src; b.append(i, shelf == 'landmarks' ? q.n : q.name); b.setAttribute('aria-pressed', chosen?.key == key); b.onclick = () => { choose({ type: shelf, key }); if (tool == 'move') picked = null; refreshPanel(); }; li.append(b); return li; })); $('atlas').scrollTop = scrollTop; refreshEntry();
}
const KINDS = { plaster: 'tynk', panel: 'wielka płyta', brick: 'cegła', glass: 'szkło', metal: 'blacha', smooth: 'gładkie ściany' }, comma = v => String(v).replace('.', ','), set = (k, v) => { if (document.activeElement != $(k)) $(k).value = v; };
$('kinds').append(...Object.entries(KINDS).map(([kind, name]) => { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.name = kind; i.onchange = () => { setMaterial(kind, i.checked ? chosen.key : null); i.blur(); }; l.append(i, ' ' + name); return l; }));
function refreshEntry() {
  const q = chosen && entryOf(chosen); $('entry').hidden = !q; if (!q) return; const { type, key } = chosen, n = type == 'textures' ? [...objects.values()].filter(o => o.set?.texture == key).length : copiesOf(modelOf(chosen)).length; $('about').hidden = type == 'landmarks'; $('shape').hidden = type != 'models' || !q.source; $('look').hidden = type != 'textures'; $('replace').hidden = $('discard').hidden = type == 'landmarks'; $('find').disabled = !n; $('use').textContent = type == 'textures' ? 'Nałóż na budynek' : 'Ustaw na mapie';
  if (type != 'landmarks') for (const k of ['name', 'author', 'licence']) set(k, q[k] || ''); if (type == 'models') { if (q.source) { set('scale', q.source.scale); set('voxel', round(q.source.size * 100)); } $('info').textContent = `${q.N.map((n, i) => comma(((n - 2) * q.S).toFixed(1))).map((v, i, a) => a[[0, 2, 1][i]]).join(' × ')} m (szerokość × długość × wysokość), kolory: ${q.pal.length}. Na mapie: ${n}.`; }
  else if (type == 'textures') { set('width', q.width); set('rough', q.rough); set('glow', q.glow); $('tint').checked = q.tint; for (const i of $('kinds').querySelectorAll('input')) i.checked = materials[i.name] == key; $('info').textContent = `${q.px.join(' × ')} px, piksel ma ${comma((q.width / q.px[0] * 100).toFixed(1))} cm. Pojedyncze budynki: ${n}.`; } else $('info').textContent = `Kształt tego zabytku pochodzi z kodu mapy. Ustawione kopie: ${n}.`;
}
function refreshPanel() { const m = models.get(picked); $('model').hidden = !m; if (!m) return; set('rot', m.rot); set('rotRange', m.rot); $('onGround').checked = m.y == null; $('yRow').hidden = m.y == null; set('y', m.y ?? 0); }
for (const q of kinds) q.onchange = () => { setTool(q.value); q.blur(); }; for (const k of ['walls', 'things', 'earth']) $(k).addEventListener('change', () => { $('depthRow').hidden = !$('earth').checked; $(k).blur(); });
const sizeText = () => { $('sizeText').value = String($('size').value).replace('.', ',') + ' m'; }; $('size').oninput = sizeText; $('size').onchange = () => $('size').blur(); sizeText();
let give = null; const ask = (accept, f) => { give = f; $('file').accept = accept; $('file').value = ''; $('file').click(); }; $('file').onchange = async () => { const f = $('file').files[0]; if (f) give(f, f.name.replace(/\.[^.]+$/, '')); };
const PICTURES = '.png,.jpg,.jpeg,.webp', example = async name => (await fetch(new URL('./examples/' + name, import.meta.url))).blob(); for (const b of $('tabs').children) b.onclick = () => openShelf(b.dataset.tab);
$('load').onclick = () => ask('.bbmodel', async (f, name) => importModel(await f.text(), name)); $('sample').onclick = async () => importModel(await (await example('kiosk.bbmodel')).text(), 'Kiosk (przykład)');
$('loadPicture').onclick = () => ask(PICTURES, (f, name) => importTexture(f, name)); $('samplePicture').onclick = async () => importTexture(await example('wall.png'), 'Klinkier (przykład)', null, { width: 12.8, licence: 'CC0', author: 'Claude' });
$('replace').onclick = () => { const { type, key } = chosen; type == 'models' ? ask('.bbmodel', async f => importModel(await f.text(), '', key)) : ask(PICTURES, f => importTexture(f, '', key)); }; $('discard').onclick = discard; $('use').onclick = () => { setTool(chosen.type == 'textures' ? 'dress' : 'place'); $('bare').checked = false; };
for (const k of ['name', 'author', 'licence']) $(k).onchange = e => { const v = e.target.value.trim(), { type, key } = chosen, change = { [k]: v || (k == 'name' ? 'Bez nazwy' : '') }; if (type == 'textures') return setTexture(key, change); remember(); city.setShape(key, { ...shapes.get(key), ...change }); refreshAtlas(); changed(); };
$('width').onchange = e => setTexture(chosen.key, { width: min(200, max(.2, +e.target.value || 6)) }); for (const k of ['rough', 'glow']) $(k).onchange = e => { setTexture(chosen.key, { [k]: +e.target.value }); e.target.blur(); }; $('tint').onchange = e => { setTexture(chosen.key, { tint: e.target.checked }); e.target.blur(); };
const turned = v => ((round(v) % 360) + 360) % 360; $('rot').onchange = e => move(picked, { rot: turned(+e.target.value) }); let turning = false; $('rotRange').oninput = e => { move(picked, { rot: +e.target.value }, !turning); turning = true; }; $('rotRange').onchange = e => { turning = false; e.target.blur(); };
$('onGround').onchange = e => { const l = city.lm.L[siteOf(picked)]; move(picked, { y: e.target.checked ? null : round((l?.gy || 0) * 4) / 4 }); e.target.blur(); }; $('y').onchange = e => move(picked, { y: +e.target.value || 0 }); $('scale').onchange = e => reshape(chosen.key, { scale: min(50, max(.05, +e.target.value || 1)) }); $('voxel').onchange = e => reshape(chosen.key, { size: min(100, max(5, +e.target.value || 20)) / 100 });
$('under').onclick = () => cutUnder(picked); $('remove').onclick = () => removeModel(picked); let shown = 0; $('find').onclick = () => {
  if (chosen.type == 'textures') { const list = [...objects.values()].filter(o => o.set?.texture == chosen.key), q = list[shown++ % list.length]; return bases.get(q.home) || !q.home ? look(q) : (bases.set(q.home, fetch(new URL(`data/base/${q.home}.json`, import.meta.url)).then(r => r.json()).then(readBase)), look(q)); }
  const list = copiesOf(modelOf(chosen)), id = list[shown++ % list.length], m = models.get(id), l = city.lm.L[siteOf(id)], d = max(12, l ? hypot(...l.N) * l.S * 1.1 : 60); pick(id); free.goTo({ x: m.x, y: (l?.gy ?? m.y ?? 20) + d * .6, z: m.z + d, heading: 0, pitch: -28 }); };
async function look(q) { const b = (await bases.get(q.home))?.rows.b.find(b => b.id == q.id); if (b) free.goTo({ x: b.outline[0][0], y: b.sits[0] + b.height + 25, z: b.outline[0][1] + 45, heading: 0, pitch: -30 }); }
$('undo').onclick = stepBack; $('demo').onclick = async e => { e.preventDefault(); location.href = 'index.html#' + free.place(); };
$('save').onclick = async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await encodeEdits(models, masks))], { type: 'application/json' })); a.download = 'edits.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); };
/* a page loaded anew is the simplest way to show another set of changes */
const reopen = () => { clearTimeout(saveTimer); history.replaceState(null, '', '#' + free.place()); location.reload(); };
$('open').onclick = () => ask('.json', async f => { try { const file = JSON.parse(await f.text()); await decodeEdits(file); if ((models.size || shapes.size || textures.size || masks.size || gone.sites.size || gone.fences.size || objects.size) && !confirm('Plik zastąpi zmiany, które masz teraz w edytorze.')) return; await draft.write({ file }); reopen(); } catch { note('To nie jest plik ze zmianami mapy.', true); } });
$('reset').onclick = async () => { if (!confirm('Wrócić do opublikowanej mapy? Twoje niezapisane do pliku zmiany znikną.')) return; await draft.clear(); reopen(); };

/* ---- pointer ---- */
const ray = new THREE.Raycaster(), wayOf = e => { ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); return ray.ray.direction; };
const metres = p => { const K = city.scale; return { x: p.x / K, z: p.z / K, y: p.y }; }, onPlane = (e, y) => { const d = wayOf(e), t = (y - cam.position.y) / d.y; return t > 0 && t < 3000 ? metres(cam.position.clone().addScaledVector(d, t)) : null; };
const under = p => city.near(p.x, p.z).find(b => b.vx?.s.added && hits(b, p.x, p.y, p.z, 0, city.lm))?.vx.s.added || null;
canvas.oncontextmenu = e => e.preventDefault();
canvas.onpointerdown = e => {
  document.activeElement?.blur(); canvas.setPointerCapture(e.pointerId); if (e.button) { looking = [e.clientX, e.clientY]; return; } if (tool == 'remove') return removeTarget(targetAt(wayOf(e).clone())); const p = view.trace(wayOf(e)); if (!p) { looking = [e.clientX, e.clientY]; return; } const q = metres(p);
  if (tool == 'place') return place(q.x, q.z); if (tool == 'dress') { const b = houseAt(q); if (!b) return note('Kliknij budynek.'); if ($('bare').checked) return dress(b, null); return chosen?.type == 'textures' ? dress(b, chosen.key) : note('Najpierw wybierz teksturę w atlasie.'); }
  if (tool == 'move') { const id = under(p); pick(id); if (!id) { looking = [e.clientX, e.clientY]; return; } const m = models.get(id); carried = { id, y: p.y, dx: m.x - q.x, dz: m.z - q.z, moved: false }; }
  else { stroke = { edit: new Edit(), y: p.y, at: q, show: null }; brushTo(q); }
};
canvas.onpointermove = e => {
  if (looking) { free.look(e.clientX - looking[0], e.clientY - looking[1]); looking = [e.clientX, e.clientY]; return; } hover = e;
  /* the plane of the first touch: what is under the pointer changes while it is being cut away */
  if (stroke) { const p = onPlane(e, stroke.y); if (p) brushTo(p); } else if (carried) { const p = onPlane(e, carried.y); if (!p) return; move(carried.id, { x: +(p.x + carried.dx).toFixed(2), z: +(p.z + carried.dz).toFixed(2) }, !carried.moved); carried.moved = true; }
};
canvas.onpointerup = canvas.onpointercancel = () => { if (stroke) { const s = stroke; stroke = null; s.edit.done(); } looking = carried = null; };
addEventListener('keydown', e => {
  if (view.typing(e) && e.target.type != 'range') return; if ((e.ctrlKey || e.metaKey) && e.code == 'KeyZ') { e.preventDefault(); if (!stroke && !carried) stepBack(); return; } if (e.ctrlKey || e.metaKey) return;
  const n = 'Digit1 Digit2 Digit3 Digit4 Digit5 Digit6'.split(' ').indexOf(e.code); if (n >= 0) setTool(kinds[n].value); if (e.code == 'Delete' && picked) removeModel(picked); if (e.code == 'KeyR' && tool == 'place') facing = turned(facing + 15); else if (e.code == 'KeyR' && picked) move(picked, { rot: turned(models.get(picked).rot + 15) }); if (e.code == 'BracketLeft' || e.code == 'BracketRight') { $('size').value = +$('size').value * (e.code == 'BracketLeft' ? .8 : 1.25); sizeText(); }
});

/* ---- marks in the scene ---- */
const CUT = '#ff1f8f', MEND = '#19d3ff', ABOVE = 120; // metres the highlight reaches above the pointer
let hover = null; const glow = createHighlight(scene), frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffc36b, depthTest: false, transparent: true, fog: false })); frame.renderOrder = 9; frame.frustumCulled = false; frame.visible = false; scene.add(frame); canvas.onpointerleave = () => { hover = null; };
const boxOf = l => new THREE.Box3(V(...l.lo), V(...l.lo.map((v, i) => v + l.N[i]))).applyMatrix4(new THREE.Matrix4().makeScale(l.S, l.S, l.S)), CUBE = new THREE.BoxGeometry(1, 1, 1); CUBE.computeBoundingBox();
function show(q) {
  const K = city.scale; if (q.type == 'house') return glow.building(q.b, q.b.y0 - K, q.b.y1 + ABOVE * K, CUT, cam, K); if (q.l) { const parts = q.l.shape ? [[q.l.shape.pools[0].geometry, q.l.g.matrixWorld]] : []; q.l.g.traverseVisible(o => { if (o.isMesh) parts.push([o.geometry, o.matrixWorld]); }); return glow.thing(parts, boxOf(q.l), q.l.g.matrixWorld, CUT, cam); }
  if (q.kind == 'f') { const { b } = q, m = new THREE.Matrix4().makeRotationY(Math.atan2(b.s, b.c)).scale(V(b.hx * 2 + .1, b.y1 - b.y0, b.hz * 2)).setPosition(b.x, (b.y0 + b.y1) / 2, b.z); return glow.thing([[CUBE, m]], CUBE.boundingBox, m, CUT, cam); }
  glow.thing([[q.geometry, q.matrix]], q.geometry.boundingBox, q.matrix, CUT, cam);
}
const say = s => { if ($('target').textContent != s) $('target').textContent = s; }, tell = q => { const s = q && q.name ? 'Pod kursorem: ' + q.name + '.' : 'Wskaż budynek, drzewo, drobiazg, płot albo zabytek. Drobiazgi widać z bliska.'; say(s); };
function aimed() {
  if (tool == 'dress') { const p = hover && !looking && view.trace(wayOf(hover)), b = p && houseAt(metres(p)); say(chosen?.type == 'textures' ? `Kliknij budynek, żeby nałożyć „${textures.get(chosen.key).name}”.` : 'Wybierz teksturę w atlasie i kliknij budynek.'); if (!b) return false; glow.building(b, b.y0 - city.scale, b.y1 + 2 * city.scale, MEND, cam, city.scale, .25); return true; }
  if (tool == 'place') { const q = chosen && modelOf(chosen) && entryOf(chosen), p = q && hover && !looking && view.trace(wayOf(hover)); say(q ? `Kliknij miejsce dla „${q.name || q.n}”. R obraca następny o 15°.` : 'Wybierz model w atlasie i kliknij miejsce na mapie.'); if (!p) return false; const K = city.scale, r = max(1, q.N ? max(q.N[0], q.N[2]) * q.S / 2 : q.r) * K, loop = []; for (let i = 0; i < 48; i++) { const x = p.x + cos(i * PI / 24) * r, z = p.z + sin(i * PI / 24) * r; loop.push(x, city.H(x, z) + .15, z); } glow.disc(p.x, p.z, r, p.y - 2 * K, p.y + 2 * K, loop, MEND, cam, .3); return true; }
  if (tool == 'remove') { const q = hover && !looking ? targetAt(wayOf(hover).clone()) : null; tell(q); if (!q?.name) return false; show(q); return true; }
  if (tool == 'move' || !hover || looking) return false; const K = city.scale, hit = stroke ? null : view.trace(wayOf(hover)), p = stroke ? onPlane(hover, stroke.y) : hit && metres(hit); if (!p) return false;
  const r = $('size').value / 2 * K, loop = [], flat = stroke || p.y - city.H(p.x * K, p.z * K) > K; let low = p.y; for (let i = 0; i < 64; i++) { const x = p.x * K + cos(i * PI / 32) * r, z = p.z * K + sin(i * PI / 32) * r, y = city.H(x, z); low = min(low, y); loop.push(x, (flat ? p.y : y) + .15, z); }
  glow.disc(p.x * K, p.z * K, r, low - 2 * K, p.y + ABOVE * K, loop, tool == 'mend' ? MEND : CUT, cam); return true;
}
function marks() {
  const K = city.scale; if (stroke?.show) { city.showCuts(stroke.show); stroke.show = null; } if (!aimed()) glow.hide();
  const m = models.get(picked), l = m && city.lm.L[siteOf(picked)]; frame.visible = !!l?.ready; if (frame.visible) { const mid = l.N.map((n, i) => (l.lo[i] + n / 2) * l.S), a = m.rot * PI / 180; frame.position.set((m.x + mid[0] * cos(a) - mid[2] * sin(a)) * K, (l.gy + mid[1]) * K, (m.z + mid[0] * sin(a) + mid[2] * cos(a)) * K); frame.rotation.y = -a; frame.scale.set(...l.N.map(n => (n - 1) * l.S * K)); }
}
const draw = () => { marks(); view.draw(); };
await city.editsReady; for (const [id, { text, scale, size }] of saved?.sources || []) { const k = models.get(id)?.model, s = shapes.get(k); if (s && !s.source) city.setShape(k, { ...s, source: { scale, size, packed: await packProject(text) } }); } refreshAtlas(); refreshPanel();
if (city.err) note('Nie udało się wczytać zmian: ' + city.err, true);
window.demo = { view, map, cam, free, scene, step: view.step, draw, models, masks, shapes, textures, materials, objects, importModel, importTexture, setTexture, setMaterial, dress, houseAt, place, put, choose, discard, thumbs, move, reshape, removeModel, cutUnder, targetAt, removeTarget, gone, pick, setTool, stepBack, store, undo };
view.run(() => { $('place').textContent = city.err || free.place(); }, draw);
