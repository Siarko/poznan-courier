// Mosty z kostek: łuki, dźwigary, filary i barierki wokół gładkiej jezdni, którą rysuje tile.js.
// u biegnie wzdłuż mostu, v w poprzek, y to wysokość w metrach mapy (woda Warty ma 0).
import { Vol, F } from './zabytki.js';
import { MD } from './mosty-dane.js';
const { floor, ceil, round, min, max, abs, hypot, cos, sin, sqrt, PI } = Math;
const md = (a, b) => ((a % b) + b) % b;

/* przekrój w punkcie u: jezdnia, krawędzie i grunt */
const prof = T => { const f = u => { let i = 1; while (i < T.length - 1 && T[i][0] < u) i++; const a = T[i - 1], b = T[i], t = max(0, min(1, (u - a[0]) / (b[0] - a[0] || 1))); return [1, 2, 3, 4].map(k => a[k] + (b[k] - a[k]) * t); }, C = new Map(); return u => { let r = C.get(u); if (!r) C.set(u, r = f(u)); return r; }; };
const start = (k, S, y0, up, pad = 1.6) => { const T = MD[k].T, P = prof(T), U0 = T[0][0], U1 = T[T.length - 1][0], lo = min(...T.map(t => t[2])) - pad, hi = max(...T.map(t => t[3])) + pad, ym = max(...T.map(t => t[1])); return { V: new Vol(S, U0 - 1, U1 + 1, y0, ym + up, lo, hi), P, U0, U1, lo, hi }; };
/* belki i krawędzie biegnące za niweletą: f(u) zwraca [v0, v1, y względem jezdni od, do] */
const bieg = (m, c, f, u0 = m.U0, u1 = m.U1) => { const { V, P } = m, S = V.S; for (let u = ceil(u0 / S) * S; u < u1; u += S) { const p = P(u + S / 2), r = f(u + S / 2, p); if (r) V.box(typeof c == 'function' ? c(u) : c, u, u + S, p[0] + r[2], p[0] + r[3], r[0], r[1]); } };
/* gzyms wzdłuż obu krawędzi; wierzch zostaje poniżej jezdni, żeby koła nie zaczepiały */
const gzyms = (m, c, h, w = .5) => { for (const s of [0, 1]) bieg(m, c, (u, p) => s ? [p[2] - w, p[2] + .1, -h, .22] : [p[1] - .1, p[1] + w, -h, .22]); };
/* barierka: słupki co krok i poręcze */
const barierka = (m, c, o = {}) => { const S = m.V.S, { k = 2, h = 1.15, sr = .6, off = .15, c2 = c } = o; for (const s of [0, 1]) { const v = p => s ? p[2] - off - S : p[1] + off; bieg(m, c, (u, p) => [v(p), v(p) + S, h - S, h]); if (sr) bieg(m, c2, (u, p) => [v(p), v(p) + S, sr - S, sr]); bieg(m, c, (u, p) => md(u, k) < S && [v(p), v(p) + S, .2, h]); } };
/* latarnie na krawędzi: biały maszt z wygiętym wysięgnikiem */
const latarnie = (m, c, k, o = {}) => { const { V, P, U0, U1 } = m, S = V.S, { h = 8, two = false, off = .5 } = o; for (let u = U0 + k / 2, i = 0; u < U1; u += k, i++) for (const s of [0, 1]) { if (!two && i % 2 != s) continue; const p = P(u), v = s ? p[2] - off : p[1] + off, d = s ? -1 : 1, y = p[0]; V.box(c, u, u + S, y, y + h - .8, v - S / 2, v + S / 2); V.bar(c, [u + S / 2, y + h - .9, v], [u + S / 2, y + h, v + d * .9], S * .55); V.bar(c, [u + S / 2, y + h, v + d * .9], [u + S / 2, y + h + .1, v + d * 2.4], S * .55); V.box('lit', u, u + S, y + h - .25, y + h, v + d * 1.5 - .5, v + d * 1.5 + .5); } };
/* filar ścianowy: zaokrąglone końce, zwężany w dół lub w górę */
const filar = (m, c, u, w, v0, v1, top, o = {}) => { const { b = 1, cap = 0, cc = c } = o, V = m.V, y1 = m.P(u)[0] - top, y0 = m.V.lo[1] * V.S; V.fn(c, u - w * b, u + w * b, y0, y1, v0, v1, (x, y, v) => { const t = (y - y0) / (y1 - y0), q = w / 2 * (b + (1 - b) * t), e = max(v0 + w / 2 - v, v - v1 + w / 2, 0); return hypot(max(abs(x - u) - q + w / 2, 0), e) < w / 2; }); if (cap) V.box(cc, u - w * .8, u + w * .8, y1 - cap, y1, v0 - .3, v1 + .3); };

