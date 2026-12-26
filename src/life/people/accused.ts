/** The case, as bodies: the sergeant writing, eight people owning up, somebody named, and somebody going down with his boat. */
import * as THREE from 'three';
import type { AnyId, PersonId } from '../../story/people';
import { clamp, damp, lerp, smooth } from '../rig';
import { PINCH, type Hold } from '../player/figure';
import type { Body } from './body';
import { aimFist } from './moves';
import type { Islander } from './index';

/** The table in the lock-up: how high it is, and how far its edge is from whoever sits at it. */
const TABLE = { top: 0.74, edge: 0.44 } as const;

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const IN = new THREE.Vector3(0.6, -0.4, -0.3);
const DOWN = new THREE.Vector3(0.3, -0.85, 0.35);

/** Sitting at a table with a notebook in front of him. The chair is there already. He writes while nobody is asking him anything. */
export function write(p: Islander<AnyId>, now: number): void {
  const b = p.body!;
  const W = b.want;
  const k = 1 / b.scale;
  const asking = p.line > 0;
  // A line and a bit, and then a stop to think how it is spelt.
  const spell = (now * 0.21 + p.n * 0.3) % 1;
  const on = asking ? 0 : smooth(0, 0.05, spell) * (1 - smooth(0.74, 0.8, spell));
  const line = (spell / 0.74) * 2.2;
  W.hips.set(0, 0.575 * k, -0.03);
  W.pelvis.set(0.12, 0, 0);
  W.spine.set(0.16 + 0.08 * on, 0, 0);
  W.chest.set(0.1 + 0.06 * on, 0, 0);
  W.knees.set(0.18, 0.2, 1);
  W.footL.set(0.14, 0.15, 0.34);
  W.footR.set(-0.13, 0.12, 0.4);
  const top = TABLE.top * k;
  const near = TABLE.edge * k;
  // The left hand keeps the page flat.
  W.L.at.set(0.15, top + 0.03, near + 0.1);
  W.L.fingers.set(-0.75, -0.1, 0.65);
  W.L.palm.set(0, -1, -0.1);
  W.L.pole.set(1, -0.5, -0.2);
  W.L.spread(0.85);
  // Along the line, with a small quick movement in it, and back for the next.
  const quiver = on * Math.sin(now * 19) * 0.006;
  W.R.at.set(
    -0.085 + 0.09 * (line % 1) * on + quiver,
    top + 0.067 + 0.02 * (1 - on),
    near + 0.131 - 0.012 * Math.floor(line) + quiver * 0.6,
  );
  penHand(W.R);
  b.busyHands = 1;
  b.quick = 7;
  if (!asking) {
    W.nod = 0.06;
    b.look = page(p);
    b.close = false;
    b.glad = 0.15;
    b.frown = 0.35 * on;
    b.brow = 0;
  }
}
/** How somebody asleep in a chair is getting on. */
interface Nap {
  at: number;
  /** 0..1, how far the chin has gone down since it last caught itself. */
  sunk: number;
  /** Seconds since it did, and since he was last asleep. */
  caught: number;
  up: number;
  /** The snore a moment ago, and how full of air he is. */
  was: number;
  air: number;
}
const naps = new WeakMap<Body, Nap>();
/** Seconds for a chin to go all the way down. */
const SINK = 9;
/**
 * At the same table with his arms folded on it, and asleep: the chin goes down by degrees and catches, the chest fills with each
 * snore and the moustache lifts as it goes out again. `snore` is how loud, and without it he wakes: the eyes, then the head, then the
 * very beginning of a smile.
 */
