import { objects as edits, objectsAt } from '../edits.js';
import { TYPES, DRIVEN, isCurve, before, after, classOf, pathOf, profile, reach, beside, lineDistance, tilesOfCurve } from '../roads.js';
import { homeOf } from '../world.js';
import { newId } from './names.js';
const { min, max, abs, hypot, round, cos, sin, PI } = Math, cm = v => round(v * 100) / 100, SNAP = 14, SHORTEST = 1; // pixels, metres
export const SIDES = { parking: 2.3, green: 1.5, cycle: 2, walk: 2.5 }; // widths of new strips beside a carriageway, from the inside out
const usual = type => { const [c, w, f, b] = TYPES[type]; if (f == null) return { strips: [{ kind: c > 7 ? 'track' : type == 'cycleway' ? 'cycle' : c > 4 ? 'walk' : 'lane', width: w, dir: 0 }], marked: false }; return { strips: [...Array(b).fill(-1), ...Array(f).fill(1)].map(dir => ({ kind: 'lane', width: w, dir })), marked: c < 3 }; };
const same = (a, b) => JSON.stringify(a) == JSON.stringify(b);

/* The mode of streets, paths and tracks: picks a curve, moves and adds its points, changes its lanes, draws new ones. screen(x, z): pixels of a point of the ground or null; files: createObjects */
export function createStreets({ city, history, changed, note, screen, files }) {
  let picked = null, point = null, section = 0, drag = null, drawn = null, next = 'residential', passing = null, hovered = null; const waiting = new Set(), boxes = new WeakMap(), index = fetch(new URL('../data/base/passing.json', import.meta.url)).then(r => r.json()).then(q => { passing = q; });
  const homes = key => [key, ...(passing?.[key] || [])];
  async function load(key) { await index; await Promise.all(homes(key).map(files.load)); }
  /* true when the curves of a tile are here, otherwise they are on the way */
  function ready(key) { if (passing && homes(key).every(files.known)) return true; if (!waiting.has(key)) { waiting.add(key); load(key).finally(() => waiting.delete(key)); } return false; }
  const boxOf = q => { let b = boxes.get(q); if (!b) { b = [1e9, 1e9, -1e9, -1e9]; for (const p of q.points) { b[0] = min(b[0], p.x); b[1] = min(b[1], p.z); b[2] = max(b[2], p.x); b[3] = max(b[3], p.z); } boxes.set(q, b); } return b; };
  const paths = new WeakMap(), lineOf = q => { let l = paths.get(q); if (!l) paths.set(q, l = pathOf(q).xy); return l; }, cache = new WeakMap(), nowOf = e => { if (!cache.has(e)) cache.set(e, after(e)); return cache.get(e); };
  /* curves around a point as they are now: [id, curve] */
  function* around(x, z, room) {
    const key = homeOf(x, z); if (!ready(key)) return; const hit = q => { const b = boxOf(q), r = room + 20; return x > b[0] - r && z > b[1] - r && x < b[2] + r && z < b[3] + r; };
    for (const k of homes(key)) for (const q of files.curves(k)) if (!edits.has(q.id) && hit(q)) yield [q.id, q]; for (const e of objectsAt.get(key) || []) if (isCurve(e)) { const q = nowOf(e); if (q && hit(q)) yield [e.id, q]; }
  }
  const base = id => { for (const k of files.loaded()) for (const q of files.curves(k)) if (q.id == id) return q; return null; }, get = id => { const e = edits.get(id); return e ? nowOf(e) : base(id); };
  const chosen = () => { const q = picked && get(picked); if (!q) { picked = point = null; return null; } if (point != null && !q.points[point]) point = null; section = min(section, q.sections.length - 1); return q; };
  const level = q => q.sections[0].on == 'ground' || !q.sections[0].on, meeting = p => [...around(p.x, p.z, 1)].filter(([, q]) => q.points.some(o => o.id == p.id));
  /* a carriageway narrows where the only street it continues is narrower */
  function endsOf(id, q) {
    if (classOf(q) > 3) return null; const l = [0, q.points.length - 1].map((i, e) => { const p = q.points[i], w = profile(q.sections[e ? q.sections.length - 1 : 0]), n = meeting(p).filter(([k]) => k != id); if (n.length != 1) return null; const o = n[0][1], at = o.points.findIndex(k => k.id == p.id); if (classOf(o) > 3 || at && at < o.points.length - 1) return null; const v = profile(o.sections[at ? o.sections.length - 1 : 0]); return !v.f == !w.f && !v.b == !w.b && w.width - v.width > .4 && w.width - v.width < 9 ? cm(v.width) : null; }); return l.some(v => v) ? l : null;
  }
  /* changes: [[id, curve as it should be, or null]] */
  function write(name, list) {
    const made = new Map(); for (const [id, q] of list) {
      const e = edits.get(id), first = e ? before(e) : base(id); if (e?.kind || !first) { made.set(id, q && { ...q, id, kind: 'curve' }); continue; } const was = e ? e.was : (({ id, kind, ...rest }) => rest)(first), home = e?.home || homeOf(first.points[0].x, first.points[0].z); if (!q) { made.set(id, { id, home, gone: true, was }); continue; }
      const set = {}, ends = endsOf(id, q); for (const k of ['type', 'name', 'points', 'sections', 'smooth', 'footway']) if (!same(q[k], was[k])) set[k] = q[k] ?? null; made.set(id, Object.keys(set).length ? { id, home, set: ends ? { ...set, ends } : set, was } : null);
    } history.begin(name); city.setObjects([...[...edits.values()].filter(e => !made.has(e.id)), ...[...made.values()].filter(Boolean)]); changed();
  }
  const refused = q => level(q) ? null : 'Mosty i tunele drogowe będzie można zmieniać w następnej części etapu.';
  /* the same point in every curve that has it, or null when a bridge or a tunnel holds it */
  function moved(id, p, to) { const l = meeting(p); if (!l.some(([k]) => k == id)) l.push([id, get(id)]); if (l.some(([, q]) => !level(q))) return null; return l.map(([k, q]) => [k, { ...q, points: q.points.map(o => o.id == p.id ? { ...o, x: cm(to[0]), z: cm(to[1]) } : o) }]); }
  /* the place on the line nearest to a point: { i: the point before it, d, x, z } */
  function nearestOn(q, x, z) { const { xy, at } = pathOf(q); let b = { d: 1e9 }; for (let k = 1; k < xy.length; k++) { const [ax, az] = xy[k - 1], dx = xy[k][0] - ax, dz = xy[k][1] - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), X = ax + dx * t, Z = az + dz * t, d = hypot(x - X, z - Z); if (d < b.d) b = { d, x: X, z: Z, k }; } let i = 0; while (i < at.length - 2 && at[i + 1] < b.k) i++; return { ...b, i }; }
  const withPoint = (q, i, p) => ({ ...q, points: [...q.points.slice(0, i + 1), p, ...q.points.slice(i + 1)] }), pixels = (at, p) => { const s = p && screen(p.x, p.z); return s ? hypot(s[0] - at.x, s[1] - at.y) : 1e9; };
  function under(p) { let best = null, d = 1e9; for (const [id, q] of around(p.x, p.z, 0)) { const off = lineDistance(lineOf(q), p.x, p.z), w = reach(q); if (off < w + .6 && off + w * .7 < d) { d = off + w * .7; best = id; } } return best; }
  /* a point of another curve, or a place on its line, for the end of a new one */
  function snap(p, at) { let best = null, d = SNAP; for (const [id, q] of around(p.x, p.z, 5)) for (const o of q.points) { const e = pixels(at, o); if (e < d) { d = e; best = { id: o.id, x: o.x, z: o.z }; } } if (best) return best; let far = 1e9; for (const [id, q] of around(p.x, p.z, 5)) { if (!level(q)) continue; const n = nearestOn(q, p.x, p.z); if (n.d < far && (pixels(at, n) < SNAP || n.d < .8)) { far = n.d; best = { x: cm(n.x), z: cm(n.z), on: id, i: n.i }; } } return best || { x: cm(p.x), z: cm(p.z) }; }
  function finish() {
    const l = drawn; drawn = null; if (!l || l.length < 2) { if (l) note('Nowa linia musi mieć co najmniej dwa punkty.'); return; } const cut = new Map(), points = l.map(p => { const o = { id: p.id || 'u:' + newId(), x: p.x, z: p.z }; if (p.on) { const q = cut.get(p.on) || get(p.on), n = nearestOn(q, p.x, p.z); cut.set(p.on, withPoint(q, n.i, o)); } return o; }), id = 'u:' + newId(), { strips, marked } = usual(next), q = { type: next, points, smooth: true, sections: [{ at: points[0].id, on: 'ground', marked, strips }] };
    write(NAMES[next], [...cut, [id, q]]); picked = id; point = null; section = 0;
  }
  const patch = (name, make) => { const q = chosen(); if (!q) return; const no = refused(q); if (no) return note(no); write(name, [[picked, make(q)]]); };
  const api = {
    load, get, write, get picked() { return picked; }, get curve() { return chosen(); }, get point() { return point; }, get section() { return section; }, set section(v) { section = max(0, v); point = null; }, get drag() { return drag; }, get drawing() { return drawn; }, get type() { return next; }, set type(v) { next = v; }, locked: () => { const q = chosen(); return q && refused(q); },
    async pick(id, p) { if (p) await load(homeOf(p.x, p.z)); if (get(id)) { picked = id; point = null; section = 0; } },
    async down(p, at, tool) {
      if (tool == 'draw') { if (!p) return; await load(homeOf(p.x, p.z)); const s = snap(p, at), last = drawn?.at(-1); if (last && (hypot(s.x - last.x, s.z - last.z) < SHORTEST || pixels(at, last) < 6)) return finish(); (drawn ||= []).push(s); return; }
      const q = chosen(); if (q) { let d = 11, i = null; q.points.forEach((o, k) => { const e = pixels(at, o); if (e < d) { d = e; i = k; } }); if (i != null) { point = i; const s = q.sections.findLastIndex(k => q.points.findIndex(o => o.id == k.at) <= i); section = max(0, s); if (!refused(q)) drag = { p: q.points[i], x: at.x, y: at.y }; return; } if (p && !refused(q)) { const n = nearestOn(q, p.x, p.z); if (pixels(at, n) < 9) { drag = { add: n, p: { id: 'u:' + newId(), x: cm(n.x), z: cm(n.z) }, x: at.x, y: at.y }; return; } } }
      if (!p) { picked = null; return; } await load(homeOf(p.x, p.z)); const id = under(p); if (id == picked) return; picked = id; point = null; section = 0;
    },
    to(p, at) { if (drag && p && (drag.to || hypot(at.x - drag.x, at.y - drag.y) > 4)) drag.to = [p.x, p.z]; },
    up() {
      const d = drag; drag = null; if (!d?.to) return; const q = chosen(); if (!q) return; if (d.add) { write('Wygięcie', [[picked, withPoint(q, d.add.i, { ...d.p, x: cm(d.to[0]), z: cm(d.to[1]) })]]); point = d.add.i + 1; return; }
      const l = moved(picked, d.p, d.to); if (!l) return note('Ten punkt trzyma most albo tunel, więc na razie zostaje na miejscu.'); write('Przesunięcie punktu', l);
    },
    finish, cancel() { if (drag) { drag = null; return true; } if (drawn) { drawn = null; return true; } if (point != null) { point = null; return true; } const had = !!picked; picked = null; return had; }, back() { if (drawn?.length > 1) drawn.pop(); else drawn = null; },
    remove() { const q = chosen(); if (!q) return; const no = refused(q); if (no) return note(no); if (point != null && q.points.length > 2) return api.removePoint(); write('Usunięcie: ' + (q.name || NAMES[q.type]), [[picked, null]]); picked = point = null; },
    removeAll() { point = null; api.remove(); },
    removePoint() { const q = chosen(); if (point == null || !q) return; if (q.points.length < 3) return api.removeAll(); const p = q.points[point], points = q.points.filter((_, i) => i != point), heir = points[min(point, points.length - 1)].id; let sections = q.sections.map(s => s.at == p.id ? { ...s, at: heir } : s); sections = sections.filter((s, i) => !i || s.at != points.at(-1).id && !sections.slice(0, i).some(o => o.at == s.at)); patch('Usunięcie punktu', q => ({ ...q, points, sections })); point = null; },
    split() { const q = chosen(); if (!q || !(point > 0 && point < q.points.length - 1)) return note('Zaznacz punkt w środku ulicy, od którego ma się zacząć nowy odcinek.'); const at = q.points[point].id; if (q.sections.some(s => s.at == at)) return note('W tym punkcie zaczyna się już odcinek.'); const k = section; patch('Nowy odcinek', q => ({ ...q, sections: [...q.sections.slice(0, k + 1), { ...q.sections[k], at, blend: 15 }, ...q.sections.slice(k + 1)] })); section = k + 1; },
    join() { const k = section; if (!k) return; patch('Połączenie odcinków', q => ({ ...q, sections: q.sections.filter((_, i) => i != k) })); section = k - 1; },
    set(change, name = 'Zmiana ulicy') { patch(name, q => ({ ...q, ...change })); }, setType(type) { const q = chosen(); if (!q) return; patch('Zmiana rodzaju', q => { const [, , f] = TYPES[type], had = profile(q.sections[0]).f + profile(q.sections[0]).b > 0, keep = f != null && had; return { ...q, type, footway: null, sections: q.sections.map(s => ({ ...s, ...(keep ? { marked: TYPES[type][0] < 3 || s.marked } : usual(type)) })) }; }); },
    /* change: { f, b, lane: width, width, marked, blend, left / right: { kind: on } } of the section in the panel */
    setSection(change) {
      const k = section; patch('Zmiana pasów', q => { const s = q.sections[k], p = profile(s), r = { ...s }; if ('blend' in change) r.blend = min(100, max(0, change.blend)); if ('marked' in change) r.marked = change.marked; if ('width' in change) r.strips = s.strips.map(o => ({ ...o, width: min(30, max(.5, change.width)) }));
        if (['f', 'b', 'lane', 'left', 'right'].some(n => n in change)) { let f = min(7, max(0, round(change.f ?? p.f))), b = min(7, max(0, round(change.b ?? p.b))); const none = !p.f && !p.b, lane = min(6, max(2, change.lane ?? p.width / p.lanes.length)); if (!none && !f && !b) { if ('f' in change) b = 1; else f = 1; } if (f + b > 9) f = 9 - b; const lanes = none && !f && !b ? p.lanes : [...Array(b).fill(-1), ...Array(f).fill(1)].map(dir => ({ kind: 'lane', width: cm(lane), dir }));
          const side = (old, want) => want ? Object.keys(SIDES).filter(n => want[n] ?? old.some(o => o.kind == n)).map(n => old.find(o => o.kind == n) || { kind: n, width: SIDES[n], dir: 0 }) : old; r.strips = [...side(p.left, change.left).reverse(), ...lanes, ...side(p.right, change.right)]; }
        return { ...q, sections: q.sections.map((o, i) => i == k ? r : o) }; });
    },
    profile: () => { const q = chosen(); return q && profile(q.sections[section]); }, length: () => { const q = chosen(), l = lineOf(q); let s = 0; for (let i = 1; i < l.length; i++) s += hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; }, crossings: () => { const q = chosen(); return q.points.filter(p => meeting(p).length > 1).length; },
    /* closed loops to draw, in units of the scene; p: where the pointer is */
    marks(p, at, tool) {
      const loops = [], K = city.scale, spot = (x, z) => [x * K, city.ground(x * K, z * K) + .3 * K, z * K], ring = (o, r) => { const l = []; for (let i = 0; i < 14; i++) l.push(...spot(o.x + cos(i * PI / 7) * r, o.z + sin(i * PI / 7) * r)); loops.push(l); }, dense = xy => { const o = []; for (let i = 0; i < xy.length; i++) { const a = xy[i - 1], b = xy[i]; if (a) { const n = min(6, round(hypot(b[0] - a[0], b[1] - a[1]) / 12)); for (let k = 1; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } o.push(b); } return o; };
      const edge = q => { let xy = dense(lineOf(q)); if (xy.length > 180) xy = xy.filter((_, i) => i % ceil(xy.length / 180) == 0 || i == xy.length - 1); const w = reach(q) + .15; loops.push([...beside(xy, w), ...beside(xy, -w).reverse()].flatMap(([x, z]) => spot(x, z))); }, ceil = Math.ceil;
      if (tool == 'draw') { const s = p && snap(p, at); if (s) ring(s, s.id || s.on ? 1.6 : .7); if (drawn) { const l = [...drawn, ...(s && hypot(s.x - drawn.at(-1).x, s.z - drawn.at(-1).z) > .5 ? [s] : [])]; if (l.length > 1) edge({ points: l.map((o, i) => ({ id: i, x: o.x, z: o.z })), smooth: true, sections: [{ strips: usual(next).strips }] }); for (const o of drawn) ring(o, .7); } return loops; }
      let q = chosen(); if (q && drag?.to) { if (drag.add) q = withPoint(q, drag.add.i, { ...drag.p, x: drag.to[0], z: drag.to[1] }); else for (const [id, o] of moved(picked, drag.p, drag.to) || []) if (id == picked) q = o; else edge(o); } if (q) { edge(q); q.points.forEach((o, i) => { if (pixels({ x: 0, y: 0 }, o) < 1e8) ring(o, i == point ? 1.4 : .6); }); }
      const id = !drag && p && under(p); if (id && id != picked) edge(get(id)); return loops;
    },
  }; return api;
}
export const NAMES = { motorway: 'Autostrada', trunk: 'Droga ekspresowa', primary: 'Droga główna', secondary: 'Droga zbiorcza', tertiary: 'Ulica lokalna', unclassified: 'Droga lokalna', residential: 'Ulica osiedlowa', living_street: 'Strefa zamieszkania', motorway_link: 'Łącznica autostrady', trunk_link: 'Łącznica drogi ekspresowej', primary_link: 'Łącznica drogi głównej', secondary_link: 'Łącznica drogi zbiorczej', tertiary_link: 'Łącznica', service: 'Droga dojazdowa', construction: 'Droga w budowie', pedestrian: 'Deptak', footway: 'Chodnik', path: 'Ścieżka', cycleway: 'Droga rowerowa', steps: 'Schody', track: 'Droga gruntowa', tram: 'Tory tramwajowe', rail: 'Tory kolejowe', light_rail: 'Tory szybkiego tramwaju', narrow_gauge: 'Kolejka wąskotorowa' };
