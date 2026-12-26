/**
 * Many small skeletons in one draw call. Bone matrices for every animal go into
 * a texture that the vertex shader reads, so a flock of sheep costs the same
 * number of draw calls as one sheep.
 */
import * as THREE from 'three';
import type { BoneDef } from '../rig';
import { steady } from '../steady';
import { pick, reach, strips, thin, type Cut } from '../thin';

/** Which animal this is. */
const ROW = 'int(aRow + 0.5)';
/** What is left over of that says how much of it is not to be drawn: see `part`. */
const LOST = 'clamp(fract(aRow + 0.5) * 2.5 - 1.25, 0.0, 1.0)';
/** Leaves out that much of an animal in a fine even grain, whatever is behind it showing through. */
const grain = `
varying float vLost;
void sparse() {
  if (vLost > 0.004 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < vLost) discard;
}
`;
/** Puts that into a shader that has `head` in it. */
function sparing(sh: { vertexShader: string; fragmentShader: string }): void {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vLost;')
    .replace('#include <project_vertex>', `vLost = ${LOST};\n#include <project_vertex>`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + grain)
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nsparse();');
}
const head = `
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute float aRow;
uniform highp sampler2D uBones;
mat4 boneAt(float b) {
  int x = int(b + 0.5) * 3;
  vec4 r0 = texelFetch(uBones, ivec2(x, ${ROW}), 0);
  vec4 r1 = texelFetch(uBones, ivec2(x + 1, ${ROW}), 0);
  vec4 r2 = texelFetch(uBones, ivec2(x + 2, ${ROW}), 0);
  return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0)));
}
mat4 crowdMatrix() {
  return boneAt(skinIndex.x) * skinWeight.x + boneAt(skinIndex.y) * skinWeight.y
    + boneAt(skinIndex.z) * skinWeight.z + boneAt(skinIndex.w) * skinWeight.w;
}
`;

/** For animals with a coat: hair that hangs by itself, a colour of their own, and fur close up. */
const coatVertex = `
attribute vec3 aRoot;
attribute vec3 aHair;
uniform float uTime;
uniform vec3 uWind;
varying vec3 vRest;
varying vec2 vPart;
varying vec4 vT0;
varying vec4 vT1;
varying vec4 vT2;
/** An eyelid slides round the ball it covers, from the top: a quarter of the way when open, right over in a blink. */
vec3 lidded(vec3 at) {
  if (aHair.x > 0.0 || aHair.y < 1.5) return at;
  float own = float(${ROW}) * 0.37;
  float beat = fract((uTime + own * 9.0) / (4.3 + fract(own * 3.1) * 2.0));
  float shut = 1.0 - smoothstep(0.012, 0.03, abs(beat - 0.5));
  vec3 d = at - aRoot;
  float r = length(d);
  float a = acos(clamp(d.y / r, -1.0, 1.0)) * mix(0.3, 0.8, shut);
  return aRoot + r * vec3(normalize(d.xz + 1e-6) * sin(a), cos(a)).xzy;
}
/** Ribs go out and in as they breathe. */
vec3 breathing(vec3 at) {
  if (aHair.x > 0.0) return at;
  return at + normal * vec3(1.0, 0.5, 0.0) * 0.011 * at.y * skinWeight.x * step(skinIndex.x, 0.5) * (0.5 + 0.5 * sin(uTime * 1.9 + float(${ROW}) * 2.4));
}
vec3 hang(mat4 cm, vec3 at) {
  if (aHair.x <= 0.0) return (cm * vec4(at, 1.0)).xyz;
  float t = aHair.x;
  vec3 d = at - aRoot;
  mat4 body = boneAt(0.0);
  vec3 r = (cm * vec4(aRoot, 1.0)).xyz;
  vec3 o = mix(mat3(cm) * d, mat3(body) * d, aHair.y * smoothstep(0.0, 0.5, t));
  float len = length(d) + 1e-4;
  float w = uTime * 2.3 + dot(aRoot, vec3(31.0, 17.0, 23.0));
  vec4 t0 = texelFetch(uBones, ivec2(TINT, ${ROW}), 0);
  vec3 back = -normalize(body[2].xyz);
  o += t * t * len * (uWind * 0.035 * (0.7 + 0.5 * sin(w * 1.7)) + 0.09 * vec3(sin(w), 0.0, cos(w * 1.3)) + back * t0.w * (0.8 + 0.25 * sin(w * 4.0)) + vec3(0.0, 0.3 * t0.w, 0.0));
  return r + normalize(o + vec3(0.0, 1e-5, 0.0)) * len;
}
`;
const noise = `
float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;
const coatFragment = `
varying vec3 vRest;
varying vec2 vPart;
varying vec4 vT0;
varying vec4 vT1;
varying vec4 vT2;
/** Height of the coat here, for the way it catches the light. */
float cHair = 0.0;
float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z);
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
                vec3 b = normalize(toEye / vec3(0.8, 1.0, 1.0));
                const vec3 axis = vec3(0.929, 0.02, 0.37);
                vec2 q = vec2(dot(b, normalize(cross(vec3(0.0, 1.0, 0.0), axis))), b.y - 0.02);
                float t = length(q);
                float fibre = cNoise(vec3(atan(q.y, q.x) * 9.0, t * 5.0, 2.0));
                vec3 iris = mix(vec3(0.075, 0.032, 0.013), vec3(0.19, 0.085, 0.03), fibre * smoothstep(0.75, 0.3, t)) * (0.7 + 0.9 * smoothstep(0.25, -0.5, q.y));
                iris = mix(iris, vec3(0.03, 0.017, 0.012), smoothstep(0.62, 0.8, t));
                iris = mix(iris, vec3(0.16, 0.12, 0.1), smoothstep(0.86, 0.96, t) * step(q.y, 0.3));
                // The pupil lies on its side.
                iris *= mix(0.05, 1.0, smoothstep(0.8, 1.08, length(q / vec2(0.42, 0.2))));
                diffuseColor.rgb = iris * mix(0.3, 1.0, smoothstep(0.62, 0.3, q.y));
                cEye = vec3(1.0);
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

