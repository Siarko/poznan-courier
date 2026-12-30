import { CHUNK, SPOT, SPOTS, relief, covers, palette, chunkAt, cornerOf, emptyChunk, copyOf, isShaped, isCovered, tilesUnder } from '../relief.js';
const { abs, floor, ceil, min, max, hypot, exp, cos, atan2, PI } = Math, R = 9000, LOWEST = -20, HIGHEST = 400;
export const SCULPT_NAMES = { raise: 'Podniesienie terenu', lower: 'Obniżenie terenu', smooth: 'Wygładzenie terenu', level: 'Wyrównanie terenu', ramp: 'Rampa', bumps: 'Nierówności', cover: 'Malowanie nawierzchni', restore: 'Przywrócenie terenu' };
/* the same number for the same place, 0 to 1 */
const chance = (x, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const smooth = t => t * t * (3 - 2 * t), wave = (x, z) => { const i = floor(x), j = floor(z), f = smooth(x - i), g = smooth(z - j), a = chance(i, j), b = chance(i + 1, j), c = chance(i, j + 1), d = chance(i + 1, j + 1); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };
export const hills = (x, z) => (wave(x, z) - .5) * 1.4 + (wave(x * 2.3 + 91, z * 2.3 + 17) - .5) * .6;

/* Shaping and painting the ground. settings(): { size: width in metres, power and soft: 0 to 1, height: of levelling or null, shape and surface: what `restore` takes away } */
export function createSculpt({ city, history, settings, changed }) {
  let stroke = null;
  const open = s => { if (!s.open) { s.open = true; history.begin(SCULPT_NAMES[s.tool]); } };
  /* the first change of a chunk in a step makes a new one, because the history keeps the old */
  const own = (s, map, made, fresh, copy, k) => { let c = map.get(k); if (!made.has(k)) { open(s); c = c ? copy(c) : fresh(); map.set(k, c); made.add(k); } return c; };
  const chunk = (s, k) => own(s, relief, s.relief, emptyChunk, copyOf, k), spots = (s, k) => own(s, covers, s.covers, () => new Uint8Array(SPOTS * SPOTS), c => c.slice(), k);
  const lift = (c, q, y, by) => { c.lift[q] += min(HIGHEST, max(LOWEST, y + by)) - y; }, towards = (c, q, goal, a) => { const was = c.hold[q] * (1 - a), all = was + a; c.lift[q] *= 1 - a; c.goal[q] = all > 0 ? (c.goal[q] * was + goal * a) / all : 0; c.hold[q] = min(1, all); };
  const share = (d, r, soft) => { if (d >= r) return 0; const edge = r * (1 - soft); return d <= edge ? 1 : 1 - smooth((d - edge) / (r - edge)); };
  const fixed = (s, x, z) => { const k = Math.round((x + R) / 5) * 4000 + Math.round((z + R) / 5); let v = s.fixed.get(k); if (v == null) { s.fixed.set(k, v = city.fixedAt(x, z)); if (v) s.refused = true; } return v; };
  const grow = (a, b) => a ? [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])] : b;

  /* f(chunk, index in it, height, share, x, z, i) for the points in the area; weigh(x, z): share of the brush, 0 to 1 */
  function shape(s, area, weigh, f, margin = 0) {
    const [x0, z0, x1, z1] = area.map((v, i) => i < 2 ? max(-R, floor(v)) : min(R, ceil(v))), W = x1 - x0 + 1 + 2 * margin, h = city.heights(x0 - margin, z0 - margin, W, z1 - z0 + 1 + 2 * margin); let any = false;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const w = weigh(x, z); if (!(w > 0)) continue; const i = (z - z0 + margin) * W + x - x0 + margin, y = h[i]; if (y !== y || fixed(s, x, z)) continue; const k = chunkAt(x, z), c = chunk(s, k), [u, v] = s.corner.get(k) || s.corner.set(k, cornerOf(k)).get(k); f(c, (z - v) * CHUNK + x - u, y, w, x, z, i, h, W); any = true; }
    if (any) s.shown = grow(s.shown, [x0, z0, x1, z1]);
  }
  function dab(s, x, z, dt) {
    const o = settings(), r = o.size / 2, area = [x - r, z - r, x + r, z + r], weigh = (u, v) => share(hypot(u - x, v - z), r, o.soft), firm = w => 1 - exp(-w * o.power * 8 * dt), speed = 14 * o.power ** 2 * dt;
    if (s.tool == 'raise' || s.tool == 'lower') { const by = speed * (s.tool == 'raise' != s.reverse ? 1 : -1); shape(s, area, weigh, (c, q, y, w) => lift(c, q, y, by * w)); }
    else if (s.tool == 'level') { const goal = o.height ?? s.height; shape(s, area, weigh, (c, q, y, w) => towards(c, q, goal, firm(w))); }
    else if (s.tool == 'bumps') { const L = max(3, min(40, o.size / 4)); shape(s, area, weigh, (c, q, y, w, u, v) => lift(c, q, y, speed * w * hills(u / L + s.seed, v / L - s.seed))); }
    else if (s.tool == 'smooth') { const m = max(1, min(12, Math.round(r / 5))), n = max(1, m >> 1); shape(s, area, weigh, (c, q, y, w, u, v, i, h, W) => { let sum = y, k = 1; for (const [a, b] of [[m, 0], [-m, 0], [0, m], [0, -m], [n, n], [n, -n], [-n, n], [-n, -n]]) { const e = h[i + b * W + a]; if (e === e) { sum += e; k++; } } towards(c, q, sum / k, firm(w)); }, m); }
    else if (s.tool == 'restore') { if (o.shape) { const a = firm; shape(s, area, (u, v) => relief.has(chunkAt(u, v)) ? weigh(u, v) : 0, (c, q, y, w) => { const k = 1 - a(w) > .02 ? 1 - a(w) : 0; c.lift[q] = abs(c.lift[q] * k) < .005 ? 0 : c.lift[q] * k; c.hold[q] = c.hold[q] * k < .002 ? 0 : c.hold[q] * k; }); } if (o.surface) cover(s, x, z, r, o.soft, 0); }
    else if (s.tool == 'cover') cover(s, x, z, r, o.soft, s.colour);
  }
  /* a soft edge of a surface is a scatter of spots */
  function cover(s, x, z, r, soft, colour) {
    const c0 = v => floor((v + R) / SPOT), last = 2 * R / SPOT - 1; let any = false; for (let j = max(0, c0(z - r)); j <= min(last, c0(z + r)); j++) for (let i = max(0, c0(x - r)); i <= min(last, c0(x + r)); i++) {
      const u = (i + .5) * SPOT - R, v = (j + .5) * SPOT - R, w = share(hypot(u - x, v - z), r, soft); if (!w || w < 1 && w <= chance(i, j)) continue; const k = chunkAt(u, v), q = j % SPOTS * SPOTS + i % SPOTS; if ((covers.get(k)?.[q] || 0) == colour) continue; spots(s, k)[q] = colour; any = true;
    } if (any) if (colour) s.painted = grow(s.painted, [x - r, z - r, x + r, z + r]); else s.wiped = true;
  }
  const listOf = (map, made) => [...made].map(k => [k, map.get(k)]);
  function show() {
    const s = stroke; if (!s) return; if (s.shown) { city.showRelief(s.shown); s.shown = null; } if (s.painted) { city.showCovers(s.painted); s.painted = null; }
    if (s.wiped && performance.now() > (s.next || 0)) { s.wiped = false; s.next = performance.now() + 400; city.setCovers(listOf(covers, s.covers)); }
  }
  function finish(s) {
    show(); city.shaping = false; stroke = null; if (!s.open) return s; const surfaces = listOf(covers, s.covers), ground = listOf(relief, s.relief); if (surfaces.length) city.setCovers(surfaces); if (ground.length) city.setRelief(ground, true); changed(); return s;
  }
  const heightAt = (x, z) => city.ground(x * city.scale, z * city.scale) / city.scale;
  /* the shares along a ramp from a to b, with a round end at both */
  function slope(s, a, b) { const o = settings(), r = o.size / 2, dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, at = (x, z) => min(1, max(0, ((x - a.x) * dx + (z - a.z) * dz) / L2)), ya = heightAt(a.x, a.z), yb = heightAt(b.x, b.z); shape(s, [min(a.x, b.x) - r, min(a.z, b.z) - r, max(a.x, b.x) + r, max(a.z, b.z) + r], (x, z) => { const t = at(x, z); return share(hypot(x - a.x - dx * t, z - a.z - dz * t), r, o.soft); }, (c, q, y, w, x, z) => towards(c, q, ya + (yb - ya) * at(x, z), w)); }
  return {
    get stroke() { return stroke; }, heightAt,
    /* p: { x, z } in metres of the map; texture: for `cover` */
    begin(tool, p, { reverse = false, texture = null } = {}) {
      let colour = 0; if (texture) { colour = palette.indexOf(texture) + 1; if (!colour) { if (palette.length > 254) return false; colour = palette.push(texture); } }
      stroke = { tool, reverse, colour, at: p, from: p, height: heightAt(p.x, p.z), seed: Math.random() * 1000 | 0, relief: new Set(), covers: new Set(), fixed: new Map(), corner: new Map(), open: false }; city.shaping = true; return true;
    },
    /* goes on to p for dt seconds; surfaces take the brush at once, heights as long as it is held */
    tick(dt, p) { const s = stroke; if (!s) return; if (s.tool == 'ramp') { s.at = p; return; } const d = hypot(p.x - s.at.x, p.z - s.at.z), n = max(1, min(60, ceil(d / max(.5, settings().size / 6)))); for (let i = 1; i <= n; i++) dab(s, s.at.x + (p.x - s.at.x) * i / n, s.at.z + (p.z - s.at.z) * i / n, dt / n); s.at = p; show(); },
    end() { const s = stroke; if (!s) return null; if (s.tool == 'ramp' && hypot(s.at.x - s.from.x, s.at.z - s.from.z) > 1) slope(s, s.from, s.at); return finish(s); },
    /* the edge of the brush, or of the ramp being drawn, as points of the map */
    edge(p) { const r = settings().size / 2, s = stroke?.tool == 'ramp' ? stroke : null, l = [], a = s ? atan2(s.at.z - s.from.z, s.at.x - s.from.x) : 0; for (let i = 0; i < 64; i++) { const b = a - PI / 2 + i * PI / 32, q = !s ? p : cos(b - a) >= -1e-9 ? s.at : s.from; l.push([q.x + cos(b) * r, q.z + Math.sin(b) * r]); } return l; },
    /* takes the changes of one tile away */
    clear(key, what) { const [i, j] = key.split('_').map(Number), map = what == 'relief' ? relief : covers, l = [...map.keys()].filter(k => tilesUnder(k, false)[0] == key).map(k => [k, null]); if (!l.length) return; history.begin('Cofnięcie zmiany'); what == 'relief' ? city.setRelief(l) : city.setCovers(l); changed(); },
    /* tiles that have changes, with a place in each */
    places(what) { const map = what == 'relief' ? relief : covers, o = new Map(); for (const [k, c] of map) { const [key] = tilesUnder(k, false); if (o.has(key) || !(what == 'relief' ? c.lift.some(v => abs(v) >= .005) || c.hold.some(v => v) : c.some(v => v))) continue; const [x, z] = cornerOf(k); o.set(key, [x + CHUNK / 2, z + CHUNK / 2]); } return [...o]; },
    isShaped, isCovered,
  };
}
