/*
 * The road there, and then the week. Eight people in seven houses on an island off Donegal in 1980, and an eighth house that is hers. On Sunday the
 * county asks each door whether it would go or stay.
 *
 * Under it is one older thing, told a piece at a time. Sixty years ago Nóra's grandfather, Dan Coyle, rowed a sick child called
 * Una out into a gale. In the spring there were boards on the strand and never a word. Una lived. She was the visitor's gran. Dan
 * had turned round to come back and tell them. Nóra has sat at the slip ever since, and says it is to mend a net.
 *
 * The first day is on the mainland, in places anybody can go and stand in: Slieve League, Glengesh and Maghera. What is said of them is
 * marked as told where it is only told. Accounts of the caves do not agree on who came, or when, or how many were killed.
 *
 * In the middle of the week a man called Manus Friel is murdered, and she is taken for it. That is in case.ts, and slots in between Wednesday
 * and the match. What gives the killer away is planted here first: on Tuesday, by the pen, and on Wednesday, at the slip.
 *
 * A line with no `who` belongs to whoever is being spoken to, or to her where she is alone. src/saga plays all this.
 */
import type { Exhibit, Mood, StoryLine, Tale } from '../core/types';
import type { Chapter, If, Reply } from '../saga/types';
import { field, run } from './case';

export { adrift, crew, fog, roof, strand } from './perils';

const line = (text: string, who?: string): StoryLine => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10, ...(who ? { who } : {}) });
/** What is on their face from here on, until they think of something else. */
const felt = (mood: Mood, l: string | StoryLine): StoryLine => ({ ...(typeof l === 'string' ? line(l) : l), mood });
/** Part of the old story, told over a picture in the smoke. */
const told = (tale: Tale, l: string | StoryLine): StoryLine => ({ ...(typeof l === 'string' ? line(l) : l), tale });
/** Said about something the picture goes to. */
const seen = (view: NonNullable<StoryLine['view']>, l: StoryLine): StoryLine => ({ ...l, view });
/** Said with something held up to look at. */
const shown = (show: Exhibit, l: string | StoryLine): StoryLine => { const it = typeof l === 'string' ? line(l) : l; return { ...it, show, hold: (it.hold ?? 3) + 1.2 }; };
/** Said while something is to be heard, out of sight. */
const heard = (hear: NonNullable<StoryLine['hear']>, l: StoryLine): StoryLine => ({ ...l, hear });
const UPSIDE = (): StoryLine => seen('name', line("There. It's only upside down till she's turned over."));
const say = (...texts: (string | StoryLine)[]) => texts.map((t) => (typeof t === 'string' ? line(t) : t));
const you = (text: string) => line(text, 'You');
const reply = (words: string, mark: string, ...then: (string | StoryLine)[]): Reply => ({ say: words, mark, then: say(...then) });
const when = (marks: Record<string, StoryLine[]>, otherwise: StoryLine[]): If => ({ marks, else: otherwise });

/** Colm, on the night of the gale. He sent the card on the first day, and pretended he had not. */
const colmLetter = (...found: (string | StoryLine)[]): StoryLine[] => [
  line('I saw the lamp. I said to Packie, that lamp is never lit. He said, well, it is now, so row at it.'),
  shown('unsent', felt('worried', line("I have something for you. I had it under my shirt. It's the only thing on me that is dry."))),
  shown('unsent', line('My aunt was a nurse, over at the cottage hospital. She died in the spring, and I found this in a drawer.')),
  shown('unsent', line("It's to Dan Coyle's people. She never posted it.")), felt('worried', line("On Wednesday, at midnight, I walked the pier with it, and got as far as Nóra's gate. And I went home.")),
  felt('grieving', line('She told me the name of the child, near the end. Una.')),
  ...say(...found),
  you("It isn't for me."),
  line("No. But I think it was you that was to bring it."),
];

/** Sorcha, when his bed is found empty, and what is on her mind because of what was said to him that evening. */
const lost = (said: Record<string, StoryLine[]>, rest: StoryLine[]): If => {
  const first = [
    felt('afraid', line('Is he with you? Tell me he is with you.')),
    you('Who?'),
    felt('afraid', line('Tadhg. His bed is empty. The window is open, and his coat is on the back of the door.')),
  ];
  return when(Object.fromEntries(Object.entries(said).map(([mark, lines]) => [mark, [...first, ...lines, ...rest]])), [...first, ...rest]);
};

/** Packie, on the big night, with an empty chair at his elbow. */
const chair = [
  seen('seat', line("Don't sit there. That's Manus's.")),
  you('Are you talking to him now?'),
  felt('grieving', line("I am not. I'm only letting him listen.")),
];

/** Monday's supper is for three. It is Manus's, and Delia sets it out for him again on Friday. */
const plate: (string | StoryLine)[] = [
  felt('calm', "Leave some of it over. There's a plate goes up the hill every night, and it comes back washed."),
  felt('shut', 'We never say whose it is.'),
];

/** Nóra, on Monday evening, once the supper is settled. */
const lampSeen: StoryLine[] = [
  you('Somebody had a lamp in my window last night.'),
  felt('lying', line('Had they? It would be for the damp.')),
  seen('homes', line("Look along at the chimneys. Count what's coming out of them.")),
  you('One. Yours.'),
  felt('worried', line("Nobody cuts turf for a house they're leaving. No turf, no fire. That's how a place goes.")),
  line("If you see a man shouting at sheep tomorrow, that's Packie. They don't mind him."),
  line("I left turf in at Una's. Go and light it."),
  felt('warm', line("Mind the cabbages. I plant that garden every spring. Somebody might have come.")),
  felt('shut', line('My grandfather Dan carried her out of that door to the boat. Ask me another day.')),
];

/** Nóra, on Sunday, with her form in her hand. */
const waiting: StoryLine[] = [
  line('I was never staying, you know. I was waiting. It looks the same from the road.'),
  felt('grieving', line("And Dan got her there. You read it to me yourself. I've nobody left to wait for.")),
  seen('over', line("There's a house over there with a bath. I'd be let sit down.")),
  line("Say nothing to them. Let them have their dance."),
];

