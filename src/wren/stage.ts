/** Room to play in front of a door: somewhere level and clear, near it, with somewhere for the camera to stand. */
import type { ColliderIndex } from '../core/colliders';
import type { Collider, World } from '../core/types';

export interface Step {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
export interface Stage {
  step: Step;
  x: number;
  y: number;
  z: number;
  /** From the middle of the ground towards the door. */
  yaw: number;
  /** Where to look from while they play: just off the door, looking out. */
  eye: { x: number; z: number };
}

function gap(c: Collider, x: number, z: number): number {
  if (c.kind === 'cylinder') return Math.hypot(x - c.x, z - c.z) - c.r;
  const s = Math.sin(c.yaw);
  const o = Math.cos(c.yaw);
  const dx = x - c.x;
  const dz = z - c.z;
  return Math.hypot(Math.max(0, Math.abs(dx * o - dz * s) - c.hx), Math.max(0, Math.abs(dx * s + dz * o) - c.hz));
}
const room = (index: ColliderIndex, x: number, z: number, y: number): number => {
  let least = 6;
  for (const [i, j] of [
    [0, 0],
    [7, 0],
    [-7, 0],
    [0, 7],
    [0, -7],
  ])
    for (const c of index.near(x + i, z + j)) if (c.y1 > y + 0.25 && c.y0 < y + 1.7) least = Math.min(least, gap(c, x, z));
  return least;
};
/** Nothing taller than the knee between two places. */
export function open(index: ColliderIndex, world: World, a: { x: number; z: number }, b: { x: number; z: number }, high = 1.2): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.4);
  for (let i = 0; i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n;
    const z = a.z + ((b.z - a.z) * i) / n;
    const y = world.heightAt(x, z);
    for (const c of index.near(x, z)) if (c.y1 > y + high && c.y0 < y + 2 && gap(c, x, z) < 0.25) return false;
  }
  return true;
}

export function findStage(world: World, index: ColliderIndex, step: Step, beds: readonly { x: number; z: number }[] = []): Stage {
  const s = Math.sin(step.yaw);
  const c = Math.cos(step.yaw);
  let best = Infinity;
  let out: Stage | null = null;
  for (let ahead = 3; ahead <= 11; ahead += 0.5)
    for (let side = -9; side <= 9; side += 0.75) {
      const x = step.x + s * ahead + c * side;
      const z = step.z + c * ahead - s * side;
      const y = world.heightAt(x, z);
      let slope = 0;
      for (const [i, j] of [
        [2.2, 0],
        [-2.2, 0],
        [0, 2.2],
        [0, -2.2],
      ])
        slope = Math.max(slope, Math.abs(world.heightAt(x + i, z + j) - y));
      const clear = room(index, x, z, y);
      let bed = 0;
      for (const b of beds) bed = Math.max(bed, 4 - Math.hypot(b.x - x, b.z - z));
      const front = { x: step.x + s * 0.8, z: step.z + c * 0.8 };
      const far = open(index, world, { x, z }, front) ? 0 : 1.5;
      // Just off the door, on whichever side sees more.
      for (const lean of [0.55, -0.55, 0.25, -0.25]) {
        const yaw = Math.atan2(step.x - x, step.z - z);
        const eye = { x: x + Math.sin(yaw + lean) * 3.9, z: z + Math.cos(yaw + lean) * 3.9 };
        const seen = room(index, eye.x, eye.z, world.heightAt(eye.x, eye.z));
        const cost =
          Math.max(0, 3.4 - clear) * 3 +
          slope * 1.6 +
          Math.abs(ahead - 5) * 0.35 +
          Math.abs(side) * 0.25 +
          Math.max(0, 0.7 - seen) * 9 +
          bed * 1.5 +
          (open(index, world, { x, z }, eye) ? 0 : 5) +
          far +
          Math.abs(lean) * 0.2;
        if (cost >= best) continue;
        best = cost;
        out = { step, x, y, z, yaw, eye };
      }
    }
  return out!;
}
