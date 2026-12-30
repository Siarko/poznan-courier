/* How an object stands: { rot, pitch, roll, scale }, all but rot may be missing. rot: degrees clockwise from north, pitch: around its own axis to the east,
   roll: around its own axis to the south; applied in the order roll, pitch, rot. Matrices are 3 × 3 by rows in the axes of the map: x east, y up, z south. */
const { PI, cos, sin, asin, atan2, abs, round, hypot } = Math, RAD = PI / 180, tenth = v => round(v * 10) / 10 || 0;
export const tilted = p => !!(p.pitch || p.roll), UPRIGHT = { pitch: 0, roll: 0, scale: 1 };
/* only what differs from an upright object of its own size */
export const poseOf = p => { const r = {}; for (const k in UPRIGHT) if (Number.isFinite(p[k]) && p[k] != UPRIGHT[k]) r[k] = p[k]; return r; };
export function matrixOf({ rot = 0, pitch = 0, roll = 0 }) {
  const a = cos(rot * RAD), b = -sin(rot * RAD), c = cos(pitch * RAD), d = sin(pitch * RAD), e = cos(roll * RAD), f = sin(roll * RAD);
  return [a * e + b * d * f, b * d * e - a * f, b * c, c * f, c * e, -d, a * d * f - b * e, b * f + a * d * e, a * c];
}
export function anglesOf(m) {
  const flat = abs(m[5]) > .99999, rot = flat ? atan2(m[6], m[0]) : -atan2(m[2], m[8]), r = tenth(rot / RAD); return { rot: ((r % 360) + 360) % 360, pitch: tenth(-asin(Math.max(-1, Math.min(1, m[5]))) / RAD), roll: flat ? 0 : tenth(atan2(m[3], m[4]) / RAD) };
}
export const times = (a, b) => [0, 3, 6].flatMap(i => [0, 1, 2].map(j => a[i] * b[j] + a[i + 1] * b[j + 3] + a[i + 2] * b[j + 6])), across = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const put = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
/* turn around an axis through the origin, right-handed */
export function turnAbout([x, y, z], degrees) { const c = cos(degrees * RAD), s = sin(degrees * RAD), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }
/* what is left to apply to a thing of the right rot: tilt and size */
export const leanOf = q => times(matrixOf(q), across(matrixOf({ rot: q.rot }))).map(v => v * (q.scale ?? 1));
/* the point of a leaning thing that is now at x, y, z from its foot, before it was tilted and scaled */
export function unlean(m, x, y, z) { const s = hypot(m[0], m[1], m[2]) ** 2; return put(across(m), x, y, z).map(v => v / s); }
/* box around a leaning box { x, y, z: half sizes } standing on its foot and turned by `yaw` (radians): half sizes in the turned axes and the middle in the axes of the map */
export function boxAround(m, yaw, { x, y, z }) { const t = matrixOf({ rot: -yaw / RAD }), l = times(across(t), times(m, t)), half = [0, 3, 6].map(i => abs(l[i]) * x + abs(l[i + 1]) * y + abs(l[i + 2]) * z); return { half, middle: put(m, 0, y, 0) }; }
