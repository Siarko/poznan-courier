import * as THREE from 'three'; import { curveOf, turned, sameEnd, seatsOf, isLinks, isSeam, isCut } from '../manual-links.js'; import { objects } from '../edits.js'; import { newId } from './names.js'; import { tellEnd } from './link-panel.js';
const { hypot, min, max, abs, round } = Math, GRIP = 12, NEAR_END = 16, MOST = 6, REACH = 60, SNAP = 18, AREA = 130, LEAST = 5, MOST_AREA = 120, SLACK = 12, r2 = v => round(v * 100) / 100, r3 = v => round(v * 1000) / 1000; // pixels; the most bends; metres around the pointer where lines may be joined; pixels from which an end jumps to them; around the pointer where they are shown, in pixels, but at least and at most so many metres
export const INK = { end: '#ffcb47', bend: '#ffffff', dead: '#ff3b3b', port: '#ffffff', held: '#19c3f0' };

/* Links between lanes (manual-links.js) as lines that are chosen, led elsewhere, bent, divided and removed. Works within „Wybierz”; the modes `link` (a new one) and `split` last until they are used.
   A port is where a line may end: an end of a lane, as from `ends` in lane-links.js, or a seam: { seam: id, who, x, y, z, dx, dz: the way one drives there }.
   picked: a piece, as from `pieces` in lane-links.js, or { seam: id } */
