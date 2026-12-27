import * as THREE from 'three';
import { clamp, damp } from './math';
import type { GameState, Quality, World } from './types';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;

/** 13-tap downsample; the first pass also tames single hot pixels that would flicker. */
const DOWN = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform vec2 uTexel; uniform float uFirst;
  // A shader that divides by nothing gives one pixel no number at all; it must not turn into a halo.
  vec3 s(vec2 o) {
    vec3 c = texture2D(tMap, vUv + o * uTexel).rgb;
    float l = c.r + c.g + c.b;
    return l >= 0.0 && l < 3000.0 ? min(c, vec3(24.0)) : vec3(0.0);
  }
  float w(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
  void main() {
    vec3 a = s(vec2(-1.0, -1.0)), b = s(vec2(1.0, -1.0)), c = s(vec2(-1.0, 1.0)), d = s(vec2(1.0, 1.0));
    vec3 e = s(vec2(0.0));
    vec3 f = s(vec2(-2.0, 0.0)), g = s(vec2(2.0, 0.0)), h = s(vec2(0.0, -2.0)), i = s(vec2(0.0, 2.0));
    if (uFirst > 0.5) {
      float wa = w(a), wb = w(b), wc = w(c), wd = w(d), we = w(e);
      vec3 sum = (a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we);
      float l = max(sum.r, max(sum.g, sum.b));
      gl_FragColor = vec4(sum * smoothstep(0.55, 1.5, l), 1.0);
    } else {
      gl_FragColor = vec4((a + b + c + d) * 0.17 + e * 0.12 + (f + g + h + i) * 0.05, 1.0);
    }
  }
`;

const UP = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform sampler2D tSmall; uniform vec2 uTexel; uniform float uSpread;
  void main() {
    vec3 c = vec3(0.0);
    c += texture2D(tSmall, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
    c += texture2D(tSmall, vUv + vec2( 1.0, -1.0) * uTexel).rgb;
    c += texture2D(tSmall, vUv + vec2(-1.0,  1.0) * uTexel).rgb;
    c += texture2D(tSmall, vUv + vec2( 1.0,  1.0) * uTexel).rgb;
    c += 2.0 * texture2D(tSmall, vUv + vec2(0.0, -1.0) * uTexel).rgb;
    c += 2.0 * texture2D(tSmall, vUv + vec2(0.0,  1.0) * uTexel).rgb;
    c += 2.0 * texture2D(tSmall, vUv + vec2(-1.0, 0.0) * uTexel).rgb;
    c += 2.0 * texture2D(tSmall, vUv + vec2( 1.0, 0.0) * uTexel).rgb;
    c += 4.0 * texture2D(tSmall, vUv).rgb;
    gl_FragColor = vec4(mix(texture2D(tMap, vUv).rgb, c / 16.0, uSpread), 1.0);
  }
`;

/** Sky brightness smeared away from the sun; land in front of it cuts the shafts. */
const SHAFTS = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform sampler2D tDepth; uniform vec2 uSun; uniform float uAspect;
  float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec2 step = (uSun - vUv) / 28.0 * 0.92;
    vec2 p = vUv + step * hash(gl_FragCoord.xy);
    vec3 sum = vec3(0.0);
    float weight = 1.0;
    for (int i = 0; i < 28; i++) {
      float sky = step2(p);
      vec2 d = (p - uSun) * vec2(uAspect, 1.0);
      sum += min(texture2D(tMap, p).rgb, vec3(6.0)) * sky * weight * exp(-dot(d, d) * 7.0);
      weight *= 0.955;
      p += step;
    }
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`.replace('void main()', /* glsl */ `
  float step2(vec2 p) {
    if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return 0.0;
    return step(0.99999, texture2D(tDepth, p).r);
  }
  void main()`);

/**
 * Contact shadow: how much of the sky each spot can see past the things right next to it.
 * Works from depth alone, at half size. x is the light left, y the distance, which the blur needs,
 * z the sun left after a short walk toward it, which finds what the shadow map is too coarse for.
 */
const OCCLUSION = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDepth; uniform vec2 uTexel; uniform vec2 uProj; uniform vec2 uRange; uniform float uPixels; uniform vec3 uToSun;
  float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float far(vec2 uv) {
    float d = texture2D(tDepth, uv).r * 2.0 - 1.0;
    return 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - d * (uRange.y - uRange.x));
  }
  vec3 place(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uProj * z, -z); }
  void main() {
    float z = far(vUv);
    if (z > 170.0) { gl_FragColor = vec4(1.0, z, 1.0, 1.0); return; }
    vec3 p = place(vUv, z);
    vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
    float l = far(vUv - dx), r = far(vUv + dx), b = far(vUv - dy), t = far(vUv + dy);
    // The nearer neighbour on each side lies on the same surface more often than not.
    vec3 ex = abs(l - z) < abs(r - z) ? p - place(vUv - dx, l) : place(vUv + dx, r) - p;
    vec3 ey = abs(b - z) < abs(t - z) ? p - place(vUv - dy, b) : place(vUv + dy, t) - p;
    vec3 n = normalize(cross(ex, ey));
    // Reaches further on distant ground, so hollows and walls still read there.
    float reach = 0.55 + z * 0.022;
    float size = min(uPixels * reach / z, 90.0);
    float turn = hash(gl_FragCoord.xy) * 6.2832;
    float sum = 0.0;
    for (int i = 0; i < TAPS; i++) {
      float k = (float(i) + 0.5) / float(TAPS);
      float a = turn + float(i) * 2.39996;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * k * size * uTexel;
      vec3 v = place(uv, far(uv)) - p;
      float d = dot(v, v);
      float f = max(0.0, 1.0 - d / (reach * reach));
      sum += f * f * max(0.0, dot(v, n) - 0.012 * z * 0.4 - 0.015) / sqrt(d + 0.0004);
    }
    // Never black: edges between stones would look inked.
    float light = max(1.0 - sum * 3.6 / float(TAPS), 0.42);
    // Toward the sun, a hand's breadth at a time: under stones, tufts, hooves and boots.
    float sun = 1.0;
    float most = uToSun.y > -8.0 ? 0.30 + z * 0.030 : 0.0;
    if (z < 60.0 && most > 0.0 && dot(n, uToSun) > 0.02) {
      float jump = hash(gl_FragCoord.yx + 7.3);
      for (int i = 0; i < WALK; i++) {
        float k = (float(i) + jump) / float(WALK);
        vec3 q = p + n * 0.006 * z * 0.4 + uToSun * most * k * k;
        vec2 uv = (q.xy / (-q.z * uProj)) * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
        float over = -q.z - far(uv);
        // something stands just in front of this point of the ray, but not a hill far nearer the eye
        if (over > 0.004 + z * 0.0022 && over < 0.10 + most * 0.45) { sun = k * k * 0.75; break; }
      }
      sun = mix(sun, 1.0, smoothstep(30.0, 60.0, z));
    }
    gl_FragColor = vec4(mix(light, 1.0, smoothstep(70.0, 170.0, z)), z, sun, 1.0);
  }
`;

/** A long lens: whatever is nearer or farther than the thing in focus goes soft. For a photograph being framed, and for two people talking. */
const LENS = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform sampler2D tDepth; uniform vec2 uTexel; uniform vec2 uRange; uniform float uFocus; uniform float uMost; uniform float uTaps;
  float soft(vec2 uv) {
    float d = texture2D(tDepth, uv).r * 2.0 - 1.0;
    float z = 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - d * (uRange.y - uRange.x));
    return clamp(abs(z - uFocus) / z * 1.25 - 0.10, 0.0, 1.0) * (z < uFocus ? -1.0 : 1.0);
  }
  // A lamp is bright all over. One bright dot, off a wet lip or a button, would be thrown about as a ring of specks.
  vec3 lit(vec2 uv) {
    vec3 c = min(texture2D(tMap, uv).rgb, vec3(24.0));
    if (max(c.r, max(c.g, c.b)) > 0.6) c = min(c, 0.6 + 4.0 * min(texture2D(tMap, uv + uTexel * vec2(2.0, 1.0)).rgb, texture2D(tMap, uv - uTexel * vec2(2.0, 1.0)).rgb));
    return c;
  }
  void main() {
    float here = soft(vUv), most = abs(here);
    vec3 sum = lit(vUv);
    float n = 1.0;
    for (int i = 0; i < 72; i++) {
      if (float(i) >= uTaps) break;
      float r = sqrt((float(i) + 0.5) / uTaps), a = float(i) * 2.39996;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uMost * uTexel;
      float s = soft(uv);
      // Something sharp does not spill onto what is behind it, but something soft in front does.
      float reach = s < 0.0 ? -s : min(s, most);
      float w = smoothstep(r - 0.12, r + 0.04, reach);
      sum += lit(uv) * w; n += w;
    }
    gl_FragColor = vec4(sum / n, 1.0);
  }
