// Zabytki, część trzecia: hala dworca („chlebak”), Posnania i mosty. Układ osi i narzędzia jak w zabytki.js.
import { Vol, F, FA } from './zabytki.js';
const { floor, ceil, round, min, max, abs, hypot, cos, sin, atan2, sqrt, PI } = Math;
const md = (a, b) => ((a % b) + b) % b;
const boki = (P, cb) => { let A = 0; P.forEach(([x, z], i) => { const [a, b] = P[(i + 1) % P.length]; A += x * b - a * z; }); P.forEach(([x, z], i) => { const [a, b] = P[(i + 1) % P.length], L = hypot(a - x, b - z), t = [(a - x) / L, (b - z) / L], k = A > 0 ? 1 : -1; cb({ u: x, v: z, t, n: [t[1] * k, -t[0] * k] }, L, i); }); };
/* graniastosłup liczony kolumnami: dużo szybszy od Vol.poly przy wielkich obrysach */
const bryla = (V, c, P, y0, y1) => { const us = P.map(p => p[0]), vs = P.map(p => p[1]); let pv = NaN, X = []; return V.col((u, v, put) => { if (v != pv) { pv = v; X = []; P.forEach(([a, b], i) => { const [d, e] = P[(i + 1) % P.length]; if (b > v != e > v) X.push((d - a) * (v - b) / (e - b) + a); }); } let n = 0; for (const x of X) if (x > u) n++; if (n & 1) put(c, y0, y1); }, min(...us), max(...us), min(...vs), max(...vs)); };
/* litery 3×5, jedna kostka na punkt */
const ZNAK = { P: ['111', '101', '111', '100', '100'], O: ['111', '101', '101', '101', '111'], Z: ['111', '001', '010', '100', '111'], N: ['1001', '1101', '1011', '1001', '1001'], A: ['010', '101', '111', '101', '101'], 'Ń': ['1001', '1101', '1011', '1001', '1001'], G: ['111', '100', '101', '101', '111'], 'Ł': ['010', '011', '110', '010', '011'], 'Ó': ['111', '101', '101', '101', '111'], W: ['10101', '10101', '10101', '10101', '01010'], Y: ['101', '101', '010', '010', '010'], ' ': ['00', '00', '00', '00', '00'] };
const napis = (V, f, c, t, s, y, k) => { let w = 0; for (const q of t) w += ZNAK[q][0].length + 1; let x = -w / 2; const zn = f.n[0] * f.t[1] - f.n[1] * f.t[0] > 0 ? -1 : 1; for (const q of t) { ZNAK[q].forEach((r, j) => [...r].forEach((b, i) => { if (b == '1') { const a = (x + i) * k * zn; V.face(f, c, s + min(a, a + k * zn), s + max(a, a + k * zn), y + (4 - j) * k, y + (5 - j) * k, -V.S * 1.1, 0); } })); if (q == 'Ń' || q == 'Ó') V.face(f, c, s + min((x + 1.5) * k * zn, (x + 2.5) * k * zn), s + max((x + 1.5) * k * zn, (x + 2.5) * k * zn), y + 5.6 * k, y + 6.6 * k, -V.S * 1.1, 0); x += ZNAK[q][0].length + 1; } };

/* ---------- Dworzec Poznań Główny: „chlebak” ----------
   Skrzynia wisi nad torami. Przekrój jest niesymetryczny: od mostu Dworcowego długi, wygięty bok, od peronów stroma ściana. */
