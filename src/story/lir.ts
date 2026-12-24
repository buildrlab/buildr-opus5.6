/*
 * The Children of Lir. Four children turned into swans by a stepmother, who left them their voices, for nine hundred years on three
 * waters, until a bell was heard. The names are spelled as in Eugene O'Curry's edition of Oidhe Chloinne Lir (The Atlantis, vol. 4,
 * 1863), which University College Cork has at https://celt.ucc.ie/published/T300014.html.
 *
 * Una's story is not told here. Before the end she only says that Gran would never finish this one.
 */
import type { StoryLine } from '../core/types';
import type { PersonId } from './people';

const line = (text: string, hold = Math.round((1.7 + text.length * 0.052) * 10) / 10): StoryLine => ({ text, hold });

export interface LirWords {
  /** Eldest first. The last two were twins. */
  names: readonly [string, string, string, string];
  /** For the album or the chart. */
  place: { irish: string; english: string };
  /** The first time she comes over the lip of it. */
  found: StoryLine[];
  /** Settling down to wait. */
  wait: StoryLine[];
  /** One of them has begun, and nobody has answered yet. The last line is a hint. */
  song: StoryLine[];
  /** As they turn. There is nothing to say, and she does not say it. */
  turn: StoryLine[];
  /** Gone again, and the bell stopped. */
  after: StoryLine[];
  /** Instead, if she has already signed the book. */
  afterTheEnd: StoryLine[];
  /** Instead of `wait`, any other evening. One of these at a time. */
  again: StoryLine[][];
  /** What the others have to say about it, once she has seen it. They have been told about each other's opinions. */
  others: Partial<Record<PersonId, StoryLine[]>>;
}

export const lir: LirWords = {
  names: ['Fionnghuala', 'Aodh', 'Fiachra', 'Conn'],
  place: { irish: 'Clann Lir', english: 'The Children of Lir' },
  found: [line("There's a lough up here."), line('It has been keeping very quiet about it.')],
  wait: [line('Gran had a story about four swans.', 3.8), line('Four children, and nine hundred years.', 4)],
  song: [line("That's nearly Gran's whistle.", 3), line('It only wants the end.', 2.8)],
  turn: [],
  after: [line('Nine hundred years, and still minding each other.', 4.4), line('Gran always stopped before the bell.', 3.8)],
  afterTheEnd: [line('Put out on the water, and they only small.', 4.2), line('I know now why she could never finish it.', 4)],
  again: [
    [line('Good evening to the four of you.')],
    [line("I don't come up to see them. I come up to make sure.")],
    [line('Bosun lies down for it every time.'), line('He was never told to.')],
  ],
  others: {
    packie: [line("That was a lough in Westmeath. Them above are only swans. I'd still take my cap off.")],
    nora: [line('Westmeath, he says. They were nine hundred years at it. They were let go for a walk.')],
    tadhg: [line('It was a bell that fixed them. I would have rung it the first day.')],
  },
};