/* ---------- Most św. Rocha: dwa białe łuki między jezdnią a szerokimi chodnikami ---------- */
function rocha() {
  const m = start('rocha', .35, -6.5, 14.5), { V, P } = m, H = 38; gzyms(m, 'aluW', .9); for (const v of [-9.6, -5.4, -1.6, 2.4, 6.3]) bieg(m, 'aluW', () => [v - .4, v + .4, -2.1, -.55]); bieg(m, 'alu', (u, p) => md(u, 4.2) < V.S * 1.01 && [p[1] + .5, p[2] - .5, -1.6, -.55]);
  for (const v of [-9.85, 6.55]) { const y = u => P(u)[0] + 12.2 * (1 - (u / H) ** 2); V.fn('white', -H, H, 5, 20, v - .5, v + .5, (u, q) => { const t = y(u); return q < t && q > t - 1.1 - .9 * (u / H) ** 2; }); for (let i = -4; i <= 4; i++) V.fn('white', i * 7.4 - .55, i * 7.4 + .55, 5.6, 20, v - .2, v + .2, (u, q) => q < y(u) - .4); bieg(m, 'white', u => abs(u) < H && [v - .5, v + .5, -.5, .45]); }
  for (const u of [-H, H]) { filar(m, 'stone', u, 3, -15.4, 12.2, 2.1, { b: 1.25, cap: .9, cc: 'conB' }); for (const v of [-15.4, 12.2]) V.gon('conB', u, v, 1.7, 8, -6.5, P(u)[0] + .3).gon('stone', u, v, .9, 8, P(u)[0] + .3, P(u)[0] + 1.6).box('white', u - .18, u + .18, P(u)[0] + 1.6, P(u)[0] + 9, v - .18, v + .18).gon('lit', u, v, .6, 0, P(u)[0] + 9, P(u)[0] + 9.8); } for (const u of [-74, 74]) filar(m, 'conB', u, 2, -12, 8.6, 2.1, { cap: .7 });
  barierka(m, 'stal', { k: 1.75, sr: .7 }); latarnie(m, 'white', 26, { h: 8.4, two: true }); return V.finish(30);
}

/* ---------- Mosty Berdychowskie: jedno przęsło, belka rozchodząca się przy brzegach ---------- */
const berd = k => () => {
  const m = start(k, .3, -1, 2, 1), { V, P, U1 } = m, S = V.S, L = U1; const dol = u => .85 + 4.1 * (abs(u) / L) ** 2.2;
  V.fn('kosc', -L, L, -1, 9.2, -6.4, 6.4, (u, y, v) => { const p = P(floor(u / S) * S + S / 2), t = p[0] - .12, d = dol(u); if (v < p[1] || v > p[2] || y > t || y < t - d) return false; const e = abs(u) / L, w = min(v - p[1], p[2] - v); const skos = w < (t - y) * .32; if (skos && w > 0) return false; if (e > .55 && e < .93 && y < t - .75 && y > t - d + .55) return false; return w < (t - y) * .32 + S * 1.5 && y > t - .8 ? 'white' : true; });
  // podświetlone wnętrze otworów i oś ławek
  for (const s of [-1, 1]) bieg(m, 'lit', (u, p) => { const e = abs(u) / L; return u * s > 0 && e > .915 && e < .935 && [p[1] + 1.6, p[2] - 1.6, -dol(u) + .7, -.9]; });
  for (const s of [0, 1]) { bieg(m, 'glL', (u, p) => s ? [p[2] - S * 1.5, p[2] - S * .5, 0, 1.15] : [p[1] + S * .5, p[1] + S * 1.5, 0, 1.15]); bieg(m, 'lit', (u, p) => s ? [p[2] - S * 1.5, p[2] - S * .5, 1.15, 1.45] : [p[1] + S * .5, p[1] + S * 1.5, 1.15, 1.45]); }
  for (let u = -L * .72; u < L * .74; u += 17) { bieg(m, 'wood', (x, p) => [3.4, 4.3, .05, .6], u, u + 6); bieg(m, 'wood', (x, p) => [4.1, 4.4, .6, 1.1], u + 1, u + 3.4); }
  return V.finish(30);
};

