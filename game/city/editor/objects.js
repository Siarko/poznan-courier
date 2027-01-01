import { SITES, isBridge, replaced } from '../landmarks.js';
import { readData } from '../data-source.js'; import { readBase, eachObject, settle, middleOf, tileOf, tilesOf, homeOf, known, THINGS, FENCES } from '../world.js';
import { THINGS as SMALL, SIDE, CELL, gone, masks, models, folders, objects, objectsAt, shapes, cutAt, gates, gateAt, spanOf, WALLS as HOLES, siteOf, siteHome, angleOf, landmarkOf } from '../edits.js';
import { poseOf, UPRIGHT, tilted, matrixOf, anglesOf, times, across } from '../pose.js';
import { voxelizeBuilding } from '../building-model.js'; import { Voxels, hexOf } from '../voxels.js';
import { FH } from '../tile.js';
import { KIND_NAMES, groupOf, newId } from './names.js'; import { outlineIn, roofFor } from './footprint.js';
const R = 9000, T = 500, { hypot, abs, round, floor } = Math, cm = v => round(v * 100) / 100, SITE_KEYS = Object.keys(SITES).filter(k => !isBridge(k)), UNSEEN = ['fountain', 'traffic_light', 'crossing'], TALL = ['pylon', 'chimney', 'mast'], VARIED = ['tree', 'parked_car', 'bush', 'dark_bush', 'flowers', 'tall_grass', 'boulder'];
const SMALL_KEYS = { tree: 't', lamp: 'o', bus_stop: 'u', parked_car: 'c', bench: 'b', waste_basket: 'k', bollard: 'l', catenary_mast: 'x', ...Object.fromEntries(THINGS.z.kinds.map((k, i) => [k, 'z' + i])) };
export const turned = v => ((round(v * 10) % 3600 + 3600) % 3600) / 10;

/* Everything that can be selected, described the same way:
   { id, kind, group, name, x, z, y (null = on the ground), rot, pitch, roll, scale (pose.js), first: the same four on the map before any change (null for added ones), q: the object as in world.js, edit, tile }.
   Records are made anew after every change; the id stays. */
