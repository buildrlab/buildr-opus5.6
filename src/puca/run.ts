/** Where the Púca runs: once round the mountain and back to its hill, over whatever is in the way. */
import { angleTo, clamp, lerp, smooth } from '../core/math';
import type { World } from '../core/types';

/** Bearings round the mountain, and how near and how far from its top the run may go. */
const TURNS = 168;
const NEAR = 120;
const FAR = 430;
const RING = 5;
const RINGS = Math.floor((FAR - NEAR) / RING) + 1;
/** Out towards the cliffs and in again under the crags: the distance from the top it would like to keep, and by how much that swings. */
const BEST = 222;
const SWING = 62;
const STEP = 2;
/** How far in front of a bank or a pool, and behind it, there is room to gather and to land. */
const ROOM = 15;

export interface Mark {
  x: number;
  z: number;
  yaw: number;
}
/** Something to leap. `s` is its middle, `long` how much of the way it takes up. */
export interface Hazard {
  kind: 'bank' | 'pool' | 'hollow' | 'cove';
  s: number;
  side: number;
  long: number;
}
export interface Light {
  s: number;
  /** Metres to the right of the way, and above the ground or the line from edge to edge. */
  side: number;
  up: number;
  x: number;
  y: number;
  z: number;
}

export interface Land extends Pick<World, 'heightAt' | 'sites' | 'colliders'> {
  /** Stands of trees. */
  groves: { x: number; z: number; r: number }[];
}

/**
 * Tall walls and houses. Trees, loose rock and low walls fall a little differently at each level of detail,
 * and the run has to be the same on every machine for its times to mean anything, so it is laid by these alone.
 */
const tall = (land: Land) => [
  ...land.colliders
    .filter((c) => (c.kind === 'box' || c.r > 2.5) && c.y1 - land.heightAt(c.x, c.z) > 2.1)
    .map((c) => ({ x: c.x, z: c.z, r: c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz) })),
  ...land.groves,
];

export class Run {
  readonly length: number;
  readonly hazards: Hazard[] = [];
  readonly lights: Light[] = [];
  private x: number[] = [];
  private z: number[] = [];
  private step: number;
  private n: number;

  constructor(
    private land: Land,
    way: { x: number; z: number }[],
    random: () => number,
  ) {
    this.walls = tall(land);
    this.spread(way);
    this.n = this.x.length;
    this.length = this.n * STEP;
    this.step = this.evened;
    this.length = this.n * this.step;
    this.dress(random);
  }
  private evened = STEP;
  private walls: { x: number; z: number; r: number }[];

  /** The same loop with its points evenly spaced. */
  private spread(way: { x: number; z: number }[]): void {
    let whole = 0;
    way.forEach((p, i) => {
      const q = way[(i + 1) % way.length];
      whole += Math.hypot(q.x - p.x, q.z - p.z);
    });
    const n = Math.round(whole / STEP);
    const step = (this.evened = whole / n);
    let left = 0;
    way.forEach((p, i) => {
      const q = way[(i + 1) % way.length];
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      for (; left < d && this.x.length < n; left += step) {
        this.x.push(p.x + ((q.x - p.x) * left) / d);
        this.z.push(p.z + ((q.z - p.z) * left) / d);
      }
      left -= d;
    });
  }

  private wrap(i: number): number {
    return ((i % this.n) + this.n) % this.n;
  }
  private yawAt(i: number): number {
    return Math.atan2(this.x[this.wrap(i + 2)] - this.x[this.wrap(i - 2)], this.z[this.wrap(i + 2)] - this.z[this.wrap(i - 2)]);
  }

  /** `s` metres from the start, `side` metres to the right of the way. */
  at(s: number, side: number, out: Mark): Mark {
    const u = s / this.step;
    const i = Math.floor(u);
    const k = u - i;
    const y0 = this.yawAt(i);
    const a = this.wrap(i);
    const b = this.wrap(i + 1);
    out.yaw = y0 + angleTo(y0, this.yawAt(i + 1)) * k;
    out.x = lerp(this.x[a], this.x[b], k) - Math.cos(out.yaw) * side;
    out.z = lerp(this.z[a], this.z[b], k) + Math.sin(out.yaw) * side;
    return out;
  }

