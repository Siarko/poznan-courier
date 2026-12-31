/* Draws the picture of the whole city for the small map in the editor from the finished tiles.
   usage: node overview.mjs; writes game/city/data/overview.webp, north at the top, SIDE pixels for 18 km */
import fs from 'fs'; import { open } from './city-page.mjs';
const SIDE = 2880, { p, close, errors } = await open('', 'index.html');
const url = await p.evaluate(async SIDE => {
  const { tileData } = await import('./tile.js'), { drawTile } = await import('./editor/map-tile.js'), out = new OffscreenCanvas(SIDE, SIDE), o = out.getContext('2d'), N = 36, S = SIDE / N, FINE = 320, one = new OffscreenCanvas(FINE, FINE), g = one.getContext('2d'); o.imageSmoothingQuality = 'high';
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    drawTile(g, FINE, await tileData('./data/', i, j)); o.drawImage(one, i * S, j * S, S, S);
  }
  const blob = await out.convertToBlob({ type: 'image/webp', quality: .72 }); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
}, SIDE);
const file = new URL('../game/city/data/overview.webp', import.meta.url); fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); console.log((fs.statSync(file).size / 1e6).toFixed(2) + ' MB', errors.join()); await close(); process.exit();
