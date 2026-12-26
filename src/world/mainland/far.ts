import * as THREE from 'three';
import type { Quality } from '../../core/types';
import { shared } from '../atmosphere';
import { ATM } from '../glsl';
import { Noise, clamp, lerp, mulberry, smooth } from '../noise';

const A = new Noise(mulberry(901)), B = new Noise(mulberry(902)), C = new Noise(mulberry(903));
/** Errigal: a cone of pale quartzite, its flanks hollowed, with a shoulder to one side. How high it stands `x`, `z` metres from its top. */
export function errigal(x: number, z: number): number {
  const d = Math.hypot(x, z * 1.16), a = Math.atan2(z, x), rib = 0.10 * Math.sin(a * 5 + 1.3) + 0.06 * Math.sin(a * 11 + d * 0.01), t = clamp(1 - d / (560 * (1 + rib * clamp(d / 260, 0, 1))), 0, 1);
  return 350 * (0.80 * t ** 1.28 + 0.20 * t ** 3) + 90 * Math.exp(-((x + 250) ** 2 + (z - 40) ** 2) / 26000);
}
export const CONE = { x: 2450, z: -760 };
/** The country east of the map, out to the edge of sight. `edge` is how high the map is where the two meet. */
export function country(x: number, z: number, edge: (z: number) => number, cone = true): number {
  const out = Math.max(0, x - 768), n1 = A.fbm(x * 0.0021, z * 0.0021, 4), n2 = B.fbm(x * 0.0062, z * 0.0062, 3);
  const north = -575 - 0.36 * out - 190 * smooth(100, 900, out) * A.at(x * 0.0024, 4.4) + 46 * B.at(x * 0.011, 1.1), south = 742 + 0.30 * out + 150 * smooth(100, 800, out) * B.at(x * 0.0026, 9.1) + 40 * A.at(x * 0.012, 2.1);
  const inn = Math.min(z - north, south - z);
  // ranges with rounded backs, higher inland, bog and green country between them
  const range = 0.5 + 0.62 * C.fbm(x * 0.00125 + 3, z * 0.0021 - 1, 4) + 0.10 * (C.ridged(x * 0.003, z * 0.004, 3) - 0.5), up = smooth(40, 620, inn);
  let h = 26 + 34 * smooth(20, 260, inn) + 18 * n1 + (70 + 210 * smooth(200, 1900, out)) * smooth(0.30, 1.05, range) * up + 14 * n2;
  if (cone) h = Math.max(h, errigal(x - CONE.x, z - CONE.z) + 30 * smooth(0, 200, inn));
  h = lerp(-14, h, smooth(-26, 26, inn));
  return Math.abs(z) < 766 ? lerp(edge(z) - 0.6, h, smooth(0, 330, out)) : h;
}
/** The hills of Sligo over the bay: Benbulben's flat top and sheer rim, and Truskmore behind it. */
function sligo(x: number, z: number): number {
  const u = x - 520, v = z - 3150, table = (cx: number, cz: number, w: number, d: number, H: number) => { const e = Math.max(Math.abs(u - cx) / w, Math.abs(v - cz) / d) + 0.10 * A.at(x * 0.006, z * 0.006); return H * (0.62 * smooth(1.12, 0.98, e) + 0.38 * smooth(1.75, 1.05, e)); };
  return -16 + Math.max(table(0, 0, 330, 200, 236), table(640, 120, 420, 230, 262), table(-760, 160, 170, 130, 120)) + 26 * smooth(1500, 800, Math.abs(u - 100)) * smooth(420, 160, Math.abs(v)) + 6 * B.fbm(x * 0.008, z * 0.008, 2);
}

