import type { Collider } from '../core/types';
import { Builder, Surf } from './build';
import { lerp, type Rand } from './noise';

/** Whose house it is, in the numbers Builder.pane knows them by. 0 is nobody in particular. */
export const enum Who { Anybody = 0, Nora = 1, Delia = 2, Ingrid = 3, Grainne = 4, Colm = 5, Sorcha = 6, Packie = 7, Una = 8 }

/** A house as its yard sees it: the middle of it at the origin, its front to +z. */
export interface Plan { w: number; d: number; door: number; /** How high its walls are */ wall: number }
type V3 = [number, number, number];

/**
 * What people leave about their own door in 1980. It all stands within a hand's width of a wall, where nobody walks, so it needs nothing solid;
 * what stands out from the wall brings its own collider. There is no electricity on the island, and no bicycle: that lives on the mainland.
 */
export function makeYards(colliders: Collider[]) {
  const things = (b: Builder, y: number, g: (x: number, z: number) => number, h: Plan, r: Rand) => {
    const few = b.coarse, seg = few ? 7 : 14, F = h.d / 2, W = h.w / 2;
    const solid = (x: number, z: number, rad: number, tall: number) => { const [X, Z] = b.world(x, z), t = y + g(x, z); colliders.push({ kind: 'cylinder', x: X, z: Z, r: rad, y0: t - 1, y1: t + tall }); };
    const line = (P: V3[], rad: number, n = 3) => { for (let k = 0; k + 1 < P.length; k++) b.bar(P[k], P[k + 1], rad, n); };
    const pick = (list: readonly number[]) => list[Math.floor(r() * list.length)];
    /** A place on a gable: which one, metres toward the front, metres up, metres out */
    const gable = (s: 1 | -1, u: number, up: number, out: number): V3 => [s * (W + out), g(s * (W + 0.3), u) + up, u];
    const front = (x: number, up: number, out: number): V3 => [x, g(x, F + 0.3) + up, F + out];

    const kit = {
      gable, front, solid,
      /** Gas for the ring in the kitchen, with its hose going in through the wall */
      gas(p: V3, into: V3) {
        const [x, t, z] = p; b.set(Surf.Paint, 0xd9a01e); b.lathe(x, z, [[0.13, t], [0.155, t + 0.05], [0.155, t + 0.44], [0.12, t + 0.53], [0.05, t + 0.57]], seg);
        b.set(Surf.Paint, 0x8e8878); b.lathe(x, z, [[0.105, t + 0.52], [0.105, t + 0.66], [0.095, t + 0.66], [0.095, t + 0.56]], seg); b.set(Surf.Metal, 0x9b9a92); b.lathe(x, z, [[0.03, t + 0.56], [0.035, t + 0.66], [0, t + 0.67]], 6);
        b.set(Surf.Paint, 0x8a3a24); const n = few ? 3 : 7; line(Array.from({ length: n + 1 }, (_, k) => { const q = k / n; return [lerp(x, into[0], q), lerp(t + 0.64, into[1], q) - 0.26 * Math.sin(q * Math.PI), lerp(z, into[2], q)] as V3; }), 0.011, 4);
      },
      bucket([x, t, z]: V3, hex = 0x9aa0a2, big = 1, full?: number) {
        const m = big; b.set(hex === 0x9aa0a2 ? Surf.Metal : Surf.Paint, hex); b.lathe(x, z, [[0.105 * m, t], [0.145 * m, t + 0.27 * m], [0.153 * m, t + 0.275 * m], [0.135 * m, t + 0.265 * m], [0.10 * m, t + 0.06 * m], [0, t + 0.06 * m]], seg);
        if (full !== undefined) { b.set(Surf.Paint, full); b.lathe(x, z, [[0.13 * m, t + 0.22 * m], [0, t + 0.22 * m]], seg); }
        b.set(Surf.Metal, 0x6f7172); const n = few ? 4 : 8; line(Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI; return [x + Math.cos(a) * 0.145 * m, t + 0.26 * m - Math.sin(a) * 0.09 * m, z + Math.sin(a) * 0.145 * m] as V3; }), 0.006);
      },
      /** A sally-rod creel: uprights with the weave going in and out of them, and turf in it, or nothing */
      creel([x, t, z]: V3, turf = true, big = 1, lie = false) {
        const H = 0.46 * big, n = few ? 8 : 16, rows = few ? 4 : 11, R = (q: number) => (0.17 + 0.075 * q) * big, P = (a: number, q: number, out: number): V3 => lie ? [x + Math.sin(a) * (R(q) + out), t + R(1) + Math.cos(a) * (R(q) + out), z + (q - 0.5) * H] : [x + Math.sin(a) * (R(q) + out), t + q * H, z + Math.cos(a) * (R(q) + out)];
        for (let j = 0; j < rows; j++) for (let k = 0; k < n; k++) {
          const q0 = j / rows, q1 = (j + 1) / rows, a = (k / n) * 6.2832, e = ((k + 1) / n) * 6.2832, o = few ? 0 : ((k + j) & 1 ? 0.010 : -0.006), i = few ? 0 : ((k + j) & 1 ? -0.006 : 0.010);
          b.set(Surf.Wood, (j * 5 + 2) % 7 < 3 ? 0x7a5733 : 0x5f4227); b.quad(P(a, q0, o), P(e, q0, i), P(e, q1, i), P(a, q1, o), 0.72 + 0.5 * ((k * 7 + j * 3) % 5) / 5);
        }
        b.set(Surf.Wood, 0x8b683f); line(Array.from({ length: n + 1 }, (_, k) => P((k / n) * 6.2832, 1, 0.004)), 0.014 * big, 4);
        b.set(Surf.Paint, 0x120c08); if (!lie) b.quad(P(0.8, turf ? 0.7 : 0.1, 0), P(2.37, turf ? 0.7 : 0.1, 0), P(3.94, turf ? 0.7 : 0.1, 0), P(5.51, turf ? 0.7 : 0.1, 0));
        if (turf && !lie) for (let k = 0; k < (few ? 4 : 9); k++) { b.set(Surf.Lime, pick([0x3d3128, 0x483a2f, 0x342a21, 0x51443a])); b.box(x + (r() - 0.5) * 0.24 * big, t + H * (0.68 + 0.05 * (k % 5)), z + (r() - 0.5) * 0.24 * big, 0.11, 0.10, 0.30, { jit: 0.14, turn: r() * 6.28, tilt: (r() - 0.5) * 1.1 }); }
      },
      /** A lobster pot: hoops of sally on a slatted floor, with netting over them */
      pot([x, t, z]: V3, turn: number) {
        const c = Math.cos(turn), s = Math.sin(turn), P = (u: number, a: number, k = 1): V3 => { const e = Math.cos(a) * 0.21 * k; return [x + u * c + e * s, t + 0.04 + Math.sin(a) * 0.30 * k, z - u * s + e * c]; }, n = few ? 5 : 8;
        b.set(Surf.Wood, 0x6f5a3e); for (const e of [-0.16, 0, 0.16]) b.box(x + e * s, t, z + e * c, 0.62, 0.035, 0.05, { turn });
        for (const u of [-0.29, 0, 0.29]) line(Array.from({ length: n + 1 }, (_, k) => P(u, (k / n) * Math.PI)), 0.012, 4);
        b.set(Surf.Paint, 0x24504a); const m = few ? 3 : 7;
        for (let k = 1; k < m; k++) line([P(-0.29, (k / m) * Math.PI, 0.99), P(0, (k / m) * Math.PI, 0.96), P(0.29, (k / m) * Math.PI, 0.99)], 0.004);
        if (!few) for (const u of [-0.24, -0.19, -0.14, -0.09, -0.04, 0.04, 0.09, 0.14, 0.19, 0.24]) line(Array.from({ length: 7 }, (_, k) => P(u, (k / 6) * Math.PI, 0.975)), 0.0035);
      },
      /** A net slung between pegs along a wall: `at` is a place on that wall, t across it and up metres */
      net(at: (t: number, up: number, out: number) => V3, wide: number, top: number, drop: number) {
        const n = Math.round(wide / (few ? 0.20 : 0.075)), m = Math.round(drop / (few ? 0.22 : 0.085)), pegs = Math.max(2, Math.round(wide / 0.8));
        const N = (i: number, j: number): V3 => { const t = i / n, sag = Math.abs(Math.sin(t * pegs * Math.PI)) * 0.06, full = j / m; return at(t, top - sag * (1 - 0.5 * full) - full * drop * (0.90 + 0.14 * Math.sin(t * 7 + 0.6)), 0.07 + 0.045 * Math.sin(t * 26) * (0.4 + 0.6 * full)); };
        b.set(Surf.Paint, 0x4a3524); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const o = (i + j) & 1; b.bar(N(i + o, j), N(i + 1 - o, j + 1), few ? 0.006 : 0.0042, 3); }
        b.set(Surf.Paint, 0xa8905c); line(Array.from({ length: n + 1 }, (_, i) => N(i, 0)), 0.011, 4);
        for (let i = 1; i < n; i += few ? 3 : 5) { const p = N(i, 0); b.set(Surf.Lime, 0xb98a52); b.lathe(p[0], p[2], [[0, p[1] - 0.045], [0.042, p[1] - 0.03], [0.042, p[1] + 0.03], [0, p[1] + 0.045]], few ? 5 : 8); }
        b.set(Surf.Wood, 0x54412c); for (let k = 0; k <= pegs; k++) { const p = at(k / pegs, top, 0.0), q = at(k / pegs, top + 0.02, 0.12); b.bar(p, q, 0.014, 4); }
      },
      /** A ball of glass or painted tin that has held a net up */
      float([x, t, z]: V3, hex: number, R = 0.13) { b.set(Surf.Paint, hex); const n = few ? 4 : 7; b.lathe(x, z, Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI; return [Math.sin(a) * R, t + R - Math.cos(a) * R] as [number, number]; }), seg, { shade: (Y) => 0.7 + 0.5 * ((Y - t) / (2 * R)) }); },
      wellies([x, t, z]: V3, turn: number, hex: number) {
        for (const e of [-0.075, 0.085]) { const c = Math.cos(turn), s = Math.sin(turn), X = x + e * c, Z = z - e * s, k = e > 0 ? 0.35 : 0; b.set(Surf.Paint, hex); b.lathe(X, Z, [[0.052, t + 0.05], [0.050, t + 0.14], [0.062, t + 0.33], [0.055, t + 0.33], [0.045, t + 0.15]], seg - 3); b.box(X + s * 0.055, t + 0.012, Z + c * 0.055, 0.092, 0.085, 0.235, { turn: turn + k, taper: 0.82, round: true }); b.set(Surf.Paint, 0x2b2620); b.box(X + s * 0.055, t, Z + c * 0.055, 0.098, 0.022, 0.25, { turn: turn + k }); }
      },
      /** Something long leaned against a wall: its foot, its head, how thick, and what it is made of */
      lean(foot: V3, head: V3, rad: number, hex = 0x8a6d47, surf: Surf = Surf.Wood) { b.set(surf, hex); b.bar(foot, head, rad, few ? 4 : 6); },
      chair([x, t, z]: V3, turn: number, hex = 0x7a5a38) {
        const c = Math.cos(turn), s = Math.sin(turn), P = (u: number, up: number, e: number): V3 => [x + u * c + e * s, t + up, z - u * s + e * c]; b.set(Surf.Wood, hex);
        for (const u of [-0.19, 0.19]) { b.bar(P(u, 0, 0.18), P(u, 0.45, 0.17), 0.018, 5); b.bar(P(u, 0, -0.19), P(u * 0.94, 0.96, -0.24), 0.018, 5); b.bar(P(u, 0.17, 0.17), P(u, 0.17, -0.18), 0.011, 4); } for (const e of [0.18, -0.19]) b.bar(P(-0.19, 0.22, e), P(0.19, 0.22, e), 0.011, 4);
        for (const up of [0.62, 0.74, 0.88]) b.quad(P(-0.18, up, -0.215), P(0.18, up, -0.215), P(0.18, up + 0.07, -0.225), P(-0.18, up + 0.07, -0.225));
        b.set(Surf.Lime, 0xb7974f); b.quad(P(-0.21, 0.455, 0.19), P(0.21, 0.455, 0.19), P(0.19, 0.455, -0.20), P(-0.19, 0.455, -0.20)); b.quad(P(-0.21, 0.425, 0.195), P(0.21, 0.425, 0.195), P(0.21, 0.46, 0.195), P(-0.21, 0.46, 0.195), 0.7);
      },
      ball([x, t, z]: V3, R = 0.11) {
        const n = few ? 6 : 12, m = few ? 10 : 20; b.set(Surf.Paint, 0xe6dfcb);
        for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const P = (u: number, v: number): V3 => { const a = (u / m) * 6.2832, e = (v / n) * Math.PI; return [x + Math.sin(e) * Math.sin(a) * R, t + R - Math.cos(e) * R, z + Math.sin(e) * Math.cos(a) * R]; }; const a = P(i, j), c = P(i + 1, j), d = P(i + 1, j + 1), e = P(i, j + 1), nn = (q: V3) => [(q[0] - x) / R, (q[1] - t - R) / R, (q[2] - z) / R], seam = !few && (j === 4 || j === 8 || (i % 5 === 0 && j > 1 && j < 10)) ? 0.62 : 1; b.tri(a, c, d, seam, nn(a), nn(c), nn(d)); b.tri(a, d, e, seam, nn(a), nn(d), nn(e)); }
      },
      /** Hanks of wool, new out of the dye, over a rail */
      hanks(at: (t: number, up: number, out: number) => V3, top: number, hexes: number[]) {
        b.set(Surf.Wood, 0x6f5233); b.bar(at(-0.03, top, 0.17), at(1.03, top, 0.17), 0.018, 5); for (const t of [0.06, 0.94]) b.bar(at(t, top - 0.02, 0.0), at(t, top, 0.18), 0.016, 4);
        hexes.forEach((hex, k) => { b.set(Surf.Lime, hex); const t0 = 0.10 + (0.8 * k) / Math.max(1, hexes.length - 1), n = few ? 2 : 6, L = 0.52 + 0.10 * Math.sin(k * 2.3);
          for (let i = 0; i < n; i++) { const q = t0 + ((i + 0.5) / n - 0.5) * 0.095, o = (i % 2) * 0.012, l = L * (0.96 + 0.08 * r()), w = few ? 0.022 : 0.0085; for (const [o0, side] of [[0.195 + o, 1], [0.145 - o, 0.9]]) { const P = [at(q, top + 0.022, 0.17), at(q, top - 0.03, o0), at(q, top - l * 0.55, o0 + 0.012), at(q + (t0 - q) * 0.45, top - l, 0.17 + (o0 - 0.17) * 0.5)]; for (let e = 0; e < 3; e++) b.bar(P[e], P[e + 1], w, few ? 3 : 4); void side; } }
        });
      },
      /** A coat or a jersey on a nail */
      coat([x, t, z]: V3, hex: number, long = 0.78, along: 'x' | 'z' = 'x', hood = false) {
        const n = few ? 5 : 9, m = few ? 3 : 7, P = (u: number, v: number): V3 => { const wide = lerp(0.12, 0.25, Math.min(1, v * 3.2)) + 0.03 * v, a = u * wide, out = 0.03 + 0.045 * Math.sin(Math.min(1, v * 2) * 1.57) + 0.028 * Math.cos(u * 8 + 0.6) * v - 0.05 * u * u; return along === 'x' ? [x + a, t - v * long, z + out] : [x + Math.sign(x) * out, t - v * long, z + a]; };
        b.set(Surf.Lime, hex); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1; b.quad(P(u0, (j + 1) / m), P(u1, (j + 1) / m), P(u1, j / m), P(u0, j / m), 0.82 + 0.26 * Math.cos((u0 + u1) * 4 + 0.6)); }
        for (const s of [-1, 1]) for (let j = 0; j < 3; j++) { const q = (e: number, d: number): V3 => { const p = P(s * 0.96, 0.24 + e * 0.17); const o = s * (0.040 * d - 0.045) + s * 0.012 * e; if (along === 'x') p[0] += o; else p[2] += o; p[along === 'x' ? 2 : 0] += (along === 'x' ? 1 : Math.sign(x)) * 0.03; return p; }; b.quad(q(j + 1, 0), q(j + 1, 1.6), q(j, 1.6), q(j, 0), 0.8); }
        if (hood) { b.set(Surf.Lime, hex); const p = P(0, 0); b.lathe(p[0], p[2], [[0.12, p[1] - 0.08], [0.10, p[1] + 0.02], [0.02, p[1] + 0.05]], few ? 5 : 9, { shade: () => 0.88 }); }
      },
    };
    return kit;
  };

  /** Puts somebody's own things about their house. */
  const dress = (b: Builder, y: number, g: (x: number, z: number) => number, h: Plan, who: Who, dice: Rand, o: { gas?: 1 | -1; /** The gable with room beside it */ side?: 1 | -1 } = {}) => {
    b.borrow(dice, () => {
      const K = things(b, y, g, h, dice), { front, gable } = K, few = b.coarse, s = o.side ?? -1, F = h.d / 2, X = h.door, wood = (hex: number) => b.set(Surf.Wood, hex);
      const along = (x0: number, x1: number) => (t: number, up: number, out: number): V3 => front(lerp(x0, x1, t), up, out), up1 = (u0: number, u1: number) => (t: number, up: number, out: number): V3 => gable(s, lerp(u0, u1, t), up, out);
      if (o.gas) K.gas(gable(o.gas, -F + 0.75, 0, 0.24), gable(o.gas, -F + 1.25, 0.85, 0));
      if (who !== Who.Una && who !== Who.Anybody) K.creel(front(X - 0.86, 0, 0.32));
      if (who === Who.Nora) { // the net she says it is, a chair where the light is good, and everything that ever washed in
        K.net(along(X - 2.55, X - 0.72), 1.83, 1.92, 1.1);
        const C: V3 = [X - 1.62, g(X - 1.62, F + 0.62), F + 0.42]; K.chair(C, 0.25);
        b.set(Surf.Paint, 0x3f5d55); for (let k = 0; k < (few ? 3 : 10); k++) b.bar([C[0] - 0.2 + dice() * 0.4, C[1] + 0.47 + 0.02 * k * 0.3, C[2] - 0.15 + dice() * 0.3], [C[0] - 0.2 + dice() * 0.4, C[1] + 0.48, C[2] - 0.15 + dice() * 0.36], 0.007, 3);
        [0x2f6b55, 0xc9602a, 0x2f6b55, 0x4a7f78, 0xc9602a].forEach((hex, k) => K.float(gable(s, F - 0.35 - k * 0.27, 0, 0.17), hex, k === 2 ? 0.155 : 0.12)); K.float(gable(s, F - 0.76, 0.21, 0.16), 0x3c8068, 0.10);
        for (const [u, up] of [[-0.1, 0], [-0.75, 0], [-0.42, 0.36]] as const) K.pot(gable(s, u, up, 0.27), 1.57);
        K.lean(gable(s, -1.35, 0, 0.35), gable(s, -1.25, 2.1, 0.03), 0.022); K.lean(gable(s, -1.55, 0, 0.38), gable(s, -1.42, 2.2, 0.03), 0.022);
      } else if (who === Who.Delia) { // whatever she has dyed, over the pot she dyed it in
        const x0 = X + 1.85, x1 = Math.min(h.w / 2 - 0.25, x0 + 1.55); K.hanks(along(x0, x1), 1.62, few ? [0xa8332a, 0x2f5f8c, 0xd19a2a] : [0xa8332a, 0xd19a2a, 0x2f5f8c, 0x567a3f, 0x8a4a6e, 0xe6dcc6]);
        const [px, pt, pz] = front((x0 + x1) / 2, 0, 0.30); b.set(Surf.Metal, 0x26231f); b.lathe(px, pz, [[0, pt + 0.09], [0.16, pt + 0.12], [0.235, pt + 0.24], [0.215, pt + 0.38], [0.24, pt + 0.42], [0.20, pt + 0.40], [0.20, pt + 0.32]], few ? 8 : 16); for (let k = 0; k < 3; k++) b.bar([px + Math.sin(k * 2.1) * 0.15, pt, pz + Math.cos(k * 2.1) * 0.15], [px + Math.sin(k * 2.1) * 0.13, pt + 0.16, pz + Math.cos(k * 2.1) * 0.13], 0.018, 4);
        b.set(Surf.Paint, 0x5c1a2a); b.lathe(px, pz, [[0.205, pt + 0.35], [0, pt + 0.35]], 10); K.bucket(front(x1 - 0.1, 0, 0.24), 0xe9e6dc, 0.85);
      } else if (who === Who.Ingrid) { // she stacks a woodpile as they do where she comes from, bark side up, and has never been asked what the skis are for
        const n = few ? 7 : 13, rows = few ? 4 : 7, D = few ? 0.26 : 0.145; for (let j = 0; j < rows; j++) for (let k = 0; k < n - (j & 1); k++) { const u = lerp(-1.05, 0.85, (k + (j & 1 ? 0.5 : 0)) / (n - 1)), [x, t, z] = gable(s, u, j * D * 0.86, 0.21), R = D * (0.38 + 0.15 * dice()); b.set(Surf.Wood, pick3(dice, 0xc49a62, 0xb58a55, 0xd2ab74)); const c = few ? 5 : 7, a0 = dice() * 6; for (let e = 0; e < c; e++) { const a = a0 + (e / c) * 6.2832, q = a0 + ((e + 1) / c) * 6.2832, O = s * 0.19, P = (A: number, o1: number): V3 => [x + o1, t + D / 2 + Math.sin(A) * R, z + Math.cos(A) * R]; wood(0xc9a26b); b.tri([x + O, t + D / 2, z], P(a, O), P(q, O), 0.8 + 0.3 * dice()); wood(0x4f3f30); b.quad(P(a, -O), P(a, O), P(q, O), P(q, -O), 0.7 + 0.4 * dice()); } }
        for (const e of [-1, 1]) { const N = few ? 4 : 9, P = (t: number, w: number, o1: number): V3 => { const q = lerp(-0.92, 0.92, t), tip = Math.max(0, t - 0.86) * 0.9; return gable(s, e * q * 0.62 + w * 0.82 - 0.1, 2.0 + q * 0.95 - e * w * 0.5, 0.05 + tip + o1 + (e > 0 ? 0.03 : 0)); }; for (let k = 0; k < N; k++) { const taper = k === N - 1 ? 0.25 : 1; wood(0xa5552c); b.quad(P(k / N, -0.045, 0.012), P(k / N, 0.045, 0.012), P((k + 1) / N, 0.045 * taper, 0.012), P((k + 1) / N, -0.045 * taper, 0.012)); } wood(0x2a211a); b.quad(P(0.46, -0.05, 0.03), P(0.46, 0.05, 0.03), P(0.52, 0.05, 0.03), P(0.52, -0.05, 0.03)); }
        K.coat(front(X - 1.12, 1.78, 0.02), 0xe0b01c, 0.80, 'x', true); K.wellies(front(X - 1.22, 0, 0.18), 0.2, 0x2e5a3a);
        for (const [u, up] of [[1.55, 2.0], [-1.62, 1.75]] as const) { const p = gable(s, u, up, 0.10); wood(0x9b7a4d); b.box(p[0], p[1], p[2], 0.17, 0.27, 0.17); b.set(Surf.Slate, 0x4e5358); b.box(p[0] + s * 0.02, p[1] + 0.27, p[2], 0.25, 0.025, 0.23, { roll: -s * 0.22 }); b.set(Surf.Paint, 0x0b0806); const n = 8, O = p[0] + s * 0.088; for (let k = 0; k < n; k++) b.tri([O, p[1] + 0.17, p[2]], [O, p[1] + 0.17 + Math.sin((k / n) * 6.283) * 0.026, p[2] + Math.cos((k / n) * 6.283) * 0.026], [O, p[1] + 0.17 + Math.sin(((k + 1) / n) * 6.283) * 0.026, p[2] + Math.cos(((k + 1) / n) * 6.283) * 0.026]); }
        { // the telescope, on its three legs, pointing out to sea
          const x = h.w / 2 + 0.95, z = F + 1.15, t = g(x, z), A: V3 = [x, t + 1.32, z]; wood(0x8a6236); for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.4, fx = x + Math.sin(a) * 0.42, fz = z + Math.cos(a) * 0.42; b.bar([fx, g(fx, fz) - 0.02, fz], [x + Math.sin(a) * 0.03, t + 1.28, z + Math.cos(a) * 0.03], 0.019, 5); }
          b.set(Surf.Metal, 0x3a3f42); b.bar([x, t + 1.24, z], A, 0.035, 6); const T = (q: number): V3 => [x + q * 0.30, A[1] + 0.06 + q * 0.16, z + q * 0.94]; b.set(Surf.Paint, 0xe2ddd0); b.bar(T(-0.28), T(0.46), 0.048, few ? 7 : 12); b.set(Surf.Paint, 0x1f2426); b.bar(T(0.44), T(0.60), 0.060, few ? 7 : 12); b.bar(T(-0.40), T(-0.27), 0.026, 7); K.solid(x, z, 0.34, 1.5);
        }
      } else if (who === Who.Grainne) { // a goal chalked on the gable, and where every shot landed
        const L = (u0: number, v0: number, u1: number, v1: number, w = 0.055) => { const n = few ? 2 : 9, du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv); for (let k = 0; k < n; k++) { const a = k / n, e = (k + 1) / n, q = w * (0.75 + 0.5 * dice()), nu = (-dv / l) * q / 2, nv = (du / l) * q / 2, j = (dice() - 0.5) * 0.02; b.quad(gable(s, u0 + du * a - nu + j, v0 + dv * a - nv, 0.012), gable(s, u0 + du * e - nu + j, v0 + dv * e - nv, 0.012), gable(s, u0 + du * e + nu + j, v0 + dv * e + nv, 0.012), gable(s, u0 + du * a + nu + j, v0 + dv * a + nv, 0.012), 0.85 + 0.2 * dice()); } };
        b.set(Surf.Paint, 0x2b3f63); L(-1.45, 0.30, -1.45, 2.75); L(1.45, 0.30, 1.45, 2.75); L(-1.45, 1.55, 1.45, 1.55);
        for (let k = 0; k < (few ? 6 : 17); k++) { const u = (dice() + dice() - 1) * 1.55, v = 0.45 + dice() * 1.25, R = 0.085 + dice() * 0.03, n = few ? 8 : 16; b.set(Surf.Lime, pick3(dice, 0xb7a273, 0xa8946a, 0xc0ad7f)); const C = gable(s, u, v, 0.007); for (let e = 0; e < n; e++) { const q = (i: number) => R * (0.90 + 0.13 * Math.sin(i * 1.7 + k) + 0.07 * Math.sin(i * 4.1 + k * 2)); b.tri(C, gable(s, u + Math.cos((e / n) * 6.283) * q(e), v + Math.sin((e / n) * 6.283) * q(e), 0.007), gable(s, u + Math.cos(((e + 1) / n) * 6.283) * q((e + 1) % n), v + Math.sin(((e + 1) / n) * 6.283) * q((e + 1) % n), 0.007), 0.9 + 0.3 * dice()); } }
        K.ball(gable(s, 1.05, 0, 0.32)); K.ball(gable(s, -1.75, 0, 0.18));
        K.coat(front(X - 1.15, 1.72, 0.02), 0x1f7a44, 0.62); // the plain jersey, and under it the boots, with the pitch still on them
        for (const e of [0, 0.17]) { const [x, t, z] = front(X - 1.28 + e, 0, 0.2); b.set(Surf.Paint, 0x191715); b.box(x, t + 0.03, z, 0.085, 0.07, 0.25, { taper: 0.8, round: true }); b.lathe(x, z - 0.07, [[0.045, t + 0.05], [0.048, t + 0.14], [0.038, t + 0.14]], 7); b.set(Surf.Lime, 0x4b3d2d); b.box(x, t, z, 0.09, 0.03, 0.26); }
        K.lean(front(X + 1.95, 0, 0.30), front(X + 2.02, 0.92, 0.05), 0.017, 0xc9a56c); { const [x, t, z] = front(X + 1.95, 0, 0.31); wood(0xc9a56c); b.box(x - 0.05, t, z, 0.17, 0.16, 0.022, { taper: 0.55, tilt: -0.25 }); }
      } else if (who === Who.Colm) { // the letter box in the wall, green like every other in the country, and nowhere to put a bicycle
        const [x, t] = front(X - 1.13, 0, 0), z = F; b.set(Surf.Paint, 0x1e6b3c); b.box(x, t + 0.72, z + 0.02, 0.36, 0.58, 0.10); b.box(x, t + 1.28, z + 0.03, 0.42, 0.06, 0.15); b.set(Surf.Paint, 0x070706); b.box(x, t + 1.16, z + 0.07, 0.24, 0.035, 0.008); b.set(Surf.Paint, 0xe9e2cf); b.box(x, t + 0.96, z + 0.07, 0.16, 0.12, 0.006); b.set(Surf.Paint, 0x3c3a36); for (let k = 0; k < 4; k++) b.box(x, t + 0.98 + k * 0.024, z + 0.074, 0.12 - 0.02 * (k % 2), 0.008, 0.003); b.set(Surf.Metal, 0xb39a52); b.box(x + 0.13, t + 0.88, z + 0.07, 0.022, 0.04, 0.01);
        b.set(Surf.Lime, 0x9b8a66); b.borrow(dice, () => b.rock(x + 0.05, t - 0.02, z + 0.22, 0.42, 0.40, 0.34)); b.set(Surf.Paint, 0x1e4a30); b.box(x + 0.05, t + 0.20, z + 0.40, 0.20, 0.05, 0.01);
      } else if (who === Who.Sorcha) { // the ribs of the next one, against the gable, and one small enough for somebody of nine
        const L = 3.5, n = few ? 5 : 11, m = few ? 5 : 9, V = (t: number, a: number): V3 => { const q = t * 2 - 1, half = 0.52 * Math.pow(1 - Math.pow(Math.abs(q), 2.8), 0.55) + 0.03, deep = 0.42 * Math.pow(1 - Math.pow(Math.abs(q), 3.4), 0.5) + 0.04, e = Math.cos(a) * half, i = Math.sin(a) * deep, lean = 0.20; return gable(s, q * L / 2, 0.60 + e * Math.cos(lean) - 0.08 * q * q, 0.10 + (0.55 - e) * Math.sin(lean) + i); };
        wood(0xc49c66); for (let k = 0; k <= n; k++) { const t = 0.03 + (0.94 * k) / n; line3(b, Array.from({ length: m + 1 }, (_, i) => V(t, (i / m) * Math.PI)), few ? 0.016 : 0.012); }
        wood(0xb0854f); for (let i = 0; i <= (few ? 4 : 8); i++) { const a = (i / (few ? 4 : 8)) * Math.PI; line3(b, Array.from({ length: few ? 7 : 15 }, (_, k) => V(0.012 + (0.976 * k) / (few ? 6 : 14), a)), i === 0 || i === (few ? 4 : 8) ? 0.024 : 0.009); }
        b.set(Surf.Paint, 0x15120f); { const [x, t, z] = front(X + 2.95, 0, 0.36); b.lathe(x, z, [[0.24, t], [0.27, t + 0.3], [0.24, t + 0.6], [0.21, t + 0.6], [0.21, t + 0.5], [0, t + 0.5]], few ? 8 : 14, { shade: (Y) => (Y > t + 0.45 ? 0.6 : 1) }); K.lean([x + 0.02, t + 0.45, z], [x + 0.16, t + 1.02, z - 0.18], 0.013); }
        for (const [k, len] of [[0, 2.3], [1, 2.25], [2, 1.35]] as const) { const x = X - 3.18 - k * 0.13, f = front(x, 0, 0.34), e = front(x + 0.12, len * 0.92, 0.04); K.lean(f, e, 0.02, 0xb58a55); b.box(f[0], f[1] - 0.02, f[2], 0.085, len * 0.34, 0.018, { tilt: -0.13, taper: 0.7 }); }
        K.creel(front(X + 0.98, 0, 0.32), true, 0.9);
        { const [x, t, z] = front(X - 1.05, 0, 0.55); b.set(Surf.Paint, 0xb23a26); for (let k = 0; k < 6; k++) { const a = (q: number) => 0.075 * Math.sqrt(Math.max(0, 1 - (q * 2 - 1) ** 2)) + 0.004, u = k / 6, v = (k + 1) / 6; for (const e of [-1, 1]) b.quad([x + (u - 0.5) * 0.44, t, z + e * a(u) * 0.5], [x + (v - 0.5) * 0.44, t, z + e * a(v) * 0.5], [x + (v - 0.5) * 0.44, t + 0.08, z + e * a(v)], [x + (u - 0.5) * 0.44, t + 0.08, z + e * a(u)]); } wood(0x7a5a38); b.bar([x, t, z], [x, t + 0.36, z], 0.006, 4); b.set(Surf.Lime, 0xe6dcc0); b.tri([x + 0.01, t + 0.10, z], [x + 0.17, t + 0.10, z + 0.02], [x + 0.01, t + 0.35, z]); }
      } else if (who === Who.Packie) { // two crooks, one for the good knee, and what forty sheep need
        K.lean(front(X + 0.80, 0, 0.30), front(X + 0.86, 1.38, 0.04), 0.014); K.lean(front(X + 0.96, 0, 0.32), front(X + 0.94, 1.25, 0.04), 0.013, 0x6b4a2c); for (const [x, up] of [[X + 0.86, 1.38], [X + 0.94, 1.25]] as const) line3(b, Array.from({ length: 8 }, (_, k) => { const a = (k / 7) * 4.1; const p = front(x + 0.065 - Math.cos(a) * 0.065, up + Math.sin(a) * 0.075, 0.045); return p; }), 0.013);
        K.wellies(front(X - 1.0, 0, 0.22), -0.3, 0x23292a); K.bucket(front(X + 3.0, 0, 0.26), 0x9aa0a2, 1.1, 0x9c2f22);
        { // a hurdle, for making a small field out of a large one
          wood(0x8d7a5c); const P = (u: number, up: number): V3 => gable(s, u, up * 0.98, 0.32 - up * 0.24); for (const u of [-1.0, 0, 1.0]) b.bar(P(u, 0), P(u, 1.16), 0.028, 5); for (const up of [0.16, 0.38, 0.60, 0.82, 1.04]) b.bar(P(-1.08, up), P(1.08, up + 0.02), 0.022, 5); b.bar(P(-1.0, 0.1), P(1.0, 1.08), 0.018, 4);
          for (const [u, w] of [[1.62, 0.62], [-1.62, 0.55]] as const) { const p = gable(s, u, -0.03, 0.34); b.set(Surf.Lime, 0xcabf9f); b.rock(p[0], p[1], p[2], 0.60, w * 1.25, 0.62); b.set(Surf.Lime, 0xece5d2); b.rock(p[0], p[1] + w * 0.92, p[2], 0.26, 0.20, 0.26); }
        }
      } else if (who === Who.Una) { // what was left out the day she was carried down, and nobody would move
        const x0 = X + 1.75; K.creel(front(x0 + 0.1, -0.03, 0.34), false, 0.95, true); { const [px, pt, pz] = front(x0 + 0.85, -0.03, 0.34); b.set(Surf.Metal, 0x4a2c1c); b.lathe(px, pz, [[0, pt], [0.16, pt + 0.04], [0.235, pt + 0.17], [0.215, pt + 0.31], [0.24, pt + 0.35], [0.20, pt + 0.33], [0.20, pt + 0.25]], few ? 8 : 16); b.set(Surf.Lime, 0x2a2016); b.lathe(px, pz, [[0.205, pt + 0.29], [0, pt + 0.30]], 9); for (let k = 0; k < (few ? 5 : 14); k++) { b.set(Surf.Lime, pick3(dice, 0x4d7030, 0x5b7f38, 0x3f5f2a)); b.leaf([px, pt + 0.28, pz], k * 2.4, 0.20 + 0.12 * dice(), 0.05, 0.6 + 0.7 * dice(), 1.4, 0.4, 0.2); } }
        K.lean(front(x0 + 1.35, 0, 0.34), front(x0 + 1.42, 1.55, 0.04), 0.017, 0x7d7566); { const [x, t, z] = front(x0 + 1.35, 0, 0.34); b.set(Surf.Metal, 0x5a3420); b.box(x, t - 0.05, z, 0.13, 0.30, 0.02, { tilt: -0.2 }); }
      }
    });
  };

  /** For the houses along the mainland road, where the roads are good enough for one: a black bicycle, leaned against a wall that faces +z */
  const bicycle = (b: Builder, g: (x: number, z: number) => number, x: number, z: number) => {
    const few = b.coarse, t = g(x, z) - 0.01, R = 0.335, tilt = 0.17, P = (u: number, up: number, out = 0): V3 => [x + u, t + up * Math.cos(tilt), z + out - up * Math.sin(tilt)], n = few ? 9 : 22, A = -0.53, B = 0.53;
    for (const c of [A, B]) { const rim = (k: number, q: number): V3 => { const a = (k / n) * 6.2832; return P(c + Math.cos(a) * q, R + Math.sin(a) * q); }; b.set(Surf.Paint, 0x17181a); for (let k = 0; k < n; k++) b.bar(rim(k, R - 0.015), rim(k + 1, R - 0.015), 0.018, 4); b.set(Surf.Metal, 0x8d8f90); for (let k = 0; k < n; k += few ? 3 : 2) b.bar(P(c, R), rim(k, R - 0.03), 0.0028, 3); b.bar(P(c, R, -0.05), P(c, R, 0.05), 0.022, 6); }
    b.set(Surf.Paint, 0x101214); const bb: V3 = P(-0.06, 0.28), seat: V3 = P(-0.21, 0.76), head: V3 = P(0.33, 0.82), low: V3 = P(0.37, 0.67);
    for (const [p, q, w] of [[bb, seat, 0.016], [seat, head, 0.016], [bb, low, 0.018], [head, low, 0.019], [bb, P(A, R), 0.011], [seat, P(A, R), 0.009], [low, P(B, R), 0.013]] as const) b.bar(p as V3, q as V3, w, 6);
    b.bar(head, P(0.30, 0.96), 0.012, 5); b.bar(seat, P(-0.24, 0.90), 0.012, 5); b.set(Surf.Metal, 0xa9abac); for (const e of [-1, 1]) { b.bar(P(0.32, 0.96), P(0.30, 0.98, e * 0.18), 0.011, 5); b.bar(P(0.30, 0.98, e * 0.18), P(0.12, 0.95, e * 0.25), 0.011, 5); }
    b.set(Surf.Lime, 0x4a2f1c); { const s = P(-0.27, 0.91); b.box(s[0], s[1], s[2], 0.27, 0.06, 0.17, { taper: 0.7, round: true }); } b.set(Surf.Paint, 0x101214); { const m = few ? 4 : 9; for (const [c, a0, a1] of [[A, 0.5, 3.3], [B, 0.9, 2.9]]) for (let k = 0; k < m; k++) { const q = (e: number, o: number): V3 => { const a = lerp(a0, a1, e / m); return P(c + Math.cos(a) * 0.365, R + Math.sin(a) * 0.365, o); }; b.quad(q(k, -0.03), q(k, 0.03), q(k + 1, 0.03), q(k + 1, -0.03)); } }
    b.set(Surf.Metal, 0x7b7d7e); const ring = few ? 6 : 12; for (let k = 0; k < ring; k++) b.bar(P(-0.06 + Math.cos((k / ring) * 6.283) * 0.09, 0.28 + Math.sin((k / ring) * 6.283) * 0.09, 0.04), P(-0.06 + Math.cos(((k + 1) / ring) * 6.283) * 0.09, 0.28 + Math.sin(((k + 1) / ring) * 6.283) * 0.09, 0.04), 0.006, 3);
    b.bar(P(-0.06, 0.28, 0.05), P(0.05, 0.16, 0.06), 0.009, 4); b.bar(P(-0.06, 0.28, -0.05), P(-0.17, 0.40, -0.06), 0.009, 4); b.set(Surf.Paint, 0xb0893c); { const s = P(0.44, 0.72); b.box(s[0], s[1], s[2], 0.20, 0.20, 0.28, { taper: 1.1 }); }
  };
  return { dress, bicycle, things };
}
const pick3 = (r: Rand, ...hex: number[]) => hex[Math.floor(r() * hex.length)];
const line3 = (b: Builder, P: V3[], rad: number) => { for (let k = 0; k + 1 < P.length; k++) b.bar(P[k], P[k + 1], rad, b.coarse ? 3 : 4); };
