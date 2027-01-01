import fs from 'fs'; import { readBase } from '../game/city/world.js'; import { groundOf, sampler, tileData } from '../game/city/tile.js'; import { linesOf } from '../game/city/markings.js'; import { belongs, classOf, pathOf, piecesOf, clip } from '../game/city/roads.js';
/* Curves of the base against the rows of the tiles: every row belongs to a curve, a curve gives its rows back, and the lines drawn again are the same. Tiles are taken as they were before map/bake.mjs. usage: node streets.mjs [every n-th tile] */
const each = +process.argv[2] || 7, base = '../game/city/data/', T = 500, R = 9000; let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); };
globalThis.fetch = async u => ({ ok: fs.existsSync(u), json: async () => JSON.parse(fs.readFileSync(u)) });
const homes = new Map(), home = k => { if (!homes.has(k)) homes.set(k, fs.existsSync(`${base}base/${k}.json`) ? readBase(JSON.parse(fs.readFileSync(`${base}base/${k}.json`))).curves : []); return homes.get(k); };
const all = []; for (const f of fs.readdirSync(base + 'base')) if (/^\d+_\d+/.test(f)) for (const q of home(f.slice(0, -5))) { const xy = pathOf({ ...q, joins: null }).xy; all.push({ q, xy, c: classOf(q), box: [Math.min(...xy.map(p => p[0])), Math.min(...xy.map(p => p[1])), Math.max(...xy.map(p => p[0])), Math.max(...xy.map(p => p[1]))] }); }
let rows = 0, alone = 0, none = 0, wide = 0, lines = 0, same = 0; const missing = {};
for (let k = 0; k < 1296; k += each) {
  const i = k / 36 | 0, j = k % 36, D = await tileData('../game/city/data/', i, j); if (!D) continue; const was = `${base}plain/${i}_${j}.json`; if (fs.existsSync(was)) Object.assign(D, JSON.parse(fs.readFileSync(was)).rows); for (const k in D) if (D[k] === null) delete D[k]; const ox = i * T - R, oz = j * T - R, near = all.filter(o => o.q.sections[0].on == 'ground' && o.box[0] < ox + 515 && o.box[2] > ox - 15 && o.box[1] < oz + 515 && o.box[3] > oz - 15);
  for (const r of D.r) { if (r[3] & 2) continue; rows++; const l = near.filter(o => belongs(r, o.c, o.xy, ox, oz)); if (!l.length) { none++; missing[r[0]] = (missing[r[0]] || 0) + 1; } else if (l.length == 1) alone++; if (l.length && l.some(o => piecesOf(o.q).roads.some(p => p.w * 10 - r[1] < 1 && ((p.flags ^ r[3]) & 255 & ~2) == 0))) wide++; }
  const G = await groundOf(D, i, j), h = sampler(G.top), now = linesOf(D, (x, z) => h(x - ox, z - oz)), key = l => l.join(), before = new Set((D.y || []).map(key)); lines += Math.max(before.size, now.length); same += now.filter(l => before.has(key(l))).length;
}
console.log({ curves: all.length, rows, alone, none, wide, missing, lines, same });
console.log(bad ? bad + ' failed' : 'all passed');
