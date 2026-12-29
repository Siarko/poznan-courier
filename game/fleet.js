const GLASS = '#1d2329', TRIM = '#2a2c30', PAINTED = '#ffffff', LAMP = '#fff6d8', TAIL = '#c5221a', BLINKER = '#ffb52e', CARGO = '#dedbd2', STEEL = '#8a9094';
const COLOURS = {
  car: ['#d8d4cc', '#a5362c', '#2f5a84', '#e0b13c', '#3c3a40', '#f1ede6', '#5f7a56', '#8a9299', '#1f2a3a', '#b9b2a4', '#7a2e3a'],
  work: ['#f1ede6', '#f1ede6', '#f1ede6', '#d8d4cc', '#8a9299', '#2f5a84', '#e0b13c', '#a5362c'],
  dark: ['#f1ede6', '#8a9299', '#3c3a40', '#1f2a3a', '#2b3f38'],
};

/* share: relative frequency on roads of class 0 (expressway), 1 (main), 2 (secondary), 3 (residential).
   pace multiplies the driving speed, crush is the collision speed in m/s that wrecks the vehicle, shots the hits it survives.
   far: the kind whose model, stretched to size, stands in for this one from a distance. */
export const FLEET = {
  city:      { share: [4, 8, 9, 11],      length: 3.6, width: 1.65, height: 1.5, far: 'hatch' },
  hatch:     { share: [18, 20, 21, 22],   length: 4.1, width: 1.8, height: 1.5 },
  sedan:     { share: [15, 14, 13, 12],   length: 4.7, width: 1.8, height: 1.45 },
  estate:    { share: [15, 13, 12, 12],   length: 4.7, width: 1.8, height: 1.5 },
  suv:       { share: [21, 20, 19, 19],   length: 4.6, width: 1.9, height: 1.7, far: 'estate' },
  taxi:      { share: [2, 4, 4, 2.5],     length: 4.7, width: 1.8, height: 1.65, far: 'sedan' },
  pickup:    { share: [1.2, 1, 1, 1],     length: 5.3, width: 1.9, height: 1.8, colours: 'work' },
  minivan:   { share: [5, 6, 7, 7],       length: 4.5, width: 1.85, height: 1.85, colours: 'work' },
  minibus:   { share: [3, 2.5, 2.5, 2],   length: 5.2, width: 2, height: 2.05, colours: 'dark', far: 'van' },
  van:       { share: [7, 5, 5, 4.5],     length: 5.9, width: 2.1, height: 2.6, colours: 'work', pace: .95 },
  motorbike: { share: [1, 1.5, 1.5, 1.5], length: 2.1, width: .8, height: 1.7, pace: 1.05, crush: 6, shots: 2 },
  boxtruck:  { share: [2.6, 1.8, 1.6, .6],  length: 7.4, width: 2.4, height: 3.3, colours: 'work', pace: .88, crush: 12, shots: 10 },
  tipper:    { share: [1.2, .7, .6, .15],   length: 7.8, width: 2.5, height: 3, colours: 'work', pace: .82, crush: 13, shots: 12 },
  garbage:   { share: [.3, .4, .5, .5],   length: 8.6, width: 2.5, height: 3.3, pace: .75, crush: 13, shots: 12 },
  coach:     { share: [1.2, .6, .4, 0],   length: 12, width: 2.5, height: 3.4, colours: 'dark', pace: .9, crush: 13, shots: 12 },
};
export const KINDS = Object.keys(FLEET);
export const paletteOf = kind => COLOURS[FLEET[kind].colours || 'car'];

export function pickKind(road, share = kind => FLEET[kind].share[road]) {
  let total = 0; for (const k of KINDS) total += share(k);
  let r = Math.random() * total; for (const k of KINDS) if ((r -= share(k)) < 0) return k;
  return KINDS[0];
}

