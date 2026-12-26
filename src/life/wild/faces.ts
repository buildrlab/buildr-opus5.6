/**
 * What only a close look shows of each animal: eyes, nostrils, lips and markings, worked out for every
 * pixel on the resting body, so they cost no triangles. The numbers are places on the bodies in
 * hoofed.ts and beasts.ts: move an eye or a muzzle there and it has to move here.
 *
 * Each snippet runs inside the hide shader (crowd.ts). `vRest` is the resting point, `vPart.x` is 0 on
 * plain parts, and it may change `diffuseColor`, `cHair` (height, for the light), `cWet` and `cEye`.
 */

export interface Hide {
  /** Runs where the animal's own colour goes on, and may change `coat`. */
  coat?: string;
  face: string;
}

/** An eye: brown or amber threads round a pupil that lies along `slot`, darker under the lid. */
export const EYEBALL = `
float cWet = 0.0;
float cTop = 0.0;
float cEye = 0.0;
vec3 cEyeball(vec3 at, vec3 axis, vec3 dark, vec3 lit, vec2 slot) {
  vec3 b = normalize(at);
  vec2 q = vec2(dot(b, normalize(cross(vec3(0.0, 1.0, 0.0), axis))), b.y - 0.02);
  float t = length(q);
  float fibre = cNoise(vec3(atan(q.y, q.x) * 9.0, t * 5.0, 2.0));
  vec3 iris = mix(dark, lit, fibre * smoothstep(0.75, 0.3, t)) * (0.7 + 0.9 * smoothstep(0.25, -0.5, q.y));
  iris = mix(iris, vec3(0.03, 0.017, 0.012), smoothstep(0.62, 0.8, t));
  iris = mix(iris, vec3(0.16, 0.12, 0.1), smoothstep(0.86, 0.96, t) * step(q.y, 0.3));
  iris *= mix(0.05, 1.0, smoothstep(0.8, 1.08, length(q / slot)));
  return iris * mix(0.3, 1.0, smoothstep(0.62, 0.3, q.y));
}
/** 1 inside a comma-shaped nostril, wider in front. \`at\` is measured from its middle, forwards and up. */
float cNostril(vec2 at, float tilt, float span) {
  float c = cos(tilt), s = sin(tilt);
  vec2 n = vec2(c * at.x + s * at.y, -s * at.x + c * at.y) / span;
  return length(vec2(n.x, n.y + 0.16 * n.x * n.x) / vec2(1.0, mix(0.37, 0.6, smoothstep(-0.86, 0.69, n.x))));
}
`;

/** What years of weather do to a pony: darker points and a stripe along the back on some, a bleached flank, and dust. In `coat`. */
const PONY_COAT = `
              float dark = smoothstep(0.62, 0.36, dot(vT1.rgb, vec3(0.33)) / dot(vT0.rgb, vec3(0.33))) * step(0.0, vT2.w);
              float ax = abs(vRest.x);
              float back = smoothstep(0.98, 1.17, vRest.y) * smoothstep(0.75, 0.4, vRest.z);
              float edge = 0.09 * (cNoise(vRest * 19.0) - 0.5);
              coat = mix(coat, vT1.rgb * 0.9 + coat * 0.06, dark * 0.9 * smoothstep(0.68, 0.4, vRest.y + edge));
              coat = mix(coat, vT1.rgb + coat * 0.12, dark * 0.75 * back * smoothstep(0.034, 0.014, ax + 0.3 * edge));
              coat *= mix(vec3(0.84, 0.82, 0.8), vec3(1.14, 1.13, 1.1), cNoise(vRest * 3.3 + vT0.rgb * 7.0));
              coat *= 1.0 - 0.2 * back;
              // Paler under the belly, inside the legs and round the eyes.
              coat = mix(coat, coat * 1.25 + 0.03, smoothstep(0.86, 0.7, vRest.y) * smoothstep(0.62, 0.72, vRest.y) * smoothstep(0.2, 0.1, ax));
              float dust = smoothstep(0.46, 0.8, cNoise(vRest * 7.0 + vT0.rgb * 11.0) * 0.7 + cNoise(vRest * 27.0) * 0.3);
              coat = mix(coat, vec3(0.30, 0.245, 0.175), dust * (0.12 + 0.3 * smoothstep(0.55, 0.15, vRest.y) + 0.12 * smoothstep(0.2, 0.25, ax) * smoothstep(0.7, 0.9, vRest.y)));
              cTop = back * (0.5 + 0.5 * cNoise(vRest * 6.0)) * (1.0 - dust);`;
