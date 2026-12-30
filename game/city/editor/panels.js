import { gone, masks, models, objects, fencePlace, landmarkOf, materials, textures, packMask } from '../edits.js';
import { SITES } from '../landmarks.js';
import { WALLS } from '../world.js';
import { groupOf, GROUPS, KIND_NAMES, WALL_NAMES, number, parseNumber, counted } from './names.js';
const $ = id => document.getElementById(id), MOST = 200;
const node = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const put = (id, v) => { if (document.activeElement != $(id)) $(id).value = v; };

/* The panel on the right and the shelf at the bottom. app: what main.js lets them do. */
export function createPanels(app) {
  const { objects: things, library, note } = app; let tab = 'props', chosen = null, kind = 'models', origin = 'all', use = 'all', give = null; const textureName = key => library.entryOf({ type: 'textures', key })?.name || 'brak w bibliotece';
  const ask = (accept, f) => { give = f; $('file').accept = accept; $('file').value = ''; $('file').click(); }; $('file').onchange = async () => { const f = $('file').files[0]; if (f) give(f, f.name.replace(/\.[^.]+$/, '')); };

  /* ---- properties ---- */
  const field = (id, use) => { const e = $(id); e.addEventListener('focus', () => e.select()); e.addEventListener('keydown', q => { if (q.key == 'Enter') e.blur(); if (q.key == 'Escape') { e.value = ''; e.blur(); } }); e.onchange = () => { const v = parseNumber(e.value); if (v != null) use(v); refresh(); }; };
  /* a building made taller gets more storeys, not taller windows */
  const storeys = height => { const { q } = one(), n = q.floors || 1; return { height, floors: Math.max(1, Math.round(height * n / q.height)) }; };
  const one = () => app.selected()[0], moveTo = p => { const o = one(); things.place([[o, { x: o.x, z: o.z, y: o.y, rot: o.rot, ...p }]], 'rot' in p ? 'Obrót' : 'Przesunięcie'); };
  field('px', x => moveTo({ x })); field('py', y => moveTo({ z: -y })); field('pz', y => moveTo({ y })); field('rot', rot => moveTo({ rot })); $('grounded').onchange = e => { const o = one(); moveTo({ y: e.target.checked ? null : things.heightOf(o) }); e.target.blur(); };
  field('height', height => things.set([one()], storeys(Math.min(300, Math.max(1, height))))); field('floors', floors => things.set([one()], { floors: Math.min(90, Math.max(1, Math.round(floors))) }));
  $('wall').append(...WALLS.map(w => node('option', { value: w, textContent: WALL_NAMES[w] }))); $('wall').onchange = e => { things.set([one()], { wall: e.target.value }); e.target.blur(); }; $('bare').onclick = () => things.set(app.selected().filter(o => o.kind == 'building'), { texture: null }, 'Zdjęcie tekstury'); $('axes').onchange = e => { app.axes = e.target.value; e.target.blur(); };
  $('copy').onclick = () => app.duplicate(); $('relook').onclick = () => app.relook(); $('delete').onclick = () => app.removeSelected(); $('show').onclick = () => app.flyTo(app.selected()); $('revert').onclick = () => things.revert(app.selected().filter(o => o.first && o.edit).map(o => o.id)); $('under').onclick = () => app.cutUnder(one()); $('clear').onclick = () => app.clearUnder();
  function describe(o) {
    const l = []; if (o.kind == 'building') l.push(counted(o.q.floors || 1, 'kondygnacja', 'kondygnacje', 'kondygnacji')); if (o.first) { const d = Math.hypot(o.x - o.first.x, o.z - o.first.z); if (d > .05) l.push(`przesunięto o ${number(d)} m`); if (o.rot != o.first.rot) l.push('obrócono'); }
    if (o.fixed) l.push('sygnalizator należy do skrzyżowania, można go tylko usunąć'); const s = app.streetAt(o.x, o.z); if (s) l.push('okolica: ' + s); return l.join(', ');
  }
  /* ---- a painted surface ---- */
  const adjust = (id, use) => field(id, v => app.adjust(use(v))); adjust('su', u => ({ u })); adjust('sv', v => ({ v })); adjust('srot', v => ({ rot: ((v % 360) + 360) % 360 })); adjust('ssize', v => ({ size: Math.min(20, Math.max(.05, v / 100)) }));
  $('fitWidth').onclick = () => app.fit('width'); $('fitHeight').onclick = () => app.fit('height'); $('straight').onclick = () => app.adjust({ u: 0, v: 0, rot: 0, size: 1 }); $('strip').onclick = () => app.adjust(null, 'Zdjęcie tekstury'); for (const b of $('scope').children) b.onclick = () => app.scope(b.dataset.scope);
  /* ---- colours by which the textures of a building are multiplied ---- */
  const HUES = { own: 'z mapy', none: 'bez zabarwienia', chosen: 'wybrany kolor' }, NONE = '#ffffff', hued = () => { const l = app.selected().filter(o => o.kind == 'building'), f = l.length ? null : app.tool == 'paint' && app.surface(); return f ? [f.o] : l; };
  for (const part of ['wall', 'roof']) {
    const prop = part + 'Color', put = v => { things.set(hued(), { [prop]: v }, part == 'wall' ? 'Kolor ścian' : 'Kolor dachu'); refresh(); }; $(part + 'Hue').append(...Object.entries(HUES).map(([value, textContent]) => node('option', { value, textContent })));
    $(part + 'Hue').onchange = e => { const v = e.target.value; e.target.blur(); put(v == 'own' ? null : v == 'none' ? NONE : $(prop).value); }; $(prop).onchange = e => { put(e.target.value); e.target.blur(); };
  }
  function refreshHues() {
    if ($('hues').contains(document.activeElement)) return; const l = app.mode == 'objects' ? hued() : []; $('hues').hidden = !l.length; if (!l.length) return; let kept = false;
    for (const part of ['wall', 'roof']) { const prop = part + 'Color', all = new Set(l.map(o => o.q[prop] || '')), v = all.size == 1 ? [...all][0] : null; $(part + 'Hue').value = v == null ? '' : !v ? 'own' : v == NONE ? 'none' : 'chosen'; $(prop).value = v || app.colorOf(l[0], part) || NONE; }
    for (const { q } of l) for (const key of [q.texture, ...Object.values(q.faces || {}).map(f => f.texture)]) { const t = key && library.entryOf({ type: 'textures', key }); if (t && (t.built ? t.use == 'ground' : !t.tint)) kept = true; } $('hueless').hidden = !kept;
  }
  function refreshSurface() {
    const painting = app.tool == 'paint' && app.mode == 'objects', f = painting ? app.surface() : null; $('surface').hidden = !f; $('scopes').hidden = !painting || chosen?.type != 'textures'; for (const b of $('scope').children) b.setAttribute('aria-pressed', b.dataset.scope == app.scope()); if (!f) return; const { look } = f;
    $('surfaceTitle').textContent = f.roof ? 'Dach' : 'Ściana'; $('surfaceAbout').textContent = `${number(f.L)} × ${number(f.H)} m. Tekstura: ${textureName(look.texture)}${look.own ? '' : f.roof ? ' (pokrycie budynku)' : ' (z całego budynku)'}. Przeciągnij ją po ${f.roof ? 'dachu' : 'ścianie'}, żeby ją przesunąć.`; $('svName').textContent = f.roof ? 'Przesunięcie w poprzek (m)' : 'Przesunięcie w górę (m)'; $('fitHeight').textContent = f.roof ? 'Dopasuj do głębokości' : 'Dopasuj do pięter';
    put('su', number(look.u || 0, 2)); put('sv', number(look.v || 0, 2)); put('srot', number(look.rot || 0) + '°'); put('ssize', number((look.size ?? 1) * 100)); $('strip').hidden = !look.own;
  }
  function refreshObject() {
    const l = app.selected(), o = l.length == 1 ? l[0] : null; $('nothing').hidden = l.length > 0 || !!chosen || !$('surface').hidden; $('object').hidden = !o; $('many').hidden = l.length < 2; $('actions').hidden = !l.length; if (!l.length) return;
    const changed = l.filter(o => o.first && o.edit).length; $('revert').hidden = !changed; $('copy').disabled = l.every(o => o.fixed); $('relook').hidden = !l.some(things.varied); const building = o?.kind == 'building', under = o && !o.fixed && (o.kind == 'model' || o.edit) ? app.collisions(o) : 0; $('collision').hidden = !under; if (under) { $('collides').textContent = 'W tym miejscu stoi też ' + counted(under, 'inny obiekt', 'inne obiekty', 'innych obiektów') + '.'; $('under').hidden = o.kind != 'model'; }
    if (!o) { const by = new Map(); for (const q of l) by.set(q.group, (by.get(q.group) || 0) + 1); $('manyTitle').textContent = 'Zaznaczono: ' + counted(l.length, 'obiekt', 'obiekty', 'obiektów'); $('manyAbout').textContent = [...by].map(([g, n]) => `${GROUPS[g].toLowerCase()}: ${n}`).join(', '); return; }
    $('title').textContent = o.name; $('tag').textContent = !o.first ? 'dodany' : o.edit ? 'zmieniony' : 'z mapy'; $('about').textContent = describe(o); put('px', number(o.x, 2)); put('py', number(-o.z, 2)); put('pz', number(things.heightOf(o), 2)); put('rot', number(o.rot) + '°'); $('grounded').checked = o.y == null; for (const k of ['px', 'py', 'pz', 'rot', 'grounded']) $(k).disabled = !!o.fixed;
    $('house').hidden = !building; if (building) { put('height', number(o.q.height)); put('floors', o.q.floors || 1); $('wall').value = o.q.wall; const t = o.q.texture; $('textured').textContent = t ? `Tekstura: ${textureName(t)}` : 'Kliknij teksturę w bibliotece, żeby ją nałożyć'; $('bare').hidden = !t; $('textured').parentNode.classList.toggle('whole', !t); }
  }

  /* ---- library ---- */
  const entries = () => { const words = $('shelfSearch').value.trim().toLowerCase(); return library.entries(kind).filter(e => (origin == 'all' || (origin == 'built') == (e.type == 'landmarks' || !!library.entryOf(e).built)) && (use == 'all' || useOf(e) == use) && (!words || nameOf(e).toLowerCase().includes(words))); }, useOf = e => { const q = library.entryOf(e); return e.type == 'textures' ? q.use || 'wall' : e.type == 'things' ? groupOf(q.kind) : e.type == 'landmarks' ? 'landmark' : 'model'; }, nameOf = e => { const q = library.entryOf(e); return q.name || q.n; }, is = (a, b) => !!a && !!b && a.type == b.type && a.key == b.key;
  function refreshShelf() {
    for (const b of $('kind').children) b.setAttribute('aria-pressed', b.dataset.kind == kind); for (const b of $('origin').children) b.setAttribute('aria-pressed', b.dataset.origin == origin); for (const b of $('uses').children) b.setAttribute('aria-pressed', b.dataset.use == use); const l = entries(), left = $('library').scrollLeft; $('shelfHint').textContent = kind == 'models' ? 'Kliknij model, a potem miejsce na mapie, albo przeciągnij go na mapę.' : 'Kliknij teksturę, a potem ścianę albo dach na mapie.';
    $('library').replaceChildren(...l.map(e => { const i = node('img', { alt: '' }), b = node('button', {}, i, nameOf(e)), src = library.pictureOf(e); i.of = library.pictureKey(e); i.entry = e; if (src) i.src = src; b.setAttribute('aria-pressed', is(e, chosen)); b.dataset.key = e.key; b.onclick = () => app.pickEntry(e); b.onpointerdown = q => { if (q.button == 0 && e.type != 'textures') app.carry(e, i.src, q); }; return node('li', {}, b); })); $('library').scrollLeft = left;
  }
  /* one picture at a time, only of what can be seen and after the map has loaded: painting a landmark takes a second or two */
  function paintNext() { if (!document.body.classList.contains('shelf') || library.painting || !app.idle()) return; const box = $('library').getBoundingClientRect(); if (!box.width) return; for (const i of document.querySelectorAll('#library img')) if (!i.src) { const q = i.parentNode.getBoundingClientRect(); if (q.right > box.left && q.left < box.right) return library.paint(i.entry); } }
  library.onThumb = (k, url) => { for (const i of document.querySelectorAll('#library img')) if (i.of == k) i.src = url; };
  const filters = () => { const l = kind == 'textures' ? { wall: 'ściany', roof: 'dachy', ground: 'nawierzchnie' } : Object.fromEntries(['tree', 'plant', 'car', 'street', 'fence', 'other', 'landmark', 'model'].map(g => [g, g == 'model' ? 'wczytane' : GROUPS[g].toLowerCase()])); use = 'all'; $('uses').replaceChildren(...Object.entries({ all: 'wszystkie', ...l }).map(([k, textContent]) => { const b = node('button', { textContent, onclick: () => { use = k; refreshShelf(); $('library').scrollLeft = 0; } }); b.dataset.use = k; return b; })); };
  for (const b of $('kind').children) b.onclick = () => { kind = b.dataset.kind; filters(); refreshShelf(); }; for (const b of $('origin').children) b.onclick = () => { origin = b.dataset.origin; refreshShelf(); }; filters(); $('shelfSearch').oninput = refreshShelf; const PICTURES = '.png,.jpg,.jpeg,.webp';
  $('load').onclick = () => kind == 'models' ? ask('.bbmodel', async (f, name) => added('models', await library.importModel(await f.text(), name))) : ask(PICTURES, async (f, name) => added('textures', await library.importTexture(f, name)));
  $('sample').onclick = async () => kind == 'models' ? added('models', await library.importModel(await (await library.example('kiosk.bbmodel')).text(), 'Kiosk (przykład)')) : added('textures', await library.importTexture(await library.example('wall.png'), 'Klinkier (przykład)', null, { width: 12.8, licence: 'CC0', author: 'Claude' }));
  function added(type, key) { if (key) app.pickEntry({ type, key }); }
  $('shelfToggle').onclick = () => { const on = document.body.classList.toggle('shelf'); $('shelfToggle').setAttribute('aria-pressed', on); $('shelfToggle').blur(); };
  $('replace').onclick = () => { const { type, key } = chosen; type == 'models' ? ask('.bbmodel', async f => library.importModel(await f.text(), '', key)) : ask(PICTURES, f => library.importTexture(f, '', key)); }; $('discard').onclick = () => { const e = chosen; chosen = null; library.discard(e); }; $('use').onclick = () => app.setTool(chosen.type == 'textures' ? 'paint' : 'insert');
  let shown = 0; $('where').onclick = () => { const l = chosen.type == 'textures' ? library.dressed(chosen.key).map(o => o.id) : library.copiesOf(chosen); app.goToChange(l[shown++ % l.length]); };
  for (const k of ['name', 'author', 'licence']) { $(k).onchange = e => library.describe(chosen, { [k]: e.target.value.trim() || (k == 'name' ? 'Bez nazwy' : '') }); $(k).addEventListener('keydown', e => { if (e.key == 'Enter') e.target.blur(); }); } const between = (a, b, v) => Math.min(b, Math.max(a, v));
  field('scale', v => library.reshape(chosen.key, { scale: between(.05, 50, v) })); field('voxel', v => library.reshape(chosen.key, { size: between(5, 100, v) / 100 })); field('width', v => library.describe(chosen, { width: between(.2, 200, v) })); for (const k of ['rough', 'glow']) $(k).onchange = e => { library.describe(chosen, { [k]: +e.target.value }); e.target.blur(); }; $('tint').onchange = e => { library.describe(chosen, { tint: e.target.checked }); e.target.blur(); };
  $('kinds').append(...WALLS.map(w => { const i = node('input', { type: 'checkbox', name: w }); i.onchange = () => { library.setMaterial(w, i.checked ? chosen.key : null); i.blur(); }; return node('label', { style: 'display:block;margin:4px 0' }, i, WALL_NAMES[w]); }));
  function refreshEntry() {
    if (chosen && !library.entryOf(chosen)) chosen = null; $('entry').hidden = !chosen || app.selected().length > 0; if (!chosen) return; const { type, key } = chosen, q = library.entryOf(chosen), n = type == 'textures' ? library.dressed(key).length : library.copiesOf(chosen).length; $('described').hidden = $('replace').hidden = $('discard').hidden = type == 'landmarks' || !!q.built; if (type == 'things') { for (const k of ['shape', 'look', 'finish', 'cityWide', 'use']) $(k).hidden = k != 'use'; $('where').disabled = !n; $('use').textContent = 'Ustaw na mapie'; $('info').textContent = `${q.name}. ` + (q.type ? 'Odcinek ma 6 m, dłuższy ułożysz z kilku.' : q.kind == 'tree' || q.kind == 'parked_car' ? 'Każda sztuka wygląda trochę inaczej.' : 'Taki sam obiekt stoi już na mapie.') + ` Dodane ręcznie: ${n}.`; return; } $('shape').hidden = type != 'models' || !q.source; $('look').hidden = type != 'textures'; $('finish').hidden = !!q.built; $('cityWide').hidden = type != 'textures'; $('use').hidden = false; $('where').disabled = !n; $('use').textContent = type == 'textures' ? 'Maluj' : 'Ustaw na mapie';
    if (type == 'textures') for (const i of $('kinds').querySelectorAll('input')) i.checked = materials[i.name] == key;
    if (q.built) { $('info').textContent = `${q.name}. ` + (q.use == 'wall' ? `Tekstura używana w mieście, z balkonami i gzymsami jak na mapie. Nałożona ręcznie na budynki: ${n}.` : q.use == 'roof' ? `Pokrycie dachu używane w mieście, można nim pokryć też ściany. Nałożone ręcznie na budynki: ${n}.` : `Nawierzchnia używana w mieście. Można nią pokryć ściany i dachy, malowanie ziemi dojdzie z terenem. Nałożona na budynki: ${n}.`); return; }
    if (type != 'landmarks') for (const k of ['name', 'author', 'licence']) put(k, q[k] || ''); if (type == 'models') { if (q.source) { put('scale', number(q.source.scale, 2)); put('voxel', Math.round(q.source.size * 100)); } const [w, h, d] = q.N.map(v => number((v - 2) * q.S)); $('info').textContent = `${w} × ${d} × ${h} m (szerokość × długość × wysokość), kolory: ${q.pal.length}. Na mapie: ${n}.`; }
    else if (type == 'textures') { put('width', number(q.width)); put('rough', q.rough); put('glow', q.glow); $('tint').checked = q.tint; $('info').textContent = `${q.px.join(' × ')} px, piksel ma ${number(q.width / q.px[0] * 100)} cm. Pojedyncze budynki: ${n}.`; } else $('info').textContent = `${q.n}. Kształt pochodzi z kodu mapy. Dodatkowe kopie na mapie: ${n}.`;
  }

  /* ---- list of what is in view ---- */
  $('groups').append(...Object.entries(GROUPS).map(([g, name]) => { const b = node('button', { textContent: name, title: 'Kliknij, żeby zablokować albo odblokować zaznaczanie' }); b.setAttribute('aria-pressed', 'true'); b.dataset.group = g; b.onclick = () => { const on = app.locked.has(g); on ? app.locked.delete(g) : app.locked.add(g); b.setAttribute('aria-pressed', on); refreshList(); }; return b; }));
  for (const i of document.querySelectorAll('[data-show]')) i.onchange = () => { app.see(i.dataset.show, i.checked); i.blur(); }; $('filter').oninput = () => refreshList();
  const pressable = (name, small, click, twice) => { const b = node('button', { className: 'name' }, name, node('small', { textContent: small })); b.onclick = click; if (twice) b.ondblclick = twice; return b; };
  function refreshList() {
    if (tab != 'list') return; const words = $('filter').value.trim().toLowerCase(), l = app.inView().filter(o => !words || o.name.toLowerCase().includes(words)), chosenIds = new Set(app.selected().map(o => o.id)); $('listTitle').textContent = `W widoku: ${l.length}` + (l.length > MOST ? `, najbliższe ${MOST}` : '');
    $('list').replaceChildren(...l.slice(0, MOST).map(o => { const li = node('li', {}, pressable(o.name, `${Math.round(o.far)} m stąd${o.edit ? ', zmieniony' : ''}`, e => app.select([o.id], e.shiftKey), () => app.flyTo([o]))); li.setAttribute('aria-current', chosenIds.has(o.id)); return li; }));
  }

  /* ---- changes ---- */
  /* { id, name, what, undo } of everything that differs from the published map as it comes from the import */
  function changes() {
    const l = [], cuts = [...masks].filter(([, m]) => m.some(v => v)); for (const q of objects.values()) {
      const k = landmarkOf(q.id), was = things.original(q), set = q.set || {}, what = q.gone ? 'usunięto' : q.kind ? 'dodano' : [('x' in set || 'z' in set) && 'przesunięto', 'rot' in set && 'obrócono', 'y' in set && 'zmieniono wysokość położenia', ('texture' in set || 'faces' in set) && 'nałożono teksturę', ('wallColor' in set || 'roofColor' in set) && 'zmieniono kolor', ['height', 'floors', 'wall', 'roof', 'cover'].some(p => p in set) && 'zmieniono wygląd'].filter(Boolean).join(', ') || 'zmieniono';
      const kind = q.kind || was?.kind || (q.id.includes('@') ? q.id.split('@')[0] : null); l.push({ id: q.id, name: k ? SITES[k]?.n || k : KIND_NAMES[(kind == 'fence' && (was || q).type) || kind] || 'Obiekt', what, undo: () => things.revert([q.id], 'Cofnięcie zmiany') });
    }
    for (const id of models.keys()) l.push({ id: 'u:' + id, name: things.model(id).name, what: 'dodano', undo: () => things.revert(['u:' + id], 'Cofnięcie zmiany') }); for (const k of gone.sites) l.push({ id: 'landmark:' + k, name: SITES[k].n, what: 'usunięto', undo: () => things.revert(['landmark:' + k], 'Cofnięcie zmiany') });
    for (const n of gone.fences) l.push({ id: 'piece@' + n, at: fencePlace(n), name: 'Kawałek płotu', what: 'usunięto', undo: () => app.returnFence(n) }); for (const [key, m] of cuts) { const [i, j] = key.split('_').map(v => v * 500 - 9000), at = packMask(m)[0]; l.push({ id: 'cut@' + key, at: [i + at % 1000 / 2, j + Math.floor(at / 1000) / 2], name: 'Otwory', what: 'okolica: ' + (app.streetAt(i + 250, j + 250) || key), undo: () => app.fill(key) }); }
    for (const w in materials) l.push({ id: 'wall@' + w, name: 'Ściany w całym mieście', what: `${WALL_NAMES[w]} → ${textureName(materials[w])}`, undo: () => library.setMaterial(w, null) }); return l;
  }
  let loading = false; function refreshChanges() {
    const l = changes(); $('count').textContent = 'Zmiany: ' + l.length; $('noChanges').hidden = l.length > 0; if (tab != 'changes') return;
    $('changes').replaceChildren(...l.reverse().slice(0, 400).map(c => { const b = node('button', { className: 'act', textContent: 'Cofnij', title: 'Cofnij tylko tę zmianę' }); b.onclick = c.undo; return node('li', {}, pressable(c.name, c.what, () => { if (!c.id.startsWith('wall@')) app.goToChange(c.id, c.at); }), b); }));
    const missing = [...new Set([...objects.values()].filter(q => q.home && !things.known(q.home)).map(q => q.home))].slice(0, 60); if (missing.length && !loading) { loading = true; Promise.allSettled(missing.map(things.load)).then(() => { loading = false; refreshChanges(); }); }
  }
  for (const b of $('tabs').children) b.onclick = () => open(b.dataset.tab); $('count').onclick = () => open('changes'); function open(t) { tab = t; refresh(); }
  function refresh() {
    const page = tab == 'props' && app.mode == 'cuts' ? 'brush' : tab; for (const b of $('tabs').children) { b.setAttribute('aria-selected', b.dataset.tab == tab); if (b.dataset.tab == 'props') b.textContent = app.mode == 'cuts' ? 'Pędzel' : 'Właściwości'; } for (const b of document.querySelectorAll('[data-page]')) b.hidden = b.dataset.page != page;
    refreshSurface(); refreshHues(); refreshObject(); refreshEntry(); refreshList(); refreshChanges();
  }
  return { refresh, refreshSurface, refreshHues, refreshShelf, paintNext, refreshList, refreshObject, open, changes, ask, get tab() { return tab; }, get chosen() { return chosen; }, choose(e) { chosen = e; if (e) kind = e.type == 'textures' ? 'textures' : 'models'; refreshShelf(); refresh(); } };
}
