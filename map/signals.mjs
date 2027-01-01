// Stop lines, signal posts, and where bus and tram routes cross junctions, from the finished tiles and traffic.json. Run it last.
// usage: node signals.mjs DIR   (writes DIR/signals.json; it only fits the traffic.json it was made from)
import fs from 'fs'; import { createFlow, readStreets, readRoutes, turnRound } from '../game/city/flow.js'; import { createJunctions } from '../game/city/junctions.js'; import { Grid, createRules, on, strew } from '../game/city/signal-rules.js'; import { covers } from '../game/city/crossroads.js';
const T = 500, R = 9000, dir = process.argv[2], read = f => JSON.parse(fs.readFileSync(dir + '/' + f)), { min, max, abs, hypot, floor, round } = Math;
const D = read('traffic.json'), E = readStreets(D), lines = readRoutes(D), flow = createFlow(E, read('flow.json'), { reach: 500, limit: 200 }), net = createJunctions(E, flow);

const zebras = new Grid(), posts = new Grid(), roads = new Grid();
for (const f of fs.readdirSync(dir).filter(f => /^r\d.*json$/.test(f))) for (const t of read(f)) {
  const ox = t.i * T - R, oz = t.j * T - R; for (const q of t.x) zebras.add(q[0] / 10 + ox, q[1] / 10 + oz, [q[0] / 10 + ox, q[1] / 10 + oz]); for (const q of t.s) posts.add(q[0] / 10 + ox, q[1] / 10 + oz, [q[0] / 10 + ox, q[1] / 10 + oz]);
  for (const j of t.jn || []) if (!j.soft) for (let x = j.box[0]; x < j.box[2]; x += 10) for (let z = j.box[1]; z < j.box[3]; z += 10) if (covers(j, x, z)) roads.add(x / 10 + ox, z / 10 + oz, [x / 10 + ox, z / 10 + oz, .6]);
  for (const r of t.r) if (!(r[3] & 2) && !(r[3] & 512) && (r[0] < 5 || r[0] > 7)) { const l = []; for (let i = 4; i < r.length; i += 2) l.push([r[i] / 10 + ox, r[i + 1] / 10 + oz]); strew(roads, l, r[1] / 20); }
}

/* bus routes that mostly run against one-way streets are listed backwards */
const oneWay = new Grid(), flip = []; for (const q of E) if (q.one) for (let s = 0; s < q.L; s += 4) { const p = on(q, 1, s, 0); oneWay.add(p[0], p[2], [...p, q.w]); }
lines.forEach((r, i) => { if (r.k != 'b') return; let against = 0; for (let s = 0; s < r.L; s += 6) { const [x, , z, dx, dz] = on(r, 1, s, 0); let near = 1e9, dot = 0; for (const [u, , v, ex, ez, w] of oneWay.near(x, z, 8)) { const d = hypot(u - x, v - z); if (d < w / 2 + 2 && d < near) { near = d; dot = dx * ex + dz * ez; } } if (dot < -.8) against += 6; } if (against > r.L * .25) { flip.push(i); turnRound(r); } });

const rules = createRules({ net, flow, lines }), stop = {}, out = [], count = { lit: 0, approaches: 0, posts: 0, hidden: 0, passages: 0 }, keep = a => { stop[a.k] = round(a.stop * 10); };
for (const J of net.list) if (J.approaches.some(a => net.gate[a.k])) { rules.examine(J); J.approaches.forEach((a, i) => { rules.stopLine(J, i, zebras, posts); keep(a); }); }
for (const r of [...lines, ...lines]) rules.clearRoute(r, keep); // twice, because a line moved back may reach the next rails
for (const J of net.list) if (J.lit && rules.moves.has(J)) { count.lit++; net.groups(J); for (const a of J.approaches) { const l = rules.postsOf(a, roads); count.approaches++; count.posts += l.length; if (!l.length) count.hidden++; out.push(...l.flat()); } }
const paths = lines.map(r => rules.passages(r).flat()), tracks = {}, routeTracks = {}; let level = 0; count.passages = paths.reduce((n, l) => n + l.length / 4, 0);
for (const q of E) for (const d of q.one ? [1] : [1, -1]) if (!net.inner[q.i]) { const l = rules.tracksOf(q, d); if (l.length) { tracks[flow.id(q, d)] = l; level += l.length / 4; } }
lines.forEach((r, i) => { if (r.k != 'b') return; const l = rules.routeTracksOf(r, paths[i]); if (l.length) routeTracks[i] = l; });
const nodes = net.list.map(J => J.nodes[0].k); // which junction is which, for network.js
fs.writeFileSync(dir + '/signals.json', JSON.stringify({ streets: E.length, stop, posts: out, routes: paths, flip, tracks, routeTracks, nodes })); console.log(count, 'rail crossings', level, 'turned routes', flip.length, 'roundabout streets', net.ring.reduce((a, b) => a + b, 0), 'MB', fs.statSync(dir + '/signals.json').size / 1e6);