/* ---------- Most Chrobrego i Mieszka I: betonowe skrzynki o łukowym spodzie na ścianowych filarach ---------- */
const skrzynki = (k, piers, ax, ry, gr) => () => {
  const m = start(k, .3, -6.5, 9.5), { V, P, U0, U1 } = m, X = [U0, ...piers, U1], h = u => { let i = 1; while (i < X.length - 1 && X[i] < u) i++; const a = X[i - 1], b = X[i], e0 = i == 1 ? 0 : 1, e1 = i == X.length - 1 ? 0 : 1, t = (u - a) / (b - a); return 1.25 + 1.75 * max(e0 * max(0, 1 - 2 * t) ** 2, e1 * max(0, 2 * t - 1) ** 2); };
  gzyms(m, 'conB', .6, .6); for (const [a, b] of ax) bieg(m, 'con', u => [a, b, -h(u) - .4, -.5]); const c = ['neonG', 'fiol', 'yelD', 'cor', 'seat', 'corL', 'fiolL', 'oliv'];
  for (const u of piers) { const [, l, r] = P(u); filar(m, 'conD', u, 1.9, l + 1.6, r - 1.6, h(u) + .4, { b: 1.15 }); if (gr) for (const s of [-1, 1]) V.fn('white', u - 1.4, u + 1.4, .6, 3, l + 3, r - 3, (x, y, v) => { if ((x - u) * s < .92 || (x - u) * s > 1.25 || !V.cells) return false; const g = sin(v * 1.3 + u) + sin(v * .47) * 1.4, q = y - 1.7; return abs(q) < .55 + .5 * abs(sin(v * 1.1)) ? c[md(floor(v / 2.4) * 5 + floor((y + g) / .8), 8)] : false; }); }
  barierka(m, ry, { k: 1.5, sr: .6 }); latarnie(m, 'stal', 24, { h: 8.6 }); return V.finish(30);
};

/* ---------- Most Przemysła I: rama z betonu na podporach w kształcie litery V ---------- */
function przemysl() {
  const m = start('przemysl', .35, -6.5, 9.5), { V, P } = m, N = [-63.3, 11.7, 67.7]; gzyms(m, 'conB', .8, .6); for (const v of [-20.6, -15.6, -10.6, -5.6, -.6, 4.4]) { bieg(m, 'con', u => { const d = min(...N.map(n => abs(abs(u - n) - 9))); return [v - .75, v + .75, -1.75 - .7 * max(0, 1 - d / 9), -.5]; }); for (const n of N) { const y = P(n)[0]; for (const s of [-1, 1]) V.bar('con', [n + s * .9, -.4, v], [n + s * 9.2, y - 1.9, v], .75); } }
  for (const n of N) { V.box('conD', n - 2.6, n + 2.6, -6.5, -.2, -22, 6.4); V.box('conB', n - 2.2, n + 2.2, -.2, .5, -21.6, 6); } barierka(m, 'stal', { k: 1.75 }); latarnie(m, 'stal', 27, { h: 9, two: true }); return V.finish(30);
}

/* ---------- Most Lecha: nitka północna bez podpór w rzece, południowa na siedmiu przęsłach ---------- */
const lech = (k, piers, hm, hp, v) => () => {
  const m = start(k, .35, -6.5, 9.5), { V, P, U0, U1 } = m, X = [U0, ...piers, U1], h = u => { let d = 1e9, i = 1; for (const p of piers) d = min(d, abs(u - p)); return hm + (hp - hm) * max(0, 1 - d / 24) ** 1.6; };
  gzyms(m, 'conB', .55, .7); for (const q of v) bieg(m, hp > hm ? 'lam' : 'con', u => [q - .4, q + .4, -h(u) - .5, -.5]); if (hp > hm) bieg(m, 'stal', u => md(u, 7) < V.S * 1.01 && [v[0], v[v.length - 1], -1.4, -.5]);
  for (const u of piers) { const n = v.length > 2 ? [v[0], v[v.length - 1]] : v; if (hp > hm) filar(m, 'con', u, 2.2, v[0] - 1, v[v.length - 1] + 1, h(u) + .5, { b: .9, cap: .6 }); else { for (const q of n) V.gon('con', u, q, .85, 0, -6.5, P(u)[0] - h(u) - 1.2); V.box('con', u - .9, u + .9, P(u)[0] - h(u) - 1.4, P(u)[0] - h(u) - .4, v[0] - 1, v[v.length - 1] + 1); } }
  barierka(m, 'seat', { k: 2.1 }); latarnie(m, 'stal', 30, { h: 9.4 }); return V.finish(30);
};

