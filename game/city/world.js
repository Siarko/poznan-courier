/* The world as objects with permanent ids, and their conversion to the rows of a tile (the keys are described in CLAUDE.md).
   Runs on the page, in the worker and in node. Metres of the map everywhere, heights above 52 m a.s.l.,
   angles in degrees clockwise from north. An id is `osm:…` (OpenStreetMap), `u:…` (added by hand) or `kind@x,z`
   for things without an id of their own, which are known by their place. */
import earcut from './earcut.js'; import { poseOf, leanOf } from './pose.js'; import { TYPES, isCurve, tilesOfCurve } from './roads.js'; import { isBridge, tilesOfBridge } from './decks.js'; import { isJunction, tilesOfJunction } from './crossroads.js';
export const FORMAT = 2, T = 500, R = 9000, NT = 36;
const { round, floor, min, max, abs, PI } = Math, dm = v => round(v * 10) / 10, near = .15;
export const homeOf = (x, z) => min(NT - 1, max(0, floor((x + R) / T))) + '_' + min(NT - 1, max(0, floor((z + R) / T)));
const corner = key => key.split('_').map(v => v * T - R);

export const WALLS = ['plaster', 'panel', 'brick', 'glass', 'metal', 'smooth'], ROOFS = ['flat', 'gabled', 'hipped'], COVERS = ['felt', 'tiles', 'dark-tiles', 'brown-tiles'];
export const FENCES = ['fence', 'wall', 'retaining_wall', 'hedge', 'guard_rail', 'city_wall', 'jersey_barrier'];
export const FURNITURE = ['bench', 'waste_basket', 'bollard', 'catenary_mast', 'pylon', 'chimney', 'mast', 'fountain'];
export const DETAILS = ['bush', 'dark_bush', 'hydrant', 'parcel_box', 'advert_column', 'billboard', 'bikes', 'carpet_frame', 'table', 'slide_tower', 'swings', 'merry_go_round', 'kiosk', 'gazebo', 'recycling_bins', 'street_box', 'info_board', 'cross', 'vending', 'flag', 'monument', 'sculpture', 'charger', 'toilet', 'flower_pot', 'sunbed', 'outdoor_gym', 'power_pole', 'gate_arm', 'flowers', 'tall_grass', 'boulder'];

/* how a number of a row turns into a property and back; rows keep angles in hundredths of a radian from south towards east */
const X = { to: (v, o) => dm(v / 10 + o[0]), from: (v, o) => round((v - o[0]) * 10) }, Z = { to: (v, o) => dm(v / 10 + o[1]), from: (v, o) => round((v - o[1]) * 10) };
const XM = { to: (v, o) => v + o[0], from: (v, o) => dm(v - o[0]) }, ZM = { to: (v, o) => v + o[1], from: (v, o) => dm(v - o[1]) };
const ROT = { to: v => dm(180 - v / 100 * 180 / PI), from: v => round((180 - v) * PI / 180 * 100) }, DM = { to: v => v / 10, from: v => round(v * 10) };
/* rows of things: key → what the first number names (or the only kind) and the rest of the row */
export const THINGS = {
  t: { kinds: ['tree'], fields: { x: XM, z: ZM } }, o: { kinds: ['lamp'], fields: { x: X, z: Z, rot: ROT } }, s: { kinds: ['traffic_light'], fields: { x: X, z: Z, rot: ROT } }, u: { kinds: ['bus_stop'], fields: { x: X, z: Z, rot: ROT } },
  c: { kinds: ['parked_car'], fields: { x: X, z: Z, rot: ROT } }, x: { kinds: ['crossing'], fields: { x: X, z: Z, rot: ROT, width: DM } }, p: { kinds: FURNITURE, typed: true, fields: { x: X, z: Z, rot: ROT, height: DM } }, z: { kinds: DETAILS, typed: true, fields: { x: X, z: Z, rot: ROT } },
};
export const KEY_OF = new Map(Object.entries(THINGS).flatMap(([key, d]) => d.kinds.map((k, i) => [k, [key, i]])));
export const placeId = o => `${o.kind}@${o.x},${o.z}`;
const rowSize = d => Object.keys(d.fields).length + (d.typed ? 1 : 0);
/* trees are one flat list, all others are lists of rows */
export function thingRows(key, rows) { if (key != 't') return rows; const o = []; for (let i = 0; i < rows.length; i += 2) o.push([rows[i], rows[i + 1]]); return o; }
const thingOf = (key, row, o) => { const d = THINGS[key], r = { kind: d.kinds[d.typed ? row[0] : 0] }; let i = d.typed ? 1 : 0; for (const f in d.fields) r[f] = d.fields[f].to(row[i++], o); return r; };
function rowOf(q, o) { const [key, type] = KEY_OF.get(q.kind), d = THINGS[key], r = d.typed ? [type] : []; for (const f in d.fields) r.push(d.fields[f].from(q[f] ?? (f == 'width' ? 6 : 0), o)); return r; }

