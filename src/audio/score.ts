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
interface Chord {
  bass: number;
  tones: readonly number[];
  /** What the harp may add on top; the tones an octave up unless they would rub. */
  high?: readonly number[];
}
const above = (c: Chord) => c.high ?? c.tones.map((n) => n + 12);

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
const AWAY: Chord = { bass: 47, tones: [62, 66, 69, 73], high: [81] };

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
  [54, 2], [57, 1], [59, 2], [57, 1], [54, 1.5], [52, 0.5], [50, 1], [49, 3],
  [55, 1], [57, 1], [59, 1], [57, 3],
];
const ROUND_VOICE: Line = [
  [0, 12],
  [66, 3], [69, 3], [71, 2], [69, 1], [73, 3],
  [74, 3], [71, 2], [74, 1], [78, 1.5], [76, 0.5], [74, 1], [73, 3],
  [74, 2], [71, 1], [74, 3],
];
/** Reeds answer at the ends of phrases, where the tune holds still. */
const ROUND_REED: Line = [
  [0, 9], [62, 1], [64, 1], [66, 1],
  [0, 9], [69, 1], [71, 1], [73, 1],
  [0, 9], [66, 1], [64, 1], [61, 1],
  [0, 3], [64, 1], [62, 1], [64, 1],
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

/** Slow down between two beats, like people listening to each other. Everything later moves with it. */
function ease(piece: Piece, from: number, to: number, extra: number): Piece {
  const warp = (b: number) => (b <= from ? b : b >= to ? b + extra : b + extra * ((b - from) / (to - from)) ** 2);
  for (const n of piece.notes) { const end = warp(n.at + n.length); n.at = warp(n.at); n.length = end - n.at; }
  piece.length = warp(piece.length);
  if (piece.gap !== undefined) piece.gap = warp(piece.gap);
  return piece;
}

/* ---------- writing it out ---------- */

const barsOf = (chords: readonly Chord[]) => chords.length * BAR;

const SCALE = [2, 4, 6, 7, 9, 11, 1];
/** The next note up in D. */
const stepUp = (midi: number) => { let n = midi + 1; while (!SCALE.includes(n % 12)) n++; return n; };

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

  /** The same tune by somebody who has played it a thousand times: cuts and little turns, never in the same places. */
  dress(part: Instrument, often: number) {
    for (const n of this.notes.filter((x) => x.part === part && x.at >= 3 && x.length >= 0.9)) {
      if (this.rng() > often) continue;
      const above = stepUp(n.midi);
      if (n.length > 1.4 && n.length < 2.2 && this.rng() < 0.4) {
        // A turn: the note, the one above, the note again.
        this.put(part, above, n.at + 0.5, 0.26, n.force * 0.8);
        this.put(part, n.midi, n.at + 0.75, n.length - 0.75, n.force * 0.9);
        n.length = 0.52;
      } else if (n.at % BAR === 0) this.put(part, above, n.at - 0.13, 0.14, n.force * 0.62);
    }
  }

  /** Rolling harp, two to the beat. */
  harp(chords: readonly Chord[], at: number, force: number, busy: number) {
    const shapes = [[0, 2, 3, 5, 4, 3], [0, 2, 4, 3, 5, 3], [0, 3, 2, 4, 3, 5]] as const;
    chords.forEach((c, bar) => {
      const shape = this.rng.pick(shapes);
      const ladder = [c.bass, c.bass + 12, ...c.tones, ...above(c)].filter((n, i, all) => all.indexOf(n) === i).sort((a, b) => a - b);
      for (let k = 0; k < 6; k++) {
        if (k > 0 && this.rng() > busy) continue;
        const n = ladder[Math.min(ladder.length - 1, k === 0 ? 0 : shape[k]!)]!;
        this.put('harp', n < 38 ? n + 12 : n, at + bar * BAR + k / 2, Math.min(2.6, BAR - k / 2 + 0.45), force * (k === 0 ? 1 : 0.62 + 0.14 * this.rng()));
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
    if (has('harp')) [chord.bass, chord.bass + 12, ...chord.tones, ...above(chord)].forEach((n, i) => this.put('harp', n, at + i * 0.13, beats, force * 0.6));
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
  /** Everyone from the first bar, for when a lamp has just been lit. */
  together?: boolean;
  /** 0..1, how freely the leader decorates the tune. */
  dressed?: number;
  /** The gap was answered, or this is after the ending, so the tune may come home. */
  home?: boolean;
}

/** Which octave each instrument carries the tune in. */
const LEAD_SHIFT: Partial<Record<Instrument, number>> = { cello: -12, glass: 12, piano: 0, concertina: 0, harp: 0, voice: 0 };
const LEAD_FORCE: Partial<Record<Instrument, number>> = { cello: 0.95, glass: 0.66, piano: 0.74, concertina: 0.74, harp: 0.95, voice: 0.88 };

interface Tune {
  line: Line;
  chords: readonly Chord[];
  cello: Line;
  voice: Line;
  /** Reeds answering at the ends of phrases. */
  reed?: Line;
  glass?: Line;
}
const THE_ROUND: Tune = { line: ROUND, chords: ROUND_CHORDS, cello: ROUND_CELLO, voice: ROUND_VOICE, reed: ROUND_REED, glass: ROUND_GLASS };
const THE_CROSSING: Tune = { line: CROSSING, chords: CROSSING_CHORDS, cello: CROSSING_CELLO, voice: CROSSING_VOICE };

/** Four bars. Nobody's part in the music stays the same for longer than two of these. */
const PHRASE = 4 * BAR;

/**
 * Play a tune the way five people would: one starts, others join, the tune is handed over half-way with most of the
 * room dropping out to listen, and everybody comes back for the end.
 */
function perform(w: Writer, tune: Tune, plan: RoundPlan, rng: Rng) {
  const { lead, fullness } = plan;
  const { chords } = tune;
  const end = barsOf(chords);
  const phrases = Math.ceil(end / PHRASE);
  const others = plan.parts.filter((p) => p !== lead);
  for (let i = others.length - 1; i > 0; i--) { const j = rng.int(0, i); [others[i], others[j]] = [others[j]!, others[i]!]; }
  const second: Instrument = others[0] ?? (lead === 'piano' ? 'piano' : rng() < 0.5 ? 'piano' : lead);
  const leader = (phrase: number) => (phrase < 2 ? lead : second);
  const last = phrases - 1;

  const joins = (i: number, phrase: number) => {
    if (phrase === last) return true;
    if (phrase === 0) return plan.together === true || (i === 1 && fullness > 0.6);
    if (phrase === 1) return i < Math.ceil(others.length * (plan.together ? 0.3 : 0.45 + 0.5 * fullness));
    return i === others.length - 1 && others.length > 1;
  };
  const accompany = (part: Part, from: number, to: number) => {
    const some = chords.slice(from / BAR, to / BAR);
    if (part === 'concertina') {
      if (tune.reed) w.line(part, tune.reed, 0, 0.42, 0, 1.04, from, to);
      if (!tune.reed || fullness > 0.55 || from > 0) w.reeds(some, from, 0.24);
    } else if (part === 'harp') w.harp(some, from, 0.48, 0.55 + 0.4 * fullness);
    else if (part === 'cello') w.line(part, tune.cello, 0, 0.62, 0, 1.06, from, to);
    else if (part === 'voice') w.line(part, tune.voice, 0, 0.58, 0, 1.05, from, to);
    else if (tune.glass) w.line(part, tune.glass, 0, 0.4, 0, 2, from, to);
    else some.forEach((c, i) => w.put(part, c.tones[(i * 2) % 3]! + 24, from + i * BAR + 1.5, 3, 0.34));
  };

  for (let p = 0; p < phrases; p++) {
    const from = p * PHRASE, to = Math.min(end, from + PHRASE);
    const who = leader(p);
    w.line(who, tune.line, 0, LEAD_FORCE[who] ?? 0.8, LEAD_SHIFT[who], 1.04, from, to);
    if (who === 'harp') w.line(who, tune.line, 0, 0.36, -12, 1.04, from, to);
    let company = 0;
    for (const part of plan.parts) {
      if (part === who) continue;
      const i = others.indexOf(part);
      if (i < 0 ? p !== last : !joins(i, p)) continue;
      accompany(part, from, to);
      company++;
    }
    // The piano holds the floor, except when the tune has just changed hands and somebody else can.
    if (p !== 2 || company === 0 || who === 'piano') w.piano(chords.slice(from / BAR, to / BAR), from, who === 'piano' ? 0.42 : 0.34, who === 'piano' || p === last || fullness > 0.4);
  }
  if (plan.dressed) for (const part of new Set([lead, second])) if (part === 'concertina' || part === 'harp' || part === 'piano') w.dress(part, plan.dressed);
}

/** Fourteen bars of tune, one empty, and whatever comes after. */
export function round(plan: RoundPlan, rng: Rng): Piece {
  const w = new Writer(rng);
  perform(w, THE_ROUND, plan, rng);
  const after = GAP_AT + 4;
  w.land(plan.home ? D : AWAY, after, 7, plan.parts, plan.home ? 0.55 : 0.36);
  return ease({ notes: w.notes, length: after + 8, gap: GAP_AT, bpm: plan.bpm }, GAP_AT - 7, GAP_AT, 0.8);
}

/** The second tune, from the second light on. */
export function crossing(plan: RoundPlan, rng: Rng): Piece {
  const w = new Writer(rng);
  perform(w, THE_CROSSING, plan, rng);
  const end = barsOf(CROSSING_CHORDS);
  w.land(AWAY, end, 6, plan.parts, 0.3);
  return ease({ notes: w.notes, length: end + 8, bpm: plan.bpm }, end - 6, end, 0.9);
}

/** Among the singing stones: hardly music at all, so their four notes stay clear, but never the same hands twice running. */
export function listening(parts: readonly Part[], rng: Rng): Piece {
  const w = new Writer(rng);
  const order: Instrument[] = ['piano', ...parts];
  let at = 0;
  for (let i = 0; i < order.length; i++) {
    const part = order[i]!;
    const low = part === 'concertina' ? 62 : 50;
    w.put(part, low, at, 7, 0.4);
    w.put(part, low + 7, at + (part === 'harp' || part === 'piano' ? 1 : 0.2), 6.5, 0.34);
    if (part === 'harp' || part === 'piano') w.put(part, low + 12, at + 2, 5, 0.28);
    at += 8 + rng.int(0, 2);
  }
  return { notes: w.notes, length: at, bpm: 60 };
}

/** A lamp catches: one great chord, then the newcomer has the tune and everyone gets behind them. Beat 0 is the flame. */
export const ARRIVAL = 4;
export function arrival(index: number, rng: Rng): Piece {
  const lead = PARTS[index]!;
  const parts = PARTS.slice(0, index + 1);
  const last = index === PARTS.length - 1;
  // The last keeper hums the first line by herself. The rest is being saved.
  const piece = round({ parts: last ? [lead] : parts, lead, fullness: last ? 0 : 1, together: !last, bpm: last ? 62 : 70 }, rng);
  if (last) { piece.notes = piece.notes.filter((n) => n.at < 12); piece.length = 17; piece.gap = undefined; }
  // Ten seconds of daylight going round, then it steps back so there is quiet to read in.
  for (const n of piece.notes) { n.force *= last ? 0.72 : n.at < 12 ? 1.12 : 0.74; n.at += ARRIVAL; }
  const w = new Writer(rng);
  w.land(D, 0, 5, parts, 0.95);
  w.put('piano', 26, 0, 7, 0.85);
  w.put('drum', 1, 0, 2, 0.95);
  const top = LEAD_SHIFT[lead] ?? 0;
  for (const n of [62, 69, 74]) w.put(lead, n + top, 0.4, 4.2, 0.72);
  if (!last) {
    w.line(lead, ROUND, ARRIVAL, 0.6, top + (lead === 'cello' ? 12 : lead === 'glass' ? 0 : -12), 1.04, 0, 12);
    for (let bar = 0; bar < 4; bar++) { w.put('drum', 1, ARRIVAL + bar * BAR, 1, 0.75 - bar * 0.1); w.put('drum', 1, ARRIVAL + bar * BAR + 2, 1, 0.34); }
  }
  piece.notes.push(...w.notes);
  piece.length += ARRIVAL;
  if (piece.gap !== undefined) piece.gap += ARRIVAL;
  return piece;
}

/** The great lens takes the four beams one at a time, and a chord is built from the floor up. */
export function gathering(caught: number): Note[] {
  const tiers: readonly (readonly [Instrument, number, number])[][] = [
    [['piano', 38, 0.7], ['cello', 50, 0.7]],
    [['cello', 57, 0.62], ['concertina', 62, 0.42], ['harp', 57, 0.6]],
    [['concertina', 66, 0.42], ['concertina', 69, 0.42], ['harp', 66, 0.6], ['harp', 69, 0.6]],
    [['harp', 74, 0.7], ['harp', 78, 0.7], ['harp', 81, 0.7], ['glass', 86, 0.6], ['glass', 93, 0.55], ['piano', 74, 0.5]],
  ];
  return tiers.slice(0, caught + 1).flat().map(([part, midi, force], i) => ({ at: i * 0.09, part, midi, length: 5.5, force }));
}

/* ---------- Leaping off a lighthouse ---------- */

const SOAR: Line = [
  [74, 2], [76, 1],                [76, 1.5], [78, 0.5], [76, 1],  [78, 2], [81, 1],              [81, 2], [78, 1],
  [83, 1.5], [81, 0.5], [78, 1],   [76, 2], [73, 1],               [74, 3],                       [0, 1], [69, 1], [74, 1],
  [79, 2], [78, 1],                [76, 1.5], [78, 0.5], [81, 1],  [78, 2], [74, 1],              [73, 2], [69, 1],
  [71, 1], [74, 1], [78, 1],       [76, 3],                        [76, 1.5], [74, 0.5], [73, 1], [74, 3],
];
const SOAR_CHORDS = [G, A, BM, DF, G, A, D, D, G, A, BM, FM, G, AS, A, D] as const;

export function soar(plan: RoundPlan, rng: Rng): Piece {
  const w = new Writer(rng);
  const { parts, lead } = plan;
  w.line(lead, SOAR, 0, (LEAD_FORCE[lead] ?? 0.8) * 1.05, LEAD_SHIFT[lead]);
  if (lead !== 'piano') w.line('piano', SOAR, 0, 0.5, lead === 'cello' ? 12 : 0, 1.5);
  w.piano(SOAR_CHORDS, 0, 0.5, true);
  if (parts.includes('harp') && lead !== 'harp') w.harp(SOAR_CHORDS, 0, 0.6, 1);
  if (parts.includes('concertina') && lead !== 'concertina') w.reeds(SOAR_CHORDS, 0, 0.32);
  if (parts.includes('cello') && lead !== 'cello') SOAR_CHORDS.forEach((c, i) => { const low = c.bass < 45 ? c.bass + 12 : c.bass; w.put('cello', low, i * BAR, 2.05, 0.66); w.put('cello', c.tones[1]! - 12 > low ? c.tones[1]! - 12 : c.tones[2]! - 12, i * BAR + 2, 1, 0.5); });
  if (parts.includes('glass')) SOAR_CHORDS.forEach((c, i) => { w.put('glass', c.tones[0]! + 24, i * BAR + 1, 2, 0.42); w.put('glass', c.tones[2]! + 24, i * BAR + 2, 2, 0.36); });
  return { notes: w.notes, length: SOAR_CHORDS.length * BAR + 1, bpm: 88 };
}

/* ---------- At a gallop ---------- */

/** Four bars that end on tiptoe, where the round would have stopped and waited. */
const TURN: Line = [[78, 1], [76, 1], [74, 1], [73, 1], [71, 1], [73, 1]];

/**
 * The round, three times as fast, which turns it into a dance. It does not stop at the gap, because nobody could at this
 * speed: it runs on up into the leaping tune and comes round again with somebody else in front. Bar 0 is a run-up.
 */
export function gallop(parts: readonly Part[], rng: Rng, turn: number): Piece {
  const w = new Writer(rng);
  const has = (p: Part) => parts.includes(p);
  const fast: Instrument[] = ['piano', ...parts.filter((p) => p === 'concertina' || p === 'harp')];
  const broad: Instrument[] = has('voice') ? ['voice'] : has('cello') ? ['cello'] : has('concertina') ? ['concertina'] : ['piano'];
  // The newest quick player leads first.
  const lead = fast[(fast.length - 1 + turn) % fast.length]!;
  const singer = broad[0]!;
  const chords: Chord[] = [...ROUND_CHORDS, AS, A, ...SOAR_CHORDS];
  const a = BAR, b = a + 16 * BAR, end = b + 16 * BAR;

  // The run-up: a roll on the drum and a hand up the strings.
  for (let k = 0; k < 6; k++) w.put('drum', 1, k / 2, 0.5, 0.25 + 0.08 * k);
  [57, 61, 64, 69, 73, 76].forEach((n, k) => w.put(has('harp') ? 'harp' : 'piano', n, k / 2, 1.5, 0.4 + 0.06 * k));

  w.line(lead, ROUND, a, (LEAD_FORCE[lead] ?? 0.8) * 1.05, LEAD_SHIFT[lead], lead === 'concertina' ? 0.92 : 1.6);
  w.line(lead, TURN, a + 14 * BAR, (LEAD_FORCE[lead] ?? 0.8) * 1.05, LEAD_SHIFT[lead], lead === 'concertina' ? 0.92 : 1.6);
  if (lead !== 'piano') w.line('piano', ROUND, a + 0, 0.46, 12, 1.6, 8 * BAR);
  w.line(singer, SOAR, b, (LEAD_FORCE[singer] ?? 0.8) * 1.1, LEAD_SHIFT[singer]);
  if (singer !== 'piano') w.line('piano', SOAR, b, 0.56, 0, 1.6);
  if (has('concertina') && singer !== 'concertina') w.line('concertina', SOAR, b, 0.56, -12, 0.96, 8 * BAR);

  chords.forEach((c, bar) => {
    const t = a + bar * BAR, second = bar >= 16;
    // Left hand and drum are the horse: one, and-three.
    w.put('piano', c.bass, t, 1.6, bar % 4 ? 0.52 : 0.66);
    w.put('piano', c.tones[1]! - 12, t + 1.5, 0.8, 0.34); w.put('piano', c.tones[2]! - 12, t + 2, 1, 0.42);
    w.put('drum', 1, t, 1, bar % 4 ? 0.6 : 0.82); w.put('drum', 1, t + 1.5, 0.5, 0.26); w.put('drum', 1, t + 2, 0.5, 0.42);
    if (has('cello') && !(second && singer === 'cello')) {
      const low = c.bass < 45 ? c.bass + 12 : c.bass;
      if (bar % 2 === 0) w.put('cello', low, t, 2.9, 0.74); else { w.put('cello', low, t, 1.45, 0.72); w.put('cello', c.tones.map((n) => n - 12).find((n) => n > low) ?? low, t + 1.5, 1.4, 0.6); }
    }
    if (has('glass') && bar % 2 === 1) { w.put('glass', c.tones[1]! + 24, t + 1, 3, 0.4); w.put('glass', c.tones[2]! + 24, t + 2, 3, 0.36); }
    if (has('voice') && !second && bar >= 8) w.put('voice', c.tones[bar % 2 ? 1 : 2]!, t, 3, 0.52);
  });
  if (has('harp') && lead !== 'harp') w.harp(chords, a, 0.5, 0.95); else if (has('harp')) w.harp(SOAR_CHORDS, b, 0.6, 1);
  if (has('concertina') && lead !== 'concertina') w.reeds(chords.slice(4, 16), a + 4 * BAR, 0.28);
  return { notes: w.notes, length: end, bpm: 172 };
}

/**
 * The stones have rung the whistle and the sea is leaving. Everyone plays the four notes back, slowly, but over a chord
 * that is not home: that is being kept for later.
 */
export function recognised(tune: readonly number[], parts: readonly Part[], rng: Rng): Piece {
  const w = new Writer(rng);
  const under = [G, A, BM] as const;
  tune.forEach((stone, i) => {
    const n = STONE_NOTES[stone]!;
    const at = [0, 1.5, 3, 6][i]!;
    const beats = [1.6, 1.6, 3.1, 7][i]!;
    w.put('piano', n, at, beats + 2, 0.72); w.put('piano', n + 12, at, beats + 2, 0.5);
    if (parts.includes('concertina')) w.put('concertina', n, at, beats, 0.6);
    if (parts.includes('harp')) { w.put('harp', n, at, 4, 0.7); w.put('harp', n - 12, at + 0.12, 4, 0.55); }
    if (parts.includes('cello')) w.put('cello', n - 12, at, beats, 0.8);
    const c = i < 3 ? under[i]! : BM;
    w.put('piano', c.bass, at, beats + 1, 0.6);
    if (i === 2) w.put('drum', 1, at, 1, 0.5);
  });
  w.put('drum', 1, 6, 2, 0.8);
  w.harp([BM, BM, G9], 6, 0.5, 1);
  return { notes: w.notes, length: 17, bpm: 66 };
}

/** Feet on the ground again. */
export function landing(parts: readonly Part[], rng: Rng): Piece {
  const w = new Writer(rng);
  w.land(D, 0, 5, parts, 0.55);
  return { notes: w.notes, length: 7, bpm: 72 };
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
    if (t >= from && t < from + 12) { w.put('piano', midi, at, beats * 1.6, 0.76 - 0.012 * at); at += beats * 1.12; }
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
  return ease({ notes: w.notes, length: GAP_AT, gap: GAP_AT, bpm: 70 }, GAP_AT - 8, GAP_AT, 1.5);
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
  // The chord does not die away. It opens.
  for (const n of [62, 66, 69, 74]) w.put('voice', n, 3, 9.2, 0.62);
  for (const n of [50, 57]) w.put('cello', n, 3.5, 8.6, 0.72);
  w.put('concertina', 66, 5, 7, 0.4); w.put('concertina', 69, 7, 5, 0.42);
  ROUND_GLASS.slice(0, 2).forEach(([n], i) => w.put('glass', n || 93, 4 + i * 2, 4, 0.4));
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
  // It starts as a promise and grows into it.
  for (const n of w.notes) if (n.at >= s) n.force *= 0.7 + 0.3 * Math.min(1, (n.at - s) / 27);
  // And quietly to bed.
  const q = g + 6;
  const last: Line = [[69, 1.5], [71, 0.5], [74, 1], [76, 1.5], [74, 0.5], [71, 1], [74, 2], [71, 1], [69, 3]];
  w.line('piano', last, q + 3, 0.6, 0, 1.6);
  [D, AC, G, D].forEach((ch, i) => { w.put('piano', ch.bass, q + 3 + i * 3, 4, 0.36); w.put('cello', ch.bass + 12, q + 3 + i * 3, 3.1, 0.46 - i * 0.05); });
  w.put('harp', 50, q + 15, 4, 0.5); w.put('harp', 57, q + 15.5, 4, 0.42); w.put('harp', 62, q + 16, 4, 0.4); w.put('harp', 66, q + 16.5, 4, 0.36); w.put('harp', 69, q + 17, 5, 0.34);
  // Then nothing. Then, a long way off, somebody small.
  const answer = q + 23;
  w.put('far-whistle', 1, answer, 3, 1);
  return { notes: w.notes, length: answer + 12, bpm: 74, answer };
}
