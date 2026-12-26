/** What lives on the mainland: sheep on the hills, in the glen and on the road, choughs and gannets along the cliffs, and seals off the strand. Made the first time she crosses. */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import { Flock } from './birds';
import { Seals, Sheep, type Fold } from './herds';
import type { Wild } from './index';

export class Abroad {
  readonly object = new THREE.Group();
  readonly sheep: Sheep;
  readonly seals: Seals;
  readonly flocks: Flock[] = [];
  /** Which of the flocks lives on the strand. The first is the choughs that feed by the path. */
  readonly shore: number;

  constructor(
    ctx: Ctx,
    private world: World,
    wild: Wild,
  ) {
    const { bunglass, summit, glenTop, glenFoot, strand, caves } = world.mainland!.sites;
    const rng = ctx.rng('abroad');
    const k = ctx.quality === 'high' ? 1 : ctx.quality === 'medium' ? 0.7 : 0.4;
    const hill = (c: THREE.Vector3, near: number, far: number, n: number) => wild.spots(rng, c, near, far, n, ['meadow', 'moor', 'summit']);
    const many = ctx.quality === 'high' ? 7 : 5;
    const folds: Fold[] = [
      ...hill(bunglass.position, 14, 60, 1),
      ...hill(glenTop.position, 12, 50, 1),
      ...hill(glenFoot.position, 12, 60, 1),
      ...hill(summit.position, 20, 90, 1),
    ].map((at) => ({ at, many, idle: 0.3 }));
    const along = (way: THREE.Vector3[] | undefined, u: number) => way?.[Math.round(u * (way.length - 1))];
    // On the pass they have the road as much as anybody: tar is warm to lie on.
    for (const u of [0.22, 0.47, 0.76]) {
      const at = along(world.mainland!.road, u);
      if (at) folds.push({ at: at.clone(), many: many - 2, wide: 4.2, idle: 0.6 });
    }
    // And a few beside the path up along the cliffs.
    for (const u of [0.2, 0.45, 0.72]) {
      const at = along(world.mainland!.climb, u);
      if (at) folds.push(...hill(at, 5, 40, 1).map((p) => ({ at: p, many: many - 3, wide: 5, idle: 0.35 })));
    }
    this.sheep = new Sheep(ctx, world, folds, ctx.rng('abroad-sheep'));
    const shore = wild.shore(rng, caves.position, Math.round(4 * k) + 1).concat(wild.shore(rng, strand.position, Math.round(4 * k) + 1));
    this.seals = new Seals(ctx, world, shore, ctx.rng('abroad-seals'), wild.spray);
    const flock = (sp: 'chough' | 'gull' | 'gannet' | 'wader', at: THREE.Vector3[], opt: ConstructorParameters<typeof Flock>[4]) => {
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
    // All along the face of the cliffs, below whoever is looking over: the drop is easier to feel with birds in it.
    const face = [bunglass.position, ...[0.15, 0.35, 0.55, 0.75].flatMap((u) => along(world.mainland!.climb, u) ?? [])]
      .map((p) => ({ at: this.off(p), top: p.y }))
      .filter((f): f is { at: THREE.Vector3; top: number } => f.at !== null);
    for (const { at, top } of face) {
      flock('chough', about(at, 2 + Math.round(5 * k)), { fly: 1, low: top * 0.45, high: top * 0.95, radius: [10, 26] });
      flock('gannet', about(at, 2 + Math.round(7 * k)), { fly: 1, low: Math.min(16, top * 0.3), high: top * 0.6, radius: [16, 48] });
    }
    // Small birds of the edge of the tide, that run before anybody walking the strand.
    this.shore = this.flocks.length;
    flock('wader', about(strand.position, 3 + Math.round(8 * k)), { fly: 0, low: 1.5, high: 4, radius: [8, 20] });
    this.object.add(this.sheep.mesh, this.seals.mesh);
    // She opens her eyes on them, so nobody walks in.
    for (const h of [this.sheep, this.seals]) h.presence = h.target = 1;
    for (const f of this.flocks) f.presence = f.target = 1;
  }

  /** A place on the sea just off the cliff below `p`, or null if the sea is not near. */
  private off(p: THREE.Vector3): THREE.Vector3 | null {
    for (let r = 10; r <= 200; r += 6)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const [x, z] = [Math.sin(a), Math.cos(a)];
        if (this.world.heightAt(p.x + x * r, p.z + z * r) < -1) return new THREE.Vector3(p.x + x * (r + 14), 0, p.z + z * (r + 14));
      }
    return null;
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
