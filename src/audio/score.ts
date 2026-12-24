/*
 * The music, as notes. Everything is in D, in three, and built round one idea: the round stops a step above home and
 * waits. The four notes missing from it are the player's whistle.
 */
import type { Rng } from '../core/rng';

/** In the order the lights bring them. The piano is the player's own memory of the tune and is there from the start. */
export const PARTS = ['concertina', 'harp', 'cello', 'glass', 'voice'] as const;
export type Part = (typeof PARTS)[number];
export type Instrument = Part | 'piano' | 'drum' | 'whistle' | 'far-whistle';

export interface Note {
  /** Beats from the start of the piece. */
  at: number;
  part: Instrument;
  midi: number;
  /** Beats. */
  length: number;
  /** 0..1 */
  force: number;
}

export interface Piece {
  notes: Note[];
  /** Beats in all. */
  length: number;
  /** Where the four empty beats are, if it has them. */
  gap?: number;
  bpm: number;
}

/** Stones 0..3: A, D, E, F sharp. */
export const STONE_NOTES = [69, 74, 76, 78] as const;
/** The whistle sits an octave above the stones. */
export const whistleNotes = (tune: readonly number[]) => tune.map((i) => STONE_NOTES[i]! + 12);

type Line = readonly (readonly [midi: number, beats: number])[];
interface Chord { bass: number; tones: readonly number[] }

const D: Chord = { bass: 38, tones: [62, 66, 69] };
const DF: Chord = { bass: 42, tones: [62, 66, 69] };
const AC: Chord = { bass: 37, tones: [64, 69, 73] };
const A: Chord = { bass: 45, tones: [61, 64, 69] };
const AS: Chord = { bass: 45, tones: [62, 64, 69] };
const G: Chord = { bass: 43, tones: [62, 67, 71] };
const G9: Chord = { bass: 43, tones: [62, 66, 71] };
const BM: Chord = { bass: 47, tones: [62, 66, 71] };
const BA: Chord = { bass: 45, tones: [62, 66, 71] };
const BD: Chord = { bass: 38, tones: [62, 66, 71] };
const FM: Chord = { bass: 42, tones: [61, 66, 69] };
const EM: Chord = { bass: 40, tones: [62, 64, 67, 71] };
/** Not home: the same tune, looking out of a different window. */
const AWAY: Chord = { bass: 47, tones: [61, 66, 69, 74] };

export const BAR = 3;

/* ---------- The Round ---------- */

const ROUND: Line = [
  [69, 1.5], [71, 0.5], [74, 1],   [76, 1.5], [74, 0.5], [71, 1],   [74, 1.5], [71, 0.5], [69, 1],  [66, 3],
  [69, 1.5], [71, 0.5], [74, 1],   [76, 1], [78, 1], [81, 1],       [78, 2], [76, 1],               [76, 3],
  [81, 1.5], [79, 0.5], [78, 1],   [76, 1], [74, 1], [71, 1],       [74, 1.5], [71, 0.5], [69, 1],  [66, 2], [69, 1],
  [71, 1], [74, 1], [78, 1],       [76, 3],
];
const ROUND_CHORDS = [D, AC, G, D, BM, DF, G, A, DF, G9, BM, FM, G9, AS] as const;
/** Bars of tune before everyone stops. */
export const ROUND_BARS = 14;
export const GAP_AT = ROUND_BARS * BAR;

const ROUND_CELLO: Line = [
  [50, 3], [49, 2], [52, 1], [47, 2], [50, 1], [45, 3],
  [47, 2], [54, 1], [57, 3], [55, 1.5], [57, 0.5], [59, 1], [57, 2], [55, 1],
  [54, 2], [57, 1], [59, 2], [55, 1], [54, 1.5], [52, 0.5], [50, 1], [49, 3],
  [55, 1], [57, 1], [59, 1], [57, 3],
];
const ROUND_VOICE: Line = [
  [0, 12],
  [66, 3], [69, 3], [71, 2], [69, 1], [73, 3],
  [74, 3], [71, 2], [74, 1], [78, 1.5], [76, 0.5], [74, 1], [73, 3],
  [74, 2], [71, 1], [74, 1.5], [73, 1.5],
];
/** Reeds answer at the ends of phrases, where the tune holds still. */
const ROUND_REED: Line = [
  [0, 9], [62, 1], [64, 1], [66, 1],
  [0, 9], [69, 1], [71, 1], [73, 1],
  [0, 9], [66, 1], [64, 1], [61, 1],
  [0, 3], [64, 1], [62, 1], [61, 1],
];
const ROUND_GLASS: Line = [
  [0, 1.5], [86, 1.5], [0, 1.5], [88, 1.5], [0, 1.5], [86, 1.5], [0, 1], [90, 1], [93, 1],
  [0, 1.5], [90, 1.5], [0, 1.5], [93, 1.5], [0, 1.5], [90, 1.5], [0, 1], [88, 1], [93, 1],
  [0, 1.5], [93, 0.75], [90, 0.75], [0, 1.5], [88, 0.75], [86, 0.75], [0, 1.5], [90, 0.75], [86, 0.75], [0, 1], [85, 1], [88, 1],
  [0, 1.5], [86, 0.75], [90, 0.75], [88, 1], [93, 2],
];

