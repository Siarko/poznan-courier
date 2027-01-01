/* What people decided about the network and streets do not tell: who may use a way, how fast, what is closed, own labels, forbidden turns. Kept among the objects of edits.json; no three.js.
   use:  { id, kind: 'use', way: id of the curve, x, z: middle of the line it is about, or whole: true, spots: [[x, z, dx, dz], …] middles and directions of its lines, allow: { car: false, … }, rank: 0 … 4 like classOf in roads.js, speed: km/h, closed, tags: [words] }
   turn, also one that lifts a ban of the map, with nobody in `deny`: { id, kind: 'turn', x, z: the node, at: its point in a curve, which may have moved since, from, to: [x, z, dx, dz] places on the two lines and the way one drives there, ways: [from, to], deny: [who] }
   mover: { id, kind: 'mover', name, speed: km/h }: an own kind of traffic; its id stands beside `car` in `allow` and in the `use` of an own path.
   links: which lane goes on as which, see manual-links.js.
   The network of the traffic has no ids of curves, so there the places decide. */
import { isCurve, after } from './roads.js'; import { isLinks, isSeam, isCut, checkLinks, graphLinks } from './manual-links.js';
export const USERS = { car: 1, walk: 2, bike: 4, tram: 8, rail: 16, bus: 32 }, DENIED = ['car', 'bus', 'bike']; // bits of `allow` in graph.js; whom a new ban of a turn concerns
const { hypot, abs, max } = Math, NEAR = 1.5;
export const isJoin = q => q.kind == 'join'; // { id: 'join', kind: 'join', size: gaps up to so many metres are filled, except: [[x, z], …] }
export const isUse = q => q.kind == 'use', isTurn = q => q.kind == 'turn', isMover = q => q.kind == 'mover', isRule = q => isUse(q) || isTurn(q) || isMover(q) || isJoin(q) || isLinks(q) || isSeam(q) || isCut(q);
/* own kinds of traffic among the edits, with their bits */
export const MOST_MOVERS = 24, moversOf = edits => [...edits].filter(isMover).sort((a, b) => a.id < b.id ? -1 : 1).slice(0, MOST_MOVERS).map((q, i) => ({ id: q.id, name: q.name, speed: q.speed, bit: 64 << i }));
export const bitOf = (k, movers = []) => USERS[k] || movers.find(q => q.id == k)?.bit || 0, bitsOf = (l, movers) => l.reduce((n, k) => n | bitOf(k, movers), 0);
export const allowed = (bits, allow = {}, movers) => { for (const k in allow) { const b = bitOf(k, movers); bits = allow[k] ? bits | b : bits & ~b; } return bits; };
/* a rule about nothing is not kept */
export const empty = q => !q.closed && !q.speed && q.rank == null && !q.tags?.length && !Object.keys(q.allow || {}).length;
export function checkRule(q) {
  if (isLinks(q) || isSeam(q) || isCut(q)) return checkLinks(q); const place = p => Array.isArray(p) && p.length == 4 && p.every(Number.isFinite), words = l => Array.isArray(l) && l.every(k => typeof k == 'string');
  if (isJoin(q) ? !(q.size > 0) || q.except && !(Array.isArray(q.except) && q.except.every(p => Array.isArray(p) && p.length == 2 && p.every(Number.isFinite))) : isMover(q) ? !(typeof q.name == 'string' && q.name && q.speed > 0) : isTurn(q) ? !([q.x, q.z].every(Number.isFinite) && place(q.from) && place(q.to) && words(q.deny)) : typeof q.way != 'string' || !Array.isArray(q.spots) || !q.spots.every(place) || q.speed != null && !(q.speed > 0) || q.rank != null && ![0, 1, 2, 3, 4].includes(q.rank) || q.tags && !words(q.tags)) throw new Error('damaged rule ' + q.id);
}
/* a turn people decided about, instead of what the map says about it */
const settled = (bans, own) => { const out = []; for (let k = 0; k < bans.length; k += 5) if (own.slice(0, 4).some((v, i) => v != bans[k + i])) out.push(...bans.slice(k, k + 5)); if (own[4]) out.push(...own); return out; };
/* the rule of a line has the last word over the rule of its whole way */
const merged = (a, b) => ({ allow: { ...a.allow, ...b.allow }, rank: b.rank ?? a.rank, speed: b.speed ?? a.speed, closed: b.closed ?? a.closed, tags: [...new Set([...a.tags || [], ...b.tags || []])] });

