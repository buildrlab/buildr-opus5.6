/** What the sheep, seals, hares, dolphins and whales do all day. */
import * as THREE from 'three';
import { seaAt } from '../../core/swell';
import type { Rng } from '../../core/rng';
import type { Ctx, GameState, World } from '../../core/types';
import { PELTS } from './pelts';
import { clamp, damp, lerp, smooth, wrapAngle } from '../rig';
import { crab, dolphin, hare, seal, sheep, whale, type Shape } from './beasts';
import { ColliderIndex } from '../../core/colliders';
import { Crowd } from './crowd';
import type { Spray } from './spray';

const v = new THREE.Vector3();
/** Seconds a few of the sheep run on down the road before her, as sheep on a road will. */
const DRIVEN = 4;
/** Where each of those runs: metres to one side of her, and metres on from the first of them. */
const RANKS: readonly (readonly [number, number])[] = [
  [1.5, 0],
  [-1.4, 1.2],
  [0.3, 2.8],
  [-2.5, 3.4],
];

export abstract class Herd {
  protected crowd: Crowd;
  protected geo: THREE.BufferGeometry;
  protected time = 0;
  /** 0..1 how many are here. */
  presence = 0;
  target = 0;
  private callT = 4;
  protected bone: Record<string, number> = {};

  constructor(
    protected ctx: Ctx,
    shape: Shape,
    max: number,
    protected rng: Rng,
    readonly kind: string,
    roughness: number,
    shadow = true,
    fur = 0,
  ) {
    this.geo = shape.geometry;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
    if (fur) mat.userData.fur = fur;
    mat.userData.mottled = kind === 'seal';
    this.crowd = new Crowd(shape.bones, this.geo, mat, Math.max(1, max), shadow, ctx.uniforms.uTime, ctx.uniforms.uWind);
    shape.bones.forEach((b, i) => (this.bone[b.name] = i * 3));
  }
  get mesh() {
    return this.crowd.mesh;
  }
  protected call(dt: number, at: THREE.Vector3, range: number, min: number, max: number): boolean {
    this.callT -= dt;
    if (this.callT > 0) return false;
    this.callT = this.rng.range(min, max);
    if (at.distanceTo(this.ctx.camera.position) > range) return false;
    this.ctx.events.emit('wildlife:call', { kind: this.kind, position: at });
    return true;
  }
  update(dt: number, st: GameState) {
    this.time += dt;
    this.presence += clamp(this.target - this.presence, -dt * 0.3, dt * 0.12);
    this.crowd.begin(this.ctx.camera);
    if (this.presence > 0.001) this.tick(dt, st);
    this.crowd.end();
  }
  get crowdCount() {
    return this.crowd.count;
  }
  /** Calls back for each one drawn: its place and size. */
  each(f: (x: number, y: number, z: number, size: number, yaw: number) => void) {
    const s = this.crowd.spots;
    for (let i = 0; i < this.crowd.count; i++) f(s[i * 4], s[i * 4 + 1], s[i * 4 + 2], s[i * 4 + 3], this.crowd.yaws[i]);
  }
  protected abstract tick(dt: number, st: GameState): void;
  dispose() {
    this.geo.dispose();
    this.crowd.dispose();
  }
}

interface Ewe {
  p: THREE.Vector3;
  yaw: number;
  want: number;
  speed: number;
  goal: number;
  t: number;
  graze: number;
  g: number;
  step: number;
  size: number;
  flock: number;
  pitch: number;
  roll: number;
  bleat: number;
  look: number;
  bank?: number;
  /** Seconds left of going along a wall it ran up against. */
  wall: number;
  /** Lying down: whether it wants to, and how far down it is. */
  rest: boolean;
  lie: number;
}
/** Where a flock lives, how many are in it, how far they spread, and how much of the time they lie about. */
export interface Fold {
  at: THREE.Vector3;
  many: number;
  wide?: number;
  idle?: number;
}

/** Wool enough to put your hands in, where the machine can manage it. */
function fleece(ctx: Ctx, crowd: Crowd): void {
  if (ctx.quality !== 'low')
    crowd.wool(sheep(ctx.quality === 'high' ? 0.045 : 0.056, true).geometry, ctx.quality === 'high' ? 14 : 8, 0.062, ctx.uniforms.uWind);
}

export class Sheep extends Herd {
  private ewes: Ewe[] = [];
  private solid: ColliderIndex;
  private homes: THREE.Vector3[];
  private folds: Fold[];
  private mids: THREE.Vector3[];
  /** Nearest flock to the dog, for his herding instincts. */
  readonly nearest = new THREE.Vector3();
  nearestDistance = Infinity;
  /** The flock last put in her way, which runs on before her a little when she comes up to it. */
  private met = { flock: -1, left: 0, off: false };

