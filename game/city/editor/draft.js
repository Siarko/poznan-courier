/* The unfinished work, kept in this browser: { file: contents of edits.json }. The game reads it when it is opened from the editor. */
const db = new Promise((ok, no) => { const q = indexedDB.open('poznan-map-editor', 1); q.onupgradeneeded = () => q.result.createObjectStore('draft'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); db.catch(() => { });
const run = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const q = f(d.transaction('draft', mode).objectStore('draft')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
export const draft = { read: () => run('readonly', s => s.get('now')).catch(() => null), write: v => run('readwrite', s => s.put(v, 'now')), clear: () => run('readwrite', s => s.delete('now')) };
