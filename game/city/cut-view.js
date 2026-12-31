import * as THREE from 'three';
import { CELL, WALLS, SIDE, masks, gates, doors, tileKey, cutAt, gateAt, spanOf, depthAt, inside } from './edits.js';
import { T, R, GN, sampler } from './tile.js';
/* a tile also needs the cut-outs around it, because its buildings and bridges reach beyond its edge */
const MARGIN = 100, EDGE = MARGIN / CELL, WIDE = SIDE + 2 * EDGE, LOWEST = .3, UV = 1 / 26, PLAIN = 5;
const lin = h => [1, 3, 5].map(i => 255 * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), EARTH = lin('#7d6248'), FLOOR = lin('#6f5c46');

/* p: position in metres from the corner of the tile, y: height; the second channel limits a hole in the ground to what is lower, in half metres */
export const CUT_GLSL = `uniform sampler2D cutMap;
float cutValue(vec2 p){vec2 q=(p+${MARGIN}.)*${(1 / (T + 2 * MARGIN)).toFixed(9)};return q.x<0.||q.y<0.||q.x>1.||q.y>1.?0.:floor(texture2D(cutMap,q).r*255.+.5);}
bool dugAway(vec2 p,float y){if(cutValue(p)<3.5)return false;float top=floor(texture2D(cutMap,(p+${MARGIN}.)*${(1 / (T + 2 * MARGIN)).toFixed(9)}).g*255.+.5);return top<.5||y<top*.5;}
`;
/* also what lies between the two heights of a gate; p: position in the tile */
export const GATE_GLSL = CUT_GLSL + `uniform sampler2D gateMap;
bool cutAway(vec3 p){if(mod(cutValue(p.xz),2.)>.5)return true;vec2 v=texture2D(gateMap,(p.xz+${MARGIN}.)*${(1 / (T + 2 * MARGIN)).toFixed(9)}).rg*255.;return v.g>.5&&(v.r<.5||p.y>v.r*.5)&&(v.g>254.5||p.y<v.g*.5);}
`;
const NO_GATES = new THREE.DataTexture(new Uint8Array(4), 1, 1); NO_GATES.needsUpdate = true;
export function cutTexture() { const t = new THREE.DataTexture(new Uint8Array(WIDE * WIDE * 2), WIDE, WIDE, THREE.RGFormat); t.unpackAlignment = 1; return t; }
export function cutDepthMaterial(cutMap, gateMap) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customProgramCacheKey = () => 'cut depth';
  m.onBeforeCompile = s => { s.uniforms.cutMap = cutMap; s.uniforms.gateMap = gateMap; s.vertexShader = 'varying vec3 vCut;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut=position;'); s.fragmentShader = 'varying vec3 vCut;\n' + GATE_GLSL + s.fragmentShader.replace('void main() {', 'void main() {\nif(cutAway(vCut))discard;'); }; return m;
}

export const touched = (i, j) => reached(masks, i, j) || reached(gates, i, j) || reached(doors, i, j);
function reached(masks, i, j) {
  if (!masks.size) return false; if (masks.has(tileKey(i, j))) return true; const x0 = i * T - R - MARGIN, z0 = j * T - R - MARGIN;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const m = masks.get(tileKey(i + a, j + b)); if (!m) continue; const ox = (i + a) * T - R, oz = (j + b) * T - R, r = [Math.max(0, x0 - ox), Math.max(0, z0 - oz), Math.min(T, x0 + T + 2 * MARGIN - ox), Math.min(T, z0 + T + 2 * MARGIN - oz)].map(v => v / CELL); for (let v = r[1]; v < r[3]; v++) for (let k = v * SIDE + r[0], e = v * SIDE + r[2]; k < e; k++) if (m[k]) return true; } return false;
}
/* trenches(f): calls f(x, z, top) for more cells of the tile without ground below `top` metres */
export function fillTexture(t, i, j, trenches) {
  const d = t.image.data; d.fill(0);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const m = masks.get(tileKey(i + a, j + b)); if (!m) continue; const X = EDGE + a * SIDE, Z = EDGE + b * SIDE, x0 = Math.max(0, X), x1 = Math.min(WIDE, X + SIDE), z0 = Math.max(0, Z), z1 = Math.min(WIDE, Z + SIDE); for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const v = m[(z - Z) * SIDE + x - X]; if (v) d[(z * WIDE + x) * 2] = v; } } trenches((x, z, top) => { const k = ((z + EDGE) * WIDE + x + EDGE) * 2; if (d[k] < 4) { d[k] |= 4; d[k + 1] = top < 127 ? Math.max(1, Math.floor(top / CELL)) : 0; } else if (d[k + 1]) d[k + 1] = top < 127 ? Math.max(d[k + 1], Math.floor(top / CELL)) : 0; }); t.needsUpdate = true;
}