  constructor(
    ctx: Ctx,
    private world: World,
    folds: Fold[],
    rng: Rng,
  ) {
    super(
      ctx,
      sheep(ctx.quality === 'high' ? 0.04 : 0.056),
      folds.reduce((n, f) => n + f.many, 0),
      rng,
      'sheep',
      0.95,
    );
    fleece(ctx, this.crowd);
    this.crowd.yields = true;
    this.solid = new ColliderIndex(world.colliders);
    this.folds = folds;
    this.homes = folds.map((f) => f.at);
    this.mids = this.homes.map((h) => h.clone());
    folds.forEach(({ at: h, many, wide = 7.5, idle = 0 }, f) => {
      for (let i = 0; i < many; i++) {
        const a = rng() * 6.28;
        const r = wide * (0.2 + 0.8 * rng());
        const rest = idle > 0 && rng() < idle;
        const lamb = i % 4 === 3;
        const p = new THREE.Vector3(h.x + Math.sin(a) * r, 0, h.z + Math.cos(a) * r);
        p.y = world.heightAt(p.x, p.z);
        this.ewes.push({
          p,
          yaw: rng() * 6.28,
          want: rng() * 6.28,
          speed: 0,
          goal: 0,
          t: rng() * 5,
          graze: 1,
          g: 1,
          step: rng(),
          size: lamb ? 0.58 : rng.range(0.94, 1.08),
          flock: f,
          pitch: 0,
          roll: 0,
          bleat: 0,
          look: 0,
          wall: 0,
          rest,
          lie: rest ? 1 : 0,
        });
      }
    });
  }
  /** The fold farthest from `from` grazes at `at` instead, if any is far enough off not to be missed. */
  flit(from: THREE.Vector3, at: THREE.Vector3): boolean {
    let best = -1;
    let far = 110;
    this.mids.forEach((m, f) => {
      if (m.distanceTo(from) > far) {
        far = m.distanceTo(from);
        best = f;
      }
    });
    if (best < 0) return false;
    this.met = { flock: best, left: DRIVEN, off: false };
    const move = v.subVectors(at, this.homes[best]);
    this.homes[best] = at.clone();
    for (const e of this.ewes) {
      if (e.flock !== best) continue;
      e.p.x += move.x;
      e.p.z += move.z;
      e.p.y = this.world.heightAt(e.p.x, e.p.z);
      e.rest = false;
      e.lie = 0;
      e.graze = e.g = 1;
      e.goal = e.speed = 0;
    }
    return true;
  }
  /** Sends `e` on down the road ahead of her: which way, and how fast. */
  private drive(e: Ewe, rank: number, pl: THREE.Vector3, vel: THREE.Vector3, pace: number): void {
    const [side, on] = RANKS[rank];
    const far = 10 + pace * 0.7 + on;
    const x = pl.x + (vel.x * far + vel.z * side) / pace - e.p.x;
    const z = pl.z + (vel.z * far - vel.x * side) / pace - e.p.z;
    const left = Math.hypot(x, z);
    // How far on it is already: one she is overtaking has to hurry, and one well ahead waits for her.
    const ahead = (x * vel.x + z * vel.z) / pace;
    // Close to its place it runs as she runs, and only drifts across to it.
    const keep = smooth(9, 2, left) * pace;
    if (e.wall <= 0) e.want = Math.atan2(x + (vel.x / pace) * keep, z + (vel.z / pace) * keep);
    e.goal = clamp(pace + ahead * 0.5, 0, 9);
    e.graze = 0;
    e.rest = false;
    e.t = 1 + this.rng();
  }
  protected tick(dt: number, st: GameState) {
    const B = this.bone;
    const dog = st.dog.position;
    const pl = st.player.position;
    const cam = this.ctx.camera.position;
    for (const m of this.mids) m.set(0, 0, 0);
    for (const e of this.ewes) this.mids[e.flock].addScaledVector(e.p, 1 / this.folds[e.flock].many);
    // Somebody coming down the road on a bicycle is noticed sooner than somebody on foot.
    const vel = st.player.velocity;
    const pace = Math.hypot(vel.x, vel.z);
    const near = 4 + Math.max(0, pace - 5) * 1.6;
    this.nearestDistance = Infinity;
    this.mids.forEach((m) => {
      const d = m.distanceTo(dog);
      if (d < this.nearestDistance) {
        this.nearestDistance = d;
        this.nearest.copy(m);
      }
    });
    const { met } = this;
    if (met.off) met.left -= dt;
    let rank = 0;
    const show = this.presence * this.ewes.length;
    for (let i = 0; i < this.ewes.length; i++) {
      const e = this.ewes[i];
      if (i >= show) break;
      const first = e.flock === met.flock && met.left > 0 && e.size > 0.8 && rank < RANKS.length ? rank++ : -1;
      const d2 = e.p.distanceToSquared(cam);
      if (d2 > 190 * 190) continue;
      const mid = this.mids[e.flock];
      const dx = e.p.x - dog.x;
      const dz = e.p.z - dog.z;
      const dd = Math.hypot(dx, dz);
      const px = e.p.x - pl.x;
      const pz = e.p.z - pl.z;
      const dp = Math.hypot(px, pz);
      e.t -= dt;
      e.wall -= dt;
      const { wide = 7.5, idle = 0 } = this.folds[e.flock];
      if (first >= 0 && dp < 34) met.off = true;
      if (first >= 0 && met.off && pace > 1.5 && dp > 6 && dp < 60 && dd > 2.5) this.drive(e, first, pl, vel, pace);
      else if (dd < 9 || dp < near) {
        // Away from the dog, but staying together: that is what makes herding work.
        const k = clamp((10 - Math.min(dd, dp + 5)) / 7);
        v.set(dd < 9 ? dx / dd : 0, 0, dd < 9 ? dz / dd : 0);
        if (dp < near) v.add(off3.set(px / dp, 0, pz / dp));
        // Out of the way of what is coming fast, to whichever side is nearer, and not on ahead of it.
        if (dp < near && pace > 5) {
          const side = Math.sign(px * vel.z - pz * vel.x) || 1;
          v.set((side * vel.z) / pace, 0, (-side * vel.x) / pace);
        }
        v.x += (mid.x - e.p.x) * 0.09;
        v.z += (mid.z - e.p.z) * 0.09;
        if (e.wall <= 0) e.want = Math.atan2(v.x, v.z);
        e.goal = 1.2 + 3.6 * k;
        e.graze = 0;
        e.rest = false;
        e.t = 1 + this.rng();
      } else if (e.t < 0) {
        e.t = 2 + this.rng() * 6;
        const h = this.homes[e.flock];
        const far = Math.hypot(e.p.x - h.x, e.p.z - h.z);
        const r = this.rng();
        e.graze = r < 0.75 ? 1 : 0;
        e.goal = r < 0.35 ? 0.28 : far > wide * 1.9 ? 0.6 : 0;
        e.want = far > wide * 1.5 ? Math.atan2(h.x - e.p.x, h.z - e.p.z) : e.yaw + (this.rng() - 0.5) * 2;
        e.look = (this.rng() - 0.5) * 1.6;
        // Down again near home when nothing is about; one that is down stays down a good while.
        if (idle > 0) {
          e.rest = far < wide * 1.6 && dp > near + 5 && this.rng() < (e.rest ? 0.92 : idle * 0.4);
          if (e.rest) {
            e.goal = e.graze = 0;
            e.t += 6;
          }
        }
      } else if (dp < 21 && pace > 1.2 && !e.rest && (e.graze || e.goal > 0) && (this.time * 0.13 + i * 0.37) % 1 < 0.75) {
        // One head comes up, and then they all do, and go round after her as she passes.
        if (this.rng() < dt * (4 + 40 / (dp + 1))) {
          e.graze = e.goal = 0;
          e.t = 3 + this.rng() * 3;
        }
      } else if (dd < 16 && e.graze) {
        // heads come up when the dog is about
        e.graze = 0;
        e.goal = 0;
        e.t = 1.5 + this.rng() * 2;
        e.look = clamp(wrapAngle(Math.atan2(-dx, -dz) - e.yaw), -1.3, 1.3);
      }
      if (dp < 24 && pace > 0.4 && e.graze === 0 && e.speed < 0.3)
        e.look = damp(e.look, clamp(wrapAngle(Math.atan2(-px, -pz) - e.yaw), -1.5, 1.5), 4, dt);
      // keep a body's length apart
      for (let j = i - 5; j <= i + 5; j++) {
        const o = this.ewes[j];
        if (!o || o === e || o.flock !== e.flock) continue;
        const ax = e.p.x - o.p.x;
        const az = e.p.z - o.p.z;
        const a = Math.hypot(ax, az);
        if (a < 0.95 && a > 0.01) {
          e.p.x += (ax / a) * (0.95 - a) * dt * 3;
          e.p.z += (az / a) * (0.95 - a) * dt * 3;
        }
      }
      e.lie = clamp(e.lie + clamp((e.rest ? 1 : 0) - e.lie, -dt * 1.6, dt * 0.55));
      e.speed = damp(e.speed, e.lie > 0.25 ? 0 : e.goal, e.goal > e.speed ? 4 : 2.5, dt);
      const turn = clamp(wrapAngle(e.want - e.yaw), -1, 1) * (e.speed > 0.1 ? 3.4 : 0.5) * smooth(0.25, 0, e.lie);
      e.yaw = wrapAngle(e.yaw + turn * dt);
      const nx = e.p.x + Math.sin(e.yaw) * e.speed * dt;
      const nz = e.p.z + Math.cos(e.yaw) * e.speed * dt;
      const s = Math.sin(e.yaw);
      const c = Math.cos(e.yaw);
      const h = this.world.heightAt(nx, nz);
      const f = this.world.heightAt(nx + s * 0.32, nz + c * 0.32);
      const b = this.world.heightAt(nx - s * 0.32, nz - c * 0.32);
      if (f < st.tide + 0.4 || Math.abs(f - b) > 0.62) e.want = Math.atan2(this.homes[e.flock].x - e.p.x, this.homes[e.flock].z - e.p.z);
      if (Math.abs(h - e.p.y) < 0.4 && f > st.tide) {
        e.p.x = nx;
        e.p.z = nz;
      } else e.goal = Math.min(e.goal, 0.3);
      // Round a boulder, not through it.
      if (d2 < 90 * 90 && this.solid.resolve(e.p, 0.36 * e.size, 0.8, 0.12)) {
        const ox = e.p.x - nx;
        const oz = e.p.z - nz;
        const side = Math.sign(s * oz - c * ox) || 1;
        if (e.speed > 0.05 && e.wall <= 0) {
          e.want = Math.atan2(ox, oz) + side * 1.25;
          e.wall = 1.4;
        }
      }
      e.p.y = damp(e.p.y + climb(e, dt), h, 18, dt);
      e.pitch = damp(e.pitch, Math.atan2(f - b, 0.64), 8, dt);
      if (d2 < 45 * 45)
        e.bank = damp(
          e.bank ?? 0,
          (this.world.heightAt(e.p.x + c * 0.25, e.p.z - s * 0.25) - this.world.heightAt(e.p.x - c * 0.25, e.p.z + s * 0.25)) / 0.5,
          10,
          dt,
        );
      e.g = damp(e.g, e.graze, 3.2, dt);
      e.bleat = Math.max(0, e.bleat - dt);

      stride(this.crowd, B, e, i, this.time, dt);
      if (this.crowd.seen(this.ctx.camera, e.p, 1.5)) this.crowd.add(e.p, e.yaw, e.pitch, 0, e.size * smooth(0, 1, show - i));
    }
    const e = this.ewes[Math.floor(this.rng() * Math.max(1, Math.floor(show)))];
    if (e && this.call(dt, e.p, 90, 8, 22)) e.bleat = 0.9;
  }
}
/** What the legs, neck and tail of a sheep need to know. */
interface Gait {
  pitch: number;
  speed: number;
  /** How far through the stride, 0..1. */
  step: number;
  /** 0 head up .. 1 nose in the grass. */
  g: number;
  look: number;
  bleat: number;
  size: number;
  yaw: number;
  /** Which way it faced a frame ago. */
  was?: number;
  /** How much higher the ground is on its left than on its right, per metre. */
  bank?: number;
  /** Lying down, 0..1. */
  lie?: number;
  spin?: number;
}
/** Each leg: its bones, how high the knee is, where in the stride it lands walking, trotting and galloping, and which way it bends. */
const LEGS: [string, string, number, number, number, number, number, number][] = [
  ['hL', 'hkL', 0.24, -0.3, 0, 0, 0, 1],
  ['fL', 'fkL', 0.22, 0.24, 0.25, 0.5, 0.5, -1],
  ['hR', 'hkR', 0.24, -0.3, 0.5, 0.5, 0.13, 1],
  ['fR', 'fkR', 0.22, 0.24, 0.75, 1, 0.64, -1],
];
const HIP = 0.42;
/** What the hill gives it this frame. Only the bumps are smoothed, or its hooves would be in the turf all the way up. */
const climb = (e: { pitch: number; speed: number }, dt: number) => Math.tan(e.pitch) * e.speed * dt;
function stride(crowd: Crowd, B: Record<string, number>, e: Gait, i: number, time: number, dt: number) {
  const { rot, off } = crowd;
  // A lamb takes the same strides at its own size.
  const v = e.speed / e.size;
  const spin = dt > 0 ? Math.abs(wrapAngle(e.yaw - (e.was ?? e.yaw))) / dt : 0;
  e.was = e.yaw;
  e.spin = damp(e.spin ?? 0, spin, 8, dt);
  const trot = smooth(0.8, 1.6, v);
  const run = smooth(2.2, 3.6, v);
  // How far a hoof travels under the body, and for how much of the stride it is down.
  const reach = lerp(lerp(0.085, 0.145, smooth(0.2, 1.4, v)), 0.21, run);
  const down = lerp(lerp(0.66, 0.52, trot), 0.3, run);
  const going = smooth(0.02, 0.14, v);
  // Turning on the spot is done in small steps too.
  const shuffle = smooth(0.25, 0.8, e.spin) * (1 - going);
  // The hoof that is down goes back exactly as fast as the sheep goes forward.
  e.step = (e.step + dt * Math.max(((v * down) / (2 * reach)) * going, shuffle * 1.6)) % 1;
  const wave = Math.sin((e.step - 0.52) * Math.PI * 2);
  // On a slope the legs stay upright under it, though the back goes with the hill.
  const lean = -HIP * Math.tan(clamp(e.pitch, -0.45, 0.45)) * 0.8;
  const nose = run * 0.09 * Math.sin((e.step + 0.12) * Math.PI * 2);
  const bank = clamp(e.bank ?? 0, -0.8, 0.8);
  const bob = run * 0.045 * wave - 0.012 - going * 0.012 - run * 0.022 - Math.abs(bank) * 0.12 - lean * lean * 1.1;
  // Down on its knees first and then its haunches, with its feet folded in under the wool.
  const lie = e.lie ?? 0;
  const foreDown = smooth(0, 0.6, lie);
  const hindDown = smooth(0.35, 1, lie);
  const tilt = 0.3 * (foreDown - hindDown);
  off[B.body + 1] = bob - 0.13 * (foreDown + hindDown);
  rot[B.body] = nose + tilt;
  for (const [hip, knee, bend, z, walk, trots, gallop, way] of LEGS) {
    const at = (e.step + 1 - lerp(lerp(walk, trots, trot), gallop, run) + 1) % 1;
    let fore = 0;
    let lift = 0;
    if (at < down) fore = reach * (1 - (2 * at) / down);
    else {
      const k = (at - down) / (1 - down);
      fore = reach * (2 * smooth(0, 1, k) - 1);
      lift = Math.sin(Math.PI * Math.min(1, k * 1.08)) * lerp(lerp(0.05, 0.085, trot), 0.12, run) * Math.max(going, shuffle);
    }
    // From the hip to where the hoof should be, bent at the knee.
    const y = -(HIP + bob - nose * z) + lift + bank * (hip[1] === 'L' ? 0.12 : -0.12);
    const x = fore * going + lean;
    const a = HIP - bend;
    const far = Math.min(Math.hypot(x, y), HIP - 0.0005);
    const line = Math.atan2(-x, -y);
    const upper = line + way * Math.acos(clamp((a * a + far * far - bend * bend) / (2 * a * far), -1, 1));
    const lower = Math.atan2(-(x + a * Math.sin(upper)), -(y + a * Math.cos(upper)));
    const folded = way > 0 ? hindDown : foreDown;
    rot[B[hip]] = lerp(upper, way > 0 ? -1.25 : 1.05, folded) - nose - tilt;
    rot[B[knee]] = lerp(lower - upper, way > 0 ? 2.75 : -2.6, folded);
  }
  const chew = Math.sin(time * 7 + i) * 0.04;
  rot[B.neck] = e.g * 1.15 + run * 0.1 - e.bleat * 0.3;
  rot[B.neck + 1] = (1 - e.g) * e.look * 0.45 + e.g * 0.25 * Math.sin(time * 0.8 + i * 2);
  rot[B.head] = e.g * 0.35 + chew - e.bleat * 0.35;
  rot[B.head + 1] = (1 - e.g) * e.look * 0.5;
  rot[B.tail + 1] = 0.35 * Math.sin(time * 9 + i * 3) * (Math.sin(time * 0.7 + i * 5) > 0.7 ? 1 : 0);
}

