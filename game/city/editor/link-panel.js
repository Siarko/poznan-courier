import { NAMES } from './streets.js';
const $ = id => document.getElementById(id), node = (tag, props) => Object.assign(document.createElement(tag), props), TRACKS = { tram: 'tor tramwajowy', rail: 'tor kolejowy', walk: 'chodnik', bike: 'droga rowerowa' };

/* an end of a lane in words. q: { line, lane } or { seam } */
function tellEnd(network, q) {
  if (q.seam) return 'podział połączenia'; const g = network.graph, f = network.form(q.line), who = network.joins.whoOf(q), l = f.lanes.filter((o, i) => network.joins.whoOf({ line: q.line, lane: i }) == who && (!o.dir || !f.lanes[q.lane].dir || o.dir == f.lanes[q.lane].dir)), n = q.n ?? l.length, seat = q.seat ?? l.indexOf(f.lanes[q.lane]), name = g.names[g.way[q.line]] || !TRACKS[who] && (NAMES[g.types[g.way[q.line]]] || 'droga');
  return `${name ? name + ', ' : ''}${TRACKS[who] || 'pas'}${n > 1 && seat >= 0 ? ` ${seat + 1} z ${n}` : ''}`;
}

/* The panel of a link chosen in the traffic network */
export function createLinkPanel({ links, network, open }) {
  $('lkOpen').onclick = () => open(links.picked); let was = null;
  return { refresh() { const q = links.picked; $('lkBox').hidden = !q; if (!q || q == was) return; was = q; $('lkLink').replaceChildren(...[['Z', tellEnd(network, q.from)], ['Na', tellEnd(network, q.to)], ['Ustawione', q.own || q.from.seam || q.to.seam ? 'ręcznie' : 'samo'], ...(q.both ? [['Kierunek', 'w obie strony']] : [])].flatMap(([a, b]) => [node('dt', { textContent: a }), node('dd', { textContent: b })])); } };
}
