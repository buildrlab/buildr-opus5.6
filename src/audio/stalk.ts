/* What happens along the way in a night chase: a light that stays on her too long, an old ewe under her feet, a hare, a door, and one of them running to get in front. Sent by src/chase as chase:beat. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

interface Spot { x: number; y: number; z: number }
/** Somebody walking who cannot be seen, to her or away from her. Boots on a road, or through long grass. */
interface Walker extends Spot { off?: { x: number; z: number }; pace: number; through: 'road' | 'grass'; next: number; until: number }

/** Metres short of her at which nothing more is guessed about where he is. */
const SHORT = 6;

export function stalkSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  let her: Spot = { x: 0, y: 0, z: 0 };
  let walkers: Walker[] = [];
  /** Where the ewe last spoke. She is not whom chase:beat tells of. */
  let ewe: Spot | undefined;
  /** Bosun is out after the hare until this time. */
  let out = -9;

  const place = (key: string, at: Spot, gain: number, o: PlaceOptions = {}) => { desk()?.mixer.place(key, at, { gain, reach: 14, room: 0.2, ...o }); };
  const walk = (from: Spot, pace: number, seconds: number, away = false, through: Walker['through'] = 'road', wait = 0) => {
    const t = desk()?.mixer.ac.currentTime ?? 0, d = Math.hypot(from.x - her.x, from.z - her.z) || 1;
    walkers.push({ x: from.x, y: from.y - 1.4, z: from.z, pace, through, next: t + wait, until: t + wait + seconds, off: away ? { x: (from.x - her.x) / d, z: (from.z - her.z) / d } : undefined });
  };

  const SCENES: Record<string, (at: Spot) => void> = {
    'alarm:found': (at) => { place('hinge-cry', at, 0.28, { rate: 0.85, reach: 24 }); place('torch-click', at, 0.4, { delay: 0.75, reach: 20 }); },
    'alarm:after': (at) => walk(at, 2.7, 5),
    'track:found': (at) => { place('mud', at, 0.5); place('mud', at, 0.42, { delay: 0.45, rate: 0.9 }); place('torch-click', at, 0.4, { delay: 0.3, reach: 20 }); },
    'track:after': (at) => walk(at, 4.9, 6),
    'pass:comes': (at) => walk(at, 2.4, 14),
    // Two boots, and then the one sound there is, which is grass being put aside.
    'pass:stops': (at) => {
      place('heel', at, 0.5, { rate: 0.8 }); place('heel', at, 0.36, { delay: 0.42, rate: 0.76 });
      place('cloth', at, 0.26, { delay: 0.7 }); place('torch-click', at, 0.22, { delay: 0.86 });
      [1.55, 2.3, 3.1].forEach((delay, i) => place('long-grass', at, 0.4 + 0.06 * i, { delay, rate: 0.8 * vary(0.06), reach: 10 }));
    },
    'pass:goes': (at) => walk(at, 2.3, 7, true, 'road', 1.6),
    'line:comes': (at) => { for (const side of [-12, 0, 12]) walk({ x: at.x + side * 0.7, y: at.y, z: at.z - side * 0.7 }, 2.1, 13, false, 'grass', 0.2 * rng()); },
    // One each side of her, and one that is nearly on top of her.
    'line:over': () => {
      for (let i = 0; i < 7; i++) {
        const side = [-1, 0.25, 1][i % 3]! * 5, along = 5 - 1.6 * i;
        place('long-grass', { x: her.x + side, y: her.y + 0.4, z: her.z + along }, 0.46 * vary(0.12), { delay: 0.2 + 0.52 * i * vary(0.05), rate: 0.78 * vary(0.08), reach: 9, room: 0.05 });
        if (i % 3 === 1) place('heel', { x: her.x + side, y: her.y, z: her.z + along }, 0.4, { delay: 0.36 + 0.52 * i, rate: 0.72, reach: 9, room: 0.05 });
      }
    },
    'sheep:lies': (at) => place('chew', at, 0.2, { reach: 12 }),
    // The ground gets up. It is a moment before it is only a sheep.
    'sheep:up': () => {
      const at = ewe ?? her;
      place('snort', at, 0.55, { rate: 0.72, reach: 12 }); place('bracken', at, 0.6, { delay: 0.03, rate: 0.85 }); place('land', at, 0.4, { delay: 0.12, rate: 1.2 });
      desk()?.mixer.play('breath-in', 0.3, { delay: 0.16, rate: 1.25 });
      for (let i = 0; i < 9; i++) place('hoof-grass', at, 0.34 * 0.88 ** i, { delay: 0.3 + 0.13 * i * vary(0.1), rate: 1.45 * vary(0.06), room: 0.1 });
      place('sheep', at, 0.5, { delay: 2.7, reach: 24, rate: 0.92, room: 0.4 });
    },
    'sheep:drawn': (at) => { place('sheep', ewe ?? at, 0.36, { delay: 2.4, reach: 30, room: 0.6, rate: 0.95 }); walk(at, 4, 3.5, true, 'grass', 1.7); },
    'hare:off': (at) => {
      place('long-grass', at, 0.42, { rate: 1.5, room: 0.05 });
      const a = rng() * Math.PI * 2;
      for (let i = 0; i < 12; i++) place('paw', { x: at.x + Math.sin(a) * i * 1.4, y: at.y - 1, z: at.z + Math.cos(a) * i * 1.4 }, 0.42, { delay: 0.25 + 0.085 * i * vary(0.08), rate: 1.2 * vary(0.1), reach: 10 });
    },
    'hare:barks': () => { out = (desk()?.mixer.ac.currentTime ?? 0) + 14; },
    'hare:in': (at) => {
      out = -9;
      const near = { x: at.x + 0.7, y: at.y - 0.8, z: at.z + 0.5 };
      for (let i = 0; i < 8; i++) place('paw', near, 0.16 + 0.03 * i, { delay: 0.09 * i, reach: 10 });
      place('tag', near, 0.2, { delay: 0.75, reach: 8 }); place('pant', near, 0.2, { delay: 0.9, reach: 8, room: 0.05 });
    },
    // A county fist on an old door, with a wait after it that nobody comes to the end of.
    'door:knocks': (at) => { for (const delay of [0.08, 3.5, 6.2]) place('knock', at, delay > 3 ? 1.7 : 1.4, { delay, reach: 42, room: 0.5, rate: 1.2 * vary(0.02) }); },
    'door:leaves': (at) => walk(at, 2.6, 7, true, 'road', 1.7),
    'race:cut': (at) => walk(at, 6.6, 5, false, 'road', 0.15),
  };

  return {
    off: [
      events.on('chase:beat', ({ of, position: { x, y, z } }) => {
        const now = desk();
        if (!now) return;
        // Whatever comes next, the ones who were walking have been seen to.
        walkers = [];
        SCENES[of]?.({ x, y, z });
        now.music.onStalk(of);
      }),
      events.on('wildlife:call', ({ kind, position: { x, y, z } }) => { if (kind === 'sheep') ewe = { x, y, z }; }),
      events.on('dog:bark', ({ position, kind }) => {
        const mixer = desk()?.mixer;
        // Off the hill behind, for anybody who had not heard him the first time.
        if (mixer && kind === 'alert' && mixer.ac.currentTime < out) { place('bark', position, 0.5, { reach: 50, room: 0.7, rate: vary(0.04) }); place('bark', position, 0.2, { reach: 50, room: 1.2, delay: 0.42, rate: 0.93 }); }
      }),
      events.on('chase:turn', () => { walkers = []; }),
      events.on('chase:held', () => { walkers = []; }),
      events.on('case:turn', () => { walkers = []; }),
    ],
    update({ player }) {
      her = player.position;
      const t = desk()?.mixer.ac.currentTime ?? 0;
      walkers = walkers.filter((w) => t < w.until);
      for (const w of walkers) {
        if (t < w.next) continue;
        // A stride is longer the faster it is taken.
        const stride = 0.5 + 0.13 * w.pace, d = Math.hypot(her.x - w.x, her.z - w.z);
        w.next = Math.max(w.next + (stride / w.pace) * vary(0.05), t);
        const to = w.off ?? { x: (her.x - w.x) / (d || 1), z: (her.z - w.z) / (d || 1) };
        if (w.off || d > SHORT) { w.x += to.x * stride; w.z += to.z * stride; }
        const loud = 0.4 + 0.045 * w.pace;
        if (w.through === 'grass') place('long-grass', w, loud * vary(0.15), { rate: 0.8 * vary(0.1), room: 0.08 });
        else { place('heel', w, loud * vary(0.12), { rate: 0.78 * vary(0.06), room: 0.15 }); place('grass', w, 0.6 * loud, { rate: 0.85 * vary(0.08), room: 0.1 }); }
      }
    },
  };
}
