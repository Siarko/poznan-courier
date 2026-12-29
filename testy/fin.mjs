import {pre} from './pre.mjs';import {tools} from './lib2.mjs';import {botInit} from './bot.mjs';
export default async(q)=>{const{p,ev,shot}=q;await pre(p);const L=await tools(q);await botInit(p);await p.evaluate("game.cars.load");await p.evaluate("game.setTime(1);game.courier.wipe()");
for(const [j,go] of [[0,1],[1,1],[2,1]]){await p.evaluate(`game.courier.save.n=${j};game.combat.begin('courier');game.courier.begin(${j});0`);await L.fill(...await p.evaluate("[game.st.p.x,game.st.p.z]"),700);await p.waitForTimeout(300);await p.click('#j-go');
if(j==1){await p.evaluate("run(1,{});0");await shot('f0',"(()=>{game.camera(1/60);game.visuals(1/60);game.courier.drawNav(1/60);game.combat.overlay()})()");console.log('turbo zablokowane',await p.evaluate("JSON.stringify([game.combat.S.noBoost,game.combat.boost(1),game.courier.save.gat,game.courier.save.turbo])"))}
for(let i=0;i<14;i++)await p.evaluate("bot(.5,{V:14});0");
// przeskok w poblize celu
await L.fill(...await p.evaluate("[game.courier.J.gb.ex*1.3,game.courier.J.gb.ez*1.3]"),700);
await p.evaluate(`(()=>{const g=game,J=g.courier.J;J.prog=J.path.L-130;const a=g.courier.along(J.path,J.prog);g.place(a[0]*1.3,a[2]*1.3,Math.atan2(a[3],a[4]));g.st.p.y=g.groundH(a[0]*1.3,a[2]*1.3,a[1]*1.3+1.5)+.6;J.bl=[];BT.sk=0;return 0})()`);
let r;for(let i=0;i<60;i++){r=await p.evaluate("(()=>{for(let i=0;i<4;i++)game.city.update(game.st.p.x,game.st.p.z,0,0,true);game.combat.S.hp=80;bot(.5,{V:16});const J=game.courier.J;return[J.state,J.time|0,J.left|0,(game.st.v.length()*3.6)|0,J.gb.open.toFixed(2),game.combat.S.foes.filter(e=>!e.dead).length]})()");if(i%6==0||r[0]!='run')console.log(j,...r);if(r[0]=='in'&&!q['s'+j]){q['s'+j]=1;await p.evaluate("bot(.35);0");await shot('f'+(j+1),"(()=>{game.camera(1/60);game.visuals(1/60);game.courier.drawNav(1/60)})()")}if(r[0]=='done'||r[0]=='fail')break;await p.waitForTimeout(8)}
console.log(await p.evaluate("document.getElementById('over').innerText.replace(/\\n+/g,' | ').slice(0,260)"))}};
