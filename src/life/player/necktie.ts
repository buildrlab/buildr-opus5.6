/**
 * A tie hangs from its knot. It lies on the chest of somebody who stands up straight, comes away from it when they
 * lean over, and swings when they walk, turn or pull up. It looks after itself, whoever is moving the body.
 */
import * as THREE from 'three';
import { BREEZE } from '../breeze';
import { type BoneDef, Spring, clamp, damp, smooth } from '../rig';

/** Where it hangs from: the foot of the knot, on the chest. */
export const KNOT: BoneDef = { name: 'tie', parent: 'chest', at: [0, 1.385, 0.075], make: () => new Necktie() };

const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const now = new THREE.Vector3();
const pace = new THREE.Vector3();
const pull = new THREE.Vector3();

export class Necktie extends THREE.Bone {
  /** Out from the chest, and to the left. About one swing a second, which silk on wool soon stops. */
  private out = new Spring(0, 1.15, 0.32);
  private across = new Spring(0, 1.05, 0.26);
  private was = new THREE.Vector3();
  private speed = new THREE.Vector3();
  private push = new THREE.Vector3();
  private clock = -1;

  override updateMatrixWorld(force?: boolean): void {
    const t = BREEZE.air.value.w;
    const dt = t - this.clock;
    if (dt !== 0 && this.parent) {
      this.clock = t;
      this.parent.matrixWorld.decompose(now, turn, size);
      // Put somewhere else, or not looked at for a while: it begins again from rest.
      const fresh = dt < 0 || dt > 0.2 || now.distanceToSquared(this.was) > 1;
      if (fresh) {
        this.speed.set(0, 0, 0);
        this.push.set(0, 0, 0);
      } else {
        pace.subVectors(now, this.was).divideScalar(dt);
        pull.subVectors(pace, this.speed).divideScalar(-9.8 * dt);
        this.speed.copy(pace);
        pull.clampLength(0, 1.2);
        for (const k of ['x', 'y', 'z'] as const) this.push[k] = damp(this.push[k], pull[k], 14, dt);
      }
      this.was.copy(now);
      // Down, less whatever the chest is doing, and along the wind, as the chest sees it.
      pull.copy(this.push);
      pull.y -= 1;
      pull.x += BREEZE.x * BREEZE.force * 0.45;
      pull.z += BREEZE.z * BREEZE.force * 0.45;
      pull.applyQuaternion(turn.invert());
      const weight = Math.max(0.35, -pull.y);
      const ahead = clamp(Math.atan2(pull.z, weight), -0.05, 1);
      const aside = clamp(Math.atan2(pull.x, weight), -0.42, 0.42);
      if (fresh) {
        this.out.set(ahead);
        this.across.set(aside);
      } else {
        const out = this.out.step(ahead, dt);
        // It can go no further in than the shirt, and lies still sooner while it touches it.
        if (out < 0) {
          this.out.set(0);
          this.across.v *= Math.exp(-3 * dt);
        }
        this.across.step(aside, dt);
      }
      this.rotation.set(-Math.max(0, this.out.x), 0, clamp(this.across.x, -0.5, 0.5));
      this.updateMatrix();
      force = true;
    }
    super.updateMatrixWorld(force);
  }
}

/**
 * Hangs a sewn strip on that bone, more the lower it is. `held` is how high up a buttoned coat closes over it: it
 * can only belly out above that.
 */
export function hangFrom(bone: number, g: THREE.BufferGeometry, held?: number): void {
  const { position: p, skinIndex: si, skinWeight: sw } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = smooth(KNOT.at[1], KNOT.at[1] - 0.13, y) * (held === undefined ? 1 : smooth(held + 0.005, held + 0.08, y));
    if (k <= 0) continue;
    let least = 0;
    let rest = 0;
    for (let j = 0; j < 4; j++) {
      rest += sw.getComponent(i, j);
      if (sw.getComponent(i, j) < sw.getComponent(i, least)) least = j;
    }
    rest -= sw.getComponent(i, least);
    for (let j = 0; j < 4; j++) sw.setComponent(i, j, j === least ? k : (sw.getComponent(i, j) / rest) * (1 - k));
    si.setComponent(i, least, bone);
  }
}
