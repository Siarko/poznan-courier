const RING = 1024, GRAPH = 240, SETTLE = 12, KEEP = 60000, LOADS = { tile: 'nowy kafel mapy', hi: 'szczegóły bliskiego kafla', tex: 'tekstura terenu', lm: 'model zabytku' };
const PASSES = ['przyciemnianie zakamarków', 'chmury', 'nakładanie chmur'];
const GL_WORK = {
  shader: ['shaderSource', 'compileShader', 'linkProgram', 'getProgramInfoLog', 'getShaderInfoLog', 'getProgramParameter', 'getActiveUniform', 'getUniformLocation'],
  texture: ['texImage2D', 'texSubImage2D', 'texStorage2D', 'texImage3D', 'texSubImage3D', 'texStorage3D', 'generateMipmap'],
  buffer: ['bufferData', 'bufferSubData'],
};
const WORK_NAME = { shader: 'kompilacja shaderów', texture: 'wysyłanie tekstur na kartę', buffer: 'wysyłanie siatek na kartę' };
const quantile = (list, q) => { if (!list.length) return NaN; const s = Float64Array.from(list).sort(); return s[Math.min(s.length - 1, s.length * q | 0)]; };
const ms = v => Number.isFinite(v) ? v.toFixed(1).replace('.', ',') : '–';

