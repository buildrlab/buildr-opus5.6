/** GLSL shared by everything in the world: the air, the sky, sunlight on the land and the beams. */
import { CAVERN } from './cavern';
import { HOLLOWS } from './mainland/hollows';

export const ATM_SLOTS = 50;

/** Slots of the packed uniform array `uAtm` (see atmosphere.ts, which fills it). */
export const ATM = /* glsl */ `
#ifndef SK_ATM
#define SK_ATM
uniform vec4 uAtm[${ATM_SLOTS}];
#define aSunDir uAtm[0].xyz
#define aNight uAtm[0].w
#define aSunCol uAtm[1].rgb
#define aStorm uAtm[1].w
#define aHorizon uAtm[2].rgb
#define aFogDen uAtm[2].w
#define aHorizonSun uAtm[3].rgb
#define aFogH uAtm[3].w
#define aMid uAtm[4].rgb
#define aTime uAtm[4].w
#define aZenith uAtm[5].rgb
#define aTide uAtm[5].w
#define aCloudLit uAtm[6].rgb
#define aCover uAtm[6].w
#define aCloudShade uAtm[7].rgb
#define aFlash uAtm[7].w
#define aCloudOff uAtm[8].xy
#define aGustOff uAtm[8].z
#define aAurora uAtm[8].w
#define aDiscDir uAtm[9].xyz
#define aDisc uAtm[9].w
#define aMoonDir uAtm[10].xyz
#define aMoon uAtm[10].w
#define aBeamPos(i) uAtm[11 + i]
#define aBeamDir(i) uAtm[16 + i]
#define aFlashPos uAtm[21].xyz
#define aFinale uAtm[21].w
#define aAmbSky uAtm[22].rgb
#define aWindDir uAtm[23].xy
#define aGust uAtm[23].z
#define aWindPow uAtm[23].w
/** how far the island has recovered: 0 no lights, 1 all five */
#define aHeal uAtm[24].x
/** the small lamps nearest the eye, closest first: position, brightness */
#define aLamp(i) uAtm[25 + i]
/** indoors: middle of the floor and 1 while she is in, half the room, then its lights (see skRoom) */
#define aRoom uAtm[31]
#define aRoomHalf uAtm[32].xyz
#define aRoomFire uAtm[33]
#define aRoomLamp(i) uAtm[34 + i]
#define aRoomWin uAtm[36].xyz
#define aRoomDay uAtm[37].rgb
/** the passage tomb: ground at its door and 1 while the eye is anywhere near; the way in, how brightly the spirals are lit; and how the shaft of sun leans: aside and down for each metre in, and its strength */
#define aTomb uAtm[39]
#define aTombWay uAtm[40]
#define aTombLean uAtm[41]
/** sea mist: how thick, how high its top lies, how softly the top ends, how much the top rolls; the way it comes from, and how far in it has got */
#define aMist uAtm[42]
#define aMistFrom uAtm[43]
/** a shower in the sun: rain in the air, wet on the ground, which way it stands off over the sea and how plainly */
#define aRain uAtm[44].x
#define aWet uAtm[44].y
#define aVeil uAtm[44].zw
/** Christmas: candles in the windows, how much snow lies, how much is falling */
#define aYule uAtm[45].x
#define aSnow uAtm[45].y
#define aFlakes uAtm[45].z
#define aDeep uAtm[45].w
/** the sea cave: mouth x, z and the way in; the hand its passage bends to and 1 while the eye is near (2 near the caves on the mainland, which know their own place); how the light leans through its roof and how strong it is; blue light off stirred water */
#define aCaveAt uAtm[46]
#define aCaveOn uAtm[47]
#define aCaveRay uAtm[48]
#define aCaveGlow uAtm[49]
/** what the weather has done to the ground: a gale's wet or a shower's */
#define aSoak max(uAtm[1].w, uAtm[44].y * 0.72)

/** Sky without clouds or discs. Also the colour of the haze when y is near 0. */
vec3 skAir(vec3 d) {
  vec2 sxz = normalize(aDiscDir.xz + 1e-4), dxz = normalize(d.xz + 1e-5);
  float toward = clamp(dot(sxz, dxz) * 0.5 + 0.5, 0.0, 1.0); // rounding can dip below 0, and pow of that is NaN
  float low = 1.0 - smoothstep(-0.05, 0.42, aDiscDir.y);
  float s = pow(toward, mix(2.2, 5.0, low));
  float h = max(d.y, 0.0);
  vec3 hor = mix(aHorizon, aHorizonSun, s);
  vec3 c = mix(hor, aMid, smoothstep(0.0, 0.26 + 0.34 * aStorm, h + (1.0 - s) * 0.03 * (1.0 - aStorm)));
  c = mix(c, aZenith, smoothstep(0.12 + 0.2 * aStorm, 0.78 + 0.2 * aStorm, h));
  float sd = max(dot(d, aDiscDir), 0.0);
  c += aHorizonSun * aDisc * (0.22 * pow(sd, 6.0) + 0.55 * pow(sd, 48.0)) * (1.0 - 0.8 * aStorm);
  float md = max(dot(d, aMoonDir), 0.0);
  c += vec3(0.32, 0.45, 0.7) * aMoon * (0.10 * pow(md, 10.0) + 0.35 * pow(md, 90.0)) * (1.0 - 0.7 * aStorm);
  return c;
}

/** Mean of clamp(u, 0, 1) as u runs from a to b: a straight line's share of a soft-edged layer, exactly */
float skShare(float a, float b) {
  vec2 u = vec2(a, b), g = mix(0.5 * max(u, 0.0) * max(u, 0.0), u - 0.5, step(1.0, u));
  return abs(a - b) < 1e-3 ? clamp(a, 0.0, 1.0) : (g.x - g.y) / (a - b);
}
/** The mist's top over a place: slow rollers, drifting */
float skMistTop(vec2 p) {
  p += aMistFrom.xy * aTime * 1.1;
  vec2 q = p * 0.011 + 1.3 * sin(p.yx * 0.0067 + vec2(0.0, 1.7));
  return aMist.y + aMist.w * (0.55 * sin(q.x) * sin(q.y + 0.6) + 0.30 * sin(q.x * 2.3 + 1.1 * q.y) + 0.15 * sin(q.y * 5.1 - q.x * 3.7));
}
/** Mist along a line of sight, as optical depth */
float skMist(vec3 cam, vec3 d, float L) {
  if (aMist.x < 1e-5) return 0.0;
  vec3 p = cam + d * L;
  float top = mix(skMistTop(cam.xz), skMistTop(cam.xz + d.xz * min(L, 1500.0)), smoothstep(0.0, 160.0, L));
  return aMist.x * L * skShare((top - cam.y) / aMist.z, (top - p.y) / aMist.z)
    * skShare((dot(cam.xz, aMistFrom.xy) - aMistFrom.z) / 150.0, (dot(p.xz, aMistFrom.xy) - aMistFrom.z) / 150.0);
}
vec3 skMistCol(vec3 d) {
  float s = max(dot(d, aDiscDir), 0.0);
  vec3 c = mix(aHorizon, aCloudLit, 0.55); c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.35);
  return c * 1.04 + aHorizonSun * aDisc * (0.10 * s * s + 0.45 * pow(s, 14.0));
}

/** Haze between camera and p. xyz colour, w how much of it (0..1). */
vec4 skHaze(vec3 cam, vec3 p) {
  if (aRoom.w > 0.5) return vec4(0.0);
  vec3 v = p - cam;
  float L = length(v);
  vec3 d = v / max(L, 1e-3);
  float k = aFogH;
  float y0 = max(cam.y, 0.0), dy = d.y * k;
  float t = abs(dy * L) < 1e-3 ? L : (1.0 - exp(-clamp(dy * L, -40.0, 40.0))) / dy;
  float od = aFogDen * exp(-y0 * k) * max(t, 0.0);
  // the first stretch stays clean so the player and the dog keep their colour
  od *= smoothstep(6.0, 90.0, L) * 0.85 + 0.15;
  float f = 1.0 - exp(-od);
  vec3 c = skAir(normalize(vec3(d.x, clamp(d.y, 0.0, 0.10) * 0.5, d.z)));
  // in a gale the land stands dark against the pale band under the cloud
  c *= mix(1.0, 0.24, aStorm * aStorm);
  c += vec3(0.55, 0.62, 0.8) * aFlash * 0.35;
  if (aMist.x > 1e-5) {
    float m = 1.0 - exp(-skMist(cam, d, L) * smoothstep(2.0, 26.0, L));
    float both = f + m - f * m;
    c = (c * f * (1.0 - m * 0.5) + skMistCol(d) * m * (1.0 - f * 0.5)) / max(both, 1e-3); f = both;
  }
  return vec4(c, min(f, 0.985));
}
#endif
`;

