/* Where the map reads its files from: a directory made by map/ (data/ next to this file unless told otherwise), or `blank:HEIGHT`, a flat empty world HEIGHT metres above the level of its water.
   A world is this source and a file with edits. Runs on the page and in workers, which get the source with every message. */
import { SITES } from './landmarks.js';
const own = new URL('./data/', import.meta.url).href, T = 500, R = 9000, REG = 4, BLANK = /^blank(?::(-?[\d.]+))?$/, DATE = '2000-01-01';
export let source = own; export const isBlank = (s = source) => BLANK.test(s);
/* the landmarks belong to Poznań; elsewhere they are only models in the library */
export function setSource(s) { source = !s ? own : isBlank(s) ? s : new URL(s.replace(/\/*$/, '/'), globalThis.document?.baseURI || own).href; for (const k in SITES) if (!SITES[k].added) source == own ? delete SITES[k].away : SITES[k].away = true; return source; }
/* terrain of one height, as map/prep.py writes it: second differences of centimetres */
const flat = new Map(); function ground(height) {
  if (!flat.has(height)) flat.set(height, (async () => { const d = new Int16Array(101 * 101); d[0] = Math.round(height * 100); const b = new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); return btoa(String.fromCharCode(...b)); })()); return flat.get(height);
}
async function blank(height, path) {
  const h = await ground(height), region = /^r(\d+)_(\d+)\.json$/.exec(path), tile = /^base\/(\d+_\d+)\.json$/.exec(path), lists = () => Object.fromEntries([...'brlwtknfpexosuczy'].map(k => [k, []]));
  if (region) { const o = []; for (let i = 0; i < REG; i++) for (let j = 0; j < REG; j++) o.push({ i: region[1] * REG + i, j: region[2] * REG + j, ...lists(), h }); return o; }
  if (tile) return { tile: tile[1], ground: h, objects: [], things: [] };
  const files = { 'squares.json': { squares: [] }, 'edits.json': { version: 2, objects: [] }, 'traffic.json': { e: [], t: [] }, 'flow.json': [], 'signals.json': { streets: 0, stop: {}, posts: [], routes: [], flip: [], tracks: {}, routeTracks: {}, nodes: [] }, 'transit.json': { stops: [], routes: [] }, 'places.json': [], 'ways.json': { types: [], names: [''], forms: [], ways: [] }, 'laws.json': { forms: [], ways: [], turns: [] }, 'slips.json': {}, 'street-laws.json': { streets: 0, forms: [], of: [], bans: [] }, 'base/passing.json': {}, 'base/bridges.json': [], 'base/date.json': DATE }; if (path in files) return files[path]; throw new Error('missing ' + path);
}
export async function readData(path, from = source) { const m = BLANK.exec(from); if (m) return blank(+(m[1] ?? 20), path); const r = await fetch(from + path); if (!r.ok) throw new Error('missing ' + path); return r.json(); }
