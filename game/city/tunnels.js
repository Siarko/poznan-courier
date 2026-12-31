/* Tunnels dug by hand. An object { id, kind: 'tunnel', x, z, points, style, texture of the walls or null, lamps }, in metres of the map. The points make a curve; each is a cross-section:
   { x, z, y: height of the floor or null = on the ground, g: height of the ground there when it was last changed, r: half of the width, h: height of the vault or null = as in the style, corner: the curve breaks here,
   mode: 'auto' | 'under' | 'open' and style: of the part that starts here, blend: metres over which the style before turns into this one }.
   mouths: [first, last]: metres from that end of the curve to the front, from which a tube runs to the hill also where no ground covers it; -1 = the front stays at the slope, null = nobody has chosen yet.
   u runs along the curve from the first point, v to the right of it. Where little ground is left above, an 'auto' part is an open trench, and in a building it is a passage cut through its walls. No three.js here: the worker uses it too. */
import { styleOf, sample, cuts } from './tunnel-styles.js';
const { min, max, abs, hypot, ceil, floor, round } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
export const ROOF = 1, STEP = .5, SOFT = 4, EDGE = .05, RISE = .07, SILL = .7, BRIM = .65, FOLLOW = 2.5, OVER = .85; // least ground above a covered part; between the frames of a tunnel; over which the floor meets the ground outside; a lower step is cut only where the floor hides the whole cell; how far the floor lies over the ground it meets, because the mesh of the terrain is up to 4 cm off; the floor goes on over the ground outside, so the cells cut at the mouth are never seen; how far over the vault a front rises with a slope behind it; height of the hole in the ground above the vault of a free tube, just below its top
const WALL = .8, TILE = 500, R = 9000, HASH = 4, NEAR = 3; // side of a cell in which frames are looked up, how far from a tunnel it is still found

