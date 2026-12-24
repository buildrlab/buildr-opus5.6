/**
 * Birds. One draw call for each kind: the wings, head and legs bend in the
 * vertex shader from four numbers per bird, and each bird has its own small
 * plan (loaf on the sand, ride the wind, dive for fish, shuffle on a ledge).
 */
import * as THREE from 'three';
import { steady } from '../steady';
import type { Ctx, GameState, World } from '../../core/types';
import type { Rng } from '../../core/rng';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import { evenAxis, sculpt, type Prim, type V3 } from '../sculpt';

export type Species = 'gull' | 'gannet' | 'puffin' | 'wader' | 'lark' | 'owl' | 'petrel' | 'eagle' | 'swallow';

interface Look {
  length: number;
  /** Half wingspan. */
  span: number;
  chord: number;
  legs: number;
  prims: Prim[];
  body(x: number, y: number, z: number, ny: number): number;
  wingTop: number;
  wingTip: number;
  legColor: number;
  tail: number;
  tailColor: number;
  neck: V3;
  cell: number;
  /** Colour round the pupil, for one whose eye is not all dark. */
  iris?: number;
  /** Wings like a door, with the outer feathers spread like fingers. */
  fingers?: number;
}
const P = (bone: number, a: V3, b: V3, ra: number, rb: number, k = 0.02, squash?: Prim['squash']): Prim => ({
  bone,
  a,
  b,
  ra,
  rb,
  k,
  squash,
});

const LOOKS: Record<Species, Look> = {
  gull: {
    length: 0.6,
    span: 0.68,
    chord: 0.19,
    legs: 0.1,
    cell: 0.017,
    prims: [
      P(0, [0, -0.006, 0.08], [0, 0.004, -0.06], 0.074, 0.056, 0.03),
      P(0, [0, 0.004, -0.05], [0, 0.008, -0.17], 0.052, 0.022, 0.03),
      P(0, [0, 0.03, 0.135], [0, 0.07, 0.175], 0.05, 0.039, 0.05),
      P(1, [0, 0.082, 0.185], [0, 0.081, 0.212], 0.039, 0.033, 0.03),
      P(2, [0, 0.074, 0.235], [0, 0.071, 0.288], 0.0145, 0.0105, 0.012, [{ n: [1, 0, 0], s: 0.72 }]),
      P(2, [0, 0.07, 0.29], [0, 0.059, 0.3], 0.0095, 0.005, 0.006, [{ n: [1, 0, 0], s: 0.7 }]),
    ],
    iris: 0xd9cf9a,
    body: (_x, y, z, ny) =>
      z > 0.243 ? (z > 0.274 && y < 0.066 ? 0xc9371f : 0xe8b43a) : z > 0.1 ? 0xf4f3ee : ny > 0.25 && y > 0.01 ? 0x9fb0bb : 0xf4f3ee,
    wingTop: 0x9aacb8,
    wingTip: 0x25282c,
    legColor: 0xd98a6a,
    tail: 0.1,
    tailColor: 0xf4f3ee,
    neck: [0, 0.04, 0.15],
  },
  gannet: {
    length: 0.95,
    span: 0.98,
    chord: 0.2,
    legs: 0.09,
    cell: 0.024,
    prims: [
      P(0, [0, 0, 0.12], [0, 0, -0.22], 0.092, 0.035, 0.03),
      P(0, [0, 0.02, 0.18], [0, 0.05, 0.3], 0.062, 0.05, 0.05),
      P(1, [0, 0.055, 0.32], [0, 0.055, 0.345], 0.053, 0.047, 0.03),
      P(2, [0, 0.05, 0.38], [0, 0.04, 0.49], 0.022, 0.006, 0.012),
    ],
    body: (_x, _y, z) => (z > 0.385 ? 0x9fb3bf : z > 0.24 ? 0xe9c069 : 0xf8f6ef),
    wingTop: 0xf6f4ee,
    wingTip: 0x1b1c1f,
    legColor: 0x33363a,
    tail: 0.16,
    tailColor: 0xf6f4ee,
    neck: [0, 0.03, 0.22],
  },
  puffin: {
    length: 0.3,
    span: 0.3,
    chord: 0.1,
    legs: 0.075,
    cell: 0.0088,
    prims: [
      P(0, [0, 0.008, 0.03], [0, -0.026, -0.075], 0.062, 0.034, 0.02),
      P(0, [0, 0.045, 0.055], [0, 0.075, 0.075], 0.047, 0.042, 0.04),
      P(1, [0, 0.085, 0.09], [0, 0.088, 0.1], 0.043, 0.04, 0.02),
      P(2, [0, 0.084, 0.128], [0, 0.07, 0.186], 0.034, 0.0135, 0.004, [{ n: [1, 0, 0], s: 0.46 }]),
    ],
    body: (x, y, z, ny) =>
      z > 0.137
        ? z > 0.163
          ? 0xf2551c
          : z > 0.153
            ? 0xf5dc9c
            : 0x33475c
        : z > 0.076 && y > 0.05 && y < 0.115 && Math.abs(x) > 0.016
          ? 0xf2efe8
          : ny > 0.1 && z < 0.05
            ? 0x17171b
            : z < 0.075 && y > 0.03
              ? 0x17171b
              : y > 0.1
                ? 0x17171b
                : 0xf2efe8,
    wingTop: 0x17171b,
    wingTip: 0x101014,
    legColor: 0xf0702a,
    tail: 0.035,
    tailColor: 0x17171b,
    neck: [0, 0.045, 0.07],
  },
  wader: {
    length: 0.4,
    span: 0.4,
    chord: 0.12,
    legs: 0.13,
    cell: 0.013,
    prims: [
      P(0, [0, 0, 0.05], [0, 0, -0.09], 0.055, 0.028, 0.02),
      P(0, [0, 0.03, 0.09], [0, 0.065, 0.115], 0.034, 0.031, 0.03),
      P(1, [0, 0.075, 0.12], [0, 0.077, 0.13], 0.033, 0.03, 0.02),
      P(2, [0, 0.07, 0.15], [0, 0.05, 0.3], 0.0145, 0.0105, 0.006),
    ],
    body: (_x, y, z, ny) => (z > 0.158 ? 0xf2572a : z > 0.06 || (ny > 0.05 && y > -0.005) ? 0x18181c : 0xf4f0e8),
    wingTop: 0x1c1c20,
    wingTip: 0x121215,
    legColor: 0xe88a86,
    tail: 0.06,
    tailColor: 0xf4f0e8,
    neck: [0, 0.03, 0.09],
  },
  swallow: {
    length: 0.18,
    span: 0.17,
    chord: 0.062,
    legs: 0.012,
    cell: 0.0075,
    prims: [
      P(0, [0, 0, 0.025], [0, 0, -0.055], 0.0235, 0.01, 0.02),
      P(1, [0, 0.007, 0.045], [0, 0.008, 0.052], 0.0185, 0.0165, 0.02),
      P(2, [0, 0.005, 0.07], [0, 0.004, 0.077], 0.0055, 0.003, 0.006),
    ],
    body: (_x, y, z, ny) => (z > 0.04 && y < 0.006 ? 0x9c3a22 : ny > -0.1 ? 0x18264d : 0xf3e6d2),
    wingTop: 0x1a2850,
    wingTip: 0x12151f,
    legColor: 0x2a2422,
    tail: 0.03,
    tailColor: 0x17223f,
    neck: [0, 0.002, 0.035],
  },
  lark: {
    length: 0.18,
    span: 0.17,
    chord: 0.065,
    legs: 0.03,
    cell: 0.009,
    prims: [
      P(0, [0, 0, 0.02], [0, 0, -0.045], 0.03, 0.016, 0.02),
      P(1, [0, 0.022, 0.05], [0, 0.024, 0.056], 0.021, 0.02, 0.02),
      P(2, [0, 0.02, 0.075], [0, 0.017, 0.088], 0.006, 0.004, 0.006),
    ],
    body: (_x, _y, _z, ny) => (ny > 0 ? 0x9a7444 : 0xe6d3ac),
    wingTop: 0x8d6a3e,
    wingTip: 0x5f4526,
    legColor: 0x9a7a5a,
    tail: 0.05,
    tailColor: 0x5f4526,
    neck: [0, 0.01, 0.035],
  },
  owl: {
    length: 0.36,
    span: 0.46,
    chord: 0.2,
    legs: 0.07,
    cell: 0.0125,
    prims: [
      P(0, [0, 0, 0.04], [0, -0.01, -0.12], 0.075, 0.035, 0.03),
      P(0, [0, 0.015, 0.08], [0, 0.02, 0.11], 0.066, 0.066, 0.05),
      P(1, [0, 0.025, 0.125], [0, 0.025, 0.14], 0.07, 0.068, 0.02),
      P(1, [0, 0.03, 0.2], [0, 0.01, 0.205], 0.014, 0.011, 0.012),
    ],
    body: (x, y, z, ny) =>
      z > 0.165
        ? Math.hypot(x, (y - 0.025) * 0.9) > 0.05
          ? 0xb98a52
          : Math.abs(x) < 0.012 && y < 0.03
            ? 0xe3c9a0
            : 0xfbf7ee
        : ny > 0.2
          ? 0xe2cda4
          : 0xf8f3e8,
    wingTop: 0xf3ecdc,
    wingTip: 0xd9c6a2,
    legColor: 0xe8dcc6,
    tail: 0.09,
    tailColor: 0xf3ecdc,
    neck: [0, 0.015, 0.1],
  },
  // White-tailed eagle, iolar mhara: back in Ireland since 2007.
  eagle: {
    length: 0.9,
    span: 1.12,
    chord: 0.44,
    legs: 0.12,
    cell: 0.021,
    fingers: 6,
    prims: [
      P(0, [0, 0, 0.12], [0, 0, -0.2], 0.115, 0.06, 0.04),
      P(0, [0, 0.02, 0.2], [0, 0.04, 0.27], 0.085, 0.07, 0.06),
      P(1, [0, 0.05, 0.3], [0, 0.052, 0.33], 0.064, 0.058, 0.03),
      P(2, [0, 0.052, 0.38], [0, 0.045, 0.425], 0.03, 0.023, 0.012, [{ n: [1, 0, 0], s: 0.7 }]),
      P(2, [0, 0.04, 0.435], [0, 0.012, 0.448], 0.02, 0.008, 0.01, [{ n: [1, 0, 0], s: 0.7 }]),
    ],
    body: (_x, y, z, ny) => (z > 0.372 ? 0xf0bc3c : z > 0.2 + y * 0.4 ? 0xc3a67c : ny > 0.1 ? 0x5f4731 : 0x4a3524),
    wingTop: 0x7d6146,
    wingTip: 0x241b15,
    legColor: 0xe8b840,
    tail: 0.27,
    tailColor: 0xf7f3ea,
    neck: [0, 0.03, 0.22],
  },
  petrel: {
    length: 0.18,
    span: 0.22,
    chord: 0.07,
    legs: 0.05,
    cell: 0.009,
    prims: [
      P(0, [0, 0, 0.02], [0, 0, -0.06], 0.031, 0.02, 0.02),
      P(1, [0, 0.015, 0.05], [0, 0.017, 0.058], 0.024, 0.022, 0.02),
      P(2, [0, 0.013, 0.08], [0, 0.006, 0.096], 0.007, 0.005, 0.006),
    ],
    body: (_x, _y, z) => (z < -0.045 ? 0xf2f0ea : 0x24242a),
    wingTop: 0x2b2b32,
    wingTip: 0x1a1a1f,
    legColor: 0x222226,
    tail: 0.045,
    tailColor: 0x1d1d22,
    neck: [0, 0.01, 0.035],
  },
};

