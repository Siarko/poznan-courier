/* Changes of the ground made by hand, in square chunks of CHUNK metres. Runs on the page and in the worker, without three.js.
   relief: chunk → { lift: metres added, goal: a height wanted there, hold: how much of it, 0 to 1 }, one value for every metre of the map; the ground is mix(ground of the import, goal, hold) + lift.
   covers: chunk → one byte per SPOT metres, 0 = as on the map, otherwise a place in `palette`, a list of texture keys.
   Chunks are replaced and never changed once the history has them. */
export const CHUNK = 50, SPOT = .5, SPOTS = CHUNK / SPOT, STEP = 5, FINE = 500;
const R = 9000, T = 500, LAST = 2 * R, WIDE = 1000, { floor, min, max, round, abs } = Math;
export const relief = new Map(), covers = new Map(), palette = [];
/* what the textures of the atlas look like on the ground: texture key → { image, width, height } in metres; textures drawn by code are plain colours */
export const groundPictures = new Map();
export const chunkAt = (x, z) => floor((x + R) / CHUNK) * WIDE + floor((z + R) / CHUNK), cornerOf = k => [floor(k / WIDE) * CHUNK - R, k % WIDE * CHUNK - R], nameOf = k => floor(k / WIDE) + '_' + k % WIDE, keyOf = name => { const [u, v] = name.split('_').map(Number); return u * WIDE + v; };
export const emptyChunk = () => ({ lift: new Float32Array(CHUNK * CHUNK), goal: new Float32Array(CHUNK * CHUNK), hold: new Float32Array(CHUNK * CHUNK) }), copyOf = c => ({ lift: c.lift.slice(), goal: c.goal.slice(), hold: c.hold.slice() });

/* tiles whose ground a chunk of relief or of covers belongs to, as keys of edits.js; points on the border are shared */
export function tilesUnder(k, shared = true) { const [x, z] = cornerOf(k), a = floor((x + R) / T), b = floor((z + R) / T), l = []; for (const i of shared && (x + R) % T == 0 && a ? [a - 1, a] : [a]) for (const j of shared && (z + R) % T == 0 && b ? [b - 1, b] : [b]) l.push(i + '_' + j); return l; }
const PER = T / CHUNK;
function* chunksOf(map, i, j, more) { if (map.size) for (let u = i * PER; u < (i + 1) * PER + more; u++) for (let v = j * PER; v < (j + 1) * PER + more; v++) { const c = map.get(u * WIDE + v); if (c) yield [c, u * CHUNK - i * T, v * CHUNK - j * T]; } }
export const isShaped = (i, j) => { for (const _ of chunksOf(relief, i, j, 1)) return true; return false; }, isCovered = (i, j) => { for (const _ of chunksOf(covers, i, j, 0)) return true; return false; };

/* 5 m grid of a tile → 1 m grid of the same surface */
export function refine(h) {
  const n = T / STEP + 1, N = FINE + 1, o = new Float32Array(N * N);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = min(n - 2, x / STEP | 0), j = min(n - 2, z / STEP | 0), f = x / STEP - i, g = z / STEP - j, k = j * n + i, a = h[k], b = h[k + 1], c = h[k + n], d = h[k + n + 1]; o[z * N + x] = f + g <= 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g); } return o;
}
/* writes to `out` the 1 m grid `base` of tile i, j with the changes (null = `out` holds it already); area: [x0, z0, x1, z1] in metres of the tile, both ends included */
export function shapeGrid(out, base, i, j, [x0, z0, x1, z1] = [0, 0, FINE, FINE]) {
  const N = FINE + 1; if (base) for (let z = z0; z <= z1; z++) out.set(base.subarray(z * N + x0, z * N + x1 + 1), z * N + x0);
  for (const [{ lift, goal, hold }, u, v] of chunksOf(relief, i, j, 1)) for (let z = max(z0, v); z <= min(z1, v + CHUNK - 1); z++) for (let x = max(x0, u); x <= min(x1, u + CHUNK - 1); x++) { const q = (z - v) * CHUNK + x - u, p = z * N + x; out[p] += (goal[q] - out[p]) * hold[q] + lift[q]; } return out;
}
/* how far a thing standing at height y at x, z (metres of the map) goes up with the ground */
export function riseAt(x, z, y) {
  if (!relief.size) return 0; x += R; z += R; const i = floor(x), j = floor(z), f = x - i, g = z - j; if (i < 0 || j < 0 || i >= LAST || j >= LAST) return 0;
  const at = (a, b) => { const c = relief.get(floor(a / CHUNK) * WIDE + floor(b / CHUNK)); if (!c) return 0; const q = b % CHUNK * CHUNK + a % CHUNK; return (c.goal[q] - y) * c.hold[q] + c.lift[q]; }, b = at(i + 1, j), c = at(i, j + 1);
  return f + g <= 1 ? at(i, j) * (1 - f - g) + b * f + c * g : at(i + 1, j + 1) * (f + g - 1) + c * (1 - f) + b * (1 - g);
}
export const coverAt = (x, z) => { const c = covers.get(chunkAt(x, z)); if (!c) return null; const u = floor((x + R) % CHUNK / SPOT), v = floor((z + R) % CHUNK / SPOT); return palette[c[v * SPOTS + u] - 1] || null; };

