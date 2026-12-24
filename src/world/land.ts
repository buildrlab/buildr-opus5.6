import * as THREE from 'three';
import { CELL, M, N, type Island } from './island';
import { shared } from './atmosphere';
import { ATM, LAND } from './glsl';
import { clamp } from './noise';

export interface LandTextures {
  /** Metres, half float, one texel per grid vertex */
  tHeight: { value: THREE.DataTexture };
  /** rg: normal xz, b: cavity, a: daylight left under trees and beside rocks */
  tGround: { value: THREE.DataTexture };
  /** path, heather, sand, cavity */
  tSplat: { value: THREE.DataTexture };
  /** Gaelic pitch: middle xz, sine and cosine of its yaw */
  uPitch: { value: THREE.Vector4 };
  /** half length, half width; zero where there is none */
  uPitchSize: { value: THREE.Vector2 };
  /** The sheepdog field: post x, z, then sin and cos of the way up it */
  uField: { value: THREE.Vector4 };
}

export function makeLandTextures(island: Island): LandTextures {
  const h = island.heights, half = new Uint16Array(N * N), g = new Uint8Array(N * N * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i;
    half[o] = toHalf(h[o]);
    const nx = h[j * N + Math.max(0, i - 1)] - h[j * N + Math.min(N - 1, i + 1)];
    const nz = h[Math.max(0, j - 1) * N + i] - h[Math.min(N - 1, j + 1) * N + i];
    const l = 1 / Math.hypot(nx, 2 * CELL, nz);
    // small-scale hollows and crests, for painted light and dark
    const s = 4, a = h[Math.max(0, j - s) * N + i], b = h[Math.min(N - 1, j + s) * N + i];
    const c = h[j * N + Math.max(0, i - s)], d = h[j * N + Math.min(N - 1, i + s)];
    g[o * 4] = (nx * l * 0.5 + 0.5) * 255;
    g[o * 4 + 1] = (nz * l * 0.5 + 0.5) * 255;
    g[o * 4 + 2] = clamp(128 + (h[o] - (a + b + c + d) / 4) * 45, 0, 255);
    g[o * 4 + 3] = 255;
  }
  const mk = (data: Uint16Array | Uint8Array, n: number, fmt: THREE.PixelFormat, type: THREE.TextureDataType, mip: boolean) => {
    const t = new THREE.DataTexture(data as never, n, n, fmt, type);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.generateMipmaps = mip;
    if (mip) t.anisotropy = 4;
    t.needsUpdate = true;
    return { value: t };
  };
  const P = island.sites.pitch, F = island.sites.field;
  return {
    uPitch: { value: P ? new THREE.Vector4(P.position.x, P.position.z, Math.sin(P.yaw), Math.cos(P.yaw)) : new THREE.Vector4(9e3, 9e3, 0, 1) },
    uField: { value: F ? new THREE.Vector4(F.position.x, F.position.z, Math.sin(F.yaw), Math.cos(F.yaw)) : new THREE.Vector4(9e3, 9e3, 0, 1) },
    uPitchSize: { value: P ? new THREE.Vector2(P.length / 2, P.width / 2) : new THREE.Vector2(0, 0) },
    tHeight: mk(half, N, THREE.RedFormat, THREE.HalfFloatType, false),
    tGround: mk(g, N, THREE.RGBAFormat, THREE.UnsignedByteType, true),
    tSplat: mk(island.splat, M, THREE.RGBAFormat, THREE.UnsignedByteType, true),
  };
}

/** Darken the ground under things that keep the sky off it. Call before the first frame. */
export function shadeLand(tex: LandTextures, spots: readonly (readonly [number, number, number, number])[]) {
  const g = tex.tGround.value.image.data as Uint8Array, mid = (N - 1) / 2;
  for (const [x, z, rad, k] of spots) {
    const R = rad * 1.35 + CELL * 0.5, ci = x / CELL + mid, cj = z / CELL + mid, n = R / CELL;
    for (let j = Math.max(0, Math.ceil(cj - n)); j <= Math.min(N - 1, cj + n); j++) for (let i = Math.max(0, Math.ceil(ci - n)); i <= Math.min(N - 1, ci + n); i++) {
      const d = Math.hypot(i - ci, j - cj) / n, f = 1 - d * d, o = (j * N + i) * 4 + 3;
      g[o] *= 1 - k * f * f;
    }
  }
}

/** Lookups into the land textures. Texel centres sit on grid vertices. */
export const LANDTEX = /* glsl */ `
uniform sampler2D tHeight; uniform sampler2D tGround; uniform sampler2D tSplat; uniform vec4 uPitch; uniform vec2 uPitchSize; uniform vec4 uField;
/** on the Gaelic pitch: along, across (metres from the middle) and how far outside the lines */
float skField(vec2 xz) { vec2 d = xz - uField.xy; return max(abs(d.x * uField.z + d.y * uField.w - 34.0) - 40.0, abs(d.x * uField.w - d.y * uField.z) - 25.0); }
vec3 skPitch(vec2 xz) { vec2 d = xz - uPitch.xy, q = vec2(d.x * uPitch.z + d.y * uPitch.w, d.x * uPitch.w - d.y * uPitch.z), e = abs(q) - uPitchSize; return vec3(q, max(e.x, e.y)); }
vec2 skTex(vec2 xz) { return (xz / ${CELL.toFixed(4)} + ${((N - 1) / 2).toFixed(1)} + 0.5) / ${N}.0; }
vec2 skTexM(vec2 xz) { return (xz / ${(CELL * 2).toFixed(4)} + ${((M - 1) / 2).toFixed(1)} + 0.5) / ${M}.0; }
float skHeight(vec2 xz) { return texture2D(tHeight, skTex(xz)).r; }
vec3 skNormal(vec2 xz) { vec2 q = texture2D(tGround, skTex(xz)).rg * 2.0 - 1.0; return vec3(q.x, sqrt(max(0.02, 1.0 - dot(q, q))), q.y); }
`;

