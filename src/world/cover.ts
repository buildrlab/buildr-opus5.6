import type { Collider } from '../core/types';
import type { Island } from './island';
import type { Plot } from './plots';

const G = 4, key = (x: number, z: number) => (Math.floor(x / G) + 512) * 1024 + Math.floor(z / G) + 512;
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * How well she is hidden, crouching at (x, z), from 0 on open sand or a path to 1 with bracken, gorse or a wall right beside her.
 * It says nothing of which side anybody is looking from.
 */
export class Cover {
  private cells: Map<number, { x: number; z: number; r: number; k: number; bush: boolean }[]> | null = null;
  private near = { bush: 9, wall: 9 };
  constructor(private island: Island, private colliders: readonly Collider[], private thickets: readonly { x: number; z: number; s: number; tall: number }[], private far?: Plot) {}

  private build() {
    const cells = this.cells = new Map<number, { x: number; z: number; r: number; k: number; bush: boolean }[]>(), put = (x: number, z: number, r: number, k: number, bush = false) => { const q = { x, z, r, k, bush }, R = r + 1.2; for (let i = Math.floor((x - R) / G); i <= Math.floor((x + R) / G); i++) for (let j = Math.floor((z - R) / G); j <= Math.floor((z + R) / G); j++) { const n = key(i * G, j * G), l = cells.get(n); if (l) l.push(q); else cells.set(n, [q]); } };
    for (const t of this.thickets) if (t.tall * t.s > 0.42) put(t.x, t.z, 0.75 * t.s, Math.min(1, t.tall * t.s * 0.95), true);
    for (const c of this.colliders) {
      const tall = c.y1 - this.island.heightAt(c.x, c.z); if (tall < 0.62 || tall > 60) continue;
      const k = ease(0.5, 1.0, tall);
      if (c.kind === 'cylinder') { if (c.r > 0.3) put(c.x, c.z, c.r, k); continue; }
      // a wall is as good all along it
      const s = Math.sin(c.yaw), q = Math.cos(c.yaw), long = Math.max(c.hx, c.hz), thin = Math.min(c.hx, c.hz), n = Math.max(1, Math.ceil(long / Math.max(thin, 0.6)));
      for (let i = 0; i <= n; i++) { const d = (i / n * 2 - 1) * (long - thin), u = c.hx >= c.hz ? d : 0, w = c.hx >= c.hz ? 0 : d; put(c.x + u * q + w * s, c.z - u * s + w * q, thin, k); }
    }
  }
  /** Metres to the nearest bush and to the nearest wall, up to 9: for what her coat sounds like going past. The same object every time. */
  beside(x: number, z: number): { bush: number; wall: number } {
    if (!this.cells) this.build();
    const { near } = this; near.bush = near.wall = 9;
    for (const q of this.cells!.get(key(x, z)) ?? []) { const d = Math.hypot(q.x - x, q.z - z) - q.r; if (q.bush) near.bush = Math.min(near.bush, d); else near.wall = Math.min(near.wall, d); }
    return near;
  }
  at(x: number, z: number): number {
    if (!this.cells) this.build();
    const I = this.island; let best = 0;
    for (const q of this.cells!.get(key(x, z)) ?? []) { const d = Math.hypot(q.x - x, q.z - z) - q.r; if (d < 1.1) best = Math.max(best, q.k * ease(1.1, 0.45, d)); }
    // heather to the knee, and grass where nothing has cropped it
    const open = (1 - ease(0.10, 0.35, I.pathAt(x, z))) * (1 - ease(0.15, 0.5, I.sandAt(x, z)));
    best = Math.max(best, open * (0.28 + 0.27 * ease(0.3, 0.7, I.heathAt(x, z))) * (I.pitchAt(x, z) < 4 || I.fieldAt(x, z) < 0 ? 0.2 : 1));
    const f = this.far; if (f) { const s = Math.sin(f.yaw), c = Math.cos(f.yaw), u = (x - f.x) * c - (z - f.z) * s, w = (x - f.x) * s + (z - f.z) * c; if (Math.abs(u) < 10.8 && Math.abs(w) < 8.2) best = Math.max(u > 5 && w > 1.2 ? 1 : 0, Math.min(best, u < 9.6 && u > -9.6 && Math.abs(w) < 7 ? 0.15 : 1)); }
    return best;
  }
}
