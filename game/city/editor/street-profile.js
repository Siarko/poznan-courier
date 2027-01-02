import { number } from './names.js'; import { STEEP } from './heights.js';
const { min, max, abs, round } = Math, SIDE = 34, TOP = 12, FOOT = 20; // pixels around the drawing

/* The chosen street or bridge from the side: the ground, decks and the carriageway, whose points can be pulled up and down */
export function createStreetProfile({ box, svg, streets, refresh }) {
  let drawn = '', scale = null, held = null;
  function draw(on) {
    const s = on ? streets.side() : null; box.hidden = !s; if (!s) { drawn = ''; return !!s; } const w = svg.clientWidth, h = svg.clientHeight, i = streets.point, key = [w, h, i, ...s.line.map(v => v.toFixed(2)), s.L.toFixed(1), s.soil[0]].join(); if (key == drawn) return true; drawn = key;
    if (!held || !scale) { const all = [...s.line, ...s.soil, ...s.deck.filter(v => v != null)], lo = min(...all) - 1.5, hi = max(...all) + 2; scale = { lo, hi: max(hi, lo + 9) }; }
    const X = v => SIDE + v / s.L * (w - 2 * SIDE), Y = v => TOP + (scale.hi - v) / (scale.hi - scale.lo) * (h - TOP - FOOT), at = (l, k) => X(s.x[k]).toFixed(1) + ' ' + Y(l[k]).toFixed(1), whole = l => l.map((_, k) => at(l, k)).join('L'); let out = `<path class="soil" d="M${SIDE} ${h - FOOT}L${whole(s.soil)}L${w - SIDE} ${h - FOOT}Z"/>`;
    let run = []; const put = () => { if (run.length > 1) out += `<path class="deck" d="M${run.map(k => at(s.deck, k)).join('L')}"/>`; run = []; }; s.deck.forEach((v, k) => { if (v == null) put(); else run.push(k); }); put(); out += `<path class="floor" d="M${whole(s.line)}"/><path class="reach" d="M${whole(s.line)}"/>`;
    s.marks.forEach(([b, y], k) => { if (!k) return; const [a, q] = s.marks[k - 1], v = abs(y - q) / max(.1, b - a) * 100; if (X(b) - X(a) > 44) out += `<text x="${(X(a) + X(b)) / 2}" y="${h - 6}"${v > STEEP ? ' class="bad"' : ''}>${v > STEEP ? round(v) : number(v)}%</text>`; }); out += s.marks.map(([v, y], k) => `<circle data-i="${k}" cx="${X(v)}" cy="${Y(y)}" r="${k == i ? 8 : 6}"${k == i ? ' class="on"' : ''}/>`).join(''); svg.innerHTML = out; return true;
  }
  svg.onpointerdown = e => { if (e.button) return; if (e.target.classList.contains('reach')) { e.preventDefault(); streets.insert(max(0, min(1, (e.clientX - svg.getBoundingClientRect().left - SIDE) / (svg.clientWidth - 2 * SIDE))) * streets.side().L); return refresh(); } const i = e.target.dataset?.i; if (i == null) return; e.preventDefault(); svg.setPointerCapture(e.pointerId); held = { y: e.clientY, from: streets.side().marks[i][1] }; streets.beginRaise(+i, { x: e.clientX, y: e.clientY }); refresh(); };
  svg.onpointermove = e => { if (held && (held.on ||= abs(e.clientY - held.y) > 3)) streets.raise(held.from - (e.clientY - held.y) / (svg.clientHeight - TOP - FOOT) * (scale.hi - scale.lo)); };
  svg.onpointerup = svg.onpointercancel = async () => { if (!held) return; held = null; await streets.up(); refresh(); };
  return { draw };
}
