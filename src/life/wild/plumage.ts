/**
 * What birds are made of. The body is sculpted; the wings are an arm with some thickness and a row of
 * separate flight feathers, each of which knows two places: spread in the air, and laid along the body.
 * The vertex shader bends and folds them, and the fragment shader draws the coat, so that a crisp edge
 * between black and white costs no corners.
 */
import * as THREE from 'three';
import { steady } from '../steady';
import { clamp, lerp, smooth } from '../rig';
import { evenAxis, primDistance, sculpt, type Prim, type V3 } from '../sculpt';

export type Species = 'gull' | 'gannet' | 'puffin' | 'wader' | 'lark' | 'owl' | 'petrel' | 'eagle' | 'swallow' | 'chough' | 'crow';

/** How far along a feather or a row of them: `q` 0 at the body, 1 at the wing tip; `v` 0 at the root, 1 at the end. */
type Dye = (q: number, v: number) => number;

interface Wing {
  /** Half span, and the depth of the wing at the body. */
  span: number;
  chord: number;
  /** Where the wrist and the end of the hand are, as parts of the span. */
  wrist: number;
  hand: number;
  /** How far the wrist stands forward and the tip falls back, in chords. */
  fore: number;
  sweep: number;
  arm: number;
  tips: number;
  /** How far out the last feather points, radians from straight back, and how narrow the outer ones are. */
  splay: number;
  slim: number;
  /** Folded, how far the longest feathers reach along the body: 1 is the end of it. */
  reach: number;
  cover: Dye;
  below: number;
  second: Dye;
  prime: Dye;
  /** The flight feathers from beneath, as far out as `dark` of the way to the tip. */
  under: number;
  dark: number;
}

export interface Look {
  length: number;
  legs: number;
  cell: number;
  prims: Prim[];
  neck: V3;
  /** Rings of the bill from the face out: z, top, bottom, half width. */
  bill: [number, number, number, number][];
  /** GLSL. Colours the body from `p`, the place on a bird at rest, and the bill from `v` (-1 below, 1 above) and `u` along it. */
  coat: string;
  horn: string;
  iris: number;
  /** Bare skin round the eye. */
  ring: number;
  /** Eye against the usual size, and how far forward and up it sits, in heads. */
  eye: [number, number, number];
  legColor: number;
  webbed?: boolean;
  wing: Wing;
  tail: {
    long: number;
    count: number;
    spread: number;
    width: number;
    /** Outer feathers against the middle one. */ outer: number;
    dye: Dye;
  };
  /** How pale the edge of each small feather is. */
  fringe: number;
  gloss?: number;
}

const P = (bone: number, a: V3, b: V3, ra: number, rb: number, k = 0.02, squash?: Prim['squash']): Prim => ({
  bone,
  a,
  b,
  ra,
  rb,
  k,
  squash,
});
const FLAT = (s: number): Prim['squash'] => [{ n: [1, 0, 0], s }];
const tint = new THREE.Color();
/** A colour as the shader wants it. */
const rgb = (hex: number) => {
  tint.setHex(hex);
  return `vec3(${tint.r.toFixed(4)}, ${tint.g.toFixed(4)}, ${tint.b.toFixed(4)})`;
};
const mixHex = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(k)).getHex();