interface Out extends Gait {
  p: THREE.Vector3;
  yaw: number;
  want: number;
  graze: number;
  size: number;
  pitch: number;
  on: boolean;
}
/** The sheep of the trial. The trial decides where they go; this moves their feet. */
export class Flock extends Herd {
  private out: Out[];
  constructor(
    ctx: Ctx,
    private world: World,
    rng: Rng,
  ) {
    super(ctx, sheep(ctx.quality === 'high' ? 0.032 : 0.045), 5, rng, 'sheep', 0.95);
    fleece(ctx, this.crowd);
    this.out = Array.from({ length: 5 }, () => ({
      p: new THREE.Vector3(),
      yaw: 0,
      want: 0,
      speed: 0,
      step: rng(),
      g: 1,
      graze: 1,
      look: 0,
      bleat: 0,
      size: rng.range(0.94, 1.08),
      pitch: 0,
      on: false,
    }));
  }
  set(i: number, x: number, z: number, yaw: number, speed: number, graze: number) {
    const e = this.out[i];
    if (!e) return;
    if (!e.on) {
      e.p.y = this.world.heightAt(x, z);
      e.yaw = yaw;
    }
    e.on = true;
    this.presence = this.target = 1;
    e.p.x = x;
    e.p.z = z;
    e.want = yaw;
    e.speed = speed;
    e.graze = graze;
  }
  clear() {
    for (const e of this.out) e.on = false;
    this.presence = this.target = 0;
  }
  protected tick(dt: number, st: GameState) {
    const h = this.world.heightAt;
    this.out.forEach((e, i) => {
      if (!e.on) return;
      e.yaw += wrapAngle(e.want - e.yaw) * (1 - Math.exp(-12 * dt));
      const s = Math.sin(e.yaw) * 0.32;
      const c = Math.cos(e.yaw) * 0.32;
      e.p.y = damp(e.p.y + climb(e, dt), h(e.p.x, e.p.z), 18, dt);
      e.bank = damp(e.bank ?? 0, (h(e.p.x + c, e.p.z - s) - h(e.p.x - c, e.p.z + s)) / 0.64, 10, dt);
      e.pitch = damp(e.pitch, Math.atan2(h(e.p.x + s, e.p.z + c) - h(e.p.x - s, e.p.z - c), 0.64), 8, dt);
      e.g = damp(e.g, e.graze, 3.2, dt);
      e.bleat = Math.max(0, e.bleat - dt);
      // Every eye on the dog.
      const to = wrapAngle(Math.atan2(st.dog.position.x - e.p.x, st.dog.position.z - e.p.z) - e.yaw);
      e.look = damp(e.look, clamp(to, -1.2, 1.2) * (Math.abs(to) < 2.4 ? 1 : 0), 4, dt);
      stride(this.crowd, this.bone, e, i, this.time, dt);
      if (this.crowd.seen(this.ctx.camera, e.p, 1.5)) this.crowd.add(e.p, e.yaw, e.pitch, 0, e.size);
    });
    const e = this.out[Math.floor(this.rng() * this.out.length)];
    if (e.on && this.call(dt, e.p, 90, 4, 11)) e.bleat = 0.9;
  }
}

const off3 = new THREE.Vector3();

interface Pup {
  home: THREE.Vector3;
  p: THREE.Vector3;
  yaw: number;
  sea: number;
  state: 'rest' | 'flee' | 'swim' | 'haul' | 'stranded';
  t: number;
  up: number;
  lift: number;
  /** 0..1 on the move over land. */
  go: number;
  wave: number;
  look: number;
  size: number;
  bob: number;
  under: number;
  pitch: number;
}

