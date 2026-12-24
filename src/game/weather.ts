import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Rng } from '../core/rng';
import type { GameState, World } from '../core/types';

/** Time of day once 0..5 lights are lit. */
export const DAY = [0.222, 0.36, 0.6, 0.735, 0.802, 0.97];
/** Storm over the whole island once 0..5 lights are lit. */
const STORM = [0.95, 0.22, 0.1, 0.05, 0.1, 0];
/** Extra storm that still hangs around the next dark light. */
const LOCAL = [0.05, 0.08, 0.68, 0.12, 0.6, 0];

/** Decides the hour, the storm, the wind and its gusts, and how well the player is sheltered. */
export class Weather {
  day = DAY[0];
  /** When set, replaces the storm (scenes, photo mode). */
  stormOverride: number | null = null;
  /** Centre of the storm that is left. */
  readonly eye = new THREE.Vector3();
  /** Turns gusts off, for scenes and the calm opening minutes. */
  gusts = true;

  private base = STORM[0];
  private local = LOCAL[0];
  private heading: number;
  private gustTimer = 4;
  private gustAge = 99;
  private gustLength = 3;
  private gustForce = 0;
  private shelterTimer = 0;
  private shelterTarget = 0;

  constructor(
    private state: GameState,
    private world: World,
    private colliders: ColliderIndex,
    private rng: Rng,
  ) {
    // The weather comes in off the Atlantic, from the west (-X), give or take.
    this.heading = Math.PI / 2 + rng.range(-0.4, 0.4);
  }

  /** `k` runs 0..1 as the weather moves on from `lit - 1` lights to `lit`. */
  advance(lit: number, k: number): void {
    this.day = lerp(DAY[Math.max(0, lit - 1)], DAY[lit], k);
    this.base = lerp(STORM[Math.max(0, lit - 1)], STORM[lit], smooth(k * 1.5));
    this.local = lerp(LOCAL[Math.max(0, lit - 1)], LOCAL[lit], k);
  }

  update(dt: number): void {
    const s = this.state;
    const near = 1 - clamp((this.eye.distanceTo(s.player.position) - 90) / 260);
    const storm = this.stormOverride ?? clamp(this.base + this.local * smooth(near));
    s.storm = damp(s.storm, storm, 0.9, dt);
    s.dayTime = this.day;

    this.updateGust(dt);
    const breathing = 0.75 + 0.25 * Math.sin(s.time * 0.37) * Math.sin(s.time * 0.23 + 1);
    const strength = (0.18 + s.storm * 0.62) * breathing + s.gust * (0.25 + s.storm * 0.45);
    const heading = this.heading + Math.sin(s.time * 0.05) * 0.3;
    s.wind.set(Math.sin(heading) * strength, s.gust, Math.cos(heading) * strength);

    this.shelterTimer -= dt;
    if (this.shelterTimer <= 0) {
      this.shelterTimer = 0.12;
      this.shelterTarget = s.inside ? 1 : this.measureShelter(Math.sin(heading), Math.cos(heading));
    }
    s.shelter = damp(s.shelter, this.shelterTarget, 6, dt);
  }

  private updateGust(dt: number): void {
    const s = this.state;
    this.gustAge += dt;
    this.gustTimer -= dt;
    if (this.gustTimer <= 0 && s.storm > 0.3 && this.gusts) {
      this.gustAge = 0;
      this.gustLength = this.rng.range(2.4, 4);
      this.gustForce = clamp(0.35 + s.storm * 0.65 * this.rng.range(0.8, 1.1));
      this.gustTimer = this.gustLength + this.rng.range(5, 9.5);
    }
    const t = this.gustAge;
    const shape = t < 1.1 ? smooth(t / 1.1) : 1 - smooth((t - this.gustLength) / 1.2);
    s.gust = this.gustForce * clamp(shape);
  }

  /** Looks upwind: anything that stands well above the player nearby breaks the wind. */
  private measureShelter(dx: number, dz: number): number {
    const p = this.state.player.position;
    let best = 0;
    for (const d of [1.2, 2.2, 3.6, 5.5, 8, 12]) {
      const x = p.x - dx * d;
      const z = p.z - dz * d;
      const top = Math.max(this.world.heightAt(x, z), this.colliders.roofAt(x, z));
      best = Math.max(best, clamp((top - p.y - 0.35 - d * 0.1) / (0.7 + d * 0.14)));
    }
    return best;
  }
}