export const LOOKS: Record<Species, Look> = {
  gull: {
    length: 0.6,
    legs: 0.1,
    cell: 0.017,
    prims: [
      P(0, [0, -0.006, 0.07], [0, 0.002, -0.06], 0.069, 0.052, 0.03),
      P(0, [0, 0.002, -0.05], [0, 0.01, -0.17], 0.052, 0.02, 0.03),
      P(0, [0, 0.028, 0.125], [0, 0.066, 0.168], 0.049, 0.037, 0.05),
      P(1, [0, 0.084, 0.182], [0, 0.082, 0.198], 0.038, 0.034, 0.03),
      P(1, [0, 0.08, 0.215], [0, 0.077, 0.232], 0.025, 0.017, 0.03),
    ],
    neck: [0, 0.04, 0.15],
    bill: [
      [0.226, 0.0925, 0.0615, 0.0125],
      [0.24, 0.0898, 0.0665, 0.0088],
      [0.256, 0.0884, 0.0655, 0.0074],
      [0.269, 0.0865, 0.0642, 0.0064],
      [0.279, 0.0828, 0.0662, 0.005],
      [0.2865, 0.0765, 0.0655, 0.0034],
      [0.2895, 0.0695, 0.063, 0.0013],
    ],
    coat: `vec3 c = ${rgb(0xf3f3ef)};
      c = mix(c, ${rgb(0x98a7b3)}, S(0.024, 0.03, p.y + 0.12 * min(0.0, p.z + 0.08)) * S(0.098, 0.088, p.z) * S(-0.155, -0.142, p.z));
      return c * mix(1.0, 0.88, S(-0.02, -0.07, p.y));`,
    horn: `vec3 c = mix(${rgb(0xe9b63c)}, ${rgb(0xf2d583)}, S(0.8, 1.0, u));
      return mix(c, ${rgb(0xc8301a)}, S(0.13, 0.08, length(vec2((u - 0.68) * 0.9, (v + 0.62) * 0.18))));`,
    iris: 0xe6d99a,
    ring: 0xd98a32,
    eye: [0.92, 0.62, 0.3],
    legColor: 0xdc9a8c,
    webbed: true,
    wing: {
      span: 0.7,
      chord: 0.185,
      wrist: 0.42,
      hand: 0.7,
      fore: 0.34,
      sweep: 0.75,
      arm: 11,
      tips: 9,
      splay: 1.12,
      slim: 0.72,
      reach: 1.3,
      cover: () => 0x98a7b3,
      below: 0xf0f1ee,
      second: (_q, v) => (v > 0.84 ? 0xf6f6f2 : 0x98a7b3),
      prime: (q, v) => {
        if (v > 0.965) return 0xf3f3ee;
        return v > lerp(1.02, 0.28, smooth(0.25, 0.95, q)) ? 0x1c1e22 : 0x9dabb6;
      },
      under: 0xe3e6e6,
      dark: 0.8,
    },
    tail: { long: 0.125, count: 10, spread: 0.62, width: 0.019, outer: 0.93, dye: () => 0xf6f6f2 },
    fringe: 0.1,
  },
  gannet: {
    length: 0.95,
    legs: 0.09,
    cell: 0.024,
    prims: [
      P(0, [0, 0, 0.12], [0, 0, -0.1], 0.09, 0.066, 0.03),
      P(0, [0, 0, -0.1], [0, 0.008, -0.27], 0.062, 0.02, 0.03),
      P(0, [0, 0.018, 0.18], [0, 0.045, 0.29], 0.064, 0.047, 0.05),
      P(1, [0, 0.055, 0.315], [0, 0.056, 0.338], 0.05, 0.044, 0.03),
      P(1, [0, 0.053, 0.355], [0, 0.052, 0.378], 0.034, 0.024, 0.03),
    ],
    neck: [0, 0.03, 0.22],
    bill: [
      [0.366, 0.0815, 0.027, 0.021],
      [0.392, 0.0755, 0.0305, 0.0158],
      [0.425, 0.0685, 0.0335, 0.0122],
      [0.462, 0.0592, 0.0352, 0.0082],
      [0.49, 0.0495, 0.036, 0.0046],
      [0.505, 0.0412, 0.0362, 0.0014],
    ],
    coat: `vec3 c = mix(${rgb(0xf7f6f1)}, ${rgb(0xe6bb63)}, S(0.215, 0.315, p.z + 0.35 * (p.y - 0.04)) * 0.92);
      // Bare black skin: from the bill to the eye, and a line down the chin.
      float lore = abs(p.y - 0.062 + (p.z - 0.36) * 0.12);
      c = mix(c, vec3(0.012), S(0.006, 0.0035, lore) * S(0.352, 0.36, p.z));
      c = mix(c, vec3(0.012), S(0.374, 0.378, p.z));
      c = mix(c, vec3(0.012), S(0.0045, 0.0028, abs(p.x)) * S(0.3, 0.306, p.z) * S(0.03, 0.026, p.y));
      return c * mix(1.0, 0.9, S(-0.03, -0.09, p.y));`,
    horn: `vec3 c = mix(${rgb(0x9db4c2)}, ${rgb(0xc3d2da)}, S(0.0, 0.8, u));
      return mix(c, vec3(0.015), max(S(0.1, 0.05, abs(v - 0.42)) * S(0.92, 0.8, u), S(0.06, 0.02, u)));`,
    iris: 0xcfe0e4,
    ring: 0x3f7fae,
    eye: [0.9, 0.5, 0.18],
    legColor: 0x3a3e40,
    webbed: true,
    wing: {
      span: 0.98,
      chord: 0.2,
      wrist: 0.43,
      hand: 0.72,
      fore: 0.42,
      sweep: 0.95,
      arm: 13,
      tips: 9,
      splay: 1.14,
      slim: 0.66,
      reach: 1.22,
      cover: (q) => (q > 0.62 ? 0x232226 : 0xf6f5f0),
      below: 0xf4f3ee,
      second: () => 0xf7f6f1,
      prime: (_q, v) => (v < 0.1 ? 0x2e2c2e : 0x1d1b1d),
      under: 0xf0efe9,
      dark: 0.5,
    },
    tail: { long: 0.19, count: 10, spread: 0.6, width: 0.021, outer: 0.55, dye: () => 0xf6f5f0 },
    fringe: 0.06,
  },
  puffin: {
    length: 0.3,
    legs: 0.075,
    cell: 0.0104,
    prims: [
      P(0, [0, 0.008, 0.03], [0, -0.026, -0.075], 0.062, 0.03, 0.02),
      P(0, [0, 0.042, 0.052], [0, 0.072, 0.07], 0.046, 0.04, 0.04),
      P(1, [0, 0.087, 0.083], [0, 0.09, 0.095], 0.041, 0.039, 0.02),
      P(1, [0, 0.085, 0.112], [0, 0.084, 0.124], 0.031, 0.026, 0.02, FLAT(0.8)),
    ],
    neck: [0, 0.045, 0.07],
    bill: [
      [0.128, 0.1155, 0.0535, 0.0165],
      [0.14, 0.1185, 0.0515, 0.0135],
      [0.151, 0.1172, 0.0522, 0.0112],
      [0.162, 0.1105, 0.0545, 0.009],
      [0.173, 0.0982, 0.0578, 0.0068],
      [0.1825, 0.0818, 0.0608, 0.0042],
      [0.187, 0.0682, 0.0612, 0.0016],
    ],
    coat: `float x = abs(p.x);
      float line = p.z < 0.045 ? mix(-0.03, 0.018, S(-0.09, 0.045, p.z)) : mix(0.018, 0.046, S(0.045, 0.075, p.z));
      float black = S(-0.0015, 0.0015, p.y - line);
      vec2 f = (vec2(p.z, p.y) - vec2(0.098, 0.087)) / vec2(0.037, 0.0265);
      float cheek = S(1.03, 0.97, length(f)) * S(0.0125, 0.0155, x);
      vec3 white = ${rgb(0xf1eee7)};
      vec3 c = mix(white, ${rgb(0x18181d)}, black * (1.0 - cheek));
      // The cheek is dusted with grey towards the nape, with a crease running back from the eye.
      c = mix(c, ${rgb(0xb9b8b6)}, cheek * (0.75 * S(0.0, -0.95, f.x) + 0.5 * S(0.05, 0.015, abs(f.y - 0.22 + 0.25 * f.x)) * S(0.05, -0.25, f.x)));
      return c * mix(1.0, 0.86, S(-0.02, -0.06, p.y));`,
    horn: `float slant = u + 0.1 * v * v;
      vec3 c = ${rgb(0xf04a16)};
      c = mix(c, ${rgb(0xf6d98a)}, S(0.075, 0.055, abs(slant - 0.44)));
      c = mix(c, ${rgb(0x3d5469)}, S(0.38, 0.36, slant));
      c = mix(c, ${rgb(0xf3cf86)}, S(0.13, 0.1, slant));
      return c * (1.0 - 0.3 * S(0.6, 0.62, u) * S(0.022, 0.008, abs(fract(slant * 7.0) - 0.5) / 7.0));`,
    iris: 0x3a2a22,
    ring: 0xd6401c,
    eye: [1.0, 0.5, 0.18],
    legColor: 0xf0682a,
    webbed: true,
    wing: {
      span: 0.3,
      chord: 0.092,
      wrist: 0.4,
      hand: 0.7,
      fore: 0.28,
      sweep: 0.7,
      arm: 9,
      tips: 9,
      splay: 1.05,
      slim: 0.75,
      reach: 1.06,
      cover: () => 0x1a1a1f,
      below: 0x77767a,
      second: (_q, v) => (v > 0.9 ? 0x2a2a30 : 0x1c1c21),
      prime: () => 0x17171b,
      under: 0x86858a,
      dark: 1.2,
    },
    tail: { long: 0.045, count: 8, spread: 0.6, width: 0.0085, outer: 0.85, dye: () => 0x17171b },
    fringe: 0.05,
  },
  wader: {
    length: 0.4,
    legs: 0.13,
    cell: 0.013,
    prims: [
      P(0, [0, -0.002, 0.045], [0, 0, -0.055], 0.054, 0.038, 0.02),
      P(0, [0, 0, -0.05], [0, 0.006, -0.125], 0.034, 0.013, 0.02),
      P(0, [0, 0.028, 0.085], [0, 0.06, 0.108], 0.033, 0.026, 0.03),
      P(1, [0, 0.074, 0.115], [0, 0.076, 0.126], 0.0285, 0.026, 0.02),
      P(1, [0, 0.074, 0.14], [0, 0.073, 0.15], 0.0165, 0.0115, 0.02),
    ],
    neck: [0, 0.03, 0.09],
    bill: [
      [0.147, 0.0835, 0.0635, 0.0078],
      [0.162, 0.0798, 0.0662, 0.0054],
      [0.195, 0.0762, 0.0652, 0.0042],
      [0.23, 0.0718, 0.0618, 0.0036],
      [0.258, 0.0672, 0.0588, 0.0028],
      [0.272, 0.0635, 0.0585, 0.0014],
    ],
    coat: `float bib = S(-0.0015, 0.0015, p.z - 0.052 + 0.35 * max(0.0, p.y + 0.02));
      float back = S(-0.0015, 0.0015, p.y - 0.004) * S(-0.068, -0.064, p.z);
      vec3 c = mix(${rgb(0xf4f2ec)}, ${rgb(0x17171b)}, max(bib, back));
      return c * mix(1.0, 0.86, S(-0.015, -0.055, p.y));`,
    horn: `return mix(${rgb(0xee4a1c)}, ${rgb(0xf08a3c)}, S(0.55, 1.0, u));`,
    iris: 0xc8231c,
    ring: 0xf0521e,
    eye: [1.05, 0.55, 0.22],
    legColor: 0xe0918c,
    wing: {
      span: 0.4,
      chord: 0.115,
      wrist: 0.41,
      hand: 0.71,
      fore: 0.34,
      sweep: 0.8,
      arm: 10,
      tips: 9,
      splay: 1.08,
      slim: 0.62,
      reach: 1.1,
      cover: (q, v) => (v > 0.8 && q > 0.34 && q < 0.7 ? 0xf4f2ec : 0x1c1b1e),
      below: 0xf2f0ea,
      second: (q, v) => (q > 0.18 && v < 0.5 ? 0xf4f2ec : 0x1d1c1f),
      prime: (q, v) => (q < 0.75 && v > 0.12 && v < 0.5 - 0.25 * q ? 0xe8e6e0 : 0x18171a),
      under: 0xc9c7c2,
      dark: 0.82,
    },
    tail: { long: 0.075, count: 10, spread: 0.6, width: 0.0115, outer: 0.94, dye: (_q, v) => (v > 0.62 ? 0x17171b : 0xf4f2ec) },
    fringe: 0.08,
  },
  swallow: {
    length: 0.18,
    legs: 0.012,
    cell: 0.0075,
    prims: [P(0, [0, 0, 0.025], [0, 0, -0.055], 0.0225, 0.008, 0.02), P(1, [0, 0.007, 0.045], [0, 0.0075, 0.052], 0.0182, 0.016, 0.02)],
    neck: [0, 0.002, 0.035],
    bill: [
      [0.062, 0.0125, 0.0005, 0.0068],
      [0.07, 0.0092, 0.002, 0.0046],
      [0.0765, 0.0048, 0.0022, 0.0012],
    ],
    coat: `vec3 blue = ${rgb(0x16224a)};
      vec3 c = mix(${rgb(0xf1e2cb)}, blue, S(-0.002, 0.001, p.y + 0.06 * p.z));
      c = mix(c, blue, S(0.024, 0.026, p.z) * S(0.038, 0.036, p.z));
      return mix(c, ${rgb(0x96341c)}, S(0.036, 0.038, p.z) * max(S(0.004, 0.002, p.y), S(0.059, 0.062, p.z)));`,
    horn: `return vec3(0.02);`,
    iris: 0x120c0a,
    ring: 0x101014,
    eye: [1.15, 0.5, 0.15],
    legColor: 0x2a2422,
    wing: {
      span: 0.17,
      chord: 0.058,
      wrist: 0.32,
      hand: 0.62,
      fore: 0.34,
      sweep: 1.5,
      arm: 7,
      tips: 9,
      splay: 0.98,
      slim: 0.6,
      reach: 1.7,
      cover: () => 0x17244c,
      below: 0xd8c4a8,
      second: () => 0x16182a,
      prime: () => 0x13141d,
      under: 0x5a5658,
      dark: 1.2,
    },
    tail: { long: 0.04, count: 8, spread: 0.55, width: 0.0052, outer: 2.6, dye: (_q, v) => (v > 0.5 && v < 0.8 ? 0x30395c : 0x141d3a) },
    fringe: 0.03,
    gloss: 0.42,
  },
  lark: {
    length: 0.18,
    legs: 0.03,
    cell: 0.009,
    prims: [P(0, [0, 0, 0.02], [0, 0, -0.05], 0.029, 0.013, 0.02), P(1, [0, 0.022, 0.05], [0, 0.024, 0.056], 0.021, 0.019, 0.02)],
    neck: [0, 0.01, 0.035],
    bill: [
      [0.07, 0.0275, 0.0145, 0.0062],
      [0.08, 0.0245, 0.0155, 0.004],
      [0.0905, 0.0192, 0.0166, 0.001],
    ],
    coat: `float up = S(-0.008, 0.008, p.y - 0.2 * max(0.0, p.z));
      float streak = S(0.35, 0.75, bNoise(vec2(p.x * 260.0 + 9.0, p.z * 55.0)));
      vec3 c = mix(mix(${rgb(0xeadcbd)}, ${rgb(0x9a7a50)}, 0.6 * streak * S(0.0, 0.03, p.z)), mix(${rgb(0x9a8060)}, ${rgb(0x4a3826)}, streak), up);
      return mix(c, ${rgb(0xe9d8b2)}, 0.8 * S(0.0022, 0.0012, abs(p.y - 0.0345 - 0.1 * (p.z - 0.055))) * S(0.05, 0.056, p.z));`,
    horn: `return mix(${rgb(0x5a4632)}, ${rgb(0xb79c74)}, S(0.1, -0.3, v));`,
    iris: 0x1c120c,
    ring: 0xd9c49c,
    eye: [1.05, 0.5, 0.2],
    legColor: 0xb08a68,
    wing: {
      span: 0.17,
      chord: 0.068,
      wrist: 0.4,
      hand: 0.68,
      fore: 0.24,
      sweep: 0.45,
      arm: 8,
      tips: 9,
      splay: 1.08,
      slim: 0.8,
      reach: 1.12,
      cover: (_q, v) => (v > 0.85 ? 0xcbb894 : 0x755f45),
      below: 0xc9b48e,
      second: (_q, v) => (v > 0.88 ? 0xe6d7b6 : 0x5f4527),
      prime: () => 0x503a22,
      under: 0xa08a68,
      dark: 1.2,
    },
    tail: { long: 0.06, count: 8, spread: 0.6, width: 0.0072, outer: 0.95, dye: (q) => (q > 0.9 ? 0xf0e6d0 : 0x4c3820) },
    fringe: 0.5,
  },
  owl: {
    length: 0.36,
    legs: 0.07,
    cell: 0.0125,
    prims: [
      P(0, [0, 0, 0.04], [0, -0.01, -0.12], 0.075, 0.03, 0.03),
      P(0, [0, 0.015, 0.08], [0, 0.02, 0.11], 0.066, 0.066, 0.05),
      P(1, [0, 0.025, 0.125], [0, 0.025, 0.14], 0.07, 0.068, 0.02),
    ],
    neck: [0, 0.015, 0.1],
    bill: [
      [0.196, 0.036, 0.012, 0.0085],
      [0.211, 0.026, 0.004, 0.0062],
      [0.2155, 0.012, -0.002, 0.0036],
      [0.2135, -0.001, -0.0055, 0.0012],
    ],
    coat: `float x = abs(p.x);
      float up = S(0.012, 0.035, p.y + 0.25 * min(0.0, p.z));
      vec3 buff = mix(${rgb(0xd9b377)}, ${rgb(0xa99a88)}, 0.55 * bNoise(p.xz * 60.0));
      vec3 c = mix(${rgb(0xf8f4ea)}, buff, up);
      // A heart for a face, with a thin brown edge.
      float d = length(vec2(x * 0.96 - 0.008, (p.y - 0.022 + 0.3 * x * S(0.03, 0.0, x)) * 0.92));
      float face = S(0.158, 0.163, p.z);
      c = mix(c, ${rgb(0xfbf8f0)}, face * S(0.0535, 0.051, d));
      c = mix(c, ${rgb(0x9a6a38)}, face * S(0.0045, 0.002, abs(d - 0.0535)));
      return mix(c, ${rgb(0xd8b88c)}, face * S(0.02, 0.0, length(vec2(x - 0.021, p.y - 0.034))) * 0.55);`,
    horn: `return ${rgb(0xe8d3b4)};`,
    iris: 0x060505,
    ring: 0x7a5a3c,
    eye: [1.1, 0.12, 0.85],
    legColor: 0xe8dcc6,
    wing: {
      span: 0.46,
      chord: 0.19,
      wrist: 0.42,
      hand: 0.7,
      fore: 0.24,
      sweep: 0.3,
      arm: 9,
      tips: 9,
      splay: 1.15,
      slim: 0.85,
      reach: 1.15,
      cover: (_q, v) => (v > 0.6 ? 0xe6cf9f : 0xd9b87e),
      below: 0xfaf6ec,
      second: (_q, v) => (Math.abs(((v * 3.2) % 1) - 0.5) < 0.17 ? 0xb7935f : 0xe9d6ac),
      prime: (_q, v) => (Math.abs(((v * 3.2) % 1) - 0.5) < 0.17 ? 0xa9824f : 0xe6d0a2),
      under: 0xf8f3e8,
      dark: 1.2,
    },
    tail: {
      long: 0.115,
      count: 10,
      spread: 0.65,
      width: 0.015,
      outer: 0.95,
      dye: (_q, v) => (Math.abs(((v * 3) % 1) - 0.5) < 0.16 ? 0xb99a6a : 0xf0e2c4),
    },
    fringe: 0.15,
  },
  // White-tailed eagle, iolar mhara: back in Ireland since 2007.
  eagle: {
    length: 0.9,
    legs: 0.12,
    cell: 0.021,
    prims: [
      P(0, [0, 0, 0.12], [0, 0, -0.2], 0.115, 0.05, 0.04),
      P(0, [0, 0.02, 0.2], [0, 0.04, 0.27], 0.085, 0.068, 0.06),
      P(1, [0, 0.05, 0.3], [0, 0.052, 0.33], 0.062, 0.055, 0.03),
      P(1, [0, 0.054, 0.355], [0, 0.053, 0.372], 0.038, 0.03, 0.03),
    ],
    neck: [0, 0.03, 0.22],
    bill: [
      [0.372, 0.0865, 0.021, 0.0225],
      [0.398, 0.085, 0.0225, 0.0185],
      [0.425, 0.0765, 0.0235, 0.0148],
      [0.444, 0.061, 0.0215, 0.0105],
      [0.4525, 0.04, 0.0125, 0.0058],
      [0.4505, 0.0165, 0.0035, 0.0016],
    ],
    coat: `vec3 c = mix(${rgb(0x4c3726)}, ${rgb(0x6d5238)}, bNoise(p.xz * 34.0));
      return mix(c, mix(${rgb(0xb99a70)}, ${rgb(0xd3bd97)}, bNoise(vec2(p.x * 90.0, p.z * 40.0))), S(0.16, 0.27, p.z - p.y * 0.3));`,
    horn: `return mix(${rgb(0xefb93a)}, ${rgb(0xf4cf6a)}, S(0.3, 0.9, u));`,
    iris: 0xe9cf6e,
    ring: 0x8a6a40,
    eye: [0.85, 0.45, 0.3],
    legColor: 0xe8b840,
    wing: {
      span: 1.32,
      chord: 0.43,
      wrist: 0.4,
      hand: 0.7,
      fore: 0.16,
      sweep: 0.12,
      arm: 14,
      tips: 10,
      splay: 1.32,
      slim: 0.36,
      reach: 1.2,
      cover: (_q, v) => (v > 0.75 ? 0x9b7d58 : 0x6f553b),
      below: 0x5a4430,
      second: () => 0x3a2a1e,
      prime: (_q, v) => (v < 0.3 ? 0x3a2b20 : 0x241b15),
      under: 0x57483a,
      dark: 0.9,
    },
    tail: { long: 0.27, count: 11, spread: 0.78, width: 0.037, outer: 0.72, dye: () => 0xf5f1e6 },
    fringe: 0.4,
  },
  chough: {
    length: 0.39,
    legs: 0.075,
    cell: 0.0125,
    prims: [P(0, [0, 0, 0.045], [0, -0.004, -0.1], 0.06, 0.028, 0.03), P(1, [0, 0.052, 0.105], [0, 0.056, 0.118], 0.036, 0.032, 0.03)],
    neck: [0, 0.03, 0.07],
    // Long, thin and curved down.
    bill: [
      [0.144, 0.064, 0.045, 0.0085],
      [0.166, 0.0605, 0.0445, 0.006],
      [0.186, 0.053, 0.0405, 0.004],
      [0.203, 0.041, 0.0335, 0.0015],
    ],
    coat: `return mix(${rgb(0x14141b)}, ${rgb(0x24242f)}, 0.7 * bNoise(p.xz * 60.0));`,
    horn: `return mix(${rgb(0xb8200f)}, ${rgb(0xd23a20)}, S(-0.4, 0.6, v));`,
    iris: 0x120a08,
    ring: 0x16161c,
    eye: [0.95, 0.5, 0.2],
    legColor: 0xc22a16,
    wing: {
      span: 0.43,
      chord: 0.16,
      wrist: 0.4,
      hand: 0.68,
      fore: 0.24,
      sweep: 0.42,
      arm: 9,
      tips: 10,
      // Fingered at the tips, as a crow's are.
      splay: 1.2,
      slim: 0.62,
      reach: 1.15,
      cover: () => 0x15151d,
      below: 0x1b1b22,
      second: () => 0x121219,
      prime: () => 0x101016,
      under: 0x2b2b33,
      dark: 1.2,
    },
    tail: { long: 0.13, count: 10, spread: 0.6, width: 0.017, outer: 0.96, dye: () => 0x111118 },
    fringe: 0.05,
    gloss: 0.4,
  },
  // The hooded crow: grey, in a black hood, with black wings and tail.
  crow: {
    length: 0.47,
    legs: 0.095,
    cell: 0.0145,
    prims: [P(0, [0, 0, 0.055], [0, -0.004, -0.12], 0.074, 0.034, 0.035), P(1, [0, 0.066, 0.128], [0, 0.07, 0.146], 0.044, 0.04, 0.035)],
    neck: [0, 0.038, 0.085],
    bill: [
      [0.176, 0.086, 0.054, 0.0125],
      [0.198, 0.083, 0.0525, 0.0095],
      [0.218, 0.0765, 0.0525, 0.0062],
      [0.234, 0.065, 0.0545, 0.002],
    ],
    coat: `float hood = S(0.066, 0.078, p.z + 0.1 * p.y + 0.008 * bNoise(p.xz * 90.0));
      float bib = S(0.045, 0.06, p.z) * S(-0.005, -0.03, p.y) * S(0.04, 0.02, abs(p.x));
      return mix(${rgb(0x8d8a86)} * (0.9 + 0.16 * bNoise(p.xz * 60.0)), ${rgb(0x15151b)}, max(hood, bib));`,
    horn: `return mix(${rgb(0x1a1a1d)}, ${rgb(0x2c2c30)}, S(-0.4, 0.6, v));`,
    iris: 0x120a08,
    ring: 0x16161c,
    eye: [0.95, 0.5, 0.2],
    legColor: 0x1b1b1e,
    wing: {
      span: 0.5,
      chord: 0.18,
      wrist: 0.4,
      hand: 0.68,
      fore: 0.26,
      sweep: 0.42,
      arm: 9,
      tips: 10,
      splay: 1.18,
      slim: 0.62,
      reach: 1.15,
      cover: () => 0x15151b,
      below: 0x7d7a77,
      second: () => 0x131318,
      prime: () => 0x111115,
      under: 0x2b2b30,
      dark: 1.2,
    },
    tail: { long: 0.16, count: 10, spread: 0.55, width: 0.02, outer: 0.92, dye: () => 0x121216 },
    fringe: 0.05,
    gloss: 0.25,
  },
  petrel: {
    length: 0.18,
    legs: 0.05,
    cell: 0.009,
    prims: [P(0, [0, 0, 0.02], [0, 0, -0.06], 0.03, 0.016, 0.02), P(1, [0, 0.015, 0.05], [0, 0.017, 0.058], 0.024, 0.021, 0.02)],
    neck: [0, 0.01, 0.035],
    bill: [
      [0.074, 0.0225, 0.0075, 0.0062],
      [0.0825, 0.0195, 0.0085, 0.0038],
      [0.0885, 0.0145, 0.0065, 0.0024],
      [0.0905, 0.0085, 0.004, 0.0009],
    ],
    coat: `return mix(mix(${rgb(0x25242a)}, ${rgb(0x34323a)}, bNoise(p.xz * 120.0)), ${rgb(0xf2f0ea)}, S(-0.04, -0.043, p.z) * S(-0.012, -0.009, p.y));`,
    horn: `return vec3(0.014);`,
    iris: 0x0a0808,
    ring: 0x1a1a1e,
    eye: [1.05, 0.5, 0.2],
    legColor: 0x222226,
    webbed: true,
    wing: {
      span: 0.22,
      chord: 0.066,
      wrist: 0.38,
      hand: 0.68,
      fore: 0.32,
      sweep: 0.8,
      arm: 8,
      tips: 9,
      splay: 1.05,
      slim: 0.7,
      reach: 1.3,
      cover: (_q, v) => (v > 0.7 ? 0x55525a : 0x2a2a30),
      below: 0x34343a,
      second: () => 0x222228,
      prime: () => 0x1a1a1f,
      under: 0x3e3d44,
      dark: 1.2,
    },
    tail: { long: 0.048, count: 8, spread: 0.6, width: 0.0072, outer: 1, dye: () => 0x1b1b20 },
    fringe: 0.08,
  },
};

