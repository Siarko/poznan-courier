import * as THREE from 'three';
import { transitOf, isTransit, isStop, courseOf, lineOf, placesOn, spotOn, KIND, USE as USES } from '../transit.js'; import { isCurve } from '../roads.js'; import { isJunction } from '../crossroads.js'; import { isRule } from '../rules.js'; import { source } from '../data-source.js'; import { newId } from './names.js';
const { hypot, min, max, round, ceil } = Math, cm = v => round(v * 100) / 100, INK = { b: '#58a8ff', t: '#ff5d78', p: '#c58bff' }, REACH = { b: 18, t: 9, p: 14 }, APART = 400; // metres: how far from its line a stop may be (as in transit.js), and between the points that a course of the map gets when it is changed

/* Stops and routes in the mode of the traffic network: what the traffic will do (counted in a worker by the same code), choosing, moving, drawing.
   chosen: { stop: id } or { route: id }; tool: null, 'stop' or 'line' */
export function createTransitTool({ network, history, city, edits, changed, refresh, note, cam }) {
  const kit = network.kit, K = () => city.scale; let on = false, visible = true, raw = null, T = null, first = null, lines = new Map(), lost = new Map(), worker = null, busy = false, sent = null, timer = 0, stale = true, kinds = new Map();
  let chosen = null, handles = null, handle = -1, held = null, tool = null, kind = 'bus', points = [], trial = null, parts = [], drawn = [], at = null;
  const relevant = () => [...edits.values()].filter(q => isCurve(q) || isJunction(q) || isRule(q) || isTransit(q) || q.kind == 'tunnel'), own = () => [...edits.values()].filter(isTransit), kindOf = q => KIND[q.use], routeOf = id => T?.routes.find(q => q.id == id && !q.gone) || null;
  function count() {
    if (!raw) return; T = transitOf(raw.file, raw.rows, own()); kinds = new Map(); for (const q of T.routes) if (!q.gone) for (const s of q.stops) kinds.has(s) ? kinds.get(s).add(kindOf(q)) : kinds.set(s, new Set([kindOf(q)])); if (chosen?.stop && !T.stops.has(chosen.stop) || chosen?.route && !routeOf(chosen.route)) { chosen = null; handles = null; } at = null;
  }
  function compute() {
    clearTimeout(timer); if (!on || !stale || busy) return; const list = relevant(); stale = false; if (sent && sent.length == list.length && sent.every((q, i) => q == list[i])) return; sent = list; busy = true;
    worker ||= Object.assign(new Worker(new URL('../transit-worker.js', import.meta.url), { type: 'module' }), { onerror: e => { busy = false; note('Nie udało się wczytać linii: ' + e.message, true); }, onmessage({ data }) { busy = false; if (data.error) { note('Nie udało się policzyć linii: ' + data.error, true); return refresh(); } raw = data; first = transitOf(data.file, data.rows); lost = data.lost; if (!stale) { lines = new Map(data.lines.map(r => [r.id, r])); ways = null; } count(); refresh(); if (stale) compute(); } }); worker.postMessage({ source, edits: list }); refresh();
  }
  /* the way vehicles go at a stop of the map: its point often lies on the axis of the street, the same for both directions */
  let ways = null; function wayAt(id) { if (!ways) { ways = new Map(); for (const r of lines.values()) for (const [k, s] of r.halts) if (!ways.has(k)) ways.set(k, spotOn(r, s).slice(2, 4)); } return ways.get(id); }
  /* the nearest place of a line: { d, s, side: metres to the right of it } */
  function on_(r, x, z) { let best = { d: 1e9, s: 0, side: 0 }; for (let i = 1; i < r.n; i++) { const a = i * 3, u = r.p[a - 3], v = r.p[a - 1], dx = r.p[a] - u, dz = r.p[a + 2] - v, l2 = dx * dx + dz * dz || 1, t = min(1, max(0, ((x - u) * dx + (z - v) * dz) / l2)), d = hypot(x - u - dx * t, z - v - dz * t); if (d < best.d) best = { d, s: r.l[i - 1] + (r.l[i] - r.l[i - 1]) * t, side: (dx * (z - v) - dz * (x - u)) / Math.sqrt(l2) }; } return best; }
  const serves = (r, s) => { const k = kinds.get(s.id); if (k && !k.has(r.k)) return false; const o = on_(r, s.x, s.z); if (o.d >= REACH[r.k]) return false; if (r.k != 'b') return o; const w = wayAt(s.id), [, , dx, dz] = spotOn(r, o.s); return (w ? w[0] * dx + w[1] * dz > .3 : o.side > -4) && o; }, along_ = (r, list) => list.map(s => [s, serves(r, s)]).filter(o => o[1]).sort((a, b) => a[1].s - b[1].s).map(o => o[0].id);

  /* ---- changes ---- */
  const same = (a, b) => JSON.stringify(a ?? null) == JSON.stringify(b ?? null), tidy = q => JSON.parse(JSON.stringify(q)), original = id => first.stops.get(id) || first.routes.find(q => q.id == id);
  /* list: [[id, fields to set, or null = away, or true = as on the map], …] */
  function write(name, list, more = []) {
    const next = new Map(edits); for (const q of more) next.set(q.id, tidy(q)); for (const [id, set] of list) {
      const e = next.get(id), o = original(id); if (!o) { if (set && set !== true) next.set(id, tidy({ ...e, ...set })); else next.delete(id); continue; } if (set === true) { next.delete(id); continue; } if (!set) { next.set(id, { id, gone: true }); continue; }
      const all = { ...e?.set, ...set }; for (const f in all) if (same(all[f], o[f])) delete all[f]; if (!Object.keys(all).length) next.delete(id); else next.set(id, tidy({ id, set: all, was: Object.fromEntries(Object.keys(all).map(f => [f, o[f] ?? null])) }));
    } history.begin(name); city.setObjects([...next.values()]); changed(); count(); refresh();
  }
  const stopsWith = (q, id) => { const r = lines.get(q.id), l = q.stops.filter(k => k != id); if (l.length < q.stops.length) return l; const s = T.stops.get(id); if (!r?.L) return [...l, id]; const at = on_(r, s.x, s.z).s, i = l.findIndex(k => { const o = T.stops.get(k); return o && on_(r, o.x, o.z).s > at; }); l.splice(i < 0 ? l.length : i, 0, id); return l; };
  /* a course through places, found on the page so that it is there at once; the worker makes the final one */
  function course(list, use) { const o = courseOf(list, use, network.finder(), () => NaN), l = o.parts.map(lineOf).sort((a, b) => b.L - a.L)[0] || lineOf([]); return { ...l, k: KIND[use], cuts: o.cuts, halts: [] }; }
  function shape(name, list) { const q = routeOf(chosen.route), r = course(list, q.use); handles = list; if (r.cuts.length) note('Do jednego z punktów nie da się dojechać. Linia ma przerwę.', true); write(name, [[q.id, { points: list }]]); if (r.L) lines.set(q.id, { ...r, id: q.id }); at = null; }

  /* ---- picture ---- */
  const heightOf = (x, y, z) => (Number.isNaN(y) || y == null ? network.ground(x, z) : y) + .7, stopAt = s => { const g = network.ground(s.x, s.z); return kit.place(s.x, g, s.z); };
  function ribbon(b, r, colour, wide) { const k = K(); let next = 40; for (let i = 1; i < r.n; i++) { const a = i * 3, u = [r.p[a - 3], heightOf(r.p[a - 3], r.p[a - 2], r.p[a - 1]), r.p[a - 1]], v = [r.p[a], heightOf(r.p[a], r.p[a + 1], r.p[a + 2]), r.p[a + 2]]; b.a.push(...u.map(c => c * k)); b.b.push(...v.map(c => c * k)); b.s.push(0, 0); b.look.push(0, 0, 0, colour); b.form.push(wide, 0); b.owner.push(0); if (r.l[i] > next && r.l[i] - r.l[i - 1] > 1) { next = r.l[i] + 120; b.pa.push(...u.map(c => c * k)); b.pb.push(...v.map(c => c * k)); b.plook.push(0, 0, 0, colour); } } }
  function paint() {
    kit.drop(parts); parts = []; drawn = []; if (!on || !T) return; const x = cam.position.x / K(), z = cam.position.z / K(), q = chosen?.route && routeOf(chosen.route), mine = new Set(q?.stops), dots = [], b = kit.bag(); at = [x, z];
    if (q && lines.get(q.id)?.L) ribbon(b, lines.get(q.id), 0, 5); if (trial?.L) ribbon(b, trial, 0, 5); if (chosen?.stop) for (const o of T.routes) if (!o.gone && o.stops.includes(chosen.stop) && lines.get(o.id)?.L) ribbon(b, lines.get(o.id), 0, 2);
    if (visible || q || tool || chosen?.stop) for (const s of T.stops.values()) { const in_ = mine.has(s.id) || chosen?.stop == s.id; if (!in_ && (!visible && !tool || hypot(s.x - x, s.z - z) > 900)) continue; const k = [...kinds.get(s.id) || ['b']]; dots.push({ id: s.id, at: stopAt(s), size: in_ ? chosen?.stop == s.id ? -9 : -7 : 5, who: 127, ink: chosen?.stop == s.id ? '#19c3f0' : in_ ? '#ffffff' : INK[k.includes('t') ? 't' : k[0]] }); }
    if (handles) handles.forEach((p, i) => dots.push({ handle: i, at: stopAt({ x: p[0], z: p[1] }), size: i == handle ? 8 : 6, who: 127, ink: i == handle ? '#19c3f0' : '#43e08a' })); for (const p of points) dots.push({ at: stopAt({ x: p[0], z: p[1] }), size: 6, who: 127, ink: '#43e08a' });
    drawn = dots; parts = [...kit.meshes(b, kit.chosenLines, kit.chosenArrows, 21), ...kit.dotsOf(dots, 25)];
  }
  const M = new THREE.Matrix4(), matrix = () => { cam.updateMatrixWorld(); return M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; };
  function under(p) { const m = matrix(); let best = null, d = 12; for (const o of drawn) { if (o.id == null && o.handle == null) continue; const s = kit.screen(m, ...o.at); if (!s) continue; const v = hypot(s[0] - p.x, s[1] - p.y) - (o.handle != null ? 3 : 0); if (v < d) { d = v; best = o; } } return best; }
  /* metres along the chosen line under a place of the screen, or null */
  function onLine(p) { const r = chosen?.route && lines.get(chosen.route); if (!r?.L) return null; const m = matrix(), k = K(); let best = null, d = 9; for (let i = 1; i < r.n; i++) { const a = i * 3, s = kit.screen(m, r.p[a - 3] * k, heightOf(r.p[a - 3], r.p[a - 2], r.p[a - 1]) * k, r.p[a - 1] * k), e = kit.screen(m, r.p[a] * k, heightOf(r.p[a], r.p[a + 1], r.p[a + 2]) * k, r.p[a + 2] * k); if (!s || !e) continue; const dx = e[0] - s[0], dy = e[1] - s[1], t = min(1, max(0, ((p.x - s[0]) * dx + (p.y - s[1]) * dy) / (dx * dx + dy * dy || 1))), v = hypot(s[0] + dx * t - p.x, s[1] + dy * t - p.y); if (v < d) { d = v; best = r.l[i - 1] + (r.l[i] - r.l[i - 1]) * t; } } return best; }

  const api = {
    get chosen() { return chosen; }, get busy() { return busy || !raw; }, get stops() { return T?.stops || new Map(); }, get routes() { return (T?.routes || []).filter(q => !q.gone); }, get lost() { return lost; }, get held() { return !!held; }, get tool() { return tool; }, get kind() { return kind; }, get shaping() { return !!handles; }, get drawing() { return points.length; }, get trial() { return trial; }, get visible() { return visible; }, get handle() { return handle; }, lineOf: id => lines.get(id), routeOf, kindsOf: id => kinds.get(id), stateOf: id => { const e = edits.get(id); return !e ? null : e.kind ? 'own' : 'changed'; },
    show(v) { on = v; if (v) compute(); else { api.setTool(null); kit.drop(parts); parts = []; drawn = []; } }, setVisible(v) { visible = v; at = null; },
    stale() { stale = true; count(); clearTimeout(timer); if (on) timer = setTimeout(compute, 600); },
    choose(q) { if (q && !(q.stop ? T?.stops.has(q.stop) : routeOf(q.route))) q = null; chosen = q; handles = null; handle = -1; at = null; if (q && network.chosen) network.choose(null); refresh(); },
    placeOf(id) { const s = T?.stops.get(id) || first?.stops.get(id); if (s) return [s.x, s.z]; const r = lines.get(id); if (r?.L) return spotOn(r, r.L / 2); const q = edits.get(id), p = (q?.points || q?.set?.points || [[0, 0]]); return p[p.length >> 1]; },
    /* lines that go by a stop: [{ q: route, stops: do they stop there }, …] */
    passing(id) { const s = T.stops.get(id); return api.routes.filter(q => q.stops.includes(id) || lines.get(q.id)?.L && serves(lines.get(q.id), s)).map(q => ({ q, stops: q.stops.includes(id) })); },
    toggle(route, stop) { const q = routeOf(route), had = q.stops.includes(stop); write(had ? 'Linia omija przystanek' : 'Linia staje na przystanku', [[route, { stops: stopsWith(q, stop) }]]); },
    set: (id, set, name = isStop({ id }) ? 'Zmiana przystanku' : 'Zmiana linii') => write(name, [[id, set]]), restore: ids => { handles = null; write('Powrót do mapy', ids.map(id => [id, true])); },
    remove(id) { const stop = isStop({ id }); chosen = null; handles = null; write(stop ? 'Usunięcie przystanku' : 'Usunięcie linii', [[id, null], ...(stop && !original(id) ? T.routes.filter(q => q.stops.includes(id)).map(q => [q.id, { stops: q.stops.filter(k => k != id) }]) : [])]); },
    /* all stops beside the line */
    gather() { const q = routeOf(chosen.route), r = lines.get(q.id); if (r?.L) write('Przystanki przy trasie', [[q.id, { stops: along_(r, [...T.stops.values()]) }]]); },
    reshape(v) { handle = -1; at = null; if (!v) { handles = null; return refresh(); } const q = routeOf(chosen.route), r = lines.get(q.id); if (!network.graph) return note('Sieć jeszcze się liczy.'); handles = q.points?.map(p => [...p]) || null; if (!handles && r?.L) for (const step of [APART, 220, 110]) { handles = placesOn(r, undefined, step).map(p => p.map(cm)); const o = course(handles, q.use); if (!o.cuts.length && Math.abs(o.L - r.L) < r.L * .02) break; } handles ||= []; refresh(); },
    straight: () => { handles = null; write('Przebieg z mapy', [[chosen.route, { points: null }]]); },
    setTool(t) { tool = t; points = []; trial = null; at = null; if (t == 'line') { chosen = null; handles = null; } if (t == 'stop') handles = null; if (t && network.chosen) network.choose(null); }, setKind(k) { kind = k; points = []; trial = null; at = null; refresh(); },
    /* the pointer goes down on something that can be dragged */
    covers: p => !!handles || !tool && !!T && !!under(p),
    grab(p) { if (tool || !T) return false; const o = under(p); if (!o || o.id != null && o.id != chosen?.stop) return false; held = { o, p, moved: false }; if (o.handle != null) handle = o.handle; return true; },
    drag(p, m) { if (!held) return; if (!held.moved && hypot(p.x - held.p.x, p.y - held.p.y) < 4) return; held.moved = true; held.to = m; const x = cm(m.x), z = cm(m.z); if (held.o.id != null) { const s = T.stops.get(held.o.id); s.x = x; s.z = z; } else handles[held.o.handle] = [x, z]; paint(); },
    release() { const h = held; held = null; if (!h?.moved) { at = null; return refresh(); } const x = cm(h.to.x), z = cm(h.to.z); if (h.o.id != null) { count(); write('Przesunięcie przystanku', [[h.o.id, { x, z }]]); } else shape('Zmiana przebiegu', handles.map((p, i) => i == h.o.handle ? [x, z] : p)); },
    /* a click; true when it was meant for stops and routes */
    click(p, m, shift) {
      if (!T) return !!tool; if (tool == 'stop') { const id = 'stop:u-' + newId(), q = chosen?.route && routeOf(chosen.route), r = q && lines.get(q.id), o = r?.L && on_(r, m.x, m.z); let x = m.x, z = m.z; if (o && o.d < 25) { const [u, v, dx, dz] = spotOn(r, o.s), side = r.k == 'b' ? 2.5 : 2; x = u - dz * side; z = v + dx * side; } const s = { id, kind: 'stop', x: cm(x), z: cm(z), name: 'Nowy przystanek' }; T.stops.set(id, s); write('Nowy przystanek', o && o.d < 25 ? [[q.id, { stops: stopsWith(q, id) }]] : [], [s]); if (!q) api.choose({ stop: id }); return true; }
      if (tool == 'line') { if (!network.graph) { note('Sieć jeszcze się liczy.'); return true; } const l = points.at(-1); if (l && hypot(l[0] - m.x, l[1] - m.z) < 3) return api.finish(); points.push([cm(m.x), cm(m.z)]); if (points.length > 1) { trial = course(points, kind); if (trial.cuts.length) { points.pop(); trial = points.length > 1 ? course(points, kind) : null; note(kind == 'bus' ? 'Autobus tam nie dojedzie. Kliknij na ulicy.' : 'Tam nie ma toru, który łączy się z poprzednim punktem.'); } } at = null; refresh(); return true; }
      const o = under(p); if (o?.id != null) { if (shift && chosen?.route) api.toggle(chosen.route, o.id); else api.choose({ stop: o.id }); return true; } if (handles) { const s = onLine(p); if (s != null) { const r = lines.get(chosen.route), order = handles.map(h => on_(r, ...h).s), i = order.findIndex(v => v > s), [x, z] = spotOn(r, s), l = [...handles]; l.splice(i < 0 ? l.length : i, 0, [cm(x), cm(z)]); handle = i < 0 ? l.length - 1 : i; shape('Nowy punkt trasy', l); return true; } return true; }
      if (chosen?.route && onLine(p) != null) return true; if (chosen) { chosen = null; at = null; } return false;
    },
    back() { points.pop(); trial = points.length > 1 ? course(points, kind) : null; at = null; refresh(); },
    finish() { if (points.length < 2 || !trial?.L) { note('Trasa potrzebuje co najmniej dwóch punktów.'); return true; } const id = 'route:u-' + newId(), r = trial, q = { id, kind: 'route', use: kind, ref: 'N' + (own().filter(q => q.kind == 'route').length + 1), ends: ['', ''], color: '', night: 0, points, stops: along_(r, [...T.stops.values()]) }, name = k => T.stops.get(q.stops.at(k))?.name || ''; q.ends = [name(0), name(-1)]; points = []; trial = null; tool = null; lines.set(id, { ...r, id }); write('Nowa linia', [], [q]); api.choose({ route: id }); return true; },
    /* takes away the point that is chosen */
    dropHandle() { if (handle < 0 || !handles || handles.length < 3) return false; const l = handles.filter((_, i) => i != handle); handle = -1; shape('Usunięcie punktu trasy', l); return true; },
    tick() { if (!on || held) return; const x = cam.position.x / K(), z = cam.position.z / K(); if (!at || hypot(at[0] - x, at[1] - z) > 150) paint(); }, repaint() { at = null; }, USES,
  }; return api;
}
