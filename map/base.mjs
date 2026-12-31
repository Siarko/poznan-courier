// Writes the base of the world (game/city/world.js reads it) from the finished tiles and source.json of prep.py.
// usage: node base.mjs TILES OUT
import fs from 'fs';
import { THINGS, FORMAT, T, R, NT, homeOf, thingRows, buildingOf, fenceOf, tableOf } from '../game/city/world.js';
const [dir, out] = process.argv.slice(2), S = JSON.parse(fs.readFileSync('source.json')), home = Array.from({ length: NT * NT }, (_, k) => [(k / NT | 0) + '_' + k % NT, []]), objects = new Map(home); let lost = 0, named = 0;
const put = (x, z, q) => objects.get(homeOf(x, z)).push(q);
for (const w of S.ways) {
  const { id, kind, name, level, on, width, oneway, nodes, xy, forward, back, marked, footway, service, y } = w, section = { on, width }; if (forward || back) { section.forward = forward; section.back = back; } if (marked) section.marked = true; if (oneway) section.oneway = true;
  const q = { id, kind: 'curve', type: kind }; if (name) q.name = name; if (level) q.level = level; if (footway) q.footway = footway; if (service) q.service = service; put(xy[0], xy[1], Object.assign(q, { nodes, xz: xy }, y && { y }, { section }));
}
for (const { id, cover, level, rings } of S.areas) put(rings[0][0], rings[0][1], { id, kind: 'area', cover: typeof cover == 'number' ? ['grass', 'forest', 'farmland', 'residential', 'industrial', 'pitch', 'allotments', 'sand', 'paved', 'cemetery', 'railway'][cover] : cover, ...(level != null && { level }), rings });
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true }); let bytes = 0; const here = new Set(S.ways.map(w => w.id));
for (const f of fs.readdirSync(dir).filter(f => /^r\d.*json$/.test(f))) for (const t of JSON.parse(fs.readFileSync(dir + '/' + f))) {
  const key = t.i + '_' + t.j, o = [t.i * T - R, t.j * T - R], ids = k => { const m = new Map(); for (const [row, id] of S.rows[key]?.[k] || []) m.has(row) ? m.get(row).push(id) : m.set(row, [id]); return row => { const l = m.get(JSON.stringify(row)); return l?.length > 1 ? l.shift() : l?.[0]; }; };
  const list = [], b = ids('b'); for (const row of t.b) { const id = b(row); if (!id) throw new Error('building without an id in ' + key); list.push({ id, ...buildingOf(row, o) }); }
  /* fences were cut open at roads after they got their ids, so a piece belongs to the fence that passes its middle */
  const whole = (S.rows[key]?.f || []).map(([row, id]) => [JSON.parse(row), id]), far = (r, x, z) => { let d = 1e9; for (let i = 4; i < r.length; i += 2) { const dx = r[i] - r[i - 2], dz = r[i + 1] - r[i - 1], s = Math.min(1, Math.max(0, ((x - r[i - 2]) * dx + (z - r[i - 1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x - r[i - 2] - dx * s, z - r[i - 1] - dz * s)); } return d; }, f = ids('f');
  for (const row of t.f) { let id = f(row); if (!id) { const x = (row[2] + row[4]) / 2, z = (row[3] + row[5]) / 2; let best = 8; for (const [r, i] of whole) if (r[0] == row[0] && r[1] == row[1]) { const d = far(r, x, z); if (d < best) { best = d; id = i; } } if (!id) throw new Error('fence without an id in ' + key); } list.push({ id, ...fenceOf(row, o) }); }
  const things = []; for (const k in THINGS) { const rows = thingRows(k, t[k] || []); if (!rows.length) continue; const of = ids(k), known = {}; rows.forEach((r, i) => { const id = of(r); if (id) { known[i] = id; named++; } }); lost += (S.rows[key]?.[k]?.length || 0) - Object.keys(known).length; things.push({ key: k, values: rows.flat(), ids: known }); }
  const all = [...list, ...objects.get(key)], line = l => l.map(q => JSON.stringify(q)).join(',\n'), table = kind => { const { columns, rows } = tableOf(kind, all.filter(q => q.kind == kind)); return `{"kind":"${kind}","columns":${JSON.stringify(columns)},"rows":[\n${line(rows)}\n]}`; };
  const s = `{"tile":"${key}","ground":"${S.ground[key]}","objects":[\n${['building', 'fence', 'area', 'curve'].map(table).join(',\n')}\n],"things":[\n${line(things)}\n]}\n`; fs.writeFileSync(`${out}/${key}.json`, s); bytes += s.length;
}
fs.writeFileSync(out + '/world.json', JSON.stringify({ format: FORMAT, name: 'Poznań', origin: { lat: 52.4083, lon: 16.9340, height: 52 }, tile: T, radius: R, source: { name: 'OpenStreetMap', date: process.env.MAP_DATE || '2026-12-26', licence: 'ODbL 1.0' }, routes: S.routes.map(r => ({ ...r, ways: r.ways.filter(w => here.has(w)) })).filter(r => r.ways.length) }) + '\n');
fs.writeFileSync(out + '/date.json', JSON.stringify(process.env.MAP_DATE || '2026-12-26') + '\n'); console.log('base MB', (bytes / 1e6).toFixed(1), 'things with OSM ids', named, 'removed since import', lost);