const ringTo = (r, o) => r.map((v, i) => dm(v / 10 + o[i & 1])), ringFrom = (r, o) => r.map((v, i) => round((v - o[i & 1]) * 100) / 10);
export function buildingOf(b, o) {
  const q = { kind: 'building', outline: b.slice(9).map(r => ringTo(r, o)), height: b[0] / 10, floors: b[6] >> 2, wall: WALLS[b[1]], roof: ROOFS[b[3]], cover: COVERS[b[6] & 3], seed: b[2] };
  if (b[5]) q.from = b[5] / 10; if (b[3]) { q.roofHeight = b[4] / 10; const [x, z, u, v, a] = b[7]; q.ridge = [dm(x / 10 + o[0]), dm(z / 10 + o[1]), u / 10, v / 10, a / 1000]; } q.sits = b[8].map(v => v / 10); return q;
}
const area = r => { let s = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; s += r[i] * r[j + 1] - r[j] * r[i + 1]; } return s; };
const wound = (r, up) => { if (area(r) > 0 == up) return r; const o = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; };
/* [height of the entrance, lowest corner]; the former is the 60th percentile, so that a house on a slope is not buried */
export function sitsOn(outline, H) { const r = outline[0], h = []; for (let i = 0; i <= r.length; i += 2) h.push(H(r[i % r.length], r[i % r.length + 1])); h.sort((a, b) => a - b); const k = (h.length - 1) * .6, i = floor(k); return [h[i] + ((h[i + 1] ?? h[i]) - h[i]) * (k - i), h[0]]; }
function buildingRow(q, o, H) {
  const rings = q.outline.map((r, i) => wound(ringFrom(r, o), i == 0)), roof = q.ridge ? max(0, ROOFS.indexOf(q.roof)) : 0, sits = q.sits || sitsOn(q.outline, H); let top;
  if (roof) { const [x, z, u, v, a] = q.ridge; top = [round((x - o[0]) * 10), round((z - o[1]) * 10), round(u * 10), round(v * 10), round(a * 1000)]; } else { const holes = []; let n = 0; for (const r of rings) { if (n) holes.push(n); n += r.length / 2; } top = earcut(rings.flat(), holes); }
  return [round(q.height * 10), max(0, WALLS.indexOf(q.wall)), q.seed ?? seedOf(q.id), roof, roof ? round((q.roofHeight || 0) * 10) : 0, round((q.from || 0) * 10), max(0, COVERS.indexOf(q.cover)) + 4 * (q.floors || max(1, round(q.height / 3.2))), top, [...sits.map(v => round(v * 10)), ...(q.wallColor || q.roofColor ? [q.texture || '', q.faces || null, q.wallColor || null, q.roofColor || null] : q.faces ? [q.texture || '', q.faces] : q.texture ? [q.texture] : [])], ...rings];
}
/* looks that are drawn by lot depend on the id alone */
export function seedOf(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h >>> 0) % 997; }

export const fenceOf = (f, o) => ({ kind: 'fence', type: FENCES[f[0]], height: f[1] / 10, line: ringTo(f.slice(2), o) });
const fenceRow = (q, o) => [max(0, FENCES.indexOf(q.type)), round((q.height || 0) * 10), ...ringFrom(q.line, o)];

