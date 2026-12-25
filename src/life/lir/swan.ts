/** A whooper swan: straight-necked, white, yellow in the bill. Floats with the waterline at y = 0, faces +Z, left is +X. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rig, clamp, lerp, smooth, wrapAngle, type BoneDef } from '../rig';
import { mirror, sculpt, smoothWeights, toGeometry, type Prim, type V3 } from '../sculpt';
import { thinned } from '../thin';
import { MOONLIT, moonlit, steady } from '../steady';

type Quality = 'low' | 'medium' | 'high';

const NECK: V3[] = [
  [0, 0.17, 0.29],
  [0, 0.3, 0.372],
  [0, 0.43, 0.386],
  [0, 0.56, 0.37],
  [0, 0.68, 0.364],
  [0, 0.785, 0.395],
];
/** Shoulder, elbow, wrist and the last joint of the wing, out from the body. */
const WING: V3[] = [
  [0.12, 0.215, 0.14],
  [0.4, 0.225, 0.16],
  [0.72, 0.225, 0.13],
  [0.98, 0.22, 0.05],
];
const wing = (L: 1 | -1): BoneDef[] => {
  const s = L > 0 ? 'L' : 'R';
  return (['arm', 'fore', 'hand', 'tip'] as const).map((n, i, all) => ({
    name: n + s,
    parent: i ? all[i - 1] + s : 'body',
    at: [WING[i][0] * L, WING[i][1], WING[i][2]],
  }));
};
const BONES: BoneDef[] = [
  { name: 'body', parent: null, at: [0, 0.12, 0] },
  ...NECK.slice(0, 5).map((at, i): BoneDef => ({ name: 'neck' + i, parent: i ? 'neck' + (i - 1) : 'body', at })),
  { name: 'head', parent: 'neck4', at: NECK[5] },
  { name: 'jaw', parent: 'head', at: [0, 0.757, 0.455] },
  { name: 'tail', parent: 'body', at: [0, 0.2, -0.44] },
  { name: 'shutL', parent: 'body', at: [0.1, 0.22, 0.14] },
  { name: 'shutR', parent: 'body', at: [-0.1, 0.22, 0.14] },
  { name: 'legL', parent: 'body', at: [0.085, 0.0, -0.06] },
  { name: 'webL', parent: 'legL', at: [0.085, -0.2, -0.05] },
  { name: 'legR', parent: 'body', at: [-0.085, 0.0, -0.06] },
  { name: 'webR', parent: 'legR', at: [-0.085, -0.2, -0.05] },
  ...wing(1),
  ...wing(-1),
];
/** How far under its breastbone the soles are when it stands. */
export const STANDS = 0.215;

const WHITE = new THREE.Color(0xf6f4ee);
const SHADE = new THREE.Color(0xc3ccd8);
const YELLOW = new THREE.Color(0xe9a81c);
const BLACK = new THREE.Color(0x14141a);

