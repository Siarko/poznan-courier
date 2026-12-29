import {pre} from './pre.mjs';
/* Flight at low speed. "untouched" prints a fingerprint of manoeuvres that never use S: it must not change between versions. */
export default async({p})=>{await pre(p);await p.evaluate(`game.combat.begin('free');
window.start=(kmh,y=400)=>{air(3000,y,0,0,0,kmh/3.6);Object.assign(game.st,{bst:0,steer:0,pitch:0,yaw:0,near:false});game.st.w.set(0,0,0)};
window.fly=(kmh,plan)=>{start(kmh);const s=game.st,o=[];for(const[t,i,n]of plan){const y=s.p.y;run(t,i);o.push((n||'')+' '+(s.v.length()*3.6).toFixed(1)+' km/h, nose '+(Math.asin(game.f.y)*57.3).toFixed(0)+'°, bank '+(Math.atan2(-game.r.y,game.u.y)*57.3).toFixed(0)+'°, climb '+((s.p.y-y)/t).toFixed(1)+' m/s')}return o.join('\\n   ')};
// keeps altitude with the pitch input only, like a player tapping the arrows
window.level=(kmh,pre,i,T,bank=0)=>{start(kmh);const s=game.st;for(const[t,j]of pre)run(t,j);const y0=s.p.y;let lo=1e9,hi=0,dy=0;for(let k=0;k<T*60;k++){const want=Math.max(-.3,Math.min(.75,(y0-s.p.y)*.02-s.v.y*.06+.25)),e=want-Math.asin(game.f.y)-s.w.dot(game.r)*.35,b=Math.atan2(-game.r.y,game.u.y);const y=s.p.y;run(1/60,{...i,pitch:Math.max(-1,Math.min(1,e*4)),steer:bank?Math.max(-1,Math.min(1,(bank-b)*2)):0});const v=s.v.length()*3.6;if(k>T*20){lo=Math.min(lo,v);hi=Math.max(hi,v)}dy=Math.max(dy,Math.abs(s.p.y-y0))}return 'speed '+lo.toFixed(0)+'-'+hi.toFixed(0)+' km/h, altitude off by up to '+dy.toFixed(1)+' m, end nose '+(Math.asin(game.f.y)*57.3).toFixed(0)};0`);
const go=async(n,e)=>console.log(n+'\n   '+await p.evaluate(e));
const U={idle:[120,[[20,{}]]],gas:[120,[[12,{gas:1}]]],turbo:[150,[[6,{gas:1,boost:1}],[6,{}]]],'turbo without gas':[150,[[6,{boost:1}],[6,{}]]],turn:[180,[[1,{steer:1}],[4,{steer:.2,pitch:.6}],[3,{}]]],climb:[200,[[2,{pitch:.7,gas:1}],[4,{gas:1}],[4,{}]]],dive:[200,[[2,{pitch:-.7}],[4,{}],[3,{pitch:.8}]]],stall:[60,[[8,{}]]]};
for(const n in U)await go('untouched '+n,`fly(${U[n][0]},${JSON.stringify(U[n][1])})`);
for(const v of[200,100,70])await go('brake from '+v,`fly(${v},[[1,{gas:-1},'S 1 s'],[1,{gas:-1},'S 2 s'],[1,{},'released 1 s'],[2,{},'released 3 s'],[5,{},'released 8 s'],[2,{gas:1},'W 2 s'],[2,{},'released after W']])`);
for(const v of[110,90,70,60,50,40])await go('hold altitude after S at '+v,`level(${v},[[.1,{gas:-1}]],{},15)`);
for(const v of[110,90,75,65,55,45])await go('hands off after S at '+v,`fly(${v},[[.1,{gas:-1}],[2,{}],[3,{}],[10,{}],[15,{}]])`);
await go('banked 35° after S at 90',`level(90,[[.1,{gas:-1}]],{},10,.6)`);
await go('S then dive',`fly(110,[[1,{gas:-1}],[2,{pitch:-.6}],[3,{}],[3,{pitch:.7}],[6,{}]])`);
await go('S then climb',`fly(120,[[.5,{gas:-1}],[2,{pitch:.6}],[4,{}]])`);
await go('S then short nose up, then hands off',`fly(90,[[.2,{gas:-1}],[.6,{pitch:.6}],[2,{}],[6,{}]])`);
await go('turn at held speed',`fly(90,[[.2,{gas:-1}],[1,{steer:.5}],[4,{steer:.1,pitch:.3}],[2,{}],[6,{}]])`);
await go('S held to the ground',`fly(110,[[2,{gas:-1}],[2,{gas:-1}],[2,{gas:-1}],[4,{gas:-1}]])`);
await go('landing: S from 20 m at 100 km/h',`(()=>{const x=3000,z=0;let o=[];start(100,game.terrainH(x,z)+20);const s=game.st;for(let i=0;i<14;i++){const h=s.p.y-game.groundH(s.p.x,s.p.z,s.p.y),vy=s.v.y;o.push(i+' s: '+h.toFixed(1)+' m, '+(s.v.length()*3.6).toFixed(0)+' km/h, '+vy.toFixed(1)+' m/s, cushion '+s.near);run(1,{gas:-1})}return o.join('\\n   ')})()`);
await go('S then turbo',`fly(110,[[1,{gas:-1}],[2,{boost:1,gas:1}],[2,{}]])`);
await go('S held 10 s, nose up',`fly(110,[[3,{gas:-1,pitch:.4}],[3,{gas:-1,pitch:.4}],[4,{gas:-1,pitch:.4}]])`);
};