export function doze(p: Islander<AnyId>, now: number, snore?: number): void {
  const b = p.body!;
  const W = b.want;
  const k = 1 / b.scale;
  let n = naps.get(b);
  // A new night, or he was somewhere else in between.
  if (!n || now - n.at > 0.5) naps.set(b, (n = { at: now, sunk: 0.55, caught: 9, up: 0, was: 0, air: 0 }));
  const dt = Math.max(1e-3, now - n.at);
  n.at = now;
  const awake = snore === undefined;
  const loud = snore ?? 0;
  n.up = awake ? n.up + dt : 0;
  n.caught += dt;
  // In as it gets louder, and out again as it dies away; between snores he breathes like anybody.
  const quiet = 0.22 + 0.2 * Math.sin(now * 1.75);
  const out = clamp((n.was - loud) / dt / 0.55) * smooth(0.02, 0.2, loud);
  n.air = damp(n.air, Math.max(loud, quiet), 5, dt);
  if (!awake) {
    n.sunk = Math.min(1, n.sunk + dt / SINK);
    // It goes a bit too far, always just after a snore, and something in him pulls it back.
    if (n.sunk >= 1 && loud < 0.05 && n.was >= 0.05) {
      n.sunk = 0.12;
      n.caught = 0;
    }
  }
  n.was = loud;
  const jerk = smooth(0, 0.12, n.caught) * smooth(0.9, 0.3, n.caught);
  const eyes = smooth(0.1, 0.75, n.up);
  const head = smooth(0.8, 1.7, n.up);
  const sink = n.sunk ** 1.6;

  W.hips.set(0, 0.575 * k, -0.03);
  W.pelvis.set(0.1, 0, 0);
  W.spine.set(lerp(0.17 + 0.07 * sink, 0.12, head) - 0.035 * n.air, 0, 0.03 * sink * (1 - head));
  W.chest.set(lerp(0.13 + 0.07 * sink, 0.06, head) - 0.085 * n.air - 0.06 * jerk, 0, 0.02 * sink * (1 - head));
  W.knees.set(0.18, 0.2, 1);
  W.footL.set(0.14, 0.15, 0.34);
  W.footR.set(-0.13, 0.12, 0.4);
  const top = TABLE.top * k;
  const near = TABLE.edge * k;
  // One arm along the table and the other over it.
  W.L.at.set(-0.04, top + 0.03, near + 0.14);
  W.L.fingers.set(-0.98, -0.05, 0.15);
  W.R.at.set(0.05, top + 0.066 + 0.006 * n.air, near + 0.1);
  W.R.fingers.set(0.98, -0.05, 0.12);
  for (const h of [W.L, W.R]) {
    h.palm.set(0, -1, -0.1);
    h.pole.set(1, -0.4 + 0.12 * n.air, -0.1);
    h.spread(0.3 + 0.25 * jerk);
  }
  b.busyHands = 1;
  // Down like treacle, and back like a man on a bus.
  b.quick = n.caught < 0.5 ? 13 : awake ? 5 : 4;
  W.nod = lerp(0.3 + 0.27 * sink - 0.09 * n.air - 0.2 * jerk, -0.05, head);
  W.tip = lerp(0.05 + 0.13 * sink, 0.03, head);
  b.look = null;
  b.close = false;
  // Dry lips, after a fright like that.
  const smack = smooth(0.7, 0.9, n.caught) * smooth(2, 1.7, n.caught) * Math.max(0, Math.sin(n.caught * 9));
  b.mouth = awake ? 0 : Math.max(0.2 * loud * (1 - out), 0.3 * out, 0.22 * smack);
  b.round = out;
  // The moustache gives him away before the mouth does.
  const pleased = smooth(1.5, 2.3, n.up);
  b.folk.hair.puff.value = damp(b.folk.hair.puff.value, awake ? -pleased : out, 14, dt);
  b.glad = pleased;
  b.brow = 0.35 * jerk + 0.35 * eyes * (1 - head) + 0.15 * head;
  b.folk.gaze.asleep = awake ? 1 - eyes + 0.12 * pleased : 1 - 0.16 * jerk;
}

