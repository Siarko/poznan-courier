/* A small picture of a voxel model seen from the south-east, drawn without the graphics card.
   v: as returned by Vol.finish() in landmarks.js, with a palette of linear colours; returns RGBA pixels */
const { min, max, hypot, floor } = Math;
export function drawThumb(v, w, h) {
  const { N, cells, pal } = v, D = [-.62, -.5, -.6].map(q => q / hypot(.62, .5, .6)), side = [-D[2], 0, D[0]].map(q => q / hypot(D[0], D[2])), up = [side[1] * D[2] - side[2] * D[1], side[2] * D[0] - side[0] * D[2], side[0] * D[1] - side[1] * D[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let i = 0; i < 8; i++) { const p = [i & 1 ? N[0] : 0, i & 2 ? N[1] : 0, i & 4 ? N[2] : 0], a = dot(p, side), b = dot(p, up); a0 = min(a0, a); a1 = max(a1, a); b0 = min(b0, b); b1 = max(b1, b); }
  const px = max((a1 - a0) / w, (b1 - b0) / h), am = (a0 + a1) / 2, bm = (b0 + b1) / 2, back = -dot(N.map(q => q / 2), D) + hypot(...N), out = new Uint8ClampedArray(w * h * 4), light = [.74, 1, .88];
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const a = am + (x + .5 - w / 2) * px, b = bm + (h / 2 - y - .5) * px, p = [0, 1, 2].map(i => side[i] * a + up[i] * b - D[i] * back); let t0 = 0, t1 = 1e9, face = 1;
    for (let i = 0; i < 3; i++) { const near = (N[i] - p[i]) / D[i], far = -p[i] / D[i]; if (near > t0) { t0 = near; face = i; } t1 = min(t1, far); } if (t0 >= t1) continue;
    const at = [0, 1, 2].map(i => min(N[i] - 1, max(0, floor(p[i] + D[i] * (t0 + 1e-4))))), next = at.map((q, i) => (q - p[i]) / D[i]), step = D.map(q => -1 / q);
    for (;;) { const c = cells[(at[2] * N[1] + at[1]) * N[0] + at[0]]; if (c) { for (let i = 0; i < 3; i++) out[o + i] = 255 * (pal[c][i] * light[face]) ** .4545; out[o + 3] = 255; break; } face = next[0] < next[1] ? next[0] < next[2] ? 0 : 2 : next[1] < next[2] ? 1 : 2; if (--at[face] < 0) break; next[face] += step[face]; }
  }
  return out;
}
