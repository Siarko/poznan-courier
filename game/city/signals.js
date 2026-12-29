import * as THREE from 'three';

/* Lamps of all signal posts in one draw call. Each instance's colour holds the start and the length of its green light,
   and the shader works out what is lit, so changing lights cost the processor nothing. Same rule as light() in junctions.js,
   plus red with yellow in the last second before green. */
export function createLamps(cycle, yellow) {
  const boxes = [3.4, 3.05, 2.7].map(y => new THREE.BoxGeometry(.3, .3, .12).translate(0, y, .46)), geometry = new THREE.BufferGeometry(), join = (k, n) => new THREE.BufferAttribute(new Float32Array(boxes.flatMap(b => [...b.attributes[k].array])), n), index = [], lens = [];
  boxes.forEach((b, i) => { for (const v of b.index.array) index.push(v + i * 24); for (let k = 0; k < 24; k++) lens.push(i); });
  geometry.setAttribute('position', join('position', 3)); geometry.setAttribute('normal', join('normal', 3)); geometry.setAttribute('lens', new THREE.Float32BufferAttribute(lens, 1)); geometry.setIndex(index);
  const clock = { value: { value: 0 } }, time = { get value() { return clock.value.value; } }, power = { value: 1.5 }, material = new THREE.MeshBasicMaterial();
  material.onBeforeCompile = s => {
    s.uniforms.lampClock = time; s.uniforms.lampPower = power;
    s.vertexShader = 'attribute float lens;varying float vLens;varying vec2 vPhase;\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvLens=lens;\n#ifdef USE_INSTANCING_COLOR\nvPhase=instanceColor.xy;\n#endif');
    s.fragmentShader = 'uniform float lampClock,lampPower;varying float vLens;varying vec2 vPhase;\n' + s.fragmentShader.replace('#include <color_fragment>', `
float t_=mod(lampClock-vPhase.x,${cycle.toFixed(1)}),green_=step(t_,vPhase.y),yellow_=step(t_,vPhase.y+${yellow.toFixed(1)})*(1.-green_),soon_=step(${(cycle - 1).toFixed(1)},t_);
vec3 hue_=vLens<.5?vec3(1.,.03,.015):vLens<1.5?vec3(1.,.45,.02):vec3(.02,.9,.2);
float on_=vLens<.5?1.-green_-yellow_:vLens<1.5?max(yellow_,soon_):green_;
diffuseColor.rgb=hue_*mix(.05,lampPower,clamp(on_,0.,1.));`);
  };
  material.customProgramCacheKey = () => 'signal lamps';
  return { geometry, material, clock: c => { clock.value = c; }, power: v => { power.value = v; } };
}
