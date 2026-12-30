/* The world as objects with permanent ids, and their conversion to the rows of a tile (the keys are described in CLAUDE.md).
   Runs on the page, in the worker and in node. Metres of the map everywhere, heights above 52 m a.s.l.,
   angles in degrees clockwise from north. An id is `osm:…` (OpenStreetMap), `u:…` (added by hand) or `kind@x,z`
   for things without an id of their own, which are known by their place. */
import earcut from './earcut.js';
export const FORMAT = 2, T = 500, R = 9000, NT = 36;
const { round, floor, min, max, abs, PI } = Math, dm = v => round(v * 10) / 10, near = .15;
export const homeOf = (x, z) => min(NT - 1, max(0, floor((x + R) / T))) + '_' + min(NT - 1, max(0, floor((z + R) / T)));
const corner = key => key.split('_').map(v => v * T - R);

export const WALLS = ['plaster', 'panel', 'brick', 'glass', 'metal', 'smooth'], ROOFS = ['flat', 'gabled', 'hipped'], COVERS = ['felt', 'tiles', 'dark-tiles', 'brown-tiles'];
export const FENCES = ['fence', 'wall', 'retaining_wall', 'hedge', 'guard_rail', 'city_wall', 'jersey_barrier'];
export const FURNITURE = ['bench', 'waste_basket', 'bollard', 'catenary_mast', 'pylon', 'chimney', 'mast', 'fountain'];
export const DETAILS = ['bush', 'dark_bush', 'hydrant', 'parcel_box', 'advert_column', 'billboard', 'bikes', 'carpet_frame', 'table', 'slide_tower', 'swings', 'merry_go_round', 'kiosk', 'gazebo', 'recycling_bins', 'street_box', 'info_board', 'cross', 'vending', 'flag', 'monument', 'sculpture', 'charger', 'toilet', 'flower_pot', 'sunbed', 'outdoor_gym', 'power_pole', 'gate_arm', 'flowers', 'boulder', 'tall_grass'];

/* how a number of a row turns into a property and back; rows keep angles in hundredths of a radian from south towards east */
const X = { to: (v, o) => dm(v / 10 + o[0]), from: (v, o) => round((v - o[0]) * 10) }, Z = { to: (v, o) => dm(v / 10 + o[1]), from: (v, o) => round((v - o[1]) * 10) };
const XM = { to: (v, o) => v + o[0], from: (v, o) => round(v - o[0]) }, ZM = { to: (v, o) => v + o[1], from: (v, o) => round(v - o[1]) };
const ROT = { to: v => dm(180 - v / 100 * 180 / PI), from: v => round((180 - v) * PI / 180 * 100) }, DM = { to: v => v / 10, from: v => round(v * 10) };
/* rows of things: key → what the first number names (or the only kind) and the rest of the row */
export const THINGS = {
  t: { kinds: ['tree'], fields: { x: XM, z: ZM } }, o: { kinds: ['lamp'], fields: { x: X, z: Z, rot: ROT } }, s: { kinds: ['traffic_light'], fields: { x: X, z: Z, rot: ROT } }, u: { kinds: ['bus_stop'], fields: { x: X, z: Z, rot: ROT } },
  c: { kinds: ['parked_car'], fields: { x: X, z: Z, rot: ROT } }, x: { kinds: ['crossing'], fields: { x: X, z: Z, rot: ROT, width: DM } }, p: { kinds: FURNITURE, typed: true, fields: { x: X, z: Z, rot: ROT, height: DM } }, z: { kinds: DETAILS, typed: true, fields: { x: X, z: Z, rot: ROT } },
};
const KEY_OF = new Map(Object.entries(THINGS).flatMap(([key, d]) => d.kinds.map((k, i) => [k, [key, i]])));
export const placeId = o => `${o.kind}@${o.x},${o.z}`;
const rowSize = d => Object.keys(d.fields).length + (d.typed ? 1 : 0);
/* trees are one flat list, all others are lists of rows */
export function thingRows(key, rows) { if (key != 't') return rows; const o = []; for (let i = 0; i < rows.length; i += 2) o.push([rows[i], rows[i + 1]]); return o; }
const thingOf = (key, row, o) => { const d = THINGS[key], r = { kind: d.kinds[d.typed ? row[0] : 0] }; let i = d.typed ? 1 : 0; for (const f in d.fields) r[f] = d.fields[f].to(row[i++], o); return r; };
function rowOf(q, o) { const [key, type] = KEY_OF.get(q.kind), d = THINGS[key], r = d.typed ? [type] : []; for (const f in d.fields) r.push(d.fields[f].from(q[f] ?? (f == 'width' ? 6 : 0), o)); return r; }

