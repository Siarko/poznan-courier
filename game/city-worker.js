import { job } from './tile.js';
let q = Promise.resolve();
onmessage = e => { q = q.then(async () => { try { const o = await job(e.data), t = o.t; if (o.lm) { postMessage(o, [o.lm.cells.buffer, o.lm.cnt.buffer, ...['pos', 'nor', 'col', 'mt', 'idx'].map(k => o.lm.big[k].buffer)]); return; } postMessage(o, [...(o.bmp ? [o.bmp] : []), ...(t ? [t.pos.buffer, t.nor.buffer, t.uv.buffer, t.cl.buffer, t.idx.buffer, ...(t.trees ? [t.trees.buffer, t.gp.buffer, t.gn.buffer, t.h.buffer] : [])] : [])]); } catch (x) { postMessage({ id: e.data.id, i: e.data.i, j: e.data.j, err: String(x) }); } }); };