function body(quality: Quality, rig: Rig): THREE.BufferGeometry {
  const prims: Prim[] = [];
  const add = (bone: string, a: V3, b: V3, ra: number, rb: number, k: number, more: Partial<Prim> = {}) =>
    prims.push({ bone: rig.id(bone), a, b, ra, rb, k, ...more });
  const pair = (bone: string, a: V3, b: V3, ra: number, rb: number, k: number, more: Partial<Prim> = {}) => {
    const p: Prim = { bone: rig.id(bone + 'L'), a, b, ra, rb, k, ...more };
    prims.push(p, mirror(p, rig.id(bone + 'R')));
  };
  add('body', [0, 0.095, 0.16], [0, 0.1, -0.2], 0.185, 0.185, 0.08, { soft: 0.05 });
  add('body', [0, 0.12, 0.25], [0, 0.13, 0.2], 0.14, 0.17, 0.09, { soft: 0.05 });
  add('body', [0, 0.13, -0.3], [0, 0.185, -0.46], 0.145, 0.07, 0.08, { soft: 0.04 });
  add('tail', [0, 0.2, -0.47], [0, 0.215, -0.62], 0.075, 0.05, 0.04, { squash: [{ n: [0, 1, 0], s: 0.3 }], soft: 0.03 });
  // Folded wings, arched a little and crossing over the tail.
  pair('shut', [0.12, 0.185, 0.13], [0.1, 0.235, -0.2], 0.1, 0.115, 0.03, { squash: [{ n: [0.85, 0.5, 0], s: 0.6 }], soft: 0.03 });
  pair('shut', [0.1, 0.24, -0.2], [0.035, 0.262, -0.56], 0.105, 0.018, 0.03, { squash: [{ n: [0.6, 0.8, 0], s: 0.6 }], soft: 0.03 });
  const thick = [0.075, 0.056, 0.047, 0.042, 0.039, 0.038];
  for (let i = 0; i < 5; i++) add('neck' + i, NECK[i], NECK[i + 1], thick[i], thick[i + 1], i ? 0.002 : 0.1, { soft: 0.045 });
  add('head', [0, 0.797, 0.398], [0, 0.79, 0.425], 0.046, 0.04, 0.03, { soft: 0.02 });
  add('head', [0, 0.782, 0.44], [0, 0.757, 0.515], 0.031, 0.02, 0.025);
  add('head', [0, 0.757, 0.51], [0, 0.744, 0.562], 0.02, 0.0155, 0.012, { squash: [{ n: [0, 1, 0.25], s: 0.72 }] });
  add('jaw', [0, 0.752, 0.46], [0, 0.731, 0.55], 0.0135, 0.0105, 0.004, { soft: 0.004 });
  pair('leg', [0.08, 0.02, -0.06], [0.085, -0.19, -0.05], 0.02, 0.0125, 0.01, { soft: 0.02 });
  pair('web', [0.085, -0.203, -0.045], [0.092, -0.208, 0.05], 0.018, 0.05, 0.01, { squash: [{ n: [0, 1, 0], s: 0.16 }], soft: 0.01 });
  const f = quality === 'high' ? 1 : quality === 'medium' ? 1.2 : 1.6;
  const s = sculpt(
    prims,
    {
      x: { from: -0.28, to: 0.28, cell: (v) => (Math.abs(v) < 0.055 ? 0.0085 : 0.02) * f },
      y: { from: -0.24, to: 0.88, cell: (v) => (v > 0.7 ? 0.0085 : v > 0.3 ? 0.018 : v < -0.18 ? 0.009 : 0.02) * f },
      z: { from: -0.72, to: 0.6, cell: (v) => (v > 0.34 ? 0.0095 : 0.02) * f },
    },
    rig.parent,
  );
  smoothWeights(s, rig.bones.length, 2);
  const g = toGeometry(s);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const plume = new Float32Array(p.count);
  const c = new THREE.Color();
  const head = rig.id('head');
  const jaw = rig.id('jaw');
  const legs = ['legL', 'legR', 'webL', 'webR'].map((x) => rig.id(x));
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const b = s.bone[i];
    c.copy(SHADE).lerp(WHITE, clamp(0.72 + 0.4 * n.getY(i)));
    plume[i] = z < 0.3 && y > -0.12 ? 1 : 0;
    if ((b === head || b === jaw) && z > 0.43) {
      // Yellow runs down the side of the bill in a wedge, past the nostril; the rest is black.
      const wedge = 0.532 - Math.abs(y - (0.772 - (z - 0.44) * 0.3)) * 1.1;
      const bill = smooth(0.443, 0.449, z - (0.79 - y) * 0.12);
      if (bill > 0.5) {
        c.copy(z < wedge && b !== jaw ? YELLOW : BLACK);
        plume[i] = -1;
      }
    }
    if (legs.includes(b) && y < -0.03) {
      c.copy(BLACK).multiplyScalar(1.5);
      plume[i] = -1;
    }
    void x;
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPlume', new THREE.BufferAttribute(plume, 1));

  const eyes: THREE.BufferGeometry[] = [];
  for (const L of [1, -1]) {
    const e = new THREE.SphereGeometry(0.0078, 10, 8);
    e.translate(0.0345 * L, 0.804, 0.428);
    eyes.push(
      dress(
        e,
        () => BLACK,
        -1,
        () => [[head, 1]],
      ),
    );
  }
  const all = mergeGeometries([g, ...eyes])!;
  for (const e of [g, ...eyes]) e.dispose();
  return all;
}