const shoulder = (L: Look) => ({ x: L.prims[0].ra * 0.62, y: L.prims[0].ra * 0.42, z: L.prims[0].a[2] * 0.75 });

/** Which part a corner belongs to, for the vertex shader. */
const BODY = 0;
const WING = 1;
const LEG = 2;
const HEAD = 3;
const TAIL = 4;
const FISH = 5;
/** What it is made of, for the fragment shader. */
const DOWN = 0;
const COVERT = 1;
const QUILL = 2;
const HORN = 4;
const EYE = 5;
const PLAIN = 6;

const made = new Map<string, THREE.BufferGeometry>();
/** One of a kind, worked out once: flocks share its corners and add their own numbers. `fine` is under 0.7 for the closest look, 1 for the plainest. */
export function birdGeometry(sp: Species, fine = 1): THREE.BufferGeometry {
  const key = sp + fine;
  let one = made.get(key);
  if (!one) made.set(key, (one = shape(sp, fine)));
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(one.attributes)) g.setAttribute(k, one.attributes[k]);
  g.setIndex(one.index);
  return g;
}

function shape(sp: Species, fine: number): THREE.BufferGeometry {
  const L = LOOKS[sp];
  const W = L.wing;
  const rich = fine < 0.7 ? 2 : fine < 0.9 ? 1 : 0;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const part: number[] = [];
  const vane: number[] = [];
  const rest: number[] = [];
  const restN: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const count = () => pos.length / 3;
  const put = (
    at: V3,
    n: V3,
    hex: number | null,
    kind: number,
    weight: number,
    a: number,
    b: number,
    stuff: number,
    laid?: V3,
    laidN?: V3,
    dim = 1,
  ) => {
    pos.push(...at);
    nor.push(...n);
    if (hex === null) c.setRGB(1, 1, 1);
    else c.setHex(hex).multiplyScalar(dim);
    col.push(c.r, c.g, c.b);
    part.push(kind, weight);
    vane.push(a, b, stuff);
    rest.push(...(laid ?? at));
    restN.push(...(laidN ?? n));
    return count() - 1;
  };

  // Body and head
  const ra = L.prims[0].ra;
  const thigh = (e: number) =>
    P(0, [e * ra * 0.4, -ra * 0.55, 0.004], [e * ra * 0.42, -ra * 0.72 - L.legs * 0.2, 0], ra * 0.3, ra * 0.11, ra * 0.25);
  const cell = L.cell * Math.max(0.7, fine);
  const s = sculpt(
    L.legs > 0.04 ? [...L.prims, thigh(1), thigh(-1)] : L.prims,
    { x: evenAxis(-0.13, 0.13, cell * 1.3), y: evenAxis(-0.18, 0.16, cell * 1.2), z: evenAxis(-0.32, 0.42, cell * 1.3) },
    [-1, 0, 1],
  );
  for (let i = 0; i < s.count; i++) {
    const z = s.position[i * 3 + 2];
    const y = s.position[i * 3 + 1];
    const k = smooth(L.neck[2], L.neck[2] + 0.05, z);
    put([s.position[i * 3], y, z], [s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]], null, k > 0 ? HEAD : BODY, k, 0, 0, DOWN);
  }
  idx.push(...s.index);

  // The skin of a body with its wings off: how far out it is from the middle, at a place along it and a turn from straight up.
  const field = (bone: number, x: number, y: number, z: number) => {
    let d = Infinity;
    for (const p of L.prims) {
      if (p.bone !== bone) continue;
      const o = primDistance(p, x, y, z);
      const k = p.k ?? 0.02;
      const h = d === Infinity ? 0 : Math.max(k - Math.abs(d - o), 0) / k;
      d = Math.min(d, o) - h * h * k * 0.25;
    }
    return d;
  };
  const core = L.prims.filter((p) => p.bone === 0);
  const rear = core.reduce((m, p) => (p.b[2] < m.b[2] ? p : m));
  const axisY = (z: number) => lerp(rear.b[1], core[0].a[1], smooth(rear.b[2], core[0].a[2], z));
  const hull = (z: number, phi: number) => {
    let lo = 0;
    let hi = ra * 1.7;
    const y = axisY(z);
    if (field(0, 0, y, z) > 0) return 0;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      if (field(0, Math.sin(phi) * m, y + Math.cos(phi) * m, z) < 0) lo = m;
      else hi = m;
    }
    return lo;
  };
  const unit = L.length * 0.011;
  const front = core[0].a[2] + ra * 0.42;
  const body = front - (rear.b[2] - rear.rb);
  /** On the side of a standing bird: `back` 0 at the breast and 1 at the end of the body, `lift` in feather's thicknesses. */
  const lay = (back: number, phi: number, lift: number): [V3, V3] => {
    const z = front - body * back;
    // Past the body the feathers go on in the air, side by side.
    const r = Math.max(hull(z, phi), ra * 0.2) + lift * unit;
    const y = axisY(Math.max(z, rear.b[2]));
    const n: V3 = [Math.sin(phi), Math.cos(phi), 0];
    const e = 0.004;
    const slope = (hull(z + e, phi) - hull(z - e, phi)) / (2 * e);
    n[2] = -clamp(slope, -1.2, 1.2) * 0.8;
    const l = Math.hypot(...n);
    return [
      [n[0] * r, y + n[1] * r, z],
      [n[0] / l, n[1] / l, n[2] / l],
    ];
  };

  // Eyes, set into the skin of the head: ball, iris and pupil are drawn on it, the bare ring stands round it.
  const head = L.prims.filter((p) => p.bone === 1)[0];
  const er = head.rb * 0.165 * L.eye[0];
  {
    const y = head.b[1] + head.rb * L.eye[2] * (sp === 'owl' ? 0.18 : 1);
    const z = head.b[2] + head.rb * L.eye[1] * (sp === 'owl' ? 6.4 : 1);
    let x = 0;
    if (sp === 'owl') x = head.rb * 0.33;
    else for (let i = 0; i < 40 && field(1, x, y, z) < 0; i++) x += head.rb * 0.03;
    const out = new THREE.Vector3(
      field(1, x + 0.001, y, z) - field(1, x - 0.001, y, z),
      field(1, x, y + 0.001, z) - field(1, x, y - 0.001, z),
      field(1, x, y, z + 0.001) - field(1, x, y, z - 0.001),
    ).normalize();
    const oz = sp === 'owl' ? head.b[2] + Math.sqrt(Math.max(0, head.rb ** 2 - x * x - (y - head.b[1]) ** 2)) : z;
    if (sp === 'owl') out.set(0.3, 0.05, 0.95).normalize();
    const u = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize();
    const w = new THREE.Vector3().crossVectors(out, u);
    const rings = rich ? 5 : 3;
    const around = rich ? 14 : 8;
    for (const e of [1, -1]) {
      const base = count();
      for (let j = 0; j <= rings; j++) {
        const r = (j / rings) * 1.32;
        // A dome out to 1, then the ring falling back into the feathers.
        const h = r < 1 ? 0.55 * Math.sqrt(1 - r * r * 0.9) : lerp(0.17, -0.2, (r - 1) / 0.32);
        for (let k = 0; k < around; k++) {
          const t = (k / around) * Math.PI * 2;
          const a = Math.cos(t) * r;
          const b = Math.sin(t) * r;
          const at: V3 = [0, 1, 2].map(
            (i) => [x, y, oz][i] + er * (out.getComponent(i) * h + u.getComponent(i) * a + w.getComponent(i) * b),
          ) as V3;
          const n: V3 = [0, 1, 2].map((i) => out.getComponent(i) * 0.75 + (u.getComponent(i) * a + w.getComponent(i) * b) * 0.7) as V3;
          put([at[0] * e, at[1], at[2]], [n[0] * e, n[1], n[2]], null, HEAD, 1, a, b, EYE);
        }
      }
      for (let j = 0; j < rings; j++)
        for (let k = 0; k < around; k++) {
          const a = base + j * around + k;
          const b = base + j * around + ((k + 1) % around);
          if (e > 0) idx.push(a, a + around, b, b, a + around, b + around);
          else idx.push(a, b, a + around, b, b + around, a + around);
        }
    }
  }

  // Bill: rings from the face to the tip
  {
    const base = count();
    const around = rich ? 12 : 8;
    const z0 = L.bill[0][0];
    const long = L.bill[L.bill.length - 1][0] - z0;
    L.bill.forEach(([z, top, low, wide], j) => {
      const next = L.bill[Math.min(j + 1, L.bill.length - 1)];
      const prev = L.bill[Math.max(j - 1, 0)];
      const taper = clamp((prev[3] - next[3]) / Math.max(1e-4, next[0] - prev[0]), 0, 1.5);
      for (let k = 0; k < around; k++) {
        const a = (k / around) * Math.PI * 2;
        // Sharper along the ridge than an egg would be.
        const sx = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 1.25;
        const cy = Math.cos(a);
        const n = new THREE.Vector3(Math.sin(a) / wide, (cy * 2) / (top - low), taper / wide).normalize();
        const along = sp === 'owl' || sp === 'eagle' ? j / (L.bill.length - 1) : (z - z0) / long;
        put([sx * wide, (top + low) / 2 + (cy * (top - low)) / 2, z], [n.x, n.y, n.z], null, HEAD, 1, cy, clamp(along), HORN);
      }
    });
    for (let j = 0; j < L.bill.length - 1; j++)
      for (let k = 0; k < around; k++) {
        const a = base + j * around + k;
        const b = base + j * around + ((k + 1) % around);
        idx.push(a, a + around, b, b, a + around, b + around);
      }
  }

  // Wings. Everything is worked out for the left one, and the right is its mirror.
  const S = shoulder(L);
  const lead = (t: number) =>
    S.z +
    W.chord *
      (W.fore * Math.sin((Math.min(1, t / W.wrist) * Math.PI) / 2) - W.sweep * Math.pow(Math.max(0, t - W.wrist) / (1 - W.wrist), 1.35));
  /** How much of the wing's depth is arm and small feathers. */
  const depth = (t: number) => (t < W.wrist ? lerp(0.66, 0.52, t / W.wrist) : lerp(0.52, 0.1, (t - W.wrist) / (W.hand - W.wrist)));
  const thick = (t: number) =>
    t < W.wrist ? lerp(0.24, 0.105, Math.sqrt(t / W.wrist)) : lerp(0.105, 0.03, (t - W.wrist) / (W.hand - W.wrist));
  const first = count();
  const wingIdx: number[] = [];
  const quad = (a: number, b: number, d: number, f: number) => wingIdx.push(a, b, d, d, b, f);
  {
    const NS = rich === 2 ? 11 : rich ? 8 : 6;
    // Round the section: from the back edge over the top to the front, and home underneath.
    const SEC = rich ? [1, 0.7, 0.42, 0.18, 0.05, 0, -0.08, -0.45, -1] : [1, 0.5, 0.12, 0, -0.3, -1];
    const base = count();
    for (let i = 0; i <= NS; i++) {
      const t = (i / NS) * W.hand;
      const k = depth(t) * W.chord;
      for (const j of SEC) {
        const u = Math.abs(j);
        const under = j < 0;
        const round = 2.6 * Math.sqrt(u) * (1 - u) * thick(t) * W.chord;
        const y = S.y + (under ? -0.35 : 0.68) * round + 0.12 * k * 4 * u * (1 - u) * 0.5;
        const q = Math.min(1, t / W.wrist);
        const palm = Math.max(0, (t - W.wrist) / (W.hand - W.wrist));
        const phi = lerp(0.08, 1.74 - 0.5 * u, q) - 0.55 * palm;
        const back = 0.03 + 0.55 * u + (0.06 * (1 - q) ** 2 + 0.2 * q ** 3) * (1 - u) + 0.3 * palm + 0.07 * q * u;
        // The hand goes in under the arm, and the underside lies on the body.
        const lift = under ? -0.4 : palm > 0 ? 1.0 - 2.8 * palm : lerp(0.2, 1.75, smooth(0, 0.35, u)) * lerp(0.35, 1, smooth(0, 0.3, q));
        const [at, n] = lay(back, phi, lift);
        put(
          [S.x + t * W.span, y, lead(t) - k * u],
          [0, under ? -1 : 1, 0],
          under ? W.below : W.cover(t / W.hand, u),
          WING,
          t * W.span,
          t * W.span,
          under ? -u - 0.001 : u,
          COVERT,
          at,
          n,
        );
      }
    }
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < SEC.length - 1; j++) {
        const a = base + i * SEC.length + j;
        quad(a, a + 1, a + SEC.length, a + SEC.length + 1);
      }
  }
  const ROWS = rich === 2 ? [0, 0.28, 0.52, 0.72, 0.87, 0.96, 1] : rich ? [0, 0.4, 0.7, 0.9, 1] : [0, 0.6, 1];
  /** One feather: a blade from `a` to `b` in the plane of the wing. `laid` puts it on the side of the body. */
  let plume = 0;
  const feather = (
    a: [number, number],
    b: [number, number],
    half: number,
    y: number,
    bend: number,
    point: number,
    dye: (v: number) => number,
    laid: (v: number, across: number) => [V3, V3],
    kind = WING,
    weight = 0,
  ) => {
    const base = count();
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz);
    for (const v of ROWS) {
      const w =
        half *
        (v < 0.25 ? lerp(0.55, 1, v / 0.25) : 1 - point * smooth(0.35, 1, v)) *
        Math.sqrt(Math.max(0.02, 1 - Math.max(0, (v - 0.82) / 0.18) ** 2));
      for (const o of [-1, 1]) {
        const x = a[0] + dx * v + (-dz / l) * w * o;
        const z = a[1] + dz * v + (dx / l) * w * o;
        const [at, n] = laid(v, o * (w / half));
        put(
          [x, y + bend * l * v * v + o * w * 0.13, z],
          [0, 1, 0],
          dye(v),
          kind,
          kind === WING ? Math.max(1e-4, x - S.x) : weight,
          plume * 4 + o,
          v,
          QUILL,
          at,
          n,
        );
      }
    }
    for (let i = 0; i < ROWS.length - 1; i++) {
      const k = base + i * 2;
      if (kind === WING) quad(k, k + 1, k + 2, k + 3);
      else idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    plume++;
  };
  const few = (n: number) => (rich === 2 ? n : rich ? Math.round(n * 0.8) : Math.round(n * 0.55));
  {
    const n = few(W.arm);
    const wide = (W.wrist * W.span) / n;
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1);
      const t = lerp(0.012, W.wrist, q);
      const x = S.x + t * W.span;
      const z = lead(t);
      const long = W.chord * lerp(1.04, 0.98, q);
      const phi0 = lerp(0.3, 1.45, q);
      const phi1 = lerp(0.22, 1.02, q);
      feather(
        [x, z - depth(t) * W.chord * 0.62],
        [x + wide * 0.25, z - long],
        wide * 0.92,
        S.y - 0.02 * W.chord - 0.0008 * i * L.length,
        0.05,
        0.1,
        (v) => W.second(q, v),
        (v, o) => {
          const back = lerp(0.36, lerp(1.0, 0.82, q), v);
          return lay(back, lerp(phi0, phi1, v) + o * lerp(0.2, 0.13, v), 1.25 - 0.55 * q + 0.12 * o);
        },
      );
    }
  }
  {
    const n = few(W.tips);
    const end = ((1 - W.hand) * W.span) / Math.sin(W.splay);
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1);
      const t = lerp(W.wrist + 0.02, W.hand, q);
      const x = S.x + t * W.span;
      const z = lead(t) - depth(t) * W.chord * 0.55;
      const angle = lerp(0.08, W.splay, Math.pow(q, 0.95));
      const long = lerp(W.chord * 0.7, end, Math.pow(q, 1.25)) * (1 + 0.32 * Math.sin(Math.PI * q) * smooth(0, 1, end / W.chord - 0.4));
      const half = W.chord * 0.135 * lerp(1.0, W.slim, q) * (9 / Math.max(6, n));
      feather(
        [x, z],
        [x + Math.sin(angle) * long, z - Math.cos(angle) * long],
        half,
        S.y - 0.025 * W.chord - 0.0008 * (n + i) * L.length * 0.6,
        0.03 + 0.05 * q,
        0.25 + 0.3 * q,
        (v) => W.prime(q, v),
        (v, o) => {
          const back = lerp(0.45, lerp(0.9, W.reach, q), v);
          return lay(back, lerp(1.2, lerp(0.92, 0.72, q), v) + o * lerp(0.16, 0.24, v), 0.62 - 0.4 * q + 0.1 * o);
        },
      );
    }
  }
  // The other wing
  const last = count();
  for (let i = first; i < last; i++) {
    const f = (a: number[], w: number) => a.slice(i * w, i * w + w);
    const [p, n, k, pt, vn, r, rn] = [f(pos, 3), f(nor, 3), f(col, 3), f(part, 2), f(vane, 3), f(rest, 3), f(restN, 3)];
    pos.push(-p[0], p[1], p[2]);
    nor.push(-n[0], n[1], n[2]);
    col.push(...k);
    part.push(pt[0], -pt[1]);
    vane.push(...vn);
    rest.push(-r[0], r[1], r[2]);
    restN.push(-rn[0], rn[1], rn[2]);
  }
  const shift = last - first;
  for (let i = 0; i < wingIdx.length; i += 3) {
    const [a, b, d] = [wingIdx[i], wingIdx[i + 1], wingIdx[i + 2]];
    idx.push(a, b, d, a + shift, d + shift, b + shift);
  }

  // Tail: every feather lies straight back, and the shader fans them.
  {
    const T = L.tail;
    const n = few(T.count);
    const z0 = rear.b[2] + rear.rb * 0.5;
    const y0 = rear.b[1] + rear.rb * 0.25;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * 2 - 1;
      const q = Math.abs(a);
      const long = (T.long + rear.rb) * lerp(1, T.outer, T.outer > 1.5 ? q ** 4 : q * q);
      const y = y0 + 0.0022 * L.length * (1 - q);
      feather(
        [0, z0],
        [0, z0 - long],
        (T.width * 10) / n,
        y,
        0,
        T.outer > 1.5 ? 0.6 * q : 0.12,
        (v) => T.dye(q, v),
        (v, o) => [
          [-o * T.width * 0.9, y, z0 - long * v],
          [0, 1, 0],
        ],
        TAIL,
        a,
      );
    }
  }

  // A mackerel held by the middle, for a gull that has stolen one
  if (sp === 'gull')
    for (const g of [
      new THREE.SphereGeometry(1, 8, 6).scale(0.1, 0.024, 0.016).translate(0.01, 0.062, 0.284),
      new THREE.ConeGeometry(0.026, 0.045, 4)
        .scale(1, 1, 0.3)
        .rotateZ(-Math.PI / 2)
        .translate(-0.1, 0.062, 0.284),
    ]) {
      const base = count();
      const a = g.attributes;
      for (let i = 0; i < a.position.count; i++) {
        const n: V3 = [a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)];
        put([a.position.getX(i), a.position.getY(i), a.position.getZ(i)], n, n[1] > 0.3 ? 0x2f5a62 : 0xdfe8ea, FISH, 1, 0, 0, PLAIN);
      }
      for (const k of g.index!.array) idx.push(base + k);
      g.dispose();
    }
  // A row of sand eels across the bill, for the puffins that have been fishing
  if (sp === 'puffin')
    for (let f = 0; f < 5; f++) {
      const base = count();
      const z = 0.147 + f * 0.0065;
      const y = 0.078 - f * 0.003;
      const long = 0.058 - 0.004 * Math.abs(f - 1);
      for (let i = -3; i <= 3; i++) {
        const t = i / 3;
        const w = 0.006 * (1 - t * t * 0.85);
        for (const o of [1, -1])
          put(
            [t * long, y - t * t * 0.03 + o * w, z + o * w * 0.6 + 0.004 * t],
            [0, 0.5, 0.86],
            o > 0 ? 0x9db8cc : 0xffffff,
            FISH,
            1,
            0,
            0,
            PLAIN,
          );
      }
      for (let i = 0; i < 6; i++) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }

  // Legs, bent back a little at the joint, with a foot that lies on the ground
  const lr = Math.max(0.0017, L.length * 0.0088);
  for (const e of [1, -1]) {
    const x = e * ra * 0.42;
    const y0 = -ra * 0.7;
    const y1 = -ra - L.legs * 0.72;
    const leg = (at: V3, n: V3, dim = 1) => put(at, n, L.legColor, LEG, e, 0, 0, HORN + 0.4, undefined, undefined, dim);
    const base = count();
    const rows: [number, number, number][] = [
      [0, 1.4, 0],
      [0.38, 0.95, -0.1],
      [0.48, 1.35, -0.13],
      [0.6, 0.85, -0.1],
      [0.92, 0.8, 0],
      [1, 1.25, 0.03],
    ];
    const around = 6;
    for (const [t, r, z] of rows)
      for (let k = 0; k < around; k++) {
        const a = (k / around) * Math.PI * 2;
        leg(
          [x + Math.sin(a) * lr * r, y0 + (y1 - y0) * t, z * (y0 - y1) + Math.cos(a) * lr * r],
          [Math.sin(a), 0, Math.cos(a)],
          0.8 + 0.2 * t,
        );
      }
    for (let i = 0; i < rows.length - 1; i++)
      for (let k = 0; k < around; k++) {
        const a = base + i * around + k;
        const b = base + i * around + ((k + 1) % around);
        idx.push(a, a + around, b, b, a + around, b + around);
      }
    // Toes are ridges with a claw; there is a web between them on a bird that swims.
    const long = L.length * (L.webbed ? 0.1 : 0.085);
    for (const [a, l] of [
      [-0.5, 0.94],
      [0, 1],
      [0.5, 0.94],
      [Math.PI, 0.3],
    ]) {
      const [s0, c0] = [Math.sin(a), Math.cos(a)];
      const f = count();
      for (const [t, w, h] of [
        [0, 1.1, 1.7],
        [0.55, 0.85, 1.2],
        [1, 0.15, 0.3],
      ]) {
        const [px, pz] = [x + s0 * long * l * t, c0 * long * l * t + lr * 0.4];
        const dim = t === 1 ? 0.35 : 1;
        leg([px - c0 * lr * w, y1 + 0.001, pz + s0 * lr * w], [-c0 * 0.8, 0.6, s0 * 0.8], dim);
        leg([px, y1 + lr * h, pz], [0, 1, 0], dim);
        leg([px + c0 * lr * w, y1 + 0.001, pz - s0 * lr * w], [c0 * 0.8, 0.6, -s0 * 0.8], dim);
      }
      for (const i of [0, 3])
        for (const k of [0, 1]) idx.push(f + i + k, f + i + k + 3, f + i + k + 1, f + i + k + 1, f + i + k + 3, f + i + k + 4);
    }
    if (L.webbed) {
      const f = leg([x, y1 + lr * 0.6, lr * 0.4], [0, 1, 0], 0.85);
      const N = rich ? 8 : 4;
      for (let k = 0; k <= N; k++) {
        const a = lerp(-0.5, 0.5, k / N);
        const r = long * (0.93 - 0.16 * Math.abs(Math.sin((k / N) * Math.PI * 2)));
        leg([x + Math.sin(a) * r, y1 + 0.0018, Math.cos(a) * r + lr * 0.4], [0, 1, 0], 0.85);
      }
      for (let k = 1; k <= N; k++) idx.push(f, f + k, f + k + 1);
    }
  }

  const g = new THREE.BufferGeometry();
  const set = (name: string, a: number[], w: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, w));
  set('position', pos, 3);
  g.setIndex(idx);
  // The spread wing gets its light from its own shape; the rest was told.
  g.computeVertexNormals();
  const own = g.attributes.normal;
  for (let i = first; i < last + shift; i++) nor.splice(i * 3, 3, own.getX(i), own.getY(i), own.getZ(i));
  set('normal', nor, 3);
  set('color', col, 3);
  set('aPart', part, 2);
  set('aVane', vane, 3);
  set('aRest', rest, 3);
  set('aRestN', restN, 3);
  return g;
}

