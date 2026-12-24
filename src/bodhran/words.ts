import type { GuestKind } from '../audio/guest';

export interface Lesson {
  name: string;
  /** What to say under your breath: a syllable for each stroke of the bar, by unit. */
  say: Record<number, string>;
  /** Said once, as the set begins. */
  tip: string;
}

export const KINDS: readonly GuestKind[] = ['jig', 'reel', 'polka', 'hornpipe'];

export const LESSONS: Record<GuestKind, Lesson> = {
  jig: { name: 'Jig', say: { 0: 'rash', 1: 'ers', 2: 'and', 3: 'sau', 4: 'sa', 5: 'ges' }, tip: 'A jig goes in threes. Say <i>rashers and sausages</i>, and strike down on <b>rash</b> and <b>sau</b>.' },
  reel: { name: 'Reel', say: { 0: 'dou', 1: 'ble', 2: 'deck', 3: 'er', 4: 'dou', 5: 'ble', 6: 'deck', 7: 'er' }, tip: 'A reel goes in fours, and runs. Say <i>double-decker, double-decker</i>, and strike down on each <b>dou</b>.' },
  polka: { name: 'Polka', say: { 0: 'one', 2: 'and', 4: 'two', 6: 'and' }, tip: 'A polka bounces. <i>One and two and</i>: down on the numbers, up on the <b>ands</b>.' },
  hornpipe: { name: 'Hornpipe', say: { 0: 'hum', 1: 'pty', 2: 'dum', 3: 'pty', 4: 'hum', 5: 'pty', 6: 'dum', 7: 'pty' }, tip: 'A hornpipe struts, long and short. Say <i>humpty dumpty</i>, and strike down on each <b>hum</b>.' },
};

/** When a little more of the pattern joins in. */
export const MORE: Record<GuestKind, readonly string[]> = {
  jig: ['Now the up stroke, light, straight after the down.', 'And one more down to finish each three. That is the whole jig.'],
  reel: ['Now an up stroke, just before each down.', 'And a down on <b>deck</b>.', 'Every stroke now, down and up and down and up.'],
  polka: ['Now an up stroke, on every <b>and</b>.'],
  hornpipe: ['Now an up stroke, late, just before each down.', 'And a down on <b>dum</b>.', 'Every stroke now, long and short, long and short.'],
};

/** A word on how it went, best first, with the least score that earns it. */
const WORDS: readonly { from: number; said: string[] }[] = [
  { from: 0.93, said: ["They've stopped pretending to be surprised.", "Una's stool. Una's drum. Nobody said so out loud."] },
  { from: 0.8, said: ['The piper nodded. The piper never nods.', 'You had their feet going. You had Bosun going.'] },
  { from: 0.6, said: ['It held together, and so did you.', 'There was a stretch in the middle where nobody was counting.'] },
  { from: 0.35, said: ['A few loose slates, but the roof stayed on.', 'Everybody in there started exactly like that.'] },
  { from: 0, said: ["The goat's skin was brave, and so were you.", 'They clapped. They clap for the rain, too.'] },
];
export function word(score: number, turn: number): string {
  const { said } = WORDS.find((w) => score >= w.from)!;
  return said[turn % said.length]!;
}
