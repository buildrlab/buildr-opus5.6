/**
 * Birds. One draw call for each kind: the wings, head and legs bend in the
 * vertex shader from four numbers per bird, and each bird has its own small
 * plan (loaf on the sand, ride the wind, dive for fish, shuffle on a ledge).
 */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import type { Rng } from '../../core/rng';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import { LOOKS, birdGeometry, birdMaterial, footDrop, lampGlow, type Species } from './plumage';

export { birdGeometry, birdMaterial };
export type { Species };

type Plan = 'ground' | 'soar' | 'land' | 'dive' | 'float' | 'hover' | 'raid' | 'mob' | 'skim';
interface Bird {
  i: number;
  sp: Species;
  plan: Plan;
  p: THREE.Vector3;
  v: THREE.Vector3;
  home: THREE.Vector3;
  yaw: number;
  roll: number;
  pitch: number;
  fold: number;
  flap: number;
  flapA: number;
  phase: number;
  step: number;
  stepA: number;
  head: number;
  headYaw: number;
  t: number;
  mood: number;
  r: number;
  dir: number;
  alt: number;
  size: number;
  shy: number;
  here: number;
  walkYaw: number;
  walk: number;
  /** How far the tail is fanned. */
  fan: number;
  /** Seconds it will still have the fish it took. */
  loot: number;
}

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const sc = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const frustum = new THREE.Frustum();
const ball = new THREE.Sphere(new THREE.Vector3(), 1.2);

/** On still wings, how far arm and hand stand from level; and how deep the beat goes at each. */
const BEAT: Record<Species, { arm: number; hand: number; deep: number; wrist: number }> = {
  gull: { arm: 0.2, hand: -0.36, deep: 0.62, wrist: 0.5 },
  gannet: { arm: 0.07, hand: -0.14, deep: 0.5, wrist: 0.42 },
  puffin: { arm: 0.05, hand: -0.12, deep: 0.72, wrist: 0.35 },
  wader: { arm: 0.06, hand: -0.2, deep: 0.6, wrist: 0.45 },
  lark: { arm: 0.12, hand: -0.15, deep: 0.75, wrist: 0.4 },
  swallow: { arm: 0.06, hand: -0.16, deep: 0.75, wrist: 0.45 },
  chough: { arm: 0.14, hand: -0.08, deep: 0.62, wrist: 0.4 },
  crow: { arm: 0.13, hand: -0.1, deep: 0.66, wrist: 0.4 },
  petrel: { arm: 0.16, hand: -0.24, deep: 0.65, wrist: 0.45 },
  owl: { arm: 0.15, hand: -0.1, deep: 0.6, wrist: 0.35 },
  eagle: { arm: 0.12, hand: -0.05, deep: 0.55, wrist: 0.35 },
};

/** Seconds that a flock takes over flying past her. */
const PASSING = 9;

export class Flock {
  readonly mesh: THREE.InstancedMesh;
  readonly birds: Bird[] = [];
  private move: THREE.InstancedBufferAttribute;
  private more: THREE.InstancedBufferAttribute;
  private live: THREE.InstancedBufferAttribute;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshStandardMaterial;
  /** 0..1, how many of them have come back to the island. */
  presence = 0;
  target = 0;
  onSplash?: (at: THREE.Vector3) => void;
  private time = 0;
  private callT = 3;
  private stagger = 0;
  /** Everything up, all at once. */
  private alarm = 0;
  private drop: number;
  /** Past this they are smaller than a pixel. */
  private far: number;

