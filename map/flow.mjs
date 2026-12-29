/* Estimates daily traffic for every edge of traffic.json and writes flow.json.
   usage: node flow.mjs [out directory] [--streets]
   Trips start and end where the buildings are and at roads leaving the map, choose the quickest route and avoid full streets.
   COUNTS are real 24 h counts, used to set the trip total and to check the result. */
import fs from 'node:fs';
const DIR = process.argv[2] || 'out', STREETS = process.argv.includes('--streets');
const { min, max, abs, hypot, exp, round, floor } = Math;

/* vehicles per 24 h in both directions, 8 May 2019, City of Poznań traffic study, stage III, tables 9-14:
   https://www.poznan.pl/mim/public/komunikacja/attachments.att?co=show&instance=1017&parent=107729&lang=pl&id=348799
   A bridge has one place to count at. The report does not say where along a street the count was taken, so streets compare with their median and are only a rough check. */
const COUNTS = [
  ['Garbary', 29089], ['Libelta', 19601], ['Nowowiejskiego', 15732], ['Cicha', 1829], ['Przepadek', 20090], ['Strzelecka', 23147], ['Karmelicka', 3205], ['Półwiejska', 9313], ['Niezłomnych', 10314], ['Powstańców Wielkopolskich', 4490], ['Składowa', 5153], ['Święty Marcin', 27443],
  ['Most Lecha', 47106], ['Most Bolesława Chrobrego', 47497], ['Most Świętego Rocha', 13994], ['Most Królowej Jadwigi', 45240], ['Most Przemysła I', 58897],
];
let seed = 7; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

const D = JSON.parse(fs.readFileSync(`${DIR}/traffic.json`)), EDGE = 8000;
const E = D.e.map(r => { let x = 0, z = 0, L = 0; const p = []; for (let k = 4; k < r.length; k += 3) { x += r[k]; z += r[k + 1]; p.push([x / 10, z / 10]); } for (let k = 1; k < p.length; k++) L += hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); return { a: r[0], b: r[1], c: r[2] & 7, one: !!(r[2] & 8), lanes: [r[2] >> 6 & 7, r[2] >> 9 & 7], sig: (r[2] >> 4 & 1) + (r[2] >> 5 & 1), w: r[3] / 10, p, L, m: p[p.length >> 1] }; });
const N = 1 + E.reduce((s, e) => max(s, e.a, e.b), 0), pos = []; for (const e of E) { pos[e.a] = e.p[0]; pos[e.b] = e.p[e.p.length - 1]; }

const SPEED = [85, 42, 33, 17], LANE = (process.env.LANE || '17000,8500,6000,2000').split(',').map(Number), arcs = [];
E.forEach((e, i) => { const t = e.L / SPEED[e.c] * 3.6 + e.sig * 6 + (e.c == 3 ? 3 : 0), cap = d => LANE[e.c] * max(1, e.lanes[d]); arcs.push({ i, f: e.a, t: e.b, t0: t, cost: t, cap: cap(0), v: 0 }); if (!e.one) arcs.push({ i, f: e.b, t: e.a, t0: t, cost: t, cap: cap(1), v: 0 }); });
const out = Array.from({ length: N }, () => []), indeg = new Uint16Array(N); arcs.forEach(a => { out[a.f].push(a); indeg[a.t]++; });

