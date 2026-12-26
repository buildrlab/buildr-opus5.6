/* A bell on the pier, a flare over the rocks, and three people blowing the whistles on their jackets. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

interface Spot { x: number; y: number; z: number }
/** From the pistol to where it opens. */
const CLIMB = 2.75;
const SPEED_OF_SOUND = 343;

export function calloutSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  const place = (key: string, at: Spot, o: PlaceOptions) => desk()?.mixer.place(key, at, o);
  let last: GameState | undefined;
  /** Whose whistle is whose. Each of them has their own, and blows it their own way. */
  let voices = new WeakMap<object, number>();
  let count = 0;
  let out = false;
  /** Holding on to somebody over the side, and when the boat next complains of it. */
  let grip: { at: Spot; next: number; since: number } | undefined;
  /** The great sea, from when it is seen until it is under her or in on top of her. */
  let swell: { src: AudioBufferSourceNode; level: GainNode; since: number } | undefined;
  /** There is one left, a long way off, and nothing to go by but his whistle. */
  let hark = false;

  const rise = (mixer: Mixer) => {
    const buffer = mixer.pick('surf');
    if (!buffer || swell) return;
    const { ac } = mixer, t = ac.currentTime, src = ac.createBufferSource(), low = ac.createBiquadFilter(), level = ac.createGain();
    src.buffer = buffer; src.loop = true; src.playbackRate.value = 0.55;
    // From under everything, and then over it. It is six seconds off, or eleven.
    low.type = 'lowpass'; low.Q.value = 0.6;
    low.frequency.setValueAtTime(260, t); low.frequency.exponentialRampToValueAtTime(1700, t + 8);
    level.gain.setValueAtTime(0.06, t); level.gain.exponentialRampToValueAtTime(1.5, t + 8);
    src.connect(low).connect(level).connect(mixer.effects);
    src.onended = () => level.disconnect();
    src.start();
    swell = { src, level, since: t };
  };
  const fall = (over: number) => {
    const s = swell, ac = desk()?.mixer.ac;
    swell = undefined;
    if (!s || !ac) return;
    const t = ac.currentTime;
    s.level.gain.cancelScheduledValues(t); s.level.gain.setTargetAtTime(0, t, over / 3);
    s.src.stop(t + over * 2);
  };
  const settle = () => { grip = undefined; hark = false; fall(0.5); };

  const off = [
    events.on('callout:bell', ({ position }) => {
      // Somebody ringing it because they mean it: in twos.
      [0, 0.34, 0.95, 1.29, 1.9, 2.24].forEach((delay, i) => place('pier-bell', position, { gain: (i % 2 ? 0.34 : 0.42) * vary(0.08), reach: 26, room: 0.4, rate: vary(0.004), delay }));
      desk()?.music.onBell();
    }),
    events.on('callout:flare', ({ position }) => {
      const now = desk();
      if (!now) return;
      const { x, y, z } = position, late = Math.min(1, now.mixer.distance(position) / SPEED_OF_SOUND);
      place('flare-up', { x, y: y + 8, z }, { gain: 0.8, reach: 70, room: 0.5, rate: vary(0.05), delay: late });
      place('flare-burst', { x, y: y + 34, z }, { gain: 0.75, reach: 80, room: 0.6, rate: vary(0.05), delay: late + CLIMB });
      if (last?.player.boat && !out) { out = true; voices = new WeakMap(); count = 0; now.music.onCallOut(); }
    }),
    events.on('callout:whistle', ({ position }) => {
      const now = desk();
      if (!now) return;
      let who = voices.get(position);
      if (who === undefined) voices.set(position, who = count++ % 3);
      // It has to be found by ear, so nothing is added that would blur where it comes from.
      const d = now.mixer.distance(position);
      place(`jacket-${who}`, position, { gain: hark ? 0.85 : 0.5, reach: hark ? 60 : 38, room: 0.06, rate: vary(0.01), delay: Math.min(0.6, d / SPEED_OF_SOUND) });
    }),
    events.on('callout:saved', ({ position }) => {
      grip = undefined; hark = false;
      place('haul', position, { gain: 0.6, reach: 12, room: 0.08, rate: vary(0.04) });
      place('timber', position, { gain: 0.34, reach: 12, room: 0.08, rate: 1.05, delay: 0.32 });
      place('gasp', position, { gain: 0.34, reach: 12, room: 0.05, rate: vary(0.12), delay: 0.75 });
      desk()?.music.onSaved();
    }),
    events.on('callout:gone', ({ position }) => {
      // The Arranmore boat, answering for one of them, from the seaward side.
      const far = Math.hypot(position.x, position.z) || 1;
      const at = { x: position.x * (1 + 130 / far), y: position.y + 5, z: position.z * (1 + 130 / far) };
      for (const delay of [0.2, 1.75]) place('horn', at, { gain: 0.75, reach: 95, room: 0.7, delay });
      desk()?.music.onGone();
    }),
    events.on('callout:beat', ({ what, position, side = 1 }) => {
      const now = desk();
      if (!now) return;
      const { mixer } = now, t = mixer.ac.currentTime;
      const by = (key: string, gain: number, o: PlaceOptions = {}) => place(key, position, { gain, reach: 12, room: 0.06, ...o });
      if (what === 'haul') {
        // Down goes the rail on that side, and there is somebody's sleeve.
        by('timber', 0.4, { rate: 0.9 }); by('cloth', 0.4, { delay: 0.35 }); by('slosh', 0.4, { rate: 1.2, delay: 0.2 }); by('gasp', 0.3, { delay: 0.9, rate: vary(0.1) });
        grip = { at: position, next: t + 1.6, since: t };
      }
      if (what === 'slip') { by('splash', 0.42, { rate: 1.15 * vary(0.06) }); by('gasp', 0.36, { rate: 1.15, delay: 0.3 }); by('cloth', 0.3, { rate: 1.3 }); if (grip) grip.next = t + 1.7; }
      // On the boards of her, all arms and jacket, and a good deal of the sea with them.
      if (what === 'in') { grip = undefined; const pan = -0.3 * side; mixer.play('land', 0.4, { rate: 0.9, pan }); mixer.play('timber', 0.3, { rate: 1.15, pan, delay: 0.1 }); mixer.play('water', 0.34, { rate: 0.75, pan, delay: 0.15 }); mixer.play('cough', 0.34, { rate: vary(0.12), pan, delay: 1.1, room: 0.05 }); }
      if (what === 'sea') rise(mixer);
      if (what === 'over') {
        fall(2.4);
        // Up the face of it, a moment of nothing, and down the back.
        mixer.play('timber', 0.5, { rate: 0.75 }); mixer.play('slosh', 0.6, { rate: 0.8, delay: 0.2 }); mixer.play('land', 0.7, { rate: 0.6, delay: 1.15 }); mixer.play('splash', 0.5, { rate: 0.7, delay: 1.2, room: 0.1 }); mixer.play('timber', 0.4, { rate: 1.1, delay: 1.3 });
      }
      if (what === 'filled') {
        fall(1.4);
        mixer.play('breaker', 0.5, { rate: 1.1 }); mixer.play('land', 0.6, { rate: 0.55 }); mixer.play('splash', 0.48, { rate: 0.65, delay: 0.12 });
        mixer.play('slosh', 0.6, { rate: 1.05, delay: 0.9, pan: 0.3 }); mixer.play('gasp', 0.34, { rate: 1.05, delay: 1.7 }); mixer.play('slosh', 0.4, { rate: 1.2, delay: 2.6, pan: -0.3 });
      }
      if (what === 'bail') mixer.play('scoop', 0.42 * vary(0.12), { rate: 1.15 * vary(0.06), pan: 0.15 });
      if (what === 'dry') { mixer.play('off-pin', 0.24, { rate: 0.75, pan: 0.15 }); mixer.play('smoke-out', 0.22, { delay: 0.35, rate: 1.2 }); }
      hark = what === 'quiet';
      if (what === 'relief') mixer.play('smoke-out', 0.26, { delay: 1.2, rate: 1.05 });
      now.music.onRescue(what);
    }),
    events.on('callout:home', ({ position, saved }) => {
      out = false;
      settle();
      place('timber', position, { gain: 0.4, reach: 14, room: 0.1, rate: 0.9 });
      place('water', position, { gain: 0.34, reach: 14, room: 0.1, rate: 0.7, delay: 0.1 });
      for (const delay of [0.5, 0.84]) place('pier-bell', position, { gain: 0.24, reach: 30, room: 0.5, delay });
      // Whoever is on the pier, and whoever is in the boat.
      if (saved) for (let i = 0; i <= saved; i++) place('whoop', position, { gain: 0.24 * vary(0.2), reach: 20, room: 0.3, rate: vary(0.12), delay: 0.5 + 0.35 * i * vary(0.3) });
      desk()?.music.onAshore(saved);
    }),
  ];
  return {
    off,
    update(state) {
      last = state;
      const mixer = desk()?.mixer, t = mixer?.ac.currentTime ?? 0;
      if (swell && t - swell.since > 16) fall(1.5);
      // As long as she is holding on, so is everything she is holding on to.
      if (grip && mixer && t > grip.next) {
        if (t - grip.since > 40) { grip = undefined; return; }
        grip.next = t + 1.15 * vary(0.3);
        mixer.place('timber', grip.at, { gain: 0.3 * vary(0.2), reach: 12, room: 0.05, rate: 1.25 * vary(0.12) });
        mixer.place(rng() < 0.5 ? 'pull' : 'cloth', grip.at, { gain: 0.3 * vary(0.2), reach: 12, room: 0.05, rate: vary(0.15), delay: 0.3 });
      }
      // Given up, by the menu.
      if (out && !state.player.boat) { out = false; settle(); desk()?.music.offCallOut(); }
    },
  };
}
