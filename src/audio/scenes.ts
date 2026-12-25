/* Music written to a picture: the first sight of each place on the mainland, and the morning after the week. */
import type { Rng } from '../core/rng';
import type { Instrument, Note, Piece } from './score';

export type Arrival = 'slieveleague' | 'glengesh' | 'maghera';
type Heard = readonly [part: Instrument, midi: number, at: number, length: number, force: number];
type Tune = readonly (readonly [midi: number, at: number, length: number, force?: number])[];

const strike = (list: readonly Heard[]): Note[] => list.map(([part, midi, at, length, force]) => ({ part, midi, at, length, force }));
/** Played by somebody, a phrase at a time. */
const play = (part: Instrument, tune: Tune, force: number, from = 0): Note[] => tune.map(([midi, at, length, more]) => ({ part, midi, at: from + at, length, force: force * (more ?? 1), line: true }));

/* ---------- the road: one beat is one second, as the pictures are timed in seconds ---------- */

/** From the foot of the cliffs up to the top of them. One fiddle climbs, and the ground it climbs from gets wider. It stops on a question: the last morning answers it. */
const slieveleague = (): Note[] => [
  ...strike([
    ['cello', 38, 0, 3.7, 0.5], ['cello', 45, 0.7, 3, 0.34],
    ['cello', 47, 3.6, 1.9, 0.46], ['cello', 43, 5.2, 1.5, 0.52], ['cello', 50, 5.2, 1.5, 0.36],
    // Over the edge, and there is all of it.
    ['cello', 42, 6.5, 1.7, 0.66], ['cello', 50, 6.5, 1.7, 0.46], ['drum', 1, 6.5, 3, 0.85],
    ['voice', 66, 6.5, 1.8, 0.4], ['voice', 74, 6.5, 1.8, 0.4], ['voice', 62, 3.6, 2.8, 0.24],
    ['harp', 62, 6.5, 3, 0.5], ['harp', 69, 6.62, 3, 0.5], ['harp', 74, 6.74, 3, 0.52], ['harp', 78, 6.86, 3, 0.54], ['harp', 81, 6.98, 3, 0.56],
    ['cello', 45, 8.1, 4, 0.52], ['cello', 52, 8.1, 4, 0.38], ['voice', 64, 8.2, 4, 0.3], ['voice', 69, 8.2, 4, 0.34],
  ]),
  ...play('fiddle', [[69, 1.7, 0.72], [74, 2.42, 1.15], [76, 3.57, 0.42], [78, 3.99, 0.92], [76, 4.91, 0.32], [74, 5.23, 0.6], [76, 5.83, 0.67, 1.05], [81, 6.5, 1.25, 1.2], [78, 7.75, 0.45], [76, 8.2, 3, 0.9]], 0.66),
];

/** Down over the hairpins. Every bar runs down and is turned back by a bend, until there are no more of them and the sea is there. */
const BENDS = [[81, 78, 74, 76, 78, 79], [78, 74, 71, 73, 74, 76], [74, 71, 67, 69, 71, 73], [71, 69, 66, 64, 66, 61]] as const;
const glengesh = (): Note[] => {
  const unit = 0.187, bar = unit * 6, from = 1.35, land = from + 4 * bar;
  const lilt = [0, 1.14, 2.02, 3, 4.14, 5.02];
  const run = BENDS.flatMap((notes, b) => notes.map((midi, i) => [midi, from + b * bar + lilt[i]! * unit, unit * (i % 3 ? 0.94 : 1.12), i === 0 ? 1.12 : i === 3 ? 1.04 : 0.92] as const));
  return [
    ...strike([[50, 57, 62], [47, 54, 62], [43, 55, 62], [45, 57, 64]].flatMap(([low, mid, high], b) => {
      const at = from + b * bar;
      return [
        ['cello', low! > 47 ? low! - 12 : low!, at, bar * 0.96, 0.44],
        ['bouzouki', low!, at, 0.5, 0.62], ['bouzouki', mid!, at + 2 * unit, 0.4, 0.4], ['bouzouki', low!, at + 3 * unit, 0.5, 0.54], ['bouzouki', high!, at + 5 * unit, 0.4, 0.42],
        ['bodhran', 1, at, 1, 0.8], ['bodhran', 2, at + 2 * unit, 1, 0.36], ['bodhran', 1, at + 3 * unit, 1, 0.58], ['bodhran', 2, at + 4 * unit, 1, 0.3], ['bodhran', 2, at + 5 * unit, 1, 0.44],
      ] as Heard[];
    })),
    // Off the saddle and into it.
    ...strike([['bodhran', 2, from - 3 * unit, 1, 0.4], ['bodhran', 2, from - 2 * unit, 1, 0.5], ['bodhran', 2, from - unit, 1, 0.6], ['cello', 38, 0.1, 1.2, 0.36]]),
    ...strike([
      ['cello', 38, land, 4, 0.56], ['cello', 45, land, 4, 0.4], ['drum', 1, land, 3, 0.6], ['bodhran', 1, land, 1, 0.8], ['bouzouki', 50, land, 2.4, 0.6],
      ...[62, 66, 69, 74, 78, 81].map((midi, i) => ['harp', midi, land + 0.13 * i, 3, 0.46 + 0.02 * i] as const),
      ['concertina', 66, land + 0.05, 3, 0.3], ['concertina', 69, land + 0.05, 3, 0.3],
    ]),
    ...play('fiddle', [...run, [62, land, 0.62, 1.05], [69, land + 0.62, 3, 0.9]], 0.68),
    ...play('flute', [...run.slice(12), [62, land, 0.62], [74, land + 0.62, 3, 0.85]], 0.52),
  ];
};

