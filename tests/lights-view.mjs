import {pre} from './pre.mjs';import {tools} from './lib2.mjs';import fs from 'fs';
// F: views as in spot.mjs; S: seconds of traffic before the shot, one shot for each value
export default async q=>{const{p}=q;await pre(p);await p.setViewportSize({width:1440,height:810});const L=await tools(q);await p.evaluate("game.cars.load.then(()=>game.setTime(+"+(process.env.T||0)+"))");await p.evaluate("game.combat.begin('free');run(.3,{})");
const V=JSON.parse(fs.readFileSync(process.env.F,'utf8')),w=(process.env.W||Object.keys(V).join(',')).split(',');for(const n of w)for(const s of (process.env.S||'60').split(','))await L.V('lights_'+n+'_'+s,...V[n],{fov:55,t:s*30});console.log(await p.evaluate("''+game.city.err+' '+game.cars.err"))};
