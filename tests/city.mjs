/* The map on its own: it must not import anything of the game, and its demo page has to work with and without layers.
   usage: node city.mjs; screenshots go to output/city_*.jpg */
import fs from 'fs'; import path from 'path'; import { open } from './city-page.mjs'; import { readBase } from '../game/city/world.js';
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); };
const root = path.resolve('../game/city'), out = [];
for (const f of fs.readdirSync(root).filter(f => /\.(js|html)$/.test(f))) for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/(?:from\s*|import\(\s*|new URL\(\s*)['"]([^'"]+)['"]/g)) if (m[1] != 'three' && !path.resolve(root, m[1]).startsWith(root)) out.push(f + ' -> ' + m[1]);
ok('the map imports nothing of the game', !out.length, out.join(', '));

const base = readBase(JSON.parse(fs.readFileSync('../game/city/data/base/18_18.json'))), size = b => { const r = b.outline[0], x = r.filter((v, i) => !(i & 1)), z = r.filter((v, i) => i & 1); return [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)]; }, middle = b => { const [a, c, d, e] = size(b); return [(a + c) / 2, (d + e) / 2]; };
const flat = base.rows.b.filter(b => { const [x, z] = middle(b), [a, c, d, e] = size(b); return b.roof == 'flat' && b.height > 8 && x > 60 && x < 300 && z > 60 && z < 300 && c - a > 9 && e - d > 9 && c - a < 40; }), [one, two, three] = flat, shift = b => b.outline.map(r => r.map((v, i) => i & 1 ? v - 500 : v)), away = middle(three), house = [[200, -240, 220, -240, 220, -220, 200, -220]];
const spots = [middle(one), middle(two), [away[0], away[1] - 500], [210, -230]], objectEdits = JSON.stringify({ version: 2, atlas: { models: {} }, cuts: {}, objects: [{ id: one.id, home: '18_18', set: { height: 60 }, was: { height: one.height } }, { id: two.id, home: '18_18', gone: true }, { id: three.id, home: '18_18', set: { outline: shift(three) } }, { id: 'u:1', kind: 'building', outline: house, height: 25, wall: 'brick' }] });

const VIEWS = { rynek: '-60,75,190,15,-22', warta: '700,60,-100,60,-15', night: '-1100,60,250,20,-12' };
async function check(name, query, body, edits) { const { p, close, errors } = await open(query, '', edits); try { await body(p); } finally { ok(name + ': no errors', !errors.length, errors.join(' | ')); await close(); } }
await Promise.all([
  ...Object.entries(VIEWS).map(([name, place]) => check(name, '', async p => {
    await p.evaluate(`demo.setTime(${name == 'night' ? 2 : 1})`); await p.evaluate(`fly('${place}')`); const s = await p.evaluate('demo.map.city.stats()'); ok(name + ' loads', s.tileCount > 10 && !s.errors, JSON.stringify(s));
    await p.evaluate('for(let i=0;i<150;i++)demo.step(1/30)'); fs.writeFileSync(`output/city_${name}.jpg`, Buffer.from((await p.evaluate('shot()')).split(',')[1], 'base64'));
    if (name != 'rynek') return;
    ok('traffic runs', await p.evaluate('demo.map.cars.stats().vehicles') > 20); ok('signals are lit', await p.evaluate('demo.map.cars.signals().posts.length') > 100);
    await p.evaluate("fly('-60,75,190,40,-25')"); ok('a blast breaks something', await p.evaluate("(()=>{const c=demo.map.city,smash=c.smash;let n=0;c.smash=(...a)=>{const q=smash(...a);n+=q.n+q.b;return q};demo.blast();demo.step(1/30);c.smash=smash;return n})()") > 0);
  })),
  check('garage', '', async p => { await p.evaluate("fly('2340,40,1800,120,-30')"); const y = await p.evaluate('(()=>{const c=demo.map.city,k=c.scale;return c.H(2368.75*k,1820.12*k,17.5*k)/k})()'); ok('the garage is under the street', Math.abs(y - 16.9) < .5, y); }),
  check('no layers', '?traffic=0&garages=0', async p => {
    await p.evaluate("fly('2340,40,1800,120,-30')"); ok('no traffic and no garages', await p.evaluate('!demo.map.cars&&!demo.map.garages')); const way = use => p.evaluate(async use => { const n = demo.map.network; await n.ready(use); const o = { use }, R = n.route(n.nearest(-1500, 250, o), n.nearest(-850, 420, o), o), w = n.follow(R); w.step(100); return [R.L, w.y]; }, use), ways = [await way('street'), await way('walk')]; ok('routes work without the traffic', ways.every(w => w[0] > 600 && w[0] < 2000 && w[1] > 0 && w[1] < 60), JSON.stringify(ways));
    ok('the street is whole', await p.evaluate("(()=>{const c=demo.map.city,k=c.scale;return Math.abs(c.H(2368*k,1820*k,17*k)-c.H(2368*k,1820*k))<.01})()")); await p.evaluate('demo.step(1/30);shot()');
  }),
  check('edited objects', '?traffic=0', async p => {
    await p.evaluate("fly('150,75,330,0,-25')"); const [tall, none, moved, added] = await p.evaluate(l => { const c = demo.map.city, K = c.scale; return l.map(([x, z]) => { const b = c.near(x * K, z * K).find(b => b.rings && b.x0 < x * K && b.x1 > x * K && b.z0 < z * K && b.z1 > z * K && Math.abs((b.x0 + b.x1) / 2 - x * K) < 1 && Math.abs((b.z0 + b.z1) / 2 - z * K) < 1); return b ? (b.y1 - b.gd) / K : 0; }); }, spots);
    ok('a building grows, one goes, one moves, one is new', Math.abs(tall - 60) < 4 && !none && moved > 5 && Math.abs(added - 25) < 3, [tall, none, moved, added].join()); fs.writeFileSync('output/city_objects.jpg', Buffer.from((await p.evaluate('shot()')).split(',')[1], 'base64'));
  }, objectEdits),
]);
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
