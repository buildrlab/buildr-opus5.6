/** What a feeling does below the neck: where the hands go when nothing is asked of them, and what becomes of the back and shoulders. */
import { clamp, smooth } from '../rig';
import type { AnyId } from '../../story/people';
import type { Posture } from './body';
import type { Islander } from './index';

const HANDS = [1, -1] as const;
/** Two numbers from one, for things that must not all happen at once. */
const chance = (n: number) => {
  const r = Math.sin(n * 78.233) * 43758.5453;
  return r - Math.floor(r);
};

/** One hand in the other, turning over and over. */
function wring(W: Posture, y: number, now: number, how: number): void {
  const a = now * 2.1 + how * 5;
  const over = Math.sin(a);
  const { L, R } = W;
  L.at.set(0.028, 1.0 + y + 0.008 * over, 0.215 + 0.012 * Math.cos(a));
  R.at.set(-0.028, 0.985 + y - 0.008 * over, 0.235 - 0.012 * Math.cos(a));
  L.fingers.set(-0.85, 0.1 + 0.28 * over, 0.45);
  R.fingers.set(0.85, -0.05 - 0.28 * over, 0.45);
  L.palm.set(-0.2, -0.75 + 0.4 * over, -0.6);
  R.palm.set(0.2, 0.55 + 0.4 * over, -0.75);
  for (const S of HANDS) {
    W.hand(S).pole.set(0.7, -0.8, -0.4);
    W.hand(S).spread(0.3 + 0.12 * over * S);
  }
}
/** Drawn in close before the chest, as if something were coming. */
function guarded(W: Posture, y: number, now: number): void {
  const shiver = 0.003 * Math.sin(now * 23);
  for (const S of HANDS) {
    const h = W.hand(S);
    h.at.set(0.055 * S, (S > 0 ? 1.2 : 1.155) + y + shiver, S > 0 ? 0.19 : 0.215);
    h.fingers.set(-0.55 * S, 0.8, 0.12);
    h.palm.set(-0.2 * S, 0.1, -0.95);
    h.pole.set(0.35, -1, 0.05);
    h.spread(0.32);
  }
}
/** Arms folded, one over the other and one hand tucked away. */
function folded(W: Posture): void {
  const { L, R } = W;
  L.at.set(-0.115, 1.115, 0.185);
  L.fingers.set(-0.95, 0.2, -0.15);
  L.palm.set(0, -0.15, -1);
  // This one goes in under the other elbow.
  R.at.set(0.125, 1.1, 0.125);
  R.fingers.set(0.85, 0.15, -0.6);
  R.palm.set(0, 0, -1);
  for (const S of HANDS) {
    W.hand(S).pole.set(0.75, -0.75, 0.05);
    W.hand(S).spread(0.55);
  }
}

