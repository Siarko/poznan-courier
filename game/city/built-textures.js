import { WALLS, COVERS } from './world.js';
/* Textures that are drawn by code. The keys are written in edits.json, so they never change.
   walls: kind of wall and its layer in city.js; a building with such a texture keeps the balconies and cornices of that kind */
const wall = (kind, layer) => ({ use: 'wall', kind, m: WALLS.indexOf(kind), layer }), PREFIX = 'built:';
export const BUILT = {
  tenement: wall('plaster', 0), rusticated: wall('plaster', 8), bays: wall('plaster', 9), cottage: wall('plaster', 12),
  slab: wall('panel', 1), 'slab-painted': wall('panel', 10), 'slab-modern': wall('panel', 11),
  brick: wall('brick', 2), glass: wall('glass', 3), 'glass-bands': wall('glass', 13), metal: wall('metal', 4), smooth: wall('smooth', 5),
  ...Object.fromEntries(COVERS.map((cover, i) => ['roof-' + cover, { use: 'roof', cover, roof: i, layer: i ? 7 : 6 }])),
  ...Object.fromEntries(['grass', 'forest', 'farmland', 'residential', 'industrial', 'pitch', 'allotments', 'sand', 'paved', 'cemetery', 'railway'].map((k, land) => [k, { use: 'ground', land }])),
  ...Object.fromEntries([['asphalt', 0], ['service', 4], ['promenade', 5], ['track', 6], ['pavement', 7]].map(([k, road]) => [k, { use: 'ground', road }])),
};
export const builtOf = key => key?.startsWith(PREFIX) ? BUILT[key.slice(PREFIX.length)] : undefined, builtKeys = Object.keys(BUILT).map(k => PREFIX + k);
