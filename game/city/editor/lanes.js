import { objects as edits } from '../edits.js'; import { DRIVEN, classOf, pathOf, lengths, profile, reach, beside, lineDistance } from '../roads.js'; import { passageOf, shiftFor, sideOf, usualBlend } from '../widening.js'; import { around, joinOf, laneNow } from '../slips.js'; import { raise } from '../crossroads.js'; import { homeOf } from '../world.js'; import { withStrip, withoutStrip } from './cross-section.js';
const { min, max, abs, hypot, round } = Math, ROADS = 5, OFFSET = 1.4, LEAST = 4, FRESH = 60, STEEP = -.5, FLAT = -.86, SPLIT = .75, same = (a, b) => JSON.stringify(a) == JSON.stringify(b); // classes of carriageways are below ROADS; metres: from a kerb to its handle, the shortest section, a lane made for a slip road; cosines of the widest angle at which a link and any other one-way street are taken for a slip road, and of that between a street and its two carriageways
const lastOf = q => q.points.length - 1, endOf = (q, i) => !i ? 0 : i == lastOf(q) ? 1 : null, drivenAt = (s, i) => s.strips.slice(0, i).filter(k => DRIVEN.has(k.kind)).length, one = q => { const p = profile(q.sections[0]); return !p.f != !p.b; };
/* is the end of a street at its point i joined to a lane */
export const joinedAt = (q, i) => { const e = endOf(q, i); return e != null && !!q.joins?.[e]; };
/* the carriageway of a cross-section, seen from the other end of the street when back */
function bare(s, back) { const { lanes } = profile(s), i = s.strips.indexOf(lanes[0]), edges = s.edges?.slice(i, i + lanes.length + 1), shift = (back ? -1 : 1) * (s.shift || 0); return { strips: back ? lanes.map(k => ({ ...k, dir: -k.dir || 0 })).reverse() : lanes, ...(shift && { shift }), ...(edges?.some(Boolean) && { edges: back ? edges.slice().reverse() : edges }), marked: !!s.marked }; }
const carries = s => s.strips.some(k => DRIVEN.has(k.kind)), startOf = (q, s) => q.points.findIndex(p => p.id == s.at);

/* On which side streets widen and which lanes slip roads are joined to, for the mode of streets.
   meets(p, coming): streets with the point p, [id, street, number of the point]; top(y, streets): height of a road over a place; get: a street as it is now; coming: streets that change, id → street */
