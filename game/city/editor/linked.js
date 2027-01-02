/* Lanes joined to each other (paving.js) as the editor works with them: ends of lanes where a link can begin, what a dragged end would land on, pairs of lanes of two roads, links that follow changed streets. No three.js.
   port: an end of a lane or track: { way, strip, end, from, into: may one leave the street here and come to it, x, z, ux, uz: the way out of the street, w, kind, side: metres to the right of the middle for who drives out }
   grip: the end of a whole street: { way, end, x, z, ux, uz, half: half of its width, ports } */
import { DRIVEN, classOf, lineDistance } from '../roads.js'; import { layoutOfCurve, nearestOn, leaves, comes, suits, portOf, laidLink, endKey } from '../paving.js';
const { min, max, abs, hypot, atan2, PI, round } = Math, cm = v => round(v * 100) / 100, NEAR = 10, MARGIN = 9, STRAIGHT = .5; // metres: links closer than this belong to one surface; how far from the ends the middle of a lane begins; radians: what is still straight on
const LINKED = new Set(['lane', 'bus', 'track']), isTrack = k => k == 'track';
export const INSIDE = 2.5, BAR = 6; // metres from the end of a street to the dots and to the bar
export const endOf = ({ way, strip, end, x, z }) => end != null ? { way, strip, end } : { way, strip, x, z };
export const sameEnd = (a, b) => a.way == b.way && a.strip == b.strip && (a.end != null || b.end != null ? a.end === b.end : hypot(a.x - b.x, a.z - b.z) < 1.5);
export const sameLink = (p, q, both = false) => sameEnd(p.a, q.a) && sameEnd(p.b, q.b) || both && sameEnd(p.a, q.b) && sameEnd(p.b, q.a);
const closed = q => { const a = q.points[0], b = q.points.at(-1); return a.id == b.id || hypot(a.x - b.x, a.z - b.z) < .1; };

/* shared(point): other streets go on from it, so that it is no free end */
export function gripsOf(id, q, shared) {
  if (!q.points || q.type == 'line' || closed(q)) return []; const out = [], o = layoutOfCurve(q); for (const end of [0, 1]) {
    const p = q.points.at(-end); if (shared(p)) continue; const u = end ? o.L : 0, section = o.sectionAt(u), off = o.offsets(section), at = o.at(u), s = end ? 1 : -1, ux = at.dx * s, uz = at.dz * s, ports = [];
    section.strips.forEach((k, strip) => { if (!LINKED.has(k.kind)) return; const m = (off[strip][0] + off[strip][1]) / 2; ports.push({ way: id, strip, end, from: leaves(k, end), into: comes(k, end), x: at.x - at.dz * m, z: at.z + at.dx * m, ux, uz, w: k.width, kind: k.kind, side: m * s }); });
    if (!ports.length) continue; const lo = min(...ports.map(p => off[p.strip][0])), hi = max(...ports.map(p => off[p.strip][1])), m = (lo + hi) / 2; out.push({ way: id, end, x: at.x - at.dz * m, z: at.z + at.dx * m, ux, uz, half: (hi - lo) / 2, room: o.L, ports: ports.sort((a, b) => a.side - b.side) });
  } return out;
}
/* lanes from the left for who drives along them: those that leave a street, or those that come to it */
const leaving = (g, track) => g.ports.filter(p => isTrack(p.kind) == track && p.from), coming = (g, track) => g.ports.filter(p => isTrack(p.kind) == track && p.into).reverse();
export const turnOf = (g, h) => { let t = atan2(-h.uz, -h.ux) - atan2(g.uz, g.ux); while (t > PI) t -= 2 * PI; while (t < -PI) t += 2 * PI; return t; };
/* l and m: lanes from the left; the shorter list finds its place in the longer one: on the side that the road turns to, straight on where the lanes go sideways least */
function paired(l, m, turn) { const n = min(l.length, m.length), a = l.length - n, b = m.length - n, all = []; for (let i = 0; i <= a; i++) for (let k = 0; k <= b; k++) all.push([i, k]); const cost = ([i, k]) => abs(turn) > STRAIGHT ? turn > 0 ? a - i + b - k : i + k : Array.from({ length: n }, (_, v) => { const p = l[i + v], q = m[k + v]; return abs((q.x - p.x) * -p.uz + (q.z - p.z) * p.ux); }).reduce((s, v) => s + v, 0); const [i, k] = n ? all.reduce((p, q) => cost(q) < cost(p) - 1e-6 ? q : p) : [0, 0]; return Array.from({ length: n }, (_, v) => [l[i + v], m[k + v]]); }
/* all lanes and tracks of the end g with those of h, in order: { links: [{ a, b }, …], left: how many of g have no pair } */
export function matched(g, h, { tracks = true } = {}) {
  const turn = turnOf(g, h), links = [...paired(leaving(g, false), coming(h, false), turn), ...paired(leaving(h, false), coming(g, false), turnOf(h, g)), ...(tracks ? paired(leaving(g, true), coming(h, true), turn) : [])].map(([p, q]) => ({ a: endOf(p), b: endOf(q) })), used = new Set(links.flatMap(l => [l.a, l.b]).filter(e => e.way == g.way && e.end == g.end).map(e => e.strip)); return { links, left: g.ports.filter(p => !used.has(p.strip)).length };
}
/* the links that a new road usually has with another: straight on lane by lane, a turn only from the lane at its side; tracks only straight on */
export function usual(g, h) { const turn = turnOf(g, h); if (abs(turn) <= STRAIGHT) return matched(g, h).links; if (abs(turn) > 2.6) return []; const one = (l, m, t) => l.length && m.length ? [{ a: endOf(l.at(t > 0 ? -1 : 0)), b: endOf(m.at(t > 0 ? -1 : 0)) }] : []; return [...one(leaving(g, false), coming(h, false), turn), ...one(leaving(h, false), coming(g, false), turnOf(h, g))]; }

