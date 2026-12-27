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

/**
 * Where sleeves, jumpers and trousers fold, on the bones that the keeper and everybody else share. Metres.
 * Cloth is flat between its folds, and each fold starts from what pulls it: the armpit, the inside of the elbow, a waistband, a boot.
 */
const BODY = /* glsl */ `
uniform vec4 uBend;
/** One long soft ridge wherever the noise crosses its middle; flat everywhere else. */
float cFold(float n) { float k = 1.0 - min(1.0, abs(2.0 * n - 1.0) * 1.5); return k * k * (1.6 - 0.6 * k); }
/** Down the arm from the shoulder, out from its middle, and whether this is arm at all. */
vec3 armAt(vec3 p) {
  float ax = abs(p.x);
  float s = (ax - 0.172) * 0.42 + (1.352 - p.y) * 0.907;
  return vec3(s, (ax - 0.172) * 0.907 - (1.352 - p.y) * 0.42, smoothstep(0.03, 0.08, s) * smoothstep(0.17, 0.205, ax));
}
/** Round the limb or the trunk, and along it, in metres: the way the threads of a garment run. */
vec2 threads(vec3 p) {
  vec3 arm = armAt(p);
  if (arm.z > 0.5) return vec2(atan(p.z + 0.01, arm.y) * 0.046, arm.x);
  if (p.y < 0.84 && abs(vKnit + 1.0) > 0.4) return vec2(atan(p.z, abs(p.x) - 0.095) * 0.075, p.y);
  return vec2(atan(p.x, p.z * 1.35 + 0.008) * 0.15, p.y);
}
/** The front and the back are creased apart. Where they meet both come to the same middling height: a jump shows as a row of pinpricks along the shoulder, and none at all as a ditch. */
float sides(vec3 p) { return smoothstep(0.0, 0.03, abs(p.z)); }
float middle(vec3 p) { return smoothstep(0.0, 0.03, abs(p.x)); }
/** The same inside a limb, where the angle round it starts again. */
float inner(float z, float q) { return q < 0.0 ? smoothstep(0.0, 0.012, abs(z)) : 1.0; }
float bodyFolds(vec3 p) {
  float ax = abs(p.x), way = p.x > 0.0 ? 3.0 : 11.0;
  vec2 bend = p.x > 0.0 ? uBend.xz : uBend.yw;
  vec3 at = armAt(p);
  float s = at.x, q = at.y, arm = at.z;
  float leg = smoothstep(0.86, 0.8, p.y);
  float h = 0.0;
  if (arm > 0.01) {
    float round = atan(p.z + 0.01, q);
    // Twisted a little from the armpit down, bunched across the inside of the elbow, pushed up above the cuff.
    float twist = 0.0022 * smoothstep(0.02, 0.09, s) * smoothstep(0.24, 0.14, s) * cFold(cNoise(vec3(q * 24.0 + p.z * 20.0 + s * 15.0, s * 7.0, way)));
    float inside = smoothstep(-0.035, 0.03, p.z);
    float elbow = (0.0024 + 0.0055 * bend.x) * cBell(s - 0.258, 0.06) * mix(0.3, 1.0, inside) * cFold(cNoise(vec3((s + 0.012 * abs(round - 1.2)) * 48.0, round * 1.0, way + 5.0)));
    float cuff = 0.0030 * cBell(s - 0.425, 0.05) * cFold(cNoise(vec3((s + 0.006 * sin(round * 2.0 + way)) * 58.0, round * 0.9, way + 9.0)));
    h += arm * (twist + (elbow + cuff) * inner(p.z + 0.01, q));
  }
  if (leg > 0.01) {
    float round = atan(p.z, ax - 0.095);
    float fall = 0.0022 * smoothstep(0.52, 0.66, p.y) * cFold(cNoise(vec3(p.x * 30.0 + p.y * 7.0, p.y * 4.0, p.z * 14.0 + way)));
    float back = 0.45 + 0.55 * smoothstep(0.02, -0.03, p.z);
    float knee = (0.002 + 0.0055 * bend.y) * cBell(p.y - 0.47, 0.065) * back * cFold(cNoise(vec3((p.y + 0.01 * sin(round + way)) * 42.0, round * 1.1, way + 5.0)));
    float over = 0.0042 * smoothstep(0.42, 0.33, p.y) * cFold(cNoise(vec3((p.y + 0.012 * sin(round * 1.5)) * 38.0, round * 0.8, way + 8.0)));
    h += leg * (fall + (knee + over) * inner(p.z, ax - 0.095));
  }
  float trunk = (1.0 - arm) * (1.0 - leg);
  if (trunk > 0.01) {
    float front = p.z > 0.0 ? 0.0 : 20.0, apart = sides(p);
    // From under the arm towards the breastbone, in rays.
    vec2 from = vec2(ax - 0.178, p.y - 1.268);
    float far = length(from), round = atan(from.y, -from.x);
    float pull = 0.0024 * smoothstep(0.015, 0.05, far) * smoothstep(0.155, 0.06, far) * mix(0.5, cFold(cNoise(vec3(round * 3.4, far * 5.0, way + front))), apart * middle(p));
    // Slack settles above the waist, across and a little downhill to the middle.
    float slack = 0.0034 * cBell(p.y - 1.055, 0.055) * mix(0.5, cFold(cNoise(vec3(p.x * 6.0, (p.y + 0.22 * ax + 0.008 * sin(p.x * 30.0)) * 34.0, 31.0 + front))), apart);
    float hang = 0.0014 * smoothstep(1.26, 1.14, p.y) * smoothstep(1.02, 1.1, p.y) * mix(0.5, cFold(cNoise(vec3(p.x * 19.0 + p.y * 3.0, p.y * 2.4, 47.0 + front))), apart);
    h += trunk * (pull + slack + hang);
  }
  // Sewn: a sleeve into its armhole, front to back under the arm.
  h -= 0.0011 * cBell(s - 0.034, 0.0024) * step(0.155, ax) * step(1.2, p.y);
  h -= 0.0009 * cBell(p.z + 0.006, 0.0022) * step(0.1, ax) * trunk * step(p.y, 1.26);
  return h;
}`;

