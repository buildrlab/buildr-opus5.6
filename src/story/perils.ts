/*
 * The nights and the bad hours of the week: a lantern on Monday, the fog on Tuesday, the tide race on Wednesday, and the seats in the boat on
 * Saturday. The steps that lead in and out of them are in saga.ts. src/saga stages them, and says these in the order they are written.
 *
 * What each is for:
 *   roof    Somebody is up on Una's roof in the dark. It is Manus Friel. He has kept that house dry for sixty years, and he lit the lamp she saw
 *           from Maghera. She works it out at his gate, a minute before she finds him, so nobody says his name here, or sees more than a shape and a light. The only
 *           clue is how neatly he does things: the knot on her thatch is the knot on his gate, and she sees that on Thursday. Tadhg sees her go after him, and on Thursday that is held against her.
 *   fog     She meets Condy Boyce with his hand on an old man at the edge of a cliff, and cannot tell whether he was pushing or pulling. He
 *           leaves four blue fingers on Packie's shoulder. She will see the same four on Thursday.
 *   adrift  Manus Friel rows out by himself to save her, five hours before he is killed. When Una was taken away he was told to stay in his bed.
 *           He gives her his whistle to mind. It is in her pocket when she finds him, and Packie starts the match with it.
 *   strand  Friday, before light. Somebody has got to the mark of the keel before her, and is rubbing it out with his boot. It is Condy Boyce, and
 *           she must not know that yet: no face, no name, and his hands are in his pockets. He says 'miss', as he does on the pier an hour later.
 *   crew    Everybody's place in the boat, who is in it, and why the empty ones are empty.
 *
 * Nobody can be lost in any of them. Doing badly is only more frightening.
 */
import type { Mood, StoryLine } from '../core/types';

const line = (text: string, who?: string): StoryLine => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10, ...(who ? { who } : {}) });
/** What is on their face from here on, until they think of something else. */
const felt = (mood: Mood, l: string | StoryLine): StoryLine => ({ ...(typeof l === 'string' ? line(l) : l), mood });
const you = (text: string) => line(text, 'You');
const sorcha = (text: string) => line(text, 'Sorcha');
const manus = (text: string) => line(text, 'Manus');
const packie = (text: string) => line(text, 'Packie');
const condy = (text: string) => line(text, 'The man in the coat');
/** Shouted over the water, and gone again. */
const shout = (text: string, who: string): StoryLine => ({ ...line(text, who), hold: 1.6 });

/** A thing she has to do, and what is said while she does it. */
export interface Ordeal {
  goal: string;
  how: string;
  start: StoryLine[];
  /** Each time it goes against her, one lot at a time, in order. After the last of them it is made to come right. */
  slips: StoryLine[][];
  done: StoryLine[];
}

/** Wednesday, as the light goes. Sorcha's new boat, and the biggest tide of the month. */
export const adrift: {
  /** Out past the point, on flat water. */
  out: StoryLine[];
  /** The tide turns, and an oar breaks on the last of these. */
  turn: StoryLine[];
  hold: Ordeal & { /** As a big one comes, in any order. */ calls: StoryLine[] };
  bail: Ordeal;
  /** A light, and one long blast of a referee's whistle after the third of these. */
  light: StoryLine[];
  rope: Ordeal;
  /** Under tow. He hands her the whistle on the last of these. */
  tow: StoryLine[];
  /** The slip. */
  home: StoryLine[];
} = {
  out: [
    you('Sorcha built this boat, and she had never sat in her.'), you('We went out past the point, to see the island from the sea.'),
    sorcha('Look at it. You would nearly think it was a place.'),
    sorcha("That's far enough. It's the biggest tide of the month, and it turns about now."), felt('worried', sorcha("I'd like to be in before it does.")),
  ],
  turn: [
    you('The water went smooth. Then all of it started to go the one way, and it was not our way.'),
    sorcha("That's it turning. Pull. Pull, now."),
    sorcha("That's my oar. That's half of my oar."),
    sorcha("I made the boat. I didn't make the oars. I want that known."),
  ],
  hold: {
    goal: 'Turn the boat to face each wave',
    how: 'Turn her to meet each wave, and pull as it lifts her.',
    start: [sorcha("She'll go over anything as long as she's looking at it. Don't let her look away.")],
    calls: [shout("Here's one. Into it!", 'Sorcha'), shout('Another! Pull!', 'Sorcha'), shout('Up she goes!', 'Sorcha'), shout('Hold her there!', 'Sorcha')],
    slips: [
      [sorcha('Round! Bring her round!')],
      [you('I saw the whole of that wave. I was looking up at it.')],
      [felt('afraid', sorcha("Tadhg is up at Delia's. He has no coat with him.")), sorcha("I don't know why I'm thinking about his coat.")],
      [sorcha("Give me your hand a minute. Right. That's all I wanted. Round with her!")],
    ],
    done: [felt('warm', sorcha('You have her. You have her! Oh, look at my feet. We have half the sea in here.'))],
  },
  bail: {
    goal: 'Throw the water out of the boat',
    how: 'Scoop it up and throw it over the side. Get ahead of what is coming in.',
    start: [sorcha("There's a tin. Throw it with the wind, or you'll only be handing it to me.")],
    slips: [
      [sorcha("It's coming in as fast as it's going out. Go on. Go on!")],
      [you('It was dark by then. I could hear the waves, and I could not see them.')],
      [sorcha("I never lost a boat. I never had one long enough to lose.")],
    ],
    done: [sorcha('Stop. Stop a minute. What is that?')],
  },
  light: [
    you('A light, low down. Then it was gone. Then it was there.'),
    sorcha("There's nobody out. There's nobody would be out in this."),
    you('Then somebody blew a whistle, the way you would to stop a match.'),
    sorcha("That's Manus Friel. He's sixty-eight, and he has one good shoulder. He's by himself."),
  ],
  rope: {
    goal: 'Catch his rope',
    how: 'Wait until it is in the air. Then put out your hands.',
    start: [shout('Catch that.', 'Manus')],
    slips: [
      [shout('Again.', 'Manus')],
      [sorcha("He's hauling it back in with the one arm."), shout('Again.', 'Manus')],
      [sorcha('I have it! I have the end of it. Take a hold of me!')],
    ],
    done: [you('He tied us on, and he turned round, and he rowed the three of us home.')],
  },
  tow: [
    sorcha('What had you out in that, Manus?'),
    felt('shut', manus('I was passing.')),
    you('He said nothing else until we were in under the hill.'),
    felt('grieving', manus('The night Una was rowed out past here, I was told to stay in my bed. I was eight. I stayed in it.')),
    manus('Take this. Blow it, the next time. It was never once wrong in twenty-two years.'), felt('warm', manus("I'll want it back on Friday, for the match.")),
  ],
  home: [
    you('There was a lantern on the slip, on a stone, and nobody with it.'),
    you('Nóra was there with the net on her knee. She looked at the boats, and she counted us.'),
    line('Three.', 'Nóra'),
    you('And she got up, and she went home.'),
  ],
};

