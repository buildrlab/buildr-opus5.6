/** How to play: what each thing on the island asks of her, and which button does it on whatever is in the player's hands. */
import type { Input } from '../core/input';
import { icons } from './icons';

type Device = Input['device'];
type Hands = Record<Device, string>;
/** What to press, and what it does. */
type Row = [Hands | string, string];

export interface Guide {
  title: string;
  goal: string;
  rows: Row[];
  /** The one thing worth knowing that the controls do not say. */
  tip?: string;
}

const key = (k: string) => `<kbd>${k}</kbd>`;
const ico = (name: keyof typeof icons) => `<i class="ico">${icons[name]}</i>`;
const all = (touch: string, keyboard: string, gamepad: string): Hands => ({ touch, keyboard, gamepad });

const WASD = `${key('W')}${key('A')}${key('S')}${key('D')} or arrows`;
const AD = `${key('A')}${key('D')} or ${key('←')}${key('→')}`;
const WALK = all('Left thumb', WASD, 'Left stick');
const LOOK = all('Right thumb', 'Mouse, or two fingers on a trackpad', 'Right stick');
const RUN = all('Left thumb, right out', `Hold ${key('Shift')}`, `Hold ${key('RT')}`);
const SIDES = all('Left thumb', AD, 'Left stick');
const USE = all('Tap the words', key('E'), key('X'));
const JUMP = all(`${ico('jump')} button`, key('Space'), key('A'));
const WHISTLE = all(`${ico('whistle')} button`, key('Q'), key('Y'));
const DOWN = all(`${ico('hide')} button`, key('C'), key('LT'));
const SHIELD = all(`${ico('shield')} button`, key('C'), key('LT'));
/** The one big button of most games, held or pressed. */
const HOLD = all('Hold the round button', `Hold ${key('Space')}`, `Hold ${key('A')}`);
const strike = (word: string): Hands => all(`Hold <b>${word}</b>`, `Hold ${key('E')}, ${key('Space')} or the mouse`, `Hold ${key('X')}`);

const WALKING: Row[] = [[WALK, 'Walk'], [LOOK, 'Look around'], [RUN, 'Run'], [USE, 'Talk, open, pick up'], [JUMP, 'Jump']];