  constructor(
    private ctx: Ctx,
    readonly sp: Species,
    homes: THREE.Vector3[],
    private rng: Rng,
    /** `wheel`: all the same way round, unhurried, whatever the weather. */
    private opt: { fly: number; low: number; high: number; radius: [number, number]; wheel?: boolean },
  ) {
    const n = homes.length;
    this.geo = birdGeometry(sp, ctx.quality === 'high' ? 0.62 : ctx.quality === 'medium' ? 0.8 : 1);
    this.move = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.more = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.live = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aLive', this.live);
    this.geo.setAttribute('aMove', this.move);
    this.geo.setAttribute('aMore', this.more);
    this.mat = birdMaterial(sp);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, n));
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drop = footDrop(sp);
    this.far = LOOKS[sp].wing.span * 650;
    homes.forEach((h, i) => {
      const fly = rng() < opt.fly;
      const b: Bird = {
        i,
        sp,
        plan: sp === 'swallow' ? 'skim' : fly ? 'soar' : sp === 'lark' ? 'hover' : 'ground',
        p: h.clone(),
        v: new THREE.Vector3(),
        home: h.clone(),
        yaw: rng() * 6.28,
        roll: 0,
        pitch: 0,
        fold: fly ? 0 : 1,
        flap: 0,
        flapA: 0,
        phase: rng() * 6.28,
        step: 0,
        stepA: 0,
        head: 0,
        headYaw: 0,
        t: rng() * 4,
        mood: rng(),
        r: rng.range(opt.radius[0], opt.radius[1]),
        dir: opt.wheel || rng() < 0.5 ? 1 : -1,
        alt: rng.range(opt.low, opt.high),
        size: rng.range(0.92, 1.1),
        shy: rng.range(5, 9),
        here: 0,
        walkYaw: rng() * 6.28,
        walk: 0,
        loot: 0,
        fan: 0,
      };
      if (fly) {
        b.p.y += b.alt;
        b.p.x += Math.sin(b.yaw) * b.r;
        b.p.z += Math.cos(b.yaw) * b.r;
        b.v.set(Math.cos(b.yaw) * 9, 0, -Math.sin(b.yaw) * 9);
      }
      this.birds.push(b);
    });
    this.mesh.count = 0;
  }

  static warm(lamp: THREE.Vector3, strength: number) {
    lampGlow.value.set(lamp.x, lamp.y, lamp.z, strength);
  }

  startle(at: THREE.Vector3, r: number) {
    for (const b of this.birds) if (b.plan === 'ground' && b.p.distanceTo(at) < r) this.launch(b, at);
  }
  /** Brings as many as there are places in from `from`, on the wing, to come down there. Those already in the picture fly in from where they are. */
  gather(places: THREE.Vector3[], from: THREE.Vector3) {
    places.forEach((at, i) => {
      const b = this.birds[i];
      if (!b) return;
      b.home.copy(at);
      if (b.p.distanceToSquared(at) > 60 * 60) {
        b.p.copy(from);
        b.p.x += (this.rng() - 0.5) * 7;
        b.p.y += this.rng() * 3;
        b.p.z += (this.rng() - 0.5) * 7;
        b.v.subVectors(at, b.p).setLength(9);
        b.yaw = Math.atan2(b.v.x, b.v.z);
      }
      b.here = 1;
      b.plan = 'land';
      b.t = 40;
      b.flapA = 1;
      b.fold = 0;
    });
  }
  /** All of them on the wing round `at`, `room` metres about, for as long as it is called. Where there is none in the picture they come up from `from`. */
  dance(at: THREE.Vector3, room: number, from: THREE.Vector3 | null) {
    this.birds.forEach((b, i) => {
      b.home.copy(at);
      b.r = room * (0.5 + 0.13 * (i % 5));
      b.alt = -1 + ((i * 2.7) % 5);
      if (b.plan !== 'soar') {
        b.plan = 'soar';
        b.v.y = 3;
      }
      b.t = 6;
      if (!from) return;
      b.p.set(from.x + (this.rng() - 0.5) * 9, from.y - this.rng() * 5, from.z + (this.rng() - 0.5) * 9);
      b.v.subVectors(at, b.p).setLength(9);
      b.here = 1;
    });
  }
  /** Seconds gone of flying past her, below zero when they are not, and which side they come from. */
  private past = -1;
  private hand = 1;
  private off = 9.5;
  /** They come up low from behind her on one side, go by, and draw ahead across the picture to the other side of it, `on` metres off at first. True if they were free to. Any that she can see already come from where they are. */
  pass(hand: number, on = 9.5): boolean {
    if (this.past >= 0) return false;
    this.past = 0;
    this.hand = hand;
    this.off = on;
    const eye = this.ctx.camera.position;
    const fresh = this.birds.filter((b) => b.here < 0.3 || b.p.distanceTo(eye) > 90 || !frustum.containsPoint(b.p));
    for (const b of this.birds) {
      b.plan = 'soar';
      b.t = 14 + this.rng() * 6;
    }
    for (const b of fresh) {
      this.slot(b, b.p);
      b.here = b.flapA = 1;
      b.fold = b.roll = b.pitch = 0;
    }
    this.past = 0.1;
    for (const b of fresh) {
      this.slot(b, v);
      b.v.subVectors(v, b.p).multiplyScalar(10);
      b.yaw = Math.atan2(b.v.x, b.v.z);
    }
    return true;
  }
  /** Where one of them belongs by now as they go by: across the picture from edge to edge, however wide it is. */
  private slot(b: Bird, out: THREE.Vector3): void {
    const { camera } = this.ctx;
    const e = camera.matrixWorld.elements;
    const l = Math.hypot(e[8], e[10]) || 1;
    const fx = -e[8] / l;
    const fz = -e[10] / l;
    const wide = Math.min(0.8, Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    // One behind another, loosely.
    const t = this.past - (b.i % 9) * 0.42;
    const on = this.off + Math.max(0, t) * 2.1 + 1.2 * Math.sin(b.i * 2.4);
    const across = this.hand * (1.35 - Math.max(t * 0.5, t) * 0.27) * wide * on;
    const c = camera.position;
    out.set(
      c.x + fx * on - fz * across,
      c.y + 1.1 + 0.05 * on + 0.8 * Math.sin(b.i * 1.9) + 0.25 * Math.sin(this.time * 1.7 + b.i),
      c.z + fz * on + fx * across,
    );
  }
  /** That is the end of the fish. */
  sated() {
    if (this.feast > 0) this.feast = 0.001;
  }
  private feast = 0;
  private readonly nests: THREE.Vector3[] = [];
  /** Fish in the water at `at`: the first `n` come over to it from out of sight and dive, again and again, for `secs`. */
  shoal(at: THREE.Vector3, n: number, secs: number) {
    this.feast = secs;
    if (!this.nests.length) for (const b of this.birds) this.nests.push(b.home.clone());
    const cam = this.ctx.camera.position;
    // In from one side, over the water.
    const away = Math.atan2(at.x - cam.x, at.z - cam.z) + (this.rng() < 0.5 ? 1.15 : -1.15);
    for (let i = 0; i < Math.min(n, this.birds.length); i++) {
      const b = this.birds[i];
      b.home.set(at.x, 0, at.z);
      b.r = this.rng.range(4, 10);
      b.alt = this.rng.range(9.5, 14);
      b.plan = 'soar';
      b.t = 3 + this.rng() * 5;
      if (b.p.distanceToSquared(at) < 80 * 80) continue;
      const a = away + (this.rng() - 0.5) * 0.9;
      b.p.set(at.x + Math.sin(a) * 75, 15 + this.rng() * 5, at.z + Math.cos(a) * 75);
      b.v.set(-Math.sin(a) * 12, 0, -Math.cos(a) * 12);
    }
  }

  private mark: THREE.Vector3 | null = null;
  private take: (() => void) | null = null;
  private thief: Bird | null = null;
  /** Sends the nearest bird on the wing after what is at `at`. Returns where the bird is, live, or null if none is handy. */
  raid(at: THREE.Vector3, take: () => void): THREE.Vector3 | null {
    if (this.presence < 0.3 || this.thief) return null;
    let best: Bird | null = null;
    let least = 95;
    for (const b of this.birds) {
      const d = b.p.distanceTo(at);
      if (b.here < 1 || b.plan !== 'soar' || d < 12 || d > least) continue;
      least = d;
      best = b;
    }
    if (!best) return null;
    best.plan = 'raid';
    best.t = 16;
    this.mark = at;
    this.take = take;
    this.thief = best;
    return best.p;
  }
  private rob(b: Bird, dt: number, world: World, st: GameState) {
    b.loot = Math.max(0, b.loot - dt);
    const chased = b === this.thief;
    let speed = 10.5;
    if (b.plan === 'raid') {
      v.copy(this.mark!);
      const d = Math.hypot(b.p.x - v.x, b.p.z - v.z);
      v.y += 0.12 + Math.max(0, d - 2.5) * 0.36;
      speed = clamp(3.6 + d * 0.6, 3.6, 11);
      if (st.player.position.distanceTo(this.mark!) < 3.2) b.t = Math.min(b.t, 0);
      if (d < 0.45 && Math.abs(b.p.y - this.mark!.y) < 0.75) {
        b.loot = 15;
        b.plan = 'mob';
        b.t = 13;
        b.v.y = 3.5;
        this.take?.();
        // The others have seen.
        let n = 0;
        for (const o of this.birds)
          if (n < 2 && o !== b && o.here >= 1 && o.plan === 'soar' && o.p.distanceTo(b.p) < 110) {
            o.plan = 'mob';
            o.t = 9 + n;
            n++;
          }
      } else if (b.t < 0) {
        b.plan = 'soar';
        b.t = 8;
        this.thief = null;
        return;
      }
    } else {
      const T = this.thief;
      if (b.t < 0 || !T || (!chased && T.plan !== 'mob')) {
        b.plan = 'soar';
        b.t = 8;
        if (chased) this.thief = null;
        return;
      }
      if (chased) {
        // Up and round and round, twisting to shake them off.
        const a = this.time * 1.5 * b.dir;
        v.set(
          this.mark!.x + Math.sin(a) * 13,
          this.mark!.y + clamp((13 - b.t) * 1.5, 1.5, 13) + 1.5 * Math.sin(this.time * 2.7),
          this.mark!.z + Math.cos(a) * 13,
        );
        speed = 10;
      } else {
        v.copy(T.p);
        v.y += 0.5;
        speed = clamp(8 + b.p.distanceTo(T.p) * 0.7, 9, 15);
        if (this.rng() < dt * 0.5) this.ctx.events.emit('wildlife:call', { kind: 'gull', position: b.p });
      }
    }
    w.subVectors(v, b.p);
    w.multiplyScalar(speed / (w.length() || 1));
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-(b.plan === 'raid' ? 2.8 : 2.2) * dt));
    b.p.addScaledVector(b.v, dt);
    this.clearOf(b, 3, dt);
    const ground = Math.max(world.heightAt(b.p.x, b.p.z), st.tide) + 0.35;
    if (b.p.y < ground) b.p.y = ground;
    this.lean(b, ox, oz, dt);
    const brake = b.plan === 'raid' && speed < 6;
    b.pitch = damp(b.pitch, clamp(b.v.y * 0.05, -0.6, 0.6) + (brake ? 0.5 : 0), 6, dt);
    b.flapA = damp(b.flapA, b.plan === 'raid' && !brake ? 0.12 : 1, 6, dt);
    b.phase += dt * 24;
    b.fold = damp(b.fold, b.plan === 'raid' && !brake ? 0.22 : 0, 5, dt);
  }
  /** Low and fast after flies, round whoever is out walking, and never still. */
  private skim(b: Bird, dt: number, st: GameState, world: World) {
    const pl = st.player.position;
    const near = Math.hypot(pl.x - b.home.x, pl.z - b.home.z) < 42 && st.player.mode === 'walk';
    const c = near ? pl : b.home;
    const a = this.time * (0.62 + 0.05 * (b.i % 5)) * b.dir + b.i * 1.9;
    const r = 7 + b.r * (0.7 + 0.3 * Math.sin(this.time * 0.17 + b.i));
    v.set(c.x + Math.sin(a) * r, 0, c.z + Math.sin(a * 2 + b.i) * r * 0.62);
    const high = Math.pow(0.5 + 0.5 * Math.sin(this.time * 0.43 + b.i * 2.3), 3);
    v.y = Math.max(world.heightAt(v.x, v.z), st.tide) + 0.55 + b.alt * high;
    w.subVectors(v, b.p);
    const d = w.length() || 1;
    w.multiplyScalar(clamp(5 + d * 1.4, 7, 14) / d);
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-3.4 * dt));
    b.p.addScaledVector(b.v, dt);
    this.clearOf(b, 2.2, dt);
    v.subVectors(b.p, pl);
    v.y -= 0.9;
    const off = v.length() || 1;
    if (off < 1.6) b.p.addScaledVector(v, ((1.6 - off) / off) * (1 - Math.exp(-12 * dt)));
    const f = 0.5;
    const floor = Math.max(world.heightAt(b.p.x, b.p.z), world.heightAt(b.p.x + b.v.x * 0.12, b.p.z + b.v.z * 0.12), st.tide) + f;
    if (b.p.y < floor) b.p.y = damp(b.p.y, floor, 14, dt);
    this.lean(b, ox, oz, dt);
    b.pitch = damp(b.pitch, clamp(b.v.y * 0.09, -0.7, 0.7), 8, dt);
    // A few quick beats, then a glide with the wings drawn in.
    const beat = Math.sin(this.time * 2.6 + b.i * 2.7) > -0.1;
    b.flapA = damp(b.flapA, beat ? 0.95 : 0.02, 14, dt);
    b.fold = damp(b.fold, beat ? 0.06 : 0.34, 10, dt);
    b.phase += dt * 44;
  }
  private clearOf(b: Bird, room: number, dt: number) {
    v.subVectors(b.p, this.ctx.camera.position);
    const off = v.length() || 1;
    if (off < room) b.p.addScaledVector(v, ((room - off) / off) * (1 - Math.exp(-14 * dt)));
  }
  private lean(b: Bird, ox: number, oz: number, dt: number) {
    const yaw = Math.atan2(b.v.x, b.v.z);
    const turn = wrapAngle(yaw - Math.atan2(ox, oz)) / Math.max(dt, 1e-3);
    b.yaw = wrapAngle(b.yaw + wrapAngle(yaw - b.yaw) * (1 - Math.exp(-10 * dt)));
    b.roll = damp(b.roll, clamp(turn * 0.5, -1.3, 1.3), 7, dt);
  }
  /** All rise together, for the big moments. */
  rise() {
    this.alarm = 1;
  }

  private launch(b: Bird, from: THREE.Vector3) {
    b.plan = 'soar';
    b.t = 9 + this.rng() * 14;
    v.subVectors(b.p, from).setY(0).normalize();
    b.v.set(v.x * 3.5 + (this.rng() - 0.5) * 2, 3.4, v.z * 3.5 + (this.rng() - 0.5) * 2);
    b.flapA = 1;
  }

  update(dt: number, st: GameState, world: World) {
    this.time += dt;
    if (this.past >= 0 && (this.past += dt) > PASSING) this.past = -1;
    // When the fish have gone, home.
    if (this.feast > 0 && (this.feast -= dt) <= 0) this.birds.forEach((b, i) => b.home.copy(this.nests[i]));
    this.presence += clamp(this.target - this.presence, -dt * 0.4, dt * 0.09);
    const n = this.birds.length;
    const show = this.presence * n;
    if (show <= 0.01) {
      this.mesh.count = 0;
      return;
    }
    let k = 0;
    const camera = this.ctx.camera;
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (this.alarm > 0) {
      this.alarm -= dt;
      const i = Math.floor(this.rng() * n);
      if (this.birds[i].plan === 'ground') this.launch(this.birds[i], w.copy(this.birds[i].p).addScalar(-0.5));
    }
    const cam = this.ctx.camera.position;
    this.stagger = (this.stagger + 1) & 3;
    for (let i = 0; i < n; i++) {
      const b = this.birds[i];
      const on = clamp(show - i);
      if (on <= 0) {
        b.here = 0;
        continue;
      }
      if (b.here === 0 && b.plan === 'ground' && this.time > 1.5) {
        // Newcomers arrive on the wing.
        b.plan = 'land';
        b.t = 40;
        const a = Math.atan2(b.home.x, b.home.z) + (this.rng() - 0.5);
        b.p.set(b.home.x + Math.sin(a) * 90, b.home.y + 26 + this.rng() * 20, b.home.z + Math.cos(a) * 90);
        b.v.set(-Math.sin(a) * 9, 0, -Math.cos(a) * 9);
        b.fold = 0;
      }
      b.here = Math.min(1, b.here + dt);
      const d2 = b.p.distanceToSquared(cam);
      b.t -= dt;
      if (b.plan === 'ground') this.loaf(b, dt, st, world, d2);
      else this.flyOn(b, dt, st, world);
      ball.center.copy(b.p);
      if (!frustum.intersectsSphere(ball) || d2 > this.far * this.far) continue;
      const size = b.size * (this.opt.wheel ? 1.75 : b.sp === 'petrel' ? 1.9 : b.sp === 'swallow' ? 1.45 : b.sp === 'lark' ? 1.25 : 1.12);
      // On still wings the air tips it one way and the other, and it is always putting that right.
      const glide = b.plan === 'ground' ? 0 : 1 - b.flapA;
      const gust = this.time * 1.7 + i * 5.3;
      const tilt = glide * (0.07 + 0.12 * st.storm) * (Math.sin(gust) + 0.6 * Math.sin(gust * 2.3 + 1));
      const flare = b.plan === 'land' ? smooth(0.15, 0.5, b.pitch) : 0;
      const fan = b.plan === 'ground' || b.plan === 'dive' ? 0 : clamp(0.28 + 0.4 * Math.abs(b.roll) + 0.7 * flare + 0.5 * Math.abs(tilt));
      b.fan = damp(b.fan, fan, 5, dt);
      e.set(-b.pitch, b.yaw, -b.roll - tilt);
      q.setFromEuler(e);
      v.copy(b.p);
      if (b.plan === 'ground') v.y += this.drop * size;
      m4.compose(v, q, sc.setScalar(size * Math.min(1, b.here * 3)));
      this.mesh.setMatrixAt(k, m4);
      const up = Math.sin(b.phase);
      const rise = Math.cos(b.phase);
      const beat = BEAT[this.sp];
      this.move.setXYZW(
        k,
        beat.arm + b.flapA * (0.1 + up * beat.deep) + 0.03 * Math.sin(this.time * 2 + i),
        // The hand trails the arm: bent down as the wing comes up, and up as it goes down.
        beat.hand * (1 - 0.6 * b.flapA) - b.flapA * (0.1 + rise * beat.wrist),
        b.fold,
        b.head,
      );
      const fish = this.sp === 'puffin' && b.i % 3 === 0 && !this.opt.wheel ? 2 : b.loot > 0 ? 2 : 0;
      this.more.setXYZW(k, b.step, b.stepA, (b.plan === 'ground' ? 0 : 1) + fish, b.headYaw);
      const wink = (this.time + b.mood * 9 + i * 1.7) % (3.1 + (i % 5));
      this.live.setXYZW(
        k,
        b.fan,
        b.plan === 'ground' ? 0.12 : 0.05 + 0.35 * flare - 0.1 * b.flapA * rise,
        -rise * b.flapA,
        wink < 0.14 ? Math.abs(wink / 0.07 - 1) : 1,
      );
      k++;
    }
    this.mesh.count = k;
    this.mesh.visible = k > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.move.needsUpdate = true;
    this.more.needsUpdate = true;
    this.live.needsUpdate = true;

    this.callT -= dt;
    if (this.callT < 0) {
      this.callT = (this.sp === 'lark' ? 5 : 7) * (0.5 + this.rng());
      const b = this.birds[Math.floor(this.rng() * Math.max(1, Math.floor(show)))];
      if (b.p.distanceToSquared(cam) < 120 * 120) this.ctx.events.emit('wildlife:call', { kind: this.sp, position: b.p });
    }
  }

  private loaf(b: Bird, dt: number, st: GameState, world: World, d2: number) {
    b.fold = damp(b.fold, 1, 7, dt);
    b.flapA = damp(b.flapA, 0, 10, dt);
    b.roll = damp(b.roll, 0, 8, dt);
    b.pitch = damp(b.pitch, 0, 8, dt);
    const dog = st.dog.position;
    const pl = st.player.position;
    const dd = Math.hypot(dog.x - b.p.x, dog.z - b.p.z);
    const dp = Math.hypot(pl.x - b.p.x, pl.z - b.p.z);
    const nerve = this.sp === 'puffin' ? 0.32 : 1;
    if (dd < b.shy * nerve || dp < b.shy * 0.8 * nerve) {
      this.launch(b, dd < dp ? dog : pl);
      if (this.rng() < 0.5) this.ctx.events.emit('wildlife:call', { kind: this.sp, position: b.p });
      return;
    }
    if (d2 > 130 * 130) return;
    if (b.t < 0) {
      b.mood = this.rng();
      b.t = 0.8 + this.rng() * 3;
      if (b.mood < 0.45) {
        b.walk = this.sp === 'wader' ? 1.1 : 0.32;
        const back = Math.atan2(b.home.x - b.p.x, b.home.z - b.p.z);
        b.walkYaw = Math.hypot(b.home.x - b.p.x, b.home.z - b.p.z) > 3.5 ? back : b.yaw + (this.rng() - 0.5) * 2.4;
      } else b.walk = 0;
    }
    const near = dd < b.shy * 1.8 || dp < b.shy * 1.8;
    if (near) {
      const from = dd < dp ? dog : pl;
      // The small ones of the shore run, on legs too quick to see.
      b.walk = this.sp === 'wader' ? 2.3 : 0.5;
      b.walkYaw = Math.atan2(b.p.x - from.x, b.p.z - from.z);
    }
    b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(b.walkYaw - b.yaw), -3 * dt, 3 * dt));
    if (b.walk > 0) {
      const nx = b.p.x + Math.sin(b.yaw) * b.walk * dt;
      const nz = b.p.z + Math.cos(b.yaw) * b.walk * dt;
      const h = world.heightAt(nx, nz);
      if (
        h > st.tide + 0.05 &&
        Math.abs(h - b.p.y) < 0.5 &&
        Math.abs(h - world.heightAt(nx + Math.sin(b.yaw) * 0.5, nz + Math.cos(b.yaw) * 0.5)) < 0.5
      ) {
        b.p.x = nx;
        b.p.z = nz;
        b.p.y = h;
      } else b.walkYaw = b.yaw + 1.6;
      b.step += (dt * b.walk * 5.2) / Math.max(0.12, LOOKS[this.sp].legs);
      b.stepA = damp(b.stepA, 0.5, 10, dt);
      if (this.sp === 'puffin') b.roll = 0.12 * Math.sin(b.step);
    } else b.stepA = damp(b.stepA, 0, 10, dt);
    // heads: pecking, glancing, tucked in a gale
    const peck = b.mood > 0.7 && b.walk === 0 ? 0.55 + 0.45 * Math.sin(this.time * 7 + b.i) : 0;
    b.head = damp(b.head, near ? -0.3 : peck * 0.95, 12, dt);
    const glance = Math.sin(Math.floor(this.time * 0.9 + b.i * 1.7) * 12.9);
    b.headYaw = damp(b.headYaw, near ? 0 : glance * 0.9 * (1 - peck), 14, dt);
    // face the wind when it blows
    if (st.storm > 0.6 && b.walk === 0 && !near) b.walkYaw = Math.atan2(-st.wind.x, -st.wind.z) + Math.sin(b.i) * 0.3;
  }

  private flyOn(b: Bird, dt: number, st: GameState, world: World) {
    b.fold = damp(b.fold, b.plan === 'dive' ? 0.72 : 0, 6, dt);
    b.stepA = damp(b.stepA, 0, 10, dt);
    b.head = damp(b.head, 0, 4, dt);
    b.headYaw = damp(b.headYaw, Math.sin(this.time * 0.7 + b.i * 2) * 0.35, 4, dt);
    if (b.plan === 'skim') return this.skim(b, dt, st, world);
    if (b.plan === 'raid' || b.plan === 'mob') return this.rob(b, dt, world, st);
    b.loot = Math.max(0, b.loot - dt);
    let speed = this.sp === 'gannet' ? 12.5 : this.sp === 'puffin' ? 13 : this.sp === 'lark' ? 4 : this.sp === 'petrel' ? 7.5 : 9;
    if (b.plan === 'hover') {
      // a lark climbs, hangs singing, then drops
      const cyc = (this.time * 0.05 + b.mood) % 1;
      const y = b.home.y + 1 + 16 * smooth(0, 0.35, cyc) * (1 - smooth(0.82, 0.95, cyc));
      const a = this.time * 0.5 * b.dir + b.i;
      v.set(b.home.x + Math.sin(a) * 3, y, b.home.z + Math.cos(a) * 3);
      b.v.subVectors(v, b.p).multiplyScalar(1.5);
      b.p.addScaledVector(b.v, dt);
      b.yaw = a + (Math.PI / 2) * b.dir;
      b.flapA = 1;
      b.phase += dt * 62;
      b.pitch = 0.4;
      return;
    }
    if (b.plan === 'dive') {
      b.v.y -= 16 * dt;
      b.v.x *= 1 - dt * 0.4;
      b.v.z *= 1 - dt * 0.4;
      b.p.addScaledVector(b.v, dt);
      b.pitch = damp(b.pitch, Math.atan2(b.v.y, Math.hypot(b.v.x, b.v.z)), 9, dt);
      b.fold = damp(b.fold, 1, 5, dt);
      if (b.p.y < st.tide) {
        this.onSplash?.(b.p);
        b.plan = 'float';
        b.t = 1.1 + this.rng();
        b.p.y = st.tide - 1.2;
      }
      return;
    }
    if (b.plan === 'float') {
      // under water for a moment, then up and away with the catch
      if (b.t < 0) {
        b.p.y = st.tide + 0.1;
        b.v.set(Math.sin(b.yaw) * 4, 3.6, Math.cos(b.yaw) * 4);
        b.pitch = 0.4;
        b.plan = 'soar';
        b.t = this.feast > 0 ? 3 + this.rng() * 4 : 6 + this.rng() * 12;
        this.onSplash?.(b.p);
      }
      return;
    }
    if (
      this.sp === 'gannet' &&
      b.t < 0 &&
      b.p.y > st.tide + (this.feast > 0 ? 7 : 14) &&
      world.heightAt(b.p.x, b.p.z) < st.tide - (this.feast > 0 ? 1.2 : 2)
    ) {
      if (this.rng() < (this.feast > 0 ? 0.7 : 0.35)) {
        b.plan = 'dive';
        return;
      }
      b.t = this.feast > 0 ? 0.6 + this.rng() * 2 : 2 + this.rng() * 6;
    }
    // where to?
    const ang = Math.atan2(b.p.x - b.home.x, b.p.z - b.home.z) + 0.5 * b.dir;
    const rr = b.r * (0.85 + 0.25 * Math.sin(this.time * 0.13 + b.i * 1.3));
    v.set(b.home.x + Math.sin(ang) * rr, b.home.y + b.alt + 5 * Math.sin(this.time * 0.21 + b.i), b.home.z + Math.cos(ang) * rr);
    if (b.plan === 'land') {
      v.copy(b.home);
      v.y += clamp(Math.hypot(b.p.x - v.x, b.p.z - v.z) * 0.34 - 0.4, 0, 18);
      const d = b.p.distanceTo(b.home);
      speed = clamp(1.6 + d * 0.55, 1.6, speed);
      if (d < 0.5 || (d < 1.6 && b.p.y < b.home.y + 0.25)) {
        b.p.y = world.heightAt(b.p.x, b.p.z);
        b.plan = 'ground';
        b.walkYaw = b.yaw;
        b.t = 1 + this.rng() * 2;
        b.v.set(0, 0, 0);
        return;
      }
    } else if (b.t < 0 && this.rng() < this.landing(b)) {
      const home = st.dog.position.distanceTo(b.home) > 16 && st.player.position.distanceTo(b.home) > 14;
      b.t = 8 + this.rng() * 16;
      if (home) {
        b.plan = 'land';
        b.t = 40;
      }
    }
    const passing = this.past >= 0 && b.plan === 'soar';
    if (passing) this.slot(b, v);
    w.subVectors(v, b.p);
    const dist = w.length() || 1;
    if (passing) {
      const { velocity } = st.player;
      w.multiplyScalar(1.6);
      w.x += velocity.x;
      w.z += velocity.z;
      w.clampLength(0, 15);
    } else w.multiplyScalar(speed / dist);
    // a gale tosses them about
    const toss = this.sp === 'petrel' ? 4.5 : st.storm * (this.opt.wheel ? 0.5 : 3.2);
    const drift = this.opt.wheel ? 0.1 : 0.8;
    w.x += toss * Math.sin(this.time * 1.3 + b.i * 2.1) - st.wind.x * drift;
    w.y += toss * 0.7 * Math.sin(this.time * 1.9 + b.i * 3.7);
    w.z += toss * Math.cos(this.time * 1.1 + b.i * 1.7) - st.wind.z * drift;
    const steer = passing ? 3 : b.plan === 'land' || this.sp === 'petrel' ? 2.6 : 0.9;
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-steer * dt));
    b.p.addScaledVector(b.v, dt);
    // Never in your face: they peel away from the camera well before they reach it.
    v.subVectors(b.p, this.ctx.camera.position);
    const off = v.length() || 1;
    if (off < (passing ? 7.5 : 16)) {
      b.v.addScaledVector(v, (((16 - off) * 5) / off) * dt);
      if (off < 6.5) b.p.addScaledVector(v, ((6.5 - off) / off) * (1 - Math.exp(-14 * dt)));
      if (off < 6) b.p.addScaledVector(v, (6 - off) / off);
    }
    const ground = Math.max(world.heightAt(b.p.x, b.p.z), st.tide);
    if (b.plan !== 'land') {
      // Over the grass, not through it, and up in time for what rises ahead.
      const ahead = Math.max(ground, world.heightAt(b.p.x + b.v.x * 0.7, b.p.z + b.v.z * 0.7));
      const over = passing ? 1.4 : 2.5;
      if (b.p.y < ahead + over) b.v.y += (ahead + over - b.p.y) * 9 * dt;
    }
    if (b.p.y < ground + 0.15) b.p.y = ground + 0.15;
    const yaw = Math.atan2(b.v.x, b.v.z);
    const turn = wrapAngle(Math.atan2(b.v.x, b.v.z) - Math.atan2(ox, oz)) / Math.max(dt, 1e-3);
    b.yaw = wrapAngle(b.yaw + wrapAngle(yaw - b.yaw) * (1 - Math.exp(-7 * dt)));
    b.roll = damp(b.roll, clamp(turn * 0.95, -1.05, 1.05), 4, dt);
    const flare = b.plan === 'land' && dist < 4 ? 0.7 : 0;
    b.pitch = damp(b.pitch, clamp(b.v.y * 0.055, -0.6, 0.6) + flare, 5, dt);
    const climb =
      b.v.y > 0.4 || speed < 4 || this.sp === 'puffin' || (this.sp === 'petrel' && Math.sin(this.time * 2.3 + b.i * 1.9) > -0.6);
    const burst = Math.sin(this.time * 0.6 + b.i * 2.3) > (this.sp === 'gannet' ? 0.2 : 0.55);
    b.flapA = damp(b.flapA, climb ? 1 : burst ? 0.75 : 0.03, 3, dt);
    b.phase +=
      dt *
      (this.sp === 'puffin' ? 46 : this.sp === 'petrel' ? 40 : this.sp === 'wader' ? 30 : this.sp === 'gannet' ? 17 : 19) *
      (0.7 + 0.3 * b.flapA);
  }
  private landing(b: Bird) {
    return this.opt.fly >= 1 || b.i % 5 === 0 ? 0 : 0.02;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
