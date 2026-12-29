import * as THREE from 'three';

/* sun: direction, c: its colour, i: intensity; top, mid, hor: sky gradient, sc: glow around the sun; h: sky light, ground light, intensity;
   lit: signs, em: windows, ex: exposure, env: reflections, st: stars, hr: hour for the traffic */
export const TIMES=[
  {n:'Złota godzina',hr:16,sun:[-.72,.27,.5],c:0xffbd82,i:4.5,top:'#3c6a9c',mid:'#e2a873',hor:'#ffb673',sc:'#ff9a48',h:['#b4c0e6','#8a6b58',1.35],lit:.95,em:.16,ex:.9,fog:'#efc09a',env:.75,st:0},
  {n:'Południe',hr:12,sun:[.35,.86,.35],c:0xfff3df,i:3.9,top:'#1e63ad',mid:'#6fb0dc',hor:'#cfe4ea',sc:'#fff0cc',h:['#d6ecff','#8a7a58',1.5],lit:.72,em:0,ex:.86,fog:'#c3dbe3',env:.8,st:0},
  {n:'Noc',hr:23,sun:[.4,.55,-.5],c:0x8fa8ff,i:.85,top:'#050a1e',mid:'#101c3e',hor:'#33305a',sc:'#5a6aa8',h:['#6a7cc0','#2a2436',.75],lit:1.5,em:1.35,ex:1.1,fog:'#262648',env:.9,st:1},
];

export function createSky({ renderer, scene }) {
  const sun=new THREE.DirectionalLight(0xffffff,3), hemi=new THREE.HemisphereLight(0xffffff,0x554433,1);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-130,right:130,top:130,bottom:-130,near:10,far:900});sun.shadow.bias=-.0004;sun.shadow.normalBias=.35;
  scene.add(sun,sun.target,hemi);
  /* lights are on both layers: a pass with a different set of lights makes three.js rebuild the parameters of every lit material */
  sun.layers.enable(1);hemi.layers.enable(1);
  const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{top:{value:new THREE.Color()},mid:{value:new THREE.Color()},hor:{value:new THREE.Color()},sunc:{value:new THREE.Color()},sd:{value:new THREE.Vector3(0,1,0)},time:{value:0},stars:{value:0},cl:{value:1}},
vertexShader:`varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:`varying vec3 d;uniform vec3 top,mid,hor,sunc,sd;uniform float time,stars,cl;
float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,mid,smoothstep(0.,.22,y));c=mix(c,top,smoothstep(.12,.7,y));
float s=max(dot(v,sd),0.);c+=sunc*(pow(s,900.)*6.+pow(s,60.)*.35+pow(s,7.)*.28);
if(v.y>.02){vec2 p=v.xz/(v.y+.12)*1.7+time*.006;float f=n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.15+n(p*9.)*.08;float k=smoothstep(.5,.78,f)*smoothstep(.02,.2,v.y)*cl;c=mix(c,mix(mid*.8,hor+sunc*.35,smoothstep(.45,.85,1.25-f+s*.3)),k*.8);
c+=stars*step(.9978,fract(sin(dot(floor(v.xz/(v.y+.4)*230.),vec2(12.9898,78.233)))*43758.5453))*(1.-k);}
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
  const sky=new THREE.Mesh(new THREE.SphereGeometry(5500,32,20),skyMat);sky.frustumCulled=false;sky.renderOrder=-1;scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer), U = skyMat.uniforms;
  return {
    sun, hemi, sky,
    setTime(t) {
      const d = new THREE.Vector3(...t.sun).normalize(); U.sd.value.copy(d); U.top.value.set(t.top); U.mid.value.set(t.mid); U.hor.value.set(t.hor); U.sunc.value.set(t.sc); U.stars.value = t.st; U.cl.value = t.st ? .35 : 1;
      sun.color.set(t.c); sun.intensity = t.i; sun.dir = d; hemi.color.set(t.h[0]); hemi.groundColor.set(t.h[1]); hemi.intensity = t.h[2]; scene.fog?.color.set(t.fog); renderer.toneMappingExposure = t.ex;
      const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat); s.add(m); const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const rt = pmrem.fromScene(s, 0, .1, 100); renderer.toneMapping = tm; scene.environment = rt.texture; scene.environmentIntensity = t.env;
    },
    follow(eye, time) { sky.position.copy(eye); U.time.value = time; },
    /* centre of the shadows */
    aim(p) { sun.target.position.copy(p); sun.position.copy(p).addScaledVector(sun.dir, 420); },
  };
}
