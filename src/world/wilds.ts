import { parcel } from './thrift';
import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { Builder, Surf } from './build';
import { ATM, HIDE } from './glsl';
import type { Island, P3 } from './island';
import { Leaf, makeLeafTexture } from './leaves';
import { overMouth } from './cavern';
import { clamp, lerp, smooth, type Rand } from './noise';

/**
 * Everything middle-sized between the lighthouses: wind-bent pines and hawthorns, gorse, bracken,
 * mossy boulders, field walls with gaps, and boats and pots on the beach.
 *
 * Foliage is leaf clusters painted on cards that turn to the eye and are lit as if they were round,
 * so a tree is a few hundred triangles and still reads as leaves.
 */
type V = [number, number, number];
/** x, y, z, size, turn, tint, bloom */
interface Plant { x: number; y: number; z: number; s: number; yaw: number; tint: number; bloom: number }
interface Lod { geo: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; mesh: THREE.Mesh; n: number }
interface Kind { list: Plant[]; near: Lod; far: Lod; /** where the simpler shape takes over */ swap: number; /** drawn no further than */ reach: number; top: number }

/** Collects one plant's triangles. */
class Shape {
  pos: number[] = []; nor: number[] = []; col: number[] = []; card: number[] = []; sway: number[] = [];
  private v(p: V, n: V, c: V, k: [number, number, number, number], s: number) { this.pos.push(...p); this.nor.push(...n); this.col.push(...c); this.card.push(...k); this.sway.push(s); }
  leaf(p: V, n: V, size: number, tile: Leaf, c: V, sway: number) {
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [x, y] of q) this.v(p, n, c, [x, y, size, tile], sway);
  }
  /** Ground-fixed leaf with real corners; u,v run -1..1 over the mask */
  sheet(P: V[], uv: [number, number][], n: V, tile: Leaf, c: V, sway: number[]) {
    for (const i of [0, 1, 2, 0, 2, 3]) this.v(P[i], n, c, [uv[i][0], uv[i][1], -1, tile], sway[i]);
  }
  /** The point of a blade of grass, in one plain colour */
  blade(P: V[], n: V, tile: Leaf, c: V, sway: number[]) { for (let i = 0; i < 3; i++) this.v(P[i], n, c, [0, 0, -1, tile], sway[i]); }
  /** Tapered limb */
  limb(a: V, b: V, r0: number, r1: number, seg: number, c: V, s0: number, s1: number) {
    const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, u: V = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let x: V = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const xl = Math.hypot(...x); x = [x[0] / xl, x[1] / xl, x[2] / xl];
    const y: V = [(d[1] * x[2] - d[2] * x[1]) / l, (d[2] * x[0] - d[0] * x[2]) / l, (d[0] * x[1] - d[1] * x[0]) / l];
    const at = (o: V, rr: number, t: number): [V, V] => { const cs = Math.cos(t), sn = Math.sin(t), n: V = [x[0] * cs + y[0] * sn, x[1] * cs + y[1] * sn, x[2] * cs + y[2] * sn]; return [[o[0] + n[0] * rr, o[1] + n[1] * rr, o[2] + n[2] * rr], n]; };
    for (let k = 0; k < seg; k++) {
      const t0 = (k / seg) * 6.28319, t1 = ((k + 1) / seg) * 6.28319, A = at(a, r0, t0), B = at(a, r0, t1), C = at(b, r1, t1), D = at(b, r1, t0);
      for (const [q, s, e, u] of [[A, s0, 0, k], [B, s0, 0, k + 1], [C, s1, l, k + 1], [A, s0, 0, k], [C, s1, l, k + 1], [D, s1, l, k]] as [[V, V], number, number, number][]) this.v(q[0], q[1], c, [(u / seg) * 6.28319 * r0, a[1] + e, 0, 0], s);
    }
  }
  /** One unbroken limb through many points, with no seam where it bends */
  tube(P: V[], R: number[], seg: number, c: V | ((t: number) => V), s0: number, s1: number) {
    const N = P.length, rings: [V, V][][] = [], dist = [0]; let x: V = [0.31, 0.12, 0.94];
    for (let i = 0; i < N; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), k = x[0] * t[0] + x[1] * t[1] + x[2] * t[2];
      x = unit([x[0] - t[0] * k, x[1] - t[1] * k, x[2] - t[2] * k]); // carried along, so it never twists
      const y: V = [t[1] * x[2] - t[2] * x[1], t[2] * x[0] - t[0] * x[2], t[0] * x[1] - t[1] * x[0]];
      if (i) dist.push(dist[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
      rings.push(Array.from({ length: seg }, (_, j) => { const q = (j / seg) * 6.28319, cs = Math.cos(q), sn = Math.sin(q), n: V = [x[0] * cs + y[0] * sn, x[1] * cs + y[1] * sn, x[2] * cs + y[2] * sn]; return [[P[i][0] + n[0] * R[i], P[i][1] + n[1] * R[i], P[i][2] + n[2] * R[i]], n]; }));
    }
    const put = (i: number, j: number) => { const [p, n] = rings[i][j % seg]; this.v(p, n, typeof c === 'function' ? c(i / (N - 1)) : c, [(j / seg) * 6.28319 * R[0], P[0][1] + dist[i], 0, 0], lerp(s0, s1, i / (N - 1))); };
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < seg; j++) { put(i, j); put(i, j + 1); put(i + 1, j + 1); put(i, j); put(i + 1, j + 1); put(i + 1, j); }
  }
}

const unit = (v: V): V => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Finer sprays and more of them, where the machine can draw them: big ones read as the leaves of some giant plant */
let fine = 1;
/** Fill a flattened ball with leaf clusters: a soft skin lit from its shape, and a dark heart behind it so the gaps look into shade. */
function puff(S: Shape, r: Rand, c: V, rx: number, ry: number, n: number, size: number, tile: Leaf, dark: V, light: V, top: number, heart = 0.22) {
  if (tile === Leaf.Pine || tile === Leaf.Round) { n = Math.round(n * Math.pow(fine, 1.75)); size /= fine; }
  const core = Math.round(n * heart);
  for (let i = 0; i < n; i++) {
    const inner = i < core, j = inner ? i : i - core, m = inner ? core : n - core;
    // even cover of the ball, a little emptier below
    const u = 1 - (1.72 * (j + 0.5)) / m, a = j * 2.39996 + r() * 0.5, q = Math.sqrt(Math.max(0, 1 - u * u)), k = inner ? 0.42 : 0.62 + r() * 0.56;
    const d: V = [Math.cos(a) * q, u, Math.sin(a) * q], p: V = [c[0] + d[0] * rx * k, c[1] + d[1] * ry * k, c[2] + d[2] * rx * k];
    const t = inner ? 0 : clamp(0.46 + 0.5 * u + (r() - 0.5) * 0.30, 0, 1), g = inner ? 0.50 : 0.62 + r() * 0.72;
    S.leaf(p, inner ? unit([d[0] * 0.5, 0.8, d[2] * 0.5]) : unit([d[0] + (r() - 0.5) * 1.1, d[1] * (rx / ry) * 0.7 + 0.35 + (r() - 0.5) * 0.7, d[2] + (r() - 0.5) * 1.1]), size * (inner ? 1.15 : 0.66 + r() * 0.62), tile, [lerp(dark[0], light[0], t) * g, lerp(dark[1], light[1], t) * g, lerp(dark[2], light[2], t) * g], inner ? 0.05 : clamp(p[1] / top, 0.06, 1));
  }
}

const BARK2: V = [0.125, 0.115, 0.102];

