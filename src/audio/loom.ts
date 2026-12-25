/* A wooden loom in a small room: the cord snaps, the shuttle rattles down the race into its box, and the batten knocks. People said you could tell who was weaving from the road. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Mixer } from './mixer';

export function loomSounds(events: EventBus, desk: () => { mixer: Mixer } | undefined, rng: Rng): (() => void)[] {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  const play = (key: string, gain: number, o?: Parameters<Mixer['play']>[2]) => desk()?.mixer.play(key, gain, { room: 0.12, ...o });
  return [
    events.on('loom:yarn', () => play('cloth', 0.2, { rate: 1.3 * vary(0.08) })),
    events.on('loom:throw', ({ side }: GameEvents['loom:throw']) => {
      // Her left is on the left.
      const pan = -0.45 * side;
      play('tack', 0.32, { rate: 0.8 * vary(0.06), pan });
      play('swish', 0.09, { rate: 1.5 * vary(0.06), pan: pan * 0.3 });
      // Over the threads, a little lower than it set out.
      for (let i = 0; i < 7; i++)
        play('tick', 0.05 * vary(0.4), {
          rate: (0.75 - 0.02 * i) * vary(0.06),
          delay: 0.05 + i * 0.05,
          pan: pan * (1 - i / 3),
          room: 0.06,
        });
    }),
    events.on('loom:land', ({ side }: GameEvents['loom:land']) => play('knock', 0.2, { rate: 1.7 * vary(0.05), pan: -0.45 * side })),
    events.on('loom:beat', ({ force }: GameEvents['loom:beat']) => {
      play('timber', 0.34 * force, { rate: 1.15 * vary(0.04), delay: 0.055, room: 0.2 });
      play('board', 0.24 * force, { rate: 0.85 * vary(0.05), delay: 0.06 });
      play('cloth', 0.08, { rate: 0.8, delay: 0.05 });
    }),
    events.on('loom:tread', () => {
      play('wood', 0.13, { rate: 0.8 * vary(0.08), delay: 0.12, lowpass: 1600 });
      play('ratchet', 0.03, { rate: 0.6 * vary(0.1), delay: 0.17 });
    }),
    events.on('loom:tap', () => play('tack', 0.1, { rate: 0.6 * vary(0.05), lowpass: 1800 })),
    events.on('loom:caught', () => {
      play('knock', 0.32, { rate: 0.8 * vary(0.05) });
      play('ratchet', 0.12, { rate: 0.6, delay: 0.04 });
    }),
    events.on('loom:part', () => play('twang', 0.08, { rate: 1.2, delay: 0.1 })),
    events.on('loom:cut', () => {
      play('swish', 0.16, { rate: 0.9 });
      play('cloth', 0.34, { rate: 0.8, delay: 0.3 });
    }),
  ];
}
