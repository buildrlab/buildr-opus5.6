import * as THREE from 'three';
import { ATM, LAND } from './glsl';
import { shared } from './atmosphere';
import { CLOUDMAP, type CloudMap } from './clouds';

const frag = /* glsl */ `
${ATM}
${LAND}
${CLOUDMAP}
varying vec3 vDir;
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 stars(vec3 d) {
  vec3 c = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 90.0 : 170.0;
    vec3 p = d * sc, id = floor(p), f = fract(p) - 0.5;
    float r = h31(id + float(k) * 7.0);
    if (r > 0.965) {
      vec3 o = (vec3(h31(id + 3.1), h31(id + 5.7), h31(id + 9.2)) - 0.5) * 0.6;
      float s = exp(-dot(f - o, f - o) * (k == 0 ? 90.0 : 60.0));
      float tw = 0.75 + 0.25 * sin(aTime * (2.0 + r * 40.0) + r * 900.0);
      c += mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.7), h31(id + 1.7)) * s * tw * (k == 0 ? 1.6 : 0.7) * (0.4 + 3.0 * fract(r * 311.0));
    }
  }
  // the Milky Way, a soft brushed band
  float bd = dot(d, normalize(vec3(0.55, 0.35, -0.76))) * 4.2, band = exp(-bd * bd);
  vec2 q = d.xz / (abs(d.y) + 0.4);
  float n = texture2D(tNoise, q * 0.35).r * texture2D(tNoise, q * 1.1 + 0.2).r;
  c += vec3(0.20, 0.27, 0.45) * band * smoothstep(0.10, 0.55, n) * 0.9;
  return c;
}
float bell(float x) { return tanh(1.2 * x) * 0.886; }
vec3 aurora(vec3 d) {
  float last = 0.0;
  vec3 sum = vec3(0.0);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < AURORA; i++) {
    float h = 0.7 + (float(i) + 0.33 * jit) * (1.65 / float(AURORA));
    vec3 p = d * (h / (d.y + 0.10));
    float t = aTime * 0.012;
    float w = texture2D(tNoise, p.xz * 0.045 + vec2(t, -t * 0.6)).r - 0.5;
    float ribbon = texture2D(tNoise, vec2(p.x * 0.05 + w * 0.8 + t * 0.4, p.z * 0.11 + w * 1.3)).r;
    // the curtain is thinner than a step: average it over the step instead of sampling it
    float x = (ribbon - 0.5) * 24.0, x0 = i == 0 ? x + 0.01 : last, dx = x - x0;
    float line = abs(dx) < 0.02 ? exp(-x * x) : (bell(x) - bell(x0)) / dx;
    last = x;
    float rays = 0.50 + 1.0 * texture2D(tNoise, vec2(p.x * 0.36 + w * 3.0, p.z * 0.36) + t).r;
    float e = (float(i) + 0.33 * jit) / float(AURORA);
    vec3 c = mix(vec3(0.10, 1.0, 0.52), mix(vec3(0.16, 0.55, 1.0), vec3(0.85, 0.25, 0.9), smoothstep(0.5, 1.0, e)), smoothstep(0.15, 0.6, e));
    sum += c * line * rays * exp(-e * 2.4) * smoothstep(0.0, 0.08, e + 0.03);
  }
  return sum * (4.4 / float(AURORA)) * smoothstep(0.03, 0.30, d.y);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 air = skAir(d);
  vec3 c = air;
  float clear = 1.0;
  if (d.y > -0.02) {
    vec4 cl = skCloudSoft(d);
    if (aStorm > 0.02) {
      // the gale's own ceiling: low, torn, streaming downwind over a thin sick band of light
      vec2 g = d.xz / (d.y + 0.16);
      vec2 w = normalize(aWindDir + 1e-3);
      vec2 gs = vec2(dot(g, w) * 0.55, dot(g, vec2(-w.y, w.x))) + aCloudOff * vec2(2.4, 0.0);
      float a = texture2D(tNoise, gs * 0.17).r, b = texture2D(tNoise, gs * 0.46 + a * 0.14).r, e = texture2D(tNoise, gs * 1.25 + b * 0.12).r;
      float torn = a * 0.50 + b * 0.36 + e * 0.16;
      // the light breaks low behind the island, to the north; everything above it is lid
      float back = 0.5 - 0.5 * normalize(d.xz + 1e-4).y; back *= back;
      float lum = dot(aHorizon, vec3(0.3, 0.5, 0.2));
      vec3 band = (vec3(1.15, 1.02, 0.66) * lum * 0.75 + aHorizonSun * 0.25) * mix(0.9, 2.6, back) * (0.55 + 0.75 * exp(-max(d.y, 0.0) * 8.0));
      float lift = d.y + (torn - 0.5) * 0.30;
      float open = smoothstep(mix(0.13, 0.25, back), mix(0.02, 0.10, back), lift);
      vec3 belly = mix(aCloudShade * 0.45, aCloudLit * 0.40, smoothstep(0.34, 0.92, torn + (e - 0.5) * 0.35) * (0.55 + 0.9 * abs(b - 0.5) + 0.5 * (a - 0.5)));
      // torn edges catch the light from under the lid
      belly += band * 0.40 * smoothstep(0.42, 0.05, d.y) * smoothstep(0.48, 0.58, torn) * smoothstep(0.74, 0.60, torn);
      vec3 st = mix(belly, band, open);
      float k = smoothstep(0.25, 0.85, aStorm);
      cl = mix(cl, vec4(st, 1.0), k);
    }
    // nothing stands in front of the last sunrise
    cl *= 1.0 - aFinale * smoothstep(0.80, 0.97, dot(d, aDiscDir)) * (1.0 - aNight);
    clear = 1.0 - cl.a;
    if (aNight > 0.02) c += stars(d) * aNight * (1.0 - smoothstep(0.2, 0.7, aStorm)) * smoothstep(0.0, 0.22, d.y);
    // high mares' tails
    vec2 q = d.xz / (d.y + 0.22);
    float bend = texture2D(tNoise, q * 0.05 + 0.6).r - 0.5;
    vec2 cq = vec2(q.x * 0.9 + q.y * 0.44, q.y * 0.9 - q.x * 0.44) + bend * vec2(0.15, 0.5);
    float ci = texture2D(tNoise, cq * vec2(0.13, 0.20) + aCloudOff * 0.12).b * texture2D(tNoise, q * 0.12 + 0.3).r;
    c = mix(c, mix(aCloudLit, air, 0.35), smoothstep(0.26, 0.50, ci) * 0.20 * smoothstep(0.02, 0.25, d.y) * (1.0 - aStorm));
    float sd = dot(d, aDiscDir), md = dot(d, aMoonDir);
    c += aHorizonSun * smoothstep(0.99955, 0.99985, sd) * 16.0 * aDisc * smoothstep(-0.012, 0.0, d.y);
    c += vec3(0.85, 0.93, 1.0) * smoothstep(0.99962, 0.99978, md) * (1.5 + 1.2 * texture2D(tNoise, d.xy * 9.0).r) * aMoon;
    if (aAurora > 0.01) c += aurora(d) * aAurora;
    c = c * clear + cl.rgb;
    // lightning inside the cloud, brightest where it struck
    if (aFlash > 0.0) {
      vec3 fd = normalize(aFlashPos - cameraPosition);
      float fl = pow(max(dot(normalize(d.xz + 1e-4), normalize(fd.xz + 1e-3)), 0.0), 5.0);
      float bl = texture2D(tNoise, d.xz / (d.y + 0.3) * 0.5).g;
      c += vec3(0.62, 0.74, 1.0) * aFlash * (0.10 + 1.7 * fl * bl) * cl.a;
    }
  }
  // below the horizon the dome only ever shows through haze
  gl_FragColor = vec4(clamp(c, 0.0, 200.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  readonly object: THREE.Mesh;
  constructor(clouds: CloudMap['uniforms'], aurora: number) {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...clouds }, defines: { AURORA: aurora },
      vertexShader: /* glsl */ `varying vec3 vDir; void main() {
        vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.object = new THREE.Mesh(new THREE.IcosahedronGeometry(100, 4), m);
    this.object.frustumCulled = false;
    this.object.renderOrder = 5; // after solid things, so hidden sky costs nothing
    this.object.matrixAutoUpdate = false;
    this.object.name = 'sky';
  }
  dispose() { this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); }
}
