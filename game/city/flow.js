/* How much traffic each street carries at a given hour, and where a car goes next. */
import { DRIVE, GUESTS } from './laws.js';

/* share of the day's vehicles in each hour, central cordon, 8 May 2019, table 19:
   https://www.poznan.pl/mim/public/komunikacja/attachments.att?co=show&instance=1017&parent=107729&lang=pl&id=348799 */
export const HOURS = [.8, .4, .3, .3, .5, 1.6, 4.4, 6.9, 6.7, 6.2, 5.9, 5.9, 5.9, 6, 6.4, 7.1, 6.9, 6.6, 5.7, 4.9, 4.1, 3.1, 2.1, 1.4].map(v => v / 100);
/* mean speed against an empty city; 0-2, 8 and 16 from TomTom's Poznań 2025 times (18, 31.5 and 38.5 min per 10 km), the rest interpolated */
const PACE = [1, 1, 1, 1, .95, .85, .72, .6, .57, .62, .65, .65, .63, .6, .55, .49, .47, .52, .6, .7, .8, .87, .92, .97];
const SHOWN = .5; // cars in the game per real one, so that the peak in the centre just fits the limit of cars
const STEP = 100, FAR = 8000;

/* streets of traffic.json: p points, l distance along the street at each point, L length, a and b end nodes, c class, one = one-way, sa and sb = lights at the ends, w width, fwd and back = lanes each way (both 0 = unknown), mid = metres by which the carriageway lies to the right of the line, `m` of the file: [number of a street, centimetres, …] */
const decode = (r, o) => { const n = (r.length - o) / 3, p = new Float32Array(n * 3), l = new Float32Array(n); let x = 0, z = 0, y = 0; for (let i = 0; i < n; i++) { x += r[o + i * 3]; z += r[o + i * 3 + 1]; y += r[o + i * 3 + 2]; p.set([x / 10, y / 100, z / 10], i * 3); if (i) l[i] = l[i - 1] + Math.sqrt((p[i * 3] - p[i * 3 - 3]) ** 2 + (p[i * 3 + 2] - p[i * 3 - 1]) ** 2); } return { p, l, L: l[n - 1], n }; };
export const readStreets = D => { const mid = new Map(); for (let i = 0; i < (D.m?.length || 0); i += 2) mid.set(D.m[i], D.m[i + 1] / 100); return D.e.map((r, i) => Object.assign(decode(r, 4), { a: r[0], b: r[1], c: r[2] & 7, one: r[2] & 8, sb: r[2] & 16, sa: r[2] & 32, w: r[3] / 10, fwd: r[2] >> 6 & 7, back: r[2] >> 9 & 7, i, mid: mid.get(i) || 0 })); };
export const readRoutes = D => D.t.map(r => Object.assign(decode(r, 2), { k: r[0], ref: r[1] }));

/* a few bus routes are listed in the map from the last stop to the first */
export function turnRound(q) { const n = q.n, p = q.p.slice(), l = q.l.slice(); for (let i = 0; i < n; i++) { q.p.set(p.subarray((n - 1 - i) * 3, (n - i) * 3), i * 3); q.l[i] = q.L - l[n - 1 - i]; } }