type Skin = [bone: number, weight: number][];
/** Gives a plain geometry the colours and weights the rest of the bird has. */
function dress(
  g: THREE.BufferGeometry,
  colour: (i: number) => THREE.Color,
  plume: number,
  skin: (x: number) => Skin,
): THREE.BufferGeometry {
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const si = new Uint16Array(p.count * 4);
  const sw = new Float32Array(p.count * 4);
  const at = g.attributes.aAt as THREE.BufferAttribute | undefined;
  for (let i = 0; i < p.count; i++) {
    colour(i).toArray(col, i * 3);
    skin(at ? at.getX(i) : p.getX(i)).forEach(([b, w], k) => {
      si[i * 4 + k] = b;
      sw[i * 4 + k] = w;
    });
  }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPlume', new THREE.BufferAttribute(new Float32Array(p.count).fill(plume), 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}

const lead = (x: number) => 0.17 + 0.035 * Math.sin(clamp((x - 0.1) / 0.62) * Math.PI) - 0.55 * Math.max(0, x - 0.72) ** 1.5;
const chord = (x: number) => lerp(0.36, 0.3, clamp((x - 0.1) / 0.6)) * (1 - 0.6 * smooth(0.74, 1.04, x));

/** One spread wing: a padded front edge with sixteen secondaries and ten primaries behind it. */
function spread(rig: Rig, L: 1 | -1): THREE.BufferGeometry {
  const s = L > 0 ? 'L' : 'R';
  const joints = ['arm', 'fore', 'hand', 'tip'].map((n) => rig.id(n + s));
  const skin = (x: number): Skin => {
    const a = Math.abs(x);
    for (let j = 1; j < 4; j++) {
      const w = smooth(WING[j][0] - 0.07, WING[j][0] + 0.07, a);
      if (w < 1)
        return w <= 0
          ? [[joints[j - 1], 1]]
          : [
              [joints[j - 1], 1 - w],
              [joints[j], w],
            ];
    }
    return [[joints[3], 1]];
  };
  const parts: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  {
    // Skin, muscle and the small feathers, thickest at the front.
    const U = 22;
    const V = 12;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= U; i++) {
      const x = lerp(0.06, 1.06, i / U);
      const close = 1 - smooth(0.9, 1, i / U);
      for (let k = 0; k < V; k++) {
        const a = (k / V) * Math.PI * 2;
        const u = 0.5 - 0.5 * Math.cos(a);
        const t = (lerp(0.034, 0.012, i / U) * (Math.sin(a) * Math.sqrt(1 - u * 0.86)) + 0.03 * Math.sin(u * 2.4)) * (0.25 + 0.75 * close);
        pos.push(x * L, 0.222 + t, lead(x) - u * chord(x) * 0.62);
      }
    }
    for (let i = 0; i < U; i++)
      for (let k = 0; k < V; k++) {
        const a = i * V + k;
        const b = i * V + ((k + 1) % V);
        if (L < 0) idx.push(a, b, a + V, b, b + V, a + V);
        else idx.push(a, a + V, b, b, a + V, b + V);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const n = g.attributes.normal;
    parts.push(dress(g, (i) => c.copy(SHADE).lerp(WHITE, clamp(0.75 + 0.35 * n.getY(i))), 1, skin));
  }
  const feather = (x: number, z: number, yaw: number, long: number, wide: number, lift: number) => {
    const pos: number[] = [];
    const nor: number[] = [];
    const at: number[] = [];
    const tone: number[] = [];
    const idx: number[] = [];
    const along = [0, 0.4, 0.75, 0.9, 0.97, 1];
    const N = along.length - 1;
    const dx = Math.sin(yaw);
    const dz = -Math.cos(yaw);
    for (let i = 0; i <= N; i++) {
      const t = along[i];
      const w = wide * (t < 0.75 ? 0.7 + 0.4 * t : Math.sqrt(Math.max(0.0, 1 - ((t - 0.75) / 0.25) ** 2)) * 0.98 + 0.02);
      for (const e of [-1, 0, 1]) {
        const px = x + dx * long * t - dz * e * w * 0.5;
        const pz = z + dz * long * t + dx * e * w * 0.5;
        pos.push(px * L, 0.232 + lift - 0.05 * t * t * long + (e ? -0.004 : 0.002), pz);
        nor.push(-dz * e * 0.25 * L, 1, dx * e * 0.25);
        at.push(x);
        tone.push(e ? 0.62 + 0.2 * t : 1);
      }
    }
    for (let i = 0; i < N; i++)
      for (let e = 0; e < 2; e++) {
        const a = i * 3 + e;
        if (L > 0) idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
        else idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 1));
    g.setIndex(idx);
    parts.push(dress(g, (i) => c.copy(SHADE).lerp(WHITE, tone[i]), 0, skin));
  };
  for (let i = 0; i < 16; i++) {
    const x = lerp(0.11, 0.73, i / 15);
    feather(x, lead(x) - chord(x) * 0.42, lerp(-0.12, 0.1, i / 15), chord(x) * 0.68, 0.066, (i % 2) * 0.0022);
  }
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const x = lerp(0.76, 1.03, t);
    feather(
      x,
      lead(x) - chord(x) * lerp(0.35, 0.2, t),
      lerp(0.16, 1.32, t ** 1.15),
      lerp(0.25, 0.37, Math.sin(t * 2.3)),
      0.058,
      i * 0.0014,
    );
  }
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** How a neck is held: how far each part of it leans forward from the resting pose, and how far round it has turned. */
export interface NeckPose {
  lean: readonly number[];
  turn: readonly number[];
}
const straight = [0, 0, 0, 0, 0, 0];
export const NECKS = {
  easy: { lean: [-0.3, -0.18, 0.05, 0.16, 0.12, 0.04], turn: straight },
  tall: { lean: [-0.42, -0.22, -0.02, 0.04, -0.02, -0.02], turn: straight },
  sing: { lean: [-0.5, -0.3, -0.12, -0.1, -0.2, -0.62], turn: straight },
  dip: { lean: [0.95, 1.8, 2.35, 2.65, 2.75, 2.5], turn: straight },
  up: { lean: [0.55, 0.95, 1.0, 0.85, 0.5, 0.2], turn: straight },
  preen: { lean: [0.05, 0.3, 0.75, 1.35, 1.9, 1.5], turn: [0.25, 0.8, 1.5, 2.1, 2.55, 2.75] },
  fly: { lean: [1.02, 1.42, 1.54, 1.5, 1.44, 0.08], turn: straight },
  land: { lean: [0.3, 0.6, 0.72, 0.6, 0.35, 0.12], turn: straight },
  bow: { lean: [0.45, 0.85, 1.15, 1.35, 1.45, 1.1], turn: straight },
} satisfies Record<string, NeckPose>;