/* objects of one kind in a file: names of the properties once, then a row of values for each object */
export function tableOf(kind, list) { const columns = [...new Set(list.flatMap(q => Object.keys(q)))].filter(k => k != 'kind'); return { kind, columns, rows: list.map(q => { const r = columns.map(k => q[k] ?? null); while (r.at(-1) === null) r.pop(); return r; }) }; }
const fromTable = t => t.rows.map(r => { const q = { kind: t.kind }; r.forEach((v, i) => { if (v !== null) q[t.columns[i]] = v; }); return q; });
/* a file of the base → objects in the order of the rows; curves, areas and the ground are not turned into rows yet */
export function readBase(file) {
  const o = corner(file.tile), rows = { b: [], f: [] }, curves = [], areas = [];
  for (const t of file.objects) (t.kind == 'building' ? rows.b : t.kind == 'fence' ? rows.f : t.kind == 'area' ? areas : curves).push(...t.kind == 'curve' ? fromTable(t).map(expandCurve) : fromTable(t));
  /* one line of OpenStreetMap may come in several parts */
  for (const q of rows.f) q.id += '/' + q.line[0] + ',' + q.line[1];
  for (const { key, values, ids } of file.things) { const n = rowSize(THINGS[key]), l = rows[key] = []; for (let i = 0; i < values.length; i += n) { const q = thingOf(key, values.slice(i, i + n), o); q.id = ids[i / n] || placeId(q); l.push(q); } }
  return { tile: file.tile, rows, curves, areas, ground: file.ground };
}
/* points and the cross-section of a street, from left to right */
export function expandCurve(q) {
  const { nodes, xz, y, section: s, ...rest } = q, points = nodes.map((n, i) => ({ id: 'osm:n' + n, x: xz[i * 2], z: xz[i * 2 + 1], ...(y && { y: y[i] }) })), lanes = (s.forward || 0) + (s.back || 0), type = /rail|tram|narrow/.test(q.type) ? 'track' : /foot|path|steps|pedestrian/.test(q.type) ? 'walk' : q.type == 'cycleway' ? 'cycle' : 'lane';
  const strips = lanes ? [...Array(s.back).fill(-1), ...Array(s.forward).fill(1)].map(dir => ({ kind: 'lane', width: +(s.width / lanes).toFixed(3), dir })) : [{ kind: type, width: TYPES[q.type]?.[1] ?? s.width, dir: s.oneway ? 1 : 0 }]; // the base has them wider than the map draws them
  return { ...rest, points, sections: [{ at: points[0].id, on: s.on, marked: !!s.marked, strips, ...(s.shift && { shift: s.shift }), ...(s.edges && { edges: s.edges }) }] };
}

/* An edit is { id, gone: true }, { id, set: { … }, was: { … } } or a whole new object with its kind.
   Edits of base objects also carry `home`, the tile whose file has the object.
   Every object can be placed with x, z, rot (degrees clockwise) and y (height, missing or null = on the ground). Buildings and fences
   have an outline or a line; for them x, z say where the middle of that shape stands now and rot how far it is turned.
   look: [x, z] on an added thing is the place whose look it has, as trees, cars and bushes are drawn by lot from their place. */
const merge = (q, e) => { if (!e.set) return q; const r = { ...q, ...e.set }; if (e.set.outline) { if (!e.set.sits) delete r.sits; if (!e.set.ridge) delete r.ridge; } return r; };
const cm = v => round(v * 100) / 100;
export function middleOf(q) { const r = q.outline ? q.outline[0] : q.line; if (!r) return { x: q.x, z: q.z }; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = min(a, r[i]); b = max(b, r[i]); c = min(c, r[i + 1]); d = max(d, r[i + 1]); } return { x: cm((a + b) / 2), z: cm((c + d) / 2) }; }
const shaped = q => q.outline || q.line, moved = q => shaped(q) && (Number.isFinite(q.x) || q.y != null || q.outline && (q.scale ?? 1) != 1), leaning = q => !shaped(q) && Object.keys(poseOf(q)).length > 0;
/* a building or a fence with its shape moved to where it stands */
export function settle(q) {
  if (!moved(q)) return q; const m = middleOf(q), x = q.x ?? m.x, z = q.z ?? m.z, a = (q.rot || 0) * PI / 180, c = Math.cos(a), s = Math.sin(a), size = q.outline ? q.scale ?? 1 : 1, r = { ...q }, put = l => { const o = []; for (let i = 0; i < l.length; i += 2) { const u = (l[i] - m.x) * size, v = (l[i + 1] - m.z) * size; o.push(cm(x + u * c - v * s), cm(z + u * s + v * c)); } return o; }, still = x == m.x && z == m.z && !a && size == 1;
  if (q.line) { if (!still) r.line = put(q.line); return r; } if (!still) { r.outline = q.outline.map(put); if (q.ridge) r.ridge = [...put(q.ridge.slice(0, 2)), q.ridge[2] * size, q.ridge[3] * size, q.ridge[4] + a]; if (q.roofHeight) r.roofHeight = q.roofHeight * size; }
  if (q.y != null) r.sits = [q.y, q.y - (q.sits ? q.sits[0] - q.sits[1] : 0)]; else if (!still) delete r.sits; return r;
}
/* a place whose look a thing has, as the rows of tiles know it: metres from the corner of its tile */
export const lookAt = (x, z) => { const from = corner(homeOf(x, z)); return [x, z].map((v, i) => Math.fround(round((v - from[i]) * 10) / 10)); };
/* what the row of a placed object cannot say: { y, look: place in its first tile, from: corner of that tile, rot, up: metres above the ground, lean: matrix of pose.js for tilt and size } */
function ownOf(q, was, H) {
  if (q.line) return q.y != null ? { up: q.y - H((q.x ?? middleOf(q).x), (q.z ?? middleOf(q).z)) } : null; const place = q.outline ? (moved(q) ? q.outline[0] : null) : q.look || (q !== was && was.x != null ? [was.x, was.z] : null); if (!place && q.y == null && !leaning(q)) return null;
  const from = corner(tileOf(q.outline ? { outline: q.outline } : { x: (place || [q.x])[0], z: (place || [0, q.z])[1] })), own = { from, look: (place || [q.x, q.z]).map((v, i) => Math.fround(round((v - from[i]) * 10) / 10)) }; if (q.y != null && !q.outline) own.y = q.y; if (q.kind == 'tree' && q.rot) own.rot = -q.rot * PI / 180; if (leaning(q)) own.lean = leanOf(q); return own;
}
export function tileOf(q) { if (Number.isFinite(q.x) && Number.isFinite(q.z)) return homeOf(q.x, q.z); if (q.outline) { const r = q.outline[0]; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = min(a, r[i]); b = max(b, r[i]); c = min(c, r[i + 1]); d = max(d, r[i + 1]); } return homeOf((a + b) / 2, (c + d) / 2); } return q.line ? homeOf(q.line[0], q.line[1]) : homeOf(q.x, q.z); }
export const known = k => k == 'building' || k == 'fence' || KEY_OF.has(k);
const isPlace = id => id.includes('@');
/* tiles that an edit changes, from the edit alone */
export function tilesOf(e) { if (/^(landmark|stop|route):/.test(e.id)) return []; if (isCurve(e)) return tilesOfCurve(e); if (isBridge(e)) return tilesOfBridge(e); if (isJunction(e)) return tilesOfJunction(e); const s = new Set(); if (e.home) s.add(e.home); else if (isPlace(e.id)) s.add(homeOf(...e.id.split('@')[1].split(',').map(Number))); const q = e.kind ? e : e.set; if (q && (q.outline || q.line || Number.isFinite(q.x) && Number.isFinite(q.z)) && (!e.kind || known(e.kind))) s.add(tileOf(q)); return [...s]; }

