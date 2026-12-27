import type { Story } from '../core/types';
import type { Rng } from '../core/rng';
import { lir } from './lir';

/*
 * The player's gran was Una, the child the five keepers sent away in a storm. The keepers never learned that she
 * lived; she never remembered where she came from. The whistle that calls the dog is the piece missing from their tune.
 * Cards and beats carry the whole plot. Pages only make you love the people in it.
 */

/** Stones 0..3 sound A, D, E and F sharp. Every tune uses each once and ends on D, which is home. */
const TUNES: readonly (readonly number[])[] = [
  [0, 2, 3, 1],
  [0, 3, 2, 1],
  [2, 3, 0, 1],
  [3, 2, 0, 1],
  [2, 0, 3, 1],
  [3, 0, 2, 1],
];

export const story: Story = {
  tagline: 'Donegal, 1980. One week to save an island.',
  dogName: 'Bosun',
  lightNames: {
    strand: 'The Landing Light',
    moor: 'The Blind Light',
    cliff: "The Norwegian's Light",
    tide: 'The Glass Light',
    summit: 'The Singing Light',
  },

  beats: {
    opening: [
      { text: 'My gran left me two things. Her dog, and the whistle you call him with.', hold: 5 },
      { text: "And a key she'd had since she was small. She never found the door.", hold: 5 },
      { text: 'The tag on it says INISHFAN. I found the island. Then the island found the boat.', hold: 5 },
    ],
    whistle: [
      { text: 'Four notes, the way she did it. He always comes.', hold: 4 },
    ],
    'dog-found': [
      { text: 'Bosun. Of course you swam it.', hold: 3 },
      { text: "Whistle and he'll go ahead. He always seems to know the way.", hold: 4.5 },
    ],
    'first-flame': [{ text: 'One dry match. Gran would have called that showing off.', hold: 4 }],
    'flame-lost': [{ text: 'Out. Back to the last fire, then.', hold: 3 }],

    'strand-door': [{ text: "Gran's key. It turns as if somebody oiled it this morning.", hold: 4 }],
    'strand-lit': [
      { text: "There's a concertina on a nail, and it isn't even dusty.", hold: 4.5 },
    ],
    'first-glide': [{ text: 'One sail, one dog, no plan. Hold on, Bosun.', hold: 3.5 }],

    'moor-door': [
      { text: 'The lens has three pieces missing.', hold: 3 },
      { text: 'Bosun has the face of a dog who knows where they are.', hold: 4 },
    ],
    'shard-1': [{ text: 'One. Good dog.', hold: 2.5 }],
    'shard-2': [{ text: 'Two. Very good dog.', hold: 2.5 }],
    'shard-3': [{ text: 'Three. We are never going to hear the end of this.', hold: 3.5 }],
    'moor-lit': [
      { text: "Una's dog was called Bosun.", hold: 4 },
      { text: 'Bosun looked up. I must have said it out loud.', hold: 4.5 },
    ],

    'cliff-launch': [{ text: "There's the light. There, a good way down, is the bridge.", hold: 4 }],
    'cliff-missed': [{ text: 'Wet again. Bosun thinks this is the game.', hold: 3.5 }],
    'cliff-door': [{ text: 'The same key. Who gives a small girl the key to every light?', hold: 4.5 }],
    'cliff-lit': [
      { text: 'Gran kept her birthday on the twenty-first of January.', hold: 5 },
      { text: 'She always told us it was a guess.', hold: 4.5 },
    ],

    'chimes-found': [
      { text: "Four stones, tuned. The wind's humming something through them.", hold: 4.5 },
      { text: 'Four notes. I know those four notes.', hold: 4 },
    ],
    'chimes-wrong': [{ text: 'No. Listen again.', hold: 2.5 }],
    'tide-turned': [
      { text: "That's the whistle. That's Gran's whistle.", hold: 4 },
      { text: 'And the sea got up and left.', hold: 3.5 },
    ],
    'tide-door': [{ text: 'Dry feet, for the first time today.', hold: 3 }],
    'tide-lit': [
      { text: 'They kept a place for her in a tune.', hold: 4 },
      { text: "And I've been whistling it at a dog.", hold: 4.5 },
    ],

    'summit-climb': [{ text: 'From up here you could have watched a boat the whole way over.', hold: 4.5 }],
    'summit-door': [
      { text: "The last door. This time the key won't come back out.", hold: 4 },
    ],
    'summit-gather': [{ text: 'Four lights out there. One lens to hold them all.', hold: 4 }],

    gap: [{ text: 'They left a space.', hold: 6 }],
    sunrise: [
      { text: 'She got there, Bríd.', hold: 5 },
      { text: 'Dan carried her up the harbour steps, and went straight back out to tell you.', hold: 6.5 },
      { text: "The fever kept the island. It left her a dog's name and four notes.", hold: 6 },
      { text: 'She thought it was how you call a dog.', hold: 6 },
    ],
    after: [
      { text: 'She had nine Bosuns, and a kitchen with too many people in it.', hold: 5.5 },
      { text: 'She never once came home without whistling from the gate.', hold: 5.5 },
      { text: 'There was a pencil still in the watch book, so I wrote it in.', hold: 6 },
    ],
  },

  ending: ['Five lamps lit.', 'Round played. Una heard.', 'All in.'],

  lastCard: {
    title: 'The watch book',
    text: 'Five lamps lit.\nRound played at dawn.\nUna heard.\n\nAll in.',
    from: 'In pencil, in my own hand',
  },

  keeperCards: {
    strand: {
      title: 'On raising a child',
      text: "Hanna died in the February, and there was the baby. Five of us stood round the cot like people looking at a broken engine. Nobody had asked us. I went to boil water, because that's what you do. I have been boiling water for nine years now, and I still couldn't tell you what it was for.",
      from: 'Josie Breen, the Landing Light',
    },
    moor: {
      title: 'By numbers',
      text: "114 steps to the well. 340 to Josie's door. 12 to the best blackberries.\n\nI taught Una the paths with her eyes shut, the way I have them. So when fog comes down and the others stand at their doors fretting, I sit where I am. I can hear her coming home by numbers.",
      from: 'Peg Gannon, the Blind Light',
    },
    cliff: {
      title: 'Day book',
      text: 'Wind west. Una lost a tooth.\nWind west, rising. Una asks where I come from. I pointed.\nWind north. Made a cello from the door of my ship.\nWind north. Una says it sounds like a cow who is sorry.\nWind south. She is right. I play it every night.',
      from: "Matthias Holm, the Norwegian's Light",
    },
    tide: {
      title: 'The twelfth glass',
      text: "She broke eleven lamp glasses, stood them up by size, and I'll be damned if it wasn't a scale. All but the top note. She was at me for that note the whole winter. I cut the twelfth in March. It's a good one. It's on the sill with a ribbon round it, for when.",
      from: 'Fintan Moy, the Glass Light',
    },
    summit: {
      title: 'Not for the watch book',
      text: "The others said wait for morning. I had my hand on her forehead, and it was me said send her. So that's mine to carry. I sang her down to the boat, and I kept on when I couldn't see it. A voice goes further over water than you'd think. If I was wrong, I'd want telling.",
      from: 'Bríd Lacey, the Singing Light',
    },
  },

  watchCards: [
    {
      title: 'The watch book, first page',
      text: "THE ROUND. At dusk each lamp plays its own part, so the other four know you're living.\n\nNear the end, all stop, and leave a space. Do not fill it. It isn't yours to fill.",
      from: 'For whoever has this lamp next',
    },
    {
      title: 'The watch book',
      text: "You asked about the space. It's for Una. She's nine. Wherever she is at dusk, she whistles in it, and then we know she's safe.\n\nIf you hear barking as well, that's Bosun.\n\nRound played. Una heard. All in.",
      from: 'To the relief keeper',
    },
    {
      title: 'The watch book, 20 January',
      text: "Una's fever no better. Dan Coyle will take her across tonight in the Margaret Ann. All five lamps lit, and staying lit.\n\nBosun went off the slip after the boat. Dan hauled him in by the neck.\n\nRound played. Left the space.",
    },
    {
      title: 'The watch book, 2 April',
      text: "Boards came in below the Glass Light. Fintan knew the paint. No word of the child, one way or the other.\n\nWe voted on closing up the space in the tune. Not one hand went up.\n\nRound played. Left the space.",
    },
    {
      title: 'The watch book, last page',
      text: "Lamps out tonight, by order, and a boat for us in the morning. She would be twenty-six.\n\nWe played it once more and left the space. Whoever you are, you'll want to mend it. Leave it be. Someone might yet come in.",
    },
  ],

  pages: [
    {
      id: 'sign',
      title: 'On the board at the slip',
      text: "INISHFAN\n\nAnd below it, in pencil, in a neat hand: Inis, an island. Fan, wait, or stay. It's what you'd say to somebody at the door with their coat on.\n\nAnd below that, in a much worse hand: it is also what you say to a dog.",
    },
    {
      id: 'spelling',
      title: 'In the margin of a tide table',
      text: "HIGHT. HIEGHT. HEIGTH.\n\nUna, it's height. I know it doesn't look right. It has never looked right to anybody. J.\n\nThen why do they do it. U.\n\nI have written to ask. J.",
    },
    {
      id: 'sheep',
      title: 'Rules for sheep, by Una',
      text: "1. No.\n2. Not in the lamp room.\n3. Not in the lamp room even if Bosun let you in.\n4. If you are stuck, say so once. Everybody heard you.\n5. You may look at the sea but you may not go in it. That is my rule as well and I don't like it either.",
    },
    {
      id: 'commissioners',
      title: 'From the Commissioners',
      text: 'Sir, we note your report that eleven lamp glasses have been lost this year to weather. We note also that they were indoors. Kindly describe the weather.\n\nUnderneath, in pencil: Four foot tall. Brown hair. Owns a spoon. F.M.',
    },
    {
      id: 'bench',
      title: 'A bench on the headland',
      text: "It faces east, with its back to the best sunset in Ireland. There's nothing that way but grey water and, on a clear day, a line that might be the mainland. The seat is one long plank off a wreck. It's worn down in five places.",
    },
    {
      id: 'howto',
      title: 'How to whistle, by Una',
      text: "1. Wet your mouth.\n2. Not that wet.\n3. Think of somebody who is wondering where you are.\n4. Now blow.\n5. If nothing comes out, do it again tomorrow. It took me until I was six, and Matthias still can't. He says it is because he is from Norway.",
    },
    {
      id: 'paint',
      title: 'On a stern board, in the wrack',
      text: "MARGARET ANN. The boat went to pieces a lifetime ago and the wood is soft as bread. But the letters are thick with paint, white on blue, coat over coat over coat. Somebody came down here every spring and did Dan's boat for him, as long as there was anybody to do it.",
    },
    {
      id: 'tin',
      title: 'A biscuit tin of letters',
      text: 'The same letter, thirty-one times, to thirty-one hospitals. A girl of nine, answers to Una, may have a dog with her. Thirty-one answers, all of them polite. No child of that name. It did not occur to anyone to say: we have a child, but she has no name, and there is a dog who will not leave.',
    },
    {
      id: 'doorframe',
      title: 'Pencil marks up a doorframe',
      text: 'One for every birthday, with the year beside it. Under each there is a second mark, low down, for the dog. The dog is the same height every time, but somebody measured him anyway. Una gets as far as my ribs. After that there are only years, seventeen of them, and no marks.',
    },
    {
      id: 'inventory',
      title: 'Inventory on closing',
      text: "Lamps, five. Glasses, twelve. Sheep, unwilling. One cello, not to be moved, he says it is a door. One dog's dish, washed. Keys to all lights, six cut, five handed in. The sixth is round Una's neck, and we have told the Commissioners it was lost to weather.",
    },
  ],

  // What she says when she stops to do something.
  visits: {
    well: [
      [{ text: 'I tied on a thread from my scarf.', hold: 3.3 }, { text: "You don't tell what you asked for. That's the rule.", hold: 4.0 }],
      [{ text: 'All these rags, and every one of them is somebody hoping.', hold: 4.6 }],
      [{ text: 'I asked for dry socks.', hold: 2.8 }, { text: 'Start small, Gran said, and see who is listening.', hold: 4.0 }],
    ],
    ogham: [
      [{ text: 'You read it from the ground up, like climbing.', hold: 3.8 }, { text: 'It says: Colmán, son of Brocc.', hold: 3.6 }],
      [{ text: "It's only a name. Colmán, son of Brocc.", hold: 3.8 }, { text: 'Fifteen hundred years, and nobody has struck him off.', hold: 4.3 }],
      [{ text: "Colmán, son of Brocc. That's the whole of it.", hold: 3.8 }, { text: 'Somebody wanted him remembered. It worked.', hold: 3.8 }],
    ],
    pub: [
      [{ text: 'I knocked. Nobody.', hold: 2.6 }, { text: "But the fire's lit, and there's a fiddle going somewhere.", hold: 4.3 }],
      [{ text: 'Céad míle fáilte, it says. A hundred thousand welcomes.', hold: 4.3 }, { text: "I'd have settled for one.", hold: 2.8 }],
      [{ text: 'I can hear the music.', hold: 2.4 }, { text: "I just can't find anybody making it.", hold: 3.3 }],
    ],
    sit: [
      [{ text: 'Five minutes, I told Bosun.', hold: 2.8 }, { text: 'He has heard about my five minutes.', hold: 3.2 }],
      [{ text: 'Whisht, now, Bosun. Listen.', hold: 3.0 }],
      [{ text: "It's a good bench. It knows what it's for.", hold: 3.8 }],
    ],
    castle: [
      [{ text: "This was somebody's whole kingdom.", hold: 3.2 }, { text: "You could throw a ball across it. Bosun would like me to.", hold: 4.3 }],
      [{ text: 'I stood where the king stood.', hold: 2.8 }, { text: 'He had a lovely view of the rain.', hold: 3.2 }],
      [{ text: 'I shouted hello.', hold: 2.4 }, { text: 'It shouted back, but slower.', hold: 3.0 }],
    ],
    currach: [
      [{ text: 'A currach. Laths, and canvas, and tar.', hold: 3.5 }, { text: 'The rest of it is nerve.', hold: 2.8 }],
      [{ text: 'Saint Brendan went to America in one of these, Gran said.', hold: 4.3 }, { text: "I'd say he never got the smell of tar out of his beard.", hold: 4.3 }],
      [{ text: "I gave it a push. It said no.", hold: 3.3 }],
    ],
  },

  // Five pots, in the order they come up, wherever she starts.
  boat: {
    launch: [{ text: 'In the middle, Bosun. The middle.', hold: 3.2 }, { text: "He's sitting on the end.", hold: 2.8 }],
    pots: [
      { id: 'crab', name: 'A crab', lines: [{ text: "A crab. He'd eaten the bait and most of the pot.", hold: 3.8 }, { text: 'He went back over the side like a man leaving a restaurant.', hold: 4.3 }] },
      { id: 'boot', name: 'One boot, left', lines: [{ text: 'One boot. Left.', hold: 2.6 }, { text: 'Somewhere there is a man still walking in circles.', hold: 3.8 }] },
      { id: 'sliotar', name: 'A sliotar', lines: [{ text: 'A sliotar, in a lobster pot, out here.', hold: 3.5 }, { text: 'That was some puck.', hold: 2.6 }] },
      { id: 'lobster', name: 'A lobster', lines: [{ text: 'A lobster, at last. Blue as a Sunday coat.', hold: 3.8 }, { text: "I couldn't. He looked so annoyed. I let him go.", hold: 3.8 }] },
      {
        id: 'bottle',
        name: 'A bottle with a note in it',
        lines: [
          { text: "A bottle, with a note in it. A child's writing.", hold: 3.8 },
          { text: '"If you are reading this you are out too far.', hold: 3.8 },
          { text: 'Go home. Somebody is wondering where you are. Una, aged 8."', hold: 5.2 },
        ],
      },
    ],
    all: [{ text: "Five pots. One crab, one lobster, and the post.", hold: 3.8 }, { text: 'Gran would have called that a good day out.', hold: 3.6 }],
    far: [{ text: 'That is far enough. The island is getting small.', hold: 3.8 }, { text: "Bosun has stopped pretending he likes it.", hold: 3.5 }],
  },

  // Before the ending, everybody has only just stepped out.
  pub: {
    first: [{ text: 'You could hear them from the road.', hold: 3.2 }, { text: 'I lifted the latch, and not a note.', hold: 3.6 }],
    again: [{ text: 'Only me, I said.', hold: 2.6 }, { text: 'The clock carried on.', hold: 2.8 }],
    leave: [{ text: 'I pulled the door behind me, and counted.', hold: 3.2 }, { text: 'Three. And they were off again.', hold: 3.4 }],
    map: [{ text: 'The whole island, in crayon. There is a monster in the sea.', hold: 4.4 }, { text: 'The monster is labelled Fintan.', hold: 3.4 }],
    dresser: [{ text: 'Blue plates, and five cups on five hooks.', hold: 3.6 }, { text: 'Six. One of them is very small.', hold: 3.8 }],
    fire: [{ text: 'Turf. Gran bought it by the bag, for a house with radiators.', hold: 4.6 }, { text: 'She said she just liked the smell.', hold: 3.8 }],
    bar: {
      before: [{ text: 'A red lemonade, please, I said, to nobody.', hold: 3.8 }, { text: 'Nobody was run off their feet.', hold: 3.2 }],
      after: [{ text: 'There was a red lemonade on the counter, with a straw in it.', hold: 4.6 }, { text: 'And a bowl on the floor, for himself.', hold: 3.6 }],
    },
    sit: [{ text: 'Bosun lay down as if he had a tab here.', hold: 4.0 }],
    portraits: [
      {
        name: 'Josie Breen, keeper of the Landing Light',
        before: [{ text: "She has a kettle in her hand. For her portrait.", hold: 4.0 }],
        after: [{ text: 'I think I know what the water was for, Josie.', hold: 3.8 }, { text: 'It gave you somewhere to stand.', hold: 3.6 }],
      },
      {
        name: 'Peg Gannon, keeper of the Blind Light',
        before: [{ text: "She's the only one not looking at the camera.", hold: 3.6 }, { text: "She's listening to it.", hold: 3.0 }],
        after: [{ text: 'Twelve steps from the door to Peg. I did it with my eyes shut.', hold: 4.6 }, { text: "Thirteen. There's a stool.", hold: 3.2 }],
      },
      {
        name: "Matthias Holm, keeper of the Norwegian's Light",
        before: [{ text: 'He looks like a man told to smile in his second language.', hold: 4.6 }],
        after: [{ text: 'It sounds like a cow who is sorry, I told him.', hold: 4.0 }, { text: "I'd swear the corner of his mouth moved.", hold: 3.8 }],
      },
      {
        name: 'Fintan Moy, keeper of the Glass Light',
        before: [{ text: 'His is the only frame with clean glass in it.', hold: 4.0 }],
        after: [{ text: 'Eleven broken lamp glasses, and he looks proud of every one.', hold: 4.6 }],
      },
      {
        name: 'Bríd Lacey, keeper of the Singing Light',
        before: [{ text: "She's blurred. She must have been singing.", hold: 4.0 }],
        after: [{ text: 'I told her again, in case the wind had it the first time.', hold: 4.4 }, { text: 'You were right to send her.', hold: 4.0 }],
      },
    ],
    more: {
      early: [
        [{ text: "It wasn't locked.", hold: 2.4 }, { text: "There's a fire down, and nobody at it.", hold: 3.4 }],
        [{ text: 'Only me, I said.', hold: 2.6 }, { text: 'The clock carried on.', hold: 2.8 }],
      ],
      again: [
        [{ text: "There's a chair pulled out that wasn't, the last time.", hold: 4.2 }],
        [{ text: 'Five glasses on the table, and one of them still settling.', hold: 4.4 }],
      ],
      enterAfter: [
        [{ text: "They didn't stop when I came in.", hold: 3.2 }, { text: 'I think that makes me a local.', hold: 3.4 }],
        [{ text: 'Somebody moved over.', hold: 2.8 }, { text: "I didn't see who. There was just more bench.", hold: 3.8 }],
        [{ text: 'Shut the door, somebody said, you were not born in a field.', hold: 4.4 }, { text: 'Bosun was, in fairness.', hold: 3.0 }],
      ],
      leaveEarly: [
        [{ text: 'I said goodnight to the room.', hold: 3.0 }, { text: "You do, whether there's anybody in it or not.", hold: 3.8 }],
      ],
      leave: [
        [{ text: 'I said goodnight to the room.', hold: 3.0 }, { text: "You do, whether there's anybody in it or not.", hold: 3.8 }],
      ],
      leaveAfter: [
        [{ text: 'Safe home, somebody said.', hold: 3.2 }, { text: 'I am, I said.', hold: 3.8 }],
        [{ text: 'It takes four goodbyes to get out of here.', hold: 3.6 }, { text: "Bosun had to say his twice.", hold: 3.2 }],
      ],
      map: [
        [{ text: 'You are here, it says, with an arrow.', hold: 3.6 }, { text: 'And under that, in smaller letters: good.', hold: 4.0 }],
        [{ text: 'No two maps of this place agree.', hold: 3.2 }, { text: 'This is the only one with the good blackberries on it.', hold: 4.2 }],
      ],
      dresser: [
        [{ text: "There isn't a plate here that hasn't been glued.", hold: 3.8 }, { text: "There isn't one been thrown out, either.", hold: 3.6 }],
      ],
      fire: [
        [{ text: "Somebody has put a fresh sod on. It hasn't even caught.", hold: 4.4 }],
        [{ text: 'It goes into your coat and it never comes out.', hold: 3.8 }, { text: 'After that, anybody could tell you where you were from.', hold: 4.2 }],
      ],
      barBefore: [
        [{ text: "The counter's still wet from the cloth.", hold: 3.6 }, { text: 'I waited my turn. It seemed only manners.', hold: 3.8 }],
        [{ text: "Is anybody serving? I said.", hold: 2.8 }, { text: 'Bosun put his paws up on the bar. He was not.', hold: 4.0 }],
      ],
      barAfter: [
        [{ text: "Another one. I said I'd no money on me.", hold: 3.6 }, { text: 'The till opened, and shut again. I think that was a no.', hold: 4.4 }],
      ],
      sit: [
        [{ text: "There's a dip in the seat, at the warm end. It's a small one.", hold: 4.4 }, { text: 'I sat beside it.', hold: 3.2 }],
      ],
      sitAfter: [
        [{ text: 'The warm end was free. In a full pub.', hold: 3.8 }, { text: "I'd say it's been free a good while.", hold: 3.8 }],
        [{ text: 'Bosun is asleep on five pairs of feet.', hold: 3.8 }, { text: 'I can only see mine.', hold: 3.2 }],
      ],
      nail: {
        before: [{ text: "There's a sixth nail, down low. Nothing on it.", hold: 4.0 }, { text: "They've dusted it, though.", hold: 3.2 }],
        after: [{ text: "I'd had a photograph of Gran in my coat the whole way.", hold: 4.4 }, { text: 'It fits the nail.', hold: 4.6 }],
      },
    },
  },

  // Small things she notices on the way. Each is said once, and none of them matters, which is why they are here.
  asides: {
    afloat: [
      [{ text: 'You go forwards by looking back.', hold: 3.2 }, { text: 'I never saw the sense in it until now.', hold: 3.5 }],
      [{ text: "There's only a bit of canvas between me and the whole sea.", hold: 4.3 }, { text: "I'm not going to think about it.", hold: 3.0 }],
    ],
    offshore: [
      [{ text: 'From out here you could put the whole place in your pocket.', hold: 4.6 }],
      [{ text: "It's a different island from the sea.", hold: 3.0 }, { text: "It looks like it's waiting for somebody.", hold: 3.6 }],
    ],
    shark: [
      [{ text: "That's a basking shark. He's longer than the boat.", hold: 4.0 }, { text: 'He only eats soup. I keep telling Bosun.', hold: 3.6 }],
      [{ text: 'He went by with his mouth open,', hold: 3.0 }, { text: 'like somebody trying to remember a name.', hold: 3.6 }],
    ],
    seals: [
      [{ text: 'Gran said seals were people who went home by sea.', hold: 4.3 }, { text: 'I waved, in case.', hold: 2.8 }],
      [{ text: 'The seals are following us.', hold: 3.0 }, { text: 'Nobody tell them there are no fish.', hold: 3.3 }],
    ],
    album: [
      [{ text: 'Got you.', hold: 2.0 }, { text: 'Now they will have to believe me.', hold: 3.2 }],
      [{ text: 'One for the album.', hold: 2.4 }, { text: 'Bosun would like it known he was sitting very still.', hold: 4.3 }],
    ],
    albumFull: [
      [{ text: "That's every one of them.", hold: 2.8 }, { text: 'And only a small bit of my thumb.', hold: 3.2 }],
    ],
    wreck: [
      [{ text: "There's a lantern hung up in her ribs.", hold: 3.8 }, { text: 'Nobody does that for just any boat.', hold: 3.3 }],
      [{ text: 'In at one end and out at the other.', hold: 3.3 }, { text: 'Boats are meant to be harder to walk through.', hold: 4.3 }],
      [{ text: 'I said sorry to it. Out loud. To a boat.', hold: 3.8 }],
    ],
    sheep: [
      [{ text: 'Bosun says he could take them.', hold: 3.3 }, { text: 'He has said that about every sheep he ever met.', hold: 4.3 }],
      [{ text: 'I said good morning. One of them thought about it.', hold: 4.3 }],
    ],
    seal: [
      [{ text: 'It looked at me the way Gran looked at shop-bought bread.', hold: 4.8 }],
      [{ text: 'A seal is a wet dog with no responsibilities.', hold: 4.3 }, { text: "Bosun can't stand it.", hold: 3.0 }],
    ],
    hare: [
      [{ text: 'Bosun saw the hare. The hare saw Bosun last Tuesday.', hold: 4.8 }],
      [{ text: "He won't catch it.", hold: 3.0 }, { text: 'He only wants it to know he thought about it.', hold: 4.3 }],
    ],
    puffin: [
      [{ text: 'Dressed for a wedding, and not sure about the groom.', hold: 4.8 }],
      [{ text: 'All that face, and it only uses it for eels.', hold: 3.8 }],
    ],
    dolphin: [
      [{ text: "Showing off. I'd be exactly the same.", hold: 3.8 }],
      [{ text: 'I looked round to see if anyone was watching.', hold: 4.3 }, { text: 'Then I waved.', hold: 3.0 }],
    ],
    whale: [
      [{ text: "I'd love to tell you I said something. I said, oh.", hold: 4.3 }],
      [{ text: 'You feel it in your ribs first. Then you remember to look.', hold: 4.8 }],
    ],
    heather: [
      [{ text: 'So it had colours all along.', hold: 3.0 }, { text: 'It was keeping them for after.', hold: 3.3 }],
      [{ text: "Sun. I'd forgotten it did that.", hold: 3.3 }],
    ],
    high: [
      [{ text: 'Nobody who knows me will believe this.', hold: 3.8 }, { text: "And Bosun won't tell them.", hold: 3.0 }],
      [{ text: "Gran wouldn't go up a stepladder. Sorry, Gran.", hold: 4.3 }],
    ],
    swim: [
      [{ text: "It's grand once you can't feel anything.", hold: 3.8 }],
      [{ text: 'Bosun thinks we might have talked about this first.', hold: 4.3 }],
    ],
    rainbow: [
      [{ text: 'Gran walked to the end of one once. She said it was worth it for the walk.', hold: 5 }],
      [{ text: "Bosun can't see what I'm pointing at. He's very happy for me.", hold: 4.8 }],
    ],
    rain: [
      [{ text: "It's coming in sideways, to save me looking up.", hold: 4.3 }],
      [{ text: "My coat gave up about an hour ago. I don't blame it.", hold: 4.8 }],
      [{ text: "There's rain, and then there's whatever this is.", hold: 4.3 }],
    ],
    idle: [
      [{ text: "Bosun has sat down in a way that's meant to be noticed.", hold: 4.8 }],
      [{ text: 'He looks at me. He looks at the hill. He looks at me.', hold: 4.8 }],
      [{ text: 'I was only looking.', hold: 3.0 }, { text: 'Bosun has never been only looking in his life.', hold: 4.3 }],
    ],
    dusk: [
      [{ text: 'Four of them behind me now.', hold: 3.0 }, { text: 'I keep turning round to count.', hold: 3.3 }],
      [{ text: "It's a long way up in the dark.", hold: 3.3 }, { text: "It's a good deal less dark than it was.", hold: 3.8 }],
    ],
    wall: [
      [{ text: 'Somebody carried every one of these stones.', hold: 3.8 }, { text: "I'm only standing on them.", hold: 3.0 }],
      [{ text: 'No mortar in it at all. It has stayed up out of stubbornness.', hold: 5.3 }],
    ],
    fire: [
      [{ text: 'I stood there until my knees came back.', hold: 3.8 }],
      [{ text: 'Bosun has taken the good side.', hold: 3.3 }, { text: 'There is only ever one good side.', hold: 3.3 }],
    ],
    thorn: [
      [{ text: 'You tie on a ribbon and ask for one thing.', hold: 3.8 }, { text: "I hadn't a ribbon with me, so I just asked.", hold: 3.8 }],
      [{ text: 'You never cut a thorn like that.', hold: 3.3 }, { text: "You don't even say you thought about it.", hold: 3.8 }],
      [{ text: 'Every ribbon is somebody wanting something.', hold: 3.8 }, { text: "I've never seen wanting look so well.", hold: 3.8 }],
    ],
    ride: [
      [{ text: 'Nobody asked the pony. The pony wants that noted.', hold: 4.3 }],
      [{ text: 'Gran said never sit on anything with its own opinions.', hold: 4.8 }, { text: "Then she'd wink.", hold: 3.0 }],
      [{ text: "It's a sofa with a grudge.", hold: 3.0 }, { text: 'I love it already.', hold: 3.0 }],
    ],
    gallop: [
      [{ text: 'Oh.', hold: 3.0 }, { text: "Oh, that's what they're for.", hold: 3.0 }],
      [{ text: "I've stopped steering.", hold: 3.0 }, { text: "I think we both know who's in charge.", hold: 3.8 }],
      [{ text: 'Bosun is running with his whole face.', hold: 3.8 }],
    ],
    pony: [
      [{ text: 'They looked up, all of them at once,', hold: 3.3 }, { text: 'like a kitchen when a stranger walks in.', hold: 3.8 }],
      [{ text: "Somebody's great-great-granny let these go.", hold: 3.8 }, { text: 'They never came back to complain.', hold: 3.3 }],
    ],
    stag: [
      [{ text: "He's shouting at the whole island.", hold: 3.3 }, { text: 'The island is letting him finish.', hold: 3.3 }],
      [{ text: 'All that hat, and nowhere to hang it.', hold: 3.8 }],
    ],
    deer: [
      [{ text: 'One of them said a word, and then there were none of them.', hold: 4.8 }],
      [{ text: 'I only breathed.', hold: 3.0 }, { text: 'Apparently I breathe like a wolf.', hold: 3.3 }],
    ],
    pitch: [
      [{ text: 'Five keepers on this island, and they built a pitch for fifteen.', hold: 4.8 }, { text: 'Somebody was always hopeful.', hold: 3.0 }],
      [{ text: 'The posts are painted.', hold: 2.6 }, { text: 'The house had no roof, but the posts are painted.', hold: 4.0 }],
    ],
    point: [[{ text: 'Over the black spot.', hold: 2.6 }, { text: 'And for once, somebody saw.', hold: 2.8 }]],
    two: [[{ text: 'From out there!', hold: 2.2 }, { text: 'Even the gulls went quiet.', hold: 3.0 }]],
    goal: [[{ text: 'Three points!', hold: 2.2 }, { text: 'Bosun is looking into it.', hold: 3.0 }]],
    wide: [[{ text: 'The wind took it.', hold: 2.6 }, { text: 'It was definitely the wind.', hold: 3.0 }]],
    saved: [[{ text: "He's a sheepdog.", hold: 2.4 }, { text: "He thinks it's a very small sheep.", hold: 3.2 }]],
    goat: [
      [{ text: "Gran said the púca could turn itself into a goat.", hold: 3.8 }, { text: 'It has the eyes for it.', hold: 2.8 }],
      [{ text: "There's no path up there.", hold: 3.0 }, { text: 'Nobody has told the goat.', hold: 3.0 }],
      [{ text: "It has the priest's beard, and his way of looking at you.", hold: 5.3 }],
    ],
    fox: [
      [{ text: 'Madra rua, Gran called him. The red dog.', hold: 3.8 }, { text: "Don't tell Bosun they're related.", hold: 3.2 }],
      [{ text: 'A fox. He looked at Bosun.', hold: 3.0 }, { text: 'Bosun looked at something else.', hold: 3.3 }],
      [{ text: 'Just going home, the fox said, with his whole back.', hold: 4.3 }],
    ],
    eagle: [
      [{ text: 'I thought it was a door, up there, flying.', hold: 3.8 }],
      [{ text: "That's the size of a bird when nobody has told it no.", hold: 4.8 }],
    ],
    owl: [
      [{ text: 'Scréachóg reilige, Gran called them. The graveyard screecher.', hold: 4.6 }, { text: "She wasn't trying to help.", hold: 3.0 }],
      [{ text: 'That was an owl. It was only an owl.', hold: 3.3 }, { text: "I'm telling Bosun, not me.", hold: 3.0 }],
      [{ text: "If I made a noise like that, I'd hunt at night too.", hold: 4.3 }],
    ],
    otter: [
      [{ text: 'Dobharchú, Gran called them. The water hound.', hold: 4.3 }, { text: 'Bosun says there is only the one dog on this island.', hold: 4.3 }],
      [{ text: 'An otter. He had a fish, and somewhere to be.', hold: 4.3 }],
      [{ text: 'He looked at me the way you look at rain.', hold: 3.8 }],
    ],
    swallow: [
      [{ text: 'All the way to Africa, and back to the same door.', hold: 4.3 }, { text: 'And no luggage.', hold: 2.8 }],
      [{ text: 'Swallows. They fly like somebody signing their name.', hold: 4.6 }],
    ],
    grove: [
      [{ text: 'Trees. They all lean the one way,', hold: 3.3 }, { text: 'like people listening at a wall.', hold: 3.3 }],
      [{ text: "It's quieter in here.", hold: 3.0 }, { text: 'The wind has to ask.', hold: 3.0 }],
    ],
    tau: [
      [{ text: 'A cross with no top to it. There is one like it on Tory.', hold: 4.6 }, { text: 'The fishermen say a prayer at that one, going out.', hold: 4.0 }],
      [{ text: "It's a T. Bosun thinks it's a post.", hold: 3.6 }, { text: 'I had to have a word with him.', hold: 3.0 }],
    ],
    turf: [
      [{ text: 'You stand the sods up against each other, and the wind goes through.', hold: 4.8 }, { text: 'They look like people telling secrets.', hold: 3.4 }],
      [{ text: 'You lift every sod of it by hand, and then you do it again.', hold: 4.6 }, { text: "Gran said it warms you before you ever light it.", hold: 3.8 }],
    ],
    tower: [
      [{ text: 'Cloigtheach, Gran called it. The bell house.', hold: 4.0 }, { text: 'There is no bell, and not much house.', hold: 3.4 }],
      [{ text: 'They put the door up there, out of reach.', hold: 3.6 }, { text: 'Then somebody left a ladder.', hold: 3.0 }],
    ],
    grave: [
      [{ text: 'M. Friel. He would have said the M was plenty.', hold: 4.2 }, { text: 'Sixty years he minded this field. It can mind him now.', hold: 4.4 }],
      [{ text: 'They put him in his own field, with his back to his own wall.', hold: 4.4 }, { text: 'Nobody will move him off it now.', hold: 3.2 }],
    ],
  },

  weekly: {
    pitch: [
      [{ text: 'Eight people on this island, and a pitch for fifteen.', hold: 4.3 }, { text: 'Somebody was always hopeful.', hold: 3.0 }],
      [{ text: 'The posts are painted.', hold: 2.6 }, { text: 'Half the houses have no roof, but the posts are painted.', hold: 4.3 }],
    ],
  },

  race: {
    ready: [{ text: 'They used to race the whole strand, and the tide was the referee.', hold: 4.6 }, { text: 'Hold on to the mane. Not the ears.', hold: 3.2 }],
    won: [{ text: 'First!', hold: 2.0 }, { text: "The pony did the running. I'd like it known I did the steering.", hold: 4.6 }],
    lost: [{ text: "We weren't last.", hold: 2.6 }, { text: 'We were giving the others something to look back at.', hold: 4.0 }],
  },

  trial: {
    penned: [{ text: 'Five in, and the gate shut.', hold: 2.8 }, { text: 'Bosun would like to do it again. Bosun would like to do it forever.', hold: 4.6 }],
    late: [{ text: 'Time.', hold: 1.8 }, { text: 'The sheep say it was a lovely walk.', hold: 3.4 }],
  },

  lir,

  tune: (rng: Rng) => [...rng.pick(TUNES)],
};
