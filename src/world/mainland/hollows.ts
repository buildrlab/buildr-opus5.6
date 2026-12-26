/** The caves at Maghera as a formula, the same in here and on the graphics card: keep the two alike. Metres, in the mainland's own places. */
import { clamp, lerp, smooth } from '../noise';

/** One run of a cave: from x, z to x, z; half its width and how high it is, at either end */
type Run = [number, number, number, number, number, number, number, number];
const RUNS: Run[] = [
  [-223, -548, -258, -551, 5.4, 4.3, 10.5, 6.6],   // the big one
  [-261, -558, -257, -582, 2.7, 2.2, 5.6, 5.0],    // a passage off its back
  [-257, -582, -262, -613, 2.2, 3.5, 5.0, 7.6],    // out to the open sea
  [-223, -518, -244, -521, 2.4, 1.8, 8.2, 4.8],    // a cleft, for whoever squeezes in
];
/** Where the two of them open on the strand: z, and half the width */
export const MOUTHS = [[-548, 5.4], [-518, 2.4]] as const;
/** The room at the back: middle, half its length, its height over 1.2 m and half its width */
const ROOM = [-263, -553, 8.0, 6.6, 6.6] as const;
export const MAG = { x0: -276, x1: -216, z0: -618, z1: -508, top: 13, room: { x: ROOM[0], z: ROOM[1] } };

const smin = (a: number, b: number, k: number) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const bulge = (x: number, y: number, z: number) => 0.30 * Math.sin(x * 0.83 + 1.6 * Math.sin(y * 0.62) + z * 0.21) + 0.24 * Math.sin(y * 1.55 + 0.35 * x + 1.2 * Math.sin(z * 0.55)) + 0.18 * Math.sin(z * 1.27 - x * 0.47 + y * 0.9);
/** Metres from the rock, negative in the open */
export function mag(x: number, y: number, z: number): number {
  let d = 1e3;
  for (const [ax, az, bx, bz, w0, w1, t0, t1] of RUNS) {
    const ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1), hw = lerp(w0, w1, t), top = lerp(t0, t1, t);
    d = smin(d, (Math.hypot(Math.hypot(x - ax - ex * t, z - az - ez * t) / hw, Math.max(y - 1.2, 0) / (top - 1.2)) - 1) * hw, 1.2);
  }
  d = smin(d, (Math.hypot((x - ROOM[0]) / ROOM[2], Math.max(y - 1.2, 0) / ROOM[3], (z - ROOM[1]) / ROOM[4]) - 1) * 6.6, 1.6);
  return d + bulge(x, y, z) * 0.8;
}
/** The sand within */
export const magBed = (x: number, z: number) => 0.93 + 0.60 * smooth(-226, -256, x) * smooth(-572, -560, z) + 0.45 * smooth(-574, -562, z) * smooth(-226, -256, x) - 0.50 * smooth(-588, -604, z) + 1.05 * smooth(-534, -526, z) + 0.05 * Math.sin(x * 0.7 + z * 0.4);

const f = (v: number) => v.toFixed(3);
export const HOLLOWS = /* glsl */ `
#ifndef SK_HOLLOWS
#define SK_HOLLOWS
float skMagRun(vec3 p, vec4 l, vec4 s) {
  vec2 e = l.zw - l.xy, q = p.xz - l.xy; float t = clamp(dot(q, e) / dot(e, e), 0.0, 1.0), hw = mix(s.x, s.y, t);
  return (length(vec2(length(q - e * t) / hw, max(p.y - 1.2, 0.0) / (mix(s.z, s.w, t) - 1.2))) - 1.0) * hw;
}
float skMag(vec3 p) {
  float d = 1000.0;
  ${RUNS.map((r) => `d = skCaveSmin(d, skMagRun(p, vec4(${r.slice(0, 4).map(f)}), vec4(${r.slice(4).map(f)})), 1.2);`).join('\n  ')}
  d = skCaveSmin(d, (length(vec3((p.x - ${f(ROOM[0])}) / ${f(ROOM[2])}, max(p.y - 1.2, 0.0) / ${f(ROOM[3])}, (p.z - ${f(ROOM[1])}) / ${f(ROOM[4])})) - 1.0) * 6.6, 1.6);
  return d + skCaveBulge(p) * 0.8;
}
float skMagBed(vec2 q) {
  return 0.93 + 0.60 * smoothstep(-226.0, -256.0, q.x) * smoothstep(-572.0, -560.0, q.y) + 0.45 * smoothstep(-574.0, -562.0, q.y) * smoothstep(-226.0, -256.0, q.x) - 0.50 * smoothstep(-588.0, -604.0, q.y) + 1.05 * smoothstep(-534.0, -526.0, q.y) + 0.05 * sin(q.x * 0.7 + q.y * 0.4);
}
bool skMagNear(vec3 p) { return p.x > ${f(MAG.x0)} && p.x < ${f(MAG.x1)} && p.z > ${f(MAG.z0)} && p.z < ${f(MAG.z1)} && p.y < ${f(MAG.top)}; }
/** 0 out on the strand, 1 well in */
float skMagIn(vec3 p) {
  if (!skMagNear(p)) return 0.0;
  return smoothstep(-228.0, -236.0, p.x) * smoothstep(-608.0, -600.0, p.z) * smoothstep(1.6, 0.7, skMag(p));
}
/** The bright mouths, the sun when it looks straight in, and what the walls hand on */
vec3 skMagLight(vec3 p, vec3 n) {
  vec3 day = (aAmbSky * 0.70 + aSunCol * 0.13) * mix(1.0, 0.45, aNight), sum = vec3(0.0); float cleft = smoothstep(-535.0, -531.0, p.z);
  for (int i = 0; i < 3; i++) {
    vec3 m = i == 0 ? vec3(-227.0, 4.4, -548.0) : i == 1 ? vec3(-262.0, 3.6, -610.0) : vec3(-227.0, 3.8, -518.0);
    float sees = i == 0 ? (1.0 - cleft) * smoothstep(-572.0, -556.0, p.z) : i == 1 ? 0.75 * smoothstep(-553.0, -572.0, p.z) : 0.55 * cleft;
    if (sees <= 0.0) continue;
    vec3 v = m - p; float d2 = dot(v, v); v *= inversesqrt(d2 + 0.01);
    float near0 = 78.0 / (62.0 + d2 * 0.27); sum += day * sees * (0.26 + 0.74 * max(dot(n, v), 0.0)) * near0;
    sum += (aSunCol * 0.17 + aAmbSky * 0.10) * vec3(1.0, 0.88, 0.70) * mix(1.0, 0.2, aNight) * sees * max(0.35 - n.y, 0.0) * near0 * near0 * (0.35 + 0.65 * smoothstep(-227.0, -236.0, p.x)); // thrown up off the bright sand outside
  }
  sum += day * (0.185 + 0.08 * max(n.y, 0.0) + 0.07 * max(n.x, 0.0));
  if (aSunDir.x > 0.15 && dot(n, aSunDir) > 0.0) {
    float on = 1.0;
    for (int i = 1; i <= 9; i++) { vec3 s = p + aSunDir * (0.35 + float(i * i) * 0.52); if (s.x > -229.0) break; on = min(on, clamp(-skMag(s) * 2.2, 0.0, 1.0)); }
    sum += aSunCol * on * dot(n, aSunDir) * 0.85;
  }
  return sum;
}
#endif
`;