/* lanes beside the lane `strip` that go the same way, from the left */
function beside(q, section, strip) { const k = section.strips[strip], d = Math.sign(k.dir || 0), l = section.strips.map((_, i) => i).filter(i => suits(section.strips[i].kind, k.kind) && Math.sign(section.strips[i].dir || 0) == d); return d < 0 ? l.reverse() : l; }
/* where the end of a link that goes from or to `src` (a port, or { way, strip, kind, from, into }) lands at a place: an end of a lane within `room` metres, or the middle of a lane. streets: [[id, curve], …] */
export function landing(src, grips, streets, x, z, room) {
  const fits = p => suits(src.kind, p.kind) && (isTrack(src.kind) || src.from && p.into || src.into && p.from) && !(p.way == src.way && p.strip == src.strip && (p.end === src.end || src.end == null)); let best = null, d = room; for (const g of grips) for (const p of g.ports) { if (!fits(p)) continue; for (const back of [0, INSIDE]) { const e = hypot(p.x - p.ux * back - x, p.z - p.uz * back - z) * (p.way == src.way ? 2 : 1); if (e < d) { d = e; best = p; } } } if (best) return best;
  for (const [id, q] of streets) { if (!q.points || q.type == 'line' || id == src.way) continue; const o = layoutOfCurve(q), { u } = nearestOn(o, x, z); if (!closed(q) && (u < MARGIN || u > o.L - MARGIN)) continue; const p = o.at(u), v = (z - p.z) * p.dx - (x - p.x) * p.dz, section = o.sectionAt(u); o.offsets(section).forEach(([a, b], strip) => { const k = section.strips[strip], m = (a + b) / 2; if (!suits(src.kind, k.kind) || v < a - .3 || v > b + .3 || abs(v - m) > d) return; d = abs(v - m); const s = Math.sign(k.dir || 1); best = { way: id, strip, x: cm(p.x - p.dz * m), z: cm(p.z + p.dx * m), ux: p.dx * s, uz: p.dz * s, from: true, into: true, w: k.width, kind: k.kind }; }); } return best;
}
export const linkOf = (src, to) => { const from = isTrack(src.kind) || src.end == null && src.goes == null ? src.goes ?? true : src.from; return from ? { a: endOf(src), b: endOf(to) } : { a: endOf(to), b: endOf(src) }; };
/* links of several lanes of one end when the lane `main` lands at `to`; the others take the lanes beside it */
export function landed(src, main, to, grips, get) {
  if (src.length < 2) return [linkOf(main, to)]; const g = to.end != null && grips.find(g => g.way == to.way && g.end == to.end), q = get(to.way), row = g ? (main.from ? coming(g, isTrack(to.kind)) : leaving(g, isTrack(to.kind))) : beside(q, layoutOfCurve(q).sectionAt(nearestOn(layoutOfCurve(q), to.x, to.z).u), to.strip).map(strip => { const o = layoutOfCurve(q), u = nearestOn(o, to.x, to.z).u, s = o.sectionAt(u), [a, b] = o.offsets(s)[strip], p = o.at(u), m = (a + b) / 2; return { ...to, strip, x: cm(p.x - p.dz * m), z: cm(p.z + p.dx * m) }; });
  const mine = [...src].sort((a, b) => a.side - b.side), own = main.from ? mine : mine.reverse(), at = row.findIndex(p => p.strip == to.strip), i = own.indexOf(main); return own.flatMap((p, k) => { const t = row[at + k - i]; return t && suits(p.kind, t.kind) ? [linkOf(p, t)] : []; });
}