/** Scots pine, bent and flagged by the west wind; its crown streams toward +x. */
function pine(r: Rand, full: boolean): Shape {
  const S = new Shape(), H = 6.2, seg = full ? 8 : 3, q: Rand = (() => { let n = 0.37; return () => (n = (n * 97.13 + 0.618034) % 1); })(); // the tufts' own dice, the same near and far
  let p: V = [0, -0.4, 0], w = 0.235; const lean = 0.17 + r() * 0.12, kink = r() * 6, K = 7;
  const T: V[] = [p];
  // grey plates at the foot, and fox-red where the bark flakes thin above
  const bark = (t: number): V => { const e = smooth(0.25, 0.75, t); return [lerp(0.150, 0.330, e), lerp(0.125, 0.168, e), lerp(0.108, 0.086, e)]; };
  for (let k = 1; k <= K; k++) { const y = (H * k) / K, q: V = [lean * y * y * 0.105 + Math.sin(kink + k * 1.2) * 0.15, y - 0.4, Math.cos(kink + k * 0.9) * 0.17]; if (!full) S.limb(p, q, w, w * 0.86, seg, bark(k / K), (k - 1) / 8, k / 8); p = q; w *= 0.86; T.push(q); }
  if (full) S.tube([T[0], [T[1][0] * 0.3, 0.05, T[1][2] * 0.3], ...T.slice(1)], [0.40, 0.27, ...T.slice(1).map((_, k) => 0.235 * Math.pow(0.86, k + 1))], seg + 2, bark, 0, K / 8); // one unbroken stem, spreading at the foot
  const pads = ([[0.50, 2.0, 1.15, 0.2], [0.60, 1.5, 0.95, 2.6], [0.66, 1.2, 0.8, -1.7], [0.72, 2.2, 1.45, -0.35], [0.80, 1.15, 1.1, 1.9], [0.88, 1.6, 1.35, 0.6], [1.0, 0.45, 1.4, 0]] as const).map(([t, out, rad, dir]) => ({ t, out, rad, an: dir + (r() - 0.5) * 0.7, up: 0.35 + r() * 0.35 }));
  for (const { t, out, rad, an, up } of pads) {
    const f = t * K, i = Math.min(K - 1, Math.floor(f)), u = f - i, a = T[i], b = T[i + 1], o: V = [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
    const c: V = [o[0] + Math.cos(an) * out + 0.35, o[1] + up, o[2] + Math.sin(an) * out];
    if (t < 1) {
      // a bough that sags, then turns up into its own tuft, with side shoots
      const m: V = [lerp(o[0], c[0], 0.55), lerp(o[1], c[1], 0.30) - 0.10, lerp(o[2], c[2], 0.55)], e: V = [c[0] - 0.15, c[1] - 0.12, c[2]];
      if (full) {
        S.limb(o, m, 0.080, 0.055, 6, bark(0.9), t * 0.8, t * 0.9); S.limb(m, e, 0.055, 0.022, 5, bark(1), t * 0.9, t);
        for (const g of [-1, 1]) S.limb(m, [m[0] + Math.cos(an + g * 0.75) * rad * 0.75, c[1] - 0.05, m[2] + Math.sin(an + g * 0.75) * rad * 0.75], 0.035, 0.012, 4, bark(1), t * 0.9, t);
      } else S.limb(o, e, 0.075, 0.03, 2, bark(0.9), t * 0.8, t);
    }
    // not one flat plate but a handful of tufts, each on its own twig and at its own height; the windward ones are thin and torn
    const tufts = full ? 6 : 4;
    for (let k = 0; k < tufts; k++) {
      const a2 = an + k * 2.39996 + q() * 0.7, far = k === 0 ? 0.1 : (0.50 + 0.45 * q()) * rad, dx = Math.cos(a2) * far, lee = smooth(-0.8, 0.5, dx / rad), R = rad * (0.36 + 0.24 * q()) * (0.62 + 0.38 * lee);
      const at: V = [c[0] + dx * (1.0 + 0.25 * lee), c[1] + (q() - 0.50) * rad * 0.95 + 0.14 * lee, c[2] + Math.sin(a2) * far], n = Math.round((full ? 10.5 : 3.4) * (0.45 + 0.65 * lee));
      if (full && k > 0) { const root: V = [lerp(o[0], c[0], 0.7), c[1] - 0.16, lerp(o[2], c[2], 0.7)]; S.limb(root, at, 0.024, 0.008, 4, bark(1), t * 0.9, t); }
      puff(S, q, at, R, R * 0.85, n, full ? 0.43 : 0.72, Leaf.Pine, [0.030, 0.050, 0.032], [0.108, 0.148, 0.070], H, 0.12);
      if (full && lee < 0.45) for (let e = 0; e < 2; e++) S.limb(at, [at[0] - 0.30 - q() * 0.35, at[1] + (q() - 0.3) * 0.35, at[2] + (q() - 0.5) * 0.5], 0.011, 0.003, 3, bark(0.4), t * 0.9, t); // dead twigs into the wind
    }
  }
  return S;
}

/**
 * Hawthorn on an open shore: a short twisted trunk leaning away from the weather. The west side is bitten back to bare
 * twigs and a thin close hedge; the crown climbs from it like a wave and breaks up ragged to leeward, toward +x.
 */
function thorn(r: Rand, full: boolean): Shape {
  const S = new Shape(), H = 4.1, seg = full ? 7 : 4, dark: V = [0.040, 0.058, 0.024], light: V = [0.132, 0.164, 0.056];
  const a: V = [0, -0.3, 0], b: V = [0.10, 0.42, 0.09], c: V = [0.10 + r() * 0.1, 0.90, -0.07], d: V = [0.52 + r() * 0.2, 1.36, 0.03];
  if (full) S.limb([0.03, -0.3, 0], [0.04, 0.2, 0.03], 0.32, 0.20, seg, BARK2, 0, 0.02);
  S.limb(a, b, 0.21, 0.165, seg, BARK2, 0, 0.05); S.limb(b, c, 0.165, 0.14, seg, BARK2, 0.05, 0.12); S.limb(c, d, 0.13, 0.095, seg, BARK2, 0.12, 0.25);
  const heads = Array.from({ length: 19 }, (_, k) => {
    // the hem of the crown is sheared along one rising line; the lee end hangs in pieces
    const u = (k + 0.5) / 19, lee = smooth(0.55, 1, u), z = Math.sin(k * 2.39996) * (0.55 + 0.75 * Math.sin(Math.min(1, u + 0.18) * 2.6)), top = 1.45 + 1.95 * Math.pow(u, 0.62) - 0.28 * z * z + 0.34 * Math.sin(k * 4.1 + 0.6);
    return { u, lee, c: [-0.75 + u * 3.9 + (r() - 0.5) * 0.3, top - (k % 3) * (0.20 + 0.26 * lee) - r() * (0.12 + 0.42 * lee), z] as V, R: (0.36 + 0.30 * Math.sin(Math.min(1, u * 1.3) * 2.4)) * (0.8 + r() * 0.4) };
  });
  // boughs fork from the trunk and lean over together, and each forks again into its part of the crown
  for (let g = 0; g < 5; g++) {
    const mine = heads.filter((_, k) => Math.min(4, Math.floor(k / 4)) === g), n = mine.length, from = g < 2 ? c : d, m: V = [0, 0, 0];
    for (const q of mine) for (let i = 0; i < 3; i++) m[i] += q.c[i] / n;
    const knee: V = [lerp(from[0], m[0], 0.40) - 0.05, lerp(from[1], m[1], 0.55), lerp(from[2], m[2], 0.42) + (g - 2) * 0.08];
    S.limb(from, knee, 0.088, 0.056, full ? 6 : 3, BARK2, 0.2, 0.35);
    for (const q of mine) {
      if (!full) { S.limb(knee, [q.c[0], q.c[1] - 0.05, q.c[2]], 0.040, 0.016, 2, BARK2, 0.35, 0.6); continue; }
      const mid: V = [lerp(knee[0], q.c[0], 0.5) - 0.10, lerp(knee[1], q.c[1], 0.62), lerp(knee[2], q.c[2], 0.5) + (r() - 0.5) * 0.25];
      S.limb(knee, mid, 0.046, 0.030, 5, BARK2, 0.35, 0.45); S.limb(mid, [q.c[0] + 0.12, q.c[1], q.c[2]], 0.030, 0.010, 4, BARK2, 0.45, 0.6);
    }
  }
  if (full) for (let k = 0; k < 13; k++) { // killed by the salt: crooked bare twigs to windward, each forking as it goes
    const y = 1.15 + r() * 1.15, z = (r() - 0.5) * 1.5, L = 0.42 + r() * 0.50, up = -0.12 + r() * 0.75, side = (r() - 0.5) * 0.9;
    const root: V = [-0.10, y - 0.10, z * 0.6], el: V = [root[0] - L * 0.55, root[1] + L * (up * 0.35 - 0.05), root[2] + L * side * 0.3], tip: V = [root[0] - L * (1.0 + 0.3 * r()), root[1] + L * up, root[2] + L * side];
    S.limb(root, el, 0.017, 0.010, 3, BARK2, 0.4, 0.5); S.limb(el, tip, 0.010, 0.003, 3, BARK2, 0.5, 0.65);
    for (let f = 0; f < 3; f++) { const t = 0.15 + 0.3 * f, a: V = [lerp(el[0], tip[0], t), lerp(el[1], tip[1], t), lerp(el[2], tip[2], t)]; S.limb(a, [a[0] - 0.04 - r() * 0.16, a[1] + (r() - 0.25) * 0.26, a[2] + (r() - 0.5) * 0.30], 0.006, 0.002, 3, BARK2, 0.6, 0.7); }
  }
  for (const q of heads) {
    const n = Math.round((full ? 4 + 18 * smooth(0.04, 0.42, q.u) - 7 * q.lee : 1.6 + 5 * smooth(0.04, 0.42, q.u) - q.lee)), size = full ? 0.34 : 0.56;
    puff(S, r, q.c, q.R * (0.86 + 0.40 * q.lee), q.R * 0.66, Math.round(n * 0.80), size * 0.92, Leaf.Round, dark, light, H, 0.06);
    // shoots that got away to leeward, with sky between them
    if (q.lee > 0.1 || (full && r() < 0.3)) for (let e = 0; e < (full ? 3 : 1); e++) {
      const L = 0.45 + r() * 0.65, tip: V = [q.c[0] + q.R * 0.7 + L, q.c[1] + (r() - 0.62) * 0.55, q.c[2] + (r() - 0.5) * 0.9];
      if (full) S.limb(q.c, tip, 0.012, 0.004, 3, BARK2, 0.6, 0.9);
      for (let i = 0; i < (full ? 4 : 1); i++) { const t = full ? 0.45 + 0.18 * i : 0.8, sh = 0.75 + r() * 0.5; S.leaf([lerp(q.c[0], tip[0], t), lerp(q.c[1], tip[1], t) + (r() - 0.5) * 0.1, lerp(q.c[2], tip[2], t)], unit([0.5, 0.8, (r() - 0.5)]), (full ? 0.25 : 0.40) * (1.1 - 0.35 * t), Leaf.Round, [light[0] * sh * 0.9, light[1] * sh * 0.9, light[2] * sh * 0.9], 0.8); }
    }
  }
  return S;
}

/**
 * The wishing thorn: hundreds of years old and never cut, for nobody would dare. Several stems have grown into one fluted
 * trunk, the boughs go out flat with the wind, and it is white with may. The boughs and where rags may hang are drawn from
 * `r` before any leaf, so they come out the same however many leaves there are.
 */
export function oldThorn(r: Rand, full: boolean): Shape & { hangs: V[] } {
  const S = Object.assign(new Shape(), { hangs: [] as V[] }), H = 5.6, seg = full ? 8 : 4;
  const spine = (t: number): V => [0.10 * Math.sin(t * 3.1) + 0.62 * t * t, -0.45 + 2.35 * t, 0.13 * Math.sin(t * 4.2 + 0.6)];
  const K = 7;
  // three stems wound about each other, with a deep groove between each pair
  for (let g = 0; g < 3; g++) {
    const at = (j: number): V => { const t = j / K, p = spine(t), a = g * 2.094 + t * 1.9 + 0.4, w = 0.17 * (1 + 0.9 * Math.pow(1 - t, 3)); return [p[0] + Math.cos(a) * w, p[1], p[2] + Math.sin(a) * w]; };
    const rad = (j: number) => { const t = j / K; return (0.205 - 0.055 * t + 0.13 * Math.pow(1 - t, 4)) * (1 + 0.10 * Math.sin(j * 2.3 + g * 1.7)); };
    const js = Array.from({ length: K + 1 }, (_, j) => j); S.tube(js.map(at), js.map(rad), seg, BARK2, 0, 0.02);
  }
  // roots stand out of the turf
  for (let k = 0; k < 7; k++) { const a = k * 0.898 + r() * 0.5, L = 0.7 + r() * 0.5, c = Math.cos(a), q = Math.sin(a); S.limb([c * 0.16, 0.30, q * 0.16], [c * 0.50, 0.03, q * 0.50], 0.15, 0.10, full ? 6 : 3, BARK2, 0, 0); S.limb([c * 0.50, 0.03, q * 0.50], [c * L * 1.25, -0.30, q * L * 1.25], 0.10, 0.04, full ? 6 : 3, BARK2, 0, 0); }
  const heads: { c: V; R: number }[] = [], crown = spine(1);
  // a crooked bough: every step turns a little up, down or aside, and always more to leeward
  const bough = (p: V, d: V, len: number, rad: number, depth: number, sway: number) => {
    const steps = depth === 3 ? 4 : 3; let q = p, e = d, w = rad; const line = [p], girth = [rad], from = sway;
    for (let k = 0; k < steps; k++) {
      e = unit([e[0] + 0.16 + (r() - 0.5) * 0.62, e[1] * 0.86 + (r() - 0.44) * 0.42, e[2] + (r() - 0.5) * 0.62]);
      const l = (len / steps) * (0.8 + r() * 0.4), n: V = [q[0] + e[0] * l, Math.max(q[1] + e[1] * l, 1.75), q[2] + e[2] * l], w2 = w * 0.82, s1 = sway + 0.07;
      line.push(n); girth.push(w2); q = n; w = w2; sway = s1;
      if (depth < 3 && k > 0) S.hangs.push(n);
      // side shoots all along it
      if (depth > 1 && k > 0) { const g = r() < 0.5 ? 1 : -1, a = Math.atan2(e[2], e[0]) + g * (0.65 + r() * 0.5); bough(q, unit([Math.cos(a), 0.10 + r() * 0.45, Math.sin(a)]), len * (0.46 + r() * 0.16), w * 0.62, depth - 1, sway); }
    }
    if (full || depth > 1) S.tube(line, girth, full ? (depth === 3 ? 7 : depth === 2 ? 5 : 3) : 3, BARK2, from, sway);
    heads.push({ c: [q[0], q[1] + 0.08, q[2]], R: 0.44 + r() * 0.26 + (depth - 1) * 0.10 });
  };
  for (let k = 0; k < 6; k++) { const a = k * 1.047 + (r() - 0.5) * 0.5; bough([crown[0] + Math.cos(a) * 0.08, crown[1] - 0.22 + r() * 0.2, crown[2] + Math.sin(a) * 0.08], unit([Math.cos(a) * 0.8 + 0.25, 0.55 + (k & 1) * 0.45, Math.sin(a) * 0.8]), 2.0 + r() * 0.5, 0.135, 3, 0.05); }
  const dark: V = [0.044, 0.066, 0.026], light: V = [0.142, 0.182, 0.060];
  for (const { c, R } of heads) {
    const m = full ? 1 : 0.30, z = full ? 1 : 1.75;
    puff(S, r, c, R * 1.15, R * 0.62, Math.max(2, Math.round(11 * m)), 0.33 * z, Leaf.Round, dark, light, H, 0.25);
    // may blossom lies along the tops of the sprays in flat white heads
    puff(S, r, [c[0], c[1] + R * 0.16, c[2]], R * 1.22, R * 0.62, Math.max(2, Math.round(13 * m)), 0.25 * z, Leaf.Round, [0.40, 0.385, 0.36], [0.70, 0.675, 0.63], H, 0);
  }
  return S;
}

function gorse(r: Rand, full: boolean): Shape {
  const S = new Shape();
  for (const [x, z, R, q] of [[0, 0, 0.74, 1], [0.60, 0.28, 0.52, 0.74], [-0.50, 0.34, 0.48, 0.68], [0.12, -0.46, 0.44, 0.60]] as const)
    puff(S, r, [x, 0.40 * q, z], R, 0.70 * q, full ? 20 : 5, full ? 0.33 : 0.56, Leaf.Gorse, [0.028, 0.046, 0.020], [0.090, 0.126, 0.044], 1.3);
  return S;
}

function bracken(r: Rand, full: boolean): Shape {
  const S = new Shape(), n = full ? 9 : 5;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.283 + r() * 0.5, L = 0.95 + r() * 0.35, w = 0.27 * L, up = 0.66 + r() * 0.42, c = Math.cos(a), s = Math.sin(a), seg = full ? 3 : 1, sh = 0.8 + r() * 0.4;
    // rises, then arches over
    const at = (t: number): V => { const o = L * (0.10 + t * 0.95 - 0.12 * t * t), y = up * Math.sin(Math.min(1, t * 0.80 + 0.12) * 2.05) * 0.98 - 0.08; return [c * o * 0.86, y, s * o * 0.86]; };
    for (let q = 0; q < seg; q++) {
      const t0 = q / seg, t1 = (q + 1) / seg, A = at(t0), B = at(t1), e = (p: V, m: number): V => [p[0] - s * w * m, p[1] - 0.06 * Math.abs(m), p[2] + c * w * m];
      for (const m of [-1, 1]) S.sheet([e(A, 0), e(A, m), e(B, m), e(B, 0)], [[0, -1 + 2 * t0], [m, -1 + 2 * t0], [m, -1 + 2 * t1], [0, -1 + 2 * t1]], unit([-c * 0.35 - s * m * 0.35, 1, -s * 0.35 + c * m * 0.35]), Leaf.Frond, [sh * (0.7 + 0.3 * t1), sh * (0.7 + 0.3 * t1), sh], [t0, t0, t1, t1].map((v) => v * 0.7));
    }
  }
  return S;
}