`;

const OCCLUSION_BLUR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform vec2 uStep;
  void main() {
    vec3 c = texture2D(tMap, vUv).xyz;
    vec2 sum = c.xz * 1.4; float weight = 1.4;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec3 s = texture2D(tMap, vUv + uStep * float(i)).xyz;
      float w = max(0.0, 1.0 - abs(s.y - c.y) / (0.12 + c.y * 0.035));
      sum += s.xz * w;
      weight += w;
    }
    sum /= weight;
    gl_FragColor = vec4(sum.x, c.y, sum.y, 1.0);
  }
`;

const FINAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform sampler2D tBloom; uniform sampler2D tShafts; uniform sampler2D tOcclusion;
  uniform vec2 uTexel; uniform float uTime; uniform float uBloom; uniform float uShafts;
  uniform vec3 uShaftColor; uniform float uExposure; uniform float uSaturation; uniform float uContrast;
  uniform vec3 uShadowTint; uniform vec3 uLightTint; uniform float uVignette; uniform float uFade;
  uniform vec3 uFadeColor; uniform float uWet; uniform float uFxaa; uniform float uAspect; uniform float uFlash; uniform float uOcclusion; uniform float uSunny;

  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

  /* Drops running down the lens in heavy rain: xy bends the picture. */
  vec2 drops(vec2 uv, float t) {
    vec2 grid = vec2(uAspect * 9.0, 6.0);
    vec2 id = floor(uv * grid);
    float r = hash(id);
    float life = fract(t * (0.12 + r * 0.14) + r * 7.0);
    vec2 f = fract(uv * grid) - 0.5;
    vec2 c = vec2((hash(id + 3.1) - 0.5) * 0.6, 0.35 - life * life * 0.7);
    vec2 d = (f - c) * vec2(1.0, 0.8);
    float size = (0.05 + 0.09 * hash(id + 9.7)) * smoothstep(0.0, 0.1, life) * smoothstep(1.0, 0.7, life);
    float m = smoothstep(size, size * 0.3, length(d)) * step(0.72, r);
    return d * m;
  }

  vec3 curve(vec3 x) {
    /* Filmic fit (Narkowicz), blended with a hue-keeping version so lamps and sunsets stay coloured. */
    x *= 0.82;
    vec3 f = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    float m = max(x.r, max(x.g, x.b)) + 1e-5;
    float t = (m * (2.51 * m + 0.03)) / (m * (2.43 * m + 0.59) + 0.14);
    vec3 k = x / m * t;
    return mix(f, k, 0.35);
  }

  vec3 fetch(vec2 uv) {
    vec3 c = texture2D(tMap, uv).rgb;
    if (uFxaa < 0.5) return c;
    vec3 a = texture2D(tMap, uv + vec2(-1.0, -1.0) * uTexel).rgb;
    vec3 b = texture2D(tMap, uv + vec2( 1.0, -1.0) * uTexel).rgb;
    vec3 d = texture2D(tMap, uv + vec2(-1.0,  1.0) * uTexel).rgb;
    vec3 e = texture2D(tMap, uv + vec2( 1.0,  1.0) * uTexel).rgb;
    const vec3 L = vec3(0.299, 0.587, 0.114);
    float la = dot(a, L), lb = dot(b, L), ld = dot(d, L), le = dot(e, L), lc = dot(c, L);
    la /= 1.0 + la; lb /= 1.0 + lb; ld /= 1.0 + ld; le /= 1.0 + le; lc /= 1.0 + lc;
    vec2 dir = vec2(-((la + lb) - (ld + le)), (la + ld) - (lb + le));
    float lo = min(lc, min(min(la, lb), min(ld, le)));
    float hi = max(lc, max(max(la, lb), max(ld, le)));
    if (hi - lo < 0.03) return c;
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((la + lb + ld + le) * 0.03, 0.002)), -6.0, 6.0) * uTexel;
    vec3 near = 0.5 * (texture2D(tMap, uv + dir * -0.1667).rgb + texture2D(tMap, uv + dir * 0.1667).rgb);
    vec3 wide = near * 0.5 + 0.25 * (texture2D(tMap, uv + dir * -0.5).rgb + texture2D(tMap, uv + dir * 0.5).rgb);
    float lw = dot(wide, L); lw /= 1.0 + lw;
    return (lw < lo || lw > hi) ? near : wide;
  }

  void main() {
    vec2 uv = vUv;
    if (uWet > 0.01) uv += (drops(uv, uTime) + drops(uv * 1.7 + 3.0, uTime * 1.3) * 0.6) * 0.35 * uWet;
    vec3 c = fetch(uv);
    if (uOcclusion > 0.0) {
      // Flames and sunlit water give light of their own; nothing next to them can take it away.
      vec3 near = texture2D(tOcclusion, uv).xyz;
      float keep = uOcclusion * (1.0 - smoothstep(0.8, 2.4, max(c.r, max(c.g, c.b)))), ao = mix(1.0, near.x, keep);
      c *= mix(vec3(1.0), vec3(0.42, 0.47, 0.58), (1.0 - near.z) * keep * uSunny);
      c *= mix(vec3(ao), vec3(1.0), (1.0 - ao) * vec3(0.10, 0.13, 0.20));
    }
    c += (texture2D(tBloom, uv).rgb) * uBloom;
    if (uShafts > 0.0) {
      // Drawn small and grainy: a look at the four corners either side takes the weave out.
      vec2 e = 1.0 / vec2(textureSize(tShafts, 0));
      vec3 shaft = texture2D(tShafts, uv + e).rgb + texture2D(tShafts, uv - e).rgb + texture2D(tShafts, uv + vec2(e.x, -e.y)).rgb + texture2D(tShafts, uv + vec2(-e.x, e.y)).rgb;
      c += shaft * 0.25 * uShaftColor * uShafts;
    }
    c *= uExposure * (1.0 + uFlash);
    vec2 v = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0);
    c *= 1.0 - uVignette * smoothstep(0.18, 0.95, dot(v, v) * 2.1);
    c = curve(clamp(c, 0.0, 500.0));
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, c * uShadowTint * 2.0, (1.0 - smoothstep(0.0, 0.45, l)) * 0.55);
    c = mix(c, c * uLightTint * 2.0, smoothstep(0.3, 1.0, l) * 0.5);
    c = mix(vec3(l), c, uSaturation);
    c = clamp(c, 0.0, 1.0);
    c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
    c = mix(c, uFadeColor, uFade);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    c += (hash(gl_FragCoord.xy + fract(uTime) * 71.0) - 0.5) * 0.01;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export interface Grade {
  exposure: number;
  saturation: number;
  contrast: number;
  /** Neutral is (.5, .5, .5). */
  shadows: THREE.Color;
  highlights: THREE.Color;
}