/** Painted colours of turf and heather, shared by the ground and everything that grows on it. */
export const TURF = /* glsl */ `
vec3 skTurf(vec2 xz, float heath, float y) {
  float a = texture2D(tNoise, xz * 0.0041).r;
  vec2 q = vec2(xz.x * 0.82 + xz.y * 0.57, xz.y * 0.82 - xz.x * 0.57);
  float b = texture2D(tNoise, q * vec2(0.024, 0.014) + a * 0.07).b;
  float c = texture2D(tNoise, xz * 0.047).r;
  float tone = a * 0.75 + b * 0.38 + c * 0.16 - 0.14;
  // near to, colours meet along painted edges; with distance they melt into one sward
  float w = smoothstep(25.0, 110.0, distance(xz, cameraPosition.xz)) * 0.13;
  vec3 g = mix(vec3(0.060, 0.120, 0.030), vec3(0.135, 0.215, 0.045), smoothstep(0.34 - w * 1.8, 0.40 + w * 0.4, tone));
  g = mix(g, vec3(0.265, 0.330, 0.072), smoothstep(0.50 - w, 0.56 + w * 1.3, tone));
  g = mix(g, vec3(0.460, 0.420, 0.130), smoothstep(0.66 - w * 0.4, 0.73 + w * 2.0, tone));
  vec3 h = mix(vec3(0.085, 0.060, 0.035), vec3(0.185, 0.072, 0.125), smoothstep(0.33, 0.47, tone));
  h = mix(h, vec3(0.335, 0.125, 0.235), smoothstep(0.46, 0.60, tone));
  h = mix(h, vec3(0.210, 0.200, 0.060), smoothstep(0.64, 0.74, tone));
  float k = smoothstep(0.38 - w, 0.62 + w, heath + (b - 0.5) * 0.35);
  vec3 r = mix(g, h, k);
  return mix(r, vec3(0.30, 0.27, 0.16), smoothstep(85.0, 135.0, y) * 0.6);
}
`;

/** Bare rock with painted strata. */
export const ROCK = /* glsl */ `
vec3 skRock(vec3 p, vec3 n) {
  float along = p.x * 0.8 - p.z * 0.6;
  float bed = p.y + p.x * 0.07 - p.z * 0.05;
  float wob = texture2D(tNoise, vec2(along * 0.006, bed * 0.012)).r;
  float s = texture2D(tNoise, vec2(along * 0.0045, bed * 0.036 + wob * 0.20)).b;
  float f = texture2D(tNoise, vec2(along * 0.024, bed * 0.19 + wob * 0.6)).b;
  float cr = texture2D(tNoise, vec2(along * 0.05, bed * 0.018)).g;
  // beds of limestone, thick and thin, each its own grey; some weather back under the one above and some stand out as a ledge
  float by = bed / 1.9 + (s - 0.5) * 1.7 + (wob - 0.5) * 1.0, id = floor(by), fb = by - id, aa = fwidth(by) + 1e-4;
  float g0 = texture2D(tNoise, p.xz * 0.021 + p.y * 0.017).r;
  vec3 h = fract(sin(vec3(id * 12.99, id * 78.23, id * 39.43)) * 43758.5453);
  float cut = 0.34 + 0.32 * h.x, two = step(0.42, h.y), upper = step(cut, fb) * two;
  float bk = h.z * 0.62 + 0.38 * fract(h.z * 7.31 + upper * 0.47);
  // upright joints split a bed into blocks; they are planes in the hill, so they run true round every corner
  vec2 jl = 2.3 + 2.6 * vec2(fract(h.z * 3.7 + upper * 0.3), fract(h.x * 5.1 + upper * 0.6)), jp = p.xz / jl + h.xy * 7.0 + upper * 0.37 + (cr - 0.5) * 0.5;
  vec2 jf = abs(fract(jp) - 0.5), ja = fwidth(jp) + 1e-4;
  float near = 1.0 - smoothstep(0.10, 0.42, aa), jn = 1.0 - smoothstep(0.06, 0.24, max(ja.x, ja.y));
  vec2 jw = smoothstep(0.5 - 0.020 - ja * 1.2, vec2(0.5), jf) * smoothstep(0.25, 0.7, abs(vec2(n.x, n.z).yx));
  float bt = fract(sin(dot(floor(jp), vec2(12.99, 78.23)) + id * 3.1) * 43758.5453);
  float shade = bk * 0.60 + f * 0.42 - 0.02 + (bt - 0.5) * 0.24 * jn;
  shade = mix(shade, 0.44 + 0.10 * (g0 - 0.5), 0.66 * (1.0 - near)); // far off the beds run together into one grey
  vec3 c = mix(vec3(0.098, 0.098, 0.108), vec3(0.172, 0.166, 0.162), smoothstep(0.18, 0.40, shade));
  c = mix(c, vec3(0.262, 0.246, 0.222), smoothstep(0.38, 0.66, shade));
  c = mix(c, vec3(0.330, 0.306, 0.266), smoothstep(0.62, 0.84, shade));
  // at each parting: a lit lip where the lower bed stands out, a dark slot where it is weathered back
  float dp = min(fb, two * abs(fb - cut) + (1.0 - two)), up1 = min(1.0 - fb, two * (cut - fb) * step(fb, cut) + (1.0 - two * step(fb, cut)));
  float slot = smoothstep(0.035 + aa * 1.4, 0.0, min(dp, 1.0 - fb)), under = smoothstep(0.22, 0.0, up1), lip = smoothstep(0.10 + aa, 0.02, dp) * (1.0 - slot);
  c *= 1.0 - near * (0.62 * slot + 0.26 * under * step(0.35, h.x));
  c *= 1.0 + near * 0.32 * lip * step(h.x, 0.6);
  c *= 1.0 - jn * near * 0.55 * max(jw.x, jw.y);
  // level rock shows its worn top, not the edges of its beds
  float flatk = smoothstep(0.62, 0.88, n.y);
  float t1 = texture2D(tNoise, p.xz * 0.045).r * 0.55 + texture2D(tNoise, p.xz * 0.19).r * 0.30 + texture2D(tNoise, p.xz * 0.6).a * 0.15;
  vec3 worn = mix(vec3(0.105, 0.105, 0.115), vec3(0.215, 0.205, 0.190), smoothstep(0.26, 0.60, t1));
  worn = mix(worn, vec3(0.275, 0.260, 0.235), smoothstep(0.46, 0.80, t1));
  c = mix(c, worn, flatk);
  c *= mix(0.84, 1.0, max(smoothstep(0.97, 0.80, cr), flatk));
  // grain, laid on whichever way the face looks
  vec2 fw = abs(n.x) > abs(n.z) ? vec2(p.z, p.y) : vec2(p.x, p.y);
  float g1 = mix(texture2D(tNoise, fw * 0.45).a, texture2D(tNoise, p.xz * 0.45).a, flatk), g2 = mix(texture2D(tNoise, fw * 1.9).a, texture2D(tNoise, p.xz * 1.9).a, flatk);
  c *= 0.74 + 0.52 * smoothstep(0.30, 0.70, g1 * 0.55 + g2 * 0.45);
  float lich = texture2D(tNoise, p.xz * 0.031 + p.y * 0.02).r * 0.45 + texture2D(tNoise, vec2(along, p.y) * 0.013).r * 0.40 + g1 * 0.15;
  // the shore's own bands: black, then orange lichen, then bare stone
  float up = p.y + (wob - 0.5) * 5.0;
  // lichen grows in crusts: rounds and specks that crowd together where it does well, and keep out of the partings
  float g3 = mix(texture2D(tNoise, fw * 4.3).a, texture2D(tNoise, p.xz * 4.3).a, flatk), crust = (g1 - 0.5) * 0.55 + (g2 - 0.5) * 0.62 + (g3 - 0.5) * 0.50 * near + (bt - 0.5) * 0.10 * jn - 0.10 * slot * near;
  float o1 = smoothstep(0.50, 0.74, lich + crust) * smoothstep(1.0, 4.0, up + crust * 5.0) * smoothstep(17.0, 5.0, up + crust * 9.0);
  c = mix(c, mix(vec3(0.42, 0.25, 0.075), vec3(0.54, 0.36, 0.10), g2) * (0.72 + 0.5 * g1), o1 * 0.62);
  c = mix(c, vec3(0.36, 0.365, 0.325), smoothstep(0.56, 0.82, lich + crust * 0.8) * smoothstep(9.0, 20.0, up) * 0.42);
  c = mix(c, vec3(0.022, 0.026, 0.026), smoothstep(2.6, 0.9, up));
  return c;
}
`;

