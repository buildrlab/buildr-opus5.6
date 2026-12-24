/** Where the race runs: up and down the strand round two flags, clear of rocks, boats and the pier. */
import { clamp } from '../core/math';
import type { Collider, World } from '../core/types';

/** Clear sand wanted on either side of the middle: what is best, and what will do. */
const ROOMS = [9, 7];
/** How much of that lies outside the way out and the way home. */
const VERGE = 3.8;
const STEP = 2;
/** How far out from the middle of the island to look for sand. */
const IN = 330;
const OUT = 560;
/** The longest and the shortest it may be, one way. */
const FAR = 330;
const NEAR = 140;

export interface Mark { x: number; z: number; yaw: number }
export interface Course {
  /** Once round. */
  lap: number;
  laps: number;
  /** All of it, from the line to the line. */
  length: number;
  /** The flags at either end. */
  flags: Mark[];
  /** `s` metres round from the line, `side` metres to the right, which is the outside, of the racing line. */
  at(s: number, side: number, out: Mark): Mark;
  /** The nearest point of the line between `from` and `to`, and how far off it (x, z) is. */
  nearest(x: number, z: number, from: number, to: number): { s: number; off: number };
  /** Metres along to the middle of the nearest bend. */
  bend(s: number): number;
}

interface Point { x: number; z: number }

/** Something standing on the sand: its middle and how far round it to stay. */
interface Block { a: number; r: number; wide: number }

/** The clear stretches of sand along a line out from the middle of the island, as distances of their middles. */
function gaps(a: number, step: number, room: number, world: World, blocks: Block[]): [number, number][] {
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  const shut: [number, number][] = [];
  for (const b of blocks) {
    const across = Math.abs(Math.atan2(Math.sin(b.a - a), Math.cos(b.a - a))) * b.r;
    if (across < b.wide + (step * b.r) / 2) shut.push([b.r - b.wide, b.r + b.wide]);
  }
  const found: [number, number][] = [];
  let open = -1;
  let was = world.heightAt(sin * IN, cos * IN);
  for (let r = IN; r <= OUT; r += 2) {
    const h = world.heightAt(sin * r, cos * r);
    const clear = h > 0.28 && h < 4.2 && Math.abs(h - was) < 0.6 && !shut.some(([lo, hi]) => r > lo && r < hi);
    was = h;
    if (clear && open < 0) open = r;
    else if (!clear && open >= 0) {
      if (r - open >= room * 2) found.push([open + room, r - room]);
      open = -1;
    }
  }
  return found;
}

/** The longest clear run of sand, the nearer the landing the better, or null if there is none. */
export function findCourse(world: World, colliders: Collider[]): Course | null {
  for (const room of ROOMS) {
    const course = search(world, colliders, room);
    if (course) return course;
  }
  return null;
}

function search(world: World, colliders: Collider[], room: number): Course | null {
  const { position } = world.sites.landing;
  const home = Math.atan2(position.x, position.z);
  const step = 0.016;
  const reach = 150;
  const blocks: Block[] = [];
  for (const c of colliders) {
    const r = Math.hypot(c.x, c.z);
    if (r < IN || r > OUT || c.y1 < world.heightAt(c.x, c.z) + 0.3) continue;
    blocks.push({ a: Math.atan2(c.x, c.z), r, wide: c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz) });
  }
  const open = Array.from({ length: reach * 2 + 1 }, (_, i) => gaps(home + (i - reach) * step, step, room, world, blocks));

  let best: { r: number[]; from: number } | null = null;
  let score = 0;
  for (let i = 0; i < open.length; i += 2) {
    for (const [lo, hi] of open[i]) {
      // From here, as far along as the sand allows without a sharp bend.
      const r = [clamp(lo + (hi - lo) * 0.7, lo, hi)];
      let k = i + 1;
      for (; k < open.length && r.length * step * 430 < FAR; k++) {
        const last = r[r.length - 1];
        let next = NaN;
        for (const [a, b] of open[k]) {
          const near = clamp(last, a, b);
          if (Number.isNaN(next) || Math.abs(near - last) < Math.abs(next - last)) next = near;
        }
        if (Number.isNaN(next) || Math.abs(next - last) > 3.2) break;
        r.push(next);
      }
      // A little shorter is fine if it is closer to where she comes ashore.
      const away = Math.min(Math.abs(i - reach), Math.abs(k - reach)) * step * 430;
      const worth = r.length * step * 430 - away * 0.14;
      if (worth > score) {
        score = worth;
        best = { r, from: i };
      }
    }
  }
  if (!best || best.r.length * step * 430 < NEAR) return null;

  // Iron out the wobbles of one line at a time.
  let r = best.r;
  for (let pass = 0; pass < 10; pass++) r = r.map((v, i) => (v * 2 + r[Math.max(0, i - 1)] + r[Math.min(r.length - 1, i + 1)]) / 4);
  let middle: Point[] = r.map((v, i) => {
    const a = home + (best.from + i - reach) * step;
    return { x: Math.sin(a) * v, z: Math.cos(a) * v };
  });
  // It starts at the end nearer to where she comes ashore.
  const far = (p: Point) => Math.hypot(p.x - position.x, p.z - position.z);
  if (far(middle[0]) > far(middle[middle.length - 1])) middle = middle.reverse();
  return lay(middle, room - VERGE);
}

