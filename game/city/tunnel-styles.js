/* How tunnels look. A style of a part has an outline: [across, up] from the left edge of the floor over the vault to the right one, in units of the radius, so it fits every width. */
const { min, max, abs, hypot, cos, sin, PI } = Math;
const round = (from, up, n = 10) => Array.from({ length: n + 1 }, (_, i) => [-cos(PI * i / n), from + up * sin(PI * i / n)]);
export const STYLES = { arch: { outline: [[-1, 0], ...round(.5, 1), [1, 0]] }, box: { outline: [[-1, 0], [-1, 1.5], [1, 1.5], [1, 0]] } };
/* tall: height of the vault, foot: half of the floor, wide: half of the widest place, share: how far along the outline each corner is */
function measured(s) { const l = s.outline, d = [0]; for (let i = 1; i < l.length; i++) d.push(d[i - 1] + hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); s.share = d.map(v => v / d.at(-1)); s.tall = max(...l.map(p => p[1])); s.wide = max(...l.map(p => abs(p[0]))); s.foot = min(abs(l[0][0]), abs(l.at(-1)[0])); return s; }
export const styleOf = key => { const s = STYLES[key] || STYLES.arch; return s.share ? s : measured(s); };
export function sample(s, at) { const l = s.outline, d = s.share; let i = 1; while (i < l.length - 1 && d[i] < at - 1e-9) i++; const t = max(0, min(1, (at - d[i - 1]) / (d[i] - d[i - 1] || 1))); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]; }
/* places of the corners of all these outlines */
export const cuts = list => { const l = list.flatMap(s => s.share).sort((a, b) => a - b); return l.filter((v, i) => !i || v - l[i - 1] > 1e-6); };
