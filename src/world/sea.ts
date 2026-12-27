import * as THREE from 'three';
import { shared } from './atmosphere';
import { ATM, LAND, RINGS } from './glsl';
import { GRAIN } from './grain';
import { LANDTEX, type LandTextures } from './land';
import { SURF } from './surf';
import { STIR, stirs, lamp } from './cave';
import { CLOUDMAP, type CloudMap } from './clouds';
import { DEEP, great, hull, LEAN, lee, race, RISE, ROLLERS, SHARP } from '../core/swell';

const f = (v: number) => v.toFixed(5);
/** the lee of the sea cave: x, z, near, far */
const uLee = { value: new THREE.Vector4() };
/** how much taller than a gale's the long waves are */
const uHigh = { value: 1 };
/** one great sea by itself: where its crest is, how high, half how wide */
const uHull = { value: new THREE.Vector2(1e6, 1e6) };
const uGreat = { value: new THREE.Vector3(0, 0, 1) };

/** The long waves of a gale, the same sums as swellAt in core/swell.ts, so that boats ride on what is drawn. */
export const ROLLING = /* glsl */ `
uniform vec4 uLee; uniform float uHigh; uniform vec3 uGreat;
float skOpen(vec2 p) { return smoothstep(uLee.z, uLee.w, distance(p, uLee.xy)); }
/** how much of the gale's sea there is here, 0..1 */
float skRough(vec2 p, float depth) { return aStorm > ${f(RISE[0])} ? smoothstep(${f(RISE[0])}, ${f(RISE[1])}, aStorm) * skOpen(p) * smoothstep(${f(DEEP[0])}, ${f(DEEP[1])}, depth) : 0.0; }
/** x height, yz slope, w how near this is to breaking: 1 at the top of the highest. fine: metres between samples, so that waves too short for them fade */
vec4 skRollers(vec2 p, float fine) {
  vec4 o = vec4(0.0); float at, s2, c2, a;
${ROLLERS.map((r) => { const k = 6.2832 / r.length; return `  at = dot(p, vec2(${f(r.x)}, ${f(r.z)})) * ${f(k)} - ${f(Math.sqrt(9.8 * k) * 0.82)} * aTime + ${f(r.start)}; s2 = sin(2.0 * at); c2 = cos(2.0 * at); a = ${f(r.high)} * smoothstep(fine * 1.6, fine * 4.0, ${f(r.length)});
  o.x += a * (sin(at) - ${f(SHARP)} * c2 - ${f(LEAN)} * s2); o.yz += vec2(${f(r.x)}, ${f(r.z)}) * a * ${f(k)} * (cos(at) + ${f(2 * SHARP)} * s2 - ${f(2 * LEAN)} * c2);`; }).join('\n')}
  o.w = o.x / ${f(ROLLERS.reduce((n, r) => n + r.high, 0) * (1 + SHARP))};
  o.xyz *= uHigh;
  if (uGreat.y > 0.0) { vec2 way = vec2(${f(ROLLERS[0].x)}, ${f(ROLLERS[0].z)}); float off = (dot(p, way) - uGreat.x) / uGreat.z, up = uGreat.y * exp(-off * off); o.x += up; o.yz -= way * 2.0 * off * up / uGreat.z; o.w = mix(o.w, 0.95, smoothstep(0.80, 0.98, up / 7.0)); }
  return o;
}
`;

const WAVES = /* glsl */ `
const int NW = 6;
/** Rolling swell. xyz offset, and the slope for the normal. size fades waves too short for the mesh. */
vec3 skSwell(vec2 p, float mesh, float depth, out vec2 slope, out float crest) {
  vec3 o = vec3(0.0); slope = vec2(0.0); crest = 0.0;
  float st = aStorm, open = st > 0.0 ? skOpen(p) : 1.0, amp = 0.13 + 0.73 * (st * st * 0.75 + st * 0.25) * open - 0.3 * smoothstep(${f(RISE[0])}, ${f(RISE[1])}, st) * open;
  float len = 58.0, ang = 0.0, shore = smoothstep(-0.3, 9.0, depth);
  vec2 wd = normalize(aWindDir + 1e-3);
  for (int i = 0; i < NW; i++) {
    float a = ang * 0.62;
    vec2 d = mat2(cos(a), sin(a), -sin(a), cos(a)) * wd;
    float k = 6.2832 / len, w = sqrt(9.8 * k) * 0.82;
    float A = amp * len * 0.0165 * smoothstep(mesh * 1.6, mesh * 4.0, len) * mix(0.12, 1.0, shore);
    float ph = dot(d, p) * k - w * aTime + float(i) * 1.7;
    float c = cos(ph), s = sin(ph);
    o.xz += d * c * A * 0.75; o.y += s * A;
    slope += d * c * A * k;
    crest += s * A * k;
    len *= 0.64; ang = -ang + (ang > 0.0 ? -0.35 : 0.55) ;
  }
  { float g = skRough(p, depth); if (g > 0.0) o.y += g * skRollers(p, mesh).x; } // their slope is worked out for each pixel
  return o;
}
`;

