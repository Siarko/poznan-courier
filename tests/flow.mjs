/* Traffic without a browser: where the cars are, how many stand, and what they do wrong.
   usage: node flow.mjs [minutes] [place] */
import fs from 'node:fs'; import { loadTraffic, PLACES, TIMES } from './traffic-lib.mjs';
const { T, st } = await loadTraffic(), { E } = T.net();
const deg = new Map(); for (const e of E) for (const n of [e.a, e.b]) deg.set(n, (deg.get(n) || 0) + 1);
const daily = JSON.parse(fs.readFileSync(new URL('../game/city/data/flow.json', import.meta.url)));
const min = +process.argv[2] || 2, dt = 1 / 30;
for (const [name, [x, z]] of Object.entries(PLACES)) if (!process.argv[3] || process.argv[3] == name) for (const [tn, t] of TIMES) {
  T.setTime(t); T.reset(); st.p.set(x, 500, z); const last = new WeakMap(); let uturn = 0, dead = 0, seen = 0, stop = [0, 0, 0, 0], all = [0, 0, 0, 0], over = 0, quiet = 0, jam = 0, slides = 0, spins = 0, moved = 0, worst = 0, sharpest = 0, was = new WeakMap(), ms = 0, frames = 0;
  for (let f = 0; f < min * 60 / dt; f++) {
    const a = performance.now(); T.update(dt); ms += performance.now() - a; frames++;
    for (const c of T.cars) { const l = last.get(c); if (l && l[0] == c.e && l[1] != c.d) uturn++; if (!l || l[0] != c.e) last.set(c, [c.e, c.d]); else l[1] = c.d;
      const w = was.get(c); if (w && w[3]) { const step = Math.hypot(c.x - w[0], c.z - w[1]) - Math.max(c.v, w[4]) * dt, spin = Math.abs(Math.atan2(Math.sin(c.a - w[2]), Math.cos(c.a - w[2]))) * 57.3; moved++; if (step > .3) slides++; if (spin > 8) spins++; worst = Math.max(worst, step); sharpest = Math.max(sharpest, spin); } was.set(c, [c.x, c.z, c.a, !!c.ax, c.v]); }
    if (f % 30 || f < 20 / dt) continue; const by = new Map();
    for (const c of T.cars) { seen++; all[c.e.c]++; const s = c.v < .3; if (s) stop[c.e.c]++; if (deg.get(c.d > 0 ? c.e.b : c.e.a) == 1) dead++; if (daily[c.e.i * 2] + daily[c.e.i * 2 + 1] < 60) quiet++; if (s && c.e.c == 3) by.set(c.e.i, (by.get(c.e.i) || 0) + 1); }
    for (const n of by.values()) if (n > 2) jam++; for (let i = 0; i < T.cars.length; i++) for (let j = 0; j < i; j++) { const p = T.cars[i], q = T.cars[j]; if (Math.abs(p.x - q.x) < 2 && Math.abs(p.z - q.z) < 2 && Math.abs(p.y - q.y) < 2) over++; }
  }
  const s = (frames * dt - 20), pc = (a, b) => (100 * a / (b || 1)).toFixed(0) + '%';
  console.log(name.padEnd(11), tn.padEnd(9), 'cars', (seen / s).toFixed(0).padStart(3), '| by class', all.map(v => pc(v, seen)).join(' '), '| standing', all.map((v, i) => pc(stop[i], v)).join(' '), '| on streets under 600/day', pc(quiet, seen), '| heading into a dead end', (dead / s).toFixed(1), '| U-turns/min', (uturn / min).toFixed(1), '| side-street queues', (jam / s).toFixed(2), '| overlapping pairs', (over / s).toFixed(1), '| position jumps over 30 cm / car min', (slides / (moved * dt / 60 || 1)).toFixed(2), 'worst', worst.toFixed(1), 'm | turns over 8° a frame / car min', (spins / (moved * dt / 60 || 1)).toFixed(2), 'worst', sharpest.toFixed(0) + '° | ms', (ms / frames).toFixed(3));
}
