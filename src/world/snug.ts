import * as THREE from 'three';
import type { Collider, Ctx, GameState, Spot, World } from '../core/types';
import { room, shared } from './atmosphere';
import { SNUG_FLOOR } from './island';
import { Builder, makeBuiltMaterial, Surf } from './build';
import { garland, lantern, wreath } from './yule';
import { ATM } from './glsl';

export type Thing = 'door' | 'map' | 'dresser' | 'bar' | 'fire';
/** Inside O'Malley's. All of it is in the world's own coordinates but `half`. A Spot is where she stands, facing the thing. */
export interface Snug {
  object: THREE.Object3D;
  /** Middle of the floor */
  position: THREE.Vector3;
  yaw: number;
  /** Half the room, x and z */
  half: [number, number];
  colliders: Collider[];
  things: Record<Thing, Spot>;
  /** In the order of the lighthouses */
  portraits: Spot[];
  /** Where she can sit; y is the top of the seat. The settle, the stool by the fire, a stool at the bar */
  seats: Spot[];
  /** Middle of the floor left for the players, facing the open side of their half ring */
  band: Spot;
  /** Where the dog lies */
  mat: Spot;
  /** Before the sixth nail, beside the five portraits. Nothing hangs on it until the photograph does. */
  nail: Spot;
  /** Hangs the photograph of Gran and her dog on the nail, or takes it away */
  photograph(on: boolean): void;
  /** The corner that shows the most of it */
  view(out: THREE.Vector3): void;
  /** On shows the room, hides the island and puts out the sun, the wind and the haze. Off gives them back. */
  inside(on: boolean): void;
  update(dt: number, state: GameState): void;
  dispose(): void;
}

const X = 4.2, Z = 3.0, EAVE = 2.25, RIDGE = 3.75, WIN = -2.55, FIRST = -1.48, NAIL = 0.49;
const AT = new THREE.Vector3(SNUG_FLOOR.x, SNUG_FLOOR.y, SNUG_FLOOR.z);
const KEEPERS: { name: string; coat: string; hair: string; skin: string; knit: boolean; beard: number; cap: boolean; bun: boolean; long: boolean; blind: boolean }[] = [
  { name: 'J. BREEN', coat: '#7d4a78', hair: '#a9a49c', skin: '#dba98c', knit: true, beard: 0, cap: false, bun: true, long: false, blind: false },
  { name: 'P. GANNON', coat: '#2f6b4a', hair: '#3a251c', skin: '#e2b090', knit: true, beard: 0, cap: false, bun: false, long: true, blind: true },
  { name: 'M. HOLM', coat: '#c9bfa4', hair: '#b9b5ad', skin: '#d39c7c', knit: true, beard: 1, cap: true, bun: false, long: false, blind: false },
  { name: 'F. MOY', coat: '#2a3550', hair: '#2e211b', skin: '#cf9674', knit: false, beard: 0.5, cap: false, bun: false, long: false, blind: false },
  { name: 'B. LACEY', coat: '#8c3a2a', hair: '#a54b1e', skin: '#e4b294', knit: false, beard: 0, cap: false, bun: false, long: true, blind: false },
];

