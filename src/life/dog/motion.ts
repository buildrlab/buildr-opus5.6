/**
 * How the dog's body moves. Every foot is planted on real ground and stays
 * there until it is lifted; the body is carried above the feet. Gaits, sitting,
 * digging and shaking all go through the same legs, so any mix of them holds
 * together and nothing is a canned clip.
 */
import * as THREE from 'three';
import { Spring, aim, clamp, damp, lerp, reach, smooth, wrapAngle } from '../rig';
import type { DogModel } from './model';

export const FL = 0;
export const FR = 1;
export const HL = 2;
export const HR = 3;

/** What the mind asks of the body. Every number is eased, so it can jump freely. */
export const REST_POSE = {
  /** Height change at the hips and at the shoulders, metres. */
  hip: 0,
  chest: 0,
  /** Shift of the body over the feet. */
  shiftX: 0,
  shiftZ: 0,
  roll: 0,
  /** Arch of the back (+ hunched) and sideways curl (+ left). */
  flex: 0,
  bend: 0,
  /** Neck carriage, + lowers the head. */
  neck: 0,
  neckOut: 0,
  headPitch: 0,
  headYaw: 0,
  headRoll: 0,
  /** Tail: 0 hangs, 1 level, 2 flagged high, -0.7 tucked. */
  tail: 0.35,
  curl: 0.25,
  wag: 0,
  /** Ears: 1 pricked, 0 easy, -1 flat back. */
  ears: 0.2,
  jaw: 0,
  tongue: 0,
  /** 0 open, 1 shut. */
  lids: 0,
  /** Hocks and wrists folded flat to the ground. */
  flatFront: 0,
  flatHind: 0,
  splay: 0,
  /** Where the feet want to stand, relative to square. */
  frontX: 0,
  frontZ: 0,
  hindX: 0,
  hindZ: 0,
  hindSkew: 0,
};
export type DogPose = typeof REST_POSE;

const KEYS = Object.keys(REST_POSE) as (keyof DogPose)[];
/** Quick parts of the body answer faster than heavy ones. */
const FREQ: Partial<Record<keyof DogPose, number>> = {
  hip: 1.5,
  chest: 1.6,
  ears: 4.5,
  jaw: 7,
  tongue: 4,
  lids: 9,
  headPitch: 2.6,
  headYaw: 2.4,
  headRoll: 2.2,
  neck: 1.9,
  neckOut: 1.9,
  tail: 2.4,
};

interface Foot {
  hind: boolean;
  side: 1 | -1;
  at: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** 0..1 through the air, or -1 on the ground. */
  t: number;
  dur: number;
  free: boolean;
  /** Direct control, for digging, scratching, offering a paw. In body space. */
  hold: THREE.Vector3;
  holdW: number;
  holdGoal: number;
  home: THREE.Vector3;
  bones: { up: THREE.Bone; low: THREE.Bone; ank: THREE.Bone; paw: THREE.Bone };
  rest: {
    up: THREE.Vector3;
    low: THREE.Vector3;
    ank: THREE.Vector3;
    paw: THREE.Vector3;
  };
  dUp: THREE.Vector3;
  dLow: THREE.Vector3;
  l1: number;
  l2: number;
  l3: number;
  fold: number;
  /** Where the paw really is, and how far the leg fell short of its spot. */
  shown: THREE.Vector3;
  short: number;
  /** Let go before its time because the leg had run out. */
  early: boolean;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const side = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const qPel = new THREE.Quaternion();
const qLoin = new THREE.Quaternion();
const qChest = new THREE.Quaternion();
const qNeck = new THREE.Quaternion();
const qNape = new THREE.Quaternion();
const qHead = new THREE.Quaternion();
const e1 = new THREE.Euler();

/** Weights for the head's smoothed ground, from the middle out. */
const LEVEL = [0.25, 0.1875, 0.125, 0.0625];

/** Most the neck gives to steady the head, in metres, and how far it prefers to bend little. */
const STEADY_REACH = 0.08;
const STEADY_EASE = 0.003;

export type GroundFn = (x: number, z: number) => number;

export class DogMotion {
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  yawRate = 0;
  /** Wanted pose; write to it freely each frame. */
  want: DogPose = { ...REST_POSE };
  /** Eased pose, for reading. */
  now: DogPose = { ...REST_POSE };
  /** World point to look at, and how much he cares. */
  readonly gaze = new THREE.Vector3();
  gazeWeight = 0;
  wagSpeed = 2.4;
  shake = 0;
  pant = 0;
  /** 0 on land .. 1 swimming. */
  swim = 0;
  waterY = 0;
  /** Height of a hop above the ground. */
  air = 0;
  /** In full flight after a ball: 0..1, with the lean of the body while it lasts. */
  leap = 0;
  leapPitch = 0;
  leapRoll = 0;
  gust = 0;
  step?: (foot: number, at: THREE.Vector3, speed: number) => void;
  /** Tightens the time it takes to settle into a pose. */
  haste = 1;

  feet: Foot[];
  private springs: Record<string, Spring> = {};
  private phase = 0;
  private offs = [0, 0.5, 0.5, 0];
  private moving = 0;
  private gFront = new Spring(0, 3.2, 1);
  private gHind = new Spring(0, 3.2, 1);
  private gRoll = new Spring(0, 2.4, 1);
  private lookYaw = new Spring(0, 1.9, 0.85);
  private lookPitch = new Spring(0, 2.1, 0.9);
  private tailYaw: Spring[] = [];
  private tailPitch: Spring[] = [];
  private earX: Spring[] = [];
  private earZ: Spring[] = [];
  private wagPhase = 0;
  private time = 0;
  private shakeT = 0;
  private blink = 0;
  private nextBlink = 1.5;
  private lastHead = new THREE.Vector3();
  private headVel = new THREE.Vector3();
  private headAcc = new THREE.Vector3();
  private scarfSwing = new Spring(0, 1.8, 0.3);
  private scarfSide = new Spring(0, 1.6, 0.3);
  private lean = new THREE.Vector3();
  private paddle = 0;
  private saccadeT = 0;
  private saccade = new THREE.Vector2();
  /** How much higher than usual he is carried, to keep his paws out of a steep hill. */
  private clear = 0;
  private stretchDrop = 0;
  headWorld = new THREE.Vector3();
  private pel: THREE.Bone;
  boneById: Record<string, THREE.Bone> = {};