export interface SwanUniforms {
  /** 0 a swan .. 1 gone into light. */
  uGone: { value: number };
  /** Light from inside. */
  uGlow: { value: number };
}
export const NOISE = /* glsl */ `
float lirH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lirN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lirH(i), lirH(i + vec3(1,0,0)), f.x), mix(lirH(i + vec3(0,1,0)), lirH(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(lirH(i + vec3(0,0,1)), lirH(i + vec3(1,0,1)), f.x), mix(lirH(i + vec3(0,1,1)), lirH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
/** The colour things take on as they are coming or going. */
export const LIGHT = 'vec3(1.0, 0.86, 0.62)';

function plumage(u: SwanUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'swan';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uMoonlit: MOONLIT });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPlume; varying float vPlume; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlume = aPlume; vRest = position;');
    s.fragmentShader = steady(s.fragmentShader)
      .replace('#include <common>', `#include <common>\nvarying float vPlume; varying vec3 vRest; uniform float uGone, uGlow;\n${NOISE}`)
      .replace(
        '#include <alphamap_fragment>',
        `float lirEdge = 0.0;
        if (uGone > 0.0) {
          // It goes from the tail and the wingtips inwards, the head last of all.
          float k = 0.5 * smoothstep(-0.65, 0.5, vRest.z) + 0.5 * smoothstep(0.1, 0.8, vRest.y);
          k = (k * (1.0 - 0.45 * smoothstep(0.2, 1.1, abs(vRest.x)))) * 0.72 + 0.28 * lirN(vRest * 26.0);
          float left = k - uGone * 1.02;
          if (left < 0.0) discard;
          lirEdge = smoothstep(0.09, 0.0, left);
        }
        {
          // Small feathers lying over each other like slates.
          float fine = smoothstep(0.012, 0.004, fwidth(vRest.z) + fwidth(vRest.y)) * clamp(vPlume, 0.0, 1.0);
          float row = vRest.z * 26.0;
          float across = (abs(vRest.x) > 0.3 ? vRest.x * 24.0 : atan(vRest.x, vRest.y - 0.02) * 8.5) + 0.5 * mod(floor(row), 2.0);
          float slate = fract(row) + 0.9 * abs(fract(across) - 0.5);
          diffuseColor.rgb *= 1.0 - 0.1 * fine * smoothstep(0.5, 0.0, slate) * (0.6 + 0.4 * lirN(vec3(floor(across), floor(row), 1.0)));
        }
        #include <alphamap_fragment>`,
      );
    moonlit(s, 0.8);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      {
        // White feathers let light through, and more as the light inside them grows.
        float edgeOn = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        gl_FragColor.rgb += diffuseColor.rgb * ${LIGHT} * uGlow * (0.5 + 0.8 * edgeOn * edgeOn) + ${LIGHT} * lirEdge * 3.2;
      }`,
    );
  };
  return m;
}

/** The same bird upside down in the water. It is drawn where the eye meets the surface, so neither the bed nor the water hides it. */
function mirrored(u: SwanUniforms, level: { value: number }): THREE.MeshStandardMaterial {
  const m = plumage(u);
  const plain = m.onBeforeCompile;
  Object.assign(m, { transparent: true, opacity: 0.42, depthWrite: false, forceSinglePass: true });
  m.customProgramCacheKey = () => 'swan-mirrored';
  m.onBeforeCompile = (s, r) => {
    plain.call(m, s, r);
    s.uniforms.uLevel = level;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLevel; varying float vUnder;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
        {
          vec3 w = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vUnder = uLevel - w.y;
          float t = clamp((uLevel - cameraPosition.y) / min(w.y - cameraPosition.y, -1e-3), 0.0, 1.0);
          vec4 on = viewMatrix * vec4(mix(cameraPosition, w, t * 0.999), 1.0);
          gl_Position = projectionMatrix * on;
        }`,
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vUnder;')
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (vUnder < 0.0) discard;\ndiffuseColor.a *= 1.0 - 0.6 * smoothstep(0.0, 1.0, vUnder);',
      );
  };
  return m;
}

