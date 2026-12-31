import { outlineOf } from '../tunnel-styles.js'; import { drawing } from './cross-section.js';
const { min } = Math, FRONTS = { auto: 'M18 13a8 8 0 1 1 8 8v3m0 4v2', frame: 'M4 32V3H48V32M14 32V12H38V32', portal: 'M4 32V9L26 2L48 9V32M14 32V20A12 10 0 0 1 38 20V32M24 10V6H28V10', slant: 'M4 32L18 6H48M4 32H48M18 6V32', wings: 'M2 32L12 6H40L50 32M16 32V14H36V32', flush: 'M14 32V18A12 11 0 0 1 38 18V32' };
/* drawings of 52 by 34 pixels: a cross-section and a mouth seen from the front */
export const liningPath = s => 'M' + outlineOf(s.nodes).map(([v, h]) => `${(26 + v * 15).toFixed(1)} ${(32 - h * min(16, 15)).toFixed(1)}`).join('L') + 'Z';
export function endingPath(s, key) {
  if (FRONTS[key]) return FRONTS[key]; const w = 10 + min(14, s.side * 5), top = 17 - min(9, s.above * 5), peak = top - min(6, (s.gable || 0) * 5), foot = s.wings ? 25 : w;
  return `M${26 - foot} 32L${26 - w} ${top}L26 ${peak}L${26 + w} ${top}L${26 + foot} 32M16 32V24A10 7 0 0 1 36 24V32` + (s.ring ? 'M13 32V24A13 10 0 0 1 39 24V32' : '') + (s.model ? `M26 ${peak + 2}l4 2v4l-4 2l-4 -2v-4z` : '');
}
export const pathOf = ({ type }, style, key) => type == 'linings' ? liningPath(style) : endingPath(style, key);
const urls = new WeakMap(); export function pictureOf(e, style) { if (!urls.has(style) && e.type == 'streets') urls.set(style, 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" font-family="sans-serif" font-weight="600" viewBox="0 -14 98 68" width="196" height="136">${drawing(style, 98, 42, { plain: true }).svg}</svg>`)); if (!urls.has(style)) urls.set(style, 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-13 -7 78 48" width="156" height="96"><path d="${pathOf(e, style, e.key)}" fill="none" stroke="#e8edf4" stroke-width="1.6" stroke-linejoin="round"/></svg>`)); return urls.get(style); }
