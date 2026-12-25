/** Creases, weave, wear and wet: what makes cloth, leather and skin look like themselves close to. Everything is worked out per pixel in the resting pose. */
import * as THREE from 'three';
import { moonlit, steady } from '../steady';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** How wet everybody out of doors is, 0..1. */
export const SOAK = { value: 0 };
/** How far bent the keeper's left elbow, right elbow, left knee and right knee are, 0..1. Creases deepen there. */
export const BEND = { value: new THREE.Vector4(0.2, 0.2, 0, 0) };
/** Everybody else's: a little bent, always. */
const EASY = { value: new THREE.Vector4(0.3, 0.3, 0.15, 0.15) };

const NOISE = /* glsl */ `
float cHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) {
  vec3 i = floor(x), f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** Creases, 0..1: long where p is stretched, soft in the hollows and tighter along the top. Two sets lie across each other, so none makes a ring. */
float cRidge(vec3 p) {
  float a = cNoise(p + vec3(0.31 * p.y, 0.0, 0.0)), b = cNoise(p.zxy * vec3(1.0, 1.0, 1.7).zxy * 0.73 + vec3(7.7, 3.1, 5.2));
  a = smoothstep(0.25, 0.8, a); b = smoothstep(0.3, 0.85, b);
  return clamp(a * a * 0.75 + b * 0.45 * (1.0 - 0.5 * a), 0.0, 1.0);
}
float cBell(float x, float w) { x /= w; return exp(-x * x); }`;

/** Where sleeves, coat and trousers crease, on the bones that the keeper and everybody else share. Metres. */
const BODY = /* glsl */ `
uniform vec4 uBend;
float bodyFolds(vec3 p) {
  float ax = abs(p.x);
  vec2 bend = p.x > 0.0 ? uBend.xz : uBend.yw;
  float s = (ax - 0.172) * 0.42 + (1.352 - p.y) * 0.907;
  float q = (ax - 0.172) * 0.907 - (1.352 - p.y) * 0.42;
  float arm = smoothstep(0.03, 0.08, s) * smoothstep(0.17, 0.205, ax);
  float leg = smoothstep(0.86, 0.8, p.y);
  float slack = cNoise(p * vec3(17.0, 13.0, 17.0));
  float h = 0.0;
  if (arm > 0.01) {
    float at = 0.0015 + (0.0024 + 0.006 * bend.x) * cBell(s - 0.262, 0.065) * (0.55 + 0.45 * smoothstep(-0.05, 0.03, p.z)) + 0.0032 * cBell(s - 0.44, 0.075);
    h += arm * at * cRidge(vec3(s * 34.0 + 3.0 * slack, q * 11.0, p.z * 11.0));
  }
  if (leg > 0.01) {
    float at = 0.0016 + (0.0028 + 0.006 * bend.y) * cBell(p.y - 0.47, 0.07) + 0.0036 * smoothstep(0.47, 0.38, p.y) + 0.002 * smoothstep(0.72, 0.82, p.y);
    h += leg * at * cRidge(vec3(p.x * 12.0, p.y * 30.0 + 3.0 * slack, p.z * 12.0));
  }
  float trunk = (1.0 - arm) * (1.0 - leg);
  if (trunk > 0.01) {
    float at = 0.0012 + 0.0036 * smoothstep(1.2, 1.05, p.y) + 0.0026 * cBell(length(vec2(ax - 0.17, p.y - 1.27)), 0.09);
    h += trunk * at * cRidge(vec3(p.x * 9.0, p.y * 26.0 + ax * 14.0 + 3.0 * slack, p.z * 9.0));
  }
  return h * 1.9 + 0.0016 * cRidge(p * 29.0 + slack);
}`;

