import { drawGround } from '../tile.js';
const ROOFS = ['#9a948c', '#a8553f', '#6a6664', '#7e5b4a'];
/* one tile of the flat map of the city, S pixels wide, north at the top */
export function drawTile(g, S, D) {
  drawGround(g, S, D); if (!D) return; const k = S / 5000, way = (r, from) => { g.moveTo(r[from], r[from + 1]); for (let n = from + 2; n < r.length; n += 2) g.lineTo(r[n], r[n + 1]); }; g.setTransform(k, 0, 0, k, 0, 0); g.lineWidth = 5; g.strokeStyle = '#2b262280';
  for (const b of D.b) { g.beginPath(); for (let q = 9; q < b.length; q++) { way(b[q], 0); g.closePath(); } g.fillStyle = ROOFS[b[6] & 3]; g.fill('evenodd'); if (S > 400) g.stroke(); }
  g.strokeStyle = '#6b6870'; for (const r of D.r) if (r[3] & 2) { g.beginPath(); way(r, 4); g.lineWidth = Math.max(r[1], S > 400 ? 20 : 60); g.stroke(); }
  g.fillStyle = '#4f7a35'; g.beginPath(); for (let q = 0; q < D.t.length; q += 2) { const x = D.t[q] * 10, z = D.t[q + 1] * 10; g.moveTo(x + 27, z); g.arc(x, z, 27, 0, Math.PI * 2); } g.fill();
}
