/* Edits carried over to newer map data: the current base against a copy of it with changes like those people make in OpenStreetMap. usage: node carry.mjs */
import fs from 'fs'; import { readBase, middleOf } from '../game/city/world.js'; import { index, compare } from '../map/compare.mjs'; import { carry, bringUp } from '../game/city/carry.js'; import { decodeEdits } from '../game/city/edits.js';
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); }, dir = '../game/city/data/base/', KEYS = ['14_18', '15_18', '14_17', '15_17'], raw = KEYS.map(k => fs.readFileSync(dir + k + '.json', 'utf8')), fresh = () => raw.map(t => readBase(JSON.parse(t))), old = fresh(), now = fresh(), spans = JSON.parse(fs.readFileSync(dir + 'bridges.json')), spansNow = structuredClone(spans);
const T = now[0], all = (t, k) => t.rows[k], bare = ({ id, kind, ...q }) => q, at = f => KEYS.find((k, i) => f(old[i])), oldOf = id => { for (const t of old) for (const l of [...Object.values(t.rows), t.curves]) { const q = l.find(q => q.id == id); if (q) return q; } };
const houses = old[0].rows.b.filter(b => b.outline.length == 1 && b.outline[0].length == 8 && b.height > 3 && !b.id.includes('/')), H = i => houses[i].id, edit = (id, f) => { for (const t of now) for (const l of [...Object.values(t.rows), t.curves]) { const i = l.findIndex(q => q.id == id); if (i >= 0) { const r = f(l[i]); l.splice(i, 1, ...(Array.isArray(r) ? r : [r ?? l[i]])); return; } } };
const streets = old[0].curves.filter(q => ['residential', 'tertiary', 'secondary'].includes(q.type) && q.points.length > 5), S = i => streets[i].id, made = [], add = q => (made.push(q), q.id), change = (id, set, home = '14_18') => { const q = oldOf(id), was = {}; for (const k in set) was[k] = k == 'x' || k == 'z' ? middleOf(q)[k] : q[k] ?? null; return add({ id, home, set, was: q.points ? bare(q) : was }); }, gone = id => add({ id, home: '14_18', gone: true, ...(oldOf(id).points && { was: bare(oldOf(id)) }) });
const half = (q, id) => { const [a, b, c, d, e, f, g, h] = q.outline[0], m = [(a + c) / 2, (b + d) / 2], n = [(e + g) / 2, (f + h) / 2], { ridge, ...r } = q; return [{ ...r, id: id + 1, roof: 'flat', outline: [[a, b, ...m, ...n, g, h]] }, { ...r, id: id + 2, roof: 'flat', outline: [[...m, c, d, e, f, ...n]] }]; };

/* made by hand | done to the map */
change(H(0), { height: 40 });
change(H(1), { height: 41 }); edit(H(1), q => ({ ...q, height: q.height + 5 }));
change(H(2), { height: 42 }); edit(H(2), q => ({ ...q, height: 42 }));
change(H(3), { texture: 'built:slab' }); edit(H(3), q => ({ ...q, height: q.height + 5 }));
{ const m = middleOf(oldOf(H(4))); change(H(4), { x: m.x + 30, z: m.z }); } edit(H(4), q => []);
gone(H(5)); edit(H(5), q => ({ ...q, id: 'osm:w1' }));
change(H(6), { height: 43 }); edit(H(6), q => ({ ...q, id: 'osm:w2' }));
gone(H(7)); edit(H(7), q => half(q, 'osm:w3'));
change(H(8), { height: 44 }); edit(H(8), q => half(q, 'osm:w4'));
change(H(9), { faces: { '0:1': { texture: 'built:slab' } } }); edit(H(9), q => ({ ...q, outline: [[...q.outline[0].slice(0, 2), (q.outline[0][0] + q.outline[0][2]) / 2, (q.outline[0][1] + q.outline[0][3]) / 2, ...q.outline[0].slice(2)]] }));
edit(H(10), q => ({ ...q, height: 77 }));
gone(H(11)); edit(H(11), q => []);

