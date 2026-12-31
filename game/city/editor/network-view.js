import * as THREE from 'three';
import { LAYERS, CELLS, PROBLEMS } from '../graph.js'; import { isCurve, beside, classOf } from '../roads.js'; import { objects as edits } from '../edits.js'; import { source } from '../data-source.js'; import { createRouter, graphWeb, along } from '../routing.js';
const { min, max, hypot, round, ceil, floor } = Math, CELL = 500, EDGE = 9000, NEAR = 450, MIDDLE = 1300, FAR = 5000, ARROWS = 380, KNOTS = 420, STEP = [6, 14, 40]; // metres: distances at which lanes, all lines and only streets and tracks are drawn; arrows and nodes; longest straight piece of a line laid on the ground at each of them
export const USE = ['#58a8ff', '#9fb4cc', '#ffcb47', '#43e08a', '#ff5d78', '#c58bff'], TROUBLE = { gap: '#ff3b3b', piece: '#ff9d2e', trap: '#ff4fd8', end: '#c9d2de' };
/* ways of colouring: [name, [[colour, meaning], …] or null for the colours of the layers, number of the colour for a line] */
export const TINTS = {
  use: ['kto się porusza', null],
  class: ['klasa drogi', [['#ff5d5d', 'autostrady i ekspresowe'], ['#ff9d2e', 'główne i zbiorcze'], ['#ffe14d', 'lokalne'], ['#58a8ff', 'osiedlowe'], ['#9fb4cc', 'dojazdy, gruntowe'], ['#43e08a', 'piesze i rowerowe'], ['#c58bff', 'tory']], (g, i, f) => f.layer > 3 ? 6 : f.layer > 1 ? 5 : f.layer ? 4 : classOf(f)],
  lanes: ['liczba pasów', [['#58a8ff', 'jeden'], ['#43e08a', 'dwa'], ['#ffe14d', 'trzy'], ['#ff9d2e', 'cztery'], ['#ff5d5d', 'pięć i więcej'], ['#6f7b8c', 'bez pasów dla aut']], (g, i, f) => f.driven ? min(5, f.driven) - 1 : 5],
  way: ['kierunek jazdy', [['#58a8ff', 'w obie strony'], ['#ff9d2e', 'w jedną stronę'], ['#6f7b8c', 'nie dotyczy']], (g, i, f) => !f.driven ? 2 : f.dir ? 1 : 0],
  piece: ['połączenie z resztą miasta', [['#58a8ff', 'połączone'], ['#ff9d2e', 'odcięte']], (g, i) => g.piece[i] ? 1 : 0],
};
const rgb = l => { const a = []; for (let i = 0; i < 8; i++) { const c = parseInt((l[i] || '#ffffff').slice(1), 16); a.push(new THREE.Vector3(c >> 16 & 255, c >> 8 & 255, c & 255).divideScalar(255)); } return a; };
/* the picture is finished when the network is drawn, so its colours go to the screen as they are */
const HEAD = `uniform vec2 px;uniform float dpr;uniform vec3 pal[8];uniform float shown[6];uniform float tint;`, FLAT = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide };

/* What the mode of the traffic network shows: lanes, nodes and problems over the city, and what is chosen there.
   Only what is near the camera has geometry: cells of 500 m at one of three levels of detail, at most one is made in a frame. */
