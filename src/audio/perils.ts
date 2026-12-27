/* The fog, the tide race and the seats in the boat: what is heard in each, as src/saga plays them. The words are in src/story/perils.ts. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, StoryLine } from '../core/types';
import { strand } from '../story/perils';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

const SPEED_OF_SOUND = 343;

export function perilSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng, dark: (lines: readonly StoryLine[], at: GameEvents['folk:say']['position']) => void): { off: (() => void)[]; /** Every frame, once the listener has moved. */ update(): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  /** A beat often comes with a cut, and is sent before the ear has moved to the new picture. So what is heard waits a frame for it. */
  let found = false, strides = 0;
  const due: { beat: GameEvents['peril:beat']; frames: number }[] = [];
  const hear = ({ id, beat, position }: GameEvents['peril:beat']) => {
    const now = desk();
    if (!now) return;
    const { mixer } = now;
    const play = (key: string, gain: number, o: Parameters<Mixer['play']>[2] = {}) => mixer.play(key, gain, o);
    /** At the place it comes from, or beside her where there is none. Sound over water takes its time. */
    const place = (key: string, o: PlaceOptions) => {
      if (position) mixer.place(key, position, { ...o, delay: (o.delay ?? 0) + Math.min(0.6, mixer.distance(position) / SPEED_OF_SOUND) });
      else mixer.play(key, (o.gain ?? 1) * 0.6, { rate: o.rate, delay: o.delay, room: o.room });
    };
    if (id === 'roof') {
      // From in bed it is all above her. From outside it is wherever he is.
      // A step or two along the thatch, a rope drawn tight, and a cough that he very nearly keeps in.
      if (beat === 'step') for (const [key, delay, gain] of [['overhead', 0, 0.5], ['overhead', 1.5, 0.42], ['rope', 3.4, 0.5], ['rope', 4.7, 0.4], ['cough', 7.4, 0.36], ['overhead', 9, 0.34]] as const) { if (position) mixer.place(key, position, { gain: gain * 1.5, reach: 30, room: 0.08, rate: vary(0.05), delay }); else play(key, gain, { lowpass: 1500, room: 0.2, rate: vary(0.05), delay }); }
      if (beat === 'light') { play('latch-out', 0.2, { room: 0.2 }); place('lantern', { gain: 0.3, reach: 16, delay: 0.6 }); }
      // She has it to think about. He goes away up the road with it, and he is not in a hurry.
      if (beat === 'away') {
        for (let k = 0; k < 9; k++) play('heel', 0.25 * 0.83 ** k, { rate: 0.8 * vary(0.05), delay: 0.5 + 0.68 * k * vary(0.02), pan: 0.25 + 0.05 * k, room: 0.2, lowpass: 3400 - 240 * k });
        play('lantern', 0.09, { delay: 2.2, pan: 0.4, lowpass: 2600, room: 0.2 }); play('cough', 0.07, { delay: 7.4, pan: 0.6, lowpass: 1700, room: 0.4 });
        play('timber', 0.13, { delay: 4.3, rate: 1.2, pan: -0.2, room: 0.1 }); play('whine', 0.09, { delay: 6.1, pan: -0.3, room: 0.05 }); play('gust', 0.14, { delay: 8.6, rate: 0.8, pan: -0.4 });
      }
      // Going up the hill in front of her: two boots, the handle of the lantern, and now and then the ladder against his shoulder. Then he stops, and so do they.
      if (beat === 'turn' && position) {
        for (let k = 0; k < 2; k++) place('heel', { gain: 0.42 * vary(0.2), reach: 17, room: 0.12, rate: 0.8 * vary(0.06), delay: 0.42 * k });
        if (rng() < 0.32) place('lantern', { gain: 0.36 * vary(0.25), reach: 17, room: 0.12, rate: 0.95 * vary(0.06), delay: 0.2 });
        if (++strides % 7 === 3) place('timber', { gain: 0.4 * vary(0.2), reach: 18, room: 0.15, rate: 1.15 * vary(0.08), delay: 0.3 });
      }
      // A hand round the glass, and then nothing.
      if (beat === 'covered') { place('lantern', { gain: 0.34, reach: 14, rate: 1.1 }); place('cloth', { gain: 0.26, reach: 14, delay: 0.08 }); }
      if (beat === 'out') {
        place('lantern', { gain: 0.3, reach: 20, rate: 0.95 }); place('breath-out', { gain: 0.3, reach: 20, delay: 0.3 });
        // The dark, and a bird sawing away in the long grass. It never saw anybody.
        for (let k = 0; k < 12; k++) play('corncrake', (k > 8 ? 0.05 : 0.1) * vary(0.1), { delay: 3 + 2.46 * k, pan: -0.45, room: 0.3, rate: 0.98, lowpass: 5200 });
        play('gust', 0.16, { delay: 5.5, rate: 0.72, pan: 0.4 }); play('curlew', 0.06, { delay: 13.4, pan: 0.6, room: 0.9, lowpass: 2600 }); play('gust', 0.14, { delay: 17, rate: 0.8, pan: -0.3 });
      }
    } else if (id === 'adrift') {
      // Everything in a canvas boat is heard through her knees.
      if (beat === 'turn') play('slosh', 0.4, { rate: 0.7, room: 0.1 });
      if (beat === 'oar') { play('oar-snap', 0.8, { pan: 0.35, room: 0.15 }); play('gasp', 0.2, { delay: 0.35, pan: 0.2 }); }
      if (beat === 'wave') { play('slosh', 0.5 * vary(0.15), { rate: 0.8 * vary(0.12), pan: 0.5 * (rng() * 2 - 1) }); play('timber', 0.24 * vary(0.2), { rate: 0.95 * vary(0.1), delay: 0.5 }); }
      if (beat === 'slip') { play('wave', 0.5, { rate: 1.1 * vary(0.08), room: 0.05 }); play('slosh', 0.6, { rate: 1.05, delay: 0.15 }); play('gasp', 0.3, { delay: 0.7, rate: 1.04 * vary(0.05) }); }
      if (beat === 'bail') { play('scoop', 0.34 * vary(0.12), { rate: vary(0.08), pan: 0.15 }); }
      // It is the same whistle that starts the match on Friday.
      if (beat === 'whistle') place('referee', { gain: 0.55, reach: 42, room: 0.12, rate: 1 });
      if (beat === 'throw') { play('swish', 0.4, { rate: 0.8, pan: -0.3 }); play('plop', 0.3, { delay: 0.75, rate: 0.8 }); }
      if (beat === 'tow') { play('timber', 0.4, { rate: 0.85 }); play('haul', 0.3, { delay: 0.2 }); }
      if (beat === 'home') { play('timber', 0.3, { rate: 0.9 }); play('water', 0.26, { rate: 0.7, delay: 0.1 }); }
    } else if (id === 'fog') {
      // Nothing round it but air: she has to be able to tell which side it is on.
      if (beat === 'whistle') place('packie', { gain: 0.42, reach: 24, room: 0.05, rate: vary(0.012) });
      if (beat === 'edge') { play('paw', 0.34, { pan: -0.2 }); play('cloth', 0.4, { pan: -0.2, delay: 0.05 }); play('whine', 0.2, { delay: 0.5, pan: -0.2 }); play('rock', 0.22, { delay: 0.35, pan: 0.3, rate: 1.5 }); }
      if (beat === 'found') play('cloth', 0.2, { room: 0.05 });
    } else if (id === 'strand') {
      // One boot, dragged. The scene sends one of these for every pull of it.
      if (beat === 'step') { place('shingle', { gain: 0.6, reach: 30, room: 0.05, rate: 0.62 * vary(0.06) }); place('weed', { gain: 0.4, reach: 30, room: 0.05, rate: 0.7 * vary(0.06), delay: 0.12 }); }
      // Once for the two kind lines, and again, after he has come near, for when he hears her.
      if (beat === 'start') found = false;
      if (beat === 'call' && position) dark(found ? strand.moved : strand.call, position);
      if (beat === 'edge') found = true;
      // Bosun is lying against her.
      if (beat === 'covered') play('growl', 0.4, { pan: -0.25, room: 0.03 });
      if (beat === 'edge') { place('swish', { gain: 0.32, reach: 14, room: 0.03, rate: 0.8 }); place('breath-out', { gain: 0.5, reach: 10, room: 0.02, delay: 1.1, rate: 0.82 }); place('breath-out', { gain: 0.44, reach: 10, room: 0.02, delay: 3.4, rate: 0.8 }); }
    } else {
      if (beat === 'seat') { play('wood', 0.3, { rate: 0.85 * vary(0.06), room: 0.1 }); play('timber', 0.3, { delay: 0.22, rate: vary(0.08) }); }
      if (beat === 'empty') play('lap', 0.34, { rate: 0.9, room: 0.1 });
      if (beat === 'away') for (let i = 0; i < 4; i++) play('timber', 0.26 * vary(0.2), { delay: 0.04 * i, rate: 0.95 * vary(0.12), pan: i % 2 ? 0.3 : -0.3 });
    }
  };
  return {
    off: [events.on('peril:beat', (beat) => { desk()?.music.onPeril(beat.id, beat.beat); due.push({ beat, frames: 2 }); })],
    update() {
      for (let i = due.length - 1; i >= 0; i--) if (--due[i]!.frames <= 0) hear(due.splice(i, 1)[0]!.beat);
    },
  };
}
