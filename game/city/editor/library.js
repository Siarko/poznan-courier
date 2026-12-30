import { SITES, isBridge } from '../landmarks.js';
import { parse, loadTextures, voxelize } from '../bbmodel.js';
import { SIZE } from '../wall-textures.js';
import { models, objects, shapes, textures, pictures, materials, MOST_TEXTURES, landmarkOf, keepPicture, packProject, unpackProject } from '../edits.js';
import { newId } from './names.js';
const { min, max, round } = Math, DATA = new URL('../data/', import.meta.url), WRONG = { compressed: 'Ten plik jest skompresowany. Zapisz projekt w Blockbench jeszcze raz bez kompresji.', 'not a model': 'To nie jest projekt Blockbench (.bbmodel).', empty: 'W tym modelu nie ma widocznych części.' };
export const SITE_KEYS = Object.keys(SITES).filter(k => !isBridge(k) && !SITES[k].added);

/* Models and textures of the library. An entry is { type: models | landmarks | textures, key }. */
export function createLibrary({ city, history, note, changed }) {
  const entryOf = ({ type, key }) => type == 'textures' ? textures.get(key) : type == 'models' ? shapes.get(key) : SITES[key], modelOf = ({ type, key }) => type == 'models' ? key : type == 'landmarks' ? 'landmark:' + key : null, copiesOf = e => [...models].filter(([, m]) => m.model == modelOf(e)).map(q => 'u:' + q[0]), dressed = key => [...objects.values()].filter(o => (o.texture ?? o.set?.texture) == key);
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
    city.setTextures([[key, { name, author: '', licence: '', width: 6, rough: .85, glow: 0, tint: false, ...old, ...p, ...more }]]); changed(); note(old ? 'Podmieniono teksturę we wszystkich miejscach.' : 'Tekstura jest w bibliotece. Kliknij nią budynek albo wybierz, co ma zastąpić w całym mieście.'); return key;
  }
  /* change: name, author, licence, and for textures their look */
  function describe({ type, key }, change) { history.begin(type == 'textures' ? 'Zmiana tekstury' : 'Zmiana opisu modelu'); if (type == 'textures') city.setTextures([[key, { ...textures.get(key), ...change }]]); else city.setShape(key, { ...shapes.get(key), ...change }); changed(); }
  function setMaterial(kind, key) { history.begin('Tekstura w całym mieście'); const next = { ...materials }; if (key) next[kind] = key; else delete next[kind]; city.setTextures([], next); changed(); }
  const bare = q => { const { texture, ...rest } = q; if (q.kind) return rest; const { texture: a, ...set } = q.set, { texture: b, ...was } = q.was || {}; return Object.keys(set).length ? { ...q, set, was } : null; };
  function discard(e) {
    const { type, key } = e; if (type == 'landmarks') return; history.begin('Usunięcie z biblioteki'); if (type == 'models') { for (const id of copiesOf(e)) city.removeModel(id.slice(2)); city.setShape(key, null); }
    else { const used = new Set(dressed(key)); if (used.size) city.setObjects([...objects.values()].map(q => used.has(q) ? bare(q) : q).filter(Boolean)); city.setTextures([[key, null]], Object.fromEntries(Object.entries(materials).filter(q => q[1] != key))); } changed();
  }

  /* ---- pictures of the models ---- */
  const thumbs = new Map(), asked = new Map(), painter = new Worker(new URL('../atlas-worker.js', import.meta.url), { type: 'module' }); let asks = 0, arrived = () => { };
  const pictureKey = e => e.type == 'models' ? shapes.get(e.key).cells : e.key; painter.onmessage = ({ data: { id, blob } }) => { const k = asked.get(id); asked.delete(id); thumbs.set(k, blob ? URL.createObjectURL(blob) : 'data:,'); arrived(k, thumbs.get(k)); };
  /* address of the picture, if it is ready */
  const pictureUrl = e => e.type == 'textures' ? pictures.get(textures.get(e.key).picture) : thumbs.get(pictureKey(e));
  function paint(e) { asked.set(++asks, pictureKey(e)); if (e.type == 'models') { const { source, ...shape } = shapes.get(e.key); painter.postMessage({ id: asks, shape }); } else painter.postMessage({ id: asks, landmark: e.key }); }
  return {
    entryOf, modelOf, copiesOf, dressed, importModel, reshape, importTexture, describe, setMaterial, discard, pictureOf: pictureUrl, paint, pictureKey, get painting() { return asked.size > 0; }, set onThumb(f) { arrived = f; },
    ofModel: model => landmarkOf(model) ? { type: 'landmarks', key: landmarkOf(model) } : { type: 'models', key: model },
    entries: kind => kind == 'textures' ? [...textures.keys()].map(key => ({ type: 'textures', key })) : [...[...shapes.keys()].map(key => ({ type: 'models', key })), ...SITE_KEYS.map(key => ({ type: 'landmarks', key }))],
    example: async name => (await fetch(new URL('../examples/' + name, import.meta.url))).blob(),
  };
}
