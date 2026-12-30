import { settle, tileOf } from '../world.js';
import { inside } from '../edits.js';
import { matrixOf, put, tilted } from '../pose.js';
const { cos, sin, PI, min, max } = Math;

/* outline of the box of a tilted model seen from above */
function shadowOf(o, l) {
  const m = matrixOf(o), p = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const [x, , z] = put(m, ...[0, 1, 2].map(k => (l.lo[k] + (i >> k & 1 ? l.N[k] - 1 : 1)) * l.V)); return [o.x + x, o.z + z]; }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = q => { const h = []; for (const c of q) { while (h.length > 1) { const [a, b] = h.slice(-2); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break; h.pop(); } h.push(c); } return h.slice(0, -1); }; return [...half(p), ...half([...p].reverse())].flat();
}
/* the ground plan of an object as rings, metres */
function planOf(o, city) {
  if (o.kind == 'building') return settle(o.q).outline; const l = o.k && city.lm.L[o.k]; if (!l?.ready) return null; if (tilted(o)) return [shadowOf(o, l)]; const a = o.rot * PI / 180, c = cos(a), s = sin(a), [x0, z0] = [l.lo[0] + 1, l.lo[2] + 1].map(v => v * l.V), x1 = x0 + (l.N[0] - 2) * l.V, z1 = z0 + (l.N[2] - 2) * l.V;
  return [[x0, z0, x1, z0, x1, z1, x0, z1].map((v, i, r) => i & 1 ? o.z + r[i - 1] * s + v * c : o.x + v * c - r[i + 1] * s)];
}
const boundsOf = r => { const b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 2) { b[0] = min(b[0], r[i]); b[1] = min(b[1], r[i + 1]); b[2] = max(b[2], r[i]); b[3] = max(b[3], r[i + 1]); } return b; };
const crosses = (a, b) => { for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) for (let k = 0, l = b.length - 2; k < b.length; l = k, k += 2) { const side = (p, q, r, s, x, z) => (r - p) * (z - q) - (s - q) * (x - p), A = [a[j], a[j + 1], a[i], a[i + 1]], B = [b[l], b[l + 1], b[k], b[k + 1]]; if (side(...A, B[0], B[1]) * side(...A, B[2], B[3]) < -1e-3 && side(...B, A[0], A[1]) * side(...B, A[2], A[3]) < -1e-3) return true; } return false; };
/* objects of the map that stand in the way of this one: buildings whose walls it crosses, small things and fences inside it */
export function inTheWay(o, { city, objects }) {
  const plan = planOf(o, city); if (!plan) return []; const b = boundsOf(plan[0]), keys = new Set(); for (const x of [b[0] - 60, (b[0] + b[2]) / 2, b[2] + 60]) for (const z of [b[1] - 60, (b[1] + b[3]) / 2, b[3] + 60]) keys.add(tileOf({ x, z }));
  const found = []; for (const key of keys) for (const q of objects.list(key) || []) {
    if (q.id == o.id || !objects.shown(q)) continue; if (q.kind == 'building') { const r = settle(q.q).outline, c = boundsOf(r[0]); if (c[0] > b[2] || c[2] < b[0] || c[1] > b[3] || c[3] < b[1]) continue; if (o.kind == 'building' && Math.abs(c[0] - b[0]) + Math.abs(c[3] - b[3]) < .1) continue; if (crosses(plan[0], r[0]) || inside(plan, r[0][0], r[0][1]) || inside(r, plan[0][0], plan[0][1])) found.push(q); }
    else if (q.kind == 'fence') { const l = settle(q.q).line; for (let i = 0; i < l.length; i += 2) if (inside(plan, l[i], l[i + 1])) { found.push(q); break; } } else if (inside(plan, q.x, q.z)) found.push(q);
  } return found;
}
