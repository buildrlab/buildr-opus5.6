/*
 * People. A pair of folds that buzz, and a mouth that changes shape around the buzz, which is all a voice is. There are no
 * words in it: they lilt, the way a kitchen does when nobody has brought a fiddle. No browser APIs, as in dsp.ts.
 */
import { Biquad, Drift, midiToHz, smooth, type Random, type Render } from './dsp';

export type Vowel = 'a' | 'e' | 'i' | 'o' | 'u' | 'uh';
export type Onset = '' | 'd' | 'dl' | 'l' | 'r' | 'n' | 'm' | 'h' | 'b' | 't' | 'g' | 'y' | 's';

export interface Syllable {
  /** Seconds from the start. */
  at: number;
  length: number;
  midi: number;
  force: number;
  on: Onset;
  vowel: Vowel;
  /** Where the vowel ends up, if it moves. */
  to?: Vowel;
  /** Closed at the end: the lips, or the tongue. */
  end?: 'm' | 'n';
  /** Semitones it falls or climbs by the time it is over. Talk does this, song does not. */
  bend?: number;
}

export interface Throat {
  /** 1 is a man of middling size. Smaller people have shorter throats, so a bigger number. */
  size: number;
  /** 0 hard and ringing .. 1 soft. */
  soft: number;
  breath: number;
  /** Cents the pitch strays by itself. */
  wander: number;
  /** How gravelly, 0..1. */
  gravel: number;
  vibrato: number;
}

const F: Record<Vowel, readonly [number, number, number]> = { a: [720, 1150, 2450], e: [520, 1800, 2500], i: [310, 2200, 2950], o: [480, 880, 2400], u: [330, 900, 2250], uh: [580, 1250, 2420] };
/** What the mouth does before the vowel: formants, how much gets out, and for how long. */
const SHAPES: Record<Exclude<Onset, ''>, { f: readonly [number, number, number]; open: number; time: number; shut?: boolean; puff?: number; at?: number }> = {
  d: { f: [250, 1750, 2700], open: 0.1, time: 0.036, shut: true, puff: 0.2, at: 3600 },
  dl: { f: [330, 1250, 2650], open: 0.22, time: 0.05, shut: true, puff: 0.1, at: 3200 },
  b: { f: [230, 850, 2250], open: 0.1, time: 0.036, shut: true, puff: 0.1, at: 1100 },
  g: { f: [250, 2050, 2400], open: 0.08, time: 0.036, shut: true, puff: 0.16, at: 2100 },
  t: { f: [300, 1750, 2700], open: 0, time: 0.05, shut: true, puff: 0.42, at: 4200 },
  s: { f: [320, 1700, 2650], open: 0, time: 0.085, puff: 0.5, at: 5600 },
  h: { f: [560, 1350, 2450], open: 0.1, time: 0.05, puff: 0.3, at: 1500 },
  l: { f: [350, 1150, 2700], open: 0.42, time: 0.055 },
  r: { f: [360, 1150, 1650], open: 0.46, time: 0.055 },
  y: { f: [290, 2250, 2950], open: 0.55, time: 0.05 },
  n: { f: [270, 1450, 2500], open: 0.34, time: 0.055 },
  m: { f: [260, 1000, 2250], open: 0.32, time: 0.06 },
};

interface Shape { at: number; f: readonly [number, number, number]; open: number; quick: number }

const BLOCK = 48;
const TAU = Math.PI * 2;
/** Silence before the first syllable, room for its consonant. */
export const INTAKE = 0.1;

