/* The staged moment in each night chase: a guard who sits down for a smoke on the very wall she is behind, and four of them running for the strand after her. Sent by src/chase/turns.ts as chase:turn. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, GameState, Surface } from '../core/types';
import type { Folk } from './folk';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

/** Footfalls a second between the four of them, at a run in wellingtons. */
const BOOTS = 9;

export function turnSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, folk: Folk, rng: Rng): { off: (() => void)[]; /** Every frame, once the listener has moved. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  type Turn = GameEvents['chase:turn'];
  /** A turn comes with a cut, and is sent before the ear has moved to the new picture. */
  const due: { turn: Turn; frames: number }[] = [];
  /** He lets the smoke out a good while after he has taken it in, unless something has got him up. */
  let breath: { at: number; from: Turn['position'] } | undefined;
  /** One match to one cigarette. */
  let struck = -9;
  /** When he took all four of them off down the strand. He is a long way away, and he means to be heard. */
  let led = -99;
  /** While they are after her, and when the next boot lands. */
  let race: { since: number; next: number } | undefined;

  /** What she is running on, and so are they. */
  let under: Surface = 'grass';

  /** Times he has heard something, this sitting. */
  let again = 0;
  const hear = ({ of, position }: Turn) => {
    const now = desk();
    if (!now) return;
    const { mixer } = now, t = mixer.ac.currentTime;
    const place = (key: string, gain: number, o: PlaceOptions = {}) => { mixer.place(key, position, { gain, reach: 10, room: 0.08, ...o }); };
    const boots = (n: number, from: number, gain: number, fade: number) => { for (let i = 0; i < n; i++) { const g = gain * fade ** i * vary(0.12), delay = from + 0.52 * i * vary(0.03); place('heel', g, { delay, rate: 0.8 * vary(0.05) }); place('grass', g * 0.8, { delay: delay + 0.02, rate: 0.85 * vary(0.08) }); } };
    if (of === 'comes') boots(4, 0.05, 0.6, 1.08);
    // A coat, a loose stone, and the breath that goes out of a man who has been on his feet since six.
    if (of === 'sits') { again = 0; place('cloth', 0.34, { delay: 0.3 }); place('rock', 0.4, { delay: 0.72, rate: 0.7 }); place('smoke-out', 0.26, { delay: 0.95, rate: 1.25 }); folk.guard('garda2', [{ text: 'Five minutes, Martin.', hold: 3 }], position); }
    if (of === 'match' && t - struck > 6) { struck = t; place('match', 0.42, { rate: vary(0.05) }); place('smoke-in', 0.22, { delay: 0.45 }); breath = { at: t + 2.4, from: position }; }
    if (of === 'draw') { place('smoke-in', 0.3, { delay: 0.3, rate: vary(0.06) }); breath = { at: t + 2.95, from: position }; }
    if (of === 'stir') place('growl', 0.22, { reach: 9, delay: 0.55, rate: 1.05 });
    if (of === 'hush') { mixer.play('shush', 0.2, { pan: -0.1, room: 0.04 }); place('pat', 0.34, { delay: 0.35, rate: 0.95 }); }
    if (of === 'missed') { breath = undefined; place('cloth', 0.4, { delay: 0.35 }); place('rock', 0.42, { delay: 0.45, rate: 0.8 }); boots(2, 0.7, 0.34, 1); folk.guard('garda2', again++ ? (again > 2 ? [{ text: 'Is that the same sheep?', hold: 1.95 }, { text: 'She should be in her bed.', hold: 2.1 }] : [{ text: 'There it is again.', hold: 1.95 }, { text: 'That sheep has a cough.', hold: 2.2 }]) : [{ text: "Who's there?", hold: 1.95 }, { text: 'A sheep.', hold: 2 }], position); }
    if (of === 'settles') { place('cloth', 0.28); place('rock', 0.26, { delay: 0.2, rate: 0.75 }); }
    if (of === 'goes') { breath = undefined; place('cloth', 0.32, { delay: 0.1 }); boots(9, 1, 0.48, 0.83); folk.guard('garda2', [{ text: 'Good night to you.', hold: 2 }], position); }
    if (of === 'seen') for (let i = 0; i < 4; i++) place('cloth', 0.34, { delay: 0.35 + 0.22 * i, reach: 14, rate: 1.15 * vary(0.12) });
  };

  return {
    off: [events.on('chase:turn', (turn) => {
      const now = desk();
      now?.music.onTurn(turn.of);
      race = turn.of === 'run' && now ? { since: now.mixer.ac.currentTime, next: 0 } : undefined;
      if (turn.of === 'away') led = now?.mixer.ac.currentTime ?? -99;
      due.push({ turn, frames: 2 });
    }), events.on('player:step', ({ surface }) => { under = surface; }), events.on('dog:bark', ({ position, kind }) => {
      const mixer = desk()?.mixer;
      if (mixer && kind === 'alert' && mixer.ac.currentTime - led < 9) mixer.place('bark', position, { gain: 0.62, reach: 60, room: 0.6, rate: vary(0.05) });
    })],
    update({ player }) {
      const mixer = desk()?.mixer;
      if (!mixer) return;
      for (let i = due.length - 1; i >= 0; i--) if (--due[i]!.frames <= 0) hear(due.splice(i, 1)[0]!.turn);
      const t = mixer.ac.currentTime;
      if (breath && t > breath.at) { mixer.place('smoke-out', breath.from, { gain: 0.24, reach: 10, room: 0.08, rate: vary(0.08) }); breath = undefined; }
      if (!race) return;
      if (t - race.since > 15) { race = undefined; return; }
      if (t < race.next) return;
      race.next = t + vary(0.45) / BOOTS;
      // Behind her, whichever way she runs, and strung out.
      const { x, y, z } = player.position, { x: vx, z: vz } = player.velocity, v = Math.hypot(vx, vz);
      if (v < 1) return;
      const back = 8 + 7 * rng(), wide = (rng() - 0.5) * 9, key = under === 'sand' || under === 'shingle' ? 'sand' : 'grass';
      const at = { x: x - (vx * back - vz * wide) / v, y, z: z - (vz * back + vx * wide) / v };
      mixer.place('heel', at, { gain: 0.5 * vary(0.2), reach: 14, rate: 0.72 * vary(0.08), room: 0.15 });
      mixer.place(key, at, { gain: 0.42 * vary(0.2), reach: 14, rate: 0.8 * vary(0.1), room: 0.1 });
    },
  };
}
