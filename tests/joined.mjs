/* Two places made only of lanes joined to each other, for paving.mjs and the editor: approaches of the junction by Most Dworcowy, and a roundabout with trams through its middle. Each: a list of objects for edits. */
const { PI, cos, sin, hypot } = Math, lane = (dir, n = 1, width = 3.2) => Array.from({ length: n }, () => ({ kind: 'lane', width, dir })), walk = (width = 3) => ({ kind: 'walk', width }), tram = () => ({ kind: 'track', width: 3.2, bed: 'road' }), green = width => ({ kind: 'green', width });
const out = (x, z, dx, dz, L = 130) => { const l = hypot(dx, dz); return [[x, z], [x + dx / l * L / 2, z + dz / l * L / 2], [x + dx / l * L, z + dz / l * L]]; };
const street = (id, pts, strips, type = 'primary') => { const points = pts.map(([x, z], i) => ({ id: `u:${id}${i}`, x, z })); return { id: 'u:' + id, kind: 'curve', type, smooth: true, points, sections: [{ at: points[0].id, on: 'ground', marked: true, strips }] }; };
const end = (way, strip) => ({ way: 'u:' + way, strip, end: 0 }), joined = (id, links) => ({ id: 'u:' + id, kind: 'junction', x: 0, z: 0, nodes: [], links: links.map(([a, b], i) => ({ id: 'l' + i, a, b })) });
export function bridge() {
  const at = (...l) => l.map(([a, i, b, j]) => [end(a, i), end(b, j)]);
  return [
    street('na', out(-20, -26, .165, -.986), [walk(4), ...lane(-1, 4)]), street('nt', out(-4.6, -26, .2, -.98), [tram(), tram()], 'tram'), street('nb', out(9.5, -22, .22, -.975), [...lane(1, 3), walk(3.5)]),
    street('ea', out(25, -5.2, 1, .16), [walk(2.5), ...lane(-1, 3)]), street('et', out(26, 6.3, 1, .16), [tram(), tram()], 'tram'), street('eb', out(25, 15.6, 1, .16), [...lane(1, 2), walk(2.5)]),
    street('sa', out(-33.5, 29, -.25, .97), [...lane(1, 2), walk(4)]), street('st', out(-21.6, 31, -.32, .95), [tram(), tram()], 'tram'), street('sb', out(-6.4, 35, -.32, .95), [walk(3), ...lane(-1, 4)]),
    joined('most', at(['na', 1, 'sa', 1], ['na', 2, 'sa', 0], ['na', 3, 'eb', 1], ['na', 4, 'eb', 0], ['sb', 4, 'nb', 0], ['sb', 3, 'nb', 1], ['sb', 2, 'nb', 2], ['sb', 1, 'eb', 1], ['ea', 3, 'sa', 0], ['ea', 2, 'sa', 1], ['ea', 1, 'nb', 2], ['nt', 0, 'st', 1], ['nt', 1, 'st', 0], ['nt', 1, 'et', 0], ['nt', 0, 'et', 1], ['et', 0, 'st', 1], ['et', 1, 'st', 0])),
  ];
}
export function ring(R = 26) {
  const round = Array.from({ length: 24 }, (_, i) => [cos(i / 12 * PI) * R, -sin(i / 12 * PI) * R]), q = street('ring', round, lane(1, 2, 3.8)); q.points.push({ ...q.points[0] }); const arms = [['e', 0, [green(4)]], ['n', 90, [tram(), tram()]], ['w', 180, [green(4)]], ['s', 270, [tram(), tram()]]];
  const on = (strip, deg) => { const t = deg * PI / 180, r = R + (strip ? -1.9 : 1.9) * -1; return { way: 'u:ring', strip, x: cos(t) * r, z: -sin(t) * r }; };
  return [q, ...arms.map(([id, deg, mid]) => { const t = deg * PI / 180; return street(id, out(cos(t) * 45, -sin(t) * 45, cos(t), -sin(t), 110), [walk(3), ...lane(-1, 2), ...mid, ...lane(1, 2), walk(3)]); }),
    joined('rondo', [...arms.flatMap(([id, deg, mid]) => [[end(id, 1), on(1, deg + 37)], [end(id, 2), on(0, deg + 39)], [on(1, deg - 37), end(id, mid.length + 4)], [on(0, deg - 39), end(id, mid.length + 3)]]), [end('n', 3), end('s', 4)], [end('n', 4), end('s', 3)]])];
}
export const moved = (list, x, z) => JSON.parse(JSON.stringify(list), (k, v) => v && typeof v.x == 'number' && typeof v.z == 'number' ? { ...v, x: v.x + x, z: v.z + z } : v);
/* with the surface worked out, as the editor leaves them */
export function paved(list, pave, H = () => 0, top, trafficOf) { const by = new Map(list.map(q => [q.id, q])), near = list.filter(q => q.kind == 'curve').map(q => [q.id, q]); return list.map(q => { if (!q.links) return q; const { shape, shapes, feet } = pave(q, id => by.get(id), near, H, top), own = { ...q, shape, shapes, feet }; return { ...own, ...(trafficOf && { traffic: trafficOf(own, id => by.get(id), near, H) }) }; }); }
