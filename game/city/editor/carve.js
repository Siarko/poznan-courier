import * as THREE from 'three';
import { Voxels, hull, weave } from '../voxels.js';
import { SITES } from '../landmarks.js';
import { models, shapes, siteOf } from '../edits.js';
import { newId, counted } from './names.js';
const { floor, max, min, round, abs } = Math, REST = 4000 /* ms without a change after which the other copies follow */, PREVIEW = 6e4, WIDEST = 240, TINT = { add: '#19d3ff', remove: '#ff1f8f', paint: '#ffffff' };
export const FINISHES = ['gładka', 'ciosy kamienia', 'cegła', 'dachówka', 'szyba', 'świeci w nocy', 'miedź'], MOST_BRUSH = 40;

/* Editing of a model voxel by voxel, where it stands. A building or a landmark becomes a model first.
   While it lasts the model is drawn by this tool, and the city gets the new shape after a moment of rest, all in one step of the history. */
export function createCarve({ scene, city, cam, objects, history, library, note, changed, refresh, done }) {
  let s = null, leaving = null, seen = ''; const M = new THREE.Matrix4(), O = new THREE.Vector3(), D = new THREE.Vector3(), woven = new Map();
  const own = { op: 'remove', form: 'cube', size: 1, alike: true, sides: [], hex: '#a4603f', kind: 0, texture: null, everywhere: false, scope: 'all' };
  const ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false, toneMapped: false })); ghost.frustumCulled = false; ghost.visible = false;
  const copies = () => s ? [...models.values()].filter(m => m.model == s.key).length : 0, site = () => siteOf(s.id);

  function draw() { const { v, group, meshes } = s; for (const k of v.dirty) { const old = meshes.get(k); if (old) { group.remove(old); old.geometry.dispose(); meshes.delete(k); } const d = v.mesh(k); if (d) { const m = city.lm.piece(d, v.S); group.add(m); meshes.set(k, m); m.updateMatrixWorld(true); } } v.dirty.clear(); }
  const clear = q => { scene.remove(q.group); for (const m of q.meshes.values()) m.geometry.dispose(); if (leaving == q) leaving = null; };
  /* o: record; made: it was put on the map for this, and goes when nothing has been done with it */
  function start(o, made = null) {
    if (s) stop(false); let step = made; if (o.kind != 'model' || o.q.model.startsWith('landmark:')) { const id = objects.toModel(o); if (!id) return note('Ten model jeszcze się wczytuje. Spróbuj za chwilę.'); step = history.past.at(-1); o = objects.get(id); }
    const id = o.id.slice(2), key = o.q.model, shape = shapes.get(key); if (leaving) { clear(leaving); } s = { id, key, was: shape, v: new Voxels(shape), group: new THREE.Group(), meshes: new Map(), made: step, step: null, saved: 0, touched: 0, placed: false }; s.group.add(ghost); own.scope = 'all'; own.texture = null; const [first] = s.v.used(); if (first != null) take(first); draw(); scene.add(s.group); city.lm.veil(site()); place(); refresh(); return true;
  }
  function place() { if (SITES[site()]) s.placed = !!city.lm.stand(s.group, SITES[site()]); s.group.visible = s.placed; }
  /* a new model: a block of one metre */
  function fresh(p, S) {
    const n = max(1, round(1 / S)), h = floor(n / 2), v = new Voxels({ S, lo: [-h, 0, -h], N: [n, n, n], pal: ['#c9c3b8'], cells: new Uint8Array(n ** 3).fill(4) }), key = newId(), names = new Set([...shapes.values()].map(q => q.name)); let name = 'Mój model'; for (let i = 2; names.has(name); i++) name = 'Mój model ' + i;
    history.begin('Nowy model z kostek'); city.setShape(key, { name, author: '', licence: '', ...v.shape() }); const id = newId(); city.addModel(id, { model: key, x: round(p.x * 100) / 100, z: round(p.z * 100) / 100, y: null, rot: 0 }); changed(); start(objects.get('u:' + id), history.past.at(-1)); own.op = 'add'; refresh();
  }
  const ended = () => { ghost.visible = false; ghost.removeFromParent(); seen = ''; };
  /* the drawn model stays until the city has its own */
  function stop(pick = true) {
    if (!s) return; if (s.v.stroke) up(); commit(); const q = s, { id } = q, top = history.past.at(-1), idle = !q.step && q.made && top == q.made; ended(); s = null; if (leaving) clear(leaving); city.lm.veil(null);
    if (idle) { history.undo(); history.future.pop(); clear(q); done(null); return; } if (q.v.used().length == 0 && objects.get('u:' + id)) { objects.remove([objects.get('u:' + id)]); clear(q); done(null); return note('Nie została żadna kostka, więc model zniknął z mapy. Ctrl+Z cofa.'); }
    leaving = q; q.site = siteOf(id); done(pick ? 'u:' + id : null);
  }
  /* gives up what was done since the start */
  function abandon() { if (!s) return; const q = s; if (q.v.stroke) q.v.end(); ended(); s = null; city.lm.veil(null); clear(q); const top = history.past.at(-1); if (top && (top == q.step || top == q.made)) { history.undo(); history.future.pop(); } done(models.has(q.id) ? 'u:' + q.id : null); }
  function commit() {
    if (!s || s.v.stroke || s.saved == s.v.version) return; const { v } = s, shape = v.shape(); s.saved = v.version; if (!shape) return; const top = history.past.at(-1); if (!s.step || top != s.step) { if (!s.step && s.made && top == s.made) s.step = s.made; else { history.begin('Edycja kostek'); s.step = history.past.at(-1); } }
    const { glass, kinds, source, ...rest } = shapes.get(s.key); if (own.scope == 'one' && !s.alone && copies() > 1) { s.key = newId(); s.alone = true; city.setShape(s.key, { ...rest, name: rest.name + ' (zmieniony)', ...shape }); city.addModel(s.id, { ...models.get(s.id), model: s.key }); } else city.setShape(s.key, { ...rest, ...shape }); changed();
  }

  /* ---- colours ---- */
  function take(id) { Object.assign(own, { hex: s.v.hex[id], kind: s.v.kinds[id], texture: null, id }); }
  function inkAt({ axis, side }) {
    const { v } = s; if (!own.texture) { const id = v.colour(own.hex, own.kind); return () => id; } const k = [own.texture, own.hex, v.S].join(); if (!woven.has(k)) { woven.clear(); const q = library.pixelsOf(own.texture, own.hex); woven.set(k, weave(q, q.w, q.h, v.S, q.tint)); } const f = woven.get(k);
    return (x, y, z) => { const a = (axis ? x : z) + .5, b = axis == 1 ? -z - .5 : y + .5, [hex, kind] = f(a * v.S * (axis == 0 ? -side : axis == 2 ? side : 1), b * v.S); return v.colour(hex, kind); };
  }
  function setInk(change) {
    if (s && own.everywhere && own.id != null && !own.texture && !('texture' in change)) { s.v.recolour(own.id, change.hex ?? own.hex, change.kind ?? own.kind); s.touched = performance.now(); draw(); } else own.id = null; Object.assign(own, change); if (change.texture && own.op == 'remove') own.op = 'paint'; refresh();
  }

  /* ---- pointing and drawing ---- */
  const rayIn = way => { M.copy(s.group.matrixWorld).invert(); O.copy(cam.position).applyMatrix4(M).divideScalar(s.v.S); D.copy(way).transformDirection(M); return [O.toArray(), D.toArray()]; };
  const opOf = other => !other ? own.op : own.op == 'add' ? 'remove' : own.op == 'remove' ? 'add' : own.op, aim = (way, op) => s.placed ? s.v.cast(...rayIn(way), op == 'add') : null;
  const list = (hit, op) => { const { v } = s, l = own.form == 'face' ? hit.ground ? [] : v.layers(v.face(hit, own.alike), hit, op, own.size) : own.form == 'box' ? v.layers(v.rectangle(hit, hit.at), hit, op, own.size) : v.brush(hit, op, own.form, own.size); return v.mirrored(l, own.sides); };
  function dab(l) { if (!s.v.dab(l, s.ink)) note('Model nie może być większy.'); draw(); }
  function down(way, other) {
    const op = opOf(other), hit = aim(way, op); if (!hit) return false; if (op == 'take') { const c = s.v.get(...hit.at); if (c) { take(c); own.op = s.before || 'paint'; refresh(); } return true; }
    const { v } = s, c = v.get(...hit.at), plain = c > 3 && ![4, 5].includes(v.kinds[c]); v.begin(op, plain ? c : null); s.ink = op == 'remove' ? null : inkAt(hit); s.hit = hit; s.last = hit.at.join(); if (own.form == 'box') s.box = hit.at; else dab(list(hit, op)); return true;
  }
  /* the voxel of the plane of the first touch under a ray */
  function onPlane(way) { const [o, d] = rayIn(way), { at, axis, side } = s.hit, t = (at[axis] + (side > 0 ? 1 : 0) - o[axis]) / d[axis]; if (!(t > 0)) return null; return at.map((v, i) => i == axis ? v : max(v - WIDEST, min(v + WIDEST, floor(o[i] + d[i] * t)))); }
  function to(way) {
    const { v } = s; if (own.form == 'face') return; if (s.box) { s.box = onPlane(way) || s.box; return; } const hit = aim(way, v.stroke.op); if (!hit || hit.at.join() == s.last) return; s.last = hit.at.join(); if (own.texture) s.ink = v.stroke.op == 'remove' ? null : inkAt(hit); dab(list(hit, v.stroke.op));
  }
  const boxed = () => s.v.mirrored(s.v.layers(s.v.rectangle(s.hit, s.box), s.hit, s.v.stroke.op, own.size), own.sides);
  function up() { const { v } = s; if (s.box) { dab(boxed()); s.box = null; } const n = v.end(); if (n) s.touched = performance.now(); if (v.full) { v.full = false; note('Model ma już 252 kolory, więc nowe zamieniają się na najbliższe.'); } refresh(); return n; }
  /* what a click would change */
  function preview(way, other) {
    const { v } = s, op = v.stroke?.op || opOf(other), hit = s.box ? s.hit : way && !(v.stroke && own.form != 'box') && op != 'take' ? aim(way, op) : null, key = hit ? [hit.at, hit.axis, hit.side, s.box, op, own.form, own.size, own.alike, own.sides, v.version].join() : ''; if (key == seen) return; seen = key; ghost.visible = false; if (!hit) return;
    const l = v.affected(s.box ? boxed() : list(hit, op), op); s.count = l.length; if (!l.length || l.length > PREVIEW) return; const pos = hull(l), { S } = v; for (let i = 0; i < pos.length; i++) pos[i] *= S; ghost.geometry.dispose(); ghost.geometry = new THREE.BufferGeometry(); ghost.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ghost.material.color.set(TINT[op]); ghost.visible = true; ghost.updateMatrixWorld(true);
  }
  const replay = f => { if (s.v.stroke) return; if (!s.v[f]()) return false; own.id = null; s.touched = performance.now(); draw(); refresh(); return true; };
  return {
    own, start, stop, abandon, fresh, commit, down, to, up, take(id) { take(id); if (own.op == 'remove' || own.op == 'take') own.op = 'paint'; refresh(); }, setInk, copies,
    set(change) { if (change.op == 'take' && own.op != 'take') s.before = own.op == 'remove' ? 'paint' : own.op; Object.assign(own, change); seen = ''; refresh(); },
    get active() { return !!s; }, get stroke() { return !!s?.v.stroke; }, get voxels() { return s?.v; }, get id() { return s && 'u:' + s.id; }, get key() { return s?.key; }, get group() { return s?.group; }, get touchedYet() { return !!s && (s.v.past.length > 0 || !!s.step); },
    undo: () => replay('undo'), redo: () => replay('redo'), size(k) { own.size = max(1, min(MOST_BRUSH, k < 1 ? min(own.size - 1, round(own.size * k)) : max(own.size + 1, round(own.size * k)))); seen = ''; refresh(); },
    reading() { if (!s?.box) return ''; const [u, v] = [0, 1, 2].filter(i => i != s.hit.axis).map(i => abs(s.box[i] - s.hit.at[i]) + 1); return `${u} × ${v}, ` + counted(s.count || 0, 'kostka', 'kostki', 'kostek'); },
    /* way: the ray under the pointer or null */
    tick(way, other) {
      if (leaving && (!SITES[leaving.site] || city.lm.L[leaving.site]?.ready)) clear(leaving); if (!s) return; if (!models.has(s.id)) { const q = s; ended(); s = null; city.lm.veil(null); clear(q); return done(null); }
      if (!s.placed) place(); preview(way, other); if (s.saved != s.v.version && !s.v.stroke && s.touched && performance.now() - s.touched > REST) commit();
    },
  };
}
