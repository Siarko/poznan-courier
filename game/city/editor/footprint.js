import { middleOf } from '../world.js';
const { abs, hypot, max, min, atan2, cos, sin, round, PI } = Math, cm = v => round(v * 100) / 100, FILLED = .84, WIDEST = 40;

/* Outlines of buildings: rings [x, z, …] in metres, the first one outside and wound so that area() is above zero, courtyards the other way round, as the rows of tiles have them. */
export const area = r => { let s = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; s += r[i] * r[j + 1] - r[j] * r[i + 1]; } return s / 2; };
const turned = r => { const o = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; };
export const wound = (r, hole = false) => area(r) > 0 == !hole ? r : turned(r);
const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
const cross = (a, b, c, d) => side(...a, ...b, ...c) * side(...a, ...b, ...d) < 0 && side(...c, ...d, ...a) * side(...c, ...d, ...b) < 0;
export const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) != (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
const edges = rings => rings.flatMap((r, n) => { const l = []; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; l.push([[r[i], r[i + 1]], [r[j], r[j + 1]], n, i / 2, r.length / 2]); } return l; });
/* what is wrong with an outline, in the words of the editor, or null */
export function faultOf(rings) {
  const l = edges(rings); if (rings.some(r => r.length < 6)) return 'Obrys jest za mały.'; if (l.some(([a, b]) => hypot(a[0] - b[0], a[1] - b[1]) < .2)) return 'Dwa rogi leżą w tym samym miejscu.';
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (cross(l[i][0], l[i][1], l[j][0], l[j][1])) return 'Ściany się przecinają.';
  if (rings.some(r => abs(area(r)) < 4)) return 'Obrys jest za mały.';
  for (const r of rings.slice(1)) if (!inRing(rings[0], r[0], r[1])) return 'Dziedziniec wychodzi poza budynek.'; return null;
}
/* the smallest box around a ring: { x, z, L, W, a: angle of its longer side } and the share of it that is filled */
export function boxOf(r) {
  let best = null; for (const [a, b] of edges([r])) { const t = atan2(b[1] - a[1], b[0] - a[0]), c = cos(t), s = sin(t); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < r.length; i += 2) { const u = r[i] * c + r[i + 1] * s, v = -r[i] * s + r[i + 1] * c; u0 = min(u0, u); u1 = max(u1, u); v0 = min(v0, v); v1 = max(v1, v); } const L = u1 - u0, W = v1 - v0; if (!best || L * W < best.L * best.W - .01) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { x: u * c - v * s, z: u * s + v * c, L, W, a: t }; } }
  if (best.L < best.W) best = { ...best, L: best.W, W: best.L, a: best.a + PI / 2 }; best.filled = abs(area(r)) / (best.L * best.W); return best;
}
/* properties of a building that get it a roof of this kind, or null when its outline is too far from a rectangle; along: angle that the ridge should be close to */
export function roofFor(outline, roof, { along = null, height = null, floors = 1 } = {}) {
  if (roof == 'flat') return { roof, ridge: null, roofHeight: null }; const b = boxOf(outline[0]); if (outline.length > 1 || b.filled < FILLED || b.W > WIDEST) return null; let { L, W, a } = b; if (along != null && abs(cos(a - along)) < .7) { [L, W] = [W, L]; a += PI / 2; }
  return { roof, ridge: [cm(b.x), cm(b.z), cm(L / 2), cm(W / 2), round(atan2(sin(a), cos(a)) * 1e3) / 1e3], roofHeight: height ?? round(min(W * (floors < 4 ? .42 : .3), 7) * 10) / 10 };
}
/* textures of single walls after a wall was split (at the edge) or a corner taken away; ring -1: a whole ring went */
export function facesAfter(faces, change) {
  if (!faces) return null; const next = {}; for (const [k, f] of Object.entries(faces)) { if (!k.includes(':')) { next[k] = f; continue; } const [r, e] = k.split(':').map(Number), put = (r, e) => { next[r + ':' + e] ||= f; };
    if (change.ring != null && r > change.ring && change.gone) put(r - 1, e); else if (r != change.ring) put(r, e); else if (change.gone) continue; else if (change.split != null) { put(r, e > change.split ? e + 1 : e); if (e == change.split) put(r, e + 1); } else if (change.corner != null) { const n = change.of, before = (change.corner + n - 1) % n; if (e != change.corner) put(r, (e > change.corner ? e - 1 : e) % (n - 1)); else if (!faces[r + ':' + before]) put(r, change.corner ? change.corner - 1 : n - 2); } else put(r, e); }
  return Object.keys(next).length ? next : null;
}
/* an outline on the map → the properties of a building that stands turned and scaled as q does */
export function outlineIn(q, rings) {
  const m = middleOf(q), x = q.x ?? m.x, z = q.z ?? m.z, a = (q.rot || 0) * PI / 180, c = cos(a), s = sin(a), size = q.scale ?? 1, outline = rings.map((r, n) => { const o = []; for (let i = 0; i < r.length; i += 2) { const u = r[i] - x, v = r[i + 1] - z; o.push(cm(m.x + (u * c + v * s) / size), cm(m.z + (v * c - u * s) / size)); } return wound(o, n > 0); }), now = middleOf({ outline }), u = (now.x - m.x) * size, v = (now.z - m.z) * size;
  return { outline, x: cm(x + u * c - v * s), z: cm(z + u * s + v * c) };
}
