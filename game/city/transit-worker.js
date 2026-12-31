/* Lines of buses, trams and trains for the editor, exactly as the traffic has them after the edits */
import { loadStreets } from './street-network.js'; import { haltsOf } from './transit.js'; import { setSource, readData } from './data-source.js';
onmessage = async ({ data: { source, edits } }) => {
  try {
    setSource(source); const [file, S] = await Promise.all([readData('transit.json').catch(() => ({ stops: [], routes: [] })), loadStreets(Promise.resolve(edits))]);
    postMessage({ file, rows: S.lines.slice(0, file.routes.length).map(r => ({ k: r.k, ref: r.ref })), lost: S.lost, lines: S.lines.map(r => ({ id: r.id, k: r.k, p: r.p, l: r.l, L: r.L, n: r.n, halts: haltsOf(r, r.stops).map(h => [h.stop.id, h.s]) })) });
  } catch (e) { postMessage({ error: e.message }); }
};
