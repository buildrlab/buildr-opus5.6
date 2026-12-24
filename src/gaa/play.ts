import type * as THREE from 'three';

export type Sport = 'football' | 'hurling';

/** What the body is doing with the ball. The keeper's motion reads it; the practice writes it. */
export interface Play {
  sport: Sport;
  /**
   * address: standing over a ball. carry: running with it. kick: off the ground. punt: from the hands.
   * swing: from the hand with the hurley. lift: up off the grass and struck. cut: a sideline ball. cheer, rue: afterwards.
   * keep: in goal, on her toes. dive: at full stretch, `lean` over.
   * free, pass, tackle, block, pick: in a game, without the ball, or getting it or giving it.
   * bowl: road bowling, underarm off a run, with the arm swung right round. It has no use for `sport`.
   * vault: over a wall with a hand on `ball`, the top of it. `t` runs from 0 to 1.
   * dance: step dancing. `load` is the step (0 none, 1 left, 2 right, 3 up, 4 stamp), `t` is since it was struck and `power` the beat, 0..1.
   * fish: a rod in both hands. `power` is how far it has swung, 0 back .. 1 down, `load` the pull on it and `t` the lean, -1..1 (see src/fish/rod).
   * palm: handball. `ball` is where it is met, `load` the hand, 1 for the left and -1 for the right; long before that, waiting for it.
   * show: holding a catch across her in both hands. `load` is how heavy it is, 0..1.
   */
  move: 'address' | 'carry' | 'kick' | 'punt' | 'swing' | 'lift' | 'cut' | 'cheer' | 'rue' | 'bowl' | 'keep' | 'dive' | 'free' | 'pass' | 'tackle' | 'block' | 'pick' | 'vault' | 'dance' | 'fish' | 'show' | 'palm';
  /** Seconds from the moment boot or ash meets ball: negative before it. For the others, seconds since it began. */
  t: number;
  /** 0..1 how far the leg or the hurley is drawn back while the button is held. */
  load: number;
  /** 0..1 how hard. */
  power: number;
  /** Where the ball is, in the world. */
  ball: THREE.Vector3;
  /** Written by the body, in the world: where a carried ball sits, between the hands or on the hurley. */
  hold: THREE.Vector3;
  /** How far the whole body is over to one side, radians: positive to her right. Only for a dive. */
  lean?: number;
  /** Goes up by one for each toe-tap wanted. Left out, she taps it whenever she likes. */
  taps?: number;
}

/** Seconds from letting go of the button to contact. The poses are drawn to these. */
export const LEAD = { kick: 0.6, punt: 0.42, swing: 0.5, lift: 0.98, cut: 0.5 } as const;
export type Strike = keyof typeof LEAD;
/** When a lifted ball leaves the ground, seconds before it is struck. */
export const LIFT_AT = 0.62;
/** Where the ball is struck, in the body's own frame: x left, y up, z forward. */
export const MEET: Record<Strike, [number, number, number]> = {
  kick: [-0.1, 0.115, 0.46], punt: [-0.09, 0.44, 0.77], swing: [0.14, 0.605, 1.03], lift: [0.14, 0.605, 1.03], cut: [0.14, 0.05, 0.95],
};
/** Where a hurley meets the ball, metres from the top of the grip. */
export const SWEET = 0.79;