/** The strap of a bag from the right shoulder to the left hip, as `sling` in wardrobe.ts cuts it: how far off its middle, and how far down it. */
const STRAP = /* glsl */ `
uniform float uStrap;
vec2 strapAt(vec3 p) { return vec2((p.x + 0.085) * 0.859 + (p.y - 1.447) * 0.512, (p.x + 0.085) * 0.512 - (p.y - 1.447) * 0.859); }
/** Pressed flat under it, puffed up along both its edges, and drawn into short slanting folds that die away from it. */
float strapFolds(vec3 p) {
  vec2 at = strapAt(p);
  float off = abs(at.x) - 0.0155;
  float on = uStrap * (1.0 - armAt(p).z) * smoothstep(0.9, 0.96, p.y);
  if (on < 0.01 || off > 0.11) return 0.0;
  float side = (at.x > 0.0 ? 3.0 : 13.0) + (p.z > 0.0 ? 0.0 : 20.0);
  // It bears hardest on the shoulder and at the hip.
  float load = 0.55 + 0.45 * smoothstep(0.12, 0.42, abs(at.y - 0.27) * 1.6);
  float puff = 0.0026 * smoothstep(-0.004, 0.009, off) * smoothstep(0.034, 0.009, off);
  // Few of them, unlike in length, and bare cloth between one bunch and the next.
  float bunch = smoothstep(0.24, 0.6, cNoise(vec3(at.y * 13.0, 2.0, side + 5.0)));
  float reach = mix(0.035, 0.1, bunch);
  float drawn = 0.0052 * bunch * smoothstep(0.0, 0.012, off) * smoothstep(reach, 0.012, off) * cFold(cNoise(vec3(at.y * 27.0 + off * 22.0, off * 9.0, side)));
  return on * load * (puff + drawn);
}`;

