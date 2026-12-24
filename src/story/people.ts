/*
 * Eight people. The lamps can be seen from the mainland, and nobody there has seen them lit in sixty years, so they come
 * over to find out who did it. They are living people with luggage, not the five in the pub, who are something else.
 * They speak for themselves: these lines are theirs, not hers. No favour gives away the end before the end.
 */
import type { StoryLine } from '../core/types';

export type PersonId = 'nora' | 'packie' | 'sorcha' | 'tadhg' | 'grainne' | 'colm' | 'ingrid' | 'delia';
/** Where somebody belongs. The slip is the landing; the yard is in front of the pub. */
export type Haunt = 'slip' | 'bench' | 'moor' | 'pitch' | 'path' | 'cliff' | 'yard';

export interface Person {
  id: PersonId;
  name: string;
  /** What to put over a caption. */
  called: string;
  age: number;
  /** One line on who they are, for whoever is drawing or voicing them. */
  who: string;
  /** What they are doing when nobody is talking to them. */
  usually: string;
  wears: string;
  haunt: Haunt;
  /** Whether they sleep on the island, once they are here. The rest go back on the evening boat, or say they will. */
  home: boolean;
  /** They come over once this many lamps are lit. */
  comes: 1 | 2 | 3 | 4 | 5;
  /** The first time she meets them. */
  first: StoryLine[];
  /** Any time, one at a time, none of them twice until all have been said. */
  says: StoryLine[][];
  /** Mixed in with the others once the five lamps are lit. */
  after: StoryLine[][];
  /** Instead of the others, now and then, when it fits. */
  when: { storm?: StoryLine[]; night?: StoryLine[]; dog?: StoryLine[]; pony?: StoryLine[]; colours?: StoryLine[] };
}

/** Long enough to read twice, which is about how long it takes to say. */
const line = (text: string): StoryLine => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10 });
const say = (...texts: string[]) => texts.map(line);

