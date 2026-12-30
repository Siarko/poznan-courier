/* How long new parts of the city take to appear after a jump and in a flight, frames of 16 ms without drawing.
   usage: node loading.mjs [page]; NET=120 = delay of a file in ms, MBPS=50 = speed of the network */
import fs from 'fs'; import zlib from 'zlib'; import { open } from './city-page.mjs';
const NET = +(process.env.NET ?? 120), MBPS = +(process.env.MBPS || 50), DATA = new URL('../game/city/data/', import.meta.url), sizes = new Map(), wait = ms => new Promise(r => setTimeout(r, ms));
const { p, close, errors } = await open('', process.argv[2] ?? 'editor.html'); let line = Promise.resolve();
await p.route(/data\/r\d+_\d+\.json/, async route => { const f = route.request().url().match(/r\d+_\d+\.json/)[0]; if (!sizes.has(f)) sizes.set(f, zlib.gzipSync(fs.readFileSync(new URL(f, DATA)), { level: 5 }).length); await wait(NET); const turn = line.then(() => wait(sizes.get(f) * 8 / MBPS / 1e3)); line = turn; await turn; await route.fallback(); });
const watch = ([place, speed, most]) => new Promise(done => {
  const d = demo, c = d.map.city, K = c.scale, start = performance.now(), out = { near: 0, detail: 0, all: 0, worst: 0, blind: 0, ground: 0 }, [x, y, z, heading, pitch] = place.split(',').map(Number); let frames = 0; const costs = []; if (!speed) d.free.goTo({ x, y, z, heading, pitch }); const from = d.cam.position.clone();
  const timer = setInterval(() => {
    const t0 = performance.now(), gone = t0 - start; if (speed) d.cam.position.x = from.x + speed * K * gone / 1000; d.step(.016); costs.push(performance.now() - t0); const p = d.cam.position, s = c.stats(), near = c.progress(p.x, p.z, 700), all = c.progress(p.x, p.z, 2400), here = c.at(p.x, p.z); if (!here?.ok) out.ground = gone; if (near < 1) out.blind += 16;
    if (near >= 1 && !out.near) out.near = gone; if (here?.hi && !out.detail) out.detail = gone; if (all >= 1 && !out.all) out.all = gone; if (!speed && out.all && out.detail && !s.queued && !s.inFlight || gone > most) { clearInterval(timer); costs.sort((a, b) => b - a); out.end = gone; out.worst = costs[0]; out.slow = costs[Math.floor(costs.length / 20)]; done(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round(v)]))); }
  }, 16);
});
await p.evaluate("fly('0,150,200,0,-40')");
for (const place of ['4500,200,-3000,0,-30', '-4000,300,3500,0,-30']) console.log('jump', place, JSON.stringify(await p.evaluate(watch, [place, 0, 60000])));
console.log('flight 600 m/s, 8 s', JSON.stringify(await p.evaluate(watch, ['0,0,0,0,0', 600, 8000]))); if (errors.length) console.log(errors);
await close(); process.exit();
