/* The whole graph for the page and for node, counted once for a list of edits. No three.js. */
import { source, readData } from './data-source.js';
const made = new WeakMap(), NONE = [];
export function countGraph(edits = NONE) { let p = made.get(edits); if (!p) { made.set(edits, p = count(edits)); p.catch(() => made.delete(edits)); } return p; }
async function count(edits) {
  if (typeof document == 'undefined') { const { buildGraph } = await import('./graph.js'); return buildGraph(await readData('ways.json'), edits, await readData('laws.json'), await readData('squares.json')); }
  return new Promise((done, fail) => { const w = new Worker(new URL('./graph-worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { w.terminate(); data.error ? fail(new Error(data.error)) : done(data.g); }; w.onerror = e => { w.terminate(); fail(new Error(e.message || 'the worker of the graph failed')); }; w.postMessage({ source, edits, turn: 0 }); });
}
