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
  /** When all four of them saw her, on the way to the strand. What is shouted next is what is written up. */
  let spotted = -9;
  let cell = false;
  /** The table in the lock-up: his clock, his pencil, and the last time he spoke. */
  let clock = 0, tock = false, writes = 0;
  let here: GameState | undefined;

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
      // Said once as the questions end, and again when she is in there. The door is for the second.
      if (to === 'cell' && !cell && here?.lockup === 'cell') {
        cell = true;
        const { mixer } = now;
        mixer.play('cell-shut', 0.75, { room: 0.7 });
        mixer.play('keys', 0.12, { room: 0.5, delay: 0.95, pan: 0.3 });
        // He turned the key twice. Then he went away, and he did not hurry.
        mixer.play('lock', 0.5, { room: 0.6, delay: 1.5, pan: 0.25 });
        mixer.play('lock', 0.58, { room: 0.6, delay: 2.35, pan: 0.25, rate: 0.93 });
        for (let k = 0; k < 7; k++) mixer.play('heel', 0.2 * 0.74 ** k, { room: 0.9, delay: 3.3 + 0.66 * k + 0.03 * rng(), pan: 0.3 + 0.05 * k, lowpass: 1500 - 150 * k, rate: 0.84 * vary(0.04) });
      }
      if (to === 'out') { cell = false; now.mixer.play('cell-lift', 0.4, { room: 0.4 }); }
      now.music.onCase(to);
    }),
    // Whatever is said to him goes down on the county's paper, and there is time to listen to it going.
    events.on('folk:say', ({ who, text }) => { const now = desk()?.mixer.ac.currentTime ?? 0; if (here?.lockup === 'room') writes = now + 2.4 + text.length * 0.055; if (who !== 'sergeant') desk()?.music.onConfession(who); if (who === 'nora') desk()?.music.onOwned(); }),
    events.on('saga:shot', ({ of }) => {
      const now = desk();
      if (!now) return;
      const { mixer, music } = now;
      if (of === 'flee') music.onFlight();
      if (of !== 'boat') return;
      // Forty horses for three seconds. Then the water gets to them, one at a time.
      let at = 0.02;
      for (const [rate, long, gain] of [[2.05, 0.98, 0.34], [2.2, 0.91, 0.36], [2.1, 0.95, 0.34], [1.5, 0.66, 0.3], [0.95, 0.62, 0.26], [0.62, 0.46, 0.2]] as const) {
        const cut = mixer.ac.createGain(), from = mixer.ac.currentTime + at;
        cut.gain.setValueAtTime(1, from + long - 0.02); cut.gain.linearRampToValueAtTime(0, from + long);
        cut.connect(mixer.effects);
        mixer.play('putt', gain, { rate, delay: at, lowpass: 2600, to: cut });
        at += long;
      }
      mixer.play('cough', 0.2, { rate: 0.6, delay: at + 0.1, lowpass: 900 });
      [0.4, 1.1, 1.5, 2.6, 3.9, 4.3].forEach((t) => mixer.play('plop', 0.24 * vary(0.3), { rate: 0.62 * vary(0.12), delay: at + t, pan: 0.1, room: 0.15 }));
      mixer.play('slosh', 0.3, { delay: 2.6, rate: 0.8, room: 0.1 });
    }),
    events.on('chase:alert', ({ level }) => desk()?.music.onChase(level)),
    events.on('chase:turn', ({ of }) => { if (of === 'seen') spotted = desk()?.mixer.ac.currentTime ?? -9; }),
    events.on('chase:shout', ({ position }) => {
      const mixer = desk()?.mixer;
      if (!mixer) return;
      const t = mixer.ac.currentTime;
      folk.shout(position, t - spotted < 2 ? 'There she is! Down there!' : undefined);
      if (t - blown < 5) return;
      blown = t;
      mixer.place('garda', position, { gain: 0.5, reach: 34, room: 0.45, rate: vary(0.02), delay: 0.75 });
    }),
  ];

  return {
    off,
    update(state) {
      here = state;
      const mixer = desk()?.mixer;
      if (!mixer) return;
      const t = mixer.ac.currentTime;
      if (tape) {
        if (tape.next < t - 1) tape.next = t;
        while (tape.next < t + 0.2) { mixer.play('corncrake', 0.6, { to: tape.bird, delay: Math.max(0, tape.next - t) }); tape.next += CRAKE; }
      }
      if (state.lockup === 'room') {
        if (clock < t - 2) { clock = t + 0.6; writes = t + 5; }
        while (clock < t + 0.2) { tock = !tock; mixer.play(tock ? 'tock' : 'tick', 0.12 * vary(0.06), { delay: Math.max(0, clock - t), pan: -0.4, room: 0.35 }); clock += 1; }
        if (t > writes) {
          writes = t + 5 + 5 * rng();
          mixer.play('pencil', 0.26 * vary(0.12), { rate: vary(0.06), pan: 0.1, room: 0.2 });
          if (rng() < 0.4) mixer.play('timber', 0.12, { delay: 1.6, rate: 1.35 * vary(0.08), pan: 0.12, room: 0.25 });
          if (rng() < 0.3) mixer.play('drip', 0.09, { delay: 2.6, pan: 0.6, room: 0.8, rate: 0.85 });
        }
      }
      if (state.lockup === 'cell' && t > nextDrip) {
        // It lands in the same place every time, and never when it is expected.
        if (nextDrip) mixer.play('drip', 0.15 * vary(0.25), { pan: -0.5, room: 0.8, rate: 0.85 * vary(0.03) });
        nextDrip = t + 1.6 + 3.4 * rng();
      }
    },
  };
}
