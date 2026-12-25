/* A heavy bicycle: tyres on the road, the wind past her ears, a freewheel ticking, rod brakes that complain, and a bell. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Mixer } from './mixer';

interface Voice { level: GainNode; tone: BiquadFilterNode; src: AudioScheduledSourceNode }

export function bicycleSounds(events: EventBus, desk: () => { mixer: Mixer } | undefined, rng: Rng): { off: (() => void)[]; update(): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  let running: { road: Voice; wind: Voice; squeal: Voice; engine: Voice } | undefined;
  let rolledAt = -1e9;
  /** When the next tick of the freewheel is due. */
  let tickAt = 0;
  /** And of the mudguards, the lamp and the pump, which all start to talk at about eight metres a second. */
  let rattleAt = 0;

  /** One second of a tired diesel: a thump for each time it fires, no two alike. */
  const putt = (ac: BaseAudioContext) => {
    const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0), FIRES = 18, each = Math.floor(ac.sampleRate / FIRES);
    for (let f = 0; f < FIRES; f++) {
      const force = vary(0.25), hz = 62 * vary(0.05);
      for (let i = 0; i < each; i++) {
        const q = i / ac.sampleRate;
        d[f * each + i] = force * Math.exp(-q * 42) * Math.min(1, q * 900) * (Math.sin(q * Math.PI * 2 * hz) + 0.35 * (rng() * 2 - 1));
      }
    }
    const s = ac.createBufferSource();
    s.buffer = b; s.loop = true;
    return s;
  };
  const start = (mixer: Mixer) => {
    const { ac } = mixer;
    const tyres = mixer.pick('rolling');
    if (!tyres) return undefined;
    const voice = (src: AudioScheduledSourceNode, type: BiquadFilterType, hz: number, q: number): Voice => {
      const level = ac.createGain(), tone = ac.createBiquadFilter();
      level.gain.value = 0;
      tone.type = type; tone.frequency.value = hz; tone.Q.value = q;
      src.connect(tone).connect(level).connect(mixer.open);
      src.start();
      return { level, tone, src };
    };
    const loop = (buffer: AudioBuffer) => { const s = ac.createBufferSource(); s.buffer = buffer; s.loop = true; return s; };
    const air = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), data = air.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = rng() * 2 - 1;
    // Rubber on a steel rim: two notes that do not agree.
    const saw = ac.createOscillator();
    saw.type = 'sawtooth'; saw.frequency.value = 1180;
    return { road: voice(loop(tyres), 'lowpass', 500, 0.4), wind: voice(loop(air), 'bandpass', 500, 0.5), squeal: voice(saw, 'bandpass', 2300, 5), engine: voice(putt(ac), 'lowpass', 420, 1) };
  };
  const hush = () => {
    if (!running) return;
    for (const v of Object.values(running)) v.src.stop();
    running = undefined;
  };

  const roll = ({ speed, brake, grass, pedal, on, tractor }: GameEvents['bike:roll']) => {
    const mixer = desk()?.mixer;
    if (!mixer) return;
    if (!on) return hush();
    const { ac } = mixer, t = ac.currentTime;
    running ??= start(mixer);
    if (!running) return;
    rolledAt = t;
    const k = Math.min(1, speed / 11), { road, wind, squeal } = running;
    road.level.gain.setTargetAtTime((grass ? 0.2 : 0.11) * k ** 0.7, t, 0.08);
    road.tone.frequency.setTargetAtTime(grass ? 380 : 600 + 1500 * k, t, 0.08);
    wind.level.gain.setTargetAtTime(0.13 * k * k, t, 0.2);
    wind.tone.frequency.setTargetAtTime(320 + 900 * k, t, 0.2);
    running.engine.level.gain.setTargetAtTime(tractor ? 0.5 / (1 + (mixer.distance(tractor) / 9) ** 2) : 0, t, 0.1);
    // They only cry out once they are nearly stopped.
    const cry = brake > 0.5 && speed > 0.4 ? 0.009 * Math.max(0, 1 - Math.abs(speed - 3) / 3.4) : 0;
    squeal.level.gain.setTargetAtTime(cry, t, 0.06);
    (squeal.src as OscillatorNode).frequency.setTargetAtTime(1080 + 45 * speed, t, 0.1);
    const loose = Math.min(1, Math.max(0, (speed - 6.5) / 4.5));
    if (loose > 0 && t > rattleAt) {
      rattleAt = t + (0.075 + 0.1 * rng()) / (0.6 + loose);
      mixer.play('ratchet', (0.02 + 0.045 * rng()) * loose, { rate: 0.55 + 0.5 * rng(), pan: (rng() - 0.5) * 0.25, room: 0, lowpass: 3800 });
    }
    if (pedal > 0.05 || speed < 1) { tickAt = t; return; }
    if (tickAt < t) tickAt = t + 0.01;
    for (; tickAt < t + 0.06; tickAt += 1 / (speed * 4.2)) mixer.play('ratchet', 0.035, { rate: 1.7 * vary(0.03), delay: tickAt - t, pan: 0.05, room: 0 });
  };

  /** Brr-ring: the little hammer goes round inside twelve times or so, twice. */
  const bell = () => {
    const mixer = desk()?.mixer;
    if (!mixer) return;
    const { ac } = mixer, t = ac.currentTime + 0.005;
    const out = ac.createGain();
    out.gain.value = 0.05;
    out.connect(mixer.open);
    for (const [hz, loud, long] of [[2140, 1, 0.9], [2165, 0.6, 0.8], [3820, 0.55, 0.5], [5730, 0.3, 0.28]] as const) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = hz;
      g.gain.value = 0;
      for (const from of [0, 0.3]) for (let i = 0; i < 6; i++) {
        const at = t + from + i * 0.037;
        g.gain.setTargetAtTime(loud * (0.7 + 0.06 * i), at, 0.0015);
        g.gain.setTargetAtTime(i === 5 ? 0 : loud * 0.25, at + 0.008, i === 5 ? long / 4 : 0.02);
      }
      o.connect(g).connect(out);
      o.start(t); o.stop(t + 1.8);
    }
  };

  return {
    off: [
      events.on('bike:roll', roll),
      events.on('bike:bell', bell),
      events.on('bike:knock', ({ position, force }) => {
        const mixer = desk()?.mixer;
        if (!mixer) return;
        mixer.place('football', position, { gain: 0.2 + 0.4 * force, rate: 0.62 * vary(0.05), reach: 12, room: 0.1 });
        // Everything loose on it answers.
        for (let i = 0; i < 4; i++) mixer.play('ratchet', 0.12 * force, { rate: 0.7 * vary(0.2), delay: 0.03 + i * 0.045 * vary(0.3), pan: (rng() - 0.5) * 0.3, room: 0.05 });
      }),
      events.on('bike:skid', ({ force }) => { desk()?.mixer.play('swish', 0.2 * force, { rate: 0.7 * vary(0.05), room: 0.1 }); }),
      events.on('bike:letters', ({ count }) => { for (let i = 0; i < Math.min(4, count); i++) desk()?.mixer.play('cloth', 0.12, { rate: 1.7 * vary(0.1), delay: 0.1 + i * 0.09, room: 0.08 }); }),
      hush,
    ],
    update: () => {
      const now = desk()?.mixer.ac.currentTime ?? 0;
      if (running && now - rolledAt > 0.6) hush();
    },
  };
}
