/** Everything wild. Each light brings more of it back. */
import * as THREE from 'three';
import type { Biome, Ctx, GameState, World } from '../../core/types';
import type { Rng } from '../../core/rng';
import { seaAt } from '../../core/swell';
import type { DogBrain } from '../dog/brain';
import { Abroad } from './abroad';
import { Raids } from './raids';
import { Otters } from './otters';
import { insideCollider } from '../nav';
import { Flock } from './birds';
import { Eagles } from './eagles';
import { BowRiders, Peepers, Shark, type Notice } from './afloat';
import { Crabs, Dolphins, Hares, Seals, Sheep, Whales } from './herds';
import { GlowWorms, Moths, Owl } from './night';
import { Spray } from './spray';

/** Stands for "when the sea has drawn back". */
const EBB = 98;
/** Stands for "when the finale has begun" where other flocks have a number of lights. */
const WHEEL = 99;
/** Only while she is rowing. */
const BOAT = 90;
/** Stands for "during the last climb". */
const CLIMB = 97;

export class Wild {
  readonly object = new THREE.Group();
  readonly flocks: Flock[] = [];
  private returns: number[] = [];
  private swallows = 0;
  readonly raids: Raids;
  readonly sheep: Sheep;
  readonly seals: Seals;
  readonly crabs: Crabs;
  readonly hares: Hares;
  readonly dolphins: Dolphins;
  /** Those that only come to a boat. */
  readonly bow: BowRiders;
  readonly peepers: Peepers;
  readonly shark: Shark;
  private readonly notice: Notice = { at: new THREE.Vector3(), far: Infinity };
  private rowed = 0;
  readonly whales: Whales;
  readonly otters: Otters;
  readonly spray: Spray;
  readonly moths: Moths;
  readonly worms: GlowWorms;
  readonly owl: Owl;
  readonly eagles: Eagles;
  /** The lantern's flame, set by the owner. */
  readonly flame = new THREE.Vector3();
  private noticeT = 4;
  private off: (() => void)[] = [];

