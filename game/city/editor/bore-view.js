import * as THREE from 'three';
import { along, floorAt, tallAt } from '../tunnels.js';

/* points and grips of a line, drawn over everything in the same size at every distance: begin, the marks of this frame, end */
export function createDots({ above, cam }) {
  const flat = color => new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false }), ink = flat(0x0b1320), white = flat(0xffffff), blue = flat(0x19c3f0), orange = flat(0xff9a3c), ball = new THREE.SphereGeometry(1, 16, 12), cube = new THREE.BoxGeometry(1.7, 1.7, 1.7), pool = [], bar = new THREE.BoxGeometry(1.3, .34, .34), post = new THREE.BoxGeometry(.34, 1.3, .34);
  let used = 0; function mark(geometry, material, at, size, order) { let m = pool[used]; if (!m) { m = pool[used] = new THREE.Mesh(); m.frustumCulled = false; above.add(m); } used++; m.visible = true; m.geometry = geometry; m.material = material; m.renderOrder = order; m.position.copy(at); m.quaternion.copy(cam.quaternion); m.scale.setScalar(size * at.distanceTo(cam.position)); m.updateMatrixWorld(); }
  const spot = geometry => (at, on, hot) => { const s = hot ? .0095 : .0075; mark(geometry, ink, at, s * 1.35, 45); mark(geometry, on ? blue : white, at, s, 46); };
  const colours = new Map(), paint = c => colours.get(c) || colours.set(c, flat(c)).get(c);
  return { begin() { used = 0; }, /* in any colour; size: 1 = as the others */ spot(at, colour, size = 1, square = false) { const g = square ? cube : ball; mark(g, ink, at, .0075 * size * 1.35, 45); mark(g, paint(colour), at, .0075 * size, 46); }, small(at) { mark(ball, ink, at, .0072, 43); mark(ball, white, at, .0048, 44); }, ball: spot(ball), cube: spot(cube), grip(at, hot) { const s = hot ? .0105 : .0085; mark(cube, ink, at, s * 1.3, 45); mark(cube, orange, at, s, 46); }, plus(at) { mark(ball, ink, at, .0128, 45); mark(ball, blue, at, .0095, 46); mark(bar, white, at, .0095, 47); mark(post, white, at, .0095, 47); }, end() { for (let i = used; i < pool.length; i++) pool[i].visible = false; } };
}

/* What is drawn over the picture for the chosen tunnel: its inside seen through the ground, the points, the grips of width and height */
export function createBoreView({ above, cam, city, bore }) {
  const inside = new THREE.Scene(), none = new THREE.BufferGeometry(), code = `varying vec3 c;varying vec3 n;attribute vec4 cl;void main(){c=sqrt(cl.rgb/255.);n=normalize(mat3(modelMatrix)*normal);vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;}`;
  const first = new THREE.Mesh(none, new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 })), ghost = new THREE.Mesh(none, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, vertexShader: code, fragmentShader: `varying vec3 c;varying vec3 n;void main(){float l=.62+.38*max(0.,dot(normalize(n),normalize(vec3(.3,.8,.5))));gl_FragColor=vec4(mix(c*l,vec3(.1,.75,1.)*l,.3),.62);}` }));
  first.renderOrder = 0; ghost.renderOrder = 1; for (const m of [first, ghost]) { m.frustumCulled = false; inside.add(m); }
  const dots = createDots({ above, cam });
  return {
    /* hot: what the pointer is over, as bore.under says */
    show(on, hot) {
      dots.begin(); const s = on && bore.shape; if (s) { const K = city.scale, p = cam.position, a = along(s.q, p.x / K, p.z / K), f = a && floorAt(s.q, ...a, bore.ground), within = a && Math.abs(a[1]) < 8 && a[0] > -3 && a[0] < s.q.L + 3 && p.y / K > f - 1 && p.y / K < f + tallAt(s.q, a[0]) + .5; for (const m of [first, ghost]) { m.geometry = s.geometry; m.position.set(s.q.X[0] * K, 0, s.q.Z[0] * K); m.scale.setScalar(K); m.updateMatrixWorld(); } this.ghost = !within; const { points } = bore.current, h = bore.handles(); points.forEach((_, i) => dots.ball(bore.spotOf(i), i == bore.point, hot?.dot == i)); for (const f of bore.fronts()) dots.cube(f.at, true, hot?.front?.e == f.e || bore.drag?.kind == 'front' && bore.drag.e == f.e); if (hot?.line != null) dots.plus(bore.lineSpot(hot.line)); if (h) { dots.cube(h.r, false, hot?.grip == 'r'); dots.cube(h.top, false, hot?.grip == 'h'); } } else this.ghost = false;
      dots.end();
    },
    draw(renderer) { if (!this.ghost) return; renderer.clearDepth(); renderer.render(inside, cam); },
  };
}
