/** What a face is made of, worked out per pixel: skin with its pores and lines, lips, brows, and wet eyes. */
import { HAIRLINE } from './scalp';
import * as THREE from 'three';
import { clamp } from '../rig';
import { moonlit, steady } from '../steady';
import { FLESH, fabric, lamplit } from './fabric';
import { BALL, BROW, TAIL, type Bones, type Skull } from './head';

export interface Complexion {
  skin: THREE.ColorRepresentation;
  brow: THREE.ColorRepresentation;
  iris: THREE.ColorRepresentation;
  /** What the scalp looks like between the hairs. */
  roots: THREE.ColorRepresentation;
  bones: Bones;
  /** How far the hair has gone from the temples, 0..1. */
  back?: number;
  /** 0..1 each: how red wind has made the cheeks and nose, freckles, a few days without a razor and its colour, and the red of the lips. */
  ruddy?: number;
  freckles?: number;
  stubble?: number;
  beard?: THREE.ColorRepresentation;
  rouge?: number;
  /** What is worn that shades it: how high the underside of the brim is, how far it reaches to the side and to the front, and how steeply it falls. */
  brim?: readonly [high: number, side: number, front: number, fall: number];
}

/** What the brow and eyes are doing, for the lines that come and go with it: x lifted, y knitted, z smiling. And w, how near to tears. */
export type Felt = { value: THREE.Vector4 };

const f = (n: number) => n.toFixed(5);

/** How much of a light gets to `p` past the brim of a hat, and how much of the sky. Its shadow is too small and too near for a shadow map. */
const BRIM = /* glsl */ `
  uniform vec4 uBrim;
  float pastBrim(vec3 p, vec3 toward) {
    vec3 s = normalize(toward * normalMatrix);
    if (s.y < 0.02) return 1.0;
    float t = max(0.0, (uBrim.x - p.y - uBrim.w * (p.z - 0.09)) / max(0.05, s.y + uBrim.w * s.z));
    vec2 q = vec2(p.x + s.x * t, p.z + s.z * t + 0.026) / uBrim.yz;
    float soft = 0.012 + 0.3 * t;
    return smoothstep(1.0 - soft, 1.0 + soft, length(q));
  }
  float underBrim(vec3 p) { return 1.0 - 0.62 * exp(-max(0.0, uBrim.x - p.y) / 0.034) * smoothstep(-0.03, 0.03, p.z); }`;
/** Lets the shadow fall on whatever has its place on the face in `at`. The lamp in the lock-up sees to its own in lamplit(). */
function shaded(
  s: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string },
  brim: readonly number[] | undefined,
  at: string,
): void {
  if (!brim) return;
  s.uniforms.uBrim = { value: new THREE.Vector4().fromArray(brim) };
  const sun = 'getDirectionalLightInfo( directionalLight, directLight );';
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform mat3 normalMatrix;')
    .replace('void main() {', `#define UNDER_BRIM\n${BRIM}\nvec3 cHead;\nvoid main() {\ncHead = ${at};`)
    .replace(
      '#include <lights_fragment_begin>',
      THREE.ShaderChunk.lights_fragment_begin.replace(
        sun,
        `${sun}\n\t\tdirectLight.color *= mix(0.06, 1.0, pastBrim(cHead, directionalLight.direction));`,
      ),
    );
}