const movedOf = edits => { const at = new Set(edits.filter(isTurn).map(q => q.at)), m = new Map(); if (at.size) for (const e of edits) if (isCurve(e)) for (const p of after(e)?.points || []) if (at.has(p.id)) m.set(p.id, p); return m; };
/* graph.js: gives lines other forms and finds the lines of the bans; g.bans: [line, direction, line, direction, bits, …]; g.ruled: [id of a rule, its lines, for a turn with directions] */
export function ruleGraph(g, edits, formOf) {
  graphLinks(g, edits); g.bans = g.law; g.ruled = []; g.top = 0; const uses = edits.filter(isUse), turns = edits.filter(isTurn), points = movedOf(edits); if (!uses.length && !turns.length) return; const middle = i => { const k = g.start[i] + g.start[i + 1] >> 1; return [g.px[k], g.pz[k]]; };
  const wanted = new Set([...uses.map(q => q.way), ...turns.flatMap(q => q.ways)]), of = new Map(); for (let i = 0; i < g.way.length; i++) { const id = g.ids[g.way[i]]; if (wanted.has(id)) of.has(id) ? of.get(id).push(i) : of.set(id, [i]); }
  const own = new Map(); for (const q of uses.sort((a, b) => !!b.whole - !!a.whole)) { let l = of.get(q.way) || []; if (!q.whole) { let best = -1, d = 1e9; for (const i of l) { const v = away(g, i, q.x, q.z); if (v < d) { d = v; best = i; } } l = best < 0 ? [] : [best]; } g.ruled.push([q.id, l]); for (const i of l) own.set(i, merged(own.get(i) || {}, q)); g.top = max(g.top, q.speed || 0); }
  for (const [i, q] of own) g.form[i] = formOf(g.forms[g.form[i]], q);
  for (const q of turns) { const node = points.get(q.at) || q, ends = [q.from, q.to].map(([x, z, dx, dz], k) => { let best = null, d = 1e9; for (const i of of.get(q.ways[k]) || []) { const e = [g.from[i], g.to[i]].findIndex(n => hypot(g.X[n] - node.x, g.Z[n] - node.z) < NEAR); if (e < 0) continue; const v = away(g, i, x, z); if (v < d) { d = v; best = [i, g.from[i] == g.to[i] ? (toward(g, i, x, z, dx, dz) > 0 ? 1 : -1) : (e == 1) == (k == 0) ? 1 : -1]; } } return best; }); g.ruled.push([q.id, ends.every(Boolean) ? ends : []]); if (ends[0] && ends[1]) g.bans = settled(g.bans, [...ends[0], ...ends[1], bitsOf(q.deny)]); }
}
const piece = (g, k, x, z) => { const ax = g.px[k - 1], az = g.pz[k - 1], dx = g.px[k] - ax, dz = g.pz[k] - az, t = Math.min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return hypot(x - ax - dx * t, z - az - dz * t); };
function away(g, i, x, z) { let d = 1e9; for (let k = g.start[i] + 1; k < g.start[i + 1]; k++) d = Math.min(d, piece(g, k, x, z)); return d; }
function toward(g, i, x, z, u, v) { let d = 1e9, s = 0; for (let k = g.start[i] + 1; k < g.start[i + 1]; k++) { const e = piece(g, k, x, z); if (e < d) { d = e; s = (g.px[k] - g.px[k - 1]) * u + (g.pz[k] - g.pz[k - 1]) * v; } } return s; }

/* The streets of the traffic get `limit` (km/h), another class `c`, `closed` (for everyone), `barred` (for its cars) and `tags`; nearest: from createRouter of their network */
export const placeIn = nearest => ([x, z, dx, dz]) => { let sign = 1; const q = nearest(x, z, { reach: 60 }); if (!q || q.d > NEAR) return null; const p = q.info.p, k = q.i * 3, u = p[k] - p[k - 3], v = p[k + 2] - p[k - 1], l = hypot(u, v) || 1, dot = (u * dx + v * dz) / l; if (abs(dot) < .9) return null; if (dot < 0) sign = -1; return [q.info, sign]; };
/* at: from placeIn; bans: forbidden turns of the map; the result: those together with the rules, as above */
export function ruleStreets(rules, at, bans = []) {
  for (const q of rules.filter(isUse).sort((a, b) => !!b.whole - !!a.whole)) for (const s of q.spots) { const e = at(s)?.[0]; if (!e) continue; if (q.speed) e.limit = q.speed; if (q.rank != null) e.c = Math.min(3, q.rank); if (q.closed != null) e.closed = q.closed; if (q.allow?.car != null) e.barred = !q.allow.car; if (q.tags) e.tags = [...new Set([...e.tags || [], ...q.tags])]; }
  for (const q of rules.filter(isTurn)) { const a = at(q.from), b = at(q.to); if (a && b && a[0] != b[0]) bans = settled(bans, [a[0].i, a[1], b[0].i, b[1], bitsOf(q.deny)]); } return bans;
}
