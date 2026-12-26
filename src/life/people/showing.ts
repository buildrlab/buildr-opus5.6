/** Something taken out while it is being talked about: held where it can be seen, looked at, and put away again. */
import * as THREE from 'three';
import type { AnyId } from '../../story/people';
import type { Exhibit } from '../../core/types';
import { lerp, smooth } from '../rig';
import { PINCH, type Hold } from '../player/figure';
import type { Islander } from './index';
import type { Prop } from './papers';

/** Into a pocket or out of one, in seconds. */
const REACH = 0.34;
/** Whose left hand it is. The sergeant writes with the other. */
const LEFT = new Set<AnyId>(['sergeant']);
/** What anybody has in their hands otherwise, which goes out of sight for as long as this lasts. */
const BUSY = ['needle', 'hank', 'letter', 'brush', 'ball', 'pot', 'cup', 'book', 'stub'];

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const m4 = new THREE.Matrix4();

export class Showing {
  t = 0;
  /** Seconds since it was to be put away, or -1. */
  private going = -1;
  private hidden: THREE.Object3D[] = [];

  constructor(
    readonly what: Exhibit,
    private props: Prop[],
    private p: Islander<AnyId>,
  ) {
    const { root } = p.body!.folk;
    for (const { object } of props) {
      object.scale.setScalar(1 / p.body!.scale);
      object.visible = false;
      root.add(object);
    }
  }
  /** Nobody drops what they are showing: it goes back where it came from. */
  end(): void {
    if (this.going < 0) this.going = 0;
  }
  /** It is wanted again before it was put away. */
  again(): void {
    if (this.going >= 0) this.t = this.going < REACH ? REACH : 0;
    this.going = -1;
  }
  /** At once, for when they are somewhere else, or something else is wanted in their hands. */
  drop(): void {
    this.p.body!.peeks = false;
    for (const { object } of this.props) object.removeFromParent();
    for (const o of this.hidden) o.visible = true;
    this.hidden = [];
  }
  private side(prop: Prop): 1 | -1 {
    const S = LEFT.has(this.p.id) ? 1 : -1;
    return prop.other ? (-S as 1 | -1) : S;
  }

  /** Over whatever else the hands were at. False when it has been put away. */
  pose(dt: number, now: number): boolean {
    this.t += dt;
    if (this.going >= 0) this.going += dt;
    const { t, p, going } = this;
    const b = p.body!;
    if (going > REACH + 0.1) {
      b.peeks = false;
      return false;
    }
    const W = b.want;
    const y = W.hips.y < 0.7 ? W.hips.y - 0.915 : 0;
    const pocket = t < REACH || going >= 0;
    // A sheet of paper is no smaller for a boy.
    const k = 1 / b.scale;
    b.busyHands = 1;
    b.quick = pocket ? 11 : 8;
    // It is never held quite still, and it goes out a little further on the words that matter.
    const sway = 0.006 * Math.sin(now * 1.3 + p.n) + 0.004 * Math.sin(now * 2.9);
    const on = 0.018 * p.words.stress;
    for (const prop of this.props) {
      const S = this.side(prop);
      if (prop.grip === 'both') {
        for (const H of [1, -1] as const) {
          const h = W.hand(H);
          if (pocket) stow(h, H, y);
          else corner(h, H, (prop.wide / 2) * k - 0.012, 1.285 + y - prop.high * (k - 0.5) + sway, 0.335 + on);
        }
        continue;
      }
      const h = W.hand(S);
      if (pocket) stow(h, S, y);
      else if (prop.grip === 'corner') {
        const apart = this.props.length > 1 ? 0.055 : -0.02;
        corner(h, S, (prop.wide / 2) * k + apart, 1.27 + y - prop.high * (k - 0.5) + sway, 0.33 + on);
      } else if (prop.grip === 'hung') {
        h.at.set(0.16 * S, 1.56 + y + sway, 0.37 + on);
        h.fingers.set(0, -0.35, 0.93);
        h.palm.set(0, -0.93, -0.35);
        h.pole.set(0.7, -0.8, -0.3);
        h.spread(0);
      } else if (prop.grip === 'fist') {
        h.at.set(0.12 * S, 1.2 + y + sway, 0.36 + on);
        h.fingers.set(0, 0.85, 0.5);
        h.palm.set(0, -0.5, 0.85);
        h.pole.set(0.5, -1, -0.2);
        h.pinch();
      } else {
        // The back of the hand, and then the palm of it.
        const over = smooth(1.5, 2.1, t % 5) * smooth(4.9, 4.3, t % 5);
        h.at.set(0.11 * S, 1.2 + y + sway, 0.35 + on);
        h.fingers.set(-0.25 * S, 0.75, 0.55);
        h.palm.set(lerp(0.1, -0.1, over) * S, lerp(0.45, -0.45, over), lerp(-0.85, 0.85, over));
        h.pole.set(0.5, -1, -0.2);
        h.spread(0.85);
      }
    }
    // Down at it first, then up to see what she makes of it, and down again every so often.
    // Under a cap that is once and no more: a line said to the thing in his hand is a line said by a hat.
    const turn = t < 1.4 ? t / 1.4 : ((t - 1.4) % 5.4) / 5.4 + 1;
    b.peeks = !pocket && turn < 1;
    if (!pocket && (turn < 1 || (turn > 1.7 && turn < 1.92 && !(b.brimmed && b.talks))) && this.props[0].grip !== 'bare') {
      const o = this.props[0].object;
      b.look = o.getWorldPosition(p.eyes);
      // Eyes down to it, and only some of the head, or there is nothing to be seen of them but a hat.
      p.eyes.x += Math.sin(p.yaw) * 0.42;
      p.eyes.z += Math.cos(p.yaw) * 0.42;
      p.eyes.y += 0.06;
      b.close = false;
      b.glad *= 0.6;
    }
    return true;
  }