const bend = q => q.points.map((p, i) => i == 2 ? { ...p, x: p.x + 6, z: p.z + 6 } : p), wide = q => q.sections.map(s => ({ ...s, strips: s.strips.map(k => ({ ...k, width: k.width + 1 })) })), cut = (q, id, i = 3) => [{ ...q, points: q.points.slice(0, i + 1) }, { ...q, id, points: q.points.slice(i), sections: q.sections.map(s => ({ ...s, at: q.points[i].id })) }];
change(S(0), { points: bend(streets[0]) }); edit(S(0), q => ({ ...q, name: 'Nowa nazwa' }));
change(S(1), { points: bend(streets[1]) }); edit(S(1), q => cut(q, 'osm:w5'));
change(S(2), { sections: wide(streets[2]) }); edit(S(2), q => cut(q, 'osm:w6'));
gone(S(3)); edit(S(3), q => cut(q, 'osm:w7'));
change(S(4), { points: bend(streets[4]) }); edit(S(4), q => ({ ...q, points: q.points.map((p, i) => i == 1 ? { ...p, x: p.x + 9 } : p) }));
change(S(5), { sections: wide(streets[5]) }); edit(S(5), q => ({ ...q, id: 'osm:w8', sections: q.sections.map(s => ({ ...s })) }));
change(S(6), { points: bend(streets[6]) }); T.curves.push({ ...streets[6], id: 'osm:w9', name: 'Dołączona', points: [streets[6].points[2], { id: 'osm:n1', x: streets[6].points[2].x + 40, z: streets[6].points[2].z + 40 }], sections: streets[6].sections.map(s => ({ ...s, at: streets[6].points[2].id })) });
gone(S(7)); edit(S(7), q => []); change(S(8), { sections: wide(streets[8]) }); edit(S(8), q => []);

const j = add({ id: 'u:j', kind: 'junction', nodes: [streets[1].points.at(-1).id, streets[5].points[0].id], x: streets[1].points.at(-1).x, z: streets[1].points.at(-1).z, arms: { [S(1) + '<']: {}, [S(5) + '>']: {} } }), j2 = add({ id: 'u:j2', kind: 'junction', nodes: [streets[9].points[4].id], x: 0, z: 0, arms: { [S(9) + '>']: {} } }); edit(S(9), q => cut(q, 'osm:w10', 2));
const lamp = old[0].rows.o.find(q => q.id.startsWith('osm:')), tree = old[0].rows.t.find(q => q.id.startsWith('osm:')), car = old[0].rows.c[0], car2 = old[0].rows.c[5], fence = old[0].rows.f.find(f => f.line.length > 6), span = spans.find(b => !b.model && b.deck.length > 2);
change(lamp.id, { x: lamp.x + 4, z: lamp.z }); edit(lamp.id, q => ({ ...q, id: 'osm:n77', x: q.x + .4 })); gone(tree.id); edit(tree.id, q => []);
add({ id: car.id, home: '14_18', set: { x: car.x + 5, z: car.z }, was: { x: car.x, z: car.z, rot: car.rot } }); edit(car.id, q => []); add({ id: car2.id, home: '14_18', gone: true }); gone(fence.id); edit(fence.id, q => ({ ...q, id: 'osm:w11/' + q.line[0] + ',' + q.line[1] }));
add({ id: span.id, home: 'x', set: { style: 1 }, was: bare(span) }); { const b = spansNow.find(b => b.id == span.id); b.deck = b.deck.map(p => [p[0] + 2, p[1], ...p.slice(2)]); b.id = `bridge@${b.deck[0][0]},${b.deck[0][1]}`; }
const c = middleOf(houses[12]); add({ id: 'u:model', kind: 'model', model: 'box', x: c.x + 60, z: c.z, y: null, rot: 0 }); T.rows.b.push({ ...houses[12], id: 'osm:w12', outline: [houses[12].outline[0].map((v, i) => i % 2 ? v : v + 60)] });
add({ id: 'u:far', kind: 'model', model: 'box', x: 0, z: 0, y: null, rot: 0 }); add({ id: 'u:g', kind: 'group', name: 'g', items: [H(6), H(8), H(11), 'u:model'], tiles: ['14_18'] }); add({ id: 'landmark:okraglak', set: { rot: 20 }, was: { rot: 0 } });

