/* Tunnels dug by hand. An object { id, kind: 'tunnel', x, z (the middle), a, b: [x, z] of the two mouths, ya, yb: height of the ground there when it was dug,
   width, height, shape: 'arch' or 'box', depth: how far the middle dips below the line between the mouths, texture of the walls or null, lamps }, in metres of the map.
   u runs from a to b, v to the right of it. Where little ground is left above, the tunnel is an open trench, and in a building it is a passage cut through its walls. No three.js here: the worker uses it too. */
const { min, max, abs, hypot, ceil, floor, round, sqrt } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const ROOF = 1, STEP = .5, SOFT = 4, EDGE = .12; // least ground above a covered part; between the points of a profile; over which the floor meets the ground outside; a lower step is not cut
const STEEPEST = .2, WALL = .8, TILE = 500, R = 9000;

export function planOf(o) {
  const [ax, az] = o.a, dx = o.b[0] - ax, dz = o.b[1] - az, L = max(1, hypot(dx, dz)), ux = dx / L, uz = dz / L, half = o.width / 2, pad = half + 2;
  return { o, id: o.id, ax, az, ux, uz, L, half, h: o.height, spring: o.shape == 'box' ? o.height : max(o.height * .45, o.height - half), run: min(L / 2, max(8, o.depth * 1.5 / STEEPEST)), area: [min(ax, o.b[0]) - pad, min(az, o.b[1]) - pad, max(ax, o.b[0]) + pad, max(az, o.b[1]) + pad], cover: null };
}
export const place = (q, u, v) => [q.ax + q.ux * u - q.uz * v, q.az + q.uz * u + q.ux * v];
export const along = (q, x, z) => { const dx = x - q.ax, dz = z - q.az; return [dx * q.ux + dz * q.uz, dz * q.ux - dx * q.uz]; };
/* height of the vault above the floor */
export const vault = (q, v) => q.spring >= q.h ? q.h : q.spring + (q.h - q.spring) * sqrt(max(0, 1 - (v / q.half) ** 2));
/* ground(x, z): heights of the terrain */
export function floorAt(q, u, v, ground) {
  const { o, L } = q, t = clamp(min(u, L - u) / q.run, 0, 1); let y = o.ya + (o.yb - o.ya) * clamp(u / L, 0, 1) - o.depth * t * t * (3 - 2 * t);
  if (u < SOFT) y += (ground(...place(q, 0, v)) - o.ya) * (1 - max(0, u) / SOFT); if (L - u < SOFT) y += (ground(...place(q, L, v)) - o.yb) * (1 - max(0, L - u) / SOFT); return min(y, ground(...place(q, u, v)));
}
/* finds the covered parts: q.cover[k] for k * STEP metres from a, and the parts inside buildings: q.house[k]; house(x, z): does a building stand there */
export function survey(q, ground, house) {
  const n = ceil(q.L / STEP), c = new Uint8Array(n + 1); for (let k = 0; k <= n; k++) { const u = min(q.L, k * STEP); let least = 1e9; for (const f of [-1, -.5, 0, .5, 1]) { const v = q.half * f; least = min(least, ground(...place(q, u, v)) - floorAt(q, u, v, ground)); } c[k] = least > q.h + ROOF ? 1 : 0; }
  for (let k = 0; k <= n;) { let e = k; while (e <= n && c[e] == c[k]) e++; if (c[k] && e - k < 4) c.fill(0, k, e); k = e; } q.cover = c;
  const at = k => !c[k] && [-1, -.5, 0, .5, 1].some(f => house(...place(q, min(q.L, k * STEP), q.half * f))), l = house && Array.from(c, (_, k) => at(k)); q.house = Uint8Array.from(c, (v, k) => l && !v && (l[k] || l[k - 1] || l[k + 1]) ? 1 : 0); return q;
}
export const roofed = (q, k) => !!(q.cover[k] || q.house[k]);
/* calls f(x, z, height of the opening over the ground) for the half-metre cells of the passages through buildings */
export function passages(q, ground, f) {
  if (!q.house?.includes(1)) return; const c = v => floor(v * 2) / 2 + .25, room = q.half + .4; for (let x = c(q.area[0]); x < q.area[2]; x += .5) for (let z = c(q.area[1]); z < q.area[3]; z += .5) { const [u, v] = along(q, x, z); if (u >= 0 && u <= q.L && abs(v) <= room && q.house[round(u / STEP)]) f(x, z, floorAt(q, u, clamp(v, -q.half, q.half), ground) + q.h + .05); }
}
export const covered = (q, u) => !!q.cover[clamp(round(u / STEP), 0, q.cover.length - 1)];