  constructor(
    readonly model: DogModel,
    private ground: GroundFn,
    private rand: () => number,
  ) {
    const rig = model.rig;
    for (const k of KEYS) this.springs[k] = new Spring(REST_POSE[k], FREQ[k] ?? 2, 0.95);
    this.springs.ears.ratio = 0.6;
    this.springs.headRoll.ratio = 0.7;
    this.springs.jaw.ratio = 0.8;
    const foot = (hind: boolean, s: 1 | -1): Foot => {
      const S = s > 0 ? 'L' : 'R';
      const n = hind ? ['thigh', 'shin', 'hock', 'foot'] : ['upper', 'fore', 'wrist', 'hand'];
      const b = n.map((m) => rig.get(m + S));
      const r = n.map((m) => rig.rest[rig.id(m + S)]);
      return {
        hind,
        side: s,
        at: new THREE.Vector3(),
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        t: -1,
        dur: 0.2,
        free: false,
        hold: new THREE.Vector3(),
        holdW: 0,
        holdGoal: 0,
        home: new THREE.Vector3(r[3].x, 0, r[3].z),
        bones: { up: b[0], low: b[1], ank: b[2], paw: b[3] },
        rest: { up: r[0], low: r[1], ank: r[2], paw: r[3] },
        dUp: r[1].clone().sub(r[0]).normalize(),
        dLow: r[2].clone().sub(r[1]).normalize(),
        l1: r[0].distanceTo(r[1]),
        l2: r[1].distanceTo(r[2]),
        l3: r[2].distanceTo(r[3]),
        fold: 0,
        shown: new THREE.Vector3(),
        short: 0,
        early: false,
      };
    };
    this.feet = [foot(false, 1), foot(false, -1), foot(true, 1), foot(true, -1)];
    for (let i = 0; i < 5; i++) {
      this.tailYaw.push(new Spring(0, 5.2 - i * 0.55, 0.42));
      this.tailPitch.push(new Spring(0, 3.6 - i * 0.35, 0.5));
    }
    for (let i = 0; i < 4; i++) {
      this.earX.push(new Spring(0, i < 2 ? 6 : 4.6, 0.32));
      this.earZ.push(new Spring(0, i < 2 ? 6 : 4.6, 0.32));
    }
    for (const n of rig.names) this.boneById[n] = rig.get(n);
    this.pel = rig.get('pelvis');
    this.boneById.head.scale.setScalar(1.17);
  }

  /** Move him somewhere at once, standing square. */
  place(p: THREE.Vector3, yaw: number) {
    this.position.copy(p);
    this.yaw = yaw;
    this.speed = 0;
    this.yawRate = 0;
    this.swim = 0;
    for (const f of this.feet) {
      this.toWorld(f.home, f.at);
      f.at.y = this.ground(f.at.x, f.at.z);
      f.t = -1;
      f.holdW = 0;
      f.shown.copy(f.at);
      f.early = false;
      f.short = 0;
    }
    this.gFront.set((this.feet[0].at.y + this.feet[1].at.y) / 2);
    this.gHind.set((this.feet[2].at.y + this.feet[3].at.y) / 2);
    this.gRoll.set(0);
    this.lastHead.set(0, 0, 0);
  }

  private toWorld(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = local.x;
    const z = local.z;
    return out.set(this.position.x + x * c + z * s, this.position.y + local.y, this.position.z - x * s + z * c);
  }
  private toLocal(world: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = world.x - this.position.x;
    const z = world.z - this.position.z;
    return out.set(x * c - z * s, world.y - this.position.y, x * s + z * c);
  }

  /** What he stands on has moved: his paws go with it. */
  moved(by: THREE.Matrix4) {
    for (const f of this.feet) for (const p of [f.at, f.from, f.to, f.shown]) p.applyMatrix4(by);
  }

  /** Take direct control of a foot, in body space. */
  holdFoot(i: number, x: number, y: number, z: number) {
    const f = this.feet[i];
    if (f.holdW < 0.02) f.hold.set(x, y, z);
    f.hold.set(x, y, z);
    f.holdGoal = 1;
  }

  /** Flying: legs stretched out before and behind, and the ground left where it is. */
  stretch() {
    const h = 0.47 + this.air;
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      const up = this.leapPitch;
      if (f.hind) this.holdFoot(i, 0.05 * f.side, h - 0.1 - up * 0.4, -0.27 - 0.27);
      else this.holdFoot(i, 0.055 * f.side, h + 0.02 + up * 0.35, 0.16 + 0.3);
      f.holdW = Math.max(f.holdW, this.leap);
      this.toWorld(f.home, f.at);
      f.at.y = this.ground(f.at.x, f.at.z);
      f.shown.copy(f.at);
      f.t = -1;
    }
  }

