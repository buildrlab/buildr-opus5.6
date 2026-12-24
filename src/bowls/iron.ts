/** The iron: thrown, bounced and run along a road that leans and dips under it. */
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { World } from '../core/types';

export const R = 0.085;
const G = 9.81;
const STEP = 1 / 180;
/** What the road, the verge and long grass take off it, metres a second each second. */
const ROAD = 2.3;
const VERGE = 5.8;
const ROUGH = 10;
/** Half the width of the made road. */
export const HALF = 1.9;

export interface News { bounce: number }

export class Iron {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  moving = false;
  /** How far it is from the middle of the road, kept up to date by the caller. */
  off = 0;
  /** Toward the middle of the road, and as long as the camber is strong: carts have worn it into a trough. */
  readonly pull = { x: 0, z: 0 };
  private slow = 0;
  private spare = 0;
  private n = new THREE.Vector3();
  private was = new THREE.Vector3();

  constructor(private world: World, private colliders: ColliderIndex) {}

  release(from: THREE.Vector3, velocity: THREE.Vector3): void {
    this.position.copy(from);
    this.velocity.copy(velocity);
    this.moving = true;
    this.slow = this.spare = 0;
  }

  get speed(): number {
    return this.velocity.length();
  }

  /** `lean` is how hard she is willing it to the right, -1..1. Returns the hardest knock it took, 0 for none. */
  step(dt: number, lean: number): number {
    let knock = 0;
    this.spare += dt;
    while (this.moving && this.spare >= STEP) {
      this.spare -= STEP;
      knock = Math.max(knock, this.tick(STEP, lean));
    }
    return knock;
  }

  private tick(dt: number, lean: number): number {
    const { position: p, velocity: v, n, was, world } = this;
    let knock = 0;
    v.y -= G * dt;
    p.addScaledVector(v, dt);
    const ground = world.heightAt(p.x, p.z) + R;
    // Long grass has hold of it before it reaches the ground.
    if (this.off > HALF + 1.6 && p.y > ground && p.y < ground + 0.3) v.multiplyScalar(1 - 0.9 * dt);
    if (p.y <= ground) {
      const e = 0.35;
      n.set(world.heightAt(p.x - e, p.z) - world.heightAt(p.x + e, p.z), 2 * e, world.heightAt(p.x, p.z - e) - world.heightAt(p.x, p.z + e)).normalize();
      p.y = ground;
      const into = -v.dot(n);
      if (into > 0) {
        // Iron on a road hardly bounces, and hardly at all in grass.
        const hard = into > 0.9 ? (this.off < HALF ? 0.36 : 0.16) : 0;
        v.addScaledVector(n, into * (1 + hard));
        if (hard) knock = into;
      }
      const speed = v.length();
      const drag = this.off < HALF ? ROAD : this.off < HALF + 1.6 ? VERGE : ROUGH;
      if (speed > 1e-4) {
        v.multiplyScalar(Math.max(0, speed - (drag + speed * speed * 0.004) * dt) / speed);
        // A little of what she wants, while it still has legs.
        const side = lean * 1.5 * Math.min(1, speed / 9) * dt;
        const flat = Math.hypot(v.x, v.z) || 1;
        const { x, z } = v;
        v.x += this.pull.x * dt - (z / flat) * side;
        v.z += this.pull.z * dt + (x / flat) * side;
      }
      this.slow = speed < 0.45 ? this.slow + dt : 0;
      if (this.slow > 0.25) this.moving = false;
    }
    was.copy(p);
    if (this.colliders.resolve(p, R, R * 2, 0)) {
      n.subVectors(p, was);
      n.y = 0;
      if (n.lengthSq() > 1e-10) {
        n.normalize();
        const into = -v.dot(n);
        if (into > 0) {
          v.addScaledVector(n, into * 1.45);
          v.multiplyScalar(0.82);
          knock = Math.max(knock, into);
        }
      }
    }
    return knock;
  }
}
