import * as THREE from 'three';
import { STEP, ROOF, EDGE, place, vault, floorAt, covered, survey, open, plans, tilesOfPlan, roofed as isRoofed, passages } from './tunnels.js';
import { T, R, OWN, WALL, ROOF as TILES, groundColor } from './tile.js'; import { textures, doors, setMask, tileKey, CELL, SIDE as SIDE_ } from './edits.js'; import { builtOf } from './built-textures.js'; import { repeatOf } from './surface.js';
const { min, max, abs, floor, ceil, round, hypot, exp } = Math, lin = h => [1, 3, 5].map(i => 255 * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const PLAIN = 5, LIT = 15, UV = 1 / 26, PAVING = lin('#6d6c6a'), STONE = lin('#a8a196'), CONCRETE = lin('#8f8b84'), TUBE = lin('#fff1d6'), LAMPS = 8, COPING = .8, SIDE = .4, FRAME = .9; // metres between the lamps, width of the stones along the edges, how far the front stands before the vault, how much of it is above the vault in a building
const skinOf = key => { const t = textures.get(key), b = builtOf(key); if (t) return { layer: OWN + t.slot, colour: [255, 255, 255], size: repeatOf(key) }; if (!b) return { layer: PLAIN, colour: CONCRETE, size: [26, 26] }; return { layer: b.layer, colour: b.use == 'wall' ? WALL[b.m][0] : b.use == 'roof' ? TILES[b.roof][0] : lin(groundColor(key) || '#888888'), size: repeatOf(key) }; };

/* the mesh of a tunnel, in metres from its first mouth, and its solids in metres of the map */
export function shapeOf(q, ground) {
  const pos = [], nor = [], uv = [], cl = [], idx = [], sol = [], { L, half, h, o } = q, skin = skinOf(o.texture), n = ceil(L / STEP), at = k => min(L, k * STEP), g = (u, v) => ground(...place(q, u, v)), f = (u, v) => floorAt(q, u, v, ground), P = (u, v, y) => { const [x, z] = place(q, u, v); return [x - q.ax, y, z - q.az]; };
  /* daylight reaches some metres in, lamps light the rest */
  const reach = new Float32Array(n + 1).fill(1e9); for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= n; i++) { const k = pass ? n - i : i, p = pass ? k + 1 : k - 1; reach[k] = !isRoofed(q, k) ? 0 : min(reach[k], (reach[p] ?? 0) + STEP); }
  const lamps = []; if (o.lamps) for (let u = LAMPS / 2; u < L; u += LAMPS) if (isRoofed(q, round(u / STEP)) && reach[round(u / STEP)] > 1) lamps.push(u);
  const shade = u => { const d = reach[min(n, round(u / STEP))], near = lamps.reduce((s, l) => s + exp(-(((l - u) / 3.2) ** 2)), 0); return min(1, .16 + .84 * exp(-d / 7) + min(1, near) * .5); };
  /* facing: a direction the front of the face looks at */
  function face(p, facing, t, colour, layer, dark = p.map(() => 1)) {
    const a = p[1].map((v, i) => v - p[0][i]), b = p[2].map((v, i) => v - p[0][i]); let m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const flip = m[0] * facing[0] + m[1] * facing[1] + m[2] * facing[2] < 0, len = hypot(...m) || 1; m = m.map(v => v / len * (flip ? -127 : 127)); const s = pos.length / 3;
    p.forEach((c, i) => { pos.push(...c); nor.push(...m, 0); uv.push(...t[i]); cl.push(...colour.map(v => round(v * dark[i])), layer); }); for (let i = 1; i + 1 < p.length; i++) flip ? idx.push(s, s + i + 1, s + i) : idx.push(s, s + i, s + i + 1);
  }
  const UP = [0, 1, 0], right = [-q.uz, 0, q.ux], left = right.map(v => -v), ahead = [q.ux, 0, q.uz], back = ahead.map(v => -v), wall = (a, b) => [a / skin.size[0], b / skin.size[1]];
  /* solid box: along the tunnel from u0 to u1, across from v0 to v1 */
  const box = (u0, u1, v0, v1, y0, y1) => { const [x, z] = place(q, (u0 + u1) / 2, (v0 + v1) / 2); sol.push({ x, z, y0, y1, hx: (v1 - v0) / 2, hz: (u1 - u0) / 2, s: q.ux, c: q.uz }); };
  const across = max(2, ceil(o.width)), lay = (u, v) => { const y = f(u, v), up = g(u, v); return up - y >= EDGE ? y : q.house[round(u / STEP)] ? up + .03 : y - .1; };
  const arc = []; { const m = q.spring < h ? 10 : 1; for (let i = 0; i <= m; i++) { const v = m == 1 ? half * (i * 2 - 1) : -half * Math.cos(Math.PI * i / m); arc.push([v, vault(q, v)]); } }
  for (let k = 0; k < n; k++) {
    const u0 = at(k), u1 = at(k + 1), s0 = shade(u0), s1 = shade(u1), roofed = isRoofed(q, k) && isRoofed(q, k + 1), dark = [s0, s1, s1, s0];
    for (let i = 0; i < across; i++) { const v0 = -half + o.width * i / across, v1 = v0 + o.width / across; face([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => P(u, v, lay(u, v))), UP, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(c => c.map(v => v * UV)), PAVING, PLAIN, dark); }
    for (const e of [-1, 1]) {
      const v = half * e, y0 = f(u0, v), y1 = f(u1, v), inward = e < 0 ? right : left;
      const t0 = roofed ? y0 + q.spring : max(g(u0, v), g(u0, v + COPING * e)) + .12, t1 = roofed ? y1 + q.spring : max(g(u1, v), g(u1, v + COPING * e)) + .12; if (!roofed && max(g(u0, v) - y0, g(u1, v) - y1) < EDGE) continue;
      face([P(u0, v, y0 - .4), P(u1, v, y1 - .4), P(u1, v, t1), P(u0, v, t0)], inward, [wall(u0, -.4), wall(u1, -.4), wall(u1, t1 - y1), wall(u0, t0 - y0)], skin.colour, skin.layer, dark);
      if (roofed) continue; const w = v + COPING * e, low = [g(u0, w) - .4, g(u1, w) - .4]; face([P(u0, v, t0), P(u1, v, t1), P(u1, w, t1), P(u0, w, t0)], UP, [[u0, 0], [u1, 0], [u1, 1], [u0, 1]].map(c => c.map(v => v * UV)), STONE, PLAIN); face([P(u0, w, low[0]), P(u1, w, low[1]), P(u1, w, t1), P(u0, w, t0)], e < 0 ? left : right, [[u0, 0], [u1, 0], [u1, .5], [u0, .5]].map(c => c.map(v => v * UV)), STONE, PLAIN);
    }
    if (roofed) for (let i = 0; i + 1 < arc.length; i++) { const [v0, a0] = arc[i], [v1, a1] = arc[i + 1], y0 = f(u0, 0), y1 = f(u1, 0); face([P(u0, v0, y0 + a0), P(u1, v0, y1 + a0), P(u1, v1, y1 + a1), P(u0, v1, y0 + a1)], [0, -1, 0], [wall(u0, v0 + half + q.spring), wall(u1, v0 + half + q.spring), wall(u1, v1 + half + q.spring), wall(u0, v1 + half + q.spring)], skin.colour, skin.layer, dark.map(v => v * .85)); }
    if (roofed && (q.house[k] || q.house[k + 1])) { // the outside shows where the passage stands out of a slanting wall
      const w = half + COPING - .02, t0 = f(u0, 0) + h + FRAME - .02, t1 = f(u1, 0) + h + FRAME - .02; face([P(u0, -w, t0), P(u1, -w, t1), P(u1, w, t1), P(u0, w, t0)], UP, [wall(u0, 0), wall(u1, 0), wall(u1, 2 * w), wall(u0, 2 * w)], skin.colour, skin.layer);
      for (const e of [-1, 1]) face([P(u0, w * e, g(u0, w * e) - .4), P(u1, w * e, g(u1, w * e) - .4), P(u1, w * e, t1), P(u0, w * e, t0)], e < 0 ? left : right, [wall(u0, 0), wall(u1, 0), wall(u1, h), wall(u0, h)], skin.colour, skin.layer);
    }
    /* solids of two metres each */
    if (k % 4) continue; const e = min(n, k + 4); for (let a = k; a < e;) {
      let b = a + 1; const over = k => isRoofed(q, k) && isRoofed(q, k + 1), top = over(a); while (b < e && over(b) == top) b++; const p0 = at(a), p1 = at(b), lowest = min(f(p0, 0), f(p1, 0)), highest = max(f(p0, 0), f(p1, 0));
      for (const w of [-1, 1]) { const v = half * w, up = top ? highest + h + .4 : min(g(p0, v), g(p1, v)) + .12, down = min(f(p0, v), f(p1, v)); if (up - down > .5) box(p0, p1, w < 0 ? -half - .5 : half, w < 0 ? -half : half + .5, down - .5, up); }
      if (top) for (let i = 0; i + 1 < arc.length; i++) box(p0, p1, arc[i][0], arc[i + 1][0], lowest + min(arc[i][1], arc[i + 1][1]), highest + h + .4); a = b;
    }
  }
  /* the fronts: a wall above the opening, up to the ground behind it */
  for (let k = 0; k < n; k++) {
    if (isRoofed(q, k) == isRoofed(q, k + 1)) continue; const out = isRoofed(q, k + 1) ? -1 : 1, u = at(out > 0 ? k : k + 1), inHouse = q.house[out > 0 ? k : k + 1], front = u + out * SIDE, behind = u - out * .7, y = f(u, 0), marks = [...new Set([-half - COPING, ...arc.map(p => p[0]), ...Array.from({ length: across - 1 }, (_, i) => -half + o.width * (i + 1) / across), half + COPING])].sort((a, b) => a - b);
    const top = v => inHouse ? y + h + FRAME : max(g(front, v), g(u, v), g(behind, v)) + .35, under = v => { const i = max(1, arc.findIndex(p => p[0] >= v - 1e-6)), [v0, a0] = arc[i - 1], [v1, a1] = arc[i]; return a0 + (a1 - a0) * (v - v0) / (v1 - v0); }, look = out < 0 ? back : ahead;
    for (let i = 0; i + 1 < marks.length; i++) {
      const v0 = marks[i], v1 = marks[i + 1], mid = (v0 + v1) / 2, solid = abs(mid) > half, a0 = solid ? -1 : under(v0), a1 = solid ? -1 : under(v1), t = max(top(v0), top(v1));
      face([P(front, v0, y + a0), P(front, v1, y + a1), P(front, v1, t), P(front, v0, t)], look, [wall(v0 + half, a0), wall(v1 + half, a1), wall(v1 + half, t - y), wall(v0 + half, t - y)], skin.colour, skin.layer);
      if (!solid) face([P(front, v0, y + a0), P(front, v1, y + a1), P(u, v1, y + a1), P(u, v0, y + a0)], [0, -1, 0], [wall(v0, 0), wall(v1, 0), wall(v1, SIDE), wall(v0, SIDE)], skin.colour, skin.layer, [.8, .8, .8, .8]); else face([P(front, mid < 0 ? -half : half, y - 1), P(u, mid < 0 ? -half : half, y - 1), P(u, mid < 0 ? -half : half, y + q.spring), P(front, mid < 0 ? -half : half, y + q.spring)], mid < 0 ? right : left, [wall(0, -1), wall(SIDE, -1), wall(SIDE, q.spring), wall(0, q.spring)], skin.colour, skin.layer);
      face([P(front, v0, t), P(front, v1, t), P(behind, v1, t), P(behind, v0, t)], UP, [[v0, 0], [v1, 0], [v1, 1], [v0, 1]].map(c => c.map(v => v * UV)), STONE, PLAIN); const low = v => inHouse && !solid ? y + h : g(behind, v) - .6; face([P(behind, v0, low(v0)), P(behind, v1, low(v1)), P(behind, v1, t), P(behind, v0, t)], out < 0 ? ahead : back, [[v0, 0], [v1, 0], [v1, 1], [v0, 1]].map(c => c.map(v => v * UV)), STONE, PLAIN);
      for (const [v, w] of [[v0, mid - 1], [v1, mid + 1]]) if (abs(v) > half) face([P(front, v, y - 1), P(behind, v, y - 1), P(behind, v, t), P(front, v, t)], w < 0 ? left : right, [[0, 0], [1, 0], [1, 1], [0, 1]].map(c => c.map(v => v * UV)), STONE, PLAIN); box(min(front, behind), max(front, behind), v0, v1, y + min(a0, a1), t);
    }
  }
  for (const u of lamps) { const y = f(u, 0) + h - .1, p = [[u - .8, -.12], [u + .8, -.12], [u + .8, .12], [u - .8, .12]]; face(p.map(([a, b]) => P(a, b, y)), [0, -1, 0], p.map(() => [.5, .5]), TUBE, LIT); }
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
    /* the ground of a tile is new or gone */
    forget(key) { for (const s of [...shown.values()]) if (s.tiles.includes(key)) takeDown(s); },
    refresh() { for (const s of [...shown.values()]) takeDown(s); },
    sync() {
      if (!plans.size && !shown.size) return; const again = new Set(); for (const s of [...shown.values()]) if (plans.get(s.q.id) != s.q) { takeDown(s); for (const k of s.tiles) again.add(k); }
      for (const q of plans.values()) {
        if (shown.has(q.id)) continue; const tiles = tilesOfPlan(q); if (!tiles.every(tile)) continue; survey(q, ground, house); const { geometry, sol } = shapeOf(q, ground), mesh = new THREE.Mesh(geometry, material()), k = K();
        mesh.position.set(q.ax * k, 0, q.az * k); mesh.scale.setScalar(k); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); scaleSol(sol); addSol({ i: null, tunnel: q.id }, sol, false); open(q, true); shown.set(q.id, { q, mesh, sol, tiles }); for (const k of tiles) again.add(k);
      } if (again.size && (doors.size || [...shown.values()].some(s => s.q.house.includes(1)))) openDoors(again); if (again.size) dress([...again]);
    },
  };
}
