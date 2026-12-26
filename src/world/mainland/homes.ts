import * as THREE from 'three';
import type { Collider, Ctx, Spot } from '../../core/types';
import { Builder, Surf } from '../build';
import { makeCottages, makeSmoke } from '../cottage';
import { makeYards } from '../yards';
import { lerp } from '../noise';
import type { MainlandMap } from './map';

/** A house beside the road: where its middle is, the way its door looks, how long and deep, where the door is along the front, its paint and its walls, and what stands by it */
export interface Home { x: number; z: number; yaw: number; w: number; d: number; door: number; trim: number; wash: number; byre: number; turf: number; to: { x: number; z: number } }
/** Which road, how far along it, which side, how far off it, and how much it is turned from square to the road */
const PLOTS: [road: 'glen' | 'low', k: number, side: 1 | -1, off: number, turn: number, w: number, door: number, trim: number, wash: number, byre: number, turf: number][] = [
  ['glen', 293, -1, 18, 0.18, 9.4, 0.7, 0xa3271f, 0xf2eee2, 1, -1],
  ['glen', 317, 1, 19, -0.22, 8.4, -0.4, 0x1f6a9c, 0xf0ece0, -1, 1],
  ['glen', 357, -1, 18, 0.10, 10.2, 0.4, 0x1f5b3d, 0xf4f0e6, 1, 1],
  ['low', 3, 1, 19, -0.15, 8.8, 0.6, 0xc98d12, 0xf2eee2, 0, -1],
  ['low', 18, -1, 19, 0.26, 9.6, -0.6, 0x7a2f28, 0xefe9dc, -1, 0],
  ['low', 84, 1, 20, -0.12, 9.0, 0.5, 0x2c5a86, 0xf3efe4, 1, -1],
  ['low', 91, -1, 18, 0.20, 8.2, 0.3, 0xa3271f, 0xf0e6d0, 0, 1],
];
export function plots(roads: Record<'glen' | 'low', { x: number; z: number }[]>): Home[] {
  return PLOTS.map(([road, k, side, off, turn, w, door, trim, wash, byre, turf]) => {
    const L = roads[road], p = L[k], a = L[k - 1], b = L[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z), nx = (-(b.z - a.z) / l) * side, nz = ((b.x - a.x) / l) * side;
    return { x: p.x + nx * off, z: p.z + nz * off, yaw: Math.atan2(-nx, -nz) + turn, w, d: 5.2, door, trim, wash, byre, turf, to: { x: p.x, z: p.z } };
  });
}
/** Metres from the nearest yard's edge, or from the path up to its door */
export function yardAt(homes: Home[], x: number, z: number): number {
  let d = 1e3;
  for (const h of homes) {
    d = Math.min(d, Math.hypot(x - h.x, z - h.z) - 11.5);
    const ex = h.to.x - h.x, ez = h.to.z - h.z, t = Math.min(1, Math.max(0, ((x - h.x) * ex + (z - h.z) * ez) / (ex * ex + ez * ez)));
    d = Math.min(d, Math.hypot(x - h.x - ex * t, z - h.z - ez * t) - 1.8);
  }
  return d;
}
/** From the road to the step of the door */
export function pathTo(h: Home): { x: number; z: number }[] {
  const s = Math.sin(h.yaw), c = Math.cos(h.yaw), at = (a: number, f: number) => ({ x: h.x + a * c + f * s, z: h.z - a * s + f * c }), A = at(h.door, h.d / 2 + 0.8), B = at(h.door, h.d / 2 + 3.4);
  return [A, B, { x: lerp(B.x, h.to.x, 0.55), z: lerp(B.z, h.to.z, 0.55) }, h.to];
}

