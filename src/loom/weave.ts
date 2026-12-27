/** The work itself: a throw, a beat, and a change of feet, eighty times over. Nothing here is drawn, so a cloth can be woven by itself. */
import { clamp, lerp } from '../core/math';

/** Throws of the shuttle in one piece of cloth. */
export const PICKS = 80;
/** The first few are to get the feel of it, and count for nothing. */
export const FEEL = 4;
/** Where one kind of cloth stops and the next begins. */
export const PLAIN = 18;
export const TWILL = 40;
/** Seconds the shuttle takes to cross. */
export const FLY = 0.42;

export type Grade = 'true' | 'near' | 'slack' | 'caught';
/** One throw, as it lies in the cloth for good. */
export interface Pick {
  /** Plain cloth, over one and under one, or twill, over two and under two. */
  twill: boolean;
  /** How far along the threads the pattern has moved, 0..3. */
  step: number;
  /** 0 lying tight against the last .. 1 with daylight between them. */
  gap: number;
  /** How far the edge is pulled in (under 0) or left hanging out. */
  edge: number;
}
export type Phase = 'throw' | 'fly' | 'beat';
export interface News {
  what: 'throw' | 'land' | 'beat' | 'caught' | 'soon' | 'turn' | 'missed' | 'part';
  grade?: Grade;
  /** Seconds from the moment it was wanted: under 0 is early. */
  off?: number;
}

const WORTH: Record<Grade, number> = { true: 1, near: 0.7, slack: 0.25, caught: 0 };

export class Weave {
  readonly cloth: Pick[] = [];
  readonly news: News[] = [];
  /** Which way the line of the twill climbs: 1 to the right, -1 to the left. She sets it with her feet. */
  way: 1 | -1 = 1;
  /** Which foot is down, by turns. */
  foot: 1 | -1 = 1;
  phase: Phase = 'throw';
  /** Seconds in this phase. */
  since = 0;
  /** How it has gone lately, 0..1. */
  ease = 0.5;
  /** Throws in a row without a fault. */
  run = 0;
  turned = 0;
  readonly turns: ReadonlySet<number>;
  /** The side the shuttle is on: 1 her left. */
  side: 1 | -1 = -1;
  private threw = 0;
  private sum = 0;
  private count = 0;
  private hurt = false;
  private owed = false;
  private step = 0;

  constructor(
    /** 0 the first time .. 1. */
    readonly level: number,
    random: () => number,
    /** 0 to 3, for somebody it went badly for. */
    private help = 0,
    /** Not her first cloth, so the paper need not be the one she had before. */
    again = false,
  ) {
    // Where the paper says to turn. A plain zigzag to begin with, and then a pattern that has to be read.
    const turns = new Set<number>();
    const each = Math.round(lerp(10, 5, level));
    for (let p = TWILL; p < PICKS - 3; p += each + (level > 0.3 || again ? Math.floor(random() * 4) - 1 : 0)) turns.add(p);
    this.turns = turns;
  }

  get done(): boolean {
    return this.cloth.length >= PICKS;
  }
  /** The threads that are up for the throw to come. */
  get next(): { twill: boolean; step: number; row: number } {
    return { twill: this.cloth.length >= PLAIN, step: (this.step + this.way + 4) % 4, row: this.cloth.length };
  }
  /** How far over the shuttle is, 0..1. */
  get crossed(): number {
    return this.phase === 'fly' ? clamp(this.since / FLY) : this.phase === 'beat' ? 1 : 0;
  }
  /** Out of 100. */
  get score(): number {
    return this.count ? Math.round((100 * this.sum) / this.count) : 0;
  }
  /** Seconds from the last beat to the next throw, and from the shuttle's landing to the beat. */
  get gap(): number {
    const { level, cloth } = this;
    const settled = clamp(cloth.length / 26);
    return lerp(lerp(0.74, 0.56, settled), lerp(0.6, 0.4, settled), level) + (this.turning ? 0.5 : 0);
  }
  get rest(): number {
    return lerp(0.24, 0.16, this.level);
  }
  /** The pattern wants turning before this throw, and she has not turned it. */
  get turning(): boolean {
    return this.owed;
  }
  /** Seconds until the next press is wanted. Under 0 it is late. */
  get due(): number {
    if (this.phase === 'throw') return this.gap - this.since;
    return this.phase === 'fly' ? FLY - this.since + this.rest : this.rest - this.since;
  }
  /** How far out it may be: nobody could tell, and only just. */
  private get reach(): [number, number] {
    return [lerp(0.19, 0.085, this.level) + 0.07 * this.help, lerp(0.42, 0.21, this.level) + 0.14 * this.help];
  }

