import { counted } from './names.js'; import { NAMES } from './streets.js';
const $ = id => document.getElementById(id), node = (tag, props) => Object.assign(document.createElement(tag), props), TRACKS = { tram: 'tor tramwajowy', rail: 'tor kolejowy' };

/* The panel of the links between lanes. start(): begins the tool at the chosen node */
export function createLinkPanel({ links, network, start }) {
  $('lkStart').onclick = () => start(); $('lkDelete').onclick = () => links.remove(true); $('lkStraight').onclick = () => links.straighten(); $('lkWay').onclick = () => links.restoreWay(); $('lkAll').onclick = () => links.restoreAll();
  const facts = (id, l) => $(id).replaceChildren(...l.flatMap(([a, b]) => [node('dt', { textContent: a }), node('dd', { textContent: b })])), nameOf = i => { const g = network.graph; return g.names[g.way[i]] || NAMES[g.types[g.way[i]]] || 'droga'; }, lane = q => `${nameOf(q.line)}, ${TRACKS[q.who] || 'pas'}${q.n > 1 ? ` ${q.seat + 1} z ${q.n}` : ''}`; let was = null;
  function refresh() {
    const e = links.node(), q = links.picked, now = [links.tool, e, q, links.arcs, links.start, links.bend, network.busy]; if (was && now.every((v, i) => v === was[i])) return; was = now; $('lkBox').hidden = !links.tool; if (!links.tool) return; $('lkNode').hidden = e == null;
    $('lkSays').textContent = network.busy ? 'Liczę sieć…' : e == null ? 'Kliknij skrzyżowanie, zwężenie albo poszerzenie, na którym chcesz ułożyć połączenia.' : links.start ? 'Teraz kliknij koniec pasa, na który łuk ma prowadzić.' : 'Przeciągnij od zielonej kropki (wjazd) do niebieskiej (wyjazd), żeby połączyć pasy. Klik w łuk zaznacza go: żółte uchwyty przepinają końce, białe zmieniają kształt.'; if (e == null) return;
    const mine = links.handMade(), idle = links.idle(); facts('lkFacts', [['Łuki', links.arcs.length], ['Wloty ułożone ręcznie', mine.length ? mine.length : 'żaden']]); const lines = new Set(links.ends.filter(q => q.who == 'car').map(q => q.line)); $('lkPlain').hidden = lines.size != 2 || new Set(links.ends.filter(q => q.who == 'car' && lines.has(q.line) && !q.seat).map(q => q.n)).size > 1; $('lkIdle').hidden = !idle.length; $('lkIdle').textContent = `${counted(idle.length, 'pas nie prowadzi', 'pasy nie prowadzą', 'pasów nie prowadzi')} dalej (czerwona kropka). Auta zjadą z niego wcześniej na inny pas.`; $('lkAll').disabled = !mine.length;
    $('lkPicked').hidden = !q; if (!q) return; const a = links.endOf(q.from, true), b = links.endOf(q.to, false); if (!a || !b) return; facts('lkLink', [['Z', lane(a)], ['Na', lane(b)], ['Ustawiony', q.own ? 'ręcznie' : 'sam'], ...(q.both ? [['Kierunek', 'w obie strony']] : [])]); $('lkStraight').disabled = !q.bends?.length; $('lkWay').disabled = !mine.some(m => m.line == a.line && m.end == a.end && m.who == a.who);
  }
  return { refresh };
}