/* ---- surfaces ---- */
/* Links added to junctions that are there already: those that end at the same streets or run close by become one. list: junctions with links; get(id): a street. { j: the junction, still without its shape, gone: ids of others that went into it, added } */
export function joinedWith(list, links, get, newId) {
  const keys = l => [l.a, l.b].filter(e => e.end != null).map(e => endKey(e.way, e.end)), lineOf = l => laidLink(get, l)?.line || [], ends = new Set(links.flatMap(keys)), lines = links.map(lineOf), boxed = (l, [x, z]) => hypot(l[0][0] - x, l[0][1] - z) < 300;
  const hit = list.filter(j => j.links.some(o => keys(o).some(k => ends.has(k)) || (l => l.length && lines.some(m => m.length && boxed(l, m[0]) && (m.some(p => lineDistance(l, ...p) < NEAR) || l.some(p => lineDistance(m, ...p) < NEAR))))(lineOf(o)))), old = hit.flatMap(j => j.links), fresh = links.filter((l, i) => !sameEnd(l.a, l.b) && ![...old, ...links.slice(0, i)].some(o => sameLink(l, o, isTrack(get(l.a.way) && portOf(get, l.a, true)?.kind)))); if (!fresh.length) return null;
  const [first] = hit, j = { ...(first || { id: 'u:' + newId(), kind: 'junction', nodes: [] }), links: [...old, ...fresh.map(l => ({ id: 'l' + newId(), ...l }))] }; for (const k of ['areas', 'ends']) { const l = hit.map(q => q[k]).filter(Boolean); if (l.length) j[k] = k == 'areas' ? l.flat() : Object.assign({}, ...l); } return { j, gone: hit.slice(1).map(q => q.id), added: j.links.slice(old.length) };
}
/* numbers that strips get when the cross-section a turns into b: what stayed the same object first, then strips of the same use and direction, in order; -1 = gone */
function moves(a, b) {
  if (a == b) return a.map((_, i) => i); const like = (p, q) => p == q ? 9 : suits(p.kind, q.kind) || p.kind == q.kind ? Math.sign(p.dir || 0) == Math.sign(q.dir || 0) ? 3 + (p.width == q.width ? .1 : 0) : a.length == b.length ? .5 : 0 : 0, S = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0)); for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) { const v = like(a[i], b[k]); S[i][k] = max(S[i + 1][k], S[i][k + 1], v ? v + S[i + 1][k + 1] : 0); } const out = a.map(() => -1); for (let i = 0, k = 0; i < a.length && k < b.length;) { const v = like(a[i], b[k]); if (v && S[i][k] == v + S[i + 1][k + 1]) out[i++] = k++; else if (S[i + 1][k] >= S[i][k + 1]) i++; else k++; } return out;
}
/* an end of a link after its street changed from q to n, or null when its lane is gone or goes the other way; from: the link begins there */
export function followed(e, from, q, n) {
  if (q == n || !q) return e; const o = layoutOfCurve(q), w = layoutOfCurve(n); if (e.end != null) { const a = o.sectionAt(e.end ? o.L : 0).strips, b = w.sectionAt(e.end ? w.L : 0).strips, strip = a == b ? e.strip : moves(a, b)[e.strip]; return b[strip] && suits(b[strip].kind, a[e.strip]?.kind) && (from ? leaves : comes)(b[strip], e.end) ? strip == e.strip ? e : { ...e, strip } : null; }
  const was = nearestOn(o, e.x, e.z), now = nearestOn(w, e.x, e.z), u = abs(now.d - was.d) < 1.5 ? now.u : was.u * w.L / o.L, a = o.sectionAt(was.u).strips, s = w.sectionAt(u), strip = a == s.strips ? e.strip : moves(a, s.strips)[e.strip]; if (!s.strips[strip]) return null; const p = w.at(u), [l, r] = w.offsets(s)[strip], m = (l + r) / 2; return { way: e.way, strip, x: cm(p.x - p.dz * m), z: cm(p.z + p.dx * m) };
}
/* lanes of an end that no link leaves, and those that none comes to, counted from the left as the driver sees them: { out: [1, …], in: [] }; empty when nothing is joined there */
export function unused(g, links) { const at = e => e.way == g.way && e.end === g.end, a = new Set(links.filter(l => at(l.a)).map(l => l.a.strip)), b = new Set(links.filter(l => at(l.b)).map(l => l.b.strip)); if (!a.size && !b.size) return { out: [], in: [] }; const miss = (l, s) => l.flatMap((p, i) => s.has(p.strip) ? [] : [i + 1]); return { out: miss(leaving(g, false), a), in: miss(coming(g, false), b) }; }
/* which lane from the left, as the driver sees it, and out of how many: [2, 4] */
export function placeOf(get, e, from) { const q = get(e.way), p = q && portOf(get, e, from); if (!p) return null; const l = beside(q, p.section, e.strip); return [l.indexOf(e.strip) + 1, l.length]; }

