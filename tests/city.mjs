/* The map on its own: it must not import anything of the game, and its demo page has to work with and without layers.
   usage: node city.mjs; screenshots go to output/city_*.jpg */
import fs from 'fs'; import path from 'path'; import { open } from './city-page.mjs';
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); };
const root = path.resolve('../game/city'), out = [];
for (const f of fs.readdirSync(root).filter(f => /\.(js|html)$/.test(f))) for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/(?:from\s*|import\(\s*|new URL\(\s*)['"]([^'"]+)['"]/g)) if (m[1] != 'three' && !path.resolve(root, m[1]).startsWith(root)) out.push(f + ' -> ' + m[1]);
ok('the map imports nothing of the game', !out.length, out.join(', '));

const VIEWS = { rynek: '-60,75,190,15,-22', warta: '700,60,-100,60,-15', night: '-1100,60,250,20,-12' };
async function check(name, query, body) { const { p, close, errors } = await open(query); try { await body(p); } finally { ok(name + ': no errors', !errors.length, errors.join(' | ')); await close(); } }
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
    await p.evaluate("fly('2340,40,1800,120,-30')"); ok('no traffic and no garages', await p.evaluate('!demo.map.cars&&!demo.map.garages'));
    ok('the street is whole', await p.evaluate("(()=>{const c=demo.map.city,k=c.scale;return Math.abs(c.H(2368*k,1820*k,17*k)-c.H(2368*k,1820*k))<.01})()")); await p.evaluate('demo.step(1/30);shot()');
  }),
]);
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
