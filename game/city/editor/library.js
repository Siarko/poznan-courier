import { SITES, isBridge } from '../landmarks.js';
import { parse, loadTextures, voxelize } from '../bbmodel.js';
import { SIZE } from '../wall-textures.js';
import { models, folders, objects, shapes, textures, pictures, materials, MOST_TEXTURES, landmarkOf, keepPicture, packProject, unpackProject } from '../edits.js';
import { usesOf, repeatOf } from '../surface.js'; import { newId, BUILT_NAMES, MAP_THINGS } from './names.js'; import { builtOf, builtKeys } from '../built-textures.js'; import { WALL, ROOF, LAND, ROAD } from '../tile.js'; import { STYLES, ENDS, linings, portals, liningOf, endingOf } from '../tunnel-styles.js'; import { looksOf } from '../tunnels.js'; import { pictureOf as drawnStyle } from './style-pictures.js'; import { kinds, STREETS, kindOf } from '../street-kinds.js';
const { min, max, round, floor, random } = Math, PIECE = 6, THING_OF = new Map(MAP_THINGS.map(q => [q.type || q.kind + (q.shape ?? ''), { ...q, built: true }])), DATA = new URL('../data/', import.meta.url), WRONG = { compressed: 'Ten plik jest skompresowany. Zapisz projekt w Blockbench jeszcze raz bez kompresji.', 'not a model': 'To nie jest projekt Blockbench (.bbmodel).', empty: 'W tym modelu nie ma widocznych części.' };
export const SITE_KEYS = Object.keys(SITES).filter(k => !isBridge(k) && !SITES[k].added);

export const isStyle = e => e?.type == 'linings' || e?.type == 'endings', isKind = e => e?.type == 'streets';
/* Models, textures and styles of tunnels in the library. An entry is { type: models | landmarks | things | textures | linings | endings | streets, key }; linings are styles of parts of tunnels, endings of mouths, streets are kinds of streets.
   snap(mesh): address of a picture of something that is not on the map */