export const chapters: Chapter[] = [
  {
    id: 'road', day: 'Dé Domhnaigh', title: 'The Road Home', irish: "An bealach 'na bhaile", who: 'colm', hour: 0.56,
    steps: [
      { do: 'scene', id: 'slieveleague' },
      { do: 'gather', at: 'cliffs-end', who: { colm: 'stand' } },
      {
        do: 'go', to: 'cliffs-end', goal: 'Follow the cliff path to its end', act: 'Take out the card',
        way: [
          say('Pilgrims came up this way in their bare feet. I have good boots on, and I am still complaining.'),
          say('The sea is so far down that you see the wave break, and then you hear it.'),
        ],
        lines: say('My gran Una was from an island. She would say that much, and then she would put on the kettle.', 'Last week I got this.'),
      },
      {
        do: 'read', title: 'A Postcard, Not Signed',
        body: "Una's house on Inishfan is still standing.\n\nThe door sticks. Lift it, and it will let you in.\n\nIf you were ever going to come, it would want to be this week.",
      },
      {
        do: 'talk', to: 'colm', goal: 'Talk to the man with the bicycle', act: 'Talk to him',
        lines: [
          line("You might take one step back. It's near two thousand feet, and the first bit is the worst.", 'A man with a bicycle'),
          you('Is that a bicycle?'),
          line("It's the post office's. I brought it up for the view. It has a hard week.", 'A man with a bicycle'),
          you("I'm looking for Inishfan. My gran left me a house on it."),
          seen('isle', line('There. The small one, with smoke from the one chimney.', 'A man with a bicycle')),
          line("Eight people live on it. Next Sunday the county comes to ask at every door: would you go, or would you stay?", 'A man with a bicycle'),
          line('If they say go, that is the end of it. They shut it, like a shop.', 'A man with a bicycle'),
          you('Will they go?'),
          felt('worried', line("Nobody has given them a reason not to. You'd have a week.", 'A man with a bicycle')),
        ],
        replies: [
          reply('Somebody sent me this card.', 'road-card', line("Show me. That's a lovely clear hand. You'd nearly say he did it for a living.", 'A man with a bicycle'), felt('lying', line("No. No idea. I'd tell you if I knew.", 'A man with a bicycle'))),
          reply('Her name was Una.', 'road-gran', felt('grieving', line('Was it? Was it, now.', 'A man with a bicycle')), line("Don't mind me. It's the wind. It gets in your eyes up here.", 'A man with a bicycle')),
          reply('How do I get there?', 'road-how', line("There's a hill, and then a strand, and then a bit of sea.", 'A man with a bicycle'), line('People have done it in worse shoes.', 'A man with a bicycle')),
        ],
        last: say('Colm is the name. You could bring the bicycle down to Maghera strand for me, where the boat is. I have a bad foot.', "It's downhill. That's what is wrong with it."),
      },
      { do: 'scene', id: 'glengesh' },
      {
        do: 'go', to: 'glen-top', goal: 'Bring the bicycle to the top of Glengesh Pass', act: 'Look down the pass',
        way: [say('The bicycle has two brakes. One of them is a rumour.')],
        lines: say('Glengesh. People will tell you it means the glen of the swans. I did not see one swan.'),
      },
      {
        do: 'play', id: 'bike', goal: 'Ride the bicycle down Glengesh Pass', how: 'Lean into the bends, and brake before them. The sheep have right of way.',
        good: say('I did not touch one sheep.', 'Bosun got to the bottom ahead of me. He is not even breathing.'),
        poor: say('I stopped twice to look at the view. Both times I was in a ditch.', 'It was a very good view.'),
      },
      { do: 'scene', id: 'maghera' },
      { do: 'gather', at: 'strand', who: { colm: 'stand' } },
      {
        do: 'talk', to: 'colm', goal: 'Talk to Colm on the beach',
        lines: [
          you('How are you here first?'),
          line('The priest gave me a lift. We passed you at the second bend. He blessed you.'),
          line("The tide's out, so you can get at the caves. When it comes in, it doesn't knock."),
          seen('cave', line('The story goes that a whole village hid in there once. A hundred, some say, and some say five hundred.')),
          seen('lit', felt('grieving', line('But they all agree on this. Somebody lit a light, and the men who were after them saw it.'))),
          you('And then?'),
          seen('dark', felt('grieving', line('And then there was one man left, up on a ledge, to tell it.'))),
          line("Mind yourself over there. If the door of that house sticks, lift it, and it will let you in."),
        ],
        // The very words that are on the card. He has given himself away, and he owns up on Saturday.
        replies: [
          reply("That's what it says on my card.", 'colm-caught', felt('lying', 'Is it? Well. It must be a famous door.')),
          reply('How do you know that?', 'colm-asked', felt('lying', "I'm the postman. I know what every door on the island does.")),
          reply("I'll remember that.", 'colm-missed', felt('lying', "Do. Don't remember who said it.")),
        ],
        last: say("There's a story about a dog as well. He went in at the back of that cave and came out in Glencolmcille.", seen('dog', line("I'd keep yours beside you. That's a long way to go and collect him."))),
      },
      {
        do: 'go', to: 'cave', goal: 'Look into the cave', act: 'Stand and listen',
        lines: [
          seen('inside', line('You can hear the sea thinking about it.')),
          seen('inside', line('Bosun said something to it.')),
          seen('inside', line('And something said it back.')),
          seen('inside', line('I had a match in my pocket. I left it there.')),
        ],
      },
      {
        do: 'go', to: 'boat', goal: 'Go down to the boat', near: 130, act: 'Look across',
        lines: [
          line("That boat is for you. Go over in the morning, and keep the smoke in front of you.", 'Colm'),
          line("I was never here. You have till next Sunday.", 'Colm'),
          you('It got dark, and I could not see the island at all.'),
          felt('warm', you('Then somebody out there put a lamp in a window.')),
        ],
      },
    ],
  },
  {
    id: 'home', day: 'Dé Luain', title: 'Home', irish: "'Na bhaile", who: 'nora', hour: 0.5, leaves: 'smoke',
    steps: [
      { do: 'scene', id: 'boat' },
      {
        do: 'talk', to: 'nora', goal: 'Say hello to the woman with the net', act: 'Say hello',
        lines: [
          seen('dog', line('That dog is looking at me as if I owe him money.', 'The woman at the slip')),
          you("That's Bosun. He comes to a whistle. Four notes. My gran taught me it."),
          felt('shut', line('Whistle it again.', 'The woman at the slip')),
          you('She was Una. She was born here. She never said much about it.'),
          line("She wouldn't. She was nine.", 'The woman at the slip'),
          felt('grieving', line('So she got there.', 'The woman at the slip')),
          you('Got where?'),
          felt('shut', line('Never mind me. And what has you here, after sixty years?', 'The woman at the slip')),
        ],
        replies: [
          reply('I want to see where she came from.', 'came-to-see', line("Look quick, so. It's thinking of closing.", 'The woman at the slip')),
          reply('The county sent me a form to sign.', 'came-to-sign', line('They sent us all one. I lit the stove with mine.', 'The woman at the slip'), line('It burned very well. I will say that for the county.', 'The woman at the slip')),
          reply("I don't know yet.", 'came-unsure', line("That's the first sensible thing anybody has said on this slip all year.", 'The woman at the slip')),
        ],
        last: say(
          "I'm Nóra. I'm mending a net. I'm always mending a net.",
          "There's eight of us, in seven houses. The eighth house is yours. This came for it on Friday.",
          "There's Manus Friel, on the far side of the hill. That would make nine. He says he is not with us.",
        ),
      },
      {
        do: 'read', title: 'To the Householder',
        body: 'An officer will call to the island of Inishfan on Sunday for your answer.\n\nAny household that would leave is offered a new house on the mainland. It has a bath.\n\nIf the whole island stays, the boat, the nurse and the teacher stay with it. If any house goes, they go too.\n\nTick one box only.\n\n[  ]  We would go.\n[  ]  We would stay.\n\nReason, if any: ..............................',
      },
      {
        do: 'play', id: 'fish', goal: 'Catch a fish for supper', near: 170, how: 'I have potatoes. All they want is a fish beside them.', from: 'nora',
        // What she makes of it waits until they are face to face.
        good: [],
        poor: [],
      },
      {
        do: 'talk', to: 'nora', goal: 'Go back and talk to Nóra', near: 110,
        lines: when({
          'fish:good': [...say("That's a supper. You've done that before.", "You haven't? Don't tell anybody.", ...plate), ...lampSeen],
        }, [...say("Never mind. There's always an egg.", "The hens don't care how you got on.", ...plate), ...lampSeen]),
      },
      { do: 'go', to: 'bench', near: 120, goal: 'Go to the bench and look back', act: 'Look back', lines: say(seen('homes', felt('warm', line('Two chimneys now.'))), heard('engine', seen('homes', line("It doesn't look like much. It looks like twice as much."))), seen('homes', felt('worried', line("There's an engine out there, close in. It misses a beat. I can't see a boat.")))) },
      { do: 'scene', id: 'roof' },
      {
        do: 'follow', to: 'farfield', goal: 'Follow the man with the lantern', how: 'Keep well back. When he stops, stand still or get down.',
        lines: say(
          'He goes up the hill like somebody who has done it before in the dark.',
          'He has the ladder on one shoulder. He never changes it over. The other one must be bad.',
          'He shut that gate after him. What sort of a burglar shuts the gate?',
          'He took nothing. I have a bag, and a dog, and a loaf, and they are all still there.',
          'There is a wall ahead, and a field behind it. It is a long way to come to cough on a roof.',
        ),
        looks: [
          say('He has stopped. He is looking straight at me. I am a rock.'),
          say('He is listening. Bosun, if you have to scratch, scratch quietly.'),
          say('He held up the light. I never saw his face. I saw a very good hat.'),
          say('He said good night. He said it to the hill, in case.'),
          say('He is only getting his breath. He is not young.'),
          say('Now the two of us are standing still. He is better at it.'),
          say('He is counting to ten. I would say he got to seven.'),
          say('He is looking back down at my house. He is a long time looking at it.'),
        ],
        near: say(
          'Too close. He has his hand round the light.',
          'I can hear him breathing. He can hear me not breathing.',
          'He is waiting for me to be a sheep. All right. I can be a sheep.',
        ),
        lost: say(
          'He got to the wall, and the light went out.',
          'I stood there till I was cold. There was the wall, and a bird sawing away in the long grass, and nobody.',
          'I went home. I pushed the dresser against the door. Then I felt bad about it, and I pushed it back.',
        ),
      },
    ],
  },
  {
    id: 'flock', day: 'Dé Máirt', title: 'The Flock', irish: 'Na caoirigh', who: 'packie', hour: 0.36, leaves: 'flock',
    steps: [
      { do: 'scene', id: 'morning' },
      {
        do: 'talk', to: 'packie', goal: 'Ask Packie why he lit his fire', near: 230,
        lines: [
          you('You lit your fire.'),
          line("I saw smoke at Una's. I couldn't be the only cold man on the island."),
          you('Somebody was up on my roof last night.'),
          felt('shut', line('There was not.')),
          felt('worried', line('Is it dry?')),
          shown('row', "That's the house the county has for me. Number fourteen."),
          felt('worried', line("There's a man coming to price the sheep, and they won't come down for me. They know why I'm asking.")),
          seen('dog', line('Would the dog do it? They might think it was his idea.')),
        ],
      },
      {
        do: 'play', id: 'trial', goal: 'Bring the sheep down to the pen', how: 'Two gates, then the pen. Go slowly. They can smell a hurry.', from: 'packie',
        good: say("Would you look at that. They walked in like people going to Mass.", "Thirty years, and I never once got the last one in without language."),
        poor: say("Well. They had a good look at the pen, anyway.", "That's better than I do. When I whistle they sit down."),
      },
      { do: 'scene', id: 'fog' },
      {
        do: 'talk', to: 'packie', goal: 'Talk to Packie about his sheep',
        lines: [
          line("There should be forty-one. I tell everybody forty-one."),
          line('How many did you get?'),
        ],
        replies: [
          reply("Forty. You're one short.", 'packie-forty', felt('grieving', 'I know. She went over the cliff in the spring, after a bit of grass.'), "I've been saying forty-one since. I didn't like to be the one to tell her mother."),
          reply('Forty-one. All there.', 'packie-kind', felt('warm', "That's the nicest lie I was told this year."), 'She went over the cliff in the spring. I was hoping you mightn\u2019t notice.'),
          reply('I lost count.', 'packie-lost', "Good woman. I lose it every night. It's how I get to sleep.", felt('grieving', "There's forty. There used to be one more.")),
        ],
        last: say(
          "You can't bring forty sheep to number fourteen. I measured the bath.",
          felt('grieving', "Leave them on the near grass tonight. I'd like to hear them."),
          "That's Boyce the dealer at the pen, that had a hold of me. Tell him to go and price something else.",
          'Delia wants you after. The red door.',
        ),
      },
      { do: 'gather', at: 'pen', who: { condy: 'stand' } },
      {
        do: 'talk', to: 'condy', goal: 'Talk to the man in the good coat', act: 'Talk to him',
        lines: [
          line("Condy Boyce. I won't shake hands. I'd leave my mark on you."),
          shown('raddle', "That's raddle, for marking sheep. Packie's is red. Mine is blue, and it never comes off."),
          line('I shook hands with the bishop once. He was blue till Easter.'),
          you('Packie says he is not selling.'),
          seen('hill', line("They all sell. I have five shares in that hill already.")),
          felt('angry', line("Only Manus Friel won't talk to me. He has the far field. He laughed at me.")),
        ],
        replies: [
          reply('What do you want with a hill?', 'condy-hill', 'The day the last house shuts, it is all grass. No gates, no neighbours.', felt('shut', 'I would only have to shake hands with myself.')),
          reply('Are you staying the night?', 'condy-night', felt('lying', 'On this? With no hotel? No, no. I like my own side of the water when it gets dark.')),
          reply('What if they all stay?', 'condy-stay', 'Then I have bought a very expensive view.', "They won't, though. Look at the chimneys. Well. Look at them last week."),
        ],
        last: say(felt('lying', "I'm away home on the tide. I'm a great man for my bed.")),
      },
      { do: 'gather', at: 'loom', who: { delia: 'stand' } },
      {
        do: 'talk', to: 'delia', goal: 'Go to Delia at the red door', near: 90,
        lines: [
          line("Are they down? Good. Now I'll show you what they're for."),
          you('Dinner?'),
          line("God forgive you. Cloth. I have three winters of wool spun, and nobody to weave it."),
          line("The loom was my father's. It came over in nineteen pieces, and I put up eighteen."),
          felt('worried', line('A museum in Dublin is coming for it on Monday. They measured it for a glass case.')),
          line('I asked them would I be in the case as well.'),
        ],
        replies: [
          reply('Who taught you to weave?', 'delia-taught', 'Nobody. He went out to the hay, and I sat in.', "He came back and said the cloth had got better. I said it must be the weather."),
          reply('Would you let it go?', 'delia-after', felt('shut', "If nobody can work it, it's only firewood with a label."), "Go in and sit at it. Then neither of us has to answer."),
        ],
      },
      {
        do: 'play', id: 'loom', goal: "Weave cloth on Delia's loom", how: 'Pick your colours. Then throw, let it land, and beat it home.', from: 'delia',
        good: say("My father would have found something wrong with that. He'd have had to put on his glasses.", felt('warm', "I'll write to the museum tonight. I'll say it's in use."), "I'm keeping the cloth. I'll know what it's for when I need it.", "Packie won't leave the sheep, in case that man comes back. Would you fill a can at the well for him?"),
        poor: say('Well. Nobody could say a machine did it.', felt('warm', "It's cloth, though. I'll write to the museum tonight, and say it's in use."), "I'm keeping it. I'll know what it's for when I need it.", "Packie won't leave the sheep, in case that man comes back. Would you fill a can at the well for him?"),
      },
      { do: 'go', to: 'well', goal: 'Fill a can at the well for Packie', near: 110, act: 'Fill the can', lines: say(seen('ewe', line("There's a sheep on my doorstep. She looks as if she lives here.")), heard('engine-stops', line('Packie is up there minding them. He has not missed her yet.')), felt('worried', line('That engine again, in the dark. It got as far as the point, and then it stopped.'))) },
    ],
  },
  {
    id: 'boat', day: 'Dé Céadaoin', title: 'The Boat', irish: 'An curach', who: 'sorcha', hour: 0.4, leaves: 'boats',
    steps: [
      {
        do: 'talk', to: 'sorcha', goal: 'Go down to the woman building a boat',
        lines: when({
          'came-to-sign': [
            line("I'm Sorcha. Nóra says you came to sign the form. Mind the tar."),
            you('I came to read it first.'),
            felt('shut', line("I read mine. It's under that tin. I start in the fish factory in Killybegs on Monday.")),
            you("And who's the boat for?"),
            line("Nobody. I can't leave a thing half made. It's a sickness."),
            felt('worried', line('Tadhg saw you on Monday night, creeping up to the far field.')),
          ],
        }, [
          line("I'm Sorcha. Mind the tar."),
          you("Who's the boat for?"),
          felt('shut', line("Nobody. I start in the fish factory in Killybegs on Monday. My lad Tadhg needs shoes.")),
          you('So why finish her?'),
          line("I can't leave a thing half made. It's a sickness."),
          felt('worried', line('Tadhg saw you on Monday night, creeping up to the far field.')),
        ]),
        // Whatever she says here, the sergeant has it on Thursday.
        replies: [
          reply('I was following a man with a lantern.', 'told-lantern', felt('shut', 'Were you? Then I would say no more about it. Nobody here does.')),
          reply('I was walking the dog.', 'told-dog', "In the dark. On your hands and knees. He must be a very low dog."),
          reply('He must have dreamt it.', 'told-dream', "He must. He dreams with his boots on."),
        ],
        last: [shown('plan', 'She only needs the last of her canvas put on. Have you two hands?')],
      },
      { do: 'go', to: 'hull', goal: 'Hold the canvas for Sorcha', act: 'Take hold of the canvas', lines: say('Pull it till it sings. If it goes slack on us, she leaks.', 'You can see daylight through her until the last coat of tar.', 'Then you can put the sea on the other side of it.') },
      {
        do: 'talk', to: 'sorcha', goal: "Give Sorcha's boat a name",
        lines: [
          line("That's her. She weighs about the same as an argument."),
          line('You held the canvas, so you can name her. Before the tar dries.'),
        ],
        replies: [
          reply('Una.', 'boat-una', 'Una. That will be a great comfort to Nóra. Or it will not.', UPSIDE()),
          reply('Dan Coyle.', 'boat-dan', felt('grieving', "Dan Coyle. There hasn't been a boat of that name out of here in sixty years."), 'It was time somebody was let use it.', UPSIDE()),
          reply('Better Late.', 'boat-late', 'Better Late. I have a clock like that.', UPSIDE()),
        ],
        last: say(
          seen('over', line("There's two men coming out from the mainland to race us. They have boats out of a shop.")),
          line('And everybody belonging to them, to see them win.'),
        ),
      },
      {
        do: 'play', id: 'row', goal: 'Row a race against the mainland men', how: 'Pull when the oars come forward. Long and even beats quick and cross.', from: 'sorcha',
        good: say('Did you hear that? Two grown men, and not a word out of them.', "They're over there now looking for the engine."),
        poor: say("They'd have won that if they were rowing a wardrobe. They're twice the size of you.", 'But they looked back. They never had to look back before.'),
      },
      {
        do: 'talk', to: 'sorcha', goal: 'Ask Sorcha what the men wanted', near: 60,
        lines: [
          line('The big one asked would I build him one the same.'),
          you('What did you say?'),
          line('I said I had a job, gutting mackerel. He looked at the boat, and he looked at me.'),
          shown('order', 'And he wrote me this.'),
          felt('worried', line("One boat isn't a living.")),
        ],
        replies: [
          reply('What do you want to do?', 'sorcha-ask', felt('warm', "Nobody has asked me that since I was about Tadhg's age."), 'I said I wanted to be a horse.'),
          reply('Two boats might be.', 'sorcha-two', "And three would be a yard. I know. I can count.", "It's only that I never let myself count that far."),
          reply('The factory is steady.', 'sorcha-steady', "It is. And you can smell it in your sleep.", "I'm not saying you're wrong. I'm saying hold that hammer a minute."),
        ],
        last: say(
          felt('warm', 'Do you know I never sat in her myself? Come out as far as the point with me this evening, before the light goes.'),
        ),
      },
      { do: 'scene', id: 'adrift' },
      // Nóra has counted them and gone home, and Sorcha is drying her feet.
      { do: 'gather', at: 'landing', who: { manus: 'stand', nora: 'away', sorcha: 'away', colm: 'away' }, hour: 0.8, storm: 0.1 },
      {
        do: 'talk', to: 'manus', goal: 'Talk to Manus at the slip',
        lines: [
          you('Did you take your good coat out in that?'),
          felt('warm', line("I left it on the wall, in a bag. It's for funerals and finals, and I wasn't sure which I would want.")),
          line("I gave it a good brush for Friday. There isn't a mark on it."),
          line("You're Una's. You row like her. She never looked where she was going either."),
          felt('warm', line("I sat behind her at school. She let me copy. I've a very good hand, and it is all hers.")),
          you('Somebody left a lantern on the slip for us.'),
          shown('lantern', felt('shut', line("There's red on the handle, so it was Packie. We haven't spoken in nine years."))),
          line("We fell out over who would mend the wall between us, at the far field."), felt('worried', line('I had a visitor about that field last night. I told him no.')),
        ],
        replies: [
          reply('Thank you for coming out.', 'manus-thanks', "You'd have come out for me.", felt('warm', 'Well. You will now.')),
          reply('Who mends the wall now?', 'manus-wall', "Nobody. It's a wonder it stands.", "It's a great wonder. Don't be asking about it."),
          reply('Nine years is a long time.', 'manus-long', felt('grieving', "It is. I had a thing to say to him in the third year, and I've been keeping it.")),
        ],
        last: say(
          felt('warm', "Come up to the far field in the morning. There's something I want you to see before Sunday."),
          "I'd show you now, but I would want to shave.",
        ),
      },
      {
        do: 'read', title: 'On the Back of an Envelope',
        body: 'The far field. In the morning, early.\n\nBring the dog.\n\nManus Friel', hear: 'bird-stops',
      },
    ],
  },
  field,
  run,
  {
    id: 'match', day: 'Tráthnóna Aoine', title: 'The Match', irish: 'An cluiche', who: 'grainne', hour: 0.66, leaves: 'colours',
    steps: [
      {
        do: 'talk', to: 'grainne', goal: 'Talk to Gráinne at the pitch',
        lines: [
          you('Is there still a match?'),
          felt('grieving', line("When somebody died here there were always games at the wake. It's so he'd have something to listen to.")),
          line('Can you run? What am I saying. The whole coast knows you can run. You\u2019re on the team.'),
          line("It's three a side. We had fifteen when I was at school. Then we had eleven, and said the rest were injured."),
          you('Who are we playing?'),
          line("The next island. We don't say the name of it."), line("My mother married a man from there, and we don't say his name either."),
          you("Isn't that your father?"),
          line("He's in their goal. Get your boots."),
        ],
        last: [
          felt('grieving', you('I have the whistle. He wanted it back for today.')),
          line("Give it to Packie. He's going to blow it once, to start us."),
          felt('grieving', line("Then he says he'll need to look at something in the grass.")),
        ],
      },
      {
        do: 'play', id: 'match', goal: 'Play the match against the next island', how: 'Over the bar is a point. Under it is a goal, and that is three.', from: 'grainne',
        good: say('Did you see their faces? Did you see my father\u2019s face?', "He's delighted. He'd never say it. He told me my kicks were short."),
        poor: say("That's all right. That's all right! We were in it until they started scoring.", 'My father says well done. I am never going to hear the end of that.'),
      },
      {
        do: 'talk', to: 'grainne', goal: 'Ask Gráinne what is in her glove',
        lines: [
          line("I carry this in the glove so Nóra won't see it. It's a letter."),
          shown('dublin', line("There's a club in Dublin wants a goalkeeper, and there's a job goes with it. In a bank. With a chair.")),
          felt('worried', line('They want to know by Sunday. Everybody wants to know by Sunday.')),
          you('What do you think?'),
          felt('grieving', line("I think if I go, there's no team. And if there's no team, what was I practising for?")),
        ],
        replies: [
          reply("Go. You're too good to waste.", 'grainne-go', felt('grieving', "That's what my father said. He had to walk away and look at a wall after it.")),
          reply('Stay. Who would keep goal?', 'grainne-stay', felt('worried', "That's what I say to myself at night. It sounds better when it's somebody else.")),
          reply('Could you not do both?', 'grainne-both', "Both.", felt('warm', "There's a boat of a Friday, and there's a boat of a Sunday. Huh."), 'They all said go, or else they cried. Nobody said both.'),
        ],
        last: say("Go on up to Delia. She's feeding everybody, and she won't sit down till somebody makes her."),
      },
      { do: 'gather', at: 'delia', who: { colm: 'bun', packie: 'bun', sorcha: 'bun', tadhg: 'bun', ingrid: 'bun' } },
      {
        do: 'talk', to: 'delia', goal: 'Go up to Delia. She is feeding everybody',
        lines: [
          line("Eleven people to feed, and I've four plates."), shown('plate', felt('grieving', line('I put one out to go up the hill, the same as any night. Then I had to go and see to the kettle.'))),
          line('I found the old flags in the cupboard, behind the good tablecloth.'), seen('homes', line('I gave one to every house.')),
          you('Did they put them up?'),
          line("Packie put his up on the sheep's side, so they'd know who won. Or who didn't."),
          line("I told the other crowd to come back on Sunday. It was to be a big night. Now it's a bigger one."),
          you('Would he mind?'),
          felt('warm', line("He'd mind if we didn't.")), line('If the county wants to know is anybody living here, it can come in and try to get a seat.'),
        ],
        replies: [
          reply("I'll sit beside it.", 'plate-sit', felt('warm', "Do. He'd pretend that he didn't mind.")),
          reply('Will I wash it for you?', 'plate-wash', felt('grieving', 'Not tonight, love.')),
          reply('Did he like your scones?', 'plate-scone', felt('warm', 'He was the only one who ever finished them.')),
        ],
        last: [felt('grieving', line("Leave that plate where it is. I'll wash it on Sunday."))],
      },
    ],
  },
  {
    id: 'balor', day: 'Oíche Aoine', title: 'The Old Story', irish: 'An seanscéal', who: 'tadhg', hour: 0.86, leaves: 'fire',
    steps: [
      {
        do: 'talk', to: 'tadhg', goal: 'Go to Tadhg. He is cross about his form', near: 130,
        lines: [
          shown('nobox', line("I looked at the form. There's a box for go and there's a box for stay, and there's no box for me.")),
          you('What would you put?'),
          felt('worried', line('Nobody asked me.')), line("There's a school in Killybegs with two hundred in it. I'd only be the fastest in my class."),
          line('Here I am the fastest in the school.'),
          you("You're the only one in the school."),
          line("I'm still the fastest."),
        ],
        replies: [
          reply("I'm asking you.", 'tadhg-ask', felt('warm', "Stay."), "I didn't know I knew that."),
          reply('Then draw your own box.', 'tadhg-draw', felt('warm', 'Am I let do that?'), "I'm not going to ask. I'm going to get a crayon."),
          reply('Your mam will know best.', 'tadhg-mam', felt('shut', "That's what people say when they don't want to be asked.")),
        ],
        last: say('Nóra is telling the Balor story tonight. You have to come.', 'I know it already. I only go to make sure she gets it right.'),
      },
      { do: 'gather', at: 'fire', who: { nora: 'sit', tadhg: 'sit' } },
      {
        do: 'talk', to: 'nora', goal: 'Sit at the fire with Nóra', near: 120,
        lines: [
          felt('grieving', line('Una asked me for this one, the night she was sick. I never got to the end of it.')),
          told('tory', "Out there, past where you can see, is Tory. That's where Balor lived."), told('eye', 'He had an eye that killed whatever it looked at.'),
          line('Two eyes. There was one at the back.', 'Tadhg'),
          line('One at the front, and one at the back of his head, for people like Tadhg.'),
          told('foretold', 'He was told his own grandson would kill him.'), told('tower', 'He had only the one daughter. So he shut her up in a tower on a rock.'),
          felt('grieving', line("That's as far as I got. They came in for her.")),
          line('And then he robbed a cow.', 'Tadhg'),
          told('robbed', 'He robbed a cow. The best cow in Ireland, off a man on the mainland.'), told('over', 'And the man came over the water after his cow, and he found the daughter.'),
          line('And that was the grandson.', 'Tadhg'),
          told('forge', "That was the grandson. He grew up a blacksmith's boy."), told('stranger', 'And one day an old man with a covered eye came in out of the rain, looking for spears.'),
        ],
        replies: [
          reply('Good for the boy.', 'balor-boy', told('iron', 'He put the red iron through it. Aye. Good for the boy.'), felt('grieving', 'That was his grandfather, all the same.')),
          reply('Poor Balor.', 'balor-poor', "Now. That's what I think. Nobody ever says it.", told('afraid', 'He was so afraid of who was coming that he never met him.')),
          reply('What happened to the cow?', 'balor-cow', 'All the people that ask me about the tower, and you are the first to ask about the cow.', told('home', "She went home. It's all she ever wanted.")),
        ],
        last: [line("Is that the end?", 'Tadhg'), felt('grieving', line("That's the end. I owed her that since I was ten.")), line('I saw a horse out by the lough. A black one. It looked at me.', 'Tadhg'), line('You did not. Bed.')],
      },
      {
        do: 'read', title: 'Balor of the Evil Eye',
        body: 'As it was told on Tory Island in 1835, to a man who was going round Ireland writing down the names of places.\n\nThe daughter was Ethnea, and the tower was on the high rock of Tor Mór. The man on the mainland was Mac Kineely. A woman of the hills called Biroge carried him across to her on a storm.\n\nThe cow was the Glas Gaivlen. She could never be milked dry.\n\nThey still show you the places.',
      },
      { do: 'gather', at: 'fire', who: { sorcha: 'stand', nora: 'away', tadhg: 'away' } },
      {
        do: 'talk', to: 'sorcha', goal: 'Somebody is calling out in the dark',
        lines: lost({
          'tadhg-ask': [you('He told me today that he wants to stay.'), felt('grieving', line('Did he? He never told me. I never asked him.'))],
          'tadhg-draw': [felt('grieving', line('There are boxes drawn all over his table. Dozens of them. Every one is ticked.'))],
          'tadhg-mam': [you('He asked me about his form. I sent him to you.'), felt('grieving', line('He came. I told him I was busy.'))],
        }, [
          felt('worried', you('He said he saw a horse. Out by the lough.')),
          felt('afraid', line("We haven't got a black horse.")),
          line("I'll take the shore. You take the lough. Shout if you see him. Shout anyway."),
        ]),
      },
      { do: 'gather', at: 'tomb', who: { nora: 'sit', tadhg: 'sleep' }, leave: 'fire' },
      { do: 'go', to: 'lough', goal: 'Find Tadhg. Look by the lough', near: 120, lines: say('One small shoe, and the other one a good bit further on.', "There's a horse. It is very black, and it is looking at me.", 'I never saw it before in my life. It knows me, though.'), act: 'Hold out your hand' },
      {
        do: 'play', id: 'puca', goal: 'Stay on the black horse', how: 'It is the Púca, and no horse. Follow the lights and it will bring you home.',
        good: say('I asked it where he was, and it took me by every hill on the island first.', "It let me down as gently as an egg. There's smoke at the old tomb."),
        poor: say('It put me down in a wet place, and it laughed.', "It put me down near the old tomb, all the same. There's smoke there."),
      },
      { do: 'go', to: 'tomb', goal: 'Go to the fire at the old tomb', near: 110, lines: [seen('asleep', line('Tadhg, asleep in a blanket.')), seen('awake', line('And Nóra, wide awake.'))] },
      { do: 'scene', id: 'dawn' },
      {
        do: 'talk', to: 'nora', goal: 'Sit down beside Nóra',
        lines: [
          line('Sorcha knows. I swung the lantern from the top till I saw hers swing back.'),
          felt('grieving', line('He came up here to see if the horse would pass. I knew he would. I did it myself, when your gran went.')),
          told('dan', 'She had a fever. There was a gale. My grandfather Dan put her in the boat, and he rowed out into it.'),
          told('boards', 'In the spring the sea left boards on the strand. We never got a word, so we thought the two of them were drowned.'),
          you('She lived. She was sixty-eight. There was always a dog, and she called every one of them Bosun.'),
          felt('warm', line("I know. I knew on Monday, when you whistled. I only wanted somebody to tell me.")),
          you('He got her there, Nóra.'),
          felt('grieving', line('He got her there.')), told('turned', 'And then he turned round, to come home and say so.'),
          line("Well. That's said now."),
        ],
        replies: [
          reply('Will I whistle it for you?', 'nora-whistle', 'Do.', 'That\u2019s her. She was always flat on the last one.'),
          reply('He was a brave man.', 'nora-brave', felt('warm', 'He was. I was cross with him for sixty years. It passes the time.')),
          reply("I'll sit with you a while.", 'nora-sit', 'You will. Put another sod of turf on that.', 'They will see it from the other side, and wonder who we are.'),
        ],
        last: [line('Do you feel that? The wind has turned right round.'), felt('afraid', line('It turned like that the night he took her.'))],
      },
    ],
  },
  {
    id: 'gale', day: 'Dé Sathairn', title: 'The Gale', irish: 'An stoirm', who: 'colm', hour: 0.7, storm: 0.85, leaves: 'light',
    steps: [
      { do: 'gather', at: 'pier', who: { nora: 'stand', colm: 'away', packie: 'away', ingrid: 'away', sorcha: 'away', tadhg: 'away', grainne: 'away' }, door: 'delia' },
      {
        do: 'talk', to: 'delia', goal: 'Ask Delia about the three cups',
        lines: [
          shown('cups', line("I've three cups poured, and nobody to put in front of them.")),
          you('Who is out?'),
          line('Colm. He took the football men home, and he brought Packie to watch for rocks.'), line('And Ingrid went to see about a bird.'),
          line('They said they would be back for their tea. That was two teas ago.'),
          felt('worried', line("I don't worry. I never worry. I have washed that floor four times.")),
          felt('worried', line('Nóra is down on the pier. She will not come in. Will you go to her?')),
        ],
      },
      { do: 'scene', id: 'gale' },
      {
        do: 'talk', to: 'nora', goal: 'Go down to Nóra on the pier', near: 130,
        lines: [
          line("See that lamp? It was lit for my grandfather, and it burned till the oil was gone."),
          felt('shut', line("My father wouldn't have it lit after. He said it was no use to anybody. I kept it clean. I don't know why.")),
          felt('grieving', line("I do know why.")),
          you("They'll be looking for the harbour."),
          felt('afraid', line("They'll be looking for something.")),
        ],
        replies: [
          reply('You light it, Nóra.', 'lamp-nora', 'Give me the matches. My hands are bad.', felt('afraid', "They're not bad. They're only shaking.")),
          reply("I'll light it.", 'lamp-you', 'Do, then. Lift the glass straight up, or it sticks.', 'I would know it in the dark.'),
          reply('The two of us will do it.', 'lamp-both', 'We will. You strike, and I will keep the wind off.', felt('grieving', 'I have had plenty of practice at standing in the wind.')),
        ],
      },
      { do: 'go', to: 'pier', goal: 'Light the harbour lamp', act: 'Light the lamp', lines: say("It isn't very bright.", 'It is the only thing out there that is not moving.') },
      { do: 'scene', id: 'crew' },
      {
        do: 'play', id: 'callout', goal: 'Row out and find the three of them', how: 'Listen for the whistles on their jackets, and row to them.', from: 'delia',
        good: say("Three. That's three. Sit down, the three of you, you're wasting away.", felt('grieving', 'I am not crying. It is the onions. I will be putting in onions in a minute.')),
        poor: say(felt('worried', 'The Arranmore lifeboat got whoever you did not? Then that is everybody. Say it again. Everybody.'), 'Come in. You went out in that. That is the part I will be telling people.'),
      },
      { do: 'gather', at: 'pub', who: { delia: 'stand', colm: 'stand', packie: 'bun', ingrid: 'bun', sorcha: 'stand', tadhg: 'stand' } },
      {
        do: 'talk', to: 'colm', near: 70, goal: 'Go to Colm. He has something for you',
        lines: when({
          'colm-caught': colmLetter('That is how I found you. I wrote the card.', felt('worried', 'You had me caught on the strand, with that door. I told a lie to your face, and my ears went red.')),
          'road-card': colmLetter('That is how I found you. I wrote the card.', felt('worried', 'You showed it to me on Slieve League, and I told a lie to your face.')),
        }, colmLetter('That is how I found you. The card was me. I am not only a pair of bicycle clips.')),
      },
      // It is still blowing. Everybody else has gone in and shut the door.
      { do: 'gather', at: 'pier', who: { nora: 'stand', colm: 'away', packie: 'away', ingrid: 'away', sorcha: 'away', tadhg: 'away', grainne: 'away', delia: 'away' } },
      {
        do: 'talk', to: 'nora', near: 90, goal: 'Bring the letter to Nóra on the pier',
        lines: when({
          'lamp-nora': [line("I'm watching that lamp in case it changes its mind."), shown('unsent', felt('grieving', you('This is for you. It is sixty years late.'))), shown('unsent', felt('grieving', line("I haven't my glasses. I have them. I can't see out of them. You read it.")))],
          'lamp-both': [line('We did that well. It only took the two of us and a box of matches.'), shown('unsent', felt('grieving', you('This is for you. It is sixty years late.'))), shown('unsent', felt('grieving', line("I haven't my glasses. I have them. I can't see out of them. You read it.")))],
        }, [line("You trimmed that lamp too high. I fixed it. It's all right."), shown('unsent', felt('grieving', you('This is for you. It is sixty years late.'))), shown('unsent', felt('grieving', line("I haven't my glasses. I have them. I can't see out of them. You read it.")))]),
      },
      {
        do: 'read', title: "To Dan Coyle's People, Inishfan",
        body: 'The child is safe. The fever has turned. She has a dog under the window who will not be moved.\n\nThe man who brought her would not sit down. I said nobody could go back out in that. He said there was a house waiting to hear, and that Nóra would be at the slip.\n\nI ought to have stopped him. I have written this out many times, and each time I was ashamed to send it.\n\nHe asked me for nothing, only that I would fill his lantern.\n\nM. Devane, nurse',
      },
      {
        do: 'talk', to: 'nora', goal: 'Stay with Nóra on the pier',
        lines: [
          felt('shut', line('Nóra would be at the slip.')),
          felt('grieving', line('I was. I was there till they carried me in.')),
          line("I've been there since, mostly. People think it's the net."),
          you('He knew you would be.'),
          line('He did. He knew.'),
          felt('worried', line("I don't know what I'll do now, in the evenings.")),
          line('Leave the lamp lit.'),
        ],
      },
    ],
  },
  {
    id: 'bignight', day: 'Dé Domhnaigh', title: 'The Big Night', irish: 'An oíche mhór', who: 'nora', hour: 0.68, leaves: 'music',
    steps: [
      {
        do: 'talk', to: 'colm', goal: 'Ask Colm about the forms',
        lines: [
          felt('grieving', line("Manus came home this morning. We carried him up the hill. Packie wouldn't give anybody else a turn.")),
          line("The county man came over in the same boat. He's still in it. He won't get out until it stops moving."),
          you("It's tied up."),
          line('I told him that. He asked me to tell the boat.'),
          shown('rule', felt('worried', line('He wants a form from every house tonight.'))),
          shown('bundle', felt('calm', line('I have these. Packie named all the sheep.'))),
          shown('bundle', line('I got one as well. I delivered it to myself, and I thanked me.')),
          line("That leaves Sorcha, and Gráinne, and Nóra. And you."),
        ],
      },
      {
        do: 'talk', to: 'sorcha', goal: 'Ask Sorcha about her form',
        lines: when({
          'boat-una': [line('Two more orders, the same as the Una.'), you('Two?'), felt('warm', line("The big man, and his brother-in-law. So that's three boats. I let myself count.")), line('I wrote to Killybegs. I said I hoped the mackerel would understand.'), line("Tadhg filled in one of his own. I'm not to look.")],
          'boat-dan': [line('Nóra came down to see the Dan Coyle. She put her hand on her, and said she was a bit narrow.'), line('Then she told the mainland men nobody else could build one like it. So I have two orders.'), you('So you ticked stay.'), line('I wrote to Killybegs. I said I hoped the mackerel would understand.'), line("Tadhg filled in one of his own. I'm not to look.")],
        }, [line('Two more orders. The big man, and his brother-in-law. He wants his called Never.'), you('Never?'), line('To go with Better Late. They paid half of it down, so they are very funny.'), line('I wrote to Killybegs. I said I hoped the mackerel would understand.'), line("Tadhg filled in one of his own. I'm not to look.")]),
        last: when({
          'sorcha-ask': [felt('warm', line("You asked me what I wanted to do. It's this. I had to hear somebody ask."))],
          'sorcha-two': [felt('warm', line('You were the one who said two. I went home and counted to three, by myself.'))],
          'sorcha-steady': [felt('warm', line("You told me the factory was steady. It is. So is a wall, and I don't want to look at one."))],
        }, [felt('warm', line("I took down the tin, and I ticked it. My hand was steady as you like."))]),
      },
      {
        do: 'read', title: 'FORM by Tadhg Breen',
        body: 'there was no box for me so I drew one\n\n[ X ]  We would stay\n\nReason: I am the fastest\n\nother Reason: if we all go who will Nóra tell it to\n\nI also ticked for Bosun. he said yes', look: 'crayon',
      },
      {
        do: 'talk', to: 'grainne', goal: 'Ask Gráinne about her form', near: 120,
        lines: when({
          'grainne-go': [felt('worried', line("I'm going. I told Nóra. She said, about time, and then she gave me her good scarf.")), line('But I ticked stay for the house. I can\u2019t have it thinking it was something it said.'), line("I'll be home for the matches. My father will row me himself, so I can't blame him for it.")],
          'grainne-stay': [line("I wrote to Dublin and said no. I said I had a team. They asked how many. I said, enough."), line('So they will ask me again next year. That suits me rightly.'), line("I ticked stay so hard it went through to the table.")],
        }, [line('Both. I rang them, and I said it. Down on a Sunday, and home on a Friday.'), felt('warm', line('The woman said, nobody ever asked us that.')), line("So I ticked stay, except Mondays to Thursdays.")]),
        last: [line('Come on. Packie thinks he can dance.'), felt('worried', line('Bring Nóra. She has not given Colm her form.'))],
      },
      {
        // Saturday's letter set her free, and nobody had thought of that. What she does about it hangs over the whole of the party.
        do: 'talk', to: 'nora', goal: 'Ask Nóra about her form', near: 130,
        lines: when({
          // She told the visitor so, on Monday.
          'came-to-sign': [
            shown('blank', you('I thought you lit the stove with yours.')),
            shown('blank', felt('shut', line("I did. Colm brought me another one. He's very thorough."))),
            shown('blank', you("There's nothing on it.")),
            ...waiting,
          ],
        }, [
          shown('blank', felt('shut', line("I've read it."))),
          shown('blank', you("There's nothing on it.")),
          ...waiting,
        ]),
        replies: [
          reply('Stay, Nóra.', 'asked-stay', "That's a thing you say to a dog.", felt('warm', 'It was nice to hear it, all the same.')),
          reply('You can go, if you want to.', 'asked-go', "I can. Nobody ever told me that before.", felt('afraid', "It's a terrible thing to say to a person.")),
          reply('What would Dan say?', 'asked-dan', "He'd say he would be back in an hour.", felt('grieving', 'That was the last thing he did say.')),
        ],
      },
      {
        do: 'play', id: 'dance', goal: 'Dance on the old door', how: 'Listen to the fiddle, and put your feet where it does.', from: 'delia',
        good: say('That door was in this house a hundred years, and it never enjoyed itself before.'),
        poor: say('Nobody was looking at your feet, love. They were looking at your face.', 'Sit down and have a bun. Then get up again.'),
      },
      {
        do: 'talk', to: 'delia', goal: 'Ask Delia about the county man',
        lines: when({
          'loom:good': [
            line('I found out what your cloth was for. The county man was blue with the cold.'),
            line('He sent back to ask what shop it came from.'),
            you('What did you say?'),
            line('I said, one of the houses on your list. Look out for him. You will know your own colours.'),
          ],
          'loom:poor': [
            line('I found out what your cloth was for. The county man was blue with the cold.'),
            line('He put his head out through one of the holes. He thinks that is how we wear it.'),
            you('Did nobody tell him?'),
            line('He was so pleased. Look out for him. You will know your own colours.'),
          ],
        }, [
          line("The county man was blue with the cold. I sent him down the last of my father's cloth."),
          line('He sent back to ask what shop it came from.'),
          you('What did you say?'),
          line('I said, one of the houses on your list.'),
        ]),
        last: when({
          'plate-sit': [felt('warm', line("I washed his plate. Then I put it back out, beside where you sat."))],
          'plate-wash': [felt('warm', line('I washed his plate myself. I took my time over it. You can dry it.'))],
          'plate-scone': [felt('warm', line("That scone is gone off his plate. I'm not asking who. Bosun won't look at me."))],
        }, [felt('warm', line('I washed his plate. Then I put it back out.'))]),
      },
      {
        do: 'talk', to: 'packie', goal: 'Go over to Packie',
        lines: when({
          'packie-forty': [...chair, felt('grieving', line('I told them there are forty. Out loud. You were right.')), line("They took it very well.")],
          'packie-kind': [...chair, felt('warm', line('Forty-one, you told me. So I went over and bought one.')), seen('ewe', line("That's her. Now neither of us is a liar."))],
        }, [...chair, line("I counted them for the county man, and I fell asleep."), line('He put down: some sheep.')]),
      },
      {
        do: 'play', id: 'bodhran', goal: 'Play the drum with the band', how: 'Keep it steady and they will do the rest.', from: 'packie',
        good: say('That was mighty. The sheep have come down to the wall.', 'They never come down for me.'),
        poor: say('You were a small bit behind, there. We went back for you.', 'I was behind once in 1954, and I never caught up. I took up sheep.'),
      },
      {
        do: 'talk', to: 'colm', goal: 'Give Colm your answer',
        lines: when({
          'came-to-sign': [
            line('Six houses, and six for stay.'),
            seen('county', line("The county man heard the music, and he got out. He's on his third bun.")),
            shown('blank', felt('worried', line("This is Nóra's. Thirty years, and I never once looked at another person's post. I looked."))),
            shown('blank', line("If she leaves it blank, he has to put her down as going.")),
            line("And there's the eighth house. You came here to sign a form."),
            felt('worried', line('Would you go, or would you stay?')),
          ],
        }, [
          line('Six houses, and six for stay.'),
          seen('county', line("The county man heard the music, and he got out. He's on his third bun.")),
          shown('blank', felt('worried', line("This is Nóra's. Thirty years, and I never once looked at another person's post. I looked."))),
          shown('blank', line("If she leaves it blank, he has to put her down as going.")),
          line("And there's the eighth house. There was never anybody to ask."),
          felt('worried', line('Would you go, or would you stay?')),
        ]),
        form: 'Una\u2019s house',
        replies: [
          reply("I'll stay.", 'staying', felt('warm', "Right. Right so. I'd tick it for you, only I'm the postman."), "That's a very careful tick."),
          reply('I have to go back. But keep it lit.', 'leaving', felt('grieving', "Then I'll put it down as lived in. Tadhg can draw me a box for it."), 'And I will write to you. Do you know how long it is since I wrote to anybody?'),
        ],
        last: say('That leaves the one.', felt('worried', "I gave it back to her. I said there was a stamp missing. Go up to her. She's standing at her own door, looking out.")),
      },
      {
        do: 'talk', to: 'nora', goal: 'Go up to Nóra at her door', near: 70,
        lines: when({
          'nora-whistle': [
            line("There's one more tune. They played it here every night at lamp-lighting, when I was small."),
            shown('gap', 'Nobody plays it now, because it stops. You whistled me what goes there, on Friday night.'),
            shown('gap', 'Wherever she was on this island, she whistled it. It meant, I\u2019m in.'),
            felt('grieving', line("I never could whistle. I've sat through that gap for sixty years.")),
            line("I'll hear it the once more. Then I'll fill in that form."),
            line("Packie is to start us off with Manus's whistle, the once, like a match."),
            felt('warm', line("Go on over. And don't be early.")),
          ],
        }, [
          line("There's one more tune. They played it here every night at lamp-lighting, when I was small."),
          shown('gap', 'Nobody plays it now, because it stops, and nobody knows what goes there.'),
          shown('gap', you('Do you?')),
          shown('gap', 'It was hers. Wherever she was on this island, she whistled. It meant, I\u2019m in.'),
          felt('grieving', line("I never could whistle. I've sat through that gap for sixty years.")),
          line("I'll hear it the once more. Then I'll fill in that form."),
          line("Packie is to start us off with Manus's whistle, the once, like a match."),
          felt('warm', line("Go on over. And don't be early.")),
        ]),
      },
      { do: 'scene', id: 'bignight' },
      {
        do: 'talk', to: 'nora', goal: 'Go over to Nóra', now: true,
        lines: [
          felt('warm', line("She's in.")),
          line('Colm. Have you a pen? This pencil is no good.'),
          line('I have six. What will I put?', 'Colm'),
          felt('warm', line("Put down that there's somebody in.")),
          shown('noras', line("There's no box for that, Nóra.", 'Colm')),
          shown('ticked', line('Then tick the one beside it.')),
        ],
        last: [
          line('That is the whole island.', 'Colm'),
          seen('county', line('I have a ninth here. M. Friel, the far field.', 'The county man')),
          seen('seat', felt('grieving', line("He's staying.", 'Packie'))),
          seen('county', line('Eight, and one over. They will think I made it up.', 'The county man')),
        ],
      },
      { do: 'scene', id: 'lamp', goal: 'Light the lamp in your window' },
    ],
  },
];