/* D: rows of a tile; bases: files of the base by tile, for this one and the homes of objects moved here;
   H: ground height, needed only by objects that were moved or added. Rows of other kinds pass through unchanged. */
export function compileTile(key, D, bases, edits, H) {
  const o = corner(key), out = { ...D }, list = { b: [], f: [] }; for (const k in THINGS) list[k] = [];
  eachObject(key, bases, edits, (q, was) => { const k = keyOf(q), s = settle(q), row = k == 'b' ? seated(buildingRow(s, o, H), s, q) : k == 'f' ? fenceRow(s, o) : rowOf(q, o), own = q !== was || q.look || q.x != null && shaped(q) || q.y != null || leaning(q) || moved(q) ? ownOf(q, was, H) : null; if (own) row.own = own; list[k].push(row); });
  const trees = list.t.filter(r => r.own); if (trees.length) out.ownTrees = new Map(trees.map(r => [r.join(), r.own])); for (const k in list) if (k in D || list[k].length) out[k] = k == 't' ? list[k].flat() : list[k]; return out;
}
/* fresh: the building was set on the ground as H has it, others stand as in the base */
const seated = (row, s, q) => { row.fresh = !s.sits || q.y != null; return row; };
/* the row of one building without the rest of its tile */
export function buildingAlone(key, q, was, H) { const row = buildingRow(settle(q), corner(key), H), own = q !== was || moved(q) ? ownOf(q, was, H) : null; if (own) row.own = own; return row; }
const keyOf = q => q.kind == 'building' ? 'b' : q.kind == 'fence' ? 'f' : KEY_OF.get(q.kind)[0];
/* calls take(object, the same object of the base) for everything that stands on a tile now; added objects are their own base */
export function eachObject(key, bases, edits, take) {
  const left = new Map(edits.map(e => [e.id, e])), places = edits.filter(e => isPlace(e.id)).map(e => { const [k, p] = e.id.split('@'), [x, z] = p.split(',').map(Number); return { e, k, x, z }; });
  const editOf = q => left.get(q.id) || (isPlace(q.id) && places.length ? places.find(p => p.k == q.kind && abs(p.x - q.x) < near && abs(p.z - q.z) < near)?.e : null);
  for (const [home, file] of bases) for (const k in file.rows) for (const q of file.rows[k]) { const e = editOf(q); if (!e) { if (home == key) take(q, q); continue; } if (e.gone) continue; const r = merge(q, e); if (e.set && (r.x !== q.x || r.z !== q.z || r.outline !== q.outline) ? tileOf(r) == key : home == key) take(r, q, e); }
  for (const e of edits) if (e.kind && !e.gone && known(e.kind) && tileOf(e) == key) take(e, e, e);
}
