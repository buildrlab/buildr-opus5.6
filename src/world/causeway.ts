import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { Builder, Surf } from './build';
import { COLUMN, type Island } from './island';

/** Lattice neighbours of a hexagon, one to each side, in the order its sides run */
const ROUND = [[[1, 0], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]], [[1, 0], [1, 1], [0, 1], [-1, 0], [0, -1], [1, -1]]];

/** Basalt columns stepping down into the sea. Their places and heights are part of the island; this draws them and makes them solid. */
export class Causeway {
  readonly object = new THREE.Group();

  constructor(ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    this.object.name = 'causeway';
    const site = island.sites.causeway, r = ctx.rng('world/causeway'), low = ctx.quality === 'low';
    if (!site) return;
    const { columns } = island, at = new Map(columns.map((q) => [q.i * 1000 + q.j, q])), b = new Builder(r);
    const s = Math.sin(site.yaw), c = Math.cos(site.yaw), R = (COLUMN / Math.sqrt(3)) * 1.004;
    // lattice axes: rows run out to sea along (s, c), places along a row to the side (-c, s)
    const P = (x: number, z: number, side: number, along: number) => [x - c * side + s * along, z + s * side + c * along];
    b.basalt = true;
    for (const q of columns) {
      // each is a little tilted, a little dished, and its corners are never quite regular
      const ta = (r() - 0.5) * 0.09, tb = (r() - 0.5) * 0.09, dish = (r() - 0.55) * 0.09, tone = 0.72 + r() * 0.42;
      const rim = Array.from({ length: 6 }, (_, k) => {
        const a = ((k - 0.5) / 6) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a), [x, z] = P(q.x, q.z, u * R, v * R);
        return { x, y: q.y + u * ta + v * tb, z, n: [(-c * u + s * v) * 0.42, 1, (s * u + c * v) * 0.42] };
      });
      const mid = [q.x, q.y - dish, q.z], up = [0, 1, 0];
      b.set(Surf.Stone, q.y > 5.5 ? 0x75736f : 0x82807b);
      for (let k = 0; k < 6; k++) {
        const e = rim[k], f = rim[(k + 1) % 6];
        b.cap(mid, [e.x, e.y, e.z], [f.x, f.y, f.z], up, e.n, f.n, tone);
      }
      b.set(Surf.Stone, 0x5a5855);
      for (let k = 0; k < 6; k++) {
        const [di, dj] = ROUND[q.j & 1][k], n = at.get((q.i + di) * 1000 + q.j + dj), e = rim[k], f = rim[(k + 1) % 6];
        const foot = n ? n.y - 0.12 : Math.min(island.heightAt(e.x, e.z), island.heightAt(f.x, f.z), island.heightAt(q.x, q.z)) - 0.5;
        if (foot > q.y - 0.04) continue;
        // drums of stone, one on another
        const drums = low ? 1 : Math.max(1, Math.round((q.y - foot) / 0.95));
        for (let d = 0; d < drums; d++) {
          const t0 = d / drums, t1 = (d + 1) / drums, y = (w: { y: number }, t: number) => foot + (w.y - foot) * t;
          b.stone([e.x, y(e, t0), e.z], [f.x, y(f, t0), f.z], [f.x, y(f, t1), f.z], [e.x, y(e, t1), e.z], [q.x, y(e, (t0 + t1) / 2), q.z], tone * (0.85 + r() * 0.25), drums > 1);
        }
      }
      colliders.push({ kind: 'cylinder', x: q.x, z: q.z, r: COLUMN * 0.53, y0: q.y - 12, y1: q.y });
    }
    this.object.add(b.mesh(built, !low));
  }

  dispose() { this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
