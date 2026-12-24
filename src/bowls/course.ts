/** The road for it: as long and as downhill a stretch as the island has. */
import type { World } from '../core/types';

export interface Mark { x: number; z: number; yaw: number }

export interface Course {
  length: number;
  /** A place `s` metres along the road and `side` metres to the right of its middle. */
  at(s: number, side: number, out: Mark): Mark;
  /** How far along the road the nearest point to (x, z) is, looking only between two distances, and how far off it. */
  nearest(x: number, z: number, from: number, to: number): { s: number; off: number };
}

const LONGEST = 540;
const SHORTEST = 220;
/** Clear of the lighthouse and its yard, and no further along than this before the road shows. */
const YARD = 26;
const FURTHEST = 120;

export function findCourse(world: World): Course | null {
  const { sites } = world;
  const path = sites.paths.find((p) => p.from === 'moor' && p.to === 'chimes') ?? sites.paths.find((p) => p.from === 'moor');
  if (!path) return null;
  const { points } = path;
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const whole = along[along.length - 1];
  const worn = (d: number): boolean => {
    let i = 1;
    while (i < along.length - 1 && along[i] < d) i++;
    const k = (d - along[i - 1]) / (along[i] - along[i - 1] || 1);
    return world.surfaceAt(points[i - 1].x + (points[i].x - points[i - 1].x) * k, points[i - 1].z + (points[i].z - points[i - 1].z) * k) === 'shingle';
  };
  // Some lighthouses have only grass at the door. She starts where there is road under her and in front of her.
  let lead = YARD;
  while (lead < FURTHEST && ![-4, 0, 5, 10, 16].every((d) => worn(lead + d))) lead += 2;
  if (lead >= FURTHEST) lead = YARD;
  const length = Math.min(LONGEST, whole - lead - 40);
  if (length < SHORTEST) return null;

  const at = (s: number, side: number, out: Mark): Mark => {
    const d = Math.min(whole - 0.01, Math.max(0, s + lead));
    let i = 1;
    while (i < along.length - 1 && along[i] < d) i++;
    const a = points[i - 1];
    const b = points[i];
    const k = (d - along[i - 1]) / (along[i] - along[i - 1] || 1);
    // The heading is that of the road a few metres either way, so that it turns with the bends.
    const c = points[Math.max(0, i - 2)];
    const e = points[Math.min(points.length - 1, i + 1)];
    out.yaw = Math.atan2(e.x - c.x, e.z - c.z);
    out.x = a.x + (b.x - a.x) * k - Math.cos(out.yaw) * side;
    out.z = a.z + (b.z - a.z) * k + Math.sin(out.yaw) * side;
    return out;
  };
  const nearest = (x: number, z: number, from: number, to: number): { s: number; off: number } => {
    let best = { s: from, off: Infinity };
    for (let i = 1; i < points.length; i++) {
      if (along[i] < from + lead || along[i - 1] > to + lead) continue;
      const a = points[i - 1];
      const b = points[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const k = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const off = Math.hypot(x - a.x - dx * k, z - a.z - dz * k);
      if (off < best.off) best = { s: along[i - 1] + (along[i] - along[i - 1]) * k - lead, off };
    }
    return best;
  };
  return { length, at, nearest };
}
