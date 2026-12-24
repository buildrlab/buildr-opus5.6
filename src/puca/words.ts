import type { StoryLine } from '../core/types';

/** What she has to say about it. One of each is said, a different one the next time. */
export const WORDS: Record<'ready' | 'thrown' | 'enough' | 'home' | 'best', StoryLine[][]> = {
  ready: [
    [
      { text: "Gran's rule was never get up on a black horse after dark.", hold: 4 },
      { text: 'She never said why. She only laughed.', hold: 3.2 },
    ],
    [{ text: 'All right. Once more round.', hold: 2.6 }],
    [{ text: "It was waiting. I'd swear it was waiting.", hold: 3.2 }],
  ],
  thrown: [
    [{ text: "That's bog. That's all bog.", hold: 2.6 }],
    [{ text: 'It is laughing. Horses do not laugh.', hold: 3 }],
    [{ text: 'My boots are full.', hold: 2.4 }],
  ],
  enough: [[{ text: 'It has had its fun with me.', hold: 3 }], [{ text: "I'd say that went well for one of us.", hold: 3.2 }]],
  home: [
    [{ text: 'It bowed. I bowed back. It seemed the thing to do.', hold: 4 }],
    [{ text: 'The whole island, and my heart still coming round the last bend.', hold: 4.2 }],
    [{ text: 'Bosun is pretending he was never worried.', hold: 3.4 }],
  ],
  best: [
    [{ text: "Nobody will believe a word of this. I'm telling everybody.", hold: 4 }],
    [{ text: 'Faster. I think it was showing off.', hold: 3.2 }],
  ],
};
