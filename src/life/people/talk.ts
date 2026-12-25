/** A mouth in time with the voice: the same syllables that are heard, as shapes for the lips. */
import type { Random } from '../../audio/dsp';
import { VOICES, speak, type Voice } from '../../audio/speech';
import type { Syllable, Vowel } from '../../audio/throat';
import type { AnyId } from '../../story/people';
import { clamp, damp, smooth } from '../rig';
import { Manner } from './manner';

/** For each vowel: how far the jaw drops, how round the lips go, and how wide. */
const SHAPE: Record<Vowel, readonly [number, number, number]> = {
  a: [0.95, 0, 0.25],
  e: [0.58, 0, 0.55],
  i: [0.3, 0, 0.95],
  o: [0.66, 0.75, 0],
  u: [0.42, 1, 0],
  uh: [0.46, 0.1, 0.1],
};
/** The voice takes this long to be made, and to draw its breath. */
const LATE = 0.2;

/** Nobody hears hers; it is only for her lips. */
export const HERSELF: Voice = { ...VOICES.grainne, tempo: 5.6 };

/** Whoever has no voice of their own yet has the lips of somebody who has. */
const voiceOf = (who: AnyId): Voice => (VOICES as Partial<Record<AnyId, Voice>>)[who] ?? VOICES.packie;

export class Talk {
  /** 0..1 each. */
  open = 0;
  round = 0;
  wide = 0;
  /** Rises on the words that matter. */
  stress = 0;
  /** True for the one frame in which a phrase has ended. */
  paused = false;
  /** What the head and hands do with it. */
  readonly manner = new Manner();
  private line: Syllable[] = [];
  private i = 0;
  private t = 0;

  start(who: AnyId | Voice, text: string, rnd: Random, lively = 0.6): void {
    this.line = speak(text, typeof who === 'string' ? voiceOf(who) : who, rnd, 1.1 + text.length * 0.052);
    this.i = 0;
    this.t = -LATE;
    this.manner.start(text, this.line, rnd, lively);
  }
  stop(): void {
    this.line.length = 0;
    this.manner.stop();
  }
  get on(): boolean {
    return this.i < this.line.length;
  }

  step(dt: number): void {
    this.t += dt;
    this.paused = false;
    const { line } = this;
    while (this.i < line.length && this.t >= line[this.i].at + line[this.i].length) {
      this.i++;
      const next = line[this.i];
      if (!next || next.at > this.t + 0.1) this.paused = true;
    }
    const s = line[this.i];
    let open = 0;
    let round = 0;
    let wide = 0;
    let stress = 0;
    if (s && this.t >= s.at) {
      const u = clamp((this.t - s.at) / s.length);
      const [a, b] = [SHAPE[s.vowel], SHAPE[s.to ?? s.vowel]];
      const k = smooth(0.35, 0.8, u);
      // Lips meet for a b or an m, and come near it between any two syllables.
      const shut = s.on === 'b' || s.on === 'm';
      const rise = shut ? smooth(0.1, 0.34, u) : 0.12 + 0.88 * smooth(0, 0.32, u);
      const fall = s.end === 'm' ? smooth(0.92, 0.68, u) : 0.1 + 0.9 * smooth(1, 0.58, u);
      open = (a[0] + (b[0] - a[0]) * k) * rise * fall * (0.5 + 0.65 * s.force);
      round = a[1] + (b[1] - a[1]) * k;
      wide = (a[2] + (b[2] - a[2]) * k) * rise;
      stress = clamp((s.force - 0.72) * 4) * Math.sin(Math.PI * u);
    }
    this.open = damp(this.open, open, 42, dt);
    this.round = damp(this.round, round, 20, dt);
    this.wide = damp(this.wide, wide, 20, dt);
    this.stress = damp(this.stress, stress, 14, dt);
    this.manner.step(dt, this.stress);
  }
}