/** Waxed cotton is stiff: it hangs in a few long folds from wherever it is held up, each with a crisp edge, and hardly creases between them. */
const OILED = /* glsl */ `
float oilEdge(float n) { float k = 1.0 - abs(2.0 * n - 1.0); return k * k * (1.5 - 0.5 * k); }
float oilFolds(vec3 p) {
  float ax = abs(p.x), way = p.x > 0.0 ? 3.0 : 11.0;
  float bend = p.x > 0.0 ? uBend.x : uBend.y;
  float s = (ax - 0.172) * 0.42 + (1.352 - p.y) * 0.907;
  float q = (ax - 0.172) * 0.907 - (1.352 - p.y) * 0.42;
  float arm = smoothstep(0.03, 0.08, s) * smoothstep(0.17, 0.205, ax);
  float h = 0.0;
  if (arm > 0.01) {
    // Down the sleeve on the slant, and across it inside the elbow.
    float turn = q * 9.0 + p.z * 13.0 + s * 9.0;
    h += arm * 0.0034 * oilEdge(cNoise(vec3(turn, s * 5.0, way)));
    h += arm * (0.0015 + 0.0045 * bend) * cBell(s - 0.262, 0.055) * smoothstep(-0.03, 0.03, p.z) * oilEdge(cNoise(vec3(s * 34.0, q * 8.0, way + 5.0)));
  }
  float trunk = 1.0 - arm;
  if (trunk > 0.01) {
    float front = p.z > 0.0 ? 0.0 : 20.0;
    // Drawn from the point of the shoulder towards the buttons.
    vec2 from = vec2(ax - 0.185, p.y - 1.425);
    float far = length(from), round = atan(from.x, -from.y);
    float drag = 0.0036 * smoothstep(0.03, 0.1, far) * smoothstep(0.34, 0.16, far) * oilEdge(cNoise(vec3(round * 4.6, far * 3.0, way + front)));
    // Then straight down, deeper the lower it gets.
    float hang = 0.0052 * smoothstep(1.32, 1.06, p.y) * oilEdge(cNoise(vec3(p.x * 15.0 + 0.8 * sin(p.y * 7.0), p.y * 1.9, 31.0 + front)));
    h += trunk * (drag + hang);
  }
  return h + 0.0005 * cRidge(p * 42.0);
}`;

/** Bends the normal over a height field, as a bump map does. `clothHeight` is in metres. */
const TILT = /* glsl */ `
vec3 clothTilt(vec3 n, vec3 p, float h, float face) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  float hx = clothHeight(p + dFdx(p)) - h, hy = clothHeight(p + dFdy(p)) - h;
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  // At a grazing edge the slope is a guess, so it is held to what cloth can do.
  float most = abs(det) * 1.1 / max(length(g), 1e-9);
  return normalize(abs(det) * n - g * min(1.0, most));
}`;

export interface Stuff {
  /** Statements that return the height at p, in metres. `bodyFolds`, `cNoise` and `cRidge` are there to use. */
  height: string;
  /** After the height is known (cH, metres; cPx, metres to a pixel): may change diffuseColor, cRough and cShade. */
  look?: string;
  /** Uses `bodyFolds`; whose bends. */
  body?: 'keeper' | 'folk';
  /** The varying that holds the resting place. */
  at?: string;
  /** The depth of a hollow that is as dark as hollows get. */
  deep?: number;
  /** How much of the wet it takes up: 1 wool, 0 rubber. */
  thirst?: string;
}