/* ---------- The Crossing: the other tune, for the night she left ---------- */

const CROSSING: Line = [
  [71, 1], [78, 2],                [76, 1.5], [74, 0.5], [73, 1],  [74, 2], [71, 1],              [69, 3],
  [67, 1], [71, 1], [76, 1],       [74, 2], [71, 1],               [71, 1.5], [69, 0.5], [67, 1], [69, 3],
  [78, 1], [78, 0.5], [79, 0.5], [81, 1], [78, 1.5], [76, 0.5], [73, 1], [74, 1], [76, 1], [74, 1], [69, 3],
  [71, 1], [67, 1], [71, 1],       [74, 2], [76, 1],               [74, 2], [71, 1],              [73, 3],
];
const CROSSING_CHORDS = [BM, BA, G, DF, EM, BD, G, A, BM, FM, G, D, EM, G, AS, A] as const;
const CROSSING_CELLO: Line = [
  [47, 3], [45, 3], [43, 2], [47, 1], [54, 3], [52, 2], [55, 1], [54, 2], [50, 1], [47, 3], [49, 3],
  [50, 2], [47, 1], [49, 3], [47, 2], [55, 1], [54, 3], [52, 3], [55, 2], [59, 1], [57, 3], [57, 3],
];
const CROSSING_VOICE: Line = [
  [0, 24],
  [74, 3], [73, 3], [71, 3], [69, 2], [66, 1], [67, 3], [71, 3], [69, 2], [71, 1], [69, 3],
];

/* ---------- writing it out ---------- */

const barsOf = (chords: readonly Chord[]) => chords.length * BAR;

class Writer {
  notes: Note[] = [];
  constructor(private rng: Rng) {}

  put(part: Instrument, midi: number, at: number, length: number, force: number) {
    if (midi > 0) this.notes.push({ at, part, midi, length, force });
  }

  /** A tune: leans on the bar line, swells to the middle of each four-bar phrase. */
  line(part: Instrument, line: Line, at: number, force: number, shift = 0, overlap = 1.04, from = 0, to = 1e9) {
    let t = 0;
    for (const [midi, beats] of line) {
      if (midi && t >= from && t < to) {
        const phrase = Math.sin(Math.PI * (((t / BAR) % 4) / 4 + 0.08));
        const lean = t % BAR === 0 ? 1 : 0.9;
        this.put(part, midi + shift, at + t, beats * overlap, force * lean * (0.84 + 0.2 * phrase));
      }
      t += beats;
    }
  }

  /** Rolling harp, two to the beat. */
  harp(chords: readonly Chord[], at: number, force: number, busy: number) {
    const shapes = [[0, 2, 3, 5, 4, 3], [0, 2, 4, 3, 5, 3], [0, 3, 2, 4, 3, 5]] as const;
    chords.forEach((c, bar) => {
      const shape = this.rng.pick(shapes);
      const ladder = [c.bass, c.bass + 12, ...c.tones, ...c.tones.map((n) => n + 12)].filter((n, i, all) => all.indexOf(n) === i).sort((a, b) => a - b);
      for (let k = 0; k < 6; k++) {
        if (k > 0 && this.rng() > busy) continue;
        const n = ladder[Math.min(ladder.length - 1, k === 0 ? 0 : shape[k]!)]!;
        this.put('harp', k === 0 ? Math.max(n, 38) : n, at + bar * BAR + k / 2, 2.6, force * (k === 0 ? 1 : 0.62 + 0.14 * this.rng()));
      }
    });
  }

