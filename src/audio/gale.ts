/*
 * What is played while she rows out on a call. Six to the bar and one bar to a pull, low down, because the top of it belongs to the
 * whistles of the people she is looking for. Each one she gets into the boat lifts it, and once nobody is left in the water it turns
 * into the keepers' own tune, which is what the lamps have been playing at her the whole time.
 */
import type { Rng } from '../core/rng';
import { ROUND_CHORDS, ROUND_OPENING, type Instrument, type Note, type Piece } from './score';

/** Bass, and the notes above it. */
type Chord = readonly [bass: number, ...tones: number[]];
const Dm: Chord = [38, 57, 62, 65], D5: Chord = [38, 57, 62, 62], C: Chord = [36, 55, 60, 64], Bb: Chord = [34, 58, 62, 65], F: Chord = [41, 57, 60, 65], G: Chord = [43, 59, 62, 67], A: Chord = [45, 57, 61, 64], Am: Chord = [45, 57, 60, 64];

const ROADS: readonly (readonly Chord[])[] = [
  [D5, D5, D5, D5, D5, D5, C, C],
  [F, C, Dm, Dm, Bb, F, C, Am],
  [G, Dm, F, C, G, Bb, C, A],
];
export const BAR = 6;
/** Beats a minute if she pulls as hard as she can: a bar to a stroke. */
const PACE = (60 / 1.46) * BAR;

export interface Gale {
  /** How many are in the boat. */
  saved: number;
  /** Nobody is left in the water. */
  home: boolean;
  /** 0..1: how long they have been in it. */
  late: number;
}

/** Eight pulls of it. */
export function gale({ saved, home, late }: Gale, rng: Rng): Piece {
  const notes: Note[] = [];
  const put = (part: Instrument, midi: number, at: number, length: number, force: number) => { notes.push({ part, midi, at, length, force }); };
  const road: readonly Chord[] = home ? ROUND_CHORDS.slice(0, 8).map((c) => [c.bass, ...c.tones] as const) : ROADS[Math.min(2, saved)]!;
  const some = saved > 0;
  /** With nobody in the boat there is nothing to strike up about. */
  const drive = home && !some ? 0 : 1;

  for (const at of [0, 4 * BAR]) if (!home) put('drones', 38, at, 4 * BAR, 0.75);
  road.forEach(([bass, ...tones], bar) => {
    const at = bar * BAR;
    // Two bars of the same thing are one long bow.
    if (road[bar - 1] !== road[bar] || bar % 2 === 0) put('cello', bass < 36 ? bass + 12 : bass, at, (road[bar + 1] === road[bar] && bar % 2 === 0 ? 2 : 1) * BAR * 1.04, 0.42 + 0.1 * late);
    if (saved > 1 || home) put('cello', tones[0]!, at, BAR * 1.03, 0.3);
    if (!drive) return;

    // The stick: down with the oars, and running up to the next pull.
    put('bodhran', 1, at, 1, bar % 2 ? 0.7 : 0.85);
    put('bodhran', 2, at + 2, 1, 0.3);
    put('bodhran', 1, at + 3, 1, 0.46);
    put('bodhran', 2, at + 4, 1, 0.26 + 0.1 * rng());
    put('bodhran', 2, at + 5, 1, 0.48);
    if (late > 0.5 || bar === 7) for (const u of [1, 2.5, 4.5, 5.5]) put('bodhran', 2, at + u, 0.5, 0.2 + 0.14 * late);
    if (bar % 4 === 0) put('drum', 1, at, 3, 0.62);

    // A string that will not leave it alone.
    const fifth = bass + 7 + (bass < 40 ? 12 : 0), root = bass + 12;
    ([[0, root, 0.62], [1, fifth, 0.34], [2, root, 0.36], [3, fifth, 0.52], [4, root, 0.32], [5, tones[tones.length - 1]!, 0.42]] as const).forEach(([u, midi, force]) => put('bouzouki', midi, at + u, 1.3, force + 0.06 * late));

    // Before there is a fiddle, the same string an octave up, or a small speaker would hear only weather.
    if (!some && !home) for (const [u, midi] of [[0, root + 12], [3, fifth + 12], [5, tones[1]! + 12]] as const) put('bouzouki', midi, at + u, 1.6, u ? 0.44 : 0.56);

    if (some && !home) {
      // One fiddle down on its low strings, rocking.
      const [low, mid, high] = tones as [number, number, number];
      [mid, low, high, mid, high, low].forEach((midi, u) => put('fiddle', midi, at + u, 0.94, (u % 3 ? 0.34 : 0.5) + 0.08 * (saved - 1)));
    }
    if (saved > 1 && !home && bar % 2 === 0) put('voice', tones[2]! + (tones[2]! < 66 ? 12 : 0), at, 2 * BAR, 0.24);
  });

  if (home) {
    // Three beats of theirs to one pull of hers.
    let at = 0;
    for (const [midi, beats] of ROUND_OPENING) {
      put('concertina', midi, at, beats * 2, some ? 0.62 : 0.46);
      if (saved > 1) put('fiddle', midi, at, beats * 2 * 0.96, 0.5);
      if (saved > 2) put('tin', midi + 12, at, beats * 2 * 0.96, 0.55);
      at += beats * 2;
    }
    if (saved > 2) [62, 66, 66, 69, 66, 69, 67, 69].forEach((midi, bar) => put('voice', midi, bar * BAR, BAR, 0.24));
  }
  return { notes, length: 8 * BAR, bpm: PACE };
}

/** Somebody is over the side and into the boat. It climbs, and each time to a higher and an opener place. `at` is in seconds. */
export function lift(saved: number): Note[] {
  const [bass, run] = ([
    [41, [53, 57, 60, 65, 69, 72, 77]],
    [43, [55, 59, 62, 67, 71, 74, 79]],
    [38, [57, 62, 66, 69, 74, 78, 81, 86]],
  ] as const)[Math.min(3, Math.max(1, saved)) - 1]!;
  const notes: Note[] = [];
  const put = (part: Instrument, midi: number, at: number, length: number, force: number) => { notes.push({ part, midi, at, length, force }); };
  const step = 0.085, land = (run.length - 1) * step;
  run.forEach((midi, i) => {
    put('harp', midi, i * step, 2.6, 0.56 + 0.05 * i);
    if (i >= run.length - 4) put('fiddle', midi, i * step, i === run.length - 1 ? 1.5 : step, 0.62);
  });
  put('cello', bass, 0, 2.7, 0.55); put('cello', bass + 7, 0.05, 2.6, 0.42);
  put('voice', run[run.length - 3]!, 0.1, 2.4, 0.36); put('voice', run[run.length - 2]!, 0.25, 2.3, 0.34);
  put('drum', 1, land, 2, 0.75); put('bodhran', 1, land, 1, 0.9);
  if (saved > 2) put('glass', 93, land + 0.09, 2.4, 0.5);
  return notes;
}
/** Seconds before the next eight pulls. */
export const LIFTED = 2.35;

/** Alongside the pier. Home, however many of them there are. `at` is in seconds. */
export function ashore(saved: number): Note[] {
  const open = saved ? [50, 57, 62, 66, 69, 74] : [50, 57, 62, 69];
  return [
    ...[38, 45].map((midi): Note => ({ part: 'cello', midi, at: 0, length: 2.4, force: 0.46 })),
    ...open.map((midi, i): Note => ({ part: 'harp', midi, at: 0.09 * i, length: 3, force: 0.6 })),
    ...(saved ? [{ part: 'drum', midi: 1, at: 0, length: 2, force: 0.6 } as Note] : []),
  ];
}
