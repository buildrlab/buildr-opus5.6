/*
 * The session: old Irish tunes, and three new ones, written as musicians write them down and played as they play them,
 * which is not the same thing. Everybody has the tune at once, each with their own cuts and rolls, and nobody plays it
 * straight.
 *
 * The Five Pots is ours too, and is for rowing: one pull of the oars to a bar.
 *
 * The old tunes are traditional, or by Turlough O'Carolan (1670-1738). Settings checked against:
 *   She Moved Through the Fair      old air, collected by Herbert Hughes, printed 1909
 *   The Maids of Mourne Shore       old air, better known as Down by the Salley Gardens
 *   Si Bheag, Si Mhor               O'Carolan
 *   The Swallowtail                 jig, 19th century (in Kerr's collection)
 *   The Kesh                        jig (in Petrie's collection, 1850s, as Tear the Callies)
 *   The Irish Washerwoman           jig, 18th century
 *   Drowsy Maggie                   reel (in O'Neill, 1907)
 *   The Wind that Shakes the Barley reel
 *   The Harvest Home                hornpipe (The Athole Collection, 1884)
 *   The Breeches Full of Stitches   polka (in Roche, 1912)
 */
import type { Rng } from '../core/rng';
import type { Instrument, Note, Piece } from './score';

export type Kind = 'air' | 'jig' | 'reel' | 'hornpipe' | 'polka' | 'row';

interface Tune {
  name: string;
  kind: Kind;
  /** Notes sharpened by the key. */
  sharps: string;
  /** Where it comes to rest. */
  home: Chord;
  /** Bars, with `|` between. Capital C to B are the octave from middle C, small letters the one above, ' another. A number is a length. */
  parts: { bars: string; chords: string; twice: boolean }[];
  /** A few notes before the first bar. */
  pickup?: string;
}

type Chord = 'D' | 'G' | 'A' | 'Em' | 'Am' | 'C' | 'Bm';
/** Bass, and the notes above it. */
const CHORDS: Record<Chord, readonly [bass: number, ...tones: number[]]> = {
  D: [38, 57, 62, 66], G: [43, 59, 62, 67], A: [45, 57, 61, 64], Em: [40, 55, 59, 64], Am: [45, 57, 60, 64], C: [48, 55, 60, 64], Bm: [47, 59, 62, 66],
};