/** Call once the rest of the posture is settled. Anybody with their hands full, or on their way somewhere, keeps only the back of it. */
export function heart(p: Islander<AnyId>, now: number): void {
  const b = p.body!;
  const F = b.feeling;
  if (!F.mood || F.weight < 0.08 || F.mood === 'calm' || b.speed > 0.25) return;
  const pose = p.now?.pose;
  if (pose === 'sleep' || pose === 'lie' || p.shock >= 0) return;
  const W = b.want;
  const w = F.weight;
  const seated = W.hips.y < 0.7;
  const y = seated ? W.hips.y - 0.915 : 0;
  const { sign, since } = p.words.manner;
  const { stress } = p.words;
  const torch = p.id === 'garda1' || p.id === 'garda2' || p.id === 'garda3';
  const taken =
    !!p.ways?.out ||
    pose === 'confess' ||
    pose === 'write' ||
    pose === 'doze' ||
    pose === 'bun' ||
    pose === 'leaving' ||
    torch ||
    (p.id === 'grainne' && !p.posted) ||
    (p.id === 'colm' && !p.posted);
  // A long time apart, and not in step with anybody else.
  const turn = now * 0.16 + p.n * 0.41;
  const spell = Math.floor(turn);
  const into = turn - spell;
  /** Eases in and out of something done for part of each spell. */
  const some = smooth(0.12, 0.22, into) * smooth(0.82, 0.7, into);
  /** Hands with a word to go with are left to it. */
  const free = !taken && !sign;

  switch (F.mood) {
    case 'worried':
      W.spine.x += 0.05 * w;
      W.chest.x += 0.05 * w;
      if (free) wring(W, y, now, p.n);
      break;
    case 'afraid':
      // Away from it, with the weight on the back foot.
      if (!seated) W.hips.z -= 0.045 * w;
      W.spine.x -= 0.07 * w;
      W.chest.x += 0.1 * w;
      if (free) guarded(W, y, now);
      break;
    case 'angry':
      W.spine.x += (0.07 + 0.03 * stress) * w;
      W.chest.x -= 0.04 * w;
      if (taken) break;
      if (sign === 'you' || sign === 'beat' || sign === 'me') {
        // A finger, and it comes down on every word that matters.
        const S = p.words.manner.side;
        const h = W.hand(S);
        h.at.set(0.12 * S, 1.16 + y - 0.05 * stress, 0.37 + 0.03 * stress);
        h.fingers.set(-0.12 * S, 0.16 - 0.3 * stress, 1);
        h.palm.set(-0.75 * S, -0.6, 0);
        h.pole.set(0.6, -0.9, -0.3);
        h.open[0] = 1;
        h.open[1] = h.open[2] = h.open[3] = 0;
      } else if (!sign && !seated) {
        for (const S of HANDS) {
          const h = W.hand(S);
          h.at.set(0.275 * S, 0.83, 0.075);
          h.fingers.set(-0.1 * S, -0.95, 0.25);
          h.palm.set(-S, -0.05, -0.2);
          h.pole.set(0.75, -0.2, -0.9);
          h.spread(0);
        }
      }
      b.quick = Math.max(b.quick, 8);
      break;
    case 'grieving': {
      W.spine.x += 0.1 * w;
      W.chest.x += 0.13 * w;
      if (taken || (sign && sign !== 'beat' && since < 0.8)) break;
      if (!seated) for (const S of HANDS) W.rest(S);
      b.busyHands = 1;
      b.quick = 3;
      if (chance(spell + p.n) < 0.55 && some > 0.3 && !p.words.on) {
        // The back of the fingers to the mouth.
        const S = chance(p.n + 3) < 0.5 ? 1 : -1;
        const h = W.hand(S);
        h.at.set(0.1 * S, 1.42 + y, 0.195);
        h.fingers.set(-0.62 * S, 0.7, -0.3);
        h.palm.set(0.05 * S, -0.1, -1);
        h.pole.set(0.45, -1, 0);
        h.spread(0.4);
        W.nod += 0.05;
      }
      return;
    }
    case 'lying': {
      // Never the same way for long.
      W.spine.z += 0.05 * Math.sin(now * 0.9 + p.n) * w;
      W.tip += 0.05 * Math.sin(now * 0.7) * w;
      if (!free) break;
      const what = F.acting ? 1 : chance(spell * 3 + p.n);
      if (what < 0.62 && some > 0.3) {
        const S = p.id === 'condy' ? -1 : 1;
        const h = W.hand(S);
        const rub = 0.012 * Math.sin(now * 8);
        if (what < 0.34) {
          // Under the collar at the back.
          h.at.set(0.115 * S, 1.43 + y + rub, -0.045);
          h.fingers.set(-0.75 * S, 0.25, -0.6);
          h.palm.set(-0.6 * S, 0, 0.75);
          h.pole.set(1, 0.1, 0.35);
        } else {
          // The side of the nose.
          h.at.set(0.085 * S, 1.415 + y + rub, 0.18);
          h.fingers.set(-0.48 * S, 0.84, -0.22);
          h.palm.set(-0.55 * S, 0, -0.8);
          h.pole.set(0.6, -1, 0);
        }
        h.spread(0.35, 0.8);
      }
      break;
    }
    case 'shut':
      W.shake += 0.12 * (p.n % 2 ? 1 : -1) * w;
      if (free && !seated) folded(W);
      break;
    case 'warm':
      W.tip += 0.07 * (p.n % 2 ? 1 : -1) * w;
      W.spine.x += 0.03 * w;
      return;
  }
  if (free) {
    b.busyHands = 1;
    b.quick = clamp(b.quick, 3.5, 9);
  }
}
