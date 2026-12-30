import { objects as edits } from '../edits.js';
import { planOf, survey, place, tunnelAt, plans, along, STEP } from '../tunnels.js';
const { hypot, cos, sin, PI, min, max, abs, round } = Math, SHORTEST = 6, OUT = 1.5, FAR = 90; // metres that a passage sticks out of a building, the longest one made with one click
export const LIMITS = { width: [2, 30], height: [2.5, 15], depth: [0, 20] };

/* The tool that digs tunnels: two clicks make one, a click on a wall makes a passage through the building, the ends can be dragged, the panel changes the rest. screen(x, z): pixels of a point of the ground or null */
export function createBore({ city, history, changed, note, screen }) {
  let from = null, picked = null, drag = null, next = { width: 6, height: 4.5, shape: 'arch', depth: 0, texture: null, lamps: true };
  const K = () => city.scale, ground = (x, z) => city.ground(x * K(), z * K()) / K(), now = () => edits.get(picked) || null, list = () => [...edits.values()].filter(q => q.kind == 'tunnel');
  const ended = (o, a, b) => ({ ...o, a, b, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, ya: ground(...a), yb: ground(...b) });
  function write(name, id, o) { history.begin(name); city.setObjects([...[...edits.values()].filter(q => q.id != id), ...(o ? [o] : [])]); changed(); }
  /* the way from p along d out of the building that p stands in */
  function leave(p, d) { let last = 0; for (let s = 0; s <= FAR && s - last <= OUT; s += .25) if (city.house(p[0] + d[0] * s, p[1] + d[1] * s)) last = s; return last ? [p[0] + d[0] * (last + OUT), p[1] + d[1] * (last + OUT)] : p; }
  function outside(a, b) { const L = hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; return L < .5 ? [a, b] : [leave(a, [-d[0], -d[1]]), leave(b, d)]; }
  /* both ends of a passage square to the wall under the pointer, or null */
  function through(p) {
    if (!p?.above) return null; let b = null; for (let i = 0; i < 8 && !b; i++) b = city.house(p.x + cos(i * PI / 4) * .4, p.z + sin(i * PI / 4) * .4); if (!b) return null; const k = K(); let d = .6, n = null;
    for (const r of b.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const ax = r[j] / k, az = r[j + 1] / k, dx = r[i] / k - ax, dz = r[i + 1] / k - az, L = hypot(dx, dz) || 1, t = max(0, min(1, ((p.x - ax) * dx + (p.z - az) * dz) / L / L)), e = hypot(p.x - ax - dx * t, p.z - az - dz * t); if (e < d) { d = e; n = [-dz / L, dx / L]; } }
    if (!n) return null; if (!city.house(p.x + n[0], p.z + n[1])) n = [-n[0], -n[1]]; const end = leave([p.x + n[0], p.z + n[1]], n); return hypot(end[0] - p.x, end[1] - p.z) < 2 ? null : [[p.x - n[0] * OUT, p.z - n[1] * OUT], end];
  }
  function tell(o) { const q = survey(planOf(o), ground, city.house); if (q.house.includes(1)) return note('Powstał przejazd przez budynek. Szerokość, wysokość i przekrój zmienisz w panelu.'); const n = q.cover.reduce((s, v) => s + v, 0); if (!n) note('Nad tunelem jest za mało ziemi, więc powstał otwarty wykop. Podnieś teren albo zwiększ zagłębienie.'); }
  function dig(a, b) { if (hypot(b[0] - a[0], b[1] - a[1]) < SHORTEST) { note(`Tunel musi mieć co najmniej ${SHORTEST} m. Kliknij dalej.`); return null; } const id = 'u:' + Date.now().toString(36) + round(Math.random() * 1e6).toString(36), o = ended({ id, kind: 'tunnel', ...next }, a, b); picked = id; write('Tunel', id, o); tell(o); return id; }
  const nearEnd = at => { let best = null, d = 16; for (const o of list()) for (const end of ['a', 'b']) { const p = screen(...o[end]), e = p ? hypot(p[0] - at.x, p[1] - at.y) : 1e9; if (e < d) { d = e; best = { id: o.id, end }; } } return best; };
  return {
    dig, get picked() { return now(); }, get from() { return from; }, get drag() { return drag; }, get look() { return now() || next; },
    pick(id) { picked = edits.get(id)?.kind == 'tunnel' ? id : null; from = null; },
    /* p: point of the map under the pointer, at: the pointer */
    down(p, at) {
      const e = !from && nearEnd(at); if (e) { picked = e.id; drag = { ...e, p: null, x: at.x, y: at.y }; return; } if (!p) return; const hit = !from && tunnelAt(p.x, p.z, .5); if (hit) { picked = hit.id; return; }
      if (!from) { const l = through(p); if (l) return void dig(...l); picked = null; from = [p.x, p.z]; return; } if (dig(...outside(from, [p.x, p.z]))) from = null;
    },
    to(p, at) { if (drag && p && (drag.p || hypot(at.x - drag.x, at.y - drag.y) > 4)) drag.p = [p.x, p.z]; },
    up() { const d = drag; drag = null; if (!d?.p) return; const o = now(), other = o[d.end == 'a' ? 'b' : 'a']; if (hypot(d.p[0] - other[0], d.p[1] - other[1]) < SHORTEST) return note(`Tunel musi mieć co najmniej ${SHORTEST} m.`); const [p, q] = outside(other, d.p), made = d.end == 'a' ? ended(o, q, p) : ended(o, p, q); write('Przesunięcie wlotu', o.id, made); tell(made); },
    /* false when there was nothing to give up */
    cancel() { const had = drag || from || picked; drag = from = null; if (had) picked = null; return !!had; },
    set(change, name = 'Zmiana tunelu') { for (const k in LIMITS) if (k in change) change[k] = min(LIMITS[k][1], max(LIMITS[k][0], change[k])); next = { ...next, ...change }; const o = now(); if (o) { const made = { ...o, ...change }; write(name, o.id, made); if ('depth' in change || 'height' in change) tell(made); } },
    remove(id = picked) { if (!edits.has(id)) return; if (id == picked) picked = null; write('Usunięcie tunelu', id, null); },
    /* mouths move with the ground that was just shaped; joins the step of the history that is already open */
    follow() { let moved = false; const l = [...edits.values()].map(o => { if (o.kind != 'tunnel') return o; const q = ended(o, o.a, o.b); if (abs(q.ya - o.ya) < .05 && abs(q.yb - o.yb) < .05) return o; moved = true; return q; }); if (moved) city.setObjects(l); },
    /* length, length under the ground and steepest slope in per cent */
    measure(o) { let q = plans.get(o.id) || planOf(o); if (!q.cover) q = survey(planOf(o), ground, city.house); const c = q.cover, sum = l => l.reduce((s, v) => s + v, 0) * STEP, L = hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]); return { L, under: sum(c), house: sum(q.house), slope: (abs(o.yb - o.ya) / L + 1.5 * o.depth / q.run) * 100 }; },
    /* closed loops to draw, in world units; p: where the pointer is, above: it is well over the ground */
    marks(p) {
      const loops = [], k = K(), lift = .25, point = (x, z) => [x * k, (ground(x, z) + lift) * k, z * k], ring = (c, r) => { const l = []; for (let i = 0; i < 24; i++) l.push(...point(c[0] + cos(i * PI / 12) * r, c[1] + sin(i * PI / 12) * r)); loops.push(l); };
      const strip = o => { const q = planOf(o), n = max(2, min(60, round(q.L / 2))), l = []; for (const s of [-1, 1]) for (let i = 0; i <= n; i++) l.push(...point(...place(q, q.L * (s < 0 ? i : n - i) / n, s * q.half))); loops.push(l); };
      const o = now(), shown = o && drag?.p ? { ...o, [drag.end]: drag.p } : o; for (const q of list()) if (q != o) for (const e of ['a', 'b']) if (screen(...q[e])) ring(q[e], 1); if (shown) { strip(shown); ring(shown.a, 1.2); ring(shown.b, 1.2); }
      if (from) { ring(from, 1.2); if (p && hypot(p.x - from[0], p.z - from[1]) > 1) { const [a, b] = outside(from, [p.x, p.z]); strip({ ...next, a, b }); } } else if (!drag && !shown) { const l = through(p); if (l) strip({ ...next, a: l[0], b: l[1] }); } return loops;
    },
  };
}
