/* What changed between two bases, for carrying the edits over (game/city/carry.js describes the result).
   usage: node compare.mjs OLD_BASE NEW_BASE DATA; writes DATA/history/DATE.json with the date of the old one */
import fs from 'fs'; import { readBase, homeOf } from '../game/city/world.js'; import { alike, within, alongLine } from '../game/city/carry.js';
const { min, max, abs, hypot, floor } = Math, CELL = 50, pairs = r => { const l = []; for (let i = 0; i < r.length; i += 2) l.push([r[i], r[i + 1]]); return l; }, share = v => Math.round(v * 1000) / 1000;
const boxOf = l => l.reduce((b, p) => [min(b[0], p[0]), min(b[1], p[1]), max(b[2], p[0]), max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]), linePairs = q => q.points ? q.points.map(p => [p.x, p.z]) : pairs(q.line);
/* a base as { id: [object, tile] }; bushes and parked cars have no numbers and are looked for by place */
export function index(files, bridges) { const m = new Map(), add = (q, k) => { if (q.id.startsWith('bridge@') || !q.id.includes('@')) m.set(q.id, [q, k]); }; for (const f of files) { for (const l of Object.values(f.rows)) for (const q of l) add(q, f.tile); for (const q of f.curves) add(q, f.tile); } for (const b of bridges) add(b, homeOf(...b.deck[0])); return m; }
export function read(dir) { return index(fs.readdirSync(dir).filter(f => /^\d+_\d+\.json$/.test(f)).map(f => readBase(JSON.parse(fs.readFileSync(`${dir}/${f}`)))), JSON.parse(fs.readFileSync(dir + '/bridges.json'))); }
const same = (a, b) => { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!alike(k, a[k], b[k])) return false; return true; };
class Near { constructor() { this.m = new Map(); } each(b, f) { for (let i = floor(b[0] / CELL); i <= floor(b[2] / CELL); i++) for (let j = floor(b[1] / CELL); j <= floor(b[3] / CELL); j++) f(i + ',' + j); } add(b, q) { this.each(b, k => this.m.has(k) ? this.m.get(k).push(q) : this.m.set(k, [q])); } at(b) { const s = new Set(); this.each(b, k => { for (const q of this.m.get(k) || []) s.add(q); }); return s; } }