  /** The nearest point of the way between `from` and `to`, and how far to its right (x, z) is. */
  nearest(x: number, z: number, from: number, to: number, out: { s: number; side: number }): void {
    let least = Infinity;
    for (let i = Math.floor(from / this.step); i <= Math.ceil(to / this.step); i++) {
      const a = this.wrap(i);
      const b = this.wrap(i + 1);
      const dx = this.x[b] - this.x[a];
      const dz = this.z[b] - this.z[a];
      const k = clamp(((x - this.x[a]) * dx + (z - this.z[a]) * dz) / (dx * dx + dz * dz));
      const ox = x - this.x[a] - dx * k;
      const oz = z - this.z[a] - dz * k;
      const d = Math.hypot(ox, oz);
      if (d >= least) continue;
      least = d;
      out.s = (i + k) * this.step;
      out.side = ox * -dz + oz * dx > 0 ? d : -d;
    }
  }

  private heights: number[] = [];
  /** Height of the ground `s` metres along. */
  height(s: number): number {
    const u = s / this.step;
    const i = Math.floor(u);
    return lerp(this.heights[this.wrap(i)], this.heights[this.wrap(i + 1)], u - i);
  }
  /** Most the way turns over the stretch, in radians. */
  private bend(from: number, to: number): number {
    const y0 = this.yawAt(Math.round(from / this.step));
    let most = 0;
    for (let s = from; s <= to; s += 4) most = Math.max(most, Math.abs(angleTo(y0, this.yawAt(Math.round(s / this.step)))));
    return most;
  }
  /** How far the ground strays from a straight line over the stretch, and across it. */
  private rough(s: number, half: number): number {
    const a = this.height(s - half);
    const b = this.height(s + half);
    let worst = Math.abs(b - a) * 0.5;
    const m = { x: 0, z: 0, yaw: 0 };
    for (let d = -half; d <= half; d += 3) {
      const line = lerp(a, b, (d + half) / (half * 2));
      for (const side of [-6, 0, 6]) {
        this.at(s + d, side, m);
        worst = Math.max(worst, Math.abs(this.land.heightAt(m.x, m.z) - line));
      }
    }
    return worst;
  }

  /** Anything built within reach of a leap in the middle of `s`. */
  private blocked(s: number, half: number): boolean {
    const m = { x: 0, z: 0, yaw: 0 };
    for (let d = -half; d <= half; d += 5) {
      this.at(s + d, 0, m);
      if (this.walls.some((c) => Math.hypot(c.x - m.x, c.z - m.z) < c.r + 11)) return true;
    }
    return false;
  }

  /** Finds the leaps the land has already, makes the rest, and hangs the lights. */
  private dress(random: () => number): void {
    this.heights = this.x.map((x, i) => this.land.heightAt(x, this.z[i]));
    const { length } = this;
    const free = (s: number, room: number) => this.hazards.every((h) => Math.abs(h.s - s) > room);
    // Water first, then hollows: gaps whose far side is no higher than a leap can reach.
    for (let s = 60; s < length - 60; s += 2) {
      if (this.height(s) > 0.2) continue;
      let to = s;
      while (this.height(to) <= 0.2 && to < length - 40) to += 2;
      if (to - s >= 5 && to - s <= 24) this.hazards.push({ kind: 'cove', s: (s + to) / 2, side: 0, long: to - s });
      s = to;
    }
    const hollows: { s: number; long: number; deep: number }[] = [];
    for (let s = 70; s < length - 70; s += 4)
      for (const long of [16, 20, 24]) {
        const a = this.height(s - long / 2);
        const b = this.height(s + long / 2);
        if (b - a > 1.5 || a - b > 7) continue;
        let deep = 0;
        for (let d = -long / 2 + 3; d <= long / 2 - 3; d += 2) deep = Math.max(deep, lerp(a, b, d / long + 0.5) - this.height(s + d));
        if (deep > 1.7 && this.bend(s - 26, s + 22) < 0.42 && !this.blocked(s, long / 2 + 8)) hollows.push({ s, long, deep });
      }
    hollows.sort((a, b) => b.deep - a.deep);
    for (const { s, long } of hollows) if (this.hazards.length < 4 && free(s, 130)) this.hazards.push({ kind: 'hollow', s, side: 0, long });
    // Then its own: a bank or a bog pool wherever there is flat, straight going and nothing else to do.
    const want = Math.min(8, Math.round(length / 180));
    for (let tries = 0; tries < 4 && this.hazards.length < want; tries++) {
      let best = -1;
      let worth = Infinity;
      for (let s = 80; s < length - 75; s += 4) {
        const gap = Math.min(...this.hazards.map((h) => Math.abs(h.s - s)), s - 5, length - s + 15);
        if (gap < 105) continue;
        const cost = this.rough(s, 12) * 1.4 + this.bend(s - 28, s + ROOM) * 3 - Math.min(gap, 170) * 0.03 + (this.blocked(s, 14) ? 6 : 0);
        if (cost < worth) {
          worth = cost;
          best = s;
        }
      }
      if (best < 0) break;
      this.hazards.push({ kind: 'bank', s: best, side: 0, long: 1.2 });
      tries = 0;
    }
    // Bog lies on the level, so the flattest of them are pools: about half, and two at least.
    const own = this.hazards.filter((h) => h.kind === 'bank').sort((a, b) => this.rough(a.s, 9) - this.rough(b.s, 9));
    own.slice(0, Math.max(2, Math.ceil(own.length / 2))).forEach((h, i) => {
      if (i > 1 && this.rough(h.s, 9) > 1.2) return;
      h.kind = 'pool';
      h.long = 12 + random() * 4;
    });
    this.hazards.sort((a, b) => a.s - b.s);

    // A light at the top of every leap, and others between that take some steering.
    const m = { x: 0, z: 0, yaw: 0 };
    const hang = (s: number, side: number, up: number, base?: number) => {
      this.at(s, side, m);
      this.lights.push({ s, side, up, x: m.x, z: m.z, y: (base ?? this.land.heightAt(m.x, m.z)) + up });
    };
    for (const h of this.hazards) {
      const reach = h.kind === 'bank' ? 7 : h.long / 2;
      const base = Math.max((this.height(h.s - reach) + this.height(h.s + reach)) / 2, 0.4, h.kind === 'bank' ? this.height(h.s) : -99);
      hang(h.s, 0, 3.7, base);
    }
    const ends = [0, ...this.hazards.map((h) => h.s), length];
    let way = random() < 0.5 ? 1 : -1;
    for (let i = 0; i + 1 < ends.length; i++) {
      const from = ends[i] + (i ? 34 : 42);
      const to = ends[i + 1] - (i + 2 < ends.length ? 40 : 30);
      const room = to - from;
      if (room < 0) continue;
      const many = room > 95 && this.hazards.length < 7 ? 2 : 1;
      for (let k = 0; k < many; k++) {
        const s = many === 1 ? (from + to) / 2 : lerp(from, to, k);
        hang(s, this.clear(s, way * (3 + random() * 3.5)), 1.9);
        way = -way;
      }
    }
    this.lights.sort((a, b) => a.s - b.s);
  }