/**
 * Marram, the grass that holds a dune together: a dense tussock of rolled, grey-green blades that rise stiffly and bow over
 * at the tips, with last year's bleached straw among them and round the foot.
 */
function marram(r: Rand, full: boolean): Shape {
  const S = new Shape(), n = full ? 44 : 23, solid: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]];
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996 + r() * 0.8, q = Math.sqrt((k + 0.5) / n), foot = 0.17 * q, old = r() < 0.26, L = (0.95 - 0.30 * q) * (0.72 + r() * 0.5) * (old ? 0.8 : 1), out = (0.10 + 0.46 * q) * (0.7 + r() * 0.6) + (old ? 0.14 : 0);
    const c = Math.cos(a), s = Math.sin(a), w = (full ? 0.0078 : 0.0125) * (0.8 + r() * 0.5), t = a + 1.5708 + (r() - 0.5) * 1.6, wx = Math.cos(t) * w, wz = Math.sin(t) * w, droop = 0.10 + 0.34 * q + r() * 0.2;
    const at = (u: number): V => [c * (foot + out * u * (0.55 + 0.75 * u)) + 0.10 * u * u, L * (u - droop * u * u * u) - 0.03, s * (foot + out * u * (0.55 + 0.75 * u))];
    const g = 0.75 + r() * 0.5, tone = (u: number): V => old ? [lerp(0.16, 0.68, u) * g, lerp(0.13, 0.58, u) * g, lerp(0.07, 0.36, u) * g] : [lerp(0.040, 0.310, u) * g, lerp(0.056, 0.345, u) * g, lerp(0.022, 0.150, u) * g];
    const up = unit([c * 0.35, 1, s * 0.35]), cuts = full ? [0, 0.5, 0.82, 1] : [0, 0.62, 1];
    for (let i = 1; i < cuts.length; i++) {
      const u0 = cuts[i - 1], u1 = cuts[i], A = at(u0), B = at(u1), f0 = 1 - 0.55 * u0, f1 = i === cuts.length - 1 ? 0 : 1 - 0.55 * u1, P: V[] = [[A[0] - wx * f0, A[1], A[2] - wz * f0], [A[0] + wx * f0, A[1], A[2] + wz * f0], [B[0] + wx * f1, B[1], B[2] + wz * f1], [B[0] - wx * f1, B[1], B[2] - wz * f1]];
      if (f1) S.sheet(P, solid, up, Leaf.Frond, tone((u0 + u1) / 2), [u0, u0, u1, u1]); else S.blade([P[0], P[1], B], up, Leaf.Frond, tone(0.92), [u0, u0, u1]);
    }
  }
  return S;
}

