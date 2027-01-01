// Writes data/ways.json: every street, path and track of the base in one short file, from which game/city/graph.js makes the network of traffic.
// usage: node ways.mjs DATA
import fs from 'fs';
const dir = process.argv[2] + '/', types = [], names = [''], forms = [], ways = [], numbers = new Map(), taken = new Map(), spots = new Map(); let moved = 0;
const number = (list, v) => { const k = list == names ? 'n' + v : JSON.stringify(v); if (!numbers.has(k)) { const i = list.indexOf(v); numbers.set(k, i < 0 ? list.push(v) - 1 : i); } return numbers.get(k); };
/* points that are shared have the same place, so two different ones may not: the second goes 10 cm aside */
function spot(id, x, z) { let p = spots.get(id); if (p) return p; p = [Math.round(x * 10), Math.round(z * 10)]; while (taken.has(p.join())) { p[0]++; moved++; } taken.set(p.join(), id); spots.set(id, p); return p; }
for (const f of fs.readdirSync(dir + 'base').filter(f => /^\d+_\d+\.json$/.test(f))) for (const t of JSON.parse(fs.readFileSync(dir + 'base/' + f)).objects) if (t.kind == 'curve') for (const row of t.rows) {
  const { id, type, name, nodes, xz, y, section, level, footway } = Object.fromEntries(t.columns.map((c, i) => [c, row[i] ?? undefined])), line = []; if (!/^osm:w\d+$/.test(id)) throw new Error('a new form of id: ' + id);
  let u = 0, v = 0; nodes.forEach((n, i) => { const [a, b] = spot(n, xz[i * 2], xz[i * 2 + 1]); line.push(a - u, b - v); u = a; v = b; }); const { edges, ...rest } = section; ways.push([+id.slice(5), number(types, type), number(names, name || ''), number(forms, { ...rest, ...(level && { level }), ...(footway && { footway }) }), line, ...(y ? [y] : [])]);
}
ways.sort((a, b) => a[0] - b[0]); fs.writeFileSync(dir + 'ways.json', `{"types":${JSON.stringify(types)},\n"names":${JSON.stringify(names)},\n"forms":${JSON.stringify(forms)},\n"ways":[\n${ways.map(w => JSON.stringify(w)).join(',\n')}\n],
"slips":${fs.existsSync(dir + 'slips.json') ? fs.readFileSync(dir + 'slips.json', 'utf8').trim() : '{}'}}\n`);
console.log('ways', ways.length, 'forms', forms.length, 'points moved aside', moved, 'MB', (fs.statSync(dir + 'ways.json').size / 1e6).toFixed(1));