/** Lines and pores as heights in metres, at p of the resting face. */
const RELIEF = /* glsl */ `
  float a = abs(p.x);
  float old = uAge * uAge;
  // The grain of it. Young skin has next to none: in low light anything more looks like clay.
  float grain = (0.00003 + 0.00011 * old) * cNoise(p * 620.0) + (0.00001 + 0.00008 * old) * cNoise(p * 260.0);
  if (p.z < 0.012) return grain;
  float n1 = cNoise(p * vec3(60.0, 90.0, 60.0));
  float h = grain;
  // Across the forehead, never quite level and never whole.
  float fy = p.y + 0.0022 * sin(p.x * 52.0 + uOwn) + 0.0014 * (cNoise(p * 70.0 + uOwn) - 0.5);
  float rows = abs(fract(fy / 0.0088 + uOwn) - 0.5);
  h -= 0.0009 * (old * 0.9 + 0.75 * uFeel.x * (0.3 + uAge)) * smoothstep(0.17, 0.0, rows) * smoothstep(0.038, 0.047, p.y) * smoothstep(0.084, 0.072, p.y) * smoothstep(0.058, 0.03, a) * smoothstep(0.2, 0.55, cNoise(vec3(p.x * 34.0, floor(fy / 0.0088 + uOwn) * 3.7, uOwn)));
  // Between the brows.
  h -= 0.0010 * (uAge * 0.55 + 0.9 * uFeel.y) * cBell(a - 0.0062 - 0.09 * (p.y - 0.028), 0.0011) * smoothstep(0.016, 0.024, p.y) * smoothstep(0.047, 0.038, p.y);
  // From the outer corner of each eye.
  vec2 c = vec2(a - ${f(BALL.x + 0.0125)}, p.y - ${f(BALL.y - 0.0005)});
  float ray = length(c), way = atan(c.y, c.x);
  float crow = smoothstep(0.42, 0.0, abs(fract(way * 2.2 + 0.12 * sin(ray * 420.0) + 0.3) - 0.5)) * smoothstep(1.25, 0.8, abs(way)) * smoothstep(0.003, 0.006, ray) * smoothstep(0.022, 0.011, ray);
  h -= 0.00042 * (0.25 * uAge + 0.75 * old + 0.55 * uFeel.z * (0.2 + uAge)) * crow;
  // Under the eyes, fine and crossed.
  float bag = smoothstep(0.004, -0.002, p.y) * smoothstep(-0.014, -0.006, p.y) * smoothstep(0.015, 0.022, a) * smoothstep(0.054, 0.044, a);
  h -= 0.00007 * old * bag * smoothstep(0.3, 0.65, cNoise(p * 130.0)) * smoothstep(0.42, 0.0, abs(fract((p.y + 5.0 * (a - 0.033) * (a - 0.033)) / 0.0024 + 0.25 * n1) - 0.5));
  // Cheeks gone soft, and lines down to the upper lip.
  float cheek = smoothstep(0.03, 0.045, a) * smoothstep(0.02, 0.0, p.y);
  h -= 0.00013 * old * cheek * (1.0 - smoothstep(0.0007, 0.0018, cPx)) * cRidge(vec3(p.x * 60.0 + p.y * 70.0, p.y * 45.0, p.z * 120.0));
  h -= 0.0004 * old * smoothstep(0.3, 0.75, cNoise(p * vec3(330.0, 60.0, 60.0) + uOwn)) * smoothstep(0.24, 0.0, abs(fract(p.x / 0.0034 + 0.9 * n1) - 0.5)) * smoothstep(uMouth - 0.004, uMouth + 0.004, p.y) * smoothstep(uMouth + 0.018, uMouth + 0.01, p.y) * smoothstep(0.024, 0.016, a);
  // Lips are creased from edge to edge.
  float lip = smoothstep(1.02, 0.85, vMade.y);
  h = mix(h, 0.00016 * sqrt(abs(sin(p.x * 1100.0 + 5.0 * cNoise(p * 240.0)))) + 0.0002 * cNoise(p * 420.0), lip);
  // Rain stands on the skin in beads, and finds its way down.
  if (uSoak > 0.02) {
    float bead = smoothstep(0.66, 0.8, cNoise(p * vec3(330.0, 250.0, 330.0)));
    float run = smoothstep(0.7, 0.82, cNoise(p * vec3(210.0, 26.0, 210.0) + 5.0));
    h += uSoak * (0.00011 * bead + 0.00008 * run) * (1.0 - 0.6 * lip);
  }
  return h;`;

/** How far above the middle of the eye the edge of the upper lid lies at rest. */
const LID = 0.0048;

