/** What their hands and feet do in more than one of their days: talk, hold a thing in a fist, get from here to there. */
import * as THREE from 'three';
import type { AnyId } from '../../story/people';
import { clamp, smooth, wrapAngle } from '../rig';
import type { Hold } from '../player/figure';
import type { Body } from './body';
import type { Islander } from './index';

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const ay = new THREE.Vector3();

/** How much of what each of them says goes into their hands. */
export const LIVELY: Record<AnyId, number> = {
  nora: 0.75,
  packie: 0.95,
  sorcha: 0.7,
  tadhg: 1.1,
  grainne: 0.85,
  colm: 0.65,
  ingrid: 0.6,
  delia: 0.6,
  manus: 0.7,
  condy: 1.15,
  sergeant: 0.4,
  garda1: 0.7,
  garda2: 0.5,
  garda3: 0.6,
  county: 0.45,
  rower1: 0.9,
  rower2: 0.8,
};

const LIFT = new THREE.Vector3();
/** Where their hands are while they talk and have nothing to do. */
export function atEase(p: Islander<AnyId>, seated: boolean): void {
  const b = p.body!;
  const W = b.want;
  if (seated || p.posted) return;
  // The rest of them have ways of their own: see habits.ts.
  const clasp = p.id === 'nora' || p.id === 'delia';
  if (clasp) {
    W.L.at.set(0.03, 0.95, 0.2);
    W.L.fingers.set(-0.75, -0.5, 0.2);
    W.L.palm.set(0, 0, -1);
    W.R.at.set(-0.03, 0.935, 0.225);
    W.R.fingers.set(0.75, -0.5, 0.2);
    W.R.palm.set(0, 0, -1);
    for (const S of [1, -1] as const) W.hand(S).pole.set(0.8, -0.5, -0.5);
    b.busyHands = 1;
  } else if (p.id === 'sorcha') {
    // One fist on the hip.
    const S = -1;
    const h = W.hand(S);
    h.at.set(0.185 * S, 1, 0.06);
    h.fingers.set(-0.5 * S, -0.5, 0.6);
    h.palm.set(-S, 0, -0.3);
    h.pole.set(1, 0, -0.5);
    b.busyHands = 1;
  }
}

/** What the head, the face and the hands do while somebody is speaking: see manner.ts for what is chosen and when. */
export function gesture(p: Islander<AnyId>, seated: boolean): void {
  const b = p.body!;
  const W = b.want;
  const { words } = p;
  const M = words.manner;
  if (!seated) b.borne = 1;
  const y = seated ? W.hips.y - 0.915 : 0;
  W.nod = M.nod + 0.02;
  W.tip = M.tip;
  W.shake = M.shake;
  W.spine.x += M.lean;
  W.chest.x += M.lean * 0.6 + 0.018 * words.stress;
  b.brow = M.brow;
  b.frown = M.frown;
  b.glad = clamp(0.6 + M.warm);
  atEase(p, seated);
  const { sign, side: S, since, chance } = M;
  // Arms that were folded come undone when one of them is wanted.
  // One that has something in it, or was doing something by itself, stays as it was.
  if (sign && sign !== 'grave' && p.posted && !seated && !p.ways?.out && (!p.ways || p.ways.uses(S))) W.rest(S > 0 ? -1 : 1);
  if (!sign) {
    b.quick = 4.5;
    return;
  }
  b.busyHands = 1;
  b.quick = 9;
  // A drop as it lands, and a smaller one on each word with weight in it.
  const land = 0.035 * smooth(0, 0.12, since) * smooth(0.5, 0.15, since);
  LIFT.set(0, y - land - 0.018 * words.stress, 0);
  /** A palm turned up and held out. */
  const offer = (H: 1 | -1, out: number, up: number, on: number, flat = 1) => {
    const h = W.hand(H);
    h.at.set(out * H, up, on).add(LIFT);
    h.fingers.set(0.3 * H, 0.2, 1);
    h.palm.set(-0.75 * H, flat, 0.1);
    h.pole.set(0.35, -1, -0.35);
    for (let i = 0; i < 4; i++) h.open[i] = 0.88 - 0.13 * i;
  };
  const h = W.hand(S);
  switch (sign) {
    case 'ask':
      offer(S, 0.23, 1.06, 0.31);
      if (chance > 0.55) offer(S > 0 ? -1 : 1, 0.23, 1.05, 0.29);
      break;
    case 'you':
      offer(S, 0.13, 1.1, 0.4);
      break;
    case 'wide': {
      const out = 0.24 + 0.13 * smooth(-0.15, 0.25, since);
      offer(1, out, 1.13, 0.27, 0.7);
      offer(-1, out, 1.12, 0.27, 0.7);
      break;
    }
    case 'no': {
      // Palm down, wiped away to the side.
      const off = smooth(-0.1, 0.3, since);
      h.at.set((0.06 + 0.27 * off) * S, 1.07, 0.32 - 0.05 * off).add(LIFT);
      h.fingers.set((-0.7 + 0.75 * off) * S, 0.05, 0.9);
      h.palm.set(0, -1, 0.15);
      h.pole.set(0.6, -0.8, -0.3);
      for (let i = 0; i < 4; i++) h.open[i] = 0.94 - 0.09 * i;
      break;
    }
    case 'count':
      h.at.set(0.17 * S, 1.21, 0.27).add(LIFT);
      h.fingers.set(-0.15 * S, 1, 0.12);
      h.palm.set(-0.75 * S, 0, -0.65);
      h.pole.set(0.45, -1, -0.1);
      for (let i = 0; i < 4; i++) h.open[i] = i < M.many ? 1 : 0;
      break;
    case 'there':
      // The whole hand more often than one finger.
      h.at.set(0.41 * S, 1.17, 0.31).add(LIFT);
      h.fingers.set(0.75 * S, 0.14, 0.65);
      h.palm.set(-0.4 * S, -0.35, 0.7);
      h.pole.set(0.5, -1, -0.4);
      h.spread(chance > 0.6 ? 0.08 : 0.7, 0.97);
      break;
    case 'me':
      h.at.set(0.035 * S, 1.215, 0.165).add(LIFT);
      h.fingers.set(-1 * S, 0.35, 0.12);
      h.palm.set(0, 0, -1);
      h.pole.set(0.75, -0.85, -0.05);
      for (let i = 0; i < 4; i++) h.open[i] = 0.8 - 0.07 * i;
      break;
    case 'small':
      h.at.set(0.11 * S, 1.17, 0.31).add(LIFT);
      h.fingers.set(-0.45 * S, 0.55, 0.75);
      h.palm.set(-0.8 * S, 0.1, -0.35);
      h.pole.set(0.5, -1, -0.2);
      h.spread(0.12, 0.55);
      break;
    case 'so-so': {
      const rock = 0.55 * Math.sin(since * 9) * smooth(1.1, 0.5, since);
      h.at.set(0.2 * S, 1.08, 0.33).add(LIFT);
      h.fingers.set(0.1 * S, 0.08, 1);
      h.palm.set(rock, -1, 0);
      h.pole.set(0.5, -0.9, -0.35);
      for (let i = 0; i < 4; i++) h.open[i] = 0.85 - 0.1 * i;
      break;
    }
    case 'grave':
      // One hand comes over the other, and stays there.
      W.R.at.set(-0.01, 1.0 + y, 0.235);
      W.R.fingers.set(0.85, -0.25, 0.3);
      W.R.palm.set(0, -0.3, -0.9);
      W.L.at.set(0.025, 0.985 + y, 0.2);
      W.L.fingers.set(-0.85, -0.25, 0.3);
      W.L.palm.set(0, -0.2, -0.9);
      for (const H of [1, -1] as const) {
        W.hand(H).pole.set(0.7, -0.8, -0.3);
        W.hand(H).spread(0.5);
      }
      b.quick = 4;
      break;
    default:
      // Nothing in particular: a loose hand that turns over with the words.
      h.at.set(0.19 * S, 1.02 + 0.03 * words.stress, 0.29).add(LIFT);
      h.fingers.set(-0.2 * S, 0.1, 1);
      h.palm.set(-S, 0.35 + 0.5 * words.stress, 0);
      h.pole.set(0.45, -1, -0.4);
      for (let i = 0; i < 4; i++) h.open[i] = 0.62 - 0.12 * i;
  }
  if (p.ways?.out) {
    W.L.spread(0.12);
    W.R.spread(0, 0.25);
  }
}

