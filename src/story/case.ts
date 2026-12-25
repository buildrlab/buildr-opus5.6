/*
 * The far field: Manus Friel's murder, on the Thursday of the week. What happened, and which clue shows what, is in CASE.md in the shared folder.
 * src/saga plays it. PLACEHOLDER words by the lead, so that it runs: the story thread writes the real ones.
 */
import type { StoryLine } from '../core/types';
import type { Chapter, Clue } from '../saga/types';

const line = (text: string, who?: string): StoryLine => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10, ...(who ? { who } : {}) });
const say = (...texts: string[]) => texts.map((t) => line(t));
const you = (text: string) => line(text, 'You');

export const clues: readonly Clue[] = [
  { id: 'stick', name: "Packie's stick", note: 'It was lying beside him. Everybody knows whose it is.' },
  { id: 'moss', name: 'The mossy stone', note: 'The moss was underneath. Stones grow it on top. Somebody carried this one.' },
  { id: 'raddle', name: 'The blue marks', note: "Four fingers, in blue, on the shoulder of his coat. Packie's raddle is red." },
  { id: 'docket', name: 'The torn docket', note: 'Half a bill of sale, in his fist. His share in the far field, and an X for his name.' },
  { id: 'hand', name: "Manus's handwriting", note: 'Colm says he wrote a better hand than the bishop. He never made an X in his life.' },
  { id: 'sworn', name: "Condy's statement", note: 'He swore he saw me on the hill, with a light, at two in the morning.' },
  { id: 'tape', name: "Ingrid's tape", note: 'Ten past two in the morning. The corncrake stops, and an engine comes in.' },
  { id: 'keel', name: 'The mark of a keel', note: 'High on the strand, above the weed. The tide was only there in the middle of the night.' },
];

export const field: Chapter = {
  id: 'field', day: 'Déardaoin', title: 'The Far Field', irish: 'An pháirc thall', who: 'manus', hour: 0.29,
  steps: [
    { do: 'gather', at: 'farfield', who: { manus: 'lie' } },
    { do: 'go', to: 'farfield', goal: 'Manus asked you up to the far field', lines: say('Bosun was there before me. He was lying down beside him.') },
    {
      do: 'search', at: 'farfield', goal: 'Look round the field', finds: [
        { clue: 'raddle', act: 'Look at his coat', lines: say('Blue. Four fingers of it.') },
        { clue: 'docket', act: 'Open his hand', lines: say('Half a docket.') },
        { clue: 'stick', act: 'Look at the stick', lines: say("That's Packie's.") },
        { clue: 'moss', act: 'Lift the stone', lines: say('The moss is underneath.') },
      ],
    },
    { do: 'gather', at: 'farfield', who: { manus: 'lie', sergeant: 'stand' } },
    { do: 'talk', to: 'sergeant', goal: 'Somebody is behind you', lines: [line('Put that down, now, like a good woman.')] },
    {
      do: 'question', opening: [line('Name.')],
      asks: [
        { lines: [line('How long are you on the island?')], replies: [{ say: 'Since Monday.', weight: 0, then: say('Since Monday. And nobody dead on it since 1961.') }, { say: 'What does it matter?', weight: 2, then: say('It matters to me.') }] },
        { lines: [line('Who saw him last?')], replies: [{ say: 'I did. At the slip.', weight: 0, then: say('That is what they all say.') }, { say: "I couldn't tell you.", weight: 3, then: say('Three people saw you.') }] },
        { lines: [line('Mr Boyce has sworn he saw you on the hill, with a light, at two in the morning.')], clue: 'sworn', replies: [{ say: 'I was asleep.', weight: 1, then: say('Can the dog swear to it?') }, { say: 'He is a liar.', weight: 1, then: say('Then why would he bother?') }] },
      ],
      straight: say('You have an honest way of making it worse.'), crooked: say('I have stopped writing it down.'),
      confess: [
        { who: 'packie', lines: say('It was me.') }, { who: 'delia', lines: say('It was me. With a pot.') }, { who: 'tadhg', lines: say('It was me.') }, { who: 'nora', lines: say('Put down the pen. It was me.') },
      ],
      last: say('The boat is coming for you at first light.'),
    },
  ],
};

