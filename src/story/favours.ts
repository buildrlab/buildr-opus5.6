/*
 * One small favour for each of the eight. Nothing is owed for any of them, nothing is locked behind them, and none has a
 * clock on it. `todo` says what has to happen; the words do not depend on how the game chooses to do it.
 */
import type { PersonId } from './people';
import type { StoryLine } from '../core/types';

export type Todo =
  /** Be there, and stay a moment. */
  | { kind: 'visit'; place: 'bench' | 'summit' }
  /** Pick something up in one place and bring it back. */
  | { kind: 'fetch'; thing: 'thole-pin'; place: 'wreck' }
  /** Walk with it until it is back where it belongs. */
  | { kind: 'lead'; what: 'ewe'; to: 'moor' }
  /** Bosun and the boy, along the path. */
  | { kind: 'race'; to: 'thorn' }
  | { kind: 'goal'; count: 1 }
  | { kind: 'photo'; of: 'eagle' }
  /** Any fish. If it is the boot, see `twist`. */
  | { kind: 'fish' };

export interface Favour {
  id: string;
  who: PersonId;
  /** For the page that lists them. */
  title: string;
  todo: Todo;
  /** Theirs. */
  ask: StoryLine[];
  /** Theirs, if she comes back without it. */
  nudge: StoryLine[];
  /** Hers, as it is done, out there on her own. */
  done?: StoryLine[];
  /** Theirs, when she comes back. */
  thanks: StoryLine[];
  /** Hers, walking away. */
  smile: StoryLine[];
  /** Theirs, instead of the thanks, if it went the funny way. */
  twist?: { when: string; lines: StoryLine[] };
  /** Only once this many lamps are lit, if it is later than when they came. */
  after?: 5;
  /** A page to read. */
  card?: { title: string; text: string; from?: string };
}

const line = (text: string): StoryLine => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10 });
const say = (...texts: string[]) => texts.map(line);

