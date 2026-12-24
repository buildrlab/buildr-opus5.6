/** The sliotar over open country: wind, bounce, and what it finds when it comes down. */
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { World } from '../core/types';
import { MAKES } from '../gaa/flight';

export type Lie = 'grass' | 'heather' | 'soft' | 'rock';

interface Ground {
  bounce: number;
  /** Share of its pace along the ground that a bounce costs it. */
  scrub: number;
  /** Metres a second lost each second while it rolls. */
  roll: number;
  /** What is left of a strike made from here. */
  strike: number;
}
export const GROUND: Record<Lie, Ground> = {
  grass: { bounce: 0.4, scrub: 0.36, roll: 5.4, strike: 1 },
  heather: { bounce: 0.2, scrub: 0.6, roll: 13, strike: 0.9 },
  soft: { bounce: 0.04, scrub: 0.9, roll: 26, strike: 0.78 },
  rock: { bounce: 0.6, scrub: 0.14, roll: 2.4, strike: 1 },
};

export const R = 0.05;
const G = 9.81;
const STEP = 1 / 120;
const { drag } = MAKES.sliotar;

const n = new THREE.Vector3();
const was = new THREE.Vector3();

/** What is underfoot at a place. Soft ground is where water would gather in the heather. */
export function lieAt(world: World, x: number, z: number): Lie {
  const heath = world.object?.userData.heath as ((x: number, z: number) => number) | undefined;
  const kind = world.surfaceAt(x, z);
  if (kind === 'rock' || kind === 'shingle') return 'rock';
  const thick = heath ? heath(x, z) : kind === 'heather' ? 1 : 0;
  if (thick < 0.45) return 'grass';
  const y = world.heightAt(x, z);
  const d = 7;
  const round = (world.heightAt(x + d, z) + world.heightAt(x - d, z) + world.heightAt(x, z + d) + world.heightAt(x, z - d)) / 4;
  return round - y > 0.22 ? 'soft' : 'heather';
}

export class Sliotar {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  moving = false;
  /** It has gone into the sea or a lough. */
  drowned = false;
  /** Times it has touched the ground, and where it first did. */
  touches = 0;
  readonly first = new THREE.Vector3();
  /** The hardest knock since last asked, and off what. */
  knock = 0;
  private slow = 0;
  private spare = 0;

  constructor(
    private world: World,
    private colliders: ColliderIndex,
    /** Metres a second. */
    private wind: THREE.Vector3,
    private tide: () => number,
  ) {}

  release(from: THREE.Vector3, velocity: THREE.Vector3): void {
    this.position.copy(from);
    this.velocity.copy(velocity);
    this.moving = true;
    this.drowned = false;
    this.touches = this.slow = this.spare = this.knock = 0;
  }

  update(dt: number): void {
    this.spare += dt;
    while (this.moving && this.spare >= STEP) {
      this.spare -= STEP;
      this.step(STEP);
    }
  }

  /** Runs it on until it first comes down, for showing where that will be. `each` is told of every step. */
  scout(from: THREE.Vector3, velocity: THREE.Vector3, each: (p: THREE.Vector3, i: number) => void): number {
    this.release(from, velocity);
    let i = 0;
    while (this.moving && !this.touches && i < 1400) {
      this.step(STEP);
      each(this.position, i++);
    }
    this.moving = false;
    return i;
  }

  private step(dt: number): void {
    const { position: p, velocity: v, world, wind } = this;
    const floor = world.heightAt(p.x, p.z);
    // Less wind down in the grass.
    const blow = Math.min(1, 0.45 + Math.max(0, p.y - floor) * 0.09);
    const [x, y, z] = [v.x - wind.x * blow, v.y, v.z - wind.z * blow];
    const k = drag * Math.hypot(x, y, z) * dt;
    v.x -= x * k;
    v.y -= y * k + G * dt;
    v.z -= z * k;
    p.addScaledVector(v, dt);
    this.wall();
    const ground = world.heightAt(p.x, p.z) + R;
    if (p.y > ground) return;
    if (p.y < this.tide() || world.surfaceAt(p.x, p.z) === 'water') {
      this.touch();
      this.drowned = true;
      this.moving = false;
      return;
    }
    const e = 0.4;
    n.set(
      world.heightAt(p.x - e, p.z) - world.heightAt(p.x + e, p.z),
      2 * e,
      world.heightAt(p.x, p.z - e) - world.heightAt(p.x, p.z + e),
    ).normalize();
    p.y = ground;
    const { bounce, scrub, roll } = GROUND[lieAt(world, p.x, p.z)];
    const into = -v.dot(n);
    if (into > 1.1) {
      this.touch();
      v.addScaledVector(n, into);
      v.multiplyScalar(1 - scrub * Math.min(1, into / 7));
      v.addScaledVector(n, into * bounce);
      this.knock = Math.max(this.knock, into);
      return;
    }
    if (into > 0) v.addScaledVector(n, into);
    const pace = v.length();
    v.multiplyScalar(Math.max(0, pace - roll * dt) / (pace || 1));
    this.slow = pace < 0.6 ? this.slow + dt : 0;
    if (this.slow > 0.2 || pace < 0.02) this.moving = false;
  }

  private touch(): void {
    if (!this.touches++) this.first.copy(this.position);
  }

  private wall(): void {
    const { position: p, velocity: v } = this;
    was.copy(p);
    if (!this.colliders.resolve(p, R, R * 2, 0)) return;
    n.subVectors(p, was).setY(0);
    if (n.lengthSq() < 1e-10) return;
    n.normalize();
    const into = -v.dot(n);
    if (into <= 0) return;
    v.addScaledVector(n, into * 1.35);
    v.multiplyScalar(0.75);
    this.knock = Math.max(this.knock, into);
  }
}
