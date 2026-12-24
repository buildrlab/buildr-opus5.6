/*
 * The one they sing in the pub. There are no words to it, so nobody has ever forgotten them. Somebody starts it alone with
 * a foot going under the table, and by the second chorus it belongs to whoever is in the room. Ours, like the story.
 */
import type { Rng } from '../core/rng';
import type { Instrument, Note, Piece } from './score';
import type { Onset, Vowel } from './throat';
import { CHORDS, TIME, lilt, read, type Chord } from './trad';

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
