/** Where the currachs race: out from near the pier, round one buoy and back, in water deep enough all the way. */
import type { Collider, World } from '../core/types';

export interface Mark { x: number; z: number; yaw: number }
export interface Course {
  /** From the line, round the buoy, to the line. */
  length: number;
  /** The way out, which is also the way back. */
  leg: number;
  buoy: { x: number; z: number };
  /** `s` metres along, `side` metres outside the middle lane. */
  at(s: number, side: number, out: Mark): Mark;
  /** How far along the point nearest to (x, z) is, looking from `from` to `to`. */
  nearest(x: number, z: number, from: number, to: number): { s: number; off: number };
}

/** Of the turn, in the middle lane. */
const R = 11;
/** Clear water wanted outside the lanes. */
const ROOM = 11;
const DEEP = 0.95;

function lay(x0: number, z0: number, yaw: number, leg: number): Course {
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  // To the right of the way out.
  const nx = -dz;
  const nz = dx;
  const bend = Math.PI * R;
  const length = leg * 2 + bend;
  const at = (s: number, side: number, out: Mark): Mark => {
    if (s < leg) {
      out.x = x0 + dx * s - nx * side;
      out.z = z0 + dz * s - nz * side;
      out.yaw = yaw;
    } else if (s < leg + bend) {
      const a = (s - leg) / R;
      const r = R + side;
      out.x = x0 + dx * (leg + Math.sin(a) * r) + nx * (R - Math.cos(a) * r);
      out.z = z0 + dz * (leg + Math.sin(a) * r) + nz * (R - Math.cos(a) * r);
      out.yaw = yaw - a;
    } else {
      const back = leg - (s - leg - bend);
      out.x = x0 + dx * back + nx * (2 * R + side);
      out.z = z0 + dz * back + nz * (2 * R + side);
      out.yaw = yaw - Math.PI;
    }
    return out;
  };
  const m: Mark = { x: 0, z: 0, yaw: 0 };
  return {
    length, leg, at, buoy: { x: x0 + dx * leg + nx * R, z: z0 + dz * leg + nz * R },
    nearest(x, z, from, to) {
      let best = { s: from, off: Infinity };
      for (let s = from; s <= to; s += 0.5) {
        at(s, 0, m);
        const off = Math.hypot(m.x - x, m.z - z);
        if (off < best.off) best = { s, off };
      }
      return best;
    },
  };
}

/** The longest clear stretch near the pier, or null on an island with rocks all round it. */
export function findCourse(world: World, colliders: readonly Collider[], pier: { x: number; z: number }): Course | null {
  const wet = colliders.filter((c) => Math.hypot(c.x - pier.x, c.z - pier.z) < 420 && c.y1 > -1.2 && world.heightAt(c.x, c.z) < 1);
  const m: Mark = { x: 0, z: 0, yaw: 0 };
  const clear = (c: Course): boolean => {
    for (let s = -14; s <= c.length + 14; s += 7) {
      for (const side of [-3, 3, ROOM]) {
        const { x, z } = c.at(s, side, m);
        if (world.heightAt(x, z) > -DEEP || Math.hypot(x, z) > 668) return false;
        if (wet.some((o) => Math.hypot(o.x - x, o.z - z) < (o.kind === 'box' ? Math.hypot(o.hx, o.hz) : o.r) + 4.5)) return false;
      }
    }
    return true;
  };
  const out = Math.atan2(pier.x, pier.z);
  for (const leg of [210, 185, 160, 135, 112]) {
    let best: Course | null = null;
    let cost = Infinity;
    for (const far of [26, 40, 56, 76, 100, 130]) {
      for (let i = 0; i < 9; i++) {
        const a = out + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.32;
        const x = pier.x + Math.sin(a) * far;
        const z = pier.z + Math.cos(a) * far;
        if (world.heightAt(x, z) > -DEEP) continue;
        for (let k = 0; k < 24; k++) {
          const yaw = (k / 24) * Math.PI * 2;
          // Along the shore, where there is something to look at, and not far from the pier.
          const c = far + 40 * Math.abs(Math.cos(yaw - out));
          if (c >= cost) continue;
          const course = lay(x, z, yaw, leg);
          if (clear(course)) [best, cost] = [course, c];
        }
      }
    }
    if (best) return best;
  }
  return null;
}