export function makeSnug(ctx: Ctx, world: World): Snug {
  const r = ctx.rng('world/snug'), { quality } = ctx;
  const object = new THREE.Group(), colliders: Collider[] = [], trash: { dispose(): void }[] = [];
  object.name = 'snug';
  object.position.copy(AT);
  object.visible = false;
  const glow = { value: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0] }, mat = makeBuiltMaterial(glow, { value: [1, 1, 1, 1, 1] });
  trash.push(mat);
  const cast = quality !== 'low', rich = quality !== 'low';
  /** the room itself throws no shadow, or its walls would shade everything */
  const shell = new Builder(r), b = new Builder(r);
  shell.at(0, 0, 0); b.at(0, 0, 0);
  const box = (x: number, z: number, hx: number, hz: number, y1: number) => colliders.push({ kind: 'box', x: AT.x + x, z: AT.z + z, hx, hz, yaw: 0, y0: AT.y - 1, y1: AT.y + y1 });
  const post = (x: number, z: number, rad: number, y1: number) => colliders.push({ kind: 'cylinder', x: AT.x + x, z: AT.z + z, r: rad, y0: AT.y - 1, y1: AT.y + y1 });

  // ---------------------------------------------------------------- floor, walls and roof
  { // worn flags, no two the same
    shell.set(Surf.Wood, 0x14100c); shell.quad([-X, -0.05, Z], [X, -0.05, Z], [X, -0.05, -Z], [-X, -0.05, -Z]);
    for (let z = -Z; z < Z - 0.05;) {
      const d = Math.min(0.62 + r() * 0.3, Z - z);
      for (let x = -X; x < X - 0.05;) {
        let w = 0.6 + r() * 0.65; if (X - x - w < 0.45) w = X - x;
        shell.set(Surf.Stone, [0x77716a, 0x827a70, 0x6d6964, 0x8a8174][Math.floor(r() * 4)]);
        shell.box(x + w / 2, -0.12, z + d / 2, w * 0.985, 0.12 + r() * 0.006, d * 0.98, { jit: 0.012, round: true, shade: 0.82 + r() * 0.3 });
        x += w;
      }
      z += d;
    }
  }
  const LIME = 0xe9dcc0, S = shell;
  {
    // north, with the deep window; its reveals splay to let in what light there is
    const x0 = WIN - 0.55, x1 = WIN + 0.55, y0 = 0.98, y1 = 1.92, o = 0.12, B = -Z - 0.55;
    S.set(Surf.Lime, LIME);
    S.quad([-X, 0, -Z], [x0, 0, -Z], [x0, EAVE, -Z], [-X, EAVE, -Z]); S.quad([x1, 0, -Z], [X, 0, -Z], [X, EAVE, -Z], [x1, EAVE, -Z]);
    S.quad([x0, 0, -Z], [x1, 0, -Z], [x1, y0, -Z], [x0, y0, -Z]); S.quad([x0, y1, -Z], [x1, y1, -Z], [x1, EAVE, -Z], [x0, EAVE, -Z]);
    S.quad([x0, y0, -Z], [x0, y1, -Z], [x0 + o, y1 - 0.06, B], [x0 + o, y0 + 0.02, B], 1.02); S.quad([x1, y1, -Z], [x1, y0, -Z], [x1 - o, y0 + 0.02, B], [x1 - o, y1 - 0.06, B], 1.02);
    S.quad([x0, y1, -Z], [x1, y1, -Z], [x1 - o, y1 - 0.06, B], [x0 + o, y1 - 0.06, B], 0.9);
    S.set(Surf.Wood, 0x8d7450); S.box(WIN, y0 - 0.05, -Z - 0.22, 1.16, 0.06, 0.72, { jit: 0.01 });
    // sashes, painted green like the door
    S.set(Surf.Paint, 0x2c5a40);
    for (const x of [x0 + o, WIN, x1 - o]) S.box(x, y0, B + 0.03, 0.055, y1 - y0 - 0.05, 0.05);
    for (const y of [y0 + 0.01, (y0 + y1) / 2 - 0.03, y1 - 0.1]) S.box(WIN, y, B + 0.03, 0.88, 0.05, 0.05);
    // south, with the door
    S.set(Surf.Lime, LIME);
    S.quad([X, 0, Z], [1.62, 0, Z], [1.62, EAVE, Z], [X, EAVE, Z]); S.quad([0.62, 0, Z], [-X, 0, Z], [-X, EAVE, Z], [0.62, EAVE, Z]); S.quad([1.62, 1.98, Z], [0.62, 1.98, Z], [0.62, EAVE, Z], [1.62, EAVE, Z]);
    // gables
    for (const s of [-1, 1]) S.quad([s * X, 0, s * Z], [s * X, 0, -s * Z], [s * X, EAVE, -s * Z], [s * X, EAVE, s * Z]), S.tri([s * X, EAVE, s * Z], [s * X, EAVE, -s * Z], [s * X, RIDGE, 0]);
    // the old skirting of tar against the damp
    S.set(Surf.Lime, 0x5a4a3a);
    for (const s of [-1, 1]) for (const [a, c] of s < 0 ? [[-X, X]] : [[-X, 0.62], [1.62, X]]) S.quad([a, 0, s * (Z - 0.008)], [c, 0, s * (Z - 0.008)], [c, 0.24, s * (Z - 0.008)], [a, 0.24, s * (Z - 0.008)]);
    S.quad([X - 0.008, 0, Z], [X - 0.008, 0, -Z], [X - 0.008, 0.24, -Z], [X - 0.008, 0.24, Z]);
  }
  { // boards, rafters and ties, black with a century of turf smoke
    const n = 9;
    for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
      const u = k / n, v = (k + 1) / n, P = (t: number, x: number) => [x, EAVE + (RIDGE - EAVE) * t + 0.04, s * Z * (1 - t)];
      S.set(Surf.Wood, [0x4e3822, 0x574027, 0x47331f][k % 3]); S.quad(P(u, -X), P(u, X), P(v, X), P(v, -X), 0.8 + r() * 0.35);
    }
    S.set(Surf.Wood, 0x4a3422);
    for (let k = 0; k <= 7; k++) { const x = -X + 0.25 + (k / 7) * (2 * X - 0.5); for (const s of [-1, 1]) S.bar([x, EAVE - 0.03, s * Z], [x, RIDGE - 0.03, 0], 0.055, 5); if (k % 2) S.bar([x, 3.0, -1.5], [x, 3.0, 1.5], 0.045, 5); }
    S.bar([-X, RIDGE - 0.05, 0], [X, RIDGE - 0.05, 0], 0.07, 6);
    // two tie beams, squared with an adze; the lamps hang from them
    for (const x of [-0.7, 2.05]) S.box(x, 2.66, 0, 0.17, 0.18, 4.5, { jit: 0.012 });
  }
  { // the half-door, shut for the night, and its latch
    const D = Z - 0.02;
    S.set(Surf.Wood, 0x3c3026); for (const x of [0.58, 1.66]) S.box(x, 0, D, 0.1, 2.04, 0.14); S.box(1.12, 1.96, D, 1.18, 0.12, 0.16);
    for (const [y, h] of [[0.02, 1.0], [1.05, 0.9]]) {
      for (let k = 0; k < 6; k++) { S.set(Surf.Paint, 0x1f5b3d); S.box(0.705 + k * 0.166, y, D, 0.16, h, 0.045, { shade: 0.86 + r() * 0.25 }); }
      S.set(Surf.Paint, 0x1a4d34); for (const e of [0.13, h - 0.2]) S.box(1.12, y + e, D - 0.04, 0.98, 0.1, 0.035);
    }
    S.set(Surf.Metal, 0x2b2a29); S.box(0.8, 1.0, D - 0.07, 0.2, 0.04, 0.03); for (const y of [0.24, 0.9, 1.26, 1.82]) S.box(1.5, y, D - 0.065, 0.26, 0.035, 0.02);
  }

  // ---------------------------------------------------------------- the hearth
  const FX = -3.62;
  {
    const front = -3.4, tone = () => S.set(Surf.Stone, [0x8b8177, 0x776f68, 0x978c7e, 0x6e6660][Math.floor(r() * 4)]);
    for (const s of [-1, 1]) for (let k = 0, y = 0; k < 5; k++) { const h = 0.27; tone(); S.box((-X + front) / 2, y, s * (1.06 + (r() - 0.5) * 0.03), X + front + (r() - 0.3) * 0.05, h * 1.01, 0.62, { jit: 0.06, round: true, worn: rich, shade: 0.85 + r() * 0.25 }); y += h; }
    S.set(Surf.Wood, 0x4a3422); b.set(Surf.Wood, 0x50392a); S.box((-X + front) / 2 + 0.06, 1.35, 0, X + front + 0.16, 0.24, 2.86, { jit: 0.02 });
    // the breast above, limewashed and leaning back into the gable
    S.set(Surf.Lime, 0xe2d2b2); const y0 = 1.59, y1 = 3.2, a = front - 0.04, c = -X + 0.26, w0 = 1.3, w1 = 0.62;
    S.quad([a, y0, w0], [a, y0, -w0], [c, y1, -w1], [c, y1, w1]); for (const s of [-1, 1]) S.quad([-X, y0, s * w0], [a, y0, s * w0], [c, y1, s * w1], [-X, y1, s * w1]); S.quad([a, y0, -w0], [a, y0, w0], [-X, y0, w0], [-X, y0, -w0]);
    // sooty inside
    S.set(Surf.Paint, 0x17110d); const O = 0.69, Bk = -X + 0.03;
    S.quad([Bk, 0, O], [Bk, 0, -O], [Bk, 1.4, -O], [Bk, 1.4, O]); for (const s of [-1, 1]) S.quad([Bk, 0, s * O], [front - 0.05, 0, s * O], [front - 0.05, 1.36, s * O], [Bk, 1.36, s * O]); S.quad([Bk, 1.36, -O], [front - 0.06, 1.36, -O], [front - 0.06, 1.36, O], [Bk, 1.36, O]);
    tone(); S.box(-3.34, -0.06, 0, 1.0, 0.105, 2.1, { jit: 0.02, round: true });
    box((-X + front) / 2, 1.06, 0.42, 0.34, 2); box((-X + front) / 2, -1.06, 0.42, 0.34, 2); box(-3.72, 0, 0.5, 0.8, 1.2);
    // turf on the fire: sods stood round a red heart
    const sod = (x: number, y: number, z: number, turn: number, tilt: number, hot: number) => { if (hot) { S.glow = 0; S.set(Surf.Glow, 0x3a1206); } else S.set(Surf.Wood, [0x3a261a, 0x46301f, 0x2e1e15][Math.floor(r() * 3)]); S.box(x, y, z, 0.11, 0.12, 0.34, { jit: 0.09, turn, tilt }); };
    S.set(Surf.Paint, 0x8a8178); S.lathe(FX - 0.12, 0, [[0.5, 0.04], [0.4, 0.09], [0, 0.13]], 14);
    for (let k = 0; k < 12; k++) { const t = (k / 12) * 6.283; sod(FX - 0.12 + Math.sin(t) * 0.22, 0.10, Math.cos(t) * 0.26, t, -0.75 + r() * 0.2, k % 3 === 0 ? 1 : 0); }
    for (let k = 0; k < 7; k++) sod(FX - 0.12 + (r() - 0.5) * 0.26, 0.10 + r() * 0.05, (r() - 0.5) * 0.36, r() * 3, 0, 1);
    // the crane and its kettle
    S.set(Surf.Metal, 0x2c2a29); S.bar([-4.02, 0.05, -0.62], [-4.02, 1.2, -0.62], 0.022, 6); S.bar([-4.02, 1.15, -0.62], [FX - 0.1, 1.15, 0.1], 0.018, 6); S.bar([FX - 0.1, 1.15, 0.1], [FX - 0.1, 0.86, 0.1], 0.009, 4);
    S.lathe(FX - 0.1, 0.1, [[0.10, 0.55], [0.15, 0.60], [0.155, 0.68], [0.10, 0.76], [0.03, 0.78], [0.025, 0.81], [0, 0.82]], 12); S.bar([FX - 0.1, 0.62, 0.24], [FX - 0.1, 0.75, 0.36], 0.022, 6, 0.013);
    for (let k = 0; k < 6; k++) { const p = (q: number) => { const t = (q / 6) * Math.PI; return [FX - 0.1, 0.74 + Math.sin(t) * 0.13, 0.1 + Math.cos(t) * 0.11]; }; S.bar(p(k), p(k + 1), 0.008, 4); }
    // what lives on the mantel: heather in a jug, two china dogs, a tea tin, a candlestick
    const T = 1.59, mx = -3.42;
    b.set(Surf.Lime, 0xd9cba8); b.lathe(mx, 0, [[0.04, T], [0.06, T + 0.06], [0.036, T + 0.13], [0.045, T + 0.16]], 10); for (let k = 0; k < (rich ? 16 : 7); k++) { const t = r() * 6.283, q = 0.03 + r() * 0.09, y = T + 0.24 + r() * 0.12, P = [mx + Math.cos(t) * q * 0.5, y, Math.sin(t) * q]; b.set(Surf.Lime, 0x4a5a2c); b.bar([mx, T + 0.14, 0], P, 0.0035, 3); b.set(Surf.Lime, k % 3 ? 0x9a5a9a : 0x7c4a86); b.rock(P[0], P[1], P[2], 0.032, 0.06, 0.032); }
    for (const s of [-1, 1]) { const z = s * 0.62; b.set(Surf.Lime, 0xf6f2e8); b.lathe(mx, z, [[0.055, T], [0.06, T + 0.05], [0.035, T + 0.13], [0.03, T + 0.15]], 9); b.lathe(mx + 0.01, z, [[0.02, T + 0.13], [0.042, T + 0.17], [0.03, T + 0.215], [0, T + 0.225]], 9); b.set(Surf.Paint, 0xa9572e); for (const e of [-1, 1]) b.box(mx, T + 0.15, z + e * 0.042, 0.03, 0.055, 0.014); b.set(Surf.Paint, 0xc9a04a); b.lathe(mx, z, [[0.036, T + 0.125], [0.038, T + 0.137]], 9); }
    b.set(Surf.Paint, 0x9c2f22); b.box(mx, T, -0.95, 0.10, 0.16, 0.13); b.set(Surf.Paint, 0xd9b65a); b.box(mx + 0.051, T + 0.05, -0.95, 0.004, 0.06, 0.09); b.set(Surf.Metal, 0xb98a3a); b.lathe(mx, 0.98, [[0.06, T], [0.055, T + 0.012], [0.012, T + 0.03], [0.012, T + 0.13], [0.022, T + 0.14]], 9); b.set(Surf.Lime, 0xf2e8cf); b.lathe(mx, 0.98, [[0.011, T + 0.14], [0.010, T + 0.24], [0, T + 0.245]], 7);
    // turf in its creel, tongs against the wall
    const tx = -3.05, tz = 1.55; b.set(Surf.Wood, 0x8a6a3f); for (let k = 0; k < 14; k++) { const t = (k / 14) * 6.283; b.bar([tx + Math.cos(t) * 0.21, 0, tz + Math.sin(t) * 0.21], [tx + Math.cos(t) * 0.27, 0.38, tz + Math.sin(t) * 0.27], 0.012, 4); } for (const [y, q] of [[0.08, 0.222], [0.2, 0.24], [0.31, 0.258], [0.38, 0.272]]) ring(b, tx, y, tz, q, 0.016);
    for (let k = 0; k < 9; k++) { b.set(Surf.Wood, [0x3a261a, 0x46301f][k % 2]); b.box(tx + (r() - 0.5) * 0.24, 0.16 + k * 0.035, tz + (r() - 0.5) * 0.2, 0.11, 0.11, 0.3, { jit: 0.09, turn: r() * 3, tilt: (r() - 0.5) * 0.5 }); } post(tx, tz, 0.27, 0.5);
    b.set(Surf.Metal, 0x3a3634); for (const e of [-0.03, 0.03]) b.bar([-3.2, 0.03, -1.44 + e * 2], [-3.36, 0.8, -1.42 + e * 0.4], 0.008, 4);
  }

  // ---------------------------------------------------------------- the bar
  {
    const bx = 2.3, z0 = -2.35, z1 = 0.95, H = 1.06, mid = (z0 + z1) / 2, L = z1 - z0;
    for (let k = 0; k < 13; k++) { b.set(Surf.Paint, 0x3a1d16); b.box(bx - 0.2, 0.1, z0 + (k + 0.5) * (L / 13), 0.05, H - 0.14, L / 13 * 0.96, { shade: 0.85 + r() * 0.35 }); }
    b.set(Surf.Paint, 0x2b1510); b.box(bx - 0.21, 0, mid, 0.08, 0.13, L); b.box(bx - 0.22, H - 0.13, mid, 0.08, 0.08, L); b.box(bx, 0.1, z1 - 0.03, 0.45, H - 0.1, 0.05);
    b.set(Surf.Wood, 0x7a4a26); b.box(bx, H - 0.05, mid, 0.64, 0.055, L + 0.14, { round: true });
    b.set(Surf.Metal, 0xb98a3a); b.bar([bx - 0.38, 0.17, z0 + 0.05], [bx - 0.38, 0.17, z1 - 0.05], 0.018, 7); for (const z of [z0 + 0.3, mid, z1 - 0.3]) b.bar([bx - 0.38, 0.17, z], [bx - 0.22, 0.17, z], 0.013, 5);
    box(bx, mid, 0.34, L / 2 + 0.07, 1.1);
    // three hand pumps with china grips
    for (let k = 0; k < 3; k++) { const z = -1.15 + k * 0.17; b.set(Surf.Metal, 0xb98a3a); b.lathe(bx + 0.06, z, [[0.036, H], [0.03, H + 0.05], [0.016, H + 0.07], [0.014, H + 0.14]], 9); b.set(Surf.Lime, [0x18222c, 0x7a1f1a, 0x1d4a35][k]); b.lathe(bx + 0.06, z, [[0.013, H + 0.14], [0.026, H + 0.21], [0.022, H + 0.30], [0, H + 0.33]], 9); b.set(Surf.Metal, 0xb98a3a); b.bar([bx + 0.05, H + 0.09, z], [bx - 0.07, H + 0.10, z], 0.009, 5); b.bar([bx - 0.07, H + 0.10, z], [bx - 0.075, H + 0.05, z], 0.009, 5); }
    const pint = (x: number, y: number, z: number, left = 1) => { b.set(Surf.Paint, 0x1a0d08); b.lathe(x, z, [[0.029, y], [0.034, y + 0.06], [0.041, y + 0.125 * left]], 11); b.set(Surf.Lime, 0xf1dfba); b.lathe(x, z, [[0.0415, y + 0.125 * left], [0.042, y + 0.125 * left + 0.022], [0, y + 0.125 * left + 0.026]], 11); };
    pint(bx - 0.10, H, -0.99, 0.55); pint(bx - 0.17, H, 0.10, 0.8); pint(bx - 0.05, H, 0.24, 0.4); pint(bx - 0.18, H, -1.86, 0.65);
    // a cloth, a jug of water, a stack of plates and the snuff
    b.set(Surf.Lime, 0xc9d3d8); b.box(bx + 0.08, H, -0.4, 0.2, 0.016, 0.3, { turn: 0.3 }); b.set(Surf.Lime, 0x3f6f9c); b.lathe(bx + 0.1, 0.55, [[0.05, H], [0.075, H + 0.06], [0.05, H + 0.15], [0.058, H + 0.19]], 11); b.set(Surf.Lime, 0xf1ead8); for (let k = 0; k < 4; k++) b.lathe(bx + 0.08, -1.7, [[0.05, H + k * 0.013], [0.095, H + k * 0.013 + 0.015], [0, H + k * 0.013 + 0.016]], 14);
    // shelves behind, and what is on them
    const wx = X - 0.13;
    for (const y of [0.96, 1.36, 1.76]) { b.set(Surf.Wood, 0x5b3a20); b.box(wx, y, mid - 0.05, 0.25, 0.03, L + 0.3); }
    for (const z of [z0 - 0.15, mid - 0.05, z1 + 0.05]) { b.set(Surf.Wood, 0x50331d); b.box(wx, 0, z, 0.25, 2.15, 0.045); }
    b.box(wx - 0.02, 2.13, mid - 0.05, 0.3, 0.05, L + 0.36);
    const GLASS = [0x24452c, 0x5a2d10, 0x7a4413, 0x1b2a22, 0x9a6a24, 0xb9c4bd, 0x3c2216];
    [0.99, 1.39, 1.79].forEach((y, row) => { for (let z = z0 + 0.0; z < z1 - 0.05; z += rich ? 0.105 + r() * 0.05 : 0.2) {
      if (Math.abs(z - (mid - 0.05)) < 0.07 || r() < 0.08) continue;
      const x = wx - 0.03 + (r() - 0.5) * 0.06, k = r(), h = 0.8 + r() * 0.3;
      if (row === 0 && k < 0.45) { b.set(Surf.Lime, [0xb98a5a, 0x7a4a2a, 0xd8cbb0][Math.floor(r() * 3)]); b.lathe(x, z, [[0.045, y], [0.055, y + 0.10], [0.05, y + 0.17], [0.022, y + 0.21], [0.026, y + 0.24], [0, y + 0.24]], 9); }
      else { b.set(Surf.Paint, GLASS[Math.floor(r() * GLASS.length)]); b.lathe(x, z, [[0.034, y], [0.035, y + 0.15 * h], [0.014, y + 0.20 * h], [0.013, y + 0.265 * h], [0, y + 0.27 * h]], 8); if (k > 0.35) { b.set(Surf.Lime, [0xe9dcb8, 0xd9b65a, 0xc9583a][Math.floor(r() * 3)]); b.lathe(x, z, [[0.0362, y + 0.045], [0.0368, y + 0.105 * h]], 8); } }
    } });
    // two casks on the floor behind
    for (const z of [-1.75, -0.35]) { cask(b, X - 0.45, z, 0.86); }
  }

  // ---------------------------------------------------------------- the dresser and its delft
  {
    const x = 1.28, z = -Z + 0.24, w = 1.16;
    b.set(Surf.Paint, 0x2f6f86); b.box(x, 0, z, w, 0.84, 0.44); b.set(Surf.Paint, 0x275e72); for (const e of [-0.28, 0.28]) { b.box(x + e, 0.12, z + 0.225, 0.48, 0.48, 0.02); b.box(x + e, 0.66, z + 0.225, 0.48, 0.13, 0.02); }
    b.set(Surf.Metal, 0xb98a3a); for (const e of [-0.28, 0.28]) { b.box(x + e, 0.72, z + 0.245, 0.03, 0.03, 0.03); b.box(x + e * 0.3, 0.36, z + 0.245, 0.03, 0.03, 0.03); }
    b.set(Surf.Wood, 0x9b7a4d); b.box(x, 0.84, z, w + 0.06, 0.035, 0.48);
    b.set(Surf.Paint, 0x2f6f86); for (const e of [-1, 1]) b.box(x + e * (w / 2 - 0.02), 0.87, z - 0.10, 0.04, 1.14, 0.22); b.box(x, 0.87, z - 0.20, w, 1.14, 0.02, { shade: 0.75 }); b.box(x, 2.0, z - 0.09, w + 0.1, 0.06, 0.28);
    for (const y of [1.22, 1.60]) { b.set(Surf.Paint, 0x2f6f86); b.box(x, y, z - 0.10, w, 0.025, 0.2); b.box(x, y + 0.055, z - 0.01, w, 0.012, 0.012); }
    // plates stood on edge, willow blue, and jugs on hooks under the shelves
    for (const [y, R] of [[1.245, 0.135], [1.625, 0.125]]) for (let k = 0; k < 4; k++) plate(b, x - 0.42 + k * 0.28, y + R, z - 0.12, R, k + (y > 1.5 ? 1 : 0));
    for (let k = 0; k < 6; k++) { const u = x - 0.44 + k * 0.176, y = 1.10; b.set(Surf.Lime, k & 1 ? 0x3f6fa8 : 0xf1ead8); b.lathe(u, z - 0.04, [[0.026, y], [0.036, y + 0.03], [0.032, y + 0.075]], 9); b.set(Surf.Metal, 0x8a7a5a); b.bar([u, y + 0.07, z - 0.04], [u, y + 0.12, z - 0.04], 0.004, 3); }
    b.set(Surf.Lime, 0xe6d3a8); b.lathe(x - 0.34, z + 0.02, [[0.07, 0.875], [0.15, 0.96], [0.155, 0.975]], 14); b.set(Surf.Lime, 0x6c4a2a); b.lathe(x + 0.1, z, [[0.06, 0.875], [0.085, 0.93], [0.06, 1.0], [0.035, 1.02], [0.02, 1.04], [0, 1.045]], 11);
    b.set(Surf.Lime, 0xb9793a); b.lathe(x + 0.42, z + 0.04, [[0.10, 0.875], [0.115, 0.92], [0.07, 0.965], [0, 0.975]], 12); // soda bread, cut with its cross
    b.set(Surf.Paint, 0x7a4a22); b.box(x + 0.42, 0.966, z + 0.04, 0.15, 0.012, 0.014); b.box(x + 0.42, 0.966, z + 0.04, 0.014, 0.012, 0.15);
    box(x, z, w / 2 + 0.03, 0.26, 1.6);
  }

  // ---------------------------------------------------------------- the settle, stools and the table
  const settleX = -0.5;
  {
    const z = -Z + 0.3, w = 1.7; b.set(Surf.Wood, 0x6e4a2a); b.box(settleX, 0.40, z, w, 0.05, 0.46, { jit: 0.008 }); for (let k = 0; k < 9; k++) b.box(settleX - w / 2 + (k + 0.5) * (w / 9), 0.02, z + 0.19, w / 9 * 0.96, 0.38, 0.03, { shade: 0.82 + r() * 0.3 });
    for (let k = 0; k < 9; k++) b.box(settleX - w / 2 + (k + 0.5) * (w / 9), 0.45, z - 0.21, w / 9 * 0.96, 0.66, 0.03, { shade: 0.82 + r() * 0.3 }); b.box(settleX, 1.10, z - 0.21, w + 0.06, 0.05, 0.06);
    for (const e of [-1, 1]) { b.box(settleX + e * (w / 2), 0, z, 0.05, 0.70, 0.48); b.box(settleX + e * (w / 2), 0.68, z + 0.02, 0.09, 0.04, 0.50); }
    b.set(Surf.Lime, 0x9c3f33); b.box(settleX - 0.42, 0.45, z + 0.01, 0.52, 0.055, 0.40, { round: true, jit: 0.03 }); b.set(Surf.Lime, 0x3f6f5a); b.box(settleX + 0.62, 0.47, z - 0.12, 0.36, 0.34, 0.11, { round: true, tilt: -0.25, jit: 0.04 });
    box(settleX, z, w / 2 + 0.04, 0.27, 0.42);
  }
  const stool = (x: number, z: number, H: number, R = 0.17) => { b.set(Surf.Wood, 0x8a6238); b.lathe(x, z, [[R * 0.92, H - 0.05], [R, H - 0.035], [R * 0.98, H - 0.008], [0, H]], 14); const n = H > 0.6 ? 4 : 3; for (let k = 0; k < n; k++) { const t = (k / n) * 6.283 + 0.5; b.bar([x + Math.cos(t) * R * 0.55, H - 0.04, z + Math.sin(t) * R * 0.55], [x + Math.cos(t) * R * 1.12, 0, z + Math.sin(t) * R * 1.12], 0.018, 5); } if (H > 0.6) ring(b, x, 0.26, z, R * 0.92, 0.011); post(x, z, R, H - 0.15); };
  stool(1.42, -1.98, 0.74); stool(1.55, -0.95, 0.74); stool(1.45, 0.02, 0.74); // pushed back, as they were left
  stool(-2.95, -1.85, 0.44, 0.18);
  { cask(b, -1.85, -2.05, 0.74); post(-1.85, -2.05, 0.3, 0.8); const T = 0.745; b.set(Surf.Paint, 0x1a0d08); b.lathe(-1.92, -1.98, [[0.029, T], [0.041, T + 0.09]], 11); b.set(Surf.Lime, 0xf1dfba); b.lathe(-1.92, -1.98, [[0.0415, T + 0.09], [0.042, T + 0.11], [0, T + 0.114]], 11); b.set(Surf.Lime, 0xf0ead8); b.box(-1.76, T, -2.12, 0.09, 0.006, 0.06, { turn: 0.4 }); b.box(-1.74, T + 0.006, -2.09, 0.09, 0.006, 0.06, { turn: 1.1 }); }
  // a rag rug by the fire, wound round and round out of old jumpers
  { const C = [0x8c3a2a, 0xd9c79a, 0x3f5f78, 0x8c3a2a, 0x6a6a3a, 0xd9a85a, 0x54344a]; for (let k = 0; k < 7; k++) { b.set(Surf.Lime, C[k]); const a = 0.60 - k * 0.086; b.lathe(-2.5, -0.35, [[a, 0.004], [a - 0.015, 0.022 + k * 0.0006], [a - 0.071, 0.022 + k * 0.0006], [a - 0.086, 0.012]], 30); } }
  // coats by the door, a bodhrán on the wall, and the fiddle left down on the settle with its bow
  { b.set(Surf.Wood, 0x4a3422); b.box(2.45, 1.62, Z - 0.03, 1.0, 0.09, 0.03); [0x2f3f4f, 0xc9a23a, 0x4a4030].forEach((c, k) => { const x = 2.08 + k * 0.4; b.set(Surf.Metal, 0x2b2a29); b.bar([x, 1.66, Z - 0.05], [x, 1.68, Z - 0.13], 0.008, 4); hungCoat(b, x, Z - 0.02, c, k); }); }
  { const x = -2.55, y = 1.55, z = Z - 0.06, n = 22, P = (k: number, R0: number, d: number): number[] => [x + Math.cos((k / n) * 6.283) * R0, y + Math.sin((k / n) * 6.283) * R0, z + d]; for (let k = 0; k < n; k++) { b.set(Surf.Lime, 0xe3cf9f); b.tri([x, y, z - 0.03], P(k + 1, 0.2, -0.03), P(k, 0.2, -0.03)); b.set(Surf.Wood, 0x6a3a1c); b.quad(P(k, 0.2, -0.035), P(k + 1, 0.2, -0.035), P(k + 1, 0.215, 0.05), P(k, 0.215, 0.05)); b.bar(P(k, 0.207, -0.03), P(k + 1, 0.207, -0.03), 0.009, 4); } b.set(Surf.Paint, 0x4a3a22); b.bar([x - 0.12, y - 0.05, z - 0.034], [x + 0.12, y + 0.05, z - 0.034], 0.004, 3); }
  {
    // lying on its back: along (u) and across (v) the settle
    const ox = 0.04, oy = 0.455, oz = -Z + 0.33, a = 0.35, P = (u: number, v: number, y: number): number[] => [ox + u * Math.cos(a) - v * Math.sin(a), oy + y, oz + u * Math.sin(a) + v * Math.cos(a)];
    const half = (t: number) => 0.083 + 0.022 * Math.cos(t * 6.283) + 0.012 * t - 0.026 * Math.exp(-(((t - 0.48) / 0.10) ** 2)), end = (t: number) => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 7))), n = 20;
    for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, u0 = -0.18 + t0 * 0.36, u1 = -0.18 + t1 * 0.36, w0 = half(1 - t0) * end(t0), w1 = half(1 - t1) * end(t1); b.set(Surf.Wood, 0xa8501c); b.quad(P(u0, -w0, 0.05), P(u0, w0, 0.05), P(u1, w1, 0.05), P(u1, -w1, 0.05), 1.05); b.set(Surf.Wood, 0x7a3512); for (const q of [-1, 1]) b.quad(P(u0, q * w0, 0), P(u1, q * w1, 0), P(u1, q * w1, 0.05), P(u0, q * w0, 0.05)); }
    b.set(Surf.Paint, 0x15100d); b.bar(P(-0.10, 0, 0.062), P(0.36, 0, 0.068), 0.011, 5); b.bar(P(-0.16, 0, 0.058), P(-0.08, 0, 0.066), 0.014, 4); b.set(Surf.Wood, 0x7a3512); b.bar(P(0.36, 0, 0.06), P(0.42, 0, 0.045), 0.014, 5); for (const q of [-1, 1]) for (const u of [0.375, 0.40]) b.bar(P(u, 0, 0.055), P(u, q * 0.03, 0.055), 0.004, 3); b.set(Surf.Lime, 0xe9d9b0); b.box(P(-0.03, 0, 0)[0], oy + 0.05, P(-0.03, 0, 0)[2], 0.006, 0.028, 0.05, { turn: -a });
    b.set(Surf.Wood, 0x5a2a12); b.bar(P(-0.34, 0.135, 0.012), P(0.36, 0.15, 0.012), 0.0045, 4); b.set(Surf.Lime, 0xf0ead8); b.bar(P(-0.33, 0.122, 0.010), P(0.35, 0.140, 0.010), 0.003, 3);
  }
  // the window sill: a red geranium, and a candle for anyone still at sea
  { b.set(Surf.Lime, 0xb5603a); b.lathe(WIN + 0.25, -Z - 0.18, [[0.055, 0.99], [0.075, 1.11], [0.08, 1.12]], 11); for (let k = 0; k < (rich ? 22 : 9); k++) { const t = r() * 6.283, q = r() * 0.13, y = 1.14 + r() * 0.17; b.set(Surf.Lime, k % 4 ? 0x3f6a2c : 0xd8352a); b.rock(WIN + 0.25 + Math.cos(t) * q, y + (k % 4 ? 0 : 0.06), -Z - 0.18 + Math.sin(t) * q, 0.07, 0.035, 0.07); } }

  // ---------------------------------------------------------------- lamps
  const lamps = [new THREE.Vector3(2.05, 1.84, -0.7), new THREE.Vector3(-0.7, 1.9, 0.75)], sill = new THREE.Vector3(WIN - 0.22, 1.16, -Z - 0.12);
  lamps.forEach((l, k) => {
    S.set(Surf.Metal, 0x8a6a34); S.bar([l.x, 2.68, l.z], [l.x, l.y + 0.22, l.z], 0.006, 4); for (const e of [-1, 1]) S.bar([l.x, l.y + 0.2, l.z], [l.x + e * 0.1, l.y - 0.08, l.z], 0.005, 4);
    S.lathe(l.x, l.z, [[0, l.y - 0.17], [0.075, l.y - 0.15], [0.08, l.y - 0.10], [0.03, l.y - 0.07]], 12);
    S.glow = 1 + k; S.set(Surf.Glow, 0x5a3a18); S.lathe(l.x, l.z, [[0.03, l.y - 0.07], [0.045, l.y - 0.02], [0.028, l.y + 0.07], [0.024, l.y + 0.12]], 10); S.glow = 0;
    S.set(Surf.Lime, 0x2c5a40); S.lathe(l.x, l.z, [[0.2, l.y + 0.075], [0.05, l.y + 0.155], [0.028, l.y + 0.16]], 16);
  });
  S.set(Surf.Metal, 0xb98a3a); S.lathe(sill.x, sill.z, [[0.05, 0.99], [0.045, 1.0], [0.012, 1.01], [0.014, 1.03]], 9); S.set(Surf.Lime, 0xf2e8cf); S.lathe(sill.x, sill.z, [[0.013, 1.01], [0.012, 1.11], [0, 1.115]], 7);

  const room3 = shell.mesh(mat, false); room3.receiveShadow = cast;
  object.add(room3);
  const photo = new THREE.Group();

  // ---------------------------------------------------------------- pictures: the map, the five, and a welcome
  {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 768; // portraits, the sign and the photograph; the map has a sheet of its own
    const g = c.getContext('2d')!, pos: number[] = [], uv: number[] = [], nor: number[] = [];
    KEEPERS.forEach((k, i) => portrait(g, i * 204, 0, 200, 260, k, r));
    granny(g, 648, 400, 200, 256, r);
    g.fillStyle = '#173f2c'; g.fillRect(648, 268, 376, 120); g.strokeStyle = '#d9b65a'; g.lineWidth = 5; g.strokeRect(658, 278, 356, 100); g.fillStyle = '#f0d9a0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 38px Georgia, serif'; g.fillText('CÉAD MÍLE FÁILTE', 836, 330, 330);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const hang = (mid: number[], w: number, h: number, u: number[], way: 'n' | 's' | 'e', lean = 0.02) => {
      const R = way === 'n' ? [1, 0, 0] : way === 's' ? [-1, 0, 0] : [0, 0, 1], N = way === 'n' ? [0, 0, 1] : way === 's' ? [0, 0, -1] : [-1, 0, 0];
      const P = (a: number, q: number) => [0, 1, 2].map((i) => mid[i] + R[i] * a * w / 2 + (i === 1 ? q * h / 2 : 0) + N[i] * (0.022 + (q > 0 ? lean : 0)));
      const A = P(-1, -1), B = P(1, -1), C = P(1, 1), D = P(-1, 1), [u0, v0, uw, vh] = u, U0 = u0 / 1024, U1 = (u0 + uw) / 1024, V1 = 1 - v0 / 768, V0 = 1 - (v0 + vh) / 768;
      for (const q of [A, B, C, A, C, D]) pos.push(...q); for (let i = 0; i < 6; i++) nor.push(...N); uv.push(U0, V0, U1, V0, U1, V1, U0, V0, U1, V1, U0, V1);
      return { A, B, C, D };
    };
    const frames = new Builder(r); frames.at(0, 0, 0);
    const frame = (q: { A: number[]; B: number[]; C: number[]; D: number[] }, hex: number, t: number) => { frames.set(Surf.Wood, hex); frames.bar(q.A, q.B, t, 5); frames.bar(q.B, q.C, t, 5); frames.bar(q.C, q.D, t, 5); frames.bar(q.D, q.A, t, 5); };
    for (let i = 0; i < 5; i++) frame(hang([FIRST + i * 0.42, 1.66 + (i & 1 ? 0.03 : 0), -Z], 0.34, 0.442, [i * 204, 0, 200, 260], 'n'), [0x6a4a1e, 0x3a2a1c, 0x7a5a28, 0x2f221a, 0x6a4a1e][i], 0.02);
    frame(hang([X, 2.42, -0.75], 1.3, 0.415, [648, 268, 376, 120], 'e', 0.05), 0x6a4a1e, 0.016);
    const n1 = pos.length / 3; frame(hang([-1.15, 1.58, Z], 1.22, 0.953, [0, 0, 1024, 768], 's'), 0x3a2a1c, 0.022);
    const picture = (from: number, to: number, m: THREE.Material) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(from * 3, to * 3), 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor.slice(from * 3, to * 3), 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv.slice(from * 2, to * 2), 2)); trash.push(q); const k = new THREE.Mesh(q, m); k.receiveShadow = cast; return k; };
    const m = new THREE.MeshLambertMaterial({ map: tx }), n0 = pos.length / 3; trash.push(tx, m);
    const sheet = new THREE.CanvasTexture(chart(world, rich ? 1536 : 1024, r)); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8;
    const paper = new THREE.MeshLambertMaterial({ map: sheet }); trash.push(sheet, paper);
    object.add(picture(0, n1, m), picture(n1, n0, paper), frames.mesh(mat, false));
    // a sixth nail, with nothing on it yet
    b.set(Surf.Metal, 0x6a6258); b.bar([NAIL, 1.80, -Z], [NAIL, 1.806, -Z + 0.035], 0.0045, 5); b.box(NAIL, 1.80, -Z + 0.034, 0.013, 0.013, 0.004);
    const own = new Builder(r); own.at(0, 0, 0); own.set(Surf.Metal, 0xb9a26a);
    const q = hang([NAIL, 1.63, -Z], 0.185, 0.237, [648, 400, 200, 256], 'n', 0.012); own.bar(q.A, q.B, 0.011, 5); own.bar(q.B, q.C, 0.011, 5); own.bar(q.C, q.D, 0.011, 5); own.bar(q.D, q.A, 0.011, 5);
    own.set(Surf.Wood, 0x3a2a1c); for (const c1 of [q.C, q.D]) own.bar(c1, [NAIL, 1.803, -Z + 0.03], 0.002, 3);
    photo.add(picture(n0, pos.length / 3, m), own.mesh(mat, false)); photo.visible = false; object.add(photo);
  }

  // ---------------------------------------------------------------- the clock on the wall, keeping the island's time
  const CK = new THREE.Vector3(-X, 1.72, 2.12), hands: THREE.Mesh[] = [];
  {
    b.set(Surf.Wood, 0x5a3418); const { x, y, z } = CK;
    b.box(x + 0.055, y - 0.62, z, 0.11, 0.56, 0.23); b.box(x + 0.055, y - 0.70, z, 0.09, 0.09, 0.15, { taper: 1.4 });
    for (let k = 0; k < 20; k++) { const p = (t: number, R0: number, d: number) => [x + d, y + Math.sin((t / 20) * 6.283) * R0, z + Math.cos((t / 20) * 6.283) * R0]; b.set(Surf.Wood, 0x5a3418); b.quad(p(k, 0.19, 0), p(k + 1, 0.19, 0), p(k + 1, 0.19, 0.11), p(k, 0.19, 0.11)); b.quad(p(k, 0.19, 0.11), p(k + 1, 0.19, 0.11), p(k + 1, 0.15, 0.12), p(k, 0.15, 0.12)); }
    b.set(Surf.Lime, 0xf1e6c8); disc(b, [x + 0.112, y, z], 0.152);
    b.set(Surf.Paint, 0x1a1410); for (let k = 0; k < 12; k++) { const t = (k / 12) * 6.283, a = k % 3 ? 0.125 : 0.112; b.bar([x + 0.114, y + Math.cos(t) * 0.142, z - Math.sin(t) * 0.142], [x + 0.114, y + Math.cos(t) * a, z - Math.sin(t) * a], k % 3 ? 0.003 : 0.005, 3); }
    b.set(Surf.Paint, 0x120d09); b.quad([x + 0.1115, y - 0.58, z + 0.085], [x + 0.1115, y - 0.58, z - 0.085], [x + 0.1115, y - 0.2, z - 0.085], [x + 0.1115, y - 0.2, z + 0.085]);
    const part = (f: (q: Builder) => void, px: number, py: number) => { const q = new Builder(r); q.at(0, 0, 0); f(q); const k = q.mesh(mat, false); k.position.set(px, py, z); object.add(k); hands.push(k); };
    part((q) => { q.set(Surf.Metal, 0xc9a04a); q.bar([0, 0, 0], [0, -0.40, 0], 0.004, 4); disc(q, [0.006, -0.42, 0], 0.045); }, x + 0.116, y - 0.06);
    part((q) => { q.set(Surf.Paint, 0x15100d); q.bar([0, -0.02, 0], [0, 0.082, 0], 0.005, 4); }, x + 0.118, y);
    part((q) => { q.set(Surf.Paint, 0x15100d); q.bar([0, -0.025, 0], [0, 0.125, 0], 0.0035, 4); }, x + 0.121, y);
  }
  object.add(b.mesh(mat, cast));

  // ---------------------------------------------------------------- the view out, and the flames
  {
    const g = new THREE.PlaneGeometry(1.0, 0.98), m = new THREE.ShaderMaterial({
      uniforms: { ...shared },
      vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying vec3 vP;
        void main() {
          vec3 d = normalize(vP - cameraPosition); d.z = min(d.z, -0.05); d = normalize(d);
          vec3 c = skAir(vec3(d.x, max(d.y, 0.0), d.z));
          float n = texture2D(tNoise, d.xz / max(d.y + 0.18, 0.05) * 0.10 + aCloudOff).r, cl = smoothstep(0.62 - aCover * 0.3, 0.80 - aCover * 0.2, n) * smoothstep(0.0, 0.12, d.y);
          c = mix(c, mix(aCloudShade, aCloudLit, 0.6), cl * 0.8);
          float hill = 0.035 + 0.05 * texture2D(tNoise, vec2(d.x / -d.z * 0.05 + 0.2, 0.3)).r + 0.05 * smoothstep(0.2, 1.3, d.x / -d.z);
          vec3 sea = mix(aHorizon, aMid, 0.6) * 0.62, land = mix(vec3(0.10, 0.17, 0.05), vec3(0.16, 0.10, 0.17), smoothstep(0.45, 0.6, texture2D(tNoise, d.xy * 0.9).r)) * (0.10 + 1.1 * (1.0 - aNight)) * (1.0 - 0.5 * aStorm);
          float y = d.y + 0.045;
          c = mix(c, sea, smoothstep(0.004, -0.004, y - 0.03));
          c = mix(c, mix(land, c, 0.25), smoothstep(0.004, -0.004, y - hill) * smoothstep(-0.2, 0.1, d.x / -d.z));
          vec2 q = vP.xy * 9.0; float drop = smoothstep(0.72, 0.80, texture2D(tNoise, vec2(q.x * 0.35, q.y * 0.10 + aTime * 0.02)).a) * aStorm;
          gl_FragColor = vec4(c * (0.82 + 0.35 * drop), 1.0);
        }`,
    }), mesh = new THREE.Mesh(g, m);
    mesh.position.set(WIN, 1.45, -Z - 0.57); object.add(mesh); trash.push(g, m);
  }
  const flick = { value: 1 }, fire = new THREE.Vector3(FX - 0.1, 0.42, 0);
  {
    // each flame is a sheet that turns to face you: foot, then how tall
    const F: number[][] = [[FX - 0.14, 0.16, -0.06, 0.62], [FX - 0.1, 0.15, 0.13, 0.46], [FX - 0.2, 0.15, -0.22, 0.42], [FX - 0.02, 0.14, 0.02, 0.34], [sill.x, sill.y - 0.045, sill.z, 0.075], [-3.42, 1.832, 0.98, 0.075]];
    const pos: number[] = [], at: number[] = [], ix: number[] = [];
    F.forEach((f, k) => { for (const [a, q] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(a, q, 0); at.push(...f); } const o = k * 4; ix.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aFoot', new THREE.Float32BufferAttribute(at, 4)); g.setIndex(ix);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, uFlick: flick }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 aFoot; varying vec2 vQ; varying float vS, vB; void main() { vec3 f = (modelMatrix * vec4(aFoot.xyz, 1.0)).xyz; vec3 r = normalize(vec3(cameraPosition.z - f.z, 0.0, f.x - cameraPosition.x)); vQ = position.xy; vS = aFoot.x * 3.7 + aFoot.z * 5.1; vB = step(0.2, aFoot.w); f += r * position.x * aFoot.w * mix(0.22, 0.40, vB) + vec3(0.0, position.y * aFoot.w, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(f, 1.0); }',
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; uniform float uFlick; varying vec2 vQ; varying float vS, vB;
        void main() {
          vec2 q = vec2(vQ.x * 0.13 + vS, vQ.y * 0.15 - aTime * mix(0.06, 0.30, vB));
          float n = texture2D(tNoise, q).r * 0.6 + texture2D(tNoise, q * 2.3 + 0.3).g * 0.4, x = vQ.x + (n - 0.5) * mix(0.25, 1.2, vB) * vQ.y;
          float w = mix(0.62, 0.05, pow(max(vQ.y, 0.0), 0.8)) * smoothstep(0.0, 0.14, vQ.y + 0.05) * mix(1.0, 0.6 + 0.8 * n, vB);
          float f = smoothstep(w, w * 0.3, abs(x)) * smoothstep(1.0, 0.7, vQ.y), core = smoothstep(w * 0.55, 0.0, abs(x)) * smoothstep(0.75, 0.05, vQ.y);
          vec3 c = mix(mix(vec3(1.0, 0.15, 0.02) * 1.3, vec3(1.0, 0.42, 0.08) * 3.0, f), vec3(1.0, 0.78, 0.40) * 5.0, core);
          gl_FragColor = vec4(c * f * mix(1.0, uFlick, vB), 1.0);
        }`,
    }), mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 28; object.add(mesh); trash.push(g, m);
  }

  // ---------------------------------------------------------------- Christmas
  const yule = new THREE.Group();
  {
    const e = new Builder(ctx.rng('world/yule'), quality === 'low'), q = ctx.rng('world/yule/leaves'), sag = (x: number, z0: number, z1: number, y: number, dip: number) => Array.from({ length: 9 }, (_, k): [number, number, number] => { const t = k / 8; return [x, y - dip * 4 * t * (1 - t), z0 + (z1 - z0) * t]; });
    e.at(0, 0, 0);
    garland(e, q, sag(-3.24, 1.42, 0, 1.52, 0.10), [1, 0, 0], 0.115); garland(e, q, sag(-3.24, 0, -1.42, 1.52, 0.10), [1, 0, 0], 0.115);
    wreath(e, q, [-3.42, 2.18, 0], [1, 0, 0], 0.24);
    for (const x of [-0.7, 2.05]) for (const s of [-1, 1]) garland(e, q, sag(x + 0.10 * (x < 0 ? 1 : -1), s * 2.15, s * 0.1, 2.68, 0.16), [x < 0 ? 1 : -1, 0, 0], 0.13);
    ([[-0.7, 2.24, -1.7, 0xc9352b], [-0.7, 2.18, -0.85, 0xe0a030], [-0.7, 2.24, 1.75, 0x2f8a55], [2.05, 2.24, -1.9, 0x2f8a55]] as const).forEach(([x, y, z, c]) => lantern(e, x, 2.66, y, z, c, 0));
    yule.add(e.mesh(mat, false)); yule.visible = false; object.add(yule);
  }

  const spot = (x: number, y: number, z: number, yaw: number): Spot => ({ position: new THREE.Vector3(x, y, z).add(AT), yaw });
  room.centre.copy(AT); room.half.set(X, EAVE, Z);
  room.fire.copy(fire).add(AT); lamps.forEach((l, i) => room.lamps[i].copy(l).add(AT));
  room.window.set(WIN, 1.45, -Z - 0.1).add(AT);
  const hid: [THREE.Object3D, boolean][] = [];
  let inside = false;
  if (world.object) {
    world.object.add(object);
    const xyz = (v: THREE.Vector3) => ({ x: v.x + AT.x, y: v.y + AT.y, z: v.z + AT.z });
    world.object.userData.pubRoom = { fire: xyz(fire), clock: xyz(CK) };
  }
  /** Lights stay as they are: taking one away would have every material built again */
  const lightish = (o: THREE.Object3D) => (o as THREE.Light).isLight || o === object || /target/i.test(o.name) || (o.type === 'Object3D' && !o.children.length);

  return {
    object, position: AT.clone(), yaw: 0, half: [X - 0.05, Z - 0.05], colliders,
    things: {
      door: spot(1.12, 0, Z - 0.75, 0), map: spot(-1.15, 0, Z - 0.8, 0), dresser: spot(1.28, 0, -Z + 1.05, Math.PI),
      bar: spot(1.55, 0, -0.45, Math.PI / 2), fire: spot(-2.6, 0, 0.55, -Math.PI / 2 - 0.35),
    },
    portraits: KEEPERS.map((_, i) => spot(FIRST + i * 0.42, 0, -Z + 1.0, Math.PI)),
    seats: [spot(settleX - 0.42, 0.50, -Z + 0.36, 0), spot(-2.95, 0.44, -1.85, -0.42), spot(1.55, 0.74, -0.95, Math.PI / 2)],
    band: spot(-0.6, 0, 1.1, 1.45), mat: spot(-2.5, 0.022, -0.35, Math.PI / 2),
    nail: spot(NAIL, 0, -Z + 1.0, Math.PI),
    photograph(on) { photo.visible = on; },
    view(out) { out.set(3.45, 2.3, 2.45).add(AT); },
    inside(on) {
      if (on === inside) return;
      inside = on; object.visible = on; room.on = on;
      if (on) for (const o of world.object?.children ?? []) { if (!lightish(o)) { hid.push([o, o.visible]); o.visible = false; } }
      else { for (const [o, v] of hid) o.visible = v; hid.length = 0; }
    },
    update(_dt, state) {
      if (!inside) return;
      yule.visible = !!state.christmas;
      for (const [o] of hid) o.visible = false;
      const t = state.time, f = 0.86 + 0.09 * Math.sin(t * 9.1) * Math.sin(t * 5.3) + 0.06 * Math.sin(t * 13.7 + 1) * Math.sin(t * 3.1);
      room.flicker = flick.value = f;
      hands[0].rotation.x = 0.13 * Math.sin((t / 0.94) * Math.PI);
      hands[1].rotation.x = -state.dayTime * 4 * Math.PI; hands[2].rotation.x = -state.dayTime * 48 * Math.PI;
      glow.value[0] = 0.55 * f; glow.value[1] = 1.15 + 0.03 * Math.sin(t * 6.1); glow.value[2] = 1.15 + 0.03 * Math.sin(t * 5.3 + 2);
    },
    dispose() { room.on = false; object.removeFromParent(); object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); for (const q of trash) q.dispose(); },
  };
}

