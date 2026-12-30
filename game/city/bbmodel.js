/* Blockbench models (.bbmodel) turned into voxels. 16 units are one metre, north is -z, as on the map. */
const { floor, ceil, min, max, abs, hypot, sin, cos, PI, round } = Math, UNIT = 16, MOST_COLOURS = 250; export const MOST_CELLS = 6e6;
/* colours Blockbench gives to parts without a texture, by the number in `color` */
const MARKERS = ['#58C0FF', '#F4D714', '#EC9218', '#FA565D', '#B55AF8', '#4D89FF', '#00CE71', '#AFFF62', '#F96BC5', '#C7D5F6'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
/* these formats have one texture for the whole model and do not name it in the faces */
const ONE_TEXTURE = /^(bedrock|bedrock_old|modded_entity|optifine_entity|skin)$/;

/* column-major 3 x 4 matrices as [x axis, y axis, z axis, origin] */
const apply = (m, x, y, z) => [0, 1, 2].map(i => m[0][i] * x + m[1][i] * y + m[2][i] * z + m[3][i]);
const turn = (m, x, y, z) => [0, 1, 2].map(i => m[0][i] * x + m[1][i] * y + m[2][i] * z);
const times = (a, b) => [turn(a, ...b[0]), turn(a, ...b[1]), turn(a, ...b[2]), apply(a, ...b[3])];
const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
/* Euler order ZYX, the default of Blockbench formats */
function rotation(r = [0, 0, 0]) { const [a, b, c] = r.map(q => q * PI / 180), X = [[1, 0, 0], [0, cos(a), sin(a)], [0, -sin(a), cos(a)], [0, 0, 0]], Y = [[cos(b), 0, -sin(b)], [0, 1, 0], [sin(b), 0, cos(b)], [0, 0, 0]], Z = [[cos(c), sin(c), 0], [-sin(c), cos(c), 0], [0, 0, 1], [0, 0, 0]]; return times(Z, times(Y, X)); }
const about = (o = [0, 0, 0], r) => { const m = rotation(r), p = turn(m, ...o); m[3] = o.map((v, i) => v - p[i]); return m; };

export function parse(text) {
  if (text.startsWith('<lz>')) throw new Error('compressed');
  let model; try { model = JSON.parse(text); } catch { throw new Error('not a model'); }
  if (!model?.meta || !Array.isArray(model.elements)) throw new Error('not a model');
  return model;
}

/* pixels of the embedded textures; null where the picture is missing */
export async function loadTextures(model) {
  return Promise.all((model.textures || []).map(async t => {
    if (!/^data:image\//.test(t.source || '')) return null;
    try {
      const bytes = Uint8Array.from(atob(t.source.split(',')[1]), c => c.charCodeAt(0)), bmp = await createImageBitmap(new Blob([bytes])), { width: w, height: h } = bmp, g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); bmp.close();
      return { w, h, data: g.getImageData(0, 0, w, h).data, uw: t.uv_width, uh: t.uv_height };
    } catch { return null; }
  }));
}

const FACES = [['west', 'east'], ['down', 'up'], ['north', 'south']];
const lerp = (a, b, t) => a + (b - a) * t;
/* position on a face, 0 to 1 along the axes of its texture */
const ON_FACE = { east: p => [1 - p[2], 1 - p[1]], west: p => [p[2], 1 - p[1]], up: p => [p[0], p[2]], down: p => [p[0], 1 - p[2]], south: p => [p[0], 1 - p[1]], north: p => [1 - p[0], 1 - p[1]] };

/* size: voxel edge in metres (made larger when the model would not fit); returns cells with numbers from 4 up, see Vol in landmarks.js */
export function voxelize(model, textures, { size = .2, scale = 1 } = {}) {
  const k = scale / UNIT, res = model.resolution || { width: 16, height: 16 }, single = ONE_TEXTURE.test(model.meta.model_format) && textures.length ? 0 : null;
  const texel = (tex, u, v) => {
    const sx = tex.w / (tex.uw || res.width), full = tex.h / (tex.uh || res.height), sy = full > sx * 1.5 ? sx : full; // taller pictures are strips of animation frames
    const x = floor(u * sx + 1e-4), y = floor(v * sy + 1e-4), i = (((y % tex.h) + tex.h) % tex.h * tex.w + ((x % tex.w) + tex.w) % tex.w) * 4, d = tex.data; return d[i + 3] < 26 ? null : [d[i], d[i + 1], d[i + 2]];
  };
  const textureOf = f => textures[f.texture === undefined || f.texture === false ? single : f.texture] || null, marker = e => MARKERS[(e.color || 0) % MARKERS.length];

  const groups = new Map((model.groups || []).map(g => [g.uuid, g])), place = new Map(), seen = new Set();
  (function walk(list, m, shown) { for (const q of list || []) { if (typeof q == 'string') { place.set(q, shown ? m : null); continue; } const g = { ...q, ...groups.get(q.uuid) }; walk(q.children, times(m, about(g.origin, g.rotation)), shown && g.visibility !== false && g.export !== false); } })(model.outliner, IDENTITY, true);

  const parts = []; let skipped = 0;
  for (const e of model.elements) {
    if (seen.has(e.uuid) || e.visibility === false || e.export === false) continue; seen.add(e.uuid); const m = place.has(e.uuid) ? place.get(e.uuid) : IDENTITY; if (!m) continue; const type = e.type || 'cube';
    if (type == 'cube') {
      if (!e.from || !e.to) continue; const s = e.stretch || [1, 1, 1], a = [], b = []; for (let i = 0; i < 3; i++) { const c = (e.from[i] + e.to[i]) / 2, h = (abs(e.to[i] - e.from[i]) / 2 + (e.inflate || 0)) * s[i]; a[i] = c - h; b[i] = c + h; }
      const faces = {}; let any = !Object.keys(e.faces || {}).length; for (const n in e.faces) { const f = e.faces[n]; if (f.texture === null) continue; faces[n] = { uv: f.uv, turns: round((f.rotation || 0) / 90) & 3, tex: f.uv && textureOf(f) }; any = true; } if (any) parts.push({ a, b, m: times(m, about(e.origin, e.rotation)), faces, bare: marker(e) });
    } else if (type == 'mesh') {
      const w = times(m, times([...IDENTITY.slice(0, 3), e.origin || [0, 0, 0]], rotation(e.rotation))), at = {}; for (const v in e.vertices) at[v] = apply(w, ...e.vertices[v]); const tris = [];
      for (const f of Object.values(e.faces || {})) { if (f.texture === null || f.vertices.length < 3) continue; const o = f.vertices.length == 4 ? ordered(f.vertices, at) : f.vertices, tex = textureOf(f); for (let i = 2; i < o.length; i++) { const v = [o[0], o[i - 1], o[i]]; tris.push({ p: v.map(q => at[q]), uv: tex && v.every(q => f.uv?.[q]) && v.map(q => f.uv[q]), tex }); } } if (tris.length) parts.push({ tris, bare: marker(e) });
    } else skipped++;
  }
  if (!parts.length) throw new Error('empty');

  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], reach = p => { for (let i = 0; i < 3; i++) { lo[i] = min(lo[i], p[i]); hi[i] = max(hi[i], p[i]); } };
  for (const q of parts) { q.lo = [1e9, 1e9, 1e9]; q.hi = [-1e9, -1e9, -1e9]; const all = q.tris ? q.tris.flatMap(t => t.p) : [...Array(8).keys()].map(i => apply(q.m, (i & 1 ? q.b : q.a)[0], (i & 2 ? q.b : q.a)[1], (i & 4 ? q.b : q.a)[2])); for (const p of all) { reach(p); for (let i = 0; i < 3; i++) { q.lo[i] = min(q.lo[i], p[i]); q.hi[i] = max(q.hi[i], p[i]); } } }
  const mid = [(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2], volume = s => [0, 1, 2].reduce((n, i) => n * (ceil((hi[i] - lo[i]) * k / s) + 2), 1); let S = size; while (volume(S) > MOST_CELLS) S = +(S * 1.1).toFixed(3);
  const L = lo.map((v, i) => floor((v - mid[i]) * k / S + .001) - 1), N = hi.map((v, i) => ceil((v - mid[i]) * k / S - .001) + 1 - L[i]), XY = N[0] * N[1], rgb = new Int32Array(XY * N[2]).fill(-1), step = S / k; // voxel edge in model units
  const put = (x, y, z, c) => { if (x >= 0 && y >= 0 && z >= 0 && x < N[0] && y < N[1] && z < N[2]) rgb[z * XY + y * N[0] + x] = c[0] << 16 | c[1] << 8 | c[2]; }, cellOf = (v, i) => (v - mid[i]) / step - L[i], centre = (n, i) => (n + L[i] + .5) * step + mid[i];
  for (const q of parts) q.tris ? mesh(q) : cube(q);

  /* a voxel belongs to a cube when its centre is inside; its colour comes from the nearest face */
  function cube({ a, b, m, faces, bare, lo: l, hi: h }) {
    /* walls thinner than a voxel are widened so that they do not fall between the centres */
    const len = [0, 1, 2].map(i => b[i] - a[i]), pad = len.map(v => max(0, (step * 1.001 - v) / 2)), r = i => [max(0, floor(cellOf(l[i] - step, i))), min(N[i] - 1, floor(cellOf(h[i] + step, i)))], [x0, x1] = r(0), [y0, y1] = r(1), [z0, z1] = r(2), names = Object.keys(faces);
    /* a plate one voxel thick has room for one side only: the one facing away from the middle of the model */
    const at = apply(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), outer = len.map((v, i) => v > step * 1.5 ? null : (at[0] - mid[0]) * m[i][0] + (at[1] - (lo[1] + hi[1]) / 2) * m[i][1] + (at[2] - mid[2]) * m[i][2] >= 0 ? 1 : 0).map((s, i) => s != null && names.length && !faces[FACES[i][s]] ? 1 - s : s);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = [centre(x, 0) - m[3][0], centre(y, 1) - m[3][1], centre(z, 2) - m[3][2]], p = [0, 1, 2].map(i => m[i][0] * d[0] + m[i][1] * d[1] + m[i][2] * d[2]); if (p.some((v, i) => v < a[i] - pad[i] || v >= b[i] + pad[i])) continue;
      let best = null, near = 1e9; for (let i = 0; i < 3; i++) for (const s of [0, 1]) { const n = FACES[i][s]; if (outer[i] === 1 - s || names.length && !faces[n]) continue; const g = outer[i] == null ? abs(s ? b[i] - p[i] : p[i] - a[i]) : 0; if (g < near) { near = g; best = n; } }
      const f = faces[best]; let c = bare; if (f?.tex) { let [u, v] = ON_FACE[best](p.map((w, i) => len[i] ? min(.9999, max(0, (w - a[i]) / len[i])) : .5)); for (let t = f.turns; t > 0; t--) [u, v] = [v, 1 - u]; c = texel(f.tex, inner(f.uv[0], f.uv[2], u), inner(f.uv[1], f.uv[3], v)); } if (c) put(x, y, z, c);
    }
  }
  function mesh({ tris, bare, lo: l, hi: h }) {
    const shell = new Set();
    for (const { p: [A, B, C], uv, tex } of tris) { const n = ceil(max(dist(A, B), dist(A, C), dist(B, C)) / step * 2) + 1; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const s = i / n, t = j / n, q = 1 - s - t, x = [0, 1, 2].map(o => floor(min(N[o] - 1.001, max(0, cellOf(A[o] * q + B[o] * s + C[o] * t, o))))), c = tex && uv ? texel(tex, uv[0][0] * q + uv[1][0] * s + uv[2][0] * t, uv[0][1] * q + uv[1][1] * s + uv[2][1] * t) : bare; if (!c) continue; put(...x, c); shell.add(x[2] * XY + x[1] * N[0] + x[0]); } }
    /* whatever cannot be reached from outside is the inside */
    const a = [0, 1, 2].map(i => max(0, floor(cellOf(l[i], i)) - 1)), b = [0, 1, 2].map(i => min(N[i] - 1, floor(cellOf(h[i], i)) + 1)), M = b.map((v, i) => v - a[i] + 1), out = new Uint8Array(M[0] * M[1] * M[2]), at = (x, y, z) => (z * M[1] + y) * M[0] + x, todo = [[0, 0, 0]]; out[0] = 1; const closed = (x, y, z) => shell.has((z + a[2]) * XY + (y + a[1]) * N[0] + x + a[0]);
    while (todo.length) { const [x, y, z] = todo.pop(); for (const [u, v, w] of [[x + 1, y, z], [x - 1, y, z], [x, y + 1, z], [x, y - 1, z], [x, y, z + 1], [x, y, z - 1]]) if (u >= 0 && v >= 0 && w >= 0 && u < M[0] && v < M[1] && w < M[2] && !out[at(u, v, w)] && !closed(u, v, w)) { out[at(u, v, w)] = 1; todo.push([u, v, w]); } }
    for (let z = 0; z < M[2]; z++) for (let y = 0; y < M[1]; y++) for (let x = 0, c = null; x < M[0]; x++) { const i = (z + a[2]) * XY + (y + a[1]) * N[0] + x + a[0]; if (closed(x, y, z)) c = rgb[i]; else if (!out[at(x, y, z)] && c != null) rgb[i] = c; }
  }

  const { keep, index } = palette(rgb), pal = keep.map(c => '#' + c.toString(16).padStart(6, '0')), cells = new Uint8Array(rgb.length); let filled = 0; for (let i = 0; i < rgb.length; i++) if (rgb[i] >= 0) { cells[i] = 4 + index.get(rgb[i]); filled++; } if (!filled) throw new Error('empty');
  return { S, lo: L, N, pal, cells, filled, skipped };
}
const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/* keeps the sample inside the texel at the far edge, also for mirrored textures */
const inner = (a, b, t) => lerp(a, b, t) + (b < a ? -1e-3 : 0);
/* Blockbench lists the corners of a quad in any order */
function ordered(v, at) { const crosses = (a, b, c, d) => { const n = cross(sub(at[b], at[a]), sub(at[c], at[a])), m = cross(sub(at[b], at[a]), sub(at[d], at[a])); return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0; }; const [a, b, c, d] = v; return crosses(a, b, c, d) ? [a, c, b, d] : crosses(b, c, a, d) ? [a, b, d, c] : v; }
const sub = (a, b) => a.map((v, i) => v - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* least: smallest difference between two colours that are kept; returns the kept colours and which of them stands for each colour */
export function palette(rgb, most = MOST_COLOURS, least = 0) {
  const count = new Map(); for (const c of rgb) if (c >= 0) count.set(c, (count.get(c) || 0) + 1); const all = [...count].sort((a, b) => b[1] - a[1]).map(q => q[0]), split = c => [c >> 16, c >> 8 & 255, c & 255], keep = [], index = new Map();
  /* the most common colours stay, provided they differ enough from those already kept */
  for (let gap = max(least, all.length > most ? 8 : 0); ; gap = gap * 1.5) { keep.length = 0; for (const c of all) { const q = split(c); if (!gap || keep.every(k => dist(split(k), q) > gap)) keep.push(c); if (keep.length > most) break; } if (keep.length <= most) break; }
  const own = new Map(keep.map((c, i) => [c, i])), parts = keep.map(split); for (const c of all) { let i = own.get(c); if (i == null) { const q = split(c); let d = 1e9; parts.forEach((p, j) => { const e = dist(p, q); if (e < d) { d = e; i = j; } }); } index.set(c, i); }
  return { keep, index };
}
