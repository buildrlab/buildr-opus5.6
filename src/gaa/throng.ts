/**
 * A throng: people who came to watch, without bones, so that a few hundred of them cost one draw call,
 * and their flags another. They jump for a score, put their hands on their heads for a miss, wave as she
 * goes by, and wear her colours.
 */
import * as THREE from 'three';
import { CLOTH, CLOTH_FACE } from '../core/cloth';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { damp } from '../core/math';
import type { Ctx } from '../core/types';
import { COUNTIES, PRIZES, worn } from '../game/colours';

/** Which piece of a person a corner belongs to; the shader dyes and shapes by it. */
const [COAT, SKIN, HAIR, LEGS, SCARF, LONG, CAP, SHOE] = [0, 1, 2, 3, 4, 5, 6, 7];

/** One ring of a limb or a body: how high, how wide, how deep, and how far over it sits. */
type Ring = [y: number, rx: number, rz: number, x?: number, z?: number];

/** A smooth skin over rings from top to bottom, with both ends closed. */
function loft(rings: Ring[], round: number): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  const row = round + 1;
  const first = rings[0];
  const last = rings[rings.length - 1];
  const all: Ring[] = [[first[0], 1e-4, 1e-4, first[3], first[4]], ...rings, [last[0], 1e-4, 1e-4, last[3], last[4]]];
  all.forEach(([y, rx, rz, x = 0, z = 0], j) => {
    for (let i = 0; i <= round; i++) {
      const a = (i / round) * Math.PI * 2;
      at.push(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz);
      if (j && i) {
        const n = j * row + i;
        index.push(n - row - 1, n - 1, n - row, n - row, n - 1, n);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // The seam down the back is one line, not two.
  const n = g.attributes.normal;
  for (let j = 0; j < all.length; j++) {
    const [p, q] = [j * row, j * row + round];
    const [x, y, z] = [n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)];
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(p, x / l, y / l, z / l);
    n.setXYZ(q, x / l, y / l, z / l);
  }
  return g;
}

function person(fine: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (o: THREE.BufferGeometry, part: number, arm = 0) => {
    const n = o.attributes.position.count;
    o.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? arm : part)), 2));
    parts.push(o);
  };
  const thin = <T>(rings: T[]): T[] => (fine ? rings : rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1));
  const r = fine ? 12 : 6;
  const limb = fine ? 8 : 5;
  for (const s of [1, -1]) {
    // One foot a little in front of the other, as people stand.
    const f = s * 0.025;
    add(loft(thin<Ring>([[0.96, 0.085, 0.08, 0.075 * s, 0], [0.82, 0.09, 0.094, 0.09 * s, f * 0.3], [0.66, 0.078, 0.085, 0.097 * s, f * 0.6], [0.52, 0.066, 0.072, 0.1 * s, 0.012 + f], [0.44, 0.064, 0.068, 0.1 * s, 0.008 + f], [0.3, 0.064, 0.072, 0.102 * s, f - 0.008], [0.14, 0.058, 0.062, 0.104 * s, f - 0.01], [0.06, 0.066, 0.076, 0.105 * s, f]]), limb), LEGS);
    add(loft(thin<Ring>([[0.105, 0.04, 0.055, 0.108 * s, f], [0.075, 0.047, 0.105, 0.112 * s, 0.035 + f], [0.03, 0.053, 0.135, 0.114 * s, 0.045 + f], [0, 0.05, 0.13, 0.114 * s, 0.045 + f]]), limb), SHOE);
    // Hanging from the shoulder and a little bent, for the shader to throw up in the air.
    add(loft(thin<Ring>([[1.435, 0.03, 0.04, 0.165 * s, -0.005], [1.4, 0.062, 0.07, 0.19 * s, -0.005], [1.3, 0.06, 0.066, 0.215 * s, -0.012], [1.18, 0.053, 0.058, 0.232 * s, -0.014], [1.1, 0.05, 0.056, 0.24 * s, -0.004], [1, 0.046, 0.05, 0.246 * s, 0.03], [0.88, 0.041, 0.044, 0.246 * s, 0.072]]), limb), COAT, s);
    add(loft(thin<Ring>([[0.885, 0.026, 0.03, 0.246 * s, 0.072], [0.845, 0.026, 0.038, 0.246 * s, 0.086], [0.8, 0.023, 0.04, 0.242 * s, 0.1], [0.755, 0.015, 0.026, 0.236 * s, 0.108]]), limb), SKIN, s);
  }
  // The coat: shoulders, chest, waist, and a hem that stands out from the legs.
  add(loft(thin<Ring>([[1.475, 0.066, 0.07, 0, -0.01], [1.445, 0.13, 0.088, 0, -0.012], [1.395, 0.182, 0.108, 0, -0.008], [1.3, 0.19, 0.124, 0, 0.002], [1.18, 0.178, 0.124, 0, 0.006], [1.08, 0.168, 0.118], [0.98, 0.178, 0.128], [0.88, 0.19, 0.14], [0.8, 0.196, 0.146]]), r), COAT);
  add(loft([[1.53, 0.052, 0.056, 0, 0], [1.42, 0.058, 0.062, 0, -0.008]], limb), SKIN);
  // The head: crown, brow, cheeks, jaw and chin, with a nose on it.
  add(loft(thin<Ring>([[1.752, 0.03, 0.035, 0, -0.005], [1.735, 0.062, 0.074, 0, -0.004], [1.69, 0.082, 0.098, 0, 0], [1.635, 0.086, 0.104, 0, 0.002], [1.59, 0.083, 0.1, 0, 0.005], [1.55, 0.075, 0.09, 0, 0.012], [1.515, 0.058, 0.07, 0, 0.024], [1.492, 0.032, 0.036, 0, 0.044]]), fine ? 14 : 8), SKIN);
  if (fine) {
    add(new THREE.ConeGeometry(0.017, 0.052, 5, 1).rotateX(-0.42).translate(0, 1.598, 0.108).deleteAttribute('uv'), SKIN);
    for (const s of [1, -1]) add(new THREE.SphereGeometry(0.021, 6, 4).scale(0.42, 1.2, 0.8).translate(0.086 * s, 1.602, -0.004).deleteAttribute('uv'), SKIN);
  }
  // Hair to the collar on everybody; the shader lets some of it down, and puts a cap or a woolly hat on others.
  add(loft(thin<Ring>([[1.776, 0.03, 0.034, 0, -0.012], [1.76, 0.068, 0.08, 0, -0.014], [1.715, 0.09, 0.106, 0, -0.014], [1.665, 0.096, 0.105, 0, -0.022], [1.62, 0.094, 0.082, 0, -0.045], [1.57, 0.085, 0.062, 0, -0.056], [1.53, 0.066, 0.04, 0, -0.062]]), r), HAIR);
  add(loft(thin<Ring>([[1.69, 0.092, 0.07, 0, -0.045], [1.6, 0.102, 0.068, 0, -0.056], [1.5, 0.108, 0.056, 0, -0.078], [1.4, 0.108, 0.044, 0, -0.1], [1.3, 0.085, 0.03, 0, -0.112], [1.24, 0.04, 0.016, 0, -0.114]]), limb), LONG);
  add(loft(thin<Ring>([[1.808, 0.03, 0.03, 0, -0.01], [1.792, 0.075, 0.085, 0, -0.008], [1.745, 0.1, 0.116, 0, 0], [1.7, 0.103, 0.12, 0, 0.002], [1.678, 0.102, 0.118, 0, 0.004]]), r), CAP);
  add(loft([[1.505, 0.078, 0.084, 0, 0], [1.475, 0.096, 0.1, 0, 0.002], [1.435, 0.1, 0.106, 0, 0.004], [1.41, 0.084, 0.09, 0, 0.004]], limb), SCARF);
  add(new THREE.BoxGeometry(0.07, 0.36, 0.02, 1, 3, 1).rotateX(0.06).translate(0.045, 1.25, 0.132).deleteAttribute('uv'), SCARF);
  const flat = parts.map((g) => {
    const o = g.toNonIndexed();
    g.dispose();
    return o;
  });
  const g = mergeGeometries(flat)!;
  for (const p of flat) p.dispose();
  return g;
}

