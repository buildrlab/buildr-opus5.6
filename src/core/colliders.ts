import type { Collider } from './types';

const CELL = 16;

/** Buildings, walls and boulders in a grid, so each query only looks at what is close. */
export class ColliderIndex {
  private cells = new Map<number, Collider[]>();
  private static readonly none: Collider[] = [];

  constructor(colliders: Collider[]) {
    this.add(colliders);
  }

  add(colliders: Collider[]): void {
    for (const c of colliders) {
      const reach = c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz);
      const x0 = Math.floor((c.x - reach - 1) / CELL);
      const x1 = Math.floor((c.x + reach + 1) / CELL);
      const z0 = Math.floor((c.z - reach - 1) / CELL);
      const z1 = Math.floor((c.z + reach + 1) / CELL);
      for (let i = x0; i <= x1; i++) {
        for (let j = z0; j <= z1; j++) {
          const key = this.key(i, j);
          const list = this.cells.get(key);
          if (list) list.push(c);
          else this.cells.set(key, [c]);
        }
      }
    }
  }

  /** Forgets everything it knew. */
  clear(): void {
    this.cells.clear();
  }

  private key(i: number, j: number): number {
    return (i + 4096) * 8192 + (j + 4096);
  }

  near(x: number, z: number): Collider[] {
    return this.cells.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? ColliderIndex.none;
  }

  /** Highest top under (x, z) that is no higher than `limit`; -Infinity if there is none. */
  topAt(x: number, z: number, limit: number): number {
    let top = -Infinity;
    for (const c of this.near(x, z)) {
      if (c.y1 <= limit && c.y1 > top && contains(c, x, z, 0)) top = c.y1;
    }
    return top;
  }

  /** Highest top at (x, z) whatever its height, or -Infinity. */
  roofAt(x: number, z: number): number {
    return this.topAt(x, z, Infinity);
  }

  /** Pushes `p` out of anything it overlaps between feet and head. Returns true if it touched something. */
  resolve(p: { x: number; y: number; z: number }, r: number, height: number, step: number): boolean {
    let hit = false;
    for (const c of this.near(p.x, p.z)) {
      if (p.y + step >= c.y1 || p.y + height <= c.y0) continue;
      if (c.kind === 'cylinder') {
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + r;
        if (d < min) {
          const k = d > 1e-4 ? min / d : 0;
          p.x = c.x + (k ? dx * k : min);
          p.z = c.z + dz * k;
          hit = true;
        }
      } else {
        const s = Math.sin(c.yaw);
        const o = Math.cos(c.yaw);
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        // Into the box's own frame: local x runs along (cos, -sin), local z along (sin, cos).
        const lx = dx * o - dz * s;
        const lz = dx * s + dz * o;
        const ex = c.hx + r - Math.abs(lx);
        const ez = c.hz + r - Math.abs(lz);
        if (ex > 0 && ez > 0) {
          let nx = lx;
          let nz = lz;
          if (ex < ez) nx = Math.sign(lx || 1) * (c.hx + r);
          else nz = Math.sign(lz || 1) * (c.hz + r);
          p.x = c.x + nx * o + nz * s;
          p.z = c.z - nx * s + nz * o;
          hit = true;
        }
      }
    }
    return hit;
  }

  blocks(x: number, y: number, z: number, pad: number): boolean {
    for (const c of this.near(x, z)) {
      if (y > c.y0 && y < c.y1 + pad && contains(c, x, z, pad)) return true;
    }
    return false;
  }
}

function contains(c: Collider, x: number, z: number, pad: number): boolean {
  const dx = x - c.x;
  const dz = z - c.z;
  if (c.kind === 'cylinder') return dx * dx + dz * dz < (c.r + pad) ** 2;
  const s = Math.sin(c.yaw);
  const o = Math.cos(c.yaw);
  return Math.abs(dx * o - dz * s) < c.hx + pad && Math.abs(dx * s + dz * o) < c.hz + pad;
}
