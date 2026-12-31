/* How bridges look. A bridge with `style`: a key of these is drawn by bridge-look.js; numbers are looks from the map, drawn by tile.js.
   deep: metres from the deck down to its underside; under: 'girders' | 'arch' or nothing, rise: height of an arch in shares of its span; over: { kind: 'truss' | 'bow' | 'cables', high: metres };
   rail: { kind: 'bars' | 'glass' | 'wall', high }; piers: { kind: 'columns' | 'single' | 'wall', every: metres }; foot: only for people, so its ends get ramps;
   main, steel, pier: a colour or a key of a texture, for the deck, everything thin, and the piers (as the deck when missing) */
const { max, round, sqrt, min } = Math;
export const SPANS = {
  beam: { name: 'Belkowy', deep: 1.1, under: 'girders', rail: { kind: 'bars', high: 1.1 }, piers: { kind: 'columns', every: 26 }, main: '#a9a297', steel: '#6b6f73' },
  arch: { name: 'Łukowy', deep: .9, under: 'arch', rise: .22, rail: { kind: 'wall', high: 1 }, piers: { kind: 'wall', every: 22 }, main: '#b5a68c', steel: '#6b6f73' },
  bow: { name: 'Łuk nad jezdnią', deep: 1.2, under: 'girders', over: { kind: 'bow', high: 10 }, rail: { kind: 'bars', high: 1.1 }, piers: { kind: 'wall', every: 60 }, main: '#a9a297', steel: '#d9dcd8' },
  truss: { name: 'Kratownica', deep: 1.1, over: { kind: 'truss', high: 6.2 }, piers: { kind: 'wall', every: 40 }, main: '#a9a297', steel: '#6d7c78' },
  cables: { name: 'Wantowy', deep: 1.1, over: { kind: 'cables', high: 30 }, rail: { kind: 'bars', high: 1.1 }, main: '#a9a297', steel: '#d9dcd8' },
  foot: { name: 'Kładka', foot: true, deep: .5, rail: { kind: 'glass', high: 1.1 }, piers: { kind: 'single', every: 18 }, main: '#b3aca0', steel: '#6b6f73' },
};
/* made in the editor, by key, saved in atlas.spans; from: the built-in style they began as. A style is never changed in place. */
export const spans = new Map();
export const spanStyle = key => typeof key == 'string' ? spans.get(key) || SPANS[key] || SPANS.beam : null;
const within = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi, skin = v => typeof v == 'string' && (v[0] != '#' || /^#[\da-f]{6}$/i.test(v));
export const soundSpan = s => typeof s?.name == 'string' && within(s.deep, .2, 6) && skin(s.main) && skin(s.steel) && (s.pier == null || skin(s.pier)) && [undefined, 'girders', 'arch'].includes(s.under) && (s.rise == null || within(s.rise, .02, .5)) && (!s.over || ['truss', 'bow', 'cables'].includes(s.over.kind) && within(s.over.high, 1, 80)) && (!s.rail || ['bars', 'glass', 'wall'].includes(s.rail.kind) && within(s.rail.high, .2, 4)) && (!s.piers || ['columns', 'single', 'wall'].includes(s.piers.kind) && within(s.piers.every, 5, 200));
/* spans between the piers of a bridge of this length, and what an arch leaves open: metres from the deck down to the arch at a share of its span */
export const spanCount = (s, L) => s.piers ? max(1, round(L / s.piers.every)) : 1;
export const archAt = (s, span, t) => s.deep + (s.rise ?? .22) * span * (1 - sqrt(max(0, 1 - (2 * t - 1) ** 2)));
export const bowAt = (s, span, t) => min(s.over.high, span * .4) * 4 * t * (1 - t);
