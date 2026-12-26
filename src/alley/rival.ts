/** Whoever she is playing: one of the islanders, on their own bones, running, waiting, striking, and minding how it went. */
import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Borrowed } from '../core/types';
import { Figure, Hold, Mien, mienOf } from '../life/player/figure';
import { strike } from './palm';

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const near = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export type Mood = 'play' | 'glad' | 'sorry';

/** A foot stays where it was put, in the world, until it is lifted. */
class Foot {
  readonly at = new THREE.Vector3();
  readonly from = new THREE.Vector3();
  yaw = 0;
  /** Through the air, from 0 to 1. 1 is down. */
  u = 1;
  /** Set again once this foot's turn to stand has come round. */
  fresh = true;
  tip = 0;
  off = 0;
}

export class Rival {
  readonly at = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  yaw = 0;
  /** As for `strike` in palm.ts, with the ball in the world. */
  t = 9;
  side: 1 | -1 = -1;
  power = 0;
  readonly ball = new THREE.Vector3();
  /** What they are watching. */
  readonly eyes = new THREE.Vector3();
  mood: Mood = 'play';
  /** Between rallies they stand easy and get their breath back. */
  live = true;
  /** Where their hands are, when it is not for the game to say, and how much they obey. */
  readonly hands = { L: new Hold(), R: new Hold() };
  handsW = 0;
  lean = 0;
  nod = 0;
  /** A smile on top of whatever else is on the face. */
  glad = 0;
  private figure: Figure;
  private mien: Mien;
  private L = new Hold();
  private R = new Hold();
  private feet = [new Foot(), new Foot()];
  private set = false;
  private gait = 0;
  private moving = 0;
  private time = 0;
  private up = 0;
  private woe = 0;
  private easy = 0;
  private lookX = 0;
  private lookY = 0;
  /** How out of breath, 0..1, and where in the breath. */
  private puff = 0;
  private lung = 0;
  /** How they are being pushed about, in their own frame. */
  private ax = 0;
  private az = 0;
  private vx = 0;
  private vz = 0;
  private shiftX = 0;
  private shiftZ = 0;
  /** Which way they take it this time, and for how long they have been at it. */
  private way = 0;
  private felt = 0;
  private was: Mood = 'play';

  constructor(private who: Borrowed) {
    this.figure = new Figure(who.rig);
    this.mien = mienOf(who.rig) ?? new Mien();
  }

  get tall(): number {
    return this.who.tall;
  }