const LEAD = new THREE.Vector3(0.22, -0.8, 0.42).normalize();
const UP = new THREE.Vector3(0, 1, 0);
/** A right hand on its edge with a pencil in it, between the thumb and the first two fingers, the others curled under. */
export function penHand(h: Hold): void {
  h.fingers.set(0.5, -0.38, 0.78);
  h.palm.set(0.62, -0.75, -0.2);
  h.pole.set(1, -0.5, -0.3);
  h.spread(0.15, 0.5, 0);
  h.open[1] = 0.42;
}
/** Where the stub is in such a hand: held near its point, and the rest of it back over the thumb. */
export function pencil(stub: THREE.Object3D, h: Hold): void {
  stub.quaternion.setFromUnitVectors(UP, LEAD);
  stub.position
    .copy(h.at)
    .addScaledVector(v.copy(h.palm).normalize(), PINCH.palm)
    .addScaledVector(v.copy(h.fingers).normalize(), PINCH.along)
    .addScaledVector(LEAD, 0.03 - 0.082);
}
/** Standing over somebody who is sitting down in front of him, with a hand on their shoulder. It could be to hold them back, and it could be the other thing. */
export function grip(p: Islander<AnyId>, now: number, on?: Islander<AnyId>): void {
  const b = p.body!;
  const W = b.want;
  const k = 1 / b.scale;
  const lean = 0.02 * Math.sin(now * 0.9);
  W.pelvis.set(0.12, 0, 0);
  W.spine.set(0.2 + lean, -0.12, 0);
  W.chest.set(0.12, -0.14, 0);
  W.footL.set(0.13, 0.15, 0.2);
  W.footR.set(-0.14, -0.2, -0.16);
  // Just inside the point of the shoulder that is nearer that hand, on top of the coat.
  W.R.at.set(-0.13, 1.0 * k, 0.5);
  if (on?.body) {
    const { rig } = on.body.folk;
    rig.get('armR').getWorldPosition(v).lerp(rig.get('neck').getWorldPosition(w), 0.22);
    const dx = v.x - p.position.x;
    const dz = v.z - p.position.z;
    const s = Math.sin(p.yaw);
    const c = Math.cos(p.yaw);
    W.R.at.set((dx * c - dz * s) * k, (v.y - p.position.y + 0.1) * k, (dx * s + dz * c) * k - 0.05);
  }
  W.R.fingers.set(0.1, -0.45, 0.88);
  W.R.palm.set(0, -0.95, -0.3);
  W.R.pole.set(0.8, -0.4, -0.5);
  W.R.spread(0.3);
  W.L.at.set(0.2, 0.88, 0.14);
  W.L.pole.set(0.8, -0.6, -0.5);
  b.busyHands = 1;
  b.quick = 5;
  if (p.line <= 0) b.look = p.eyes.set(p.position.x + Math.sin(p.yaw) * 1.4, p.position.y + 0.7, p.position.z + Math.cos(p.yaw) * 1.4);
}
/** Where his eyes are when they are on what he is writing. */
export function page(p: Islander<AnyId>): THREE.Vector3 {
  return p.eyes.set(p.position.x + Math.sin(p.yaw) * 0.55, p.position.y + TABLE.top, p.position.z + Math.cos(p.yaw) * 0.55);
}

/** What each of them has brought in with them, that is not in their hands on an ordinary day. */
export const BROUGHT: Partial<Record<string, readonly string[]>> = {
  packie: ['cap'],
  delia: ['scones'],
  sorcha: ['hammer'],
  ingrid: ['book', 'stub'],
  colm: ['letter'],
};

