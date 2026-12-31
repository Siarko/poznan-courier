import { CH, meshChunk, lin } from './landmarks.js';
import { palette } from './bbmodel.js';
const { floor, ceil, round, min, max, abs, hypot } = Math, FIRST = 4 /* numbers below belong to the inside, see Vol in landmarks.js */, WINDOW = 4, INSIDE = ['#000000', '#1f1d1c', '#8a857c', '#a99c8a'], REACH = 48;
export const MOST_VOXELS = 48e6, KIND = { smooth: 0, ashlar: 1, brick: 2, tile: 3, window: WINDOW, glow: 5, copper: 6 };
const linear = v => (v / 255) ** 2.2, seen = v => round(255 * min(1, v) ** (1 / 2.2)), toHex = c => '#' + c.toString(16).padStart(6, '0');
/* of the colours that landmarks.js computes from these codes */
export const hexOf = c => '#' + [...c].map(v => round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');

/* Voxels being edited. Places are counted from the origin of the model: a voxel x, y, z covers x to x + 1 edges, so they stay valid when the grid grows.
   shape: as in `shapes` of edits.js. In `hex`, `pal` and `kinds` a colour has the number used in the cells. */
export class Voxels {
  constructor({ S, lo, N, pal, cells, glass = [], kinds = [] }) {
    Object.assign(this, { S, lo: [...lo], N: [...N], cells: cells.slice(), hex: [...INSIDE, ...pal], count: new Uint32Array(256), dirty: new Set(), past: [], future: [], stroke: null, version: 0 });
    this.kinds = this.hex.map((_, i) => i < FIRST ? 0 : kinds[i - FIRST] ?? (glass.includes(i - FIRST) ? WINDOW : 0)); this.pal = this.hex.map(lin); for (const c of this.cells) this.count[c]++; this.origin = [0, 0, 0] /* chunks added in front of the first one */; this.touchAll();
    this.middle = [0, 1, 2].map(i => 2 * lo[i] + N[i] - 1); this.settle();
  }
  /* what is painted with the colours of the inside gets colours of its own where it can be seen */
  settle() { const { cells, N } = this, own = [0]; for (let z = 0, i = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++, i++) { const c = cells[i]; if (c && c < FIRST && this.open(i, x, y, z)) { own[c] ||= this.colour(INSIDE[c]); this.count[c]--; this.count[own[c]]++; cells[i] = own[c]; } } }
  open(i, x, y, z) { const { cells: c, N: [X, Y, Z] } = this; return x == 0 || x == X - 1 || y == Y - 1 || z == 0 || z == Z - 1 || !c[i - 1] || !c[i + 1] || !c[i + X] || y > 0 && !c[i - X] || !c[i - X * Y] || !c[i + X * Y]; }
  at(x, y, z) { const { lo, N } = this; x -= lo[0]; y -= lo[1]; z -= lo[2]; return x < 0 || y < 0 || z < 0 || x >= N[0] || y >= N[1] || z >= N[2] ? -1 : (z * N[1] + y) * N[0] + x; }
  get(x, y, z) { const i = this.at(x, y, z); return i < 0 ? 0 : this.cells[i]; }
  /* what was there when the stroke began, so that a brush does not climb on its own voxels or drill through */
  before(x, y, z) { const i = this.at(x, y, z); return i < 0 ? 0 : this.stroke?.was.get(i) ?? this.cells[i]; }

  /* ---- colours ---- */
  /* number of a colour; null when there is no room for another and none is close */
  colour(hex, kind = 0) {
    let i = this.hex.findIndex((h, i) => i >= FIRST && h == hex && this.kinds[i] == kind); if (i >= 0) return i; if (this.hex.length < 256) { this.hex.push(hex); this.kinds.push(kind); this.pal.push(lin(hex)); return this.hex.length - 1; }
    const c = lin(hex); let near = 1e9; i = FIRST; for (let k = FIRST; k < 256; k++) { const p = this.pal[k], d = hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) + (this.kinds[k] == kind ? 0 : 4); if (d < near) { near = d; i = k; } } this.full = true; return i;
  }
  /* colours in use, the most common first: [number, …] */
  used() { return this.hex.map((_, i) => i).filter(i => i >= FIRST && this.count[i]).sort((a, b) => this.count[b] - this.count[a]); }
  recolour(id, hex, kind = this.kinds[id]) { if (this.hex[id] == hex && this.kinds[id] == kind) return; this.push({ id, was: [this.hex[id], this.kinds[id]], now: [hex, kind] }); this.dye(id, hex, kind); }
  dye(id, hex, kind) { this.hex[id] = hex; this.kinds[id] = kind; this.pal[id] = lin(hex); this.touchAll(); this.version++; }

  /* ---- chunks to draw again: keys are counted from the first chunk the model had ---- */
  touchAll() { const { N, origin: o } = this; for (let z = 0; z * CH < N[2]; z++) for (let y = 0; y * CH < N[1]; y++) for (let x = 0; x * CH < N[0]; x++) this.dirty.add([x - o[0], y - o[1], z - o[2]].join()); }
  touch(x, y, z) {
    const o = this.origin, p = [x - this.lo[0], y - this.lo[1], z - this.lo[2]], c = p.map((v, i) => floor(v / CH) - o[i]); this.dirty.add(c.join()); for (let i = 0; i < 3; i++) { const r = p[i] % CH, s = r == 0 ? -1 : r == CH - 1 ? 1 : 0; if (s) { c[i] += s; this.dirty.add(c.join()); c[i] -= s; } }
  }
  mesh(key) { const c = key.split(',').map((v, i) => +v + this.origin[i]); return c.some((v, i) => v < 0 || v * CH >= this.N[i]) ? null : meshChunk({ ...this, ty: this.kinds }, ...c); }

  /* ---- changes ---- */
  /* makes room for the box a to b; false when the model would become too large */
  grow(a, b) {
    const { lo, N } = this, before = [0, 1, 2].map(i => max(0, ceil((lo[i] - a[i]) / CH))), M = N.map((n, i) => max(n + before[i] * CH, b[i] >= lo[i] + n ? b[i] - lo[i] + 1 + before[i] * CH + 16 : 0)); if (M.every((m, i) => m == N[i])) return true; if (M[0] * M[1] * M[2] > MOST_VOXELS) return false;
    const old = this.cells, cells = new Uint8Array(M[0] * M[1] * M[2]), d = before.map(v => v * CH), move = i => { const x = i % N[0], y = (i / N[0] | 0) % N[1], z = i / (N[0] * N[1]) | 0; return ((z + d[2]) * M[1] + y + d[1]) * M[0] + x + d[0]; }; for (let z = 0, i = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++, i += N[0]) cells.set(old.subarray(i, i + N[0]), ((z + d[2]) * M[1] + y + d[1]) * M[0] + d[0]);
    this.count[0] += cells.length - old.length; if (this.stroke) this.stroke.was = new Map([...this.stroke.was].map(([i, v]) => [move(i), v])); this.cells = cells; this.N = M; this.lo = lo.map((v, i) => v - d[i]); this.origin = this.origin.map((v, i) => v + before[i]); if (before[1]) this.touchAll(); return true;
  }
  /* skin: number of the colour for the inside that comes to light */
  begin(op, skin = null) { this.stroke = { op, skin, was: new Map() }; }
  write(i, x, y, z, v) { const { was } = this.stroke, old = this.cells[i]; if (old == v) return; if (!was.has(i)) was.set(i, old); this.cells[i] = v; this.count[old]--; this.count[v]++; this.touch(x, y, z); }
  /* cells: [[x, y, z], …]; ink(x, y, z): number of the colour. Returns false when there is no room. */
  dab(cells, ink) {
    const { op } = this.stroke; if (op == 'add' && cells.length) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const c of cells) for (let i = 0; i < 3; i++) { a[i] = min(a[i], c[i]); b[i] = max(b[i], c[i]); } if (!this.grow(a, b)) return false; }
    if (op == 'add') for (const [x, y, z] of cells) { const i = this.at(x, y, z); if (!this.cells[i]) this.write(i, x, y, z, ink(x, y, z)); }
    if (op == 'paint') for (const [x, y, z] of cells) { const i = this.at(x, y, z); if (i >= 0 && this.cells[i] && this.open(i, x - this.lo[0], y - this.lo[1], z - this.lo[2])) this.write(i, x, y, z, ink(x, y, z)); }
    if (op == 'remove') { const out = []; for (const c of cells) { const i = this.at(...c); if (i >= 0 && this.cells[i]) { this.write(i, ...c, 0); out.push(c); } } for (const [x, y, z] of out) for (const [a, b, c] of AROUND) { const i = this.at(x + a, y + b, z + c); if (i >= 0 && this.cells[i] && this.cells[i] < FIRST) this.write(i, x + a, y + b, z + c, this.stroke.skin ??= this.colour(INSIDE[3])); } }
    this.version++; return true;
  }
  /* returns how many voxels have changed */
  end() { const { was } = this.stroke; this.stroke = null; for (const [i, v] of was) if (this.cells[i] == v) was.delete(i); if (!was.size) return 0; const at = Int32Array.from(was.keys()); this.push({ lo: this.lo, N: this.N, at, was: Uint8Array.from(was.values()), now: Uint8Array.from(at, i => this.cells[i]) }); return at.length; }
  push(step) { this.past.push(step); this.future.length = 0; }
  replay(step, side) {
    if (step.id) return this.dye(step.id, ...step[side]); const { lo, N, at } = step, v = step[side]; for (let k = 0; k < at.length; k++) { const i = at[k], x = i % N[0] + lo[0], y = (i / N[0] | 0) % N[1] + lo[1], z = (i / (N[0] * N[1]) | 0) + lo[2], j = this.at(x, y, z); this.count[this.cells[j]]--; this.count[v[k]]++; this.cells[j] = v[k]; this.touch(x, y, z); } this.version++;
  }
  undo() { const s = this.past.pop(); if (s) { this.replay(s, 'was'); this.future.push(s); } return !!s; }
  redo() { const s = this.future.pop(); if (s) { this.replay(s, 'now'); this.past.push(s); } return !!s; }

  /* ---- pointing ---- */
  /* o, d: a ray in edges of a voxel from the origin of the model. Returns { at, axis, side: 1 or -1, t } of the first voxel, or of the ground beside the model when `ground` is set. */
  cast(o, d, ground = false) {
    const { lo, N } = this; let t0 = 0, t1 = 1e9, axis = 1; for (let i = 0; i < 3; i++) { if (abs(d[i]) < 1e-12) { if (o[i] < lo[i] || o[i] >= lo[i] + N[i]) t1 = -1; continue; } const a = (lo[i] - o[i]) / d[i], b = (lo[i] + N[i] - o[i]) / d[i]; if (min(a, b) > t0) { t0 = min(a, b); axis = i; } t1 = min(t1, max(a, b)); }
    if (t0 < t1) {
      const c = [0, 1, 2].map(i => min(lo[i] + N[i] - 1, max(lo[i], floor(o[i] + d[i] * (t0 + 1e-6))))), step = d.map(v => v > 0 ? 1 : -1), each = d.map(v => abs(1 / v)), next = d.map((v, i) => abs(v) < 1e-12 ? 1e9 : (c[i] + (v > 0 ? 1 : 0) - o[i]) / v); let t = t0;
      while (t < t1) { if (this.before(...c)) return { at: c, axis, side: -step[axis], t }; axis = next[0] < next[1] ? next[0] < next[2] ? 0 : 2 : next[1] < next[2] ? 1 : 2; t = next[axis]; next[axis] += each[axis]; c[axis] += step[axis]; if (c[axis] < lo[axis] || c[axis] >= lo[axis] + N[axis]) break; }
    }
    if (!ground || d[1] > -.02) return null; const t = -o[1] / d[1], c = [0, -1, 2].map((i, k) => k == 1 ? -1 : floor(o[i] + d[i] * t)); return t > 0 && [0, 2].every(i => c[i] > lo[i] - REACH && c[i] < lo[i] + N[i] + REACH) ? { at: c, axis: 1, side: 1, t, ground: true } : null;
  }
  /* the voxels of a brush put at a hit; form: cube | ball, size: in voxels */
  brush({ at, axis, side }, op, form, size) {
    const l = [], n = size, h = floor((n - 1) / 2), from = at.map(v => v - h); if (form == 'cube') { if (op == 'add') from[axis] = side > 0 ? at[axis] + 1 : at[axis] - n; else if (op == 'remove') from[axis] = side > 0 ? at[axis] - n + 1 : at[axis]; }
    const m = at.map((v, i) => v + (n % 2 ? .5 : 1) + (i == axis && op == 'add' ? side * .5 : 0)), r = n / 2; for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const p = [from[0] + x, from[1] + y, from[2] + z]; if (form == 'ball' && n > 1) { if (hypot(p[0] + .5 - m[0], p[1] + .5 - m[1], p[2] + .5 - m[2]) > r) continue; } l.push(p); }
    if (form == 'ball' && n == 1 && op == 'add') l[0][axis] += side; return l;
  }
  /* depth layers under or over the voxels of a face */
  layers(list, { axis, side }, op, depth) { if (op == 'paint') return list; const out = [], s = op == 'add' ? side : -side; for (const p of list) for (let k = 0; k < depth; k++) { const q = [...p]; q[axis] += s * (k + (op == 'add' ? 1 : 0)); out.push(q); } return out; }
  rectangle({ at, axis }, to) { const l = [], [u, v] = [0, 1, 2].filter(i => i != axis); for (let a = min(at[u], to[u]); a <= max(at[u], to[u]); a++) for (let b = min(at[v], to[v]); b <= max(at[v], to[v]); b++) { const p = [...at]; p[u] = a; p[v] = b; l.push(p); } return l; }
  /* the flat face around a hit; alike: only where it has the same colour */
  face({ at, axis, side }, alike, most = 4e5) {
    const [u, v] = [0, 1, 2].filter(i => i != axis), first = this.get(...at), out = [], seen = new Set(), todo = [at], shown = p => { const q = [...p]; q[axis] += side; const c = this.get(...p); return c && (!alike || c == first) && !this.get(...q); }; if (!first) return out; seen.add(this.at(...at));
    while (todo.length && out.length < most) { const p = todo.pop(); out.push(p); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = [...p]; q[u] += a; q[v] += b; const i = this.at(...q); if (i >= 0 && !seen.has(i) && shown(q)) { seen.add(i); todo.push(q); } } } return out;
  }
  /* sides: axes on whose both sides of the middle of the model the same is done */
  mirrored(list, sides) { for (const i of sides) list = [...list, ...list.map(p => { const q = [...p]; q[i] = this.middle[i] - q[i]; return q; })]; return list; }
  /* those that an operation would change */
  affected(list, op) { const seen = new Set(); return list.filter(p => { const k = p.join(); if (seen.has(k)) return false; seen.add(k); const i = this.at(...p), c = i < 0 ? 0 : this.cells[i]; return op == 'add' ? !c : c && (op == 'remove' || this.open(i, p[0] - this.lo[0], p[1] - this.lo[1], p[2] - this.lo[2])); }); }

  /* The shape without empty margins (one layer stays at the sides and on top, so that the faces there are drawn) and without unused colours; null when nothing is left. */
  shape() {
    const { cells, N, lo, S } = this, a = [1e9, 1e9, 1e9], b = [-1, -1, -1]; for (let z = 0, i = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++, i++) if (cells[i]) { if (x < a[0]) a[0] = x; if (x > b[0]) b[0] = x; if (y < a[1]) a[1] = y; if (y > b[1]) b[1] = y; if (z < a[2]) a[2] = z; if (z > b[2]) b[2] = z; } if (b[0] < 0) return null;
    const M = [b[0] - a[0] + 3, b[1] - a[1] + 2, b[2] - a[2] + 3], from = [a[0] - 1, a[1], a[2] - 1], ids = this.hex.map((_, i) => i).filter(i => i >= FIRST && this.count[i]), to = new Uint8Array(256); for (let i = 1; i < FIRST; i++) to[i] = i; ids.forEach((c, i) => { to[c] = FIRST + i; }); const out = new Uint8Array(M[0] * M[1] * M[2]);
    for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0], i = (z * N[1] + y) * N[0] + x, j = ((z - from[2]) * M[1] + y - from[1]) * M[0] + 1; x <= b[0]; x++, i++, j++) out[j] = to[cells[i]];
    const kinds = ids.map(i => this.kinds[i]); return { S, lo: from.map((v, i) => v + lo[i]), N: M, pal: ids.map(i => this.hex[i]), cells: out, ...(kinds.some(Boolean) && { kinds }) };
  }
}
const AROUND = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/* outer sides of a set of voxels as triangles, in edges of a voxel */
export function hull(list) {
  const key = (x, y, z) => ((z + 4096) * 8192 + y + 4096) * 8192 + x + 4096, set = new Set(list.map(p => key(...p))), pos = []; for (const p of list) for (const n of AROUND) { if (set.has(key(p[0] + n[0], p[1] + n[1], p[2] + n[2]))) continue; const d = n.findIndex(Boolean), s = n[d], u = (d + 1) % 3, v = (d + 2) % 3, c = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]; for (const [a, b] of s > 0 ? c : c.map(q => [q[1], q[0]])) { const q = [...p]; if (s > 0) q[d]++; q[u] += a; q[v] += b; pos.push(...q); } } return new Float32Array(pos);
}
/* A texture in the size of voxels. pixels: { size, data, glass } with the first row at the bottom, covering w by h metres; tint: '#rrggbb' it is multiplied by, or null.
   Returns the function (metres along, metres up) → [colour, kind] */
