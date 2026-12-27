/*
 * Sound from arithmetic. Every function here fills a Float32Array and nothing else: no browser APIs, so the same code
 * runs in the game and in the offline checks. They are generators that yield every few milliseconds of work, so the
 * caller can spread the rendering over many frames.
 */

export type Render = Generator<void, Float32Array[], void>;
/** 0 <= n < 1 */
export type Random = () => number;

const TAU = Math.PI * 2;
/** Samples computed between yields. */
const SLICE = 4096;

export const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const cents = (c: number) => 2 ** (c / 1200);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ---------- building blocks ---------- */

type FilterKind = 'low' | 'high' | 'band';

export class Biquad {
  private b0 = 0; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private z1 = 0; private z2 = 0;
  constructor(private sr: number, private kind: FilterKind, hz: number, q = 0.707) {
    this.set(hz, q);
  }
  set(hz: number, q: number) {
    const w = (TAU * clamp(hz, 5, this.sr * 0.47)) / this.sr;
    const c = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    if (this.kind === 'low') { this.b1 = (1 - c) / a0; this.b0 = this.b2 = this.b1 / 2; }
    else if (this.kind === 'high') { this.b1 = -(1 + c) / a0; this.b0 = this.b2 = -this.b1 / 2; }
    else { this.b0 = alpha / a0; this.b1 = 0; this.b2 = -this.b0; }
    this.a1 = (-2 * c) / a0;
    this.a2 = (1 - alpha) / a0;
  }
  run(x: number) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** Pink-ish noise, about unit level. */
class Pink {
  private a = 0; private b = 0; private c = 0;
  constructor(private rnd: Random) {}
  next() {
    const w = this.rnd() * 2 - 1;
    this.a = 0.99765 * this.a + w * 0.099046;
    this.b = 0.963 * this.b + w * 0.2965164;
    this.c = 0.57 * this.c + w * 1.0526913;
    return (this.a + this.b + this.c + w * 0.1848) * 0.35;
  }
}

/** A value that wanders smoothly in -1..1, changing direction about `hz` times a second. */
export class Drift {
  private from = 0; private to = 0; private t = 1;
  constructor(private rnd: Random, private step: number) {}
  next() {
    this.t += this.step;
    if (this.t >= 1) { this.t %= 1; this.from = this.to; this.to = this.rnd() * 2 - 1; }
    const k = this.t * this.t * (3 - 2 * this.t);
    return this.from + (this.to - this.from) * k;
  }
}

export function peak(channels: Float32Array[]) {
  let p = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]!); if (v > p) p = v; }
  return p;
}

function normalise(channels: Float32Array[], level: number) {
  const p = peak(channels);
  if (p > 0) { const k = level / p; for (const c of channels) for (let i = 0; i < c.length; i++) c[i]! *= k; }
  return channels;
}

/** Fade the last stretch to nothing, so no sample ends in a click. */
function tail(x: Float32Array, samples: number) {
  const n = Math.min(samples, x.length);
  for (let i = 0; i < n; i++) x[x.length - 1 - i]! *= i / n;
}

/** Fold the extra `over` samples at the end back over the start, so the buffer loops without a seam. */
function loopable(x: Float32Array, over: number) {
  const n = x.length - over;
  const out = x.slice(0, n);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    out[i] = x[i]! * Math.sqrt(k) + x[n + i]! * Math.sqrt(1 - k);
  }
  return out;
}

/** Struck and plucked things: a sum of decaying sine waves, from so many seconds in. */
interface Mode { hz: number; amp: number; decay: number }
function* modes(out: Float32Array, sr: number, list: Mode[], rnd: Random, from = 0): Generator<void> {
  const at = Math.floor(from * sr);
  let work = 0;
  for (const m of list) {
    if (m.hz > sr * 0.45 || m.amp === 0) continue;
    const w = (TAU * m.hz) / sr;
    const r = Math.exp(-6.91 / (m.decay * sr));
    const a = 2 * r * Math.cos(w);
    const b = r * r;
    const ph = rnd() * 0.6;
    let y1 = m.amp * Math.sin(ph - w) / r;
    let y2 = m.amp * Math.sin(ph - 2 * w) / b;
    const n = Math.min(out.length, at + Math.ceil(m.decay * 1.35 * sr));
    for (let i = at; i < n; i++) {
      const y = a * y1 - b * y2;
      y2 = y1; y1 = y;
      out[i]! += y;
    }
    work += n - at;
    if (work > SLICE * 24) { work = 0; yield; }
  }
}

/** A short burst of filtered noise added at `at`: hammers, picks, clicks, taps. */
function burst(out: Float32Array, sr: number, rnd: Random, at: number, hz: number, q: number, decay: number, amp: number, attack = 0.001) {
  const f = new Biquad(sr, 'band', hz, q);
  const start = Math.floor(at * sr);
  const n = Math.min(out.length - start, Math.ceil(decay * 7 * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    out[start + i]! += f.run(rnd() * 2 - 1) * amp * Math.min(1, t / attack) * Math.exp(-t / decay);
  }
}

/* ---------- held tones: cello, reeds, voice ---------- */

interface Held {
  hz: number; seconds: number; sr: number; rnd: Random;
  /** Loudness of a partial at this frequency and number, 0..1. `t` in seconds. */
  colour(hz: number, n: number, t: number): number;
  attack: number;
  vibrato: { rate: number; cents: number; delay: number };
  /** Random pitch wander in cents. */
  wander: number;
  /** Random loudness wander 0..1. */
  tremble: number;
  detune?: number;
  topHz?: number;
}

/** Sum of harmonics whose strengths follow the instrument's body as the pitch moves, which is what makes vibrato live. */
function* held(out: Float32Array, p: Held): Generator<void> {
  const block = 64;
  const count = Math.min(48, Math.floor(Math.min(p.topHz ?? 7000, p.sr * 0.42) / p.hz));
  const amp = new Float64Array(count + 1);
  const step = new Float64Array(count + 1);
  const pitch = new Drift(p.rnd, (block / p.sr) * 5);
  const loud = new Drift(p.rnd, (block / p.sr) * 6);
  const rate = new Drift(p.rnd, (block / p.sr) * 0.8);
  const base = p.hz * cents(p.detune ?? 0);
  let phase = p.rnd() * TAU;
  let vib = p.rnd() * 0.5;
  for (let i = 0; i < out.length; i += block) {
    const t = i / p.sr;
    vib += (TAU * p.vibrato.rate * (1 + 0.08 * rate.next()) * block) / p.sr;
    const depth = p.vibrato.cents * smooth(p.vibrato.delay, p.vibrato.delay + 0.9, t);
    const hz = base * cents(Math.sin(vib) * depth + pitch.next() * p.wander - 25 * Math.exp(-t / 0.035));
    const level = smooth(0, p.attack, t) * (1 + p.tremble * loud.next());
    for (let n = 1; n <= count; n++) step[n] = (p.colour(hz * n, n, t) * level - amp[n]!) / block;
    const dp = (TAU * hz) / p.sr;
    const end = Math.min(block, out.length - i);
    for (let j = 0; j < end; j++) {
      phase += dp;
      const c2 = 2 * Math.cos(phase);
      let s0 = 0, s1 = Math.sin(phase), sum = 0;
      for (let n = 1; n <= count; n++) {
        const a = (amp[n]! += step[n]!);
        sum += a * s1;
        const s2 = c2 * s1 - s0;
        s0 = s1; s1 = s2;
      }
      out[i + j]! += sum;
    }
    if (phase > 1e4) phase %= TAU;
    if (((i / block) & 31) === 31) yield;
  }
}

/** Resonances as [centre Hz, width Hz, strength]. */
type Peaks = readonly (readonly [number, number, number])[];
export function resonance(peaks: Peaks, floor: number) {
  // Table by frequency, 10 Hz steps, so the inner loop never touches a formula.
  const table = new Float32Array(1200);
  for (let i = 0; i < table.length; i++) {
    const hz = i * 10;
    let v = floor;
    for (const [c, w, g] of peaks) v += g / (1 + ((hz - c) / w) ** 2);
    table[i] = v;
  }
  return (hz: number) => table[Math.min(1199, (hz / 10) | 0)]!;
}

const CELLO_BODY = resonance([[105, 25, 0.7], [185, 35, 1], [230, 45, 0.6], [410, 90, 0.8], [640, 140, 0.55], [1150, 260, 0.42], [2300, 520, 0.5], [3100, 500, 0.2]], 0.12);
const REED_BOX = resonance([[420, 220, 0.7], [950, 300, 0.9], [1900, 420, 0.6], [3300, 700, 0.35]], 0.18);
const VOWEL_OO = resonance([[370, 110, 1], [820, 130, 0.42], [2750, 260, 0.05]], 0.012);
const VOWEL_AH = resonance([[640, 130, 1], [1120, 150, 0.6], [2800, 300, 0.14]], 0.018);

export function* cello(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  yield* held(out, {
    hz, seconds, sr, rnd, attack: 0.16, wander: 5, tremble: 0.09, topHz: 5200,
    vibrato: { rate: 5.1, cents: 17, delay: 0.35 },
    colour: (f, n, t) => (CELLO_BODY(f) / n ** 0.95) * (n > 6 ? 0.55 + 0.45 * smooth(0.1, 1, t) : 1),
  });
  const p = peak([out]) || 1;
  // Bow hair: noise shaped by the same body, louder as the bow bites.
  const a = new Biquad(sr, 'band', 1900, 0.8);
  const b = new Biquad(sr, 'band', 420, 1.2);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const w = rnd() * 2 - 1;
    out[i] = out[i]! / p + (a.run(w) * 0.022 + b.run(w) * 0.03) * (smooth(0, 0.08, t) + 1.6 * Math.exp(-t / 0.07) * Math.min(1, t / 0.01));
  }
  tail(out, sr * 0.3);
  return normalise([out], 0.8);
}

export function* concertina(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  // Two reeds a few cents apart: the slow shimmer between them is the whole character of the thing.
  for (const detune of [-3.2, 3.6]) {
    yield* held(out, {
      hz, seconds, sr, rnd, detune, attack: 0.075, wander: 1.6, tremble: 0.05, topHz: 6500,
      vibrato: { rate: 4, cents: 0, delay: 9 },
      colour: (f, n) => (REED_BOX(f) * (n % 2 ? 1 : 0.72)) / n ** 0.75,
    });
  }
  const p = peak([out]) || 1;
  const air = new Biquad(sr, 'band', 2600, 0.6);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] = out[i]! / p + air.run(rnd() * 2 - 1) * 0.008 * smooth(0, 0.1, t);
  }
  burst(out, sr, rnd, 0, 1400, 1.5, 0.006, 0.12);
  tail(out, sr * 0.25);
  return normalise([out], 0.7);
}

/* ---------- the session ---------- */

const CHANTER = resonance([[620, 260, 0.6], [1250, 330, 1], [2150, 420, 0.75], [3300, 700, 0.42]], 0.12);

/** Tenor, baritone and bass drones: three Ds, tuned by ear, which is to say nearly. */
export function* drones(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  for (const [times, amp, detune] of [[1, 0.8, -1.5], [2, 1, 1], [4, 0.55, 2.4]] as const) {
    const one = new Float32Array(out.length);
    yield* held(one, { hz: hz * times, seconds, sr, rnd, detune, attack: 0.35, wander: 1.5, tremble: 0.03, topHz: 5200, vibrato: { rate: 4, cents: 0, delay: 9 }, colour: (f, n) => (0.35 + CHANTER(f)) / n ** 0.75 });
    const k = amp / (peak([one]) || 1);
    for (let i = 0; i < out.length; i++) out[i]! += one[i]! * k;
  }
  tail(out, sr * 0.5);
  return normalise([out], 0.7);
}

const WOOD = resonance([[118, 22, 0.7], [215, 30, 0.8], [405, 60, 0.7], [760, 120, 0.5], [1500, 420, 0.45], [2900, 700, 0.55]], 0.45);

/** Four pairs of wire strings and a flat back. */
export function* bouzouki(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  const list: Mode[] = [];
  for (let n = 1; n <= 26 && n * hz < 8500; n++) {
    const amp = Math.abs(Math.sin(n * Math.PI * 0.17)) / n ** 0.9 * Math.exp(-(n * hz) / 4200) * WOOD(n * hz);
    const decay = (seconds * 0.85 * (260 / (hz + 160)) ** 0.35) / (1 + 0.13 * n + 0.006 * n * n);
    // Bass courses are an octave apart, treble ones a hair.
    const f = n * hz * (1 + 0.00012 * n * n);
    list.push({ hz: f * cents(-3), amp, decay }, { hz: f * cents(4), amp: amp * 0.85, decay: decay * 0.9 });
  }
  yield* modes(out, sr, list, rnd);
  const p = peak([out]) || 1;
  for (let i = 0; i < out.length; i++) out[i]! *= Math.min(1, i / (sr * 0.0008)) / p;
  burst(out, sr, rnd, 0, 3400, 0.8, 0.003, 0.3); burst(out, sr, rnd, 0, 210, 1.4, 0.03, 0.2);
  tail(out, sr * 0.3);
  return normalise([out], 0.8);
}

/** The upper voices of a stretched skin, as multiples of its lowest. A small speaker has only these to go by, and the ear puts the bottom back under them. */
const skin = (hz: number, life: number, amp: number, rnd: Random): Mode[] =>
  [2.65, 3.6, 4.06, 4.9, 5.98, 7.1, 8.65].map((ratio, i) => ({ hz: hz * ratio * (1 + (rnd() - 0.5) * 0.03), amp: amp * [1, 0.95, 0.85, 0.8, 0.6, 0.42, 0.3][i]!, decay: life * (1 - 0.1 * i) }));

/** A goatskin and a short stick. The hand behind the skin changes the note while it is still sounding. */
export function* bodhran(stroke: 1 | 2 | 3, sr: number, rnd: Random): Render {
  const v = (spread: number) => 1 + (rnd() * 2 - 1) * spread;
  const out = new Float32Array(Math.floor((stroke === 1 ? 0.6 : 0.32) * sr));
  if (stroke === 3) { yield* modes(out, sr, [{ hz: 830 * v(0.05), amp: 1, decay: 0.05 }, { hz: 1760 * v(0.05), amp: 0.6, decay: 0.035 }], rnd); burst(out, sr, rnd, 0, 2600, 1, 0.004, 1); }
  else {
    const low = stroke === 1;
    const hz = (low ? 88 : 176) * v(0.05), life = low ? 0.15 : 0.055;
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      phase += (TAU * hz * (1 + (low ? 0.5 : 0.25) * Math.exp(-t / 0.018) + (low ? 0.16 * smooth(0.03, 0.2, t) : 0))) / sr;
      out[i] = (Math.sin(phase) + 0.42 * Math.sin(phase * 1.59) * Math.exp(-t / (life * 0.6)) + 0.3 * Math.sin(phase * 2.14) * Math.exp(-t / (life * 0.45))) * Math.exp(-t / life) * Math.min(1, t / 0.0015);
    }
    yield* modes(out, sr, skin(hz, low ? 0.3 : 0.17, low ? 0.38 : 0.22, rnd), rnd);
    burst(out, sr, rnd, 0, low ? 700 : 1300, 0.7, low ? 0.009 : 0.007, low ? 0.95 : 0.95); burst(out, sr, rnd, 0, 3000, 0.9, 0.003, 0.25);
  }
  yield;
  tail(out, sr * 0.05);
  return normalise([out], 0.85);
}

export function* voice(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  // Three quiet takes of the same note, so it is somebody singing in a room and not a machine.
  for (const [detune, vowel] of [[0, 0.35], [-7, 0.15], [6, 0.55]] as const) {
    yield* held(out, {
      hz, seconds, sr, rnd, detune, attack: 0.28, wander: 9, tremble: 0.07, topHz: 5000,
      vibrato: { rate: 5.0 + rnd() * 0.7, cents: 24, delay: 0.5 },
      colour: (f, n, t) => {
        const open = vowel * smooth(0.15, 1.4, t);
        return (VOWEL_OO(f) * (1 - open) + VOWEL_AH(f) * open) / n ** 0.8;
      },
    });
  }
  const p = peak([out]) || 1;
  const breath = [new Biquad(sr, 'band', 700, 1.4), new Biquad(sr, 'band', 2600, 1)] as const;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const w = rnd() * 2 - 1;
    out[i] = out[i]! / p + (breath[0].run(w) * 0.03 + breath[1].run(w) * 0.012) * (0.4 + 1.2 * Math.exp(-t / 0.25)) * smooth(0, 0.12, t);
  }
  tail(out, sr * 0.4);
  return normalise([out], 0.75);
}

/* ---------- struck and plucked ---------- */

export function* piano(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  const list: Mode[] = [];
  const stiff = 0.00025 * (hz / 220) ** 1.2;
  for (let n = 1; n <= 28 && n * hz < 6000; n++) {
    const f = n * hz * Math.sqrt(1 + stiff * n * n);
    // A felt-covered hammer: warm, with the top taken off.
    const amp = (Math.abs(Math.sin((n * Math.PI) / 7.3)) + 0.06) / n ** 0.6 * Math.exp(-(n * hz) / 950);
    const life = seconds * 0.95 / (1 + 0.24 * n) * (260 / (hz + 130)) ** 0.35;
    list.push({ hz: f * cents(-0.7), amp, decay: life }, { hz: f * cents(0.9), amp: amp * 0.6, decay: life * 1.7 });
  }
  yield* modes(out, sr, list, rnd);
  const p = peak([out]) || 1;
  for (let i = 0; i < out.length; i++) out[i]! *= Math.min(1, i / (sr * 0.004)) / p;
  burst(out, sr, rnd, 0, 240, 0.8, 0.02, 0.3, 0.002);
  burst(out, sr, rnd, 0, 1500, 0.7, 0.008, 0.05, 0.002);
  tail(out, sr * 0.4);
  return normalise([out], 0.8);
}

export function* harp(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  const list: Mode[] = [];
  for (let n = 1; n <= 30 && n * hz < 9000; n++) {
    // Plucked two fifths along, by a fingertip.
    const amp = Math.abs(Math.sin(n * Math.PI * 0.41)) / n ** 1.15 * Math.exp(-(n * hz) / 3600);
    const decay = (seconds * 0.9 * (300 / (hz + 200)) ** 0.4) / (1 + 0.09 * n + 0.007 * n * n);
    list.push({ hz: n * hz * (1 + 0.00005 * n * n), amp, decay });
  }
  yield* modes(out, sr, list, rnd);
  const p = peak([out]) || 1;
  for (let i = 0; i < out.length; i++) out[i]! *= Math.min(1, i / (sr * 0.0012)) / p;
  burst(out, sr, rnd, 0, 330, 1.2, 0.03, 0.14);
  burst(out, sr, rnd, 0, 2800, 0.8, 0.004, 0.09);
  tail(out, sr * 0.3);
  return normalise([out], 0.8);
}

export function* glass(hz: number, seconds: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(seconds * sr));
  const list: Mode[] = [];
  for (const [ratio, amp, life] of [[1, 1, 1], [2.32, 0.34, 0.5], [4.25, 0.16, 0.26], [6.63, 0.08, 0.13], [9.38, 0.04, 0.07]] as const) {
    // No glass is perfectly round, so each note is really two, beating.
    list.push({ hz: hz * ratio, amp, decay: seconds * 0.9 * life }, { hz: hz * ratio * cents(4), amp: amp * 0.55, decay: seconds * 0.8 * life });
  }
  yield* modes(out, sr, list, rnd);
  burst(out, sr, rnd, 0, 5200, 1.2, 0.0025, 0.35);
  for (let i = 0; i < 40; i++) out[i]! *= i / 40;
  tail(out, sr * 0.3);
  return normalise([out], 0.7);
}

/** A singing stone: heavier than glass, slow to die, with a hum under it. */
export function* stone(hz: number, sr: number, rnd: Random): Render {
  const out = new Float32Array(Math.floor(5.5 * sr));
  yield* modes(out, sr, [
    { hz: hz / 2, amp: 0.5, decay: 5 }, { hz, amp: 1, decay: 4.2 }, { hz: hz * 1.0032, amp: 0.6, decay: 4 },
    { hz: hz * 2.756, amp: 0.28, decay: 1.5 }, { hz: hz * 5.404, amp: 0.13, decay: 0.6 }, { hz: hz * 8.93, amp: 0.06, decay: 0.2 },
  ], rnd);
  burst(out, sr, rnd, 0, 700, 0.8, 0.018, 1.1);
  burst(out, sr, rnd, 0, 2600, 1, 0.005, 0.5);
  tail(out, sr * 0.5);
  return normalise([out], 0.8);
}

export function* drum(sr: number, rnd: Random, hz = 68): Render {
  const out = new Float32Array(Math.floor(1.3 * sr));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    phase += (TAU * hz * (1 + 0.5 * Math.exp(-t / 0.03))) / sr;
    out[i] = Math.sin(phase) * Math.exp(-t / 0.24) + 0.35 * Math.sin(phase * 1.59) * Math.exp(-t / 0.12);
    out[i]! *= Math.min(1, i / 60);
  }
  yield* modes(out, sr, skin(hz * 1.4, 0.55, 0.32, rnd), rnd);
  burst(out, sr, rnd, 0, 420, 0.7, 0.02, 0.6); burst(out, sr, rnd, 0, 1000, 0.7, 0.007, 0.5);
  tail(out, sr * 0.2);
  return normalise([out], 0.85);
}

/* ---------- the whistle ---------- */