const WAYS: Record<PersonId, (p: Islander<AnyId>, now: number) => void> = {
  /** The cap off, as in church, and going round and round in his hands. */
  packie(p, now) {
    const W = p.body!.want;
    const turn = 0.035 * Math.sin(now * 1.3);
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      h.at.set(0.105 * S, 1.0 + turn * S, 0.27);
      h.fingers.set(-0.35 * S, 0.1, 0.9);
      h.palm.set(-1 * S, 0.25, -0.3);
      h.pole.set(0.9, -0.8, -0.4);
      h.spread(0.35);
    }
    W.nod = 0.06;
    W.spine.x = 0.07;
  },
  /** With the evidence, on a plate. */
  delia(p, now) {
    const W = p.body!.want;
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      // The fingers under the plate and the thumbs over the rim.
      h.at.set(0.128 * S, 1.04 + 0.006 * Math.sin(now * 1.7), 0.35);
      h.fingers.set(-0.92 * S, 0.02, 0.4);
      h.palm.set(0, 1, 0);
      h.pole.set(0.8, -1, -0.3);
      h.pinch();
    }
    W.chest.x = -0.05;
  },
  /** Up on his toes, both hands on the edge of the table and his chin nearly on them. */
  tadhg(p, now) {
    const W = p.body!.want;
    const k = 1 / p.body!.scale;
    const bob = 0.5 + 0.5 * Math.sin(now * 5.2);
    W.hips.set(0, 0.87 + 0.016 * bob, -0.13);
    W.pelvis.set(0.24, 0, 0);
    W.spine.set(0.16, 0, 0);
    W.chest.set(0.04, 0, 0);
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      h.at.set(0.13 * S, TABLE.top * k + 0.025, 0.31);
      h.fingers.set(-0.1 * S, 0.02, 1);
      h.palm.set(0, -1, 0);
      h.pole.set(1, -0.3, -0.3);
      h.spread(0.75);
    }
  },
  /** Slapping the head of the hammer into her palm, as anybody does who is holding one. */
  sorcha(p, now) {
    const W = p.body!.want;
    const t = (now * 0.62) % 1;
    const up = t < 0.55 ? Math.sin((t / 0.55) * Math.PI) : 0;
    W.L.at.set(0.13, 1.03 - 0.012 * (t < 0.1 ? 1 : 0), 0.33);
    W.L.fingers.set(-0.55, 0.1, 0.8);
    W.L.palm.set(-0.1, 1, -0.1);
    W.L.pole.set(0.8, -1, -0.3);
    W.L.spread(0.6);
    W.R.at.set(-0.085, 1.045 + 0.035 * up, 0.255);
    aimFist(W.R, -1, v.set(0.88, 0.12 + 0.75 * up, 0.35), IN.set(0.1, -1, 0.1));
    IN.set(0.6, -0.4, -0.3);
    W.R.pole.set(0.8, -0.8, -0.4);
    W.footL.set(0.15, 0.25, 0.04);
    W.footR.set(-0.15, 0.25, -0.03);
  },
  /** Hands on her hips and her chin out: it was never a penalty. */
  grainne(p) {
    const W = p.body!.want;
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      h.at.set(0.19 * S, 1.0, 0.055);
      h.fingers.set(-0.5 * S, -0.45, 0.65);
      h.palm.set(-S, 0, -0.35);
      h.pole.set(1, 0, -0.6);
      h.spread(0.5);
    }
    W.footL.set(0.17, 0.3, 0.05);
    W.footR.set(-0.17, 0.3, -0.03);
    W.spine.x = -0.03;
    W.nod = -0.07;
  },
  /** Reading it out of her own book. */
  ingrid(p) {
    const b = p.body!;
    const W = b.want;
    W.L.at.set(0.06, 1.1, 0.3);
    W.L.fingers.set(-0.75, 0.05, 0.65);
    W.L.palm.set(0, 1, -0.25);
    W.L.pole.set(0.6, -1, -0.2);
    // The pencil is keeping her place, clear of the page.
    W.R.at.set(-0.115, 1.2, 0.27);
    penHand(W.R);
  },
  /** The letter flat against his chest, under both hands. */
  colm(p, now) {
    const W = p.body!.want;
    const breath = 0.006 * Math.sin(now * 1.6);
    W.L.at.set(0.035, 1.2, 0.215 + breath);
    W.L.fingers.set(-0.8, 0.45, 0.05);
    W.L.palm.set(0, 0, -1);
    W.L.pole.set(0.8, -1, -0.1);
    W.L.spread(0.8);
    W.R.at.set(-0.03, 1.14, 0.235 + breath);
    W.R.fingers.set(0.85, 0.3, 0.05);
    W.R.palm.set(0, 0, -1);
    W.R.pole.set(0.8, -1, -0.1);
    W.R.spread(0.8);
    W.spine.x = 0.08;
    W.nod = 0.1;
    W.footL.set(0.075, 0.05, 0.02);
    W.footR.set(-0.075, 0.05, 0);
  },
  /** As at Mass: a fist to the breast, the other hand under it. */
  nora(p, now) {
    const W = p.body!.want;
    const t = (now * 0.4) % 1;
    const beat = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) : 0;
    W.R.at.set(0.0, 1.235, 0.2 + 0.05 * beat);
    W.R.fingers.set(0.85, 0.35, 0.1);
    W.R.palm.set(0, 0, -1);
    W.R.pole.set(0.8, -1, 0);
    W.R.spread(0.1);
    W.L.at.set(0.02, 0.99, 0.2);
    W.L.fingers.set(-0.85, -0.2, 0.2);
    W.L.palm.set(0, 0.2, -1);
    W.L.pole.set(0.8, -0.8, -0.3);
    W.L.spread(0.5);
    W.footL.set(0.08, 0.08, 0.02);
    W.footR.set(-0.08, 0.08, 0);
  },
};

