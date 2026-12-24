/*
 * The one they sing in the pub. There are no words to it, so nobody has ever forgotten them. Somebody starts it alone with
 * a foot going under the table, and by the second chorus it belongs to whoever is in the room. Ours, like the story.
 */
import type { Rng } from '../core/rng';
import type { Instrument, Note, Piece } from './score';
import type { Onset, Vowel } from './throat';
import { CHORDS, TIME, TUNES, lilt, read, type Chord } from './trad';

const VERSE = { bars: 'd2dcBA|B2cd2A|B2AFED|E3E2A|d2dcBA|B2cd2e|f2edBc|d3d2A', chords: 'D G/D G/D A D G D/A D' };
const CHORUS = { bars: 'f3f2e|d2BA2F|G2BA2F|E3E2A|f3f2e|d2BA2d|B2AF2E|D3D3', chords: 'D G/D G/D A D G/D G/A D' };
export const SONG = { name: 'All In', sharps: 'FC', parts: [VERSE, CHORUS] };

interface Mouthful { on: Onset; vowel: Vowel; to?: Vowel; end?: 'm' | 'n' }
const LONG: readonly Mouthful[] = [{ on: 'd', vowel: 'a', to: 'u' }, { on: 'd', vowel: 'e', to: 'i' }, { on: 'd', vowel: 'o' }, { on: 'd', vowel: 'a' }];
const SHORT: readonly Mouthful[] = [{ on: 'd', vowel: 'i' }, { on: 'd', vowel: 'a' }, { on: 'r', vowel: 'a' }];
const LAST: Mouthful = { on: 'd', vowel: 'uh', end: 'm' };

/** What the tongue does with a line: down on the beat, and tumbling between. */
function mouth(steps: readonly { at: number; length: number }[], rng: Rng): Mouthful[] {
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!;
  return steps.map((s, i) => {
    if (i === steps.length - 1 && s.length >= 2) return LAST;
    const place = s.at % 3;
    if (place === 0) return s.length >= 2 ? pick(LONG) : pick(SHORT);
    if (place === 1) return { on: 'dl', vowel: rng() < 0.6 ? 'i' : 'uh' };
    return { on: rng() < 0.6 ? 'd' : 'l', vowel: rng() < 0.5 ? 'i' : 'a' };
  });
}

