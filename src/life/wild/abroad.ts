/** What lives on the mainland: sheep on the hills and in the glen, choughs about the cliffs, and seals off the strand. Made the first time she crosses. */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import { Flock } from './birds';
import { Seals, Sheep } from './herds';
import type { Wild } from './index';

export class Abroad {
  readonly object = new THREE.Group();
  readonly sheep: Sheep;
  readonly seals: Seals;
  readonly flocks: Flock[] = [];

  constructor(
    ctx: Ctx,
    private world: World,
    wild: Wild,
  ) {
    const { bunglass, summit, glenTop, glenFoot, strand, caves } = world.mainland!.sites;
    const rng = ctx.rng('abroad');
    const k = ctx.quality === 'high' ? 1 : ctx.quality === 'medium' ? 0.7 : 0.4;
    const hill = (c: THREE.Vector3, near: number, far: number, n: number) => wild.spots(rng, c, near, far, n, ['meadow', 'moor']);
    const homes = [
      ...hill(bunglass.position, 14, 60, 1),
      ...hill(glenTop.position, 12, 50, 1),
      ...hill(glenFoot.position, 12, 60, 1),
      ...hill(summit.position, 20, 90, 1),
    ];
    this.sheep = new Sheep(ctx, world, homes, ctx.quality === 'high' ? 8 : 5, ctx.rng('abroad-sheep'));
    const shore = wild.shore(rng, caves.position, Math.round(4 * k) + 1).concat(wild.shore(rng, strand.position, Math.round(4 * k) + 1));
    this.seals = new Seals(ctx, world, shore, ctx.rng('abroad-seals'), wild.spray);
    const flock = (sp: 'chough' | 'gull', at: THREE.Vector3[], opt: ConstructorParameters<typeof Flock>[4]) => {
      const f = new Flock(ctx, sp, at, ctx.rng('abroad-' + sp + this.flocks.length), opt);
      f.onSplash = (p) => wild.spray.splash(p, p.y + 0.5, 2.2);
      this.flocks.push(f);
      this.object.add(f.mesh);
    };
    // A few feeding on the short grass, the rest tumbling in the wind off the cliff.
    const turf = hill(bunglass.position, 5, 22, 4);
    const about = (c: THREE.Vector3, n: number) => Array.from({ length: n }, () => c.clone());
    flock('chough', [...turf, ...about(bunglass.position, 3 + Math.round(5 * k)), ...about(summit.position, 3)], {
      fly: 0.65,
      low: 3,
      high: 16,
      radius: [12, 40],
    });
    flock('gull', [...about(caves.position, 3 + Math.round(6 * k)), ...about(bunglass.position, 2 + Math.round(4 * k))], {
      fly: 0.8,
      low: 8,
      high: 30,
      radius: [20, 60],
    });
    this.object.add(this.sheep.mesh, this.seals.mesh);
    // She opens her eyes on them, so nobody walks in.
    for (const h of [this.sheep, this.seals]) h.presence = h.target = 1;
    for (const f of this.flocks) f.presence = f.target = 1;
  }

  update(dt: number, st: GameState): void {
    for (const f of this.flocks) f.update(dt, st, this.world);
    this.sheep.update(dt, st);
    this.seals.update(dt, st);
  }
  dispose(): void {
    for (const f of this.flocks) f.dispose();
    this.sheep.dispose();
    this.seals.dispose();
    this.object.removeFromParent();
  }
}