function chlebak() {
  const S = .4, V = new Vol(S, -85, -9.6, -7, 27, -201, -150), A = -82.4, B = -11;
  // obrys przekroju (v, y), zaczynając od dolnego rogu od strony mostu
  const P = [[-191, 7], [-194.2, 7.5], [-195.8, 8.9], [-196, 10.8]]; for (let i = 1; i <= 16; i++) { const t = i / 16 * PI / 2; P.push([-196 + 18.5 * (1 - cos(t)), 10.8 + 12 * sin(t)]); } P.push([-156.8, 24.7], [-154.4, 24.4], [-152.8, 23.2], [-152.2, 21.4], [-151.2, 9.6], [-151.6, 7.9], [-153, 7]);
  const acc = [0]; for (let i = 0; i < P.length; i++) { const [a, b] = P[i], [c, d] = P[(i + 1) % P.length]; acc.push(acc[i] + hypot(c - a, d - b)); }
  const T = new Map(), prof = (v, y) => { const k = round(v / S * 2) * 1000 + round(y / S * 2); let r = T.get(k); if (r) return r; let ins = false, d = 1e9, l = 0, j = 0; P.forEach(([a, b], i) => { const [c, e] = P[(i + 1) % P.length]; if (b > y != e > y && v < (c - a) * (y - b) / (e - b) + a) ins = !ins; const L = (c - a) ** 2 + (e - b) ** 2, t = max(0, min(1, ((v - a) * (c - a) + (y - b) * (e - b)) / L)), q = hypot(v - a - (c - a) * t, y - b - (e - b) * t); if (q < d) { d = q; l = acc[i] + t * sqrt(L); j = i; } }); T.set(k, r = [ins ? d : -d, l, j]); return r; };
  const roof = 19, south = P.length - 5; // numery odcinków: 0–2 dolny próg, 3–19 łuk, dalej dach, na końcu ściana od peronów
  V.fn('panel', A, B, 6.6, 25, -196.4, -150.8, (u, y, v) => { const [d, l, j] = prof(v, y); if (d < 0) return false; if (d > S * 1.1) return 'stal'; if (u < A + 1.5 || u > B - 1.5) return 'plaster';
    if (j < 3 || j == P.length - 1) return 'aluD'; // zaokrąglony próg i spód
    if (j <= roof) { // siatka trójkątów z rombami okien
      const a = u / 6.4 + (l - acc[3]) / 7.2, b = u / 6.4 - (l - acc[3]) / 7.2, p = md(a, 1), q = md(b, 1), w = .075; if (p < w || q < w) return 'black'; const okno = md(floor(a) + floor(b), 2) == 0 && l < acc[17]; return okno && p > .14 && p < .94 && q > .14 && q < .94 ? 'glB' : 'plaster'; }
    if (j < south) return md(u, 4.8) < S * .99 || md(v, 6) < S * .99 ? 'pan2' : 'alu';
    const zl = md(floor((u - A) / 23.8), 3); return md(u, 2.4) < S * .99 ? 'pan2' : y > 18.6 && y < 20.2 && md(u, 9.6) > 3 && md(u, 9.6) < 6 ? 'glB' : zl == 1 ? 'alu' : 'panel'; });
  // przeszklone czoła: rama, szprosy i cofnięta szyba
  for (const f of [F('W', A), F('E', B)]) { V.face(f, 0, -197, -150, 6.6, 25, -.1, .9, (v, y) => prof(v, y)[0] > 1.3 ? null : false); V.face(f, 'glB', -197, -150, 6.6, 25, .9, 1.7, (v, y, d) => { if (prof(v, y)[0] <= 1.2) return false; return md(v + 151, 2) < S * .99 || md(y - 8.2, 3.2) < S * .99 ? 'alu' : md(floor((v + 151) / 2) * 7 + floor((y - 8.2) / 3.2) * 5, 11) < 3 ? 'glL' : true; }); }
  // neon pod halą, na belce między słupami
  const N = F('W', -80.4); V.box('aluD', -80.4, -79.8, 4.4, 4.8, -194, -154); V.box('aluD', -80.4, -79.8, 6.6, 7, -194, -154); napis(V, N, 'neonB', 'POZNAŃ GŁÓWNY', -174, 4.8, .42);
  // białe słupy, trzon z windami i schody z peronów
  for (const u of [-79, -63, -47, -31, -15]) for (const v of [-192, -174, -156]) V.gon('aluW', u, v, .8, 0, -7, 7.4);
  V.gon('stal', -60, -174, .2, 0, 24, 26.6); for (const [u, v, w, d] of [[-70, -164, 5, 4], [-52, -162, 7, 3], [-34, -165, 5, 5], [-22, -160, 4, 3]]) V.box('stal', u - w / 2, u + w / 2, 23, 25.6, v - d / 2, v + d / 2);
  return V.finish(5.4);
}