/** Needs ATM first. Sun reaching a point: mountain shadow map times drifting cloud shadow. */
export const LAND = /* glsl */ `
#ifndef SK_LAND
#define SK_LAND
uniform sampler2D tSunMap;
uniform sampler2D tNoise;
#define SK_SIZE 1536.0
vec2 skUV(vec2 xz) { return xz / SK_SIZE + 0.5; }
float skCloudShadow(vec2 xz) {
  vec2 q = xz / 1500.0 + aCloudOff * 1.8;
  float n = texture2D(tNoise, q).r * 0.7 + texture2D(tNoise, q * 2.7 + 0.3).r * 0.3;
  return 1.0 - smoothstep(0.62 - aCover * 0.35, 0.80 - aCover * 0.22, n) * mix(0.62, 0.4, aStorm);
}
/** Firelight, two lamps and one window, for whatever is indoors */
vec3 skRoom(vec3 p, vec3 n) {
  vec3 v = aRoomFire.xyz - p; float d2 = dot(v, v); v *= inversesqrt(d2 + 1e-4);
  // the hearth is a box: it throws its light forward, not along its own wall
  vec3 sum = vec3(1.0, 0.36, 0.10) * aRoomFire.w * (0.22 + 0.78 * max(dot(n, v), 0.0)) * smoothstep(-0.15, 0.45, -v.x + 0.15) / (0.55 + d2 * 0.42);
  for (int i = 0; i < 2; i++) {
    vec4 l = aRoomLamp(i); v = l.xyz - p; d2 = dot(v, v); v *= inversesqrt(d2 + 1e-4);
    // the shade keeps it off the rafters
    sum += vec3(1.0, 0.60, 0.26) * l.w * (0.16 + 0.84 * max(dot(n, v), 0.0)) * mix(0.22, 1.0, smoothstep(-0.35, 0.05, v.y)) / (0.35 + d2 * 0.55);
  }
  v = aRoomWin - p; d2 = dot(v, v); v *= inversesqrt(d2 + 1e-4);
  sum += aRoomDay * (0.15 + 0.85 * max(dot(n, v), 0.0)) * max(-v.z, 0.0) / (0.45 + d2 * 0.40);
  return sum;
}
/** Corners gather dark */
float skRoomAO(vec3 p) {
  vec3 q = p - aRoom.xyz; vec2 w = aRoomHalf.xz - abs(q.xz);
  return (0.42 + 0.58 * smoothstep(-0.05, 0.75, w.x)) * (0.42 + 0.58 * smoothstep(-0.05, 0.75, w.y)) * (0.60 + 0.40 * smoothstep(0.0, 0.55, q.y)) * mix(1.0, 0.45, smoothstep(aRoomHalf.y - 0.1, aRoomHalf.y + 1.3, q.y));
}
${CAVERN}
${HOLLOWS}
/** Inside the tomb, or the sea cave: x how much of the sky's light reaches here (1 outdoors), y whether the sun does, z 1 within */
vec3 skTomb(vec3 p) {
  if (aTomb.w < 0.5) { float k = aCaveOn.y > 1.5 ? skMagIn(p) : skCaveIn(p); return vec3(1.0 - 0.94 * k, 1.0, k); }
  vec3 d = p - aTomb.xyz;
  float u = d.x * aTombWay.x + d.z * aTombWay.y, w = d.x * aTombWay.y - d.z * aTombWay.x, a = abs(w);
  bool within = d.y > -0.6 && ((u > 0.0 && u < 11.2 && a < 1.15 && d.y < 3.36) || (u > (d.y > 2.95 ? 9.3 : 10.7) && u < 15.95 && a < 3.4 && d.y < 6.4));
  if (!within) return vec3(1.0, 1.0, 0.0);
  float w0 = abs(w - aTombLean.x * u), y0 = d.y + aTombLean.y * u, soft = 0.012 + u * 0.006;
  float slot = smoothstep(0.46 + soft, 0.46 - soft, w0) * smoothstep(2.30 - soft, 2.30 + soft, y0) * smoothstep(3.0 + soft, 3.0 - soft, y0);
  float door = smoothstep(0.76 + soft, 0.76 - soft, w0) * smoothstep(1.98 + soft, 1.98 - soft, y0);
  return vec3(0.085 + 0.91 * exp(-u * 0.55) * smoothstep(3.6, 0.0, d.y - 0.6 * exp(-u)), max(slot, door), 1.0);
}
float skSunAt(vec3 p) {
  if (aRoom.w > 0.5) { float d = length(p - aRoomFire.xyz); return aRoomFire.w / (0.7 + d * d * 0.30); } // indoors the one shadowed light is the fire
  vec2 uv = skUV(p.xz);
  // r: height the mountains' shadow reaches here, g: how far away its edge was cast
  vec2 s = texture2D(tSunMap, uv).rg;
  float m = smoothstep(-0.8 - s.g * 0.035, 0.6, p.y - s.r);
  vec2 e = abs(uv - 0.5);
  m = mix(m, 1.0, smoothstep(0.47, 0.5, max(e.x, e.y)));
  if (aMist.x > 1e-5) m *= exp(-0.9 * aMist.x * max(skMistTop(p.xz) - p.y, 0.0) / max(aSunDir.y, 0.16) * smoothstep(0.0, 150.0, dot(p.xz, aMistFrom.xy) - aMistFrom.z));
  return m * skCloudShadow(p.xz);
}
/** Light from the lighthouse beams falling on a point */
vec3 skBeams(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec4 b = aBeamPos(i), q = aBeamDir(i);
    if (b.w < 0.01) continue;
    vec3 v = p - b.xyz;
    // the lamp's own spill on its gallery
    float dl = length(v);
    if (dl < 22.0) sum += vec3(1.0, 0.72, 0.38) * b.w * 1.0 / (1.0 + dl * dl * 0.12) * smoothstep(-5.0, -2.0, v.y) * (0.45 + 0.55 * max(dot(n, -v / max(dl, 0.1)), 0.0));
    float along = dot(v, q.xyz);
    if (along < 1.0) continue;
    float r = length(v - q.xyz * along), w = 1.6 + along * q.w;
    float a = 1.0 - smoothstep(0.25 * w, 1.15 * w, r);
    if (a <= 0.0) continue;
    vec3 l = -v / max(length(v), 0.1);
    float nl = 0.35 + 0.65 * max(dot(n, l), 0.0);
    sum += vec3(1.0, 0.80, 0.48) * a * nl * b.w * (5.0 / (1.0 + along * 0.006));
  }
  // the wayside lamps on the last climb
  for (int i = 0; i < 6; i++) {
    vec4 q = aLamp(i);
    if (q.w < 0.01) break;
    vec3 v = q.xyz - p;
    float d2 = dot(v, v), e = max(0.0, 1.0 - d2 / 60.0);
    sum += vec3(2.3, 1.12, 0.36) * q.w * e * e / (0.55 + d2 * 0.42) * (0.25 + 0.75 * max(dot(n, v) * inversesqrt(max(d2, 0.01)), 0.0));
  }
  return sum;
}
#endif
`;

