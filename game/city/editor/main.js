import * as THREE from 'three';
import { createViewer } from '../viewer.js';
import { createSurfaces } from './surfaces.js';
import { ROOF_FACE } from '../surface.js';
import { createSnap } from './snap.js';
import { createMinimap } from './minimap.js';
import { builtOf } from '../built-textures.js';
import { createHighlight } from '../highlight.js';
import { hits, polyIn } from '../solids.js';
import { gone, models, masks, gates, objects as edits, shapes, textures, pictures, materials, siteHome, landmarkOf, packProject, encodeEdits, decodeEdits } from '../edits.js';
import { draft } from './draft.js';
import { matrixOf } from '../pose.js';
import { createHistory } from './history.js';
import { createObjects } from './objects.js';
import { createBodies } from './bodies.js';
import { createOutline } from './outline.js';
import { createGizmo } from './gizmo.js';
import { createTransform } from './transform.js';
import { createBrush } from './brush.js'; import { createBore } from './bore.js'; import { createBoreView, createDots } from './bore-view.js'; import { createProfile } from './bore-profile.js'; import { createStreetProfile } from './street-profile.js'; import { createViews, RAMP, SLOPES, STEEP } from './views.js'; import { createStreets } from './streets.js'; import { isCurve, after } from '../roads.js'; import { isBridge } from '../decks.js';
import { createSculpt, SCULPT_NAMES } from './sculpt.js'; import { coverAt, relief, covers, palette, groundPictures } from '../relief.js'; import { groundColor } from '../tile.js';
import { createLibrary, isStyle } from './library.js';
import { createPanels } from './panels.js';
import { inTheWay } from './collisions.js';
import { findPlaces } from './places.js';
import { parseNumber, number, counted, WALL_NAMES } from './names.js';

const $ = id => document.getElementById(id), canvas = $('c'), { abs, cos, sin, PI, min, max, hypot, round } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), MOST = 500; // objects selected at once
let noteTimer = 0; const note = (text, stay = false) => { $('note').textContent = text; clearTimeout(noteTimer); if (!stay) noteTimer = setTimeout(() => { $('note').textContent = ''; }, 6000); };
const saved = await draft.read(); let looking = null;
const view = createViewer({ canvas, traffic: false, stencil: true, edits: saved?.file || null, flying: code => looking?.fly || code != 'Space' && !transform.op, level: () => !looking?.fly, pace: () => pace(), wheel, fog: false, eager: true }), { map, cam, free, scene } = view, { city } = map; view.setTime(1);

/* ---- state shared by the tools ---- */
let mode = 'objects', tool = 'move', brushTool = 'cut', groundTool = 'raise', roadTool = 'street', selection = [], records = [], axes = 'world', press = null, hover = null, carried = null, clipboard = [], facing = 0; const locked = new Set();
const boring = () => mode == 'cuts' && (brushTool == 'bore' || brushTool == 'dig');
let saveTimer = 0; async function store() { clearTimeout(saveTimer); try { await draft.write({ file: await encodeEdits(models, masks) }); return true; } catch (e) { note('Nie udało się zapisać zmian w przeglądarce: ' + e.message + '. Zapisz plik.', true); return false; } }
function changed() { clearTimeout(saveTimer); saveTimer = setTimeout(store, 700); look(); bore.stale(); streets.stale(); aimed = null; panels.refreshShelf(); refresh(); }
const history = createHistory({ city, changed: () => changed() }), objects = createObjects({ city, history, changed: () => changed(), titleOf: o => ['Budynek', app.streetAt(o.x, o.z)].filter(Boolean).join(', '), replacedBy: (was, now) => { selection = selection.map(id => id == was ? now : id); } }), bodies = createBodies({ scene, city, objects }), outline = createOutline(view), above = new THREE.Scene() /* drawn over the views */, gizmo = createGizmo({ scene: above, cam }), glow = createHighlight(above), views = createViews({ renderer: view.renderer, scene, cam, city, hidden: [view.sky.sky] }), transform = createTransform({ city, cam, objects, bodies });
/* a gate is at least half a metre high */
const gateNow = () => { if (!$('walls').checked || $('tallness').value != 'part') return { from: 0, to: null }; const from = min(120, max(0, parseNumber($('from').value) || 0)), to = parseNumber($('to').value); return { from, to: max(from + .5, min(120, to ?? 4)) }; };
const WIDEST = 100, settings = () => ({ size: +$('size').value, walls: $('walls').checked, things: $('things').checked, depth: $('earth').checked ? parseNumber($('depth').value) || 0 : 0, ...gateNow() }), brush = createBrush({ city, history, settings, changed: () => changed() }), sculpting = () => ({ size: WIDEST ** (+$('wide').value / 100) * 2, power: $('power').value / 100, soft: $('soft').value / 100, height: parseNumber($('flat').value), shape: $('backShape').checked, surface: $('backSurface').checked }), sculpt = createSculpt({ city, history, settings: sculpting, changed: () => changed() }), bore = createBore({ city, history, changed: () => changed(), note, cam, groundUnder: way => groundUnder(way) }), boreView = createBoreView({ above, cam, city, bore }), profile = createProfile({ box: $('profile'), svg: $('profileLine'), bore, refresh: () => refresh() }), streets = createStreets({ city, history, changed: () => changed(), note, files: objects, cam, trace: view.trace }), streetProfile = createStreetProfile({ box: $('streetProfile'), svg: $('streetLine'), streets, refresh: () => refresh() }), roadGlow = createHighlight(above, 6000), roadDots = createDots({ above, cam }), library = createLibrary({ city, history, note, changed: () => changed(), snap: createSnap(view.renderer) });
/* records are read again after every change; what is gone leaves the selection */
function look() { records = selection.map(objects.get).filter(Boolean); selection = records.map(o => o.id); }
function select(ids, more = false) { if (transform.op) return; const was = more ? selection : [], next = more ? [...was.filter(id => !ids.includes(id)), ...ids.filter(id => !was.includes(id))] : ids; if (next.length > MOST) note(`Naraz można zaznaczyć najwyżej ${MOST} obiektów.`); selection = next.slice(0, MOST); look(); if (selection.length && panels.chosen && tool != 'insert' && tool != 'paint') panels.choose(null); refresh(); }
const undo = () => { if (busy()) return; const n = history.undo(); if (n) note('Cofnięto: ' + n.toLowerCase() + '.'); }, redo = () => { if (busy()) return; const n = history.redo(); if (n) note('Ponowiono: ' + n.toLowerCase() + '.'); }, busy = () => !!(sliding || transform.op || brush.stroke || sculpt.stroke || bore.drag || streets.drag || press);

