import { SURF } from './surf';
import { BEDS_GLSL, bedsUniform } from './beds';
import * as THREE from 'three';
import { CELL, M, N, SIZE, type Island } from './island';
import { shared } from './atmosphere';
import { ATM, LAND, RINGS } from './glsl';
import { GRAIN, GRAIN_SIZE } from './grain';
import { clamp, mulberry, Noise, smooth } from './noise';

export interface LandTextures {
  /** Metres, in two half floats to be added up, one texel per grid vertex */
  tHeight: { value: THREE.DataTexture };
  /** rg: normal xz, b: cavity, a: daylight left under trees and beside rocks */
  tGround: { value: THREE.DataTexture };
  /** path, heather, sand, cavity */
  tSplat: { value: THREE.DataTexture };
  /** Gaelic pitch: middle xz, sine and cosine of its yaw */
  uPitch: { value: THREE.Vector4 };
  /** half length, half width; zero where there is none */
  uPitchSize: { value: THREE.Vector2 };
  /** What the ground is made of close to, see grain.ts */
  tGrain?: { value: THREE.Texture | null };
  tGrainN?: { value: THREE.Texture | null };
  /** The sheepdog field: post x, z, then sin and cos of the way up it */
  uField: { value: THREE.Vector4 };
  /** Lazy beds: the middle of each patch, then sin and cos of the way its ridges run */
  uBeds: { value: THREE.Vector4[] };
  /** Manus Friel's field: middle and the way its gap faces. Then what the case has left on the ground: 1 while the clues lie in it, 1 while the keel's mark is on the strand. Then that mark, and the way out to sea */
  uFar: { value: THREE.Vector4[] };
}

export function makeLandTextures(island: Island): LandTextures {
  const h = island.heights, half = new Uint16Array(N * N * 2), g = new Uint8Array(N * N * 4);
  const toHalf = THREE.DataUtils.toHalfFloat, fromHalf = THREE.DataUtils.fromHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i;
    // a half float only holds steps of 12 cm on a hill, which lit up as a net over the grass: what it misses goes in a second one
    half[o * 2] = toHalf(h[o]); half[o * 2 + 1] = toHalf(h[o] - fromHalf(half[o * 2]));
    const nx = h[j * N + Math.max(0, i - 1)] - h[j * N + Math.min(N - 1, i + 1)];
    const nz = h[Math.max(0, j - 1) * N + i] - h[Math.min(N - 1, j + 1) * N + i];
    const l = 1 / Math.hypot(nx, 2 * CELL, nz);
    // small-scale hollows and crests, for painted light and dark
    const s = 4, a = h[Math.max(0, j - s) * N + i], b = h[Math.min(N - 1, j + s) * N + i];
    const c = h[j * N + Math.max(0, i - s)], d = h[j * N + Math.min(N - 1, i + s)];
    // rounded up or down by chance, so that the steps between one slope and the next never line up
    const c1 = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453, c2 = Math.sin(i * 39.346 + j * 11.135) * 24634.6345;
    g[o * 4] = clamp((nx * l * 0.5 + 0.5) * 255 + c1 - Math.floor(c1), 0, 255);
    g[o * 4 + 1] = clamp((nz * l * 0.5 + 0.5) * 255 + c2 - Math.floor(c2), 0, 255);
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
    uFar: { value: [new THREE.Vector4(9e3, 9e3, 0, 1), new THREE.Vector4(), new THREE.Vector4(9e3, 9e3, 0, 1), new THREE.Vector4(), new THREE.Vector4(9e3, 9e3, 1, 0)] },
    uBeds: { value: bedsUniform([]).map((v) => new THREE.Vector4(...v)) },
    uPitchSize: { value: P ? new THREE.Vector2(P.length / 2, P.width / 2) : new THREE.Vector2(0, 0) },
    tHeight: mk(half, N, THREE.RGFormat, THREE.HalfFloatType, false),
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

/**
 * Earth trodden bare where feet and hooves have to go: before every door, at the gaps in the walls, and along the short cuts from door to road.
 * It changes only what is drawn. The map that footsteps and planting are read from stays as it was. Call before the first frame.
 */
export function wearLand(tex: LandTextures, doors: readonly { x: number; z: number }[], gates: readonly { x: number; z: number }[]) {
  const t = tex.tSplat.value, was = t.image.data as Uint8Array, d = new Uint8Array(was), C = CELL * 2, mid = (M - 1) / 2;
  const at = (x: number, z: number) => { const i = Math.round(x / C + mid), j = Math.round(z / C + mid); return i < 0 || j < 0 || i >= M || j >= M ? 0 : was[(j * M + i) * 4] / 255; };
  const tread = (x: number, z: number, r: number, k: number) => {
    const ci = x / C + mid, cj = z / C + mid, n = r / C;
    for (let j = Math.max(0, Math.ceil(cj - n)); j <= Math.min(M - 1, cj + n); j++) for (let i = Math.max(0, Math.ceil(ci - n)); i <= Math.min(M - 1, ci + n); i++) {
      const q = Math.hypot(i - ci, j - cj) / n, o = (j * M + i) * 4;
      d[o] = Math.max(d[o], 255 * k * (1 - q * q));
    }
  };
  for (const g of gates) tread(g.x, g.z, 4.6, 0.74);
  for (const s of doors) {
    tread(s.x, s.z, 5.6, 0.94);
    let best = 45, tx = 0, tz = 0;
    for (let a = 0; a < 64; a++) for (let l = 3; l < best; l += 1.5) { const x = s.x + Math.cos(a * 0.0982) * l, z = s.z + Math.sin(a * 0.0982) * l; if (at(x, z) > 0.72) { best = l; tx = x; tz = z; break; } }
    if (best < 45) for (let l = 0; l <= best; l += 1.2) { const u = l / best, w = Math.sin(u * 3.14) * best * 0.07; tread(s.x + (tx - s.x) * u + ((tz - s.z) / best) * w, s.z + (tz - s.z) * u - ((tx - s.x) / best) * w, 3.3, 0.66); }
  }
  t.image = { data: d, width: M, height: M }; t.needsUpdate = true;
}

/** Lookups into the land textures. Texel centres sit on grid vertices. */
export const LANDTEX = /* glsl */ `
uniform sampler2D tHeight; uniform sampler2D tGround; uniform sampler2D tSplat; uniform vec4 uPitch; uniform vec2 uPitchSize; uniform vec4 uField; uniform vec4 uBeds[2]; uniform vec4 uFar[5];
/** Within Manus Friel's field: across and up it, from its middle */
vec2 skFar(vec2 xz) { vec2 d = xz - uFar[0].xy; return vec2(d.x * uFar[0].w - d.y * uFar[0].z, dot(d, uFar[0].zw)); }
/** on the Gaelic pitch: along, across (metres from the middle) and how far outside the lines */
float skField(vec2 xz) {
  vec2 d = xz - uField.xy, q = skFar(xz);
  // his is bitten as close, but for the corner he left for the corncrake
  float far = max(max(abs(q.x) - 11.0, abs(q.y) - 8.5) * 2.0, 2.0 * min(q.x - 4.6, q.y - 0.8));
  return min(far, max(abs(d.x * uField.z + d.y * uField.w - 34.0) - 40.0, abs(d.x * uField.w - d.y * uField.z) - 25.0));
}
vec3 skPitch(vec2 xz) { vec2 d = xz - uPitch.xy, q = vec2(d.x * uPitch.z + d.y * uPitch.w, d.x * uPitch.w - d.y * uPitch.z), e = abs(q) - uPitchSize; return vec3(q, max(e.x, e.y)); }
vec2 skTex(vec2 xz) { return (xz / ${CELL.toFixed(4)} + ${((N - 1) / 2).toFixed(1)} + 0.5) / ${N}.0; }
vec2 skTexM(vec2 xz) { return (xz / ${(CELL * 2).toFixed(4)} + ${((M - 1) / 2).toFixed(1)} + 0.5) / ${M}.0; }
float skHeight(vec2 xz) { vec2 h = texture2D(tHeight, skTex(xz)).rg; return h.r + h.g; }
vec3 skNormal(vec2 xz) { vec2 q = texture2D(tGround, skTex(xz)).rg * 2.0 - 1.0; return vec3(q.x, sqrt(max(0.02, 1.0 - dot(q, q))), q.y); }
`;

/** Where on its sheet a point of the ground is, how that runs from pixel to pixel, and, if the sheet hangs down a steep face, which way along (skOn.z is 1) */
const LIE = /* glsl */ `
vec2 skP, skPx, skPy; vec3 skOn = vec3(0.0);
// (on the flat, which is nearly everywhere, the card finds the run from pixel to pixel by itself, and sooner)
vec4 skFine(float f, vec2 o) { return skOn.z < 0.5 ? texture2D(tNoise, vW.xz * f + o) : textureGrad(tNoise, skP * f + o, skPx * f, skPy * f); }
vec4 skFineT(float f, vec2 o) { return skOn.z < 0.5 ? texture2D(tNoise, vW.zx * f + o) : textureGrad(tNoise, skP.yx * f + o, skPx.yx * f, skPy.yx * f); }
Bit skLie(vec2 m, vec2 a, vec2 b, float kind, float size, float pick) { Bit o = skGrain(m, a, b, kind, size, pick); if (skOn.z > 0.5) o.s = skOn.xy * o.s.x; return o; }
`;

/** The street of the village: earth beaten hard by feet, cart and hens in front of the houses, round their gables and between them. Drawn only, as above. */
export function yardLand(tex: LandTextures, q: { x: number; z: number; yaw: number }) {
  const t = tex.tSplat.value, d = new Uint8Array(t.image.data as Uint8Array), C = CELL * 2, mid = (M - 1) / 2, n = Math.ceil(26 / C), s = Math.sin(q.yaw), c = Math.cos(q.yaw), nA = new Noise(mulberry(3307));
  const ci = Math.round(q.x / C + mid), cj = Math.round(q.z / C + mid);
  // [middle, half its length, half its width]: before Nora's, between hers and Delia's, along the blue house, and round the backs
  const worn = [[0, 5.2, 9.5, 5.0], [6.2, 0.4, 4.6, 6.0], [12, -3.4, 7.0, 3.8], [-9.0, 0.6, 7.5, 3.6], [-6.4, -4, 2.6, 6.5]] as const;
  for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
    const x = (i - mid) * C, z = (j - mid) * C, dx = x - q.x, dz = z - q.z, a = dx * c - dz * s, f = dx * s + dz * c, o = (j * M + i) * 4; let k = 0;
    for (const [x0, z0, rx, rz] of worn) k = Math.max(k, smooth(1.25, 0.55, Math.hypot((a - x0) / rx, (f - z0) / rz) + 0.22 * nA.at(x * 0.16, z * 0.16)));
    d[o] = Math.max(d[o], 255 * 0.90 * k); d[o + 1] *= 1 - k;
  }
  t.image = { data: d, width: M, height: M }; t.needsUpdate = true; tex.uFar.value[4].set(q.x, q.z, 21, 1);
}
/** Metres up where the green fields of the island give way to bog, from the first of it to nothing else */
const BOG = [19, 31] as const;
/**
 * The island's moor: black peat where the sods have been cut or the wind has got in under them, and less heather where it is wet.
 * Like the trodden ground, it is only drawn: the lie of the land and the maps that others read stay as they were. Call before the first frame.
 */
export function peatLand(tex: LandTextures, island: Island, home: { x: number; z: number } | null, keep: readonly { x: number; z: number; r: number }[], cuts: readonly { x: number; z: number; yaw: number }[]) {
  const t = tex.tSplat.value, d = new Uint8Array(t.image.data as Uint8Array), C = CELL * 2, mid = (M - 1) / 2, nA = new Noise(mulberry(7741)), nB = new Noise(mulberry(1193)), black: { x: number; z: number }[] = [];
  for (let j = 2; j < M - 2; j++) for (let i = 2; i < M - 2; i++) {
    const x = (i - mid) * C, z = (j - mid) * C, o = (j * M + i) * 4, h = island.heights[j * 2 * N + i * 2]; if (h < BOG[0] || h > 92) continue;
    const on = smooth(BOG[0], BOG[1], h) * smooth(92, 74, h) * (home ? smooth(26, 44, Math.hypot(x - home.x, z - home.z)) : 1), wet = smooth(-0.10, 0.16, nA.fbm(x * 0.0105 + 21, z * 0.0105 + 4, 2));
    d[o + 1] *= 1 - 0.62 * on * wet;
    let k = on * wet * smooth(0.13, 0.05, Math.abs(nB.fbm(x * 0.024 + 3, z * 0.024 + 17, 2) + 0.12 * nA.at(x * 0.11, z * 0.11))) * smooth(46, 6, d[o]) * smooth(0.16, 0.08, island.slopeAt(x, z)); if (k <= 0.02) continue;
    // never within a stride of the road, however thin the road is on the map
    for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2]] as const) k *= smooth(90, 20, d[(clamp(j + b, 0, M - 1) * M + clamp(i + a, 0, M - 1)) * 4]);
    if (k > 0) k *= smooth(5, 11, island.pitchAt(x, z)) * smooth(4, 10, island.fieldAt(x, z)) * smooth(5, 10, island.loughAt(x, z)) * smooth(4, 10, island.caveAt(x, z));
    for (const q of keep) { if (k <= 0) break; k *= smooth(q.r, q.r + 6, Math.hypot(q.x - x, q.z - z)); }
    d[o + 2] = Math.max(d[o + 2], 255 * clamp(k, 0, 1)); if (k > 0.8) black.push({ x, z });
  }
  // the floor of a cutting, where the sods are spread
  for (const q of cuts) {
    const s = Math.sin(q.yaw), c = Math.cos(q.yaw), n = Math.ceil(8 / C), ci = Math.round(q.x / C + mid), cj = Math.round(q.z / C + mid);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const x = (i - mid) * C - q.x, z = (j - mid) * C - q.z, a = x * c - z * s, f = x * s + z * c, o = (j * M + i) * 4;
      if (island.heightAt(q.x + x, q.z + z) < 9.5) continue;
      d[o + 2] = Math.max(d[o + 2], 255 * smooth(1.15, 0.6, Math.hypot(a / 6.2, (f - 0.6) / 5.0)) * smooth(110, 60, d[o]));
    }
  }
  t.image = { data: d, width: M, height: M }; t.needsUpdate = true; tex.uFar.value[3].set(BOG[0], BOG[1], home ? home.x : 9e3, home ? home.z : 9e3);
  return black;
}

/** Painted colours of turf and heather, shared by the ground and everything that grows on it. */
export const TURF = /* glsl */ `
${BEDS_GLSL}/** Rushes: dark tufts that stand together where a field is damp */
float skRush(vec2 xz) { return smoothstep(0.50, 0.60, texture2D(tNoise, xz * 0.021 + 0.3).r) * smoothstep(0.53, 0.62, texture2D(tNoise, xz * 0.19).r * 0.5 + texture2D(tNoise, vec2(xz.x * 0.052 - xz.y * 0.071, xz.x * 0.071 + xz.y * 0.052)).r * 0.5); }
/** The noise drawn out down the slope. Laid along four set directions and blended: turned with the ground itself, far from the middle of the map, it shears at every cell of the terrain and shows them as a net. */
vec4 skComb(vec2 p, vec2 gx, vec2 gy, vec2 down, vec2 k) {
  float a = atan(down.y, down.x) / 0.7853982, i = floor(a), f = smoothstep(0.2, 0.8, a - i);
  vec4 r = vec4(0.0);
  for (int n = 0; n < 2; n++) {
    float w = n == 0 ? 1.0 - f : f, t = mod(i + float(n), 4.0) * 0.7853982; if (w < 0.004) continue;
    vec2 d = vec2(cos(t), sin(t)), e = vec2(-d.y, d.x);
    r += w * textureGrad(tNoise, vec2(dot(p, e), dot(p, d)) * k + t * 0.37, vec2(dot(gx, e), dot(gx, d)) * k, vec2(dot(gy, e), dot(gy, d)) * k);
  }
  return r;
}
/** How much of the ground is bog: all the high ground of the mainland, and the island's own moor */
float skBog(vec2 xz, float y) {
  if (uFar[1].z > 0.5) return smoothstep(30.0, 62.0, y);
  if (uFar[3].y < 1.0 || y < uFar[3].x) return 0.0; // round the houses, on the sheep's field and by the pitch it has been drained and kept green
  return smoothstep(uFar[3].x, uFar[3].y, y) * smoothstep(26.0, 44.0, distance(xz, uFar[3].zw)) * smoothstep(3.0, 12.0, skField(xz)) * smoothstep(4.0, 16.0, skPitch(xz).z);
}
vec3 skTurf(vec2 xz, float heath, float y) {
  float a = texture2D(tNoise, xz * 0.0041).r;
  vec2 q = vec2(xz.x * 0.82 + xz.y * 0.57, xz.y * 0.82 - xz.x * 0.57);
  float b = texture2D(tNoise, q * vec2(0.024, 0.014) + a * 0.07).b;
  float c = texture2D(tNoise, xz * 0.047).r;
  float tone = a * 0.75 + b * 0.38 + c * 0.16 - 0.14;
  // near to, colours meet along painted edges; with distance they melt into one sward
  float w = smoothstep(25.0, 110.0, distance(xz, cameraPosition.xz)) * 0.13;
  vec3 g = mix(vec3(0.062, 0.098, 0.028), vec3(0.122, 0.168, 0.044), smoothstep(0.34 - w * 1.8, 0.40 + w * 0.4, tone));
  g = mix(g, vec3(0.205, 0.235, 0.070), smoothstep(0.50 - w, 0.56 + w * 1.3, tone));
  g = mix(g, vec3(0.340, 0.305, 0.130), smoothstep(0.66 - w * 0.4, 0.73 + w * 2.0, tone));
  // underfoot no sward is one green: moss and clover in the damp, thin olive turf on the dry crowns
  float d = smoothstep(0.36, 0.62, c + (b - 0.5) * 0.30);
  g *= mix(vec3(1.0), mix(vec3(0.84, 0.88, 1.04), vec3(1.13, 1.01, 0.96), d), 1.0 - w * 5.4);
  vec3 h = mix(vec3(0.112, 0.104, 0.052), vec3(0.176, 0.114, 0.118), smoothstep(0.33, 0.47, tone));
  h = mix(h, mix(vec3(0.168, 0.118, 0.092), vec3(0.250, 0.130, 0.180), smoothstep(0.02, 0.125, w)), smoothstep(0.46, 0.60, tone)); // the pink is in the flowers: from far off a hillside of it, and underfoot brown litter with sprigs standing in it
  h = mix(h, vec3(0.210, 0.200, 0.060), smoothstep(0.64, 0.74, tone));
  float k = smoothstep(0.38 - w, 0.62 + w, heath + (b - 0.5) * 0.35);
  vec3 r = mix(g, h, k);
  // bog is purple moor grass and deer grass: straw and fox-brown over a little green, paler the longer it has stood
  float bog = skBog(xz, y);
  if (bog > 0.0) {
    bog *= 1.0 - 0.55 * k; vec3 straw = mix(vec3(0.150, 0.138, 0.058), vec3(0.320, 0.262, 0.130), smoothstep(0.34, 0.62, tone + (c - 0.5) * 0.5)); straw = mix(straw, vec3(0.235, 0.140, 0.062), 0.55 * smoothstep(0.52, 0.66, b));
    r = mix(r, straw, bog * (0.50 + 0.30 * d));
  }
  return mix(r, vec3(0.30, 0.27, 0.16), smoothstep(85.0, 135.0, y) * 0.6);
}
`;

