import { tileData } from '../tile.js';
import { drawTile } from './map-tile.js';
onmessage = async ({ data: { i, j, S } }) => { let bmp = null; try { const c = new OffscreenCanvas(S, S); drawTile(c.getContext('2d'), S, await tileData(new URL('../', import.meta.url).href, i, j)); bmp = c.transferToImageBitmap(); } catch (e) { console.warn('map tile', i, j, e); } postMessage({ i, j, S, bmp }, bmp ? [bmp] : []); };
