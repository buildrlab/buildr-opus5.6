/** One islander's body: a wished-for posture eased into, feet that stay where they are put, and a head that looks at things. */
import * as THREE from 'three';
import type { Afloat } from '../../core/types';
import { BREEZE } from '../breeze';
import { clamp, damp, lerp, smooth, wrapAngle } from '../rig';
import { Figure, Hold } from '../player/figure';
import { sightTo } from '../player/eyes';
import { Feeling } from '../player/mood';
import type { Folk } from '../player/folk';
import { type Gait, PLAIN } from './gait';

/** Everything in metres and radians in the body's own space, facing +Z with the left at +X, as if it were 1.7 m tall. */
export class Posture {
  hips = new THREE.Vector3(0, 0.915, 0);
  pelvis = new THREE.Vector3();
  spine = new THREE.Vector3();
  chest = new THREE.Vector3();
  /** Where each foot would like to stand: x out, z ahead, and how far it turns out. */
  footL = new THREE.Vector3(0.1, 0.12, 0.02);
  footR = new THREE.Vector3(-0.1, 0.12, -0.03);
  /** Which way the knees go: up when seated. */
  knees = new THREE.Vector3(0.12, 0, 1);
  L = new Hold();
  R = new Hold();
  /** Tilt of the head on top of where it looks. */
  nod = 0;
  tip = 0;
  /** The head turned from where it looks, as in shaking it. */
  shake = 0;

  stand(): this {
    this.hips.set(0.012, 0.921, 0);
    this.pelvis.set(0, 0, 0.01);
    this.spine.set(0.02, 0, -0.008);
    this.chest.set(0.02, 0, -0.01);
    this.footL.set(0.1, 0.16, 0.03);
    this.footR.set(-0.105, 0.2, -0.02);
    this.knees.set(0.12, 0, 1);
    this.nod = this.tip = this.shake = 0;
    for (const S of [1, -1] as const) this.rest(S);
    return this;
  }
  hand(S: 1 | -1): Hold {
    return S > 0 ? this.L : this.R;
  }
  /** An arm that hangs. */
  rest(S: 1 | -1): void {
    const h = this.hand(S);
    h.at.set(0.285 * S, 0.8, 0.045);
    h.fingers.set(-0.06 * S, -1, 0.12);
    h.palm.set(-S, -0.1, -0.15);
    h.pole.set(0.4, -0.3, -1);
    for (let i = 0; i < 4; i++) h.open[i] = 0.62 - 0.1 * i;
    h.thumb = -1;
  }
  ease(to: Posture, k: number): void {
    this.hips.lerp(to.hips, k);
    this.pelvis.lerp(to.pelvis, k);
    this.spine.lerp(to.spine, k);
    this.chest.lerp(to.chest, k);
    this.footL.copy(to.footL);
    this.footR.copy(to.footR);
    this.knees.lerp(to.knees, k);
    this.nod = lerp(this.nod, to.nod, k);
    this.tip = lerp(this.tip, to.tip, k);
    // Already eased, and too quick for this.
    this.shake = to.shake;
  }
  easeHands(to: Posture, k: number): void {
    for (const [a, b] of [
      [this.L, to.L],
      [this.R, to.R],
    ]) {
      a.at.lerp(b.at, k);
      a.fingers.lerp(b.fingers, k);
      a.palm.lerp(b.palm, k);
      a.pole.lerp(b.pole, k);
      const quick = Math.min(1, k * 1.5);
      a.thumb = lerp(a.thumbs, b.thumbs, quick);
      for (let i = 0; i < 4; i++) a.open[i] = lerp(a.open[i], b.open[i], quick);
    }
  }
}

