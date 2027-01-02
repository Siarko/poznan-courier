import { WALLS, COVERS } from './world.js';
/* Textures that are drawn by code. The keys are written in edits.json, so they never change.
   walls: kind of wall and its layer in city.js; a building with such a texture keeps the balconies and cornices of that kind */
export const GROUND_LAYERS = { turf: 16, furrows: 17, sand: 18, slabs: 19, asphalt: 20, gravel: 21 };
/* only for tunnels, a texel is 5 cm */
export const LINING_LAYERS = { masonry: 22, glazed: 23 };
/* asphalt above the ground, shaded in the cells of the painted one, so that no edge shows where a street leaves the ground */
export const DECK_LAYER = 24;
const G = GROUND_LAYERS, wall = (kind, layer) => ({ use: 'wall', kind, m: WALLS.indexOf(kind), layer }), PREFIX = 'built:';
export const BUILT = {
  tenement: wall('plaster', 0), rusticated: wall('plaster', 8), bays: wall('plaster', 9), cottage: wall('plaster', 12),
  slab: wall('panel', 1), 'slab-painted': wall('panel', 10), 'slab-modern': wall('panel', 11),
  brick: wall('brick', 2), glass: wall('glass', 3), 'glass-bands': wall('glass', 13), metal: wall('metal', 4), smooth: wall('smooth', 5),
  ...Object.fromEntries(COVERS.map((cover, i) => ['roof-' + cover, { use: 'roof', cover, roof: i, layer: i ? 7 : 6 }])),
  ...Object.fromEntries([['grass', G.turf], ['forest', G.turf], ['farmland', G.furrows], ['residential', G.gravel], ['industrial', G.asphalt], ['pitch', G.turf], ['allotments', G.furrows], ['sand', G.sand], ['paved', G.slabs], ['cemetery', G.turf], ['railway', G.gravel]].map(([k, layer], land) => [k, { use: 'ground', land, layer }])),
  ...Object.fromEntries([['asphalt', 0, G.asphalt], ['service', 4, G.asphalt], ['promenade', 5, G.slabs], ['track', 6, G.gravel], ['pavement', 7, G.slabs]].map(([k, road, layer]) => [k, { use: 'ground', road, layer }])),
};
export const builtOf = key => key?.startsWith(PREFIX) ? BUILT[key.slice(PREFIX.length)] : undefined, builtKeys = Object.keys(BUILT).map(k => PREFIX + k);