export class Seals extends Herd {
  private pups: Pup[] = [];
  constructor(
    ctx: Ctx,
    private world: World,
    homes: { at: THREE.Vector3; sea: number }[],
    rng: Rng,
    private spray: Spray,
    /** Left lying in the open when the sea goes out. */
    stranded: { at: THREE.Vector3; sea: number }[] = [],
  ) {
    super(
      ctx,
      seal(ctx.quality === 'high' ? 0.036 : ctx.quality === 'medium' ? 0.045 : 0.06),
      homes.length + stranded.length,
      rng,
      'seal',
      0.5,
      true,
      0.16,
    );
    [...stranded, ...homes].forEach((h, i) =>
      this.pups.push({
        home: h.at,
        p: h.at.clone(),
        yaw: h.sea + rng.range(-1, 1),
        sea: h.sea,
        state: i < stranded.length ? 'stranded' : i % 3 === 2 ? 'swim' : 'rest',
        t: rng() * 8,
        up: 0,
        lift: 0,
        go: 0,
        wave: 0,
        look: 0,
        size: rng.range(0.78, 1.12),
        bob: rng() * 6,
        under: 0,
        pitch: 0,
      }),
    );
  }
  /** The one that has come to see who is on the shore, and the place in the water it watches from. */
  private watcher: Pup | null = null;
  private readonly post = new THREE.Vector3();
  private leaving = 0;
  /** A boat to keep clear of. Live. */
  boat: THREE.Vector3 | null = null;
  /** One comes up at `at` and looks at her. Called again it goes along with her, under water. Null, and it goes home. */
  watch(at: THREE.Vector3 | null, tide: number): void {
    if (!at) {
      if (this.watcher) this.leaving = 3;
      return;
    }
    this.post.copy(at);
    this.leaving = 0;
    if (this.watcher) return;
    const eye = this.ctx.camera.position;
    const show = this.presence * this.pups.length;
    // Whichever is farthest off will not be missed.
    this.watcher = this.pups.reduce<Pup | null>(
      (m, s, i) =>
        i < show && s.state !== 'stranded' && s.p.distanceTo(eye) > Math.max(s.under > 0.8 ? 12 : 48, m ? m.p.distanceTo(eye) : 0) ? s : m,
      null,
    );
    const s = this.watcher;
    if (!s) return;
    s.state = 'swim';
    s.p.set(at.x, tide - 1.4, at.z);
    s.under = 1;
    s.t = 1e9;
    s.yaw = Math.atan2(eye.x - at.x, eye.z - at.z);
  }
  get watching(): THREE.Vector3 | null {
    return this.watcher?.p ?? null;
  }
  /** Has it its head out? */
  get up(): boolean {
    return !!this.watcher && this.watcher.under < 0.5;
  }
  get homes(): THREE.Vector3[] {
    return this.pups.map((s) => s.home);
  }
  protected tick(dt: number, st: GameState) {
    const { rot, off } = this.crowd;
    const B = this.bone;
    const cam = this.ctx.camera.position;
    const show = this.presence * this.pups.length;
    if (this.leaving > 0 && (this.leaving -= dt) <= 0 && this.watcher) {
      const s = this.watcher;
      s.p.set(s.home.x + Math.sin(s.sea) * 9, st.tide - 1, s.home.z + Math.cos(s.sea) * 9);
      s.t = 12;
      this.watcher = null;
    }
    for (let i = 0; i < this.pups.length; i++) {
      if (i >= show) break;
      const s = this.pups[i];
      if (s.p.distanceToSquared(cam) > 260 * 260) continue;
      if (s.state === 'stranded' && s.home.y < st.tide + 0.15) continue;
      const pl = st.player.position;
      const dog = st.dog.position;
      const dp = Math.hypot(pl.x - s.p.x, pl.z - s.p.z);
      const dd = Math.hypot(dog.x - s.p.x, dog.z - s.p.z);
      const near = Math.min(dp, dd + 1);
      const who = dp < dd ? pl : dog;
      const to = Math.atan2(who.x - s.p.x, who.z - s.p.z);
      s.t -= dt;
      const sin = Math.sin(s.yaw);
      const cos = Math.cos(s.yaw);
      let y = this.world.heightAt(s.p.x, s.p.z);
      const afloat = y < st.tide - 0.5;
      let lift = 0;
      let speed = 0;
      let stretch = 0;
      if (s.state === 'rest') {
        // Basking like a banana; watchful when you come closer.
        lift = near < 20 ? 0.8 : s.t % 9 < 3 ? 0.55 : 0.05;
        // A good stretch now and then, both ends up like a boat, and a scratch with one flipper.
        stretch = smooth(0, 0.06, (this.time * 0.045 + i * 0.37) % 1) * (1 - smooth(0.2, 0.26, (this.time * 0.045 + i * 0.37) % 1));
        lift += stretch * 0.9;
        s.look = damp(s.look, near < 20 ? clamp(wrapAngle(to - s.yaw), -1.2, 1.2) : Math.sin(this.time * 0.3 + i) * 0.5, 3, dt);
        if (near < 7.5) {
          s.state = 'flee';
          this.ctx.events.emit('wildlife:call', { kind: 'seal', position: s.p });
        }
      } else if (s.state === 'stranded') {
        // Nowhere to go and not much bothered: it turns its whole front end to watch you by.
        lift = near < 26 ? 0.95 : 0.2;
        s.look = damp(s.look, near < 26 ? clamp(wrapAngle(to - s.yaw), -1.3, 1.3) : 0, 2.2, dt);
        const off = wrapAngle(to - s.yaw);
        const turn = near < 14 && Math.abs(off) > 0.8;
        if (turn) s.wave += dt * 6;
        s.up = damp(s.up, turn ? 1 : 0, 5, dt);
        s.yaw = wrapAngle(s.yaw + (turn ? Math.sign(off) * Math.max(0, Math.sin(s.wave)) * dt * 1.5 : 0));
        if (near < 5 && s.t < 0) {
          s.t = 7 + this.rng() * 6;
          this.barker = i;
          this.barkStart = this.time;
          this.ctx.events.emit('wildlife:call', { kind: 'seal', position: s.p });
        }
      } else if (s.state === 'flee' || s.state === 'haul') {
        const goal = s.state === 'flee' ? s.sea : Math.atan2(s.home.x - s.p.x, s.home.z - s.p.z);
        s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(goal - s.yaw), -1, 1) * dt * 2.6);
        s.wave += dt * (s.state === 'flee' ? 9.5 : 6);
        speed = (s.state === 'flee' ? 2.3 : 0.9) * Math.max(0, Math.sin(s.wave)) * 1.6;
        lift = 0.45;
        s.look = damp(s.look, 0, 4, dt);
        if (s.state === 'flee' && y < st.tide - 0.75) {
          s.state = 'swim';
          s.t = 14 + this.rng() * 16;
          this.spray.splash(s.p, st.tide, 1.1);
        }
        if (s.state === 'haul' && s.p.distanceTo(s.home) < 0.8) {
          s.state = 'rest';
          s.t = 10;
        }
      } else {
        // In the water: circle, bob up, stare, sink.
        const mine = s === this.watcher;
        const cyc = (this.time * 0.09 + s.bob) % 1;
        const off = mine ? Math.hypot(this.post.x - s.p.x, this.post.z - s.p.z) : 0;
        // Its own business can wait: this one stays up as long as it is near enough to see.
        const down = mine ? off > 7 || this.leaving > 0 || (s.under > 0.4 && off > 2) : cyc > 0.62;
        s.under = damp(s.under, down ? 1 : 0, 2, dt);
        const out = 9;
        v.set(s.home.x + Math.sin(s.sea) * out, 0, s.home.z + Math.cos(s.sea) * out);
        for (let k = 0; k < 3 && this.world.heightAt(v.x, v.z) > st.tide - 1; k++) {
          v.x += Math.sin(s.sea) * 7;
          v.z += Math.cos(s.sea) * 7;
        }
        const a = this.time * 0.14 + i * 2;
        v.x += Math.sin(a) * 4;
        v.z += Math.cos(a) * 4;
        if (mine) v.copy(this.post);
        const goal = s.under > 0.4 ? Math.atan2(v.x - s.p.x, v.z - s.p.z) : near < 40 ? to : a;
        s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(goal - s.yaw), -1, 1) * dt * 1.6);
        speed = mine ? 0.06 + s.under * clamp(off * 0.6, 0.4, 4.5) : 0.25 + s.under * 1.4;
        if (s.t < 0 && near > 24) s.state = 'haul';
        if (s.t < 0) s.t = 8;
      }
      s.p.x += sin * speed * dt;
      s.p.z += cos * speed * dt;
      if (this.boat && s.state === 'swim') {
        const dx = s.p.x - this.boat.x;
        const dz = s.p.z - this.boat.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d < 5.5) {
          s.p.x += (dx / d) * (5.5 - d);
          s.p.z += (dz / d) * (5.5 - d);
        }
      }
      y = this.world.heightAt(s.p.x, s.p.z);
      const swim = s.state === 'swim' || afloat;
      const floatY = (swim ? seaAt(this.world, s.p.x, s.p.z, st) : st.tide) - 0.3 - s.under * 0.7 + Math.sin(this.time * 1.5 + i) * 0.05;
      s.p.y = damp(s.p.y, swim ? Math.max(floatY, y) : y, swim ? 5 : 14, dt);
      const f = this.world.heightAt(s.p.x + sin * 0.6, s.p.z + cos * 0.6);
      const b = this.world.heightAt(s.p.x - sin * 0.6, s.p.z - cos * 0.6);
      s.pitch = damp(s.pitch, swim ? 0.95 * (1 - s.under) - 0.1 : Math.atan2(f - b, 1.2), 4, dt);
      s.lift = damp(s.lift, swim ? 0.0 : lift, 3, dt);
      const hump = s.state === 'flee' || s.state === 'haul' ? Math.sin(s.wave) : s.state === 'stranded' ? Math.sin(s.wave) * s.up * 0.5 : 0;
      // It goes like a caterpillar: the back arches up while both ends stay down, then the chest reaches out.
      const arch = Math.max(0, hump) + Math.min(0, hump) * 0.35;
      const moving = s.state === 'flee' || s.state === 'haul' ? 1 : 0;
      s.go = damp(s.go, moving, 5, dt);
      rot[B.body] = 0;
      off[B.body + 1] = Math.max(0, hump) * 0.06;
      rot[B.chest] = -s.lift * 0.42 + arch * 0.42;
      rot[B.head] = -s.lift * 0.12 - arch * 0.34 - (swim ? (s.pitch + 0.1) * -0.75 : 0) + this.barkA(i) * -0.35;
      rot[B.chest + 1] = s.look * 0.35;
      rot[B.head + 1] = s.look * 0.6;
      rot[B.rear] = s.lift * 0.35 * (1 - s.go) - arch * 0.44;
      rot[B.tail] = s.lift * 0.35 * (1 - s.go * 0.7) + arch * 0.4 + (swim ? 0.25 * Math.sin(this.time * 4 + i) : 0);
      rot[B.finL + 2] = -hump * 0.3 - s.lift * 0.25;
      rot[B.finR + 2] = -rot[B.finL + 2];
      if (stretch > 0) rot[B.finL + 2] += stretch * (1.2 + 0.35 * Math.sin(this.time * 11));
      rot[B.finL + 1] = swim ? Math.sin(this.time * 2) * 0.3 : 0;
      rot[B.finR + 1] = -rot[B.finL + 1];
      if (this.crowd.seen(this.ctx.camera, s.p, 1.5)) this.crowd.add(s.p, s.yaw, s.pitch, 0, s.size * smooth(0, 1, show - i));
    }
    const i = Math.floor(this.rng() * Math.max(1, Math.floor(show)));
    if (this.pups[i] && this.call(dt, this.pups[i].p, 130, 9, 24)) {
      this.barker = i;
      this.barkStart = this.time;
    }
  }
  private barker = -1;
  private barkStart = 0;
  private barkA(i: number) {
    return i === this.barker ? Math.sin(clamp((this.time - this.barkStart) / 1.1) * Math.PI) : 0;
  }
}

