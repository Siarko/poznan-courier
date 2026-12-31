/* Traffic rules that OpenStreetMap knows about the map: speed limits, who may not enter, bikes against the traffic, arrows on lanes, forbidden turns. What people decide in the editor (rules.js) goes over them. No three.js.
   laws.json, for the whole network (map/laws.mjs):
     forms: [{ limit: km/h, allow: { car: false, bike: true, … }, guests: only those who have business there may drive in, contra: bikes may ride against a one-way street, ahead, against: [arrows of each lane from the left as its driver sees them, 1 left + 2 on + 4 right, …] }, …]
     ways: for each form the numbers of its curves, each less the one before it; turns: [x, z in decimetres, from, to: numbers of curves, 1 = the only way allowed, bits of those concerned (USERS in rules.js), …]
   street-laws.json, for the streets in traffic.json: { streets: their number, forms: [{ sign, barred, guests, ahead, against }, …], of: [form of each street], bans: as in rules.js } */
import { allowed } from './rules.js';
const { min, max, hypot, abs } = Math;
export const DRIVE = [80, 45, 38, 25, 15], TYPICAL = [100, 50, 50, 40, 20]; // by class of the street: mean km/h over a whole route, and the limit it was estimated for
export const GUESTS = 4; // how much longer a way through such a street seems
/* mean km/h where the limit is known */
export const pace = (c, limit) => limit ? min(limit, DRIVE[c] * limit / TYPICAL[c]) : DRIVE[c];
export const LEFT = 1, ON = 2, RIGHT = 4;

/* number of a curve → number of its form */
export function lawsOf(file) { const m = new Map(); file?.ways.forEach((l, f) => { let n = 0; for (const d of l) m.set(n += d, f); }); return m; }
/* f: from meaningOf in graph.js. open: who could go there if the map closed it to nobody; a private yard is not a part of the network that something is missing from */
export function underLaw(f, law) {
  const fits = d => f.lanes.filter(l => l.kind == 'lane' || l.kind == 'bus').filter(l => l.dir == d), put = (list, d) => { const l = fits(d); if (list?.length == l.length) l.forEach((q, i) => arrows.set(q, list[d > 0 ? i : l.length - 1 - i])); }, arrows = new Map(); put(law.ahead, 1); put(law.against, -1);
  const allow = allowed(f.allow, law.allow); return { ...f, allow, open: f.allow | allow, ...(arrows.size && { lanes: f.lanes.map(q => arrows.has(q) ? { ...q, arrows: arrows.get(q) } : q) }), ...(law.limit && f.driven && { limit: law.limit }), ...(law.guests && { guests: true }), ...(law.contra && f.dir && { contra: true }) };
}
/* forbidden turns of the graph, [line, direction, line, direction, bits, …]. nodeAt(x, z in decimetres): number of a node, also of one that was moved */
export function turnsUnderLaw(g, turns, nodeAt) {
  const bans = [], only = new Map(), numbers = new Map(g.ids.map((id, w) => [id, w])), way = n => numbers.get('osm:w' + n), at = (e, w) => { const l = []; for (let k = g.near[e]; k < g.near[e + 1]; k++) if (g.way[g.joints[k]] == w) l.push(g.joints[k]); return l; }, dir = i => g.forms[g.form[i]].dir, out = (i, e) => g.from[i] == e ? 1 : -1;
  for (let k = 0; k < turns.length; k += 6) {
    const e = nodeAt(turns[k], turns[k + 1]), a = way(turns[k + 2]), b = way(turns[k + 3]); if (e === undefined || a === undefined || b === undefined) continue; const [i, more] = at(e, a); if (i === undefined || more !== undefined || g.from[i] == g.to[i]) continue; const s = -out(i, e), ends = at(e, b).filter(j => j != i); if (dir(i) == -s || !ends.length) continue;
    if (turns[k + 4]) { const key = i * 2 + (s < 0), q = only.get(key) || { i, s, e, ends: [], bits: turns[k + 5] }; q.ends.push(...ends); only.set(key, q); } else if (ends.length == 1 && dir(ends[0]) != -out(ends[0], e)) bans.push(i, s, ends[0], out(ends[0], e), turns[k + 5]);
  }
  for (const { i, s, e, ends, bits } of only.values()) for (let k = g.near[e]; k < g.near[e + 1]; k++) { const j = g.joints[k], d = out(j, e); if (j != i && !ends.includes(j) && g.forms[g.form[j]].driven && dir(j) != -d) bans.push(i, s, j, d, bits); } return bans;
}

/* the laws of the streets from traffic.json, before anything is changed in them; the result: the forbidden turns */
export function streetsUnderLaw(E, laws) { if (laws?.streets != E.length) return []; laws.of.forEach((f, i) => { if (f >= 0) Object.assign(E[i], laws.forms[f]); }); return laws.bans; }
/* what a street that replaces another one takes over from it; d: 1 when both go the same way */
export function inherit(q, old, d) { for (const k of ['sign', 'barred', 'guests']) if (old[k]) q[k] = old[k]; const [a, b] = d > 0 ? [old.ahead, old.against] : [old.against, old.ahead]; if (a?.length == q.fwd) q.ahead = a; if (b?.length == q.back) q.against = b; return q; }
/* the same turns in streets with other numbers: `was` = number in the old list, `part` = a piece of the old street. place([x, z, dx, dz]): [street, direction] */
export function carryBans(bans, old, E, place) {
  if (!bans.length || old == E) return bans; const whole = new Map(), out = []; for (const q of E) if (q.was != null && !q.part) whole.set(q.was, q.i);
  /* a place near the node, on the way out of a street or into it */
  const near = (q, d, last) => { const n = q.n, back = last == d > 0, step = back ? -1 : 1, first = back ? n - 1 : 0, reach = min(4, q.L / 2); let left = reach; for (let i = first; i + step >= 0 && i + step < n; i += step) { const a = i * 3, b = (i + step) * 3, dx = q.p[b] - q.p[a], dz = q.p[b + 2] - q.p[a + 2], L = hypot(dx, dz) || 1e-6; if (L >= left) { const s = last ? -1 : 1; return [q.p[a] + dx / L * left, q.p[a + 2] + dz / L * left, dx / L * s, dz / L * s]; } left -= L; } return null; };
  for (let k = 0; k < bans.length; k += 5) { const [i, d, j, e, bits] = bans.slice(k, k + 5), find = (n, d, last) => { if (whole.has(n)) return [whole.get(n), d]; const s = near(old[n], d, last), q = s && place(s); return q && [q[0].i, q[1]]; }, a = find(i, d, true), b = find(j, e, false); if (a && b && a[0] != b[0]) out.push(...a, ...b, bits); } return out;
}
/* The place across the carriageway (0 the leftmost lane … 1) for a car that goes left (-1), on (0) or right (1), the nearest one whose arrows let it; null when no lane has them */
export function laneFor(q, d, turn, ln) { const l = d > 0 ? q.ahead : q.against; if (!l || l.length < 2) return null; const bit = turn < 0 ? LEFT : turn > 0 ? RIGHT : ON; let best = null, least = 9; l.forEach((v, i) => { const at = i / (l.length - 1); if (v & bit && abs(at - ln) < least) { least = abs(at - ln); best = at; } }); return best; }
export const topOf = forms => forms.reduce((n, f) => f.limit && f.driven ? max(n, pace(0, f.limit)) : n, 0);
