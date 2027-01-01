import * as THREE from 'three';
import { STEP, EDGE, RISE, SILL, BRIM, FOLLOW, OVER, modern, planOf, vault, floorAt, floorHalf, wideHalf, sectionAt, sharesAt, survey, open, plans, tilesOfPlan, roofed as isRoofed, passages, along } from './tunnels.js';
import { T, R, OWN, WALL, ROOF as TILES, groundColor } from './tile.js'; import { textures, shapes, doors, setMask, tileKey, CELL, SIDE as SIDE_ } from './edits.js'; import { builtOf, GROUND_LAYERS as GROUND, LINING_LAYERS as LINING } from './built-textures.js'; import { ENDS, endingOf } from './tunnel-styles.js'; import { streetsIn, layoutOf, classOf } from './roads.js'; import { after } from './decks.js'; import { turned, meshOf } from './voxel-mesh.js'; import { repeatOf } from './surface.js'; import earcut from './earcut.js';
const { min, max, abs, floor, ceil, round, hypot, exp } = Math, lin = h => [1, 3, 5].map(i => 255 * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const PLAIN = 5, LIT = 15, UV = 1 / 26, STONE = lin('#a8a196'), DARK = lin('#918a7f'), TUBE = lin('#fff1d6'), COPING = .8, SHELL = .9; // width of the stones along the edges, how much of a tube is above its vault where it stands free
const own = (layer, colour, size = 26) => ({ layer, colour: lin(colour), size: [size, size] }); const ROADWAY = Object.fromEntries([['road', 'asphalt', '#5d5a60'], ['bed', 'gravel', '#80756a'], ['walk', 'slabs', '#b3aca0'], ['cycle', 'asphalt', '#9c4f43'], ['green', 'turf', '#6d8f45'], ['parking', 'asphalt', '#77736f'], ['line', 'asphalt', '#e8e2d4'], ['steel', 'asphalt', '#8b8f94'], ['kerb', 'asphalt', '#d9d3c6'], ['wall', 'asphalt', '#a8a196']].map(([k, layer, colour]) => [k, own(GROUND[layer], colour, 8)])), SKINS = {
  concrete: own(PLAIN, '#8f8b84'), white: own(PLAIN, '#c9c7c0'), rings: own(PLAIN, '#9b9c99'), brick: own(LINING.masonry, '#a5614a', 6.4), tiles: own(LINING.glazed, '#d5dcd4', 6.4), rock: own(GROUND.gravel, '#7f7a72'),
  asphalt: own(PLAIN, '#6d6c6a'), gravel: own(GROUND.gravel, '#857d70'), slabs: own(GROUND.slabs, '#a09c94'),
};
const skinOf = key => { const t = textures.get(key), b = builtOf(key); if (t) return { layer: OWN + t.slot, colour: [255, 255, 255], size: repeatOf(key) }; if (!b) return null; return { layer: b.layer, colour: b.use == 'wall' ? WALL[b.m][0] : b.use == 'roof' ? TILES[b.roof][0] : lin(groundColor(key) || '#888888'), size: repeatOf(key) }; }, skinFor = key => SKINS[key] || key && skinOf(key) || SKINS.concrete, MOST = 60000; // rectangles of the models in one tunnel
const dice = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - floor(v); }, blur = t => t * t * (3 - 2 * t);
/* 0 to 1, smooth over 1.5 m along the tunnel and a fifteenth of the way around it */
const bumps = (u, share) => { const a = u / 1.5, b = share * 15, i = floor(a), j = floor(b), s = blur(a - i), t = blur(b - j); return (dice(i, j) * (1 - s) + dice(i + 1, j) * s) * (1 - t) + (dice(i, j + 1) * (1 - s) + dice(i + 1, j + 1) * s) * t; };

const MARKS = [[4, 5], [3, 6], [1e9, 0], [1e9, 0], [2, 2]], KERB = .12; // dash and gap of the lines of markings.js
/* What the streets put on the floor of their tunnel, for each part of the tunnel: { bands: [[from, to, height, look], …] metres to the right, lines: [[style, place], …], rails: [place, …], walls: [[kind, height, place], …] } */
function crossOf(q, k) {
  const c = classOf(k.type ? k : q), p = layoutOf(k, c), out = { bands: [], lines: [], rails: [], walls: p.walls.map(w => [w.kind, w.h, w.o]) }, band = (o, w, h, look) => out.bands.push([o - w / 2, o + w / 2, h, ROADWAY[look]]);
  for (const w of p.ways) { band(w.o, w.w, .02, c > 7 ? 'bed' : c == 7 ? 'walk' : 'road'); if (c > 7) out.rails.push(w.o); const sign = w.back ? -1 : 1; for (const [style, o] of w.lines || []) out.lines.push([style, w.o + sign * o]); if (w.marked) { const f = w.flags >> 2 & 7, b = w.flags >> 5 & 7, n = f + b; for (let i = 1; i < n; i++) out.lines.push([i != b ? 1 : n > 3 ? 2 : 0, w.o + sign * (w.w * i / n - w.w / 2)]); } }
  for (const w of p.strips) { if (w.kind == 'lane' || w.kind == 'bus') continue; const track = w.kind.endsWith('track'); if (track) out.rails.push(w.o); if (w.kind != 'track') band(w.o, w.w, w.kind == 'walk' ? KERB : .03, track ? w.kind == 'grass_track' ? 'green' : 'bed' : w.kind in ROADWAY ? w.kind : 'walk'); } return out;
}
const mirrored = p => ({ bands: p.bands.map(([a, b, ...l]) => [-b, -a, ...l]), lines: p.lines.map(([s, o]) => [s, -o]), rails: p.rails.map(o => -o), walls: p.walls.map(([k, h, o]) => [k, h, -o]) });
const sameStreets = (a = [], b = []) => a.length == b.length && a.every((e, i) => e == b[i]);
function roadwayOf(q) {
  const l = (streetsIn.get(q.id) || []).map(e => {
    const s = after(e), first = s.points.findIndex(p => p.in == q.id), last = s.points.findLastIndex(p => p.in == q.id), at = p => along(q, p.x, p.z)?.[0] ?? 0, a = at(s.points[first]), b = at(s.points[last]), sign = b < a ? -1 : 1, made = s.sections.map(k => sign > 0 ? crossOf(s, k) : mirrored(crossOf(s, k)));
    const from = s.sections.map((k, i) => { const n = s.points.findIndex(p => p.id == k.at); return !i || n <= first ? -1e9 : n < last ? sign * at(s.points[n]) : 1e9; }); return { lo: min(a, b), hi: max(a, b), pick: u => made[max(0, from.findLastIndex(v => v <= sign * u + .01))] };
  }); if (!l.length) return null; return u => { let best = l[0], d = 1e9; for (const s of l) { const e = max(s.lo - u, u - s.hi, 0); if (e < d) { d = e; best = s; } } return best.pick(u); };
}

