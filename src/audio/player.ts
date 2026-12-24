/*
 * The people with instruments in their hands. A whole phrase is played at once: one bow, one breath, one column of air
 * that the notes bend, so what happens between two notes is made as carefully as the notes are. No browser APIs, as in dsp.ts.
 */
import { Biquad, Drift, midiToHz, resonance, smooth, type Random, type Render } from './dsp';

export type Line = 'fiddle' | 'flute' | 'tin' | 'pipes' | 'concertina';
export const LINES: readonly Line[] = ['fiddle', 'flute', 'tin', 'pipes', 'concertina'];

export interface Sung {
  /** Seconds from the start of the phrase. */
  at: number;
  length: number;
  midi: number;
  /** 0..1 */
  force: number;
  /** In the same bow or breath as the one before. */
  join?: boolean;
  /** Semitones away that it slides in from. */
  slide?: number;
  /** A second string let ring with it. */
  open?: number;
}

/** Silence before the first note, so that nothing has to begin at full tilt. */
export const PREROLL = 0.02;
const AFTER = 0.16;
const TAU = Math.PI * 2;
const BLOCK = 48;

export interface Hand {
  /** Seconds a finger takes to change the pitch. */
  finger: number;
  /** A new bow, tongue or reed: how far the sound drops, how long before the note it starts to, and how long it takes to come back. */
  fresh: readonly [floor: number, before: number, rise: number];
  /** The same, for a note in the same bow or breath. */
  joined: readonly [floor: number, before: number, rise: number];
  release: number;
  vibrato: { cents: number; rate: number; /** How much of it is loudness. */ swell: number };
  wander: number;
  /** How far each harmonic strays by itself, in dB, and how often. */
  stray: number;
  restless: number;
  top: number;
  /** Harmonics of a note: this many cents apart, each its own reed. */
  reeds: readonly number[];
  level: number;
  colour(hz: number, n: number, note: number, bright: number): number;
}

const CHANTER = resonance([[620, 260, 0.6], [1250, 330, 1], [2150, 420, 0.75], [3300, 700, 0.42]], 0.12);
const REED_BOX = resonance([[420, 220, 0.7], [950, 300, 0.9], [1900, 420, 0.6], [3300, 700, 0.35]], 0.18);

/** Between how a pipe sounds at the bottom and how it sounds at the top. */
const register = (low: readonly number[], high: readonly number[], from: number, to: number) => (n: number, hz: number) => {
  const k = smooth(from, to, hz), a = low[n - 1] ?? 0, b = high[n - 1] ?? 0;
  return a + (b - a) * k;
};
const FLUTE = register([1, 0.8, 0.46, 0.24, 0.15, 0.09, 0.05, 0.03], [1, 0.3, 0.1, 0.045, 0.02, 0.01], 330, 950);
const TIN = register([1, 0.36, 0.2, 0.07, 0.035, 0.015], [1, 0.16, 0.06, 0.02], 600, 1500);
/** Harder playing opens the top. */
const lean = (n: number, bright: number, much: number) => Math.exp(-(n - 1) * much * (1 - bright));

const HANDS: Record<Line, Hand> = {
  fiddle: {
    finger: 0.0045, fresh: [0.16, 0.014, 0.034], joined: [0.82, 0.005, 0.012], release: 0.035,
    vibrato: { cents: 13, rate: 5.6, swell: 0.05 }, wander: 4.5, stray: 7, restless: 5, top: 8200, reeds: [0], level: 0.952,
    colour: (hz, n, _, bright) => lean(n, bright, 0.2) / n ** 0.9 / (1 + (hz / 5200) ** 4),
  },
  flute: {
    finger: 0.005, fresh: [0.1, 0.012, 0.024], joined: [0.72, 0.004, 0.009], release: 0.03,
    vibrato: { cents: 6, rate: 4.8, swell: 0.16 }, wander: 4, stray: 2.6, restless: 4, top: 6500, reeds: [0], level: 0.459,
    colour: (_, n, note, bright) => FLUTE(n, note) * lean(n, bright, 0.5),
  },
  tin: {
    finger: 0.004, fresh: [0.05, 0.01, 0.013], joined: [0.75, 0.003, 0.007], release: 0.02,
    vibrato: { cents: 11, rate: 5.2, swell: 0.07 }, wander: 4, stray: 2.2, restless: 4, top: 9500, reeds: [0], level: 0.65,
    colour: (_, n, note, bright) => TIN(n, note) * lean(n, bright, 0.5),
  },
  pipes: {
    finger: 0.0025, fresh: [0.02, 0.006, 0.006], joined: [0.6, 0.002, 0.005], release: 0.008,
    vibrato: { cents: 12, rate: 5.4, swell: 0.05 }, wander: 2.5, stray: 1, restless: 3, top: 9500, reeds: [0], level: 0.297,
    colour: (hz, n, _, bright) => (CHANTER(hz) * (n === 1 ? 0.75 : 1) * lean(n, bright, 0.06)) / n ** 0.5,
  },
  concertina: {
    finger: 0, fresh: [0.03, 0.01, 0.022], joined: [0.12, 0.008, 0.014], release: 0.025,
    vibrato: { cents: 0, rate: 4, swell: 0 }, wander: 1.2, stray: 0.9, restless: 2, top: 7000, reeds: [-3.2, 3.6], level: 0.28,
    colour: (hz, n, _, bright) => (REED_BOX(hz) * (n % 2 ? 1 : 0.72) * lean(n, bright, 0.12)) / n ** 0.75,
  },
};

