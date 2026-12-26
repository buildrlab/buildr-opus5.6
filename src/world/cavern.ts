/**
 * The shape of the sea cave, for the island that places it, the mesh that lines it, the walls that stop a boat,
 * and (as GLSL) the cliff that opens for it and the water inside. All in the cave's own metres:
 * u in from the mouth, w to the right going in, y above the sea.
 */
import { clamp, lerp, smooth } from './noise';

/** Middle of the mouth at the waterline, the way in (s, c), which hand the passage bends to, and the height of the ground over the hole */
export interface CavePlan { x: number; z: number; s: number; c: number; hand: number; lid: number; /** ground round the hole that has been let down */ lip: number }

export const CAVE = {
  /** chamber: middle, half length, half width, where its walls start to lean in, and how far it rises from there */
  u: 28, long: 13.6, wide: 11.6, spring: 3.4, rise: 10.4,
  /** the hole in the roof */
  holeU: 25.5, holeW: -1.6, hole: 2.7, roof: 13.8,
  /** the carving: middle of it, up the back wall */
  carveY: 3.5,
  end: 42.5,
};

const half = (u: number) => lerp(6.0, 5.1, smooth(0, 13, u));
const arch = (u: number) => lerp(9.4, 7.0, smooth(0, 15, u));
const bend = (u: number, hand: number) => hand * 2.3 * Math.sin(clamp(u / 21, 0, 1) * Math.PI);
const smin = (a: number, b: number, k: number) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const bulge = (u: number, w: number, y: number) =>
  0.30 * Math.sin(u * 0.83 + 1.6 * Math.sin(y * 0.62) + w * 0.21) + 0.24 * Math.sin(y * 1.55 + 0.35 * u + 1.2 * Math.sin(w * 0.55)) + 0.18 * Math.sin(w * 1.27 - u * 0.47 + y * 0.9);

/** Metres from the rock, negative in the open; the floor is not in it */
export function hollow(u: number, w: number, y: number, hand: number): number {
  const lift = Math.max(y - 2.2, 0) / (arch(u) - 2.2), hw = half(u);
  let d = (Math.hypot((w - bend(u, hand)) / hw, lift) - 1) * hw;
  if (u > 24) d = Math.max(d, u - 24);
  const k = Math.hypot((u - CAVE.u) / CAVE.long, w / CAVE.wide, Math.max(y - CAVE.spring, 0) / CAVE.rise);
  d = smin(d, (k - 1) * 11, 2.4);
  if (y > 8) d = smin(d, Math.max(Math.hypot(u - CAVE.holeU, w - CAVE.holeW) - CAVE.hole - 0.05 * Math.max(0, y - CAVE.roof), 9.5 - y), 1.6);
  return d + bulge(u, w, y);
}

/** The floor: deep all the way in, then a shingle bank against the back wall */
export function bedAt(u: number, w: number): number {
  const e = u + 0.028 * w * w * smooth(27, 34, u);
  return -4.7 + 3.9 * smooth(26.5, 33, e) + 2.5 * smooth(32, 39.5, e) + 0.12 * Math.sin(u * 1.1 + w * 0.7) * smooth(30, 34, u);
}

export const toCave = (p: CavePlan, x: number, z: number) => { const dx = x - p.x, dz = z - p.z; return { u: dx * p.s + dz * p.c, w: dx * p.c - dz * p.s }; };
/** Over the mouth of the cave the ground is only there on the map: what is set on it there would hang in the arch */
export const overMouth = (p: CavePlan | undefined, x: number, z: number, y: number) => { if (!p || y > 10.5) return false; const e = toCave(p, x, z); return e.u > -8 && e.u < 12 && Math.abs(e.w) < 8.5; };
export const fromCave = (p: CavePlan, u: number, w: number) => ({ x: p.x + p.s * u + p.c * w, z: p.z + p.c * u - p.s * w });

