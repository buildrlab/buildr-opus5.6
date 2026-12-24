/*
 * A place in the session for somebody who has just been handed the drum. The music keeps the clock; whoever is
 * playing asks it what the tune wants, tells it when they struck, and says how well it is going.
 */
import type { EventBus } from '../core/events';
import type { Kind } from './trad';

export type GuestKind = Extract<Kind, 'jig' | 'reel' | 'polka' | 'hornpipe'>;
export type Stick = 1 | 2;

/** One stroke of a bar. `unit` is where it falls, in the smallest written notes. */
export interface Tap { unit: number; stick: Stick; level: 0 | 1 | 2 | 3; loud: number }

/**
 * What a drummer plays under each kind of tune, as it is taught. Level 0 is the beat alone, and every level
 * after it fills in a little more of the whole pattern.
 */
export const PATTERNS: Record<GuestKind, { width: number; taps: readonly Tap[] }> = {
  // Down up down, down up down.
  jig: { width: 6, taps: [
    { unit: 0, stick: 1, level: 0, loud: 0.95 }, { unit: 1, stick: 2, level: 1, loud: 0.5 }, { unit: 2, stick: 1, level: 2, loud: 0.5 },
    { unit: 3, stick: 1, level: 0, loud: 0.8 }, { unit: 4, stick: 2, level: 1, loud: 0.5 }, { unit: 5, stick: 1, level: 2, loud: 0.5 },
  ] },
  // Down up down up, and the second one is the last you learn.
  reel: { width: 8, taps: [
    { unit: 0, stick: 1, level: 0, loud: 0.95 }, { unit: 1, stick: 2, level: 3, loud: 0.4 }, { unit: 2, stick: 1, level: 2, loud: 0.58 }, { unit: 3, stick: 2, level: 1, loud: 0.5 },
    { unit: 4, stick: 1, level: 0, loud: 0.8 }, { unit: 5, stick: 2, level: 3, loud: 0.4 }, { unit: 6, stick: 1, level: 2, loud: 0.58 }, { unit: 7, stick: 2, level: 1, loud: 0.5 },
  ] },
  polka: { width: 8, taps: [
    { unit: 0, stick: 1, level: 0, loud: 0.95 }, { unit: 2, stick: 2, level: 1, loud: 0.7 }, { unit: 4, stick: 1, level: 0, loud: 0.85 }, { unit: 6, stick: 2, level: 1, loud: 0.7 },
  ] },
  // As a reel, but walking instead of running, and every second stroke comes late.
  hornpipe: { width: 8, taps: [
    { unit: 0, stick: 1, level: 0, loud: 0.95 }, { unit: 1, stick: 2, level: 3, loud: 0.4 }, { unit: 2, stick: 1, level: 2, loud: 0.6 }, { unit: 3, stick: 2, level: 1, loud: 0.5 },
    { unit: 4, stick: 1, level: 0, loud: 0.8 }, { unit: 5, stick: 2, level: 3, loud: 0.4 }, { unit: 6, stick: 1, level: 2, loud: 0.6 }, { unit: 7, stick: 2, level: 1, loud: 0.5 },
  ] },
};

export interface Sitting {
  kind: GuestKind;
  tunes: string[];
  /** Units in a bar, and where in it each unit really falls: nobody plays them even. */
  width: number;
  place(unit: number): number;
  /** Seconds in a unit. */
  second: number;
  /** Where the first bar starts, after the count, and where the last stroke lands. */
  from: number;
  to: number;
  /** The shape of the tune, about a point to a beat: 0 is the lowest it goes and 1 the highest. */
  line: { unit: number; high: number }[];
}

export interface GuestDesk {
  /** Every instrument has been made. */
  ready(): boolean;
  /**
   * Strike up. Whatever was playing gives way. Null if the band can't yet. `where` is 'door' for the wrenboys, who are out in the
   * road with a whistle, a fiddle and the drum: all three play whatever `drive` says, and their jig is Hunt the Wren.
   */
  play(kind: GuestKind, where?: 'door'): Sitting | null;
  /** Where the tune is, in units, as it was heard at `when` (a time from performance.now). Null between tunes. */
  clock(when?: number): number | null;
  /** The stick meets the skin. It sounds at once. */
  hit(stick: Stick, force: number): void;
  /** 0..1: how many of the others join in, from one alone to all of them. They come and go at the end of a line. */
  drive: number;
  /** Who has the tune just now, 1..4. */
  readonly players: number;
  /** Where she sits, to be heard from. */
  seat(at: { x: number; z: number } | null): void;
  /** Somebody by the door lets a shout out of them. */
  whoop(size: number): void;
  applaud(size: number): void;
  stop(): void;
}

const desks = new WeakMap<EventBus, GuestDesk>();
export const offerDesk = (events: EventBus, desk: GuestDesk) => void desks.set(events, desk);
/** Nothing until the first press has woken the sound. */
export const guestDesk = (events: EventBus): GuestDesk | undefined => desks.get(events);