const app = { sculpt, bore, streets, get drawingRoads() { return roadTool == 'draw'; }, get boring() { return boring(); }, get digging() { return brushTool == 'dig'; }, pointAt: way => pointAt(way), history, changed: () => changed(), refresh: () => refresh(), choose: e => { if (isStyle(e)) return pickEntry(e); if (records.length) { selection = []; look(); } if (e && (tool == 'insert') != (e.type != 'textures') && (tool == 'insert' || tool == 'paint')) setTool('move'); panels.choose(e); panels.open('props'); },
  objects, library, note, locked, select, selected: () => records, get mode() { return mode; }, get tool() { return tool; }, get axes() { return axes; }, set axes(v) { axes = v; }, setTool, see: (what, on) => city.see(what, on), flyTo, inView, duplicate, pickEntry, carry, clearUnder, goToChange,
  streetAt(x, z) { const K = city.scale, q = city.road(x * K, z * K, 4, true); return q && q.d < 150 * K ? q.name : ''; },
  removeSelected() { if (!records.length || busy()) return; const n = records.length, { name } = records[0]; objects.remove(records); note(n > 1 ? 'Usunięto: ' + counted(n, 'obiekt', 'obiekty', 'obiektów') + '.' : `Usunięto: ${name}.`); },
  idle: () => { const s = city.stats(); return !s.inFlight && !s.queued && s.tileCount > 0; }, collisions: o => inTheWay(o, { city, objects }).length, cutUnder(o) { const n = brush.cutUnder(o.id.slice(2)); note(n == null ? 'Model jeszcze się wczytuje.' : n ? 'Wycięto to, co kolidowało z modelem.' : 'Pod tym modelem wszystko jest już wycięte.'); },
  relook() { objects.relook(records, library.lot); },
  returnFence(id) { history.begin('Cofnięcie zmiany'); city.setGone({ ...gone, fences: [...gone.fences].filter(q => q != id) }); changed(); }, fill: brush.fill,
};
const panels = createPanels(app);
function clearUnder() { const l = inTheWay(records[0], { city, objects }); if (l.length) { objects.remove(l, 'Usunięcie tego, co pod spodem'); note('Usunięto: ' + counted(l.length, 'obiekt', 'obiekty', 'obiektów') + '.'); } }
function duplicate() { if (busy()) return null; const l = records.map(o => objects.template(o)).filter(Boolean); if (!l.length) return null; const ids = objects.add(l, 'Powielenie'); select(ids); return ids; }
function pickEntry(e) {
  if (panels.styling && panels.styler.offered(e)) return;
  if (isStyle(e)) { if (records.length) { selection = []; look(); } if (!boring()) { setMode('cuts'); setTool('bore'); } panels.choose(e); panels.open('props'); return; }
  if (boring() && e.type == 'textures') { panels.choose(e); bore.setAll({ texture: e.key }, 'Tekstura tunelu'); refresh(); return; }
  if (mode == 'terrain' && e.type == 'textures') { panels.choose(e); setTool('cover'); panels.open('props'); return; }
  if (e.type == 'textures' && records.some(o => o.kind == 'building')) { dress(records.filter(o => o.kind == 'building'), e.key); return; } if (records.length) { selection = []; look(); } panels.choose(e); setMode('objects'); setTool(e.type != 'textures' ? 'insert' : 'paint'); panels.open('props');
}
/* what: walls, all (with the roof) or the key of a surface; a cover of roofs keeps its place in the data of the building */
function dress(list, key, what = builtOf(key)?.use == 'roof' ? ROOF_FACE : 'walls') {
  const cover = builtOf(key)?.cover, roof = faces => { const { [ROOF_FACE]: old, ...rest } = faces || {}; return cover ? rest : { ...rest, [ROOF_FACE]: { texture: key } }; }, kept = f => Object.keys(f).length ? f : null;
  if (what == ROOF_FACE) objects.set(list, o => ({ ...(cover && { cover }), faces: kept(roof(o.q.faces)) }), 'Zmiana dachu'); else if (what == 'walls' || what == 'all') objects.set(list, o => { const old = o.q.faces?.[ROOF_FACE], f = what == 'all' ? roof(null) : old ? { [ROOF_FACE]: old } : {}; return { texture: key, faces: kept(f), ...(what == 'all' && cover && { cover }) }; }, 'Nałożenie tekstury'); else surfaces.write(list[0], what, { texture: key }, 'Nałożenie tekstury');
}
/* ---- painting: the surface that was clicked last can be adjusted in the panel ---- */
const surfaces = createSurfaces({ scene, cam, city, objects }); let scope = 'face', active = null, sliding = null, faceShape = null;
const activeNow = () => { const o = tool == 'paint' && mode == 'objects' && active && objects.get(active.id); return o ? { o, key: active.key } : null; };
app.surface = () => { const q = activeNow(), f = q && surfaces.frameOf(q.o, q.key); return f ? { ...q, ...f, look: sliding?.now || surfaces.lookOf(q.o, q.key) } : null; };
app.colorOf = (o, part) => objects.drawn(o)?.b?.[part == 'wall' ? 'col' : 'rc'];
app.adjust = (change, name = 'Położenie tekstury') => { const q = activeNow(); if (q) surfaces.write(q.o, q.key, change, name); }; app.fit = what => { const q = activeNow(); if (q) app.adjust(surfaces.fit(q.o, q.key, what)); }; app.scope = v => { if (v) { scope = v; aimed = null; refresh(); } return scope; };
function surfaceUnder(way) { const q = targetAt(way); if (q?.o?.kind != 'building') return q?.o ? { other: q.o } : null; const hit = view.trace(way, 1500, solidBut); return hit && surfaces.under(q.o, way, hit); }
function paintAt(f) {
  const key = panels.chosen?.type == 'textures' ? panels.chosen.key : null; active = { id: f.o.id, key: f.key }; faceShape = null; if (!key) return refresh(); if (scope == 'city') { library.setMaterial(f.o.q.wall, key); return note(`Zmieniono w całym mieście: ${WALL_NAMES[f.o.q.wall]}. Ctrl+Z cofa.`); }
  dress([f.o], key, scope == 'face' ? f.key : scope);
}
/* the eyedropper: the texture of a building, or the entry that makes another object like this one */
async function takeAt(way) {
  const q = await known(way), o = q?.o; if (q?.blocked) return note(`${q.name}. ${q.blocked}.`); if (!o) return note('Tu nie ma modelu ani tekstury do pobrania. Nawierzchnię ziemi pobierzesz w trybie Teren.');
  let e = null; if (o.kind == 'building') { const f = surfaceUnder(way); e = f?.o && { type: 'textures', key: surfaces.lookOf(f.o, f.key).texture }; } else { const t = objects.template(o); e = t && library.entryFor(t); } if (!e || !library.entryOf(e)) return note(`${o.name}: tego nie ma w bibliotece.`);
  selection = []; look(); document.body.classList.add('shelf'); if (e.type != 'textures') facing = o.rot; pickEntry(e); panels.shelf.reveal(e); note(`Pobrano: ${library.entryOf(e).name || library.entryOf(e).n}. Kliknij ${e.type == 'textures' ? 'ścianę albo dach' : 'miejsce na mapie'}.`);
}
/* the thing that a click would put on the map, as it will look */
const ghost = {
  key: null, q: null, body: null, drop() { if (this.body) { scene.remove(this.body.mesh); this.body.dispose(); } this.key = this.q = this.body = null; },
  take(e) { const q = this.key == e.key && this.q || library.templateOf(e); this.drop(); return q; },
  show(e, p) { if (this.key != e.key) { this.drop(); this.key = e.key; this.q = library.templateOf(e); this.body = city.sample(this.q); this.at = this.body.mesh.matrix.clone(); scene.add(this.body.mesh); } this.body.mesh.matrix.makeRotationY(-facing * PI / 180).setPosition(p.x, city.ground(p.x, p.z), p.z).multiply(this.at); this.body.mesh.matrixWorldNeedsUpdate = true; },
};
/* what: a key of shapes, landmark:key or an entry of the library; returns the id of the new object */
function insert(what, x, z) { const [id] = objects.add([{ ...(typeof what == 'string' ? { kind: 'model', model: what } : ghost.take(what)), x, z, y: null, rot: facing }]); return id; }