  /** Riding in the satchel: head and shoulders out, the rest tucked away. */
  carried = false;
  readonly seat = new THREE.Vector3();
  seatRoll = 0;
  private setCarried(on: boolean) {
    const k = on ? 0.42 : 1;
    this.pel.scale.setScalar(k);
    this.boneById.neck.scale.setScalar(on ? 0.92 / k : 1);
    for (const n of ['tail0', 'thighL', 'thighR', 'upperL', 'upperR']) this.boneById[n].scale.setScalar(on ? 0.02 : 1);
    if (on) this.swim = 0;
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.setCarried(this.carried);
    if (this.carried) {
      this.speed = this.yawRate = 0;
      this.position.copy(this.seat).y -= 0.5;
      for (const f of this.feet) {
        f.t = -1;
        this.toWorld(f.home, f.at);
      }
    }
    this.time += dt;
    const P = this.now;
    for (const k of KEYS) {
      const s = this.springs[k];
      P[k] = s.step(this.want[k], dt * (k === 'hip' || k === 'chest' || k.startsWith('hind') ? this.haste : 1));
    }
    if (!this.carried) this.gait(dt, P);
    this.body(dt, P);
    for (const f of this.feet) f.holdGoal = 0;
  }

  // ---- feet -----------------------------------------------------------------