/** Turns a hand so that what is in its fist points along `axis`, with the palm looking roughly along `palm`. */
export function aimFist(h: Hold, S: 1 | -1, axis: THREE.Vector3, palm: THREE.Vector3): void {
  h.spread(0);
  ay.copy(axis).normalize();
  h.palm.copy(palm).addScaledVector(ay, -palm.dot(ay)).normalize();
  if (S < 0) h.fingers.crossVectors(h.palm, ay);
  else h.fingers.crossVectors(ay, h.palm);
}
/** Sets off for a point close by; true once there. */
export function stroll(p: Islander, x: number, z: number, pace: number): boolean {
  const dx = x - p.position.x;
  const dz = z - p.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.12) return true;
  p.goal.speed = Math.min(pace, 0.35 + d * 1.6);
  p.goal.yaw = Math.atan2(dx, dz);
  p.goal.turn = 7;
  // Turn before walking, not while sliding sideways.
  if (Math.abs(wrapAngle(p.goal.yaw - p.yaw)) > 0.8) p.goal.speed = 0;
  return false;
}

/** On along the trail, `on` 1 or -1, at whatever pace the body has reached, `side` metres off its middle. */
export function follow(p: Islander, dt: number, on: number, side: number): void {
  p.s += on * p.body!.speed * dt;
  v.copy(p.position);
  const yaw = p.way!.put(p.s, side, v2);
  const k = 1 - Math.exp(-6 * dt);
  p.position.x += (v2.x - p.position.x) * k;
  p.position.z += (v2.z - p.position.z) * k;
  const dx = p.position.x - v.x;
  const dz = p.position.z - v.z;
  p.goal.yaw = Math.hypot(dx, dz) > 0.2 * dt ? Math.atan2(dx, dz) : on > 0 ? yaw : yaw + Math.PI;
  p.goal.turn = 9;
}

/** The postman's left hand, on the flap of his bag. */
export function onBag(b: Body): void {
  const { L } = b.want;
  L.at.set(0.285, 1.005, 0.015);
  L.fingers.set(-0.25, -0.15, 1);
  L.palm.set(-0.2, -1, 0);
  L.pole.set(0.7, -0.4, -0.8);
  L.spread(0.7);
  b.busyHands = 1;
}
