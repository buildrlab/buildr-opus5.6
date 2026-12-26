/**
 * Poses a body on the keeper's bones from a few plain wishes: where the hips are, how the
 * back bends, where the ankles go and what the hands hold. All in the body's own space,
 * facing +Z with the left at +X.
 */
import * as THREE from 'three';
import { drape } from './drape';
import { easyThumb, setFingers } from './hand';
import { damp, aim, reach, smooth, swingTo, type Rig } from '../rig';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const v6 = new THREE.Vector3();
const v7 = new THREE.Vector3();
const side = new THREE.Vector3();
const m1 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const qHand = new THREE.Quaternion();

/** Middle of a closed grip, from the wrist, in the hand's resting space. */
const GRIP = [new THREE.Vector3(-0.004, -0.05, 0.02), new THREE.Vector3(0.004, -0.05, 0.02)];

/** Where thumb and fingertips meet in a hand that pinches, from the middle of a closed grip: towards the palm, and along the fingers. */
export const PINCH = { palm: 0.024, along: 0.036 } as const;

/** Where a hand holds, which way its fingers run and which way its palm looks. */
export class Hold {
  at = new THREE.Vector3();
  fingers = new THREE.Vector3(0, -1, 0);
  palm = new THREE.Vector3(-1, 0, 0);
  /** Which way the elbow hangs. */
  pole = new THREE.Vector3(0.6, -0.8, -0.4);
  /** Each finger from the first to the little one: 0 closed round something, 1 straight. */
  open = [0, 0, 0, 0];
  copy(h: Hold): this {
    this.at.copy(h.at);
    this.fingers.copy(h.fingers);
    this.palm.copy(h.palm);
    this.pole.copy(h.pole);
    for (let i = 0; i < 4; i++) this.open[i] = h.open[i];
    this.thumb = h.thumb;
    return this;
  }
  /** The thumb: 0 closed over the first finger, 1 out beside it. Below 0 it goes with the fingers. */
  thumb = -1;
  /** Where the thumb will be. */
  get thumbs(): number {
    return this.thumb < 0 ? easyThumb(this.open) : this.thumb;
  }
  /** All the fingers alike, or the first by itself. */
  spread(k: number, first = k, thumb = -1): this {
    const o = this.open;
    this.thumb = thumb;
    o[0] = first;
    o[1] = o[2] = o[3] = k;
    return this;
  }
  /** Thumb against the ends of the fingers, as for paper: it goes PINCH.palm from the middle of the grip. */
  pinch(): this {
    return this.spread(0.5, 0.5, 0);
  }
}

const gf = new THREE.Vector3();
const gp = new THREE.Vector3();
const gx = new THREE.Vector3();
/** Where the wrist must be, and how the hand is turned, for it to hold as `h` says. */
export function grip(S: 1 | -1, h: Hold, wrist: THREE.Vector3, turn: THREE.Quaternion) {
  gf.copy(h.fingers).normalize();
  gp.copy(h.palm).addScaledVector(gf, -h.palm.dot(gf)).normalize();
  gx.copy(gp).multiplyScalar(-S);
  gf.negate();
  turn.setFromRotationMatrix(m1.makeBasis(gx, gf, gp.crossVectors(gx, gf)));
  wrist
    .copy(GRIP[S > 0 ? 0 : 1])
    .applyQuaternion(turn)
    .negate()
    .add(h.at);
}

/** What a lent face is showing. Whoever borrows the body sets it, and `stand` puts it on. */
export class Mien {
  /** 0..1 each: smiling, mouth open, eyebrows up, eyebrows drawn together. */
  glad = 0.4;
  open = 0;
  brow = 0;
  frown = 0;
  /** How far the eyes are from where the head points, to the left and down. */
  left = 0;
  down = 0;
}
/** The face that goes with this body, if it has one that moves. */
export const mienOf = (rig: Rig): Mien | undefined => rig.get('head').userData.mien as Mien | undefined;

const tilt = new THREE.Euler();

export class Figure {
  private qHips = new THREE.Quaternion();
  private qChest = new THREE.Quaternion();
  private hips = new THREE.Vector3();
  private chest = new THREE.Vector3();
  /** How far the shoulders are drawn up, in metres. */
  shrug = 0;
  constructor(readonly rig: Rig) {}

  /** Where the last `trunk` left the chest. */
  frame(out: THREE.Matrix4): THREE.Matrix4 {
    return out.makeRotationFromQuaternion(this.qChest).setPosition(this.chest);
  }

