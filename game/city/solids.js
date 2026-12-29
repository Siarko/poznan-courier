/* Solid things as city.near() returns them: a box turned by (c, s), a building with an outline (rings) or a voxel model (vx). */
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
/* rings [x,z,x,z…]; every ring after the first is a courtyard */
export function polyIn(b,x,z){let c=false;for(const q of b.rings)for(let i=0,j=q.length-2;i<q.length;j=i,i+=2)if((q[i+1]>z)!=(q[j+1]>z)&&x<(q[j]-q[i])*(z-q[i+1])/(q[j+1]-q[i+1])+q[i])c=!c;return c}
const EDGE={d:0,x:0,z:0};
export function polyEdge(b,x,z){let m=1e9;for(const q of b.rings)for(let i=0,j=q.length-2;i<q.length;j=i,i+=2){const dx=q[i]-q[j],dz=q[i+1]-q[j+1],t=clamp(((x-q[j])*dx+(z-q[j+1])*dz)/(dx*dx+dz*dz||1),0,1),a=q[j]+dx*t,c=q[j+1]+dz*t,d=(x-a)**2+(z-c)**2;if(d<m){m=d;EDGE.x=a;EDGE.z=c}}EDGE.d=Math.sqrt(m);return EDGE}
export const inBox=(b,x,z,m)=>x>b.x0-m&&x<b.x1+m&&z>b.z0-m&&z<b.z1+m;
export const topY=(b,lz)=>b.ya==null?b.y1:b.ya+(b.yb-b.ya)*clamp((lz/b.hz+1)/2,0,1);
/* m: margin around the thing, landmarks: city.lm */
export function hits(b,x,y,z,m,landmarks){if(b.vx)return y>b.y0&&y<b.y1&&landmarks.solid(b.vx,x,y,z,m);if(b.rings)return y>b.y0-m&&y<b.y1+m&&inBox(b,x,z,m)&&(polyIn(b,x,z)||m>0&&polyEdge(b,x,z).d<m);const dx=x-b.x,dz=z-b.z,lz=dx*b.s+dz*b.c;return y>b.y0-m&&y<topY(b,lz)+m&&Math.abs(dx*b.c-dz*b.s)<b.hx+m&&Math.abs(lz)<b.hz+m}
