/** What swims under the rocks, and what else comes up. */
import * as THREE from 'three';

export type FishId = 'mackerel' | 'pollack' | 'wrasse' | 'seatrout' | 'bass' | 'conger' | 'salmon' | 'boot';

export interface Kind {
  id: FishId;
  name: string;
  /** The least and the most it weighs, in kilos. */
  kg: [number, number];
  /** 0..1 how hard it pulls, and the seconds of pulling it has in it. */
  power: number;
  wind: number;
  leaps: boolean;
  /** How likely, close in, far out, and how much more so in the dark. */
  near: number;
  far: number;
  night: number;
  /** Length in metres at the most it weighs. */
  long: number;
  said: string[];
}

export const FISH: readonly Kind[] = [
  { id: 'mackerel', name: 'Mackerel', kg: [0.3, 0.9], power: 0.42, wind: 5, leaps: false, near: 3, far: 6, night: 0.6, long: 0.42, said: ['Tea.', 'He fought like something four times the size.'] },
  { id: 'pollack', name: 'Pollack', kg: [1.2, 5.5], power: 0.62, wind: 9, leaps: false, near: 3, far: 5, night: 1, long: 0.8, said: ['Straight down, the whole way. He never once looked up.'] },
  { id: 'wrasse', name: 'Ballan wrasse', kg: [0.8, 2.6], power: 0.55, wind: 6, leaps: false, near: 6, far: 1, night: 0.2, long: 0.5, said: ['Look at the lips on him.', 'Too handsome to eat. Back you go.'] },
  { id: 'seatrout', name: 'Sea trout', kg: [0.6, 3], power: 0.66, wind: 8, leaps: true, near: 2, far: 2, night: 2.2, long: 0.62, said: ['Bright as a new spoon.'] },
  { id: 'bass', name: 'Sea bass', kg: [1.5, 5.2], power: 0.74, wind: 11, leaps: true, near: 1.6, far: 2, night: 1.6, long: 0.8, said: ['Mind the fin on her back. I did not.'] },
  { id: 'conger', name: 'Conger eel', kg: [6, 21], power: 0.86, wind: 15, leaps: false, near: 0.8, far: 0.7, night: 6, long: 1.75, said: ['Bosun is up on the rock, and he is staying up on the rock.'] },
  { id: 'salmon', name: 'The Old Bailiff', kg: [13.8, 14.6], power: 0.95, wind: 21, leaps: true, near: 0.12, far: 0.45, night: 1, long: 1.12, said: ['There are three old hooks in his lip. I gave him no fourth.', 'I only wanted to say hello.'] },
  { id: 'boot', name: 'A left boot', kg: [1.1, 1.1], power: 0.12, wind: 2, leaps: false, near: 0.6, far: 0.4, night: 1, long: 0.3, said: ['Size nine. Still laced.', 'Someone hopped home.'] },
];

interface Look { back: number; side: number; belly: number; deep: number; wide: number; tail: number; mark?: (t: number, up: number) => number; ink?: number }
const LOOKS: Record<Exclude<FishId, 'boot'>, Look> = {
  mackerel: { back: 0x1f5f63, side: 0xb9c9c4, belly: 0xf0efe6, deep: 0.095, wide: 0.075, tail: 0.13, ink: 0x0e2a33, mark: (t, up) => (up > 0.15 && Math.sin(t * 62 + up * 7) > 0.15 ? 1 : 0) },
  pollack: { back: 0x54502c, side: 0xa8944e, belly: 0xe6dcbc, deep: 0.115, wide: 0.075, tail: 0.13, ink: 0x3a3620, mark: (t, up) => (Math.abs(up - 0.3 - 0.35 * Math.max(0, 0.5 - t)) < 0.1 ? 0.8 : 0) },
  wrasse: { back: 0x6d4a1e, side: 0xa85a24, belly: 0xe0a060, deep: 0.16, wide: 0.09, tail: 0.14, ink: 0xf2dca0, mark: (t, up) => (Math.sin(t * 74) * Math.sin(up * 13 + t * 21) > 0.55 ? 0.9 : 0) },
  seatrout: { back: 0x3d5258, side: 0xcfd4d2, belly: 0xf5f3ec, deep: 0.115, wide: 0.075, tail: 0.14, ink: 0x1b2024, mark: (t, up) => (up > -0.1 && Math.sin(t * 58) * Math.sin(up * 11 + t * 33) > 0.72 ? 1 : 0) },
  bass: { back: 0x455258, side: 0xb8c0bf, belly: 0xf2f0e8, deep: 0.13, wide: 0.08, tail: 0.15, ink: 0x2a3338, mark: (_t, up) => (Math.abs(up - 0.12) < 0.05 ? 0.6 : 0) },
  conger: { back: 0x2d3034, side: 0x4e5254, belly: 0xb4b0a4, deep: 0.05, wide: 0.045, tail: 0.02 },
  salmon: { back: 0x34464c, side: 0xc4cac8, belly: 0xf6f3ea, deep: 0.13, wide: 0.085, tail: 0.17, ink: 0x15191c, mark: (t, up) => (up > 0.05 && Math.sin(t * 50) * Math.sin(up * 12 + t * 27) > 0.78 ? 1 : 0) },
};

