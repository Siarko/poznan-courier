/* The trial pedestrians and cyclists of the demo: they come after the box is ticked, keep to the ground, do not jump and stay on ways meant for them. usage: node people.mjs; screenshots go to output/people_*.jpg */
import fs from 'fs'; import { open } from './city-page.mjs';
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); };
const VIEWS = { rynek: '-60,33,75,15,-20', wolnosci: '-580,42,215,285,-24', path: '1000,12,-90,60,-14' };
const { p, errors, close } = await open('?traffic=0', '');
try {
  const save = async name => fs.writeFileSync(`output/people_${name}.jpg`, Buffer.from((await p.evaluate('shot()')).split(',')[1], 'base64')), run = f => p.evaluate(f); await p.setViewportSize({ width: 1280, height: 720 });
  await run(`fly('${VIEWS.rynek}')`); await run('demo.step(.05)'); ok('nobody without asking', await run('!demo.people.stats().ready && !demo.people.stats().walkers')); await p.click('#people'); await run('demo.step(.05)'); await p.waitForFunction(() => { demo.step(.02); return demo.people.stats().ready; }, null, { timeout: 60000 });
  for (const [name, place] of Object.entries(VIEWS)) {
    await run(`fly('${place}')`); const r = await run(() => {
      const c = demo.map.city, K = c.scale, last = new Map(), out = { jump: 0, off: 0, wrong: 0, moved: 0, most: 0, over: [] }, spot = (q, w = q.way, t = Math.max(0, q.wait) / 1.2) => [w.x + q.late[0] * t, w.y + q.late[1] * t, w.z + q.late[2] * t];
      for (let i = 0; i < 90; i++) demo.step(.05);
      for (let i = 0; i < 500; i++) { const t = performance.now(); demo.people.update(1 / 20, demo.cam.position.x / K, demo.cam.position.z / K); out.most = Math.max(out.most, performance.now() - t); for (const q of demo.people.all) { if (!q.way) continue; const s = spot(q), was = last.get(q); if (was && Math.hypot(s[0] - demo.cam.position.x / K, s[2] - demo.cam.position.z / K) < 400) { const d = Math.hypot(s[0] - was[0], s[2] - was[2]); if (d < 15) { out.moved += d; if (d > out.jump) out.jump = d; } } last.set(q, s); if (!(q.way.line.allow & (q.use == 'bike' ? 4 : 2))) out.wrong++; if (Number.isNaN(s[1]) || i % 50 == 0 && Math.abs(s[1] - c.ground(s[0] * K, s[2] * K) / K) > 12) out.off++; } }
      return { ...out, ...demo.people.stats() };
    }); ok(name + ': people walk and ride', r.walkers > 30 && r.riders > 8 && r.moved > 500 && !r.wrong && !r.off && r.jump < 1.2, JSON.stringify(r)); await run('demo.step(.02)'); await save(name);
  }
  await p.click('#people'); ok('and go', await run('!demo.people.mesh.visible')); ok('no errors', !errors.length, errors.join(' | '));
} finally { await close(); }
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