  /** Hips and back. Each bend is on top of the one below. */
  trunk(hips: THREE.Vector3, turn: THREE.Euler, spine: THREE.Euler, chest: THREE.Euler) {
    const { rig, qHips, qChest } = this;
    this.hips.copy(hips);
    qHips.setFromEuler(turn);
    const H = rig.get('hips');
    H.position.copy(hips);
    H.quaternion.copy(qHips);
    q1.setFromEuler(spine);
    rig.get('spine').quaternion.copy(q1);
    q2.copy(qHips).multiply(q1);
    q1.setFromEuler(chest);
    rig.get('chest').quaternion.copy(q1);
    qChest.copy(q2).multiply(q1);
    const r = (k: string) => rig.rest[rig.id(k)];
    this.chest.copy(r('spine')).sub(rig.rest[0]).applyQuaternion(qHips).add(hips);
    this.chest.add(v1.copy(r('chest')).sub(r('spine')).applyQuaternion(q2));
  }

  /** `S` is 1 for the left. The knee points towards `pole`; `foot` turns the sole from level. */
  foot(S: 1 | -1, ankle: THREE.Vector3, pole: THREE.Vector3, foot: THREE.Euler) {
    this.leg(S, ankle, pole);
    this.sole(S, q1.setFromEuler(foot));
  }

  /** Leaves the way the shin lies in `q2`, for `sole`. */
  private leg(S: 1 | -1, ankle: THREE.Vector3, pole: THREE.Vector3): void {
    const { rig, qHips } = this;
    const n = S > 0 ? 'L' : 'R';
    const r = (k: string) => rig.rest[rig.id(k + n)];
    v2.copy(r('thigh')).sub(rig.rest[0]).applyQuaternion(qHips).add(this.hips);
    v3.copy(ankle);
    reach(v5, v2, v3, r('knee').distanceTo(r('thigh')), r('ankle').distanceTo(r('knee')), pole);
    side
      .set(1, 0, 0)
      .addScaledVector(pole, -pole.x / pole.lengthSq())
      .normalize();
    this.limb('thigh', 'knee', 'ankle', n, v2, v5, v3, qHips);
  }

  private sole(S: 1 | -1, turn: THREE.Quaternion): void {
    const n = S > 0 ? 'L' : 'R';
    this.rig
      .get('ankle' + n)
      .quaternion.copy(q3.copy(q2).invert())
      .multiply(turn);
    drape(this.rig, n, this.qHips);
  }

  /**
   * After a pose that was made for level ground: both feet go up and down with the hill, soles along it, and the hips come down
   * as far as the lower one needs. `ground` is how high it lies under a place, all in the figure's own space. `sure`: a boot that is
   * down has to be reached at once, whatever that does to the hips.
   */
  settle(ground: (x: number, z: number) => number, dt: number, sure = false): void {
    const { rig, qHips, hips } = this;
    const H = rig.get('hips');
    qHips.copy(H.quaternion);
    hips.copy(H.position);
    let low = 0;
    let need = 0;
    for (const S of [1, -1] as const) {
      const leg = S > 0 ? this.legL : this.legR;
      this.stands(S, leg);
      const { ankle } = leg;
      leg.lift = ground(ankle.x, ankle.z);
      // One in the air need not go down into the dip it is passing.
      leg.near = smooth(0.34, 0.12, ankle.y);
      low = Math.min(low, leg.lift * leg.near);
      if (sure && leg.near > 0) {
        const out = Math.hypot(ankle.x - 0.09 * S, ankle.z);
        const top = ankle.y + leg.lift + 0.045 + Math.sqrt(Math.max(0.2, 0.612 - out * out));
        need = Math.min(need, (top - hips.y) * leg.near);
      }
    }
    // Not with every step, or the head would nod its way down a hill.
    if (sure) this.sunk = damp(this.sunk, Math.max(-0.3, need), need < this.sunk ? 45 : 9, dt);
    else this.sunk = damp(this.sunk, Math.max(-0.2, low * 0.8), 5, dt);
    hips.y += this.sunk;
    H.position.y = hips.y;
    for (const S of [1, -1] as const) {
      const { ankle, pole, sole, lift, near } = S > 0 ? this.legL : this.legR;
      const e = 0.09;
      const along = Math.atan((ground(ankle.x, ankle.z + e) - ground(ankle.x, ankle.z - e)) / (2 * e));
      const across = Math.atan((ground(ankle.x + e, ankle.z) - ground(ankle.x - e, ankle.z)) / (2 * e));
      ankle.y += lift;
      this.leg(S, ankle, pole);
      q1.setFromEuler(tilt.set(-along * near, 0, across * near)).multiply(sole);
      this.sole(S, q1);
    }
  }
  private sunk = 0;
  private legL = { ankle: new THREE.Vector3(), pole: new THREE.Vector3(), sole: new THREE.Quaternion(), lift: 0, near: 0 };
  private legR = { ankle: new THREE.Vector3(), pole: new THREE.Vector3(), sole: new THREE.Quaternion(), lift: 0, near: 0 };

