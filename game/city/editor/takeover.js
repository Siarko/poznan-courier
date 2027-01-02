/* Junctions of the map taken over to be changed lane by lane, put back as they were, and roundabouts. The rules are in adopt.js and rings.js, this puts them into the changes.
   s: what streets.js lends: composed, put, choose, mend, … In a junction: taken: as in adopt.js, from: ids of other junctions of the map that went with it, kept: rules of the network that were there */
import { objects as edits } from '../edits.js'; import { readData } from '../data-source.js'; import { isCurve, pathOf, classOf, withWalks, DRIVEN } from '../roads.js'; import { isPaved, endKey, layoutOfCurve, nearestOn } from '../paving.js'; import { isLinks, isSeam } from '../manual-links.js'; import { isRule, isTurn } from '../rules.js'; import { lawsOf as lawsIn } from '../laws.js'; import { isJunction, covers, shapesOf } from '../crossroads.js'; import { newId } from './names.js';
import { adopted, pieces, mover, restored, renamed, localNetwork } from './adopt.js'; import { unlinkedNow } from './linked.js'; import { standing } from './whole.js'; import { isLoop, radiusOf, middleOf, resized, encircled, rounded, cleared, takenToo, LEAST_RING, MOST_RING } from './rings.js';
const { min, max, hypot } = Math, ROOM = 190, AT = 1.5, ON = .05, SWITCHES = 80; // metres: streets around a junction that are looked at; how near to its nodes the rules are that go; a street over its deck; the longest track between two switches that belong to one junction
/* streets that cars may not use */
const closedOn = law => { const out = new Set(); for (const [n, f] of lawsIn(law)) if (law.forms[f].allow?.car === false) out.add('osm:w' + n); return out; };
const HAND = ['radius', 'round', 'arms', 'corners', 'lights'];
export function createTakeover(s) {
  let laws = null; const { get, note } = s, paved = () => [...edits.values()].filter(isPaved), lawsOf = () => laws ||= Promise.all([readData('laws.json').catch(() => null), readData('slips.json').catch(() => null)]), near4 = p => Promise.all([[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => s.load(p.x + a * ROOM, p.z + b * ROOM)));
  /* height of a new point on a street that leaves the ground there */
  const high = (q, x, z) => { if (!q.points.some(p => p.y != null)) return null; const y = s.levelAt(q, x, z); return y < s.ground(x, z) + .3 ? null : y; }, onDecks = q => q && { ...q, points: q.points.map(p => { if (p.y == null || p.deck) return p; const d = s.deckNear(p.x, p.z, p.y, .6); return d ? { ...p, y: d.y + ON, deck: d.b.id } : p; }) };
  /* other junctions of links whose ends, or whose streets to go back to, have got new numbers */
  function others(moved, but, pieces = l => l) { const out = new Map(); for (const j of paved()) { if (but.includes(j.id)) continue; const ends = e => { const n = moved(e); return n && n.way == e.way && n.end === e.end ? e : n; }, all = j.links.map(l => { const a = ends(l.a), b = ends(l.b); return a == l.a && b == l.b ? l : { ...l, a, b, fresh: true }; }), links = all.filter(l => l.a && l.b), names = new Map(j.links.flatMap((l, i) => [[l.a, all[i].a], [l.b, all[i].b]]).filter(([e, n]) => n && e.end != null && e != n).map(([e, n]) => [endKey(e.way, e.end), endKey(n.way, n.end)])), taken = renamed(pieces(j.taken), moved); if (all.every((l, i) => l == j.links[i]) && !taken?.some((t, i) => t != j.taken[i])) continue; out.set(j.id, { ...j, links, ...(j.unlinked && { unlinked: unlinkedNow(j.unlinked, moved) }), ...(taken && { taken }), ...(j.ends && names.size && { ends: Object.fromEntries(Object.entries(j.ends).map(([k, v]) => [names.get(k) || k, v])) }) }); } return out; }
  const zebras = (links, now) => Object.fromEntries(links.flatMap(l => [l.a, l.b]).filter(e => e.end != null && classOf(now(e.way)) < 4).map(e => [endKey(e.way, e.end), { zebra: true }]));
  /* Streets of the map have pavements that are only painted beside them. Where they are joined lane by lane, these become strips, and strips to the right of them get other numbers.
     now: the streets with them, moved(e): an end in them, pieces(taken), rest(parts, links): streets that take part without having been cut */
  function withPavements(near) {
    const were = new Map(near), made = new Map(near.flatMap(([id, q]) => { const n = withWalks({ id, ...q }); return n.walks && !q.walks && n.sections.some((s, i) => s != q.sections[i]) ? [[id, n]] : []; }));
    const more = e => { const q = were.get(e.way), n = made.get(e.way); if (!n) return 0; const o = layoutOfCurve(q), s = o.sectionAt(e.end == null ? nearestOn(o, e.x, e.z).u : e.end ? o.L : 0); return n.sections[q.sections.indexOf(s)].strips.indexOf(s.strips[0]); };
    return { made, now: near.map(([id, q]) => [id, made.get(id) || q]), moved: f => e => { const n = f(e), k = n ? more(e) : 0; return k > 0 ? { ...n, strip: n.strip + k } : n; }, pieces: l => l?.map(t => { const q = made.get(t.left) || made.get(t.right); return q && t.sections ? { ...t, sections: withWalks({ ...were.get(t.left) || were.get(t.right), id: 'osm:', sections: t.sections }).sections } : t; }), rest: (parts, links) => { const has = new Set(parts.map(p => p[0])); return [...new Set(links.flatMap(l => [l.a.way, l.b.way]))].filter(id => made.has(id) && !has.has(id)).map(id => [id, made.get(id)]); } };
  }
  /* where pavements came from the map, crossings did too */
  const onMap = (links, now) => Object.fromEntries(links.flatMap(l => [l.a, l.b]).filter(e => e.end != null && now.get(e.way)?.walks).map(e => [endKey(e.way, e.end), { zebra: false }]));
  /* other junctions along these streets stay as the map has them */
  const untouched = (all, more) => { for (const [id, q] of all) if (q && !q.off && !edits.has(id) && isJunction(q) && !more.has(id)) all.delete(id); };
  const as = q => JSON.stringify([q.points.map(p => [p.id, p.x, p.z, p.y ?? null]), q.sections, q.joins || null, q.type, q.name]);
  /* all changes of one step; id: the junction that remembers which ones of the map went */
  const settledAll = (coming, more, id) => { const was = new Set([...edits.values()].filter(q => q.off).map(q => q.id)), all = s.composed([...coming], more), from = [...all].filter(([k, q]) => q?.off && k != id && !was.has(k)).map(q => q[0]), own = all.get(id); untouched(all, more); if (from.length && own?.taken) all.set(id, { ...own, from: [...own.from || [], ...from] }); return all; };
  const spotsOf = (j, near) => { const at = new Map(near.flatMap(([, q]) => q.points.map(p => [p.id, p]))), l = j.nodes.map(n => at.get(n)).filter(Boolean); return l.length ? l : (j.spots || [[j.x, j.z]]).map(([x, z]) => ({ x, z })); };

  /* strips that are joined at a place where somebody of this kind goes on: with streets there, those take part */
  const kindsAt = (nodes, near, who) => { if (who == 'car') return DRIVEN; const own = who == 'tram' || who == 'rail' ? ['track'] : ['walk', 'cycle'], street = near.some(([, q]) => q.type != 'line' && q.points.some(p => nodes.some(n => hypot(p.x - n.x, p.z - n.z) < .2)) && q.sections.some(s => s.strips.some(k => DRIVEN.has(k.kind)))); return street ? own[0] == 'track' ? new Set([...DRIVEN, ...own]) : DRIVEN : new Set(own); };

  /* Tracks that part or meet on the surface of a junction belong to it, though on the map they have points of their own. a: as adopted() gave it for the streets; the same with the tracks */
  function withRails(a, W, near, law, slips, rules) {
    const now = new Map(W.now); for (const [id, q] of a.parts) if (q) now.set(id, { ...q, id }); else now.delete(id); const rough = s.relaid({ id: 'rough', kind: 'junction', x: a.x, z: a.z, nodes: [], links: a.links.map(l => ({ ...l, fresh: true })) }, new Map([...a.parts, ...W.rest(a.parts, a.links)].map(([id, q]) => [id, q && s.settled(onDecks(q))]))); if (!rough) return a;
    const rails = q => q.type != 'line' && q.sections.every(k => k.strips.some(t => t.kind == 'track') && !k.strips.some(t => DRIVEN.has(t.kind))), ways = new Map(); for (const [, q] of now) if (rails(q)) q.points.forEach((p, i) => { const o = ways.get(p.id) || { p, next: [] }; o.next.push(...[q.points[i - 1], q.points[i + 1]].filter(Boolean)); ways.set(p.id, o); });
    const shapes = shapesOf(rough), on = (x, z) => shapes.some(k => covers(k, x, z)), busy = p => ways.get(p.id).next.length > 2 && !p.in, taking = new Map([...ways.values()].filter(({ p }) => busy(p) && on(p.x, p.z)).map(o => [o.p.id, o.p]));
    /* switches on both sides of the carriageway, when the track between them goes over it */
    for (const { p } of ways.values()) if (busy(p)) for (const first of ways.get(p.id).next) {
      const run = [p]; let k = first, d = 0, over = false; for (; ;) { const a = run.at(-1), e = hypot(k.x - a.x, k.z - a.z), n = max(1, Math.ceil(e / 2)); d += e; for (let i = 0; i <= n && !over; i++) over = on(a.x + (k.x - a.x) * i / n, a.z + (k.z - a.z) * i / n); run.push(k); const on_ = ways.get(k.id).next; if (d > SWITCHES || on_.length != 2 || k.in) break; k = on_[0].id == a.id ? on_[1] : on_[0]; }
      if (over && d < SWITCHES && busy(run.at(-1))) for (const k of run) taking.set(k.id, k);
    }
    const nodes = [...taking.values()]; if (!nodes.length) return a; const list = [...now], b = adopted({ nodes, near: list, net: localNetwork(list, law, rules, slips), newId, high, kinds: new Set(['track']), within: SWITCHES }); if (!b) return a;
    return { ...a, parts: [...new Map([...a.parts, ...b.parts])], links: [...a.links, ...b.links], taken: [...a.taken, ...b.taken], spots: [...a.spots, ...b.spots], rails: nodes, moved: e => { const n = a.moved(e); return n && b.moved(n); } };
  }

  /* what taking over the junction j would give */
  async function worked(j, who) {
    const [[law, slips]] = await Promise.all([lawsOf(), near4(j)]), near = [...s.nearby(j, ROOM)].filter(([, q]) => q.points), W = withPavements(near), nodes = spotsOf(j, near), rules = [...edits.values()].filter(q => isRule(q) || isPaved(q)), a = adopted({ nodes, near: W.now, net: localNetwork(W.now, law, rules, slips), newId, high, kinds: kindsAt(nodes, W.now, who) });
    return { a: a && who == 'car' ? withRails(a, W, near, law, slips, rules) : a, W };
  }

  const api = {
    /* who: whose links are to be changed there. j: a junction by its old rules, or { x, z, nodes: [id of a point] } where streets just meet. Returns the id of the new one */
    async adopt(j, who = 'car') {
      let w = await worked(j, who); /* a switch that belongs to a junction of streets is taken over with all of it */
      if (who == 'tram' || who == 'rail') for (const c of s.beside(j.x, j.z)) { const v = await worked(c, 'car'); if (v.a?.rails?.some(p => hypot(p.x - j.x, p.z - j.z) < AT)) { j = c; w = v; break; } }
      const { a, W } = w;
      if (!a) { note('Tego miejsca nie da się przejąć: nie schodzą się tu pasy co najmniej dwóch dróg.'); return null; } if (a.taken.some(t => (t.points || t.whole?.points)?.some(p => p.in))) { note('Przez to skrzyżowanie biegnie tunel. Najpierw wyprowadź z niego drogę.'); return null; }
      const id = !edits.has(j.id) && s.mapped(j.id) || isJunction(edits.get(j.id) || {}) ? j.id : 'u:' + newId(), coming = new Map([...a.parts, ...W.rest(a.parts, a.links)].map(([id, q]) => [id, q && s.settled(onDecks(q))])), more = new Map(), at = a.spots, here = q => [q.from, ...(q.to || [])].some(e => e && at.some(([x, z]) => hypot(e.x - x, e.z - z) < AT)) || q.x != null && at.some(([x, z]) => hypot(q.x - x, q.z - z) < AT), kept = [...edits.values()].filter(q => (isLinks(q) || isSeam(q) || isTurn(q)) && here(q));
      for (const q of kept) more.set(q.id, null); for (const [k, o] of others(W.moved(a.moved), [id], W.pieces)) more.set(k, o.links.length ? s.relaid(o, coming) : null); const own = { id, kind: 'junction', x: a.x, z: a.z, nodes: [], links: a.links.map(l => ({ ...l, fresh: true })), taken: a.taken, ends: onMap(a.links, coming), ...(a.areas && { areas: a.areas }), ...(j.lights != null && { lights: j.lights }), ...(a.ring && { lights: false }), ...(kept.length && { kept }) }, made = s.relaid(own, coming); if (!made) { note('Tego skrzyżowania nie udało się przejąć.'); return null; }
      more.set(id, made); s.save('Przejęcie skrzyżowania', settledAll(coming, more, id), null); return id;
    },
    /* what there is to take over at a node */
    at: (x, z) => s.junctionNear(x, z) || { id: 'junction@' + [x, z].map(v => Math.round(v * 100) / 100), x, z, nodes: [], spots: [[x, z]] },
    /* what people set by the older rules: junctions with radii, corners or a ring of their own, and lanes joined at a node. Each can be given to adopt() */
    outdated() {
      const l = [...edits.values()].filter(q => isJunction(q) && !q.links && !q.off && !q.gone && HAND.some(k => q[k] != null)).map(q => q); for (const q of edits.values()) { const e = isLinks(q) ? q.from : isSeam(q) ? q.in.find(e => e.end)?.end : null; if (e?.at && !l.some(j => spotsOf(j, [...s.nearby(j, 60)].filter(([, q]) => q.points)).some(p => hypot(p.x - e.x, p.z - e.z) < AT))) l.push({ ...api.at(e.x, e.z), who: q.who }); } return l;
    },
    /* the streets of the map again in place of what was taken over */
    async restore(j) {
      await near4(j); const back = standing(j, get), r = restored(j.taken, id => back?.get(id) || get(id)), ids = r.parts.map(q => q[0]), more = new Map([[j.id, null], ...(j.from || []).map(id => [id, null]), ...(j.kept || []).map(q => [q.id, q])]), parts = new Map([...back || [], ...r.parts]), now = new Map([...parts].map(([id, q]) => [id, q && s.settled(onDecks(q))])); for (const [id, o] of others(r.moved, [j.id])) more.set(id, o.links.length ? s.relaid(o, now) : null);
      const all = s.composed([...now], more); untouched(all, more); for (const [id, q] of parts) if (q && all.get(id)?.was && [o => o, withWalks].some(f => { const o = f({ ...all.get(id).was, id }), now = as(q); return now == as(o) || now == as(s.settled(onDecks(o))); })) all.set(id, null);
      s.save('Skrzyżowanie z mapy', all, () => { /* junctions that were made only because these streets were changed */
        const plain = new Map(); for (const q of edits.values()) if (isJunction(q) && !q.links && !q.off && !HAND.some(k => q[k] != null) && hypot(q.x - j.x, q.z - j.z) < 2500) { const l = q.nodes.flatMap(n => s.meeting({ id: n, x: q.x, z: q.z })); if (l.length && l.every(([id]) => !edits.has(id))) plain.set(q.id, null); } if (plain.size) s.put(plain); s.mend(ids.filter(id => edits.has(id))); }); return !!back;
    },
    /* ---- roundabouts ---- */
    async round(j) { await near4(j); const r = rounded(j, get, newId, { high: (x, z) => { const d = s.deckNear(x, z, s.ground(x, z) + 6, 12); return d ? d.y + ON : null; } }); if (!r) { note('Rondo potrzebuje co najmniej trzech końców dróg.'); return null; } const coming = new Map(r.streets.map(([id, q]) => [id, s.settled(onDecks(q))])), { traffic, shape, shapes, ...rest } = j, own = s.relaid({ ...rest, links: r.links, areas: r.areas, lights: false, rounded: true, ...(j.taken && { taken: r.taken }), ends: { ...zebras(r.links, get), ...j.ends } }, coming); s.save('Rondo', settledAll(coming, new Map([[j.id, own]]), j.id), null); return r.id; },
    /* changed streets of the map, whose other junctions stay as the map has them */
    save: (name, coming, more) => s.save(name, settledAll(coming, more, null), null),
    high, onDecks, others, isLoop, radiusOf, middleOf, LEAST_RING, MOST_RING,
    /* a ring as it is with another radius */
    sized: (q, r) => s.settled(onDecks(resized(q, r, (x, z) => high(q, x, z)))),
    /* the same for good: its links go with it, and streets that it would reach get shorter */
    resize(id, next) {
      const was = get(id), m = middleOf(was), k = radiusOf(next) / radiusOf(was), coming = new Map([[id, next]]), now = id => coming.get(id) || get(id), go = e => e.way == id && e.end == null ? { ...e, x: m.x + (e.x - m.x) * k, z: m.z + (e.z - m.z) * k } : e, more = new Map(); for (const j of paved()) { if (!j.links.some(l => l.a.way == id || l.b.way == id)) continue; const links = j.links.map(l => ({ ...l, a: go(l.a), b: go(l.b) })), cut = cleared(id, next, links, now, newId, (x, z) => { const d = s.deckNear(x, z, s.ground(x, z) + 6, 12); return d ? d.y + ON : null; }); for (const [way, q] of cut) coming.set(way, s.settled(onDecks(q))); more.set(j.id, { ...j, links, ...(j.taken && { taken: takenToo(j.taken, cut) }) }); }
      for (const [k, j] of more) more.set(k, s.relaid(j, coming)); s.save('Promień ronda', settledAll(coming, more, [...more.keys()][0]), null);
    },
    /* a ring at a place; streets that it meets end at it and are joined with its lanes. kind: of the road, for a ring that meets none. Returns its id */
    async place(p, kind, r) {
      await near4(p); const [law] = await lawsOf(), shut = law ? closedOn(law) : new Set(), level = p.y ?? s.ground(p.x, p.z), near = [...s.nearby(p, ROOM)].filter(([, q]) => q.points), W = withPavements(near), id = 'u:' + newId(), deck = (x, z) => { const d = s.deckNear(x, z, level, 3); return d ? d.y + ON : null; }, c = encircled({ x: p.x, z: p.z, r, id, near: W.now, kind, newId, high, over: deck, closed: id => shut.has(id), level: (q, x, z) => s.levelAt(q, x, z) - level });
      if (c.taken.some(t => (t.points || t.whole?.points)?.some(p => p.in))) { note('Przez to miejsce biegnie tunel, więc ronda nie da się tu postawić.'); return null; } const coming = new Map([...c.parts, ...W.rest(c.parts, c.links)].map(([id, q]) => [id, q && s.settled(onDecks(q))])), in_ = paved().filter(j => hypot(j.x - p.x, j.z - p.z) < c.reach), more = new Map(in_.map(j => [j.id, null])); for (const [k, o] of others(W.moved(c.moved), in_.map(j => j.id), W.pieces)) more.set(k, o.links.length ? s.relaid(o, coming) : null);
      if (!c.links.length) { s.save('Nowe rondo', settledAll(coming, more), null); note('Rondo stoi osobno. Przeciągnij na jego pasy końce dróg.'); return id; } const key = 'u:' + newId(), merge = k => in_.flatMap(j => j[k] || []), own = s.relaid({ id: key, kind: 'junction', x: p.x, z: p.z, nodes: [], links: c.links.map(l => ({ ...l, fresh: true })), areas: [{ x: p.x, z: p.z, kind: 'green' }], lights: false, rounded: true, taken: [...c.taken, ...merge('taken')], from: [...merge('from'), ...in_.map(j => j.id).filter(s.mapped)], kept: merge('kept'), ends: zebras(c.links, id => coming.get(id) || get(id)) }, coming); for (const k of more.keys()) if (s.mapped(k)) more.set(k, s.gone(k)); more.set(key, own); s.save('Nowe rondo', settledAll(coming, more, key), null); note(`Dołączone końce dróg: ${c.ends}. Promień zmienisz, ciągnąc pomarańczową kropkę, a wjazdy przepniesz na inne pasy.`); return id;
    },
  }; return api;
}