// ------------------------------------------------------------------ small shapes

function ring(b: Builder, x: number, y: number, z: number, R: number, t: number) {
  const n = 14, p = (k: number) => { const a = (k / n) * 6.2832; return [x + Math.cos(a) * R, y, z + Math.sin(a) * R]; };
  for (let k = 0; k < n; k++) b.bar(p(k), p(k + 1), t, 4);
}
/** A flat round face looking along +x */
function disc(b: Builder, c: number[], R: number) {
  for (let k = 0; k < 16; k++) { const p = (q: number) => { const a = (q / 16) * 6.2832; return [c[0], c[1] + Math.sin(a) * R, c[2] + Math.cos(a) * R]; }; b.tri(c, p(k + 1), p(k)); }
}
/** Delft stood on its rim against the back of the dresser, looking along +z */
function plate(b: Builder, x: number, y: number, z: number, R: number, kind: number) {
  const n = 18, P = (rad: number, k: number, d: number) => { const a = (k / n) * 6.2832; return [x + Math.cos(a) * rad, y + Math.sin(a) * rad, z + d - Math.sin(a) * rad * 0.12]; };
  const W = 0xf1efe6, B = [0x2f56a0, 0x3f6fb8, 0x274a86][kind % 3], rings: [number, number, number, number, number][] = [[R, R * 0.94, 0.03, 0.026, B], [R * 0.94, R * 0.80, 0.026, 0.016, W], [R * 0.80, R * 0.66, 0.016, 0.004, 0x8fabd4], [R * 0.66, R * 0.62, 0.004, 0.004, B], [R * 0.62, R * 0.30, 0.004, 0.004, W], [R * 0.30, 0, 0.005, 0.005, 0x6f93c8]];
  for (const [a, c, d, e, hex] of rings) for (let k = 0; k < n; k++) { b.set(Surf.Lime, hex === W && a < R * 0.7 && (k + kind) % 6 < 2 ? 0x7f9fce : hex); if (c > 0) b.quad(P(a, k, d), P(a, k + 1, d), P(c, k + 1, e), P(c, k, e)); else b.tri(P(a, k, d), P(a, k + 1, d), P(0, 0, e)); }
}
/** A coat on a peg against the south wall: gathered at the collar, falling in folds, a sleeve down each side */
function hungCoat(b: Builder, x: number, wall: number, hex: number, k: number) {
  const n = 40, m = 22, long = 0.86 + (k % 2) * 0.12;
  // down from the peg: how far, how wide, how deep, how strongly folded
  const rows: number[][] = [[0, 0.035, 0.05, 0], [0.05, 0.075, 0.085, 0.1], [0.12, 0.15, 0.105, 0.16], [0.26, 0.165, 0.12, 0.3], [0.55, 0.175, 0.13, 0.42], [long, 0.2, 0.145, 0.5]];
  const P = (y: number, q: number): number[] => {
    const u = (y / m) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(u)), t = u - i, e = t * t * (3 - 2 * t);
    const [down, w, d, fold] = rows[i].map((v, c) => v + (rows[i + 1][c] - v) * (c ? e : t));
    const a = (q / n) * Math.PI, f = 1 - fold * (0.5 + 0.5 * Math.sin(a * 9 + k * 2.1 + down * 1.3 + 0.5 * Math.sin(down * 6 + a * 2))) * 0.55;
    return [x + Math.cos(a) * w, 1.66 - down + Math.sin(a * 5 + k) * 0.02 * (down / long), wall - Math.sin(a) * d * f];
  };
  // cloth, so every fold turns smoothly
  const N = (y: number, q: number): number[] => {
    const a = P(Math.max(0, y - 1), q), c = P(Math.min(m, y + 1), q), d = P(y, Math.max(0, q - 1)), e = P(y, Math.min(n, q + 1));
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [e[0] - d[0], e[1] - d[1], e[2] - d[2]], o = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = 1 / (Math.hypot(o[0], o[1], o[2]) || 1);
    return o.map((g) => g * l);
  };
  b.set(Surf.Lime, hex);
  for (let y = 0; y < m; y++) for (let q = 0; q < n; q++) {
    const A = P(y + 1, q), B = P(y + 1, q + 1), C = P(y, q + 1), D = P(y, q), nA = N(y + 1, q), nB = N(y + 1, q + 1), nC = N(y, q + 1), nD = N(y, q);
    b.tri(A, B, C, 1, nA, nB, nC); b.tri(A, C, D, 1, nA, nC, nD);
  }
  for (const e of [-1, 1]) b.limb([[0.10, 1.57, 0.07], [0.145, 1.47, 0.08], [0.18, 1.34, 0.088], [0.19, 1.22, 0.092], [0.193, 1.10, 0.097], [0.192, 0.99, 0.1]].map(([a, y, z]) => [x + e * a, y, wall - z]), (t) => (0.05 - 0.008 * t) * Math.sqrt(Math.min(1, 0.04 + t * 5)), 14);
  // the collar, turned down round the neck, and the loop it hangs by
  const ring = (r: number, y: number, d: number) => Array.from({ length: 13 }, (_, i) => { const a = -0.25 + (i / 12) * (Math.PI + 0.5); return [x + Math.cos(a) * r, y - Math.sin(a) * d, wall - 0.012 - Math.sin(a) * r * 1.05]; });
  b.limb(ring(0.056, 1.635, 0.012), () => 0.02, 10); b.limb(ring(0.074, 1.612, 0.02), () => 0.019, 10);
}
function cask(b: Builder, x: number, z: number, H: number) {
  const R = H * 0.33;
  b.set(Surf.Wood, 0x7c5a36); b.lathe(x, z, [[R * 0.86, 0], [R, H * 0.3], [R * 1.02, H * 0.5], [R, H * 0.7], [R * 0.86, H]], 16); b.set(Surf.Wood, 0x8d6a42); b.lathe(x, z, [[R * 0.86, H - 0.004], [0, H]], 16);
  b.set(Surf.Metal, 0x3a3634); for (const u of [0.10, 0.30, 0.70, 0.90]) { const q = R * (0.875 + 0.145 * Math.sin(u * Math.PI)); b.lathe(x, z, [[q + 0.004, u * H - 0.018], [q + 0.008, u * H + 0.018]], 16); }
}

