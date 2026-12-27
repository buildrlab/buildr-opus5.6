/** How long after a light comes on her hand comes down. Some are quick and some are not, so the light comes on that much sooner. One pair of hands for all of the island's games. */
import { even } from '../game/form';

const KEY = 'skerrylight:hands';
const MOST = 0.5;
/** Near enough to right that there is nothing to learn from it. */
const FINE = 0.07;

let lag = 0;
try {
  lag = Math.min(MOST, Math.max(0, Number(localStorage.getItem(KEY)) || 0));
} catch {
  /* storage is off */
}

export const hands = {
  /** Seconds before the moment that a light should say it. The same for everybody on Pattern Day. */
  get lead(): number {
    return even.on ? 0 : lag;
  },
  /** She followed a light, `off` seconds from the moment itself, late being positive. */
  pressed(off: number): void {
    if (even.on || Math.abs(off) < FINE) return;
    lag = Math.min(MOST, Math.max(0, lag + 0.6 * Math.max(-0.4, Math.min(0.6, off))));
    try {
      localStorage.setItem(KEY, lag.toFixed(3));
    } catch {
      /* it holds for this visit */
    }
  },
};
