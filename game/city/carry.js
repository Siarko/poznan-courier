/* Moves a file with edits onto newer data from OpenStreetMap. An edit made by hand always stays; what a person should look at goes to `review`.
   The differences between two versions of the base come from data/history/DATE.json, where DATE is that of the older one (map/compare.mjs writes it):
   { from, to, changed: { tile: ids }, joints: { id of a point: [[street that has it now and did not, tile]] }, fresh: { tile: ids of buildings with a new outline and of new streets },
     lost: { id: the object as it was }, former: { id: the old outline }, heirs: { id: [[id, tile, part of the old one it covers, part of it that lies within the old one]] } }
   review: [{ id, why, fields, other, with }]; why: 'both' (the map changed the same fields), 'lost' (gone from the map, kept as an own object), 'guess' (found under another number),
   'replaced' (removed by hand, now something else stands there), 'joined' (a new street follows a point moved by hand), 'into' (a new thing of the map, `other`, enters this one), 'junction', 'rule' (the street of a rule is not there any more).
   with: edits that belong together with this one. Runs on the page and in node. */
import { middleOf, settle, homeOf, tilesOf } from './world.js'; import { isCurve } from './roads.js'; import { isBridge, after } from './decks.js'; import { isJunction } from './crossroads.js'; import { isUse, isTurn } from './rules.js'; import { isLinks, isSeam, isCut } from './manual-links.js'; import { SITES } from './landmarks.js';
export const FIRST = '2026-12-26'; // the data under files that do not say it
const { abs, hypot, min, max, PI } = Math, MOVED = 1, RISEN = .3, SURE = .9, LIKELY = .7, own = id => 'u:' + id.replace(/^osm:/, '').replace(/[^a-z\d]+/gi, '-');
const near = (a, b, d) => a.length == b.length && a.every((v, i) => abs(v - b[i]) <= d);
/* small corrections of the map are not worth a question */
export function alike(f, a, b) {
  a ??= null; b ??= null; if (a === null || b === null) return a === b; if (f == 'x' || f == 'z') return abs(a - b) < MOVED; if (f == 'points') return a.length == b.length && a.every((p, i) => p.id == b[i].id && hypot(p.x - b[i].x, p.z - b[i].z) < .05 && abs((p.y ?? 0) - (b[i].y ?? 0)) < RISEN && (p.y == null) == (b[i].y == null));
  if (f == 'deck') return a.length == b.length && a.every((p, i) => near(p.slice(0, 5), b[i].slice(0, 5), RISEN)); if (f == 'outline') return a.length == b.length && a.every((r, i) => near(r, b[i], .15)); if (f == 'sits') return true; if (f == 'y') return abs(a - b) < RISEN; if (f == 'height') return abs(a - b) < .15; return JSON.stringify(a) == JSON.stringify(b);
}
export const valueOf = (q, f) => (f == 'x' || f == 'z') && (q.outline || q.line) ? middleOf(q)[f] : q[f] ?? null;
export const within = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z != r[j + 1] > z && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
/* points along a line [[x, z], …] */
export function alongLine(l, step = 2) { const o = []; for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], n = max(1, Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * (k + .5) / n, a[1] + (b[1] - a[1]) * (k + .5) / n]); } return o; }
const xy = q => q.points.map(p => [p.x, p.z]);
/* textures of single walls are kept by number of the edge, which a new outline may change */
function wallsAfter(faces, old, now) {
  const edges = o => o.flatMap((r, k) => { const l = []; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; l.push([k + ':' + i / 2, (r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2, Math.atan2(r[j + 1] - r[i + 1], r[j] - r[i])]); } return l; }), was = new Map(edges(old).map(e => [e[0], e])), list = edges(now), out = {}; let whole = true;
  for (const k in faces) { const e = was.get(k); if (!e) { out[k] = faces[k]; continue; } let best = 1.5, to = null; for (const n of list) { const d = hypot(n[1] - e[1], n[2] - e[2]); if (d < best && Math.cos(n[3] - e[3]) > .95) { best = d; to = n[0]; } } if (to) out[to] = faces[k]; else whole = false; } return { faces: out, whole };
}