// ------------------------------------------------------------------ paint

type G = CanvasRenderingContext2D;
/** Oils on board, by somebody on the island with more feeling than training */
function portrait(g: G, x: number, y: number, w: number, h: number, k: (typeof KEEPERS)[number], r: () => number) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  const bg = g.createRadialGradient(w * 0.38, h * 0.36, 10, w * 0.5, h * 0.5, h * 0.75); bg.addColorStop(0, '#7a6238'); bg.addColorStop(0.55, '#4a3a22'); bg.addColorStop(1, '#1c150e'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const cx = w * 0.5, cy = h * 0.42, R = w * 0.185;
  const oval = (a: number, b: number, rx: number, ry: number, c: string, t = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(a, b, rx, ry, t, 0, 7); g.fill(); };
  // hair behind, neck, shoulders
  if (k.long) { oval(cx, cy + R * 0.5, R * 1.36, R * 2.0, k.hair); }
  if (k.bun) oval(cx, cy - R * 1.52, R * 0.5, R * 0.42, k.hair);
  g.fillStyle = k.skin; g.fillRect(cx - R * 0.44, cy + R * 0.8, R * 0.88, R * 1.0); g.fillStyle = 'rgba(60,25,10,.35)'; g.fillRect(cx - R * 0.44, cy + R * 1.0, R * 0.88, R * 0.5);
  g.fillStyle = k.coat; g.beginPath(); g.moveTo(-4, h + 4); g.bezierCurveTo(w * 0.04, h * 0.74, w * 0.24, h * 0.70, cx - R * 0.6, cy + R * 1.62); g.quadraticCurveTo(cx, cy + R * 2.1, cx + R * 0.6, cy + R * 1.62); g.bezierCurveTo(w * 0.76, h * 0.70, w * 0.96, h * 0.74, w + 4, h + 4); g.fill();
  if (k.knit) { g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 3; for (let i = 0; i < 12; i++) { g.beginPath(); for (let j = 0; j < 9; j++) g.lineTo(w * 0.08 + i * w * 0.077 + (j & 1 ? 4 : -4), h * 0.72 + j * 11); g.stroke(); } g.strokeStyle = k.coat; g.lineWidth = 11; g.beginPath(); g.arc(cx, cy + R * 1.25, R * 0.72, 0.3, 2.84); g.stroke(); }
  else { g.fillStyle = '#e6dcc3'; g.beginPath(); g.moveTo(cx - R * 0.6, cy + R * 1.6); g.lineTo(cx, cy + R * 2.9); g.lineTo(cx + R * 0.6, cy + R * 1.6); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - R * 0.6, cy + R * 1.6); g.lineTo(cx, cy + R * 2.9); g.lineTo(cx + R * 0.6, cy + R * 1.6); g.stroke(); }
  // the face, lit from the left
  for (const s of [-1, 1]) oval(cx + s * R * 0.98, cy + R * 0.12, R * 0.16, R * 0.27, k.skin);
  oval(cx, cy, R, R * 1.28, k.skin);
  g.save(); g.beginPath(); g.ellipse(cx, cy, R, R * 1.28, 0, 0, 7); g.clip();
  const sh = g.createLinearGradient(cx - R, 0, cx + R, 0); sh.addColorStop(0, 'rgba(255,225,170,.35)'); sh.addColorStop(0.5, 'rgba(120,50,20,0)'); sh.addColorStop(1, 'rgba(50,20,10,.55)'); g.fillStyle = sh; g.fillRect(cx - R, cy - R * 1.4, R * 2, R * 2.8);
  for (const s of [-1, 1]) oval(cx + s * R * 0.52, cy + R * 0.38, R * 0.24, R * 0.17, 'rgba(200,80,60,.28)');
  if (k.beard) { g.fillStyle = k.hair; g.globalAlpha = k.beard > 0.8 ? 0.95 : 0.62; g.beginPath(); g.moveTo(cx - R, cy + R * 0.12); g.quadraticCurveTo(cx - R * 0.6, cy + R * 0.62, cx - R * 0.34, cy + R * 0.56); g.quadraticCurveTo(cx, cy + R * 0.42, cx + R * 0.34, cy + R * 0.56); g.quadraticCurveTo(cx + R * 0.6, cy + R * 0.62, cx + R, cy + R * 0.12); g.lineTo(cx + R, cy + R * 1.4); g.lineTo(cx - R, cy + R * 1.4); g.fill(); g.globalAlpha = 1; }
  g.restore();
  if (k.beard > 0.8) oval(cx, cy + R * 1.22, R * 0.62, R * 0.42, k.hair);
  // hair on top, or a cap
  g.fillStyle = k.hair; g.beginPath(); g.moveTo(cx - R * 1.06, cy + R * 0.05); g.bezierCurveTo(cx - R * 1.3, cy - R * 1.75, cx + R * 1.3, cy - R * 1.75, cx + R * 1.06, cy + R * 0.05); g.bezierCurveTo(cx + R * 0.86, cy - R * 0.5, cx + R * 0.5, cy - R * 0.82, cx + R * 0.1, cy - R * 0.78); g.bezierCurveTo(cx - R * 0.45, cy - R * 0.72, cx - R * 0.86, cy - R * 0.45, cx - R * 1.06, cy + R * 0.05); g.fill();
  if (k.cap) { g.fillStyle = '#3a3a30'; g.beginPath(); g.ellipse(cx - 3, cy - R * 0.98, R * 1.22, R * 0.52, -0.06, 0, 7); g.fill(); g.fillStyle = '#2c2c24'; g.beginPath(); g.ellipse(cx - R * 0.15, cy - R * 0.64, R * 1.02, R * 0.17, -0.05, 0, 7); g.fill(); }
  for (const s of [-1, 1]) {
    const ex = cx + s * R * 0.40, ey = cy - R * 0.02;
    oval(ex, ey, R * 0.20, R * 0.11, '#efe6d6'); if (!k.blind) { oval(ex, ey, R * 0.095, R * 0.10, '#2d4658'); oval(ex - 1, ey - 1, 1.3, 1.3, '#fff'); } else oval(ex, ey, R * 0.10, R * 0.10, '#b9c6cc');
    g.strokeStyle = 'rgba(45,20,10,.8)'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(ex, ey, R * 0.22, R * 0.14, 0, 3.3, 6.1); g.stroke();
    g.strokeStyle = k.beard > 0.8 || k.bun ? '#8a8378' : '#2c1a12'; g.lineWidth = 4; g.beginPath(); g.moveTo(ex - R * 0.22, ey - R * 0.24 + s * 1.5); g.quadraticCurveTo(ex, ey - R * 0.36, ex + R * 0.22, ey - R * 0.24 - s * 1.5); g.stroke();
  }
  g.strokeStyle = 'rgba(110,50,30,.7)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + 2, cy - R * 0.02); g.quadraticCurveTo(cx + R * 0.24, cy + R * 0.42, cx - R * 0.08, cy + R * 0.42); g.stroke();
  g.strokeStyle = '#8c3f32'; g.lineWidth = 3.6; g.beginPath(); g.moveTo(cx - R * 0.30, cy + R * 0.72); g.quadraticCurveTo(cx, cy + R * 0.84, cx + R * 0.30, cy + R * 0.70); g.stroke();
  // brush, varnish and age
  for (let i = 0; i < 420; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(255,220,160,.05)' : 'rgba(20,8,0,.08)'; g.lineWidth = 1 + r() * 3; const a = r() * w, b = r() * h, t = r() * 3; g.beginPath(); g.moveTo(a, b); g.lineTo(a + Math.cos(t) * 16, b + Math.sin(t) * 16); g.stroke(); }
  g.fillStyle = 'rgba(120,80,20,.12)'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c9a04a'; g.fillRect(w * 0.22, h - 27, w * 0.56, 19); g.fillStyle = '#2a1c0c'; g.font = '600 13px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k.name, w / 2, h - 17);
  g.restore();
}