  private grade(off: number): Grade {
    const [a, b] = this.reach;
    const d = Math.abs(off);
    return d <= a ? 'true' : d <= b ? 'near' : 'slack';
  }
  private mark(worth: number, weight = 1): void {
    if (this.cloth.length < FEEL) return;
    this.sum += worth * weight;
    this.count += weight;
  }

  /** Feet: turns the line of the twill to climb this way. In plain cloth there is no line to turn. */
  tread(way: 1 | -1): void {
    if (way === this.way || this.cloth.length < TWILL || this.phase === 'fly' || this.phase === 'beat') return;
    this.way = way;
    this.news.push({ what: 'turn' });
    if (this.owed) {
      this.owed = false;
      this.turned++;
      // Time to come back to the shuttle, however long the feet took.
      this.since = Math.min(this.since, this.gap - 0.35);
      this.mark(1, 2);
    }
  }

  /** Whichever of the two is wanted next. Any key will do for it. */
  press(): void {
    if (this.phase === 'throw') this.throw();
    // A second finger coming down with the first is not a beat.
    else if (this.phase !== 'fly' || this.since > 0.15) this.beat();
  }

  throw(): void {
    if (this.done) return;
    if (this.phase !== 'throw') {
      // Both buttons at once, or the wrong one.
      if (this.phase === 'beat' || this.since > 0.12) this.news.push({ what: 'soon' });
      return;
    }
    // The threads have not parted yet.
    if (this.since < 0.14 && this.cloth.length) {
      this.news.push({ what: 'soon' });
      return;
    }
    const off = -this.due;
    this.threw = off;
    if (this.owed) {
      // Straight on, where it ought to have turned. It will be in the cloth for as long as there is cloth.
      this.owed = false;
      this.mark(0, 2);
      this.news.push({ what: 'missed' });
    }
    this.hurt = false;
    this.phase = 'fly';
    this.since = 0;
    this.news.push({ what: 'throw', grade: this.cloth.length ? this.grade(off) : 'true', off });
  }

  beat(): void {
    if (this.done) return;
    if (this.phase === 'throw') {
      if (this.since > 0.2) this.news.push({ what: 'soon' });
      return;
    }
    if (this.phase === 'fly') {
      if (this.since < FLY - 0.03) {
        // On top of the shuttle, half way over.
        if (!this.hurt) this.news.push({ what: 'caught', grade: 'caught' });
        this.hurt = true;
        return;
      }
      this.land();
    }
    const off = -this.due;
    const beaten = this.grade(off);
    const thrown = this.cloth.length ? this.grade(this.threw) : 'true';
    const worst: Grade = this.hurt ? 'caught' : WORTH[beaten] < WORTH[thrown] ? beaten : thrown;
    const worth = this.hurt ? 0 : (WORTH[beaten] + WORTH[thrown]) / 2;
    const [, b] = this.reach;
    // Late, and it lies slack. Hurried, and it pulls the edge in.
    const slack = clamp((Math.max(off, this.threw * 0.7) - this.reach[0]) / (b * 1.6));
    this.step = (this.step + this.way + 4) % 4;
    const twill = this.cloth.length >= PLAIN;
    this.mark(worth);
    this.cloth.push({
      twill,
      step: this.step,
      gap: this.hurt ? 1 : slack,
      edge: this.hurt ? -1 : clamp(off < 0 ? off / b : slack * 0.8, -1, 1),
    });
    this.ease += (worth - this.ease) * 0.12;
    this.run = worst === 'true' || worst === 'near' ? this.run + 1 : 0;
    this.side = this.side === 1 ? -1 : 1;
    this.foot = this.foot === 1 ? -1 : 1;
    this.phase = 'throw';
    this.since = 0;
    this.owed = this.turns.has(this.cloth.length);
    this.news.push({ what: 'beat', grade: worst, off });
    if (this.cloth.length === PLAIN || this.cloth.length === TWILL) this.news.push({ what: 'part' });
  }

  private land(): void {
    this.phase = 'beat';
    this.since = Math.max(0, this.since - FLY);
    this.news.push({ what: 'land' });
  }

  update(dt: number): void {
    if (this.done) return;
    this.since += dt;
    if (this.phase === 'fly' && this.since >= FLY) this.land();
  }
}
