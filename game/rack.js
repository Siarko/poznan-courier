import * as THREE from 'three';
import { voxGeo, voxMaterial } from './city/voxel.js';

/* Rocket drawers behind the seats. Car coordinates: x to the left side, y up, z forward; metres. */
const SHUT = .5, OPEN = 1.35, Y0 = .2, Z0 = -.55, PITCH = .17, OPEN_TIME = .2, SHUT_TIME = .4, STAY = 2.5, FLYING = 40;

export function createRack({ g, imesh, VM, S, CFG, snd }) {
  const { V, M4, Batch, CYL, car } = g, SIDES = [1, -1], COLS = CFG.rockets / 2, W = COLS * PITCH + .06;
  const DK = '#23262a', ST = '#8d959b', RED = '#c93f1c';
  const add = (batch, size, m, parent) => { const o = new THREE.Mesh(voxGeo(batch.build(), size), m); o.castShadow = o.receiveShadow = true; o.visible = false; parent.add(o); return o; };

  const metal = voxMaterial({ roughness: .45, metalness: .35 });
  const trays = SIDES.map(s => {
    const b = new Batch(); b.box(0, -.12, 0, W, .03, .96, DK).box(0, -.12, -.46, W, .2, .04, ST);
    for (let i = 0; i <= COLS; i++) b.box((i - COLS / 2) * PITCH, -.1, 0, .03, .07, .9, ST);
    for (const z of [-.3, .3]) b.box(-s * (W / 2 + .15), -.1, z, .3, .05, .06, ST);
    b.box(s * (W / 2 + .03), -.13, 0, .06, .26, 1, RED);
    const o = add(b, .04, metal, car); o.position.set(s * SHUT, Y0, Z0); return o;
  });
  const holes = SIDES.map(s => { const o = new THREE.Mesh(new THREE.BoxGeometry(.02, .26, 1), new THREE.MeshBasicMaterial({ color: 0x08080a })); o.position.set(s * .945, Y0, Z0); o.visible = false; car.add(o); return o; });

  const rb = new Batch().geom(CYL, M4(0, 0, -.05, Math.PI / 2, 0, 0, .06, .9, .06), '#f2efe8').geom(new THREE.ConeGeometry(.06, .2, 8), M4(0, 0, .48, Math.PI / 2), '#d8402a').geom(CYL, M4(0, 0, .28, Math.PI / 2, 0, 0, .066, .06, .066), DK);
  rb.box(0, -.1, -.4, .03, .2, .18, DK).box(0, -.015, -.4, .2, .03, .18, DK);
  const rockets = imesh(voxGeo(rb.build(), .035), VM, CFG.rockets + FLYING); rockets.castShadow = true;

  const M = new THREE.Matrix4(), size = V(), pos = V(), grown = new Array(CFG.rockets).fill(1); let open = 0, stay = 0, n = 0;
  const ease = t => t * t * (3 - 2 * t), trayX = () => SHUT + (OPEN - SHUT) * ease(open);
  /* even slots left, odd right, so consecutive shots alternate; the outermost column goes first */
  const slotAt = (i, out) => { const s = SIDES[i % 2]; return out.set(s * (trayX() + ((i >> 1) - (COLS - 1) / 2) * PITCH), Y0 + .01, Z0); };
  const put = (p, q, k) => { if (n < CFG.rockets + FLYING) rockets.setMatrixAt(n++, M.compose(p, q, size.setScalar(k))); };

  return {
    put, scale: t => 1 + 1.2 * Math.min(1, t * 2),
    commit() { rockets.count = n; rockets.instanceMatrix.needsUpdate = true; n = 0; },
    take() { const i = Math.max(0, Math.floor(S.rockets) - 1); grown[i] = 0; return slotAt(i, V()); },
    /* true when the drawers are fully out */
    update(dt, wanted) {
      const on = S.mode != 'courier' && !S.dead; if (wanted) stay = STAY; else stay -= dt; if (!on) stay = 0;
      const was = open; open = stay > 0 ? Math.min(1, open + dt / OPEN_TIME) : Math.max(0, open - dt / SHUT_TIME);
      if (was == 0 && open > 0) snd().noise(1500, 3, .3, .16, 'bandpass', 500); if (was > 0 && open == 0) snd().noise(500, 2, .3, .1, 'bandpass', 180);
      const vis = open > 0; trays.forEach((o, i) => { o.visible = holes[i].visible = vis; o.position.x = SIDES[i] * trayX(); });
      for (let i = 0; i < CFG.rockets; i++) { grown[i] = i < Math.floor(S.rockets) ? Math.min(1, grown[i] + dt * 4) : 0; if (vis && grown[i] > 0) put(slotAt(i, pos).applyQuaternion(g.st.q).add(g.st.p), g.st.q, grown[i]); }
      return open == 1;
    },
  };
}