/* the mesh of a surveyed tunnel, in metres from its first frame, and its solids in metres of the map */
export function shapeOf(q, ground) {
  /* a mouth that is flush with a wall moves back to it */
  { const { ends } = modern(q.o), X = q.X.slice(), Z = q.Z.slice(); for (const [k, s] of q.gap) if (abs(s) > .06 && [undefined, null, 'flush'].includes(ends?.[s > 0 ? 0 : 1])) { const d = s - Math.sign(s) * .06; X[k] += q.AX[k] * d; Z[k] += q.AZ[k] * d; } q = { ...q, X, Z }; }
  const pos = [], nor = [], uv = [], cl = [], idx = [], sol = [], { L, n } = q, o = modern(q.o), X0 = q.X[0], Z0 = q.Z[0], at = k => min(L, k * STEP), over = k => isRoofed(q, k), g = (k, v, e = 0) => ground(q.X[k] + q.RX[k] * v + q.AX[k] * e, q.Z[k] + q.RZ[k] * v + q.AZ[k] * e), f = (k, v) => floorAt(q, at(k), v, ground);
  const looks = Array.from({ length: n + 1 }, (_, k) => { const { a, b, t } = q.styleAt(at(k)); return t < .5 ? a : b; }), given = skinOf(o.texture), wallOf = s => given || skinFor(s.wall), vaultOf = s => given || skinFor(s.vault || s.wall);
  /* frame k, v to the right, height y, e metres ahead */
  const P = (k, v, y, e = 0) => [q.X[k] + q.RX[k] * v + q.AX[k] * e - X0, y, q.Z[k] + q.RZ[k] * v + q.AZ[k] * e - Z0];
  /* daylight reaches some metres in, lamps light the rest */
  const reach = new Float32Array(n + 1).fill(1e9); for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= n; i++) { const k = pass ? n - i : i, p = pass ? k + 1 : k - 1; reach[k] = !over(k) ? 0 : min(reach[k], (reach[p] ?? (q.cover[k] ? 1e9 : 0)) + STEP); }
  const lamps = []; if (o.lamps) for (let u = (looks[0].lamps?.every || 2) / 2; u < L;) { const k = min(n, round(u / STEP)), l = looks[k].lamps; if (l && over(k) && reach[k] > 1) lamps.push(k); u += l?.every || 1; }
  const glow = Float32Array.from(reach, (d, k) => min(1, lamps.reduce((s, l) => s + exp(-(((l - k) * STEP / 3.2) ** 2)), 0)));
  const lit = Float32Array.from(reach, (d, k) => min(1, .16 + .84 * exp(-d / 7) + glow[k] * .5));
  /* coloured lamps tint what they light */
  const tones = looks.map((s, k) => { const c = s.lamps?.colour && glow[k] ? lin(s.lamps.colour) : null, part = c && glow[k] * .5 / lit[k]; return c && c.map(v => 1 + (v / max(...c) - 1) * min(1, part)); }); let tone = null;
  /* facing: a direction the front of the face looks at */
  function face(p, facing, t, colour, layer, dark = null) {
    const a = p[1].map((v, i) => v - p[0][i]), b = p[2].map((v, i) => v - p[0][i]); let m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (hypot(...m) < 1e-9 && p[3]) { const c = p[3].map((v, i) => v - p[0][i]); m = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]]; } const flip = m[0] * facing[0] + m[1] * facing[1] + m[2] * facing[2] < 0, len = hypot(...m) || 1; m = m.map(v => v / len * (flip ? -127 : 127)); const s = pos.length / 3;
    p.forEach((c, i) => { pos.push(...c); nor.push(...m, 0); uv.push(...t[i]); const d = dark ? dark[i] : 1, w = dark && tone; for (let j = 0; j < 3; j++) cl.push(round(colour[j] * d * (w ? w[j] : 1))); cl.push(layer); }); for (let i = 1; i + 1 < p.length; i++) flip ? idx.push(s, s + i + 1, s + i) : idx.push(s, s + i, s + i + 1);
  }
  /* a face with a skin; t in metres */
  const clad = (p, facing, t, skin, dark) => face(p, facing, t.map(([a, b]) => [a / skin.size[0], b / skin.size[1]]), skin.colour, skin.layer, dark);
  const UP = [0, 1, 0], DOWN = [0, -1, 0], right = k => [q.RX[k], 0, q.RZ[k]], left = k => [-q.RX[k], 0, -q.RZ[k]], ahead = k => [q.AX[k], 0, q.AZ[k]], back = k => [-q.AX[k], 0, -q.AZ[k]], plain = l => l.map(c => c.map(v => v * UV)), inward = (k, dv, dy) => [q.RX[k] * dy, -dv, q.RZ[k] * dy];
  /* solid box between two places of the mesh, hw to both sides */
  const bar = (p, r, hw, y0, y1) => { const dx = r[0] - p[0], dz = r[2] - p[2], l = hypot(dx, dz) || 1; sol.push({ x: X0 + (p[0] + r[0]) / 2, z: Z0 + (p[2] + r[2]) / 2, y0, y1, hx: hw, hz: l / 2, s: dx / l, c: dz / l }); };
  /* from frame a to frame b, across from v0 to v1 */
  const box = (a, b, v0, v1, y0, y1, e0 = 0, e1 = 0) => bar(P(a, (v0 + v1) / 2, 0, e0), P(b, (v0 + v1) / 2, 0, e1), (v1 - v0) / 2, y0, y1);
  const roadway = roadwayOf(q), paved = roadway && (roadway(0).rails.length && !roadway(0).lines.length ? ROADWAY.bed : ROADWAY.road);
  const lay = (k, v) => { const y = f(k, v), up = g(k, v); return y + RISE * (1 - min(1, max(0, up - y) / .25)); }, half = Float64Array.from(q.X, (_, k) => floorHalf(q, at(k)));
  /* the cross-section at frame k, where rock juts out of its outline; it is smooth at mouths and where styles meet */
  const mixed = k => k >= 0 && k <= n && q.styleAt(at(k)).t > 0; function ringAt(k, l) { const p = sectionAt(q, at(k), l), { rough } = looks[k]; if (!rough || mixed(k - 1) || mixed(k) || mixed(k + 1) || looks[k - 1] && looks[k - 1] != looks[k] || looks[k + 1] && looks[k + 1] != looks[k]) return p; const most = rough * max(0, min(1, (reach[k] - 1) / 2)), mid = q.H[k] * .4; return p.map(([v, h], i) => { if (!i || i == p.length - 1) return [v, h]; const r = hypot(v, h - mid) || 1, d = most * bumps(at(k), l[i]); return [v + v / r * d, max(0, h + (h - mid) / r * d)]; }); }
  /* a band around the vault, e0 to e1 metres from frame k, that stands `deep` out of it */
  function rib(k, e0, e1, deep, skin) {
    const l = sharesAt(q, at(k), at(k)), a = sectionAt(q, at(k), l), y = f(k, 0), W = wideHalf(q, at(k)), b = a.map(([v, h]) => [v * (1 - deep / W), h * (1 - deep / q.H[k])]), dark = [0, 0, 0, 0].fill(lit[k]); let w = 0;
    for (let i = 0; i + 1 < a.length; i++) { const dv = b[i + 1][0] - b[i][0], dy = b[i + 1][1] - b[i][1], s = hypot(dv, dy), p = ([v, h], e) => P(k, v, y + h, e); if (s < 1e-6) continue; clad([p(b[i], e0), p(b[i], e1), p(b[i + 1], e1), p(b[i + 1], e0)], inward(k, dv, dy), [[0, w], [e1 - e0, w], [e1 - e0, w + s], [0, w + s]], skin, dark); for (const [e, look] of [[e0, back(k)], [e1, ahead(k)]]) clad([p(b[i], e), p(b[i + 1], e), p(a[i + 1], e), p(a[i], e)], look, [[0, w], [0, w + s], [deep, w + s], [deep, w]], skin, dark.map(v => v * .85)); w += s; }
  }
  /* a model of the atlas at frame k: v0 to the right, y0 its floor, e0 ahead; its front looks ahead when it is not turned. inside: only what fits in the cross-section stays, or only what does not */
  let spent = 0; const known = new Map(); function stand(k, { model, scale = 1, up = 0 }, turn, v0, e0, inside, bright = null) {
    const shape = shapes.get(model); if (!shape) return; const m = turned(shape, turn & 3), s = m.S * scale, [X, , Z] = m.N, base = m.low * scale + up, y0 = f(k, 0), key = [turn & 3, v0, inside, q.W[k].toFixed(2), q.H[k].toFixed(2), q.styleAt(at(k)).t || looks[k].name].join(); let r = known.get(key);
    if (!r) { const ring = sectionAt(q, at(k), sharesAt(q, at(k), at(k))), foot = floorHalf(q, at(k)), open = (v, h) => { if (h < 0) return h > -s && abs(v) < foot; let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [p, w] = ring[j]; if (b > h != w > h && v < (p - a) * (h - b) / (w - b) + a) c = !c; } return c; }; r = meshOf(m, (x, y) => { const h = base + y * s; return inside ? h < 0 || open(v0 + (x - X / 2) * s, h) : !open(v0 + (x - X / 2) * s, h); }, scale); known.set(key, r); }
    if (spent + r.quads.length > MOST) return; spent += r.quads.length; const spot = (x, y, z) => P(k, v0 + (x - X / 2) * s, y0 + base + y * s, e0 + (Z / 2 - z) * s), FACES = [[left(k), right(k)], [DOWN, UP], [ahead(k), back(k)]], dark = bright && [bright, bright, bright, bright];
    for (const [d, side, a, i0, i1, j0, j1, c] of r.quads) face([[i0, j0], [i1, j0], [i1, j1], [i0, j1]].map(([i, j]) => spot(...[[a, i, j], [j, a, i], [i, j, a]][d])), FACES[d][side > 0 ? 1 : 0], plain([[i0 * s, j0 * s], [i1 * s, j0 * s], [i1 * s, j1 * s], [i0 * s, j1 * s]]), lin(c), PLAIN, dark);
    for (const [x0, x1, b0, b1, z0, z1] of r.boxes) box(k, k, v0 + (x0 - X / 2) * s, v0 + (x1 - X / 2) * s, y0 + base + b0 * s, y0 + base + b1 * s, e0 + (Z / 2 - z1) * s, e0 + (Z / 2 - z0) * s);
  }
  for (let k = 0; k < n; k++) {
    tone = tones[k]; const e = k + 1, u0 = at(k), u1 = at(e), roof = over(k) && over(e), dark = [lit[k], lit[e], lit[e], lit[k]], h0 = half[k], h1 = half[e], m = max(2, ceil(h0 + h1)), y0 = f(k, 0), y1 = f(e, 0), look = looks[k], skin = wallOf(look), above = vaultOf(look);
    for (let i = 0; i < m; i++) { const a = i / m * 2 - 1, b = (i + 1) / m * 2 - 1; clad([P(k, h0 * a, lay(k, h0 * a)), P(e, h1 * a, lay(e, h1 * a)), P(e, h1 * b, lay(e, h1 * b)), P(k, h0 * b, lay(k, h0 * b))], UP, [[u0, h0 * a], [u1, h1 * a], [u1, h1 * b], [u0, h0 * b]], paved || skinFor(look.floor), dark); }
    if (roadway) {
      const { bands, lines, rails, walls } = roadway(u0), w = min(h0, h1), long = u1 - u0;
      const strip = (a, b, h, skin, deep = 0) => { a = max(-w, a); b = min(w, b); if (b - a < .01) return; const p = (j, v, d = 0) => P(j, v, lay(j, v) + h - d); clad([p(k, a), p(e, a), p(e, b), p(k, b)], UP, [[u0, a], [u1, a], [u1, b], [u0, b]], skin, dark); if (deep) for (const [v, to] of [[a, left(k)], [b, right(k)]]) clad([p(k, v, deep), p(e, v, deep), p(e, v), p(k, v)], to, [[u0, 0], [u1, 0], [u1, deep], [u0, deep]], skin, dark); };
      for (const [a, b, h, colour] of bands) { strip(a, b, h, colour, h > .05 ? h : 0); if (h > .05) for (const v of [a, b]) if (abs(v) < w - .2) strip(v - .08, v + .08, h + .01, ROADWAY.kerb, h); }
      for (const [style, o] of lines) { const [dash, gap] = MARKS[style]; if ((u0 + long / 2) % (dash + gap) < dash) for (const v of style == 2 ? [-.17, .17] : [0]) strip(o + v - (style == 2 ? .08 : .12), o + v + (style == 2 ? .08 : .12), .035, ROADWAY.line); }
      for (const o of rails) for (const v of [-.75, .75]) strip(o + v - .05, o + v + .05, .1, ROADWAY.steel, .08);
      for (const [kind, h, o] of walls) if (kind != 'rail') strip(o - (kind == 'kerb' ? .1 : .15), o + (kind == 'kerb' ? .1 : .15), h, kind == 'kerb' ? ROADWAY.kerb : ROADWAY.wall, h); else { strip(o - .05, o + .05, h, ROADWAY.steel, .3); if (k % 4 == 0) strip(o - .04, o + .04, h - .3, ROADWAY.steel, h - .3); }
    }
    if (roof) {
      const l = sharesAt(q, u0, u1), a = ringAt(k, l), b = ringAt(e, l), jag = !!look.rough; let w = 0;
      for (const i of [0, a.length - 1]) clad([P(k, a[i][0], y0 - .4), P(e, b[i][0], y1 - .4), P(e, b[i][0], y1 + b[i][1]), P(k, a[i][0], y0 + a[i][1])], i ? left(k) : right(k), [[u0, -.4], [u1, -.4], [u1, 0], [u0, 0]], skin, dark);
      for (let i = 0; i + 1 < a.length; i++) { const dv = a[i + 1][0] - a[i][0], dy = a[i + 1][1] - a[i][1], s = hypot(dv, dy), flat = abs(dv) > abs(dy), t = jag ? .8 + .2 * dice(k, i) : flat ? .85 : 1; if (s < 1e-6 && hypot(b[i + 1][0] - b[i][0], b[i + 1][1] - b[i][1]) < 1e-6) continue; const c = [P(k, a[i][0], y0 + a[i][1]), P(e, b[i][0], y1 + b[i][1]), P(e, b[i + 1][0], y1 + b[i + 1][1]), P(k, a[i + 1][0], y0 + a[i + 1][1])], x = [[u0, w], [u1, w], [u1, w + s], [u0, w + s]], to = inward(k, dv, dy), z = dark.map(v => v * t); for (const r of jag ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2, 3]]) clad(r.map(i => c[i]), to, r.map(i => x[i]), flat ? above : skin, r.map(i => z[i])); w += s; }
      if (look.walks && !roadway && min(h0, h1) > 2) for (const s of look.walks.side == 'left' ? [-1] : look.walks.side == 'right' ? [1] : [-1, 1]) { const { wide, high } = look.walks, c = SKINS.slabs, v0 = h0 * s, v1 = h1 * s, i0 = v0 - wide * s, i1 = v1 - wide * s, side = s < 0 ? right(k) : left(k); clad([P(k, v0, y0 + high), P(e, v1, y1 + high), P(e, i1, y1 + high), P(k, i0, y0 + high)], UP, [[u0, 0], [u1, 0], [u1, wide], [u0, wide]], c, dark); face([P(k, i0, y0 - .1), P(e, i1, y1 - .1), P(e, i1, y1 + high), P(k, i0, y0 + high)], side, plain([[u0, 0], [u1, 0], [u1, high], [u0, high]]), STONE, PLAIN, dark); for (const [r, nx, look] of [[k, k - 1, back(k)], [e, e + 1, ahead(e)]]) if (nx < 0 || nx > n || !over(nx) || looks[min(nx, n - 1)].walks != look.walks) { const y = f(r, 0), v = half[r] * s; face([P(r, v, y - .1), P(r, v - wide * s, y - .1), P(r, v - wide * s, y + high), P(r, v, y + high)], look, plain([[0, 0], [wide, 0], [wide, high], [0, high]]), STONE, PLAIN); } }
      if (look.ribs && reach[k] > 1) { const { every, wide, deep } = look.ribs, r = floor(u0 / every) * every + every / 2; if (r >= u0 && r < u1 && !mixed(k)) rib(k, r - u0 - wide / 2, r - u0 + wide / 2, deep, given || skinFor(look.ribs.skin)); }
      if (look.prop) { const { every, at: where = 'middle', off = .5, turn = 0 } = look.prop, r = floor(u0 / every) * every + every / 2; if (r >= u0 && r < u1 && !mixed(k)) for (const s of where == 'middle' ? [0] : where == 'left' ? [-1] : where == 'right' ? [1] : [-1, 1]) stand(k, look.prop, turn + (s < 0 ? 1 : s > 0 ? 3 : 0), s * max(0, h0 - off), r - u0, true, lit[k]); }
      if (!q.cover[k] || !q.cover[e]) { // the outside shows where the tube stands out of a building or of the ground
        const w0 = wideHalf(q, u0) + COPING - .02, w1 = wideHalf(q, u1) + COPING - .02, t0 = y0 + q.H[k] + SHELL - .02, t1 = y1 + q.H[e] + SHELL - .02, low = (k, v, y) => min(g(k, v), y) - .4; clad([P(k, -w0, t0), P(e, -w1, t1), P(e, w1, t1), P(k, w0, t0)], UP, [[u0, 0], [u1, 0], [u1, 2 * w1], [u0, 2 * w0]], skin);
        for (const s of [-1, 1]) clad([P(k, w0 * s, low(k, w0 * s, y0)), P(e, w1 * s, low(e, w1 * s, y1)), P(e, w1 * s, t1), P(k, w0 * s, t0)], s < 0 ? left(k) : right(k), [[u0, 0], [u1, 0], [u1, q.H[e]], [u0, q.H[k]]], skin); if (y0 > g(k, 0) + EDGE || y1 > g(e, 0) + EDGE) face([P(k, -w0, y0 - .4), P(e, -w1, y1 - .4), P(e, w1, y1 - .4), P(k, w0, y0 - .4)], DOWN, plain([[u0, 0], [u1, 0], [u1, 1], [u0, 1]]), STONE, PLAIN);
      }
    } else for (const s of [-1, 1]) {
      const v0 = h0 * s, v1 = h1 * s, a = f(k, v0), b = f(e, v1), w0 = v0 + COPING * s, w1 = v1 + COPING * s, t0 = max(g(k, v0), g(k, w0)) + .12, t1 = max(g(e, v1), g(e, w1)) + .12; if (max(g(k, v0) - a, g(e, v1) - b) < EDGE) { const z0 = v0 + BRIM * s, z1 = v1 + BRIM * s, c = g(k, z0) + RISE, d = g(e, z1) + RISE, skin = paved || skinFor(look.floor); clad([P(k, v0, lay(k, v0)), P(e, v1, lay(e, v1)), P(e, z1, d), P(k, z0, c)], UP, [[u0, v0], [u1, v1], [u1, z1], [u0, z0]], skin); clad([P(k, z0, c), P(e, z1, d), P(e, z1, d - .3), P(k, z0, c - .3)], s < 0 ? left(k) : right(k), [[u0, 0], [u1, 0], [u1, .3], [u0, .3]], skin); continue; }
      clad([P(k, v0, a - .4), P(e, v1, b - .4), P(e, v1, t1), P(k, v0, t0)], s < 0 ? right(k) : left(k), [[u0, -.4], [u1, -.4], [u1, t1 - b], [u0, t0 - a]], skin, dark);
      face([P(k, v0, t0), P(e, v1, t1), P(e, w1, t1), P(k, w0, t0)], UP, plain([[u0, 0], [u1, 0], [u1, 1], [u0, 1]]), STONE, PLAIN); for (const [j, v, w, t, y] of [[k, v0, w0, t0, a], [e, v1, w1, t1, b]]) if (j == 0 || j == n) face([P(j, v, y - .4), P(j, w, y - .4), P(j, w, t), P(j, v, t)], j ? ahead(j) : back(j), plain([[v, -.4], [w, -.4], [w, t - y], [v, t - y]]), STONE, PLAIN); face([P(k, w0, g(k, w0) - .4), P(e, w1, g(e, w1) - .4), P(e, w1, t1), P(k, w0, t0)], s < 0 ? left(k) : right(k), plain([[u0, 0], [u1, 0], [u1, .5], [u0, .5]]), STONE, PLAIN);
    }
    /* solids of two metres each */
    if (k % 4) continue; const end = min(n, k + 4); for (let a = k; a < end;) {
      const top = over(a) && over(a + 1); let b = a + 1; while (b < end && (over(b) && over(b + 1)) == top) b++; const ya = f(a, 0), yb = f(b, 0), lowest = min(ya, yb), highest = max(ya + q.H[a], yb + q.H[b]), sides = top ? [a, b].flatMap(k => sectionAt(q, at(k), sharesAt(q, at(k), at(k))).map(p => p[0])) : [], w = max(half[a], half[b]), reachOf = s => top ? s < 0 ? -min(...sides) : max(...sides) : w;
      for (const s of [-1, 1]) { const w = reachOf(s), up = top ? highest + .4 : min(g(a, w * s), g(b, w * s)) + .12, down = min(f(a, w * s), f(b, w * s)); if (up - down > .5) box(a, b, s < 0 ? -w - .5 : w, s < 0 ? -w : w + .5, down - .5, up); }
      if (roadway) for (const [kind, h, o] of roadway(at(a)).walls) if (kind != 'kerb' && abs(o) < w) box(a, b, o - .15, o + .15, lowest - .2, max(ya, yb) + h);
      if (top) { const l = sharesAt(q, at(a), at(b)), p = sectionAt(q, at(a), l), r = sectionAt(q, at(b), l); for (let i = 0; i + 1 < l.length; i++) if (p[i + 1][0] - p[i][0] > .01) box(a, b, min(p[i][0], r[i][0]), max(p[i + 1][0], r[i + 1][0]), lowest + min(p[i][1], p[i + 1][1], r[i][1], r[i + 1][1]), highest + .4); if (q.forced[a] && lowest > g(a, 0) + EDGE) box(a, b, -w, w, lowest - .5, lowest); } a = b;
    }
  }
  tone = null; for (let j = 1; j < q.points.length - 1; j++) { const k = round(q.U[j] / STEP); if (q.points[j].blend === 0 && over(k) && over(max(0, k - 1)) && looks[max(0, k - 1)] != looks[min(n, k + 1)]) rib(k, -.45, .45, .12, SKINS.concrete); }
  /* the floor goes on over the ground outside */
  for (const [k, out, on] of [[0, -1, q.from], [n, 1, q.to]]) {
    const E = over(k) && (endingOf(o.ends?.[k ? 1 : 0]) || endingOf(q.house[k] ? 'flush' : looks[k].end)), long = E ? max(SILL, E.out + .2) : SILL, w = half[k] + (on ? BRIM : 0), m = max(2, ceil(2 * w)), rows = on ? ceil(long / .5) : 0, skin = paved || skinFor(looks[k].floor), e = i => i / max(1, rows) * long * out, y = (i, v) => i ? g(k, v, e(i)) + RISE : abs(v) > half[k] ? g(k, v) + RISE : lay(k, v), wall = (p, r, to) => clad([p, r, [r[0], r[1] - .3, r[2]], [p[0], p[1] - .3, p[2]]], to, [[0, 0], [1, 0], [1, .3], [0, .3]], skin);
    for (let j = 0; j < m; j++) { const a = w * (j / m * 2 - 1), b = w * ((j + 1) / m * 2 - 1), p = (i, v) => P(k, v, y(i, v), e(i)); for (let i = 0; i < rows; i++) clad([p(i, a), p(i + 1, a), p(i + 1, b), p(i, b)], UP, [[e(i), a], [e(i + 1), a], [e(i + 1), b], [e(i), b]], skin); wall(p(rows, a), p(rows, b), out < 0 ? back(k) : ahead(k)); }
    for (let i = 0; i < rows; i++) for (const s of [-1, 1]) wall(P(k, w * s, y(i, w * s), e(i)), P(k, w * s, y(i + 1, w * s), e(i + 1)), s < 0 ? left(k) : right(k));
  }
  /* the fronts: a wall around the opening, up to the ground behind it; an end deep in the ground is closed */
  for (let k = 0; k <= n; k++) for (const out of [-1, 1]) {
    const last = k + out < 0 || k + out > n; if (!over(k) || !last && over(k + out)) continue; const u = at(k), l = sharesAt(q, u, u), ring = sectionAt(q, u, l), y = f(k, 0), look = out < 0 ? back(k) : ahead(k), wide = wideHalf(q, u);
    if (q.cover[k] && last) { clad(ring.map(([v, h]) => P(k, v, y + h)), look.map(v => -v), ring.map(([v, h]) => [v + wide, h]), wallOf(looks[k]), ring.map(() => lit[k])); box(k, k, -wide, wide, y - .5, y + q.H[k], out < 0 ? -.3 : 0, out < 0 ? 0 : .3); continue; }
    const E = endingOf(o.ends?.[out < 0 ? 0 : 1]) || endingOf(q.house[k] ? 'flush' : looks[k].end) || ENDS.frame, skin = E.skin && !given ? skinFor(E.skin) : wallOf(looks[k]), edge = wide + E.side, free = !q.cover[k], F = out * (free ? E.out : max(.55, E.out)), B = -out * .7, foot = half[k], cap = E.cap ? { ...SKINS.concrete, colour: STONE } : skin;
    const marks = [...new Set([-edge, 0, ...ring.map(p => p[0]), ...Array.from({ length: max(1, ceil(2 * wide) - 1) }, (_, i, m = max(1, ceil(2 * wide) - 1)) => -wide + 2 * wide * (i + 1) / (m + 1)), edge].map(v => round(v * 1e4) / 1e4))].sort((a, b) => a - b);
    const crest = v => y + q.H[k] + E.above + (E.gable || 0) * (1 - abs(v) / edge), stone = E.cap ? .35 : .12, top = v => q.house[k] || free && q.eaves[k + out] == OVER ? crest(v) : max(g(k, v, F) + stone, min(max(g(k, v), g(k, v, B)), y + q.H[k] + (q.eaves[k + out] || FOLLOW)) + stone, free ? crest(v) : E.gable ? crest(v) - .35 + stone : -1e9), T = max(...marks.map(top)) - y, lean = min(E.lean || 0, 3.5 / T), e = h => F + out * lean * max(0, T - h);
    /* the vault at v, seen from the side of `to`, for it may have a step there */
    const curve = (v, to) => { const w = v + Math.sign(to - v) * 1e-3; let h = 0; for (let i = 1; i < ring.length; i++) { const [a, ya] = ring[i - 1], [b, yb] = ring[i]; if (a < w != b < w) h = max(h, ya + (yb - ya) * (w - a) / (b - a)); } return h; }, wl = -min(...ring.map(p => p[0])), wr = max(...ring.map(p => p[0])), crown = [];
    for (let i = 0; i + 1 < marks.length; i++) {
      const v0 = marks[i], v1 = marks[i + 1], mid = (v0 + v1) / 2, solid = mid < -wl || mid > wr, a0 = solid ? -1 : curve(v0, v1), a1 = solid ? -1 : curve(v1, v0), t0 = E.gable ? top(v0) : max(top(v0), top(v1)), t1 = E.gable ? top(v1) : t0, t = max(t0, t1);
      crown.push([v0, t0 - y], [v1, t1 - y]);
      clad([P(k, v0, t0, e(t0 - y)), P(k, v1, t1, e(t1 - y)), P(k, v1, t1, B), P(k, v0, t0, B)], UP, [[v0, 0], [v1, 0], [v1, 1], [v0, 1]], cap); const low = v => free && !solid ? y + q.H[k] : g(k, v, B) - .6; face([P(k, v0, low(v0), B), P(k, v1, low(v1), B), P(k, v1, t1, B), P(k, v0, t0, B)], out < 0 ? ahead(k) : back(k), plain([[v0, 0], [v1, 0], [v1, 1], [v0, 1]]), STONE, PLAIN);
      for (const [v, w, t] of [[v0, -1, t0], [v1, 1, t1]]) if (i == (w < 0 ? 0 : marks.length - 2)) clad([P(k, v, y - 1, e(-1)), P(k, v, y - 1, B), P(k, v, t, B), P(k, v, t, e(t - y))], w < 0 ? left(k) : right(k), [[0, 0], [1, 0], [1, t - y + 1], [0, t - y + 1]], skin);
      const from = min(a0, a1), parts = lean ? 3 : 1; for (let j = 0; j < parts; j++) { const h0 = from + (t - y - from) * j / parts, h1 = from + (t - y - from) * (j + 1) / parts, x = e((h0 + h1) / 2); box(k, k, v0, v1, y + h0, y + h1, min(x, B), max(x, B)); }
    }
    { const l = [[-edge, -1], ...crown.filter((p, i) => !i || hypot(p[0] - crown[i - 1][0], p[1] - crown[i - 1][1]) > 1e-4), [edge, -1], [foot, -1], ...ring.slice().reverse(), [-foot, -1]], t = earcut(l.flat()); for (let i = 0; i < t.length; i += 3) { const p = [0, 1, 2].map(j => l[t[i + j]]); clad(p.map(([v, h]) => P(k, v, y + h, e(h))), look, p.map(([v, h]) => [v + wide, h]), skin); } }
    /* the thickness of the wall around the opening */
    const lip = E.ring ? out * .12 : 0; for (let i = 0; i + 1 < ring.length; i++) { const [p, r] = [ring[i], ring[i + 1]], dv = r[0] - p[0], dy = r[1] - p[1]; if (hypot(dv, dy) < 1e-6) continue; clad([P(k, p[0], y + p[1], e(p[1]) + lip), P(k, r[0], y + r[1], e(r[1]) + lip), P(k, r[0], y + r[1]), P(k, p[0], y + p[1])], inward(k, dv, dy), [[0, p[1]], [0, r[1]], [E.out, r[1]], [E.out, p[1]]].map(([a, b]) => [a, abs(dy) > .01 ? b : dv]), skin, [.85, .85, .8, .8]); }
    for (const s of [-1, 1]) clad([P(k, foot * s, y - 1, e(-1)), P(k, foot * s, y - 1), P(k, foot * s, y), P(k, foot * s, y, e(0))], s < 0 ? right(k) : left(k), [[0, -1], [1, -1], [1, 0], [0, 0]], skin);
    if (E.ring) { // wedge-shaped stones and a keystone
      const x = F + lip, far = ([v, h]) => [v * (1 + E.ring / wide), h * (1 + E.ring / q.H[k])], put = ([v, h], e) => P(k, v, y + h, e), flat = l => plain(l.map(([v, h]) => [v, h])), stone = (a, b, c, d, colour) => { face([a, b, c, d].map(p => put(p, x)), look, flat([a, b, c, d]), colour, PLAIN); };
      for (let i = 0; i + 1 < ring.length; i++) { const a = ring[i], b = ring[i + 1]; if (hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue; const c = far(a), d = far(b); stone(a, b, d, c, i & 1 ? STONE : DARK); face([put(c, x), put(d, x), put(d, F), put(c, F)], inward(k, b[0] - a[0], b[1] - a[1]).map(v => -v), flat([a, b, b, a]), STONE, PLAIN); }
      const w = .28, lo = q.H[k] - .04, hi = q.H[k] + E.ring + .3, z = F + out * .24; face([[-w, lo], [w, lo], [w * 1.3, hi], [-w * 1.3, hi]].map(p => put(p, z)), look, flat([[0, 0], [1, 0], [1, 1], [0, 1]]), STONE, PLAIN); for (const s of [-1, 1]) face([put([w * s, lo], z), put([w * s * 1.3, hi], z), put([w * s * 1.3, hi], F), put([w * s, lo], F)], s < 0 ? left(k) : right(k), flat([[0, 0], [0, 1], [1, 1], [1, 0]]), DARK, PLAIN); face([put([-w, lo], z), put([w, lo], z), put([w, lo], F), put([-w, lo], F)], DOWN, flat([[0, 0], [1, 0], [1, 1], [0, 1]]), DARK, PLAIN); face([put([-w * 1.3, hi], z), put([w * 1.3, hi], z), put([w * 1.3, hi], F), put([-w * 1.3, hi], F)], UP, flat([[0, 0], [1, 0], [1, 1], [0, 1]]), STONE, PLAIN);
    }
    if (E.model) { const { turn = 0, out: away = 0 } = E.model, m = shapes.get(E.model.model), deep = m && turned(m, turn & 3).N[2] * m.S * (E.model.scale ?? 1); if (m) stand(k, E.model, turn + (out < 0 ? 2 : 0), 0, F + out * (away + deep / 2), false); }
    if (E.wings) for (const s of [-1, 1]) {
      const v0 = edge - .2, a = last ? .5 : 0, tall = top(v0 * s), long = last ? max(2, min(7, (tall - g(k, v0 * s, F)) * 1.4)) : 6, m = ceil(long), spot = (t, w) => [(v0 + t * Math.sin(a) + w) * s, F + out * t * Math.cos(a)], end = g(k, ...spot(long, 0)) + .4, H = t => max(g(k, ...spot(t, 0)) + (last ? .4 : .9), tall + (end - tall) * t / long), low = (t, w) => min(g(k, ...spot(t, w)), y) - .5, p = (t, w, h) => { const [v, e] = spot(t, w); return P(k, v, h, e); };
      for (let i = 0; i < m; i++) { const t0 = long * i / m, t1 = long * (i + 1) / m, h0 = H(t0), h1 = H(t1); for (const w of [-.2, .2]) clad([p(t0, w, low(t0, w)), p(t1, w, low(t1, w)), p(t1, w, h1), p(t0, w, h0)], w * s < 0 ? left(k) : right(k), [[t0, low(t0, w) - y], [t1, low(t1, w) - y], [t1, h1 - y], [t0, h0 - y]], skin); clad([p(t0, -.2, h0), p(t1, -.2, h1), p(t1, .2, h1), p(t0, .2, h0)], UP, [[t0, 0], [t1, 0], [t1, .4], [t0, .4]], cap); bar(p(t0, 0, 0), p(t1, 0, 0), .2, min(low(t0, 0), low(t1, 0)), (h0 + h1) / 2); }
      clad([p(long, -.2, low(long, 0)), p(long, .2, low(long, 0)), p(long, .2, H(long)), p(long, -.2, H(long))], look, [[0, 0], [.4, 0], [.4, 1], [0, 1]], skin);
    }
  }
  for (const k of lamps) { const { at: where, colour } = looks[k].lamps, y = f(k, 0), long = where == 'sides' ? .4 : .8, W = wideHalf(q, at(k)); for (const v of where == 'sides' ? [-W * .62, W * .62] : [0]) { const h = y + min(vault(q, at(k), v - .12), vault(q, at(k), v + .12)) - .1, p = [[-long, -.12], [long, -.12], [long, .12], [-long, .12]]; face(p.map(([e, w]) => P(k, v + w, h, e)), DOWN, p.map(() => [.5, .5]), colour ? lin(colour) : TUBE, LIT); } }
  const geometry = new THREE.BufferGeometry(), put = (name, A, a, s, norm) => geometry.setAttribute(name, new THREE.BufferAttribute(new A(a), s, norm)); put('position', Float32Array, pos, 3); put('normal', Int8Array, nor, 4, true); put('fuv', Float32Array, uv, 2); put('cl', Uint8Array, cl, 4); geometry.setIndex(idx); return { geometry, sol };
}