const f = (v: number) => v.toFixed(3);
/** Needs ATM. aCaveAt: mouth x, z, and the way in; aCaveOn.x: bend, y: 1 while she is near enough for it to matter */
export const CAVERN = /* glsl */ `
#ifndef SK_CAVERN
#define SK_CAVERN
vec2 skCaveUW(vec2 xz) { vec2 d = xz - aCaveAt.xy; return vec2(d.x * aCaveAt.z + d.y * aCaveAt.w, d.x * aCaveAt.w - d.y * aCaveAt.z); }
float skCaveSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float skCaveBulge(vec3 q) {
  return 0.30 * sin(q.x * 0.83 + 1.6 * sin(q.y * 0.62) + q.z * 0.21) + 0.24 * sin(q.y * 1.55 + 0.35 * q.x + 1.2 * sin(q.z * 0.55)) + 0.18 * sin(q.z * 1.27 - q.x * 0.47 + q.y * 0.9);
}
/** q: u, y, w. Metres from the rock, negative in the open */
float skHollow(vec3 q) {
  float u = q.x, y = q.y, w = q.z, hw = mix(6.0, 5.1, smoothstep(0.0, 13.0, u)), top = mix(9.4, 7.0, smoothstep(0.0, 15.0, u));
  float d = (length(vec2((w - aCaveOn.x * 2.3 * sin(clamp(u / 21.0, 0.0, 1.0) * 3.14159265)) / hw, max(y - 2.2, 0.0) / (top - 2.2))) - 1.0) * hw;
  if (u > 24.0) d = max(d, u - 24.0);
  float k = length(vec3((u - ${f(CAVE.u)}) / ${f(CAVE.long)}, w / ${f(CAVE.wide)}, max(y - ${f(CAVE.spring)}, 0.0) / ${f(CAVE.rise)}));
  d = skCaveSmin(d, (k - 1.0) * 11.0, 2.4);
  if (y > 8.0) d = skCaveSmin(d, max(length(vec2(u - ${f(CAVE.holeU)}, w - ${f(CAVE.holeW)})) - ${f(CAVE.hole)} - 0.05 * max(0.0, y - ${f(CAVE.roof)}), 9.5 - y), 1.6);
  return d + skCaveBulge(q);
}
float skCaveBed(vec2 q) {
  float e = q.x + 0.028 * q.y * q.y * smoothstep(27.0, 34.0, q.x);
  return -4.7 + 3.9 * smoothstep(26.5, 33.0, e) + 2.5 * smoothstep(32.0, 39.5, e) + 0.12 * sin(q.x * 1.1 + q.y * 0.7) * smoothstep(30.0, 34.0, q.x);
}
/** Under the cliff: 0 outside the mouth, 1 well in */
float skCaveIn(vec3 p) {
  if (aCaveOn.y < 0.5) return 0.0;
  vec2 q = skCaveUW(p.xz);
  if (q.x < -3.0 || q.x > ${f(CAVE.end + 1)} || abs(q.y) > 13.5 || p.y > 24.0) return 0.0;
  return smoothstep(-1.0, 7.0, q.x) * smoothstep(1.6, 0.7, skHollow(vec3(q.x, p.y, q.y))); // not the face of the cliff beside it
}
/** What lights a place in there: the bright mouth, the hole in the roof, the sun leaning in through it, green light off the water */
vec3 skCaveLight(vec3 p, vec3 n) {
  vec2 q = skCaveUW(p.xz);
  vec3 nl = vec3(n.x * aCaveAt.z + n.z * aCaveAt.w, n.y, n.x * aCaveAt.w - n.z * aCaveAt.z), at = vec3(q.x, p.y - aTide * 0.5, q.y);
  vec3 day = (aAmbSky * 0.62 + aSunCol * 0.11) * mix(1.0, 1.15, aNight), sum;
  vec3 v = vec3(-1.0, 4.2, 0.0) - at; float d2 = dot(v, v); v *= inversesqrt(d2 + 0.01);
  sum = day * (0.30 + 0.70 * max(dot(nl, v), 0.0)) * 60.0 / (60.0 + d2 * 0.42);
  v = vec3(${f(CAVE.holeU)}, ${f(CAVE.roof + 1.5)}, ${f(CAVE.holeW)}) - at; d2 = dot(v, v); v *= inversesqrt(d2 + 0.01);
  sum += (day + aSunCol * 0.10) * (0.12 + 0.88 * max(dot(nl, v), 0.0)) * mix(0.35, 1.0, max(v.y, 0.0)) * 46.0 / (26.0 + d2);
  // what the wet rock hands on from wall to wall
  sum += day * (0.10 + 0.10 * max(n.y, 0.0) + 0.16 * aNight);
  // sky straight down the chimney
  sum += day * 0.5 * smoothstep(${f(CAVE.roof - 1)}, ${f(CAVE.roof + 6)}, p.y);
  // the sun itself
  vec2 e = q - vec2(${f(CAVE.holeU)}, ${f(CAVE.holeW)}) + aCaveRay.xy * (${f(CAVE.roof)} - p.y); float r = length(e) + 0.35 * sin(atan(e.y, e.x) * 3.0 + 1.0), so = 0.25 + 0.05 * (${f(CAVE.roof)} - p.y);
  if (p.y < ${f(CAVE.roof + 0.5)}) sum += aSunCol * aCaveRay.z * smoothstep(${f(CAVE.hole - 0.3)} + so, ${f(CAVE.hole - 0.3)} - so, r) * (0.25 + 0.75 * max(n.y, 0.0)) * 0.85;
  // light come in under the water, thrown up on the rock in ripples
  float rip = texture2D(tNoise, vec2(q.x + p.y * 0.35, q.y - p.y * 0.3) * 0.085 + aTime * 0.012).r, rip2 = texture2D(tNoise, vec2(q.y, q.x + p.y * 0.4) * 0.11 - aTime * 0.010).g;
  float web = smoothstep(0.10, 0.0, abs(rip + rip2 - 1.0));
  sum += vec3(0.10, 0.62, 0.46) * dot(day, vec3(0.33)) * (0.24 + 0.95 * web) * exp(-max(q.x, 0.0) * 0.036) * exp(-max(p.y - aTide, 0.0) * 0.17) * (0.65 - 0.35 * nl.y);
  // and the cold light of whatever she has stirred
  v = aCaveGlow.xyz - p; d2 = dot(v, v);
  sum += vec3(0.05, 0.42, 1.0) * aCaveGlow.w * (0.4 + 0.6 * max(dot(n, v) * inversesqrt(d2 + 0.01), 0.0)) / (1.2 + d2 * 0.16);
  // an eye out in the daylight sees only dark in there; it opens as she comes in under the arch
  vec2 me = skCaveUW(cameraPosition.xz); float out1 = max(smoothstep(4.0, -14.0, me.x), smoothstep(14.0, 18.0, abs(me.y))) * (1.0 - aNight);
  return sum * (1.0 - out1 * mix(0.45, 0.80, smoothstep(-1.0, 14.0, q.x)));
}
#endif
`;