  /** Where the pose has that ankle, which way its knee points and how the sole is turned. */
  private stands(S: 1 | -1, out: { ankle: THREE.Vector3; pole: THREE.Vector3; sole: THREE.Quaternion }): void {
    const { rig } = this;
    const n = S > 0 ? 'L' : 'R';
    const r = (k: string) => rig.rest[rig.id(k + n)];
    q2.copy(this.qHips);
    out.ankle.copy(r('thigh')).sub(rig.rest[0]).applyQuaternion(q2).add(this.hips);
    v2.copy(out.ankle);
    q2.multiply(rig.get('thigh' + n).quaternion);
    out.ankle.add(v1.copy(r('knee')).sub(r('thigh')).applyQuaternion(q2));
    v3.copy(out.ankle);
    q2.multiply(rig.get('knee' + n).quaternion);
    out.ankle.add(v1.copy(r('ankle')).sub(r('knee')).applyQuaternion(q2));
    out.sole.copy(q2).multiply(rig.get('ankle' + n).quaternion);
    // From the middle of the straight line between hip and ankle out to the knee; ahead, when the leg is straight.
    out.pole.copy(v3).addScaledVector(v2, -0.5).addScaledVector(out.ankle, -0.5);
    out.pole.normalize().multiplyScalar(0.7);
    out.pole.z += 0.3;
  }

  hand(S: 1 | -1, h: Hold) {
    const { rig, qChest } = this;
    const n = S > 0 ? 'L' : 'R';
    const r = (k: string) => rig.rest[rig.id(k + n)];
    v2.copy(r('arm')).sub(rig.rest[rig.id('chest')]);
    v2.y += this.shrug;
    // Reaching across, the whole shoulder comes round with the arm, or it would be left standing in a corner.
    const across = smooth(0.2, -0.1, h.at.x * S);
    v2.x -= S * 0.022 * across;
    v2.y -= 0.014 * across;
    v2.z += 0.02 * across;
    rig.get('arm' + n).position.copy(v2);
    v2.applyQuaternion(qChest).add(this.chest);
    grip(S, h, v3, qHand);
    v5.copy(h.pole);
    v5.x *= S;
    reach(v4, v2, v3, r('elbow').distanceTo(r('arm')), r('hand').distanceTo(r('elbow')), v5);
    this.limb('arm', 'elbow', 'hand', n, v2, v4, v3, qChest);
    rig
      .get('hand' + n)
      .quaternion.copy(q3.copy(q2).invert())
      .multiply(qHand);
    const fingers = (rig.get('hand' + n).userData.fingers as THREE.Mesh | undefined)?.morphTargetInfluences;
    if (fingers) setFingers(fingers, h.open, h.thumbs);
  }

  /** Points two bones from a to b to c. Leaves the lower bone's turn in q2. */
  private limb(
    up: string,
    mid: string,
    end: string,
    n: string,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    parent: THREE.Quaternion,
  ) {
    const { rig } = this;
    const r = (k: string) => rig.rest[rig.id(k + n)];
    v6.copy(r(mid)).sub(r(up)).normalize();
    const arm = up === 'arm';
    if (arm) swingTo(q1, v6, v7.subVectors(b, a), parent);
    else aim(q1, v6, v7.subVectors(b, a), side);
    rig
      .get(up + n)
      .quaternion.copy(q3.copy(parent).invert())
      .multiply(q1);
    v6.copy(r(end)).sub(r(mid)).normalize();
    if (arm) swingTo(q2, v6, v7.subVectors(c, b), q1);
    else aim(q2, v6, v7.subVectors(c, b), side);
    rig
      .get(mid + n)
      .quaternion.copy(q3.copy(q1).invert())
      .multiply(q2);
  }
}