class Foot {
  /** Under the ankle, in the world. */
  at = new THREE.Vector3();
  from = new THREE.Vector3();
  yaw = 0;
  yaw0 = 0;
  up = 0;
  pitch = 0;
  down = true;
  /** 0..1 through a step taken while standing. */
  step = 1;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const hold = new Hold();
const kept = new Hold();
const pole = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/** How high the inside of a currach is, from her own middle: `z` ahead along her and `x` to the side. */
function boards(x: number, z: number): number {
  const end = Math.max(Math.abs(z) - 1, 0);
  const side = Math.max(Math.abs(x) - 0.2, 0);
  return -0.085 + (z > 0 ? 0.12 : 0.045) * end * end + 2.6 * side * side;
}

export class Body {
  readonly at = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  readonly want = new Posture().stand();
  readonly now = new Posture().stand();
  /** Half way from what is wanted to what is: a hand sets off gently and does not start at full speed. */
  private readonly via = new Posture().stand();
  /**
   * 1 for a frame in which the hands are on the body, or in the air before it, and go with every breath and
   * every change of weight. Left at 0 they stay where they were put, as on a table.
   */
  borne = 0;
  private carried = 0;
  /** What that has added to where the hands are, to be taken off again before the next step. */
  private readonly wafted = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  readonly figure: Figure;
  /** What the eyes are on, in the world, or null to look ahead. */
  look: THREE.Vector3 | null = null;
  /** 0..1 how pleased. */
  glad = 0.4;
  /** They are the one talking. Somebody with a peak or a brim over their eyes keeps the chin up for it. */
  talks = false;
  /** There is a peak or a brim over their eyes. */
  brimmed = false;
  /** How much of their hair the wind can get at, 0..1. */
  covered = 1;
  /** Set when they are to look down at something all the same. */
  peeks = false;
  private chin = 0;
  /** Hands do what `want` says even on the move. */
  busyHands = 0;
  /** Years in the legs, 0..1: shorter steps, a roll in the hips, a bit of a stoop, and arms that swing less. */
  old = 0;
  /** Their own way of walking. */
  gait: Gait = PLAIN;
  /** How quickly postures change. */
  quick = 5;
  /** 0..1, how far the mouth is open, and how round it is. */
  mouth = 0;
  round = 0;
  /** Lips drawn wide, as for an ee. */
  wide = 0;
  /** The weight on the syllable being said. */
  stress = 0;
  /** Eyes that are on a face go from one part of it to another. */
  close = false;
  /** 0..1, how much they are laughing: it shakes them. */
  mirth = 0;
  private shaken = 0;
  /** Eyebrows: up, and drawn together. */
  brow = 0;
  frown = 0;
  /** What they feel, over whatever the rest of this says. */
  readonly feeling: Feeling;
  private browNow = 0;
  private frownNow = 0;
  /** Which leg the weight is on, eased. */
  private rest = 0;
  private L = new Foot();
  private R = new Foot();
  private phase = 0;
  private go = 0;
  private moving = false;
  /** `busyHands`, taken up and left off over a few frames. */
  private busy = 0;
  /** 0..1, how far they are into the first steps. */
  private under = 0;
  private headYaw = 0;
  private headPitch = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private turnRate = 0;
  private lastYaw = 0;
  private ground = 0;
  private lean = 0;
  /** 0..1, how far they are bent over their feet, getting up or sitting down. */
  private over = 0;
  /** Metres the hips are ahead of where they belong, to be over the feet. */
  private onto = 0;

  constructor(
    readonly folk: Folk,
    readonly scale: number,
    private floor: (x: number, z: number, y: number) => number,
    readonly seed: number,
  ) {
    this.figure = new Figure(folk.rig);
    this.phase = seed % 1;
    this.feeling = new Feeling(seed);
  }

  /** How far through a stride, 0..1: the left foot comes down at 0. */
  get step(): number {
    return this.phase;
  }
  /** How big a stool they need: a child has a lower one, or the feet would not reach. */
  get stool(): number {
    return this.scale < 0.82 ? this.scale : 1;
  }
  /** A foot lifted while standing: which, and how high, 0..1. */
  kick(S: 1 | -1, k: number): void {
    this.kicking = S;
    this.kicked = k;
  }
  private kicking: 1 | -1 = 1;
  private kicked = 0;

  place(at: THREE.Vector3, yaw: number): void {
    this.folk.root.rotation.set(0, yaw, 0);
    this.at.copy(at);
    this.at.y = this.ground = this.floor(at.x, at.z, at.y + 0.3);
    this.yaw = this.lastYaw = yaw;
    this.speed = this.go = 0;
    this.busy = this.busyHands;
    this.via.ease(this.want, 1);
    this.via.easeHands(this.want, 1);
    this.now.ease(this.want, 1);
    this.now.easeHands(this.want, 1);
    this.wafted.L.setScalar(0);
    this.wafted.R.setScalar(0);
    for (const S of [1, -1] as const) {
      const f = S > 0 ? this.L : this.R;
      this.spot(S, f.at);
      f.yaw = yaw + (S > 0 ? this.want.footL.y : -this.want.footR.y);
      f.down = true;
      f.step = 1;
      f.up = f.pitch = 0;
    }
  }

  /** Where a foot belongs just now, on the ground. */
  private spot(S: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    const w = S > 0 ? this.want.footL : this.want.footR;
    const s = Math.sin(this.yaw) * this.scale;
    const c = Math.cos(this.yaw) * this.scale;
    out.set(this.at.x + c * w.x + s * w.z, 0, this.at.z - s * w.x + c * w.z);
    out.y = this.floor(out.x, out.z, this.at.y + 0.3);
    return out;
  }

  /** What is wanted, taken up in two steps: it comes to the same in the end, and neither starts nor stops with a jerk. */
  private ease(dt: number): void {
    const { now, via, want, wafted } = this;
    now.L.at.sub(wafted.L);
    now.R.at.sub(wafted.R);
    wafted.L.setScalar(0);
    wafted.R.setScalar(0);
    const k = 1 - Math.exp(-2 * this.quick * dt);
    via.ease(want, k);
    via.easeHands(want, k);
    // Sitting down and getting up have a pace of their own, and the head has been eased already.
    via.hips.copy(want.hips);
    via.nod = want.nod;
    via.tip = want.tip;
    const one = 1 - Math.exp(-this.quick * dt);
    const { x, y, z } = now.hips;
    const { nod, tip } = now;
    now.ease(via, k);
    now.easeHands(via, k);
    now.hips.set(lerp(x, want.hips.x, one), lerp(y, want.hips.y, one), lerp(z, want.hips.z, one));
    now.nod = lerp(nod, want.nod, one);
    now.tip = lerp(tip, want.tip, one);
  }

