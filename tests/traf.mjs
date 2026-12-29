import {pre} from './pre.mjs';import {tools} from './lib2.mjs';
export default async(q)=>{const{p}=q;await pre(p);const L=await tools(q);await p.evaluate("game.cars.load");
for(const t of [0,1,2]){await p.evaluate(`game.setTime(${t})`);await L.V('traf_'+t,-1330,75,330,-1450,0,60,{t:900});console.log(t,await p.evaluate("JSON.stringify([game.cars.err,game.cars.stats()])"));}};