/** Eyes, dark soft skin round them, nostrils and lips, worked out per pixel on the resting head. */
const PONY_FACE = `
            if (vPart.y == 0.0 && vRest.z > 0.84 && vRest.y > 1.12) {
              vec3 r = vec3(abs(vRest.x), vRest.yz);
              vec3 toEye = r - vec3(0.088, 1.502, 0.957);
              if (vPart.x < 0.01 && vColor.r < 0.02 && length(toEye) < 0.036) {
                diffuseColor.rgb = cEyeball(toEye / vec3(0.8, 1.0, 1.0), vec3(0.929, 0.02, 0.37), vec3(0.075, 0.032, 0.013), vec3(0.19, 0.085, 0.03), vec2(0.42, 0.2));
                cEye = 1.0;
              } else {
                vec3 skin = mix(vec3(0.05, 0.042, 0.042), diffuseColor.rgb * 0.4, 0.3);
                float round = length(toEye * vec3(0.5, 1.15, 0.85));
                diffuseColor.rgb = mix(diffuseColor.rgb, skin, 0.88 * smoothstep(0.041, 0.029, round + 0.004 * cNoise(vRest * 160.0)));
                float muzzle = smoothstep(1.06, 1.135, r.z - 0.45 * (r.y - 1.27) + 0.02 * (cNoise(vRest * 60.0) - 0.5));
                muzzle = max(muzzle, smoothstep(1.235, 1.2, r.y) * smoothstep(1.0, 1.06, r.z));
                diffuseColor.rgb = mix(diffuseColor.rgb, skin * (0.8 + 0.5 * cNoise(vRest * 240.0)), 0.86 * muzzle);
                cHair *= 1.0 - 0.75 * muzzle;
                // A comma, wider in front.
                vec2 n = mat2(0.80, -0.60, 0.60, 0.80) * vec2(r.z - 1.141, r.y - 1.271);
                float hole = length(vec2(n.x, n.y + 9.0 * n.x * n.x) / vec2(0.0175, mix(0.0065, 0.0105, smoothstep(-0.015, 0.012, n.x))));
                float front = smoothstep(0.022, 0.034, r.x);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.004, 0.004), front * smoothstep(1.05, 0.75, hole));
                cHair += 0.0035 * front * exp(-pow((hole - 1.35) / 0.35, 2.0)) - 0.004 * front * smoothstep(1.1, 0.7, hole);
                // Where the lips meet, back to the corner of the mouth.
                float lip = r.y - 1.2175 - 0.3 * max(0.0, 1.12 - r.z);
                float line = exp(-pow(lip / 0.0022, 2.0)) * smoothstep(1.04, 1.055, r.z);
                diffuseColor.rgb *= 1.0 - 0.85 * line;
                cHair += -0.003 * line + 0.0016 * exp(-pow((lip - 0.007) / 0.005, 2.0)) * smoothstep(1.05, 1.08, r.z);
              }
            }`;

/** A long-faced animal's eye, the skin round it, its nose and its mouth. Metres on the resting body. */
interface Looks {
  /** Nothing in front of this z and above this y is anything but face. */
  from: [number, number];
  eye: [number, number, number];
  r: number;
  squash: number;
  /** Which way the eye looks. */
  axis: [number, number, number];
  iris: [string, string];
  slot: [number, number];
  /** Extra marks, before the skin round the eye and nose goes on. `r` is the point with x made positive. */
  marks: string;
  /** Bare skin: its colour, and how far from the eye it goes. */
  skin: string;
  rim: number;
  /** An expression, 1 on the bare nose. */
  nose: string;
  /** Middle of the nostril: x it starts at, y, z; its tilt and its half length. */
  nostril: [number, number, number, number, number];
  /** Where the lips meet: y at the front, the z of the front, how it climbs, the z of the corner. */
  mouth: [number, number, number, number];
}
const n = (v: number) => v.toFixed(5);
const v3 = (v: readonly number[]) => `vec3(${v.map(n).join(', ')})`;

