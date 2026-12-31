import * as THREE from 'three'; import { newId } from './names.js'; import { objects as edits } from '../edits.js'; import { isSquare, squareNow, squareFinder, contains, areaOf, boxed } from '../squares.js';
const { hypot, min, max, round } = Math, cm = v => round(v * 100) / 100, LEAST = 4, NEAR = 11; // square metres, pixels
const crosses = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };

/* The tool „Plac”: areas where one walks freely (squares.js). Everything is one step of the common history.
   chosen: id of a square; hole: whether an obstacle in the chosen one is being drawn; corner: [ring, number of its corner] */
export function createSquareTool({ network, history, city, changed, refresh, note, cam }) {
  const kit = network.kit, K = () => city.scale; let on = false, chosen = null, tool = false, hole = false, points = [], over = null, corner = null, held = null, live = null, parts = [], drawn = [], finder = null, of = null;
  const known = () => { const g = network.graph; if (g && of != g) { of = g; finder = squareFinder(g.squares); } return g?.squares || []; }, tidy = q => JSON.parse(JSON.stringify(q));
  const now = id => { const e = edits.get(id); if (e) return squareNow(e); const q = known().find(q => q.id == id); return q ? { id, kind: 'square', name: q.name, use: q.use, rings: q.rings, ...(q.level && { level: q.level }), ...(q.platform && { platform: true }) } : null; };
  function write(name, id, set) {
    const next = new Map(edits), e = next.get(id); if (!set) { if (e?.kind) next.delete(id); else next.set(id, tidy({ id, gone: true, was: e?.was || now(id) })); } else if (e?.kind) next.set(id, tidy({ ...e, ...set })); else { const was = e?.was || now(id), all = { ...e?.set, ...set }; for (const k in all) if (JSON.stringify(all[k] ?? null) == JSON.stringify(was[k] ?? null)) delete all[k]; if (Object.keys(all).length) next.set(id, tidy({ id, set: all, was })); else next.delete(id); }
    put(name, next);
  }
  function put(name, next) { history.begin(name); city.setObjects([...next.values()]); changed(); paint(); refresh(); }
  const flat = l => l.flatMap(p => p.map(cm)), pairs = r => Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2], r[i * 2 + 1]]);
  /* why a ring cannot be used, or null */
  function wrong(l) { if (l.length < 3 || areaOf([flat(l)]) < LEAST) return 'Obszar jest za mały.'; for (let i = 0; i < l.length; i++) for (let j = i + 2; j < l.length; j++) if ((i || j < l.length - 1) && crosses(l[i], l[i + 1], l[j], l[(j + 1) % l.length])) return 'Boki się przecinają.'; return null; }

  /* ---- picture ---- */
  const height = (x, z) => network.ground(x, z) + .7;
  function rim(b, l, closed, colour = 0) { const k = K(); for (let i = closed ? 0 : 1; i < l.length; i++) { const p = l[(i || l.length) - 1], q = l[i], n = max(1, Math.ceil(hypot(q[0] - p[0], q[1] - p[1]) / 8)); for (let j = 0; j < n; j++) { const at = t => { const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; return [x * k, height(x, z) * k, z * k]; }; b.a.push(...at(j / n)); b.b.push(...at((j + 1) / n)); b.s.push(0, 0); b.look.push(0, 0, 0, colour); b.form.push(3.5, 0); b.owner.push(0); } } }
  function paint() {
    kit.drop(parts); parts = []; drawn = []; if (!on) return; const b = kit.bag(), dots = [], put = (p, more) => dots.push({ at: kit.place(p[0], network.ground(...p), p[1]), who: 127, ...more }), q = live || chosen && now(chosen); if (q) q.rings.forEach((r, n) => { const l = pairs(r); rim(b, l, true, n ? 3 : 0); l.forEach((p, i) => { const mine = corner?.[0] == n && corner[1] == i; put(p, { corner: [n, i], size: mine ? 8 : l.length > 60 ? 3 : 5, ink: mine ? '#19c3f0' : '#ffffff' }); }); });
    const l = over && points.length ? [...points, over] : points; if (l.length) { rim(b, l, l.length > 2, hole ? 3 : 1); for (const p of points) put(p, { size: 6, ink: '#43e08a' }); } drawn = dots; parts = [...kit.meshes(b, kit.chosenLines, kit.chosenArrows, 21), ...kit.dotsOf(dots, 25)];
  }
  const M = new THREE.Matrix4(), matrix = () => { cam.updateMatrixWorld(); return M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; };
  function cornerAt(p) { const m = matrix(); let best = null, d = NEAR; for (const o of drawn) { if (!o.corner) continue; const s = kit.screen(m, ...o.at), v = s ? hypot(s[0] - p.x, s[1] - p.y) : 1e9; if (v < d) { d = v; best = o.corner; } } return best; }
  /* a place on a side of the chosen square: [ring, number of the corner after it] */
  function sideAt(p) { const q = chosen && now(chosen); if (!q) return null; const m = matrix(), k = K(), at = c => kit.screen(m, c[0] * k, height(...c) * k, c[1] * k); let best = null, d = 8; q.rings.forEach((r, n) => { const l = pairs(r); l.forEach((c, i) => { const s = at(l[(i || l.length) - 1]), e = at(c); if (!s || !e) return; const dx = e[0] - s[0], dy = e[1] - s[1], t = min(1, max(0, ((p.x - s[0]) * dx + (p.y - s[1]) * dy) / (dx * dx + dy * dy || 1))), v = hypot(s[0] + dx * t - p.x, s[1] + dy * t - p.y); if (v < d) { d = v; best = [n, i]; } }); }); return best; }
  const withRing = (q, n, l) => { const rings = q.rings.map(r => [...r]); if (l) rings[n] = flat(l); else rings.splice(n, 1); return { ...q, rings }; };

  const api = {
    get chosen() { return chosen; }, get tool() { return tool; }, get hole() { return hole; }, get drawing() { return points.length; }, get held() { return !!held; }, get corner() { return corner; }, now, stateOf: id => { const e = edits.get(id); return !e ? null : e.kind ? 'own' : 'changed'; }, areaOf: q => areaOf(q.rings),
    placeOf(id) { const r = now(id)?.rings[0] || edits.get(id)?.was?.rings[0] || [0, 0], b = boxed(r); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, hypot(b[2] - b[0], b[3] - b[1])]; },
    show(v) { on = v; if (!v) { api.setTool(false); chosen = corner = null; } paint(); }, repaint: paint, stale() { if (chosen && !now(chosen)) chosen = corner = null; if (on) paint(); },
    choose(id) { chosen = id && now(id) ? id : null; corner = null; if (chosen && network.chosen) network.choose(null); paint(); refresh(); },
    setTool(v, inside = false) { tool = v; hole = v && inside && !!chosen; points = []; over = null; corner = null; if (v && !hole) chosen = null; if (v && network.chosen) network.choose(null); paint(); },
    hover(m) { over = m ? [m.x, m.z] : null; if (points.length) paint(); },
    /* a click; true when it was meant for squares; hit: what of the network is drawn there */
    click(p, m, hit) {
      if (tool) { const c = points[0], s = c && kit.screen(matrix(), ...kit.place(c[0], network.ground(...c), c[1])); if (points.length > 2 && s && hypot(s[0] - p.x, s[1] - p.y) < NEAR) { api.finish(); return true; } points.push([m.x, m.z]); over = null; paint(); refresh(); return true; }
      if (chosen) { const c = cornerAt(p); if (c) { corner = c; paint(); refresh(); return true; } const s = sideAt(p); if (s) { const [n, i] = s, q = now(chosen), l = pairs(q.rings[n]); l.splice(i, 0, [m.x, m.z]); if (wrong(l)) return true; corner = [n, i]; write('Nowy róg placu', chosen, { rings: withRing(q, n, l).rings }); return true; } }
      if (hit && !(hit.line != null && network.form(hit.line).square)) { if (chosen) api.choose(null); return false; } known(); const l = [...finder?.at(m.x, m.z) || []].map(o => o[0]).filter(q => now(q.id)), fresh = [...edits.values()].filter(q => isSquare(q) && !q.gone).map(q => boxedSquare(squareNow(q))).filter(q => contains(q, m.x, m.z)), q = [...fresh, ...l].sort((a, b) => areaOf(a.rings) - areaOf(b.rings))[0];
      if (q) { api.choose(q.id); return true; } if (chosen) api.choose(null); return false;
    },
    back() { points.pop(); paint(); refresh(); },
    finish() {
      const l = points, bad = wrong(l); if (bad) { note(bad + (l.length < 3 ? ' Plac potrzebuje co najmniej trzech rogów.' : '')); return false; }
      if (hole) { const q = now(chosen); if (!l.every(p => contains(boxedSquare(q), ...p))) { note('Przeszkoda musi leżeć w środku placu.'); return false; } const rings = [...q.rings, flat(l)]; points = []; hole = tool = false; write('Przeszkoda na placu', chosen, { rings }); return true; }
      const id = 'square:u-' + newId(), next = new Map(edits); next.set(id, { id, kind: 'square', name: '', use: ['walk', 'bike'], rings: [flat(l)] }); points = []; tool = false; chosen = id; put('Nowy plac', next); return true;
    },
    grab(p) { if (tool || !chosen) return false; const c = cornerAt(p); if (!c) return false; held = { c, p, moved: false }; return true; },
    drag(p, m) { if (!held || !held.moved && hypot(p.x - held.p.x, p.y - held.p.y) < 4) return; held.moved = true; const [n, i] = held.c, q = now(chosen), l = pairs(q.rings[n]); l[i] = [m.x, m.z]; held.list = l; live = withRing(q, n, l); corner = held.c; paint(); },
    release() { const h = held; held = live = null; if (!h) return; if (!h.moved) { corner = h.c; paint(); return refresh(); } const bad = wrong(h.list); if (bad) { note(bad); return paint(); } write('Zmiana obrysu placu', chosen, { rings: withRing(now(chosen), h.c[0], h.list).rings }); },
    dropCorner() { if (!corner) return false; const [n, i] = corner, q = now(chosen), l = pairs(q.rings[n]).filter((_, k) => k != i); if (l.length < 3 && !n) { note('Plac potrzebuje co najmniej trzech rogów.'); return true; } corner = null; write(l.length < 3 ? 'Usunięcie przeszkody' : 'Usunięcie rogu placu', chosen, { rings: withRing(q, n, l.length < 3 ? null : l).rings }); return true; },
    set: (set, name = 'Zmiana placu') => write(name, chosen, set), openAll: () => write('Usunięcie przeszkód', chosen, { rings: now(chosen).rings.slice(0, 1) }), remove() { const id = chosen; chosen = corner = null; write('Usunięcie placu', id, null); },
    restore(ids) { const next = new Map(edits); for (const id of ids) next.delete(id); put('Powrót do mapy', next); },
  }; return api;
}
const boxedSquare = q => ({ ...q, box: boxed(q.rings[0]) });
