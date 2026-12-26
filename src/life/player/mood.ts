/**
 * What somebody feels, as it shows. A feeling is a handful of small pulls that arrive at their own speeds, over whatever
 * else the face is doing: it never stops the lips from speaking or the eyes from blinking. With no feeling set, nothing here moves.
 */
import { clamp, damp, lerp, smooth } from '../rig';
import type { Mood } from '../../core/types';
import type { Cue, Score } from './acting';
import type { Morphs } from './eyes';

export interface Show {
  /** How pleased they look, in place of what they looked before. */
  glad: number;
  /** Moves of the skin, as in head.ts. */
  lift: number;
  knit: number;
  grieve: number;
  fall: number;
  press: number;
  draw: number;
  sneer: number;
  squint: number;
  /** Lips parted. */
  open: number;
  /** The upper lid: below 0 it is drawn up off the eye, above 0 it hangs. */
  lid: number;
  /** Tears that do not fall: red rims, and a wet edge that shines. */
  cry: number;
  /** The chin on its way down, in radians, and the shoulders, in metres: up to the ears or sunk. */
  bow: number;
  shoulders: number;
  /** How much of the time they cannot look at whoever it is, and how far down they look instead of aside. */
  away: number;
  down: number;
  /** How often they blink and look away, against the ordinary. */
  haste: number;
}

const CALM: Show = {
  glad: 0.3,
  lift: 0,
  knit: 0,
  grieve: 0,
  fall: 0,
  press: 0,
  draw: 0,
  sneer: 0,
  squint: 0,
  open: 0,
  lid: 0,
  cry: 0,
  bow: 0,
  shoulders: 0,
  away: 0.16,
  down: 0.3,
  haste: 1,
};
const SHOWS: Record<Mood, Show> = {
  calm: CALM,
  warm: { ...CALM, glad: 0.95, lift: 0.06, grieve: 0.14, squint: 0.3, away: 0.1, haste: 0.9 },
  worried: {
    ...CALM,
    glad: 0,
    knit: 0.42,
    grieve: 0.72,
    fall: 0.34,
    press: 0.3,
    bow: 0.03,
    shoulders: 0.008,
    away: 0.34,
    down: 0.6,
    haste: 1.5,
  },
  afraid: {
    ...CALM,
    glad: 0,
    lift: 0.3,
    knit: 0.28,
    grieve: 0.66,
    fall: 0.2,
    draw: 0.6,
    open: 0.16,
    lid: -0.26,
    bow: -0.03,
    shoulders: 0.024,
    away: 0.3,
    down: 0.1,
    haste: 1.9,
  },
  angry: {
    ...CALM,
    glad: 0,
    knit: 1.35,
    fall: 0.34,
    press: 0.55,
    sneer: 0.4,
    squint: 0.55,
    lid: -0.06,
    bow: 0.07,
    shoulders: 0.012,
    away: 0.04,
    haste: 0.5,
  },
  grieving: {
    ...CALM,
    glad: 0,
    knit: 0.34,
    grieve: 1,
    fall: 0.85,
    press: 0.2,
    squint: 0.35,
    lid: 0.12,
    cry: 1,
    bow: 0.12,
    shoulders: -0.022,
    away: 0.58,
    down: 0.95,
    haste: 1.3,
  },
  lying: { ...CALM, glad: 0.42, lift: 0.2, grieve: 0.16, press: 0.35, bow: -0.02, shoulders: 0.008, away: 0.6, down: 0.12, haste: 2.3 },
  shut: {
    ...CALM,
    glad: 0,
    knit: 0.2,
    fall: 0.3,
    press: 0.75,
    squint: 0.12,
    lid: 0.16,
    bow: 0.05,
    shoulders: -0.006,
    away: 0.75,
    down: 0.7,
    haste: 0.6,
  },
};
const KEYS = Object.keys(CALM) as (keyof Show)[];
/** Alarm is on a face before it is in the mouth, and the shoulders are last to hear of it. */
const PACE: Partial<Record<keyof Show, number>> = { lift: 8, lid: 9, knit: 6, grieve: 5, open: 6, bow: 2.6, shoulders: 2.6, cry: 0.7 };

const hash = (n: number) => {
  const r = Math.sin(n * 127.1) * 43758.5453;
  return r - Math.floor(r);
};

export class Feeling {
  readonly now: Show = { ...CALM, glad: 0, away: 0 };
  /** How much of the face is given over to it, 0..1. */
  weight = 0;
  /** Which way the eyes have gone, in radians, to the left and down, and how much of that the head goes with. */
  left = 0;
  below = 0;
  turn = 0;
  mood: Mood | null = null;
  /** A line with a score of its own is played by it, over whatever mood it is in. */
  private score: Score | null = null;
  private clock = 0;
  private length = 1;
  /** The eyes are left to look at whoever is talking. */
  private lets = false;
  /** How much of the head is turned by the score, to the left, down and over, and how far the lids are kept shut. */
  readonly head = { left: 0, below: 0, tip: 0 };
  shut = 0;
  /** How far round from whoever they are looking at the lens is, in radians to the left. Set by the owner. */
  lens = 0;
  private strength = 1;
  private t = 0;
  private spell = 0;
  private n: number;
  private side = 1;
  private off = false;

  constructor(seed: number) {
    this.n = Math.floor(seed * 997);
  }

  /** From now on, until something else is felt. Null leaves the face to itself. */
  set(mood: Mood | null, strength = 1): void {
    if (mood !== this.mood) {
      // The first thing somebody does with a new feeling is look at who gave it to them. A liar looks away.
      this.off = mood === 'lying';
      this.spell = this.off ? 0.5 : 1.1;
    }
    this.mood = mood;
    this.strength = clamp(strength);
  }

