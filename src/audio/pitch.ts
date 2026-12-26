/* The Gaelic pitch: boots, ash, leather, and a crowd of eleven people and whoever else is about. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

type Place = GameEvents['gaa:kick']['position'];

/** The eleven at the wall: how many of them shout, how loudly, and how hard they clap. */
const PEOPLE = {
  point: { key: 'cheer', voices: 4, gain: 0.13, clap: 0.2 },
  two: { key: 'cheer', voices: 6, gain: 0.15, clap: 0.26 },
  goal: { key: 'cheer', voices: 9, gain: 0.18, clap: 0.36 },
  wide: { key: 'ohh', voices: 6, gain: 0.14, clap: 0 },
  saved: { key: 'ohh', voices: 2, gain: 0.09, clap: 0.32 },
} as const;

/** And everybody else who came to watch. */
const CROWD = {
  point: [['gull', 0.2, 0.15], ['yip', 0.18, 0.5]],
  two: [['gull', 0.24, 0.1], ['gull', 0.2, 0.55], ['yip', 0.2, 0.4], ['sheep', 0.2, 1.1]],
  goal: [['gull', 0.28, 0.05], ['yip', 0.24, 0.2], ['gull', 0.24, 0.45], ['sheep', 0.26, 0.7], ['bark', 0.2, 0.9], ['lamb', 0.2, 1.15], ['whinny', 0.2, 1.4], ['gull', 0.2, 1.7], ['wings', 0.2, 0.3]],
  // One sheep. It says what everybody is thinking.
  wide: [['sheep', 0.24, 0.55]],
  saved: [['yip', 0.24, 0.15], ['yip', 0.2, 0.6]],
} as const;

export function pitchSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng, burst: () => { wait: number; lift: number }): { off: (() => void)[]; /** Ten times a second. */ update(): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  const place = (key: string, at: Place, gain: number, o: PlaceOptions = {}) => desk()?.mixer.place(key, at, { reach: 16, room: 0.35, rate: vary(0.05), ...o, gain });
  const hit = (speed: number) => Math.min(1, speed / 16);
  let bouncedAt = -1, bounced = 0;
  let wall: Place | undefined;
  let talk: { level: GainNode; pan: StereoPannerNode } | undefined;
  /** They chat until she steps up to it, and then nobody breathes. */
  const chatter = (hush: GameEvents['gaa:crowd']['hush']) => {
    const mixer = desk()?.mixer;
    if (!mixer || (!talk && !hush)) return;
    const { ac } = mixer;
    if (!talk) {
      const buffer = mixer.pick('murmur');
      if (!buffer) return;
      const s = ac.createBufferSource(), level = ac.createGain(), pan = ac.createStereoPanner();
      s.buffer = buffer; s.loop = true; level.gain.value = 0;
      s.connect(level).connect(pan).connect(mixer.open);
      s.start(0, rng() * buffer.duration);
      talk = { level, pan };
    }
    const d = wall ? mixer.distance(wall) : 1e3, t = ac.currentTime;
    const loud = hush === 'easy' ? 0.2 : hush === 'watch' ? 0.09 : hush === 'still' ? 0.025 : 0;
    talk.level.gain.setTargetAtTime(d > 110 ? 0 : loud / (1 + (d / 26) ** 1.6), t, hush === 'still' ? 0.25 : 0.7);
    if (wall) talk.pan.pan.setTargetAtTime(mixer.side(wall.x - mixer.at.x, wall.z - mixer.at.z) * 0.6, t, 0.3);
  };
  let mood: GameEvents['gaa:crowd']['hush'] = null;
  /** Not a stadium. You could name every one of them. */
  const people = (kind: keyof typeof PEOPLE) => {
    if (!wall) return;
    const { key, voices, gain, clap } = PEOPLE[kind];
    const spot = () => ({ x: wall!.x + (rng() - 0.5) * 11, y: wall!.y + 1.5, z: wall!.z + (rng() - 0.5) * 11 }) as Place;
    for (let i = 0; i < voices; i++) place(key, spot(), gain * vary(0.3), { reach: 34, room: 0.3, delay: 0.08 + 0.36 * rng() + (i > 5 ? 0.7 * rng() : 0), rate: vary(0.09) });
    if (clap) { place('applause', spot(), clap, { reach: 34, room: 0.25, delay: kind === 'saved' ? 0.2 : 0.45 }); if (kind === 'goal') place('applause', spot(), clap * 0.8, { reach: 34, room: 0.25, delay: 1.3, rate: 0.93 }); }
  };
  /** A few hundred of them: hands first, a spread of throats over the top, and it takes a while to die down. */
  const roar = ({ position: { x, y, z }, size, mood }: GameEvents['crowd:roar']) => {
    const big = Math.min(1, Math.max(0, size)), wide = 8 + 30 * big, glad = mood === 'joy';
    const spot = () => ({ x: x + (rng() - 0.5) * wide, y: y + 1.5, z: z + (rng() - 0.5) * wide }) as Place;
    const n = 3 + Math.round(8 * big), { wait, lift } = burst();
    for (let i = 0; i < n; i++) place(glad ? (i % 4 === 3 ? 'whoop' : 'cheer') : 'ohh', spot(), (0.1 + 0.07 * big) * lift * vary(0.3), { reach: 34, room: 0.4, delay: wait + 0.04 + (glad ? 1.1 : 0.4) * rng() ** 1.6, rate: vary(0.1) });
    if (glad) for (let i = 0; i < 1 + Math.round(3 * big); i++) place('applause', spot(), (0.16 + 0.12 * big) * lift * vary(0.15), { reach: 34, room: 0.35, delay: wait + 0.1 + 0.62 * i, rate: 0.9 + 0.2 * rng() });
  };
  const off = [
    events.on('crowd:roar', roar),
    events.on('gaa:crowd', (e) => { wall = e.position.clone(); mood = e.hush; chatter(mood); desk()?.music.onHush(mood); }),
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
    events.on('gaa:net', ({ position, speed }) => { place('net', position, 0.22 + 0.26 * hit(speed), { reach: 20, room: 0.2 }); }),
    events.on('gaa:whistle', ({ position }) => { place('referee', position, 0.2, { reach: 30, room: 0.5, rate: 1 }); }),
    events.on('gaa:score', ({ position, kind }) => {
      const now = desk();
      if (!now) return;
      if (kind === 'point' || kind === 'two' || kind === 'goal') now.music.onScore(kind);
      people(kind);
      for (const [who, gain, delay] of CROWD[kind]) {
        const a = rng() * Math.PI * 2, d = 12 + 14 * rng();
        place(who, { x: position.x + Math.sin(a) * d, y: position.y + 2, z: position.z + Math.cos(a) * d } as Place, gain, { reach: 30, room: 0.45, delay: delay * vary(0.2), rate: vary(0.07) });
      }
    }),
  ];
  return { off, update() { if (mood) chatter(mood); } };
}
