/* Draws the picture of the whole city for the small map in the editor from the finished tiles.
   usage: node overview.mjs; writes game/city/data/overview.webp, north at the top, SIDE pixels for 18 km */
import fs from 'fs'; import { open } from './city-page.mjs';
const SIDE = 2880, { p, close, errors } = await open('', 'index.html');
const url = await p.evaluate(async SIDE => {
  const { drawGround, tileData } = await import('./tile.js'), out = new OffscreenCanvas(SIDE, SIDE), o = out.getContext('2d'), N = 36, S = SIDE / N, FINE = 320, one = new OffscreenCanvas(FINE, FINE), g = one.getContext('2d'); o.imageSmoothingQuality = 'high';
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const D = await tileData('./', i, j); drawGround(g, FINE, D); const k = FINE / 5000; g.setTransform(k, 0, 0, k, 0, 0);
    for (const b of D?.b || []) { g.beginPath(); for (let q = 9; q < b.length; q++) { const r = b[q]; g.moveTo(r[0], r[1]); for (let n = 2; n < r.length; n += 2) g.lineTo(r[n], r[n + 1]); g.closePath(); } g.fillStyle = ['#9a948c', '#a8553f', '#6a6664', '#7e5b4a'][b[6] & 3]; g.fill('evenodd'); }
    g.strokeStyle = '#6b6870'; for (const r of D?.r || []) if (r[3] & 2) { g.beginPath(); g.moveTo(r[4], r[5]); for (let q = 6; q < r.length; q += 2) g.lineTo(r[q], r[q + 1]); g.lineWidth = Math.max(r[1], 60); g.stroke(); }
    g.fillStyle = '#4f7a35'; for (let q = 0; q < (D?.t.length || 0); q += 2) g.fillRect(D.t[q] * 10 - 25, D.t[q + 1] * 10 - 25, 50, 50); o.drawImage(one, i * S, j * S, S, S);
  }
  const blob = await out.convertToBlob({ type: 'image/webp', quality: .72 }); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
}, SIDE);
const file = new URL('../game/city/data/overview.webp', import.meta.url); fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); console.log((fs.statSync(file).size / 1e6).toFixed(2) + ' MB', errors.join()); await close(); process.exit();
