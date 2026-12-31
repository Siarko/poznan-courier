import { buildGraph } from './graph.js'; import { setSource, readData } from './data-source.js';
let file = null, laws = null; // stays here, so that a changed street does not need it again
onmessage = async ({ data: { source, edits, turn } }) => { try { setSource(source); file ||= await readData('ways.json'); laws ||= await readData('laws.json'); const g = buildGraph(file, edits, laws); postMessage({ turn, g }, Object.values(g).filter(ArrayBuffer.isView).map(a => a.buffer)); } catch (e) { postMessage({ turn, error: e.message }); } };
