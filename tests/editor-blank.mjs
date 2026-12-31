/* An empty world: the ground, building on it with the usual tools, traffic on a new street, and its own unfinished work. */
import fs from 'fs'; import { open } from './city-page.mjs';
export async function emptying(ok) {
  const { p, errors, close } = await open('?world=blank', 'editor.html'), run = (f, a) => p.evaluate(f, a), save = async name => fs.writeFileSync(`output/editor_blank_${name}.jpg`, Buffer.from((await run('shot()')).split(',')[1], 'base64'));
  try {
    await run("fly('0,60,150,0,-22')"); await save('start'); const s = await run('demo.map.city.stats()'); ok('the empty world loads', s.tileCount > 4 && !s.errors, JSON.stringify(s));
    ok('nothing stands on it', await run(() => { const c = demo.map.city; return !Object.keys(c.lm.L).length && ![...c.tiles.values()].some(t => t.sol?.length); })); ok('the ground is flat', await run(() => { const c = demo.map.city, K = c.scale; return [[0, 0], [300, 41], [-222, 480], [640, -500]].every(([x, z]) => Math.abs(c.H(x * K, z * K) / K - 20) < .02); }));
    ok('no places of Poznań', await run(async () => !(await (await import('./editor/places.js')).findPlaces('okrąglak')).length));
    await run(async () => {
      const { homeOf } = await import('./world.js'), { STREETS } = await import('./street-kinds.js'), l = Object.entries(STREETS).find(q => q[0] == 'local'), sections = at => [{ at, on: 'ground', marked: true, strips: structuredClone(l[1].strips) }], line = (id, ps, y) => ({ id, kind: 'curve', type: 'tertiary', smooth: true, points: ps, sections: sections(ps[0].id) });
      const at = (id, x, z) => ({ id: 'u:' + id, x, z }), x = at('x', 0, 0), n = at('n', 0, -150), e = at('e', 200, 0), s = at('s', 0, 150), w = at('w', -200, 0); demo.history.begin('t');
      /* a ring with a cross inside, as cars keep out of blind streets */
      demo.map.city.setObjects([line('u:a', [w, x, e]), line('u:b', [n, x, s]), line('u:c', [n, at('p', 200, -150), e, at('q', 200, 150), s]), line('u:d', [s, at('r', -200, 150), w, at('t', -200, -150), n]),
        { id: 'u:h', kind: 'building', outline: [[20, 20, 45, 20, 45, 40, 20, 40]], height: 14, floors: 4, wall: 'brick', roof: 'flat', cover: 'felt' }, { id: 'u:t', kind: 'tree', x: -20, z: 25 }, { id: 'u:l', kind: 'lamp', x: -12, z: 12, rot: 90 }]); demo.streets.mend(['u:a', 'u:b', 'u:c', 'u:d']);
    }); await run("fly('0,60,150,0,-22')"); await run(() => demo.insert('landmark:okraglak', -60, -50)); await run("fly('0,60,150,0,-22')"); await run("new Promise(r=>setTimeout(r,2500))"); await save('built');
    ok('the house stands', await run(() => { const c = demo.map.city, K = c.scale; return c.near(30 * K, 30 * K).some(b => b.rings); })); ok('the street is there', await run(() => demo.streets.get('u:a')?.points.length == 3)); ok('a landmark can be put here too', await run(() => [...demo.models.values()].some(m => m.model == 'landmark:okraglak')));
    await run('demo.store()'); const file = await run(async () => { const { encodeEdits } = await import('./edits.js'); return encodeEdits(demo.models, demo.masks); }); ok('the file knows its world', file.world == 'blank' && file.objects.length >= 6 && file.objects.some(q => q.kind == 'junction'), JSON.stringify([file.world, file.map, file.objects.length]));
    await p.goto('http://map.test/editor.html'); await p.waitForFunction(() => window.demo?.map, null, { timeout: 60000 }); ok('Poznań has its own unfinished work', await run(async () => { await demo.map.city.editsReady; return demo.edits.size == 0 && !demo.models.size; }));
    await p.goto('http://map.test/index.html?draft&world=blank#0,30,70,0,-15'); await p.waitForFunction(() => window.demo?.map, null, { timeout: 60000 }); await run("fly('0,30,70,0,-15')"); await run('for(let i=0;i<900;i++)demo.step(1/30)'); await run("fly('0,30,70,0,-15')"); await save('demo');
    const cars = await run('demo.map.cars.stats()'); ok('cars drive in the new world', cars.vehicles > 0 && !(await run('demo.map.cars.err')), JSON.stringify(cars));
  } catch (e) { ok('no exception', false, e.stack); } finally { ok('no errors', !errors.length, errors.join(' | ')); await close(); }
}