interface Jack {
  home: THREE.Vector3;
  p: THREE.Vector3;
  yaw: number;
  want: number;
  speed: number;
  t: number;
  hop: number;
  up: number;
  flee: number;
  /** What it is running from, when that is a fox. */
  from: THREE.Vector3 | null;
  pitch: number;
  /** The hare it is boxing with. */
  foe: Jack | null;
  /** Down the road towards her with its mind elsewhere: 1 coming, 2 up on its haunches and staring, 3 off along the road in front of her. Neither it nor boxers in the road mind the dog. */
  bold: 0 | 1 | 2 | 3;
  /** Which side of her it keeps to, 1 for her right, and for how long yet. */
  hand: number;
  lead: number;
}

/** Seconds that a hare will run along the road in front of her before it has had enough. */
const LEAD = 4.5;
/** Which side of her to try, its own first, and how far out for every metre from the camera. */
const BESIDE = [
  [1, 0.2],
  [1, 0.13],
  [-1, 0.2],
  [-1, 0.13],
] as const;

export class Hares extends Herd {
  private jacks: Jack[] = [];
  private boxT = 3;
  private round = 0;
  constructor(
    ctx: Ctx,
    private world: World,
    homes: THREE.Vector3[],
    rng: Rng,
  ) {
    super(ctx, hare(0.0165, ctx.quality === 'low'), homes.length, rng, 'hare', 0.95, true, 0.8);
    if (ctx.quality !== 'low') this.crowd.pelt(ctx.quality === 'high' ? 8 : 5, 0.0036, 9, PELTS.hare);
    // They live in pairs, near enough to quarrel.
    homes.forEach((at, i) => {
      let h = at;
      if (i % 2) {
        const a = rng() * 6.283;
        const x = homes[i - 1].x + Math.sin(a) * 5;
        const z = homes[i - 1].z + Math.cos(a) * 5;
        const y = world.heightAt(x, z);
        if (Math.abs(y - homes[i - 1].y) < 1.6) h = new THREE.Vector3(x, y, z);
      }
      this.jacks.push({
        home: h,
        p: h.clone(),
        yaw: rng() * 6.28,
        want: rng() * 6.28,
        speed: 0,
        t: rng() * 4,
        hop: 0,
        up: 0,
        flee: 0,
        from: null,
        pitch: 0,
        foe: null,
        bold: 0,
        hand: 1,
        lead: 0,
      });
    });
  }
  /** Somebody will be by here soon: the pair farthest from `from` are at these two places instead, at each other, or else the first of them is on its way down the road to her. */
  meet(from: THREE.Vector3, one: THREE.Vector3, other: THREE.Vector3, box: boolean, hand: number): boolean {
    // Never one that she is looking at.
    let far = 40;
    let at = -1;
    const show = this.presence * this.jacks.length;
    for (let i = 0; i + 1 < show; i += 2) {
      const d = Math.min(this.jacks[i].p.distanceTo(from), this.jacks[i + 1].p.distanceTo(from));
      if (d < far || this.crowd.seen(this.ctx.camera, this.jacks[i].p, 1) || this.crowd.seen(this.ctx.camera, this.jacks[i + 1].p, 1))
        continue;
      far = d;
      at = i;
    }
    if (at < 0) return false;
    this.met = this.jacks.slice(at, at + 2);
    [one, other].forEach((p, k) => {
      const h = this.jacks[at + k];
      h.home = p.clone();
      h.p.copy(p);
      h.yaw = h.want = Math.atan2(from.x - p.x, from.z - p.z) + (k ? -0.7 : 0.7);
      h.speed = h.flee = 0;
      h.t = 5;
      h.up = 1;
      h.foe = null;
      h.bold = box || !k ? 1 : 0;
      h.hand = hand;
      h.lead = LEAD;
    });
    if (box) {
      const [a, b] = [this.jacks[at], this.jacks[at + 1]];
      a.foe = b;
      b.foe = a;
      this.round = 14;
      this.boxT = 34;
    } else this.boxT = Math.max(this.boxT, 25);
    return true;
  }
  /** The two that were put in her way last. */
  met: readonly { p: THREE.Vector3 }[] = [];
  /** Where one that runs before her belongs: `on` metres ahead, and to its own side of the picture, clear of her back and inside the edge however narrow it is. */
  private before(h: Jack, pl: THREE.Vector3, vx: number, vz: number, on: number): void {
    const { camera } = this.ctx;
    const e = camera.matrixWorld.elements;
    const l = Math.hypot(e[8], e[10]) || 1;
    let fx = -e[8] / l;
    let fz = -e[10] / l;
    const pace = Math.hypot(vx, vz);
    // If she is looking off to the side, it is still the way she is going that counts.
    if (pace > 1 && (fx * vx + fz * vz) / pace < 0.75) {
      fx = vx / pace;
      fz = vz / pace;
    }
    const c = camera.position;
    const back = Math.max(2, (pl.x - c.x) * fx + (pl.z - c.z) * fz);
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    // On the bare road if there is any to either side of her: long grass would hide it to the ears.
    // Near enough to fill a thirtieth of the height of the picture, or more, whatever the lens.
    const far = h.foe ? back + on : Math.max(back + 4.5, Math.min(back + on, 7.8 / Math.tan((camera.fov * Math.PI) / 360)));
    let best = Infinity;
    let hand = h.hand;
    for (const [side, part] of BESIDE) {
      const out = side * h.hand * far * Math.min(part, wide * 0.6);
      const x = c.x + fx * far - fz * out;
      const z = c.z + fz * far + fx * out;
      const deep = this.world.coverAt?.(x, z) ?? 0;
      if (deep > best - 0.1) continue;
      best = deep;
      hand = side * h.hand;
      v.set(x, 0, z);
      if (deep < 0.12) break;
    }
    h.hand = hand;
  }
  /** Has it slipped out of the picture, by her turning off some other way? */
  private astray(h: Jack): boolean {
    const { camera } = this.ctx;
    v.copy(h.p).project(camera);
    return v.z > 1 || Math.abs(v.x) > 0.9;
  }
  /** Moves the first pairs to where others would have them. */
  near(places: THREE.Vector3[]) {
    places.forEach((at, k) => {
      for (const i of [k * 2, k * 2 + 1]) {
        const h = this.jacks[i];
        if (!h) continue;
        const x = at.x + (i % 2) * 2.6;
        const y = this.world.heightAt(x, at.z);
        h.home = new THREE.Vector3(x, y, at.z);
        h.p.copy(h.home);
      }
    });
  }
  /** The nearest one that suspects nothing. */
  quarry(from: THREE.Vector3, r: number): { p: THREE.Vector3; up: number } | null {
    let best: Jack | null = null;
    const show = this.presence * this.jacks.length;
    for (let i = 0; i < this.jacks.length && i < show; i++) {
      const h = this.jacks[i];
      const d = h.p.distanceTo(from);
      if (h.flee > 0 || d > r || d < 6) continue;
      r = d;
      best = h;
    }
    return best;
  }
  /** Something has broken cover behind this one, and it goes, and its neighbours with it. */
  bolt(prey: { p: THREE.Vector3 }, from: THREE.Vector3) {
    for (const h of this.jacks) {
      if (h !== prey && h.p.distanceTo(prey.p) > 7) continue;
      h.flee = 3.4;
      h.from = from;
      h.t = 0.6;
      h.want = Math.atan2(h.p.x - from.x, h.p.z - from.z);
    }
  }
  protected tick(dt: number, st: GameState) {
    const { rot, off } = this.crowd;
    const B = this.bone;
    const cam = this.ctx.camera.position;
    const show = this.presence * this.jacks.length;
    // Every so often two of them stand up and box.
    this.boxT -= dt;
    this.round -= dt;
    if (this.boxT < 0) {
      this.boxT = 3;
      let best: Jack | null = null;
      let least = 70;
      for (let i = 0; i + 1 < show; i += 2) {
        const [a, b] = [this.jacks[i], this.jacks[i + 1]];
        const d = a.p.distanceTo(st.player.position);
        if (a.flee > 0 || b.flee > 0 || a.p.distanceTo(b.p) > 40 || d > least) continue;
        least = d;
        best = a;
      }
      if (best) {
        const b = this.jacks[this.jacks.indexOf(best) + 1];
        best.foe = b;
        b.foe = best;
        this.round = 9 + this.rng() * 5;
        this.boxT = this.round + 9 + this.rng() * 12;
      }
    }
    for (let i = 0; i < this.jacks.length; i++) {
      if (i >= show) break;
      const h = this.jacks[i];
      if (h.p.distanceToSquared(cam) > 110 * 110) continue;
      const dog = st.dog.position;
      const pl = st.player.position;
      const dd = Math.hypot(dog.x - h.p.x, dog.z - h.p.z);
      const dp = Math.hypot(pl.x - h.p.x, pl.z - h.p.z);
      const near = h.bold ? Math.min(dd + 7, h.lead > 0 ? dp + 5.5 : dp) : Math.min(dd, dp);
      h.t -= dt;
      let fight = false;
      h.flee = Math.max(0, h.flee - dt);
      if (near < 8.5 && h.flee < 0.5) {
        if (h.flee === 0) this.ctx.events.emit('wildlife:call', { kind: 'hare', position: h.p });
        h.flee = 2.6;
        h.from = null;
        if (h.bold) {
          // Across in front of her, whichever side it is on, and then away.
          const vx = st.player.velocity.x;
          const vz = st.player.velocity.z;
          const side = Math.sign((h.p.x - pl.x) * vz - (h.p.z - pl.z) * vx) || 1;
          h.want = Math.atan2(h.p.x - pl.x, h.p.z - pl.z) - side * (h.foe ? -0.7 : 1);
          h.t = 0.9;
          h.bold = 0;
        }
      }
      if (h.flee > 0) {
        // jinks as it goes
        const t = h.from ?? (dd < dp ? dog : pl);
        if (h.t < 0) {
          h.t = 0.35 + this.rng() * 0.5;
          h.want = Math.atan2(h.p.x - t.x, h.p.z - t.z) + (this.rng() - 0.5) * 1.9;
        }
        h.speed = damp(h.speed, 11, 5, dt);
        if (h.foe) h.foe = h.foe.foe = null;
      } else if (h.bold === 3) {
        // Off along the road in front of her, no faster than it need, till it thinks of the field.
        const { x: vx, z: vz } = st.player.velocity;
        const pace = Math.hypot(vx, vz);
        // Boxers run on until they have room for another round.
        const on = h.foe ? 10.5 : 7;
        this.before(h, pl, vx, vz, on);
        if (h.foe && h === this.met[1]) {
          v.x -= vx * 0.13;
          v.z -= vz * 0.13;
        }
        const ax = v.x - h.p.x + vx * 0.45;
        const az = v.z - h.p.z + vz * 0.45;
        const go = Math.hypot(ax, az);
        const still = pace < 1 && go < 2.5;
        if (!still) h.want = Math.atan2(ax, az);
        h.speed = damp(h.speed, still ? 0 : clamp(go * 2.2, 0, 11.5), 7, dt);
        if (!still) h.lead -= dt;
        if (h.foe && ((dp > 9.8 && !this.astray(h)) || h.lead < 0)) {
          h.bold = 1;
          this.round = Math.max(this.round, 5);
        }
        if (dp > 60) h.bold = 0;
      } else if (h.bold && !h.foe) {
        // Loping along, and then it looks up.
        this.before(h, pl, st.player.velocity.x, st.player.velocity.z, 8);
        h.want = h.bold === 1 ? Math.atan2(v.x - h.p.x, v.z - h.p.z) : Math.atan2(pl.x - h.p.x, pl.z - h.p.z);
        if (h.bold === 1 && dp < 17) {
          h.bold = 2;
          h.t = 4;
        }
        // One look is enough, or less if she is on top of it. If she has turned off some other way it is before her there too.
        const lost = this.astray(h);
        if (h.bold === 2 && (dp < 9.5 || h.t < 3 || lost)) h.bold = 3;
        h.speed = damp(h.speed, h.bold === 1 ? (lost ? 9 : 4.2) : 0, h.bold === 1 ? 3 : 7, dt);
        if (h.t < -6 || dp > 95) h.bold = 0;
      } else if (
        h.foe &&
        h.bold &&
        h.lead > 0 &&
        (Math.min(dp, Math.hypot(pl.x - h.foe.p.x, pl.z - h.foe.p.z)) < 7 || (dp < 24 && this.astray(h)))
      ) {
        h.bold = h.foe.bold = 3;
      } else if (h.foe && this.round > 0) {
        const d = Math.hypot(h.foe.p.x - h.p.x, h.foe.p.z - h.p.z);
        h.want = Math.atan2(h.foe.p.x - h.p.x, h.foe.p.z - h.p.z);
        h.speed = damp(h.speed, d > 0.5 ? Math.min(5, 0.4 + d * 1.4) : d < 0.38 ? -0.5 : 0, 9, dt);
        fight = d < 0.68;
        h.t = 2;
      } else {
        h.foe = null;
        h.speed = damp(h.speed, h.t > 2.4 && near > 15 ? 0.7 : 0, 4, dt);
        if (h.t < 0) {
          h.t = 1.5 + this.rng() * 4;
          h.want = h.p.distanceTo(h.home) > 18 ? Math.atan2(h.home.x - h.p.x, h.home.z - h.p.z) : h.yaw + (this.rng() - 0.5) * 2.4;
        }
      }
      h.yaw = wrapAngle(h.yaw + clamp(wrapAngle(h.want - h.yaw), -1, 1) * dt * 7);
      const s = Math.sin(h.yaw);
      const c = Math.cos(h.yaw);
      const nx = h.p.x + s * h.speed * dt;
      const nz = h.p.z + c * h.speed * dt;
      const y = this.world.heightAt(nx, nz);
      const ahead = this.world.heightAt(nx + s * 0.6, nz + c * 0.6);
      if (ahead > st.tide + 0.4 && Math.abs(ahead - y) < 0.75) {
        h.p.x = nx;
        h.p.z = nz;
        h.p.y = y;
      } else h.want = h.yaw + 1.8;
      h.pitch = damp(h.pitch, Math.atan2(ahead - y, 0.6), 10, dt);
      h.up = damp(h.up, fight || (!h.foe && h.speed < 0.2 && (near < 22 || h.bold || h.t % 5 < 1.6)) ? 1 : 0, 5, dt);
      const run = smooth(0.2, 5, h.speed);
      if (h.speed > 0.15) h.hop += dt * (7 + h.speed * 1.35);
      const a = Math.sin(h.hop);
      const k = h.speed > 0.15 ? 0.35 + 0.65 * run : 0;
      off[B.body + 1] = Math.max(0, a) * 0.17 * k + h.up * 0.035;
      rot[B.body] = -h.up * 0.75 + a * 0.3 * k;
      rot[B.chest] = -h.up * 0.35 - Math.cos(h.hop) * 0.4 * k;
      rot[B.head] = h.up * 0.95 + 0.1 * Math.sin(this.time * 6 + i) * (1 - run);
      rot[B.ears] = -run * 0.95 + 0.12 * Math.sin(this.time * 3 + i);
      rot[B.fore] = h.up * 0.7 - Math.cos(h.hop + 0.4) * 1.05 * k;
      rot[B.hind] = h.up * 0.75 + Math.cos(h.hop) * 1.0 * k;
      rot[B.shank] = Math.max(0, Math.cos(h.hop)) * 0.9 * k;
      if (fight) {
        // Right up on the hind legs, forepaws a blur.
        const beat = this.time * 21 + (i % 2) * 2.2;
        const go = Math.sin(this.time * 1.9 + i * 0.4) > -0.55 ? 1 : 0.15;
        off[B.body + 1] += h.up * (-0.045 + 0.07 * go * Math.max(0, Math.sin(this.time * 8.5 + (i % 2) * 1.6)));
        rot[B.body] -= 0.35 * h.up;
        rot[B.head] += 0.25 * h.up;
        rot[B.fore] = h.up * (-0.9 + 0.75 * go * Math.sin(beat));
        rot[B.ears] = -0.7;
      }
      if (this.crowd.seen(this.ctx.camera, h.p, 1)) this.crowd.add(h.p, h.yaw, h.pitch, 0, 1.15 * smooth(0, 1, show - i));
    }
  }
  /** Nearest hare that is up and running, for the dog to dream about. */
  chase(from: THREE.Vector3): THREE.Vector3 | null {
    for (const h of this.jacks) if (h.flee > 1 && h.p.distanceToSquared(from) < 26 * 26) return h.p;
    return null;
  }
}