function face(f: Looks): string {
  const [nx, ny, nz, tilt, long] = f.nostril;
  const [my, mz, climb, corner] = f.mouth;
  return `
            if (vPart.y == 0.0 && vRest.z > ${n(f.from[1])} && vRest.y > ${n(f.from[0])}) {
              vec3 r = vec3(abs(vRest.x), vRest.yz);
              vec3 toEye = r - ${v3(f.eye)};
              if (vPart.x < 0.01 && vColor.r < 0.02 && length(toEye) < ${n(f.r * 1.15)}) {
                diffuseColor.rgb = cEyeball(toEye / vec3(${n(f.squash)}, 1.0, 1.0), normalize(${v3(f.axis)}), ${f.iris[0]}, ${f.iris[1]}, vec2(${n(f.slot[0])}, ${n(f.slot[1])}));
                cEye = 1.0;
              } else {
                float rag = cNoise(vRest * ${n(4.6 / f.r)}) - 0.5;
                ${f.marks}
                vec3 skin = ${f.skin};
                float round = length(toEye * vec3(0.5, 1.15, 0.85)) / ${n(f.r)};
                diffuseColor.rgb = mix(diffuseColor.rgb, skin * 0.8, 0.9 * smoothstep(${n(f.rim)}, ${n(f.rim * 0.76)}, round + 0.14 * rag));
                float nose = clamp(${f.nose}, 0.0, 1.0);
                diffuseColor.rgb = mix(diffuseColor.rgb, skin * (0.8 + 0.5 * cNoise(vRest * ${n(7.4 / f.r)})), 0.9 * nose);
                cHair *= 1.0 - 0.75 * nose;
                cWet = nose;
                float hole = cNostril(vec2(r.z - ${n(nz)}, r.y - ${n(ny)}), ${n(tilt)}, ${n(long)});
                float front = smoothstep(${n(nx * 0.75)}, ${n(nx * 1.2)}, r.x);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.004, 0.004), front * smoothstep(1.05, 0.75, hole));
                cHair += ${n(long * 0.2)} * front * exp(-pow((hole - 1.35) / 0.35, 2.0)) - ${n(long * 0.23)} * front * smoothstep(1.1, 0.7, hole);
                float lip = r.y - ${n(my)} - ${n(climb)} * max(0.0, ${n(mz)} - r.z);
                float line = exp(-pow(lip / ${n(f.r * 0.07)}, 2.0)) * smoothstep(${n(corner)}, ${n(corner + f.r * 0.5)}, r.z);
                diffuseColor.rgb *= 1.0 - 0.85 * line;
                cHair -= ${n(f.r * 0.1)} * line;
              }
            }`;
}

const DONKEY = face({
  from: [1.12, 0.84],
  eye: [0.088, 1.502, 0.957],
  r: 0.031,
  squash: 0.8,
  axis: [0.929, 0.02, 0.37],
  iris: ['vec3(0.06, 0.028, 0.014)', 'vec3(0.15, 0.07, 0.03)'],
  slot: [0.42, 0.2],
  // White spectacles, and a muzzle dipped in flour.
  marks: `
                vec3 flour = vec3(0.68, 0.64, 0.57) * (0.88 + 0.24 * cNoise(vRest * 90.0));
                float specs = smoothstep(0.082, 0.05, length(toEye * vec3(0.4, 1.05, 0.85)) + 0.02 * rag);
                float dipped = smoothstep(1.02, 1.06, r.z - 0.42 * (r.y - 1.27) + 0.03 * rag);
                diffuseColor.rgb = mix(diffuseColor.rgb, flour, 0.92 * max(specs, dipped));`,
  skin: 'vec3(0.075, 0.062, 0.058)',
  rim: 1.24,
  nose: '0.75 * smoothstep(1.128, 1.165, r.z - 0.3 * (r.y - 1.25) + 0.012 * rag)',
  nostril: [0.028, 1.271, 1.141, -0.6435, 0.0175],
  mouth: [1.2175, 1.12, 0.3, 1.04],
});

