/* How tunnels look. A style of a part has nodes: [across, up, bend of the line to the next node] from the left edge of the floor over the vault to the right one, in units of the radius, so it fits every width.
   bend: how far the line stands out, in halves of its length: 0 = straight, 1 = half a circle, below 0 = inwards; mirror: false = both halves are edited separately;
   wall, vault, floor: a key of SKINS or of a texture, vault: everything flatter than 45 degrees; rough: metres by which rock juts away from the outline; ribs: { every, wide, deep, skin } in metres; walks: { wide, high, side: 'left' | 'right' or both } along the walls;
   lamps: { every, at: 'middle' | 'sides', colour } or null; prop: { model, every, at: 'middle' | 'sides' | 'left' | 'right', off: metres from the wall, up, scale, turn: quarters clockwise }, a model of the atlas repeated along the tunnel; end: how it looks at a mouth unless another is chosen */
const { min, max, abs, hypot, cos, sin, atan, atan2, ceil, PI } = Math;
export const STYLES = {
  arch: { name: 'Betonowy łuk', nodes: [[-1, 0], [-1, .5, 1], [1, .5], [1, 0]], wall: 'concrete', floor: 'asphalt', lamps: { every: 8, at: 'middle' }, end: 'frame' },
  box: { name: 'Betonowy', nodes: [[-1, 0], [-1, 1.5], [1, 1.5], [1, 0]], wall: 'concrete', floor: 'asphalt', walks: { wide: .7, high: .15 }, lamps: { every: 8, at: 'sides' }, end: 'frame' },
  brick: { name: 'Ceglany łuk', nodes: [[-1, 0], [-1, .8, .8], [1, .8], [1, 0]], wall: 'brick', floor: 'asphalt', ribs: { every: 6, wide: .75, deep: .15, skin: 'white' }, lamps: { every: 12, at: 'sides' }, end: 'portal' },
  tube: { name: 'Rura', nodes: [[-.8, 0, 2], [.8, 0]], wall: 'rings', floor: 'asphalt', ribs: { every: 3, wide: .3, deep: .08 }, lamps: { every: 8, at: 'middle' }, end: 'slant' },
  rock: { name: 'Skalny', nodes: [[-1, 0], [-1.05, .3], [-1.1, .7], [-1.02, 1.02], [-.8, 1.3], [-.55, 1.42], [-.3, 1.55], [0, 1.5], [.3, 1.58], [.6, 1.4], [.85, 1.22], [1.03, .9], [1.1, .55], [1.04, .25], [1, 0]], mirror: false, wall: 'rock', floor: 'gravel', rough: .45, lamps: { every: 14, at: 'sides' }, end: 'frame' },
  underpass: { name: 'Podziemne', nodes: [[-1, 0], [-1, 1.15], [-.64, 1.15], [-.64, 1.4], [.64, 1.4], [.64, 1.15], [1, 1.15], [1, 0]], wall: 'tiles', vault: 'white', floor: 'slabs', lamps: { every: 5, at: 'middle' }, end: 'frame' },
};
/* The wall around a mouth: out: metres it stands before the vault, side and above: beside and over the opening; lean: how far it leans back for each metre up; gable: rise of its top in the middle; cap: stones on top; ring: width of the stones around the opening; wings: walls that run down beside the road; skin: instead of the walls of the tunnel;
   model: { model, scale, turn, out, up }: a model of the atlas in front of the wall, cut open where the tunnel is */
