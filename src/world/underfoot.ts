import { CELL, M, N, type Island } from './island';
import { shared } from './atmosphere';
import type { LandTextures } from './land';

export type Growth = 'bare' | 'cropped' | 'long' | 'bracken' | 'rushes' | 'heather';
/** What her legs go through at a place, and how deep it is there: 0 is nothing to brush against, 1 is up to the thigh. */
export interface Underfoot { kind: Growth; tall: number; bare: Bare | null }
/** What shows where nothing grows, when the map of the land would say otherwise: earth beaten hard at a door, black peat, the stones the storms have thrown up, sand still wet from the tide, the weed it left.
 *  A road is packed clay with small stones where the wheels run, green between them and at its sides, and has water standing in it. */
export type Bare = 'track' | 'green' | 'puddle' | 'earth' | 'peat' | 'stones' | 'sand' | 'wet-sand' | 'weed';

const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Pixels = { image: { data: ArrayLike<number>; width: number } };

/** One channel of a texture where the shader would read it, 0 to 1, in texels. */
const read = (t: Pixels, u: number, v: number, c: number, wrap: boolean) => {
  const { data, width: n } = t.image, x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y;
  const at = (i: number, j: number) => { const p = wrap ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i)), q = wrap ? ((j % n) + n) % n : Math.min(n - 1, Math.max(0, j)); return data[(q * n + p) * 4 + c] / 255; };
  return mix(mix(at(x, y), at(x + 1, y), fx), mix(at(x, y + 1), at(x + 1, y + 1), fx), fy);
};
const noise = (x: number, z: number, scale: number, c = 0) => { const t = shared.tNoise.value as unknown as Pixels; return read(t, x * scale * 256 - 0.5, z * scale * 256 - 0.5, c, true); };

/**
 * The same rules the grass is drawn by (plants.ts), asked of one place, so that what she hears round her legs is what she sees there.
 * Good for either map. Meant for once a step, not for every blade.
 */
export class Feel {
  private cells = new Map<number, { x: number; z: number; r: number; tall: number }[]>();
  private out: Underfoot = { kind: 'bare', tall: 0, bare: null };
  constructor(private island: Island, private tex: LandTextures, bracken: readonly { x: number; z: number; s: number }[], private way?: { tWay: { value: unknown } }) {
    for (const b of bracken) { const k = this.key(b.x, b.z), q = { x: b.x, z: b.z, r: 0.85 * b.s, tall: Math.min(1, 0.9 * b.s) }; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(q); }
  }
  private key(x: number, z: number) { return (Math.floor(x / 3) + 1024) * 2048 + Math.floor(z / 3) + 1024; }

  /** The road as land.ts draws it. Up on the mountain it is grit and flags, as the map of the land has it. */
  private road(x: number, z: number, path: number, up: number): Bare | null {
    const home = (this.tex as unknown as { uFar: { value: { x: number; y: number; z: number; w: number }[] } }).uFar.value[4], { way, island: I } = this;
    if (path < 0.45 || I.heightAt(x, z) > 62) return null;
    const pool = noise(x + 0.17 / 0.083, z + 0.17 / 0.083, 0.083) * 0.74 + noise(x, z, 0.27) * 0.26 + 0.02;
    if (up > 0.997 && path > 0.7 && pool < 0.226 + 0.1 * Math.max(shared.uAtm.value[7], shared.uAtm.value[177] * 0.72)) return 'puddle';
    if (home.w > 0.5 && Math.hypot(x - home.x, z - home.y) < home.z * 0.9) return 'earth';
    if (I.pathAt(x, z) < 0.45) return null;
    if (way) {
      const t = way.tWay.value as Pixels, n = (N - 1) / 2, { data, width } = t.image, i = Math.round(x / CELL + n), j = Math.round(z / CELL + n), o = (j * width + i) * 2;
      if (data[o + 1] / 32 < 4.2) {
        const off = Math.abs((data[o] - 128) / 16 + (noise(x + 0.31 / 0.052, z + 0.31 / 0.052, 0.052) - 0.5) * 1.1), fine = noise(x, z, 0.061);
        if (off > 1.6 || (off < 0.42 && noise(x, z, 0.017) * 0.35 + fine * 0.65 > 0.4)) return 'green';
      }
    }
    return 'track';
  }