export const favours: readonly Favour[] = [
  {
    id: 'line', who: 'nora', title: 'Sit on the bench for Nóra', todo: { kind: 'visit', place: 'bench' },
    ask: say("My knees won't do the hill.", "There's a bench on the headland that looks the wrong way.", 'Would you sit on it for me, and tell me is there a line?'),
    nudge: say("You'll know the bench. It has its back to everything."),
    done: say('Grey water. And then, very thin, as if somebody had ruled it: a line.'),
    thanks: say("There is? That's my house, that line.", 'Sixty years I looked at this side from that one. I always wondered was anybody looking back.'),
    smile: say('She put down the net and waved at it.', 'Well, you would.'),
  },
  {
    id: 'ewe', who: 'packie', title: "Bring back Packie's ewe", todo: { kind: 'lead', what: 'ewe', to: 'moor' },
    ask: say("I'm one short. She has a black face and a bad attitude.", "She'll come for the dog. She won't come for me. We had words."),
    nudge: say('Black face. Bad attitude. You will know her by the second one.'),
    done: say('She looked at Bosun. Bosun looked at her. Then we all went home.'),
    thanks: say('Good girl. Good dog.', "That's not her, mind you. I never saw that ewe before in my life."),
    smile: say('He has forty-two now.', 'Neither of them is going to mention it.'),
  },
  {
    id: 'pin', who: 'sorcha', title: 'Find a pin for the boat', todo: { kind: 'fetch', thing: 'thole-pin', place: 'wreck' },
    ask: say("I'm short one thole pin. It's what the oar leans on.", "There might be one yet in the old wreck. I'd rather a piece of a boat than a piece of a shop."),
    nudge: say("A wooden peg, about as long as your hand. It'll be the only thing in there still doing its job."),
    done: say("It came out as if it had been waiting to be asked."),
    thanks: say('Look at that. Sound as a bell. Whoever cut that wanted it to last.', "Now there's a bit of the old boat pulling the new one."),
    smile: say('She tapped it in, and said a word to it.', "I didn't ask what. I had one for the wreck, myself."),
  },
  {
    id: 'race', who: 'tadhg', title: 'A race for Bosun', todo: { kind: 'race', to: 'thorn' },
    ask: say('I want a race. Him and me. To the thorn tree.', "You're not in it. You're the person who says go."),
    nudge: say('Is he scared? He can be scared. I was scared of a goose once.'),
    thanks: say('I won! Did you see? I won!', 'He let me. I know he let me. Tell him I know.'),
    smile: say('Bosun has never let anybody win anything.', 'He sat down a yard short and looked at the view.'),
  },
  {
    id: 'goal', who: 'grainne', title: 'Beat Gráinne to the corner', todo: { kind: 'goal', count: 1 },
    ask: say("I've nobody to stop. I've been saving shots off the wind.", 'One goal. Past me, not past the dog. Take your time. Take all day.'),
    nudge: say("Look at one corner and kick at the other. I won't tell anyone that I told you."),
    thanks: say('Ah, no. No! That was going wide until it changed its mind.', "Go back out there. We're not finishing on that."),
    smile: say("I have never seen anybody so happy to be beaten.", 'We went on until we could only hear the ball.'),
    twist: { when: 'saved', lines: say('Ha! Read you like a postcard.', "Again. I'll pretend I'm looking at the sea.") },
  },
  {
    id: 'letter', who: 'colm', title: 'A letter for the top light', todo: { kind: 'visit', place: 'summit' }, after: 5,
    ask: say('My aunt was a nurse. She died in the spring, and there was this in her drawer. Stamped, and never sent.', "It's for The Keepers, Inishfan. I'm the postman. It has bothered me something terrible.", 'Would you bring it up to the top light?'),
    nudge: say('The Singing Light. All the way up. I would go myself, only I have the bad foot, and I would read it.'),
    done: say('I read it out loud, so they would all get it at the one time.'),
    card: {
      title: 'To the Keepers, Inishfan',
      text: "I was a young nurse when your letter came, and it was answered before I saw it. No child of that name. That was true.\n\nBut we had a child that winter with no name at all, and a dog under the window who would not be moved. I put the two together twenty years too late, and by then your lamps were out, and I was ashamed.\n\nShe is grown. She laughs a great deal. There is always a dog. When she comes in the gate she whistles, and nobody knows where she got it.\n\nI thought you would want telling.",
      from: 'M. Devane, nurse',
    },
    thanks: say('Delivered? And was there anyone in?', "There was? Right. Right so. I'll tick it, then."),
    smile: say('He took out a small black book, and he found the page.', 'It was a very careful tick.'),
  },
  {
    id: 'eagle', who: 'ingrid', title: 'A picture for Ingrid', todo: { kind: 'photo', of: 'eagle' },
    ask: say('There is a sea eagle here. I have seen it nine times, and each time I was holding a sandwich.', 'You have a camera. Please. For science, and also for my sister, who does not believe me.'),
    nudge: say('Look up. It is like a door that has left its house.'),
    thanks: say('It is blurred, and there is a thumb in it.', 'It is exactly how they look. Thank you. I am very moved. You can see it, here, beside the eyebrow.'),
    smile: say('I looked at the eyebrow for a good while.', 'I think I saw it go.'),
  },
  {
    id: 'chowder', who: 'delia', title: "Something for Delia's pot", todo: { kind: 'fish' },
    ask: say("I've onions, I've potatoes, I've cream. I've a pot the size of a font.", "What I haven't got is a fish. I don't mind which. I'm not proud."),
    nudge: say('Any fish. If it looks surprised, it will do.'),
    thanks: say('Oh, look at him. He was somebody.', "Dinner's at six. Bring a chair. Bring whoever is standing near you."),
    smile: say('It was at eight. Nobody minded.', 'Everybody said they were full, and then the bread came.'),
    twist: { when: 'boot', lines: say("That's a boot, love.", "I'll put it on. I've served worse, and they came back for more.") },
  },
];
