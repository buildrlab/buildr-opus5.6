/* Hard shoes on a half-door, iron on a stony road, a hand on top of a wall, and a black horse that is not a horse. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, GameState } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';
import type { Saddle } from './pony';

type Place = GameEvents['bowls:throw']['position'];

/** The boot weighs exactly this, and no fish ever has. */
const isBoot = (kg: number) => Math.abs(kg - 1.1) < 1e-9;

/** The notes of the Púca's lights, in the key of the reel it runs to. */
const LADDER = [64, 67, 69, 71, 74, 76, 79, 81, 83, 86, 88, 91] as const;

export type Outcome = 'won' | 'done' | 'lost';
/** How a game ended, as far as an ear needs to know. Nothing, where the game already has an ending of its own to play. */
function outcome(id: string, score: number, note: string): Outcome | undefined {
  switch (id) {
    case 'race': case 'row': return score >= 100 ? undefined : score > 50 ? 'done' : 'lost';
    case 'alley': return note.startsWith('Won') ? undefined : 'lost';
    case 'trial': return note.startsWith('Out') ? 'lost' : 'won';
    case 'pocfada': return note.includes('the light went') ? 'lost' : note.includes('three pucks') ? 'done' : undefined;
    case 'fish': return score > 0 ? undefined : 'lost';
    case 'pitch': return score >= 60 ? 'won' : score > 0 ? 'done' : 'lost';
    case 'bike': case 'loom': case 'bowls': case 'bodhran': case 'dance': return score >= 70 ? 'won' : 'done';
    // The Púca, the call-out and the wrenboys finish in their own way.
    default: return undefined;
  }
}

