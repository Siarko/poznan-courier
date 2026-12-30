import * as THREE from 'three';
const { PI, atan2 } = Math, SIZE = .16, RING = .8; // length of an arrow as a share of its distance, radius of the ring in arrows

/* Arrows and a ring drawn over everything at the point by which the selection is held. Axes: x east, y north, z up, coloured as in Blender. */
export function createGizmo({ scene, cam }) {
  const group = new THREE.Group(), parts = {}, ray = new THREE.Raycaster(), grips = []; group.visible = false; group.renderOrder = 40; scene.add(group);
  const COLOURS = { x: 0xff4058, y: 0x86e01e, z: 0x3b8cff, plane: 0xffffff, turn: 0x3b8cff }, material = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  /* grip: a thicker invisible shape that is easier to catch */
  function part(name, shapes, grip) { const m = material(COLOURS[name], name == 'plane' ? .45 : 1), g = new THREE.Group(); for (const s of shapes) { const o = new THREE.Mesh(s, m); o.renderOrder = name == 'turn' ? 40 : name == 'plane' ? 41 : 42; g.add(o); } const h = new THREE.Mesh(grip, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })); h.name = name; h.userData.on = g; g.add(h); grips.push(h); group.add(g); parts[name] = { g, m, base: new THREE.Color(COLOURS[name]) }; return g; }
  const along = () => [new THREE.CylinderGeometry(.016, .016, .8, 10).translate(0, .4, 0), new THREE.ConeGeometry(.06, .2, 16).translate(0, .9, 0)], fat = () => new THREE.CylinderGeometry(.085, .085, .94, 8).translate(0, .59, 0);
  part('x', along(), fat()).rotation.z = -PI / 2; part('y', along(), fat()).rotation.x = -PI / 2; part('z', along(), fat());
  part('plane', [new THREE.PlaneGeometry(.2, .2).rotateX(-PI / 2).translate(.27, 0, -.27)], new THREE.PlaneGeometry(.26, .26).rotateX(-PI / 2).translate(.27, 0, -.27)); part('turn', [new THREE.TorusGeometry(RING, .013, 8, 72).rotateX(PI / 2)], new THREE.TorusGeometry(RING, .06, 6, 48).rotateX(PI / 2));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 12), material(0xffffff)); dot.renderOrder = 43; group.add(dot); let hot = null;
  return {
    group,
    /* at: point in the world; rot: degrees clockwise by which the axes are turned; tools: { move, turn } */
    show(at, rot, { move, turn }) { group.visible = !!(move || turn) && !!at; if (!group.visible) return; group.position.copy(at); group.rotation.y = -rot * PI / 180; group.scale.setScalar(Math.max(.4, cam.position.distanceTo(at) * SIZE)); for (const k in parts) parts[k].g.visible = k == 'turn' ? !!turn : !!move; group.updateMatrixWorld(true); },
    hide() { group.visible = false; },
    /* name of the part under a ray, or null; the arrows win over the ring */
    pick(from, way) { if (!group.visible) return null; ray.set(from, way); const l = ray.intersectObjects(grips.filter(h => h.userData.on.visible), false); return (l.find(h => h.object.name != 'turn' && h.object.name != 'plane') || l[0])?.object.name || null; },
    mark(name) { if (hot == name) return; hot = name; for (const k in parts) parts[k].m.color.copy(parts[k].base).lerp(new THREE.Color(1, 1, 1), k == name ? .55 : 0); },
  };
}
/* where the ray comes closest to a line through a point: metres along it */
export function alongLine(from, way, point, axis) { const w = from.clone().sub(point), b = way.dot(axis), d = way.dot(w), e = axis.dot(w), n = 1 - b * b; return n < 1e-4 ? null : (e - b * d) / n; }
/* the ray on a level plane, or null */
export function onLevel(from, way, y, reach = 1e4) { const t = (y - from.y) / way.y; return t > 0 && t < reach ? from.clone().addScaledVector(way, t) : null; }
/* direction from a point to another, in degrees clockwise from north */
export const bearing = (p, q) => atan2(q.x - p.x, p.z - q.z) * 180 / PI;
