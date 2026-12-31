/* Kinds of streets, tracks and paths: a cross-section with a name that sections of curves are given: { name, type of OpenStreetMap, strips, edges, marked, from: the built-in kind it began as }.
   A section keeps its own copy of the cross-section and `like`: the key of its kind, so the map does not need this list; the editor changes the copies together with the kind. */
export const kinds = new Map();
const lane = (dir, width = 3) => ({ kind: 'lane', width, dir }), strip = (kind, width, more) => ({ kind, width, dir: 0, ...more }), kerb = { kind: 'kerb', height: .12 }, K = kerb, _ = null, track = bed => strip('track', 3.2, { bed });
export const STREETS = {
  local: { name: 'Ulica z chodnikami', type: 'residential', strips: [strip('walk', 2), lane(-1, 2.75), lane(1, 2.75), strip('walk', 2)], edges: [_, K, _, K, _], marked: false },
  parked: { name: 'Ulica z parkowaniem', type: 'residential', strips: [strip('walk', 2), strip('parking', 2.3), lane(-1, 2.75), lane(1, 2.75), strip('parking', 2.3), strip('walk', 2)], edges: [_, K, _, _, _, K, _], marked: false },
  oneway: { name: 'Jednokierunkowa', type: 'residential', strips: [strip('walk', 2), lane(1, 3.5), strip('parking', 2.3), strip('walk', 2)], edges: [_, K, _, K, _], marked: false },
  yard: { name: 'Strefa zamieszkania', type: 'living_street', strips: [lane(-1, 2.5), lane(1, 2.5)], marked: false },
  two: { name: 'Dwa pasy', type: 'tertiary', strips: [strip('walk', 2.5), lane(-1), lane(1), strip('walk', 2.5)], edges: [_, K, _, K, _], marked: true },
  four: { name: 'Cztery pasy', type: 'secondary', strips: [strip('walk', 2.5), strip('green', 1.5), lane(-1), lane(-1), lane(1), lane(1), strip('green', 1.5), strip('walk', 2.5)], edges: [_, _, K, _, _, _, K, _, _], marked: true },
  avenue: { name: 'Dwie jezdnie z zielenią', type: 'primary', strips: [strip('walk', 2.5), strip('cycle', 2), lane(-1, 3.25), lane(-1, 3.25), strip('green', 4), lane(1, 3.25), lane(1, 3.25), strip('cycle', 2), strip('walk', 2.5)], edges: [_, _, K, _, K, K, _, K, _, _], marked: true },
  tramway: { name: 'Dwie jezdnie z torowiskiem', type: 'primary', strips: [strip('walk', 3), lane(-1, 3.25), lane(-1, 3.25), track('grass'), track('grass'), lane(1, 3.25), lane(1, 3.25), strip('walk', 3)], edges: [_, K, _, K, _, K, _, K, _], marked: true },
  tramstreet: { name: 'Tory w jezdni', type: 'tertiary', strips: [strip('walk', 2.5), lane(-1, 2.5), track('road'), track('road'), lane(1, 2.5), strip('walk', 2.5)], edges: [_, K, _, _, _, K, _], marked: false },
  bus: { name: 'Jezdnia z buspasami', type: 'secondary', strips: [strip('walk', 2.5), { ...lane(-1, 3.25), kind: 'bus' }, lane(-1), lane(1), { ...lane(1, 3.25), kind: 'bus' }, strip('walk', 2.5)], edges: [_, K, _, _, _, K, _], marked: true },
  three: { name: 'Jezdnia, trzy pasy', type: 'primary', strips: [lane(1, 3.25), lane(1, 3.25), lane(1, 3.25)], edges: [K, _, _, K], marked: true },
  carriageway: { name: 'Jezdnia, dwa pasy', type: 'primary', strips: [lane(1, 3.25), lane(1, 3.25)], edges: [K, _, K], marked: true },
  express: { name: 'Droga ekspresowa', type: 'trunk', strips: [lane(-1, 3.5), lane(-1, 3.5), strip('green', 5), lane(1, 3.5), lane(1, 3.5)], edges: [{ kind: 'rail', height: .8 }, _, { kind: 'solid' }, { kind: 'solid' }, _, { kind: 'rail', height: .8 }], marked: true },
  service: { name: 'Droga dojazdowa', type: 'service', strips: [lane(0, 4)], marked: false },
  dirt: { name: 'Droga gruntowa', type: 'track', strips: [strip('walk', 3)], marked: false },
  tram: { name: 'Tor tramwajowy', type: 'tram', strips: [strip('track', 2.4)], marked: false },
  tramgrass: { name: 'Torowisko na trawie', type: 'tram', strips: [track('grass'), track('grass')], marked: false },
  tramgravel: { name: 'Torowisko na podkładach', type: 'tram', strips: [track('gravel'), track('gravel')], marked: false },
  rail: { name: 'Tor kolejowy', type: 'rail', strips: [strip('track', 3)], marked: false },
  rails: { name: 'Dwa tory kolejowe', type: 'rail', strips: [strip('track', 4), strip('track', 4)], marked: false },
  walk: { name: 'Chodnik', type: 'footway', strips: [strip('walk', 2)], marked: false },
  cycle: { name: 'Droga rowerowa', type: 'cycleway', strips: [strip('cycle', 2.2)], marked: false },
  both: { name: 'Chodnik i rowery', type: 'footway', strips: [strip('walk', 2), strip('cycle', 2)], marked: false },
  promenade: { name: 'Deptak', type: 'pedestrian', strips: [strip('walk', 6)], marked: false },
};
export const kindOf = key => kinds.get(key) || STREETS[key];
export const LINE = { type: 'line', strips: [{ kind: 'line', width: .5, dir: 0 }], marked: false }; // a curve that is nothing yet; only the editor shows it
/* what a section takes from a kind */
export const crossOf = (kind, like) => ({ strips: kind.strips.map(q => ({ ...q })), marked: !!kind.marked, ...(kind.edges?.some(Boolean) && { edges: kind.edges }), ...(like && { like }) });
export const soundKind = k => !!k && typeof k.name == 'string' && typeof k.type == 'string' && Array.isArray(k.strips) && k.strips.length > 0 && k.strips.length < 25 && k.strips.every(q => typeof q.kind == 'string' && q.width > 0) && (!k.edges || Array.isArray(k.edges));