/** Leaping in twos and threes along a loop in deep water. */
export class Dolphins extends Herd {
  private at: { lag: number; side: number; was: boolean }[] = [];
  private centre: THREE.Vector3[];
  /** They come in to this pool, if there is one, in place of one of their own. */
  visit(pool: THREE.Vector3 | undefined) {
    if (pool && this.centre.length) this.centre[0] = pool;
  }
  private p = new THREE.Vector3();
  constructor(
    ctx: Ctx,
    private world: World,
    pools: THREE.Vector3[],
    rng: Rng,
    private spray: Spray,
  ) {
    super(ctx, dolphin(ctx.quality === 'high' ? 0.042 : 0.055), pools.length * 5, rng, 'dolphin', 0.25, false);
    this.centre = pools;
    for (let i = 0; i < pools.length * 5; i++)
      this.at.push({ lag: (i % 5) * 0.62 + rng() * 0.25, side: ((i % 3) - 1) * 1.7 + rng() * 0.8, was: false });
  }
  protected tick(dt: number, st: GameState) {
    const { rot } = this.crowd;
    const B = this.bone;
    for (let i = 0; i < this.at.length; i++) {
      const d = this.at[i];
      const c = this.centre[Math.floor(i / 5)];
      const t = this.time - d.lag;
      const R = 24;
      const a = (t * 6.2) / R + Math.floor(i / 5) * 2;
      // leap and dive: a parabola above the water, a shallow arc below
      const beat = (t / 2.1) % 2;
      const up = beat < 1 ? 4 * beat * (1 - beat) : -4 * (beat - 1) * (2 - beat);
      const slope = beat < 1 ? 1 - 2 * beat : -(1 - 2 * (beat - 1));
      this.p.set(c.x + Math.sin(a) * (R + d.side), 0, c.z + Math.cos(a) * (R + d.side));
      const sea = seaAt(this.world, this.p.x, this.p.z, st);
      this.p.y = sea - 0.35 + (up > 0 ? up * 2.0 : up * 1.5);
      const over = this.p.y > sea - 0.1;
      if (over !== d.was) {
        d.was = over;
        if (this.p.distanceTo(this.ctx.camera.position) < 260) this.spray.splash(this.p, sea, over ? 1.4 : 2.1);
        if (over && i % 5 === 0) this.call(4, this.p, 220, 8, 20);
      }
      const pitch = Math.atan2(slope * 7.6, 6.2);
      // Water streams off the tail as it climbs.
      if (over && slope > -0.2 && this.presence > 0.5 && this.p.distanceToSquared(this.ctx.camera.position) < 3600)
        for (let k = 0; k < 2; k++) {
          const l = this.rng() * -1.1,
            fx = Math.cos(a),
            fz = -Math.sin(a);
          this.spray.puff(
            this.p.x + fx * l + (this.rng() - 0.5) * 0.2,
            this.p.y + Math.sin(pitch) * l - 0.1,
            this.p.z + fz * l + (this.rng() - 0.5) * 0.2,
            fx * 2.4,
            slope * 2 - this.rng(),
            fz * 2.4,
            0.018 + this.rng() * 0.022,
            0.6 + this.rng() * 0.3,
            0.9,
          );
        }
      rot[B.head] = -pitch * 0.18;
      rot[B.rear] = 0.25 * Math.sin(t * 7) - pitch * 0.2;
      rot[B.tail] = 0.4 * Math.sin(t * 7 - 0.9) - pitch * 0.2;
      this.crowd.add(this.p, a + Math.PI / 2, pitch, 0, 1.1 * clamp(this.presence * 3));
    }
  }
}

