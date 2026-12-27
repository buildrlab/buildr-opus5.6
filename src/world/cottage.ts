import * as THREE from 'three';
import { shared } from './atmosphere';
import { ATM } from './glsl';
import type { Collider, Quality } from '../core/types';
import { Builder, Surf } from './build';
import { lerp } from './noise';

const PALE = 0xaea99d;

/** What a cottage needs from the place it stands in */
export interface Yard {
  r: () => number;
  /** 1 on high, more on a weaker machine: how coarse the stones and turves are */
  size: number;
  groundFor(b: Builder, y: number): (x: number, z: number) => number;
  colliders: Collider[];
  /** Where smoke comes out: x, y, z and which fire it is */
  smokes: number[][];
}

/** A window box, with geraniums hanging over the edge of it */
function geraniums(b: Builder, x: number, y: number, z: number) {
  let q = 0; const r = () => { q++; const v = Math.sin(q * 12.9898 + x * 78.233 + z * 3.7) * 43758.5453; return v - Math.floor(v); }, few = b.coarse;
  b.borrow(r, () => {
    b.set(Surf.Wood, 0x6a4b30); b.box(x, y, z, 0.95, 0.19, 0.20); b.set(Surf.Lime, 0x2c1f16); b.quad([x - 0.45, y + 0.193, z + 0.08], [x + 0.45, y + 0.193, z + 0.08], [x + 0.45, y + 0.193, z - 0.08], [x - 0.45, y + 0.193, z - 0.08]);
    const petal = (X: number, Y: number, Z: number, w: number, a: number, t: number, shade: number) => { const c = Math.cos(a) * w, s = Math.sin(a) * w, u = Math.cos(t) * w, v = Math.sin(t) * w; if (few) return void b.quad([X - c, Y - v * 0.3, Z - s], [X + s * 0.6, Y - u, Z + v], [X + c, Y + v * 0.3, Z + s], [X - s * 0.6, Y + u, Z - v], shade);
      // Six-sided, which this small is round.
      const P = (p: number, o: number) => [X + c * p + s * 0.6 * o, Y + v * 0.3 * p - u * o, Z + s * p + v * o];
      b.quad(P(-1, 0), P(-0.5, 0.87), P(0.5, 0.87), P(1, 0), shade); b.quad(P(1, 0), P(0.5, -0.87), P(-0.5, -0.87), P(-1, 0), shade * 0.94); };
    for (let k = 0, n = few ? 13 : 34; k < n; k++) { b.set(Surf.Lime, [0x3c6428, 0x4d7a31, 0x2f5423][k % 3]); const out = r(); petal(x + (r() - 0.5) * 0.94, y + 0.20 + r() * 0.13 - out * 0.14, z + (out - 0.35) * 0.24, (few ? 0.075 : 0.048) * (0.8 + r() * 0.5), r() * 6.28, r() * 1.4, 0.7 + r() * 0.5); }
    for (let k = 0, n = few ? 5 : 8; k < n; k++) {
      const X = x + ((k + 0.5) / n - 0.5) * 0.86 + (r() - 0.5) * 0.06, Y = y + 0.31 + r() * 0.12, Z = z + (r() - 0.3) * 0.16, hue = [0xc92f24, 0xd8412f, 0xe0798c, 0xc92f24, 0xf0e4d2][Math.floor(r() * 5)];
      if (!few) { b.set(Surf.Lime, 0x567a3a); b.bar([X, y + 0.20, z], [X, Y, Z], 0.004, 3); }
      b.set(Surf.Lime, hue); for (let e = 0, m = few ? 3 : 7; e < m; e++) petal(X + (r() - 0.5) * 0.065, Y + (r() - 0.5) * 0.05, Z + (r() - 0.5) * 0.065, few ? 0.05 : 0.026, r() * 6.28, r() * 1.57, 0.78 + r() * 0.4);
    }
  });
}

