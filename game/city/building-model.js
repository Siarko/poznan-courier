import { T, R, GN, OWN, EMPTY, buildTile } from './tile.js';
import { buildingAlone, settle, tileOf } from './world.js';
import { matrixOf } from './pose.js';
import { inside } from './edits.js';
import { palette, MOST_CELLS } from './bbmodel.js';
const { floor, ceil, round, min, max, abs, sign, atan2, hypot, PI } = Math, SIZE = .2, GLASS = 1 << 24, COLOURS = 60, GAP = 11, FINE = 3;
const linear = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2), seen = v => round(255 * min(1, v) ** (1 / 2.2));

/* Degrees clockwise by which the longest wall is off the axes of the map, -45 to 45: voxels in line with the walls keep the windows even. */
export function facingOf(outline) { const r = outline[0]; let far = 0, a = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], l = hypot(dx, dz); if (l > far + .05) { far = l; a = atan2(dz, dx) * 180 / PI; } } a -= 90 * round(a / 90); return round(a * 10) / 10 || 0; }

/* A building of world.js as voxels of an atlas model: { S, lo, N, pal, cells, glass, rot }, standing at x, z when turned by rot.
   was: the building before any change; H: height of the ground, base: height of the foot of the model (metres);
   pixels(layer): { size, data, glass } with the first row at the bottom; open(x, z): null or the two heights above the base between which this column has been cut out */
