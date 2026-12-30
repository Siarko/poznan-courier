import { textures } from './edits.js';
import { builtOf } from './built-textures.js';
const { PI, cos, sin, min, max, round } = Math;
/* Textures of single surfaces of a building: faces = { 'ring:edge' or 'roof': { texture, u, v, size, rot } }.
   u, v: metres by which the picture is moved along the surface and up; size: 1 = its own size; rot: degrees around the middle. */
export const ROOF_FACE = 'roof', faceOf = (ring, edge) => ring + ':' + edge, WIDE = 26, STOREYS = 8, STOREY = 3.2; // metres a layer drawn by code covers, storeys and windows on it, height of a storey
export const plain = f => !f.u && !f.v && !f.rot && (f.size ?? 1) == 1;
/* metres that one repeat of a texture covers; window: width of one window with its share of the wall, storey: height of one */
export function repeatOf(key, window = WIDE / STOREYS, storey = STOREY) { const t = textures.get(key); if (t) return [t.width, t.width * t.px[1] / t.px[0]]; return builtOf(key)?.use == 'wall' ? [window * STOREYS, storey * STOREYS] : [WIDE, WIDE]; }
/* (metres along the surface, metres up) → coordinates of the texture; L, H: size of the surface */
export function mapper({ u = 0, v = 0, size = 1, rot = 0 }, [w, h], L, H) { const a = rot * PI / 180, c = cos(a), s = sin(a), x0 = L / 2, y0 = H / 2; return (p, q) => { const x = p - u - x0, y = q - v - y0; return [(x * c + y * s + x0) / (w * size), (y * c - x * s + y0) / (h * size)]; }; }
export const windowsIn = L => L > 2.3 ? max(1, round(L / 3.25)) : 0;
/* The plane in which a roof is covered: s = metres along (ux, uz) from (x, z), t = across; L, W: its size.
   ring: x, z, … of the outline; ridge: [x, z, half length, half width, angle] of a pitched roof */
export function roofFrame(ring, ridge) {
  if (ridge) { const [x, z, a, b, r] = ridge, ux = cos(r), uz = sin(r); return { x: x - ux * a + uz * b, z: z - uz * a - ux * b, ux, uz, L: a * 2, W: b * 2 }; }
  const dx = ring[2] - ring[0], dz = ring[3] - ring[1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < ring.length; i += 2) { const p = ring[i] - ring[0], q = ring[i + 1] - ring[1], s = p * ux + q * uz, t = q * ux - p * uz; a = min(a, s); b = max(b, s); c = min(c, t); d = max(d, t); }
  return { x: ring[0] + ux * a - uz * c, z: ring[1] + uz * a + ux * c, ux, uz, L: b - a, W: d - c };
}
export const onRoof = (f, x, z) => { const p = x - f.x, q = z - f.z; return [p * f.ux + q * f.uz, q * f.ux - p * f.uz]; };
/* textures that a changed or added building uses */
export const usesOf = q => { const e = q.set || q; return [e.texture, ...Object.values(e.faces || {}).map(f => f.texture)].filter(Boolean); };
