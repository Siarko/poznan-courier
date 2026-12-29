/* Underground garages: plan, floor heights and changes to the map data. Used by the page and by the tile worker, so no three.js here.
   Everything is in metres. A plan has its own axes: u runs from the gate into the garage, v to the right, heights start at `y`, the floor of the main hall. */
const { min, max, abs, hypot, atan2, round, floor } = Math, R = 9000, T = 500;

const WALL = '#e8e6df', BLOCK = '#d9d7cf', DARK = '#232528', FLOOR = '#8b8e8e', CEIL = '#c9c8c2', DOOR = '#8b9399', STEEL = '#b6bcc0', YELLOW = '#f0c21c', RED = '#b3261e', ORANGE = '#e8701f', WHITE = '#f4f3ee', GREEN = '#1f8a4c', TUBE = [3.4, 3.5, 3.3];
export const THICK = .4;

/* A plan collects:
   zones  [u0, u1, v0, v1, floor at v0, floor at v1, ceiling, thickness of the roof]; where zones overlap the first one wins
   blocks [u0, u1, v0, v1, bottom, top, colour, solid]
   paint  [u0, u1, v0, v1, height, colour] flat marks on the floor
   lamps  [u, v, height], cars [u, v, direction along v, height], signs [text, u, v, height, pixel, colour, way it faces] */
