import { newId } from './names.js'; import { crossOf, LINE } from '../street-kinds.js';
const { hypot, min, max, round } = Math, cm = v => round(v * 100) / 100, NEAR = .3; // metres between two places that are one

/* Own paths of the network: lines that only games and the editor see. A path is a curve of the type `line` with `use`, a list of who moves along it; points with `tie` stick to the curve of that id (graph.js joins them).
   p: { x, z } on the ground under the pointer, at: the pointer */
export function createPathTool({ network, history, city, edits, changed, note }) {
  let points = [], ghost = null, last = ['walk', 'bike']; const ground = network.ground;
  /* a node, the nearest place of a line, or the ground */
  function place(at, p) {
    const g = network.graph, q = at && network.under(at); if (q?.node != null) { const i = g.joints[g.near[q.node]]; return { x: g.X[q.node], z: g.Z[q.node], tie: g.ids[g.way[i]] }; } if (q?.line == null) return { x: p.x, z: p.z };
    let best = null, d = 1e9; for (let k = g.start[q.line] + 1; k < g.start[q.line + 1]; k++) { const x = g.px[k - 1], z = g.pz[k - 1], u = g.px[k] - x, v = g.pz[k] - z, t = min(1, max(0, ((p.x - x) * u + (p.z - z) * v) / (u * u + v * v || 1))), e = hypot(p.x - x - u * t, p.z - z - v * t); if (e < d) { d = e; best = { x: x + u * t, z: z + v * t, tie: g.ids[g.way[q.line]] }; } } return best;
  }
  const show = () => network.sketch(ghost && points.length ? [...points, ghost] : points);
  /* list: [{ x, z, tie }, …] */
  function build(list, use, name = 'Nowa ścieżka') {
    const id = 'u:' + newId(), P = list.map(p => ({ id: 'u:' + newId(), x: cm(p.x), z: cm(p.z), ...(p.tie && { tie: p.tie }) })), q = { id, kind: 'curve', type: 'line', name: '', use, smooth: true, points: P, sections: [{ at: P[0].id, on: 'ground', ...crossOf(LINE) }] };
    history.begin(name); city.setObjects([...edits.values(), q]); changed(); network.seek(q); return id;
  }
  return {
    get points() { return points; }, get drawing() { return points.length > 0; }, place, build,
    add(at, p) { const q = place(at, p), l = points.at(-1); if (l && hypot(l.x - q.x, l.z - q.z) < NEAR) return this.finish(); points.push(q); ghost = null; show(); return null; },
    hover(at, p) { ghost = at && p ? place(at, p) : null; show(); }, back() { points.pop(); show(); },
    finish() { if (points.length < 2) { if (points.length) note('Ścieżka potrzebuje co najmniej dwóch punktów.'); return null; } const l = points; this.cancel(); return build(l, last); }, cancel() { points = []; ghost = null; show(); }, used(l) { if (l.length) last = l; },
    /* fills the gap between the end of a path and the way it does not reach */
    bridge(p) { const g = network.graph, near = network.nearestLine(p.x2, p.z2, p.line), f = network.form(p.line), use = ['walk', 'bike'].filter((k, i) => f.allow & [2, 4][i]); return build([{ x: p.x, z: p.z, tie: g.ids[g.way[p.line]] }, { x: p.x2, z: p.z2, ...(near != null && { tie: g.ids[g.way[near]] }) }], use, 'Połączenie przerwy'); },
    ground,
  };
}