  constructor(
    private ctx: Ctx,
    private world: World,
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
      f.onSplash = (at) => this.spray.splash(at, at.y + 0.5, 2.2);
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
    // The great wheel round the summit at the very end.
    const lamp = S.lighthouses[4].lamp;
    for (const [sp, n, low, high, r0, r1] of [
      ['gull', 34, -24, 2, 27, 48],
      ['gannet', 20, -8, 16, 36, 60],
      ['puffin', 18, -34, -12, 25, 40],
    ] as const) {
      flock(sp, this.around(lamp, Math.round(n * (0.4 + 0.6 * k))), WHEEL, { fly: 1, low, high, radius: [r0, r1], wheel: true });
    }
    flock('petrel', this.around(lamp, Math.round(18 * (0.5 + 0.5 * k))), CLIMB, { fly: 1, low: -17, high: 4, radius: [11, 30] });
    // A few that follow a boat for what it stirs up.
    flock('gannet', this.around(beach, 3 + Math.round(4 * k)), BOAT, { fly: 1, low: 15, high: 27, radius: [14, 32] });
    // Swallows: over the grass by O'Boyle's, and along the way to the moor.
    const way = S.paths[1]?.points ?? [];
    const flies = [
      S.cottage?.position ?? beach,
      ...[0.25, 0.6].flatMap((u) => (way.length ? [way[Math.floor(u * (way.length - 1))]] : [])),
    ];
    this.swallows = this.flocks.length;
    flock(
      'swallow',
      flies.flatMap((p) => this.around(p, Math.round(3 + 3 * k))),
      1,
      { fly: 1, low: 2.5, high: 6, radius: [3, 11] },
    );
    this.raids = new Raids(ctx, this.flocks.slice(0, 2));
    this.raids.marks.push({ at: () => this.otters.catch, taken: () => this.otters.robbed() });
    this.moths = new Moths(ctx, world);
    this.worms = new GlowWorms(ctx, world);
    this.owl = new Owl(world);
    this.object.add(this.moths.object, this.worms.mesh, this.owl.mesh);
    this.spray = new Spray(ctx.rng('spray'));
    this.eagles = new Eagles(ctx, world, ctx.rng('eagles'), (at, sea) => this.spray.splash(at, sea, 1.8));
    this.object.add(this.eagles.object);
    const moor = S.lighthouses[1].position;
    const flocks = ctx.quality === 'low' ? 3 : 5;
    const pasture = [
      ...this.spots(rng, moor, 28, 120, 2, ['meadow', 'moor']),
      ...this.spots(rng, moor, 60, 330, flocks - 2, ['meadow', 'moor']),
    ];
    // The way over the sea floor to the tide light.
    const floor = this.seabed(rng, Math.round(46 * k) + 8);
    const wet = floor.filter((_, i) => i % 4 === 0);
    flock('wader', wet, EBB, { fly: 0, low: 2, high: 6, radius: [14, 34] });
    this.crabs = new Crabs(
      ctx,
      world,
      floor.filter((_, i) => i % 4 !== 0),
      ctx.rng('crabs'),
    );
    this.sheep = new Sheep(
      ctx,
      world,
      pasture.map((at) => ({ at, many: ctx.quality === 'high' ? 9 : 6, idle: 0.2 })),
      ctx.rng('sheep'),
    );
    this.seals = new Seals(ctx, world, this.shore(rng, beach, Math.round(10 * k) + 3), ctx.rng('seals'), this.spray, this.lying());
    // The nearest good landing to the beach that no seal has taken.
    const banks = this.shore(rng, beach, 26).filter((o) => this.seals.homes.every((s) => s.distanceTo(o.at) > 13));
    banks.sort((a, b) => a.at.distanceTo(beach) - b.at.distanceTo(beach));
    this.otters = new Otters(ctx, world, banks[0], ctx.rng('otters'), this.spray);
    this.hares = new Hares(ctx, world, this.spots(rng, moor, 14, 220, Math.round(14 * k), ['meadow', 'moor']), ctx.rng('hares'));
    this.dolphins = new Dolphins(ctx, world, this.deep(S.lighthouses[3].position, 2, 45, 6), ctx.rng('dolphins'), this.spray);
    this.whales = new Whales(ctx, this.deep(S.lighthouses[4].position, 5, 90, 10), ctx.rng('whales'), this.spray);
    this.bow = new BowRiders(ctx, world, ctx.rng('bow'), this.spray, this.notice);
    this.peepers = new Peepers(ctx, world, ctx.rng('peepers'), this.notice);
    this.shark = new Shark(ctx, world, ctx.rng('shark'), this.spray, this.notice);
    for (const h of this.herds) this.object.add(h.mesh);
    this.object.add(this.spray.mesh);
    this.off.push(
      ctx.events.on('light:lit', () => this.flocks.forEach((f) => f.rise())),
      ctx.events.on('whistle:answered', () => this.flocks.forEach((f) => f.rise())),
      ctx.events.on('ending:resolved', () => this.flocks.forEach((f) => f.rise())),
    );
  }