export const people: readonly Person[] = [
  {
    id: 'nora', name: 'Nóra Coyle', called: 'Nóra', age: 70,
    who: "Dan Coyle's granddaughter. She was ten when the last boat took everybody off, and she has looked across at the island from her kitchen ever since.",
    usually: 'Sits by the slip mending a net that is well past it. Looks up at every boat.',
    wears: 'A navy cardigan, a headscarf, good shoes she is sorry she wore.',
    haunt: 'slip', home: true, comes: 1,
    first: say('So it was you put that light on.', "I'd the kettle in my hand. I think it's still in the sink."),
    says: [
      say('I left here with one shoe. I came back for the other.'),
      say('My grandfather had a boat. You would have liked him. Everybody got wet.'),
      say("This net was here when I left it. I'm only finishing what I was at."),
      say('I was ten. I waved the whole way over. Nobody told me you could stop.'),
      say('Sixty years I told people it was smaller than this.'),
      say("They'll tell you a place is only stones. Pass me that stone."),
    ],
    after: [
      say('I can see my kitchen from here. I left a lamp on in it.', 'Let it look at us, for a change.'),
      say('Five. I counted them out when I was small. Now I have counted them in.'),
    ],
    when: {
      storm: say("Come in out of that. My grandfather would have gone out in it. That's how I know."),
      night: say('Off you go. I am listening for the boats.', 'There are no boats. I like listening for them.'),
      dog: say('There was a dog on this slip when I was small, or there was always about to be one.'),
    },
  },
  {
    id: 'packie', name: 'Packie Gannon', called: 'Packie', age: 64,
    who: 'Peg Gannon was his great-aunt. A sheep farmer who came to look at the grass and has not finished looking.',
    usually: 'Leans on a wall on the moor, counting sheep, losing count, and blaming the sheep.',
    wears: 'A flat cap, a tweed jacket tied shut with twine, wellingtons.',
    haunt: 'moor', home: true, comes: 2,
    first: say('Is that your dog?', "He's after rounding me up. I was put in with the sheep for ten minutes."),
    says: [
      say("There's forty-one of them. Or there's forty and one of them is quick."),
      say('Soft day. If it gets any softer we will have to swim.'),
      say("I don't own them. We came to an understanding, and I wasn't told what it was."),
      say('My great-aunt was blind, and she never once fell on this moor.', "I've been down four times since breakfast."),
      say('That goat is looking at me. Is he looking at me? Tell me when he stops.'),
      say("It's good grass. I'm not saying it to be nice. I don't say things to grass to be nice."),
    ],
    after: [
      say('Three hundred and forty steps to the door below. I counted it, coming up.', 'Same as she had it. Not one out.'),
      say('I only came for the day. That was some day.'),
    ],
    when: {
      storm: say("The sheep have all gone in behind the wall. They're cleverer than either of us."),
      night: say('I count them at night as well. It has the opposite effect on me.'),
      pony: say("You're up on that thing with no saddle? Good girl. Don't tell it I said so."),
    },
  },
  {
    id: 'sorcha', name: 'Sorcha Breen', called: 'Sorcha', age: 36,
    who: "A boat builder, and a great-grandniece of Josie Breen's. Tadhg's mother. Practical, amused, always holding something.",
    usually: 'Works on an upturned currach near the slip: tar, laths, a mallet. Talks without stopping work.',
    wears: 'Overalls with tar on them, sleeves rolled, a pencil behind her ear.',
    haunt: 'slip', home: true, comes: 2,
    first: say('Mind the tar.', 'Everybody says they will mind the tar.'),
    says: [
      say('A currach is a basket that got ideas.'),
      say("You can't rush a boat. You can shout at it. It passes the time."),
      say('If you see a small boy going faster than is sensible, he is mine.'),
      say('My great-grandaunt boiled water for a living, as far as anybody could tell me.'),
      say('It only leaks where the water gets in.'),
      say('Hold that. No, that. Now let go. Thanks. I only wanted to see would you do it.'),
    ],
    after: [
      say("I'm putting a name on her. Margaret Ann.", "It was a good name. It wasn't the name's fault."),
      say('Two more families were asking me about the ferry. I said there is no ferry. They said, will there be?'),
    ],
    when: {
      storm: say("Nobody's going out in that. I'm not even going to look at it. It only encourages it."),
      night: say("I'm finishing up. I have been finishing up since six."),
      dog: say("He has tar on his nose. I didn't put it there. We both know that."),
    },
  },
  {
    id: 'tadhg', name: 'Tadhg Breen', called: 'Tadhg', age: 9,
    who: "Sorcha's son. The same age Una was. He has decided that he is the fastest thing on the island, and Bosun has not been told.",
    usually: 'Runs. Up the path, down the path, along the wall. Stops dead to look at beetles.',
    wears: 'A jumper with the elbows out, shorts in all weather, one sock up.',
    haunt: 'path', home: true, comes: 2,
    first: say('Is he fast? Your dog?', 'I am faster than him. Does he know?'),
    says: [
      say('I got from here to there in eleven seconds. You can go and look at there if you like.'),
      say("There's a horse that comes at night and it's not a horse. I'm not allowed to say who told me."),
      say("I'm not lost. I know where I am. I don't know where Mam is."),
      say('I found a beetle. He was busy.'),
      say('There is one child on this island, and it is me. So I am the oldest, and the youngest.'),
      say('Do you want to see me jump off that? I already did it. You missed it.'),
    ],
    after: [
      say("I found marks on a doorframe, going up. The last one is exactly my size."),
      say("Mam says there's a school if there's four of us. I'm asking everyone I know."),
    ],
    when: {
      storm: say("I leaned on the wind and it held me! Then it didn't."),
      night: say("I'm not up late. It got dark early."),
      dog: say('He says he was only warming up. I can tell by his face.'),
    },
  },
  {
    id: 'grainne', name: 'Gráinne Moy', called: 'Gráinne', age: 27,
    who: "Fintan Moy's great-granddaughter. Keeps goal. Heard there was a full-size pitch out here with the posts painted and nobody on it, and was on the next boat.",
    usually: 'On the pitch: bouncing a ball, puffing on her hands, walking the goal line heel to toe.',
    wears: 'A plain goalkeeper top, shorts over leggings, gloves, muddy boots.',
    haunt: 'pitch', home: false, comes: 3,
    first: say('A full-size pitch, and nobody on it?', "I thought it was a trick. I'm still not sure."),
    says: [
      say('Every keeper in my family broke glass. I am the first to be let near a ball.'),
      say('Low, and into the corner. I am telling you because I will save it anyway.'),
      say("I drop kicked one on Tuesday. If you see it, it's mine."),
      say('A goal line is seven steps. I have never once got seven and a half.'),
      say("They'll say you put it wide. Say you were measuring."),
      say('Keep your head down and your eye on it. That will do for football as well.'),
    ],
    after: [
      say('Eleven more and we have a team.', "Packie says he'll do full back if nobody makes him run."),
      say('My great-grandfather kept a glass on his sill, with a ribbon on it.', 'I heard a note off it this morning. Just the one.'),
    ],
    when: {
      storm: say('Perfect. Kick it out to sea and it will come back and score.'),
      night: say("I can't see the ball. Neither can you. Next goal wins."),
      colours: say("Oh, you're one of them.", "No, no. You're very welcome. Somebody has to be."),
    },
  },
  {
    id: 'colm', name: 'Colm Devane', called: 'Colm', age: 52,
    who: 'The postman, for the mainland parish and, on paper, for the island too. It has been on his round for thirty years and he has never had anything to bring to it.',
    usually: 'Walks the path between the slip and the pub with a satchel, reading the names off walls.',
    wears: 'A post office jacket, a satchel across him, bicycle clips and no bicycle.',
    haunt: 'path', home: false, comes: 3,
    first: say('Would you be the householder?', "Don't worry. Nobody has ever said yes."),
    says: [
      say('Thirty years this place was on my round. I used to tick it.'),
      say('I have a catalogue here for a man who has been dead since before I was born. He can still have the free torch.'),
      say("I've been chased by better dogs than that. Hello. Hello, you. Ah, you're lovely."),
      say('Nobody writes any more. They used to write to say it was raining.'),
      say("I know everybody's business and I never read a word. It's all in how they stand at the door."),
      say('There are no numbers on the houses. There are hardly houses on the houses.'),
    ],
    after: [
      say("Eight letters for Inishfan this morning. I carried them over the way you'd carry eggs."),
      say('Somebody sent the island a card. No name on it. It says: about time.'),
    ],
    when: {
      storm: say('Neither snow nor rain, they say. They never said anything about this.'),
      night: say('Is that the time? The boat is gone. I will have to have a pint.'),
    },
  },
  {
    id: 'ingrid', name: 'Ingrid Holm', called: 'Ingrid', age: 48,
    who: 'Matthias Holm was her great-grandfather\'s brother: the one who went to sea and did not write. She counts birds for a living, and is from Norway, and is very dry.',
    usually: 'On the cliff with binoculars and a notebook, writing down one bird at a time.',
    wears: 'A yellow jacket, a wool hat, sensible trousers with nine pockets.',
    haunt: 'cliff', home: false, comes: 4,
    first: say('Please stand still. You are in front of four hundred puffins.', 'Thank you. Now it is three hundred and ninety-nine.'),
    says: [
      say('In my family we say he went to sea and forgot how to write.', 'Now I have seen the view. I would also have forgotten.'),
      say('That gull is not on my list. He has followed me all day to ask why.'),
      say('People here say it is not a bad day. It took me a week to learn that this means good.'),
      say('I count them, and then they move, and then I count them. It is a very steady job.'),
      say('He made a cello from a door. In Norway we would have made a door.'),
      say('I am smiling. This is it.'),
    ],
    after: [
      say('I wrote home. I said: he was not lost. He was busy.'),
      say('I heard a cello last night. I stood outside until it was finished.', 'It did sound a little like a cow.'),
    ],
    when: {
      storm: say('This is not a storm. This is Tuesday, where I am from.'),
      night: say('Now I count the owls. One.', 'It is a short night.'),
    },
  },
  {
    id: 'delia', name: 'Delia Quill', called: 'Delia', age: 77,
    who: 'No relation to anybody, as she will tell you. She ran a tea room for forty years, retired, and could not stand it.',
    usually: 'In the yard of the pub with a teapot: wiping a table, looking at the sky, putting out one more cup than there are people.',
    wears: 'An apron over a good dress, sleeves pushed up, glasses on a chain.',
    haunt: 'yard', home: true, comes: 5,
    first: say("Sit down, you're wasting away.", "I don't know who you are, love. That's got nothing to do with it."),
    says: [
      say("Will you have tea? You will. That wasn't a question, it's only how you say it."),
      say("I'm retired. This is what it looks like when I'm retired."),
      say('Go on. Go on. You will. Go on.'),
      say("There's a scone there with nobody's name on it. I would hate to see it left on its own."),
      say("I asked the kettle to hurry and it's thinking about it."),
      say('No relation to anybody here. I just saw a light, and thought, they will want feeding.'),
    ],
    after: [
      say("There's five in there that never finish a cup and never ask for another.", 'I fill them anyway. You would, too.'),
      say('I put out six cups by mistake this morning.', "Funny thing. I didn't have to put one back."),
    ],
    when: {
      storm: say('Get in here before you are blown to Scotland. They have their own dinner to get.'),
      night: say('One more cup, and then you are going to your bed.', 'I said that an hour ago as well.'),
      dog: say("He's had his. He'll tell you he hasn't. Look at that face. He's had two."),
    },
  },
];

