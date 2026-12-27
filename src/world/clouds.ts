import * as THREE from 'three';
import { shared } from './atmosphere';
import { ATM } from './glsl';

/**
 * Clouds are marched properly, with light travelling through them, but into a map of the whole
 * sky a few strips per frame. Two finished maps cross-fade, so they drift smoothly, cost little,
 * and the sea can reflect them for one texture read.
 */
export const CLOUDMAP = /* glsl */ `
uniform sampler2D tCloudA; uniform sampler2D tCloudB; uniform float uCloudMix; uniform vec4 uCloudGone;
/** where in a map to look for what now stands at d: the clouds have moved on since it was drawn */
vec2 skGone(vec3 d, vec2 by) { vec3 e = normalize(vec3(d.xz + by * max(d.y, 0.0), max(d.y, 0.0))).xzy; return e.xz / (1.0 + e.y); }
/** premultiplied colour, a coverage. wob smears the lookup into paint dabs. */
vec4 skCloudAt(vec3 d, float wob) {
  vec2 q = d.xz / (1.0 + max(d.y, 0.0));
  vec2 w = (texture2D(tNoise, q * 1.9).rg - 0.5) * wob;
  return mix(texture2D(tCloudA, (skGone(d, uCloudGone.xy) + w) * 0.5 + 0.5), texture2D(tCloudB, (skGone(d, uCloudGone.zw) + w) * 0.5 + 0.5), uCloudMix);
}
/** The same through a small tent filter, which also averages away the march's dither. */
vec4 skCloudSoft(vec3 d) {
  vec2 q = d.xz / (1.0 + max(d.y, 0.0));
  vec2 w = (texture2D(tNoise, q * 1.9).rg - 0.5) * 0.008, uv = (skGone(d, uCloudGone.xy) + w) * 0.5 + 0.5, ub = (skGone(d, uCloudGone.zw) + w) * 0.5 + 0.5, e = 0.9 / vec2(textureSize(tCloudA, 0));
  vec4 a = texture2D(tCloudA, uv + e) + texture2D(tCloudA, uv - e) + texture2D(tCloudA, uv + vec2(e.x, -e.y)) + texture2D(tCloudA, uv + vec2(-e.x, e.y));
  vec4 b = texture2D(tCloudB, ub + e) + texture2D(tCloudB, ub - e) + texture2D(tCloudB, ub + vec2(e.x, -e.y)) + texture2D(tCloudB, ub + vec2(-e.x, e.y));
  return mix(a, b, uCloudMix) * 0.25;
}
/** For looking straight at: thick in the middle, combed out to wisps at the rim, finer than the map's own texels. */
vec4 skCloudCrisp(vec3 d) {
  // low down a cloud is seen from the side, and the map, which looks up, has only a few texels for all its height: there its outline is heaped by hand
  float low1 = smoothstep(0.42, 0.20, d.y) * smoothstep(0.015, 0.05, d.y) * (1.0 - aStorm), puff = 0.5;
  if (low1 > 0.0) {
    vec2 s1 = vec2(atan(d.z, d.x) * 0.15915494, d.y * 0.24) + aCloudOff * 0.02;
    puff = textureLod(tNoise, s1 * 6.0, 0.0).r * 0.56 + textureLod(tNoise, s1 * 17.0 + 0.3, 0.0).r * 0.30 + textureLod(tNoise, s1 * 43.0 + 0.6, 0.0).r * 0.14;
    d = normalize(vec3(d.x, max(0.004, d.y - (puff - 0.46) * 0.16 * low1 * min(1.0, d.y * 7.0)), d.z));
  }
  vec4 c = skCloudSoft(d);
  if (c.a < 0.004) return vec4(0.0);
  vec2 q = d.xz / (0.35 + max(d.y, 0.0)) + aCloudOff * 0.3;
  float w = texture2D(tNoise, q * 0.9).r - 0.5;
  float n = texture2D(tNoise, q * 1.7 + w * 0.4).r * 0.46 + texture2D(tNoise, q * vec2(4.6, 5.3) + w * 0.6).r * 0.34 + texture2D(tNoise, q * 11.0 + w * 0.8).r * 0.20; // the billows' own channel has creases in it, which came out as threads and torn scraps
  float a = c.a * mix(smoothstep(0.62, 0.30, n - c.a * 0.85 + 0.05), 1.0, smoothstep(0.55, 0.95, c.a)) * smoothstep(0.02, 0.26, c.a); // what is hardly there at all melts, and leaves no scrap
  vec3 col = c.rgb / max(c.a, 0.01);
  col *= 1.0 + low1 * (puff - 0.48) * 0.9; // and its heaps have a lit side and a hollow between
  // light comes straight through where it is thin, most of all round the sun
  float mu = max(dot(d, aDiscDir), 0.0), thin = a * (1.0 - a) * 4.0;
  col += (aHorizonSun * 0.55 + aCloudLit * 0.25) * thin * (0.25 * pow(mu, 4.0) + 1.1 * pow(mu, 24.0)) * aDisc * (1.0 - aStorm);
  return vec4(col * a, a);
}
`;