  /** Spots either side of the walk over the sea floor, thickest near the middle. */
  private seabed(rng: Rng, n: number): THREE.Vector3[] {
    const path = this.world.sites.paths.find((p) => p.from === 'chimes' && p.to === 'tide')?.points;
    const out: THREE.Vector3[] = [];
    if (!path) return out;
    for (let i = 0; i < n * 30 && out.length < n; i++) {
      const u = 0.12 + 0.72 * rng();
      const a = path[Math.floor(u * (path.length - 1))];
      const w = rng() * 6.28;
      const r = 1.5 + rng() * 9;
      const x = a.x + Math.sin(w) * r;
      const z = a.z + Math.cos(w) * r;
      const y = this.world.heightAt(x, z);
      if (y > -0.7 || y < -3.6 || this.world.colliders.some((c) => insideCollider(c, x, z, 0.3))) continue;
      out.push(new THREE.Vector3(x, y, z));
    }
    return out;
  }
  /** One seal the sea leaves behind, just off the way across. */
  private lying(): { at: THREE.Vector3; sea: number }[] {
    const path = this.world.sites.paths.find((p) => p.from === 'chimes' && p.to === 'tide')?.points;
    if (!path) return [];
    // The part that is under water at high tide, short of where the old wreck begins.
    const first = path.findIndex((p) => p.y < -1.1);
    let last = path.length - 1;
    while (last > first && path[last].y >= -1.1) last--;
    for (const u of [0.455, 0.48, 0.44, 0.27, 0.3])
      for (const r of [-4.6, -5.4, -4, 4.6]) {
        const i = Math.min(path.length - 2, Math.floor(first + u * (last - first)));
        const a = path[i];
        const b = path[i + 1];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const x = a.x + ((b.z - a.z) / l) * r;
        const z = a.z - ((b.x - a.x) / l) * r;
        const y = this.world.heightAt(x, z);
        if (y > -1 || y < -3.4 || this.world.colliders.some((c) => insideCollider(c, x, z, 1.4))) continue;
        if (Math.abs(this.world.heightAt(x + 1, z) - y) > 0.4 || Math.abs(this.world.heightAt(x, z + 1) - y) > 0.4) continue;
        return [{ at: new THREE.Vector3(x, y, z), sea: Math.atan2(a.x - x, a.z - z) }];
      }
    return [];
  }
  private around(c: THREE.Vector3, n: number): THREE.Vector3[] {
    return Array.from({ length: n }, () => c.clone());
  }
  /** Places at the water's edge, with the way to the sea. */
  shore(rng: Rng, c: THREE.Vector3, n: number): { at: THREE.Vector3; sea: number }[] {
    const out: { at: THREE.Vector3; sea: number }[] = [];
    const h = this.world.heightAt;
    for (let i = 0; i < n * 160 && out.length < n; i++) {
      const a = rng() * Math.PI * 2;
      const r = 26 + rng() * 120;
      const x = c.x + Math.sin(a) * r;
      const z = c.z + Math.cos(a) * r;
      const y = h(x, z);
      if (y < 0.25 || y > 1.3) continue;
      const gx = h(x + 2, z) - h(x - 2, z);
      const gz = h(x, z + 2) - h(x, z - 2);
      if (Math.hypot(gx, gz) > 1.6) continue;
      const sea = Math.atan2(-gx, -gz);
      if (h(x + Math.sin(sea) * 16, z + Math.cos(sea) * 16) > -0.7) continue;
      if (out.some((o) => Math.hypot(o.at.x - x, o.at.z - z) < 2.6)) continue;
      out.push({ at: new THREE.Vector3(x, y, z), sea });
    }
    return out;
  }
  /** The nearest pools of deep water to a place, spread round it. */
  private deep(c: THREE.Vector3, n: number, room: number, depth: number): THREE.Vector3[] {
    const out: { p: THREE.Vector3; d: number }[] = [];
    const h = this.world.heightAt;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      for (let r = 30; r < 900; r += 12) {
        const x = c.x + Math.sin(a) * r;
        const z = c.z + Math.cos(a) * r;
        if (h(x, z) > -depth) continue;
        let open = true;
        for (let k = 0; k < 8 && open; k++) open = h(x + Math.sin(k * 0.785) * room * 0.7, z + Math.cos(k * 0.785) * room * 0.7) < -3;
        if (!open) continue;
        out.push({ p: new THREE.Vector3(x, 0, z), d: r });
        break;
      }
    }
    out.sort((a, b) => a.d - b.d);
    const pick: THREE.Vector3[] = [];
    for (const o of out) if (pick.length < n && pick.every((q) => q.distanceTo(o.p) > room * 1.6)) pick.push(o.p);
    return pick;
  }
  /** Seeded resting places on suitable ground. */
  spots(rng: Rng, c: THREE.Vector3, r0: number, r1: number, n: number, on: Biome[]): THREE.Vector3[] {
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

  private get herds() {
    return [this.crabs, this.sheep, this.seals, this.hares, this.dolphins, this.whales, this.bow, this.peepers, this.shark, this.otters];
  }

  /** Whatever keeps a boat company. */
  private afloat(dt: number, st: GameState, mind: DogBrain) {
    const boat = st.player.boat ?? null;
    this.rowed = boat ? this.rowed + dt : 0;
    const birds = this.flocks[this.returns.indexOf(BOAT)];
    birds.target = this.rowed > 9 ? 1 : 0;
    if (boat) {
      // Their patch of sky moves with her, some way ahead.
      const x = boat.position.x + Math.sin(boat.yaw) * 26;
      const z = boat.position.z + Math.cos(boat.yaw) * 26;
      const k = birds.presence < 0.01 ? 1 : 1 - Math.exp(-0.12 * dt);
      for (const b of birds.birds) b.home.set(b.home.x + (x - b.home.x) * k, st.tide, b.home.z + (z - b.home.z) * k);
    }
    this.notice.far = Infinity;
    for (const h of [this.bow, this.peepers, this.shark]) {
      h.presence = h.target = boat || h.crowdCount > 0 ? 1 : 0;
      h.update(dt, st);
    }
    mind.sea.copy(this.notice.at);
    mind.seaFar = this.notice.far;
  }

  /** What there is on the other side, while she is over there. */
  abroad: Abroad | null = null;
  private others: Abroad | null = null;
  travel(away: boolean): void {
    if (away && this.world.mainland) this.others ??= new Abroad(this.ctx, this.world, this);
    this.abroad = away ? this.others : null;
    if (this.others) this.object.add(this.others.object);
    for (const o of this.object.children) o.visible = o === this.spray.mesh || (o === this.others?.object) === away;
  }

  private waves: ((x: number, z: number) => number) | null = null;
  update(dt: number, st: GameState, mind: DogBrain) {
    if (this.abroad) {
      this.abroad.update(dt, st);
      mind.seaFar = Infinity;
      this.air(dt, st);
      return;
    }
    // In the week the island is as full as it ever was, whatever is lit.
    const lit = st.week ? Math.max(st.lit, 4) : st.lit;
    this.afloat(dt, st, mind);
    Flock.warm(this.world.sites.lighthouses[4].lamp, Math.min(1, st.finale * 1.6) * 1.1);
    for (let i = 0; i < this.flocks.length; i++) {
      if (this.returns[i] !== BOAT)
        this.flocks[i].target =
          this.returns[i] === WHEEL
            ? st.finale > 0.12
              ? 1
              : 0
            : this.returns[i] === CLIMB
              ? st.lit === 4
                ? 1
                : 0
              : this.returns[i] === EBB
                ? st.tide < -3
                  ? 1
                  : 0
                : lit >= this.returns[i] && (i !== this.swallows || (st.storm < 0.5 && Math.abs((st.dayTime % 1) - 0.5) < 0.27))
                  ? 1
                  : 0;
      this.flocks[i].update(dt, st, this.world);
    }
    this.raids.update(dt, st);
    this.moths.update(dt, st, this.flame);
    this.worms.update(dt, st);
    this.owl.update(dt, st);
    this.eagles.update(dt, st);
    this.crabs.target = st.tide < -1.5 ? 1 : 0;
    this.crabs.update(dt, st);
    this.seals.target = lit >= 1 ? 1 : 0;
    this.sheep.target = this.hares.target = lit >= 2 ? 1 : 0;
    this.dolphins.target = lit >= 4 ? 1 : 0;
    this.whales.target = st.finale > 0.15 || (st.lit === 5 && !st.cinematic) ? 1 : 0;
    this.seals.update(dt, st);
    this.otters.target = lit >= 1 ? 1 : 0;
    this.otters.update(dt, st);
    this.sheep.update(dt, st);
    this.hares.update(dt, st);
    this.dolphins.update(dt, st);
    this.whales.update(dt, st);
    this.air(dt, st);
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

  private air(dt: number, st: GameState): void {
    const day = st.dayTime % 1;
    this.spray.light(0.28 + 0.62 * Math.max(0, Math.sin((day - 0.2) * Math.PI * 1.66)) * (day > 0.2 && day < 0.8 ? 1 : 0), st.finale);
    // In a calm the foam stays where it fell. In a sea it goes up and down with it.
    this.spray.sea = st.storm > 0.3 ? (this.waves ??= (x, z) => seaAt(this.world, x, z, st)) : null;
    this.spray.update(dt, st.wind.x, st.wind.z);
  }

  dispose() {
    this.others?.dispose();
    for (const f of this.off) f();
    for (const f of this.flocks) f.dispose();
    for (const h of [...this.herds, this.spray, this.moths, this.worms, this.owl, this.eagles]) h.dispose();
  }
}