const ringTo = (r, o) => r.map((v, i) => dm(v / 10 + o[i & 1])), ringFrom = (r, o) => r.map((v, i) => round((v - o[i & 1]) * 10));
export function buildingOf(b, o) {
  const q = { kind: 'building', outline: b.slice(9).map(r => ringTo(r, o)), height: b[0] / 10, floors: b[6] >> 2, wall: WALLS[b[1]], roof: ROOFS[b[3]], cover: COVERS[b[6] & 3], seed: b[2] };
  if (b[5]) q.from = b[5] / 10; if (b[3]) { q.roofHeight = b[4] / 10; const [x, z, u, v, a] = b[7]; q.ridge = [dm(x / 10 + o[0]), dm(z / 10 + o[1]), u / 10, v / 10, a / 1000]; } q.sits = b[8].map(v => v / 10); return q;
}
const area = r => { let s = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; s += r[i] * r[j + 1] - r[j] * r[i + 1]; } return s; };
const wound = (r, up) => { if (area(r) > 0 == up) return r; const o = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; };
/* [height of the entrance, lowest corner]; the former is the 60th percentile, so that a house on a slope is not buried */
function sitsOn(outline, H) { const r = outline[0], h = []; for (let i = 0; i <= r.length; i += 2) h.push(H(r[i % r.length], r[i % r.length + 1])); h.sort((a, b) => a - b); const k = (h.length - 1) * .6, i = floor(k); return [h[i] + ((h[i + 1] ?? h[i]) - h[i]) * (k - i), h[0]]; }
function buildingRow(q, o, H) {
  const rings = q.outline.map((r, i) => wound(ringFrom(r, o), i == 0)), roof = q.ridge ? max(0, ROOFS.indexOf(q.roof)) : 0, sits = q.sits || sitsOn(q.outline, H); let top;
  if (roof) { const [x, z, u, v, a] = q.ridge; top = [round((x - o[0]) * 10), round((z - o[1]) * 10), round(u * 10), round(v * 10), round(a * 1000)]; } else { const holes = []; let n = 0; for (const r of rings) { if (n) holes.push(n); n += r.length / 2; } top = earcut(rings.flat(), holes); }
  return [round(q.height * 10), max(0, WALLS.indexOf(q.wall)), q.seed ?? seedOf(q.id), roof, roof ? round((q.roofHeight || 0) * 10) : 0, round((q.from || 0) * 10), max(0, COVERS.indexOf(q.cover)) + 4 * (q.floors || max(1, round(q.height / 3.2))), top, [...sits.map(v => round(v * 10)), ...(q.texture ? [q.texture] : [])], ...rings];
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
  for (const { key, values, ids } of file.things) { const n = rowSize(THINGS[key]), l = rows[key] = []; for (let i = 0; i < values.length; i += n) { const q = thingOf(key, values.slice(i, i + n), o); q.id = ids[i / n] || placeId(q); l.push(q); } }
  return { tile: file.tile, rows, curves, areas, ground: file.ground };
}
/* points and the cross-section of a street, from left to right */
export function expandCurve(q) {
  const { nodes, xz, y, section: s, ...rest } = q, points = nodes.map((n, i) => ({ id: 'osm:n' + n, x: xz[i * 2], z: xz[i * 2 + 1], ...(y && { y: y[i] }) })), lanes = (s.forward || 0) + (s.back || 0), type = /rail|tram|narrow/.test(q.type) ? 'track' : /foot|path|steps|pedestrian/.test(q.type) ? 'walk' : q.type == 'cycleway' ? 'cycle' : 'lane';
  const strips = lanes ? [...Array(s.back).fill(-1), ...Array(s.forward).fill(1)].map(dir => ({ kind: 'lane', width: +(s.width / lanes).toFixed(3), dir })) : [{ kind: type, width: s.width, dir: s.oneway ? 1 : 0 }];
  return { ...rest, points, sections: [{ at: points[0].id, on: s.on, marked: !!s.marked, strips }] };
}

