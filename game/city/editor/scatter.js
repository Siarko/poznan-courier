import * as THREE from 'three';
import { hits, polyIn } from '../solids.js';
import { objects as edits } from '../edits.js';
import { isCurve, after } from '../roads.js';
const { random, sqrt, cos, sin, PI, min, max, hypot, ceil, floor, round, abs } = Math, MOST = 400, BESIDE = 1; // things in one stroke; metres kept from the edge of a street

/* A brush that puts many small things on the ground, or with `wipe` takes the same kinds away. Written as one step when the button is released.
   settings(): { size: width of the brush, gap: metres between things, vary: 0 to 1, clear: keep off streets, buildings and water, mix: entries of the library } */
export function createScatter({ scene, city, objects, library, note, settings }) {
  let stroke = null, waiting = null; const M = new THREE.Matrix4();
  const ground = (x, z) => city.ground(x * city.scale, z * city.scale) / city.scale, keysAround = (p, r) => { const s = new Set(); for (const u of [-r, 0, r]) for (const v of [-r, 0, r]) s.add(floor((p.x + u + 9000) / 500) + '_' + floor((p.z + v + 9000) / 500)); return [...s]; };
  const keyOf = o => { const e = library.entryFor(objects.template(o) || {}); return e && e.type + ':' + e.key; };
  /* streets, paths and tracks around: [ax, az, bx, bz, half width] */
  function streetsAt(key, s) {
    let l = s.streets.get(key); if (l) return l; l = []; s.streets.set(key, l); const seen = new Set(), [i, j] = key.split('_').map(Number), x0 = i * 500 - 9000 - 60, z0 = j * 500 - 9000 - 60, take = q => {
      if (seen.has(q.id)) return; seen.add(q.id); const e = edits.get(q.id), c = e ? after(e) : q; if (!c?.points || c.sections.every(s => s.on == 'tunnel')) return; const wide = max(...c.sections.map(s => s.strips.reduce((a, b) => a + b.width, 0))) / 2 + BESIDE; for (let n = 1; n < c.points.length; n++) { const a = c.points[n - 1], b = c.points[n]; if (a.in && a.in == b.in) continue; if (max(a.x, b.x) > x0 && min(a.x, b.x) < x0 + 620 && max(a.z, b.z) > z0 && min(a.z, b.z) < z0 + 620) l.push([a.x, a.z, b.x, b.z, wide]); }
    }; for (const k of objects.loaded()) { const [u, v] = k.split('_').map(Number); if (abs(u - i) < 2 && abs(v - j) < 2) objects.curves(k).forEach(take); } for (const e of edits.values()) if (isCurve(e) && e.kind) take(e); return l;
  }
  function isFree(s, x, z) {
    const K = city.scale, y = ground(x, z); if (city.W(x * K, z * K) > y * K) return false; for (const b of city.near(x * K, z * K)) if (b.rings ? polyIn(b, x * K, z * K) : b.vx && hits(b, x * K, (y + 1) * K, z * K, 0, city.lm)) return false;
    for (const [ax, az, bx, bz, w] of streetsAt(floor((x + 9000) / 500) + '_' + floor((z + 9000) / 500), s)) { const dx = bx - ax, dz = bz - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (hypot(ax + dx * t - x, az + dz * t - z) < w) return false; } return true;
  }
  /* what stands around already keeps its distance from the new things */
  function standing(s, p, r) { for (const k of keysAround(p, r)) { if (s.known.has(k)) continue; const l = objects.list(k); if (!l) continue; s.known.add(k); for (const o of l) if (!o.k && !o.fixed && o.kind != 'building' && o.kind != 'fence') s.there.push(o); } }
  function put(s, x, z, o) {
    const e = s.mix[floor(random() * s.mix.length)], q = { ...library.templateOf(e), x, z, y: null, rot: round(random() * 3600) / 10 }, scale = round((1 + (random() * 2 - 1) * o.vary) * 100) / 100; if (scale != 1 && e.type != 'landmarks') q.scale = scale; s.list.push(q); const K = city.scale, body = q.kind == 'model' ? null : city.sample(q); if (!body) return;
    const a = -q.rot * PI / 180, m = M.makeRotationY(a).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x * K, ground(x, z) * K, z * K); body.mesh.matrix.premultiply(m); body.mesh.matrixWorldNeedsUpdate = true; scene.add(body.mesh); s.bodies.push(body);
  }
  function dab(s, p) {
    const o = settings(), r = o.size / 2; standing(s, p, r + o.gap); if (s.wipe) { for (const q of s.there) if (!s.doomed.has(q.id) && hypot(q.x - p.x, q.z - p.z) < r && s.keys.has(keyOf(q))) s.doomed.set(q.id, q); return; }
    const tries = min(60, ceil(r * r / o.gap / o.gap * 4)); for (let i = 0; i < tries; i++) { if (s.list.length >= MOST) { if (!s.full) note(`Jedno pociągnięcie stawia najwyżej ${MOST} rzeczy. Puść przycisk i zacznij następne.`); s.full = true; return; } const a = random() * 2 * PI, d = sqrt(random()) * r, x = p.x + cos(a) * d, z = p.z + sin(a) * d; if (s.list.some(q => hypot(q.x - x, q.z - z) < o.gap) || s.there.some(q => hypot(q.x - x, q.z - z) < o.gap)) continue; if (o.clear && !isFree(s, x, z)) continue; put(s, x, z, o); }
  }
  const drop = l => { for (const b of l) { scene.remove(b.mesh); b.dispose(); } };
  return {
    get stroke() { return stroke; },
    begin(p, wipe = false) { const { mix } = settings(); if (!mix.length) return false; stroke = { mix, wipe, keys: new Set(mix.map(e => e.type + ':' + e.key)), at: p, list: [], bodies: [], there: [], known: new Set(), doomed: new Map(), streets: new Map() }; dab(stroke, p); return true; },
    to(p) { const s = stroke; if (!s) return; const d = hypot(p.x - s.at.x, p.z - s.at.z), step = max(1, settings().size / 3); if (d < step) return; const n = min(30, ceil(d / step)); for (let i = 1; i <= n; i++) dab(s, { x: s.at.x + (p.x - s.at.x) * i / n, z: s.at.z + (p.z - s.at.z) * i / n }); s.at = p; },
    /* returns how many things were added or taken away */
    end() {
      const s = stroke; stroke = null; if (!s) return 0; if (s.wipe) { if (s.doomed.size) objects.remove([...s.doomed.values()], 'Usunięcie pędzlem'); return -s.doomed.size; } if (!s.list.length) return 0; if (waiting) drop(waiting.bodies);
      const tiles = [...city.tiles.values()]; objects.add(s.list, 'Rozsypanie'); waiting = { bodies: s.bodies, until: performance.now() + 2e4, tiles: [...new Set(s.list.map(q => floor((q.x + 9000) / 500) + '_' + floor((q.z + 9000) / 500)))].map(k => tiles.find(t => t.i + '_' + t.j == k)).filter(Boolean) }; return s.list.length;
    },
    cancel() { if (stroke) drop(stroke.bodies); stroke = null; },
    /* the pictures of new things go once their tiles have them */
    tick() { if (!waiting) return; const now = [...city.tiles.values()]; if (performance.now() > waiting.until || waiting.tiles.every(t => !now.includes(t) || !objects.tileFor({ tile: t.i + '_' + t.j }))) { drop(waiting.bodies); waiting = null; } },
    /* places of what would be taken away, in metres */
    get doomed() { return stroke?.wipe ? [...stroke.doomed.values()] : []; },
  };
}