export function compare(from, to, old, now) {
  const H = { from, to, changed: {}, joints: {}, fresh: {}, lost: {}, former: {}, heirs: {} }, put = (o, k, v) => (o[k] ||= []).push(v), news = [], olds = [], ringOf = q => q.outline?.[0];
  for (const [id, [q, k]] of now) { const o = old.get(id)?.[0]; if (o && same(o, q)) continue; if (o) put(H.changed, k, id); const reshaped = !o || (q.outline ? !alike('outline', o.outline, q.outline) : q.points ? !alike('points', o.points, q.points) : false); if (reshaped) news.push([q, k]); if (o && reshaped) { if (q.outline) H.former[id] = o.outline; if (q.points) olds.push(o); } if (q.outline && reshaped || q.points && !o) put(H.fresh, k, id); }
  for (const [id, [q]] of old) if (!now.has(id)) { H.lost[id] = q; olds.push(q); }
  /* houses: how much of the area two outlines share, from points strewn over it */
  const houses = new Near(), lines = new Near(), things = new Near(), by = new Map(), had = new Map(), strewn = (r, other) => { const b = boxOf(pairs(r)), step = max(.4, Math.sqrt((b[2] - b[0]) * (b[3] - b[1])) / 24); let n = 0, hit = 0; for (let x = b[0] + step / 2; x < b[2]; x += step) for (let z = b[1] + step / 2; z < b[3]; z += step) if (within(r, x, z)) { n++; if (within(other, x, z)) hit++; } return n ? hit / n : 0; };
  /* pieces of streets are known by the points at both ends of them, which OpenStreetMap keeps when it cuts a street */
  const legs = q => q.points.slice(1).map((p, i) => [[q.points[i].id, p.id].sort().join(), hypot(p.x - q.points[i].x, p.z - q.points[i].z)]);
  for (const e of news) { const [q] = e; if (q.outline) houses.add(boxOf(pairs(ringOf(q))), e); else if (q.line) lines.add(boxOf(pairs(q.line)), e); else if (q.deck) things.add([q.deck[0][0], q.deck[0][1], q.deck[0][0], q.deck[0][1]], e); else if (q.points) { lines.add(boxOf(linePairs(q)), e); for (const [leg] of legs(q)) by.has(leg) ? by.get(leg).push(e) : by.set(leg, [e]); } else things.add([q.x, q.z, q.x, q.z], e); }
  const alongside = (a, b) => { const l = linePairs(b), s = alongLine(linePairs(a)); return s.filter(([x, z]) => l.some((p, i) => { if (!i) return false; const o = l[i - 1], dx = p[0] - o[0], dz = p[1] - o[1], t = min(1, max(0, ((x - o[0]) * dx + (z - o[1]) * dz) / (dx * dx + dz * dz || 1))); return hypot(x - o[0] - dx * t, z - o[1] - dz * t) < 1.5; })).length / s.length; };
  for (const q of olds) {
    const heirs = [], take = ([n, k], a, b) => { if (a > .05 || b > .05) heirs.push([n.id, k, share(a), share(b)]); };
    if (q.outline) { const r = ringOf(q); for (const e of houses.at(boxOf(pairs(r)))) if (e[0].id != q.id) take(e, strewn(r, ringOf(e[0])), strewn(ringOf(e[0]), r)); }
    else if (q.line) for (const e of lines.at(boxOf(pairs(q.line)))) { if (e[0].line && e[0].type == q.type) take(e, alongside(q, e[0]), alongside(e[0], q)); }
    else if (q.deck) { const p = q.deck[0], m = q.deck[q.deck.length >> 1], L = d => hypot(d.at(-1)[0] - d[0][0], d.at(-1)[1] - d[0][1]); for (const e of things.at([p[0] - 30, p[1] - 30, p[0] + 30, p[1] + 30])) { const n = e[0].deck; if (!n || old.has(e[0].id)) continue; const o = n[n.length >> 1], v = max(0, 1 - hypot(o[0] - m[0], o[1] - m[1]) / max(L(q.deck), 20) - abs(L(n) - L(q.deck)) / max(L(q.deck), 20)); take(e, v, v); } }
    else if (q.points) {
      const mine = legs(q), L = mine.reduce((s, l) => s + l[1], 0), found = new Map(); for (const [leg, d] of mine) for (const e of new Set(by.get(leg) || [])) found.set(e, (found.get(e) || 0) + d);
      if (found.size) for (const [e, d] of found) { if (e[0].id != q.id && old.get(e[0].id)?.[0].points && legs(old.get(e[0].id)[0]).some(([l]) => mine.some(m => m[0] == l))) continue; take(e, d / L, d / legs(e[0]).reduce((s, l) => s + l[1], 0)); }
      else if (!now.has(q.id)) for (const e of lines.at(boxOf(linePairs(q)))) if (e[0].points && !old.has(e[0].id) && e[0].type == q.type) take(e, alongside(q, e[0]), alongside(e[0], q));
    } else for (const e of things.at([q.x - 3, q.z - 3, q.x + 3, q.z + 3])) if (e[0].kind == q.kind && !old.has(e[0].id) && hypot(e[0].x - q.x, e[0].z - q.z) < 3) take(e, 1, 1);
    if (heirs.length) H.heirs[q.id] = heirs.sort((a, b) => b[2] - a[2]).slice(0, 40);
  }
  for (const [, [q]] of old) if (q.points) for (const p of q.points) had.has(p.id) ? had.get(p.id).add(q.id) : had.set(p.id, new Set([q.id]));
  for (const [q, k] of news) if (q.points) for (const p of q.points) if (had.has(p.id) && !had.get(p.id).has(q.id)) put(H.joints, p.id, [q.id, k]);
  return H;
}
if (process.argv[1]?.endsWith('compare.mjs')) {
  const [a, b, data] = process.argv.slice(2), date = d => JSON.parse(fs.readFileSync(d + '/world.json')).source.date, from = date(a), to = date(b); if (!(to > from)) throw new Error(`the new data are from ${to}, the old ones from ${from}`);
  const old = read(a), now = read(b), count = m => { const o = {}; for (const [q] of m.values()) { const k = q.kind || 'bridge'; o[k] = (o[k] || 0) + 1; } return o; }, had = count(old), has = count(now), fewer = Object.keys(had).filter(k => had[k] > 50 && (has[k] || 0) < had[k] * .8); if (fewer.length && !process.env.ANYWAY) throw new Error('far fewer than before, something went wrong in the import (ANYWAY=1 goes on): ' + fewer.map(k => `${k} ${had[k]} → ${has[k] || 0}`).join(', '));
  const H = compare(from, to, old, now), n = o => Object.values(o).reduce((s, l) => s + l.length, 0), text = JSON.stringify(H); fs.mkdirSync(data + '/history', { recursive: true }); fs.writeFileSync(`${data}/history/${from}.json`, text + '\n');
  console.log(`${from} → ${to}: changed ${n(H.changed)}, new houses and streets ${n(H.fresh)}, gone ${Object.keys(H.lost).length}, found again ${Object.keys(H.lost).filter(k => H.heirs[k]).length}, ${(text.length / 1024).toFixed(0)} KB`);
}
