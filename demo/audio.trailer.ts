/* The trailer's 46 seconds of sound, made with the game's own instruments. Everything is in seconds from the first frame. */
import { makeRng } from '../src/core/rng';
import { EventBus } from '../src/core/events';
import { story } from '../src/story';
import { Bank } from '../src/audio/bank';
import { LAMP_CATCHES, WHISTLE_STARTS } from '../src/audio/dsp';
import { Mixer } from '../src/audio/mixer';
import { Music } from '../src/audio/music';
import type { Instrument, Note } from '../src/audio/score';

const RATE = 48000, LENGTH = 46;
/** Ninety to the minute puts a bar line on every cut from 13 to 25 and from 30 to 40. */
const BEAT = 60 / 90, BAR = 3 * BEAT;

export const TIMES = {
  thunder: 1.2, firstNote: 5, lamp: 9.6, tune: 13, leap: 17, seabed: 21, climb: 25, finale: 30, splash: 30 + 10 * BEAT,
  gap: 40, whistle: 41.5, home: 41.5 + WHISTLE_STARTS[3], bark: 44, end: LENGTH,
};

type Chord = readonly [bass: number, ...tones: number[]];
const D: Chord = [38, 62, 66, 69], AC: Chord = [37, 64, 69, 73], DF: Chord = [42, 62, 66, 69], G9: Chord = [43, 62, 66, 71];
const BM: Chord = [47, 62, 66, 71], FM: Chord = [42, 61, 66, 69], G: Chord = [43, 62, 67, 71], A: Chord = [45, 61, 64, 69], AS: Chord = [45, 62, 64, 69];
type Line = readonly (readonly [midi: number, beats: number])[];