/* Keeps the tunnels on the map in step with the objects and with the ground. tile(key): a loaded tile or null; dress(keys): the ground of these tiles has to be cut again; house(x, z): is there a building; base(x, z): height from which its openings are measured */
export function createTunnels({ group, K, material, ground, tile, dress, house, base, scaleSol, addSol, unSol }) {
  const shown = new Map();
  function takeDown(s) { group.remove(s.mesh); s.mesh.geometry.dispose(); for (const b of s.sol) unSol(b); open(s.q, false); shown.delete(s.q.id); }
  /* the openings in buildings follow from the tunnels, so they are never saved */
  function openDoors(again) {
    const l = new Map(); for (const { q } of shown.values()) passages(q, ground, (x, z, top) => { const i = floor((x + R) / T), j = floor((z + R) / T), k = tileKey(i, j), from = round(base(x, z) / CELL) * CELL, to = ceil((top - from) / CELL); if (to < 1) return; const m = l.get(k) || l.set(k, new Uint16Array(SIDE_ * SIDE_)).get(k); m[floor((z + R - j * T) / CELL) * SIDE_ + floor((x + R - i * T) / CELL)] = min(254, to) << 8; });
    for (const k of new Set([...doors.keys(), ...l.keys()])) { setMask(k, l.get(k), doors); const [i, j] = k.split('_').map(Number); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) again.add(tileKey(i + a, j + b)); }
  }
  return {
    /* the shape of a tunnel that is only being drawn or dragged; one with this id that stands on the map takes it at once, its trench and solids follow with the edit. null when the ground is not loaded */
    preview(o) { const q = planOf(o); if (!tilesOfPlan(q).every(tile)) return null; survey(q, ground, house); const { geometry } = shapeOf(q, ground), s = shown.get(o.id); if (s) { s.mesh.geometry.dispose(); s.mesh.geometry = geometry; s.mesh.position.set(q.X[0] * K(), 0, q.Z[0] * K()); s.mesh.updateMatrix(); } return { q, geometry }; },
    /* the ground of a tile is new or gone */
    forget(key) { for (const s of [...shown.values()]) if (s.tiles.includes(key)) takeDown(s); },
    refresh() { for (const s of [...shown.values()]) takeDown(s); },
    sync() {
      if (!plans.size && !shown.size) return; const again = new Set(); for (const s of [...shown.values()]) if (plans.get(s.q.id) != s.q || !sameStreets(streetsIn.get(s.q.id), s.street)) { takeDown(s); for (const k of s.tiles) again.add(k); }
      for (const q of plans.values()) {
        if (shown.has(q.id)) continue; const tiles = tilesOfPlan(q); if (!tiles.every(tile)) continue; survey(q, ground, house); const { geometry, sol } = shapeOf(q, ground), mesh = new THREE.Mesh(geometry, material()), k = K();
        mesh.position.set(q.X[0] * k, 0, q.Z[0] * k); mesh.scale.setScalar(k); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); scaleSol(sol); addSol({ i: null, tunnel: q.id }, sol, false); open(q, true); shown.set(q.id, { q, mesh, sol, tiles, street: streetsIn.get(q.id) }); for (const k of tiles) again.add(k);
      } if (again.size && (doors.size || [...shown.values()].some(s => s.q.house.includes(1)))) openDoors(again); if (again.size) dress([...again]);
    },
  };
}
