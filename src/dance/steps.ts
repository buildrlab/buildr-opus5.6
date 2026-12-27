/** The steps a tune asks for, made up as it goes: easy at first, and a little more of it each time she keeps up. */
import type { Rng } from '../core/rng';
import type { Sitting } from '../audio/guest';

/** Left foot, right foot, up, and stamp. */
export type Step = 1 | 2 | 3 | 4;
export type Grade = 'true' | 'near' | 'miss';

export interface Call {
  /** When it lands, in the tune's units. */
  at: number;
  step: Step;
  done: Grade | null;
}

/** Within this many seconds, nobody could tell. */
const TRUE = 0.07;
const REACH = 0.17;
/** At the easiest, somebody who waits to see it land and then presses is still dancing. */
const AFTER = 0.34;
const PHRASE = 2;
export const HARDEST = 4;

export class Caller {
  readonly calls: Call[] = [];
  /** 0 a step to each half bar .. 3 quick ones in between, and at 4 hardly a gap anywhere. */
  level: number;
  drive = 0.3;
  run = 0;
  most = 0;
  /** The right foot, so many times together. */
  private sure = 0;
  private written = 0;
  private sum = 0;
  private count = 0;
  /** How many steps were danced a little off the beat, on the wrong foot, or not at all. */
  readonly slips = { loose: 0, wrong: 0, gone: 0, behind: 0 };
  /** How far after the beat she has been landing lately, in seconds. */
  behind = 0;
  private bars: number;
  /** As far as it will go in one tune: she has to come back for the rest. */
  private top: number;
  private seen = 0;
  private phrase: { unit: number; step: Step }[] = [];

  constructor(readonly set: Sitting, level: number, private random: Rng, public late: number) {
    this.level = level;
    this.top = Math.min(HARDEST, level + 2);
    this.bars = Math.round((set.to - set.from) / set.width);
  }

  get score(): number {
    return this.count ? this.sum / this.count : 0;
  }

  /** Two bars of steps. Every phrase is danced twice, so that the second time is a pleasure. */
  private compose(): void {
    const { width } = this.set;
    const half = width / 2;
    const out: { unit: number; step: Step }[] = [];
    let foot: Step = this.random() < 0.5 ? 1 : 2;
    const other = (s: Step): Step => (s === 1 ? 2 : 1);
    for (let bar = 0; bar < PHRASE; bar++) {
      const last = bar === PHRASE - 1;
      out.push({ unit: bar * width, step: !last && this.level > 0 && this.random() < 0.25 ? 3 : (foot = other(foot)) });
      if (this.level === 0 && last) continue;
      // A stamp or a leap finishes it.
      out.push({ unit: bar * width + half, step: last ? (this.random() < 0.5 ? 4 : 3) : (foot = other(foot)) });
      if (this.level >= HARDEST && !last) out.push({ unit: bar * width + half + 2, step: (foot = other(foot)) });
      if (this.level >= 2 && this.random() < 0.3 + 0.2 * (this.level - 1)) {
        // The quick one before the beat: the last note of the jig's three, or half way in a reel.
        out.push({ unit: bar * width + (width === 6 ? 2 : 2), step: (foot = other(foot)) });
      }
    }
    this.phrase = out.sort((a, b) => a.unit - b.unit);
  }

  private write(bar: number): void {
    const { set } = this;
    while (this.written <= bar && this.written < this.bars) {
      const b = this.written;
      // Four bars of peace before the first, to find the beat.
      const n = b - 2;
      if (n >= 0) {
        if (n % (PHRASE * 2) === 0) this.compose();
        const half = n % PHRASE;
        for (const { unit, step } of this.phrase) {
          if (Math.floor(unit / set.width) !== half) continue;
          this.calls.push({ at: set.from + b * set.width + set.place(unit % set.width), step, done: null });
        }
      }
      this.written++;
    }
  }

  /** Seconds after a step that it can still be danced. */
  private get after(): number {
    return this.level === 0 ? AFTER : REACH;
  }

  /** Moves on to `units`, and returns how many steps have gone by without her. */
  update(units: number): number {
    const { set, calls } = this;
    this.write(Math.floor((units - set.from) / set.width) + 5);
    let missed = 0;
    while (this.seen < calls.length && (units - calls[this.seen].at) * set.second - this.late > this.after) {
      const c = calls[this.seen++];
      if (c.done) continue;
      c.done = 'miss';
      missed++;
      this.slips.gone++;
      this.mark(0);
    }
    return missed;
  }

  /** 0 is a press that leaves her to find the foot. At the easiest level that is good enough, and so is the wrong one. */
  hit(units: number, step: Step | 0): { grade: Grade; call: Call | null } {
    const { set } = this;
    let best: Call | null = null;
    let near = Infinity;
    for (let i = Math.max(0, this.seen - 1); i < this.calls.length; i++) {
      const c = this.calls[i];
      const from = (units - c.at) * set.second - this.late;
      const off = Math.abs(from);
      if ((c.at - units) * set.second > 0.5) break;
      if (!c.done && off < near && from > -REACH && from < this.after) {
        near = off;
        best = c;
      }
    }
    if (!best) return { grade: 'miss', call: null };
    const off = (units - best.at) * set.second;
    // Slow headphones and slow screens are learned, not blamed.
    const from = off - this.late;
    this.behind += (from - this.behind) * 0.25;
    if (Math.abs(from) < REACH) this.late += from * 0.08;
    else this.slips.behind++;
    const right = best.step === step;
    const easy = this.level === 0;
    best.done = right ? (near < TRUE ? 'true' : 'near') : easy ? 'near' : 'miss';
    this.sure = right ? this.sure + 1 : 0;
    if (!right) this.slips.wrong++;
    else if (best.done === 'near') this.slips.loose++;
    this.mark(best.done === 'true' ? 1 : best.done === 'near' ? 0.75 : 0.2);
    return { grade: best.done, call: best };
  }

  private mark(worth: number): void {
    this.sum += worth;
    this.count += 1;
    this.run = worth >= 0.75 ? this.run + 1 : 0;
    this.most = Math.max(this.most, this.run);
    this.drive += (worth - this.drive) * 0.14;
    // Harder steps are for somebody who has been finding the right ones.
    if (this.run && this.run % 12 === 0 && this.sure >= 12) this.level = Math.min(this.top, this.level + 1);
    else if (this.drive < 0.35 && this.level > 0) {
      this.level -= 1;
      this.drive = 0.5;
    }
  }
}
