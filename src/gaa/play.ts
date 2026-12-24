import type * as THREE from 'three';

export type Sport = 'football' | 'hurling';

/** What the body is doing with the ball. The keeper's motion reads it; the practice writes it. */
export interface Play {
  sport: Sport;
  /**
   * address: standing over a ball. carry: running with it. kick: off the ground. punt: from the hands.
   * swing: from the hand with the hurley. lift: up off the grass and struck. cut: a sideline ball. cheer, rue: afterwards.
   * bowl: road bowling, underarm off a run, with the arm swung right round. It has no use for `sport`.
   */
  move: 'address' | 'carry' | 'kick' | 'punt' | 'swing' | 'lift' | 'cut' | 'cheer' | 'rue' | 'bowl';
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
