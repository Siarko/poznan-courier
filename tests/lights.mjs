/* Junctions without a browser: vehicles inside one another, driving through red, waiting times, vehicles let through.
   usage: node lights.mjs [minutes] [place]   (TRAFFIC=path/to/traffic.js measures another version, EDITS=file.json AT=x,z R=100: one place with the edits of that file) */
import fs from 'fs'; import { loadTraffic, PLACES, TIMES } from './traffic-lib.mjs'; const { EDITS, AT, R = 100 } = process.env; if (AT) { for (const k in PLACES) delete PLACES[k]; PLACES.here = AT.split(',').map(Number); } const { T, st } = await loadTraffic(EDITS ? JSON.parse(fs.readFileSync(EDITS)).objects : []), min = +process.argv[2] || 3, dt = 1 / 30, { E, net, flow } = T.net();
const corners = o => { const c = Math.cos(o.a), s = Math.sin(o.a), w = o.w - .15, l = o.L / 2 - .15; return [c, s, w, l]; };
function touch(p, q) { // rectangles seen from above
  const dx = q.x - p.x, dz = q.z - p.z, r = p.L / 2 + q.L / 2 + 2; if (Math.abs(p.y - q.y) > 2 || dx * dx + dz * dz > r * r) return false; const A = corners(p), B = corners(q);
  for (const [c, s] of [A, B]) for (const [ux, uz] of [[c, -s], [s, c]]) { const e = ([c, s, w, l]) => w * Math.abs(c * ux - s * uz) + l * Math.abs(s * ux + c * uz); if (Math.abs(dx * ux + dz * uz) > e(A) + e(B)) return false; } return true;
}
const about = c => c.r ? `${c.k}${c.id} ${c.v.toFixed(1)} m/s, idle ${(c.idle || 0).toFixed(0)}, in [${c.claims.map(o => `${o.J.i} ${(c.s - o.end).toFixed(0)}/${o.m.out.toFixed(0)}`)}]` : `${c.m} ${c.v.toFixed(1)} m/s, idle ${c.idle.toFixed(0)}, lane ${c.ln}, street ${c.e.i} w${c.e.w} ${c.s.toFixed(0)}/${c.e.L.toFixed(0)}, in [${c.claims?.map(o => `${o.J.i} ${(c.od - o.end).toFixed(0)}/${o.m.out.toFixed(0)}`)}], waits for ${c.g && c.g.line - c.od < 9 ? c.g.J.i : '-'}`;
for (const [name, [x, z]] of Object.entries(PLACES)) if (!process.argv[3] || process.argv[3] == name) for (const [tn, t] of TIMES.slice(0, 2)) {
  T.setTime(t); T.reset(); st.p.set(x, 500, z); let hits = 0, crossing = 0, samples = 0, passed = 0, ran = 0, ms = 0, worst = 0, stand = 0, seen = 0, long = 0, frames = min * 60 / dt; const was = new Map(), where = new Map(), within = new Map(); let out = 0;
  for (let f = 0; f < frames; f++) {
    const a = performance.now(); T.update(dt); const b = performance.now() - a; ms += b; if (f > 60) worst = Math.max(worst, b);
    if (net) for (const c of T.cars) for (const o of c.claims) { const p = c.od - o.end + o.m.a.stop, k = was.get(o); if (k < 0 && p >= 0) { passed++; if (net.light(o.J, o.m.a.group, T.net().time) == 'red') ran++; } was.set(o, p); }
    if (!(f % 15)) for (const c of T.cars) { const d = Math.hypot(c.x - x, c.z - z); if (d < R * .6) within.set(c, 1); else if (d > R) { if (within.delete(c) && d < R + 25) out++; } }
    if (f % 15 || f < 20 / dt) continue; samples++; const all = [];
    for (const c of T.cars) { seen++; if (c.v < .3) stand++; if (c.idle > 45) long++; all.push({ x: c.x, y: c.y, z: c.z, a: c.a, L: T.size(c.m).L, w: T.size(c.m).w, c }); } for (const c of T.pt) if (c.near && c.O && c.k != 'p') c.O.forEach((o, i) => { const m = T.size(c.ty[i]); if (Math.hypot(o.x - x, o.z - z) < 560) all.push({ x: o.x, y: o.y, z: o.z, a: o.a, L: m.L, w: m.w, c }); });
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (all[i].c != all[j].c && touch(all[i], all[j])) { hits++; const turned = Math.abs(Math.sin(all[i].a - all[j].a)) > .3; if (turned) crossing++; const kind = q => q.c.r ? q.c.k : 'car', k = [kind(all[i]), kind(all[j])].sort().join('+') + (turned ? ' crossing ' : ' in line ') + Math.round(all[i].x / 12) * 12 + ',' + Math.round(all[i].z / 12) * 12; where.set(k, (where.get(k) || 0) + 1); if (process.env.PAIRS && where.get(k) == 3) console.log(k, about(all[i].c), '<>', about(all[j].c)); }
  }
  console.log(name.padEnd(10), tn.padEnd(8), 'cars', (seen / samples).toFixed(0), '| vehicles inside one another', (hits / samples).toFixed(2), 'of which crossing', (crossing / samples).toFixed(2), '| junctions passed /min', (passed / min).toFixed(0), 'on red', ran, `| cars out of ${R} m /min`, (out / min).toFixed(0), '| standing', (100 * stand / seen).toFixed(0) + '%', 'over 45 s', (long / samples).toFixed(1), '| ms', (ms / frames).toFixed(3), 'worst', worst.toFixed(1));
  if (process.env.WHERE) for (const [k, n] of [...where].sort((a, b) => b[1] - a[1]).slice(0, +process.env.WHERE)) console.log('   ', n, k);
}
