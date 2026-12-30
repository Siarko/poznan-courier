import * as THREE from 'three';
import { STEP, EDGE, modern, planOf, vault, floorAt, floorHalf, wideHalf, sectionAt, sharesAt, survey, open, plans, tilesOfPlan, roofed as isRoofed, passages } from './tunnels.js';
import { T, R, OWN, WALL, ROOF as TILES, groundColor } from './tile.js'; import { textures, doors, setMask, tileKey, CELL, SIDE as SIDE_ } from './edits.js'; import { builtOf } from './built-textures.js'; import { repeatOf } from './surface.js';
const { min, max, abs, floor, ceil, round, hypot, exp } = Math, lin = h => [1, 3, 5].map(i => 255 * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const PLAIN = 5, LIT = 15, UV = 1 / 26, PAVING = lin('#6d6c6a'), STONE = lin('#a8a196'), CONCRETE = lin('#8f8b84'), TUBE = lin('#fff1d6'), LAMPS = 8, COPING = .8, SIDE = .4, FRAME = .9; // metres between the lamps, width of the stones along the edges, how far the front stands before the vault, how much of it is above the vault in a building
const skinOf = key => { const t = textures.get(key), b = builtOf(key); if (t) return { layer: OWN + t.slot, colour: [255, 255, 255], size: repeatOf(key) }; if (!b) return { layer: PLAIN, colour: CONCRETE, size: [26, 26] }; return { layer: b.layer, colour: b.use == 'wall' ? WALL[b.m][0] : b.use == 'roof' ? TILES[b.roof][0] : lin(groundColor(key) || '#888888'), size: repeatOf(key) }; };

/* the mesh of a surveyed tunnel, in metres from its first frame, and its solids in metres of the map */
export function shapeOf(q, ground) {
  const pos = [], nor = [], uv = [], cl = [], idx = [], sol = [], { L, n, o } = q, X0 = q.X[0], Z0 = q.Z[0], skin = skinOf(modern(o).texture), at = k => min(L, k * STEP), over = k => isRoofed(q, k), g = (k, v, e = 0) => ground(q.X[k] + q.RX[k] * v + q.AX[k] * e, q.Z[k] + q.RZ[k] * v + q.AZ[k] * e), f = (k, v) => floorAt(q, at(k), v, ground);
  /* frame k, v to the right, height y, e metres ahead */
  const P = (k, v, y, e = 0) => [q.X[k] + q.RX[k] * v + q.AX[k] * e - X0, y, q.Z[k] + q.RZ[k] * v + q.AZ[k] * e - Z0];
  /* daylight reaches some metres in, lamps light the rest */
  const reach = new Float32Array(n + 1).fill(1e9); for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= n; i++) { const k = pass ? n - i : i, p = pass ? k + 1 : k - 1; reach[k] = !over(k) ? 0 : min(reach[k], (reach[p] ?? (q.cover[k] ? 1e9 : 0)) + STEP); }
  const lamps = []; if (modern(o).lamps) for (let u = LAMPS / 2; u < L; u += LAMPS) { const k = round(u / STEP); if (over(k) && reach[k] > 1) lamps.push(k); }
  const lit = Float32Array.from(reach, (d, k) => min(1, .16 + .84 * exp(-d / 7) + min(1, lamps.reduce((s, l) => s + exp(-(((l - k) * STEP / 3.2) ** 2)), 0)) * .5));
  /* facing: a direction the front of the face looks at */
  function face(p, facing, t, colour, layer, dark = null) {
    const a = p[1].map((v, i) => v - p[0][i]), b = p[2].map((v, i) => v - p[0][i]); let m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const flip = m[0] * facing[0] + m[1] * facing[1] + m[2] * facing[2] < 0, len = hypot(...m) || 1; m = m.map(v => v / len * (flip ? -127 : 127)); const s = pos.length / 3;
    p.forEach((c, i) => { pos.push(...c); nor.push(...m, 0); uv.push(...t[i]); const d = dark ? dark[i] : 1; cl.push(round(colour[0] * d), round(colour[1] * d), round(colour[2] * d), layer); }); for (let i = 1; i + 1 < p.length; i++) flip ? idx.push(s, s + i + 1, s + i) : idx.push(s, s + i, s + i + 1);
  }
  const UP = [0, 1, 0], right = k => [q.RX[k], 0, q.RZ[k]], left = k => [-q.RX[k], 0, -q.RZ[k]], ahead = k => [q.AX[k], 0, q.AZ[k]], back = k => [-q.AX[k], 0, -q.AZ[k]], wall = (a, b) => [a / skin.size[0], b / skin.size[1]], plain = l => l.map(c => c.map(v => v * UV));
  /* solid box from frame a to frame b, across from v0 to v1 */
  const box = (a, b, v0, v1, y0, y1, e0 = 0, e1 = 0) => { const p = P(a, (v0 + v1) / 2, 0, e0), r = P(b, (v0 + v1) / 2, 0, e1), dx = r[0] - p[0], dz = r[2] - p[2], l = hypot(dx, dz) || 1; sol.push({ x: X0 + (p[0] + r[0]) / 2, z: Z0 + (p[2] + r[2]) / 2, y0, y1, hx: (v1 - v0) / 2, hz: l / 2, s: dx / l, c: dz / l }); };
  const lay = (k, v) => { const y = f(k, v), up = g(k, v); return up - y >= EDGE ? y : q.forced[k] || q.house[k] ? max(y, up) + .03 : y - .1; }, half = Float64Array.from(q.X, (_, k) => floorHalf(q, at(k)));
  for (let k = 0; k < n; k++) {
    const e = k + 1, u0 = at(k), u1 = at(e), roof = over(k) && over(e), dark = [lit[k], lit[e], lit[e], lit[k]], h0 = half[k], h1 = half[e], m = max(2, ceil(h0 + h1)), y0 = f(k, 0), y1 = f(e, 0);
    for (let i = 0; i < m; i++) { const a = i / m * 2 - 1, b = (i + 1) / m * 2 - 1; face([P(k, h0 * a, lay(k, h0 * a)), P(e, h1 * a, lay(e, h1 * a)), P(e, h1 * b, lay(e, h1 * b)), P(k, h0 * b, lay(k, h0 * b))], UP, plain([[u0, h0 * a], [u1, h1 * a], [u1, h1 * b], [u0, h0 * b]]), PAVING, PLAIN, dark); }
    if (roof) {
      const l = sharesAt(q, u0, u1), a = sectionAt(q, u0, l), b = sectionAt(q, u1, l); let w = 0;
      for (const i of [0, a.length - 1]) face([P(k, a[i][0], y0 - .4), P(e, b[i][0], y1 - .4), P(e, b[i][0], y1 + b[i][1]), P(k, a[i][0], y0 + a[i][1])], i ? left(k) : right(k), [wall(u0, -.4), wall(u1, -.4), wall(u1, 0), wall(u0, 0)], skin.colour, skin.layer, dark);
      for (let i = 0; i + 1 < a.length; i++) { const dv = a[i + 1][0] - a[i][0], dy = a[i + 1][1] - a[i][1], s = hypot(dv, dy), R = right(k), t = abs(dv) > abs(dy) ? .85 : 1; if (s < 1e-6 && hypot(b[i + 1][0] - b[i][0], b[i + 1][1] - b[i][1]) < 1e-6) continue; face([P(k, a[i][0], y0 + a[i][1]), P(e, b[i][0], y1 + b[i][1]), P(e, b[i + 1][0], y1 + b[i + 1][1]), P(k, a[i + 1][0], y0 + a[i + 1][1])], [R[0] * dy, -dv, R[2] * dy], [wall(u0, w), wall(u1, w), wall(u1, w + s), wall(u0, w + s)], skin.colour, skin.layer, dark.map(v => v * t)); w += s; }
      if (!q.cover[k] || !q.cover[e]) { // the outside shows where the tube stands out of a building or of the ground
        const w0 = wideHalf(q, u0) + COPING - .02, w1 = wideHalf(q, u1) + COPING - .02, t0 = y0 + q.H[k] + FRAME - .02, t1 = y1 + q.H[e] + FRAME - .02, low = (k, v, y) => min(g(k, v), y) - .4; face([P(k, -w0, t0), P(e, -w1, t1), P(e, w1, t1), P(k, w0, t0)], UP, [wall(u0, 0), wall(u1, 0), wall(u1, 2 * w1), wall(u0, 2 * w0)], skin.colour, skin.layer);
        for (const s of [-1, 1]) face([P(k, w0 * s, low(k, w0 * s, y0)), P(e, w1 * s, low(e, w1 * s, y1)), P(e, w1 * s, t1), P(k, w0 * s, t0)], s < 0 ? left(k) : right(k), [wall(u0, 0), wall(u1, 0), wall(u1, q.H[e]), wall(u0, q.H[k])], skin.colour, skin.layer); if (y0 > g(k, 0) + EDGE || y1 > g(e, 0) + EDGE) face([P(k, -w0, y0 - .4), P(e, -w1, y1 - .4), P(e, w1, y1 - .4), P(k, w0, y0 - .4)], [0, -1, 0], plain([[u0, 0], [u1, 0], [u1, 1], [u0, 1]]), STONE, PLAIN);
      }
    } else for (const s of [-1, 1]) {
      const v0 = h0 * s, v1 = h1 * s, a = f(k, v0), b = f(e, v1), w0 = v0 + COPING * s, w1 = v1 + COPING * s, t0 = max(g(k, v0), g(k, w0)) + .12, t1 = max(g(e, v1), g(e, w1)) + .12; if (max(g(k, v0) - a, g(e, v1) - b) < EDGE) continue;
      face([P(k, v0, a - .4), P(e, v1, b - .4), P(e, v1, t1), P(k, v0, t0)], s < 0 ? right(k) : left(k), [wall(u0, -.4), wall(u1, -.4), wall(u1, t1 - b), wall(u0, t0 - a)], skin.colour, skin.layer, dark);
      face([P(k, v0, t0), P(e, v1, t1), P(e, w1, t1), P(k, w0, t0)], UP, plain([[u0, 0], [u1, 0], [u1, 1], [u0, 1]]), STONE, PLAIN); face([P(k, w0, g(k, w0) - .4), P(e, w1, g(e, w1) - .4), P(e, w1, t1), P(k, w0, t0)], s < 0 ? left(k) : right(k), plain([[u0, 0], [u1, 0], [u1, .5], [u0, .5]]), STONE, PLAIN);
    }
    /* solids of two metres each */
    if (k % 4) continue; const end = min(n, k + 4); for (let a = k; a < end;) {
      const top = over(a) && over(a + 1); let b = a + 1; while (b < end && (over(b) && over(b + 1)) == top) b++; const ya = f(a, 0), yb = f(b, 0), lowest = min(ya, yb), highest = max(ya + q.H[a], yb + q.H[b]), w = top ? max(wideHalf(q, at(a)), wideHalf(q, at(b))) : max(half[a], half[b]);
      for (const s of [-1, 1]) { const up = top ? highest + .4 : min(g(a, w * s), g(b, w * s)) + .12, down = min(f(a, w * s), f(b, w * s)); if (up - down > .5) box(a, b, s < 0 ? -w - .5 : w, s < 0 ? -w : w + .5, down - .5, up); }
      if (top) { const l = sharesAt(q, at(a), at(b)), p = sectionAt(q, at(a), l), r = sectionAt(q, at(b), l); for (let i = 0; i + 1 < l.length; i++) if (p[i + 1][0] - p[i][0] > .01) box(a, b, min(p[i][0], r[i][0]), max(p[i + 1][0], r[i + 1][0]), lowest + min(p[i][1], p[i + 1][1], r[i][1], r[i + 1][1]), highest + .4); if (q.forced[a] && lowest > g(a, 0) + EDGE) box(a, b, -w, w, lowest - .5, lowest); } a = b;
    }
  }
  /* the fronts: a wall around the opening, up to the ground behind it; an end deep in the ground is closed */
  for (let k = 0; k <= n; k++) for (const out of [-1, 1]) {
    if (!over(k) || k + out >= 0 && k + out <= n && over(k + out)) continue; const u = at(k), l = sharesAt(q, u, u), ring = sectionAt(q, u, l), y = f(k, 0), look = out < 0 ? back(k) : ahead(k);
    if (q.cover[k] && (k + out < 0 || k + out > n)) { const b = wideHalf(q, u); face(ring.map(([v, h]) => P(k, v, y + h)), look.map(v => -v), ring.map(([v, h]) => wall(v + b, h)), skin.colour, skin.layer, ring.map(() => lit[k])); box(k, k, -b, b, y - .5, y + q.H[k], out < 0 ? -.3 : 0, out < 0 ? 0 : .3); continue; }
    const wide = wideHalf(q, u), foot = half[k], own = !q.cover[k], F = out * SIDE, B = -out * .7, upper = ring.filter((p, i) => i && p[0] - ring[i - 1][0] > 1e-6 || i + 1 < ring.length && ring[i + 1][0] - p[0] > 1e-6), marks = [...new Set([-wide - COPING, ...ring.map(p => p[0]), ...Array.from({ length: max(1, ceil(2 * wide) - 1) }, (_, i, m = max(1, ceil(2 * wide) - 1)) => -wide + 2 * wide * (i + 1) / (m + 1)), wide + COPING].map(v => round(v * 1e4) / 1e4))].sort((a, b) => a - b);
    const top = v => own ? y + q.H[k] + FRAME : max(g(k, v, F), g(k, v), g(k, v, B)) + .35, curve = (l, v) => { let i = 1; while (i < l.length - 1 && l[i][0] < v - 1e-4) i++; const [a, ya] = l[i - 1], [b, yb] = l[i]; return ya + (yb - ya) * max(0, min(1, (v - a) / (b - a || 1))); }, under = v => curve(upper, v), sill = v => { const i = v < 0 ? ring.findIndex(p => p[0] <= -wide + 1e-4) : ring.findLastIndex(p => p[0] >= wide - 1e-4), l = v < 0 ? ring.slice(0, i + 1).reverse() : ring.slice(i).reverse(); return curve(l, v); }, bulge = wide - foot > .02;
    for (let i = 0; i + 1 < marks.length; i++) {
      const v0 = marks[i], v1 = marks[i + 1], mid = (v0 + v1) / 2, solid = abs(mid) > wide, a0 = solid ? -1 : under(v0), a1 = solid ? -1 : under(v1), t = max(top(v0), top(v1)), edge = mid < 0 ? -wide : wide;
      face([P(k, v0, y + a0, F), P(k, v1, y + a1, F), P(k, v1, t, F), P(k, v0, t, F)], look, [wall(v0 + wide, a0), wall(v1 + wide, a1), wall(v1 + wide, t - y), wall(v0 + wide, t - y)], skin.colour, skin.layer);
      if (!solid) face([P(k, v0, y + a0, F), P(k, v1, y + a1, F), P(k, v1, y + a1), P(k, v0, y + a0)], [0, -1, 0], [wall(v0, 0), wall(v1, 0), wall(v1, SIDE), wall(v0, SIDE)], skin.colour, skin.layer, [.8, .8, .8, .8]);
      else { const h = under(edge); face([P(k, edge, y - 1, F), P(k, edge, y - 1), P(k, edge, y + h), P(k, edge, y + h, F)], mid < 0 ? right(k) : left(k), [wall(0, -1), wall(SIDE, -1), wall(SIDE, h), wall(0, h)], skin.colour, skin.layer); }
      if (bulge && abs(mid) > foot && !solid) { const s0 = sill(v0), s1 = sill(v1); face([P(k, v0, y - 1, F), P(k, v1, y - 1, F), P(k, v1, y + s1, F), P(k, v0, y + s0, F)], look, [wall(v0 + wide, -1), wall(v1 + wide, -1), wall(v1 + wide, s1), wall(v0 + wide, s0)], skin.colour, skin.layer); face([P(k, v0, y + s0, F), P(k, v1, y + s1, F), P(k, v1, y + s1), P(k, v0, y + s0)], UP, [wall(v0, 0), wall(v1, 0), wall(v1, SIDE), wall(v0, SIDE)], skin.colour, skin.layer); }
      face([P(k, v0, t, F), P(k, v1, t, F), P(k, v1, t, B), P(k, v0, t, B)], UP, plain([[v0, 0], [v1, 0], [v1, 1], [v0, 1]]), STONE, PLAIN); const low = v => own && !solid ? y + q.H[k] : g(k, v, B) - .6; face([P(k, v0, low(v0), B), P(k, v1, low(v1), B), P(k, v1, t, B), P(k, v0, t, B)], out < 0 ? ahead(k) : back(k), plain([[v0, 0], [v1, 0], [v1, 1], [v0, 1]]), STONE, PLAIN);
      for (const [v, w] of [[v0, -1], [v1, 1]]) if (i == (w < 0 ? 0 : marks.length - 2)) face([P(k, v, y - 1, F), P(k, v, y - 1, B), P(k, v, t, B), P(k, v, t, F)], w < 0 ? left(k) : right(k), plain([[0, 0], [1, 0], [1, 1], [0, 1]]), STONE, PLAIN); box(k, k, v0, v1, y + min(a0, a1), t, min(F, B), max(F, B));
    }
  }
  for (const k of lamps) { const y = f(k, 0) + vault(q, at(k), 0) - .1, p = [[-.8, -.12], [.8, -.12], [.8, .12], [-.8, .12]]; face(p.map(([e, v]) => P(k, v, y, e)), [0, -1, 0], p.map(() => [.5, .5]), TUBE, LIT); }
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
      if (!plans.size && !shown.size) return; const again = new Set(); for (const s of [...shown.values()]) if (plans.get(s.q.id) != s.q) { takeDown(s); for (const k of s.tiles) again.add(k); }
      for (const q of plans.values()) {
        if (shown.has(q.id)) continue; const tiles = tilesOfPlan(q); if (!tiles.every(tile)) continue; survey(q, ground, house); const { geometry, sol } = shapeOf(q, ground), mesh = new THREE.Mesh(geometry, material()), k = K();
        mesh.position.set(q.X[0] * k, 0, q.Z[0] * k); mesh.scale.setScalar(k); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); scaleSol(sol); addSol({ i: null, tunnel: q.id }, sol, false); open(q, true); shown.set(q.id, { q, mesh, sol, tiles }); for (const k of tiles) again.add(k);
      } if (again.size && (doors.size || [...shown.values()].some(s => s.q.house.includes(1)))) openDoors(again); if (again.size) dress([...again]);
    },
  };
}
