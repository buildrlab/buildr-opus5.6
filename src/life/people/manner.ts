/**
 * How somebody says a thing. The words of a line are read for what they mean, and each phrase gets at most one
 * movement for it, timed to land on the word that asked for it. Most phrases get none, as with real people.
 */
import type { Syllable } from '../../audio/throat';
import { clamp, damp, smooth } from '../rig';

export type Sign = 'no' | 'you' | 'me' | 'there' | 'count' | 'wide' | 'small' | 'ask' | 'grave' | 'so-so' | 'yes' | 'beat';

/** The first that fits a word wins. */
const MEANS: readonly (readonly [Sign, RegExp])[] = [
  ['count', /^(one|two|three|four|once|twice|first|second|third)$/],
  ['grave', /^(dead|die|died|dies|drowned|kill|killed|grave|buried|lost|alone|cold|dark|soldiers|sorry|leaving|empty)$/],
  ['no', /^(no|not|never|nobody|none|nothing|wouldn't|won't|don't|can't|couldn't|didn't|isn't|wasn't|doesn't)$/],
  ['wide', /^(all|every|everybody|everything|whole|big|great|hundred|sixty|enormous|ever|always|sea|world|full)$/],
  ['there', /^(there|over|across|out|up|down|along|beyond|yonder|back|away|hill|strand|pier|slip|tomb|cave|caves|road|rock|mainland)$/],
  ['small', /^(small|little|bit|tiny|wee|only|half|nearly|inch)$/],
  ['so-so', /^(maybe|perhaps|suppose|some|sometimes|might|depends|think|wonder)$/],
  ['yes', /^(yes|aye|right|sure|true|surely|indeed|well)$/],
  ['you', /^(you|you'd|you'll|you're|you've|your|yours|yourself)$/],
  ['me', /^(i|i'd|i'll|i'm|i've|me|my|mine|myself)$/],
];
/** How telling a sign is, against the others in the same phrase. */
const WORTH: Record<Sign, number> = {
  count: 1,
  grave: 1,
  ask: 0.95,
  no: 0.9,
  wide: 0.75,
  small: 0.7,
  there: 0.68,
  'so-so': 0.6,
  yes: 0.6,
  you: 0.5,
  me: 0.5,
  beat: 0.2,
};
const NUMBERS: Record<string, number> = { one: 1, once: 1, first: 1, two: 2, twice: 2, second: 2, three: 3, third: 3, four: 4 };

interface Phrase {
  sign: Sign;
  /** When the movement lands, and when the phrase begins and is over. */
  at: number;
  from: number;
  to: number;
  many: number;
  /** Something chosen once for the phrase, 0..1. */
  chance: number;
}

/** As many syllables as the voice gives a word (see speak() in audio/speech.ts). */
function syllables(word: string): number {
  const n = word.match(/[aeiouy\u00c0-\u017f]+/g)?.length ?? 0;
  return n > 1 && /[^aeiouyl]e$/.test(word) ? n - 1 : n;
}

/** The voice is this far behind the text. */
const LATE = 0.2;
/** A hand sets off this long before its word. */
const LEAD = 0.42;

export class Manner {
  /** What the hands are saying now, and how far into it they are, 0..1. */
  sign: Sign | null = null;
  k = 0;
  many = 1;
  /** 1 for the left hand. */
  side: 1 | -1 = -1;
  chance = 0;
  /** Seconds since the movement landed; negative on the way. */
  since = 0;
  /** The head, in radians: shaken or turned, nodded, and leaned to one side. */
  shake = 0;
  nod = 0;
  tip = 0;
  /** The whole back, towards the listener. */
  lean = 0;
  /** 0..1 each, on top of whatever else the face is doing. */
  brow = 0;
  frown = 0;
  warm = 0;
  private phrases: Phrase[] = [];
  private i = 0;
  private t = 0;

  /** `lively` is how much of what they say goes into their hands, 0..1. */
  start(text: string, line: readonly Syllable[], rnd: () => number, lively: number): void {
    this.phrases.length = 0;
    this.i = 0;
    this.t = -LATE;
    this.sign = null;
    let n = 0;
    let busy = -9;
    for (const part of text.toLowerCase().match(/[^.,;:?!]+[.,;:?!]*/g) ?? []) {
      const words = part.replace(/\u2019/g, "'").match(/[a-z\u00c0-\u017f']+/g) ?? [];
      const first = line[n];
      let sign: Sign = 'beat';
      let at = first?.at ?? 0;
      let many = 1;
      for (const word of words) {
        const count = syllables(word);
        const s = line[n];
        const found = s && count ? MEANS.find(([, r]) => r.test(word))?.[0] : undefined;
        if (found && WORTH[found] > WORTH[sign]) {
          sign = found;
          at = s.at;
          many = NUMBERS[word] ?? 1;
        }
        n += count;
      }
      const last = line[Math.min(n, line.length) - 1];
      if (!first || !last) continue;
      const to = last.at + last.length;
      if (part.trimEnd().endsWith('?')) {
        sign = 'ask';
        at = Math.max(first.at, to - 0.5);
      }
      if (sign === 'beat') at = (first.at + to) / 2;
      // The hands rest between one thing and the next, and small words rarely move them.
      const chance = rnd();
      const moves = at - busy > 1.1 && chance < lively * (0.35 + 0.75 * WORTH[sign]);
      if (moves) busy = Math.max(to, at + 0.7);
      this.phrases.push({ sign, at: moves ? at : Infinity, from: first.at, to, many, chance: rnd() });
    }
  }
  stop(): void {
    this.phrases.length = 0;
    this.sign = null;
  }

  /** `stress` is how much weight the syllable being said has. */
  step(dt: number, stress: number): void {
    this.t += dt;
    const { phrases, t } = this;
    const held = (p: Phrase) => Math.max(p.to + 0.12, p.at + 0.75);
    while (this.i < phrases.length && t > (phrases[this.i].at < Infinity ? held(phrases[this.i]) : phrases[this.i].to)) this.i++;
    const p: Phrase | undefined = phrases[this.i];
    let shake = 0;
    let nod = 0;
    let tip = 0;
    let lean = 0;
    let brow = 0;
    let frown = 0;
    let warm = 0;
    this.sign = null;
    if (p && t > Math.min(p.from, p.at - LEAD)) {
      const into = t - p.from;
      // The head goes with every phrase, whether the hands do or not.
      const on = smooth(-0.1, 0.25, into) * smooth(p.to + 0.15, p.to - 0.15, t);
      tip = (p.chance - 0.5) * 0.13 * on;
      nod = 0.055 * stress * on;
      brow = (0.1 + 0.25 * p.chance) * smooth(0, 0.7, stress) * on;
      switch (p.sign) {
        case 'no':
          shake = 0.13 * Math.sin(into * 8.5) * on * smooth(1.3, 0.7, into);
          frown = 0.35 * on;
          break;
        case 'ask':
          brow = 0.55 * smooth(p.to - 0.9, p.to - 0.2, t);
          tip = 0.14 * (p.chance < 0.5 ? -1 : 1) * on;
          nod = -0.05 * on;
          lean = 0.05 * on;
          break;
        case 'grave':
          nod = 0.12 * on;
          brow = 0.15 * on;
          frown = 0.8 * on;
          warm = -0.7 * on;
          break;
        case 'so-so':
          tip = 0.15 * Math.sin(into * 4.4) * on;
          brow = 0.2 * on;
          break;
        case 'yes':
          nod = 0.1 * Math.max(0, Math.sin(into * 8)) * on * smooth(1.2, 0.7, into);
          warm = 0.2 * on;
          break;
        case 'wide':
          brow = 0.4 * smooth(0.5, 0, into) * on;
          lean = -0.03 * on;
          break;
        case 'you':
          lean = 0.055 * on;
          break;
        case 'small':
          frown = 0.25 * on;
          lean = 0.05 * on;
          break;
        case 'me':
          tip *= 1.4;
          warm = 0.12 * on;
          break;
      }
      if (t > p.at - LEAD) {
        this.sign = p.sign;
        this.since = t - p.at;
        this.many = p.many;
        this.chance = p.chance;
        this.side = p.chance < 0.35 ? 1 : -1;
        this.k = clamp((this.since + LEAD) / LEAD);
      }
    }
    this.shake = damp(this.shake, shake, 16, dt);
    this.nod = damp(this.nod, nod, 13, dt);
    this.tip = damp(this.tip, tip, 6, dt);
    this.lean = damp(this.lean, lean, 5, dt);
    this.brow = damp(this.brow, brow, 12, dt);
    this.frown = damp(this.frown, frown, 7, dt);
    this.warm = damp(this.warm, warm, 5, dt);
  }
}