const frag = (steps: number, lightSteps: number) => /* glsl */ `
${ATM}
precision highp sampler3D;
uniform sampler2D tNoise; uniform sampler3D tHeap;
uniform vec2 uOff; uniform float uPix;
varying vec2 vUv;
const float R = 90000.0;
float shell(float dy, float h) { return sqrt(R * R * dy * dy + 2.0 * R * h + h * h) - R * dy; }
float gBase, gTop, gPix; // gPix: metres covered by one texel of the map at this distance
float dens(vec3 p, float h, float det) {
  vec3 e = vec3((p.xz + uOff * 7000.0) * 0.62, p.y).xzy; // heaps wider than tall
  float lod = log2(gPix / 34.0) + 0.3;
  vec4 n3 = textureLod(tHeap, e / 2200.0, max(0.0, lod));
  // the banks lean and bulge with height, so none is a cut-out pushed upward
  vec2 q = (p.xz + (n3.rg - 0.48) * 1500.0 * h) * 0.00011 + uOff;
  float a = textureLod(tNoise, q * 0.62, 0.0).r, b = textureLod(tNoise, q * 2.1 + 0.31, 0.0).r;
  float big = a * 0.76 + b * 0.24;
  float th = mix(0.66, 0.24, aCover);
  // flat bases, heaped tops
  float heap = mix(0.50, 0.18, aCover) * h * h + 0.10 * h + 0.012;
  float d = min((big - th - 0.01) * 2.0, 0.46) - heap * mix(1.7, 0.75, smoothstep(0.32, 0.68, b));
  if (d < 0.0) return 0.0;
  d -= (1.0 - n3.r) * mix(0.215, 0.24, aStorm) - 0.05;
  if (det > 0.5) d -= (1.0 - textureLod(tHeap, e / 560.0 + 0.37, max(0.0, lod + 2.0)).g) * 0.060 - 0.018;
  return clamp(d * mix(6.0, 11.0, aStorm), 0.0, 1.0) * smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.70, h);
}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) { gl_FragColor = vec4(0.0); return; }
  float y = (1.0 - r2) / (1.0 + r2);
  vec3 d = normalize(vec3(q.x * (1.0 + y), y, q.y * (1.0 + y)));
  gBase = mix(1150.0, 620.0, aStorm); gTop = gBase + mix(680.0, 1200.0, aStorm);
  float t0 = shell(d.y, gBase), t1 = shell(d.y, gTop);
  t1 = min(t1, t0 + 7000.0);
  float dt = (t1 - t0) / float(${steps});
  float t = t0 + dt * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))));
  vec3 L = normalize(vec3(aSunDir.x, max(aSunDir.y, 0.10), aSunDir.z));
  float mu = dot(d, L);
  // forward glow and an even base
  float ph = 0.55 + 1.5 * pow(max(mu, 0.0), 5.0) + 2.2 * pow(max(mu, 0.0), 40.0);
  vec3 sunC = aCloudLit * (0.55 + 0.45 * smoothstep(-0.2, 0.6, mu)) ;
  float T = 1.0, tm = 0.0, tw = 0.0;
  vec3 C = vec3(0.0);
  for (int i = 0; i < ${steps}; i++) {
    vec3 p = d * t;
    gPix = t * uPix;
    float alt = length(vec3(p.x, p.y + R, p.z)) - R;
    float h = (alt - gBase) / (gTop - gBase);
    float a = dens(p, h, 1.0);
    if (a > 0.004) {
      float od = 0.0, s = 130.0;
      vec3 lp = p;
      for (int k = 0; k < ${lightSteps}; k++) {
        lp += L * s;
        float lh = (lp.y - p.y) / (gTop - gBase) + h;
        if (lh < 1.0) od += dens(lp, lh, 0.0) * s;
        s *= 1.9;
      }
      float lit = exp(-od * 0.0055) * 0.75 + exp(-od * 0.0014) * 0.25;
      float powder = 1.0 - 0.55 * exp(-a * 5.0) * (1.0 - max(mu, 0.0));
      float amb = 0.42 + 0.62 * h; // little light finds its way to the underside
      vec3 c = mix(aCloudShade * amb, sunC * (0.75 + 0.35 * ph), clamp(lit * powder, 0.0, 1.0));
      c += aHorizonSun * ph * lit * 0.16 * aDisc * (1.0 - aStorm);
      float ab = 1.0 - exp(-a * dt * mix(0.014, 0.012, aStorm));
      C += T * ab * c;
      tm += T * ab * t; tw += T * ab;
      T *= 1.0 - ab;
      if (T < 0.02) break;
    }
    t += dt;
  }
  float al = 1.0 - T;
  // distance: far banks take on the colour of the air
  float dist = tw > 0.0 ? tm / tw : t0;
  float f = 1.0 - exp(-dist * mix(0.000045, 0.00036, aStorm));
  vec3 air = skAir(d);
  C = mix(C, air * al, f);
  float edge = smoothstep(0.004, 0.07, d.y);
  vec4 o = vec4(C, al) * edge;
  // one bad texel would hang in the sky for a second, so none may be written
  if (!(dot(o, vec4(1.0)) >= 0.0 && dot(o, vec4(1.0)) < 1e4)) o = vec4(air * edge, edge);
  gl_FragColor = vec4(clamp(o.rgb, 0.0, 50.0), clamp(o.a, 0.0, 1.0));
}`;