interface Leviathan {
  c: THREE.Vector3;
  yaw: number;
  t: number;
  plan: 'cruise' | 'breach' | 'sound';
  blown: boolean;
  fell: boolean;
  drip: number;
  size: number;
}

/** They come for the last light. */
export class Whales extends Herd {
  private pod: Leviathan[] = [];
  private p = new THREE.Vector3();
  constructor(
    ctx: Ctx,
    pools: THREE.Vector3[],
    rng: Rng,
    private spray: Spray,
  ) {
    super(ctx, whale(ctx.quality === 'high' ? 0.26 : 0.34), pools.length, rng, 'whale', 0.35, false);
    pools.forEach((c, i) =>
      this.pod.push({
        c: c.clone(),
        yaw: rng() * 6.28,
        t: -i * 3.1,
        plan: i % 2 ? 'cruise' : 'breach',
        blown: false,
        fell: false,
        drip: 0,
        size: rng.range(1.15, 1.5),
      }),
    );
  }
  /** Where to point a camera. */
  get first(): THREE.Vector3 | undefined {
    return this.pod[0]?.c;
  }
  /** One of them leaps now. */
  breach(i = 0, yaw = this.pod[i]?.yaw) {
    const w = this.pod[i];
    if (w) Object.assign(w, { plan: 'breach', t: 0, blown: false, fell: false, yaw });
  }
  protected tick(dt: number, st: GameState) {
    const { rot } = this.crowd;
    // The northern lights on wet skin.
    this.crowd.glow.value.setRGB(0.12, 0.4, 0.38).multiplyScalar(st.finale);
    const B = this.bone;
    for (let i = 0; i < this.pod.length; i++) {
      const w = this.pod[i];
      w.t += dt;
      const s = Math.sin(w.yaw);
      const c = Math.cos(w.yaw);
      rot.fill(0);
      let y = -9;
      let pitch = 0;
      let roll = 0;
      let ahead = 0;
      const z = w.size;
      if (w.t < 0) continue;
      if (w.plan === 'breach') {
        // Up out of the sea, a slow roll in the air, and the whole weight coming down.
        const T = 6.5;
        const top = 2.1;
        const g = w.t - top;
        const slam = top + 1.08;
        // Thrown clear like anything else that heavy, then slowed by the water.
        y = 4 * z - 4.9 * g * g;
        if (w.t > slam) y = -1.2 * z * (1 - Math.exp(-(w.t - slam) * 3)) - Math.pow(w.t - slam, 2) * 1.6 * z;
        pitch = 1.44 - smooth(top - 0.35, slam + 0.1, w.t) * 1.5;
        roll = smooth(0.5, slam + 0.3, w.t) * 2.5;
        ahead = Math.min(w.t, slam) * 1.5 * z;
        const spread = smooth(0.45, 1.3, w.t) * (1 - smooth(slam, slam + 0.6, w.t) * 0.6);
        const beat = Math.sin(w.t * 2.6) * 0.16;
        rot[B.finL + 2] = (0.95 + beat) * spread;
        rot[B.finR + 2] = -(0.95 - beat) * spread;
        rot[B.finL + 1] = -0.25 * spread;
        rot[B.finR + 1] = 0.25 * spread;
        const arch = Math.sin(clamp(w.t / slam) * Math.PI);
        rot[B.rear] = -0.24 + 0.3 * smooth(0.6, slam, w.t);
        rot[B.stock] = -0.2 + 0.34 * smooth(0.8, slam, w.t);
        rot[B.fluke] = -0.25 * arch;
        rot[B.head] = -0.16 * arch;
        if (y > -6.2 * z && !w.blown) {
          w.blown = true;
          this.spray.splash(this.at(w, ahead + 1.2 * z, st), st.tide, 6 * z);
          this.ctx.events.emit('wildlife:call', { kind: 'whale', position: this.p });
        }
        if (y > -6 * z && w.t < slam && (w.drip -= dt) < 0) {
          w.drip = 0.033;
          const r = this.rng,
            sp = Math.sin(pitch),
            cp = Math.cos(pitch),
            rise = clamp(-9.8 * g, -6, 9);
          // Water pouring off him: it leaves at his own speed and falls behind.
          for (let k = 0; k < 4; k++) {
            const l = (r() * 9.5 - 4.5) * z,
              h = y + sp * l,
              a = r() * 6.28;
            if (h < 0.3) continue;
            const wide = (1 - Math.abs(l) / (7 * z)) * 1.25 * z,
              f = ahead + cp * l;
            this.spray.puff(
              w.c.x + s * f + Math.sin(a) * wide,
              st.tide + h,
              w.c.z + c * f + Math.cos(a) * wide,
              Math.sin(a) * 1.1,
              rise * 0.55 - r() * 1.5,
              Math.cos(a) * 1.1,
              0.25 + r() * 0.5,
              0.9 + r() * 0.5,
              0.42,
            );
          }
          // The sea boiling round the place where he comes through it.
          const l = -y / Math.max(sp, 0.3);
          if (Math.abs(l) < 6.5 * z) {
            const f = ahead + cp * l,
              girth = (1 - Math.abs(l) / (8.5 * z)) * 1.7 * z;
            for (let k = 0; k < 4; k++) {
              const a = r() * 6.28,
                out = 1 + r() * 2.6;
              this.spray.puff(
                w.c.x + s * f + Math.sin(a) * girth,
                st.tide + 0.1,
                w.c.z + c * f + Math.cos(a) * girth,
                Math.sin(a) * out,
                2 + r() * r() * 6,
                Math.cos(a) * out,
                (0.35 + r() * 0.75) * z,
                0.8 + r() * 0.6,
                0.7,
              );
            }
            if (r() < 0.12) this.spray.puff(w.c.x + s * f, st.tide + 0.3, w.c.z + c * f, 0, 0, 0, (4 + r() * 3) * z, 3.5, 0.5, true);
          }
        }
        if (w.t > slam - 0.16 && !w.fell) {
          w.fell = true;
          this.spray.splash(this.at(w, ahead + 4 * z, st), st.tide, 12 * z);
          this.spray.splash(this.at(w, ahead - 1.5 * z, st), st.tide, 10 * z);
          this.ctx.events.emit('player:splash', { position: this.p });
        }
        if (w.t > T) this.next(w, 'cruise', 5 + this.rng() * 5);
      } else {
        // Roll up, breathe, arch, and lift the tail.
        const T = w.plan === 'sound' ? 12 : 9;
        const u = clamp(w.t / T);
        ahead = w.t * 2.4;
        const h = Math.sin(clamp(u * 1.05) * Math.PI);
        y = -4.5 * z + h * 4.7 * z;
        pitch = Math.cos(clamp(u * 1.05) * Math.PI) * 0.26;
        rot[B.rear] = 0.1 * Math.sin(w.t * 1.4);
        rot[B.stock] = 0.18 * Math.sin(w.t * 1.4 - 0.7);
        rot[B.fluke] = 0.3 * Math.sin(w.t * 1.4 - 1.3);
        if (w.plan === 'sound') {
          const k = smooth(0.52, 0.8, u);
          pitch -= k * 0.95;
          y -= k * 1.5 * z;
          rot[B.rear] -= k * 0.25;
          rot[B.stock] += k * 0.25;
          rot[B.fluke] += k * 0.65 - smooth(0.8, 1, u) * 0.9;
        }
        if (u > 0.3 && !w.blown) {
          w.blown = true;
          this.at(w, ahead + 2.6 * z, st);
          this.spray.blow(this.p.x, st.tide + z * 0.9, this.p.z, 3.4 * z);
          this.ctx.events.emit('wildlife:call', { kind: 'whale', position: this.p });
        }
        if (u >= 1) {
          const r = this.rng();
          this.next(w, r < 0.42 ? 'breach' : r < 0.75 ? 'sound' : 'cruise', 4 + this.rng() * 9);
        }
      }
      this.p.set(w.c.x + s * ahead, st.tide + y, w.c.z + c * ahead);
      this.crowd.add(this.p, w.yaw, pitch, roll, z);
    }
  }
  private at(w: Leviathan, ahead: number, st: GameState) {
    return this.p.set(w.c.x + Math.sin(w.yaw) * ahead, st.tide, w.c.z + Math.cos(w.yaw) * ahead);
  }
  private next(w: Leviathan, plan: Leviathan['plan'], rest: number) {
    w.plan = plan;
    w.t = -rest;
    w.blown = w.fell = false;
    w.yaw = this.rng() * 6.28;
  }
}