/* ---------- Most Królowej Jadwigi: stalowe blachownice o łukowym spodzie na kamiennych filarach ---------- */
function jadwiga() {
  const m = start('jadwiga', .35, -6.5, 9.5), { V, P, U0, U1 } = m, N = [-77, -26, 26, 77], h = u => { const d = min(...N.map(n => abs(u - n))); return 1.3 + 1.6 * max(0, 1 - d / 25) ** 1.7; };
  gzyms(m, 'conB', .5, .7); for (const v of [-13.2, -9, -4.8, -.6, 3.6]) { bieg(m, 'lam', u => abs(u) < 104 && [v - .25, v + .25, -h(u) - .4, -.5]); bieg(m, 'stal', u => abs(u) < 104 && [v - .45, v + .45, -h(u) - .75, -h(u) - .4]); bieg(m, 'stal', u => abs(u) < 104 && md(u, 3.5) < V.S * 1.01 && [v - .45, v + .45, -h(u) - .4, -.5]); }
  for (let u = -102; u < 103; u += 3.5) for (const s of [0, 1]) { const [y, l, r] = P(u); V.bar('stal', s ? [u, y - 2, 3.8] : [u, y - 2, -13.4], s ? [u, y - .7, r - .3] : [u, y - .7, l + .3], .28); }
  for (const u of N) { filar(m, 'sandL', u, 3.4, -15.4, 6, h(u) + .75, { b: 1.2, cap: .8, cc: 'stone' }); V.fn('sandD', u - 3.4, u + 3.4, -6.5, .8, -17, 7.6, (x, y, v) => abs(x - u) / 2.3 + max(0, -15 - v, v - 5.6) / 2.2 < 1); }
  for (const s of [-1, 1]) { const u = s * 106; for (const v of [0, 1]) { const [y, l, r] = P(u), q = v ? r - 1 : l + 1; V.box('sandL', u - 1.4, u + 1.4, 1, y + 1.7, q - 1, q + 1).box('stone', u - 1.7, u + 1.7, y + 1.7, y + 2.1, q - 1.3, q + 1.3); } }
  barierka(m, 'stal', { k: 1.4, sr: .5 }); latarnie(m, 'stal', 25, { h: 8.8, two: true }); return V.finish(30);
}

/* ---------- Most Dworcowy: granatowa stal nad torami, faliste słupy trakcyjne ---------- */
const dworcowy = (k, tram) => () => {
  const m = start(k, .35, 27.6, 9.6), { V, P, U0, U1 } = m; gzyms(m, 'navy', 1.7, .4); for (const s of [0, 1]) { bieg(m, 'navyL', (u, p) => s ? [p[2] - .3, p[2] + .45, -1.9, -1.55] : [p[1] - .45, p[1] + .3, -1.9, -1.55]); bieg(m, 'navyL', (u, p) => s ? [p[2] - .3, p[2] + .45, -.2, .25] : [p[1] - .45, p[1] + .3, -.2, .25]); bieg(m, 'navyL', (u, p) => md(u, 2.8) < V.S * 1.01 && (s ? [p[2] - .3, p[2] + .45, -1.7, .2] : [p[1] - .45, p[1] + .3, -1.7, .2])); }
  for (let v = -5; v < 13; v += 3.4) bieg(m, 'navy', (u, p) => v > p[1] + 1 && v < p[2] - 1 && [v - .25, v + .25, -1.6, -.5]); barierka(m, 'navyL', { k: 1.4, sr: .6 });
  if (tram) for (let u = U0 + 14, i = 0; u < U1 - 8; u += 27, i++) { const y = P(u)[0], T = t => [u + sin(t * PI) * 1.6 * (i % 2 ? 1 : -1), y + t * 7.4, 1.75 - 7.2 + 0]; for (let j = 0; j < 8; j++) V.bar('aluW', T(j / 8), T((j + 1) / 8), .24); V.bar('aluW', T(1), [u, y + 7.2, 1.6], .2); V.bar('aluW', T(.72), [u, y + 7, -1], .16); }
  latarnie(m, 'stal', 30, { h: 8.4 }); return V.finish(30);
};

