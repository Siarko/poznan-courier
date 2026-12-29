import {MD} from '../game/city/bridge-data.js';
const W=(k,u,v,h,u2,v2,y2)=>{const m=MD[k],c=m.a,L=(u,v)=>[m.x+u*c[0]-v*c[1],m.z+u*c[1]+v*c[0]],a=L(u,v),b=L(u2,v2);return[a[0],h,a[1],b[0],y2,b[1]]};
const V=(x,z,d=16,h=5,a=.6)=>[x+Math.cos(a)*d,h,z+Math.sin(a)*d,x,1,z];
export const VIEWS={p1:[-1530,7,645,-1450,12,622],p2:W('rocha',-48,58,20,0,0,14),p3:[1380,14,1040,1395,6,1135],p4:W('berd1',-30,62,20,10,0,13),p5:V(-1035,1515,24,9),p6:V(60,-1330,34,6,2.2),q1:W('berd1',-108,3,4,-40,0,6),q2:W('teatralny',-30,14,16,0,0,8)};