export interface WhistleShape { small: boolean }
/** Four notes on one breath. Returns the sound; the last note starts at WHISTLE_LAST seconds. */
export const WHISTLE_STARTS = [0, 0.23, 0.46, 0.84] as const;
export const WHISTLE_LAST = WHISTLE_STARTS[3];
export function* whistle(notes: readonly number[], sr: number, rnd: Random, shape: WhistleShape): Render {
  const length = 1.95;
  const out = new Float32Array(Math.floor(length * sr));
  const f = new Biquad(sr, 'band', 1000, 9);
  const soft = new Biquad(sr, 'band', 3500, 0.7);
  const wobble = new Drift(rnd, 9 / sr);
  const speed = shape.small ? 1.12 : 1;
  let phase = 0, hz = midiToHz(notes[0]!) * 0.94;
  for (let i = 0; i < out.length; i++) {
    const t = (i / sr) * speed;
    let k = 0;
    while (k < 3 && t >= WHISTLE_STARTS[k + 1]!) k++;
    const into = t - WHISTLE_STARTS[k]!;
    let want = midiToHz(notes[k]!);
    if (k === 3) want *= cents(-14 * smooth(0.55, 1.05, into) + 14 * Math.sin(TAU * 5.4 * into) * smooth(0.2, 0.5, into));
    hz += (want - hz) * (1 - Math.exp(-1 / (sr * (k === 0 ? 0.03 : 0.016))));
    const now = hz * cents(wobble.next() * (shape.small ? 13 : 7));
    phase += (TAU * now) / sr;
    // Between notes the breath dips and never quite stops.
    const gap = k === 0 ? smooth(0, 0.035, into) : 1 - 0.6 * Math.exp(-(((into - 0.004) / 0.018) ** 2));
    const end = 1 - smooth(1.45, 1.9, t);
    const env = gap * end * (k === 3 ? 1 - 0.25 * smooth(0, 0.7, into) : 0.86);
    if ((i & 31) === 0) f.set(now, 9);
    const w = rnd() * 2 - 1;
    out[i] = env * (Math.sin(phase) + 0.05 * Math.sin(2 * phase) + 0.012 * Math.sin(3 * phase) + f.run(w) * (shape.small ? 0.5 : 0.32) + soft.run(w) * 0.035);
    if (i % SLICE === 0) yield;
  }
  tail(out, sr * 0.05);
  return normalise([out], 0.7);
}

/** Somebody who is only learning, a field away. The first two are nearly right. The third is mostly breath. Then she goes back for it, gets it, and is not going to let go of it. */
export function* learning(notes: readonly number[], sr: number, rnd: Random): Render {
  const [a, b, c, d] = notes as [number, number, number, number];
  // [starts, lasts, note, from how far off, how much of it is only breath]
  const tries = [[0, 0.24, a, -1.4, 0.3], [0.31, 0.22, b, -0.9, 0.35], [0.62, 0.34, c - 1.2, 1.6, 0.93], [1.42, 0.24, c, -1.1, 0.4], [1.72, 1.15, d, -2.2, 0.18]] as const;
  const out = new Float32Array(Math.floor(3.15 * sr));
  const wet = new Biquad(sr, 'band', 1000, 5), soft = new Biquad(sr, 'band', 3000, 0.7), wobble = new Drift(rnd, 8 / sr);
  let phase = 0;
  for (const [at, long, note, off, breath] of tries) {
    const from = Math.floor(at * sr), n = Math.floor((long + 0.08) * sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, last = long > 1;
      const hz = midiToHz(note + off * Math.exp(-t / 0.055)) * cents(wobble.next() * 22 + (last ? 26 * Math.sin(TAU * 4.6 * t) * smooth(0.35, 0.8, t) : 0));
      phase += (TAU * hz) / sr;
      if ((i & 31) === 0) wet.set(hz, 5);
      const w = rnd() * 2 - 1, env = smooth(0, 0.03, t) * (1 - smooth(long - 0.03, long + 0.07, t));
      out[from + i]! += env * ((1 - breath) * Math.sin(phase) + (0.35 + 0.8 * breath) * wet.run(w) + (0.03 + 0.1 * breath) * soft.run(w));
      if (i % SLICE === 0) yield;
    }
  }
  tail(out, sr * 0.05);
  return normalise([out], 0.7);
}

/** What a handler whistles to a dog a field away: [starts, lasts, from Hz, to Hz]. Every handler has their own; these are hers. */
const ORDERS = {
  // Falling sends him left, rising sends him right.
  'come by': [[0, 0.27, 2620, 2540], [0.3, 0.42, 1960, 1780]],
  away: [[0, 0.27, 1800, 1880], [0.3, 0.42, 2420, 2700]],
  'walk up': [[0, 0.15, 2180, 2240], [0.23, 0.17, 2180, 2260]],
  // One long note, and down he goes.
  'lie down': [[0, 0.95, 2360, 2080]],
  home: [[0, 0.13, 2050, 2050], [0.17, 0.13, 2450, 2450], [0.34, 0.6, 2750, 1850]],
} as const;
export type Order = keyof typeof ORDERS;
export const ORDER_NAMES = Object.keys(ORDERS) as Order[];
export function* order(kind: Order, sr: number, rnd: Random): Render {
  const parts = ORDERS[kind], last = parts[parts.length - 1]!;
  const out = new Float32Array(Math.floor((last[0] + last[1] + 0.12) * sr));
  const air = new Biquad(sr, 'band', 2200, 7), wobble = new Drift(rnd, 11 / sr);
  let phase = 0, hz: number = parts[0]![2];
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let k = 0;
    while (k < parts.length - 1 && t >= parts[k + 1]![0]) k++;
    const [at, long, from, to] = parts[k]!, u = clamp((t - at) / long, 0, 1);
    // A long note holds, and lets go at the end.
    const want = from + (to - from) * (long > 0.5 ? smooth(0.45, 1, u) : u);
    hz += (want - hz) * (1 - Math.exp(-1 / (sr * 0.009)));
    const now = hz * cents(wobble.next() * 14);
    phase += (TAU * now) / sr;
    if ((i & 31) === 0) air.set(now, 7);
    const env = smooth(0, 0.016, t - at) * (1 - smooth(long - 0.03, long, t - at));
    out[i] = env * (Math.sin(phase) + 0.16 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase) + 0.45 * air.run(rnd() * 2 - 1));
    if (i % SLICE === 0) yield;
  }
  tail(out, sr * 0.01);
  return normalise([out], 0.7);
}

/* ---------- room ---------- */

/** An echo that is half stone tower, half open hillside. */
export function* impulse(seconds: number, sr: number, rnd: Random): Render {
  const n = Math.floor(seconds * sr);
  const chans: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n);
    const low = new Biquad(sr, 'low', 900);
    const mid = new Biquad(sr, 'band', 1800, 0.5);
    const high = new Biquad(sr, 'high', 3800);
    const cut = new Biquad(sr, 'high', 110);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = rnd() * 2 - 1;
      const v = low.run(w) * 1.2 * Math.exp((-6.9 * t) / seconds) + mid.run(w) * Math.exp((-6.9 * t) / (seconds * 0.72)) + high.run(w) * 0.5 * Math.exp((-6.9 * t) / (seconds * 0.34));
      x[i] = cut.run(v) * smooth(0.012, 0.05, t);
      if (i % (SLICE * 2) === 0) yield;
    }
    for (let e = 0; e < 9; e++) {
      const at = Math.floor((0.009 + 0.075 * rnd() ** 1.3) * sr);
      x[at]! += (rnd() < 0.5 ? -1 : 1) * (0.9 - e * 0.07);
    }
    tail(x, sr * 0.3);
    chans.push(x);
  }
  let e = 0;
  for (const c of chans) for (let i = 0; i < n; i++) e += c[i]! * c[i]!;
  const k = 1 / Math.sqrt(e / 2);
  for (const c of chans) for (let i = 0; i < n; i++) c[i]! *= k;
  return chans;
}

export type Space = 'cave' | 'tomb' | 'alley' | 'stairs';

/**
 * What a place does to a sound made in it. The cave is long, wet and boomy; the tomb is small, close and hums low down; three
 * walls of concrete with no roof slap once, twice, three times; and a lighthouse stair is a tall pipe.
 */
export function* space(kind: Space, sr: number, rnd: Random): Render {
  const { seconds, dull, low, first, body } = ({
    cave: { seconds: 2.9, dull: 0.42, low: [[74, 5, 0.5], [131, 6, 0.4]], first: [[11, 0.5], [17, -0.42], [29, 0.4], [41, -0.33], [57, 0.24]], body: 1 },
    tomb: { seconds: 0.72, dull: 0.5, low: [[111, 9, 1], [168, 8, 0.45]], first: [[3.6, 0.7], [6.1, -0.6], [8.9, 0.5], [12.7, -0.4]], body: 0.9 },
    alley: { seconds: 0.9, dull: 0.7, low: [], first: [], body: 0.22 },
    stairs: { seconds: 2.3, dull: 0.66, low: [[96, 6, 0.3], [205, 8, 0.2]], first: [[5.2, 0.7], [9.8, -0.55], [14.1, 0.45], [21, 0.35]], body: 1 },
  } as const)[kind];
  const n = Math.floor(seconds * 1.15 * sr);
  const chans: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n);
    const under = new Biquad(sr, 'low', 420), mid = new Biquad(sr, 'band', 1250, 0.45), high = new Biquad(sr, 'high', 3000), cut = new Biquad(sr, 'high', 65);
    for (let i = 0; i < n; i++) {
      const t = i / sr, w = rnd() * 2 - 1;
      const v = under.run(w) * 1.5 * Math.exp((-6.9 * t) / seconds) + mid.run(w) * Math.exp((-6.9 * t) / (seconds * (0.5 + 0.4 * dull))) + high.run(w) * 0.6 * Math.exp((-6.9 * t) / (seconds * 0.5 * dull));
      x[i] = cut.run(v) * body * smooth(0.002, 0.004 + 0.03 * seconds, t);
      if (i % (SLICE * 2) === 0) yield;
    }
    for (const [ms, a] of first) x[Math.floor((ms / 1000) * (1 + 0.09 * c) * sr)]! += a * 2.2;
    // Front wall and back again, and between the two side walls, each time a little duller.
    if (kind === 'alley') for (const [every, keep, loud] of [[0.0405, 0.62, 3.2], [0.0268, 0.55, 2.1]] as const) {
      for (let k = 1, a = loud; k < 14; k++, a *= keep) {
        const at = Math.floor(every * k * (1 + 0.012 * c) * sr), wide = 1 + Math.floor(k * 1.6);
        for (let j = 0; j < wide * 2; j++) if (at + j < n) x[at + j]! += (a * Math.sin((Math.PI * (j + 0.5)) / (wide * 2))) / Math.sqrt(wide);
      }
    }
    for (const [hz, q, a] of low) { const ring = q / (Math.PI * hz) * 2.2; for (let i = 0; i < n; i++) x[i]! += 0.1 * a * Math.sin((TAU * hz * i) / sr + c) * Math.exp(-i / sr / (ring * 4)) * smooth(0, 0.01, i / sr); }
    tail(x, sr * 0.12);
    chans.push(x);
  }
  let e = 0;
  for (const c of chans) for (let i = 0; i < n; i++) e += c[i]! * c[i]!;
  const k = 1 / Math.sqrt(e / 2);
  for (const c of chans) for (let i = 0; i < n; i++) c[i]! *= k;
  return chans;
}

/* ---------- weather and water ---------- */

/**
 * Moving air. Not one hiss turned up and down, but big slow lumps with small quick ones inside them, each size going past in its own
 * time, and louder the bigger it is.
 */
export function* air(seconds: number, sr: number, rnd: Random): Render {
  const over = Math.floor(sr * 2), n = Math.floor(seconds * sr) + over;
  const chans = [new Float32Array(n), new Float32Array(n)];
  for (let hz = 62, k = 0; hz < 5200; hz *= 1.95, k++) {
    const amp = 0.62 ** k, rate = 0.16 * 1.62 ** k;
    // Large eddies reach both ears together. Small ones do not.
    const both = new Float32Array(Math.ceil(n / 32) + 1), shared = new Drift(rnd, (rate * 32) / sr);
    for (let i = 0; i < both.length; i++) both[i] = shared.next();
    for (const x of chans) {
      const f = new Biquad(sr, 'band', hz, 0.75), pink = new Pink(rnd), own = new Drift(rnd, (rate * 32) / sr), mix = Math.max(0.15, 0.85 - 0.12 * k);
      let e = 0, to = 0;
      for (let i = 0; i < n; i++) {
        if ((i & 31) === 0) { const v = both[i >> 5]! * mix + own.next() * (1 - mix); to = Math.exp(1.05 * v) * 0.8; }
        e += (to - e) * 0.03;
        x[i]! += f.run(pink.next()) * e * amp * 1.6;
        if (i % (SLICE * 4) === 0) yield;
      }
    }
  }
  return normalise(chans.map((x) => loopable(x, over)), 0.8);
}

export type Shower = 'rain-soft' | 'rain-water' | 'hood';
/** Rain by what it lands on: turf, open water, and the hood of a coat with somebody's ears inside it. */
export function* shower(kind: Shower, seconds: number, sr: number, rnd: Random): Render {
  const over = Math.floor(sr * 0.8), n = Math.floor(seconds * sr) + over;
  const chans: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n), any = () => rnd() * (n / sr - 0.1);
    if (kind !== 'hood') {
      const a = new Biquad(sr, 'band', kind === 'rain-soft' ? 1500 : 2700, 0.35), b = new Biquad(sr, 'low', kind === 'rain-soft' ? 3600 : 5600, 0.6);
      for (let i = 0; i < n; i++) { x[i] = b.run(a.run(rnd() * 2 - 1)) * (kind === 'rain-soft' ? 0.5 : 0.34); if (i % (SLICE * 4) === 0) yield; }
    }
    if (kind === 'rain-soft') for (let d = 0; d < seconds * 260; d++) { burst(x, sr, rnd, any(), 420 + 1900 * rnd() ** 1.5, 1.2, 0.003 + 0.006 * rnd(), 0.2 + 0.7 * rnd() ** 4, 0.0015); if (d % 60 === 0) yield; }
    else if (kind === 'rain-water') for (let d = 0; d < seconds * 210; d++) { const big = rnd() ** 4; bubble(x, sr, any(), 3900 - 2600 * big - 900 * rnd(), 0.004 + 0.012 * big, 0.12 + 0.5 * big); if (d % 60 === 0) yield; }
    else for (let d = 0; d < seconds * 21; d++) {
      const at = any(), hard = 0.25 + 0.75 * rnd() ** 2.5;
      burst(x, sr, rnd, at, 340 + 520 * rnd(), 1.4, 0.009, 1.6 * hard, 0.0012); burst(x, sr, rnd, at, 1900 + 1200 * rnd(), 1.2, 0.003, 0.5 * hard);
      if (d % 40 === 0) yield;
    }
    chans.push(loopable(x, over));
    yield;
  }
  return normalise(chans, 0.8);
}

/** A small stream among stones: air going under and coming up again, each time round the same few hollows, and only a little hiss over it. */
export function* brook(seconds: number, sr: number, rnd: Random): Render {
  const over = Math.floor(sr * 0.9), n = Math.floor(seconds * sr) + over;
  // Every hollow has its own size, and so its own note. Both ears hear all of them, some nearer one than the other.
  const hollows = Array.from({ length: 11 }, () => ({ hz: 430 * 5 ** rnd(), lean: 0.25 + 0.5 * rnd(), beat: 1.4 + 3.4 * rnd() }));
  const chans = [new Float32Array(n), new Float32Array(n)];
  for (const x of chans) {
    const a = new Biquad(sr, 'band', 1250, 0.4), b = new Biquad(sr, 'low', 3300, 0.6), swell = new Drift(rnd, 5 / sr);
    for (let i = 0; i < n; i++) { x[i] = b.run(a.run(rnd() * 2 - 1)) * 0.2 * (1 + 0.3 * swell.next()); if (i % (SLICE * 4) === 0) yield; }
  }
  for (const h of hollows) for (let t = rnd() * 0.3; t < n / sr - 0.2;) {
    // They come in runs of three or four, going up as the hollow fills.
    const run = 2 + Math.floor(3 * rnd()), loud = 0.12 + 0.5 * rnd() ** 2;
    for (let k = 0; k < run; k++, t += 0.03 + 0.06 * rnd()) {
      if (t > n / sr - 0.2) break;
      const hz = h.hz * (1 + 0.07 * k) * (0.92 + 0.16 * rnd()), decay = 0.008 + 9 / hz, amp = loud * (1 - 0.15 * k);
      bubble(chans[0]!, sr, t, hz, decay, amp * h.lean); bubble(chans[1]!, sr, t, hz, decay, amp * (1 - h.lean));
    }
    t += (-Math.log(1 - 0.98 * rnd()) / h.beat) * 0.8;
    yield;
  }
  return normalise(chans.map((x) => loopable(x, over)), 0.8);
}

/** Water meeting something that will not move: a thump you feel, a wall of white, and what went up coming down again. */
export function* breaker(sr: number, rnd: Random, size: number): Render {
  const seconds = 3.6 + 1.6 * size, n = Math.floor(seconds * sr), hit = 0.5 + 0.3 * rnd();
  const chans: Float32Array[] = [];
  const hz = 58 - 14 * size;
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n), pink = new Pink(rnd);
    const white = new Biquad(sr, 'low', 800, 0.5), suck = new Biquad(sr, 'band', 420, 0.8), spray = new Biquad(sr, 'band', 2500, 0.5), roll = new Drift(rnd, 9 / sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, u = t - hit - 0.012 * c, w = pink.next();
      const up = u > 0 ? Math.min(1, u / 0.03) * Math.exp(-u / (0.42 + 0.3 * size)) : 0.22 * smooth(-0.5, 0, u) ** 2;
      const down = smooth(0.35, 0.8, u) * Math.exp(-Math.max(0, u - 0.8) / 0.5), back = smooth(0.9, 1.6, u) * (1 - smooth(1.9, 2.9, u));
      if ((i & 63) === 0) { white.set(300 + 2900 * up, 0.5); suck.set(520 - 240 * smooth(0.9, 2.6, u), 1.1); }
      x[i] = white.run(w) * up * (1 + 0.3 * roll.next()) + spray.run(w) * down * 0.3 + suck.run(w) * back * 0.32 + (u > 0 ? Math.sin(TAU * hz * u * (1 + 0.25 * Math.exp(-u / 0.05))) * Math.exp(-u / 0.16) * (0.35 + 0.4 * size) * Math.min(1, u / 0.006) : 0);
      if (i % (SLICE * 2) === 0) yield;
    }
    for (let d = 0; d < 70 + 90 * size; d++) { burst(x, sr, rnd, hit + 0.4 + 1.5 * rnd() ** 1.3, 1100 + 2600 * rnd(), 2, 0.003, 0.05 + 0.16 * rnd() ** 2); if (d % 60 === 0) yield; }
    for (let i = 0; i < 400; i++) x[i]! *= i / 400;
    tail(x, sr * 0.5);
    chans.push(x);
  }
  return normalise(chans, 0.8);
}

/** A low room with a boarded floor and a dresser full of plates: over almost as soon as it has begun. */
export function* parlour(sr: number, rnd: Random): Render {
  const n = Math.floor(0.42 * sr);
  const chans: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n);
    const body = new Biquad(sr, 'band', 620, 0.4), top = new Biquad(sr, 'band', 2400, 0.6), cut = new Biquad(sr, 'high', 140);
    for (let i = 0; i < n; i++) {
      const t = i / sr, w = rnd() * 2 - 1;
      x[i] = cut.run(body.run(w) * Math.exp(-t / 0.055) + top.run(w) * 0.55 * Math.exp(-t / 0.03)) * smooth(0.003, 0.014, t);
      if (i % (SLICE * 2) === 0) yield;
    }
    // Two walls, the ceiling, the other two walls.
    for (const [ms, a] of [[4.1, 0.75], [6.8, -0.6], [9.7, 0.5], [13.9, -0.4], [19.3, 0.28]] as const) x[Math.floor((ms / 1000) * (1 + 0.13 * c) * sr)]! += a;
    tail(x, sr * 0.08);
    chans.push(x);
  }
  let e = 0;
  for (const c of chans) for (let i = 0; i < n; i++) e += c[i]! * c[i]!;
  const k = 1 / Math.sqrt(e / 2);
  for (const c of chans) for (let i = 0; i < n; i++) c[i]! *= k;
  return chans;
}

/** People talking a little way off. No words: only the tune that words go to. */
export function* murmur(seconds: number, sr: number, rnd: Random): Render {
  const over = 0.8, out = new Float32Array(Math.floor((seconds + over) * sr));
  const vowels = [[700, 1150], [480, 1750], [320, 2150], [500, 900], [350, 800], [560, 1450]] as const;
  for (let who = 0; who < 7; who++) {
    const f = [108, 196, 128, 214, 118, 262, 186][who]!, loud = 0.5 + 0.5 * rnd();
    let t = rnd() * 1.4;
    while (t < seconds + over - 0.4) {
      const words = 4 + Math.floor(rnd() * 7), asks = rnd() < 0.3;
      for (let k = 0; k < words && t < seconds + over - 0.35; k++) {
        const u0 = k / words, stress = rnd() < 0.35 ? 1.25 : 0.85, long = (0.11 + 0.09 * rnd()) * stress;
        const a = vowels[Math.floor(rnd() * 6)]!, b = vowels[Math.floor(rnd() * 6)]!;
        const pitch = f * (1.12 - 0.22 * u0 + (asks && k === words - 1 ? 0.35 : 0)) * (0.9 + 0.12 * stress);
        yield* cry(out, sr, rnd, t, {
          seconds: long, rough: 0.12, breath: 0.12, slope: 1.05, hz: (u) => pitch * (1.04 - 0.08 * u), env: (u) => bump(u, 0.3, 0.45),
          throat: (u) => [[a[0] + (b[0] - a[0]) * u, 110, 1], [a[1] + (b[1] - a[1]) * u, 170, 0.5], [2700, 300, 0.12]],
        }, loud * stress);
        if (rnd() < 0.4) burst(out, sr, rnd, t + long, 2600 + 1800 * rnd(), 1, 0.012, 0.12 * loud);
        t += long * (0.95 + 0.25 * rnd());
      }
      t += 0.5 + 2 * rnd();
    }
  }
  return normalise([loopable(out, Math.floor(over * sr))], 0.8);
}

