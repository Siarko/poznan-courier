/* How tunnels look. A style of a part has an outline: [across, up] from the left edge of the floor over the vault to the right one, in units of the radius, so it fits every width.
   wall, vault, floor: a key of SKINS, vault: everything flatter than 45 degrees; rough: metres by which rock juts away from the outline; ribs: { every, wide, deep } in metres; walks: { wide, high } along both walls;
   lamps: { every, at: 'middle' | 'sides' }; end: how it looks at a mouth unless another is chosen */
const { min, max, abs, hypot, cos, sin, PI } = Math;
const round = (from, up, n = 10) => Array.from({ length: n + 1 }, (_, i) => [-cos(PI * i / n), from + up * sin(PI * i / n)]), DEEP = -.6, SIDE = Math.asin(-DEEP), tube = (n = 16) => Array.from({ length: n + 1 }, (_, i) => { const a = PI + SIDE - (PI + 2 * SIDE) * i / n; return [cos(a), max(0, sin(a) - DEEP)]; });
export const STYLES = {
  arch: { name: 'Betonowy łuk', outline: [[-1, 0], ...round(.5, 1), [1, 0]], wall: 'concrete', floor: 'asphalt', lamps: { every: 8, at: 'middle' }, end: 'frame' },
  box: { name: 'Betonowy', outline: [[-1, 0], [-1, 1.5], [1, 1.5], [1, 0]], wall: 'concrete', floor: 'asphalt', walks: { wide: .7, high: .15 }, lamps: { every: 8, at: 'sides' }, end: 'frame' },
  brick: { name: 'Ceglany łuk', outline: [[-1, 0], ...round(.8, .8, 12), [1, 0]], wall: 'brick', floor: 'asphalt', ribs: { every: 6, wide: .75, deep: .15 }, lamps: { every: 12, at: 'sides' }, end: 'portal' },
  tube: { name: 'Rura', outline: tube(), wall: 'rings', floor: 'asphalt', ribs: { every: 3, wide: .3, deep: .08 }, lamps: { every: 8, at: 'middle' }, end: 'slant' },
  rock: { name: 'Skalny', outline: [[-1, 0], [-1.05, .3], [-1.1, .7], [-1.02, 1.02], [-.8, 1.3], [-.55, 1.42], [-.3, 1.55], [0, 1.5], [.3, 1.58], [.6, 1.4], [.85, 1.22], [1.03, .9], [1.1, .55], [1.04, .25], [1, 0]], wall: 'rock', floor: 'gravel', rough: .45, lamps: { every: 14, at: 'sides' }, end: 'frame' },
  underpass: { name: 'Podziemne', outline: [[-1, 0], [-1, 1.15], [-.64, 1.15], [-.64, 1.4], [.64, 1.4], [.64, 1.15], [1, 1.15], [1, 0]], wall: 'tiles', vault: 'white', floor: 'slabs', lamps: { every: 5, at: 'middle' }, end: 'frame' },
};
/* The wall around a mouth: out: metres it stands before the vault, side and above: beside and over the opening; lean: how far it leans back for each metre up; gable: rise of its top in the middle; cap: stones on top; ring: width of the stones around the opening; wings: walls that run down beside the road; skin: instead of the walls of the tunnel */
export const ENDS = {
  frame: { name: 'Rama', out: .4, side: .8, above: .9, cap: true },
  portal: { name: 'Portal z cegły', out: .6, side: 1.5, above: 1.3, gable: 1, cap: true, ring: .5, skin: 'brick' },
  slant: { name: 'Ścięty skos', out: .4, side: .8, above: .9, lean: .75, cap: true },
  wings: { name: 'Mur skrzydłowy', out: .4, side: .8, above: .9, cap: true, wings: true },
  flush: { name: 'Równo z murem', out: .06, side: .8, above: .9 },
};
/* tall: height of the vault, foot: half of the floor, wide: half of the widest place, share: how far along the outline each corner is */
function measured(s) { const l = s.outline, d = [0]; for (let i = 1; i < l.length; i++) d.push(d[i - 1] + hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); s.share = d.map(v => v / d.at(-1)); s.tall = max(...l.map(p => p[1])); s.wide = max(...l.map(p => abs(p[0]))); s.foot = min(abs(l[0][0]), abs(l.at(-1)[0])); return s; }
export const styleOf = key => { const s = STYLES[key] || STYLES.arch; return s.share ? s : measured(s); };
export function sample(s, at) { const l = s.outline, d = s.share; let i = 1; while (i < l.length - 1 && d[i] < at - 1e-9) i++; const t = max(0, min(1, (at - d[i - 1]) / (d[i] - d[i - 1] || 1))); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]; }
/* places of the corners of all these outlines */
export const cuts = list => { const l = list.flatMap(s => s.share).sort((a, b) => a - b); return l.filter((v, i) => !i || v - l[i - 1] > 1e-6); };