/* The heights of the gates around a tile, as bytes of half metres of the map; base(x, z): what they are measured from. Returns the texture, `old` when it still fits. */
export function gateTexture(old, i, j, base) {
  if (!reached(gates, i, j) && !reached(doors, i, j)) { if (old != NO_GATES) old?.dispose(); return NO_GATES; } const t = old && old != NO_GATES ? old : Object.assign(new THREE.DataTexture(new Uint8Array(WIDE * WIDE * 2), WIDE, WIDE, THREE.RGFormat), { unpackAlignment: 1 }), d = t.image.data; d.fill(0);
  for (const all of [doors, gates]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const m = all.get(tileKey(i + a, j + b)); if (!m) continue; const X = EDGE + a * SIDE, Z = EDGE + b * SIDE, x0 = Math.max(0, -X), x1 = Math.min(SIDE, WIDE - X), z0 = Math.max(0, -Z), z1 = Math.min(SIDE, WIDE - Z), ox = (i + a) * T - R, oz = (j + b) * T - R;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const v = m[z * SIDE + x]; if (!v) continue; const [from, to] = spanOf(v, base((x + .5) * CELL + ox, (z + .5) * CELL + oz)), k = ((z + Z) * WIDE + x + X) * 2; d[k] = from < 0 ? 0 : Math.min(254, from / CELL); d[k + 1] = Math.min(255, to / CELL); }
  } t.needsUpdate = true; return t;
}
/* what is left of a solid thing b where a gate goes through it; base: of the gate, in metres */
export function leftOf(b, gate, K, base) {
  if (!b.rings) { const [from, to] = spanOf(gate, base()), y = (b.y0 + b.y1) / 2 / K; return y > from && y < to ? [] : [b]; }
  const kept = b.kept ||= new Map(); if (!kept.has(gate)) { const [from, to] = spanOf(gate, b.gd / K), l = []; if (from * K > b.y0) l.push(Object.create(b, { y1: { value: Math.min(b.y1, from * K) }, whole: { value: b } })); if (to * K < b.y1) l.push(Object.create(b, { y0: { value: Math.max(b.y0, to * K) }, whole: { value: b } })); kept.set(gate, l); } return kept.get(gate);
}

/* floors are level in steps of a cell, like everything else made of cubes */
const floorOf = (h, deep) => Math.max(Math.min(h, LOWEST), Math.round((h - deep) / CELL) * CELL);
/* height of the ground in a pit, or null where nothing was dug; ground(x, z) is the terrain, all in metres of the map */
export function pitFloor(x, z, ground) { const deep = depthAt(x, z); if (!deep) return null; const c = v => (Math.floor(v / CELL) + .5) * CELL; return floorOf(ground(c(x), c(z)), deep); }