/* ---- what the pointer points at ---- */
const ray = new THREE.Raycaster(), wayOf = e => { ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); return ray.ray.direction.clone(); }, metres = p => { const K = city.scale; return { x: p.x / K, z: p.z / K, y: p.y }; };
const hidden = new Set(), solidBut = p => p.y < city.H(p.x, p.z, p.y) || city.near(p.x, p.z).some(b => !(hidden.has('buildings') && (b.rings || b.fi != null)) && hits(b, p.x, p.y, p.z, 0, city.lm)); app.see = (what, on) => { on ? hidden.delete(what) : hidden.add(what); city.see(what, on); };
/* { o: record } | { name, blocked } | { wait: tile whose objects are not known yet } | { place: point of the ground } | null */
function targetAt(way) {
  const K = city.scale, hit = view.trace(way, 1500, solidBut), raw = city.pick(cam.position, way, hit ? hit.distanceTo(cam.position) + .6 * K : 300 * K), done = (o, key) => o ? locked.has(o.group) ? { name: o.name, blocked: 'Ten rodzaj jest zablokowany na liście' } : { o } : objects.ready(key) ? { place: hit } : { wait: key };
  if (raw) return done(objects.ofThing(raw), raw.t.i + '_' + raw.t.j); if (!hit) return null; const p = metres(hit), near = city.near(hit.x, hit.z), l = near.find(b => b.vx && hits(b, hit.x, hit.y, hit.z, 0, city.lm))?.vx; if (l) { const o = objects.of(l); return o ? done(o) : { name: 'Most', blocked: 'Mosty zmienia się w trybie „Drogi i mosty”' }; }
  const b = near.find(q => q.rings && polyIn(q, hit.x, hit.z) && hit.y < q.y1 + K); if (b) return done(objects.ofBuilding(b), b.t.i + '_' + b.t.j); if (hit.y > city.H(hit.x, hit.z, hit.y) + .3 * K) { const o = objects.ofTall(p.x, p.z); if (o) return done(o); } return { place: hit };
}
async function known(way) { let q = targetAt(way); if (q?.wait) { await objects.loadTile(q.wait); q = targetAt(way); } return q; }
/* objects on the screen, nearest first; rect: only inside [left, top, right, bottom] in pixels */
function inView(rect = null, reach = 700) {
  const K = city.scale, c = V(cam.position.x / K, 0, cam.position.z / K), p = V(), out = [], take = o => { const far = hypot(o.x - c.x, o.z - c.z); if (far > (o.k || o.kind == 'building' ? reach : reach / 2) || !objects.shown(o)) return; const y = o.y ?? city.ground(o.x * K, o.z * K) / K, up = o.kind == 'building' ? o.q.height / 2 : 1; p.set(o.x, y + up, o.z).multiplyScalar(K).project(cam); if (p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return; if (rect) { const u = (p.x + 1) / 2 * innerWidth, v = (1 - p.y) / 2 * innerHeight; if (u < rect[0] || v < rect[1] || u > rect[2] || v > rect[3]) return; } o.far = far; out.push(o); };
  for (const t of city.tiles.values()) if (t.ok && t.sol) { const x = t.i * 500 - 9000, z = t.j * 500 - 9000; if (hypot(max(x - c.x, 0, c.x - x - 500), max(z - c.z, 0, c.z - z - 500)) < reach) for (const o of objects.list(t.i + '_' + t.j) || []) take(o); } for (const o of [...objects.landmarks(), ...objects.placed()]) take(o); return out.sort((a, b) => a.far - b.far);
}

/* ---- pointer ---- */
const GRIPS = { plane: ['move', null], turnX: ['turn', 'x'], turnY: ['turn', 'y'], turnZ: ['turn', 'z'], size: ['scale', null], sizeZ: ['scale', 'z'] };
canvas.oncontextmenu = e => e.preventDefault(); const onAxis = () => records.length == 1 && axes == 'object' ? matrixOf(records[0]) : null, movable = () => records.filter(o => !o.fixed);
/* ---- one distance rules zooming, dragging and flying, so that they feel the same at every height ---- */
const NEAR = 60, FLAT = 4, TALL = 150, NOTCH = .85; // metres; most distance in heights of the camera; metres above ground where nothing stands; what a notch of the wheel leaves of the distance
const height = () => { const K = city.scale, p = cam.position; return max(1, p.y / K - groundAt(p.x / K, p.z / K)) * K; };
function distance(way) {
  const K = city.scale, h = height(), far = max(h * FLAT, NEAR * K), from = way.y < 0 ? max(0, (h - TALL * K) / -way.y) : 0, p = from < far && view.trace(way, far, undefined, from);
  return p ? p.distanceTo(cam.position) : min(far, way.y < 0 ? h / -way.y : far);
}
const pointAt = way => cam.position.clone().addScaledVector(way, distance(way)), ahead = () => cam.getWorldDirection(V());
const pace = () => { const d = ahead(); return max(12, height() / city.scale / max(.4, -d.y) * .6) / 25; }; // 25 m/s is the plain speed of the free camera
function orbitPoint() { const l = movable(), c = l.length && transform.world(transform.pivotOf(l)), q = c && c.clone().project(cam); return q && abs(q.x) < 1 && abs(q.y) < 1 && q.z < 1 ? c : pointAt(ahead()); }
function wheel(e) {
  if (looking?.fly) return free.faster(-Math.sign(e.deltaY)); const n = max(-3, min(3, e.deltaY * (e.deltaMode ? 33 : 1) / 100)), way = wayOf(e); if (n > 0) { way.y = min(way.y, -.15); way.normalize(); }
  const d = max(n < 0 ? 0 : 3, distance(way) - free.glide.dot(way)); free.glide.addScaledVector(way, n < 0 ? max(city.scale / 2 * -n, d * (1 - NOTCH ** -n)) : -d * (NOTCH ** -n - 1)); aimed = null;
}
const frameTo = (a, e) => { const r = [min(a.x, e.clientX), min(a.y, e.clientY), max(a.x, e.clientX), max(a.y, e.clientY)]; Object.assign($('box').style, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] - r[0] + 'px', height: r[3] - r[1] + 'px' }); $('box').hidden = false; return r; };
let framing = null; // the press in the mode of streets, which may become a frame
canvas.onpointerdown = async e => {
  document.activeElement?.blur(); canvas.setPointerCapture(e.pointerId); const at = { x: e.clientX, y: e.clientY }; if (e.button == 2 && transform.op) return cancelMove();
  if (e.button == 2) { looking = { ...at, fly: true }; status(); return; } if (gripping && !e.button || e.button == 1 && e.shiftKey) { e.preventDefault(); free.glide.set(0, 0, 0); const p = pointAt(wayOf(e)); looking = { ...at, pan: p.sub(cam.position).dot(ahead()) }; showCursor(); return; } if (e.button == 1 || e.altKey) { e.preventDefault(); looking = { ...at, around: orbitPoint() }; return; } if (e.button) return; if (transform.op) return finishMove(); const way = wayOf(e);
  if (boring() && panels.styling) { panels.styler.forget(); panels.choose(null); } if (boring()) { if (bore.down(way, at, brushTool, boreAim(way), brushTool == 'bore' ? gizmo.pick(cam.position, way) : null)) { brushTool = 'bore'; showTool(); } return refresh(); } if (mode == 'cuts') { const p = view.trace(way); if (p) brush.begin(metres(p), p.y, brushTool == 'mend'); return; } if (mode == 'roads') { framing = roadTool == 'street' ? { ...at, way, shift: e.shiftKey || e.ctrlKey } : null; await streets.down(way, at, roadTool, roadTool == 'street' ? gizmo.pick(cam.position, way) : null); return refresh(); } if (mode == 'terrain') { held = true; return shapeGround(way, e.shiftKey); }
  if (tool == 'insert') { const e = panels.chosen, p = view.trace(way); if (!e || e.type == 'textures') return note('Najpierw wybierz model w bibliotece.'); if (p) { const q = metres(p); select([insert(e, q.x, q.z)]); } return; }
  const grip = gizmo.pick(cam.position, way); if (grip) { if (!movable().length) return; const [kind, axis] = GRIPS[grip] || ['move', grip]; transform.begin(kind, records, { axis, frame: onAxis(), way, at }); press = { ...at, drag: true }; status(); return; }
  if (tool == 'paint') { const mine = press = { ...at, painting: true }; await known(way); if (press != mine) return; const f = surfaceUnder(way); if (f?.other) return note(f.other.k ? 'Zabytki i modele będzie można malować w etapie edycji kostek.' : 'Teksturą można pokryć ściany i dachy budynków.'); press.face = f; return; }
  press = { ...at, way, shift: e.shiftKey || e.ctrlKey, box: tool == 'select' }; const mine = press; if (tool != 'move' && tool != 'scale') return; const q = targetAt(way); if (press == mine && q?.o && !q.o.fixed) press.on = q.o; else press.box = true;
};
canvas.onpointermove = e => {
  if (looking) { const dx = e.clientX - looking.x, dy = e.clientY - looking.y; if (looking.pan) free.pan(dx, dy, looking.pan); else if (looking.around) free.orbit(looking.around, dx, dy); else free.look(dx, dy); looking.x = e.clientX; looking.y = e.clientY; return; }
  hover = e; hover.moved = true; aimed = null; const keys = { fine: e.shiftKey, snap: e.ctrlKey || e.metaKey }; if (transform.op) { transform.follow(wayOf(e), { x: e.clientX, y: e.clientY }, keys); return; }
  if (streets.drag) return streets.to(wayOf(e), { x: e.clientX, y: e.clientY }, keys);
  if (framing) { if (framing.rect || hypot(e.clientX - framing.x, e.clientY - framing.y) > 5) framing.rect = frameTo(framing, e); return; }
  if (bore.drag) return bore.to(wayOf(e), { x: e.clientX, y: e.clientY }, keys);
  if (brush.stroke) { /* the plane of the first touch: what is under the pointer changes while it is being cut away */ const d = wayOf(e), t = (brush.stroke.y - cam.position.y) / d.y; if (t > 0 && t < 3000) brush.to(metres(cam.position.clone().addScaledVector(d, t))); return; }
  if (sliding) { surfaces.drag(sliding, wayOf(e), keys.snap); panels.refreshSurface(); return; }
  if (!press || press.drag || press.painting && !press.face) return; if (!press.boxed && hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
  if (press.face) { const { face } = press; press = null; active = { id: face.o.id, key: face.key }; sliding = surfaces.grab(face); refresh(); return; }
  if (press.on) { if (!selection.includes(press.on.id)) select([press.on.id]); const p = view.trace(press.way, 1500); transform.begin(tool == 'scale' ? 'scale' : 'move', records, { way: press.way, at: press, level: p?.y }); press.drag = true; transform.follow(wayOf(e), { x: e.clientX, y: e.clientY }, keys); status(); }
  else if (press.box) { press.boxed = true; press.rect = frameTo(press, e); }
};
canvas.onpointerup = canvas.onpointercancel = async e => {
  held = false; if (looking) { looking = null; showCursor(); status(); return; } if (mode == 'roads') { const f = framing; framing = null; $('box').hidden = true; if (f?.rect) await streets.frame(f.rect, f.shift); else if (f?.shift && !streets.drag) { streets.revert(); await streets.add(f.way); } else await streets.up(); return refresh(); } if (bore.drag) { bore.up(); return refresh(); } if (brush.stroke) return brush.end(); if (sculpt.stroke) return endSculpt(); if (sliding) { const { f, now, from } = sliding, moved = now != from; sliding = null; surfaces.release(moved); if (moved) surfaces.write(f.o, f.key, { u: now.u, v: now.v }, 'Przesunięcie tekstury'); return; } const p = press; press = null; $('box').hidden = true; if (!p) return; if (p.painting) return p.face && paintAt(p.face); if (p.drag) return finishMove(); if (p.boxed) { const l = inView(p.rect, 500).filter(o => !locked.has(o.group)); return select(l.map(o => o.id), p.shift); }
  if (tool == 'take') return takeAt(p.way); const q = await known(p.way); if (q?.blocked) return note(`${q.name}. ${q.blocked}.`); if (tool == 'remove') return q?.o ? (objects.remove([q.o]), note(`Usunięto: ${q.o.name}. Ctrl+Z cofa.`)) : note('Tu nie ma obiektu do usunięcia. Ulice i trawniki są częścią terenu, nawierzchnię zmienisz w trybie Teren.');
  select(q?.o ? [q.o.id] : p.shift ? selection : [], p.shift && !!q?.o);
};
canvas.onpointerleave = () => { hover = null; ghost.drop(); aimed = null; }
/* moving is one step together with the insertion or duplication that began it */
let joined = null; function finishMove() { press = null; const p = history.past, n = p.length, done = transform.finish(); if (done && joined && p[n - 1] == joined) p.length = n; joined = null; look(); refresh(); status(); }
function cancelMove() { press = null; transform.cancel(); if (joined && history.past.at(-1) == joined) { history.undo(); history.future.pop(); } joined = null; refresh(); status(); }
function grab(kind, axis = null) { if (busy() || !movable().length) return; const at = hover ? { x: hover.clientX, y: hover.clientY } : { x: innerWidth / 2, y: innerHeight / 2 }; if (transform.begin(kind, records, { axis, frame: onAxis(), way: wayOf({ clientX: at.x, clientY: at.y }), at, screen: kind == 'turn' })) status(); }

/* a model dragged from the library: a picture until it reaches the map, then the model itself */
function carry(entry, src, e, refs) { carried = { entry, x: e.clientX, y: e.clientY, src, refs }; }
addEventListener('pointermove', e => {
  if (!carried || !e.buttons) { if (carried && !e.buttons) dropCarried(); return; } if (!carried.id && hypot(e.clientX - carried.x, e.clientY - carried.y) < 6) return; const over = document.elementFromPoint(e.clientX, e.clientY) == canvas; if (!carried.id) { $('carry').hidden = over && carried.entry.type != 'textures' && !isStyle(carried.entry) || !carried.src; if (carried.src) $('carry').src = carried.src; Object.assign($('carry').style, { left: e.clientX - 36 + 'px', top: e.clientY - 30 + 'px' }); carried.folder = panels.shelf.hover(e); if (isStyle(carried.entry)) { carried.moved = true; if (over && !boring()) { setMode('cuts'); setTool('bore'); } hover = e; carried.aim = over ? bore.aimAt({ x: e.clientX, y: e.clientY }, carried.entry.type == 'endings') : null; return; } if (!over || carried.entry.type == 'textures') return; const p = view.trace(wayOf(e)); if (!p) return; const q = metres(p); setMode('objects'); setTool('move'); carried.id = insert(carried.entry, q.x, q.z); select([carried.id]); joined = history.past.at(-1); hover = e; transform.begin('move', records, { way: wayOf(e), at: carried }); status(); }
  else if (over || carried.id) { hover = e; transform.follow(wayOf(e), { x: e.clientX, y: e.clientY }, { fine: false, snap: e.ctrlKey }); }
});
function dropCarried() { const c = carried; carried = null; $('carry').hidden = true; if (c?.folder) panels.shelf.land(c.refs, c.folder); else if (c) panels.shelf.hover(null); if (c?.folder) return; if (c?.moved) { if (c.aim) { panels.styler.forget(); panels.choose(null); bore.dress(c.aim, c.entry.key); note('Nałożono styl: ' + library.entryOf(c.entry).name + '.'); } else if (document.elementFromPoint(hover.clientX, hover.clientY) == canvas) note('Upuść styl na tunelu.'); return; } if (c?.id && transform.op) finishMove(); } addEventListener('pointerup', dropCarried);

/* ---- keys ---- */
/* the space bar held down turns the left button into a hand that drags the view */
let gripping = false; const grip = on => { if (gripping != on) { gripping = on; showCursor(); } };
addEventListener('keyup', e => { if (e.code == 'Space') grip(false); }); addEventListener('blur', () => grip(false));
addEventListener('keydown', e => {
  if (view.typing(e) && e.target.type != 'range') return; const ctrl = e.ctrlKey || e.metaKey, { code } = e, op = transform.op; if (code == 'Space' && !op && !press && !brush.stroke && !sculpt.stroke && !looking?.fly) return grip(true);
  if (op) { const axis = { KeyX: 'x', KeyY: 'y', KeyZ: 'z' }[code]; if (axis) transform.lock(axis); else if (/^[\d.,-]$/.test(e.key)) transform.type(e.key); else if (code == 'Backspace') transform.type('⌫'); else if (code == 'Enter' || code == 'NumpadEnter') finishMove(); else if (code == 'Escape') cancelMove(); else return; e.preventDefault(); return; }
  if (ctrl) { const f = { KeyZ: () => e.shiftKey ? redo() : undo(), KeyY: redo, KeyC: () => { clipboard = records.map(o => objects.template(o)).filter(Boolean); if (clipboard.length) note('Skopiowano: ' + counted(clipboard.length, 'obiekt', 'obiekty', 'obiektów') + '.'); }, KeyV: paste, KeyD: () => { duplicate(); }, KeyS: () => $('save').click() }[code]; if (f) { e.preventDefault(); f(); } return; }
  if (looking?.fly) return; if (code == 'KeyV') { showViews($('views').hidden); return; } if (code == 'Escape' && !$('views').hidden) return showViews(false); const digit = ['objects', 'terrain', 'cuts', 'roads'][+code.slice(5) - 1]; if (code.startsWith('Digit') && digit) return setMode(digit); if (code == 'BracketLeft' || code == 'BracketRight') { const less = code == 'BracketLeft'; if (mode == 'terrain') { $('wide').value = +$('wide').value + (less ? -5 : 5); groundText(); } else { $('size').value = +$('size').value * (less ? .8 : 1.25); sizeText(); } return; } if (boring() && panels.styling) { const gone = ['Delete', 'Backspace', 'KeyX'].includes(code); if (gone && !e.repeat) panels.styler.removeNode(); if (code == 'Escape') { panels.styler.forget(); panels.choose(null); } if (gone || code == 'Escape') { e.preventDefault(); return; } } if (boring()) { const f = { Escape: () => { if (!bore.cancel() && brushTool == 'dig') setTool('bore'); }, Enter: () => { if (bore.drawing && bore.finish()) setTool('bore'); }, Backspace: () => { if (bore.drawing) bore.back(); else bore.remove(); }, Delete: () => bore.remove(), KeyX: () => bore.remove(), KeyF: () => { if (bore.picked) goToChange(bore.picked.id); }, KeyN: () => setTool('dig') }[code === 'NumpadEnter' ? 'Enter' : code]; if (f && !e.repeat) { e.preventDefault(); f(); refresh(); } return; } if (mode == 'roads') { const f = { Escape: () => { if (!streets.cancel() && roadTool == 'draw') setTool('street'); }, Enter: () => streets.finish(), NumpadEnter: () => streets.finish(), Backspace: () => streets.back(), Delete: () => streets.remove(), KeyX: () => streets.remove(), KeyF: () => { if (streets.picked) goToChange(streets.picked); }, KeyN: () => setTool('draw') }[code]; if (f && !e.repeat) { e.preventDefault(); f(); refresh(); } return; } if (mode == 'terrain' && code == 'KeyI') return setTool('takeGround'); if (mode != 'objects') return;
  const f = { KeyG: () => grab('move'), KeyR: () => { if (tool == 'insert') { facing = (facing + 15) % 360; note(`Następny model będzie obrócony o ${facing}°.`); } else grab('turn'); }, KeyS: () => { if (e.shiftKey && !free.v.lengthSq()) grab('scale'); }, KeyI: () => setTool('take'), KeyF: () => flyTo(records), Delete: () => app.removeSelected(), KeyX: () => app.removeSelected(), KeyD: () => { if (e.shiftKey && !free.v.lengthSq() && duplicate()) { joined = history.past.at(-1); grab('move'); } }, Escape: () => { if (tool == 'paint' && panels.chosen) { panels.choose(null); refresh(); } else if (tool == 'insert' || tool == 'paint' || tool == 'take') { panels.choose(null); setTool('move'); } else select([]); } }[code]; if (f && !e.repeat) { e.preventDefault(); f(); }
});
function paste() { if (busy() || !clipboard.length) return; const p = view.trace(wayOf(hover || { clientX: innerWidth / 2, clientY: innerHeight / 2 })); if (!p) return; const q = metres(p), n = clipboard.length, x = clipboard.reduce((s, o) => s + o.x, 0) / n, z = clipboard.reduce((s, o) => s + o.z, 0) / n; select(objects.add(clipboard.map(o => ({ ...o, x: o.x - x + q.x, z: o.z - z + q.z })), 'Wklejenie')); }

/* ---- flying to things ---- */
function flyTo(list) { const b = new THREE.Box3(), K = city.scale; for (const o of list) { const q = bodies.bounds(o); q ? b.union(q) : b.expandByPoint(V(o.x, objects.heightOf(o), o.z).multiplyScalar(K)); } if (b.isEmpty()) return; const c = b.getCenter(V()).divideScalar(K), r = max(5, b.getSize(V()).length() / 2 / K); goTo(c.x, c.y, c.z, r * 2.1); }
function goTo(x, y, z, far) { const heading = +free.place().split(',')[3], a = heading * PI / 180, pitch = -30 * PI / 180; free.goTo({ x: x - sin(a) * cos(pitch) * far, y: y - sin(pitch) * far, z: z + cos(a) * cos(pitch) * far, heading, pitch: -30 }); }
const groundAt = (x, z) => { const K = city.scale; return city.at(x * K, z * K)?.ok ? city.ground(x * K, z * K) / K : 15; };
/* id: as in the list of changes; at: place of what has no record */
async function goToChange(id, at) {
  if (edits.get(id)?.kind == 'tunnel') { setMode('cuts'); setTool('bore'); bore.pick(id); refresh(); const m = bore.middle().divideScalar(city.scale); return goTo(m.x, m.y + 3, m.z, max(30, bore.measure(bore.picked).L * 1.1)); }
  if (streets.get(id) || isCurve(edits.get(id) || {}) || isBridge(edits.get(id) || {})) { setMode('roads'); setTool('street'); const q = streets.get(id) || edits.get(id).was, m = q.deck?.[q.deck.length >> 1], p = m ? { x: m[0], z: m[1] } : q.points[q.points.length >> 1]; await streets.pick(id, p); refresh(); return goTo(p.x, groundAt(p.x, p.z), p.z, 90); }
  let o = objects.get(id); if (o) { select([id]); return o.k || objects.drawn(o) ? flyTo([o]) : goTo(o.x, groundAt(o.x, o.z) + 5, o.z, 45); } const k = landmarkOf(id), e = edits.get(id); if (k) { const h = siteHome(k); at = [h.x, h.z]; } else if (e?.home) { await objects.loadTile(e.home); o = objects.get(id); if (o) { select([id]); at = [o.x, o.z]; } else { const q = objects.original(e), r = q?.outline?.[0] || q?.line || [q?.x, q?.z]; at = [r[0], r[1]]; } } else if (e?.x != null) at = [e.x, e.z]; if (at) goTo(at[0], groundAt(at[0], at[1]) + 5, at[1], k ? 110 : 45);
}

/* ---- bars ---- */
function setMode(m) { if (busy()) return; if (m == 'terrain') { selection = []; look(); panels.shelf.show('textures', 'ground'); } else if (mode == 'terrain' || m != 'cuts' && panels.shelf.kind == 'tunnels') panels.shelf.show('models'); if (m != 'cuts' && panels.styling) panels.choose(null); if (m != mode) panels.refreshShelf(); mode = m; for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode == m); for (const b of $('tools').children) b.hidden = b.dataset.of != m; showTool(); refresh(); }
const boreAim = way => { const p = view.trace(way, 3000); return p && { ...metres(p), above: p.y - city.ground(p.x, p.z) > .5 * city.scale }; };
function setTool(t) { if (busy()) return; if (t == 'cut' || t == 'mend' || t == 'bore' || t == 'dig') { if (t != 'bore') { bore.pick(null); } if ((t == 'bore' || t == 'dig') && brushTool != t && !panels.styling && panels.shelf.kind != 'tunnels') { panels.shelf.show('tunnels'); panels.refreshShelf(); } brushTool = t; } else if (t == 'street' || t == 'draw') { streets.cancel(); roadTool = t; } else if (t in SCULPT_NAMES || t == 'takeGround') groundTool = t; else tool = t; if ((tool == 'paint' || tool == 'take') && records.length) { selection = []; look(); } if (tool != 'paint') active = null; aimed = null; showTool(); refresh(); }
function showTool() { const t = mode == 'cuts' ? brushTool : mode == 'terrain' ? groundTool : mode == 'roads' ? roadTool : tool; groundText(); for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool == t); $('layers').hidden = t != 'cut'; if (t != 'street') $('streetProfile').hidden = true; $('brushTitle').textContent = t == 'mend' ? 'Zamaluj otwór z powrotem' : 'Wytnij otwór'; showCursor(); aimed = null; status(); }
function showCursor() { canvas.style.cursor = looking?.pan ? 'grabbing' : gripping ? 'grab' : mode == 'cuts' || mode == 'terrain' || mode == 'roads' && roadTool == 'draw' || tool == 'insert' || tool == 'paint' || tool == 'take' ? 'crosshair' : 'default'; }
/* ---- views ---- */
const VIEWS = 'editor-views', showViews = on => { $('views').hidden = !on; $('viewsToggle').setAttribute('aria-expanded', on); };
$('viewsToggle').onclick = () => showViews($('views').hidden); addEventListener('pointerdown', e => { if (!$('views').hidden && !e.target.closest('#views,#viewsToggle')) showViews(false); }, true);
function setView(change) {
  Object.assign(views.on, change); if ('mesh' in change) view.wire.mode = change.mesh ? 'overlay' : 'off'; if ('time' in change) view.setTime(change.time); const { on } = views; for (const i of document.querySelectorAll('[data-colour]')) i.checked = i.dataset.colour == on.colour; for (const i of document.querySelectorAll('[data-view]')) i.checked = !!on[i.dataset.view]; $('time').value = on.time ?? 1;
  $('viewsToggle').setAttribute('aria-pressed', !!(on.colour || on.contour || on.grid || on.mesh)); legend(); try { localStorage.setItem(VIEWS, JSON.stringify(on)); } catch { }
}
let shownLegend = ''; function legend() {
  const { on, span, contour, grid } = views, rows = []; if (on.colour == 'height' && span) rows.push(['Ziemia', RAMP.slice(0, -1), [span[0] + ' m', span[1] + ' m n.p.m.']]); if (on.colour == 'slope') rows.push(['Nachylenie', SLOPES, ['płasko', ...STEEP.map(v => v + '%'), 'stromo']]); if (contour) rows.push([`Poziomice co ${number(contour)} m, grubsze co ${number(contour * 5)} m`]); if (grid) rows.push([`Siatka co ${grid} m, grubsza co ${grid * 10} m`]);
  const key = JSON.stringify(rows); if (key == shownLegend) return; shownLegend = key; $('legend').hidden = !rows.length; $('legend').replaceChildren(...rows.map(([name, colours, marks]) => { const d = document.createElement('div'), t = document.createElement('span'); t.textContent = name; d.append(t); if (colours) { const bar = document.createElement('i'), m = document.createElement('small'); bar.style.background = marks.length > 2 ? `linear-gradient(90deg,${colours.map((c, i) => `${c} ${i * 100 / colours.length}% ${(i + 1) * 100 / colours.length}%`).join()})` : `linear-gradient(90deg,${colours.join()})`; m.append(...marks.map(v => { const s = document.createElement('b'); s.textContent = v; return s; })); d.append(bar, m); } return d; }));
}
for (const i of document.querySelectorAll('[data-colour]')) i.onchange = () => { setView({ colour: i.dataset.colour }); i.blur(); }; for (const i of document.querySelectorAll('[data-view]')) i.onchange = () => { setView({ [i.dataset.view]: i.checked }); i.blur(); }; $('time').onchange = e => { setView({ time: +e.target.value }); e.target.blur(); };
{ let kept = {}; try { kept = JSON.parse(localStorage.getItem(VIEWS)) || {}; } catch { } setView({ colour: '', contour: false, grid: false, mesh: false, time: 1, ...kept }); }
const MOVES = 'editor-moves', showMoves = on => { $('moves').hidden = !on; $('movesToggle').setAttribute('aria-pressed', on); try { localStorage.setItem(MOVES, on ? 1 : 0); } catch { } };
let wanted = true; try { wanted = localStorage.getItem(MOVES) != 0 || localStorage.getItem(MOVES) == null; } catch { } showMoves(wanted);
$('movesToggle').onclick = e => { showMoves($('moves').hidden); e.currentTarget.blur(); }; $('movesClose').onclick = () => showMoves(false);
const HELP = {
  objects: [['G', 'przesuń'], ['R', 'obróć'], ['Shift+S', 'skaluj'], ['Shift+D', 'powiel'], ['Del', 'usuń'], ['F', 'pokaż']], empty: [['Klik', 'zaznacz'], ['I', 'pobierz z mapy'], ['Przeciągnij', 'ramka'], ['Shift', 'dodaj do zaznaczenia']],
  move: [['X Y Z', 'jedna oś'], ['0–9', 'wpisz metry'], ['Ctrl', 'skok co 0,5 m'], ['Shift', 'dokładniej'], ['Enter', 'gotowe'], ['Esc', 'anuluj']], turn: [['X Y Z', 'oś obrotu'], ['0–9', 'wpisz stopnie'], ['Ctrl', 'skok co 15°'], ['Shift', 'dokładniej'], ['Enter', 'gotowe'], ['Esc', 'anuluj']],
  scale: [['Z', 'sama wysokość'], ['X Y', 'sama szerokość'], ['0–9', 'wpisz, ile razy'], ['Ctrl', 'skok co 0,1'], ['Shift', 'dokładniej'], ['Enter', 'gotowe'], ['Esc', 'anuluj']],
  terrain: [['Przytrzymaj', 'działaj pędzlem'], ['Shift', 'zamień podnoszenie z obniżaniem'], ['[ ]', 'średnica pędzla'], ['Ctrl+Z', 'cofnij']], ramp: [['Przeciągnij', 'od początku do końca rampy'], ['[ ]', 'szerokość'], ['Ctrl+Z', 'cofnij']], cover: [['Przeciągnij', 'maluj'], ['I', 'pobierz nawierzchnię z mapy'], ['[ ]', 'średnica pędzla'], ['Ctrl+Z', 'cofnij']], takeGround: [['Klik', 'weź nawierzchnię']],
  street: [['Klik', 'zaznacz ulicę albo most'], ['Drugi klik', 'to, co pod spodem'], ['Przeciągnij', 'punkt, linię albo ramkę'], ['Shift+klik', 'dodaj'], ['N', 'nowa linia'], ['Del', 'usuń'], ['Esc', 'odznacz']], draw: [['Klik', 'następny punkt'], ['Enter', 'gotowe'], ['Backspace', 'cofnij punkt'], ['Esc', 'porzuć']],
  bore: [['Klik', 'zaznacz tunel albo punkt'], ['Przeciągnij', 'przesuń punkt albo wygnij linię'], ['Ctrl', 'skok co 0,5 m'], ['N', 'nowy tunel'], ['Del', 'usuń'], ['F', 'pokaż'], ['Esc', 'odznacz']], dig: [['Klik', 'następny punkt'], ['Klik w ścianę', 'przejazd przez budynek'], ['Enter', 'gotowe'], ['Backspace', 'cofnij punkt'], ['Esc', 'porzuć']],
  cuts: [['Przeciągnij', 'maluj'], ['[ ]', 'szerokość pędzla'], ['Ctrl+Z', 'cofnij']], insert: [['Klik', 'postaw'], ['R', 'obróć następny o 15°'], ['Esc', 'zakończ']], paint: [['Klik', 'nałóż'], ['Przeciągnij', 'przesuń teksturę'], ['Ctrl', 'skok co 0,5 m'], ['Esc', 'zakończ']], take: [['Klik', 'weź model albo teksturę'], ['Esc', 'zakończ']], fly: [['W S A D', 'lot tam, gdzie patrzysz'], ['E Q', 'góra, dół'], ['Shift', 'szybciej'], ['Kółko', 'prędkość']],
};
function status() { const op = transform.op, k = looking?.fly ? 'fly' : op ? op.kind : mode == 'cuts' ? boring() ? brushTool : 'cuts' : mode == 'roads' ? roadTool : mode == 'terrain' ? HELP[groundTool] ? groundTool : 'terrain' : HELP[tool] && !['move', 'turn', 'scale'].includes(tool) ? tool : records.length ? 'objects' : 'empty'; $('keys').replaceChildren(...HELP[k].map(([a, b]) => { const s = document.createElement("span"), k = document.createElement("b"); k.textContent = a; s.append(k, " " + b); return s; })); }
function refresh() { $('undo').disabled = !history.past.length; $('redo').disabled = !history.future.length; $('undo').title = history.past.length ? 'Cofnij: ' + history.past.at(-1).name : ''; $('redo').title = history.future.length ? 'Ponów: ' + history.future.at(-1).name : ''; panels.refresh(); status(); }
for (const b of $('modes').children) b.onclick = () => setMode(b.dataset.mode); for (const b of $('tools').children) b.onclick = () => { setTool(b.dataset.tool); b.blur(); if (b.dataset.tool == 'insert' && (!panels.chosen || panels.chosen.type == 'textures') || ['paint', 'cover'].includes(b.dataset.tool) && panels.chosen?.type != 'textures') { document.body.classList.add('shelf'); note(b.dataset.tool == 'insert' ? 'Wybierz model w bibliotece na dole.' : 'Wybierz teksturę w bibliotece na dole.'); if (b.dataset.tool == 'cover') { panels.shelf.show('textures', 'ground'); panels.refreshShelf(); } else if (b.dataset.tool == 'paint') document.querySelector('[data-kind=textures]').click(); else document.querySelector('[data-kind=models]').click(); } };
$('undo').onclick = undo; $('redo').onclick = redo; const sizeText = () => { $('sizeText').value = number(+$('size').value) + ' m'; }; $('size').oninput = sizeText; $('size').onchange = () => $('size').blur(); sizeText(); $('earth').onchange = () => { $('depthRow').hidden = !$('earth').checked; $('earth').blur(); }; const gateText = () => { $('gateBox').hidden = !$('walls').checked; $('gateRow').hidden = $('tallness').value != 'part'; $('gateHint').hidden = $('gateBox').hidden || $('gateRow').hidden; }; for (const k of ['walls', 'things', 'tallness']) $(k).onchange = () => { $(k).blur(); gateText(); }; gateText(); for (const k of ['from', 'to']) { $(k).onchange = () => { const g = gateNow(); $('from').value = number(g.from); $('to').value = number(g.to); }; $(k).onkeydown = e => { if (e.key == 'Enter' || e.key == 'Escape') $(k).blur(); }; }
let asked = 0; const go = q => { $('found').hidden = true; $('search').blur(); if (q.place) free.goTo(q.place); else goTo(q.x, groundAt(q.x, q.z), q.z, 120); };
$('search').oninput = async () => { const n = ++asked, l = await findPlaces($('search').value); if (n != asked) return; $('found').replaceChildren(...l.map(q => { const li = document.createElement('li'), b = document.createElement('button'); b.textContent = q.name; b.onpointerdown = e => { e.preventDefault(); go(q); }; b.onclick = () => go(q); li.append(b); return li; })); $('found').hidden = !l.length; $('found').first = l[0]; };
$('search').onkeydown = async e => { if (e.key == 'Enter') { const [q] = await findPlaces($('search').value); q ? go(q) : note('Nie ma takiego miejsca. Wpisz nazwę ulicy, zabytku albo współrzędne.'); } else if (e.key == 'Escape') { $('found').hidden = true; $('search').blur(); } }; $('search').onblur = () => setTimeout(() => { $('found').hidden = true; }, 200);
$('play').onclick = async () => { if (await store()) window.open('../index.html?draft#poznan=' + free.place(), 'poznan-game'); }; $('demo').onclick = e => { e.preventDefault(); location.href = 'index.html#' + free.place(); };
$('save').onclick = async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await encodeEdits(models, masks))], { type: 'application/json' })); a.download = 'edits.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); };
/* a page loaded anew is the simplest way to show another set of changes */
const reopen = () => { clearTimeout(saveTimer); window.history.replaceState(null, '', '#' + free.place()); location.reload(); };
$('open').onclick = () => panels.ask('.json', async f => { try { const file = JSON.parse(await f.text()); await decodeEdits(file); if (panels.changes().length && !confirm('Plik zastąpi zmiany, które masz teraz w edytorze.')) return; clearTimeout(saveTimer); await draft.write({ file }); reopen(); } catch { note('To nie jest plik ze zmianami mapy.', true); } });
$('reset').onclick = async () => { if (!confirm('Wrócić do opublikowanej mapy? Zmiany, których nie masz w zapisanym pliku, znikną.')) return; clearTimeout(saveTimer); await draft.clear(); reopen(); };

