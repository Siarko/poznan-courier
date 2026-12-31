/* Puts a file downloaded from the editor in place of the published one. The Blockbench projects, which only the editor needs, go to data/atlas/, so that the game does not download them.
   usage: node publish.mjs edits.json [../game/city/data] */
import fs from 'fs'; import { decodeEdits, applyEdit, encodeEdits, models, masks, pictures, picturesOf } from '../game/city/edits.js';
const [, , from, to = '../game/city/data'] = process.argv, { edit, pictures: all } = await decodeEdits(JSON.parse(fs.readFileSync(from))); applyEdit(edit); for (const [k, url] of all) pictures.set(k, url);
const file = await encodeEdits(models, masks), { atlas } = file, own = new Set(Object.values(atlas.textures).map(t => t.picture)); fs.mkdirSync(to + '/atlas', { recursive: true });
for (const [k, m] of Object.entries(atlas.models)) { const { packed, ...source } = m.source || {}; if (!packed) continue; fs.writeFileSync(`${to}/atlas/${k}.json`, JSON.stringify({ packed, pictures: Object.fromEntries((await picturesOf(packed)).map(q => [q, atlas.pictures[q]])) })); m.source = { ...source, file: `atlas/${k}.json` }; }
atlas.pictures = Object.fromEntries(Object.entries(atlas.pictures).filter(q => own.has(q[0]))); const text = JSON.stringify(file); fs.writeFileSync(to + '/edits.json', text);
for (const f of fs.readdirSync(to + '/atlas')) if (!atlas.models[f.replace('.json', '')]) fs.rmSync(`${to}/atlas/${f}`);
const nameless = [...Object.values(atlas.models), ...Object.values(atlas.textures)].filter(q => !q.from && (!q.author || !q.licence)).map(q => q.name);
console.log(`models ${Object.keys(atlas.models).length}, textures ${Object.keys(atlas.textures).length}, objects ${file.objects.length}, ${(text.length / 1024).toFixed(1)} KB`); if (nameless.length) console.log('without an author or a licence: ' + nameless.join(', '));
