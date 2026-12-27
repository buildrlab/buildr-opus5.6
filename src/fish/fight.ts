/** A fish on a line. It runs, she gives; it tires, she winds. No drawing in here. */
import { clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Kind } from './kinds';

const LINE = 70;
const HOME = 4;

export class Fight {
  /** 0..1, and the line parts a moment after 1. */
  tension = 0.4;
  /** What is left in it, 1..0. */
  wind = 1;
  running = false;
  /** Which way it is heading: -1 to her right, 1 to her left. */
  side: 1 | -1;
  /** How far round it has gone from straight out, in radians, left positive. */
  round = 0;
  /** Set for one step when it comes out of the water. */
  leapt = false;
  private left: number;
  private turnIn = 1.4;
  private over = 0;
  private slack = 0;
  /** Heavier than most of its kind pulls harder than most of its kind. */
  private pull: number;

  constructor(readonly kind: Kind, size: number, public out: number, private random: Rng, private help = 0) {
    this.pull = kind.power * (0.85 + 0.3 * size) * (1 - 0.13 * help);
    this.side = random() < 0.5 ? 1 : -1;
    this.running = kind.id !== 'boot';
    this.left = random.range(1, 1.8);
  }

  /** `lean` is the rod: 1 to her left. Returns how it ended, or null while it hasn't. */
  step(dt: number, reeling: boolean, lean: number): 'landed' | 'snapped' | 'slipped' | null {
    const { kind, random } = this;
    this.leapt = false;
    this.left -= dt;
    if (this.left <= 0 && kind.id !== 'boot') {
      // Shorter runs and longer rests as it tires, and one last dash near the rocks.
      this.running = !this.running && this.wind > 0.06;
      this.left = this.running ? random.range(0.9, 1.5) + 1.2 * this.wind : random.range(1.1, 1.9) + 1.6 * (1 - this.wind);
      if (this.running && kind.leaps && random() < 0.6) this.leapt = true;
    }
    this.turnIn -= dt;
    if (this.turnIn <= 0) {
      this.turnIn = random.range(1.8, 3.6);
      this.side = Math.abs(this.round) > 0.55 ? (this.round > 0 ? -1 : 1) : this.side === 1 ? -1 : 1;
    }
    // Rod the opposite way to the fish turns its head; the same way lets it go on.
    const against = kind.id === 'boot' ? 0 : -lean * this.side;
    const strength = this.pull * (0.35 + 0.65 * Math.sqrt(this.wind)) * (this.running ? 1 : 0.42);
    const want = (reeling ? 0.36 + strength * 1.22 : strength * 0.46) * (1 - 0.24 * against);
    this.tension = damp(this.tension, want, want > this.tension ? 3.6 : 4.4, dt);
    this.wind = clamp(this.wind - (dt / kind.wind) * (0.2 + 0.8 * this.tension) * (1 + 0.5 * Math.max(0, against)));
    this.out += (reeling ? -2.9 * (1 - 0.92 * clamp(strength)) : strength * (this.running ? 3.1 : 0.5)) * dt;
    // One that is done in comes in on the swell by itself, for whoever has lost a few.
    if (!this.running) this.out -= 1.1 * this.help * (1 - this.wind) * dt;
    this.round = clamp(this.round + this.side * strength * 0.34 * dt * (1 - 0.7 * Math.max(0, against)), -0.8, 0.8);
    if (this.out < 9) this.round = damp(this.round, 0, 0.6, dt);

    this.over = this.tension > 0.97 ? this.over + dt : Math.max(0, this.over - dt * 2);
    this.slack = this.tension < 0.075 ? this.slack + dt : 0;
    if (this.over > 0.32 + 0.3 * this.help || this.out > LINE) return 'snapped';
    if (this.slack > 3.2 + 3 * this.help) return 'slipped';
    return this.out < HOME ? 'landed' : null;
  }
}