  /** A hand on each knee to get up by, whatever the hands are wanted for once they are standing. */
  private push(): void {
    const { hips } = this.now;
    for (const S of [1, -1] as const) {
      const h = this.want.hand(S);
      h.at.set(0.15 * S, hips.y + 0.07, hips.z + 0.4);
      h.fingers.set(-0.15 * S, -0.35, 0.92);
      h.palm.set(0, -0.93, -0.36);
      h.pole.set(0.9, -0.3, -0.5);
      h.spread(0.2);
    }
  }

  private walk(dt: number, S: 1 | -1, f: Foot, run: number, stride: number, duty: number): void {
    const { gait } = this;
    const p = (this.phase + (S > 0 ? 0 : 0.5 + 0.045 * gait.limp * (1 - run) + 1)) % 1;
    // On the first steps the foot has a good way to go to where the stride would have it.
    const near = 1 - Math.exp(-lerp(14, 160, this.under) * dt);
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const wide = S * this.scale * lerp(0.085 * gait.wide, 0.055, run);
    if (p < duty) {
      if (!f.down) {
        f.down = true;
        f.from.copy(f.at);
      }
      const k = p / duty;
      // Down on the heel, flat, then up on the ball of the foot as the body goes over it.
      const off = smooth(0.55, 1, k);
      f.pitch = lerp(f.pitch, lerp(-0.32 * (1 - run), 0, smooth(0, 0.16, k)) + off * lerp(0.62, 0.85, run), near);
      f.up = 0;
      return;
    }
    if (f.down) {
      f.down = false;
      f.from.copy(f.at);
      f.yaw0 = f.yaw;
    }
    const k = (p - duty) / (1 - duty);
    // Where the body will be when it lands, and half a stance ahead of that.
    const on = stride * (1 - p) + stride * duty * lerp(0.5, 0.36, run);
    v1.set(this.at.x + s * on + c * wide, 0, this.at.z + c * on - s * wide);
    const e = smooth(0, 1, k) * 0.7 + k * 0.3;
    f.at.x = lerp(f.from.x, v1.x, e);
    f.at.z = lerp(f.from.z, v1.z, e);
    const y = this.floor(v1.x, v1.z, this.at.y + 0.4);
    f.at.y = lerp(f.from.y, y, smooth(0.1, 0.8, k));
    f.up =
      this.scale * (lerp(0.055, 0.17, run) * Math.sin(Math.PI * k) ** 1.2 + lerp(0, 0.16, run) * Math.sin(Math.PI * clamp(k * 1.5)) ** 2);
    const tip = k < 0.6 ? lerp(lerp(0.62, 0.95, run), -0.1, smooth(0, 0.6, k)) : lerp(-0.1, -0.32 * (1 - run), smooth(0.6, 1, k));
    f.pitch = lerp(f.pitch, tip, near);
    f.yaw = f.yaw0 + wrapAngle(this.yaw + S * gait.splay - f.yaw0) * k;
  }

  /** The stride begins with whichever foot is further behind just coming up, and the other flat under them. */
  private setOff(duty: number): void {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const ahead = (f: Foot) => (f.at.x - this.at.x) * s + (f.at.z - this.at.z) * c - (f.step < 1 ? 1 : 0);
    const S = ahead(this.L) < ahead(this.R) ? 1 : -1;
    this.phase = S > 0 ? duty : (duty + 0.5) % 1;
    // The one that lifts first says so by being down.
    (S > 0 ? this.L : this.R).down = true;
  }

  private settle(dt: number, S: 1 | -1, f: Foot, other: Foot): void {
    // Turning on the spot, a foot is put down where it will be wanted by the time the other has been moved.
    const facing = this.yaw;
    this.yaw += clamp(this.turnRate * 0.24, -0.6, 0.6);
    this.spot(S, v1);
    const turn = this.yaw + (S > 0 ? this.want.footL.y : -this.want.footR.y);
    this.yaw = facing;
    if (f.step >= 1) {
      const off = Math.hypot(v1.x - f.at.x, v1.z - f.at.z);
      const twist = Math.abs(wrapAngle(turn - f.yaw));
      // One that was in the air when they stopped comes down first.
      // Somebody getting up is on their feet before they move them.
      const rising = this.now.hips.y < 0.78 && this.want.hips.y > this.now.hips.y + 0.05;
      if (!rising && other.step >= 1 && (other.down || !f.down) && (off > 0.1 * this.scale || twist > 0.4 || !f.down)) {
        f.step = 0;
        f.from.copy(f.at);
        f.yaw0 = f.yaw;
      } else {
        f.up = damp(f.up, 0, 14, dt);
        f.pitch = damp(f.pitch, 0, 12, dt);
      }
      f.down = true;
      return;
    }
    f.step = Math.min(1, f.step + dt / 0.34);
    const k = smooth(0, 1, f.step);
    f.at.lerpVectors(f.from, v1, k);
    f.yaw = f.yaw0 + wrapAngle(turn - f.yaw0) * k;
    f.up = Math.max(damp(f.up, 0, 14, dt), 0.05 * this.scale * Math.sin(Math.PI * f.step));
    f.pitch = damp(f.pitch, 0.35 * Math.sin(Math.PI * f.step), 14, dt);
  }

