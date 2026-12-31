/* The network of the map for games: the nearest way, routes, moving along them, closed places. It works without the traffic and without a picture.
   Two networks lie under it: `street`, the main streets with heights, known from the start and shared with the traffic, and the whole graph for `car`, `walk`, `bike`, `tram`, `rail`, counted after ready('walk') or any other of them. Own kinds of traffic made in the editor are asked for by their names, for example route(a, b, { use: 'łodzie' }).
   All in metres of the map; y NaN = on the ground. */
import { createRouter, streetsWeb, graphWeb, follow, USES } from './routing.js'; import { source, readData } from './data-source.js';
const { hypot, abs } = Math, SAME = 1; // metres between a closed place and the line that it closes in the other network

async function countGraph(edits) {
  if (typeof Worker == 'undefined') { const { buildGraph } = await import('./graph.js'); return buildGraph(await readData('ways.json'), edits, await readData('laws.json')); }
  return new Promise((done, fail) => { const w = new Worker(new URL('./graph-worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { w.terminate(); data.error ? fail(new Error(data.error)) : done(data.g); }; w.onerror = e => { w.terminate(); fail(new Error(e.message || 'the worker of the graph failed')); }; w.postMessage({ source, edits, turn: 0 }); });
}

/* streets: a promise from loadStreets; edits: a promise of the list of changes; ground(x, z): height of the ground where it is loaded; rise(x, z, y): how much the ground was raised under something at y */
export function createNetwork({ streets, edits = null, ground = null, rise = null }) {
  const routers = {}, waiting = {}, listeners = new Set(), closed = new Set(), kind = use => { if (!USES[use] && routers.graph && !routers.graph.uses[use]) throw new Error('nobody moves as ' + use); return use == 'street' ? 'street' : 'graph'; }, get = use => routers[kind(use)] || null;
  const add = (k, web) => { routers[k] = createRouter(web, { ground, rise }); if (closed.size) shut(k); return true; };
  const ready = (use = 'street') => { const k = kind(use); return waiting[k] ||= (k == 'street' ? Promise.resolve(streets).then(s => add(k, streetsWeb(s.E, s.bans))) : Promise.resolve(edits).then(l => countGraph(l || [])).then(g => add(k, graphWeb(g)))).catch(e => { delete waiting[k]; throw e; }); };

  /* A closed line is remembered as a place on it, because it is one line in one network and may be several in the other */
  function shut(k) { const { web, nearest } = routers[k]; for (let i = 0; i < web.m; i++) web.shut[i] = web.info && k == 'street' && web.info(i).closed ? 1 : 0; const found = []; for (const c of closed) for (const use of k == 'street' ? ['street'] : c.use == 'street' ? ['car'] : [c.use]) { /* the second try is for places whose ground is not loaded, where heights cannot be compared */ for (const y of Number.isNaN(c.y) ? [null] : [c.y, null]) { const q = nearest(c.x, c.z, { use, y, reach: 60 }); if (q && q.d < SAME && abs(way(web, q)[0] * c.dx + way(web, q)[1] * c.dz) > .9) { found.push(q.line); break; } } } for (const i of found) web.shut[i] = 1; }
  const way = (web, q) => { const k = web.start[q.line] + q.i, x = web.px[k] - web.px[k - 1], z = web.pz[k] - web.pz[k - 1], l = hypot(x, z) || 1; return [x / l, z / l]; }, changed = () => { for (const k in routers) shut(k); for (const f of listeners) f(); };
  return {
    USES, ready, has: use => !!get(use),
    /* what a route starts and ends with, see nearest in routing.js; null when there is nothing near or the network is not ready */
    nearest: (x, z, o = {}) => get(o.use || 'street')?.nearest(x, z, o) ?? null,
    route: (a, b, o = {}) => get(o.use || 'street')?.route(a, b, o) ?? null,
    spread: (at, o = {}) => get(o.use || 'street')?.spread(at, o) ?? null,
    follow: (path, o = {}) => follow(path, { ground: ground || undefined, rise: rise || undefined, ...o }),
    /* infos of lines that somebody may use; filter: { use, type, name, tag: a label given in the editor, x, z, r: closer to x, z than r } */
    lines({ use = 'street', type = null, name = null, tag = null, x = 0, z = 0, r = Infinity } = {}) { const web = get(use)?.web, bit = get(use)?.uses[use].bit, out = []; for (let i = 0; i < (web?.m || 0); i++) { if (bit && !(web.allow(i) & bit)) continue; if (r < Infinity) { let near = false; for (let k = web.start[i]; !near && k < web.start[i + 1]; k++) near = hypot(web.px[k] - x, web.pz[k] - z) < r; if (!near) continue; } const q = web.info(i); if ((type == null || q.type == type) && (name == null || q.name == name) && (tag == null || q.tags?.includes(tag))) out.push(q); } return out; },
    /* closes the line on which a place from nearest lies, for everyone, the traffic too; the result opens it again */
    close(at, { use = 'street' } = {}) { const { web } = get(use), [dx, dz] = way(web, at), c = { use, x: at.x, y: at.y, z: at.z, dx, dz }; closed.add(c); changed(); return () => { if (closed.delete(c)) changed(); }; },
    /* numbers of the closed streets, as the traffic knows them */
    closedStreets: () => { const l = [], s = routers.street?.web.shut || []; for (let i = 0; i < s.length; i++) if (s[i]) l.push(i); return l; },
    /* f is called when something closes or opens; the result stops it */
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  };
}