  /** The things follow the hands, once those are where they are going to be this frame. */
  carry(): void {
    const { now } = this.p.body!;
    for (const k of BUSY) {
      const o = this.p.parts[k];
      if (!o?.visible) continue;
      o.visible = false;
      if (!this.hidden.includes(o)) this.hidden.push(o);
    }
    const out = this.t > REACH && this.going < REACH;
    const k = 1 / this.p.body!.scale;
    for (const prop of this.props) {
      const { object: o, grip } = prop;
      o.visible = out;
      if (!out) continue;
      const S = this.side(prop);
      const h = now.hand(S);
      if (grip === 'hung') {
        o.position.copy(h.at).addScaledVector(Z.copy(h.fingers).normalize(), 0.006);
        o.position.y -= 0.004;
        o.rotation.set(0.1 * Math.sin(this.t * 3.1) * Math.exp(-0.5 * this.t) + 0.02 * Math.sin(this.t * 1.9), 0.5, 0);
      } else if (grip === 'fist') {
        o.position
          .copy(h.at)
          .addScaledVector(Z.copy(h.fingers).normalize(), PINCH.along)
          .addScaledVector(X.copy(h.palm).normalize(), PINCH.palm);
        o.position.x -= 0.09 * S;
        o.rotation.set(0, 0, 0.1);
      } else if (grip === 'both') {
        Z.addVectors(now.L.palm, now.R.palm).normalize();
        X.subVectors(now.L.at, now.R.at);
        frame(o);
        o.position.addVectors(now.L.at, now.R.at).multiplyScalar(0.5);
        o.position.addScaledVector(Y, (prop.high / 2) * k).addScaledVector(Z, PINCH.palm);
      } else if (grip === 'corner') {
        Z.copy(h.palm).normalize();
        X.set(1, 0.07 * S, 0);
        frame(o);
        o.position.copy(h.at).addScaledVector(Z, PINCH.palm);
        o.position.addScaledVector(X, -S * (prop.wide / 2 - 0.026) * k).addScaledVector(Y, (prop.high / 2 + 0.008) * k);
      }
    }
  }
}

/** Turns a sheet to face along Z, with X as near as it will go to the X that was asked for. */
function frame(o: THREE.Object3D): void {
  X.addScaledVector(Z, -X.dot(Z)).normalize();
  Y.crossVectors(Z, X);
  o.quaternion.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}
/** The hand behind the lower corner of a sheet on that side, turned to face whoever is to see it. */
function corner(h: Hold, S: 1 | -1, x: number, y: number, z: number): void {
  h.at.set(x * S, y, z);
  h.fingers.set(-0.42 * S, 0.88, -0.28);
  h.palm.set(-0.05 * S, 0.3, 0.95);
  h.pole.set(0.55, -1, -0.25);
  h.pinch();
}
/** At the pocket on that side. */
function stow(h: Hold, S: 1 | -1, y: number): void {
  h.at.set(0.15 * S, 1.0 + y, 0.17);
  h.fingers.set(-0.35 * S, -0.85, -0.1);
  h.palm.set(-0.35 * S, 0, -0.95);
  h.pole.set(0.9, -0.3, -0.7);
  h.spread(0.3);
}