/** The last thing anybody does on Sunday night. Nóra asks what she was asked herself, on Monday, and gets the answer she gave. */
export const sunday: { before: StoryLine[]; stay: StoryLine[]; go: StoryLine[]; after: StoryLine[] } = {
  before: [you("It's Sunday."), felt('grieving', you('Manus lit a lamp here every Sunday for sixty years, for a house with nobody in it.'))],
  stay: [felt('grieving', line('What have you that lit for?', 'Nóra')), felt('calm', you("It's for the damp.")), felt('warm', line('It is. It was always very good for the damp.', 'Nóra'))],
  go: [you('Would you light it on a Sunday, when I am gone?'), felt('grieving', line('What for? There will be nobody in it.', 'Nóra')), felt('calm', you('For the damp.')), felt('warm', line('Aye. It was always very good for the damp.', 'Nóra'))],
  after: [you('You can see it from the other side. That is how I knew somebody was in.')],
};

/** What the county man calls up from his boat as she goes by. */
export const visitor: StoryLine[] = [line('Is it moving? It feels as if it is moving.', 'The county man'), you("It's tied up."), line('That is what the postman said. I will give it another minute.', 'The county man')];

/** What the county man wrote up that night, in the order he went round the doors. It sets out as a return for the Council. Under twelve words a house. */
export const formsTitle = 'Inishfan: Intentions of Households';
export const forms: { house: string; line: string | If }[] = [
  {
    house: 'N. Coyle',
    line: when({
      'lamp-nora': say('Would stay. Handed in last. Lit the harbour lamp herself.'),
      'lamp-you': say('Would stay. Handed in last. Harbour lamp lit. Not on our list.'),
      'lamp-both': say('Would stay. Handed in last. Harbour lamp lit. It took two.'),
    }, say('Would stay. Handed in last. Minds the harbour lamp.')),
  },
  {
    house: 'S. Breen and son',
    line: when({
      'boat-una': say('Would stay. Two occupants. New boat, the Una. Two more ordered.'),
      'boat-dan': say('Would stay. Two occupants. New boat, the Dan Coyle. Two ordered.'),
      'boat-late': say('Would stay. Two occupants. New boat, Better Late. Two more ordered.'),
    }, say('Would stay. Two occupants. One new boat. Two more ordered.')),
  },
  {
    house: 'P. Gannon',
    line: when({
      'packie-forty': say('Would stay. Forty sheep. All named. List attached.'),
      'packie-kind': say('Would stay. Forty-one sheep. One is in the porch.'),
    }, say('Would stay. Some sheep.')),
  },
  {
    house: 'G. Moy',
    line: when({
      'grainne-go': say('House would stay. Occupant is off to Dublin. Home for matches.'),
      'grainne-stay': say('Would stay. Ticked it through the form and into the table.'),
    }, say('Would stay, except Mondays to Thursdays. I have allowed it.')),
  },
  { house: 'C. Devane', line: 'Would stay. He delivered the form to himself. I saw it.' },
  { house: 'I. Holm', line: 'Would stay. She enclosed a graph. It is going up.' },
  {
    house: 'D. Quill',
    line: when({
      'loom:good': say('Staying. Three buns. They put a good cloth round me.'),
      'loom:poor': say('Staying. Three buns. My cloth has a hole for the head.'),
    }, say('Staying. Three buns. I did not like to ask for four.')),
  },
  { house: 'Far field', line: 'M. Friel, deceased. One bird. Good wall. Kept on both sides.' },
  {
    house: "Una's",
    line: when({
      leaving: say('Lived in. The boy drew me a box for it.'),
    }, say('Staying. They all went quiet, and then nobody did.')),
  },
];
export const formsEnd = '[ X ]  Village. I drew that one myself.';