/* ---------- Posnania: dwie bryły o wspólnym dachu, bo północna i zachodnia ściana stoją pod innym kątem niż reszta ---------- */
/* ściana galerii: witryny w parterze, jasny kamień, ciemny pas u góry i wysokie plakaty; g to poziom ulicy */
const galeria = (V, f, L, H, g, o = {}) => { const S = V.S, p = o.p ?? 21, n = floor((L - 8) / p), q0 = (L - (n - 1) * p) / 2; V.face(f, 'kosc', 0, L, -5, H + .7, -.12, S, (s, y) => { const h = y - g; if (y > H - 2.7) return md(s, 3) < S * .99 ? 'aluD' : 'braz'; if (o.w && h > .3 && h < 4.2 && s > 3 && s < L - 3 && md(s, o.w) > 1.2) return h > 3.4 ? 'braz' : md(s, 2.4) < S * .99 ? 'aluD' : 'gl'; return md(s, 3) < S * .99 && md(y, 1.8) > S || md(y, 3.6) < S * .99 ? 'plaster' : true; });
  if (o.p !== 0 && L > 16) for (let i = 0; i < max(1, n); i++) { const m = n > 1 ? q0 + i * p : L / 2; V.face(f, 'braz', m - 3.6, m + 3.6, g + 4.6, H - .8, -.7, S); const w = i % 3; V.face(f, 'fiol', m - 3, m + 3, g + 5.2, H - 1.4, -.7 - S, -.3, (s, y) => { const a = s - m, b = y - g - 7.6; return w == 0 ? hypot(a, b) < 1.9 ? 'fiolL' : true : w == 1 ? md(a + b, 2.6) < .8 ? 'fiolL' : true : abs(a) < 2 && abs(b) < 1.6 && abs(a) + abs(b) < 2.2 ? 'white' : true; }); } };