const LOOK = /* glsl */ `
  float a = abs(p.x);
  float lip = smoothstep(1.06, 0.86, vMade.y);
  float blotch = cNoise(p * 46.0 + uOwn), fine = cNoise(p * 190.0);
  vec3 tone = diffuseColor.rgb;
  if (vMade.x < 0.5) {
    // Blood near the surface: cheeks, nose, chin, ears. Thin and blue under the eyes. Sallow on the forehead.
    float red = 0.6 * exp(-pow((a - 0.044) / 0.027, 2.0) - pow((p.y + 0.016) / 0.021, 2.0)) + 0.56 * exp(-pow(p.x / 0.0165, 2.0) - pow((p.y - uMouth - 0.029) / 0.012, 2.0)) + 0.25 * exp(-pow(p.x / 0.02, 2.0) - pow((p.y - uMouth + 0.036) / 0.013, 2.0));
    red += 0.5 * smoothstep(0.066, 0.076, a);
    red *= (0.55 + 0.9 * blotch) * (0.72 + 0.75 * uTone.x);
    tone *= mix(vec3(1.0), vec3(1.05, 0.66, 0.60), clamp(red, 0.0, 1.0));
    // Weathered cheeks: a flush in soft patches, with no thread of it to be told from the next.
    float flush = smoothstep(0.25, 0.8, 0.6 * cNoise(p * 85.0 + uOwn) + 0.4 * blotch);
    tone *= mix(vec3(1.0), vec3(0.97, 0.76, 0.72), 0.5 * flush * uTone.x * uAge * smoothstep(0.018, 0.034, a) * smoothstep(0.012, -0.004, p.y) * smoothstep(-0.045, -0.02, p.y));
    float eye = exp(-pow((a - 0.0325) / 0.0165, 2.0) - pow((p.y - 0.006) / 0.0125, 2.0));
    tone *= mix(vec3(1.0), vec3(0.85, 0.77, 0.77), eye * (0.5 + 0.45 * uAge));
    // After crying, or trying not to: the lids, and the end of the nose.
    float sore = 0.8 * exp(-pow((a - 0.0325) / 0.017, 2.0) - pow((p.y - 0.0095) / 0.0095, 2.0)) + 0.55 * exp(-pow(p.x / 0.014, 2.0) - pow((p.y - uMouth - 0.027) / 0.01, 2.0));
    tone *= mix(vec3(1.0), vec3(1.05, 0.72, 0.68), 0.75 * sore * uFeel.w);
    tone *= mix(vec3(1.0), vec3(1.015, 0.985, 0.87), smoothstep(0.034, 0.058, p.y));
    tone *= mix(vec3(0.95, 0.9, 0.88), vec3(1.035, 1.03, 1.02), blotch) * mix(0.955, 1.035, fine);
    #ifndef FACE_PLAIN
    // No two places on a face are the same colour: more blood here, less there, and a pore wherever you look closely.
    float mottle = cNoise(p * 118.0 + 2.0 * uOwn);
    tone *= mix(vec3(1.0), mix(vec3(1.0, 0.88, 0.85), vec3(0.985, 1.02, 1.0), smoothstep(0.25, 0.75, mottle)), 0.55 + 0.45 * uTone.x);
    tone *= 1.0 - 0.08 * smoothstep(0.52, 0.8, cNoise(p * 760.0)) * (1.0 - smoothstep(0.0004, 0.0011, cPx)) * (0.55 + 0.45 * uAge);
    // Weather breaks the small veins, on the cheeks and beside the nose.
    float thread = 1.0 - smoothstep(0.012, 0.05, abs(cNoise(p * vec3(300.0, 420.0, 300.0) + 7.0 * uOwn) - 0.5));
    thread *= smoothstep(0.42, 0.66, cNoise(p * 105.0 + 9.0)) * (1.0 - smoothstep(0.0004, 0.0012, cPx));
    float broken = exp(-pow((a - 0.043) / 0.015, 2.0) - pow((p.y + 0.014) / 0.014, 2.0)) + 0.8 * exp(-pow((a - 0.013) / 0.005, 2.0) - pow((p.y - uMouth - 0.028) / 0.009, 2.0));
    tone *= mix(vec3(1.0), vec3(0.92, 0.58, 0.56), thread * broken * uTone.x * uAge);
    #endif
    // Freckles, and the larger marks that years of weather leave.
    float where = exp(-pow((p.y + 0.012) / 0.024, 2.0)) * smoothstep(0.078, 0.03, a) + 0.25;
    vec3 q = p / 0.0043; vec3 id = floor(q);
    float dot1 = smoothstep(0.34, 0.16, distance(fract(q), 0.3 + 0.4 * vec3(cHash(id), cHash(id + 3.0), cHash(id + 7.0)))) * step(0.45, cHash(id + 11.0));
    tone *= mix(vec3(1.0), vec3(0.72, 0.53, 0.42), dot1 * where * uTone.y * (0.4 + 0.6 * cHash(id + 13.0)));
    float spot = smoothstep(0.72, 0.9, cNoise(p * 190.0 + 3.0 * uOwn)) * smoothstep(0.03, 0.055, a);
    tone *= mix(vec3(1.0), vec3(0.78, 0.63, 0.52), spot * uAge * uAge * 0.6);
    // Shaved, or not lately.
    float chin = smoothstep(uMouth + 0.026 - 0.35 * a, uMouth + 0.016 - 0.35 * a, p.y) * (1.0 - lip) * smoothstep(0.0, 0.0016, abs(p.y - uMouth) + 0.05 * max(0.0, a - 0.024));
    chin = max(chin, smoothstep(0.056, 0.063, a) * smoothstep(0.016, 0.0, p.y));
    if (uTone.z > 0.0) {
      // A jaw that is shaved every day is never the colour of the cheek above it.
      tone *= mix(vec3(1.0), vec3(0.87, 0.95, 1.0), chin * min(1.0, 2.0 * uTone.z));
      vec3 g = p / 0.0011; vec3 gi = floor(g);
      float prick = smoothstep(0.45, 0.2, distance(fract(g), 0.3 + 0.4 * vec3(cHash(gi), cHash(gi + 5.0), cHash(gi + 9.0)))) * step(0.3, cHash(gi + 2.0));
      float soft = clamp(1.6 - cPx / 0.0009, 0.0, 1.0);
      tone = mix(tone, mix(tone * vec3(0.80, 0.80, 0.84), uBeard, 0.35), chin * uTone.z * 0.55);
      tone = mix(tone, uBeard, chin * uTone.z * mix(0.12, prick * 0.8, soft));
    }
    // Under the hairs of the brow there are finer ones.
    float along = (a - ${f(BROW.from)}) / ${f(BROW.long)};
    float line = uArch.x + uArch.y * sin(3.1416 * min(1.0, 0.1 + along * 0.78)) - uArch.y * ${f(TAIL)} * along * along;
    float under = smoothstep(-0.06, 0.08, along) * smoothstep(1.02, 0.6, along) * exp(-pow((p.y - line - 0.0012) / (0.0031 - 0.0016 * along), 2.0));
    #ifdef FACE_PLAIN
    // On a phone nothing finer than this is left of a brow, nor of the lashes that make an eye look open.
    tone = mix(tone, uBrow * 0.7, min(0.95, 1.5 * under));
    vec2 lash = vec2((a - ${f(BALL.x)}) / 0.0155, p.y - ${f(BALL.y)});
    float lid = ${f(LID)} * sqrt(max(0.0, 1.0 - lash.x * lash.x));
    tone = mix(tone, uBrow * 0.3, 0.9 * smoothstep(1.02, 0.86, abs(lash.x)) * exp(-pow((lash.y - lid - 0.0012) / 0.0018, 2.0)));
    #else
    tone = mix(tone, uBrow, 0.42 * under);
    #endif
    // Lines hold the dark.
    float crease = 1.0 - smoothstep(-0.0008, 0.00004, cH);
    tone *= mix(vec3(1.0), vec3(0.74, 0.58, 0.51), crease);
    cShade = 1.0;
    // How much of the sky each place can see: little in the sockets, beside and under the nose, below the lip and under the jaw.
    cOpen = 1.0 - 0.5 * exp(-pow((a - 0.026) / 0.017, 2.0) - pow((p.y - 0.0175) / 0.0095, 2.0));
    cOpen *= 1.0 - 0.34 * exp(-pow((a - 0.0185) / 0.0055, 2.0) - pow((p.y - uMouth - 0.03) / 0.016, 2.0));
    cOpen *= 1.0 - 0.42 * exp(-pow(p.x / 0.014, 2.0) - pow((p.y - uMouth - 0.0135) / 0.0055, 2.0));
    cOpen *= 1.0 - 0.4 * exp(-pow(p.x / 0.02, 2.0) - pow((p.y - uMouth + 0.0155) / 0.0055, 2.0));
    cOpen *= 1.0 - 0.2 * smoothstep(0.034, 0.05, a) * smoothstep(0.0, -0.03, p.y) * smoothstep(0.075, 0.06, a);
    cOpen *= mix(1.0, 0.7, smoothstep(uMouth - 0.036, uMouth - 0.056, p.y));
    #ifdef FACE_PLAIN
    // There is no shading of what lies close together there either, so the hollows carry it all.
    cOpen *= sqrt(cOpen);
    #endif
    #ifdef UNDER_BRIM
    cOpen *= underBrim(p);
    #endif
    vec2 nostril = (vec2(a, p.y) - uNose.xy) / vec2(0.0033, 0.0016);
    tone *= mix(vec3(1.0), mix(vec3(0.22, 0.09, 0.075), vec3(0.34, 0.17, 0.145), uNose.z), smoothstep(1.4 + 0.5 * uNose.z, 0.4 - 0.3 * uNose.z, length(nostril)));
    // Lips.
    // They have no edge of their own: the colour thins out into the skin.
    lip = smoothstep(1.16, 0.55, vMade.y + 0.22 * (fine - 0.5));
    vec3 lips = mix(tone, uLips, uRed) * mix(0.86, 1.08, fine);
    // The line where they meet is only dark in the middle: at the corners the red runs out into the skin.
    float side = a / uWide;
    lips *= mix(mix(0.45, 0.8, smoothstep(0.5, 0.95, side)), 1.0, smoothstep(0.0, 0.16, vMade.y));
    lip *= smoothstep(1.02, 0.8, side);
    #ifdef FACE_PLAIN
    lips *= vec3(0.9, 0.8, 0.8);
    #endif
    // Each corner is tucked in, and lies in its own soft shade.
    tone *= 1.0 - 0.24 * exp(-pow((a - uWide) / 0.0042, 2.0) - pow((p.y - uMouth - 0.001) / 0.0046, 2.0));
    tone = mix(tone, lips, lip);
    cRough = mix(mix(0.56, 0.42, exp(-pow(p.x / 0.02, 2.0)) * smoothstep(-0.04, -0.02, p.y)), 0.44, lip) + 0.1 * uAge * (1.0 - lip) - 0.08 * fine;
    cRough = mix(cRough, 0.75, crease);
    cGloss = 0.62 * (1.0 - 0.7 * crease) * mix(0.5, 1.0, cOpen) + 0.2 * uSoak;
    // Wet, it shines in small broken pieces and not all over.
    cWet = mix(0.6, 0.2, smoothstep(0.5, 0.75, cNoise(p * vec3(260.0, 110.0, 260.0) + 3.0)));
    // In the hollow of the eye less of the sky comes in.
    cShade *= mix(1.0, 0.8, exp(-pow((a - 0.026) / 0.014, 2.0) - pow((p.y - 0.018) / 0.0075, 2.0)));
  } else if (vMade.x < 1.5) {
    tone = mix(vec3(0.42, 0.13, 0.11), tone * vec3(0.95, 0.7, 0.66), vMade.z);
    tone *= mix(vec3(1.0), vec3(1.08, 0.7, 0.66), uFeel.w);
    tone = mix(tone, uBrow * 0.22, 0.85 * vMade.y * smoothstep(0.15, 0.7, vMade.z));
    cRough = mix(0.22, 0.05, uFeel.w); cGloss = 1.0; cShade = mix(0.5, 1.0, vMade.z);
  } else if (vMade.x < 2.5) {
    tone = mix(vec3(0.105, 0.026, 0.021), uLips * 0.8, vMade.z * vMade.z * vMade.z);
    cRough = 0.24; cShade = 1.0;
  } else if (vMade.x < 3.5) {
    tone = uBrow * vMade.z * (0.8 + 0.5 * vMade.y); cRough = 0.62; cShade = 1.0;
  } else {
    // Teeth, each with its own edges, and dim at the back.
    float w = 0.0072 + 0.05 * a;
    float gap = abs(fract(p.x / 0.0081) - 0.5);
    tone = vec3(0.53, 0.475, 0.38) * mix(0.45, 1.0, smoothstep(0.5, 0.4, gap)) * mix(0.06, 1.0, pow(smoothstep(0.022, 0.003, a), 1.4)) * mix(0.4, 1.0, vMade.y);
    cRough = 0.18; cShade = 1.0;
  }
  diffuseColor.rgb = tone;`;