  /** Keeps a light out of walls and off steep sides. */
  private clear(s: number, side: number): number {
    const m = { x: 0, z: 0, yaw: 0 };
    for (const k of [1, -1, 0.5, -0.5]) {
      this.at(s, side * k, m);
      const { x, z } = m;
      if (Math.abs(this.land.heightAt(x, z) - this.height(s)) > 2.4) continue;
      if (this.walls.some((c) => Math.hypot(c.x - x, c.z - z) < 2.4 + c.r)) continue;
      return side * k;
    }
    return 0;
  }
}

/** The easiest wild way round the mountain that passes near a road, or null if the island has none. */
export function findRun(land: Land, random: () => number): Run | null {
  const top = land.sites.lighthouses.find((l) => l.id === 'summit')?.base ?? { x: 0, z: 0 };
  const place = (k: number, j: number) => {
    const a = (k / TURNS) * Math.PI * 2;
    const r = NEAR + j * RING;
    return { x: top.x + Math.sin(a) * r, z: top.z + Math.cos(a) * r };
  };
  // What each spot costs by itself: water, crags, and things standing there.
  const H = new Float32Array(TURNS * RINGS);
  const C = new Float32Array(TURNS * RINGS);
  const solid = tall(land);

  for (const c of solid) {
    const cost = 45;
    const reach = c.r + 7;
    const r = Math.hypot(c.x - top.x, c.z - top.z);
    const a = Math.atan2(c.x - top.x, c.z - top.z);
    const span = Math.ceil((reach / Math.max(60, r) / (Math.PI * 2)) * TURNS);
    const k0 = Math.round((a / (Math.PI * 2)) * TURNS);
    for (let k = k0 - span; k <= k0 + span; k++) {
      const kk = ((k % TURNS) + TURNS) % TURNS;
      for (
        let j = Math.max(0, Math.floor((r - reach - NEAR) / RING));
        j <= Math.min(RINGS - 1, Math.ceil((r + reach - NEAR) / RING));
        j++
      ) {
        const p = place(kk, j);
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d < reach + 3) C[kk * RINGS + j] = Math.min(140, C[kk * RINGS + j] + cost * (1 - Math.max(0, d - reach) / 3));
      }
    }
  }
  const phase = random() * Math.PI * 2;
  const { pitch, cottage } = land.sites;
  for (let k = 0; k < TURNS; k++)
    for (let j = 0; j < RINGS; j++) {
      const { x, z } = place(k, j);
      const h = (H[k * RINGS + j] = land.heightAt(x, z));
      let c = 0;
      if (h < 0.4) c += 26 + Math.min(4, -h) * 6;
      const across =
        Math.max(Math.abs(land.heightAt(x + 4, z) - land.heightAt(x - 4, z)), Math.abs(land.heightAt(x, z + 4) - land.heightAt(x, z - 4))) /
        8;
      c += Math.max(0, across - 0.32) ** 2 * 90;
      if (pitch && Math.hypot(x - pitch.position.x, z - pitch.position.z) < pitch.length * 0.62) c += 40;
      if (cottage && Math.hypot(x - cottage.position.x, z - cottage.position.z) < 26) c += 40;
      c += Math.abs(NEAR + j * RING - BEST - SWING * Math.sin((k / TURNS) * Math.PI * 6 + phase)) * 0.045;
      C[k * RINGS + j] += c;
    }

  const reach = 2;
  let least = Infinity;
  let way: number[] | null = null;
  const cost = new Float64Array(RINGS);
  const next = new Float64Array(RINGS);
  const from = new Int16Array(TURNS * RINGS);
  for (let start = 0; start < RINGS; start += 3) {
    cost.fill(Infinity);
    cost[start] = 0;
    for (let k = 0; k < TURNS; k++) {
      const kk = (k + 1) % TURNS;
      next.fill(Infinity);
      for (let j = 0; j < RINGS; j++) {
        if (cost[j] === Infinity) continue;
        for (let d = -reach; d <= reach; d++) {
          const i = j + d;
          if (i < 0 || i >= RINGS) continue;
          const along = Math.hypot(((NEAR + j * RING) * Math.PI * 2) / TURNS, d * RING);
          const slope = Math.abs(H[kk * RINGS + i] - H[k * RINGS + j]) / along;
          const c = cost[j] + C[kk * RINGS + i] + along * 0.05 + d * d * 0.22 + Math.max(0, slope - 0.3) ** 2 * 70;
          if (c < next[i]) {
            next[i] = c;
            from[kk * RINGS + i] = j;
          }
        }
      }
      cost.set(next);
    }
    if (cost[start] >= least) continue;
    least = cost[start];
    way = new Array<number>(TURNS);
    let j = start;
    for (let k = TURNS; k > 0; k--) {
      way[k % TURNS] = j;
      j = from[(k % TURNS) * RINGS + j];
    }
  }
  if (!way) return null;

  // The corners off it, but not so far off that it runs into what it was going round.
  let r = way.map((j) => NEAR + j * RING);
  for (let pass = 0; pass < 7; pass++) r = r.map((v, i) => (v * 2 + r[(i + TURNS - 1) % TURNS] + r[(i + 1) % TURNS]) / 4);
  const points = r.map((v, i) => {
    const a = (i / TURNS) * Math.PI * 2;
    return { x: top.x + Math.sin(a) * v, z: top.z + Math.cos(a) * v };
  });

  // It waits where a road comes near, on high ground with a level place to stand.
  let first = 0;
  let worth = -Infinity;
  points.forEach((p, i) => {
    let road = Infinity;
    for (const path of land.sites.paths) for (const q of path.points) road = Math.min(road, Math.hypot(q.x - p.x, q.z - p.z));
    const h = land.heightAt(p.x, p.z);
    const lean =
      Math.hypot(land.heightAt(p.x + 3, p.z) - land.heightAt(p.x - 3, p.z), land.heightAt(p.x, p.z + 3) - land.heightAt(p.x, p.z - 3)) / 6;
    let above = 0;
    for (let a = 0; a < 6.2; a += 0.7) above += h - land.heightAt(p.x + Math.sin(a) * 28, p.z + Math.cos(a) * 28);
    const near = solid.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r + 6) ? 12 : 0;
    const w = clamp(above / 9, -4, 5) - Math.abs(road - 16) * 0.16 - lean * 22 - near - (h < 6 ? 8 : 0) - smooth((road - 40) / 40) * 10;
    if (w > worth) {
      worth = w;
      first = i;
    }
  });
  // Whichever way round has the first long stretch going down.
  const ahead = (d: number) => land.heightAt(points[(first + d + TURNS) % TURNS].x, points[(first + d + TURNS) % TURNS].z);
  const turn = ahead(9) <= ahead(-9) ? 1 : -1;
  const loop = points.map((_, i) => points[(((first + i * turn) % TURNS) + TURNS) % TURNS]);
  return new Run(land, loop, random);
}