export const footDrop = (sp: Species) => LOOKS[sp].prims[0].ra + LOOKS[sp].legs * 0.72;

/** The lamp the finale's birds circle: where it is, and how strongly it warms them. */
export const lampGlow = { value: new THREE.Vector4(0, 0, 0, 0) };

/**
 * Three attributes for each bird. `aMove`: wing angle, wrist angle, fold, head pitch. `aMore`: step phase,
 * step size, leg tuck (two more is a bill full of fish), head yaw. `aLive`: how far the tail is fanned, how far
 * it is tipped down, how fast the wing is going down, and how open the eyes are; left out, it is (0, 0, 0, 1).
 */
export function birdMaterial(sp: Species): THREE.MeshStandardMaterial {
  const L = LOOKS[sp];
  const W = L.wing;
  const S = shoulder(L);
  const f = (v: number) => v.toFixed(5);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'plumage-' + sp;
  const rear = L.prims.reduce((a, p) => (p.b[2] < a.b[2] ? p : a));
  const size = L.length ** 0.8 * 0.031;
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = lampGlow;
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        #define S smoothstep
        uniform vec4 uGlow;
        varying vec3 vBird; // where on a bird at rest
        varying vec3 vPlume; // across and along a feather, and what it is made of
        varying vec3 vState; // how far along the wing, fold, eyes open
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float bNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(bHash(i), bHash(i + vec2(1, 0)), f.x), mix(bHash(i + vec2(0, 1)), bHash(i + vec2(1, 1)), f.x), f.y);
        }
        /** Rows of feathers lying over each other like slates: how far down one, which one, and how far across it. */
        vec3 slates(vec2 p) {
          float row = floor(p.y);
          vec2 f = vec2(fract(p.x + 0.5 * mod(row, 2.0)) - 0.5, fract(p.y));
          float d = f.y + 1.7 * f.x * f.x;
          float over = step(1.0, d);
          float side = fract(p.x + 0.5 * mod(row + over, 2.0)) - 0.5;
          return vec3(fract(d), bHash(vec2(floor(p.x + 0.5 * mod(row + over, 2.0)), row + over)), side);
        }
        vec3 coat(vec3 p) { ${L.coat} }
        vec3 horn(float v, float u) { ${L.horn} }
        vec3 ruffled(vec3 n, vec3 at, float h, float face) {
          vec3 sx = dFdx(at), sy = dFdy(at);
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * face;
          vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          float l = abs(det) * 0.3;
          float k = length(g);
          return normalize(abs(det) * n - g * min(1.0, l / (k + 1e-12)));
        }
        float bRough, bLift, bThin, bShine;`,
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
        {
          float px = length(fwidth(vBird));
          float near = 1.0 - S(${f(size * 0.16)}, ${f(size * 0.62)}, px);
          float stuff = vPlume.z;
          bRough = ${f(L.gloss ?? 0.8)}; bLift = 0.0; bThin = 0.0; bShine = 0.0;
          if (stuff < 0.5) {
            diffuseColor.rgb = coat(vBird);
            float head = S(${f(L.neck[2] - 0.01)}, ${f(L.neck[2] + 0.04)}, vBird.z);
            float belly = max(S(0.02, -0.02, vBird.y), S(${f(L.prims[0].a[2])}, ${f(L.neck[2])}, vBird.z));
            // Scales on the back, softer and longer below, and fine as fur on the head.
            float a = atan(vBird.x, vBird.y + 0.03);
            vec3 q = slates(vec2(a * ${f((L.prims[0].ra / size) * 0.9)} * (1.0 + 0.6 * head), (0.6 - vBird.z) / ${f(size)} * (0.85 + 0.6 * head)));
            float soft = 1.0 - max(0.92 * belly, 0.7 * head);
            float down = bNoise(vec2(a * ${f((L.prims[0].ra / size) * 3)}, vBird.z / ${f(size)} * 0.9));
            float shade = 0.07 * (q.y - 0.5) - 0.11 * S(0.8, 1.0, q.x) + ${f(L.fringe * 0.5)} * S(0.6, 0.84, q.x) * (1.0 - S(0.86, 1.0, q.x));
            diffuseColor.rgb *= 1.0 + near * (soft * shade + (0.1 + 0.06 * belly) * (down - 0.5));
            bLift = near * ${f(size)} * (soft * 0.1 * q.x * (1.0 - S(0.9, 1.0, q.x)) + 0.05 * down * (1.0 - S(${f(size * 0.06)}, ${f(size * 0.2)}, px)));
          } else if (stuff < 1.5) {
            float u = abs(vPlume.y);
            // Small feathers in front, long ones behind, all pointing back.
            float rows = u < 0.55 ? u * 9.0 : 4.95 + (u - 0.55) * 4.5;
            vec3 q = slates(vec2(vPlume.x / ${f(size)} * (u < 0.55 ? 1.0 : 0.8), rows));
            float quill = S(0.05, 0.0, abs(q.z)) * step(0.55, u);
            float shade = 0.1 * (q.y - 0.5) - 0.2 * S(0.82, 1.0, q.x) + ${f(L.fringe)} * S(0.62, 0.84, q.x) * (1.0 - S(0.86, 1.0, q.x)) - 0.1 * quill;
            diffuseColor.rgb *= 1.0 + near * shade * (vPlume.y < 0.0 ? 0.55 : 1.0);
            bLift = near * ${f(size)} * 0.13 * q.x * (1.0 - S(0.9, 1.0, q.x));
          } else if (stuff < 3.5) {
            // A flight feather: quill, barbs, and the shade of the one lying over its edge.
            float id = floor(vPlume.x * 0.25 + 0.5);
            float o = vPlume.x - id * 4.0;
            if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, ${rgb(W.under)}, 0.85 * S(${f(W.dark + 0.1)}, ${f(W.dark)}, vState.x));
            float quill = S(0.11, 0.03, abs(o + 0.18));
            float barb = sin((vPlume.y * ${f(60 * (1 + W.chord))} - abs(o + 0.18) * 5.0) * 6.283);
            float close = 1.0 - S(${f(size * 0.05)}, ${f(size * 0.16)}, px);
            float shade = 0.07 * (bHash(vec2(id, 3.0)) - 0.5) - 0.22 * S(0.55, 1.0, abs(o)) + 0.05 * close * barb;
            diffuseColor.rgb *= 1.0 + near * shade;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + 0.02, near * quill * (1.0 - vPlume.y * 0.7));
            bLift = near * ${f(size)} * (0.1 * quill + 0.12 * (1.0 - o * o));
            bRough -= 0.12;
            bThin = (1.0 - 0.75 * quill) * (0.35 + 0.65 * vPlume.y) * (1.0 - vState.y);
          } else if (stuff < 4.2) {
            diffuseColor.rgb = horn(vPlume.x, vPlume.y);
            // The line where it opens.
            diffuseColor.rgb *= 1.0 - 0.72 * S(0.09, 0.03, abs(vPlume.x + 0.12)) * S(0.9, 0.8, vPlume.y);
            bRough = 0.36;
          } else if (stuff < 4.7) {
            bRough = 0.5;
            diffuseColor.rgb *= 1.0 - 0.22 * near * S(0.3, 0.5, abs(fract(vBird.y * ${f(1.6 / size)}) - 0.5));
          } else if (stuff < 5.5) {
            float r = length(vPlume.xy);
            float edge = max(0.06, fwidth(r));
            vec3 ball = mix(vec3(0.004), ${rgb(L.iris)} * (0.65 + 0.35 * S(0.95, 0.6, r)), S(0.56 - edge, 0.56 + edge, r));
            // Lids meet a little below the middle.
            float lid = vPlume.x > -0.25 ? (vPlume.x + 0.25) / 1.25 : (-0.25 - vPlume.x) / 0.75;
            float shut = S(-0.04, 0.04, lid - vState.z * 1.2);
            float bare = max(S(0.98 - edge, 0.98 + edge, r), shut);
            diffuseColor.rgb = mix(ball, ${rgb(L.ring)} * (1.0 - 0.35 * S(1.15, 1.3, r)), bare);
            bRough = mix(0.06, 0.6, bare);
            // The sky in it, always, however the sun stands.
            bShine = (1.0 - bare) * S(0.26, 0.16, length(vPlume.xy - vec2(0.42, -0.2)));
          }
          diffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = bRough;`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (bLift > 0.0 || vPlume.z < 3.5) normal = ruffled(normal, -vViewPosition, bLift, faceDirection);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if (bThin > 0.0) {
          // One layer of feather lets the sun through.
          float back = max(0.0, -dot(geometryNormal, directionalLights[0].direction));
          reflectedLight.directDiffuse += directionalLights[0].color * material.diffuseColor * vec3(1.0, 0.94, 0.84) * RECIPROCAL_PI * back * 0.95 * bThin;
        }
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight += bShine * (0.12 + 0.6 * max(max(reflectedLight.indirectDiffuse.r, reflectedLight.indirectDiffuse.b), 0.0));
        if (uGlow.w > 0.0) {
          vec3 toLamp = (viewMatrix * vec4(uGlow.xyz, 1.0)).xyz + vViewPosition;
          float far2 = dot(toLamp, toLamp);
          float face = 0.45 + 0.55 * max(0.0, dot(normal, toLamp * inversesqrt(far2 + 0.01)));
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.28) * uGlow.w * face / (1.0 + far2 / 900.0);
        }
        #include <opaque_fragment>`,
      );
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aPart; // which part, and how much or how far along
        attribute vec3 aVane;
        attribute vec3 aRest; // where it lies on a standing bird
        attribute vec3 aRestN;
        attribute vec4 aMove;
        attribute vec4 aMore;
        attribute vec4 aLive;
        varying vec3 vBird;
        varying vec3 vPlume;
        varying vec3 vState;
        vec3 birdPos; vec3 birdNor;
        void birdBend(){
          birdPos = position; birdNor = normal;
          float catchOf = step(1.5, aMore.z); float tuck = aMore.z - 2.0 * catchOf;
          if (aPart.x > 0.5 && aPart.x < 1.5) {
            float e = sign(aPart.y); float t = abs(aPart.y);
            // Two lengths of wing with a soft bend at the wrist.
            const float li = ${f(W.wrist * W.span)}, h = ${f(W.span * 0.17)};
            float d2 = t < li - h ? 0.0 : t > li + h ? t - li : (t - li + h) * (t - li + h) / (4.0 * h);
            float d1 = t - d2;
            float a1 = aMove.x, a2 = a1 + aMove.y;
            float a = mix(a1, a2, S2(li - h, li + h, t));
            vec2 up = vec2(-sin(a), cos(a));
            // The ends of the feathers trail behind the stroke.
            float lag = aVane.z > 1.5 ? aLive.z * aVane.y * aVane.y * ${f(W.chord * 0.2)} * (0.4 + t * ${f(1 / W.span)}) : 0.0;
            vec2 at = vec2(cos(a1), sin(a1)) * d1 + vec2(cos(a2), sin(a2)) * d2 + up * (position.y - ${f(S.y)} + lag);
            vec3 open = vec3(e * (${f(S.x)} + at.x), ${f(S.y)} + at.y, position.z - abs(aMove.y) * d2 * 0.3);
            // The front edge turns down on the way down.
            open.y += aLive.z * (position.z - ${f(S.z)}) * -0.22 * t * ${f(1 / W.span)};
            vec3 n = vec3(e * (e * normal.x * cos(a) - normal.y * sin(a)), e * normal.x * sin(a) + normal.y * cos(a), normal.z);
            float fold = aMove.z;
            birdPos = mix(open, aRest, fold);
            birdNor = normalize(mix(n, aRestN, fold) + vec3(0.0, 1e-4, 0.0));
          } else if (aPart.x > 3.5 && aPart.x < 4.5) {
            float y = aPart.y * mix(0.07, ${f(L.tail.spread)}, aLive.x), p = aLive.y;
            vec3 pv = vec3(0.0, ${f(rear.b[1])}, ${f(rear.b[2] + rear.rb * 0.5)});
            vec3 q = position - pv;
            q.xz = mat2(cos(y), sin(y), -sin(y), cos(y)) * q.xz;
            q.yz = mat2(cos(p), -sin(p), sin(p), cos(p)) * q.yz;
            // A roof more than a floor: the outer feathers lie lower.
            birdPos = pv + q - vec3(0.0, aPart.y * aPart.y * ${f(L.length * 0.022)} * (1.0 - 0.6 * aLive.x), 0.0);
            birdNor = normalize(vec3(0.6 * aPart.y, cos(p), -sin(p)));
          } else if (aPart.x > 2.5) {
            vec3 pv = vec3(${L.neck.map(f).join(',')});
            float k = aPart.y; float p = aMove.w * k, y = aMore.w * k;
            vec3 q = position - pv;
            q.yz = mat2(cos(p), -sin(p), sin(p), cos(p)) * q.yz;
            q.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * q.xz;
            birdPos = pv + q;
            birdNor.yz = mat2(cos(p), -sin(p), sin(p), cos(p)) * birdNor.yz;
            birdNor.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * birdNor.xz;
            if (aPart.x > 4.5 && catchOf < 0.5) birdPos = pv;
          } else if (aPart.x > 1.5) {
            float a = sin(aMore.x + (aPart.y > 0.0 ? 0.0 : 3.1416)) * aMore.y;
            float top = ${f(-L.prims[0].ra * 0.7)};
            a += tuck * 1.45;
            vec2 q = vec2(position.y - top, position.z);
            // The foot stays level while the leg swings, and trails when it is put away.
            birdPos.z = -sin(a) * -q.x * 1.0 + q.y * mix(1.0, 0.25, tuck);
            birdPos.y = top + cos(a) * q.x + max(0.0, cos(aMore.x + (aPart.y > 0.0 ? 0.0 : 3.1416))) * aMore.y * 0.06 - tuck * (q.y * 0.3 - ${f(L.prims[0].ra * 0.3)});
          }
        }`.replace('S2(', 'smoothstep('),
      )
      .replace('#include <beginnormal_vertex>', 'birdBend(); vec3 objectNormal = birdNor;')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = birdPos; vBird = position; vPlume = aVane; vState = vec3(abs(aPart.y) * ${f(1 / W.span)}, aMove.z, aLive.w);`,
      );
  };
  return m;
}