/* `info` describes the moment of play; `parts` maps a label to [object, method] measured separately inside a frame */
export function createProfiler({ renderer, scene, clouds, city, parts, info }) {
  const gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const undo = [], patch = (o, k, make) => { const own = Object.hasOwn(o, k), old = o[k]; o[k] = make(old); undo.push(() => { own ? o[k] = old : delete o[k]; }); };
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  let ring, count, gaps, totals, gpuTotals, frames, gpuFrames, stutters, events, causes, started, median, usual, cur, markAt, nested, order, tasks, ownCost;
  const reset = () => { ring = []; count = 0; gaps = []; totals = {}; gpuTotals = {}; frames = gpuFrames = 0; stutters = []; events = {}; causes = {}; started = performance.now(); median = NaN; usual = {}; cur = null; markAt = nested = order = ownCost = 0; tasks = []; };
  reset();

  const pending = []; let open = false;
  const begin = (f, name) => { if (!timer || open || !f) return; const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); pending.push([q, f, name]); f.waiting++; open = true; };
  const end = () => { if (open) { gl.endQuery(timer.TIME_ELAPSED_EXT); open = false; } };
  const poll = () => {
    if (!pending.length) return; const lost = gl.getParameter(timer.GPU_DISJOINT_EXT);
    while (pending.length && gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [q, f, name] = pending.shift(), t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); f.waiting--; if (lost) f.lost = true; else { add(f.gpu, name, t); f.gpuSum += t; } }
  };
  let pass = '';
  patch(renderer, 'render', render => function (s, c) {
    pass = s === scene ? c.layers.mask === 1 ? 'miasto' : 'smugi i dym' : renderer.getRenderTarget() ? PASSES[order++ + (clouds.ao ? 0 : 1)] : 'efekt końcowy';
    begin(cur, pass); try { return render.call(renderer, s, c); } finally { end(); }
  });
  patch(renderer.shadowMap, 'render', render => function (lights, ...a) { if (!lights.length || !renderer.shadowMap.autoUpdate) return render.call(this, lights, ...a); end(); begin(cur, 'cienie'); render.call(this, lights, ...a); end(); begin(cur, pass); });
  for (const [work, names] of Object.entries(GL_WORK)) for (const k of names) patch(gl, k, call => function (...a) {
    const t = performance.now(), r = call.apply(gl, a), d = performance.now() - t; if (!cur) return r;
    add(cur.parts, WORK_NAME[work], d); nested += d; if (work === 'texture') { const w = a.at(-1)?.width || (k.startsWith('texStorage') ? a[3] : 0); if (w > cur.texture) cur.texture = w; } return r;
  });
  let depth = 0;
  for (const [name, [o, k]] of Object.entries(parts)) patch(o, k, call => function (...a) {
    if (!cur || depth) return call.apply(o, a); const t = performance.now(), before = nested; depth++; try { return call.apply(o, a); } finally { depth--; const d = performance.now() - t; add(cur.parts, name, d - (nested - before)); nested = before + d; }
  });
  city.probe = o => { if (cur) cur.loads.push(o.op === 'tex' ? `tex${o.S}` : o.op); };

  /* performance.memory is refreshed too rarely to show a collection, so a throwaway object reports it */
  let alive = true; const bird = new FinalizationRegistry(() => { if (!alive) return; if (cur) cur.gc = true; bird.register({}, 0); }); bird.register({}, 0);
  let observer = null; if (window.PerformanceObserver?.supportedEntryTypes.includes('long-animation-frame')) { observer = new PerformanceObserver(l => tasks.push(...l.getEntries())); observer.observe({ type: 'long-animation-frame' }); }
  const hidden = () => { cur = null; ring.length = count = 0; }; document.addEventListener('visibilitychange', hidden);

  const happened = f => { const e = f.loads.map(k => k.startsWith('tex') ? `${LOADS.tex} ${k.slice(3)} px` : LOADS[k] || k); if (f.programs > 0) e.push('nowe shadery'); if (f.texture >= 1024) e.push(`wysłana tekstura ${f.texture} px`); if (f.geometries > 0) e.push('nowe siatki na karcie'); if (f.gc) e.push('odśmiecanie pamięci'); if (f.quality) e.push('gra obniżyła jakość'); return [...new Set(e)]; };
  const excess = (now, typical) => { let name = '', most = 0; for (const k in now) { const d = now[k] - (typical[k] || 0); if (d > most) { most = d; name = k; } } return [name, most]; };
  function judge(f, prev) {
    const seen = happened(f), late = Number.isFinite(median) && f.gap > median * 1.6 && f.gap > median + 5;
    for (const e of seen) { const q = events[e] ||= [0, 0]; q[0]++; if (late) q[1]++; }
    if (!late) return;
    const extra = f.gap - median, [part, partMs] = excess(f.parts, usual), g = prev?.gpuSum > f.gpuSum ? prev : f, avg = {}; for (const k in gpuTotals) avg[k] = gpuTotals[k] / Math.max(1, gpuFrames); const [gpuPass, passMs] = excess(g.gpu, avg);
    const other = tasks.filter(t => t.startTime < f.at + f.gap && t.startTime + t.duration > f.at).flatMap(t => [...t.scripts]).filter(s => s.startTime >= f.at + f.js - 1 && s.startTime < f.at + f.gap).sort((a, b) => b.duration - a.duration)[0];
    const cause = partMs > extra * .4 ? `procesor: ${part}` : passMs > extra * .4 ? `karta: ${gpuPass}` : other?.duration > extra * .4 ? `procesor poza klatką: ${other.invoker}` : f.gc ? 'przeglądarka, w trakcie odśmiecania pamięci' : 'przeglądarka lub sterownik karty';
    const near = [...new Set([...(prev ? happened(prev).map(e => e + ' (klatkę wcześniej)') : []), ...seen])], c = causes[cause] ||= [0, 0]; c[0]++; c[1] += extra;
    stutters.push({ time: (f.at - started) / 1000, gap: f.gap, js: f.js, gpu: f.waiting || f.lost ? NaN : f.gpuSum, cause, near, info: f.info }); if (stutters.length > 400) stutters.shift();
  }
  function settle(i) {
    const f = ring[i % RING], prev = i ? ring[(i - 1) % RING] : null; if (!f?.gap) return; judge(f, prev);
    if (gaps.length < KEEP) gaps.push(f.gap); frames++; for (const k in f.parts) add(totals, k, f.parts[k]); if (timer && !f.waiting && !f.lost) { gpuFrames++; for (const k in f.gpu) add(gpuTotals, k, f.gpu[k]); }
    if (frames % 30 === 0) { const q = gaps.slice(-240); median = quantile(q, .5); usual = {}; for (const k in totals) usual[k] = totals[k] / frames; tasks = tasks.filter(t => t.startTime > performance.now() - 4000); }
  }

  const api = {
    /* call at the start of a frame */
    frame() {
      const now = performance.now(), last = count ? ring[(count - 1) % RING] : null; poll(); if (last) last.gap = now - last.at;
      cur = ring[count % RING] = { at: now, gap: 0, js: 0, parts: {}, gpu: {}, gpuSum: 0, waiting: 0, lost: false, loads: [], texture: 0, programs: 0, geometries: 0, gc: false, quality: false, info: null, before: [renderer.info.programs?.length || 0, renderer.info.memory.geometries, info().quality] };
      count++; order = nested = 0; markAt = now; if (count > SETTLE) settle(count - 1 - SETTLE);
    },
    /* everything since the previous mark belongs to `name` */
    mark(name) { if (!cur) return; const now = performance.now(); add(cur.parts, name, Math.max(0, now - markAt - nested)); markAt = now; nested = 0; },
    end() { if (!cur) return; const f = cur, [programs, geometries, quality] = f.before; f.js = performance.now() - f.at; f.info = info(); f.programs = (renderer.info.programs?.length || 0) - programs; f.geometries = renderer.info.memory.geometries - geometries; f.quality = f.info.quality !== quality; },
    stop() { alive = false; end(); clearInterval(refresh); observer?.disconnect(); document.removeEventListener('visibilitychange', hidden); while (undo.length) undo.pop()(); city.probe = null; for (const [q] of pending) gl.deleteQuery(q); pending.length = 0; cur = null; panel.remove(); },
    report, get stutters() { return stutters; }, get frames() { return frames; },
  };

  const rows = (total, n) => Object.entries(total).map(([k, v]) => [k, v / Math.max(1, n)]).sort((a, b) => b[1] - a[1]);
  function report() {
    const c = renderer.domElement, i = info(), time = (performance.now() - started) / 1000, sum = l => l.reduce((a, b) => a + b, 0), out = ['PROFILER, Latające auto nad Poznaniem', `karta: ${gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}`, `przeglądarka: ${navigator.userAgent}`, `obraz ${c.width}×${c.height}, okno ${innerWidth}×${innerHeight}, skala ekranu ${devicePixelRatio}, wątki procesora ${navigator.hardwareConcurrency}`, `obniżenia jakości przez grę: ${i.quality}`, `czas ${time.toFixed(0)} s, klatek ${frames}, trójkąty ${(i.triangles / 1e6).toFixed(2)} mln, kafle ${i.tiles}`, '', `klatka ms: mediana ${ms(quantile(gaps, .5))}, p95 ${ms(quantile(gaps, .95))}, p99 ${ms(quantile(gaps, .99))}, najdłuższa ${ms(quantile(gaps, 1))}`, `panel profilera: ${ms(ownCost)} ms cztery razy na sekundę (poza pomiarem części gry)`];
    out.push('', 'PROCESOR, średnio ms na klatkę'); for (const [k, v] of rows(totals, frames)) out.push(`  ${v.toFixed(2).padStart(6)}  ${k}`);
    out.push('', timer ? 'KARTA, średnio ms na klatkę' : 'KARTA: ta przeglądarka nie udostępnia licznika czasu karty'); for (const [k, v] of rows(gpuTotals, gpuFrames)) out.push(`  ${v.toFixed(2).padStart(6)}  ${k}`);
    const all = Object.values(causes); out.push('', `PRZYCIĘCIA: ${sum(all.map(v => v[0]))}, razem stracone ${sum(all.map(v => v[1])).toFixed(0)} ms`); for (const [k, [n, t]] of Object.entries(causes).sort((a, b) => b[1][1] - a[1][1])) out.push(`  ${String(n).padStart(4)} razy, ${t.toFixed(0).padStart(5)} ms  ${k}`);
    out.push('', 'ZDARZENIA (ile razy, ile razy w przyciętej klatce)'); for (const [k, [n, s]] of Object.entries(events).sort((a, b) => b[1][1] - a[1][1])) out.push(`  ${String(n).padStart(5)} ${String(s).padStart(4)}  ${k}`);
    out.push('', 'NAJDŁUŻSZE PRZYCIĘCIA'); for (const s of [...stutters].sort((a, b) => b.gap - a.gap).slice(0, 30)) out.push(`  ${s.time.toFixed(1).padStart(6)} s  ${ms(s.gap).padStart(6)} ms (procesor ${ms(s.js)}, karta ${ms(s.gpu)})  ${s.cause}${s.near.length ? `; w tym czasie: ${s.near.join(', ')}` : ''}  [${s.info ? `${s.info.mode}, ${s.info.speed} km/h, wrogów ${s.info.foes}` : ''}]`);
    return out.join('\n');
  }

  const el = (tag, css, parent, text) => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; parent.append(e); return e; };
  const panel = el('div', 'position:fixed;left:20px;bottom:205px;z-index:2;width:330px;max-height:calc(100vh - 220px);overflow:auto;padding:10px 12px;background:#1b1220e6;color:#fff6e6;font:14px/1.35 "Saira Condensed","Arial Narrow",sans-serif;font-variant-numeric:tabular-nums;touch-action:auto', document.body); panel.id = 'profiler';
  const head = el('div', 'font-size:17px;font-weight:800', panel), graph = el('canvas', 'display:block;width:306px;height:70px;margin:6px 0 2px;background:#0006', panel); graph.width = 612; graph.height = 140; const g = graph.getContext('2d');
  el('div', 'font-size:12px;margin-bottom:6px', panel).innerHTML = '<span style="color:#ff8a3c">■</span> procesor <span style="color:#6fd6ff">■</span> karta <span style="color:#8b8f98">■</span> cała klatka <span style="color:#ff2f1c">■</span> przycięcie';
  const bar = el('div', 'display:flex;gap:6px;margin-bottom:8px', panel), body = el('div', 'white-space:pre-wrap', panel);
  const button = (text, act) => { const b = el('button', 'padding:6px 10px;background:#ff8a3c;color:#2a1206;font-size:14px;font-weight:800', bar, text); b.onclick = async () => { b.blur(); const done = await act(); if (done) { b.textContent = done; setTimeout(() => { b.textContent = text; }, 1500); } }; };
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([report()], { type: 'text/plain;charset=utf-8' })); a.download = `profiler-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  button('Kopiuj wynik', () => navigator.clipboard.writeText(report()).then(() => 'Skopiowano', () => { save(); return 'Zapisano plik'; })); button('Zapisz plik', save); button('Od nowa', reset);
  function draw() {
    const t0 = performance.now(), n = Math.min(count - 1, GRAPH, RING); if (n < 2) return; const F = []; for (let i = count - 1 - n; i < count - 1; i++) F.push(ring[i % RING]); const top = Math.max(34, (median || 16) * 2.5), y = v => 140 * Math.min(1, v / top), w = 612 / GRAPH;
    g.clearRect(0, 0, 612, 140); F.forEach((f, i) => { const x = i * w, late = f.gap > median * 1.6 && f.gap > median + 5; g.fillStyle = late ? '#ff2f1c' : '#8b8f98'; g.fillRect(x, 140 - y(f.gap), w, y(f.gap)); g.fillStyle = '#ff8a3c'; g.fillRect(x, 140 - y(f.js), w, y(f.js)); g.fillStyle = '#6fd6ff'; if (f.gpuSum) g.fillRect(x, 140 - y(f.gpuSum) - 2, w, 4); });
    const mean = k => F.reduce((a, f) => a + f[k], 0) / n, gpu = F.filter(f => !f.waiting && !f.lost && f.gpuSum); head.textContent = `${(1000 / mean('gap')).toFixed(0)} kl./s · klatka ${ms(mean('gap'))} · procesor ${ms(mean('js'))} · karta ${gpu.length ? ms(gpu.reduce((a, f) => a + f.gpuSum, 0) / gpu.length) : '–'} ms`;
    const recent = {}; for (const f of F) for (const k in f.parts) add(recent, k, f.parts[k]); const list = (r, m) => r.filter(e => e[1] >= .05).slice(0, m).map(([k, v]) => `${v.toFixed(2).replace('.', ',')}  ${k}`).join('\n'), cards = {}; for (const f of gpu) for (const k in f.gpu) add(cards, k, f.gpu[k]);
    const late = stutters.slice(-4).reverse().map(s => `${ms(s.gap)} ms, ${s.cause}${s.near.length ? ` (${s.near.join(', ')})` : ''}\n`).join('');
    body.textContent = `Przycięcia: ${Object.values(causes).reduce((a, v) => a + v[0], 0)}\n${late}\nProcesor (ms)\n${list(rows(recent, n), 7)}\n\nKarta (ms)\n${gpu.length ? list(rows(cards, gpu.length), 7) : timer ? 'czekam na wynik' : 'przeglądarka nie podaje czasu karty'}`;
    ownCost = performance.now() - t0;
  }
  const refresh = setInterval(draw, 250);
  return api;
}
