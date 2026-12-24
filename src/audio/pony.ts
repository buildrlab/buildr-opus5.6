/* The pony under you: four feet, a pair of lungs and some old leather. */
import type { Rng } from '../core/rng';
import type { GameState, Surface } from '../core/types';
import type { Mixer } from './mixer';

/** What each ground is made of, as far as a hoof is concerned: a main sound and, for some, a little of another. */
const UNDER: Record<Surface, readonly [main: string, gain: number, also?: string, alsoGain?: number]> = {
  grass: ['hoof-grass', 0.31], heather: ['hoof-grass', 0.28, 'heather', 0.1], sand: ['hoof-sand', 0.32], shingle: ['hoof-sand', 0.23, 'shingle', 0.24],
  rock: ['hoof-rock', 0.44], wood: ['hoof-rock', 0.26, 'wood', 0.26], water: ['hoof-water', 0.27],
};
/** The feet are down there, not in your ear. */
const SIDES = [-0.1, 0.13, 0.08, -0.14] as const;

export class Saddle {
  /** Something a good deal bigger than a pony. */
  heavy = false;
  private foot = 0;
  private work = 0;
  private nextBreath = 0;
  private nextSnort = 0;
  private nextCreak = 0;

  constructor(private mixer: Mixer, private rng: Rng) {}

  private vary(by: number) { return 1 + (this.rng() * 2 - 1) * by; }

  step(surface: Surface, speed: number, weight = 1) {
    const { mixer } = this;
    const [main, gain, also, alsoGain] = UNDER[surface] ?? UNDER.grass;
    this.foot = (this.foot + 1) % 4;
    // Walking feet are placed; galloping ones are thrown. More of them each second, so each grows only a little.
    const push = Math.min(1.15, 0.55 + 0.05 * speed) * weight;
    const pan = SIDES[this.foot]!;
    const hard = main === 'hoof-rock';
    mixer.play(main, gain * push * this.vary(0.14), { rate: (hard ? 1.04 : 1) * (this.heavy ? 0.78 : 1) * (1 - 0.004 * speed) * this.vary(0.07), pan, room: hard ? 0.22 : 0.06, lowpass: 3500 + 700 * speed });
    if (also) mixer.play(also, alsoGain! * push, { rate: 0.85 * this.vary(0.08), pan });
  }

  private otherAt = 0;
  /** Somebody else's horse. A field of them is a drumming, not a count of feet, so most of the far ones go unheard. */
  other(at: { x: number; y: number; z: number }, surface: Surface, speed: number) {
    const { mixer } = this;
    const now = mixer.ac.currentTime, far = mixer.distance(at);
    if (now - this.otherAt < 0.06 + 0.0016 * far || far > 90) return;
    this.otherAt = now;
    const [main, gain] = UNDER[surface] ?? UNDER.grass;
    mixer.place(main, at, { gain: gain * Math.min(1.1, 0.5 + 0.05 * speed) * this.vary(0.2), reach: 13, room: 0.12, rate: (0.95 - 0.003 * speed) * this.vary(0.09) });
  }

  mount() {
    this.mixer.play('tack', 0.2, { rate: 0.9, delay: 0.25 });
    this.mixer.play('cloth', 0.2, { rate: 0.9, delay: 0.45 });
    this.mixer.play('tack', 0.16, { rate: 1.1, delay: 0.8 });
    this.mixer.play('whinny', 0.17, { delay: 1.05, rate: this.vary(0.05), room: 0.45, lowpass: 7000 });
    const now = this.mixer.ac.currentTime;
    this.work = 0;
    this.nextSnort = now + 9 + 6 * this.rng();
    this.nextCreak = now + 2;
  }

  dismount() {
    this.mixer.play('tack', 0.18, { rate: 1.05 });
    this.mixer.play('cloth', 0.18, { delay: 0.12 });
    this.mixer.play('nicker', 0.2, { delay: 0.9, rate: this.vary(0.06), room: 0.12 });
  }

  jump() {
    this.mixer.play('huff', 0.26, { rate: 0.75 });
    this.mixer.play('tack', 0.16, { rate: 1.2 });
  }

  /** Four feet and a rider arriving together, nearly. */
  land(surface: Surface, fall: number) {
    this.step(surface, 8, 1.1);
    const [main, gain] = UNDER[surface] ?? UNDER.grass;
    this.mixer.play(main, gain * 1.1, { delay: 0.055, rate: 0.93, pan: 0.1 });
    this.mixer.play('land', Math.min(0.4, 0.08 + 0.03 * fall), { rate: 0.85 });
    this.mixer.play('huff', 0.2, { delay: 0.09, rate: 0.8 });
  }

  /** Every frame. */
  update(state: GameState, dt: number) {
    const { player } = state;
    if (!player.riding) return;
    const { mixer, rng } = this;
    const now = mixer.ac.currentTime;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    // Effort builds over a dozen seconds and takes longer to leave.
    const effort = Math.min(1, speed / 13) ** 1.6;
    this.work += (effort - this.work) * Math.min(1, dt / (effort > this.work ? 6 : 11));
    if (now > this.nextBreath) {
      // At speed a horse has no choice but to breathe once a stride.
      const every = speed > 6.2 ? 1 / (speed > 10.5 ? 1.7 + 0.045 * speed : 1.45 + 0.035 * speed) : 2.6 - 1.7 * this.work;
      this.nextBreath = now + every * (speed > 6.2 ? 1 : this.vary(0.12));
      const loud = 0.02 + 0.13 * this.work;
      mixer.play('huff', loud * this.vary(0.2), { rate: (0.72 + 0.3 * effort) * this.vary(0.05), pan: 0.05, lowpass: 2200 + 3500 * this.work });
    }
    if (now > this.nextCreak) {
      this.nextCreak = now + (speed > 0.5 ? 0.9 + 1.6 * rng() : 4 + 6 * rng());
      mixer.play('tack', (speed > 6 ? 0.045 : 0.07) * this.vary(0.3), { rate: this.vary(0.18), pan: 0.2 * (rng() - 0.5) });
    }
    if (now > this.nextSnort) {
      this.nextSnort = now + 15 + 20 * rng();
      if (speed < 9) mixer.play(rng() < 0.75 ? 'snort' : 'nicker', 0.2, { rate: this.vary(0.08), pan: 0.1, room: 0.12 });
      // Pulled up after a long run: once more, straight away.
      if (speed < 1 && this.work > 0.4) this.nextSnort = now + 4;
    }
  }
}
