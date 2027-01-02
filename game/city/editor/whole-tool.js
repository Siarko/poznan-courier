/* The chosen junction of links moved and turned by arrows and a ring, copied, and removed (the rules are in whole.js). While it goes only its outline is drawn; the streets are written when it is let go. */
import { beside, pathOf, reach } from '../roads.js'; import { layoutOfCurve } from '../paving.js'; import { objects as edits } from '../edits.js'; import { carriedOff, copied, placed, seamless, shifted, throughs, withStood } from './whole.js'; import { bendOf, canGoOn } from './onward.js'; import { isLoop } from './rings.js'; import { alongLine, onPlane } from './gizmo.js'; import { newId, number } from './names.js';
const { max, abs, hypot, round, atan2, PI } = Math, FAR = 3000, STEP = .5, TURN = PI / 12, SLOW = .1, SIGHT = 160, GAP = 90, STRAIGHT = .5; // metres: how far the pointer reaches, a step with Ctrl; radians of a step; the share of a movement with Shift; metres of streets around that are outlined; the widest junction that one street can go over when it is gone; radians: what goes straight on
export function createWholeTool({ joining, streets, history, cam, note, THREE }) {
  const { get } = streets, UP = new THREE.Vector3(0, 1, 0), AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, -1) }, now = () => joining.picked?.kind == 'whole' && streets.paved().find(j => j.id == joining.picked.j) || null; let drag = null;
  const levelAt = (j, x, z) => max(streets.ground(x, z), ...j.links.slice(0, 1).map(l => get(l.a.way)).filter(Boolean).map(q => streets.levelAt(q, j.x, j.z))), lift = (x, z, y) => streets.world(x, y + .35, z).toArray();
  const pulled = way => { const { at, axis } = drag; if (axis == 'x' || axis == 'y') return alongLine(cam.position, way, at, AXES[axis]); const p = onPlane(cam.position, way, at, UP, FAR * streets.scale); return p && (axis == 'turnZ' ? atan2(p.z - at.z, p.x - at.x) : p); };
  const change = to => shifted(drag.j, to, { get, newId, others: streets.paved().filter(j => j.id != drag.j.id), meeting: streets.meeting, high: streets.takeover.high }), where = () => ({ x: drag.j.x, z: drag.j.z, dx: drag.dx, dz: drag.dz, turn: drag.turn });
  /* outlines of what it would be: closed loops [x, y, z, …] in the scene */
  function outlines(r) {
    const go = placed(where()), { x, z } = go(drag.j), out = [], height = drag.copy ? streets.ground : (x, z) => levelAt(drag.j, x, z); for (const s of [drag.j.shape, ...drag.j.shapes || []]) if (s?.fill.length) out.push(s.fill.flatMap(([x, z]) => { const p = go({ x, z }); return lift(p.x, p.z, height(p.x, p.z)); }));
    for (const [, q] of r.streets) { const l = pathOf(q).xy.filter(p => hypot(p[0] - x, p[1] - z) < SIGHT), w = reach(q); if (l.length > 1) out.push([...beside(l, l.map(() => w)), ...beside(l, l.map(() => -w)).reverse()].flatMap(([x, z]) => lift(x, z, drag.copy ? streets.ground(x, z) : streets.levelAt(q, x, z)))); } return out;
  }
  function show() { const r = drag.copy ? carriedOff(drag.copy, where()) : change(where()); drag.stuck = typeof r == 'string'; if (r && !drag.stuck) { drag.made = r; drag.lines = outlines(r); } }
  /* several changes since there were n of them become one step */
  function asOne(n, name) { const { past } = history; if (past.length > n + 1) past.splice(n + 1); if (past.length > n) past[n].name = name; }
  const glued = ([a, e, b, f]) => !!get(a) && !!get(b) && streets.arrivals.merge(a, b, GAP, [e, f]);
  const api = {
    get drag() { return drag; }, get copying() { return !!drag?.copy; }, get j() { return now(); },
    /* the place of the arrows, in the scene */
    grip() { const j = now(); if (!j || drag?.copy) return null; const p = drag ? placed(where())(j) : j; return streets.world(p.x, levelAt(j, p.x, p.z) + 1, p.z); }, held: () => drag && !drag.copy ? drag.axis : null, tools: () => ({ move: drag ? drag.axis != 'turnZ' && (drag.axis == 'plane' || drag.axis) : ['x', 'y', 'plane'], turn: !drag || drag.axis == 'turnZ' ? 'z' : '' }), marks: () => drag?.moved || drag?.copy ? drag.lines || [] : [],
    reading: () => !drag || !drag.moved ? '' : drag.stuck ? 'Tu biegnie tunel' : drag.axis == 'turnZ' ? number(drag.turn * 180 / PI) + '°' : drag.copy ? 'Kliknij, żeby postawić. R obraca' : number(hypot(drag.dx, drag.dz)) + ' m',
    down(axis, way) { const j = now(); if (!j || !axis || drag) return false; drag = { j, axis, at: api.grip(), dx: 0, dz: 0, turn: 0 }; drag.from = pulled(way); if (drag.from == null) drag = null; return !!drag; },
    to(way, { fine, snap } = {}) {
      if (!drag) return; const k = streets.scale, step = (v, s) => snap ? round(v / s) * s : v; if (drag.copy) { const p = streets.place(way); if (!p) return; drag.moved = true; drag.dx = p.x - drag.j.x; drag.dz = p.z - drag.j.z; return show(); }
      const v = pulled(way); if (v == null) return; const slow = fine ? SLOW : 1; if (drag.axis == 'turnZ') { let d = v - drag.from; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; drag.sum = (drag.sum || 0) + d * slow; drag.turn = step(drag.sum, TURN); } else if (drag.axis == 'plane') { const d = v.clone().sub(drag.from).multiplyScalar(slow / k); drag.sum = drag.sum ? drag.sum.add(d) : d; drag.dx = step(drag.sum.x, STEP); drag.dz = step(drag.sum.z, STEP); } else { drag.sum = (drag.sum || 0) + (v - drag.from) * slow / k; const s = step(drag.sum, STEP); drag.dx = drag.axis == 'x' ? s : 0; drag.dz = drag.axis == 'y' ? -s : 0; }
      drag.from = v; drag.moved ||= abs(drag.dx) + abs(drag.dz) > .05 || abs(drag.turn) > .002; if (drag.moved) show();
    },
    async up() {
      const d = drag; if (!d || d.busy) return; if (!d.moved) { if (!d.copy) drag = null; return; } if (d.stuck || !d.made) { drag = null; return note('Przez to skrzyżowanie biegnie tunel, więc nie da się go przesunąć. Najpierw wyprowadź z niego drogę.'); }
      d.busy = true; try { const { x, z } = placed(where())(d.j); for (const [a, b] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) await streets.load(streets.homeAt(x + a * 60, z + b * 60)); const r = d.copy ? carriedOff(d.copy, where()) : change(where()); streets.setLinks(d.copy ? 'Kopia skrzyżowania' : d.axis == 'turnZ' ? 'Obrót skrzyżowania' : 'Przesunięcie skrzyżowania', [[r.j.id, { ...(d.copy ? r.j : withStood(d.j, r.j, r.streets, get)), links: r.j.links.map(l => ({ ...l, fresh: true })) }]], r.streets); joining.choose(edits.has(r.j.id) ? { kind: 'whole', j: r.j.id } : null); if (d.copy) note('Kopia stoi. Pociągnij belkę na końcu jej drogi na inną drogę, żeby je połączyć.'); } finally { drag = null; }
    },
    cancel() { if (!drag) return false; drag = null; return true; }, turn(a = TURN) { if (!drag?.copy) return false; drag.turn += a; if (drag.moved) show(); return true; },
    copy(way) { const j = now(); if (!j || drag) return false; const c = copied(j, get, newId); if (!c) return false; drag = { j, copy: c, dx: 0, dz: 0, turn: 0 }; joining.choose({ kind: 'whole', j: j.id }); if (way) api.to(way); note('Wskaż miejsce kopii i kliknij. R obraca ją o 15°, Esc rezygnuje.'); return true; },
    /* the junction goes, and the street that ran through it is one again */
    remove() {
      const j = now(); if (!j || drag) return false; const n = history.past.length, root = e => get(e.way).from || e.way, pairs = throughs(j, get, (a, b) => { const p = get(a.way), q = get(b.way); if (!canGoOn(p, a.end, q, b.end)) return null; const v = bendOf(p, a.end, q, b.end); return root(a) == root(b) || v < STRAIGHT ? v : null; }), rings = [...new Set(j.links.flatMap(l => [l.a.way, l.b.way]))].filter(id => isLoop(get(id)));
      joining.choose(null); streets.setLinks('Usunięcie skrzyżowania', [[j.id, null]], rings.map(id => [id, null])); const done = pairs.filter(glued).length; asOne(n, 'Usunięcie skrzyżowania'); streets.choose(null); note(done ? `Skrzyżowanie usunięte. ${done > 1 ? 'Drogi przelotowe są znów w jednym kawałku' : 'Droga przelotowa jest znów w jednym kawałku'}, pozostałe mają wolne końce.` : 'Skrzyżowanie usunięte, drogi mają wolne końce.'); return true;
    },
    /* make() takes a road away from others: where only a street remains that was divided for it, its parts are one again. All is one step */
    mended(make) {
      const before = new Set(streets.paved().filter(j => !j.taken && !seamless(j, get)).map(j => j.id)), { past } = history, n = past.length, chosen = make(), had = streets.picked; if (past.length == n) return chosen; const { name } = past[n]; let done = 0; for (const j of streets.paved()) { const l = before.has(j.id) && seamless(j, get); if (l && glued(l)) done++; } if (done) { asOne(n, name); streets.choose(had && get(had) ? had : null); note('Droga, która tędy biegła, jest znów w jednym kawałku. Ctrl+Z cofa.'); } return chosen;
    },
  };
  return api;
}