/* ---- dividing ---- */
/* A link divided at the part t of its way: a short street of one lane in it, which has points and a cross-section of its own. { street: [id, curve], links: two in place of the one } */
export function dividedLink(get, link, t, newId, high = () => null) {
  const r = laidLink(get, link); if (!r || r.L < 12) return null; const half = min(4, r.L / 5), s = [0]; for (let i = 1; i < r.line.length; i++) s.push(s[i - 1] + hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1])); const L = s.at(-1), at = v => { let i = 1; while (i < s.length - 1 && s[i] < v) i++; const f = (v - s[i - 1]) / (s[i] - s[i - 1] || 1); return [0, 1].map(k => cm(r.line[i - 1][k] + (r.line[i][k] - r.line[i - 1][k]) * f)); }, m = min(L - half - 3, max(half + 3, L * t)), id = 'u:' + newId(), points = [-half, 0, half].map(v => { const [x, z] = at(m + v); return { id: 'u:' + newId(), x, z, y: high(x, z) }; });
  const a = get(link.a.way), k = r.a.section.strips[link.a.strip], strip = { ...k, dir: isTrack(k.kind) ? 0 : 1 }, type = r.a.section.type || a.type; return { street: [id, { type, smooth: true, points, sections: [{ at: points[0].id, on: 'ground', marked: false, strips: [strip] }] }], links: [{ id: 'l' + newId(), a: link.a, b: { way: id, strip: 0, end: 0 } }, { id: 'l' + newId(), a: { way: id, strip: 0, end: 1 }, b: link.b }] };
}
const GAP = 3; // metres: half of what is left out where a street is divided
/* A street divided u metres from its start: two streets with a short gap, every lane joined across it. { first, second: [id, curve], links, moved(e): an end of an older link afterwards } */
export function dividedStreet(id, q, u, at, newId, high = () => null) {
  const o = layoutOfCurve(q); if (closed(q) || u < GAP + 4 || u > o.L - GAP - 4) return null; const s = at.map(i => o.s[i]), new_ = v => { const p = o.at(v), x = cm(p.x), z = cm(p.z); return { id: 'u:' + newId(), x, z, y: high(x, z) }; }, a = new_(u - GAP), b = new_(u + GAP), from = q.points.filter((_, i) => s[i] < u - GAP - 1), to = q.points.filter((_, i) => s[i] > u + GAP + 1); if (!from.length || !to.length) return null;
  const ids = new Set(from.map(p => p.id)), has = new Set(to.map(p => p.id)), here = o.sectionAt(u), { blend, tail, ...start } = here, first = { ...q, points: [...from, a], sections: q.sections.filter(k => ids.has(k.at)) }, second = { ...q, points: [b, ...to], sections: [{ ...start, at: b.id }, ...q.sections.filter(k => has.has(k.at))] }, other = 'u:' + newId(); delete first.ends; delete second.ends; delete second.id; if (q.joins) { first.joins = [q.joins[0], null]; second.joins = [null, q.joins[1]]; for (const k of [first, second]) if (!k.joins.some(Boolean)) delete k.joins; }
  if (!first.sections.length) return null; const links = here.strips.flatMap((k, strip) => LINKED.has(k.kind) ? [(k.dir || 0) < 0 ? { a: { way: other, strip, end: 0 }, b: { way: id, strip, end: 1 } } : { a: { way: id, strip, end: 1 }, b: { way: other, strip, end: 0 } }] : []), moved = e => e.way != id ? e : e.end === 1 ? { ...e, way: other } : e.end == null && nearestOn(o, e.x, e.z).u > u ? { ...e, way: other } : e; return { first: [id, first], second: [other, second], links, moved };
}

