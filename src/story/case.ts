/*
 * The far field: Manus Friel's murder, in the middle of the week, and the night she is hunted for it. What happened, and which clue shows
 * what, is in CASE.md in the shared folder. src/saga plays it.
 *
 * It has to be fair. Everything that hangs Condy Boyce is said or shown to the player before anybody asks her for it, and some of it twice:
 * his hands, his bed, and what he has been buying, on Tuesday; the clean coat and the handwriting on Wednesday. His four blue
 * fingers are seen first on Packie's coat, in the fog, in perils.ts.
 *
 * Why the paper with her name on it was left where it was: by the Succession Act of 1965, section 120, whoever is guilty of a murder can take
 * nothing under the dead person's will. With her convicted, the field would go to whoever held the next best paper.
 */
import type { Mood, StoryLine } from '../core/types';
import type { Chapter, Clue, If } from '../saga/types';

const line = (text: string, who?: string): StoryLine => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10, ...(who ? { who } : {}) });
/** What is on their face from here on, until they think of something else. */
const felt = (mood: Mood, l: string | StoryLine): StoryLine => ({ ...(typeof l === 'string' ? line(l) : l), mood });
const say = (...texts: (string | StoryLine)[]) => texts.map((t) => (typeof t === 'string' ? line(t) : t));
const you = (text: string) => line(text, 'You');
const law = (text: string) => line(text, 'The sergeant');
const condy = (text: string) => line(text, 'Condy');
const guard = (text: string) => line(text, 'A guard');
const when = (marks: Record<string, StoryLine[]>, otherwise: StoryLine[]): If => ({ marks, else: otherwise });

export const clues: readonly Clue[] = [
  { id: 'moss', name: 'The mossy stone', note: 'The moss was underneath. Stones grow it on top. Somebody carried this one here.' },
  { id: 'raddle', name: 'The blue marks', note: "Four fingers, in blue, on his shoulder. The coat was clean on Wednesday evening. Packie's raddle is red." },
  { id: 'docket', name: 'The torn docket', note: 'Half of it, in his fist. It says he sold the far field. It is signed with an X.' },
  { id: 'stick', name: "Packie's stick", note: "It was leaning on Manus's side of the wall. They had not spoken in nine years." },
  { id: 'hand', name: 'His handwriting', note: 'Colm carried his letters for thirty years. Manus never signed with an X in his life.' },
  { id: 'sworn', name: "Condy's statement", note: 'He swore he saw me above the far field, with a light, at two in the morning.' },
  { id: 'tape', name: "Ingrid's tape", note: 'Ten past two in the morning. The corncrake stops. An engine comes in to the strand.' },
  { id: 'keel', name: 'The mark of a keel', note: 'High on the strand, above the weed. Only the top of the tide would float a boat there.' },
];

/** Thursday. He asked her to come up in the morning. */
/** The first minute in the cell, with the door shut. */
export const shutIn = say(felt('afraid', 'He turned the key twice.'), felt('grieving', 'I had known them all since Monday. That was the whole of who knew me.'));

