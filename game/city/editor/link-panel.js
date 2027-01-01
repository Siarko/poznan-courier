import { NAMES } from './streets.js';
const $ = id => document.getElementById(id), node = (tag, props) => Object.assign(document.createElement(tag), props), TRACKS = { tram: 'tor tramwajowy', rail: 'tor kolejowy', walk: 'chodnik', bike: 'droga rowerowa' };

/* An end of a lane or a place on one, in words. q: { line, lane } or { seam } */
export function tellEnd(network, q) {
  if (q.seam) return 'podział linii'; const g = network.graph, f = network.form(q.line), l = f.lanes.filter((o, i) => network.joins.whoOf({ line: q.line, lane: i }) == q.who && (!o.dir || !f.lanes[q.lane].dir || o.dir == f.lanes[q.lane].dir)), n = q.n ?? l.length, seat = q.seat ?? l.indexOf(f.lanes[q.lane]), name = g.names[g.way[q.line]] || !TRACKS[q.who] && (NAMES[g.types[g.way[q.line]]] || 'droga');
  return `${name ? name + ', ' : ''}${TRACKS[q.who] || 'pas'}${n > 1 && seat >= 0 ? ` ${seat + 1} z ${n}` : ''}`;
}

/* The panel of a chosen link, of a place where a line is divided, and of the tools for new ones */
export function createLinkPanel({ links, network, start }) {
  $('lkDelete').onclick = () => links.remove(); $('lkSplit').onclick = () => start('split'); $('lkStraight').onclick = () => links.straighten(); $('lkWay').onclick = () => links.restoreWay(); $('lkAll').onclick = () => links.restoreAll();
  const facts = l => $('lkLink').replaceChildren(...l.flatMap(([a, b]) => [node('dt', { textContent: a }), node('dd', { textContent: b })])); let was = null;
  const says = () => network.busy || links.waits ? 'Liczę sieć…' : links.mode == 'split' ? 'Kliknij miejsce na linii, w którym ma się podzielić na dwie części.' : links.mode == 'link' ? links.start ? 'Teraz kliknij linię, do której ma prowadzić połączenie.' : 'Kliknij koniec linii (czerwona albo biała kropka) lub dowolne miejsce na niej. Stąd zacznie się nowe połączenie.' : links.picked?.seam ? 'Przeciągnij żółty kwadrat, żeby przesunąć miejsce podziału. Po usunięciu podziału obie części znów są jedną linią.' : links.bend >= 0 ? 'Zaznaczone jest białe zgięcie: Del usuwa tylko je.' : 'Żółta kropka przepina koniec do innej linii. Przeciągnięcie linii w dowolnym miejscu ją wygina.';
  function refresh() {
    const q = links.picked, now = [links.mode, q, links.start, links.bend, network.busy, links.waits, network.turn, links.own]; if (was && now.every((v, i) => v === was[i])) return; was = now; $('lkBox').hidden = !links.own; if (!links.own) return;
    $('lkTitle').textContent = links.mode == 'split' ? 'Podziel linię' : links.mode == 'link' ? 'Nowe połączenie' : q?.seam ? 'Podział linii' : 'Połączenie'; $('lkSays').textContent = says(); $('lkPicked').hidden = !q; if (!q) return;
    const line = !q.seam, hand = line && (q.own || q.from.seam || q.to.seam); $('lkLink').hidden = $('lkSplit').hidden = $('lkStraight').hidden = !line; $('lkDelete').textContent = line ? links.bend >= 0 ? 'Usuń zgięcie' : 'Usuń' : 'Usuń podział';
    if (line) { const [a, b] = links.ports(q); if (a && b) facts([['Z', tellEnd(network, a)], ['Na', tellEnd(network, b)], ['Ustawione', hand ? 'ręcznie' : 'samo'], ...(q.both ? [['Kierunek', 'w obie strony']] : [])]); $('lkStraight').disabled = !q.bends?.length; } $('lkWay').disabled = !links.canWay(); $('lkAll').disabled = !links.canAll();
  }
  return { refresh };
}
