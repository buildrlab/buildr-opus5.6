/*
 * Talk, without the words. A line of theirs goes in and the shape of it comes out: as many syllables, the same stresses,
 * a breath at every comma, up at the end if it was a question. The notes lean toward the ones the tunes are made of, so
 * whoever is speaking sits well with whoever is playing.
 */
import type { AnyId } from '../story/people';
import type { Random } from './dsp';
import type { Onset, Syllable, Throat, Vowel } from './throat';

export interface Voice extends Throat {
  /** Where their voice sits when nothing is happening. */
  midi: number;
  /** How far it travels, in semitones. */
  range: number;
  /** Syllables a second, about. */
  tempo: number;
  /** What they do at the end of a thing said: down, or up, as if you might disagree. */
  lift: number;
}

export const VOICES: Record<AnyId | 'garda1' | 'garda2' | 'garda3' | 'somebody', Voice> = {
  nora: { size: 1.13, soft: 0.5, breath: 0.6, wander: 16, gravel: 0.3, vibrato: 14, midi: 55, range: 4.5, tempo: 4.7, lift: -1 },
  packie: { size: 0.95, soft: 0.2, breath: 0.4, wander: 12, gravel: 0.55, vibrato: 5, midi: 44, range: 5, tempo: 5.2, lift: 1.5 },
  sorcha: { size: 1.15, soft: 0.2, breath: 0.35, wander: 9, gravel: 0.12, vibrato: 6, midi: 56, range: 5, tempo: 6, lift: 0 },
  tadhg: { size: 1.36, soft: 0.25, breath: 0.45, wander: 14, gravel: 0.05, vibrato: 4, midi: 64, range: 7, tempo: 6.6, lift: 2.5 },
  grainne: { size: 1.17, soft: 0.12, breath: 0.35, wander: 9, gravel: 0.08, vibrato: 5, midi: 58, range: 6, tempo: 6.3, lift: 1 },
  colm: { size: 1.02, soft: 0.35, breath: 0.45, wander: 9, gravel: 0.22, vibrato: 6, midi: 48, range: 6, tempo: 5.6, lift: 1 },
  ingrid: { size: 1.12, soft: 0.35, breath: 0.4, wander: 6, gravel: 0.1, vibrato: 4, midi: 53, range: 3, tempo: 4.9, lift: -1.5 },
  // An old man's voice that has not been used much, and is enjoying itself.
  manus: { size: 0.97, soft: 0.45, breath: 0.55, wander: 14, gravel: 0.4, vibrato: 9, midi: 46, range: 5.5, tempo: 4.8, lift: 1 },
  // Warm, round and quick, and up at the end of everything, so that you find yourself agreeing.
  condy: { size: 0.99, soft: 0.3, breath: 0.25, wander: 5, gravel: 0.06, vibrato: 7, midi: 50, range: 7.5, tempo: 6.1, lift: 2.2 },
  // The same man, keeping his voice down, with nobody to sell to. It is close enough to be told afterwards, and not close enough to be sure.
  somebody: { size: 0.98, soft: 0.8, breath: 1.3, wander: 4, gravel: 0, vibrato: 2, midi: 47, range: 3.4, tempo: 4.6, lift: 1 },
  // Low and level. He puts every word down as if it might be needed again.
  sergeant: { size: 0.91, soft: 0.25, breath: 0.35, wander: 6, gravel: 0.3, vibrato: 3, midi: 41, range: 3.2, tempo: 4.6, lift: -1.8 },
  // Three young guards: wet, out of breath, and one of them was at a dance.
  garda1: { size: 1.02, soft: 0.05, breath: 0.6, wander: 12, gravel: 0.25, vibrato: 3, midi: 55, range: 7, tempo: 5.4, lift: 1.5 },
  garda2: { size: 0.95, soft: 0.1, breath: 0.6, wander: 10, gravel: 0.4, vibrato: 4, midi: 49, range: 6, tempo: 5, lift: -1 },
  garda3: { size: 1.08, soft: 0.1, breath: 0.65, wander: 14, gravel: 0.12, vibrato: 4, midi: 58, range: 7.5, tempo: 6, lift: 2 },
  // Mild, dry and a little through the nose, and sorry to be troubling you.
  county: { size: 1.04, soft: 0.45, breath: 0.5, wander: 7, gravel: 0.1, vibrato: 4, midi: 50, range: 4, tempo: 5, lift: 0.8 },
  // Two big lads from over the water, with plenty of breath at the start of it.
  // The first is all chest, and slow about it. The second is higher and quicker, and has not the breath to finish.
  rower1: { size: 0.89, soft: 0.03, breath: 0.4, wander: 8, gravel: 0.45, vibrato: 3, midi: 46, range: 7.5, tempo: 4.9, lift: 1.8 },
  rower2: { size: 1.05, soft: 0.05, breath: 0.75, wander: 12, gravel: 0.12, vibrato: 3, midi: 54, range: 6.5, tempo: 6.2, lift: -1 },
  delia: { size: 1.14, soft: 0.25, breath: 0.45, wander: 13, gravel: 0.35, vibrato: 10, midi: 57, range: 6, tempo: 5.9, lift: 1.5 },
};

const FIVE = [2, 4, 6, 9, 11];
/** Most of the way to the nearest note of the island's five. */
const lean = (midi: number) => {
  let best = midi, gap = 9;
  for (let o = 24; o < 96; o += 12) for (const n of FIVE) if (Math.abs(o + n - midi) < gap) { gap = Math.abs(o + n - midi); best = o + n; }
  return midi + (best - midi) * 0.8;
};

