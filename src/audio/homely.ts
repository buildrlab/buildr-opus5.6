/*
 * Signs of life: when nobody has spoken for a while and there is only wind and birds, somebody a field away gets on with something.
 * What it is belongs to the place, the hour and the day of the week, and nothing comes round twice in a day.
 */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameState, World } from '../core/types';
import type { Mixer } from './mixer';

type Hour = 'dawn' | 'day' | 'dusk' | 'night';
/** Among the houses, at the slip, or out on the land. */
type Whereabouts = 'village' | 'slip' | 'land';

interface Sign {
  id: string;
  at: readonly Whereabouts[];
  hours: readonly Hour[];
  /** Days of the week it is for, 1 for Monday. Any of them, when it does not say. */
  days?: readonly number[];
  gain: number;
  /** What is heard, and after how long. */
  sounds: readonly (readonly [key: string, delay?: number, rate?: number, gain?: number])[];
}

const LIGHT = ['dawn', 'day', 'dusk'] as const, WORKING = ['day', 'dusk'] as const, DARK = ['dusk', 'night'] as const;
/** There is a man dead by Friday. They feed what has to be fed, and leave the rest. */
const BUSY = [1, 2, 3, 6, 7] as const;

const SIGNS: readonly Sign[] = [
  { id: 'cock', at: ['village', 'land'], hours: ['dawn', 'day'], gain: 0.2, sounds: [['cock']] },
  { id: 'hen', at: ['village'], hours: LIGHT, gain: 0.2, sounds: [['hen']] },
  { id: 'hens', at: ['village'], hours: LIGHT, gain: 0.19, sounds: [['lid', 0, 0.8, 0.7], ['hen', 0.7, 1.05], ['hen', 1.5, 0.93]] },
  { id: 'pump', at: ['village'], hours: LIGHT, gain: 0.22, sounds: [['pump']] },
  { id: 'axe', at: ['village', 'land'], hours: WORKING, days: BUSY, gain: 0.26, sounds: [['axe'], ['axe', 3.4, 1.04]] },
  { id: 'loom', at: ['village'], hours: WORKING, days: BUSY, gain: 0.2, sounds: [0, 1, 2, 3, 4].flatMap((i) => [['tack', i * 1.05, 0.7, 0.8], ['board', i * 1.05 + 0.34, 0.75]] as const) },
  { id: 'half-door', at: ['village'], hours: [...LIGHT, 'night'], gain: 0.22, sounds: [['latch-out']] },
  { id: 'bolt', at: ['village', 'land'], hours: DARK, days: [4, 5], gain: 0.24, sounds: [['latch-in'], ['lock', 1.9, 0.9, 0.7]] },
  { id: 'fire', at: ['village'], hours: DARK, gain: 0.17, sounds: [['turf'], ['ember', 1.2], ['ember', 1.8]] },
  { id: 'shutter', at: ['village'], hours: DARK, gain: 0.2, sounds: [['shutter']] },
  { id: 'mallet', at: ['slip', 'village'], hours: WORKING, days: [1, 2, 3], gain: 0.28, sounds: [['mallet'], ['mallet', 4.4, 1.03]] },
  { id: 'rope', at: ['slip'], hours: [...LIGHT, 'night'], gain: 0.22, sounds: [['rope'], ['timber', 1.1, 1.2, 0.7]] },
  { id: 'oars', at: ['slip'], hours: WORKING, days: [1, 2, 3, 5, 6, 7], gain: 0.2, sounds: [0, 1, 2, 3, 4].flatMap((i) => [['pull', i * 1.9, 0.95], ['oar', i * 1.9 + 0.95, 0.9]] as const) },
  { id: 'nets', at: ['slip'], hours: WORKING, gain: 0.2, sounds: [['net'], ['cloth', 0.9, 0.7], ['net', 1.7, 0.9, 0.7]] },
  { id: 'spade', at: ['land', 'village'], hours: WORKING, days: BUSY, gain: 0.24, sounds: [['spade']] },
  { id: 'whet', at: ['land'], hours: WORKING, days: [1, 2, 3], gain: 0.16, sounds: [['whet']] },
  // Nobody asked them to, and nobody is to say.
  { id: 'walling', at: ['land'], hours: [...LIGHT, 'night'], gain: 0.28, sounds: [['walling'], ['walling', 4.2, 0.92]] },
  { id: 'gate', at: ['land', 'village'], hours: [...LIGHT, 'night'], gain: 0.18, sounds: [['hinge-cry', 0, 0.8]] },
  { id: 'donkey', at: ['land'], hours: LIGHT, gain: 0.2, sounds: [['donkey']] },
  { id: 'cuckoo', at: ['land'], hours: ['dawn', 'day'], gain: 0.17, sounds: [['cuckoo']] },
  { id: 'cow', at: ['land', 'village'], hours: [...LIGHT, 'night'], gain: 0.22, sounds: [['cowbell', 0, 0.8, 0.4], ['moo', 0.8], ['cowbell', 2.9, 0.8, 0.3]] },
  { id: 'cough', at: ['village'], hours: DARK, days: [4, 5], gain: 0.2, sounds: [['cough'], ['latch-in', 1.6, 1, 0.7]] },
  { id: 'dog', at: ['land', 'village'], hours: DARK, gain: 0.17, sounds: [['bark', 0, 0.82], ['bark', 1.5, 0.82], ['bark', 4, 0.8, 0.7]] },
];