/** `fine` is how much smaller than usual the cells of the body are. */
export function birdGeometry(sp: Species, fine = 1): THREE.BufferGeometry {
  const L = LOOKS[sp];
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const part: number[] = []; // x: kind (0 body, 1 wing, 2 leg, 3 head), y: signed distance along the wing
  /** How far back across the wing or the tail, 0 at the front edge; -1 where there are no long feathers. */
  const vane: number[] = [];
  const level = () => {
    while (vane.length < pos.length / 3) vane.push(-1);
  };
  const idx: number[] = [];
  const c = new THREE.Color();
  const cell = L.cell * fine;
  const s = sculpt(
    L.prims,
    { x: evenAxis(-0.13, 0.13, cell * 1.3), y: evenAxis(-0.13, 0.16, cell * 1.2), z: evenAxis(-0.28, 0.52, cell * 1.3) },
    [-1, 0, 1],
  );
  for (let i = 0; i < s.count; i++) {
    const x = s.position[i * 3];
    const y = s.position[i * 3 + 1];
    const z = s.position[i * 3 + 2];
    pos.push(x, y, z);
    nor.push(s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]);
    c.setHex(L.body(x, y, z, s.normal[i * 3 + 1]));
    col.push(c.r, c.g, c.b);
    part.push(z > L.neck[2] ? 3 : 0, smooth(L.neck[2], L.neck[2] + 0.05, z));
  }
  idx.push(...s.index);
  // eyes
  const headP = L.prims.find((p) => p.bone === 1)!;
  const er = headP.rb * 0.15;
  const eg = new THREE.SphereGeometry(er, 10, 8);
  // The sphere's own poles face up and down; the pupil looks out to the side.
  const iris = new THREE.Color(L.iris ?? 0x030304);
  for (const e of [1, -1]) {
    const base = pos.length / 3;
    const gp = eg.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      pos.push(gp.getX(i) * 0.8 + e * headP.rb * 0.84, gp.getY(i) + headP.b[1] + headP.rb * 0.3, gp.getZ(i) + headP.b[2] + headP.rb * 0.5);
      nor.push(gp.getX(i) / er, gp.getY(i) / er, gp.getZ(i) / er);
      if (L.iris !== undefined && Math.hypot(gp.getY(i), gp.getZ(i)) > er * 0.62) col.push(iris.r, iris.g, iris.b);
      else col.push(0.009, 0.009, 0.01);
      part.push(3, 1);
    }
    for (const k of eg.index!.array) idx.push(base + k);
  }
  level();
  // wings: a shaped grid on each side, arched, dark at the tip
  const sh = L.prims[0].ra * 0.62;
  const N = 9;
  for (const e of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const chord = L.chord * (L.fingers ? 1 + 0.12 * Math.sin(t * 3) - 0.38 * Math.pow(t, 4) : 1 - 0.25 * t - 0.6 * Math.pow(t, 3));
      const lead = L.prims[0].a[2] * 0.9 + L.chord * (0.18 * Math.sin(t * 2.6) - (L.fingers ? 0.12 : 0.62) * t * t);
      for (let j = 0; j <= 3; j++) {
        const u = j / 3;
        const arch = Math.sin(Math.PI * Math.min(1, u * 1.2)) * 0.09 * L.chord;
        pos.push(e * (sh + t * L.span), L.prims[0].ra * 0.42 + arch, lead - chord * u);
        nor.push(0, 1, 0);
        c.setHex(L.wingTop).lerp(new THREE.Color(L.wingTip), smooth(0.68, 0.84, t + u * 0.06));
        if (u === 1 && t < 0.74) c.lerp(new THREE.Color(0xf4f3ee), sp === 'gull' || sp === 'wader' ? 0.8 : 0.1);
        col.push(c.r, c.g, c.b);
        part.push(1, e * t * L.span);
        vane.push(u);
      }
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < 3; j++) {
        const a = base + i * 4 + j;
        if (e > 0) idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
        else idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
      }
  }
  level();
  // Outer feathers, spread like the fingers of a hand
  for (const e of L.fingers ? [1, -1] : [])
    for (let f = 0; f < L.fingers!; f++) {
      const base = pos.length / 3;
      const u = f / (L.fingers! - 1);
      const x0 = sh + L.span * (0.985 - 0.02 * u);
      const z0 = L.prims[0].a[2] * 0.9 + L.chord * (0.18 * Math.sin(2.6) - 0.12) - L.chord * 0.7 * u;
      const a = 0.35 - 1.25 * u;
      const long = L.span * (0.3 - 0.07 * Math.abs(u - 0.35));
      c.setHex(L.wingTip);
      for (let i = 0; i <= 3; i++) {
        const t = i / 3;
        const w = L.chord * 0.072 * (1 - 0.75 * t * t * t);
        const x = x0 - 0.05 + Math.cos(a) * long * t;
        const z = z0 + Math.sin(a) * long * t - 0.04 * t * t;
        for (const s of [1, -1]) {
          pos.push(e * (x - Math.sin(a) * w * s), L.prims[0].ra * 0.42 + 0.05 * t * t, z + Math.cos(a) * w * s);
          nor.push(0, 1, 0);
          col.push(c.r, c.g, c.b);
          part.push(1, e * (x - sh));
        }
      }
      for (let i = 0; i < 3; i++) {
        const k = base + i * 2;
        if (e > 0) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
        else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  level();
  // tail fan
  {
    const base = pos.length / 3;
    const z0 = L.prims[0].b[2];
    c.setHex(L.tailColor);
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4 - 0.5) * (L.fingers ? 1.25 : 0.7);
      for (const r of [0, 1]) {
        pos.push(Math.sin(a) * (r ? L.tail + 0.03 : 0.02), 0.008, z0 - Math.cos(a) * (r ? L.tail + 0.03 : -0.02));
        vane.push(2 + i / 4);
        nor.push(0, 1, 0);
        col.push(c.r, c.g, c.b);
        part.push(0, 0);
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = base + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  // Two long streamers.
  if (sp === 'swallow')
    for (const s of [1, -1]) {
      const base = pos.length / 3;
      c.setHex(L.tailColor);
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const w = 0.0085 * (1 - t * 0.85);
        for (const r of [1, -1]) {
          pos.push(s * (0.008 + 0.026 * t + 0.012 * t * t + w * r), 0.006, -0.058 - 0.085 * t);
          nor.push(0, 1, 0);
          col.push(c.r, c.g, c.b);
          part.push(0, 0);
        }
      }
      for (let i = 0; i < 4; i++) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  // A mackerel held by the middle, for a gull that has stolen one
  if (sp === 'gull')
    for (const g of [
      new THREE.SphereGeometry(1, 8, 6).scale(0.1, 0.024, 0.016).translate(0.01, 0.05, 0.292),
      new THREE.ConeGeometry(0.026, 0.045, 4)
        .scale(1, 1, 0.3)
        .rotateZ(-Math.PI / 2)
        .translate(-0.1, 0.05, 0.292),
    ]) {
      const base = pos.length / 3;
      const a = g.attributes;
      for (let i = 0; i < a.position.count; i++) {
        pos.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
        nor.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
        c.setHex(a.normal.getY(i) > 0.3 ? 0x2f5a62 : 0xdfe8ea);
        col.push(c.r, c.g, c.b);
        part.push(5, 1);
      }
      for (const k of g.index!.array) idx.push(base + k);
      g.dispose();
    }
  // A row of sand eels across the bill, for the puffins that have been fishing
  if (sp === 'puffin')
    for (let f = 0; f < 5; f++) {
      const base = pos.length / 3;
      const z = 0.15 + f * 0.0065;
      const y = 0.078 - f * 0.003;
      const long = 0.058 - 0.004 * Math.abs(f - 1);
      for (let i = -3; i <= 3; i++) {
        const t = i / 3;
        const w = 0.0075 * (1 - t * t * 0.85);
        for (const s of [1, -1]) {
          pos.push(t * long, y - t * t * 0.03 + s * w, z + s * w * 0.6 + 0.004 * t);
          nor.push(0, 0.5, 0.86);
          c.setHex(s > 0 ? 0x9db8cc : 0xffffff);
          col.push(c.r, c.g, c.b);
          part.push(5, 1);
        }
      }
      for (let i = 0; i < 6; i++) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  // legs with a flat foot
  c.setHex(L.legColor);
  const lr = Math.max(0.0035, L.length * 0.011);
  for (const e of [1, -1]) {
    const x = e * L.prims[0].ra * 0.42;
    const y0 = -L.prims[0].ra * 0.7;
    const y1 = -L.prims[0].ra - L.legs * 0.72;
    const put = (x0: number, y: number, z: number, nx: number, ny: number, nz: number, dark = 1) => {
      pos.push(x0, y, z);
      nor.push(nx, ny, nz);
      col.push(c.r * dark, c.g * dark, c.b * dark);
      part.push(2, e);
    };
    // A shank that thickens at both joints.
    const shank = pos.length / 3;
    const rows = [
      [0, 1.5],
      [0.3, 0.8],
      [0.8, 0.72],
      [1, 1.15],
    ];
    for (const [t, r] of rows)
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        put(x + Math.sin(a) * lr * r, y0 + (y1 - y0) * t, Math.cos(a) * lr * r, Math.sin(a), 0, Math.cos(a), 0.85 + 0.15 * t);
      }
    for (let i = 0; i < rows.length - 1; i++)
      for (let k = 0; k < 6; k++) {
        const a = shank + i * 6 + k;
        const b = shank + i * 6 + ((k + 1) % 6);
        idx.push(a, a + 6, b, b, a + 6, b + 6);
      }
    // Three toes forward, with a web between them on a bird that swims.
    const webbed = sp === 'gull' || sp === 'gannet' || sp === 'puffin' || sp === 'petrel';
    const long = L.length * 0.095;
    for (const a of [-0.52, 0, 0.52]) {
      const f = pos.length / 3;
      const s0 = Math.sin(a);
      const c0 = Math.cos(a);
      put(x - c0 * lr, y1 + 0.004, s0 * lr, 0, 1, 0);
      put(x + c0 * lr, y1 + 0.004, -s0 * lr, 0, 1, 0);
      put(x + s0 * long, y1 + 0.0015, c0 * long, 0, 1, 0, 0.7);
      idx.push(f, f + 2, f + 1);
    }
    if (webbed) {
      const f = pos.length / 3;
      put(x, y1 + 0.003, 0, 0, 1, 0, 0.8);
      for (const a of [-0.52, -0.26, 0, 0.26, 0.52]) {
        const r = long * (Math.abs(Math.abs(a) - 0.26) < 0.01 ? 0.82 : 0.96);
        put(x + Math.sin(a) * r, y1 + 0.0015, Math.cos(a) * r, 0, 1, 0, 0.8);
      }
      for (let k = 1; k < 5; k++) idx.push(f, f + k, f + k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  level();
  g.setAttribute('aVane', new THREE.Float32BufferAttribute(vane, 1));
  g.setIndex(idx);
  return g;
}
const footDrop = (sp: Species) => LOOKS[sp].prims[0].ra + LOOKS[sp].legs * 0.72;

/** The lamp the finale's birds circle: where it is, and how strongly it warms them. */
const lampGlow = { value: new THREE.Vector4(0, 0, 0, 0) };

export function birdMaterial(sp: Species): THREE.MeshStandardMaterial {
  const L = LOOKS[sp];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'plumage-' + sp;
  const sh = L.prims[0].ra * 0.62;
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = lampGlow;
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uGlow;
        varying vec3 vBird;
        varying vec3 vPlume; // vane, distance along the wing, kind of part
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        /** Rows of feathers lying over each other like slates: 0 at the root of one, 1 at its edge. */
        vec2 slates(vec2 p) {
          float row = floor(p.y);
          vec2 f = vec2(fract(p.x + 0.5 * mod(row, 2.0)) - 0.5, fract(p.y));
          float d = f.y + 0.9 * f.x * f.x * 2.0;
          float over = step(1.0, d);
          return vec2(fract(d), bHash(vec2(floor(p.x + 0.5 * mod(row + over, 2.0)), row + over)));
        }`,
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
        {
          float px = length(fwidth(vBird));
          float near = 1.0 - smoothstep(${(0.004 * L.length ** 0.5).toFixed(5)}, ${(0.013 * L.length ** 0.5).toFixed(5)}, px);
          if (near > 0.0 && vPlume.z < 3.5 && (vPlume.z < 1.5 || vPlume.z > 2.5)) {
            float size = ${(L.length * 0.036).toFixed(5)};
            if (vPlume.x > 1.5) {
              // The tail: a few broad feathers.
              float a = abs(fract((vPlume.x - 2.0) * 5.0) - 0.5);
              diffuseColor.rgb *= 1.0 - 0.3 * near * smoothstep(0.4, 0.5, a);
            } else if (vPlume.x > -0.5 && vPlume.x > 0.42) {
              // Flight feathers, each with its quill and a dark line where the next one lies over it.
              float a = fract(vPlume.y / (size * 1.25));
              float edge = smoothstep(0.86, 1.0, a) + smoothstep(0.1, 0.0, a) * 0.5;
              float quill = smoothstep(0.07, 0.0, abs(a - 0.55));
              diffuseColor.rgb *= 1.0 - near * (0.36 * edge + 0.13 * quill - 0.06 * a);
            } else {
              vec2 at = vPlume.x > -0.5 ? vec2(vPlume.y / size, vPlume.x * 9.0) : vec2(atan(vBird.x, vBird.y + 0.03) * ${(L.prims[0].ra / (L.length * 0.036)).toFixed(3)} * 0.9, (0.6 - vBird.z) / size * 0.8);
              vec2 f = slates(at);
              float soft = vPlume.x > -0.5 ? 1.0 : 0.55 * (1.0 - 0.7 * smoothstep(${L.neck[2].toFixed(3)}, ${(L.neck[2] + 0.05).toFixed(3)}, vBird.z));
              diffuseColor.rgb *= 1.0 + near * soft * (0.1 * (f.y - 0.5) - 0.3 * smoothstep(0.8, 1.0, f.x) + 0.1 * smoothstep(0.5, 0.8, f.x));
            }
          }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (vPlume.z > 2.5 && max(vColor.r, max(vColor.g, vColor.b)) < 0.0105) roughnessFactor = 0.08;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uGlow.w > 0.0) {
          vec3 toLamp = (viewMatrix * vec4(uGlow.xyz, 1.0)).xyz + vViewPosition;
          float far2 = dot(toLamp, toLamp);
          float face = 0.45 + 0.55 * max(0.0, dot(normal, toLamp * inversesqrt(far2 + 0.01)));
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.28) * uGlow.w * face / (1.0 + far2 / 900.0);
        }
        #include <opaque_fragment>`,
      );
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aPart;
        attribute float aVane;
        varying vec3 vBird;
        varying vec3 vPlume;
        attribute vec4 aMove; // wing angle, wrist angle, fold, head pitch
        attribute vec4 aMore; // step phase, step size, leg tuck, head yaw
        vec3 birdPos; vec3 birdNor;
        void birdBend(){
          birdPos = position; birdNor = normal;
          // Two more on the leg tuck means a bill full of fish.
          float catchOf = step(1.5, aMore.z); float tuck = aMore.z - 2.0 * catchOf;
          if (aPart.x > 0.5 && aPart.x < 1.5) {
            float e = sign(aPart.y); float t = abs(aPart.y);
            float li = ${(L.span * 0.46).toFixed(4)};
            float f = aMove.z;
            float d1 = min(t, li), d2 = max(0.0, t - li);
            float a1 = mix(aMove.x, -0.95, f), a2 = a1 + mix(aMove.y, -0.35, f);
            float wide = mix(1.0, 0.2, f);
            float zc = position.z;
            float tf = t / ${L.span.toFixed(4)};
            birdPos.x = e * (${sh.toFixed(4)} * (1.0 + f * (0.35 - 1.05 * tf)) + (cos(a1) * d1 + cos(a2) * d2) * wide * (1.0 - 0.75 * f * tf));
            birdPos.y = position.y + (sin(a1) * d1 + sin(a2) * d2) * mix(1.0, 0.12, f);
            birdPos.z = zc - f * (d1 * 0.22 + d2 * 0.34) - abs(aMove.y) * d2 * 0.25 * (1.0 - f);
            float a = t < li ? a1 : a2;
            birdNor = normalize(vec3(-e * sin(a), cos(a), 0.0));
            birdNor = mix(birdNor, normalize(vec3(e, 0.75, 0.0)), f);
          } else if (aPart.x > 2.5) {
            vec3 pv = vec3(${L.neck.map((v) => v.toFixed(4)).join(',')});
            float k = aPart.y; float p = aMove.w * k, y = aMore.w * k;
            vec3 q = position - pv;
            q.yz = mat2(cos(p), -sin(p), sin(p), cos(p)) * q.yz;
            q.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * q.xz;
            birdPos = pv + q;
            if (aPart.x > 4.5 && catchOf < 0.5) birdPos = pv;
          } else if (aPart.x > 1.5) {
            float a = sin(aMore.x + (aPart.y > 0.0 ? 0.0 : 3.1416)) * aMore.y;
            float top = ${(-L.prims[0].ra * 0.7).toFixed(4)};
            float l = position.y - top;
            a += tuck * -1.35;
            birdPos.z = position.z * (1.0 - tuck) - sin(a) * l * 1.0;
            birdPos.y = top + cos(a) * l + max(0.0, cos(aMore.x + (aPart.y > 0.0 ? 0.0 : 3.1416))) * aMore.y * 0.06;
          }
        }`,
      )
      .replace('#include <beginnormal_vertex>', 'birdBend(); vec3 objectNormal = birdNor;')
      .replace('#include <begin_vertex>', 'vec3 transformed = birdPos; vBird = position; vPlume = vec3(aVane, abs(aPart.y), aPart.x);');
  };
  return m;
}

type Plan = 'ground' | 'soar' | 'land' | 'dive' | 'float' | 'hover' | 'raid' | 'mob' | 'skim';
interface Bird {
  i: number;
  sp: Species;
  plan: Plan;
  p: THREE.Vector3;
  v: THREE.Vector3;
  home: THREE.Vector3;
  yaw: number;
  roll: number;
  pitch: number;
  fold: number;
  flap: number;
  flapA: number;
  phase: number;
  step: number;
  stepA: number;
  head: number;
  headYaw: number;
  t: number;
  mood: number;
  r: number;
  dir: number;
  alt: number;
  size: number;
  shy: number;
  here: number;
  walkYaw: number;
  walk: number;
  /** Seconds it will still have the fish it took. */
  loot: number;
}

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const sc = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const frustum = new THREE.Frustum();
const ball = new THREE.Sphere(new THREE.Vector3(), 1.2);

export class Flock {
  readonly mesh: THREE.InstancedMesh;
  readonly birds: Bird[] = [];
  private move: THREE.InstancedBufferAttribute;
  private more: THREE.InstancedBufferAttribute;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshStandardMaterial;
  /** 0..1, how many of them have come back to the island. */
  presence = 0;
  target = 0;
  onSplash?: (at: THREE.Vector3) => void;
  private time = 0;
  private callT = 3;
  private stagger = 0;
  /** Everything up, all at once. */
  private alarm = 0;
  private drop: number;
  /** Past this they are smaller than a pixel. */
  private far: number;

  constructor(
    private ctx: Ctx,
    readonly sp: Species,
    homes: THREE.Vector3[],
    private rng: Rng,
    /** `wheel`: all the same way round, unhurried, whatever the weather. */
    private opt: { fly: number; low: number; high: number; radius: [number, number]; wheel?: boolean },
  ) {
    const n = homes.length;
    this.geo = birdGeometry(sp, ctx.quality === 'high' ? 0.62 : ctx.quality === 'medium' ? 0.8 : 1);
    this.move = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.more = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aMove', this.move);
    this.geo.setAttribute('aMore', this.more);
    this.mat = birdMaterial(sp);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, n));
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drop = footDrop(sp);
    this.far = LOOKS[sp].span * 650;
    homes.forEach((h, i) => {
      const fly = rng() < opt.fly;
      const b: Bird = {
        i,
        sp,
        plan: sp === 'swallow' ? 'skim' : fly ? 'soar' : sp === 'lark' ? 'hover' : 'ground',
        p: h.clone(),
        v: new THREE.Vector3(),
        home: h.clone(),
        yaw: rng() * 6.28,
        roll: 0,
        pitch: 0,
        fold: fly ? 0 : 1,
        flap: 0,
        flapA: 0,
        phase: rng() * 6.28,
        step: 0,
        stepA: 0,
        head: 0,
        headYaw: 0,
        t: rng() * 4,
        mood: rng(),
        r: rng.range(opt.radius[0], opt.radius[1]),
        dir: opt.wheel || rng() < 0.5 ? 1 : -1,
        alt: rng.range(opt.low, opt.high),
        size: rng.range(0.92, 1.1),
        shy: rng.range(5, 9),
        here: 0,
        walkYaw: rng() * 6.28,
        walk: 0,
        loot: 0,
      };
      if (fly) {
        b.p.y += b.alt;
        b.p.x += Math.sin(b.yaw) * b.r;
        b.p.z += Math.cos(b.yaw) * b.r;
        b.v.set(Math.cos(b.yaw) * 9, 0, -Math.sin(b.yaw) * 9);
      }
      this.birds.push(b);
    });
    this.mesh.count = 0;
  }

  static warm(lamp: THREE.Vector3, strength: number) {
    lampGlow.value.set(lamp.x, lamp.y, lamp.z, strength);
  }

  startle(at: THREE.Vector3, r: number) {
    for (const b of this.birds) if (b.plan === 'ground' && b.p.distanceTo(at) < r) this.launch(b, at);
  }
  private mark: THREE.Vector3 | null = null;
  private take: (() => void) | null = null;
  private thief: Bird | null = null;
  /** Sends the nearest bird on the wing after what is at `at`. Returns where the bird is, live, or null if none is handy. */
  raid(at: THREE.Vector3, take: () => void): THREE.Vector3 | null {
    if (this.presence < 0.3 || this.thief) return null;
    let best: Bird | null = null;
    let least = 95;
    for (const b of this.birds) {
      const d = b.p.distanceTo(at);
      if (b.here < 1 || b.plan !== 'soar' || d < 12 || d > least) continue;
      least = d;
      best = b;
    }
    if (!best) return null;
    best.plan = 'raid';
    best.t = 16;
    this.mark = at;
    this.take = take;
    this.thief = best;
    return best.p;
  }
  private rob(b: Bird, dt: number, world: World, st: GameState) {
    b.loot = Math.max(0, b.loot - dt);
    const chased = b === this.thief;
    let speed = 10.5;
    if (b.plan === 'raid') {
      v.copy(this.mark!);
      const d = Math.hypot(b.p.x - v.x, b.p.z - v.z);
      v.y += 0.12 + Math.max(0, d - 2.5) * 0.36;
      speed = clamp(3.6 + d * 0.6, 3.6, 11);
      if (st.player.position.distanceTo(this.mark!) < 3.2) b.t = Math.min(b.t, 0);
      if (d < 0.45 && Math.abs(b.p.y - this.mark!.y) < 0.75) {
        b.loot = 15;
        b.plan = 'mob';
        b.t = 13;
        b.v.y = 3.5;
        this.take?.();
        // The others have seen.
        let n = 0;
        for (const o of this.birds)
          if (n < 2 && o !== b && o.here >= 1 && o.plan === 'soar' && o.p.distanceTo(b.p) < 110) {
            o.plan = 'mob';
            o.t = 9 + n;
            n++;
          }
      } else if (b.t < 0) {
        b.plan = 'soar';
        b.t = 8;
        this.thief = null;
        return;
      }
    } else {
      const T = this.thief;
      if (b.t < 0 || !T || (!chased && T.plan !== 'mob')) {
        b.plan = 'soar';
        b.t = 8;
        if (chased) this.thief = null;
        return;
      }
      if (chased) {
        // Up and round and round, twisting to shake them off.
        const a = this.time * 1.5 * b.dir;
        v.set(
          this.mark!.x + Math.sin(a) * 13,
          this.mark!.y + clamp((13 - b.t) * 1.5, 1.5, 13) + 1.5 * Math.sin(this.time * 2.7),
          this.mark!.z + Math.cos(a) * 13,
        );
        speed = 10;
      } else {
        v.copy(T.p);
        v.y += 0.5;
        speed = clamp(8 + b.p.distanceTo(T.p) * 0.7, 9, 15);
        if (this.rng() < dt * 0.5) this.ctx.events.emit('wildlife:call', { kind: 'gull', position: b.p });
      }
    }
    w.subVectors(v, b.p);
    w.multiplyScalar(speed / (w.length() || 1));
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-(b.plan === 'raid' ? 2.8 : 2.2) * dt));
    b.p.addScaledVector(b.v, dt);
    this.clearOf(b, 3, dt);
    const ground = Math.max(world.heightAt(b.p.x, b.p.z), st.tide) + 0.35;
    if (b.p.y < ground) b.p.y = ground;
    this.lean(b, ox, oz, dt);
    const brake = b.plan === 'raid' && speed < 6;
    b.pitch = damp(b.pitch, clamp(b.v.y * 0.05, -0.6, 0.6) + (brake ? 0.5 : 0), 6, dt);
    b.flapA = damp(b.flapA, b.plan === 'raid' && !brake ? 0.12 : 1, 6, dt);
    b.phase += dt * 24;
    b.fold = damp(b.fold, b.plan === 'raid' && !brake ? 0.22 : 0, 5, dt);
  }
  /** Low and fast after flies, round whoever is out walking, and never still. */
  private skim(b: Bird, dt: number, st: GameState, world: World) {
    const pl = st.player.position;
    const near = Math.hypot(pl.x - b.home.x, pl.z - b.home.z) < 42 && st.player.mode === 'walk';
    const c = near ? pl : b.home;
    const a = this.time * (0.62 + 0.05 * (b.i % 5)) * b.dir + b.i * 1.9;
    const r = 7 + b.r * (0.7 + 0.3 * Math.sin(this.time * 0.17 + b.i));
    v.set(c.x + Math.sin(a) * r, 0, c.z + Math.sin(a * 2 + b.i) * r * 0.62);
    const high = Math.pow(0.5 + 0.5 * Math.sin(this.time * 0.43 + b.i * 2.3), 3);
    v.y = Math.max(world.heightAt(v.x, v.z), st.tide) + 0.55 + b.alt * high;
    w.subVectors(v, b.p);
    const d = w.length() || 1;
    w.multiplyScalar(clamp(5 + d * 1.4, 7, 14) / d);
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-3.4 * dt));
    b.p.addScaledVector(b.v, dt);
    this.clearOf(b, 2.2, dt);
    v.subVectors(b.p, pl);
    v.y -= 0.9;
    const off = v.length() || 1;
    if (off < 1.6) b.p.addScaledVector(v, ((1.6 - off) / off) * (1 - Math.exp(-12 * dt)));
    const f = 0.5;
    const floor = Math.max(world.heightAt(b.p.x, b.p.z), world.heightAt(b.p.x + b.v.x * 0.12, b.p.z + b.v.z * 0.12), st.tide) + f;
    if (b.p.y < floor) b.p.y = damp(b.p.y, floor, 14, dt);
    this.lean(b, ox, oz, dt);
    b.pitch = damp(b.pitch, clamp(b.v.y * 0.09, -0.7, 0.7), 8, dt);
    // A few quick beats, then a glide with the wings drawn in.
    const beat = Math.sin(this.time * 2.6 + b.i * 2.7) > -0.1;
    b.flapA = damp(b.flapA, beat ? 0.95 : 0.02, 14, dt);
    b.fold = damp(b.fold, beat ? 0.06 : 0.34, 10, dt);
    b.phase += dt * 44;
  }
  private clearOf(b: Bird, room: number, dt: number) {
    v.subVectors(b.p, this.ctx.camera.position);
    const off = v.length() || 1;
    if (off < room) b.p.addScaledVector(v, ((room - off) / off) * (1 - Math.exp(-14 * dt)));
  }
  private lean(b: Bird, ox: number, oz: number, dt: number) {
    const yaw = Math.atan2(b.v.x, b.v.z);
    const turn = wrapAngle(yaw - Math.atan2(ox, oz)) / Math.max(dt, 1e-3);
    b.yaw = wrapAngle(b.yaw + wrapAngle(yaw - b.yaw) * (1 - Math.exp(-10 * dt)));
    b.roll = damp(b.roll, clamp(turn * 0.5, -1.3, 1.3), 7, dt);
  }
  /** All rise together, for the big moments. */
  rise() {
    this.alarm = 1;
  }

  private launch(b: Bird, from: THREE.Vector3) {
    b.plan = 'soar';
    b.t = 9 + this.rng() * 14;
    v.subVectors(b.p, from).setY(0).normalize();
    b.v.set(v.x * 3.5 + (this.rng() - 0.5) * 2, 3.4, v.z * 3.5 + (this.rng() - 0.5) * 2);
    b.flapA = 1;
  }

  update(dt: number, st: GameState, world: World) {
    this.time += dt;
    this.presence += clamp(this.target - this.presence, -dt * 0.4, dt * 0.09);
    const n = this.birds.length;
    const show = this.presence * n;
    if (show <= 0.01) {
      this.mesh.count = 0;
      return;
    }
    let k = 0;
    const camera = this.ctx.camera;
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (this.alarm > 0) {
      this.alarm -= dt;
      const i = Math.floor(this.rng() * n);
      if (this.birds[i].plan === 'ground') this.launch(this.birds[i], w.copy(this.birds[i].p).addScalar(-0.5));
    }
    const cam = this.ctx.camera.position;
    this.stagger = (this.stagger + 1) & 3;
    for (let i = 0; i < n; i++) {
      const b = this.birds[i];
      const on = clamp(show - i);
      if (on <= 0) {
        b.here = 0;
        continue;
      }
      if (b.here === 0 && b.plan === 'ground' && this.time > 1.5) {
        // Newcomers arrive on the wing.
        b.plan = 'land';
        b.t = 40;
        const a = Math.atan2(b.home.x, b.home.z) + (this.rng() - 0.5);
        b.p.set(b.home.x + Math.sin(a) * 90, b.home.y + 26 + this.rng() * 20, b.home.z + Math.cos(a) * 90);
        b.v.set(-Math.sin(a) * 9, 0, -Math.cos(a) * 9);
        b.fold = 0;
      }
      b.here = Math.min(1, b.here + dt);
      const d2 = b.p.distanceToSquared(cam);
      b.t -= dt;
      if (b.plan === 'ground') this.loaf(b, dt, st, world, d2);
      else this.flyOn(b, dt, st, world);
      ball.center.copy(b.p);
      if (!frustum.intersectsSphere(ball) || d2 > this.far * this.far) continue;
      const size = b.size * (this.opt.wheel ? 1.75 : b.sp === 'petrel' ? 1.9 : b.sp === 'swallow' ? 1.45 : b.sp === 'lark' ? 1.25 : 1.12);
      e.set(-b.pitch, b.yaw, -b.roll);
      q.setFromEuler(e);
      v.copy(b.p);
      if (b.plan === 'ground') v.y += this.drop * size;
      m4.compose(v, q, sc.setScalar(size * Math.min(1, b.here * 3)));
      this.mesh.setMatrixAt(k, m4);
      const down = Math.sin(b.phase);
      this.move.setXYZW(
        k,
        0.1 + b.flapA * (0.12 + down * 0.72) + 0.03 * Math.sin(this.time * 2 + i),
        -0.2 + b.flapA * Math.cos(b.phase) * 0.5 - b.flapA * 0.05,
        b.fold,
        b.head,
      );
      const fish = this.sp === 'puffin' && b.i % 3 === 0 && !this.opt.wheel ? 2 : b.loot > 0 ? 2 : 0;
      this.more.setXYZW(k, b.step, b.stepA, (b.plan === 'ground' ? 0 : 1) + fish, b.headYaw);
      k++;
    }
    this.mesh.count = k;
    this.mesh.visible = k > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.move.needsUpdate = true;
    this.more.needsUpdate = true;

    this.callT -= dt;
    if (this.callT < 0) {
      this.callT = (this.sp === 'lark' ? 5 : 7) * (0.5 + this.rng());
      const b = this.birds[Math.floor(this.rng() * Math.max(1, Math.floor(show)))];
      if (b.p.distanceToSquared(cam) < 120 * 120) this.ctx.events.emit('wildlife:call', { kind: this.sp, position: b.p });
    }
  }

  private loaf(b: Bird, dt: number, st: GameState, world: World, d2: number) {
    b.fold = damp(b.fold, 1, 7, dt);
    b.flapA = damp(b.flapA, 0, 10, dt);
    b.roll = damp(b.roll, 0, 8, dt);
    b.pitch = damp(b.pitch, 0, 8, dt);
    const dog = st.dog.position;
    const pl = st.player.position;
    const dd = Math.hypot(dog.x - b.p.x, dog.z - b.p.z);
    const dp = Math.hypot(pl.x - b.p.x, pl.z - b.p.z);
    const nerve = this.sp === 'puffin' ? 0.32 : 1;
    if (dd < b.shy * nerve || dp < b.shy * 0.8 * nerve) {
      this.launch(b, dd < dp ? dog : pl);
      if (this.rng() < 0.5) this.ctx.events.emit('wildlife:call', { kind: this.sp, position: b.p });
      return;
    }
    if (d2 > 130 * 130) return;
    if (b.t < 0) {
      b.mood = this.rng();
      b.t = 0.8 + this.rng() * 3;
      if (b.mood < 0.45) {
        b.walk = this.sp === 'wader' ? 1.1 : 0.32;
        const back = Math.atan2(b.home.x - b.p.x, b.home.z - b.p.z);
        b.walkYaw = Math.hypot(b.home.x - b.p.x, b.home.z - b.p.z) > 3.5 ? back : b.yaw + (this.rng() - 0.5) * 2.4;
      } else b.walk = 0;
    }
    const near = dd < b.shy * 1.8 || dp < b.shy * 1.8;
    if (near) {
      const from = dd < dp ? dog : pl;
      b.walk = 0.5;
      b.walkYaw = Math.atan2(b.p.x - from.x, b.p.z - from.z);
    }
    b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(b.walkYaw - b.yaw), -3 * dt, 3 * dt));
    if (b.walk > 0) {
      const nx = b.p.x + Math.sin(b.yaw) * b.walk * dt;
      const nz = b.p.z + Math.cos(b.yaw) * b.walk * dt;
      const h = world.heightAt(nx, nz);
      if (
        h > st.tide + 0.05 &&
        Math.abs(h - b.p.y) < 0.5 &&
        Math.abs(h - world.heightAt(nx + Math.sin(b.yaw) * 0.5, nz + Math.cos(b.yaw) * 0.5)) < 0.5
      ) {
        b.p.x = nx;
        b.p.z = nz;
        b.p.y = h;
      } else b.walkYaw = b.yaw + 1.6;
      b.step += (dt * b.walk * 5.2) / Math.max(0.12, LOOKS[this.sp].legs);
      b.stepA = damp(b.stepA, 0.5, 10, dt);
      if (this.sp === 'puffin') b.roll = 0.12 * Math.sin(b.step);
    } else b.stepA = damp(b.stepA, 0, 10, dt);
    // heads: pecking, glancing, tucked in a gale
    const peck = b.mood > 0.7 && b.walk === 0 ? 0.55 + 0.45 * Math.sin(this.time * 7 + b.i) : 0;
    b.head = damp(b.head, near ? -0.3 : peck * 0.95, 12, dt);
    const glance = Math.sin(Math.floor(this.time * 0.9 + b.i * 1.7) * 12.9);
    b.headYaw = damp(b.headYaw, near ? 0 : glance * 0.9 * (1 - peck), 14, dt);
    // face the wind when it blows
    if (st.storm > 0.6 && b.walk === 0 && !near) b.walkYaw = Math.atan2(-st.wind.x, -st.wind.z) + Math.sin(b.i) * 0.3;
  }

  private flyOn(b: Bird, dt: number, st: GameState, world: World) {
    b.fold = damp(b.fold, b.plan === 'dive' ? 0.72 : 0, 6, dt);
    b.stepA = damp(b.stepA, 0, 10, dt);
    b.head = damp(b.head, 0, 4, dt);
    b.headYaw = damp(b.headYaw, Math.sin(this.time * 0.7 + b.i * 2) * 0.35, 4, dt);
    if (b.plan === 'skim') return this.skim(b, dt, st, world);
    if (b.plan === 'raid' || b.plan === 'mob') return this.rob(b, dt, world, st);
    b.loot = Math.max(0, b.loot - dt);
    let speed = this.sp === 'gannet' ? 12.5 : this.sp === 'puffin' ? 13 : this.sp === 'lark' ? 4 : this.sp === 'petrel' ? 7.5 : 9;
    if (b.plan === 'hover') {
      // a lark climbs, hangs singing, then drops
      const cyc = (this.time * 0.05 + b.mood) % 1;
      const y = b.home.y + 1 + 16 * smooth(0, 0.35, cyc) * (1 - smooth(0.82, 0.95, cyc));
      const a = this.time * 0.5 * b.dir + b.i;
      v.set(b.home.x + Math.sin(a) * 3, y, b.home.z + Math.cos(a) * 3);
      b.v.subVectors(v, b.p).multiplyScalar(1.5);
      b.p.addScaledVector(b.v, dt);
      b.yaw = a + (Math.PI / 2) * b.dir;
      b.flapA = 1;
      b.phase += dt * 62;
      b.pitch = 0.4;
      return;
    }
    if (b.plan === 'dive') {
      b.v.y -= 16 * dt;
      b.v.x *= 1 - dt * 0.4;
      b.v.z *= 1 - dt * 0.4;
      b.p.addScaledVector(b.v, dt);
      b.pitch = damp(b.pitch, Math.atan2(b.v.y, Math.hypot(b.v.x, b.v.z)), 9, dt);
      b.fold = damp(b.fold, 1, 5, dt);
      if (b.p.y < st.tide) {
        this.onSplash?.(b.p);
        b.plan = 'float';
        b.t = 1.1 + this.rng();
        b.p.y = st.tide - 1.2;
      }
      return;
    }
    if (b.plan === 'float') {
      // under water for a moment, then up and away with the catch
      if (b.t < 0) {
        b.p.y = st.tide + 0.1;
        b.v.set(Math.sin(b.yaw) * 4, 3.6, Math.cos(b.yaw) * 4);
        b.pitch = 0.4;
        b.plan = 'soar';
        b.t = 6 + this.rng() * 12;
        this.onSplash?.(b.p);
      }
      return;
    }
    if (this.sp === 'gannet' && b.t < 0 && b.p.y > st.tide + 14 && world.heightAt(b.p.x, b.p.z) < st.tide - 2) {
      if (this.rng() < 0.35) {
        b.plan = 'dive';
        return;
      }
      b.t = 2 + this.rng() * 6;
    }
    // where to?
    const ang = Math.atan2(b.p.x - b.home.x, b.p.z - b.home.z) + 0.5 * b.dir;
    const rr = b.r * (0.85 + 0.25 * Math.sin(this.time * 0.13 + b.i * 1.3));
    v.set(b.home.x + Math.sin(ang) * rr, b.home.y + b.alt + 5 * Math.sin(this.time * 0.21 + b.i), b.home.z + Math.cos(ang) * rr);
    if (b.plan === 'land') {
      v.copy(b.home);
      v.y += clamp(Math.hypot(b.p.x - v.x, b.p.z - v.z) * 0.34 - 0.4, 0, 18);
      const d = b.p.distanceTo(b.home);
      speed = clamp(1.6 + d * 0.55, 1.6, speed);
      if (d < 0.5 || (d < 1.6 && b.p.y < b.home.y + 0.25)) {
        b.p.y = world.heightAt(b.p.x, b.p.z);
        b.plan = 'ground';
        b.walkYaw = b.yaw;
        b.t = 1 + this.rng() * 2;
        b.v.set(0, 0, 0);
        return;
      }
    } else if (b.t < 0 && this.rng() < this.landing(b)) {
      const home = st.dog.position.distanceTo(b.home) > 16 && st.player.position.distanceTo(b.home) > 14;
      b.t = 8 + this.rng() * 16;
      if (home) {
        b.plan = 'land';
        b.t = 40;
      }
    }
    w.subVectors(v, b.p);
    const dist = w.length() || 1;
    w.multiplyScalar(speed / dist);
    // a gale tosses them about
    const toss = this.sp === 'petrel' ? 4.5 : st.storm * (this.opt.wheel ? 0.5 : 3.2);
    const drift = this.opt.wheel ? 0.1 : 0.8;
    w.x += toss * Math.sin(this.time * 1.3 + b.i * 2.1) - st.wind.x * drift;
    w.y += toss * 0.7 * Math.sin(this.time * 1.9 + b.i * 3.7);
    w.z += toss * Math.cos(this.time * 1.1 + b.i * 1.7) - st.wind.z * drift;
    const steer = b.plan === 'land' || this.sp === 'petrel' ? 2.6 : 0.9;
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-steer * dt));
    b.p.addScaledVector(b.v, dt);
    // Never in your face: they peel away from the camera well before they reach it.
    v.subVectors(b.p, this.ctx.camera.position);
    const off = v.length() || 1;
    if (off < 16) {
      b.v.addScaledVector(v, (((16 - off) * 5) / off) * dt);
      if (off < 6.5) b.p.addScaledVector(v, ((6.5 - off) / off) * (1 - Math.exp(-14 * dt)));
      if (off < 6) b.p.addScaledVector(v, (6 - off) / off);
    }
    const ground = Math.max(world.heightAt(b.p.x, b.p.z), st.tide);
    if (b.plan !== 'land' && b.p.y < ground + 2.5) b.v.y += (ground + 2.5 - b.p.y) * 4 * dt;
    if (b.p.y < ground + 0.15) b.p.y = ground + 0.15;
    const yaw = Math.atan2(b.v.x, b.v.z);
    const turn = wrapAngle(Math.atan2(b.v.x, b.v.z) - Math.atan2(ox, oz)) / Math.max(dt, 1e-3);
    b.yaw = wrapAngle(b.yaw + wrapAngle(yaw - b.yaw) * (1 - Math.exp(-7 * dt)));
    b.roll = damp(b.roll, clamp(turn * 0.95, -1.05, 1.05), 4, dt);
    const flare = b.plan === 'land' && dist < 4 ? 0.7 : 0;
    b.pitch = damp(b.pitch, clamp(b.v.y * 0.055, -0.6, 0.6) + flare, 5, dt);
    const climb =
      b.v.y > 0.4 || speed < 4 || this.sp === 'puffin' || (this.sp === 'petrel' && Math.sin(this.time * 2.3 + b.i * 1.9) > -0.6);
    const burst = Math.sin(this.time * 0.6 + b.i * 2.3) > (this.sp === 'gannet' ? 0.2 : 0.55);
    b.flapA = damp(b.flapA, climb ? 1 : burst ? 0.75 : 0.03, 3, dt);
    b.phase +=
      dt *
      (this.sp === 'puffin' ? 46 : this.sp === 'petrel' ? 40 : this.sp === 'wader' ? 30 : this.sp === 'gannet' ? 17 : 19) *
      (0.7 + 0.3 * b.flapA);
  }
  private landing(b: Bird) {
    return this.opt.fly >= 1 || b.i % 5 === 0 ? 0 : 0.02;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
