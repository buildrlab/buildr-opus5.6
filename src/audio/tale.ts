/* The old story, heard through the fire it is told at. Each picture in the smoke (src/saga/tale.ts) has a small sound of its own, timed to what moves in it, and stops when it goes. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, Tale } from '../core/types';
import type { Mixer } from './mixer';
import type { Music } from './music';

/** Something that goes on for as long as the picture does. */
type Bed = readonly [loop: 'surf' | 'air' | 'rain', gain: number, rate?: number];
/** One thing, at a second of the picture. `every` says it again until the picture goes. */
interface Cue { at: number; key: string; gain: number; rate?: number; pan?: number; every?: number; /** How much louder or softer it is each time. */ grows?: number }
interface Heard { beds?: readonly Bed[]; cues?: readonly Cue[] }

/** The rower in the picture leans back once in this long. */
const STROKE = 2.6;
const oars = (gain: number, grows = 1): Cue[] => [
  { at: 0.3, key: 'oar', gain: gain * 0.7, rate: 0.85, every: STROKE, grows },
  { at: 0.55, key: 'pull', gain, rate: 0.8, every: STROKE, grows },
];

const HEARD: Record<Tale, Heard> = {
  tory: { beds: [['surf', 0.34, 0.8], ['air', 0.3, 0.8]] },
  eye: { cues: [{ at: 0.5, key: 'lid', gain: 0.52 }] },
  foretold: { beds: [['air', 0.5, 0.6]] },
  tower: { beds: [['air', 0.42, 1.25], ['surf', 0.1, 0.8]], cues: [{ at: 1.6, key: 'gullfar', gain: 0.3, pan: -0.4 }, { at: 4.4, key: 'gullfar', gain: 0.2, pan: 0.4, rate: 0.94 }] },
  robbed: { beds: [['surf', 0.14, 0.8]], cues: [...oars(0.26), { at: 2.1, key: 'moo', gain: 0.32, pan: 0.15 }] },
  over: { beds: [['surf', 0.14, 0.8]], cues: oars(0.18, 1.35) },
  forge: { cues: [{ at: 0.6, key: 'anvil', gain: 0.5, every: 1.5 }] },
  stranger: { beds: [['rain', 0.7, 0.8]], cues: [1, 2.5, 4].map((at, i) => ({ at, key: 'rock', gain: 0.55 + 0.12 * i, rate: 0.68 })) },
  iron: { cues: [{ at: 1.25, key: 'quench', gain: 0.6 }] },
  afraid: {},
  home: { cues: [{ at: 0.4, key: 'cowbell', gain: 0.24, every: 1.9 }, { at: 1.15, key: 'cowbell', gain: 0.14, rate: 1.01, every: 1.9 }, ...[0, 0.42, 0.95, 1.37].map((at, i) => ({ at: 0.3 + at, key: 'hoof-grass', gain: i % 2 ? 0.26 : 0.34, rate: 0.82, every: 1.9 }))] },
  dan: { beds: [['air', 0.42, 1.5], ['surf', 0.16, 1.1], ['rain', 0.12, 0.9]], cues: oars(0.28) },
  boards: { cues: [{ at: 0.3, key: 'lap', gain: 0.4, rate: 0.75, pan: -0.3, every: 3.1 }, { at: 1.9, key: 'lap', gain: 0.28, rate: 0.65, pan: 0.3, every: 3.1 }] },
  turned: { beds: [['surf', 0.16, 0.8]], cues: oars(0.26, 0.88) },
};

/** All of it together, under somebody reading. */
const SMOKE = 0.42;
/** No picture stays up longer than this. */
const LONGEST = 12;

export function taleSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music; ambience: { dim: number } } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  let up: { from: number; due: Cue[]; into: AudioNode; clear(): void } | undefined;

  const show = ({ of }: GameEvents['saga:tale']) => {
    up?.clear();
    up = undefined;
    const now = desk();
    if (!now) return;
    const { mixer, music, ambience } = now, { ac } = mixer, from = ac.currentTime;
    music.onTale(of);
    ambience.dim = of ? 0.45 : 1;
    if (!of) return;
    // What gets through the smoke is the round part of a sound, and none of the edge.
    const smoke = ac.createGain(), dull = ac.createBiquadFilter(), room = ac.createGain();
    dull.type = 'lowpass'; dull.frequency.value = 1500; dull.Q.value = 0.4;
    smoke.gain.setValueAtTime(0, from);
    smoke.gain.linearRampToValueAtTime(SMOKE, from + 0.5);
    room.gain.value = 0.35;
    dull.connect(smoke).connect(mixer.effects);
    smoke.connect(room).connect(mixer.room);
    const { beds = [], cues = [] } = HEARD[of];
    const going = beds.flatMap(([loop, gain, rate = 1]) => {
      const buffer = mixer.pick(loop);
      if (!buffer) return [];
      const src = ac.createBufferSource(), level = ac.createGain();
      src.buffer = buffer; src.loop = true; src.playbackRate.value = rate; level.gain.value = gain;
      src.connect(level).connect(dull);
      src.start(from, rng() * buffer.duration);
      return [src];
    });
    const clear = () => {
      const t = ac.currentTime;
      smoke.gain.cancelScheduledValues(t);
      smoke.gain.setTargetAtTime(0, t, 0.3);
      // One of its own, so that there is always something to say when it is over.
      const last = ac.createConstantSource();
      last.onended = () => { smoke.disconnect(); room.disconnect(); };
      last.start(t); last.stop(t + 3);
      for (const src of going) src.stop(t + 2.5);
    };
    up = { from, due: cues.map((c) => ({ ...c })), into: dull, clear };
  };

  return {
    off: [events.on('saga:tale', show)],
    // Handed out as they fall due, so that a picture tapped away leaves nothing behind it.
    update() {
      const mixer = desk()?.mixer;
      if (!mixer || !up) return;
      const at = mixer.ac.currentTime - up.from;
      for (const c of up.due) if (c.at < at + 0.12 && c.at < LONGEST) {
        mixer.play(c.key, c.gain * vary(0.08), { rate: (c.rate ?? 1) * vary(0.02), pan: c.pan, delay: Math.max(0, c.at - at), to: up.into });
        c.at += c.every ?? Infinity;
        c.gain *= c.grows ?? 1;
      }
    },
  };
}