/** The same animals, some of them, in one cut of their shape. */
interface Level {
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  rows: THREE.InstancedBufferAttribute;
  count: number;
}
/** Which cut casts the shadows. */
const PLAIN = 1;

/** Metres within which animals cast shadows. */
const NEAR = 24;
/** How many wear wool at once. */
const WOOLLY = 7;
const far = new Float32Array(WOOLLY);

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();

export class Crowd {
  readonly mesh: THREE.Mesh;
  /** Euler angles of every bone of the animal being posed, x y z per bone. */
  readonly rot: Float32Array;
  /** Extra offset of every bone from its resting place. */
  readonly off: Float32Array;
  private world: THREE.Matrix4[];
  private data: Float32Array;
  private tex: THREE.DataTexture;
  private bones: number;
  private parent: number[];
  private rest: THREE.Vector3[];
  private geo: THREE.InstancedBufferGeometry;
  private depth: THREE.MeshDepthMaterial;
  /** Light from a bright sky catching wet edges. */
  readonly glow = { value: new THREE.Color(0, 0, 0) };
  count = 0;
  /** Where each one being drawn stands, and its size: x y z size. */
  readonly spots: Float32Array;
  /** One for each cut of the shape, the finest first; only that one until the others are ready. */
  private levels: Level[] = [];
  private cuts: Cut[] | null = null;
  private caster: Level | null = null;
  private camera: THREE.Camera | null = null;
  /** How far any part of the resting body is from where it stands. */
  private girth = 1;
  /** Colours of the animal being posed: coat (w: how far its hair streams back), mane, patches (w: how much of it). */
  readonly tint = new Float32Array([1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0]);
  private coat: boolean;
  private row: number;
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere();