export function createLanes({ meets, ready, get, top, ground, nearestOn, withPoint, betweenAt, nearby, newId }) {
  const none = new Map(), roadsAt = (p, id, coming) => meets(p, coming).filter(([k, q]) => k != id && classOf(q) < ROADS && q.sections.some(carries)), plain = l => l.filter(([, q, i]) => !joinedAt(q, i)), armsIn = l => l.reduce((n, [, q, i]) => n + (i > 0) + (i < lastOf(q)), 0), toOthers = l => l.map(([id, q, i]) => ({ id, q, i }));
  /* the only other street that goes on from the end e of this one: [id, its cross-section along this street] */
  function across(id, q, e, coming = none) { const l = plain(roadsAt(q.points[e ? lastOf(q) : 0], id, coming)); if (l.length != 1) return null; const [k, o, i] = l[0], f = endOf(o, i); if (f == null || classOf(o) > 3) return null; const s = o.sections[f ? o.sections.length - 1 : 0]; return carries(s) ? [k, bare(s, f == e), o] : null; }
  /* Where a street of both directions divides into two carriageways, each of them goes on from its own lanes: what the one-way street q is at that end, or null */
  function forked(id, q, e, coming) {
    if (!one(q)) return null; const P = q.points, i = e ? lastOf(q) : 0, l = plain(roadsAt(P[i], id, coming)).filter(([, o]) => classOf(o) < ROADS - 1); if (l.length != 2 || l.some(([, o, k]) => endOf(o, k) == null)) return null; const stem = l.find(([, o]) => !one(o)), arm = l.find(([, o]) => one(o)); if (!stem || !arm) return null;
    const into = (o, k) => { const line = pathOf({ ...o, joins: null }).xy, xy = k ? line.slice().reverse() : line, s = lengths(xy), n = max(1, s.findIndex(v => v > 12)), m = n < xy.length ? n : 1, d = hypot(xy[m][0] - xy[0][0], xy[m][1] - xy[0][1]) || 1; return { xy, s, x: (xy[m][0] - xy[0][0]) / d, z: (xy[m][1] - xy[0][1]) / d }; }, a = into(q, i), b = into(arm[1], arm[2]), c = into(stem[1], stem[2]); if (a.x * c.x + a.z * c.z > -SPLIT || b.x * c.x + b.z * c.z > -SPLIT) return null;
    const own = q.sections[e ? q.sections.length - 1 : 0], f = endOf(stem[1], stem[2]), s = bare(stem[1].sections[f ? stem[1].sections.length - 1 : 0], f == e), way = Math.sign(profile(own).lanes[0].dir), other = profile(arm[1].sections[0]).lanes[0].dir * (endOf(arm[1], arm[2]) == e ? 1 : -1); if (!carries(own) || other == way) return null;
    let x = (s.shift || 0) - profile(s).width / 2; const spans = s.strips.map(k => [k.dir, x, x += k.width]).filter(k => k[0] == way); if (!spans.length) return null; const w = profile(own).width, lanes = profile(own).lanes, alike = lanes.length == spans.length, shift = (spans[0][1] + spans.at(-1)[2]) / 2, need = (w + profile(arm[1].sections[0]).width) / 2; if (abs(shift - (own.shift || 0)) < .2 && alike && abs(spans.at(-1)[2] - spans[0][1] - w) <= .2 || abs(shift) > 8) return null;
    const n = a.xy.findIndex(p => lineDistance(b.xy, ...p) > need), far = a.s[n < 0 ? a.s.length - 1 : n]; const as = bare(own, false); as.strips = spans.map(([dir, a, b]) => ({ kind: 'lane', width: round((b - a) * 1e3) / 1e3, dir })); if (!alike) delete as.edges; return { ...as, shift: round(shift * 100) / 100, blend: (e ? own.tail : own.blend) ?? round(min(60, max(15, far), a.s.at(-1) * .8)) };
  }
  /* a narrow street without lanes beside one that has them: half of it for each direction */
  const halved = (o, s) => { const [k] = o.strips, p = profile(s); return o.strips.length == 1 && !k.dir && p.f && p.b ? { ...o, strips: [-1, 1].map(dir => ({ ...k, width: k.width / 2, dir })) } : o; };
  /* what the ends of a street turn into; the wider one of two streets has the passage, or the longer one when the wider is too short for it */
  const longer = (id, q, other, o) => { const a = lengths(pathOf(q).xy).at(-1), b = lengths(pathOf(o).xy).at(-1); return a == b ? id > other : a > b; }, tight = q => lengths(pathOf(q).xy).at(-1) < usualBlend(classOf(q)) * 2;
  function endsFor(id, q, coming) {
    if (classOf(q) > 3) return null; const l = [0, 1].map(e => {
      const s = q.sections[e ? q.sections.length - 1 : 0], i = e ? lastOf(q) : 0, p = q.points[i]; if (!carries(s) || joinedAt(q, i)) return null; const split = forked(id, q, e, coming); if (split) return split; const r = across(id, q, e, coming); if (!r) return null; const [other, , whole] = r, o = halved(r[1], s), w = profile(s), v = profile(o), d = w.width - v.width, way = passageOf(o, s); if (!v.f != !w.f || !v.b != !w.b || way.same || abs(d) > 12) return null; if (abs(d) >= .4) { const wide = d > 0 ? q : whole; if (d > 0 == (tight(wide) && longer(d > 0 ? other : id, d > 0 ? whole : q, d > 0 ? id : other, wide))) return null; } else { if (abs(way.a[0] - way.b[0]) < .2) return null; const a = abs(s.shift || 0), b = abs(o.shift || 0); if (a < b || a == b && id < other) return null; }
      /* here a slip road brings the lane or takes it away */
      if (roadsAt(p, id, coming).some(([k, o, i]) => joinedAt(o, i) && around(o, endOf(o, i), toOthers(plain(roadsAt(p, k, coming))))?.ahead.id == id)) return null; return { ...o, blend: (e ? s.tail : s.blend) ?? usualBlend(classOf(q)) };
    }); return l.some(Boolean) ? l : null;
  }
  function rejoined(id, q, coming) {
    q.joins.forEach((j, e) => { if (!j) return; const p = q.points[e ? lastOf(q) : 0]; if (!ready(homeOf(p.x, p.z))) return; const l = plain(roadsAt(p, id, coming)), r = armsIn(l) < 3 && l.length && joinOf({ ...q, id }, e, j, toOthers(l)), joins = [q.joins[0] || null, q.joins[1] || null]; joins[e] = r ? { ...r.join, ...(j.fresh && { fresh: j.fresh }) } : null; if (r && joins[e].shape) { const y = p.y ?? ground(p.x, p.z), at = top(y, [q, ...l.map(o => o[1])]); if (joins[e].shape.fill.some(([x, z]) => at(x, z) > ground(x, z) + .3)) joins[e].shape = raise(joins[e].shape, at); } q = { ...q, joins, ends: r ? r.ends : q.ends }; });
    const clean = { ...q }; if (!clean.ends?.some(Boolean)) delete clean.ends; if (!clean.joins.some(Boolean)) delete clean.joins; return clean;
  }
  /* streets that change, with their ends and joins as they will be, and those around that have to follow */
  function linked(coming) {
    const all = new Map(coming), more = new Set(); for (const [id, q] of coming) for (const o of [get(id), q]) for (const p of o?.deck ? [] : o?.points || []) for (const [k, n, i] of meets(p, all)) if (!all.has(k) && edits.has(k) && endOf(n, i) != null) { all.set(k, n); more.add(k); }
    const before = new Map([...more].map(k => [k, all.get(k)])), roads = [...all].filter(([, q]) => q?.points && q.type != 'line'); for (const [id, q] of roads) { const { ends, ...rest } = q, now = endsFor(id, q, all); all.set(id, now ? { ...rest, ends: now } : rest); } for (const [id] of roads) if (all.get(id).joins) all.set(id, rejoined(id, all.get(id), all));
    for (const k of more) { const a = before.get(k), b = all.get(k); if (same(a.ends || null, b.ends || null) && same(a.joins || null, b.joins || null)) all.delete(k); } return all;
  }

  /* ---- the side on which a street widens ---- */
  /* what the section k is compared with: the one before it, else the one after it, here or in the street that goes on */
  const besides = (id, q, k) => { const l = [k ? q.sections[k - 1] : across(id, q, 0)?.[1], k + 1 < q.sections.length ? q.sections[k + 1] : across(id, q, 1)?.[1]]; return l.find(s => s && carries(s)) || null; };
  const shifted = (s, v) => { const { shift, ...rest } = s; return v ? { ...rest, shift: v } : rest; }, withSection = (q, k, s) => ({ ...q, sections: q.sections.map((o, i) => i == k ? s : o) });
  /* the section k on the side where its lanes came; as it was when it meets nothing */
  function aligned(id, q, k) { const s = q.sections[k], o = carries(s) && besides(id, q, k); if (!o) return q; const a = profile(o), b = profile(s), f = b.f - a.f, g = b.b - a.b, side = f && g * f <= 0 && !g ? 'right' : g && !f ? 'left' : 'both'; return withSection(q, k, shifted(s, shiftFor(o, s.strips, side))); }
  /* the section s after a change of its lanes: hint: { at: number of the strip that came, went or got another width, added } */
  function grown(id, q, k, s, { at, added, gone }) {
    const o = q.sections[k]; if (!carries(o) || !carries(s) || !besides(id, q, k) || abs(profile(o).width - profile(s).width) < .01) return s; const of = gone ? o : s, n = of.strips.filter(k => DRIVEN.has(k.kind)).length, i = drivenAt(of, at), m = (n - 1) / 2, side = i < m ? 'left' : i > m ? 'right' : 'both', r = shifted(s, shiftFor(o, s.strips, side)); if (!added || side == 'both' || !DRIVEN.has(s.strips[at]?.kind)) return r;
    return { ...r, edges: shortened(r, at, side) };
  }
  /* boundaries of a section whose strip i is an extra lane on this side: a short dashed line beside it */
  function shortened(s, i, side) { const edges = Array.from({ length: s.strips.length + 1 }, (_, n) => s.edges?.[n] || null), e = side == 'left' ? i + 1 : i, a = s.strips[e - 1], b = s.strips[e]; if (a && b && DRIVEN.has(a.kind) && DRIVEN.has(b.kind) && a.dir && a.dir == b.dir) edges[e] = { kind: 'short' }; return edges; }
  /* boundaries between lanes that a neighbour has too and those that it has not, as numbers of edges of s */
  function extras(o, s) { const p = passageOf(o, s), first = s.strips.indexOf(profile(s).lanes[0]), out = []; for (let i = 1; i < p.a.length - 1; i++) if (abs(p.a[i] - p.a[i - 1]) < .01 != abs(p.a[i + 1] - p.a[i]) < .01 && p.kb[i] != null) out.push(first + p.kb[i]); return out; }
  /* { side: right, left, both, '' = placed in another way, null = as wide as its neighbour, wider, begin and end: metres of the passages or null, line: short, solid, '' or null } */
  function widening(id, q, k) {
    const s = q.sections[k]; if (!carries(s)) return null; const o = besides(id, q, k), last = k == q.sections.length - 1, fixed = n => n && typeof n == 'object' && n.blend != null ? n.blend : null, usual = 15, w = o && profile(s).width - profile(o).width, out = { side: o && (abs(w) > .05 || s.shift || o.shift) ? sideOf(o, s) || (abs(w) > .05 ? '' : null) : null, wider: w > 0, begin: k ? s.blend ?? usual : fixed(q.joins?.[0] ? null : q.ends?.[0]), end: last ? fixed(q.joins?.[1] ? null : q.ends?.[1]) : q.sections[k + 1].blend ?? usual, line: null };
    if (o && w > .05) { const l = extras(o, s); if (l.length) { const v = s.edges?.[l[0]]?.kind; out.line = v == 'short' || v == 'solid' ? v : ''; } } return out.side == null && out.begin == null && out.end == null ? null : out;
  }
  function widened(id, q, k, { side, begin, end, line }) {
    let s = q.sections[k]; const o = besides(id, q, k), last = k == q.sections.length - 1; if (side && o) s = shifted(s, shiftFor(o, s.strips, side)); if (begin != null) s = { ...s, blend: begin }; if (end != null && last) s = { ...s, tail: end }; if (line != null && o) { const edges = Array.from({ length: s.strips.length + 1 }, (_, n) => s.edges?.[n] || null); for (const i of extras(o, s)) edges[i] = line ? { kind: line } : null; s = { ...s, edges }; if (!edges.some(Boolean)) delete s.edges; }
    const r = withSection(q, k, s); return end != null && !last ? withSection(r, k + 1, { ...r.sections[k + 1], blend: end }) : r;
  }
  /* handles of the places where the section k begins and ends: [{ b: number of the section that begins there, x, z }, …] */
  function handles(q, k) {
    const { xy, at } = pathOf(q), out = []; for (const b of [k, k + 1]) { const s = q.sections[b], a = q.sections[b - 1]; if (!s || !a || !carries(s) || !carries(a)) continue; const i = startOf(q, s); if (i < 1 || roadsAt(q.points[i], '', none).some(([, o, i]) => joinedAt(o, i))) continue; const wide = profile(s).width > profile(a).width ? s : a, o = wide == s ? a : s, left = sideOf(o, wide) == 'left', v = (wide.shift || 0) + (profile(wide).width / 2 + OFFSET) * (left ? -1 : 1), n = at[i], [p] = beside([xy[n - 1], xy[n], xy[n + 1]].filter(Boolean), v).slice(1); out.push({ b, x: p[0], z: p[1] }); } return out;
  }
  /* without the point p when the line stays where it is */
  function tidied(q, id) { const i = q.points.findIndex(p => p.id == id), p = q.points[i]; if (i < 1 || i == lastOf(q) || p.in || p.y != null || p.tie || q.sections.some(s => s.at == id) || meets(p, none).filter(o => o[1].points.some(k => k.id == id)).length > 1) return q; const r = { ...q, points: q.points.filter(o => o != p) }, line = pathOf(r).xy; return pathOf(q).xy.every(([x, z]) => lineDistance(line, x, z) < .12) ? r : q; }
  /* the section b begins at the place nearest to x, z; id: of the point that it gets there */
  function begun(q, b, x, z, id) {
    const { xy, at } = pathOf(q), s = lengths(xy), here = i => s[at[i]], n = nearestOn(q, x, z), u = s[n.k - 1] + hypot(n.x - xy[n.k - 1][0], n.z - xy[n.k - 1][1]), lo = here(startOf(q, q.sections[b - 1])) + LEAST, hi = (b + 1 < q.sections.length ? here(startOf(q, q.sections[b + 1])) : s.at(-1)) - LEAST; if (hi < lo) return null; return startsAt(q, b, min(hi, max(lo, u)), id);
  }
  function startsAt(q, b, u, id) { const [r, p] = pointAt(q, u, id), old = q.sections[b].at, next = withSection(r, b, { ...r.sections[b], at: p }); return tidied(next, old); }
  /* the street with a point u metres from its start: [street, id of the point] */
  function pointAt(q, u, id) { const { xy, at } = pathOf(q), s = lengths(xy), near = q.points.findIndex((_, i) => abs(s[at[i]] - u) < 1); if (near >= 0) return [q, q.points[near].id]; let k = 1, i = 0; while (k < s.length - 1 && s[k] < u) k++; while (i < at.length - 2 && at[i + 1] < k) i++; const t = (u - s[k - 1]) / (s[k] - s[k - 1] || 1), p = { ...betweenAt(q, { x: xy[k - 1][0] + (xy[k][0] - xy[k - 1][0]) * t, z: xy[k - 1][1] + (xy[k][1] - xy[k - 1][1]) * t }), id: id || 'u:' + newId() }; return [withPoint(q, i, p), p.id]; }

  /* ---- slip roads ---- */
  /* the slip road q at its end e and the streets there: what `around` tells, `others` and the side on which it comes, or null when it is no slip road */
  function slipAt(id, q, e, coming = none) {
    const s = q.sections[e ? q.sections.length - 1 : 0]; if (classOf(q) >= ROADS || !carries(s)) return null; const others = plain(roadsAt(q.points[e ? lastOf(q) : 0], id, coming)); if (armsIn(others) != 2) return null; const A = around({ ...q, id }, e, toOthers(others)); if (!A) return null;
    const b = A.beside, link = o => o.type.endsWith('_link'), count = s => profile(s).f + profile(s).b, turn = a => a.x * A.ahead.x + a.z * A.ahead.z; if (b && !q.joins?.[e]) { const t = b.q.sections[b.along ? 0 : b.q.sections.length - 1], n = count(s) - count(t); if (link(q) != link(b.q) ? link(b.q) : n ? n > 0 : turn(A.slip) <= turn(b)) return null; }
    return { ...A, e, others, right: rightOf(A), angle: turn(A.slip) };
  }
  function rightOf({ slip, ahead, way }) { let i = 1; while (i < slip.u.length - 1 && slip.u[i] < 25) i++; const p = slip.line[i], [x, z] = slip.line[0]; return ((p[0] - x) * -ahead.z + (p[1] - z) * ahead.x) * way >= 0; }
  /* may a street that was just drawn be joined to a lane by itself */
  const fits = (q, A) => one(q) && A.angle < (q.type.endsWith('_link') ? STEEP : FLAT);
  /* The street of `ahead` with one more lane from the node for len metres, on the side where the slip road is, or (len < 0) without it again */
  function laned({ ahead: a, way, right }, len) {
    let { q } = a; const d = way * (a.along ? 1 : -1), side = right == d > 0 ? 'right' : 'left', node = a.node.id, add = len > 0, usual = usualBlend(classOf(q)), { xy, at } = pathOf(q), s = lengths(xy), here = s[at[a.i]], far = here + (a.along ? 1 : -1) * abs(len), begin = at_ => { const i = q.points.findIndex(p => p.id == at_); if (!i || i == lastOf(q)) return -1; const k = q.sections.findLastIndex(s => startOf(q, s) <= i); if (q.sections[k].at == at_) return k; q = { ...q, sections: [...q.sections.slice(0, k + 1), { ...q.sections[k], at: at_ }, ...q.sections.slice(k + 1)] }; return k + 1; };
    let end = null; if (far > LEAST && far < s.at(-1) - LEAST) { if (add) [q, end] = pointAt(q, far); else { const l = q.sections.map(o => [abs(s[at[startOf(q, o)]] - far), o.at]).sort((x, y) => x[0] - y[0])[0]; end = l[0] < 3 ? l[1] : null; if (!end) return q; } } const marks = [begin(node), end ? begin(end) : -1], i = q.points.findIndex(p => p.id == node), j = end ? q.points.findIndex(p => p.id == end) : a.along ? lastOf(q) : 0, [lo, hi] = [min(i, j), max(i, j)];
    q = { ...q, sections: q.sections.map(o => {
      const n = startOf(q, o); if (n < lo || n >= hi || !carries(o)) return o; const l = o.strips, first = l.findIndex(k => DRIVEN.has(k.kind)), last = l.findLastIndex(k => DRIVEN.has(k.kind)), { like, ...rest } = o; let r, v; if (add) { v = side == 'right' ? last + 1 : first; r = { ...rest, ...withStrip(o, v, { kind: 'lane', width: l[side == 'right' ? last : first].width, dir: d }) }; r.edges = shortened(r, v, side); } else { v = side == 'right' ? last : first; if (first == last || l[v].dir != d) return o; r = { ...rest, ...withoutStrip(o, v) }; const e = side == 'right' ? v : first; if (r.edges[e]?.kind == 'short') r.edges[e] = null; } if (!r.edges.some(Boolean)) delete r.edges; return shifted(r, shiftFor(o, r.strips, side));
    }) };
    for (const id of [node, end]) { const k = q.sections.findIndex(s => s.at == id); if (k > 0) q = withSection(q, k, { ...q.sections[k], blend: add && id == node ? 0 : usual }); } if (add) return q;
    /* sections that were there only for the lane */
    for (const id of [node, end]) { const k = q.sections.findIndex(s => s.at == id); if (k < 1) continue; const [x, y] = [q.sections[k - 1], q.sections[k]].map(({ at, blend, like, tail, ...o }) => ({ ...o, edges: o.edges?.some(Boolean) ? o.edges : undefined, shift: o.shift || 0 })), flat = o => JSON.stringify(o, ['on', 'type', 'strips', 'edges', 'marked', 'shift', 'kind', 'width', 'dir', 'bed', 'height']); if (flat(x) == flat(y)) q = { ...q, sections: q.sections.filter((_, i) => i != k) }; } return end ? tidied(q, end) : q;
  }
  /* metres to which the street ahead lets a new lane go */
  const roomOf = A => A.ahead.room;
  /* the road under the pointer that the end e of a street can be joined to: { id, q: the road with a point there, node, A, lane, lanes } ; id: of the street, p: place on the ground */
  function target(id, q, e, p, free) {
    let best = null, d = 1e9; for (const [k, o] of nearby(p, 12)) { if (k == id || classOf(o) >= ROADS || !o.sections.some(carries) || o.joins && lineDistance(pathOf(o).xy, p.x, p.z) > 3) continue; const n = nearestOn(o, p.x, p.z), w = reach(o); if (n.d < w + 1.5 && n.d - w < d) { d = n.d - w; best = { k, o, n }; } } if (!best) return null;
    const { k, o, n } = best, { xy, at } = pathOf(o), s = lengths(xy), u = s[n.k - 1] + hypot(n.x - xy[n.k - 1][0], n.z - xy[n.k - 1][1]), close = o.points.map((p, i) => [abs(s[at[i]] - u), i]).filter(([v, i]) => v < (i && i < lastOf(o) ? 2.5 : 5)).sort((a, b) => a[0] - b[0])[0], [road, node] = close ? [o, o.points[close[1]].id] : pointAt(o, u, free), at_ = road.points.find(p => p.id == node); if (at_.in) return null;
    const slip = { ...q, id, joins: q.joins && [e ? q.joins[0] : null, e ? null : q.joins[1]], points: q.points.map((p, i) => i == (e ? lastOf(q) : 0) ? { ...at_, g: undefined } : p), sections: q.sections.map(s => s.at == q.points[e ? lastOf(q) : 0].id ? { ...s, at: node } : s) }, coming = new Map([[k, road], [id, slip]]), out = { id: k, q: road, slip, node, lane: null }, A = armsIn(plain(roadsAt(at_, id, coming))) == 2 && slipAt(id, slip, e, coming); if (!A) return out;
    /* the lane nearest to the pointer */
    const a = A.ahead, v = ((p.x - at_.x) * -a.z + (p.z - at_.z) * a.x) * A.way, lane = A.seats.reduce((b, s, i) => abs(s.o - v) < abs(A.seats[b].o - v) ? i : b, 0); return { ...out, A, lane, of: A.seats.length, road: a };
  }
  /* closed loops over the lanes of a road near a node, [loop of x, z, is it the one] */
  function lanesShown({ A, lane }, room = 45) { const out = []; for (const a of [A.ahead, A.beside]) { if (!a) continue; const n = a.u.findIndex(u => u > room), line = n > 0 ? a.line.slice(0, n + 1) : a.line, w = a == A.ahead ? A.way : -A.way, seats = a.seats(w); seats.forEach((s, i) => out.push([[...beside(line, s.o * w - s.width * .42), ...beside(line, s.o * w + s.width * .42).reverse()], a == A.ahead && i == lane])); } return out; }
  return { linked, aligned, grown, widening, widened, handles, begun, tidied, slipAt, fits, laned, roomOf, target, lanesShown, laneOf: (j, n) => laneNow(j, n), FRESH };
}