/* ---- the ground ---- */
const ABOUT = { raise: 'Trzymaj przycisk myszy, a ziemia rośnie pod pędzlem. Z Shiftem opada.', lower: 'Trzymaj przycisk myszy, a ziemia opada pod pędzlem. Z Shiftem rośnie.', smooth: 'Ścina garby i zasypuje dołki.', level: 'Sprowadza ziemię do jednej wysokości: wpisanej niżej albo tej z miejsca, w którym zaczniesz.', ramp: 'Przeciągnij od początku do końca zjazdu. Rampa łączy wysokości ziemi w obu tych miejscach.', bumps: 'Dodaje naturalne garby i zagłębienia, tym większe, im szerszy pędzel.', cover: 'Miękki brzeg rozsypuje nawierzchnię na krawędzi pędzla.', restore: 'Przywraca to, co jest na mapie z importu.', takeGround: 'Kliknij ziemię, żeby malować taką samą nawierzchnią.' };
function groundText() {
  const s = sculpting(), t = groundTool, painting = t == 'cover'; $('wideText').value = number(s.size, s.size < 10 ? 1 : 0) + ' m'; $('powerText').value = $('power').value + '%'; $('softText').value = $('soft').value + '%'; $('sculptTitle').textContent = t == 'takeGround' ? 'Pobranie nawierzchni' : SCULPT_NAMES[t]; $('sculptAbout').textContent = ABOUT[t];
  $('powerBox').hidden = painting || t == 'ramp' || t == 'takeGround'; $('flatBox').hidden = t != 'level'; $('coverBox').hidden = !painting; $('restoreBox').hidden = t != 'restore'; const e = panels.chosen; $('coverName').textContent = e?.type == 'textures' ? 'Nawierzchnia: ' + library.entryOf(e).name : 'Wybierz nawierzchnię w bibliotece na dole.';
}
for (const k of ['wide', 'power', 'soft']) { $(k).oninput = groundText; $(k).onchange = () => $(k).blur(); } for (const k of ['backShape', 'backSurface']) $(k).onchange = () => $(k).blur(); $('flat').onkeydown = e => { if (e.key == 'Enter' || e.key == 'Escape') { if (e.key == 'Escape') $('flat').value = ''; $('flat').blur(); } };
const onGround = p => p.y < city.ground(p.x, p.z), groundUnder = way => { const p = view.trace(way, 3000, onGround); return p && city.at(p.x, p.z)?.ok ? metres(p) : null; };
let held = false, groundAim = null, sculptedAt = 0; // where the brush is while it is held still, although the ground moves under it
async function shapeGround(way, reverse) {
  const p = groundUnder(way); if (!p) return; if (groundTool == 'takeGround') return takeGround(p); let texture = null;
  if (groundTool == 'cover') { const e = panels.chosen; if (e?.type != 'textures') return note('Najpierw wybierz nawierzchnię w bibliotece.'); texture = e.key; if (!groundColor(texture) && !groundPictures.has(texture)) { if (builtOf(texture)) return note('Tą teksturą można pokryć tylko budynki. Nawierzchnie są w bibliotece pod filtrem „nawierzchnie”.'); await city.showGrounds([texture]); if (!held) return; } }
  if (!sculpt.begin(groundTool, p, { reverse, texture })) return note('Na mapie jest już za dużo różnych nawierzchni.'); groundAim = p; sculptedAt = performance.now();
}
function endSculpt() { const s = sculpt.end(); bore.follow(); if (s?.refused) note('Nad tunelami i garażami podziemnymi teren zostaje bez zmian.'); }
function moveSculpt() { if (!sculpt.stroke) return; const now = performance.now(), dt = min(.1, (now - sculptedAt) / 1000); sculptedAt = now; if (hover?.moved) { hover.moved = false; groundAim = groundUnder(wayOf(hover)) || groundAim; } sculpt.tick(dt, groundAim); }
/* the colour on the picture of the ground tells which surface of the map it is */
function takeGround(p) {
  let key = coverAt(p.x, p.z); if (!key) { const K = city.scale, t = city.at(p.x * K, p.z * K), c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(t.gm.map.image, -Math.floor((p.x + 9000) % 500 / 500 * t.S), -Math.floor((p.z + 9000) % 500 / 500 * t.S)); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; let best = 1200; for (const e of library.entries('textures')) { const h = groundColor(e.key); if (!h) continue; const d = [1, 3, 5].reduce((s, i, n) => s + (parseInt(h.slice(i, i + 2), 16) - [r, g, b][n]) ** 2, 0); if (d < best) { best = d; key = e.key; } } }
  if (!key || !library.entryOf({ type: 'textures', key })) return note('Tej nawierzchni nie ma w bibliotece.'); pickEntry({ type: 'textures', key }); note(`Pobrano: ${library.entryOf({ type: 'textures', key }).name}.`);
}
const GROUND_MARK = { lower: '#ff9d2e', restore: '#19d3ff' };
function markGround() {
  if (!hover || looking) return false; const s = sculpt.stroke, p = s ? groundAim : groundUnder(wayOf(hover)); if (!p) return false; const K = city.scale, loop = []; for (const [x, z] of sculpt.edge(p)) loop.push(x * K, city.ground(x * K, z * K) + .2 * K, z * K);
  glow.lines([loop], GROUND_MARK[groundTool] || '#ffffff', cam); let text = `${number(sculpt.heightAt(p.x, p.z))} m`; if (s?.tool == 'ramp') { const L = hypot(p.x - s.from.x, p.z - s.from.z), up = sculpt.heightAt(p.x, p.z) - s.height; text = `${number(L)} m, ${up < 0 ? 'w dół' : 'w górę'} ${number(abs(up))} m${L > 1 ? `, ${number(abs(Math.atan2(up, L)) * 180 / PI)}°` : ''}`; } return text;
}

