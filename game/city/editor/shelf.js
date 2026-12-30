import { groupOf, newId } from './names.js';
import { folders } from '../edits.js';
const $ = id => document.getElementById(id), node = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const refOf = e => e.type + ':' + e.key, entryAt = ref => ({ type: ref.slice(0, ref.indexOf(':')), key: ref.slice(ref.indexOf(':') + 1) });
const GROUP_FOLDERS = { building: 'buildings', landmark: 'landmarks', tree: 'plants', plant: 'plants', street: 'street', other: 'street', car: 'cars', fence: 'fences' }, FIRST = { models: { buildings: 'Budynki', landmarks: 'Zabytki', plants: 'Drzewa i zieleń', street: 'Wyposażenie ulicy', cars: 'Auta', fences: 'Płoty i mury' }, textures: { wall: 'Ściany', roof: 'Dachy', ground: 'Nawierzchnie' }, tunnels: { linings: 'Odcinki', endings: 'Zakończenia' } }, ALL = { models: 'Wszystkie modele', textures: 'Wszystkie tekstury', tunnels: 'Wszystkie style' }, ADDING = { models: ['Dodaj przykład', 'Dodaj z pliku'], textures: ['Dodaj przykład', 'Dodaj z pliku'], tunnels: ['Nowe zakończenie', 'Nowy odcinek'] }, KIND_OF = e => e.type == 'textures' ? 'textures' : e.type == 'linings' || e.type == 'endings' ? 'tunnels' : 'models', USES = { all: 'wszystkie', wall: 'ściany', roof: 'dachy', ground: 'nawierzchnie' };

/* The shelf at the bottom: folders on the left, models or textures of the open one on the right.
   A folder is { id, name, items: [`type:key`] }; an entry may be in several. Until the first change of folders edits.js holds null and the starting set applies. */
