/* Delaunay refinement of a height grid (Garland & Heckbert): grid points are the only possible vertices,
   so each level of detail is just an index list over the same vertex buffer. */
export const TOLERANCE = [.04, .12, .35, 1];   // metres, finest level first

export class Triangulation {
  constructor(size, tri, half) {
    const n = size - 1, a = 0, b = n, c = n * size, d = c + n;
    this.size = size; this.changed = null; this.tri = tri ? Array.from(tri) : [a, c, b, d, b, c]; this.half = half ? Array.from(half) : [-1, 4, -1, -1, 1, -1];
    this.used = new Uint8Array(size * size); for (const p of this.tri) this.used[p] = 1;
  }
  // > 0 when p lies on the inner side of the edge a → b
  side(a, b, p) { const S = this.size, ax = a % S, az = a / S | 0; return (p % S - ax) * ((b / S | 0) - az) - ((p / S | 0) - az) * (b % S - ax); }
  inCircle(a, b, c, p) {
    const S = this.size, px = p % S, pz = p / S | 0, dx = a % S - px, dz = (a / S | 0) - pz, ex = b % S - px, ez = (b / S | 0) - pz, fx = c % S - px, fz = (c / S | 0) - pz;
    const A = dx * dx + dz * dz, B = ex * ex + ez * ez, C = fx * fx + fz * fz; return dx * (ez * C - B * fz) - dz * (ex * C - B * fx) + A * (ex * fz - ez * fx) < 0;
  }
  put(a, b, c, ab, bc, ca, e = this.tri.length) {
    const { tri, half } = this; tri[e] = a; tri[e + 1] = b; tri[e + 2] = c; half[e] = ab; half[e + 1] = bc; half[e + 2] = ca;
    if (ab >= 0) half[ab] = e; if (bc >= 0) half[bc] = e + 1; if (ca >= 0) half[ca] = e + 2; this.changed?.push(e); return e;
  }
  locate(p, e) {
    const { tri, half } = this; for (let k = 0; k < 3; k++) if (this.side(tri[e + k], tri[e + (k + 1) % 3], p) < 0) { const o = half[e + k]; return this.locate(p, o - o % 3); } return e;
  }
  insert(p, from = 0) {
    const e = this.locate(p, from); this.used[p] = 1; const { tri, half } = this, a = tri[e], b = tri[e + 1], c = tri[e + 2]; if (p == a || p == b || p == c) return;
    for (const [k, u, v] of [[e, a, b], [e + 1, b, c], [e + 2, c, a]]) if (!this.side(u, v, p)) return this.splitEdge(k, p);
    const bc = half[e + 1], ca = half[e + 2], t0 = this.put(a, b, p, half[e], -1, -1, e), t1 = this.put(b, c, p, bc, -1, t0 + 1), t2 = this.put(c, a, p, ca, t0 + 2, t1 + 1);
    this.legalize(t0); this.legalize(t1); this.legalize(t2);
  }
  splitEdge(a, p) {
    const { tri, half } = this, a0 = a - a % 3, al = a0 + (a + 1) % 3, ar = a0 + (a + 2) % 3, q = tri[ar], r = tri[a], l = tri[al], hl = half[al], hr = half[ar], b = half[a];
    if (b < 0) { const t0 = this.put(q, r, p, hr, -1, -1, a0), t1 = this.put(l, q, p, hl, t0 + 2, -1); this.legalize(t0); this.legalize(t1); return; }
    const b0 = b - b % 3, bl = b0 + (b + 2) % 3, br = b0 + (b + 1) % 3, s = tri[bl], gl = half[bl], gr = half[br];
    const t0 = this.put(q, r, p, hr, -1, -1, a0), t1 = this.put(r, s, p, gr, -1, t0 + 1, b0), t2 = this.put(s, l, p, gl, -1, t1 + 1), t3 = this.put(l, q, p, hl, t0 + 2, t2 + 1);
    this.legalize(t0); this.legalize(t1); this.legalize(t2); this.legalize(t3);
  }
  legalize(a) {
    const { tri, half } = this, b = half[a]; if (b < 0) return;
    const a0 = a - a % 3, b0 = b - b % 3, al = a0 + (a + 1) % 3, ar = a0 + (a + 2) % 3, bl = b0 + (b + 2) % 3, br = b0 + (b + 1) % 3, q = tri[ar], r = tri[a], l = tri[al], s = tri[bl];
    if (!this.inCircle(q, r, l, s)) return;
    const hl = half[al], hr = half[ar], gl = half[bl], gr = half[br], t0 = this.put(q, s, l, -1, gl, hl, a0), t1 = this.put(s, q, r, t0, hr, gr, b0); this.legalize(t0 + 1); this.legalize(t1 + 2);
  }
  /* depends on the border heights alone, so neighbouring tiles get the same vertices */
  refineBorder(h, tolerance) {
    const S = this.size, n = S - 1; for (const [o, d] of [[0, 1], [n * S, 1], [0, S], [n, S]]) {
      const split = (i, j) => { let worst = tolerance, at = 0; for (let k = i + 1; k < j; k++) { const e = Math.abs(h[o + k * d] - h[o + i * d] - (h[o + j * d] - h[o + i * d]) * (k - i) / (j - i)); if (e > worst) { worst = e; at = k; } } if (at) { this.insert(o + at * d); split(i, at); split(at, j); } };
      split(0, n);
    }
  }
  worst(h, e, tolerance) {
    const S = this.size, { tri } = this, a = tri[e], b = tri[e + 1], c = tri[e + 2], ax = a % S, bx = b % S, cx = c % S, az = a / S | 0, bz = b / S | 0, cz = c / S | 0, area = this.side(a, b, c);
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz); let max = tolerance, at = -1;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const u = (x - bx) * (cz - bz) - (z - bz) * (cx - bx), v = (x - cx) * (az - cz) - (z - cz) * (ax - cx), w = area - u - v; if (u < 0 || v < 0 || w < 0) continue;
      const p = z * S + x, d = Math.abs(h[p] - (h[a] * u + h[b] * v + h[c] * w) / area); if (d > max) { max = d; at = p; }
    }
    if (at >= 0) return at;
    // halfway points: on a cliff every corner can fit while the slope between them runs the wrong way
    for (let Z = z0; Z <= z1; Z += .5) for (let z = Z | 0, k = Z > z ? 1 : 0, X = x0 + (k ? 0 : .5); X <= x1; X += k ? .5 : 1) {
      const u = (X - bx) * (cz - bz) - (Z - bz) * (cx - bx), v = (X - cx) * (az - cz) - (Z - cz) * (ax - cx), w = area - u - v; if (u < 0 || v < 0 || w < 0) continue;
      const x = X | 0, i = X > x ? 1 : 0, p = z * S + x; if (Math.abs((h[p + i] + h[p + k * S]) / 2 - (h[a] * u + h[b] * v + h[c] * w) / area) <= tolerance) continue;
      for (const q of [p, p + i, p + k * S, p + i + k * S]) if (!this.used[q]) return q;
    }
    return -1;
  }
  settle(h, tolerance) {
    const todo = this.changed; while (todo.length) { const e = todo.pop(), p = this.worst(h, e, tolerance); if (p < 0) continue; if (this.locate(p, e) != e) todo.push(e); this.insert(p, e); } this.changed = null;
  }
  refine(h, tolerance) { this.refineBorder(h, tolerance); this.changed = []; for (let e = 0; e < this.tri.length; e += 3) this.changed.push(e); this.settle(h, tolerance); }
  /* full detail at the given points, after their heights have changed */
  densify(h, points, tolerance) { this.changed = []; for (const p of points) if (!this.used[p]) this.insert(p); this.settle(h, tolerance); }
  /* makes the triangles that reach into the rectangle follow new heights */
  refit(h, [x0, z0, x1, z1], tolerance) {
    const S = this.size, { tri } = this; this.changed = []; for (let e = 0; e < tri.length; e += 3) { const a = tri[e] % S, b = tri[e + 1] % S, c = tri[e + 2] % S; if (Math.max(a, b, c) < x0 || Math.min(a, b, c) > x1) continue; const p = tri[e] / S | 0, q = tri[e + 1] / S | 0, r = tri[e + 2] / S | 0; if (Math.max(p, q, r) >= z0 && Math.min(p, q, r) <= z1) this.changed.push(e); } this.settle(h, tolerance);
  }
  /* triangles plus a skirt; skirt vertices follow the grid in the order top, bottom, left, right */
  index() {
    const S = this.size, n = S - 1, { tri, half } = this, out = tri.slice();
    for (let e = 0; e < tri.length; e += 3) for (let k = 0; k < 3; k++) {
      const a = tri[e + k], b = tri[e + (k + 1) % 3], c = tri[e + (k + 2) % 3], o = half[e + k];
      if (o < 0) { const ax = a % S, bx = b % S, az = a / S | 0, bz = b / S | 0, low = az == bz ? (x => S * S + (az ? S : 0) + x) : null, A = low ? low(ax) : S * S + (ax ? 3 : 2) * S + az, B = low ? low(bx) : S * S + (ax ? 3 : 2) * S + bz; out.push(b, a, B, B, a, A); continue; }
      // a full-detail cell must be cut along the same diagonal as the height lookup in H()
      if (o > e + k && Math.abs(a - b) == S + 1 && Math.abs(a % S - b % S) == 1 && this.side(a, b, c) == 1) { const f = o - o % 3, d = tri[f + (o + 2) % 3]; if (this.side(b, a, d) == 1 && a + b == c + d) out.splice(e, 3, c, a, d), out.splice(f, 3, d, b, c); }
    }
    return out;
  }
}

export function terrainLevels(h, size) {
  const t = new Triangulation(size), out = []; for (const tolerance of [...TOLERANCE].reverse()) { t.refine(h, tolerance); out.unshift(new Triangulation(size, t.tri, t.half)); } return out;
}
/* one index buffer for all levels; ranges holds [start, count] of each */
export function levelIndex(levels) {
  const lists = levels.map(t => t.index()), index = new (levels[0].size > 255 ? Uint32Array : Uint16Array)(lists.reduce((n, l) => n + l.length, 0)), ranges = []; let at = 0;
  for (const l of lists) { index.set(l, at); ranges.push([at, l.length]); at += l.length; } return { index, ranges };
}