function material(fragment: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  });
}

/** Draws the scene in high range, then adds glow and light shafts, and prints it through a filmic grade. */
export class Post {
  fade = 1;
  readonly fadeColor = new THREE.Color(0.004, 0.01, 0.014);
  flash = 0;
  /** Extra multiplier for scenes. */
  exposure = 1;
  /** Pixels drawn per screen pixel; moved up and down to hold the frame rate. */
  scale = 1;
  readonly grade: Grade = {
    exposure: 1.30, saturation: 1.0, contrast: 0.16,
    shadows: new THREE.Color(0.47, 0.5, 0.53), highlights: new THREE.Color(0.52, 0.5, 0.48),
  };

  /** For photographs: how soft the rest goes, 0..1, and how far off the subject is in metres. */
  readonly lens = { blur: 0, focus: 4, taps: 72 };
  private lensPass: THREE.ShaderMaterial | null = null;
  private lensTarget: THREE.WebGLRenderTarget | null = null;

  /** A pass over the finished scene, before the glow: given `tMap` and `tDepth`, it draws the scene again its own way. */
  relight: THREE.ShaderMaterial | null = null;
  private relit: THREE.WebGLRenderTarget | null = null;
  private drawn!: THREE.WebGLRenderTarget;

  private target: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private ups: THREE.WebGLRenderTarget[] = [];
  private shaftTarget: THREE.WebGLRenderTarget;
  private occlusion: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private occlude: THREE.ShaderMaterial;
  private occludeBlur = material(OCCLUSION_BLUR, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private down = material(DOWN, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = material(UP, {
    tMap: { value: null }, tSmall: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 0.62 },
  });
  private shafts = material(SHAFTS, {
    tMap: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 },
  });
  private final: THREE.ShaderMaterial;
  private sun = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private shaftAmount = 0;
  private width = 1;
  private height = 1;
  private levels: number;

