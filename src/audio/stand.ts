/* Everybody standing round a close finish, as one sound that rises and falls with them, and stops when they hold their breath. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Mixer } from './mixer';

type Tense = GameEvents['crowd:tense'];

/** Three lots of seven people talking, none of them at the same speed, and where each lot stands. */
const LOTS = [{ rate: 0.93, pan: -0.45 }, { rate: 1.07, pan: 0.05 }, { rate: 1.22, pan: 0.5 }] as const;
/** What is left of a voice when there are too many of them to tell apart. */
const THROATS = [{ hz: 560, q: 1.3, gain: 1 }, { hz: 1080, q: 1.6, gain: 0.7 }, { hz: 2500, q: 1.4, gain: 0.16 }] as const;
const REACH = 34;
/** Seconds from the breath to the roar, half of them silent, and how long it can be held. */
const HELD = 0.95;
const FAINT = 2.4;

export function standSounds(events: EventBus, desk: () => { mixer: Mixer } | undefined, rng: Rng): {
  off: (() => void)[];
  /** Ten times a second. */
  update(): void;
  /** A roar: the seconds it has still to wait, and how much louder it is for having been kept in. They are done waiting once it comes. */
  burst(): { wait: number; lift: number };
} {
  let bed: { level: GainNode; talk: GainNode; roar: GainNode; pan: StereoPannerNode; sources: AudioBufferSourceNode[] } | undefined;
  let last: (Omit<Tense, 'position'> & { position: { x: number; y: number; z: number }; at: number }) | undefined;
  let heldAt = -99, gaspedAt = -99, shoutAt = 0, sway = 0;
  const between = (a: number, b: number) => a + (b - a) * rng();

  const build = (mixer: Mixer) => {
    const talking = mixer.pick('murmur'), noise = mixer.pick('noise');
    if (!talking || !noise) return;
    const { ac } = mixer, gain = (v: number, to: AudioNode) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
    const pan = ac.createStereoPanner(), sources: AudioBufferSourceNode[] = [];
    pan.connect(mixer.open);
    const level = gain(0, pan), talk = gain(1, level), roar = gain(0, level);
    const play = (buffer: AudioBuffer, rate: number, to: AudioNode) => {
      const s = ac.createBufferSource();
      s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
      s.connect(to); s.start(0, rng() * buffer.duration);
      sources.push(s);
    };
    for (const { rate, pan: side } of LOTS) {
      const at = ac.createStereoPanner();
      at.pan.value = side; at.connect(talk);
      play(talking, rate, at);
    }
    for (const { hz, q, gain: g } of THROATS) {
      const f = ac.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q;
      f.connect(gain(g, roar));
      play(noise, 1, f);
    }
    return { level, talk, roar, pan, sources };
  };

  const drop = () => {
    if (!bed) return;
    const { pan, sources } = bed;
    for (const s of sources) s.stop();
    pan.disconnect();
    bed = undefined;
  };

  const update = () => {
    const mixer = desk()?.mixer;
    if (!mixer || !last) return;
    const { ac } = mixer, t = ac.currentTime, { position, size, at } = last;
    // Whoever was asking has stopped asking: they settle, and after that there is nothing to keep going.
    const level = t - at > 0.5 ? 0 : last.level;
    if (t - at > 5) { drop(); last = undefined; return; }
    bed ??= build(mixer);
    if (!bed) return;
    const holding = t - heldAt < FAINT, many = Math.sqrt(Math.min(1, size * 2)), d = mixer.distance(position);
    const near = (REACH / (REACH + d)) ** 1.25 * (0.2 + 0.8 * many);
    // A crowd is never quite as loud as it was a second ago.
    sway += (between(-1, 1) - sway) * 0.16;
    const loud = holding || level <= 0 ? 0 : (0.12 + 0.35 * level ** 1.4) * (1 + 0.5 * sway) * near;
    bed.level.gain.setTargetAtTime(loud, t, holding ? 0.045 : level > 0 ? 0.4 : 0.9);
    bed.talk.gain.setTargetAtTime(1 - 0.35 * level, t, 0.5);
    bed.roar.gain.setTargetAtTime(1.5 * level * level * many, t, 0.5);
    // Talk goes up in pitch and hurries as it matters more.
    LOTS.forEach(({ rate }, i) => bed!.sources[i]!.playbackRate.setTargetAtTime(rate * (1 + 0.17 * level), t, 0.6));
    bed.pan.pan.setTargetAtTime(mixer.side(position.x - mixer.at.x, position.z - mixer.at.z) * 0.6, t, 0.3);
    if (holding || level < 0.2 || t < shoutAt) return;
    // One of them can't keep it in.
    if (shoutAt) {
      const wide = 6 + 26 * size;
      mixer.place(rng() < 0.3 ? 'whoop' : 'cheer', { x: position.x + between(-wide, wide), y: position.y, z: position.z + between(-wide, wide) },
        { gain: (0.05 + 0.07 * level) * between(0.7, 1.2), reach: REACH, room: 0.35, rate: between(0.9, 1.12) });
    }
    shoutAt = t + (3.4 - 2.2 * level) * between(0.6, 1.5);
  };

  const off = [
    events.on('crowd:tense', ({ position: { x, y, z }, size, level }) => {
      const at = desk()?.mixer.ac.currentTime;
      if (at === undefined || (level <= 0 && !last)) return;
      last = { position: { x, y, z }, size, level, at };
    }),
    events.on('crowd:breath', ({ position }) => {
      const mixer = desk()?.mixer, t = mixer?.ac.currentTime ?? 0;
      // Nobody is there to hold it, or they were never worried.
      if (!mixer || !last || t - last.at > 1) return;
      const { size } = last;
      heldAt = t;
      update();
      // Once is a crowd. Every few seconds is a pair of bellows.
      if (t - gaspedAt < 4) return;
      gaspedAt = t;
      const wide = 5 + 20 * size;
      for (let i = 0; i < 2 + Math.round(3 * size); i++) mixer.place('indraw', { x: position.x + between(-wide, wide), y: position.y, z: position.z + between(-wide, wide) }, { gain: 0.3 * between(0.7, 1.2), reach: REACH, room: 0.2, rate: between(0.9, 1.15), delay: 0.07 * i * rng() });
    }),
    // It was put back in play, and so they can breathe.
    events.on('alley:hit', () => { heldAt = -99; }),
  ];
  return {
    off, update,
    burst() {
      const t = desk()?.mixer.ac.currentTime ?? 0, tense = !!last && t - last.at < 1 && last.level > 0, held = t - heldAt;
      const wait = held < FAINT ? Math.max(0, HELD - held) : 0;
      if (tense || held < FAINT) { heldAt = t + wait - FAINT; shoutAt = t + 3; }
      return { wait, lift: tense || held < FAINT ? 1.6 : 1 };
    },
  };
}