/* bans: forbidden turns, [number of a street, direction, number, direction, …bits], see rules.js; links: from linkStreets in manual-links.js, streets of its own that lead over a junction from lane to lane */
export function createFlow(E, daily, { reach, limit, cell = 200, bans = [], links = new Map() }) {
  const { min, max, abs, floor } = Math, out = new Map(), into = new Map(), from = new Map(), put = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  const day = new Float32Array(E.length * 2), live = new Uint8Array(E.length * 2).fill(1), shut = new Uint8Array(E.length * 2), id = (q, d) => q.i * 2 + (d > 0 ? 0 : 1), end = (q, d) => d > 0 ? q.b : q.a;
  for (const q of E) { day[q.i * 2] = daily[q.i * 2] * 10; day[q.i * 2 + 1] = q.one ? 0 : daily[q.i * 2 + 1] * 10; for (const d of q.one ? [1] : [1, -1]) { put(out, d > 0 ? q.a : q.b, [q, d]); put(into, end(q, d), [q, d]); } if (q.one) live[q.i * 2 + 1] = 0; }
  const isExit = (q, d) => { const k = (d > 0 ? q.n - 1 : 0) * 3; return max(abs(q.p[k]), abs(q.p[k + 2])) > FAR; };
  /* a direction is dead when it can only end in a U-turn; roads cut by the edge of the map are ways out */
  const led = (q, d) => { const own = links.get(id(q, d)), l = out.get(end(q, d)) || []; return own ? [...own.ways.map(v => v.to), ...l.filter(([o, e]) => !own.hub && !own.known.has(id(o, e)))] : l; };
  for (const [k, { ways }] of links) for (const v of ways) put(from, id(...v.to), [E[k >> 1], k & 1 ? -1 : 1]);
  const onward = (q, d, dead) => { for (const [o, e] of led(q, d)) if (o != q && live[id(o, e)] && !dead?.[id(o, e)]) return true; return false; }, leaves = (q, d) => !(out.get(end(q, d)) || []).some(([o]) => o != q) && isExit(q, d), before = (q, d) => (into.get(d > 0 ? q.a : q.b) || []).concat(from.get(id(q, d)) || []).filter(a => a[0] != q);
  { const todo = []; for (const q of E) for (const d of q.one ? [1] : [1, -1]) todo.push([q, d]); while (todo.length) { const [q, d] = todo.pop(), k = id(q, d); if (!live[k] || onward(q, d) || leaves(q, d)) continue; live[k] = 0; todo.push(...before(q, d)); } }
  /* Closed streets, by number, until the next call. Streets that lead only to them are left empty too; who is already there drives on through */
  function close(list) { shut.fill(0); turns.fill(undefined); cx = 1e9; const todo = [], put = (q, d) => { shut[id(q, d)] = 1; todo.push(...before(q, d)); }; for (const i of [...list, ...barred]) for (const d of [1, -1]) put(E[i], d); while (todo.length) { const [q, d] = todo.pop(), k = id(q, d); if (live[k] && !shut[k] && !onward(q, d, shut) && !leaves(q, d)) put(q, d); } }

  const barred = E.filter(q => q.barred || q.closed).map(q => q.i);
  const heading = (q, d, last) => { const n = q.n, i = last == d > 0 ? n - 1 : 1, a = i * 3 - 3, x = (q.p[a + 3] - q.p[a]) * d, z = (q.p[a + 5] - q.p[a + 2]) * d, l = Math.sqrt(x * x + z * z) || 1; return [x / l, z / l]; };
  const turns = new Array(E.length * 2), never = new Set(); for (let k = 0; k < bans.length; k += 5) if (bans[k + 4] & 1) never.add(id(E[bans[k]], bans[k + 1]) * day.length + id(E[bans[k + 2]], bans[k + 3]));
  function options(q, d) {
    const k = id(q, d); if (turns[k]) return turns[k]; const own = links.get(k), exits = new Map(); if (own) for (const v of own.ways) { const o = id(...v.to); if (live[o]) exits.has(o) ? exits.get(o).push(v) : exits.set(o, [v]); }
    const known = exits.size || own && !own.ways.length ? [...exits].flatMap(([, l]) => [l[0].to]).concat((out.get(end(q, d)) || []).filter(([o, e]) => !own.hub && o != q && live[id(o, e)] && !own.known.has(id(o, e)))) : (out.get(end(q, d)) || []).filter(([o, e]) => o != q && live[id(o, e)]), legal = known.filter(([o, e]) => !never.has(k * day.length + id(o, e))), ways = legal.length ? legal : known, open = ways.filter(([o, e]) => !shut[id(o, e)]), l = open.length ? open : ways, [x, z] = heading(q, d, true); let sum = 0;
    const cum = l.map(([o, e]) => { const [u, v] = heading(o, e, false), s = u * x + v * z; return sum += (day[id(o, e)] + 5) / (o.guests ? GUESTS : 1) * (s < -.7 ? .01 : s > .7 ? 1.5 : 1); }); return turns[k] = { l: exits.size ? l.map(o => { const v = exits.get(id(...o)); return v ? v.map(v => [v, 1]) : o; }) : l, cum, sum };
  }
  const next = (q, d) => { if (q.via) return q.to; const { l, cum, sum } = options(q, d); if (!l.length) return null; const r = Math.random() * sum; let i = 0; while (i < l.length - 1 && cum[i] < r) i++; const o = l[i]; return Array.isArray(o[0]) ? o[Math.random() * o.length | 0] : o; };

  let pieces = 0; for (const q of E) pieces += Math.ceil(q.L / STEP) || 1; const pe = new Int32Array(pieces), ps = new Float32Array(pieces), pl = new Float32Array(pieces), cells = new Map();
  { let k = 0; for (const q of E) { const n = Math.ceil(q.L / STEP) || 1, l = q.L / n; let i = 1; for (let j = 0; j < n; j++, k++) { pe[k] = q.i; ps[k] = j * l; pl[k] = l; const s = (j + .5) * l; while (i < q.n - 1 && q.l[i] < s) i++; const t = (s - q.l[i - 1]) / (q.l[i] - q.l[i - 1] || 1), a = i * 3; put(cells, floor((q.p[a - 3] + (q.p[a] - q.p[a - 3]) * t) / cell) + ',' + floor((q.p[a - 1] + (q.p[a + 2] - q.p[a - 1]) * t) / cell), k); } } }

  const cap = 1 << 14, pickP = new Int32Array(cap), pickC = new Float32Array(cap), SPOT = { q: null, d: 1, s: 0 }; let n = 0, sum = 0, hour = 12, cx = 1e9, cz = 1e9;
  /* vehicles expected on a piece of one direction: vehicles per hour / speed × length */
  const expected = (k, dir) => { const e = pe[k], i = e * 2 + dir; return live[i] && !shut[i] ? day[i] * HOURS[hour] / ((E[e].limit || DRIVE[E[e].c]) * PACE[hour]) * pl[k] / 1000 : 0; };
  function around(x, z) {
    if (abs(x - cx) < 60 && abs(z - cz) < 60) return; cx = x; cz = z; n = 0; sum = 0; const r = reach + cell * .7;
    for (let i = floor((x - reach) / cell); i <= floor((x + reach) / cell); i++) for (let j = floor((z - reach) / cell); j <= floor((z + reach) / cell); j++) { const dx = (i + .5) * cell - x, dz = (j + .5) * cell - z; if (dx * dx + dz * dz > r * r) continue; const l = cells.get(i + ',' + j); if (l) for (const k of l) for (let d = 0; d < 2; d++) { const v = expected(k, d); if (v > 0 && n < cap) { pickP[n] = k * 2 + d; pickC[n++] = sum += v; } } }
  }
  function spot() { if (!n) return null; const r = Math.random() * sum; let a = 0, b = n - 1; while (a < b) { const m = a + b >> 1; if (pickC[m] < r) a = m + 1; else b = m; } const k = pickP[a] >> 1; SPOT.q = E[pe[k]]; SPOT.d = pickP[a] & 1 ? -1 : 1; const s = ps[k] + Math.random() * pl[k]; SPOT.s = SPOT.d > 0 ? s : SPOT.q.L - s; return SPOT; }
  if (barred.length) close([]);
  return { ways: (q, d) => links.get(id(q, d))?.ways || [], next, out, heading, around, spot, live, day, id, target: () => min(limit, sum * SHOWN), close, setHour(h) { if (h == hour) return false; hour = h; cx = 1e9; return true; } };
}
