import { objectsAt } from './edits.js'; import { isCurve, before, after, pathOf, reach, lineDistance } from './roads.js';
const T = 500, R = 9000, FAR = 40, onTube = q => q?.sections?.some(s => s.on == 'tunnel'); // metres around a tunnel in which the map has its trench and the walls by its mouths

/* A tile without the tunnels of the map that were taken out or turned into tunnels of the editor: their tubes and walls go and `fill` closes their trenches, [grid point, cm, …] like `v` */
export function reopened(D) {
  const l = D && (D.g || D.v || D.gw) && objectsAt.get(D.i + '_' + D.j)?.filter(e => isCurve(e) && onTube(before(e)) && !onTube(after(e))).map(before); if (!l?.length) return D;
  const ox = D.i * T - R, oz = D.j * T - R, lines = l.map(q => ({ xy: pathOf(q).xy, w: reach(q) })), off = (x, z) => Math.min(...lines.map(q => lineDistance(q.xy, x + ox, z + oz) - q.w)), kept = [], g = (D.g || []).filter(r => { const at = k => lines.some(q => lineDistance(q.xy, r[k] / 10 + ox, r[k + 1] / 10 + oz) < .3); if (at(4) && at(7)) return false; kept.push([[[r[4] / 10, r[5] / 10], [r[7] / 10, r[8] / 10]], r[3] / 10 - 1]); return true; });
  const ours = (x, z) => { const d = off(x, z); return d < FAR && !kept.some(([xy, w]) => lineDistance(xy, x, z) - w < d); }, v = [], fill = []; for (let i = 0; i < (D.v?.length || 0); i += 2) { const k = D.v[i]; (ours(k % 101 * 5, (k / 101 | 0) * 5) ? fill : v).push(k, D.v[i + 1]); }
  return { ...D, g, v: v.length ? v : undefined, gw: D.gw?.filter(r => !ours(r[0] / 10, r[1] / 10)), fill };
}