/** Rain on still water: how the surface tilts under the rings, from two sizes of drop. */
export const RINGS = /* glsl */ `
vec2 skRings(vec2 q) {
  vec2 tilt = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 g = q * (k == 0 ? 2.3 : 4.7) + float(k) * 7.3, gi = floor(g);
    float t = aTime * (k == 0 ? 1.3 : 1.9) + fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5);
    vec2 o = fract(sin(vec2(dot(gi + floor(t), vec2(269.5, 183.3)), dot(gi + floor(t), vec2(419.2, 371.9)))) * 43758.5) * 0.5 + 0.25, e = fract(g) - o;
    float d = length(e) + 1e-3, a = fract(t), x = (d - a * 0.42) * 30.0;
    tilt += (e / d) * sin(x * 1.6) * exp(-x * x * 0.22) * (1.0 - a) * (1.0 - a) * smoothstep(0.5, 0.36, max(abs(e.x + o.x - 0.5), abs(e.y + o.y - 0.5)));
  }
  return tilt;
}`;

/** How far something should fade for standing between the eye and the player (first pair, metres from that line) or right up against the eye (second pair). Needs uPlayer and vViewPosition. */
export const HIDE = /* glsl */ `
  float skHide(vec2 line, vec2 eye) {
    vec3 rel = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, ch = uPlayer + vec3(0.0, 1.2, 0.0) - cameraPosition;
    float al = clamp(dot(rel, ch) / max(dot(ch, ch), 0.01), 0.0, 1.0);
    return max(smoothstep(line.x, line.y, length(rel - ch * al)) * step(length(ch), 14.0) * smoothstep(1.0, 0.86, al), smoothstep(eye.x, eye.y, length(rel)));
  }
  float skGrain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + 0.02; }
`;