export type Loop = 'noise' | 'surf' | 'rain' | 'fire';
export function* loop(kind: Loop, seconds: number, sr: number, rnd: Random): Render {
  const over = Math.floor(sr * 1.2);
  const n = Math.floor(seconds * sr) + over;
  const chans: Float32Array[] = [];
  const width = kind === 'fire' ? 1 : 2;
  for (let c = 0; c < width; c++) {
    const x = new Float32Array(n);
    const pink = new Pink(rnd);
    if (kind === 'noise') {
      for (let i = 0; i < n; i++) { x[i] = pink.next(); if (i % (SLICE * 4) === 0) yield; }
    } else if (kind === 'surf') {
      // The far roar: many breaking waves heard as one, rising and falling out of step.
      const body = new Biquad(sr, 'low', 420, 0.6);
      const hiss = new Biquad(sr, 'band', 1500, 0.4);
      const a = new Drift(rnd, 0.22 / sr), b = new Drift(rnd, 0.35 / sr);
      for (let i = 0; i < n; i++) {
        const w = pink.next();
        x[i] = body.run(w) * (0.8 + 0.35 * a.next()) + hiss.run(w) * (0.22 + 0.17 * b.next());
        if (i % (SLICE * 2) === 0) yield;
      }
    } else if (kind === 'rain') {
      const bed = new Biquad(sr, 'high', 1800, 0.6);
      const soft = new Biquad(sr, 'low', 7500, 0.6);
      for (let i = 0; i < n; i++) { x[i] = soft.run(bed.run(rnd() * 2 - 1)) * 0.16; if (i % (SLICE * 4) === 0) yield; }
      for (let d = 0; d < seconds * 130; d++) {
        const v = rnd() ** 3;
        burst(x, sr, rnd, rnd() * (seconds + 1), 900 + rnd() * 4500, 3, 0.002 + 0.006 * rnd(), 0.35 + 1.6 * v);
        if (d % 60 === 0) yield;
      }
    } else {
      const low = new Biquad(sr, 'band', 210, 0.6);
      const flap = new Drift(rnd, 7 / sr);
      for (let i = 0; i < n; i++) { x[i] = low.run(pink.next()) * (0.55 + 0.35 * flap.next()); if (i % (SLICE * 4) === 0) yield; }
      for (let d = 0; d < seconds * 11; d++) burst(x, sr, rnd, rnd() * (seconds + 1), 700 + 3600 * rnd(), 2, 0.001 + 0.005 * rnd(), 0.3 + 2.4 * rnd() ** 4);
    }
    chans.push(loopable(x, over));
    yield;
  }
  return normalise(chans, 0.8);
}

/** One wave: it gathers, breaks, and drags the shingle back. */
export function* wave(sr: number, rnd: Random, size: number): Render {
  const seconds = 5 + size * 2.5;
  const n = Math.floor(seconds * sr);
  const crash = 1.1 + 0.9 * rnd() + size * 0.5;
  const chans: Float32Array[] = [];
  const from = rnd() < 0.5 ? -1 : 1;
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n);
    const pink = new Pink(rnd);
    const low = new Biquad(sr, 'low', 300, 0.7);
    const foam = new Biquad(sr, 'low', 2000, 0.5);
    const hiss = new Biquad(sr, 'high', 2600, 0.5);
    const lag = (c ? 1 : -1) * from * 0.16;
    for (let i = 0; i < n; i++) {
      const t = i / sr - lag;
      const rise = smooth(0, crash, t) ** 2;
      const brk = t < crash ? rise * 0.45 : 0.45 + 0.55 * smooth(crash, crash + 0.18, t);
      const env = brk * (t < crash ? 1 : Math.exp(-(t - crash) / (0.9 + size * 0.7)));
      const drag = smooth(crash + 0.7, crash + 1.7, t) * (1 - smooth(crash + 1.9, seconds - 0.2, t));
      if ((i & 63) === 0) foam.set(350 + 2900 * env, 0.5);
      const w = pink.next();
      const white = rnd() * 2 - 1;
      x[i] = foam.run(w) * env + low.run(w) * env * size * 1.3 + hiss.run(white) * (0.045 * env + 0.03 * drag * (0.7 + 0.3 * rnd()));
      if (i % (SLICE * 2) === 0) yield;
    }
    // Pebbles knocking as the water leaves.
    for (let d = 0; d < 34; d++) burst(x, sr, rnd, crash + 0.9 + rnd() * 1.8, 1700 + 2600 * rnd(), 9, 0.004 + 0.004 * rnd(), 0.05 + 0.3 * rnd() ** 2);
    for (let i = 0; i < 400; i++) x[i]! *= i / 400;
    tail(x, sr * 0.8);
    chans.push(x);
  }
  return normalise(chans, 0.8);
}

export function* thunder(sr: number, rnd: Random, near: boolean): Render {
  const seconds = near ? 6.5 : 8;
  const n = Math.floor(seconds * sr);
  const claps = Array.from({ length: near ? 7 : 9 }, (_, i) => ({ t: i === 0 ? 0.03 : rnd() ** 1.4 * 3.4, a: i === 0 ? 1 : 0.25 + 0.6 * rnd(), d: 0.25 + 0.9 * rnd() }));
  const chans: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n);
    const pink = new Pink(rnd);
    const low = new Biquad(sr, 'low', near ? 190 : 105, 0.8);
    const lower = new Biquad(sr, 'low', near ? 900 : 260, 0.5);
    const cut = new Biquad(sr, 'high', 32, 0.7), middle = new Biquad(sr, 'band', 560, 0.6);
    const roll = new Drift(rnd, 5.5 / sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let env = 0;
      for (const k of claps) if (t > k.t) env += k.a * Math.exp(-(t - k.t) / k.d) * Math.min(1, (t - k.t) / (near ? 0.004 : 0.07));
      const v = pink.next();
      if ((i & 63) === 0) lower.set((near ? 260 : 120) + (near ? 3600 : 260) * Math.exp(-t / 0.28), 0.5);
      // Far off there is hardly any of its middle left, but hardly any is what a small speaker needs.
      x[i] = cut.run((low.run(v) * 3 + lower.run(v) * 0.8 + (near ? 0 : middle.run(v) * 0.55)) * env * (1 + 0.45 * roll.next()));
      if (i % SLICE === 0) yield;
    }
    if (near) for (let d = 0; d < 26; d++) burst(x, sr, rnd, 0.01 + 0.35 * rnd() ** 2, 1400 + 3200 * rnd(), 0.8, 0.004 + 0.012 * rnd(), 1.4 * rnd());
    tail(x, sr * 1.5);
    chans.push(x);
  }
  // Rounded off the way air rounds off a loud thing.
  normalise(chans, 1.6);
  for (const c of chans) for (let i = 0; i < n; i++) c[i] = Math.tanh(c[i]!);
  return normalise(chans, 0.9);
}

/* ---------- animals ---------- */

interface Cry {
  seconds: number;
  /** Pitch in Hz over 0..1 of the call. */
  hz(u: number): number;
  /** Loudness over 0..1. */
  env(u: number): number;
  /** Throat resonances; may move through the call. */
  throat(u: number): Peaks;
  /** 0 clear .. 1 hoarse. */
  rough: number;
  breath: number;
  slope: number;
}

/** Anything with a throat: a buzzing source through moving resonances. */
function* cry(out: Float32Array, sr: number, rnd: Random, at: number, c: Cry, level = 1): Generator<void> {
  const start = Math.floor(at * sr);
  const n = Math.min(out.length - start, Math.floor(c.seconds * sr));
  const block = 48;
  const amp = new Float64Array(61);
  const step = new Float64Array(61);
  const jitter = new Drift(rnd, 70 / sr * block);
  const growl = new Drift(rnd, 45 / sr);
  const air = new Biquad(sr, 'band', 1500, 0.8);
  let phase = 0;
  for (let i = 0; i < n; i += block) {
    const u = i / n;
    const hz = c.hz(u) * (1 + 0.035 * c.rough * jitter.next());
    const count = Math.min(60, Math.floor((sr * 0.42) / hz));
    const peaks = c.throat(u);
    const e = c.env(u) * level;
    for (let k = 1; k <= 60; k++) {
      let v = 0;
      if (k <= count) {
        v = 0.03;
        for (const [f, w, g] of peaks) v += g / (1 + ((hz * k - f) / w) ** 2);
        v *= e / k ** c.slope;
      }
      step[k] = (v - amp[k]!) / block;
    }
    air.set(peaks[0]![0] * 1.6, 0.8);
    const dp = (TAU * hz) / sr;
    for (let j = 0; j < block && i + j < n; j++) {
      phase += dp;
      const c2 = 2 * Math.cos(phase);
      let s0 = 0, s1 = Math.sin(phase), sum = 0;
      for (let k = 1; k <= 60; k++) {
        const a = (amp[k]! += step[k]!);
        if (k <= count) { sum += a * s1; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2; }
      }
      const g = growl.next();
      out[start + i + j]! += sum * (1 - c.rough * 0.7 * Math.abs(g)) + air.run(rnd() * 2 - 1) * c.breath * e;
    }
    if (((i / block) & 31) === 31) yield;
  }
}

const bump = (u: number, attack: number, release: number) => smooth(0, attack, u) * (1 - smooth(1 - release, 1, u));

export type Animal =
  | 'bark' | 'yip' | 'whine' | 'howl' | 'pant' | 'gull' | 'gullfar' | 'lark' | 'sheep' | 'lamb' | 'seal' | 'puffin' | 'gannet'
  | 'wader' | 'curlew' | 'dolphin' | 'whale' | 'corncrake' | 'raven' | 'wings' | 'swan'
  | 'whinny' | 'nicker' | 'snort' | 'huff' | 'stag' | 'deer' | 'goat' | 'fox' | 'eagle' | 'owl' | 'cheer' | 'ohh' | 'whoop' | 'robin' | 'finch' | 'pigeon' | 'puca' | 'puca-laugh' | 'laugh' | 'pipit' | 'wren' | 'blackbird' | 'snipe' | 'jackdaw' | 'bee' | 'breath-in' | 'breath-out';