/** In over the water. A flute, low, and the caves say the end of it back a little after, as they do with everything. */
const maghera = (): Note[] => [
  ...strike([
    ['cello', 40, 0, 4, 0.46], ['cello', 47, 1, 3, 0.3], ['cello', 43, 4, 2.3, 0.44], ['cello', 40, 6.2, 5, 0.5], ['cello', 52, 6.2, 5, 0.3],
    // The swell, running up the sand and drawing back.
    ...[0.2, 2.1, 4, 5.9].flatMap((at, w) => [64, 67, 71, 76, 71, 67].map((midi, i) => ['harp', midi, at + 0.21 * i, 2.4, (0.3 + 0.03 * w) * [0.8, 0.95, 1.1, 1.2, 0.9, 0.7][i]!] as const)),
    ['voice', 74, 5.15, 0.6, 0.26], ['voice', 71, 5.7, 1.7, 0.24], ['voice', 64, 7.4, 3.4, 0.22], ['drum', 1, 6.2, 3, 0.34],
  ]),
  ...play('flute', [[71, 1.5, 0.62], [76, 2.12, 1.1], [78, 3.22, 0.26], [74, 3.48, 0.6], [71, 4.08, 1.25], [69, 5.6, 0.42], [67, 6.02, 0.36], [64, 6.38, 2.8]], 0.68),
];

export function arrival(at: Arrival): Piece {
  const [make, length] = ({ slieveleague: [slieveleague, 12.4], glengesh: [glengesh, 9.6], maghera: [maghera, 11.4] } as const)[at];
  return { notes: make(), length, bpm: 60 };
}

/* ---------- the last morning ---------- */

/** What each picture has in its hands. `wait` is the water, before she whistles from the boat. */
export type Dawn = 'house' | 'chimneys' | 'net' | 'wall' | 'door' | 'wait' | 'home';
export const DAWN_BPM = 82;

/** One air, in four lines and a last one. It begins as Slieve League did on the first day, and this time it comes home. Each line starts on the second beat, after a chord. */
const LINES: readonly { tune: Tune; chords: readonly (readonly [at: number, bass: number, tones: readonly number[]])[] }[] = [
  { tune: [[69, 1, 1], [74, 2, 2], [76, 4, 1], [78, 5, 2], [76, 7, 1], [74, 8, 1], [71, 9, 2.7]], chords: [[0, 38, [62, 69]], [2, 38, [62, 66, 69]], [5, 47, [62, 66, 71]], [8, 43, [62, 67, 71]], [11, 45, [61, 64, 69]]] },
  { tune: [[69, 1, 1], [74, 2, 2], [76, 4, 1], [78, 5, 1], [81, 6, 2], [78, 8, 1], [76, 9, 2.7]], chords: [[0, 38, [62, 69]], [2, 38, [62, 66, 69]], [5, 42, [62, 66, 69]], [8, 43, [62, 67, 71]], [11, 45, [61, 64, 69]]] },
  { tune: [[78, 1, 0.5], [79, 1.5, 0.5], [81, 2, 2], [83, 4, 1], [81, 5, 1.5], [78, 6.5, 0.5], [74, 7, 1], [76, 8, 1], [78, 9, 0.5], [76, 9.5, 0.5], [74, 10, 1.8]], chords: [[0, 43, [62, 67, 71]], [2, 42, [62, 66, 69]], [5, 47, [62, 66, 71]], [8, 43, [62, 67, 71]], [11, 45, [61, 64, 69]]] },
  { tune: [[69, 1, 0.5], [71, 1.5, 0.5], [74, 2, 2], [71, 4, 1], [74, 5, 0.5], [76, 5.5, 0.5], [78, 6, 2], [76, 8, 0.5], [74, 8.5, 0.5], [71, 9, 1], [69, 10, 1.8]], chords: [[0, 47, [62, 66, 71]], [2, 43, [62, 67, 71]], [5, 47, [62, 66, 71]], [8, 40, [59, 64, 67]], [11, 45, [61, 64, 69]]] },
];
const LENGTH = 14;
/** The last line. The short way starts half way along it: the whistle was the first half. */
const HOME: Tune = [[69, 1, 1], [74, 2, 2], [76, 4, 1], [78, 5, 1.5], [79, 6.5, 0.5], [81, 7, 1.5], [78, 8.5, 0.5], [76, 9, 1.5], [73, 10.5, 0.5], [74, 11, 8]];

