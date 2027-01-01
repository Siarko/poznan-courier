import { objects } from '../edits.js'; import { isUse, isTurn, isMover, isJoin, DENIED, MOST_MOVERS, allowed, bitOf, bitsOf, moversOf, empty } from '../rules.js'; import { isLinks, isSeam, sameEnd } from '../manual-links.js'; import { isPath } from '../graph.js'; import { newId } from './names.js';
const { hypot, round } = Math, r2 = v => round(v * 100) / 100, r3 = v => round(v * 1000) / 1000, BESIDE = 4; // metres from a node to the place that tells which line of a turn is meant

/* Changes of the network: rules of lines and of whole curves, and forbidden turns (rules.js). Everything is one step of the common history.
   Rules of a curve that has all its lines chosen are one object; a change of a single line first takes such an object apart. */
export function createNetworkEdit({ network, history, city, changed, curve }) {
  const G = () => network.graph, wayOf = i => G().ids[G().way[i]], put = m => city.setObjects([...m.values()]);
  const spotOf = i => { const g = G(), k = g.start[i] + (g.start[i + 1] - g.start[i] >> 1), [x, z] = middle(i), a = Math.max(k, g.start[i] + 1), dx = g.px[a] - g.px[a - 1], dz = g.pz[a] - g.pz[a - 1], l = hypot(dx, dz) || 1; return [x, z, r3(dx / l), r3(dz / l)]; };
  /* halfway between the two middle points, so that it is never a node */
  const middle = i => { const g = G(), k = Math.max(g.start[i] + 1, g.start[i] + (g.start[i + 1] - g.start[i] >> 1)); return [r2((g.px[k] + g.px[k - 1]) / 2), r2((g.pz[k] + g.pz[k - 1]) / 2)]; };
  let linesAt = new WeakMap(); const linesOf = id => { const g = G(); let m = linesAt.get(g); if (!m) { m = new Map(); for (let i = 0; i < g.way.length; i++) { const l = m.get(g.way[i]); l ? l.push(i) : m.set(g.way[i], [i]); } linesAt.set(g, m); } return m.get(g.ids.indexOf(id)) || []; };
  /* rules by curve */
  const index = (l = objects) => { const m = new Map(); for (const q of l.values()) if (isUse(q)) m.has(q.way) ? m.get(q.way).push(q) : m.set(q.way, [q]); return m; }, fits = (q, i) => { const [x, z] = middle(i); return hypot(q.x - x, q.z - z) < .5; };
  const ruleOf = (i, m = index()) => { const l = m.get(wayOf(i)) || []; return l.find(q => !q.whole && fits(q, i)) || l.find(q => q.whole) || null; };
  const pathAt = i => { const q = objects.get(wayOf(i)); return isPath(q) ? q : null; }, movers = () => moversOf(objects.values());
  /* how a line is now, without waiting for the network to be counted again */
  function stateOf(i, m) { const own = pathAt(i); if (own) { const usual = bitsOf(own.use, movers()); return { own, usual, allow: usual, closed: !!own.closed, speed: own.speed ?? null, rank: null, tags: own.tags || [], ruled: false }; } const f = network.form(i), q = ruleOf(i, m), usual = f.usual ?? f.allow; return { usual, allow: allowed(usual, q?.allow, movers()), closed: !!q?.closed, speed: q?.speed ?? null, rank: q?.rank ?? null, tags: q?.tags || [], ruled: !!q }; }

  const clean = (q, usual) => { const o = { ...q, allow: { ...q.allow } }; for (const k in o.allow) if (!!(usual & bitOf(k, movers())) == o.allow[k]) delete o.allow[k]; if (!Object.keys(o.allow).length) delete o.allow; for (const k of ['closed', 'speed']) if (!o[k]) delete o[k]; if (o.rank == null) delete o.rank; if (!o.tags?.length) delete o.tags; return o; };
  const lineRule = (i, more) => { const s = spotOf(i); return { ...more, id: 'u:' + newId(), kind: 'use', way: wayOf(i), whole: undefined, x: s[0], z: s[1], spots: [s] }; }, tidy = q => JSON.parse(JSON.stringify(q));
  /* change(rule, line) gives the fields to change */
  function apply(name, lines, change) {
    const next = new Map(objects), by = new Map(), m = index(), usual = i => { const f = network.form(i); return f.usual ?? f.allow; }; for (const i of lines) { const id = wayOf(i); by.has(id) ? by.get(id).push(i) : by.set(id, [i]); }
    const set = (q, i) => { const o = clean({ ...q, ...change(q, i) }, usual(i)); if (empty(o)) next.delete(q.id); else next.set(q.id, tidy(o)); };
    for (const [id, l] of by) {
      const path = next.get(id); if (isPath(path)) { const { allow, closed, speed, rank, tags } = change({ allow: {}, tags: path.tags }, l[0]), use = new Set(path.use), o = { ...path }; for (const k in allow) allow[k] ? use.add(k) : use.delete(k); o.use = [...use]; if (closed !== undefined) o.closed = closed || undefined; if (speed !== undefined) o.speed = speed || undefined; if (tags) o.tags = tags.length ? tags : undefined; next.set(id, tidy(o)); continue; }
      const all = linesOf(id), rules = m.get(id) || [], whole = rules.find(q => q.whole), own = rules.filter(q => !q.whole), one = new Set(all.map(usual)).size == 1;
      if (l.length == all.length && all.length > 1 && one && !own.length) { const s = spotOf(l[l.length >> 1]); set({ ...(whole || { id: 'u:' + newId(), kind: 'use', way: id, whole: true, x: s[0], z: s[1] }), spots: all.map(spotOf) }, l[0]); continue; }
      const now = new Map(all.map(i => [i, own.find(q => fits(q, i))])); if (whole) { next.delete(whole.id); for (const i of all) if (!now.get(i)) { const q = lineRule(i, whole); now.set(i, q); next.set(q.id, tidy(q)); } }
      for (const i of l) set(now.get(i) || lineRule(i, {}), i);
    }
    history.begin(name); put(next); changed();
  }

  /* ---- turns ---- */
  const alongFrom = (i, e) => { const g = G(), a = g.start[i], b = g.start[i + 1] - 1, s = g.from[i] == e, k = s ? a : b, d = s ? 1 : -1; let left = Math.min(BESIDE, g.len[i] / 2); for (let n = k; n != (s ? b : a); n += d) { const dx = g.px[n + d] - g.px[n], dz = g.pz[n + d] - g.pz[n], L = hypot(dx, dz); if (L >= left && L) return [g.px[n] + dx / L * left, g.pz[n] + dz / L * left, dx / L, dz / L]; left -= L; } return [g.px[k], g.pz[k], 0, 1]; }, short = ([x, z, dx, dz], s = 1) => [r2(x), r2(z), r3(dx * s), r3(dz * s)];
  const into = (i, e) => { const f = network.form(i).dir; return !f || (G().from[i] == e ? f < 0 : f > 0); }, outOf = (i, e) => { const f = network.form(i).dir; return !f || (G().from[i] == e ? f > 0 : f < 0); }, arms = e => { const g = G(); return [...new Set(g.joints.slice(g.near[e], g.near[e + 1]))].filter(i => network.form(i).driven); };
  /* lines from which one comes to a node, and where one may go from there, as the directions of streets allow */
  const inlets = e => arms(e).filter(i => into(i, e) && arms(e).some(j => j != i && outOf(j, e))), outlets = (e, i) => arms(e).filter(j => j != i && outOf(j, e));
  function banOf(e, i, j) { const g = G(), a = alongFrom(i, e), b = alongFrom(j, e), near = (p, q) => hypot(p[0] - q[0], p[1] - q[1]) < 1; for (const q of objects.values()) if (isTurn(q) && hypot(q.x - g.X[e], q.z - g.Z[e]) < 1.5 && near(q.from, a) && near(q.to, b)) return q; return null; }
  /* whom the map forbids a turn */
  let lawAt = new WeakMap(); function lawOf(e, i, j) { const g = G(); let m = lawAt.get(g); if (!m) { m = new Map(); for (let k = 0; k < g.law.length; k += 5) m.set(g.law.slice(k, k + 4).join(), DENIED.filter(u => bitOf(u) & g.law[k + 4])); lawAt.set(g, m); } return m.get([i, g.to[i] == e ? 1 : -1, j, g.from[j] == e ? 1 : -1].join()) || []; }
  const denied = (e, i, j) => banOf(e, i, j)?.deny || lawOf(e, i, j), alike = (a, b) => a.length == b.length && a.every(k => b.includes(k));
  /* deny: whom, [] = nobody; what the map says anyway is not kept */
  function setBan(e, i, j, deny) {
    const was = banOf(e, i, j), before = denied(e, i, j).length, next = new Map(objects); if (was) next.delete(was.id); if (!alike(deny, lawOf(e, i, j))) { const q = turnRule(was?.id, e, i, j, deny); next.set(q.id, q); }
    history.begin(deny.length > before ? 'Zakaz skrętu' : 'Zniesienie zakazu skrętu'); put(next); changed();
  }
  /* ---- links between lanes (manual-links.js) ---- */
  /* q: an end of a lane, as from `ends` in lane-links.js */
  const endOf = (q, into) => { const g = G(), way = wayOf(q.line), x = r2(g.X[q.e]), z = r2(g.Z[q.e]), at = pointAt([way], x, z); return { way, x, z, ...(at && { at }), spot: short(alongFrom(q.line, q.e), into ? -1 : 1), n: q.n }; };
  const linksRule = (who, line, d) => { const q = G().links.find(q => q.who == who && q.a[0] == line && q.a[1] == d); return q && objects.get(q.id) || null; };
  /* ways: [{ from: the end of any of its lanes, as from `ends` in lane-links.js, to: [{ end, lanes }, …] every way out }, …], open: [[node, line, line], …] turns that must not stay forbidden for cars; lanes = null: back to the usual links; more: other objects by id, null = removed */
  function setLinks(name, ways, open = [], more = new Map()) {
    const next = new Map(objects), r1 = v => Math.round(v * 10) / 10; for (const { from, to } of ways) { const g = G(), was = g.placed.filter(([id, a]) => a && a[0] == from.line && a[1] == from.d && objects.get(id)?.who == from.who).map(l => l[0]), id = was[0] || 'u:' + newId(); for (const k of was) next.delete(k); if (!to) continue; const hub = from.who == 'car' && network.joins.meeting(from.e).length > 1; next.set(id, tidy({ id, kind: 'links', who: from.who, hub: hub || undefined, from: endOf(from, true), to: to.map(({ end, lanes }) => ({ ...endOf(end, false), lanes: lanes.map(([a, b, c, d, bends]) => [a, b, r1(c), r1(d), ...(bends?.length ? [bends.map(p => p.map(r3))] : [])]) })) })); }
    for (const [id, q] of more) q ? next.set(id, tidy(q)) : next.delete(id);
    for (const [e, i, j] of open) { const was = banOf(e, i, j), deny = denied(e, i, j).filter(k => k == 'bike'); if (!denied(e, i, j).some(k => k != 'bike')) continue; if (was) next.delete(was.id); if (!alike(deny, lawOf(e, i, j))) { const q = turnRule(was?.id, e, i, j, deny); next.set(q.id, q); } }
    if (name) history.begin(name); put(next); changed();
  }
  const turnRule = (id, e, i, j, deny) => { const g = G(), ways = [i, j].map(wayOf), x = r2(g.X[e]), z = r2(g.Z[e]), at = pointAt(ways, x, z); return { id: id || 'u:' + newId(), kind: 'turn', x, z, ...(at && { at }), from: short(alongFrom(i, e), -1), to: short(alongFrom(j, e)), ways, deny }; };
  const pointAt = (ways, x, z) => { for (const id of ways) { const p = curve(id)?.points?.find(p => hypot(p.x - x, p.z - z) < .3); if (p) return p.id; } return null; };

  /* streets have moved: rules remember the new places of their lines; not a step of the history, because nothing was decided */
  function follow() {
    const g = G(), next = new Map(objects); let n = 0; const far = (a, b) => a.length != b.length || a.some((p, i) => hypot(p[0] - b[i][0], p[1] - b[i][1]) > .05);
    for (const [id, l] of g.ruled) { const q = objects.get(id); if (!q || !l.length) continue; if (isUse(q)) { const spots = l.map(spotOf); if (!far(spots, q.spots)) continue; const s = spots[spots.length >> 1]; next.set(id, { ...q, x: s[0], z: s[1], spots }); n++; } else { const [[i, d], [j, k]] = l, e = d > 0 ? g.to[i] : g.from[i], from = short(alongFrom(i, e), -1), to = short(alongFrom(j, k > 0 ? g.from[j] : g.to[j])), x = r2(g.X[e]), z = r2(g.Z[e]); if (!far([from, to, [x, z]], [q.from, q.to, [q.x, q.z]])) continue; next.set(id, { ...q, x, z, from, to }); n++; } }
    for (const [id, a, to] of g.placed) { const q = objects.get(id); if (!q || !a) continue; const node = ([i, d], into) => (d > 0) == into ? g.to[i] : g.from[i], renew = (e, b, into) => { const k = node(b, into), s = short(alongFrom(b[0], k), into ? -1 : 1), x = r2(g.X[k]), z = r2(g.Z[k]); return far([s, [x, z]], [e.spot, [e.x, e.z]]) ? { ...e, x, z, spot: s } : e; }, from = renew(q.from, a, true), ends = q.to.map((e, k) => to[k] ? renew(e, to[k], false) : e); if (from == q.from && ends.every((e, k) => e == q.to[k])) continue; next.set(id, { ...q, from, to: ends }); n++; }
    /* seams know their ends by the rule of the same way in or out */
    const renewed = new Map(); for (const [id, a, to] of g.placed) { const q = objects.get(id), o = next.get(id); if (q && o && q != o) [q.from, ...q.to].forEach((e, k) => renewed.set(e, [o.from, ...o.to][k])); } const fresh = e => { if (!e) return e; for (const [a, b] of renewed) if (sameEnd(a, e)) return { ...b, n: e.n, lanes: undefined }; return e; };
    if (renewed.size) for (const q of objects.values()) if (isSeam(q)) { const f = l => l.map(e => e.end ? { ...e, end: fresh(e.end), ...(e.back && { back: { ...e.back, end: fresh(e.back.end) } }) } : e); next.set(q.id, tidy({ ...q, in: f(q.in), out: f(q.out) })); }
    if (n) put(next); return n;
  }

  /* ---- own paths and own kinds of traffic ---- */
  function edit(id, name, more) { const next = new Map(objects); next.set(id, tidy({ ...next.get(id), ...(typeof more == 'function' ? more(next.get(id)) : more) })); history.begin(name); put(next); changed(); }
  function addMover(name, lines) {
    const had = movers().find(q => q.name == name); if (had) return apply('Zezwolenie na ruch', lines, q => ({ allow: { ...q.allow, [had.id]: true } })); if (movers().length >= MOST_MOVERS) return false; const id = 'u:' + newId(); history.begin('Nowy rodzaj ruchu'); const all = new Map(objects); all.set(id, { id, kind: 'mover', name, speed: 20 }); put(all);
    if (lines.length) { apply('Nowy rodzaj ruchu', lines, q => ({ allow: { ...q.allow, [id]: true } })); history.past.pop(); } else changed();
  }
  /* together with every mention of it */
  function dropMover(id) { const next = new Map(objects); next.delete(id); for (const q of objects.values()) { if (isPath(q) && q.use.includes(id)) next.set(q.id, { ...q, use: q.use.filter(k => k != id) }); else if (isUse(q) && id in (q.allow || {})) { const o = tidy({ ...q, allow: { ...q.allow, [id]: undefined } }); empty(o) ? next.delete(q.id) : next.set(q.id, o); } } history.begin('Usunięcie rodzaju ruchu'); put(next); changed(); }

  return {
    pathAt, movers, addMover, dropMover, setMover: (id, more) => edit(id, 'Rodzaj ruchu', more),
    pathName: (q, name) => edit(q.id, 'Nazwa ścieżki', { name }), pathWay: (q, dir) => edit(q.id, 'Kierunek ścieżki', { sections: q.sections.map(s => ({ ...s, strips: s.strips.map(k => ({ ...k, dir })) })) }),
    /* metres over the ground, 0 = on it */
    lift: (q, h) => edit(q.id, 'Wysokość ścieżki', { points: q.points.map(({ y, g, ...p }) => { if (!h) return p; const g_ = r2(network.ground(p.x, p.z)); return { ...p, y: r2(g_ + h), g: g_ }; }) }),
    stateOf, index, inlets, outlets, denied, lawOf, setBan, linksRule, setLinks, endOf, follow, DENIED,
    allow: (lines, who, on) => apply(on ? 'Zezwolenie na ruch' : 'Zakaz ruchu', lines, q => ({ allow: { ...q.allow, [who]: on } })), close: (lines, on) => apply(on ? 'Zamknięcie drogi' : 'Otwarcie drogi', lines, () => ({ closed: on })),
    speed: (lines, v) => apply('Prędkość', lines, () => ({ speed: v })), rank: (lines, v) => apply('Klasa ruchu', lines, () => ({ rank: v })),
    tag: (lines, word, on) => apply('Etykieta', lines, q => ({ tags: on ? [...new Set([...q.tags || [], word])] : (q.tags || []).filter(t => t != word) })),
    restore: lines => apply('Powrót do reguł z mapy', lines, () => ({ allow: {}, closed: false, speed: null, rank: null, tags: [] })),
    /* gaps of paths that are filled everywhere: { size, except }, or null; size 0 opens them again */
    get join() { return [...objects.values()].find(isJoin) || null; },
    setJoin(size) { const next = new Map(objects), was = [...objects.values()].find(isJoin); if (was) next.delete(was.id); if (size > 0) next.set('join', { ...was, id: 'join', kind: 'join', size }); history.begin(size > 0 ? 'Połączenie przerw' : 'Rozłączenie przerw'); put(next); changed(); },
    /* one gap stays open */
    unjoin(x, z) { edit('join', 'Rozłączenie przerwy', q => ({ except: [...q.except || [], [r2(x), r2(z)]] })); },
    remove(ids, name = 'Cofnięcie zmiany') { const next = new Map(objects); for (const id of ids) next.delete(id); history.begin(name); put(next); changed(); },
    /* labels used anywhere, for the list of hints */
    words: () => [...new Set([...objects.values()].flatMap(q => isUse(q) && q.tags || []))].sort((a, b) => a.localeCompare(b, 'pl')),
    /* the whole street: lines of the same name joined with this one, or of the same curve when it has no name */
    street(i) { const g = G(), name = g.names[g.way[i]], kind = !!network.form(i).driven, same = j => name ? g.names[g.way[j]] == name && !!network.form(j).driven == kind : g.way[j] == g.way[i], out = new Set([i]), todo = [i]; while (todo.length) { const k = todo.pop(); for (const e of [g.from[k], g.to[k]]) for (let n = g.near[e]; n < g.near[e + 1]; n++) { const j = g.joints[n]; if (!out.has(j) && same(j)) { out.add(j); todo.push(j); } } } return [...out]; },
  };
}