  private gait(dt: number, P: DogPose) {
    const v = Math.abs(this.speed);
    const turning = Math.abs(this.yawRate);
    // Turning more than travelling, he steps round on the spot like a dog on a rug.
    const go = v > 0.07 + 0.3 * smooth(0.5, 2, turning) && this.swim < 0.5;
    this.moving = damp(this.moving, go ? 1 : 0, 9, dt);

    // Gait by speed: walk, trot, then a rolling gallop.
    const trot = smooth(1.25, 1.75, v);
    const gallop = smooth(3.9, 4.8, v);
    const freq = lerp(lerp(0.75 + v * 0.62, 1.75 + v * 0.2, trot), 2.25 + v * 0.105, gallop) + turning * 0.22 * (1 - gallop);
    const duty = lerp(lerp(0.66 - v * 0.05, 0.5 - v * 0.02, trot), Math.min(0.3, (0.55 * freq) / Math.max(v, 0.1)), gallop);
    const target = gallop > 0.5 ? [0.46, 0.58, 0.0, 0.1] : trot > 0.5 ? [0, 0.5, 0.5, 0] : [0.25, 0.75, 0, 0.5];
    for (let i = 0; i < 4; i++) {
      let d = target[i] - this.offs[i];
      d -= Math.round(d);
      this.offs[i] += d * (1 - Math.exp(-6 * dt));
    }
    if (go) this.phase = (this.phase + freq * dt) % 1;
    this.gallopK = gallop;
    this.trotK = trot;
    this.freq = freq;

    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const narrow = lerp(1, 0.6, smooth(1, 5, v));
    let inAir = 0;
    for (const f of this.feet) if (f.t >= 0 && !f.free) inAir++;

    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      f.holdW = damp(f.holdW, f.holdGoal, f.holdGoal > 0 ? 14 : 10, dt);
      const hx = (f.home.x + f.side * (f.hind ? P.hindX : P.frontX) + (f.hind ? P.hindSkew : 0)) * narrow;
      const hz = f.home.z + (f.hind ? P.hindZ : P.frontZ);
      if (go) {
        let p = this.phase + this.offs[i];
        p -= Math.floor(p);
        if (p >= duty) f.early = false;
        else if (p > duty * 0.45 && f.t < 0 && f.short > 0.02) f.early = true;
        if (p < duty && !f.early) {
          if (f.t >= 0) {
            f.at.copy(f.to);
            this.land(f, i);
          }
          // Never let a foot trail so far that the leg would tear.
          this.toLocal(f.at, v1);
          const dz = v1.z - hz;
          const max = 0.3 + 0.12 * gallop;
          if (Math.abs(dz) > max || Math.abs(v1.x - hx) > 0.2) {
            v1.z = hz + clamp(dz, -max, max);
            v1.x = hx + clamp(v1.x - hx, -0.2, 0.2);
            this.toWorld(v1, v2);
            f.at.x = v2.x;
            f.at.z = v2.z;
            f.at.y = this.ground(v2.x, v2.z);
          }
        } else {
          if (f.t < 0) {
            f.from.copy(f.shown);
            f.t = 0;
          }
          // The step always ends as the paw is due down, whenever it began.
          const rest = (1 - p) / freq;
          f.t = clamp(f.t + ((1 - f.t) * dt) / Math.max(rest + dt * 0.5, dt));
          const t = f.t;
          if (f.t < 0.85 || f.to.lengthSq() === 0) {
            const left = rest;
            const ahead = left + (duty / freq) * lerp(0.5, 0.44, gallop);
            const y2 = this.yaw + this.yawRate * Math.min(ahead, 0.6);
            const s2 = Math.sin(y2);
            const c2 = Math.cos(y2);
            const ym = this.yaw + this.yawRate * ahead * 0.5;
            const px = this.position.x + Math.sin(ym) * this.speed * ahead;
            const pz = this.position.z + Math.cos(ym) * this.speed * ahead;
            f.to.x = px + hx * c2 + hz * s2;
            f.to.z = pz - hx * s2 + hz * c2;
            f.to.y = this.ground(f.to.x, f.to.z);
          }
          this.swing(f, lerp(lerp(0.05, 0.085, trot), 0.13, gallop));
        }
      } else {
        // Standing: tidy the feet one or two at a time.
        const wx = this.position.x + hx * c + hz * s;
        const wz = this.position.z - hx * s + hz * c;
        if (f.t >= 0) {
          f.t += dt / f.dur;
          f.to.set(wx, this.ground(wx, wz), wz);
          if (f.t >= 1) this.land(f, i);
          else this.swing(f, 0.045);
        } else {
          const off = Math.hypot(wx - f.at.x, wz - f.at.z);
          const partner = this.feet[i ^ 3];
          const allowed = inAir === 0 || (inAir === 1 && partner.t >= 0 && partner.t < 0.4);
          if (off > 0.055 + 0.03 * turning && allowed && f.holdW < 0.3) {
            f.from.copy(f.at);
            f.t = 0;
            f.dur = clamp(0.26 - turning * 0.03, 0.15, 0.26) / Math.max(1, this.haste * 0.8);
            inAir++;
          }
        }
      }
      // A foot's own ground, a gentle correction for moving or uneven surfaces.
      if (f.t < 0) f.at.y = damp(f.at.y, this.ground(f.at.x, f.at.z), 30, dt);
    }
  }
  private rise = 0;
  /** Smoothed ground height under the neck, and how high above it the neck is carried. */
  private level = 0;
  private carry = 0;
  private steadyW = 0;
  private gallopK = 0;
  private trotK = 0;
  private freq = 1;

  private swing(f: Foot, lift: number) {
    const t = clamp(f.t);
    const e = t * t * (3 - 2 * t);
    f.at.lerpVectors(f.from, f.to, e);
    const up = Math.sin(Math.PI * Math.pow(t, 0.85)) * lift;
    f.at.y = Math.max(f.at.y + up, this.ground(f.at.x, f.at.z) + up * 0.75);
  }
  private land(f: Foot, i: number) {
    f.t = -1;
    f.at.y = this.ground(f.at.x, f.at.z);
    this.step?.(i, f.at, Math.abs(this.speed));
  }

  // ---- body -----------------------------------------------------------------

  private body(dt: number, P: DogPose) {
    const F = this.feet;
    const v = Math.abs(this.speed);
    const m = this.moving;
    const g = this.gallopK * m;
    const trot = this.trotK * m * (1 - this.gallopK);
    const walk = m * (1 - this.trotK);
    const ph = this.phase * Math.PI * 2;
    const land = 1 - this.swim;

    // Ground under the front and the back, felt through the feet.
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const gy = (x: number, z: number) =>
      this.carried ? this.seat.y - 0.5 : this.ground(this.position.x + x * c + z * s, this.position.z - x * s + z * c);
    // The faster he goes, the less the body follows each stone: the ground is averaged evenly
    // ahead and behind, so it is smoothed without lagging, and the legs take up the rest.
    const w = 0.055 * v;
    const under = (x: number, z: number) => (w < 0.02 ? gy(x, z) : gy(x, z) * 0.4 + (gy(x, z + w) + gy(x, z - w)) * 0.3);
    const flL = under(0.075, 0.16);
    const flR = under(-0.075, 0.16);
    const hiL = under(0.075, -0.27);
    const hiR = under(-0.075, -0.27);
    // The line the head keeps: longer still.
    const wide = 0.12 + 0.12 * v;
    let level = 0;
    let climb = 0;
    for (let i = -3; i <= 3; i++) {
      const h = gy(0, 0.2 + (i / 3) * wide);
      level += h * LEVEL[Math.abs(i)];
      climb += h * i;
    }
    this.level = level;
    // Lean into what is coming: at a gallop the smoothing alone would lag a leg's length behind the hill.
    const rise = clamp(climb / ((28 / 3) * wide), -0.9, 0.9) * this.speed;
    this.rise = this.carried ? 0 : damp(this.rise, rise, 16, dt);
    const hz = 3.2 + v * 0.85;
    this.gFront.freq = this.gHind.freq = hz;
    if (this.carried) {
      // He sits against the coat, however fast it climbs or dives.
      this.gFront.set(this.seat.y - 0.5);
      this.gHind.set(this.seat.y - 0.5);
    }
    const lead = (this.rise / (Math.PI * hz)) * (1 - this.swim);
    const gf = this.gFront.step((flL + flR) / 2 + lead, dt);
    const gh = this.gHind.step((hiL + hiR) / 2 + lead, dt);
    const gr = this.gRoll.step((flL + hiL - flR - hiR) / 0.3, dt);
    const root = this.model.root;
    const slope = clamp((gf - gh) / 0.43, -1, 1);
    const swimY = this.waterY - 0.475;
    const base = lerp((gf + gh) / 2, swimY, this.swim);
    this.position.y = base;
    root.position.set(this.position.x, base, this.position.z);
    root.rotation.set(0, this.yaw, this.carried ? this.seatRoll : 0, 'YXZ');

    const breath = Math.sin(this.time * (this.pant > 0.3 ? 21 : 2.1)) * (this.pant > 0.3 ? 0.0022 : 0.003);

    // Shaking off: a wave of roll that runs from nose to tail.
    this.shakeT += dt;
    const sk = this.shake;
    const wave = (lag: number) => Math.sin(this.shakeT * 34 - lag) * sk;

    const bob =
      trot * 0.013 * Math.cos(ph * 2 + 0.6) + walk * 0.005 * Math.cos(ph * 2) * smooth(0, 0.8, v) + g * 0.035 * Math.sin(ph + 2.4);
    const rock = g * 0.11 * Math.sin(ph + 0.9);
    const flexG = g * 0.36 * Math.sin(ph - 0.35);
    const crouch = -Math.abs(slope) * 0.05 - g * 0.035 - this.stretchDrop + this.clear;

    const slopePitch = Math.atan(slope) * land;
    const span = 0.42;
    const pitch =
      Math.asin(clamp((P.chest - P.hip) / span, -0.95, 0.95)) +
      slopePitch * 0.92 +
      rock +
      this.swim * (0.24 + 0.03 * Math.sin(this.paddle * 2)) +
      (this.leap > 0 ? this.leapPitch * this.leap : this.air > 0.02 ? 0.1 : 0);
    const mid = 0.475 + (P.chest + P.hip) / 2 + bob + crouch + breath + this.air + this.swim * 0.012 * Math.sin(this.time * 2.3);
    const turnLean = clamp(this.yawRate * v * 0.045, -0.3, 0.3);
    const roll =
      P.roll + this.leapRoll * this.leap - Math.atan(gr) * 0.35 * land + turnLean + walk * 0.035 * Math.sin(ph) + wave(1.2) * 0.2;
    const bend = P.bend + clamp(this.yawRate * 0.12, -0.42, 0.42) * m + walk * 0.05 * Math.sin(ph + 1);

    // Pelvis. Pitching happens about the middle of the body.
    qPel
      .setFromAxisAngle(Y, -bend * 0.5)
      .multiply(q1.setFromAxisAngle(X, -pitch + (P.flex + flexG) * -0.55))
      .multiply(q1.setFromAxisAngle(Z, -roll + wave(2.2) * -0.12));
    v1.set(0, -0.01, -0.155)
      .applyAxisAngle(X, -pitch)
      .add(v2.set(P.shiftX + walk * 0.007 * Math.sin(ph), mid, -0.06 + P.shiftZ));
    this.pel.position.copy(v1);
    this.pel.quaternion.copy(qPel);
    // Spine
    q1.setFromAxisAngle(Y, bend * 0.55).multiply(q2.setFromAxisAngle(X, (P.flex + flexG) * 0.6));
    q1.multiply(q2.setFromAxisAngle(Z, wave(1.4) * 0.12));
    this.boneById.loin.quaternion.copy(q1);
    qLoin.copy(qPel).multiply(q1);
    q1.setFromAxisAngle(Y, bend * 0.55).multiply(q2.setFromAxisAngle(X, (P.flex + flexG) * 0.5));
    q1.multiply(q2.setFromAxisAngle(Z, wave(0.7) * 0.14));
    this.boneById.chest.quaternion.copy(q1);
    qChest.copy(qLoin).multiply(q1);
    const puff = 1 + breath * 4;
    this.boneById.chest.scale.set(puff, puff, 1);

    this.head(dt, P, pitch, rock, bob, walk, trot, ph, wave);
    this.legs(dt, P);
    this.tail(dt, P, v, g);
    this.face(dt, P);

    // The coat trails behind the movement.
    const a = Math.min(v * 0.055, 0.45);
    const flutter = this.gust * (0.25 + 0.2 * Math.sin(this.time * 9) + 0.12 * Math.sin(this.time * 23));
    v1.copy(this.windLocal).multiplyScalar(0.55 + flutter);
    v1.z -= a;
    v1.y -= bob * 4 + this.springs.hip.v * 0.12;
    v1.x += wave(0) * 0.9;
    this.lean.lerp(v1, 1 - Math.exp(-9 * dt));
    this.model.fur.uLean.value.copy(this.lean);
  }

  /** Wind in the dog's own frame, 0..1.5. Set by the owner each frame. */
  readonly windLocal = new THREE.Vector3();
  setWind(wx: number, wz: number, gust: number) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    this.windLocal.set(wx * c - wz * s, 0, wx * s + wz * c);
    this.gust = gust * Math.min(1, Math.hypot(wx, wz));
  }

  private head(
    dt: number,
    P: DogPose,
    pitch: number,
    rock: number,
    bob: number,
    walk: number,
    trot: number,
    ph: number,
    wave: (l: number) => number,
  ) {
    // Where is the thing he is looking at, seen from his head?
    let yaw = 0;
    let pit = 0;
    if (this.gazeWeight > 0.01) {
      this.toLocal(this.gaze, v1);
      v1.sub(v2.copy(this.headLocal));
      yaw = Math.atan2(v1.x, v1.z);
      pit = Math.atan2(v1.y, Math.hypot(v1.x, v1.z));
      // Things right behind him: look over the nearer shoulder and stay there.
      if (Math.abs(yaw) > 2.5) yaw = Math.sign(this.lookYaw.x || yaw) * 2.5;
      yaw = clamp(yaw, -1.75, 1.75) * this.gazeWeight;
      pit = clamp(pit, -0.9, 0.85) * this.gazeWeight;
    }
    const ly = this.lookYaw.step(yaw + P.headYaw, dt);
    const lp = this.lookPitch.step(pit, dt);
    const nod = walk * 0.05 * Math.sin(ph * 2 + 0.8) + trot * 0.015 * Math.sin(ph * 2);

    // Neck carriage is mostly independent of the body's own pitch.
    // At a gallop the neck goes out in front and he drops his head to it.
    const go = this.gallopK * this.moving * (1 - this.swim) * smooth(4, 8, Math.abs(this.speed));
    const down = P.neck + nod - lp * 0.35 + pitch * -0.3 - rock * -0.5 + go * 0.42;

    // Eyes and ears want a steady ride: the neck gives as the shoulders rise and reaches as
    // they fall, so the head runs along a smooth line while the body takes the bumps.
    const R = this.model.rig;
    const at = R.rest[R.id('neck')];
    const nape = R.rest[R.id('nape')];
    const skull = R.rest[R.id('head')];
    const above = this.position.y + this.jointAt(at, false, v1).y - this.level - bob * 0.3 - this.air;
    // Standing, swimming or carried there is nothing to steady, and the height is simply followed.
    const steady = this.carried || this.swim > 0.05 ? 0 : this.moving;
    this.steadyW = damp(this.steadyW, steady, 8, dt);
    this.carry = damp(this.carry, above, lerp(30, 4, smooth(0, 0.6, this.steadyW)), dt);
    // The two joints of the neck fold against each other, as an S, so the head goes up and
    // down without also being thrown forward and back: least squares, for small angles.
    v2.subVectors(nape, at).applyAxisAngle(X, down * 0.75 + P.neckOut * 0.7);
    v3.subVectors(skull, nape).applyAxisAngle(X, down * 1.05 + P.neckOut * 0.5);
    const lift = STEADY_REACH * Math.tanh(((this.carry - above) * this.steadyW) / STEADY_REACH);
    const aa = v2.z * v2.z + v2.y * v2.y + STEADY_EASE;
    const ab = v2.z * v3.z + v2.y * v3.y;
    const bb = v3.z * v3.z + v3.y * v3.y + STEADY_EASE;
    const det = aa * bb - ab * ab;
    const giveNeck = clamp((-lift * (v2.z * bb - v3.z * ab)) / det, -0.8, 0.8);
    const giveNape = clamp((-lift * (v3.z * aa - v2.z * ab)) / det, -0.8, 0.8);
    qNeck
      .setFromAxisAngle(Y, ly * 0.28)
      .multiply(q1.setFromAxisAngle(X, down * 0.75 + P.neckOut * 0.7 + giveNeck))
      .multiply(q1.setFromAxisAngle(Z, wave(0.3) * 0.16));
    this.setIn('neck', qChest, qNeck);
    qNape
      .setFromAxisAngle(Y, ly * 0.58)
      .multiply(q1.setFromAxisAngle(X, down * 1.05 + P.neckOut * 0.5 + giveNape))
      .multiply(q1.setFromAxisAngle(Z, P.headRoll * 0.3 + wave(0.1) * 0.24));
    this.setIn('nape', qNeck, qNape);
    e1.set(-lp * 0.95 + P.headPitch + nod * 0.4 + rock * -0.25, ly * 0.96, P.headRoll + wave(-0.2) * 0.42, 'YXZ');
    qHead.setFromEuler(e1);
    this.setIn('head', qNape, qHead);
  }
  private headLocal = new THREE.Vector3(0, 0.65, 0.35);

  private setIn(name: string, parent: THREE.Quaternion, world: THREE.Quaternion) {
    this.boneById[name].quaternion.copy(q3.copy(parent).invert()).multiply(world);
  }

  /** Position of a joint in body space, from the freshly posed spine. */
  private jointAt(rest: THREE.Vector3, hind: boolean, out: THREE.Vector3) {
    const R = this.model.rig;
    if (hind) return out.copy(rest).sub(R.rest[0]).applyQuaternion(qPel).add(this.pel.position);
    out.copy(R.rest[R.id('loin')]).sub(R.rest[0]).applyQuaternion(qPel).add(this.pel.position);
    v5.copy(R.rest[R.id('chest')]).sub(R.rest[R.id('loin')]).applyQuaternion(qLoin);
    out.add(v5);
    v5.copy(rest).sub(R.rest[R.id('chest')]).applyQuaternion(qChest);
    return out.add(v5);
  }

  private legs(dt: number, P: DogPose) {
    this.paddle += dt * (6 + Math.abs(this.speed) * 2);
    let over = 0;
    let deep = 0;
    // Legs fold further on a steep hill than they do on the flat.
    const steep = smooth(0.3, 0.7, Math.abs(this.gFront.x - this.gHind.x) / 0.43);
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      const S = this.jointAt(f.rest.up, f.hind, v1);
      // Wanted paw joint in body space.
      const T = this.toLocal(f.at, v2);
      T.y += 0.03;
      if (this.swim > 0.01) {
        const a = this.paddle + (i === FL || i === HR ? 0 : Math.PI);
        v3.set(f.home.x * 0.95, S.y - 0.24 + 0.075 * Math.sin(a), S.z + (f.hind ? -0.04 : 0.05) + 0.11 * Math.cos(a));
        T.lerp(v3, this.swim);
      }
      const most = S.y - (f.hind ? 0.19 : 0.13) + 0.045 * steep;
      if (f.t < 0 && f.holdW < 0.01 && this.swim < 0.01) deep = Math.max(deep, T.y - most);
      T.y = Math.min(T.y, most);
      if (f.holdW > 0.001) T.lerp(f.hold, f.holdW);

      // Angle of the pastern or hock: trailing feet tip onto their toes, lifted feet fold.
      const lifted = f.t >= 0 ? Math.sin(Math.PI * clamp(f.t)) : 0;
      const rel = T.z - (f.home.z + (f.hind ? P.hindZ : P.frontZ));
      const flat = f.hind ? P.flatHind : P.flatFront;
      const foldGoal =
        lifted * (f.hind ? 0.55 : 1.25) * lerp(0.7, 1, clamp(this.speed / 2)) * (f.hind ? 1 : smooth(0.95, 0.35, clamp(f.t))) +
        f.holdW * (f.hind ? 0.2 : 1.0) +
        this.swim * 0.6;
      f.fold = damp(f.fold, foldGoal, 26, dt);
      let a = clamp(-rel * 1.5, -0.35, 0.85) * (1 - flat) + f.fold - flat * (f.hind ? 1.42 : 1.5);
      const slopeA = f.holdW > 0.5 || this.swim > 0.5 ? 0 : this.slopeAlong(f);
      a -= slopeA * 0.5;
      v3.copy(f.rest.ank).sub(f.rest.paw).applyAxisAngle(X, a);
      const A = v4.copy(T).add(v3);
      // A hock level with the hip would throw the knee up over the dog's back.
      if (f.hind && f.holdW < 0.5 && this.swim < 0.5) A.y = Math.min(A.y, S.y - 0.09 - (A.z > S.z ? 0.9 * (A.z - S.z) : 0));
      const max = (f.l1 + f.l2) * 0.995;
      const d = A.distanceTo(S);
      if (d > max) {
        // Out of reach: straighten the ankle towards the body first.
        v3.subVectors(S, T).normalize().multiplyScalar(f.l3);
        const k = clamp((d - max) / 0.05);
        A.lerp(v5.copy(T).add(v3), k);
        over = Math.max(over, A.distanceTo(S) - max);
      }
      // Knees and elbows
      const reached = v3.subVectors(A, S);
      const far = reached.length();
      if (far > max) {
        // What the leg cannot reach, the paw does not: it comes off its spot.
        T.addScaledVector(reached, max / far - 1);
        f.short = far - max;
      } else f.short = 0;
      this.toWorld(v3.copy(T).setY(T.y - 0.03), f.shown);
      const splay = (f.hind ? P.splay : P.splay * 0.5) * f.side;
      const pole = f.hind ? v5.set(splay * 1.1 + 0.05 * f.side, 0.25, 1) : v5.set(splay * 0.5 + 0.08 * f.side, 0.1, -1);
      const K = v3;
      reach(K, S, A, f.l1, f.l2, pole);
      const b = f.bones;
      side
        .set(1, 0, 0)
        .addScaledVector(pole, -pole.x / pole.lengthSq())
        .normalize();
      // upper bone
      aim(q1, f.dUp, pole.subVectors(K, S), side);
      const parentQ = f.hind ? qPel : qChest;
      b.up.quaternion.copy(q3.copy(parentQ).invert()).multiply(q1);
      aim(q2, f.dLow, pole.subVectors(A, K), side);
      b.low.quaternion.copy(q3.copy(q1).invert()).multiply(q2);
      // ankle to paw
      pole.subVectors(T, A);
      v2.copy(f.rest.paw).sub(f.rest.ank).normalize();
      aim(q1, v2, pole, X);
      b.ank.quaternion.copy(q3.copy(q2).invert()).multiply(q1);
      // the paw itself lies along the ground, toes drooping when lifted
      const droop = f.fold * (f.hind ? 0.9 : 1.15) + clamp(-rel - 0.12, 0, 0.3) * 0.8 * (f.t < 0 ? 1 : 0);
      q2.setFromAxisAngle(X, droop - slopeA);
      b.paw.quaternion.copy(q3.copy(q1).invert()).multiply(q2);
    }
    // Going down something steep the hill comes up behind him: he rides higher, or his paws would be in it.
    const clear = clamp((this.clear + deep) * 0.7, 0, 0.12);
    this.clear = damp(this.clear, clear, clear > this.clear ? 40 : 6, dt);
    this.stretchDrop = damp(this.stretchDrop, clamp(over * 1.2, 0, 0.12), 10, dt);
  }

  private slopeAlong(f: Foot): number {
    const s = Math.sin(this.yaw) * 0.05;
    const c = Math.cos(this.yaw) * 0.05;
    const h = this.ground(f.at.x + s, f.at.z + c) - this.ground(f.at.x - s, f.at.z - c);
    return clamp(Math.atan(h / 0.1), -0.9, 0.9);
  }

  private tail(dt: number, P: DogPose, v: number, g: number) {
    this.wagPhase += dt * this.wagSpeed * Math.PI * 2;
    const amp = P.wag;
    for (let i = 0; i < 5; i++) {
      const wag = Math.sin(this.wagPhase - i * 0.55) * amp * [0.5, 0.3, 0.24, 0.2, 0.18][i];
      const drag = -this.yawRate * 0.055 * (i + 1) * 0.5;
      const yaw = this.tailYaw[i].step(
        wag + drag + this.windLocal.x * -0.06 * this.gust + this.shake * Math.sin(this.shakeT * 34 - 3 - i * 0.5) * 0.35,
        dt,
      );
      const raise = i === 0 ? P.tail * 0.75 + g * 0.35 : P.curl * 0.55 - (P.tail < 0 ? P.tail * -0.5 : 0);
      const lift = this.tailPitch[i].step(
        raise + Math.min(v * 0.02, 0.1) + this.swim * (i === 0 ? 0.35 : 0) - this.springs.hip.v * 0.12,
        dt,
      );
      e1.set(lift, yaw, 0, 'YXZ');
      this.boneById['tail' + i].quaternion.setFromEuler(e1);
    }
  }

  private face(dt: number, P: DogPose) {
    // Head motion drives everything that dangles.
    const root = this.model.root;
    root.updateMatrixWorld(true);
    const head = this.boneById.head;
    this.headWorld.setFromMatrixPosition(head.matrixWorld);
    this.toLocal(this.headWorld, this.headLocal);
    if (this.lastHead.lengthSq() === 0) this.lastHead.copy(this.headWorld);
    v1.subVectors(this.headWorld, this.lastHead).divideScalar(dt);
    if (v1.lengthSq() > 900) v1.set(0, 0, 0);
    v2.subVectors(v1, this.headVel).divideScalar(dt).clampLength(0, 60);
    this.headAcc.lerp(v2, 1 - Math.exp(-20 * dt));
    this.headVel.copy(v1);
    this.lastHead.copy(this.headWorld);

    const flap = this.headAcc.y * 0.011;
    const w = this.windLocal;
    for (let i = 0; i < 2; i++) {
      const S = i === 0 ? 1 : -1;
      const n = i === 0 ? 'L' : 'R';
      const e = P.ears + (this.earFlick[i] > 0 ? Math.sin(this.earFlick[i] * 40) * 0.7 : 0);
      this.earFlick[i] = Math.max(0, this.earFlick[i] - dt);
      const back = clamp(-e, 0, 1);
      const blow = this.gust * (0.16 + 0.12 * Math.sin(this.time * (17 + i * 2.3)));
      const x = this.earX[i].step(-back * 1.05 + clamp(e) * 0.12 - flap - w.z * -0.1 + blow * Math.sign(w.z || 1) * 0.6, dt);
      const z = this.earZ[i].step(-S * back * 0.5 + S * -0.04 * (1 - clamp(e)) + wv(this) * 0.7 - w.x * 0.18 * (0.5 + this.gust), dt);
      e1.set(x, S * (back * 0.7), z, 'XYZ');
      this.boneById['ear' + n].quaternion.setFromEuler(e1);
      // tips fold forward when easy, stand up when alert
      const fold = lerp(1.95, 1.3, clamp(e)) - back * 0.75;
      const x2 = this.earX[i + 2].step(fold - flap * 1.8 + blow, dt);
      const z2 = this.earZ[i + 2].step(-S * 0.2 + wv(this) * 1.1, dt);
      e1.set(x2, 0, z2, 'XYZ');
      this.boneById['tip' + n].quaternion.setFromEuler(e1);
    }

    // Mouth
    const pantO = this.pant * (0.2 + 0.05 * Math.sin(this.time * 21));
    const jaw = clamp(P.jaw + pantO, 0, 0.75);
    this.boneById.jaw.rotation.x = jaw;
    const out = clamp(P.tongue + this.pant);
    const tg = this.model.tongue;
    tg.visible = jaw > 0.03;
    tg.scale.set(1, 1, 0.55 + 0.45 * out);
    tg.position.y = 0.0005 + 0.002 * Math.sin(this.time * 21) * this.pant;
    tg.rotation.x = -jaw * 0.35 + 0.1 * out;

    // Eyes: quick small jumps, and blinks that go with them.
    this.saccadeT -= dt;
    if (this.saccadeT < 0) {
      this.saccadeT = 0.5 + this.rand() * 2.2;
      this.saccade.set((this.rand() - 0.5) * 0.22, (this.rand() - 0.5) * 0.14);
      if (this.rand() < 0.3) this.nextBlink = Math.min(this.nextBlink, 0.02);
    }
    const residual = clamp(this.lookGoal() - this.lookYaw.x, -0.45, 0.45);
    for (const eye of this.model.eyes) eye.rotation.set(-this.saccade.y, residual + this.saccade.x, 0);
    this.nextBlink -= dt;
    if (this.nextBlink < 0) {
      this.nextBlink = 1.6 + this.rand() * 4;
      this.blink = 0.17;
    }
    this.blink = Math.max(0, this.blink - dt);
    const bl = this.blink > 0 ? Math.sin((this.blink / 0.17) * Math.PI) : 0;
    const shut = clamp(Math.max(P.lids, bl, sat(this.shake) * 0.8));
    for (const lid of this.model.lids) lid.rotation.x = lerp(-0.72, 0.52, shut);

    // Neckerchief swings a little behind the chest.
    const sw = this.scarfSwing.step(this.headAcc.y * -0.012 + Math.min(this.speed * 0.03, 0.2), dt);
    const sx = this.scarfSide.step(-this.yawRate * 0.05 + w.x * 0.12 * (0.4 + this.gust * Math.sin(this.time * 7)), dt);
    this.model.scarf.rotation.set(clamp(sw, -0.12, 0.22) * 0.25, 0, clamp(sx, -0.2, 0.2) * 0.3);
    this.hangBib(dt);
    this.hangLamp(dt);
  }
  private bibCaps = [0.125, 0.104, 0.121].map((r) => ({
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    ra: r,
    rb: r,
  }));
  private bibLast = new THREE.Vector3();
  private hangBib(dt: number) {
    const { bib, bibRest, rig } = this.model;
    const nape = this.boneById.nape;
    const r = rig.rest[rig.id('nape')];
    for (let i = 0; i < bibRest.length; i += 3) {
      v1.set(bibRest[i] - r.x, bibRest[i + 1] - r.y, bibRest[i + 2] - r.z).applyMatrix4(nape.matrixWorld);
      v1.toArray(bib.goal, i);
    }
    const [a, b, c] = this.bibCaps;
    if (bib.capsules.length === 0) {
      bib.capsules.push(a, b, c);
      bib.shape = 0.03;
    }
    const chest = this.boneById.chest.matrixWorld;
    a.a.set(0, -0.045, 0.135).applyMatrix4(chest);
    a.b.set(0, -0.075, 0.0).applyMatrix4(chest);
    c.a.set(0, -0.09, 0.15).applyMatrix4(chest);
    c.b.set(0, -0.03, 0.165).applyMatrix4(chest);
    b.a.setFromMatrixPosition(this.boneById.neck.matrixWorld);
    b.b.setFromMatrixPosition(nape.matrixWorld);
    v1.setFromMatrixPosition(nape.matrixWorld);
    if (v1.distanceToSquared(this.bibLast) > 1) bib.reset();
    this.bibLast.copy(v1);
    const s = Math.sin(this.yaw);
    const k = Math.cos(this.yaw);
    const w = this.windLocal;
    bib.wind.set(w.x * k + w.z * s, 0, -w.x * s + w.z * k).multiplyScalar(0.3 + this.gust * 0.6);
    bib.wind.x -= s * this.speed * 0.1;
    bib.wind.z -= k * this.speed * 0.1;
    bib.gust = this.gust;
    bib.update(dt);
  }
  private hangLamp(dt: number) {
    const { bib, lamp } = this.model;
    const nape = this.boneById.nape;
    // Which way the cloth faces, down the middle of it.
    const top = (bib.cols >> 1) * 3;
    const low = top + (bib.rows >> 1) * bib.cols * 3;
    v1.fromArray(bib.p, low).sub(v2.fromArray(bib.p, top));
    v2.setFromMatrixColumn(nape.matrixWorld, 0);
    v3.crossVectors(v1, v2).normalize();
    lamp.hang(dt, nape, this.headAcc, v3);
  }
  private lookGoal(): number {
    if (this.gazeWeight < 0.1) return this.lookYaw.x;
    this.toLocal(this.gaze, v3).sub(this.headLocal);
    return clamp(Math.atan2(v3.x, v3.z), -1.75, 1.75) * this.gazeWeight;
  }
  readonly earFlick = [0, 0];
  /** used by the ears */
  get shakeWave() {
    return Math.sin(this.shakeT * 34) * this.shake;
  }
  faceYaw(target: number) {
    return wrapAngle(target - this.yaw);
  }
}

const wv = (d: DogMotion) => d.shakeWave;
const sat = (v: number) => clamp(v);