/** The box of a fiddle: what the string is heard through. [Hz, Q, strength]; the signs keep neighbours from cancelling into holes. */
const BOX = [[278, 14, 0.9], [405, 16, 0.5], [462, 20, -1.05], [548, 20, 1.1], [700, 12, -0.5], [910, 12, 0.55], [1130, 10, -0.5], [1480, 8, 0.5], [2150, 4, -0.62], [2750, 3.2, 0.72], [3900, 3, -0.3]] as const;

/** Loudness of one note against the next, by how hard it is played. */
export const loudness = (force: number) => force ** 1.35;

/** One player's phrase. The first note falls at PREROLL. */
export function* phrase(who: Line, notes: readonly Sung[], sr: number, rnd: Random): Render {
  const h = HANDS[who];
  const last = notes[notes.length - 1]!;
  const out = new Float32Array(Math.ceil((PREROLL + last.at + last.length + AFTER) * sr));
  const noise = new Float32Array(BLOCK);
  const dt = BLOCK / sr;
  const lowest = Math.min(...notes.map((n) => n.midi));
  const most = Math.min(44, Math.floor(Math.min(h.top, sr * 0.44) / midiToHz(lowest)));
  const amps = h.reeds.map(() => new Float64Array(most + 1));
  const step = new Float64Array(Math.max(most + 1, 15));
  const strays = Array.from({ length: most + 1 }, () => new Drift(rnd, dt * 8 * h.restless * (0.7 + 0.6 * rnd())));
  const stray = new Float64Array(most + 1).fill(1);
  const phases = h.reeds.map(() => rnd() * TAU);
  const wander = new Drift(rnd, dt * 4), tremble = new Drift(rnd, dt * 6), rate = new Drift(rnd, dt * 0.8);
  const second = new Float64Array(15);
  let ring = 0, ringHz = 0, ringPhase = rnd() * TAU;
  let k = 0, pitch = notes[0]!.midi, level = 0, vib = rnd() * TAU, off = (rnd() - 0.5) * 0.07;
  let power = loudness(notes[0]!.force);
  let block = 0;

  // Breath, hair, or bellows.
  const f0 = midiToHz(notes[0]!.midi);
  const edge = new Biquad(sr, 'band', f0, 6), over = new Biquad(sr, 'band', f0 * 2, 6);
  const air = new Biquad(sr, 'band', who === 'fiddle' ? 3000 : who === 'concertina' ? 2600 : who === 'pipes' ? 3500 : who === 'tin' ? 4200 : 2300, 0.7);

  for (let i = 0; i < out.length; i += BLOCK, block++) {
    const t = i / sr - PREROLL;
    while (k + 1 < notes.length && t >= notes[k + 1]!.at) {
      k++;
      off = (rnd() - 0.5) * 0.07;
      if (!h.finger) pitch = notes[k]!.midi;
    }
    const note = notes[k]!, next = notes[k + 1];
    const since = t - note.at, end = note.at + note.length;

    // Pitch: the finger lands, or the hand slides up to it.
    const goal = note.midi + off + (note.slide && since < 0.1 ? note.slide * (1 - smooth(0, 0.1, since)) : 0);
    pitch += (goal - pitch) * (h.finger ? 1 - Math.exp(-dt / h.finger) : 1);
    vib += TAU * h.vibrato.rate * (1 + 0.1 * rate.next()) * dt;
    // Nobody shakes a note they are about to leave.
    const meant = note.length > 0.34 ? smooth(0.16, 0.6, since) * (0.45 + 0.55 * smooth(0.34, 1.1, note.length)) : 0;
    const shake = Math.sin(vib) * meant;
    const hz = midiToHz(pitch + (shake * h.vibrato.cents + wander.next() * h.wander) / 100);

    // Loudness: how hard, how it was begun, and how it is let go.
    const [floor, , rise] = note.join && k ? h.joined : h.fresh;
    let gate = since < 0 ? 0 : (k ? floor : 0) + (1 - (k ? floor : 0)) * smooth(0, rise, since);
    if (next && end > next.at - 0.012) {
      const [drop, before] = next.join ? h.joined : h.fresh;
      gate *= 1 - (1 - drop) * smooth(next.at - before, next.at, t);
    } else if (t > end) gate = 0;
    const swell = note.length > 0.4 ? 0.84 + 0.2 * Math.sin(Math.PI * Math.max(0, Math.min(1, since / note.length)) ** 0.8) : 1;
    power += (loudness(note.force) * swell - power) * (1 - Math.exp(-dt / 0.012));
    const want = gate * power * (1 + 0.07 * tremble.next() + shake * h.vibrato.swell);
    level = want < level && t > end ? level * Math.exp(-dt / h.release) : want;
    const bright = Math.min(1, 0.25 + 0.75 * power) * (0.75 + 0.25 * gate);

    const count = Math.min(most, Math.floor(Math.min(h.top, sr * 0.44) / hz));
    if ((block & 7) === 0) for (let n = 1; n <= most; n++) stray[n] = 10 ** ((strays[n]!.next() * h.stray * (n === 1 ? 0.35 : 1)) / 20);
    const stop = Math.min(BLOCK, out.length - i);

    for (let r = 0; r < amps.length; r++) {
      const amp = amps[r]!, voice = hz * 2 ** (h.reeds[r]! / 1200), dp = (TAU * voice) / sr;
      for (let n = 1; n <= most; n++) step[n] = ((n <= count ? h.colour(voice * n, n, hz, bright) * stray[n]! * level * h.level : 0) - amp[n]!) / BLOCK;
      let phase = phases[r]!;
      for (let j = 0; j < stop; j++) {
        phase += dp;
        const c2 = 2 * Math.cos(phase);
        let s0 = 0, s1 = Math.sin(phase), sum = 0;
        for (let n = 1; n <= most; n++) {
          sum += (amp[n]! += step[n]!) * s1;
          const s2 = c2 * s1 - s0;
          s0 = s1; s1 = s2;
        }
        out[i + j]! += sum;
      }
      phases[r] = phase % TAU;
    }

    if (who === 'fiddle') {
      // The string beside it, open.
      const open = since >= 0 ? note.open : undefined;
      if (open !== undefined) { const o = midiToHz(open); if (o !== ringHz && ring < 0.02) { ringHz = o; } }
      ring += ((open !== undefined && ringHz === midiToHz(open) ? level * 0.42 : 0) - ring) * (1 - Math.exp(-dt / 0.014));
      if (ring > 1e-4 || second[1]! > 1e-5) {
        const dp = (TAU * ringHz) / sr;
        for (let n = 1; n < second.length; n++) step[n] = ((ringHz * n < h.top ? (ring * h.level * stray[Math.min(most, n + 1)]!) / n ** 0.95 : 0) - second[n]!) / BLOCK;
        for (let j = 0; j < stop; j++) {
          ringPhase += dp;
          const c2 = 2 * Math.cos(ringPhase);
          let s0 = 0, s1 = Math.sin(ringPhase), sum = 0;
          for (let n = 1; n < second.length; n++) { sum += (second[n]! += step[n]!) * s1; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2; }
          out[i + j]! += sum;
        }
        ringPhase %= TAU;
      }
    }

    // What the air and the hair add, most of it as a note begins.
    const bite = since >= 0 && !(note.join && k) ? Math.exp(-since / (who === 'flute' ? 0.022 : who === 'fiddle' ? 0.02 : 0.012)) * Math.min(1, since / 0.003) : 0;
    for (let j = 0; j < stop; j++) noise[j] = rnd() * 2 - 1;
    if (who === 'flute' || who === 'tin') {
      edge.set(hz, 6); over.set(hz * 2, 6);
      const e = (level * 0.045 + power * bite * 0.16) * (who === 'tin' ? 0.8 : 1), a = level * 0.013 + power * bite * 0.05;
      for (let j = 0; j < stop; j++) { const w = noise[j]!; out[i + j]! += edge.run(w) * e + over.run(w) * e * 0.8 + air.run(w) * a; }
    } else {
      const a = who === 'fiddle' ? level * 0.1 + power * bite * 0.26 : who === 'pipes' ? level * 0.0022 + power * bite * 0.012 : level * 0.0025 + power * bite * 0.035;
      for (let j = 0; j < stop; j++) out[i + j]! += air.run(noise[j]!) * a;
    }
    if ((block & 31) === 31) yield;
  }

  if (who === 'fiddle') {
    const box = BOX.map(([hz, q]) => new Biquad(sr, 'band', hz, q));
    for (let i = 0; i < out.length; i++) {
      const x = out[i]!;
      let y = x * 0.3;
      for (let b = 0; b < box.length; b++) y += box[b]!.run(x) * BOX[b]![2];
      out[i] = y;
      if ((i & 2047) === 2047) yield;
    }
  }
  const fade = Math.floor(0.03 * sr);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i]! *= i / fade;
  return [out];
}

/** One long note, for when there is no time to make a phrase. */
export const single = (who: Line) => (hz: number, seconds: number, sr: number, rnd: Random): Render =>
  phrase(who, [{ at: 0, length: seconds - PREROLL - AFTER, midi: 69 + 12 * Math.log2(hz / 440), force: 1 }], sr, rnd);
