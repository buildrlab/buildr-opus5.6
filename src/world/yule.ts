import { Surf, type Builder } from './build';

type P3 = [number, number, number];
const LEAF = [0x1f4d27, 0x2a6230, 0x173c20], BERRY = 0xc8201c, RIBBON = 0xb3171c;

/** One holly leaf: a spined blade folded along its rib, from p along d */
function leaf(b: Builder, r: () => number, p: P3, d: P3, out: P3, len: number) {
  const side: P3 = [d[1] * out[2] - d[2] * out[1], d[2] * out[0] - d[0] * out[2], d[0] * out[1] - d[1] * out[0]], w = len * 0.30;
  const at = (u: number, v: number, l: number): P3 => [0, 1, 2].map((k) => p[k] + d[k] * u * len + side[k] * v * w + out[k] * l * len) as P3;
  const tip = at(1, 0, 0.10), root = at(0, 0, 0), s = 0.75 + r() * 0.5;
  b.set(Surf.Holly, LEAF[Math.floor(r() * 3)]);
  for (const v of [-1, 1]) { const e = at(0.32, v, 0.22), i = at(0.52, v * 0.55, 0.16), f = at(0.72, v * 0.9, 0.24); b.tri(root, e, i, s); b.tri(root, i, tip, s * 1.1); b.tri(i, f, tip, s * 1.2); }
}
function sprig(b: Builder, r: () => number, p: P3, d: P3, out: P3, size: number, berries: boolean) {
  const side: P3 = [d[1] * out[2] - d[2] * out[1], d[2] * out[0] - d[0] * out[2], d[0] * out[1] - d[1] * out[0]];
  for (let k = 0; k < 4; k++) {
    const a = (k - 1.5) * 0.75 + (r() - 0.5) * 0.4, c = Math.cos(a), s = Math.sin(a), up = 0.15 + r() * 0.45, l = 1 / Math.hypot(1, up);
    leaf(b, r, p, [0, 1, 2].map((q) => (d[q] * c + side[q] * s + out[q] * up) * l) as P3, out, size * (0.8 + r() * 0.4));
  }
  if (berries) { b.set(Surf.Holly, BERRY); for (let k = 0; k < 3; k++) b.rock(p[0] + out[0] * size * 0.32 + (r() - 0.5) * size * 0.4, p[1] + out[1] * size * 0.3 + (r() - 0.6) * size * 0.4, p[2] + out[2] * size * 0.32 + (r() - 0.5) * size * 0.4, size * 0.2, size * 0.2, size * 0.2); }
}
/** Greenery along a line through the given points, facing `out` */
export function garland(b: Builder, r: () => number, pts: P3[], out: P3, size = 0.12) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i], L = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), d = [0, 1, 2].map((k) => (c[k] - a[k]) / L) as P3, n = Math.max(1, Math.round(L / (size * 0.62)));
    b.set(Surf.Wood, 0x3a2a1c); b.bar(a, c, size * 0.07, 4);
    for (let k = 0; k < n; k++) { const t = (k + r() * 0.6) / n; sprig(b, r, [0, 1, 2].map((q) => a[q] + (c[q] - a[q]) * t) as P3, d, out, size, k % 3 === 0); }
  }
}
/** A holly wreath with a red bow, flat against whatever is behind it; it faces `out`, level with the ground */
export function wreath(b: Builder, r: () => number, at: P3, out: P3, rad: number) {
  const side: P3 = [out[2], 0, -out[0]], P = (a: number, q: number, o = 0): P3 => [at[0] + side[0] * Math.cos(a) * q + out[0] * o, at[1] + Math.sin(a) * q, at[2] + side[2] * Math.cos(a) * q + out[2] * o];
  const n = 18;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, e = ((k + 1) / n) * Math.PI * 2;
    b.set(Surf.Wood, 0x3a2a1c); b.bar(P(a, rad), P(e, rad), rad * 0.13, 5);
    for (const q of [0.88, 1.1]) { const s = Math.sin(a), c = Math.cos(a), t = q < 1 ? -0.35 : 0.35, d = [side[0] * (-s + c * t), c + s * t, side[2] * (-s + c * t)], l = 1 / Math.hypot(d[0], d[1], d[2]); sprig(b, r, P(a, rad * q, rad * 0.1), d.map((v) => v * l) as P3, out, rad * 0.42, (k + (q < 1 ? 0 : 1)) % 3 === 0); }
  }
  b.set(Surf.Holly, RIBBON);
  const B = (x: number, y: number, o: number): P3 => [at[0] + side[0] * x * rad + out[0] * o * rad, at[1] + (y - 1) * rad, at[2] + side[2] * x * rad + out[2] * o * rad];
  for (const s of [-1, 1]) {
    b.quad(B(0, 0, 0.42), B(s * 0.45, 0.26, 0.5), B(s * 0.5, -0.16, 0.5), B(0, -0.08, 0.42), 1.15);
    b.quad(B(0, -0.05, 0.40), B(s * 0.10, -0.05, 0.40), B(s * 0.36, -0.75, 0.34), B(s * 0.16, -0.80, 0.34), 0.95);
  }
  b.rock(...B(0, -0.03, 0.44), rad * 0.2, rad * 0.2, rad * 0.16);
}
/** A folded paper lantern on a string: ribs of coloured paper, lit from inside */
export function lantern(b: Builder, x: number, top: number, y: number, z: number, hex: number, glow: number) {
  b.set(Surf.Wood, 0x2b2018); b.bar([x, top, z], [x, y + 0.13, z], 0.006, 3);
  const hold = b.glow; b.glow = glow; b.set(Surf.Paper, hex);
  b.lathe(x, z, Array.from({ length: 13 }, (_, k) => { const t = (k / 12) * Math.PI; return [0.04 + 0.075 * Math.sin(t) + (k % 2) * 0.010, y - Math.cos(t) * 0.125] as [number, number]; }), 14);
  b.glow = hold;
  b.set(Surf.Metal, 0xc9a24a); for (const e of [-0.138, 0.122]) b.lathe(x, z, [[0.05, y + e], [0.05, y + e + 0.018]], 10);
}
