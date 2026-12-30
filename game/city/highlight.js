import * as THREE from 'three';
const { max } = Math, WIDTH = .0045; // width of a line as a share of its distance

/* Shows what a tool is about to change: tints every surface inside an upright volume and draws thick lines on top of everything.
   The volume is marked in the stencil buffer with the depth-fail method, so it also works with the camera inside; the renderer needs `stencil: true`. */
export function createHighlight(scene, most = 1024) { // most: pieces of lines shown at once
  const mark = (side, op) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, transparent: true, fog: false, stencilWrite: true, stencilZFail: op });
  const tint = new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ZeroStencilOp });
  const none = new THREE.BufferGeometry(), volume = [mark(THREE.BackSide, THREE.IncrementWrapStencilOp), mark(THREE.FrontSide, THREE.DecrementWrapStencilOp), tint].map((m, i) => { const o = new THREE.Mesh(none, m); o.renderOrder = 20 + i; o.frustumCulled = false; o.visible = false; scene.add(o); return o; });
  const box = new THREE.BoxGeometry(1, 1, 1), strokes = [[0x140a18, 1.9], [0xffffff, 1]].map(([color, wide], i) => { const o = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false }), most); o.wide = wide; o.renderOrder = 23 + i; o.frustumCulled = false; o.visible = false; scene.add(o); return o; });
  const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), round = new THREE.CylinderGeometry(1, 1, 1, 64).translate(0, .5, 0);
  /* lines: closed loops [x, y, z, …] */
  function outline(loops, cam) {
    let n = 0; for (const l of loops) for (let i = 0; i < l.length && n < most; i += 3, n++) {
      const j = (i + 3) % l.length; A.set(l[i], l[i + 1], l[i + 2]); B.set(l[j], l[j + 1], l[j + 2]); Z.subVectors(B, A); const len = Z.length() || 1e-3; Z.divideScalar(len); if (Math.abs(Z.y) > .99) X.set(1, 0, 0); else X.crossVectors(UP, Z).normalize(); Y.crossVectors(Z, X); A.add(B).multiplyScalar(.5); const w = max(.05, A.distanceTo(cam.position) * WIDTH);
      for (const s of strokes) { const q = w * s.wide; s.setMatrixAt(n, M.makeBasis(X, Y, Z).scale(B.set(q, q, len + q * .8)).setPosition(A)); }
    }
    for (const s of strokes) { s.count = n; s.visible = n > 0; s.instanceMatrix.needsUpdate = true; }
  }
  const hide = () => { for (const o of [...volume, ...strokes]) o.visible = false; };
  const show = (geometry, color, strength) => { hide(); for (const o of volume) { o.geometry = geometry; o.visible = true; } tint.color.set(color); tint.opacity = strength; strokes[1].material.color.set(color); };
  return {
    hide,
    /* only lines, closed loops in world units */
    lines(loops, color, cam) { hide(); strokes[1].material.color.set(color); outline(loops, cam); },
    /* everything in world units; loop: the edge drawn on the surface */
    disc(x, z, r, y0, y1, loop, color, cam, strength = .5) { show(round, color, strength); for (const o of volume) { o.position.set(x, y0, z); o.scale.set(r, y1 - y0, r); } outline([loop], cam); },
  };
}