export function createNetworkView({ above, cam, city, refresh, note }) {
  const group = new THREE.Group(), K = () => city.scale, U = { px: { value: new THREE.Vector2() }, dpr: { value: 1 }, pal: { value: rgb(USE) }, shown: { value: LAYERS.map(() => 1) }, tint: { value: 0 } }, picked = { ...U, pal: { value: rgb(['#19c3f0', '#ffffff']) }, shown: { value: LAYERS.map(() => 1) }, tint: { value: 2 } }; group.visible = false; group.renderOrder = 60; above.add(group);
  const layers = Object.fromEntries(LAYERS.map(k => [k, true])), kinds = Object.fromEntries(PROBLEMS.map(k => [k, k != 'end'])); let on = false, g = null, stale = true, turn = 0, worker = null, busy = false, tint = 'use', cells = new Map(), chosen = null, timer = 0;
  const quad = new Float32Array([0, -1, 0, 0, 1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 1, -1, 0]);
  /* the dark rims of all lines lie under their colours, otherwise every joint would show */
  const lineMaterial = uniforms => [1, 0].map(rim => new THREE.ShaderMaterial({
    ...FLAT, uniforms: { ...uniforms, rim: { value: rim } }, vertexShader: HEAD + `attribute vec3 a,b;attribute vec2 s;attribute vec4 look;attribute vec2 form;varying vec2 at;varying float len,wide,run,dash,alpha;varying vec3 ink;
      void main(){vec4 p=projectionMatrix*viewMatrix*vec4(a,1.),q=projectionMatrix*viewMatrix*vec4(b,1.);int k=int(look.x+.5),c=int((tint<.5?look.x:tint<1.5?look.y:look.w)+.5);
        if((p.w<.5&&q.w<.5)||shown[k]<.5){gl_Position=vec4(2.,2.,2.,1.);return;} if(p.w<.5)p=mix(p,q,(.5-p.w)/(q.w-p.w));if(q.w<.5)q=mix(q,p,(.5-q.w)/(p.w-q.w));
        vec2 u=p.xy/p.w/px,v=q.xy/q.w/px,d=v-u;len=length(d);d=len>1e-3?d/len:vec2(1.,0.);wide=form.x*dpr*.5;float r=wide+1.3*dpr;at=vec2(position.x<.5?-r:len+r,position.y*r);
        ink=pal[c];alpha=form.y>1.5?.5:1.;dash=mod(form.y,2.)>.5?1.:0.;run=mix(s.x,s.y,len>1e-3?at.x/len:0.);gl_Position=vec4((u+d*at.x+vec2(-d.y,d.x)*at.y)*px,0.,1.);}`,
    fragmentShader: `varying vec2 at;varying float len,wide,run,dash,alpha;varying vec3 ink;uniform float dpr,rim;void main(){float d=length(vec2(at.x-clamp(at.x,0.,len),at.y))-wide;if(d>1.3*dpr)discard;float in_=1.-smoothstep(-.5,.5,d);if(dash>.5)in_*=step(fract(run/1.6),.6);gl_FragColor=rim>.5?vec4(.043,.055,.075,.6*(1.-smoothstep(.3*dpr,1.3*dpr,d))*alpha):vec4(ink,in_*alpha);}`,
  }));
  const arrowMaterial = uniforms => new THREE.ShaderMaterial({ ...FLAT, uniforms: { ...uniforms, reach: { value: 1 } }, vertexShader: HEAD + `uniform float reach;attribute vec3 a,b;attribute vec4 look;varying vec3 ink;void main(){vec4 p=projectionMatrix*viewMatrix*vec4(a,1.),q=projectionMatrix*viewMatrix*vec4(b,1.);int k=int(look.x+.5),c=int((tint<.5?look.x:tint<1.5?look.y:look.w)+.5);if(p.w<.5||q.w<.5||shown[k]<.5||p.w>reach){gl_Position=vec4(2.,2.,2.,1.);return;}vec2 u=p.xy/p.w/px,d=q.xy/q.w/px-u;float l=length(d);d=l>1e-3?d/l:vec2(1.,0.);ink=position.z>.5?pal[c]:vec3(.043,.055,.075);gl_Position=vec4((u+(d*position.x+vec2(-d.y,d.x)*position.y)*dpr)*px,0.,1.);}`, fragmentShader: 'varying vec3 ink;void main(){gl_FragColor=vec4(ink,1.);}' });
  const dotMaterial = new THREE.ShaderMaterial({ ...FLAT, uniforms: { ...U, reach: { value: 1 } }, vertexShader: HEAD + `uniform float reach;attribute float size,who;attribute vec3 ink;varying vec3 c;varying float r,ring;void main(){vec4 p=projectionMatrix*viewMatrix*vec4(position,1.);float ok=0.,w=who;for(int i=0;i<6;i++){if(mod(w,2.)>.5&&shown[i]>.5)ok=1.;w=floor(w/2.);}ring=size<0.?1.:0.;r=abs(size)*dpr;c=ink;gl_Position=ok<.5||p.w<.5||(ring<.5&&p.w>reach)?vec4(2.,2.,2.,1.):p;gl_PointSize=2.*r+4.*dpr;}`,
    fragmentShader: `uniform float dpr;varying vec3 c;varying float r,ring;void main(){float d=length(gl_PointCoord-.5)*(2.*r+4.*dpr);if(ring>.5){float e=abs(d-r+dpr);if(e>2.2*dpr)discard;gl_FragColor=vec4(mix(c,vec3(.043,.055,.075),smoothstep(1.1*dpr,1.5*dpr,e)),1.);}else{if(d>r+dpr)discard;gl_FragColor=vec4(mix(c,vec3(.043,.055,.075),smoothstep(r-.5,r+.5,d)),1.);}}` });
  const lines = lineMaterial(U), arrows = arrowMaterial(U), tris = new Float32Array([8, 0, 0, -5.6, 6.4, 0, -5.6, -6.4, 0, 5.4, 0, 1, -4, 4.2, 1, -4, -4.2, 1]), chosenLines = lineMaterial(picked), chosenArrows = arrowMaterial(picked);
  const dim = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...FLAT, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(.05,.065,.09,.5);}' })); dim.frustumCulled = false; dim.renderOrder = 1; group.add(dim);
  const add = (o, order) => { o.frustumCulled = false; o.renderOrder = order; group.add(o); return o; }, instanced = (shape, q) => { const e = new THREE.InstancedBufferGeometry(); e.setAttribute('position', new THREE.BufferAttribute(shape, 3)); for (const [k, [a, n]] of Object.entries(q)) e.setAttribute(k, new THREE.InstancedBufferAttribute(a, n)); return e; };
  const bag = () => ({ a: [], b: [], s: [], look: [], form: [], owner: [], pa: [], pb: [], plook: [] }), meshes = (q, material, points, order) => {
    const out = []; if (q.owner.length) { const e = instanced(quad, { a: [new Float32Array(q.a), 3], b: [new Float32Array(q.b), 3], s: [new Float32Array(q.s), 2], look: [new Uint8Array(q.look), 4], form: [new Float32Array(q.form), 2] }); e.instanceCount = q.owner.length; out.push(...material.map((m, i) => add(new THREE.Mesh(e, m), order + i))); }
    if (q.pa.length) { const e = instanced(tris, { a: [new Float32Array(q.pa), 3], b: [new Float32Array(q.pb), 3], look: [new Uint8Array(q.plook), 4] }); e.instanceCount = q.pa.length / 3; out.push(add(new THREE.Mesh(e, points), order + 2)); } return out;
  }, dotsOf = (l, order) => { if (!l.length) return []; const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap(p => p.at), 3)); e.setAttribute('size', new THREE.Float32BufferAttribute(l.map(p => p.size), 1)); e.setAttribute('who', new THREE.Float32BufferAttribute(l.map(p => p.who), 1)); e.setAttribute('ink', new THREE.Float32BufferAttribute(l.flatMap(p => { const c = parseInt(p.ink.slice(1), 16); return [(c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]; }), 3)); return [add(new THREE.Points(e, dotMaterial), order)]; }, drop = l => { for (const o of l) { group.remove(o); o.geometry.dispose(); } };

  /* ---- places ---- */
  let spare = 15; /* height used where the ground has not come yet */ const loaded = (x, z) => !!city.at(x * K(), z * K())?.ok, ground = (x, z) => loaded(x, z) ? city.ground(x * K(), z * K()) / K() : spare, formOf = i => g.forms[g.form[i]], y_ = v => Number.isNaN(v) ? null : v;
  const kindOf = i => ({ type: g.types[g.way[i]], ...formOf(i) });
  /* the part of a line between two of its points, moved to the right by off metres, as short straight pieces: [x, y, z] in metres and the way along it */
  function trail(i, a, b, off, step) {
    const s = g.start[i], e = g.start[i + 1], xy = []; for (let k = max(s, a - 1); k <= min(e - 1, b + 1); k++) xy.push([g.px[k], g.pz[k]]); const moved = beside(xy, off), from = a - max(s, a - 1), out = []; let run = 0;
    for (let k = a; k <= b; k++) { const p = moved[k - a + from], y = y_(g.py[k]), high = g.on[i]; if (k > a) { const q = moved[k - a + from - 1], v = y_(g.py[k - 1]), L = hypot(p[0] - q[0], p[1] - q[1]), n = max(1, ceil(L / step)), u0 = v ?? (y != null ? ground(...q) : null), u1 = y ?? (v != null ? ground(...p) : null); for (let j = 1; j <= n; j++) { const t = j / n, x = q[0] + (p[0] - q[0]) * t, z = q[1] + (p[1] - q[1]) * t, soil = high == 2 && u0 != null ? -1e9 : ground(x, z); out.push([x, max(soil, u0 == null ? -1e9 : u0 + (u1 - u0) * t) + .35, z, run + L * t]); } run += L; } else out.push([p[0], (y ?? ground(...p)) + .35, p[1], 0]); } return out;
  }
  const lookOf = i => { const f = formOf(i), t = TINTS[tint]; return t[2] ? t[2](g, i, kindOf(i)) : f.layer; };
  /* detail: 0 = lanes, 1 = one line for each street, 2 = streets and tracks only */
  function lay(q, i, a, b, detail, colour = null, wide = 0) {
    const f = formOf(i); if (detail == 2 && (f.layer == 1 || f.layer == 2 || f.layer == 3)) return; const k = K(), look = lookOf(i), form = (f.footway == 'crossing' ? 1 : 0) + (g.on[i] == 2 ? 2 : 0), list = detail || f.lanes.length == 1 ? [{ layer: f.layer, o: f.lanes.length == 1 && !detail ? f.lanes[0].o : 0, dir: f.lanes.length == 1 ? f.lanes[0].dir : f.dir }] : f.lanes;
    list.forEach((l, n) => { const p = trail(i, a, b, l.o, STEP[detail]), own = [l.layer, look, 0, colour ? colour(n) : 0]; for (let j = 1; j < p.length; j++) { const u = p[j - 1], v = p[j]; q.a.push(u[0] * k, u[1] * k, u[2] * k); q.b.push(v[0] * k, v[1] * k, v[2] * k); q.s.push(u[3], v[3]); q.look.push(...own); q.form.push((l.layer == 1 || l.layer == 2 ? 1.8 : 2.4) + wide, form); q.owner.push(i); }
      const L = p.at(-1)?.[3] || 0; if (l.dir && detail < 2 && L > 7) for (let c = max(1, round(L / 45)), m = 0; m < c; m++) { const at = L * (m + .5) / c; let j = 1; while (j < p.length - 1 && p[j][3] < at) j++; const u = p[j - 1], v = p[j], t = (at - u[3]) / (v[3] - u[3] || 1), o = [0, 1, 2].map(n => u[n] + (v[n] - u[n]) * t), d = v[3] - u[3] || 1; q.pa.push(...o.map(v => v * k)); q.pb.push(...o.map((w, n) => (w + (v[n] - u[n]) / d * l.dir) * k)); q.plook.push(...own); } });
  }
  const whoAt = e => { let w = 0; for (let k = g.near[e]; k < g.near[e + 1]; k++) for (const l of formOf(g.joints[k]).lanes) w |= 1 << l.layer; return w; }, heightAt = e => { for (let k = g.near[e]; k < g.near[e + 1]; k++) { const i = g.joints[k], y = g.py[g.from[i] == e ? g.start[i] : g.start[i + 1] - 1]; if (!Number.isNaN(y)) return y; } return ground(g.X[e], g.Z[e]); }, place = (x, y, z) => [x * K(), (y + .4) * K(), z * K()];

  /* ---- cells ---- */
  const boxOf = q => { const o = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const l of [q.a, q.b]) for (let i = 0; i < l.length; i++) { const k = i % 3; o[k] = min(o[k], l[i]); o[k + 3] = max(o[k + 3], l[i]); } return o; };
  function make(c, detail) {
    const q = bag(), seen = new Set(), dots = []; for (let k = g.first[c]; k < g.first[c + 1]; k += 3) { const i = g.cells[k]; lay(q, i, g.cells[k + 1], g.cells[k + 2], detail); if (!detail) for (const e of [g.from[i], g.to[i]]) if (!seen.has(e)) { seen.add(e); const n = g.near[e + 1] - g.near[e]; dots.push({ e, at: place(g.X[e], heightAt(e), g.Z[e]), size: n > 2 ? 3.2 : n > 1 ? 1.5 : 2.4, who: whoAt(e), ink: '#ffffff' }); } }
    const x = floor(c / CELLS) * CELL - EDGE, z = c % CELLS * CELL - EDGE; return { detail, whole: loaded(x + CELL / 2, z + CELL / 2), a: new Float32Array(q.a), b: new Float32Array(q.b), owner: q.owner, box: boxOf(q), dots, parts: [...meshes(q, lines, arrows, 10), ...dotsOf(dots, 17)] };
  }
  function clear() { for (const c of cells.values()) drop(c.parts); cells.clear(); drop(marks.parts); marks.parts = []; marks.at = null; }
  function fill() {
    const k = K(), x = cam.position.x / k, z = cam.position.z / k, y = max(0, cam.position.y / k - ground(x, z)), want = []; for (let c = 0; c < CELLS * CELLS; c++) { if (g.first[c] == g.first[c + 1]) continue; const u = floor(c / CELLS) * CELL - EDGE, v = c % CELLS * CELL - EDGE, d = hypot(max(u - x, 0, x - u - CELL), max(v - z, 0, z - v - CELL), y), had = cells.get(c), room = had ? 40 : 0, level = d < NEAR + (had?.detail == 0 ? room : 0) ? 0 : d < MIDDLE + (had && had.detail < 2 ? room : 0) ? 1 : d < max(FAR, y * 3) ? 2 : -1; if (level < 0) { if (had) { drop(had.parts); cells.delete(c); } continue; } if (!had || had.detail != level || !had.whole && loaded(u + CELL / 2, v + CELL / 2)) want.push([d + (had ? 300 : 0), c, level]); }
    want.sort((a, b) => a[0] - b[0]); const end = performance.now() + (want.length > 20 ? 14 : 5); for (const [, c, level] of want) { const had = cells.get(c); cells.set(c, make(c, level)); if (had) drop(had.parts); if (performance.now() > end) break; } return want.length;
  }
  /* ---- problems ---- */
  const marks = { parts: [], at: null, list: [] }, shownProblem = p => !p.minor && kinds[p.kind] && layers[LAYERS[p.layer]];
  /* ---- a route tried out between two places ---- */
  const trial = { on: false, use: 'car', avoid: [], from: null, to: null, path: null, back: null, parts: [] }; let router = null;
  const finder = () => router ||= createRouter(graphWeb(g), { ground });
  /* back: the way in the other direction, looked for when there is none in this one */
  function solve() { const { from, to, use, avoid } = trial, find = q => q && finder().nearest(q.x, q.z, { use, reach: 200, accept: q.line == null ? null : l => l.i == q.line }) || q && finder().nearest(q.x, q.z, { use, reach: 200 }), A = trial.a = find(from), B = trial.b = find(to); trial.path = A && B ? finder().route(A, B, { use, avoid }) : null; trial.back = A && B && !trial.path ? finder().route(B, A, { use, avoid }) : null; trace(); }
  function trace() {
    drop(trial.parts); trial.parts = []; if (!g || !trial.on) return; const k = K(), q = bag(), R = trial.path || trial.back, own = [0, 0, 0, trial.path ? 0 : 1], y_ = p => (Number.isNaN(p[1]) ? ground(p[0], p[2]) : p[1]) + .6;
    if (R) { const n = ceil(R.L / 12); for (let i = 1; i <= n; i++) { const p = along(R, R.L * (i - 1) / n).slice(), v = along(R, R.L * i / n); q.a.push(p[0] * k, y_(p) * k, p[2] * k); q.b.push(v[0] * k, y_(v) * k, v[2] * k); q.s.push(0, 0); q.look.push(...own); q.form.push(6, trial.path ? 0 : 2); q.owner.push(0); if (i % 5 == 3) { q.pa.push(...q.a.slice(-3)); q.pb.push(...q.b.slice(-3)); q.plook.push(0, 0, 0, 1); } } }
    const dots = [[trial.a, trial.from, '#43e08a'], [trial.b, trial.to, '#ff5d5d']].filter(o => o[1]).map(([s, p, ink]) => ({ at: place((s || p).x, s && !Number.isNaN(s.y) ? s.y : ground((s || p).x, (s || p).z), (s || p).z), size: -9, who: 63, ink })); trial.parts = [...meshes(q, chosenLines, chosenArrows, 20), ...dotsOf(dots, 24)];
  }
  function mark() { const x = cam.position.x / K(), z = cam.position.z / K(), y = cam.position.y / K(); if (marks.at && hypot(marks.at[0] - x, marks.at[1] - z) < 150 && marks.at[2] == cells.size) return; drop(marks.parts); trace(); marks.at = [x, z, cells.size]; const far = min(2500, 700 + y * 2); marks.list = g.problems.filter(p => shownProblem(p) && hypot(p.x - x, p.z - z) < far).map(p => ({ p, at: place(p.x, ground(p.x, p.z), p.z), size: y - ground(x, z) > 500 ? -5 : -7, who: 1 << p.layer, ink: TROUBLE[p.kind] })); marks.parts = dotsOf(marks.list, 18); }

  /* ---- the graph ---- */
  function compute() {
    clearTimeout(timer); if (!on || !stale || busy) return; stale = false; busy = true; worker ||= Object.assign(new Worker(new URL('../graph-worker.js', import.meta.url), { type: 'module' }), { onerror: e => { busy = false; note('Nie udało się policzyć sieci ruchu: ' + e.message, true); }, onmessage({ data }) { busy = false; if (data.error) { note('Nie udało się wczytać sieci ruchu: ' + data.error, true); return refresh(); } const was = chosen && named(); g = data.g; router = null; clear(); drop(hoverGlow); hoverGlow = []; hover = null; hovered = ''; choose(was ? found(was) : null); if (trial.from) solve(); refresh(); if (stale) compute(); } });
    worker.postMessage({ source, edits: [...edits.values()].filter(isCurve), turn: ++turn }); refresh();
  }
  /* what is chosen, in a form that outlives the graph */
  const named = () => chosen.line != null ? { way: g.ids[g.way[chosen.line]], at: middle(chosen.line), lane: chosen.lane } : { at: chosen.node != null ? [g.X[chosen.node], g.Z[chosen.node]] : [chosen.problem.x, chosen.problem.z], node: true }, middle = i => { const k = g.start[i] + g.start[i + 1] >> 1; return [g.px[k], g.pz[k]]; };
  function found({ way, at, node, lane }) { let best = null, d = node ? 1 : 1e9; if (node) { for (let e = 0; e < g.X.length; e++) { const v = hypot(g.X[e] - at[0], g.Z[e] - at[1]); if (v < d) { d = v; best = { node: e }; } } return best; } const w = g.ids.indexOf(way); for (let i = 0; i < g.way.length; i++) if (g.way[i] == w) { const m = middle(i), v = hypot(m[0] - at[0], m[1] - at[1]); if (v < d) { d = v; best = { line: i, lane: lane < formOf(i).lanes.length ? lane : null }; } } return best; }

  /* ---- choosing ---- */
  let glow = [], hover = null, hoverGlow = [], hovered = ''; const linesOf = q => q.line != null ? [q.line] : q.node != null ? [...new Set(g.joints.slice(g.near[q.node], g.near[q.node + 1]))] : [q.problem.line];
  function shine(q, wide) { if (!q) return []; const b = bag(); for (const i of linesOf(q)) lay(b, i, g.start[i], g.start[i + 1] - 1, 0, n => q.line != null && q.lane === n ? 1 : 0, wide); const dots = q.node != null ? [{ at: place(g.X[q.node], heightAt(q.node), g.Z[q.node]), size: 6, who: 63, ink: '#19c3f0' }] : q.problem ? [{ at: place(q.problem.x, ground(q.problem.x, q.problem.z), q.problem.z), size: -11, who: 63, ink: '#ffffff' }] : []; return [...meshes(b, chosenLines, chosenArrows, 13), ...dotsOf(dots, 19)]; }
  function choose(q) { chosen = q; drop(glow); glow = shine(q, 2.6); }
  const P = new THREE.Matrix4(), W = () => innerWidth / 2, H = () => innerHeight / 2; function screen(m, x, y, z) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return w < .5 ? null : [(1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * W(), (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * H(), w]; }
  /* what is drawn under a place of the screen: a problem, a node, or a line with the lane that is nearest */
  function under(at) {
    if (!g) return null; cam.updateMatrixWorld(); const m = P.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; let best = null, d = 11; const near = (l, make) => { for (const q of l) { if (!visible(q.who)) continue; const s = screen(m, ...q.at); if (!s) continue; const v = hypot(s[0] - at.x, s[1] - at.y); if (v < d) { d = v; best = make(q); } } }, visible = who => LAYERS.some((k, i) => layers[k] && who & 1 << i);
    near(marks.list, q => ({ problem: q.p })); if (best) return best; d = 9; for (const c of cells.values()) if (!c.detail && covers(m, c.box, at)) near(c.dots, q => ({ node: q.e, w: 1 })); if (best) return { node: best.node };
    d = 12; let depth = 1e9; for (const c of cells.values()) if (covers(m, c.box, at)) for (let n = 0; n < c.owner.length; n++) { const s = screen(m, c.a[n * 3], c.a[n * 3 + 1], c.a[n * 3 + 2]); if (!s) continue; const e = screen(m, c.b[n * 3], c.b[n * 3 + 1], c.b[n * 3 + 2]); if (!e || max(s[0], e[0]) < at.x - 12 || min(s[0], e[0]) > at.x + 12 || max(s[1], e[1]) < at.y - 12 || min(s[1], e[1]) > at.y + 12) continue; const i = c.owner[n]; if (!formOf(i).lanes.some(l => layers[LAYERS[l.layer]])) continue; const dx = e[0] - s[0], dy = e[1] - s[1], t = min(1, max(0, ((at.x - s[0]) * dx + (at.y - s[1]) * dy) / (dx * dx + dy * dy || 1))), v = hypot(s[0] + dx * t - at.x, s[1] + dy * t - at.y); if (v < d - 1 || v < d + 1 && s[2] < depth - 3) { d = min(d, v); depth = s[2]; best = { line: i }; } }
    if (!best) return null; const f = formOf(best.line); best.lane = null; if (f.lanes.length > 1) { let v = 1e9; f.lanes.forEach((l, n) => { if (!layers[LAYERS[l.layer]]) return; const p = trail(best.line, g.start[best.line], g.start[best.line + 1] - 1, l.o, STEP[0]); for (let j = 1; j < p.length; j++) { const s = screen(m, ...p[j - 1].slice(0, 3).map(v => v * K())), e = screen(m, ...p[j].slice(0, 3).map(v => v * K())); if (!s || !e) continue; const dx = e[0] - s[0], dy = e[1] - s[1], t = min(1, max(0, ((at.x - s[0]) * dx + (at.y - s[1]) * dy) / (dx * dx + dy * dy || 1))), w = hypot(s[0] + dx * t - at.x, s[1] + dy * t - at.y); if (w < v) { v = w; best.lane = n; } } }); } return best;
  }
  /* whether a cell can have something under a place of the screen */
  function covers(m, b, at) { let l = 1e9, r = -1e9, t = 1e9, u = -1e9, back = 0; for (let k = 0; k < 8; k++) { const s = screen(m, b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2]); if (!s) { back++; continue; } l = min(l, s[0]); r = max(r, s[0]); t = min(t, s[1]); u = max(u, s[1]); } return back ? back < 8 : at.x > l - 12 && at.x < r + 12 && at.y > t - 12 && at.y < u + 12; }
  const same = (a, b) => a === b || !!a && !!b && a.line === b.line && a.node === b.node && a.problem === b.problem && a.lane === b.lane, sync = () => { LAYERS.forEach((k, i) => { U.shown.value[i] = layers[k] ? 1 : 0; }); marks.at = null; };

  return {
    layers, kinds, shownProblem, get graph() { return g; }, get busy() { return busy || !!on && !g; }, get chosen() { return chosen; }, get tint() { return tint; }, form: formOf, middle, ground,
    show(v) { on = v; group.visible = v; if (v) compute(); else { drop(hoverGlow); hoverGlow = []; hover = null; } },
    /* streets have changed; counting begins when they stay the same for a moment */
    stale() { stale = true; clearTimeout(timer); if (on) timer = setTimeout(compute, 500); },
    setLayer(k, v) { layers[k] = v; sync(); }, setKind(k, v) { kinds[k] = v; marks.at = null; },
    setTint(k) { tint = k; U.pal.value = rgb(TINTS[k][1]?.map(c => c[0]) || USE); U.tint.value = TINTS[k][2] ? 1 : 0; for (const c of cells.values()) drop(c.parts); cells.clear(); },
    trial, setTrial(set) { Object.assign(trial, set); if (g) solve(); refresh(); },
    /* the first place begins a route, the second ends it, the third begins another */
    tryAt(at, x, z) { const q = under(at), p = { x, z, line: q?.line }; if (!trial.from || trial.to) Object.assign(trial, { from: p, to: null }); else trial.to = p; if (g) solve(); refresh(); },
    choose(q) { choose(q); refresh(); }, pick(at) { choose(under(at)); refresh(); return chosen; }, under,
    /* once in a frame; at: the pointer, or null. Returns how many cells wait for their geometry */
    tick(at, size, ratio) {
      if (!on) return 0; U.px.value.set(2 / size.x, 2 / size.y); U.dpr.value = ratio; arrows.uniforms.reach.value = ARROWS * K(); chosenArrows.uniforms.reach.value = 2 * ARROWS * K(); dotMaterial.uniforms.reach.value = KNOTS * K(); if (!g) return 0; const x = cam.position.x / K(), z = cam.position.z / K(); if (loaded(x, z)) spare = ground(x, z); const left = fill(); mark();
      const key = at ? at.x + ',' + at.y : ''; if (key != hovered) { hovered = key; const q = at && under(at); if (!same(q, hover)) { hover = q; drop(hoverGlow); hoverGlow = q && !same(q, chosen) ? shine(q, .8) : []; } } return left;
    },
  };
}
