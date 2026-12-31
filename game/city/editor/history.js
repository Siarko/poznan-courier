import { SIDE, gone, folders, masks, gates, models, objects, shapes, textures, materials, packMask, unpackMask } from '../edits.js'; import { relief, covers, palette } from '../relief.js'; import { linings, portals } from '../tunnel-styles.js'; import { kinds } from '../street-kinds.js'; import { spans } from '../bridge-styles.js';
const LONGEST = 200, R = 9000;
/* the numbers given by edits.js do not count as a difference */
const same = (a, b) => a == b || !!a && !!b && [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => k == 'rev' || k == 'slot' || a[k] === b[k]);
const differing = (now, then) => [...new Set([...now.keys(), ...then.keys()])].filter(k => !same(now.get(k), then.get(k)));
export const areaOf = keys => { const r = [1e9, 1e9, -1e9, -1e9]; for (const k of keys) { const [i, j] = k.split('_').map(q => q * 500 - R); r[0] = Math.min(r[0], i); r[1] = Math.min(r[1], j); r[2] = Math.max(r[2], i + 500); r[3] = Math.max(r[3], j + 500); } return r; };

/* One history for all tools. begin(name) comes before a change; keep(tile) before the first change of its mask within the step. */
export function createHistory({ city, changed }) {
  const past = [], future = [], packed = k => [k, ...[masks, gates].map(l => l.has(k) ? packMask(l.get(k)) : null)];
  const now = (name, keys) => ({ name, models: new Map(models), shapes: new Map(shapes), textures: new Map(textures), materials: { ...materials }, folders: { ...folders }, linings: new Map(linings), portals: new Map(portals), kinds: new Map(kinds), spans: new Map(spans), objects: [...objects.values()], relief: new Map(relief), covers: new Map(covers), palette: [...palette], masks: keys.map(packed), sites: gone.sites, fences: gone.fences });
  function restore(s) {
    Object.assign(folders, s.folders); kinds.clear(); for (const [k, q] of s.kinds) kinds.set(k, q);
    const looks = differing(textures, s.textures), shaped = differing(shapes, s.shapes), placed = differing(models, s.models);
    for (const id of placed) if (!s.models.has(id)) city.removeModel(id); for (const k of shaped) city.setShape(k, s.shapes.get(k) || null); for (const id of placed) if (s.models.has(id)) city.addModel(id, s.models.get(id));
    if (looks.length || !same(materials, s.materials)) city.setTextures(looks.map(k => [k, s.textures.get(k) || null]), s.materials);
    { const news = (now, then) => differing(now, then).map(k => [k, then.get(k) || null]), l = news(linings, s.linings), p = news(portals, s.portals), b = news(spans, s.spans); if (l.length || p.length || b.length) city.setStyles(l, p, b); }
    if (s.objects.length != objects.size || s.objects.some(q => objects.get(q.id) != q)) city.setObjects(s.objects); if (s.sites != gone.sites || s.fences != gone.fences) city.setGone(s);
    const ground = [...new Set([...relief.keys(), ...s.relief.keys()])].filter(k => relief.get(k) != s.relief.get(k)), spots = [...new Set([...covers.keys(), ...s.covers.keys()])].filter(k => covers.get(k) != s.covers.get(k)); if (spots.length) city.setCovers(spots.map(k => [k, s.covers.get(k) || null]), s.palette); if (ground.length) city.setRelief(ground.map(k => [k, s.relief.get(k) || null]));
    for (const [k, runs, heights] of s.masks) { masks.set(k, runs ? unpackMask(runs) : new Uint8Array(SIDE * SIDE)); if (heights) gates.set(k, unpackMask(heights, SIDE * SIDE, Uint16Array)); else gates.delete(k); } const keys = s.masks.map(q => q[0]); if (keys.length) city.applyCuts(areaOf(keys), keys);
  }
  const step = (from, to) => { const s = from.pop(); if (!s) return null; to.push(now(s.name, s.masks.map(q => q[0]))); restore(s); changed(); return s.name; };
  return {
    past, future,
    begin(name) { past.push(now(name, [])); if (past.length > LONGEST) past.shift(); future.length = 0; },
    keep(key) { const l = past.at(-1).masks; if (!l.some(q => q[0] == key)) l.push(packed(key)); },
    undo: () => step(past, future), redo: () => step(future, past),
  };
}