/** Stood in front of the sergeant to say that it was them, each in their own way. */
export function admit(p: Islander<AnyId>, now: number): void {
  const b = p.body!;
  b.want.stand();
  WAYS[p.id as PersonId]?.(p, now);
  b.busyHands = 1;
  b.quick = 9;
}

/** Named for it in front of everybody: a step back, a hand coming up, and the head turned away. `room` is how much of the step there is space for. False once it is over. */
export function recoil(p: Islander<AnyId>, dt: number, room = 1): boolean {
  const b = p.body!;
  const W = b.want;
  const t = p.shock;
  const hold = smooth(0, 0.16, t) * (1 - smooth(1.7, 2.6, t));
  if (t < 0.42) {
    const d = 0.75 * Math.sin((t / 0.42) * Math.PI) * dt * 1.6 * room;
    p.position.x -= Math.sin(p.yaw) * d;
    p.position.z -= Math.cos(p.yaw) * d;
  }
  const S = p.n % 2 ? 1 : -1;
  W.shake = 0.85 * S * hold;
  W.nod += 0.12 * hold;
  if (W.hips.y > 0.7) W.hips.z -= 0.05 * hold;
  W.spine.x -= 0.14 * hold;
  W.chest.x -= 0.08 * hold;
  if (hold > 0.3) {
    const h = W.hand(-S as 1 | -1);
    h.at.set(-0.13 * S, 1.2, 0.27);
    h.fingers.set(0.25 * S, 0.9, 0.15);
    h.palm.set(0.1 * S, -0.1, 1);
    h.pole.set(0.8, -1, -0.2);
    h.spread(0.85);
    b.busyHands = 1;
  }
  b.quick = 13;
  b.glad = Math.min(b.glad, 0.6 * (1 - hold));
  b.brow = Math.max(b.brow, 0.85 * hold);
  b.mouth = Math.max(b.mouth, 0.3 * hold * (1 - smooth(0.5, 1.2, t)));
  return t < 2.6;
}

