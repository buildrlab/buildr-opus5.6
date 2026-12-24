/** Striking a ball with the open hand: where the hands, back and feet go. She and whoever she plays are both posed from this. */
import { clamp, lerp, smooth } from '../core/math';

const ease = (a: number, b: number, t: number): number => smooth(clamp((t - a) / (b - a)));

export interface Palm {
  /** How far each hand obeys: the one that strikes, and the other. */
  hit: number;
  off: number;
  /** In the body's frame: x to the left, y up, z ahead. */
  hand: [number, number, number];
  other: [number, number, number];
  pitch: number;
  /** Shoulders against hips, positive to the left. */
  twist: number;
  turn: number;
  /** How far the hips drop. */
  drop: number;
  /** How far the foot across from the hand steps out. */
  step: number;
  /** On the balls of the feet, waiting. 0..1. */
  ready: number;
}
export const palm: Palm = { hit: 0, off: 0, hand: [0, 0, 0], other: [0, 0, 0], pitch: 0, twist: 0, turn: 0, drop: 0, step: 0, ready: 0 };

/** Where the ball is met, on the side of the hand that meets it. */
export const REACH = { x: 0.56, z: 0.46 };
/** When the arm starts back, seconds before the ball is met. */
export const WIND = 0.42;

/**
 * `t` is seconds from meeting the ball, negative before it. `side` is 1 for the left hand. `x`, `y`, `z` is the ball when it
 * is met, in the body's frame. `still` is 1 when standing.
 */
export function strike(t: number, side: 1 | -1, x: number, y: number, z: number, power: number, still: number): Palm {
  const on = ease(-WIND, -0.2, t) * (1 - ease(0.2, 0.46, t));
  const back = ease(-WIND, -0.12, t);
  const whip = ease(-0.1, 0.012, t);
  const past = ease(0, 0.17, t);
  const cy = clamp(y, 0.2, 2.05);
  const cx = clamp(x * side, 0.1, 0.85);
  const cz = clamp(z, 0.12, 0.75);
  const down = clamp((1 - cy) / 0.75);
  const over = clamp((cy - 1.35) / 0.5);
  const far = 0.8 + 0.2 * power;
  // Back behind the shoulder, through the ball, and on across her.
  const windX = lerp(0.62, 0.36, over);
  const windY = lerp(lerp(cy + 0.24, 1.1, 0.35), 1.72, over);
  const windZ = -0.42 * far;
  let hx = lerp(0.34, windX, back);
  let hy = lerp(1.05, windY, back);
  let hz = lerp(0.2, windZ, back);
  hx = lerp(hx, cx, whip);
  hy = lerp(hy, cy, whip) - 0.1 * Math.sin(Math.PI * whip) * (1 - over);
  hz = lerp(hz, cz, whip);
  hx = lerp(hx, -0.16, past);
  hy = lerp(hy, lerp(Math.min(1.5, cy + 0.42), 0.95, over), past);
  hz = lerp(hz, 0.5, past);
  const P = palm;
  P.hit = on;
  P.hand[0] = hx * side;
  P.hand[1] = hy;
  P.hand[2] = hz;
  // The other goes out in front, then gets out of the way.
  P.other[0] = -side * lerp(0.26, 0.42, whip);
  P.other[1] = lerp(1.2, 1.0, whip);
  P.other[2] = lerp(0.42, -0.08, whip);
  P.off = on * 0.9;
  const coil = back * (1 - whip) * 0.85 * far - past * 0.55;
  P.twist = side * coil * on;
  P.turn = side * coil * 0.45 * on;
  P.pitch = on * (0.08 + 0.62 * down * down - 0.12 * over * (1 - whip) + 0.16 * past);
  P.drop = on * (0.03 + 0.3 * down * down) - 0.06 * over * whip * on;
  P.step = on * lerp(0.1, 0.34, whip) * (0.6 + 0.4 * down);
  P.ready = (1 - on) * still;
  return P;
}