interface Scuttler {
  home: THREE.Vector3;
  p: THREE.Vector3;
  yaw: number;
  side: number;
  speed: number;
  want: number;
  step: number;
  claws: number;
  t: number;
  dare: number;
  size: number;
  pitch: number;
  roll: number;
}

/** Crabs on the bare sea floor: sideways, in short bursts, claws up when you come too close. */
export class Crabs extends Herd {
  private all: Scuttler[] = [];
  constructor(
    ctx: Ctx,
    private world: World,
    homes: THREE.Vector3[],
    rng: Rng,
  ) {
    super(ctx, crab(ctx.quality === 'high' ? 0.0105 : 0.0135), homes.length, rng, 'crab', 0.4);
    for (const h of homes)
      this.all.push({
        home: h,
        p: h.clone(),
        yaw: rng() * 6.28,
        side: rng() < 0.5 ? 1 : -1,
        speed: 0,
        want: 0,
        step: rng(),
        claws: 0,
        t: rng() * 4,
        dare: rng.range(2.6, 5),
        size: rng.range(0.75, 1.35),
        pitch: 0,
        roll: 0,
      });
  }
  protected tick(dt: number, st: GameState) {
    const { rot, off } = this.crowd;
    const B = this.bone;
    const h = this.world.heightAt;
    const cam = this.ctx.camera.position;
    const pl = st.player.position;
    const dog = st.dog.position;
    const show = this.presence * this.all.length;
    for (let i = 0; i < this.all.length && i < show; i++) {
      const c = this.all[i];
      if (c.p.y < st.tide + 0.05 || c.p.distanceToSquared(cam) > 60 * 60) continue;
      const dp = Math.hypot(pl.x - c.p.x, pl.z - c.p.z);
      const dd = Math.hypot(dog.x - c.p.x, dog.z - c.p.z);
      const near = Math.min(dp, dd);
      const who = dp < dd ? pl : dog;
      const to = Math.atan2(who.x - c.p.x, who.z - c.p.z);
      c.t -= dt;
      if (near < c.dare) {
        // Face the giant and slide away across its path, whichever way is easier.
        c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(to - c.yaw), -1, 1) * dt * 7);
        if (c.t < 0) {
          const s = Math.sin(to + Math.PI / 2);
          const k = Math.cos(to + Math.PI / 2);
          const v = who === pl ? st.player.velocity : null;
          c.side = v && Math.abs(v.x * s + v.z * k) > 0.3 ? -Math.sign(v.x * s + v.z * k) : c.side;
          c.t = 0.5 + this.rng() * 0.5;
          c.want = 1.5 + this.rng() * 1.1;
        }
      } else if (c.t < 0) {
        const far = Math.hypot(c.home.x - c.p.x, c.home.z - c.p.z);
        c.t = 0.4 + this.rng() * (c.want > 0 ? 3.5 : 0.8);
        c.want = c.want > 0 ? 0 : 0.35 + this.rng() * 0.5;
        if (this.rng() < 0.4) c.side = -c.side;
        if (far > 3) {
          c.yaw = Math.atan2(c.home.x - c.p.x, c.home.z - c.p.z) - (Math.PI / 2) * c.side;
        }
      }
      c.speed = damp(c.speed, c.want, 12, dt);
      // Sideways, and backing off a little as it goes.
      const sx = Math.cos(c.yaw) * c.side;
      const sz = -Math.sin(c.yaw) * c.side;
      const back = near < c.dare ? 0.55 : 0;
      const nx = c.p.x + (sx - Math.sin(c.yaw) * back) * c.speed * dt;
      const nz = c.p.z + (sz - Math.cos(c.yaw) * back) * c.speed * dt;
      const y = h(nx, nz);
      if (y > st.tide + 0.08 && Math.abs(y - c.p.y) < 0.12 + c.speed * dt * 1.2) {
        c.p.x = nx;
        c.p.z = nz;
      } else c.side = -c.side;
      c.p.y = h(c.p.x, c.p.z);
      c.step += c.speed * dt * 26;
      const s = Math.sin(c.yaw);
      const k = Math.cos(c.yaw);
      c.pitch = Math.atan2(h(c.p.x + s * 0.2, c.p.z + k * 0.2) - h(c.p.x - s * 0.2, c.p.z - k * 0.2), 0.4);
      c.roll = Math.atan2(h(c.p.x - k * 0.2, c.p.z + s * 0.2) - h(c.p.x + k * 0.2, c.p.z - s * 0.2), 0.4);
      c.claws = damp(c.claws, near < c.dare ? 1 : 0, 9, dt);
      if (!this.crowd.seen(this.ctx.camera, c.p, 0.5)) continue;
      rot.fill(0);
      const go = clamp(c.speed / 0.8);
      off[1] = 0.012 * Math.sin(c.step * 2) * go - 0.008 * (1 - go);
      for (let l = 0; l < 3; l++)
        for (const [n, m] of SIDES) {
          const w = c.step + l * 2.1 + (m > 0 ? 0 : Math.PI);
          const b = B[`leg${l}${n}`];
          rot[b + 2] = m * go * (0.12 + 0.3 * Math.max(0, Math.sin(w)));
          rot[b + 1] = go * 0.22 * Math.cos(w);
        }
      // One claw works away at supper while all is quiet.
      const eat = (1 - c.claws) * (1 - go) * Math.max(0, Math.sin(this.time * 2.2 + i * 1.9));
      for (const [n, m] of SIDES) {
        rot[B['arm' + n]] = -c.claws * (0.75 + 0.12 * Math.sin(this.time * 9 + m)) - (m === c.side ? eat * 0.35 : 0);
        rot[B['arm' + n] + 1] = m * c.claws * 0.55;
        rot[B['claw' + n]] = -c.claws * 0.35 + (m === c.side ? eat * 0.5 : 0);
      }
      this.crowd.add(c.p, c.yaw, c.pitch, c.roll, c.size * smooth(0, 1, show - i));
    }
  }
}
const SIDES = [
  ['L', 1],
  ['R', -1],
] as const;
