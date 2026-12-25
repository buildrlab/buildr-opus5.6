/* The bad night of the week: Ingrid's tape, the lock-up, and four guards with torches and one whistle between them. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Folk } from './folk';
import type { Mixer } from './mixer';
import type { Music } from './music';

/** What is on the tape, as shares of the night: the bird stops, an engine comes and is shut off, the bird thinks again. */
const STOPS = 0.628, ENGINE = [0.646, 0.705] as const, AGAIN = 0.8;
/** Seconds from one breath of the corncrake to the next. */
const CRAKE = 2.46;
const smooth = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

interface Machine { all: GainNode; bird: GainNode; engine: GainNode; hiss: AudioBufferSourceNode; next: number; at: number; when: number }

export function caseSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, folk: Folk, rng: Rng): { off: (() => void)[]; /** Every frame. */ update(state: GameState): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  let tape: Machine | undefined;
  let nextDrip = 0;
  let blown = -9;
  let cell = false;

  /** Everything on the tape goes through one small speaker. */
  const load = (mixer: Mixer): Machine | undefined => {
    const { ac } = mixer, hiss = mixer.pick('noise'), sea = mixer.pick('surf'), putt = mixer.pick('putt');
    if (!hiss || !sea || !putt) return undefined;
    const all = ac.createGain(), low = ac.createBiquadFilter(), high = ac.createBiquadFilter();
    low.type = 'highpass'; low.frequency.value = 210; high.type = 'lowpass'; high.frequency.value = 4300;
    all.gain.value = 0;
    low.connect(high).connect(all).connect(mixer.effects);
    const turn = (buffer: AudioBuffer, gain: number) => {
      const s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = buffer; s.loop = true; g.gain.value = gain;
      s.connect(g).connect(low); s.start();
      return { s, g };
    };
    const bird = ac.createGain(); bird.gain.value = 0; bird.connect(low);
    const noise = turn(hiss, 0.035);
    turn(sea, 0.1);
    return { all, bird, engine: turn(putt, 0).g, hiss: noise.s, next: 0, at: 0, when: ac.currentTime };
  };

  const off = [
    events.on('tape:play', ({ at }) => {
      const mixer = desk()?.mixer;
      if (!mixer) return;
      const fresh = !tape;
      tape ??= load(mixer);
      if (!tape) return;
      const t = mixer.ac.currentTime;
      desk()!.music.listening();
      if (fresh) { mixer.play('recorder', 0.4, { room: 0.1 }); tape.next = t + 0.3; }
      tape.all.gain.setTargetAtTime(1, t, 0.06);
      tape.bird.gain.setTargetAtTime(at < STOPS || at > AGAIN ? 1 : 0, t, 0.02);
      // It comes in from the sea, and is shut off just before the sand.
      tape.engine.gain.setTargetAtTime(at < ENGINE[0] || at > ENGINE[1] ? 0 : 0.12 + 0.5 * smooth(ENGINE[0], ENGINE[1] - 0.008, at), t, 0.05);
      // Wound quickly, it runs away with itself.
      const speed = Math.abs(at - tape.at) / Math.max(0.016, t - tape.when);
      tape.hiss.playbackRate.setTargetAtTime(1 + Math.min(2.2, speed * 9), t, 0.03);
      tape.hiss.playbackRate.setTargetAtTime(1, t + 0.12, 0.1);
      tape.at = at; tape.when = t;
    }),
    events.on('tape:stop', () => {
      const mixer = desk()?.mixer;
      if (!mixer || !tape) return;
      const { all, hiss } = tape, t = mixer.ac.currentTime;
      mixer.play('recorder', 0.45, { room: 0.1, rate: 0.9 });
      hiss.playbackRate.setTargetAtTime(0.3, t, 0.05);
      all.gain.setTargetAtTime(0, t, 0.05);
      hiss.onended = () => all.disconnect();
      hiss.stop(t + 0.6);
      tape = undefined;
    }),
    events.on('case:clue', () => { desk()?.mixer.play('page', 0.3, { rate: vary(0.05), room: 0.1 }); }),
    events.on('case:turn', ({ to }) => {
      const now = desk();
      if (!now) return;
      if (to === 'taken') { now.mixer.play('keys', 0.22, { room: 0.4, delay: 0.5 }); now.mixer.play('cell-shut', 0.4, { room: 0.5, delay: 1 }); }
      if (to === 'cell' && !cell) { cell = true; now.mixer.play('cell-shut', 0.75, { room: 0.7 }); now.mixer.play('keys', 0.16, { room: 0.5, delay: 1.1, pan: 0.4 }); }
      if (to === 'out') { cell = false; now.mixer.play('cell-lift', 0.4, { room: 0.4 }); }
      now.music.onCase(to);
    }),
    events.on('folk:say', ({ who }) => { if (who !== 'sergeant') desk()?.music.onConfession(who); }),
    events.on('chase:alert', ({ level }) => desk()?.music.onChase(level)),
    events.on('chase:shout', ({ position }) => {
      const mixer = desk()?.mixer;
      if (!mixer) return;
      folk.shout(position);
      const t = mixer.ac.currentTime;
      if (t - blown < 5) return;
      blown = t;
      mixer.place('garda', position, { gain: 0.5, reach: 34, room: 0.45, rate: vary(0.02), delay: 0.75 });
    }),
  ];

  return {
    off,
    update(state) {
      const mixer = desk()?.mixer;
      if (!mixer) return;
      const t = mixer.ac.currentTime;
      if (tape) {
        if (tape.next < t - 1) tape.next = t;
        while (tape.next < t + 0.2) { mixer.play('corncrake', 0.6, { to: tape.bird, delay: Math.max(0, tape.next - t) }); tape.next += CRAKE; }
      }
      if (state.lockup === 'cell' && t > nextDrip) {
        // It lands in the same place every time, and never when it is expected.
        if (nextDrip) mixer.play('drip', 0.3 * vary(0.25), { pan: -0.5, room: 0.8, rate: 0.85 * vary(0.03) });
        nextDrip = t + 1.6 + 3.4 * rng();
      }
    },
  };
}