function posnania() {
  const S = .5, V = new Vol(S, -128, 7, -5, 22, -216, 95), H = 14, M = [[-117.6, -186], [-117.9, -162], [-120, -162], [-120, -153], [-118, -153], [-118.5, -98], [-120.6, -98], [-120.6, -89], [-118.7, -89], [-119.1, -42], [-121.2, -42], [-121.2, -33], [-119.3, -33], [-119.6, 17], [-121.7, 17.8], [-121.9, 26.8], [-119.9, 26.8], [-120.5, 48], [-119.6, 57], [-115.8, 69.6], [-110.7, 77.2], [-98.4, 92], [3.6, -209.5], [-3.8, -200.2], [-10.1, -205.3], [-20.7, -193.8], [-29.3, -186]];
  bryla(V, 'conB', M, -5, H); boki(M, (f, L, i) => { if (i == 21 || i > 25 || L < 1.5) return; const g = i > 20 ? -.6 : i > 6 ? 1.6 : .4; galeria(V, f, L, H, g, { w: i > 20 || i > 14 ? 7 : 11, p: i > 20 ? 0 : 23 }); });
  // wielka szklana hala wejściowa o zaokrąglonych narożach
  const a = -117.6, b = -25, c = -191, d = -138, R = 13, T = 19.2, sd = (u, v) => { const x = max(a + R - u, u - b + R, 0), z = max(c + R - v, 0), q = u < a || u > b || v < c || v > d ? 1 : 0; return x && z ? R - hypot(x, z) : q ? -1 : min(u - a, b - u, v - c); }, sp = (u, v) => { const x = u < a + R ? u - a - R : u > b - R ? u - b + R : 0, z = v < c + R ? v - c - R : 0; const Q = PI / 2 * R; return x && z ? (x < 0 ? -Q + Q * atan2(-z, -x) / (PI / 2) : (b - a - 2 * R) + Q * (1 - atan2(-z, x) / (PI / 2))) : z ? u - a - R : x < 0 ? -Q - (v - c - R) : b - a - 2 * R + Q + (v - c - R); };
  V.fn('conB', a, b, -5, T, c, d, (u, y, v) => { const q = sd(u, v); if (q < 0) return false; if (q > S * 1.1) return true; const s = sp(u, v), h = y; if (h > 15.2) return h < 17 ? 'lit' : 'braz'; if (h < -.2) return 'stoneD';
    const k = md(s, 11.6) - 5.8, r = h < 6.4 ? 0 : (h - 6.4) * .62; if (abs(abs(k) - r) < .45 && h < 15) return 'aluW'; return md(s, 2.9) < S * .99 || md(h, 2.5) < S * .99 ? 'aluD' : 'glL'; });
  V.fn('braz', a - 1, b + 1, T - 1.2, T + .5, c - 1, d + 1, (u, y, v) => { const x = max(a + R - u, u - b + R, 0), z = max(c + R - v, 0); return x && z ? hypot(x, z) < R + 1 : true; }); V.fn('conD', a + 1, b - 1, T - .4, T + .6, c + 1, d - .4, (u, y, v) => sd(u, v) > 1.4 ? null : false); V.fn('conD', a + 1, b - 1, T - 1, T - .4, c + 1, d - .4, (u, y, v) => sd(u, v) > 1.4);
  // wejście główne z daszkiem, napis bez nazwy firmowej: świetlna rama
  V.box('aluD', -85, -62, 4.6, 5.4, -199, -190); V.box('lit', -84, -63, 4.4, 4.6 + S * .2, -198, -191); for (const u of [-84.4, -73.5, -62.6]) V.box('aluW', u - .3, u + .3, -5, 4.8, -198.6, -198); for (const u of [-78.8, -68.2]) { V.gon('gl', u, -193.4, 2.2, 0, -5, 3.6); V.gon('aluD', u, -193.4, 2.4, 0, 3.6, 4.4); }
  // boczne wejście od zachodu: szklana wieża
  V.box('gl', -124, -110, -5, 17, -29, -5); V.skin(-124, -110, -29, -5, .9, 17, (s, y) => md(s, 2.4) < S * .99 || md(y, 3) < S * .99 ? 'aluD' : 'glL'); V.box('braz', -124.6, -109.4, 16.4, 17.6, -29.6, -4.4).box('braz', -127.4, -123, 5.4, 6.2, -26, -8).box('lit', -124.5, -123.9, 12.8, 15.2, -24, -10);
  // dach: attyka, świetliki pasażu i centrale
  bryla(V, 'conD', M.map(([u, v]) => [u * .985 - .6, v * .985 + (v < -100 ? 1 : 0)]), H - .7, H); for (let v = -130; v < 60; v += 15) V.fn('glL', -98, -90, H, H + 3, v, v + 11, (u, y) => abs(u + 94) < 4 - (y - H) * 1.1); for (let i = 0; i < 9; i++) V.box('stal', -78 + md(i * 17, 26), -72 + md(i * 17, 26), H, H + 2.6, -128 + i * 14, -122 + i * 14);
  return V.finish(4.8);
}
function posnaniaB() {
  const S = .6, V = new Vol(S, -134, 222, -5, 20.4, -167, 143), H = 14, M = [[-15.3, 133.9], [-12.6, 132], [49.9, 135.5], [79.4, 134], [90.1, 134.4], [114.5, 133.9], [114.6, 137.4], [123.6, 137.2], [123.5, 133.5], [201, 131.9], [203.1, 117.6], [202.1, 77], [205.1, 76.8], [205, 69.8], [202, 69.9], [200.4, -5.5], [159.6, -5.5], [152, -5.5], [79.6, -4], [56.1, -2.5], [55.4, -26.9], [51.6, -27.2], [51.4, -35.5], [55.1, -35.9], [52.1, -154.6], [41.3, -154.3], [12.1, -150], [3.3, -149.4], [-36.1, -148.5], [-36.3, -155.8], [-46.7, -155.5], [-46.5, -148.1], [-91.5, -147], [-92.1, -163], [-133.1, -161.9]];
  bryla(V, 'conB', M, -5, H); boki(M, (f, L, i) => { if (i == M.length - 1 || L < 2) return; const pd = i < 9; galeria(V, f, L, H, pd ? 1.4 : i > 22 ? -.4 : .4, { w: pd ? 8 : i == 23 ? 9 : 0, p: i == 15 || i == 16 || i == 17 ? 30 : 24 }); });
  // okrągłe rampy na dachowy parking
  for (const [u, v] of [[209, 7.8], [209.4, 129.4]]) { V.gon('con', u, v, 10.6, 0, -5, H + 1); V.fn('con', u - 11, u + 11, -1, H + 1.4, v - 11, v + 11, (x, y, z) => { const r = hypot(x - u, z - v); if (r > 10.7 || r < 9.6) return false; const k = md(y - atan2(z - v, x - u) / (2 * PI) * 4.2, 4.2); return k > 1.5 ? 'dark' : k > 1.2 ? 'aluD' : 'conB'; }); V.gon('kosc', u, v, 3.2, 0, H, H + 4.6).gon('braz', u, v, 3.5, 0, H + 4.6, H + 5.4); }
  // szklane wejścia z daszkiem
  for (const [x0, x1, z0, z1, n] of [[74, 95, 126, 138.6, 'S'], [44, 59.4, -42, -20, 'E']]) { V.box('gl', x0, x1, -5, 17, z0, z1); V.skin(x0, x1, z0, z1, .9, 17, (s, y) => md(s, 2.4) < S * .99 || md(y, 3) < S * .99 ? 'aluD' : 'glL'); V.box('braz', x0 - .6, x1 + .6, 16.4, 17.6, z0 - .6, z1 + .6); n == 'S' ? V.box('braz', x0 + 3, x1 - 3, 5.4, 6.2, z1, z1 + 4).box('lit', x0 + 5, x1 - 5, 12.8, 15.2, z1 - .1, z1 + S) : V.box('braz', x1, x1 + 4, 5.4, 6.2, z0 + 3, z1 - 3).box('lit', x1 - .1, x1 + S, 12.8, 15.2, z0 + 5, z1 - 5); }
  // rampy dostaw od wschodu
  for (let u = 92; u < 190; u += 9) { V.face(F('N', -5.5), 'dark', u, u + 5, 0, 4.4, -.2, .8, (s, y) => y > 3.9 ? 'yelD' : md(y, 1.2) < S * .99 ? 'aluD' : 'stal'); }
  // dach: attyka, parking z pasami i autami, świetliki
  bryla(V, 'conD', M.map(([u, v]) => [u > 100 ? u - 1.4 : u + (u < 0 ? 1.4 : -1.4), v > 0 ? v - 1.4 : v + 1.4]), H - .6, H); const C = ['redS', 'aluW', 'black', 'neonB', 'yelD', 'stal', 'white'].map(c => c == 'neonB' ? 'seat' : c); let k = 0; for (const z of [14, 30, 46, 62, 78, 94, 110]) for (let u = 70; u < 192; u += 3) { V.box('white', u, u + S * .7, H - S, H, z, z + 5); if (md(k++ * 37, 11) < 5) { const c = C[md(k * 13, 7)]; V.box(c, u + 1, u + 2.6, H + .3, H + 1, z + .3, z + 4.7).box('gl', u + 1, u + 2.6, H + .9, H + 1.6, z + 1.2, z + 3.6); } }
  for (let i = 0; i < 9; i++) { const u = -60 + i * 12; V.fn('glL', u, u + 9, H, H + 3.6, 20, 30, (x, y, z) => abs(z - 25) < 5 - (y - H) * 1.1); } for (let i = 0; i < 9; i++) V.fn('glL', -8, 2, H, H + 3.6, -130 + i * 15, -119 + i * 15, (x, y) => abs(x + 3) < 5 - (y - H) * 1.1); for (let i = 0; i < 16; i++) { const u = -60 + md(i * 41, 100), v = -120 + md(i * 67, 125); if (abs(u + 3) > 12) V.box(i % 3 ? 'stal' : 'pan2', u, u + 7, H, H + 2.4 + i % 2, v, v + 5); }
  return V.finish(4.8);
}
/* plac przed galerią: srebrna figura, fontanna i świetlne maszty */
function placPosnanii() {
  const S = .3, V = new Vol(S, -96, -36, -3, 13, -254, -204); V.gon('stone', -69.8, -246.3, 3.6, 0, -3, .5); const c = 'aluW', u = -69.8, v = -246.3; for (const s of [-1, 1]) V.bar(c, [u + s * .8, .5, v], [u + s * .6, 4, v], .55).bar(c, [u + s * 1.2, 7, v], [u + s * 1.9, 4.2, v + .6], .36); V.lathe(c, u, v, 0, [[3.4, 1.7], [4.6, 1.5], [6, .95], [7.2, 1.3], [7.7, .5]]).gon(c, u, v, .4, 0, 7.6, 8.2).lathe(c, u, v, 0, [[8, .6], [8.6, .95], [9.6, .85], [10.2, .3]]);
  V.gon('stoneD', -46.3, -214, 7.2, 0, -3, .2).gon('water', -46.3, -214, 6.4, 0, -.4, .2 + S); for (let i = 0; i < 9; i++) { const a = i * PI * 2 / 9; V.gon('snow', -46.3 + cos(a) * 3.6, -214 + sin(a) * 3.6, .22, 0, .2, 1.6 + (i % 3) * .6); } V.gon('snow', -46.3, -214, .35, 0, .2, 3.4);
  for (let i = 0; i < 11; i++) { const x = -94 + i * 5.4, z = -232 + md(i * 7, 9) - (i > 6 ? 6 : 0), h = 6 + md(i * 5, 4); V.box('stal', x, x + .3, -3, .8, z, z + .3).box('lit', x, x + .3, .8, h, z, z + .3); }
  for (let i = 0; i < 5; i++) V.box('wood', -90 + i * 8, -87 + i * 8, .3, .7, -218.6, -217.8).box('stoneD', -89.6 + i * 8, -89 + i * 8, -2, .3, -218.6, -217.8).box('stoneD', -88 + i * 8, -87.4 + i * 8, -2, .3, -218.6, -217.8);
  return V.finish(30);
}

