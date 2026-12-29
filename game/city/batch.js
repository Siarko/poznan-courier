import * as THREE from 'three';

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z), color=c=>new THREE.Color(c);
/* collects coloured triangles into one geometry */
export class Batch{constructor(){this.random=Math.random;this.p=[];this.n=[];this.u=[];this.c=[];this.i=[]}
 geom(g,m,c){const o=this.p.length/3,P=g.attributes.position,Q=g.attributes.normal,U=g.attributes.uv,nm=new THREE.Matrix3().getNormalMatrix(m),v=V();c=color(c);
  for(let k=0;k<P.count;k++){v.fromBufferAttribute(P,k).applyMatrix4(m);this.p.push(v.x,v.y,v.z);v.fromBufferAttribute(Q,k).applyMatrix3(nm).normalize();this.n.push(v.x,v.y,v.z);this.u.push(U?U.getX(k):0,U?U.getY(k):0);this.c.push(c.r,c.g,c.b)}
  if(g.index)for(const k of g.index.array)this.i.push(k+o);else for(let k=0;k<P.count;k++)this.i.push(k+o);return this}
 quad(a,b,c,d,co,uv=[0,0,1,0,1,1,0,1]){const o=this.p.length/3,n=V().crossVectors(b.clone().sub(a),d.clone().sub(a)).normalize();co=co.isColor?co:color(co);[a,b,c,d].forEach(v=>{this.p.push(v.x,v.y,v.z);this.n.push(n.x,n.y,n.z);this.c.push(co.r,co.g,co.b)});this.u.push(...uv);this.i.push(o,o+1,o+2,o,o+2,o+3);return this}
 box(x,y,z,sx,sy,sz,c,yaw=0,tw=0,th=1){ // y = bottom; tw,th = facade tile size in metres
  const C_=Math.cos(yaw),S_=Math.sin(yaw),P=(a,b,d)=>V(x+a*C_+d*S_,b,z-a*S_+d*C_),X=sx/2,Z=sz/2,T=y+sy;c=c.isColor?c:color(c);
  const rnd=this.random,uv=l=>{if(!tw)return;const u=Math.max(1,Math.round(l/tw*8))/8,v=Math.max(1,Math.round(sy/th*8))/8,o=(rnd()*8|0)/8,q=(rnd()*8|0)/8;return[o,q,o+u,q,o+u,q+v,o,q+v]};
  this.quad(P(-X,y,Z),P(X,y,Z),P(X,T,Z),P(-X,T,Z),c,uv(sx)).quad(P(X,y,-Z),P(-X,y,-Z),P(-X,T,-Z),P(X,T,-Z),c,uv(sx));
  this.quad(P(X,y,Z),P(X,y,-Z),P(X,T,-Z),P(X,T,Z),c,uv(sz)).quad(P(-X,y,-Z),P(-X,y,Z),P(-X,T,Z),P(-X,T,-Z),c,uv(sz));
  if(!tw){this.quad(P(-X,T,Z),P(X,T,Z),P(X,T,-Z),P(-X,T,-Z),c);if(y>8)this.quad(P(-X,y,-Z),P(X,y,-Z),P(X,y,Z),P(-X,y,Z),c)}return this}
 build(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));g.setIndex(this.i);return g}}
export const M4=(x,y,z,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx)=>new THREE.Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),V(sx,sy,sz));
export const CYL=new THREE.CylinderGeometry(1,1,1,12);
