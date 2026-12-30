/* A voxel model of the atlas as flat rectangles, to be built into another mesh. No three.js here. */
const { min, max, ceil, round } = Math;
const ready = new WeakMap();
/* the filled part of a model, turned by quarters clockwise seen from above: { N, S, cells, pal, low: height of its bottom in metres } */
export function turned(shape, turn = 0) {
  const known = ready.get(shape.cells) || ready.set(shape.cells, new Map()).get(shape.cells), id = turn + '/' + shape.S + '/' + shape.lo[1]; if (known.has(id)) return known.get(id);
  const { N: [X, Y, Z], cells } = shape, a = [X, Y, Z], b = [-1, -1, -1]; for (let z = 0, i = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++, i++) if (cells[i]) { a[0] = min(a[0], x); a[1] = min(a[1], y); a[2] = min(a[2], z); b[0] = max(b[0], x); b[1] = max(b[1], y); b[2] = max(b[2], z); }
  const n = a.map((v, i) => max(0, b[i] - v + 1)), N = turn & 1 ? [n[2], n[1], n[0]] : n, out = new Uint8Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) { const c = cells[((z + a[2]) * Y + y + a[1]) * X + x + a[0]]; if (!c) continue; const [u, w] = [[x, z], [n[2] - 1 - z, x], [n[0] - 1 - x, n[2] - 1 - z], [z, n[0] - 1 - x]][turn]; out[(w * N[1] + y) * N[0] + u] = c; }
  const made = { N, S: shape.S, cells: out, pal: shape.pal, low: (shape.lo[1] + a[1]) * shape.S }; known.set(id, made); return made;
}
/* keep(x, y): does this row of voxels stay, x and y of its middle in voxels from the corner.
   quads: [axis, side -1 or 1, place on the axis, from and to on the next two axes, colour as in the palette]; boxes: [x0, x1, y0, y1, z0, z1] that fill about the same place; all in voxels */
export function meshOf({ N, S, cells, pal }, keep = null, scale = 1) {
  const [X, Y, Z] = N, c = keep ? cells.slice() : cells, quads = [], boxes = []; if (keep) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) if (!keep(x + .5, y + .5)) for (let z = 0; z < Z; z++) c[(z * Y + y) * X + x] = 0;
  const step = [1, X, X * Y];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3, U = N[u], W = N[v], mask = new Uint8Array(U * W); for (const side of [-1, 1]) for (let at = 0; at < N[d]; at++) {
      let any = false; const edge = side < 0 ? at == 0 : at == N[d] - 1; for (let j = 0; j < W; j++) for (let i = 0; i < U; i++) { const p = at * step[d] + i * step[u] + j * step[v], q = c[p] && (edge || !c[p + side * step[d]]) ? c[p] : 0; mask[j * U + i] = q; any ||= q; } if (!any) continue;
      for (let j = 0; j < W; j++) for (let i = 0; i < U;) { const q = mask[j * U + i]; if (!q) { i++; continue; } let w = 1, h = 1; while (i + w < U && mask[j * U + i + w] == q) w++; grow: while (j + h < W) { for (let k = 0; k < w; k++) if (mask[(j + h) * U + i + k] != q) break grow; h++; } for (let a = 0; a < h; a++) mask.fill(0, (j + a) * U + i, (j + a) * U + i + w); quads.push([d, side, at + (side > 0 ? 1 : 0), i, i + w, j, j + h, pal[q - 4]]); i += w; }
    }
  }
  /* solids of about half a metre: a cell counts when half of its front is filled */
  const g = max(1, round(.5 / S / scale)), A = ceil(X / g), B = ceil(Y / g); let last = [];
  for (let a = 0; a < A; a++) {
    const runs = []; for (let b = 0; b < B; b++) {
      let full = 0, all = 0, z0 = Z, z1 = 0; for (let x = a * g; x < min(X, a * g + g); x++) for (let y = b * g; y < min(Y, b * g + g); y++) { all++; let hit = false; for (let z = 0; z < Z; z++) if (c[(z * Y + y) * X + x]) { hit = true; z0 = min(z0, z); z1 = max(z1, z + 1); } full += hit; }
      if (full * 2 < all) continue; const r = runs.at(-1); if (r && r[3] == b * g && r[4] == z0 && r[5] == z1) r[3] = min(Y, b * g + g); else runs.push([a * g, min(X, a * g + g), b * g, min(Y, b * g + g), z0, z1]);
    }
    const next = []; for (const r of runs) { const m = last.find(q => q[1] == r[0] && q.slice(2).join() == r.slice(2).join()); if (m) { m[1] = r[1]; next.push(m); } else { boxes.push(r); next.push(r); } } last = next;
  }
  return { quads, boxes };
}
