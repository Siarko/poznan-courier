import {pre} from './pre.mjs';
import {FLEET,KINDS} from '../game/city/fleet.js';
export default async({p,ev,shot})=>{await pre(p);await p.evaluate("game.cars.load");await p.evaluate("game.setTime("+(process.env.T||0)+");game.combat.begin('free');game.clouds.on=false;0");
const total=[0,1,2,3].map(r=>KINDS.reduce((s,k)=>s+FLEET[k].share[r],0));console.log('share sums per road class',total.map(v=>v.toFixed(1)).join(' '));
await p.evaluate(()=>{const g=game,c=g.cars,K=1.3;window.parade=(list,gap,turn=0,Y=200)=>{c.cars.length=0;let x=0;g.st.p.set(0,Y*K+30,-40);g.st.v.set(0,0,0);list.forEach(([m,w],i)=>{x+=w/2+gap/2;const s=turn?-1:1;c.cars.push({e:{p:[x,Y,-20*s,x,Y,20*s],l:[0,40],n:2,L:40,c:3,w:0,one:8,i:-1-i},d:1,s:20,v:0,m,ln:false,col:g.scene.fog?.color.clone().set(['#a5362c','#2f5a84','#f1ede6','#e0b13c'][i%4]),vm:0,u:{},u2:{},nx:null,w:9,x,y:Y,z:0,a:0});x+=w/2+gap/2});c.update(0);return x};
window.look=(x,y,z,tx,ty,tz,f)=>{const a=g.cam;a.up.set(0,1,0);a.fov=f;a.updateProjectionMatrix();a.position.set(x*K,y*K,z*K);a.lookAt(tx*K,ty*K,tz*K);a.updateMatrixWorld()}});
const groups={small:KINDS.filter(k=>FLEET[k].length<5),large:KINDS.filter(k=>FLEET[k].length>=5)},size=l=>JSON.stringify(l.map(k=>[k,FLEET[k].width]));
for(const[n,l]of Object.entries(groups))for(const turn of[0,1])await shot(`fleet_${n}_${turn?'back':'front'}`,`(()=>{const x=parade(${size(l)},1.6,${turn});look(x/2-${n=='small'?9:12},${n=='small'?207:210},${n=='small'?17:25},x/2,200.6,0,${n=='small'?50:46})})()`);
for(const k of KINDS){const f=FLEET[k],r=await p.evaluate(([k,w,L])=>{const g=game,c=g.cars,K=1.3,out=[];const alive=()=>c.cars.some(q=>q.m==k&&q.e.i==-1&&!q.gone),fresh=()=>{parade([[k,w]],0);return c.cars[0]};
 let q=fresh();const inside=c.hitAt(q.x*K,201*K,(L/2-.2)*K),outside=c.hitAt(q.x*K,201*K,(L/2+.6)*K);let n=0;while(alive()&&n<50){c.shot(q.x*K,200.9*K,0);n++}
 const d=g.combat.debris.list.length;let v=0;for(v=5;v<30;v++){fresh();c.boxes[0]?.hit(v);if(!alive())break}q=fresh();const blast=c.blast(g.V(q.x*K,201*K,(L/2+1)*K),4);return[inside,outside,n,v,blast,d]},[k,f.width,f.length]);console.log(k.padEnd(10),'inside/outside',r[0],r[1],'shots',r[2],'crash m/s',r[3],'blast',r[4],'debris',r[5])}
};