  update(dt: number, time: number): void {
    const { folk, figure, now, want, scale } = this;
    const v = this.speed / scale;
    const moving = v > (this.moving ? 0.16 : 0.26);
    this.go = damp(this.go, moving ? 1 : 0, moving ? 7 : 6, dt);
    const run = smooth(2.3, 3.3, v);
    const { old, gait } = this;
    // The last steps before a stop are short ones, or a foot would hang in the air for as long as a second.
    const longest = (0.62 + 0.5 * Math.min(v, 2)) * gait.stride;
    const stride = scale * lerp(Math.min(longest, 0.16 + 1.15 * v), 0.9 + 0.42 * v, run) * (1 - 0.24 * old);
    const duty = lerp(0.62, 0.36, run);
    if (moving && !this.moving) this.setOff(duty);
    this.moving = moving;
    this.under = moving ? Math.min(1, this.under + dt / 0.45) : 0;
    if (moving) {
      this.phase = (this.phase + (this.speed / stride) * dt) % 1;
      this.walk(dt, 1, this.L, run, stride, duty);
      this.walk(dt, -1, this.R, run, stride, duty);
      this.L.step = this.R.step = 1;
    } else {
      this.settle(dt, 1, this.L, this.R);
      this.settle(dt, -1, this.R, this.L);
    }
    this.turnRate = damp(this.turnRate, wrapAngle(this.yaw - this.lastYaw) / Math.max(dt, 1e-4), 6, dt);
    this.lastYaw = this.yaw;

    this.busy = damp(this.busy, this.busyHands, 7, dt);
    const was = now.hips.y;
    if (want.hips.y - was > 0.07 && was < 0.82 && this.go < 0.1) this.push();
    this.ease(dt);
    // Down on to a stool, or up off it, with the weight brought over the feet on the way.
    const most = (0.55 - 0.2 * old) * dt;
    if (dt < 0.1) now.hips.y = was + clamp(now.hips.y - was, -most, most);
    const still = Math.abs(want.hips.y - now.hips.y);
    const over = still > 0.03 ? Math.sin(Math.PI * clamp((now.hips.y - 0.57) / 0.34)) : 0;
    this.over = damp(this.over, over * (1 - this.go), 9, dt);

    // The body rides on the lower of the two feet, a little between them.
    const g = this.floor(this.at.x, this.at.z, this.at.y + 0.4);
    const low = Math.min(this.L.at.y, this.R.at.y);
    this.at.y = g;
    this.ground = damp(this.ground, Math.max(Math.min(g, low + 0.12 * scale), g - 0.25), 12, dt);
    const root = folk.root;
    root.position.set(this.at.x, this.ground, this.at.z);
    root.rotation.y = this.yaw;

    const go = this.go;
    const w = this.phase * Math.PI * 2;
    const beat = w - duty * Math.PI; // 0 as the left leg is straight under the body
    const breath = Math.sin(time * 1.6 + this.seed * 9) * 0.009;
    // On the feet, the weight is on one leg at a time, and every so often it changes over.
    const upright = now.hips.y > 0.84 ? 1 - go : 0;
    const spell = Math.floor(time / (5.4 + 3 * ((this.seed * 7.7) % 1)) + this.seed * 5);
    this.rest = damp(this.rest, upright * (spell % 2 ? 1 : -1) * (0.55 + 0.45 * Math.sin(spell * 12.99 + this.seed * 40)), 1.8, dt);
    const shift = this.rest * 0.04 + Math.sin(time * 0.61 + this.seed * 5) * 0.006 * (1 - go);
    const hips = v2.copy(now.hips);
    hips.x += shift + go * Math.cos(beat) * lerp((0.022 + 0.02 * old) * gait.roll, 0.01, run);
    // Walking the hips are highest over the standing foot; running they are lowest there.
    hips.y +=
      go * (Math.cos(beat * 2) * lerp(0.012 * gait.bounce, -0.034, run) - lerp(0.004 + 0.008 * Math.max(0, gait.bounce - 1), 0.05, run));
    // On the way up they are over their feet, which are still out in front, and not leaning back from them.
    const out =
      ((this.L.at.x + this.R.at.x) / 2 - this.at.x) * Math.sin(this.yaw) +
      ((this.L.at.z + this.R.at.z) / 2 - this.at.z) * Math.cos(this.yaw);
    const above = want.hips.y > 0.84 ? smooth(0.62, 0.8, now.hips.y) * (1 - go) : 0;
    this.onto = damp(this.onto, clamp(out / scale, 0, 0.42) * 0.85 * above, 12, dt);
    hips.z += Math.max(0.17 * this.over, this.onto);
    // Down on the bad hip, and quickly off it: he throws himself over it to keep the leg straight.
    const limp = go * (1 - run) * gait.limp;
    const sore = Math.max(0, Math.cos(beat) * Math.sign(limp)) * Math.abs(limp);
    hips.y -= 0.02 * sore;
    const ahead = go * Math.sin(w - duty * Math.PI + Math.PI / 2);
    this.lean = damp(this.lean, clamp(this.turnRate * this.speed * 0.035, -0.25, 0.25), 5, dt);
    const forward = go * lerp(0.03 + 0.09 * old + gait.stoop, 0.15, run);
    const twist = go * Math.cos(w) * lerp(0.09, 0.17, run);
    this.shaken = damp(this.shaken, this.mirth, 9, dt);
    // Four and a half shakes a second, not all alike.
    const mirth = this.shaken;
    const ha = mirth * Math.sin(time * 28 + this.seed * 9) * (0.75 + 0.25 * Math.sin(time * 5.3 + this.seed));
    // Into the wind, more in a gust, and the eyes narrow against it.
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const inX = BREEZE.x * cy - BREEZE.z * sy;
    const inZ = BREEZE.x * sy + BREEZE.z * cy;
    const brace = clamp(BREEZE.force - 0.35, 0, 1) * (0.07 + 0.06 * BREEZE.gust) * (now.hips.y > 0.84 ? 1 : 0.4);
    this.windX = damp(this.windX, inX * brace, 2.5, dt);
    this.windZ = damp(this.windZ, -inZ * brace, 2.5, dt);
    this.wince = damp(this.wince, BREEZE.gust * (0.5 + 0.35 * smooth(0.3, -0.7, inZ)), 5, dt);
    figure.trunk(
      hips,
      e1.set(
        now.pelvis.x + 0.26 * this.over + forward * 0.4 + this.windZ * 0.4,
        now.pelvis.y - twist,
        now.pelvis.z * (1 - go) -
          go * Math.cos(beat) * (0.03 + 0.03 * old) * gait.roll -
          0.05 * sore * Math.sign(limp) -
          this.lean +
          this.rest * 0.03 +
          this.windX * 0.4,
      ),
      e2.set(
        now.spine.x + 0.34 * this.over + forward * 0.6 + breath + this.windZ * 0.6,
        now.spine.y + twist * 0.9,
        now.spine.z + go * Math.cos(beat) * 0.02 - 0.05 * sore * Math.sign(limp) - this.rest * 0.028 + this.windX * 0.6,
      ),
      e3.set(
        now.chest.x + breath + 0.05 * mirth + 0.016 * ha,
        now.chest.y + twist * 1.1,
        now.chest.z + go * Math.cos(beat) * 0.015 - this.rest * 0.018,
      ),
    );
    void ahead;
    figure.shrug = 0.004 + breath * 0.45 + 0.012 * mirth + 0.006 * ha + this.feeling.weight * this.feeling.now.shoulders;

    this.face(
      dt,
      time,
      hips.y,
      now.pelvis.x + now.spine.x + now.chest.x + 0.6 * this.over + forward + this.windZ,
      now.pelvis.y + now.spine.y + now.chest.y,
    );

    this.carried = damp(this.carried, this.borne * (1 - go), 5, dt);
    this.borne = 0;
    for (const S of [1, -1] as const) {
      const f = S > 0 ? this.L : this.R;
      // From the world into the body's space.
      const dx = (f.at.x - root.position.x) / scale;
      const dz = (f.at.z - root.position.z) / scale;
      const s = Math.sin(this.yaw);
      const c = Math.cos(this.yaw);
      const fy = wrapAngle(f.yaw - this.yaw);
      // The heel comes up about the ball of the foot, which is where the weight is.
      const a = f.pitch;
      const heel = a > 0 ? Math.sin(a) * 0.135 : 0;
      const slide = a > 0 ? (1 - Math.cos(a)) * 0.135 : 0;
      const ank = v1.set(
        dx * c - dz * s,
        (f.at.y - root.position.y + f.up) / scale + 0.095 + heel + (a < 0 ? -a * 0.03 : 0),
        dx * s + dz * c,
      );
      ank.x += Math.sin(fy) * slide;
      ank.z += Math.cos(fy) * slide;
      if (this.kicked > 0 && this.kicking === S && this.go < 0.5) {
        ank.y += 0.3 * this.kicked;
        ank.z += 0.13 * this.kicked;
        ank.x *= 1 - 0.3 * this.kicked;
      }
      pole.set(now.knees.x * S + Math.sin(fy) * 0.6, now.knees.y, now.knees.z);
      figure.foot(S, ank, pole, e2.set(a, fy, 0, 'YXZ'));
      folk.rig.get(S > 0 ? 'toeL' : 'toeR').rotation.x = a > 0 && f.up < 0.01 ? -a * 0.85 : 0;

      const h = now.hand(S);
      const free = go * (1 - this.busy);
      const beatS = -Math.cos(w - (S > 0 ? 0 : Math.PI));
      const swing = beatS * lerp((1 - 0.4 * old) * gait.swing, 1 - 0.4 * old, run);
      const bend = Math.max(run, gait.bend);
      // An arm goes with the other leg: from the shoulder at a walk, bent at the elbow at a run.
      hold.at.set(
        S * lerp(0.275, 0.2 + 0.04 * swing, bend),
        lerp(0.8 + 0.035 * swing * swing, 1.06 + 0.1 * swing, bend),
        lerp(0.05 + 0.19 * swing, 0.2 + 0.2 * swing, bend),
      );
      hold.fingers.set(-0.1 * S, lerp(-1, 0.15 + 0.4 * swing, bend), lerp(0.18 + 0.3 * swing, 0.9, bend));
      hold.palm.set(-S, lerp(-0.1, 0, run), -0.1);
      hold.pole.set(0.45, -0.5, -1);
      // Hands that are kept somewhere come away from there to run.
      const holds = gait.keeps?.(S, kept, beatS) ?? false;
      if (holds) {
        const k = 1 - run;
        hold.at.lerp(kept.at, k);
        hold.fingers.lerp(kept.fingers, k);
        hold.palm.lerp(kept.palm, k);
        hold.pole.lerp(kept.pole, k);
      }
      hold.at.lerp(h.at, 1 - free);
      hold.fingers.lerp(h.fingers, 1 - free);
      hold.palm.lerp(h.palm, 1 - free);
      hold.pole.lerp(h.pole, 1 - free);
      for (let i = 0; i < 4; i++)
        hold.open[i] = lerp(h.open[i], holds ? lerp(kept.open[i], 0.12, run) : lerp(0.55 - 0.1 * i, 0.12, bend), free);
      hold.thumb = lerp(h.thumbs, holds ? lerp(kept.thumbs, 0.15, run) : lerp(0.6, 0.15, bend), free);
      if (this.carried > 0.001) {
        const high = clamp((hold.at.y - 0.85) / 0.3);
        const drift = Math.sin(time * 0.83 + S * 1.3 + this.seed * 17) * 0.6 + Math.sin(time * 0.47 + S * 2.9 + this.seed * 5) * 0.4;
        const { carried } = this;
        const waft = S > 0 ? this.wafted.L : this.wafted.R;
        waft.set(carried * shift, carried * (breath * 0.9 * high + 0.0035 * drift), carried * breath * 0.7 * high);
        hold.at.add(waft);
        // Whatever is in the hand goes by this.
        h.at.add(waft);
      }
      figure.hand(S, hold);
    }
    e2.order = 'XYZ';
  }

