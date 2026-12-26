/**
 * Finding a way across the island. The dog does not cheat with straight lines:
 * a flow field is worked out from the goal over walkable ground, favouring worn
 * trails, so where he runs is where the player can walk.
 */
import * as THREE from 'three';
import type { Collider, World } from '../core/types';

const CELL = 5;
const HALF = 660;
const N = Math.ceil((HALF * 2) / CELL);

/** Walls are kept on a finer map, this many squares to a metre: doorways are narrow. */
const G = 2;
const M = HALF * 2 * G;
/** How far ahead a way round walls is looked for, in squares either side. */
const R = 28 * G;
const W = R * 2 + 1;
/** The square in the middle, where whoever is looking stands. */
const START = R * W + R;
type Spot = { x: number; z: number };

const v = new THREE.Vector3();
const square = (x: number) => Math.floor((x + HALF) * G);
const middle = (i: number) => (i + 0.5) / G - HALF;

export class Nav {
  private height = new Float32Array(N * N);
  private weight = new Float32Array(N * N).fill(1);
  private blocked = new Uint8Array(N * N);
  /** Squares with some of a house or a great rock in them, though their middles may be clear of it. */
  private beside = new Uint8Array(N * N);
  private trail = new Uint8Array(N * N);
  private heights = 0;
  private trod = new Map<number, { sum: number; n: number }>();
  private walls = new Uint8Array(M * M);

  constructor(private world: World) {
    this.read(world.sites.paths.map((p) => p.points));
  }

  /** The ground has changed under everybody: she has crossed over, or come back. */
  travel(): void {
    const { world } = this;
    this.weight.fill(1);
    for (const a of [this.blocked, this.beside, this.trail, this.walls]) a.fill(0);
    this.trod.clear();
    this.answers.length = 0;
    this.heights = 0;
    const { road } = world.where === 'mainland' ? (world.mainland ?? {}) : { road: undefined };
    this.read(world.where === 'mainland' ? (road ? [road] : []) : world.sites.paths.map((p) => p.points));
    if (world.where !== 'mainland') this.stand(this.things);
  }

  private things: { x: number; z: number; r: number }[] = [];
  /** Things people have put down on the island that the world knows nothing of: a boat on trestles, a table. */
  furnish(things: { x: number; z: number; r: number }[]): void {
    this.things = things;
    if (this.world.where !== 'mainland') this.stand(things);
  }
  private stand(things: { x: number; z: number; r: number }[]): void {
    for (const { x, z, r } of things) {
      const y = this.world.heightAt(x, z);
      this.build({ kind: 'cylinder', x, z, r, y0: y, y1: y + 1 });
    }
    this.answers.length = 0;
  }

