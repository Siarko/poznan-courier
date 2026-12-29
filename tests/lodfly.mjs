import {pre} from './pre.mjs';
// cost of picking levels in a fast flight, then two frames 1 m apart to spot anything that pops
export default async({p,shot})=>{await pre(p);await p.evaluate("game.setTime(0);game.combat.begin('free');run(.3,{});game.clouds.on=false;0");
const at=(x,h)=>`(()=>{const g=game;air(${x},${h},500,60,0,-25);g.cam.up.set(0,1,0);g.cam.position.copy(g.st.p).addScaledVector(g.f,-8);g.cam.position.y+=3;g.cam.lookAt(g.st.p.clone().addScaledVector(g.f,20));g.cam.updateMatrixWorld()})()`;
for(let i=0;i<400;i++){const s=await p.evaluate("(()=>{for(let i=0;i<4;i++)game.city.update(-1200,500,0,0,true);const s=game.city.stats();return s.inFlight+s.queued})()");if(i>60&&!s)break;await p.waitForTimeout(8)}
const T=[];for(let i=0;i<220;i++){await p.evaluate(at(-1300+i*1.85,110)+";for(let i=0;i<2;i++)game.city.update(game.st.p.x,game.st.p.z,102,-42)");T.push(await p.evaluate("(()=>{const o=game.city.lod;let t=0;game.city.lod=(...a)=>{const s=performance.now();o(...a);t+=performance.now()-s};game.visuals(1/60);game.city.lod=o;return t})()"))}
T.sort((a,b)=>a-b);console.log('lod ms: mean',(T.reduce((a,b)=>a+b)/T.length).toFixed(2),'p95',T[T.length*.95|0].toFixed(2),'max',T.at(-1).toFixed(2));
for(const[n,x]of[['a',-900],['b',-898.7],['c',-880]]){await p.evaluate(at(x,60));await shot('fly_'+n)}};
