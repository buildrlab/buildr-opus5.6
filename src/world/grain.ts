import * as THREE from 'three';
import type { Quality } from '../core/types';
import { shared } from './atmosphere';

/**
 * What the ground is made of, close to. Five tiles are drawn once on the graphics card when the world is
 * built, stone by stone and blade by blade: a trodden way, turf, rock, sand and shingle. Each keeps its colour and
 * height, and from the height its slope, how rough it is and how much sky its hollows see. The land then
 * reads them like photographs, which costs less than working the stones out again in every frame.
 */

/** Metres one tile covers: way, turf, rock, sand, shingle */
export const GRAIN_SIZE = [3.4, 2.1, 4.6, 2.6, 2.3] as const;

const COMMON = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform sampler2D tNoise;
vec3 h3(vec2 c) { vec3 p = fract(c.xyx * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yzz) * p.zyx); }
vec4 nz(vec2 p) { return textureLod(tNoise, p, 0.0); }
/** Broken stones set in cells of a grid that repeats. Gives height (0 where there is none), a number for each stone, and how far out from its middle. */
vec4 stones(vec2 uv, float n, float much, float seed, float rough) {
  vec2 q = uv * n, id = floor(q), f = q - id; vec4 best = vec4(0.0, 0.0, 9.0, 0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)), c = mod(id + o, n) + seed * 61.0; vec3 a = h3(c), b = h3(c + 17.7);
    if (a.z > much) continue;
    vec2 d = f - o - 0.5 - (a.xy - 0.5) * 0.8;
    float t = b.x * 6.283, r = 0.20 + 0.32 * b.y * b.y; d = mat2(cos(t), -sin(t), sin(t), cos(t)) * d; d.y *= 1.0 + 0.7 * b.z;
    // a stone is what is left when flat faces have been knocked off it
    float e = length(d) * 0.72;
    for (int k = 0; k < 6; k++) { float w = (float(k) + 0.55 * fract(b.x * 7.0 + float(k) * 0.618)) * 1.0472; e = max(e, dot(d, vec2(cos(w), sin(w))) * (0.86 + 0.26 * fract(b.z * 5.0 + float(k) * 0.37))); }
    e = (e + rough * (nz(uv * 2.0 + a.xy).a - 0.5) * 0.06) / r;
    if (e < 1.0) {
      // rounded shoulder, a flat top that tips one way
      float h = r * (sqrt(max(0.0, 1.0 - pow(e, 3.2))) * (0.62 + 0.4 * a.x) + dot(d, a.xy - 0.5) * 0.9);
      if (h > best.x) best = vec4(h, b.z, e, a.y);
    } else if (best.x == 0.0) best.z = min(best.z, e);
  }
  return best;
}
/** The same, worn round by the sea */
vec4 cobble(vec2 uv, float n, float seed, float much) {
  vec2 q = uv * n, id = floor(q), f = q - id; vec4 best = vec4(0.0, 0.0, 9.0, 0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)), c = mod(id + o, n) + seed * 61.0; vec3 a = h3(c), b = h3(c + 17.7);
    if (a.z > much) continue;
    vec2 d = f - o - 0.5 - (a.xy - 0.5) * 0.7; float t = b.x * 6.283, r = 0.30 + 0.24 * b.y; d = mat2(cos(t), -sin(t), sin(t), cos(t)) * d; d.y *= 1.0 + 0.6 * b.z;
    float e = pow(pow(abs(d.x), 2.4) + pow(abs(d.y), 2.4), 0.4167) * (1.0 + 0.08 * sin(atan(d.y, d.x + 1e-5) * 3.0 + b.y * 40.0)) / r;
    if (e < 1.0) { float h = r * sqrt(1.0 - e * e) * (0.7 + 0.3 * a.x); if (h > best.x) best = vec4(h, b.z, e, a.y); } else if (best.x == 0.0) best.z = min(best.z, e);
  }
  return best;
}
/** Rock split by the frost: how far from the nearest split, how the block tips, and a number for it */
vec4 split(vec2 uv, float n, float seed) {
  vec2 q = uv * n, id = floor(q), f = q - id, r1 = vec2(0.0); float d1 = 9.0; vec3 who = vec3(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)); vec3 a = h3(mod(id + o, n) + seed * 31.0); vec2 r = o + a.xy * 0.9 + 0.05 - f; float d = dot(r, r); if (d < d1) { d1 = d; r1 = r; who = a; } }
  float e = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 o = vec2(float(i), float(j)); vec3 a = h3(mod(id + o, n) + seed * 31.0); vec2 r = o + a.xy * 0.9 + 0.05 - f; if (dot(r - r1, r - r1) > 1e-4) e = min(e, dot(0.5 * (r + r1), normalize(r - r1))); }
  return vec4(e, dot(r1, who.yx - 0.5), 0.0, who.z);
}
/** Blades and stalks lying every way: height, number, along, across */
vec4 blades(vec2 uv, float n, float seed, float len, float wide) {
  vec2 q = uv * n, id = floor(q), f = q - id; vec4 best = vec4(-1.0, 0.0, 0.0, 0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) for (int k = 0; k < 2; k++) {
    vec2 o = vec2(float(i), float(j)), c = mod(id + o, n) + seed * 53.0 + float(k) * 211.0; vec3 a = h3(c), b = h3(c + 9.1);
    vec2 d = f - o - a.xy; float t = b.x * 6.283; d = mat2(cos(t), -sin(t), sin(t), cos(t)) * d;
    float l = len * (0.6 + 0.6 * b.y), u = clamp(d.x / l * 0.5 + 0.5, 0.0, 1.0);
    d.y += (b.z - 0.5) * 0.7 * (u - 0.5) * (u - 0.5) * 4.0 * l; // it curls
    float w = wide * (1.0 - u * u * 0.85), s = abs(d.y) / w;
    if (abs(d.x) < l && s < 1.0) { float h = a.z * 0.75 + 0.25 * sin(u * 3.14) - s * s * 0.10; if (h > best.x) best = vec4(h, b.y, u, d.y / w); }
  }
  return best;
}
/** Which stone lies uppermost here, 0..1; 1 where there is only grit */
float which0 = 1.0;
/** Colour (square root of it) and height of one tile */
vec4 tile(vec2 uv, int kind) {
  vec3 c; float h;
  float a1 = nz(uv).r, a2 = nz(uv * 2.0 + 0.31).r, a3 = nz(uv * 5.0 + 0.17).r, a4 = nz(uv * 2.0).a, ri = nz(uv * 2.0 + 0.7).g, r2 = nz(uv * 6.0 + 0.2).g;
  if (kind == 0) {
    // clay packed by feet and wheels, washed out in the low places so that grit shows
    float mud = (a1 - 0.5) * 0.10 + (a2 - 0.5) * 0.09 + (a3 - 0.5) * 0.040 + (a4 - 0.5) * 0.016 + (r2 - 0.6) * 0.016;
    c = mix(vec3(0.150, 0.112, 0.078), vec3(0.285, 0.232, 0.172), smoothstep(-0.055, 0.06, mud + (a4 - 0.5) * 0.05));
    c *= 0.80 + 0.40 * nz(uv * 4.0).a; h = mud;
    float gritty = smoothstep(0.42, 0.62, a2 * 0.6 + a3 * 0.4);
    for (int k = 0; k < 4; k++) {
      float n = k == 0 ? 74.0 : k == 1 ? 39.0 : k == 2 ? 17.0 : 8.0;
      vec4 s = stones(uv, n, k == 0 ? 0.30 + 0.62 * gritty : k == 1 ? 0.22 + 0.42 * gritty : k == 2 ? 0.34 : 0.30, float(k) + 1.0, 1.0);
      float top = mud * 0.75 + s.x * 2.2 / n * (k == 3 ? 0.66 : 1.0) - (k > 1 ? 0.010 : 0.004); // sunk to the shoulders
      float on = smoothstep(-0.0016, 0.0016, top - h) * step(0.0001, s.x);
      // clay is dark and damp where it meets a stone
      if (k > 0) c *= 1.0 - (1.0 - on) * 0.42 * smoothstep(1.35, 1.0, s.z);
      vec3 g = mix(vec3(0.165, 0.165, 0.170), vec3(0.360, 0.345, 0.315), s.y);
      g = mix(g, vec3(0.300, 0.225, 0.165), step(0.80, s.w)); g = mix(g, vec3(0.46, 0.445, 0.41), step(0.95, s.y) * 0.5);
      g *= 0.72 + 0.56 * nz(uv * 3.0 + s.w).a; g = mix(g, c * 1.1, 0.50 * smoothstep(0.55, 1.0, s.z)); // mud dried on it
      c = mix(c, g, on); h = mix(h, top, on);
    }
    h = h * 3.2 + 0.40;
  } else if (kind == 1) {
    // looking down into cropped turf: earth, moss, then blades laid over one another
    float moss = smoothstep(0.50, 0.66, a2 * 0.5 + ri * 0.35 + a3 * 0.15);
    c = mix(vec3(0.030, 0.026, 0.016), vec3(0.085, 0.120, 0.022), moss * (0.5 + 0.8 * a4)); h = 0.05 + 0.16 * moss * (0.5 + a4) + (a3 - 0.5) * 0.12;
    for (int k = 0; k < 4; k++) {
      float n = k == 0 ? 26.0 : k == 1 ? 33.0 : k == 2 ? 43.0 : 52.0, lift = 0.10 + 0.17 * float(k);
      vec4 b = blades(uv, n, float(k) + 1.0, 0.92, k == 3 ? 0.085 : 0.105);
      if (b.x < 0.0) continue;
      float top = lift + b.x * 0.34 + (a2 - 0.5) * 0.42 + (a3 - 0.5) * 0.20;
      if (top < h) continue;
      float r = fract(b.y * 17.0 + float(k) * 0.37);
      vec3 g = mix(vec3(0.075, 0.108, 0.026), vec3(0.165, 0.200, 0.060), fract(r * 5.3)); g = mix(g, vec3(0.330, 0.265, 0.140), step(0.80, r)); g = mix(g, vec3(0.120, 0.078, 0.040), step(0.94, r));
      g *= (0.42 + 0.80 * b.x) * (0.84 + 0.22 * b.w) * (0.62 + 0.5 * smoothstep(0.0, 0.5, b.z)); // rooted in the dark
      c = g; h = top;
    }
  } else if (kind == 2) {
    // limestone weathered by salt and frost: split into blocks and flakes, pitted, with crusts of lichen
    vec2 wq = uv + (vec2(nz(uv * 2.0).r, nz(uv * 2.0 + 0.4).r) - 0.5) * 0.11 + (vec2(a3, nz(uv * 5.0 + 0.6).r) - 0.5) * 0.020;
    vec4 big = split(wq, 4.0, 21.0), small = split(wq + 0.13, 11.0, 27.0);
    float n3 = nz(uv * 3.0).a, n4 = nz(uv * 4.0 + 0.3).a, some = smoothstep(0.35, 0.62, nz(uv + 0.2).r);
    float cut = smoothstep(0.060, 0.012, big.x) * smoothstep(0.30, 0.50, big.w + a2 * 0.3), hair = smoothstep(0.075, 0.015, small.x) * some * step(0.35, small.w), pits = smoothstep(0.60, 0.74, n3) * smoothstep(0.42, 0.62, ri);
    h = 0.46 + (big.w - 0.5) * 0.20 + big.y * 0.32 + ((small.w - 0.5) * 0.10 + small.y * 0.16) * some + (a1 - 0.5) * 0.20 + (a2 - 0.5) * 0.16 + (a3 - 0.5) * 0.10 + (a4 - 0.5) * 0.050 + (n4 - 0.5) * 0.022 - cut * 0.22 - hair * 0.08 - pits * 0.045;
    float l = 0.25 * (0.86 + 0.30 * (big.w - 0.5) + 0.16 * (small.w - 0.5) + 0.40 * (a2 - 0.5) + 0.40 * (a3 - 0.5) + 0.40 * (n4 - 0.5) + 0.40 * (a4 - 0.5));
    c = l * mix(vec3(0.97, 0.98, 1.03), vec3(1.06, 1.0, 0.90), smoothstep(0.35, 0.65, nz(uv * 3.0).r)); c *= 1.0 - 0.62 * cut - 0.40 * hair - 0.24 * pits;
    float crust = smoothstep(0.545, 0.60, a2 * 0.40 + a3 * 0.36 + a4 * 0.24 + 0.05 * (n4 - 0.5));
    c = mix(c, vec3(0.350, 0.350, 0.310) * (0.75 + 0.5 * a4), crust * 0.62); h += crust * 0.014;
    c = mix(c, vec3(0.100, 0.105, 0.092), smoothstep(0.56, 0.62, nz(uv * 3.0 + 0.55).r * 0.55 + nz(uv * 2.0 + 0.8).a * 0.45) * 0.50);
  } else if (kind == 4) {
    // sea-rolled stones lying three deep, damp grit between them
    c = vec3(0.085, 0.078, 0.070) * (0.6 + 0.8 * nz(uv * 4.0).a); h = 0.06 + (a4 - 0.5) * 0.08;
    for (int k = 0; k < 4; k++) {
      float n = k == 0 ? 31.0 : k == 1 ? 21.0 : k == 2 ? 15.0 : 10.0;
      vec4 s = cobble(uv, n, float(k) + 31.0, k == 3 ? 0.42 : k == 2 ? 0.62 : 0.92);
      float top = 0.04 + 0.10 * float(k) + s.x * 5.2 / n; if (s.x <= 0.0) { c *= 1.0 - 0.45 * smoothstep(1.35, 1.0, s.z); continue; }
      if (top < h) continue;
      vec3 g = mix(vec3(0.125, 0.130, 0.145), vec3(0.330, 0.320, 0.295), s.y); g = mix(g, vec3(0.270, 0.180, 0.140), step(0.84, s.w)); g = mix(g, vec3(0.50, 0.48, 0.45), step(0.92, s.y));
      float vein = smoothstep(0.90, 0.97, nz(uv * 4.0 + s.w * 7.0).g) * step(0.5, fract(s.w * 9.0));
      g = mix(g, vec3(0.52, 0.50, 0.47), vein * 0.6) * (0.80 + 0.40 * nz(uv * 3.0 + s.y).a);
      c = g * (1.0 - 0.25 * s.z * s.z); h = top; which0 = 0.24 * (3.0 - float(k) + fract(s.w * 13.7 + s.y * 5.1)); // the great ones on top are the last to go, so each that is left is whole
    }
  } else {
    // sand the wind has combed, with grit, broken shell and a few pebbles
    float wav = uv.y * 17.0 + uv.x * 5.0 + (a1 - 0.5) * 0.8 + (a2 - 0.5) * 0.45, s = fract(wav), rip = smoothstep(0.0, 0.66, s) * smoothstep(1.0, 0.66, s), much = smoothstep(0.34, 0.60, nz(uv + 0.6).r);
    float g1 = nz(uv * 3.0).a, g2 = nz(uv * 4.0 + 0.3).a;
    h = 0.35 + rip * 0.15 * much + (a1 - 0.5) * 0.34 + (a2 - 0.5) * 0.20 + (a3 - 0.5) * 0.09 + (g1 - 0.5) * 0.020 + (g2 - 0.5) * 0.024;
    c = vec3(0.25) * (0.88 + 0.16 * rip * much + 0.32 * (g1 - 0.5) + 0.42 * (g2 - 0.5) + 0.24 * (a3 - 0.5));
    c = mix(c, vec3(0.115, 0.105, 0.095), smoothstep(0.66, 0.76, nz(uv * 4.0 + 0.7).a) * 0.6 * (1.0 - rip * 0.7)); // dark grains gather in the troughs
    for (int k = 0; k < 2; k++) {
      vec4 t = stones(uv, k == 0 ? 61.0 : 23.0, k == 0 ? 0.13 : 0.055, float(k) + 11.0, 0.3);
      float top = h + t.x * (k == 0 ? 0.10 : 0.26) - 0.012, on = step(0.0001, t.x);
      c *= 1.0 - (1.0 - on) * 0.28 * smoothstep(1.5, 1.0, t.z);
      c = mix(c, t.y > 0.55 ? vec3(0.44, 0.41, 0.37) : mix(vec3(0.10, 0.10, 0.11), vec3(0.24, 0.20, 0.165), t.w), on); h = mix(h, top, on);
    }
  }
  return vec4(sqrt(clamp(c, 0.0, 1.0)), h);
}`;

const FIRST = `${COMMON}
uniform int uKind;
void main() { if (uKind == 5) { tile(vUv, 4); gl_FragColor = vec4(which0); } else gl_FragColor = tile(vUv, uKind); }`;
/** Colour and height as bytes */
const COLOUR = /* glsl */ `precision highp float; varying vec2 vUv; uniform sampler2D tFrom;
void main() { gl_FragColor = clamp(textureLod(tFrom, vUv, 0.0), 0.0, 1.0); }`;
/** Slope of the height, how rough, how much sky */
const SLOPE = /* glsl */ `precision highp float; varying vec2 vUv; uniform sampler2D tFrom, tId; uniform float uPx; uniform vec4 uMake;
float H(vec2 o) { return textureLod(tFrom, vUv + o * uPx, 0.0).a; }
void main() {
  float h = H(vec2(0.0));
  vec2 g = vec2(H(vec2(1.0, 0.0)) - H(vec2(-1.0, 0.0)), H(vec2(0.0, 1.0)) - H(vec2(0.0, -1.0))) * uMake.x / (2.0 * uPx);
  float dark = 0.0;
  for (int i = 0; i < 24; i++) { float r = (float(i) + 0.5) / 24.0, a = float(i) * 2.39996; dark += max(0.0, H(vec2(cos(a), sin(a)) * r * uMake.y / uPx) - h - 0.01 * r); }
  g = g / sqrt(1.0 + dot(g, g) * 0.35);
  gl_FragColor = vec4(clamp(g * 0.25 + 0.5, 0.0, 1.0), uMake.w < 0.0 ? textureLod(tId, vUv, 0.0).r : clamp(uMake.w + 0.25 * (0.5 - h), 0.0, 1.0), clamp(1.0 - dark / 24.0 * uMake.z, 0.0, 1.0));
}`;
/** for each tile: height against width, reach and strength of the hollows' shade, roughness; the shingle has the numbers of its stones there instead */
const MAKE = [[0.052, 0.012, 9.0, 0.62], [0.018, 0.014, 3.6, 0.85], [0.060, 0.016, 7.0, 0.70], [0.045, 0.012, 7.0, 0.80], [0.040, 0.016, 5.0, -1]] as const;

export class Grain {
  /** rgb: square root of the colour; a: height */
  readonly tGrain = shared.tGrain;
  /** rg: slope; b: roughness, or which stone; a: sky seen */
  readonly tGrainN = shared.tGrainN;
  private targets: THREE.WebGLArrayRenderTarget[];

  constructor(r: THREE.WebGLRenderer, quality: Quality) {
    const S = quality === 'low' ? 512 : 1024;
    const make = () => {
      const t = new THREE.WebGLArrayRenderTarget(S, S, 5, { depthBuffer: false, generateMipmaps: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      t.texture.anisotropy = quality === 'high' ? 4 : 2;
      return t;
    };
    this.targets = [make(), make()];
    const temp = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const ids = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', base = { vertexShader, depthTest: false, depthWrite: false };
    const uKind = { value: 0 }, tFrom = { value: temp.texture }, uMake = { value: new THREE.Vector4() };
    const first = new THREE.ShaderMaterial({ ...base, fragmentShader: FIRST, uniforms: { tNoise: shared.tNoise, uKind } });
    const colour = new THREE.ShaderMaterial({ ...base, fragmentShader: COLOUR, uniforms: { tFrom } });
    const slope = new THREE.ShaderMaterial({ ...base, fragmentShader: SLOPE, uniforms: { tFrom, tId: { value: ids.texture }, uPx: { value: 1 / S }, uMake } });
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), first);
    q.frustumCulled = false; scene.add(q);
    const old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    uKind.value = 5; q.material = first; r.setRenderTarget(ids); r.render(scene, cam);
    for (let k = 0; k < 5; k++) {
      uKind.value = k; uMake.value.fromArray(MAKE[k]);
      q.material = first; r.setRenderTarget(temp); r.render(scene, cam);
      q.material = colour; r.setRenderTarget(this.targets[0], k); r.render(scene, cam);
      q.material = slope; r.setRenderTarget(this.targets[1], k); r.render(scene, cam);
    }
    r.setRenderTarget(old);
    r.shadowMap.autoUpdate = auto;
    temp.dispose(); ids.dispose(); first.dispose(); colour.dispose(); slope.dispose(); q.geometry.dispose();
    this.tGrain.value = this.targets[0].texture;
    this.tGrainN.value = this.targets[1].texture;
  }
  dispose() { this.targets.forEach((t) => t.dispose()); }
}

/** Reading a tile. Each place chooses between two layings of it, turned and shifted, so no pattern repeats; the taller of the two shows. */
export const GRAIN = /* glsl */ `
uniform highp sampler2DArray tGrain; uniform highp sampler2DArray tGrainN;
struct Bit { vec3 c; float h; vec2 s; float r; float o; };
/** m: metres; mx, my: how m changes from one pixel to the next */
Bit skGrain(vec2 m, vec2 mx, vec2 my, float kind, float size, float pick) {
  vec2 u = m / size, v = vec2(u.x * 0.777 - u.y * 0.629, u.x * 0.629 + u.y * 0.777) * 0.87 + vec2(0.37, 0.71);
  vec2 ux = mx / size, uy = my / size, vx = vec2(ux.x * 0.777 - ux.y * 0.629, ux.x * 0.629 + ux.y * 0.777) * 0.87, vy = vec2(uy.x * 0.777 - uy.y * 0.629, uy.x * 0.629 + uy.y * 0.777) * 0.87;
  float k = smoothstep(0.40, 0.60, pick); vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0), d = vec4(0.0);
  if (k < 1.0) { a = textureGrad(tGrain, vec3(u, kind), ux, uy); b = textureGrad(tGrainN, vec3(u, kind), ux, uy); }
  if (k > 0.0) { c = textureGrad(tGrain, vec3(v, kind), vx, vy); d = textureGrad(tGrainN, vec3(v, kind), vx, vy); d.xy = d.xy * 2.0 - 1.0; d.xy = vec2(d.x * 0.777 + d.y * 0.629, d.y * 0.777 - d.x * 0.629) * 0.5 + 0.5; }
  if (k > 0.0 && k < 1.0) k = smoothstep(-0.10, 0.10, c.a - a.a + (k - 0.5) * 1.1);
  a = mix(a, c, k); b = mix(b, d, k);
  Bit o; o.c = a.rgb * a.rgb; o.h = a.a; o.s = (b.xy - 0.5) * 4.0; o.r = b.z; o.o = b.w;
  return o;
}
`;
