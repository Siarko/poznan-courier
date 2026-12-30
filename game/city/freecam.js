import * as THREE from 'three';
const { sin, cos, PI, min, max, abs, exp, hypot, asin, atan2, round } = Math, DEG = PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const EDGE = 9500, SPEED = 25, LOOK = .0035; // metres, metres per second, radians per pixel

/* A place is written as "x,height,z,heading,pitch": real metres of the map (so it survives a change of scale) and degrees,
   heading 0 = north, 90 = east. The part of a link after # is "world=place". */
export function parsePlace(text) {
  const m = /(?:\b(poznan|island)=)?(-?\d+(?:\.\d+)?(?:,\s*-?\d+(?:\.\d+)?){4})(?![\d.,])/.exec(text || ''); if (!m) return null;
  const [x, y, z, heading, pitch] = m[2].split(',').map(Number); return { world: m[1], x, y, z, heading, pitch };
}

export function createFreeCam({ cam, floor, scale, pace = () => 1 }) {
  const v = new THREE.Vector3(), want = new THREE.Vector3(), dir = new THREE.Vector3(), focus = new THREE.Vector3(), turn = new THREE.Quaternion(), glide = new THREE.Vector3(); let yaw = 0, pitch = 0, speed = SPEED;
  const aim = () => { dir.set(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)); cam.up.set(0, 1, 0); cam.lookAt(focus.copy(cam.position).add(dir)); cam.updateMatrixWorld(); };
  const api = {
    on: false, v,
    /* what is left of a smooth shift, in world units; add to it to start one */
    glide,
    get speed() { return speed; },
    enter() { api.on = true; v.set(0, 0, 0); cam.getWorldDirection(dir); yaw = atan2(dir.x, dir.z); pitch = asin(clamp(dir.y, -1, 1)); cam.fov = 62; cam.updateProjectionMatrix(); aim(); },
    leave() { api.on = false; },
    look(dx, dy) { yaw -= dx * LOOK; pitch = clamp(pitch - dy * LOOK, -1.55, 1.55); },
    /* turns around a point in the world */
    orbit(c, dx, dy) { glide.set(0, 0, 0); cam.getWorldQuaternion(turn).invert(); focus.copy(cam.position).sub(c).applyQuaternion(turn); const away = want.copy(focus); yaw -= dx * LOOK * 1.6; pitch = clamp(pitch - dy * LOOK * 1.6, -1.5, 1.2); aim(); cam.position.copy(away.applyQuaternion(cam.quaternion)).add(c); v.set(0, 0, 0); aim(); },
    /* shifts the view by pixels, so that a point at this distance stays under the pointer */
    pan(dx, dy, distance) { const m = 2 * distance * Math.tan(cam.fov * DEG / 2) / innerHeight; cam.position.addScaledVector(want.setFromMatrixColumn(cam.matrixWorld, 0), -dx * m).addScaledVector(want.setFromMatrixColumn(cam.matrixWorld, 1), dy * m); aim(); },
    faster(steps) { speed = clamp(speed * 1.25 ** steps, 2, 150); },
    update(dt, { ahead, side, up, fast, level }) {
      const K = scale(), c = level ? 1 : cos(pitch), rise = level ? 0 : sin(pitch), s = speed * pace() * K * (fast ? 4 : 1), n = max(1, hypot(ahead, side, up)) / s;
      want.set((sin(yaw) * c * ahead - cos(yaw) * side) / n, (rise * ahead + up) / n, (cos(yaw) * c * ahead + sin(yaw) * side) / n);
      v.lerp(want, 1 - exp(-dt * 9)); const part = 1 - exp(-dt * 16), p = cam.position.addScaledVector(v, dt).addScaledVector(glide, part), E = EDGE * K; p.x = clamp(p.x, -E, E); p.z = clamp(p.z, -E, E); p.y = clamp(p.y, floor(p.x, p.z, p.y), 2500); glide.multiplyScalar(1 - part); aim();
    },
    goTo(q) { const K = scale(); glide.set(0, 0, 0); cam.position.set(q.x * K, q.y * K, q.z * K); yaw = PI - q.heading * DEG; pitch = clamp(q.pitch * DEG, -1.55, 1.55); v.set(0, 0, 0); aim(); },
    place() { const K = scale(), p = cam.position, n = a => +a.toFixed(1); return [n(p.x / K), n(p.y / K), n(p.z / K), round((PI - yaw) / DEG % 360 + 360) % 360, round(pitch / DEG)].join(); },
    /* the point that shadows are centred on */
    focus(ground) { const p = cam.position, h = max(0, p.y - ground), t = min(dir.y < -.01 ? h / -dir.y : 1e9, h + 90); return focus.copy(p).addScaledVector(dir, t); },
  };
  return api;
}
