/** Where on this island each of them would choose to be. */
import * as THREE from 'three';
import type { Collider, World } from '../../core/types';
import { insideCollider } from '../nav';

export interface Place {
  at: THREE.Vector3;
  yaw: number;
  /** Height of what they lean on, above the ground they stand on. */
  top?: number;
  /** The middle of what they work at. */
  mid?: THREE.Vector3;
}

/** A trail that somebody walks up and down, a little to one side so that others can pass. */
export class Way {
  readonly length: number;
  private at: number[] = [0];
  constructor(private points: THREE.Vector3[]) {
    let s = 0;
    for (let i = 1; i < points.length; i++) this.at.push((s += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)));
    this.length = s;
  }
  /** Fills `out` with x and z and returns which way the trail runs there. */
  put(s: number, side: number, out: THREE.Vector3): number {
    const { points, at } = this;
    s = Math.max(0, Math.min(this.length - 0.01, s));
    let i = 1;
    while (i < at.length - 1 && at[i] < s) i++;
    const a = points[i - 1];
    const b = points[i];
    const k = (s - at[i - 1]) / Math.max(1e-4, at[i] - at[i - 1]);
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    out.x = a.x + (b.x - a.x) * k + Math.cos(yaw) * side;
    out.z = a.z + (b.z - a.z) * k - Math.sin(yaw) * side;
    return yaw;
  }
  /** How far along the trail is nearest to a point, and in `off` how far away that is. */
  nearest(x: number, z: number): { s: number; off: number } {
    let best = { s: 0, off: Infinity };
    const p = new THREE.Vector3();
    for (let s = 0; s < this.length; s += 1.5) {
      this.put(s, 0, p);
      const off = Math.hypot(p.x - x, p.z - z);
      if (off < best.off) best = { s, off };
    }
    return best;
  }
}

export class Spots {
  readonly ways: Way[];
  private solid: Collider[];
  private houses: Collider[];
  constructor(private world: World) {
    this.ways = world.sites.paths.map((p) => new Way(p.points));
    this.solid = world.colliders;
    this.houses = this.solid.filter((c) => c.kind === 'box' && Math.min(c.hx, c.hz) > 1.5 && c.y1 - world.heightAt(c.x, c.z) > 2);
  }

  clear(x: number, z: number, y: number, pad: number, but?: Collider): boolean {
    for (const c of this.solid) {
      if (c === but || c.y0 > y + 1.8 || c.y1 < y + 0.15) continue;
      if (insideCollider(c, x, z, pad)) return false;
    }
    return true;
  }
  offTrail(x: number, z: number): number {
    let d = Infinity;
    for (const p of this.world.sites.paths)
      for (let i = 1; i < p.points.length; i++) {
        const a = p.points[i - 1];
        const b = p.points[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
        d = Math.min(d, Math.hypot(a.x + dx * t - x, a.z + dz * t - z));
      }
    return d;
  }
  tilt(x: number, z: number, r = 0.7): number {
    const h = this.world.heightAt;
    return Math.max(Math.abs(h(x + r, z) - h(x - r, z)), Math.abs(h(x, z + r) - h(x, z - r))) / (2 * r);
  }

  /** How far it is to the nearest wall, gate or house, and to the nearest house; no more than is worth knowing. */
  beside(x: number, z: number, y: number): { near: number; house: number } {
    const out = { near: 99, house: 99 };
    for (const c of this.solid) {
      if (c.kind !== 'box' || c.y1 < y + 0.6 || c.y0 > y + 1 || Math.hypot(c.x - x, c.z - z) > 24) continue;
      const cos = Math.cos(c.yaw);
      const sin = Math.sin(c.yaw);
      const dx = x - c.x;
      const dz = z - c.z;
      const d = Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin) - c.hx), Math.max(0, Math.abs(dx * sin + dz * cos) - c.hz));
      out.near = Math.min(out.near, d);
      if (this.houses.includes(c)) out.house = Math.min(out.house, d);
    }
    return out;
  }
  /** Is there a hill or a house between the eye and somebody who stands there? */
  hidden(eye: THREE.Vector3, at: THREE.Vector3): boolean {
    const far = Math.hypot(at.x - eye.x, at.z - eye.z);
    const n = Math.min(40, Math.ceil(far / 1.8));
    const top = at.y + 1.95;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const x = eye.x + (at.x - eye.x) * k;
      const z = eye.z + (at.z - eye.z) * k;
      const y = eye.y + (top - eye.y) * k;
      if (this.world.heightAt(x, z) > y + 0.25) return true;
      for (const c of this.houses) if (c.y1 > y + 0.1 && c.y0 < y && insideCollider(c, x, z, -0.35)) return true;
    }
    return false;
  }

  /** The best level, open bit of ground in a ring, near a trail but not on it. `score` is lower for better. */
  open(
    c: { x: number; z: number },
    near: number,
    far: number,
    room: number,
    score: (x: number, z: number, y: number) => number,
  ): THREE.Vector3 {
    const best = new THREE.Vector3(c.x, this.world.heightAt(c.x, c.z), c.z);
    let least = Infinity;
    for (let r = near; r <= far; r += 1)
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const x = c.x + Math.sin(a) * r;
        const z = c.z + Math.cos(a) * r;
        const y = this.world.heightAt(x, z);
        if (y < 1.4) continue;
        const tilt = this.tilt(x, z);
        const trail = this.offTrail(x, z);
        if (tilt > 0.24 || trail < 1.9) continue;
        const v = score(x, z, y) + tilt * 14 + Math.max(0, trail - 5) * 0.7;
        if (v >= least || !this.clear(x, z, y, room)) continue;
        least = v;
        best.set(x, y, z);
      }
    return best;
  }

  /** A wall of a height to lean on, seen from a trail, with level ground on this side of it. */
  wall(from: { x: number; z: number }, to: { x: number; z: number }): Place | null {
    let best: Place | null = null;
    let least = Infinity;
    const h = this.world.heightAt;
    for (const c of this.solid) {
      if (c.kind !== 'box') continue;
      const thin = Math.min(c.hx, c.hz);
      const long = Math.max(c.hx, c.hz);
      if (thin > 0.55 || long < 0.7) continue;
      const cos = Math.cos(c.yaw);
      const sin = Math.sin(c.yaw);
      // Across the wall, either way. Its coping stones stand a hand higher than what stops a walker.
      const nx = c.hx < c.hz ? cos : sin;
      const nz = c.hx < c.hz ? -sin : cos;
      for (const s of [1, -1]) {
        const x = c.x + nx * s * (thin + 0.36);
        const z = c.z + nz * s * (thin + 0.36);
        const y = h(x, z);
        const top = c.y1 - y;
        if (top < 0.7 || top > 0.95 || y < 2 || this.tilt(x, z) > 0.2) continue;
        const trail = this.offTrail(x, z);
        if (trail < 2.2 || trail > 26) continue;
        const v =
          Math.abs(trail - 7) +
          Math.abs(top - 0.84) * 20 +
          0.05 * Math.min(Math.hypot(x - from.x, z - from.z), Math.hypot(x - to.x, z - to.z));
        if (v >= least || !this.clear(x, z, y, 0.3, c)) continue;
        least = v;
        best = { at: new THREE.Vector3(x, y, z), yaw: Math.atan2(-nx * s, -nz * s), top: top + 0.15 };
      }
    }
    return best;
  }
}
