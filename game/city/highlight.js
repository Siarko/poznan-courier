import * as THREE from 'three';
const { hypot, max } = Math, WIDTH = .0045, GROW = .5; // width of a line as a share of its distance, metres

/* Shows what a tool is about to change: tints every surface inside an upright volume and draws thick lines on top of everything.
   The volume is marked in the stencil buffer with the depth-fail method, so it also works with the camera inside; the renderer needs `stencil: true`. */
export function createHighlight(scene) {
  const mark = (side, op) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, transparent: true, fog: false, stencilWrite: true, stencilZFail: op });
  const tint = new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ZeroStencilOp });
  const none = new THREE.BufferGeometry(), volume = [mark(THREE.BackSide, THREE.IncrementWrapStencilOp), mark(THREE.FrontSide, THREE.DecrementWrapStencilOp), tint].map((m, i) => { const o = new THREE.Mesh(none, m); o.renderOrder = 20 + i; o.frustumCulled = false; o.visible = false; scene.add(o); return o; });
  const box = new THREE.BoxGeometry(1, 1, 1), strokes = [[0x140a18, 1.9], [0xffffff, 1]].map(([color, wide], i) => { const o = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false }), 1024); o.wide = wide; o.renderOrder = 23 + i; o.frustumCulled = false; o.visible = false; scene.add(o); return o; });
  const skin = new THREE.MeshBasicMaterial({ transparent: true, opacity: .6, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp }), skins = [];
  const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), round = new THREE.CylinderGeometry(1, 1, 1, 64).translate(0, .5, 0);
  let kept = null, prism = none;
  /* lines: closed loops [x, y, z, …] */
  function outline(loops, cam) {
    let n = 0; for (const l of loops) for (let i = 0; i < l.length && n < 1024; i += 3, n++) {
      const j = (i + 3) % l.length; A.set(l[i], l[i + 1], l[i + 2]); B.set(l[j], l[j + 1], l[j + 2]); Z.subVectors(B, A); const len = Z.length() || 1e-3; Z.divideScalar(len); if (Math.abs(Z.y) > .99) X.set(1, 0, 0); else X.crossVectors(UP, Z).normalize(); Y.crossVectors(Z, X); A.add(B).multiplyScalar(.5); const w = max(.05, A.distanceTo(cam.position) * WIDTH);
      for (const s of strokes) { const q = w * s.wide; s.setMatrixAt(n, M.makeBasis(X, Y, Z).scale(B.set(q, q, len + q * .8)).setPosition(A)); }
    }
    for (const s of strokes) { s.count = n; s.visible = n > 0; s.instanceMatrix.needsUpdate = true; }
  }
  const hide = () => { for (const o of [...volume, ...strokes, ...skins]) o.visible = false; };
  const show = (geometry, color, strength) => { hide(); for (const o of volume) { o.geometry = geometry; o.visible = true; } tint.color.set(color); tint.opacity = strength; strokes[1].material.color.set(color); };
  return {
    hide,
    /* parts: [geometry, matrix] drawn over the thing itself; box: its bounds in the space of matrix `at` */
    thing(parts, box, at, color, cam) {
      hide(); skin.color.set(color); strokes[1].material.color.set(color); parts.forEach(([g, m], i) => { const o = skins[i] ||= new THREE.Mesh(g, skin); if (!o.parent) { o.matrixAutoUpdate = false; o.frustumCulled = false; o.renderOrder = 20; scene.add(o); } o.geometry = g; o.matrix.copy(m); o.matrixWorld.copy(m); o.visible = true; });
      const { min: a, max: b } = box, p = (x, y, z) => B.set(x ? b.x : a.x, y ? b.y : a.y, z ? b.z : a.z).applyMatrix4(at).toArray(), square = y => [[0, 0], [1, 0], [1, 1], [0, 1]].flatMap(([x, z]) => p(x, y, z)); outline([square(0), square(1), ...[[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, z]) => [...p(x, 0, z), ...p(x, 1, z)])], cam);
    },
    /* everything in world units; loop: the edge drawn on the surface */
    disc(x, z, r, y0, y1, loop, color, cam, strength = .5) { show(round, color, strength); for (const o of volume) { o.position.set(x, y0, z); o.scale.set(r, y1 - y0, r); } outline([loop], cam); },
    /* b: a building as returned by city.near() */
    building(b, y0, y1, color, cam, K, strength = .5) {
      if (kept != b) { kept = b; prism.dispose(); const shape = new THREE.Shape(path(b.rings[0], 1, K)); shape.holes = b.rings.slice(1).map(q => new THREE.Path(path(q, -1, K))); prism = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2); }
      show(prism, color, strength); for (const o of volume) { o.position.set(0, y0, 0); o.scale.set(1, y1 - y0, 1); } outline(b.rings.map(q => { const l = []; for (let i = 0; i < q.length; i += 2) l.push(q[i], b.y1 + .15, q[i + 1]); return l; }), cam);
    },
  };
}
/* moves the walls out: a volume that ended exactly on the facade would flicker, and the cornices belong to the building too */
function path(q, way, K) {
  const n = q.length / 2, at = i => [q[(i + n) % n * 2], q[(i + n) % n * 2 + 1]]; let area = 0; for (let i = 0; i < n; i++) { const [a, b] = at(i), [c, d] = at(i + 1); area += a * d - c * b; }
  const out = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = (hypot(x, z) || 1) * Math.sign(area) * way; return [z / l, -x / l]; }, pts = [];
  for (let i = 0; i < n; i++) { const p = at(i), a = out(at(i - 1), p), b = out(p, at(i + 1)), g = GROW * K / max(.4, 1 + a[0] * b[0] + a[1] * b[1]); pts.push(new THREE.Vector2(p[0] + (a[0] + b[0]) * g, -(p[1] + (a[1] + b[1]) * g))); } return pts;
}