  /** Plays a score, over so many seconds of words. Null gives the face back to the mood. */
  act(score: Score | null, seconds = 1): void {
    this.score = score;
    this.clock = 0;
    this.length = seconds;
    this.lets = false;
  }
  /** Somebody else is talking: what is on the face stays there, and the eyes go to them. */
  listen(): void {
    this.lets = true;
  }
  get acting(): boolean {
    return !!this.score;
  }
  /** What the score asks for by now: whatever a cue leaves out stays as the one before it had it. */
  private readonly aim: Show = { ...CALM };
  private cue(dt: number): Cue | null {
    const { score } = this;
    if (!score) return null;
    this.clock += dt;
    let on: Cue | null = null;
    Object.assign(this.aim, CALM);
    for (const c of score.cues) {
      if (this.clock < c.at * this.length) break;
      on = c;
      for (const k of KEYS) this.aim[k] = c[k] ?? this.aim[k];
    }
    return on;
  }

  /** How often they blink with it, against the ordinary. */
  get haste(): number {
    return lerp(1, this.now.haste, this.weight);
  }

  /** `stress` is the weight of the syllable being said. */
  step(dt: number, stress: number): void {
    const { now } = this;
    const show = SHOWS[this.mood ?? 'calm'];
    const s = this.mood ? this.strength : 0;
    const cue = this.cue(dt);
    const felt = this.mood || cue;
    const quick = cue?.pace ?? 1;
    const { head } = this;
    // Looking the lens's way is looking past it, never into it, and the head goes some of the way too.
    const lens = this.lens < 0 ? -1 : 1;
    const round = Math.min(Math.abs(this.lens), 0.9);
    const past = !this.lets && (cue?.eyes?.[0] ?? 0) > 0.05 ? round : 0;
    const turned = this.lets ? undefined : cue?.head;
    head.left = damp(head.left, ((turned?.[0] ?? 0) + 0.6 * past) * lens, 4.5 * quick, dt);
    head.below = damp(head.below, turned?.[1] ?? 0, 4 * quick, dt);
    head.tip = damp(head.tip, (turned?.[2] ?? 0) * lens, 3 * quick, dt);
    this.shut = damp(this.shut, this.lets ? 0 : (cue?.shut ?? 0), 9 * quick, dt);
    this.weight = damp(this.weight, felt ? 1 : 0, 4, dt);
    if (this.weight < 0.002 && !felt) {
      this.weight = this.left = this.below = this.turn = this.shut = 0;
      return;
    }
    this.t += dt;
    for (const k of KEYS) now[k] = damp(now[k], cue ? this.aim[k] : lerp(CALM[k], show[k], s), (PACE[k] ?? 4) * quick, dt);
    this.press = stress;
    if (cue && !this.lets) {
      // Where the score has them, and otherwise not off whoever it is for a moment.
      this.off = false;
      this.spell = 0.8;
      this.left = damp(this.left, ((cue.eyes?.[0] ?? 0) + past) * lens, 18, dt);
      this.below = damp(this.below, cue.eyes?.[1] ?? 0, 18, dt);
      this.turn = damp(this.turn, 0, 3, dt);
      return;
    }

    // Away and back again. Under strain both are shorter.
    this.spell -= dt;
    if (this.spell < 0) {
      this.n++;
      this.off = !this.off && now.away > 0;
      const r = 0.6 + 0.8 * hash(this.n);
      const round = 4.2 / (0.5 + 0.5 * now.haste);
      this.spell = r * round * (this.off ? now.away : 1 - now.away);
      if (this.off && hash(this.n + 0.5) < 0.6) this.side = -this.side;
    }
    const off = this.off ? this.weight : 0;
    // A liar's eyes slide; everybody else's leap.
    const pace = this.mood === 'lying' ? 7 : 24;
    this.left = damp(this.left, off * this.side * lerp(0.46, 0.14, now.down), pace, dt);
    this.below = damp(this.below, off * lerp(-0.03, 0.34, now.down), pace, dt);
    this.turn = damp(this.turn, off * lerp(0.35, 0.6, now.down), 3, dt);
  }
  private press = 0;

  /** What goes onto the skin, with the mouth open so far. */
  wear(feel: Morphs, open: number): void {
    const { now, t, weight: w } = this;
    const m = feel.morphTargetInfluences!;
    // It comes in waves, and in the chin it shakes.
    const wave = 0.86 + 0.14 * Math.sin(t * 0.9 + this.n);
    const shake = now.cry * smooth(0.35, 0.9, Math.sin(t * 0.63 + this.n)) * (0.5 + 0.5 * Math.sin(t * 41));
    const said = 1 - clamp(open * 1.6);
    m[0] = w * now.grieve * wave * (1 + 0.3 * this.press);
    m[1] = w * clamp(now.fall * wave + 0.16 * shake) * (0.55 + 0.45 * said);
    m[2] = w * clamp(now.press + 0.2 * shake) * said;
    m[3] = w * now.draw * wave;
    m[4] = w * now.sneer * (0.75 + 0.25 * wave + 0.5 * this.press);
    m[5] = w * now.cry;
  }
  /** Brows: lifted, and knitted harder on the words that are meant. */
  get lift(): number {
    return this.weight * this.now.lift * (1 + 0.5 * this.press);
  }
  get knit(): number {
    return this.weight * this.now.knit * (0.88 + 0.3 * this.press);
  }
  /** What is left of a smile that was there before. */
  smile(was: number): number {
    return lerp(was, this.now.glad, this.weight);
  }
}