export const run: Chapter = {
  id: 'run', day: 'Oíche Déardaoin', title: 'The Lock-up', irish: 'An cillín', who: 'nora', hour: 0.95,
  steps: [
    { do: 'scene', id: 'cell' },
    { do: 'search', at: 'cell', goal: 'Look round the cell', finds: [{ spot: 'wall', act: 'Read the wall', lines: say('M. Friel, 1931, for singing.') }, { spot: 'bunk', act: 'Sit on the bunk', lines: say('It is a plank with a grudge.') }] },
    { do: 'gather', at: 'cell-under', who: { colm: 'stand' } },
    { do: 'talk', to: 'colm', goal: 'Somebody is at the window', lines: [line('He never made an X in his life.')], clue: 'hand' },
    { do: 'gather', at: 'cell-under', who: { tadhg: 'stand' } },
    { do: 'talk', to: 'tadhg', goal: 'Go back to the window', lines: [line('The door sticks. You have to lift it.')] },
    { do: 'go', to: 'cell-door', goal: 'Try the door', act: 'Lift it', lines: say('It let me out.') },
    { do: 'scene', id: 'out' },
    { do: 'chase', to: 'ingrid-door', heat: 0, goal: "Get to Ingrid's without being seen", how: 'Keep out of the light of the torches.', caught: [say('Back you go.')], good: say('Nobody saw me.'), poor: say('That was close.') },
    { do: 'gather', at: 'ingrid-door', who: { ingrid: 'stand' } },
    { do: 'talk', to: 'ingrid', goal: 'Ask Ingrid what she heard in the night', lines: [line('I did not hear it. The machine did.')] },
    { do: 'tape', goal: "Listen to Ingrid's tape", how: 'Wind through the night, and stop it where something is wrong.', wrong: say('Only the corncrake.'), right: say('He stopped. And then an engine. Ten past two.'), clue: 'tape' },
    { do: 'chase', to: 'keel', heat: 1, goal: 'Get to the strand', how: 'They are awake now.', caught: [say('Not again.')], good: say('Nobody saw me.'), poor: say('That was close.') },
    { do: 'search', at: 'keel', goal: 'Find where the engine came in', finds: [{ clue: 'keel', act: 'Look at the mark', lines: say('A keel, above the weed.') }] },
    { do: 'gather', at: 'pier', who: { sergeant: 'stand', condy: 'stand', packie: 'stand', sorcha: 'stand', ingrid: 'stand', colm: 'stand', nora: 'stand' } },
    {
      do: 'accuse', to: 'sergeant', goal: 'Tell the sergeant what you know', opening: [line('One minute.')], ask: 'It was...',
      suspects: [
        { id: 'packie', name: 'Packie', wrong: [line('Nine years, and I never lifted a hand.', 'Packie')] },
        { id: 'colm', name: 'Colm', wrong: [line("I can't tell you where I was. It wasn't there.", 'Colm')] },
        { id: 'ingrid', name: 'Ingrid', wrong: [line('He left the corner for the bird.', 'Ingrid')] },
        { id: 'condy', name: 'Condy Boyce' },
      ],
      right: 'condy', named: [line('Me?')],
      claims: [
        { says: [line('I only came over this morning.')], proof: ['sworn', 'keel', 'tape'], broken: [line('Did I say two? I meant ten.')], wrong: {}, otherwise: [line('And what has that to do with me?')] },
        { says: [line('He sold it to me fair. There is his mark.')], proof: ['hand'], broken: [line('Then somebody wrote it for him.')], wrong: {}, otherwise: [line('And what has that to do with me?')] },
        { says: [line('I never laid a hand on the man.')], proof: ['raddle'], broken: [line('It does not come off.')], wrong: {}, otherwise: [line('And what has that to do with me?')] },
      ],
      confess: [line('He laughed at me.')],
    },
    { do: 'talk', to: 'sergeant', goal: 'The sergeant has something to say', lines: [line('That door was never locked.')] },
    { do: 'read', title: 'The Far Field', body: "To Una's people.\n\nManus Friel" },
  ],
};