function plan() {
  const p = { zones: [], blocks: [], paint: [], lamps: [], cars: [], signs: [], bays: 0 };
  const box = (u0, u1, v0, v1, y0, y1, color, solid = true) => p.blocks.push([min(u0, u1), max(u0, u1), min(v0, v1), max(v0, v1), y0, y1, color, solid]);
  const deco = (...a) => box(...a, false), paint = (u0, u1, v0, v1, y, color) => p.paint.push([min(u0, u1), max(u0, u1), min(v0, v1), max(v0, v1), y, color]);
  const kit = {
    p, box, deco, paint,
    zone: (...a) => p.zones.push(a),
    pillar(u, v, y, top, striped) {
      const h = .22; box(u - h, u + h, v - h, v + h, y, top, WALL); deco(u - h - .02, u + h + .02, v - h - .02, v + h + .02, y, y + .5, DARK);
      if (striped) for (let i = 0; i < 5; i++) deco(u - h - .03, u + h + .03, v - h - .03, v + h + .03, y + .5 + i * .2, y + .7 + i * .2, i % 2 ? DARK : YELLOW);
    },
    /* a row of parking spaces between a and b; v0 = side of the aisle, v1 = side of the wall */
    bays(a, b, v0, v1, y, first, taken) {
      const n = floor((b - a) / 2.45), w = (b - a) / n; for (let i = 0; i <= n; i++) paint(a + i * w - .05, a + i * w + .05, v0, v1, y, WHITE);
      for (let i = 0; i < n; i++) { const u = a + (i + .5) * w, q = first + i; p.signs.push([String(q), u, v0 + (v1 > v0 ? .55 : -.55), y, .11, WHITE, v1 > v0 ? 'floor+' : 'floor-']); if (taken(q)) p.cars.push([u, v0 + (v1 - v0) * .53, (q * 7 % 3 ? 1 : -1) * (v1 > v0 ? 1 : -1), y]); }
    },
    /* storage lockers with steel doors facing v0 */
    lockers(a, b, v0, v1, y, top, first) {
      box(a, b, v0, v1, y, top, BLOCK); const d = v1 > v0 ? -1 : 1, n = floor((b - a) / 1.7), w = (b - a) / n;
      for (let i = 0; i < n; i++) { const u = a + (i + .5) * w; deco(u - .5, u + .5, v0, v0 + d * .06, y, y + 2, DOOR); for (let k = 0; k < 4; k++) deco(u - .44, u + .44, v0 + d * .06, v0 + d * .09, y + .2 + k * .46, y + .4 + k * .46, '#79828a'); deco(u + .34, u + .42, v0 + d * .06, v0 + d * .12, y + .95, y + 1.1, DARK); p.signs.push([String(first + i), u, v0 + d * .02, y + 2.12, .05, DARK, d > 0 ? 'v+' : 'v-']); }
    },
    /* staircase with a door towards the aisle at v0 */
    stairs(a, b, v0, v1, y, top, name) {
      box(a, b, v0, v1, y, top, WALL); const d = v1 > v0 ? -1 : 1, m = (a + b) / 2; deco(m - .5, m + .5, v0, v0 + d * .06, y, y + 2.05, '#6d757b'); deco(m + .3, m + .4, v0 + d * .06, v0 + d * .12, y + 1, y + 1.1, STEEL);
      deco(m - .3, m + .3, v0, v0 + d * .1, y + 2.2, y + 2.42, GREEN); p.signs.push([name, m - 1.4, v0 + d * .02, y + 1.5, .11, '#5a6066', d > 0 ? 'v+' : 'v-']);
      deco(b - .9, b - .3, v0, v0 + d * .2, y + .7, y + 1.5, RED); deco(b - .7, b - .5, v0 + d * .2, v0 + d * .22, y + 1, y + 1.2, WHITE); deco(a + .3, a + .75, v0, v0 + d * .12, y + 1.1, y + 1.7, WHITE);
      for (const e of [a, b]) for (let i = 0; i < 5; i++) deco(e - .06, e + .06, v0 - .06, v0 + .06, y + .1 + i * .2, y + .3 + i * .2, i % 2 ? DARK : YELLOW);
    },
    extinguisher(u, v, y, du = 0, dv = 0) { deco(u - .09, u + .09, v - .09, v + .09, y + .7, y + 1.15, RED); deco(u - .04, u + .04, v - .04, v + .04, y + 1.15, y + 1.25, DARK); deco(u - .15 + du, u + .15 + du, v - .15 + dv, v + .15 + dv, y + 1.6, y + 1.9, RED); },
    /* round mirror with a red rim, looking along v (side = 1 or -1) or u */
    mirror(u, v, y, along, side) { for (const [r, h, d, c] of [[.42, .24, .04, RED], [.24, .42, .04, RED], [.34, .34, .05, RED], [.3, .2, .08, '#cfe0e6'], [.2, .3, .08, '#cfe0e6']]) along == 'v' ? deco(u - r, u + r, v + side * (d > .05 ? .02 : 0), v + side * d, y - h, y + h, c) : deco(u, u + side * d, v - r, v + r, y - h, y + h, c); },
    tubes(a, b, step, v, top) { for (let u = a; u <= b; u += step) { p.lamps.push([u, v, top - .15]); deco(u - .8, u + .8, v - .1, v + .1, top - .1, top, WHITE); deco(u - .75, u + .75, v - .05, v + .05, top - .16, top - .1, TUBE); } },
    tubesAcross(u, a, b, step, top) { for (let v = a; v <= b; v += step) { p.lamps.push([u, v, top - .15]); deco(u - .1, u + .1, v - .8, v + .8, top - .1, top, WHITE); deco(u - .05, u + .05, v - .75, v + .75, top - .16, top - .1, TUBE); } },
    grate(a, b, v, y) { paint(a, b, v - .16, v + .16, y, '#3b3f42'); for (let u = a + .2; u < b; u += .4) paint(u, u + .2, v - .1, v + .1, y + .012, '#17191b'); },
    grateAcross(u, a, b, y) { paint(u - .16, u + .16, a, b, y, '#3b3f42'); for (let v = a + .2; v < b; v += .4) paint(u - .1, u + .1, v, v + .2, y + .012, '#17191b'); },
    /* two rows with an aisle between them, entered through a passage from the first aisle; e = side of the hall */
    rows(e, near, y, top, first, far, taken) {
      const at = v => e * (near + v), a = 29.8, b = 59.8; k2(a, 42.5, 0, first, 'near'); k2(49.5, b, 0, first + 6, 'near'); k2(a, b, 11, far, 'far');
      function k2(u0, u1, v, n, row) { kit.bays(u0, u1, at(v + .1), at(v + 5), y, n, q => taken(q, row)); }
      for (const v of [0, 5.2]) { for (const u of [34.88, 54.65]) kit.pillar(u, at(v), y, top); for (const u of [42.7, 49.3]) kit.pillar(u, at(v), y, top, true); } for (const u of [34.8, 39.8, 49.8, 54.8]) kit.pillar(u, at(10.9), y, top);
      kit.grateAcross(46, min(at(-3), at(8)), max(at(-3), at(8)), y); kit.tubes(32, 58, 6.5, at(8), top); kit.tubes(37, 58, 13, at(2.6), top); kit.tubes(33, 58, 12, at(13.6), top); deco(29.8, 59.8, at(5.6), at(5.72), top - .35, top - .23, STEEL);
    },
  };
  return kit;
}

/* Inflancka 20, blocks 20A-C, D-E and F-G. Drawn from photographs of the ramp, the main hall and the north-western hall;
   the south-eastern hall was not photographed and mirrors the north-western one. The real clearance is about 2.2 m, here it is higher to fit the camera behind the car. */