/** The hills from 30 metres off and more, for the ground and what is built out of it. */
export const HILL = /* glsl */ `
/** What the side of a hill is made of, seen from the next one: green where water gathers and pale on the ribs, with bracken, rushes and worn lines on it, each with its own edge */
vec3 skHill(vec3 turf, vec3 p, vec3 wn, vec2 dn, vec4 spl, float tus, float fd, float eye) {
  // the broad lie of it, from a map too coarse to show a hump: over 0.5 on a rib, under it in a hollow
  vec4 wide = textureLod(tGround, skTex(p.xz), 3.6); float rib = clamp(0.5 + (wide.b - 0.5) * 2.4, 0.0, 1.0), slope = 1.0 - wn.y;
  float open1 = fd * smoothstep(0.55, 0.25, spl.r) * smoothstep(4.0, 9.0, p.y) * smoothstep(2.0, 9.0, skPitch(p.xz).z) * smoothstep(1.0, 8.0, skField(p.xz));
  if (open1 <= 0.0) return turf;
  float g = dot(turf, vec3(0.35, 0.5, 0.15)), n1 = texture2D(tNoise, p.xz * 0.0125 + 0.7).r, n2 = texture2D(tNoise, p.xz * 0.055 + 0.21).r, px = max(length(dFdx(p.xz)), length(dFdy(p.xz)));
  float lush = smoothstep(0.62, 0.30, rib + (n1 - 0.5) * 0.7 + 0.9 * slope);
  vec3 sward = mix(vec3(0.235, 0.208, 0.092), vec3(0.108, 0.142, 0.042), lush) * (0.62 + 2.4 * g);
  turf = mix(turf, sward, open1 * 0.84 * (1.0 - 0.75 * smoothstep(0.35, 0.65, spl.g)));
  // bracken stands on the dry slopes, rushes in the wet: thickets with an edge, lit on the side of the sun and dark on the other
  float at = n1 * 0.74 + n2 * 0.26, frond = texture2D(tNoise, p.xz * 0.42).a, soft = 0.012 + px * 0.022;
  float dry = 0.605 - 0.10 * smoothstep(0.03, 0.12, slope) * smoothstep(0.34, 0.20, slope) + 0.18 * (0.5 - rib) + 0.16 * smoothstep(62.0, 88.0, p.y), damp = 0.405 - 0.20 * (rib - 0.42) - 0.16 * smoothstep(0.03, 0.10, slope);
  float fern = smoothstep(dry - soft, dry + soft, at + (frond - 0.5) * 0.05), reed = smoothstep(damp + soft, damp - soft, at + (frond - 0.5) * 0.05);
  if (fern + reed > 0.0) {
    vec2 to = aSunDir.xz / max(length(aSunDir.xz), 0.05) * 2.6;
    float a2 = texture2D(tNoise, (p.xz + to) * 0.0125 + 0.7).r * 0.74 + texture2D(tNoise, (p.xz + to) * 0.055 + 0.21).r * 0.26, lit = clamp((at - a2) * 20.0, -1.0, 1.0);
#ifdef LOW
    float rust = 0.35 * frond;
#else
    float rust = smoothstep(0.50, 0.72, texture2D(tNoise, p.xz * 0.013 + 0.4).r + (frond - 0.5) * 0.4);
#endif
    vec3 bk = mix(vec3(0.074, 0.098, 0.026), vec3(0.150, 0.118, 0.044), rust) * (0.66 + 0.7 * frond) * (1.0 + 0.42 * lit);
    vec3 rs = vec3(0.066, 0.088, 0.036) * (0.70 + 0.6 * frond) * (1.0 - 0.30 * lit);
    turf = mix(turf, bk, open1 * fern * 0.74); turf = mix(turf, rs, open1 * reed * 0.50);
  }
#ifndef LOW
  // the ridges of old potato ground, straight down the hill, a plot here and a plot there; the plots keep to a rough grid as the fields did
  if (eye < 420.0 && slope > 0.012 && slope < 0.12 && p.y < 78.0) {
    vec2 q = vec2(p.x * 0.94 + p.z * 0.34, p.z * 0.94 - p.x * 0.34) / vec2(58.0, 74.0), id = floor(q), f = (fract(q) - 0.5) * vec2(58.0, 74.0), h2 = fract(sin(vec2(dot(id, vec2(27.1, 61.7)), dot(id, vec2(69.5, 18.3)))) * 4375.54);
    if (h2.x < 0.44) {
      vec2 mid = (id + 0.5) * vec2(58.0, 74.0); mid = vec2(mid.x * 0.94 - mid.y * 0.34, mid.y * 0.94 + mid.x * 0.34); vec2 fall = textureLod(tGround, skTex(mid), 4.0).rg - 0.5; float fl = length(fall);
      vec2 half1 = vec2(13.0 + 12.0 * h2.y, 20.0 + 13.0 * fract(h2.x * 7.7)), inn = half1 - abs(f); fall = fl > 0.01 ? fall / fl : vec2(1.0, 0.0);
      float in1 = smoothstep(0.0, 2.0, min(inn.x, inn.y) + (n2 - 0.5) * 14.0) * smoothstep(0.012, 0.03, fl), w = dot(p.xz, vec2(-fall.y, fall.x)) / 2.7 + (n2 - 0.5) * 0.5, wave = cos(w * 6.2832);
      turf *= 1.0 + open1 * in1 * smoothstep(0.62, 0.22, px / 2.7) * (0.30 * wave + 0.05 + 0.16 * sin(w * 6.2832) * sign(dot(vec2(-fall.y, fall.x), aSunDir.xz))) * (1.0 - 0.8 * fern);
    }
  }
  // where sheep go round the hill, one behind another: a pale worn line that keeps its height, not many of them, and none for long
  if (slope > 0.02 && slope < 0.20) {
    float tw = p.y / 6.5 + (n1 - 0.5) * 1.6 + (n2 - 0.5) * 0.25, off = abs(fract(tw) - 0.5) / max(fwidth(tw), 1e-4), here = smoothstep(0.50, 0.58, texture2D(tNoise, p.xz * 0.0092 + floor(tw) * 0.37).r);
    turf = mix(turf, vec3(0.250, 0.212, 0.126), open1 * here * smoothstep(1.25, 0.45, off) * min(1.0, 0.55 / max(px, 0.05)) * 0.55 * (1.0 - 0.6 * fern));
  }
#endif
  // and it is shaded by its own shape: hollows see less of the sky
  return turf * mix(1.0, 0.76 + 0.44 * rib, open1);
}
`;

/** Bare rock with painted strata. */
export const ROCK = /* glsl */ `
float skLichen = 1.0; // none grows where the sun never comes; whoever knows sets it first
float skLee = 0.0; // how sheltered the shore is: 1 among sand, 0 on the open cliffs
// beside her no parting is ruled: it is broken out and worn, by a hand's breadth here and a thumb's there
float skCrumb(vec3 p, vec3 n) {
  float k = smoothstep(26.0, 9.0, distance(p, cameraPosition)); if (k <= 0.0) return 0.0;
  vec2 q = n.y > 0.75 ? p.xz : abs(n.x) > abs(n.z) ? p.zy : p.xy;
  return k * ((texture2D(tNoise, q * 0.21 + 0.3).r - 0.5) * 0.42 + (texture2D(tNoise, q * 0.83).a - 0.5) * 0.10);
}
vec3 skRock(vec3 p, vec3 n) {
  float along = p.x * 0.8 - p.z * 0.6;
  float bed = p.y + p.x * 0.07 - p.z * 0.05;
  float wob = texture2D(tNoise, vec2(along * 0.006, bed * 0.012)).r;
  float s = texture2D(tNoise, vec2(along * 0.0045, bed * 0.036 + wob * 0.20)).b;
  float g0 = texture2D(tNoise, p.xz * 0.021 + p.y * 0.017).r;
  // the beds are laid out along one line across the island, but what is finer than them goes along the face itself, or it is drawn out into streaks where the face turns away from that line
  if (abs(n.x * 0.6 + n.z * 0.8) + (g0 - 0.5) * 1.1 * length(n.xz) < abs(n.x * 0.8 - n.z * 0.6)) along = p.x * 0.6 + p.z * 0.8 + 37.0;
  float f = texture2D(tNoise, vec2(along * 0.024, bed * 0.19 + wob * 0.6)).b;
  f = mix(0.5, f, smoothstep(1.2, 5.0, distance(p, cameraPosition))); // with her nose to it this is only a smear
  float cr = texture2D(tNoise, vec2(along * 0.05, bed * 0.018)).g;
  // beds of limestone, thick and thin, each its own grey; some weather back under the one above and some stand out as a ledge
  float by = bed / 1.9 + (s - 0.5) * 1.7 + (wob - 0.5) * 1.0 + skCrumb(p, n), id = floor(by), fb = by - id, aa = fwidth(by) + 1e-4;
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
  // no parting runs the length of a cliff: it closes up for a stretch, or the face has come away there and left one clean block
  float brk = texture2D(tNoise, vec2(along * 0.031 + h.x * 3.0, id * 0.37 + upper * 0.19)).r * 0.62 + texture2D(tNoise, vec2(along * 0.11 + h.y * 5.0, id * 0.23)).g * 0.38, keepB = smoothstep(0.40, 0.58, brk);
  float slab = smoothstep(0.52, 0.64, texture2D(tNoise, vec2(along * 0.019 + 0.4, p.y * 0.034)).r);
  keepB *= 1.0 - 0.80 * slab;
  c *= 1.0 - near * keepB * (0.66 * slot + 0.26 * under * step(0.35, h.x));
  c *= 1.0 + near * 0.32 * lip * step(h.x, 0.6) * keepB;
  c = mix(c, vec3(0.232, 0.220, 0.200) * (0.72 + 0.56 * f), 0.55 * slab * (1.0 - smoothstep(0.62, 0.88, n.y)));
  c *= 1.0 - jn * near * 0.55 * max(jw.x, jw.y);
  // level rock shows its worn top, not the edges of its beds
  float flatk = smoothstep(0.62, 0.88, n.y);
  float t1 = texture2D(tNoise, p.xz * 0.045).r * 0.55 + texture2D(tNoise, p.xz * 0.19).r * 0.30 + texture2D(tNoise, p.xz * 0.6).a * 0.15;
  vec3 worn = mix(vec3(0.105, 0.105, 0.115), vec3(0.215, 0.205, 0.190), smoothstep(0.26, 0.60, t1));
  worn = mix(worn, vec3(0.275, 0.260, 0.235), smoothstep(0.46, 0.80, t1));
  c = mix(c, worn, flatk);
  c *= mix(0.84, 1.0, max(smoothstep(0.97, 0.80, cr), flatk));
  { // grass, thrift and fern root on the ledges and hang from the cracks, in some reaches and not in others, never where the spray is salt
    float ck = texture2D(tNoise, vec2(along * 0.043 + 0.7, p.y * 0.050)).r, tuft = texture2D(tNoise, vec2(along * 0.55, p.y * 0.42)).a * 0.6 + texture2D(tNoise, vec2(along * 1.7, p.y * 1.1)).a * 0.4;
    // in an upright crack it roots where some earth has lodged, a tuft here and there and never the length of it, or the crack is a straight green line
    vec2 jr = smoothstep(0.5 - (0.02 + 0.16 * tuft) / jl * 2.6, vec2(0.5), jf) * smoothstep(0.25, 0.7, abs(vec2(n.x, n.z).yx));
    float lodged = smoothstep(0.52, 0.68, texture2D(tNoise, vec2(along * 0.09 + h.z, p.y * 0.21)).r + (tuft - 0.5) * 0.45);
    vec2 fq = abs(n.x) > abs(n.z) ? p.zy : p.xy; float sprig = texture2D(tNoise, fq * 0.47 + 0.2).r * 0.5 + texture2D(tNoise, fq * 1.55).a * 0.5 - 0.5;
    float ledge = max(smoothstep(0.34, 0.02, dp + (tuft - 0.5) * 0.30 + sprig * 1.1) * near * keepB * smoothstep(-0.10, 0.08, sprig + (ck - 0.5) * 0.5), max(jr.x, jr.y) * jn * 0.8 * lodged);
    float leaf = smoothstep(0.50, 0.66, ck + (tuft - 0.5) * 0.5 + 0.20 * ledge - 0.06) * smoothstep(0.42, 0.60, tuft * 0.55 + ledge * 0.50) * smoothstep(9.0, 16.0, p.y) * (1.0 - flatk);
    c = mix(c, mix(vec3(0.040, 0.058, 0.022), vec3(0.120, 0.150, 0.048), tuft), 0.88 * leaf);
  }
  // grain, laid on whichever way the face looks
  vec2 fw = abs(n.x) > abs(n.z) ? vec2(p.z, p.y) : vec2(p.x, p.y);
  float g1 = mix(texture2D(tNoise, fw * 0.45).a, texture2D(tNoise, p.xz * 0.45).a, flatk), g2 = mix(texture2D(tNoise, fw * 1.9).a, texture2D(tNoise, p.xz * 1.9).a, flatk);
  // close underfoot the tile of split rock has grain enough: noise on top of it only makes speckle
  float calm = flatk * (1.0 - smoothstep(0.010, 0.040, length(fwidth(p.xz))));
  c *= mix(0.74 + 0.52 * smoothstep(0.30, 0.70, g1 * 0.55 + g2 * 0.45), 0.96, calm * 0.80);
  float lich = texture2D(tNoise, p.xz * 0.031 + p.y * 0.02).r * 0.45 + texture2D(tNoise, vec2(along, p.y) * 0.013).r * 0.40 + g1 * 0.15;
  // the shore's own bands: black, then orange lichen, then bare stone
  float up = p.y + (wob - 0.5) * 5.0;
  // lichen grows in crusts: rounds and specks that crowd together where it does well, and keep out of the partings
  float g3 = mix(texture2D(tNoise, fw * 4.3).a, texture2D(tNoise, p.xz * 4.3).a, flatk), crust = (g1 - 0.5) * 0.55 + (g2 - 0.5) * 0.62 + (g3 - 0.5) * 0.50 * near + (bt - 0.5) * 0.10 * jn - 0.10 * slot * near; crust *= 1.0 - 0.60 * calm;
  float o1 = smoothstep(0.50, 0.74, lich + crust) * smoothstep(1.0, 4.0, up + crust * 5.0) * smoothstep(17.0, 5.0, up + crust * 9.0) * skLichen;
  c = mix(c, mix(vec3(0.42, 0.25, 0.075), vec3(0.54, 0.36, 0.10), g2) * (0.72 + 0.5 * g1), o1 * 0.62);
  c = mix(c, vec3(0.36, 0.365, 0.325), smoothstep(0.56, 0.82, lich + crust * 0.8) * smoothstep(9.0, 20.0, up) * 0.42);
  if (p.y < 9.0) { // the tide's own marks have no straight edge: black runs up the wet cracks and hangs back on the dry ribs, then barnacles, then weed
    float lift = (cr - 0.5) * 4.2 + (texture2D(tNoise, vec2(along * 0.115, p.y * 0.030)).g - 0.5) * 3.4 + (g1 - 0.5) * 1.5 + (g2 - 0.5) * 0.9, wetb = p.y + (wob - 0.5) * 3.0 + lift;
    float blk = smoothstep(3.9 - 1.3 * skLee, 0.9 - 0.5 * skLee, wetb) * (1.0 - 0.18 * skLee); // the spray doesn't reach so high in from open water
    c = mix(c, vec3(0.024, 0.028, 0.027) * (0.75 + 0.6 * g2) + c * 0.10, blk * 0.94);
    c = mix(c, vec3(0.300, 0.290, 0.255) * (0.6 + 0.7 * g3), 0.55 * smoothstep(0.50, 0.66, g3 * 0.45 + g2 * 0.55) * smoothstep(1.9, 1.2, p.y + lift * 0.25) * smoothstep(0.2, 0.7, p.y + lift * 0.2));
    c = mix(c, mix(vec3(0.030, 0.026, 0.008), vec3(0.120, 0.086, 0.022), g2), 0.80 * smoothstep(0.95, 0.35, p.y + lift * 0.16));
  }
  return c;
}
`;