const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const e0 = new THREE.Euler();

/** One shape for all four. */
export class SwanShape {
  readonly geometry: THREE.BufferGeometry;
  readonly triangles: number;
  constructor(quality: Quality) {
    const rig = new Rig(BONES);
    const parts = [body(quality, rig), spread(rig, 1), spread(rig, -1)].map((g) => {
      if (g.index) return g;
      throw new Error('swan part without an index');
    });
    this.geometry = mergeGeometries(parts)!;
    for (const p of parts) p.dispose();
    this.triangles = this.geometry.index!.count / 3;
  }
  dispose() {
    this.geometry.dispose();
  }
}

export class Swan {
  readonly root = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  readonly rig = new Rig(BONES);
  /** Hung from the scene itself, since it lies where the water is and not where the bird is. */
  readonly mirror: THREE.SkinnedMesh;
  readonly uniforms: SwanUniforms = { uGone: { value: 0 }, uGlow: { value: 0 } };
  /** Neck as it is now, and where it is going. */
  readonly lean = [...NECKS.easy.lean];
  readonly turn = [...straight];
  /** 0 folded .. 1 spread, each wing. */
  readonly open: [number, number] = [0, 0];
  /** Up and down at the shoulder, elbow, and wrist, for both wings together. */
  readonly flap = [0, 0, 0];
  /** Front edge up, for landing. */
  cup = 0;
  /** Legs: 0 trailing behind .. 1 under it .. 2 out in front. */
  legs = 1;
  paddle = 0;
  tail = 0;
  /** Bill, 0..1. */
  jaw = 0;

