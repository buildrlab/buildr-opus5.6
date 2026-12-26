/* Two things that are only heard: a hand on her coat, and a mother looking for her child in the dark. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer } from './mixer';

/** Seconds she listens for him before she calls again, by the fire and on the shore. */
const NEAR = 4.2, FAR = 5.5;
/** However long it is taking. */
const LONGEST = 240;

export function darkSounds(events: EventBus, desk: () => { mixer: Mixer } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  type At = { x: number; y: number; z: number };
  /** Sorcha, for as long as he is lost. */
  let calling: { from: At; shore: boolean; since: number; next: number } | undefined;

  return {
    off: [
      events.on('saga:beat', ({ of, position }) => {
        const now = desk()?.mixer.ac.currentTime;
        if (now === undefined || !position) return;
        if (of === 'calls') calling = { from: position, shore: false, since: now, next: now + 0.8 };
        // The shore is a walk away, and she has gone quickly.
        else if (of === 'shore') calling = { from: position, shore: true, since: now, next: now + 3 };
        else if (of === 'horse') calling = undefined;
      }),
      events.on('folk:say', () => {
        if (!calling) return;
        if (!calling.shore) calling = undefined;
        else calling.next = Math.max(calling.next, desk()!.mixer.ac.currentTime + 4);
      }),
      events.on('chase:held', ({ position }) => {
        const mixer = desk()?.mixer;
        if (!mixer) return;
        // From behind, where she was not looking. The wool, the water in it, and the wind going out of her.
        const side = mixer.side(position.x - mixer.at.x, position.z - mixer.at.z);
        mixer.play('clutch', 0.72, { pan: side * 0.4, room: 0.06 });
        mixer.play('cloth', 0.34, { pan: side * 0.4, rate: 0.85, delay: 0.1 });
        mixer.play('breath-in', 0.2, { rate: 1.22, delay: 0.09, room: 0.05 });
        let at = 0.95;
        for (let i = 0; i < 6; i++) { mixer.play(i % 2 ? 'breath-in' : 'breath-out', (i % 2 ? 0.085 : 0.125) * 0.88 ** i, { rate: (1.1 - 0.03 * i) * vary(0.04), delay: at, room: 0.04 }); at += 0.46 + 0.05 * i; }
        // He has no more need of it.
        mixer.place('torch-click', position, { gain: 0.42, reach: 9, room: 0.08, delay: 1.75 });
      }),
    ],
    update({ cinematic, title, inside, player }) {
      const mixer = desk()?.mixer;
      if (!mixer || !calling) return;
      const now = mixer.ac.currentTime;
      if (title || now - calling.since > LONGEST) { calling = undefined; return; }
      if (now < calling.next || cinematic || inside || player.riding) return;
      const { shore, from } = calling, d = mixer.distance(from);
      calling.next = now + (shore ? FAR : NEAR) * vary(0.25);
      // Up the shore and back, so that one call is not where the last one was.
      const along = shore ? 26 * Math.sin((now - calling.since) * 0.11) : 0;
      mixer.place('tadhg', { x: from.x + along, y: from.y + 1.6, z: from.z + along }, { gain: shore ? 0.75 : 0.26, reach: shore ? 95 : 40, room: 0.45, rate: vary(0.02) });
      // The hill says it after her.
      if (d > 40) mixer.place('tadhg', { x: from.x + 90, y: from.y + 20, z: from.z - 60 }, { gain: 0.16, reach: 50, room: 0.9, delay: 0.75 });
    },
  };
}