/* ---- what a new road is joined with at first ---- */
const ARC = 7, WIDE = 40, AHEAD = 25, BACK = 2.5; // metres: shortest and longest way from a corner to where a turn ends; the same for a road that runs along; radians: turns sharper than this are left out
/* Links between the end g of a road and the middle of the street [id, q] near x, z. From each side only the lane next to it turns, so that no two turns cross more than they have to */
export function besides(g, id, q, x, z) {
  const o = layoutOfCurve(q), { u } = nearestOn(o, x, z), at = o.at(u), section = o.sectionAt(u), off = o.offsets(section), out = []; const lanes = (d, track) => { const l = section.strips.map((k, i) => ({ k, i })).filter(({ k }) => LINKED.has(k.kind) && isTrack(k.kind) == track && (track || Math.sign(k.dir || 0) != -d)).map(({ i }) => i); return d < 0 ? l.reverse() : l; };
  /* the place in the strip i where an arc from the port p ends; d: the way one goes on there */
  const spot = (p, i, d) => { const m = (off[i][0] + off[i][1]) / 2, px = at.x - at.dz * m, pz = at.z + at.dx * m, s = p.ux * at.dz - p.uz * at.dx; let t = AHEAD, v = (p.x - px) * at.dx + (p.z - pz) * at.dz; if (abs(s) > .2) { t = ((px - p.x) * at.dz - (pz - p.z) * at.dx) / s; v = (p.x + p.ux * t - px) * at.dx + (p.z + p.uz * t - pz) * at.dz; t = min(WIDE, max(ARC, abs(t))); } const w = u + v + d * t; if (!closed(q) && (w < 2 || w > o.L - 2)) return null; const e = o.at(closed(q) ? (w + o.L) % o.L : w), n = o.sectionAt(w); if (n.strips != section.strips) return null; return { way: id, strip: i, x: cm(e.x - e.dz * m), z: cm(e.z + e.dx * m) }; };
  const turn = d => { let t = atan2(at.dz * d, at.dx * d) - atan2(g.uz, g.ux); while (t > PI) t -= 2 * PI; while (t < -PI) t += 2 * PI; return t; }, add = (a, b) => a && b && out.push({ a, b });
  for (const d of [1, -1]) { const t = turn(d); if (abs(t) < BACK) { const a = leaving(g, false), b = lanes(d, false), k = t > 0 ? -1 : 0; if (a.length && b.length) add(endOf(a.at(k)), spot(a.at(k), b.at(k), d)); } const back = turn(-d); /* the way out of the junction is against this lane */ if (abs(back) < BACK) { const a = coming(g, false), b = lanes(d, false), k = back > 0 ? 0 : -1; if (a.length && b.length) add(spot(a.at(k), b.at(k), -d), endOf(a.at(k))); } }
  const d = abs(turn(1)) < abs(turn(-1)) ? 1 : -1, mine = leaving(g, true), his = lanes(d, true); if (mine.length && his.length && abs(turn(d)) < 1.9) { const k = min(mine.length, his.length), right = turn(d) > 0; for (let i = 0; i < k; i++) { const p = mine.at(right ? i - k : i), s = his.at(right ? i - k : i); add(endOf(p), spot(p, s, d)); } } return out;
}
/* how far before the middle of the street [q] near x, z a road that comes in the direction ux, uz ends */
export function setBack(q, x, z, ux, uz, wide) { const o = layoutOfCurve(q), { u } = nearestOn(o, x, z), at = o.at(u), off = o.offsets(o.sectionAt(u)), side = (ux * at.dz - uz * at.dx) * 1, l = o.sectionAt(u).strips.map((k, i) => DRIVEN.has(k.kind) || isTrack(k.kind) ? off[i] : null).filter(Boolean), edge = l.length ? side > 0 ? max(...l.map(v => v[1])) : -min(...l.map(v => v[0])) : 0, s = max(.3, abs(side)); return (max(0, edge) + ARC + wide * (1 - s) * .5) / s; }
export const drivenOn = q => q?.points && q.type != 'line' && q.sections.some(s => s.strips.some(k => LINKED.has(k.kind)));