/* ---------- Bałtyk: obrys każdego piętra osobno, tarasy od południa i podcięty dół od ronda ---------- */
function baltyk() {
  const S = .4, V = new Vol(S, -19, 18.6, -3, 69, -40, 41), fh = 3.9, a = [-10.1, 21.3], b = [-3.4, 38.7], c = [16.1, 31.1], n = [-16.3, -38.2], m = [-16.7, -37.7], w = [-11.5, 6.7], e = [9.3, -27.2];
  const g = [a, b, c, [12.6, 1.4], [4.9, -14.3], [-4.5, -33], [-13.9, -13.5], w], O = [g, g, [a, b, c, [12.1, -2.9], [-2.5, -32.3], n, m], [a, b, c, [11.6, -7.3], [-.4, -31.4], n, m], [a, b, c, [11.1, -11.4], [1.7, -30.5], n, m], [a, b, [8.2, 34.2], [15.6, 27], [10.6, -15.8], [3.7, -29.6], n, m], [a, [-4.5, 36], [5.1, 32.2], [15.1, 22.6], [10.2, -19.6], [5.7, -28.8], n, m], [w, [-1.2, 33.7], [14.6, 18.4], [9.7, -23.9], [7.7, -27.9], n, m], [w, [-2.5, 30.3], [14.1, 14], e, n, m], [w, [-3.7, 27], [13.6, 9.8], e, n, m], [w, [-5, 23.8], [13.1, 5.6], e, n, m], [w, [-6.4, 19.9], [12.6, 1.4], e, [-14.4, -37.4], [-16.3, -33.7]], [w, [-7.6, 16.7], [12.1, -2.9], e, [-12.4, -36.5], [-15.8, -29.6]], [w, [-8.9, 13.3], [11.6, -7.3], e, [-10.4, -35.6], [-15.3, -25.5]], [w, [-10.2, 10.2], [11.1, -11.4], e, [-8.4, -34.8], [-14.8, -21.5]], [w, [10.6, -15.8], e, [-6.5, -34], [-14.3, -17.4]], [[-12, 2.6], [10.2, -19.6], e, [-4.5, -33.1], [-13.9, -13.5]]].map(P => P.map(([x, z], i) => { const [p, q] = P[(i + 1) % P.length], L = hypot(p - x, q - z); return [x, z, (p - x) / L, (q - z) / L]; }));
  // odległość od obrysu piętra (dodatnia w środku), miejsce wzdłuż ściany i to, czy ściana patrzy na południe
  const Q = (u, v, f) => { let d = 1e9, s = 0, t = 0; for (const [x, z, p, q] of O[f]) { const r = (u - x) * q - (v - z) * p; if (r < d) { d = r; s = (u - x) * p + (v - z) * q; t = p > .5; } } return [d, s, t]; };
  for (let f = 0; f < 17; f++) { const y = f * fh, last = f == 16; V.col((u, v, put) => { const [q, s, t] = Q(u, v, f); if (q < 0) return; const top = y + (last ? 3.6 : fh); if (q < S * 1.05) { put('lam', top - .8, top); if (md(s, 1.2) < S * .99) put('lam', f ? y : -3, top); if (f && Q(u, v, f - 1)[0] < .4) put('lam', y, y + S); return; } const k = floor(s / 1.2) * 7 + f * 5; put(q < S * 2.2 ? last || t && f > 9 && f < 13 && abs(s - 11 + f % 3 * 1.5) < 3 ? 'aluD' : f < 2 || t || md(k, 9) < 2 ? 'glL' : 'glB' : 'lam', f ? y : -3, top); }); }
  // posadzki i szklane balustrady tarasów
  for (let f = 5; f < 17; f++) V.col((u, v, put) => { const q = Q(u, v, f - 1)[0]; if (q < 0 || Q(u, v, f)[0] >= 0) return; put('pan2', f * fh - S, f * fh); if (q < S * 1.05) put('glL', f * fh, f * fh + 1.1); });
  V.box('aluD', -8, 2, 65.8, 67.8, -26, -12);
  return V.finish(fh);
}
/* ---------- Collegium Altum: czerwone pasy z blachy i maszt nadajnika ---------- */
function altum() {
  const S = .4, V = new Vol(S, -57, 16.6, -3, 104.4, -16, 39), W = [[-15, 12], [-12.7, 14.3], [12.6, 14.4], [14.9, 12.1], [14.9, -12.3], [12.7, -14.5], [-12.6, -14.3], [-15.2, -12.1]], D = [[-43.6, -4.5], [-16.5, 32.2], [13.9, 32.3], [13.5, -13.3], [-32.2, -12.8], [-34.2, -11.3], [-36.3, -14.1], [-40.2, -11.3], [-38.1, -8.6]];
  bryla(V, 'stoneD', [[-56.3, -1.1], [-27, 38], [15.7, 37.6], [15.6, 5.6], [-13.9, -14.6], [-38.6, -14.5]], -3, 1); bryla(V, 'conD', D, -3, 16.4); boki(D, (f, L) => V.face(f, 'altum', 0, L, .8, 17, -.05, S, (s, y) => { const h = y - .8; if (h < 3.4) return md(s, 5) < .8 ? 'conB' : md(s, 1.6) < S * .99 ? 'aluD' : 'gl'; const q = md(h - 3.4, 4.3); return q < 2.2 || y > 15.4 ? md(s, 1.6) < S * .99 ? 'altumD' : true : md(s, 1.6) < S * .99 ? 'aluD' : 'winD'; }));
  // czerwone świetliki nad biblioteką, w dwóch rzędach po obu stronach wieży
  for (const [x, z] of [[-856.4, 415.2], [-861.8, 404.1], [-860.3, 386.1], [-869.4, 388], [-853.2, 381.8], [-843.1, 411.7], [-854.5, 387.5], [-832.3, 420.1], [-829.8, 408.1], [-867.1, 393.4], [-858.9, 380.4], [-844.5, 417.7], [-837.1, 412.9], [-871.8, 382.6], [-835.9, 406.8], [-831.1, 414.1], [-847.9, 404.3], [-850.4, 416.4], [-838.5, 418.8], [-841.9, 405.5], [-849.1, 410.5]]) { const p = x + 834.7, q = z - 388, u = p * .98 + q * .2, v = q * .98 - p * .2; V.fn('altum', u - 2.3, u + 2.3, 16.4, 20.2, v - 2.3, v + 2.3, (a, y, b) => { const d = b - v + 2.3; return y - 16.4 < 3.7 - d * .72 && (d < .5 && abs(a - u) < 1.9 && y > 17 ? 'glL' : true); }); }
  bryla(V, 'winD', W, 16.4, 67.7); boki(W, (f, L) => { V.face(f, 'altum', 0, L, 16.4, 78.6, -.05, S * 1.05, (s, y) => { if (y > 67.7) return y > 77 ? 'altumD' : md(s, 2.4) < .8 ? 'altumD' : true; const q = md(y - 20, 3.42); return q < 1.7 ? md(s, 1.6) < S * .99 ? 'altumD' : true : md(s, 1.6) < S * .99 ? 'aluD' : 'winD'; }); }); bryla(V, 'altumD', W, 67.7, 77.4); boki(W, (f, L) => V.face(f, 'altum', 0, L, 67.7, 78.6, -.05, S * 1.05, (s, y) => y > 77 ? 'altumD' : md(s, 2.4) < .8 ? 'altumD' : true));
  // maszt i anteny
  V.box('stal', -5, 5, 77.4, 81, -5, 5); for (const a of [-1, 1]) for (const b of [-1, 1]) V.bar('redS', [a * 4, 81, b * 4], [a * .8, 92, b * .8], .3); for (let y = 82; y < 92; y += 2.4) { const r = 4 - (y - 81) * .29; for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) V.bar('aluW', [a * r, y, b * r], [c * r, y, d * r], .2); } V.gon('aluW', 0, 0, .7, 0, 91, 97).gon('redS', 0, 0, .5, 0, 97, 101).gon('neonR', 0, 0, .35, 0, 101, 103.4); for (let i = 0; i < 14; i++) { const a = i * PI / 7; V.box('stal', cos(a) * 12 - .2, cos(a) * 12 + .2, 78, 80 + i % 3 * 1.4, sin(a) * 11.6 - .2, sin(a) * 11.6 + .2); }
  return V.finish(3.42);
}
/* ---------- Hala Arena: kopuła jak odwrócony spodek na ukośnych podporach ---------- */
function arena() {
  const S = .6, V = new Vol(S, -55, 55, -3, 37, -55, 55), n = 36, ph = (u, v) => md(atan2(v, u) / (2 * PI) * n, 1);
  V.col((u, v, put) => { const r = hypot(u, v), k = ph(u, v), z = abs(k - .5) * 2; if (r < 49.4) { put(r > 48.8 ? md(k * 4, 1) < .2 ? 'conB' : 'gl' : 'con', -3, 4.2); put('conB', 4.2, 5); if (r > 48.4) put('aluD', 5, 6); }
    if (r < 40) { put('con', 5, 13); if (r > 39.3) { put(md(k * 4, 1) < .16 ? 'aluW' : 'glB', 5, 12.6); put('aluW', 8.6, 9); } }
    const e = 47.2 - z * 2.6; if (r < e) { const t = r / 47, y = 13 + 14 * (1 - t * t) + max(0, r - 30) / 17 * z * 2.6; const m = floor(r / 5.2), w = md(floor(atan2(v, u) / (2 * PI) * n + (m % 2) * .5) + m, 3); put(r > e - .8 ? 'aluW' : w == 0 ? 'membD' : w == 1 ? 'memb' : 'aluW', max(5, y - 1.2), y); } });
  // podpory w kształcie litery V
  for (let i = 0; i < n; i++) { const a = (i + .5) * 2 * PI / n, P = (g, r, y) => [cos(a + g) * r, y, sin(a + g) * r]; for (const g of [-1, 1]) V.bar('con', P(0, 52.6, -1), P(g * .085, 43.6, 14.2), .55); V.bar('conB', P(0, 52.6, -3), P(0, 52.6, .6), .9); }
  for (const a of [PI / 2, -PI / 2, 0, PI]) { const c = cos(a), z = sin(a); V.fn('stone', -55, 55, -3, 5, -55, 55, (u, y, v) => { const q = u * c + v * z, p = abs(v * c - u * z); return p < 7 && q > 40 && q < 54.6 && y < (54.6 - q) * .62; }); V.fn(null, -55, 55, 5, 8.4, -55, 55, (u, y, v) => { const q = u * c + v * z, p = abs(v * c - u * z); return p < 4 && q > 39 && q < 47 ? null : false; }); }
  V.gon('aluD', 0, 0, 5, 12, 26, 28.4).gon('aluW', 0, 0, 5.4, 12, 28.4, 29).gon('aluW', 0, 0, .5, 0, 29, 33).gon('redS', 0, 0, .35, 0, 33, 36);
  return V.finish(5);
}

