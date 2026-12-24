/**
 * A throng: people who came to watch, without bones, so that a few hundred of them cost one draw call,
 * and their flags another. They jump for a score, put their hands on their heads for a miss, wave as she
 * goes by, and wear her colours.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { damp } from '../core/math';
import type { Ctx } from '../core/types';
import { COUNTIES, PRIZES, worn } from '../game/colours';

/** Which piece of a person a corner belongs to; the shader dyes by it. */
const [COAT, SKIN, HAIR, LEGS, SCARF] = [0, 1, 2, 3, 4];

function person(fine: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number, arm = 0) => {
    const o = g.toNonIndexed();
    g.dispose();
    o.deleteAttribute('uv');
    const n = o.attributes.position.count;
    o.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? arm : part)), 2));
    parts.push(o);
  };
  const [u, v] = fine ? [8, 5] : [6, 4];
  for (const s of [1, -1]) {
    add(new THREE.CylinderGeometry(0.085, 0.065, 0.86, 5, 1, true).translate(0.085 * s, 0.43, 0), LEGS);
    // Hanging from the shoulder, for the shader to throw up in the air.
    add(new THREE.CylinderGeometry(0.052, 0.04, 0.5, 5, 1, true).translate(0.225 * s, 1.13, 0), COAT, s);
    add(new THREE.SphereGeometry(0.052, 5, 4).translate(0.225 * s, 0.85, 0), SKIN, s);
  }
  add(new THREE.CapsuleGeometry(0.17, 0.42, 3, u).scale(1.06, 1, 0.74).translate(0, 1.09, 0), COAT);
  add(new THREE.SphereGeometry(0.108, u, v + 1).scale(0.95, 1.16, 1).translate(0, 1.55, 0.01), SKIN);
  add(new THREE.SphereGeometry(0.12, u, v, 0, Math.PI * 2, 0, 1.75).scale(1, 1.12, 1.06).rotateX(-0.42).translate(0, 1.575, -0.008), HAIR);
  add(new THREE.CylinderGeometry(0.1, 0.125, 0.09, u, 1, true).translate(0, 1.43, 0), SCARF);
  add(new THREE.BoxGeometry(0.075, 0.34, 0.025).translate(0.05, 1.24, 0.145), SCARF);
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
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
  private home = { main: { value: new THREE.Color() }, trim: { value: new THREE.Color() } };
  private u = { uTime: { value: 0 }, uUp: { value: 0 }, uWoe: { value: 0 }, uBy: { value: new THREE.Vector3(1e6, 0, 0) } };

  private keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);

  constructor(ctx: Ctx, seats: Seat[]) {
    const fine = ctx.quality === 'high';
    const n = seats.length;
    const g = this.keep(person(fine));
    const mat = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.9 }));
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
          uniform float uTime, uUp, uWoe; uniform vec3 uHome, uTrim, uBy;
          varying vec3 vDye;
          mat2 turned(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          // Nobody is quite as quick on their feet as the next one.
          float near = 1.0 - smoothstep(7.0, 24.0, distance(instanceMatrix[3].xz, uBy.xz));
          float up = smoothstep(aOwn.x * 0.55, aOwn.x * 0.55 + 0.4, max(uUp, near));
          float t = uTime * (5.4 + 1.8 * aOwn.y) + aOwn.x * 40.0;
          float arm = aPart.y * (0.1 + 0.05 * sin(t * 0.17) + up * (2.45 + 0.35 * sin(t * 1.3)) + uWoe * (1.0 - up) * step(0.45, aOwn.y) * 2.2);
          if (aPart.y != 0.0) objectNormal.xy = turned(-arm) * objectNormal.xy;`,
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = position;
          if (aPart.y != 0.0) {
            vec2 joint = vec2(aPart.y * 0.19, 1.36);
            transformed.xy = joint + turned(-arm) * (transformed.xy - joint);
            // Woe is hands on the head.
            transformed.x = mix(transformed.x, transformed.x * 0.55, uWoe * (1.0 - up) * step(0.45, aOwn.y) * smoothstep(1.4, 1.7, transformed.y));
          }
          transformed.y += up * abs(sin(t)) * (0.1 + 0.2 * aOwn.y);
          transformed.x += 0.03 * sin(t * 0.21) * transformed.y;
          transformed.z += (0.02 * sin(t * 0.13) - 0.05 * uWoe) * transformed.y;
          vec3 mark = aOwn.y > 0.5 ? uHome : uTrim;
          float stripe = step(0.5, fract(position.y * 11.0));
          vDye = aPart.x < 0.5 ? (aOwn.x < 0.42 ? (position.y > 1.17 && position.y < 1.27 && aPart.y == 0.0 ? uTrim : uHome) : aCoat)
            : aPart.x < 1.5 ? aSkinC : aPart.x < 2.5 ? (aOwn.y > 0.72 ? mix(uTrim, uHome, step(1.62, position.y)) : aHairC)
            : aPart.x < 3.5 ? aCoat * 0.35 + 0.012 : mix(uHome, uTrim, stripe);
          // Darker towards the ground, where they stand in each other's light.
          vDye *= 0.5 + 0.5 * smoothstep(0.1, 1.2, position.y);`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDye;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vDye;');
    };
    mat.customProgramCacheKey = () => 'gaa-gate';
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
    crowd.receiveShadow = fine;

    // One in every nine brought a flag.
    const cloth = new THREE.PlaneGeometry(1.15, 0.75, 8, 3).translate(0.6, 2.75, 0).toNonIndexed();
    const pole = new THREE.CylinderGeometry(0.014, 0.018, 1.75, 5, 1, true).translate(0, 2.28, 0).toNonIndexed();
    const sheet = this.keep(mergeGeometries([cloth, pole])!);
    cloth.dispose();
    pole.dispose();
    const fm = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }));
    fm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, { uHome: this.home.main, uTrim: this.home.trim });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uUp; varying vec3 vAt; varying float vWhich;')
        .replace(
          '#include <begin_vertex>',
          `vAt = position;
          vWhich = float(gl_InstanceID % 3);
          vec3 transformed = position;
          float id = float(gl_InstanceID) * 2.4;
          float free = max(0.0, position.x - 0.03);
          float ph = uTime * (5.0 + 4.0 * uUp) + id - free * 5.0;
          transformed.z += free * (0.16 * sin(ph) + 0.05 * sin(ph * 2.1));
          transformed.y -= free * free * 0.12;
          // Swung from side to side, and wildly for a goal.
          float a = (0.1 + 0.5 * uUp) * sin(uTime * (1.3 + 3.2 * uUp) + id);
          transformed.xy = vec2(0.0, 1.3) + mat2(cos(a), -sin(a), sin(a), cos(a)) * (transformed.xy - vec2(0.0, 1.3));`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHome, uTrim; varying vec3 vAt; varying float vWhich;')
        .replace(
          '#include <color_fragment>',
          `float u = (vAt.x - 0.025) / 1.15;
          float h = (vAt.y - 2.375) / 0.75;
          float on = vWhich < 0.5 ? step(0.5, h) : vWhich < 1.5 ? step(0.5, u) : step(0.5, fract(floor(u * 4.0) * 0.5 + floor(h * 3.0) * 0.5));
          diffuseColor.rgb = vAt.x < 0.02 ? vec3(0.22, 0.15, 0.08) : mix(uTrim, uHome, on);`,
        );
    };
    fm.customProgramCacheKey = () => 'gaa-gate-flag';
    const k = Math.floor(n / 9);
    const flags = (this.flags = new THREE.InstancedMesh(sheet, fm, k));
    for (let i = 0; i < k; i++) {
      crowd.getMatrixAt(i * 9 + 4, m);
      flags.setMatrixAt(i, m);
    }
    flags.frustumCulled = false;
    this.object.add(crowd, flags);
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
    this.flags.dispose();
    for (const t of this.trash) t.dispose();
  }
}