export function createObjects({ city, history, changed, titleOf = o => o.name, replacedBy = () => { } }) {
  const files = new Map(), loading = new Map(), lists = new Map(), solids = new WeakMap();
  function load(key) {
    if (files.has(key)) return Promise.resolve(); if (!loading.has(key)) loading.set(key, readData(`base/${key}.json`).then(readBase).then(f => { files.set(key, f); }).finally(() => loading.delete(key))); return loading.get(key);
  }
  const homesOf = key => [key, ...(objectsAt.get(key) || []).map(e => e.home).filter(Boolean)], ready = key => homesOf(key).every(k => files.has(k)), loadTile = key => Promise.all(homesOf(key).map(load));
  const record = (o, key) => ({ ...o, group: groupOf(o.kind), tile: key, y: o.y ?? null, rot: turned(o.rot || 0), pitch: o.pitch || 0, roll: o.roll || 0, scale: o.scale ?? 1 });
  /* objects of a tile except landmarks and placed models, or null while its file is on the way */
  function list(key) {
    const edits = objectsAt.get(key) || [], old = lists.get(key); if (old && old.edits.length == edits.length && old.edits.every((e, i) => e == edits[i]) && old.masks == masks.get(key)) return old.records; if (!ready(key)) return null;
    const records = [], byId = new Map(), bases = new Map(homesOf(key).map(k => [k, files.get(k)]));
    eachObject(key, bases, edits, (q, was, edit) => {
      if (UNSEEN.includes(q.kind)) return; const first = edit == was && edit ? null : { ...middleOf(was), y: null, rot: was.outline || was.line ? 0 : was.rot || 0 }, m = q.x != null ? q : middleOf(q); if (!edit?.kind && !edit?.set && !q.outline && !q.line && cutAt(m.x, m.z) & SMALL) return;
      const o = record({ id: q.id, kind: q.kind, name: q.kind == 'fence' ? KIND_NAMES[q.type] : KIND_NAMES[q.kind], x: m.x, z: m.z, y: q.y, rot: q.rot, ...poseOf(q), first, q, was, edit, home: edit?.home || (first && key) }, key); records.push(o); byId.set(o.id, o);
    });
    lists.set(key, { edits, masks: masks.get(key), records, byId }); return records;
  }
  function landmark(k) { const s = SITES[k], h = siteHome(k); return record({ id: 'landmark:' + k, kind: 'landmark', name: s.n, x: s.x, z: s.z, y: s.y, rot: angleOf(s), ...poseOf(s), first: { x: h.x, z: h.z, y: h.y ?? null, rot: angleOf(h) }, q: s, edit: objects.get('landmark:' + k), k }, homeOf(s.x, s.z)); }
  function model(id) { const m = models.get(id); return record({ id: 'u:' + id, kind: 'model', name: shapes.get(m.model)?.name || SITES[landmarkOf(m.model)]?.n || 'Model', ...m, first: null, q: m, edit: m, k: siteOf(id) }, homeOf(m.x, m.z)); }
  const signal = (x, z, y) => record({ id: `signal@${cm(x)},${cm(z)}`, kind: 'traffic_light', name: KIND_NAMES.traffic_light, fixed: true, x, z, y, rot: 0, first: { x, z, y, rot: 0 } }, homeOf(x, z));
  /* traffic lights of a detailed tile */
  const signals = t => { const a = t.pr?.s?.a || [], l = []; for (let i = 0; i < a.length; i += 4) l.push(signal(a[i] + t.i * T - R, a[i + 1] + t.j * T - R, a[i + 3])); return l; };
  function get(id) {
    if (id.startsWith('landmark:')) { const k = landmarkOf(id); return SITES[k] && !gone.sites.has(k) ? landmark(k) : null; } if (id.startsWith('u:') && models.has(id.slice(2))) return model(id.slice(2)); if (id.startsWith('signal@')) { const [x, z] = id.slice(7).split(',').map(Number); return cutAt(x, z) & SMALL ? null : signal(x, z, null); }
    const e = objects.get(id); if (e) { if (e.gone) return null; for (const k of tilesOf(e)) { const o = list(k) && lists.get(k).byId.get(id); if (o) return o; } return null; } for (const [k, l] of lists) if (l.byId.has(id)) return list(k) && lists.get(k).byId.get(id) || null; return null;
  }

  /* ---- between records and what is drawn ---- */
  const tileFor = o => { const [i, j] = o.tile.split('_').map(Number); for (const t of city.tiles.values()) if (t.i == i && t.j == j) return t.ok ? t : null; return null; };
  const same = (m, b) => { const K = city.scale, d = hypot((b.x0 + b.x1) / 2 / K - m.x, (b.z0 + b.z1) / 2 / K - m.z); return d < .2 ? d + abs((b.y1 - b.gd) / K - m.height) * .1 : 9; };
  const spotOf = o => ({ ...middleOf(settle(o.q)), height: o.q.height });
  function ofBuilding(b) { b = b.whole || b; const key = b.t.i + '_' + b.t.j, l = list(key); if (!l) return null; const old = solids.get(b); if (old && l.includes(old)) return old; let best = null, d = 1; for (const o of l) if (o.kind == 'building') { if (abs(o.x - (b.x0 + b.x1) / 2 / city.scale) > 60) continue; const e = same(spotOf(o), b); if (e < d) { d = e; best = o; } } if (best) solids.set(b, best); return best; }
  const offLine = (l, x, z) => { let m = 1e9; for (let i = 2; i < l.length; i += 2) { const dx = l[i] - l[i - 2], dz = l[i + 1] - l[i - 1], t = Math.min(1, Math.max(0, ((x - l[i - 2]) * dx + (z - l[i - 1]) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, hypot(l[i - 2] + dx * t - x, l[i - 1] + dz * t - z)); } return m; };
  /* q: as returned by city.pick() */
  function ofThing(q) {
    if (q.kind == 's') return signal(q.x, q.z, q.y / 1); const l = list(q.t.i + '_' + q.t.j); if (!l) return null; let best = null, d = .3; for (const o of l) { const e = q.kind == 'f' ? o.kind == 'fence' && abs(o.x - q.x) < 700 ? offLine(settle(o.q).line, q.x, q.z) : 9 : SMALL_KEYS[o.kind] == q.kind ? hypot(o.x - q.x, o.z - q.z) : 9; if (e < d) { d = e; best = o; } } return best;
  }
  const ofTall = (x, z) => list(homeOf(x, z))?.find(o => TALL.includes(o.kind) && hypot(o.x - x, o.z - z) < 2.5) || null;
  /* what city.bodyOf() needs to copy an object, or null when it is not drawn in detail now */
  function drawn(o) {
    const t = tileFor(o), K = city.scale; if (!t) return null; if (o.kind == 'building') { const m = spotOf(o); let best = null, d = 1; for (const b of t.sol) if (b.rings && !b.gone) { const e = same(m, b); if (e < d) { d = e; best = b; } } return best && { kind: 'building', b: best, y: best.gd / K }; }
    if (o.kind == 'fence') { const l = settle(o.q).line, b = t.fences?.find(b => !b.gone && offLine(l, b.x / K, b.z / K) < .1); return b ? { kind: 'f', t, b } : null; } const k = o.fixed ? 's' : SMALL_KEYS[o.kind]; return k ? city.thingAt(k, o.x, o.z) : null;
  }
  /* the height at which an object stands, in metres of the map */
  function heightOf(o) { if (o.y != null) return o.y; if (o.k) { const l = city.lm.L[o.k]; if (l?.ready) return l.gy; } const K = city.scale; return (o.kind == 'fence' ? null : drawn(o)?.y) ?? city.ground(o.x * K, o.z * K) / K; }

  const TALLEST = { pylon: 32, chimney: 45, mast: 28 }, LIMITS = o => o.kind == 'fence' ? [.4, 6] : o.kind == 'building' ? [1, 300] : [3, 300], within = (v, [a, b]) => Math.min(b, Math.max(a, v));
  /* height of what can be made taller by itself, or null */
  const heightNow = o => o.kind == 'building' ? o.q.height : o.kind == 'fence' ? o.q.height > .3 ? o.q.height : FH[FENCES.indexOf(o.q.type)] : TALLEST[o.kind] ? o.q.height > 2 ? o.q.height : TALLEST[o.kind] : null;
  const canTilt = o => !o.fixed && (o.kind == 'building' || heightNow(o) == null), canScale = o => !o.fixed, outlined = o => o.kind == 'building';
  /* what changes when an object gets `wide` times wider and `tall` times taller; things of one piece keep their proportions */
  function sized(o, wide, tall, height = heightNow(o)) {
    if (!canScale(o)) return {}; if (height == null) { const f = wide == 1 ? tall : wide; return { scale: within(round(o.scale * f * 1e3) / 1e3, [.05, 20]) }; } const r = {}; if (outlined(o) && wide != 1) r.scale = within(round(o.scale * wide * 1e3) / 1e3, [.05, 20]);
    if (tall != 1) { r.height = within(round(height * tall * 10) / 10, LIMITS(o)); if (outlined(o)) r.floors = storeys(o, r.height); } return r;
  }
  /* a building made taller gets more storeys, not taller windows */
  const storeys = (o, height) => Math.max(1, Math.min(90, round(height * (o.q.floors || 1) / o.q.height)));

  /* ---- changes, each one step of the history ---- */
  const swapped = new Map(); // buildings that became models in this step
  function write(next, lost = null) {
    const m = new Map(objects); for (const [id, e] of next) e ? m.set(id, e) : m.delete(id);
    if (swapped.size || lost?.size) for (const g of groups()) { if (!m.has(g.id)) continue; const items = g.items.filter(id => !lost?.has(id)).map(id => swapped.get(id) || id); if (items.length < 2) m.delete(g.id); else if (items.some((id, i) => id != g.items[i])) m.set(g.id, { ...g, items }); } swapped.clear(); city.setObjects([...m.values()]);
  }
  /* ---- groups: { id, kind: 'group', name, items: ids, tiles: whose files know the items }; an object is in one at most ---- */
  const groups = () => [...objects.values()].filter(q => q.kind == 'group'), groupAt = id => groups().find(g => g.items.includes(id)) || null, tilesOfGroup = g => [...new Set([...g.tiles, ...g.items.flatMap(id => objects.has(id) ? tilesOf(objects.get(id)) : [])])];
  /* get() knows only the items of tiles that were listed */
  const loadGroup = async g => { await Promise.all(tilesOfGroup(g).map(loadTile)); tilesOfGroup(g).forEach(list); };
  const grouped = (list, name) => ({ id: 'u:' + newId(), kind: 'group', name, items: list.map(o => o.id), tiles: [...new Set(list.map(o => o.home || o.tile))] });
  function group(list) { const l = list.filter(o => !o.fixed); if (l.length < 2) return null; let n = 1; while (groups().some(g => g.name == 'Grupa ' + n)) n++; const g = grouped(l, 'Grupa ' + n); history.begin('Zgrupowanie'); write([], new Set(g.items)); write([[g.id, g]]); changed(); return g; }
  function ungroup(l) { if (!l.length) return; history.begin('Rozgrupowanie'); write(l.map(g => [g.id, null])); changed(); }
  function renameGroup(g, name) { history.begin('Nazwa grupy'); write([[g.id, { ...g, name }]]); changed(); }
  function editFor(o, p) {
    const at = { x: cm(p.x), z: cm(p.z), y: p.y == null ? null : cm(p.y), rot: turned(p.rot) }, more = {}; for (const k in UPRIGHT) more[k] = p[k] ?? UPRIGHT[k]; for (const k of ['height', 'floors']) if (p[k] != null) more[k] = p[k]; if (!o.first) { const r = { ...o.edit, ...at, ...more }; for (const k in UPRIGHT) if (r[k] == UPRIGHT[k]) delete r[k]; return r; } const { x, z, y, rot, ...set } = o.edit?.set || {}, { x: _, z: __, y: ___, rot: ____, ...was } = o.edit?.was || {}, f = o.first;
    if (set.outline || abs(at.x - f.x) > .004 || abs(at.z - f.z) > .004) { set.x = at.x; set.z = at.z; was.x = f.x; was.z = f.z; } if (abs(at.rot - turned(f.rot)) > .04) { set.rot = at.rot; was.rot = f.rot; } if (at.y !== f.y) { set.y = at.y; was.y = f.y; } for (const k in more) { const v = UPRIGHT[k] ?? o.was?.[k] ?? null; if (more[k] === v) { delete set[k]; delete was[k]; } else { set[k] = more[k]; was[k] = v; } } if (o.id.includes('@')) was.rot = f.rot /* newer map data may not have this thing any more */; return Object.keys(set).length ? { id: o.id, ...(o.home && { home: o.home }), set, was } : null;
  }
  /* Puts a model of voxels in the place of a building, within a step already begun; returns the edit that takes the building away.
     p: as in place(); p.along: its angles are counted from the walls, not from the axes the building has on the map */
  function solidify(o, p = null) {
    const K = city.scale, H = (x, z) => city.ground(x * K, z * K) / K, foot = heightOf(o), { rot, ...v } = voxelizeBuilding(o.q, o.was || o.q, { x: o.x, z: o.z, H, base: foot, pixels: city.wallPixels, open: (masks.size || gates.size) && o.q === o.was ? (x, z) => { const g = gateAt(x, z); return cutAt(x, z) & HOLES ? [-1e4, 1e4] : g ? spanOf(g, foot).map(v => v - foot) : null; } : null }), id = newId(), key = newId(), y = p ? p.y ?? null : o.y;
    const at = !p || !tilted(p) || p.along ? { rot: p?.rot != null ? rot + p.rot - o.rot : rot, pitch: p?.pitch || 0, roll: p?.roll || 0 } : anglesOf(times(times(matrixOf(p), across(matrixOf({ rot: o.rot }))), matrixOf({ rot }))); city.setShape(key, { name: titleOf(o), author: 'OpenStreetMap', licence: 'ODbL', building: true, ...v }); if (folders.models) folders.models = folders.models.map(f => f.id == 'buildings' ? { ...f, items: [...f.items, 'models:' + key] } : f);
    city.addModel(id, { model: key, x: cm(p?.x ?? o.x), z: cm(p?.z ?? o.z), y, ...poseOf({ ...at, scale: p?.scale ? p.scale / o.scale : 1 }), rot: turned(at.rot) });
    /* on the ground a model stands at the average height around it, a building at that of its door */
    if (y == null) { const s = SITES[siteOf(id)], l = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) l.push(H(o.x + i * s.r * .4, o.z + j * s.r * .4)); const up = round((foot - l.reduce((a, b) => a + b) / 9) / v.S); if (up) city.setShape(key, { ...shapes.get(key), lo: [v.lo[0], v.lo[1] + up, v.lo[2]] }); }
    swapped.set(o.id, 'u:' + id); replacedBy(o.id, 'u:' + id); return o.first ? { id: o.id, home: o.home, gone: true } : null;
  }
  /* a landmark or its copy gets a shape of its own; returns the id of the model, or null while its voxels are on the way */
  function release(o) {
    const l = city.lm.L[o.k]; if (!l) return null; const from = o.kind == 'model' ? landmarkOf(o.q.model) : o.k, id = o.kind == 'model' ? o.id.slice(2) : newId(), key = newId(), v = new Voxels({ S: l.S, lo: l.lo, N: l.N, cells: l.cells, pal: l.pal.slice(4).map(hexOf), kinds: l.ty.slice(4) }).shape();
    city.setShape(key, { name: o.name, author: '', licence: '', from, ...v }); if (folders.models) folders.models = folders.models.map(f => f.id == 'landmarks' ? { ...f, items: [...f.items, 'models:' + key] } : f); city.addModel(id, { model: key, x: o.x, z: o.z, y: o.y, rot: o.rot, ...poseOf(o) }); if (o.kind == 'model') return o.id;
    swapped.set(o.id, 'u:' + id); replacedBy(o.id, 'u:' + id); write(o.edit ? [[o.id, null]] : []); city.setGone({ ...gone, sites: [...gone.sites, o.k] }); return 'u:' + id;
  }
  /* returns the id of the model */
  function toModel(o) { if (o.kind != 'building' && !city.lm.L[o.k]) return null; history.begin('Zamiana na model'); let id; if (o.kind == 'building') { const edit = solidify(o); id = swapped.get(o.id); write([[o.id, edit]]); } else id = release(o); changed(); return id; }
  /* changes: [[record, { x, z, y, rot, pitch, roll, scale, and height, floors when they change }]] */
  function place(changes, name = 'Przesunięcie') { history.begin(name); const next = []; for (const [o, p] of changes) { if (o.fixed) continue; if (o.kind == 'building' && tilted(p)) next.push([o.id, solidify(o, p)]); else if (o.kind == 'model') city.addModel(o.id.slice(2), { model: o.q.model, x: cm(p.x), z: cm(p.z), y: p.y == null ? null : cm(p.y), rot: turned(p.rot), ...poseOf(p) }); else next.push([o.id, editFor(o, p)]); } if (next.length) write(next); changed(); }
  /* other properties: height, floors, wall, cover, texture… */
  function set(list, change, name = 'Zmiana budynku') {
    history.begin(name); write(list.filter(o => o.q && !o.k).map(o => { const props = typeof change == 'function' ? change(o) : change; if (!o.first) return [o.id, { ...o.edit, ...props }]; const next = { ...o.edit?.set }, was = { ...o.edit?.was }; for (const k in props) { const place = k == 'x' || k == 'z', v = place ? o.first[k] : o.was[k] ?? null; if (props[k] === v && !place) { delete next[k]; delete was[k]; } else { next[k] = props[k]; was[k] = v; } } return [o.id, Object.keys(next).length ? { id: o.id, home: o.home, set: next, was } : null]; })); changed();
  }
  /* rings: the outline as it should be on the map; returns false when the roof no longer fits and became flat */
  function reshape(o, rings, { faces = o.q.faces, name = 'Zmiana obrysu' } = {}) {
    const p = outlineIn(o.q, rings), pitched = o.q.ridge && o.q.roof != 'flat', roof = pitched && roofFor(p.outline, o.q.roof, { along: o.q.ridge[4], height: o.q.roofHeight }); set([o], { ...p, ...(pitched && (roof || roofFor(p.outline, 'flat'))), ...((faces || o.q.faces) && { faces: faces || null }) }, name); return !pitched || !!roof;
  }
  /* another look by lot, the shape stays; again(kind, shape) gives a place with such a look */
  const lookOf = o => o.q.look || [o.was.x, o.was.z], varied = o => !o.k && !o.fixed && VARIED.includes(o.kind);
  function relook(list, again) { set(list.filter(varied), o => ({ look: again(o.kind, city.shapeOf({ kind: o.kind, look: lookOf(o) })) }), 'Zmiana wyglądu'); }
  function remove(list, name = 'Usunięcie') {
    history.begin(name); const next = [], sites = [], holes = new Set(); for (const o of list) { if (o.kind == 'model') city.removeModel(o.id.slice(2)); else if (o.kind == 'landmark') { sites.push(o.k); if (o.edit) next.push([o.id, null]); } else if (o.fixed) { const u = floor((o.x + R) / CELL), v = floor((o.z + R) / CELL), k = floor(u / SIDE) + '_' + floor(v / SIDE); history.keep(k); const m = masks.get(k)?.slice() || new Uint8Array(SIDE * SIDE); m[v % SIDE * SIDE + u % SIDE] |= SMALL; masks.set(k, m); holes.add(k); city.applyCuts([o.x, o.z, o.x, o.z], [k]); } else next.push([o.id, o.first ? { id: o.id, home: o.home, gone: true } : null]); }
    const lost = new Set(list.map(o => o.id)); if (next.length || groups().some(g => g.items.some(id => lost.has(id)))) write(next, lost); if (sites.length) city.setGone({ ...gone, sites: [...gone.sites, ...sites] }); changed();
  }
  /* a copy of an object that may be kept after the original is gone */
  function template(o) {
    if (o.fixed) return null; const at = { x: o.x, z: o.z, y: o.y, rot: o.rot, ...poseOf(o) }; if (o.k) return { kind: 'model', model: o.kind == 'model' ? o.q.model : 'landmark:' + o.k, ...at }; const { id, home, sits, set, was, ...q } = o.q; if (!q.outline && !q.line) q.look ||= lookOf(o); if (q.outline && q.seed == null) q.seed = o.q.seed; return { ...q, ...at };
  }
  /* returns the ids of what was added; of: the group that a template was taken with */
  function add(templates, name = 'Wstawienie') { history.begin(name); const next = [], ids = [], sets = new Map(); for (const { of, ...q } of templates) { const id = newId(); ids.push('u:' + id); if (of) sets.set(of, [...(sets.get(of) || []), { id: 'u:' + id, tile: homeOf(q.x, q.z) }]); if (q.kind == 'model') city.addModel(id, { model: q.model, x: cm(q.x), z: cm(q.z), y: q.y ?? null, rot: q.rot, ...poseOf(q) }); else next.push(['u:' + id, { id: 'u:' + id, ...q, x: cm(q.x), z: cm(q.z) }]); } for (const [g, l] of sets) if (l.length > 1) { const copy = grouped(l, g.name); next.push([copy.id, copy]); } if (next.length) write(next); changed(); return ids; }
  /* puts objects of the map back as they were; ids, because removed ones have no record */
  function revert(ids, name = 'Przywrócenie z mapy') {
    history.begin(name); const next = [], sites = ids.map(landmarkOf).filter(k => k && gone.sites.has(k)); for (const id of ids) { if (id.startsWith('u:') && models.has(id.slice(2))) city.removeModel(id.slice(2)); else if (objects.has(id)) next.push([id, null]); }
    const lost = new Set(ids.filter(id => id.startsWith('u:'))); if (next.length || groups().some(g => g.items.some(id => lost.has(id)))) write(next, lost); if (sites.length) city.setGone({ ...gone, sites: [...gone.sites].filter(k => !sites.includes(k)) }); changed();
  }
  const landmarks = () => SITE_KEYS.filter(k => !SITES[k].added && !SITES[k].away && !gone.sites.has(k)).map(landmark), placed = () => [...models.keys()].filter(id => SITES[siteOf(id)]).map(model);
  return {
    known: key => files.has(key), loaded: () => files.keys(), curves: key => files.get(key)?.curves || [],
    /* the object of the map that an edit changes, if its file is loaded */
    original(e) { const f = files.get(e.home); if (!f || e.kind) return null; for (const k in f.rows) { const q = f.rows[k].find(q => q.id == e.id); if (q) return q; } return null; },
    list, load, loadTile, ready, get, tileFor, ofBuilding, ofThing, ofTall, drawn, heightOf, heightNow, canTilt, canScale, sized, storeys, place, toModel, set, reshape, group, ungroup, renameGroup, groups, groupAt, loadGroup, remove, relook, varied, template, add, revert, landmarks, placed, landmark, model, signals,
    /* a building whose place is taken by a landmark is in the data but not on the map */
    shown: o => o.kind != 'building' || !!o.edit || !replaced([, , , , , , , , , o.q.outline[0].map(v => v * 10)], 0, 0, SITE_KEYS),
    of(l) { return l.s.added ? model(l.s.added) : isBridge(l.k) ? null : landmark(l.k); },
  };
}