const vert = /* glsl */ `
${ATM}
uniform vec2 uCentre, uHull;
attribute float aMesh;
varying vec3 vP; varying vec2 vSlope; varying float vCrest; varying float vMesh; varying vec2 vAt;
${LANDTEX}
${LAND}
${ROLLING}
${SURF}
${WAVES}
void main() {
  vec2 xz = position.xz + uCentre;
  vec2 e = abs(xz) - 760.0;
  float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(xz);
  if (aCaveOn.y > 0.5) { vec2 q = skCaveUW(xz); if (q.x > -2.0 && q.x < 44.0 && abs(q.y) < 14.0) bed = min(bed, skCaveBed(q)); } // under the cliff
  vec3 o = skSwell(xz, aMesh, aTide - bed, vSlope, vCrest);
  if (aCaveOn.y < 0.5 && aTide - bed < 1.1 && aMesh < 8.0) o.y += skRunUp(xz, aTide - bed) * smoothstep(8.0, 3.0, aMesh);
  if (aCaveOn.y < 0.5 && aTide - bed < 3.6 && aMesh < 3.0) o.y += skBore(xz, aTide - bed) * smoothstep(3.0, 1.2, aMesh) * smoothstep(3.0, 11.0, distance(xz, uHull)); // boats do not feel these, so none goes through one
  vP = vec3(xz.x + o.x, aTide + o.y, xz.y + o.z);
  vMesh = aMesh; vAt = xz;
  // The sheet stops at the camera's reach, which from a cliff top is well short of the horizon. Its last stretch stands for all the sea beyond it.
  vec3 at = vP; vec2 off = vP.xz - cameraPosition.xz; float D = length(off);
  if (D > 3100.0) {
    float s = min(D, 4040.0), real = s + (s - 3100.0) * (s - 3100.0) / (4070.0 - s); off /= D;
    at = vec3(cameraPosition.x + off.x * s, cameraPosition.y + (vP.y - cameraPosition.y) * s / real, cameraPosition.z + off.y * s);
    vP.xz = cameraPosition.xz + off * real;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

const frag = (taps: number) => /* glsl */ `
#define TAPS ${taps}
${ATM}
${LAND}
${LANDTEX}
${CLOUDMAP}
${STIR}
${GRAIN}
${RINGS}
${ROLLING}
${SURF}
varying vec3 vP; varying vec2 vSlope; varying float vCrest; varying float vMesh; varying vec2 vAt;
uniform vec4 uLantern, uLamp;
/** A flame near the water: a warm pool under it, and its picture drawn out toward the eye and broken by every ripple */
vec3 skFlame(vec4 lamp, vec3 n, vec3 rr, vec3 body, float foam) {
  vec3 d = lamp.xyz - vP; float d2 = dot(d, d); vec3 l = d * inversesqrt(d2);
  float s = max(dot(rr, l), 0.0), up = max(dot(n, l), 0.0);
  return vec3(1.0, 0.50, 0.18) * lamp.w * ((body * 2.2 + 0.55 * foam) * up / (0.7 + 0.45 * d2) + (0.05 * pow(s, 14.0) + 0.42 * pow(s, 90.0) + 2.2 * pow(s, 700.0)) / (1.0 + 0.012 * d2));
}
void main() {
  vec3 v = vP - cameraPosition;
  float L = length(v);
  v /= L;
  vec2 e = abs(vP.xz) - 760.0;
  float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(vP.xz);
  // under the cliff the water lies over the cave's own floor
  float rockAt = -9.0, cave = 0.0; vec2 cq = vec2(-99.0, 0.0);
  if (aCaveOn.y > 0.5) {
    cq = skCaveUW(vP.xz);
    if (cq.x > -8.0 && cq.x < 44.0 && abs(cq.y) < 14.0) { rockAt = skHollow(vec3(cq.x, vP.y, cq.y)); if (rockAt < 1.0) { bed = min(bed, skCaveBed(cq)); cave = skCaveIn(vP); } }
  }
  float depth = vP.y - bed;
  if (depth < -0.02) discard;

  // two scales of drifting ripple
  vec2 wd = normalize(aWindDir + 1e-3), q = vP.xz;
  float near = 1.0 / (1.0 + L * 0.012);
  vec2 a1 = q * 0.045 + wd * aTime * -0.016, a2 = q.yx * 0.13 + wd * aTime * 0.028;
  vec4 r1 = texture2D(tNoise, a1), r2 = texture2D(tNoise, a2);
  vec4 r1x = texture2D(tNoise, a1 + vec2(0.012, 0.0)), r1z = texture2D(tNoise, a1 + vec2(0.0, 0.012));
  vec2 rip = vec2(r1x.r - r1.r, r1z.r - r1.r) * 5.0 + (vec2(r2.r, r2.a) - 0.5) * 0.5 * near;
  vec2 vSlopeAdd = vec2(0.0); float gale = skRough(vAt, depth); vec4 big = vec4(0.0);
  if (gale > 0.0) big = skRollers(vAt, min(L * L * 0.0009 / max(cameraPosition.y - vP.y, 1.0), L * 0.012)) * gale;
  // On a fair day a breeze is never the same all over: where a gust has its paw down the water is roughened and dark, and between there are long smooth slicks.
  float fair = (1.0 - gale) * (1.0 - smoothstep(0.30, 0.60, aStorm)) * (1.0 - cave), paw = 0.0, slick = 0.0;
  if (fair > 0.0) {
    vec4 br = texture2D(tNoise, vec2(dot(q, wd) * 0.0040 - aTime * 0.0060, dot(q, vec2(-wd.y, wd.x)) * 0.0105), 1.5);
    paw = fair * smoothstep(0.50, 0.76, br.r) * mix(1.0, 0.55, smoothstep(120.0, 700.0, L)); slick = fair * smoothstep(0.58, 0.76, br.b) * (1.0 - paw) * (1.0 - smoothstep(0.10, 0.45, aStorm));
    rip *= mix(1.0, (0.34 + 0.50 * paw) * (1.0 - 0.75 * slick), fair); // and the slow heave under the ripples bends the light only a little
  }
  // how the bed rises toward the land, and the waves that feel it
  float climb = 0.0; vec2 toLand = vec2(0.0);
  if (depth < 16.0 && L < 700.0) {
    float hx = skHeight(vP.xz + vec2(3.0, 0.0)) - bed, hz0 = skHeight(vP.xz + vec2(0.0, 3.0)) - bed, hx2 = skHeight(vP.xz - vec2(3.0, 0.0)) - bed, hz2 = skHeight(vP.xz - vec2(0.0, 3.0)) - bed;
    climb = max(max(hx, hx2), max(hz0, hz2)); toLand = vec2(hx - hx2, hz0 - hz2); toLand /= length(toLand) + 0.02;
  }
  float still = aTide - bed, beach = smoothstep(1.3, 0.7, climb) * (1.0 - cave) * smoothstep(0.02, 0.10, climb), fall1 = max(climb / 3.0, 0.02), behind = 99.0, gap = 12.0, bore = 0.0; vec2 surf = vec2(0.5);
  if (beach > 0.0 && still < 4.5) {
    surf = skSurf(vP.xz, still); float rate = 0.060 + 0.475 * fall1 / sqrt(max(still, 0.05)); gap = 1.0 / rate; behind = surf.x * gap; // metres since the crest went by, and to the next one
    bore = beach * smoothstep(mix(4.5, 2.9, fair), mix(2.2, 1.3, fair), still) * smoothstep(0.02, 0.35, still); // further out it is only a swell, with no edge to it
    // steep in front of the crest, long behind it
    float up = surf.x > 0.5 ? smoothstep(min(2.2, gap * 0.4), 0.0, (1.0 - surf.x) * gap) : 0.0, dn1 = smoothstep(gap * 0.6, 0.0, behind) * smoothstep(0.0, 0.3, behind);
    vSlopeAdd = toLand * bore * (0.45 + 0.35 * surf.y) * (dn1 * 0.22 - up * 0.7) * mix(smoothstep(400.0, 120.0, L), 0.85 * smoothstep(75.0, 12.0, L), smoothstep(0.35, 0.65, aStorm)); // under a dark sky the front of a small breaker, seen from up the strand, is a black dash
  }
  float chop = mix(0.10, 0.34, aStorm), close = smoothstep(90.0, 20.0, L);
  vec2 small = vec2(0.0);
  if (close > 0.0) { // small wind ripples running over the swell, and rings when it rains
    // four trains of them, each a smooth ridge, bent by the slower noise so that none runs straight
    vec2 bend = (r1.rg - 0.5) * 5.0 + (vec2(r2.r, r2.b) - 0.5) * 1.6; float puff = mix(0.35 + 1.1 * smoothstep(0.36, 0.64, r1.b), (0.55 + 0.35 * r1.b + 0.75 * paw) * (1.0 - 0.80 * slick), fair), px = L * 0.0016 / max(0.10, -v.y);
    vec4 kk = vec4(3.1, 5.3, 9.1, 15.0), ph = vec4(dot(q, wd), dot(q, vec2(wd.x * 0.87 - wd.y * 0.5, wd.y * 0.87 + wd.x * 0.5)), dot(q, vec2(wd.x * 0.80 + wd.y * 0.6, wd.y * 0.80 - wd.x * 0.6)), dot(q, vec2(wd.x * 0.97 - wd.y * 0.26, wd.y * 0.97 + wd.x * 0.26))) * kk
      + (bend.x + bend.y * vec4(1.0, -0.8, 0.7, -1.0)) * vec4(0.8, 1.1, 1.5, 2.1) - sqrt(kk * 9.8) * aTime;
    vec4 st4 = cos(ph) * vec4(0.060, 0.058, 0.052, 0.045) * smoothstep(vec4(1.0), vec4(0.25), kk * px * 0.5) * puff * (1.0 + 0.9 * aStorm);
    small = wd * (st4.x + 0.97 * st4.w) + vec2(wd.x * 0.87 - wd.y * 0.5, wd.y * 0.87 + wd.x * 0.5) * st4.y + vec2(wd.x * 0.80 + wd.y * 0.6, wd.y * 0.80 - wd.x * 0.6) * st4.z;
    float wetAir = max(aStorm * 0.9, aRain); if (wetAir > 0.05) rip += skRings(q) * mix(2.4, 1.1, gale) * wetAir * smoothstep(26.0, 5.0, L);
  }
  vec2 lean = vSlope + big.yz + small * close + vSlopeAdd;
  vec3 n = normalize(vec3(-lean.x - rip.x * chop, 1.0, -lean.y - rip.y * chop));

  // colour of the water itself, laid down in painted steps
  float dn = depth + (r1.b - 0.5) * 1.6;
  vec3 shallow = mix(vec3(0.112, 0.218, 0.176), vec3(0.120, 0.205, 0.185), aStorm);
  vec3 mid = mix(vec3(0.028, 0.128, 0.132), vec3(0.050, 0.108, 0.110), aStorm);
  vec3 deep = mix(vec3(0.010, 0.058, 0.086), vec3(0.018, 0.045, 0.053), aStorm);
  { float g = smoothstep(0.4, 0.8, aStorm); shallow = mix(shallow, vec3(0.085, 0.120, 0.112), g); mid = mix(mid, vec3(0.034, 0.060, 0.062), g); }
  vec3 body = mix(shallow, mid, smoothstep(0.6, 4.6, dn));
  body = mix(body, deep, smoothstep(4.0, 17.0, dn));
  float sun = skSunAt(vP);
  vec3 light = aAmbSky * 0.62 + aSunCol * sun * (0.16 + 0.30 * max(aSunDir.y, 0.0));
  vec3 c = body * light;
  c *= 1.0 - 0.45 * gale * smoothstep(0.15, -0.75, big.w) * smoothstep(240.0, 50.0, L); // the troughs lie in the shade of the waves on either side
  // light through the back of a wave
  // the great sea by itself: how far ahead of its crest this is, in half widths, and how much of it there is
  vec2 way = vec2(${f(ROLLERS[0].x)}, ${f(ROLLERS[0].z)}); float ahead = 9.0, tall = 0.0;
  if (gale > 0.0 && uGreat.y > 0.5) { ahead = (dot(vAt, way) - uGreat.x) / uGreat.z; tall = gale * smoothstep(1.5, 6.0, uGreat.y) * exp(-ahead * ahead); }
  float thin = clamp(vCrest * 1.6 + 0.15 + max(big.w, 0.0) * 0.9, 0.0, 1.0) * pow(max(dot(v, aSunDir) * 0.5 + 0.5, 0.0), 3.0);
  c += vec3(0.05, 0.34, 0.27) * thin * aSunCol * sun * 0.35;

  if (gale > 0.0) { // under a gale's sky there is no sun to do it: the top of a steep wave is thin, and the sky behind it shows through green
    float lip = max(smoothstep(0.45, 1.05, big.w) * 0.45, smoothstep(0.50, 0.97, tall)) * smoothstep(-0.02, 0.22, dot(lean, normalize(v.xz + 1e-4))) * (0.75 + 0.5 * r1.b);
    c += vec3(0.040, 0.150, 0.118) * lip * gale * (aAmbSky * 0.95 + aHorizon * 0.25 + aSunCol * 0.2);
  }

  // sky on the surface
  float nv = max(dot(n, -v), 0.0);
  { float rough = max(gale, smoothstep(0.35, 0.65, aStorm)) * (1.0 - cave); nv = mix(max(nv, 0.12 * rough), 0.25, rough * 0.94 * smoothstep(20.0, 130.0, L)); } // far off, one dot of the picture holds many waves, seen from before and behind: their sum, not one face of one of them, or the sea is ruled with black dashes
  float fr = 0.025 + 0.90 * pow(max(1.0 - max(nv, 0.20 * gale + fair * (0.075 + 0.055 * paw - 0.045 * slick)), 0.0), 4.2); // rough water is never seen quite edge on
  fr *= mix(1.0, 0.72, smoothstep(60.0, 900.0, L)); fr *= 1.0 - beach * 0.62 * smoothstep(0.55, 0.05, depth); // the last thin sheet of it is broken and full of sand
  { float face = bore * smoothstep(1.8, 0.2, (1.0 - surf.x) * gap) * (1.0 - 0.92 * smoothstep(0.35, 0.65, aStorm) * smoothstep(25.0, 110.0, L)); fr *= 1.0 - 0.55 * face; c *= 1.0 - 0.25 * face; }
  vec3 r = reflect(v, normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.85 * max(gale, smoothstep(0.35, 0.65, aStorm)) * (1.0 - cave) * smoothstep(20.0, 130.0, L))));
  r.y = abs(r.y) + 0.02;
  r.y = mix(r.y, 0.26 + 0.55 * r.y, 0.85 * gale); r.y = mix(r.y, 0.10 + 0.20 * paw + 0.80 * r.y, fair * (0.85 - 0.5 * slick)); // water this rough mirrors a wide piece of sky at once, never the bright line at its foot by itself
  r = normalize(r);
  vec3 sky = skAir(r);
  { // clouds in the water: many small facets blur them, more so far off, so they tint it and never lie on it like a sheet
    vec4 cl = vec4(0.0);
    for (int k = 0; k < TAPS; k++) { float a = float(k) * 2.4; cl += skCloudAt(normalize(r + vec3(cos(a), 0.45, sin(a)) * 0.045 * float(k)), 0.0); if (gale > 0.5) { cl *= float(TAPS) * 0.6; break; } }
    cl /= float(TAPS);
    cl *= mix(0.62, 0.45, smoothstep(20.0, 300.0, L)) * (1.0 - 0.42 * fair); sky = sky * (1.0 - cl.a) + cl.rgb; }
  c = mix(c, sky, fr);

  // the sun's (or moon's) road: a soft sheen, and on it the glint of every ripple that happens to face the right way
  float sp = max(dot(r, aSunDir), 0.0);
  float dab = r2.g;
  float road = pow(sp, 10.0) * 0.10 + pow(sp, 60.0) * 0.35 + pow(sp, 520.0) * 4.5 * smoothstep(120.0, 20.0, L);
  // it gathers under the sun: narrow at the horizon, opening toward the feet, and never as wide as it is long unless the sun is high
  float gather = mix(pow(max(dot(normalize(r.xz + 1e-4), normalize(aSunDir.xz + 1e-4)), 0.0), 46.0), 1.0, smoothstep(0.25, 0.85, aSunDir.y));
  if (sp > 0.55 && gather > 0.01) { // each a point in a drifting cell, smaller than a hand near to, drawn out and run together far off
    float far = smoothstep(12.0, 160.0, L); 
    float cell = exp2(ceil(log2(max(0.075, L * 0.0042))));
    for (int k = 0; k < 2; k++) {
      vec2 g = q / (cell * (k == 0 ? 1.0 : 0.62)) + small * 2.0 + float(k) * 3.7, gi = floor(g); float hh = fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5);
      vec2 o = vec2(hh, fract(hh * 57.3)) * 0.5 + 0.25, e = fract(g) - o;
      float wink = pow(0.5 + 0.5 * sin(aTime * (2.0 + 3.0 * fract(hh * 13.7)) + hh * 60.0), 6.0);
      road += gather * (0.30 + 2.6 * pow(fract(hh * 31.3), 5.0)) * wink * smoothstep(mix(0.30, 0.19, fair), 0.0, length(e * vec2(1.0, 1.0))) * smoothstep(0.80 - 0.10 * far, 0.995, sp + 0.10 * (hh - 0.5)) * 3.2 * step(mix(0.48, 0.62, fair), fract(hh * 7.9));
    }
  }
  c += aSunCol * sun * road * (1.0 - 0.88 * smoothstep(0.35, 0.8, aStorm)); // a gale's cloud lets no such light through
  // By night, for whoever is down in the water: every ripple tips a facet of it to the sky, and round a swimmer that is most of the light there is.
  if (aNight > 0.5 && L < 90.0 && cave < 1.0) {
    vec2 tip = small + rip * 0.10 + vSlope * 0.6, moonward = normalize(aMoonDir.xz + 1e-4); float lift = dot(tip, moonward) * 5.0 + length(tip); lift = 0.5 + 0.5 * lift / (1.0 + abs(lift));
    float here = smoothstep(90.0, 12.0, L) * (1.0 - cave) * smoothstep(0.5, 1.0, aNight) * (1.0 - 0.6 * gale);
    c += vec3(0.25, 0.40, 0.60) * here * (0.020 + 0.036 * aMoon) * (0.22 + 2.0 * lift * lift * lift) * (1.0 - 0.45 * aStorm);
  }

  // foam: lace at the edge, lines rolling in, whitecaps in the wind
  float lace = texture2D(tNoise, q * 0.12 + r1.ra * 0.12).g, fine = texture2D(tNoise, q * 0.41 - wd * aTime * 0.01).g;
  float web = lace * 0.6 + fine * 0.4;
  // threads of foam: rafts of bubbles pulled apart into a net with clear water in its holes, big holes and small
  vec2 fq = q + (vec2(lace, r1.g) - 0.5) * 1.6; vec2 fx = dFdx(q), fy = dFdy(q);
  float net = 0.0, froth = web;
  if (L < 160.0) {
    float h1 = textureGrad(tGrain, vec3(fq / 7.6, 4.0), fx / 7.6, fy / 7.6).a, h2 = textureGrad(tGrain, vec3(fq.yx / 2.9 + 0.3, 4.0), fx.yx / 2.9, fy.yx / 2.9).a;
    net = max(smoothstep(0.26, 0.06, h1), 0.8 * smoothstep(0.24, 0.05, h2)); froth = mix(web, 1.0 - h2, 0.30 * smoothstep(160.0, 30.0, L));
  }
  float vein = mix(0.30, net, smoothstep(160.0, 60.0, L)) * smoothstep(0.30, 0.62, web);
  // how far to the rock or the sand: the bed's fall tells it, and against a cliff the swell breaks all along the foot
  float reach = 99.0, slam = 0.0, apron = 0.0;
  if (depth < 16.0 && L < 700.0) {
    reach = depth * 3.0 / max(climb, 0.06);
    float surge = 0.5 + 0.5 * sin(aTime * 0.8 + texture2D(tNoise, q * 0.011).r * 16.0);
    slam = smoothstep(1.2, 3.0, climb) * smoothstep(-0.6, 0.4, climb - depth) * (1.0 - cave) * smoothstep((1.6 + 2.6 * surge + 4.0 * aStorm), 0.2, reach + (web - 0.5) * 3.5);
    // looked down on from the cliffs it is a white skirt round every rock, drawn out and sucked back
    float down = max(smoothstep(80.0, 170.0, cameraPosition.y - vP.y), smoothstep(160.0, 320.0, L)); // and from far out along the water a white line under them
    if (down > 0.0) {
      float skirt = 3.0 + 9.0 * surge * texture2D(tNoise, q * 0.031).g + 5.0 * aStorm + (texture2D(tNoise, q * 0.09).r - 0.5) * 8.0;
      float rock = max(max(skHeight(vP.xz + vec2(skirt, 0.0)), skHeight(vP.xz - vec2(skirt, 0.0))), max(skHeight(vP.xz + vec2(0.0, skirt)), skHeight(vP.xz - vec2(0.0, skirt)))) - vP.y;
      apron = down * (1.0 - cave) * smoothstep(0.0, 4.0, rock) * (1.0 - beach);
    }
  }
  float swash = 0.35 + 0.22 * sin(aTime * 0.55 + texture2D(tNoise, q * 0.017).r * 9.0);
  float edge = smoothstep(0.16 + 0.55 * swash, 0.0, depth) * (1.0 - beach);
  // on sand: broken fronts one behind another, each thinning to lace, and a thin bright line where the last of it stops
  float front = 0.0, trail = 0.0, rim = 0.0;
  if (beach > 0.0 && still < 4.5) {
    float breaks = 1.15 + 1.1 * surf.y + 0.8 * aStorm, along = textureLod(tNoise, q * 0.023 + surf.y * 7.0, 1.0).r, whole = beach * smoothstep(breaks + 0.35, breaks - 0.25, still + (along - 0.5) * 1.9); // it breaks here and there first, and all along nearer in
    float thick = min((0.35 + 1.5 * surf.y * smoothstep(0.0, 0.5, still)) * (0.5 + 1.1 * along), gap * 0.3), ragged = behind + (froth - 0.5) * 1.1 * thick;
    front = whole * smoothstep(thick, thick * 0.35, ragged) * smoothstep(-0.05, 0.12, behind + (fine - 0.5) * 0.2);
    trail = whole * smoothstep(min(6.0, gap * 0.8), thick * 0.4, behind);
    float out1 = depth / fall1, still1 = smoothstep(0.55, 0.15, surf.x + 0.12 * (lace - 0.5)); // metres from the water's edge; while it is still running up
    rim = beach * max(smoothstep(0.42 + 0.5 * lace, 0.05, out1) * mix(0.28, 1.0, still1) * smoothstep(0.22, 0.55, froth + 0.14 * still1), 0.75 * vein * smoothstep(4.5, 0.4, out1) * mix(0.35, 1.0, still1));
    rim = max(rim, fair * beach * smoothstep(0.16 + 0.22 * fine, 0.03, out1) * (0.45 + 0.50 * still1) * smoothstep(0.10, 0.34, froth)); // and right at the lip a thin bright thread
  }
  float cap = smoothstep(mix(0.62, 0.20, aStorm), mix(0.95, 0.62, aStorm), vCrest + (lace - 0.5) * 0.7) * smoothstep(0.05, 0.5, aStorm + 0.12);
  // long threads of spume drawn out down the wind, broken and wandering
  float streak = 0.0, spume = 0.0;
  if (gale > 0.0) {
    // Two sets of long torn threads: one lies down the faces, the other down the wind. Foam is wherever a thread stands higher than the water is bare,
    // so that as it grows scarce the wide white breaks into streaks, the streaks into threads, and the threads go out.
    float bend = (r1.r - 0.5) * 4.0 + (r2.r - 0.5) * 0.9, down = dot(big.yz, way);
    vec2 fa = vec2(dot(q, way), dot(q, vec2(-way.y, way.x)) + bend), wa = vec2(dot(q, wd), dot(q, vec2(-wd.y, wd.x)) + bend * 0.7);
    float run = texture2D(tNoise, fa * vec2(0.015, 0.050)).b * 0.6 + texture2D(tNoise, fa * vec2(0.052, 0.170) + 0.37).b * 0.4;
    float drawn = texture2D(tNoise, wa * vec2(0.006, 0.030) + 0.61).b * 0.6 + texture2D(tNoise, wa * vec2(0.021, 0.110)).b * 0.4;
    // near to, a thread is itself a net of bubbles, whole in its middle and all holes at its edge
    float bubbles = (clamp(froth * 1.7 - 0.25, 0.0, 1.0) - 0.45) * mix(0.35, 0.85, smoothstep(150.0, 30.0, L)), holes = 1.0 - 0.38 * (1.0 - net) * smoothstep(70.0, 12.0, L);
    // how white it is: along the lip, and from there down the front
    float tip = big.w + (r1.r - 0.5) * 0.7, front2 = smoothstep(0.03, -0.05, down), white = smoothstep(0.05, 0.95, tip) * mix(0.34, 0.74, front2);
    float after = smoothstep(-0.55, 0.45, tip) * (1.0 - front2) * 0.55;
    if (tall > 0.0) {
      float g2 = smoothstep(2.0, 6.0, uGreat.y) * gale, edge2 = ahead + (r1.r - 0.5) * 0.30 + (run - 0.5) * 0.55;
      white = mix(white, max(1.05 * smoothstep(0.62, 0.12, edge2), 0.62 * smoothstep(1.90, 0.30, edge2)) * smoothstep(-0.42, -0.06, edge2), g2 * smoothstep(2.6, 1.6, abs(ahead)));
      after = max(after, g2 * 0.95 * smoothstep(-2.6, -0.25, ahead) * smoothstep(0.10, -0.20, ahead));
    }
    float full = clamp((run - 1.00 + 1.02 * white) * 2.0, 0.0, 1.15); spume = smoothstep(0.28, 0.88, full + bubbles * smoothstep(0.0, 0.25, full)) * mix(holes, 1.0, 0.5 * smoothstep(0.6, 0.95, white)) * mix(0.60, 1.0, smoothstep(0.25, 0.75, white));
    spume = max(spume, after * smoothstep(0.40, 0.62, run * 0.5 + web * 0.5) * mix(max(vein, 0.35 * smoothstep(0.5, 0.75, froth)), 0.35, smoothstep(60.0, 160.0, L)) * 0.80); // what it leaves behind is a net with clear water in it
    float thread = clamp((drawn - 0.52) * 2.6, 0.0, 1.0); streak = smoothstep(0.25, 0.95, thread + bubbles * smoothstep(0.0, 0.3, thread)) * holes * 0.60 * (1.0 - 0.6 * white);
    // the thick of it is heaped and torn as well: ridges the wind has combed, and grey hollows between
    spume *= 1.0 - 0.42 * smoothstep(0.55, 1.0, full) * smoothstep(0.62, 0.22, run * 0.45 + froth * 0.75) - 0.16 * smoothstep(0.55, 1.0, full) * (1.0 - r2.a);
    spume *= gale; streak *= gale; cap *= 1.0 - gale;
  } else if (aStorm > 0.3) { vec2 along = vec2(dot(q, wd), dot(q, vec2(-wd.y, wd.x)) + (r1.g - 0.5) * 7.0 + (lace - 0.5) * 2.0);
    streak = web * smoothstep(0.075, 0.0, abs(texture2D(tNoise, along * vec2(0.008, 0.055)).g - 0.5)) * smoothstep(0.42, 0.62, fine * 0.6 + r2.g * 0.4) * smoothstep(0.3, 0.9, aStorm) * 0.55; }
  float foam = max(edge * max(vein * 0.8, smoothstep(0.44, 0.78, froth + (net - 0.35) * 0.30 + edge * 0.26)), max(max(front * smoothstep(0.26, 0.56, froth + front * 0.10) * (0.70 + 0.30 * fine + 0.12 * net), trail * vein * 0.85), rim));
  foam = max(foam, max(slam * smoothstep(0.75, 0.25, 1.0 - froth) * smoothstep(0.25, 0.7, slam), slam * vein * 0.9));
  foam = max(foam, max(cap * smoothstep(0.35, 0.75, web + cap * 0.3), max(spume, streak)));
  foam = max(foam, apron * (0.30 + 0.85 * smoothstep(0.30, 0.62, froth * 0.5 + texture2D(tNoise, q * 0.13).r * 0.5)));
  foam *= mix(1.0, 0.35, smoothstep(250.0, 1400.0, L));
  vec3 fl = vec3(0.80, 0.86, 0.86) * (aAmbSky * 0.75 + aSunCol * sun * 0.42 * (0.35 + max(aSunDir.y, 0.0)));
  c = mix(c, fl, clamp(foam, 0.0, 1.0) * 0.92);

  float dimly = 1.0;
  if (cave > 0.0) {
    vec3 day = (aAmbSky * 0.55 + aSunCol * 0.13) * mix(1.0, 0.16, aNight), up = vec3(0.0, 1.0, 0.0);
    // daylight that has come in under the water, green and brightest toward the mouth, and where the sun drops through the roof
    vec2 e = cq - vec2(25.5, -1.6) + aCaveRay.xy * 14.0; float web2 = smoothstep(0.09, 0.0, abs(lace + fine - 1.0));
    float pool = smoothstep(5.6, 0.4, length(e) + (r1.b - 0.5) * 3.0) * aCaveRay.z * mix(1.0, 0.35, aNight);
    vec3 in0 = vec3(0.020, 0.38, 0.29) * dot(day, vec3(0.4)) * (exp(-max(cq.x, 0.0) * 0.062) * 0.80 + 0.045) * smoothstep(-0.4, 3.4, -rockAt + 0.6) * (0.8 + 0.5 * web2) + vec3(0.06, 0.62, 0.50) * pool * dot(aSunCol, vec3(0.33)) * (0.16 + 0.16 * web2);
    in0 = mix(in0, vec3(0.16, 0.145, 0.12) * skCaveLight(vP, up), smoothstep(1.3, 0.1, depth) * 0.6); // the bank shows through
    // the rock and the bright mouth, upside down in it
    vec3 r0 = vec3(r.x * aCaveAt.z + r.z * aCaveAt.w, r.y, r.x * aCaveAt.w - r.z * aCaveAt.z), at = vec3(cq.x, vP.y + 0.05, cq.y); float t = 0.2, d = 0.0;
    for (int k = 0; k < 9; k++) { d = -skHollow(at + r0 * t); if (d < 0.12) break; t += d * 0.85; if (at.x + r0.x * t < -3.0) break; }
    vec3 hit = at + r0 * t, seen = sky;
    if (hit.x > 0.0 && hit.y < 18.0) { float st = texture2D(tNoise, vec2(hit.x + hit.z, hit.y * 1.7) * 0.07).b; seen = mix(vec3(0.07), vec3(0.24, 0.225, 0.205), st) * skCaveLight(vP + r * t, -r); if (hit.y < 1.3) seen *= vec3(0.5, 0.42, 0.25); }
    vec3 cc = mix(in0, seen, clamp(fr * 1.1 + 0.03, 0.0, 1.0));
    float lap = smoothstep(0.55 + 0.25 * swash, 0.0, -rockAt) * max(vein, 0.35 * web) + edge * vein;
    foam = mix(foam, clamp(lap, 0.0, 1.0) * 0.7, cave);
    cc = mix(cc, vec3(0.75, 0.80, 0.80) * skCaveLight(vP, up) * 0.8, foam * 0.8);
    { // a drip from the roof now and then
      vec2 g = q * 0.42, gi = floor(g); float h1 = fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5), tt = aTime * 0.21 + h1 * 7.0; vec2 o = fract(sin(vec2(dot(gi + floor(tt), vec2(269.5, 183.3)), dot(gi + floor(tt), vec2(419.2, 371.9)))) * 43758.5) * 0.6 + 0.2;
      float a = fract(tt) * 4.7, w = length(fract(g) - o) / 0.42; cc += seen * 0.8 * sin((w - a * 0.55) * 24.0) * exp(-abs(w - a * 0.55) * 7.0) * exp(-a * 1.5); }
    float spark = texture2D(tNoise, q * 3.1 + aTime * 0.02).a, grain = smoothstep(0.40, 0.70, texture2D(tNoise, q * 0.83 - aTime * 0.008).a * 0.55 + fine * 0.45) + 1.3 * smoothstep(0.70, 0.80, spark), blue = skStir(vP.xz, grain);
    blue += uStirred * (0.05 * smoothstep(0.7, 0.0, -rockAt) + 0.012 * smoothstep(0.80, 0.86, texture2D(tNoise, q * 0.9 + sin(aTime * 0.1)).a));
    cc += vec3(0.02, 0.34, 1.0) * blue * 1.25 + vec3(0.35, 0.75, 0.9) * max(blue - 0.75, 0.0) * 0.6;
    c = mix(c, cc, cave); dimly = 1.0 - cave;
  }

  { // her lantern, and the lamp in the arch
    float dusk = clamp(max(aNight, 0.75 * aStorm) - 0.12, 0.0, 1.0); vec3 rr = reflect(v, n);
    if (uLantern.w * dusk > 0.01 && distance(vP, uLantern.xyz) < 40.0) c += skFlame(vec4(uLantern.xyz, uLantern.w * dusk * 1.5), n, rr, body, foam) * dimly;
    if (uLamp.w > 0.1 && distance(vP, uLamp.xyz) < 70.0) c += skFlame(vec4(uLamp.xyz, uLamp.w * 0.10), n, rr, body, foam);
  }

  // lighthouse beams sweeping the water
  vec3 bm = skBeams(vP, n);
  c += dimly * bm * (0.055 + 0.30 * foam + mix(0.25 * smoothstep(0.5, 0.7, dab), 0.05 + 0.22 * fr + 0.10 * fine * fine, gale)); // rough water scatters a beam evenly
  c += vec3(0.6, 0.75, 1.0) * aFlash * (0.04 + 0.25 * fr) * mix(0.15, 1.0, dimly);

  float alpha = clamp(1.0 - exp(-depth * mix(0.62, 1.3, aStorm) / max(nv, 0.35) * 0.8), 0.0, 1.0);
  alpha = mix(alpha, max(alpha, smoothstep(0.0, 0.9, depth) * 0.92), cave);
  alpha = max(max(alpha, foam), fr) * smoothstep(-0.02, 0.10, depth);
  vec4 hz = skHaze(cameraPosition, vP);
  gl_FragColor = vec4(mix(c, hz.rgb, hz.w), mix(alpha, 1.0, hz.w));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Spindrift: where the highest crests are, the wind tears smoke off them. Each puff picks a crest, runs with it a second or two and is gone. */
