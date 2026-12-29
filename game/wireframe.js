import * as THREE from 'three';
import { pickPart } from './lod.js';

export const WIRE_MODES = ['off', 'overlay', 'mesh'];

export function createWireframe({ renderer, scene, sky }) {
  const fill = new THREE.MeshBasicMaterial({ color: 0x0b1016, fog: false });
  const lines = new THREE.MeshBasicMaterial({ color: 0x35e0ff, wireframe: true, transparent: true, depthWrite: false, fog: false });
  // polygonOffset does not apply to lines, so vertices are pulled towards the camera instead
  fill.onBeforeCompile = pickPart;
  lines.onBeforeCompile = s => {
    pickPart(s);
    s.vertexShader = 'varying float vDist;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvDist=-mvPosition.z;gl_Position=projectionMatrix*vec4(mvPosition.xyz*.9985,1.);');
    s.fragmentShader = 'varying float vDist;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a*=mix(.85,.12,smoothstep(20.,700.,vDist));');
  };
  function pass(material, cam) {
    const visible = sky.visible, shadows = renderer.shadowMap.autoUpdate;
    sky.visible = false; renderer.shadowMap.autoUpdate = false; scene.overrideMaterial = material;
    renderer.render(scene, cam);
    scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = shadows; sky.visible = visible;
  }
  const api = {
    mode: 'off', triangles: 0,
    next() { return api.mode = WIRE_MODES[(WIRE_MODES.indexOf(api.mode) + 1) % WIRE_MODES.length]; },
    render(cam) {
      if (api.mode == 'mesh') pass(fill, cam); else renderer.render(scene, cam);
      api.triangles = renderer.info.render.triangles;
      if (api.mode == 'off') return;
      const autoClear = renderer.autoClear; renderer.autoClear = false; pass(lines, cam); renderer.autoClear = autoClear;
    },
  };
  return api;
}
