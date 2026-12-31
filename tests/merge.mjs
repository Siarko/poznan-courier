/* Streets that lose or gain lanes away from junctions, without a browser: cars inside one another there, and how many use each lane behind the place where lanes are added.
   usage: node merge.mjs [minutes at each place] [places]   (TRAFFIC=path/to/traffic.js measures another version) */
import { loadTraffic, TIMES } from './traffic-lib.mjs'; import { lanes, laneOf } from '../game/city/junctions.js';
const { T, st } = await loadTraffic(), { E, net, flow } = T.net(), min = +process.argv[2] || 1, most = +process.argv[3] || 8, dt = 1 / 30, at = new Map(); for (const q of E) for (const n of [q.a, q.b]) (at.get(n) || at.set(n, []).get(n)).push(q);
const drops = [], gains = []; for (const [n, l] of at) if (l.length == 2 && l[0] != l[1]) for (const [p, q] of [l, [...l].reverse()]) { const d = p.b == n ? 1 : -1, e = q.a == n ? 1 : -1; if (p.one && d < 0 || q.one && e < 0 || net.inner[p.i] || net.inner[q.i] || p.L < 25 || q.L < 25) continue; const a = lanes(p, d), b = lanes(q, e), i = d > 0 ? p.n * 3 - 3 : 0; if (a != b) (a > b ? drops : gains).push({ p, d, q, e, a, b, x: p.p[i], y: p.p[i + 1], z: p.p[i + 2], day: flow.day?.[flow.id(p, d)] || 0 }); }
const busy = l => l.sort((a, b) => b.day - a.day || a.p.i - b.p.i).slice(0, most), touch = (a, b) => { const s = Math.sin(a.a), c = Math.cos(a.a), dx = b.x - a.x, dz = b.z - a.z; return Math.cos(a.a - b.a) > .8 && Math.abs(dx * s + dz * c) < 4 && Math.abs(dx * c - dz * s) < 1.5; };
console.log(`${drops.length} places with fewer lanes, ${gains.length} with more`); T.setTime(TIMES[0][1]);
for (const [name, list] of [['fewer', busy(drops)], ['more', busy(gains)]]) for (const o of list) {
  T.reset(); st.p.set(o.x + 40, 500, o.z); let hits = 0, seen = 0, n = 0, passed = 0; const used = new Map(), last = new Set(); for (let f = 0; f < min * 60 / dt + 900; f++) {
    T.update(dt); if (f < 900) continue; for (const c of T.cars) if (c.e == o.q && c.d == o.e && !last.has(c)) { if (c.s > 20) { last.add(c); passed++; const k = laneOf(c.e, c.d, c.ln); used.set(k, (used.get(k) || 0) + 1); } } if (f % 15) continue; n++;
    const l = T.cars.filter(c => Math.hypot(c.x - o.x, c.z - o.z) < 60 && (c.e == o.p && c.d == o.d || c.e == o.q && c.d == o.e)); seen += l.length; for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) if (touch(l[i], l[j])) hits++;
  } console.log(name, `${o.a}>${o.b}`, `at ${o.x.toFixed(0)},${o.z.toFixed(0)}`, 'cars there', (seen / n).toFixed(1), '| inside one another', (hits / n).toFixed(2), '| passed', passed, 'by lane', Array.from({ length: o.b }, (_, i) => used.get(i) || 0).join('/'));
}