  private eye = new THREE.Vector3();
  /** The foremost point of the resting body. */
  readonly nose = new THREE.Vector3();
  constructor(
    defs: BoneDef[],
    base: THREE.BufferGeometry,
    private mat: THREE.MeshStandardMaterial,
    readonly max: number,
    shadow: boolean,
    time: { value: number } = { value: 0 },
    wind: { value: THREE.Vector3 } = { value: new THREE.Vector3() },
  ) {
    const at = base.attributes.position;
    for (let i = 0, z = -Infinity; i < at.count; i++)
      if (at.getZ(i) > z) {
        z = at.getZ(i);
        this.nose.fromBufferAttribute(at as THREE.BufferAttribute, i).setX(0);
      }
    this.bones = defs.length;
    const names = defs.map((d) => d.name);
    this.parent = defs.map((d) => (d.parent === null ? -1 : names.indexOf(d.parent)));
    this.rest = defs.map((d) => new THREE.Vector3(...d.at));
    this.rot = new Float32Array(this.bones * 3);
    this.off = new Float32Array(this.bones * 3);
    this.world = defs.map(() => new THREE.Matrix4());
    this.coat = !!base.attributes.aHair;
    this.spots = new Float32Array(max * 4);
    this.yaws = new Float32Array(max);
    this.row = this.bones * 12 + (this.coat ? 12 : 0);
    this.data = new Float32Array(this.row * max);
    this.tex = new THREE.DataTexture(this.data, this.row / 4, max, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    base.computeBoundingSphere();
    this.girth = (base.boundingSphere!.center.length() + base.boundingSphere!.radius) * 1.25;
    const g = this.share(base);
    this.geo = g.geo;
    const T = this.bones * 3;
    const coat = this.coat;
    const pony = !!base.userData.pony;
    const patch = (sh: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) => {
      sh.fragmentShader = steady(sh.fragmentShader);
      sh.uniforms.uBones = { value: this.tex };
      sh.uniforms.uGlow = this.glow;
      sparing(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow;').replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
          {
            float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            float above = 0.35 + 0.65 * clamp(inverseTransformDirection(normal, viewMatrix).y * 0.5 + 0.5, 0.0, 1.0);
            totalEmissiveRadiance += uGlow * (diffuseColor.rgb * 0.4 + edge * edge * edge) * above;
          }`,
      );
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + head)
        .replace('#include <beginnormal_vertex>', 'mat4 cm = crowdMatrix(); vec3 objectNormal = mat3(cm) * normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = (crowdMatrix() * vec4(position, 1.0)).xyz;');
      if (!coat) {
        // Short fur, close up: fine streaks along the body.
        const fur = mat.userData.fur as number | undefined;
        if (!fur) return;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vFur;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = position;')
          .replace('vec3 transformed = (crowdMatrix()', 'vFur = position;\nvec3 transformed = (crowdMatrix()');
        sh.fragmentShader = sh.fragmentShader.replace('uniform vec3 uGlow;', 'uniform vec3 uGlow;\nvarying vec3 vFur;\n' + noise).replace(
          'diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);',
          `diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
            {
              float near = 1.0 - smoothstep(4.0, 12.0, length(vViewPosition));
              if (near > 0.0) {
                float f = cNoise(vFur * vec3(210.0, 210.0, 46.0)) * 0.55 + cNoise(vFur * vec3(430.0, 430.0, 90.0)) * 0.45;
                float clump = cNoise(vFur * vec3(48.0, 48.0, 17.0));
                diffuseColor.rgb *= 1.0 + ((f - 0.5) * 1.3 + (clump - 0.5) * 0.45) * ${fur.toFixed(2)} * near;
              }
              ${
                mat.userData.mottled
                  ? `// Blotches of two sizes, thickest along the back, and still wet in places.
              float blot = cNoise(vFur * vec3(13.0, 13.0, 9.0) + 3.0) * 0.6 + cNoise(vFur * vec3(34.0, 34.0, 24.0)) * 0.4;
              diffuseColor.rgb *= mix(1.0, 0.36, smoothstep(0.53, 0.66, blot) * smoothstep(0.1, 0.32, vFur.y));
              diffuseColor.rgb *= mix(0.86, 1.1, cNoise(vFur * 5.0));`
                  : ''
              }
            }`,
        );
        // Eyes are always wet.
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (max(vColor.r, max(vColor.g, vColor.b)) < 0.0105) roughnessFactor = 0.06;
          ${mat.userData.mottled ? 'else roughnessFactor = mix(0.3, 0.62, cNoise(vFur * 6.0));' : ''}`,
        );
        return;
      }
      sh.uniforms.uTime = time;
      sh.uniforms.uWind = wind;
      sh.vertexShader = sh.vertexShader.replace(head, head + coatVertex.replace('TINT', String(T))).replace(
        'vec3 transformed = (crowdMatrix() * vec4(position, 1.0)).xyz;',
        `vec3 transformed = hang(crowdMatrix(), breathing(lidded(position)));
          vRest = aHair.x > 0.0 ? aRoot : position; vPart = vec2(aHair.z, aHair.x);
          vT0 = texelFetch(uBones, ivec2(${T}, ${ROW}), 0);
          vT1 = texelFetch(uBones, ivec2(${T + 1}, ${ROW}), 0);
          vT2 = texelFetch(uBones, ivec2(${T + 2}, ${ROW}), 0);`,
      );
      sh.fragmentShader = sh.fragmentShader
        .replace('uniform vec3 uGlow;', 'uniform vec3 uGlow;\n' + coatFragment)
        .replace('float cHair = 0.0;', pony ? 'float cHair = 0.0; float cTop = 0.0; vec3 cEye = vec3(0.0);' : 'float cHair = 0.0;')
        // Hair is lit by the side it grows from, whichever way the strand is turned.
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (vPart.y > 0.0) normal = normalize(vNormal + vec3(0.0, 1e-5, 0.0));
          else {
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            vec3 g = sign(det) * (dFdx(cHair) * r1 + dFdy(cHair) * r2);
            normal = normalize(abs(det) * normal - g * min(1.0, abs(det) * 0.7 / max(length(g), 1e-9)));
          }`,
        )
        .replace(
          'diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);',
          `diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
        {
          float near = 1.0 - smoothstep(5.0, 16.0, length(vViewPosition));
          float sheen = 0.0;
          if (vPart.y > 0.0) {
            // Strands: lighter and darker threads down the lock, parting towards the tip.
            float across = (vPart.x - floor(vPart.x + 0.5)) * 2.5;
            float id = dot(vRest, vec3(91.0, 57.0, 73.0));
            float thread = cNoise(vec3(across * 5.0 + id * 1.7, vPart.y * 1.3, id)) * 0.65 + cNoise(vec3(across * 13.0, vPart.y * 2.0, id + 5.0)) * 0.35;
            if (near > 0.0 && thread < (smoothstep(0.35, 1.0, vPart.y) * 0.5 + abs(across) * 0.22 - 0.06) * near) discard;
            diffuseColor.rgb *= 1.0 + (thread - 0.5) * 1.1 * near;
            sheen = thread * smoothstep(0.05, 0.25, vPart.y) * smoothstep(0.65, 0.3, vPart.y);
          }
          if (vPart.x > 1.5) {
            // Never quite black: warm where the light runs along it.
            diffuseColor.rgb *= vT1.rgb * (1.0 + 0.5 * sheen) + vec3(0.03, 0.017, 0.009) * sheen;
          } else {
            if (vPart.x > (vPart.y > 0.0 ? 0.5 : 0.02)) {
              float n = cNoise(vRest * vec3(2.2, 2.6, 2.4) + vT2.rgb * 9.0) + 0.12 * cNoise(vRest * 14.0);
              float p = smoothstep(-0.02, 0.02, n - 1.06 + vT2.w);
              vec3 coat = mix(vT0.rgb, vT2.rgb, p);
              if (vT2.w < 0.0) {
                // Dapples: pale rounds in a darker net, clearest on the quarters and flanks.
                vec3 g = vRest * vec3(13.0, 15.0, 14.0) + 0.5 * cNoise(vRest * 9.0);
                vec3 c0 = floor(g);
                float d = 9.0;
                for (int i = 0; i < 27; i++) {
                  vec3 o = c0 + vec3(i % 3, (i / 3) % 3, i / 9) - 1.0;
                  d = min(d, distance(g, o + 0.25 + 0.5 * vec3(cHash(o), cHash(o + 7.0), cHash(o + 13.0))));
                }
                float where = smoothstep(0.45, 0.8, vRest.y) * smoothstep(0.75, 0.2, vRest.z);
                float legs = smoothstep(0.75, 0.4, vRest.y);
                coat = mix(vT0.rgb, vT2.rgb, clamp(max(smoothstep(0.26, 0.7, d) * where, legs) * -vT2.w, 0.0, 1.0));
              }
              ${pony ? PONY_COAT : ''}
              diffuseColor.rgb *= coat;
            }
            if (near > 0.0) {
              float f = cNoise(vRest * vec3(150.0, 160.0, 38.0)) * 0.55 + cNoise(vRest * vec3(330.0, 320.0, 80.0)) * 0.45;
              float whorl = cNoise(vRest * vec3(21.0, 24.0, 13.0));
              diffuseColor.rgb *= 1.0 + ((f - 0.5) * 0.5 + (whorl - 0.5) * 0.3) * near;
              cHair = (f * 0.0011 + whorl * 0.0022) * near;
            }
            ${pony ? PONY_FACE : ''}
          }
        }`,
        );
      // A groomed coat shines a little along the top line.
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (vPart.x > 0.5) roughnessFactor = vPart.y > 0.0 ? 0.55 : 0.58;
        // Eyes are wet, and so are noses.
        float ink = max(vColor.r, max(vColor.g, vColor.b));
        if (vPart.y == 0.0 && ink < 0.027) roughnessFactor = ink < 0.0125 ? 0.07 : 0.34;
        ${pony ? 'if (vPart.x > 0.5 && vPart.y == 0.0) roughnessFactor = mix(roughnessFactor, 0.4, cTop);' : ''}`,
      );
      if (pony)
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          #if NUM_HEMI_LIGHTS > 0
          if (cEye.x > 0.0) {
            // The sky and the ground, as a wet thing shows them.
            vec3 look = normalize(vViewPosition);
            float up = inverseTransformDirection(reflect(-look, normal), viewMatrix).y;
            float bare = 0.05 + 0.95 * pow(1.0 - clamp(dot(look, normal), 0.0, 1.0), 5.0);
            totalEmissiveRadiance += (hemisphereLights[0].skyColor * smoothstep(0.0, 0.7, up) + hemisphereLights[0].groundColor * 0.2) * min(bare, 0.02) * cEye.x;
          }
          #endif`,
        );
    };
    mat.customProgramCacheKey = () =>
      coat ? 'crowd-hide' + T + (pony ? 'pony' : '') : 'crowd' + (mat.userData.fur ?? '') + (mat.userData.mottled ? 'mottled' : '');
    mat.onBeforeCompile = patch;
    const add = (l: Omit<Level, 'mesh'>, parent?: THREE.Mesh): Level => {
      const mesh = new THREE.Mesh(l.geo, mat);
      mesh.frustumCulled = false;
      mesh.receiveShadow = shadow;
      parent?.add(mesh);
      return { ...l, mesh };
    };
    this.levels.push(add(g));
    this.mesh = this.levels[0].mesh;
    this.depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    this.depth.customProgramCacheKey = () => (coat ? 'crowd-depth-coat' + T : 'crowd-depth');
    this.depth.onBeforeCompile = patch;
    if (shadow) {
      // Seen by lamps and the sun only: to everybody else there are none of it.
      const c = (this.caster = add(this.share(base), this.mesh));
      c.mesh.castShadow = true;
      c.mesh.customDepthMaterial = this.depth;
      c.mesh.onBeforeShadow = () => (c.geo.instanceCount = c.count);
      c.mesh.onAfterShadow = () => (c.geo.instanceCount = 0);
    }
    // Just before each picture is drawn, whoever moved the camera last.
    const place = this.mesh.updateMatrixWorld;
    this.mesh.updateMatrixWorld = (force) => {
      this.sort();
      place.call(this.mesh, force);
    };
    const copy = base.clone();
    void thin(copy, strips(copy)).then((cuts) => {
      if (!cuts) return;
      const use = (geo: THREE.BufferGeometry, c: Cut) => {
        geo.setIndex(copy.index);
        geo.setDrawRange(c.start, c.count);
      };
      this.cuts = cuts;
      use(this.geo, cuts[0]);
      for (const c of cuts.slice(1)) {
        const l = add(this.share(base), this.mesh);
        use(l.geo, c);
        this.levels.push(l);
      }
      if (this.caster) use(this.caster.geo, cuts[PLAIN]);
      if (this.shadeGeo) use(this.shadeGeo.geo, cuts[1]);
    });
  }
  /** The shape once more, with a list of its own of who is to be drawn with it. */
  private share(base: THREE.BufferGeometry): Omit<Level, 'mesh'> {
    const geo = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k] as THREE.BufferAttribute);
    geo.setIndex(base.index);
    geo.instanceCount = 0;
    const rows = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aRow', rows);
    return { geo, rows, count: 0 };
  }

  /** Do these fade away where they would fill the picture? Not those that carry somebody. */
  yields = false;
  /** Which of them is to be drawn whole all the same, as the one she is riding. */
  whole = -1;
  /** Where her shoulders are, for keeping what stands between her and the camera from hiding her, or null when the picture is not of her. */
  static subject: THREE.Vector3 | null = null;
  /** How much of one of them to leave out, from 0 to 0.4, to go with its number to the shader. */
  private part(i: number, eye: THREE.Vector3): number {
    if (!this.yields || i === this.whole) return 0;
    const { spots, nose } = this;
    const k = i * 4;
    const size = spots[k + 3];
    const dx = eye.x - spots[k];
    const dz = eye.z - spots[k + 2];
    // The body is a bar from tail to head, about two thirds as high as the nose, and a third as thick as it is long.
    const long = nose.z * 0.85 * size;
    const thick = nose.z * 0.33 * size;
    if (Math.hypot(dx, dz) > long + thick + 4) return 0;
    const sin = Math.sin(this.yaws[i]);
    const cos = Math.cos(this.yaws[i]);
    const middle = spots[k + 1] + nose.y * 0.68 * size;
    const from = (x: number, y: number, z: number) => {
      const on = Math.min(long, Math.max(-long, (x - spots[k]) * sin + (z - spots[k + 2]) * cos));
      return Math.hypot(x - spots[k] - sin * on, y - middle, z - spots[k + 2] - cos * on) - thick;
    };
    const ease = (a: number, b: number, t: number) => {
      const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    let lost = 0.94 * (1 - ease(0.5, 2.1, from(eye.x, eye.y, eye.z)));
    const her = Crowd.subject;
    if (her)
      for (let t = 0.15; t < 0.9; t += 0.15) {
        const gap = from(eye.x + (her.x - eye.x) * t, eye.y + (her.y - eye.y) * t, eye.z + (her.z - eye.z) * t);
        lost = Math.max(lost, 0.72 * (1 - ease(-0.1, 0.5, gap)));
      }
    return lost * 0.4;
  }

  /** Who is drawn with which cut: by how far off they are, and nobody who is out of sight. */
  private sort(): void {
    const { levels, cuts, caster, camera, spots } = this;
    for (const l of levels) l.count = 0;
    if (caster) caster.count = 0;
    if (camera && this.count) {
      if (!camera.parent) camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const eye = p.setFromMatrixPosition(camera.matrixWorld);
      for (let i = 0; i < this.count; i++) {
        const size = spots[i * 4 + 3];
        const { center } = this.ball;
        const far = center.fromArray(spots, i * 4).distanceTo(eye);
        this.ball.radius = this.girth * size;
        if (caster && far < NEAR) caster.rows.setX(caster.count++, i);
        if (!this.frustum.intersectsSphere(this.ball)) continue;
        const l = levels[cuts ? cuts.indexOf(pick(cuts, reach(camera, far - this.ball.radius) / size)) : 0];
        l.rows.setX(l.count++, i + this.part(i, eye));
      }
      if (this.fleece && this.yields) {
        const { who } = this.fleece;
        for (let k = 0; k < WOOLLY; k++) {
          const i = Math.floor(who[k] + 0.05);
          who[k] = i + (i < this.count ? this.part(i, eye) : 0);
        }
      }
    }
    levels.forEach((l, k) => {
      l.geo.instanceCount = l.count;
      if (k) l.mesh.visible = l.count > 0;
      if (l.count) l.rows.needsUpdate = true;
    });
    if (caster) {
      caster.mesh.visible = caster.count > 0;
      if (caster.count) caster.rows.needsUpdate = true;
    }
  }

  /**
   * The dark shape of a swimmer seen through the surface at `level`, fading with depth
   * until it is gone `fade` metres down. Drawn over the sea, which hides what is under it.
   */
  shade(level: { value: number }, fade: number): THREE.Mesh {
    const m = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // The darker of the two wins, so parts that overlap do not add up.
      blending: THREE.CustomBlending,
      blendEquation: THREE.MinEquation,
      toneMapped: false,
    });
    m.customProgramCacheKey = () => 'crowd-shade';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uBones = { value: this.tex };
      sh.uniforms.uLevel = level;
      sh.uniforms.uFade = { value: fade };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uLevel; varying float vDown;\n' + head)
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = (crowdMatrix() * vec4(position, 1.0)).xyz;
          vDown = uLevel - transformed.y;
          // Up to the surface along the line of sight, and a touch nearer than the waves.
          vec3 look = cameraPosition - transformed;
          transformed += look * clamp(vDown / max(look.y, 0.2), 0.0, 0.9);
          transformed += normalize(cameraPosition - transformed) * 0.45;`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFade; varying float vDown;')
        .replace(
          '#include <opaque_fragment>',
          `if (vDown < 0.0) discard;
          float gone = smoothstep(0.0, uFade, vDown);
          gl_FragColor = vec4(mix(vec3(0.010, 0.075, 0.100), vec3(1.0), gone * gone), 1.0);`,
        );
    };
    const all = (this.shadeGeo = this.share(this.geo));
    for (let i = 0; i < this.max; i++) all.rows.setX(i, i);
    const mesh = new THREE.Mesh(all.geo, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    this.shadeMat = m;
    return mesh;
  }
  private shadeMat: THREE.Material | null = null;
  private shadeGeo: Omit<Level, 'mesh'> | null = null;

  private fleece: {
    mesh: THREE.Mesh;
    geo: THREE.InstancedBufferGeometry;
    layers: number;
    who: Float32Array;
    reach: number;
    most: number;
  } | null = null;

  /**
   * Real wool on whoever is near: locks in thin shells over the pale parts of the coat,
   * up to `long` metres deep. `base` can be a coarser cut of the same animal. Only the nearest few wear it, and it thins out with distance.
   */
  wool(base: THREE.BufferGeometry, layers: number, long: number, wind: { value: THREE.Vector3 }): void {
    const geo = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k] as THREE.BufferAttribute);
    geo.setIndex(base.index);
    geo.instanceCount = 0;
    const who = new Float32Array(WOOLLY);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
    });
    mat.customProgramCacheKey = () => `crowd-wool${layers}`;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        uBones: { value: this.tex },
        uWho: { value: who },
        uWind: wind,
        uLong: { value: long },
        uGlow: this.glow,
      });
      sparing(sh);
      sh.vertexShader = sh.vertexShader.replace(LOST, LOST.replace('aRow', `uWho[gl_InstanceID / ${layers}]`));
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWho[${WOOLLY}];
          uniform vec3 uWind;
          uniform float uLong;
          varying vec3 vRest;
          varying float vShell;
          varying float vDeep;
          ${head.replaceAll(ROW, `int(uWho[gl_InstanceID / ${layers}] + 0.5)`)}`,
        )
        .replace('#include <beginnormal_vertex>', 'mat4 cm = crowdMatrix(); vec3 objectNormal = normalize(mat3(cm) * normal);')
        .replace(
          '#include <begin_vertex>',
          `vRest = position;
          vShell = float(gl_InstanceID % ${layers} + 1) / ${layers.toFixed(1)};
          vec3 skin = (cm * vec4(position, 1.0)).xyz;
          // Not on the legs, nor on the face however white it is.
          vDeep = uLong * smoothstep(0.12, 0.45, color.r) * smoothstep(0.5, 0.45, position.z - max(0.0, 0.76 - position.y) * 0.8) * (1.0 - smoothstep(9.0, 15.0, distance(skin, cameraPosition)));
          // It hangs by its own weight, more the further out it gets.
          vec3 out3 = normalize(objectNormal + (vec3(0.0, -0.75, 0.0) + uWind * 0.02) * vShell);
          vec3 transformed = skin + out3 * vDeep * vShell;`,
        );
      sh.fragmentShader = steady(sh.fragmentShader)
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uGlow;
          varying vec3 vRest;
          varying float vShell;
          varying float vDeep;
          ${noise}`,
        )
        .replace(
          'diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);',
          `diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
          {
            if (vDeep < 0.002) discard;
            // Locks: each has its own middle, and curls round it on the way out.
            vec3 w = vRest + 0.012 * (vec3(cNoise(vRest * 21.0), cNoise(vRest * 21.0 + 9.0), cNoise(vRest * 21.0 + 18.0)) - 0.5);
            float turn = vShell * 5.0;
            vec3 g = w * vec3(46.0, 36.0, 46.0) + 0.24 * vec3(sin(turn), 0.0, cos(turn));
            vec3 c = floor(g);
            float best = 9.0;
            float own = 0.0;
            for (int i = 0; i < 27; i++) {
              vec3 o = c + vec3(i % 3, (i / 3) % 3, i / 9) - 1.0;
              float h = cHash(o);
              float d = distance(g, o + 0.2 + 0.6 * vec3(h, fract(h * 57.3), fract(h * 113.7)));
              if (d < best) { best = d; own = fract(h * 317.1); }
            }
            float px = length(fwidth(vRest)) * 220.0;
            float fibre = mix(cNoise(vRest * 230.0 + vShell * 2.0), 0.5, clamp(px - 0.6, 0.0, 1.0));
            float tall = 0.62 + 0.38 * own;
            float keep = 0.86 - best - 0.52 * pow(vShell / tall, 1.6) + (fibre - 0.5) * 0.75;
            if (vShell > tall || keep < 0.0) discard;
            // Grey and greasy at the root, bleached by the weather at the tip.
            diffuseColor.rgb *= mix(vec3(0.42, 0.37, 0.31), vec3(1.16, 1.13, 1.06), smoothstep(0.05, 0.95, vShell)) * (0.86 + 0.24 * own) * (0.86 + 0.28 * fibre);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            totalEmissiveRadiance += uGlow * (diffuseColor.rgb * 0.4 + edge * edge * edge * vShell);
          }`,
        );
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = this.mesh.receiveShadow;
    this.mesh.add(mesh);
    this.fleece = { mesh, geo, layers, who, reach: 16, most: WOOLLY };
  }

  /**
   * A coat of fur on whoever is near, in thin shells. `long` says how many metres deep it is
   * at each point of the resting body; `strand` is how far apart the hairs are, and `reach` how
   * far off it has thinned to nothing. `from` can be a coarser cut of the same animal.
   */
  pelt(
    layers: number,
    strand: number,
    reach: number,
    long: (x: number, y: number, z: number) => number,
    from = this.geo as THREE.BufferGeometry,
  ): void {
    const geo = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(from.attributes)) geo.setAttribute(k, from.attributes[k] as THREE.BufferAttribute);
    const { position: at, color, aHair } = from.attributes;
    const deep = new Float32Array(at.count);
    for (let i = 0; i < at.count; i++) {
      // None on hooves, noses and eyes, which are nearly black, nor on hair that already hangs.
      const bare = Math.max(color.getX(i), color.getY(i)) < 0.022 || (aHair && (aHair.getX(i) > 0 || aHair.getY(i) > 1.5));
      deep[i] = bare ? 0 : long(at.getX(i), at.getY(i), at.getZ(i));
    }
    geo.setAttribute('aDeep', new THREE.BufferAttribute(deep, 1));
    const all = from.index!.array;
    const kept: number[] = [];
    for (let i = 0; i < all.length; i += 3)
      if (deep[all[i]] > 0 || deep[all[i + 1]] > 0 || deep[all[i + 2]] > 0) kept.push(all[i], all[i + 1], all[i + 2]);
    geo.setIndex(kept);
    geo.instanceCount = 0;
    const who = new Float32Array(WOOLLY);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
    });
    mat.customProgramCacheKey = () => `crowd-pelt${layers}/${strand}/${reach}/${this.bones}${this.coat}`;
    mat.onBeforeCompile = (sh, renderer) => {
      this.mat.onBeforeCompile(sh, renderer);
      sh.uniforms.uWho = { value: who };
      sh.vertexShader = sh.vertexShader
        .replaceAll(ROW, `int(uWho[gl_InstanceID / ${layers}] + 0.5)`)
        .replace(LOST, LOST.replace('aRow', `uWho[gl_InstanceID / ${layers}]`))
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uWho[${WOOLLY}];\nattribute float aDeep;\nvarying vec3 vPelt;\nvarying vec2 vStrand;`,
        )
        .replace(
          '#include <project_vertex>',
          `vPelt = position;
          float shell = float(gl_InstanceID % ${layers} + 1) / ${layers.toFixed(1)};
          float deep = aDeep * (1.0 - smoothstep(${(reach * 0.6).toFixed(1)}, ${reach.toFixed(1)}, distance(transformed, cameraPosition)));
          vStrand = vec2(shell, deep);
          // Combed towards the tail and the ground, more so at the tips.
          vec3 comb = mat3(cm) * vec3(0.0, -0.45, -1.0);
          transformed += normalize(normalize(objectNormal) * (1.1 - 0.5 * shell) + comb * (0.25 + 0.7 * shell)) * deep * shell * length(cm[0].xyz);
          #include <project_vertex>`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPelt;\nvarying vec2 vStrand;')
        .replace(
          '#include <alphatest_fragment>',
          `{
          if (vStrand.y < 0.0006) discard;
          vec3 g = vPelt / ${strand.toFixed(5)};
          vec3 c = floor(g);
          vec3 f = g - c;
          float best = 9.0;
          float own = 0.0;
          for (int i = 0; i < 8; i++) {
            vec3 o = vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2)) * sign(f - 0.5);
            float h = cHash(c + o);
            vec3 j = o + 0.5 + (vec3(h, fract(h * 57.3), fract(h * 113.7)) - 0.5) * 0.6 - f;
            float d = dot(j, j);
            if (d < best) { best = d; own = fract(h * 317.1); }
          }
          float fine = clamp(1.4 - length(fwidth(vPelt)) / ${strand.toFixed(5)} * 0.8, 0.0, 1.0);
          float tall = mix(0.5, 1.0, own);
          float thick = mix(0.75, 0.18, vStrand.x / tall) + 0.32 - sqrt(best) * 0.95;
          if (vStrand.x > tall || mix(0.8 - vStrand.x - 0.2 * own, thick, fine) < 0.0) discard;
          diffuseColor.rgb *= mix(0.55, 1.16, smoothstep(0.0, 0.9, vStrand.x)) * mix(1.0, 0.8 + 0.4 * own, fine);
        }
        #include <alphatest_fragment>`,
        );
      if (!sh.fragmentShader.includes('float cHash'))
        sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vPelt;', noise + 'varying vec3 vPelt;');
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = this.mesh.receiveShadow;
    this.mesh.add(mesh);
    this.fleece = { mesh, geo, layers, who, reach, most: 4 };
  }

  /** Works out who is near enough for the wool to show. */
  private shear(): void {
    const { who, geo, layers, mesh, reach, most } = this.fleece!;
    let n = 0;
    far.fill(reach * reach);
    const rest = this.rest[0].y;
    for (let i = 0; i < this.count; i++) {
      const o = i * this.row;
      const d = this.data;
      const x = d[o + 1] * rest + d[o + 3] - this.eye.x;
      const y = d[o + 5] * rest + d[o + 7] - this.eye.y;
      const z = d[o + 9] * rest + d[o + 11] - this.eye.z;
      const away = x * x + y * y + z * z;
      if (away >= far[most - 1]) continue;
      let k = most - 1;
      for (; k > 0 && far[k - 1] > away; k--) {
        far[k] = far[k - 1];
        who[k] = who[k - 1];
      }
      far[k] = away;
      who[k] = i;
      n = Math.min(most, n + 1);
    }
    geo.instanceCount = n * layers;
    mesh.visible = n > 0;
  }

  /** Where a point of the resting body is now, in the world, on the last animal added. */
  point(bone: number, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const r = this.rest[bone];
    return out.set(x - r.x, y - r.y, z - r.z).applyMatrix4(this.world[bone]);
  }
  /** Which way each one drawn is facing. */
  readonly yaws: Float32Array;
  /** Is it worth drawing? Near animals always are, for their shadows. */
  seen(camera: THREE.Camera, at: THREE.Vector3, r: number): boolean {
    this.ball.center.copy(at);
    this.ball.radius = r;
    return at.distanceToSquared(camera.position) < NEAR * NEAR || this.frustum.intersectsSphere(this.ball);
  }
  begin(camera: THREE.Camera) {
    this.eye = camera.position;
    this.camera = camera;
    this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.count = 0;
  }
  /** Add the animal described by `rot` and `off`, standing at `at`. */
  add(at: THREE.Vector3, yaw: number, pitch: number, roll: number, size: number) {
    if (this.count >= this.max) return;
    const n = this.count * 4;
    this.spots[n] = at.x;
    this.spots[n + 1] = at.y;
    this.spots[n + 2] = at.z;
    this.spots[n + 3] = size;
    this.yaws[this.count] = yaw;
    if (this.count === 0) (this.mesh.userData.at ??= new THREE.Vector3()).copy(at);
    const { rot, off, world, rest, parent, data } = this;
    const row = this.row;
    let o = this.count * row;
    for (let b = 0; b < this.bones; b++) {
      const k = b * 3;
      e.set(rot[k], rot[k + 1], rot[k + 2], 'YXZ');
      q.setFromEuler(e);
      p.copy(rest[b]);
      if (parent[b] >= 0) p.sub(rest[parent[b]]);
      p.x += off[k];
      p.y += off[k + 1];
      p.z += off[k + 2];
      m.compose(p, q, s.setScalar(1));
      if (parent[b] >= 0) world[b].multiplyMatrices(world[parent[b]], m);
      else {
        e.set(-pitch, yaw, -roll, 'YXZ');
        world[b].compose(at, q.setFromEuler(e), s.setScalar(size)).multiply(m);
      }
    }
    for (let b = 0; b < this.bones; b++) {
      // Bones rest unrotated, so undoing the rest pose is only a shift.
      const w = world[b].elements;
      const r = rest[b];
      const tx = w[12] - (w[0] * r.x + w[4] * r.y + w[8] * r.z);
      const ty = w[13] - (w[1] * r.x + w[5] * r.y + w[9] * r.z);
      const tz = w[14] - (w[2] * r.x + w[6] * r.y + w[10] * r.z);
      data[o++] = w[0];
      data[o++] = w[4];
      data[o++] = w[8];
      data[o++] = tx;
      data[o++] = w[1];
      data[o++] = w[5];
      data[o++] = w[9];
      data[o++] = ty;
      data[o++] = w[2];
      data[o++] = w[6];
      data[o++] = w[10];
      data[o++] = tz;
    }
    if (this.coat) data.set(this.tint, o);
    this.count++;
  }
  end() {
    if (this.shadeGeo) this.shadeGeo.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) this.tex.needsUpdate = true;
    if (this.fleece) this.shear();
  }
  dispose() {
    this.shadeMat?.dispose();
    if (this.fleece) {
      this.fleece.geo.dispose();
      (this.fleece.mesh.material as THREE.Material).dispose();
    }
    for (const l of this.levels) l.geo.dispose();
    this.caster?.geo.dispose();
    this.shadeGeo?.geo.dispose();
    this.mat.dispose();
    this.depth.dispose();
    this.tex.dispose();
  }
}