/** The houses of the Donegal coast, their turf and their smoke, for the island and the mainland alike. */
export function makeCottages({ r, size, groundFor, colliders, smokes }: Yard) {
  /**
   * A thatched house, whitewashed, with a half-door. Front is +z. `sill` says whose things stand in the window at X (see Builder.pane);
   * `boxes` are geraniums. Gives back where its front windows are.
   */
  const thatched = (b: Builder, y: number, w: number, d: number, id: number, trim: number, doors: number[], wash = 0xf2eee2, sill: (X: number, back: boolean) => number = () => 0, boxes = true): number[] => {
    const g = groundFor(b, y), y0 = Math.min(g(-w / 2, d / 2), g(w / 2, d / 2), g(-w / 2, -d / 2), g(w / 2, -d / 2)) - 0.4, G = g(0, d / 2), y1 = G + 2.25, yr = y1 + d * 0.48;
    b.set(Surf.Lime, wash);
    for (const s of [-1, 1]) {
      b.limed([(-s * w) / 2, y0, (s * d) / 2], [(s * w) / 2, y0, (s * d) / 2], [(s * w) / 2, y1, (s * d) / 2], [(-s * w) / 2, y1, (s * d) / 2]);
      b.limed([(s * w) / 2, y0, (s * d) / 2], [(s * w) / 2, y0, (-s * d) / 2], [(s * w) / 2, y1, (-s * d) / 2], [(s * w) / 2, y1, (s * d) / 2]);
    }
    for (let k = 0; k < 24; k++) b.r(); // (as many as a box takes)
    for (const s of [-1, 1]) b.tri([(s * w) / 2, y1, (s * d) / 2], [(s * w) / 2, y1, (-s * d) / 2], [(s * w) / 2, yr - 0.1, 0]);
    // a band of tar and grit where the rain splashes
    b.set(Surf.Lime, 0x4b4a48); b.box(0, y0 - 0.02, 0, w + 0.05, G + 0.28 - y0, d + 0.05);
    // roof: a thick rounded coat, roped down
    const rib = (e: number, lift: number): [number, number][] => Array.from({ length: 13 }, (_, i) => { const u = (i / 12) * 2 - 1, z = u * (d / 2 + e); return [z, lift + y1 - 0.18 + (yr - y1 + 0.42) * (1 - Math.pow(Math.abs(u), 1.62))]; });
    b.set(Surf.Thatch, 0xd9b766); b.thatch(rib(0.42, 0), -w / 2 - 0.16, w / 2 + 0.16);
    b.set(Surf.Thatch, 0x8d7038);
    const R = rib(0.42, 0), under = rib(0.2, -0.32);
    for (const e of [0, 12]) b.quad([-w / 2 - 0.16, R[e][1] - 0.1, R[e][0]], [w / 2 + 0.16, R[e][1] - 0.1, R[e][0]], [w / 2 + 0.16, under[e][1], under[e][0]], [-w / 2 - 0.16, under[e][1], under[e][0]], 0.6);
    // the coat ends in a fat soft roll all the way round, with loose straw hanging from it
    const nx = 10, sagAt = (X: number) => -0.05 * Math.sin(((X + w / 2) / w) * Math.PI);
    b.set(Surf.Thatch, 0xc7a253);
    for (const s of [-1, 1]) {
      const Zr = s * (d / 2 + 0.34), Yr = R[0][1] - 0.02;
      b.roll(Array.from({ length: nx + 1 }, (_, k) => { const X = -w / 2 - 0.2 + (k / nx) * (w + 0.4); return [X, Yr + sagAt(X) + (r() - 0.5) * 0.03, Zr]; }), 0.17);
      b.roll(R.map(([z, yy], k) => [s * (w / 2 + 0.10), yy - 0.10 + (r() - 0.5) * 0.02, k === 0 ? z + 0.1 : k === 12 ? z - 0.1 : z]), 0.17);
      const hang = (x: number, yy: number, z: number, ax: number, az: number) => { const L = 0.05 + r() * r() * 0.17, q = 0.010 + r() * 0.012, sk = (r() - 0.5) * 0.08, tone = 0.72 + r() * 0.45;
        // Single straws, four where there would be one spike.
        for (let e = 0; e < (b.coarse ? 1 : 4); e++) {
          const h = Math.abs(Math.sin((x + z) * 91.7 + e * 5.31) * 437.5) % 1, g = (h * 7.13) % 1, thick = b.coarse ? q : 0.0028 + 0.0025 * g, l = b.coarse ? L : L * (0.45 + 0.75 * h), at = b.coarse ? 0 : (e / 4 + h * 0.2 - 0.4) * 0.05, lean = sk + (b.coarse ? 0 : (g - 0.5) * 0.07);
          const X = x + ax * at, Z = z + az * at;
          b.tri([X - ax * thick, yy + 0.02, Z - az * thick], [X + ax * thick, yy + 0.02, Z + az * thick], [X + ax * lean + az * 0.03 * s, yy - l, Z + az * lean + ax * 0.05 * s], tone * (0.8 + 0.35 * g));
        }
      };
      if (size < 1.5) {
        for (let X = -w / 2 - 0.2; X < w / 2 + 0.2; X += 0.045) hang(X, Yr + sagAt(X) - 0.10, Zr + s * (0.02 + r() * 0.10), 1, 0);
        for (let k = 0; k < 12; k++) for (let u = 0; u < 1; u += 0.2) hang(s * (w / 2 + 0.14 + r() * 0.08), R[k][1] + (R[k + 1][1] - R[k][1]) * u - 0.2, R[k][0] + (R[k + 1][0] - R[k][0]) * u, 0, 1);
      }
    }
    // the ridge is one smooth round with the slopes, for the wind to slide over
    b.set(Surf.Thatch, 0xc9a65a); b.thatch(Array.from({ length: 7 }, (_, i) => { const u = i / 3 - 1; return [u * 0.62, yr + 0.27 - 0.13 * u * u] as [number, number]; }), -w / 2 - 0.18, w / 2 + 0.18, 0.05);
    if (size < 1.5) for (let k = Math.round((w + 0.3) / 0.52) * 2; k > 0; k--) r(); // (so that what is built after this stays where it was)
    for (const s of [-1, 1]) {
      const X = s * (w / 2 - 0.5), two = s < 0 && size < 1.5, mouth = b.chimney(X, yr - 0.5, yr + 1.0, 0, two ? 0.92 : 0.8, 0.75, Surf.Lime, 0xeae5d8, two ? 2 : 1);
      if (s < 0) { const [sx, sz] = b.world(X - (two ? 0.202 : 0), 0); smokes.push([sx, y + mouth, sz, id]); }
    }
    const Z = d / 2;
    for (const X of doors) {
      const gd = g(X, Z);
      b.set(Surf.Paint, 0x0d0a08); b.quad([X - 0.48, gd, Z + 0.03], [X + 0.48, gd, Z + 0.03], [X + 0.48, gd + 1.95, Z + 0.03], [X - 0.48, gd + 1.95, Z + 0.03]);
      b.pane([X - 0.485, gd + 1.06, Z + 0.04], [X + 0.485, gd + 1.06, Z + 0.04], [X + 0.485, gd + 1.95, Z + 0.04], [X - 0.485, gd + 1.95, Z + 0.04], id, true, sill(X, false));
      b.set(Surf.Wood, trim);
      for (let k = 0; k < 5; k++) b.box(X - 0.38 + k * 0.19, gd + 0.04, Z + 0.07, 0.18, 1.0, 0.07, { shade: 0.88 + r() * 0.24 });
      b.box(X, gd + 1.02, Z + 0.09, 1.0, 0.09, 0.13);
      // the upper half stands open against the wall
      for (let k = 0; k < 4; k++) b.box(X + 0.70 + k * 0.2, gd + 1.12, Z + 0.10 + k * 0.034, 0.206, 0.80, 0.06, { shade: 0.88 + r() * 0.24, turn: -0.17 });
      b.borrow(() => 0.5, () => { // what holds it together: ledges across the boards, strap hinges, a latch worn bright, and the paint kicked off along the foot
        for (const u of [0.16, 0.62]) b.box(X + 1.0, gd + 1.12 + u, Z + 0.185, 0.76, 0.075, 0.03, { turn: -0.17, shade: 0.9 });
        b.set(Surf.Metal, 0x2a2623); for (const u of [0.20, 0.80]) b.box(X - 0.26, gd + u, Z + 0.112, 0.46, 0.035, 0.012); for (const u of [0.185, 0.645]) b.box(X + 0.86, gd + 1.12 + u, Z + 0.186, 0.44, 0.035, 0.012, { turn: -0.17 });
        b.box(X + 0.37, gd + 0.86, Z + 0.118, 0.05, 0.14, 0.02); b.set(Surf.Metal, 0xa59a86); b.box(X + 0.34, gd + 0.93, Z + 0.14, 0.13, 0.022, 0.03);
        b.set(Surf.Wood, 0x8b7f6b); for (let k = 0; k < 5; k++) b.box(X - 0.38 + k * 0.19, gd + 0.035, Z + 0.108, 0.176, 0.05 + 0.07 * Math.abs(Math.sin(k * 2.7 + w)), 0.006);
      });
      b.set(Surf.Lime, 0xf4f0e4); for (const s of [-1, 1]) b.box(X + s * 0.54, gd, Z + 0.04, 0.12, 2.05, 0.12); b.box(X, gd + 1.95, Z + 0.04, 1.2, 0.13, 0.12);
      b.set(Surf.Stone, PALE); b.box(X, gd - 0.3, Z + 0.45, 1.5, 0.4, 0.8, { jit: 0.05, round: true });
    }
    const wins: [number, number][] = [];
    for (let X = -w / 2 + 1.35; X <= w / 2 - 1.2; X += 1.0) if (doors.every((q) => (X < q ? q - X > 1.15 : X - q > 2.0)) && wins.every((q) => Math.abs(q[0] - X) > 1.9)) wins.push([X, 1]);
    for (const X of [-w * 0.28, w * 0.28]) wins.push([X, -1]);
    for (const [X, s] of wins) {
      const gw = Math.min(G + 0.12, Math.max(G - 0.2, g(X, s * Z))), W = 0.42, f = (a: number, q: number, e: number) => [X + a * s, gw + q, s * (Z + e)];
      b.pane(f(-W, 0.92, 0.03), f(W, 0.92, 0.03), f(W, 1.80, 0.03), f(-W, 1.80, 0.03), id, false, sill(X * s, s < 0));
      b.set(Surf.Paint, trim);
      const bar = (a0: number, a1: number, q0: number, q1: number, e = 0.06) => b.quad(f(a0, q0, e), f(a1, q0, e), f(a1, q1, e), f(a0, q1, e));
      bar(-0.02, 0.02, 0.92, 1.80); bar(-W, W, 1.34, 1.38); bar(-W - 0.09, -W, 0.86, 1.88); bar(W, W + 0.09, 0.86, 1.88); bar(-W - 0.09, W + 0.09, 1.80, 1.89);
      b.box(X, gw + 0.80, s * (Z + 0.07), 1.15, 0.08, 0.2);
      if (s > 0) {
        const old = new Builder(b.r, b.coarse); old.box(0, 0, 0, 1, 1, 1); for (let k = 0; k < 9; k++) { r(); old.rock(0, 0, 0, 0.12, 0.12, 0.12); } // (what stood here before used up so many, and the rest must not move)
        if (boxes) geraniums(b, X, gw + 0.60, Z + 0.17);
      }
    }
    // roped down against the Atlantic: over the roof from pin to pin, long stones built into the wall under the eaves, and along it in three or four lines
    {
      const few = size > 1.5, rope = (P: number[][], flat = [0, 0]) => {
        if (!few) return b.cord(P, 0.017);
        for (let k = 0; k + 1 < P.length; k++) {
          const p = P[k], q = P[k + 1];
          // for small machines a flat strip lying on the straw: half the work of a round rope, and it cannot sink out of sight
          const along = Math.abs(q[0] - p[0]) > Math.abs(q[2] - p[2]) + Math.abs(q[1] - p[1]), e = along ? [0, (-Math.sign(p[2]) * 0.022 * 1.62 * (yr - y1 + 0.42) * Math.pow(Math.abs(p[2]) / (d / 2 + 0.42), 0.62)) / (d / 2 + 0.42), 0.022] : [0.026, 0, 0], u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], ny = u[2] * e[0] - u[0] * e[2], nz = u[0] * e[1] - u[1] * e[0], out = ny * (flat[1] || 1) + nz * flat[0] > 0 ? 1 : -1;
          const A = p.map((v, i) => v - e[i] * out), B = q.map((v, i) => v - e[i] * out), C = q.map((v, i) => v + e[i] * out), D = p.map((v, i) => v + e[i] * out); b.quad(A, B, C, D);
        }
      }, step = few ? 1.05 : 0.62, n = Math.round((w - 0.3) / step), pin = y1 - 0.54;
      // no pin where there is a door or a window: the rope is tied to the nearest one beside it
      const clear = (X: number, s: number) => { let q = X; for (const [c, half] of [...(s > 0 ? doors.map((e) => [e, 0.68]) : []), ...wins.filter((e) => e[1] === s).map((e) => [e[0] * s, 0.58])]) if (Math.abs(q - c) < half) q = c + (q < c ? -half : half); return q; };
      const top = (z: number) => y1 - 0.18 + (yr - y1 + 0.42) * (1 - Math.pow(Math.abs(z) / (d / 2 + 0.42), 1.62));
      const over = (X: number, z: number) => Math.max(top(z), Math.abs(z) < 0.62 ? yr + 0.27 - 0.13 * (z / 0.62) ** 2 : -9) + sagAt(X) + (few ? 0.045 : 0.012);
      for (let k = 0; k <= n; k++) {
        const X = -w / 2 + 0.15 + (k / n) * (w - 0.3), P: number[][] = [], m = few ? 12 : 14;
        if (Math.abs(Math.abs(X) - (w / 2 - 0.5)) < 0.5) for (const s of [-1, 1]) { const Q: number[][] = []; for (let i = 0; i <= m / 2; i++) { const z = s * lerp(0.42, d / 2 + 0.30, i / (m / 2)); Q.push([X, over(X, z), z]); } b.set(Surf.Paint, 0x8d8063); rope(Q); }
        else { for (let i = 0; i <= m; i++) { const z = lerp(-1, 1, i / m) * (d / 2 + 0.30); P.push([X, over(X, z), z]); } b.set(Surf.Paint, 0x8d8063); rope(P); }
        for (const s of [-1, 1]) {
          const q = clear(X, s), zc = d / 2 + 0.34, yc = y1 - 0.20 + sagAt(X), round = (a: number) => [X, yc + Math.sin(a) * 0.185, s * (zc + Math.cos(a) * 0.185)];
          b.set(Surf.Paint, 0x8d8063); rope([[X, over(X, s * (d / 2 + 0.30)), s * (d / 2 + 0.30)], ...(few ? [1.0, 0, -0.9] : [1.35, 0.8, 0.25, -0.3, -0.85, -1.35]).map(round), [q, pin + 0.05, s * (d / 2 + 0.13)]], [s, 0.3]);
          if (!few) { b.set(Surf.Stone, 0x9d978a); b.box(q, pin, s * (d / 2 + 0.07), 0.10, 0.09, 0.26, { jit: 0.02, round: true, tilt: s * 0.12 }); }
        }
      }
      b.set(Surf.Paint, 0x8d8063); for (const u of few ? [0.42, 0.80] : [0.30, 0.58, 0.86]) for (const s of [-1, 1]) { const z = s * u * (d / 2 + 0.30), J = few ? 8 : 10; rope(Array.from({ length: J + 1 }, (_, k) => { const X = lerp(-w / 2 - 0.12, w / 2 + 0.12, k / J); return [X, over(X, z) + (few ? 0.03 : 0.012), z]; })); }
    }
    const [cx, cz] = b.world(0, 0);
    colliders.push({ kind: 'box', x: cx, z: cz, hx: w / 2 + 0.05, hz: d / 2 + 0.05, yaw: Math.atan2(b.world(0, 1)[0] - cx, b.world(0, 1)[1] - cz), y0: y + y0 - 1, y1: y + yr });
    return wins.filter((q) => q[1] > 0).map((q) => q[0]);
  };
  /** Footed turf, built up like a loaf with a rounded top */
  const turfStack = (b: Builder, y: number, x: number, z: number, L: number, W: number, H: number, turn: number) => {
    let own = (Math.abs(x * 71.3 + z * 37.7 + L * 11.1) * 1000) | 1;
    const o1 = () => ((own = (own * 48271) % 2147483647) / 2147483647); // chance of its own, so that nothing built after it moves
    const SODS = [0x6a5442, 0x77604c, 0x5a4636, 0x84705c], g = groundFor(b, y), c = Math.cos(turn), s = Math.sin(turn), dice = b.r;
    { // it was once laid with the builder's chance, and as much of that is still used up
      const rows = Math.round(H / (0.17 * size)), step = 0.34 * size, cut = () => { for (let k = 0; k < 24; k++) dice(); };
      for (let q = 0; q < rows; q++) {
        const end = L / 2 - (q / rows) * 0.35;
        for (let sd = 0; sd < 2; sd++) for (let u = -end + (q % 2) * step * 0.5; u <= end; u += step) { r(); r(); r(); cut(); }
        for (let sd = 0; sd < 2; sd++) { r(); cut(); }
      }
      cut();
    }
    b.r = o1;
    // sods laid in courses, each a little askew, and drawn in to a rounded back; the ends are laid noses out
    const deep = b.coarse ? 0.19 : 0.13, long = b.coarse ? 0.42 : 0.31, rows = Math.round(H / deep), base = g(x, z);
    b.set(Surf.Lime, 0x33271d); b.box(x, base - 0.1, z, L - 0.7, H * 0.93, W * 0.74, { turn, taper: 0.62 }); // the dark between them
    const sod = (u: number, e: number, q: number, w: number, d: number, lean: number) => {
      b.set(Surf.Lime, SODS[Math.floor(o1() * 4)]);
      b.box(x + u * c + e * s, base + q * deep - 0.05 + (o1() - 0.5) * 0.03, z - u * s + e * c, w, deep * (0.86 + 0.2 * o1()), d, { jit: 0.16, turn: turn + (o1() - 0.5) * 0.26, roll: lean + (o1() - 0.5) * 0.10, shade: (0.72 + 0.44 * o1()) * (0.80 + 0.24 * (q / rows)) });
    };
    for (let q = 0; q < rows; q++) {
      const t = q / rows, half = (W / 2) * Math.sqrt(1 - t * t * 0.86), end = L / 2 - 0.42 * t * t, n = Math.max(3, Math.round((end * 2) / long)), m = Math.max(2, Math.round((half * 1.7) / (long * 0.62)));
      for (const sd of [-1, 1]) {
        for (let k = 0; k < n; k++) sod(((k + 0.5 + (q % 2 ? 0.22 : -0.22)) / n - 0.5) * end * 1.94, sd * (half - 0.15 + (o1() - 0.5) * 0.07), q, ((end * 2) / n) * 0.96, 0.34, 0);
        for (let k = 0; k < m; k++) { const e = ((k + 0.5) / m - 0.5) * half * 1.7; sod(sd * (end - 0.06 + (o1() - 0.6) * 0.12 - 0.12 * (e / half) ** 2), e, q, 0.34, ((half * 1.7) / m) * 0.96, 0); }
      }
    }
    for (let k = 0, n = Math.round((L - 0.8) / long); k < n; k++) sod(((k + 0.5) / n - 0.5) * (L - 0.8), (o1() - 0.5) * 0.12, rows, long * 1.02, W * 0.40, 0); // thrown along the back to turn the rain
    b.r = dice;
    const [wx, wz] = b.world(x, z), [vx, vz] = b.world(x + c, z - s);
    colliders.push({ kind: 'box', x: wx, z: wz, hx: L / 2, hz: W / 2, yaw: Math.atan2(-(vz - wz), vx - wx), y0: y - 1, y1: y + g(x, z) + H });
  };
  return { thatched, turfStack };
}