class Quads {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.cl = []; this.idx = []; this.sol = []; }
  add(p, n, uv, c) { const v = this.pos.length / 3; for (let i = 0; i < 4; i++) { this.pos.push(...p[i]); this.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); this.uv.push(uv[i][0] * UV, uv[i][1] * UV); this.cl.push(...c, PLAIN); } this.idx.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  /* upright wall from (x, z) along +x or +z, facing side (1 or -1) of the other axis; top: height at both ends */
  wall(along, x, z, len, side, y0, top, c) {
    const e = along ? [x, z + len] : [x + len, z], n = along ? [side, 0, 0] : [0, 0, side], flip = along ? side < 0 : side > 0, a = [x, z, top[0], 0], b = [...e, top[1], len], [q, w] = flip ? [a, b] : [b, a]; // counter-clockwise seen from the front
    this.add([[q[0], y0, q[1]], [w[0], y0, w[1]], [w[0], w[2], w[1]], [q[0], q[2], q[1]]], n, [[q[3], y0], [w[3], y0], [w[3], w[2]], [q[3], q[2]]], c);
  }
  /* a level convex shape [x, z] seen from above (way 1) or below; the corners go from +x to +z */
  flat(p, y, way, c) { const v = this.pos.length / 3; for (const [x, z] of p) { this.pos.push(x, y, z); this.nor.push(0, way * 127, 0, 0); this.uv.push(x * UV, z * UV); this.cl.push(...c, PLAIN); } for (let i = 1; i + 1 < p.length; i++) way > 0 ? this.idx.push(v, v + i + 1, v + i) : this.idx.push(v, v + i, v + i + 1); }
  /* the solid part lies behind the wall */
  block(along, x, z, len, side, y0, y1, ox, oz) { const back = -side * .15; if (y1 - y0 > .6) this.sol.push({ x: x + ox + (along ? back : len / 2), z: z + oz + (along ? len / 2 : back), y0, y1, hx: .15, hz: len / 2, s: along ? 0 : 1, c: along ? 1 : 0, cut: true }); }
  geometry() { const g = new THREE.BufferGeometry(), f = (n, A, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(new A(a), s, norm)); f('position', Float32Array, this.pos, 3); f('normal', Int8Array, this.nor, 4, true); f('fuv', Float32Array, this.uv, 2); f('cl', Uint8Array, this.cl, 4); g.setIndex(this.idx); return g; }
}
/* walls between cells: kind(i, j, i2, j2) returns a value for the wall seen from the first cell or null; equal neighbours are joined */
function edges(x0, z0, x1, z1, kind, same, emit, most = GN / 10) {
  for (const along of [0, 1]) for (const side of [-1, 1]) for (let a = along ? x0 : z0; a < (along ? x1 : z1); a++) { let run = null, from = 0; const end = along ? z1 : x1; for (let b = along ? z0 : x0; b <= end; b++) { const q = b == end ? null : along ? kind(a, b, a + side, b) : kind(b, a, b, a + side); if (run != null && (q == null || !same(run, q) || b % most == 0)) { emit(along, along ? a + (side > 0) : from, along ? from : a + (side > 0), b - from, -side, run); run = null; } if (run == null && q != null) { run = q; from = b; } } }
}

