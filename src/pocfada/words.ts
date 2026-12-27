/** What she thinks of it, and what Packie says when he comes round with her. */
import type { StoryLine } from '../core/types';

const say = (...lines: string[]): StoryLine[] => lines.map((text) => ({ text, hold: 2 + text.length * 0.045 }));

export const HERS = {
  ready: [
    say('Poc fada means the long puck. A hurley, a ball, and a whole moor in the way.', 'Fewest pucks to the last flag.'),
    say("Cúchulainn did this on his way to school. He hadn't a dog finding the ball for him."),
  ],
  done: [say('My arms are longer than they were this morning.'), say('Bosun found every one of them. He would like that written down.')],
  dark: say("We'll call that a walk."),
};

export const PACKIE = {
  ready: [say("I'll go round with you. Somebody has to count."), say("Mind the sheep. They were told, but they weren't listening.")],
  far: [say('That one will want a stamp.'), say('Oh, a grand clean puck.'), say('I lost sight of it, and I was looking at it.')],
  poor: [
    say("It's a big moor. There's more of it over there."),
    say('That was a lovely swing up to a point.'),
    say('The ball is grand. It never felt a thing.'),
  ],
  soft: [
    say('You found the bog. Most people only find it with their feet.'),
    say("It's soft there. It was soft there in my grandfather's time."),
  ],
  heather: [say('Heather. Good for bees and bad for hurling.')],
  rock: [say('Off the rock! The island is on your side.')],
  wall: [say('My great-uncle built that wall. He would be delighted.')],
  wet: [say("The seals will send that back. They're honest enough.")],
  flag: [say("That's the flag. On you go."), say('Round that one, and mind your back.'), say('One more behind us.')],
  record: [say("I counted twice, and it came out the same. That's never happened with the sheep.")],
  again: {
    record: say('I told the sheep about the last one.', 'The wind has gone round since. That was not my doing.'),
    near: say('You had me worried the last time.', 'The wind has gone round. Look before you leap at it.'),
    long: say('I have the last one forgotten already.', "It's a new wind. Watch the ring, and it won't fool you."),
  },
  done: [say('I walked the whole way round and I never struck a ball. My best yet.')],
};
