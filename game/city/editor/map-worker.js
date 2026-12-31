import { setSource } from '../data-source.js'; import { tileData } from '../tile.js';
import { drawTile } from './map-tile.js';
onmessage = async ({ data: { i, j, S, source } }) => { let bmp = null; try { setSource(source); const c = new OffscreenCanvas(S, S); drawTile(c.getContext('2d'), S, await tileData(source, i, j)); bmp = c.transferToImageBitmap(); } catch (e) { console.warn('map tile', i, j, e); } postMessage({ i, j, S, bmp }, bmp ? [bmp] : []); };