export const TUNES: readonly Tune[] = [
  {
    name: 'She Moved Through the Fair', kind: 'air', sharps: 'FC', home: 'A', pickup: 'ABc',
    parts: [{ twice: false, chords: 'D A A G A A G D D A A G D D A A D A A G A',
      bars: 'd2c2d2|e2e4|e4dB|G3AA2|A6|A4ef|g2a3e|f2e3c|d2c2d2|e6|e4ef|g2a3e|f2e3c|d2c2d2|e6|e3ABc|d2c2d2|e2e4|e4dB|G4A2|A6' }],
  },
  {
    name: 'The Maids of Mourne Shore', kind: 'air', sharps: 'FC', home: 'D', pickup: 'D2E2',
    parts: [
      { twice: true, chords: 'D A G D G A D D', bars: 'F4E2D2|E4F2A2|B8|A4d2A2|B4A2F2|E6D2|D8|D4D2E2' },
      { twice: false, chords: 'D G A D G G/A D D', bars: 'd4c2A2|B4d4|c6B2|A6A2|B4A2F2|B2c2d2e2|d8|d4D2E2' },
      { twice: false, chords: 'D A G D G A D D', bars: 'F4E2D2|E4F2A2|B8|A4d2A2|B4A2F2|E6D2|D8|D8' },
    ],
  },
  {
    name: 'Sí Bheag, Sí Mhór', kind: 'air', sharps: 'FC', home: 'D', pickup: 'de',
    parts: [
      { twice: false, chords: 'D D G D G A D D G D D D G A D D', bars: 'f3ed2|d3ed2|B4A2|F4A2|BABcd2|e4de|f4e2|d4f2|B4e2|A4d2|F4E2|D4f2|B4e2|A4dc|d6|d4de' },
      { twice: false, chords: 'D A G D A D Bm D D D G D G A D D', bars: 'f3ed2|edefa2|b4a2|f4ed|e4a2|f4e2|d4B2|A4BA|F4E2|D4f2|B4e2|A4a2|bagfed|e4dc|d6|d6' },
    ],
  },
  {
    name: "Una's Boat", kind: 'air', sharps: 'FC', home: 'Em', pickup: 'B2',
    parts: [
      { twice: false, chords: 'Em Em G D Em A Em Em', bars: 'e4f2|g3fe2|d4B2|A4Bd|e4dB|A2G2F2|E6|E4B2' },
      { twice: false, chords: 'Em G A D Em Bm Em Em', bars: 'e4f2|g2a2b2|a3ge2|d4Bd|e3fg2|f2d2B2|e6|e6' },
    ],
  },
  {
    name: 'The Five Pots', kind: 'row', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D D G D D D A D', bars: 'd3A2F|A3F2A|B2cd2B|A6|d3A2F|A3F2D|E2FG2E|D4FA' },
      { twice: true, chords: 'D Bm G A D G D/A D', bars: 'f3e2d|f3e2d|g2fe2d|e4Bc|f3e2d|B2cd2B|A2FG2E|D6' },
    ],
  },
  {
    name: 'The Swallowtail', kind: 'jig', sharps: 'FC', home: 'Em',
    parts: [
      { twice: true, chords: 'Em Em D D Em Em D Em', bars: 'GEEBEE|GEEBAG|FDDADD|dcdAGF|GEEBEE|GEEB2c|dcdAGF|GEEE3' },
      { twice: true, chords: 'Em Em Em D Em Em D Em', bars: 'Bcde2f|e2fedB|Bcde2f|edBd2B|Bcde2f|e2fedB|dcdAGF|GEEE3' },
    ],
  },
  {
    name: 'The Kesh', kind: 'jig', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G D G Em/D G D G D/G', bars: 'G3GAB|A3ABd|eddgdd|edBdBA|G3GAB|A3ABd|eddgdB|AGFG2D' },
      { twice: true, chords: 'G C/G G D G C/G C/D G', bars: 'B3dBd|egedBG|B3dBG|A3AGA|B3dBd|egedBd|g3aga|bgfg2A' },
    ],
  },
  {
    name: 'The Irish Washerwoman', kind: 'jig', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G G Am Am G G Am/D G', bars: 'BGGDGG|BGBdcB|cAAEAA|cAcedc|BGGDGG|BGBdcB|cBcAdc|BGGG2d' },
      { twice: true, chords: 'G G D D C/G C/G Am/D G', bars: 'bggdgg|bgbbag|affdff|afaagf|eggdgg|cggB3|cBcAdc|BGGG2d' },
    ],
  },
  {
    name: 'The Lamp on the Strand', kind: 'jig', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D G/D G/D A D G/D G/A D', bars: 'dAFDFA|BdBAFD|GBdFAd|edcBcA|dAFDFA|BdBAFA|BcdABc|d3d2A' },
      { twice: true, chords: 'D Em D A D Em D/A D', bars: 'f3fed|gfgefg|abaafd|edce2A|f3fed|gfgefg|afdBec|d3d2A' },
    ],
  },
  {
    name: 'Drowsy Maggie', kind: 'reel', sharps: 'FC', home: 'Em',
    parts: [
      { twice: true, chords: 'Em Em/D Em G/D Em Em/D Em G/D', bars: 'E2BEdEBE|E2BEAFDF|E2BEdEBE|BABcdAFD|E2BEdEBE|E2BEAFDF|E2BEdEBE|BABcdAFA' },
      { twice: true, chords: 'D/A D D/A G/D D/A D D/A G/D', bars: 'd2fdc2ec|defgafge|d2fdc2ec|BABcdAFA|d2fdc2ec|defgafge|afgefdec|BABcdAFD' },
    ],
  },
  {
    name: 'The Wind that Shakes the Barley', kind: 'reel', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D G D Em/G D G D Em/G', bars: 'A2ABAFED|B2BAB2d2|A2ABAFED|gfedB2d2|A2ABAFED|B2BAB2d2|A2ABAFED|gfedBcde' },
      { twice: true, chords: 'D/G D/A D/G D/G D/G D/A D/G D/G', bars: 'f2fdg2ge|f2fdecBA|f2fdg2ge|afedBcde|f2fdg2ge|f2fdecBA|f2fdg2ge|afedB2d2' },
    ],
  },
  {
    name: 'Bosun Gone Ahead', kind: 'reel', sharps: 'FC', home: 'Bm',
    parts: [
      { twice: true, chords: 'Bm D Bm A Bm D G/A Bm', bars: 'B2FBdBFB|A2FAdAFA|B2FBdBcd|ecAcecAc|B2FBdBFB|A2FAdAFA|GBdBAcec|dBcAB2Bc' },
      { twice: true, chords: 'Bm D/A Bm A Bm D/A G/A Bm', bars: 'd2fdbdfd|dfafecAc|d2fdbdfd|e2cecAce|d2fdbdfd|dfafecAc|GBdBAcec|dBcAB2Bc' },
    ],
  },
  {
    name: 'The Harvest Home', kind: 'hornpipe', sharps: 'FC', home: 'D', pickup: 'FE',
    parts: [
      { twice: true, chords: 'D D A A D D A D', bars: 'DAFADAFA|dfeddcBA|eAfAgAfA|edcBAGFE|DAFADAFA|dfeddcBA|Acegfedc|d2d2d2FE' },
      { twice: true, chords: 'A A A A D D A D', bars: 'eAAAfAAA|gAAAfAAA|eAfAgAfA|edcBAGFE|DAFADAFA|dfeddcBA|Acegfedc|d2d2d2cd' },
    ],
  },
  {
    name: 'The Breeches Full of Stitches', kind: 'polka', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G D G Em G D G/Em D', bars: 'G3AB3G|A3GAB3|G3AB3G|A3GE3D|G3A(3B2A2G2|A3d(3d2B2A2|G3G(3G2E2D2|E3DD4' },
      { twice: false, chords: 'G Am G Em G C G Am/Em', bars: 'd3dd2B2|A3GAB3|d3dd3B|A3GE4|d3dd2B2|g3gg2e2|d3ed2B2|A3GGE3' },
      { twice: false, chords: 'G Am G Em G C G/D G', bars: 'd3dd2B2|A3GAB3|d3dd3B|A3GE4|d3dd2B2|g3gg2e2|d3d(3d2B2A2|G3EG4' },
    ],
  },
];

interface Step { at: number; midi: number; length: number }

/** Read one stretch of notation. Lengths are in the tune's smallest written unit. */
export function read(text: string, sharps: string): Step[] {
  const out: Step[] = [];
  let at = 0, inThree = 0;
  for (const m of text.matchAll(/\(3|([A-Ga-gz])('?)(\d*)/g)) {
    if (m[0] === '(3') { inThree = 3; continue; }
    const letter = m[1]!, upper = letter.toUpperCase();
    const length = Number(m[3] || 1) * (inThree-- > 0 ? 2 / 3 : 1);
    if (letter !== 'z') out.push({ at, length, midi: { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 }[upper]! + (sharps.includes(upper) ? 1 : 0) + (letter === upper ? 0 : 12) + (m[2] ? 12 : 0) });
    at += length;
  }
  return out;
}

/** Units in a bar, units in a beat, and units a minute at an easy pace. */
export const TIME: Record<Kind, { bar: number; beat: number; pace: number }> = {
  air: { bar: 6, beat: 2, pace: 132 }, jig: { bar: 6, beat: 3, pace: 324 }, reel: { bar: 8, beat: 4, pace: 376 }, hornpipe: { bar: 8, beat: 2, pace: 296 }, polka: { bar: 8, beat: 4, pace: 500 },
  // A pull every 1.9 seconds.
  row: { bar: 6, beat: 3, pace: 189 },
};

/** The lilt: where a moment written on the grid really falls. */
export function lilt(kind: Kind, u: number) {
  const k = Math.floor(u + 1e-6), f = u - k;
  const place = (n: number) => {
    if (kind === 'jig') { const g = Math.floor(n / 3) * 3; return g + [0, 1.17, 1.96][n - g]!; }
    if (kind === 'reel') return n + (n % 2 ? 0.1 : 0);
    if (kind === 'hornpipe') return n + (n % 2 ? 0.27 : 0);
    return n;
  };
  return place(k) + (place(k + 1) - place(k)) * f;
}

/** The note a finger up, or a finger down, in this key. */
const neighbour = (midi: number, sharps: string, by: 1 | -1) => {
  const scale = [sharps.includes('C') ? 1 : 0, 2, 4, 6, 7, 9, 11];
  let n = midi + by;
  while (!scale.includes(((n % 12) + 12) % 12)) n += by;
  return n;
};

export interface Band {
  /** Who has the tune, in the order they come in. */
  melody: readonly Instrument[];
  strings: boolean;
  drum: boolean;
  drones: boolean;
  harp: boolean;
  reeds: boolean;
}

const OCTAVE: Partial<Record<Instrument, number>> = { tin: 12 };
const VOICE: Partial<Record<Instrument, number>> = { tin: 0.72, flute: 0.8, fiddle: 0.82, pipes: 0.74, concertina: 0.7, harp: 0.9 };

export interface SetPlan { band: Band; times: number; /** 1 is an easy pace. */ pace?: number; plain?: boolean; /** Somebody else has the drum: everyone else plays all through, and whoever listens decides who is heard. */ guest?: boolean }

/** One tune into another, the way a set goes. `plain` leaves out every ornament, for checking the notes. */
export function playSet(tunes: readonly Tune[], plan: SetPlan, rng: Rng): Piece {
  const { band, times, plain = false, guest = false } = plan;
  const { kind } = tunes[0]!;
  const time = TIME[kind];
  const air = kind === 'air';
  // One written unit is one beat of the piece. A polka is written in sixteenths, everything else in eighths.
  const bpm = time.pace * (plan.pace ?? 1);
  const second = bpm / 60;
  const notes: Note[] = [];
  const titles: { at: number; name: string }[] = [];
  const put = (part: Instrument, midi: number, at: number, length: number, force: number, slide?: number) => { notes.push({ part, midi, at, length, force, slide }); };

  const pulses: { at: number; bar: number; beat: number; strength: number; playing: Instrument[] }[] = [];
  let bar = 0;
  let now = 0;
  if (!air && band.drum && !plain) { for (let k = 0; k < 4; k++) put('bodhran', k ? 2 : 1, k * (time.beat / 2), 1, 0.3 + 0.1 * k); now = time.beat * 2; for (const beat of [0, 1]) pulses.push({ at: beat * time.beat, bar: 0, beat, strength: beat ? 0.5 : 0.8, playing: [] }); bar = 1; }

  if (guest) {
    // The stick on the rim, two bars of it, so that she knows when.
    for (let k = 0; k < 4; k++) { const at = (k * time.bar) / 2; put('bodhran', 3, at, 1, 0.75); pulses.push({ at, bar: 0, beat: k % 2, strength: k % 2 ? 0.6 : 0.9, playing: [] }); }
    now = time.bar * 2; bar = 1;
  }

  /** A player's own way through a stretch of tune. */
  const say = (part: Instrument, steps: readonly Step[], start: number, stretch: number, sharps: string, force: number) => {
    const up = OCTAVE[part] ?? 0;
    // Nobody is exactly together. Each one leans the same way all evening.
    const lag = plain ? 0 : (rng() * 0.022 - 0.006) * second;
    const grace = Math.min(0.32, 0.036 * second), voice = (VOICE[part] ?? 0.8) * force;
    let before = -1;
    steps.forEach((s, i) => {
      const at = start + lilt(kind, s.at) * stretch + lag + (plain || s.at === 0 ? 0 : (rng() - 0.5) * 0.008 * second);
      const end = start + lilt(kind, s.at + s.length) * stretch + lag;
      const strong = s.at % time.beat === 0;
      const back = kind === 'reel' && s.at % 4 === 2;
      const f = voice * (s.at === 0 ? 1.06 : strong ? 1 : back ? 0.97 : 0.85);
      const m = s.midi + up, length = end - at;
      const cut = neighbour(m, sharps, 1), tap = neighbour(m, sharps, -1);
      const same = before === m;
      before = m;
      if (plain || part === 'harp') { put(part, m, at, part === 'harp' ? length + 1.5 : length, f); return; }
      const long = air ? s.length >= 4 : s.length >= 3;
      if (long && !air && rng() < 0.85) {
        // A roll: the note, a flick above, the note, a flick below, the note. All in the time of the one.
        const third = length / 3;
        put(part, m, at, third - grace * 0.3, f);
        put(part, cut, at + third, grace, f * 0.7);
        put(part, m, at + third + grace, third - grace, f * 0.94);
        put(part, tap, at + 2 * third, grace, f * 0.6);
        put(part, m, at + 2 * third + grace, third - grace, f * 0.96);
      } else if (long && !air && part === 'fiddle' && s.length < 3.5) {
        // Or the bow shivers instead.
        put(part, m, at, length * 0.5, f); put(part, m, at + length * 0.5, length * 0.24, f * 0.8); put(part, m, at + length * 0.75, length * 0.25, f * 0.88);
      } else if (kind !== 'air' && kind !== 'polka' && s.length === 2 && strong && part === 'fiddle' && rng() < 0.3) {
        for (let k = 0; k < 3; k++) put(part, m, at + (length * k) / 3, length / 3, f * (k ? 0.82 : 1));
      } else if (same || (strong && s.length >= (air ? 2 : 1) && rng() < (air ? 0.3 : 0.26))) {
        // A cut, which is how you say the same note twice without stopping.
        put(part, cut, at, grace * (air ? 1.3 : 1), f * 0.66);
        put(part, m, at + grace, length - grace, f);
      } else {
        const lean = air ? s.length >= 3 && rng() < 0.55 : strong && s.length >= 2 && rng() < 0.3;
        put(part, m, at, length * (air && i < steps.length - 1 ? 1.02 : 1), f, lean && part !== 'concertina' ? -1.1 : undefined);
      }
      if (air && s.length >= 6 && part !== 'concertina' && rng() < 0.6) put(part, cut, at + length * 0.55, grace, f * 0.45);
    });
  };

  const back = (chords: string, bars: number, start: (bar: number) => number, stretch: (bar: number) => number, full: number, last: boolean) => {
    const names = chords.split(' ');
    const width = time.bar;
    for (let b = 0; b < bars; b++) {
      const [one, two = one] = names[b]!.split('/') as [Chord, Chord?];
      const x = start(b), k = stretch(b);
      const spot = (u: number) => x + lilt(kind, u) * k;
      const half = width / 2;
      const halves = [CHORDS[one], CHORDS[two]] as const;
      if (band.strings && full > 0.2) {
        // Bass on the beat, the rest of the chord brushed after it.
        const brush = (u: number, c: (typeof halves)[number], force: number) => c.slice(1).forEach((n, i) => put('bouzouki', n - (i === 2 ? 12 : 0), spot(u) + i * 0.012 * second, 1.7, force * full * (0.9 + 0.2 * rng())));
        const [p, q] = halves;
        if (air) { put('bouzouki', p[0], x, 5, 0.5 * full); put('bouzouki', p[2]!, spot(2), 4, 0.34 * full); put('bouzouki', p[3]!, spot(4), 3, 0.32 * full); }
        else if (kind === 'jig' || kind === 'row') { put('bouzouki', p[0], x, 2.6, 0.72 * full); brush(2, p, 0.4); put('bouzouki', q[0] + (two === one ? 7 : 0), spot(3), 2.4, 0.6 * full); brush(5, q, 0.42); }
        else { put('bouzouki', p[0], x, 2, 0.72 * full); brush(2, p, 0.46); if (kind === 'reel' && rng() < 0.6) brush(3, p, 0.28); put('bouzouki', q[0] + (two === one ? 7 : 0), spot(4), 2, 0.6 * full); brush(6, q, 0.48); if (rng() < 0.4) brush(7, q, 0.28); }
      }
      if (band.harp && (air || full > 0.55)) {
        const steps = air ? [0, 1, 2, 3, 4, 5] : width === 6 ? [0, 2, 3, 5] : [0, 3, 4, 6];
        steps.forEach((u, i) => { const c = u < half ? halves[0] : halves[1]; const ladder = [c[0], c[1]!, c[2]!, c[3]!, c[1]! + 12, c[2]! + 12]; if (i === 0 || rng() < 0.85) put('harp', ladder[air ? i : [0, 3, 2, 4][i]!]!, spot((u * width) / (air ? 6 : width)), air ? 5 : 2.4, (i ? 0.36 : 0.5) * (air ? 1 : full)); });
      }
      if (band.reeds && b % 2 === 0) { const c = halves[0]; put('concertina', c[2]!, x, width * k * 1.9, 0.2 + 0.08 * full); if (names[b]!.split('/')[0] === names[b + 1]?.split('/')[0]) put('concertina', c[1]!, x, width * k * 1.9, 0.18 + 0.06 * full); }
      if (band.drum && !air && full > 0.2) {
        const fill = last && b === bars - 1 && width === 8 ? 1 : 0;
        const beats: readonly (readonly [number, number, number])[] = kind === 'row' ? [[0, 1, 0.85], [3, 2, 0.4], [5, 2, 0.24]] : kind === 'jig'
          ? [[0, 1, 0.8], [1, 2, 0.24], [2, 2, 0.42], [3, 1, 0.6], [4, 2, 0.22], [5, 2, 0.44]]
          : kind === 'polka' ? [[0, 1, 0.72], [2, 2, 0.5], [3, 2, 0.22], [4, 1, 0.6], [6, 2, 0.54], [7, 2, 0.24]]
          : [[0, 1, 0.8], [2, 2, 0.5], [3, 2, 0.24], [4, 1, 0.52], [5, 2, 0.2], [6, 2, 0.56], [7, 2, 0.26]];
        for (const [u, stick, loud] of beats) if (loud > 0.4 || rng() < 0.45 + 0.5 * full) put('bodhran', b % 8 > 5 && stick === 2 && rng() < 0.3 ? 3 : stick, spot(u), 1, loud * (0.55 + 0.45 * full) * (0.9 + 0.2 * rng()));
        if (fill) [5, 5.5, 6, 6.5, 7, 7.5].forEach((u, i) => put('bodhran', 2, spot(u), 1, 0.22 + 0.06 * i));
      }
    }
  };

  tunes.forEach((tune, which) => {
    titles.push({ at: now, name: tune.name });
    if (tune.pickup) {
      const steps = read(tune.pickup, tune.sharps);
      const long = steps[steps.length - 1]!.at + steps[steps.length - 1]!.length;
      if (which === 0) { say(band.melody[0]!, steps, guest ? now - long : now, 1, tune.sharps, 0.86); if (!guest) now += long; }
    }
    // A drone belongs to one note, so it only sounds under tunes that live there.
    const droning = band.drones && tune.home === 'D';
    for (let pass = 0; pass < times; pass++) {
      tune.parts.forEach((part, p) => {
        for (let again = 0; again < (part.twice ? 2 : 1); again++) {
          const bars = part.bars.split('|');
          // An air is not in a hurry: it waits at the end of every line.
          const width = air ? widthOf(part.bars, tune.sharps) : time.bar;
          const starts: number[] = [], stretches: number[] = [];
          bars.forEach((_, b) => { const k = plain || !air ? 1 : b % 4 === 3 ? 1.16 : b % 4 === 2 ? 1.04 : 0.98; starts.push(now); stretches.push(k); now += width * k; });
          bars.forEach((_, b) => {
            const beats = Math.round(width / time.beat);
            for (let beat = 0; beat < beats; beat++) pulses.push({ at: starts[b]! + beat * time.beat * stretches[b]!, bar, beat, strength: beat === 0 ? 1 : beats === 4 && beat === 2 ? 0.75 : 0.55, playing: [] });
            bar++;
          });
          // How many have joined: it only ever grows, and thins out when a tune is new.
          const far = (which * times + pass + (p + again * 0.5) / tune.parts.length) / (tunes.length * times);
          const players = plain ? 1 : guest ? band.melody.length : Math.min(band.melody.length, 1 + Math.floor(far * 1.35 * band.melody.length));
          const full = plain ? 0 : guest ? 1 : air ? 0.3 + 0.5 * far : which === 0 && pass === 0 && p === 0 && again === 0 ? 0.25 : 0.5 + 0.5 * far;
          const lastTime = pass === times - 1 && p === tune.parts.length - 1 && again === (part.twice ? 1 : 0);
          bars.forEach((bar, b) => {
            const steps = read(bar, tune.sharps);
            // The very last bar lands and stays.
            if (lastTime && which === tunes.length - 1 && b === bars.length - 1 && !plain) return;
            for (let k = 0; k < players; k++) say(band.melody[k]!, steps, starts[b]!, stretches[b]!, tune.sharps, k ? 0.8 : 1);
          });
          if (!plain) {
            back(part.chords, bars.length - (lastTime && which === tunes.length - 1 ? 1 : 0), (b) => starts[b]!, (b) => stretches[b]! * (width / time.bar), full, true);
            if (droning && (air || full > 0.4)) for (let b = 0; b < bars.length; b += 2) put('drones', 38, starts[b]!, width * 2.15 * stretches[b]!, air ? 0.5 : 0.42);
            if (air && !droning) for (let b = 0; b < bars.length; b += 2) { const root = CHORDS[tune.home][0]; put('cello', root < 45 ? root + 12 : root, starts[b]!, width * 2.1 * stretches[b]!, 0.36); }
          }
        }
      });
    }
  });

  if (!plain) {
    // Everybody lands together.
    const last = tunes[tunes.length - 1]!;
    const landing = now - (air ? widthOf(last.parts[last.parts.length - 1]!.bars, last.sharps) * 1.16 : time.bar);
    const [bass, ...tones] = CHORDS[last.home];
    const bars = last.parts[last.parts.length - 1]!.bars.split('|');
    const end = read(bars[bars.length - 1]!, last.sharps);
    const rest = end[0]!.midi === end[end.length - 1]!.midi || kind === 'polka' || end[0]!.length >= 3 ? end[0]! : end[Math.min(1, end.length - 1)]!;
    const long = 1.5 * second;
    for (const part of band.melody) {
      if (rest !== end[0]) put(part, end[0]!.midi + (OCTAVE[part] ?? 0), landing, rest.at, (VOICE[part] ?? 0.8) * 0.9);
      put(part, rest.midi + (OCTAVE[part] ?? 0), landing + lilt(kind, rest.at), long, (VOICE[part] ?? 0.8) * 0.9);
    }
    put(band.strings ? 'bouzouki' : 'harp', bass, landing, long * 1.5, 0.6);
    tones.forEach((n, i) => { if (band.strings || band.harp) put(band.strings ? 'bouzouki' : 'harp', n, landing + (0.02 + i * 0.025) * second, long * 1.5, 0.42); });
    if (band.drum && !air) { put('bodhran', 1, landing, 1, 0.8); }
    now = Math.max(now, landing + long);
  }
  // Who is sounding in each bar.
  const sounding = Array.from({ length: bar }, () => new Set<Instrument>());
  const firsts = pulses.filter((p) => p.beat === 0);
  for (const n of notes) {
    let k = 0, top = firsts.length - 1;
    while (k < top) { const m = (k + top + 1) >> 1; if (firsts[m]!.at <= n.at + 0.3) k = m; else top = m - 1; }
    for (; k < firsts.length && firsts[k]!.at < n.at + Math.max(0.1, n.length - 0.5); k++) sounding[firsts[k]!.bar]!.add(n.part === 'drones' ? 'pipes' : n.part);
  }
  const names = sounding.map((s) => [...s]);
  for (const p of pulses) p.playing = names[p.bar]!;
  return { notes, length: now + 1.5 * second, bpm, session: kind, titles, pulses };
}

/** Units in a bar of this tune: airs come in threes and in fours. */
function widthOf(bars: string, sharps: string) {
  const steps = read(bars.split('|')[0]!, sharps), end = steps[steps.length - 1]!;
  return end.at + end.length;
}
