import { SITES, isBridge } from '../landmarks.js';
const { PI, sin, cos, min, max, hypot, round } = Math, HALF = 9000, SMALL = 3000; // metres: half of the city, width of the piece shown in the corner

/* The map in the corner: north at the top; it grows under the pointer and a click takes the camera there.
   place(): [x, height, z, heading, pitch] of the camera; go(x, z) in metres */
export function createMinimap({ box, canvas, label, place, go }) {
  const g = canvas.getContext('2d'), picture = new Image(), view = { x: 0, z: 0, wide: SMALL }; let big = false, press = null, over = null, drawn = '';
  picture.src = new URL('../data/overview.webp', import.meta.url); picture.onload = () => { drawn = ''; };
  const scale = () => canvas.clientWidth / view.wide, toMap = e => { const r = canvas.getBoundingClientRect(), s = scale(); return { x: view.x + (e.clientX - r.left - r.width / 2) / s, z: view.z + (e.clientY - r.top - r.height / 2) / s }; };
  const hold = () => { const room = max(0, HALF - view.wide / 2); view.x = max(-room, min(room, view.x)); view.z = max(-room, min(room, view.z)); };
  function grow(on) { if (big == on) return; big = on; press = over = null; box.classList.toggle('big', on); if (on) Object.assign(view, { x: 0, z: 0, wide: HALF * 2 }); label.textContent = ''; drawn = ''; draw(); }
  box.onpointerenter = () => grow(true); box.onpointerleave = () => { if (!press) grow(false); };
  const nearest = (p, reach) => { let best = null, d = reach; for (const k in SITES) { const q = SITES[k], a = hypot(q.x - p.x, q.z - p.z); if (q.n && !q.added && !isBridge(k) && a < d) { d = a; best = q; } } return best; };
  canvas.onpointerdown = e => { if (e.button) return; press = { x: e.clientX, y: e.clientY, from: { ...view } }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => {
    if (press) { const dx = e.clientX - press.x, dy = e.clientY - press.y; if (press.moved || hypot(dx, dy) > 4) { press.moved = true; view.x = press.from.x - dx / scale(); view.z = press.from.z - dy / scale(); hold(); } }
    over = toMap(e); label.textContent = nearest(over, 14 / scale())?.n || ''; draw();
  };
  canvas.onpointerup = e => { const p = press; press = null; if (p && !p.moved) { const q = toMap(e); grow(false); go(max(-HALF, min(HALF, q.x)), max(-HALF, min(HALF, q.z))); } if (!box.matches(':hover')) grow(false); }; canvas.onpointercancel = () => { press = null; };
  canvas.addEventListener('wheel', e => { e.preventDefault(); const p = toMap(e), wide = max(800, min(HALF * 2, view.wide * 1.25 ** max(-3, min(3, e.deltaY * (e.deltaMode ? 33 : 1) / 100)))), k = wide / view.wide; view.x = p.x + (view.x - p.x) * k; view.z = p.z + (view.z - p.z) * k; view.wide = wide; hold(); draw(); }, { passive: false });
  function draw() {
    const [x, , z, heading] = place(); if (!big) Object.assign(view, { x, z, wide: SMALL }); const side = round(canvas.clientWidth * min(2, devicePixelRatio)), now = [x, z, heading, side, view.x, view.z, view.wide].map(round).join(); if (!side || now == drawn) return; drawn = now;
    if (canvas.width != side) canvas.width = canvas.height = side; const s = side / view.wide, at = (a, b) => [side / 2 + (a - view.x) * s, side / 2 + (b - view.z) * s], dot = side / canvas.clientWidth; g.fillStyle = '#20252c'; g.fillRect(0, 0, side, side); g.imageSmoothingQuality = 'high';
    if (picture.naturalWidth) g.drawImage(picture, ...at(-HALF, -HALF), HALF * 2 * s, HALF * 2 * s);
    if (big) for (const k in SITES) { const q = SITES[k]; if (!q.n || q.added || isBridge(k)) continue; g.beginPath(); g.arc(...at(q.x, q.z), 2.5 * dot, 0, PI * 2); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = dot; g.strokeStyle = '#000a'; g.stroke(); }
    const [u, v] = at(x, z), a = heading * PI / 180, way = (r, b) => [u + sin(a + b) * r * dot, v - cos(a + b) * r * dot]; g.beginPath(); g.moveTo(u, v); g.arc(u, v, 34 * dot, a - PI / 2 - .55, a - PI / 2 + .55); g.closePath(); g.fillStyle = '#19d3ff55'; g.fill();
    g.beginPath(); g.moveTo(...way(9, 0)); g.lineTo(...way(8, 2.5)); g.lineTo(...way(3, PI)); g.lineTo(...way(8, -2.5)); g.closePath(); g.fillStyle = '#19d3ff'; g.fill(); g.lineWidth = 1.5 * dot; g.strokeStyle = '#06222b'; g.stroke();
  }
  new ResizeObserver(() => { drawn = ''; draw(); }).observe(canvas);
  return { draw, get big() { return big; }, view };
}