  /** Reeds breathe the chord in the middle of the bar. */
  reeds(chords: readonly Chord[], at: number, force: number) {
    chords.forEach((c, bar) => {
      const low = c.tones.slice(0, 3).map((n) => (n > 69 ? n - 12 : n));
      low.forEach((n, i) => this.put('concertina', n, at + bar * BAR + (i ? 1 : 0), i ? 1.9 : 2.85, force * (i ? 0.62 : 0.8)));
    });
  }

  piano(chords: readonly Chord[], at: number, force: number, full: boolean) {
    chords.forEach((c, bar) => {
      const t = at + bar * BAR;
      this.put('piano', c.bass, t, 3.1, force);
      if (full) {
        this.put('piano', c.tones[1]! - 12, t + 1, 2.1, force * 0.55);
        this.put('piano', c.tones[2]! - 12, t + 1.5 + (bar % 2) * 0.5, 1.6, force * 0.5);
      }
    });
  }

  /** A held chord to land on. */
  land(chord: Chord, at: number, beats: number, parts: readonly Instrument[], force: number) {
    const has = (p: Instrument) => parts.includes(p);
    this.put('piano', chord.bass, at, beats, force);
    chord.tones.forEach((n, i) => this.put('piano', n, at + 0.06 * (i + 1), beats, force * 0.55));
    if (has('concertina')) chord.tones.slice(0, 3).forEach((n) => this.put('concertina', n, at, beats * 0.8, force * 0.5));
    if (has('cello')) this.put('cello', chord.bass + 12, at, beats * 0.85, force * 0.8);
    if (has('harp')) [chord.bass, chord.bass + 12, ...chord.tones, ...chord.tones.map((n) => n + 12)].forEach((n, i) => this.put('harp', n, at + i * 0.13, beats, force * 0.6));
    if (has('glass')) [chord.tones[1]! + 24, chord.tones[2]! + 24].forEach((n, i) => this.put('glass', n, at + 0.75 + i * 0.5, 3, force * 0.5));
    if (has('voice')) this.put('voice', chord.tones[2]!, at + 0.1, beats * 0.8, force * 0.65);
  }
}

export interface RoundPlan {
  /** Who is on the island to play. */
  parts: readonly Part[];
  lead: Instrument;
  /** 0 sparse .. 1 everyone. */
  fullness: number;
  bpm: number;
  /** The gap was answered, or this is after the ending, so the tune may come home. */
  home?: boolean;
}

/** Which octave each instrument carries the tune in. */
const LEAD_SHIFT: Partial<Record<Instrument, number>> = { cello: -12, glass: 12, piano: 0, concertina: 0, harp: 0, voice: 0 };
const LEAD_FORCE: Partial<Record<Instrument, number>> = { cello: 0.95, glass: 0.66, piano: 0.74, concertina: 0.74, harp: 0.95, voice: 0.88 };

/** Fourteen bars of tune, one empty, and whatever comes after. */
export function round(plan: RoundPlan, rng: Rng): Piece {
  const w = new Writer(rng);
  const { parts, lead, fullness } = plan;
  const has = (p: Part) => parts.includes(p);
  const chords = ROUND_CHORDS;
  const half = 8 * BAR;

  w.line(lead, ROUND, 0, LEAD_FORCE[lead] ?? 0.8, LEAD_SHIFT[lead]);
  if (lead === 'harp') w.line('harp', ROUND, 0, 0.36, -12);
  // The piano stays underneath, and doubles the first bar of each phrase like somebody trying to remember it.
  w.piano(chords, 0, lead === 'piano' ? 0.42 : 0.34, lead === 'piano' || fullness > 0.4);
  if (has('concertina')) {
    if (lead !== 'concertina') w.line('concertina', ROUND_REED, 0, 0.42);
    if (fullness > 0.55 || lead === 'harp') w.reeds(lead === 'harp' ? chords : chords.slice(4), lead === 'harp' ? 0 : 4 * BAR, 0.24);
  }
  if (has('harp') && lead !== 'harp') w.harp(fullness > 0.5 ? chords.slice(0, 13) : chords.slice(4, 13), fullness > 0.5 ? 0 : 4 * BAR, 0.5, 0.55 + 0.4 * fullness);
  if (has('cello') && lead !== 'cello') w.line('cello', ROUND_CELLO, 0, 0.62, 0, 1.06, fullness > 0.5 ? 0 : 4 * BAR);
  if (has('glass') && lead !== 'glass') w.line('glass', ROUND_GLASS, 0, 0.4, 0, 2, fullness > 0.6 ? 0 : half);
  if (has('voice') && lead !== 'voice') w.line('voice', ROUND_VOICE, 0, 0.6, 0, 1.05);

  const after = GAP_AT + 4;
  w.land(plan.home ? D : AWAY, after, 7, parts, plan.home ? 0.55 : 0.36);
  return { notes: w.notes, length: after + 8, gap: GAP_AT, bpm: plan.bpm };
}