export const GUIDES: Readonly<Record<string, Guide>> = {
  week: {
    title: 'The week',
    goal: 'Follow the arrow at the top left. It always points to the next part of the story.',
    rows: [...WALKING, [all('Tap it, top of the screen', key('T'), 'Arrow pad, down'), 'Walk for me, or stop'], [all('Tap it, top of the screen', key('G'), 'Arrow pad, right'), 'Skip the walk']],
    tip: '“Walk for me”, and she goes there by herself. “Skip the walk” takes you straight there.',
  },
  lamps: {
    title: 'The five lamps',
    goal: 'Carry the flame up to each lighthouse, light it, and glide down to the next.',
    rows: [[WALK, 'Walk'], [LOOK, 'Look around'], [RUN, 'Run'], [JUMP, 'Jump, and again in the air to glide'], [SHIELD, 'Shield the flame from a gust'], [WHISTLE, 'Bosun shows you the way']],
    tip: 'If the lantern goes out, whistle. Bosun takes you to the last fire.',
  },
  free: {
    title: 'The island',
    goal: 'Go where you like. Walk up to people, animals and games, and the screen says what you can do.',
    rows: [...WALKING, [WHISTLE, 'Whistle for Bosun']],
  },
  cliffs: {
    title: 'Slieve League',
    goal: 'Walk the cliff path to the top. The arrow at the top left shows the way.',
    rows: [[WALK, 'Walk'], [LOOK, 'Look around'], [RUN, 'Run']],
    tip: 'She will not step off the edge.',
  },
  ride: {
    title: 'Riding',
    goal: 'The pony minds its own feet. You only steer.',
    rows: [[WALK, 'Steer'], [RUN, 'Gallop'], [JUMP, 'Jump'], [USE, 'Climb down']],
  },
  glide: {
    title: 'Gliding',
    goal: 'Wind lifts you along the cliffs. Come down wherever you like: she always lands on her feet.',
    rows: [[SIDES, 'Turn'], [all('Thumb up', key('W'), 'Stick up'), 'Dive'], [all('Thumb down', key('S'), 'Stick down'), 'Climb']],
  },
  sea: {
    title: 'The currach',
    goal: 'Row out to the bright floats and haul in the lobster pots.',
    rows: [[WALK, 'Row and steer'], [RUN, 'Pull harder'], [USE, 'Haul in a pot, or step ashore']],
  },
  cave: {
    title: 'The sea cave',
    goal: 'Row in under the arch, right to the back.',
    rows: [[WALK, 'Row and steer'], [LOOK, 'Look around']],
  },
  chase: {
    title: 'The guards are after you',
    goal: 'Get to the arrow without being caught in a torch beam.',
    rows: [[WALK, 'Move'], [DOWN, 'Get down, or up again. In long grass they cannot see you'], [RUN, 'Run. She does it herself once they are after her'], [WHISTLE, 'Bosun barks somewhere else, and they go to look. If he is after a hare, it calls him back'], [all('Tap anywhere', key('E'), key('X')), 'Hush Bosun, when it says he is going to bark']],
    tip: 'Caught? You start again from near where it happened.',
  },
  follow: {
    title: 'The man with the lantern',
    goal: 'Follow his light and find out who he is. Not too near, and not too far.',
    rows: [[WALK, 'Move'], [DOWN, 'Get down when he stops to look round. Again to get up'], [RUN, 'Run. He will hear it']],
  },
  strand: {
    title: 'On the strand',
    goal: 'He is coming with the light. Stay down and keep still until he goes.',
    rows: [[all('Hands off', 'Hands off the keys', 'Hands off'), 'Keep still, and he cannot see you'], [WALK, 'Move. He will hear it']],
  },
  fog: {
    title: 'Lost in the fog',
    goal: 'Stand still and listen for Packie’s whistle, then walk towards it.',
    rows: [[WALK, 'Walk'], [LOOK, 'Turn, and listen'], [all('Tap <b>Call out to Packie</b>', key('E'), key('X')), 'Call, and he whistles back']],
    tip: 'No sound? The screen also shows which side the whistle comes from.',
  },
  adrift: {
    title: 'The tide race',
    goal: 'Keep the bow pointing at each wave as it comes.',
    rows: [[SIDES, 'Turn the bow'], [all('Thumb up', key('W'), 'Stick up'), 'Pull through the wave']],
  },
  pitch: {
    title: 'The Gaelic pitch',
    goal: 'Over the bar is 1 point. Under it, past the keeper, is a goal: 3 points.',
    rows: [[all('Slide a thumb', `Mouse, or ${WASD}`, 'Either stick'), 'Aim. The ring is where the ball will go'], [strike('Kick'), 'Kick: let go in the green or the gold'], [all('Games', key('Q'), key('Y')), 'Choose a drill, penalties, hurling or a match']],
    tip: 'Low and into the corner beats the keeper.',
  },
  match: {
    title: 'The match',
    goal: 'Score more than they do. Over the bar is 1 point, under it is 3.',
    rows: [[WALK, 'Run'], [all('Tap the big button', `Tap ${key('E')}`, `Tap ${key('X')}`), 'Pass, tackle, call for it or jump. On a phone the button says which'], [all('Hold <b>Pass</b>', `Hold ${key('E')}`, `Hold ${key('X')}`), 'Shoot: steer the ring, and let go'], [all('Solo', key('Space'), key('A')), 'Play the ball to yourself every four steps, and run on. At the first level she does it for you']],
    tip: 'Pass before they reach you, and shoot from in front of the posts.',
  },
  pocfada: {
    title: 'Poc Fada',
    goal: 'Get the ball over the moor to the flag in as few pucks as you can.',
    rows: [[all('Drag', `Mouse, or ${WASD}`, 'Stick'), 'Aim. The ring is where it will land'], [strike('Puck'), 'Puck: let go in the green']],
    tip: 'Aim higher to clear a wall, lower to run on.',
  },
  alley: {
    title: 'The handball alley',
    goal: 'Hit the ball back to the wall before its second bounce. She runs by herself: you time the hit.',
    rows: [[all('Tap <b>Hit</b>', `${key('E')} or ${key('Space')}`, key('X')), 'Hit, as the ring closes on the ball'], [SIDES, 'Choose the side']],
  },
  fish: {
    title: 'Fishing',
    goal: 'Cast out, strike when the float goes right under, and wind the fish in.',
    rows: [[HOLD, 'Cast: the longer, the further. Let go to throw'], [all('Tap the round button', `Press ${key('Space')}`, `Press ${key('A')}`), 'Strike, when the float goes right under'], [HOLD, 'Wind it in while it rests'], [SIDES, 'Lean away from where it runs']],
    tip: 'When the fish runs, let go, or the line breaks.',
  },
  bowls: {
    title: 'Road bowling',
    goal: 'Get the iron bowl to the end of the road in fewer throws than the postman.',
    rows: [[all('Drag', `Mouse, or ${AD}`, 'Stick'), 'Aim'], [all('Hold <b>Throw</b>', `Hold ${key('Space')}`, `Hold ${key('A')}`), 'Throw: let go when the bar is full'], [SIDES, 'Bend it round the corner while it rolls']],
  },
  bodhran: {
    title: 'The bodhrán',
    goal: 'Play along with the band. Nobody minds a wrong beat.',
    rows: [[all('Tap the drum', key('E'), key('X')), 'Beat, each time an arrow lights up'], [all('down and up', `${key('F')}${key('J')}`, `${key('LB')}${key('RB')}`), 'Pick the stroke yourself, if you like']],
    tip: 'The ↓ beats alone are enough to play along.',
  },
  dance: {
    title: 'Step dancing',
    goal: 'Step each time an arrow reaches the ring.',
    rows: [[all('Tap the bar', key('Space'), 'Any button'), 'Step, and let her find the foot'], [all('The arrows', `${key('←')}${key('↓')}${key('↑')}${key('→')}`, 'The arrows, or the stick'), 'Pick the foot yourself, for a better score']],
    tip: 'Listen for the beat rather than watching your feet.',
  },
  trial: {
    title: 'The sheepdog trial',
    goal: 'Send Bosun round the sheep and bring them through the gates to the pen.',
    rows: [[all('◀', key('A'), 'Stick left'), 'Bosun circles one way'], [all('▶', key('D'), 'Stick right'), 'Bosun circles the other way'], [all('▲', key('W'), 'Stick up'), 'Walk on, towards the sheep'], [all('▼', key('S'), 'Stick down'), 'Lie down, and let them settle']],
    tip: 'Sheep run straight away from the dog. Get him behind them.',
  },
  bike: {
    title: 'Down Glengesh',
    goal: 'Ride to the bottom with the letters still in the bag.',
    rows: [[SIDES, 'Steer'], [all('Hold Brake', `Hold ${key('E')} or ${key('S')}`, `Hold ${key('X')}`), 'Brake, before each bend'], [all('Thumb up', key('W'), 'Stick up'), 'Pedal'], [all('Bell', key('Space'), key('A')), 'Ring the bell']],
    tip: 'Steer round the painted rings: they mark potholes.',
  },
  loom: {
    title: 'The loom',
    goal: 'Weave Delia’s pattern: throw the shuttle, then beat the thread home.',
    rows: [[all('The lit button', key('E'), key('X')), 'Throw, then beat, as each one lights up'], [all('◀ ▶', `${key('A')}${key('D')}`, 'Stick left or right'), 'Turn the pattern, when it says to']],
    tip: 'Keep an even time, and the cloth comes out even.',
  },
  race: {
    title: 'The strand race',
    goal: 'First pony home. It knows the way: you save its wind.',
    rows: [[SIDES, 'Steer past the others'], [all('Hold the button', `Hold ${key('Space')}`, `Hold ${key('A')}`), 'Gallop. Let go before the bar runs out']],
    tip: 'Tuck in behind another pony, and yours tires more slowly.',
  },
  row: {
    title: 'The currach race',
    goal: 'Pull in time with the crew, and get home before the others.',
    rows: [[all('Tap the ring', `Press ${key('Space')}`, `Press ${key('A')}`), 'Pull, just as the ring meets the circle'], [SIDES, 'Steer']],
  },
  callout: {
    title: 'The rescue',
    goal: 'Row out in the gale, find the men in the water, and bring them home to the light.',
    rows: [[WALK, 'Row and steer'], [RUN, 'Pull harder'], [all('Tap the words', key('E'), key('X')), 'Reach for a man, going slowly beside him'], [all('Hold the button', 'Hold ' + key('E'), 'Hold ' + key('X')), 'Hold on to him while the boat rolls']],
    tip: 'Listen for whistles, and watch for jackets flashing when a lamp sweeps over. Turn into the big wave, and it will lift you over.',
  },
  puca: {
    title: 'The Púca',
    goal: 'Stay on the black horse. Lean through the lights, and leap what is in the way.',
    rows: [[SIDES, 'Lean'], [all('The button', key('Space'), key('A')), 'Leap. Hold it to go further']],
  },
  pub: {
    title: 'In the pub',
    goal: 'Walk up to anything: the players, the slate, the shelf, the coats.',
    rows: [[WALK, 'Walk'], [USE, 'Do what it says']],
  },
};

