/*
 * The three who were in the water, the next time she talks to any of them. They speak for themselves, as in people.ts, and none of them
 * agrees with the others about whose fault it was: Colm had the boat, Packie knew the rocks, and Ingrid wanted a picture of a petrel.
 */
import type { StoryLine } from '../core/types';
import type { PersonId } from './people';

export type Rescued = Extract<PersonId, 'colm' | 'ingrid' | 'packie'>;

const say = (...texts: string[]): StoryLine[] => texts.map((text) => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10 }));

export const rescued: Record<Rescued, {
  /** She hauled them in herself. One of these for each time, in order. */
  aboard: StoryLine[][];
  /** The lifeboat got there first. */
  lifeboat: StoryLine[];
}> = {
  colm: {
    aboard: [
      say('I was never delivered before.', 'You did it very well.'),
      say('It was the wind. The other two can tell you what they like.'),
      say('I went into the water with eight letters and I came out with nine.', "I'm nearly afraid to look at it."),
    ],
    lifeboat: say("The lifeboat had me before you got round to me. They gave me soup.", "I'd sooner have had the company."),
  },
  ingrid: {
    aboard: [
      say('Thank you.', 'I say it once, but it is good for about forty years.'),
      say('I have looked at the picture again. It is a storm petrel, or it is my thumb.'),
      say('You came very quickly. I had only counted to nine hundred.'),
    ],
    lifeboat: say('The lifeboat men asked what I was doing out there. I showed them the picture.', 'After that they were less kind.'),
  },
  packie: {
    aboard: [
      say("I wasn't drowning. I was showing the other two where the rocks were."),
      say('My cap is dry again. It came back a size smaller, or I came back a size bigger.'),
      say('There was a lamp lit on that pier, and it was looking for me.', 'I never felt so counted.'),
    ],
    lifeboat: say('The Arranmore lads lifted me out. A grand boat, and no conversation.', "I'd have waited for you if they'd let me."),
  },
};
