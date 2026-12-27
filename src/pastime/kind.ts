/** For whoever is finding a game hard, or has stopped playing it. Shared by the island's games, and none of them ever mentions it. */
import type { Input } from '../core/input';
import { even } from '../game/form';
import './sure';

/** Seconds of nothing before she is told in plain words what to do, and before the game is put away for her. */
const HINT = 16;
const GONE = 100;
const MOST = 3;

let stirs = 0;
for (const name of ['keydown', 'pointerdown', 'touchmove'] as const)
  addEventListener(name, () => stirs++, { capture: true, passive: true });

/** How long since anything was done. */
export class Still {
  private t = 0;
  private stirs = 0;
  private held = '';

  reset(): void {
    this.t = 0;
  }
  /** Once a frame, while there is something to be done. */
  update(dt: number, input: Input): void {
    // A button held down for ever is nobody playing. Pressing it is, and so is letting go.
    const held = `${input.useHeld}${input.jumpHeld}${input.shield}`;
    const { move, look } = input;
    const busy = Math.hypot(move.x, move.y) > 0.3 || Math.hypot(look.x, look.y) > 0.002 || held !== this.held || stirs !== this.stirs;
    this.held = held;
    this.stirs = stirs;
    this.t = busy ? 0 : this.t + dt;
  }
  /** Time for a plain hint. */
  get wondering(): boolean {
    return this.t > HINT;
  }
  /** Nobody is there. On Pattern Day the string of games waits for her. */
  get gone(): boolean {
    return this.t > GONE && !even.on;
  }
}

/** How much help is owed after going badly, 0 to 3. It goes again as soon as things go well. */
export class Kind {
  private owed: number;
  constructor(private key: string) {
    this.owed = 0;
    try {
      this.owed = Math.min(MOST, Math.max(0, Number(localStorage.getItem(`${key}:kind`)) || 0));
    } catch {
      /* storage is off */
    }
  }
  get help(): number {
    return even.on ? 0 : this.owed;
  }
  /** After a go that was finished. */
  went(how: 'badly' | 'so-so' | 'well'): void {
    if (even.on || how === 'so-so') return;
    this.owed = how === 'well' ? 0 : Math.min(MOST, this.owed + 1);
    try {
      localStorage.setItem(`${this.key}:kind`, String(this.owed));
    } catch {
      /* it holds for this visit */
    }
  }
}