/** `band` is whoever is there with an instrument, and comes in for the last of it. */
export function allIn(band: readonly Instrument[], rng: Rng, plain = false): Piece {
  const bar = TIME.jig.bar, bpm = TIME.jig.pace * 0.72, second = bpm / 60;
  const notes: Note[] = [];
  const pulses: NonNullable<Piece['pulses']>[number][] = [];
  const put = (part: Instrument, midi: number, at: number, length: number, force: number, more?: Partial<Note>) => { notes.push({ part, midi, at, length, force, ...more }); };
  let now = 0, count = 0;
  const beats = (bars: number, playing: Instrument[], drum: number, foot: number) => {
    for (let b = 0; b < bars; b++, count++) {
      for (const beat of [0, 1]) {
        const at = now + b * bar + beat * 3;
        pulses.push({ at, bar: count, beat, strength: beat ? 0.55 : 1, playing });
        // A boot on the boards, and a hand on the table.
        if (foot) { put('bodhran', 1, at, 1, foot * (beat ? 0.5 : 0.7), { slide: -5 }); if (beat) put('bodhran', 3, at, 1, foot * 0.4); }
      }
      if (drum) for (const [u, stick, loud] of [[0, 1, 0.8], [2, 2, 0.42], [3, 1, 0.56], [4, 2, 0.2], [5, 2, 0.44]] as const) put('bodhran', stick, now + b * bar + lilt('jig', u), 1, loud * drum * (0.9 + 0.2 * rng()));
    }
  };
  const verse = (part: typeof VERSE, how: 'alone' | 'joined' | 'everybody') => {
    const steps = read(part.bars.replaceAll('|', ''), SONG.sharps);
    const chords = part.chords.split(' ').map((c) => c.split('/') as [Chord, Chord?]);
    const at = (u: number) => now + Math.floor(u / bar) * bar + lilt('jig', u % bar);
    const chord = (u: number) => { const [a, b = a] = chords[Math.floor(u / bar)]!; return CHORDS[u % bar < 3 ? a : b]; };
    // Four bars to a breath, so four bars to a run of syllables.
    const half = steps.findIndex((s) => s.at >= bar * 4);
    const words = [...mouth(steps.slice(0, half), rng), ...mouth(steps.slice(half), rng)];
    const sung = (who: Instrument, note: (s: (typeof steps)[number]) => number, force: number, late: number) => steps.forEach((s, i) => {
      const breath = i === half - 1 || i === steps.length - 1;
      const from = at(s.at) + (plain ? 0 : late * second + (rng() - 0.5) * 0.02 * second), to = at(s.at + s.length) - (breath ? 0.18 * second : 0);
      put(who, note(s), from, to - from, force * (s.at % 3 === 0 ? 1 : 0.8), { line: true, join: i !== 0 && i !== half, say: words[i]!, slide: undefined });
    });
    sung('lead', (s) => s.midi - 12, how === 'alone' ? 0.86 : 0.92, 0);
    if (how !== 'alone') {
      /** A note of the chord under the tune. */
      const under = (s: { at: number; midi: number }) => {
        const c = chord(s.at); let best = s.midi - 4, gap = 9;
        for (const n of c) for (let o = -24; o <= 24; o += 12) { const d = s.midi - (n + o); if (d >= 3 && d <= 9 && Math.abs(d - 4.5) < gap) { gap = Math.abs(d - 4.5); best = n + o; } }
        return best;
      };
      sung('high', (s) => s.midi, 0.7, 0.018);
      sung('alto', (s) => under(s), 0.72, 0.026);
      for (let b = 0; b < 8; b++) for (const k of [0, 3]) {
        const root = chord(b * bar + k)[0], from = at(b * bar + k), held = k === 0 && !chords[b]![1];
        if (k && !chords[b]![1]) continue;
        put('bass', root < 42 ? root + 12 : root, from + (plain ? 0 : 0.03 * second), (held ? 6 : 3) - (b % 4 === 3 ? 0.5 * second : 0.12), 0.8, { line: true, join: b % 4 !== 0 || k > 0, say: held ? { on: 'd', vowel: 'o' } : { on: 'd', vowel: 'uh', end: 'm' } });
      }
    }
    if (how === 'everybody') {
      band.filter((p) => p !== 'bodhran').slice(0, 3).forEach((p, i) => steps.forEach((s) => {
        const from = at(s.at) + (plain ? 0 : (0.006 * i + (rng() - 0.5) * 0.006) * second);
        put(p, s.midi + (p === 'tin' ? 12 : 0), from, at(s.at + s.length) - from, 0.5 * (s.at % 3 === 0 ? 1 : 0.86), { line: true, join: s.at % 6 !== 0 && rng() < 0.6 });
      }));
    }
    now += bar * 8;
  };
  beats(2, [], 0, 1); now += bar * 2 - 1; count = 2;
  // The A before the first bar belongs to the verse.
  put('lead', 57, now, 0.95, 0.75, { line: true, say: { on: 'd', vowel: 'i' } });
  now += 1;
  beats(8, [], 0, 0.55); verse(VERSE, 'alone');
  beats(8, [], 0.5, 0.7); verse(CHORUS, 'joined');
  beats(8, [], 0.3, 0.5); verse(VERSE, 'alone');
  const all = [...band];
  beats(8, all, 0.9, 0.7); verse(CHORUS, 'everybody');
  beats(8, all, 1, 0.8); verse(CHORUS, 'everybody');
  return { notes, length: now + 1.2 * second, bpm, session: 'jig', song: true, titles: [{ at: bar * 2, name: SONG.name, home: 38 }], pulses };
}

const HELD: readonly Mouthful[] = [{ on: 'l', vowel: 'o', to: 'u' }, { on: 'n', vowel: 'o' }, { on: 'l', vowel: 'a' }, { on: 'h', vowel: 'a', to: 'uh' }];

/**
 * The Wexford Carol. One voice gives it out with nothing under it but a harp, and the rest of them take the second verse. There are
 * words, and everybody in the room is hearing them, which is as near as we can come.
 */
