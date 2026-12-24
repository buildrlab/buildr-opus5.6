/** Where a boat could have gone over: open water some way off, with nothing between it and the pier. */
import type { Collider, World } from '../core/types';

export interface Waters { x: number; z: number }

const DEEP = 1.6;
/** How far from the wreck anybody drifts. */
export const SPREAD = 42;

/** Several, so that it is not the same call twice. */
export function findWaters(world: World, colliders: readonly Collider[], pier: { x: number; z: number }): Waters[] {
  const rocks = colliders.filter((c) => Math.hypot(c.x - pier.x, c.z - pier.z) < 320 && c.y1 > -1 && world.heightAt(c.x, c.z) < 0.5);
  const wet = (x: number, z: number, deep: number, room: number) =>
    world.heightAt(x, z) < -deep && !rocks.some((o) => Math.hypot(o.x - x, o.z - z) < (o.kind === 'box' ? Math.hypot(o.hx, o.hz) : o.r) + room);
  const found: Waters[] = [];
  const out = Math.atan2(pier.x, pier.z);
  for (const far of [185, 165, 145, 125]) {
    for (let i = 0; i < 21 && found.length < 4; i++) {
      const a = out + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.14;
      const x = pier.x + Math.sin(a) * far;
      const z = pier.z + Math.cos(a) * far;
      if (Math.hypot(x, z) > 650 || found.some((f) => Math.hypot(f.x - x, f.z - z) < 48)) continue;
      let clear = wet(x, z, DEEP, 6);
      for (let k = 0; clear && k < 12; k++) {
        const b = (k / 12) * Math.PI * 2;
        clear = wet(x + Math.sin(b) * SPREAD, z + Math.cos(b) * SPREAD, DEEP, 5) && wet(x + Math.sin(b) * SPREAD * 0.5, z + Math.cos(b) * SPREAD * 0.5, DEEP, 5);
      }
      for (let d = 14; clear && d < far; d += 7) clear = wet(pier.x + Math.sin(a) * d, pier.z + Math.cos(a) * d, 0.6, 3);
      if (clear) found.push({ x, z });
    }
  }
  return found;
}