/* tunnels saved before they were curves: two mouths a and b, one width and height, depth of the middle below the line between the mouths */
const renewed = new WeakMap();
export function modern(o) {
  if (o.points) return o; if (renewed.has(o)) return renewed.get(o); const { a, b, ya, yb, width, height, shape, depth, ...rest } = o, L = max(1, hypot(b[0] - a[0], b[1] - a[1])), run = min(L / 2, max(8, depth * 7.5)), at = u => ({ x: mix(a[0], b[0], u / L), z: mix(a[1], b[1], u / L), y: mix(ya, yb, u / L) - depth, g: null, r: width / 2, h: height });
  const made = { ...rest, style: shape == 'box' ? 'box' : 'arch', points: [{ x: a[0], z: a[1], y: null, g: ya, r: width / 2, h: height }, ...!depth ? [] : run < L / 2 - 1 ? [at(run), at(L - run)] : [at(L / 2)], { x: b[0], z: b[1], y: null, g: yb, r: width / 2, h: height }] }; renewed.set(o, made); return made;
}
export function checkTunnel(o) { const num = Number.isFinite, bad = p => !num(p?.x) || !num(p.z) || !(p.r > 0) || ![p.y, p.h, p.g].every(v => v == null || num(v)); if (o.points ? !Array.isArray(o.points) || o.points.length < 2 || o.points.some(bad) || !num(o.x) || !num(o.z) : ![o.a, o.b].every(p => Array.isArray(p) && p.every(num)) || ![o.x, o.z, o.ya, o.yb, o.depth].every(num) || !(o.width > 0 && o.height > 0)) throw new Error('damaged tunnel ' + o.id); if (o.mouths != null && (!Array.isArray(o.mouths) || o.mouths.some(m => m != null && !num(m)))) throw new Error('damaged tunnel ' + o.id); }
export const heightOf = p => p.y ?? p.g ?? 0;
/* a smooth line through values at places U that never overshoots them; corner(i): it may break there */
export function smooth(U, V, corner = () => false) {
  const n = U.length, d = Array.from({ length: n - 1 }, (_, i) => (V[i + 1] - V[i]) / max(.01, U[i + 1] - U[i])), slope = (i, side) => i == 0 ? d[0] : i == n - 1 ? d[n - 2] : corner(i) ? d[side < 0 ? i - 1 : i] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return u => { let i = 0; while (i < n - 2 && u > U[i + 1]) i++; const w = max(.01, U[i + 1] - U[i]), t = clamp((u - U[i]) / w, 0, 1), a = t * t, b = a * t; return (2 * b - 3 * a + 1) * V[i] + (b - 2 * a + t) * w * slope(i, 1) + (3 * a - 2 * b) * V[i + 1] + (b - a) * w * slope(i + 1, -1); };
}
/* the curve on the ground as a dense line, and the places of the points in it */
export function lineOf(P) {
  const n = P.length, unit = (a, b) => { const x = b.x - a.x, z = b.z - a.z, l = hypot(x, z) || 1; return [x / l, z / l]; }, d = Array.from({ length: n - 1 }, (_, i) => unit(P[i], P[i + 1])), way = (i, side) => i == 0 ? d[0] : i == n - 1 ? d[n - 2] : P[i].corner ? d[side < 0 ? i - 1 : i] : [(d[i - 1][0] + d[i][0]) / 2, (d[i - 1][1] + d[i][1]) / 2], xy = [], at = [];
  for (let i = 0; i < n - 1; i++) { const a = P[i], b = P[i + 1], L = hypot(b.x - a.x, b.z - a.z), m = max(2, ceil(L * 2)), p = way(i, 1), q = way(i + 1, -1); at.push(xy.length); for (let k = 0; k < m; k++) { const t = k / m, u = t * t, v = u * t, c = [2 * v - 3 * u + 1, (v - 2 * u + t) * L, 3 * u - 2 * v, (v - u) * L]; xy.push([c[0] * a.x + c[1] * p[0] + c[2] * b.x + c[3] * q[0], c[0] * a.z + c[1] * p[1] + c[2] * b.z + c[3] * q[1]]); } }
  at.push(xy.length); xy.push([P[n - 1].x, P[n - 1].z]); return { xy, at };
}
/* q: frames every STEP metres (the last one at L): X, Z the middle, AX, AZ the way ahead, RX, RZ the way to the right (longer than 1 at a break), Y the floor, W half of the width, H height of the vault */
export function planOf(object) {
  const o = modern(object), P = o.points, { xy, at } = lineOf(P), s = [0]; for (let i = 1; i < xy.length; i++) s.push(s[i - 1] + hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  const L = max(1, s.at(-1)), U = at.map(i => s[i]), n = ceil(L / STEP), f = () => new Float64Array(n + 1), q = { o: object, id: o.id, L, n, U, X: f(), Z: f(), AX: f(), AZ: f(), RX: f(), RZ: f(), Y: f(), W: f(), H: f(), cover: null, from: P[0].y == null, to: P.at(-1).y == null, modes: P.map(p => p.mode || 'auto'), points: P };
  for (let k = 0, i = 1; k <= n; k++) { const u = min(L, k * STEP); while (i < s.length - 1 && s[i] < u) i++; const t = (u - s[i - 1]) / (s[i] - s[i - 1] || 1); q.X[k] = mix(xy[i - 1][0], xy[i][0], t); q.Z[k] = mix(xy[i - 1][1], xy[i][1], t); }
  for (let k = 0; k <= n; k++) { const a = max(0, k - 1), b = min(n, k + 1), l = hypot(q.X[b] - q.X[a], q.Z[b] - q.Z[a]) || 1, x = (q.X[b] - q.X[a]) / l, z = (q.Z[b] - q.Z[a]) / l, w = k && hypot(q.X[k] - q.X[a], q.Z[k] - q.Z[a]) || 1, c = k && k < n ? max(.6, ((q.X[k] - q.X[a]) * x + (q.Z[k] - q.Z[a]) * z) / w) : 1; q.AX[k] = x; q.AZ[k] = z; q.RX[k] = -z / c; q.RZ[k] = x / c; }
  const corner = i => !!P[i].corner, styles = P.map(p => styleOf(p.style || o.style)), Y = smooth(U, P.map(heightOf), corner), W = smooth(U, P.map(p => p.r), corner), S = smooth(U, P.map((p, i) => p.h == null ? 1 : p.h / p.r / styles[min(i, P.length - 2)].tall), corner);
  q.styleAt = u => { let i = 0; while (i < P.length - 2 && u >= U[i + 1]) i++; for (const j of [i, i + 1]) if (j > 0 && j < P.length - 1 && styles[j] != styles[j - 1]) { const b = P[j].blend ?? 3, t = b ? (u - U[j]) / b + .5 : u < U[j] ? 0 : 1; if (t > 0 && t < 1) return { a: styles[j - 1], b: styles[j], t }; } return { a: styles[i], b: styles[i], t: 0 }; };
  q.partAt = u => { let i = 0; while (i < P.length - 2 && u >= U[i + 1]) i++; return i; };
  for (let k = 0; k <= n; k++) { const u = min(L, k * STEP), { a, b, t } = q.styleAt(u); q.Y[k] = Y(u); q.W[k] = max(.5, W(u)); q.H[k] = max(1, S(u) * q.W[k] * mix(a.tall, b.tall, t)); }
  const area = q.area = [1e9, 1e9, -1e9, -1e9], hash = q.hash = new Map(); for (let k = 0; k <= n; k++) { const r = q.W[k] * 1.3 + 2; area[0] = min(area[0], q.X[k] - r); area[1] = min(area[1], q.Z[k] - r); area[2] = max(area[2], q.X[k] + r); area[3] = max(area[3], q.Z[k] + r); if (k == n) break; const p = r + NEAR; for (let a = floor((q.X[k] - p) / HASH); a <= (q.X[k] + p) / HASH; a++) for (let b = floor((q.Z[k] - p) / HASH); b <= (q.Z[k] + p) / HASH; b++) { const c = a * 1e5 + b, l = hash.get(c); l ? l.push(k) : hash.set(c, [k]); } }
  return q;
}
const spot = (q, u) => { const k = clamp(floor(u / STEP), 0, q.n - 1), a = k * STEP, b = min(q.L, a + STEP); return [k, (u - a) / max(.01, b - a)]; };
const at = name => (q, u) => { const [k, t] = spot(q, clamp(u, 0, q.L)); return mix(q[name][k], q[name][k + 1], t); };
export const widthAt = at('W'), tallAt = at('H'), lineAt = at('Y');
export function place(q, u, v) { const [k, t] = spot(q, u); return [mix(q.X[k], q.X[k + 1], t) + mix(q.RX[k], q.RX[k + 1], t) * v, mix(q.Z[k], q.Z[k + 1], t) + mix(q.RZ[k], q.RZ[k + 1], t) * v]; }
/* [u, v] of a point near the tunnel, u is below 0 or above L outside its ends, or null */
export function along(q, x, z) {
  const l = q.hash.get(floor(x / HASH) * 1e5 + floor(z / HASH)); if (!l) return null; let best = 1e9, u = 0, v = 0;
  for (const k of l) { const ax = q.X[k], az = q.Z[k], dx = q.X[k + 1] - ax, dz = q.Z[k + 1] - az, s = hypot(dx, dz) || 1, t0 = ((x - ax) * dx + (z - az) * dz) / s / s, t = clamp(t0, k ? 0 : -1e9, k == q.n - 1 ? 1e9 : 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez; if (d < best) { best = d; u = k * STEP + t * s; v = Math.sign(dx * (z - az) - dz * (x - ax)) * Math.sqrt(d); } } return [u, v];
}
/* the cross-section u metres along: [v, height above the floor] at shares of its length, from the left edge of the floor over the vault to the right one */
export function sectionAt(q, u, shares) { const { a, b, t } = q.styleAt(u), w = widthAt(q, u), k = tallAt(q, u) / mix(a.tall, b.tall, t); return shares.map(s => { const p = sample(a, s); if (!t) return [p[0] * w, p[1] * k]; const r = sample(b, s); return [mix(p[0], r[0], t) * w, mix(p[1], r[1], t) * k]; }); }
export const sharesAt = (q, u0, u1) => { const s = [q.styleAt(u0), q.styleAt(u1)].flatMap(l => l.t ? [l.a, l.b] : [l.a]); return cuts([...new Set(s)]); };
const across = (q, u, f) => { const { a, b, t } = q.styleAt(u); return mix(a[f], b[f], t) * widthAt(q, u); };
export const floorHalf = (q, u) => across(q, clamp(u, 0, q.L), 'foot'), wideHalf = (q, u) => across(q, clamp(u, 0, q.L), 'wide');
/* height of the vault above the floor */
export function vault(q, u, v) { u = clamp(u, 0, q.L); const l = sectionAt(q, u, sharesAt(q, u, u)); let y = 0; for (let i = 1; i < l.length; i++) { const [a, ya] = l[i - 1], [b, yb] = l[i]; if (b > a + 1e-6 && v >= a - 1e-6 && v <= b + 1e-6) y = max(y, mix(ya, yb, (v - a) / (b - a))); } return y; }
const near = (q, l, u) => !!l?.[clamp(round(u / STEP), 0, q.n)];
export const covered = (q, u) => near(q, q.cover, u);
/* ground(x, z): heights of the terrain */
export function floorAt(q, u, v, ground) {
  let y = lineAt(q, u); if (q.from && u < SOFT) y += (ground(...place(q, 0, v)) - q.Y[0]) * (1 - max(0, u) / SOFT); if (q.to && q.L - u < SOFT) y += (ground(...place(q, q.L, v)) - q.Y[q.n]) * (1 - max(0, q.L - u) / SOFT); return near(q, q.forced, u) ? y : min(y, ground(...place(q, u, v)));
}
/* finds what is where, for every frame: q.cover: under the ground, q.house: in a building, q.gap: metres from the last frame of a passage to the wall it comes out of, along the tunnel, q.forced: a tube with little or no ground above, because its part is always 'under'; house(x, z): does a building stand there */
export function survey(q, ground, house) {
  const { n } = q, c = new Uint8Array(n + 1), U = k => min(q.L, k * STEP), mode = k => q.modes[q.partAt(U(k))], F = [-1, -.5, 0, .5, 1]; q.forced = null; for (let k = 0; k <= n; k++) { if (mode(k) == 'open') continue; const u = U(k), w = wideHalf(q, u); let least = 1e9; for (const f of F) least = min(least, ground(...place(q, u, w * f)) - floorAt(q, u, w * f, ground)); c[k] = least > q.H[k] + ROOF ? 1 : 0; }
  for (let k = 0; k <= n;) { let e = k; while (e <= n && c[e] == c[k]) e++; if (c[k] && e - k < 4) c.fill(0, k, e); k = e; } q.cover = c;
  const l = house && Array.from(c, (v, k) => !v && F.some(f => house(...place(q, U(k), q.W[k] * f)))); q.house = Uint8Array.from(c, (v, k) => l && !v && (l[k] || l[k - 1] || l[k + 1]) ? 1 : 0); q.forced = Uint8Array.from(c, (v, k) => !v && !q.house[k] && mode(k) == 'under' ? 1 : 0); reach(q, ground, k => k >= 0 && k <= n && !roofed(q, k) && mode(k) != 'open');
  q.gap = new Map(); if (l) for (let k = 0; k <= n; k++) if (q.house[k] && !l[k]) { const to = l[k + 1] ? 1 : -1; let s = 0; while (s < STEP && !F.some(f => { const [x, z] = place(q, U(k), q.W[k] * f); return house(x + q.AX[k] * s * to, z + q.AZ[k] * s * to); })) s += .05; q.gap.set(k, s * to); } return q;
}
/* The tube goes on out of the hill: to a front that was pulled out, and at a slope so steep that a wall at its last covered frame would be as high as the hill. q.eaves: at frames just outside a front over which the slope stays, how far over the vault it begins */
function reach(q, ground, bare) {
  const { n } = q, high = k => { k = clamp(k, 0, n); const w = wideHalf(q, k * STEP) + .8, y = lineAt(q, min(q.L, k * STEP)); return max(...[-1, -.5, 0, .5, 1].map(f => ground(...place(q, min(q.L, k * STEP), w * f)))) - y - q.H[k]; };
  for (const e of [0, 1]) { const m = modern(q.o).mouths?.[e]; if (m == null || m < 0) continue; for (let k = e && m < STEP / 2 ? n : clamp(round((e ? q.L - m : m) / STEP), 0, n), d = e ? -1 : 1; bare(k); k += d) q.forced[k] = 1; }
  for (let k = 0; k <= n; k++) if (q.cover[k]) for (const out of [-1, 1]) { if (!bare(k + out) || high(k + out) <= FOLLOW) continue; let best = 0; for (let i = 1; i <= 16 && bare(k + out * i); i++) { const h = high(k + out * (i + 1)); if (h <= FOLLOW) best = i; if (h <= -q.H[k] / 2) break; } for (let i = 1; i <= best; i++) q.forced[k + out * i] = 1; }
  q.eaves = new Float64Array(n + 1); for (let k = 0; k <= n; k++) if (q.cover[k] || q.forced[k]) for (const out of [-1, 1]) { const h = bare(k + out) ? high(k + out) : 1e9; if (h <= FOLLOW) q.eaves[k + out] = h <= OVER ? OVER : FOLLOW; }
}
/* the frame of the front nearest to an end of a surveyed tunnel, or -1: none that could be pulled out */
export function frontOf(q, e) { let k = e ? q.n : 0; const d = e ? -1 : 1; while (k >= 0 && k <= q.n && !roofed(q, k)) k += d; return k < 0 || k > q.n || q.house[k] || !q.forced[k] && k == (e ? q.n : 0) ? -1 : k; }
export const roofed = (q, k) => !!(q.cover[k] || q.house[k] || q.forced[k]);
/* calls f(x, z, height of the opening over the ground) for the half-metre cells of the passages through buildings */
export function passages(q, ground, f) {
  if (!q.house?.includes(1)) return; const c = v => floor(v * 2) / 2 + .25; for (let x = c(q.area[0]); x < q.area[2]; x += .5) for (let z = c(q.area[1]); z < q.area[3]; z += .5) { const p = along(q, x, z); if (!p) continue; const [u, v] = p, w = wideHalf(q, u); if (u >= 0 && u <= q.L && abs(v) <= w + .4 && near(q, q.house, u)) f(x, z, floorAt(q, u, clamp(v, -w, w), ground) + tallAt(q, u) + .05); }
}

/* the tunnels on the map now */
export const plans = new Map(); let drawn = [];
/* keys of styles that an object uses; changed: keys of styles that look different now */
export const looksOf = o => [o.style, ...(o.points || []).map(p => p.style), ...(o.ends || [])].filter(Boolean);
export function setPlans(list, changed = []) { if (changed.length) for (const o of list) if (looksOf(o).some(k => changed.includes(k))) plans.delete(o.id); let same = list.length == plans.size; for (const o of list) if (plans.get(o.id)?.o != o) same = false; if (same) return; const old = new Map(plans); plans.clear(); for (const o of list) plans.set(o.id, old.get(o.id)?.o == o ? old.get(o.id) : planOf(o)); drawn = drawn.filter(q => plans.get(q.id) == q); }
/* only surveyed tunnels answer the questions below */
export function open(q, on) { drawn = drawn.filter(p => p != q); if (on) drawn.push(q); }
const within = (q, x, z, room = 0) => { if (x < q.area[0] - room || z < q.area[1] - room || x > q.area[2] + room || z > q.area[3] + room) return null; const p = along(q, x, z); return p && p[0] >= -room && p[0] <= q.L + room && abs(p[1]) <= (covered(q, p[0]) ? wideHalf : floorHalf)(q, p[0]) + room ? p : null; };
/* the floor under something at height y, or null when it is outside or above the tunnel; where tunnels cross, the highest floor that is not above it */
export function tunnelUnder(x, z, y, ground) {
  let best = null; for (const q of drawn) { const p = within(q, x, z); if (!p) continue; const f = floorAt(q, ...p, ground), top = f + tallAt(q, p[0]); if (covered(q, p[0]) ? y >= top + ROOF * .6 : near(q, q.forced, p[0]) && (y >= top || f > ground(x, z) && y < f - 1.2)) continue; if (best == null || (f <= y + 1.2) && (f > best || best > y + 1.2) || best > y + 1.2 && f < best) best = f; } return best;
}
export const inTunnel = (x, z, y, ground) => drawn.some(q => { const p = within(q, x, z); return p && covered(q, p[0]) && y < floorAt(q, ...p, ground) + tallAt(q, p[0]) + ROOF * .6; });
export const overTunnel = (x, z, room = 0) => drawn.some(q => within(q, x, z, room));
export const tunnelAt = (x, z, room = 0) => drawn.find(q => within(q, x, z, room)) || null;
/* calls f(cell x, cell z, top) for the half-metre cells of a tile where the ground is taken away; top: only what is lower than this goes */
export function trenches(i, j, ground, f) {
  const ox = i * TILE - R, oz = j * TILE - R; for (const q of drawn) { const [x0, z0, x1, z1] = q.area; for (let b = max(0, floor((z0 - oz) * 2)); b < min(TILE * 2, (z1 - oz) * 2); b++) for (let a = max(0, floor((x0 - ox) * 2)); a < min(TILE * 2, (x1 - ox) * 2); a++) { const x = ox + a / 2 + .25, z = oz + b / 2 + .25, p = along(q, x, z); if (!p) continue; const [u, v] = p; const beyond = max(-u, u - q.L); if (beyond > ((u < 0 ? q.from : q.to) ? .3 : 0) || covered(q, u) && !near(q, q.forced, u - STEP) && !near(q, q.forced, u + STEP)) continue; const roof = near(q, q.forced, u) || covered(q, u), w = roof || near(q, q.house, u) ? wideHalf(q, u) : floorHalf(q, u); if (abs(v) > w + .25) continue; const c = clamp(v, -w, w), y = floorAt(q, u, c, ground), d = (roof ? max(...[-.25, .25].flatMap(s => [ground(x + s, z - .25), ground(x + s, z + .25)])) : ground(x, z)) - y; const mouth = u < .4 && q.from || u > q.L - .4 && q.to, hidden = mouth ? abs(v) < floorHalf(q, u) + .25 : u > .36 && u < q.L - .36 && abs(v) < floorHalf(q, u) - .36; if (mouth && !hidden) continue; if (beyond > 0 || d > (hidden ? -RISE : EDGE)) f(a, b, roof ? y + tallAt(q, u) + OVER : near(q, q.eaves, u) ? y + tallAt(q, u) + q.eaves[clamp(round(u / STEP), 0, q.n)] : 1e9); } }
}
export const tilesOfPlan = q => { const l = []; for (let i = floor((q.area[0] + R) / TILE); i <= (q.area[2] + R) / TILE; i++) for (let j = floor((q.area[1] + R) / TILE); j <= (q.area[3] + R) / TILE; j++) l.push(i + '_' + j); return l; };

/* map data of a tile without the things that would hang over the open parts; ground is known only inside the tile */
export function clearMouths(D, ground) {
  if (!plans.size) return D; const ox = D.i * TILE - R, oz = D.j * TILE - R, l = [...plans.values()].filter(q => tilesOfPlan(q).includes(D.i + '_' + D.j)); if (!l.length) return D;
  const g = (x, z) => ground(clamp(x - ox, 0, TILE), clamp(z - oz, 0, TILE)), free = (x, z) => !l.some(q => { const p = within(q, x + ox, z + oz, WALL); if (!p) return false; const u = clamp(p[0], 0, q.L), w = wideHalf(q, u), v = clamp(p[1], -w, w), d = g(x + ox, z + oz) - floorAt(q, u, v, g); return d > (q.o.mouths ? -1.5 : EDGE) && d < tallAt(q, u) + ROOF + .3; }), at = k => r => r.own || free(r[k] / 10, r[k + 1] / 10), list = (r, k) => r && r.filter(at(k));
  return { ...D, t: D.t.filter((v, i) => { i &= ~1; return D.ownTrees?.has(D.t[i] + ',' + D.t[i + 1]) || free(D.t[i], D.t[i + 1]); }), c: list(D.c, 0), o: list(D.o, 0), s: list(D.s, 0), u: list(D.u, 0), p: list(D.p, 1), z: list(D.z, 1) };
}
