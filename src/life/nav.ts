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

export class Nav {
  private height = new Float32Array(N * N);
  private weight = new Float32Array(N * N).fill(1);
  private blocked = new Uint8Array(N * N);
  private trail = new Uint8Array(N * N);
  private heights = 0;

  constructor(private world: World) {
    for (const p of world.sites.paths) {
      for (let i = 0; i + 1 < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[i + 1];
        const n = Math.ceil(a.distanceTo(b) / 1.5);
        for (let s = 0; s <= n; s++) {
          const c = this.cell(a.x + ((b.x - a.x) * s) / n, a.z + ((b.z - a.z) * s) / n);
          if (c >= 0) this.trail[c] = 1;
        }
      }
    }
    for (const c of world.colliders) this.block(c);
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
        if (insideCollider(c, cx, cz, 0.3)) this.blocked[i] = 1;
      }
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
      this.height[i] = w.heightAt(((i % N) + 0.5) * CELL - HALF, (Math.floor(i / N) + 0.5) * CELL - HALF);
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
      if (s > 0.78 && !t) return Infinity;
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
  if (c.kind === 'cylinder') return Math.hypot(x - c.x, z - c.z) < c.r + pad;
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const dx = x - c.x;
  const dz = z - c.z;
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
  private heapK: number[] = [];
  private heapV: number[] = [];
  finished = false;
  constructor(
    private nav: Nav,
    readonly goal: THREE.Vector3,
    private sea: number,
  ) {
    const c = nav.cell(goal.x, goal.z);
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
        const d = da + this.nav.cost(a, b, i > 3, this.sea);
        if (d < this.dist[b]) {
          this.dist[b] = d;
          this.via[b] = a;
          this.push(d, b);
        }
      }
    }
  }
  /** Walking distance from here, or Infinity when it is not known (yet). */
  from(x: number, z: number): number {
    const c = this.nav.cell(x, z);
    return c < 0 ? Infinity : this.dist[c];
  }
  /** Point `ahead` metres along the way from (x, z). False when unknown. */
  along(x: number, z: number, ahead: number, out: THREE.Vector3): boolean {
    let c = this.nav.cell(x, z);
    if (c < 0 || this.dist[c] === Infinity) return false;
    let cx = x;
    let cz = z;
    let gone = 0;
    while (gone < ahead) {
      const next = this.via[c];
      if (next < 0) {
        out.copy(this.goal);
        return true;
      }
      const px = ((next % N) + 0.5) * CELL - HALF;
      const pz = (((next / N) | 0) + 0.5) * CELL - HALF;
      gone += Math.hypot(px - cx, pz - cz);
      cx = px;
      cz = pz;
      c = next;
    }
    out.set(cx, 0, cz);
    return true;
  }
}
