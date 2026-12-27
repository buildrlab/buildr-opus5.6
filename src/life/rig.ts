import * as THREE from 'three';
import type { V3 } from './sculpt';

export interface BoneDef {
  name: string;
  parent: string | null;
  at: V3;
  /** For one that moves by itself. */
  make?: () => THREE.Bone;
}

/** A skeleton whose bones all rest unrotated, which keeps the maths simple. */
export class Rig {
  bones: THREE.Bone[] = [];
  names: string[] = [];
  parent: number[] = [];
  rest: THREE.Vector3[] = [];
  skeleton: THREE.Skeleton;
  private ids = new Map<string, number>();

  constructor(defs: BoneDef[]) {
    for (const d of defs) {
      const b = d.make?.() ?? new THREE.Bone();
      b.name = d.name;
      const p = d.parent === null ? -1 : this.id(d.parent);
      const at = new THREE.Vector3(...d.at);
      b.position.copy(at);
      if (p >= 0) {
        b.position.sub(this.rest[p]);
        this.bones[p].add(b);
      }
      this.ids.set(d.name, this.bones.length);
      this.bones.push(b);
      this.names.push(d.name);
      this.parent.push(p);
      this.rest.push(at);
    }
    this.bones[0].updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
  }
  id(name: string): number {
    const i = this.ids.get(name);
    if (i === undefined) throw new Error(`no bone called ${name}`);
    return i;
  }
  has(name: string): boolean {
    return this.ids.has(name);
  }
  get(name: string): THREE.Bone {
    return this.bones[this.id(name)];
  }
}

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2);
  return a < 0 ? a + Math.PI : a - Math.PI;
};
/** Frame-rate independent easing towards a target. */
export const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** A damped spring. `freq` in cycles per second, `ratio` 1 = no overshoot. */
export class Spring {
  v = 0;
  constructor(
    public x = 0,
    public freq = 3,
    public ratio = 1,
  ) {}
  step(target: number, dt: number): number {
    // Implicit Euler, so it stays stable at any frame rate.
    const w = this.freq * Math.PI * 2;
    const f = 1 + 2 * dt * this.ratio * w;
    const ww = w * w;
    const det = 1 / (f + dt * dt * ww);
    const x = (f * this.x + dt * this.v + dt * dt * ww * target) * det;
    this.v = (this.v + dt * ww * (target - this.x)) * det;
    this.x = x;
    return x;
  }
  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}

const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/**
 * Rotation that takes a bone's resting direction to `dir`, keeping its resting
 * side axis (X) as close as possible to `side`.
 */
export function aim(out: THREE.Quaternion, restDir: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3): THREE.Quaternion {
  // resting frame
  _a.set(1, 0, 0);
  _b.copy(restDir);
  _c.crossVectors(_a, _b).normalize();
  _a.crossVectors(_b, _c).normalize();
  _m.makeBasis(_a, _b, _c);
  // wanted frame
  _d.copy(dir).normalize();
  _n.crossVectors(side, _d).normalize();
  _a.crossVectors(_d, _n).normalize();
  _m2.makeBasis(_a, _d, _n);
  _m2.multiply(_m.transpose());
  return out.setFromRotationMatrix(_m2);
}

/**
 * The turn that takes a bone from its rest to point along `dir` with no twist in it, from how its parent is turned.
 * An arm wants this: held to a fixed side axis it spins half a turn as it passes level, and wrings the shoulder thin.
 */
export function swingTo(out: THREE.Quaternion, restDir: THREE.Vector3, dir: THREE.Vector3, parent: THREE.Quaternion): THREE.Quaternion {
  _d.copy(dir).applyQuaternion(_q.copy(parent).invert()).normalize();
  out.setFromUnitVectors(_n.copy(restDir).normalize(), _d);
  return out.premultiply(parent);
}

/**
 * Two-bone reach. Returns the middle joint for a limb from `root` to `end`.
 * `pole` is the direction the joint should bend towards.
 */
export function reach(out: THREE.Vector3, root: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): number {
  _d.subVectors(end, root);
  let len = _d.length();
  const max = (l1 + l2) * 0.998;
  const stretch = len / max;
  if (len > max) {
    end.copy(root).addScaledVector(_d, max / len);
    len = max;
  }
  const min = Math.abs(l1 - l2) * 1.02 + 0.002;
  if (len < min) len = min;
  _d.normalize();
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  _n.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_n.lengthSq() < 1e-8) _n.set(0, 0, 1);
  _n.normalize();
  out.copy(root).addScaledVector(_d, along).addScaledVector(_n, h);
  return stretch;
}

/** Give a bone a rotation expressed in the space above the rig's root. */
export function setWorldRotation(bone: THREE.Object3D, world: THREE.Quaternion, parentWorld: THREE.Quaternion) {
  bone.quaternion.copy(_q.copy(parentWorld).invert()).multiply(world);
}