  /** The beach as land.ts draws it: a ridge of stones at its head, broken into drifts, a thin line of them lower down, weed where the tide turned, and firm wet sand below that. */
  private shore(x: number, z: number, h: number): Bare {
    const n1 = noise(x, z, 0.017), n2 = (noise(x, z, 0.061) * 0.55 + noise(x * 0.81 + z * 0.59, z * 0.81 - x * 0.59, 0.041) * 0.45 - 0.5) * 1.35 + 0.5, wave = (n1 - 0.5) * 1.3 + (n2 - 0.5) * 0.5;
    const drift = noise(x + 0.17 / 0.037, z + 0.17 / 0.037, 0.037) * 0.62 + noise(z, x, 0.19) * 0.38 - 0.5;
    const bank = ease(0.44, 0.86, 0.8 * Math.max(ease(0.75, 0.15, Math.abs(h - 3.25 - wave)), 0.86 * ease(0.17, 0.03, Math.abs(h - 1.95 - wave * 0.5))) + drift * 1.35) * ease(1.45, 1.75, h);
    if (bank > 0.3) return 'stones';
    const turned = h - 1 - (n1 - 0.5) * 0.7 - (n2 - 0.5) * 0.28;
    return Math.abs(turned) < 0.045 && noise(x, z, 0.039, 1) > 0.3 ? 'weed' : turned < 0 ? 'wet-sand' : 'sand';
  }

  /** The answer is the same object every time: copy what is to be kept. */
  at(x: number, z: number, away: boolean): Underfoot {
    const { out, island: I, tex } = this, splat = tex.tSplat.value as unknown as Pixels, ground = tex.tGround.value as unknown as Pixels;
    const say = (kind: Growth, tall: number) => { out.kind = kind; out.tall = Math.min(1, Math.max(0, tall)); return out; };
    out.bare = null;
    if (!away) {
      let deep = 0;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const b of this.cells.get(this.key(x + i * 3, z + j * 3)) ?? []) deep = Math.max(deep, b.tall * ease(b.r + 0.25, b.r * 0.6, Math.hypot(b.x - x, b.z - z)));
      if (deep > 0.15) return say('bracken', deep);
      const h = I.heightAt(x, z);
      if (I.pierAt(x, z)) return say('bare', 0);
      if (h < 5 && I.sandAt(x, z) > 0.5 && I.slopeAt(x, z) < 0.3) { out.bare = this.shore(x, z, h); return say('bare', 0); }
      if (h < 1.4) return say('bare', 0);
    }
    const m = (M - 1) / 2, n = (N - 1) / 2, sp = (c: number) => read(splat, x / (CELL * 2) + m, z / (CELL * 2) + m, c, false), gr = (c: number) => read(ground, x / CELL + n, z / CELL + n, c, false);
    const path = sp(0), nx = gr(0) * 2 - 1, nz = gr(1) * 2 - 1, up = Math.sqrt(Math.max(0.02, 1 - nx * nx - nz * nz)), fine = noise(x, z, 0.061);
    if (!away) { const road = this.road(x, z, path, up); if (road) { out.bare = road; return say('bare', 0); } }
    const grows = ease(0.66, 0.34, path) * ease(0.52, 0.28, sp(2)) * ease(0.76, 0.84, up);
    if (grows < 0.3) {
      // (the map of the land, which is not what is drawn, knows of the roads and has said so already)
      if (!away && up > 0.86) out.bare = path > 0.5 && I.pathAt(x, z) < 0.45 ? 'earth' : sp(2) > 0.45 && I.sandAt(x, z) < 0.3 ? 'peat' : null;
      return say('bare', 0);
    }
    const heath = ease(0.40, 0.60, sp(1) + (fine - 0.5) * 0.4), trod = grows * mix(1, 0.38, ease(0.08, 0.50, path));
    if (heath > 0.5) return say('heather', trod * (0.35 + 0.35 * fine));
    if (!away && (I.pitchAt(x, z) < 4 || I.fieldAt(x, z) < 0)) return say('cropped', 0.1 * trod);
    const wet = ease(0.475, 0.40, gr(2)) * ease(0.93, 0.975, up) * (1 - heath) * ease(0.10, 0.02, sp(2));
    if (wet * trod > 0.35) return say('rushes', trod * (0.55 + 0.45 * wet));
    const rank = ease(0.43, 0.57, noise(x, z, 0.0093) * 0.55 + fine * 0.45);
    return rank * trod > 0.45 ? say('long', trod * (0.30 + 0.55 * rank)) : say('cropped', trod * (0.10 + 0.25 * rank));
  }
}

/**
 * How hard a gust is pressing on the water at a place, 0 in the smooth between them to 1 in the middle of a dark patch: the patches of a fair day,
 * as sea.ts draws them. Nothing once it blows a storm, when the whole sea is roughened.
 */
export const gustAt = (x: number, z: number): number => {
  const a = shared.uAtm.value, storm = a[7], time = a[19], l = Math.hypot(a[92] + 1e-3, a[93] + 1e-3), wx = (a[92] + 1e-3) / l, wz = (a[93] + 1e-3) / l;
  const u = (x * wx + z * wz) * 0.0040 - time * 0.0060, v = (z * wx - x * wz) * 0.0105;
  return (1 - ease(0.30, 0.60, storm)) * ease(0.50, 0.76, noise(u, v, 1));
};
