/** Seeded 2D gradient noise and helpers. No Math.random anywhere in the world code. */
export type Rand = () => number;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Small, fast generator (sfc32-like quality is not needed here). */
export function mulberry(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Noise {
  private p = new Uint8Array(512);
  private gx = new Float32Array(256);
  private gy = new Float32Array(256);
  constructor(rand: Rand) {
    const t = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      t[i] = i;
      const a = rand() * Math.PI * 2;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const s = t[i];
      t[i] = t[j];
      t[j] = s;
    }
    for (let i = 0; i < 512; i++) this.p[i] = t[i & 255];
  }
  /** Gradient noise, about -1..1 */
  at(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const X = xi & 255, Y = yi & 255;
    const p = this.p, gx = this.gx, gy = this.gy;
    const a = p[p[X] + Y], b = p[p[X + 1] + Y], c = p[p[X] + Y + 1], d = p[p[X + 1] + Y + 1];
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const n0 = gx[a] * fx + gy[a] * fy;
    const n1 = gx[b] * (fx - 1) + gy[b] * fy;
    const n2 = gx[c] * fx + gy[c] * (fy - 1);
    const n3 = gx[d] * (fx - 1) + gy[d] * (fy - 1);
    const m0 = n0 + (n1 - n0) * u;
    return (m0 + (n2 + (n3 - n2) * u - m0) * v) * 1.5;
  }
  fbm(x: number, y: number, oct: number, gain = 0.5, lac = 2.03): number {
    let s = 0, a = 1, n = 0;
    for (let i = 0; i < oct; i++) {
      s += a * this.at(x, y);
      n += a;
      a *= gain;
      x = x * lac + 17.3;
      y = y * lac - 9.1;
    }
    return s / n;
  }
  /** Ridged noise, 0..1, sharp crests at 1 */
  ridged(x: number, y: number, oct: number): number {
    let s = 0, a = 1, n = 0, w = 1;
    for (let i = 0; i < oct; i++) {
      let r = 1 - Math.abs(this.at(x, y));
      r *= r;
      s += a * r * w;
      n += a;
      w = clamp(r * 1.6, 0, 1);
      a *= 0.5;
      x = x * 2.07 + 31.7;
      y = y * 2.07 + 11.9;
    }
    return s / n;
  }
}