/** From Christmas Eve to the sixth of January. Each line stands by itself, and is said before anything else. */
export const christmas: Partial<Record<PersonId, StoryLine[]>> = {
  nora: say(
    'Nollaig shona to you. Happy Christmas. I have not said that on this side of the water since I was ten.',
    "You put a candle in the window at Christmas, so nobody's left out in the dark. You went a bit further with it.",
    "I left a place at the table. I don't know who for. That's the whole idea of it.",
  ),
  packie: say(
    "I wished the sheep a happy Christmas. One of them answered. I'm not saying which.",
    'They say the animals can talk on Christmas Eve. That goat has been saving it up.',
    "I got socks. I'm wearing them. I'm wearing all of them.",
  ),
  sorcha: say(
    "I got a new mallet early, for Christmas. I'm trying not to look at anything as if it was a nail.",
    'Tadhg has asked me eleven times how many sleeps. He thinks if he asks enough it goes down.',
    'I hung a bit of holly on the currach. It will not help her float. It might help her try.',
  ),
  tadhg: say(
    'He does come to islands. I asked. He must have a boat as well.',
    'I left out a carrot and Bosun ate it. So then I left out Bosun.',
    'I asked for a brother or a bicycle. I said a torch would do. Mam said the torch was very sensible of me.',
  ),
  grainne: say(
    "I got new gloves for Christmas. Go on. Hit one. I've been waiting all day for somebody to hit one.",
    'No training over Christmas, they said. This is not training. This is standing in a goal.',
    'I had two dinners. If you put one past me now, it was the second one that let it in.',
  ),
  colm: say(
    'Busiest week of the year. Four cards, and one of them was from me.',
    "A parcel came for the island. It's a pudding. It has been going round in the post since last Christmas and it's perfect.",
    'I wrote Happy Christmas on the wall of every house here. In pencil. They can rub it out if they mind.',
  ),
  ingrid: say(
    'In Norway we put out a sheaf of oats at Christmas, for the birds. I have put out one here. The gull believes it is for him.',
    'God jul. It is the same as here, but we are quieter, and there is more fish.',
    'I was given a jumper with a puffin on it. It is not anatomically correct. I have not taken it off.',
  ),
  delia: say(
    "You'll have pudding. You had pudding. You'll have it again, it's Christmas.",
    "I made a cake for eight and there's thirteen of us, if you count the ones who won't say.",
    "Sit in to the fire. Nobody does anything at Christmas. I've been doing nothing since six this morning and I'm worn out.",
  ),
};