  update(dt: number): void {
    const { who, at, yaw, velocity, L, R, t, side, mien } = this;
    const { tall, rig } = who;
    this.time += dt;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    if (this.mood !== this.was) {
      if (this.mood !== 'play') this.way = (this.way + 1) % 3;
      this.was = this.mood;
      this.felt = 0;
    }
    const { way } = this;
    const felt = (this.felt += dt);
    // The way they are going, against the way they face.
    const speed = Math.hypot(velocity.x, velocity.z);
    const go = Math.max(speed, 0.01);
    const gx = (velocity.x * c - velocity.z * s) / go;
    const gz = (velocity.x * s + velocity.z * c) / go;
    const span = lerp(0.8, 2.3, clamp(speed / 6)) * tall;
    const m = (this.moving = damp(this.moving, clamp(speed / 1.1), 11, dt));
    const run = smooth((speed - 1) / 2.6) * m;
    const up = (this.up = damp(this.up, this.mood === 'glad' ? 1 : 0, 6, dt));
    const woe = (this.woe = damp(this.woe, this.mood === 'sorry' ? 1 : 0, 6, dt));
    this.puff = clamp(this.puff + (speed > 2 ? 0.015 * speed : -0.05) * dt);
    this.lung += dt * lerp(1.7, 6.2, this.puff);
    const lung = Math.sin(this.lung);
    const breath = lung * lerp(0.012, 0.042, this.puff);
    // Pushed into the ground one way, the body goes the other.
    if (dt > 1e-4) {
      this.ax = damp(this.ax, clamp((gx * speed - this.vx) / dt, -26, 26), 9, dt);
      this.az = damp(this.az, clamp((gz * speed - this.vz) / dt, -26, 26), 9, dt);
      this.vx = gx * speed;
      this.vz = gz * speed;
    }

    v.copy(this.ball).sub(at);
    const P = strike(t, side, (v.x * c - v.z * s) / tall, v.y / tall, (v.x * s + v.z * c) / tall, this.power, 1 - m);
    const still = P.ready * (1 - up) * (1 - woe);
    this.easy = damp(this.easy, this.live ? 0 : 1, 3.5, dt);
    const easy = this.easy * still;
    const ready = still - easy;
    const sway = Math.sin(this.time * 3.4);
    // One jump for joy, or two, and then it wears off.
    const spent = clamp(1 - felt / 0.95);
    const spring = way !== 1 ? Math.max(0, Math.sin(felt * 8.4)) * spent * up : 0;
    const hop = 0.15 * spring;

    this.step(dt, speed, span, run, P.hit * (1 - m), P.step, ready, hop > 0.02);
    const jog = Math.sin(this.gait * Math.PI * 2);

    // The hips stay over whichever foot is carrying them.
    const [fl, fr] = this.feet;
    const kl = 1 - 0.8 * Math.sin(Math.PI * fl.u);
    const kr = 1 - 0.8 * Math.sin(Math.PI * fr.u);
    v.copy(fl.at)
      .multiplyScalar(kl)
      .addScaledVector(fr.at, kr)
      .multiplyScalar(1 / (kl + kr))
      .sub(at);
    this.shiftX = damp(this.shiftX, clamp((v.x * c - v.z * s) / tall, -0.12, 0.12) * 0.7 * (1 - run), 9, dt);
    this.shiftZ = damp(this.shiftZ, clamp((v.x * s + v.z * c) / tall, -0.12, 0.12) * 0.6 * (1 - run), 9, dt);
    // Standing easy, all of it goes on one leg.
    const lazy = easy * Math.sin(this.time * 0.42);
    const knees = way === 0 ? woe : 0;
    v.set(
      ready * 0.03 * sway + this.shiftX + lazy * 0.035,
      0.9 -
        P.drop -
        ready * (0.09 + 0.012 * Math.abs(sway)) +
        run * (0.032 * Math.abs(jog) - 0.03) +
        hop -
        0.05 * up * spent * (1 - spring) -
        0.02 * easy -
        0.01 * woe -
        0.05 * knees,
      -0.04 * ready + 0.05 * P.hit + this.shiftZ - 0.06 * knees,
    );
    const tilt = clamp(this.az * 0.011, -0.24, 0.2);
    const roll = clamp(-this.ax * 0.011, -0.22, 0.22);
    const lean = 0.05 + 0.15 * run * Math.max(0.2, gz) + 0.24 * ready + 0.06 * woe + 0.6 * knees - up * 0.08 + tilt - 0.03 * easy + this.lean;
    this.figure.trunk(
      v,
      e1.set(lean * 0.55 + P.pitch * 0.5, P.turn + run * 0.12 * jog, roll - 0.06 * run * gx - lazy * 0.06),
      e2.set(lean * 0.3 + P.pitch * 0.32 + breath, P.twist * 0.5 - run * 0.14 * jog, -roll * 0.35 + lazy * 0.07),
      e3.set(lean * 0.15 + P.pitch * 0.18 - breath * 0.4, P.twist * 0.5 - run * 0.14 * jog, -roll * 0.35 + lazy * 0.03),
    );
    v.copy(this.eyes).sub(at);
    const wantY = near(Math.atan2(v.x, v.z) - yaw - P.twist - P.turn);
    const wantX = -Math.atan2(v.y - 1.55 * tall, Math.hypot(v.x, v.z));
    // Beaten, the head goes down, or back, or shakes. When it was well won, it nods.
    const no = way === 2 ? 0.34 * Math.sin(felt * 7.5) * clamp(1.6 - felt) * woe : 0;
    const yes = way === 1 ? 0.16 * Math.sin(felt * 9) * clamp(1.4 - felt) * up : 0;
    this.lookY = damp(this.lookY, clamp(wantY, -1.2, 1.2) * (1 - woe * 0.7) + no, 11, dt);
    this.lookX = damp(this.lookX, clamp(wantX, -0.6, 0.6) * (1 - woe) + woe * (way === 1 ? -0.35 : 0.42) - 0.14 * spring + yes + this.nod, 11, dt);
    const level = lean + P.pitch;
    rig.get('neck').quaternion.setFromEuler(e1.set((this.lookX - level) * 0.4, this.lookY * 0.45, -roll * 0.2));
    rig.get('head').quaternion.setFromEuler(e1.set((this.lookX - level) * 0.6, this.lookY * 0.55, -roll * 0.2));

    // The face: set on the ball, screwed up at the blow, and then whatever it came to.
    const blow = Math.exp(-((t + 0.02) * (t + 0.02)) / 0.006) * P.hit;
    const pant = this.puff * clamp(0.4 + 0.6 * lung);
    mien.left = clamp(wantY - this.lookY, -0.5, 0.5) * (1 - woe);
    mien.down = clamp(wantX - this.lookX, -0.35, 0.35) * (1 - woe) + 0.2 * woe;
    // They laugh at themselves in the end.
    mien.glad = clamp(0.12 + 0.3 * easy + 0.88 * up - 0.12 * woe + 0.4 * woe * smooth((felt - 1.2) / 0.5) + this.glad);
    mien.open = clamp(Math.max(pant * 0.55, blow * 0.45, up * clamp(1 - felt / 1.1) * 0.9, woe * clamp(0.8 - felt) * 0.7));
    mien.brow = clamp(up * 0.6 + woe * 0.75 * clamp(1.6 - felt) + 0.18 * ready);
    mien.frown = clamp(0.42 * ready + 0.8 * blow + 0.55 * woe - up);

    for (const S of [1, -1] as const) {
      const f = this.feet[S > 0 ? 0 : 1];
      v.copy(f.at).sub(at);
      const x = (v.x * c - v.z * s) / tall;
      const z = (v.x * s + v.z * c) / tall;
      const face = near(f.yaw - yaw);
      const heel = Math.max(f.tip, S === side ? P.hit * (1 - m) * 0.5 : 0, ready * 0.12);
      // Up on the toe, the ankle comes up and over it.
      const h = Math.max(0, heel);
      const over = 0.13 * (1 - Math.cos(h));
      this.figure.foot(
        S,
        v.set(x + over * Math.sin(face), 0.095 + f.off + hop + 0.12 * Math.sin(h), z + over * Math.cos(face)),
        w.set(0.14 * S + Math.sin(face) * 0.6, 0.1, 1),
        e1.set(heel, face, 0, 'YXZ'),
      );
      e1.order = 'XYZ';
      this.arm(S, S > 0 ? L : R, P, { run, ready, easy, up, woe: woe * (1 - m), jog, sway });
    }
    who.stand(at, yaw, dt);
  }