function compose(rng: () => number) {
  const notes: Note[] = [];
  const put = (part: Instrument, midi: number, at: number, seconds: number, force: number) => {
    const loose = part === 'drum' || Math.abs(at % BAR) < 0.01 ? 0 : (rng() - 0.4) * 0.016;
    notes.push({ part, midi, at: at + loose, length: seconds, force });
  };
  const line = (part: Instrument, tune: Line, at: number, force: number, shift = 0, overlap = 1.05, beat = BEAT) => {
    let t = at;
    for (const [midi, beats] of tune) { if (midi) put(part, midi + shift, t, beats * beat * overlap, force); t += beats * beat; }
  };
  const harp = (chords: readonly Chord[], at: number, force: number) => chords.forEach(([bass, ...tones], bar) => {
    const ladder = [bass, bass + 12, ...tones, ...tones.map((n) => n + 12)];
    [0, 2, 4, 3, 5, 4].forEach((k, i) => put('harp', ladder[k]!, at + bar * BAR + i * BEAT / 2, 1.6, force * (i ? 0.7 : 1)));
  });
  const piano = (chords: readonly Chord[], at: number, force: number) => chords.forEach(([bass, , a, b], bar) => {
    const t = at + bar * BAR;
    put('piano', bass, t, 2.2, force); put('piano', a! - 12, t + BEAT, 1.4, force * 0.55); put('piano', b! - 12, t + 2 * BEAT, 0.9, force * 0.5);
  });
  const reeds = (chords: readonly Chord[], at: number, force: number) => chords.forEach(([, ...tones], bar) =>
    tones.forEach((n, i) => put('concertina', n > 69 ? n - 12 : n, at + bar * BAR + (i ? BEAT : 0), (i ? 1.9 : 2.9) * BEAT, force)));
  const drums = (bars: number, at: number, force: number) => {
    for (let b = 0; b < bars; b++) { put('drum', 1, at + b * BAR, 1, force); put('drum', 1, at + b * BAR + 2 * BEAT, 1, force * 0.45); if (b % 2) put('drum', 1, at + b * BAR + 2.5 * BEAT, 1, force * 0.4); }
  };
  const land = ([bass, ...tones]: Chord, at: number, seconds: number, force: number) => {
    put('piano', bass - 12, at, seconds, force); put('piano', bass, at, seconds, force);
    tones.forEach((n, i) => { put('piano', n, at + 0.03 * (i + 1), seconds, force * 0.6); put('concertina', n, at, seconds, force * 0.5); });
    put('cello', bass + 12, at, seconds, force * 0.85);
    [bass, bass + 12, ...tones, ...tones.map((n) => n + 12)].forEach((n, i) => put('harp', n, at + i * 0.075, 3, force * 0.7));
    put('glass', tones[1]! + 24, at + 0.4, 2.5, force * 0.5); put('glass', tones[2]! + 24, at + 0.7, 2.5, force * 0.5);
  };

  // Storm: one low bow under the thunder.
  put('cello', 50, 2.4, 2.7, 0.6); put('cello', 57, 3.6, 1.4, 0.45); put('piano', 26, 2.4, 5, 0.6); put('cello', 45, 4.9, 2.2, 0.36);
  // The path: the piano remembers two bars of it and stops short.
  line('piano', [[69, 1.5], [71, 0.5], [74, 1], [76, 1.5], [74, 0.5], [71, 1]], 5, 0.72, 0, 1.6);
  put('piano', 38, 5, 2.6, 0.4); put('piano', 37, 7, 2.4, 0.4); put('cello', 49, 7.1, 2.1, 0.4);
  // The lamp.
  land(D, 9.6, 1.9, 0.95); put('drum', 1, 9.6, 2, 1);
  for (const [part, shift, force] of [['voice', 0, 0.9], ['concertina', 0, 0.62]] as const) line(part, [[78, 1.7], [79, 0.85], [76, 0.85]], 9.6, force, shift, 1.03, 1);
  for (const [chord, at] of [[G, 11.3], [A, 12.15]] as const) {
    put('piano', chord[0], at, 1.2, 0.75); put('cello', chord[0] + 12, at, 0.9, 0.85); put('drum', 1, at, 1, 0.6);
    chord.slice(1).forEach((n) => { put('concertina', n, at, 0.85, 0.4); put('piano', n, at, 1, 0.45); });
  }
  [57, 61, 64, 69, 73, 76].forEach((n, i) => put('harp', n, 12.15 + i * 0.14, 2, 0.55 + i * 0.05));
  // Heather, then over the edge: the tune in full, and the high part of it in the air.
  const first: Line = [[69, 1.5], [71, 0.5], [74, 1], [76, 1.5], [74, 0.5], [71, 1]];
  const high: Line = [[81, 1.5], [79, 0.5], [78, 1], [76, 1], [74, 1], [71, 1]];
  line('concertina', first, 13, 0.8); line('piano', first, 13, 0.55, 12, 1.3); line('voice', [[66, 3], [69, 3]], 13, 0.55);
  line('cello', [[50, 3], [49, 2], [52, 1]], 13, 0.8);
  line('voice', high, 17, 0.95); line('piano', high, 17, 0.55, 0, 1.4); line('cello', [[54, 2], [57, 1], [59, 2], [57, 1]], 17, 0.85);
  line('glass', [[0, 1], [90, 1], [93, 1], [0, 1], [86, 1], [90, 1]], 17, 0.45, 0, 2.5);
  harp([D, AC, DF, G9], 13, 0.66); piano([D, AC, DF, G9], 13, 0.55); reeds([DF, G9], 17, 0.34); drums(2, 13, 0.7);
  put('drum', 1, 17, 1.5, 0.9);
  // The sea floor: the same tune on wet glass.
  line('glass', [[86, 1.5], [83, 0.5], [81, 1], [78, 2], [81, 1]], 21, 0.62, 0, 2.6);
  put('piano', BM[0], 21, 2.4, 0.4); put('piano', 54, 21.7, 2, 0.24); put('piano', FM[0], 23, 2.4, 0.38); put('piano', 57, 23.7, 1.6, 0.22);
  put('cello', 59, 21, 1.9, 0.26); put('cello', 54, 23, 2.1, 0.3);
  // The dark climb: a pulse, and one more voice at a time.
  [25, 26, 27, 28, 29, 29.5].forEach((t, i) => put('drum', 1, t, 1, i > 3 ? 0.55 : i % 2 ? 0.28 : 0.46));
  put('piano', 33, 25, 4.5, 0.5); put('cello', 45, 25, 4.9, 0.5); put('cello', 52, 26.9, 3, 0.45);
  put('glass', 93, 25.9, 2, 0.34); put('glass', 88, 27.4, 2, 0.36); put('harp', 57, 27, 2, 0.4); put('harp', 61, 28, 2, 0.45); put('harp', 64, 28.5, 1.6, 0.5); put('harp', 69, 29, 1.4, 0.56); put('harp', 73, 29.5, 1, 0.62);
  put('concertina', 64, 28, 1.95, 0.36); put('voice', 73, 28.1, 1.85, 0.6); put('voice', 76, 29, 0.98, 0.62);
  // Everyone. Five bars that hold the whole round, down a bass that walks D, C sharp, B, G, A, and stop short of home.
  const all: Line = [[69, 1.5], [71, 0.5], [74, 1], [76, 1], [78, 1], [81, 1], [81, 1.5], [79, 0.5], [78, 1], [71, 1], [74, 1], [78, 1], [76, 2.7]];
  const chords: Chord[] = [D, AC, BM, G9, AS];
  land(D, 30, 1.6, 0.8); put('drum', 1, 30, 2, 1);
  line('voice', all, 30, 1); line('concertina', all, 30, 0.74); line('piano', all, 30, 0.68, 12, 1.3);
  line('cello', [[50, 3], [49, 2], [52, 1], [54, 2], [50, 1], [55, 1], [57, 1], [59, 1], [57, 2.7]], 30, 0.95);
  line('voice', [[0, 6], [74, 2], [71, 1], [67, 3], [69, 2.7]], 30, 0.55, -12);
  line('glass', [[0, 1.5], [93, 1.5], [0, 1.5], [88, 1.5], [0, 1.5], [90, 1.5], [86, 1], [90, 1], [93, 1], [93, 2]], 30, 0.5, 0, 2);
  harp(chords, 30, 0.75); piano(chords, 30, 0.72); reeds(chords.slice(0, 4), 30, 0.36); drums(5, 30, 0.85);
  put('drum', 1, 36 + BEAT, 1, 0.8);
  // Home, on the whistle's last note, and out on the first three of the tune.
  const { home } = TIMES;
  land(D, home, 2.2, 0.78); put('voice', 69, home, 2.2, 0.75); put('voice', 74, home + 0.1, 2.2, 0.65); put('drum', 1, home, 1, 0.4);
  put('piano', 69, home + 0.86, 1.4, 0.55); put('piano', 71, home + 1.86, 0.6, 0.48); put('piano', 74, home + 2.16, 1.3, 0.46); put('piano', 50, home + 2.16, 1.3, 0.3);
  return notes.sort((a, b) => a.at - b.at);
}

