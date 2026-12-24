/** What is said in the alley: hers, and whoever she is playing. */
import type { StoryLine } from '../core/types';
import type { PersonId } from '../story/people';

const say = (...lines: string[]): StoryLine[] => lines.map((text) => ({ text, hold: 2 + text.length * 0.045 }));

export const HERS = {
  ready: [
    say('Three walls and no roof. The rain always gets a game.'),
    say('Somebody kept a score on this wall, and nobody ever rubbed it out.'),
  ],
  won: [say('My hand is the size of a turnip, and I would do it again.'), say("I'll have to write that on the wall.")],
  lost: [say('I nearly had it. I nearly had all of them.'), say("It's a good wall. It never misses.")],
};

interface Talk {
  ready: StoryLine[][];
  butt: StoryLine[][];
  long: StoryLine[][];
  won: StoryLine[][];
  lost: StoryLine[][];
}

/** In the order they are asked. */
export const WHO: PersonId[] = ['colm', 'sorcha', 'tadhg'];
export const TALK: Partial<Record<PersonId, Talk>> = {
  colm: {
    ready: [
      say('Thirty years carrying letters. There is nothing wrong with this arm.'),
      say("I'll put the satchel down, so. It's only fair."),
      say('First to seven. I have a round to finish. I have had it to finish since 1994.'),
    ],
    butt: [say('Where did it go? It went nowhere!'), say('Flat as an envelope.')],
    long: [say('Would one of us ever miss?'), say('That was a grand long one. I could have done without it.')],
    won: [say('Signed, sealed and delivered.'), say('You had me worried there. I will deny that.')],
    lost: [say('Return to sender. Well played.'), say("You're better than the last time. I'm not saying I liked it.")],
  },
  sorcha: {
    ready: [say('I have ten minutes while the tar dries.')],
    butt: [say("Ah, you can't hit that. Nobody can hit that.")],
    long: [say('The tar will be dry at this rate.')],
    won: [say("It's all in the mallet arm.")],
    lost: [say('I had tar on my hand. That is my excuse, and it is a true one.')],
  },
  tadhg: {
    ready: [say("I'm very good at this. I played it once.")],
    butt: [say("That's not fair! Do it again!")],
    long: [say("I'm not even tired. I'm only breathing.")],
    won: [say('I won! I won! Did anybody see it?')],
    lost: [say('I let you. Ask anyone.')],
  },
};
