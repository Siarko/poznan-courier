/* Part of editor.mjs: moving around the map must feel the same at every height and angle. */
import { open } from './city-page.mjs';
export async function moving(ok) {
  const { p, close, errors } = await open('', 'editor.html'), run = (f, a) => p.evaluate(f, a); await p.setViewportSize({ width: 1280, height: 720 });
  const calm = (n = 40) => run(n => { for (let i = 0; i < n; i++) demo.step(.05); }, n), at = () => run('demo.cam.position.toArray().map(v => v / demo.map.city.scale)'), gap = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), table = [];
  try {
    ok('no fog hides the city from afar', await run('!demo.scene.fog'));
    await run("document.body.classList.remove('shelf')"); await p.mouse.move(640, 400);
    for (const [h, pitch] of [[25, -20], [60, -10], [60, -60], [200, -30], [600, -15], [600, -70], [1500, -45]]) {
      const place = `20,${h},60,0,${pitch}`; await run(place => fly(place), place).catch(e => { if (!/did not load/.test(e.message)) throw e; }); const goTo = () => run(place => { const [x, y, z, heading, pitch] = place.split(',').map(Number); demo.free.goTo({ x, y, z, heading, pitch }); demo.free.v.set(0, 0, 0); }, place); await goTo();
      const ways = [await at()]; for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, -100); await calm(); ways.push(await at()); } const steps = ways.slice(1).map((q, i) => gap(q, ways[i]));
      await p.mouse.wheel(0, 100); await calm(); const back = gap(await at(), ways[3]) / steps[3]; await goTo();
      await p.keyboard.down('d'); await calm(20); const from = await at(); await calm(20); const speed = gap(await at(), from); await p.keyboard.up('d'); await goTo();
      const before = await at(); await p.keyboard.down('Shift'); await p.mouse.down({ button: 'middle' }); await run("window.held = demo.app.pointAt(demo.wayOf({ clientX: 640, clientY: 400 }))"); await p.mouse.move(840, 400, { steps: 4 }); const dragged = gap(await at(), before), slip = await run('(held.clone().project(demo.cam).x + 1) * innerWidth / 2 - 840'); await p.mouse.up({ button: 'middle' }); await p.keyboard.up('Shift'); await p.mouse.move(640, 400);
      table.push({ h, pitch, steps, back, speed, dragged, slip });
    }
    for (const q of table) console.log('   ', q.h, 'm', q.pitch + '°', 'notches', q.steps.map(v => v.toFixed(1)).join(' '), 'back', q.back.toFixed(2), 'keys', q.speed.toFixed(0) + ' m/s', 'drag 200 px', q.dragged.toFixed(1), 'slip', q.slip.toFixed(1) + ' px');
    ok('each notch is a similar share of the last one', table.every(q => q.steps.slice(1).every((v, i) => v / q.steps[i] > .5 && v / q.steps[i] < 1.3)), '');
    ok('a notch back undoes a notch', table.every(q => Math.abs(q.back) < .3)); ok('higher means faster', table.every((q, i) => !i || q.h <= table[i - 1].h || q.speed > table[i - 1].speed));
    ok('a dragged point stays under the pointer', table.every(q => Math.abs(q.slip) < 3));
    { await run("demo.free.goTo({ x: 0, y: 80, z: 200, heading: 0, pitch: -40 })"); const a = await at(); await p.keyboard.down('w'); await calm(20); await p.keyboard.up('w'); await calm(); const b = await at(); ok('W without the mouse keeps the height', Math.abs(b[1] - a[1]) < .1 && a[2] - b[2] > 20, [a, b]); }
    { /* the small map */
      await run("document.getElementById('movesClose').click()"); await p.mouse.move(640, 300); await p.waitForFunction(() => { demo.draw(); const c = document.getElementById('miniMap'); return c.getContext('2d').getImageData(c.width / 4, c.height / 4, 1, 1).data[1] > 50; }); await p.screenshot({ path: 'output/editor_mini.jpg', type: 'jpeg', quality: 88 });
      const view = p.viewportSize(), jumpy = []; await run("window.jumps = 0; new MutationObserver(l => { jumps += l.length; }).observe(document.getElementById('mini'), { attributeFilter: ['class'] })");
      for (const height of [620, 800, 1000]) for (const shelf of [true, false]) for (const [u, v] of [[.5, .03], [.5, .5], [.5, .97], [.03, .5], [.97, .03]]) {
        await p.setViewportSize({ width: 1500, height }); await run(on => document.body.classList.toggle('shelf', on), shelf); await p.mouse.move(1000, 200); await p.waitForTimeout(250); const b = await p.locator('#mini').boundingBox(); await run('jumps = 0');
        for (let i = 0; i < 8; i++) { await p.mouse.move(b.x + b.width * u + i % 2, b.y + b.height * v); await p.waitForTimeout(40); } const c = await p.locator('#mini').boundingBox(), n = await run('jumps'); if (n != 1 || c.width < 400 || c.y < 46 || c.y + c.height > height - 28) jumpy.push([height, shelf, u, v, n, Math.round(c.width), Math.round(c.y)].join(' '));
      }
      ok('it grows once wherever the pointer enters it', !jumpy.length, jumpy.join(' | ')); await run("document.body.classList.add('shelf')"); await p.setViewportSize(view); await p.mouse.move(900, 200); await p.waitForTimeout(250);
      const box = () => p.locator('#mini').boundingBox(), small = await box(); await p.mouse.move(small.x + 60, small.y + small.height - 60); await p.waitForTimeout(400); const large = await box(); ok('the small map grows under the pointer', small.width < 200 && large.width > 500 && await run('demo.minimap.big'), [small.width, large.width]);
      const on = (x, z) => [large.x + large.width * (x + 9000) / 18000, large.y + large.height * (z + 9000) / 18000]; await p.mouse.move(...on(1700, 0)); await run('demo.draw()'); await p.screenshot({ path: 'output/editor_mini_big.jpg', type: 'jpeg', quality: 90 }); await p.mouse.wheel(0, -300); await p.waitForTimeout(100); await run('demo.draw()'); await p.screenshot({ path: 'output/editor_mini_zoom.jpg', type: 'jpeg', quality: 90 });
      for (const [name, notches] of [['near', 6], ['close', 20]]) { for (let i = 0; i < notches; i++) await p.mouse.wheel(0, -100); const from = Date.now(); await p.waitForFunction(() => { demo.minimap.draw(); return !demo.minimap.busy; }, null, { polling: 30 }); console.log('    map', name, await run('[Math.round(demo.minimap.view.wide), demo.minimap.sharp.size, [...demo.minimap.sharp.values()].at(-1)?.S].join()'), Date.now() - from, 'ms'); await run('demo.draw()'); await p.screenshot({ path: `output/editor_mini_${name}.jpg`, type: 'jpeg', quality: 90 }); }
      ok('close up the map is drawn from the data', await run("demo.minimap.sharp.size > 3 && [...demo.minimap.sharp.values()].every(q => q.bmp) && [...demo.minimap.sharp.values()].at(-1).S >= 512")); for (let i = 0; i < 26; i++) await p.mouse.wheel(0, 100); await p.waitForFunction(() => demo.minimap.view.wide == 18000);
      await p.mouse.click(...on(1700, 0)); const spot = await run('[demo.app.pointAt(demo.wayOf({ clientX: innerWidth / 2, clientY: innerHeight / 2 })).x / demo.map.city.scale, demo.app.pointAt(demo.wayOf({ clientX: innerWidth / 2, clientY: innerHeight / 2 })).z / demo.map.city.scale]'); ok('a click takes the view there', Math.hypot(spot[0] - 1700, spot[1]) < 150, spot); await p.waitForTimeout(400); ok('and the map is small again', !await run('demo.minimap.big') && (await box()).width < 200);
    }
  } catch (e) { ok('move: no exception', false, e.stack); } finally { ok('move: no errors', !errors.length, errors.join(' | ')); await close(); }
}
