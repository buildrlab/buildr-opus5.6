/* The wrenboys at a door: knuckles on it, whoever is behind it, and a tune that can stop dead. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { Mixer } from './mixer';
import type { Music } from './music';

export function wrenSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng): { off: (() => void)[] } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  return {
    off: [
      events.on('wren:knock', ({ position }) => { desk()?.mixer.place('knock', position, { gain: 0.6, reach: 12, room: 0.3, rate: vary(0.04) }); }),
      events.on('wren:cheer', ({ position, size }) => {
        const mixer = desk()?.mixer;
        if (!mixer) return;
        const big = Math.min(1, Math.max(0, size));
        mixer.place('applause', position, { gain: 0.2 + 0.3 * big, reach: 14, room: 0.25, rate: vary(0.05) });
        const { x, y, z } = position;
        for (let i = 0; i < 2 + Math.round(5 * big); i++) mixer.place(i % 3 === 2 ? 'whoop' : 'cheer', { x: x + 5 * (rng() - 0.5), y, z: z + 5 * (rng() - 0.5) }, { gain: (0.13 + 0.12 * big) * vary(0.3), reach: 14, room: 0.3, rate: vary(0.08), delay: 0.05 + 0.5 * rng() });
      }),
      events.on('wren:caught', ({ position }) => { desk()?.mixer.place('laugh', position, { gain: 0.42, reach: 12, room: 0.25, rate: vary(0.06), delay: 0.1 }); }),
      events.on('wren:hush', ({ on }) => desk()?.music.hold(on)),
    ],
  };
}
