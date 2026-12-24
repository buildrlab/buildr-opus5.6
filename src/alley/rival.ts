/** Whoever she is playing: one of the islanders, on their own bones, running, waiting and striking. Everything is in the world but the feet. */
import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Borrowed } from '../core/types';
import { Figure, Hold } from '../life/player/figure';
import { strike } from './palm';

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();

export type Mood = 'play' | 'glad' | 'sorry';

export class Rival {
  readonly at = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  yaw = 0;
  /** As for `strike` in palm.ts, with the ball in the world. */
  t = 9;
  side: 1 | -1 = -1;
  power = 0;
  readonly ball = new THREE.Vector3();
  readonly eyes = new THREE.Vector3();
  mood: Mood = 'play';
  private figure: Figure;
  private L = new Hold();
  private R = new Hold();
  private gait = 0;
  private moving = 0;
  private time = 0;
  private up = 0;
  private woe = 0;
  private lookX = 0;
  private lookY = 0;

  constructor(private who: Borrowed) {
    this.figure = new Figure(who.rig);
  }

  update(dt: number): void {
    const { who, at, yaw, velocity, L, R, t, side } = this;
    const { tall, rig } = who;
    this.time += dt;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    // The way they are going, against the way they face.
    const speed = Math.hypot(velocity.x, velocity.z);
    const go = Math.max(speed, 0.01);
    const gx = (velocity.x * c - velocity.z * s) / go;
    const gz = (velocity.x * s + velocity.z * c) / go;
    const span = lerp(0.8, 2.3, clamp(speed / 6)) * tall;
    this.gait = (this.gait + (speed * dt) / span) % 1;
    const m = (this.moving = damp(this.moving, clamp(speed / 1.1), 11, dt));
    const run = smooth((speed - 1) / 2.6) * m;
    const jog = Math.sin(this.gait * Math.PI * 2);
    const up = (this.up = damp(this.up, this.mood === 'glad' ? 1 : 0, 6, dt));
    const woe = (this.woe = damp(this.woe, this.mood === 'sorry' ? 1 : 0, 6, dt));

    v.copy(this.ball).sub(at);
    const P = strike(t, side, (v.x * c - v.z * s) / tall, v.y / tall, (v.x * s + v.z * c) / tall, this.power, 1 - m);
    const ready = P.ready * (1 - up) * (1 - woe);
    const sway = Math.sin(this.time * 3.4);
    const breath = Math.sin(this.time * 1.8) * 0.012;
    const hop = up * 0.1 * Math.max(0, Math.sin(this.time * 9));

    v.set(
      ready * 0.03 * sway,
      0.9 - P.drop - ready * (0.09 + 0.012 * Math.abs(sway)) + 0.032 * run * Math.abs(jog) - 0.03 * run + hop,
      -0.04 * ready + 0.05 * P.hit,
    );
    const lean = 0.05 + 0.15 * run * Math.max(0.2, gz) + 0.24 * ready + woe * 0.22 - up * 0.08;
    this.figure.trunk(
      v,
      e1.set(lean * 0.55 + P.pitch * 0.5, P.turn + run * 0.12 * jog, -0.1 * run * gx),
      e2.set(lean * 0.3 + P.pitch * 0.32 + breath, P.twist * 0.5 - run * 0.14 * jog, 0),
      e3.set(lean * 0.15 + P.pitch * 0.18, P.twist * 0.5 - run * 0.14 * jog, 0),
    );
    v.copy(this.eyes).sub(at);
    const a = Math.atan2(v.x, v.z) - yaw - P.twist - P.turn;
    this.lookY = damp(this.lookY, clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.2, 1.2) * (1 - woe), 11, dt);
    this.lookX = damp(this.lookX, clamp(-Math.atan2(v.y - 1.55 * tall, Math.hypot(v.x, v.z)), -0.6, 0.6) * (1 - woe) + woe * 0.55, 11, dt);
    const level = lean + P.pitch;
    rig.get('neck').quaternion.setFromEuler(e1.set((this.lookX - level) * 0.4, this.lookY * 0.45, 0));
    rig.get('head').quaternion.setFromEuler(e1.set((this.lookX - level) * 0.6, this.lookY * 0.55, 0));

    for (const S of [1, -1] as const) {
      const u = this.gait + (S > 0 ? 0 : 0.5);
      const k = u - Math.floor(u);
      const ahead = (0.2 * span) / tall;
      let [step, high, tip] = [0, 0, 0];
      // Down for four tenths of it, then through the air to the next.
      if (k < 0.4) {
        step = ahead - (k * span) / tall;
        tip = 0.8 * smooth((k - 0.22) / 0.18);
      } else {
        const f = (k - 0.4) / 0.6;
        step = lerp(-ahead, ahead, smooth(f));
        high = 0.3 * Math.sin(Math.PI * Math.pow(f, 0.8)) * lerp(0.4, 1, run);
        tip = lerp(0.8, -0.2, f) * lerp(0.4, 1, run);
      }
      const wide = lerp(0.12 + 0.1 * ready, 0.08, run) * S;
      // Standing to strike, the foot across from the hand goes out in front.
      const stand = P.hit * (1 - m);
      const out = S === side ? -0.16 : P.step;
      const x = lerp(wide, wide + step * gx, m) + stand * 0.05 * S;
      const z = lerp((S > 0 ? 0.05 : -0.05) * (1 - stand) + out * stand, step * gz, m);
      const heel = S === side ? P.hit * (1 - m) * 0.5 : 0;
      this.figure.foot(
        S,
        v.set(x, 0.095 + high * m + hop + heel * 0.07, z),
        w.set(0.14 * S, 0.1, 1),
        e1.set(tip * m * clamp(gz + 0.4) + heel + ready * 0.12, 0.14 * S, 0),
      );

      const H = S > 0 ? L : R;
      H.at.set(0.29 * S, 0.88, 0.07);
      H.fingers.set(0.05 * S, -1, 0.2);
      H.palm.set(-S, 0, 0);
      H.pole.set(0.6, -0.5, -0.8);
      const q = jog * -S;
      this.go(H, run, 0.24 * S, 1.03 + 0.12 * q, 0.12 + 0.26 * q, -0.2 * S, 0.3, 1, -S, 0, 0, 0.6, -0.5, -0.8);
      this.go(H, ready, 0.27 * S, 0.98, 0.32, 0, 0.35, 1, -S, 0, 0.2, 0.8, -0.6, -0.4);
      if (S === side) {
        const [hx, hy, hz] = P.hand;
        const over = clamp((hy - 1.35) / 0.5);
        // The palm to the wall, the fingers wherever the arm lets them lie.
        this.go(H, P.hit, hx, hy, hz, 0.7 * S * (1 - over), lerp(-0.25, 1, over), 0.25, -0.2 * S, 0, 1, 0.8, -0.4 - 0.4 * over, -0.7);
      } else this.go(H, P.off, P.other[0], P.other[1], P.other[2], 0.1 * S, 0.3, 1, 0, -1, 0, 0.9, -0.5, -0.3);
      if (up > 0.002)
        this.go(H, S < 0 ? up : up * 0.3, 0.3 * S, 1.78 + 0.05 * Math.sin(this.time * 9), 0.1, 0.1 * S, 1, 0.05, 0, 0.1, 1, 0.9, 0.1, -0.2);
      // Hands on the knees, or near enough.
      if (woe > 0.002) this.go(H, woe * (1 - m), 0.25 * S, 0.96, 0.02, -0.3 * S, -0.9, 0.3, -S, 0, 0, 1, 0, -0.6);
      this.figure.hand(S, H);
    }
    who.stand(at, yaw, dt);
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
