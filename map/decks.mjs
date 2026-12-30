// Adds to the base what only the finished tiles know: heights of the points of streets that lie on slabs, and the bridges as objects (bridges.json).
// Run it after base.mjs. usage: node decks.mjs DATA   (DATA holds the tiles and base/)
import fs from 'fs';
import { T, R, readBase } from '../game/city/world.js'; import { classOf } from '../game/city/roads.js'; import { SITES, isBridge as isModel } from '../game/city/landmarks.js';
const dir = process.argv[2], { abs, hypot, floor, min, max, round } = Math, cm = v => round(v * 100) / 100, cells = new Map(), decks = [], CELL = 25;
const tiles = fs.readdirSync(dir).filter(f => /^r\d.*json$/.test(f)).flatMap(f => JSON.parse(fs.readFileSync(dir + '/' + f)));
for (const t of tiles) {
  const ox = t.i * T - R, oz = t.j * T - R;
  for (const q of t.k) { const o = { c: q[0], ax: q[2] / 10 + ox, az: q[3] / 10 + oz, ay: q[4] / 100, bx: q[5] / 10 + ox, bz: q[6] / 10 + oz, by: q[7] / 100 }; o.L = hypot(o.bx - o.ax, o.bz - o.az) || .01; for (let i = floor((min(o.ax, o.bx) - 1) / CELL); i <= floor((max(o.ax, o.bx) + 1) / CELL); i++) for (let j = floor((min(o.az, o.bz) - 1) / CELL); j <= floor((max(o.az, o.bz) + 1) / CELL); j++) { const k = i + ',' + j, l = cells.get(k); l ? l.push(o) : cells.set(k, [o]); } }
  for (const q of t.m || []) decks.push({ q, a: [q[2] / 10 + ox, q[3] / 10 + oz], b: [q[5] / 10 + ox, q[6] / 10 + oz], ox, oz });
}
/* height of the slab of this class under a point, the closest one to y when it is known */
function slabAt(c, x, z, y) { let best = null, d = 1e9; for (const o of cells.get(floor(x / CELL) + ',' + floor(z / CELL)) || []) { if (o.c != c) continue; const s = ((x - o.ax) * (o.bx - o.ax) + (z - o.az) * (o.bz - o.az)) / o.L, v = abs((z - o.az) * (o.bx - o.ax) - (x - o.ax) * (o.bz - o.az)) / o.L; if (v > .25 || s < -.15 || s > o.L + .15) continue; const h = o.ay + (o.by - o.ay) * min(1, max(0, s / o.L)), e = y == null ? v : abs(h - y); if (e < d && (y == null || e < 1.5)) { d = e; best = h; } } return best; }
let raised = 0, points = 0; const named = [];
for (const f of fs.readdirSync(dir + '/base').filter(f => /^\d+_\d+\.json$/.test(f))) {
  const path = `${dir}/base/${f}`, text = fs.readFileSync(path, 'utf8'), at = text.indexOf('{"kind":"curve"'), end = text.indexOf('\n]}', at), head = text.slice(at, text.indexOf('\n', at)), { columns } = JSON.parse(head + ']}'), rows = JSON.parse('[' + text.slice(at + head.length, end) + ']'); let Y = columns.indexOf('y'); if (Y < 0) Y = columns.push('y') - 1;
  const { curves } = readBase(JSON.parse(text)); rows.forEach((r, i) => { const q = curves[i], c = classOf(q), on = q.sections[0].on; if (on == 'tunnel') return; const y = q.points.map(p => { const h = slabAt(c, p.x, p.z, p.y); return h == null ? p.y ?? null : cm(h); }); if (on == 'bridge' && q.name) named.push(q); if (y.every(v => v == null)) return; if (on == 'ground') { raised++; points += y.filter(v => v != null).length; } while (r.length < Y) r.push(null); r[Y] = y; });
  fs.writeFileSync(path, text.slice(0, at) + JSON.stringify({ kind: 'curve', columns }).slice(0, -1) + ',"rows":[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + text.slice(end));
}
const place = p => p.map(v => round(v * 10)).join(), from = new Map(), key = (q, p) => q[17] + ':' + q[0] + ':' + place(p); for (const o of decks) { const k = key(o.q, o.a), l = from.get(k); l ? l.push(o) : from.set(k, [o]); }
const bridges = [], models = Object.entries(SITES).filter(s => s[1].bridge), free = new Set(models.map(m => m[0]));
for (const first of decks) if (first.q[1] & 1) {
  const l = [first]; while (!(l.at(-1).q[1] & 2)) { const o = l.at(-1), n = (from.get(key(o.q, o.b)) || []).find(n => n.q[16] > o.q[16]); if (!n) throw new Error('a deck breaks off at ' + place(o.b)); l.push(n); }
  const q0 = first.q, dm = v => v / 10, end = (p, y, a, b, x, z) => [...p.map(v => cm(v)), y / 100, dm(a), dm(b), x / 1000, z / 1000], P = l.map(({ q, a }) => end(a, q[4], q[8], q[9], q[12], q[13])), e = l.at(-1), pole = l.find(o => o.q.length > 18); P.push(end(e.b, e.q[7], e.q[10], e.q[11], e.q[14], e.q[15]));
  const m = P[P.length >> 1], b = { id: `bridge@${cm(P[0][0])},${cm(P[0][1])}`, style: q0[0] & 7 }; if (q0[1] & 8) b.foot = true; if (q0[1] & 4) b.rail = true;
  if (q0[0] > 7) { const mid = [(P[0][0] + P.at(-1)[0]) / 2, (P[0][1] + P.at(-1)[1]) / 2], s = models.filter(([k]) => free.has(k)).sort((a, c) => hypot(a[1].x - mid[0], a[1].z - mid[1]) - hypot(c[1].x - mid[0], c[1].z - mid[1]))[0]; free.delete(s[0]); b.model = s[0]; b.name = s[1].n; console.log(s[0], 'is', hypot(s[1].x - mid[0], s[1].z - mid[1]).toFixed(1), 'm from the middle of its deck'); }
  else { let d = 1e9; for (const q of named) for (const p of q.points) { const v = hypot(p.x - m[0], p.z - m[1]); if (v < d && (p.y == null || abs(p.y - m[2]) < 1.5) && P.some(o => hypot(o[0] - p.x, o[1] - p.z) < max(o[4] - o[3], 8))) { d = v; b.street = q.name; } } }
  /* a model laid over a deck made from the map */
  for (const [k, s] of Object.entries(SITES)) if (!b.model && !s.bridge && isModel(k) && P.some(p => hypot(p[0] - s.x, p[1] - s.z) < 8)) { b.model = k; b.name = s.n; }
  if (pole) b.pylon = [cm(pole.q[18] / 10 + pole.ox), cm(pole.q[19] / 10 + pole.oz), pole.q[20] / 100]; bridges.push({ ...b, deck: P });
}
if (new Set(bridges.map(b => b.id)).size != bridges.length) throw new Error('two bridges with one id');
fs.writeFileSync(dir + '/base/bridges.json', '[\n' + bridges.map(b => JSON.stringify(b)).join(',\n') + '\n]\n'); console.log(bridges.length, 'bridges,', decks.length, 'slabs; streets on the ground with heights', raised, 'points', points, 'models without a deck', [...free].join());
