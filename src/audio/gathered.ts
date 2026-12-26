/*
 * Everybody in the one place, and none of them talking to her: the big night in the yard, the supper after the match, and the pub on the night of
 * the gale, with the door shut and the rain on the thatch. It goes on whether or not she is near enough to hear it, and it drops when somebody speaks to her.
 */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, GameState, World } from '../core/types';
import type { Mixer } from './mixer';
import type { Music } from './music';

type Of = NonNullable<GameEvents['saga:company']['of']>;
interface Spot { x: number; y: number; z: number }

const COMPANY: Record<Of, {
  /** How loud the talk is a few steps away, and how fast it goes. */
  talk: number; pace: number;
  /** Seconds between laughs, and between things put down on a table. Without one there are none. */
  laugh?: number; china: number;
  /** Behind a door, only the round part of it comes out. */
  shut?: true;
}> = {
  party: { talk: 0.34, pace: 1.05, laugh: 8, china: 9 },
  // They have buried nobody yet. They eat, and they talk low.
  supper: { talk: 0.2, pace: 0.9, china: 3.2 },
  shelter: { talk: 0.3, pace: 0.97, laugh: 21, china: 11, shut: true },
};
/** Two lots of people, neither at the speed of the other. */
const LOTS = [{ rate: 0.94, pan: -0.5 }, { rate: 1.1, pan: 0.45 }] as const;
const REACH = 11;
/** Metres past which there is nothing to be heard of it but the band. */
const GONE = 90;
/** Metres from the pub at which the eaves are over her, and at which the last of them has shut the door. */
const EAVES = 9, AWAY = 15;
/** Where people stand about in the yard. */
const RING = 5.4;