  private arm(
    S: 1 | -1,
    H: Hold,
    P: ReturnType<typeof strike>,
    now: { run: number; ready: number; easy: number; up: number; woe: number; jog: number; sway: number },
  ): void {
    const { side, way, felt } = this;
    const { run, ready, easy, up, woe } = now;
    const q = now.jog * -S;
    H.at.set(0.29 * S, 0.88, 0.07);
    H.fingers.set(0.05 * S, -1, 0.2);
    H.palm.set(-S, 0, 0);
    H.pole.set(0.6, -0.5, -0.8);
    let open = lerp(0.5, 0.18, run);
    this.go(H, run, 0.24 * S, 1.03 + 0.12 * q, 0.12 + 0.26 * q, -0.2 * S, 0.3, 1, -S, 0, 0, 0.6, -0.5, -0.8);
    // Thrown out to the side when they pull up or push off hard.
    const save = clamp((Math.hypot(this.ax, this.az) - 9) / 14) * (1 - P.hit);
    this.go(H, save * 0.6, 0.46 * S, 1.06, 0.14, 0.5 * S, -0.4, 0.8, -0.2 * S, -1, 0, 0.9, -0.2, -0.5);
    this.go(H, ready, 0.27 * S, 0.98 + 0.02 * now.sway * S, 0.32, 0, 0.35, 1, -S, 0, 0.2, 0.8, -0.6, -0.4);
    open = lerp(open, 0.72, Math.max(ready, save));
    // Getting their breath back, a hand on the hip.
    const hip = easy * (S === side ? 1 : clamp(this.puff * 2 - 0.5));
    this.go(H, hip, 0.205 * S, 0.965, 0.03, -0.62 * S, -0.35, 0.7, -0.85 * S, 0, -0.45, 1, 0.05, -0.35);
    open = lerp(open, 0.6, hip);
    if (S === side) {
      const [hx, hy, hz] = P.hand;
      const over = clamp((hy - 1.35) / 0.5);
      // The palm to the wall, the fingers wherever the arm lets them lie.
      this.go(H, P.hit, hx, hy, hz, 0.7 * S * (1 - over), lerp(-0.25, 1, over), 0.25, -0.2 * S, 0, 1, 0.8, -0.4 - 0.4 * over, -0.7);
      // Flat, and a little cupped, or it stings.
      open = lerp(open, 0.88, P.hit);
    } else {
      this.go(H, P.off, P.other[0], P.other[1], P.other[2], 0.1 * S, 0.3, 1, 0, -1, 0, 0.9, -0.5, -0.3);
      open = lerp(open, 0.7, P.off);
    }
    if (up > 0.002) {
      if (way === 0) {
        // A fist in the air, and pulled down.
        const pull = smooth((felt - 0.75) / 0.3);
        if (S === side)
          this.go(H, up, 0.3 * S, lerp(1.8, 1.24, pull), lerp(0.1, 0.24, pull), 0.05 * S, 1, 0.1, -S, 0, 0.2, 0.9, -0.3, -0.2);
        open = lerp(open, 0, up);
      } else if (way === 1) {
        // Fair play to her: they clap.
        const wide = 0.5 - 0.5 * Math.cos(felt * 17);
        this.go(H, up, S * (0.035 + 0.11 * wide), 1.2, 0.36, -0.15 * S, 0.75, 0.6, -S, 0, 0.05, 0.9, -0.6, -0.2);
        open = lerp(open, 0.9, up);
      } else {
        this.go(H, up, 0.36 * S, 1.8 + 0.04 * Math.sin(this.time * 9 + S), 0.08, 0.22 * S, 1, 0.05, -0.3 * S, 0, 1, 0.9, 0.1, -0.2);
        open = lerp(open, 0.85, up);
      }
    }
    if (woe > 0.002) {
      // Hands on the knees, on the head, or one thrown away in disgust.
      if (way === 0) this.go(H, woe, 0.2 * S, 0.62, 0.22, -0.25 * S, -0.85, 0.45, -0.1 * S, -0.35, -1, 1, 0.1, -0.35);
      else if (way === 1) this.go(H, woe, 0.075 * S, 1.7, 0.03, -0.9 * S, 0.25, -0.2, 0, -1, -0.1, 1, 0.2, 0.2);
      else if (S === side) {
        const fling = smooth(felt / 0.22) * (1 - smooth((felt - 0.5) / 0.6));
        this.go(
          H,
          woe,
          0.3 * S,
          0.92 + 0.32 * fling,
          0.08 + 0.32 * fling,
          0.2 * S,
          -0.5 + 0.6 * fling,
          0.8,
          -0.4 * S,
          -0.9,
          0,
          0.8,
          -0.5,
          -0.4,
        );
      }
      open = lerp(open, 0.6, woe);
    }
    H.spread(open, Math.min(1, open * 1.12));
    const k = this.handsW;
    if (k > 0.002) {
      const h = S > 0 ? this.hands.L : this.hands.R;
      H.at.lerp(h.at, k);
      H.fingers.lerp(h.fingers, k);
      H.palm.lerp(h.palm, k);
      H.pole.lerp(h.pole, k);
      const { thumbs } = h;
      for (let i = 0; i < 4; i++) H.open[i] = lerp(H.open[i], h.open[i], k);
      H.thumb = thumbs;
    }
    this.figure.hand(S, H);
  }

