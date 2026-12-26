import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { Builder } from './build';
import { makeCottages, makeSmoke } from './cottage';
import type { Island } from './island';
import { EIGHTH, type Plot } from './plots';
import { makeYards, Who } from './yards';

/** Gráinne's house, over the pitch: the eighth chimney. It is green, and the gable has taken a great many shots. */
export class Eighth {
  readonly object = new THREE.Group();
  /** Where to stand at the door, looking out of it */
  readonly door: { x: number; y: number; z: number; yaw: number };
  private smoke: ReturnType<typeof makeSmoke>;
  constructor(ctx: Ctx, island: Island, p: Plot, mat: THREE.Material, colliders: Collider[], home: { value: number[] }) {
    const low = ctx.quality === 'low', r = ctx.rng('world/eighth'), h = island.heightAt, y = h(p.x, p.z), b = new Builder(r, low).at(p.x, y, p.z, p.yaw), smokes: number[][] = [], size = low ? 1.55 : ctx.quality === 'medium' ? 1.2 : 1;
    const groundFor = (q: Builder, Y: number) => (x: number, z: number) => { const [wx, wz] = q.world(x, z); return h(wx, wz) - Y; }, g = groundFor(b, y), w = EIGHTH.x * 2, d = EIGHTH.z * 2;
    const { thatched } = makeCottages({ r, size, groundFor, colliders, smokes });
    thatched(b, y, w, d, 1, 0x2a7a46, [EIGHTH.door], 0xf5e4b4, (_X, back) => (back ? 0 : Who.Grainne), false);
    makeYards(colliders).dress(b, y, g, { w, d, door: EIGHTH.door, wall: 2.25 }, Who.Grainne, ctx.rng('world/yard4'), { side: -1, gas: 1 });
    const mesh = b.mesh(mat, !low); mesh.geometry.computeBoundingSphere();
    this.smoke = makeSmoke(ctx.quality, smokes, home, r);
    this.object.add(mesh, this.smoke); this.object.name = 'eighth';
    const [X, Z] = b.world(EIGHTH.door, EIGHTH.z + 1.5); this.door = { x: X, y: h(X, Z), z: Z, yaw: p.yaw };
  }
  dispose() { this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.smoke.material.dispose(); }
}