/** The second tune, from the third light on. */
export function crossing(plan: RoundPlan, rng: Rng): Piece {
  const w = new Writer(rng);
  const has = (p: Part) => plan.parts.includes(p);
  const lead = plan.lead;
  w.line(lead, CROSSING, 0, (LEAD_FORCE[lead] ?? 0.8) * 0.95, LEAD_SHIFT[lead]);
  w.piano(CROSSING_CHORDS, 0, 0.34, true);
  if (has('concertina') && lead !== 'concertina') w.reeds(CROSSING_CHORDS.slice(8), 8 * BAR, 0.24);
  if (has('harp') && lead !== 'harp') w.harp(CROSSING_CHORDS, 0, 0.42, 0.45 + 0.3 * plan.fullness);
  if (has('cello') && lead !== 'cello') w.line('cello', CROSSING_CELLO, 0, 0.6, 0, 1.06);
  if (has('voice') && lead !== 'voice') w.line('voice', CROSSING_VOICE, 0, 0.52, 0, 1.05);
  const end = barsOf(CROSSING_CHORDS);
  w.land(AWAY, end, 6, plan.parts, 0.3);
  return { notes: w.notes, length: end + 8, bpm: plan.bpm };
}

/** Weather with notes in it. Nothing to follow, only somewhere to be. */
export function drift(plan: RoundPlan, rng: Rng): Piece {
  const w = new Writer(rng);
  const has = (p: Part) => plan.parts.includes(p);
  const walks = [[D, G9, BM, AS], [BM, G, DF, EM], [G9, D, EM, BM], [D, BM, G, FM]] as const;
  const chords = [...rng.pick(walks), ...rng.pick(walks)];
  const scale = [74, 76, 78, 81, 83, 86];
  chords.forEach((c, i) => {
    const t = i * 6;
    w.put('piano', c.bass, t, 6, 0.36);
    w.put('piano', c.tones[1]!, t + 1.5, 4, 0.22);
    if (rng() < 0.7) w.put('piano', rng.pick(scale), t + 2 + rng.int(0, 5) * 0.5, 4, 0.3);
    if (has('cello') && i % 2 === 0) w.put('cello', c.bass + 12, t, 6.1, 0.42);
    if (has('concertina') && i % 4 === 1) c.tones.slice(0, 2).forEach((n) => w.put('concertina', n, t, 5, 0.24));
    if (has('harp') && i % 2 === 1) [c.bass, c.bass + 12, ...c.tones, c.tones[0]! + 12, c.tones[1]! + 12].forEach((n, k) => w.put('harp', n, t + 1 + k * 0.5, 3, 0.4 - k * 0.02));
    if (has('glass') && rng() < 0.8) { const n = rng.pick(scale); w.put('glass', n + 12, t + 3, 3, 0.34); w.put('glass', n + 7 > 90 ? n : n + 12, t + 4.5, 3, 0.2); }
    if (has('voice') && i % 4 === 2) w.put('voice', rng.pick(c.tones), t, 5.6, 0.36);
  });
  return { notes: w.notes, length: chords.length * 6 + 2, bpm: plan.bpm };
}

/** Before any light: the piano reaches for the tune and loses it. */
export function remembering(rng: Rng, how: number): Piece {
  const w = new Writer(rng);
  const from = [0, 12, 24][how % 3]!;
  let t = 0, at = 0;
  for (const [midi, beats] of ROUND) {
    if (t >= from && t < from + 12) { w.put('piano', midi, at, beats * 1.6, 0.6 - 0.012 * at); at += beats * 1.12; }
    t += beats;
  }
  ROUND_CHORDS.slice(from / 3, from / 3 + 4).forEach((c, i) => w.put('piano', c.bass, i * 3.36, 4, 0.36));
  return { notes: w.notes, length: at + 5, bpm: 62 };
}