  /** Lifts and puts down the feet. Whatever the body does, a foot that is down does not move. */
  private step(dt: number, speed: number, span: number, run: number, hit: number, out: number, ready: number, aloft: boolean): void {
    const { at, yaw, velocity, side, feet } = this;
    const { tall } = this.who;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const beat = Math.max(1.25, speed / span);
    const walking = speed > 0.45;
    if (walking) this.gait = (this.gait + beat * dt) % 1;
    const duty = lerp(0.6, 0.38, run);
    for (const S of [1, -1] as const) {
      const f = feet[S > 0 ? 0 : 1];
      const other = feet[S > 0 ? 1 : 0];
      const k = (this.gait + (S > 0 ? 0 : 0.5)) % 1;
      const x = (lerp(0.12 + 0.1 * ready, 0.08, run) + hit * 0.05) * S * tall;
      const z = lerp(S > 0 ? 0.05 : -0.05, S === side ? -0.16 : out, hit) * tall;
      v.set(at.x + x * c + z * s, at.y, at.z - x * s + z * c);
      const turned = near(yaw + 0.14 * S - f.yaw);
      if (!this.set || f.at.distanceToSquared(at) > 4) {
        f.at.copy(v);
        f.yaw += turned;
        f.u = 1;
      }
      if (k < duty) f.fresh = true;
      const astray = Math.hypot(f.at.x - v.x, f.at.z - v.z);
      if (f.u >= 1 && !aloft) {
        const due = walking
          ? (f.fresh && k >= duty) || astray > 0.62 * tall
          : other.u >= 1 && (astray > (hit > 0.2 ? 0.07 : 0.1) || Math.abs(turned) > 0.5);
        if (due) {
          f.u = 0;
          f.fresh = false;
          f.from.copy(f.at);
        }
      }
      if (f.u < 1) {
        const time = walking ? (1 - duty) / beat : 0.2;
        f.u = Math.min(1, f.u + dt / time);
        // Down where the body will be over it halfway through its stand.
        const left = (1 - f.u) * time;
        const ahead = walking ? Math.min((duty / beat) * 0.5, (0.42 * tall) / Math.max(speed, 0.1)) : 0;
        f.at.lerpVectors(f.from, v.addScaledVector(velocity, left + ahead), smooth(f.u));
        f.yaw += turned * (1 - Math.exp(-14 * dt));
        f.off = f.u < 1 ? lerp(0.055, 0.3, run) * Math.sin(Math.PI * Math.pow(f.u, 0.8)) : 0;
        f.tip = damp(f.tip, lerp(0.8, -0.2, f.u) * lerp(0.25, 1, run), 22, dt);
      } else {
        f.at.y = at.y;
        // Going over it, the heel comes up.
        const gone = speed > 0.2 ? ((at.x - f.at.x) * velocity.x + (at.z - f.at.z) * velocity.z) / speed / tall : 0;
        f.tip = damp(f.tip, 0.85 * smooth((gone - 0.14) / 0.34), 24, dt);
      }
    }
    this.set = true;
  }

  private go(
    h: Hold,
    k: number,
    x: number,
    y: number,
    z: number,
    fx: number,
    fy: number,
    fz: number,
    px: number,
    py: number,
    pz: number,
    ex: number,
    ey: number,
    ez: number,
  ): void {
    if (k < 0.002) return;
    h.at.lerp(v.set(x, y, z), k);
    h.fingers.lerp(v.set(fx, fy, fz), k);
    h.palm.lerp(v.set(px, py, pz), k);
    h.pole.lerp(v.set(ex, ey, ez), k);
  }

  back(): void {
    this.who.back();
  }
}
