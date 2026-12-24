/** Everything wild. Each light brings more of it back. */
import * as THREE from 'three';
import type { Biome, Ctx, GameState, World } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { DogBrain } from '../dog/brain';
import { Flock } from './birds';

export class Wild {
  readonly object = new THREE.Group();
  readonly flocks: Flock[] = [];
  private returns: number[] = [];
  private noticeT = 4;
  private off: (() => void)[] = [];

  constructor(
    private ctx: Ctx,
    private world: World,
    splash: (at: THREE.Vector3, n: number, up: number, sea: number) => void,
  ) {
    const k = ctx.quality === 'high' ? 1 : ctx.quality === 'medium' ? 0.7 : 0.4;
    const S = world.sites;
    const rng = ctx.rng('wild');
    const cliff = S.lighthouses[2];
    const flock = (
      sp: ConstructorParameters<typeof Flock>[1],
      homes: THREE.Vector3[],
      lit: number,
      opt: ConstructorParameters<typeof Flock>[4],
    ) => {
      const f = new Flock(ctx, sp, homes, ctx.rng('flock-' + sp + this.flocks.length), opt);
      f.onSplash = (at) => splash(at, 14, 3.4, -9);
      this.flocks.push(f);
      this.returns.push(lit);
      this.object.add(f.mesh);
    };
    const beach = S.landing.position;
    flock('gull', [...this.spots(rng, beach, 12, 46, 7, ['beach']), ...this.around(beach, 7)], 0, {
      fly: 0.5,
      low: 9,
      high: 26,
      radius: [18, 60],
    });
    flock('gull', this.spots(rng, new THREE.Vector3(), 80, 520, Math.round(34 * k), ['beach', 'rock', 'cliff', 'meadow']), 1, {
      fly: 0.6,
      low: 10,
      high: 34,
      radius: [20, 70],
    });
    flock('wader', this.spots(rng, beach, 14, 130, Math.round(16 * k), ['beach']), 1, { fly: 0, low: 2, high: 5, radius: [12, 30] });
    flock('lark', this.spots(rng, S.lighthouses[1].position, 15, 170, Math.round(9 * k), ['meadow', 'moor']), 2, {
      fly: 0,
      low: 10,
      high: 20,
      radius: [3, 5],
    });
    flock(
      'puffin',
      [
        ...this.spots(rng, S.launch.position, 4, 34, Math.round(26 * k), ['cliff', 'rock', 'meadow', 'moor']),
        ...this.spots(rng, cliff.position, 5, 26, Math.round(16 * k), ['cliff', 'rock', 'meadow']),
      ],
      3,
      { fly: 0.25, low: -12, high: 8, radius: [22, 60] },
    );
    flock('gannet', this.around(cliff.position, Math.round(20 * k)), 3, { fly: 1, low: 6, high: 34, radius: [35, 110] });
    this.off.push(
      ctx.events.on('light:lit', () => this.flocks.forEach((f) => f.rise())),
      ctx.events.on('whistle:answered', () => this.flocks.forEach((f) => f.rise())),
      ctx.events.on('ending:resolved', () => this.flocks.forEach((f) => f.rise())),
    );
  }

  private around(c: THREE.Vector3, n: number): THREE.Vector3[] {
    return Array.from({ length: n }, () => c.clone());
  }
  /** Seeded resting places on suitable ground. */
  private spots(rng: Rng, c: THREE.Vector3, r0: number, r1: number, n: number, on: Biome[]): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n * 40 && out.length < n; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng.range(r0 * r0, r1 * r1));
      const x = c.x + Math.sin(a) * r;
      const z = c.z + Math.cos(a) * r;
      const y = this.world.heightAt(x, z);
      if (y < 0.35 || !on.includes(this.world.biomeAt(x, z))) continue;
      const slope = Math.max(Math.abs(this.world.heightAt(x + 0.7, z) - y), Math.abs(this.world.heightAt(x, z + 0.7) - y)) / 0.7;
      if (slope > 0.6) continue;
      out.push(new THREE.Vector3(x, y, z));
    }
    return out;
  }

  update(dt: number, st: GameState, mind: DogBrain) {
    for (let i = 0; i < this.flocks.length; i++) {
      this.flocks[i].target = st.lit >= this.returns[i] ? 1 : 0;
      this.flocks[i].update(dt, st, this.world);
    }
    // Something for the dog to notice.
    this.noticeT -= dt;
    if (this.noticeT < 0) {
      this.noticeT = 3;
      const d = st.dog.position;
      let best = 30 * 30;
      for (const f of this.flocks) {
        if (f.presence < 0.2) continue;
        for (const b of f.birds) {
          const q = b.p.distanceToSquared(d);
          if (b.here > 0 && q < best) {
            best = q;
            mind.interest.copy(b.p);
            mind.interestHeat = 1.6;
          }
        }
      }
    }
  }

  dispose() {
    for (const f of this.off) f();
    for (const f of this.flocks) f.dispose();
  }
}
