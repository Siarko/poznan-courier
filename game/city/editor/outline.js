import * as THREE from 'three';

/* Outlines of things as they look on the screen, also behind other things: their shapes go to a mask, whose edges are then drawn over the picture. */
export function createOutline({ renderer }) {
  const scene = new THREE.Scene(), target = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), size = new THREE.Vector2(), clear = new THREE.Color(), pool = [];
  const fills = [0xff0000, 0x00ff00].map(color => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false, toneMapped: false, depthTest: false }));
  const paint = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { mask: { value: target.texture }, px: { value: new THREE.Vector2() }, wide: { value: 1 } }, vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D mask;uniform vec2 px;uniform float wide;varying vec2 at;
      vec2 ring(float r){vec2 m=vec2(0.);for(int i=0;i<16;i++){float a=float(i)*.3927;m=max(m,texture2D(mask,at+vec2(cos(a),sin(a))*r*px).rg);}return m;}
      void main(){vec2 c=texture2D(mask,at).rg;if(c.r>.5){gl_FragColor=vec4(.1,.83,1.,.1);if(texture2D(mask,at+vec2(1.,0.)*px).r+texture2D(mask,at-vec2(1.,0.)*px).r+texture2D(mask,at+vec2(0.,1.)*px).r+texture2D(mask,at-vec2(0.,1.)*px).r<3.5)gl_FragColor=vec4(.1,.83,1.,1.);return;}
        vec2 n=ring(wide*1.7),d=ring(wide*2.9);if(n.r>.5)gl_FragColor=vec4(.1,.83,1.,1.);else if(d.r>.5)gl_FragColor=vec4(.02,.07,.1,.75);else if(c.g<.5&&ring(wide).g>.5)gl_FragColor=vec4(1.,1.,1.,.95);else if(c.g<.5&&n.g>.5)gl_FragColor=vec4(.02,.07,.1,.5);else discard;}`,
  });
  const quad = new THREE.Scene(), face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint); face.frustumCulled = false; quad.add(face); const flat = new THREE.Camera();
  /* parts of selected things and of the one under the pointer: [geometry, matrix in the world] */
  return function draw(cam, selected, pointed) {
    let n = 0; [selected, pointed].forEach((list, kind) => { for (const [geometry, matrix] of list) { let m = pool[n]; if (!m) { m = pool[n] = new THREE.Mesh(geometry); m.matrixAutoUpdate = false; m.frustumCulled = false; scene.add(m); } n++; m.geometry = geometry; m.material = fills[kind]; m.renderOrder = 1 - kind; m.matrix.copy(matrix); m.matrixWorld.copy(matrix); m.visible = true; } });
    for (let i = n; i < pool.length; i++) pool[i].visible = false; if (!n) return; renderer.getDrawingBufferSize(size); if (target.width != size.x || target.height != size.y) target.setSize(size.x, size.y); paint.uniforms.px.value.set(1 / size.x, 1 / size.y); paint.uniforms.wide.value = renderer.getPixelRatio() * 1.1;
    const auto = renderer.autoClear, alpha = renderer.getClearAlpha(), shadows = renderer.shadowMap.autoUpdate; renderer.getClearColor(clear); renderer.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false; renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.autoClear = true; renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.setClearColor(clear, alpha);
    renderer.autoClear = false; renderer.render(quad, flat); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadows;
  };
}