/** Waxed cotton is stiff: it hangs in a few long folds from wherever it is held up, each with a crisp edge, and hardly creases between them. */
const OILED = /* glsl */ `
/** A ridge with a rounded top: a sharp one breaks the cloth into flat facets. */
float oilEdge(float n) { n = 2.0 * n - 1.0; float k = max(0.0, 1.12 - sqrt(n * n + 0.035)); return k * k * (1.5 - 0.5 * k); }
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
    float front = p.z > 0.0 ? 0.0 : 20.0, apart = sides(p);
    // Drawn from the point of the shoulder towards the buttons.
    vec2 from = vec2(ax - 0.185, p.y - 1.425);
    float far = length(from), round = atan(from.x, -from.y);
    float drag = 0.0036 * smoothstep(0.03, 0.1, far) * smoothstep(0.34, 0.16, far) * mix(0.5, oilEdge(cNoise(vec3(round * 4.6, far * 3.0, way + front))), apart * middle(p));
    // Then straight down, deeper the lower it gets.
    float hang = 0.0052 * smoothstep(1.32, 1.06, p.y) * mix(0.5, oilEdge(cNoise(vec3(p.x * 15.0 + 0.8 * sin(p.y * 7.0), p.y * 1.9, 31.0 + front))), apart);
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
      ${stuff.body ? BODY + STRAP + OILED : ''}
      float cH, cPx, cRough, cShade, cNear, cGloss, cWet;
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
        cGloss = -1.0; cWet = -1.0;
        cShade = mix(1.0, 0.66 + 0.46 * smoothstep(0.0, ${(stuff.deep ?? 0.0035).toFixed(4)}, cH), cNear);
        ${stuff.look ?? ''}
        float thirst = ${stuff.thirst ?? '0.8'};
        diffuseColor.rgb *= cShade * (1.0 - 0.42 * uSoak * thirst);
        // Wool drinks the rain and goes dark, with hardly a shine on it; what cannot drink is left with it on the outside.
        cRough = mix(cRough, cWet < 0.0 ? 0.24 + 0.52 * thirst : cWet, uSoak * 0.85);
        if (cGloss < 0.0) cGloss = mix(1.0, 0.3 + 0.25 * uSoak, smoothstep(0.5, 0.8, thirst));
      }`,
    )
    .replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
      material.specularColor *= cGloss; material.specularColorBlended *= cGloss; material.specularF90 *= cGloss;`,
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
  // A low sun is so red that red skin would show nothing else. Eyes and film allow for that, and so does this; and less of it creeps round into the shade.
  float hue = smoothstep(0.35, 0.85, 1.0 - min(lit.b, lit.g) / max(max(lit.r, lit.g), 1e-4));
  reflectedLight.directDiffuse += lit * material.diffuseColor * RECIPROCAL_PI * max(wrap, 0.0) * mix(mix(0.35, 0.12, hue), 1.0, reach);
  vec3 skin = max(material.diffuseColor, vec3(1e-3));
  vec3 e = reflectedLight.directDiffuse / skin;
  reflectedLight.directDiffuse = skin * mix(e, vec3(dot(e, vec3(0.3, 0.6, 0.1))) * vec3(1.36, 1.2, 1.08), 0.5 * hue);
  // In strong light skin goes paler no further than it does to the eye.
  float strong = dot(reflectedLight.directDiffuse / skin, vec3(0.3, 0.6, 0.1));
  reflectedLight.directDiffuse /= 1.0 + 0.45 * max(0.0, strong - 0.55);
  vec3 i = reflectedLight.indirectDiffuse / skin;
  float sky = 1.0 - min(min(i.r, i.g), i.b) / max(max(max(i.r, i.g), i.b), 1e-4);
  reflectedLight.indirectDiffuse = skin * mix(i, vec3(1.2 * dot(i, vec3(0.3, 0.6, 0.1))), 0.5 * smoothstep(0.2, 0.6, sky));
}
#endif`;

/**
 * Skin and eyes under the lamp in the lock-up. It hangs an arm's length from two faces, and all of that light would leave
 * one bright orange tone with nothing on it: an eye gets used to a lamp, so here some of its strength and colour is let go.
 * In its place comes what the table top gives back, from below, which is how eyes are seen at all under the peak of a cap.
 * `where` says which pixels are skin.
 */