/** Call after the shader has `at` as a varying and its colours are done at `alphamap_fragment`. */
export function fabric(s: Shader, stuff: Stuff): void {
  const at = stuff.at ?? 'vCut';
  s.uniforms.uSoak = SOAK;
  if (stuff.body) s.uniforms.uBend = stuff.body === 'keeper' ? BEND : EASY;
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <normal_pars_fragment>',
      `#include <normal_pars_fragment>
      uniform float uSoak;
      ${NOISE}
      ${stuff.body ? BODY + OILED : ''}
      float cH, cPx, cRough, cShade, cNear;
      float clothHeight(vec3 p) { ${stuff.height} }
      ${TILT}`,
    )
    .replace(
      '#include <alphamap_fragment>',
      `#include <alphamap_fragment>
      {
        vec3 p = ${at};
        cPx = length(fwidth(p)) * 0.7;
        cNear = 1.0 - smoothstep(0.006, 0.016, cPx);
        cH = cNear > 0.01 ? clothHeight(p) : 0.0;
        cRough = roughness;
        cShade = mix(1.0, 0.66 + 0.46 * smoothstep(0.0, ${(stuff.deep ?? 0.0035).toFixed(4)}, cH), cNear);
        ${stuff.look ?? ''}
        float thirst = ${stuff.thirst ?? '0.8'};
        diffuseColor.rgb *= cShade * (1.0 - 0.42 * uSoak * thirst);
        cRough = mix(cRough, 0.2 + 0.32 * thirst, uSoak * 0.85);
      }`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(cRough, 0.08, 1.0);')
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      if (cNear > 0.01) normal = normalize(mix(normal, clothTilt(normal, ${at}, cH, faceDirection), cNear));`,
    );
}

/** Belts, straps and bags: grained, darker in the creases, rubbed pale along the edges. */
export function leather<T extends THREE.MeshStandardMaterial>(m: T, plain = false): T {
  m.customProgramCacheKey = () => 'life-leather' + (plain ? '-plain' : '');
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position;');
    s.fragmentShader = steady(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec3 vCut;');
    if (!plain)
      fabric(s, {
        height: 'return 0.0007 * cNoise(p * 60.0) + 0.0004 * cRidge(p * 210.0);',
        deep: 0.0008,
        look: `
          float worn = cNoise(p * 23.0) * cNoise(p * vec3(90.0, 14.0, 90.0));
          diffuseColor.rgb *= 0.74 + 0.4 * cNoise(p * 11.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.02, smoothstep(0.34, 0.6, worn) * 0.6);
          cRough = 0.6 - 0.18 * worn;`,
        thirst: '0.6',
      });
    moonlit(s);
  };
  return m;
}

/** Light goes a little way into skin and comes out red, so the edge of a shadow on it is warm and never hard. */
export const FLESH = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  vec3 lit = directionalLights[0].color;
  float ndl = dot(geometryNormal, directionalLights[0].direction);
  float reach = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(lit * material.diffuseColor, vec3(0.32)) * max(ndl, 0.12) + 1e-4), 0.0, 1.0);
  vec3 wrap = clamp((vec3(ndl) + vec3(0.26, 0.19, 0.16)) / vec3(1.26, 1.19, 1.16), 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
  reflectedLight.directDiffuse += lit * material.diffuseColor * RECIPROCAL_PI * max(wrap, 0.0) * mix(0.35, 1.0, reach);
}
#endif`;

/** Hands and wrists: pores, knuckles and a little red under it. */
export function flesh<T extends THREE.MeshStandardMaterial>(m: T): T {
  m.customProgramCacheKey = () => 'life-flesh';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position;');
    s.fragmentShader = steady(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec3 vCut;');
    fabric(s, {
      height: 'return 0.0004 * cNoise(p * 160.0);',
      deep: 0.0004,
      look: 'cShade = 1.0; diffuseColor.rgb *= mix(vec3(1.05, 0.97, 0.95), vec3(0.98, 1.0, 1.0), cNoise(p * 55.0)); cRough = 0.56;',
      thirst: '0.25',
    });
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FLESH}`);
    moonlit(s);
  };
  return m;
}

/** Thick knitted wool or fleece. */
export function woolly<T extends THREE.MeshStandardMaterial>(m: T): T {
  m.customProgramCacheKey = () => 'life-woolly';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position;');
    s.fragmentShader = steady(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec3 vCut;');
    fabric(s, {
      height: 'float a = atan(p.x, p.z); return 0.003 * abs(sin(a * 17.0 + 0.6 * sin(p.y * 260.0))) + 0.0018 * cNoise(p * 130.0);',
      deep: 0.0036,
      look: 'diffuseColor.rgb *= 0.82 + 0.3 * cNoise(p * 50.0); cRough = 0.98;',
      thirst: '1.0',
    });
    moonlit(s);
  };
  return m;
}