const VERT_HEAD = /* glsl */ `
attribute vec4 aCard; attribute float aSway; attribute vec4 aAt; attribute vec3 aHow; attribute vec3 aTone;
uniform vec3 uPlayer, uDog;
varying vec3 vLeaf; varying vec3 vTone; varying float vBloom, vThick, vHide;
`;
/** Places a vertex: turns the plant, leans it in the wind, and faces each leaf card to the eye. */
const VERT = /* glsl */ `
  float cy = cos(aHow.x), sy = sin(aHow.x), sc = aAt.w;
  vec3 q0 = vec3(position.x * cy + position.z * sy, position.y, position.z * cy - position.x * sy) * sc;
  vec3 wn0 = vec3(normal.x * cy + normal.z * sy, normal.y, normal.z * cy - normal.x * sy);
  vec3 wp0 = aAt.xyz + q0;
  float phase = dot(aAt.xz, vec2(0.13, 0.17)), pw0 = min(aWindPow, 1.5), sw = aSway * aSway;
  wp0.xz += aWindDir * sw * sc * (0.10 + 0.55 * aGust * pw0 + 0.14 * sin(aTime * (1.1 + 0.6 * pw0) + phase * 6.0)) * (0.25 + pw0) * SWAY;
  wp0.xz += vec2(sin(aTime * 2.3 + phase * 9.0 + position.y), cos(aTime * 1.9 + phase * 7.0 + position.x)) * 0.018 * sw * sc * (0.5 + pw0);
  #ifdef BRUSH // you and the dog push the small things aside
  { vec2 dp = wp0.xz - uPlayer.xz, dq = wp0.xz - uDog.xz; float near0 = smoothstep(1.15, 0.2, length(dp)) * step(abs(uPlayer.y - aAt.y), 1.8), near1 = smoothstep(0.8, 0.1, length(dq)) * step(abs(uDog.y - aAt.y), 1.4);
    wp0.xz += (normalize(dp + 1e-3) * near0 * 0.42 + normalize(dq + 1e-3) * near1 * 0.3) * aSway; wp0.y -= (near0 * 0.22 + near1 * 0.12) * aSway; }
  #endif
  vLeaf = vec3(aCard.xy * 0.5 + 0.5, aCard.z == 0.0 ? -1.0 : aCard.w);
  if (aCard.z > 0.0) {
    float an = fract(dot(position, vec3(3.7, 5.1, 7.3)) + aHow.y * 3.0) * 6.283;
    #ifdef UPRIGHT
      an = (fract(an) - 0.5) * 0.9;
    #endif
    an += sin(aTime * (2.0 + pw0 * 2.0) + an * 7.0) * 0.05 * (0.4 + pw0);
    vec2 cc = mat2(cos(an), sin(an), -sin(an), cos(an)) * aCard.xy;
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), uv0 = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    wp0 += (rt * cc.x + uv0 * cc.y) * aCard.z * sc;
  }
  { // leaves thin out where they come between you and the camera, or right up against it
    vec3 ch = uPlayer + vec3(0.0, 1.2, 0.0) - cameraPosition, rel = wp0 - cameraPosition;
    float al = clamp(dot(rel, ch) / max(dot(ch, ch), 0.01), 0.0, 1.0);
    vHide = max(smoothstep(1.5, 0.75, length(rel - ch * al)) * step(length(ch), 14.0) * smoothstep(1.0, 0.86, al), smoothstep(2.1, 1.3, length(rel))); }
`;
const FRAG_CUT = /* glsl */ `
  vec4 leaf = vec4(1.0, 0.75, 0.0, 1.0); float cover = 1.0;
  if (vLeaf.z > -0.5) {
    float tl = floor(vLeaf.z + 0.5);
    vec2 luv = (clamp(vLeaf.xy, 0.01, 0.99) * vec2(1.0, -1.0) + vec2(0.0, 1.0) + vec2(mod(tl, 2.0), floor(tl * 0.5))) * 0.5;
    #ifdef SOFT
      leaf = texture2D(tLeaf, luv, -0.8); // needles hold a little farther out
    #else
      leaf = texture2D(tLeaf, luv);
    #endif
    vec2 px = fwidth(vLeaf.xy) * 512.0;
    float far0 = clamp(log2(max(max(px.x, px.y), 1.0)) * 0.26, 0.0, 1.0);
    #ifdef SOFT // four samples a pixel: leaves too fine to draw one by one still let their share of the sky through
      cover = mix(smoothstep(0.32, 0.60, leaf.r), clamp(leaf.r * 1.55, 0.0, 1.0), smoothstep(0.15, 0.55, far0));
      // from far off a card's own outline would show, and one gap in it lets a white dot of sky through: close the middle, thin the rim
      cover = mix(cover, clamp(leaf.r * mix(0.7, 1.8, smoothstep(0.52, 0.28, length(vLeaf.xy - 0.5))), 0.0, 1.0), smoothstep(0.35, 0.75, far0) * step(tl, 2.5));
      if (cover < 0.10) discard;
    #else
      // far off the mask thins as it blurs: lower the bar to keep the crown as full as it is up close
      if (leaf.r < mix(0.46, 0.30, far0)) discard;
    #endif
    if (tl < 1.5) leaf.g = mix(leaf.g, 0.46, 0.62 * smoothstep(0.15, 0.70, far0)); // tufts light and dark by turns look like scales from afar
  }
`;

/** What a layout of one's own is made with: see mainland/dress.ts */
export interface Tools {
  add(what: 'pine' | 'thorn' | 'gorse' | 'bracken', x: number, z: number, size: number): void;
  boulder(x: number, z: number, wide: number): void;
  marram(x: number, z: number, size: number): void;
  /** The mesh that a thing built at this place goes into, one for each patch of country */
  near(x: number, z: number): Builder;
  spread(x: number, z: number, radius: number, count: number, gap: number, tall: boolean, steepest: number, put: (x: number, z: number, d: number) => void): number;
  /** 0 pines and bracken, 1 thorns and gorse, 2 a bank of gorse, 3 mossy boulders and ferns */
  scene(kind: number, x: number, z: number): void;
  free(x: number, z: number, radius: number): boolean;
  /** A count, thinned to suit the quality */
  n(count: number): number;
  r(): number;
}

export class Wilds {
  readonly object = new THREE.Group();
  /** Stands of trees, for the sound of wind in them */
  readonly groves: { x: number; z: number; r: number }[] = [];
  /** Upturned curraghs on the beach */
  readonly boats: { x: number; z: number }[] = [];
  /** Soft contact shade for things without colliders: x, z, radius, strength */
  readonly shade: [number, number, number, number][] = [];
  private kinds: Kind[] = [];
  /** Just inside the gaps in the field walls, where every beast on the island has squeezed through */
  readonly gates: { x: number; z: number }[] = [];
  private mats: THREE.Material[] = [];
  private tex: THREE.DataTexture;
  private eye = new THREE.Vector3(1e9, 0, 0);
  private look = new THREE.Vector3();
  private dir = new THREE.Vector3();

