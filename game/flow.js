/* How much traffic each street carries at a given hour, and where a car goes next. */

/* share of the day's vehicles in each hour, central cordon, 8 May 2019, table 19:
   https://www.poznan.pl/mim/public/komunikacja/attachments.att?co=show&instance=1017&parent=107729&lang=pl&id=348799 */
export const HOURS = [.8, .4, .3, .3, .5, 1.6, 4.4, 6.9, 6.7, 6.2, 5.9, 5.9, 5.9, 6, 6.4, 7.1, 6.9, 6.6, 5.7, 4.9, 4.1, 3.1, 2.1, 1.4].map(v => v / 100);
/* mean speed against an empty city; 0-2, 8 and 16 from TomTom's Poznań 2025 times (18, 31.5 and 38.5 min per 10 km), the rest interpolated */
const PACE = [1, 1, 1, 1, .95, .85, .72, .6, .57, .62, .65, .65, .63, .6, .55, .49, .47, .52, .6, .7, .8, .87, .92, .97];
const FREE = [80, 45, 38, 25]; // km/h by road class, estimated
const SHOWN = .5; // cars in the game per real one, so that the peak in the centre just fits the limit of cars
const STEP = 100, FAR = 8000;

export function createFlow(E, daily, { reach, limit, cell = 200 }) {
  const { min, max, abs, floor } = Math, out = new Map(), into = new Map(), put = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  const day = new Float32Array(E.length * 2), live = new Uint8Array(E.length * 2).fill(1), id = (q, d) => q.i * 2 + (d > 0 ? 0 : 1), end = (q, d) => d > 0 ? q.b : q.a;
  for (const q of E) { day[q.i * 2] = daily[q.i * 2] * 10; day[q.i * 2 + 1] = q.one ? 0 : daily[q.i * 2 + 1] * 10; for (const d of q.one ? [1] : [1, -1]) { put(out, d > 0 ? q.a : q.b, [q, d]); put(into, end(q, d), [q, d]); } if (q.one) live[q.i * 2 + 1] = 0; }
  const isExit = (q, d) => { const k = (d > 0 ? q.n - 1 : 0) * 3; return max(abs(q.p[k]), abs(q.p[k + 2])) > FAR; };
  /* a direction is dead when it can only end in a U-turn; roads cut by the edge of the map are ways out */
  const onward = (q, d) => { for (const [o, e] of out.get(end(q, d)) || []) if (o != q && live[id(o, e)]) return true; return false; };
  { const todo = []; for (const q of E) for (const d of q.one ? [1] : [1, -1]) todo.push([q, d]); while (todo.length) { const [q, d] = todo.pop(), k = id(q, d); if (!live[k] || onward(q, d) || !(out.get(end(q, d)) || []).some(([o]) => o != q) && isExit(q, d)) continue; live[k] = 0; for (const a of into.get(d > 0 ? q.a : q.b) || []) if (a[0] != q) todo.push(a); } }

  const heading = (q, d, last) => { const n = q.n, i = last == d > 0 ? n - 1 : 1, a = i * 3 - 3, x = (q.p[a + 3] - q.p[a]) * d, z = (q.p[a + 5] - q.p[a + 2]) * d, l = Math.sqrt(x * x + z * z) || 1; return [x / l, z / l]; };
  const turns = new Array(E.length * 2);
  function options(q, d) {
    const k = id(q, d); if (turns[k]) return turns[k]; const l = (out.get(end(q, d)) || []).filter(([o, e]) => o != q && live[id(o, e)]), [x, z] = heading(q, d, true); let sum = 0;
    const cum = l.map(([o, e]) => { const [u, v] = heading(o, e, false), s = u * x + v * z; return sum += (day[id(o, e)] + 5) * (s < -.7 ? .01 : s > .7 ? 1.5 : 1); }); return turns[k] = { l, cum, sum };
  }
  const next = (q, d) => { const { l, cum, sum } = options(q, d); if (!l.length) return null; const r = Math.random() * sum; let i = 0; while (i < l.length - 1 && cum[i] < r) i++; return l[i]; };

  /* junctions with lights: approaches within 45 m share one cycle, split by the direction of the busiest one */
  const lights = [], near = new Map(), LIGHT = new Array(E.length * 2);
  { const ends = []; for (const q of E) for (const d of q.one ? [1] : [1, -1]) if (d > 0 ? q.sb : q.sa) ends.push([q, d, day[id(q, d)]]); ends.sort((a, b) => b[2] - a[2]);
    for (const [q, d] of ends) { const k = (d > 0 ? q.n - 1 : 0) * 3, x = q.p[k], z = q.p[k + 2], i = floor(x / 45), j = floor(z / 45); let g = null; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const o of near.get(i + a + ',' + (j + b)) || []) if ((o.x - x) ** 2 + (o.z - z) ** 2 < 2025) g ||= o; const [dx, dz] = heading(q, d, true); if (!g) { g = { x, z, dx, dz, shift: lights.length * 17 % 46 }; lights.push(g); put(near, i + ',' + j, g); } LIGHT[id(q, d)] = { shift: g.shift, main: abs(dx * g.dx + dz * g.dz) > .7 }; } }
  const red = (q, d, time) => { const l = LIGHT[id(q, d)]; if (!l) return false; const t = (time + l.shift) % 46; return l.main ? t > 24 : t < 28 || t > 42; };

  /* directions a car has to let through at a junction without lights */
  const YIELD = new Array(E.length * 2), NONE = [];
  const yields = (q, d) => { const k = id(q, d); return YIELD[k] ||= LIGHT[k] ? NONE : (into.get(end(q, d)) || []).filter(([o, e]) => o != q && (o.c < q.c || o.c == q.c && day[id(o, e)] > day[k] * 2.5)).map(([o, e]) => ({ k: id(o, e), L: o.L })); };

  let pieces = 0; for (const q of E) pieces += Math.ceil(q.L / STEP) || 1; const pe = new Int32Array(pieces), ps = new Float32Array(pieces), pl = new Float32Array(pieces), cells = new Map();
  { let k = 0; for (const q of E) { const n = Math.ceil(q.L / STEP) || 1, l = q.L / n; let i = 1; for (let j = 0; j < n; j++, k++) { pe[k] = q.i; ps[k] = j * l; pl[k] = l; const s = (j + .5) * l; while (i < q.n - 1 && q.l[i] < s) i++; const t = (s - q.l[i - 1]) / (q.l[i] - q.l[i - 1] || 1), a = i * 3; put(cells, floor((q.p[a - 3] + (q.p[a] - q.p[a - 3]) * t) / cell) + ',' + floor((q.p[a - 1] + (q.p[a + 2] - q.p[a - 1]) * t) / cell), k); } } }

  const cap = 1 << 14, pickP = new Int32Array(cap), pickC = new Float32Array(cap), SPOT = { q: null, d: 1, s: 0 }; let n = 0, sum = 0, hour = 12, cx = 1e9, cz = 1e9;
  /* vehicles expected on a piece of one direction: vehicles per hour / speed × length */
  const expected = (k, dir) => { const e = pe[k], i = e * 2 + dir; return live[i] ? day[i] * HOURS[hour] / (FREE[E[e].c] * PACE[hour]) * pl[k] / 1000 : 0; };
  function around(x, z) {
    if (abs(x - cx) < 60 && abs(z - cz) < 60) return; cx = x; cz = z; n = 0; sum = 0; const r = reach + cell * .7;
    for (let i = floor((x - reach) / cell); i <= floor((x + reach) / cell); i++) for (let j = floor((z - reach) / cell); j <= floor((z + reach) / cell); j++) { const dx = (i + .5) * cell - x, dz = (j + .5) * cell - z; if (dx * dx + dz * dz > r * r) continue; const l = cells.get(i + ',' + j); if (l) for (const k of l) for (let d = 0; d < 2; d++) { const v = expected(k, d); if (v > 0 && n < cap) { pickP[n] = k * 2 + d; pickC[n++] = sum += v; } } }
  }
  function spot() { if (!n) return null; const r = Math.random() * sum; let a = 0, b = n - 1; while (a < b) { const m = a + b >> 1; if (pickC[m] < r) a = m + 1; else b = m; } const k = pickP[a] >> 1; SPOT.q = E[pe[k]]; SPOT.d = pickP[a] & 1 ? -1 : 1; const s = ps[k] + Math.random() * pl[k]; SPOT.s = SPOT.d > 0 ? s : SPOT.q.L - s; return SPOT; }
  return { next, red, lit: (q, d) => !!LIGHT[id(q, d)], yields, around, spot, live, day, id, lights, target: () => min(limit, sum * SHOWN), setHour(h) { if (h == hour) return false; hour = h; cx = 1e9; return true; } };
}