/** Even, repeatable scatter. */
export const pick = (i: number, k: number) => {
  const s = Math.sin(i * 91.7 + k * 47.3) * 24634.63;
  return s - Math.floor(s);
};
const COATS = [0x31465c, 0x5a4634, 0x3c4a35, 0x6b2f2c, 0x2b2d33, 0x7b6a4a, 0x4b3f5e, 0x8a8577, 0x24505a, 0x94552a];
const HAIRS = [0x2a1a12, 0x4c2c18, 0x8a4a1f, 0xb9b1a6, 0x15110f, 0xc79a55, 0x6f6a64];
const SKINS = [0xeebf9f, 0xe0a583, 0xd2946f, 0x9a6244, 0xf3cbb0, 0x6d432e];

export interface Seat { at: THREE.Vector3; yaw: number }

export class Throng {
  readonly object = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private crowd: THREE.InstancedMesh;
  private flags: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private home = { main: { value: new THREE.Color() }, trim: { value: new THREE.Color() } };
  private u = { uTime: { value: 0 }, uUp: { value: 0 }, uWoe: { value: 0 }, uBy: { value: new THREE.Vector3(1e6, 0, 0) } };

  private keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);

  constructor(ctx: Ctx, seats: Seat[]) {
    const fine = ctx.quality === 'high';
    const n = seats.length;
    const g = this.keep(person(fine));
    const mat = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.82 }));
    const dye = (name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      g.setAttribute(name, a);
      return a;
    };
    const [coat, hair, skin] = [dye('aCoat'), dye('aHairC'), dye('aSkinC')];
    const own = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    g.setAttribute('aOwn', own);
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, { uHome: this.home.main, uTrim: this.home.trim });
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec2 aPart; attribute vec3 aCoat, aHairC, aSkinC; attribute vec2 aOwn;
          uniform float uTime, uUp, uWoe; uniform vec3 uBy;
          varying vec3 vP, vCoat, vHair, vSkin; varying vec4 vWho; varying float vGlad;
          mat2 turned(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
          // How somebody holds themselves: about the elbow, the shoulder, the waist and the neck, in radians.
          float elbow, lift, arm, twist, look, stoop, hip;
          vec3 posed(vec3 v, vec3 at, float side, float point) {
            if (side != 0.0) {
              vec3 o = vec3(0.24 * side, 1.12, -0.005) * point;
              v.zy = o.zy + turned(-elbow * (1.0 - smoothstep(1.05, 1.17, at.y))) * (v.zy - o.zy);
              o = vec3(0.185 * side, 1.39, 0.0) * point;
              v.zy = o.zy + turned(-lift) * (v.zy - o.zy);
              v.xy = o.xy + turned(-arm) * (v.xy - o.xy);
            }
            // The weight on one hip, the other knee a little bent, and the shoulders the other way to balance.
            float high = side != 0.0 ? 1.0 : smoothstep(0.98, 1.4, at.y);
            v.x += point * hip * (smoothstep(0.0, 0.95, at.y) - 1.25 * high);
            v.z += point * 0.06 * smoothstep(0.02, 0.05, -at.x * sign(hip)) * smoothstep(0.08, 0.5, at.y) * (1.0 - smoothstep(0.55, 0.9, at.y)) * (side != 0.0 ? 0.0 : 1.0);
            v.zy = vec2(0.0, 0.95) * point + turned(-stoop * high) * (v.zy - vec2(0.0, 0.95) * point);
            float a = twist * (side != 0.0 ? 1.0 : smoothstep(0.88, 1.36, at.y));
            if (side == 0.0) a += look * smoothstep(1.47, 1.56, at.y);
            v.xz = turned(-a) * v.xz;
            return v;
          }`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          // Nobody is quite as quick on their feet as the next one.
          float near = 1.0 - smoothstep(7.0, 24.0, distance(instanceMatrix[3].xz, uBy.xz));
          float up = smoothstep(aOwn.x * 0.55, aOwn.x * 0.55 + 0.4, max(uUp, near));
          float t = uTime * (5.4 + 1.8 * aOwn.y) + aOwn.x * 40.0;
          // Right up or not at all: nobody stands with them straight out.
          float hands = smoothstep(0.38, 0.72, up);
          // Some throw up both, some the one, and some clap.
          float way = fract(aOwn.x * 9.17), claps = step(0.58, way) * hands;
          float raise = hands * (way < 0.24 ? 1.0 : way < 0.58 ? step(0.0, aPart.y * (aOwn.y - 0.5)) * 1.08 : 0.0);
          // One in nine has a flag to mind, in the one hand.
          float bears = float(gl_InstanceID % 9 == 4);
          float holds = bears * step(0.0, aPart.y);
          raise *= 1.0 - bears; claps *= 1.0 - bears;
          float grief = uWoe * (1.0 - up) * step(0.45, aOwn.y) * (1.0 - bears);
          // At rest: some with their hands hanging, some with an elbow out, some with their arms half folded.
          float ease = fract(aOwn.y * 5.71) * (1.0 - hands) * (1.0 - grief);
          float beat = sin(uTime * (15.0 + 5.0 * aOwn.y) + aOwn.x * 40.0);
          arm = aPart.y * (0.1 + 0.05 * sin(t * 0.17) + raise * (2.45 + 0.28 * sin(t * 1.3)) + grief * 2.2) * (1.0 - holds);
          elbow = 0.12 + 1.25 * claps + raise * (0.3 + 0.25 * sin(t * 1.3 + 1.0)) + 1.1 * holds + grief * 0.7 + step(0.62, ease) * 1.45 * step(0.0, 1.0 - raise);
          lift = claps * (0.55 + 0.1 * aOwn.y) + 0.6 * holds + step(0.62, ease) * 0.12;
          // They turn to watch her go by.
          vec3 to = transpose(mat3(instanceMatrix)) * (uBy - instanceMatrix[3].xyz);
          float away = length(to.xz);
          float eyes = clamp(atan(to.x, to.z), -1.5, 1.5) * (1.0 - smoothstep(30.0, 55.0, away)) * step(-0.35 * away, to.z);
          float idle = 0.45 * sin(uTime * 0.23 + aOwn.x * 50.0) * sin(uTime * 0.11 + aOwn.y * 30.0);
          twist = (eyes * 0.38 + 0.3 * (fract(aOwn.x * 3.31) - 0.5) + 0.05 * sin(t * 0.21)) * (1.0 - bears);
          look = eyes * 0.55 + idle * (1.0 - min(1.0, abs(eyes) * 2.0));
          stoop = 0.03 + 0.1 * fract(aOwn.x * 11.3) * (1.0 - up) + 0.2 * grief + 0.07 * claps;
          hip = (fract(aOwn.y * 7.7) > 0.5 ? 1.0 : -1.0) * (0.025 + 0.04 * fract(aOwn.x * 17.1)) * (1.0 - 0.6 * up);
          if (bears > 0.5) { hip *= 0.2; stoop = 0.0; }
          objectNormal = posed(objectNormal, position, aPart.y, 0.0);`,
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = position;
          // Everybody is cut from the one cloth, so a few things are let out, taken in or left off.
          vec3 head = vec3(0.0, 1.62, -0.02);
          float hat = step(0.72, aOwn.y), let = step(0.5, fract(aOwn.x * 7.31)), old = fract(aOwn.y * 13.7);
          if (aPart.x > 4.5 && aPart.x < 5.5 && let < 0.5) transformed.xyz = head + vec3(0.0, transformed.y - position.y, 0.0);
          if (aPart.x > 5.5 && aPart.x < 6.5 && hat < 0.5) transformed.xyz = head + vec3(0.0, transformed.y - position.y, 0.0);
          // Not everybody has a scarf, whatever about a jersey.
          if (aPart.x > 3.5 && aPart.x < 4.5 && fract(aOwn.x * 5.13) < 0.55) transformed = vec3(0.0, transformed.y - position.y + 1.4, 0.0);
          // Long coats and short jackets.
          if (aPart.x < 0.5 && aPart.y == 0.0) {
            float hem = 1.0 - smoothstep(0.8, 1.08, position.y);
            float drop = aOwn.x < 0.42 ? -0.05 : let > 0.5 && old > 0.35 ? 0.34 : old > 0.8 ? 0.2 : -0.04 + 0.05 * old;
            transformed.y -= hem * drop;
            transformed.xz *= 1.0 + hem * max(0.0, drop) * 0.35;
            // Some eat well.
            transformed.z += 0.05 * step(0.7, fract(aOwn.x * 3.77)) * smoothstep(0.82, 1.04, position.y) * (1.0 - smoothstep(1.04, 1.3, position.y)) * max(0.0, normal.z);
          }
          // Hands that meet when they clap, or on top of the head for a miss, or across the chest.
          if (aPart.y != 0.0) {
            float hand = 1.0 - smoothstep(0.78, 1.2, position.y);
            transformed.x -= aPart.y * hand * (claps * (0.15 + 0.07 * beat) + step(0.62, ease) * 0.2 * (1.0 - claps));
          }
          transformed = posed(transformed, position, aPart.y, 1.0);
          if (aPart.y != 0.0) transformed.x = mix(transformed.x, transformed.x * 0.55, grief * smoothstep(1.4, 1.7, transformed.y));
          // Up on their toes for it, or clean off the ground.
          if (bears < 0.5) {
            transformed.y += up * abs(sin(t)) * (0.04 + 0.22 * aOwn.y * step(way, 0.58));
            transformed.x += 0.02 * sin(t * 0.21) * transformed.y;
          }
          vP = position; vCoat = aCoat; vHair = aHairC; vSkin = aSkinC; vWho = vec4(aPart, aOwn); vGlad = up;`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vP, vCoat, vHair, vSkin; varying vec4 vWho; varying float vGlad; uniform vec3 uHome, uTrim; float fold;
          float blot(vec2 p, vec2 at, vec2 r) { vec2 d = (p - at) / r; return 1.0 - smoothstep(0.6, 1.15, dot(d, d)); }`)
        .replace('#include <color_fragment>', `
          int part = int(vWho.x + 0.5);
          vec2 own = vWho.zw;
          bool sleeve = abs(vWho.y) > 0.01;
          vec3 mark = own.y > 0.5 ? uHome : uTrim;
          float old = fract(own.y * 13.7);
          vec3 c;
          float ax = abs(vP.x);
          if (part == 0) {
            bool jersey = own.x < 0.42;
            c = vCoat;
            if (jersey) {
              c = uHome * 0.86;
              if (!sleeve && vP.y > 1.17 && vP.y < 1.27) c = uTrim;
              if (sleeve && vP.y < 0.925) c = uTrim;
              if (vP.y > 1.43) c = uTrim;
            } else {
              // A zip or buttons, a collar, a pocket and a hem.
              if (!sleeve && vP.z > 0.0) {
                c *= 1.0 - 0.45 * (1.0 - smoothstep(0.004, 0.009, ax));
                c *= 1.0 - 0.35 * (1.0 - smoothstep(0.002, 0.006, abs(vP.y - 0.97 - 0.5 * (ax - 0.1)))) * step(0.075, ax) * step(ax, 0.135);
              }
              if (vP.y > 1.42) c *= 0.7;
              if (sleeve && vP.y < 0.92) c *= 0.72;
              // Wool, wax or tweed.
              if (old > 0.6) c *= 0.86 + 0.28 * step(0.5, fract((vP.x + vP.y) * 34.0)) * step(0.5, fract((vP.y - vP.x) * 34.0));
            }
            // Folds, where the cloth hangs and where it is pulled in.
            fold = sin(vP.y * 37.0 + ax * 34.0 + own.x * 60.0 + 1.5 * sin(vP.x * 19.0 + own.y * 30.0)) * (0.35 + 0.65 * smoothstep(-0.3, 0.8, sin(vP.y * 11.0 - vP.x * 14.0 + own.y * 40.0)));
            if (sleeve) fold = sin(vP.y * 58.0 + vP.z * 40.0 + own.x * 50.0) * (0.25 + 0.75 * (1.0 - smoothstep(0.05, 0.14, abs(vP.y - 1.12))));
            c *= 0.9 + 0.1 * fold;
            if (!sleeve) c *= 1.0 - 0.28 * smoothstep(0.13, 0.19, ax) * (1.0 - smoothstep(1.3, 1.4, vP.y));
          } else if (part == 1) {
            c = vSkin;
            if (!sleeve && vP.y > 1.48) {
              vec2 f = vec2(ax, vP.y);
              float front = step(0.02, vP.z);
              c = mix(c, c * vec3(1.12, 0.72, 0.66), 0.32 * blot(f, vec2(0.05, 1.586), vec2(0.026, 0.02)) * front);
              float eye = blot(f, vec2(0.033, 1.627), vec2(0.0155, 0.0085)) * front;
              c = mix(c, c * 0.72, 0.8 * blot(f, vec2(0.033, 1.634), vec2(0.026, 0.018)) * front);
              c = mix(c, vec3(0.52, 0.49, 0.46), eye);
              c = mix(c, vec3(0.07, 0.06, 0.06), blot(f, vec2(0.032, 1.627), vec2(0.0075, 0.0085)) * front);
              c = mix(c, vHair * 0.6, 0.85 * blot(f, vec2(0.036, 1.652 + 0.1 * (ax - 0.036)), vec2(0.024, 0.0055)) * front);
              // Most are smiling, and they shout when it goes over.
              vec2 lip = vec2(vP.x, vP.y - (0.35 + old) * 6.0 * ax * ax);
              c = mix(c, vec3(0.45, 0.13, 0.11) * (0.5 + vSkin), 0.75 * blot(lip, vec2(0.0, 1.545), vec2(0.029, 0.006 + 0.01 * vGlad)) * front);
              c = mix(c, vec3(0.1, 0.02, 0.02), blot(lip, vec2(0.0, 1.545), vec2(0.022, 0.0125)) * smoothstep(0.3, 0.8, vGlad) * front);
              // A beard on some of those with their hair short.
              if (fract(own.x * 7.31) < 0.5 && old > 0.62) {
                float chin = (1.0 - smoothstep(1.545, 1.585, vP.y + 0.35 * (0.09 - ax))) * step(0.0, vP.z);
                c = mix(c, vHair * 0.85, chin * 0.85 * (1.0 - blot(vP.xy, vec2(0.0, 1.546), vec2(0.026, 0.008))));
              }
              c *= 0.72 + 0.28 * smoothstep(1.48, 1.53, vP.y);
            } else if (!sleeve) c *= 0.6;
          } else if (part == 2 || part == 5) {
            c = vHair * (0.78 + 0.34 * sin(vP.x * 210.0 + vP.y * 26.0 + own.x * 9.0) * 0.5 + 0.12);
            if (part == 5) c *= 0.7 + 0.3 * smoothstep(1.25, 1.6, vP.y);
          } else if (part == 6) {
            c = own.y > 0.86 ? vCoat * 0.55 : mix(uTrim, uHome, step(0.5, fract(vP.y * 19.0)));
            c *= 0.9 + 0.1 * sin(atan(vP.x, vP.z) * 40.0);
          } else if (part == 3) {
            // Jeans, or whatever else was clean.
            c = own.x > 0.5 ? vec3(0.05, 0.085, 0.16) * (0.7 + old) : vCoat * 0.3 + 0.015;
            fold = 0.6 * sin(vP.y * 60.0 + vP.x * 40.0) * (1.0 - smoothstep(0.1, 0.24, abs(vP.y - 0.5)));
            c *= 1.0 + 0.045 * sin(vP.y * 60.0 + vP.x * 40.0) * (1.0 - smoothstep(0.1, 0.24, abs(vP.y - 0.5)));
          } else if (part == 7) {
            c = own.y > 0.6 ? vec3(0.035, 0.05, 0.03) : vec3(0.05, 0.032, 0.022);
            if (vP.y < 0.016) c = own.x > 0.7 ? vec3(0.5) : vec3(0.02);
          } else {
            c = mix(uHome, uTrim, step(0.5, fract(vP.y * 11.0)));
            fold = sin(vP.y * 90.0 + vP.x * 60.0) * 0.5;
          }
          // Darker towards the ground, where they stand in each other's light.
          diffuseColor.rgb = c * (0.5 + 0.5 * smoothstep(0.1, 1.2, vP.y));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            // The folds stand up from the cloth, as far off as they can still be made out.
            float h = fold * 0.0055;
            vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
            vec3 r1 = cross(py, normal), r2 = cross(normal, px);
            float det = dot(px, r1);
            vec3 bent = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * -1.0);
            normal = normalize(mix(normal, bent, 1.0 - smoothstep(9.0, 20.0, length(vViewPosition))));
          }`);
    };
    mat.customProgramCacheKey = () => 'gaa-gate-6';
    const crowd = (this.crowd = new THREE.InstancedMesh(g, mat, n));
    const c = new THREE.Color();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const { at, yaw } = seats[i];
      const child = pick(i, 9) < 0.16;
      const size = child ? 0.66 + 0.12 * pick(i, 8) : 0.93 + 0.16 * pick(i, 8);
      crowd.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, yaw), s.set(size * (0.94 + 0.2 * pick(i, 7)), size, size)));
      const shade = 0.75 + 0.5 * pick(i, 6);
      c.set(COATS[Math.floor(pick(i, 5) * COATS.length)]).multiplyScalar(shade).toArray(coat.array, i * 3);
      c.set(HAIRS[Math.floor(pick(i, 10) * HAIRS.length)]).toArray(hair.array, i * 3);
      c.set(SKINS[Math.floor(pick(i, 11) ** 1.6 * SKINS.length)]).toArray(skin.array, i * 3);
      own.setXY(i, pick(i, 12), pick(i, 13));
    }
    crowd.frustumCulled = false;

    // The dark patch under each of them, without which they would be floating.
    const patch = this.keep(new THREE.CircleGeometry(0.46, 14).rotateX(-Math.PI / 2).translate(0, 0.035, 0.02));
    const under = this.keep(new THREE.MeshBasicMaterial({ color: 0x0c1210, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    under.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = position.xz / 0.46;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOut;')
        .replace('#include <color_fragment>', 'float far = min(1.0, dot(vOut, vOut)); diffuseColor.a = 0.62 * (1.0 - far) * (1.0 - far);');
    };
    under.customProgramCacheKey = () => 'gaa-gate-under';
    const shade = (this.shade = new THREE.InstancedMesh(patch, under, n));
    shade.instanceMatrix = crowd.instanceMatrix;
    shade.frustumCulled = false;
    shade.renderOrder = 1;
    crowd.receiveShadow = fine;

    // One in every nine brought a flag.
    const cloth = new THREE.PlaneGeometry(1.15, 0.75, 18, 7).translate(0.6, 2.75, 0).toNonIndexed();
    const pole = new THREE.CylinderGeometry(0.014, 0.018, 2.3, 6, 1, true).translate(0, 2, 0).toNonIndexed();
    const sheet = this.keep(mergeGeometries([cloth, pole])!);
    cloth.dispose();
    pole.dispose();
    const fm = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }));
    fm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, { uHome: this.home.main, uTrim: this.home.trim });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime, uUp; varying vec3 vAt; varying float vWhich;${CLOTH}`)
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec2 hung = vec2(position.x - 0.03, position.y - 2.375);
          float gust = uTime * (5.0 + 4.0 * uUp) + float(gl_InstanceID) * 2.4;
          if (position.x > 0.02) objectNormal = facing(hung, gust, uUp);`,
        )
        .replace(
          '#include <begin_vertex>',
          `vAt = position;
          vWhich = float(gl_InstanceID % 3);
          vec3 transformed = position;
          float id = float(gl_InstanceID) * 2.4;
          float free = max(0.0, position.x - 0.03);
          if (position.x > 0.02) transformed.z += billow(hung, gust, uUp);
          transformed.y -= free * free * 0.12;
          // Swung from side to side, and wildly for a goal.
          float a = (0.1 + 0.5 * uUp) * sin(uTime * (1.3 + 3.2 * uUp) + id);
          transformed.xy = vec2(0.0, 1.3) + mat2(cos(a), -sin(a), sin(a), cos(a)) * (transformed.xy - vec2(0.0, 1.3));
          // In the bearer's hand, not over their head.
          transformed.xz += vec2(0.245, 0.43);`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHome, uTrim; varying vec3 vAt; varying float vWhich;')
        .replace(
          '#include <color_fragment>',
          `float u = (vAt.x - 0.025) / 1.15;
          float h = (vAt.y - 2.375) / 0.75;
          float on = vWhich < 0.5 ? step(0.5, h) : vWhich < 1.5 ? step(0.5, u) : step(0.5, fract(floor(u * 4.0) * 0.5 + floor(h * 3.0) * 0.5));
          diffuseColor.rgb = vAt.x < 0.02 ? vec3(0.22, 0.15, 0.08) : mix(uTrim, uHome, on);
          if (vAt.x > 0.02) ${CLOTH_FACE}`,
        );
    };
    fm.customProgramCacheKey = () => 'gaa-gate-flag-2';
    const k = Math.floor(n / 9);
    const flags = (this.flags = new THREE.InstancedMesh(sheet, fm, k));
    for (let i = 0; i < k; i++) {
      crowd.getMatrixAt(i * 9 + 4, m);
      flags.setMatrixAt(i, m);
    }
    flags.frustumCulled = false;
    this.object.add(crowd, shade, flags);
    this.fill(1);
  }

  get count(): number {
    return this.crowd.count;
  }

  /** How full it is, 0 to 1, from the front of the list. Their colours are whatever she has on now. */
  fill(share: number): void {
    const mine = COUNTIES.find((c) => c.id === worn()) ?? PRIZES.find((c) => c.id === worn());
    this.home.main.value.set(mine?.main ?? 0x1d4f9e);
    this.home.trim.value.set(mine?.trim ?? 0xf1ecdc);
    this.crowd.count = Math.round(this.crowd.instanceMatrix.count * share);
    this.shade.count = this.crowd.count;
    this.flags.count = Math.round(this.flags.instanceMatrix.count * share);
  }

  /** `joy` and `woe` are 0 to 1. Anybody within a few metres of `by`, in the throng's own space, waves at it. */
  update(dt: number, joy: number, woe: number, by?: THREE.Vector3): void {
    const { uTime, uUp, uWoe, uBy } = this.u;
    uTime.value += dt;
    uUp.value = damp(uUp.value, joy, joy ? 5 : 1.1, dt);
    uWoe.value = damp(uWoe.value, woe, 4, dt);
    if (by) uBy.value.copy(by);
  }

  dispose(): void {
    this.crowd.dispose();
    this.shade.dispose();
    this.flags.dispose();
    for (const t of this.trash) t.dispose();
  }
}