/* ---------- Most Teatralny: kamienne balustrady i pylony z latarniami ---------- */
function teatralny() {
  const m = start('teatralny', .25, 25, 9), { V, P, U0, U1 } = m; gzyms(m, 'sandL', 1.3, .7); for (const s of [0, 1]) { const f = p => s ? p[2] - .55 : p[1] + .05; bieg(m, 'sandL', (u, p) => [f(p), f(p) + .5, 1, 1.25]); bieg(m, 'sandL', (u, p) => [f(p), f(p) + .5, .2, .45]); bieg(m, 'sandL', (u, p) => md(u, .75) < .3 && [f(p) + .1, f(p) + .4, .45, 1]); bieg(m, 'sandL', (u, p) => md(u + 2, 5) < .8 && [f(p) - .05, f(p) + .55, .2, 1.4]);
    // łukowe dźwigary pod spodem
    bieg(m, 'lam', (u, p) => { const h = 1 + 2 * (u / 20.8) ** 2, a = s ? p[2] - 1 : p[1] + .6; return [a, a + .4, -h - .6, -.5]; }); for (const e of [U0 + 1.4, U1 - 1.4]) { const p = P(e), v = s ? p[2] - .7 : p[1] + .7, y = p[0]; V.box('sandL', e - 1.1, e + 1.1, 25, y + 2.2, v - 1, v + 1).box('sand', e - 1.35, e + 1.35, y + 2.2, y + 2.6, v - 1.25, v + 1.25).lathe('sandL', e, v, 4, [[y + 2.6, .85], [y + 5.6, .6]]).box('sand', e - .85, e + .85, y + 5.6, y + 5.9, v - .85, v + .85).gon('copD', e, v, .2, 0, y + 5.9, y + 6.5).gon('lit', e, v, .55, 0, y + 6.5, y + 7.5).gon('copD', e, v, .6, 0, y + 7.5, y + 7.8); } }
  for (const v of [-7.5, -3.7, .4, 4]) bieg(m, 'lam', u => [v - .2, v + .2, -1.5, -.5]); return V.finish(30);
}

const S = (k, n, f) => ({ n, f, x: MD[k].x, z: MD[k].z, y: 0, a: MD[k].a, r: MD[k].T[MD[k].T.length - 1][0] + 6, skip: [], tow: [], most: true });
export const MOSTY = {
  rocha: S('rocha', 'Most św. Rocha', rocha), berd0: S('berd0', 'Mosty Berdychowskie', berd('berd0')), berd1: S('berd1', 'Mosty Berdychowskie', berd('berd1')),
  chrobry: S('chrobry', 'Most Chrobrego', skrzynki('chrobry', [-23, 25], [[-17.6, -14.4], [-12, -8.8], [-4.6, -1.4], [1, 4.2]], 'szkl', true)), mieszko: S('mieszko', 'Most Mieszka I', skrzynki('mieszko', [-21, 21], [[-17.4, -14.2], [-11.8, -8.6], [-4.4, -1.2], [1.2, 4.4]], 'szkl', true)),
  przemysl: S('przemysl', 'Most Przemysła I', przemysl), lech0: S('lech0', 'Most Lecha', lech('lech0', [-51, 49.8], 1.5, 3.6, [-3.6, 2.2, 8])), lech1: S('lech1', 'Most Lecha', lech('lech1', [-84, -50.4, -16.8, 16.8, 50.4, 84], 1.7, 1.7, [-3.4, 1.4, 6.2])),
  jadwiga: S('jadwiga', 'Most Królowej Jadwigi', jadwiga), dworcowy0: S('dworcowy0', 'Most Dworcowy', dworcowy('dworcowy0', false)), dworcowy1: S('dworcowy1', 'Most Dworcowy', dworcowy('dworcowy1', true)), teatralny: S('teatralny', 'Most Teatralny', teatralny),
};