export const field: Chapter = {
  id: 'field', day: 'Déardaoin', title: 'The Far Field', irish: 'An pháirc thall', who: 'manus', hour: 0.3,
  steps: [
    { do: 'gather', at: 'farfield', who: { manus: 'lie' } },
    {
      do: 'go', to: 'farfield', goal: 'Go up to the far field. Manus is expecting you', near: 230,
      way: [
        say('The far field. The morning. Bring the dog. I have it here in his writing.'),
        say("There's no smoke from his side of the hill. He said he had to shave."),
        say('I know that wall. That is where the lantern went out on Monday.', 'Bosun has gone on ahead. He is not barking.'),
      ],
      // Five, in this order, for each has its own picture: the knot, going in to him and Bosun, her kneeling, his coat, her face.
      lines: say(felt('grieving', 'A very small, tidy knot. Oh. It was him.'), 'Bosun was there before me. He was lying down beside him.', 'I said his name. I said it the way you would to somebody asleep.', felt('grieving', 'He had his good coat on.'), felt('grieving', 'I had his whistle in my pocket. He wanted it back for Friday.')),
    },
    {
      do: 'search', at: 'farfield', goal: 'Something is wrong here. Look at what is lying round Manus',
      finds: [
        { clue: 'moss', act: 'Lift the stone', lines: say('The moss is on the under side. Stones grow it on top.', 'And there is no gap in the wall where it came out.') },
        { clue: 'raddle', act: 'Look at his coat', lines: say('Blue, on the shoulder. Four fingers of it.', 'He brushed that coat last evening. There was not a mark on it.') },
        { clue: 'docket', act: 'Look in his hand', lines: say('Half a docket. He would not let go of it.', '"...my share in the far field, sold." And where his name should be, an X.') },
        { clue: 'stick', act: 'Look at the stick', lines: say("That's Packie's stick. And that's Manus's side of the wall.", 'Nine years, they have not spoken.') },
      ],
      done: say('That wall never fell on him. I went back and picked up the stone again, to be sure.'),
    },
    { do: 'gather', at: 'farfield', who: { manus: 'lie', sergeant: 'stand' }, storm: 0.1 },
    {
      do: 'talk', to: 'sergeant', goal: 'There is somebody behind you. Turn round',
      lines: [
        line('Put that down, now, like a good woman.', 'A man behind you'),
        felt('grieving', you('He is dead.')),
        felt('shut', line('He is. I can see that from here. I can see you from here as well.')),
        felt('worried', you('The moss is on the wrong side.')),
        line('Is it.'),
        line('Somebody rang the barracks before it was bright. A man.'), line('He said there was murder done on Inishfan, and he hung up.'),
        line("You'd be the woman that came on Monday."),
        felt('worried', line("I'm going to ask you to come down the hill with me. You could say no. I would sooner you didn't.")),
      ],
      last: [felt('grieving', you('Bosun would not get up. I had to ask him twice.'))],
    },
    {
      do: 'question',
      opening: [
        line("Delia sent up tea. She sent it twice. She thinks I'm starving you."),
        line("Mulhern is my name. I've forty miles of coast and a bad back."),
        line("You're not obliged to say anything. Whatever you do say, I'll write down."), line('It can be read out after. Do you understand me?'),
        you('Yes.'),
        line("That's the first thing written down."),
      ],
      asks: [
        {
          lines: say('This is his whistle. It was in your pocket. How did you know the man?'),
          replies: [
            { say: 'He saved my life last evening.', weight: 0, then: say("He did. Sorcha told me, and she had to stop twice.", "I've known a man killed for a field, and a man killed for a cow.", felt('grieving', 'I never knew one killed for coming out in a boat.')) },
            { say: 'Hardly at all.', weight: 1, then: say("Hardly. That's a word with a lot of room in it.", 'He rowed out to the tide race for you, with one arm. I would call that an introduction.') },
            { say: 'I never met him.', weight: 3, mark: 'lied-met', then: say('He took you and Sorcha off the tide race last evening. Nóra Coyle counted the three of you in.', felt('shut', "I'll put a small mark beside that.")) },
          ],
        },
        {
          lines: say('What were you doing with the stone?'),
          replies: [
            { say: 'Looking at the moss.', weight: 0, then: say('The moss.', "Thirty years at this. I never had to spell moss before.") },
            { say: 'I thought it fell on him.', weight: 1, then: say("And did it? You'd told me about the moss before I had my cap off.") },
            { say: 'What stone?', weight: 3, mark: 'lied-stone', then: say('The one you put down when I asked you to.', 'Another small mark.') },
          ],
        },
        {
          lines: say(
            'This was in his pocket.', '"I leave the far field to the people of Una, that was taken from this island as a child."',
            "That's you. There's nobody else it could be.",
            'Did you know about it?',
          ),
          replies: [
            { say: 'No.', weight: 0, then: say(felt('shut', "No. That's what you'd say if you didn't. It's a pity it is what you'd say if you did.")) },
            { say: 'He said he had something to show me.', weight: 1, then: say('So you knew there was something.') },
            { say: 'What would I want with a field?', weight: 2, then: say('People have been killed on this coast over the gap in one.') },
          ],
        },
        {
          lines: say(
            "I have to tell you how the law stands. If you did this, you can't have the field.", 'Nobody gets left a thing by a person they killed.',
            felt('worried', 'Then it goes to whoever has the next best paper. And there is a man with a paper.'),
            'He has sworn a statement as well.', '"I, Condy Boyce, dealer, saw that woman above the far field at two in the morning."',
            '"She had a light, and the dog with her."',
            felt('shut', 'Where were you at two in the morning?'),
          ),
          clue: 'sworn',
          replies: [
            { say: 'Asleep.', weight: 0, then: say('Can anybody say so?', "The dog can't make a statement. I looked it up once.") },
            { say: "I don't know. I had no clock.", weight: 1, then: say(felt('shut', 'He had one.')) },
            { say: 'Out for a walk.', weight: 3, mark: 'lied-walk', then: say('Were you.', "If that's true, you're in trouble. And if it isn't, I don't know why you'd say it.") },
          ],
        },
        {
          lines: say(
            "And I've a witness who is honest. Tadhg Breen says you're a great person for going out at night.",
            'He saw you from his window on Monday, with no light, going up to the far field.', 'You were getting down behind things.',
            'He thought it would help you.',
          ),
          replies: [
            { say: 'I was following a man with a lantern.', weight: 0, then: say('What man?', felt('worried', "Him. I see. I was afraid you'd say that.")) },
            { say: 'I was walking the dog.', weight: 1, then: say('Behind a wall. On your hands and knees.', 'He says the dog was better at it.') },
            { say: 'It was not me.', weight: 3, mark: 'lied-hill', then: say('He knew you by the dog.', 'Another small mark.') },
          ],
        },
        {
          lines: say('A week ago nobody here had heard of you. Why would I believe you?'),
          replies: [
            { say: "You don't have to. Look at the moss.", weight: 0, then: say("I did. When you were getting your coat. I'm not saying what I saw.") },
            { say: 'Ask anybody on the island.', weight: 0, then: say("They've known you since Monday.", 'I will, though. I will ask them.') },
            { say: "Because I'm Una's.", weight: 1, then: say("That's what it says on the paper. That's what has me worried.") },
          ],
        },
      ],
      straight: say(
        felt('worried', "I'll tell you what is bothering me. The ones that did it have better answers."),
        "But I've a dead man, and a stone, and your name on his field. I can't write down that I'm bothered.",
      ),
      crooked: say(
        "You've told me things in here that were not so. I've a small mark beside each of them.",
        "People tell lies when they're frightened. I know that. A judge won't have met you.",
      ),
      confess: [
        {
          who: 'packie', lines: [
            felt('grieving', line('It was me, Sergeant. Nine years I have wanted to hit that man.')),
            law('What did you hit him with, Packie?'),
            line('What have you down?'),
            law('A stone.'),
            line('It was a stone.'),
          ],
        },
        {
          who: 'delia', lines: [
            line("Don't mind him. He couldn't hit the floor if he fell on it. It was me. I poisoned him."),
            law('He was hit on the head, Delia.'),
            line('It was one of my scones.'),
          ],
        },
        {
          who: 'tadhg', lines: [
            line('It was me. I ran up, and I did it, and I ran home. Nobody saw me, because I am the fastest.'),
            law('Does your mother know you did it?'),
            line("She's out there. She's next."),
          ],
        },
        {
          who: 'sorcha', lines: [
            line("He's nine, he was in his bed. It was me. I did it with the hammer."),
            law('He took you out of the sea last evening, Sorcha.'),
            felt('grieving', line('He did. I was mortified.')),
            law('It was a stone.'),
            line("I started with the hammer. I finished with the stone. I can't leave a thing half done."),
          ],
        },
        {
          who: 'grainne', lines: [
            line('Me. He gave a penalty against me.'),
            law('When was this?'),
            line('Nineteen seventy-four.'),
            law('And you did it last night.'),
            line('It was never a penalty.'),
          ],
        },
        {
          who: 'ingrid', lines: [
            line('I did it. I have the time written down.'),
            line('I told him that if he mowed the corner where the bird is, I would kill him. There were witnesses.'),
            law('And did he mow it?'),
            line('No. I went up to look, today. He went all round it. He left the whole corner standing.'),
            felt('grieving', line('He did not tell me. I had not said thank you.')),
          ],
        },
        {
          who: 'colm', lines: [
            line('It was me. Put down that it was me.'),
            law('Why, Colm?'),
            felt('worried', line("I have a letter that belongs to somebody. I've had it since the spring.")), line("I haven't the nerve to hand it to them."),
            law("That isn't murder."),
            line("It's worse. I'm the postman."),
          ],
        },
        {
          who: 'nora', lines: [
            law('Sit down, Nóra.'),
            line("I'll stand."),
            felt('shut', line('When I was ten, they took a child off this island in the dark. I sat down when I was told to.')),
            line("I've been sitting down for sixty years."),
            felt('grieving', line('Nobody ever came back to tell me was she alive.')),
            felt('angry', line("That one belongs to her. You're not taking her off in the dark as well. Write down that it was me.")),
          ],
        },
      ],
      last: [
        law("That's eight."),
        felt('warm', law("I've one dead man, and eight people who killed him, and no two of them agree what with.")),
        law('When did you say you came here?'),
        you('Monday.'),
        law('Monday.'),
        law('I have to do it right.'),
        law("You can hold on to his whistle. There's a match to be started with it, whoever starts it."),
        law('There are four guards on the pier, and it is a wet night.'),
        law("There's a blanket. Don't mind that door, it sticks. It was always a bad door."),
        felt('worried', law('The boat is coming for you at first light.')),
      ],
    },
  ],
};