  private read(ways: THREE.Vector3[][]): void {
    const { world } = this;
    for (const points of ways) {
      for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i];
        const b = points[i + 1];
        const n = Math.ceil(a.distanceTo(b) / 1.5);
        for (let s = 0; s <= n; s++) {
          const x = a.x + ((b.x - a.x) * s) / n;
          const z = a.z + ((b.z - a.z) * s) / n;
          const c = this.cell(x, z);
          if (c < 0) continue;
          this.trail[c] = 1;
          // Its height is that of the path, not of the bank the square's middle may lie on.
          const t = this.trod.get(c) ?? { sum: 0, n: 0 };
          t.sum += world.heightAt(x, z);
          t.n += 1;
          this.trod.set(c, t);
        }
      }
    }
    for (const c of world.colliders) {
      this.block(c);
      this.build(c);
    }
  }

  private block(c: Collider) {
    const r = c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz);
    if (r < 1.2) return;
    for (let z = c.z - r; z <= c.z + r; z += CELL * 0.5)
      for (let x = c.x - r; x <= c.x + r; x += CELL * 0.5) {
        const i = this.cell(x, z);
        if (i < 0) continue;
        const cx = ((i % N) + 0.5) * CELL - HALF;
        const cz = (Math.floor(i / N) + 0.5) * CELL - HALF;
        if (!insideCollider(c, cx, cz, 0.3)) continue;
        // A thin wall only makes a square a poor choice: the finer map knows where its gates are.
        if (c.kind === 'box' && Math.min(c.hx, c.hz) < 1) this.weight[i] = 4;
        else this.blocked[i] = 1;
      }
  }

  /** Anything too high to step over and too low to walk under. */
  private build(c: Collider) {
    const ground = this.world.heightAt(c.x, c.z);
    if (c.y1 < ground + 0.7 || c.y0 > ground + 1.4) return;
    const pad = 0.42;
    // A field wall has its gates, but nobody goes through a house, nor the walls of a room.
    const solid =
      (c.kind === 'cylinder' ? c.r : Math.min(c.hx, c.hz)) >= 1 || (c.kind === 'box' && Math.max(c.hx, c.hz) >= 1 && c.y1 > ground + 1.9);
    const r = (c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz)) + pad;
    for (let j = square(c.z - r); j <= square(c.z + r); j++)
      for (let i = square(c.x - r); i <= square(c.x + r); i++) {
        if (i < 0 || j < 0 || i >= M || j >= M) continue;
        if (!insideCollider(c, middle(i), middle(j), pad)) continue;
        if (solid) {
          this.walls[j * M + i] = 2;
          const n = this.cell(middle(i), middle(j));
          if (n >= 0) this.beside[n] = 1;
        } else this.walls[j * M + i] ||= 1;
      }
  }

  private shut(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < M && j < M && this.walls[j * M + i] > 0;
  }

  wallAt(x: number, z: number): boolean {
    return this.shut(square(x), square(z));
  }

  /** Is there a wall on the straight line? The last `spare` metres do not count: things lie against walls. */
  walled(ax: number, az: number, bx: number, bz: number, spare = 0): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    // Whoever stands against a wall is not behind it.
    for (let s = 0.8; s < d - spare; s += 0.3) {
      if (this.wallAt(ax + ((bx - ax) * s) / d, az + ((bz - az) * s) / d)) return true;
    }
    return false;
  }

  /** Can anyone simply walk there in a straight line? */
  easy(ax: number, az: number, bx: number, bz: number): boolean {
    const n = 5;
    const run = Math.hypot(bx - ax, bz - az) / n;
    let last = this.world.heightAt(ax, az);
    for (let i = 1; i <= n; i++) {
      const h = this.world.heightAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
      if (Math.abs(h - last) > run * 0.8 + 0.05) return false;
      last = h;
    }
    return !this.walled(ax, az, bx, bz);
  }

  onTrail(cell: number): boolean {
    return this.trail[cell] === 1;
  }

  private from = new Int16Array(W * W);
  private queue = new Int16Array(W * W);
  /** The last few answers: they hold until somebody has moved half a metre. */
  private answers: { key: string; way: boolean; x: number; z: number }[] = [];

  /** Through the gate and round the end of the wall: a point `ahead` metres on, or false when there is no way. */
  round(ax: number, az: number, bx: number, bz: number, ahead: number, out: THREE.Vector3): boolean {
    const key = [square(ax), square(az), square(bx), square(bz), Math.round(ahead)].join();
    let known = this.answers.find((k) => k.key === key);
    if (!known) {
      known = { key, way: this.search(ax, az, bx, bz, ahead, v), x: v.x, z: v.z };
      this.answers.push(known);
      if (this.answers.length > 4) this.answers.shift();
    }
    if (known.way) out.set(known.x, 0, known.z);
    return known.way;
  }

  /** Is any of the line in a wall, or in the room anybody needs beside one? */
  private touches(a: Spot, b: Spot): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3));
    for (let i = 0; i <= n; i++) if (this.wallAt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return true;
    return false;
  }

  /** The same way, but round whatever stands in it. A stretch with no way round that is not far longer stays as it was. */
  clear(way: Spot[]): Spot[] {
    const out = way.slice(0, 1);
    for (let i = 1; i < way.length; i++) {
      const a = out[out.length - 1];
      if (this.touches(a, way[i])) {
        let j = i;
        while (j < way.length && this.wallAt(way[j].x, way[j].z)) j++;
        const about = j < way.length ? this.detour(a, way[j]) : null;
        if (about) {
          out.push(...about);
          i = j;
        }
      }
      out.push(way[i]);
    }
    return out;
  }

  /** The corners to turn between two places, or null when it is too far about. */
  private detour(a: Spot, b: Spot): Spot[] | null {
    const end = this.flood(a.x, a.z, b.x, b.z);
    if (end < 0) return null;
    const squares: Spot[] = [b];
    for (let c = end; c !== START; c = this.from[c])
      squares.push({ x: middle(square(a.x) - R + (c % W)), z: middle(square(a.z) - R + ((c / W) | 0)) });
    squares.push(a);
    squares.reverse();
    const out: Spot[] = [];
    let long = 0;
    for (let i = 0; i < squares.length - 1;) {
      let j = squares.length - 1;
      while (j > i + 1 && this.touches(squares[i], squares[j])) j--;
      long += Math.hypot(squares[j].x - squares[i].x, squares[j].z - squares[i].z);
      if (j < squares.length - 1) out.push(squares[j]);
      i = j;
    }
    return long < Math.hypot(b.x - a.x, b.z - a.z) + 12 ? out : null;
  }

  /** Spreads out from one place until it comes to the other: the last square before it, or -1. */
  private flood(ax: number, az: number, bx: number, bz: number): number {
    const ox = square(ax) - R;
    const oz = square(az) - R;
    const { from, queue } = this;
    from.fill(-1);
    from[START] = START;
    queue[0] = START;
    for (let head = 0, tail = 1; head < tail; head++) {
      const c = queue[head];
      const i = c % W;
      const j = (c / W) | 0;
      const x = middle(ox + i);
      const z = middle(oz + j);
      if (Math.hypot(x - bx, z - bz) < 1.7 && !this.walled(x, z, bx, bz, 1)) {
        return c;
      }
      for (const [dx, dz] of SQ) {
        const u = i + dx;
        const w = j + dz;
        const n = w * W + u;
        if (u < 0 || w < 0 || u >= W || w >= W || from[n] >= 0) continue;
        // Whoever starts inside the margin of a wall may step out of it.
        if (Math.hypot(u - R, w - R) > 1.5 && this.shut(ox + u, oz + w)) continue;
        from[n] = c;
        queue[tail++] = n;
      }
    }
    return -1;
  }

  private search(ax: number, az: number, bx: number, bz: number, ahead: number, out: THREE.Vector3): boolean {
    const end = this.flood(ax, az, bx, bz);
    if (end < 0) return false;
    const { from } = this;
    const ox = square(ax) - R;
    const oz = square(az) - R;
    // Back along it: the furthest point within reach that can be walked to in a straight line.
    for (let c = end; c !== START; c = from[c]) {
      const x = middle(ox + (c % W));
      const z = middle(oz + ((c / W) | 0));
      out.set(x, 0, z);
      if (Math.hypot(x - ax, z - az) <= ahead && !this.walled(ax, az, x, z)) return true;
    }
    return true;
  }

  cell(x: number, z: number): number {
    const i = Math.floor((x + HALF) / CELL);
    const j = Math.floor((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  }

  /** Heights are read a little at a time so that start-up and play stay smooth. */
  prepare(budget: number): boolean {
    const w = this.world;
    for (; this.heights < N * N && budget > 0; this.heights++, budget--) {
      const i = this.heights;
      const t = this.trod.get(i);
      this.height[i] = t ? t.sum / t.n : w.heightAt(((i % N) + 0.5) * CELL - HALF, (Math.floor(i / N) + 0.5) * CELL - HALF);
    }
    return this.heights >= N * N;
  }

  field(goal: THREE.Vector3, sea: number): Flow {
    return new Flow(this, goal, sea);
  }

  /** The steepest metre or so on the line between two neighbouring squares, as rise over run. */
  private steepest(a: number, b: number, run: number): number {
    const ax = ((a % N) + 0.5) * CELL - HALF;
    const az = (Math.floor(a / N) + 0.5) * CELL - HALF;
    const bx = ((b % N) + 0.5) * CELL - HALF;
    const bz = (Math.floor(b / N) + 0.5) * CELL - HALF;
    let last = this.height[a];
    let most = 0;
    for (let i = 1; i <= 6; i++) {
      const h = i === 6 ? this.height[b] : this.world.heightAt(ax + ((bx - ax) * i) / 6, az + ((bz - az) * i) / 6);
      most = Math.max(most, Math.abs(h - last) / (run / 6));
      last = h;
    }
    return most;
  }

  /** Is there a house or a great rock on the straight line? The first `spare` metres of it do not count: things stand against walls. */
  housed(ax: number, az: number, bx: number, bz: number, spare = 0): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / 0.5);
    for (let i = Math.max(1, Math.ceil((spare / d) * n)); i < n; i++)
      if (this.wallKind(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) === 2) return true;
    return false;
  }
  private wallKind(x: number, z: number): number {
    const i = square(x);
    const j = square(z);
    return i >= 0 && j >= 0 && i < M && j < M ? this.walls[j * M + i] : 0;
  }

  /** Is any of a house in either of two neighbouring squares, with no worn path from one to the other? */
  tightBetween(a: number, b: number): boolean {
    return (this.beside[a] > 0 || this.beside[b] > 0) && !(this.trail[a] && this.trail[b]);
  }

  /** Cost of stepping between neighbouring cells, or Infinity. */
  cost(a: number, b: number, diagonal: boolean, sea: number): number {
    if (this.blocked[b] && !this.trail[b]) return Infinity;
    const run = diagonal ? CELL * 1.414 : CELL;
    const ha = this.height[a];
    const hb = this.height[b];
    const wet = Math.min(ha, hb) < sea - 0.7;
    let c = run;
    if (wet) {
      c *= 9;
      if (Math.max(ha, sea) - Math.max(hb, sea) > run) return Infinity;
    } else {
      const s = Math.abs(ha - hb) / run;
      const t = this.trail[a] && this.trail[b];
      // Two loops of a path can lie side by side with a crag between them.
      if (s > (t ? 1.1 : 0.78)) return Infinity;
      c *= 1 + s * s * 5;
      if (t) c *= 0.55;
      else if (s > 0.25) {
        // Middling ground from square to square can still hide a face that no one on foot gets up.
        const step = this.steepest(a, b, run);
        if (step > 0.75) c += (step - 0.75) * 110;
        if (step > 1.35) c += 400;
      }
    }
    return c * this.weight[b];
  }
}

