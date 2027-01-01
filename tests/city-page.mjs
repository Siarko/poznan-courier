/* Opens a page of the map (the demo by default); edits: contents to serve instead of data/edits.json; the editor starts without changes unless they are given. In the page: fly(place) waits until the city around it is loaded, shot() returns a JPEG. */
import fs from 'fs'; import { launch } from './browser.mjs';
const NOTHING = '{"version":2,"objects":[]}';
export async function open(query = '', page = '', edits = page == 'editor.html' ? NOTHING : null) {
  const b = await launch(), p = await b.newPage({ viewport: { width: 960, height: 540 } }), errors = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() == 'error' && errors.push(m.text().slice(0, 300)));
  await p.route('**/*', r => {
    const u = new URL(r.request().url()); if (u.pathname.includes('three.module')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('node_modules/three/build/three.module.min.js') }); if (u.host != 'map.test') return r.abort();
    if (edits && u.pathname == '/data/edits.json') return r.fulfill({ contentType: 'application/json', body: edits }); const n = u.pathname.slice(1) || 'index.html', file = n.startsWith('game/') ? '../' + n : '../game/city/' + n; if (!fs.existsSync(file)) return r.fulfill({ status: n == 'favicon.ico' ? 204 : 404 }); return r.fulfill({ contentType: n.endsWith('.js') ? 'text/javascript' : n.endsWith('.json') ? 'application/json' : n.endsWith('.png') ? 'image/png' : n.endsWith('.css') ? 'text/css' : 'text/html', body: fs.readFileSync(file) });
  });
  await p.addInitScript(() => {
    window.__test = 1;
    window.fly = async place => { const [x, y, z, heading, pitch] = place.split(',').map(Number), d = demo, c = d.map.city; d.free.goTo({ x, y, z, heading, pitch }); await d.map.cars?.load; for (let i = 0, end = performance.now() + 9e4; performance.now() < end; i++) { const p = d.cam.position; for (let k = 0; k < 6; k++) c.update(p.x, p.z, 0, 0, true); const s = c.stats(); if (c.progress(p.x, p.z, 900) >= 1 && !s.inFlight && !s.queued && i > 30) return; await new Promise(r => setTimeout(r, 15)); } throw new Error('the city did not load: ' + c.err + JSON.stringify(c.stats())); };
    window.shot = () => { demo.draw(); return document.getElementById('c').toDataURL('image/jpeg', .85); };
  });
  await p.goto('http://map.test/' + page + query); await p.waitForFunction(() => window.demo?.map, null, { timeout: 60000 }); return { p, errors, close: () => b.close() };
}