const DEER = face({
  from: [1.36, 0.66],
  eye: [0.066, 1.6, 0.775],
  r: 0.021,
  squash: 0.75,
  axis: [0.92, 0.05, 0.38],
  iris: ['vec3(0.045, 0.02, 0.01)', 'vec3(0.12, 0.05, 0.02)'],
  slot: [0.46, 0.2],
  // Pale round the eye and at the lips, darker down the nose, and the slit in front of each eye that a deer weeps from.
  marks: `
                vec3 cream = vec3(0.56, 0.43, 0.28);
                diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.03, 0.012, r.x + 0.01 * rag) * smoothstep(0.76, 0.84, r.z) * smoothstep(1.46, 1.5, r.y + 0.7 * (r.z - 0.9));
                diffuseColor.rgb = mix(diffuseColor.rgb, cream, 0.3 * smoothstep(0.045, 0.028, length(toEye * vec3(0.5, 1.0, 0.8)) + 0.012 * rag));
                float lips = smoothstep(1.462, 1.44, r.y - 0.62 * (0.95 - r.z) + 0.02 * rag) * smoothstep(0.86, 0.9, r.z);
                lips = max(lips, 0.8 * smoothstep(0.945, 0.955, r.z + 0.01 * rag) * smoothstep(0.978, 0.968, r.z));
                diffuseColor.rgb = mix(diffuseColor.rgb, cream * 1.1, 0.8 * lips);
                vec2 tear = vec2(toEye.z - 0.034, toEye.y + 0.02 + 0.6 * (toEye.z - 0.034));
                diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(1.0, 0.5, length(tear / vec2(0.017, 0.0042)));`,
  skin: 'vec3(0.016, 0.013, 0.013)',
  rim: 1.12,
  nose: 'smoothstep(0.966, 0.974, r.z + 0.25 * (r.y - 1.445) + 0.006 * rag) * smoothstep(1.417, 1.424, r.y)',
  nostril: [0.016, 1.452, 0.984, -0.5, 0.0095],
  mouth: [1.419, 0.975, 0.55, 0.9],
});

/** The pale rump that a herd follows when it runs, fading out hair by hair. */
const RUMP = `
            if (vPart.y == 0.0 && vRest.z < -0.36) {
              float hairs = 0.6 * cNoise(vRest * vec3(95.0, 80.0, 24.0)) + 0.4 * cNoise(vRest * vec3(30.0, 30.0, 14.0)) - 0.5;
              float off = length(vec3(vRest.x * 1.05, (vRest.y - 1.03) * 0.8, (vRest.z + 0.6) * 0.62)) + 0.075 * hairs;
              float buff = smoothstep(0.17, 0.085, off) * smoothstep(0.8, 0.9, vRest.y + 0.06 * hairs);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.45, 0.27) * (0.9 + 0.3 * hairs), 0.85 * buff);
            }`;

const GOAT = face({
  from: [0.76, 0.44],
  eye: [0.0495, 0.94, 0.52],
  r: 0.0148,
  squash: 0.75,
  axis: [0.93, 0.05, 0.36],
  iris: ['vec3(0.34, 0.19, 0.045)', 'vec3(0.68, 0.45, 0.13)'],
  slot: [0.56, 0.19],
  marks: `
                diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.58, 0.63, r.z + 0.02 * rag);`,
  skin: 'mix(vec3(0.05, 0.04, 0.038), diffuseColor.rgb * 0.4, 0.35)',
  rim: 1.1,
  nose: '0.85 * smoothstep(0.634, 0.645, r.z + 0.3 * (r.y - 0.835) + 0.006 * rag)',
  nostril: [0.011, 0.846, 0.64, -0.75, 0.0085],
  mouth: [0.8185, 0.632, 0.72, 0.592],
});