/** A photograph, brown with age: an old woman out of doors, a black and white dog leaning on her, a whistle on a cord */
function granny(g: G, x: number, y: number, w: number, h: number, r: () => number) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  const oval = (a: number, b: number, rx: number, ry: number, c: string, t = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(a, b, rx, ry, t, 0, 7); g.fill(); };
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#e9d9b6'); sky.addColorStop(0.55, '#d8c295'); sky.addColorStop(0.56, '#a98f62'); sky.addColorStop(1, '#7d6540'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = '#9c8359'; g.beginPath(); g.moveTo(0, h * 0.50); g.quadraticCurveTo(w * 0.3, h * 0.40, w * 0.55, h * 0.53); g.lineTo(w, h * 0.56); g.lineTo(0, h * 0.6); g.fill();
  const cx = w * 0.44, cy = h * 0.33, R = 25;
  // coat and scarf
  g.fillStyle = '#4e3b25'; g.beginPath(); g.moveTo(cx - 62, h + 4); g.bezierCurveTo(cx - 60, h * 0.62, cx - 44, h * 0.50, cx - 14, h * 0.47); g.lineTo(cx + 14, h * 0.47); g.bezierCurveTo(cx + 44, h * 0.50, cx + 60, h * 0.62, cx + 62, h + 4); g.fill();
  oval(cx, cy + R * 1.42, R * 0.86, R * 0.40, '#c6ad7c'); g.strokeStyle = 'rgba(60,40,20,.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 13, h * 0.50); g.quadraticCurveTo(cx, h * 0.74, cx + 13, h * 0.50); g.stroke(); g.save(); g.translate(cx + 1, h * 0.625); g.rotate(0.25); g.fillStyle = '#f3e6c4'; g.fillRect(-3, -2, 6, 22); g.fillStyle = '#5a4428'; g.fillRect(-1.5, 3, 3, 3); g.restore();
  // white hair blown about, a laughing face
  oval(cx, cy - 4, R * 1.24, R * 1.30, '#efe3c6'); for (let i = 0; i < 26; i++) { g.strokeStyle = 'rgba(247,238,214,.8)'; g.lineWidth = 1.6; const t = 3.0 + r() * 3.4; g.beginPath(); g.moveTo(cx + Math.cos(t) * R * 1.1, cy + Math.sin(t) * R * 1.15); g.quadraticCurveTo(cx + Math.cos(t) * R * 1.5, cy + Math.sin(t) * R * 1.5, cx + Math.cos(t) * R * 1.45 + 10, cy + Math.sin(t) * R * 1.4 - 2); g.stroke(); }
  oval(cx, cy + 3, R * 0.93, R * 1.14, '#c9a877'); oval(cx + R * 0.42, cy + 5, R * 0.45, R * 0.95, 'rgba(90,60,30,.22)');
  g.strokeStyle = '#4a3420'; g.lineWidth = 2.2; for (const q of [-1, 1]) { g.beginPath(); g.arc(cx + q * 9.5, cy + 2, 4.6, 3.5, 5.9); g.stroke(); g.lineWidth = 1; for (const e of [-0.4, 0.1, 0.5]) { g.beginPath(); g.moveTo(cx + q * 16, cy + 1 + e * 4); g.lineTo(cx + q * 20, cy + e * 9); g.stroke(); } g.lineWidth = 2.2; }
  g.lineWidth = 1.8; g.beginPath(); g.moveTo(cx + 1, cy + 3); g.quadraticCurveTo(cx + 6, cy + 11, cx - 1, cy + 11); g.stroke(); g.fillStyle = '#f3e6c4'; g.beginPath(); g.moveTo(cx - 10, cy + 16); g.quadraticCurveTo(cx, cy + 27, cx + 10, cy + 16); g.closePath(); g.fill(); g.lineWidth = 1.6; g.stroke();
  // the dog
  const dx = w * 0.76, dy = h * 0.66; oval(dx + 6, h * 0.94, 34, 58, '#2f2416'); oval(dx - 4, h * 0.93, 13, 40, '#eee0be'); oval(dx, dy, 21, 23, '#2f2416'); for (const q of [-1, 1]) { g.fillStyle = '#261c10'; g.beginPath(); g.moveTo(dx + q * 8, dy - 18); g.lineTo(dx + q * 23, dy - 31); g.lineTo(dx + q * 22, dy - 7); g.fill(); } oval(dx, dy - 5, 4.6, 19, '#eee0be'); oval(dx, dy + 12, 11, 11, '#eee0be'); oval(dx, dy + 8, 4.6, 3.4, '#1b130a'); for (const q of [-1, 1]) { oval(dx + q * 9, dy - 3, 2.8, 3.1, '#c9a877'); oval(dx + q * 9, dy - 3, 1.7, 2.0, '#120c06'); } oval(dx + 1, dy + 21, 4, 6, '#a9835a');
  g.strokeStyle = '#4e3b25'; g.lineWidth = 17; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + 42, h * 0.62); g.quadraticCurveTo(cx + 62, h * 0.86, dx + 14, h * 0.88); g.stroke(); oval(dx + 18, h * 0.88, 9, 7, '#c9a877');
  // a white border, a crease, and light that got in
  for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,245,215,.10)' : 'rgba(50,30,10,.10)'; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.75); v.addColorStop(0, 'rgba(60,35,10,0)'); v.addColorStop(1, 'rgba(60,35,10,.45)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(250,240,210,.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(w, h * 0.12); g.lineTo(w * 0.84, 0); g.stroke(); g.strokeStyle = '#f0e4c6'; g.lineWidth = 14; g.strokeRect(0, 0, w, h);
  g.restore();
}