/** Slieve League's own rock: thin beds of quartzite, grey, white and ochre, stained with iron, with grass and scree in the clefts. */
export const QUARTZ = /* glsl */ `
/** How much of the wide look a face has: the head at Maghera is a tenth the height of Slieve League, and takes it on from much nearer, drawn smaller */
bool skHead(vec3 p) { return p.x > -330.0 && p.x < -200.0 && p.z < -430.0; }
#ifdef LOW
#define SK_HEAD_FAR 18.0
#else
#define SK_HEAD_FAR 44.0
#endif
float skIndoors = 0.0; // the walls of the caves keep their near look
float skWide(vec3 p, float eye) { return skHead(p) ? (1.0 - skIndoors) * smoothstep(8.0, SK_HEAD_FAR, eye) : smoothstep(90.0, 240.0, eye); }
float skRib = 0.5; // under 0.5 down in a cleft, over it out on a buttress; whoever knows sets it first
/** The cliff as it is from out at sea: what is hundreds of metres long comes first, then what is tens */
vec3 skFaceFar(vec3 p, float along) {
  float sway = texture2D(tNoise, vec2(along * 0.0010, p.y * 0.0016) + 0.4).r - 0.5;
  // thick beds, all tipped the same way, with a thinner grain in them
  float bed = p.y * 0.94 + along * 0.34 + sway * 46.0, d1 = texture2D(tNoise, vec2(bed * 0.0038, along * 0.00035)).r, d2 = texture2D(tNoise, vec2(bed * 0.0125 + 0.3, along * 0.0011)).r, d3 = texture2D(tNoise, vec2(bed * 0.040 + 0.7, along * 0.0045)).r;
  // what rain has drawn down the face
  float slip = along + (skRib - 0.5) * 14.0, s1 = texture2D(tNoise, vec2(slip * 0.0070, p.y * 0.0009 + 0.2)).r, s2 = texture2D(tNoise, vec2(slip * 0.026, p.y * 0.0026 + 0.6)).r;
  float iron = texture2D(tNoise, vec2(along * 0.0016 + 0.15, bed * 0.0022 + 0.5)).r * 0.72 + s1 * 0.28;
  vec3 c = mix(vec3(0.098, 0.094, 0.094), vec3(0.228, 0.210, 0.186), smoothstep(0.38, 0.60, d1 * 0.58 + d2 * 0.30 + d3 * 0.12));
  // washes of ochre going over to rust, a whole bay at a time
  c = mix(c, c * mix(vec3(1.40, 1.02, 0.56), vec3(1.36, 0.76, 0.45), smoothstep(0.44, 0.58, d1 * 0.4 + s1 * 0.6)), smoothstep(0.38, 0.55, iron) * 0.92);
  // pale streaks below whatever sheds them, and dark ones where it is always wet: each begins at one ledge and is lost at another, for streaks from top to bottom over beds from end to end make a tartan
  float here = smoothstep(0.44, 0.60, texture2D(tNoise, vec2(along * 0.0049 + 0.31, p.y * 0.0058 + sway * 0.6)).r);
  c = mix(c, vec3(0.305, 0.285, 0.250), 0.42 * here * smoothstep(0.56, 0.70, s2 * 0.62 + s1 * 0.38));
  c *= 1.0 - 0.24 * (0.25 + 0.75 * here) * smoothstep(0.46, 0.32, s2 * 0.7 + s1 * 0.3);
  c *= 1.0 + 0.62 * (d3 - 0.5) + 0.50 * (d2 - 0.5);
  // where one bed stops and the next stands back: a lit edge with a dark line under it, that runs a hundred metres and gives out. Three thicknesses, for the eye to measure the height by
  for (int k = 0; k < 2; k++) {
    float sz = k == 0 ? 17.0 : 5.6, q = (bed + (s2 - 0.5) * 7.0 + (d2 - 0.5) * sz) / sz, id = floor(q), f = q - id, aw = fwidth(q);
    float on = smoothstep(0.45, 0.58, textureLod(tNoise, vec2(along * (k == 0 ? 0.0058 : 0.013) + id * 0.37, id * 0.19), 0.0).r) * smoothstep(0.45, 0.12, aw);
    c *= 1.0 - on * (k == 0 ? 0.50 : 0.34) * smoothstep(0.72 - aw, 0.97, f) + on * 0.24 * smoothstep(0.30, 0.0, f);
  }
  // clefts lie in their own shadow; toward the foot of one what has come down it spreads out in a fan
  float deep = smoothstep(0.50, 0.20, skRib), fan = smoothstep(0.50, 0.30, skRib + (s2 - 0.5) * 0.20) * smoothstep(120.0, 45.0, p.y + (s1 - 0.5) * 60.0) * smoothstep(12.0, 24.0, p.y);
  c = mix(c, vec3(0.225, 0.205, 0.180), fan * 0.70);
  return c * (1.0 - 0.60 * deep * (1.0 - fan * 0.75)) * (1.0 + 0.32 * smoothstep(0.54, 0.80, skRib));
}
vec3 skQuartz(vec3 p, vec3 n) {
  if (n.y > 0.965 && p.y > 34.0) return vec3(0.180, 0.172, 0.160); // as level as this it is all under grass or tar, and need not be worked out
  float along = p.x * 0.5 + p.z * 0.86, eye = distance(p, cameraPosition), wideK = skWide(p, eye);
  vec3 afar = vec3(0.0); if (wideK > 0.0) afar = skHead(p) ? skFaceFar(p * 4.5, along * 4.5) : skFaceFar(p, along);
  if (wideK >= 1.0) { // none of the small work below would show
    vec2 q = vec2(along + p.y * 0.10, p.y - along * 0.12) * vec2(0.058, 0.082) + 0.3; float f = texture2D(tNoise, q).r;
    vec3 c = afar * (1.0 + (f - texture2D(tNoise, q + vec2(0.028, 0.131)).r) * 0.24); float up = p.y + (f - 0.5) * 2.4;
    c = mix(c, vec3(0.205, 0.190, 0.165), skHead(p) ? 0.0 : 0.45 * smoothstep(14.0, 6.0, up));
    return mix(c, vec3(0.022, 0.026, 0.026), smoothstep(4.0, 1.4, up));
  }
  // a face that looks along that line has only one place on it, and every mark would be drawn out level from end to end: there the line across is used
  if (abs(n.x * 0.5 + n.z * 0.86) + (texture2D(tNoise, p.xz * 0.021 + p.y * 0.017).r - 0.5) * 0.7 * length(n.xz) > abs(n.x * 0.86 - n.z * 0.5)) along = p.x * 0.86 - p.z * 0.5 + 37.0;
  float w1 = texture2D(tNoise, vec2(along * 0.0021, p.y * 0.0040)).r, w2 = texture2D(tNoise, vec2(along * 0.011, p.y * 0.017)).r;
  // the face itself is broken stone: blocks and scars of every size, wider than they are tall, each lit along its upper edge and dark beneath
  vec2 q = vec2(along + p.y * 0.10, p.y - along * 0.12), lift = vec2(0.30, 1.0);
  float f1 = texture2D(tNoise, q * vec2(0.017, 0.024)).r, f2 = texture2D(tNoise, q * vec2(0.058, 0.082) + 0.3).r, f3 = texture2D(tNoise, q * vec2(0.23, 0.31) + 0.7).g;
  float r1 = f1 - texture2D(tNoise, (q + lift * 5.0) * vec2(0.017, 0.024)).r, r2 = f2 - texture2D(tNoise, (q + lift * 1.6) * vec2(0.058, 0.082) + 0.3).r, r3 = f3 - texture2D(tNoise, (q + lift * 0.6) * vec2(0.23, 0.31) + 0.7).g;
  // the beds are tipped and gently folded; bent any harder they turn to marble. Every scar has slipped them up or down a little, so no band runs clean
  float bed = p.y + p.z * 0.14 - p.x * 0.06 + (w1 - 0.5) * 19.0 + (w2 - 0.5) * 2.6 + (f1 - 0.5) * 6.0 + (f2 - 0.5) * 2.0;
  float b1 = texture2D(tNoise, vec2(bed * 0.0125, along * 0.0011)).r, b2 = texture2D(tNoise, vec2(bed * 0.041, along * 0.0045 + 0.3)).r, b3 = texture2D(tNoise, vec2(bed * 0.14, along * 0.021 + 0.6)).r;
  // rain and rockfall draw their own lines down the face, faintly
  float run = texture2D(tNoise, vec2(along * 0.034 + w2 * 0.25, p.y * 0.0060)).r, run2 = texture2D(tNoise, vec2(along * 0.11 + w2 * 0.5, p.y * 0.030)).r;
  float fine = smoothstep(420.0, 90.0, eye), rel = r1 * 1.05 + r2 * 0.95 + r3 * 0.85 * fine;
  float tone = b1 * 0.27 + b2 * 0.33 + b3 * 0.21 + f1 * 0.08 + f2 * 0.08 + f3 * 0.08 * fine + 0.04 * (1.0 - fine) - 0.025;
  vec3 c = mix(vec3(0.104, 0.100, 0.102), vec3(0.168, 0.157, 0.146), smoothstep(0.34, 0.47, tone));
  c = mix(c, vec3(0.246, 0.226, 0.198), smoothstep(0.45, 0.58, tone));
  // white quartzite in its own beds
  c = mix(c, vec3(0.430, 0.408, 0.368), smoothstep(0.55, 0.68, tone));
  // iron: whole bays and beds of the cliff are ochre or rust, others none at all; and a little green where copper and damp have got in
  float bay = texture2D(tNoise, vec2(along * 0.0052 + 0.2, bed * 0.0085)).r, iron = smoothstep(0.42, 0.60, bay * 0.60 + b2 * 0.26 + f2 * 0.14);
  c = mix(c, c * mix(vec3(1.34, 1.04, 0.62), vec3(1.26, 0.84, 0.56), smoothstep(0.42, 0.58, f2 * 0.5 + b1 * 0.5)), iron * 0.62);
  c = mix(c, c * vec3(0.80, 0.98, 0.74), 0.55 * (1.0 - iron) * smoothstep(0.50, 0.64, texture2D(tNoise, vec2(bed * 0.021 + 0.5, along * 0.006)).r));
  c *= clamp(1.0 + rel * 1.35, 0.42, 1.60);
  // joints and dark clefts
  float cl = smoothstep(0.40, 0.26, run) * 0.34 + smoothstep(0.38, 0.28, run2) * 0.20 * smoothstep(420.0, 120.0, eye);
  c *= 1.0 - cl;
  c *= 0.86 + 0.28 * texture2D(tNoise, vec2(along, p.y) * 0.21).a;
  { // ledges: a shelf every eight or ten metres that runs a while and gives out, grassed along the top, in shadow under the lip
    float sh = bed / 9.0 + (b1 - 0.5) * 2.0 + (f3 - 0.5) * 0.34 * fine, sf = fract(sh), sid = floor(sh), aw = fwidth(sh);
    float runs = smoothstep(0.47, 0.60, textureLod(tNoise, vec2(along * 0.024 + sid * 0.31, sid * 0.17), 1.0).r * 0.72 + f2 * 0.28) * smoothstep(0.5, 0.15, aw) * smoothstep(12.0, 26.0, p.y);
    float top = smoothstep(0.30 + 0.25 * f3, 0.06, sf), lipd = smoothstep(0.80, 0.98, sf);
    c *= 1.0 - 0.48 * runs * lipd;
    float hair = texture2D(tNoise, vec2(along * 0.45, p.y * 0.33)).a;
    c = mix(c, mix(vec3(0.052, 0.070, 0.026), vec3(0.142, 0.160, 0.056), hair * 0.6 + f3 * 0.4), 0.86 * runs * top);
  }
  c = mix(c, afar * (1.0 + rel * 0.35 * (1.0 - wideK) + r2 * 0.24 * wideK), wideK);
  float lies = smoothstep(0.40, 0.66, n.y) * (1.0 - wideK);
  if (lies > 0.01) { // where it lies back the beds are planed off: grey weathered backs of rock, split by frost, crusted with lichen, with moss and grit in the cracks
    float w3 = texture2D(tNoise, p.xz * 0.052).r, w4 = texture2D(tNoise, p.xz * 0.19 + 0.4).r, w5 = texture2D(tNoise, p.xz * 0.83).a, w6 = texture2D(tNoise, vec2(p.x * 0.31 + p.z * 0.12, p.z * 0.24 - p.x * 0.10) + 0.7).g;
    vec3 back = mix(vec3(0.118, 0.114, 0.112), vec3(0.236, 0.224, 0.206), smoothstep(0.34, 0.62, w3 * 0.40 + w4 * 0.38 + w5 * 0.22));
    back = mix(back, c, 0.22); // a memory of the bed it belongs to
    back = mix(back, vec3(0.330, 0.326, 0.290), 0.55 * smoothstep(0.56, 0.66, w4 * 0.55 + w5 * 0.45)); // pale crusts
    float split = smoothstep(0.045, 0.010, abs(w6 - 0.5)) * smoothstep(160.0, 40.0, eye);
    back *= 1.0 - 0.60 * split;
    back = mix(back, vec3(0.070, 0.084, 0.032), 0.75 * smoothstep(0.53, 0.63, w3 * 0.5 + w6 * 0.2 + w5 * 0.3));
    c = mix(c, back, lies * 0.92);
  }
  // black and weedy where the swell reaches, then a pale scoured band
  float up = p.y + (w2 - 0.5) * 6.0;
  c = mix(c, vec3(0.205, 0.190, 0.165), 0.45 * smoothstep(14.0, 6.0, up));
  return mix(c, vec3(0.022, 0.026, 0.026), smoothstep(4.0, 1.4, up));
}
`;

/** Where the middle of the road is: metres to its right (128 = on it, 16 to a metre) and how far off it is (32 to a metre), for the wheel tracks */
export function makeWay(island: Island): { tWay: { value: THREE.DataTexture } } {
  const d = new Uint8Array(N * N * 2).fill(255), R = 5;
  for (const { points: L } of island.sites.paths) for (let k = 0; k < L.length - 1; k++) {
    const a = L[k], b = L[k + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
    const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - R + SIZE / 2) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(a.x, b.x) + R + SIZE / 2) / CELL)), j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - R + SIZE / 2) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(a.z, b.z) + R + SIZE / 2) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -SIZE / 2 + i * CELL - a.x, z = -SIZE / 2 + j * CELL - a.z, t = clamp((x * ex + z * ez) / l2, 0, 1), far = Math.hypot(x - ex * t, z - ez * t), o = (j * N + i) * 2;
      if (far < R && far * 32 < d[o + 1]) { d[o] = clamp(Math.round(128 + (x * -ez + z * ex < 0 ? -far : far) * 16), 0, 255); d[o + 1] = Math.round(far * 32); }
    }
  }
  const t = new THREE.DataTexture(d as never, N, N, THREE.RGFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return { tWay: { value: t } };
}

