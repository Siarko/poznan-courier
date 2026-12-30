// Writes data/base/passing.json: for each tile, the other tiles whose files hold curves that pass through it.
// usage: node passing.mjs DATA
import fs from 'fs'; import { readBase } from '../game/city/world.js'; import { tilesOfCurve } from '../game/city/roads.js';
const dir = process.argv[2] + '/base/', out = {}; for (const f of fs.readdirSync(dir).filter(f => /^\d+_\d+/.test(f))) { const { tile, curves } = readBase(JSON.parse(fs.readFileSync(dir + f))); for (const q of curves) for (const k of tilesOfCurve({ was: q, gone: true })) if (k != tile) (out[k] ||= new Set()).add(tile); }
fs.writeFileSync(dir + 'passing.json', JSON.stringify(out, (k, v) => v instanceof Set ? [...v].sort() : v) + '\n'); const n = Object.values(out).map(s => s.size); console.log('tiles', n.length, 'most files', Math.max(...n));