export function createLinkTool({ network, rules, refresh, note, cam, city, paved }) {
  const kit = network.kit, K = () => city.scale, J = () => network.joins, G = () => network.graph; let on = false, mode = null, picked = null, bend = -1, held = null, live = null, start = null, aim = null, parts = [], spots = [], later = null, tip = '';
  const portKey = q => q.seam ? 'seam:' + q.seam : J().keyOf(q), keyOf = (a, b) => portKey(a) + '>' + portKey(b), seamOf = id => { const q = objects.get(id); return isSeam(q) ? q : null; }, laneOf = q => network.form(q.line).lanes[q.lane], nodeOf = q => (q.end ? G().to : G().from)[q.line], same = (a, b) => portKey(a) == portKey(b), flat = p => hypot(p[0][0] - p.at(-1)[0], p[0][2] - p.at(-1)[2]);
  const endAt = (s, into) => J().ends(nodeOf(s)).find(q => q.into == into && same(q, s)) || null, whoOf = q => q.from.seam && q.to.seam ? seamOf(q.from.seam)?.who : J().whoOf(q), ownsSeam = q => q.from.seam || q.to.seam;
  const seamPort = (id, into) => { const s = seamOf(id); return s && { seam: id, who: s.who, both: s.both, into, x: s.x, y: NaN, z: s.z, dx: s.dir[0], dz: s.dir[1] }; }, portOf = (s, into) => s.seam ? seamPort(s.seam, into) : endAt(s, into);
  /* ends as curveOf wants them: a seam is left the other way than it is entered */
  const away = (q, from) => q.seam && from ? { ...q, dx: -q.dx, dz: -q.dz } : q, curve = (a, b, bends) => curveOf(away(a, true), away(b, false), bends);

  /* ---- what is chosen ---- */
  const remember = q => ({ a: q.p[0].slice(), b: q.p.at(-1).slice(), key: q.key, both: q.both }), gone = (q, x, z) => hypot(q[0] - x[0], q[2] - x[2]);
  function look() {
    if (!picked || !J()) return; if (picked.seam) { if (!seamOf(picked.seam)) picked = null; return; }
    const { a, b, key } = picked.was || remember(picked), back = key.split('>').reverse().join('>'), x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2, l = J().piecesNear(x, z, hypot(a[0] - b[0], a[2] - b[2]) / 2 + 70); let q = l.find(q => q.key == key) || l.find(q => q.both && q.key == back);
    if (q && gone(a, q.p[0]) + gone(b, q.p.at(-1)) > 40 && gone(a, q.p.at(-1)) + gone(b, q.p[0]) > 40) q = null; if (!q) { let d = 3; for (const o of l) { const v = gone(a, o.p[0]) + gone(b, o.p.at(-1)); if (v < d) { d = v; q = o; } } }
    picked = q ? { ...q, was: remember(q) } : null; if (!held && !(picked?.bends?.length > bend)) bend = -1;
  }
  function choose(q) { if (q && network.chosen) network.choose(null); picked = q; bend = -1; paint(); refresh(); }
  /* by its ports, right after a change */
  const chooseBy = (a, b) => choose({ was: { a: [a.x, 0, a.z], b: [b.x, 0, b.z], key: keyOf(a, b) } });

  /* ---- changes: links that go from lane to lane are lists of their way in, those with seams belong to the seams ---- */
  function change(name, work, open = []) {
    const lists = new Map(), firsts = new Map(), more = new Map(), arm = q => [q.who, q.line, q.end].join(), seam = id => { if (!more.has(id)) { const q = seamOf(id); more.set(id, { ...q, in: [...q.in], out: [...q.out] }); } return more.get(id); };
    const list = a => { const k = arm(a); if (!lists.has(k)) { const l = [], put = (s, t, bends) => { if (s.line != a.line || s.end != a.end) return; const from = endAt(s, true), to = endAt(t, false); if (from?.who == a.who && to) l.push({ from, to, cut: [s.cut, t.cut], bends }); }; for (const q of J().everything(a.e)) if (!q.via) { put(q.from, q.to, q.bends); if (q.both) put(q.to, q.from, turned(q.bends)); } lists.set(k, { a, l }); /* ways on foot without a curve of their own stay open */ firsts.set(k, new Set([...l.map(q => [q.to.line, q.to.end].join()), ...(G().links.find(q => q.who == a.who && q.a[0] == a.line && q.a[1] == a.d)?.to || []).map(({ b: [i, d] }) => [i, d > 0 ? 0 : 1].join())])); } return lists.get(k); };
    const entry = (q, into, bends) => ({ end: tidy(rules.endOf(q, into)), seat: q.seat, cut: round(q.cut * 10) / 10, bends, ...(twice(q) && { back: back(q, into) }) }), back = (q, into) => { const o = endAt(q, !into); return o ? { end: tidy(rules.endOf(o, !into)), seat: o.seat } : undefined; }, tidy = e => JSON.parse(JSON.stringify(e)), fits = (e, q, into) => e.end && e.seat == q.seat && sameEnd(e.end, rules.endOf(q, into));
    const one = { del(a, b) { const o = list(a); o.l = o.l.filter(q => !(same(q.from, a) && same(q.to, b))); }, add(a, b, bends) { this.del(a, b); list(a).l.push({ from: a, to: b, cut: [a.cut, b.cut], bends }); if (a.who == 'car' && a.e == b.e) open.push([a.e, a.line, b.line]); } };
    const ops = {
      seam, drop: id => more.set(id, null), make(q) { more.set(q.id, q); },
      del(a, b) { if (b.seam) { const s = seam(b.seam); s.in = s.in.filter(e => a.seam ? e.seam != a.seam : !fits(e, a, true)); } else if (a.seam) { const s = seam(a.seam); s.out = s.out.filter(e => !fits(e, b, false)); } else { one.del(a, b); if (twice(a) && twice(b)) { const c = endAt(b, true), d = endAt(a, false); if (c && d) one.del(c, d); } } },
      add(a, b, bends) { const l = bends?.length ? bends.map(p => p.map(r3)) : undefined; if (!a.seam) list(a); if (b.seam || a.seam) this.del(a, b); if (b.seam) seam(b.seam).in.push(a.seam ? { seam: a.seam, bends: l } : entry(a, true, l)); else if (a.seam) seam(a.seam).out.push(entry(b, false, l)); else { one.add(a, b, l); if (twice(a) && twice(b)) { const c = endAt(b, true), d = endAt(a, false); if (c && d) one.add(c, d, turned(l)); } } },
    }; work(ops);
    /* a seam that nothing comes to and nothing leaves is over */
    for (const [id, q] of more) if (q) { const after = [...objects.values()].filter(isSeam).map(s => more.has(s.id) ? more.get(s.id) : s).some(s => s?.in.some(e => e.seam == id)); if (!q.in.length && !q.out.length && !after) more.set(id, null); }
    const ways = [...lists.values()].map(({ a, l }) => { const outs = new Map(), k = q => [q.line, q.end].join(); for (const q of J().ends(a.e)) if (!q.into && q.who == a.who && (q.line != a.line || q.end != a.end) && (a.who == 'car' || q.e == a.e)) outs.has(k(q)) || outs.set(k(q), q); for (const q of l) outs.has(k(q.to)) || outs.set(k(q.to), q.to); if (a.who == 'walk' || a.who == 'bike') { const had = firsts.get(arm(a)); for (const key of [...outs.keys()]) if (!had.has(key) && !l.some(q => k(q.to) == key)) outs.delete(key); } return { from: a, to: [...outs].map(([key, end]) => ({ end, lanes: l.filter(q => k(q.to) == key).map(q => [q.from.seat, q.to.seat, ...q.cut, q.bends]) })) }; });
    rules.setLinks(name, ways, open, more);
  }
  const twice = q => q.seam ? !!seamOf(q.seam)?.both : !laneOf(q).dir, ports = q => [portOf(q.from, true), portOf(q.to, false)];
  function connect(a, b, name = 'Nowe połączenie') { if (a.seam && a.seam == b.seam) return; if (G().links.some(q => q.paved && q.who == a.who && q.a[0] == a.line && q.a[1] == a.d)) return note('Ta droga jest połączona pas do pasa. Nowe połączenie zrób narzędziem „Zmień”.', true); change(name, o => o.add(a, b)); chooseBy(a, b); }
  function lead(q, a, b) { const [c, d] = ports(q); if (!c || !d || same(a, c) && same(b, d)) return; const l = J().piecesNear(a.x, a.z, REACH); if (l.some(o => o.key == keyOf(a, b))) { note('Te linie są już połączone.'); return paint(); } change('Przepięcie połączenia', o => { o.del(c, d); o.add(a, b); }); chooseBy(a, b); }
  function remove() {
    if (!picked) return false; if (picked.seam) return heal(picked.seam); const q = picked, [a, b] = ports(q); if (!a || !b) return false;
    if (bend >= 0 && q.bends?.[bend]) { const l = q.bends.filter((_, i) => i != bend); bend = -1; shape(q, l); return true; } choose(null); change('Usunięcie połączenia', o => o.del(a, b)); paint(); refresh(); return true;
  }
  function shape(q, bends) { const [a, b] = ports(q), at = bend; if (!a || !b) return; change('Kształt połączenia', o => { o.del(a, b); o.add(a, b, bends); }); chooseBy(a, b); bend = at < (bends?.length || 0) ? at : -1; paint(); refresh(); }
  /* places on a curve that is being divided, and its bends on both sides of them */
  function split(q, x, z) {
    const [a, b] = ports(q); if (!a || !b) return; let d = 1e9, k = 1, t = 0; q.p.forEach((v, i) => { if (!i) return; const u = q.p[i - 1], X = v[0] - u[0], Z = v[2] - u[2], s = min(1, max(0, ((x - u[0]) * X + (z - u[2]) * Z) / (X * X + Z * Z || 1))), e = hypot(u[0] + X * s - x, u[2] + Z * s - z); if (e < d) { d = e; k = i; t = s; } });
    const u = q.p[k - 1], v = q.p[k], L = hypot(v[0] - u[0], v[2] - u[2]) || 1, P = [u[0] + (v[0] - u[0]) * t, NaN, u[2] + (v[2] - u[2]) * t], id = 'u:' + newId(), s = { id, kind: 'seam', who: whoOf(q), x: r2(P[0]), z: r2(P[2]), dir: [r3((v[0] - u[0]) / L), r3((v[2] - u[2]) / L)], ...(q.both && { both: true }), in: [], out: [] };
    if (min(gone(P, q.p[0]), gone(P, q.p.at(-1))) < 1) return note('Podział musi być dalej od końca linii.'); const before = [], after = []; for (const p of q.bends || []) { const c = placeOf(q.p, p), i = q.p.reduce((n, o, i) => gone(o, c) < gone(q.p[n], c) ? i : n, 0); (i < k ? before : after).push(c); } const rel = (A, B, l) => l.map(c => bendAt([A, B], c[0], c[2]));
    change('Podział połączenia', o => { o.del(a, b); o.make(s); const here = { seam: id, who: s.who }; objects.set(id, s); o.add(a, here, rel(q.p[0], P, before)); o.add(here, b, rel(P, q.p.at(-1), after)); objects.delete(id); }); mode = null; choose({ seam: id });
  }
  /* the lines on both sides of a seam become one again */
  function heal(id) {
    const s = seamOf(id); if (!s) return false; const sides = J().piecesNear(s.x, s.z, 250), into = sides.filter(q => q.to.seam == id), out = sides.filter(q => q.from.seam == id); choose(null);
    change('Usunięcie podziału', o => { const all = l => l.map(q => [q, ports(q)]).filter(([, [a, b]]) => a && b), A = all(into), B = all(out); for (const [, [a, b]] of [...A, ...B]) o.del(a, b); for (const [p, [a]] of A) for (const [q, [, b]] of B) { const l = [...(p.bends || []).map(v => placeOf(p.p, v)), [s.x, 0, s.z], ...(q.bends || []).map(v => placeOf(q.p, v))].slice(0, MOST); if (!(a.seam && a.seam == b.seam)) o.add(a, b, l.map(c => bendAt([p.p[0], q.p.at(-1)], c[0], c[2]))); } o.drop(id); }); paint(); refresh(); return true;
  }
  const headed = (s, x, z) => { const l = J().piecesNear(s.x, s.z, 250), a = l.find(q => q.to.seam == s.id), b = l.find(q => q.from.seam == s.id), A = a?.p[0], B = b?.p.at(-1); if (!A && !B) return s.dir; const X = (B ? B[0] : x) - (A ? A[0] : x), Z = (B ? B[2] : z) - (A ? A[2] : z), L = hypot(X, Z); return L < .5 ? s.dir : [r3(X / L), r3(Z / L)]; };
  function moveSeam(id, x, z) { change('Przesunięcie podziału', o => { const s = o.seam(id), dir = headed(seamOf(id), x, z); Object.assign(s, { x: r2(x), z: r2(z), dir }); }); choose({ seam: id }); }

  /* ---- dividing a line of the map, which needs the network to be counted ---- */
  function cut(at, then = null, name = 'Podział linii') { const g = G(), way = g.ids[g.way[at.line]], id = 'u:' + newId(); rules.setLinks(at.quiet ? null : name, [], [], new Map([[id, { id, kind: 'cut', way, x: r2(at.cx), z: r2(at.cz) }]])); mode = null; if (then) later = then; paint(); refresh(); }
  const cutAt = e => { const g = G(); return [...objects.values()].find(q => isCut(q) && hypot(q.x - g.X[e], q.z - g.Z[e]) < .5) || null; };
  function uncut(e) { const q = cutAt(e); if (!q) return false; if (J().pieces(e).some(p => p.own) || J().stubs(e).length) { note('Tu kończą się zmienione połączenia. Usuń je albo przywróć przed usunięciem podziału.'); return true; } network.choose(null); rules.remove([q.id], 'Usunięcie podziału'); return true; }

  /* ---- back to the usual links ---- */
  function restore(arms) {
    const drop = new Map(), seams = new Set(), all = [...objects.values()], known = e => all.some(q => isLinks(q) && drop.has(q.id) && sameEnd(q.from, e)); for (const q of arms) for (const o of all) if (isLinks(o) && o.who == q.who && sameEnd(o.from, rules.endOf(q, true))) drop.set(o.id, null); if (picked && ownsSeam(picked)) for (const s of [picked.from, picked.to]) if (s?.seam) seams.add(s.seam); if (picked?.seam) seams.add(picked.seam);
    for (let n = -1; n != drop.size + seams.size;) { n = drop.size + seams.size; for (const s of all) if (isSeam(s)) { if (!seams.has(s.id) && (s.in.some(e => e.seam ? seams.has(e.seam) : known(e.end)) || all.some(t => isSeam(t) && seams.has(t.id) && t.in.some(e => e.seam == s.id)))) seams.add(s.id); if (seams.has(s.id)) for (const o of all) if (isLinks(o) && o.who == s.who && [...s.in.map(e => e.end), ...(s.both ? s.out.map(e => e.back?.end) : [])].some(e => e && sameEnd(o.from, e))) drop.set(o.id, null); } }
    for (const id of seams) drop.set(id, null); if (drop.size) { choose(null); rules.setLinks('Zwykłe połączenia', [], [], drop); } paint(); refresh();
  }
  const wayIn = q => q?.seam ? [] : [q?.from.seam ? null : endAt(q.from, true), q?.both && !q.to.seam ? endAt(q.to, true) : null].filter(Boolean), place = q => { const e = q?.seam ? null : q.from.seam ? q.to.seam ? null : nodeOf(q.to) : nodeOf(q.from); return e == null ? [] : J().ends(e).filter(q => q.into); };
  const touched = arms => arms.some(q => rules.linksRule(q.who, q.line, q.d));

  /* ---- picture ---- */
  const height = (x, y, z) => (Number.isNaN(y) ? network.ground(x, z) : y) + .5, at = ([x, y, z]) => [x * K(), height(x, y, z) * K(), z * K()], chord = p => { const a = p[0], b = p.at(-1); return { a, X: b[0] - a[0], Z: b[2] - a[2] }; }, bendAt = (p, x, z) => { const { a, X, Z } = chord(p), D = X * X + Z * Z || 1, u = x - a[0], v = z - a[2]; return [(u * X + v * Z) / D, (v * X - u * Z) / D]; };
  function placeOf(p, [u, v]) { const { a, X, Z } = chord(p); return [a[0] + X * u - Z * v, NaN, a[2] + Z * u + X * v]; }
  const levelOf = q => network.levelOf(q), heightOn = (P, x, z) => { let d = 1e9, y = NaN; for (const p of P) { const v = hypot(p[0] - x, p[2] - z); if (v < d) { d = v; y = p[1]; } } return y; };
  function paint() {
    network.calm = on && !!(picked || mode || held); kit.drop(parts); parts = []; spots = []; tip = ''; if (!on || !J() || !G()) return; look(); const b = kit.bag(), dots = [], dot = (p, size, ink, more, square) => { dots.push({ at: at(p), size, who: square ? 255 : 127, ink }); if (more) spots.push({ at: at(p), ...more }); };
    if (picked?.seam) { const s = seamOf(picked.seam), P = seamSpot(s); if (live?.seam) { for (const q of live.pieces) network.bridge(b, q, 1, 3); dot([live.seam.x, P[1], live.seam.z], 9, INK.end, null, true); } else { for (const q of J().piecesNear(s.x, s.z, 250)) if (q.from.seam == s.id || q.to.seam == s.id) network.bridge(b, q, 0, 2); dot(P, 9, INK.end, { seam: s.id }, true); } }
    else if (picked) { const q = live?.link || picked, P = network.placesOf(q), moving = held?.hold; network.bridge(b, q, 1, 3); [0, 1].forEach(i => { if (moving === i) return; const s = i ? q.to : q.from; dot(i ? P.at(-1) : P[0], 8, INK.end, { hold: i }, !!s.seam); }); (q.bends || []).forEach((v, i) => { const p = placeOf(q.p, v); p[1] = heightOn(P, p[0], p[2]); dot(p, 6.5, i == bend ? INK.held : INK.bend, { bend: i }); }); }
    else if (live?.link) network.bridge(b, live.link, 1, 3);
    /* ends of the chosen lane, from which a new line may be led */
    const q = network.chosen; if (!picked && !mode && q?.line != null && !q.lines && !q.link) { const f = network.form(q.line), n = q.lane ?? (f.lanes.length == 1 ? 0 : null); if (n != null) for (const end of [0, 1]) for (const e of [true, false].map(into => endAt({ line: q.line, end, lane: n }, into)).filter(Boolean).slice(0, 1)) dot([e.x, levelOf(e), e.z], 7, INK.end, { from: e }); }
    for (const o of live?.ports || []) dot([o.x, levelOf(o), o.z], o == live.onto ? 11 : start || held ? 6 : 4, o == live.onto ? INK.end : INK.port, null, !!o.seam); if (start && !live) dot([start.x, start.level, start.z], 9, INK.end); if (live?.aim) dot([live.aim.x, live.aim.level, live.aim.z], 8, INK.end, null, !!live.aim.line);
    parts = [...kit.meshes(b, kit.chosenLines, kit.chosenArrows, 21), ...kit.dotsOf(dots, 26)];
  }
  const seamSpot = s => { for (const q of J().piecesNear(s.x, s.z, 250)) { if (q.to.seam == s.id) return network.placesOf(q).at(-1); if (q.from.seam == s.id) return network.placesOf(q)[0]; } return [s.x, NaN, s.z]; };
  const M = new THREE.Matrix4(), matrix = () => { cam.updateMatrixWorld(); return M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; };
  function spotAt(p) { const m = matrix(); let best = null, d = GRIP; for (const o of spots) { const s = kit.screen(m, ...o.at); if (!s) continue; const v = hypot(s[0] - p.x, s[1] - p.y); if (v < d) { d = v; best = o; } } return best; }

  /* ---- where a line may be joined ---- */
  let around = { x: 1e9, z: 0, l: [] }; const nearest = (p, l) => { const m = matrix(); let best = null, d = SNAP; for (const o of l) { const s = kit.screen(m, ...at([o.x, levelOf(o), o.z])); if (!s) continue; const v = hypot(s[0] - p.x, s[1] - p.y); if (v < d) { d = v; best = o; } } return best; };
  function portsNear(x, z) {
    const r = min(MOST_AREA, max(LEAST, AREA * 2 * Math.tan(cam.fov * Math.PI / 360) * hypot(cam.position.x / K() - x, cam.position.y / K() - network.ground(x, z), cam.position.z / K() - z) / innerHeight)), wide = max(r, REACH);
    if (around.g != G() || around.turn != network.turn || around.r < wide || hypot(around.x - x, around.z - z) > SLACK) { const R = wide * 1.2, l = J().endsNear(x, z, R + SLACK); for (const s of objects.values()) if (isSeam(s) && hypot(s.x - x, s.z - z) < R + SLACK) l.push(seamPort(s.id, true), seamPort(s.id, false)); around = { g: G(), turn: network.turn, x, z, r: R, l }; }
    return around.l.filter(o => hypot(o.x - x, o.z - z) < r && network.shows(o));
  }
  /* a place in the middle of a lane, which would be divided there */
  function middle(p, m, who, apart) { const q = network.under(p); if (q?.line == null) return null; const f = network.form(q.line), n = q.lane ?? 0, lane = f.lanes[n]; if (f.square || !lane || f.own) return null; const w = J().whoOf({ line: q.line, lane: n }); if (!w || who && w != who || apart && apart.line == q.line) return null; const s = network.nearOn(q.line, n, p); return s && s.from > 4 && s.to > 4 ? { ...s, line: q.line, lane: n, who: w } : null; }
  /* the other end of a line that is held at `a`; into: what it lacks is a place where lines come from */
  const fit = (a, o) => a.into != o.into && a.who == o.who && !(a.line != null && a.line == o.line && a.end == o.end) && !(a.seam && a.seam == o.seam);
  const nameOf = (o, verb) => `${verb}: ${tellEnd(network, o)}`;

  const isPaved = q => !!q?.own?.startsWith('paved:'), editable = q => !isPaved(q) && !!(J().whoOf(q) || whoOf(q)); let last = null, wanted = null; /* the link that „Podziel” was asked for */
  const toSplit = p => { const l = network.heap(p); return l.find(q => q.piece && q.piece.key == wanted?.key) || (l[0]?.piece && editable(l[0].piece) ? l[0] : null); };

  const api = {
    get picked() { return picked; }, get held() { return !!held; }, get bend() { return bend; }, get mode() { return mode; }, get start() { return start; }, get tip() { return tip; }, get live() { return live; }, get waits() { return !!later; }, get own() { return !!(picked || mode || later); }, paint, choose, endAt, ports, whoOf, seamOf, split, cutAt, uncut, connect, portsNear,
    show(v) { on = v; if (!v) { mode = null; picked = start = held = live = null; } paint(); },
    /* link: a new line, split: dividing one, null: neither */
    setMode(v) { mode = v; wanted = v == 'split' ? picked : null; start = held = live = null; if (v) { picked = null; bend = -1; } paint(); },
    /* the network was counted anew: what waited for a cut goes on */
    counted() { around.g = null; const f = later; later = null; if (f) f(); paint(); },
    grab(p, m, pick) {
      if (!J() || network.busy) return false; if (mode == 'split') { held = { split: true, p }; return true; }
      if (mode == 'link') { const o = this.seek(p, m, start); held = { fresh: true, p, from: start || o, second: !!start }; return true; }
      const s = spotAt(p); if (s) { held = s.hold != null ? { hold: s.hold, link: picked } : s.bend != null ? { bend: s.bend, link: picked } : s.seam ? { seam: s.seam } : { fresh: true, from: { ...s.from, level: levelOf(s.from) } }; held.p = p; return true; }
      const q = pick; if (q?.stub) { const e = endAt(q.stub, true) || endAt(q.stub, false); if (!e) return false; held = { fresh: true, from: { ...e, level: levelOf(e) }, p }; return true; }
      if (q?.seam) { held = { seam: q.seam, p, pick: true }; return true; } if (!q?.piece) return false;
      if (isPaved(q.piece)) { held = { open: q.piece, p }; return true; } if (!editable(q.piece)) return false; held = picked && network.heap(p).some(o => o.piece?.key == picked.key) ? { arc: true, link: picked, p } : { take: q.piece, p }; return true;
    },
    /* what a new line would begin or end at: a port, or a place in the middle of a lane */
    seek(p, m, from) { const l = portsNear(m.x, m.z).filter(o => !from || roles(from).some(a => fit(a, o))), o = nearest(p, l); if (o) return { ...o, level: levelOf(o), port: o }; return middle(p, m, from?.who, from); },
    /* the pointer moves without a button */
    hover(p, m) { if (!mode || held || network.busy || !J()) return; if (mode == 'split') { const q = toSplit(p), s = q ? network.nearOnPiece(q.piece, p) : middle(p, m); live = s ? { aim: { ...s, line: 1 } } : null; paint(); tip = s ? 'Podziel tutaj' : 'Wskaż miejsce na linii'; return; } const o = this.seek(p, m, start); live = { aim: o?.port ? null : o, onto: o?.port, ports: portsNear(m.x, m.z).filter(q => !start || roles(start).some(a => fit(a, q))), link: start ? preview(start, o, m) : null }; paint(); tip = start ? o ? nameOf(o, 'Połącz') : 'Wskaż koniec połączenia' : o ? nameOf(o, 'Zacznij') : 'Wskaż początek połączenia'; },
    drag(p, m) {
      if (!held || !held.moved && hypot(p.x - held.p.x, p.y - held.p.y) < 4) return; held.moved = true; if (held.open) return;
      /* a line that was not chosen yet is chosen and moved at once */
      if (held.take) { const q = held.take; picked = { ...q, was: remember(q) }; bend = -1; if (network.chosen) network.choose(null); const P = network.placesOf(q), s = kit.screen(matrix(), ...at(P[0])), e = kit.screen(matrix(), ...at(P.at(-1))), near = [s, e].map(s => s ? hypot(s[0] - held.p.x, s[1] - held.p.y) : 1e9), i = near[0] < near[1] ? 0 : 1; held = { ...(near[i] < NEAR_END ? { hold: i } : { arc: true }), link: picked, p: held.p, moved: true }; }
      if (held.split) return; if (held.pick) { picked = { seam: held.seam }; held.pick = false; }
      if (held.fresh) { if (!held.from) return; const o = this.seek(p, m, held.from), l = portsNear(m.x, m.z).filter(q => roles(held.from).some(a => fit(a, q))); held.onto = o; picked = null; live = { ports: l, onto: o?.port, aim: o?.port ? null : o, link: preview(held.from, o, m) }; paint(); tip = o ? nameOf(o, 'Połącz') : 'Upuść na końcu innej linii'; return; }
      if (held.seam) { const s = seamOf(held.seam), dir = headed(s, m.x, m.z), pos = { x: m.x, z: m.z, y: NaN, dx: dir[0], dz: dir[1] }; live = { seam: pos, pieces: J().piecesNear(s.x, s.z, 250).filter(q => q.from.seam == s.id || q.to.seam == s.id).map(q => { const [a, b] = ports(q), here = { ...pos, seam: s.id }; return { ...q, of: null, loose: true, p: q.from.seam == s.id ? curve(here, b, q.bends) : curve(a, here, q.bends) }; }) }; paint(); tip = 'Przesuń podział'; return; }
      const q = held.link; if (held.hold != null) { const [a, b] = ports(q); if (!a || !b) return; const stay = held.hold ? a : b, l = portsNear(m.x, m.z).filter(o => fit(stay, o)), o = nearest(p, l), mid = o ? null : middle(p, m, stay.who, stay); held.onto = o ? { ...o, port: o } : mid; const to = o || (mid ? { ...mid, y: NaN, dx: 0, dz: 0 } : { x: m.x, y: NaN, z: m.z }), ends = held.hold ? [a, to] : [to, b]; live = { ports: l, onto: o, aim: mid, link: { ...q, of: null, loose: true, bends: null, p: o ? curve(...ends) : ends.map(e => [e.x, e.y, e.z]) } }; paint(); tip = o || mid ? nameOf(o || mid, 'Podłącz') : 'Upuść na końcu innej linii'; return; }
      const v = bendAt(q.p, m.x, m.z); if (held.bend == null) { const l = q.bends || []; if (l.length >= MOST) { tip = `Najwyżej ${MOST} zgięć`; return; } let k = l.findIndex(o => o[0] > v[0]); if (k < 0) k = l.length; held.list = [...l.slice(0, k), v, ...l.slice(k)]; held.bend = k; } else held.list = (held.list || q.bends).map((o, i) => i == held.bend ? v : o); bend = held.bend; const [a, b] = ports(q); if (!a || !b) return; live = { link: { ...q, of: null, loose: ownsSeam(q) || undefined, bends: held.list, p: curve(a, b, held.list) } }; paint(); tip = 'Zmień kształt';
    },
    /* under: what lies at the place, the chosen line last, so that clicks go through a heap of them */
    release(p, m) {
      const h = held; held = live = null; if (!h) return; if (h.open) return paved(h.open); if ((h.take || h.arc) && !h.moved) return this.through(p);
      if (h.split) { const q = toSplit(h.p); if (q) { const s = network.nearOnPiece(q.piece, h.p); if (s) split(q.piece, s.x, s.z); return; } const s = middle(h.p, m); if (s) cut(s, () => note('Linia jest podzielona. Kliknij ją, żeby zaznaczyć jedną część.')); else note('Tu nie ma linii, którą można podzielić.'); return; }
      if (h.fresh) { if (h.moved) { start = null; if (h.from && h.onto) return this.finish(h.from, h.onto); paint(); if (h.from) note('Upuść koniec na innej linii tego samego rodzaju.'); return refresh(); } if (h.second) { const o = this.seek(p, m, start); if (!o) return note('Kliknij koniec albo środek innej linii.'); const a = start; start = null; return this.finish(a, o); } if (!h.from) return note('Kliknij koniec albo środek linii.'); if (mode != 'link') { mode = 'link'; } start = h.from; paint(); return refresh(); }
      if (h.seam) { if (h.moved) return moveSeam(h.seam, m.x, m.z); return choose({ seam: h.seam }); }
      if (h.hold != null) { if (!h.moved || !h.onto) { paint(); if (h.moved) note('Nic nie zmieniono: upuść koniec na innej linii tego samego rodzaju.'); return; } const [a, b] = ports(h.link); if (h.onto.port) return lead(h.link, h.hold ? a : h.onto.port, h.hold ? h.onto.port : b); const q = h.link, o = h.onto; cut(o, () => { const e = this.fresh(o, !h.hold); picked = q; look(); if (!picked || !e) return note('Nie udało się podłączyć linii w tym miejscu.', true); const [a, b] = ports(picked); change(null, w => { w.del(a, b); h.hold ? w.add(a, e) : w.add(e, b); }); chooseBy(h.hold ? a : e, h.hold ? e : b); }, 'Przepięcie połączenia'); return; }
      if (h.moved && h.list) { bend = h.bend; return shape(h.link, h.list); } bend = h.bend ?? -1; paint(); refresh();
    },
    /* the end that a cut has made; into: one comes to it */
    fresh(o, into) { return J().endsNear(o.x, o.z, 12).filter(q => q.who == o.who && q.into == into && hypot(G().X[q.e] - o.cx, G().Z[q.e] - o.cz) < 1.5).sort((a, b) => hypot(a.x - o.x, a.z - o.z) - hypot(b.x - o.x, b.z - o.z))[0]; },
    /* joins two ends, each of them a port or a place in the middle of a lane */
    finish(a, b) {
      mode = null; const pair = (A, B) => { for (const p of A) for (const q of B) if (fit(p, q)) return p.into ? [p, q] : [q, p]; return null; }; if (a.port !== undefined || a.into != null) { const A = roles(a); if (b.port) { const l = pair(A, roles(b)); if (l) connect(...l); else note('Te linie prowadzą w przeciwne strony.'); return refresh(); } const key = A.map(q => ({ ...q })); return cut(b, () => { const l = pair(again(key), [true, false].map(v => this.fresh(b, v)).filter(Boolean)); if (!l) return note('Nie udało się połączyć tych linii.', true); change(null, o => o.add(...l)); chooseBy(...l); }, 'Nowe połączenie'); }
      const first = () => [true, false].map(v => this.fresh(a, v)).filter(Boolean); cut(a, () => { if (b.port) { const l = pair(first(), again(roles(b))); if (!l) return note('Te linie prowadzą w przeciwne strony.', true); change(null, o => o.add(...l)); return chooseBy(...l); } cut({ ...b, line: G().way.findIndex(w => G().ids[w] == b.way), quiet: true }, () => { const l = pair(first(), [true, false].map(v => this.fresh(b, v)).filter(Boolean)); if (!l) return note('Nie udało się połączyć tych linii.', true); change(null, o => o.add(...l)); chooseBy(...l); }); }, 'Nowe połączenie');
    },
    /* repeated clicks in one place go through everything that lies there */
    through(p) {
      /* lanes joined to each other are changed where their surface is */
      const top = network.heap(p)[0]?.piece; if (isPaved(top)) return paved(top); const l = network.heap(p).filter(q => !q.piece || editable(q.piece)), c = network.chosen, k = last && hypot(last.x - p.x, last.y - p.y) < 4 ? l.findIndex(q => q.piece ? q.piece.key == picked?.key : !picked && (q.node != null ? c?.node == q.node : c?.line == q.line)) : -1, q = l[(k + 1) % l.length]; last = { x: p.x, y: p.y }; if (!q) return; if (q.piece) { if (q.piece.key != picked?.key) return choose({ ...q.piece, was: remember(q.piece) }); bend = -1; paint(); return refresh(); } picked = null; bend = -1; network.choose(q); paint(); refresh();
    },
    /* what a press would do here */
    says(p) { const s = spotAt(p); if (s) return s.hold != null ? 'Przeciągnij, żeby przepiąć' : s.bend != null ? 'Przeciągnij zgięcie' : s.seam ? 'Przeciągnij podział' : 'Przeciągnij do innej linii, żeby połączyć'; const q = network.hover; if (q?.stub) return 'Brak połączenia: przeciągnij do innej linii'; if (q?.seam) return 'Podział linii'; if (q?.node != null) return network.banned(q.node) ? 'Węzeł z zakazem skrętu: kliknij, żeby zobaczyć' : 'Węzeł'; if (isPaved(q?.piece)) return 'Połączenie pas do pasa: kliknij, żeby zmienić'; if (!q?.piece || !editable(q.piece)) return ''; if (q.piece.key == picked?.key) return 'Przeciągnij, żeby wygiąć'; return q.below != null && network.banned(q.below) ? 'Połączenie, a pod nim węzeł z zakazem skrętu: kliknij dwa razy' : 'Połączenie'; },
    heal, remove, straighten() { bend = -1; shape(picked, undefined); }, restoreWay: () => restore(wayIn(picked)), restoreAll: () => restore(place(picked)), canWay: () => !!picked && (!!picked.seam || ownsSeam(picked) || touched(wayIn(picked))), canAll: () => touched(place(picked)),
    /* one step back; false when there is nothing to let go */
    cancel() { if (held) { held = live = null; paint(); return true; } if (start) { start = live = null; paint(); return true; } if (mode) { mode = null; live = null; paint(); return true; } if (picked) { choose(null); return true; } return false; },
  };
  /* a line for who may drive it both ways begins and ends at the same place */
  const roles = o => o.seam ? [seamPort(o.seam, true), seamPort(o.seam, false)].filter(Boolean) : o.end == null ? [{ who: o.who, into: true, line: o.line }, { who: o.who, into: false, line: o.line }] : [true, false].map(v => endAt(o, v)).filter(Boolean), again = l => l.map(q => q.seam ? seamPort(q.seam, q.into) : J().endsNear(q.x, q.z, 3).find(o => o.who == q.who && o.into == q.into)).filter(Boolean);
  function preview(a, o, m) { const to = o || { x: m.x, z: m.z }, A = [a.x, a.level ?? NaN, a.z], B = [to.x, to.level ?? NaN, to.z], l = o?.port && a.end != null ? roles(a).flatMap(p => roles(o).filter(q => fit(p, q)).map(q => p.into ? [p, q] : [q, p]))[0] : null, line = a.line ?? J().piecesNear(a.x, a.z, 250).find(q => q.from.seam == a.seam || q.to.seam == a.seam)?.line; if (line == null) return null; const s = { line, end: a.end ?? 0, lane: a.lane ?? 0, cut: 0 }; return { from: l ? l[0] : { seam: 'x' }, to: l ? l[1] : { seam: 'y' }, line, lane: a.lane ?? 0, loose: true, turn: 0, p: l ? curve(...l) : [A, B] }; }
  return api;
}
