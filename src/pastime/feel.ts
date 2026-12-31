/** What a hit is felt as: a tap in the hand, on a phone or a gamepad that can, and nothing at all for anybody who has asked for less motion. */
import type { Input } from '../core/input';

/** Less movement of the picture: asked for on the device, or in the game's own menu. */
export let CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const setCalm = (on: boolean): void => void (CALM = on);

/** `ms` is how long, or for a score a short pattern: on, off, on. `strength`, 0 to 1, is only for a gamepad, as a phone has just the one. */
export function buzz(device: Input['device'], ms: number | number[], strength = 0.6): void {
  if (CALM) return;
  if (device === 'touch') {
    navigator.vibrate?.(ms);
    return;
  }
  if (device !== 'gamepad') return;
  const duration = typeof ms === 'number' ? ms * 2.5 : ms.reduce((a, b) => a + b, 0) * 1.5;
  const pad = navigator.getGamepads?.().find((p) => p?.vibrationActuator);
  void pad?.vibrationActuator
    ?.playEffect('dual-rumble', { duration, strongMagnitude: strength, weakMagnitude: strength * 0.6 })
    .catch(() => {});
}

/** For a score, and a longer one for a goal. */
export const SCORED = [24, 50, 34];
export const GOAL = [40, 60, 40, 60, 110];