/** A sheet of land over a grid of lines, painted by height and steepness. Only ever seen from far off. */
export function relief(xs: number[], zs: number[], high: (x: number, z: number) => number, pale: (x: number, z: number) => [number, number] = () => [0, 0]): THREE.BufferGeometry {
  const W = xs.length, H = zs.length, pos = new Float32Array(W * H * 3), col = new Float32Array(W * H * 3), idx: number[] = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = j * W + i; pos[o * 3] = xs[i]; pos[o * 3 + 1] = high(xs[i], zs[j]); pos[o * 3 + 2] = zs[j]; [col[o * 3], col[o * 3 + 1]] = pale(xs[i], zs[j]); }
  // how far down in a glen or out on a spur each point is, over a couple of hundred metres, against its own slope
  const mean = (i: number, j: number) => { let v = 0, n = 0; for (const [a, c] of [[2, 0], [0, 2], [2, 2], [2, -2]]) { const o1 = (j + c) * W + i + a, o2 = (j - c) * W + i - a; if (i >= a && i + a < W && j >= Math.abs(c) && j + Math.abs(c) < H) { v += pos[o1 * 3 + 1] + pos[o2 * 3 + 1]; n += 2; } } return n ? v / n : pos[(j * W + i) * 3 + 1]; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = j * W + i, span = (xs[Math.min(W - 1, i + 2)] - xs[Math.max(0, i - 2)]) * 0.10 + 1; col[o * 3 + 2] = clamp((pos[o * 3 + 1] - mean(i, j)) / span, -1, 1); }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, y = [a, a + 1, a + W, a + W + 1].map((q) => pos[q * 3 + 1]); if (Math.max(...y) < -4) continue; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPale', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
