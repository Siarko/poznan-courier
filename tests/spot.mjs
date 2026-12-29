import {pre} from './pre.mjs';import {tools} from './lib2.mjs';import fs from 'fs';
// F: file with {name:[x,y,z, tx,ty,tz]}: camera and target in metres, y above ground
export default async q=>{const{p}=q;await pre(p);const L=await tools(q);await p.evaluate("game.setTime(+"+(process.env.T||1)+");game.combat.begin('free');run(.3,{})");
const S=JSON.parse(fs.readFileSync(process.env.F,'utf8')),w=(process.env.W||Object.keys(S).join(',')).split(',');for(const n of w)await L.V((process.env.P||'spot_')+n,...S[n],{fov:62,t:30});console.log(await p.evaluate("''+game.city.err"))};