export function makeTerrainMaterial(tex: LandTextures, shingle = 3, open = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  if (open) m.customProgramCacheKey = () => 'landopen';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, tex);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0); vW = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;\n#define SHINGLE ${shingle}\n${ATM}\n${LAND}\n${LANDTEX}\n${TURF}\n${ROCK}\n`)
      .replace('#include <color_fragment>', /* glsl */ `${open ? `
        { vec2 q = skCaveUW(vW.xz); if (q.x > -8.0 && q.x < 45.0 && abs(q.y) < 14.0 && vW.y > skCaveBed(q) && skHollow(vec3(q.x, vW.y, q.y)) < -0.05) discard; } // the sea cave` : ''}
        vec4 gnd = texture2D(tGround, skTex(vW.xz));
        vec4 spl = texture2D(tSplat, skTexM(vW.xz));
        vec2 nq = gnd.rg * 2.0 - 1.0;
        vec3 wn = vec3(nq.x, sqrt(max(0.02, 1.0 - dot(nq, nq))), nq.y);
        float n1 = texture2D(tNoise, vW.xz * 0.017).r, n2 = (texture2D(tNoise, vW.xz * 0.061).r * 0.55 + texture2D(tNoise, vec2(vW.x * 0.81 + vW.z * 0.59, vW.z * 0.81 - vW.x * 0.59) * 0.041).r * 0.45 - 0.5) * 1.35 + 0.5;
        float gr = texture2D(tNoise, vW.xz * 0.31).a;
        vec3 gp = skPitch(vW.xz);
        float mown = smoothstep(4.6, 3.2, gp.z + (gr - 0.5) * 0.8);
        float cav = gnd.b * 0.6 + spl.a * 0.4;

        vec3 rock = skRock(vW, wn);
        vec3 turf = skTurf(vW.xz, spl.g, vW.y);
        turf *= 0.80 + 0.40 * mix(gr, texture2D(tNoise, vW.xz * 1.7).a, 0.5);
        {
          // far off: tussocks combed downhill, sheep tracks along the slope, and the lie of the land
          float fd = smoothstep(30.0, 90.0, distance(vW, cameraPosition));
          vec2 dn = wn.xz / max(length(wn.xz), 0.02);
          float comb = texture2D(tNoise, vec2(dot(vW.xz, vec2(-dn.y, dn.x)) * 0.115, dot(vW.xz, dn) * 0.030)).b, tus = texture2D(tNoise, vW.xz * 0.15).g;
          float track = texture2D(tNoise, vec2(vW.y * 0.16, dot(vW.xz, vec2(0.7, 0.7)) * 0.004)).b * smoothstep(0.985, 0.93, wn.y);
          turf *= 1.0 + fd * (0.42 * (comb - 0.5) + 0.40 * (tus - 0.5) - 0.20 * smoothstep(0.52, 0.66, track));
          turf *= mix(vec3(1.0), mix(vec3(0.80, 0.90, 1.02), vec3(1.12, 1.05, 0.86), smoothstep(-0.28, 0.28, dot(wn, vec3(aSunDir.x, 0.0, aSunDir.z)))), fd * 0.8);
        }
        {
          // close to, the turf breaks into blades and moss
          float nd = smoothstep(38.0, 5.0, distance(vW, cameraPosition));
          vec2 lean = vec2(vW.x * 0.94 + vW.z * 0.34, vW.z * 0.94 - vW.x * 0.34);
          float bl = texture2D(tNoise, lean * vec2(5.5, 1.7)).a * 0.6 + texture2D(tNoise, lean.yx * vec2(4.1, 1.3) + 0.4).a * 0.4;
          float ms = texture2D(tNoise, vW.xz * 0.55 + 0.2).g;
          turf *= 1.0 + nd * (1.5 * (bl - 0.5) + 0.35 * (ms - 0.5));
          turf = mix(turf, turf * vec3(1.35, 1.12, 0.62), nd * smoothstep(0.58, 0.72, bl) * 0.6);
          // under the plants: peat and old litter, cushions of moss, a scatter of straw
          float hk = smoothstep(0.38, 0.62, spl.g), lie = texture2D(tNoise, vW.xz * 0.23 + 0.6).r;
          turf = mix(turf, vec3(0.115, 0.078, 0.048) * (0.6 + 0.9 * bl), nd * hk * 0.72);
          float mo = smoothstep(0.50, 0.68, lie * 0.62 + ms * 0.26 + bl * 0.12);
          turf = mix(turf, mix(vec3(0.075, 0.110, 0.022), vec3(0.200, 0.250, 0.050), smoothstep(0.35, 0.75, texture2D(tNoise, vW.xz * 2.6).a)), nd * mo * 0.75);
          float st1 = texture2D(tNoise, lean * vec2(9.0, 0.9)).a, st2 = texture2D(tNoise, lean.yx * vec2(8.0, 0.8) + 0.3).a;
          turf = mix(turf, vec3(0.36, 0.28, 0.13), nd * smoothstep(0.70, 0.80, max(st1, st2)) * smoothstep(0.44, 0.60, 1.0 - lie) * 0.65);
        }
        turf = mix(turf, vec3(0.128, 0.205, 0.045) * (0.80 + 0.40 * gr), 0.65 * smoothstep(4.0, -3.0, skField(vW.xz) + (n2 - 0.5) * 6.0)); // grazed by the sheep: short and bright
        if (mown > 0.0) { // cut short and rolled, one swathe up and the next one down; worn to earth where goalkeepers stand
          float fine = texture2D(tNoise, vW.xz * 2.3).a * 0.55 + texture2D(tNoise, vW.xz * 6.1).a * 0.45, swathe = smoothstep(-0.12, 0.12, sin(gp.x * 3.14159 / 5.0));
          vec3 lawn = mix(vec3(0.082, 0.140, 0.038), vec3(0.168, 0.232, 0.068), swathe) * (0.66 + 0.68 * fine);
          // clover, damp and thin patches, so no two strides look the same
          float mot = texture2D(tNoise, vW.xz * 0.037 + 0.2).r * 0.6 + texture2D(tNoise, vW.xz * 0.13).a * 0.4;
          lawn = mix(lawn * vec3(0.76, 0.86, 0.80), lawn * vec3(1.28, 1.13, 0.98), smoothstep(0.30, 0.70, mot));
          vec2 ln = vec2(gp.x * (swathe > 0.5 ? 1.0 : -1.0), gp.y);
          float cutb = texture2D(tNoise, ln * vec2(1.6, 6.4)).a * 0.6 + texture2D(tNoise, ln.yx * vec2(5.2, 1.9) + 0.4).a * 0.4;
          lawn *= 1.0 + smoothstep(34.0, 4.0, distance(vW, cameraPosition)) * 1.35 * (cutb - 0.5);
          float away = uPitchSize.x - abs(gp.x), worn = smoothstep(7.5, 1.0, length(vec2((away - 3.0) * 1.1, gp.y))) + 1.0 * smoothstep(3.0, 0.3, length(vec2(uPitchSize.x - 11.0 - abs(gp.x), gp.y))) + 0.66 * smoothstep(1.9, 0.3, abs(away - 20.6)) * smoothstep(12.0, 3.0, abs(gp.y)) + 0.5 * smoothstep(4.0, 0.5, length(gp.xy));
          lawn = mix(lawn, vec3(0.235, 0.180, 0.095) * (0.7 + 0.6 * fine), smoothstep(0.42, 0.85, worn * (0.45 + 0.9 * n2 + 0.35 * (gr - 0.5))) * 0.72);
          turf = mix(turf, lawn, mown);
        }
        // rock breaks through the turf along a ragged lip, with a shadow under the overhang
        float fr = (gr - 0.5) * 0.05 + (texture2D(tNoise, vW.xz * 1.3).a - 0.5) * 0.05 * smoothstep(90.0, 25.0, distance(vW, cameraPosition));
        float rv = max((0.75 - wn.y - (n2 - 0.5) * 0.16 - (cav - 0.5) * 0.20) * 1.0 + fr, (min(smoothstep(88.0, 128.0, vW.y + (n1 - 0.5) * 60.0), smoothstep(0.26, 0.56, n2 + (cav - 0.5) * 1.4)) - 0.5) * 0.12 + fr);
        float soften = fwidth(rv) * 0.7 + 0.004, rk = smoothstep(-soften, soften, rv) * (1.0 - mown);
        turf *= 1.0 - 0.42 * smoothstep(-0.045, 0.0, rv);
        rock *= 1.0 + 0.30 * smoothstep(0.05, 0.0, rv) - 0.35 * smoothstep(0.012, 0.0, rv);
        vec3 col = mix(turf, rock, rk);

        // sand, shingle and the strand line
        float sea = vW.y - aTide;
        vec3 sand = mix(vec3(0.50, 0.385, 0.235), vec3(0.66, 0.545, 0.365), smoothstep(0.42, 0.60, n1 * 0.6 + n2 * 0.4));
        { // shingle: loose stones of three sizes, thick in the middle of a bank and straying out over the sand
          float bank = smoothstep(0.46, 0.68, n2 * 0.5 + n1 * 0.5 + (gr - 0.5) * 0.10) * smoothstep(1.5, 3.0, vW.y), eyeD = distance(vW, cameraPosition);
          if (bank > 0.01 && spl.b > 0.05) {
            float shF = smoothstep(16.0, 44.0, eyeD);
            vec3 grey = mix(sand * 0.80, vec3(0.30, 0.285, 0.265), 0.75) * (0.72 + 0.56 * texture2D(tNoise, vW.xz * 0.9).a);
            vec3 st = mix(sand, grey * 0.62, smoothstep(0.55, 1.0, bank) * 0.8); // damp grit between the stones
            if (shF < 1.0) for (int k = 0; k < SHINGLE; k++) {
              float sc = k == 0 ? (SHINGLE == 1 ? 7.0 : 13.0) : k == 1 ? (SHINGLE == 2 ? 5.0 : 6.3) : 2.9, turn = float(k) * 1.1, fade = smoothstep(150.0, 60.0, eyeD * sc * 0.5);
              vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vW.xz * sc, id = floor(q), fq = q - id;
              float best = 9.0, lit = 0.0; vec3 hb = vec3(0.0);
              for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                vec2 o = vec2(float(i), float(j)), c = id + o;
                vec3 hh = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))) * 43758.5453);
                if (fract(hh.x * 7.7 + hh.y * 3.1) > bank * (k == 2 ? 0.55 : 1.05)) continue;
                vec2 f = fq - o - 0.5 - (hh.xy - 0.5) * 0.95;
                float an = hh.z * 6.28, up = dot(f, normalize(aSunDir.xz + 1e-3)); f = vec2(f.x * cos(an) - f.y * sin(an), (f.x * sin(an) + f.y * cos(an)) * (1.05 + 0.45 * hh.x));
                float d = length(f) / (0.22 + 0.36 * hh.z * hh.z);
                if (d < best) { best = d; hb = hh; lit = up; }
              }
              float aa = eyeD * sc * 0.0030 + 0.05, on = smoothstep(1.0 + aa, 1.0 - aa, best) * fade;
              st *= 1.0 - 0.45 * smoothstep(1.55, 0.95, best) * fade * (1.0 - on); // each sits in its own shade
              vec3 tint = mix(mix(vec3(0.205, 0.21, 0.225), vec3(0.50, 0.47, 0.42), hb.y), vec3(0.44, 0.31, 0.24), step(0.84, hb.x));
              tint = mix(tint, vec3(0.66, 0.64, 0.60), step(0.93, hb.y));
              st = mix(st, tint * (1.06 - 0.34 * best * best + clamp(lit, -0.4, 0.4) * 0.7), on);
            }
            sand = mix(sand, mix(st, mix(sand, grey, bank), shF), smoothstep(0.0, 0.10, bank));
          }
        }
        { // what the last tides left: ragged ropes of weed with broken shell in them, one line for each tide
          float wander = (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.28, th = texture2D(tNoise, vW.xz * vec2(0.83, 0.71)).a * 0.6 + texture2D(tNoise, vW.zx * 2.3).a * 0.4;
          float l1 = smoothstep(0.17, 0.0, abs(vW.y - 1.00 - wander)), l2 = smoothstep(0.12, 0.0, abs(vW.y - 1.55 - wander * 0.8)) * 0.8, l3 = smoothstep(0.10, 0.0, abs(vW.y - 0.62 - wander * 0.5)) * 0.6;
          float line = max(l1, max(l2, l3)) * smoothstep(0.36, 0.55, texture2D(tNoise, vW.xz * vec2(0.041, 0.037)).g), wr = smoothstep(0.50, 0.62, th * 0.62 + line * 0.38);
          sand = mix(sand, mix(vec3(0.070, 0.046, 0.020), vec3(0.150, 0.095, 0.032), gr), wr * 0.88);
          sand = mix(sand, vec3(0.74, 0.68, 0.60), smoothstep(0.77, 0.80, texture2D(tNoise, vW.xz * 3.1).a) * line * (1.0 - wr) * smoothstep(40.0, 12.0, distance(vW, cameraPosition)));
          // ground the ponies have galloped over: pits with a crumbled lip
          float ch = smoothstep(0.50, 0.62, texture2D(tNoise, vW.xz * vec2(0.019, 0.023) + 0.6).r) * smoothstep(0.7, 1.1, vW.y) * smoothstep(3.0, 2.2, vW.y) * smoothstep(34.0, 14.0, distance(vW, cameraPosition));
          if (ch > 0.01) {
            vec2 q = vW.xz * 1.7; float d = 9.0, sd2 = 0.0;
            for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 c = floor(q - 0.5) + vec2(float(i), float(j)), hh = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453), f = q - c - 0.5 - (hh - 0.5) * 0.5; float l = length(f * vec2(1.0, 1.2)) / 0.24; if (l < d) { d = l; sd2 = dot(f, normalize(aSunDir.xz + 1e-3)) * 4.0; } }
            sand *= 1.0 + ch * (smoothstep(1.1, 0.5, d) * (-0.30 - 0.25 * clamp(sd2, -1.0, 1.0)) + 0.16 * smoothstep(0.35, 0.0, abs(d - 1.25)));
          }
        }
        // the sea floor: rippled, weedy, uncovered at low tide
        float under = smoothstep(0.0, -0.8, vW.y);
        float rip = texture2D(tNoise, vW.xz * vec2(0.33, 0.29) + n1 * 0.25).r;
        vec3 bed = mix(vec3(0.40, 0.335, 0.215), vec3(0.60, 0.515, 0.345), smoothstep(0.42, 0.58, rip));
        float weed = smoothstep(0.57, 0.66, texture2D(tNoise, vW.xz * 0.028 + 0.2).r * 0.6 + n2 * 0.4);
        bed = mix(bed, mix(vec3(0.050, 0.052, 0.016), vec3(0.145, 0.105, 0.026), smoothstep(0.4, 0.6, gr)), weed * 0.9);
        sand = mix(sand, bed, under);
        float sd = spl.b * (1.0 - rk * smoothstep(0.86, 0.74, wn.y));
        sd = smoothstep(0.35, 0.60, sd + (n2 - 0.5) * 0.35);
        sand *= 0.74 + 0.52 * (0.55 * texture2D(tNoise, vW.xz * 1.9).a + 0.45 * gr);
        { // close to: wind ripples, shell grit and scattered pebbles
          float nearS = smoothstep(46.0, 8.0, distance(vW, cameraPosition)) * smoothstep(0.2, 0.5, vW.y);
          float wp = texture2D(tNoise, vW.xz * 0.11).r * 9.0;
          float rp = sin(dot(vW.xz, vec2(5.2, 9.1)) + wp * 0.7) * 0.5 + 0.5;
          sand *= 1.0 + nearS * (0.30 * (rp * rp - 0.4) * smoothstep(0.35, 0.6, n1 + n2 * 0.4));
          float peb1 = texture2D(tNoise, vW.xz * 0.9 + 0.3).g, grit = texture2D(tNoise, vW.xz * 7.0).a;
          sand *= 1.0 + nearS * 0.35 * (grit - 0.5);
          float pb = smoothstep(0.74, 0.79, peb1) * smoothstep(0.42, 0.60, n2);
          sand = mix(sand, mix(vec3(0.16, 0.16, 0.18), vec3(0.62, 0.57, 0.50), smoothstep(0.35, 0.65, gr)), nearS * pb * 0.8);
        }
        float pool = sd * smoothstep(-0.7, -1.3, vW.y) * smoothstep(0.42, 0.39, n2) * smoothstep(0.9, 0.97, wn.y) * step(aTide + 0.1, vW.y);
        { vec3 fc = cross(dFdx(vW), dFdy(vW)); sd *= mix(1.0, smoothstep(0.50, 0.72, abs(fc.y) / max(length(fc), 1e-9)), smoothstep(-1.5, 0.4, vW.y)); } // none clings to a sheer face
        col = mix(col, sand, sd) * (1.0 - 0.6 * pool);

        // worn trail: trodden earth with a pale crown and ragged edges
        float pt = smoothstep(0.22, 0.78, spl.r + (n2 - 0.5) * 0.40 + (gr - 0.5) * 0.12);
        vec3 trail = mix(vec3(0.20, 0.140, 0.080), vec3(0.40, 0.305, 0.190), smoothstep(0.30, 0.66, gr * 0.10 + n2 * 0.75 + 0.15 * texture2D(tNoise, vW.xz * 2.1).a));
        trail = mix(trail, rock * 1.25 + 0.04, smoothstep(70.0, 100.0, vW.y) * 0.7);
        // rain left standing on the way; it dries as the lights come back
        float onT = pt * (1.0 - sd) * smoothstep(0.93, 0.975, wn.y) * smoothstep(95.0, 70.0, vW.y);
        float pn = texture2D(tNoise, vW.xz * 0.083 + 0.17).r * 0.72 + texture2D(tNoise, vW.xz * 0.33).r * 0.28;
        float lvl = mix(0.425, 0.28, aHeal) + 0.035 * aSoak;
        // far off they melt into one soft sheen: hard-edged water a hundred metres away reads as paint
        float farP = smoothstep(14.0, 46.0, distance(vW, cameraPosition));
        float pud = smoothstep(lvl + 0.15 * farP, lvl - 0.022 - 0.15 * farP, pn) * smoothstep(0.55 - 0.3 * farP, 0.85, onT) * (1.0 - 0.45 * farP), mud = smoothstep(lvl + 0.09, lvl, pn) * onT;
        float nearT = smoothstep(42.0, 9.0, distance(vW, cameraPosition));
        { // feet and cartwheels: two darker grooves, gravel, and flat stones trodden level with the earth
          float gv = texture2D(tNoise, vW.xz * 3.7).a, gv2 = texture2D(tNoise, vW.xz * 1.15 + 0.5).g;
          trail *= 1.0 + nearT * (0.55 * (gv - 0.5) + 0.35 * (gv2 - 0.5));
          float rut = smoothstep(0.085, 0.02, abs(spl.r + (n2 - 0.5) * 0.05 - 0.80));
          trail *= 1.0 - 0.26 * rut * (0.5 + gr);
          vec2 sq = vW.xz * 1.05 + vec2(n1, n2) * 1.5, si = floor(sq), sf2 = fract(sq) - 0.5;
          vec3 hs = fract(sin(vec3(dot(si, vec2(127.1, 311.7)), dot(si, vec2(269.5, 183.3)), dot(si, vec2(419.2, 371.9)))) * 43758.5453);
          vec2 so = sf2 - (hs.xy - 0.5) * 0.36; float sa = hs.z * 6.28;
          so = vec2(so.x * cos(sa) - so.y * sin(sa), so.x * sin(sa) + so.y * cos(sa)) * vec2(1.0, 1.45);
          float edgeS = length(so) + 0.022 * sin(atan(so.y, so.x + 1e-4) * 3.0 + hs.x * 20.0) + (gv - 0.5) * 0.05, rad = 0.20 + 0.12 * hs.y;
          float there = step(0.62, hs.x * 0.6 + hs.z * 0.4) * smoothstep(0.45, 0.8, pt) * smoothstep(70.0, 20.0, distance(vW, cameraPosition));
          float st = smoothstep(rad, rad - 0.035, edgeS) * there;
          trail *= 1.0 - 0.34 * smoothstep(rad + 0.09, rad, edgeS) * there * (1.0 - st);
          if (nearT > 0.01) for (int k = 0; k < 2; k++) { // gravel kicked to the crown and the sides
            vec2 g = mat2(0.8, -0.6, 0.6, 0.8) * vW.xz * (k == 0 ? 6.5 : 13.0), gi = floor(g), gf = g - gi - 0.5;
            vec3 gh = fract(sin(vec3(dot(gi, vec2(127.1, 311.7)), dot(gi, vec2(269.5, 183.3)), dot(gi, vec2(419.2, 371.9))) + float(k)) * 43758.5453);
            gf -= (gh.xy - 0.5) * 0.45; float gd = length(gf * vec2(1.0, 1.0 + 0.6 * gh.z)) / (0.13 + 0.15 * gh.y), on = step(0.50 + 0.30 * rut - 0.25 * gv2, gh.z) * nearT;
            trail *= 1.0 - 0.40 * on * smoothstep(1.7, 0.9, gd);
            trail = mix(trail, mix(vec3(0.19, 0.18, 0.17), vec3(0.42, 0.37, 0.30), gh.x) * (1.05 - 0.35 * gd * gd + dot(gf, normalize(aSunDir.xz + 1e-3)) * 1.4), on * smoothstep(1.05, 0.85, gd));
          }
          trail = mix(trail, mix(vec3(0.185, 0.18, 0.178), vec3(0.330, 0.305, 0.265), hs.y) * (0.62 + 0.42 * gv + 0.36 * gv2) * (1.10 - 0.42 * smoothstep(0.35, 1.0, edgeS / rad) + 0.9 * clamp(dot(sf2 - (hs.xy - 0.5) * 0.36, normalize(aSunDir.xz + 1e-3)), -0.3, 0.3)), st);
          pud *= 1.0 - st * 0.8;
        }
        trail *= 1.0 - 0.42 * mud;
        trail = mix(trail, vec3(0.060, 0.046, 0.032), pud * 0.85);
        col = mix(col, trail, pt * (1.0 - sd * 0.55));

        if (aSnow > 0.01) { // snow: more of it the higher you go, caught in the hollows, with the grass coming through
          float hi = smoothstep(5.0, 62.0, vW.y + (n2 - 0.5) * 26.0), fine = texture2D(tNoise, vW.xz * 1.1).a * 0.5 + gr * 0.5;
          float top = smoothstep(34.0, 96.0, vW.y + (n2 - 0.5) * 40.0), above = smoothstep(5.0, 13.0, vW.y);
          // a hard frost over everything first, so that the white sits on winter grass and not on June's
          float grey = dot(col, vec3(0.30, 0.58, 0.12));
          col = mix(col, vec3(0.90, 0.99, 1.02) * grey + vec3(0.030, 0.036, 0.044), min(0.72, aSnow * (0.52 + 0.5 * hi)) * above * (1.0 - mown) * (1.0 - sd) * (1.0 - 0.6 * pt));
          float lie = min(1.0, aSnow * (0.30 + 0.42 * hi + 0.95 * top)) * smoothstep(mix(0.66, 0.40, top), mix(0.90, 0.68, top), wn.y + (fine - 0.5) * 0.16) * above;
          lie = smoothstep(1.02 - lie, 1.36 - lie * 0.85, n2 * 0.34 + fine * 0.46 + (1.0 - cav) * 0.12 + 0.22);
          // one night of the year it lies everywhere
          lie = max(lie, aDeep * smoothstep(0.62, 0.84, wn.y + (fine - 0.5) * 0.20) * smoothstep(1.8, 4.5, vW.y) * smoothstep(0.02, 0.26, n2 * 0.4 + fine * 0.5 + (1.0 - cav) * 0.2 - 0.12));
          lie *= (1.0 - mown) * (1.0 - sd) * (1.0 - mix(0.75, 0.35, aDeep) * pt) * smoothstep(3.0, 9.0, gp.z);
          col = mix(col, vec3(0.76, 0.81, 0.88) * (0.90 + 0.20 * fine), lie * 0.86);
        }
        // painted light and dark in the folds of the land
        col *= mix(mix(0.52, 1.32, smoothstep(0.22, 0.80, cav)), 1.0, mown);
        col *= mix(vec3(0.30, 0.34, 0.42), vec3(1.0), gnd.a);
        // wet sand shines dark where the last wave reached; rain darkens everything
        float swash = 0.35 + 0.22 * sin(aTime * 0.55 + n1 * 9.0);
        float wet = smoothstep(swash + 0.5, swash - 0.1, sea);
        col *= mix(1.0, 0.56, wet);
        col *= mix(1.0, 0.74, aSoak * smoothstep(-0.5, 0.5, sea));
        // in a downpour the strand holds a film of water in its shallow hollows
        if (aSoak > 0.3 && sd > 0.3) {
          float hw = texture2D(tNoise, vW.xz * 0.043).r * 0.62 + texture2D(tNoise, vW.zx * 0.17 + 0.3).r * 0.30 + (gr - 0.5) * 0.10;
          float film = smoothstep(0.3, 0.85, aSoak) * smoothstep(0.45, 0.9, sd) * smoothstep(0.93, 0.985, wn.y) * smoothstep(0.1, 0.5, sea) * (1.0 - under)
            * smoothstep(0.465 + 0.12 * farP, 0.425 - 0.10 * farP, hw);
          col *= 1.0 - 0.42 * film;
          pud = max(pud, film * 0.75);
        }
        diffuseColor.rgb = col;
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        float faceDirection = 1.0;
        vec3 dn = vec3(texture2D(tNoise, vW.xz * 0.21).r - 0.5, 0.0, texture2D(tNoise, vW.zx * 0.21 + 0.5).r - 0.5);
        wn = normalize(wn + dn * (0.35 + 0.9 * rk));
        vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        { // sky in the wet: rock faces, puddled trail and swash line
          vec3 sv = normalize(vW - cameraPosition);
          vec3 up = normalize(mix(wn, vec3(0.0, 1.0, 0.0), 0.75));
          float fr = pow(max(1.0 - max(dot(-sv, up), 0.0), 0.0), 4.0);
          float shine = max(wet * smoothstep(-0.4, 0.0, sea) * smoothstep(0.30, 0.75, wn.y) * 0.85, aSoak * (0.18 + 0.3 * pt));
          if (pud > 0.01) {
            float drop = max(aStorm, aRain) * (texture2D(tNoise, vW.xz * 1.9 + aTime * 0.9).a - 0.5) * 0.10;
            vec3 pr = reflect(sv, normalize(vec3((gr - 0.5) * 0.02 + drop, 1.0, (n1 - 0.5) * 0.02 - drop)));
            pr.y = abs(pr.y);
            outgoingLight = mix(outgoingLight, skAir(pr) + aSunCol * pow(max(dot(pr, aSunDir), 0.0), 220.0) * 2.0, pud * (1.0 - 0.70 * farP) * (0.12 + 0.88 * pow(max(1.0 - max(-sv.y, 0.0), 0.0), 2.5)));
          }
          #if NUM_POINT_LIGHTS > 0
          if (pud > 0.01) { // a fire or a lantern stands in the water as a long broken streak
            vec3 lv = normalize(-vViewPosition), ln = normalize((viewMatrix * vec4((gr - 0.5) * 0.10 + (n2 - 0.5) * 0.05, 1.0, (n1 - 0.5) * 0.10, 0.0)).xyz), lr = reflect(lv, ln);
            vec3 lu = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
              vec3 l = pointLights[i].position + vViewPosition; float ld = length(l); l /= ld;
              vec3 dl = lr - l; float vert = dot(dl, lu); float off = length(dl - lu * vert);
              outgoingLight += pointLights[i].color * pud * exp(-off * off * 260.0 - vert * vert * 9.0) * 0.55 / (1.0 + 0.03 * ld * ld);
            }
          }
          #endif
          shine = max(shine, under * step(aTide, vW.y) * (0.45 + 0.4 * n1));
          outgoingLight += skAir(reflect(sv, up)) * fr * shine * 0.8;
          if (pool > 0.01) {
            vec3 rp = reflect(sv, normalize(vec3((gr - 0.5) * 0.03, 1.0, (n1 - 0.5) * 0.03)));
            float pf = 0.10 + 0.90 * pow(max(1.0 - max(-sv.y, 0.0), 0.0), 3.0);
            // small lights living in the pools
            float bio = smoothstep(0.42, 0.75, texture2D(tNoise, vW.xz * 0.23 + aTime * 0.004).r) * (0.75 + 0.25 * sin(aTime * 0.8 + vW.x * 0.6));
            outgoingLight += mix(vec3(0.05, 0.62, 0.52), vec3(0.12, 0.34, 0.95), smoothstep(0.4, 0.6, n1)) * bio * pool * (0.10 + 0.55 * aNight);
            outgoingLight = mix(outgoingLight, skAir(rp) + aSunCol * pow(max(dot(rp, aSunDir), 0.0), 260.0) * 3.0, pf * pool);
          }
        }
        #include <opaque_fragment>`);
  };
  return m;
}