export function* animal(kind: Animal, sr: number, rnd: Random): Render {
  const v = (spread: number) => 1 + (rnd() * 2 - 1) * spread;
  const make = (s: number) => new Float32Array(Math.floor(s * sr));
  let out: Float32Array;
  switch (kind) {
    case 'bark': case 'yip': {
      const small = kind === 'yip';
      const pups = small ? 2 : rnd() < 0.5 ? 1 : 2;
      out = make(0.95);
      for (let b = 0; b < pups; b++) {
        const base = (small ? 470 : 330) * v(0.07);
        const size = small ? 1.12 : 1;
        yield* cry(out, sr, rnd, 0.01 + b * (small ? 0.21 : 0.29), {
          seconds: (small ? 0.13 : 0.19) * v(0.12), rough: small ? 0.45 : 0.75, breath: 0.35, slope: 0.35,
          hz: (u) => base * (0.72 + 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 0.8 - 0.25 * u),
          env: (u) => Math.min(1, u / 0.06) * (1 - u) ** 1.1,
          // The jaw snaps open and shut: "wuh-oof".
          throat: (u) => { const o = Math.sin(Math.PI * Math.min(1, u * 1.15)); return [[(480 + 620 * o) * size, 150, 1], [(1150 + 650 * o) * size, 220, 0.75], [2900 * size, 500, 0.28]]; },
        }, b ? 0.8 : 1);
      }
      break;
    }
    case 'whine': {
      out = make(1.1);
      const f = 780 * v(0.1);
      yield* cry(out, sr, rnd, 0.01, {
        seconds: 0.95, rough: 0.12, breath: 0.08, slope: 1.6,
        hz: (u) => f * (1 + 0.35 * Math.sin(Math.PI * u) ** 1.4 - 0.12 * u + 0.012 * Math.sin(u * 60)), env: (u) => bump(u, 0.25, 0.4),
        throat: () => [[900, 400, 1], [2100, 500, 0.3]],
      });
      break;
    }
    case 'howl': {
      out = make(3.4);
      const f = 440 * v(0.006);
      yield* cry(out, sr, rnd, 0.02, {
        seconds: 3.2, rough: 0.1, breath: 0.05, slope: 1.35,
        hz: (u) => f * (0.68 + 0.32 * smooth(0, 0.2, u) - 0.2 * smooth(0.72, 1, u)) * (1 + 0.007 * Math.sin(u * 95) * smooth(0.3, 0.6, u)),
        env: (u) => bump(u, 0.16, 0.35),
        throat: (u) => [[480 + 140 * Math.sin(Math.PI * u), 170, 1], [980, 220, 0.4], [2500, 500, 0.07]],
      });
      break;
    }
    case 'pant': {
      out = make(2);
      for (let b = 0; b < 7; b++) {
        const f = new Biquad(sr, 'band', b % 2 ? 1500 : 2300, 1.1);
        const s = Math.floor((0.02 + b * 0.27) * sr), n = Math.floor(0.2 * sr);
        for (let i = 0; i < n; i++) out[s + i]! += f.run(rnd() * 2 - 1) * Math.sin((Math.PI * i) / n) ** 1.6 * (b % 2 ? 1 : 0.6);
      }
      break;
    }
    case 'gull': case 'gullfar': {
      const calls = kind === 'gull' ? 4 + Math.floor(rnd() * 3) : 2;
      out = make(calls * 0.42 + 0.9);
      const f = 1050 * v(0.12);
      for (let k = 0; k < calls; k++) {
        const long = kind === 'gullfar' ? 0.62 : k === 0 ? 0.6 : 0.3;
        yield* cry(out, sr, rnd, 0.01 + (kind === 'gullfar' ? k * 0.8 : k === 0 ? 0 : 0.28 + k * 0.38), {
          seconds: long * v(0.1), rough: 0.35, breath: 0.12, slope: 0.7,
          hz: (u) => f * (0.78 + 0.42 * smooth(0, 0.18, u) - 0.36 * smooth(0.35, 1, u)), env: (u) => bump(u, 0.08, 0.5),
          throat: (u) => [[1700 - 300 * u, 420, 1], [3300, 600, 0.5]],
        }, 1 - k * 0.09);
      }
      break;
    }
    case 'lark': {
      // A minute of skylark is thousands of tiny notes. Five seconds of it, looped with gaps, will do.
      out = make(6);
      let t = 0.05, phase = 0;
      const speak = 2900 * v(0.05);
      while (t < 5.7) {
        const kindOf = rnd(), reps = 2 + Math.floor(rnd() * 5), len = 0.035 + rnd() * 0.05;
        const from = speak * (0.8 + rnd() * 0.75), to = from * (0.72 + rnd() * 0.65);
        for (let r = 0; r < reps && t < 5.7; r++) {
          const s = Math.floor(t * sr), n = Math.floor(len * sr);
          for (let i = 0; i < n; i++) {
            const u = i / n;
            phase += (TAU * (from + (to - from) * (kindOf < 0.5 ? u : Math.sin(Math.PI * u)))) / sr;
            out[s + i]! += Math.sin(phase) * Math.sin(Math.PI * u) ** 0.8 * (0.5 + 0.5 * smooth(0, 1, t));
          }
          t += len * (1.15 + rnd() * 0.2);
        }
        yield;
      }
      break;
    }
    case 'sheep': case 'lamb': {
      const lamb = kind === 'lamb';
      out = make(1.3);
      const f = (lamb ? 330 : 175) * v(0.1), beat = (lamb ? 9 : 7) * TAU;
      yield* cry(out, sr, rnd, 0.01, {
        seconds: lamb ? 0.75 : 1.1, rough: 0.35, breath: 0.06, slope: 0.55,
        hz: (u) => f * (1 + 0.1 * Math.sin(Math.PI * u) - 0.1 * u) * (1 + 0.045 * Math.sin(u * beat)),
        env: (u) => bump(u, 0.12, 0.3) * (0.68 + 0.32 * Math.sin(u * beat)),
        throat: (u) => { const o = smooth(0.05, 0.22, u); return [[420 + 260 * o, 130, 1], [1000 + 750 * o, 200, 0.8], [2600, 350, 0.45]]; },
      });
      break;
    }
    case 'seal': {
      out = make(2.6);
      const f = 215 * v(0.15);
      yield* cry(out, sr, rnd, 0.02, {
        seconds: 2.3 * v(0.1), rough: 0.3, breath: 0.1, slope: 0.9,
        hz: (u) => f * (0.8 + 0.55 * Math.sin(Math.PI * u ** 0.8) - 0.1 * u), env: (u) => bump(u, 0.2, 0.45),
        throat: (u) => [[380 + 260 * Math.sin(Math.PI * u), 120, 1], [900, 200, 0.4], [2200, 400, 0.06]],
      });
      break;
    }
    case 'puffin': {
      out = make(1.9);
      const f = 125 * v(0.1);
      yield* cry(out, sr, rnd, 0.01, {
        seconds: 1.6, rough: 0.55, breath: 0.1, slope: 0.5,
        hz: (u) => f * (1 + 0.35 * Math.sin(Math.PI * u)), env: (u) => bump(u, 0.15, 0.4) * (0.75 + 0.25 * Math.sin(u * 22)),
        throat: (u) => [[430 + 170 * Math.sin(Math.PI * u), 110, 1], [1150, 200, 0.35]],
      });
      break;
    }
    case 'gannet': case 'raven': case 'corncrake': {
      const g = kind === 'gannet', crake = kind === 'corncrake';
      const reps = g ? 4 : crake ? 6 : 2;
      out = make(reps * 0.42 + 0.4);
      const f = (g ? 260 : crake ? 95 : 165) * v(0.08);
      for (let r = 0; r < reps; r++) {
        yield* cry(out, sr, rnd, 0.01 + r * (g ? 0.27 : crake ? (r % 2 ? 0.4 : 0.42) : 0.42), {
          seconds: g ? 0.19 : crake ? 0.2 : 0.3, rough: 0.9, breath: crake ? 0.25 : 0.5, slope: 0.2,
          hz: (u) => f * (1.08 - 0.16 * u), env: (u) => bump(u, 0.08, 0.35) * (crake ? 0.55 + 0.45 * Math.sin(u * TAU * 9) : 1),
          throat: () => (crake ? [[3300, 700, 1], [4600, 700, 0.6]] : g ? [[1100, 260, 1], [2400, 500, 0.5]] : [[950, 200, 1], [1500, 260, 0.6]]),
        }, 0.8 + 0.2 * rnd());
      }
      break;
    }
    // A whooper: a bugle with a cold, two or three notes, and the second one higher.
    case 'swan': {
      const reps = 2 + Math.floor(2 * rnd()), f = 560 * v(0.07);
      out = make(reps * 0.36 + 0.5);
      for (let r = 0; r < reps; r++) {
        const up = r === 1 ? 1.16 : r ? 1.1 : 1;
        yield* cry(out, sr, rnd, 0.01 + r * 0.34, {
          seconds: 0.27 * v(0.12), rough: 0.12, breath: 0.09, slope: 0.7,
          hz: (u) => f * up * (0.9 + 0.13 * smooth(0, 0.18, u) - 0.05 * smooth(0.7, 1, u)), env: (u) => bump(u, 0.12, 0.35) * (r ? 1 : 0.8),
          throat: () => [[640, 160, 1], [1350, 260, 0.7], [2500, 500, 0.22]],
        });
      }
      break;
    }
    case 'wader': case 'curlew': {
      const cur = kind === 'curlew';
      out = make(cur ? 2.9 : 1.7);
      const reps = cur ? 8 : 6;
      let t = 0.02;
      for (let r = 0; r < reps; r++) {
        const len = cur ? 0.34 - r * 0.02 : 0.13;
        const f = (cur ? 1250 + r * 70 : 2650) * v(0.03);
        yield* cry(out, sr, rnd, t, {
          seconds: len, rough: 0.05, breath: 0.03, slope: 2.6,
          hz: (u) => f * (cur ? 0.78 + 0.45 * smooth(0.1, 0.95, u) : 0.86 + 0.2 * Math.sin(Math.PI * u)), env: (u) => bump(u, 0.15, 0.35),
          throat: () => [[f, 900, 1]],
        }, cur ? 0.5 + 0.5 * smooth(0, 4, r) : 1 - r * 0.1);
        t += len * (cur ? 0.98 : 1.5);
      }
      break;
    }
    case 'dolphin': {
      out = make(1.5);
      for (let k = 0; k < 3; k++) {
        const f = 3200 * v(0.25), d = 0.2 + 0.2 * rnd();
        yield* cry(out, sr, rnd, 0.02 + k * 0.4, { seconds: d, rough: 0, breath: 0.01, slope: 3, hz: (u) => f * (1 + 0.6 * u), env: (u) => bump(u, 0.2, 0.4) * 0.6, throat: () => [[4000, 3000, 1]] });
      }
      for (let k = 0; k < 40; k++) burst(out, sr, rnd, 0.7 + k * 0.014 * (1 + k * 0.006), 6500, 1.5, 0.0009, 0.5);
      break;
    }
    case 'whale': {
      out = make(6.5);
      const f = 146.8 * v(0.03);
      const up = rnd() < 0.5;
      yield* cry(out, sr, rnd, 0.05, {
        seconds: 6.2, rough: 0.06, breath: 0.015, slope: 1.1,
        hz: (u) => f * (up ? 0.75 + 0.75 * smooth(0.15, 0.6, u) - 0.25 * smooth(0.7, 1, u) : 1.5 - 0.75 * smooth(0.2, 0.8, u)) * (1 + 0.01 * Math.sin(u * 48)),
        env: (u) => bump(u, 0.25, 0.4), throat: (u) => [[320 + 260 * Math.sin(Math.PI * u), 160, 1], [900, 260, 0.25]],
      });
      break;
    }
    case 'puca': {
      // What a whinny would be if the hill did it.
      out = make(3.2);
      const f = 300 * v(0.05), shake = 7.5;
      yield* cry(out, sr, rnd, 0.02, {
        seconds: 2.2, rough: 0.95, breath: 0.25, slope: 0.35,
        hz: (u) => f * (0.45 + 0.75 * smooth(0, 0.16, u) - 0.78 * smooth(0.3, 1, u)) * (1 + 0.09 * smooth(0.15, 0.35, u) * Math.sin(TAU * shake * 2.2 * u)),
        env: (u) => bump(u, 0.07, 0.35) * (1 - 0.45 * smooth(0.2, 0.4, u) * (0.5 + 0.5 * Math.sin(TAU * shake * 2.2 * u + 1.2))),
        throat: (u) => [[720 - 280 * u, 200, 1], [1500 - 400 * u, 300, 0.7], [2600, 500, 0.3]],
      });
      yield* cry(out, sr, rnd, 0, { seconds: 3, rough: 1, breath: 0.12, slope: 0.3, hz: (u) => 47 + 16 * Math.sin(Math.PI * u) + 3 * Math.sin(u * 40), env: (u) => bump(u, 0.15, 0.5) * 0.9, throat: () => [[210, 90, 1], [520, 140, 0.7], [1100, 260, 0.35]] }, 0.7);
      break;
    }
    case 'puca-laugh': {
      out = make(2.6);
      for (let k = 0; k < 9; k++) {
        const u0 = k / 8;
        yield* cry(out, sr, rnd, 0.02 + k * 0.185 * (1 + 0.25 * u0), {
          seconds: 0.15, rough: 0.7, breath: 0.35, slope: 0.4, hz: (u) => (430 - 210 * u0) * (1.12 - 0.35 * u) * v(0.02), env: (u) => bump(u, 0.12, 0.5),
          throat: () => [[820 - 240 * u0, 220, 1], [1750 - 300 * u0, 320, 0.7], [2900, 500, 0.3]],
        }, 1 - 0.55 * u0);
      }
      break;
    }
    // Somebody at their own door who was not expecting this.
    case 'laugh': {
      const f = (rnd() < 0.5 ? 165 : 270) * v(0.1), size = f > 220 ? 1.14 : 1, n = 6 + Math.floor(3 * rnd());
      out = make(0.25 + n * 0.2);
      let t = 0.01;
      for (let k = 0; k < n; k++) {
        const u0 = k / (n - 1), long = (k ? 0.13 : 0.2) * v(0.1);
        yield* cry(out, sr, rnd, t, {
          seconds: long, rough: 0.16, breath: 0.32, slope: 0.85, hz: (u) => f * (1.55 - 0.55 * u0) * (1.08 - 0.2 * u), env: (u) => bump(u, 0.16, 0.5),
          throat: () => [[(700 - 120 * u0) * size, 130, 1], [(1220 - 80 * u0) * size, 170, 0.6], [2650 * size, 320, 0.16]],
        }, 1 - 0.5 * u0);
        t += long + 0.045 * v(0.25) * (1 + u0);
      }
      break;
    }
    case 'whinny': {
      // Up like a trumpet, down like laughter, and it runs out of breath in the chest.
      out = make(2.6);
      const f = 780 * v(0.09), shake = 11.5 * v(0.08), long = 1.75 * v(0.1);
      yield* cry(out, sr, rnd, 0.02, {
        seconds: long, rough: 0.5, breath: 0.14, slope: 0.6,
        hz: (u) => f * (0.62 + 0.55 * smooth(0, 0.13, u) - 0.72 * smooth(0.22, 1, u)) * (1 + 0.075 * smooth(0.12, 0.3, u) * Math.sin(TAU * shake * long * u)),
        env: (u) => bump(u, 0.05, 0.3) * (1 - 0.42 * smooth(0.15, 0.4, u) * (0.5 + 0.5 * Math.sin(TAU * shake * long * u + 1.2))),
        throat: (u) => [[1250 - 450 * u, 330, 1], [2350 - 500 * u, 420, 0.6], [3600, 600, 0.22]],
      });
      for (let k = 0; k < 4; k++) yield* cry(out, sr, rnd, long - 0.02 + k * 0.115, { seconds: 0.1, rough: 0.6, breath: 0.3, slope: 0.6, hz: () => 175 - 12 * k, env: (u) => bump(u, 0.2, 0.5), throat: () => [[480, 150, 1], [1150, 260, 0.4]] }, 0.5 - 0.1 * k);
      break;
    }
    case 'nicker': {
      out = make(1.4);
      const pulses = 8 + Math.floor(rnd() * 4), f = 118 * v(0.1);
      for (let k = 0; k < pulses; k++) {
        const u0 = k / pulses;
        yield* cry(out, sr, rnd, 0.02 + k * 0.098, { seconds: 0.092, rough: 0.55, breath: 0.35, slope: 0.7, hz: () => f * (1 + 0.5 * Math.sin(Math.PI * u0)), env: (u) => bump(u, 0.25, 0.5), throat: () => [[360 + 180 * Math.sin(Math.PI * u0), 130, 1], [1050, 240, 0.45], [2300, 400, 0.1]] }, 0.35 + 0.65 * Math.sin(Math.PI * (u0 * 0.85 + 0.1)));
      }
      break;
    }
    case 'snort': case 'huff': {
      const snort = kind === 'snort';
      const seconds = snort ? 0.95 * v(0.15) : 0.26;
      out = make(seconds + 0.08);
      const low = new Biquad(sr, 'band', 700, 0.7), high = new Biquad(sr, 'band', 2300, 0.6);
      const n = Math.floor(seconds * sr);
      let lips = 0;
      for (let i = 0; i < n; i++) {
        const u = i / n, w = rnd() * 2 - 1;
        // Soft lips flapping, slower as the air gives out.
        lips += (TAU * (31 - 13 * u)) / sr;
        const flap = snort ? 0.25 + 0.75 * Math.max(0, Math.sin(lips)) ** 2 : 1;
        out[i] = (low.run(w) + (snort ? 0.55 : 0.35) * high.run(w)) * flap * (snort ? Math.min(1, u / 0.05) * (1 - u) ** 1.3 : Math.sin(Math.PI * u ** 0.6) ** 1.5);
        if (i % (SLICE * 2) === 0) yield;
      }
      break;
    }
    case 'stag': {
      // The rut: a groan that opens into a roar, then two short ones for good measure.
      out = make(4.3);
      const f = 92 * v(0.1);
      for (const [at, len, loud] of [[0.02, 2.3, 1], [2.55, 0.65, 0.75], [3.35, 0.75, 0.62]] as const) yield* cry(out, sr, rnd, at, {
        seconds: len, rough: 0.85, breath: 0.22, slope: 0.35,
        hz: (u) => f * (0.8 + 0.75 * smooth(0, 0.35, u) - 0.5 * smooth(0.65, 1, u)), env: (u) => bump(u, 0.12, 0.35),
        throat: (u) => { const o = Math.sin(Math.PI * Math.min(1, u * 1.1)); return [[300 + 230 * o, 95, 1], [820 + 260 * o, 160, 0.7], [1700, 300, 0.25]]; },
      }, loud);
      break;
    }
    case 'deer': {
      out = make(0.55);
      const f = 390 * v(0.08);
      yield* cry(out, sr, rnd, 0.01, { seconds: 0.3, rough: 0.9, breath: 0.4, slope: 0.3, hz: (u) => f * (1.15 - 0.4 * u), env: (u) => Math.min(1, u / 0.05) * (1 - u) ** 1.4, throat: () => [[880, 200, 1], [1750, 300, 0.7]] });
      break;
    }
    case 'goat': {
      out = make(1.1);
      const f = 290 * v(0.12);
      yield* cry(out, sr, rnd, 0.01, {
        seconds: 0.85 * v(0.15), rough: 0.5, breath: 0.08, slope: 0.4,
        hz: (u) => f * (1 + 0.14 * Math.sin(Math.PI * u) - 0.14 * u) * (1 + 0.03 * Math.sin(u * 62)), env: (u) => bump(u, 0.08, 0.3) * (0.55 + 0.45 * Math.sin(u * 62)),
        throat: (u) => { const o = smooth(0.02, 0.15, u); return [[500 + 330 * o, 150, 1], [1500 + 350 * o, 240, 0.9], [2900, 380, 0.5]]; },
      });
      break;
    }
    case 'fox': {
      out = make(1.7);
      const f = 520 * v(0.08);
      for (let k = 0; k < 3; k++) yield* cry(out, sr, rnd, 0.01 + k * 0.45 * v(0.06), { seconds: 0.22, rough: 0.95, breath: 0.35, slope: 0.25, hz: (u) => f * (0.85 + 0.4 * Math.sin(Math.PI * u) - 0.2 * u), env: (u) => bump(u, 0.12, 0.55), throat: () => [[1050, 230, 1], [2200, 380, 0.7]] }, 1 - k * 0.12);
      break;
    }
    case 'eagle': {
      // Everyone expects a scream. It is a small, high, anxious yelp.
      out = make(2.3);
      const f = 1650 * v(0.07);
      for (let k = 0; k < 6; k++) yield* cry(out, sr, rnd, 0.02 + k * 0.33 * v(0.05), { seconds: 0.2, rough: 0.25, breath: 0.05, slope: 1.4, hz: (u) => f * (0.85 + 0.32 * Math.sin(Math.PI * Math.min(1, u * 1.3)) - 0.03 * k), env: (u) => bump(u, 0.12, 0.45), throat: () => [[2100, 700, 1], [4000, 900, 0.3]] }, 0.65 + 0.35 * Math.sin(0.6 * (k + 1)));
      break;
    }
    case 'owl': {
      // A barn owl: no hoot at all, only this.
      out = make(1.4);
      const f = 1500 * v(0.08);
      yield* cry(out, sr, rnd, 0.02, { seconds: 1.15 * v(0.12), rough: 1, breath: 1.3, slope: 0.35, hz: (u) => f * (0.8 + 0.3 * smooth(0, 0.3, u) - 0.12 * u + 0.05 * Math.sin(u * 170)), env: (u) => bump(u, 0.18, 0.22) * (0.7 + 0.3 * u), throat: () => [[2300, 700, 1], [3700, 800, 0.8]] });
      break;
    }
    case 'whoop': {
      // Hup! or yeow!, from somebody who has been told to keep it down.
      const hup = rnd() < 0.5, seconds = (hup ? 0.24 : 0.62) * v(0.12), f = (rnd() < 0.5 ? 175 : 290) * v(0.1);
      out = make(seconds + 0.25);
      yield* cry(out, sr, rnd, 0.01, {
        seconds, rough: 0.12, breath: 0.12, slope: 0.95,
        hz: (u) => f * (hup ? 1.25 + 0.3 * smooth(0, 0.5, u) - 0.35 * smooth(0.6, 1, u) : 1.2 + 0.75 * smooth(0, 0.35, u) - 0.95 * smooth(0.45, 1, u)),
        env: (u) => bump(u, hup ? 0.1 : 0.14, hup ? 0.3 : 0.45),
        throat: (u) => hup ? [[620, 130, 1], [1180, 170, 0.6], [2600, 300, 0.2]]
          : [[330 + 430 * smooth(0.05, 0.4, u) - 330 * smooth(0.6, 1, u), 130, 1], [2150 - 950 * smooth(0.05, 0.45, u) - 350 * smooth(0.6, 1, u), 190, 0.6], [2800, 320, 0.2]],
      });
      break;
    }
    case 'cheer': case 'ohh': {
      // One of eleven people: a man, a woman or a child, with the whole of their coat behind it.
      const glad = kind === 'cheer', who = rnd(), f = (who < 0.45 ? 205 : who < 0.8 ? 330 : 440) * v(0.12), size = who < 0.45 ? 1 : who < 0.8 ? 1.13 : 1.26;
      const seconds = (glad ? 1.25 : 0.95) * v(0.25), top = 0.18 + 0.12 * rnd();
      out = make(seconds + 0.2);
      yield* cry(out, sr, rnd, 0.01, {
        seconds, rough: glad ? 0.3 : 0.12, breath: glad ? 0.14 : 0.2, slope: glad ? 0.7 : 1,
        hz: (u) => f * (glad ? 0.95 + 0.42 * smooth(0, top, u) - 0.4 * smooth(0.55, 1, u) : 1.12 + 0.1 * smooth(0, 0.15, u) - 0.42 * smooth(0.2, 1, u)),
        env: (u) => bump(u, glad ? 0.1 : 0.16, glad ? 0.5 : 0.6),
        // Yeah, and oh.
        throat: (u) => glad ? [[(320 + 400 * smooth(0, 0.22, u)) * size, 130, 1], [(2250 - 500 * smooth(0, 0.3, u)) * size, 200, 0.7], [2900 * size, 320, 0.3]]
          : [[(560 - 190 * smooth(0.3, 1, u)) * size, 110, 1], [(920 - 170 * smooth(0.3, 1, u)) * size, 130, 0.6], [2700 * size, 300, 0.07]],
      });
      break;
    }
    case 'robin': case 'finch': {
      const robin = kind === 'robin';
      out = make(robin ? 2.8 : 2.3);
      let t = 0.03, phase = 0;
      const base = (robin ? 4300 : 3900) * v(0.06), notes = robin ? 17 : 15;
      for (let k = 0; k < notes; k++) {
        // A finch falls down the stairs and lands with a flourish; a robin thinks about it.
        const u0 = k / notes, len = robin ? 0.045 + 0.13 * rnd() ** 2 : 0.085 - 0.04 * u0;
        const from = base * (robin ? 0.7 + 0.75 * rnd() : (1.25 - 0.55 * u0) * (k > notes - 3 ? 1.3 : 1)), to = from * (robin ? 0.75 + 0.5 * rnd() : 0.72);
        const s = Math.floor(t * sr), n = Math.floor(len * sr);
        for (let i = 0; i < n && s + i < out.length; i++) { const u = i / n; phase += (TAU * (from + (to - from) * u)) / sr; out[s + i]! += Math.sin(phase) * Math.sin(Math.PI * u) ** 0.8 * (0.45 + 0.55 * u0); }
        t += len * (robin ? 1.15 + 0.9 * rnd() ** 3 : 1.35);
        if (k % 6 === 5) yield;
      }
      break;
    }
    // Up, and then down on open wings, getting faster as the ground comes.
    case 'pipit': case 'wren': {
      const wren = kind === 'wren';
      out = make(wren ? 3.4 : 3);
      let t = 0.03, phase = 0;
      const tone = (len: number, from: number, to: number, loud: number) => {
        const s = Math.floor(t * sr), n = Math.floor(len * sr);
        for (let i = 0; i < n && s + i < out.length; i++) { const u = i / n; phase += (TAU * (from + (to - from) * u)) / sr; out[s + i]! += Math.sin(phase) * Math.sin(Math.PI * u) ** 0.7 * loud; }
      };
      if (wren) {
        // Far too loud for the size of it: a rush of notes, a rattle, and another rush.
        const top = 4300 * v(0.05);
        for (let k = 0; k < 13; k++) { const hz = top * (0.72 + 0.4 * rnd()); tone(0.055, hz, hz * (0.8 + 0.35 * rnd()), 0.55 + 0.35 * rnd()); t += 0.082; }
        yield;
        for (let k = 0; k < 17; k++) { tone(0.022, top * 0.86, top * 0.74, 0.8); t += 0.034; }
        yield;
        for (let k = 0; k < 9; k++) { const hz = top * (0.7 + 0.38 * rnd()); tone(0.06, hz, hz * 0.86, 0.75 - 0.03 * k); t += 0.088; }
      } else for (let k = 0; k < 24; k++) { const u0 = k / 23; tone(0.05, 4900 - 900 * u0, 4300 - 900 * u0, 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u0 * 1.1))); t += 0.17 - 0.095 * u0; }
      break;
    }
    // Somebody with all evening, on a chimney. Five or six round notes, and then he forgets how it ended.
    case 'blackbird': {
      out = make(2.9);
      let t = 0.03, phase = 0;
      const key = 1950 * v(0.07), steps = [1, 1.26, 1.12, 1.5, 1.33, 0.94];
      const notes = 4 + Math.floor(3 * rnd());
      for (let k = 0; k < notes; k++) {
        const len = 0.13 + 0.17 * rnd(), a = key * steps[Math.floor(rnd() * 6)]!, b = a * (0.84 + 0.34 * rnd()), s = Math.floor(t * sr), n = Math.floor(len * sr);
        for (let i = 0; i < n && s + i < out.length; i++) { const u = i / n; phase += (TAU * (a + (b - a) * smooth(0.15, 0.9, u)) * (1 + 0.008 * Math.sin(TAU * 26 * u * len))) / sr; out[s + i]! += (Math.sin(phase) + 0.12 * Math.sin(2 * phase)) * Math.sin(Math.PI * u) ** 0.6; }
        t += len + 0.03 + 0.07 * rnd();
        yield;
      }
      for (let k = 0; k < 8; k++) { const hz = 3300 + 1300 * rnd(), s = Math.floor(t * sr), n = Math.floor(0.035 * sr); for (let i = 0; i < n && s + i < out.length; i++) { phase += (TAU * hz * (1 - 0.2 * (i / n))) / sr; out[s + i]! += 0.2 * Math.sin(phase) * Math.sin((Math.PI * i) / n); } t += 0.052; }
      break;
    }
    // Not a voice at all: two tail feathers held out in a dive, over wet ground, at dusk.
    case 'snipe': {
      out = make(2.4);
      let phase = 0;
      const f = 300 * v(0.05), air = new Biquad(sr, 'band', 420, 1.2);
      for (let i = 0; i < 2.1 * sr; i++) {
        const t = i / sr, u = t / 2.1, beat = 0.5 - 0.5 * Math.cos(TAU * (17 * t + 1.6 * t * t)), e = smooth(0, 0.6, u) * (1 - smooth(0.82, 1, u)) * beat ** 1.3;
        phase += (TAU * f * (0.92 + 0.2 * u)) / sr;
        out[i] = (Math.sin(phase) + 0.45 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase) + 0.8 * air.run(rnd() * 2 - 1)) * e;
        if (i % SLICE === 0) yield;
      }
      break;
    }
    case 'jackdaw': {
      const reps = 1 + Math.floor(3 * rnd()), f = 780 * v(0.08);
      out = make(reps * 0.33 + 0.2);
      for (let r = 0; r < reps; r++) yield* cry(out, sr, rnd, 0.01 + r * 0.31 * v(0.1), { seconds: 0.1 * v(0.15), rough: 0.35, breath: 0.2, slope: 0.35, hz: (u) => f * (1.25 - 0.5 * u), env: (u) => bump(u, 0.08, 0.5), throat: () => [[1500, 350, 1], [2900, 500, 0.6]] });
      break;
    }
    // Going from flower to flower, with somewhere to be.
    case 'bee': {
      out = make(3.2);
      let phase = 0;
      const f = 205 * v(0.12), drift = new Drift(rnd, 3 / sr), top = new Biquad(sr, 'low', 1700, 0.7);
      for (let i = 0; i < 3.1 * sr; i++) {
        const u = i / (3.1 * sr);
        phase += (TAU * f * (1.05 - 0.1 * u + 0.035 * drift.next())) / sr;
        let x = 0;
        for (let k = 1; k < 9; k++) x += Math.sin(k * phase) / k ** 0.7;
        out[i] = top.run(x) * Math.exp(-(((u - 0.5) / 0.17) ** 2));
        if (i % SLICE === 0) yield;
      }
      break;
    }
    // Hers, after a hill.
    case 'breath-in': case 'breath-out': {
      const going = kind === 'breath-out', seconds = (going ? 0.62 : 0.5) * v(0.12);
      out = make(seconds + 0.08);
      const a = new Biquad(sr, 'band', going ? 1000 : 1650, 1.3), b = new Biquad(sr, 'band', going ? 2300 : 2900, 2), low = new Biquad(sr, 'band', 520, 1.2);
      for (let i = 0; i < seconds * sr; i++) {
        const u = i / (seconds * sr), w = rnd() * 2 - 1, e = going ? smooth(0, 0.12, u) * (1 - u) ** 1.2 : smooth(0, 0.6, u) * (1 - smooth(0.8, 1, u));
        if ((i & 63) === 0) a.set(going ? 1150 - 330 * u : 1350 + 500 * u, 1.3);
        out[i] = (a.run(w) + 0.32 * b.run(w) + (going ? 0.7 : 0.25) * low.run(w)) * e;
      }
      break;
    }
    case 'pigeon': {
      out = make(3.4);
      const f = 470 * v(0.03);
      let t = 0.03;
      for (const [len, up, loud] of [[0.24, 0.94, 0.7], [0.55, 1.06, 1], [0.46, 1, 0.9], [0.24, 0.95, 0.6], [0.3, 0.96, 0.7]] as const) {
        yield* cry(out, sr, rnd, t, { seconds: len, rough: 0.12, breath: 0.05, slope: 2, hz: (u) => f * up * (1 + 0.04 * Math.sin(Math.PI * u)), env: (u) => bump(u, 0.25, 0.4), throat: () => [[490, 150, 1]] }, loud);
        t += len + 0.12;
      }
      break;
    }
    case 'wings': {
      out = make(1.5);
      for (let k = 0; k < 11; k++) burst(out, sr, rnd, 0.02 + k * 0.105 * v(0.06), 620 * v(0.3), 0.8, 0.022, 1 - k * 0.07, 0.014);
      break;
    }
  }
  for (let i = 0; i < 32; i++) out[i]! *= i / 32;
  tail(out, sr * 0.03);
  return normalise([out], 0.8);
}

/* ---------- everything you touch ---------- */

/** The pitch the 'pool' sound is made at. */
export const POOL_NOTE = 86;
/** Seconds into the 'lamp' sound at which the flame takes. */
export const LAMP_CATCHES = 0.14;