/** Monday night. The words for the walk after the lantern are with its step, in saga.ts. */
export const roof: {
  /** In the dark, before there is a picture. */
  start: StoryLine[];
  /** The house from outside, with a light on the thatch. */
  step: StoryLine[];
  /** At the door, as it goes off up the road. */
  light: StoryLine[];
  /** She makes up her mind. */
  away: StoryLine[];
  /** Tuesday, first thing, looking up at it. */
  morning: StoryLine[];
} = {
  start: [
    you('I woke up. I did not know why.'),
    felt('worried', you('Bosun knew. He was looking at the ceiling.')),
  ],
  step: [
    you('Somebody was on my roof, and being very careful about it.'),
    you('I could hear a rope being pulled tight. Then a cough, and then somebody being annoyed that he had coughed.'),
  ],
  light: [
    you('Then a ladder came down, and a lantern went off up the road.'),
  ],
  away: [
    you('The right thing to do was to lock the door. It does not lock. It only sticks.'),
    felt('calm', you('Not a sound, Bosun. I mean it.')),
  ],
  morning: [
    you('There was a new rope over my thatch in the morning, and the straw was combed.'),
    you('It was tied with a very small, tidy knot. It looked like the full stop at the end of something.'),
    you('It rained before breakfast. Not one drop came in.'),
  ],
};

/** Tuesday. The sheep are down, and the fog comes down after them. */
export const fog: {
  /** At the pen, as it closes in. */
  start: StoryLine[];
  /** Up the hill, by his whistle. It is played from where he is. */
  find: { goal: string; how: string; /** What she calls out, when she calls. */ calls: StoryLine[]; /** Along the way, as she gets nearer. */ way: StoryLine[][]; /** Too near the edge. Bosun has her by the coat every time. */ edge: StoryLine[][] };
  /** Two people in the fog, one standing over the other. */
  found: StoryLine[];
  /** Down again. */
  home: StoryLine[];
} = {
  start: [
    you('The sheep were in, and I turned round to tell Packie, and there was no hill.'),
    you('There was no Packie either. He had gone back up for something.'),
  ],
  find: {
    goal: "Follow Packie's whistle through the fog",
    how: 'Stand still, and listen for which side it is on. If Bosun sits down, do not take another step.',
    calls: [shout('Packie!', 'You'), shout('Packie! Where are you?', 'You'), shout('Whistle again!', 'You')],
    way: [
      [you('That is him. Two notes. He says the sheep sit down when they hear it.')],
      [you('I can hear the sea. It is a long way down, and it is quite near.')],
      [you('There is somebody talking. That is not Packie.')],
    ],
    edge: [
      [you('Bosun had me by the coat. There was grass, and then there was no grass.')],
      [you('He did it again. I heard the stone go. I did not hear it land.')],
      [you('All right. All right, Bosun. You go first.')],
    ],
  },
  found: [
    condy("Easy, now, old fellow. It would be a terrible thing if you slipped."),
    you('Packie!'),
    felt('lying', condy('Ah. Good. You can give me a hand. He was going over, and I got him by the coat.')),
    packie('I was sitting down.'),
    felt('lying', condy("He's confused. You'd want somebody to mind him, in a place like this.")), condy("You'd want him in a nice house, in a row."),
    felt('angry', packie("I have been sitting on that rock since before you were born. Let go of my coat.")),
    you('He let go of it. He took a moment to do it.'),
  ],
  home: [
    you("There were four blue marks on the shoulder of Packie's coat, going down the hill."), felt('worried', you('He rubbed at them the whole way.')),
    packie("I only went up to see was she there. Don't mind me. Come on and count."),
  ],
};