/** Shadow the mountains cast across the whole island, marched through the height map on the GPU. */
export class SunMap {
  private target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private last = new THREE.Vector3(0, -9, 0);

  constructor(private renderer: THREE.WebGLRenderer, tex: LandTextures, size: number, steps: number) {
    this.target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tHeight: tex.tHeight, tGround: tex.tGround, tSplat: tex.tSplat, uDir: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `${LANDTEX}
        uniform vec3 uDir; varying vec2 vUv;
        void main() {
          vec2 xz = (vUv - 0.5) * 1536.0;
          float len = length(uDir.xz), rise = uDir.y / max(len, 1e-3);
          vec2 d = uDir.xz / max(len, 1e-3);
          float top = -60.0, far = 0.0, s = 4.0;
          for (int i = 0; i < ${steps}; i++) {
            float h = skHeight(xz + d * s) - s * rise;
            if (h > top) { top = h; far = s; }
            s *= ${(Math.pow(1250 / 4, 1 / steps)).toFixed(4)};
          }
          gl_FragColor = vec4(top, far, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.scene.add(q);
    shared.tSunMap.value = this.target.texture;
  }

  update(dir: THREE.Vector3) {
    if (this.last.distanceToSquared(dir) < 2e-6) return;
    this.last.copy(dir);
    (this.mat.uniforms.uDir.value as THREE.Vector3).copy(dir);
    const old = this.renderer.getRenderTarget(), sh = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.cam);
    this.renderer.setRenderTarget(old);
    this.renderer.shadowMap.autoUpdate = sh;
  }
  dispose() { this.target.dispose(); this.mat.dispose(); }
}
