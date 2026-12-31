import * as THREE from 'three';
/* A few pedestrians and cyclists around the camera, a trial of the network of the map (map.network) and an example of its use. They do not see each other, cars or lights. */
const { hypot, random, PI, sin, cos, min, max } = Math, pick = l => l[random() * l.length | 0];
const NEAR = 25, FAR = 150, LOST = 260, TRIP = [70, 320], SETTLE = 1.2; // metres from the camera where one appears and where one is taken away; length of a trip in a straight line; seconds in which the step between two trips fades
const SKIN = [0xf0c8a0, 0xe0ac80, 0xc08a5c, 0x8a5a3a], HAIR = [0x2a1c14, 0x5a3a20, 0x9a7440, 0x8c8c8c], TOP = [0xb33a32, 0x2f5d8c, 0xd9a13a, 0x3f7a4a, 0xe6e2d8, 0x6b4a7a, 0x30343c], LEGS = [0x24304a, 0x3a3a3e, 0x6a5a48, 0x1e1e22], BIKE = [0xa82f2a, 0x1f6f8f, 0x2c2c30, 0xd8d8d8], TYRE = 0x18181a;
/* boxes: [width, height, length, x to the left, y, z ahead, colour, how it swings, height it swings from]; metres. Swing: ±1 legs, ±2 arms, 3 wheels */
const WALKER = [[.17, .84, .2, -.1, .42, 0, 'legs', 1, .84], [.17, .84, .2, .1, .42, 0, 'legs', -1, .84], [.44, .58, .26, 0, 1.13, 0, 'top'], [.12, .58, .15, -.28, 1.12, 0, 'top', -2, 1.4], [.12, .58, .15, .28, 1.12, 0, 'top', 2, 1.4], [.25, .25, .25, 0, 1.55, 0, 'skin'], [.28, .1, .28, 0, 1.71, -.01, 'hair'], [.28, .17, .07, 0, 1.6, -.13, 'hair']];
const wheel = z => [0, 1, 2, 3].map(a => [.05, .26, .62, 0, .33, z, TYRE, 3, .33, a * PI / 4]);
const RIDER = [...wheel(-.52), ...wheel(.52), [.05, .07, 1, 0, .58, 0, 'bike'], [.05, .5, .06, 0, .72, -.18, 'bike'], [.05, .6, .06, 0, .72, .46, 'bike'], [.52, .05, .06, 0, 1.04, .42, 'bike'], [.18, .06, .26, 0, .97, -.2, TYRE],
  [.15, .62, .18, -.12, .7, .06, 'legs', 1, 1], [.15, .62, .18, .12, .7, .06, 'legs', -1, 1], [.42, .56, .26, 0, 1.28, -.08, 'top'], [.11, .13, .5, -.25, 1.28, .2, 'top'], [.11, .13, .5, .25, 1.28, .2, 'top'], [.25, .25, .25, 0, 1.7, 0, 'skin'], [.29, .13, .3, 0, 1.86, 0, 'hair']];

export function createWalkers({ scene, network, scale = 1, walkers = 42, riders = 14 }) {
  const all = [...Array(walkers + riders)].map((_, i) => ({ use: i < walkers ? 'walk' : 'bike', parts: i < walkers ? WALKER : RIDER, way: null })), count = all.reduce((n, q) => n + q.parts.length, 0);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: .85 }), count); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh);
  const M = new THREE.Matrix4(), B = new THREE.Matrix4(), color = new THREE.Color(), size = new THREE.Vector3(); let ready = false, begun = false, turn = 0;
  let from = 0; for (const q of all) { q.from = from; from += q.parts.length; const c = { skin: pick(SKIN), hair: pick(HAIR), top: pick(TOP), legs: pick(LEGS), bike: pick(BIKE) }; q.parts.forEach((p, i) => mesh.setColorAt(q.from + i, color.set(c[p[6]] ?? p[6]))); }

  const about = (x, z, a, b) => { const r = a + (b - a) * random(), t = random() * 2 * PI; return [x + cos(t) * r, z + sin(t) * r]; };
  function send(q, x, z, fresh) {
    const o = { use: q.use, reach: 50 }, a = fresh ? network.nearest(...about(x, z, NEAR, FAR), o) : network.nearest(x, z, o), b = a && network.nearest(...about(a.x, a.z, ...TRIP), o), path = b && network.route(a, b, o); if (!path || path.L < 15) return false;
    const old = fresh ? null : [q.way.x, q.way.y, q.way.z]; q.way = network.follow(path, { side: q.use, speed: q.use == 'walk' ? 1.1 + random() * .5 : 3.6 + random() * 1.6 }); q.late = old ? old.map((v, i) => v - [q.way.x, q.way.y, q.way.z][i]) : [0, 0, 0]; q.wait = SETTLE; if (fresh) { q.phase = random() * 6; q.dx = q.way.dx; q.dz = q.way.dz; } return true;
  }
  function place(q, dt) {
    const w = q.way, s = min(1, dt * 6), t = max(0, q.wait) / SETTLE; q.dx += (w.dx - q.dx) * s; q.dz += (w.dz - q.dz) * s; const l = hypot(q.dx, q.dz) || 1, dx = q.dx / l, dz = q.dz / l, K = scale; q.phase += w.speed * dt * (q.use == 'walk' ? 4.2 : 1.6);
    M.set(dz * K, 0, dx * K, (w.x + q.late[0] * t) * K, 0, K, 0, (w.y + q.late[1] * t) * K, -dx * K, 0, dz * K, (w.z + q.late[2] * t) * K, 0, 0, 0, 1);
    q.parts.forEach(([a, h, d, x, y, z, , swing = 0, pivot = 0, turned = 0], i) => { const angle = swing == 3 ? w.s / .33 + turned : swing ? sin(q.phase) * (q.use == 'bike' ? .42 : swing % 2 ? .5 : .32) * Math.sign(swing) : 0; B.makeRotationX(angle); const u = y - pivot; B.setPosition(x, pivot + u * cos(angle), z + u * sin(angle)); B.premultiply(M).scale(size.set(a, h, d)); mesh.setMatrixAt(q.from + i, B); });
  }
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  return {
    mesh, all,
    /* x, z of the camera in metres of the map */
    update(dt, x, z) {
      if (!mesh.visible) return; if (!begun) { begun = true; network.ready('walk').then(() => ready = true, () => begun = false); } if (!ready) return;
      let sent = 0; for (let n = 0; n < all.length; n++) { const i = (turn + n) % all.length, q = all[i], w = q.way; if (w && !w.done && hypot(w.x - x, w.z - z) < LOST) continue; if (sent++) continue; turn = i + 1; if (!w || !w.done || hypot(w.x - x, w.z - z) >= LOST || !send(q, w.x, w.z, false)) if (!send(q, x, z, true)) { q.way = null; q.parts.forEach((_, i) => mesh.setMatrixAt(q.from + i, none)); } }
      for (const q of all) if (q.way) { q.wait -= dt; if (!q.way.done) q.way.step(dt); place(q, dt); } else if (!mesh.count) q.parts.forEach((_, i) => mesh.setMatrixAt(q.from + i, none));
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
    },
    stats: () => ({ ready, walkers: all.filter(q => q.way && q.use == 'walk').length, riders: all.filter(q => q.way && q.use == 'bike').length }),
  };
}
