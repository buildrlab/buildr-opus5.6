/** How each of the eight walks, so that they are known from the far end of the road before their faces are. */
import type { PersonId } from '../../story/people';
import type { Hold } from '../player/figure';

export interface Gait {
  /** Length of the stride and distance between the feet, against anybody's. */
  stride: number;
  wide: number;
  /** How much the arms swing, and how far they are bent at the elbow while they do, 0..1. */
  swing: number;
  bend: number;
  /** Up and down with each step, and from side to side. */
  bounce: number;
  roll: number;
  /** Bent forward from the hips, radians. */
  stoop: number;
  /** A bad hip: which side, and how bad, -1..1. The leg is stiff, and the weight is soon off it. */
  limp: number;
  /** Toes out, radians. */
  splay: number;
  /** Where a hand is kept instead of swinging: true if this one is. `s` goes -1..1 with the swing it would have had. */
  keeps?(S: 1 | -1, h: Hold, s: number): boolean;
}

export const PLAIN: Gait = { stride: 1, wide: 1, swing: 1, bend: 0, bounce: 1, roll: 1, stoop: 0, limp: 0, splay: 0.1 };

export const GAITS: Record<PersonId, Gait> = {
  /** Small and quick, her cardigan held shut in front of her. */
  nora: {
    ...PLAIN,
    stride: 0.9,
    swing: 0.7,
    bounce: 0.7,
    stoop: 0.03,
    keeps(S, h, s) {
      if (S < 0) return false;
      h.at.set(-0.01, 1.11 + 0.008 * s, 0.185);
      h.fingers.set(-0.85, 0.3, -0.1);
      h.palm.set(0, -0.1, -1);
      h.pole.set(0.7, -0.9, -0.3);
      h.spread(0.12, 0.2);
      return true;
    },
  },
  /** Sixty years of hills: long and slow, hands behind him, and a hip that tells him about the weather. */
  packie: {
    ...PLAIN,
    stride: 1.08,
    wide: 1.25,
    roll: 1.5,
    stoop: 0.07,
    limp: -0.8,
    splay: 0.2,
    keeps(S, h, s) {
      // The right wrist in the left hand.
      h.at.set(0.035 * S, 0.925 + 0.006 * s, -0.17 - 0.022 * S);
      h.fingers.set(-0.8 * S, -0.5, -0.1);
      h.palm.set(0, 0, -1);
      h.pole.set(1, -0.1, -0.7);
      h.spread(S > 0 ? 0.25 : 0.45);
      return true;
    },
  },
  /** Used to carrying one end of a boat: loose, long, and in no doubt about the way. */
  sorcha: { ...PLAIN, stride: 1.08, wide: 1.15, swing: 1.25, bend: 0.1, roll: 1.2 },
  /** Never quite on the ground. */
  tadhg: { ...PLAIN, stride: 0.95, swing: 1.5, bend: 0.35, bounce: 2.4, splay: 0.05 },
  /** Up on her toes, as she is before a throw-in. */
  grainne: { ...PLAIN, stride: 1.04, wide: 0.85, swing: 1.1, bend: 0.4, bounce: 1.7, stoop: -0.02, splay: 0.02 },
  /** Eleven miles a day, one hand on the bag. */
  colm: {
    ...PLAIN,
    wide: 1.2,
    roll: 1.3,
    splay: 0.24,
    stoop: 0.03,
    keeps(S, h, s) {
      if (S < 0) return false;
      h.at.set(0.285, 1.005 + 0.006 * s, 0.015 + 0.012 * s);
      h.fingers.set(-0.25, -0.15, 1);
      h.palm.set(-0.2, -1, 0);
      h.pole.set(0.4, -0.7, -0.8);
      h.spread(0.6);
      return true;
    },
  },
  /** Hands deep in the oilskin, and quiet, so as not to put anything up. */
  ingrid: {
    ...PLAIN,
    stride: 1.03,
    bounce: 0.6,
    roll: 0.7,
    keeps(S, h, s) {
      h.at.set(0.158 * S, 0.885 + 0.005 * s, 0.04 + 0.012 * s);
      h.fingers.set(-0.35 * S, -0.9, 0.15);
      h.palm.set(-0.45 * S, 0, -1);
      h.pole.set(0.9, -0.3, -0.8);
      h.spread(0.1);
      return true;
    },
  },
  /** Always late for something she has in the oven: short steps, plenty of them, and her elbows going. */
  delia: { ...PLAIN, stride: 0.8, wide: 1.25, swing: 0.9, bend: 0.75, roll: 1.7, bounce: 1.2, stoop: 0.04, splay: 0.16 },
};