export function weave({ size, data, glass }, w, h, S, tint = null, most = 24) {
  const W = max(1, min(size, round(w / S))), H = max(1, min(size, round(h / S))), rgb = new Int32Array(W * H), panes = new Uint8Array(W * H), k = tint ? [1, 3, 5].map(i => linear(parseInt(tint.slice(i, i + 2), 16))) : [1, 1, 1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = [0, 0, 0], x0 = floor(x * size / W), x1 = max(x0 + 1, floor((x + 1) * size / W)), y0 = floor(y * size / H), y1 = max(y0 + 1, floor((y + 1) * size / H)); let g = 0; for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) { const i = b * size + a; for (let c = 0; c < 3; c++) s[c] += linear(data[i * 4 + c]) * k[c]; if (glass?.[i]) g++; } const n = (x1 - x0) * (y1 - y0), [r, q, p] = s.map(v => seen(v / n)); rgb[y * W + x] = r << 16 | q << 8 | p; panes[y * W + x] = g * 2 > n ? 1 : 0; }
  const { keep, index } = palette(rgb, most, 6), wrap = (v, n) => (floor(v) % n + n) % n; return (s, t) => { const i = wrap(t / h * H, H) * W + wrap(s / w * W, W); return [toHex(keep[index.get(rgb[i])]), panes[i] ? WINDOW : 0]; };
}
