/**
 * A small sheet of cloth: points and threads, pushed by wind, hung from a body
 * and kept out of it by a few capsules. Used for the coat skirts, the cape and
 * the sail.
 */
import * as THREE from 'three';

export interface Capsule {
  a: THREE.Vector3;
  b: THREE.Vector3;
  ra: number;
  rb: number;
}

const d = new THREE.Vector3();
const n = new THREE.Vector3();

export class Cloth {
  readonly geometry = new THREE.BufferGeometry();
  readonly p: Float32Array;
  private q: Float32Array;
  private inv: Float32Array;
  private links: Uint16Array;
  private rest: Float32Array;
  private stiff: Float32Array;
  private acc = 0;
  private fresh = true;
  readonly capsules: Capsule[] = [];
  readonly wind = new THREE.Vector3();
  gust = 0;
  time = 0;
  drag = 0.985;
  gravity = -9.5;
  /** Pull towards the hanging shape, 0..1 per step. */
  shape = 0.02;
  /** How much less the free edge is held to that shape than the pinned one, 0..1: what lets a hem swing. */
  loose = 0;
  floor = -1e9;
  /** How much of the wearer's own rise and fall the cloth shares, 0..1. The rest is left as flutter. */
  carry = 0;
  /** How far the free edge may fly above where it hangs, in metres. */
  rise = Infinity;
  private seat = 0;
  /** Hanging shape in world space, refreshed by the owner every frame. */
  readonly goal: Float32Array;

