/* The currach: oars on wooden pins, water along the canvas, and gulls who have seen a pot come up before. */
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer } from './mixer';

interface Spot { x: number; y: number; z: number }

export class Currach {
  private nextLap = 0;
  private nextGull = 0;
  private nextSea = 0;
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

  /** On the beat, and how nearly. A perfect one rings, because the whole boat agrees about it. */
  bite(quality: number) {
    const { mixer } = this;
    const q = Math.min(1, Math.max(0, quality));
    mixer.play('pull', 0.16 + 0.2 * q, { rate: (1.1 + 0.2 * q) * this.vary(0.04), room: 0.08 });
    mixer.play('plop', 0.1 + 0.12 * q, { rate: 0.95 * this.vary(0.05), room: 0.1 });
    if (q < 0.6) mixer.play('splash', 0.12 * (1 - q), { rate: 1.5 * this.vary(0.1) });
  }

  /** The blade goes in sideways and the handle comes back to meet her. */
  crab() {
    const { mixer } = this;
    mixer.play('oar', 0.42, { rate: 0.82 * this.vary(0.05), pan: 0.35 });
    [0.09, 0.2, 0.27].forEach((delay, i) => mixer.play(i === 1 ? 'timber' : 'oar', 0.32 - 0.06 * i, { rate: (1.25 + 0.15 * i) * this.vary(0.08), pan: 0.4 - 0.3 * i, delay, room: 0.1 }));
    mixer.play('splash', 0.36, { rate: 1.15 * this.vary(0.08), delay: 0.05, pan: 0.5, room: 0.12 });
    for (let i = 0; i < 5; i++) mixer.play('drip', 0.13 - 0.015 * i, { rate: this.vary(0.3), delay: 0.5 + 0.12 * i * this.vary(0.4), pan: 0.4 });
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
    // In a real sea she climbs, and hangs, and comes down on it.
    if (t > this.nextSea && state.storm > 0.45) {
      const big = state.storm * this.vary(0.25), pan = rng() * 0.8 - 0.4;
      this.nextSea = t + (2.6 + 2.2 * rng()) * (1.3 - 0.4 * state.storm);
      mixer.play('timber', 0.2 * big, { rate: 0.7 * this.vary(0.12), pan: -pan, room: 0.06 });
      mixer.play('haul', 0.36 * big, { rate: 0.72 * this.vary(0.1), pan, delay: 0.35, room: 0.08 });
      // And some of it comes in.
      if (rng() < 0.6) mixer.play('splash', 0.2 * big, { rate: 1.5 * this.vary(0.12), pan, delay: 0.75 * this.vary(0.1), room: 0.05 });
    }
    // Not a night for gulls.
    if (t > this.nextGull && state.storm < 0.6) {
      const keen = t < this.hopeful;
      this.nextGull = t + (keen ? 1.4 + 2.6 * rng() : 9 + 14 * rng());
      const a = rng() * Math.PI * 2, d = keen ? 6 + 9 * rng() : 18 + 25 * rng(), p = state.player.position;
      mixer.place('gull', { x: p.x + Math.sin(a) * d, y: p.y + 7, z: p.z + Math.cos(a) * d }, { gain: keen ? 0.26 : 0.2, reach: 16, room: 0.2, rate: this.vary(0.08) });
    }
  }
}