export class CloudMap {
  readonly uniforms = {
    tCloudA: { value: null as THREE.Texture | null }, tCloudB: { value: null as THREE.Texture | null }, uCloudMix: { value: 0 }, uCloudGone: { value: new THREE.Vector4() },
  };
  private maps: THREE.WebGLRenderTarget[];
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private strip = 0;
  private write = 2;
  private from = 0;
  private to = 1;
  private filled = 0;
  /** where the wind had the clouds when each map was begun */
  private at = [0, 1, 2].map(() => new THREE.Vector2());

  constructor(private renderer: THREE.WebGLRenderer, private size: number, private strips: number, steps: number, lightSteps: number, private heap: THREE.Data3DTexture) {
    this.maps = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uAtm: { value: shared.uAtm.value.slice() }, uOff: { value: new THREE.Vector2() }, uPix: { value: 3.2 / size }, tHeap: { value: heap } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: frag(steps, lightSteps), depthTest: false, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.scene.add(q);
  }

  /** hurry: strips to draw this frame when the clock is running fast */
  update(hurry: boolean) {
    const n = this.filled < 2 ? this.strips : hurry ? Math.max(1, Math.ceil(this.strips / 8)) : 1;
    const r = this.renderer, old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, clear = r.autoClear;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    const h = Math.ceil(this.size / this.strips);
    for (let k = 0; k < n; k++) {
      if (this.strip === 0) {
        // one map is one moment: hold the wind, storm and light still while it is drawn, or strips will not meet
        const A = shared.uAtm.value;
        const held = this.mat.uniforms.uAtm.value as typeof A;
        for (let i = 0; i < A.length; i++) held[i] = A[i];
        (this.mat.uniforms.uOff.value as THREE.Vector2).set(A[32], A[33]); this.at[this.write].set(A[32], A[33]);
      }
      const t = this.maps[this.write];
      t.scissorTest = true;
      t.scissor.set(0, this.strip * h, this.size, h);
      r.setRenderTarget(t);
      r.render(this.scene, this.cam);
      if (++this.strip >= this.strips) {
        this.strip = 0;
        this.filled++;
        const free = this.from;
        this.from = this.to; this.to = this.write; this.write = free;
      }
    }
    r.setRenderTarget(old);
    r.shadowMap.autoUpdate = auto;
    r.autoClear = clear;
    this.uniforms.tCloudA.value = this.maps[this.filled < 2 ? this.to : this.from].texture;
    this.uniforms.tCloudB.value = this.maps[this.to].texture;
    this.uniforms.uCloudMix.value = this.strip / this.strips;
    { const O = shared.uAtm.value, a = this.at[this.filled < 2 ? this.to : this.from], b = this.at[this.to], k = 5.0, lim = (v: number) => Math.max(-0.6, Math.min(0.6, v * k)); // 7 km of sky to a unit, about 1.4 km up
      this.uniforms.uCloudGone.value.set(lim(O[32] - a.x), lim(O[33] - a.y), lim(O[32] - b.x), lim(O[33] - b.y)); }
  }
  /** Draw a whole sky at once: first frame, or a jump cut. */
  prime() { this.filled = 0; this.strip = 0; this.update(false); }
  dispose() { this.maps.forEach((m) => m.dispose()); this.mat.dispose(); this.heap.dispose(); }
}