const NAMES: readonly [Device, string][] = [['touch', 'Phone'], ['keyboard', 'Keyboard'], ['gamepad', 'Controller']];

const rows = (g: Guide, d: Device) =>
  `<dl>${g.rows.map(([press, does]) => `<div><dt>${typeof press === 'string' ? press : press[d]}</dt><dd>${does}</dd></div>`).join('')}</dl>`;

/** With its ring switch off, an iPhone plays a web page in silence, and says nothing about it. */
export const ringSwitch = (): boolean => /iPhone/.test(navigator.userAgent);

/** One thing's instructions. */
export const guideHtml = (g: Guide, d: Device): string =>
  `<p class="how-goal">${g.goal}</p>${rows(g, d)}${g.tip ? `<p class="how-tip">${g.tip}</p>` : ''}${ringSwitch() ? '<p class="how-tip">No sound? Turn on the ring switch at the side of your iPhone.</p>' : ''}`;

export const switchHtml = (d: Device): string =>
  `<div class="how-hands" role="group" aria-label="Show the controls for">${NAMES.map(([id, name]) => `<button class="small${id === d ? ' now' : ''}" data-hands="${id}" aria-pressed="${id === d}">${name}</button>`).join('')}</div>`;

const SEEN = 'skerrylight:how';
/** Which ones have already shown themselves, so that each does it only once. */
export const seen = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
};
export const see = (id: string): void => {
  try {
    localStorage.setItem(SEEN, JSON.stringify([...seen().add(id)]));
  } catch { /* It will show itself again next time. */ }
};