function inflancka() {
  const k = plan(), { p, box, deco, paint } = k, A = 43.2, B = 48.8, LOW = -.8, HIGH = .7, top = 3, topN = 2.5, topS = 3.5, L = 64;
  k.zone(A, B, -16.5, -9.2, LOW, 0, top, .1); k.zone(A, B, 9.2, 16.8, 0, HIGH, topS, .3); k.zone(0, L, -9, 11.4, 0, 0, top, .5); k.zone(-8, 60, -28, -9.4, LOW, LOW, topN, .6); k.zone(-20, 60, 11.8, 27.8, HIGH, HIGH, topS, .3);
  /* behind the first row of spaces along the aisle there is a second aisle and a second row */
  const P = 29.6, DEEP = 11; k.zone(P, 60, -28 - DEEP, -28, LOW, LOW, topN, .6); k.zone(P, 60, 27.8, 27.8 + DEEP, HIGH, HIGH, topS, .3);
  const t = THICK, taken = m => q => (q * 37 + m) % 11 < 5;

  /* main hall */
  box(-.4, 0, -9, -3, 0, top, WALL); box(-.4, 0, 3.4, 11.4, 0, top, WALL); box(L, L + t, -9.4, 11.8, 0, top, WALL);
  box(0, A, -9.4, -9, LOW, top, WALL); box(B, L, -9.4, -9, LOW, top, WALL); box(A, B, -9.4, -9, 2.45, top, WALL); box(0, A, 11.4, 11.8, 0, topS, WALL); box(B, L, 11.4, 11.8, 0, topS, WALL); box(A, B, 11.4, 11.8, 2.75, topS, WALL);
  for (const u of [3.4, 8.9, 14.4, 19.9, 25.4, 30.9, 36.9, 42.95, 49.05, 54.6]) for (const v of [-3.45, 3.45]) if (v > 0 || u < 34 || u > 42 && u < 50) k.pillar(u, v, 0, top, u > 42 && u < 50 || u < 4);
  k.bays(3.7, 34.2, -3.8, -8.9, 0, 100, taken(0)); k.stairs(34.6, 40.6, -3.8, -9, 0, top, 'D'); k.stairs(51.6, 57.6, -3.8, -9, 0, top, 'E');
  k.bays(3.7, 42.6, 3.8, 9, 0, 74, taken(3)); k.bays(49.4, 56.8, 3.8, 9, 0, 90, q => q == 91); k.lockers(2, A - .4, 9.3, 11.4, 0, top, 50); k.lockers(B + .4, 57, 9.3, 11.4, 0, top, 75);
  k.grate(1, A - .5, 0, 0); k.grate(B + .5, 56, 0, 0); k.tubes(2.5, 62, 4.5, -1.3, top); k.tubes(4.8, 62, 9, 6.2, top); k.tubes(4.8, 32, 9, -6.2, top);
  deco(1, 62, 1.5, 2.1, 2.62, 2.92, STEEL); for (let u = 3; u < 62; u += 3) deco(u, u + .06, 1.46, 2.14, 2.58, 2.96, '#8d959a'); deco(.5, 63, -2.5, -2.38, 2.8, 2.92, ORANGE); deco(.5, 63, -2.9, -2.78, 2.8, 2.92, STEEL); for (const u of [12.4, 29.4, 50.4]) { deco(u, u + .1, -2.5, 9.2, 2.92, 3, ORANGE); deco(u + .3, u + .6, 2.1, 9.2, 2.62, 2.86, STEEL); }
  deco(0, .06, -1, 1, 2.62, 2.86, RED); for (const v of [-1.6, 1.6]) { deco(-.45, -.05, v - .7, v + .7, 3.05, 3.15, STEEL); deco(-.4, -.3, v - .6, v + .6, 2.99, 3.05, TUBE); } k.mirror(42.95, -3.72, 2.1, 'v', -1); k.mirror(49.05, 3.72, 2.1, 'v', 1); k.extinguisher(L - .15, -6.5, 0); k.extinguisher(41.5, -8.85, 0); k.extinguisher(.15, 7, 0);

  /* repair station at the end of the aisle */
  const S = [57.6, 63, -2.7, 2.7]; for (let i = 0; i < 9; i++) { paint(S[0] + i * .6, S[0] + i * .6 + .3, S[2], S[2] + .22, 0, i % 2 ? DARK : ORANGE); paint(S[0] + i * .6, S[0] + i * .6 + .3, S[3] - .22, S[3], 0, i % 2 ? DARK : ORANGE); paint(S[0], S[0] + .22, S[2] + i * .6, S[2] + i * .6 + .3, 0, i % 2 ? DARK : ORANGE); }
  paint(58.4, 62.4, -1, -.75, 0, YELLOW); paint(58.4, 62.4, .75, 1, 0, YELLOW);
  box(58.6, 62.6, 7.6, 8.6, 0, .95, '#7a5a3a'); box(58.6, 62.6, 8.6, 9, 0, 1.9, '#5c6469'); for (let i = 0; i < 6; i++) deco(58.9 + i * .6, 59.25 + i * .6, 8.52, 8.6, 1.15, 1.35 + i % 3 * .15, [ORANGE, STEEL, RED][i % 3]);
  box(62.9, 63.9, 4.2, 5.4, 0, 1.3, RED); for (let i = 0; i < 4; i++) deco(62.84, 62.9, 4.3, 5.3, .15 + i * .3, .35 + i * .3, '#d8d5cc'); box(62.9, 63.9, 5.6, 6.8, 0, 1.9, '#c23a24'); for (let i = 0; i < 5; i++) deco(62.84, 62.9, 5.7, 6.7, .2 + i * .34, .44 + i * .34, '#8f2417');
  for (let i = 0; i < 4; i++) { box(62.8, 63.6, -5.4, -4.6, i * .26, i * .26 + .22, DARK); box(62.8, 63.6, -6.5 + i % 2 * .1, -5.7 + i % 2 * .1, i * .26, i * .26 + .22, '#1b1c1e'); }
  deco(L - .12, L, -2.6, 2.6, 1.75, 2.6, ORANGE); p.signs.push(['SERWIS', L - .14, 0, 1.92, .1, WHITE, 'u-']);

  /* link down to the north-western hall */
  for (const u of [A - t, B]) { box(u, u + t, -16.3, -9.4, LOW, .95, WALL); box(u, u + t, -16.3, -15.8, .95, topN, WALL); box(u, u + t, -13.1, -12.6, .95, topN, WALL); for (let i = 0; i < 6; i++) deco(u - .02, u + t + .02, -16.33, -16.1, LOW + .1 + i * .2, LOW + .3 + i * .2, i % 2 ? DARK : YELLOW); }
  k.tubesAcross(46, -12.8, -12.8, 4, topN); paint(A, B, -17, -16.75, LOW, '#3b3f42');

  /* north-western hall */
  box(-8.4, -8, -28.4, -9, LOW, topN, WALL); box(60, 60.4, -28.4 - DEEP, -9, LOW, topN, WALL); box(-8.4, P - t, -28.4, -28, LOW, topN, WALL); box(P - t, P, -28 - DEEP, -28, LOW, topN, WALL); box(P - t, 60, -28.4 - DEEP, -28 - DEEP, LOW, topN, WALL); box(-8, 0, -9.4, -9, LOW, topN, WALL);
  k.stairs(-1.5, 4.7, -23, -28, LOW, topN, 'A'); k.stairs(10.9, 17, -23, -28, LOW, topN, 'B'); k.stairs(23, 29.2, -23, -28, LOW, topN, 'C');
  k.bays(-7.8, -1.9, -22.9, -27.9, LOW, 40, q => q == 40); k.bays(5.1, 10.5, -22.9, -27.9, LOW, 38, taken(4)); k.bays(17.4, 22.6, -22.9, -27.9, LOW, 25, taken(5)); k.rows(-1, 22.8, LOW, topN, 27, 10, (q, row) => row == 'near' ? q % 2 == 1 : (q * 5 + 3) % 7 < 4);
  k.bays(-7.8, 42.6, -16.4, -11.6, LOW, 45, taken(1)); k.bays(49.4, 59.8, -16.4, -11.6, LOW, 66, taken(7)); k.lockers(-7.8, A - .4, -11.5, -9.4, LOW, topN, 1); k.lockers(B + .4, 59.8, -11.5, -9.4, LOW, topN, 31);
  for (let u = -5.1; u < 42; u += 5.6) k.pillar(u, -16.7, LOW, topN); k.pillar(42.7, -16.7, LOW, topN, true); k.pillar(49.3, -16.7, LOW, topN, true); k.pillar(54.8, -16.7, LOW, topN);
  for (let u = -5.1; u < 42; u += 11.2) deco(u - .15, u + .15, -17.25, -16.95, LOW, topN, STEEL);
  k.grate(-7, 59, -19.7, LOW); k.tubes(-5.5, 58, 4.5, -18.3, topN); k.tubes(-3, 58, 9, -13.8, topN); k.tubes(-5, -5, 9, -25.5, topN); k.tubes(7.8, 21, 12.2, -25.5, topN);
  deco(-7, 59, -21.6, -20.9, 2.05, 2.4, STEEL); for (let u = -6; u < 59; u += 3) deco(u, u + .06, -21.64, -20.86, 2.01, 2.44, '#8d959a'); deco(-7.5, 59.5, -17.5, -17.38, 2.3, 2.42, ORANGE); k.mirror(46, -28 - DEEP, 1.4, 'v', 1); k.extinguisher(59.85, -30.8, LOW); k.extinguisher(-7.85, -19.7, LOW);

  /* link up to the south-eastern hall and the hall itself */
  for (const u of [A - t, B]) { box(u, u + t, 9.3, 16.6, 0, 1.9, WALL); box(u, u + t, 16.1, 16.6, 1.9, topS, WALL); for (let i = 0; i < 6; i++) deco(u - .02, u + t + .02, 16.4, 16.63, HIGH + .1 + i * .2, HIGH + .3 + i * .2, i % 2 ? DARK : YELLOW); }
  k.tubesAcross(46, 14.2, 14.2, 4, topS); paint(A, B, 17, 17.25, HIGH, '#3b3f42');
  box(-20.4, -20, 11.4, 28.2, HIGH, topS, WALL); box(60, 60.4, 11.4, 28.2 + DEEP, HIGH, topS, WALL); box(-20.4, P - t, 27.8, 28.2, HIGH, topS, WALL); box(P - t, P, 27.8, 27.8 + DEEP, HIGH, topS, WALL); box(P - t, 60, 27.8 + DEEP, 28.2 + DEEP, HIGH, topS, WALL); box(-20, 0, 11.4, 11.8, HIGH, topS, WALL);
  k.stairs(-11, -5, 16.8, 11.8, HIGH, topS, 'F'); k.stairs(7, 13, 16.8, 11.8, HIGH, topS, 'G');
  k.bays(-19.8, -11.4, 16.7, 11.9, HIGH, 110, taken(8)); k.bays(-4.6, 6.6, 16.7, 11.9, HIGH, 114, taken(2)); k.bays(13.4, 30, 16.7, 11.9, HIGH, 119, taken(9)); k.bays(-19.8, 29, 22.8, 27.7, HIGH, 130, taken(5)); k.rows(1, 22.6, HIGH, topS, 150, 160, (q, row) => (q * 5 + (row == 'near' ? 1 : 4)) % 9 < 5);
  k.lockers(30.4, A - .4, 15.8, 11.8, HIGH, topS, 90); k.lockers(B + .4, 59.8, 15.8, 11.8, HIGH, topS, 97);
  for (let u = -16; u < 30; u += 5.6) k.pillar(u, 22.6, HIGH, topS); k.pillar(42.7, 17, HIGH, topS, true); k.pillar(49.3, 17, HIGH, topS, true); k.pillar(19, 17, HIGH, topS); k.pillar(24.6, 17, HIGH, topS);
  k.grate(-19, 59, 19.8, HIGH); k.tubes(-17.5, 58, 4.5, 18.4, topS); k.tubes(-15, 28, 9, 25.4, topS); k.tubes(-15.5, -15.5, 9, 14.2, topS); k.tubes(1, 1, 9, 14.2, topS); k.tubes(17, 27, 9, 14.2, topS);
  deco(-19, 59, 20.9, 21.5, 3.05, 3.35, STEEL); deco(-19.5, 59.5, 17.4, 17.52, 3.3, 3.42, ORANGE); k.mirror(46, 27.8 + DEEP, 2.6, 'v', -1); k.extinguisher(59.85, 30.6, HIGH); k.extinguisher(-19.85, 19.8, HIGH);

  return { ...p, id: 'inflancka', name: 'Inflancka 20', x: 2368.75, z: 1820.12, s: .6658, c: -.7461, y: 16.9, ramp: { len: 25, half: 3, rise: 4 }, gate: { half: 2.5, h: 2.5 }, lip: 20.5, station: S, seat: [60.4, 0], reach: 76,
    way: [[60.4, 0], [40, 0], [20, 0], [2, 0], [-8, 0], [-16, 0], [-25, 0], [-27.5, 0]] };
}