const W = new Float64Array(N), G = 100, grid = new Map(), key = (x, z) => floor(x / G) * 1000 + floor(z / G);
E.forEach(e => { if (e.c == 0) return; for (const [x, z] of e.p) { const k = key(x, z); (grid.get(k) || grid.set(k, []).get(k)).push([x, z, e]); } });
const names = new Map(), NG = new Map();
for (const f of fs.readdirSync(DIR).filter(f => /^r\d/.test(f))) for (const t of JSON.parse(fs.readFileSync(`${DIR}/${f}`))) {
  const X = t.i * 500 - 9000, Z = t.j * 500 - 9000;
  for (const b of t.b) { const r = b[9]; let A = 0, x = 0, z = 0; const n = r.length / 2; for (let k = 0; k < n; k++) { const q = (k + 1) % n; A += r[k * 2] * r[q * 2 + 1] - r[q * 2] * r[k * 2 + 1]; x += r[k * 2]; z += r[k * 2 + 1]; } A = abs(A) / 200; if (A < 40) continue; x = X + x / n / 10; z = Z + z / n / 10; const w = min(A * max(1, b[6] >> 2), 25000); let best = null, bd = 1e9; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) for (const q of grid.get(key(x + i * G, z + j * G)) || []) { const d = hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = q[2]; } } if (best) { W[best.a] += w / 2; W[best.b] += w / 2; } }
  for (const r of t.r) if (r[2] >= 0 && r[0] < 4) for (let k = 4; k + 3 < r.length; k += 2) { const a = [X + r[k] / 10, Z + r[k + 1] / 10], b = [X + r[k + 2] / 10, Z + r[k + 3] / 10], n = Math.ceil(hypot(a[0] - b[0], a[1] - b[1]) / 10); for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, q = floor(x / 20) * 10000 + floor(z / 20); (NG.get(q) || NG.set(q, []).get(q)).push([x, z, r[0], t.n[r[2]]]); } }
}
E.forEach(e => { let bd = 8; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of NG.get((floor(e.m[0] / 20) + i) * 10000 + floor(e.m[1] / 20) + j) || []) { const d = hypot(q[0] - e.m[0], q[1] - e.m[1]); if (q[2] == e.c && d < bd) { bd = d; e.n = q[3]; } } });

/* roads cut by the edge of the map; the share they carry is a guess by road class */
const GATE = [26000, 7000, 2500, 300], gin = new Float64Array(N), gout = new Float64Array(N); let gates = 0;
const far = n => max(abs(pos[n][0]), abs(pos[n][1])) > EDGE; for (const e of E) for (const [n, o] of [[e.a, 0], [e.b, 1]]) if (far(n) && out[n].length + indeg[n] <= (e.one ? 1 : 2)) { gates++; if (!e.one || !o) gin[n] += GATE[e.c]; if (!e.one || o) gout[n] += GATE[e.c]; }

const HOME = +process.env.HOME_ || 1.4e6, sumW = W.reduce((a, b) => a + b, 0), prod = new Float64Array(N), attr = new Float64Array(N); for (let n = 0; n < N; n++) { const w = W[n] / sumW * HOME; prod[n] = w + gin[n]; attr[n] = w + gout[n]; }
const total = prod.reduce((a, b) => a + b, 0), cum = new Float64Array(N); prod.reduce((s, p, n) => cum[n] = s + p, 0); const pick = () => { const r = rnd() * total; let a = 0, b = N - 1; while (a < b) { const m = a + b >> 1; if (cum[m] < r) a = m + 1; else b = m; } return a; };