  constructor(private ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[], clear: { x: number; z: number; r: number }[], wish: P3 | null, other?: (t: Tools) => void) {
    // Where things stand must not depend on the quality setting: courses are laid round the woods. So the layout draws from one
    // stream, and what is planted at each place from a stream of its own, whose length the quality may change.
    const lay = ctx.rng('world/wilds'), fixed = colliders.length, q = ctx.quality, low = q === 'low', hi = q === 'high', h = island.heightAt;
    let r: Rand = lay, places = 0;
    const apart = (what: string, plant: () => void) => { const hold = r; r = ctx.rng(`world/${what}`); plant(); r = hold; };
    this.object.name = 'wilds';
    this.tex = makeLeafTexture(ctx.rng('world/leaves'));
    const leafM = { value: this.tex };
    const mk = (sway: number, brush: boolean, upright: boolean, tones: [V, V, V], thru: number, winter: { c: V; k: number; snow: number }) => {
      const u = { tLeaf: leafM, uPlayer: ctx.uniforms.uPlayer, uDog: ctx.uniforms.uDog };
      const defs = `#define SWAY ${sway.toFixed(2)}\n#define THRU ${thru.toFixed(2)}\n${brush ? '#define BRUSH\n' : ''}${upright ? '#define UPRIGHT\n' : ''}`;
      const vec = (c: V) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;
      const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, alphaToCoverage: hi });
      m.customProgramCacheKey = () => `wilds${hi}${defs}${tones}${winter.c}`;
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${defs}${ATM}\n${VERT_HEAD}`)
          .replace('#include <beginnormal_vertex>', `${VERT}\nvec3 objectNormal = wn0; vTone = aTone * mix(${vec(tones[0])}, ${vec(tones[1])}, aHow.y); vBloom = aHow.z; { float hb = fract(dot(position, vec3(9.1, 4.3, 7.7)) + aHow.y * 5.0); vBloom *= mix(0.10, 1.25, smoothstep(0.32, 0.72, hb * 0.55 + 0.45 * smoothstep(-0.2, 0.7, wn0.y))); } vThick = aCard.z == 0.0 ? 0.0 : (0.35 + 0.65 * aSway) * THRU * mix(0.45, 1.0, smoothstep(0.04, 0.40, aSunDir.y));`)
          .replace('#include <begin_vertex>', 'vec3 transformed = wp0;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${hi ? '#define SOFT\n' : ''}uniform sampler2D tLeaf; uniform vec3 uPlayer; varying vec3 vLeaf, vTone; varying float vBloom, vThick, vHide;`)
          .replace('void main() {', `${HIDE}\nvoid main() {`)
          .replace('#include <color_fragment>', /* glsl */ `${FRAG_CUT}
            float hide = vHide;
            if (vLeaf.z < -0.5) hide = skHide(vec2(0.85, 0.45), vec2(1.9, 1.1)); // wood too, pixel by pixel: a bough can cross the view with both its ends far off
            if (hide > skGrain()) discard;
            vec3 lc = vTone * (0.16 + 1.45 * leaf.g);
            vec3 wup = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
            float blur = clamp(log2(max(max(fwidth(vLeaf.x), fwidth(vLeaf.y)) * 512.0, 1.0)) * 0.30, 0.0, 1.0);
            float isLeaf = step(-0.5, vLeaf.z);
            if (isLeaf < 0.5) { // bark: long fissures and plates
              vec2 bp = vLeaf.xy * 2.0 - 1.0; float f1 = texture2D(tNoise, bp * vec2(0.75, 0.13)).a, f2 = texture2D(tNoise, bp * vec2(2.3, 0.6) + 0.4).a;
              lc = vTone * (0.42 + 1.25 * smoothstep(0.28, 0.72, f1 * 0.62 + f2 * 0.38));
              lc = mix(lc, vec3(0.13, 0.17, 0.05), 0.55 * smoothstep(0.55, 0.75, f2 * 0.5 + 0.5 * smoothstep(0.2, 0.9, 0.5 - 0.5 * wup.x + 0.3 * wup.z)));
            } else if (aSnow > 0.01) { // hard weather dulls the leaf
              float gy = dot(lc, vec3(0.3, 0.6, 0.1)); lc = mix(lc, ${vec(winter.c)} * (0.5 + 5.5 * gy), aSnow * ${winter.k.toFixed(2)});
            }
            // one by one near to; from far off their share of the colour
            float fl = leaf.b * vBloom * isLeaf, on = smoothstep(mix(0.35, 0.05, blur), mix(0.60, 0.46, blur), fl);
            lc = mix(lc, mix(${vec(tones[2])}, vec3(0.42, 0.030, 0.018), aSnow * ${winter.c[0] > winter.c[1] && !upright ? '1.0' : '0.0'} * step(0.5, ${winter.snow.toFixed(2)})) * (0.50 + 0.55 * leaf.g), on);
            if (aSnow > 0.01) { // it lies on the tops of the clumps, not on every leaf
              float hold = smoothstep(0.42, 0.88, wup.y + (leaf.g - 0.5) * 0.35) * smoothstep(0.36, 0.62, texture2D(tNoise, vLeaf.xy * 0.16 + vTone.xy * 9.0).r * 0.5 + leaf.g * 0.5);
              lc = mix(lc, vec3(0.46, 0.51, 0.58), aSnow * hold * ${(winter.snow * 0.8).toFixed(2)});
            }
            diffuseColor.rgb = lc * mix(1.0, 0.78, aStorm); diffuseColor.a = cover;`)
          .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
          .replace('#include <opaque_fragment>', /* glsl */ `
            { vec3 tv = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
              float th = max(dot(tv, aSunDir), 0.0); th *= th * th;
              vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
              float back = clamp(0.5 - 0.5 * dot(wn, aSunDir), 0.0, 1.0), rim = pow(clamp(1.0 - abs(dot(wn, tv)), 0.0, 1.0), 2.0);
              // leaves pass light on: a green glow on the shaded side, sky from all round, a warm edge against the sun
              vec3 lg = vec3(0.70, 0.90, 0.38) * aSunCol / (0.72 + 0.16 * dot(aSunCol, vec3(1.0))) * vThick * (0.55 + 0.9 * leaf.g);
              outgoingLight += diffuseColor.rgb * (lg * (skSun * th * (0.7 + 1.5 * rim) + (0.10 + 0.14 * skSun) * back) + aAmbSky * 0.30 * vThick); }
            #include <opaque_fragment>`);
      };
      const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
      d.customProgramCacheKey = () => `wildsD${defs}`;
      d.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${defs}${ATM}\n${VERT_HEAD}`)
          .replace('#include <begin_vertex>', `${VERT}\nvec3 transformed = wp0; vTone = wn0; vBloom = vThick = 0.0;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tLeaf; varying vec3 vLeaf;').replace('#include <map_fragment>', FRAG_CUT);
      };
      this.mats.push(m, d);
      return { m, d };
    };
    const lod = (S: Shape, max: number, mat: { m: THREE.Material; d: THREE.Material }, cast: boolean): Lod => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(S.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(S.nor, 3));
      g.setAttribute('aTone', new THREE.Float32BufferAttribute(S.col, 3)); g.setAttribute('aCard', new THREE.Float32BufferAttribute(S.card, 4)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(S.sway, 1));
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aAt', a); g.setAttribute('aHow', b); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat.m);
      mesh.customDepthMaterial = mat.d; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      mesh.castShadow = cast && !low; mesh.receiveShadow = !low; mesh.visible = false;
      this.object.add(mesh);
      return { geo: g, a, b, mesh, n: 0 };
    };

    // ---- where things may stand --------------------------------------------------------------
    const s = island.sites, L = s.launch.position, K = island.stack, D = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z);
    /** Distance from a point to a straight line between two places */
    const off = (a: { x: number; z: number }, b: { x: number; z: number }, x: number, z: number) => { const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(a.x + dx * t - x, a.z + dz * t - z); };
    const first = s.lighthouses[0].base;
    /** tall things also keep the views and the flight clear */
    const free = (x: number, z: number, rad: number, tall = false, layout = false, dune = false) => {
      const y = h(x, z);
      if (y < 1.4 || Math.abs(x) > 700 || Math.abs(z) > 700) return false;
      if (island.pitchAt(x, z) < 11 + rad || island.fieldAt(x, z) < 2 + rad || (!dune && island.strandAt(x, z))) return false;
      for (let k = 0; k < 8; k++) if (island.pathAt(x + Math.cos(k * 0.785) * (rad + 0.9), z + Math.sin(k * 0.785) * (rad + 0.9)) > 0.10) return false;
      if (island.pathAt(x, z) > 0.06) return false;
      if (s.braziers.some((p) => D(p.bowl, x, z) < 4.6 + rad || D(p.position, x, z) < 3 + rad) || s.pages.some((p) => D(p.position, x, z) < 4.5 + rad) || s.shards.some((p) => D(p.position, x, z) < 4 + rad)) return false;
      if (s.lighthouses.some((l) => D(l.base, x, z) < 15 + rad || D(l.position, x, z) < 9 + rad) || s.chimes.some((c) => D(c.top, x, z) < 7 + rad) || D(L, x, z) < 15 + rad || D(s.landing.position, x, z) < 8 + rad) return false;
      if (s.cottage && D(s.cottage.position, x, z) < 9.5 + rad) return false; // room to play, dance and look on
      if (island.ruins.some((w) => D(w.position, x, z) < w.radius + 0.6 + rad) || clear.some((c) => D(c, x, z) < c.r + rad)) return false;
      if (tall && (off(L, K, x, z) < 16 || off(s.landing.position, first, x, z) < 7 || s.braziers.some((p) => D(p.bowl, x, z) < 7) || s.lighthouses.some((l) => off(l.position, { x: l.position.x + (l.position.x - l.base.x) * 6, z: l.position.z + (l.position.z - l.base.z) * 6 }, x, z) < 6.5))) return false;
      const near = (c: Collider) => {
        const far = (c.kind === 'box' ? c.hx + c.hz : c.r) + rad;
        return Math.abs(c.x - x) <= far && Math.abs(c.z - z) <= far && D(c, x, z) < (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) + rad;
      };
      return !(layout ? colliders.slice(0, fixed) : colliders).some(near);
    };
    fine = hi ? 1.55 : q === 'medium' ? 1.3 : 1;
    const kinds: { shape: (r: Rand, full: boolean) => Shape; list: Plant[]; swap: number; reach: number; top: number; mat: ReturnType<typeof mk>; seed: string }[] = [
      { shape: pine, list: [], swap: hi ? 55 : 34, reach: 1100, top: 7, mat: mk(1, false, true, [[0.88, 0.94, 1.0], [1.25, 1.14, 0.88], [0.8, 0.8, 0.7]], 0.75, { c: [0.046, 0.072, 0.050], k: 0.55, snow: 0.95 }), seed: 'pine' },
      { shape: thorn, list: [], swap: hi ? 50 : 30, reach: 900, top: 4.6, mat: mk(0.6, false, false, [[0.86, 0.95, 0.95], [1.32, 1.14, 0.78], [0.80, 0.77, 0.70]], 0.85, { c: [0.098, 0.078, 0.042], k: 0.80, snow: 0.6 }), seed: 'thorn' },
      { shape: gorse, list: [], swap: hi ? 34 : 20, reach: low ? 150 : 330, top: 1.6, mat: mk(0.18, true, false, [[0.9, 0.95, 0.95], [1.2, 1.12, 0.9], [0.80, 0.50, 0.030]], 0.8, { c: [0.055, 0.076, 0.045], k: 0.55, snow: 0.45 }), seed: 'gorse' },
      { shape: bracken, list: [], swap: hi ? 24 : 14, reach: low ? 60 : 130, top: 1.2, mat: mk(0.22, true, false, [[0.080, 0.132, 0.038], [0.200, 0.150, 0.055], [1, 1, 1]], 0.45, { c: [0.125, 0.068, 0.032], k: 0.92, snow: 0.40 }), seed: 'bracken' },
      { shape: marram, list: [], swap: hi ? 13 : 8, reach: low ? 55 : 130, top: 1, mat: mk(0.30, true, false, [[0.86, 0.92, 0.90], [1.12, 1.08, 1.0], [1, 1, 1]], 0.55, { c: [0.20, 0.165, 0.095], k: 0.45, snow: 0.35 }), seed: 'marram' },
      { shape: oldThorn, list: wish ? [{ x: wish.x, y: wish.y, z: wish.z, s: 1, yaw: 0, tint: 0.5, bloom: 1 }] : [], swap: hi ? 60 : 36, reach: 900, top: 5.6, mat: mk(0.5, false, false, [[1, 1, 1], [1, 1, 1], [0.80, 0.77, 0.72]], 0.85, { c: [0.30, 0.29, 0.28], k: 0.35, snow: 0.7 }), seed: 'oldthorn' },
    ];
    const [PINE, THORN, GORSE, BRACKEN] = [0, 1, 2, 3];
    const add = (k: number, x: number, z: number, size: number) => {
      if (island.sandAt(x, z) > 0.25) return;
      const p: Plant = { x, y: h(x, z) - 0.04, z, s: size, yaw: k < 2 ? (r() - 0.5) * 0.9 : r() * 6.283, tint: r(), bloom: k === GORSE ? 0.75 + r() * 0.5 : k === THORN ? (r() < 0.35 ? 1 : 0) : 0 };
      if (k === BRACKEN) p.tint = clamp(smooth(0.25, 0.75, island.heathAt(x, z)) * 0.55 + r() * 0.55, 0, 1);
      // no pine stands the salt behind the landing: hawthorns take their places there, and nobody walks into anything new
      if (k === PINE && D(s.landing.position, x, z) < 260 && p.y < 34) kinds[THORN].list.push({ ...p, s: size * 1.28, bloom: p.tint < 0.22 ? 1 : 0 }); else kinds[k].list.push(p);
      if (k < 2) { colliders.push({ kind: 'cylinder', x, z, r: (k ? 0.26 : 0.30) * size, y0: p.y - 1, y1: p.y + (k ? 2.2 : 4) * size }); this.shade.push([x + 0.5, z, (k ? 2.2 : 2.7) * size, 0.55]); } else this.shade.push([x, z, (k === GORSE ? 1.15 : 0.8) * size, k === GORSE ? 0.6 : 0.35]);
    };
    const cells = new Map<string, Builder>(), patch = low ? 512 : 256;
    const near = (x: number, z: number) => { const key = `${Math.floor((x + 768) / patch)},${Math.floor((z + 768) / patch)}`; let b = cells.get(key); if (!b) cells.set(key, (b = new Builder(ctx.rng(`world/wilds${key}`), low))); return b; };
    const boulder = (x: number, z: number, w: number) => {
      const y0 = h(x, z), y = overMouth(island.cave, x, z, y0) ? y0 - 30 : y0, b = near(x, z);
      b.at(x, y, z, 0); b.set(Surf.Stone, [0x85827c, 0x77756f, 0x979188][Math.floor(r() * 3)]);
      const k = 0.62 + r() * 0.4;
      b.rock(0, -0.2 * w, 0, w, w * k, w * (0.75 + r() * 0.35));
      if (w > 0.95) colliders.push({ kind: 'cylinder', x, z, r: w * 0.46, y0: y - 1, y1: y + w * k * 0.72 });
      this.shade.push([x, z, w * 0.85, 0.7]);
    };
    const flat = (x: number, z: number) => island.slopeAt(x, z);
    /** Scatter n of something round a centre, keeping them apart */
    const spread = (x: number, z: number, R: number, n: number, gap: number, tall: boolean, steep: number, put: (x: number, z: number, d: number) => void) => {
      const got: [number, number][] = [];
      for (let t = 0; t < n * 9 && got.length < n; t++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * R, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (got.some((g) => Math.hypot(g[0] - px, g[1] - pz) < gap) || flat(px, pz) > steep || !free(px, pz, gap * 0.3, tall)) continue;
        got.push([px, pz]); put(px, pz, d / R);
      }
      return got.length;
    };
    let N = low ? 0.45 : q === 'medium' ? 0.75 : 1, n = (v: number) => Math.max(1, Math.round(v * N));
    const planted: ((x: number, z: number) => void)[] = [
      // a stand of pines with bracken at their feet
      (x, z) => { this.groves.push({ x, z, r: 10 }); spread(x, z, 9.5, n(6), 3.1, true, 0.2, (a, b, d) => add(PINE, a, b, 1.15 - 0.4 * d + r() * 0.25)); spread(x, z, 10, n(16), 1.1, false, 0.22, (a, b) => add(BRACKEN, a, b, 0.8 + r() * 0.5)); spread(x, z, 9, 2, 2, false, 0.25, (a, b) => boulder(a, b, 0.8 + r() * 1.3)); },
      // thorns leaning together, gorse round them
      (x, z) => { this.groves.push({ x, z, r: 8 }); spread(x, z, 7.5, n(4), 3.0, true, 0.24, (a, b) => add(THORN, a, b, 0.8 + r() * 0.45)); spread(x, z, 9, n(7), 1.7, false, 0.28, (a, b) => add(GORSE, a, b, 0.65 + r() * 0.6)); spread(x, z, 9, n(8), 1.1, false, 0.24, (a, b) => add(BRACKEN, a, b, 0.8 + r() * 0.4)); },
      // a bank of gorse in flower
      (x, z) => { spread(x, z, 8, n(13), 1.35, false, 0.32, (a, b, d) => add(GORSE, a, b, 1.25 - 0.6 * d + r() * 0.3)); spread(x, z, 9, 2, 2.5, false, 0.3, (a, b) => boulder(a, b, 0.6 + r() * 1.0)); },
      // mossy boulders with ferns between
      (x, z) => { spread(x, z, 6, 6, 1.9, false, 0.34, (a, b, d) => boulder(a, b, (2.6 - 1.8 * d) * (0.7 + r() * 0.5))); spread(x, z, 7.5, n(15), 0.95, false, 0.3, (a, b) => add(BRACKEN, a, b, 0.75 + r() * 0.5)); spread(x, z, 8, 1, 2, true, 0.2, (a, b) => add(THORN, a, b, 0.75 + r() * 0.3)); },
    ];

    const scene = (k: number, x: number, z: number) => apart(`grove${places++}`, () => planted[k](x, z));

    if (other) other({ add: (what, x, z, size) => add({ pine: PINE, thorn: THORN, gorse: GORSE, bracken: BRACKEN }[what], x, z, size), boulder, near, spread, scene, free, n, r: () => r(), marram: (x, z, size) => { kinds[4].list.push({ x, y: h(x, z) - 0.02, z, s: size, yaw: r() * 6.28319, tint: r(), bloom: 0 }); } });
    else {
    // ---- along the ways ------------------------------------------------------------------------
    let turn = Math.floor(r() * 4);
    const wallsAt: number[][] = [];
    for (const p of s.paths) {
      if (p.to === 'tide') continue;
      const P = p.points, early = p.to === 'strand' || p.to === 'moor', step = early ? 21 : 34;
      let run = step * 0.6, sd = r() < 0.5 ? 1 : -1;
      for (let i = 1; i < P.length - 1; i++) {
        run += D(P[i - 1], P[i].x, P[i].z);
        if (run < step) continue;
        const a = P[i - 1], b = P[i + 1], l = D(a, b.x, b.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
        for (const m of [sd, -sd]) {
          const d = 9 + r() * 9, x = P[i].x + nx * d * m, z = P[i].z + nz * d * m, y = h(x, z);
          if (y < 2.6 || flat(x, z) > 0.26 || !free(x, z, 1, false, true)) continue;
          // no trees high on the mountain
          let k = turn++ % 4; if (y > 82 && k < 2) k = 3;
          scene(k, x, z);
          run = r() * 5; sd = -m;
          if (early || r() < 0.4) { const e = 6 + r() * 4, X = P[i].x - nx * e * m, Z = P[i].z - nz * e * m; scene(2 + (turn & 1), X, Z); }
          break;
        }
      }
      // low growth right beside the trail
      apart(`verge${p.to}`, () => { for (let i = 2; i < P.length - 2; i++) for (const m of [-1, 1]) {
        if (r() > (early ? 0.62 : 0.40)) continue;
        const a = P[i - 1], b = P[i + 1], l = D(a, b.x, b.z) || 1, d = 3.2 + r() * 3.2, x = P[i].x - ((b.z - a.z) / l) * d * m, z = P[i].z + ((b.x - a.x) / l) * d * m;
        if (h(x, z) < 3 || flat(x, z) > 0.3 || !free(x, z, 0.5)) continue;
        const c = r(); if (c < 0.42) add(GORSE, x, z, 0.5 + r() * 0.5); else if (c < 0.8) add(BRACKEN, x, z, 0.7 + r() * 0.5); else if (h(x, z) < 110) boulder(x, z, 0.45 + r() * 0.7);
      } });
      // field walls that once crossed the way, with a gate gap where the trail goes through
      for (const t of early ? [0.30, 0.74] : p.to === 'summit' ? [0.16] : [0.2, 0.62]) {
        const i = clamp(Math.floor(P.length * t), 2, P.length - 3), a = P[i - 1], b = P[i + 1], l = D(a, b.x, b.z) || 1;
        if (h(P[i].x, P[i].z) < 4) continue;
        for (const m of [-1, 1]) wallsAt.push([P[i].x, P[i].z, (-(b.z - a.z) / l) * m, ((b.x - a.x) / l) * m]);
      }
    }
    apart('fieldwalls', () => { for (const [x0, z0, nx, nz] of wallsAt) {
      const pts: [number, number][] = [], want = 16 + r() * 22; let bend = (r() - 0.5) * 0.03, a = Math.atan2(nz, nx), x = x0 + nx * 3.4, z = z0 + nz * 3.4;
      for (let d = 0; d < want; d += 1.6) {
        if (island.pathAt(x, z) > 0.12) { if (pts.length) break; } else if (flat(x, z) < 0.42 && h(x, z) > 2.5 && free(x, z, 0.1)) pts.push([x, z]); else if (pts.length) break;
        a += bend; bend += (r() - 0.5) * 0.02; x += Math.cos(a) * 1.6; z += Math.sin(a) * 1.6;
      }
      if (pts.length < 4) continue;
      const b = near(pts[0][0], pts[0][1]), H = 1.05, seed = r() * 20;
      b.at(0, 0, 0, 0); b.set(Surf.Stone, 0xa8a49a);
      const top = (t: number) => clamp(1.0 - smooth(0.55, 1, t) * 0.9 + 0.42 * Math.sin(t * 9 + seed) * Math.sin(t * 23 + seed * 2) - (Math.sin(t * 6.5 + seed) > 0.93 ? 0.8 : 0), 0, 1);
      b.wall(pts, H, 0.52, { size: low ? 0.72 : hi ? 0.52 : 0.62, ground: h, top, cope: !low });
      // a tall stone stands at the gate
      const [gx, gz] = pts[0]; this.gates.push({ x: gx - nx * 1.6, z: gz - nz * 1.6 }); b.box(gx - nx * 0.5, h(gx, gz) - 0.3, gz - nz * 0.5, 0.42, 1.75 + r() * 0.3, 0.36, { round: true, jit: 0.12, turn: -a });
      { const px = gx - nx * 0.5, pz = gz - nz * 0.5, g0 = h(gx, gz); colliders.push({ kind: 'cylinder', x: px, z: pz, r: 0.24, y0: g0 - 1.5, y1: g0 + 1.6 }); }
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], hh = H * top((i - 0.5) / (pts.length - 1)), mx = (ax + bx) / 2, mz = (az + bz) / 2;
        this.shade.push([mx, mz, 1.0, 0.5]);
        if (hh > 0.5) colliders.push({ kind: 'box', x: mx, z: mz, hx: Math.hypot(bx - ax, bz - az) / 2, hz: 0.31, yaw: Math.atan2(-(bz - az), bx - ax), y0: h(mx, mz) - 1.5, y1: h(mx, mz) + hh });
        // bracken crowds in along the foot of it, on whichever side is out of the wind and out of reach of the sheep
        for (const m of [-1, 1]) for (const u of low ? [0] : [-0.3, 0.25]) {
          const c = (k: number) => { const v = Math.sin((mx * 12.9898 + mz * 78.233 + m * 3.1 + u * 7.7) * k) * 43758.5453; return v - Math.floor(v); }, run = Math.sin(i * 0.7 + seed + m * 1.3);
          if (c(1) > 0.34 + 0.44 * run) continue;
          const o = 0.62 + 0.55 * c(2), sx = mx + (bx - ax) * u - ((bz - az) / 1.6) * o * m, sz = mz + (bz - az) * u + ((bx - ax) / 1.6) * o * m;
          if (island.sandAt(sx, sz) > 0.2 || !free(sx, sz, 0.1, false, true)) continue;
          kinds[BRACKEN].list.push({ x: sx, y: h(sx, sz) - 0.04, z: sz, s: 0.50 + 0.42 * c(3), yaw: c(4) * 6.283, tint: clamp(smooth(0.25, 0.75, island.heathAt(sx, sz)) * 0.55 + c(5) * 0.6, 0, 1), bloom: 0 });
          this.shade.push([sx, sz, 0.6, 0.3]);
        }
        if (r() < 0.22) { const w = 0.7 + r() * 0.5, sx = mx - (bz - az) * 0.6, sz = mz + (bx - ax) * 0.6; if (free(sx, sz, 0.2)) add(r() < 0.5 ? BRACKEN : GORSE, sx, sz, w); }
      }
    } });

    // ---- a low wall round the pitch, open where the trail comes in
    if (s.pitch) {
      const P = s.pitch, a = Math.sin(P.yaw), c = Math.cos(P.yaw), hl = P.length / 2 + 6.6, hw = P.width / 2 + 6.6, R = 7;
      const ring: [number, number][] = [], put = (u: number, v: number) => ring.push([P.position.x + u * a + v * c, P.position.z + u * c - v * a]);
      for (const [su, sv, t0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) {
        for (let k = 0; k <= 4; k++) { const t = (t0 + k / 4) * 1.5708; put(su * (hl - R) + Math.cos(t) * R, sv * (hw - R) + Math.sin(t) * R); }
        const long = su !== (sv as number), len = long ? 2 * (hw - R) : 2 * (hl - R), n = Math.round(len / 2.2);
        for (let k = 1; k < n; k++) { const e = (k / n) * len; if (!long) put(su > 0 ? hl - R - e : -(hl - R) + e, sv * hw); else put(su * hl, sv > 0 ? hw - R - e : -(hw - R) + e); }
      }
      const runs: [number, number][][] = [[]], open = (p: [number, number]) => Math.hypot(p[0] - P.gate.x, p[1] - P.gate.z) < 7.2 || island.pathAt(p[0], p[1]) > 0.06;
      let i0 = ring.findIndex(open); if (i0 < 0) i0 = 0;
      for (let k = 0; k < ring.length; k++) { const p = ring[(i0 + k) % ring.length]; if (open(p)) { if (runs[runs.length - 1].length) runs.push([]); } else runs[runs.length - 1].push(p); }
      for (const pts of runs) {
        if (pts.length < 3) continue;
        const b = near(P.position.x, P.position.z), seed = r() * 20, H = 0.95;
        b.at(0, 0, 0, 0); b.set(Surf.Stone, 0xa8a49a);
        b.wall(pts, H, 0.5, { size: low ? 0.9 : hi ? 0.62 : 0.74, ground: h, top: (t) => 0.92 + 0.08 * Math.sin(t * 40 + seed), cope: !low });
        for (const [e, f] of [[0, 1], [pts.length - 1, pts.length - 2]]) { const g = pts[e], q = pts[f]; b.box(g[0], h(g[0], g[1]) - 0.3, g[1], 0.46, 1.75, 0.42, { round: true, jit: 0.1, turn: -Math.atan2(q[1] - g[1], q[0] - g[0]) }); colliders.push({ kind: 'cylinder', x: g[0], z: g[1], r: 0.26, y0: h(g[0], g[1]) - 1.5, y1: h(g[0], g[1]) + 1.45 }); }
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1], [bx, bz] = pts[i], mx = (ax + bx) / 2, mz = (az + bz) / 2;
          this.shade.push([mx, mz, 1.0, 0.45]);
          colliders.push({ kind: 'box', x: mx, z: mz, hx: Math.hypot(bx - ax, bz - az) / 2, hz: 0.3, yaw: Math.atan2(-(bz - az), bx - ax), y0: h(mx, mz) - 1.5, y1: h(mx, mz) + H });
        }
      }
    }

    // ---- the open hills, seen from afar and flown over
    const hollow = (x: number, z: number) => { let m = 0; for (let k = 0; k < 8; k++) m += h(x + Math.cos(k * 0.785) * 28, z + Math.sin(k * 0.785) * 28) / 8; return m - h(x, z); };
    const groves: P3[] = [];
    if (low) N = 0.28;
    for (let t = 0; t < 1400 && groves.length < 30; t++) {
      const x = (r() - 0.5) * 1080, z = (r() - 0.5) * 1080, y = h(x, z);
      if (y < 4 || y > 78 || flat(x, z) > 0.17 || hollow(x, z) < 0.4 - t * 0.002 || groves.some((g) => D(g, x, z) < 46) || !free(x, z, 4, true, true)) continue;
      groves.push({ x, y, z });
      scene(r() < 0.5 ? 0 : r() < 0.6 ? 1 : 2, x, z);
    }
    if (low) N = 0.45;
    r = ctx.rng('world/thickets');
    for (let t = 0, k = 0; t < 1500 && k < n(90); t++) {
      const x = (r() - 0.5) * 1080, z = (r() - 0.5) * 1080, y = h(x, z);
      if (y < 4 || y > 95 || flat(x, z) > 0.34 || !free(x, z, 1)) continue;
      k++; const c = 2 + r() * 4; for (let j = 0; j < c; j++) { const X = x + (r() - 0.5) * 7, Z = z + (r() - 0.5) * 7; if (free(X, Z, 0.4)) add(GORSE, X, Z, 0.6 + r() * 0.8); }
    }

    this.shore(near, island, ctx.rng('world/shore'), free, colliders);
    { // marram along the top of the strands: every tussock knows its neighbours, and the wind keeps the sand bare between
      const g = ctx.rng('world/dunes'), land = s.landing.position, want = low ? 750 : hi ? 4200 : 2600, clump = 1 / 2.1;
      const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
      const lump = (x: number, z: number) => { const X = x * clump, Z = z * clump, i = Math.floor(X), j = Math.floor(Z); let m = 9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) m = Math.min(m, Math.hypot(i + a + 0.15 + 0.7 * hash(i + a, j + b) - X, j + b + 0.15 + 0.7 * hash(j + b + 7.3, i + a) - Z) + 0.35 * hash(i + a + 3.1, j + b)); return m; };
      for (let t = 0, m = 0; t < 150000 && m < want; t++) {
        const home = t % 5 < 3, a = g() * 6.28319, d = home ? 8 + g() * 210 : 0, x = home ? land.x + Math.cos(a) * d : (g() - 0.5) * 1300, z = home ? land.z + Math.sin(a) * d : (g() - 0.5) * 1300, e = island.sandAt(x, z);
        if (e < 0.015 || e > 0.90) continue;
        const y = h(x, z); if (y < 2.5 || y > 9 || island.pathAt(x, z) > 0.12 || flat(x, z) > 0.55) continue;
        const thick = smooth(0.92, 0.62, e) * smooth(0.0, 0.10, e), L = lump(x, z);
        if (L > 0.26 + 0.40 * thick || !free(x, z, 0.1, false, false, true)) continue;
        kinds[4].list.push({ x, y: y - 0.02, z, s: (0.74 + 0.46 * g()) * (0.74 + 0.36 * thick) * (1.12 - 0.5 * L), yaw: g() * 6.28319, tint: g(), bloom: 0 }); m++;
      }
    }
    }
    for (const b of cells.values()) if (b.triangles) this.object.add(low ? parcel(b.mesh(built, false), 120) : parcel(b.mesh(built, true), 80, 3000));
    if (island.cave) for (const k of [BRACKEN, 4]) kinds[k].list = kinds[k].list.filter((q) => !overMouth(island.cave, q.x, q.z, q.y));
    for (const k of kinds) {
      const g = ctx.rng(`world/${k.seed}`), max = Math.max(1, k.list.length), nearS = k.shape(g, !low), farS = k.shape(ctx.rng(`world/${k.seed}`), false);
      this.kinds.push({ list: k.list, near: lod(nearS, max, k.mat, k.seed !== 'marram'), far: lod(farS, max, k.mat, false), swap: low ? k.swap * 0.5 : k.swap, reach: k.reach, top: k.top });
    }
  }

  /** Boats and gear above the tide line, near where you come ashore. */
  private shore(near: (x: number, z: number) => Builder, island: Island, r: Rand, free: (x: number, z: number, rad: number) => boolean, colliders: Collider[]) {
    const h = island.heightAt, l = island.sites.landing.position, spots: [number, number][] = [];
    const find = (rad: number, a: number, b: number): [number, number] | null => {
      let best: [number, number] | null = null, v = -1e9;
      for (let t = 0; t < 260; t++) {
        const an = r() * 6.283, d = a + r() * (b - a), x = l.x + Math.cos(an) * d, z = l.z + Math.sin(an) * d, y = h(x, z);
        if (y < 1.6 || y > 5.5 || island.slopeAt(x, z) > 0.09 || spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 5) || !free(x, z, rad)) continue;
        const q = -Math.abs(d - (a + b) / 2) * 0.05 - Math.abs(y - 2.8) + r();
        if (q > v) { v = q; best = [x, z]; }
      }
      if (best) spots.push(best);
      return best;
    };
    /** Hull lofted from stem to stern. keel up when flip */
    const hull = (b: Builder, len: number, beam: number, deep: number, y: number, flip: boolean, skin: number, inside: number, band: number | null) => {
      const NS = 12, NR = 8, P: number[][][] = [];
      for (let i = 0; i <= NS; i++) {
        const t = i / NS, w = Math.pow(Math.sin(Math.min(1, t * 1.12 + 0.05) * Math.PI * 0.62 + 0.10), 0.8) * (t > 0.85 ? 1 - (t - 0.85) * 0.9 : 1) * (t < 0.04 ? 0.35 : 1), sheer = 0.26 * Math.pow(Math.abs(t - 0.6) * 1.9, 2) * deep, row: number[][] = [];
        for (let k = 0; k <= NR; k++) { const a = (k / NR - 0.5) * Math.PI, c = Math.cos(a), yy = -deep * Math.pow(c, 0.62) * (0.35 + 0.65 * Math.min(1, w)) + sheer; row.push([Math.sin(a) * beam * 0.5 * w, y + (flip ? -yy : yy + deep), (t - 0.5) * len]); }
        P.push(row);
      }
      for (let i = 0; i < NS; i++) for (let k = 0; k < NR; k++) {
        const a = P[i][k], c = P[i][k + 1], d = P[i + 1][k + 1], e = P[i + 1][k];
        b.set(Surf.Wood, band !== null && (k === 0 || k === NR - 1) ? band : skin); if (flip) b.quad(a, e, d, c); else b.quad(a, c, d, e);
        if (!flip) { b.set(Surf.Wood, inside); const inn = (p: number[]) => [p[0] * 0.95, p[1] + 0.03, p[2] * 0.985]; b.quad(inn(a), inn(e), inn(d), inn(c)); }
      }
      b.set(Surf.Wood, 0x8d7450);
      { // the stern board
        const S = P[NS], m = S[0].map((v, q) => (v + S[NR][q]) / 2);
        b.set(Surf.Wood, flip ? 0x4b4a45 : band ?? skin);
        for (let k = 0; k < NR; k++) { b.tri(m, S[k], S[k + 1]); b.tri(m, S[k + 1], S[k]); }
        b.set(Surf.Wood, 0x8d7450); b.bar(S[0] as V, S[NR] as V, 0.035, 4);
      }
      for (let i = 0; i < NS; i++) for (const k of [0, NR]) b.bar(P[i][k] as V, P[i + 1][k] as V, 0.035, 4);
      if (flip) { b.set(Surf.Wood, 0x5d594f); for (const k of [2, 3, 4, 5, 6]) for (let i = 0; i < NS; i++) b.bar(P[i][k] as V, P[i + 1][k] as V, k === 4 ? 0.035 : 0.02, 3); }
      else for (const i of [3, 6, 9]) { const a = P[i][0], c = P[i][NR]; b.box(0, a[1] - 0.14, a[2], Math.abs(a[0] - c[0]) * 0.96, 0.05, 0.26); }
    };
    const pot = (b: Builder, x: number, y: number, z: number, turn: number) => {
      const c = Math.cos(turn), s = Math.sin(turn), W = (a: number, q: number, d: number): V => [x + a * c + d * s, y + q, z - a * s + d * c];
      b.set(Surf.Wood, 0x7d6a4e); b.bar(W(-0.38, 0.03, -0.22), W(0.38, 0.03, -0.22), 0.03, 4); b.bar(W(-0.38, 0.03, 0.22), W(0.38, 0.03, 0.22), 0.03, 4);
      for (const u of [-0.36, 0, 0.36]) for (let k = 0; k < 5; k++) { const p = (t: number): V => W(u, 0.05 + Math.sin(t) * 0.36, -Math.cos(t) * 0.23); b.bar(p((k / 5) * Math.PI), p(((k + 1) / 5) * Math.PI), 0.016, 3); }
      b.set(Surf.Paint, 0x3d5a57); for (let k = 0; k < 6; k++) { const t = ((k + 0.5) / 6) * Math.PI; b.bar(W(-0.37, 0.05 + Math.sin(t) * 0.36, -Math.cos(t) * 0.23), W(0.37, 0.05 + Math.sin(t) * 0.36, -Math.cos(t) * 0.23), 0.009, 3); }
    };
    const box = (x: number, z: number, hx: number, hz: number, yaw: number, top: number) => { const y = h(x, z); colliders.push({ kind: 'box', x, z, hx, hz, yaw, y0: y - 1, y1: y + top }); };
    // two curraghs turned over on stones, tarred black
    for (let k = 0; k < 2; k++) {
      const p = find(3.4, 13, 34); if (!p) continue;
      const [x, z] = p, y = h(x, z), yaw = r() * 6.283, b = near(x, z);
      b.at(x, y, z, yaw);
      b.set(Surf.Stone, 0x8e8b85); for (const [a, c] of [[-0.45, -1.6], [0.45, -1.6], [-0.45, 1.5], [0.45, 1.5]]) b.rock(a, -0.16, c, 0.5, 0.36, 0.45);
      hull(b, 5.2, 1.45, 0.62, 0.13, true, k ? 0x46443f : 0x3a3d40, 0, null);
      box(x, z, 0.68, 2.5, yaw, 0.85); this.boats.push({ x, z }); this.shade.push([x, z, 1.9, 0.85]);
    }
    // a painted punt, drawn up and leaning
    { const p = find(3, 12, 30); if (p) { const [x, z] = p, y = h(x, z), yaw = r() * 6.283, b = near(x, z); b.at(x, y, z, yaw); hull(b, 4.2, 1.5, 0.58, -0.06, false, 0x2f6f8f, 0xb8a888, 0xe4ddcc); b.set(Surf.Wood, 0xa08a62); b.bar([-0.2, 0.62, -1.7], [0.35, 0.60, 1.9], 0.028, 4); b.bar([0.1, 0.62, -1.5], [-0.3, 0.60, 2.0], 0.028, 4); box(x, z, 0.72, 2.0, yaw, 0.62); this.shade.push([x, z, 1.7, 0.75]); } }
    // lobster pots in a heap, and floats that caught someone's eye
    for (let g = 0; g < 2; g++) {
      const p = find(1.8, 9, 26); if (!p) continue;
      const [x, z] = p, y = h(x, z), b = near(x, z); b.at(x, y, z, r() * 6.283);
      for (let k = 0; k < 5; k++) pot(b, (k % 3) * 0.95 - 0.95 + r() * 0.1, k > 2 ? 0.42 : 0, k > 2 ? 0.1 : (r() - 0.5) * 0.3, (r() - 0.5) * 0.5);
      for (let k = 0; k < 7; k++) { const a = r() * 6.283, d = 1.3 + r() * 0.6, R = 0.13 + r() * 0.06, fx = Math.cos(a) * d, fz = Math.sin(a) * d * 0.7; b.set(Surf.Paint, [0xe0542a, 0xe8b23a, 0xe9e3d3][k % 3]); b.lathe(fx, fz, Array.from({ length: 7 }, (_, i): [number, number] => [Math.sin((i / 6) * Math.PI) * R, 0.02 + R - Math.cos((i / 6) * Math.PI) * R]), 10); }
      colliders.push({ kind: 'cylinder', x, z, r: 1.15, y0: y - 1, y1: y + 0.8 }); this.shade.push([x, z, 1.6, 0.7]);
    }
    // a drying frame hung with net
    { const p = find(3, 14, 34); if (p) { const [x, z] = p, y = h(x, z), b = near(x, z), yaw = r() * 6.283; b.at(x, y, z, yaw); const G = (a: number) => { const [wx, wz] = b.world(a, 0); return h(wx, wz) - y; };
      b.set(Surf.Wood, 0x8b8172); for (const a of [-2.2, 0, 2.2]) b.bar([a, G(a) - 0.3, 0], [a + 0.05, G(a) + 2.0, 0], 0.055, 6, 0.045); b.bar([-2.5, G(-2.2) + 1.92, 0], [2.5, G(2.2) + 1.92, 0], 0.035, 5);
      b.set(Surf.Paint, 0x4f7a74); const drop = (u: number) => 0.55 + 0.35 * Math.sin(u * 9) + 0.25 * Math.sin(u * 23);
      for (let k = 0; k <= 26; k++) { const u = k / 26, a = -2.1 + u * 4.2, t = lerp(G(-2.2), G(2.2), u) + 1.9; b.bar([a, t, 0.03], [a + 0.05, t - drop(u) - 0.35, 0.10], 0.008, 3); if (k < 26) for (let j = 1; j < 6; j++) { const f = j / 6, a2 = a + 4.2 / 26; b.bar([a, t - (drop(u) + 0.35) * f, 0.03 + 0.07 * f], [a2, t - (drop((k + 1) / 26) + 0.35) * (f - 0.04), 0.03 + 0.07 * f], 0.006, 3); } }
      box(x, z, 2.3, 0.14, yaw, 1.9); this.shade.push([x, z, 1.2, 0.35]); } }
  }

  /** Sort plants into near and far shapes as the view moves. */
  /** Gorse, bracken and marram, which are thick enough to lie down behind */
  get thickets() { return this.kinds.slice(2, 5).flatMap((k) => k.list.map((q) => ({ x: q.x, z: q.z, s: q.s, tall: k.top * 0.78 }))); }
  /** The bracken by itself, for the sound of it */
  get fronds() { return this.kinds[3].list.map((q) => ({ x: q.x, z: q.z, s: q.s })); }
  /** Takes away what has no trunk to walk into from a piece of ground, turned as it is */
  clear(p: { x: number; z: number; yaw: number }, hx: number, hz: number) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), out = (q: { x: number; z: number }) => Math.abs((q.x - p.x) * c - (q.z - p.z) * s) > hx || Math.abs((q.x - p.x) * s + (q.z - p.z) * c) > hz;
    for (const k of this.kinds) { const left = k.list.filter(out); k.list.splice(0, k.list.length, ...left); }
  }
  update() {
    const cam = this.ctx.camera, e = cam.position, d = this.dir;
    cam.getWorldDirection(d);
    if (this.eye.distanceToSquared(e) < 1 && this.look.dot(d) > 0.9985) return;
    this.eye.copy(e); this.look.copy(d);
    const half = Math.min(1.5, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(cam.aspect, 1)) + 0.12), cs = Math.cos(half), sn = Math.sin(half);
    for (const k of this.kinds) {
      k.near.n = k.far.n = 0;
      for (const p of k.list) {
        const x = p.x - e.x, y = p.y + k.top * 0.5 * p.s - e.y, z = p.z - e.z, D = Math.sqrt(x * x + y * y + z * z);
        if (D > k.reach) continue;
        // outside the cone of view, unless near enough to cast a shadow into it
        const along = x * d.x + y * d.y + z * d.z, side = Math.sqrt(Math.max(0, D * D - along * along));
        if (side * cs - along * sn > k.top * p.s && D > (k.top > 3 ? 26 : 5)) continue;
        const o = D < k.swap ? k.near : k.far, i = o.n++, a = o.a.array as Float32Array, b = o.b.array as Float32Array;
        a[i * 4] = p.x; a[i * 4 + 1] = p.y; a[i * 4 + 2] = p.z; a[i * 4 + 3] = p.s * Math.min(1, (k.reach - D) / (k.reach * 0.15));
        b[i * 3] = p.yaw; b[i * 3 + 1] = p.tint; b[i * 3 + 2] = p.bloom;
      }
      for (const o of [k.near, k.far]) {
        o.geo.instanceCount = o.n; o.mesh.visible = o.n > 0;
        if (!o.n) continue;
        o.a.clearUpdateRanges(); o.a.addUpdateRange(0, o.n * 4); o.a.needsUpdate = true;
        o.b.clearUpdateRanges(); o.b.addUpdateRange(0, o.n * 3); o.b.needsUpdate = true;
      }
    }
  }

  get counts() { return this.kinds.slice(0, 4).map((k) => k.list.length); }
  dispose() { this.tex.dispose(); this.mats.forEach((m) => m.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