export function gatheredSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng, world: World | undefined): {
  off: (() => void)[];
  /** Ten times a second. */
  update(state: GameState): void;
} {
  let of: Of | null = null, next = { laugh: 0, china: 0, drip: 0 }, near = Infinity, spoken = false, shut = false;
  let bed: { level: GainNode; dull: BiquadFilterNode; pan: StereoPannerNode; sources: AudioBufferSourceNode[] } | undefined;
  let roof: { level: GainNode; source: AudioBufferSourceNode } | undefined;
  const between = (a: number, b: number) => a + (b - a) * rng();
  const door = () => world?.object?.userData.pub as Spot | undefined;
  const middle = (): Spot | undefined => (of === 'shelter' ? door() : undefined) ?? world?.sites.cottage?.position;
  const about = (p: Spot, r: number): Spot => { const a = rng() * Math.PI * 2; return { x: p.x + Math.sin(a) * r, y: p.y + 1.2, z: p.z + Math.cos(a) * r }; };

  const build = (mixer: Mixer) => {
    const talking = mixer.pick('murmur');
    if (!talking) return;
    const { ac } = mixer, level = ac.createGain(), dull = ac.createBiquadFilter(), pan = ac.createStereoPanner();
    level.gain.value = 0; dull.type = 'lowpass'; dull.Q.value = 0.5;
    dull.connect(level).connect(pan).connect(mixer.open);
    const sources = LOTS.map(({ rate, pan: side }) => {
      const s = ac.createBufferSource(), at = ac.createStereoPanner();
      s.buffer = talking; s.loop = true; s.playbackRate.value = rate; at.pan.value = side;
      s.connect(at).connect(dull); s.start(0, rng() * talking.duration);
      return s;
    });
    return { level, dull, pan, sources };
  };
  const drop = () => {
    bed?.sources.forEach((s) => s.stop());
    bed?.pan.disconnect();
    bed = undefined;
  };

  /** Rain on two feet of straw is hardly a noise at all. What is heard is the edge of it, running off in front of her. */
  const eaves = (mixer: Mixer, state: GameState, t: number) => {
    const pub = door(), fall = Math.min(1, Math.max(0, (state.storm - 0.3) / 0.6));
    const under = pub && !state.inside && !state.title ? Math.min(1, Math.max(0, (EAVES - mixer.distance(pub)) / 5)) * fall : 0;
    if (!roof && under > 0) {
      const buffer = mixer.pick('hood');
      if (!buffer) return;
      const { ac } = mixer, source = ac.createBufferSource(), low = ac.createBiquadFilter(), level = ac.createGain();
      source.buffer = buffer; source.loop = true; source.playbackRate.value = 0.7;
      low.type = 'lowpass'; low.frequency.value = 760; low.Q.value = 0.4; level.gain.value = 0;
      source.connect(low).connect(level).connect(mixer.open); source.start(0, rng() * buffer.duration);
      roof = { level, source };
    }
    roof?.level.gain.setTargetAtTime(0.5 * under, t, 0.4);
    if (!under || t < next.drip) return;
    next.drip = t + between(0.12, 0.5) / (0.4 + under);
    mixer.place('drip', { x: pub!.x + between(-3.5, 3.5), y: pub!.y, z: pub!.z + between(-1, 1) }, { gain: 0.16 * under * between(0.5, 1.2), reach: 6, rate: between(0.8, 1.7), room: 0.05 });
  };

  const update = (state: GameState) => {
    const mixer = desk()?.mixer;
    if (!mixer) return;
    const t = mixer.ac.currentTime, at = middle();
    eaves(mixer, state, t);
    if (!of || !at || state.title) { if (bed) { bed.level.gain.setTargetAtTime(0, t, 0.6); if (t > next.china + 6) drop(); } return; }
    near = mixer.distance(at); spoken = mixer.spokenTo;
    if (near > GONE) return drop();
    const { talk, pace, laugh, china, shut: indoors } = COMPANY[of];
    bed ??= build(mixer);
    if (!bed) return;
    // In a yard they are all round her, and behind a door they are all in the one place.
    const falls = (REACH / (REACH + Math.max(0, near - (indoors ? 2 : RING)))) ** 1.25;
    bed.level.gain.setTargetAtTime(talk * falls * (spoken || desk()!.music.seated ? 0.4 : 1), t, spoken ? 0.2 : 0.7);
    bed.dull.frequency.setTargetAtTime(indoors ? 780 : 1500 + 7000 * Math.exp(-near / 30), t, 0.4);
    bed.sources.forEach((s, i) => s.playbackRate.setTargetAtTime(LOTS[i]!.rate * pace, t, 0.5));
    bed.pan.pan.setTargetAtTime(mixer.side(at.x - mixer.at.x, at.z - mixer.at.z) * Math.min(0.75, near / 20), t, 0.3);
    // Whoever was the last in has shut the door.
    if (indoors && !shut && near > AWAY) { shut = true; mixer.place('latch-in', at, { gain: 0.7, reach: 14, room: 0.2 }); }
    // Nobody laughs over the top of what is being said to her, or bangs down a plate.
    if (spoken) { next.laugh = Math.max(next.laugh, t + 2.5); next.china = Math.max(next.china, t + 0.8); return; }
    const spot = () => (indoors ? at : about(at, between(3, RING)));
    const muffled = indoors ? 0.5 : 1;
    if (laugh && t > next.laugh) { next.laugh = t + laugh * between(0.6, 1.5); mixer.place('laugh', spot(), { gain: 0.3 * muffled, reach: REACH, room: 0.3, rate: between(0.92, 1.12) }); }
    if (t > next.china) { next.china = t + china * between(0.4, 1.7); mixer.place('china', spot(), { gain: 0.24 * muffled, reach: 8, room: 0.2, rate: between(0.9, 1.15) }); }
  };

  const off = [
    events.on('saga:company', ({ of: now }) => {
      const mixer = desk()?.mixer, t = mixer?.ac.currentTime ?? 0;
      if (now === of) return;
      of = now; shut = false;
      next = { laugh: t + between(3, 6), china: t + between(1, 3), drip: next.drip };
      desk()?.music.carry(now === 'party');
    }),
    // Two of them are dancing, and the yard is hard.
    events.on('music:beat', ({ beat, strength }) => {
      const mixer = desk()?.mixer, at = middle();
      // When the feet or the drum are hers, there is only the one beat to go by.
      if (!mixer || of !== 'party' || !at || near > 40 || desk()!.music.seated) return;
      const soft = spoken ? 0.5 : 1;
      mixer.place('shoe', about(at, RING), { gain: soft * (0.09 + 0.1 * strength) * between(0.8, 1.2), reach: 10, room: 0.2, rate: between(0.86, 0.98) });
      if (!beat && rng() < 0.5) mixer.place('stamp', about(at, RING), { gain: soft * 0.13, reach: 10, room: 0.2, rate: between(0.95, 1.1) });
    }),
    // The turn into the next tune is when somebody can't help it.
    events.on('music:tune', () => {
      const mixer = desk()?.mixer, at = middle();
      if (mixer && of === 'party' && at && near < GONE && !spoken) mixer.place('whoop', about(at, RING), { gain: 0.16, reach: 14, room: 0.4, rate: between(0.92, 1.1), delay: between(0.2, 0.7) });
    }),
    drop,
    () => { roof?.source.stop(); roof = undefined; },
  ];
  return { off, update };
}