export function* sing(who: Throat, line: readonly Syllable[], sr: number, rnd: Random): Render {
  const last = line[line.length - 1]!;
  const out = new Float32Array(Math.ceil((INTAKE + last.at + last.length + 0.14) * sr));
  const shapes: Shape[] = [];
  const puffs: { at: number; hz: number; loud: number; long: number }[] = [];
  line.forEach((s, i) => {
    const prev = line[i - 1];
    const rested = !prev || prev.at + prev.length < s.at - 0.03;
    if (s.on) {
      const c = SHAPES[s.on], from = s.at - c.time * (c.shut || s.on === 's' ? 1 : 0.6);
      shapes.push({ at: from, f: c.f, open: rested && c.shut ? 0.03 : c.open, quick: c.shut ? 0.007 : 0.012 });
      if (c.puff) puffs.push({ at: s.on === 's' || s.on === 'h' ? from : s.at - 0.004, hz: c.at!, loud: c.puff * s.force, long: s.on === 's' || s.on === 'h' ? c.time : 0.012 });
    }
    const start = s.at + (s.on && !SHAPES[s.on].shut && s.on !== 's' ? SHAPES[s.on].time * 0.4 : 0);
    shapes.push({ at: start, f: F[s.vowel], open: 1, quick: s.on === 'dl' ? 0.02 : 0.013 });
    if (s.to) shapes.push({ at: s.at + s.length * 0.42, f: F[s.to], open: 0.94, quick: Math.min(0.09, s.length * 0.22) });
    const next = line[i + 1];
    if (s.end) shapes.push({ at: s.at + s.length * (s.length > 0.4 ? 0.72 : 0.58), f: SHAPES[s.end].f, open: 0.4, quick: 0.018 });
    if (!next || next.at > s.at + s.length + 0.03) shapes.push({ at: s.at + s.length - 0.02, f: s.end ? SHAPES[s.end].f : F[s.to ?? s.vowel], open: 0, quick: 0.028 });
  });
  shapes.sort((a, b) => a.at - b.at);

  const dt = BLOCK / sr;
  const lowest = midiToHz(Math.min(...line.map((s) => s.midi + Math.min(0, s.bend ?? 0))) - 1);
  const top = Math.min(6200, sr * 0.44), most = Math.min(64, Math.floor(top / lowest));
  const amp = new Float64Array(most + 1), step = new Float64Array(most + 1);
  const f = [...shapes[0]!.f] as [number, number, number];
  const wander = new Drift(rnd, dt * 4), quake = new Drift(rnd, dt * 26), swell = new Drift(rnd, dt * 5), rate = new Drift(rnd, dt * 0.8);
  let phase = rnd() * TAU, vib = rnd() * TAU, pitch = line[0]!.midi - 1.5, open = 0, power = 0, k = 0, s = 0;
  const hiss = [new Biquad(sr, 'band', 600, 3), new Biquad(sr, 'band', 1500, 4), new Biquad(sr, 'band', 2700, 4)] as const;
  const wide = [80, 100, 150, 260] as const;

  for (let i = 0, block = 0; i < out.length; i += BLOCK, block++) {
    const t = i / sr - INTAKE;
    while (k + 1 < line.length && t >= line[k + 1]!.at - 0.02) k++;
    while (s + 1 < shapes.length && t >= shapes[s + 1]!.at) s++;
    const syl = line[k]!, since = t - syl.at;
    const shape = t < shapes[0]!.at ? undefined : shapes[s]!;
    const go = 1 - Math.exp(-dt / (shape?.quick ?? 0.01));
    const at = shape?.f ?? shapes[0]!.f;
    for (let n = 0; n < 3; n++) f[n]! += (at[n]! - f[n]!) * go;
    open += ((shape?.open ?? 0) - open) * go;

    const long = syl.length > 0.36 ? smooth(0.22, 0.7, since) : 0;
    vib += TAU * 5.1 * (1 + 0.12 * rate.next()) * dt;
    const goal = syl.midi + (syl.bend ?? 0) * smooth(0, 1, since / syl.length) - 0.5 * Math.exp(-Math.max(0, since) / 0.03);
    pitch += (goal - pitch) * (1 - Math.exp(-dt / 0.017));
    const shake = quake.next() * who.gravel;
    const hz = midiToHz(pitch + (wander.next() * who.wander + shake * 22 + Math.sin(vib) * long * who.vibrato) / 100);
    power += (syl.force ** 1.3 * (syl.length > 0.4 ? 0.88 + 0.14 * Math.sin(Math.PI * Math.max(0, Math.min(1, since / syl.length))) : 1) - power) * (1 - Math.exp(-dt / 0.02));
    const level = open * power * (1 + 0.06 * swell.next() + 0.16 * shake);

    if ((block & 1) === 0) {
      const tilt = 0.86 + 0.5 * who.soft + 0.35 * (1 - power);
      const count = Math.min(most, Math.floor(top / hz));
      for (let n = 1; n <= most; n++) {
        let a = 0;
        if (n <= count) {
          const x = hz * n;
          a = level / n ** tilt;
          for (let j = 0; j < 4; j++) { const c = (j < 3 ? f[j]! : 3500) * who.size, r = x / c, w = (wide[j]! * (1 + 0.5 * who.soft) * x) / (c * c); a /= Math.sqrt((1 - r * r) ** 2 + w * w); }
          // A real throat loses the top more slowly than four pipes in a row would.
          a *= 1 + (x / 3000) ** 2;
        }
        step[n] = (a - amp[n]!) / (2 * BLOCK);
      }
    }
    const stop = Math.min(BLOCK, out.length - i), dp = (TAU * hz) / sr;
    let puff = 0, puffHz = 0;
    for (const p of puffs) if (t >= p.at && t < p.at + p.long + 0.03) { puff = p.loud * smooth(0, 0.002 + p.long * 0.3, t - p.at) * Math.exp(-Math.max(0, t - p.at - p.long) / 0.008); puffHz = p.hz; }
    if (puff) hiss[2].set(puffHz * who.size ** 0.5, 1.2); else hiss[2].set(f[2] * who.size, 4);
    hiss[0].set(f[0] * who.size, 3); hiss[1].set(f[1] * who.size, 4);
    const air = who.breath * level * 0.16;
    for (let j = 0; j < stop; j++) {
      phase += dp;
      const c2 = 2 * Math.cos(phase);
      let s0 = 0, s1 = Math.sin(phase), sum = 0;
      for (let n = 1; n <= most; n++) { sum += (amp[n]! += step[n]!) * s1; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2; }
      // Breath comes in puffs too, one for each time the folds open.
      const w = (rnd() * 2 - 1) * (0.55 + 0.45 * Math.sin(phase));
      out[i + j] = sum * 0.16 + (hiss[0].run(w) + hiss[1].run(w) * 0.7) * air + hiss[2].run(w) * (puff ? puff * 0.6 : air * 0.5);
    }
    phase %= TAU;
    if ((block & 31) === 31) yield;
  }
  return [out];
}

/** Five who sing, and whoever comes to live on the island. */
export const SINGERS = {
  lead: { size: 1.02, soft: 0.25, breath: 0.35, wander: 9, gravel: 0.25, vibrato: 14 },
  bass: { size: 0.95, soft: 0.4, breath: 0.4, wander: 8, gravel: 0.4, vibrato: 10 },
  alto: { size: 1.16, soft: 0.35, breath: 0.45, wander: 9, gravel: 0.08, vibrato: 18 },
  high: { size: 1.2, soft: 0.5, breath: 0.6, wander: 10, gravel: 0.04, vibrato: 20 },
} as const satisfies Record<string, Throat>;
export type Singer = keyof typeof SINGERS;
export const isSinger = (part: string): part is Singer => part in SINGERS;