/* the inside of the pits of one tile; h: terrain grid */
export function pits(h, i, j) {
  const m = masks.get(tileKey(i, j)); if (!m) return null; let x0 = SIDE, x1 = 0, z0 = SIDE, z1 = 0; for (let k = 0; k < m.length; k++) if (m[k] > 3) { const x = k % SIDE, z = k / SIDE | 0; if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (z < z0) z0 = z; if (z >= z1) z1 = z + 1; } if (x1 <= x0) return null;
  const out = new Quads(), ground = sampler(h), ox = i * T - R, oz = j * T - R, W = x1 - x0, H = z1 - z0, Y = new Float32Array(W * H).fill(NaN), at = c => c * CELL, mid = c => (c + .5) * CELL;
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const v = m[z * SIDE + x]; if (v > 3) Y[(z - z0) * W + x - x0] = floorOf(ground(mid(x), mid(z)), (v >> 2) * CELL); }
  const floor = (x, z) => x >= x0 && z >= z0 && x < x1 && z < z1 ? Y[(z - z0) * W + x - x0] : NaN;
  const done = new Uint8Array(W * H); for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) { const y = Y[z * W + x]; if (done[z * W + x] || y !== y) continue; let a = x + 1, b = z + 1; const fits = (u, v) => !done[v * W + u] && Y[v * W + u] === y; while (a < W && fits(a, z)) a++; grow: for (; b < H; b++) for (let u = x; u < a; u++) if (!fits(u, b)) break grow; for (let v = z; v < b; v++) done.fill(1, v * W + x, v * W + a); const p = [[x, b], [a, b], [a, z], [x, z]].map(([u, v]) => [at(u + x0), y, at(v + z0)]); out.add(p, [0, 1, 0], p.map(q => [q[0], q[2]]), FLOOR); }
  edges(x0, z0, x1, z1, (x, z, u, v) => { const y = floor(x, z); if (y !== y) return null; let n = floor(u, v); if (n !== n && (u < 0 || v < 0 || u >= SIDE || v >= SIDE)) { const deep = depthAt(mid(u) + ox, mid(v) + oz); if (deep) n = floorOf(ground(mid(u), mid(v)), deep); } return n !== n ? [y] : n > y ? [y, n] : null; }, (a, b) => a[0] == b[0] && a[1] === b[1], (along, x, z, len, side, [y, up]) => {
    const X = at(x), Z = at(z), L = at(len), top = up != null ? [up, up] : [ground(X, Z), along ? ground(X, Z + L) : ground(X + L, Z)]; out.wall(along, X, Z, L, side, y, top, EARTH); if (up == null || up - y > 1) out.block(along, X, Z, L, side, y, Math.min(...top) - .35, ox, oz);
  }); return out;
}