const dist = new Float64Array(N), via = new Array(N), load = new Float64Array(N), order = new Int32Array(N), hk = [], hv = [];
const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i) { const p = i - 1 >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
const pop = () => { const v = hv[0], k = hk.pop(), u = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = u; } return v; };
const TRIP = +process.env.TRIP || 600, done = new Uint8Array(N); /* mean trip decay in seconds */
function spread(o, trips, vol) {
  dist.fill(1e12); done.fill(0); dist[o] = 0; via[o] = null; push(0, o); let m = 0, S = 0;
  while (hk.length) { const n = pop(); if (done[n]) continue; done[n] = 1; order[m++] = n; for (const a of out[n]) { const d = dist[n] + a.cost; if (d < dist[a.t]) { dist[a.t] = d; via[a.t] = a; push(d, a.t); } } }
  for (let k = 1; k < m; k++) { const n = order[k]; load[n] = attr[n] * exp(-dist[n] / TRIP) * (1 - exp(-dist[n] / 120)); S += load[n]; } if (!S) return; load[o] = 0;
  for (let k = m - 1; k > 0; k--) { const n = order[k], a = via[n]; vol[a.k] += load[n] / S * trips; load[a.f] += load[n]; }
}
const flow = E.map(() => [0, 0]); const day = i => flow[i][0] + flow[i][1];
/* a dual carriageway is counted as one street: sums the edges crossed by a line across it */
const cross = i => { const e = E[i], p = e.p, k = p.length >> 1, dx = p[k][0] - p[k - 1][0], dz = p[k][1] - p[k - 1][1], l = hypot(dx, dz) || 1, mx = (p[k][0] + p[k - 1][0]) / 2, mz = (p[k][1] + p[k - 1][1]) / 2, nx = -dz / l, nz = dx / l; let s = 0; E.forEach((q, j) => { if (abs(q.m[0] - mx) > 700 || abs(q.m[1] - mz) > 700 || q.c > 2 && j != i || j != i && q.n != e.n) return; for (let a = 1; a < q.p.length; a++) { const [x0, z0] = q.p[a - 1], [x1, z1] = q.p[a], u0 = (x0 - mx) * dx + (z0 - mz) * dz, u1 = (x1 - mx) * dx + (z1 - mz) * dz; if (u0 < 0 == u1 < 0) continue; const t = u0 / (u0 - u1), o = (x0 + (x1 - x0) * t - mx) * nx + (z0 + (z1 - z0) * t - mz) * nz; if (abs(o) < 40) { s += day(j); return; } } }); return s; };
const median = l => l.sort((a, b) => a - b)[l.length >> 1];
const model = n => { const l = E.map((e, i) => i).filter(i => E[i].n?.endsWith(n) && hypot(...E[i].m) < 3500); return l.length ? median(l.map(cross)) : 0; };
/* the counted bridges get a delay, positive or negative, that steers their traffic towards the count */
const HELD = COUNTS.filter(c => c[0].startsWith('Most ')).map(([n, c]) => ({ n, c, wait: 0, arcs: arcs.filter(a => E[a.i].n == n) })); for (const h of HELD) for (const a of h.arcs) a.held = h;
arcs.forEach((a, k) => a.k = k); const IT = +process.env.IT || 10, SAMPLES = 900;
for (let it = 0; it < IT; it++) { const vol = new Float64Array(arcs.length); for (let s = 0; s < SAMPLES; s++) spread(pick(), total / SAMPLES, vol); const q = 1 / (it + 1); for (const a of arcs) { a.v += (vol[a.k] - a.v) * q; flow[a.i][a.f == E[a.i].a ? 0 : 1] = a.v; }
  for (const h of HELD) h.wait += 60 * Math.log(model(h.n) / h.c) / h.arcs.length * 2; for (const a of arcs) a.cost = max(a.t0 * .1, a.t0 * (1 + .8 * min(6, (a.v / a.cap) ** 4)) + (a.held ? a.held.wait : 0)); }
const rows = COUNTS.map(([n, c]) => [n, c, model(n)]);

console.log('edges', E.length, 'gates', gates, 'vehicle km/day', round(E.reduce((s, e, i) => s + day(i) * e.L / 1000, 0)));
for (const r of rows) console.log(r[0].padEnd(28), String(r[1]).padStart(7), String(round(r[2])).padStart(7), 'x' + (r[2] / r[1]).toFixed(2));
for (let c = 0; c < 4; c++) { const v = E.map((e, i) => i).filter(i => E[i].c == c).map(day).sort((a, b) => a - b), q = f => round(v[floor(v.length * f)]); console.log('class', c, 'quantiles 10/50/90/99 %', q(.1), q(.5), q(.9), q(.99)); }
if (STREETS) { const S = new Map(); E.forEach((e, i) => { if (e.n) (S.get(e.n) || S.set(e.n, []).get(e.n)).push(i); }); console.log([...S].map(([n, l]) => [n, round(median(l.map(day)))]).sort((a, b) => b[1] - a[1]).slice(0, 60).map(a => a.join(' ')).join(', ')); }
if (!process.env.DRY) fs.writeFileSync(`${DIR}/flow.json`, JSON.stringify(flow.flatMap((v, i) => v.map((x, d) => d && E[i].one ? 0 : max(1, round(x / 10))))));
