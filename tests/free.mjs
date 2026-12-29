import {pre} from './pre.mjs';
/* Free camera through real keys and frames: the chase waits, the city follows the camera, a copied place comes back exactly.
   PART=play|link runs one half. Drawing is off except for screenshots, because software rendering takes seconds per frame. */
export default async({p})=>{await pre(p);let bad=0;const ok=(n,v,info='')=>{if(!v)bad++;console.log(v?'ok  ':'FAIL',n,info)},is=e=>p.evaluate(e),frames=(n,ms=50)=>p.evaluate(`(async()=>{for(let i=0;i<${n};i++){tick.t=(tick.t||performance.now())+${ms};game.frame(tick.t);await new Promise(r=>setTimeout(r,8))}})()`);
const init=()=>is('window.tick={};window.requestAnimationFrame=()=>0;addEventListener(\'copy\',e=>window.link=e.clipboardData.getData(\'text/plain\'));{const R=game.renderer,o=R.render;R.render=function(...a){if(window.drawing)o.apply(this,a)}};0'),part=n=>!process.env.PART||process.env.PART==n,
pic=async n=>{await is('window.drawing=1;0');await frames(1);await p.screenshot({path:'output/free_'+n+'.jpg',type:'jpeg',quality:85});await is('window.drawing=0;0')};
await init();
const car=()=>is('JSON.stringify([game.st.p,game.st.v,game.combat.S.time,game.combat.S.foes.map(e=>e.p)])'),settle=async()=>{for(let i=0;i<400;i++){await frames(2);if(await is('game.city.progress(game.cam.position.x,game.cam.position.z,700)')>=1)return true}return false};
if(part('play')){await p.keyboard.down('KeyW');await frames(30);await p.keyboard.up('KeyW');const before=await car(),pos0=await is('game.cam.position.toArray()');
await p.keyboard.press('KeyK');await frames(2);ok('K turns it on',await is('game.free.on'));ok('starts where the game camera was',Math.hypot(...(await is('game.cam.position.toArray()')).map((a,i)=>a-pos0[i]))<3);
await p.keyboard.down('KeyW');await frames(20);await p.keyboard.up('KeyW');await p.keyboard.down('KeyE');await frames(20);await p.keyboard.up('KeyE');const pos1=await is('game.cam.position.toArray()');ok('W and E fly',pos1[1]-pos0[1]>15&&Math.hypot(pos1[0]-pos0[0],pos1[2]-pos0[2])>15,pos1.map(Math.round).join());
const y0=await is('game.free.place()');await p.mouse.move(400,300);await p.mouse.down();await p.mouse.move(560,360,{steps:4});await p.mouse.up();await frames(2);const y1=await is('game.free.place()');ok('drag looks around',y0.split(',')[3]!=y1.split(',')[3]&&+y1.split(',')[4]<+y0.split(',')[4],y0+' -> '+y1);ok('drag does not fire',await is('!game.combat.S.trig&&!game.combat.S.shots.some(s=>s.mine)'));
const s0=await is('game.free.speed');await p.mouse.wheel(0,-100);await p.waitForTimeout(100);ok('wheel changes speed',await is('game.free.speed')>s0);await p.keyboard.press('KeyR');await p.keyboard.press('KeyF');ok('car and chase wait',before==await car());
await p.keyboard.press('Control+KeyC');const link=await is('link');ok('Ctrl+C copies a link',link=='http://x.test/#poznan='+await is('game.free.place()'),link);
await is("game.openPlace({world:'poznan',x:-1050,y:45,z:-80,heading:120,pitch:-14})");ok('city loads around the camera',await settle());await frames(40);const near=await is('game.cars.cars.filter(c=>Math.hypot(c.x+1050,c.z+80)<560).length');ok('traffic follows',near>20,near);
await pic('far');
await p.keyboard.press('Control+KeyV');await frames(2);ok('Ctrl+V returns',link.endsWith('='+await is('game.free.place()')),await is('game.free.place()'));
await is("game.openPlace({x:4000,y:60,z:-3000,heading:0,pitch:-20})");await settle();ok('car still waits',before==await car());
await p.keyboard.press('Escape');for(let i=0;i<400;i++){await frames(1);if(await is('game.combat.S.time')!=JSON.parse(before)[2])break}
ok('Esc returns to the game',await is('!game.free.on&&!game.combat.S.over&&game.city.progress(game.st.p.x,game.st.p.z,500)>=1'));ok('the car is where it was',await is(`Math.hypot(game.st.p.x-(${JSON.parse(before)[0].x}),game.st.p.z-(${JSON.parse(before)[0].z}))`)<8);await frames(20);await pic('back');
}
if(part('link')){await p.goto('about:blank');await p.goto('http://x.test/#poznan=30,12,-15,200,-10');await p.waitForFunction(()=>window.game?.free.on,null,{timeout:120000});ok('a link opens the place',await is('game.free.place()')=='30,12,-15,200,-10',await is('game.free.place()'));await init();await settle();await frames(10);await pic('link');
}
console.log(bad?bad+' FAILED':'all ok')};