  /** Neck, eyes and mouth, on a back that is already bent and turned by so much. */
  private face(dt: number, time: number, hips: number, bent: number, twist: number): void {
    const F = this.feeling;
    F.step(dt, this.stress);
    this.folk.gaze.haste = F.haste;
    const held = this.close ? 1 : 0.4;
    // How far the eyes have been taken off whoever it is, and the head after them.
    const left = F.left * held;
    const below = F.below * held;
    // Head: towards what it looks at, as far as a neck will go.
    const { folk, now, scale } = this;
    const root = folk.root;
    let yaw = 0;
    let pitch = 0;
    if (this.look) {
      v1.copy(this.look).sub(root.position);
      const flat = Math.hypot(v1.x, v1.z);
      yaw = clamp(wrapAngle(Math.atan2(v1.x, v1.z) - this.yaw - twist), -1.35, 1.35);
      pitch = clamp(-Math.atan2(v1.y - (hips + 0.66) * scale, Math.max(flat, 0.3)), -0.7, 0.9);
    } else pitch = 0.04;
    // The eyes are there at once; the head gathers itself, and comes after them.
    this.aimYaw = damp(this.aimYaw, yaw * 0.88 + 0.55 * F.turn * Math.sign(F.left) * held, 12, dt);
    this.aimPitch = damp(this.aimPitch, pitch + 0.4 * F.turn * Math.max(0, below) + F.weight * F.now.bow, 12, dt);
    this.headYaw = damp(this.headYaw, this.aimYaw, 12, dt);
    this.headPitch = damp(this.headPitch, this.aimPitch, 12, dt);
    const { head } = F;
    this.chin = damp(this.chin, this.brimmed && this.talks && !this.peeks && !F.acting ? 1 : 0, 6, dt);
    const nods = this.headPitch + now.nod;
    const px = lerp(nods, Math.min(nods, 0.35 * nods - 0.07), this.chin) - bent - 0.13 * this.shaken + head.below;
    const tilt = now.tip + this.headYaw * 0.08 + head.tip;
    const py = clamp(this.headYaw + head.left, -1.35, 1.35);
    const rig = folk.rig;
    rig.get('neck').quaternion.setFromEuler(e1.set(px * 0.42, py * 0.42 + now.shake * 0.3, tilt * 0.4, 'YXZ'));
    rig.get('head').quaternion.setFromEuler(e1.set(px * 0.58, py * 0.58 + now.shake * 0.7, tilt * 0.6, 'YXZ'));
    e1.order = 'XYZ';
    // One eye, the other, the mouth: a little leap every second or so.
    const dart = Math.floor(time * 1.35 + this.seed * 11 + 0.4 * Math.sin(time * 0.9));
    const spot =
      this.close && Math.abs(left) + Math.abs(below) < 0.05
        ? Math.floor(Math.abs(Math.sin(dart * 12.9898 + this.seed * 31) * 43758.5453) % 4)
        : -1;
    let ey = yaw - this.headYaw - now.shake;
    let ex = (pitch - this.headPitch) * 0.6;
    if (this.close && this.look) {
      // Near enough to be seen to miss: from where the eyes are to the very eyes they look into.
      sightTo(rig.get('head'), this.look, v1);
      ey = v1.x + (spot === 0 ? 0.032 : spot === 1 ? -0.032 : 0) / Math.max(v1.z, 0.5);
      ex = v1.y + (spot === 2 ? 0.055 : 0) / Math.max(v1.z, 0.5);
    }
    const glad = F.smile(this.glad);
    folk.gaze.lid = F.weight * F.now.lid;
    folk.gaze.held = F.shut;
    folk.gaze.narrow = Math.max(F.weight * F.now.squint, 0.8 * this.shaken, this.wince);
    folk.gaze.update(
      dt,
      // Nobody blinks as often as the next.
      time * (0.85 + 0.35 * ((this.seed * 3.7) % 1)) + this.seed * 7.3,
      ey + left,
      clamp(ex + below, -0.36, 0.42),
      glad,
      this.browNow * 0.6,
    );
    folk.hair.time.value = time + this.seed * 3;
    BREEZE.comb(folk.hair.pull.value, rig.get('head').getWorldQuaternion(q1), this.covered, this.seed * 9, dt);
    const lips = folk.mouth.morphTargetInfluences!;
    const open = Math.max(this.mouth, F.weight * F.now.open);
    // Out loud, it opens and all but shuts with every breath of it.
    const laugh = this.shaken * (0.82 + 0.18 * Math.sin(time * 28 + this.seed * 9));
    lips[0] = clamp(0.75 * glad ** 1.7 * (1 - 0.7 * open) + 0.4 * this.wide) * (1 - 0.8 * laugh);
    lips[1] = open * (1 - this.round) * (1 - 0.7 * laugh);
    lips[2] = open * this.round * (1 - laugh);
    lips[3] = laugh;
    F.wear(folk.feel, Math.max(open, laugh));
    this.browNow = damp(this.browNow, this.brow, 11, dt);
    this.frownNow = damp(this.frownNow, this.frown, 8, dt);
    const brows = folk.brows.morphTargetInfluences!;
    // They go up a little with the eyes, too.
    brows[0] = clamp(this.browNow + F.lift + clamp(-this.headPitch * 0.5, 0, 0.25), 0, 1);
    brows[1] = Math.max(this.frownNow, F.knit);
  }

