/*
 * What is played while four guards are looking for her, and again on the pier at dawn. It is written once, in layers that are all going the
 * whole time: how much of it is let through is decided by how near they are. Far off, it is a held note and a drum like a pulse. Nearer,
 * the strings come in under it, then a fiddle that cannot keep still, then the pipes.
 */
import type { Rng } from '../core/rng';
import type { Instrument, Note, Piece } from './score';

type Chord = readonly [bass: number, low: number, mid: number, high: number];
const Dm: Chord = [38, 57, 62, 65], Bb: Chord = [46, 58, 62, 65], C: Chord = [36, 55, 60, 64], F: Chord = [41, 57, 60, 65], Gm: Chord = [43, 58, 62, 67], A: Chord = [45, 57, 61, 64];
const ROAD: readonly Chord[] = [Dm, Dm, Bb, C, Dm, F, Gm, A];
/** Quavers in a bar, which go three, three and two. */
const BAR = 8;
const smooth = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

/** How much of each player is let through at this level, 0..1. The high strings are pushed past their usual place, or a phone would hear only the drum. */
export function through(part: string, level: number): number {
  switch (part) {
    case 'bodhran': return 0.4 + 0.45 * smooth(0, 0.6, level);
    case 'bouzouki': return 0.3 + 1.7 * smooth(0.05, 0.35, level);
    case 'fiddle': return 2.1 * smooth(0.25, 0.6, level);
    case 'drum': return 0.75 * smooth(0.4, 0.7, level);
    case 'pipes': return 1.5 * smooth(0.6, 0.85, level);
    case 'voice': return 1.3 * smooth(0.72, 0.95, level);
    default: return 0.55 + 0.1 * level;
  }
}

/** Eight bars. `heat` is 0 for the first chase, 1 for the second, which is quicker and a tone higher. */
export function chase(heat: 0 | 1, rng: Rng): Piece {
  const notes: Note[] = [];
  const up = heat * 2;
  const put = (part: Instrument, midi: number, at: number, length: number, force: number) => { notes.push({ part, midi: part === 'bodhran' || part === 'drum' ? midi : midi + up, at, length, force }); };
  ROAD.forEach(([bass, low, mid, high], bar) => {
    const at = bar * BAR, turn = bar === 7;
    put('cello', bass < 38 ? bass + 12 : bass, at, BAR * 1.04, 0.5);
    if (bar % 2 === 0) put('cello', bass + (bass < 41 ? 19 : 7), at, BAR * 1.02, 0.34);
    // A heart, and then somebody running.
    put('bodhran', 1, at, 1, 0.9); put('bodhran', 1, at + 1, 1, 0.5);
    put('bodhran', 1, at + 3, 1, 0.66); put('bodhran', 2, at + 4.5, 0.5, 0.26 + 0.08 * rng()); put('bodhran', 1, at + 6, 1, 0.6);
    if (turn) for (const u of [4, 5, 6.5, 7, 7.5]) put('bodhran', 2, at + u, 0.5, 0.36 + 0.05 * u);
    if (bar % 2 === 0) put('drum', 1, at, 4, 0.8);
    if (turn) { put('drum', 1, at + 3, 2, 0.5); put('drum', 1, at + 6, 2, 0.65); }
    ([[0, low, 0.62], [1, mid, 0.34], [2, high, 0.38], [3, low, 0.56], [4, mid, 0.34], [5, high, 0.38], [6, mid, 0.54], [7, high, 0.4]] as const).forEach(([u, midi, force]) => put('bouzouki', midi, at + u, 1.2, force));
    // Up to the neighbouring note and back, over and over, and further each time.
    const top = [high, high + 1, high, mid, high, bar % 4 > 1 ? high + 5 : high + 3, high, turn ? high + 6 : mid];
    top.forEach((midi, u) => { put('fiddle', midi, at + u, 0.48, u % 3 ? 0.42 : 0.6); put('fiddle', u % 2 ? mid : midi, at + u + 0.5, 0.46, 0.34); });
    // The pipes lean on one note and will not come off it.
    if (bar % 2 === 0) put('pipes', [74, 77, 74, 79][bar / 2]!, at, BAR * 1.9, 0.6);
    put('voice', high + (high < 66 ? 12 : 0), at, BAR * 1.02, 0.34);
  });
  return { notes, length: ROAD.length * BAR, bpm: heat ? 344 : 316 };
}