/* paints the covers of a tile on its picture, S pixels wide; colorOf(key): colour of a texture drawn by code, or null; area in metres of the tile */
export function drawCovers(g, S, i, j, colorOf, area = [0, 0, T, T]) {
  if (!covers.size) return; const k = S / T, fills = new Map(), fillOf = n => {
    if (fills.has(n)) return fills.get(n); const key = palette[n - 1], p = groundPictures.get(key); let f = colorOf(key); if (!f && p) { const w = p.width * k, h = p.height * k; f = g.createPattern(p.image, 'repeat'); f.setTransform(new DOMMatrix().translate(-i * S, -j * S).scale(w / p.image.width, h / p.image.height)); } fills.set(n, f); return f; };
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  for (const [c, u, v] of chunksOf(covers, i, j, 0)) {
    if (u >= area[2] || v >= area[3] || u + CHUNK <= area[0] || v + CHUNK <= area[1]) continue;
    for (let z = 0; z < SPOTS; z++) for (let x = 0; x < SPOTS;) { const n = c[z * SPOTS + x]; let e = x + 1; while (e < SPOTS && c[z * SPOTS + e] == n) e++; const f = n && fillOf(n); if (f) { const X = round((u + x * SPOT) * k), Z = round((v + z * SPOT) * k); g.fillStyle = f; g.fillRect(X, Z, round((u + e * SPOT) * k) - X, round((v + (z + 1) * SPOT) * k) - Z); } x = e; }
  }
}

/* ---- the file ---- */
const HOLD = 10000; // a full `hold` in the file; heights are in centimetres
/* three layers of differences between neighbours, as bytes to be compressed; null when nothing is left of the change */
export function chunkToBytes({ lift, goal, hold }) {
  const n = CHUNK * CHUNK, o = new Int16Array(n * 3); let any = false; const put = (at, v) => { let left = 0, above = 0; for (let i = 0; i < n; i++) { const q = v(i); if (i % CHUNK == 0) left = above; o[at + i] = q - left; left = q; if (i % CHUNK == 0) above = q; } };
  const cm = v => round(v * 100), firm = i => round(hold[i] * HOLD); for (let i = 0; i < n && !any; i++) any = cm(lift[i]) != 0 || firm(i) != 0; if (!any) return null; put(0, i => cm(lift[i])); put(n, i => firm(i) ? cm(goal[i]) : 0); put(2 * n, firm); return new Uint8Array(o.buffer);
}
export function chunkFromBytes(b) {
  const n = CHUNK * CHUNK, d = new Int16Array(b.slice().buffer), c = emptyChunk(); if (d.length != 3 * n) throw new Error('damaged terrain'); [['lift', 100], ['goal', 100], ['hold', HOLD]].forEach(([k, unit], at) => { let left = 0, above = 0; for (let i = 0; i < n; i++) { if (i % CHUNK == 0) left = above; left = left + d[at * n + i] << 16 >> 16; c[k][i] = left / unit; if (i % CHUNK == 0) above = left; } }); return c;
}