/* load(tile): the new base of a tile as readBase gives it; bridges(): the new list of bridges; shapes: atlas.models of the file */
export async function carry(file, history, { load, bridges }) {
  const H = history, home = new Map(), edits = new Map(file.objects.map(q => [q.id, q])), out = new Map(), review = (file.review || []).map(r => ({ ...r })), renamed = new Map(), made = new Map(), indexes = new Map(), changed = new Set();
  for (const k in H.changed) for (const id of H.changed[k]) { home.set(id, k); changed.add(id); }
  const indexOf = async k => { if (!indexes.has(k)) { const t = await load(k), m = new Map(); for (const l of [...Object.values(t.rows), t.curves]) for (const q of l) m.set(q.id, q); indexes.set(k, m); } return indexes.get(k); };
  const find = async (id, k) => id.startsWith('bridge@') ? (await bridges()).find(b => b.id == id) : (await indexOf(k)).get(id);
  const bare = ({ id, kind, ...q }) => q, ask = (id, why, more = {}) => review.push({ id, why, ...more }), put = e => { out.set(e.id, e); return e; };
  const whole = q => isCurve({ was: q }) || q.deck, away = (q, k) => ({ id: q.id, home: k, gone: true, ...(whole(q) && { was: bare(q) }) });
  /* the parts of a street or the houses that took the place of an object go away together with it */
  async function drop(list, but) { const ids = []; for (const [id, k, , inside] of list) if (id != but && inside >= LIKELY && !edits.has(id) && !out.has(id)) { const q = await find(id, k); if (q) { put(away(q, k)); made.set(id, but); ids.push(id); } } return ids; }
  /* an edit of an object that is still there, maybe under another number; returns the fields that both sides changed */
  function settleSet(e, q, k, set, was) {
    const clash = [], next = {}, before = {}; for (const f in set) { const now = valueOf(q, f); if (alike(f, set[f], now) && f != 'x' && f != 'z') continue; if (!alike(f, was[f], now)) clash.push(f); next[f] = set[f]; before[f] = now; }
    if (set.faces && !set.outline && H.former[e.id] && q.outline) { const r = wallsAfter(set.faces, H.former[e.id], q.outline); next.faces = r.faces; if (!r.whole) clash.push('faces'); }
    if (Object.keys(next).length) put({ ...e, id: q.id, home: k, set: next, was: whole(q) ? bare(q) : before }); return clash;
  }
  for (const e of edits.values()) {
    const place = e.id.includes('@') && !isBridge(e) && !e.id.startsWith('fence@'), was = e.was || {}, old = H.lost[e.id], heirs = H.heirs[e.id] || [];
    if (e.kind || !e.home) { put(e); continue; }
    if (place) { // bushes and parked cars are strewn by the import and may stand elsewhere now
      const [kind, at] = e.id.split('@'), [x, z] = at.split(',').map(Number), k = homeOf(x, z), here = [...(await indexOf(k)).values()].some(q => q.kind == kind && abs(q.x - x) < .15 && abs(q.z - z) < .15); if (here || e.gone) put(e); else { const id = own(e.id); renamed.set(e.id, id); put({ x, z, rot: 0, ...was, ...e.set, id, kind }); } continue;
    }
    if (!changed.has(e.id) && !old) { put(e); continue; }
    if (isCurve(e)) { await street(e, was, old, heirs); continue; }
    let id = e.id, k = home.get(id), sure = true; if (old) { const h = heirs.find(h => h[2] >= LIKELY && h[3] >= LIKELY); if (h) { [id, k] = h; sure = min(h[2], h[3]) >= SURE; } else id = null; }
    if (e.gone) { if (id) { if (id != e.id) renamed.set(e.id, id); const q = await find(id, k); put(away(q, k)); if (!sure) ask(id, 'guess'); } else { renamed.set(e.id, null); const list = await drop(heirs, null); if (!list.length) for (const h of heirs) if (h[2] > .3) ask(h[0], 'replaced', { home: h[1] }); } continue; }
    if (id) { const q = await find(id, k); if (id != e.id) renamed.set(e.id, id); const clash = settleSet(e, q, k, e.set, was); if (clash.length) ask(id, 'both', { fields: clash }); else if (!sure && out.has(id)) ask(id, 'guess'); continue; }
    const q = { ...old, ...e.set, id: own(e.id) }; if (old.outline) { if (e.set.outline && !e.set.ridge) delete q.ridge; delete q.sits; } renamed.set(e.id, q.id); put(q); const list = await drop(heirs, q.id); ask(q.id, 'lost', list.length ? { with: list } : {});
  }
  async function street(e, was, old, heirs) {
    const parts = heirs.filter(h => h[3] >= LIKELY), self = !old, main = self ? [e.id, home.get(e.id), ...(heirs.find(h => h[0] == e.id)?.slice(2) || [0, 0])] : parts.slice().sort((a, b) => b[2] - a[2])[0];
    if (e.gone) { if (self) { const q = await find(e.id, home.get(e.id)); put(away(q, home.get(e.id))); } else renamed.set(e.id, main?.[0] ?? null); await drop(self ? parts : parts, self ? e.id : null); return; }
    const before = { id: e.id, kind: 'curve', ...was }, now = { ...was, ...e.set };
    if (!main) { const id = own(e.id); renamed.set(e.id, id); put({ ...now, id, kind: 'curve' }); ask(id, 'lost'); return; }
    const q = await find(main[0], main[1]), all = []; for (const h of parts) { const p = h[0] == q.id ? q : await find(h[0], h[1]); if (p) all.push(p); }
    const looks = s => JSON.stringify(s.sections.map(({ at, ...r }) => r)), split = parts.reduce((s, h) => s + h[2], 0) > .995 && parts.every(h => h[3] > .995) && all.every(p => looks(p) == looks(before) && p.name == before.name && p.type == before.type), kept = alike('points', before.points, q.points), set = { ...e.set }, clash = [];
    if (!kept) { const at = s => s.every(s => q.points.some(p => p.id == s.at)); if (!set.points && (split || set.sections && !at(set.sections))) { set.points = before.points; if (!split) clash.push('points'); } else if (set.points && !split) clash.push('points'); if (set.points && !set.sections && !q.sections.every(s => set.points.some(p => p.id == s.at))) set.sections = before.sections; }
    if (q.id != e.id) { renamed.set(e.id, q.id); made.set(e.id, q.id); }
    for (const f in e.set) if (f != 'points' && !(split && f == 'sections') && !alike(f, was[f], q[f]) && !alike(f, e.set[f], q[f])) clash.push(f);
    for (const f in set) if (alike(f, set[f], q[f])) delete set[f]; if (!Object.keys(set).length) return; put({ ...e, id: q.id, home: main[1], set, was: bare(q) }); const list = set.points ? await drop(parts, q.id) : [];
    if (clash.length) ask(q.id, 'both', { fields: [...new Set(clash)], ...(list.length && { with: list }) }); else if (!self && !split) ask(q.id, 'guess', list.length ? { with: list } : {});
  }
  /* a point shared by streets goes with all of them */
  const shifted = new Map(); for (const e of out.values()) if (isCurve(e) && !e.kind && e.set?.points) for (const p of e.set.points) { const o = e.was.points.find(q => q.id == p.id); if (o && (hypot(o.x - p.x, o.z - p.z) > .05 || p.y != o.y)) shifted.set(p.id, p); }
  for (const [id, p] of shifted) for (const [s, k] of H.joints[id] || []) { const e = out.get(s); if (e?.gone || e?.set?.points) continue; const q = await find(s, k); if (!q) continue; put({ id: s, home: k, set: { ...e?.set, points: q.points.map(o => shifted.get(o.id) ?? o) }, was: bare(q) }); ask(s, 'joined'); }
  /* streets of junctions, groups and tunnels under their new numbers */
  const holds = async (id, nodes) => { const e = out.get(id); if (e?.gone) return false; if (e) return after(e).points?.some(p => nodes.includes(p.id)); const k = home.get(id) ?? Object.values(H.heirs).flat().find(h => h[0] == id)?.[1]; return !k || !!(await find(id, k))?.points?.some(p => nodes.includes(p.id)); };
  for (const j of [...out.values()].filter(isJunction)) {
    const next = { ...j }; let broken = false; for (const f of ['arms', 'corners']) { if (!j[f]) continue; next[f] = {}; for (const key in j[f]) { const id = key.slice(0, -1); let to = null; if (!changed.has(id) && !H.lost[id] && !made.has(id)) to = id; else for (const c of [id, made.get(id), renamed.get(id), ...(H.heirs[id] || []).map(h => h[0])]) if (c && !(c == id && H.lost[id]) && await holds(c, j.nodes)) { to = c; break; } if (to) next[f][to + key.at(-1)] = j[f][key]; else broken = true; } }
    put(next); if (broken || j.nodes.some(n => H.joints[n])) ask(j.id, 'junction');
  }
  /* lanes that slip roads are joined to */
  const nowIs = id => renamed.get(id) || id; for (const e of [...out.values()]) { const l = e.kind ? e.joins : e.set?.joins; if (!l?.some(j => j?.road)) continue; const end = o => ({ ...o, way: nowIs(o.way) }), joins = l.map(j => j && { ...j, road: nowIs(j.road), ...(j.links && { links: j.links.map(r => ({ ...r, from: end(r.from), to: r.to.map(end) })) }) }); put(e.kind ? { ...e, joins } : { ...e, set: { ...e.set, joins } }); const P = after(out.get(e.id)).points; if (joins.some((j, i) => j && (changed.has(j.road) || H.lost[j.road] || H.joints[P[i ? P.length - 1 : 0].id]))) ask(e.id, 'junction'); }
  for (const q of [...out.values()]) if (q.kind == 'tunnel' && q.from) put({ ...q, from: [...new Set(q.from.map(id => renamed.has(id) ? renamed.get(id) : id).filter(Boolean))] });
  else if (q.kind == 'group') { const items = [...new Set(q.items.map(id => renamed.has(id) ? renamed.get(id) : H.lost[id] && !out.has(id) ? H.heirs[id]?.find(h => h[2] >= LIKELY && h[3] >= LIKELY)?.[0] : id).filter(Boolean))], tiles = new Set(q.tiles); for (const id of items) { const e = out.get(id), k = home.get(id) || e?.home; if (k) tiles.add(k); if (e) for (const t of tilesOf(e)) tiles.add(t); } items.length > 1 ? put({ ...q, items, tiles: [...tiles] }) : out.delete(q.id); }
  /* rules go to the street that lies at their place now */
  const wayAt = async (id, [x, z]) => {
    const list = [...new Set([id, made.get(id), renamed.get(id), ...(H.heirs[id] || []).map(h => h[0])].filter(Boolean))]; if (list.length == 1 && !H.lost[id] && !changed.has(id)) return id; let best = null, d = 3;
    for (const c of list) { if (!c || c == id && H.lost[id]) continue; const e = out.get(c), k = home.get(c) ?? H.heirs[id]?.find(h => h[0] == c)?.[1], q = e ? after(e) : k && await find(c, k); if (!q?.points) continue; const v = min(...alongLine(xy(q), 1).map(p => hypot(p[0] - x, p[1] - z))); if (v < d) { d = v; best = c; } } return best;
  };
  for (const q of [...out.values()]) {
    if (q.kind == 'curve' && q.points.some(p => p.tie)) { const points = []; for (const p of q.points) { if (!p.tie) { points.push(p); continue; } const { tie, ...o } = p, w = await wayAt(tie, [p.x, p.z]); points.push(w ? { ...o, tie: w } : o); if (!w) ask(q.id, 'rule'); } put({ ...q, points }); continue; }
    if (isTurn(q)) { const ways = [await wayAt(q.ways[0], q.from), await wayAt(q.ways[1], q.to)]; if (ways.includes(null)) ask(q.id, 'rule'); else if (ways.join() != q.ways.join()) put({ ...q, ways }); }
    else if (isCut(q)) { const w = await wayAt(q.way, [q.x, q.z, 0, 0]); if (!w) ask(q.id, 'rule'); else if (w != q.way) put({ ...q, way: w }); }
    else if (isSeam(q)) { let lost = false; const own = async e => { const w = e && await wayAt(e.way, e.spot); if (e && !w) lost = true; return w && w != e.way ? { ...e, way: w } : e; }, side = async l => { const o = []; for (const e of l) o.push(e.seam ? e : { ...e, end: await own(e.end), ...(e.back && { back: { ...e.back, end: await own(e.back.end) } }) }); return o; }, next = { ...q, in: await side(q.in), out: await side(q.out) }; if (lost) ask(q.id, 'rule'); else if (JSON.stringify(next) != JSON.stringify(q)) put(next); }
    else if (isLinks(q)) { const l = []; for (const e of [q.from, ...q.to]) l.push(await wayAt(e.way, e.spot)); if (l.includes(null)) ask(q.id, 'rule'); else if (l.some((w, k) => w != (k ? q.to[k - 1] : q.from).way)) put({ ...q, from: { ...q.from, way: l[0] }, to: q.to.map((e, k) => ({ ...e, way: l[k + 1] })) }); }
    else if (isUse(q)) { const by = new Map(); for (const s of q.spots) { const w = await wayAt(q.way, s); by.has(w) ? by.get(w).push(s) : by.set(w, [s]); } if (by.has(null)) ask(q.id, 'rule'); const l = [...by].filter(([w]) => w); if (!l.length || l.length == 1 && l[0][0] == q.way) continue; l.forEach(([way, spots], n) => { const [x, z] = spots[spots.length >> 1]; put({ ...q, id: n ? q.id + '-' + n : q.id, way, x, z, spots }); }); }
  }
  await collide(out, H, file.atlas?.models || {}, find, ask);
  const last = new Map(); for (const r of review) if (out.has(r.id) || r.why == 'replaced') last.set(r.id + r.why + (r.other || ''), r);
  const result = { ...file, map: H.to, objects: [...out.values()] }; if (last.size) result.review = [...last.values()]; else delete result.review; return result;
}