/** The last round, up to the silence. Each keeper comes in, in the order you met them. */
export function lastRound(rng: Rng): Piece {
  const w = new Writer(rng);
  const c = ROUND_CHORDS;
  w.piano(c, 0, 0.36, true);
  w.line('concertina', ROUND, 0, 0.74, 0, 1.04, 0, 24);
  w.harp(c.slice(2, 13), 2 * BAR, 0.55, 0.92);
  w.line('cello', ROUND_CELLO, 0, 0.78, 0, 1.06, 4 * BAR);
  w.line('glass', ROUND_GLASS, 0, 0.46, 0, 2, 6 * BAR);
  w.line('voice', ROUND, 0, 0.9, 0, 1.05, 24);
  w.line('concertina', ROUND, 0, 0.5, -12, 1.04, 24);
  w.reeds(c.slice(8), 8 * BAR, 0.26);
  return { notes: w.notes, length: GAP_AT, gap: GAP_AT, bpm: 70 };
}

/** What the whistle lets loose. Beat 0 is the moment the fourth note lands. */
export function comingHome(tune: readonly number[], rng: Rng): Piece & { answer: number } {
  const w = new Writer(rng);
  const all: readonly Part[] = PARTS;
  // Home, at last, from the bottom of the piano to the top of the glass.
  w.land(D, 0, 6, all, 0.9);
  w.put('piano', 26, 0, 8, 0.8);
  w.put('drum', 0.5, 0, 2, 0.8);
  w.harp([D, D], 6, 0.5, 1);
  w.put('cello', 57, 6, 3, 0.7); w.put('cello', 54, 9, 3, 0.7);
  const s = 12;
  const c = [...ROUND_CHORDS, D, D] as const;
  // Now the tune has her four notes in it: voices and reeds carry it, the cello climbs, the glass never stops ringing.
  w.line('voice', ROUND, s, 1, 0, 1.05);
  w.line('concertina', ROUND, s, 0.7, 0, 1.04);
  w.line('piano', ROUND, s, 0.6, 12, 1.4);
  w.line('cello', ROUND_CELLO, s, 0.9, 0, 1.06);
  w.line('cello', ROUND_VOICE, s, 0.55, -12, 1.06, 12);
  w.line('glass', ROUND_GLASS, s, 0.55, 0, 2);
  w.harp(c, s, 0.72, 1);
  w.piano(c, s, 0.62, true);
  w.reeds(c, s, 0.34);
  c.forEach((_, bar) => {
    w.put('drum', 1, s + bar * BAR, 1, bar % 4 === 0 ? 0.85 : 0.6);
    w.put('drum', 1, s + bar * BAR + 2, 1, 0.3);
    if (bar % 2) w.put('drum', 1, s + bar * BAR + 2.5, 1, 0.26);
  });
  // This time the island whistles it: every part has the four notes, one after another.
  const four = tune.map((i) => STONE_NOTES[i]!);
  const g = s + GAP_AT;
  four.forEach((n, i) => {
    const at = g + [0, 0.5, 1, 2][i]!;
    const len = i === 3 ? 4 : 0.6;
    w.put('voice', n, at, len, 1); w.put('concertina', n, at, len, 0.7); w.put('glass', n + 12, at, 3, 0.6);
    w.put('piano', n + 12, at, len + 1, 0.7); w.put('cello', n - 12, at, len, 0.8);
  });
  // And quietly to bed.
  const q = g + 6;
  const last: Line = [[69, 1.5], [71, 0.5], [74, 1], [76, 1.5], [74, 0.5], [71, 1], [74, 2], [71, 1], [69, 3]];
  w.line('piano', last, q + 3, 0.6, 0, 1.6);
  [D, AC, G, D].forEach((ch, i) => { w.put('piano', ch.bass, q + 3 + i * 3, 4, 0.36); w.put('cello', ch.bass + 12, q + 3 + i * 3, 3.1, 0.46 - i * 0.05); });
  w.put('harp', 50, q + 15, 4, 0.5); w.put('harp', 57, q + 15.5, 4, 0.42); w.put('harp', 62, q + 16, 4, 0.4); w.put('harp', 66, q + 16.5, 4, 0.36); w.put('harp', 69, q + 17, 5, 0.34);
  // Then nothing. Then, a long way off, somebody small.
  const answer = q + 25;
  w.put('far-whistle', 1, answer, 3, 1);
  return { notes: w.notes, length: answer + 12, bpm: 74, answer };
}
