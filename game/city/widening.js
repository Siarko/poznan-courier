/* How one cross-section of a street goes on as another: which lanes are the same and where the others come or go. No three.js: the worker uses it too.
   All offsets are in metres to the right of the line of the curve. */
import { DRIVEN, LINES, edgeOf, layoutOf, profile } from './roads.js';
const { min, max, abs } = Math, EPS = .05, SLIM = 1.7; // metres; a lane narrower than SLIM has no line beside it yet
export const ease = t => t * t * (3 - 2 * t);
/* metres over which a street turns from one cross-section into the next when nobody chose them; c: class of the street */
export const usualBlend = c => c ? 15 : 40;

/* lanes and what lies between them: { lanes, at: their boundaries, first: number of the first one among the strips } */
function frameOf(s) { const { lanes, width } = profile(s), at = [(s.shift || 0) - width / 2]; for (const q of lanes) at.push(at.at(-1) + q.width); return { s, lanes, at, first: s.strips.indexOf(lanes[0]) }; }
const alike = (a, b) => DRIVEN.has(a.kind) && DRIVEN.has(b.kind) ? Math.sign(a.dir || 0) == Math.sign(b.dir || 0) ? 1000 : !a.dir || !b.dir ? 500 : 0 : a.kind == b.kind ? 1000 : 0;
/* pairs of lanes that are the same one: as many as there can be, those that move the least; with equal moves the extra lane is the one by the kerb */
function pairs(A, B) {
  const n = A.lanes.length, m = B.lanes.length, best = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)), mid = (F, i) => (F.at[i] + F.at[i + 1]) / 2, gain = (i, j) => { const v = alike(A.lanes[i], B.lanes[j]); return v && v - abs(mid(A, i) - mid(B, j)) - (i + j) * 1e-3 * (A.lanes[i].dir < 0 ? -1 : 1); };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { const v = gain(i, j); best[i][j] = max(best[i + 1][j], best[i][j + 1], v ? v + best[i + 1][j + 1] : 0); }
  const out = []; for (let i = 0, j = 0; i < n && j < m;) { const v = gain(i, j); if (v && abs(best[i][j] - v - best[i + 1][j + 1]) < 1e-9) out.push([i++, j++]); else if (best[i][j] == best[i + 1][j]) i++; else j++; } return out;
}
/* The passage from a section to another: { a, b: places of all boundaries before and after, ka, kb: number of each boundary in its own section or null, styles, same: nothing moves }.
   Null when one of them has no carriageway */