/** `main` is for Slieve League and the country behind it: other rock, and grass that climbs higher up it. */
export function makeTerrainMaterial(tex: LandTextures, open = false, low = false, main: { tTar: { value: THREE.Texture } } | null = null, way: { tWay: { value: THREE.Texture } } | null = null): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  if (open) m.customProgramCacheKey = () => 'landopen';
  if (low) m.defines = { ...m.defines, LOW: 1 };
  if (main) { m.defines = { ...m.defines, MAIN: 1 }; m.customProgramCacheKey = () => 'landmain'; }
  if (way) { m.defines = { ...m.defines, WAY: 1 }; m.customProgramCacheKey = () => (open ? 'landopenway' : 'landway'); }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, tex, main, way, { uHearth: hearth });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;${low || main ? '' : '\nattribute vec3 aSkin; varying vec3 vSkin;'}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0); vW = position;' + (low || main ? '' : ' vSkin = aSkin;'));
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;${low || main ? '' : '\nvarying vec3 vSkin;'}\nuniform vec4 uHearth;\n${main ? 'uniform sampler2D tTar;\n' : ''}${way ? 'uniform sampler2D tWay;\n' : ''}${ATM}\n${LAND}\n${LANDTEX}\n${GRAIN}\n${RINGS}\n${SURF}\n${TURF}\n${HILL}\n${main ? QUARTZ.replace('skQuartz', 'skRock') : ROCK}\n${LIE}\n`)
      .replace('#include <color_fragment>', /* glsl */ `${open ? `
        { vec2 q = skCaveUW(vW.xz); if (q.x > -8.0 && q.x < 45.0 && abs(q.y) < 14.0 && vW.y > skCaveBed(q) && skHollow(vec3(q.x, vW.y, q.y)) < -0.17) discard; } // the sea cave` : ''}
        #ifdef MAIN
        if (skMagNear(vW) && (vW.x < -227.8 || vW.z < -596.0 || vW.y > skMagBed(vW.xz) + 0.6) && vW.y > skMagBed(vW.xz) + (vW.x < -227.8 && vW.z > -596.0 ? -0.4 : 0.10) && skMag(vW) < (vW.x > -229.6 && vW.y < skMagBed(vW.xz) + 0.35 ? -0.8 : -0.17)) discard; // the caves at Maghera
        #endif
        vec4 gnd = texture2D(tGround, skTex(vW.xz));
        vec4 spl = texture2D(tSplat, skTexM(vW.xz));
        vec2 nq = gnd.rg * 2.0 - 1.0;
        vec3 wn = vec3(nq.x, sqrt(max(0.02, 1.0 - dot(nq, nq))), nq.y);
        ${low || main ? '' : 'float skinK = length(vSkin); if (skinK > 0.001) wn = normalize(mix(wn, vSkin / skinK, skinK)); // the finer skin of the shore rocks knows its own lie: see ledges.ts'}
        // Everything lies on the ground as a sheet laid flat over it, and where it falls away steeply under the lens that sheet would be drawn out into streaks.
        // There it hangs down the face instead, along whichever of eight ways the face runs. The drawn face is asked, since the slopes laid over the hill are coarser than the hill.
        vec3 gx = dFdx(vW), gy = dFdy(vW), fn = cross(dFdx(vViewPosition), dFdy(vViewPosition)) * mat3(viewMatrix); fn /= max(length(fn), 1e-12); fn *= fn.y < 0.0 ? -1.0 : 1.0; // (measured from the eye, where a millimetre still counts)
        float eye = distance(vW, cameraPosition); skP = vW.xz; skPx = gx.xz; skPy = gy.xz;
        float lieY = -1.0; vec3 wr = wn; // how the rock lies, for what is laid on it: by the slopes too, unless the face says plainly otherwise
        if (eye < 75.0) {
          float stir = texture2D(tNoise, vW.xz * 0.37 + vW.y * vec2(0.29, 0.23)).a - 0.5;
          if (fn.y + stir * 0.10 < 0.71 * smoothstep(75.0, 45.0, eye)) {
            float way = floor(atan(fn.x, fn.z) * 1.2732395 + 0.5 + stir * 0.35) * 0.7853982; skOn = vec3(cos(way), -sin(way), 1.0);
            skP = vec2(dot(vW.xz, skOn.xy), vW.y); skPx = vec2(dot(gx.xz, skOn.xy), gx.y); skPy = vec2(dot(gy.xz, skOn.xy), gy.y);
          }
          vec2 fa = abs(fn.xz), wa = abs(wn.xz);
          // how squarely the face meets the way the slopes would lay it, against the best it could do: beside the lens it must fit well, farther off only the worst are turned, or every triangle would show
          float held = wn.y > 0.76 ? fn.y : wa.x > wa.y ? fa.x : fa.y, best = max(fn.y, max(fa.x, fa.y));
          if ((fn.y < 0.58 && wn.y > 0.72) || (fn.y > 0.90 && wn.y < 0.76) || (fn.y < 0.58 && (wa.x > wa.y ? fa.x < 0.22 * fa.y : fa.y < 0.22 * fa.x)) || held < best * (0.62 + stir * 0.10) * smoothstep(34.0, 16.0, eye)) { wr = fn; if (eye < 25.0 && fn.y >= best) lieY = 1.0; } // (and a face more level than anything else is laid from above)
        }
        float n1 = texture2D(tNoise, vW.xz * 0.017).r, n2 = (texture2D(tNoise, vW.xz * 0.061).r * 0.55 + texture2D(tNoise, vec2(vW.x * 0.81 + vW.z * 0.59, vW.z * 0.81 - vW.x * 0.59) * 0.041).r * 0.45 - 0.5) * 1.35 + 0.5;
        float gr = skFine(0.31, vec2(0.0)).a;
        vec3 gp = skPitch(vW.xz);
        float mown = smoothstep(4.6, 3.2, gp.z + (gr - 0.5) * 0.8);
        float cav = gnd.b * 0.6 + spl.a * 0.4;

        // the tiles: which of two layings shows here, and how the ground runs from one pixel to the next
        float lay = texture2D(tNoise, vW.xz * 0.075 + 0.4).r * 1.5 - 0.25;
        Bit bt = Bit(vec3(0.084, 0.096, 0.033), 0.55, vec2(0.0), 0.85, 0.65);
        if (eye < 130.0) bt = skLie(skP, skPx, skPy, 1.0, ${GRAIN_SIZE[1].toFixed(2)}, lay); // farther off a tile is one flat colour
        vec2 dent = bt.s * 0.8; vec3 dent3 = vec3(0.0); float sees = bt.o, gloss = 0.0; // the slope of what lies on the ground, how much sky it sees, how it shines

        vec3 rock = vec3(0.0), chipped = vec3(1.0);
        float steepR = smoothstep(0.80, 0.72, max(wr.y, lieY) + (gr - 0.5) * 0.08);
        Bit br = Bit(vec3(0.189), 0.416, vec2(0.0), 0.7, 1.0);
        // rock breaks through the turf along a ragged lip, with a shadow under the overhang
        float fr = (gr - 0.5) * 0.05 + (0.416 - bt.h) * 0.07 + (skFine(1.3, vec2(0.0)).a - 0.5) * 0.05 * smoothstep(90.0, 25.0, distance(vW, cameraPosition));
        // the slope is known only every stride and a half, so a small outcrop came out square: the place it is asked at is stirred about
        float wyR = wn.y;
        #ifndef MAIN
        if (wn.y < 0.95) { vec2 q0 = texture2D(tGround, skTex(vW.xz + (texture2D(tNoise, vW.xz * 0.052 + 0.37).rg - 0.5) * 6.0 + (gr - 0.5) * 0.9)).rg * 2.0 - 1.0; wyR = sqrt(max(0.02, 1.0 - dot(q0, q0))); }
        #endif
        float rv = max((0.75 - wyR - (n2 - 0.5) * 0.16 - (cav - 0.5) * 0.20) * 1.0 + fr, (min(smoothstep(88.0, 128.0, vW.y + (n1 - 0.5) * 60.0), smoothstep(0.26, 0.56, n2 + (cav - 0.5) * 1.4)) - 0.5) * 0.12 + fr);
        #ifndef MAIN
        // the slope laid over the hill is coarser than the hill: on a sheer face it has calm spots, which came out as sheets of turf stuck on the rock. There the face itself is asked
        // (asked of the heights themselves and not of the triangle, or every triangle's edge shows; and at a stirred place, so that no line of it runs true)
        float sheer = 0.0, lean = wn.y;
        if (wn.y < 0.95 && eye < 420.0) {
          vec2 at1 = vW.xz + (texture2D(tNoise, vW.xz * 0.13 + 0.21).rg - 0.5) * 1.5 + (gr - 0.5) * 0.30; const vec2 HX = vec2(0.80, 0.0);
          vec2 up2 = vec2(skHeight(at1 + HX) - skHeight(at1 - HX), skHeight(at1 + HX.yx) - skHeight(at1 - HX.yx)) / 1.6; lean = 1.0 / sqrt(1.0 + dot(up2, up2));
          ${low || main ? '' : 'if (skinK > 0.001) lean = mix(lean, min(lean + 0.16, wn.y), skinK) + skinK * (texture2D(tNoise, vW.xz * 0.21 + vW.y * 0.1).r - 0.5) * 0.34; // on a ledge sand can lie, down the front of it none'}
          sheer = smoothstep(0.65, 0.46, lean + (n2 - 0.5) * 0.24 + (gr - 0.5) * 0.10); rv = max(rv, mix(rv, 0.16 + (gr - 0.5) * 0.08, sheer));
        }
        // sand lies where sand would lie: it fills the hollows and is banked against the foot of a rock, but slides off a steep one and washes off a crest
        float bare1 = smoothstep(0.865, 0.815, lean + (n2 - 0.5) * 0.12 - (cav - 0.5) * 0.22 + (gr - 0.5) * 0.05) * smoothstep(-2.6, -0.6, vW.y);
        rv = max(rv, mix(rv, 0.16 + (gr - 0.5) * 0.06, bare1 * smoothstep(0.22, 0.45, spl.b + (gr - 0.5) * 0.2))); skLee = smoothstep(0.10, 0.45, spl.b);
        ${open ? `// the foot of the cliff each side of the cave is a wave-cut shelf, not a beach
        float shelf = smoothstep(40.0, 30.0, distance(vW.xz, aCaveAt.xy) + (n2 - 0.5) * 16.0) * smoothstep(9.0, 6.0, vW.y + (gr - 0.5) * 3.0); rv = max(rv, mix(rv, 0.16, shelf));` : ''}
        #endif
        #ifdef MAIN
        // grass hangs on as steep as it can root, in tongues down the ribs, and gives out toward the sea and in the wet clefts
        {
          float tg = texture2D(tNoise, vec2(dot(vW.xz, vec2(0.5, 0.86)) * 0.036, vW.y * 0.0065)).r, sc = texture2D(tNoise, vW.xz * 0.023).b;
          float hold = 0.610 + 0.17 * smoothstep(95.0, 12.0, vW.y) + (0.5 - tg) * 0.42 + (sc - 0.5) * 0.18 - (cav - 0.5) * 0.10 - 0.155 * smoothstep(-120.0, -20.0, vW.x); // the glen is greener than the cliffs
          // from far off it goes by the lie of whole buttresses, not of every ledge: green on the shoulders and the upper slopes, bare in the clefts
          float wideK = skWide(vW, eye), near0 = skHead(vW) ? 1.0 : 0.0;
          float wy = wn.y;
          if (wideK > 0.0) { vec2 bq = textureLod(tGround, skTex(vW.xz), 3.4 - 2.0 * near0).rg * 2.0 - 1.0; wy = mix(wy, sqrt(max(0.02, 1.0 - dot(bq, bq))), wideK * 0.85);
            // how the lie of it turns from one side to the other tells a cleft from a buttress
            #define LIE(o) (textureLod(tGround, skTex(vW.xz + o * (1.0 - 0.72 * near0)), 3.0 - 1.8 * near0).rg)
            #ifdef LOW
            if (near0 < 0.5)
            #endif
            {
            vec2 turn = LIE(vec2(17.0, 0.0)) - LIE(vec2(-17.0, 0.0)), turn2 = LIE(vec2(0.0, 17.0)) - LIE(vec2(0.0, -17.0));
            skRib = clamp(0.5 + turn.x + turn2.y, 0.0, 1.0); }
            hold = mix(hold, 0.665 + (0.5 - tg) * 0.16 + (0.5 - skRib) * 0.34 + 0.10 * smoothstep(95.0, 12.0, vW.y) + 0.50 * smoothstep(-225.0, -245.0, vW.x) * smoothstep(34.0, 14.0, vW.y + (tg - 0.5) * 30.0) - 0.13 * smoothstep(-120.0, -20.0, vW.x), wideK * 0.85); }
          hold += 0.17 * near0 * smoothstep(0.955, 0.86, wy); hold = mix(hold, min(hold, 0.93), near0);
          rv = (hold - wy) * 1.0 + fr;
          if (vW.x < -222.0 && vW.z < -505.0) rv += 0.8 * smoothstep(9.0, 5.0, vW.y) * smoothstep(0.95, 0.85, wn.y); // no grass where the tide scours the foot of it
        }
        #endif
        // the face of the rock, for the ground that is rock or near it: how it is chipped frays the lip a little more
        if ((rv > -0.26 || (vW.y > 56.0 && spl.r > 0.0)) && eye < 280.0 && (wn.y < 0.88 || (vW.y > 60.0 && n2 > 0.3))) { // laid on whichever way the face looks
          bool side = abs(wr.x) > abs(wr.z) + (gr - 0.5) * 0.25;
          vec2 rm = steepR > 0.5 ? (side ? vW.zy : vW.xy) : vW.xz, rx = steepR > 0.5 ? (side ? gx.zy : gx.xy) : gx.xz, ry = steepR > 0.5 ? (side ? gy.zy : gy.xy) : gy.xz;
          br = skGrain(rm, rx, ry, 2.0, ${GRAIN_SIZE[2].toFixed(2)}, lay);
          chipped *= mix(vec3(1.0), br.c / vec3(0.189, 0.186, 0.176), 0.85) * mix(0.7, 1.0, br.o);
          #ifndef LOW
          #ifdef MAIN
          float nigh = smoothstep(13.0, 5.0, eye), much = 0.78;
          #else
          float nigh = smoothstep(9.0, 3.5, eye), much = 0.40;
          #endif
          if (nigh > 0.0) { // and again at a quarter the size for whoever stands beside it
            Bit b9 = skGrain(rm * 1.13, rx, ry, 2.0, 1.25, 1.0);
            chipped *= mix(vec3(1.0), b9.c / vec3(0.189, 0.186, 0.176), much * nigh) * mix(1.0, b9.o, (much + 0.1) * nigh); br.s += b9.s * (much * 0.75) * nigh;
          }
          #endif
          rv += (br.h - 0.416) * 0.07;
          dent3 = steepR > 0.5 ? (side ? vec3(0.0, -br.s.y, -br.s.x) : vec3(-br.s.x, -br.s.y, 0.0)) : vec3(-br.s.x, 0.0, -br.s.y);
        }
        // seen from far off the lip frays: tongues of grass run down the clefts and thin out, stone shows through, and what grows on a steep place is poor and dull
        float afar = smoothstep(45.0, 160.0, eye), steepG = smoothstep(0.95, 0.80, wn.y);
        float tong = 0.5;
        if (afar > 0.0 && (steepG > 0.0 || rv > -0.1)) {
          vec2 dn = wn.xz / max(length(wn.xz), 0.02);
          tong = skComb(vW.xz, gx.xz, gy.xz, dn, vec2(0.060, 0.022)).g * 0.6 + texture2D(tNoise, vW.xz * 0.19 + vW.y * 0.05).g * 0.4;
          rv += (tong - 0.5) * ${main ? '(0.30 - 0.17 * smoothstep(90.0, 240.0, eye))' : '0.30'} * afar * steepG;
        }
        float soften = fwidth(rv) * 0.7 + 0.004 + 0.035 * afar, rk = smoothstep(-soften, soften, rv) * (1.0 - mown);
        // Turf, rock and sand each take a good deal of working out, and most ground is only one of them. So first how much of each
        // shows, and then only those that do. A pixel beside one that needs it works it out too, for the sake of its neighbour's slopes.
        float sea = vW.y - aTide, under = smoothstep(0.0, -0.8, vW.y);
        #ifdef MAIN
        #define PEATY 32.0
        #else
        #define PEATY 9.3
        #endif
        float sd = spl.b * (1.0 - rk * smoothstep(0.86, 0.74, wn.y)), peatK = 0.0;
        if (vW.y > PEATY) { peatK = smoothstep(0.32, 0.66, spl.b + (n2 - 0.5) * 0.44 + (gr - 0.5) * 0.52) * (1.0 - rk); sd = 0.0; } // up on the bog there is no sand, only peat
        { float dune = smoothstep(0.05, 0.22, sd) * smoothstep(0.80, 0.45, sd) * smoothstep(9.0, 6.0, vW.y); if (dune > 0.0) sd += dune * (0.20 + 1.5 * (0.50 - texture2D(tNoise, vW.xz * 0.115).r)); } // among the marram the wind has laid bare sand
        sd = smoothstep(0.38, 0.56, sd + (n2 - 0.5) * 0.35 - (bt.h - 0.5) * 0.30 * smoothstep(40.0, 10.0, eye));
        ${open ? 'sd *= 1.0 - shelf;' : ''}
        float pool = sd * smoothstep(-0.7, -1.3, vW.y) * smoothstep(0.42, 0.39, n2) * smoothstep(0.9, 0.97, wn.y) * step(aTide + 0.1, vW.y);
        ${main ? 'sd *= smoothstep(-262.0, -244.0, vW.x); // the sea under the cliffs leaves none there' : ''}
        #ifndef MAIN
        sd *= 1.0 - bare1;
        #else
        { vec3 fc = cross(dFdx(vW), dFdy(vW)); sd *= mix(1.0, smoothstep(0.50, 0.72, abs(fc.y) / max(length(fc), 1e-9)), smoothstep(-1.5, 0.4, vW.y) * max(rk, smoothstep(0.74, 0.58, wn.y + (gr - 0.5) * 0.2))); } // none clings to a sheer face
        #endif
        #define TOUCHED(w) ((w) + abs(dFdx(w)) + abs(dFdy(w)) > 0.0)
        float grassy = (1.0 - rk) * (1.0 - sd), stony1 = max(rk * (1.0 - sd), step(56.0, vW.y) * step(0.10, spl.r + (n2 - 0.5) * 0.36));
        #ifdef MAIN
        { vec2 rd0 = texture2D(tTar, skTex(vW.xz)).ga; grassy = max(grassy, step(min(rd0.x, rd0.y), 0.46)); } // the verges of the road and the banks of the burn are drawn with it
        #endif
        if (uFar[1].x > 0.5) grassy = 1.0;
        vec3 turf = vec3(0.0);
        if (TOUCHED(grassy)) {
          turf = skTurf(vW.xz, spl.g, vW.y);
          {
            // far off: tussocks combed downhill, sheep tracks along the slope, and the lie of the land
            float fd = smoothstep(30.0, 90.0, distance(vW, cameraPosition));
            vec2 dn = wn.xz / max(length(wn.xz), 0.02);
            if (fd > 0.0${main ? ' || vW.y > 48.0' : ''}) {
            float comb = skComb(vW.xz, gx.xz, gy.xz, dn, vec2(0.115, 0.030)).b, tus = texture2D(tNoise, vW.xz * 0.15).g;
          #ifdef LOW
            const float track = 0.0;
          #else
  // the tracks wander, and keep to a stretch of the hill here and there: even lines all over it look like a net from far off
            float stray = texture2D(tNoise, vW.xz * 0.0130).r - 0.5, ty = vW.y * 0.16 + stray * 0.9;
            float track = texture2D(tNoise, vec2(ty, dot(vW.xz, vec2(0.7, 0.7)) * 0.009)).b * smoothstep(0.985, 0.93, wn.y) * smoothstep(0.70, 0.86, wn.y) * smoothstep(0.47, 0.60, texture2D(tNoise, vW.xz * 0.0061 + 0.31).g + 0.5 * stray) * smoothstep(0.20, 0.05, fwidth(ty));
          #endif
            turf *= 1.0 + fd * (0.42 * (comb - 0.5) + 0.40 * (tus - 0.5) - 0.20 * smoothstep(0.52, 0.66, track));
            turf = skHill(turf, vW, wn, dn, spl, tus, fd, eye);
          #ifdef MAIN
            float mount = smoothstep(48.0, 90.0, vW.y) * smoothstep(9.0, 34.0, eye);
            if (mount > 0.0) {
              float steep = 1.0 - wn.y, run = texture2D(tNoise, vW.xz * 0.0085 + 0.13).g, wet1 = smoothstep(0.62, 0.36, cav + (run - 0.5) * 0.5) * smoothstep(0.30, 0.12, steep), tuss = skFine(0.36, vec2(0.0)).r;
            #ifndef LOW
              // little steps in the hill, a stride apart, where the ground has crept and sheep have gone along it; they fork and die out
              float ry = vW.y * 1.05 + (texture2D(tNoise, vW.xz * 0.028).r - 0.5) * 1.7, wr = fwidth(ry), tread = abs(fract(ry) - 0.5) * 2.0;
              float steps = smoothstep(0.08, 0.17, steep) * smoothstep(0.46, 0.40, steep) * smoothstep(0.40, 0.58, texture2D(tNoise, vW.xz * 0.019 + 0.5).b) * smoothstep(0.55, 0.18, wr);
              turf *= 1.0 + mount * steps * (0.44 * smoothstep(0.15, 0.9, tread) - 0.24) * smoothstep(120.0, 40.0, eye) * (0.25 + 0.75 * smoothstep(0.42, 0.60, tuss));
            #endif
              turf = mix(turf, vec3(0.262, 0.226, 0.112) * (0.70 + 0.6 * tuss), mount * 0.55 * smoothstep(0.50, 0.66, run * 0.6 + tus * 0.4) * (1.0 - wet1));
              turf = mix(turf, vec3(0.070, 0.088, 0.036) * (0.6 + 0.8 * tuss), mount * 0.50 * wet1 * smoothstep(0.30, 0.62, tus));
            #ifndef LOW
              float hag = wet1 * smoothstep(0.60, 0.70, texture2D(tNoise, vW.xz * 0.052 + 0.77).r * 0.7 + tuss * 0.3) * smoothstep(190.0, 70.0, eye); // the turf broken, and the black peat under it
              turf = mix(turf, vec3(0.052, 0.038, 0.028), mount * 0.62 * hag);
            #endif
            }
          #endif
            }
            turf *= mix(vec3(1.0), mix(vec3(1.28, 1.38, 1.52), vec3(1.12, 1.05, 0.86), smoothstep(-0.28, 0.28, dot(wn, vec3(aSunDir.x, 0.0, aSunDir.z)))), fd * 0.8);
          }
          {
            // close to: blade over blade, straw and moss among them; under heather, peat and old litter
            float nd = smoothstep(60.0, 12.0, eye), hk = smoothstep(0.38, 0.62, spl.g);
            vec3 leaf = bt.c / vec3(0.084, 0.096, 0.033); float grey = dot(leaf, vec3(0.35, 0.5, 0.15));
            turf = mix(turf, vec3(0.138, 0.120, 0.072), nd * hk * 0.58);
            turf *= mix(vec3(grey), leaf, 0.75 - 0.35 * hk);
            if (nd > 0.0) {
            float ms = skFine(0.55, vec2(0.2)).g, lie = skFine(0.23, vec2(0.6)).r, mo = smoothstep(0.50, 0.68, lie * 0.66 + ms * 0.34);
            turf = mix(turf, mix(vec3(0.060, 0.085, 0.020), vec3(0.150, 0.180, 0.045), ms) * (0.55 + 0.45 * grey), nd * mo * 0.60);
            }
          }
          { // grazed by the sheep: bitten close in lawns, left rank round the dung and in the damp, and trodden bare along the ways they always take
            float fld = smoothstep(4.0, -3.0, skField(vW.xz) + (n2 - 0.5) * 6.0);
            if (fld > 0.01) {
              // the same damp and the same turned layer that skRush reads: one look at each serves both
              float lawn = texture2D(tNoise, vW.xz * 0.021 + 0.3).r, turned = texture2D(tNoise, vec2(vW.x * 0.052 - vW.z * 0.071, vW.x * 0.071 + vW.z * 0.052)).r;
              float rank = texture2D(tNoise, vW.xz * 0.145 + 0.2).r * 0.45 + turned * 0.55, bite = skFine(0.62, vec2(0.0)).a;
              float rush = lawn > 0.50 ? smoothstep(0.50, 0.60, lawn) * smoothstep(0.53, 0.62, skFine(0.19, vec2(0.0)).r * 0.5 + turned * 0.5) : 0.0;
              vec3 g2 = mix(vec3(0.098, 0.142, 0.043), vec3(0.158, 0.186, 0.062), smoothstep(0.70, 0.28, lawn));
              g2 = mix(g2, vec3(0.074, 0.112, 0.030), 0.42 * smoothstep(0.48, 0.64, rank)); // the lush patches they won't touch
              g2 = mix(g2, vec3(0.262, 0.240, 0.110), 0.42 * smoothstep(0.48, 0.32, rank)); // and the dry crowns
              g2 *= 0.80 + 0.22 * gr + 0.50 * (bite - 0.5);
              g2 = mix(g2, vec3(0.052, 0.078, 0.028), 0.52 * rush);
              { // where a stone has lately been lifted out: a clean bed of wet earth, the shape of it, with white roots round its edge
                vec2 sk = skFar(vW.xz) - vec2(-4.75, -6.2); float so = length(vec2(sk.x * 0.88 + sk.y * 0.48, (sk.y * 0.88 - sk.x * 0.48) * 1.36)) + (bite - 0.5) * 0.05;
                if (uFar[1].x > 0.5 && so < 0.42) { g2 = mix(g2, vec3(0.235, 0.215, 0.120), smoothstep(0.36, 0.24, so) * 0.75); g2 = mix(g2, vec3(0.052, 0.034, 0.020) * (0.7 + 0.7 * gr), smoothstep(0.215, 0.180, so)); turf = mix(turf, g2, smoothstep(0.40, 0.25, so)); }
              }
              float way = 0.0;
              if (eye < 110.0) {
                float n0 = textureLod(tNoise, vW.xz * 0.0105 + 0.61, 3.0).r, n9 = 0.0;
              #ifndef LOW
                n9 = textureLod(tNoise, vW.zx * 0.0125 + 0.17, 3.0).r;
              #endif
                float rag = 0.006 * (bite - 0.5);
                way = max(smoothstep(0.0130, 0.0030, abs(n0 - 0.50) - rag), 0.8 * smoothstep(0.0120, 0.0030, abs(n9 - 0.47) - rag)) * smoothstep(110.0, 80.0, eye);
              }
              g2 = mix(g2, vec3(0.215, 0.168, 0.098) * (0.75 + 0.5 * bite), way * 0.62);
              turf = mix(turf, g2, 0.88 * fld);
            }
          }
          { // lazy beds: broad ridges with a trench between, under grass this long time
            vec3 bed = skBeds(vW.xz);
            if (bed.x > 0.01) {
              float wide = max(length(gx.xz), length(gy.xz)), keep = bed.x * smoothstep(1.3, 0.5, wide);
              turf *= mix(vec3(1.0), mix(vec3(0.46, 0.56, 0.46), vec3(1.16, 1.10, 0.94), bed.y), keep * 0.85);
              sees *= 1.0 - 0.35 * keep * (1.0 - bed.y);
              float yawS = 0.0, yawC = 1.0; for (int k = 0; k < 2; k++) if (distance(vW.xz, uBeds[k].xy) < 29.0) { yawS = uBeds[k].z; yawC = uBeds[k].w; }
              dent += vec2(yawC, -yawS) * bed.z * 0.55 * keep;
            }
          }
          if (mown > 0.0) { // cut short and rolled, one swathe up and the next one down; worn to earth where goalkeepers stand
            float fine = skFine(2.3, vec2(0.0)).a, swathe = smoothstep(-0.12, 0.12, sin(gp.x * 3.14159 / 5.0));
            vec3 lawn = mix(vec3(0.080, 0.122, 0.036), vec3(0.132, 0.180, 0.058), swathe) * (0.72 + 0.56 * fine);
            // clover, damp and thin patches, so no two strides look the same
            float mot = texture2D(tNoise, vW.xz * 0.037 + 0.2).r * 0.6 + texture2D(tNoise, vW.xz * 0.13).a * 0.4;
            lawn = mix(lawn * vec3(0.76, 0.86, 0.80), lawn * vec3(1.28, 1.13, 0.98), smoothstep(0.30, 0.70, mot));
            { vec3 leaf = bt.c / vec3(0.084, 0.096, 0.033); float grey = dot(leaf, vec3(0.35, 0.5, 0.15)); lawn *= mix(1.0, mix(1.0, grey, 0.8), smoothstep(50.0, 8.0, eye)); }
            float away = uPitchSize.x - abs(gp.x), worn = smoothstep(7.5, 1.0, length(vec2((away - 3.0) * 1.1, gp.y))) + 1.0 * smoothstep(3.0, 0.3, length(vec2(uPitchSize.x - 11.0 - abs(gp.x), gp.y))) + 0.66 * smoothstep(1.9, 0.3, abs(away - 20.6)) * smoothstep(12.0, 3.0, abs(gp.y)) + 0.5 * smoothstep(4.0, 0.5, length(gp.xy));
            lawn = mix(lawn, vec3(0.235, 0.180, 0.095) * (0.7 + 0.6 * fine), smoothstep(0.42, 0.85, worn * (0.45 + 0.9 * n2 + 0.35 * (gr - 0.5))) * 0.72);
            turf = mix(turf, lawn, mown);
          }
          turf = mix(turf, vec3(0.128, 0.130, 0.062) * (0.55 + 0.9 * tong), afar * steepG * 0.60);
          turf *= 1.0 - 0.42 * smoothstep(-0.045, 0.0, rv);
        }
        if (TOUCHED(stony1)) {
          rock = skRock(vW, wr) * ${main ? "mix(chipped, vec3(1.0), skHead(vW) ? smoothstep(12.0, 38.0, eye) : smoothstep(70.0, 170.0, eye))" : "chipped"}; // the chips are one tile over and over, which shows as ribs on a wall seen whole
          #ifdef MAIN
          // a slope seen almost along itself presses its marks into streaks: they fade there, as the bumps of real stone would hide them behind one another
          rock = mix(rock, vec3(0.150, 0.144, 0.134), 0.72 * smoothstep(0.55, 0.20, abs(dot(fn, vW - cameraPosition)) / max(eye, 0.01)) * smoothstep(3.0, 8.0, eye) * smoothstep(60.0, 30.0, eye));
          #endif
          rock = mix(rock, vec3(0.120, 0.124, 0.070) * (0.6 + 0.8 * tong), afar * smoothstep(0.16, 0.0, rv) * 0.55 * smoothstep(0.45, 0.75, wn.y));
          rock *= 1.0 + 0.30 * smoothstep(0.05, 0.0, rv) - 0.35 * smoothstep(0.012, 0.0, rv);
        }
        vec3 col = mix(turf, rock, rk);
        if (vW.y > PEATY && spl.b > 0.04) { // a fringe of dead grass hangs over the edge; under it the peat is black where it is wet and brown where the wind has dried it
          float crumb = skFine(0.85, vec2(0.0)).a * 0.35 + skFine(0.31, vec2(0.2)).r * 0.65, pud = texture2D(tNoise, vW.xz * 0.13 + 0.4).r;
          // sods that held, each with a rim of its own dead grass, and the water's way between them
          float sods = texture2D(tNoise, vW.zx * 0.108 + 0.61).r * 0.50 + crumb * 0.30 + skFine(2.6, vec2(0.7)).a * 0.20, blur = 0.035 + 0.04 * smoothstep(12.0, 80.0, eye); peatK *= 1.0 - (0.92 - 0.50 * smoothstep(30.0, 120.0, eye)) * smoothstep(0.575 - blur, 0.630 + blur, sods);
          col = mix(col, vec3(0.270, 0.225, 0.120) * (0.55 + 0.9 * crumb), smoothstep(0.10, 0.34, spl.b) * (1.0 - peatK) * 0.55 * (1.0 - rk));
          col = mix(col, mix(vec3(0.046, 0.034, 0.025), vec3(0.092, 0.067, 0.045), smoothstep(0.30, 0.72, pud * 0.30 + crumb * 0.36 + n2 * 0.34)) * (0.62 + 0.76 * gr) * (1.0 - 0.45 * smoothstep(0.490, 0.560, sods) * smoothstep(0.630, 0.575, sods)), peatK);
        }
        dent *= 1.0 - rk; sees = mix(sees, 1.0, rk); float rockK = rk;

        // sand, shingle and the strand line
        vec3 sand = vec3(0.0); float rip = 0.5;
        Bit bs = Bit(vec3(0.221, 0.218, 0.214), 0.39, vec2(0.0), 0.8, 1.0);
        if (TOUCHED(sd)) {
          sand = mix(vec3(0.430, 0.372, 0.280), vec3(0.590, 0.530, 0.420), smoothstep(0.42, 0.60, n1 * 0.6 + n2 * 0.4));
          if ((spl.b > 0.02 && vW.y < 32.0) || vW.y < 2.0) { // sand, and shingle thick in the middle of a bank and straying out over it
            // the sea sorts it: a broad ridge that storms have thrown up at the head of the beach, thin lines below it where lesser tides turned, each
            // broken into drifts, and clean sand between. (strand.ts works out the same in the same way, for the stones that stand out of it.)
            float bank = 0.0, wv = (n1 - 0.5) * 1.3 + (n2 - 0.5) * 0.5;
            if (vW.y > 1.45 && vW.y < 5.0) {
            float drift = texture2D(tNoise, vW.xz * 0.037 + 0.17).r * 0.62 + texture2D(tNoise, vW.zx * 0.19).r * 0.38 - 0.5;
            bank = max(smoothstep(0.75, 0.15, abs(vW.y - 3.25 - wv)), 0.86 * smoothstep(0.17, 0.03, abs(vW.y - 1.95 - wv * 0.5)));
            bank = smoothstep(0.44, 0.86, bank * 0.80 + drift * 1.35 + (gr - 0.5) * 0.10) * smoothstep(1.45, 1.75, vW.y);
            }
            #ifndef MAIN
            bank *= smoothstep(0.885, 0.935, lean - (cav - 0.5) * 0.20); // a cobble rolls down until it finds a hollow
            #endif
            if (uFar[2].x < 8e3) bank *= smoothstep(5.0, 8.0, distance(vW.xz, uFar[2].xy) + (n2 - 0.5) * 3.0); // clean sand where a boat could be run up
            if (eye < 160.0) bs = skLie(skP, skPx, skPy, 3.0, ${GRAIN_SIZE[3].toFixed(2)}, lay);
            sand *= bs.c / vec3(0.221, 0.218, 0.214);
            bs.s *= mix(0.42, 1.0, smoothstep(0.08, 0.50, aSunDir.y)); // with the sun low every ripple was half orange and half blue, like scales: sand is pale and hands its light on into its own shade
            if (bank > 0.01) {
              Bit bp = skLie(skP, skPx, skPy, 4.0, ${GRAIN_SIZE[4].toFixed(2)}, lay);
              // where they thin out whole stones go, one here and one there, and those left lie deeper in the sand
              float px4 = 2.0 * min(length(gx.xz), length(gy.xz)), cov = bank * (0.30 + 0.80 * bank), soft4 = mix(0.012, 0.42, smoothstep(0.02, 0.16, px4)), deep4 = 0.17 * (1.0 - bank);
              float here = smoothstep(cov + soft4, cov - soft4, bp.r) * smoothstep(0.0, 0.05, bank), on = here * smoothstep(0.0, 0.045 + 0.2 * smoothstep(0.03, 0.16, px4), bp.h - deep4 + 0.01);
              { // between them and round their edges the small stuff, a finger-nail across, packed in where they lie thick and strewn in streaks where they give out
                float fineK = ${low ? 'smoothstep(13.0, 6.0, eye)' : 'smoothstep(26.0, 9.0, eye)'}, thickG = smoothstep(0.02, 0.50, bank + (gr - 0.5) * 0.22);
                if (fineK > 0.0) { vec2 gq = vW.zx * 2.9 / ${GRAIN_SIZE[4].toFixed(2)} + 0.13; vec4 g2 = textureGrad(tGrain, vec3(gq, 4.0), gx.zx * 1.3, gy.zx * 1.3);
                  sand = mix(sand, g2.rgb * vec3(1.10, 1.0, 0.86) * mix(1.10, 1.0, bank) * (0.60 + 0.40 * smoothstep(0.0, 0.25, g2.a)), fineK * smoothstep(0.42, 0.52, g2.a * 0.55 + 0.46 * thickG) * smoothstep(0.02, 0.3, thickG) * 0.9); }
                else sand = mix(sand, sand * vec3(0.72, 0.72, 0.74), thickG * 0.45);
              }
              sand *= 1.0 - mix(0.20, 0.42, smoothstep(0.04, 0.32, aSunDir.y)) * smoothstep(-0.14, 0.0, bp.h - deep4) * (1.0 - on) * here; // damp sand drawn up round the foot of each
            #ifndef LOW
              if (eye < 22.0 && on < 0.98 && bank > 0.03 && aSunDir.y > 0.04) { // and its shadow: is there a taller stone a hand's breadth toward the sun?
                vec2 to = aSunDir.xz * min(0.055 / aSunDir.y, 0.11);
                vec2 su = (vW.xz + to) / ${GRAIN_SIZE[4].toFixed(2)}; // the height alone, from whichever laying shows here
                if (lay > 0.5) su = vec2(su.x * 0.777 - su.y * 0.629, su.x * 0.629 + su.y * 0.777) * 0.87 + vec2(0.37, 0.71);
                float tall = textureGrad(tGrain, vec3(su, 4.0), gx.xz * 0.43, gy.xz * 0.43).a - deep4, whose = textureGrad(tGrainN, vec3(su, 4.0), gx.xz * 0.43, gy.xz * 0.43).b;
                sand *= 1.0 - 0.55 * smoothstep(0.04, 0.32, aSunDir.y) * (1.0 - 0.7 * aNight) * smoothstep(0.02, 0.10, tall) * smoothstep(cov + soft4, cov - soft4, whose) * (1.0 - on) * smoothstep(22.0, 12.0, eye);
              }
            #endif
              // round-backed: light on the side to the sun, dark on the other, wet at the waterline of the sand
              float up1 = smoothstep(0.04, 0.32, aSunDir.y) * (1.0 - 0.7 * aNight); // a low sun lights nothing from the side here: all is sky
              bp.c *= clamp(1.0 - 0.55 * up1 * dot(bp.s, aSunDir.xz), 0.50, 1.45) * mix(mix(0.86, 0.62, up1), 1.0, smoothstep(0.0, 0.16, bp.h - deep4));
              sand = mix(sand, bp.c * mix(1.45, 1.12, up1), on); bs.s = mix(bs.s, bp.s, on); bs.o = mix(bs.o, bp.o, on); bs.h = mix(bs.h, bp.h, on);
            }
          }
          { // what the last tides left: ragged ropes of weed with broken shell in them, one line for each tide
            float wander = (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.28, th = texture2D(tNoise, vW.xz * vec2(0.83, 0.71)).a * 0.6 + skFineT(2.3, vec2(0.0)).a * 0.4;
            float turned = vW.y - 1.00 - wander, wash = smoothstep(0.03, -0.10, turned + 0.05 * (gr - 0.5)) * smoothstep(-0.6, 0.0, vW.y);
            { // below the last high water the sand is still damp, dark and pressed smooth; above it the wind has dried and ruffled it
              float gs = dot(sand, vec3(0.4, 0.45, 0.15)); sand = mix(sand, mix(vec3(0.236, 0.200, 0.150), sand * 0.55, 0.45), wash * 0.88); bs.s *= 1.0 - 0.70 * wash;
              sand *= 1.0 + 0.10 * smoothstep(0.0, 0.10, turned) * smoothstep(0.7, 0.2, turned);
            }
            float lean3 = sqrt(max(1.0 - wn.y * wn.y, 0.0)) + 0.012, fray = (th - 0.5) * 0.9; // a rope is as many strides wide on the flat as on the steep
            float l1 = smoothstep(min(0.17, 1.05 * lean3), 0.0, abs(turned + fray * lean3)), l2 = smoothstep(min(0.12, 0.7 * lean3), 0.0, abs(vW.y - 1.55 - wander * 0.8 + fray * lean3)) * 0.8, l3 = smoothstep(min(0.10, 0.6 * lean3), 0.0, abs(vW.y - 0.62 - wander * 0.5 + fray * lean3)) * 0.6;
            float gaps = texture2D(tNoise, vW.xz * vec2(0.041, 0.037)).g, wr = 0.0;
            float keel0 = uFar[1].y * smoothstep(16.0, 10.0, distance(vW.xz, uFar[2].xy)); l2 *= 1.0 - keel0; // round the keel's mark one line, unbroken, so that nobody can mistake which side of it the boat came to
            float line = max(l1 * 1.30 * max(smoothstep(0.18, 0.50, gaps + (n2 - 0.5) * 0.25), keel0), max(l2, l3) * smoothstep(0.36, 0.66, gaps + (n2 - 0.5) * 0.25)); // each thins away to nothing at its ends
            if (line > 0.02) { // ribbons and threads tangled together: a mat where it is thick, single strands where it thins out
              float bulk = skFine(0.47, vec2(0.7)).r; th = bulk * 0.6 + skFineT(1.3, vec2(0.0)).r * 0.4;
              vec2 wq = vW.xz * 1.35 + (vec2(n2, bulk) - 0.5) * 0.9;
              float t1 = texture2D(tNoise, wq).g, t2 = texture2D(tNoise, wq.yx * 1.7 + 0.31).g, t3 = texture2D(tNoise, vW.xz * 4.3 + t1 * 0.25).g;
              // strands finer than a pixel can't be drawn: give way to their average, or the blurred noise, all near its middle, reads as one dark strand
              float px = max(length(gx.xz), length(gy.xz)), far1 = smoothstep(0.004, 0.018, px), far2 = smoothstep(0.012, 0.045, px);
              float str = max(max(smoothstep(0.085, 0.015, abs(t1 - 0.5)), 0.92 * smoothstep(0.10, 0.02, abs(t2 - 0.5))), 0.75 * smoothstep(0.11, 0.03, abs(t3 - 0.5)) * (1.0 - far1)); str = mix(str, 0.40, far2);
              wr = smoothstep(0.34 - 0.10 * far2, 0.56 + 0.14 * far2, line * (0.18 + 0.52 * str + 0.62 * th)) * (1.0 - 0.48 * far2 * (1.0 - keel0));
              sand *= 1.0 - 0.35 * smoothstep(0.20, 0.45, line * (0.34 + 0.18 * str + 0.62 * th)); // damp sand and shade under its edge
              sand = mix(sand, mix(vec3(0.082, 0.064, 0.030), mix(vec3(0.190, 0.122, 0.046), vec3(0.128, 0.120, 0.044), t2), str * (0.45 + 0.55 * th)), wr * 0.94);
            }
            sand = mix(sand, vec3(0.74, 0.68, 0.60), smoothstep(0.77, 0.80, skFine(3.1, vec2(0.0)).a) * line * (1.0 - wr) * smoothstep(40.0, 12.0, distance(vW, cameraPosition)));
          #ifndef LOW
            { // scraps of foam the last wave let go of, drying to a scum of bubbles along the line and just under it
              float fb = smoothstep(0.10, 0.0, abs(turned + 0.075)) * smoothstep(0.50, 0.60, skFine(0.23, vec2(0.31)).r);
              if (fb > 0.02) { float lace = skFine(1.15, vec2(0.0)).g * 0.6 + skFineT(2.9, vec2(0.0)).g * 0.4; sand = mix(sand, vec3(0.80, 0.77, 0.70), fb * (1.0 - wr) * smoothstep(0.62, 0.76, lace) * 0.85 * smoothstep(70.0, 25.0, eye)); }
            }
          #endif
            if (uFar[1].y > 0.5) { // a boat's keel run up the sand and hauled off again, and a man's boots beside it, up and back
              vec2 kd = vW.xz - uFar[2].xy; vec2 kq = vec2(kd.x * uFar[2].w - kd.y * uFar[2].z, dot(kd, uFar[2].zw)); // across, and down to the sea
              if (abs(kq.x) < 3.2 && abs(kq.y) < 9.0) {
                float wob = 0.05 * sin(kq.y * 0.9), a = abs(kq.x - wob), run2 = smoothstep(-3.4, -2.6, kq.y) * smoothstep(0.02, 0.16, turned), deep2 = 0.085 * mix(0.75, 1.0, smoothstep(-3.0, 1.0, kq.y)), cr = (gr - 0.5) * 0.02;
                float rub2 = uFar[1].w > 0.0 ? smoothstep(-0.15, 0.25, kq.y - 6.3 + 5.8 * uFar[1].w + 0.22 * sin(kq.x * 5.0) + (gr - 0.5) * 0.5) * smoothstep(7.6, 6.6, kq.y) : 0.0; run2 *= 1.0 - rub2; // rubbed out with a boot, from the sea up
                if (rub2 > 0.0) { float sc = sin(kq.y * 11.0 + kq.x * kq.x * 5.0 + 1.6 * sin(kq.x * 3.0)) * smoothstep(1.7, 0.7, abs(kq.x)); sand *= 1.0 - rub2 * smoothstep(1.8, 0.8, abs(kq.x)) * (0.13 - 0.12 * sc); }
                float trench = smoothstep(deep2 + 0.022, deep2 - 0.016, a + cr), lip = smoothstep(0.10, 0.0, abs(a - deep2 - 0.075 + cr * 2.0)), sideS = sign(kq.x - wob);
                // where her bilge lay over on the one side, pressed smooth
                float bilge = smoothstep(0.30, 0.06, abs(kq.x - 0.56 - 0.05 * kq.y)) * smoothstep(-2.4, -1.2, kq.y) * smoothstep(3.6, 1.6, kq.y);
                vec2 toSun = normalize(vec2(aSunDir.x * uFar[2].w - aSunDir.z * uFar[2].z, dot(aSunDir.xz, uFar[2].zw)) + 1e-4);
                sand = mix(sand, vec3(0.215, 0.165, 0.108), trench * run2 * 0.9 * (0.78 + 0.35 * smoothstep(-deep2, deep2, (kq.x - wob) * -toSun.x))); sand *= 1.0 + run2 * lip * (0.22 + 0.42 * sideS * toSun.x); sand = mix(sand, sand * 0.72, bilge * run2 * 0.7); bs.s *= 1.0 - 0.8 * bilge * run2;
                // boots: a sole and a heel each, studded with nails. Down the right of it he came up, down the left he went back
                for (int g0 = 0; g0 < 2; g0++) {
                  float way = g0 == 0 ? -1.0 : 1.0, lane = g0 == 0 ? 1.25 : -0.95, st = 0.74, u2 = kq.y * way + (g0 == 0 ? 0.0 : 0.31), id = floor(u2 / st), foot = mod(id, 2.0) * 2.0 - 1.0;
                  vec2 f = vec2((kq.x - lane - 0.12 * sin(id * 1.7 + way)) * way - foot * 0.13, (fract(u2 / st) - 0.5) * st); float tw = foot * 0.16 + 0.10 * sin(id * 2.3); f = vec2(f.x * cos(tw) - f.y * sin(tw), f.x * sin(tw) + f.y * cos(tw)); f.x *= foot;
                  float sole = length(vec2(f.x - 0.006, max(abs(f.y - 0.062) - 0.045, 0.0)) * vec2(1.0, 0.94)) - 0.050, heel = max(length(vec2(f.x, f.y + 0.098)) - 0.040, -(f.y + 0.098) - 0.034), pr = min(sole, heel), on2 = (1.0 - rub2) * smoothstep(-3.1, -2.4, kq.y) * smoothstep(0.10, 0.22, turned);
                  float in2 = smoothstep(0.006, -0.006, pr + cr * 0.4) * on2; vec2 nl = f / 0.0215; nl.x += 0.5 * mod(floor(nl.y), 2.0); vec2 nc = (fract(nl) - 0.5) * 0.0215; float nails = smoothstep(0.0066, 0.0036, length(nc)) * smoothstep(-0.008, -0.014, pr);
                  sand = mix(sand, vec3(0.235, 0.182, 0.120), in2 * 0.92); sand *= 1.0 - 0.70 * nails * in2; sand *= 1.0 + on2 * 0.34 * smoothstep(0.028, 0.0, abs(pr - 0.014)) * (0.6 + 0.6 * dot(normalize(f + 1e-4) * vec2(way * foot, way), toSun));
                  bs.s *= 1.0 - 0.8 * in2;
                }
              }
            }
            // ground the ponies have galloped over: pits with a crumbled lip
            float ch = (1.0 - keel0) * smoothstep(0.50, 0.62, texture2D(tNoise, vW.xz * vec2(0.019, 0.023) + 0.6).r) * smoothstep(0.7, 1.1, vW.y) * smoothstep(3.0, 2.2, vW.y) * smoothstep(34.0, 14.0, distance(vW, cameraPosition));
            if (ch > 0.01) {
              vec2 q = vW.xz * 1.7; float d = 9.0, sd2 = 0.0;
              for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 c = floor(q - 0.5) + vec2(float(i), float(j)), hh = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453), f = q - c - 0.5 - (hh - 0.5) * 0.9; float l = length(f * vec2(1.0, 1.2)) / 0.24 + 9.0 * step(0.45, fract(hh.x * 7.3 + hh.y * 3.1)); if (l < d) { d = l; sd2 = dot(f, normalize(aSunDir.xz + 1e-3)) * 4.0; } }
              sand *= 1.0 + ch * (smoothstep(1.1, 0.5, d) * (-0.30 - 0.25 * clamp(sd2, -1.0, 1.0)) + 0.16 * smoothstep(0.35, 0.0, abs(d - 1.25)));
            }
          }
          // the sea floor: rippled, weedy, uncovered at low tide
          rip = texture2D(tNoise, vW.xz * vec2(0.33, 0.29) + n1 * 0.25).r;
          vec3 bed = mix(vec3(0.285, 0.240, 0.160), vec3(0.430, 0.370, 0.255), smoothstep(0.42, 0.58, rip));
          float weed = smoothstep(0.57, 0.66, texture2D(tNoise, vW.xz * 0.028 + 0.2).r * 0.6 + n2 * 0.4);
          bed = mix(bed, mix(vec3(0.050, 0.052, 0.016), vec3(0.145, 0.105, 0.026), smoothstep(0.4, 0.6, gr)), weed * 0.9);
          sand = mix(sand, bed, under);
        }
        col = mix(col, sand, sd) * (1.0 - 0.6 * pool);
        dent = mix(dent, bs.s, sd); sees = mix(sees, bs.o, sd); rockK *= 1.0 - sd;

        // worn trail: clay and broken stone, with the grass coming in over its edges and up the middle where no wheel runs
        float pw = spl.r + (n2 - 0.5) * 0.36, wide = textureLod(tSplat, skTexM(vW.xz), 3.0).r;
        float crown = smoothstep(0.86, 0.97, spl.r) * smoothstep(0.45, 0.30, wide) * smoothstep(0.42, 0.56, n1 * 0.4 + n2 * 0.6) * smoothstep(72.0, 50.0, vW.y);
        float pt = 0.0, pud = 0.0, mud = 0.0, farP = smoothstep(14.0, 46.0, eye);
        if (pw > 0.10) {
          Bit bw = skLie(skP, skPx, skPy, 0.0, ${GRAIN_SIZE[0].toFixed(2)}, lay);
          float tall = smoothstep(60.0, 15.0, eye), wheel1 = 0.0;
          #ifdef WAY
          { // a cart's two wheels keep to their own tracks: packed clay and small stones there, grass left standing between, and the side of the road going back to field
            vec2 wy = texture2D(tWay, skTex(vW.xz)).rg; float far1 = wy.g * 7.97;
            if (far1 < 4.4) {
              float o1 = abs((wy.r * 255.0 - 128.0) / 16.0 + (texture2D(tNoise, vW.xz * 0.052 + 0.31).r - 0.5) * 1.1), tr = skFine(0.57, vec2(0.2)).a, soft1 = 0.05 + 0.10 * farP, here1 = smoothstep(4.4, 3.4, far1) * smoothstep(76.0, 56.0, vW.y);
              wheel1 = smoothstep(0.38 + soft1, 0.20, abs(o1 - 0.80) + (tr - 0.5) * 0.22) * here1;
              float mid1 = smoothstep(0.50 + soft1, 0.36 - soft1, o1 + (tr - 0.5) * 0.34) * smoothstep(0.30, 0.50, n1 * 0.35 + n2 * 0.65), side1 = smoothstep(1.15, 1.75, o1 + (tr - 0.5) * 0.7 + (n2 - 0.5) * 1.1);
              crown = max(crown * (1.0 - here1), here1 * max(mid1 * 1.05, side1 * 0.80)); pw = mix(pw, max(pw, 0.92), wheel1);
            }
          }
          #endif
          pt = smoothstep(-0.10, 0.10, (pw - 0.50) * 1.5 + (bw.h - 0.40) * 0.25 - (bt.h - 0.55) * 0.95 * tall - crown * 0.78);
          vec3 trail = bw.c * mix(vec3(0.72, 0.70, 0.68), vec3(1.12, 1.08, 1.02), smoothstep(0.30, 0.66, gr * 0.15 + n2 * 0.85));
          // up on the mountain: grit and peat between the flags, washed to the sides in pale drifts, with rock showing where the soil has gone
          float hiT = smoothstep(56.0, 84.0, vW.y);
          if (hiT > 0.0) {
            float drift = smoothstep(0.36, 0.60, n2 * 0.55 + gr * 0.45) * smoothstep(0.98, 0.70, pw), worn = smoothstep(0.56, 0.66, n1 * 0.5 + n2 * 0.5) * 0.45;
            vec3 peat = bw.c * mix(vec3(0.44, 0.40, 0.36), vec3(0.98, 0.96, 0.94), drift);
            trail = mix(trail, mix(peat, rock, worn), hiT);
            // cropped tufts root in the joints, thicker toward the sides
            float tuft = smoothstep(0.50, 0.58, skFine(0.72, vec2(0.37)).r * 0.62 + skFine(0.19, vec2(0.0)).r * 0.38 + 0.07 * smoothstep(1.0, 0.6, pw) + (bt.h - 0.5) * 0.10) * hiT;
            trail = mix(trail, bt.c * mix(vec3(0.95, 0.92, 0.85), vec3(1.25, 1.10, 0.90), n2), tuft * 0.9);
          }
          float rut = smoothstep(0.11, 0.03, abs(pw - 0.80));
          #ifdef WAY
          rut = wheel1; trail = mix(trail, vec3(0.150, 0.118, 0.084) * (0.55 + 0.9 * bw.h), wheel1 * 0.62); // ground small, and the big stones pressed out to the sides
          #endif
          trail *= 1.0 - 0.18 * rut;
          float yardK = 0.0;
          #ifndef MAIN
          { // where the hens are let out: earth packed smooth, scraped into hollows with the crumbs kicked out behind, and wisps of straw trodden in
            float yd = uFar[4].w > 0.5 ? smoothstep(uFar[4].z, uFar[4].z * 0.75, distance(vW.xz, uFar[4].xy)) * smoothstep(26.0, 11.0, eye) : 0.0;
            yardK = yd; if (yd > 0.0) {
              trail = mix(trail, vec3(0.172, 0.136, 0.098) * (0.62 + 0.80 * bw.h) * (0.78 + 0.44 * n2), 0.45 * yd);
              vec2 hc = vW.xz / 1.10, hi = floor(hc), hh = fract(sin(vec2(dot(hi, vec2(127.1, 311.7)), dot(hi, vec2(269.5, 183.3)))) * 43758.5453), hp = (hc - hi - 0.32 - 0.36 * hh) * 1.10;
              float ha = hh.y * 6.283, hs = sin(ha), hk = cos(ha), size = (0.15 + 0.12 * hh.x) * step(0.24, fract(hh.x * 7.7 + hh.y * 3.3)); hp = vec2(hp.x * hk - hp.y * hs, hp.x * hs + hp.y * hk);
              if (size > 0.01) {
                float l = length(hp * vec2(1.25, 0.85)) / size + (gr - 0.5) * 0.5, dig = smoothstep(1.0, 0.55, l), heap1 = smoothstep(0.9, 0.2, length((hp - vec2(0.0, size * 1.5)) * vec2(0.8, 1.2)) / size + (bw.h - 0.4) * 0.8) * (1.0 - dig);
                trail *= 1.0 - yd * dig * (0.36 + 0.10 * sin(hp.x * 62.0 + 3.0 * sin(hp.y * 11.0 + hh.x * 6.0) + 7.0 * gr) * smoothstep(7.0, 3.0, eye) + 0.20 * (0.5 - bw.h)); trail = mix(trail, vec3(0.215, 0.172, 0.126) * (0.55 + bw.h), 0.55 * heap1 * yd);
              }
              float wisp = smoothstep(0.045, 0.012, abs(texture2D(tNoise, vW.xz * vec2(1.9, 0.75) + n1 * 0.4).g - 0.5)) * smoothstep(0.56, 0.68, skFine(0.31, vec2(0.6)).r);
              trail = mix(trail, vec3(0.360, 0.285, 0.140), 0.62 * wisp * yd * smoothstep(12.0, 5.0, eye));
            }
          }
          #endif
          // rain left standing on the way; it dries as the lights come back
          float onT = smoothstep(0.35, 0.65, pw) * (1.0 - sd) * smoothstep(0.93, 0.975, wn.y) * smoothstep(95.0, 70.0, vW.y);
          float pn = texture2D(tNoise, vW.xz * 0.083 + 0.17).r * 0.74 + skFine(0.27, vec2(0.0)).r * 0.26 - 0.05 * rut + smoothstep(0.50, 0.80, bw.h) * 0.075 + (bw.h - 0.40) * 0.035; // only real stones break the water, not every grain
          float lvl = mix(0.300, 0.226, aHeal) + 0.10 * aSoak;
          // water finds its own level: stones and the grass stand out of it. Far off it melts into one soft sheen
          float deep = lvl - pn;
          pud = smoothstep(-0.10 * farP, 0.032 + 0.08 * farP, deep) * smoothstep(0.55 - 0.3 * farP, 0.85, onT) * (1.0 - 0.45 * farP) * smoothstep(0.3, 0.7, pt) * smoothstep(0.9950, 0.9985, wn.y); // and stands only where it cannot run off
          mud = smoothstep(-0.13, -0.01, deep) * onT;
          trail *= 1.0 - 0.52 * mud; // soaked round the edge
          trail = mix(trail, vec3(0.036, 0.028, 0.019) * (0.6 + 0.8 * dot(bw.c, vec3(2.0))), smoothstep(0.0, 0.07, deep) * pud * 0.90); // the bed shows through the shallows
          col = mix(col, trail, pt * (1.0 - sd * 0.55));
          dent = mix(dent, bw.s * (1.0 - 0.62 * mud), pt * (1.0 - sd * 0.55)) * (1.0 - pud); sees = mix(sees, bw.o, pt);
          gloss = max(gloss, pt * mud * (1.0 - 0.75 * yardK) * (0.55 + 0.35 * smoothstep(0.5, 0.3, bw.h)) * (1.0 - pud));
          rockK *= 1.0 - pt;
        }

        #ifdef MAIN
        { // the county's tar: chippings rolled into it, polished where the wheels go, patched, crumbling at the edge and with grass up the middle
          vec4 rd = texture2D(tTar, skTex(vW.xz)); float away = rd.g * 7.97, off = (rd.r * 255.0 - 128.0) / 16.0;
          if (away < 3.6) {
            float ragged = (skFine(0.34, vec2(0.0)).a - 0.5) * 0.55 + (n2 - 0.5) * 0.5, edge = 2.25 + ragged, on = smoothstep(edge + 0.05 + 0.10 * farP, edge - 0.05 - 0.10 * farP, abs(off));
            float chip = skFine(5.3, vec2(0.0)).a * 0.5 + skFineT(2.1, vec2(0.0)).a * 0.5, blot = texture2D(tNoise, vW.xz * 0.11 + 0.4).r;
            float wheel = smoothstep(0.42, 0.12, abs(abs(off) - 0.86));
            vec3 t1 = mix(vec3(0.112, 0.108, 0.100), vec3(0.168, 0.160, 0.146), smoothstep(0.34, 0.66, blot)) * (0.62 + 0.76 * mix(chip, 0.5, farP));
            { // stone chippings, a finger-end across: they stand proud between the tracks, and the tyres have pressed them flush and dark in them
              float nigh1 = ${low ? 'smoothstep(9.0, 3.5, eye)' : 'smoothstep(13.0, 4.0, eye)'};
              if (nigh1 > 0.0) { vec4 cg = textureGrad(tGrain, vec3(vW.xz * 6.4 / ${GRAIN_SIZE[4].toFixed(2)}, 4.0), gx.xz * 2.8, gy.xz * 2.8); t1 = mix(t1, mix(vec3(0.082, 0.079, 0.074), cg.rgb * 0.62, smoothstep(0.04, 0.24, cg.a - 0.10 * wheel)) * mix(1.0, 0.80, wheel) * (0.80 + 0.40 * blot), nigh1 * 0.60); }
              t1 *= mix(1.05, 0.80, wheel * (0.70 + 0.30 * smoothstep(0.35, 0.60, blot)));
            }
            float worn1 = skFine(0.23, vec2(0.7)).a, patchy;
            { // where the county man has filled a hole: a shovelful of fresh tar, tamped down, with a rim of it standing up round the edge
              vec2 pc = vW.xz / 4.6, pi1 = floor(pc), ph = fract(sin(vec2(dot(pi1, vec2(127.1, 311.7)), dot(pi1, vec2(269.5, 183.3)))) * 43758.5453), pd = (pc - pi1 - 0.28 - 0.44 * ph) * 4.6;
              float size = (0.26 + 0.50 * ph.x) * step(0.42, fract(ph.x * 9.7 + ph.y * 5.3)), pr = length(pd * vec2(1.0, 0.72 + 0.5 * ph.y)) + (worn1 - 0.5) * 0.24 + (chip - 0.5) * 0.05 - size;
              patchy = smoothstep(0.03, -0.03, pr) * step(0.01, size); t1 = mix(t1, vec3(0.062, 0.060, 0.059) * (0.65 + 0.7 * chip), patchy * 0.80); t1 *= 1.0 - 0.30 * smoothstep(0.05, 0.0, abs(pr - 0.02)) * step(0.01, size) * (1.0 - farP);
            }
            // where the skin of it has worn through there are the broken stones it was laid on; and it cracks along the wheel tracks, and more toward the side
            float thin1 = smoothstep(0.60, 0.70, worn1 * 0.7 + chip * 0.3 + 0.10 * smoothstep(1.2, 2.2, abs(off))) * (1.0 - patchy);
            t1 = mix(t1, vec3(0.215, 0.198, 0.170) * (0.45 + 1.1 * chip), 0.30 * thin1);
            #ifndef LOW
            if (farP < 1.0) { float ck = abs(skFine(0.47, vec2(0.21)).r - 0.5), ck2 = abs(skFine(0.95, vec2(0.63)).g - 0.5); t1 *= 1.0 - 0.36 * (1.0 - farP) * max(smoothstep(0.012, 0.003, ck) * smoothstep(0.45, 0.62, blot + 0.10 * wheel), smoothstep(0.016, 0.004, ck2) * smoothstep(1.3, 2.0, abs(off))); }
            #endif
            float tuft1 = skFine(0.71, vec2(0.5)).a, strip = smoothstep(0.10, -0.06, abs(off + (n2 - 0.5) * 0.35) - 0.42 * smoothstep(0.34, 0.66, blot * 0.45 + n2 * 0.25 + tuft1 * 0.30) + (chip - 0.5) * 0.30);
            t1 = mix(t1, turf * 0.92, strip * 0.92);
            t1 = mix(t1, vec3(0.205, 0.180, 0.142) * (0.6 + 0.8 * chip), 0.55 * smoothstep(edge - 0.55, edge, abs(off))); // grit thrown to the side
            float grass = smoothstep(edge - 0.02, edge + 0.22, abs(off)); // the verge comes right up to it
            col = mix(mix(col, turf, grass * smoothstep(3.6, 3.0, away) * 0.95), t1, on);
            dent = mix(dent, bt.s * 0.4 * strip + (vec2(chip, skFine(5.3, vec2(0.03)).a) - 0.5) * 0.10 * (1.0 - farP), on); sees = mix(sees, 1.0, on * (1.0 - strip)); pud *= mix(1.0 - grass, 0.35 * wheel, on); gloss = mix(gloss, 0.05 + 0.10 * wheel, on); rockK *= 1.0 - max(on, grass); pt *= 1.0 - max(on, grass);
          }
          if (away >= 2.9) pud *= smoothstep(4.5, 6.5, away); // no pools on the verge: they drain off into the ditch
          float by = rd.a * 7.97;
          if (by < 3.3 && vW.x > -30.0) { // the burn: brown over its stones where it is slow, white where it is steep
            float line = (rd.b * 255.0 - 128.0) / 16.0 + (texture2D(tNoise, vW.xz * 0.060 + 0.4).r - 0.5) * 1.3, nib = skFine(0.62, vec2(0.1)).a;
            float into1 = 0.80 + 0.10 * farP + 1.3 * (texture2D(tNoise, vW.xz * 0.11 + 0.6).r - 0.45) + 0.40 * (nib - 0.5) - abs(line), inside = smoothstep(3.1, 2.3, by);
            float bankB = smoothstep(-0.75, -0.25, into1 + (n2 - 0.5) * 0.5) * inside, water = smoothstep(-0.02 - 0.12 * farP, 0.05 + 0.10 * farP, into1) * inside;
            if (bankB > 0.0) {
              Bit st = skLie(skP * 1.1, skPx * 1.1, skPy * 1.1, 0.0, ${GRAIN_SIZE[0].toFixed(2)}, lay);
              float fall = smoothstep(0.992, 0.925, wn.y), up2 = smoothstep(0.50, 0.60, st.h);
              // it runs down the way the ground leans, drawn twice and half a turn apart so that it never has to jump back
              vec2 dir = wn.xz / max(length(wn.xz), 0.01) * (0.55 + 1.5 * fall), q1 = vec2(fract(aTime * 0.55), fract(aTime * 0.55 + 0.5)); float turn1 = abs(q1.x * 2.0 - 1.0);
              vec2 r1 = mix(texture2D(tNoise, (vW.xz - dir * q1.x * 1.8) * 1.15).ga, texture2D(tNoise, (vW.xz - dir * q1.y * 1.8) * 1.15 + 0.37).ga, turn1);
              // white water is drawn out into threads along the run of it, breaking and closing again, and thickens where it drops
              float along = vW.z + vW.y * 0.9, th1 = texture2D(tNoise, vec2(line * 0.62 + nib * 0.10, along * 0.085 + aTime * 0.13)).r, th2 = texture2D(tNoise, vec2(line * 1.05 + 0.4, along * 0.13 + aTime * 0.19)).g, gap1 = texture2D(tNoise, vec2(line * 0.21 + 0.7, along * 0.16 + aTime * 0.10)).g;
              float thread = smoothstep(0.055 + 0.05 * fall, 0.0, abs(th1 - 0.5)) * 0.75 + smoothstep(0.10 + 0.06 * fall, 0.0, abs(th2 - 0.5)) * 0.55;
              float white = clamp(thread, 0.0, 1.0) * smoothstep(0.62 - 0.34 * fall, 0.80 - 0.24 * fall, gap1 + 0.22 * (r1.x - 0.5) + 0.06 * up2);
              white = mix(white * (0.30 + 0.70 * fall), fall * mix(0.10, 0.62, smoothstep(0.36, 0.62, gap1)), farP);
              vec3 stones1 = st.c * vec3(1.05, 1.02, 0.96), bed = stones1 * mix(vec3(0.46, 0.35, 0.22), vec3(0.23, 0.165, 0.095), smoothstep(0.05, 0.55, into1));
              float dry = up2 * smoothstep(0.42, 0.10, into1) * (1.0 - farP); // stones that stand out of it near the side
              vec3 wet1 = mix(mix(bed, vec3(0.62, 0.66, 0.66), white * 0.85), stones1 * 0.55, dry), side = mix(stones1 * 0.75, turf * 0.55, smoothstep(0.35, 0.65, nib + (n2 - 0.5) * 0.5));
              col = mix(mix(col, side, bankB * 0.85), wet1, water);
              rockK *= 1.0 - bankB; pt *= 1.0 - bankB; gloss = max(gloss * (1.0 - water), bankB * (1.0 - water) * 0.22); pud = mix(pud * (1.0 - bankB), (1.0 - white * 0.9) * (1.0 - dry), water);
              dent = mix(dent, st.s * 0.7, bankB * (1.0 - water)); dent = mix(dent, (r1 - 0.5) * 0.5 * (1.0 - farP) + st.s * 0.8 * dry, water); sees = mix(sees, mix(st.o, 1.0, water), bankB);
            }
          } else if (by < 4.2 && vW.x < -30.0) { // the way up the cliffs: a trench worn through the turf to black peat, with stones washed clean in the bottom of it, and a lawn either side where the sheep walk too
            float line = (rd.b * 255.0 - 128.0) / 16.0 + (texture2D(tNoise, vW.xz * 0.045 + 0.2).r - 0.5) * 0.7, nib = skFine(0.62, vec2(0.1)).a, crumb = skFine(1.9, vec2(0.0)).a;
            float half1 = 0.56 + 1.10 * (texture2D(tNoise, vW.xz * 0.092 + 0.7).r - 0.45) + 0.55 * (nib - 0.5) + 0.22 * (crumb - 0.5), into1 = half1 - abs(line), bare = smoothstep(-0.03 - 0.10 * farP, 0.03 + 0.10 * farP, into1);
            float lawn = smoothstep(2.1, 1.1, abs(line) + (n2 - 0.5) * 1.5) * smoothstep(4.2, 3.2, by) * mix(1.0, smoothstep(0.80, 0.93, wn.y + (nib - 0.5) * 0.12), 0.8);
            vec3 crop = mix(vec3(0.078, 0.112, 0.032), vec3(0.150, 0.178, 0.056), smoothstep(0.30, 0.70, nib * 0.5 + n2 * 0.5)) * mix(vec3(1.0), bt.c / vec3(0.084, 0.096, 0.033), 0.45);
            col = mix(col, crop, lawn * 0.85); rockK *= 1.0 - lawn; pt *= 1.0 - lawn; pud *= 1.0 - lawn;
            if (bare > 0.0) {
              Bit st = skLie(skP * 1.35, skPx * 1.35, skPy * 1.35, 0.0, ${GRAIN_SIZE[0].toFixed(2)}, lay);
              float stony = smoothstep(0.30, 0.62, n1 * 0.45 + n2 * 0.55), up2 = smoothstep(0.42, 0.56, st.h), damp = smoothstep(0.62, 0.40, texture2D(tNoise, vW.xz * 0.083 + 0.17).r) * (1.0 - 0.6 * up2);
              vec3 peat = mix(vec3(0.050, 0.036, 0.025), vec3(0.118, 0.088, 0.060), nib * 0.5 + crumb * 0.5) * (0.75 + 0.5 * st.h);
              vec3 stone = st.c * vec3(1.28, 1.24, 1.18), way1 = mix(peat, stone, up2 * mix(0.35, 0.95, stony));
              way1 *= mix(1.0, 0.62, damp) * mix(0.55, 1.0, smoothstep(0.0, 0.20, into1)); // under the lip of the turf it is dark
              col = mix(col, way1, bare);
              vec2 fall = vec2(dFdx(line), dFdy(line)); // which way the bank faces, in the ground's own metres
              float dt = gx.x * gy.z - gx.z * gy.x; vec2 bank = abs(dt) > 1e-9 ? vec2(fall.x * gy.z - fall.y * gx.z, fall.y * gx.x - fall.x * gy.x) / dt : vec2(0.0);
              float lip = smoothstep(0.16, 0.03, abs(into1 - 0.05)) * (1.0 - farP); bank = bank * sign(line) / max(length(bank), 0.6);
              dent = mix(dent, st.s * (0.55 + 0.5 * stony), bare) + bank * lip * 0.55; sees = mix(sees, st.o, bare); pt = max(pt, bare * 0.6); gloss = max(gloss, bare * damp * 0.42);
            }
          }
        }
        #endif

        if (aSnow > 0.01) { // snow: more of it the higher you go, caught in the hollows, with the grass coming through
          float hi = smoothstep(5.0, 62.0, vW.y + (n2 - 0.5) * 26.0), fine = skFine(1.1, vec2(0.0)).a * 0.5 + gr * 0.5;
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
        col *= mix(mix(0.70, 1.20, smoothstep(0.22, 0.80, cav)), 1.0, mown);
        col *= mix(0.62, 1.0, sees); // what lies deep between blades and stones sees little sky
        col *= mix(vec3(0.30, 0.34, 0.42), vec3(1.0), gnd.a);
        // wet sand shines dark where the last wave reached; rain darkens everything
        float suds = 0.0;
        float swash = 0.35 + 0.22 * sin(aTime * 0.55 + n1 * 9.0);
        vec2 left = vec2(0.12, 0.6); // how high the last wave ran up the sand, and how fresh it is
        if (sd > 0.05 && sea > -0.1 && sea < 0.6) {
          vec2 sw = skSurf(vW.xz, 0.0); left = vec2((0.05 + 0.11 * sw.y) * (1.0 + aStorm), sw.x < 0.28 ? 0.5 : smoothstep(1.15, 0.3, sw.x));
          float bub = skFine(0.83, vec2(0.0)).g * 0.55 + skFine(2.3, vec2(0.0)).a * 0.45, rag = sea - left.x + (n2 - 0.5) * 0.02;
          float lace = smoothstep(0.016, 0.0, abs(rag)) * smoothstep(0.36, 0.56, bub) + 0.7 * smoothstep(0.02, -0.03, rag) * smoothstep(0.54, 0.62, bub + 0.05 * left.y);
          suds = lace * step(0.28, sw.x) * left.y * sd * smoothstep(120.0, 60.0, eye);
        }
        float wet = smoothstep(swash + 0.5, swash - 0.1, sea);
        float glaze = (1.0 - smoothstep(0.30, 0.60, aStorm)) * left.y * sd * smoothstep(left.x + 0.012, left.x - 0.012, sea + (n2 - 0.5) * 0.02) * smoothstep(-0.10, -0.02, sea) * step(sea, 0.6); // sand a wave has only just let go of: a skin of water, darker than the rest, that sinks away
        col *= mix(1.0, 0.50, wet) * (1.0 - 0.24 * glaze);
        if (suds > 0.0) { col = mix(col, vec3(0.74, 0.76, 0.74), min(suds, 1.0) * 0.8); }
        { float rainW = aSoak * smoothstep(-0.5, 0.5, sea); col *= mix(1.0, mix(0.70, 0.54, sd), rainW); gloss = max(gloss, max(rainW * (0.07 + 0.68 * max(pt, rockK) + 0.58 * sd), wet * mix(1.0, 0.28 + 0.60 * smoothstep(left.x + 0.06, left.x - 0.03, sea), sd) * (0.35 + 0.65 * max(sd, rockK)) * smoothstep(-0.45, -0.02, sea))); } // what lies under the water has no shine of its own
        // in a downpour the strand holds a film of water in its shallow hollows
        if (aSoak > 0.3 && sd > 0.3) {
          float hw = texture2D(tNoise, vW.xz * 0.043).r * 0.62 + texture2D(tNoise, vW.zx * 0.17 + 0.3).r * 0.30 + (gr - 0.5) * 0.10;
          float film = smoothstep(0.3, 0.85, aSoak) * smoothstep(0.45, 0.9, sd) * smoothstep(0.93, 0.985, wn.y) * smoothstep(0.1, 0.5, sea) * (1.0 - under)
            * smoothstep(0.515 + 0.10 * farP, 0.395 - 0.08 * farP, hw);
          col *= 1.0 - 0.20 * film; // all of it is wet by now: what tells a pool from the sand is the sky in it, and no edge
          pud = max(pud, film * 0.75);
        }
        #ifdef MAIN
        if (vW.x > -231.0 && vW.x < -222.0 && skMagNear(vW)) { // sand banked against the foot of the cliff in the mouths of the caves
          float sill = smoothstep(0.25, -0.12, skMag(vec3(vW.x, max(vW.y, 1.4), vW.z))) * smoothstep(0.85, 0.55, vW.y - skMagBed(vW.xz)) * smoothstep(0.80, 0.55, wn.y);
          col = mix(col, vec3(0.200, 0.162, 0.112) * (0.75 + 0.5 * texture2D(tNoise, vW.xz * 0.47 + vW.y * 0.3).a), sill); wn = normalize(mix(wn, vec3(0.35, 0.94, 0.0), sill));
        }
        #endif
        diffuseColor.rgb = col;
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        float faceDirection = 1.0;
        float lump = (1.0 - mown * 0.7) * (1.0 - 0.66 * sd * smoothstep(0.50, 0.08, aSunDir.y));
        // The noise comes round again every few metres, which a low sun shows from far off as a net over the hill. So the near bumps die away with distance, and broader ones, turned so that the two never line up, take over.
        float nearB = smoothstep(70.0, 14.0, eye);
        vec2 wide2 = vec2(vW.x * 0.0268 - vW.z * 0.0179, vW.x * 0.0179 + vW.z * 0.0268);
        vec3 dn = vec3(0.0);
        if (nearB > 0.0) dn += vec3(texture2D(tNoise, vW.xz * 0.21).r - 0.5, 0.0, texture2D(tNoise, vW.zx * 0.21 + 0.5).r - 0.5) * nearB;
        if (nearB < 1.0) dn += vec3(texture2D(tNoise, wide2).r - 0.5, 0.0, texture2D(tNoise, wide2.yx * 1.37 + 0.5).r - 0.5) * (1.0 - nearB) * ${main ? '(0.8 - 0.45 * rockK) * mix(0.22, 1.0, smoothstep(0.72, 0.95, wn.y))' : '0.8'};
        wn = normalize(wn + dn * (0.30 + 0.5 * rockK) * lump + vec3(-dent.x, 0.0, -dent.y) * lump + dent3 * rockK * 0.9);
        #ifdef MAIN
        { // high on Slieve League a low sun over every hummock dappled the next hill like camouflage: from across the gap its grass is lit by the larger shape
          float over = smoothstep(45.0, 120.0, eye) * smoothstep(105.0, 150.0, vW.y) * (1.0 - 0.7 * rockK); if (over > 0.0) { vec2 bq = textureLod(tGround, skTex(vW.xz), 4.0).rg * 2.0 - 1.0; wn = normalize(mix(wn, vec3(bq.x, sqrt(max(0.02, 1.0 - dot(bq, bq))), bq.y), 0.72 * over)); } }
        #endif
        #if NUM_POINT_LIGHTS > 0
        { // a lantern stood on the sand rakes across it: sand hands light on from grain to grain, so its small lumps never go as black as the sum says
          vec3 toL = pointLights[0].position + vViewPosition; wn = normalize(mix(wn, vec3(0.0, 1.0, 0.0), 0.62 * exp(-dot(toL, toL) * 0.05) * min(1.0, pointLights[0].color.r))); }
        #endif
        vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        { // sky in the wet: rock faces, puddled trail and swash line
          vec3 sv = normalize(vW - cameraPosition);
          // sand the sea has just left lies like a sheet of glass: from any way off its dimples are lost and it holds one calm sky
          float glass = 0.94 * sd * smoothstep(2.0, 16.0, distance(vW, cameraPosition));
          vec3 wn2 = normalize(mix(wn, vec3(0.0, 1.0, 0.0), glass));
          vec3 up = normalize(mix(wn2, vec3(0.0, 1.0, 0.0), 0.75));
          float fr = pow(max(1.0 - max(dot(-sv, up), 0.0), 0.0), 4.0);
          // on sand only what the last wave has just left shines, in the hollows of the ripples, and it drains away before the next
          float film = mix(1.0, 0.62 * smoothstep(left.x + 0.05, left.x - 0.05, sea) * (0.35 + 0.65 * left.y) * smoothstep(0.30, 0.62, rip * 0.5 + gr * 0.2 + n2 * 0.3 + 0.1), sd); film = mix(film, 1.25, glaze);
          float shine = max(wet * film * smoothstep(-0.4, 0.0, sea) * smoothstep(0.30, 0.75, wn.y) * 0.85, aSoak * (0.18 + 0.12 * pt) * mix(0.40, 1.0, smoothstep(0.86, 0.97, wn.y))) * (1.0 - 0.72 * rockK * smoothstep(0.97, 0.80, wn.y)); // it runs off a steep place
          if (gloss > 0.02) { // damp clay, wet stone and wet sand catch the sun and hold a dull sky
            vec3 hv = normalize(aSunDir - sv); float hd = max(dot(wn2, hv), 0.0), nl = max(dot(wn, aSunDir), 0.0), fre = 0.04 + 0.96 * pow(1.0 - max(dot(-sv, wn2), 0.0), 5.0);
            // whatever shades the ground shades its shine
            float sunny = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb * aSunCol, vec3(1.0)) * nl * 0.318, 1e-3), 0.0, 1.0) * step(0.02, nl);
            float tight = mix(18.0, 260.0, gloss * gloss);
            outgoingLight += aSunCol * sunny * pow(hd, tight) * (tight + 8.0) * 0.0398 * 0.045 * gloss * nl;
            vec3 rv2 = reflect(sv, normalize(mix(wn2, vec3(0.0, 1.0, 0.0), 0.35))); rv2.y = abs(rv2.y);
            outgoingLight += skAir(rv2) * fre * gloss * mix(0.55, 0.26, pt) * (1.0 - 0.70 * rockK) * sees * skIn.x; // rock is too rough to hold the sky whole
          }
          if (pud > 0.01) {
            float nearP = smoothstep(26.0, 5.0, distance(vW, cameraPosition)), wetAir = max(aStorm * 0.9, aRain), drop = wetAir * (texture2D(tNoise, vW.xz * 1.9 + aTime * 0.9).a - 0.5) * 0.08 * (1.0 - 0.6 * nearP);
            vec2 ring = nearP * wetAir > 0.02 ? skRings(vW.xz) * 0.34 * nearP * wetAir : vec2(0.0);
            vec3 pr = reflect(sv, normalize(vec3((gr - 0.5) * 0.012 + drop + ring.x, 1.0, (n1 - 0.5) * 0.012 - drop + ring.y)));
            pr.y = abs(pr.y);
            // peaty water: from above you look into it, and low down it holds the sky a good deal darker than the sky is, with the banks standing in its near-level reflections
            float bank = smoothstep(0.02, 0.20, pr.y + (n2 - 0.5) * 0.10), road = 1.0 - sd;
            vec3 held = skAir(pr) * mix(vec3(0.85), vec3(0.50, 0.49, 0.46), road); held = mix(held, mix(held, vec3(0.050, 0.056, 0.036) * (0.4 + 0.9 * dot(skAir(vec3(0.0, 1.0, 0.0)), vec3(0.333))), 0.72 * road), 1.0 - bank);
            float brim = mix(1.0, smoothstep(0.30, 0.95, pud), road * (1.0 - farP)); // mud shows through where it thins
            outgoingLight = mix(outgoingLight, held + aSunCol * pow(max(dot(pr, aSunDir), 0.0), 220.0) * 2.0 * brim, pud * brim * (1.0 - 0.70 * farP) * (0.035 + 0.85 * pow(max(1.0 - max(-sv.y, 0.0), 0.0), 4.0)));
          }
          #if NUM_POINT_LIGHTS > 0
          if (pud > 0.01) { // a fire or a lantern stands in the water as a long broken streak
            vec3 lv = normalize(-vViewPosition), ln = normalize((viewMatrix * vec4((gr - 0.5) * 0.10 + (n2 - 0.5) * 0.05, 1.0, (n1 - 0.5) * 0.10, 0.0)).xyz), lr = reflect(lv, ln);
            vec3 lu = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
              vec3 l = pointLights[i].position + vViewPosition; float ld = length(l); l /= ld;
              vec3 dl = lr - l; float vert = dot(dl, lu); float off = length(dl - lu * vert);
              // its picture, drawn out toward the eye; round that a glitter on every ripple, and a warm bloom over the whole pool
              float ls = max(dot(lr, l), 0.0);
              outgoingLight += pointLights[i].color * pud * (exp(-off * off * 260.0 - vert * vert * 9.0) * 0.55 + 0.050 * pow(ls, 60.0) + 0.010 * pow(ls, 9.0)) / (1.0 + 0.03 * ld * ld);
            }
          }
          #endif
          shine = max(shine, under * step(aTide, vW.y) * (0.45 + 0.4 * n1));
          if (shine > 0.0) outgoingLight += skAir(reflect(sv, up)) * fr * shine * 0.8;
          if (pool > 0.01) {
            vec3 rp = reflect(sv, normalize(vec3((gr - 0.5) * 0.03, 1.0, (n1 - 0.5) * 0.03)));
            float pf = 0.10 + 0.90 * pow(max(1.0 - max(-sv.y, 0.0), 0.0), 3.0);
            // small lights living in the pools
            float bio = smoothstep(0.42, 0.75, texture2D(tNoise, vW.xz * 0.23 + aTime * 0.004).r) * (0.75 + 0.25 * sin(aTime * 0.8 + vW.x * 0.6));
            outgoingLight += mix(vec3(0.05, 0.62, 0.52), vec3(0.12, 0.34, 0.95), smoothstep(0.4, 0.6, n1)) * bio * pool * (0.10 + 0.55 * aNight);
            outgoingLight = mix(outgoingLight, skAir(rp) + aSunCol * pow(max(dot(rp, aSunDir), 0.0), 260.0) * 3.0, pf * pool);
          }
          if (uHearth.w > 0.01) { // firelight lies along the ground, warm near to and gone in a few strides
            vec3 fl = uHearth.xyz - vW; float fd = dot(fl, fl);
            if (fd < 200.0) outgoingLight += diffuseColor.rgb * vec3(1.0, 0.40, 0.11) * uHearth.w * (0.30 + 0.70 * max(dot(normalize(wn + vec3(0.0, 1.0, 0.0)), fl * inversesqrt(fd + 1e-4)), 0.0)) * smoothstep(200.0, 60.0, fd) / (0.9 + 0.22 * fd);
          }
        }
        #include <opaque_fragment>`);
  };
  return m;
}

/** The open fire nearest to whoever is looking: where it burns, and how strongly. The ground round it takes its colour. */
export const hearth = { value: new THREE.Vector4(0, -99, 0, 0) };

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
