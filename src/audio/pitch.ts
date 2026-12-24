/* The Gaelic pitch: boots, ash, leather, and a crowd that is not strictly human. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

type Place = GameEvents['gaa:kick']['position'];

/** Everybody who came to watch, sitting along the wall. */
const CROWD = {
  point: [['gull', 0.2, 0.15], ['yip', 0.18, 0.5]],
  two: [['gull', 0.24, 0.1], ['gull', 0.2, 0.55], ['yip', 0.2, 0.4], ['sheep', 0.2, 1.1]],
  goal: [['gull', 0.28, 0.05], ['yip', 0.24, 0.2], ['gull', 0.24, 0.45], ['sheep', 0.26, 0.7], ['bark', 0.2, 0.9], ['lamb', 0.2, 1.15], ['whinny', 0.2, 1.4], ['gull', 0.2, 1.7], ['wings', 0.2, 0.3]],
  // One sheep. It says what everybody is thinking.
  wide: [['sheep', 0.24, 0.55]],
  saved: [['yip', 0.24, 0.15], ['yip', 0.2, 0.6]],
} as const;

export function pitchSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng): (() => void)[] {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  const place = (key: string, at: Place, gain: number, o: PlaceOptions = {}) => desk()?.mixer.place(key, at, { reach: 16, room: 0.35, rate: vary(0.05), ...o, gain });
  const hit = (speed: number) => Math.min(1, speed / 16);
  let bouncedAt = -1, bounced = 0;
  return [
    events.on('gaa:kick', ({ position, power, from }) => {
      place('boot', position, 0.42 + 0.5 * power, { rate: (1.1 - 0.16 * power) * vary(0.04) });
      if (from === 'ground') place('grass', position, 0.24 + 0.2 * power, { rate: 0.8 });
    }),
    events.on('gaa:puck', ({ position, power }) => { place('ash', position, 0.4 + 0.55 * power, { reach: 22, room: 0.55, rate: (1.06 - 0.1 * power) * vary(0.04) }); }),
    events.on('gaa:bounce', ({ position, speed, ball }) => {
      // A ball rolling to rest reports every blade of grass. Only what an ear would call a bounce gets a sound.
      const now = desk()?.mixer.ac.currentTime ?? 0;
      if (speed < 1.2 || (now - bouncedAt < 0.12 && speed < bounced * 1.5)) return;
      bouncedAt = now; bounced = speed;
      place(ball, position, (ball === 'football' ? 0.5 : 0.36) * hit(speed) ** 0.7, { reach: 12, room: 0.15, rate: (0.94 + 0.1 * hit(speed)) * vary(0.05) });
    }),
    events.on('gaa:catch', ({ position }) => { place('hands', position, 0.34, { reach: 9, room: 0.12 }); }),
    events.on('gaa:solo', ({ position }) => { place('boot', position, 0.2, { reach: 9, room: 0.1, rate: 1.25 * vary(0.05) }); }),
    events.on('gaa:post', ({ position, speed }) => { place('post', position, 0.3 + 0.6 * hit(speed), { reach: 34, room: 0.7, rate: vary(0.02) }); }),
    events.on('gaa:net', ({ position, speed }) => { place('net', position, 0.35 + 0.45 * hit(speed), { reach: 20, room: 0.2 }); }),
    events.on('gaa:whistle', ({ position }) => { place('referee', position, 0.2, { reach: 30, room: 0.5, rate: 1 }); }),
    events.on('gaa:score', ({ position, kind }) => {
      const now = desk();
      if (!now) return;
      if (kind === 'point' || kind === 'two' || kind === 'goal') now.music.onScore(kind);
      for (const [who, gain, delay] of CROWD[kind]) {
        const a = rng() * Math.PI * 2, d = 12 + 14 * rng();
        place(who, { x: position.x + Math.sin(a) * d, y: position.y + 2, z: position.z + Math.cos(a) * d } as Place, gain, { reach: 30, room: 0.45, delay: delay * vary(0.2), rate: vary(0.07) });
      }
    }),
  ];
}