export interface Seat {
  who: 'sorcha' | 'grainne' | 'sergeant' | 'manus';
  /** Whoever is in it, getting in. */
  taken?: StoryLine[];
  /** Why nobody is. Said by whoever is nearest. */
  empty?: StoryLine[];
  /** It is empty if the week has this mark. With no `unless` it is always the one or always the other. */
  unless?: string;
}

/** Saturday, at the slip, with the lamp lit. Four oars and hers. Read them in this order. */
/** Friday, before it is light. She has given the guards the slip, and she is not the first on the strand. */
export const strand: {
  /** From the top of the grass, lying down. */
  start: StoryLine[];
  /** He stops, and listens. */
  stop: StoryLine[];
  /** He talks to the dark. He has no name yet, over his words or anywhere else. */
  call: StoryLine[];
  stay: { goal: string; how: string };
  /** He walks up into the grass, to within a few feet of her. */
  near: StoryLine[];
  /** If she moves. He comes on a bit, and says this. */
  moved: StoryLine[];
  /** Torches at the far end, and he is gone. */
  away: StoryLine[];
} = {
  start: [
    you('There was somebody there before me.'),
    felt('worried', you('No cap, and no torch. He was going backwards up the strand, dragging one boot.')),
    you('He was rubbing it out.'),
  ],
  stop: [
    you('Then Bosun growled. I did not know that he could.'),
  ],
  call: [
    line('Is that you, miss?', 'Somebody'),
    line("You'd be perished. Come down out of that, and I'll see you home.", 'Somebody'),
  ],
  stay: { goal: 'Stay down, and stay still', how: 'He has no light. If you do not move, he cannot see you.' },
  near: [
    felt('afraid', you('I could hear him breathing. I stopped doing it myself.')),
  ],
  moved: [
    line('Ah, there you are.', 'Somebody'),
  ],
  away: [
    you('Then there were torches at the far end, and he walked off.'), you('He did not run. He walked, like a man on his way home.'),
    felt('calm', you('He had left me the half of it.')),
  ],
};

export const crew: {
  start: StoryLine[];
  seats: Seat[];
  /** The two who are not let come. */
  ashore: StoryLine[];
  /** As they pull away. The first is for a full boat, but for the one seat. The second is for two empty or three. */
  away: { full: StoryLine[]; short: StoryLine[] };
  /** The first time each of the three is pulled in. Packie takes the seat that was empty. */
  aboard: { packie: StoryLine[] };
  /** Coming in, with the lamp ahead of them. */
  home: StoryLine[];
} = {
  start: [
    you('I went down to the slip to take a boat out by myself, and there was somebody in it already.'),
  ],
  seats: [
    {
      who: 'sorcha', taken: [
        sorcha("I've new oars in her. I made them myself, this time."),
        sorcha("You held her nose to it on Wednesday. You can do it again. Sit in."),
      ],
    },
    {
      who: 'grainne', unless: 'match:poor',
      taken: [line("I've two good hands, and I have nothing to do with them till next year. Move over.", 'Gráinne')],
      empty: [
        felt('worried', line("I stopped one with my wrist yesterday. I can't close my hand. Look. I can't close it.", 'Gráinne')),
        line("I'd be no use to you. I'll stand out at the end with a torch, where you'll see me.", 'Gráinne'),
      ],
    },
    {
      who: 'sergeant', unless: 'crooked',
      taken: [
        line('I came over to give you back your statement. I wrote "correct" at the bottom of it.', 'The sergeant'),
        line("I've forty miles of coast, and a bad back. Which side do I pull?", 'The sergeant'),
      ],
      empty: [
        sorcha("The sergeant would have come. He's over in the barracks, with your statement."),
        sorcha("He has a great deal of rubbing out to do."),
      ],
    },
    {
      who: 'manus', empty: [
        you('Whose is that one?'),
        sorcha("That's Manus's. Nobody sat in it. Nobody was told not to."),
      ],
    },
  ],
  ashore: [
    line("I'm the fastest. I should be let go.", 'Tadhg'),
    sorcha("You're the fastest, so you're to run up and tell Delia to boil everything."),
    line("I'll be here.", 'Nóra'),
    you('I know you will.'),
  ],
  away: {
    full: [sorcha("One seat empty. He'd say that was plenty.")],
    short: [sorcha("We're light. He was lighter. He came out for us with nobody.")],
  },
  aboard: {
    packie: [
      sorcha("Packie. That's Manus's seat."),
      felt('grieving', packie('I know whose it is.')),
      packie('Give me the oar.'),
    ],
  },
  home: [
    you('She was out at the end of the pier, under the lamp. I could see her lips moving.'),
    you('She was counting.'),
  ],
};
