/* Shapes of junctions worked out from all the streets that meet, for the editor and for map/shape.mjs. meets(point, coming): [[id, street, number of the point], …], nodeOf(id, junction, coming): the point, tracks(x, z): curves of tracks around, top(y, streets) gives the height of the surface at a place. No three.js. */
import { isBare, DRIVEN, classOf, pathOf, piecesOf, lengths } from '../roads.js'; import { armOf, shapeOf, raise } from '../crossroads.js'; import { joinedAt } from './lanes.js';
const { min, max, abs } = Math, MEETS = 5, AHEAD = 70, cm = v => Math.round(v * 100) / 100; // classes that make a junction are below MEETS; metres of an arm that are looked at
export function createJoints({ tracks = () => [], meets, nodeOf, top: topFor, ground }) {
  const sectionOf = (q, i, along) => { const l = q.sections, k = max(0, l.findLastIndex(s => { const n = q.points.findIndex(p => p.id == s.at); return along ? n <= i : n < i; })); return l[k]; }, isRoad = (q, s) => classOf(s.type ? s : q) < MEETS && s.type != 'line' && s.strips.some(k => DRIVEN.has(k.kind));
  const known = new WeakMap(), rimsOf = q => { if (!known.has(q)) known.set(q, piecesOf(q).rims); return known.get(q); };
  /* an arm with the edges that its street has at each place; t0: metres of the street where it begins, d: 1 as the points go, -1 against them */
  function edged(a, q, t0, d) { const R = rimsOf(q); if (!R.length) return a; const at = u => { const t = t0 + max(0, u) * d; let i = 0; while (i < R.length - 2 && R[i + 1][0] < t) i++; const [x, y] = [R[i], R[min(i + 1, R.length - 1)]], f = min(1, max(0, (t - x[0]) / (y[0] - x[0] || 1))), l = x[1] + (y[1] - x[1]) * f, r = x[2] + (y[2] - x[2]) * f; return d > 0 ? [l, r] : [-r, -l]; }, line = [], u = []; a.line.forEach((p, i) => { if (i > 1) { const o = a.line[i - 1], n = max(1, Math.ceil((a.u[i] - a.u[i - 1]) / 2)); for (let k = 1; k < n; k++) { line.push([o[0] + (p[0] - o[0]) * k / n, o[1] + (p[1] - o[1]) * k / n]); u.push(a.u[i - 1] + (a.u[i] - a.u[i - 1]) * k / n); } } line.push(p); u.push(a.u[i]); }); const sides = u.map(at); return { ...a, rim: { line, u, lo: sides.map(s => s[0]), hi: sides.map(s => s[1]) } }; }
  /* the ways out of a group of points: [arms, points] */
  function armsOf(nodes, coming) {
    const arms = [];
    for (const node of nodes) for (const [id, q, i] of meets(node, coming)) for (const along of [true, false]) {
      if (joinedAt(q, i)) continue; const last = q.points.length - 1; if (along ? i == last : !i) continue; const s = sectionOf(q, i, along); if (!isRoad(q, s)) continue; const { xy, at: marks } = pathOf(q), t = lengths(xy), out = k => abs(t[marks[k]] - t[marks[i]]); let own = false, free = 1e9; for (let k = i + (along ? 1 : -1); k >= 0 && k <= last && out(k) < AHEAD; k += along ? 1 : -1) { if (nodes.some(n => n.id == q.points[k].id)) { own = true; break; } if (free > 1e8 && armsCount(q.points[k], coming) > 2) free = out(k); } if (own) continue;
      let line = along ? xy.slice(marks[i]) : xy.slice(0, marks[i] + 1).reverse(); const u = lengths(line), k = u.findIndex(v => v > AHEAD); if (k > 0) line = line.slice(0, k + 1); if (lengths(line).at(-1) < 1) continue; const a = armOf(q, s, line, along, id + (along ? '>' : '<'), free); arms.push(nodes.length > 1 ? edged(a, q, t[marks[i]], along ? 1 : -1) : a);
    } return arms;
  }
  /* the streets between the points of a group, seen from both ends; way: 1 driven only outwards, -1 only inwards */
  function withinOf(nodes, coming) {
    const out = [], ids = new Set(nodes.map(p => p.id)), done = new Set(); if (nodes.length < 2) return out;
    for (const node of nodes) for (const [id, q, i] of meets(node, coming)) { if (done.has(id + i)) continue; done.add(id + i); const k = q.points.findIndex((p, n) => n > i && ids.has(p.id)); if (k < 0) continue; const s = sectionOf(q, i, true); if (!isRoad(q, s)) continue; const { xy, at: marks } = pathOf(q), line = xy.slice(marks[i], marks[k] + 1), t = lengths(xy); if (lengths(line).at(-1) > AHEAD || lengths(line).at(-1) < 1) continue; const dirs = new Set(s.strips.filter(k => DRIVEN.has(k.kind)).map(k => k.dir || 0)), way = dirs.size == 1 ? [...dirs][0] : 0, key = id + '|' + i; out.push({ ...edged(armOf(q, s, line, true, key, 1e9), q, t[marks[i]], 1), inner: true, way }, { ...edged(armOf(q, s, [...line].reverse(), false, key, 1e9), q, t[marks[k]], -1), inner: true, twin: true, way: -way }); } return out;
  }
  const tracksOf = (j, nodes) => nodes.length > 1 && nodes.some(p => p.y != null) ? tracks(j.x, j.z).map(q => ({ line: pathOf(q).xy, w: q.sections[0].strips.reduce((n, s) => n + s.width, 0) / 2 })) : [];
  /* the shape for what meets there now, or null */
  function shaped(j, coming) {
    const nodes = j.nodes.map(id => nodeOf(id, j, coming)).filter(Boolean); if (!nodes.length) return null; const mean = f => cm(nodes.reduce((s, p) => s + f(p), 0) / nodes.length), next = { ...j, x: mean(p => p.x), z: mean(p => p.z), nodes: nodes.map(p => p.id), spots: nodes.map(p => [cm(p.x), cm(p.z)]) }, r = shapeOf(next, armsOf(nodes, coming), withinOf(nodes, coming), tracksOf(next, nodes)); if (!r) return null; if (nodes.every(p => meets(p, coming).every(([id, q]) => isBare({ ...q, id })))) r.shape.bare = true; delete next.y; if (nodes.some(p => p.y != null)) next.y = mean(p => p.y ?? ground(p.x, p.z)); if (next.y == null) return { ...next, shape: r.shape };
    const top = topFor(next.y, [...new Map(nodes.flatMap(p => meets(p, coming)).map(([id, q]) => [id, q])).values()]);
    return { ...next, shape: r.shape.fill.some(([x, z]) => top(x, z) > ground(x, z) + .3) ? raise(r.shape, top) : r.shape };
  }
  function armsCount(p, coming) { let n = 0; for (const [, q, i] of meets(p, coming)) if (!joinedAt(q, i)) for (const along of [true, false]) if ((along ? i < q.points.length - 1 : i > 0) && isRoad(q, sectionOf(q, i, along))) n++; return n; }

  return { armsOf, withinOf, tracksOf, armsCount, shaped };
}