/** Seconds without a voice or a sign of anybody: with nothing playing, and under a tune. */
const ALONE = 12, TUNE = 22;
/** Metres from the middle of the houses, and from the slip, that still count as being there. */
const NEAR = 95;

export class Homely {
  readonly off: (() => void)[];
  /** When there was last anybody to be heard. */
  private company = 0;
  private done = new Set<string>();
  private day: number | undefined;

  constructor(events: EventBus, private desk: () => { mixer: Mixer } | undefined, private rng: Rng, private world: World | undefined) {
    const heard = () => { this.company = Math.max(this.company, desk()?.mixer.ac.currentTime ?? 0); };
    this.off = [events.on('folk:say', heard), events.on('folk:murmur', heard), events.on('crowd:roar', heard), events.on('crowd:tense', heard)];
  }

  /** Ten times a second. `kept`: she is watching something, or listening for something. */
  update(state: GameState, kept: boolean, tune: boolean) {
    const mixer = this.desk()?.mixer, { world, rng } = this;
    if (!mixer) return;
    const t = mixer.ac.currentTime;
    if (this.day !== state.weekDay) { this.day = state.weekDay; this.done.clear(); }
    if (kept || state.title || state.inside || state.lockup || mixer.spokenTo || world?.where === 'mainland' || state.storm > 0.5) { this.company = Math.max(this.company, t); return; }
    if (t - this.company < (tune ? TUNE : ALONE)) return;
    // Whether or not there is anything to be heard here, it is a while before it is asked again.
    this.company = t + 6 * rng();
    const { x, z } = state.player.position, una = world?.sites.una?.position, slip = world?.sites.landing.position;
    const from = (p: { x: number; z: number } | undefined) => (p ? Math.hypot(p.x - x, p.z - z) : 1e9);
    const where: Whereabouts = from(una) < NEAR ? 'village' : from(slip) < NEAR ? 'slip' : 'land';
    const h = ((state.dayTime % 1) + 1) % 1, hour: Hour = h < 0.2 || h > 0.83 ? 'night' : h < 0.33 ? 'dawn' : h > 0.7 ? 'dusk' : 'day';
    const could = SIGNS.filter((s) => !this.done.has(s.id) && s.at.includes(where) && s.hours.includes(hour) && (!state.weekDay || state.weekDay > 7 || !s.days || s.days.includes(state.weekDay)) && s.sounds.every(([k]) => mixer.has(k)));
    if (!could.length) return;
    const sign = could[Math.floor(rng() * could.length)]!;
    // By the houses it comes from the houses. Anywhere else it is over the next wall, and never beside her.
    const middle = where === 'village' ? una! : where === 'slip' ? slip! : undefined;
    let a = rng() * Math.PI * 2, d = 32 + 34 * rng();
    const dry = () => !world || world.heightAt(x + Math.sin(a) * d, z + Math.cos(a) * d) > 2.5;
    for (let i = 0; !middle && i < 8 && !dry(); i++) a += Math.PI / 4;
    if (!middle && !dry()) return;
    this.done.add(sign.id);
    if (middle) {
      const [px, pz] = [middle.x + (rng() - 0.5) * 36 - x, middle.z + (rng() - 0.5) * 36 - z];
      a = Math.atan2(px, pz); d = Math.max(22, Math.hypot(px, pz));
    }
    const at = { x: x + Math.sin(a) * d, y: 0, z: z + Math.cos(a) * d };
    at.y = Math.max(0, world?.heightAt(at.x, at.z) ?? 0) + 1;
    const rate = 0.96 + 0.08 * rng();
    for (const [key, delay = 0, tone = 1, gain = 1] of sign.sounds) mixer.place(key, at, { gain: 1.6 * sign.gain * gain, reach: 30, room: 0.45, rate: rate * tone, delay });
  }
}