export const SITES3 = {
  baltyk: { n: 'Bałtyk', f: baltyk, x: -1520, z: 137, y: 36, a: [.9458, .3247], r: 44, skip: [[-1513, 137, 43]], tow: [] },
  altum: { n: 'Collegium Altum', f: altum, x: -834.7, z: 388, y: 27.6, a: [.98, .2], r: 56, skip: [[-848, 400, 32]], tow: [[0, 0, 17, 17]] },
  arena: { n: 'Hala Arena', f: arena, x: -2853, z: 1179, y: 39.2, a: [1, 0], r: 56, skip: [[-2853, 1179, 5]], tow: [] },
  posnania: { n: 'Posnania', f: posnania, x: 1491, z: 1306, y: 18.8, a: [.956, -.2934], r: 230, skip: [[1491, 1306, 30]], tow: [] },
  posnaniaB: { n: 'Posnania', f: posnaniaB, x: 1491, z: 1306, y: 18.8, a: [.918, .3966], r: 230, skip: [], tow: [] },
  placPosnanii: { n: 'Posnania', f: placPosnanii, x: 1491, z: 1306, y: 17.8, a: [.956, -.2934], r: 250, skip: [], tow: [] },
  chlebak: { n: 'Dworzec Poznań Główny', f: chlebak, x: -1430, z: 800, y: 28.6, a: [.978, .2085], r: 200, skip: [], tow: [] },
};
export const NODECK3 = [], NOFENCE3 = [], NOTREE3 = [];
