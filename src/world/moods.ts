import type { Ctx, GameState } from '../core/types';
import { clamp, lerp, smooth } from './noise';

export type Mood = 'mist' | 'shower' | 'aurora' | 'snow';
/** Seconds to come on, to stay at the least and at the most, and to go. */
const SPAN: Record<Mood, [number, number, number, number]> = { mist: [40, 45, 75, 48], shower: [9, 32, 50, 16], aurora: [22, 90, 160, 26], snow: [14, 70, 120, 20] };

/**
 * Weather worth stopping for. Now and then, when the hour is right and no storm is about, sea mist
 * rolls in and burns off again, a shower crosses in full sun, or the northern lights come out.
 * It runs by itself; `hold` keeps it away, `ask` brings one on.
 */
export class Moods {
  /** 0..1, how much of each there is now */
  mist = 0; shower = 0; aurora = 0; snow = 0;
  /** 0..1 how wet the ground still is after a shower */
  wet = 0;
  /** While true nothing new begins, and what there is goes */
  hold = false;
  /** The same, kept by the look of the day (looks.ts), which has weather of its own */
  quiet = false;
  /** 0..1, for Christmas Eve itself: snow over everything, down to the shore. */
  deep = 0;
  /** Mist: how far it has come in over the island (0..1) and how far it has burned off (0..1) */
  come = 0; burn = 0;
  /** What is on, or null */
  now: Mood | null = null;
  private age = 0; private stay = 0; private gap = 50; private last: Mood | null = null; private left = -1; private asked = false;
  private r: () => number;
  constructor(ctx: Ctx) { this.r = ctx.rng('world/moods'); }

  /** Start one now, or with null let the one there is end */
  ask(m: Mood | null) { if (m) { this.begin(m); this.asked = true; } else this.finish(); }
  /** For stills: one of them, this far along (0..1 coming, 1 there, 1..2 going) */
  pose(m: Mood, at = 1) { this.begin(m); this.asked = true; const s = SPAN[m]; this.stay = 1e9; this.age = at <= 1 ? at * s[0] : 0; if (at > 1) { this.finish(); this.age = (at - 1) * s[3]; } }

  /** Whether what is on is already on its way out */
  get going() { return this.left >= 0; }

  private begin(m: Mood) { const s = SPAN[m]; this.now = this.last = m; this.age = 0; this.left = -1; this.asked = false; this.stay = lerp(s[1], s[2], this.r()); }
  private finish() { if (this.now && this.left < 0) { this.left = this.now === 'mist' ? 1 : Math.min(1, this.age / SPAN[this.now][0]); this.age = 0; } }

  private suits(m: Mood, day: number, christmas: boolean) {
    if (m === 'snow') return christmas;
    return m === 'mist' ? day > 0.255 && day < 0.42 : m === 'shower' ? !christmas && day > 0.30 && day < 0.72 : day > 0.80 || day < 0.19;
  }

  update(dt: number, state: GameState) {
    const day = ((state.dayTime % 1) + 1) % 1, calm = state.storm < 0.3 && state.finale < 0.01 && !state.cinematic, yule = !!state.christmas;
    if (!this.now) {
      // the calm has to last a while before anything comes of it
      if (calm && !this.hold && !this.quiet) this.gap -= dt;
      if (yule && this.last === null) this.gap = Math.min(this.gap, 14); // it is Christmas: no long wait
      if (this.gap <= 0 && !this.quiet) {
        const can = (['mist', 'shower', 'aurora', 'snow'] as Mood[]).filter((m) => this.suits(m, day, yule)), other = can.filter((m) => m !== this.last), from = other.length ? other : can;
        if (from.length) this.begin(yule && this.last === null ? 'snow' : from[Math.floor(this.r() * from.length)]);
        this.gap = lerp(110, 230, this.r());
      }
    }
    const m = this.now;
    let k = 0;
    if (m) {
      const s = SPAN[m];
      this.age += dt;
      if (this.left < 0) {
        k = clamp(this.age / s[0], 0, 1);
        if (this.age > s[0] + this.stay || (!this.asked && (this.hold || this.quiet || state.storm > 0.42 || !this.suits(m, day, yule)))) this.finish();
      }
      if (this.left >= 0) {
        k = this.left * (1 - clamp(this.age / s[3], 0, 1));
        if (this.age >= s[3]) { this.now = null; k = 0; }
      }
    }
    if (m === 'mist') {
      if (this.left < 0) { this.come = k; this.burn = 0; } else this.burn = 1 - k;
      this.mist = this.now ? smooth(0, 0.35, this.come) * smooth(1, 0.35, this.burn) : 0;
    } else this.mist = 0;
    this.shower = m === 'shower' ? smooth(0, 1, k) : 0;
    this.aurora = m === 'aurora' ? smooth(0, 1, k) * (1 - clamp((state.storm - 0.12) / 0.3, 0, 1)) : 0;
    this.snow = m === 'snow' ? smooth(0, 1, k) : 0;
    this.wet = this.shower > 0.3 ? Math.min(1, this.wet + dt / 14) : Math.max(0, this.wet - dt / 70);
  }
}