const ONSETS: Record<string, Onset> = { b: 'b', p: 'b', d: 'd', t: 'd', j: 'd', g: 'g', k: 'g', c: 'g', q: 'g', l: 'l', r: 'r', n: 'n', m: 'm', h: 'h', y: 'y', s: 'd', z: 'd', f: 'b', v: 'b', x: 'g', w: '' };
const SMALL = new Set("a an the and or but of to in on at it its it's is was be am are as if so i he she we you they them him her me my his our that there for with from had have has not no do did will would could than then too any all up out off by".split(' '));

function sound(letters: string, after: string, last: boolean): [Vowel, Vowel?] {
  const v = letters.normalize('NFD').replace(/[^a-z]/g, '');
  const magic = /^[^aeiouy]e?$/.test(after) && after.endsWith('e');
  if (/^(ee|ea|ie|ei)/.test(v)) return ['i'];
  if (/^(ai|ay|ey)/.test(v) || (v === 'a' && magic)) return ['e', 'i'];
  if (/^(oo|ue|ew|eu|ui)/.test(v)) return ['u'];
  if (/^(ou|ow|au|aw)/.test(v)) return ['a', 'u'];
  if (/^(oa|oe)/.test(v) || (v === 'o' && (magic || (last && !after)))) return ['o', 'u'];
  if (/^(oi|oy)/.test(v)) return ['o', 'i'];
  if (v[0] === 'i' && (magic || after.startsWith('gh'))) return ['a', 'i'];
  if (v[0] === 'y') return last && !after ? ['i'] : ['uh'];
  return [v[0] === 'a' ? 'a' : v[0] === 'e' ? 'e' : v[0] === 'i' ? 'i' : v[0] === 'o' ? 'o' : 'uh'];
}

/** `within` seconds, if it has to be over before the caption is. */
export function speak(text: string, who: Voice, rnd: Random, within = Infinity): Syllable[] {
  const out: Syllable[] = [];
  let t = 0;
  for (const phrase of text.toLowerCase().match(/[^.,;:?!]+[.,;:?!]*/g) ?? []) {
    const mark = phrase.match(/[.,;:?!]+\s*$/)?.[0].trim()[0] ?? '.';
    const words = phrase.match(/[a-z\u00c0-\u017f'\u2019]+/g) ?? [];
    const said: { on: Onset; vowel: Vowel; to?: Vowel; end?: 'm' | 'n'; stress: number }[] = [];
    for (const word of words) {
      const parts = [...word.matchAll(/([^aeiouy\u00c0-\u017f]*)([aeiouy\u00c0-\u017f]+)([^aeiouy\u00c0-\u017f]*)/g)];
      const beats = parts.length > 1 && /[^aeiouyl]e$/.test(word) ? parts.slice(0, -1) : parts;
      beats.forEach((m, i) => {
        const before = m[1]!.replace(/[^a-z]/g, ''), letter = before.replace(/h$/, '').slice(-1) || before.slice(-1);
        const inside = i > 0;
        // Between the syllables of a word the tongue does what a lilter's does.
        const on: Onset = inside && 'dtsz'.includes(letter || '-') ? 'dl' : ONSETS[letter] ?? (inside ? 'l' : '');
        const after = word.slice(m.index! + before.length + m[2]!.length), last = i === beats.length - 1;
        const [vowel, to] = sound(m[2]!, after, last);
        const close = last ? after.match(/[mn]/)?.[0] as 'm' | 'n' | undefined : undefined;
        said.push({ on, vowel, to, end: close, stress: SMALL.has(word) ? 0 : i === 0 ? 1 : 0.35 });
      });
    }
    if (!said.length) continue;
    const loud = mark === '!' ? 1.35 : 1, asks = mark === '?';
    const turn = said.length - 1 - [...said].reverse().findIndex((s) => s.stress === 1);
    said.forEach((s, i) => {
      const u = said.length > 1 ? i / (said.length - 1) : 1, end = i === said.length - 1;
      const heavy = i === turn || (turn > said.length && end);
      const length = ((0.86 + 0.42 * s.stress + (s.to ? 0.14 : 0)) * (end ? 1.55 : 1) * (0.9 + 0.2 * rnd())) / who.tempo;
      const drift = who.range * loud * (0.42 - 0.72 * u + 0.42 * s.stress + (heavy ? 0.3 : 0) + (rnd() - 0.5) * 0.3) + (end ? (asks ? 0.55 * who.range : who.lift) : 0);
      out.push({
        at: t, length: length * (end ? 1 : 0.97), midi: lean(who.midi + drift), on: s.on, vowel: s.vowel, to: s.to, end: s.end,
        force: Math.min(1, (0.6 + 0.3 * s.stress + (heavy ? 0.08 : 0)) * (loud > 1 ? 1.12 : 1) * (end && !asks ? 0.88 : 1)),
        bend: end ? (asks ? 3 : mark === ',' ? 1 : -1.8) : (rnd() - 0.4) * 1.6 * s.stress,
      });
      t += length;
    });
    t += mark === ',' ? 0.17 : 0.36;
  }
  const over = out.length ? out[out.length - 1]!.at + out[out.length - 1]!.length : 0;
  if (over > within) for (const s of out) { s.at *= within / over; s.length *= within / over; }
  return out;
}