export function gameSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music; saddle: Saddle } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  /** When the black horse went up on its hind legs. */
  let reared = -99;
  const place = (key: string, at: Place, gain: number, o: Partial<PlaceOptions> = {}) => desk()?.mixer.place(key, at, { reach: 14, room: 0.2, rate: vary(0.05), ...o, gain });
  const play = (key: string, gain: number, o?: Parameters<Mixer['play']>[2]) => desk()?.mixer.play(key, gain, o);

  /** The bowl on the ground, which is one long sound and not many. */
  let rolling: { level: GainNode; pan: StereoPannerNode; tone: BiquadFilterNode; src: AudioBufferSourceNode } | undefined;
  let rolledAt = -1e9;
  const roll = ({ position, speed, road }: GameEvents['bowls:roll']) => {
    const mixer = desk()?.mixer;
    if (!mixer) return;
    const { ac } = mixer, t = ac.currentTime;
    if (!rolling) {
      const buffer = mixer.pick('rolling');
      if (!buffer) return;
      const src = ac.createBufferSource(), level = ac.createGain(), pan = ac.createStereoPanner(), tone = ac.createBiquadFilter();
      src.buffer = buffer; src.loop = true; level.gain.value = 0; tone.type = 'lowpass';
      src.connect(tone).connect(level).connect(pan).connect(mixer.open);
      src.start(0, rng() * buffer.duration);
      rolling = { level, pan, tone, src };
    }
    rolledAt = t;
    const push = Math.min(1, speed / 14);
    rolling.level.gain.setTargetAtTime(((road ? 0.34 : 0.13) * push ** 0.8) / (1 + (mixer.distance(position) / 16) ** 1.5), t, 0.05);
    rolling.tone.frequency.setTargetAtTime(road ? 1400 + 5200 * push : 420, t, 0.05);
    rolling.src.playbackRate.setTargetAtTime(0.65 + 0.6 * push, t, 0.08);
    rolling.pan.pan.setTargetAtTime(mixer.side(position.x - mixer.at.x, position.z - mixer.at.z) * 0.6, t, 0.1);
  };

  let vaulting = false;
  /** Teeth of the reel still to go past, and when the next one does. */
  let toothAt = 0;
  const teeth = ({ out, tension }: GameEvents['fish:reel']) => {
    const ac = desk()?.mixer.ac;
    if (!ac) return;
    // A fish running is a buzz. Winding is a click at a time, and slower the harder it pulls.
    const gap = out ? 0.019 : 0.05 + 0.075 * Math.min(1, tension);
    const from = ac.currentTime + 0.01, until = from + (out ? 0.075 : 0.13);
    if (toothAt < from) toothAt = from + gap * 0.4 * rng();
    for (; toothAt < until; toothAt += gap * vary(0.06)) play('ratchet', out ? 0.17 : 0.13, { rate: (out ? 1.16 + 0.16 * tension : 0.92 + 0.12 * tension) * vary(0.02), delay: toothAt - ac.currentTime, pan: 0.1, room: 0.06 });
  };
  let finishedAt = -9;
  const off = [
    // The starter's drum: three knocks and a bang, and everybody on the wall lets go of their breath.
    events.on('sport:count', ({ left }) => {
      desk()?.music.cue(left ? [['bodhran', 2, 0, 0.95, 1], ['bouzouki', 57, 0, 0.6, 0.3]] : [['bodhran', 1, 0, 1, 1], ['bouzouki', 50, 0, 0.9, 1.2], ['bouzouki', 57, 0.01, 0.9, 1.2], ['bouzouki', 62, 0.02, 0.9, 1.2]], 0.25);
      play('ash', left ? 0.16 : 0.3, { rate: left ? 0.8 : 1.05, room: left ? 0.3 : 0.5 });
      if (!left) for (let i = 0; i < 4; i++) play(i % 2 ? 'whoop' : 'cheer', 0.14 * vary(0.25), { delay: 0.12 + 0.4 * rng(), pan: (rng() - 0.5) * 1.5, room: 0.45, rate: vary(0.1) });
    }),
    events.on('sport:mark', ({ good }) => desk()?.music.cue(good
      ? [['harp', 81, 0, 0.9, 1.5], ['glass', 81, 0, 0.6, 1], ['harp', 86, 0.1, 0.95, 1.6], ['glass', 86, 0.1, 0.7, 1.2]]
      : [['harp', 64, 0, 0.75, 0.9], ['harp', 61, 0.12, 0.75, 1]])),
    events.on('sport:result', ({ id, score, note }) => {
      const now = desk(), how = outcome(id, score, note);
      if (!now || !how) return;
      const t = now.mixer.ac.currentTime;
      if (t - finishedAt < 2) return;
      finishedAt = t;
      now.music.onResult(how);
      if (how === 'won') for (let i = 0; i < 3; i++) play(i ? 'whoop' : 'cheer', 0.12 * vary(0.2), { delay: 0.7 + 0.35 * i * vary(0.3), pan: (rng() - 0.5) * 1.3, room: 0.4, rate: vary(0.1) });
      else if (how === 'lost') play('ohh', 0.1, { delay: 0.35, pan: 0.3, room: 0.35, rate: vary(0.06) });
    }),
    // The picture goes back to look at that again, and comes home.
    events.on('film:roll', () => { play('swish', 0.4, { rate: 0.32, room: 0.4 }); play('wings', 0.12, { rate: 0.5, room: 0.4 }); }),
    events.on('film:cut', () => { play('swish', 0.26, { rate: 0.6, room: 0.25 }); play('click', 0.08, { delay: 0.12, rate: 0.7 }); }),
    // The ball alley: skin, then concrete, and the walls giving it back.
    events.on('alley:hit', ({ position, power, clean }) => { place('hands', position, 0.34 + 0.34 * power, { rate: (clean ? 1.18 : 0.98) * vary(0.04), room: 0.34, reach: 20 }); if (clean) place('sliotar', position, 0.2, { rate: 0.8 * vary(0.03), room: 0.34, reach: 20 }); }),
    events.on('alley:wall', ({ position, speed }) => { const k = Math.min(1, speed / 17); place('sliotar', position, 0.1 + 0.5 * k, { rate: (0.74 + 0.16 * k) * vary(0.04), room: 0.5, reach: 24 }); place('football', position, 0.16 * k, { rate: 1.5 * vary(0.04), room: 0.5, reach: 24 }); }),
    events.on('alley:floor', ({ position, speed }) => { const k = Math.min(1, speed / 8); place('sliotar', position, 0.06 + 0.26 * k, { rate: (0.62 + 0.1 * k) * vary(0.04), room: 0.42, reach: 20 }); }),
    events.on('fish:cast', ({ power }) => { play('whip', 0.2 + 0.2 * power, { rate: (0.92 + 0.16 * power) * vary(0.03), room: 0.12 }); }),
    events.on('fish:plop', ({ position, size }) => { place('plop', position, 0.3 + 0.35 * size, { rate: (1.25 - 0.5 * size) * vary(0.08), reach: 20 }); }),
    events.on('fish:nibble', ({ position }) => { place('plop', position, 0.15, { rate: 1.7 * vary(0.12), reach: 20 }); play('ratchet', 0.12, { rate: 1.05 }); }),
    events.on('fish:bite', ({ position }) => { place('plop', position, 0.62, { rate: 0.7, reach: 24 }); for (let i = 0; i < 5; i++) play('ratchet', 0.2, { rate: 1.2, delay: i * 0.024 }); }),
    events.on('fish:hook', ({ position }) => { play('whip', 0.13, { rate: 1.5 }); place('splash', position, 0.3, { rate: 1.35, reach: 24 }); }),
    events.on('fish:reel', teeth),
    events.on('fish:lost', ({ position, snapped }) => { if (snapped) play('twang', 0.36, { room: 0.2 }); else place('plop', position, 0.4, { rate: 0.8, reach: 22 }); }),
    events.on('fish:land', ({ position, kg, record }) => {
      place('water', position, 0.4, { rate: 0.9 });
      if (isBoot(kg)) { place('wellington', position, 0.62, { delay: 0.25, rate: 1 }); return; }
      place('flap', position, 0.3 + 0.25 * Math.min(1, kg / 8), { delay: 0.2, rate: 1.25 - 0.5 * Math.min(1, kg / 10) });
      // Three notes up, and a fourth if nobody has ever had a bigger one.
      (record ? [74, 78, 81, 86] : [74, 78, 81]).forEach((midi, i) => desk()?.music.ring({ at: 0, part: 'harp', midi, length: 2.4, force: 0.55 }, desk()!.mixer.ac.currentTime + 0.35 + i * 0.1));
    }),
    events.on('dance:tap', ({ step, true: landed }) => {
      // It has to sound while the shoe is still on the wood, so nothing here waits for anything.
      const key = step === 4 ? 'stamp' : 'shoe';
      const gain = step === 4 ? 0.62 : step === 3 ? 0.4 : 0.46;
      play(key, landed ? gain : gain * 0.6, { rate: (step === 1 ? 0.96 : step === 3 ? 1.12 : 1.02) * vary(0.02) * (landed ? 1 : 0.8), pan: step === 1 ? -0.12 : step === 2 ? 0.12 : 0, room: 0.14, lowpass: landed ? undefined : 900 });
    }),
    // The clapping belongs to the drum's own desk, which src/dance already asks. This is only for the best she has ever done.
    events.on('dance:done', ({ best }) => {
      if (best) for (let i = 0; i < 2; i++) play('whoop', 0.13 * vary(0.25), { delay: 0.5 + 0.4 * i * vary(0.3), pan: (rng() - 0.5) * 1.3, room: 0.4, rate: vary(0.1) });
    }),
    events.on('bowls:throw', ({ position, power }) => {
      place('cloth', position, 0.2 + 0.14 * power, { rate: 1.15, reach: 9 });
      place('iron-road', position, 0.2, { rate: 0.6, delay: 0.02 });
    }),
    events.on('bowls:bounce', ({ position, speed }) => {
      const now = desk()?.mixer.ac.currentTime ?? 0;
      // Nobody has said yet whether this is road: the last roll knows.
      place(now - rolledAt < 0.4 && rolling && rolling.tone.frequency.value < 800 ? 'iron-grass' : 'iron-road', position, 0.16 + 0.5 * Math.min(1, speed / 7), { reach: 20, room: 0.3, rate: vary(0.07) });
    }),
    events.on('bowls:roll', roll),
    events.on('bowls:home', ({ position, record }) => {
      place('iron-road', position, 0.5, { reach: 22, room: 0.4, rate: 0.85 });
      place('yip', position, 0.26, { delay: 0.35 });
      if (record) { play('applause', 0.24, { delay: 0.5, room: 0.35 }); desk()?.music.onScore('two'); }
    }),
    events.on('saga:beat', ({ of }) => { if (of === 'rear') reared = desk()?.mixer.ac.currentTime ?? -99; }),
    events.on('puca:take', ({ position }) => {
      const now = desk();
      if (!now) return;
      // By the lake it has had its scream already, and only wants to be off.
      if (now.mixer.ac.currentTime - reared < 25) { place('snort', position, 0.6, { reach: 20, rate: 0.6 }); [0, 0.11, 0.3, 0.4].forEach((delay) => place('hoof-grass', position, 0.6 * vary(0.1), { reach: 16, rate: 0.75, delay: 0.15 + delay })); }
      else place('puca', position, 0.72, { reach: 30, room: 0.7, rate: vary(0.03) });
      now.saddle.heavy = true;
      now.music.onPuca();
    }),
    events.on('puca:light', ({ streak, clean }) => {
      const now = desk();
      if (!now) return;
      const at = now.mixer.ac.currentTime + 0.005, n = Math.max(0, streak - 1);
      // Up the ladder; past the top of it, the top two notes turn about.
      const midi = n < LADDER.length ? LADDER[n]! : LADDER[LADDER.length - 1 - (n % 2)]!;
      now.music.ring({ at: 0, part: 'glass', midi, length: 1.6, force: clean ? 0.95 : 0.7 }, at);
      now.music.ring({ at: 0, part: 'harp', midi, length: 1.6, force: clean ? 0.95 : 0.7 }, at);
      if (clean) now.music.ring({ at: 0, part: 'harp', midi: midi + 7 > 95 ? midi - 5 : midi + 7, length: 1.4, force: 0.6 }, at + 0.07);
    }),
    events.on('puca:miss', () => {
      const now = desk();
      if (!now) return;
      const at = now.mixer.ac.currentTime + 0.005;
      [58, 52].forEach((midi, i) => now.music.ring({ at: 0, part: 'harp', midi, length: 0.8, force: 0.6 }, at + i * 0.09));
      play('snort', 0.16, { rate: 0.7, delay: 0.12 });
    }),
    events.on('puca:thrown', ({ position, wet }) => {
      const now = desk();
      if (!now) return;
      now.saddle.heavy = false;
      now.music.onPucaOver('thrown');
      if (wet) play('splash', 0.55, { rate: 0.9, room: 0.2 }); else { play('land', 0.5, { rate: 0.8 }); play('weed', 0.4, { rate: 0.6, delay: 0.05 }); }
      place('puca-laugh', position, 0.6, { reach: 34, room: 0.8, delay: 0.75 });
    }),
    events.on('puca:home', ({ position, best }) => {
      const now = desk();
      if (!now) return;
      now.saddle.heavy = false;
      now.music.onPucaOver(best ? 'best' : 'home');
      place('nicker', position, 0.4, { reach: 16, rate: 0.6, delay: 1.6, room: 0.5 });
      place('hoof-grass', position, 0.4, { rate: 0.75, delay: 1.1 });
    }),
  ];
  return {
    off,
    update(state) {
      const on = state.player.play?.move === 'vault';
      if (on && !vaulting) { play('hands', 0.11, { rate: 0.82, room: 0.12 }); play('rock', 0.12, { rate: 1.2, delay: 0.02 }); play('cloth', 0.15, { rate: 1.05, delay: 0.09 }); }
      vaulting = on;
      const now = desk()?.mixer.ac.currentTime ?? 0;
      if (rolling && now - rolledAt > 0.25) { rolling.level.gain.setTargetAtTime(0, now, 0.08); if (now - rolledAt > 2) { rolling.src.stop(); rolling = undefined; } }
    },
  };
}