export type Foley =
  | 'applause' | 'sand' | 'grass' | 'heather' | 'rock' | 'wood' | 'shingle' | 'water' | 'paw'
  | 'nail' | 'board-off' | 'board-down' | 'turf' | 'snore' | 'stirs' | 'hinge-cry' | 'off-pin' | 'pencil'
  | 'smoke-in' | 'smoke-out' | 'shush'
  | 'dig' | 'shake' | 'pat' | 'flame-on' | 'flame-off' | 'brazier' | 'lamp' | 'splash' | 'cloth' | 'land' | 'page' | 'click' | 'shard' | 'beam' | 'tide' | 'door'
  | 'drip' | 'weed' | 'pool' | 'timber' | 'whale-fall' | 'flock' | 'ribbons'
  | 'oar' | 'pull' | 'lap'
  | 'knock' | 'shutter' | 'fingers' | 'latch-in' | 'latch-out' | 'tick' | 'tock' | 'board' | 'ember'
  | 'ratchet' | 'whip' | 'plop' | 'twang' | 'flap' | 'wellington'
  | 'shoe' | 'stamp' | 'iron-road' | 'iron-grass' | 'rolling'
  | 'mud' | 'heel' | 'snow' | 'swish' | 'lantern' | 'tag' | 'slosh'
  | 'pier-bell' | 'flare-up' | 'flare-burst' | 'jacket-0' | 'jacket-1' | 'jacket-2' | 'haul' | 'gasp' | 'indraw' | 'horn'
  | 'putt' | 'recorder' | 'garda' | 'keys' | 'lock' | 'cell-shut' | 'cell-lift' | 'oar-snap' | 'scoop' | 'packie' | 'overhead' | 'rope' | 'cough' | 'growl'
  | 'match' | 'gust' | 'chew' | 'wire' | 'mutter' | 'receiver'
  | 'china' | 'lid' | 'moo' | 'cowbell' | 'anvil' | 'quench'
  | 'boot' | 'ash' | 'football' | 'sliotar' | 'hands' | 'post' | 'net' | 'referee'
  | 'hoof-grass' | 'hoof-rock' | 'hoof-sand' | 'hoof-water' | 'hooves' | 'tack' | 'clash'
  | 'stroke' | 'at-ear' | 'cock' | 'hen' | 'cuckoo' | 'donkey' | 'axe' | 'whet' | 'pump' | 'spade' | 'mallet' | 'walling' | 'clutch' | 'torch-click' | 'long-grass' | 'bracken' | 'two-men' | 'earth' | 'track' | 'peat' | 'wet-sand' | 'gorse' | 'sleeve';