/** Up one side of the middle line, round a flag, back down the other, and round again. */
function lay(middle: Point[], lane: number): Course {
  const last = middle.length - 2;
  const beside = (i: number, side: number): Point => {
    const a = middle[i - 1];
    const b = middle[i + 1];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: middle[i].x - ((b.z - a.z) / d) * side, z: middle[i].z + ((b.x - a.x) / d) * side };
  };
  const rough: Point[] = [];
  const round = (i: number) => {
    const c = middle[i];
    const p = rough[rough.length - 1];
    const from = Math.atan2(p.x - c.x, p.z - c.z);
    for (let k = 1; k < 12; k++) rough.push({ x: c.x + Math.sin(from + (Math.PI * k) / 12) * lane, z: c.z + Math.cos(from + (Math.PI * k) / 12) * lane });
  };
  // The line is half way up the first side, so there is a straight to start on and one to finish on.
  const line = Math.floor(last / 2);
  for (let i = line; i <= last; i++) rough.push(beside(i, lane));
  round(last);
  for (let i = last; i >= 1; i--) rough.push(beside(i, -lane));
  round(1);
  for (let i = 1; i < line; i++) rough.push(beside(i, lane));

  // The same loop again, with its points evenly spread.
  let whole = 0;
  rough.forEach((p, i) => {
    const q = rough[(i + 1) % rough.length];
    whole += Math.hypot(q.x - p.x, q.z - p.z);
  });
  const n = Math.round(whole / STEP);
  const step = whole / n;
  const x: number[] = [];
  const z: number[] = [];
  let left = 0;
  rough.forEach((p, i) => {
    const q = rough[(i + 1) % rough.length];
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    for (; left < d && x.length < n; left += step) {
      x.push(p.x + ((q.x - p.x) * left) / d);
      z.push(p.z + ((q.z - p.z) * left) / d);
    }
    left -= d;
  });
  const wrap = (i: number) => ((i % n) + n) % n;
  const yawAt = (i: number) => Math.atan2(x[wrap(i + 2)] - x[wrap(i - 2)], z[wrap(i + 2)] - z[wrap(i - 2)]);
  const nearest: Course['nearest'] = (px, pz, from, to) => {
    let least = Infinity;
    let s = from;
    for (let i = Math.floor(from / step); i < Math.ceil(to / step); i++) {
      const a = wrap(i);
      const b = wrap(i + 1);
      const dx = x[b] - x[a];
      const dz = z[b] - z[a];
      const k = clamp(((px - x[a]) * dx + (pz - z[a]) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(px - x[a] - dx * k, pz - z[a] - dz * k);
      if (d < least) {
        least = d;
        s = (i + k) * step;
      }
    }
    return { s, off: least };
  };
  const ends = [last, 1].map((i) => {
    const out = i > 1 ? 1 : -1;
    const yaw = Math.atan2((middle[i].x - middle[i - out].x), (middle[i].z - middle[i - out].z));
    const { s } = nearest(middle[i].x + Math.sin(yaw) * lane, middle[i].z + Math.cos(yaw) * lane, 0, whole);
    return { mark: { ...middle[i], yaw }, s };
  });
  const laps = whole < 470 ? 2 : 1;
  return {
    lap: whole, laps, length: whole * laps, nearest,
    flags: ends.map((e) => e.mark),
    at(s, side, out) {
      const u = s / step;
      const i = Math.floor(u);
      const k = u - i;
      const y0 = yawAt(i);
      const y1 = yawAt(i + 1);
      const a = wrap(i);
      const b = wrap(i + 1);
      out.yaw = y0 + Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)) * k;
      out.x = x[a] + (x[b] - x[a]) * k - Math.cos(out.yaw) * side;
      out.z = z[a] + (z[b] - z[a]) * k + Math.sin(out.yaw) * side;
      return out;
    },
    bend(s) {
      const on = ((s % whole) + whole) % whole;
      return Math.min(...ends.map((e) => Math.min(Math.abs(on - e.s), whole - Math.abs(on - e.s))));
    },
  };
}