/* the tunnels on the map now */
export const plans = new Map(); let drawn = [];
export function setPlans(list) { let same = list.length == plans.size; for (const o of list) if (plans.get(o.id)?.o != o) same = false; if (same) return; const old = new Map(plans); plans.clear(); for (const o of list) plans.set(o.id, old.get(o.id)?.o == o ? old.get(o.id) : planOf(o)); drawn = drawn.filter(q => plans.get(q.id) == q); }
/* only surveyed tunnels answer the questions below */
export function open(q, on) { drawn = drawn.filter(p => p != q); if (on) drawn.push(q); }
const within = (q, x, z, room = 0) => { if (x < q.area[0] - room || z < q.area[1] - room || x > q.area[2] + room || z > q.area[3] + room) return null; const p = along(q, x, z); return p[0] >= -room && p[0] <= q.L + room && abs(p[1]) <= q.half + room ? p : null; };
/* the floor under something at height y, or null when it is outside or above the tunnel */
export function tunnelUnder(x, z, y, ground) {
  for (const q of drawn) { const p = within(q, x, z); if (!p) continue; const f = floorAt(q, ...p, ground); if (!covered(q, p[0]) || y < f + q.h + ROOF * .6) return f; } return null;
}
export const inTunnel = (x, z, y, ground) => drawn.some(q => { const p = within(q, x, z); return p && covered(q, p[0]) && y < floorAt(q, ...p, ground) + q.h + ROOF * .6; });
export const overTunnel = (x, z, room = 0) => drawn.some(q => within(q, x, z, room));
export const tunnelAt = (x, z, room = 0) => drawn.find(q => within(q, x, z, room)) || null;
/* calls f(cell x, cell z) for the half-metre cells of a tile where the ground is taken away */
export function trenches(i, j, ground, f) {
  const ox = i * TILE - R, oz = j * TILE - R; for (const q of drawn) { const [x0, z0, x1, z1] = q.area; for (let b = max(0, floor((z0 - oz) * 2)); b < min(TILE * 2, (z1 - oz) * 2); b++) for (let a = max(0, floor((x0 - ox) * 2)); a < min(TILE * 2, (x1 - ox) * 2); a++) { const x = ox + a / 2 + .25, z = oz + b / 2 + .25, [u, v] = along(q, x, z); if (u < 0 || u > q.L || abs(v) > q.half + .25 || covered(q, u)) continue; if (ground(x, z) - floorAt(q, u, clamp(v, -q.half, q.half), ground) > EDGE) f(a, b); } }
}
export const tilesOfPlan = q => { const l = []; for (let i = floor((q.area[0] + R) / TILE); i <= (q.area[2] + R) / TILE; i++) for (let j = floor((q.area[1] + R) / TILE); j <= (q.area[3] + R) / TILE; j++) l.push(i + '_' + j); return l; };

/* map data of a tile without the things that would hang over the open parts; ground is known only inside the tile */
export function clearMouths(D, ground) {
  if (!plans.size) return D; const ox = D.i * TILE - R, oz = D.j * TILE - R, l = [...plans.values()].filter(q => tilesOfPlan(q).includes(D.i + '_' + D.j)); if (!l.length) return D;
  const g = (x, z) => ground(clamp(x - ox, 0, TILE), clamp(z - oz, 0, TILE)), free = (x, z) => !l.some(q => { const p = within(q, x + ox, z + oz, WALL); if (!p) return false; const u = clamp(p[0], 0, q.L), v = clamp(p[1], -q.half, q.half), d = g(x + ox, z + oz) - floorAt(q, u, v, g); return d > EDGE && d < q.h + ROOF + .3; }), at = k => r => r.own || free(r[k] / 10, r[k + 1] / 10), list = (r, k) => r && r.filter(at(k));
  return { ...D, t: D.t.filter((v, i) => { i &= ~1; return D.ownTrees?.has(D.t[i] + ',' + D.t[i + 1]) || free(D.t[i], D.t[i + 1]); }), c: list(D.c, 0), o: list(D.o, 0), s: list(D.s, 0), u: list(D.u, 0), p: list(D.p, 1), z: list(D.z, 1) };
}