/** `line` is which line of the air it has come to. Second time round nobody has a tune, only the ground of it. */
export function dawn(of: Dawn, line: number, again: boolean, short: boolean, rng: Rng): Piece {
  const bpm = DAWN_BPM;
  // She is about to whistle, or has. There is one bow under it, and otherwise it is hers.
  if (of === 'door' || of === 'wait') {
    const notes = strike([['cello', 38, 0, 11.5, again ? 0.26 : 0.34], ...(again ? [] : [['harp', 62, 0, 4, 0.34], ['harp', 69, 0.4, 4, 0.32]] as const)]);
    return { notes, length: 11, bpm };
  }
  if (of === 'home') {
    const cut = short ? 5 : 0, last = 11;
    const notes = [
      ...strike([
        ...([[0, 38], [2, 38], [5, 42], [7, 43], [9, 45], [last, 38]] as const).flatMap(([at, bass]) => [['cello', bass, at, at === last ? 9 : 2.6, 0.56], ['cello', bass + (bass > 43 ? 7 : 12), at, at === last ? 9 : 2.6, 0.38]] as Heard[]),
        ...([[0, [62, 66, 69]], [2, [62, 66, 69, 74]], [5, [62, 66, 69, 74]], [7, [62, 67, 71, 74]], [9, [61, 64, 69, 73]], [last, [62, 66, 69, 74, 78, 81, 86]]] as const).flatMap(([at, tones]) => tones.map((midi, i) => ['harp', midi, at + 0.16 * i, 5, 0.44 + 0.02 * i] as const)),
        ['voice', 66, 5, 2, 0.34], ['voice', 74, 5, 2, 0.34], ['voice', 67, 7, 2, 0.38], ['voice', 74, 7, 2, 0.38], ['voice', 64, 9, 2, 0.4], ['voice', 73, 9, 2, 0.4], ['voice', 66, last, 8, 0.4], ['voice', 74, last, 8, 0.4],
        ['drum', 1, 5, 3, 0.5], ['drum', 1, last, 4, 0.75], ['bouzouki', 50, last, 4, 0.55], ['bouzouki', 57, last + 0.04, 4, 0.5],
        ['concertina', 66, last, 8, 0.32], ['concertina', 69, last, 8, 0.32],
      ]),
      ...play('fiddle', HOME, 0.74), ...play('flute', HOME.slice(short ? 3 : 1), 0.56), ...play('concertina', HOME.slice(3, -1), 0.4),
    ];
    return { notes: notes.filter((n) => n.at >= cut).map((n) => ({ ...n, at: n.at - cut })), length: 19 - cut, bpm };
  }
  const { tune, chords } = LINES[line % LINES.length]!;
  const soft = again ? 0.82 : 1;
  const notes = strike(chords.flatMap(([at, bass, tones]) => [
    ['cello', bass, at, (at ? 3 : 2) * 1.03, 0.4 * soft],
    ...tones.map((midi, i) => ['harp', midi, at + 0.5 * i + (at ? 0 : 0.02), 4, (0.36 + 0.06 * rng()) * soft] as const),
  ] as Heard[]));
  if (!again) {
    if (of === 'house') notes.push(...play('fiddle', tune, 0.62));
    // You look along, and you count them.
    if (of === 'chimneys') notes.push(...play('fiddle', tune, 0.6), ...strike([81, 78, 74, 81, 86, 81, 78, 74].map((midi, i) => ['glass', midi, 1 + i, 3, 0.4] as const)));
    if (of === 'net') notes.push(...play('fiddle', tune, 0.6), ...play('concertina', tune.map(([midi, at, long]) => [midi - (midi === 83 || midi === 79 || midi === 76 ? 4 : midi === 78 ? 4 : midi === 81 ? 3 : 5), at, long] as const), 0.36));
    // He does hers and she does his, and neither of them has said a word about it.
    if (of === 'wall') notes.push(...play('fiddle', tune.slice(0, 4), 0.62), ...play('flute', tune.slice(4, 7), 0.62), ...play('fiddle', tune.slice(7), 0.6), ...play('flute', [[66, 9, 1], [64, 10, 1.8]], 0.44));
  }
  return { notes, length: LENGTH, bpm };
}
