// software rendering has no GPU timer, so a fake one checks that the queries never overlap
const fakeTimer = () => { const P = WebGL2RenderingContext.prototype, o = { ...Object.fromEntries(['getExtension', 'beginQuery', 'endQuery', 'getQueryParameter', 'getParameter'].map(k => [k, P[k]])) }, T = new Map(); let cur = null;
  P.getExtension = function (n) { return n == 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB } : o.getExtension.call(this, n); };
  P.beginQuery = function (t, q) { if (t != 0x88BF) return o.beginQuery.call(this, t, q); if (cur) throw new Error('nested query'); cur = q; T.set(q, performance.now()); };
  P.endQuery = function (t) { if (t != 0x88BF) return o.endQuery.call(this, t); if (!cur) throw new Error('query was not open'); T.set(cur, performance.now() - T.get(cur)); cur = null; };
  P.getQueryParameter = function (q, k) { return T.has(q) ? k == this.QUERY_RESULT ? T.get(q) * 1e6 : true : o.getQueryParameter.call(this, q, k); };
  P.getParameter = function (k) { return k == 0x8FBB ? false : o.getParameter.call(this, k); }; };
export default async ({ p, ev }) => {
  await p.evaluate(`(${fakeTimer})()`); await p.setViewportSize({ width: 320, height: 180 });
  await p.evaluate(`game.combat.begin('free');window.K0=[game.renderer.render,game.renderer.shadowMap.render,game.cars.update,game.city.tick,game.combat.update];requestAnimationFrame(game.frame);0`);
  // SwiftShader is far too slow for a steady frame time, so draw calls are skipped here
  await p.evaluate("for(const k of ['drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced'])WebGL2RenderingContext.prototype[k]=()=>{};0");
  await p.waitForTimeout(3000); await p.keyboard.press('b'); await p.waitForFunction(() => game.prof?.frames > 120, null, { timeout: 60000 });
  await p.evaluate("(()=>{const u=game.cars.update;let n=0;game.cars.update=function(d){if(n++%40==39){const t=performance.now();while(performance.now()-t<150);}return u.call(this,d)};window.slow=()=>{game.cars.update=u}})()");
  const n0 = await p.evaluate('game.prof.frames'); await p.waitForFunction(n => game.prof.frames > n + 150, n0, { timeout: 60000 }); await p.evaluate('slow()');
  await ev('planted stutters', "JSON.stringify({found:game.prof.stutters.filter(s=>s.gap>140&&s.gap<260).map(s=>s.cause)})");
  if (process.env.FLY) { await p.evaluate(`(()=>{const g=game,h=g.terrainH(g.st.p.x,g.st.p.z)+200,b=g.city.update;g.city.update=function(...a){g.st.fly=true;g.st.tr=1;g.st.p.y=h;g.st.v.set(75,0,-75);g.st.w.set(0,0,0);return b.apply(this,a)}})()`); await p.waitForTimeout(+process.env.FLY * 1000); }
  await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(1500); await p.screenshot({ path: 'output/prof.png' }); await ev('report', 'game.prof.report()');
  await p.keyboard.press('b'); await ev('restored after switching off', "JSON.stringify([!game.prof,!document.getElementById('profiler'),!game.city.probe,!Object.hasOwn(game.renderer.getContext(),'texSubImage2D'),K0.every((f,i)=>f===[game.renderer.render,game.renderer.shadowMap.render,game.cars.update,game.city.tick,game.combat.update][i])])");
};