  /** The first thing a slow machine does without, before the picture gets any less sharp. False if it had none. */
  rougher(): boolean {
    if (this.quality === 'high' || !this.target.samples) return false;
    this.target.samples = 0;
    this.target.dispose();
    return true;
  }

  constructor(
    private renderer: THREE.WebGLRenderer,
    private quality: Quality,
  ) {
    const type = THREE.HalfFloatType;
    // Hair, rope and fur are finer than a dot on a small screen, and tear along their edges without this. Not every phone can do it on a picture this deep.
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const can = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type, samples: quality === 'high' ? 4 : can?.includes(2) ? 2 : can?.includes(4) ? 4 : 0 });
    this.target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.levels = quality === 'low' ? 5 : 6;
    for (let i = 0; i < this.levels; i++) {
      this.chain.push(new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }));
      this.ups.push(new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }));
    }
    this.shaftTarget = new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    if (quality !== 'low') {
      const make = () => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
      this.occlusion = [make(), make()];
    }
    this.occlude = material(OCCLUSION.replaceAll('TAPS', quality === 'high' ? '12' : '9').replaceAll('WALK', quality === 'high' ? '10' : '6'), {
      tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector2() },
      uRange: { value: new THREE.Vector2() }, uPixels: { value: 1 }, uToSun: { value: new THREE.Vector3() },
    });
    const f = (value: unknown) => ({ value });
    this.final = material(FINAL, {
      tMap: f(null), tBloom: f(null), tShafts: f(null), uTexel: f(new THREE.Vector2()), uTime: f(0), uBloom: f(0.5),
      uShafts: f(0), uShaftColor: f(new THREE.Color()), uExposure: f(1), uSaturation: f(1), uContrast: f(0),
      uShadowTint: f(this.grade.shadows), uLightTint: f(this.grade.highlights), uVignette: f(0.2), uFade: f(1),
      uFadeColor: f(this.fadeColor), uWet: f(0), uFxaa: f(quality === 'high' ? 0 : 1), uAspect: f(1), uFlash: f(0),
      tOcclusion: f(null), uOcclusion: f(this.occlusion ? 1 : 0), uSunny: f(0),
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.info.autoReset = false;
  }

  resize(cssWidth: number, cssHeight: number, pixelRatio: number): void {
    // Setting a canvas's size wipes it, even to the size it has. On a slow phone that was an empty frame at every change of sharpness.
    const { domElement } = this.renderer;
    if (domElement.width !== Math.floor(cssWidth * pixelRatio) || domElement.height !== Math.floor(cssHeight * pixelRatio)) {
      this.renderer.setPixelRatio(pixelRatio);
      this.renderer.setSize(cssWidth, cssHeight, false);
    }
    this.width = Math.max(2, Math.round(cssWidth * pixelRatio * this.scale));
    this.height = Math.max(2, Math.round(cssHeight * pixelRatio * this.scale));
    this.target.setSize(this.width, this.height);
    let w = this.width;
    let h = this.height;
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      this.chain[i].setSize(w, h);
      this.ups[i].setSize(w, h);
    }
    this.occlusion?.forEach((t) => t.setSize(Math.max(2, this.width >> 1), Math.max(2, this.height >> 1)));
    this.shaftTarget.setSize(Math.max(2, this.width >> 2), Math.max(2, this.height >> 2));
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, state: GameState, world: World, dt: number): void {
    const { renderer } = this;
    renderer.info.reset();
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);

    this.drawn = this.target;
    if (this.relight) {
      this.relit ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
      this.relit.setSize(this.width, this.height);
      this.relight.uniforms.tMap.value = this.target.texture;
      this.relight.uniforms.tDepth.value = this.target.depthTexture;
      this.pass(this.relight, this.relit);
      this.drawn = this.relit;
    } else if (this.relit) {
      this.relit.dispose();
      this.relit = null;
    }

    const down = this.down.uniforms;
    let source: THREE.WebGLRenderTarget = this.drawn;
    for (let i = 0; i < this.levels; i++) {
      down.tMap.value = source.texture;
      down.uTexel.value.set(1 / source.width, 1 / source.height);
      down.uFirst.value = i === 0 ? 1 : 0;
      this.pass(this.down, this.chain[i]);
      source = this.chain[i];
    }
    const up = this.up.uniforms;
    let small = this.chain[this.levels - 1];
    for (let i = this.levels - 2; i >= 0; i--) {
      up.tMap.value = this.chain[i].texture;
      up.tSmall.value = small.texture;
      up.uTexel.value.set(1 / small.width, 1 / small.height);
      this.pass(this.up, this.ups[i]);
      small = this.ups[i];
    }

    const f = this.final.uniforms;
    if (this.quality !== 'low') this.drawShafts(camera, state, world, dt);
    this.drawOcclusion(camera, world);
    f.tMap.value = this.throughLens(camera).texture;
    f.uOcclusion.value = this.occlusion ? 1 - 0.7 * Math.min(1, this.lens.blur * 3) : 0;
    f.tBloom.value = this.ups[0].texture;
    f.tShafts.value = this.shaftTarget.texture;
    f.uTexel.value.set(1 / this.width, 1 / this.height);
    f.uTime.value = state.time % 1000;
    f.uShafts.value = this.shaftAmount;
    f.uShaftColor.value.copy(world.sky.sunColor).multiplyScalar(1 / Math.max(0.6, maxOf(world.sky.sunColor)));
    f.uExposure.value = this.grade.exposure * this.exposure;
    f.uSaturation.value = this.grade.saturation;
    f.uContrast.value = this.grade.contrast;
    f.uFade.value = this.fade;
    f.uFlash.value = this.flash;
    f.uAspect.value = this.width / this.height;
    f.uWet.value = damp(f.uWet.value, clamp((state.storm - 0.6) * 2.2) * 0.8, 0.8, dt);
    this.quad.material = this.final;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
  }

  private throughLens(camera: THREE.PerspectiveCamera): THREE.WebGLRenderTarget {
    const { blur, focus } = this.lens;
    if (blur < 0.01) {
      this.lensTarget?.dispose();
      this.lensTarget = null;
      return this.drawn;
    }
    this.lensPass ??= material(LENS, {
      tMap: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uRange: { value: new THREE.Vector2() },
      uFocus: { value: 4 }, uMost: { value: 1 }, uTaps: { value: 72 },
    });
    this.lensTarget ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.lensTarget.setSize(this.width, this.height);
    const u = this.lensPass.uniforms;
    u.tMap.value = this.drawn.texture;
    u.tDepth.value = this.target.depthTexture;
    u.uTexel.value.set(1 / this.width, 1 / this.height);
    u.uRange.value.set(camera.near, camera.far);
    u.uFocus.value = focus;
    u.uTaps.value = this.lens.taps;
    u.uMost.value = blur * this.height * 0.024;
    this.pass(this.lensPass, this.lensTarget);
    return this.lensTarget;
  }

  private drawShafts(camera: THREE.PerspectiveCamera, state: GameState, world: World, dt: number): void {
    camera.getWorldDirection(this.forward);
    const facing = this.forward.dot(world.sky.sunDirection);
    this.sun.copy(world.sky.sunDirection).multiplyScalar(1000).add(camera.position).project(camera);
    const on = facing > 0.05 ? clamp((facing - 0.05) * 2) * (0.6 - 0.25 * state.storm) : 0;
    this.shaftAmount = damp(this.shaftAmount, on, 6, dt);
    if (this.shaftAmount < 0.01) {
      this.shaftAmount = 0;
      return;
    }
    const u = this.shafts.uniforms;
    u.tMap.value = this.chain[0].texture;
    u.tDepth.value = this.target.depthTexture;
    if (facing > 0.05) u.uSun.value.set(this.sun.x * 0.5 + 0.5, this.sun.y * 0.5 + 0.5);
    u.uAspect.value = this.width / this.height;
    this.pass(this.shafts, this.shaftTarget);
  }

  private drawOcclusion(camera: THREE.PerspectiveCamera, world: World): void {
    if (!this.occlusion) return;
    const [a, b] = this.occlusion;
    const u = this.occlude.uniforms;
    u.tDepth.value = this.target.depthTexture;
    u.uTexel.value.set(1 / a.width, 1 / a.height);
    const m = camera.projectionMatrix.elements;
    u.uProj.value.set(1 / m[0], 1 / m[5]);
    u.uRange.value.set(camera.near, camera.far);
    u.uPixels.value = m[5] * a.height * 0.5;
    // Under cloud there is no sun to walk toward, so its shadow fades with it.
    const sunny = clamp((maxOf(world.sky.sunColor) - 0.5) / 2.2);
    this.final.uniforms.uSunny.value = sunny * 0.65;
    if (sunny > 0) u.uToSun.value.copy(world.sky.sunDirection).transformDirection(camera.matrixWorldInverse);
    else u.uToSun.value.set(0, -9, 0);
    this.pass(this.occlude, a);
    const blur = this.occludeBlur.uniforms;
    blur.tMap.value = a.texture;
    blur.uStep.value.set(1 / a.width, 0);
    this.pass(this.occludeBlur, b);
    blur.tMap.value = b.texture;
    blur.uStep.value.set(0, 1 / a.height);
    this.pass(this.occludeBlur, a);
    this.final.uniforms.tOcclusion.value = a.texture;
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCamera);
  }
}

const maxOf = (c: THREE.Color) => Math.max(c.r, c.g, c.b);