/* An edit is { id, gone: true }, { id, set: { … }, was: { … } } or a whole new object with its kind.
   Edits of base objects also carry `home`, the tile whose file has the object. */
const merge = (q, e) => { if (!e.set) return q; const r = { ...q, ...e.set }; if (e.set.outline) { if (!e.set.sits) delete r.sits; if (!e.set.ridge) delete r.ridge; } return r; };
export function tileOf(q) { if (q.outline) { const r = q.outline[0]; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = min(a, r[i]); b = max(b, r[i]); c = min(c, r[i + 1]); d = max(d, r[i + 1]); } return homeOf((a + b) / 2, (c + d) / 2); } return q.line ? homeOf(q.line[0], q.line[1]) : homeOf(q.x, q.z); }
const known = k => k == 'building' || k == 'fence' || KEY_OF.has(k);
const isPlace = id => id.includes('@');
/* tiles that an edit changes, from the edit alone */
export function tilesOf(e) { const s = new Set(); if (e.home) s.add(e.home); else if (isPlace(e.id)) s.add(homeOf(...e.id.split('@')[1].split(',').map(Number))); const q = e.kind ? e : e.set; if (q && (q.outline || q.line || Number.isFinite(q.x) && Number.isFinite(q.z)) && (!e.kind || known(e.kind))) s.add(tileOf(q)); return [...s]; }

/* D: rows of a tile; bases: files of the base by tile, for this one and the homes of objects moved here;
   H: ground height, needed only by buildings that were moved or added. Rows of other kinds pass through unchanged. */
export function compileTile(key, D, bases, edits, H) {
  const o = corner(key), out = { ...D }, base = bases.get(key), list = { b: [], f: [] }, left = new Map(edits.map(e => [e.id, e])), places = edits.filter(e => isPlace(e.id)).map(e => { const [k, p] = e.id.split('@'), [x, z] = p.split(',').map(Number); return { e, k, x, z }; });
  for (const k in THINGS) list[k] = [];
  const editOf = q => left.get(q.id) || (isPlace(q.id) && places.length ? places.find(p => p.k == q.kind && abs(p.x - q.x) < near && abs(p.z - q.z) < near)?.e : null), keyOf = q => q.kind == 'building' ? 'b' : q.kind == 'fence' ? 'f' : KEY_OF.get(q.kind)[0];
  const emit = q => { const k = keyOf(q); list[k].push(k == 'b' ? buildingRow(q, o, H) : k == 'f' ? fenceRow(q, o) : rowOf(q, o)); };
  for (const [home, file] of bases) for (const k in file.rows) for (const q of file.rows[k]) { const e = editOf(q); if (!e) { if (home == key) emit(q); continue; } if (e.gone) continue; const r = merge(q, e); if (e.set && (r.x !== q.x || r.z !== q.z || r.outline !== q.outline) ? tileOf(r) == key : home == key) emit(r); }
  for (const e of edits) if (e.kind && !e.gone && known(e.kind) && tileOf(e) == key) emit(e);
  for (const k in list) if (k in D || list[k].length) out[k] = k == 't' ? list[k].flat() : list[k]; return out;
}