export function createLibrary({ city, history, note, changed, snap, streets }) {
  const styleAt = ({ type, key }) => type == 'streets' ? kindOf(key) : type == 'linings' ? liningOf(key) : endingOf(key), ownStyles = type => type == 'streets' ? kinds : type == 'linings' ? linings : portals, entryOf = ({ type, key }) => type == 'linings' || type == 'endings' || type == 'streets' ? ownStyles(type).get(key) || styleAt({ type, key }) && { ...styleAt({ type, key }), built: true } : type == 'textures' ? textures.get(key) || builtOf(key) && { ...builtOf(key), built: true, name: BUILT_NAMES[key.slice(6)] } : type == 'models' ? shapes.get(key) : type == 'things' ? THING_OF.get(key) : SITES[key], modelOf = ({ type, key }) => type == 'models' ? key : type == 'landmarks' ? 'landmark:' + key : null, copiesOf = e => isKind(e) ? streets().usersOf(e.key) : isStyle(e) ? [...objects.values()].filter(q => q.kind == 'tunnel' && (looksOf(q).includes(e.key))).map(q => q.id) : e.type == 'things' ? [...objects.values()].filter(q => ofThing(q) == e.key).map(q => q.id) : [...models].filter(([, m]) => m.model == modelOf(e)).map(q => 'u:' + q[0]), dressed = key => [...objects.values()].filter(o => usesOf(o).includes(key));
  const ofThing = q => !q.kind || q.gone ? null : q.kind == 'fence' ? q.type : q.kind + (THING_OF.has(q.kind + 0) ? city.shapeOf(q) : '');
  /* a place whose look is of this shape; the other traits of a tree, a bush or a car are left to chance */
  function lot(kind, shape = 0, draw = random) { for (;;) { const look = [0, 0].map(() => floor(draw() * 4999) / 10); if (city.shapeOf({ kind, look }) == shape) return look; } }
  /* a new object of world.js for this entry, without a place */
  function templateOf(e, draw) { if (e.type != 'things') return { kind: 'model', model: modelOf(e) }; const { kind, type, shape } = THING_OF.get(e.key); return type ? { kind, type, height: 0, line: [0, 0, PIECE, 0] } : { kind, look: lot(kind, shape, draw) }; }
  async function shapeOf(text, { scale, size }) { const model = parse(text), images = await loadTextures(model), v = voxelize(model, images, { size, scale }), missing = (model.textures || []).length - images.filter(Boolean).length; return { shape: { S: v.S, lo: v.lo, N: v.N, pal: v.pal, cells: v.cells }, warn: [missing && `Bez tekstur: ${missing}. Zapisz projekt z osadzonymi teksturami.`, v.skipped && `Pominięte elementy innego rodzaju niż bryły i siatki: ${v.skipped}.`, v.S > size + 1e-6 && `Model jest duży, więc kostka ma ${round(v.S * 100)} cm.`].filter(Boolean).join(' ') }; }
  const attempt = async f => { try { return await f(); } catch (e) { note(WRONG[e.message] || 'Nie udało się wczytać: ' + e.message, true); return null; } };
  /* key: replaces this model everywhere it stands; returns the key of the model */
  async function importModel(text, name, key = null) {
    const old = shapes.get(key), source = { scale: old?.source?.scale || 1, size: old?.source?.size || .2 }, r = await attempt(async () => { const q = await shapeOf(text, source); source.packed = await packProject(text); return q; }); if (!r) return null; if (!old) { key = [...shapes].find(([, s]) => s.source?.packed == source.packed)?.[0]; if (key) { note('Ten model jest już w bibliotece.'); return key; } }
    history.begin(old ? 'Podmiana modelu' : 'Dodanie modelu'); city.setShape(key ||= newId(), old ? { ...old, ...r.shape, source } : { name, author: '', licence: '', ...r.shape, source }); changed(); note(r.warn || (old ? 'Podmieniono model we wszystkich miejscach.' : 'Model jest w bibliotece. Kliknij miejsce na mapie, żeby go postawić.')); return key;
  }
  async function projectOf({ source }) { if (!source.packed) { const f = await (await fetch(new URL(source.file, DATA))).json(); for (const [k, url] of Object.entries(f.pictures || {})) pictures.set(k, url); source.packed = f.packed; delete source.file; } return JSON.stringify(await unpackProject(source.packed)); }
  async function reshape(key, change) { const old = shapes.get(key), source = { ...old.source, ...change }, r = await attempt(async () => shapeOf(await projectOf({ source }), source)); if (r) { history.begin('Zmiana kostek modelu'); city.setShape(key, { ...old, ...r.shape, source }); if (r.warn) note(r.warn); } changed(); }
  /* the picture is redrawn, which also drops the camera and place data that photos carry */
  async function pictureOf(blob) {
    const bmp = await createImageBitmap(blob), k = min(1, SIZE / max(bmp.width, bmp.height)), w = max(1, round(bmp.width * k)), h = max(1, round(bmp.height * k)), c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close();
    const d = g.getImageData(0, 0, w, h).data, sum = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4] += d[i]; const out = new Uint8Array(await (await c.convertToBlob(k < 1 ? { type: 'image/jpeg', quality: .9 } : { type: 'image/png' })).arrayBuffer()); let s = ''; for (const b of out) s += String.fromCharCode(b);
    return { picture: keepPicture(`data:image/${k < 1 ? 'jpeg' : 'png'};base64,` + btoa(s)), px: [w, h], mean: '#' + sum.map(v => round(v / w / h).toString(16).padStart(2, '0')).join('') };
  }
  async function importTexture(blob, name, key = null, more = {}) {
    if (!key && textures.size >= MOST_TEXTURES) { note(`W bibliotece mieści się najwyżej ${MOST_TEXTURES} tekstur.`); return null; } let p; try { p = await pictureOf(blob); } catch { note('Nie udało się odczytać tego obrazu. Użyj pliku PNG, JPG albo WebP.', true); return null; } history.begin(key ? 'Podmiana tekstury' : 'Dodanie tekstury'); const old = textures.get(key); key ??= newId();
    city.setTextures([[key, { name, author: '', licence: '', width: 6, rough: .85, glow: 0, tint: false, ...old, ...p, ...more }]]); changed(); note(old ? 'Podmieniono teksturę we wszystkich miejscach.' : more.uses ? 'Nawierzchnia jest w bibliotece. Maluj nią ziemię.' : 'Tekstura jest w bibliotece. Kliknij nią budynek albo wybierz, co ma zastąpić w całym mieście.'); return key;
  }
  /* a texture of the city as one of our own: walls and roofs keep taking the colour of the building, grounds have theirs in the picture */
  async function copyTexture(key) {
    const q = builtOf(key), from = city.wallPixels(q.layer), N = from.size, [w, h] = repeatOf(key), own = q.use == 'ground', tint = own ? hex(q.land != null ? LAND[q.land] : ROAD[q.road]) : null, c = new OffscreenCanvas(N, N), g = c.getContext('2d'), out = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) { const at = ((N - 1 - (i / N | 0)) * N + i % N) * 4; for (let k = 0; k < 3; k++) out.data[i * 4 + k] = own ? seen(linear(from.data[at + k]) / 255 * tint[k]) : from.data[at + k]; out.data[i * 4 + 3] = 255; } g.putImageData(out, 0, 0);
    const d = new OffscreenCanvas(N, round(N * h / w)); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); return importTexture(await d.convertToBlob({ type: 'image/png' }), BUILT_NAMES[key.slice(6)] + ' (kopia)', null, { width: w, tint: !own, uses: [q.use] });
  }
  /* what the library holds for an object of the map: q as in world.js with its look */
  const entryFor = q => { const e = q.kind == 'model' ? landmarkOf(q.model) ? { type: 'landmarks', key: landmarkOf(q.model) } : { type: 'models', key: q.model } : { type: 'things', key: ofThing(q) }; return entryOf(e) ? e : null; };
  /* change: name, author, licence, and for textures their look */
  function describe({ type, key }, change) { if (type == 'streets') return rekind(key, change, 'Zmiana nazwy rodzaju'); if (isStyle({ type })) return restyle({ type, key }, change, 'Zmiana nazwy stylu'); history.begin(type == 'textures' ? 'Zmiana tekstury' : 'Zmiana opisu modelu'); if (type == 'textures') city.setTextures([[key, { ...textures.get(key), ...change }]]); else city.setShape(key, { ...shapes.get(key), ...change }); changed(); }
  /* styles of tunnels: change without null and undefined values; a copy can be changed, a built-in one cannot */
  const clean = s => Object.fromEntries(Object.entries(s).filter(([, v]) => v != null).map(([k, v]) => [k, v && typeof v == 'object' && !Array.isArray(v) ? clean(v) : v])), setStyles = (type, list) => type == 'linings' ? city.setStyles(list) : city.setStyles([], list);
  function restyle({ type, key }, change, name = 'Zmiana stylu') { const old = ownStyles(type).get(key); if (!old) return; history.begin(name); setStyles(type, [[key, clean({ ...old, ...change })]]); changed(); }
  function copyStyle(e) { if (isKind(e)) return addKind(styleAt(e), { from: styleAt(e).from || e.key }); const old = styleAt(e), names = new Set([...ownStyles(e.type).values()].map(s => s.name)), key = newId(), base = old.name.replace(/ \(kopia.*\)$/, ''); let name = base + ' (kopia)'; for (let n = 2; names.has(name); n++) name = `${base} (kopia ${n})`; history.begin('Nowy styl tunelu'); setStyles(e.type, [[key, { ...structuredClone(old), name, from: old.from || e.key }]]); changed(); return key; }
  /* streets of a kind change together with it */
  function rekind(key, change, name) { const old = kinds.get(key); if (!old) return; const kind = clean({ ...old, ...change }); if (kind.edges) kind.edges = kind.edges.map(e => e || null); streets().follow(key, kind, name, () => kinds.set(key, kind)); }
  function copyKind(like, more = {}) { const names = new Set([...kinds.values()].map(s => s.name)), key = newId(), base = more.name || like.name.replace(/ \(kopia.*\)$/, '') + ' (kopia)'; let name = base; for (let n = 2; names.has(name); n++) name = `${base} ${n}`; const { built, ...kind } = structuredClone(like); return [key, { ...kind, ...more, name }]; }
  function addKind(like, more) { const [key, kind] = copyKind(like, more); history.begin('Nowy rodzaj drogi'); kinds.set(key, kind); changed(); return key; }
  function dropKinds(keys) { const fix = l => l.map(s => { if (!keys.includes(s.like)) return s; const { like, ...rest } = s; return rest; }), used = q => (q.sections || q.set?.sections || []).some(s => keys.includes(s.like)); if ([...objects.values()].some(used)) city.setObjects([...objects.values()].map(q => !used(q) ? q : q.sections ? { ...q, sections: fix(q.sections) } : { ...q, set: { ...q.set, sections: fix(q.set.sections) } })); for (const k of keys) kinds.delete(k); }
  /* styles that hold this model or texture */
  const styledBy = ({ type, key }) => type == 'models' ? [...linings.values()].filter(s => s.prop?.model == key).length + [...portals.values()].filter(s => s.model?.model == key).length : type == 'textures' ? [...linings.values()].filter(s => [s.wall, s.vault, s.floor, s.ribs?.skin].includes(key)).length + [...portals.values()].filter(s => s.skin == key).length : 0;
  function strip(keys) {
    const l = [], p = [], hit = k => keys.includes(k); for (const [k, s] of linings) { const n = { ...s }; if (hit(s.wall)) n.wall = 'concrete'; if (hit(s.vault)) delete n.vault; if (hit(s.floor)) n.floor = 'asphalt'; if (hit(s.ribs?.skin)) { const { skin, ...r } = s.ribs; n.ribs = r; } if (hit(s.prop?.model)) delete n.prop; if (JSON.stringify(n) != JSON.stringify(s)) l.push([k, n]); }
    for (const [k, s] of portals) if (hit(s.skin) || hit(s.model?.model)) { const n = { ...s }; if (hit(s.skin)) delete n.skin; if (hit(s.model?.model)) delete n.model; p.push([k, n]); } if (l.length || p.length) city.setStyles(l, p);
  }
  /* tunnels go back to the built-in styles these began as */
  function dropStyles(l) {
    const back = new Map(l.map(e => [e.key, ownStyles(e.type).get(e.key)?.from])), swap = k => k && back.has(k) ? back.get(k) : k, used = [...objects.values()].filter(q => q.kind == 'tunnel' && looksOf(q).some(k => back.has(k)));
    if (used.length) city.setObjects([...objects.values()].map(q => !used.includes(q) ? q : { ...q, style: swap(q.style), points: q.points.map(p => p.style ? { ...p, style: swap(p.style) } : p), ...(q.ends && { ends: q.ends.map(swap) }) }));
    const ends = [...linings].filter(([k, s]) => back.has(s.end) && !back.has(k)).map(([k, s]) => [k, { ...s, end: swap(s.end) }]), gone = type => l.filter(e => e.type == type).map(e => [e.key, null]); city.setStyles([...ends, ...gone('linings')], gone('endings'));
  }
  function setMaterial(kind, key) { history.begin('Tekstura w całym mieście'); const next = { ...materials }; if (key) next[kind] = key; else delete next[kind]; city.setTextures([], next); changed(); }
  function setFolders(kind, list, name) { history.begin(name); folders[kind] = list; changed(); }
  const without = (q, key) => { const r = { ...q }; if (r.texture == key) delete r.texture; const faces = Object.entries(r.faces || {}).filter(e => e[1].texture != key); if (faces.length) r.faces = Object.fromEntries(faces); else delete r.faces; return r; };
  const bare = (q, key) => { if (q.kind) return without(q, key); const set = without(q.set, key), was = { ...q.was }; for (const k of ['texture', 'faces']) if (!(k in set)) delete was[k]; return Object.keys(set).length ? { ...q, set, was } : null; };
  function discard(l) {
    history.begin('Usunięcie z biblioteki'); if (l.some(isStyle)) dropStyles(l.filter(isStyle)); if (l.some(isKind)) dropKinds(l.filter(isKind).map(e => e.key)); strip(l.filter(e => !isStyle(e) && !isKind(e)).map(e => e.key)); for (const e of l) if (e.type == 'models') { for (const id of copiesOf(e)) city.removeModel(id.slice(2)); city.setShape(e.key, null); }
    const keys = l.filter(e => e.type == 'textures').map(e => e.key); if (keys.length) { const used = new Set(keys.flatMap(dressed)); if (used.size) city.setObjects([...objects.values()].map(q => used.has(q) ? keys.reduce((r, key) => r && bare(r, key), q) : q).filter(Boolean)); city.setTextures(keys.map(key => [key, null]), Object.fromEntries(Object.entries(materials).filter(q => !keys.includes(q[1])))); } changed();
  }

  /* ---- pictures of the models ---- */
  const thumbs = new Map(), asked = new Map(), painter = new Worker(new URL('../atlas-worker.js', import.meta.url), { type: 'module' }); let asks = 0, arrived = () => { };
  const pictureKey = e => isStyle(e) || isKind(e) ? styleAt(e) : e.type == 'models' ? shapes.get(e.key).cells : e.type == 'things' ? 'thing:' + e.key : e.key; painter.onmessage = ({ data: { id, blob } }) => { const k = asked.get(id); asked.delete(id); thumbs.set(k, blob ? URL.createObjectURL(blob) : 'data:,'); arrived(k, thumbs.get(k)); };
  const linear = v => 255 * (v / 255) ** 2.2, seen = v => 255 * (v / 255) ** (1 / 2.2), hex = h => [1, 3, 5].map(i => linear(parseInt(h.slice(i, i + 2), 16)));
  /* the lower four floors of a wall, or a piece of a roof or of the ground, in one of the colours the city uses */
  function drawBuilt(key) {
    if (thumbs.has(key)) return thumbs.get(key); const q = builtOf(key), S = 64, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = S; const out = g.createImageData(S, S), tint = q.use == 'wall' ? WALL[q.m][0] : q.use == 'roof' ? ROOF[q.roof][0] : hex(q.land != null ? LAND[q.land] : ROAD[q.road]), from = q.layer != null && city.wallPixels(q.layer);
    for (let i = 0; i < S * S; i++) { const at = from ? ((S - 1 - (i / S | 0)) * from.size + i % S) * 4 : 0; for (let k = 0; k < 3; k++) out.data[i * 4 + k] = seen((from ? linear(from.data[at + k]) / 255 : 1) * tint[k]); out.data[i * 4 + 3] = 255; }
    g.putImageData(out, 0, 0); thumbs.set(key, c.toDataURL()); return thumbs.get(key);
  }
  /* address of the picture, if it is ready */
  const pictureUrl = e => isStyle(e) || isKind(e) ? drawnStyle(e, styleAt(e)) : e.type == 'textures' ? textures.has(e.key) ? pictures.get(textures.get(e.key).picture) : drawBuilt(e.key) : thumbs.get(pictureKey(e));
  function paint(e) { if (e.type == 'things') { let n = 0; const q = city.sample(templateOf(e, () => ++n * .618034 % 1)), k = pictureKey(e); thumbs.set(k, snap(q.mesh)); q.dispose(); arrived(k, thumbs.get(k)); return; } asked.set(++asks, pictureKey(e)); if (e.type == 'models') { const { source, ...shape } = shapes.get(e.key); painter.postMessage({ id: asks, shape }); } else painter.postMessage({ id: asks, landmark: e.key }); }
  return {
    entryOf, modelOf, templateOf, lot, copiesOf, dressed, importModel, reshape, importTexture, copyTexture, copyStyle, restyle, rekind, addKind, styledBy, entryFor, describe, setMaterial, setFolders, discard, pictureOf: pictureUrl, paint, pictureKey, get painting() { return asked.size > 0; }, set onThumb(f) { arrived = f; },
    ofModel: model => landmarkOf(model) ? { type: 'landmarks', key: landmarkOf(model) } : { type: 'models', key: model },
    entries: kind => kind == 'streets' ? [...kinds.keys(), ...Object.keys(STREETS)].map(key => ({ type: 'streets', key })) : kind == 'tunnels' ? [...[[linings, 'linings'], [portals, 'endings']].flatMap(([l, type]) => [...l.keys()].map(key => ({ type, key }))), ...Object.keys(STYLES).map(key => ({ type: 'linings', key })), ...Object.keys(ENDS).map(key => ({ type: 'endings', key }))] : kind == 'textures' ? [...textures.keys(), ...builtKeys].map(key => ({ type: 'textures', key })) : [...[...shapes.keys()].map(key => ({ type: 'models', key })), ...[...THING_OF.keys()].map(key => ({ type: 'things', key })), ...SITE_KEYS.map(key => ({ type: 'landmarks', key }))],
    example: async name => (await fetch(new URL('../examples/' + name, import.meta.url))).blob(),
  };
}
