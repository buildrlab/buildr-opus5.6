/* The currach: oars on wooden pins, water along the canvas, and gulls who have seen a pot come up before. */
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer } from './mixer';

interface Spot { x: number; y: number; z: number }

export class Currach {
  private nextLap = 0;
  private nextGull = 0;
  /** Gulls stay interested for a while after a pot. */
  private hopeful = 0;

  constructor(private mixer: Mixer, private rng: Rng) {}

  private vary(by: number) { return 1 + (this.rng() * 2 - 1) * by; }

  launch() {
    this.mixer.play('shingle', 0.4, { rate: 0.62 });
    this.mixer.play('timber', 0.26, { rate: 1.2, delay: 0.15, room: 0.1 });
    this.mixer.play('water', 0.4, { rate: 0.62, delay: 0.5 });
    this.mixer.play('splash', 0.16, { rate: 0.8, delay: 0.75, room: 0.1 });
  }

  stroke(effort: number) {
    const { mixer } = this;
    const hard = 0.55 + 0.45 * Math.min(1, effort);
    // Two pins, two oars, and nobody has ever got both to knock at once.
    mixer.play('oar', 0.24 * hard, { rate: this.vary(0.05), pan: -0.4 });
    mixer.play('oar', 0.21 * hard, { rate: 1.07 * this.vary(0.05), pan: 0.4, delay: 0.02 + 0.03 * this.rng() });
    mixer.play('pull', 0.25 * hard, { rate: (0.9 + 0.15 * effort) * this.vary(0.06), delay: 0.05 });
    // The blades come out, and let go of what they were holding.
    for (let i = 0; i < 4; i++) mixer.play('drip', (0.12 - 0.02 * i) * this.vary(0.3), { rate: 1.1 * this.vary(0.25), pan: i % 2 ? 0.6 : -0.6, delay: 1 + 0.11 * i * this.vary(0.4) });
  }

  pot(at: Spot, found: boolean) {
    const { mixer } = this;
    mixer.place('timber', at, { gain: 0.24, reach: 9, rate: 1.4, room: 0.08 });
    mixer.place('splash', at, { gain: 0.42, reach: 9, rate: 0.85 * this.vary(0.05), room: 0.12, delay: 0.25 });
    for (let i = 0; i < 9; i++) mixer.place('drip', at, { gain: 0.3 - 0.025 * i, reach: 8, rate: this.vary(0.3), room: 0.1, delay: 0.6 + 0.13 * i * this.vary(0.3) });
    if (found) { this.hopeful = mixer.ac.currentTime + 40; this.nextGull = mixer.ac.currentTime + 1.6; }
  }

  land() {
    this.mixer.play('water', 0.34, { rate: 0.7 });
    this.mixer.play('shingle', 0.5, { rate: 0.58, delay: 0.25 });
    this.mixer.play('timber', 0.3, { rate: 1.05, delay: 0.4, room: 0.1 });
  }

  /** Every frame. */
  update(state: GameState) {
    const { boat } = state.player;
    if (!boat) return;
    const { mixer, rng } = this;
    const t = mixer.ac.currentTime;
    if (t > this.nextLap) {
      // Slower water slaps; faster water runs.
      const way = Math.min(1, Math.abs(boat.speed) / 3);
      this.nextLap = t + (1.5 - 0.95 * way) * this.vary(0.4);
      mixer.play('lap', (0.1 + 0.1 * way) * this.vary(0.25), { rate: (0.8 + 0.35 * way) * this.vary(0.12), pan: rng() * 1.2 - 0.6 });
    }
    if (t > this.nextGull) {
      const keen = t < this.hopeful;
      this.nextGull = t + (keen ? 1.4 + 2.6 * rng() : 9 + 14 * rng());
      const a = rng() * Math.PI * 2, d = keen ? 6 + 9 * rng() : 18 + 25 * rng(), p = state.player.position;
      mixer.place('gull', { x: p.x + Math.sin(a) * d, y: p.y + 7, z: p.z + Math.cos(a) * d }, { gain: keen ? 0.26 : 0.2, reach: 16, room: 0.2, rate: this.vary(0.08) });
    }
  }
}