export function* foley(kind: Foley, sr: number, rnd: Random): Render {
  const v = (spread: number) => 1 + (rnd() * 2 - 1) * spread;
  const make = (s: number) => new Float32Array(Math.floor(s * sr));
  /** Many tiny grains crowding round a moment. */
  const grains = (x: Float32Array, count: number, from: number, span: number, lo: number, hi: number, q: number, amp: number, decay = 0.004) => {
    for (let g = 0; g < count; g++) burst(x, sr, rnd, from + span * rnd() ** 1.4, lo + (hi - lo) * rnd(), q, decay * (0.5 + rnd()), amp * (0.3 + 0.7 * rnd()));
  };
  /** Noise with a rounded swell, for cloth, air and fire. */
  const swell = function* (x: Float32Array, from: number, seconds: number, lo: number, hi: number, q: number, amp: number, lean = 1): Generator<void> {
    const f = new Biquad(sr, 'band', lo, q);
    const p = new Pink(rnd);
    const s = Math.floor(from * sr), n = Math.min(x.length - s, Math.floor(seconds * sr));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const e = Math.sin(Math.PI * u ** lean) ** 1.5;
      if ((i & 63) === 0) f.set(lo + (hi - lo) * e, q);
      x[s + i]! += f.run(p.next()) * amp * e;
      if ((i & 16383) === 16383) yield;
    }
  };
  const thud = (x: Float32Array, at: number, hz: number, decay: number, amp: number) => {
    const s = Math.floor(at * sr);
    let ph = 0;
    for (let i = 0; i < decay * 7 * sr && s + i < x.length; i++) {
      const t = i / sr;
      ph += (TAU * hz * (1 + 0.8 * Math.exp(-t / 0.012))) / sr;
      x[s + i]! += Math.sin(ph) * amp * Math.exp(-t / decay) * Math.min(1, t / 0.002);
    }
  };
  let out: Float32Array;
  let level = 0.8;
  switch (kind) {
    case 'sand': out = make(0.35); yield* swell(out, 0, 0.17, 380, 1300, 0.6, 1, 0.6); grains(out, 26, 0.01, 0.16, 1500, 5000, 1, 0.16); thud(out, 0, 82 * v(0.1), 0.03, 0.35); break;
    case 'grass': out = make(0.36); yield* swell(out, 0, 0.13 * v(0.2), 700, 2600, 0.5, 0.8, 0.6); yield* swell(out, 0.06, 0.2, 1700, 4600 * v(0.2), 0.7, 0.45, 0.8); thud(out, 0, 74 * v(0.1), 0.035, 0.5); break;
    case 'heather': out = make(0.4); yield* swell(out, 0, 0.14, 800, 3200, 0.5, 0.6, 0.6); grains(out, 16, 0, 0.24, 1300, 5200, 3, 0.55, 0.003); thud(out, 0, 70 * v(0.1), 0.035, 0.45); break;
    // Beaten hard at a door by a hundred years of boots, with grit on it.
    case 'earth': out = make(0.32); thud(out, 0, 112 * v(0.1), 0.02, 0.36); burst(out, sr, rnd, 0, 560 * v(0.2), 1, 0.013, 1.9, 0.002); yield* swell(out, 0, 0.14, 550, 1500, 0.7, 0.6, 0.7); grains(out, 9, 0.01, 0.14, 1400, 3600, 2.5, 0.3, 0.003); break;
    // A cart road: clay packed hard, and small stones that turn under a boot now and then.
    case 'track': out = make(0.36); thud(out, 0, 112 * v(0.12), 0.02, 0.34); burst(out, sr, rnd, 0, 640 * v(0.2), 1, 0.013, 1.7, 0.002); yield* swell(out, 0, 0.16, 600, 1800, 0.6, 0.6, 0.6); grains(out, 13 + Math.floor(9 * rnd()), 0, 0.18, 1100, 3900, 4, 0.7, 0.0042); break;
    // Black peat with nothing on it: it takes a boot like cake does.
    case 'peat': out = make(0.5); thud(out, 0, 66 * v(0.1), 0.04, 0.55); yield* swell(out, 0, 0.2 * v(0.2), 240, 900, 0.8, 0.9, 0.6); yield* swell(out, 0.13, 0.16, 420, 1300, 1.1, 0.4, 1.2); for (let k = 0; k < 4; k++) bubble(out, sr, 0.12 + 0.22 * rnd(), 240 + 420 * rnd(), 0.013, 0.22 * rnd()); break;
    // Sand the tide has just left: a pat, and not a hush.
    case 'wet-sand': out = make(0.32); thud(out, 0, 116 * v(0.1), 0.018, 0.36); burst(out, sr, rnd, 0, 700 * v(0.2), 0.9, 0.015, 1.7, 0.002); yield* swell(out, 0.01, 0.12, 900, 2300, 0.7, 0.45, 0.5); for (let k = 0; k < 3; k++) bubble(out, sr, 0.05 + 0.12 * rnd(), 600 + 700 * rnd(), 0.009, 0.14 * rnd()); break;
    // Gorse along a coat: a thousand small hooks, let go one after another, and the branch coming back.
    case 'gorse': out = make(0.7); yield* swell(out, 0, 0.34 * v(0.2), 1300, 3200 * v(0.12), 0.7, 0.5, 0.9); grains(out, 60, 0.01, 0.38, 1700, 5000, 6, 0.8, 0.0022); for (let k = 0; k < 2; k++) burst(out, sr, rnd, 0.22 + 0.24 * rnd(), 700 + 500 * rnd(), 2, 0.008, 0.8); yield* swell(out, 0.36, 0.2, 700, 1700, 0.6, 0.25, 0.4); break;
    // A sleeve along a stone wall, over the edges of it.
    case 'sleeve': out = make(0.6); for (let k = 0, t = 0.01; k < 4; k++, t += 0.095 * v(0.3)) { yield* swell(out, t, 0.12 * v(0.3), 600, 2200 * v(0.2), 0.7, 0.7 - 0.12 * k); if (rnd() < 0.6) burst(out, sr, rnd, t + 0.05, 1300 * v(0.3), 1.8, 0.005, 0.4); } break;
    // Under every step there is a heel, and in a wet field there is what the heel is standing in.
    case 'heel': out = make(0.26); thud(out, 0, 88 * v(0.14), 0.024, 1); burst(out, sr, rnd, 0, 330 * v(0.2), 0.9, 0.009, 0.9, 0.0015); burst(out, sr, rnd, 0, 780 * v(0.18), 1.3, 0.008, 0.85, 0.0012); burst(out, sr, rnd, 0.085 * v(0.2), 520 * v(0.25), 0.9, 0.012, 0.32, 0.003); break;
    case 'mud': {
      out = make(0.62);
      yield* swell(out, 0, 0.12, 260, 1100, 0.9, 0.9, 0.5);
      // It gives, and then it does not want to give back.
      for (let k = 0, t = 0.17 + 0.06 * rnd(); k < 5; k++, t += 0.028 * v(0.4)) bubble(out, sr, t, (260 + 85 * k) * v(0.15), 0.014, 0.55 - 0.06 * k);
      yield* swell(out, 0.16, 0.2, 700, 1900, 1.4, 0.5, 1.4);
      for (let b = 0; b < 5; b++) bubble(out, sr, 0.05 + 0.4 * rnd(), 500 + 900 * rnd(), 0.012, 0.2 * rnd());
      break;
    }
    case 'snow': out = make(0.5); for (let k = 0; k < 26; k++) burst(out, sr, rnd, 0.01 + 0.24 * (k / 26) * v(0.1), (900 + 34 * k) * v(0.12), 5, 0.006, 0.4 + 0.6 * Math.sin((Math.PI * k) / 26)); yield* swell(out, 0, 0.28, 600, 1900, 0.7, 0.7, 0.7); thud(out, 0, 80, 0.03, 0.4); break;
    case 'swish': out = make(0.4); yield* swell(out, 0, 0.3 * v(0.15), 900, 2500 * v(0.2), 0.8, 1, 0.8 * v(0.3)); yield* swell(out, 0.02, 0.16, 350, 800, 0.8, 0.5); break;
    // A handle of bent wire in two small holes, and once in a while the glass.
    case 'lantern': {
      out = make(0.7);
      yield* cry(out, sr, rnd, 0.01, { seconds: 0.2 * v(0.2), rough: 0.5, breath: 0.05, slope: 0.6, hz: (u) => 520 * (1 + 0.3 * Math.sin(Math.PI * u)), env: (u) => bump(u, 0.3, 0.5) * 0.3, throat: () => [[1500, 300, 1], [2700, 400, 0.6]] });
      yield* modes(out, sr, [{ hz: 1870 * v(0.05), amp: 0.5, decay: 0.09 }, { hz: 3120 * v(0.05), amp: 0.3, decay: 0.06 }, { hz: 4350, amp: 0.12, decay: 0.04 }], rnd, 0.16 * v(0.2));
      break;
    }
    case 'tag': out = make(0.4); for (let k = 0, t = 0; k < 3; k++, t += 0.045 * v(0.5)) yield* modes(out, sr, [{ hz: 3350 * v(0.03), amp: 1 - 0.25 * k, decay: 0.13 }, { hz: 4870 * v(0.03), amp: 0.5, decay: 0.08 }], rnd, t); break;
    // The sea coming a long way in under a roof, and finding the end of it.
    case 'slosh': out = make(3.4); yield* swell(out, 0, 2.2, 160, 700, 0.6, 1.3, 1.4); thud(out, 1.25, 47, 0.16, 1.3); yield* swell(out, 1.2, 1.7, 420, 1500, 0.6, 0.7, 0.5); for (let b = 0; b < 40; b++) bubble(out, sr, 1.3 + 1.8 * rnd(), 170 + 600 * rnd(), 0.05, 0.35 * rnd()); break;
    case 'rock': out = make(0.3); thud(out, 0, 130 * v(0.12), 0.018, 0.6); burst(out, sr, rnd, 0, 950 * v(0.2), 1.4, 0.011, 1.5); burst(out, sr, rnd, 0.055 * v(0.2), 1700 * v(0.2), 1.2, 0.013, 0.65); grains(out, 9, 0.01, 0.12, 2200, 5200, 2, 0.24); break;
    case 'wood': out = make(0.4); yield* modes(out, sr, [{ hz: 118 * v(0.06), amp: 1, decay: 0.2 }, { hz: 247 * v(0.06), amp: 0.6, decay: 0.14 }, { hz: 520 * v(0.08), amp: 0.42, decay: 0.09 }, { hz: 905 * v(0.08), amp: 0.26, decay: 0.06 }], rnd); burst(out, sr, rnd, 0, 1100, 0.8, 0.009, 1.3); break;
    case 'shingle': out = make(0.42); grains(out, 34, 0, 0.23, 900, 4200, 5, 1, 0.0055); yield* swell(out, 0, 0.2, 700, 2300, 0.6, 0.55, 0.6); thud(out, 0, 90 * v(0.1), 0.025, 0.35); break;
    case 'water': out = make(0.55); yield* swell(out, 0, 0.3, 500, 2400, 0.6, 1, 0.6); for (let b = 0; b < 7; b++) { const f = 420 + 900 * rnd(); bubble(out, sr, 0.03 + 0.3 * rnd(), f, 0.03, 0.3 * rnd()); } break;
    case 'paw': out = make(0.12); thud(out, 0, 155 * v(0.15), 0.012, 0.5); burst(out, sr, rnd, 0, 1900 * v(0.3), 0.8, 0.008, 0.8); break;
    case 'dig': out = make(1.1); for (let k = 0; k < 5; k++) { yield* swell(out, k * 0.19 * v(0.05), 0.15, 600, 2500 * v(0.2), 0.6, 1, 0.5); grains(out, 9, k * 0.19 + 0.05, 0.16, 900, 3800, 2, 0.4); thud(out, k * 0.19, 95 * v(0.1), 0.022, 0.4); } break;
    case 'shake': out = make(1.2); for (let k = 0; k < 13; k++) { yield* swell(out, k * 0.075, 0.085, 700, 2700, 0.7, Math.sin((Math.PI * (k + 1)) / 14)); } grains(out, 50, 0.2, 0.85, 2500, 6500, 2, 0.35, 0.002); break;
    case 'pat': out = make(1.2); for (let k = 0; k < 3; k++) { yield* swell(out, k * 0.34, 0.27, 450, 1500, 0.6, 0.8); thud(out, k * 0.34, 105, 0.02, 0.35); } break;
    case 'flame-on': out = make(1.3); yield* swell(out, 0, 0.12, 2500, 6000, 0.7, 0.8, 0.5); yield* swell(out, 0.08, 0.8, 160, 1250, 0.5, 1.6, 0.45); grains(out, 18, 0.15, 0.9, 1200, 4500, 2, 0.5, 0.003); break;
    case 'flame-off': out = make(0.9); yield* swell(out, 0, 0.3, 300, 1700, 0.5, 1.3, 0.4); yield* swell(out, 0.1, 0.7, 3000, 5200, 0.8, 0.28, 0.4); break;
    case 'brazier': out = make(2.2); yield* swell(out, 0, 1.6, 110, 950, 0.45, 2, 0.4); thud(out, 0.03, 52, 0.22, 0.9); grains(out, 46, 0.15, 1.9, 900, 4600, 2, 0.75, 0.004); break;
    case 'lamp': {
      // A catch drops, the burner takes, the great glass rings with it, and the lens begins to turn.
      out = make(6);
      burst(out, sr, rnd, 0.01, 1300, 4, 0.012, 1.4); burst(out, sr, rnd, 0.01, 380, 3, 0.03, 1.5);
      for (let k = 0; k < 12; k++) burst(out, sr, rnd, 0.9 + k * 0.36, 1500 * v(0.1), 6, 0.008, 0.3 * (1 - k / 13));
      thud(out, LAMP_CATCHES, 46, 0.5, 1.5); yield* swell(out, 0.03, 2.2, 90, 1700, 0.4, 2.6, 0.35);
      yield;
      yield* modes(out, sr, [73.4, 146.8, 220, 293.7, 440, 587.3, 659.3, 880].map((hz, k) => ({ hz, amp: 0.3 / (1 + k * 0.35), decay: 4.4 - k * 0.25 })), rnd, LAMP_CATCHES);
      level = 0.9;
      break;
    }
    case 'splash': out = make(1.8); yield* swell(out, 0, 0.7, 260, 3000, 0.4, 2.2, 0.35); thud(out, 0, 62, 0.1, 1); grains(out, 60, 0.15, 1.2, 1400, 5200, 3, 0.35, 0.003); for (let b = 0; b < 26; b++) bubble(out, sr, 0.2 + 1.2 * rnd(), 280 + 900 * rnd(), 0.035, 0.35 * rnd()); break;
    case 'cloth': out = make(0.7); yield* swell(out, 0, 0.16, 300, 1500, 0.5, 1.5, 0.5); yield* swell(out, 0.13, 0.4, 500, 1100, 0.6, 0.8, 0.5); burst(out, sr, rnd, 0.1, 620, 0.8, 0.02, 1.2); break;
    case 'land': out = make(0.5); thud(out, 0, 62, 0.075, 1.3); yield* swell(out, 0, 0.22, 260, 1300, 0.5, 1, 0.4); grains(out, 14, 0.02, 0.2, 900, 3600, 2, 0.3); break;
    case 'page': out = make(0.75); yield* swell(out, 0, 0.34, 1300, 5200, 0.5, 0.9, 0.7); grains(out, 32, 0.03, 0.45, 2300, 7500, 1.5, 0.3, 0.0025); yield* swell(out, 0.36, 0.13, 700, 2600, 0.6, 0.9, 0.5); break;
    case 'click': out = make(0.12); yield* modes(out, sr, [{ hz: 880, amp: 0.7, decay: 0.07 }, { hz: 2050, amp: 0.3, decay: 0.03 }], rnd); burst(out, sr, rnd, 0, 1800, 1, 0.003, 0.5); break;
    case 'shard': out = make(3); for (const [k, m] of [86, 90, 93, 98].entries()) yield* modes(out, sr, [{ hz: midiToHz(m), amp: 0.7, decay: 2 }, { hz: midiToHz(m) * 2.32, amp: 0.25, decay: 0.8 }], rnd, k * 0.085); break;
    case 'beam': out = make(3.5); yield* swell(out, 0, 1.4, 200, 2600, 0.6, 1, 0.6); yield* modes(out, sr, [146.8, 293.7, 440, 587.3, 880, 1318.5].map((hz, k) => ({ hz, amp: 0.5 / (1 + k * 0.3), decay: 3 - k * 0.25 })), rnd, 0.45); break;
    case 'door': out = make(2); burst(out, sr, rnd, 0.02, 1300, 5, 0.012, 1.2); burst(out, sr, rnd, 0.2, 760, 5, 0.025, 1.7); yield* cry(out, sr, rnd, 0.45, { seconds: 1.0, rough: 0.6, breath: 0.05, slope: 0.5, hz: (u) => 92 + 60 * u + 25 * Math.sin(u * 9), env: (u) => bump(u, 0.2, 0.4) * 0.35, throat: () => [[640, 90, 1], [1330, 130, 0.7], [2100, 200, 0.3]] }); thud(out, 1.5, 58, 0.12, 1.3); burst(out, sr, rnd, 1.5, 300, 0.8, 0.05, 1.2); break;
    // One tooth of a reel going past its pawl.
    case 'ratchet': out = make(0.06); burst(out, sr, rnd, 0.002, 3100 * v(0.06), 5, 0.0028, 1); burst(out, sr, rnd, 0.0045, 1450 * v(0.05), 4, 0.004, 0.8); break;
    // A rod through the air, and the line running out after it.
    case 'whip': {
      out = make(1.5);
      yield* swell(out, 0, 0.26, 420, 2300, 0.9, 1.6, 1.5);
      for (let t = 0.2, gap = 0.011; t < 1.35; t += gap, gap *= 1.022) burst(out, sr, rnd, t, 2700 * v(0.05), 4, 0.0025, 0.4 * (1 - (t - 0.2) / 1.25));
      yield* swell(out, 0.18, 1, 2600, 4300, 0.8, 0.22, 0.4);
      break;
    }
    case 'plop': out = make(0.6); thud(out, 0.004, 190 * v(0.1), 0.02, 0.7); bubble(out, sr, 0.03, 340 * v(0.15), 0.05, 1); bubble(out, sr, 0.11 * v(0.2), 520 * v(0.2), 0.035, 0.5); yield* swell(out, 0, 0.16, 700, 2600, 0.6, 0.35, 0.5); break;
    // Brass, on a post, at the end of a pier.
    case 'pier-bell': {
      out = make(3.2);
      yield* modes(out, sr, ([[0.5, 0.35, 1.9], [1, 1, 1.5], [1.007, 0.6, 1.3], [1.19, 0.5, 0.9], [1.51, 0.3, 0.7], [2.01, 0.7, 0.6], [2.66, 0.45, 0.35], [3.35, 0.3, 0.2]] as const).map(([ratio, amp, decay]) => ({ hz: 740 * ratio, amp, decay })), rnd);
      burst(out, sr, rnd, 0, 3300, 1, 0.003, 0.7);
      break;
    }
    // A thump, and something climbing away from it.
    case 'flare-up': out = make(3); thud(out, 0.005, 74, 0.09, 1.5); burst(out, sr, rnd, 0.005, 900, 0.6, 0.03, 2.2); yield* swell(out, 0, 2.8, 420, 2400, 0.8, 1.1, 0.28); grains(out, 60, 0.05, 2.4, 1600, 5200, 2, 0.3, 0.003); break;
    // It opens, and then it burns, all the way down.
    case 'flare-burst': {
      out = make(7);
      burst(out, sr, rnd, 0.002, 1100, 0.5, 0.045, 3); thud(out, 0.002, 96, 0.12, 1.4); yield;
      yield* swell(out, 0, 6.8, 1500, 3400, 0.5, 0.42, 0.22);
      grains(out, 170, 0.1, 6.4, 1700, 6000, 3, 0.55, 0.0028);
      break;
    }
    // The small flat plastic kind, tied to a jacket. Two notes that cannot agree, which is what makes it carry.
    case 'jacket-0': case 'jacket-1': case 'jacket-2': {
      const blasts = ([[[0, 0.85]], [[0, 0.3], [0.42, 0.42]], [[0, 0.16], [0.25, 0.16], [0.5, 0.3]]] as const)[+kind.slice(-1)]!;
      const hz = [2480, 2760, 3080][+kind.slice(-1)]!;
      out = make(1.1);
      const air = new Biquad(sr, 'band', hz, 3);
      for (const [from, lasts] of blasts) {
        const n = Math.floor(lasts * sr), s = Math.floor(from * sr);
        let a = 0, b = 0;
        for (let i = 0; i < n; i++) {
          const t = i / sr, e = smooth(0, 0.012, t) * (1 - smooth(lasts - 0.04, lasts, t));
          // They are cold, and it wavers.
          const blow = 1 - 0.05 * Math.exp(-t / 0.03) + 0.006 * Math.sin(TAU * 7.3 * t);
          a += (TAU * hz * blow) / sr; b += (TAU * hz * 1.09 * blow) / sr;
          out[s + i]! += (Math.sin(a) + 0.8 * Math.sin(b) + 0.12 * Math.sin(2 * a) + 0.7 * air.run(rnd() * 2 - 1)) * e;
          if (i % SLICE === 0) yield;
        }
      }
      break;
    }
    // A person, and most of the sea with them, over the side and into the bottom of the boat.
    case 'haul': {
      out = make(2.6);
      yield* swell(out, 0, 0.7, 300, 2000, 0.5, 1.6, 0.6); thud(out, 0.36, 66, 0.08, 1.5); burst(out, sr, rnd, 0.36, 420, 0.7, 0.03, 1.3);
      yield* swell(out, 0.3, 1.7, 700, 2700, 0.5, 0.8, 0.35);
      for (let b = 0; b < 34; b++) bubble(out, sr, 0.35 + 1.9 * rnd() ** 1.3, 300 + 900 * rnd(), 0.035, 0.42 * rnd());
      break;
    }
    // Air, for somebody who had been wanting it.
    case 'gasp': out = make(2.2); yield* swell(out, 0, 0.5, 700, 2300, 1.3, 1.2, 1.3); yield* swell(out, 0.62, 0.6, 500, 1300, 1.1, 0.8, 0.5); yield* swell(out, 1.35, 0.34, 700, 1900, 1.3, 0.7, 1.2); yield* swell(out, 1.72, 0.4, 480, 1100, 1.1, 0.5, 0.5); break;
    // Four notes, and the last of them goes on for as long as he has breath.
    case 'cock':
      out = make(2.3);
      for (const [at, seconds, from, to] of [[0.02, 0.17, 520, 640], [0.25, 0.13, 700, 740], [0.42, 0.3, 800, 960], [0.76, 1.15, 900, 560]] as const)
        yield* cry(out, sr, rnd, at, { seconds, rough: 0.4, breath: 0.07, slope: 0.5, hz: (u) => from + (to - from) * u ** (seconds > 1 ? 2.2 : 1), env: (u) => bump(u, 0.12, seconds > 1 ? 0.45 : 0.3), throat: () => [[950, 220, 1], [1900, 300, 0.8], [3300, 420, 0.35]] });
      break;
    // Talking to herself, and then she has found something.
    case 'hen': {
      const n = 4 + Math.floor(3 * rnd());
      out = make(3.2);
      let t = 0.02;
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, seconds = last ? 0.5 : 0.09 * v(0.25), f = (last ? 520 : 390) * v(0.08);
        yield* cry(out, sr, rnd, t, { seconds, rough: 0.5, breath: 0.12, slope: 0.6, hz: (u) => f * (last ? 1 + 0.35 * Math.sin(Math.PI * u) : 1.15 - 0.3 * u), env: (u) => bump(u, 0.15, 0.5), throat: () => [[880, 200, 1], [1650, 260, 0.7], [3000, 400, 0.2]] }, last ? 1 : 0.7);
        t += seconds + (last ? 0 : 0.17 + 0.28 * rnd());
      }
      break;
    }
    // A minor third, or near enough, and he only ever has the two notes.
    case 'cuckoo': {
      const f = 660 * v(0.02), n = 3 + Math.floor(3 * rnd());
      out = make(n * 1.35 + 0.3);
      for (let i = 0; i < n; i++) for (const [at, seconds, hz] of [[0, 0.19, f], [0.36, 0.32, f / 1.2]] as const)
        yield* cry(out, sr, rnd, 0.02 + i * 1.35 * v(0.01) + at, { seconds, rough: 0.03, breath: 0.12, slope: 2.4, hz: (u) => hz * (1 - 0.02 * u), env: (u) => bump(u, 0.2, 0.45), throat: () => [[hz, 160, 1], [hz * 2, 300, 0.12]] });
      break;
    }
    // In and out on the one rusty pair of lungs, slower and slower.
    case 'donkey': {
      out = make(4.6);
      let t = 0.02;
      for (let i = 0; i < 4; i++) {
        const slow = 1 + 0.12 * i;
        yield* cry(out, sr, rnd, t, { seconds: 0.42 * slow, rough: 0.6, breath: 0.35, slope: 0.5, hz: (u) => 520 + 150 * u, env: (u) => 0.55 * bump(u, 0.2, 0.25), throat: () => [[900, 240, 1], [1900, 320, 0.7], [3000, 450, 0.3]] });
        t += 0.46 * slow;
        yield* cry(out, sr, rnd, t, { seconds: 0.5 * slow, rough: 0.75, breath: 0.12, slope: 0.35, hz: (u) => 215 - 50 * u, env: (u) => bump(u, 0.08, 0.4) * (1 - 0.12 * i), throat: () => [[640, 150, 1], [1250, 220, 0.8], [2600, 380, 0.3]] });
        t += 0.58 * slow;
      }
      break;
    }
    // It goes in and sticks, and is lifted with the block still on it, and then the two halves are lying on the ground.
    case 'axe':
      out = make(3.2);
      for (const [at, amp] of [[0.02, 0.8], [1.25, 1]] as const) { thud(out, at, 118 * v(0.06), 0.03, 0.7 * amp); burst(out, sr, rnd, at, 900 * v(0.1), 1.1, 0.016, 3.4 * amp); burst(out, sr, rnd, at, 2300, 1.4, 0.007, 2 * amp); }
      yield* modes(out, sr, [{ hz: 430 * v(0.05), amp: 0.5, decay: 0.05 }, { hz: 910 * v(0.05), amp: 0.35, decay: 0.035 }], rnd, 1.27);
      yield* modes(out, sr, [{ hz: 510 * v(0.05), amp: 0.35, decay: 0.05 }, { hz: 1180 * v(0.05), amp: 0.2, decay: 0.03 }], rnd, 1.62);
      yield* modes(out, sr, [{ hz: 460 * v(0.05), amp: 0.25, decay: 0.05 }], rnd, 1.78);
      break;
    // A stone along a scythe, one side and then the other.
    case 'whet':
      out = make(2.6);
      for (let k = 0; k < 6; k++) {
        const at = 0.02 + k * 0.38 * v(0.03), up = k % 2 ? 1.12 : 1;
        yield* swell(out, at, 0.24, 2100 * up, 4300 * up, 1.6, 0.8, 1.5);
        yield* modes(out, sr, [{ hz: 1870 * up, amp: 0.1, decay: 0.22 }, { hz: 3120 * up, amp: 0.07, decay: 0.16 }], rnd, at + 0.17);
      }
      break;
    // A handle that wants oil, and the water arriving late into a tin bucket.
    case 'pump':
      out = make(4);
      for (let k = 0; k < 4; k++) {
        const at = 0.02 + k * 0.82;
        yield* cry(out, sr, rnd, at, { seconds: 0.34, rough: 0.45, breath: 0.05, slope: 0.8, hz: (u) => (520 + 210 * u) * (1 + 0.03 * k), env: (u) => 0.4 * bump(u, 0.2, 0.3), throat: () => [[900, 180, 1], [2100, 300, 0.6]] });
        thud(out, at + 0.4, 135, 0.03, 0.5); burst(out, sr, rnd, at + 0.4, 700, 2, 0.02, 0.6);
        if (k) { yield* swell(out, at + 0.36, 0.5, 700, 2100, 0.8, 0.8, 0.5); yield* modes(out, sr, [{ hz: 610 + 60 * k, amp: 0.12, decay: 0.18 }, { hz: 1420 + 90 * k, amp: 0.08, decay: 0.12 }], rnd, at + 0.42); }
      }
      break;
    // In with a boot on it, over, and a stone in the third one, as there always is.
    case 'spade':
      out = make(4);
      for (let k = 0; k < 3; k++) {
        const at = 0.02 + k * 1.2 * v(0.05);
        yield* swell(out, at, 0.2, 700, 2300, 0.7, 0.9, 0.5); thud(out, at + 0.14, 84, 0.04, 0.6); grains(out, 22, at + 0.55, 0.24, 700, 2600, 1.4, 0.4); thud(out, at + 0.58, 70, 0.05, 0.4);
        if (k === 2) yield* modes(out, sr, [{ hz: 1650 * v(0.05), amp: 0.5, decay: 0.12 }, { hz: 2710, amp: 0.3, decay: 0.08 }], rnd, at + 0.08);
      }
      break;
    // Wood on wood, with a hollow boat under it. Four, and a look at it, and one more.
    case 'mallet':
      out = make(3.4);
      for (const at of [0.02, 0.4, 0.77, 1.16, 2.3]) { yield* modes(out, sr, [{ hz: 196 * v(0.02), amp: 0.8, decay: 0.11 }, { hz: 412 * v(0.02), amp: 0.6, decay: 0.07 }, { hz: 1010 * v(0.03), amp: 0.35, decay: 0.03 }], rnd, at); burst(out, sr, rnd, at, 1500, 1, 0.005, 0.8 * v(0.2)); }
      break;
    // One stone turned about on another until it sits.
    case 'walling':
      out = make(2.8);
      for (const [at, amp] of [[0.02, 0.9], [0.5, 0.35], [0.74, 0.25], [1.7, 1]] as const) { thud(out, at, 105 * v(0.12), 0.028, 0.9 * amp); burst(out, sr, rnd, at, 640 * v(0.15), 1.6, 0.014, 1.5 * amp); burst(out, sr, rnd, at, 2100 * v(0.15), 1.6, 0.007, 0.9 * amp); }
      yield* swell(out, 0.86, 0.5, 420, 1300, 1.1, 0.5);
      break;
    // A row of people, and the air going into every one of them. It stops all at once.
    case 'indraw': out = make(0.62); for (let i = 0; i < 4; i++) yield* swell(out, 0.03 * i, 0.46 * v(0.1), 620 * v(0.15), 2300 * v(0.15), 1.2, 0.6, 0.35); break;
    // A ship's horn, two notes a little apart.
    case 'horn': {
      out = make(1.5);
      const tone = new Biquad(sr, 'low', 1500, 0.6);
      for (let i = 0; i < 1.25 * sr; i++) {
        const t = i / sr, e = smooth(0, 0.07, t) * (1 - smooth(1.05, 1.25, t));
        let x = 0;
        for (const hz of [185, 233]) for (let k = 1; k <= 9; k++) x += Math.sin(TAU * hz * k * t + k) / k ** 0.8;
        out[i] = tone.run(x * 0.2) * e;
        if (i % SLICE === 0) yield;
      }
      break;
    }
    // A line that was a line a moment ago.
    case 'twang': out = make(0.8); burst(out, sr, rnd, 0.002, 2400, 1, 0.004, 1.3); yield* cry(out, sr, rnd, 0.004, { seconds: 0.4, rough: 0.1, breath: 0.04, slope: 0.5, hz: (u) => 410 * (1 - 0.45 * u ** 0.6), env: (u) => (1 - u) ** 3 * 0.5, throat: () => [[900, 300, 1], [2300, 500, 0.6]] }); yield* swell(out, 0.02, 0.4, 900, 2600, 0.8, 0.6, 0.4); break;
    // Something that would rather be in the sea.
    case 'flap': out = make(1.5); for (let k = 0, t = 0.02; k < 6; k++, t += 0.1 + 0.16 * rnd()) { const hard = 0.5 + 0.5 * rnd(); thud(out, t, 120 * v(0.2), 0.018, 0.7 * hard); yield* swell(out, t, 0.06, 700, 3000, 0.6, 1.3 * hard, 0.4); grains(out, 6, t, 0.09, 2000, 5500, 2, 0.3 * hard, 0.003); } break;
    // It is full of water, and it comes down flat.
    case 'wellington': out = make(1.8); thud(out, 0.01, 92, 0.06, 1.4); yield* modes(out, sr, [{ hz: 143, amp: 0.9, decay: 0.09 }, { hz: 262, amp: 0.4, decay: 0.05 }], rnd, 0.012); burst(out, sr, rnd, 0.012, 420, 0.7, 0.02, 1.4); yield* swell(out, 0.18, 0.9, 380, 1500, 0.6, 0.7, 0.3); for (let b = 0; b < 12; b++) bubble(out, sr, 0.2 + 1.0 * rnd() ** 1.5, 260 + 500 * rnd(), 0.035, 0.4 * rnd()); break;
    // An oar's collar against the pin that holds it.
    case 'oar': out = make(0.4); yield* modes(out, sr, [{ hz: 236 * v(0.05), amp: 1, decay: 0.05 }, { hz: 512 * v(0.05), amp: 0.7, decay: 0.035 }, { hz: 1130 * v(0.05), amp: 0.3, decay: 0.018 }], rnd); burst(out, sr, rnd, 0, 1500, 0.8, 0.004, 0.6); burst(out, sr, rnd, 0.075, 620, 1.1, 0.02, 0.35); break;
    // The blade takes hold, and the sea lets itself be moved.
    case 'pull': out = make(1.3); yield* swell(out, 0, 0.75, 380, 1500, 0.6, 1, 0.35); yield* swell(out, 0.3, 0.8, 900, 2600, 0.6, 0.4, 0.5); for (let b = 0; b < 14; b++) bubble(out, sr, 0.05 + 0.75 * rnd(), 300 + 700 * rnd(), 0.03, 0.32 * rnd()); break;
    case 'lap': out = make(0.7); yield* swell(out, 0, 0.4, 420, 1300, 0.7, 0.8, 0.4); for (let b = 0; b < 5; b++) bubble(out, sr, 0.02 + 0.4 * rnd(), 260 + 480 * rnd(), 0.035, 0.4 * rnd()); break;
    // Two hands coming round through the water with her chin on it: the pull is mostly under, and what is heard is where it lets go.
    case 'stroke': {
      out = make(1.25);
      yield* swell(out, 0, 0.62 * v(0.1), 320, 1150 * v(0.12), 0.7, 0.9, 0.7);
      yield* swell(out, 0.3, 0.55, 900, 2500 * v(0.12), 0.7, 0.42, 0.45);
      for (let b = 0; b < 15; b++) bubble(out, sr, 0.2 + 0.75 * rnd(), 340 + 820 * rnd(), 0.026, 0.34 * rnd());
      break;
    }
    // Small water against the side of her own head, once at each ear or so.
    case 'at-ear': out = make(0.55); thud(out, 0.02, 190 * v(0.15), 0.03, 0.45); yield* swell(out, 0, 0.24, 480, 1500 * v(0.2), 0.8, 0.8, 0.4); for (let b = 0; b < 6; b++) bubble(out, sr, 0.05 + 0.3 * rnd(), 420 + 700 * rnd(), 0.024, 0.45 * rnd()); break;
    // A big hand shut on a wet coat. It creaks, and water comes out between the fingers.
    case 'clutch': {
      out = make(0.95);
      thud(out, 0.005, 140, 0.03, 1.1); burst(out, sr, rnd, 0.004, 900, 0.8, 0.026, 2);
      yield* swell(out, 0.01, 0.2, 520, 2100, 0.6, 1.3, 0.35); yield* swell(out, 0.2, 0.42, 420, 1300, 0.7, 0.6, 0.6);
      grains(out, 24, 0.04, 0.3, 1100, 3600, 3, 0.55, 0.004);
      for (let b = 0; b < 12; b++) bubble(out, sr, 0.09 + 0.5 * rnd(), 600 + 1000 * rnd(), 0.014, 0.4 * rnd());
      break;
    }
    // The slide of a tin torch pushed down, and pushed down again because it stuck.
    case 'torch-click': out = make(0.5); for (const [t, amp] of [[0.01, 0.55], [0.17, 1]] as const) { burst(out, sr, rnd, t, 2400, 3, 0.005, 1.5 * amp); burst(out, sr, rnd, t + 0.012, 1250, 3.5, 0.009, 1.2 * amp); yield* modes(out, sr, [{ hz: 1720, amp: 0.4 * amp, decay: 0.05 }, { hz: 2890, amp: 0.2 * amp, decay: 0.03 }], rnd, t + 0.012); } break;
    // Long dry grass drawn along a shin, and let go: a hush with a great many small stems in it.
    case 'long-grass': {
      out = make(0.7);
      const long = 0.42 * v(0.15);
      yield* swell(out, 0, long, 1500, 4300 * v(0.12), 0.6, 0.85, 1);
      yield* swell(out, 0.03, long * 0.8, 700, 1700, 0.7, 0.4, 0.8);
      grains(out, 46, 0.02, long, 1900, 5400, 3, 0.6, 0.0024);
      break;
    }
    // Bracken in winter is all stalk. It gives, and then it breaks.
    case 'bracken': {
      out = make(0.75);
      yield* swell(out, 0, 0.36 * v(0.15), 900, 2600 * v(0.15), 0.6, 0.8, 0.7);
      grains(out, 26, 0.01, 0.4, 1000, 3400, 4, 0.8, 0.004);
      for (let k = 0; k < 3; k++) { const t = 0.04 + 0.34 * rnd(), hz = 1100 + 900 * rnd(); burst(out, sr, rnd, t, hz, 2.4, 0.006, 1.7 * (0.5 + 0.5 * rnd())); burst(out, sr, rnd, t + 0.011, hz * 0.55, 2, 0.01, 0.8); }
      break;
    }
    // Two men a long way down a field. The one who talks and the one who answers, and not a word of it to be had.
    case 'two-men': {
      out = make(8.6);
      let at = 0.05;
      for (const [who, count, rest] of [[0, 6, 0.5], [1, 2, 0.7], [0, 4, 0.22], [0, 5, 0.75], [1, 3, 0.9], [1, 1, 0]] as const) {
        for (let k = 0; k < count; k++) {
          const long = (who ? 0.17 : 0.14) * v(0.28) * (k === count - 1 ? 1.5 : 1), hz = (who ? 101 : 126) * v(0.05) * (1 + 0.1 * (1 - k / count)), a = 360 + 240 * rnd(), b = 900 + 650 * rnd(), c = a + 160 * (rnd() - 0.5);
          yield* cry(out, sr, rnd, at, { seconds: long + 0.05, rough: 0.22, breath: 0.12, slope: 0.6, hz: (u) => hz * (1 - 0.06 * u), env: (u) => bump(u, 0.22, 0.35) * v(0.14) * (who ? 0.85 : 1), throat: (u) => [[a + (c - a) * u, 110, 1], [b, 170, 0.5], [2350, 260, 0.16]] });
          at += long + 0.035;
        }
        at += rest;
      }
      break;
    }
    // Knuckles on a thick door, with a room behind it. Three, and a wait.
    case 'knock': out = make(1.5); for (const t of [0.02, 0.24, 0.47]) { yield* modes(out, sr, [{ hz: 168 * v(0.03), amp: 1, decay: 0.09 }, { hz: 331 * v(0.03), amp: 0.7, decay: 0.06 }, { hz: 690 * v(0.04), amp: 0.4, decay: 0.03 }], rnd, t); burst(out, sr, rnd, t, 1500, 0.8, 0.004, 0.8); } break;
    // A thumb on the latch, one dry hinge, and a door that closes itself against the weather.
    case 'latch-in':
    case 'latch-out': {
      const going = kind === 'latch-out';
      out = make(1.9);
      burst(out, sr, rnd, 0.01, 1900, 3, 0.006, 1.1); burst(out, sr, rnd, 0.06, 1150, 4, 0.011, 1.5); thud(out, 0.06, 210, 0.012, 0.4);
      yield* cry(out, sr, rnd, 0.17, {
        seconds: going ? 0.5 : 0.62, rough: 0.55, breath: 0.03, slope: 0.4,
        hz: (u) => (going ? 150 - 55 * u : 88 + 74 * u) + 12 * Math.sin(u * 15), env: (u) => bump(u, 0.25, 0.4) * 0.3,
        throat: () => [[560, 90, 1], [1240, 140, 0.8], [2250, 260, 0.4]],
      });
      const shut = going ? 0.95 : 1.12;
      yield* modes(out, sr, [{ hz: 128, amp: 1, decay: 0.16 }, { hz: 254, amp: 0.75, decay: 0.12 }, { hz: 471, amp: 0.4, decay: 0.07 }], rnd, shut);
      burst(out, sr, rnd, shut, 620, 0.7, 0.018, 1.3); burst(out, sr, rnd, shut + 0.055, 1500, 4, 0.009, 1);
      break;
    }
    // A wall clock that has never been in a hurry.
    case 'tick':
    case 'tock': {
      const low = kind === 'tock' ? 0.8 : 1;
      out = make(0.35);
      yield* modes(out, sr, [{ hz: 412 * low, amp: 0.8, decay: 0.09 }, { hz: 1130 * low, amp: 0.6, decay: 0.045 }, { hz: 2460 * low, amp: 0.3, decay: 0.02 }], rnd);
      burst(out, sr, rnd, 0, 2700 * low, 1.6, 0.003, 1); burst(out, sr, rnd, 0.021, 1700 * low, 1.6, 0.003, 0.35);
      break;
    }
    // One floorboard with something to say.
    case 'board': out = make(0.8); yield* cry(out, sr, rnd, 0.02, { seconds: 0.42 * v(0.3), rough: 0.6, breath: 0.02, slope: 0.35, hz: (u) => 74 + 58 * Math.sin(Math.PI * u) + 10 * Math.sin(u * 19), env: (u) => bump(u, 0.2, 0.45) * (0.6 + 0.4 * Math.sin(u * 16) ** 2), throat: () => [[430, 80, 1], [980, 130, 0.8], [1900, 260, 0.35]] }); break;
    // Turf does not crack like wood. It ticks, and settles.
    case 'ember': out = make(0.6); grains(out, 5, 0, 0.16, 1500, 3800, 2, 0.9, 0.003); if (rnd() < 0.5) yield* swell(out, 0.08, 0.3, 260, 900, 0.6, 0.5, 0.5); break;
    // Mirror up, light in, mirror down.
    case 'shutter': out = make(0.3); burst(out, sr, rnd, 0, 2600, 1, 0.004, 1.2); burst(out, sr, rnd, 0.012, 900, 1.2, 0.007, 0.8); burst(out, sr, rnd, 0.085, 3100, 1, 0.004, 1.3); burst(out, sr, rnd, 0.098, 700, 1.2, 0.009, 0.9); break;
    // Fingertips finding the cuts on a stone, one after the other.
    case 'fingers': out = make(1.4); yield* swell(out, 0, 1.1, 900, 2600, 0.6, 0.5, 0.5); for (let k = 0; k < 9; k++) burst(out, sr, rnd, 0.08 + k * 0.115 * v(0.12), 1700 * v(0.2), 1.2, 0.006, 0.7); break;
    // A hard shoe on an old door laid flat, with a hollow under it.
    case 'shoe': out = make(0.3); yield* modes(out, sr, [{ hz: 182 * v(0.04), amp: 0.7, decay: 0.09 }, { hz: 356 * v(0.04), amp: 0.8, decay: 0.06 }, { hz: 830 * v(0.05), amp: 0.7, decay: 0.035 }, { hz: 1740 * v(0.05), amp: 0.4, decay: 0.018 }], rnd); burst(out, sr, rnd, 0, 2900 * v(0.1), 1, 0.0028, 2.2, 0.0004); burst(out, sr, rnd, 0, 1200, 0.8, 0.006, 1, 0.0004); break;
    case 'stamp': out = make(0.5); thud(out, 0, 84 * v(0.05), 0.06, 0.9); yield* modes(out, sr, [{ hz: 121, amp: 0.8, decay: 0.16 }, { hz: 243 * v(0.03), amp: 0.9, decay: 0.1 }, { hz: 540 * v(0.05), amp: 0.6, decay: 0.05 }], rnd); burst(out, sr, rnd, 0, 1500, 0.7, 0.007, 2, 0.0004); burst(out, sr, rnd, 0.024, 2600, 1, 0.004, 0.9); break;
    // Twenty-eight ounces of iron.
    case 'iron-road': out = make(0.5); { const size = v(0.05); yield* modes(out, sr, [{ hz: 1320 * size, amp: 0.7, decay: 0.12 }, { hz: 2870 * size, amp: 0.6, decay: 0.09 }, { hz: 4350 * size, amp: 0.3, decay: 0.05 }, { hz: 402, amp: 0.7, decay: 0.05 }], rnd); } burst(out, sr, rnd, 0, 1800, 0.7, 0.005, 1.8); thud(out, 0, 118 * v(0.08), 0.03, 0.9); grains(out, 14, 0.01, 0.22, 1800, 5200, 2, 0.35); break;
    case 'iron-grass': out = make(0.4); thud(out, 0, 86 * v(0.08), 0.05, 1); thud(out, 0, 208 * v(0.08), 0.02, 0.6); burst(out, sr, rnd, 0, 420, 0.9, 0.014, 1.2); yield* swell(out, 0, 0.16, 900, 2800, 0.6, 0.4, 0.5); break;
    case 'rolling': {
      // Every stone in the road, one after another, very fast.
      out = make(3.4);
      yield* swell(out, 0, 3.4, 150, 170, 0.6, 1.6, 0.02);
      for (let t = 0; t < 3.35; t += 0.011 * (0.4 + 1.3 * rnd())) { const loud = 0.2 + 0.8 * rnd() ** 2; burst(out, sr, rnd, t, 700 * v(0.4), 1.6, 0.009, 1.1 * loud); if (rnd() < 0.4) burst(out, sr, rnd, t, 2700 * v(0.35), 3, 0.005, 0.9 * loud); if (rnd() < 0.06) yield; }
      out = loopable(out, Math.floor(0.4 * sr));
      return normalise([out], 0.8);
    }
    // Boot, ash, leather and steel.
    case 'boot': out = make(0.4); thud(out, 0, 104 * v(0.06), 0.045, 1); thud(out, 0.001, 236 * v(0.06), 0.02, 0.7); burst(out, sr, rnd, 0, 620 * v(0.12), 0.8, 0.011, 1.8); burst(out, sr, rnd, 0, 1900, 0.8, 0.004, 0.7); break;
    case 'ash': out = make(0.4); yield* modes(out, sr, [{ hz: 780 * v(0.05), amp: 0.8, decay: 0.06 }, { hz: 1510 * v(0.05), amp: 1, decay: 0.05 }, { hz: 2680 * v(0.05), amp: 0.7, decay: 0.035 }, { hz: 4100, amp: 0.3, decay: 0.02 }], rnd); burst(out, sr, rnd, 0, 2300, 0.6, 0.005, 2.2); thud(out, 0, 190, 0.02, 0.6); break;
    case 'football': out = make(0.4); thud(out, 0, 128 * v(0.08), 0.05, 1); yield* modes(out, sr, [{ hz: 232 * v(0.06), amp: 0.5, decay: 0.16 }, { hz: 415 * v(0.06), amp: 0.3, decay: 0.1 }, { hz: 690 * v(0.06), amp: 0.26, decay: 0.08 }, { hz: 1080 * v(0.06), amp: 0.16, decay: 0.05 }], rnd); burst(out, sr, rnd, 0, 900, 0.8, 0.009, 1.5); break;
    case 'sliotar': out = make(0.2); thud(out, 0, 290 * v(0.08), 0.016, 0.9); burst(out, sr, rnd, 0, 1050 * v(0.1), 1.2, 0.006, 1); break;
    case 'applause': {
      // Six pairs of hands, each at its own speed, stopping one by one.
      out = make(3);
      for (let who = 0; who < 6; who++) {
        const gap = 0.19 + 0.07 * rnd(), hz = 1250 * v(0.25), until = 1.5 + 1.2 * rnd();
        for (let t = 0.02 + 0.3 * rnd(); t < until; t += gap * v(0.08)) { const a = v(0.3) * (1 - (0.55 * t) / until); burst(out, sr, rnd, t, hz * v(0.05), 1.1, 0.007, 1.4 * a); burst(out, sr, rnd, t + 0.005, hz * 1.8, 0.8, 0.006, 0.8 * a); }
        yield;
      }
      break;
    }
    case 'hands': out = make(0.3); burst(out, sr, rnd, 0, 880 * v(0.12), 0.7, 0.012, 1.6); burst(out, sr, rnd, 0.018, 1300, 0.7, 0.01, 0.8); thud(out, 0, 150, 0.02, 0.6); break;
    case 'post': out = make(2.6); yield* modes(out, sr, [{ hz: 268, amp: 0.8, decay: 1.9 }, { hz: 271.5, amp: 0.5, decay: 1.7 }, { hz: 739, amp: 1, decay: 1.3 }, { hz: 1448, amp: 0.7, decay: 0.8 }, { hz: 2394, amp: 0.45, decay: 0.45 }, { hz: 3575, amp: 0.25, decay: 0.25 }], rnd); burst(out, sr, rnd, 0, 1500, 0.7, 0.006, 1.6); thud(out, 0, 120, 0.03, 0.8); break;
    case 'net': out = make(0.9); yield* swell(out, 0, 0.5, 700, 3800, 0.5, 1.4, 0.4); grains(out, 40, 0.02, 0.5, 1800, 5200, 2, 0.4, 0.003); thud(out, 0.02, 95, 0.05, 0.5); break;
    // An engine in an open boat, some way off and coming in. Two seconds that go round, and in each of them it misses once. It is known by that.
    case 'putt': {
      out = make(2);
      for (let k = 0; k < 13; k++) {
        if (k === 9) continue;
        const at = (k * 2) / 13 + 0.004, f = (k % 2 ? 0.82 : 1) * (k === 10 ? 1.25 : 1);
        thud(out, at, 92 * v(0.03), 0.028, 0.8 * f);
        burst(out, sr, rnd, at, 330 * v(0.08), 1.6, 0.02, 1.5 * f, 0.003);
        burst(out, sr, rnd, at + 0.012, 760 * v(0.1), 1.2, 0.012, 0.6 * f, 0.002);
        yield;
      }
      break;
    }
    // A key going down on a tape machine.
    case 'recorder':
      out = make(0.3);
      burst(out, sr, rnd, 0, 1900, 1.4, 0.004, 1); thud(out, 0.004, 210, 0.014, 0.7);
      burst(out, sr, rnd, 0.06, 1200, 1.2, 0.006, 0.7);
      break;
    // A guard's whistle: two pipes in one, tuned so that they quarrel, and no pea.
    case 'overhead': {
      // A foot on a rafter, from underneath: put down slowly, by somebody who hopes you are asleep.
      out = make(1.6);
      thud(out, 0.02, 71 * v(0.08), 0.09, 1); thud(out, 0.05, 118 * v(0.08), 0.05, 0.4);
      yield* cry(out, sr, rnd, 0.22, {
        seconds: 0.75 * v(0.25), rough: 0.7, breath: 0.02, slope: 0.35, hz: (u) => 48 + 30 * Math.sin(Math.PI * u), env: (u) => bump(u, 0.2, 0.5) * 0.7,
        throat: () => [[290, 60, 1], [610, 90, 0.7], [1080, 150, 0.35]],
      });
      grains(out, 10, 0.1, 0.7, 900, 2600, 2, 0.12, 0.003);
      break;
    }
    case 'rope': {
      // Straw rope over straw, hauled down hand under hand and made fast.
      out = make(1.5);
      for (const [at, lasts, amp] of [[0, 0.42, 0.8], [0.5, 0.5, 1]] as const) {
        yield* swell(out, at, lasts, 700, 2400, 0.7, amp * 0.8, 1.3);
        yield* cry(out, sr, rnd, at + 0.1, { seconds: lasts * 0.8, rough: 0.8, breath: 0.03, slope: 0.3, hz: (u) => 70 + 60 * u, env: (u) => bump(u, 0.5, 0.4) * 0.4 * amp, throat: () => [[520, 90, 1], [1150, 140, 0.6], [2100, 260, 0.2]] });
      }
      grains(out, 40, 0, 1.1, 1200, 4200, 1.5, 0.22, 0.003);
      thud(out, 1.05, 96, 0.04, 0.5);
      break;
    }
    case 'cough': {
      // Kept in, with his mouth shut. Then the end of it gets out.
      out = make(0.95);
      for (const [at, lasts, amp] of [[0, 0.13, 0.6], [0.24, 0.2, 1]] as const) {
        burst(out, sr, rnd, at, 620, 1, 0.012, 0.5 * amp);
        yield* cry(out, sr, rnd, at, { seconds: lasts, rough: 0.6, breath: 0.5, slope: 0.5, hz: (u) => 150 - 40 * u, env: (u) => bump(u, 0.08, 0.5) * amp, throat: () => [[430, 110, 1], [1080, 170, 0.5], [2300, 300, 0.12]] });
      }
      yield* swell(out, 0.46, 0.4, 500, 1100, 0.7, 0.14);
      break;
    }
    // Dragged down the side of the box, and it takes.
    case 'match':
      out = make(1.5);
      for (let k = 0; k < 40; k++) burst(out, sr, rnd, 0.01 + 0.19 * (k / 40), 1500 + 900 * (k / 40) + 500 * rnd(), 2, 0.004, 0.5 + 0.6 * rnd());
      yield* swell(out, 0.18, 0.5, 900, 3600, 0.5, 1.7, 0.25); yield* swell(out, 0.25, 1.1, 260, 900, 0.5, 0.9, 0.4);
      grains(out, 14, 0.25, 0.7, 1400, 4200, 2, 0.4, 0.003);
      break;
    // One lump of wind, that has come round the corner of something.
    case 'gust': out = make(2); yield* swell(out, 0, 1.8, 180, 900, 0.5, 2, 0.6); yield* swell(out, 0.05, 1.1, 600, 2400, 0.7, 0.7, 0.6); break;
    // A nail that has been in since the spring, and is being asked to come out. It gives a little, and sticks, and gives.
    case 'nail': {
      out = make(0.9);
      const n = 3 + Math.floor(3 * rnd());
      for (let k = 0, at = 0.02; k < n; k++) {
        const lasts = 0.07 + 0.07 * rnd(), hz = (430 + 60 * k) * v(0.12);
        yield* cry(out, sr, rnd, at, { seconds: lasts, rough: 0.5, breath: 0.08, slope: 0.6, hz: (u) => hz * (1 + 0.22 * u), env: (u) => bump(u, 0.15, 0.35) * (0.5 + 0.5 * rnd()), throat: () => [[950, 130, 1], [1900, 220, 0.7], [3100, 400, 0.25]] });
        burst(out, sr, rnd, at, 720 * v(0.2), 2, 0.008, 0.9);
        at += lasts + 0.03 + 0.06 * rnd();
      }
      thud(out, 0.05, 140, 0.02, 0.4);
      break;
    }
    // Two nails let go one after the other, and the whole board says so.
    case 'board-off':
      out = make(1.3);
      for (const at of [0.01, 0.075]) { burst(out, sr, rnd, at, 1500 * v(0.1), 1, 0.012, 1.7); burst(out, sr, rnd, at, 640 * v(0.1), 1.4, 0.022, 1.6); }
      yield* cry(out, sr, rnd, 0, { seconds: 0.16, rough: 0.6, breath: 0.1, slope: 0.5, hz: (u) => 520 + 420 * u, env: (u) => bump(u, 0.1, 0.3) * 0.7, throat: () => [[1100, 180, 1], [2200, 300, 0.6]] });
      yield* modes(out, sr, [{ hz: 172 * v(0.06), amp: 0.9, decay: 0.2 }, { hz: 418 * v(0.06), amp: 0.7, decay: 0.15 }, { hz: 871 * v(0.06), amp: 0.42, decay: 0.09 }], rnd, 0.075);
      break;
    // Flat on the grass, and then the other end of it.
    case 'board-down':
      out = make(0.9);
      for (const [at, amp] of [[0.01, 1], [0.13 * v(0.2), 0.5]] as const) { thud(out, at, 110 * v(0.1), 0.035, 0.5 * amp); burst(out, sr, rnd, at, 640 * v(0.12), 1, 0.022, 2.4 * amp); burst(out, sr, rnd, at, 1500 * v(0.12), 1, 0.01, 1.2 * amp); yield* modes(out, sr, [{ hz: 236 * v(0.08), amp: 0.6 * amp, decay: 0.07 }, { hz: 590 * v(0.08), amp: 0.45 * amp, decay: 0.05 }], rnd, at); }
      yield* swell(out, 0.02, 0.2, 500, 1800, 0.6, 0.35, 0.3);
      break;
    // Damp turf, with somebody's notice under it. The paper goes up, the wet hisses, and after that it means it.
    case 'turf':
      out = make(6);
      yield* swell(out, 0, 1.1, 260, 1300, 0.5, 1, 0.45); yield* swell(out, 0.5, 2.6, 2300, 3300, 1, 0.28, 0.4); yield* swell(out, 1, 4.9, 200, 760, 0.5, 1.9, 0.35);
      grains(out, 16, 0.15, 1.2, 1300, 3800, 2, 0.6, 0.003); grains(out, 20, 1.4, 4, 700, 2600, 2, 0.75, 0.006);
      break;
    // One whole snore, SNORE seconds of it: in, and it rattles; a stop at the top; and out, through his lips, till there is none left.
    case 'snore': {
      out = make(3.6);
      const nose = new Biquad(sr, 'band', 520, 1.6), roof = new Biquad(sr, 'band', 1250, 1.8), lips = new Biquad(sr, 'band', 880, 3.2);
      let a = 0, b = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr, w = rnd() * 2 - 1;
        if (t < 1.7) {
          const u = t / 1.65, e = u < 1 ? Math.sin(Math.PI * u ** 0.75) ** 0.8 * (0.55 + 0.6 * u) : 0;
          a += (TAU * (27 + 13 * u + 2 * Math.sin(t * 9))) / sr;
          const flap = Math.max(0, Math.sin(a)) ** 3;
          out[i] = (nose.run(w) * 1.5 + roof.run(w)) * (0.12 + flap) * e * 1.5;
        } else if (t > 1.95 && t < 3.45) {
          const u = (t - 1.95) / 1.5, e = Math.min(1, u / 0.12) * (1 - u) ** 0.8;
          b += (TAU * (19 - 6 * u)) / sr;
          out[i] = (lips.run(w) * 2.2 + nose.run(w) * 0.8) * (0.45 + 0.55 * Math.max(0, Math.sin(b))) * e;
        }
        if ((i & 8191) === 0) yield;
      }
      break;
    }
    // Asleep still, or near it. He would like it known that he heard that.
    case 'stirs':
      out = make(1.7);
      for (let k = 0; k < 9; k++) burst(out, sr, rnd, 0.02 + 0.03 * k, 620 * v(0.1), 1.6, 0.012, 0.9 * Math.sin((Math.PI * (k + 0.5)) / 9));
      yield* cry(out, sr, rnd, 0.42, { seconds: 0.42, rough: 0.6, breath: 0.3, slope: 0.4, hz: (u) => 98 + 22 * Math.sin(Math.PI * u) - 14 * u, env: (u) => bump(u, 0.2, 0.4) * 0.9, throat: () => [[420, 110, 1], [980, 170, 0.5], [2100, 300, 0.15]] });
      burst(out, sr, rnd, 1.05, 1250, 1.5, 0.007, 0.8); yield* swell(out, 1.12, 0.5, 700, 420, 0.7, 0.5, 0.3);
      break;
    // An iron hinge with no oil on it, and the whole weight of the door.
    case 'hinge-cry':
      out = make(1.1);
      yield* cry(out, sr, rnd, 0.01, { seconds: 0.72, rough: 0.35, breath: 0.04, slope: 0.75, hz: (u) => 610 + 330 * Math.sin(Math.PI * u * 0.8) + 26 * Math.sin(u * 60), env: (u) => bump(u, 0.08, 0.3), throat: () => [[820, 160, 1], [1700, 260, 0.8], [2900, 420, 0.3]] });
      burst(out, sr, rnd, 0.76, 420, 2, 0.03, 1.2); thud(out, 0.76, 120, 0.04, 0.8);
      break;
    // A little further up off its pin: wood, and the iron under it.
    case 'off-pin':
      out = make(0.7);
      yield* swell(out, 0, 0.16, 500, 1100, 0.9, 0.45, 0.6); burst(out, sr, rnd, 0.15, 760 * v(0.1), 2, 0.012, 1);
      yield* modes(out, sr, [{ hz: 312 * v(0.05), amp: 0.5, decay: 0.05 }, { hz: 1130 * v(0.05), amp: 0.3, decay: 0.12 }, { hz: 2240 * v(0.05), amp: 0.12, decay: 0.08 }], rnd, 0.15);
      break;
    // A soft pencil on the county's paper: down a little, and up a lot.
    case 'pencil':
      out = make(0.75);
      thud(out, 0.005, 210, 0.012, 0.5);
      yield* swell(out, 0, 0.15, 1500, 1050, 1, 1, 0.5); yield* swell(out, 0.19, 0.38, 1100, 2900, 0.9, 1.3, 0.55);
      grains(out, 16, 0, 0.14, 1500, 3200, 2, 0.5, 0.002); grains(out, 40, 0.19, 0.34, 1700, 4200, 2, 0.5, 0.002);
      break;
    // A pull on a cigarette: the end of it crackles, and his lips let go of it.
    case 'smoke-in':
      out = make(1.4);
      yield* swell(out, 0.02, 1, 900, 1900, 0.8, 0.9, 0.7); grains(out, 22, 0.1, 0.85, 1600, 4400, 2, 0.5, 0.003); burst(out, sr, rnd, 1.08, 1250, 1.2, 0.006, 0.8);
      break;
    // And out again, at nothing in particular.
    case 'smoke-out': out = make(1.8); yield* swell(out, 0, 1.6, 1500, 520, 0.6, 1.1, 0.3); yield* swell(out, 0.05, 1, 2600, 1500, 0.9, 0.4, 0.3); break;
    // Said to a dog, with her mouth at his ear.
    case 'shush': out = make(0.9); yield* swell(out, 0, 0.75, 2300, 2900, 1, 1.2, 0.25); yield* swell(out, 0, 0.6, 3900, 4400, 1.2, 0.5, 0.25); break;
    // A jaw going round and round with some of Una's garden in it.
    case 'chew':
      out = make(2.6);
      for (let k = 0; k < 6; k++) { const at = 0.03 + 0.41 * k * v(0.03); grains(out, 13, at, 0.15, 700, 2900, 2, 0.7, 0.007); yield* swell(out, at + 0.12, 0.16, 300, 900, 0.7, 0.5); }
      break;
    // A long wire on poles, in a small wind, and the lamp in the roof of the kiosk.
    case 'wire': {
      out = make(9);
      const sway = new Drift(rnd, 0.6 / sr), pink = new Pink(rnd), sing = new Biquad(sr, 'band', 438, 40);
      let a = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        a += (TAU * 100) / sr;
        const hum = Math.sin(a) * 0.5 + Math.sin(2 * a + 0.4) * 0.34 + Math.sin(3 * a) * 0.2 + Math.sin(5 * a) * 0.09;
        out[i] = (hum * 0.3 + sing.run(pink.next()) * (1.6 + sway.next())) * smooth(0, 0.6, t) * (1 - smooth(8, 9, t));
        if ((i & 8191) === 0) yield;
      }
      break;
    }
    // Somebody who has rehearsed it. It could be anybody, and it has to be: one note, no lilt, and no words to be had out of it.
    case 'mutter': {
      out = make(4.6);
      let at = 0.02;
      for (const [count, rest] of [[4, 0.4], [6, 0.55], [3, 0]] as const) {
        for (let k = 0; k < count; k++) {
          const long = 0.15 * v(0.25), hz = 108 * v(0.025) * (k === count - 1 ? 0.94 : 1), a = 330 + 160 * rnd(), b = 900 + 300 * rnd();
          yield* cry(out, sr, rnd, at, { seconds: long + 0.05, rough: 0.2, breath: 0.12, slope: 0.6, hz: () => hz, env: (u) => bump(u, 0.25, 0.35) * v(0.12), throat: () => [[a, 110, 1], [b, 180, 0.4]] });
          at += long + 0.04;
        }
        at += rest;
      }
      break;
    }
    // Bakelite on its cradle, and the bell inside not quite saying anything.
    case 'receiver':
      out = make(1.3);
      for (const [at, amp] of [[0, 1], [0.07, 0.55]] as const) { burst(out, sr, rnd, at, 1250, 1.2, 0.007, 1.6 * amp); burst(out, sr, rnd, at, 480, 1.4, 0.014, 1.4 * amp); thud(out, at, 170, 0.02, 0.8 * amp); }
      yield* modes(out, sr, [{ hz: 1580, amp: 0.13, decay: 0.8 }, { hz: 1935, amp: 0.09, decay: 0.7 }], rnd, 0.07);
      break;
    // A cup on a saucer, a plate on a plate, or a fork put down: glazed clay rings high and hardly at all, on a table that is wood.
    case 'china': {
      out = make(0.6);
      const f = 1750 * v(0.18), taps = 1 + Math.floor(rnd() * 3);
      for (let k = 0, t = 0; k < taps; k++) {
        const amp = k ? 0.3 + 0.3 * rnd() : 1;
        yield* modes(out, sr, [{ hz: f, amp: 0.5 * amp, decay: 0.06 }, { hz: f * 1.63, amp: 0.36 * amp, decay: 0.045 }, { hz: f * 2.41, amp: 0.16 * amp, decay: 0.03 }], rnd, t);
        burst(out, sr, rnd, t, 2300, 1.2, 0.004, 0.35 * amp); thud(out, t, 210, 0.02, 0.28 * amp);
        t += 0.05 + 0.09 * rnd();
      }
      break;
    }
    // Stone over stone, all the way up. It takes 1.7 seconds, as the eye does to open.
    case 'lid':
      out = make(2.3);
      yield* swell(out, 0, 1.75, 150, 420, 0.8, 1.5, 1.3); yield* swell(out, 0.1, 1.6, 500, 950, 1, 0.8, 1.3);
      for (let k = 0; k < 70; k++) { const u = k / 70; burst(out, sr, rnd, 0.06 + 1.6 * u + 0.02 * rnd(), 260 + 420 * rnd(), 3, 0.012, (0.35 + 0.7 * rnd()) * Math.sin(Math.PI * (0.1 + 0.85 * u))); }
      thud(out, 1.7, 62, 0.12, 1.2); burst(out, sr, rnd, 1.7, 420, 1, 0.03, 1);
      break;
    // One, and not a long one.
    case 'moo': {
      out = make(1.7);
      const f = 128 * v(0.04);
      yield* cry(out, sr, rnd, 0.01, {
        seconds: 1.45, rough: 0.25, breath: 0.05, slope: 0.6,
        hz: (u) => f * (0.84 + 0.3 * smooth(0, 0.35, u) - 0.22 * smooth(0.65, 1, u)), env: (u) => bump(u, 0.18, 0.35),
        throat: (u) => { const o = smooth(0.12, 0.4, u) * (1 - 0.5 * smooth(0.7, 1, u)); return [[260 + 260 * o, 90, 1], [700 + 330 * o, 150, 0.6 * o + 0.1], [2300, 350, 0.1 * o]]; },
      });
      break;
    }
    // Folded iron with a bolt in it. It does not ring so much as say where she is.
    case 'cowbell': out = make(0.9); yield* modes(out, sr, [{ hz: 542, amp: 1, decay: 0.5 }, { hz: 817, amp: 0.8, decay: 0.38 }, { hz: 1290, amp: 0.35, decay: 0.2 }, { hz: 1830, amp: 0.2, decay: 0.12 }], rnd); burst(out, sr, rnd, 0, 1500, 1, 0.003, 0.5); break;
    // The hammer falls, and hops, and falls again a good deal softer.
    case 'anvil':
      out = make(1.6);
      for (const [at, amp] of [[0, 1], [0.21, 0.22]] as const) {
        const one = make(1.6 - at);
        yield* modes(one, sr, [{ hz: 418 * v(0.006), amp: 0.5, decay: 0.5 }, { hz: 1046, amp: 1, decay: 1.1 }, { hz: 1683, amp: 0.5, decay: 0.7 }, { hz: 2790, amp: 0.35, decay: 0.4 }], rnd);
        thud(one, 0, 150, 0.03, 1.4); burst(one, sr, rnd, 0, 1300, 0.7, 0.006, 1.6);
        const s = Math.floor(at * sr);
        for (let i = 0; i < one.length && s + i < out.length; i++) out[s + i]! += one[i]! * amp;
      }
      break;
    // Red iron, going where it should not.
    case 'quench': out = make(2); thud(out, 0, 70, 0.1, 1.2); yield* swell(out, 0, 1.9, 900, 2300, 0.5, 2, 0.25); grains(out, 70, 0.02, 1.3, 900, 2600, 2, 0.5, 0.006); break;
    case 'growl': {
      // A big soft dog who has never had to do it before: low, with his mouth shut, and he runs out of breath and starts again.
      out = make(2.6);
      for (const [at, lasts, hz, amp] of [[0, 1.3, 82, 0.8], [1.42, 1.1, 90, 1]] as const) {
        const f = hz * v(0.05);
        yield* cry(out, sr, rnd, at, { seconds: lasts, rough: 1, breath: 0.16, slope: 0.35, hz: (u) => f * (0.92 + 0.14 * u + 0.03 * Math.sin(u * 170)), env: (u) => bump(u, 0.3, 0.3) * amp, throat: () => [[330, 130, 1], [760, 190, 0.6], [1500, 300, 0.18]] });
      }
      break;
    }
    case 'oar-snap': {
      // Ash, across the grain: two fibres first, then all of it, and the blade slaps the water on its way.
      out = make(1.5);
      for (const [at, amp] of [[0, 0.5], [0.09, 0.4], [0.15, 1.7]] as const) { burst(out, sr, rnd, at, 1300 * v(0.2), 0.7, 0.007, amp); burst(out, sr, rnd, at + 0.003, 2700 * v(0.2), 1, 0.003, amp * 0.5); }
      grains(out, 30, 0.15, 0.16, 900, 3600, 1.5, 0.5, 0.003);
      thud(out, 0.15, 128, 0.05, 1.1); thud(out, 0.62, 74, 0.06, 0.5);
      yield* swell(out, 0.6, 0.55, 420, 1700, 0.6, 0.7, 0.5);
      break;
    }
    case 'scoop': {
      // A tin through a foot of water, and what was in it going over the side.
      out = make(1.4);
      yield* swell(out, 0, 0.36, 350, 1300, 0.7, 0.9, 0.8);
      yield* modes(out, sr, [{ hz: 640 * v(0.05), amp: 0.16, decay: 0.05 }, { hz: 1490 * v(0.05), amp: 0.08, decay: 0.04 }], rnd);
      yield* swell(out, 0.62, 0.5, 600, 2300, 0.5, 1, 0.45);
      for (let b = 0; b < 14; b++) bubble(out, sr, 0.68 + 0.45 * rnd(), 300 + 700 * rnd(), 0.03, 0.25 * rnd());
      break;
    }
    case 'packie': {
      // Two notes through his teeth, the second lower. The sheep sit down when they hear it.
      out = make(1.5);
      const air = new Biquad(sr, 'band', 1900, 3);
      let a = 0;
      for (const [from, lasts, hz, amp] of [[0, 0.36, 1975, 0.9], [0.44, 0.78, 1480, 1]] as const) for (let i = 0, s = Math.floor(from * sr); i < lasts * sr; i++) {
        const t = i / sr, e = smooth(0, 0.035, t) * (1 - smooth(lasts - 0.16, lasts, t));
        a += (TAU * hz * (1 - 0.05 * Math.exp(-t / 0.03) - 0.05 * smooth(lasts * 0.6, lasts, t) + 0.006 * Math.sin(TAU * 5.2 * t))) / sr;
        out[s + i]! += (Math.sin(a) + 0.12 * Math.sin(2 * a) + 0.5 * air.run(rnd() * 2 - 1)) * e * amp;
        if (i % SLICE === 0) yield;
      }
      break;
    }
    case 'garda': {
      out = make(1.25);
      const air = new Biquad(sr, 'band', 2300, 2);
      let a = 0, b = 0;
      for (const [from, lasts] of [[0, 0.3], [0.42, 0.62]] as const) for (let i = 0, s = Math.floor(from * sr); i < lasts * sr; i++) {
        const t = i / sr, e = smooth(0, 0.02, t) * (1 - smooth(lasts - 0.07, lasts, t));
        // He has been running, and there is not much breath behind it.
        const blow = 1 - 0.035 * Math.exp(-t / 0.04) - 0.03 * smooth(lasts * 0.6, lasts, t) + 0.004 * Math.sin(TAU * 6 * t);
        a += (TAU * 2090 * blow) / sr; b += (TAU * 2330 * blow) / sr;
        out[s + i]! += (Math.sin(a) + 0.85 * Math.sin(b) + 0.1 * Math.sin(2 * a) + 0.6 * air.run(rnd() * 2 - 1)) * e;
        if (i % SLICE === 0) yield;
      }
      break;
    }
    // Keys on a ring. They are picked up, and put in a pocket.
    case 'keys': out = make(0.8); for (let k = 0; k < 9; k++) burst(out, sr, rnd, 0.01 + 0.55 * rnd() ** 1.2, 2600 + 2600 * rnd(), 14, 0.02 + 0.03 * rnd(), 0.35 + 0.5 * rnd()); break;
    // An old lock with a big key in it: the wards, the bolt going over, and the plate it goes into.
    case 'lock':
      out = make(0.75);
      for (let k = 0; k < 5; k++) burst(out, sr, rnd, 0.01 + 0.042 * k * v(0.1), 1500 + 700 * rnd(), 9, 0.005, 0.24 + 0.05 * k);
      burst(out, sr, rnd, 0.25, 1250, 2.2, 0.012, 1.1); thud(out, 0.252, 132, 0.045, 0.8); burst(out, sr, rnd, 0.254, 640, 5, 0.05, 2); yield* modes(out, sr, [{ hz: 740, amp: 0.3, decay: 0.16 }, { hz: 1180, amp: 0.24, decay: 0.12 }, { hz: 1910, amp: 0.13, decay: 0.08 }], rnd, 0.252); burst(out, sr, rnd, 0.29, 2100, 12, 0.03, 0.22);
      break;
    // A heavy door, into a frame that swelled years ago. Nothing is turned in the lock.
    case 'cell-shut':
      out = make(1.3);
      for (let k = 0; k < 7; k++) burst(out, sr, rnd, 0.02 + 0.045 * k, 380 + 60 * rnd(), 7, 0.012, 0.25);
      thud(out, 0.4, 74, 0.09, 1.3); burst(out, sr, rnd, 0.4, 240, 0.8, 0.05, 1.7); burst(out, sr, rnd, 0.402, 1100, 0.8, 0.014, 1.9); yield* modes(out, sr, [{ hz: 560, amp: 0.34, decay: 0.3 }, { hz: 870, amp: 0.24, decay: 0.22 }, { hz: 1340, amp: 0.13, decay: 0.14 }], rnd, 0.4);
      thud(out, 0.55, 96, 0.03, 0.3);
      break;
    // The same door, lifted a half inch.
    case 'cell-lift':
      out = make(1.5);
      burst(out, sr, rnd, 0.02, 900, 1, 0.012, 0.7); thud(out, 0.02, 120, 0.03, 0.6);
      for (let k = 0; k < 22; k++) burst(out, sr, rnd, 0.25 + 0.9 * (k / 22) ** 0.8, 520 + 14 * k + 40 * rnd(), 16, 0.016, 0.16 + 0.12 * rnd());
      break;
    case 'referee': {
      // A pea in a whistle.
      out = make(0.95);
      const air = new Biquad(sr, 'band', 2900, 5);
      let a = 0, b = 0;
      for (let i = 0; i < 0.8 * sr; i++) {
        const t = i / sr, pea = 0.5 + 0.5 * Math.sin(TAU * 34 * t);
        a += (TAU * (2790 + 70 * pea)) / sr; b += (TAU * (2985 + 60 * pea)) / sr;
        out[i] = (Math.sin(a) + 0.8 * Math.sin(b) + air.run(rnd() * 2 - 1) * 1.2) * (0.35 + 0.65 * pea) * smooth(0, 0.015, t) * (1 - smooth(0.68, 0.8, t));
        if (i % SLICE === 0) yield;
      }
      break;
    }
    // A quarter of a tonne on a foot the size of a saucer. Unshod, so stone clops but never rings.
    case 'hoof-grass': out = make(0.42); thud(out, 0, 72 * v(0.1), 0.045, 0.7); thud(out, 0.002, 172 * v(0.12), 0.026, 0.95); burst(out, sr, rnd, 0, 390 * v(0.15), 1.1, 0.014, 1.5); yield* swell(out, 0, 0.12, 420, 1500, 0.5, 1, 0.5); yield* swell(out, 0.05, 0.2, 1500, 3600 * v(0.2), 0.7, 0.2, 0.7); grains(out, 7, 0.05, 0.25, 900, 3000, 2, 0.16); break;
    case 'hoof-rock': {
      out = make(0.34);
      const size = v(0.1);
      thud(out, 0, 96 * size, 0.024, 0.7);
      yield* modes(out, sr, [{ hz: 640 * size, amp: 0.55, decay: 0.075 }, { hz: 1130 * size, amp: 0.7, decay: 0.055 }, { hz: 1890 * size, amp: 0.3, decay: 0.035 }], rnd);
      burst(out, sr, rnd, 0, 1300 * size, 1, 0.006, 1.1); burst(out, sr, rnd, 0.032 * v(0.2), 2300 * size, 1.4, 0.007, 0.4); grains(out, 6, 0.02, 0.16, 2200, 5000, 2, 0.14);
      break;
    }
    case 'hoof-sand': out = make(0.42); thud(out, 0, 68 * v(0.1), 0.045, 0.6); thud(out, 0.002, 150 * v(0.1), 0.024, 0.6); burst(out, sr, rnd, 0, 320 * v(0.15), 0.9, 0.016, 1); yield* swell(out, 0, 0.2, 300, 1000, 0.6, 1, 0.5); grains(out, 24, 0.04, 0.28, 1300, 4300, 1, 0.14); break;
    case 'hoof-water': out = make(0.8); thud(out, 0, 66 * v(0.1), 0.05, 0.8); yield* swell(out, 0, 0.4, 380, 3000, 0.5, 1.5, 0.4); grains(out, 34, 0.08, 0.6, 1600, 5200, 3, 0.26, 0.003); for (let b = 0; b < 9; b++) bubble(out, sr, 0.08 + 0.5 * rnd(), 350 + 800 * rnd(), 0.03, 0.3 * rnd()); break;
    case 'hooves': {
      // One animal of a herd going by at speed: two bounds of it, from far enough off to be soft.
      out = make(1.1);
      const bound = 0.42 * v(0.06);
      for (let k = 0; k < 2; k++) for (const [at, loud] of [[0, 0.7], [0.15, 0.85], [0.32, 1], [0.46, 0.8]] as const) { const t = 0.005 + (k + at) * bound * v(0.02); thud(out, t, 76 * v(0.15), 0.035, 0.7 * loud); thud(out, t, 165 * v(0.15), 0.022, 0.8 * loud); yield* swell(out, t, 0.09, 380, 1300, 0.5, 0.5 * loud, 0.5); }
      break;
    }
    case 'tack': {
      out = make(0.6);
      yield* cry(out, sr, rnd, 0.01, { seconds: 0.3 * v(0.3), rough: 0.8, breath: 0.02, slope: 0.2, hz: (u) => 62 + 46 * Math.sin(Math.PI * u) * v(0.05), env: (u) => bump(u, 0.2, 0.5), throat: () => [[820, 130, 1], [1650, 220, 0.7], [2900, 380, 0.3]] });
      yield* swell(out, 0.05, 0.25, 500, 1300, 0.6, 0.12);
      break;
    }
    case 'clash': {
      out = make(0.6);
      const size = v(0.12);
      yield* modes(out, sr, [{ hz: 410 * size, amp: 1, decay: 0.13 }, { hz: 930 * size, amp: 0.8, decay: 0.09 }, { hz: 1720 * size, amp: 0.5, decay: 0.06 }, { hz: 2650 * size, amp: 0.25, decay: 0.04 }], rnd);
      burst(out, sr, rnd, 0, 1500, 0.8, 0.006, 1.6); thud(out, 0, 85, 0.05, 0.9);
      break;
    }
    case 'drip': out = make(0.4); bubble(out, sr, 0.004, 900 * v(0.3), 0.022, 1); if (rnd() < 0.5) bubble(out, sr, 0.075 * v(0.3), 1350 * v(0.3), 0.012, 0.35); burst(out, sr, rnd, 0, 4200, 2, 0.0015, 0.25); break;
    // Bladder weed settling: small wet pops, close together and then not.
    case 'weed': out = make(0.9); grains(out, 34, 0, 0.75, 1600, 6000, 4, 0.8, 0.0016); for (let k = 0; k < 6; k++) bubble(out, sr, 0.6 * rnd(), 700 + 800 * rnd(), 0.007, 0.35); break;
    case 'pool': out = make(3.2); bubble(out, sr, 0, 1100, 0.014, 0.5); yield* modes(out, sr, [[1, 1, 2.8], [1.003, 0.6, 2.4], [2.32, 0.16, 0.9]].map(([r, amp, decay]) => ({ hz: midiToHz(POOL_NOTE) * r!, amp: amp!, decay: decay! })), rnd); for (let i = 0; i < 0.03 * sr; i++) out[i]! *= i / (0.03 * sr); break;
    case 'timber': {
      // A long plank taking weight: it sticks and slips, faster and then slower, and the hull answers.
      out = make(2.4);
      const turn = 0.35 + 0.4 * rnd();
      yield* cry(out, sr, rnd, 0.02, {
        seconds: 1.5 * v(0.25), rough: 0.7, breath: 0.03, slope: 0.35,
        hz: (u) => 34 + 62 * Math.sin(Math.PI * Math.min(1, u / (2 * turn))) + 14 * Math.sin(u * 17), env: (u) => bump(u, 0.12, 0.45) * (0.6 + 0.4 * Math.sin(u * 23) ** 2),
        throat: () => [[310, 60, 1], [720, 90, 0.8], [1280, 150, 0.45], [2300, 300, 0.15]],
      });
      thud(out, 1.35 * v(0.2), 88 * v(0.15), 0.07, 0.5);
      break;
    }
    case 'whale-fall': {
      // Forty tonnes, flat. The slap, the hole it leaves, and the sea closing over.
      out = make(5);
      burst(out, sr, rnd, 0.01, 900, 0.5, 0.05, 2.2); thud(out, 0.01, 41, 0.42, 1.7); yield;
      yield* swell(out, 0, 2.4, 130, 2600, 0.4, 2.4, 0.3);
      yield* swell(out, 0.7, 3.6, 900, 3600, 0.4, 0.75, 0.45);
      grains(out, 120, 0.5, 3, 1400, 5000, 2, 0.3, 0.004);
      break;
    }
    case 'ribbons': {
      // Strips of old cloth, each cracking at its own pace.
      out = make(5);
      for (let k = 0; k < 5; k++) {
        let t = 0.3 * rnd();
        const pace = 0.085 + 0.06 * rnd(), hz = 900 * v(0.45);
        while (t < 4.8) { burst(out, sr, rnd, t, hz * v(0.2), 0.9, 0.009, 0.25 + 0.75 * rnd() ** 2, 0.004); t += pace * v(0.45); }
        yield;
      }
      out = loopable(out, Math.floor(0.6 * sr));
      return normalise([out], 0.8);
    }
    case 'flock': {
      out = make(6);
      const over = Math.floor(0.7 * sr);
      for (let k = 0; k < 24; k++) {
        const beat = 0.15 * v(0.2), hz = 480 * v(0.35), start = rnd() * 6, loud = 0.4 + 0.6 * rnd();
        for (let j = 0; j < 9; j++) burst(out, sr, rnd, (start + j * beat) % 5.9, hz, 0.8, 0.024, loud * Math.sin((Math.PI * (j + 1)) / 10), 0.018);
        yield;
      }
      out = loopable(out, over);
      return normalise([out], 0.8);
    }
    case 'tide': {
      // A whole sea changing its mind.
      out = make(9);
      yield* swell(out, 0, 8.6, 60, 520, 0.4, 3, 0.55); yield;
      yield* swell(out, 0.6, 7.6, 700, 3200, 0.4, 0.8, 0.6); yield;
      thud(out, 0.1, 37, 1.1, 1.6); yield;
      for (let b = 0; b < 90; b++) { bubble(out, sr, 2.5 + 5.5 * rnd(), 180 + 700 * rnd(), 0.05, 0.3 * rnd()); if (b % 12 === 0) yield; }
      level = 0.9;
      break;
    }
  }
  yield;
  tail(out, sr * 0.04);
  return normalise([out], level);
}

/** A bubble rises in pitch as it shrinks. */
function bubble(out: Float32Array, sr: number, at: number, hz: number, decay: number, amp: number) {
  const s = Math.floor(at * sr);
  let ph = 0;
  for (let i = 0; i < decay * 6 * sr && s + i < out.length; i++) {
    const t = i / sr;
    ph += (TAU * hz * (1 + t * 7)) / sr;
    out[s + i]! += Math.sin(ph) * amp * Math.exp(-t / decay) * Math.min(1, t / 0.003);
  }
}
