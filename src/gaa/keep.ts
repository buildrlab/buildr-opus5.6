/** "Keep goal": five penalties at her. Where she means to dive, and what Gráinne has to say about it. */
import type { Input } from '../core/input';
import { clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';

export const KEEP = 'keep';
export const SHOTS = 5;
/** Short of the ball by this much, her fingertips still turn it round the post. Metres. */
export const FINGERTIP = 0.13;
/** A save this close to the end of her reach is a fingertip one too. */
export const NEARLY = 0.09;

/** As far as her hands will go, across and up. */
const WIDE = 2.62;
const LOW = 0.35;
const HIGH = 1.95;

/** The spot in the goal her hands will go for, in the field's frame: she faces out, so her right is towards +x. */
export class Reach {
  x = 0;
  y = 0.9;
  private flick = { x: 0, y: 0 };

  reset(): void {
    this.x = this.flick.x = this.flick.y = 0;
    this.y = 0.9;
  }

  /** Moves it. Returns true when the thumb or hand itself says go: a flick across the glass needs no button. */
  steer(dt: number, { move, look, device }: Input): boolean {
    // Held keys and the stick go straight there, and it stays when they are let go.
    if (Math.abs(move.x) > 0.25) this.x = damp(this.x, clamp(move.x * 1.15, -1, 1) * WIDE, 13, dt);
    if (Math.abs(move.y) > 0.3) this.y = damp(this.y, move.y > 0 ? HIGH : LOW, 11, dt);
    if (device === 'touch') {
      const fade = Math.exp(-dt * 9);
      this.flick.x = this.flick.x * fade - look.x;
      this.flick.y = this.flick.y * fade + look.y;
      if (Math.abs(this.flick.x) < 0.1) return false;
      this.x = Math.sign(this.flick.x) * WIDE;
      const slope = this.flick.y / Math.abs(this.flick.x);
      this.y = clamp(0.9 + slope * 1.3, LOW, HIGH);
      return true;
    }
    this.x = clamp(this.x - look.x * 8, -WIDE, WIDE);
    this.y = clamp(this.y + look.y * 7, LOW, HIGH);
    return false;
  }

  /** -1, 0 or 1. In the middle she stands her ground. */
  get way(): number {
    return Math.abs(this.x) < 0.55 ? 0 : Math.sign(this.x);
  }
}

const SAID = {
  saved: ['Ah, you read that.', 'I told you where it was going, did I?', 'Lucky. Do it again.', 'That was going in. It was going in!'],
  tipped: ['With your fingernails!', 'Show me those hands.', 'My great-grandfather would have broken a window over that.'],
  goal: [
    'Keep your eye on the hips, not the face.',
    'Too easy. Stay on your feet longer.',
    'I was looking the other way. That was a trick.',
    'Watch my foot come down, then go.',
  ],
};

export class Banter {
  private last = '';
  /** Something for Gráinne to say, never the same thing twice running. */
  pick(what: keyof typeof SAID, rng: Rng): string {
    const list = SAID[what].filter((l) => l !== this.last);
    return (this.last = list[Math.floor(rng() * list.length)]);
  }
}