  constructor(
    readonly cols: number,
    readonly rows: number,
    readonly closed: boolean,
    /** Rest positions, row by row from the pinned edge. */
    rest: Float32Array,
    pinnedRows = 1,
  ) {
    const count = cols * rows;
    this.p = rest.slice();
    this.q = rest.slice();
    this.goal = rest.slice();
    this.inv = new Float32Array(count).fill(1);
    for (let i = 0; i < cols * pinnedRows; i++) this.inv[i] = 0;
    const links: number[] = [];
    const stiff: number[] = [];
    const link = (a: number, b: number, s: number) => {
      links.push(a, b);
      stiff.push(s);
    };
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const c1 = closed ? (c + 1) % cols : c + 1;
        const c2 = closed ? (c + 2) % cols : c + 2;
        if (c1 < cols) link(i, r * cols + c1, 1);
        if (r + 1 < rows) link(i, i + cols, 1);
        if (c1 < cols && r + 1 < rows) {
          link(i, (r + 1) * cols + c1, 0.6);
          link(r * cols + c1, i + cols, 0.6);
        }
        if (r + 2 < rows) link(i, i + 2 * cols, 0.25);
        if (c2 < cols && (closed || c + 2 < cols)) link(i, r * cols + c2, 0.2);
      }
    this.links = new Uint16Array(links);
    this.stiff = new Float32Array(stiff);
    this.rest = new Float32Array(stiff.length);
    for (let i = 0; i < stiff.length; i++) {
      const a = links[i * 2] * 3;
      const b = links[i * 2 + 1] * 3;
      this.rest[i] = Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]);
    }
    const idx: number[] = [];
    for (let r = 0; r + 1 < rows; r++)
      for (let c = 0; c < (closed ? cols : cols - 1); c++) {
        const a = r * cols + c;
        const b = r * cols + ((c + 1) % cols);
        idx.push(a, a + cols, b, b, a + cols, b + cols);
      }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setIndex(idx);
  }

  /** A finer sheet drawn over the simulated one, and kept up with it. */
  sheet: Sheet | null = null;

  /** Snap to the goal shape, after a jump cut. */
  reset() {
    this.fresh = true;
  }

  update(dt: number) {
    const { p, q, goal, inv } = this;
    if (this.fresh) {
      p.set(goal);
      q.set(goal);
      this.fresh = false;
      this.seat = goal[1];
    }
    if (this.carry > 0) {
      const dy = (goal[1] - this.seat) * this.carry;
      this.seat = goal[1];
      for (let i = 0; i < inv.length; i++) {
        if (inv[i] === 0) continue;
        p[i * 3 + 1] += dy;
        q[i * 3 + 1] += dy;
      }
    }
    this.acc = Math.min(this.acc + dt, 0.05);
    const h = 1 / 60;
    let steps = 0;
    while (this.acc >= h * 0.999) {
      this.acc -= h;
      steps++;
    }
    const count = this.cols * this.rows;
    for (let s = 0; s < steps; s++) {
      this.time += h;
      const f = (s + 1) / steps;
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        if (inv[i] === 0) {
          for (let a = 0; a < 3; a++) p[k + a] += (goal[k + a] - p[k + a]) * (s === steps - 1 ? 1 : f);
          continue;
        }
        const x = p[k];
        const y = p[k + 1];
        const z = p[k + 2];
        // rippling wind: a gust front travelling through the cloth
        const w = this.wind;
        const ripple = 1 + (0.45 + this.gust * 0.6) * Math.sin(this.time * 8.5 + x * 5 + z * 5 + y * 6);
        const lift = this.gust * 2.2 * Math.sin(this.time * 11 + y * 9 + x * 3);
        p[k] = x + (x - q[k]) * this.drag + w.x * ripple * h * h * 9;
        p[k + 1] = y + (y - q[k + 1]) * this.drag + (this.gravity + lift + (Math.abs(w.x) + Math.abs(w.z)) * 1.6) * h * h;
        p[k + 2] = z + (z - q[k + 2]) * this.drag + w.z * ripple * h * h * 9;
        q[k] = x;
        q[k + 1] = y;
        q[k + 2] = z;
        const sh = this.shape * (1 - (this.loose * Math.floor(i / this.cols)) / (this.rows - 1));
        for (let a = 0; a < 3; a++) p[k + a] += (goal[k + a] - p[k + a]) * sh;
      }
      for (let it = 0; it < 3; it++) {
        this.relax();
        this.collide();
      }
      if (this.rise < Infinity) this.settle();
    }
    this.normals();
    if (this.sheet) return this.sheet.update();
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }

  /** Keeps a coat from blowing over its wearer's head. */
  private settle() {
    const { p, q, goal, inv, cols, rows } = this;
    for (let i = cols; i < inv.length; i++) {
      if (inv[i] === 0) continue;
      const k = i * 3 + 1;
      const most = goal[k] + (this.rise * Math.floor(i / cols)) / (rows - 1);
      if (p[k] <= most) continue;
      p[k] = most;
      q[k] = most;
    }
  }

  private relax() {
    const { p, inv, links, rest, stiff } = this;
    for (let i = 0; i < stiff.length; i++) {
      const ia = links[i * 2];
      const ib = links[i * 2 + 1];
      const wa = inv[ia];
      const wb = inv[ib];
      const w = wa + wb;
      if (w === 0) continue;
      const a = ia * 3;
      const b = ib * 3;
      const x = p[b] - p[a];
      const y = p[b + 1] - p[a + 1];
      const z = p[b + 2] - p[a + 2];
      const l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
      const k = ((l - rest[i]) / l / w) * stiff[i];
      p[a] += x * k * wa;
      p[a + 1] += y * k * wa;
      p[a + 2] += z * k * wa;
      p[b] -= x * k * wb;
      p[b + 1] -= y * k * wb;
      p[b + 2] -= z * k * wb;
    }
  }

  private collide() {
    const { p, inv } = this;
    const count = this.cols * this.rows;
    for (const c of this.capsules) {
      d.subVectors(c.b, c.a);
      const bb = d.lengthSq() || 1e-9;
      for (let i = this.cols; i < count; i++) {
        if (inv[i] === 0) continue;
        const k = i * 3;
        const x = p[k] - c.a.x;
        const y = p[k + 1] - c.a.y;
        const z = p[k + 2] - c.a.z;
        let t = (x * d.x + y * d.y + z * d.z) / bb;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        n.set(x - d.x * t, y - d.y * t, z - d.z * t);
        const r = c.ra + (c.rb - c.ra) * t;
        const l2 = n.lengthSq();
        if (l2 < r * r && l2 > 1e-10) {
          const l = Math.sqrt(l2);
          const m = (r - l) / l;
          p[k] += n.x * m;
          p[k + 1] += n.y * m;
          p[k + 2] += n.z * m;
        }
      }
    }
    for (let i = 0; i < count; i++) if (inv[i] > 0 && p[i * 3 + 1] < this.floor) p[i * 3 + 1] = this.floor;
  }

  private normals() {
    lie(this.p, this.geometry.attributes.normal.array as Float32Array, this.cols, this.rows, this.closed);
  }
}

/** The normals of a sheet of points. */
function lie(p: Float32Array, N: Float32Array, cols: number, rows: number, closed: boolean) {
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const l = closed ? (c + cols - 1) % cols : Math.max(0, c - 1);
      const e = closed ? (c + 1) % cols : Math.min(cols - 1, c + 1);
      const u = Math.max(0, r - 1);
      const o = Math.min(rows - 1, r + 1);
      const a = (r * cols + l) * 3;
      const b = (r * cols + e) * 3;
      const f = (u * cols + c) * 3;
      const g = (o * cols + c) * 3;
      const x1 = p[b] - p[a];
      const y1 = p[b + 1] - p[a + 1];
      const z1 = p[b + 2] - p[a + 2];
      const x2 = p[g] - p[f];
      const y2 = p[g + 1] - p[f + 1];
      const z2 = p[g + 2] - p[f + 2];
      const nx = y2 * z1 - z2 * y1;
      const ny = z2 * x1 - x2 * z1;
      const nz = x2 * y1 - y2 * x1;
      const m = Math.hypot(nx, ny, nz) || 1;
      const k = (r * cols + c) * 3;
      N[k] = nx / m;
      N[k + 1] = ny / m;
      N[k + 2] = nz / m;
    }
}

