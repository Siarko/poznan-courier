/* The unfinished work, kept in this browser: { file: contents of edits.json }, one for each world. The game reads it when it is opened from the editor. */
const db = new Promise((ok, no) => { const q = indexedDB.open('poznan-map-editor', 1); q.onupgradeneeded = () => q.result.createObjectStore('draft'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); db.catch(() => { });
const run = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const q = f(d.transaction('draft', mode).objectStore('draft')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
/* the world of this page: null = Poznań, else as in data-source.js */
export const world = new URLSearchParams(location.search).get('world') || null;
let name = 'now' + (world ? ':' + world : '');
export const draft = { of: w => { name = 'now' + (w ? ':' + w : ''); }, read: () => run('readonly', s => s.get(name)).catch(() => null), write: v => run('readwrite', s => s.put(v, name)), clear: () => run('readwrite', s => s.delete(name)),
  /* the work as it was before its junctions were changed to links */
  before: () => run('readonly', s => s.get('before-links ' + name)).catch(() => null), keep: v => run('readwrite', s => s.put(v, 'before-links ' + name)) };
