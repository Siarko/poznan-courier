import { floorAt, STEP, roofed } from '../tunnels.js'; import { STEEP } from './bore.js'; import { number } from './names.js';
const { min, max, abs, round, ceil } = Math, SIDE = 34, TOP = 12, FOOT = 20; // pixels around the drawing

/* The chosen tunnel from the side: the ground, buildings and the floor, whose points can be pulled up and down */
export function createProfile({ box, svg, bore, refresh }) {
  let drawn = null, scale = null, held = null;
  function draw(on) {
    const s = on ? bore.shape : null; box.hidden = !s; if (!s) { drawn = null; return; } const w = svg.clientWidth, h = svg.clientHeight, i = bore.point; if (drawn && drawn.q == s.q && drawn.i == i && drawn.w == w && drawn.h == h) return; drawn = { q: s.q, i, w, h };
    const { q } = s, n = q.n, step = max(1, ceil(n / 240)), ks = []; for (let k = 0; k < n; k += step) ks.push(k); ks.push(n); const u = k => min(q.L, k * STEP), g = ks.map(k => bore.ground(q.X[k], q.Z[k])), f = ks.map(k => floorAt(q, u(k), 0, bore.ground)), t = ks.map((k, j) => f[j] + q.H[k]);
    if (!held || !scale) { const lo = min(...g, ...f) - 2, hi = max(...g, ...t) + 2; scale = { lo, hi: max(hi, lo + 12) }; } const X = v => SIDE + v / q.L * (w - 2 * SIDE), Y = v => TOP + (scale.hi - v) / (scale.hi - scale.lo) * (h - TOP - FOOT), line = (l, from = 0, to = ks.length) => l.slice(from, to).map((v, j) => X(u(ks[from + j])).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L');
    let out = `<path class="soil" d="M${SIDE} ${h - FOOT}L${line(g)}L${w - SIDE} ${h - FOOT}Z"/>`; const spans = test => { const l = []; for (let a = 0; a < ks.length;) { let b = a; while (b < ks.length && test(ks[b]) == test(ks[a])) b++; if (test(ks[a])) l.push([a, min(ks.length, b + 1)]); a = b; } return l; };
    for (const [a, b] of spans(k => !!q.house[k])) out += `<rect class="house" x="${X(u(ks[a]))}" y="${TOP}" width="${max(2, X(u(ks[b - 1])) - X(u(ks[a])))}" height="${max(2, Y(g[a]) - TOP)}"/>`; for (const [a, b] of spans(k => roofed(q, k))) out += `<path class="tube" d="M${line(t, a, b)}L${f.slice(a, b).map((v, j) => X(u(ks[a + j])).toFixed(1) + ' ' + Y(v).toFixed(1)).reverse().join('L')}Z"/>`;
    out += `<path class="floor" d="M${line(f)}"/><path class="reach" d="M${line(f)}"/>`; for (let j = 1; j < ks.length; j++) if (abs(f[j] - f[j - 1]) / max(.1, u(ks[j]) - u(ks[j - 1])) * 100 > STEEP) out += `<path class="steep" d="M${line(f, j - 1, j + 1)}"/>`;
    q.points.forEach((p, k) => { if (!k) return; const a = q.U[k - 1], b = q.U[k], ya = floorAt(q, a, 0, bore.ground), yb = floorAt(q, b, 0, bore.ground), v = abs(yb - ya) / (b - a) * 100; if (X(b) - X(a) > 44) out += `<text x="${(X(a) + X(b)) / 2}" y="${h - 6}"${v > STEEP ? ' class="bad"' : ''}>${v > STEEP ? round(v) + '%, za stromo' : number(v) + '%'}</text>`; });
    out += q.points.map((p, k) => `<circle data-i="${k}" cx="${X(q.U[k])}" cy="${Y(floorAt(q, q.U[k], 0, bore.ground))}" r="${k == i ? 8 : 6}"${k == i ? ' class="on"' : ''}/>`).join(''); svg.innerHTML = out;
  }
  svg.onpointerdown = e => { if (e.button) return; if (e.target.classList.contains('reach')) { e.preventDefault(); bore.insert(max(0, min(1, (e.clientX - svg.getBoundingClientRect().left - SIDE) / (svg.clientWidth - 2 * SIDE))) * bore.shape.q.L); return refresh(); } const i = e.target.dataset?.i; if (i == null) return; e.preventDefault(); svg.setPointerCapture(e.pointerId); const { q } = bore.shape; held = { y: e.clientY, from: floorAt(q, q.U[i], 0, bore.ground) }; bore.beginRaise(+i, { x: e.clientX, y: e.clientY }); refresh(); };
  svg.onpointermove = e => { if (held && (held.on ||= abs(e.clientY - held.y) > 3)) bore.raise(held.from - (e.clientY - held.y) / (svg.clientHeight - TOP - FOOT) * (scale.hi - scale.lo)); };
  svg.onpointerup = svg.onpointercancel = () => { if (!held) return; held = null; bore.up(); refresh(); };
  return { draw };
}