const sprayV = /* glsl */ `
${ATM}
${LANDTEX}
${ROLLING}
attribute vec4 aSeed; varying vec2 vQ; varying float vA, vS;
void main() {
  float per = 1.5 + aSeed.z * 1.1, cyc = aTime / per + aSeed.w * 9.0, n = floor(cyc), k = fract(cyc);
  vec2 h = fract(sin(vec2(n * 12.98 + aSeed.x * 91.0, n * 78.23 + aSeed.y * 57.0)) * 43758.5453);
  vec3 look = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  float t0 = aTime - k * per; vec2 dir = vec2(${f(ROLLERS[0].x)}, ${f(ROLLERS[0].z)}), wd = normalize(aWindDir + 1e-3);
  vec2 xz = cameraPosition.xz + look.xz * 62.0 + (h - 0.5) * 170.0;
  // slide it on to the lip of the nearest long wave, as that stood when the puff began, and let it run on with the wave
  float kk = ${f(6.2832 / ROLLERS[0].length)}, w0 = ${f(Math.sqrt(9.8 * 6.2832 / ROLLERS[0].length) * 0.82)};
  float at = dot(xz, dir) * kk - w0 * t0 + ${f(ROLLERS[0].start)}, off = mod(1.95 - at + 3.14159, 6.28318) - 3.14159;
  xz += dir * (off / kk + k * per * w0 / kk);
  // when the great sea comes, most of them are torn off its crest instead
  float big = aSeed.y < 0.75 ? smoothstep(3.0, 6.0, uGreat.y) : 0.0, gust = 0.0;
  if (big > 0.5) { vec2 side = vec2(-dir.y, dir.x); gust = 1.0; xz = dir * (uGreat.x + 1.0) + side * (dot(cameraPosition.xz, side) + (h.x - 0.5) * 110.0); }
  vec2 e = abs(xz) - 760.0; float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(xz), g = skRough(xz, aTide - bed);
  vec4 r = g > 0.0 ? skRollers(xz, 0.0) : vec4(0.0);
  float d = distance(xz, cameraPosition.xz);
  vA = g * smoothstep(0.30, 0.65, r.w) * smoothstep(0.0, 0.18, k) * smoothstep(1.0, 0.35, k) * smoothstep(3.0 + 9.0 * gust, 9.0 + 17.0 * gust, d) * smoothstep(150.0, 80.0, d);
  vQ = position.xy * 2.0; vS = aSeed.x * 7.0 + n;
  float size = (1.3 + 2.8 * k + aSeed.y) * (1.0 + 0.5 * gust);
  vec3 p = vec3(xz.x, aTide + g * r.x + 0.25 + 0.5 * k, xz.y) + vec3(wd.x, 0.05, wd.y) * k * (2.5 + 3.0 * aSeed.x + 5.0 * gust) + vec3(0.0, gust * (0.3 + 1.2 * k * aSeed.w), 0.0);
  vec3 run = normalize(vec3(wd.x, 0.10, wd.y)), side = vec3(0.0, 1.0, 0.0);
  // it blows toward whoever faces the great sea, and a card seen along its length is only a line: those turn to the eye
  run = normalize(mix(run, vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) + vec3(0.0, 0.25, 0.0), gust));
  p += run * position.x * size * (1.9 - 0.5 * gust) + side * position.y * size * (0.55 + 0.35 * gust) + vec3(-wd.y, 0.0, wd.x) * (1.0 - gust) * (position.x * 0.3 + position.y * 0.5) * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, step(0.002, vA));
}`;
const sprayF = /* glsl */ `
${ATM}
uniform sampler2D tNoise;
varying vec2 vQ; varying float vA, vS;
void main() {
  float n = texture2D(tNoise, vQ * vec2(0.05, 0.13) + vS * 0.37 - vec2(aTime * 0.05, 0.0)).r * 0.6 + texture2D(tNoise, vQ * vec2(0.055, 0.11) + vS).a * 0.4;
  float a = vA * smoothstep(1.0, 0.15, length(vQ * vec2(1.0, 0.95))) * smoothstep(0.30, 0.80, n) * 0.60;
  gl_FragColor = vec4(aAmbSky * 0.80 + aSunCol * 0.14 + aHorizon * 0.18 + vec3(0.6, 0.75, 1.0) * aFlash * 0.4, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sea {
  readonly object: THREE.Mesh;
  private spray: THREE.Mesh;
  private centre = { value: new THREE.Vector2() };
  constructor(tex: LandTextures, clouds: CloudMap['uniforms'], quality: 'low' | 'medium' | 'high', lantern: { value: THREE.Vector4 }) {
    // rings that widen with distance, always centred on the camera
    const seg = { low: 72, medium: 120, high: 168 }[quality], first = { low: 1.4, medium: 0.9, high: 0.6 }[quality];
    const pos: number[] = [0, 0, 0], mesh: number[] = [first], idx: number[] = [];
    let r = first, ring = 0;
    const grow = 1 + (Math.PI * 2) / seg;
    while (r < 5200) {
      for (let i = 0; i < seg; i++) {
        const a = ((i + (ring % 2) * 0.5) / seg) * Math.PI * 2;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        mesh.push(Math.max(first, (r * Math.PI * 2) / seg));
      }
      const o = 1 + ring * seg, p = o - seg;
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg;
        if (ring === 0) idx.push(0, o + j, o + i);
        else if (ring % 2) idx.push(p + i, p + j, o + i, p + j, o + j, o + i);
        else idx.push(p + i, o + j, o + i, p + i, p + j, o + j);
      }
      ring++;
      r = Math.max(r * grow, r + first);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aMesh', new THREE.Float32BufferAttribute(mesh, 1));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...tex, ...clouds, ...stirs, ...lamp, uLantern: lantern, uCentre: this.centre, uHull, uLee, uHigh, uGreat },
      vertexShader: vert, fragmentShader: frag({ low: 2, medium: 3, high: 5 }[quality]), transparent: true, side: THREE.DoubleSide,
    });
    this.object = new THREE.Mesh(g, m);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.name = 'sea';
    const count = { low: 40, medium: 90, high: 170 }[quality], plane = new THREE.PlaneGeometry(1, 1), sg = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(count * 4);
    sg.setAttribute('position', plane.getAttribute('position')); sg.setIndex(plane.getIndex());
    // an even scatter without a dice throw: each number steps round by a share of the whole that never repeats
    for (let i = 0; i < count; i++) [0.7549, 0.5698, 0.8192, 0.6711].forEach((s, k) => { seeds[i * 4 + k] = ((i + 1) * s) % 1; });
    sg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4)); sg.instanceCount = count;
    this.spray = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: { ...shared, ...tex, uLee, uHigh, uGreat }, vertexShader: sprayV, fragmentShader: sprayF, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.spray.frustumCulled = false; this.spray.renderOrder = 12; this.spray.visible = false; this.spray.name = 'spindrift';
    this.object.add(this.spray);
  }
  update(cam: THREE.Vector3, storm: number) {
    this.spray.visible = storm > 0.45;
    uHull.value.set(hull.x, hull.z);
    uLee.value.set(lee.x, lee.z, lee.near, lee.far);
    uHigh.value = race.high; uGreat.value.set(great.at, great.high, great.wide);
    this.centre.value.set(Math.round(cam.x * 2) / 2, Math.round(cam.z * 2) / 2); }
  dispose() { this.spray.geometry.dispose(); (this.spray.material as THREE.Material).dispose(); this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); }
}
