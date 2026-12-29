/* The base turned into tiles against the tiles made by map/, and edits of objects. usage: node world.mjs */
import fs from 'fs'; import { readBase, compileTile, tilesOf, homeOf, THINGS } from '../game/city/world.js';
const dir = '../game/city/data/', near = JSON.stringify; let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); };
const base = k => readBase(JSON.parse(fs.readFileSync(`${dir}base/${k}.json`))), keys = ['b', 'f', ...Object.keys(THINGS)], differ = {}, count = {}, ids = new Set(); let twice = 0, curves = 0, nodes = new Map(), slow = 0;
const tiles = new Map(); for (const f of fs.readdirSync(dir).filter(f => /^r\d/.test(f))) for (const t of JSON.parse(fs.readFileSync(dir + f))) tiles.set(t.i + '_' + t.j, t);
for (const [k, t] of tiles) {
  const B = base(k), start = performance.now(), C = compileTile(k, t, new Map([[k, B]]), []); slow = Math.max(slow, performance.now() - start);
  for (const q of keys) { const a = t[q] || [], b = C[q] || []; count[q] = (count[q] || 0) + a.length; if (near(a) == near(b)) continue; if (a.length != b.length) { differ[q] = (differ[q] || 0) + Math.abs(a.length - b.length) + 1; continue; } a.forEach((r, i) => { if (near(r) != near(b[i])) { differ[q] = (differ[q] || 0) + 1; if (differ[q] < 4) console.log(q, near(r).slice(0, 200), near(b[i]).slice(0, 200)); } }); }
  for (const q of [...B.rows.b, ...B.curves, ...B.areas]) { const id = q.kind + q.id; if (ids.has(id)) { twice++; if (twice < 4) console.log('twice', id, k); } ids.add(id); }
  for (const c of B.curves) { curves++; for (const p of c.points) nodes.set(p.id, (nodes.get(p.id) || 0) + 1); }
}
ok('tiles come out as they were', !Object.keys(differ).length, near(differ)); console.log(near(count)); ok('ids are unique', !twice, twice); console.log('curves', curves, 'shared nodes', [...nodes.values()].filter(n => n > 1).length, 'slowest tile ms', slow.toFixed(0));

const key = homeOf(150, 150), D = tiles.get(key), B = base(key), H = () => 20, run = (e, k = key) => compileTile(k, tiles.get(k), new Map([[key, B], [k, k == key ? B : base(k)]]), e, H), house = B.rows.b.find(b => b.roof == 'flat'), tree = B.rows.t[0];
ok('a removed building goes', run([{ id: house.id, home: key, gone: true }]).b.length == D.b.length - 1);
const high = run([{ id: house.id, home: key, set: { height: 40 }, was: { height: house.height } }]).b, at = B.rows.b.indexOf(house); ok('a changed height changes only that', high[at][0] == 400 && near(high[at].slice(1)) == near(D.b[at].slice(1)) && high.filter((b, i) => near(b) != near(D.b[i])).length == 1);
ok('a thing without an id is found by its place', run([{ id: `tree@${tree.x + .1},${tree.z}`, gone: true }]).t.length == D.t.length - (tree.id[0] == 't' ? 2 : 0), tree.id);
const next = homeOf(650, 150), outline = house.outline.map(r => r.map((v, i) => i & 1 ? v : v + 500)), e = { id: house.id, home: key, set: { outline } }; ok('a moved building changes tiles', tilesOf(e).includes(key) && tilesOf(e).includes(next) && run([e]).b.length == D.b.length - 1 && run([e], next).b.length == tiles.get(next).b.length + 1); ok('and stands on the ground there', run([e], next).b.some(b => b[8][0] == 200 && b[8][1] == 200));
const added = run([{ id: 'u:1', kind: 'bench', x: 151, z: 152, rot: 90 }, { id: 'u:2', kind: 'building', outline: [[150, 150, 160, 150, 160, 160, 150, 160]], height: 12 }, { id: 'u:3', kind: 'from the future' }]); ok('added objects appear, unknown kinds do no harm', added.p.length == (D.p || []).length + 1 && added.b.at(-1)[7].length == 6, near(added.p.at(-1)));

{ // the file with edits: version 1 is taken over, shapes are kept once, unknown things come back
  const { encodeEdits, decodeEdits, applyEdit, models, masks, fenceId, packMask, gone } = await import('../game/city/edits.js'); const cells = Buffer.from(await new Response(new Blob([new Uint8Array(8).fill(4)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()).toString('base64'), shape = { S: .2, lo: [0, 0, 0], N: [2, 2, 2], pal: ['#ffffff'], cells }, mask = new Uint8Array(1e6); mask[77] = 3;
  const load = async f => { const e = await decodeEdits(f); applyEdit({ models: [...e.models], masks: [...e.masks], gone: e.gone, objects: e.objects, kept: e.kept }); return encodeEdits(models, masks); };
  const old = { version: 1, models: [1, 2, 3].map(i => ({ id: 'm' + i, name: 'Kiosk', x: i * 10, z: 5, y: null, rot: 90, ...shape })), cuts: { '18_18': packMask(mask) }, removed: { landmarks: ['townHall'], fences: [fenceId(-12.3, 45.6)] } }, a = await load(old);
  ok('a file of version 1 is taken over', a.version == 2 && a.objects.filter(q => q.kind == 'model').length == 3 && models.get('m2').x == 20 && gone.fences.has(fenceId(-12.3, 45.6)) && gone.sites.has('townHall') && a.objects.some(q => q.id == 'fence@-12.3,45.6') && near(a.cuts) == near(old.cuts)); ok('the same model is stored once', Object.keys(a.atlas.models).length == 1);
  const b = { ...a, weather: { rain: 1 }, atlas: { ...a.atlas, textures: { t: 1 } }, objects: [...a.objects, { id: 'u:9', kind: 'from the future', deep: [1] }, { id: house.id, home: key, set: { height: 40 }, was: { height: 12 } }] }, c = await load(b); ok('unknown parts are written back', near(c.weather) == near(b.weather) && c.atlas.textures.t == 1 && near(c.objects) == near(b.objects)); ok('and once more the same', near(await load(c)) == near(c));
  let said = ''; try { await decodeEdits({ ...b, version: 3 }); } catch (e) { said = e.message; } ok('a newer file is refused', said.includes('newer'));
}
process.exit(bad ? 1 : 0);
