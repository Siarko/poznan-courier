import * as THREE from 'three';
const { PI } = Math, SIZE = .16, RING = .8; // length of an arrow as a share of its distance, radius of the ring in arrows

/* Arrows, rings and handles of size drawn over everything at the point by which the selection is held. Axes: x east, y north, z up, coloured as in Blender. */
export function createGizmo({ scene, cam }) {
  const group = new THREE.Group(), parts = {}, ray = new THREE.Raycaster(), grips = [], M = new THREE.Matrix4(); group.visible = false; group.renderOrder = 40; scene.add(group);
  const COLOURS = { x: 0xff4058, y: 0x86e01e, z: 0x3b8cff, plane: 0xffffff, turnX: 0xff4058, turnY: 0x86e01e, turnZ: 0x3b8cff, size: 0xffffff, sizeZ: 0x3b8cff }, material = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  /* grip: a thicker invisible shape that is easier to catch */
  function part(name, shapes, grip) { const m = material(COLOURS[name], name == 'plane' ? .45 : 1), g = new THREE.Group(); for (const s of shapes) { const o = new THREE.Mesh(s, m); o.renderOrder = name.startsWith('turn') ? 40 : name == 'plane' ? 41 : 42; g.add(o); } const h = new THREE.Mesh(grip, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })); h.name = name; h.userData.on = g; g.add(h); grips.push(h); group.add(g); parts[name] = { g, m, base: new THREE.Color(COLOURS[name]) }; return g; }
  const along = () => [new THREE.CylinderGeometry(.016, .016, .8, 10).translate(0, .4, 0), new THREE.ConeGeometry(.06, .2, 16).translate(0, .9, 0)], fat = () => new THREE.CylinderGeometry(.085, .085, .94, 8).translate(0, .59, 0);
  part('x', along(), fat()).rotation.z = -PI / 2; part('y', along(), fat()).rotation.x = -PI / 2; part('z', along(), fat());
  part('plane', [new THREE.PlaneGeometry(.2, .2).rotateX(-PI / 2).translate(.27, 0, -.27)], new THREE.PlaneGeometry(.26, .26).rotateX(-PI / 2).translate(.27, 0, -.27)); 
  const ring = r => [new THREE.TorusGeometry(RING, r, 8, 72)]; part('turnZ', [ring(.013)[0].rotateX(PI / 2)], ring(.06)[0].rotateX(PI / 2)); part('turnX', [ring(.013)[0].rotateY(PI / 2)], ring(.06)[0].rotateY(PI / 2)); part('turnY', ring(.013), ring(.06)[0]);
  const knob = y => new THREE.BoxGeometry(.13, .13, .13).translate(0, y, 0); part('size', [knob(0)], new THREE.BoxGeometry(.3, .3, .3)); part('sizeZ', [new THREE.CylinderGeometry(.016, .016, .8, 10).translate(0, .4, 0), knob(.85)], fat());
  const dot = new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 12), material(0xffffff)); dot.renderOrder = 43; group.add(dot); let hot = null;
  return {
    group,
    /* at: point in the world; frame: matrix of pose.js by which the axes are turned, or null; tools: { move: true, the only axis or a list of them, turn: 'z' or 'xyz', size: handle of size, sizeZ: handle of height } */
    show(at, frame, { move, turn = '', size, sizeZ }) { group.visible = !!(move || turn || size || sizeZ) && !!at; if (!group.visible) return; group.position.copy(at); const f = frame; if (f) group.quaternion.setFromRotationMatrix(M.set(f[0], f[1], f[2], 0, f[3], f[4], f[5], 0, f[6], f[7], f[8], 0, 0, 0, 0, 1)); else group.quaternion.identity(); group.scale.setScalar(Math.max(.4, cam.position.distanceTo(at) * SIZE)); for (const k in parts) parts[k].g.visible = k.startsWith('turn') ? turn.includes(k[4].toLowerCase()) : k == 'size' ? !!size : k == 'sizeZ' ? !!sizeZ : move === true || move == k || Array.isArray(move) && move.includes(k); dot.visible = !size; group.updateMatrixWorld(true); },
    hide() { group.visible = false; },
    /* name of the part under a ray, or null; the arrows win over the rings */
    pick(from, way) { if (!group.visible) return null; ray.set(from, way); const l = ray.intersectObjects(grips.filter(h => h.userData.on.visible), false); return (l.find(h => !h.object.name.startsWith('turn') && h.object.name != 'plane') || l[0])?.object.name || null; },
    mark(name) { if (hot == name) return; hot = name; for (const k in parts) parts[k].m.color.copy(parts[k].base).lerp(new THREE.Color(1, 1, 1), k == name ? .55 : 0); },
  };
}
/* where the ray comes closest to a line through a point: metres along it */
export function alongLine(from, way, point, axis) { const w = from.clone().sub(point), b = way.dot(axis), d = way.dot(w), e = axis.dot(w), n = 1 - b * b; return n < 1e-4 ? null : (e - b * d) / n; }
/* the ray on a plane through a point, or null */
export function onPlane(from, way, point, normal, reach = 1e4) { const t = point.clone().sub(from).dot(normal) / way.dot(normal); return t > 0 && t < reach ? from.clone().addScaledVector(way, t) : null; }