export function passageOf(from, to) {
  const A = frameOf(from), B = frameOf(to); if (![A, B].every(F => F.lanes.some(q => DRIVEN.has(q.kind)))) return null; const l = []; let i = 0, j = 0; for (const [u, v] of [...pairs(A, B), [A.lanes.length, B.lanes.length]]) { while (i < u) l.push([i++, null]); while (j < v) l.push([null, j++]); if (u < A.lanes.length || v < B.lanes.length) l.push([i++, j++]); }
  const n = l.length, a = [A.at[0]], b = [B.at[0]], ka = [0], kb = [0], styles = []; l.forEach(([u, v]) => { a.push(a.at(-1) + (u == null ? 0 : A.lanes[u].width)); b.push(b.at(-1) + (v == null ? 0 : B.lanes[v].width)); ka.push(ka.at(-1) + (u != null)); kb.push(kb.at(-1) + (v != null)); });
  /* a lane that only the other section has leaves a boundary of this one in two places: the outer one goes on as it, in the middle the first */
  const own = (k, top) => k.map((v, i) => i == (v == top ? k.lastIndexOf(v) : k.indexOf(v)) ? v : null), na = own(ka, A.lanes.length), nb = own(kb, B.lanes.length);
  const style = (F, k) => { const e = edgeOf(F.s, F.first + k); return e.kind in LINES ? LINES[e.kind] : null; }; for (let i = 0; i <= n; i++) styles.push(nb[i] != null ? style(B, nb[i]) : na[i] != null ? style(A, na[i]) : null);
  return { a, b, ka: na, kb: nb, styles, same: n == A.lanes.length && n == B.lanes.length && a.every((v, i) => abs(v - b[i]) < EPS) };
}
/* places of the boundaries t of the way through, 0..1 */
export const placesAt = (p, t) => { const e = ease(min(1, max(0, t))); return p.a.map((v, i) => v + (p.b[i] - v) * e); };
/* where something that stands at the offset o of a whole section stands there; side: 'a' or 'b', the section that it belongs to */
export function movedBy(p, side, o, t) {
  const from = p[side], k = p['k' + side], now = placesAt(p, t), ends = k.flatMap((v, i) => v == null ? [] : [i]), lo = ends[0], hi = ends.at(-1); if (o <= from[lo] + .001) return o + now[lo] - from[lo]; if (o >= from[hi] - .001) return o + now[hi] - from[hi];
  const i = ends.findIndex(i => from[i] > o), u = ends[i - 1], v = ends[i]; return now[u] + (now[v] - now[u]) * (o - from[u]) / (from[v] - from[u] || 1);
}
/* the lines between lanes there: [[number of the boundary, style, place], …] */
export function linesAt(p, t) { const now = placesAt(p, t), n = now.length - 1, out = []; p.styles.forEach((s, i) => { if (s == null) return; const l = i ? now[i] - now[i - 1] : 9, r = i < n ? now[i + 1] - now[i] : 9; if (min(l, r) >= SLIM || i == 0 || i == n) out.push([i, s, now[i] + (i ? i == n ? -.2 : 0 : .2)]); }); return out; }
/* The place of the middle of a section's carriageway that keeps one of its sides where it was. side: 'right' = it grows or shrinks on the right */
export function shiftFor(before, strips, side) { const s = { strips }, w = profile(s).width, p = profile(before).width, at = before.shift || 0, v = side == 'right' ? at - p / 2 + w / 2 : side == 'left' ? at + p / 2 - w / 2 : at; return abs(v) < .005 ? undefined : Math.round(v * 100) / 100; }
/* on which side it grows or shrinks: right, left, both, or null when neither */
export function sideOf(before, s) { const w = profile(s).width, p = profile(before).width, l = (s.shift || 0) - w / 2 - (before.shift || 0) + p / 2, r = (s.shift || 0) + w / 2 - (before.shift || 0) - p / 2; return abs(w - p) < EPS ? null : abs(l) < EPS ? 'right' : abs(r) < EPS ? 'left' : abs(l + r) < EPS ? 'both' : null; }
/* edges of the carriageway along a street, with the places where it widens: s → [left, right]; starts: metres at which its sections begin, L: its length */
export function sidesOf(q, starts, L) {
  const S = q.sections, edges = s => { const w = profile(s).width / 2, o = s.shift || 0; return [o - w, o + w]; }, step = (a, b, t) => { const p = passageOf(a, b); if (!p) return edges(t < .5 ? a : b); const l = placesAt(p, t); return [l[0], l.at(-1)]; }, other = e => typeof q.ends?.[e] == 'object' ? q.ends[e] : null;
  return s => { let i = 0; while (i + 1 < S.length && starts[i + 1] <= s) i++; const from = i ? starts[i] : 0, to = i + 1 < S.length ? starts[i + 1] : L, before = i ? S[i - 1] : other(0), after = i + 1 == S.length ? other(1) : null, room = (to - from) / (before && after ? 2 : 1), u = before ? min(i ? S[i].blend ?? 15 : before.blend, room) : 0, v = after ? min(after.blend, room) : 0; return u > 1 && s < from + u ? step(before, S[i], (s - from) / u) : v > 1 && s > to - v ? step(S[i], after, (s - to + v) / v) : edges(S[i]); };
}
