/* Outlines read from a grid of distances, where what is inside is below zero. No three.js. */
const { hypot, min, max, floor } = Math;
export const areaOf = l => { let s = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += l[j][0] * l[i][1] - l[i][0] * l[j][1]; return s / 2; };
const toLine = (l, x, z) => { let d = 1e9; for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], dx = l[i][0] - a, dz = l[i][1] - b, t = min(1, max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))); d = min(d, hypot(x - a - dx * t, z - b - dz * t)); } return d; };
/* fewer points, none of those left out farther than e from the line */
export const thin = (l, e) => { if (l.length < 3) return l; let k = 0, d = e; for (let i = 1; i < l.length - 1; i++) { const v = toLine([l[0], l.at(-1)], ...l[i]); if (v > d) { d = v; k = i; } } return k ? [...thin(l.slice(0, k + 1), e).slice(0, -1), ...thin(l.slice(k), e)] : [l[0], l.at(-1)]; };
/* closed lines along which the field is zero, in cells */
export function contours(F, W, H) {
  const next = new Map(), cut = (c, d) => { const a = F[c], b = F[d]; return a / (a - b); }, out = [];
  for (let k = 0; k + 1 < H; k++) for (let i = 0; i + 1 < W; i++) { const c = k * W + i, a = F[c] < 0, b = F[c + 1] < 0, d = F[c + W + 1] < 0, e = F[c + W] < 0, n = a + b + d + e; if (!n || n == 4) continue; /* edges: top, right, bottom, left; each used once as a start, with the area on one side */
    const E = [c * 2, (c + 1) * 2 + 1, (c + W) * 2, c * 2 + 1], s = [a, b, d, e], starts = [], ends = []; for (let j = 0; j < 4; j++) if (s[j] != s[(j + 1) % 4]) (s[j] ? starts : ends).push(j); if (starts.length == 1) next.set(E[starts[0]], E[ends[0]]); else { const mid = F[c] + F[c + 1] + F[c + W] + F[c + W + 1] < 0; for (const j of starts) next.set(E[j], E[(j + (mid ? 1 : 3)) % 4]); } }
  const at = e => { const c = e >> 1, i = c % W, k = floor(c / W); return e & 1 ? [i, k + cut(c, c + W)] : [i + cut(c, c + 1), k]; };
  while (next.size) { const [first] = next.keys(), l = []; let e = first; while (next.has(e)) { const n = next.get(e); next.delete(e); l.push(at(e)); e = n; } if (l.length > 3) out.push(l); } return out;
}