export const ENDS = {
  frame: { name: 'Rama', out: .4, side: .8, above: .9, cap: true },
  portal: { name: 'Portal z cegły', out: .6, side: 1.5, above: 1.3, gable: 1, cap: true, ring: .5, skin: 'brick' },
  slant: { name: 'Ścięty skos', out: .4, side: .8, above: .9, lean: .75, cap: true },
  wings: { name: 'Mur skrzydłowy', out: .4, side: .8, above: .9, cap: true, wings: true },
  flush: { name: 'Równo z murem', out: .06, side: .8, above: .9 },
};
/* made in the editor, by key, saved in the atlas; from: the built-in style they began as. A style is never changed in place. */
export const linings = new Map(), portals = new Map();
export const liningOf = key => linings.get(key) || STYLES[key] || null, endingOf = key => portals.get(key) || ENDS[key] || null;
/* points of the line that leaves node a for node b, without a itself */
function bowed([x0, y0, bend = 0], [x1, y1]) {
  const dx = x1 - x0, dy = y1 - y0, c = hypot(dx, dy); if (abs(bend) < .01 || c < 1e-6) return [[x1, y1]];
  const turn = 4 * atan(bend), r = c / 2 * (1 + bend * bend) / (2 * bend), away = bend * c / 2 - r, cx = (x0 + x1) / 2 - dy / c * away, cy = (y0 + y1) / 2 + dx / c * away, a = atan2(y0 - cy, x0 - cx), n = 2 * max(1, ceil(abs(turn) / (PI / 5) - 1e-6)), R = abs(r);
  return Array.from({ length: n }, (_, i) => i == n - 1 ? [x1, y1] : [cx + R * cos(a - turn * (i + 1) / n), max(0, cy + R * sin(a - turn * (i + 1) / n))]);
}
export const outlineOf = nodes => [nodes[0].slice(0, 2), ...nodes.slice(1).flatMap((p, i) => bowed(nodes[i], p))];
const crosses = (a, b, c, d) => { const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9; };
/* can a tunnel be made of these nodes */
export function soundNodes(nodes) {
  if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > 40 || nodes.some(p => !Array.isArray(p) || ![p[0], p[1], p[2] ?? 0].every(Number.isFinite) || abs(p[0]) > 2 || p[1] < 0 || p[1] > 3 || abs(p[2] ?? 0) > 4)) return false;
  const a = nodes[0], b = nodes.at(-1); if (a[1] || b[1] || a[0] > -.3 || abs(a[0] + b[0]) > 1e-6) return false; const l = outlineOf(nodes); let area = 0; l.forEach((p, i) => { const q = l[(i + 1) % l.length]; area += p[1] * q[0] - p[0] * q[1]; });
  if (area < .4 || max(...l.map(p => p[1])) < .5 || max(...l.map(p => abs(p[0]))) > 2.5 || max(...l.map(p => p[1])) > 3.5) return false; for (let i = 0; i + 1 < l.length; i++) for (let j = i + 2; j + 1 < l.length; j++) if (crosses(l[i], l[i + 1], l[j], l[j + 1])) return false; return true;
}
const within = (o, k, lo, hi) => o[k] == null || Number.isFinite(o[k]) && o[k] >= lo && o[k] <= hi, model = m => !m || typeof m.model == 'string' && within(m, 'scale', .05, 20) && within(m, 'up', -20, 20) && within(m, 'out', -20, 20) && within(m, 'off', -20, 20) && [0, 1, 2, 3, undefined].includes(m.turn), text = (o, ...k) => k.every(k => o[k] == null || typeof o[k] == 'string');
export const soundLining = s => typeof s?.name == 'string' && soundNodes(s.nodes) && text(s, 'wall', 'vault', 'floor', 'end') && !!s.wall && !!s.floor && (!s.ribs || within(s.ribs, 'every', .5, 200) && s.ribs.wide > 0 && within(s.ribs, 'wide', .05, 5) && s.ribs.deep > 0 && within(s.ribs, 'deep', .01, 2)) && (!s.walks || s.walks.wide > 0 && within(s.walks, 'wide', .1, 5) && within(s.walks, 'high', 0, 1)) && (!s.lamps || s.lamps.every >= 1 && /^#[\da-f]{6}$/i.test(s.lamps.colour ?? '#ffffff')) && within(s, 'rough', 0, 2) && model(s.prop) && (!s.prop || s.prop.every >= .5);
export const soundEnding = s => typeof s?.name == 'string' && s.out > 0 && within(s, 'out', .05, 10) && s.side > 0 && within(s, 'side', .1, 20) && s.above > 0 && within(s, 'above', .1, 20) && within(s, 'lean', 0, 2) && within(s, 'gable', 0, 20) && within(s, 'ring', 0, 3) && text(s, 'skin') && model(s.model);
/* tall: height of the vault, foot: half of the floor, wide: half of the widest place, share: how far along the outline each corner is */
function measured(style) { const s = { ...style, outline: outlineOf(style.nodes) }, l = s.outline, d = [0]; for (let i = 1; i < l.length; i++) d.push(d[i - 1] + hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); s.share = d.map(v => v / d.at(-1)); s.tall = max(...l.map(p => p[1])); s.wide = max(...l.map(p => abs(p[0]))); s.foot = min(abs(l[0][0]), abs(l.at(-1)[0])); return s; }
const ready = new WeakMap(); export const styleOf = key => { const s = liningOf(key) || STYLES.arch; if (!ready.has(s)) ready.set(s, measured(s)); return ready.get(s); };
export function sample(s, at) { const l = s.outline, d = s.share; let i = 1; while (i < l.length - 1 && d[i] < at - 1e-9) i++; const t = max(0, min(1, (at - d[i - 1]) / (d[i] - d[i - 1] || 1))); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]; }
/* places of the corners of all these outlines */
export const cuts = list => { const l = list.flatMap(s => s.share).sort((a, b) => a - b); return l.filter((v, i) => !i || v - l[i - 1] > 1e-6); };
