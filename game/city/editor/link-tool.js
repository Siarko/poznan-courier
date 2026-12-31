import * as THREE from 'three'; import { curveOf } from '../manual-links.js';
const { hypot, min, max } = Math, DOT = 12, ARC = 9, HOLD = [.17, .83], MOST = 6; // pixels; where on a curve its ends are held; the most bends

/* The tool „Połączenia pasów”: at the chosen node of the network, or in its whole junction, curves from lane to lane are added, led elsewhere, bent and removed by hand (manual-links.js).
   picked: the chosen curve; start: the end of a lane from which a new one is being led */
export function createLinkTool({ network, rules, refresh, note, cam, city }) {
  const kit = network.kit, K = () => city.scale; let on = false, tool = false, picked = null, bend = -1, start = null, held = null, live = null, parts = [], spots = [], of = null, ends = [], arcs = [];
  const node = () => tool ? network.chosen?.node ?? null : null, J = () => network.joins, laneOf = q => network.form(q.line).lanes[q.lane], same = (a, b) => a.line == b.line && a.end == b.end && a.lane == b.lane, keyOf = q => [q.from, q.to].map(s => [s.line, s.end, s.lane].join()).join('>'), armOf = q => [q.who, q.line, q.end].join();
  function look() { const e = node(); of = e; ends = e == null ? [] : J().ends(e); const seen = q => ends.some(s => same(s, q)); arcs = e == null ? [] : J().everything(e).filter(q => seen(q.from) && seen(q.to)); if (picked) { const k = picked; picked = arcs.find(q => keyOf(q) == k.key || q.both && keyOf({ from: q.to, to: q.from }) == k.key); if (picked) picked = Object.assign({ key: keyOf(picked) }, picked); else bend = -1; } }
  const endOf = (s, into) => ends.find(q => same(q, s) && q.into == into), fits = (a, b) => a.into != b.into && a.who == b.who && a.line != b.line && (a.who == 'car' || a.e == b.e); // tracks are joined in their own node

  /* ---- changes ---- */
  const back = l => l?.length ? l.map(([u, v]) => [1 - u, -v]).reverse() : undefined;
  /* the links that lead from one way in, as [its lane, end of a lane, cuts, bends] */
  const listOf = a => arcs.flatMap(q => [[q.from, q.to, q.bends], ...(q.both ? [[q.to, q.from, back(q.bends)]] : [])]).filter(([s]) => s.line == a.line && s.end == a.end && endOf(s, true)?.who == a.who).map(([s, t, bends]) => ({ from: endOf(s, true), to: endOf(t, false), cut: [s.cut, t.cut], bends })).filter(q => q.to);
  /* change(list, from, to) for the lanes of a link, and for the way back when it leads both ways */
  function write(name, pairs, change) {
    const lists = new Map(), open = []; for (const [a, b, ...more] of pairs) { const k = armOf(a); if (!lists.has(k)) lists.set(k, { a, l: listOf(a) }); const o = lists.get(k); o.l = change(o.l, a, b, ...more); if (a.who == 'car' && a.e == b.e && o.l.some(q => q.to.line == b.line && q.to.end == b.end)) open.push([a.e, a.line, b.line]); }
    rules.setLinks(name, [...lists.values()].map(({ a, l }) => { const outs = new Map(); for (const q of ends) if (!q.into && fits(a, q)) outs.has(armOf(q)) || outs.set(armOf(q), q); return { from: a, to: [...outs].map(([k, end]) => ({ end, lanes: l.filter(q => armOf(q.to) == k).map(q => [q.from.seat, q.to.seat, ...q.cut, q.bends]) })) }; }), open);
  }
  const twice = (a, b) => !laneOf(a).dir && !laneOf(b).dir, both = (a, b, ...more) => [[a, b, ...more], ...(twice(a, b) ? [[endOf(b, true), endOf(a, false), ...more.map(back)]] : [])];
  const without = (l, a, b) => l.filter(q => !(same(q.from, a) && same(q.to, b))), pair = q => [endOf(q.from, true), endOf(q.to, false)];
  function add(a, b) { if (a.into != true) [a, b] = [b, a]; if (arcs.some(q => same(q.from, a) && same(q.to, b) || q.both && same(q.from, b) && same(q.to, a))) { pickKey(a, b); return; } write('Połączenie pasów', both(a, b), (l, a, b) => [...without(l, a, b), { from: a, to: b, cut: [a.cut, b.cut] }]); pickKey(a, b); }
  const pickKey = (a, b) => { picked = { key: keyOf({ from: a, to: b }) }; bend = -1; start = null; paint(); refresh(); };
  function drop(q = picked) { const [a, b] = pair(q); picked = null; write('Usunięcie połączenia pasów', q.both ? both(a, b) : [[a, b]], without); paint(); refresh(); }
  function lead(q, a, b) { const [c, d] = pair(q); if (arcs.some(o => o.key != q.key && same(o.from, a) && same(o.to, b))) return note('Te pasy są już połączone.'); const pairs = [...(q.both ? both(c, d) : [[c, d]]).map(p => [...p, 0]), ...both(a, b).map(p => [...p, 1])]; write('Przepięcie połączenia', pairs, (l, a, b, fresh) => fresh ? [...without(l, a, b), { from: a, to: b, cut: [a.cut, b.cut] }] : without(l, a, b)); pickKey(a, b); }
  function shape(q, bends) { const [a, b] = pair(q); write('Kształt połączenia', q.both ? both(a, b, bends) : [[a, b, bends]], (l, a, b, bends) => l.map(o => same(o.from, a) && same(o.to, b) ? { ...o, bends } : o)); paint(); refresh(); }
  function restore(list) { const arms = new Map(list.map(q => [armOf(q), q])); if (arms.size) rules.setLinks('Zwykłe połączenia', [...arms.values()].map(from => ({ from, to: null }))); paint(); refresh(); }
  const handMade = () => [...new Map(ends.filter(q => q.into && rules.linksRule(q.who, q.line, q.d)).map(q => [armOf(q), q])).values()];

  /* ---- picture ---- */
  const height = (x, y, z) => (Number.isNaN(y) ? network.ground(x, z) : y) + .5, along = (p, t) => { let L = 0; const l = p.map((c, i) => L += i ? hypot(c[0] - p[i - 1][0], c[2] - p[i - 1][2]) : 0), s = L * t; let i = 1; while (i < p.length - 1 && l[i] < s) i++; const v = (s - l[i - 1]) / (l[i] - l[i - 1] || 1), a = p[i - 1], b = p[i]; return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v]; };
  const at = ([x, y, z]) => [x * K(), height(x, y, z) * K(), z * K()], chord = q => { const a = q.p[0], b = q.p.at(-1); return { a, X: b[0] - a[0], Z: b[2] - a[2] }; }, placeOf = (q, [u, v]) => { const { a, X, Z } = chord(q); return [a[0] + X * u - Z * v, NaN, a[2] + Z * u + X * v]; }, bendAt = (q, x, z) => { const { a, X, Z } = chord(q), D = X * X + Z * Z || 1, p = x - a[0], r = z - a[2]; return [(p * X + r * Z) / D, (r * X - p * Z) / D]; };
  function paint() {
    kit.drop(parts); parts = []; spots = []; if (!on || node() == null || !J()) return; look(); const b = kit.bag(), dots = [], out = live?.link, dot = (p, size, ink, more) => { dots.push({ at: at(p), size, who: 127, ink }); if (more) spots.push({ at: at(p), ...more }); };
    for (const q of arcs) if (!picked || q.p != picked.p) network.bridge(b, q, q.own ? 2 : 0, .8); if (picked && !out) network.bridge(b, picked, 1, 3); if (out) network.bridge(b, out, 1, 3);
    const used = new Set(arcs.flatMap(q => [keyOf({ from: q.from, to: q.from }), ...(q.both ? [keyOf({ from: q.to, to: q.to })] : [])])), wanted = held?.from || start, twin = new Set();
    for (const q of ends) { const k = [q.line, q.end, q.lane].join(), idle = q.into && !used.has(keyOf({ from: q, to: q })), able = wanted && (fits(wanted, q)); spots.push({ at: at([q.x, q.y, q.z]), end: q }); if (twin.has(k) && !able) continue; twin.add(k); dot([q.x, q.y, q.z], able ? 9 : same(q, wanted || {}) ? 9 : wanted ? 4 : 6, idle ? '#ff3b3b' : able ? '#ffffff' : q.into ? '#43e08a' : '#58a8ff'); }
    if (picked) { const q = out || picked; HOLD.forEach((t, i) => dot(along(q.p, t), 7, '#ffcb47', { hold: i })); (q.bends || []).forEach((v, i) => dot(placeOf(q, v), i == bend ? 8 : 6, i == bend ? '#19c3f0' : '#ffffff', { bend: i })); if (!q.bends?.length) dot(along(q.p, .5), 6, '#ffffff', { bend: -1 }); }
    parts = [...kit.meshes(b, kit.chosenLines, kit.chosenArrows, 21), ...kit.dotsOf(dots, 26)];
  }
  const M = new THREE.Matrix4(), matrix = () => { cam.updateMatrixWorld(); return M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; };
  function spotAt(p, ok = () => true) { const m = matrix(); let best = null, d = DOT; for (const o of spots) { if (!ok(o)) continue; const s = kit.screen(m, ...o.at); if (!s) continue; const v = hypot(s[0] - p.x, s[1] - p.y) - (o.end ? 0 : 2); if (v < d) { d = v; best = o; } } return best; }
  function arcAt(p) { const m = matrix(); let best = null, d = ARC; for (const q of arcs) for (let i = 1; i < q.p.length; i++) { const s = kit.screen(m, ...at(q.p[i - 1])), e = kit.screen(m, ...at(q.p[i])); if (!s || !e) continue; const dx = e[0] - s[0], dy = e[1] - s[1], t = min(1, max(0, ((p.x - s[0]) * dx + (p.y - s[1]) * dy) / (dx * dx + dy * dy || 1))), v = hypot(s[0] + dx * t - p.x, s[1] + dy * t - p.y) - (keyOf(q) == picked?.key ? 2 : 0); if (v < d) { d = v; best = q; } } return best; }
  const curve = (a, b, bends) => ({ from: a, to: b, turn: 0, bends, p: curveOf(a, b, bends) });

  return {
    get tool() { return tool; }, get picked() { return picked; }, get held() { return !!held; }, get start() { return start; }, get ends() { return ends; }, get arcs() { return arcs; }, get bend() { return bend; }, node, handMade, endOf, paint, idle: () => ends.filter(q => q.into && !arcs.some(o => same(o.from, q) || o.both && same(o.to, q))),
    show(v) { on = v; if (!v) { tool = false; picked = start = held = live = null; } paint(); }, setTool(v) { tool = v; network.plain = v; picked = start = held = live = null; bend = -1; paint(); },
    /* a press of the mouse; true when it is meant for the tool */
    grab(p) {
      if (!tool || node() == null) return false; if (of != node()) paint(); const s = spotAt(p); if (s?.hold != null) held = { hold: s.hold, link: picked }; else if (s?.bend != null) held = { bend: s.bend, link: picked }; else if (s?.end) { const q = start && spotAt(p, o => o.end && fits(start, o.end)); held = { from: s.end, onto: q?.end || null }; } else { const q = arcAt(p); if (!q) return false; if (keyOf(q) == picked?.key) held = { arc: true, link: picked }; else held = { pick: q }; } held.p = p; return true;
    },
    drag(p, m) {
      if (!held || !held.moved && hypot(p.x - held.p.x, p.y - held.p.y) < 4) return; held.moved = true; if (held.pick) return;
      if (held.from) { const o = spotAt(p, o => o.end && [held.from, endOf(held.from, !held.from.into)].some(q => q && fits(q, o.end))); if (o) { if (!fits(held.from, o.end)) held.from = endOf(held.from, !held.from.into); held.onto = o.end; } else held.onto = null; const q = held.onto || { ...held.from, x: m.x, y: NaN, z: m.z, dx: held.from.dx, dz: held.from.dz }; live = { link: held.from.into ? curve(held.from, q) : curve(q, held.from) }; if (!held.onto) live.link.p = held.from.into ? [[held.from.x, held.from.y, held.from.z], [m.x, NaN, m.z]] : [[m.x, NaN, m.z], [held.from.x, held.from.y, held.from.z]]; return paint(); }
      const q = held.link; if (held.hold != null) { const [a, b] = pair(q), stay = held.hold ? a : b, o = spotAt(p, o => o.end && fits(stay, o.end)); held.onto = o?.end || null; const to = o?.end; live = { link: to ? curve(held.hold ? a : to, held.hold ? to : b) : { ...q, bends: null, p: held.hold ? [q.p[0], [m.x, NaN, m.z]] : [[m.x, NaN, m.z], q.p.at(-1)] } }; return paint(); }
      const v = bendAt(q, m.x, m.z); if (held.bend == null || held.bend < 0) { const l = q.bends || []; if (l.length >= MOST) return; let k = l.findIndex(o => o[0] > v[0]); if (k < 0) k = l.length; held.list = [...l.slice(0, k), v, ...l.slice(k)]; held.bend = k; } else held.list = (held.list || q.bends).map((o, i) => i == held.bend ? v : o); bend = held.bend; const [a, b] = [q.from, q.to].map((s, i) => endOf(s, !i)); live = { link: curve({ ...a, cut: q.from.cut }, b, held.list) }; paint();
    },
    release() {
      const h = held; held = live = null; if (!h) return; if (h.pick || h.arc && !h.moved) { start = null; bend = -1; picked = h.pick ? { key: keyOf(h.pick) } : picked; paint(); return refresh(); }
      if (h.from) { if (h.moved) { start = null; if (h.onto) return add(h.from, h.onto); note('Upuść łuk na końcu innego pasa.'); } else if (h.onto) return add(start, h.onto); else { start = start && same(start, h.from) ? null : h.from; picked = null; } paint(); return refresh(); }
      if (h.hold != null) { if (!h.moved || !h.onto) { paint(); return; } const [a, b] = pair(h.link); if (same(h.onto, h.hold ? b : a)) return paint(); return lead(h.link, h.hold ? a : h.onto, h.hold ? h.onto : b); }
      if (h.moved && h.list) return shape(h.link, h.list); bend = h.bend ?? -1; paint(); refresh();
    },
    /* a click that met nothing of the tool goes to another node */
    click(p) { picked = start = null; bend = -1; const q = network.under(p), g = network.graph, near = i => { const [x, z] = network.middle(i), a = [g.from[i], g.to[i]].map(e => { const s = kit.screen(matrix(), ...kit.place(g.X[e], network.ground(g.X[e], g.Z[e]), g.Z[e])); return s ? hypot(s[0] - p.x, s[1] - p.y) : 1e9; }); return a[0] < a[1] ? g.from[i] : g.to[i]; }; if (q?.node != null) network.choose({ node: q.node }); else if (q?.line != null && node() == null) network.choose({ node: near(q.line) }); paint(); refresh(); },
    /* Delete: the chosen bend, or the whole curve */
    remove() { if (!picked) return false; if (bend >= 0 && picked.bends?.[bend]) { const l = picked.bends.filter((_, i) => i != bend); bend = -1; shape(picked, l.length ? l : undefined); } else drop(); return true; },
    straighten: () => { bend = -1; shape(picked, undefined); }, restoreWay: () => restore([pair(picked)[0]]), restoreAll: () => restore(handMade()),
    /* one step back; false when there is nothing to let go */
    cancel() { if (held) { held = live = null; paint(); return true; } if (start || picked) { start = picked = null; bend = -1; paint(); refresh(); return true; } if (node() != null) { network.choose(null); paint(); return true; } return false; },
  };
}