/** This very island as an old printed chart: every seed gets its own. Everything is drawn as lines on a sheet `W` wide. */
function chart(world: World, W: number, r: () => number): HTMLCanvasElement {
  const c = document.createElement('canvas'), w = 1000, h = 781, k = W / w;
  c.width = W; c.height = Math.round(h * k);
  const g = c.getContext('2d')!; g.scale(k, k); g.lineJoin = g.lineCap = 'round';
  g.fillStyle = '#d9c391'; g.fillRect(0, 0, w, h);
  // the land, sampled every six metres; it sits a little low to leave room for the title
  const N = 260, M = Math.round((N * h) / w), span = 1530, H = new Float32Array(N * M), s = w / (N - 1), sc = w / span, cx = w / 2, cy = h / 2 + 8;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) H[j * N + i] = world.heightAt((i * s - cx) / sc, (j * s - cy) / sc);
  const V = (i: number, j: number) => H[Math.max(0, Math.min(M - 1, j)) * N + Math.max(0, Math.min(N - 1, i))];
  { // relief as a soft wash, painted small and let run when it is stretched
    const q = document.createElement('canvas'); q.width = N; q.height = M;
    const t = q.getContext('2d')!, D = t.createImageData(N, M);
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 4, y = V(i, j), l = Math.max(-1, Math.min(1, (V(i - 1, j - 1) - V(i + 1, j + 1)) * 0.05)), sea = Math.max(0, Math.min(1, -y / 1.5));
      // buff on the lit side and umber on the other; pale blue-green out at sea
      const P = l > 0 ? [92, 62, 28, l * 150] : [255, 244, 208, -l * 150], a = P[3] * (1 - sea) + 95 * sea;
      for (let b = 0; b < 3; b++) D.data[o + b] = P[b] * (1 - sea) + [112, 146, 142][b] * sea; D.data[o + 3] = a;
    }
    t.putImageData(D, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(q, -s / 2, -s / 2, w + s, h + s);
  }
  /** The line where the ground is at one height, cut exactly between the samples */
  const contour = (y: number) => {
    g.beginPath();
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = H[j * N + i] - y, b = H[j * N + i + 1] - y, d = H[(j + 1) * N + i + 1] - y, e = H[(j + 1) * N + i] - y, n = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (d > 0 ? 4 : 0) | (e > 0 ? 8 : 0);
      if (n === 0 || n === 15) continue;
      const T = [i + a / (a - b), j], Rr = [i + 1, j + b / (b - d)], B = [i + e / (e - d), j + 1], L = [i, j + a / (a - e)];
      const on = [(a > 0) !== (b > 0) && T, (b > 0) !== (d > 0) && Rr, (d > 0) !== (e > 0) && B, (e > 0) !== (a > 0) && L].filter(Boolean) as number[][];
      for (let q = 0; q + 1 < on.length; q += 2) { g.moveTo(on[q][0] * s, on[q][1] * s); g.lineTo(on[q + 1][0] * s, on[q + 1][1] * s); }
    }
    g.stroke();
  };
  // water-lining along the shore, then the hills, every fifth line heavier
  [-0.8, -2, -4, -7].forEach((y, q) => { g.strokeStyle = `rgba(48,88,92,${0.55 - q * 0.12})`; g.lineWidth = 0.9; contour(y); });
  let top = 0; for (const y of H) top = Math.max(top, y);
  for (let y = 10, q = 1; y < top; y += 10, q++) { g.strokeStyle = q % 5 ? 'rgba(104,62,24,.42)' : 'rgba(88,48,16,.75)'; g.lineWidth = q % 5 ? 0.8 : 1.4; contour(y); }
  g.strokeStyle = '#33210f'; g.lineWidth = 2.4; contour(0);
  const at = (p: { x: number; z: number }): [number, number] => [cx + p.x * sc, cy + p.z * sc];
  // roads as a double line with the ground showing between, the way over the sands in dots
  for (const [wide, ink] of [[4.6, 'rgba(70,40,16,.9)'], [2.6, '#ead9ab']] as [number, string][]) for (const p of world.sites.paths) {
    if (p.to === 'tide') continue;
    g.strokeStyle = ink; g.lineWidth = wide; g.beginPath(); const P = p.points.map(at); g.moveTo(...P[0]);
    for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); g.lineTo(...P[P.length - 1]); g.stroke();
  }
  for (const p of world.sites.paths) if (p.to === 'tide') { g.strokeStyle = 'rgba(163,39,31,.85)'; g.lineWidth = 2.2; g.setLineDash([0.1, 6]); g.beginPath(); for (const q of p.points) g.lineTo(...at(q)); g.stroke(); g.setLineDash([]); }

  // lights, and their names wherever there is room for them
  const NAME: Record<string, string> = { strand: 'Solas na Trá', moor: 'An Solas Dall', cliff: 'Solas an Ioruaigh', tide: 'An Solas Gloine', summit: 'An Solas Ceolmhar' };
  const lamps = world.sites.lighthouses.map((l) => ({ name: NAME[l.id], p: at(l.base) })), full: number[][] = [[16, 14, 420, 98], [w - 118, 12, w - 14, 142]];
  for (const l of lamps) { const [x, y] = l.p; full.push([x - 15, y - 15, x + 15, y + 15]); g.fillStyle = g.strokeStyle = '#a3271f'; g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill(); g.lineWidth = 1.8; for (let q = 0; q < 8; q++) { const a = (q / 8) * 6.283; g.beginPath(); g.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 15, y + Math.sin(a) * 15); g.stroke(); } }
  g.font = 'italic 24px Georgia, serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
  for (const l of lamps) {
    const [x, y] = l.p, wide = g.measureText(l.name).width; let best = [x + 20, y], least = 1e9;
    for (const [dx, dy, cost] of [[20, 0, 0], [-20 - wide, 0, 1], [-wide / 2, -30, 2], [-wide / 2, 30, 2], [14, -27, 3], [14, 27, 3], [-14 - wide, -27, 4], [-14 - wide, 27, 4], [-wide / 2, -58, 6], [-wide / 2, 58, 6]]) {
      const b = [x + dx - 4, y + dy - 14, x + dx + wide + 4, y + dy + 14]; let v = cost;
      if (b[0] < 14 || b[2] > w - 14 || b[1] < 14 || b[3] > h - 14) v += 5000;
      for (const f of full) v += Math.max(0, Math.min(b[2], f[2]) - Math.max(b[0], f[0])) * Math.max(0, Math.min(b[3], f[3]) - Math.max(b[1], f[1]));
      if (v < least) { least = v; best = [x + dx, y + dy]; }
    }
    full.push([best[0] - 4, best[1] - 14, best[0] + wide + 4, best[1] + 14]);
    g.strokeStyle = 'rgba(226,207,158,.85)'; g.lineWidth = 5; g.strokeText(l.name, best[0], best[1]); g.fillStyle = '#2a1808'; g.fillText(l.name, best[0], best[1]);
  }

  // title, compass and a double border
  g.fillStyle = '#2a1808'; g.font = '600 56px Georgia, serif'; g.fillText('INISHFAN', 34, 56); g.font = 'italic 21px Georgia, serif'; g.fillText('no two charts of it agree', 38, 93);
  { const a = w - 66, b = 88; g.strokeStyle = '#2a1808'; g.lineWidth = 1.6; for (const q of [26, 30]) { g.beginPath(); g.arc(a, b, q, 0, 7); g.stroke(); } for (let q = 0; q < 8; q++) { const t = (((q * 2 + 1) % 8 + (q > 3 ? 1 : 0)) / 8) * 6.283 - 1.571, R = q < 4 ? 24 : 42, X0 = [Math.cos(t), Math.sin(t)], S0 = [-X0[1] * 7, X0[0] * 7]; for (const e of [-1, 1]) { g.fillStyle = e > 0 ? '#ead9ab' : Math.abs(t + 1.571) < 0.01 ? '#a3271f' : '#5a3a1a'; g.beginPath(); g.moveTo(a, b); g.lineTo(a + X0[0] * 8 + S0[0] * e, b + X0[1] * 8 + S0[1] * e); g.lineTo(a + X0[0] * R, b + X0[1] * R); g.closePath(); g.fill(); g.lineWidth = 0.8; g.stroke(); } } g.font = '600 20px Georgia, serif'; g.textAlign = 'center'; g.fillStyle = '#2a1808'; g.fillText('N', a, b - 54); }
  g.strokeStyle = '#33210f'; g.lineWidth = 3; g.strokeRect(9, 9, w - 18, h - 18); g.lineWidth = 1; g.strokeRect(15, 15, w - 30, h - 30);
  // folds, foxing, a ring from somebody's glass
  for (const u of [0.25, 0.5, 0.75]) { g.fillStyle = 'rgba(60,35,10,.16)'; g.fillRect(w * u - 1.5, 0, 2.5, h); g.fillStyle = 'rgba(255,245,215,.22)'; g.fillRect(w * u + 1, 0, 2.5, h); }
  g.fillStyle = 'rgba(60,35,10,.16)'; g.fillRect(0, h / 2 - 1.5, w, 2.5);
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(110,65,20,${0.03 + r() * 0.06})`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 24, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(70,35,10,.24)'; g.lineWidth = 7; g.beginPath(); g.arc(w * 0.12, h * 0.84, 46, 0.4, 6.1); g.stroke();
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.62); v.addColorStop(0, 'rgba(70,40,10,0)'); v.addColorStop(1, 'rgba(70,40,10,.38)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  return c;
}