export async function score(solo: { music?: number; effects?: number } = {}) {
  const seed = 'salt-petrel-3';
  const rng = makeRng(seed, 'trailer');
  const tune = story.tune(makeRng(seed, 'tune'));
  const bank = new Bank(makeRng(seed, 'audio'), tune, false);
  while (!bank.work(1000));
  const ac = new OfflineAudioContext(2, LENGTH * RATE, RATE);
  const mixer = new Mixer(ac, bank, rng);
  mixer.music.gain.value = mixer.musicRoom.gain.value = solo.music ?? 1;
  mixer.musicRoom.gain.value *= 0.5;
  mixer.effects.gain.value = solo.effects ?? 1;
  mixer.room.gain.value = 0.5 * (solo.effects ?? 1);
  const music = new Music(mixer, bank, rng, new EventBus(), tune, undefined);
  for (const n of compose(rng)) music.strike(n, n.at, 1);

  const cues: [at: number, run: (delay: number) => void][] = [];
  const at = (t: number, key: string, gain: number, o: Parameters<Mixer['play']>[2] = {}) => cues.push([t, (delay) => mixer.play(key, gain, { ...o, delay })]);
  /** A loop leaned on over time: [seconds, level, colour in hertz, side]. */
  const bed = (loop: string, kind: BiquadFilterType, q: number, marks: readonly (readonly [number, number, number, number?])[]) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
    s.buffer = bank.get(loop)![0]!; s.loop = true;
    f.type = kind; f.Q.value = q;
    marks.forEach(([t, level, hz, side], i) => {
      if (i) { g.gain.linearRampToValueAtTime(level, t); f.frequency.exponentialRampToValueAtTime(hz, t); p.pan.linearRampToValueAtTime(side ?? 0, t); }
      else { g.gain.setValueAtTime(level, t); f.frequency.setValueAtTime(hz, t); p.pan.setValueAtTime(side ?? 0, t); }
    });
    s.connect(f).connect(g).connect(p).connect(mixer.effects);
    s.start(0, rng() * s.buffer.duration);
  };

  // Weather, cut with the picture.
  bed('surf', 'lowpass', 0.5, [[0, 0.34, 5200], [4.9, 0.34, 5200], [5.1, 0.13, 1600], [12.9, 0.09, 1200], [16.9, 0.05, 900], [17.2, 0.16, 1400], [20.9, 0.13, 1100], [21.2, 0.03, 500], [25, 0.03, 500], [29.9, 0.05, 700], [30.2, 0.14, 1600], [40, 0.13, 1400], [41, 0.12, 2200], [46, 0.09, 1800]]);
  bed('noise', 'bandpass', 0.55, [[0, 0.3, 480], [1.8, 0.42, 720], [3.2, 0.28, 460], [4.6, 0.4, 700], [5.1, 0.17, 420], [7, 0.24, 560], [9.4, 0.14, 380], [11, 0.12, 420], [13, 0.05, 420], [16.9, 0.05, 420], [17.3, 0.34, 700], [18.6, 0.24, 1050], [19.6, 0.36, 780], [20.8, 0.22, 900], [21.2, 0.025, 300], [25, 0.06, 240], [28, 0.1, 260], [29.95, 0.3, 900], [30.3, 0.09, 420], [40, 0.05, 380], [46, 0.03, 380]]);
  // The note the wind finds on an edge: D, then A.
  bed('noise', 'bandpass', 34, [[0, 0.28, 293.7, 0.35], [4.8, 0.36, 293.7, 0.35], [9.4, 0.12, 293.7, 0.35], [10, 0, 293.7, 0.35], [25, 0, 440, -0.4], [28.5, 0.3, 440, -0.4], [30, 0, 440, -0.4]]);
  bed('rain', 'lowpass', 0.4, [[0, 0.15, 7000], [4.95, 0.15, 7000], [5.1, 0.085, 5600], [9.5, 0.075, 5200], [12.8, 0, 3000]]);
  bed('fire', 'lowpass', 0.5, [[0, 0, 1800], [5, 0, 1800], [5.15, 0.05, 2600, 0.12], [9.5, 0.05, 2600, 0.12], [9.7, 0, 1800], [25, 0, 1500], [25.3, 0.09, 2400, -0.3], [27.6, 0.08, 2400, 0.35], [29.8, 0.05, 2000, 0.2], [30, 0, 1500]]);
  bed('flock', 'lowpass', 0.5, [[0, 0, 3000], [37.9, 0, 3000, -0.5], [38.6, 0.2, 4200, 0.1], [39.9, 0.18, 3600, 0.55], [40.6, 0.03, 1800, 0.6], [41.5, 0, 1500, 0.6]]);

  at(0, 'wave', 0.4, { pan: -0.4 }); at(2.9, 'wave', 0.42, { pan: 0.35, rate: 0.95 });
  at(TIMES.thunder, 'thunder-near', 0.6, { room: 0.5 });
  // Up the path, two people if you count the dog.
  for (let i = 0; i < 9; i++) { const t = 5.15 + i * 0.47; at(t, 'rock', 0.2, { pan: i % 2 ? 0.1 : -0.1, rate: 0.96 + 0.08 * rng() }); at(t, 'water', 0.1, { rate: 1.2 + 0.2 * rng() }); }
  for (let t = 5.1; t < 9.2; t += 0.21) at(t + 0.03 * rng(), 'paw', 0.075, { pan: 0.35, rate: 0.9 + 0.3 * rng() });
  at(7.95, 'shake', 0.12, { pan: 0.35 });
  at(TIMES.lamp - LAMP_CATCHES, 'lamp', 0.62, { room: 0.6 }); at(10.3, 'beam', 0.28, { room: 0.6 });
  // Running.
  for (let i = 0; i < 12; i++) at(13 + i * BEAT / 2, 'heather', 0.17, { pan: i % 2 ? 0.1 : -0.1, rate: 0.95 + 0.12 * rng() });
  for (let t = 13.05; t < 16.8; t += 0.15) at(t + 0.02 * rng(), 'paw', 0.06, { pan: -0.4, rate: 1 + 0.3 * rng() });
  at(14.1, 'lark', 0.07, { pan: 0.5, room: 0.4 }); at(15.4, 'yip', 0.1, { pan: -0.45, room: 0.2 });
  at(16.95, 'cloth', 0.42, { rate: 0.8, room: 0.2 }); at(17.4, 'gull', 0.2, { pan: -0.6, room: 0.5 }); at(18.8, 'gullfar', 0.12, { pan: 0.6, room: 0.4, rate: 1.3 });
  // Drained.
  for (let t = 21.1; t < 24.9; t += 0.2 + 0.5 * rng()) at(t, 'drip', 0.13 + 0.1 * rng(), { pan: rng() * 1.6 - 0.8, rate: 0.75 + 0.6 * rng(), room: 0.9 });
  at(21.6, 'weed', 0.14, { pan: -0.4 }); at(23.4, 'weed', 0.12, { pan: 0.5 }); at(22.33, 'pool', 0.11, { pan: 0.5, room: 1.3 }); at(24.33, 'pool', 0.1, { pan: -0.5, room: 1.3, rate: 2 ** (-5 / 12) });
  at(23.9, 'timber', 0.17, { pan: 0.3, room: 0.6 });
  for (let i = 0; i < 7; i++) at(21.3 + i * 0.52, 'water', 0.1, { pan: i % 2 ? 0.1 : -0.1, rate: 1.1 + 0.15 * rng(), room: 0.1 });
  // The climb.
  for (let i = 0; i < 9; i++) at(25.25 + i * 0.5, 'rock', 0.13, { pan: i % 2 ? 0.1 : -0.1, rate: 0.92 + 0.08 * rng(), room: 0.35 });
  at(25.5, 'flame-on', 0.16, { pan: -0.3, room: 0.3 }); at(27.5, 'flame-on', 0.16, { pan: 0.35, room: 0.3 });
  // Everything at once.
  at(30, 'beam', 0.34, { room: 0.7 }); at(32.6, 'whale', 0.13, { pan: 0.35, room: 1 }); at(TIMES.splash, 'whale-fall', 0.42, { pan: 0.3, room: 0.8 });
  at(37.3, 'gull', 0.1, { pan: 0.5, room: 0.4, rate: 1.1 });
  // Morning.
  at(TIMES.whistle, 'whistle', 0.17, { room: 0.7 }); at(42.9, 'wave', 0.12, { pan: -0.3, lowpass: 2500 }); at(43.1, 'lark', 0.05, { pan: 0.5, room: 0.5 });
  at(TIMES.bark, 'bark', 0.2, { pan: 0.3, room: 0.35, lowpass: 5000 });
  const { gain } = mixer.duck;
  gain.setValueAtTime(1, 45); gain.linearRampToValueAtTime(0.45, 45.6); gain.linearRampToValueAtTime(0, 45.97);

  // The desk is handed each sound just before it is due, as in the game.
  const slots = new Map<number, typeof cues>();
  for (const c of cues) { const k = Math.max(0, Math.floor(c[0] * 10) - 1); slots.set(k, [...(slots.get(k) ?? []), c]); }
  const due = (k: number) => {
    const now = ac.currentTime;
    for (const [t, run] of slots.get(k) ?? []) run(Math.max(0, t - now));
    // The rising note before each light, let go as it lands.
    const rise = now > 8 && now < 9.55 ? (now - 8) / 1.6 : now > 27.5 && now < 29.95 ? (now - 27.5) / 2.5 : 0;
    music.reach(rise * (solo.music ?? 1));
  };
  for (let k = 1; k < LENGTH * 10; k++) void ac.suspend(k / 10).then(() => { due(k); void ac.resume(); });
  due(0);
  const out = await ac.startRendering();
  const pcm = new Float32Array(out.length * 2);
  for (let c = 0; c < 2; c++) { const x = out.getChannelData(c); for (let i = 0; i < x.length; i++) pcm[i * 2 + c] = x[i]!; }
  return { pcm, times: TIMES, tune };
}
