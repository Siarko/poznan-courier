// Wolumetryczne chmury. Ta sama gęstość liczona jest w shaderze (obraz) i w JS (ukrywanie się).
import * as THREE from 'three';

// Cztery piętra: [podstawa, grubość, skala szumu, zagęszczenie]; każde ma własny kanał w mapie zachmurzenia.
export const LAYERS = [
  [38, 66, 1.25, 0.18],   // niskie ławice nad ziemią i wodą
  [150, 170, 1, 0.19],    // kłębiaste
  [125, 500, .62, 0.33],  // wysokie wieże burzowe
  [455, 60, 1.9, 0.16],   // cienka, porwana warstwa u góry
];
export const CLOUD = { base: 38, height: 592, world: 4200, sigma: .05 };
const CN = 192, NN = 40;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createClouds({ sun, low }) {
  /* mapa zachmurzenia: kępy zachodzących na siebie kół */
  let sd = 77; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const cov = new Uint8Array(CN * CN * 4), W = CLOUD.world, cell = W / CN;
  const blobs = [[], [], [], []], clump = (l, x, z, s, h, n, long = 1) => { const a = rnd() * 6.3, c = Math.cos(a), d = Math.sin(a); for (let k = 0; k < n; k++) { const u = (rnd() - .5) * s * 2.2 * long, v = (rnd() - .5) * s * 1.5; blobs[l].push([x + u * c - v * d, z + u * d + v * c, s * (.5 + rnd() * .65), h * (.65 + rnd() * .35)]); } };
  for (let i = 0; i < 22; i++) clump(0, rnd() * W, rnd() * W, 70 + rnd() * 100, .65 + rnd() * .35, 4 + rnd() * 4 | 0, 2);      // wydłużone ławice
  for (let i = 0; i < 17; i++) clump(1, rnd() * W, rnd() * W, 95 + rnd() * 125, .55 + rnd() * .45, 4 + rnd() * 5 | 0);         // duże kłęby
  for (let i = 0; i < 26; i++) clump(1, rnd() * W, rnd() * W, 38 + rnd() * 42, .3 + rnd() * .35, 2 + rnd() * 3 | 0);          // małe obłoczki
  for (let i = 0; i < 5; i++) { const x = (i + .2 + rnd() * .6) / 5 * W, z = rnd() * W; clump(2, x, z, 150 + rnd() * 60, .8 + rnd() * .2, 5); clump(2, x, z, 240 + rnd() * 60, .3 + rnd() * .15, 6); }
  for (let i = 0; i < 9; i++) clump(3, rnd() * W, rnd() * W, 190 + rnd() * 170, .5 + rnd() * .35, 5 + rnd() * 4 | 0, 1.5);   // pola drobnych baranków
  for (let l = 0; l < 4; l++) for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
    let v = 0;
    for (const [bx, bz, r, h] of blobs[l]) {
      let dx = Math.abs((i + .5) * cell - bx) % W, dz = Math.abs((j + .5) * cell - bz) % W; dx = Math.min(dx, W - dx); dz = Math.min(dz, W - dz);
      const q = 1 - (dx * dx + dz * dz) / (r * r); if (q > 0) v = Math.max(v, Math.sqrt(q) * h);
    }
    cov[(j * CN + i) * 4 + l] = Math.min(255, v * 255);
  }
  /* kafelkowany szum 3D: odwrócony Worley daje kalafiorowe kłęby */
  const nz = new Uint8Array(NN ** 3);
  const worley = g => {
    const P = []; for (let i = 0; i < g ** 3; i++) P.push([rnd(), rnd(), rnd()]);
    return (x, y, z) => {
      x *= g; y *= g; z *= g; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9;
      for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        const p = P[((Z + c + g) % g) * g * g + ((Y + b + g) % g) * g + (X + a + g) % g], dx = X + a + p[0] - x, dy = Y + b + p[1] - y, dz = Z + c + p[2] - z; m = Math.min(m, dx * dx + dy * dy + dz * dz);
      } return 1 - Math.min(1, Math.sqrt(m));
    };
  };
  const w1 = worley(4), w2 = worley(8);
  for (let k = 0, i = 0; k < NN; k++) for (let j = 0; j < NN; j++) for (let a = 0; a < NN; a++, i++) nz[i] = 255 * Math.min(1, w1(a / NN, j / NN, k / NN) * .68 + w2(a / NN, j / NN, k / NN) * .42);

  const covT = new THREE.DataTexture(cov, CN, CN, THREE.RGBAFormat); covT.wrapS = covT.wrapT = THREE.RepeatWrapping; covT.magFilter = covT.minFilter = THREE.LinearFilter; covT.unpackAlignment = 1; covT.needsUpdate = true;
  const nzT = new THREE.Data3DTexture(nz, NN, NN, NN); nzT.format = THREE.RedFormat; nzT.wrapS = nzT.wrapT = nzT.wrapR = THREE.RepeatWrapping; nzT.magFilter = nzT.minFilter = THREE.LinearFilter; nzT.unpackAlignment = 1; nzT.needsUpdate = true;

  const drift = new THREE.Vector2(), U = {
    dep: { value: null }, cov: { value: covT }, nz: { value: nzT }, ip: { value: new THREE.Matrix4() }, cw: { value: new THREE.Matrix4() }, cp: { value: new THREE.Vector3() },
    sd: { value: new THREE.Vector3(0, 1, 0) }, sc: { value: new THREE.Color() }, ambT: { value: new THREE.Color() }, ambB: { value: new THREE.Color() }, fogc: { value: new THREE.Color() }, dr: { value: drift },
  };
  const VS = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
  const mat = new THREE.ShaderMaterial({
    uniforms: U, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VS, fragmentShader: `
precision highp sampler3D;
varying vec2 v;uniform sampler2D dep,cov;uniform sampler3D nz;uniform mat4 ip,cw;uniform vec3 cp,sd,sc,ambT,ambB,fogc;uniform vec2 dr;
const float B=${CLOUD.base.toFixed(1)},H=${CLOUD.height.toFixed(1)},W=${W.toFixed(1)},SG=${CLOUD.sigma};
vec4 cv(vec3 p){return texture2D(cov,(p.xz+dr)/W);}
${LAYERS.map((l, i) => `const vec4 L${i}=vec4(${l.map(x => x.toFixed(3)).join()});`).join('')}
void ly(float y,float c,vec4 L,inout float d,inout vec4 b){float h=(y-L.x)/L.y;if(h<0.||h>1.||c<.03)return;float e=c-h*.95-(1.-smoothstep(0.,.1,h))*.8;if(e>d){d=e;b=L;}}
// x: gęstość, y: czy w ogóle jest tu jakieś piętro (do przeskakiwania pustki)
vec2 dn(vec3 p,vec4 c){float d=-9.;vec4 b=L1;ly(p.y,c.r,L0,d,b);ly(p.y,c.g,L1,d,b);ly(p.y,c.b,L2,d,b);ly(p.y,c.a,L3,d,b);if(d<-8.)return vec2(0.);if(d<-.05)return vec2(0.,1.);
 vec3 q=vec3(p.x+dr.x,p.y,p.z+dr.y)*b.z;float n=texture(nz,q/170.).r*.66+texture(nz,q/61.).r*.34;return vec2(clamp((d-(1.-n)*.62+b.w)*3.2,0.,1.),1.);}
void main(){
 float z=texture2D(dep,v).r;vec4 q=ip*vec4(v*2.-1.,z*2.-1.,1.);vec3 vp=q.xyz/q.w;float L=z>.99999?1e5:length(vp);vec3 rd=normalize((cw*vec4(vp,0.)).xyz);
 float a=(B-cp.y)/rd.y,b=(B+H-cp.y)/rd.y,t=max(min(a,b),0.),t1=min(max(a,b),min(L,2700.));
 if(abs(rd.y)<1e-4){t=0.;t1=(cp.y>B&&cp.y<B+H)?min(L,2700.):-1.;}
 vec3 col=vec3(0.);float T=1.;
 if(t<t1){
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),mu=dot(rd,sd);
  float ph=.55+.9*pow(max(mu,0.),6.)+1.6*pow(max(mu,0.),40.);
  t+=j*max(6.,t*.04);
  for(int i=0;i<110;i++){
   if(t>t1||T<.02)break;
   float s=max(6.,t*.036);vec3 p=cp+rd*t;vec2 g=dn(p,cv(p));
   if(g.y<.5){t+=s*2.;continue;}
   float d=g.x;
   if(d>.005){
    vec3 p1=p+sd*13.,p2=p+sd*36.;float o=dn(p1,cv(p1)).x*16.+dn(p2,cv(p2)).x*30.;
    float h=clamp((p.y-60.)/330.,0.,1.);
    float li=(exp(-o*SG*1.1)*.8+exp(-o*SG*.25)*.28)*(1.-.55*exp(-d*3.));
    vec3 e=sc*li*ph+mix(ambB,ambT,smoothstep(0.,.75,h));
    float far=smoothstep(500.,2700.,t);e=mix(e,fogc,far*.85);
    float a2=1.-exp(-d*SG*s);a2*=1.-smoothstep(2100.,2700.,t);
    col+=T*a2*e;T*=1.-a2;
   }
   t+=s;
  }
 }
 gl_FragColor=vec4(col,1.-T);
}` });
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  /* okluzja otoczenia z głębi: ciemniej w zaułkach, pod drzewami i autami */
  const aoT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), aoM = new THREE.ShaderMaterial({ uniforms: { dep: U.dep, ip: U.ip, pr: { value: new THREE.Vector2() }, ds: { value: new THREE.Vector2(1, 1) }, asp: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VS, fragmentShader: `
varying vec2 v;uniform sampler2D dep;uniform mat4 ip;uniform vec2 pr;uniform float asp;
uniform vec2 ds;vec3 P(vec2 p){p=(floor(p*ds)+.5)/ds;vec4 q=ip*vec4(p*2.-1.,texture2D(dep,p).r*2.-1.,1.);return q.xyz/q.w;}
void main(){vec3 p=P(v);float D=-p.z;if(D>700.){gl_FragColor=vec4(0.);return;}vec3 n=normalize(cross(dFdx(p),dFdy(p)));float R=mix(1.6,6.,smoothstep(12.,160.,D));float s=clamp(R*pr.y*.5/D,.004,.16);
float a=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),o=0.;
for(int i=0;i<12;i++){float f=(float(i)+.5)/12.,g=a+float(i)*2.39996;vec3 d=P(v+vec2(cos(g)/asp,sin(g))*s*sqrt(f))-p;float l=length(d);o+=max(0.,dot(n,d)/(l+.02)-.12)*smoothstep(R*1.6,R*.3,l);}
gl_FragColor=vec4(min(.62,o/12.*2.1)*smoothstep(700.,380.,D));}` });
  /* powiększenie do pełnej rozdzielczości z uwzględnieniem głębi, żeby krawędź auta nie miała poświaty */
  const up = new THREE.ShaderMaterial({
    uniforms: { cl: { value: rt.texture }, ao: { value: aoT.texture }, aoK: { value: 1 }, dep: U.dep, sz: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2() }, ip: U.ip, cw: U.cw, cp: U.cp, sd: U.sd, cov: U.cov, dr: U.dr, fogc: U.fogc, day: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: VS, fragmentShader: `
varying vec2 v;uniform sampler2D cl,dep,ao,cov;uniform vec2 sz,nf,dr;uniform mat4 ip,cw;uniform vec3 cp,sd,fogc;uniform float aoK,day;
float lz(vec2 p){float z=texture2D(dep,p).r;return nf.x*nf.y/(nf.y-z*(nf.y-nf.x));}
void main(){float d=lz(v);vec2 g=v*sz-.5,b=floor(g),f=g-b;vec4 s=vec4(0.);float w=0.,oc=0.;
 for(int j=-1;j<3;j++)for(int i=-1;i<3;i++){vec2 o=vec2(float(i),float(j)),p=(b+o+.5)/sz;vec2 k=max(1.-abs(o-f)/1.8,0.);float a=k.x*k.y/(.002+abs(lz(p)-d)/max(d,1.))+1e-5;s+=texture2D(cl,p)*a;oc+=texture2D(ao,p).r*a;w+=a;}
 s/=w;oc=oc/w*aoK;float z=texture2D(dep,v).r,T=1.,hz=0.;
 if(z<.99999){vec4 q=ip*vec4(v*2.-1.,z*2.-1.,1.);vec3 vp=q.xyz/q.w,wp=cp+(cw*vec4(vp,0.)).xyz;float L=length(vp);
  vec4 c=texture2D(cov,(wp.xz+sd.xz/max(sd.y,.22)*max(0.,190.-wp.y)+dr)/${W.toFixed(1)}); // cień chmur: rzut wzdłuż promieni słońca
  float sh=(smoothstep(.2,.62,max(c.g,c.b))*.46+smoothstep(.2,.7,c.a)*.14)*day*smoothstep(230.,120.,wp.y);
  T=(1.-oc)*(1.-sh);hz=(1.-exp(-max(0.,L-120.)/2600.))*.3*smoothstep(520.,0.,wp.y);}
 gl_FragColor=vec4(s.rgb+fogc*hz*(1.-s.a),1.-(1.-s.a)*(1.-hz)*T);}` });
  const quad = m => { const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); return s; };
  const s1 = quad(mat), s2 = quad(up), s3 = quad(aoM), oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ---------- gęstość po stronie JS ---------- */
  const tri = (x, y, z) => { // próbka szumu z interpolacją
    x = x * NN - .5; y = y * NN - .5; z = z * NN - .5; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, m = a => ((a % NN) + NN) % NN; let s = 0;
    for (let i = 0; i < 8; i++) { const a = i & 1, b = i >> 1 & 1, c = i >> 2; s += nz[(m(Z + c) * NN + m(Y + b)) * NN + m(X + a)] * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz); } return s / 255;
  };
  const cover = (x, z, l) => { x = (x + drift.x) / cell - .5; z = (z + drift.y) / cell - .5; const X = Math.floor(x), Z = Math.floor(z), fx = x - X, fz = z - Z, m = a => ((a % CN) + CN) % CN, g = (a, b) => cov[(m(b) * CN + m(a)) * 4 + l]; return ((g(X, Z) * (1 - fx) + g(X + 1, Z) * fx) * (1 - fz) + (g(X, Z + 1) * (1 - fx) + g(X + 1, Z + 1) * fx) * fz) / 255; };
  function density(x, y, z) {
    y -= api.lift;
    let d = -9, b = null; for (let l = 0; l < 4; l++) { const L = LAYERS[l], h = (y - L[0]) / L[1]; if (h < 0 || h > 1) continue; const c = cover(x, z, l); if (c < .03) continue; const e = c - h * .95 - (1 - smooth(0, .1, h)) * .8; if (e > d) { d = e; b = L; } }
    if (d < -.05) return 0; const k = b[2], a = (x + drift.x) * k, q = y * k, e = (z + drift.y) * k, n = tri(a / 170, q / 170, e / 170) * .66 + tri(a / 61, q / 61, e / 61) * .34;
    return Math.min(1, Math.max(0, (d - (1 - n) * .62 + b[3]) * 3.2));
  }
  /* przezroczystość odcinka: 1 = czysto, 0 = nic nie widać */
  function through(a, b, max = 40) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz) || 1; let t0 = 0, t1 = 1;
    if (Math.abs(dy) > .01) { const p = (CLOUD.base + api.lift - a.y) / dy, q = (CLOUD.base + api.lift + CLOUD.height - a.y) / dy; t0 = Math.max(0, Math.min(p, q)); t1 = Math.min(1, Math.max(p, q)); } else if (a.y < CLOUD.base + api.lift || a.y > CLOUD.base + api.lift + CLOUD.height) return 1;
    if (t1 <= t0) return 1; const n = Math.min(max, Math.ceil((t1 - t0) * L / 9)), s = (t1 - t0) / n; let o = 0;
    for (let i = 0; i < n; i++) { const t = t0 + (i + .5) * s; o += density(a.x + dx * t, a.y + dy * t, a.z + dz * t); } return Math.exp(-o * s * L * CLOUD.sigma);
  }
  const api = {
    on: true, ao: true, lift: 0, // lift: o ile wyżej zaczynają się chmury nad miastem na wzniesieniu
    scale: low ? .3 : .5, density, through, drift, cover,
    update(dt) { drift.x -= dt * 4; drift.y += dt * 1.6; },
    setTime(t) { U.sd.value.copy(sun.dir); const k = t.st ? .55 : t.sun[1] > .5 ? .66 : .56; U.sc.value.copy(sun.color).multiplyScalar(sun.intensity * k); const top = new THREE.Color(t.h[0]), bot = new THREE.Color(t.fog); U.ambT.value.copy(top).multiplyScalar(t.st ? .1 : t.sun[1] > .5 ? .66 : .45); U.ambB.value.copy(bot).lerp(new THREE.Color(t.top), .35).multiplyScalar(t.st ? .35 : .42); U.fogc.value.set(t.fog); up.uniforms.day.value = t.st ? .35 : 1; },
    /* wywołać po narysowaniu sceny do `target` (z teksturą głębi) */
    render(renderer, target, cam) {
      if (!api.on) return; const w = Math.max(2, target.width * api.scale | 0), h = Math.max(2, target.height * api.scale | 0); if (rt.width != w || rt.height != h) { rt.setSize(w, h); aoT.setSize(w, h); up.uniforms.sz.value.set(w, h); }
      U.dep.value = target.depthTexture; up.uniforms.aoK.value = api.ao ? 1 : 0; aoM.uniforms.pr.value.set(cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]); aoM.uniforms.asp.value = cam.aspect; aoM.uniforms.ds.value.set(target.width, target.height); U.ip.value.copy(cam.projectionMatrixInverse); U.cw.value.copy(cam.matrixWorld); U.cp.value.setFromMatrixPosition(cam.matrixWorld); U.cp.value.y -= api.lift; up.uniforms.nf.value.set(cam.near, cam.far);
      if (api.ao) { renderer.setRenderTarget(aoT); renderer.render(s3, oc); } renderer.setRenderTarget(rt); renderer.render(s1, oc); renderer.setRenderTarget(target); const ac = renderer.autoClear; renderer.autoClear = false; renderer.render(s2, oc); renderer.autoClear = ac;
    },
  };
  return api;
}