/** The air over the sound is clearer than the haze close to would have it, on a fair day, or three ranges would be one flat shape. What lies in it lies low. */
const AIR = /* glsl */ `
vec4 skFarAir(vec3 way, float y) {
  float thick = clamp(max(aStorm * 1.6, max(aMist.x * 400.0, aSquall.w * 100.0)), 0.0, 1.0);
  float L = length(way), far = smoothstep(2100.0, 3500.0, L); vec4 f = skHaze(cameraPosition, cameraPosition + way * mix(0.34 + 0.16 * far, 1.0, thick));
  f.w = max(f.w, 0.46 * far * (1.0 - thick)); // and each range stands paler and bluer than the one before it
  f.rgb *= mix(vec3(1.0), vec3(0.74, 0.86, 1.02), (0.45 + 0.55 * far) * (1.0 - thick));
  f.w = max(f.w, f.w + (0.90 - f.w) * 0.55 * smoothstep(90.0, 0.0, y) * smoothstep(900.0, 3200.0, L));
  return f;
}`;
/** Grass, heather, bog and bare rock at a distance. With `melt`, what the haze has nearly swallowed goes altogether, so a storm hides it instead of cutting its shape out of the clouds. */
export function farMaterial(melt = false, low = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ transparent: melt }); m.customProgramCacheKey = () => (melt ? 'farmelt' : 'farland') + (low ? '1' : '');
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = shared.tNoise;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPale; varying vec3 vF, vFn; varying float vPale, vRound, vSpur;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vF = position; vFn = normal; vPale = aPale.x; vRound = aPale.y; vSpur = aPale.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vF, vFn; varying float vPale, vRound, vSpur;\n${ATM}\n${melt ? AIR : ''}`).replace('#include <color_fragment>', /* glsl */ `
      vec3 fn = normalize(vFn); float a4 = texture2D(tNoise, vF.xz * 0.061).g, a5 = texture2D(tNoise, vF.xz * 0.23).g, a1 = texture2D(tNoise, vF.xz * 0.0031).r + (a4 - 0.5) * 0.16, a2 = texture2D(tNoise, vF.xz * 0.0127).r + (a4 - 0.5) * 0.30 + (a5 - 0.5) * 0.16, a3 = texture2D(tNoise, vec2(dot(vF.xz, vec2(0.8, 0.6)) * 0.017, vF.y * 0.0045)).r;
      vec3 land = mix(vec3(0.115, 0.160, 0.050), vec3(0.185, 0.165, 0.075), smoothstep(0.24, 0.76, a1 + 0.0009 * vF.y));
      land = mix(land, vec3(0.125, 0.085, 0.085), 0.60 * smoothstep(0.42, 0.78, a2 + 0.0004 * vF.y)); land *= 0.82 + 0.36 * a2;
      float bare = smoothstep(0.86, 0.62, fn.y + (a3 - 0.5) * 0.34 + (a4 - 0.5) * 0.16);
      land = mix(land, mix(vec3(0.150, 0.140, 0.130), vec3(0.250, 0.232, 0.212), a3), bare);
      a3 = mix(a3, texture2D(tNoise, vec2(vRound * 0.55, vF.y * 0.0016)).r * 0.65 + a2 * 0.35, vPale); // the scree runs straight down from the top
      float scree = vPale * smoothstep(0.30, 0.62, vPale * 0.75 + (a3 - 0.42) * 0.9);
      land = mix(land, vec3(0.42, 0.395, 0.385) * (0.72 + 0.5 * a3), scree);
      land = mix(land, vec3(0.36, 0.31, 0.21), smoothstep(5.0, 1.5, vF.y) * (1.0 - bare));
      // glens lie in their own shade and spurs stand out of it, whichever way the light comes
      land *= clamp(1.0 + vSpur * 0.85, 0.42, 1.45);
      ${melt ? 'land *= mix(0.50, 1.22, skCloudShadow(vF.xz * 0.8 + 400.0)); // patches of sun go over them with the clouds' : ''}
      diffuseColor.rgb = land;`).replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
      { // burns and gullies, too small for the mesh
        vec2 g0 = vF.xz * 0.0075 + 0.2, g1 = vF.xz * 0.021 + 0.6; vec3 dn = vec3(texture2D(tNoise, g0).r - texture2D(tNoise, g0 + vec2(0.06, 0.0)).r, 0.0, texture2D(tNoise, g0).r - texture2D(tNoise, g0 + vec2(0.0, 0.06)).r) * 2.2
          ${low ? '' : `+ vec3(texture2D(tNoise, g1).r - texture2D(tNoise, g1 + vec2(0.06, 0.0)).r, 0.0, texture2D(tNoise, g1).r - texture2D(tNoise, g1 + vec2(0.0, 0.06)).r) * 1.5`};
        normal = normalize(normal + (viewMatrix * vec4(dn * (0.35 + 1.3 * (1.0 - fn.y)) * (1.0 - 0.75 * vPale), 0.0)).xyz); }`);
    if (melt) s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', /* glsl */ `
      { vec3 way = (vec4(vFogView, 0.0) * viewMatrix).xyz; vec4 air = skFarAir(way, vF.y);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, air.rgb, air.w); gl_FragColor.a = 1.0 - smoothstep(0.84, 0.96, air.w); }`);
  };
  return m;
}
const lines = (a: number, b: number, n: number, bend = 1) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * (k / n) ** bend);

/** What lies past the edge of the mainland's map: the country to the east with Errigal in it, and Sligo over the water. */
export class Far {
  readonly object = new THREE.Group();
  constructor(quality: Quality, heightAt: (x: number, z: number) => number) {
    const k = quality === 'low' ? 0.55 : quality === 'medium' ? 0.8 : 1, n = (v: number) => Math.round(v * k), m = farMaterial();
    const edge = (z: number) => heightAt(764, z), cone = (x: number, z: number): [number, number] => [smooth(60, 200, errigal(x - CONE.x, z - CONE.z)), Math.abs(Math.atan2(z - CONE.z, x - CONE.x))];
    this.object.add(new THREE.Mesh(relief(lines(764, 3500, n(96), 1.55), lines(-1900, 1900, n(150)), (x, z) => country(x, z, edge), cone), m));
    this.object.add(new THREE.Mesh(relief(lines(-800, 2100, n(100)), lines(2700, 3600, n(34)), sligo), m));
    this.object.name = 'far';
  }
  dispose() { this.object.traverse((o) => { const q = o as THREE.Mesh; q.geometry?.dispose(); (q.material as THREE.Material)?.dispose(); }); }
}