export function complexion(look: Complexion, skull: Skull, own: number, feel: Felt, plain: boolean): THREE.MeshStandardMaterial {
  const { bones } = look;
  const shade = plain ? undefined : look.brim;
  const m = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.55, emissive: 0x3a2018, emissiveIntensity: 0.16 });
  const skin = new THREE.Color(look.skin);
  const lips = skin.clone().multiply(bones.man ? new THREE.Color(0.84, 0.5, 0.46) : new THREE.Color(0.7, 0.33, 0.33));
  if (look.rouge) lips.lerp(new THREE.Color(0x9c2430), look.rouge);
  lips.lerp(skin, 0.25 * clamp(bones.age));
  const uniforms = {
    uAge: { value: bones.age },
    uOwn: { value: own },
    uFeel: feel,
    uTone: { value: new THREE.Vector3(look.ruddy ?? 0.3, look.freckles ?? 0, look.stubble ?? 0) },
    uBeard: { value: new THREE.Color(look.beard ?? look.brow) },
    uBrow: { value: new THREE.Color(look.brow) },
    uLips: { value: lips },
    uRoots: { value: new THREE.Color(look.roots) },
    uBack: { value: look.back ?? 0 },
    uMouth: { value: skull.mouth },
    uWide: { value: skull.wide },
    uRed: { value: bones.man ? 0.62 : 0.8 },
    uArch: { value: new THREE.Vector2(skull.brow(0) - skull.arch * Math.sin(0.1 * Math.PI), skull.arch) },
    uNose: { value: new THREE.Vector3(0.0066 * (bones.nose?.wide ?? 1), skull.base + 0.0004, bones.soft ?? 0) },
  };
  m.customProgramCacheKey = () => 'life-complexion' + (plain ? '-plain' : '') + (shade ? '-brim' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFace; varying vec3 vCut; varying vec3 vMade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position; vMade = aFace;');
    s.fragmentShader = steady(s.fragmentShader).replace(
      '#include <common>',
      `#include <common>${plain ? '\n#define FACE_PLAIN' : ''}
      varying vec3 vCut, vMade;
      uniform float uAge, uOwn, uMouth, uWide, uRed;
      uniform vec4 uFeel;
      uniform vec3 uTone, uBeard, uBrow, uLips, uRoots;
      uniform float uBack;
      uniform vec2 uArch; uniform vec3 uNose;
      float cGrown = 0.0, cOpen = 1.0;
      ${HAIRLINE}`,
    );
    fabric(s, {
      height: plain ? 'return 0.0;' : `if (vMade.x > 0.5) return 0.0;\n${RELIEF}`,
      look:
        LOOK +
        `
        {
          // Above the line where the hair begins it is hair that shows, thinly at first.
          float grown = aboveHairline(p, uBack) + 0.11 * (cNoise(p * 160.0) - 0.5) + 0.09 * (cNoise(p * vec3(700.0, 90.0, 300.0)) - 0.5);
          // Hair that stands over the forehead shades the top of it.
          cShade *= 1.0 - 0.3 * smoothstep(-0.2, 0.0, aboveHairline(p, uBack)) * step(vMade.x, 0.5) * step(p.z, 1.0);
          cGrown = smoothstep(-0.03, 0.075, grown) * step(vMade.x, 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, uRoots, 0.95 * cGrown);
          cShade *= 1.0 - 0.45 * cGrown;
        }`,
      thirst: '0.2',
    });
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>\nif (vMade.x < 0.5) {${FLESH}\nreflectedLight.indirectDiffuse *= cOpen; reflectedLight.directDiffuse *= mix(1.0, cOpen, 0.45);\n}
      // Nothing shines down among the roots.
      reflectedLight.directSpecular *= 1.0 - cGrown; reflectedLight.indirectSpecular *= 1.0 - cGrown;`,
    );
    lamplit(s);
    shaded(s, shade, 'vCut');
    moonlit(s);
  };
  return m;
}

/** Both eyeballs in one mesh. They never turn: the shader looks the way `look` says, x to the left and y down, in radians. */
export function eyeballs(iris: THREE.ColorRepresentation, age: number, fine: boolean, feel: Felt, brim?: Complexion['brim']) {
  const shade = fine ? brim : undefined;
  const look = { value: new THREE.Vector2() };
  const lids = { value: new THREE.Vector2(0.0048, 0.0054) };
  const one = new THREE.SphereGeometry(BALL.r, fine ? 24 : 12, fine ? 18 : 9, 0, Math.PI, 0.35, Math.PI - 0.7);
  const g = new THREE.BufferGeometry();
  const at: number[] = [];
  const nor: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  for (const e of [1, -1]) {
    const first = at.length / 3;
    const p = one.attributes.position;
    for (let i = 0; i < p.count; i++) {
      at.push(p.getX(i) + BALL.x * e, p.getY(i) + BALL.y, p.getZ(i) + BALL.z);
      nor.push(p.getX(i) / BALL.r, p.getY(i) / BALL.r, p.getZ(i) / BALL.r);
      side.push(e);
    }
    for (const k of one.index!.array) index.push(first + k);
  }
  one.dispose();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(index);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.13 });
  const uniforms = { uLook: look, uLid: lids, uIris: { value: new THREE.Color(iris) }, uAge: { value: age }, uFeel: feel };
  m.customProgramCacheKey = () => 'life-eye' + (shade ? '-brim' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSide; varying vec3 vBall; varying vec3 vSee; varying float vSide;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBall = normal; vSide = aSide;
        vSee = normalize((inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position);`,
      );
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBall, vSee; varying float vSide;
        uniform vec2 uLook, uLid; uniform vec3 uIris; uniform float uAge; uniform vec4 uFeel;
        float eHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float eNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(eHash(i), eHash(i + vec2(1, 0)), f.x), mix(eHash(i + vec2(0, 1)), eHash(i + vec2(1, 1)), f.x), f.y); }
        vec3 eAxis; float eCorner = 0.0; float eIn = 0.0;`,
      )
      .replace(
        '#include <alphamap_fragment>',
        `{
          vec3 b = normalize(vBall);
          vec2 turn = uLook + vec2(0.035 * vSide, 0.0);
          eAxis = normalize(vec3(sin(turn.x) * cos(turn.y), -sin(turn.y), cos(turn.x) * cos(turn.y)));
          vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), eAxis)), ey = cross(eAxis, ex);
          // Seen through the clear front of the eye, the iris lies a little way in.
          vec2 q = vec2(dot(b, ex), dot(b, ey));
          vec3 see = normalize(vSee);
          vec2 deep = q - vec2(dot(see, ex), dot(see, ey)) * 0.13 * smoothstep(0.62, 0.3, length(q));
          float r = length(deep), way = atan(deep.y, deep.x);
          float px = fwidth(r) + 1e-4;
          const float R = 0.452;
          eIn = dot(b, eAxis) > 0.0 ? 1.0 - smoothstep(R - 0.03 - px, R + 0.03 + px, r) : 0.0;
          float t = r / R;
          float fibre = eNoise(vec2(way * 14.0, t * 2.2)) * 0.6 + eNoise(vec2(way * 34.0 + 9.0, t * 3.4)) * 0.4;
          vec3 iris = mix(vec3(dot(uIris, vec3(0.33))), uIris, 0.55) * (0.35 + 0.8 * fibre) * mix(1.15, 0.8, t);
          iris = mix(iris, uIris * vec3(1.5, 1.05, 0.6) * (0.6 + 0.7 * fibre), smoothstep(0.62, 0.42, t) * 0.55);
          iris *= mix(1.0, 0.22, smoothstep(0.78, 1.0, t));
          // Out of doors an eye is darker than its colour, and never as strong.
          iris = mix(vec3(dot(iris, vec3(0.33))), iris, 0.72) * 0.74;
          iris *= smoothstep(0.35 - px * 2.0, 0.39 + px * 2.0, t) * 0.985 + 0.015;
          // The far side of the iris is lit through the front of the eye.
          iris *= 1.0 + 0.5 * clamp(-deep.y / R, 0.0, 1.0);
          float across = b.x * vSide;
          vec3 white = mix(vec3(0.5, 0.455, 0.42), vec3(0.47, 0.405, 0.335), uAge * 0.6);
          float vein = smoothstep(0.07, 0.0, abs(eNoise(vec2(b.y * 26.0 + 3.0 * eNoise(b.xy * 9.0), b.x * 7.0 + vSide * 5.0)) - 0.5));
          white *= mix(vec3(1.0), vec3(0.95, 0.60, 0.55), vein * smoothstep(0.35, 0.85, abs(b.x)) * (0.35 + 0.4 * uAge + 0.5 * uFeel.w));
          white = mix(white, vec3(0.62, 0.24, 0.2), smoothstep(-0.72, -0.93, across));
          diffuseColor.rgb = mix(white, iris, eIn);
          // The lids and lashes keep the sky off the top of the ball, and it darkens into the corners.
          float h = b.y * ${f(BALL.r)};
          float edge = max(1.0 - b.x * b.x / 0.98, 0.0);
          float top = smoothstep(-0.0004, 0.0068, uLid.x * sqrt(edge) - h);
          float foot = smoothstep(0.0, 0.0018, h + uLid.y * sqrt(edge) + 0.0006);
          float shade = mix(0.1, 1.0, top) * mix(0.55, 1.0, foot) * mix(0.42, 1.0, smoothstep(1.0, 0.72, abs(b.x)));
          diffuseColor.rgb *= shade;
          eCorner = shade;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // The clear front stands out from the ball, so the light sits on it by itself.
        vec3 axis = normalize((viewMatrix * vec4(0.0)).xyz + normalMatrixOf(eAxis));
        normal = normalize(mix(normal, normalize(normal - axis * 0.42), eIn));`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#if NUM_HEMI_LIGHTS > 0
        {
          // The sky and the ground, as a wet thing shows them.
          vec3 view = normalize(vViewPosition);
          vec3 ray = reflect(-view, normal);
          float up = inverseTransformDirection(ray, viewMatrix).y;
          float bare = 0.03 + 0.97 * pow(1.0 - clamp(dot(view, normal), 0.0, 1.0), 5.0);
          vec3 sky = hemisphereLights[0].skyColor * smoothstep(0.08, 0.42, up) * 1.1 + hemisphereLights[0].groundColor * 0.25;
          outgoingLight += sky * min(bare, 0.35) * smoothstep(0.3, 0.75, eCorner);
        }
        #endif
        #include <opaque_fragment>`,
      )
      .replace(
        'void main() {',
        `${shade ? '' : 'uniform mat3 normalMatrix;'}\nvec3 normalMatrixOf(vec3 v) { return normalMatrix * v; }\nvoid main() {`,
      )
      .replace('(viewMatrix * vec4(0.0)).xyz + ', '');
    lamplit(s, true);
    shaded(s, shade, `vec3(vSide * ${f(BALL.x)}, ${f(BALL.y)}, ${f(BALL.z)}) + ${f(BALL.r)} * vBall`);
    moonlit(s, 0.4);
  };
  return { geometry: g, material: m, look, lids };
}
