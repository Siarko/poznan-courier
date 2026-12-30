/* Street names for the search in the map editor, from the finished base: [name, x, z] of a point in the middle of each street.
   usage: node places.mjs ../game/city/data */
import fs from 'fs'; import { readBase } from '../game/city/world.js';
const dir = process.argv[2], streets = new Map();
for (const f of fs.readdirSync(dir + '/base').filter(f => /^\d+_\d+\.json$/.test(f))) for (const q of readBase(JSON.parse(fs.readFileSync(`${dir}/base/${f}`))).curves) if (q.name) { const p = q.points[q.points.length >> 1]; streets.has(q.name) ? streets.get(q.name).push(p) : streets.set(q.name, [p]); }
const list = [...streets].map(([name, l]) => { const x = l.reduce((s, p) => s + p.x, 0) / l.length, z = l.reduce((s, p) => s + p.z, 0) / l.length, best = l.reduce((a, b) => Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b); return [name, Math.round(best.x), Math.round(best.z)]; }).sort((a, b) => a[0].localeCompare(b[0], 'pl'));
fs.writeFileSync(dir + '/places.json', '[\n' + list.map(q => JSON.stringify(q)).join(',\n') + '\n]\n'); console.log('streets', list.length);
