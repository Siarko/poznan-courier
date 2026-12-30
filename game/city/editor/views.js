import * as THREE from 'three';
const { min, max, abs, round, floor } = Math, SEA = 52, ABOVE = 60; // metres above sea level of height 0; how far over the ground the colours of heights reach
export const STEEP = [5, 12, 20], RAMP = ['#2b6cb0', '#3fa7a3', '#7fc26b', '#f1d65c', '#e08a3c', '#b5462f', '#f4eee6'], SLOPES = ['#5fb870', '#efd55a', '#ea8f3a', '#d03a33'];
const vec = h => 'vec3(' + [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join() + ')', LAST = RAMP.length - 1;

/* Views laid over the finished picture: heights, slopes, shapes without textures, contour lines and a grid in metres.
   The scene is drawn once more, only for its depth, from which every pixel gets its place on the map. */
export function createViews({ renderer, scene, cam, city, hidden }) {
  const on = { colour: '', contour: false, grid: false }, size = new THREE.Vector2(), eye = new THREE.PerspectiveCamera(), target = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) });
  const U = { depth: { value: target.depthTexture }, back: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector3() }, K: { value: 1 }, low: { value: 0 }, high: { value: 1 }, colour: { value: 0 }, step_: { value: 0 }, mesh: { value: 0 } };
  const paint = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: U, vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D depth;uniform mat4 back;uniform vec2 px;uniform vec3 eye;uniform float K,low,high,step_,mesh;uniform int colour;varying vec2 at;
      vec3 place(vec2 p){vec4 q=back*vec4(vec3(p,texture2D(depth,p).r)*2.-1.,1.);return q.xyz/q.w/K;}
      vec3 ramp(float t){vec3 c=${vec(RAMP[0])};t=clamp(t,0.,1.)*${LAST}.;${RAMP.slice(1).map((c, i) => `c=mix(c,${vec(c)},clamp(t-${i}.,0.,1.));`).join('')}return c;}
      float line(float v,float every,float wide){float s=v/every;return 1.-smoothstep(.6,1.6,abs(fract(s-.5)-.5)*every/max(wide,every*.002));}
      vec3 less(vec3 a,vec3 b){return dot(a,a)<dot(b,b)?a:b;}
      void main(){
        if(texture2D(depth,at).r>=1.)discard;vec3 p=place(at);
        vec3 dx=less(place(at+vec2(px.x,0.))-p,p-place(at-vec2(px.x,0.))),dy=less(place(at+vec2(0.,px.y))-p,p-place(at-vec2(0.,px.y)));
        vec3 n=normalize(cross(dx,dy));if(dot(n,eye-p)<0.)n=-n;float far=distance(p,eye),flat_=smoothstep(.3,.45,n.y);vec4 c=vec4(0.);
        if(colour==1){float t=p.y<high?(p.y-low)/(high-low)*${(LAST - 1).toFixed(1)}/${LAST}.:${((LAST - 1) / LAST).toFixed(4)}+(p.y-high)/${ABOVE}./${LAST}.;c=vec4(ramp(t)*(.62+.38*max(0.,dot(n,normalize(vec3(-.4,.8,.45))))),.8);}
        if(colour==2){float s=100.*length(n.xz)/max(n.y,1e-3);vec3 q=${vec(SLOPES[0])};q=mix(q,${vec(SLOPES[1])},step(${STEEP[0]}.,s));q=mix(q,${vec(SLOPES[2])},step(${STEEP[1]}.,s));q=mix(q,${vec(SLOPES[3])},step(${STEEP[2]}.,s));c=vec4(mix(vec3(.55)*(.6+.4*max(0.,n.x*.5+n.z*.4+.5)),q,flat_),.78);}
        if(colour==3)c=vec4(vec3(.86,.85,.83)*(.36+.64*max(0.,dot(n,normalize(vec3(-.45,.75,.5))))),1.);
        float a=0.;vec3 ink=vec3(.08,.05,.03);
        if(step_>0.){float w=length(vec2(dx.y,dy.y));a=max(line(p.y+${SEA}.,step_,w)*.6,line(p.y+${SEA}.,step_*5.,w*1.7)*.95)*flat_*(1.-smoothstep(900.,1800.,far));}
        if(mesh>0.){float wx=length(vec2(dx.x,dy.x)),wz=length(vec2(dx.z,dy.z)),m=max(max(line(p.x,mesh,wx),line(p.z,mesh,wz))*.5*(1.-smoothstep(.12,.35,max(wx,wz)/mesh)),max(line(p.x,mesh*10.,wx*1.6),line(p.z,mesh*10.,wz*1.6))*.9)*flat_;if(m>a){a=m;ink=vec3(1.);}}
        c=vec4(mix(c.rgb*c.a,ink,a)/max(1e-4,mix(c.a,1.,a)),mix(c.a,1.,a));if(c.a<.01)discard;gl_FragColor=c;}`,
  });
  const quad = new THREE.Scene(), face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint), still = new THREE.Camera(); face.frustumCulled = false; quad.add(face); let frames = 0, span = null;
  const metres = v => v / city.scale, used = () => !!(on.colour || on.contour || on.grid);
  /* heights of the ground around the middle of the view; the colours follow them slowly */
  function measure(x, z, far) { const K = city.scale, r = min(1500, max(60, far)); let a = 1e9, b = -1e9; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const X = (x + i * r / 6) * K, Z = (z + j * r / 6) * K; if (!city.at(X, Z)?.ok) continue; const y = metres(city.ground(X, Z)); a = min(a, y); b = max(b, y); } if (b < a) return; if (b - a < 6) b = a + 6; a = floor(a); b = Math.ceil(b); span = !span || abs(span[0] - a) > 60 ? [a, b] : [span[0] + (a - span[0]) * .5, span[1] + (b - span[1]) * .5]; }
  const nice = (v, l) => l.find(s => s >= v) || l.at(-1);
  return {
    on, get used() { return used(); }, get span() { return span && span.map(v => round(v + SEA)); }, get contour() { return on.contour ? U.step_.value : 0; }, get grid() { return on.grid ? U.mesh.value : 0; },
    /* far: metres to what the camera looks at, at: that place */
    draw(at, far) {
      if (!used()) return; if (on.colour == 'height' && frames++ % 15 == 0) measure(at.x, at.z, far); renderer.getDrawingBufferSize(size); if (target.width != size.x || target.height != size.y) target.setSize(size.x, size.y);
      /* a near plane far from the camera keeps the depth exact when the camera is high */
      eye.copy(cam, false); const up = cam.position.y - city.ground(cam.position.x, cam.position.z); eye.near = max(cam.near, (up - 130 * city.scale) * .5); eye.updateProjectionMatrix(); eye.updateMatrixWorld(true);
      const auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate, off = hidden.filter(o => o.visible); for (const o of off) o.visible = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true; renderer.setRenderTarget(target); renderer.render(scene, eye); renderer.setRenderTarget(null); for (const o of off) o.visible = true;
      U.back.value.multiplyMatrices(eye.matrixWorld, eye.projectionMatrixInverse); U.px.value.set(1 / size.x, 1 / size.y); U.K.value = city.scale; U.eye.value.copy(cam.position).divideScalar(city.scale); U.colour.value = { height: 1, slope: 2, clay: 3 }[on.colour] || 0; U.step_.value = on.contour ? nice(far / 250, [.5, 1, 2, 5, 10]) : 0; U.mesh.value = on.grid ? nice(far / 60, [1, 10, 100]) : 0; if (span) { U.low.value = span[0]; U.high.value = span[1]; }
      renderer.autoClear = false; renderer.render(quad, still); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadows;
    },
  };
}
