import fs from 'fs';
import { terrain, sampler, GN } from '../game/city/tile.js';
import { terrainLevels, TOLERANCE } from '../game/city/terrain-mesh.js';
const dir = process.argv[2] || '../game/city/data/', S = GN + 1, L = TOLERANCE.length, sum = Array(L).fill(0), top = Array(L).fill(0), gap = Array(L).fill(0), crack = Array(L).fill(0), mid = Array(L).fill(0), borders = new Map(); let n = 0, ms = 0, slow = 0, bad = 0;
const fail = (...a) => { if (bad++ < 10) console.log('BAD', ...a); };
const areaAndError = (t, idx, h, count) => {
  const at = sampler(h); let area = 0, err = 0, half = 0; for (let e = 0; e < count; e += 3) {
    const [a, b, c] = idx.slice(e, e + 3), A = t.side(a, b, c), X = p => p % S, Z = p => p / S | 0; if (A <= 0) fail('flipped triangle'); area += A;
    for (let z = Math.min(Z(a), Z(b), Z(c)); z <= Math.max(Z(a), Z(b), Z(c)); z += .5) for (let x = Math.min(X(a), X(b), X(c)); x <= Math.max(X(a), X(b), X(c)); x += .5) {
      const u = (x - X(b)) * (Z(c) - Z(b)) - (z - Z(b)) * (X(c) - X(b)), v = (x - X(c)) * (Z(a) - Z(c)) - (z - Z(c)) * (X(a) - X(c)), w = A - u - v; if (u < 0 || v < 0 || w < 0) continue;
      const d = Math.abs(at(x * 5, z * 5) - (h[a] * u + h[b] * v + h[c] * w) / A); if (x % 1 || z % 1) half = Math.max(half, d); else err = Math.max(err, d);
    }
  } return [area, err, half];
};
for (const f of fs.readdirSync(dir).filter(f => /^r\d/.test(f))) for (const D of JSON.parse(fs.readFileSync(dir + f))) {
  const h = await terrain(D), t0 = performance.now(), levels = terrainLevels(h, S), dt = performance.now() - t0; n++; ms += dt; slow = Math.max(slow, dt);
  levels.forEach((l, k) => {
    const t = l, idx = t.index(), [area, err, half] = areaAndError(t, idx, h, l.tri.length); sum[k] += idx.length / 3; top[k] = Math.max(top[k], idx.length / 3); gap[k] = Math.max(gap[k], err); mid[k] = Math.max(mid[k], half);
    if (area != 2 * GN * GN) fail('hole or overlap', D.i, D.j, k, area); if (err > TOLERANCE[k] + 1e-3) fail('error', D.i, D.j, k, err); l.half.forEach((o, e) => { if (o >= 0 && l.half[o] != e) fail('half-edge', D.i, D.j, k); });
    const line = f => { const used = new Set(l.tri), o = []; for (let i = 0, a = 0; i < S; i++) if (i && used.has(f(i))) { for (; a < i; a++) o.push(h[f(i0)] + (h[f(i)] - h[f(i0)]) * (a - i0) / (i - i0)); i0 = i; } else if (!i) i0 = 0; return o; }; let i0 = 0;
    for (const [key, s] of [[`x${D.i},${D.j}`, line(i => i * S)], [`x${D.i + 1},${D.j}`, line(i => i * S + GN)], [`z${D.i},${D.j}`, line(i => i)], [`z${D.i},${D.j + 1}`, line(i => GN * S + i)]]) { const q = key + ':' + k, o = borders.get(q); if (o) crack[k] = Math.max(crack[k], ...o.map((v, i) => Math.abs(v - s[i]))); borders.set(q, s); }
    if (n % 40 == 0) { const pts = [], cx = 7 + n % 80, cz = 30, g = h.slice(); for (let z = cz - 2; z <= cz + 2; z++) for (let x = cx - 2; x <= cx + 2; x++) { pts.push(z * S + x); if (Math.hypot(x - cx, z - cz) < 1.5) g[z * S + x] -= 1; } t.densify(g, pts, TOLERANCE[k]);
      const [area, err] = areaAndError(t, t.index(), g, t.tri.length); if (area != 2 * GN * GN || err > TOLERANCE[k] + 1e-3) fail('crater', D.i, D.j, k, area, err); }
  });
}
console.log(`${bad ? 'FAILED ' + bad : 'ok'}: ${n} tiles, ${(ms / n).toFixed(1)} ms per tile, slowest ${slow.toFixed(0)} ms`);
TOLERANCE.forEach((tol, k) => console.log(`tolerance ${tol} m: ${sum[k] / n | 0} triangles per tile, most ${top[k]}, error at grid points ${gap[k].toFixed(3)} m, between them ${mid[k].toFixed(3)} m, step between tiles ${crack[k].toFixed(3)} m`));
process.exit(bad ? 1 : 0);
