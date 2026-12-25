/* A bell on the pier, a flare over the rocks, and three people blowing the whistles on their jackets. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

interface Spot { x: number; y: number; z: number }
/** From the pistol to where it opens. */
const CLIMB = 2.75;
const SPEED_OF_SOUND = 343;

export function calloutSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  const place = (key: string, at: Spot, o: PlaceOptions) => desk()?.mixer.place(key, at, o);
  let last: GameState | undefined;
  /** Whose whistle is whose. Each of them has their own, and blows it their own way. */
  let voices = new WeakMap<object, number>();
  let count = 0;
  let out = false;

  const off = [
    events.on('callout:bell', ({ position }) => {
      // Somebody ringing it because they mean it: in twos.
      [0, 0.34, 0.95, 1.29, 1.9, 2.24].forEach((delay, i) => place('pier-bell', position, { gain: (i % 2 ? 0.34 : 0.42) * vary(0.08), reach: 26, room: 0.4, rate: vary(0.004), delay }));
      desk()?.music.onBell();
    }),
    events.on('callout:flare', ({ position }) => {
      const now = desk();
      if (!now) return;
      const { x, y, z } = position, late = Math.min(1, now.mixer.distance(position) / SPEED_OF_SOUND);
      place('flare-up', { x, y: y + 8, z }, { gain: 0.8, reach: 70, room: 0.5, rate: vary(0.05), delay: late });
      place('flare-burst', { x, y: y + 34, z }, { gain: 0.75, reach: 80, room: 0.6, rate: vary(0.05), delay: late + CLIMB });
      if (last?.player.boat && !out) { out = true; voices = new WeakMap(); count = 0; now.music.onCallOut(); }
    }),
    events.on('callout:whistle', ({ position }) => {
      const now = desk();
      if (!now) return;
      let who = voices.get(position);
      if (who === undefined) voices.set(position, who = count++ % 3);
      // It has to be found by ear, so nothing is added that would blur where it comes from.
      const d = now.mixer.distance(position);
      place(`jacket-${who}`, position, { gain: 0.5, reach: 38, room: 0.06, rate: vary(0.01), delay: Math.min(0.6, d / SPEED_OF_SOUND) });
    }),
    events.on('callout:saved', ({ position }) => {
      place('haul', position, { gain: 0.6, reach: 12, room: 0.08, rate: vary(0.04) });
      place('timber', position, { gain: 0.34, reach: 12, room: 0.08, rate: 1.05, delay: 0.32 });
      place('gasp', position, { gain: 0.34, reach: 12, room: 0.05, rate: vary(0.12), delay: 0.75 });
      desk()?.music.onSaved();
    }),
    events.on('callout:gone', ({ position }) => {
      // The Arranmore boat, answering for one of them, from the seaward side.
      const far = Math.hypot(position.x, position.z) || 1;
      const at = { x: position.x * (1 + 130 / far), y: position.y + 5, z: position.z * (1 + 130 / far) };
      for (const delay of [0.2, 1.75]) place('horn', at, { gain: 0.75, reach: 95, room: 0.7, delay });
      desk()?.music.onGone();
    }),
    events.on('callout:home', ({ position, saved }) => {
      out = false;
      place('timber', position, { gain: 0.4, reach: 14, room: 0.1, rate: 0.9 });
      place('water', position, { gain: 0.34, reach: 14, room: 0.1, rate: 0.7, delay: 0.1 });
      for (const delay of [0.5, 0.84]) place('pier-bell', position, { gain: 0.24, reach: 30, room: 0.5, delay });
      // Whoever is on the pier, and whoever is in the boat.
      if (saved) for (let i = 0; i <= saved; i++) place('whoop', position, { gain: 0.24 * vary(0.2), reach: 20, room: 0.3, rate: vary(0.12), delay: 0.5 + 0.35 * i * vary(0.3) });
      desk()?.music.onAshore(saved);
    }),
  ];
  return {
    off,
    update(state) {
      last = state;
      // Given up, by the menu.
      if (out && !state.player.boat) { out = false; desk()?.music.offCallOut(); }
    },
  };
}