export function lamplit(s: Shader, eye = false, where = 'true'): void {
  // The room is drawn by the island's light code, which a face on its own in a test scene goes without.
  if (!THREE.ShaderChunk.lights_fragment_end.includes('skHold(')) return;
  s.fragmentShader = s.fragmentShader.replace(
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
    if (${where} && aHold.w > 0.5 && aHoldWay.w > 0.0 && skHoldIn(skHoldAt(skWorld))) {
      vec3 skin = max(material.diffuseColor, vec3(1e-3)), e = reflectedLight.directDiffuse / skin;
      float grey = dot(e, vec3(0.3, 0.6, 0.1));
      e = mix(e, vec3(grey), 0.3) / (1.0 + 0.75 * grey);
      #ifdef UNDER_BRIM
      vec3 bulb = vec3(-1.75, 1.72, -0.45) - skHoldAt(skWorld);
      bulb = vec3(bulb.x * aHoldWay.y + bulb.z * aHoldWay.x, bulb.y, bulb.z * aHoldWay.y - bulb.x * aHoldWay.x);
      e *= mix(${eye ? '0.4' : '0.16'}, 1.0, pastBrim(cHead, mat3(viewMatrix) * bulb));
      #endif
      vec3 q = skHoldAt(skWorld), up = vec3(-1.75, 0.74, -0.45) - q;
      float far = dot(up, up);
      vec3 world = inverseTransformDirection(geometryNormal, viewMatrix);
      vec3 n = vec3(world.x * aHoldWay.y - world.z * aHoldWay.x, world.y, world.x * aHoldWay.x + world.z * aHoldWay.y);
      float back = (0.25 + 0.75 * max(dot(n, up * inversesqrt(far + 1e-4)), 0.0)) / (0.7 + far * 1.3);
      e += vec3(1.0, 0.72, 0.46) * aHoldWay.w * ${eye ? '0.62' : '0.26'} * back;
      reflectedLight.directDiffuse = e * skin;
      ${
        eye
          ? `vec3 eyes = skHoldAt(cameraPosition) - q, lamp = vec3(-1.75, 1.72, -0.45) - q;
      float glint = pow(max(dot(n, normalize(normalize(eyes) + normalize(lamp))), 0.0), 260.0) + 0.35 * pow(max(dot(n, normalize(normalize(eyes) + normalize(up))), 0.0), 60.0);
      reflectedLight.directSpecular += vec3(1.0, 0.82, 0.6) * aHoldWay.w * glint * smoothstep(0.2, 0.6, eCorner);`
          : ''
      }
    }`,
  );
}

/** In the lock-up there is no sky for a polished peak to show, only the lamp. */
export function indoors(s: Shader): void {
  if (!THREE.ShaderChunk.lights_fragment_end.includes('skHold(')) return;
  s.fragmentShader = s.fragmentShader.replace(
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
    if (aHold.w > 0.5 && skHoldIn(skHoldAt(skWorld))) reflectedLight.indirectSpecular *= vec3(0.16, 0.11, 0.07);`,
  );
}

/** What the colour of a neck or a hand is multiplied by: blood here and there under it, most over the knuckles, and never one flat tone. */
export const BLOOD = /* glsl */ `(mix(vec3(1.03, 0.89, 0.85), vec3(0.985, 0.985, 0.95), cNoise(p * 48.0)) * mix(vec3(1.0, 0.93, 0.91), vec3(1.01), cNoise(p * 165.0))
  * mix(vec3(1.0), vec3(1.0, 0.86, 0.83), exp(-pow((p.y - 0.858) / 0.016, 2.0)) * step(0.3, abs(p.x))))`;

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
      look: 'cShade = 1.0; diffuseColor.rgb *= ' + BLOOD + '; cRough = 0.56;',
      thirst: '0.25',
    });
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FLESH}`);
    lamplit(s);
    moonlit(s);
  };
  return m;
}

/** Skin with none of that on it, but lit as every face is: without it, hands and ears turn yellow under a lamp and the face does not. */
export function plainFlesh<T extends THREE.MeshStandardMaterial>(m: T, where = 'true'): T {
  m.customProgramCacheKey = () => 'life-flesh-plain' + where;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = steady(s.fragmentShader).replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>\nif (${where}) {${FLESH}\n}`,
    );
    lamplit(s, false, where);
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
