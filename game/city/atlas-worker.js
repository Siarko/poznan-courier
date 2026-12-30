import { drawThumb } from './thumb.js';
import { applyEdit, makerOf } from './edits.js';
const W = 128, H = 96;
/* data: { id, shape } with a model of the atlas or { id, landmark } with a key of SITES */
onmessage = async ({ data: { id, shape, landmark } }) => {
  try { if (shape) applyEdit({ shapes: [['now', shape]] }); const c = new OffscreenCanvas(W, H); c.getContext('2d').putImageData(new ImageData(drawThumb(makerOf(shape ? 'now@' : `landmark:${landmark}@`)(), W, H), W, H), 0, 0); postMessage({ id, blob: await c.convertToBlob() }); } catch (e) { postMessage({ id, error: String(e) }); }
};