export function insideCollider(c: Collider, x: number, z: number, pad: number): boolean {
  const dx = x - c.x;
  const dz = z - c.z;
  // nearly all of them are far away, and this says so without any trigonometry
  const far = c.kind === 'cylinder' ? c.r + pad : c.hx + c.hz + pad * 2;
  if (dx > far || dx < -far || dz > far || dz < -far) return false;
  if (c.kind === 'cylinder') return Math.hypot(dx, dz) < far;
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  return Math.abs(dx * k - dz * s) < c.hx + pad && Math.abs(dx * s + dz * k) < c.hz + pad;
}

const SQ = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** Distances to one goal, spread outwards over several frames. */
export class Flow {
  private dist = new Float32Array(N * N).fill(Infinity);
  private done = new Uint8Array(N * N);
  /** The square to go to next from each square: the one its distance was measured through. */
  private via = new Int32Array(N * N).fill(-1);
  /** The goal's own square. */
  private home: number;
  private heapK: number[] = [];
  private heapV: number[] = [];
  finished = false;
  constructor(
    private nav: Nav,
    readonly goal: THREE.Vector3,
    private sea: number,
  ) {
    const c = nav.cell(goal.x, goal.z);
    this.home = c;
    if (c >= 0) {
      this.dist[c] = 0;
      this.push(0, c);
    } else this.finished = true;
  }
  private push(k: number, v: number) {
    const K = this.heapK;
    const V = this.heapV;
    let i = K.length;
    K.push(k);
    V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p];
      V[i] = V[p];
      i = p;
    }
    K[i] = k;
    V[i] = v;
  }
  private pop(): number {
    const K = this.heapK;
    const V = this.heapV;
    const out = V[0];
    const k = K.pop()!;
    const v = V.pop()!;
    const n = K.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= k) break;
        K[i] = K[c];
        V[i] = V[c];
        i = c;
      }
      K[i] = k;
      V[i] = v;
    }
    return out;
  }
  /** Where to stand in a square: the middle of it, or the goal itself in the goal's own, whose middle can be indoors. */
  private middle(c: number): Spot {
    if (c === this.home) return this.goal;
    return { x: ((c % N) + 0.5) * CELL - HALF, z: (((c / N) | 0) + 0.5) * CELL - HALF };
  }
  /** Do some of the work. */
  grow(steps: number) {
    while (steps-- > 0) {
      if (this.heapK.length === 0) {
        this.finished = true;
        return;
      }
      const a = this.pop();
      if (this.done[a]) continue;
      this.done[a] = 1;
      const ax = a % N;
      const az = (a / N) | 0;
      const da = this.dist[a];
      for (let i = 0; i < 8; i++) {
        const x = ax + SQ[i][0];
        const z = az + SQ[i][1];
        if (x < 0 || z < 0 || x >= N || z >= N) continue;
        const b = z * N + x;
        if (this.done[b]) continue;
        let d = da + this.nav.cost(a, b, i > 3, this.sea);
        // Round the end of the house, and not from square to square across the corner of it.
        if (d < this.dist[b] && this.nav.tightBetween(a, b)) {
          const p = this.middle(a);
          const q = this.middle(b);
          if (this.nav.housed(p.x, p.z, q.x, q.z, a === this.home ? 1.2 : 0)) d += 40;
        }
        if (d < this.dist[b]) {
          this.dist[b] = d;
          this.via[b] = a;
          this.push(d, b);
        }
      }
    }
  }
  /**
   * The square to set out from. Neighbouring squares can disagree about the way, so it is the one
   * with the shortest way in all from this very spot, among those that can be walked to.
   */
  private stand(x: number, z: number): number {
    const { nav, dist } = this;
    const own = nav.cell(x, z);
    if (own < 0) return -1;
    let best = -1;
    let least = Infinity;
    for (let i = -1; i < 8; i++) {
      const c = i < 0 ? own : nav.cell(x + SQ[i][0] * CELL, z + SQ[i][1] * CELL);
      if (c < 0 || dist[c] === Infinity) continue;
      const { x: cx, z: cz } = this.middle(c);
      const away = Math.hypot(cx - x, cz - z);
      let total = dist[c] + away;
      if (total >= least || away > CELL * 1.3) continue;
      if (!nav.easy(x, z, cx, cz)) {
        // The middle of their own square may be up on a crag. That will do only for want of better.
        if (i >= 0 && best >= 0) continue;
        total += 15;
        // Never the one that is only near through the wall of a house.
        if (nav.housed(cx, cz, x, z, c === this.home ? 1.2 : 0)) total += 60;
        if (total >= least) continue;
      }
      best = c;
      least = total;
    }
    return best;
  }
  /** Walking distance from here, or Infinity when it is not known (yet). */
  from(x: number, z: number): number {
    const c = this.stand(x, z);
    return c < 0 ? Infinity : this.dist[c];
  }
  /** All of the way from here, a square at a time. Empty when it is not known. */
  path(x: number, z: number): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    for (let c = this.stand(x, z); c >= 0; c = this.via[c]) out.push(c === this.home ? { x: this.goal.x, z: this.goal.z } : this.middle(c));
    return out;
  }
  /** The same way, round whatever stands in it. */
  clear(way: { x: number; z: number }[]): { x: number; z: number }[] {
    return this.nav.clear(way);
  }
  /** True when the last answer from `along` led round a wall, and corners must not be cut. */
  tight = false;
  /** Point `ahead` metres along the way from (x, z). False when unknown. */
  along(x: number, z: number, ahead: number, out: THREE.Vector3): boolean {
    const { nav, goal } = this;
    let c = this.stand(x, z);
    this.tight = false;
    if (c < 0) return false;
    if (Math.hypot(goal.x - x, goal.z - z) < CELL * 1.5 && nav.easy(x, z, goal.x, goal.z)) {
      out.copy(goal);
      return true;
    }
    // Where the way leads, and where it comes out behind the last wall in sight.
    let px = x;
    let pz = z;
    let gone = 0;
    let found = false;
    let walled = false;
    let beyondX = 0;
    let beyondZ = 0;
    for (let i = 0; i < 9 || !found; i++) {
      const next = this.via[c];
      const last = next < 0;
      const qx = last ? goal.x : ((next % N) + 0.5) * CELL - HALF;
      const qz = last ? goal.z : (((next / N) | 0) + 0.5) * CELL - HALF;
      // The worn paths have their own gates.
      const trusted = !last && nav.onTrail(c) && nav.onTrail(next);
      if (Math.hypot(qx - x, qz - z) < 20 && !trusted && (nav.walled(px, pz, qx, qz, last ? 1 : 0) || (!last && nav.wallAt(qx, qz)))) {
        walled = true;
        beyondX = NaN;
      }
      if (walled && Number.isNaN(beyondX) && (last || !nav.wallAt(qx, qz))) {
        beyondX = qx;
        beyondZ = qz;
      }
      gone += Math.hypot(qx - px, qz - pz);
      if (!found && (last || gone >= ahead)) {
        found = true;
        if (last) out.copy(goal);
        else out.set(qx, 0, qz);
      }
      px = qx;
      pz = qz;
      c = next;
      if (last) break;
    }
    if (walled && !Number.isNaN(beyondX)) this.tight = nav.round(x, z, beyondX, beyondZ, ahead, out);
    return true;
  }
}
