import { counted } from './names.js';
const $ = id => document.getElementById(id), node = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; }, WHO = [['walk', 'piesi'], ['bike', 'rowery']];

/* The panel of squares. goTo(x, z, far) */
export function createSquarePanel({ squares, rules, goTo, start }) {
  $('sqName').onkeydown = e => { if (e.key == 'Enter' || e.key == 'Escape') e.target.blur(); }; $('sqName').onchange = e => squares.set({ name: e.target.value.trim() }, 'Nazwa placu'); $('sqClosed').onchange = e => { const closed = e.target.checked; e.target.blur(); squares.set({ closed: closed || null }, closed ? 'Zamknięcie placu' : 'Otwarcie placu'); };
  $('sqHole').onclick = () => start('square', true); $('sqOpen').onclick = () => squares.openAll(); $('sqDelete').onclick = () => squares.remove(); $('sqRestore').onclick = () => squares.restore([squares.chosen]);
  const fly = () => { const [x, z, size] = squares.placeOf(squares.chosen); goTo(x, z, Math.max(45, Math.min(700, size * 1.1))); }; $('sqFly').onclick = fly;
  return {
    fly, open(id) { squares.choose(id); fly(); }, get own() { return !!squares.chosen || squares.tool; },
    refresh() {
      const id = squares.chosen, q = id && squares.now(id); $('sqDraw').hidden = !squares.tool; $('sqPicked').hidden = !q || squares.tool; if (squares.tool) { $('sqDrawTitle').textContent = squares.hole ? 'Przeszkoda na placu' : 'Nowy plac'; $('sqDrawSays').textContent = !squares.drawing ? squares.hole ? 'Obrysuj miejsce, którego trzeba unikać, na przykład fontannę albo ogródek.' : 'Obrysuj obszar, po którym chodzi się swobodnie. Klikaj kolejne rogi.' : 'Klik w pierwszy róg albo Enter kończy, Backspace cofa róg.'; return; } if (!q) return;
      const holes = q.rings.length - 1, state = squares.stateOf(id); $('sqTitle').textContent = q.name || (q.platform ? 'Peron' : 'Plac'); $('sqTag').textContent = q.platform ? 'peron' : 'plac'; if (document.activeElement != $('sqName')) $('sqName').value = q.name || ''; $('sqClosed').checked = !!q.closed;
      $('sqWho').replaceChildren(...[...WHO, ...rules.movers().map(m => [m.id, m.name])].map(([k, textContent]) => { const has = q.use.includes(k), b = node('button', { textContent, title: has ? 'Kliknij, żeby zabronić' : 'Kliknij, żeby pozwolić' }); b.setAttribute('aria-pressed', has); b.onclick = () => squares.set({ use: has ? q.use.filter(u => u != k) : [...q.use, k] }, has ? 'Zakaz ruchu' : 'Zezwolenie na ruch'); return b; }));
      $('sqFacts').replaceChildren(...[['Powierzchnia', Math.round(squares.areaOf(q)).toLocaleString('pl-PL') + ' m²'], ['Przeszkody', holes ? counted(holes, 'obszar', 'obszary', 'obszarów') : 'brak'], q.level && ['Położenie', q.level > 0 ? 'nad ziemią' : 'pod ziemią'], state && ['Zmiany', state == 'own' ? 'dodany w edytorze' : 'zmieniony w edytorze']].filter(Boolean).flatMap(([a, b]) => [node('dt', { textContent: a }), node('dd', { textContent: b })])); $('sqOpen').hidden = !holes; $('sqRestore').hidden = state != 'changed';
    },
  };
}