  private readonly bow = new THREE.Vector3();
  /** Sitting on something that moves, `seat` in its space, facing its bow. The posture is measured from the seat. */
  ride(dt: number, time: number, on: THREE.Object3D, seat: THREE.Vector3): void {
    const { folk, figure, now, scale } = this;
    this.ease(dt);
    const root = folk.root;
    root.position.copy(seat).applyMatrix4(on.matrixWorld);
    on.getWorldQuaternion(root.quaternion);
    this.at.copy(root.position);
    this.bow.set(0, 0, 1).applyQuaternion(root.quaternion);
    this.yaw = this.lastYaw = Math.atan2(this.bow.x, this.bow.z);
    this.speed = this.go = 0;
    const breath = Math.sin(time * 1.9 + this.seed * 9) * 0.012;
    figure.trunk(
      now.hips,
      e1.set(now.pelvis.x, now.pelvis.y, now.pelvis.z),
      e2.set(now.spine.x + breath, now.spine.y, now.spine.z),
      e3.set(now.chest.x + breath, now.chest.y, now.chest.z),
    );
    figure.shrug = 0.012 + this.feeling.weight * this.feeling.now.shoulders;
    this.face(dt, time, now.hips.y, now.pelvis.x + now.spine.x + now.chest.x, 0);
    for (const S of [1, -1] as const) {
      const f = S > 0 ? now.footL : now.footR;
      // On the boards, which come up towards the bow and the sides, and not out through them.
      const x = THREE.MathUtils.clamp(seat.x + f.x * scale, -0.27, 0.27);
      v1.set((x - seat.x) / scale, (boards(x, seat.z + f.z * scale) - seat.y) / scale + 0.095, f.z);
      figure.foot(S, v1, pole.set(now.knees.x * S, now.knees.y, now.knees.z), e2.set(0, S * f.y, 0, 'YXZ'));
      folk.rig.get(S > 0 ? 'toeL' : 'toeR').rotation.x = 0;
      figure.hand(S, now.hand(S));
    }
    e2.order = 'XYZ';
  }