const spotAt = (q, k) => { const [a, b] = [q.points[k], q.points[k + 1]], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(a.x + b.x) / 2, (a.z + b.z) / 2, (b.x - a.x) / l, (b.z - a.z) / l]; }, rule = (id, i, spots, more) => add({ id, kind: 'use', way: S(i), x: spots[0][0], z: spots[0][1], spots, closed: true, ...more });
rule('u:same', 0, [spotAt(streets[0], 0)]); rule('u:renamed', 5, [spotAt(streets[5], 0)]); rule('u:halves', 9, [spotAt(streets[9], 0), spotAt(streets[9], streets[9].points.length - 2)], { whole: true }); rule('u:gone', 7, [spotAt(streets[7], 0)]); add({ id: 'u:turn', kind: 'turn', x: 0, z: 0, from: spotAt(streets[5], 0), to: spotAt(streets[0], 0), ways: [S(5), S(0)], deny: ['car'] });

const D = compare('2026-12-26', '2027-03-01', index(old, spans), index(now, spansNow)), get = { load: k => now[KEYS.indexOf(k)] || { rows: {}, curves: [] }, bridges: () => spansNow }, file = { version: 2, atlas: { models: { box: { S: 1, lo: [-4, 0, -4], N: [8, 4, 8] } } }, objects: made, cuts: {}, own: 'kept' };
const before = JSON.stringify(file), R = await carry(file, D, get), by = new Map(R.objects.map(q => [q.id, q])), why = id => (R.review || []).filter(r => r.id == id).map(r => r.why + (r.fields ? ':' + r.fields : '')).join(' ');
ok('the file given stays as it was', JSON.stringify(file) == before); ok('says what data it is for', R.map == '2027-03-01' && R.own == 'kept');
ok('untouched by the map', by.get(H(0)) == made[0] && !why(H(0))); ok('both changed the height', by.get(H(1)).set.height == 41 && by.get(H(1)).was.height == oldOf(H(1)).height + 5 && why(H(1)) == 'both:height'); ok('the map caught up', !by.has(H(2)) && !why(H(2)));
ok('different fields', by.get(H(3)).set.texture && !why(H(3))); { const q = by.get('u:' + H(4).slice(4)); ok('moved, gone from the map', q?.kind == 'building' && q.outline && q.x == made[4].set.x && why(q.id) == 'lost'); }
ok('removed, new number', by.get('osm:w1')?.gone && !by.has(H(5)) && !why('osm:w1')); ok('changed, new number', by.get('osm:w2')?.set.height == 43 && !why('osm:w2')); ok('removed, split in two', by.get('osm:w31')?.gone && by.get('osm:w32')?.gone && !why('osm:w31'));
{ const id = 'u:' + H(8).slice(4); ok('changed, split in two', by.get(id)?.height == 44 && by.get('osm:w41')?.gone && by.get('osm:w42')?.gone && why(id) == 'lost', why(id)); } ok('texture follows its wall', by.get(H(9)).set.faces['0:2'] && Object.keys(by.get(H(9)).set.faces).length == 1 && !why(H(9)), JSON.stringify(by.get(H(9)).set.faces));
ok('changes of the map alone', !by.has(H(10)) && !by.has(H(11)));
ok('bent street, new name', by.get(S(0)).set.points && !why(S(0)) && by.get(S(0)).was.name == 'Nowa nazwa'); ok('bent street cut in two', by.get(S(1)).set.points.length == streets[1].points.length && by.get('osm:w5')?.gone && by.get('osm:w5').was.points && !why(S(1)) && by.get(S(1)).was.points.length == 4, why(S(1)));
ok('lanes of a street cut in two', by.get(S(2)).set.points?.length == streets[2].points.length && by.get('osm:w6')?.gone && !why(S(2)), why(S(2))); ok('removed street cut in two', by.get(S(3)).gone && by.get('osm:w7')?.gone && !why(S(3)));
ok('both moved points', why(S(4)) == 'both:points' && by.get(S(4)).set.points[1].x == streets[4].points[1].x); ok('street under a new number', by.get('osm:w8')?.set.sections && !by.has(S(5)), why('osm:w8'));
ok('new street at a moved point', by.get('osm:w9')?.set.points[0].x == streets[6].points[2].x + 6 && why('osm:w9') == 'joined'); ok('removed street gone from the map', !by.has(S(7))); { const id = 'u:' + S(8).slice(4); ok('changed street gone from the map', by.get(id)?.kind == 'curve' && why(id) == 'lost'); }
ok('junction keeps its arms', Object.keys(by.get(j).arms).join() == [S(1) + '<', 'osm:w8>'].join(), Object.keys(by.get(j).arms).join()); ok('arm of a street cut in two', Object.keys(by.get(j2).arms)[0] == 'osm:w10>', why(j2));
ok('lamp put again', by.get('osm:n77')?.set.x == lamp.x + 4 && !why('osm:n77')); ok('removed tree', !by.has(tree.id)); { const q = by.get('u:' + car.id.replace(/[^a-z\d]+/gi, '-')); ok('moved car not strewn there any more', q?.kind == 'parked_car' && q.x == car.x + 5 && q.rot == car.rot && !why(q.id)); } ok('removed car', by.has(car2.id)); ok('fence under a new number', [...by.values()].some(q => q.gone && q.id.startsWith('osm:w11/')));
{ const q = [...by.values()].find(q => q.id.startsWith('bridge@')); ok('bridge moved by the map', q.id != span.id && q.set.style == 1 && q.was.deck[0][0] == span.deck[0][0] + 2, why(q.id)); } ok('new house in a model', R.review.some(r => r.id == 'u:model' && r.why == 'into' && r.other == 'osm:w12') && !why('u:far')); ok('landmark', by.has('landmark:okraglak'));
ok('group', by.get('u:g').items.join() == ['osm:w2', 'u:' + H(8).slice(4), 'u:model'].join(), by.get('u:g').items.join());
ok('rule of a street that stayed', by.get('u:same').way == S(0) && !why('u:same')); ok('of one under a new number', by.get('u:renamed').way == 'osm:w8' && !why('u:renamed'), by.get('u:renamed').way); { const l = R.objects.filter(q => q.id.startsWith('u:halves')).map(q => q.way + ' ' + q.spots.length); ok('of one cut in two', l.length == 2 && l.includes(S(9) + ' 1') && l.includes('osm:w10 1'), l.join()); } ok('of one that is gone', by.has('u:gone') && why('u:gone') == 'rule'); ok('forbidden turn', by.get('u:turn').ways.join() == ['osm:w8', S(0)].join() && !why('u:turn'), by.get('u:turn').ways.join());
const again = await bringUp(R, '2027-03-01', get); ok('carried once', !again.moved); const twice = await bringUp(file, '2027-06-01', { ...get, history: d => d == '2026-12-26' ? D : { from: '2027-03-01', to: '2027-06-01', changed: {}, joints: {}, fresh: {}, lost: {}, former: {}, heirs: {} } }); ok('two steps', twice.file.map == '2027-06-01' && twice.file.review.length == R.review.length);
const { edit: read } = await decodeEdits({ ...R, atlas: {}, objects: R.objects.filter(q => q.kind != 'model') }); ok('the editor reads the result', read.objects.length > 20 && read.kept.review.length == R.review.length);
const n = compare('a', 'b', index(old, spans), index(old, spans)); ok('no difference with itself', !Object.keys(n.changed).length && !Object.keys(n.lost).length);
console.log(bad ? bad + ' FAILED' : 'all passed', '| to check:', R.review.map(r => r.why).join(' ')); process.exit(bad ? 1 : 0);