/** One metre long, nose at +z, belly down. */
export function fishGeometry(id: FishId): THREE.BufferGeometry {
  if (id === 'boot') return boot();
  const look = LOOKS[id];
  const eel = id === 'conger';
  const RINGS = 40;
  const SIDES = 20;
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const [back, side, belly, ink] = [look.back, look.side, look.belly, look.ink ?? 0].map((h) => new THREE.Color(h));
  const put = (x: number, y: number, z: number, color: THREE.Color) => {
    pos.push(x, y, z);
    col.push(color.r, color.g, color.b);
    return pos.length / 3 - 1;
  };
  // From the nose at t = 0 to the wrist of the tail at 1.
  const shape = (t: number) => (eel ? Math.min(1, (t / 0.07) ** 0.5) * (1 - 0.86 * t ** 2.2) : Math.min(1, (t / 0.34) ** 0.62) * (1 - 0.82 * Math.max(0, (t - 0.32) / 0.68) ** 1.5));
  const LENGTH = eel ? 0.97 : 0.84;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const k = Math.max(0.02, shape(t));
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      const up = Math.cos(a);
      c.copy(up > 0.25 ? back : side);
      if (up > 0.05 && up <= 0.45) c.copy(side).lerp(back, (up - 0.05) / 0.4);
      else if (up < -0.15) c.copy(side).lerp(belly, Math.min(1, (-0.15 - up) / 0.4));
      const m = t > 0.2 ? look.mark?.(t, up) ?? 0 : 0;
      if (m) c.lerp(ink, m * 0.75);
      // The edge of the gill.
      if (!eel && Math.abs(t - 0.2 - 0.02 * up) < 0.013) c.multiplyScalar(0.55);
      put(Math.sin(a) * look.wide * k, up * look.deep * k * (up < 0 ? 0.92 : 1), 0.5 - t * LENGTH, c);
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j;
      const b = i * SIDES + ((j + 1) % SIDES);
      index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
  }
  const fin = new THREE.Color(look.back).multiplyScalar(0.8);
  /** A flat fin through these points, seen from both sides. */
  const sail = (points: [number, number, number][], color = fin) => {
    const at = points.map(([x, y, z]) => put(x, y, z, color));
    for (let i = 1; i < at.length - 1; i++) index.push(at[0], at[i], at[i + 1], at[0], at[i + 1], at[i]);
  };
  const d = look.deep;
  if (eel) {
    sail([[0, d * 0.9, 0.3], [0, d * 1.5, 0.1], [0, d * 1.25, -0.3], [0, 0, -0.52], [0, d * 0.2, -0.3]]);
    sail([[0, -d * 0.7, 0.05], [0, -d * 1.2, -0.1], [0, 0, -0.52]]);
  } else {
    const w = 0.5 - LENGTH;
    sail([[0, 0.015, w + 0.03], [0, look.tail, w - 0.16], [0, 0.012, w - 0.1], [0, -look.tail, w - 0.16], [0, -0.015, w + 0.03]]);
    sail([[0, d * 0.93, 0.18], [0, d * 1.42, 0.1], [0, d * 1.24, -0.01], [0, d * 0.78, -0.06]]);
    sail([[0, d * 0.62, -0.11], [0, d * 0.98, -0.16], [0, d * 0.34, -0.22]]);
    sail([[0, -d * 0.56, -0.1], [0, -d * 1.0, -0.16], [0, -d * 0.32, -0.22]]);
  }
  for (const s of [-1, 1]) {
    const x = s * look.wide * (eel ? 0.9 : 0.93);
    sail([[x, -d * 0.2, eel ? 0.36 : 0.27], [x * 1.35, -d * 0.3, eel ? 0.3 : 0.19], [x * 1.25, -d * 0.75, eel ? 0.28 : 0.15]]);
    // An eye, with a ring to it.
    const z = eel ? 0.45 : 0.42;
    const e = look.wide * Math.max(0.02, shape((0.5 - z) / LENGTH)) * 0.93;
    for (const [r, color, out] of [[0.017, new THREE.Color(0xe8dfae), 0.002], [0.0105, new THREE.Color(0x08090a), 0.005]] as const) {
      const at: number[] = [];
      for (let j = 0; j < 10; j++) at.push(put(s * (e + out), d * 0.24 + Math.cos(j * 0.628) * r, z + Math.sin(j * 0.628) * r, color));
      for (let j = 1; j < 9; j++) index.push(at[0], at[j], at[j + 1], at[0], at[j + 1], at[j]);
    }
  }
  return done(pos, col, index);
}

function boot(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const tan = new THREE.Color(0x3d2a1c);
  const weed = new THREE.Color(0x4a5a24);
  // The leg, the ankle and the foot, as rings that turn the corner.
  const rings = [[0, 0.55, -0.22, 0.13, 0.17, 0], [0, 0.3, -0.22, 0.125, 0.165, 0], [0, 0.08, -0.2, 0.13, 0.19, 0.2], [0, -0.04, -0.06, 0.135, 0.17, 0.9], [0, -0.09, 0.16, 0.145, 0.125, 1.4], [0, -0.11, 0.34, 0.12, 0.09, 1.55], [0, -0.13, 0.44, 0.04, 0.04, 1.57]];
  for (const [x, y, z, w, d, turn] of rings) {
    for (let j = 0; j < 14; j++) {
      const a = (j / 14) * Math.PI * 2;
      const f = Math.cos(a) * d;
      pos.push(x + Math.sin(a) * w, y + f * Math.sin(turn), z + f * Math.cos(turn));
      const c = Math.sin(j * 5.1 + y * 30) > 0.72 ? weed : tan;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < 14; j++) {
      const a = i * 14 + j;
      const b = i * 14 + ((j + 1) % 14);
      index.push(a, a + 14, b, b, a + 14, b + 14, a, b, a + 14, b, b + 14, a + 14);
    }
  }
  return done(pos, col, index);
}

function done(pos: number[], col: number[], index: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