/** Smoke from the chimneys whose fires are lit. `home` is how well each fire burns. */
export function makeSmoke(quality: Quality, smokes: number[][], home: { value: number[] }, r: () => number): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const N = quality === 'low' ? 9 : 18, q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', q.getAttribute('position')); g.setIndex(q.getIndex());
  const at: number[] = [], sd: number[] = [];
  for (const s of smokes) for (let k = 0; k < N; k++) { at.push(...s); sd.push(k / N, r()); }
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(sd), 2));
  g.instanceCount = sd.length / 2;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...shared, uHome: home, tNoise: shared.tNoise },
    vertexShader: /* glsl */ `${ATM}\nattribute vec4 aAt; attribute vec2 aSeed; uniform float uHome[5]; varying vec2 vQ; varying float vA, vR; varying vec3 vP;
      void main() {
        float on = 0.0; for (int i = 0; i < 5; i++) if (abs(aAt.w - float(i)) < 0.5) on = uHome[i];
        float t = fract(aTime / 11.0 + aSeed.x), s = t * 11.0; s -= 0.95 * (1.0 - exp(-s)); // it wells up out of the pot before the air takes it
        vec3 p = aAt.xyz + vec3(0.0, s * 0.95 * (1.0 - 0.45 * min(aWindPow, 1.0)), 0.0);
        p.xz += aWindDir * s * (0.12 + 0.95 * aWindPow) * smoothstep(-0.02, 0.22, t) + vec2(sin(s * 0.8 + aSeed.y * 6.0), cos(s * 0.7 + aSeed.y * 9.0)) * 0.28 * t;
        float a = aSeed.y * 6.28 + s * 0.15, size = ${quality === 'low' ? '1.18 * ' : ''}(0.15 + 0.55 * smoothstep(0.0, 0.16, t) + 1.45 * t); // no wider than the pot as it leaves it
        vQ = position.xy; vR = aSeed.y; vA = on * smoothstep(0.0, 0.035, t) * (1.0 + ${quality === 'low' ? '0.15' : '1.1'} * smoothstep(0.16, 0.0, t)) * (1.0 - t) * sqrt(1.0 - t) * 0.40;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size * step(0.004, on);
        vP = p; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying vec2 vQ; varying float vA, vR; varying vec3 vP;
      void main() {
        float n = texture2D(tNoise, vQ * 0.09 + vR * 7.0).r, e = smoothstep(1.0, 0.15, length(vQ) + (n - 0.5) * 0.9) * smoothstep(1.0, 0.2, length(vQ));
        vec4 hz = skHaze(cameraPosition, vP);
        vec3 c = vec3(0.72, 0.74, 0.78) * (aAmbSky * 1.5 + aSunCol * 0.34);
        c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.45); // turf smoke is grey, and only a little of the sunset gets into it
        gl_FragColor = vec4(mix(c, hz.rgb, hz.w), e * vA);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 21;
  return mesh;
}
