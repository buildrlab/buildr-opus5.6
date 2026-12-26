/*
 * The eight who are left on Inishfan in 1980: the same eight as in the week (saga.ts), on any other hour of it. They speak for themselves:
 * these lines are theirs, not hers. Any of them can come up on any day, so none may depend on what has happened that week or give it away;
 * what they can only say once the forms are in goes under `after`. The five in the pub are something else, and older.
 */
import type { StoryLine } from '../core/types';

export type PersonId = 'nora' | 'packie' | 'sorcha' | 'tadhg' | 'grainne' | 'colm' | 'ingrid' | 'delia';
/** Not of the eight: Manus Friel, who has the far field, Condy Boyce, who buys sheep, and the sergeant. And three guards who come out after her. They are only about when the week brings them in. */
export type GuestId = 'manus' | 'condy' | 'sergeant' | 'garda1' | 'garda2' | 'garda3' | 'county' | 'rower1' | 'rower2';
export type AnyId = PersonId | GuestId;
export const guests: readonly { id: GuestId; name: string; called: string }[] = [
  { id: 'manus', name: 'Manus Friel', called: 'Manus' },
  { id: 'condy', name: 'Condy Boyce', called: 'Condy' },
  { id: 'sergeant', name: 'Sergeant Mulhern', called: 'The sergeant' },
  { id: 'garda1', name: 'Garda Noone', called: 'Garda Noone' },
  { id: 'garda2', name: 'Garda Tully', called: 'Garda Tully' },
  { id: 'garda3', name: 'Garda Kerr', called: 'Garda Kerr' },
  // He comes on the last day to ask who would leave, and nobody has thought to ask him his name.
  { id: 'county', name: 'The county man', called: 'The county man' },
  // The two who come out on Wednesday to race her, in jerseys that match.
  { id: 'rower1', name: 'The big one', called: 'The big one' },
  { id: 'rower2', name: 'The other one', called: 'The other one' },
];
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
  /** Whether they stay in their own place at night. The others are out late. */
  home: boolean;
  /** How many lamps have to be lit before they are here. They live here, so none. */
  comes: 0 | 1 | 2 | 3 | 4 | 5;
  /** The first time she meets them. */
  first: StoryLine[];
  /** Any time, one at a time, none of them twice until all have been said. */
  says: StoryLine[][];
  /** Mixed in with the others once the week is over, whichever way she answered. */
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
    who: "Dan Coyle's granddaughter. She was ten when Dan rowed Una out into a gale. She has sat at the slip since, more or less, and says it is the net.",
    usually: 'Sits by the slip mending a net that is well past it. Looks up at every boat.',
    wears: 'A navy cardigan, a headscarf, good shoes she is sorry she wore.',
    haunt: 'slip', home: true, comes: 0,
    first: say("You're walking like somebody with nowhere to be.", 'Good. There is a stone here with nobody on it.'),
    says: [
      say('Cad é mar atá tú? That is how are you, up here.', "Say it as if you haven't much time, and then stay an hour."),
      say('My grandfather had a boat. You would have liked him. Everybody got wet.'),
      say("I've been at this net eleven years. There's more mend in it now than net."),
      say('We get an hour of electric light in the evening. You would want to have your good side ready.'),
      say('I was in Derry once. It was very full.'),
      say("They'll tell you a place is only stones. Pass me that stone."),
      say("There's a wireless in the house. It gives out the weather. I look out the window and tell it."),
      say('That house was built by a man with one arm. You can tell by the one side.'),
    ],
    after: [
      say('I went home early last night. I had nobody to wait for.', 'I sat there delighted with myself, with the door open.'),
      say('I finished the net.', "Don't tell anybody. I like it here."),
      say('Eight chimneys. I count them now instead of boats.'),
    ],
    when: {
      storm: say("Come in out of that. My grandfather would have gone out in it. That's how I know."),
      night: say('Off you go. I am listening for the boats.', 'There are no boats. I like listening for them.'),
      dog: say('There was always a dog on this slip when I was small. He has the same way of not listening.'),
    },
  },
  {
    id: 'packie', name: 'Packie Gannon', called: 'Packie', age: 64,
    who: 'A sheep farmer with a bad knee and a soft heart, and he will only admit to the knee. Peg Gannon, who kept a light here, was his great-aunt.',
    usually: 'Leans on a wall on the moor, counting sheep, losing count, and blaming the sheep.',
    wears: 'A flat cap, a tweed jacket tied shut with twine, wellingtons.',
    haunt: 'moor', home: true, comes: 0,
    first: say('Is that your dog?', "He's after rounding me up. I was put in with the sheep for ten minutes."),
    says: [
      say('Every one of them has a name. They were all called after people, and the people were not all pleased.'),
      say('Soft day. If it gets any softer we will have to swim.'),
      say('I went to Scotland for the potatoes when I was fourteen. I was looking at the ground for three months.', 'I am told it is a lovely country.'),
      say('My great-aunt was blind, and she never once fell on this moor.', "I've been down four times since breakfast."),
      say('That goat is looking at me. Is he looking at me? Tell me when he stops.'),
      say("It's good grass. I'm not saying it to be nice. I don't say things to grass to be nice."),
      say("I had the vet out for a ewe. He was seasick. The ewe stood on him, very gently. I think it helped."),
      say('This wall was my father\u2019s, and that gap was my uncle\u2019s. They were not alike.'),
    ],
    after: [
      say('The man came to price the sheep. I showed him the gate.', "He said it was a good gate. I said it was even better from the other side."),
      say('I looked at the picture of number fourteen again. It has a doorbell.', 'What would I want with a bell? I would hear you falling.'),
    ],
    when: {
      storm: say("The sheep have all gone in behind the wall. They're cleverer than either of us."),
      night: say('I count them at night as well. It has the opposite effect on me.'),
      pony: say("You're up on that thing with no saddle? Good girl. Don't tell it I said so."),
    },
  },
  {
    id: 'sorcha', name: 'Sorcha Breen', called: 'Sorcha', age: 36,
    who: "The last boat builder on the island, and Tadhg's mother. Practical, amused, always holding something.",
    usually: 'Works on an upturned currach near the slip: tar, laths, a mallet. Talks without stopping work.',
    wears: 'Overalls with tar on them, sleeves rolled, a pencil behind her ear.',
    haunt: 'slip', home: true, comes: 0,
    first: say('Stand there. No, there. You are keeping the wind off my glue.'),
    says: [
      say('A currach is a basket that got ideas.'),
      say("You can't rush a boat. You can shout at it. It passes the time."),
      say('If you see a small boy going faster than is sensible, he is mine.'),
      say('You build her upside down. People find that very hard. You should see them when I turn her over.'),
      say('It only leaks where the water gets in.'),
      say('Hold that. No, that. Now let go. Thanks. I only wanted to see would you do it.'),
      say("My father built by eye. He'd one good eye. You'd want to be careful which side you rowed on."),
      say("I had two hammers. Tadhg says he doesn't know where the other one is, and he says it very quickly."),
    ],
    after: [
      say('I put a sign up. It says boats. I thought about it for a good while.', "I don't want to be boasting. But there's an s on it."),
      say('Two families were asking me about houses out here. I said the roofs are gone. They said, can you do roofs?', 'It is only a boat, the other way up.'),
    ],
    when: {
      storm: say("Nobody should be out in that. I'm not even going to look at it. It only encourages it."),
      night: say("I'm finishing up. I have been finishing up since six."),
      dog: say("He has tar on his nose. I didn't put it there. We both know that."),
    },
  },
  {
    id: 'tadhg', name: 'Tadhg Breen', called: 'Tadhg', age: 9,
    who: "Sorcha's son, and the whole of the school. The same age Una was. He has decided that he is the fastest thing on the island, and Bosun has not been told.",
    usually: 'Runs. Up the path, down the path, along the wall. Stops dead to look at beetles.',
    wears: 'A jumper with the elbows out, shorts in all weather, one sock up.',
    haunt: 'path', home: true, comes: 0,
    first: say('Is he fast? Your dog?', 'I am faster than him. Does he know?'),
    says: [
      say('I got from here to there in eleven seconds. You can go and look at there if you like.'),
      say("There's a horse that comes at night and it's not a horse. I'm not allowed to say who told me."),
      say("I'm not lost. I know where I am. I don't know where Mam is."),
      say('I found a beetle. He was busy.'),
      say('There is one child on this island, and it is me. So I am the oldest, and the youngest.'),
      say('Do you want to see me jump off that? I already did it. You missed it.'),
      say('Gasta means fast. I am gasta. Bosun is only middling.'),
      say('I was first in the class at sums. I was last as well, but the teacher only wrote down the first one.'),
    ],
    after: [
      say("I found marks on a doorframe in your house, going up. The last one is exactly my size."),
      say("Mam says they'll keep the school if there's four of us. I'm asking everyone I know. What age are you?"),
    ],
    when: {
      storm: say("I leaned on the wind and it held me! Then it didn't."),
      night: say("I'm not up late. It got dark early."),
      dog: say('He says he was only warming up. I can tell by his face.'),
    },
  },
  {
    id: 'grainne', name: 'Gráinne Moy', called: 'Gráinne', age: 27,
    who: 'Keeps goal, and keeps the team, which is getting harder. Skips instead of walking. Her father keeps goal for the next island.',
    usually: 'On the pitch: bouncing a ball, puffing on her hands, walking the goal line heel to toe.',
    wears: 'A plain goalkeeper top, shorts over leggings, gloves, muddy boots.',
    haunt: 'pitch', home: true, comes: 0,
    first: say("Go on, take a shot. I've been standing here since I was twelve."),
    says: [
      say("My great-grandfather minded a light, and my father minds a goal. We're not a family that can leave a thing alone."),
      say('Low, and into the corner. I am telling you because I will save it anyway.'),
      say("I drop kicked one on Tuesday. If you see it, it's mine."),
      say('A goal line is seven steps. I have never once got seven and a half.'),
      say("They'll say you put it wide. Say you were measuring."),
      say('Keep your head down and your eye on it. That will do for football as well.'),
      say('We lost a ball over the cliff every week, one year. There is a seal out there that could play county.'),
      say("I painted the posts myself. That's why they're only white as far as I could reach."),
    ],
    after: [
      say('Packie says he will do full back, if nobody makes him run.', 'I said he can lie down in front of the goal. He is thinking about it.'),
      say('My father sent over a ball. No note. He wrote on the ball.', 'It says: keep your kick-outs long.'),
    ],
    when: {
      storm: say('Perfect. Kick it out to sea and it will come back and score.'),
      night: say("I can't see the ball. Neither can you. Next goal wins."),
      colours: say("Oh, you're one of them.", "No, no. You're very welcome. Somebody has to be."),
    },
  },
  {
    id: 'colm', name: 'Colm Devane', called: 'Colm', age: 52,
    who: "The postman, thirty years. He lives on the island, rows over for the post, and brings it back to seven doors. He traced the player here and hasn't said so.",
    usually: 'Walks the path between the slip and the pub with a satchel, reading the names off walls.',
    wears: 'A post office jacket, a satchel across him, bicycle clips and no bicycle.',
    haunt: 'path', home: false, comes: 0,
    first: say('Would you be the householder?', "Don't worry. It's only that I never get to say it to anybody new."),
    says: [
      say('The bicycle lives on the mainland. I keep the clips on, so that one of us is ready.'),
      say('I have a catalogue here for a man who has been dead since before I was born. He can still have the free torch.'),
      say("I've been chased by better dogs than that. Hello. Hello, you. Ah, you're lovely."),
      say('They write home from Glasgow, mostly. They write to ask is it raining. I could save them the stamp.'),
      say("I know everybody's business and I never read a word. It's all in how they stand at the door."),
      say("There are no numbers on the houses. There's seven of them. If I get it wrong, I get tea in the wrong one."),
      say('I post a card to myself now and again. It keeps the numbers up.'),
      say('I row the letters over, and I row the answers back. It would be quicker to row the people.'),
    ],
    after: [
      say("Eight letters for Inishfan this morning. I carried them over the way you'd carry eggs."),
      say('Somebody sent the island a card. No name on it. It says: about time.'),
    ],
    when: {
      storm: say('Neither snow nor rain, they say. They never said anything about this.'),
      night: say('Is that the time? I have a letter here marked urgent. I will have to have a pint first.'),
    },
  },
  {
    id: 'ingrid', name: 'Ingrid Holm', called: 'Ingrid', age: 48,
    who: "A Norwegian who came for a fortnight to count birds, and that was six years ago. Matthias Holm, who kept a light here and never wrote home, was her great-grandfather's brother. Very dry.",
    usually: 'On the cliff with binoculars and a notebook, writing down one bird at a time.',
    wears: 'A yellow jacket, a wool hat, sensible trousers with nine pockets.',
    haunt: 'cliff', home: false, comes: 0,
    first: say('Please stand still. You are in front of four hundred puffins.', 'Thank you. Now it is three hundred and ninety-nine.'),
    says: [
      say('In my family we say he went to sea and forgot how to write.', 'Now I have seen the view. I would also have forgotten.'),
      say('That gull is not on my list. He has followed me all day to ask why.'),
      say('People here say it is not a bad day. It took me a year to learn that this means good.'),
      say('I count them, and then they move, and then I count them. It is a very steady job.'),
      say('I came for two weeks. I missed the boat. I have now missed it for six years.'),
      say('I am smiling. This is it.'),
      say('Delia asked did I want tea. I said no, thank you. I did not understand that it was not a question.'),
      say('A puffin is a serious bird. It is only the face that is against him.'),
    ],
    after: [
      say('The county asked me how many live here. I said eight, and one dog, and one probable.', 'You are the probable. I may upgrade you.'),
      say('I wrote home. I said I am staying a little longer. My sister wrote back: we know.'),
    ],
    when: {
      storm: say('This is not a storm. This is Tuesday, where I am from.'),
      night: say('Now I count the owls. One.', 'It is a short night.'),
    },
  },
  {
    id: 'delia', name: 'Delia Quill', called: 'Delia', age: 77,
    who: 'No relation to anybody, as she will tell you. She ran a tea room on the mainland for forty years, retired to the island, and could not stand it. Now she feeds everybody at the pub.',
    usually: 'In the yard of the pub with a teapot: wiping a table, looking at the sky, putting out one more cup than there are people.',
    wears: 'An apron over a good dress, sleeves pushed up, glasses on a chain.',
    haunt: 'yard', home: true, comes: 0,
    first: say("Sit down, you're wasting away.", "I don't know who you are, love. That's got nothing to do with it."),
    says: [
      say("Will you have tea? You will. That wasn't a question, it's only how you say it."),
      say("I'm retired. This is what it looks like when I'm retired."),
      say('Go on. Go on. You will. Go on.'),
      say("There's a scone there with nobody's name on it. I would hate to see it left on its own."),
      say("I asked the kettle to hurry and it's thinking about it."),
      say("I'm no relation to anybody here. It's a great help. I can say what I like about all of them."),
      say('The flour comes on the boat, and the boat comes when it likes. I have made a cake out of a good intention before now.'),
      say('I always put out one cup too many. You would be surprised how often it is right.'),
      say("Mine is the red door. There's a loom at the back of it, so mind your shins."),
    ],
    after: [
      say('The county man wrote to me. He wants to know what was in the buns.', 'I wrote back: come and ask.'),
      say('I put out one cup too many again this morning.', "I didn't have to put it back."),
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
    'Nollaig shona to you. Happy Christmas. You say that one the same the whole country over, for once.',
    "You put a candle in the window at Christmas, so nobody's left out in the dark. I put mine on the sea side.",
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
    "I made a cake for eight and now there's nine of us. So I cut it crooked, and everybody thinks they won.",
    "Sit in to the fire. Nobody does anything at Christmas. I've been doing nothing since six this morning and I'm worn out.",
  ),
};