export function carol(band: readonly Instrument[], rng: Rng, plain = false): Piece {
  const tune = TUNES.find((t) => t.name === 'The Wexford Carol')!;
  const bar = 6, bpm = TIME.air.pace * 0.98, second = bpm / 60;
  const notes: Note[] = [];
  const pulses: NonNullable<Piece['pulses']>[number][] = [];
  const put = (part: Instrument, midi: number, at: number, length: number, force: number, more?: Partial<Note>) => { notes.push({ part, midi, at, length, force, ...more }); };
  const bars = tune.parts.flatMap((p) => p.bars.split('|')), names = tune.parts.flatMap((p) => p.chords.split(' '));
  const chords = names.map((c) => { const [a, b = a] = c.split('/') as [Chord, Chord?]; return [CHORDS[a], CHORDS[b]] as const; });
  /** Four lines of four bars. They wait for each other at the end of each. */
  const stretch = (b: number) => (plain ? 1 : b % 4 === 3 ? 1.2 : b % 4 === 2 ? 1.05 : 1);
  let now = 0, count = 0;

  const verse = (everybody: boolean) => {
    const starts: number[] = [];
    let t = now;
    bars.forEach((_, b) => { starts.push(t); for (const beat of [0, 1, 2]) pulses.push({ at: t + beat * 2 * stretch(b), bar: count, beat, strength: beat ? 0.4 : 0.8, playing: everybody ? [...band] : [] }); count++; t += bar * stretch(b); });
    const steps = bars.flatMap((text, b) => read(text, tune.sharps).map((s) => ({ ...s, b, u: s.at, last: false })));
    steps.forEach((s, i) => { const next = steps[i + 1]; s.last = !next || (s.b % 2 === 1 && s.length >= 3); });
    // A syllable to a beat, and whatever runs between is carried on the same one.
    let held = HELD[0]!;
    const words: Mouthful[] = steps.map((s) => {
      if (s.last) return { on: 'n', vowel: 'o', end: 'm' };
      if (s.u % 2 === 0 || s.length >= 2) { held = HELD[Math.floor(rng() * HELD.length)]!; return s.length >= 3 ? held : { on: held.on, vowel: held.vowel }; }
      return { on: s.length < 1 ? '' : 'l', vowel: held.vowel };
    });
    const sung = (who: Instrument, note: (s: (typeof steps)[number]) => number, force: number, late: number) => steps.forEach((s, i) => {
      const k = stretch(s.b), from = starts[s.b]! + s.u * k + (plain ? 0 : late * second + (rng() - 0.5) * 0.03 * second);
      const to = starts[s.b]! + (s.u + s.length) * k - (s.last ? 0.3 * second : 0);
      put(who, note(s), from, to - from, force * (s.u === 0 ? 1 : 0.88), { line: true, join: i > 0 && !steps[i - 1]!.last, say: words[i]! });
    });
    sung('lead', (s) => s.midi - 12, everybody ? 0.86 : 0.82, 0);
    chords.forEach(([one, two], b) => {
      const at = starts[b]!, k = stretch(b), root = one[0] < 43 ? one[0] + 12 : one[0];
      if (!plain) [one[0], one[1], one[2], two[3], two[2], two[1]].forEach((n, i) => put('harp', n!, at + i * k, 5, (i ? 0.26 : 0.4) * (everybody ? 1 : 0.85)));
      if (!everybody) return;
      put('bass', root, at, (two === one ? bar : bar / 2) * k - (b % 4 === 3 ? 0.4 * second : 0.1), 0.72, { line: true, join: b % 4 !== 0, say: { on: 'l', vowel: 'o' } });
      if (two !== one) put('bass', two[0] < 43 ? two[0] + 12 : two[0], at + 3 * k, 3 * k - 0.1, 0.7, { line: true, join: true, say: { on: 'l', vowel: 'o' } });
      if (b % 2 === 0 && !plain) put('cello', root, at, bar * 2.1 * k, 0.34);
    });
    if (everybody) {
      sung('high', (s) => s.midi, 0.62, 0.03);
      sung('alto', (s) => {
        const c = chords[s.b]![s.u < 3 ? 0 : 1]; let best = s.midi - 5, gap = 9;
        for (const n of c) for (let o = -24; o <= 24; o += 12) { const d = s.midi - (n + o); if (d >= 3 && d <= 9 && Math.abs(d - 4.5) < gap) { gap = Math.abs(d - 4.5); best = n + o; } }
        return best;
      }, 0.62, 0.04);
      // Whoever has something to blow or bow goes along underneath, for the second half of it.
      band.filter((p) => p !== 'bodhran' && p !== 'pipes').slice(0, 2).forEach((p) => steps.forEach((s) => {
        if (s.b < 8) return;
        const k = stretch(s.b);
        put(p, s.midi + (p === 'tin' ? 12 : 0), starts[s.b]! + s.u * k + (plain ? 0 : 0.012 * second), s.length * k, 0.42 * (s.u === 0 ? 1 : 0.88), { line: true, join: s.u !== 0 });
      }));
    }
    now = t;
  };
  put('harp', 43, 0, 6, 0.42); put('harp', 62, 1, 5, 0.34); put('harp', 67, 2, 5, 0.36);
  now = 5;
  put('lead', 50, now, 0.95, 0.72, { line: true, say: { on: 'n', vowel: 'o' } });
  now += 1;
  verse(false);
  now += 2;
  verse(true);
  return { notes, length: now + 1.4 * second, bpm, session: 'air', song: true, titles: [{ at: 5, name: tune.name, home: 43 }], pulses };
}