const bow = new THREE.Vector3();
/** On a seat in something that floats, or is meant to. The lower it goes the straighter he sits, and he sees to his hat. */
export function afloat(p: Islander<AnyId>, dt: number, now: number): void {
  const b = p.body!;
  const W = b.want;
  const k = 1 / b.scale;
  const boat = p.seat!;
  boat.updateWorldMatrix(true, false);
  bow.setFromMatrixPosition(boat.matrixWorld);
  const down = smooth(-0.05, -0.55, bow.y);
  W.stand();
  W.hips.set(0, 0.135, 0);
  W.pelvis.set(0.05 - 0.05 * down, 0, 0);
  W.spine.set(0.1 - 0.13 * down, 0, 0);
  W.chest.set(0.06 - 0.06 * down, 0, 0);
  W.knees.set(0.2, 0.5, 1);
  W.footL.set(0.13, 0.12, 0.42);
  W.footR.set(-0.13, 0.12, 0.38);
  // One hand on his knee, where it was when it was still a question of rowing.
  W.L.at.set(0.15, 0.3 * k + 0.02, 0.36);
  W.L.fingers.set(-0.15, -0.35, 0.9);
  W.L.palm.set(0, -1, -0.35);
  W.L.pole.set(0.9, -0.2, -0.6);
  W.L.spread(0.7);
  // The other goes up to the brim.
  const hat = clamp(down * 2.2 - 0.5);
  W.R.at.set(-0.15 + 0.02 * hat, 0.32 * k + 0.02 + 0.45 * hat, 0.36 - 0.21 * hat);
  W.R.fingers.set(0.15 + 0.35 * hat, -0.35 + 1.1 * hat, 0.9 - 0.8 * hat);
  W.R.palm.set(0.85 * hat, -1 + hat, -0.35 - 0.2 * hat);
  W.R.pole.set(1, -0.3, -0.2);
  W.R.spread(0.7 - 0.45 * hat);
  if (p.hold !== 'knee') {
    // Holding on, low down in the middle of her: by the rail on both sides, or by one side and an oar over the stern.
    const heave = Math.sin(now * 2.3) * 0.02;
    W.spine.set(0.24 + heave, 0, 0);
    W.footL.set(0.17, 0.12, 0.34);
    W.footR.set(-0.17, 0.12, 0.34);
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      const oar = S > 0 && p.hold === 'oar';
      h.at.set(oar ? 0.2 : 0.5 * S, (oar ? 0.36 : 0.2) * k, oar ? 0.36 : 0.08).multiplyScalar(oar ? 1 : k);
      h.fingers.set(oar ? -0.9 : 0.25 * S, oar ? 0 : -0.25, oar ? 0.2 : 0.9);
      h.palm.set(0, -1, -0.1);
      h.pole.set(0.9, -0.5, -0.5);
      h.spread(0.1);
    }
    b.frown = 0.7;
    b.brow = 0.45;
    if (p.hold === 'coat') {
      // Both fists in the back of somebody's coat, and leaning against the weight of it.
      W.spine.set(0.3 + heave, 0, 0);
      W.chest.set(0.12, 0, 0);
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.09 * S, 0.46 * k + heave, 0.5 * k);
        h.fingers.set(-0.25 * S, 0.1, 1);
        h.palm.set(-0.5 * S, -0.8, 0);
        h.pole.set(0.9, -0.4, -0.3);
        h.spread(0);
      }
    }
    if (!p.talking) b.look = p.eyes.set(0, 0.75, 1.75).add(p.thwart).applyMatrix4(boat.matrixWorld);
  }
  W.nod = -0.08 * down;
  b.quick = 5;
  b.glad = 0;
  b.brow = 0.35 + 0.5 * down;
  b.frown = 0.35 * (1 - down);
  if (!p.talking) {
    b.mouth = damp(b.mouth, 0, 8, dt);
    // At the water in the bottom of her, and then at the shore, to see who is watching.
    const t = (now * 0.13) % 1;
    b.look = t < 0.45 ? p.eyes.set(0.1, 0.05, 1.2).add(p.thwart).applyMatrix4(boat.matrixWorld) : null;
  }
  b.ride(dt, now, boat, p.thwart);
  p.position.copy(b.folk.root.position);
  p.yaw = b.yaw;
}
