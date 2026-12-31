import { SITES } from '../landmarks.js';
import { SITE_KEYS } from './library.js'; import { readData } from '../data-source.js';
import { parsePlace } from '../freecam.js';
const LAT = 52.4083, LON = 16.9340, DEG = Math.PI / 180, plain = s => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let streets = null;
/* text → up to 12 of { name, x, z, place } */
export async function findPlaces(text) {
  const t = text.trim(), place = parsePlace(t); if (place) return [{ name: 'Położenie kamery', place }]; const two = /^(-?\d+(?:[.,]\d+)?)\s*[;, ]\s*(-?\d+(?:[.,]\d+)?)$/.exec(t); if (two) { const [a, b] = two.slice(1).map(v => +v.replace(',', '.')); if (a > 51 && a < 54 && b > 15 && b < 19) return [{ name: `${a}, ${b}`, x: (b - LON) * 111320 * Math.cos(LAT * DEG) * 1.0024, z: (LAT - a) * 111267 }]; return [{ name: `X ${a}, Y ${b}`, x: a, z: -b }]; }
  if (t.length < 2) return []; streets ||= readData('places.json').catch(() => { streets = null; return []; }); const words = plain(t).split(/\s+/), fits = n => words.every(w => plain(n).includes(w)), rank = n => plain(n).startsWith(words[0]) ? 0 : 1;
  return [...SITE_KEYS.filter(k => !SITES[k].away).map(k => [SITES[k].n, SITES[k].x, SITES[k].z]), ...await streets].filter(q => fits(q[0])).sort((a, b) => rank(a[0]) - rank(b[0])).slice(0, 12).map(([name, x, z]) => ({ name, x, z }));
}
