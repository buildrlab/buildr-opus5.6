/**
 * Two boots that stay where they come down. One in the air is carried round to where the body will want it next; one on the ground
 * keeps its place in the world, whatever the body above it does: walks on, turns, or goes up a hill.
 */
import { clamp, damp, lerp } from '../life/rig';
import { smooth as soft } from '../core/math';

/** From the ankle to the ball of the foot, which is the last of it to leave the ground. */
const BALL = 0.12;
/** How high the ankle is over the sole. */
const ANKLE = 0.095;
/** Hip to ankle with the knee all but straight. */
const LEG = 0.815;

export interface Boot {
  /** In the body's own space, before it is made taller or shorter: the ankle, how far the heel is up, and the way the toe points. */
  x: number;
  y: number;
  z: number;
  tip: number;
  turn: number;
  /** Where it stands in the world. */
  atX: number;
  atZ: number;
  atYaw: number;
  /** In the air: how far through, or -1 on the ground, and where it left from in the body's space. */
  air: number;
  fromX: number;
  fromZ: number;
  fromTurn: number;
  fromTip: number;
  /** Has had its turn in the air this stride. */
  gone: boolean;
}

const boot = (): Boot => ({
  x: 0,
  y: 0,
  z: 0,
  tip: 0,
  turn: 0,
  atX: 0,
  atZ: 0,
  atYaw: 0,
  air: -1,
  fromX: 0,
  fromZ: 0,
  fromTurn: 0,
  fromTip: 0,
  gone: false,
});
/** Rolling up on to the ball of the foot takes the ankle up and forward. */
const high = (tip: number) => (tip > 0 ? ANKLE * Math.cos(tip) + BALL * Math.sin(tip) : ANKLE);
const forward = (tip: number) => (tip > 0 ? BALL * (1 - Math.cos(tip)) + ANKLE * Math.sin(tip) : 0);
const round = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Boots {
  readonly left = boot();
  readonly right = boot();
  /** Counts strides, 0..1, from when the left boot came down. */
  gait = 0;
  /** Metres a second over the ground, as it really went, and which way. */
  speed = 0;
  /** How much of a run it is, 0..1. */
  run = 0;
  /** How high the hips may be for both legs to reach. */
  hips = 1;
  private way = 0;
  private x = NaN;
  private z = 0;
  private going = false;

  /** Boots under a body at x, z that faces `yaw` and is `tall` times the usual height. */
  step(dt: number, x: number, z: number, yaw: number, tall: number): void {
    const { left, right } = this;
    const dx = x - this.x;
    const dz = z - this.z;
    const far = Math.hypot(dx, dz);
    this.x = x;
    this.z = z;
    // Just come, or put down somewhere else.
    if (!(far < 1)) {
      this.speed = 0;
      this.going = false;
      this.gait = 0;
      for (const b of [left, right]) {
        b.air = -1;
        b.gone = false;
        b.tip = b.turn = 0;
        this.rest(b, b === left ? 1 : -1);
        this.plant(b, x, z, yaw, tall);
      }
      return;
    }
    if (dt <= 0) return;
    this.speed = damp(this.speed, far / dt, 14, dt);
    if (far > 0.002 * dt) this.way = Math.atan2(dx, dz);
    const v = this.speed / tall;
    const was = this.going;
    this.going = v > (was ? 0.3 : 0.45);
    this.run = soft((v - 2) / 1.6);
    const { run, going } = this;
    /** A stride, and how much of it a boot is on the ground. */
    const span = lerp(lerp(0.7, 1.24, clamp(v / 1.7)), lerp(1.7, 2.5, clamp((v - 2.5) / 4)), run);
    const down = lerp(0.6, 0.34, run);
    if (going && !was) {
      // Off on whichever boot is further behind.
      const c = Math.cos(this.way);
      const s = Math.sin(this.way);
      const behind = (b: Boot) => b.atX * s + b.atZ * c;
      this.gait = (behind(left) < behind(right) ? down + 0.002 : down + 0.502) % 1;
      left.gone = right.gone = false;
    }
    if (going) this.gait = (this.gait + far / tall / span) % 1;
    const heading = round(this.way - yaw);

    for (const b of [left, right]) {
      const S = b === left ? 1 : -1;
      const k = (this.gait + (S > 0 ? 0 : 0.5)) % 1;
      if (b.air < 0) this.local(b, x, z, yaw, tall);
      if (going && k < down) b.gone = false;
      if (b.air < 0) {
        const spread = Math.hypot(b.x, b.z);
        const lift = going
          ? k >= down && !b.gone
          : // Standing: a boot that has been left too far from under him, or too much askew, is brought in, one at a time.
            (Math.hypot(b.x - 0.12 * S, b.z - (S > 0 ? 0.06 : -0.08)) > 0.13 || Math.abs(round(b.turn - 0.14 * S)) > 0.45) &&
            (b === left ? right : left).air < 0;
        if (lift || spread > 0.8) {
          b.air = 0;
          b.fromX = b.x;
          b.fromZ = b.z;
          b.fromTurn = round(b.turn);
          b.fromTip = b.tip;
        } else {
          // Up on the ball of the foot before it goes.
          const up = going ? lerp(0.6, 0.9, run) * soft((k / down - 0.5) / 0.5) : 0;
          b.tip = going ? up : damp(b.tip, 0, 12, dt);
          b.y = 0;
        }
      }
      if (b.air >= 0) {
        // In step with the body, but never there in one go.
        const due = going ? (k >= down ? (k - down) / (1 - down) : 1) : b.air + dt / 0.34;
        b.air = clamp(due, b.air + dt / 0.6, b.air + dt / 0.14);
        const f = Math.min(1, b.air);
        // Where it will come down: ahead by half of what the body travels over it.
        let toX = 0.12 * S;
        let toZ = S > 0 ? 0.06 : -0.08;
        let turn = 0.14 * S;
        if (going) {
          const ahead = lerp(0.5, 0.44, run) * down * span;
          const wide = lerp(0.1, 0.07, run) * S;
          toX = Math.sin(heading) * ahead + Math.cos(heading) * wide;
          toZ = Math.cos(heading) * ahead - Math.sin(heading) * wide;
          turn = heading * 0.8 + 0.1 * S;
        }
        const e = soft(f);
        b.x = lerp(b.fromX, toX, e);
        b.z = lerp(b.fromZ, toZ, e);
        b.turn = b.fromTurn + round(turn - b.fromTurn) * e;
        b.y = lerp(going ? 0.1 : 0.07, 0.33, run) * Math.sin(Math.PI * Math.pow(f, 0.8));
        b.tip = lerp(b.fromTip, going ? -0.16 : 0, f);
        if (f >= 1) {
          b.air = -1;
          b.gone = true;
          b.y = 0;
          b.tip = 0;
          this.plant(b, x, z, yaw, tall);
        }
      }
    }
    // Hips no higher than the legs can reach, so that neither boot is dragged along after them.
    let hips = 1;
    for (const b of [left, right]) {
      const S = b === left ? 1 : -1;
      const out = Math.hypot(b.x - 0.09 * S, b.z + forward(b.tip));
      hips = Math.min(hips, b.y + high(b.tip) + Math.sqrt(Math.max(0.2, LEG * LEG - out * out)));
    }
    this.hips = hips;
  }

  private rest(b: Boot, S: 1 | -1): void {
    b.x = 0.12 * S;
    b.y = 0;
    b.z = S > 0 ? 0.06 : -0.08;
    b.turn = 0.14 * S;
  }

  private plant(b: Boot, x: number, z: number, yaw: number, tall: number): void {
    const s = Math.sin(yaw) * tall;
    const c = Math.cos(yaw) * tall;
    b.atX = x + b.x * c + b.z * s;
    b.atZ = z - b.x * s + b.z * c;
    b.atYaw = yaw + b.turn;
  }

  private local(b: Boot, x: number, z: number, yaw: number, tall: number): void {
    const s = Math.sin(yaw) / tall;
    const c = Math.cos(yaw) / tall;
    const dx = b.atX - x;
    const dz = b.atZ - z;
    b.x = dx * c - dz * s;
    b.z = dx * s + dz * c;
    b.turn = round(b.atYaw - yaw);
  }
}

/** The ankle, with the heel up and the ball of the foot where it was. */
export const heel = (b: Boot, o: { set(x: number, y: number, z: number): unknown }): void => {
  const f = forward(b.tip);
  o.set(b.x + Math.sin(b.turn) * f, b.y + high(b.tip), b.z + Math.cos(b.turn) * f);
};