export const GARAGES = [inflancka()];
/* called once in every thread, before any tile is read */
export const dropGarages = () => { GARAGES.length = 0; };
export const COLORS = { WALL, FLOOR, CEIL };

/* plan <-> map */
export const toMap = (q, u, v) => [q.x + u * q.s - v * q.c, q.z + u * q.c + v * q.s];
export const toPlan = (q, x, z) => { const dx = x - q.x, dz = z - q.z; return [dx * q.s + dz * q.c, dz * q.s - dx * q.c]; };

/* the slope grows and fades over `soft` metres at both ends, so that the car does not scrape */
export function rampY(q, u) {
  const { len, rise } = q.ramp, soft = 4, flat = .6, d = min(len, max(0, -u)) - flat, run = len - flat, g = rise / (run - soft); if (d <= 0) return 0;
  return d < soft ? g * d * d / (2 * soft) : d > run - soft ? rise - g * (run - d) ** 2 / (2 * soft) : g * (d - soft / 2);
}
const gap = (z, u, v) => max(z[0] - u, u - z[1], z[2] - v, v - z[3]);
export function zoneAt(q, u, v) { let best = null, d = 2; for (const z of q.zones) { const e = gap(z, u, v); if (e <= 0) return z; if (e < d) { d = e; best = z; } } return best; }
export const zoneY = (z, v) => z[4] + (z[5] - z[4]) * min(1, max(0, (v - z[2]) / (z[3] - z[2])));