/* Metres, front towards +z, wheels on y = 0. Pure white takes the paint colour; lamp colours glow at night. */
export function buildVehicle(kind, { Batch, M4, CYL }) {
  const { min } = Math, b = new Batch(), { length: L, width: W, height: H } = FLEET[kind], front = L / 2, rear = -L / 2;
  const box = (y0, y1, z0, z1, w, colour, x = 0) => b.box(x, y0, (z0 + z1) / 2, w, y1 - y0, z1 - z0, colour), pair = (x, f) => { f(x); f(-x); };
  const wheels = (zs, r = .34, thick = .26) => { for (const z of zs) pair(W / 2 - .06, x => { b.geom(CYL, M4(x, r, z, 0, 0, Math.PI / 2, r, thick, r), '#17181a'); b.geom(CYL, M4(x + Math.sign(x) * .1, r, z, 0, 0, Math.PI / 2, r * .45, thick, r * .45), STEEL); }); };
  const lamps = (y, tailY = y, size = .34) => pair(W / 2 - size / 2 - .06, x => { box(y, y + .18, front, front + .1, size, LAMP, x); box(tailY, tailY + .2, rear - .1, rear, size, TAIL, x); });
  const floor = (y = .28) => box(y, y + .16, rear - .06, front + .06, W + .04, TRIM);

  /* belt: bottom of the windows; cabin: rear and front end at the belt; slope: how far each end leans in up to the roof */
  const passenger = ({ roof = H, belt = .92, bonnet = belt - .1, boot = belt, cabin: [c0, c1], slope: [s0, s1], posts = [], tyre = .34, axle = [-L * .3, L * .31] }) => {
    const top = roof - .13, step = .14, layers = Math.round((top - belt) / step); floor(); box(.34, belt, c0, c1, W, PAINTED); box(.34, bonnet, c1, front, W, PAINTED); if (c0 > rear + .05) box(.34, boot, rear, c0, W, PAINTED);
    for (let i = 0; i < layers; i++) { const t = i / layers, y = belt + (top - belt) * t; box(y, y + (top - belt) / layers, c0 + s0 * t, c1 - s1 * t, W - .22, GLASS); }
    for (const z of posts) box(belt, top, z - .06, z + .06, W - .2, PAINTED);
    box(top, roof, c0 + s0, c1 - s1, W - .26, PAINTED); box(.42, .56, front, front + .08, W * .5, TRIM); lamps(bonnet - .28, belt - .28); wheels(axle, tyre);
    pair(W / 2 + .06, x => box(belt, belt + .16, c1 - .35, c1 - .2, .14, TRIM, x));
  };
  /* glass: list of side window spans; a van without any is a plain cargo van */
  const boxy = ({ belt = 1.05, nose = .8, slope = .55, glass, tyre = .34 }) => {
    const c1 = front - nose, top = H - .14; floor(); box(.34, top, rear, c1 - slope, W, PAINTED); box(.34, belt, c1 - slope, c1, W, PAINTED); box(.34, belt - .12, c1, front, W, PAINTED);
    for (let i = 0; i < 6; i++) { const y = belt + (top - belt) * i / 6; box(y, y + (top - belt) / 6, c1 - slope - .3, c1 - slope * i / 6, W - .14, GLASS); }
    box(top, H, rear, c1 - slope, W - .14, PAINTED); for (const [z0, z1] of glass) box(belt, min(top - .15, belt + .72), z0, z1, W + .04, GLASS); box(.42, .62, front, front + .08, W * .6, TRIM); lamps(belt - .4, belt - .1, .28); wheels([-L * .3, L * .32], tyre); pair(W / 2 + .08, x => box(belt, belt + .3, c1 - .5, c1 - .36, .16, TRIM, x));
  };
  const lorry = ({ cab, axles, beacon }) => {
    const c0 = front - cab, top = min(H, 2.75); box(.5, .8, rear, front, W * .5, TRIM); box(.45, 1.45, c0, front, W - .1, PAINTED); box(1.45, 2.25, c0, front - .1, W - .2, GLASS); box(1.45, 2.25, c0, c0 + .4, W - .1, PAINTED); box(2.25, top, c0, front - .2, W - .1, PAINTED);
    box(.4, .65, front, front + .1, W - .1, TRIM); lamps(.75, .7); pair(W / 2 + .08, x => box(1.5, 2.1, front - .35, front - .2, .2, TRIM, x)); if (beacon) pair(.6, x => box(top, top + .2, front - 1.2, front - .9, .3, BLINKER, x)); wheels(axles, .48, .34); return c0;
  };

  ({
    city: () => passenger({ belt: .95, bonnet: .88, cabin: [rear, .95], slope: [.2, .6], posts: [-.35] }),
    hatch: () => passenger({ cabin: [rear + .05, .85], slope: [.45, .75], posts: [-.4] }),
    sedan: () => passenger({ belt: .88, cabin: [-1.75, .95], slope: [.75, .8], posts: [-.3] }),
    estate: () => passenger({ belt: .9, cabin: [rear + .05, .95], slope: [.3, .8], posts: [-.3, -1.35] }),
    suv: () => { passenger({ belt: 1.08, bonnet: 1.02, cabin: [rear + .05, .9], slope: [.3, .65], posts: [-.35, -1.35], tyre: .4 }); pair(W / 2 - .02, x => box(.34, .5, rear, front, .1, TRIM, x)); },
    taxi: () => { passenger({ roof: 1.45, belt: .88, cabin: [-1.75, .95], slope: [.75, .8], posts: [-.3] }); box(1.45, H, -.5, -.22, .7, BLINKER); },
    pickup: () => { passenger({ belt: 1.08, bonnet: 1.02, boot: 1.08, cabin: [-.95, 1.05], slope: [.1, .6], posts: [.05], tyre: .42 }); box(1.02, 1.12, rear + .15, -1.1, W - .36, TRIM); },
    minivan: () => boxy({ nose: .75, slope: .5, glass: [[.15, .85]] }),
    minibus: () => boxy({ belt: 1.1, nose: .65, slope: .6, glass: [[-2.35, -1.45], [-1.25, -.2], [0, 1.1]] }),
    van: () => boxy({ belt: 1.2, nose: .75, slope: .7, glass: [[.5, 1.4]], tyre: .38 }),
    motorbike: () => {
      for (const z of [-.7, .7]) b.geom(CYL, M4(0, .32, z, 0, 0, Math.PI / 2, .32, .16, .32), '#17181a'); box(.35, .7, -.45, .45, .3, TRIM); box(.7, .95, -.1, .5, .36, PAINTED); box(.72, .86, -.85, -.1, .3, '#33302c'); box(.6, 1.05, .5, .72, .2, PAINTED); box(1.02, 1.1, .35, .47, .76, TRIM);
      box(.86, .98, -.45, .1, .5, '#30343c'); box(.9, 1.4, -.42, -.1, .5, '#3a4656'); box(1.15, 1.3, -.1, .36, .62, '#3a4656'); box(1.42, H, -.38, -.06, .32, PAINTED); box(1.48, 1.6, -.08, .02, .24, GLASS); box(.8, .96, .72, .84, .2, LAMP); box(.75, .87, -.95, -.85, .2, TAIL);
    },
    boxtruck: () => { const c0 = lorry({ cab: 1.8, axles: [-L * .27, L * .33] }); box(.85, H, rear, c0 - .15, W, CARGO); box(.8, .95, rear - .04, c0 - .15, W + .06, STEEL); box(1.05, H - .2, rear - .06, rear, W - .3, '#b9b6ae'); },
    tipper: () => { const c0 = lorry({ cab: 1.9, axles: [-L * .33, -L * .17, L * .33], beacon: 1 }) - .15, z = (rear + c0) / 2; box(.85, 1.05, rear, c0, W, STEEL); pair(W / 2 - .1, x => box(1.05, 2.1, rear, c0, .2, '#c77a2a', x)); box(1.05, 2.1, rear, rear + .2, W, '#c77a2a'); box(1.05, 2.5, c0 - .2, c0, W, '#c77a2a'); box(1.05, 1.8, rear + .2, c0 - .2, W - .4, '#8f7a58'); box(1.8, 2.2, z - 1, z + 1, W - 1, '#8f7a58'); },
    garbage: () => { const c0 = lorry({ cab: 1.9, axles: [-L * .3, -L * .14, L * .34], beacon: 1 }) - .15; box(.85, H, rear + 1.4, c0, W, '#e8a33a'); box(.85, 1.1, rear + 1.4, c0, W + .06, '#3f7a3a'); box(.7, 2.9, rear + .2, rear + 1.4, W, '#3f7a3a'); box(1, 2, rear - .04, rear + .5, W - .5, TRIM); },
    coach: () => {
      box(.35, 1.45, rear, front, W, PAINTED); box(1.45, 2.65, rear + .1, front, W - .06, '#2b3a46'); for (let z = rear + 1.9; z < front - 1; z += 1.8) box(1.45, 2.65, z - .08, z + .08, W, PAINTED); box(1.45, 2.65, rear, rear + .5, W, PAINTED); box(2.65, 3.1, rear, front - .1, W, PAINTED); box(3.1, H, -2.5, 1.5, 1.6, STEEL); box(.3, .5, rear, front, W + .06, TRIM);
      box(2.7, 2.95, front - .1, front, 1.4, BLINKER); lamps(.65, .9); wheels([-L * .29, -L * .18, L * .32], .48, .3); pair(W / 2 + .1, x => box(2, 2.7, front - .1, front + .2, .18, TRIM, x));
    },
  })[kind](); return b.build();
}
