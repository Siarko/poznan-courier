import { pre } from './pre.mjs'; import { tools } from './lib2.mjs'; import { SLAB } from './editor-pose.mjs';
/* Drives up a tilted slab from the atlas, stops on it and jumps off its end. usage: node test.mjs ramp */
export default async q => {
  const { p, shot } = q; await pre(p); const L = await tools(q); await p.evaluate("game.setTime(1);game.combat.begin('free');run(.2,{})"); await L.fill(0, 2600, 600); let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, JSON.stringify(info)); };
  const at = await p.evaluate(slab => {
    const c = game.city, K = c.scale; let best = null; for (let x = -350; x < 350; x += 14) for (let z = 1650; z < 2350; z += 14) { let lo = 1e9, hi = -1e9, free = true; for (let i = -20; i <= 20 && free; i += 5) for (let j = -40; j <= 60 && free; j += 5) { const y = c.ground((x + i) * K, (z + j) * K); lo = Math.min(lo, y); hi = Math.max(hi, y); if (!c.at((x + i) * K, (z + j) * K)?.ok || c.W((x + i) * K, (z + j) * K) > y - 1 || c.near((x + i) * K, (z + j) * K).length) free = false; } if (free && (!best || hi - lo < best[2])) best = [x, z, hi - lo]; }
    const { N } = slab, cells = new Uint8Array(N[0] * N[1] * N[2]).fill(0); for (let k = 1; k < N[2] - 1; k++) for (let y = 1; y < N[1] - 1; y++) for (let x = 1; x < N[0] - 1; x++) cells[(k * N[1] + y) * N[0] + x] = 4; c.setShape('slab', { ...slab, cells }); return best;
  }, SLAB); console.log('place', at);
  for (const [rot, pitch, roll] of [[0, 12, 0], [40, 18, 0], [90, 0, 14], [20, 10, 6]]) {
    await p.evaluate(([x, z, rot, pitch, roll]) => { const m = { model: 'slab', x, z, y: null, rot, pitch, roll, scale: 2.5 }; game.city.addModel('ramp', m); }, [at[0], at[1], rot, pitch, roll]); await p.waitForFunction(at => { for (let i = 0; i < 5; i++) game.city.update(at[0] * 1.3, at[1] * 1.3, 0, 0, true); return game.city.lm.L['u-ramp']?.ready; }, at, { timeout: 60000 });
    const r = await p.evaluate(async ([x, z, rot, pitch, roll]) => {
      const { matrixOf } = await import('./city/pose.js'), g = game, s = g.st, K = g.city.scale, l = g.city.lm.L['u-ramp'], m = matrixOf({ rot, pitch, roll }), n = [m[1], m[4], m[7]], len = Math.hypot(n[0], n[2]), up = [-n[0] / len, -n[2] / len], h = Math.atan2(up[0], up[1]), top = (a, b) => l.gy + (1 / n[1]) - (n[0] * (a - x) + n[2] * (b - z)) / n[1];
      const go = (from, v) => { const X = (x - up[0] * from) * K, Z = (z - up[1] * from) * K; g.place(X, Z, h); s.p.y = g.groundH(X, Z, (l.gy + 12) * K) + .62; g.basis(); s.v.set(up[0] * v, 0, up[1] * v); };
      go(28, 16); let off = [9, -9], slope = 0, slow = 99, high = 0, on = 0; for (let t = 0; t < 300; t++) { run(1 / 60, { gas: s.v.length() < 17 ? .8 : 0 }); const a = s.p.x / K, b = s.p.z / K, d = (a - x) * up[0] + (b - z) * up[1], e = s.p.y / K - top(a, b); high = Math.max(high, s.p.y / K - l.gy); slow = Math.min(slow, s.v.length()); if (d > 4 && d < 9) { on++; off = [Math.min(off[0], e), Math.max(off[1], e)]; slope = Math.asin(g.f.y) * 57.3; } if (d > 26) break; }
      const jump = s.p.y / K - l.gy; go(-6, 0); run(2.5, { hand: 1 }); window.seen = s.p.y / K - top(s.p.x / K, s.p.z / K); return { on, off, slope, want: Math.acos(n[1]) * 57.3, slow, high, jump, rest: window.seen };
    }, [at[0], at[1], rot, pitch, roll]); await shot('ramp_' + rot);
    ok(`rot ${rot} pitch ${pitch} roll ${roll}: the car climbs it like a road`, r.on > 8 && r.off[0] > .2 && r.off[1] < 1.1 && Math.abs(r.slope - r.want) < 5 && r.slow > 9 && r.high > 1.5, r); ok('and stands on it', r.rest > .2 && r.rest < .9, r.rest);
  }
  console.log(bad ? bad + ' failed' : 'all passed');
};
