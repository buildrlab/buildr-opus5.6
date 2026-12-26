/** A few yards of old field wall by her way, high enough to hide behind and low enough to sit down on. */
import * as THREE from 'three';
import { Builder, makeBuiltMaterial, Surf } from '../world/build';
import type { Ground, Hunt } from './hunt';

/** To the top of the flat stones. */
export const TOP = 1.06;
const HALF_LONG = 1.9;

export class FieldWall {
  readonly mesh: THREE.Mesh;
  /** The foot of it, in the middle. `yaw` looks out over it from her side. */
  readonly at = new THREE.Vector3();
  yaw = 0;
  /** How far along her way it stands. */
  along = 0;

  constructor(rng: () => number, low: boolean) {
    const b = new Builder(rng, low).at(0, 0, 0);
    // Down into the ground as well, for where it falls away.
    for (let row = 0, y = -0.6; y < TOP - 0.1; row++) {
      const high = row < 2 ? 0.34 : 0.2 + rng() * 0.05;
      const top = Math.min(y + high, TOP - 0.08);
      for (let x = -HALF_LONG + rng() * 0.2; x < HALF_LONG;) {
        const wide = 0.26 + rng() * 0.3;
        b.set(Surf.Stone, rng() < 0.5 ? 0x9a958a : 0x87837b);
        b.box(x + wide / 2, y, (rng() - 0.5) * 0.05, wide * 1.05, (top - y) * 1.08, 0.46 - row * 0.012, {
          jit: 0.13,
          turn: (rng() - 0.5) * 0.12,
          shade: 0.75 + rng() * 0.45,
          round: true,
        });
        x += wide;
      }
      y = top;
    }
    for (let x = -HALF_LONG; x < HALF_LONG;) {
      const wide = 0.55 + rng() * 0.3;
      b.set(Surf.Stone, 0x9d988e);
      b.box(x + wide / 2, TOP - 0.09, 0, wide, 0.09, 0.5, {
        jit: 0.06,
        turn: (rng() - 0.5) * 0.06,
        shade: 0.9 + rng() * 0.2,
        round: true,
        worn: true,
      });
      x += wide;
    }
    this.mesh = b.mesh(makeBuiltMaterial({ value: [0, 0, 0, 0, 0] }, { value: [0, 0, 0, 0, 0] }), !low);
  }

  /** A place on the level near `s` metres along her way, open all round. The best there is, if none is good. */
  stand(hunt: Hunt, ground: Ground, s: number, soft: (x: number, z: number) => boolean): void {
    let least = Infinity;
    for (let ds = 0; ds <= 48; ds += 6)
      for (const go of ds ? [ds, -ds] : [0]) {
        const l = Math.min(Math.max(s + go, 10), hunt.length - 24);
        const p = hunt.at(l);
        const q = hunt.at(l + 4);
        const way = Math.atan2(q.x - p.x, q.z - p.z);
        for (const side of [1, -1])
          for (const off of [3.4, 5.5, 8]) {
            const x = p.x + Math.cos(way) * side * off;
            const z = p.z - Math.sin(way) * side * off;
            for (const turn of [0, 0.5, -0.5]) {
              // He looks away from the road she is on, or down it.
              for (const yaw of [way + (side * Math.PI) / 2 + turn, way + turn]) {
                const bad = this.trouble(ground, x, z, yaw, soft, hunt) + ds * 0.02;
                if (bad < least) {
                  least = bad;
                  this.at.set(x, ground.heightAt(x, z), z);
                  this.yaw = yaw;
                  this.along = l;
                }
              }
            }
          }
        if (least < 0.9) break;
      }
    this.mesh.position.copy(this.at);
    this.mesh.rotation.y = this.yaw;
    this.mesh.updateMatrix();
  }

  /** How far from flat and open it is there, both sides and out to where it is filmed from. */
  private trouble(ground: Ground, x: number, z: number, yaw: number, soft: (x: number, z: number) => boolean, hunt: Hunt): number {
    const h = ground.heightAt(x, z);
    if (h < ground.sea + 1) return 99;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    let bad = 0;
    for (let f = -4; f <= 4; f += 1)
      for (let r = -3; r <= 3; r += 1) {
        const px = x + s * f + c * r;
        const pz = z + c * f - s * r;
        const g = ground.heightAt(px, pz);
        const near = Math.abs(f) < 2 && Math.abs(r) < 2.5 ? 3 : 1;
        bad += Math.max(0, Math.abs(g - h) - 0.12) * 0.1 * near;
        if (ground.roof(px, pz) > g + 0.35) bad += near;
        if (!soft(px, pz)) bad += 0.05 * near;
      }
    // Not in the middle of the long grass, which would hide them all.
    for (const k of hunt.clumps) if (Math.hypot(k.x - x, k.z - z) < k.r + 3) bad += 2;
    return bad;
  }

  /** Metres out in front of it, and to the right looking that way. */
  by(out: number, side: number, up = 0, to = new THREE.Vector3()): THREE.Vector3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return to.set(this.at.x + s * out - c * side, this.at.y + up, this.at.z + c * out + s * side);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}