export function createShelf({ app, ask, chosen }) {
  const { library, history, note } = app; let kind = 'models', origin = 'all', use = 'all', open = null, marked = new Set(), last = null, naming = null, dragging = null; const LISTS = { models: 'modele', textures: 'tekstury', tunnels: 'style' };
  const usesOf = e => { const q = library.entryOf(e); return q.uses || [q.use || 'wall']; }, nameOf = e => { const q = library.entryOf(e); return q.name || q.n; };
  function starting(k) { const own = Object.entries(FIRST[k]).map(([id, name]) => ({ id, name, items: [] })), at = id => own.find(f => f.id == id).items; for (const e of library.entries(k)) { const q = library.entryOf(e); if (k == 'tunnels') at(e.type).push(refOf(e)); else if (k == 'textures') { if (q.built) at(q.use).push(refOf(e)); } else if (e.type == 'models') { if (q.building) at('buildings').push(refOf(e)); } else at(GROUP_FOLDERS[e.type == 'landmarks' ? 'landmark' : groupOf(q.kind)]).push(refOf(e)); } return own; }
  const listOf = k => folders[k] || starting(k), known = f => f.items.filter(r => library.entryOf(entryAt(r))), openFolder = () => listOf(kind).find(f => f.id == open);
  /* name: of the step in the history; none = part of the step that is already open */
  function write(k, list, name) { if (name) history.begin(name); folders[k] = list; app.changed(); }
  const without = (l, refs) => l.filter(r => !refs.includes(r)), change = (id, f) => listOf(kind).map(q => q.id == id ? f(q) : q);
  /* from: the folder they leave */
  function put(refs, id, { from = null, name = from ? 'Przeniesienie do katalogu' : 'Dodanie do katalogu' } = {}) { if (from == id) return; write(kind, listOf(kind).map(f => f.id == id ? { ...f, items: [...without(f.items, refs), ...refs] } : f.id == from ? { ...f, items: without(f.items, refs) } : f), name); }
  function take(refs, id) { write(kind, change(id, f => ({ ...f, items: without(f.items, refs) })), 'Wyjęcie z katalogu'); }
  function create() { const id = newId(), names = new Set(listOf(kind).map(f => f.name)); let name = 'Nowy katalog'; for (let n = 2; names.has(name); n++) name = 'Nowy katalog ' + n; open = naming = id; write(kind, [...listOf(kind), { id, name, items: [] }], 'Nowy katalog'); }
  function drop(id) { const f = listOf(kind).find(q => q.id == id); if (open == id) open = null; write(kind, listOf(kind).filter(q => q.id != id), 'Usunięcie katalogu'); note(`Usunięto katalog „${f.name}”. Jego zawartość została w bibliotece.`); }
  function rename(id, name) { naming = null; const old = listOf(kind).find(f => f.id == id)?.name; if (name && name != old) write(kind, change(id, f => ({ ...f, name })), 'Zmiana nazwy katalogu'); else refreshFolders(); }

  const entries = () => { const words = $('shelfSearch').value.trim().toLowerCase(), f = openFolder(), l = f ? known(f).map(entryAt) : library.entries(kind); return l.filter(e => (origin == 'all' || (origin == 'built') == (e.type == 'landmarks' || !!library.entryOf(e).built)) && (kind != 'textures' || use == 'all' || usesOf(e).includes(use)) && (!words || nameOf(e).toLowerCase().includes(words))); };
  function refreshFolders() {
    if (naming && document.activeElement?.closest?.('#folders input')) return; const at = $('folders').scrollTop, row = (id, name, n) => { const b = node('button', { className: 'name', title: name }, name, node('small', { textContent: n })), li = node('li', {}, b); li.dataset.folder = id || ''; li.setAttribute('aria-current', id == open); b.onclick = () => { if (open == id) return; open = id; marked.clear(); $('library').scrollLeft = 0; refresh(); app.refresh(); }; return [li, b]; };
    const all = row(null, ALL[kind], library.entries(kind).length)[0]; let input = null;
    $('folders').replaceChildren(all, ...listOf(kind).map(f => {
      if (f.id == naming) { input = node('input', { type: 'text', value: f.name, maxLength: 40, ariaLabel: 'Nazwa katalogu' }); const box = input, done = ok => { if (naming == f.id) { box.onblur = null; box.blur(); rename(f.id, ok && box.value.trim()); } }; input.onkeydown = e => { if (e.key == 'Enter') done(true); if (e.key == 'Escape') done(false); }; input.onblur = () => done(true); return node('li', {}, input); }
      const [li, b] = row(f.id, f.name, known(f).length); b.onpointerdown = e => { if (!e.button) dragging = { id: f.id, y: e.clientY }; };
      if (f.id == open) li.append(node('button', { className: 'act', textContent: 'Nazwa', title: 'Zmień nazwę katalogu', onclick: () => { naming = f.id; refreshFolders(); } }), node('button', { className: 'act', textContent: 'Usuń', title: 'Usuń katalog. Jego zawartość zostanie w bibliotece.', onclick: () => drop(f.id) })); return li;
    })); $('folders').scrollTop = at; if (input) { input.scrollIntoView({ block: 'nearest' }); input.focus(); input.select(); }
  }
  $('folders').ondblclick = e => { const id = rowAt(e)?.id; if (id) { naming = id; refreshFolders(); } };
  /* folders are put in order by dragging */
  const EDGE = 16; let towards = 0, scrolling = 0; const roll = () => { if (!towards) { scrolling = 0; return; } $('folders').scrollTop += towards; scrolling = requestAnimationFrame(roll); }, nudge = e => { const r = $('folders').getBoundingClientRect(), on = e && e.clientX > r.left && e.clientX < r.right; towards = !on ? 0 : e.clientY < r.top + EDGE && e.clientY > r.top - 2 * EDGE ? -3 : e.clientY > r.bottom - EDGE && e.clientY < r.bottom + 2 * EDGE ? 3 : 0; if (towards && !scrolling) roll(); };
  const rowAt = e => { const li = document.elementFromPoint(e.clientX, e.clientY)?.closest('#folders li[data-folder]'); if (!li) return null; const r = li.getBoundingClientRect(); return { li, id: li.dataset.folder, below: e.clientY > r.top + r.height / 2 }; }, unmark = () => { for (const l of $('folders').children) l.classList.remove('drop', 'before', 'after'); };
  addEventListener('pointermove', e => { if (!dragging) return; if (!e.buttons) { dragging = null; nudge(null); unmark(); return; } if (!dragging.on && Math.abs(e.clientY - dragging.y) < 6) return; dragging.on = true; nudge(e); unmark(); const q = rowAt(e); if (q && q.id != dragging.id) q.li.classList.add(q.id && !q.below ? 'before' : 'after'); });
  addEventListener('pointerup', e => { const d = dragging; dragging = null; nudge(null); if (!d?.on) return; unmark(); const q = rowAt(e); if (!q || q.id == d.id) return; const l = listOf(kind).filter(f => f.id != d.id), moved = listOf(kind).find(f => f.id == d.id), i = q.id ? l.findIndex(f => f.id == q.id) + q.below : 0; l.splice(i, 0, moved); write(kind, l, 'Kolejność katalogów'); });

  function mark(e, q) {
    const ref = refOf(e), l = entries().map(refOf); if (q.shiftKey && last) { const [a, b] = [l.indexOf(last), l.indexOf(ref)].sort((x, y) => x - y); if (a >= 0) for (const r of l.slice(a, b + 1)) marked.add(r); } else if (q.ctrlKey || q.metaKey) { if (!marked.size && chosen()) marked.add(refOf(chosen())); marked.has(ref) ? marked.delete(ref) : marked.add(ref); last = ref; }
    else { marked = new Set([ref]); last = ref; return app.pickEntry(e); } const first = marked.size && entryAt(marked.has(ref) ? ref : [...marked][0]); app.choose(first || null);
  }
  function refresh() {
    if (open && !openFolder()) open = null; for (const [id, v] of [['kind', kind], ['origin', origin], ['uses', use]]) for (const b of $(id).children) b.setAttribute('aria-pressed', Object.values(b.dataset)[0] == v); $('uses').hidden = kind != 'textures'; $('newFolder').disabled = false; [$('sample').textContent, $('load').textContent] = ADDING[kind]; refreshFolders();
    const l = entries(), left = $('library').scrollLeft, now = chosen(); marked = new Set([...marked].filter(r => library.entryOf(entryAt(r)))); if (now && !marked.has(refOf(now))) marked = new Set([refOf(now)]); if (!now) marked.clear();
    $('library').replaceChildren(...l.map(e => { const i = node('img', { alt: '' }), b = node('button', {}, i, nameOf(e)), src = library.pictureOf(e), ref = refOf(e); i.of = library.pictureKey(e); i.entry = e; if (src) i.src = src; b.setAttribute('aria-pressed', marked.has(ref)); b.dataset.key = e.key; b.onclick = q => mark(e, q); b.onpointerdown = q => { if (q.button == 0 && !q.shiftKey && !q.ctrlKey) app.carry(e, i.src, q, marked.has(ref) ? [...marked] : [ref]); }; return node('li', {}, b); }));
    if (!l.length) $('library').append(node('li', { className: 'hint', textContent: openFolder() && !known(openFolder()).length ? `Ten katalog jest pusty. Przeciągnij na niego ${LISTS[kind]} z listy wszystkich albo dodaj plik.` : 'Nic tu nie pasuje do szukania i filtrów.' })); $('library').scrollLeft = left;
  }
  /* one picture at a time, only of what can be seen and after the map has loaded: painting a landmark takes a second or two */
  function paintNext() { if (!document.body.classList.contains('shelf') || library.painting || !app.idle()) return; const box = $('library').getBoundingClientRect(); if (!box.width) return; for (const i of document.querySelectorAll('#library img')) if (!i.src) { const q = i.parentNode.getBoundingClientRect(); if (q.right > box.left && q.left < box.right) return library.paint(i.entry); } }
  library.onThumb = (k, url) => { for (const i of document.querySelectorAll('#library img')) if (i.of == k) i.src = url; };
  function show(k, only = 'all') { if (kind == k && (only == 'all' || use == only)) return; kind = k; open = null; use = only; marked.clear(); last = null; naming = null; }
  $('uses').append(...Object.entries(USES).map(([k, textContent]) => { const b = node('button', { textContent, onclick: () => { use = k; refresh(); $('library').scrollLeft = 0; } }); b.dataset.use = k; return b; }));
  for (const b of $('kind').children) b.onclick = () => { show(b.dataset.kind); refresh(); }; for (const b of $('origin').children) b.onclick = () => { origin = b.dataset.origin; refresh(); }; $('shelfSearch').oninput = refresh; $('newFolder').onclick = create;
  $('shelfToggle').onclick = () => { const on = document.body.classList.toggle('shelf'); $('shelfToggle').setAttribute('aria-pressed', on); $('shelfToggle').blur(); };
  const forGround = () => app.mode == 'terrain' ? { uses: ['ground'] } : {};
  /* a new file goes to the open folder, in the same step of the history as its import */
  async function added(type, make) { const id = open, steps = history.past.at(-1), key = await make(); if (!key) return; if (id && openFolder()?.id == id) put([type + ':' + key], id, { name: history.past.at(-1) == steps ? 'Dodanie do katalogu' : null }); app.pickEntry({ type, key }); } const PICTURES = '.png,.jpg,.jpeg,.webp', style = (type, key) => { open = null; added(type, async () => library.copyStyle({ type, key })); };
  $('load').onclick = () => kind == 'tunnels' ? style('linings', 'arch') : kind == 'models' ? ask('.bbmodel', async (f, name) => { const text = await f.text(); added('models', () => library.importModel(text, name)); }) : ask(PICTURES, (f, name) => added('textures', () => library.importTexture(f, name, null, forGround())));
  $('sample').onclick = async () => kind == 'tunnels' ? style('endings', 'frame') : kind == 'models' ? added('models', async () => library.importModel(await (await library.example('kiosk.bbmodel')).text(), 'Kiosk (przykład)')) : added('textures', async () => library.importTexture(await library.example('wall.png'), 'Klinkier (przykład)', null, { width: 12.8, licence: 'CC0', author: 'Claude', ...forGround() }));
  /* folders of the marked entries, for the panel */
  function refreshChips() {
    const refs = [...marked]; $('inFolders').replaceChildren(...listOf(kind).map(f => { const n = refs.filter(r => f.items.includes(r)).length, b = node('button', { textContent: f.name, title: n == refs.length ? 'Kliknij, żeby wyjąć z tego katalogu' : 'Kliknij, żeby dodać do tego katalogu', onclick: () => n == refs.length ? take(refs, f.id) : put(refs, f.id) }); b.setAttribute('aria-pressed', n == refs.length); return b; }));
  }
  /* makes sure that an entry can be seen, also when the open folder or the filters leave it out */
  function reveal(e) { show(KIND_OF(e)); if (!entries().some(q => refOf(q) == refOf(e))) { open = null; origin = use = 'all'; $('shelfSearch').value = ''; } refresh(); document.querySelector('#library [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }
  return {
    reveal, refresh, refreshChips, kindOf: KIND_OF, get kind() { return kind; }, paintNext, show, adopt: added, folders: listOf, get open() { return open; }, get marked() { return [...marked].map(entryAt); },
    /* a drag over the folders: hover marks the row, land puts the entries there */
    hover(e) { unmark(); nudge(e); const q = e && rowAt(e); if (q?.id && q.id != open) { q.li.classList.add('drop'); return q.id; } return null; }, land(refs, id) { unmark(); nudge(null); put(refs, id, { from: open }); },
  };
}