/** Monday, at her gran's own door. The first is before she starts, then one for each pull, and the last is over the smoke. */
export const boardsOff: StoryLine[] = say(
  'Vacant, it says. There is a woman mending a net who would tell you otherwise.',
  'That is the notice down. They spared no expense on the nails.',
  felt('worried', line('So this is the door Dan carried her out of. She never told me there was a Dan.')),
  'It sticks. She always said it stuck.',
  felt('warm', line('The turf was damp. So I put the county on top of it, and up it went.')),
);

/** Hers, over the last pictures, if she ticked stay. */
export const staying: StoryLine[] = say(
  'The county man went home in the morning, with eight forms, one over, and a loaf. He forgot to give back the cloth.',
  shown('sunday', 'He wrote to say he would bring it back himself, some Sunday. He asked would there be buns.'),
  'I light the fire first thing now. You look along, and you count them. You do it without thinking.',
  'Nóra finished the net. She said it was a terrible net. She started another.',
  'She still comes down to the slip in the evening. She says it is for the air.',
  'I mend Packie\u2019s side of the wall, at night. He does mine. Neither of us has said a word about it.',
  "And I whistle for the dog, and somewhere up the road, badly, somebody whistles back.",
  'She has been practising.',
);

/** Hers, if she had to go. The house is still hers, and somebody lights the fire. */
export const leaving: StoryLine[] = say(
  'They all came to the slip. Packie said the sheep would have come, only they were busy.',
  shown('shoe', 'Nóra gave me a shoe. A small one. She said it was Una\u2019s, and she had been minding it.'),
  'They waved the whole way. I would say they are at it yet.',
  shown('raining', 'Colm writes on Fridays. He writes to say it is raining. I never got better letters.'),
  "He says there's smoke from all eight chimneys. They take it in turns to do mine.",
  'He says Packie has the wall up in the far field. He does both sides now, and he does it in the daylight.',
  shown('ticket', 'I am going back in the summer. I have the ticket on the dresser, beside the shoe.'),
  'I whistled from the boat when I could hardly see them. And I waited.', 'And then, very small, all of them at once.',
);