  /** How far over they are leaning against the wind, to the side and forward, and how narrow it makes their eyes. */
  private windX = 0;
  private windZ = 0;
  private wince = 0;
  private lay = 0;
  private strokes = 0;
  private was = 0;
  /** How the boat race went for them, 1 won and -1 lost, 0 while it is on; how long ago; and how out of breath it has left them. */
  result = 0;
  private since = 0;
  private puff = 0;
  /** Sitting in a boat with an oar in each hand, back to the way it is going. */
  row(dt: number, time: number, boat: Afloat): void {
    const { folk, figure, now, scale } = this;
    const k = 1 / scale;
    const root = folk.root;
    root.position.copy(boat.position);
    root.quaternion.copy(boat.quaternion).multiply(q1.setFromAxisAngle(UP, Math.PI));
    this.at.copy(boat.position);
    this.yaw = this.lastYaw = boat.yaw + Math.PI;
    if (boat.phase < this.was - 0.4) this.strokes++;
    this.was = boat.phase;
    const hips = v2.set(-boat.seat.x * k, boat.seat.y * k + 0.135, -boat.seat.z * k);
    // Straight arms at the catch, drawn in to the ribs at the finish, away again first on the return.
    const pull = boat.phase < 0.45 ? boat.phase / 0.45 : 0;
    const back = boat.phase < 0.45 ? 0 : (boat.phase - 0.45) / 0.55;
    const draw = boat.phase < 0.45 ? smooth(0.45, 1, pull) : 1 - smooth(0, 0.4, back);
    const arm = lerp(0.45, lerp(0.45, 0.24, draw), 0.35 + 0.65 * clamp(boat.effort * 2));
    const oar = (-(boat.handL.z + boat.handR.z) / 2) * k;
    const high = ((boat.handL.y + boat.handR.y) / 2) * k - (hips.y + 0.4);
    const far = oar - 0.05 - Math.sqrt(Math.max(0.01, arm * arm - high * high)) - hips.z;
    const working = clamp(boat.effort * 1.6);
    this.puff = clamp(this.puff + (boat.effort > 0.15 ? 0.03 : -0.06) * dt, 0, 1);
    this.since = this.result ? this.since + dt : 0;
    // Once the oars are still: an arm in the air, or slumped over the handles until the breath comes back.
    const rested = this.result ? 1 - working : 0;
    const proud = this.result > 0 ? rested * smooth(0.2, 0.6, this.since) * (1 - smooth(3.4, 4.2, this.since)) : 0;
    const spent = this.result < 0 ? rested * smooth(0.2, 1, this.since) * (1 - smooth(3.2, 4.6, this.since)) : 0;
    const heave = Math.sin(time * lerp(2, 6, this.puff) + this.seed * 9) * lerp(0.008, 0.045, this.puff) * (1 - working);
    this.lay = damp(this.lay, clamp(Math.asin(clamp(far / 0.44, -0.6, 0.8)), -0.45, 0.75) + 0.3 * spent, spent ? 5 : 16, dt);
    // Every few strokes a look over the shoulder for the way ahead.
    const over = (this.strokes + Math.floor(this.seed * 8)) % 5 === 2 && boat.effort > 0.1;
    const round = over ? smooth(0.42, 0.55, boat.phase) * (1 - smooth(0.88, 1, boat.phase)) : 0;
    const side = this.strokes % 2 ? 1 : -1;
    const twist = round * side * 0.35;
    figure.trunk(
      hips,
      e1.set(this.lay * 0.62, 0, 0),
      e2.set(this.lay * 0.22 + 0.04 + heave, twist * 0.5, 0),
      e3.set(this.lay * 0.16 + 0.03, twist * 0.5, 0),
    );
    // Eyes stay on the horizon as the back goes over.
    now.nod = 0.1 * smooth(0.45, 0.6, boat.phase) * (1 - smooth(0.7, 0.95, boat.phase)) + this.lay * (this.lay > 0 ? 0.45 : 0.1);
    now.tip = 0;
    now.nod += 0.35 * spent;
    // Teeth set through the pull, a breath on the way back.
    const drive = working * smooth(0, 0.12, boat.phase) * (1 - smooth(0.34, 0.5, boat.phase));
    const gasp =
      this.puff * (working > 0.3 ? smooth(0.5, 0.62, boat.phase) * (1 - smooth(0.8, 0.98, boat.phase)) : clamp(0.5 + 12 * heave));
    this.glad = clamp(0.35 * (1 - drive) + proud - 0.3 * spent);
    this.frown = clamp(0.75 * drive + 0.5 * spent);
    this.brow = 0.6 * proud + 0.3 * spent;
    this.mouth = damp(this.mouth, clamp(Math.max(0.6 * gasp, 0.8 * proud * (1 - smooth(1.4, 2, this.since)))), 14, dt);
    if (spent > 0.3) this.look = null;
    if (round > 0.01) {
      this.look = null;
      this.headYaw = damp(this.headYaw, round * side * 1.2, 12, dt);
    }
    this.face(dt, time, hips.y, this.lay + 0.07, twist);
    for (const S of [1, -1] as const) {
      v1.set(-boat.feet.x * k + 0.1 * S, boat.feet.y * k + 0.1, -boat.feet.z * k - 0.05);
      pole.set(0.3 * S, 1, 0.5);
      figure.foot(S, v1, pole, e2.set(-0.42, 0.12 * S, 0, 'YXZ'));
      folk.rig.get(S > 0 ? 'toeL' : 'toeR').rotation.x = 0;
      const g = S > 0 ? boat.handL : boat.handR;
      hold.at.set(-g.x * k, g.y * k, -g.z * k);
      hold.fingers.set(-0.12 * S, -0.36, 0.93);
      hold.palm.set(0, -0.93, -0.36);
      hold.pole.set(0.6, -0.6, -0.7);
      hold.spread(0);
      if (S < 0 && proud > 0.002) {
        hold.at.lerp(v1.set(-0.3, hips.y + 0.86 + 0.035 * Math.sin(this.since * 11), 0.12), proud);
        hold.fingers.lerp(v1.set(0, 1, 0.1), proud);
        hold.palm.lerp(v1.set(1, 0, 0.2), proud);
        hold.pole.lerp(v1.set(0.9, -0.2, -0.2), proud);
      }
      figure.hand(S, hold);
    }
    e2.order = 'XYZ';
  }
}