/** That night, and the dawn after it. */
export const run: Chapter = {
  id: 'run', day: 'Oíche Déardaoin', title: 'The Eighth House', irish: 'An t-ochtú teach', who: 'sergeant', hour: 0.95,
  steps: [
    { do: 'scene', id: 'cell' },
    {
      do: 'search', at: 'cell', goal: 'Look round the lock-up',
      finds: [
        { spot: 'wall', act: 'Read the wall', lines: say('Names, all the way down. "M. Friel, 1931. For singing."', 'He even scratched beautifully.') },
        { spot: 'bunk', act: 'Look at the bunk', lines: say("A blanket, and a cup of tea with three sugars. That's Delia.", "There's a scone as well. After what she said, I left it.") },
        { spot: 'window', act: 'Look out', lines: say('Bosun is out there in the rain. I told him to go home.', 'He looked at me as if this was it.') },
        { spot: 'door', act: 'Push the door', lines: say('I pushed it, and I pulled it, and I leaned on it.', 'It sticks. He was right about that.') },
      ],
      done: say('It was somebody who had to have that field. It was somebody who was here at two in the morning.', 'There is somebody at the window.'),
    },
    { do: 'gather', at: 'cell-under', who: { colm: 'stand' } },
    {
      do: 'talk', to: 'colm', goal: 'Colm is at the window. Go over to him', clue: 'hand',
      lines: [
        line("Keep your voice down. I'm delivering."),
        line('The sergeant showed me the docket, and asked me was that his mark. An X.'),
        line('Manus Friel had the best hand on this coast.'), line('He wrote to the newspaper about a comma. They printed him, and they fixed it.'),
        line('Thirty years I carried his letters. I used to read the envelopes, for company.'), felt('angry', line('He never made an X in his life.')),
        felt('calm', you('Then somebody else made it.')),
        line("Somebody who didn't know him. That rules out all of us."),
        felt('shut', line("I was out myself that night. I was on the pier at midnight. I can't tell you why. It wasn't that.")),
      ],
      last: say("There's a person here who says he has a plan."),
    },
    { do: 'gather', at: 'cell-under', who: { tadhg: 'stand' } },
    {
      do: 'talk', to: 'tadhg', goal: 'Now Tadhg is at the window. Hear his plan',
      lines: [
        line("It's a very good plan. It has three stages."),
        line('Stage one, you get out. Stage two, you go to Ingrid.'),
        line('She has the whole night on a tape. She has every night. She does it for the bird.'),
        you('What is stage three?'),
        line("I'm not let do stage three."),
        you('How do I get out, Tadhg?'),
        line('I thought you would have that done.'),
        line('The guards have torches. If you get down in the long grass, they walk past you.'), line('I do it when it is time for my bath.'),
        line('And if you whistle, Bosun barks somewhere else, and they all run over there.'), line('I told him the plan. He was listening.'),
      ],
      last: say(felt('warm', 'Everybody else is to stay in bed. They are all at their windows.')),
    },
    {
      do: 'go', to: 'cell-door', goal: 'Try the cell door. Lift it, as the card said', act: 'Lift it',
      lines: say('Lift it, and it will let you in.', 'It works from this side as well.'),
    },
    { do: 'scene', id: 'out' },
    {
      do: 'chase', to: 'ingrid-door', heat: 0, goal: "Get to Ingrid's house, and don't be seen", how: 'Stay out of the light. Get down in long grass, and keep behind walls. Whistle, and Bosun will draw them off.',
      caught: [
        [guard('Got you. Now stand there till I get my breath.'), guard('I said stand there.')],
        [guard('Hands where I can see them! And the other two!'), you('That is the dog.')],
        [guard('I have her. Martin, I have her. Have you her?'), guard('I thought you had her.')],
        [guard("Would you not run on the road, at least? These are new boots.")],
      ],
      good: say('One of them stopped as close as you are to me. He said good night to a gatepost.'),
      poor: say('They had me, and then they had not. I think they were as surprised as I was.'),
    },
    { do: 'gather', at: 'ingrid-door', who: { ingrid: 'stand' }, hour: 0.14, storm: 0 },
    {
      do: 'talk', to: 'ingrid', goal: 'Knock at Ingrid\u2019s door',
      lines: [
        line('Good. You are not in prison. I have made the coffee.'),
        you('Tadhg says you have the night on a tape.'),
        line('I have every night. The corncrake, from dusk until it is bright. He is on the edge of the far field.'),
        line('I write down also the tides. On Wednesday night it was high at two, the biggest of this month.'), line('Nothing since came so far up.'),
        felt('grieving', line('I have not listened to it. After this morning I did not want to.')),
        felt('afraid', line('We will listen for him. When he stops, somebody is walking.')),
      ],
    },
    {
      do: 'tape', goal: "Listen to Ingrid's tape", how: 'Wind through the night. Stop it where something is wrong.', clue: 'tape',
      wrong: [line('That is only him. He says it twenty thousand times in a night. He has one idea.', 'Ingrid')],
      right: [
        felt('afraid', line('There. He stops.', 'Ingrid')),
        line('And that is an engine. Ten past two.', 'Ingrid'),
        you('It is not going to the pier.'),
        line('No. It goes in to the strand. Who lands on a strand, when there is a good pier?', 'Ingrid'),
        felt('worried', you('Somebody who does not want to be asked.')),
        felt('afraid', line('If I can think of the mark of a boat, he can think of it also.', 'Ingrid')), line('The boat comes for you when it is bright. Go.', 'Ingrid'),
      ],
    },
    {
      do: 'chase', to: 'keel', heat: 1, goal: 'Get to the strand, and find where the boat came in', how: 'They know you are out now. Keep low, and keep moving. It will be bright soon.',
      caught: [
        [guard("That's her! That's her, with the tail!"), you('That is the dog.')],
        [guard('The sergeant says to be polite. Stop, please.'), guard('She did not stop.')],
        [guard('I was at a dance when they rang for me. I want you to know that.')],
        [guard('Sit down on her, Martin!'), guard("I can't sit down on her, she's a visitor!")],
      ],
      good: say('Four torches, and every one of them pointing at Bosun. He never enjoyed anything so much.'),
      poor: say('I left one of them my scarf. He said thank you.'),
    },
    { do: 'scene', id: 'strand' },
    {
      do: 'search', at: 'keel', goal: 'Look along the sand for the mark of a boat',
      finds: [{ clue: 'keel', act: 'Look at the mark', lines: say('A keel. Right up here, above the weed.', 'You would only float a boat to this at the very top of the tide. That was two in the morning.') }],
      done: say('And then all the torches came on at once.'),
    },
    { do: 'gather', at: 'pier', who: { sergeant: 'stand', condy: 'stand', nora: 'stand', packie: 'stand', delia: 'stand', sorcha: 'stand', tadhg: 'stand', grainne: 'stand', colm: 'stand', ingrid: 'stand' }, hour: 0.247 },
    {
      do: 'accuse', to: 'sergeant', goal: 'Tell the sergeant who killed Manus',
      opening: [
        law("That's far enough, now. You've four guards wet to the skin."),
        felt('lying', condy("I'm sorry for your trouble, Sergeant. You would never think it to look at her.")),
        line("She was in her bed. I'd say so on a Bible.", 'Delia'),
        law('Delia, you told me you killed him with a scone.'),
        law('The boat is here. You have one minute, and I have a bad back. Who was it?'),
      ],
      ask: 'It was...',
      suspects: [
        {
          id: 'packie', name: 'Packie', wrong: [
            felt('grieving', line('Is that what you think?', 'Packie')),
            line("If I killed Manus, who would I have not to talk to?", 'Packie'),
            law('Think again. The minute is still going.'),
          ],
        },
        {
          id: 'colm', name: 'Colm', wrong: [
            felt('shut', line("I was on the pier at midnight, and I said I couldn't tell you why. I still can't.", 'Colm')),
            line("But he was the only man who ever thanked me for a bill.", 'Colm'),
            law("I've known Colm a long time. He has it in him to be late. Think again."),
          ],
        },
        {
          id: 'ingrid', name: 'Ingrid', wrong: [
            line('I said that I would kill him. I have also said it to the Minister for Fisheries.', 'Ingrid'),
            line('He left the corner. You do not kill a man who leaves the corner.', 'Ingrid'),
            law('Think again. Take your time. No, hurry.'),
          ],
        },
        { id: 'condy', name: 'Condy Boyce' },
      ],
      right: 'condy',
      named: [condy('Me? God love her. She has had a long night.'), law("Let her talk, Condy. It's her minute.")],
      claims: [
        {
          lie: "“I was at home in my bed on Wednesday night.” What shows that he wasn't?",
          says: [felt('lying', condy('I was at home in my bed on Wednesday night. I came over yesterday, at eight in the morning, for the sheep.')), condy("I'm a great man for my bed. I told her that myself.")],
          proof: ['sworn', 'tape', 'keel'],
          broken: [
            law('Somebody landed here on Wednesday night, at the top of the tide.'), felt('angry', law('And you swore to me that you saw her on the hill at two.')),
            law('And a man rang me with a murder, before anybody here had found one.'),
            law('What sort of a window have you in that bedroom?'),
            felt('worried', condy('I might have been mixed up about the time.')),
            law('You were not a bit mixed up when I was writing it down.'),
          ],
          wrong: {
            moss: [condy("Moss. She's showing you moss, Sergeant.")],
            raddle: [condy("I was marking sheep here on Tuesday. There's blue on half the island. What has it to do with where I slept?")],
            docket: [condy("That's business. A man can do business and be home for his tea.")],
            stick: [condy("That's another man's stick. Ask him where he slept.")],
            hand: [condy("I'm sure he wrote lovely. What has that to do with where I slept?")],
          },
          otherwise: [condy("I don't see what that has to do with my bed.")],
        },
        {
          lie: "“He sold me the field, and there's his mark.” What shows that he didn't?",
          says: [felt('lying', condy('All right. All right. I came over to see him, and I said nothing, because I knew how it would look.')), condy("He sold me the field. I paid him fair. That's my docket he had, and there's his mark at the bottom.")],
          proof: ['hand'],
          broken: [
            you('He never made a mark in his life.'),
            line('He wrote to the newspaper about a comma.', 'Colm'),
            line('"M. Friel, 1931, for singing." It is on the wall of your own lock-up, Sergeant.', 'Packie'), line('You could hang it in a church.', 'Packie'),
            felt('angry', law('So who made the X, Condy?')),
            felt('afraid', condy('How would I know? It was dark.')),
          ],
          wrong: {
            moss: [condy("I buy sheep, miss, and I buy land. I don't buy moss.")],
            raddle: [condy('There was blue on me, and we did business. What about it? It was a sale.')],
            docket: [condy("That's the one. That's my docket. Thank you very much.")],
            stick: [condy("That's the neighbour's stick. He wasn't selling anything.")],
            sworn: [condy('I said I saw a light. I did see a light. That does not unsell a field.')],
            tape: [condy("It's a bird. She has a tape of a bird.")],
            keel: [condy("I came in a boat. It's an island.")],
          },
          otherwise: [condy('That does not unsell a field.')],
        },
        {
          lie: "“I never laid a hand on the man.” What shows that he did?",
          says: [felt('lying', condy('He was alive when I left him. I never laid a hand on the man.')), condy('I never so much as shook hands with him.')],
          proof: ['raddle'],
          broken: [
            felt('angry', law('Take your hands out of your pockets, Mr Boyce.')),
            law('Both of them.'),
            you('Four fingers, in blue, on the shoulder of his good coat. He brushed that coat on Wednesday.'),
            felt('angry', you('You told me it never comes off.')),
          ],
          wrong: {
            moss: [condy('It was a wall. Walls fall. I am sorry for him.')],
            docket: [condy('He tore it himself. He had a temper. I left him to it.')],
            stick: [condy('There you are, now. There was somebody else at that wall.')],
            hand: [condy('So he could write. He was alive, and he could write.')],
            sworn: [condy('I told you. I saw a light, and I went home.')],
            tape: [condy("That's my engine. It wants a service. He was alive.")],
            keel: [condy('I was there. I said I was there. He was alive when I left.')],
          },
          otherwise: [condy('He was alive when I left him.')],
        },
      ],
      confess: [
        felt('angry', condy('He laughed at me.')),
        condy('I offered him twice what it was worth. He said, and what would I do then, look at the money?'),
        felt('afraid', condy('And he laughed, and he went to close the gate.')),
        condy("You were all going! By Sunday there wouldn't be a light in the place. It was only a field with nobody in it."),
        felt('grieving', line('There was somebody in it.', 'Nóra')),
        law('Condy Boyce, you are not obliged to say anything.'),
        line("He's away! He's gone for his boat!", 'Tadhg'),
        line("Let him. I have the bung of it in my pocket.", 'Sorcha'),
        law('Leave him there a minute, lads. He can think about it.'),
      ],
    },
    {
      do: 'talk', to: 'sergeant', goal: 'Go to the sergeant. He wants a word',
      lines: when({
        'lied-met': [
          line('You told me you never met him. I had a small mark beside that.'),
          you('I was frightened.'),
          felt('warm', line("I know. I'm rubbing it out.")),
          line('That door, last night.'),
          you('It sticks.'),
          felt('warm', line('It does. It was never locked.')),
          line("I wanted to see where you'd run. The guilty ones run for a boat."), line('You ran past two boats to look at a mark on a strand.'),
          you('I could have caught my death.'),
          felt('warm', line('You could. So could I. I was behind you the whole way.')),
        ],
      }, [
        line('That door, last night.'),
        you('It sticks.'),
        felt('warm', line('It does. It was never locked.')),
        line("I had eight confessions, and one person who said she didn't do it."), line('It was the first sensible thing I had heard all day.'),
        line("I wanted to see where you'd run. The guilty ones run for a boat."), line('You ran past two boats to look at a mark on a strand.'),
        you('I could have caught my death.'),
        felt('warm', line('You could. So could I. I was behind you the whole way.')),
      ]),
      last: say(
        'I saw him at the strand with his boot. Not his face.', "I'd have had a boot, and you can't put a boot in the dock.",
        "There's a doctor and a photographer coming down from Dublin.", felt('grieving', "We'll have him home to you as soon as they're done with him."),
        "And tell Delia I'm keeping hers. I'll frame it.",
      ),
    },
    { do: 'gather', at: 'farfield', who: { packie: 'stand' }, hour: 0.3 },
    {
      do: 'talk', to: 'packie', goal: 'Packie has gone up to the wall. Go to him', near: 140,
      lines: [
        felt('grieving', line("I was here on Wednesday night. Till twelve. His light was on. I didn't knock.")),
        felt('grieving', line('I only wanted to tell him it was well rowed.')),
        you('What were you doing?'),
        line('His side. When stones come down on his side, I put them back. He had a bad shoulder.'), felt('grieving', line("I do it in the dark, so he won't know.")),
        you('For how long?'),
        line('Nine years.'),
        you('Packie. When did you last mend your own side?'),
        line("Mine never falls. I say it to everybody. That's a good bit of wall."),
        felt('grieving', line("That's not my work. That's the way he turned a stone.")),
        line('Nine years.'),
      ],
      last: say(felt('grieving', 'We could have done it in the daylight.')),
    },
    {
      do: 'read', title: 'The Far Field',
      body: 'I, Manus Friel, being in good health and a better coat, leave the far field to the people of Una, that was taken from this island as a child, if any of them should ever come home to it.\n\nShe sat in front of me at school, and she let me copy.\n\nThe corner is not to be cut until the bird is finished with it.\n\nThe wall is to be kept up on both sides. I do Packie\u2019s. He is not to be told.\n\nThe thatch on Una\u2019s house is good for this winter. After that they will want a ladder. Mine is behind the turf.\n\nManus Friel\n\nWitnessed by two men who get nothing out of it:\nJ. Ward, P.P.\nT. McHugh, schoolmaster',
    },
    {
      do: 'talk', to: 'packie', goal: 'Ask Packie about the roof',
      lines: [
        you('On Monday night, that was Manus on my roof.'),
        line("It was. Since he was let up a ladder. Twice a year, and after every storm."),
        line('We all knew. Nobody was let say it to him.'),
        you('There was a lamp in the window on Sunday, before I ever came. I saw it from Maghera.'),
        felt('warm', line("That was him. He lit it every Sunday. If you asked him, he said it was for the damp.")),
        you('For sixty years.'),
        felt('grieving', line("He sat behind her at school. He was only waiting for her to turn round.")),
      ],
      last: [felt('calm', you('I followed him home, Packie. I thought he was a burglar.')), felt('warm', line('He would have been delighted.'))],
    },
  ],
};