const FOX = face({
  from: [0.38, 0.25],
  eye: [0.0268, 0.459, 0.333],
  r: 0.0112,
  squash: 0.8,
  axis: [0.78, 0.12, 0.62],
  iris: ['vec3(0.36, 0.15, 0.02)', 'vec3(0.72, 0.4, 0.08)'],
  slot: [0.17, 0.42],
  // A dark line from the corner of the eye to the lip, where the white of the cheek begins.
  marks: `
                vec2 tear = vec2(toEye.z - 0.02, toEye.y + 0.012 + 0.65 * (toEye.z - 0.02));
                diffuseColor.rgb *= 1.0 - 0.75 * smoothstep(1.0, 0.4, length(tear / vec2(0.017, 0.0045)));`,
  skin: 'vec3(0.012, 0.01, 0.01)',
  rim: 1.2,
  nose: 'smoothstep(0.4035, 0.4075, r.z + 0.35 * (r.y - 0.42) + 0.003 * rag)',
  nostril: [0.0035, 0.4205, 0.4125, -0.3, 0.0034],
  mouth: [0.4105, 0.405, 0.12, 0.35],
});

const EWE = face({
  from: [0.68, 0.45],
  eye: [0.0575, 0.829, 0.527],
  r: 0.0158,
  squash: 0.7,
  axis: [0.86, 0.06, 0.5],
  iris: ['vec3(0.36, 0.2, 0.05)', 'vec3(0.66, 0.42, 0.13)'],
  slot: [0.56, 0.18],
  // White about the muzzle and a blaze of it down the nose, never quite tidy.
  marks: `
                float white = max(smoothstep(0.57, 0.6, r.z + 0.05 * rag), smoothstep(0.826, 0.842, r.y + (r.z - 0.5) * 0.42) * smoothstep(0.034, 0.018, r.x + 0.03 * rag) * smoothstep(0.49, 0.52, r.z));
                white *= 0.8 + 0.2 * smoothstep(0.35, 0.55, cNoise(vRest * 130.0));
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.55, 0.47), 0.9 * white);`,
  skin: 'vec3(0.035, 0.028, 0.03)',
  rim: 1.3,
  nose: '0.85 * smoothstep(0.652, 0.664, r.z + 0.35 * (r.y - 0.755) + 0.008 * rag) * smoothstep(0.735, 0.744, r.y)',
  nostril: [0.012, 0.764, 0.654, -0.75, 0.0105],
  mouth: [0.7315, 0.64, 0.3, 0.575],
});

const HARE = face({
  from: [0.24, 0.12],
  eye: [0.0378, 0.3, 0.195],
  r: 0.0105,
  squash: 0.75,
  axis: [0.95, 0.08, 0.28],
  iris: ['vec3(0.2, 0.09, 0.025)', 'vec3(0.42, 0.22, 0.07)'],
  slot: [0.4, 0.4],
  marks: `
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.54, 0.38), 0.65 * smoothstep(0.022, 0.013, length(toEye * vec3(0.4, 1.0, 0.8)) + 0.007 * rag));
                diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.02, 0.008, r.x) * smoothstep(0.2, 0.24, r.z) * smoothstep(0.268, 0.28, r.y);`,
  skin: 'vec3(0.045, 0.03, 0.026)',
  rim: 1.12,
  nose: '0.8 * smoothstep(0.2475, 0.251, r.z + 0.3 * (r.y - 0.275) + 0.003 * rag) * smoothstep(0.013, 0.008, r.x)',
  nostril: [0.0035, 0.277, 0.2495, -0.6, 0.0042],
  mouth: [0.2625, 0.248, 0.3, 0.229],
});

export const HIDES: Record<string, Hide> = {
  pony: { coat: PONY_COAT, face: PONY_FACE },
  donkey: { face: DONKEY },
  deer: { face: RUMP + DEER },
  goat: { face: GOAT },
  fox: { face: FOX },
  ewe: { face: EWE },
  hare: { face: HARE },
};
