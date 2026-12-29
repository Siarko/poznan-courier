export const pre=p=>p.evaluate(()=>{game.inp.yaw=0;const _r=run;window.run=(s,i,l)=>_r(s,{yaw:0,...i},l);const _s=shot;window.shot=()=>{game.combat.drawParts(1/60);game.combat.overlay();game.combat.hud();return _s()};
window.air=(x,y,z,vx,vy,vz)=>{game.place(0,0,0);game.st.p.set(x,y,z);game.st.fly=true;game.st.tr=1;game.st.v.set(vx,vy,vz);game.st.q.setFromAxisAngle(game.V(0,1,0),Math.atan2(vx,vz));game.basis();};
window.quiet=()=>{const S=game.combat.S;game.combat.begin('chase');S.calm=1e9;S.state='calm';};});
