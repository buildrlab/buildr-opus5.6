/** Listens to her drumming: which strokes the tune wants, and how close each of hers came. All times are in seconds. */
import { PATTERNS, type Sitting, type Stick, type Tap } from '../audio/guest';

export type Grade = 'true' | 'near' | 'other' | 'stray' | 'miss';

interface Wanted {
  at: number;
  tap: Tap;
  bar: number;
  /** New to her this time round: nice to have, and no harm if not. */
  free: boolean;
  done: boolean;
}

/** Within this, nobody could tell. */
const TRUE = 0.055;
const WORTH: Record<Grade, number> = { true: 1, near: 0.75, other: 0.5, stray: 0, miss: 0 };
/** Bars in a line of a tune. Everything changes at the end of one. */
const LINE = 4;

export class Ear {
  /** How much of the pattern she is playing. */
  level: number;
  /** 0..1, how the last few bars have gone. */
  drive = 0.3;
  /** Strokes in time without a slip. */
  run = 0;
  /** Strokes of hers that met a beat. */
  struck = 0;
  /** How far the last stroke was from its beat, in seconds: under 0 is early. */
  off = 0;
  private wanted: Wanted[] = [];
  private written = 0;
  private bars: number;
  private sum = 0;
  private count = 0;
  private raw: number[] = [];
  private top: number;
  private taps: readonly Tap[];
  private levelAt: number;

  /** `late` is how far behind the music her presses arrive, learned as she plays: slow headphones, or a slow screen. */
  constructor(readonly set: Sitting, level: number, public late: number, private help = 0) {
    this.taps = PATTERNS[set.kind].taps;
    this.top = Math.max(...this.taps.map((t) => t.level));
    this.level = Math.min(level, this.top);
    this.bars = Math.round((set.to - set.from) / set.width);
    this.levelAt = this.level;
    this.write(0);
  }

  /** The share of the set that was in time, 0..1. */
  get score(): number {
    return this.count ? this.sum / this.count : 0;
  }

  private write(bar: number): void {
    if (bar < this.written || bar > this.bars) return;
    this.written = bar + 1;
    const { set } = this;
    const start = set.from + bar * set.width;
    for (const tap of this.taps) {
      // The last bar is one stroke, together, and stop.
      if (tap.level > this.level || (bar === this.bars && tap.unit > 0)) continue;
      this.wanted.push({ at: (start + set.place(tap.unit)) * set.second, tap, bar, free: tap.level > this.levelAt, done: false });
    }
  }

  /** How far out a stroke may be before it belongs to nothing. Half way to its neighbour at the most. */
  private reach(w: Wanted): number {
    let gap = 1;
    for (const o of this.wanted) if (o !== w) gap = Math.min(gap, Math.abs(o.at - w.at));
    return Math.min(0.15 + 0.04 * this.help, gap * 0.48);
  }

  /** The stroke whose moment is nearest. */
  wants(units: number): Stick {
    const t = units * this.set.second - this.late;
    let best: Wanted | null = null;
    for (const w of this.wanted) if (!w.done && (!best || Math.abs(w.at - t) < Math.abs(best.at - t))) best = w;
    return best ? best.tap.stick : 1;
  }

  hit(units: number, stick: Stick): Grade {
    const { set } = this;
    this.off = 0;
    const heard = units * set.second;
    const t = heard - this.late;
    this.learn(heard);
    let best: Wanted | null = null;
    for (const w of this.wanted) if (!w.done && (!best || Math.abs(w.at - t) < Math.abs(best.at - t))) best = w;
    if (best && Math.abs(best.at - t) <= this.reach(best)) {
      const off = t - best.at;
      best.done = true;
      this.struck++;
      this.off = off;
      // People drift a little, and nobody else in the room minds.
      this.late = Math.max(-0.08, Math.min(0.3, this.late + off * 0.06));
      return this.mark(best.tap.stick !== stick && this.level > 0 ? 'other' : Math.abs(off) <= TRUE ? 'true' : 'near', true);
    }
    // Before the first bar she can warm up as she likes, and a stroke from later in the pattern is only keenness.
    if (units < set.from - set.width * 0.25 || units > set.to + set.width * 0.3) return 'near';
    const inBar = ((units - set.from - this.late / set.second) % set.width + set.width) % set.width;
    const keen = this.taps.some((tap) => tap.level > this.level && Math.abs(set.place(tap.unit) - inBar) * set.second < 0.08);
    return keen ? 'near' : this.mark('stray', false);
  }

  /** If every stroke is out by about the same, it is not her: the sound is reaching her late. */
  private learn(heard: number): void {
    if (this.level > 0) return;
    let off = Infinity;
    for (const w of this.wanted) if (w.tap.level === 0 && Math.abs(heard - w.at) < Math.abs(off)) off = heard - w.at;
    if (Math.abs(off) > 0.33) return;
    this.raw.push(off);
    if (this.raw.length < 6) return;
    const sorted = [...this.raw].sort((a, b) => a - b);
    this.raw.shift();
    const middle = (sorted[2]! + sorted[3]!) / 2;
    if (sorted[5]! - sorted[0]! < 0.13 && Math.abs(middle - this.late) > 0.09) this.late = Math.max(-0.08, Math.min(0.3, middle));
  }

  private mark(grade: Grade, counts: boolean): Grade {
    const worth = WORTH[grade];
    this.drive += (worth - this.drive) * (counts ? 0.1 : 0.05);
    this.run = worth >= 0.75 ? this.run + 1 : 0;
    if (counts) {
      this.sum += worth;
      this.count++;
    } else this.count += 0.5;
    return grade;
  }

  /** What has gone by. Returns the unit of each stroke missed. */
  update(units: number): number[] {
    const { set } = this;
    const t = units * set.second - this.late;
    const bar = Math.floor((units - set.from) / set.width);
    // The next bar is settled half way through this one, so that she can see what is coming.
    const next = Math.floor((units - set.from) / set.width + 0.5);
    if (next >= this.written) {
      if (next % LINE === 0 && next > 0) {
        this.levelAt = this.level;
        if (this.drive > 0.62 + this.level * 0.07 && this.level < this.top) this.level++;
        else if (this.drive < 0.4 && this.level > 0) this.levelAt = --this.level;
      } else if (next % LINE === 2) this.levelAt = this.level;
      this.write(next);
    }
    const missed: number[] = [];
    for (const w of this.wanted) {
      if (w.done || t < w.at + 0.15) continue;
      w.done = true;
      if (w.free) continue;
      this.mark('miss', true);
      missed.push(w.tap.unit);
    }
    this.wanted = this.wanted.filter((w) => w.bar >= bar - 1);
    return missed;
  }
}