  constructor(shape: SwanShape, shadow: boolean, level: number) {
    this.mesh = new THREE.SkinnedMesh(shape.geometry, plumage(this.uniforms));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = shadow;
    this.root.add(this.rig.bones[0], this.mesh);
    this.mesh.bind(this.rig.skeleton, new THREE.Matrix4());
    const m = (this.mirror = new THREE.SkinnedMesh(shape.geometry, mirrored(this.uniforms, { value: level })));
    m.bindMode = THREE.DetachedBindMode;
    m.bind(this.rig.skeleton, new THREE.Matrix4());
    m.matrixAutoUpdate = false;
    m.matrix.makeScale(1, -1, 1).setPosition(0, 2 * level, 0);
    m.frustumCulled = false;
    m.renderOrder = 11;
    // From the shore they are a few points long.
    for (const o of [this.mesh, m]) thinned(o, { at: this.rig.bones[0] });
  }

  /** Ease the neck towards a pose, looking `yaw` to the side with the upper half of it. */
  neck(to: NeckPose, k: number, yaw = 0, side = 1, lift = 0): void {
    for (let i = 0; i < 6; i++) {
      this.lean[i] = lerp(this.lean[i], to.lean[i] - lift * (i < 5 ? 0.3 : 0), k);
      const t = to.turn[i] * side + yaw * smooth(-1, 5, i);
      this.turn[i] += wrapAngle(t - this.turn[i]) * k;
    }
  }

  pose(): void {
    const { rig } = this;
    q0.identity();
    for (let i = 0; i < 6; i++) {
      q1.setFromEuler(e0.set(this.lean[i], this.turn[i], 0, 'YXZ'));
      rig.bones[i + 1].quaternion.copy(q2.copy(q0).invert().multiply(q1));
      q0.copy(q1);
    }
    rig.get('jaw').rotation.x = this.jaw * 0.36;
    rig.get('tail').rotation.set(this.tail, 0, 0);
    for (const L of [1, -1] as const) {
      const s = L > 0 ? 'L' : 'R';
      const o = this.open[L > 0 ? 0 : 1];
      const f = 1 - smooth(0.1, 1, o);
      // Folded it is a Z lying along the back, drawn in under the closed feathers.
      const arm = rig.get('arm' + s);
      arm.rotation.set(-this.cup * o, L * 1.3 * f, L * (this.flap[0] * o + 0.12 * f), 'ZYX');
      arm.position.x = L * lerp(0.03, WING[0][0], smooth(0, 0.4, o));
      arm.scale.setScalar(lerp(0.07, 1, smooth(0, 0.55, o)));
      rig.get('fore' + s).rotation.set(0, -L * 2.35 * f, L * this.flap[1] * o, 'ZYX');
      rig.get('hand' + s).rotation.set(0, L * 2.5 * f, L * this.flap[2] * o, 'ZYX');
      rig.get('tip' + s).rotation.set(0, L * 0.25 * f, L * this.flap[2] * 0.7 * o, 'ZYX');
      const shut = rig.get('shut' + s);
      shut.scale.setScalar(lerp(1, 0.62, smooth(0.05, 0.5, o)));
      shut.rotation.z = -L * 0.12 * smooth(0, 0.3, o);
      const leg = rig.get('leg' + s);
      const kick = Math.sin(this.paddle + (L > 0 ? 0 : Math.PI));
      leg.rotation.x = this.legs < 1 ? lerp(1.72, 0, this.legs) : lerp(0, -1.15, this.legs - 1);
      leg.rotation.x += kick * 0.5 * (1 - Math.abs(this.legs - 1));
      rig.get('web' + s).rotation.x = (this.legs < 1 ? lerp(1.2, 0, this.legs) : 0.2 * (this.legs - 1)) - leg.rotation.x * 0.3;
    }
  }

  dispose() {
    (this.mesh.material as THREE.Material).dispose();
    (this.mirror.material as THREE.Material).dispose();
    this.rig.skeleton.dispose();
  }
}