/* height of the garage floor for something at height y, or null when it is outside or above the garage */
export function floorUnder(x, z, y) {
  for (const q of GARAGES) {
    if (abs(x - q.x) > q.reach || abs(z - q.z) > q.reach) continue; const [u, v] = toPlan(q, x, z), { len, half } = q.ramp;
    if (u < 0 && u > -len && abs(v) < half + 1.4) { const h = q.y + rampY(q, u); if (abs(v) < half || y < min(h + 2.6, q.lip)) return h; }
    if (y > q.y + 4) continue; const k = zoneAt(q, u, v); if (k && y < q.y + k[6] + k[7]) return q.y + zoneY(k, v);
  } return null;
}
/* anything standing over a garage; the ground there is only a thin layer */
export const overGarage = (x, z, room = 0) => GARAGES.some(q => { if (abs(x - q.x) > q.reach + room || abs(z - q.z) > q.reach + room) return false; const [u, v] = toPlan(q, x, z); return abs(v) < q.ramp.half + 1 + room && u < 0 && u > -q.ramp.len - room || q.zones.some(k => gap(k, u, v) < 1 + room); });

/* cuts the ramp out of the map data of a tile and parks cars below */
export function furnish(D) {
  if (D.furnished) return D; D.furnished = true; const ox = D.i * T - R, oz = D.j * T - R;
  for (const q of GARAGES) {
    if (q.x < ox || q.x >= ox + T || q.z < oz || q.z >= oz + T) continue; const inRamp = l => { for (let i = 0; i < l.length; i += 2) { const [u, v] = toPlan(q, l[i] / 10 + ox, l[i + 1] / 10 + oz); if (abs(v) > 4 || u > 1 || u < -q.ramp.len - 3) return false; } return true; };
    D.f = D.f.filter(f => f[0] != 2 || !inRamp(f.slice(2))); /* what is left of the road opens the kerb of the street */
    D.r = D.r.map(r => inRamp(r.slice(4)) ? [4, 66, -1, 0, ...[-q.ramp.len - 4, -q.ramp.len + 6].flatMap(u => toMap(q, u, 0).map((w, i) => round((w - (i ? oz : ox)) * 10)))] : r); D.hole = [q.x - ox, q.z - oz, q.s, q.c, q.ramp.len - .1, q.ramp.half + .15];
    D.d ??= []; const a = atan2(-q.c, q.s); for (const [u, v, way, y] of q.cars) { const [x, z] = toMap(q, u, v), X = round((x - ox) * 10), Z = round((z - oz) * 10); D.c.push([X, Z, round((way > 0 ? a : a - Math.PI) * 100)]); D.d.push(X, Z, round((q.y + y) * 100)); }
  } return D;
}
/* map streets that run down a ramp; the rest of the traffic keeps off them */
export const onRamp = p => GARAGES.some(q => { for (let i = 0; i < p.length; i += 3) { const [u, v] = toPlan(q, p[i], p[i + 2]); if (abs(v) > 4 || u > 3 || u < -q.ramp.len - 4) return false; } return true; });