export function voxelizeBuilding(q, was, { x, z, H, base, pixels, open = null }) {
  const key = tileOf(q), [ti, tj] = key.split('_').map(Number), { outline } = settle(q), rot = facingOf(outline), d = buildTile({ ...EMPTY, i: ti, j: tj, b: [buildingAlone(key, q, was, H)] }, new Float32Array((GN + 1) ** 2), true), m = matrixOf({ rot }), n = d.idx.reduce((a, v) => max(a, v + 1), 0), P = new Float32Array(n * 3);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i += 3) { const a = d.pos[i] + ti * T - R - x, b = d.pos[i + 1] - base, c = d.pos[i + 2] + tj * T - R - z; P[i] = m[0] * a + m[6] * c; P[i + 1] = b; P[i + 2] = m[2] * a + m[8] * c; }
  for (const v of d.idx) for (let k = 0; k < 3; k++) { lo[k] = min(lo[k], P[v * 3 + k]); hi[k] = max(hi[k], P[v * 3 + k]); }
  let S = SIZE; const count = s => (ceil((hi[0] - lo[0]) / s) + 3) * (ceil((hi[1] - lo[1]) / s) + 2) * (ceil((hi[2] - lo[2]) / s) + 3); while (count(S) > MOST_CELLS) S = +(S * 1.1).toFixed(3);
  /* no empty layer below: buildings have no floor, so the air must not get in from there */
  const L = [floor(lo[0] / S) - 1, round(lo[1] / S), floor(lo[2] / S) - 1], N = [0, 1, 2].map(i => ceil(hi[i] / S) + 1 - L[i]), step = [1, N[0], N[0] * N[1]], rgb = new Int32Array(step[2] * N[2]).fill(-1);
  const colour = (layer, u, v, c) => { const t = pixels(layer), s = t.size, at = ((floor(v * s) % s + s) % s * s + (floor(u * s) % s + s) % s); for (let k = 0; k < 3; k++) sum[k] += linear[t.data[at * 4 + k]] * d.cl[c + k] / 255; return t.glass?.[at] ? GLASS : 0; }, sum = [0, 0, 0];
  /* A voxel is filled when its middle is inside; a surface paints the outermost such voxel under each middle of the grid it faces most. */
  for (let t = 0; t < d.idx.length; t += 3) {
    const [A, B, C] = [0, 1, 2].map(i => d.idx[t + i]), p = i => [0, 1, 2].map(k => P[i * 3 + k] / S - L[k]), a = p(A), b = p(B), c = p(C), e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], w = abs(g[1]) >= max(abs(g[0]), abs(g[2])) ? 1 : abs(g[0]) >= abs(g[2]) ? 0 : 2, i = (w + 1) % 3, j = (w + 2) % 3, area = g[w]; if (abs(area) < 1e-6) continue;
    const out = [d.nor[A * 4], d.nor[A * 4 + 1], d.nor[A * 4 + 2]], facing = sign(m[w] * out[0] + m[w + 3] * out[1] + m[w + 6] * out[2]) || 1, layer = d.cl[A * 4 + 3], many = layer < OWN ? 1 : FINE, uv = (r, s) => { const q = 1 - r - s; return [d.uv[A * 2] * q + d.uv[B * 2] * r + d.uv[C * 2] * s, d.uv[A * 2 + 1] * q + d.uv[B * 2 + 1] * r + d.uv[C * 2 + 1] * s]; };
    const at = (y, z) => { const u = y - a[i], v = z - a[j]; return [(u * f[j] - v * f[i]) / area, (e[i] * v - e[j] * u) / area]; };
    for (let v = max(0, floor(min(a[j], b[j], c[j]))); v < min(N[j], max(a[j], b[j], c[j])); v++) for (let u = max(0, floor(min(a[i], b[i], c[i]))); u < min(N[i], max(a[i], b[i], c[i])); u++) {
      const [r, s] = at(u + .5, v + .5); if (r < -1e-4 || s < -1e-4 || r + s > 1.0001) continue; const y = a[w] + e[w] * r + f[w] * s, k = facing > 0 ? ceil(y - .501) - 1 : ceil(y - .499); if (k < 0 || k >= N[w]) continue;
      sum.fill(0); let flag = 0; for (let y = 0; y < many; y++) for (let x = 0; x < many; x++) flag |= colour(layer, ...uv(...many > 1 ? at(u + (x + .5) / many, v + (y + .5) / many) : [r, s]), A * 4); const [R_, G_, B_] = sum.map(v => seen(v / many ** 2)); rgb[k * step[w] + u * step[i] + v * step[j]] = flag | R_ << 16 | G_ << 8 | B_;
    }
  }
  const [X, Y, Z] = N, air = new Uint8Array(rgb.length), todo = new Int32Array(rgb.length), body = new Uint8Array(X * Z), y0 = q.from ? round(q.from / S) - L[1] : 0, y1 = round(q.height / S) - L[1];
  /* the painted shell may leak where two slanting walls meet, the outline does not */
  for (let k = 0; k < Z; k++) for (let i = 0; i < X; i++) { const u = (i + L[0] + .5) * S, v = (k + L[2] + .5) * S; if (inside(outline, x + m[0] * u + m[2] * v, z + m[6] * u + m[8] * v)) body[k * X + i] = 1; }
  let top = 0; const filled = i => { const y = (i / X | 0) % Y; return y >= y0 && y < y1 && body[(i / step[2] | 0) * X + i % X]; }, visit = i => { if (!air[i] && rgb[i] < 0 && !filled(i)) { air[i] = 1; todo[top++] = i; } }; visit((Y - 1) * X);
  while (top) { const i = todo[--top], x = i % X, y = (i / X | 0) % Y, z = i / step[2] | 0; if (x) visit(i - 1); if (x < X - 1) visit(i + 1); if (y) visit(i - X); if (y < Y - 1) visit(i + X); if (z) visit(i - step[2]); if (z < Z - 1) visit(i + step[2]); }
  const around = [1, -1, step[2], -step[2], step[2] + 1, step[2] - 1, 1 - step[2], -1 - step[2], X, -X], bare = []; for (let i = step[2]; i < rgb.length - step[2]; i++) if (rgb[i] < 0 && !air[i] && (air[i - 1] || air[i + 1] || air[i - step[2]] || air[i + step[2]] || air[i + X])) { const c = around.map(d => rgb[i + d] ?? -1).find(c => c >= 0 && !(c & GLASS)); if (c != null) bare.push(i, c); } for (let i = 0; i < bare.length; i += 2) rgb[bare[i]] = bare[i + 1];
  let last = 0x808080; for (let i = 0; i < rgb.length; i++) if (rgb[i] >= 0) last = rgb[i] & GLASS ? last : rgb[i]; else if (!air[i]) rgb[i] = last;
  if (open) for (let k = 0; k < Z; k++) for (let i = 0; i < X; i++) { const u = (i + L[0] + .5) * S, v = (k + L[2] + .5) * S; const cut = open(x + m[0] * u + m[2] * v, z + m[6] * u + m[8] * v); if (cut) for (let y = 0; y < Y; y++) if ((y + L[1] + .5) * S > cut[0] && (y + L[1] + .5) * S < cut[1]) rgb[k * step[2] + y * X + i] = -1; }
  const { keep, index } = palette(rgb, COLOURS, GAP), pal = [], glass = []; keep.forEach((c, i) => { let q = c & 0xffffff, s; while (pal.includes(s = '#' + q.toString(16).padStart(6, '0'))) q ^= 1 + (i & 3); pal.push(s); if (c & GLASS) glass.push(i); });
  const cells = new Uint8Array(rgb.length); for (let i = 0; i < rgb.length; i++) if (rgb[i] >= 0) cells[i] = 4 + index.get(rgb[i]); return { S, lo: L, N, pal, cells, glass, rot };
}
