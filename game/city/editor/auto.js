/* The surface of a junction that nobody took over: the links that the network makes there and the same rule as in paving.js, while the streets stay whole. For the editor and map/joints.mjs. No three.js.
   Such a junction keeps: nodes, auto: true, shape, shapes, and
   cuts: [[id of a street, from, to in metres], …] what of the streets is not drawn, as the surface lies there,
   ways: those of these streets that nobody changed, so that a tile, which knows only changed ones, can draw the rest of them,
   own: [curve, …] streets that only this junction has: the ring of a roundabout */
import { adopted } from './adopt.js'; import { pave } from '../paving.js'; import { classOf, lengths, lineDistance, pathOf } from '../roads.js'; import { inside } from '../crossroads.js';
const cm = v => Math.round(v * 100) / 100, STREET = 5, BARE = 4, SMALL = 5; // metres: a longer piece of a street that the surface does not reach stays; points: a junction with no more of them is left to its streets then

/* nodes: [{ id, x, z }, …] points of the junction; near: [[id, curve], …], net: from localNetwork for them; changed(id): is the street among the changes, ofMap: crossings and stop lines there come from the map. high: as in adopt.js, ground, top: as in paving.js. Returns the junction or null when fewer than two streets meet or the links leave out a street of a small one */
export function surfaced(j, { nodes, near, net, changed, high, ground, top, ofMap = true }) {
  let n = 0; const a = adopted({ nodes, near, net, high, newId: () => j.id + '/' + n++, whole: true }); if (!a) return null;
  const now = new Map(near); for (const [id, q] of a.parts) q ? now.set(id, q) : now.delete(id); const s = pave({ id: j.id, links: a.links, areas: a.areas }, id => now.get(id), [...now].filter(([, q]) => classOf(q) < STREET), ground, top); if (!s) return null;
  let bare = false; const plain = k => ofMap ? { ...k, stops: [], zebras: [] } : k, curves = new Map(near), ring = a.ring && a.parts.find(q => q[0] == a.ring)[1], fills = [s.shape, ...s.shapes].map(q => q.fill), cuts = [...a.gone].flatMap(([id, l]) => covered(curves.get(id), l, fills, ring && pathOf(ring).xy, () => { bare = true; }).map(([u, v]) => [id, cm(u), cm(v)])), own = ring ? [{ ...ring, id: a.ring, from: [...a.gone.keys()][0] }] : [], ways = [...new Set(cuts.map(c => c[0]))].filter(id => !changed(id)).map(id => curves.get(id));
  if (bare && !ring && nodes.length <= SMALL) return null; const { shape, shapes, arms, corners, radius, round, spots, auto, ways: w_, own: o_, ...rest } = j; return { ...rest, ...(ofMap && { auto: true }), x: a.x, z: a.z, nodes: nodes.map(p => p.id), spots: nodes.map(p => [cm(p.x), cm(p.z)]), shape: plain(s.shape), ...(s.shapes.length && { shapes: s.shapes.map(plain) }), cuts, ...(ways.length && { ways }), ...(own.length && { own }) };
}
/* the cuts of a street without the long pieces over which nothing would lie, neither the surface nor the ring */
function covered(q, cuts, fills, ring, left) {
  const { xy } = pathOf(q), s = lengths(xy), at = u => { let i = 1; while (i < s.length - 1 && s[i] < u) i++; const t = (u - s[i - 1]) / (s[i] - s[i - 1] || 1); return [0, 1].map(k => xy[i - 1][k] + (xy[i][k] - xy[i - 1][k]) * t); }, out = [];
  for (const [a, b] of cuts) { const n = Math.max(1, Math.ceil((b - a) / .5)), d = (b - a) / n, free = Array.from({ length: n }, (_, i) => { const [x, z] = at(a + d * (i + .5)); return !fills.some(l => inside(l, x, z)) && !(ring && lineDistance(ring, x, z) < 3); }); let from = a; for (let i = 0; i < n;) { if (!free[i]) { i++; continue; } let k = i; while (k < n && free[k]) k++; if ((k - i) * d > BARE) { left(); if (i) out.push([from, a + d * i]); from = a + d * k; } i = k; } if (b - from > .01) out.push([from, b]); } return out;
}
/* ends of slip roads that a junction swallows: they are no longer joined to a lane, as its links lead there */
export const swallowed = ({ nodes, near, net }) => { const a = adopted({ nodes, near, net, newId: () => 'x', whole: true }), curves = new Map(near); return a ? [...a.gone].flatMap(([id, l]) => [0, 1].filter(e => curves.get(id).joins?.[e] && l.some(([u, v]) => e ? v > a.lengths.get(id) - .5 : u < .5)).map(e => [id, e])) : []; };