/* new things of the map that enter what was put by hand */
async function collide(out, H, shapes, find, ask) {
  const at = new Map(), add = (k, q) => at.has(k) ? at.get(k).push(q) : at.set(k, [q]), box = l => l.reduce((b, p) => [min(b[0], p[0]), min(b[1], p[1]), max(b[2], p[0]), max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]), pairs = r => { const l = []; for (let i = 0; i < r.length; i += 2) l.push([r[i], r[i + 1]]); return l; };
  for (const e of out.values()) {
    let ring = null, line = null; const q = e.gone ? null : e.kind ? e : e.set && isCurve(e) && e.set.points ? after(e) : null; if (!q) continue;
    if (q.kind == 'model') { const s = SITES[q.model.replace(/^landmark:/, '')], w = s && s.r * 1.2, m = shapes[q.model] || s && { S: 1, lo: [-w / 2, 0, -w / 2], N: [w, 1, w] }; if (!m) continue; const e = m.S * (q.scale ?? 1) * .9, a = (q.rot || 0) * PI / 180, c = Math.cos(a), d = Math.sin(a), [x0, x1, z0, z1] = [m.lo[0] * e, (m.lo[0] + m.N[0]) * e, m.lo[2] * e, (m.lo[2] + m.N[2]) * e]; ring = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([u, v]) => [q.x + u * c - v * d, q.z + u * d + v * c]); }
    else if (q.kind == 'building') { ring = settle(q).outline[0]; } else if (q.points && q.type != 'line' && isCurve({ was: q })) line = alongLine(xy(q)); else continue;
    const b = box(ring ? pairs(ring) : line), o = { id: e.id, ring, line, b }; for (let x = b[0]; ; x = min(b[2], x + 400)) { for (let z = b[1]; ; z = min(b[3], z + 400)) { const k = homeOf(x, z); if (!at.get(k)?.includes(o)) add(k, o); if (z >= b[3]) break; } if (x >= b[2]) break; }
  }
  if (!at.size) return; const seen = new Set();
  for (const k in H.fresh) for (const id of H.fresh[k]) {
    if (out.has(id)) continue; const [i, j] = k.split('_').map(Number), close = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) close.push(...(at.get(i + a + '_' + (j + b)) || [])); if (!close.length) continue; const q = await find(id, k); if (!q) continue;
    const ring = q.outline?.[0], line = q.points && alongLine(xy(q)), b = box(ring ? pairs(ring) : line);
    for (const o of new Set(close)) { if (o.b[0] > b[2] || o.b[2] < b[0] || o.b[1] > b[3] || o.b[3] < b[1] || seen.has(o.id + id)) continue; const hit = ring && o.ring ? [...pairs(o.ring), ...alongLine(pairs([...o.ring, ...o.ring.slice(0, 2)]), 1)].some(p => within(ring, ...p)) || pairs(ring).some(p => within(o.ring, ...p)) : ring && o.line ? o.line.some(p => within(ring, ...p)) : line && o.ring ? line.some(p => within(o.ring, ...p)) : false; if (hit) { seen.add(o.id + id); ask(o.id, 'into', { other: id, home: k }); } }
  }
}

/* every step from the data a file was made on to the current one; get(path) reads JSON next to data/ */
export async function bringUp(file, now, { history, load, bridges }) {
  let map = file.map || FIRST; if (file.version !== 2 || !(now > map)) return { file, moved: false }; while (map < now) { const h = await history(map); if (!h) throw new Error('no history from ' + map); file = await carry(file, h, { load, bridges }); map = h.to; } return { file, moved: true };
}
