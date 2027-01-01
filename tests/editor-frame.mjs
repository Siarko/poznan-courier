/* A part of editor.mjs: a small frame drawn over a thing selects whatever a click there selects, and a large one leaves nothing out. */
import { open } from './city-page.mjs';
const VIEWS = { square: '0,90,70,0,-50', low: '0,24,45,0,-12', high: '-300,420,300,0,-60', far: '400,150,500,-30,-22' };
export async function framing(ok, only = process.env.W?.split(',')) {
  const { p, close, errors } = await open('', 'editor.html'), run = (f, a) => p.evaluate(f, a); await p.setViewportSize({ width: 1280, height: 720 });
  const drag = async (a, b) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 4 }); await p.mouse.up(); }, calm = () => run(async () => { for (let i = 0; i < 4; i++) { demo.tick(); await new Promise(r => setTimeout(r, 60)); } });
  try {
    for (const [name, place] of Object.entries(VIEWS).filter(v => !only || only.includes(v[0]))) {
      await run(`fly('${place}')`); await run("demo.setMode('objects');demo.setTool('select');demo.draw()");
      const r = await run(async () => {
        const seen = {}, lost = [], had = {}; let n = 0, most = 0; for (let y = 50; y < 700; y += 26) for (let x = 20; x < 1270; x += 26) { const way = demo.wayOf({ clientX: x, clientY: y }); let q = demo.targetAt(way); if (q?.wait) { await demo.objects.loadTile(q.wait); q = demo.targetAt(way); } if (!q?.o) continue; n++; const { id, kind } = q.o; if (had[id]) continue; had[id] = 1; seen[kind] = (seen[kind] || 0) + 1; const t0 = performance.now(), l = await demo.frame([x - 8, y - 8, x + 8, y + 8]); most = Math.max(most, performance.now() - t0); if (!l.some(o => o.id == id)) lost.push(`${kind} ${id} ${x},${y}`); }
        const t0 = performance.now(), all = new Set((await demo.frame([0, 0, 1280, 720])).map(o => o.id)), whole = performance.now() - t0; return { seen, lost, most, whole, all: all.size, out: Object.keys(had).filter(id => !all.has(id)) };
      }); console.log('   ', name, JSON.stringify(r.seen), 'small frame', r.most.toFixed(0), 'ms, whole view', r.whole.toFixed(0), 'ms,', r.all, 'objects'); ok(`${name}: a small frame selects what a click does`, !r.lost.length, r.lost.slice(0, 12).join(' | ')); ok(`${name}: a large frame leaves nothing out`, !r.out.length, r.out.slice(0, 8).join(' '));
    }
    /* a tile whose objects were not read yet, which only a click used to read */
    await run("fly('-300,420,300,0,-60')"); await run("demo.setTool('select')"); await drag([500, 60], [760, 200]); await calm(); ok('the mouse selects far from the camera', await run('demo.selected().length') > 20, await run('demo.selected().length')); await run('demo.tick();demo.draw();demo.tick();demo.draw()'); await p.screenshot({ path: 'output/editor_frame_far.jpg', type: 'jpeg', quality: 85 });
    const streets = await run(async () => { demo.setMode('roads'); const S = demo.streets, lost = []; let n = 0; for (let y = 60; y < 700; y += 40) for (let x = 40; x < 1260; x += 40) { const at = S.touch(demo.wayOf({ clientX: x, clientY: y })); if (!at) continue; const k = `${Math.floor((at.x + 9000) / 500)}_${Math.floor((at.z + 9000) / 500)}`; await S.load(k); const l = S.under(at).filter(id => S.get(id) && !S.get(id).shape); if (!l.length) continue; n++; await S.frame([x - 8, y - 8, x + 8, y + 8]); const got = S.many.length ? S.many : [S.picked]; for (const id of l) if (!got.includes(id)) lost.push(`${id} ${x},${y}`); } S.cancel(); return { n, lost }; });
    ok('a frame selects the streets and bridges that a click does', streets.n > 20 && !streets.lost.length, streets.n + ' ' + streets.lost.slice(0, 8).join(' | '));
  } catch (e) { ok('no exception', false, e.stack); } finally { ok('no errors', !errors.length, errors.join(' | ')); await close(); }
}