const OUTSIDE = -1, WHOLE = 1 << 16;
const near = (rings, x, z) => { const u = (x + .5) * CELL, v = (z + .5) * CELL; for (const q of rings) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) { const dx = q[i] - q[j], dz = q[i + 1] - q[j + 1], t = Math.min(1, Math.max(0, ((u - q[j]) * dx + (v - q[j + 1]) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(u - q[j] - dx * t, v - q[j + 1] - dz * t) < CELL * .75) return true; } return false; };
/* a cell at the edge of the building, cut along the walls that cross it */
function clipped(p, rings) {
  const [x0, z0] = p[0]; for (const q of rings) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
    const ax = q[j], az = q[j + 1], bx = q[i], bz = q[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < .05) continue; const nx = -(bz - az) / L, nz = (bx - ax) / L, side = (x, z) => (x - ax) * nx + (z - az) * nz; if (Math.min(ax, bx) > x0 + CELL || Math.max(ax, bx) < x0 || Math.min(az, bz) > z0 + CELL || Math.max(az, bz) < z0) continue;
    const way = inside(rings, (ax + bx) / 2 + nx * .03, (az + bz) / 2 + nz * .03) ? 1 : -1, o = []; for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length], u = side(...a) * way, v = side(...b) * way; if (u >= 0) o.push(a); if (u >= 0 != v >= 0) { const t = u / (u - v); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } p = o; if (p.length < 3) return [];
  } return p;
}
function anyWalls(x0, z0, x1, z1) { for (let z = z0; z < z1 + CELL; z += CELL) for (let x = x0; x < x1 + CELL; x += CELL) if (cutAt(x, z) & WALLS || gateAt(x, z)) return true; return false; }
/* closes a building where a part of it was cut off; b: its solid, in world units */
export function cap(b, K, i, j) {
  if (!anyWalls(b.x0 / K, b.z0 / K, b.x1 / K, b.z1 / K)) return null;
  const ox = i * T - R, oz = j * T - R, rings = b.rings.map(q => q.map((v, k) => v / K - (k & 1 ? oz : ox))), out = new Quads(), c = v => Math.floor(v / CELL), x0 = c(b.x0 / K - ox), x1 = c(b.x1 / K - ox) + 1, z0 = c(b.z0 / K - oz), z1 = c(b.z1 / K - oz) + 1, W = x1 - x0, state = new Int32Array(W * (z1 - z0)).fill(OUTSIDE); let any = false;
  /* state: OUTSIDE, 0 = wall stands, WHOLE = removed at every height, otherwise a gate */
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const u = (x + .5) * CELL, v = (z + .5) * CELL; if (!inside(rings, u, v)) continue; const gone = cutAt(u + ox, v + oz) & WALLS ? WHOLE : gateAt(u + ox, v + oz); any ||= gone; state[(z - z0) * W + x - x0] = gone; } if (!any) return null;
  const at = (x, z) => x >= x0 && z >= z0 && x < x1 && z < z1 ? state[(z - z0) * W + x - x0] : OUTSIDE, y0 = b.y0 / K, y1 = b.y1 / K, colour = b.col || [120, 110, 100], IN = .04, spans = new Map([[WHOLE, [y0, y1]], [0, [y1, y1]]]);
  const span = v => { if (!spans.has(v)) { const [from, to] = spanOf(v, b.gd / K); spans.set(v, [Math.min(y1, Math.max(y0, from)), Math.min(y1, to)]); } return spans.get(v); };
  /* the outline of the building runs through the cells, so the ends reach up to it */
  const rest = (u, v, du, dv) => { let l = 0; while (l < CELL && inside(rings, u + du * l, v + dv * l)) l += .05; return l + IN; };
  /* walls of the opening where the neighbour stands: below and above its own opening */
  for (const upper of [false, true]) edges(x0, z0, x1, z1, (x, z, u, v) => { const p = at(x, z), q = at(u, v); if (p <= 0 || q < 0 || p == q) return null; const [f, t] = span(p), [g, h] = span(q), r = upper ? [Math.max(f, h), t] : [f, Math.min(t, g)]; if (upper && !q) return null; return r[1] - r[0] > .01 ? r : null; }, (p, q) => p[0] == q[0] && p[1] == q[1], (along, x, z, len, side, [low, high]) => {
    let X = x * CELL - (along ? side * IN : 0), Z = z * CELL - (along ? 0 : side * IN), L = len * CELL; const d = along ? [0, 1] : [1, 0], end = (k, way) => at(x - (along && side > 0) + d[0] * k, z - (!along && side > 0) + d[1] * k) != OUTSIDE ? IN : rest(X + d[0] * (way > 0 ? L : 0), Z + d[1] * (way > 0 ? L : 0), d[0] * way, d[1] * way), before = end(-1, -1), after = end(len, 1); X -= d[0] * before; Z -= d[1] * before; L += before + after;
    out.wall(along, X, Z, L, side, low, [high, high], colour); out.block(along, X, Z, L, side, low, high, ox, oz);
  }, 1e9);
  /* ceilings and floors of the gates */
  const done = new Uint8Array(state.length), dark = colour.map(v => v * .7); for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const p = at(x, z); if (done[(z - z0) * W + x - x0] || p <= 0 || p == WHOLE) continue; const [f, t] = span(p); let a = x + 1, c = z + 1; const whole = (u, v) => !near(rings, u, v), plain = whole(x, z), fits = (u, v) => at(u, v) == p && !done[(v - z0) * W + u - x0] && whole(u, v); if (plain) { while (a < x1 && fits(a, z)) a++; grow: for (; c < z1; c++) for (let u = x; u < a; u++) if (!fits(u, c)) break grow; }
    for (let v = z; v < c; v++) done.fill(1, (v - z0) * W + x - x0, (v - z0) * W + a - x0); const square = [[x, z], [a, z], [a, c], [x, c]].map((q, i) => [q[0] * CELL + (i % 3 ? .06 : -.06), q[1] * CELL + (i > 1 ? .06 : -.06)]), shape = plain ? square : clipped(square, rings);
    if (shape.length > 2) { if (t < y1) out.flat(shape, t + .02, -1, dark); if (f > y0) out.flat(shape, f - .02, 1, colour); }
  }
  return out.idx.length ? out : null;
}
