/** The shoot-out: five each against the islanders, then sudden death. Who is ahead, what their taker means to do, and her dive. */
import { clamp, lerp, smooth } from '../core/math';
import type { Rng } from '../core/rng';
import type { Result } from './score';

const FIVE = 5;
/** Seconds from the first step of a taker's run to boot on ball. */
export const RUN_UP = 1.3;
/** A dive this long before the ball is struck is seen, and usually punished. */
const TOO_SOON = 0.3;
/** Seconds from the push to full stretch. */
const STRETCH = 0.44;
/** And how long she hangs there before coming down. */
const HANG = 0.17;
/** Feet to fingertips, arms up. */
const TALL = 1.98;

const scored = (list: Result[]) => list.filter((r) => r === 'goal').length;

export class Duel {
  readonly hers: Result[] = [];
  readonly theirs: Result[] = [];
  /** An islander is on the ball and she is in goal. */
  away = false;

  get score(): [number, number] {
    return [scored(this.hers), scored(this.theirs)];
  }
  get sudden(): boolean {
    return this.hers.length >= FIVE && this.theirs.length >= FIVE;
  }

  /** 1 if she has won, -1 if they have, 0 while it can still go either way. */
  get won(): 1 | -1 | 0 {
    const [h, t] = this.score;
    if (this.sudden) return this.hers.length !== this.theirs.length || h === t ? 0 : h > t ? 1 : -1;
    if (h > t + Math.max(0, FIVE - this.theirs.length)) return 1;
    if (t > h + Math.max(0, FIVE - this.hers.length)) return -1;
    return 0;
  }
}

/** What a taker has in mind. Across is metres to the left of the goal's middle, as the field has it. */
export interface Shot {
  x: number;
  y: number;
  speed: number;
  /** Seconds stood over the ball before the run. */
  wait: number;
  /** Where the eyes go beforehand, -1..1. Not always honest. */
  glance: number;
  /** Where the hips point as the foot comes down, -1..1. Always honest. */
  hips: number;
}

export function plan(rng: Rng, round: number): Shot {
  const middle = rng() < 0.14;
  const side = rng() < 0.5 ? -1 : 1;
  const stray = !middle && rng() < 0.07;
  const x = middle ? (rng() - 0.5) * 0.7 : side * (stray ? 3.45 + rng() * 0.5 : 1.5 + 1.5 * Math.pow(rng(), 0.75));
  const honest = rng() < 0.78 ? 1 : -1;
  return {
    x,
    y: 0.25 + 1.65 * rng() * rng() + (middle ? 0.5 : 0),
    speed: 17.5 + Math.min(round, 6) * 0.6 + rng() * 3.5,
    wait: 1.5 + rng() * 1.1,
    glance: middle ? 0 : side * honest,
    hips: clamp(x / 2.4, -1, 1),
  };
}

/** Her in goal. x is in the field's frame: she faces out, so her left is towards -x. */
export class Dive {
  /** -1, 0 or 1: which way, once she has gone. */
  way = 0;
  gone = false;
  t = 0;
  /** How long she had been going when the ball got to her, and the height her hands were for. */
  met = 0;
  hand = 0;
  private lean = 0;
  private shift = 0;
  private lift = 0;

  reset(): void {
    this.way = this.t = this.met = 0;
    this.gone = false;
  }

  /**
   * `before` is seconds until the kick, negative once it is struck. `high` is the height she chose, if she had the choice.
   * Returns true if the taker saw it coming.
   */
  go(way: number, before: number, shot: Shot, high?: number): boolean {
    if (this.gone) return false;
    this.gone = true;
    this.way = way;
    this.t = 0;
    const early = before > TOO_SOON;
    // She goes for the ball if it is on her side, and otherwise for where it might have been.
    const right = Math.sign(shot.x) === way && Math.abs(shot.x) > 0.4;
    const x = right ? clamp(Math.abs(shot.x), 1.2, 2.62) : 2.2;
    // Her own choice of height, leaning a little to where the ball really is.
    const best = right ? clamp(shot.y, 0.3, 2.1) : 0.8;
    const y = high === undefined ? best : right ? lerp(high, best, 0.4) : high;
    this.hand = y;
    this.lean = lerp(1.4, 0.95, smooth(clamp((y - 0.4) / 1.6)));
    this.shift = x - TALL * Math.sin(this.lean);
    // Too near to need a full dive: less of a lean, from where she stands.
    if (this.shift < 0.15) {
      this.shift = 0.15;
      this.lean = Math.asin(clamp((x - 0.15) / TALL, 0, 1));
    }
    this.lift = Math.max(0.12, y - TALL * Math.cos(this.lean));
    return early;
  }

  update(dt: number): void {
    if (this.gone) this.t += dt;
  }

  /** 0..1 out to full stretch. */
  private get out(): number {
    return this.way ? Math.sin(clamp(this.t / STRETCH) * Math.PI * 0.5) : 0;
  }
  /** 0..1 back on her feet. */
  get risen(): number {
    return smooth(clamp((this.t - 1.35) / 0.65));
  }
  /** How far over she is, radians, towards +x. */
  get tilt(): number {
    const land = smooth(clamp((this.t - STRETCH - HANG) / 0.28));
    return this.way * lerp(this.lean * this.out, 1.46, land * Math.abs(this.way)) * (1 - this.risen);
  }
  get x(): number {
    return this.way * (this.shift * this.out + 0.16 * smooth(clamp((this.t - STRETCH - HANG) / 0.35)));
  }
  get y(): number {
    if (!this.way) return 0;
    const land = clamp((this.t - STRETCH - HANG) / 0.28);
    return lerp(this.lift * this.out, 0.13, land * land) * (1 - this.risen);
  }
  /** Lying, or getting up. */
  get down(): boolean {
    return this.way !== 0 && this.t < 2;
  }

  /** Metres from a ball at (x, y) to the nearest of her, hips to fingertips. Below nothing, she has it. */
  gap(x: number, y: number): number {
    const s = Math.sin(this.tilt);
    const c = Math.cos(this.tilt);
    const [dx, dy] = [x - this.x, y - this.y];
    // Standing, her hands reach a little to either side.
    const along = clamp(dx * s + dy * c, 0.15, this.way ? TALL : 2.15);
    return Math.hypot(dx - s * along, dy - c * along) - (this.way ? 0.33 : 0.6);
  }
}