/**
 * What is seen of a cloth: `n` times as many points each way, on a smooth curve through the simulated ones, with
 * pleats too fine to simulate standing off it. `pleat` gives their height in metres at u round and v down, 0..1.
 */
export class Sheet {
  readonly geometry = new THREE.BufferGeometry();
  readonly cols: number;
  readonly rows: number;
  private mid: Float32Array;
  private off: Float32Array;
  private across: { at: Uint16Array; k: Float32Array };
  private down: { at: Uint16Array; k: Float32Array };

  constructor(
    private of: Cloth,
    n: number,
    pleat: (u: number, v: number) => number,
  ) {
    const { cols, rows, closed } = of;
    this.cols = closed ? cols * n : (cols - 1) * n + 1;
    this.rows = (rows - 1) * n + 1;
    const curve = (count: number, from: number, round: boolean) => {
      const at = new Uint16Array(count * 4);
      const k = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const a = Math.floor(i / n);
        const t = i / n - a;
        const t2 = t * t;
        const t3 = t2 * t;
        const w = [-0.5 * t + t2 - 0.5 * t3, 1 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3];
        for (let j = 0; j < 4; j++) {
          const c = a + j - 1;
          at[i * 4 + j] = round ? (c + from) % from : Math.max(0, Math.min(from - 1, c));
          k[i * 4 + j] = w[j];
        }
      }
      return { at, k };
    };
    this.across = curve(this.cols, cols, closed);
    this.down = curve(this.rows, rows, false);
    this.mid = new Float32Array(this.cols * rows * 6);
    const count = this.cols * this.rows;
    this.off = new Float32Array(count);
    const cut = new Float32Array(count * 2);
    const colour = of.geometry.attributes.color as THREE.BufferAttribute | undefined;
    const tint = new Float32Array(count * 3);
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        const u = c / (closed ? this.cols : this.cols - 1);
        const v = r / (this.rows - 1);
        cut[i * 2] = u;
        cut[i * 2 + 1] = v;
        this.off[i] = pleat(u, v);
        const near = Math.round(r / n) * cols + (Math.round(c / n) % cols);
        for (let a = 0; a < 3; a++) tint[i * 3 + a] = colour ? colour.array[near * 3 + a] : 1;
      }
    const idx: number[] = [];
    for (let r = 0; r + 1 < this.rows; r++)
      for (let c = 0; c < (closed ? this.cols : this.cols - 1); c++) {
        const a = r * this.cols + c;
        const b = r * this.cols + ((c + 1) % this.cols);
        idx.push(a, a + this.cols, b, b, a + this.cols, b + this.cols);
      }
    const g = this.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCut', new THREE.BufferAttribute(cut, 2));
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    g.setIndex(idx);
    of.sheet = this;
  }

  update(): void {
    const { of, cols, rows, mid, across, down, off } = this;
    const from = of.p;
    const lean = of.geometry.attributes.normal.array as Float32Array;
    for (let r = 0; r < of.rows; r++)
      for (let c = 0; c < cols; c++) {
        const o = (r * cols + c) * 6;
        mid[o] = mid[o + 1] = mid[o + 2] = mid[o + 3] = mid[o + 4] = mid[o + 5] = 0;
        for (let j = 0; j < 4; j++) {
          const k = across.k[c * 4 + j];
          const i = (r * of.cols + across.at[c * 4 + j]) * 3;
          mid[o] += from[i] * k;
          mid[o + 1] += from[i + 1] * k;
          mid[o + 2] += from[i + 2] * k;
          mid[o + 3] += lean[i] * k;
          mid[o + 4] += lean[i + 1] * k;
          mid[o + 5] += lean[i + 2] * k;
        }
      }
    const P = this.geometry.attributes.position.array as Float32Array;
    for (let r = 0; r < rows; r++) {
      const a = down.at[r * 4] * cols;
      const b = down.at[r * 4 + 1] * cols;
      const c = down.at[r * 4 + 2] * cols;
      const d = down.at[r * 4 + 3] * cols;
      const ka = down.k[r * 4];
      const kb = down.k[r * 4 + 1];
      const kc = down.k[r * 4 + 2];
      const kd = down.k[r * 4 + 3];
      for (let i = 0; i < cols; i++) {
        const o = (r * cols + i) * 3;
        const h = off[r * cols + i];
        for (let x = 0; x < 3; x++) {
          const ia = (a + i) * 6 + x;
          const ib = (b + i) * 6 + x;
          const ic = (c + i) * 6 + x;
          const id = (d + i) * 6 + x;
          P[o + x] =
            mid[ia] * ka +
            mid[ib] * kb +
            mid[ic] * kc +
            mid[id] * kd +
            h * (mid[ia + 3] * ka + mid[ib + 3] * kb + mid[ic + 3] * kc + mid[id + 3] * kd);
        }
      }
    }
    lie(P, this.geometry.attributes.normal.array as Float32Array, cols, rows, of.closed);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }
}