/* ---- marks in the scene ---- */
const CUT = '#ff1f8f', MEND = '#19d3ff', ABOVE = 120; // metres the highlight reaches above the pointer
let aimed = null, pointed = [], camAt = V(), pointedBody = null, frames = 0;
/* the surface that a click would paint */
let surfaceMark = null; function pointSurface(still) {
  if (aimed && still || !still && aimed && frames % 6) return; const f = surfaceUnder(wayOf(hover)), what = !f?.o ? null : scope == 'face' ? f.key : scope == 'walls' ? 'walls' : null; aimed = f || {}; if (f?.o && surfaceMark?.o == f.o && surfaceMark.what == what && surfaceMark.g.tile == objects.tileFor(f.o)) return; surfaceMark?.g.dispose(); surfaceMark = null; pointed = []; if (!f?.o) return; const g = surfaces.shape(f.o, what); if (g) { surfaceMark = { o: f.o, what, g }; pointed = [[g, g.matrix]]; }
}
/* outline of what a click would take */
function point() {
  const still = camAt.distanceToSquared(cam.position) < 1e-4; camAt.copy(cam.position); if (!hover || busy() || looking || mode != 'objects' || tool == 'insert') { pointed = []; aimed = null; return; } if (tool == 'paint') return pointSurface(still); if (aimed && still) return; if (!still && aimed && frames % 6) return; const q = targetAt(wayOf(hover)); aimed = q || {}; const o = q?.o, id = o?.id; if (id && pointedBody?.id == id && pointedBody.o == o) return;
  pointedBody?.copy?.dispose(); pointedBody = null; pointed = []; canvas.title = ''; if (!o || tool == 'paint' && o.kind != 'building') return; if (o.k || bodies.lifted(id) || selection.includes(id)) pointed = bodies.parts([o]); else { const raw = objects.drawn(o); if (raw) { const copy = city.bodyOf(raw); pointedBody = { id, o, copy }; pointed = [[copy.mesh.geometry, copy.mesh.matrix]]; } }
}
/* the floor of the building at a point, or the ground */
const baseUnder = p => city.near(p.x, p.z).find(b => b.rings && polyIn(b, p.x, p.z))?.gd ?? city.ground(p.x, p.z);
function aimBrush() {
  const e = mode == 'objects' && tool == 'insert' && panels.chosen; if (e?.type != 'things') ghost.drop(); if (mode == 'objects' && tool == 'insert') { const q = e && e.type != 'textures' && library.entryOf(e), p = q && hover && !busy() && !looking && view.trace(wayOf(hover)); if (!p) { ghost.drop(); return false; } if (e.type == 'things') { ghost.show(e, p); return false; } const K = city.scale, r = max(1, q.N ? max(q.N[0], q.N[2]) * q.S / 2 : q.r) * K, loop = []; for (let i = 0; i < 48; i++) { const x = p.x + cos(i * PI / 24) * r, z = p.z + sin(i * PI / 24) * r; loop.push(x, city.H(x, z) + .15, z); } glow.disc(p.x, p.z, r, p.y - 2 * K, p.y + 2 * K, loop, MEND, cam, .3); return true; }
  if (boring()) { const free = hover && !looking && !bore.drag, l = bore.marks(free && brushTool == 'dig' ? boreAim(wayOf(hover)) : null, free && { x: hover.clientX, y: hover.clientY }, brushTool, carried?.aim); if (l.length) glow.lines(l, '#ffffff', cam); return l.length > 0; }
  if (mode != 'cuts' || !hover || looking) return false; const K = city.scale, { stroke } = brush, d = wayOf(hover), t = stroke && (stroke.y - cam.position.y) / d.y, hit = stroke ? t > 0 && t < 3000 && cam.position.clone().addScaledVector(d, t) : view.trace(d); if (!hit) return false;
  const p = metres(hit), r = $('size').value / 2 * K, loop = [], flat = stroke || p.y - city.H(hit.x, hit.z) > K; let low = p.y; for (let i = 0; i < 64; i++) { const x = hit.x + cos(i * PI / 32) * r, z = hit.z + sin(i * PI / 32) * r, y = city.H(x, z); low = min(low, y); loop.push(x, (flat ? p.y : y) + .15, z); } const g = brushTool == 'cut' ? gateNow() : { to: null }, foot = g.to != null && baseUnder(hit); glow.disc(hit.x, hit.z, r, g.to != null && g.from ? foot + g.from * K : low - 2 * K, g.to != null ? foot + g.to * K : p.y + ABOVE * K, loop, brushTool == 'mend' ? MEND : CUT, cam); return true;
}
function markBore() {
  const on = boring() && brushTool == 'bore' && !!bore.current, drag = bore.drag, held = drag?.kind == 'axis' ? drag.axis : null; let hot = null; if (on) { const at = bore.gizmoAt(); gizmo.show(at, null, { move: !drag || !!held && held != 'turnZ', turn: bore.point == null && (!drag || held == 'turnZ') ? 'z' : '' }); if (!drag && hover && !looking) { const w = { x: hover.clientX, y: hover.clientY }; hot = bore.under(w, gizmo.pick(cam.position, wayOf(hover))); } gizmo.mark(held || hot?.axis || null); }
  boreView.show(on, hot); profile.draw(on); if (mode != 'roads') document.body.classList.toggle('sideview', on); if (!boring()) return false; if (!on) gizmo.hide(); $('value').hidden = !drag?.moved; if (drag?.moved) { const q = bore.current.points[drag.i]; $('value').textContent = drag.kind == 'r' ? `Promień ${number(q.r)} m` : drag.kind == 'h' ? `Wysokość ${number(q.h)} m` : q ? `X ${number(q.x)}   Y ${number(-q.z)}   Z ${number(q.y ?? q.g ?? 0)}` : 'Cały tunel'; Object.assign($('value').style, { left: hover.clientX + 18 + 'px', top: hover.clientY + 16 + 'px' }); } return true;
}
let roadMarks = null; function markRoads() {
  const on = mode == 'roads'; if (!on) { roadGlow.hide(); streetProfile.draw(false); if (roadMarks) { roadDots.begin(); roadDots.end(); roadMarks = null; } return false; }
  const at = hover && !looking && !framing?.rect && { x: hover.clientX, y: hover.clientY }, way = at && wayOf(hover), { drag } = streets, l = streets.marks(way, at, roadTool), held = drag?.kind == 'axis' ? drag.axis : null, tools = streets.gizmoTools(), grips = roadTool == 'street' && !streets.many.length ? streets.gripAt() : null; if (l.length) roadGlow.lines(l, '#ffffff', cam); else roadGlow.hide();
  if (grips) gizmo.show(grips, null, { move: tools.move && (tools.only || true), turn: tools.turn }); else gizmo.hide(); const hot = !drag && at && grips ? streets.hot(at, gizmo.pick(cam.position, way)) : null; gizmo.mark(held || hot?.axis || null);
  roadMarks = true; roadDots.begin(); if (roadTool == 'draw') { for (const p of streets.drawing || []) roadDots.ball(streets.spot(p), true); if (streets.aim && at) roadDots.ball(streets.spot(streets.aim), !!(streets.aim.id || streets.aim.on || streets.aim.deck), true); } else streets.dots().forEach((p, i) => roadDots.ball(p, i == streets.point, hot?.dot == i)); roadDots.end();
  const side = streetProfile.draw(roadTool == 'street'); document.body.classList.toggle('sideview', side); const text = drag?.moved ? streets.reading() : ''; $('value').hidden = !text; if (text) { $('value').textContent = text; Object.assign($('value').style, { left: hover.clientX + 18 + 'px', top: hover.clientY + 16 + 'px' }); } return true;
}
function marks() {
  frames++; if (frames % 30 == 0) panels.refreshHues(); minimap.draw(); brush.show(); moveSculpt(); const level = mode == 'terrain' && groundTool != 'takeGround' && markGround(); if (!level && !aimBrush()) glow.hide(); bodies.tick(records); point(); const l = mode == 'objects' ? movable() : [], op = transform.op, p = op ? transform.at : l.length ? transform.pivotOf(l) : null, arrows = tool == 'move' || tool == 'select' || tool == 'insert';
  if (markRoads() | markBore()) return;
  if (p) { const doing = op?.kind || tool, able = l.some(objects.canTilt); gizmo.show(transform.world(p), op ? op.frame : onAxis(), { move: op ? doing == 'move' : arrows, turn: doing == 'turn' ? able ? 'xyz' : 'z' : !op && arrows ? 'z' : '', size: doing == 'scale' && l.some(objects.canScale), sizeZ: doing == 'scale' && l.some(o => objects.heightNow(o) != null) }); } else gizmo.hide(); gizmo.mark(op ? op.kind == 'turn' ? 'turn' + (op.axis || 'z').toUpperCase() : op.kind == 'scale' ? op.axis == 'z' ? 'sizeZ' : 'size' : op.axis || 'plane' : hover && !looking && !press ? gizmo.pick(cam.position, wayOf(hover)) : null); if (gizmo.group.visible && !op && hover && gizmo.pick(cam.position, wayOf(hover))) pointed = [];
  $('value').hidden = !op?.moved && !level; if (op?.moved || level) { $('value').textContent = level || transform.text() + (op.typed ? '  ⌨' : ''); Object.assign($('value').style, { left: (hover?.clientX ?? innerWidth / 2) + 18 + 'px', top: (hover?.clientY ?? innerHeight / 2) + 16 + 'px' }); }
}
function activeShape() { const q = activeNow(); if (!q || sliding) return []; if (!faceShape || faceShape.o != q.o || faceShape.key != q.key || faceShape.g.tile != objects.tileFor(q.o)) { const g = surfaces.shape(q.o, q.key); if (!g) return faceShape ? [[faceShape.g, faceShape.g.matrix]] : []; faceShape?.g.dispose(); faceShape = { ...q, g }; } return [[faceShape.g, faceShape.g.matrix]]; }
const viewed = () => { const far = distance(ahead()), p = cam.position.clone().addScaledVector(ahead(), far); return [metres(p), far / city.scale]; };
function drawAbove() { const { renderer } = view, auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; boreView.draw(renderer); renderer.render(above, cam); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadows; }
const draw = () => { surfaces.tick(); marks(); view.draw(); views.draw(...viewed()); drawAbove(); outline(cam, mode == 'objects' ? [...bodies.parts(records), ...activeShape()] : [], pointed); };
/* object files of the detailed tiles are fetched ahead, so that a click answers at once */
/* a click on the small map keeps about the same distance from the ground */
const minimap = createMinimap({ box: $('mini'), canvas: $('miniMap'), label: $('miniName'), place: () => free.place().split(',').map(Number), go: (x, z) => { if (!busy()) goTo(x, groundAt(x, z), z, max(80, min(700, distance(ahead()) / city.scale))); } });
let listAt = ''; function tick() { panels.paintNext(); legend(); $('place').textContent = city.err || free.place(); for (const t of city.tiles.values()) if (t.hi && !objects.ready(t.i + '_' + t.j)) objects.loadTile(t.i + '_' + t.j).catch(() => { }); if (panels.tab == 'list' && !busy() && listAt != free.place()) { listAt = free.place(); panels.refreshList(); } }

await city.editsReady; for (const [id, { text, scale, size }] of saved?.sources || []) { const k = models.get(id)?.model, s = shapes.get(k); if (s && !s.source) city.setShape(k, { ...s, source: { scale, size, packed: await packProject(text) } }); }
setMode('objects'); panels.refreshShelf(); panels.open('props'); if (city.err) note('Nie udało się wczytać zmian: ' + city.err, true); else if (saved) note('Wczytano Twoje niedokończone zmiany.');
window.demo = { sculpt, bore, streets, relief, covers, palette, view, map, cam, free, scene, step: view.step, draw, tick, models, masks, gates, shapes, textures, pictures, materials, edits, gone, objects, history, brush, library, transform, surfaces, surfaceUnder, bodies, gizmo, panels, minimap, select, selected: () => records, insert, dress, targetAt, wayOf, inView, setTool, setMode, views, setView, undo, redo, store, app };
view.run(tick, draw);