/** The houses along the road, lived in, each with its own turf, its byre and its bench by the door. */
export class Homes {
  readonly object = new THREE.Group();
  /** On the step of each door, looking out at the road */
  readonly doors: Spot[] = [];
  constructor(ctx: Ctx, m: MainlandMap, homes: Home[], solid: Collider[], mat: THREE.Material, lit: { value: number[] }) {
    const low = ctx.quality === 'low', r = ctx.rng('mainland/homes'), smokes: number[][] = [], size = low ? 1.55 : ctx.quality === 'medium' ? 1.2 : 1;
    const groundFor = (b: Builder, y: number) => (x: number, z: number) => { const [wx, wz] = b.world(x, z); return m.heightAt(wx, wz) - y; };
    const { thatched, turfStack } = makeCottages({ r, size, groundFor, colliders: solid, smokes });
    const yards = makeYards(solid);
    homes.forEach((h, k) => {
      // each its own mesh, so the ones out of sight cost nothing
      const b = new Builder(ctx.rng(`mainland/home${k}`), low), y = m.heightAt(h.x, h.z); b.at(h.x, y, h.z, h.yaw);
      thatched(b, y, h.w, h.d, k % 5, h.trim, [h.door], h.wash, (X, back) => (back || X === h.door ? 0 : [0, 7, 2, 0, 1, 6, 0][k]), k % 3 === 0);
      const g = groundFor(b, y), F = h.d / 2;
      { const [x, z] = b.world(h.door, F + 1.5); this.doors.push({ position: new THREE.Vector3(x, m.heightAt(x, z), z), yaw: h.yaw }); }
      // a bench under the window
      { const x = h.door > 0 ? -h.w / 2 + 1.5 : h.w / 2 - 1.5, z = F + 0.5, t = g(x, z); b.set(Surf.Wood, 0x9b7a4d); b.box(x, t + 0.42, z, 1.7, 0.08, 0.36, { jit: 0.02 }); for (const e of [-0.65, 0.65]) b.box(x + e, t - 0.1, z, 0.1, 0.54, 0.3); }
      if (h.turf) turfStack(b, y, h.turf * (h.w / 2 + 1.7), -0.4, 2.8, 1.25, 1.3, 1.57);
      if (h.byre) {
        // the byre: rough stone, limewashed long ago, under a round roof of tin painted red
        const x = h.byre * (h.w / 2 + 4.4), z = -1.6, W = 3.6, D = 4.6, t = Math.min(g(x - W / 2, z + D / 2), g(x + W / 2, z + D / 2), g(x - W / 2, z - D / 2), g(x + W / 2, z - D / 2)), top = t + 2.05;
        b.set(Surf.Lime, 0xdcd6c6); b.box(x, t - 0.6, z, W, top - t + 0.6, D);
        const n = low ? 6 : 12, arc = (q: number, R: number, zz: number): [number, number, number] => { const a = lerp(-1.18, 1.18, q / n); return [x + (Math.sin(a) / Math.sin(1.18)) * R, top - 0.06 + (Math.cos(a) - Math.cos(1.18)) * 1.55, zz]; };
        for (const s of [-1, 1]) for (let q = 0; q < n; q++) b.tri([x, top - 0.02, z + s * D / 2], arc(s > 0 ? q + 1 : q, W / 2, z + s * D / 2), arc(s > 0 ? q : q + 1, W / 2, z + s * D / 2));
        b.set(Surf.Paint, 0x8a3326); const strips = low ? 6 : 26; for (let e = 0; e < strips; e++) for (let q = 0; q < n; q++) { const z0 = lerp(z - D / 2 - 0.16, z + D / 2 + 0.16, e / strips), z1 = lerp(z - D / 2 - 0.16, z + D / 2 + 0.16, (e + 1) / strips), dy = e % 2 ? 0.02 : -0.02, A = arc(q, W / 2 + 0.12, z0), B = arc(q + 1, W / 2 + 0.12, z0), C = arc(q + 1, W / 2 + 0.12, z1), E = arc(q, W / 2 + 0.12, z1); for (const p of [A, B]) p[1] += 0.05 - dy; for (const p of [C, E]) p[1] += 0.05 + dy; b.quad(A, B, C, E, e % 2 ? 0.86 : 1.06); }
        b.set(Surf.Paint, 0x0d0a08); b.quad([x - 0.5, t - 0.1, z + D / 2 + 0.02], [x + 0.5, t - 0.1, z + D / 2 + 0.02], [x + 0.5, t + 1.75, z + D / 2 + 0.02], [x - 0.5, t + 1.75, z + D / 2 + 0.02]);
        b.set(Surf.Wood, h.trim); for (let q = 0; q < 5; q++) b.box(x - 0.4 + q * 0.2, t + 0.02, z + D / 2 + 0.06, 0.19, 1.1, 0.06, { shade: 0.85 + r() * 0.25 });
        const [wx, wz] = b.world(x, z); solid.push({ kind: 'box', x: wx, z: wz, hx: W / 2 + 0.1, hz: D / 2 + 0.1, yaw: h.yaw, y0: y + t - 1, y1: y + top + 0.9 });
      }
      // turf by the door, gas at the gable, and at every other house the bicycle that the island has not got
      b.borrow(ctx.rng(`mainland/yard${k}`), () => {
        const T = yards.things(b, y, g, { w: h.w, d: h.d, door: h.door, wall: 2.25 }, b.r), side = h.turf === 1 ? -1 : 1;
        T.creel(T.front(h.door - 0.86, 0, 0.32), true, 0.95); if (k % 3 !== 1) T.gas(T.gable(side, -0.9, 0, 0.24), T.gable(side, -0.4, 0.85, 0)); if (k % 2) T.wellies(T.front(h.door + 0.86, 0, 0.2), 0.2, 0x23292a); else T.bucket(T.front(h.door + 0.92, 0, 0.24));
        if (k % 2 === 0) yards.bicycle(b, g, h.door > 0 ? h.w / 2 - 1.2 : -h.w / 2 + 1.2, F + 0.26);
      });
      const mesh = b.mesh(mat, !low); mesh.geometry.computeBoundingSphere(); this.object.add(mesh);
    });
    this.object.add(makeSmoke(ctx.quality, smokes, lit, r)); this.object.name = 'homes';
  }
  dispose() { this.object.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); }
}
