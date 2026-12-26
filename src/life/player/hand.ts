/**
 * Four fingers and a thumb in one mesh, shut round something the width of a tool handle, with a shape
 * for each of them held out, on a palm that does not move. Modelled where the hands of the resting body
 * hang: fingers down, the backs of the hands outwards and the thumbs in front.
 */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../rig';
import type { V3 } from '../sculpt';

/** Fingers held out, thumb held out, and then what each finger half way out has over a straight line between the two. */
const THUMB = 4;
const HALF = 5;

const ROUND = 10;
const NAIL = { across: 5, along: 4 } as const;

/** How long the three bones of a finger are, and how far each is turned from straight down: shut, and held out. */
const BONES = [0.034, 0.0265, 0.0215];
const SHUT = [-0.1, 0.95, 2.26];
const OUT = [-0.05, 0.12, 0.36];
/** From the first finger to the little one. */
const LONG = [0.93, 1, 0.965, 0.8];
/** How much of a finger is sunk in the palm. */
const ROOT = 0.009;

/** The thumb, from inside the ball of it to the tip, and which way its nail looks: across the first finger, and out beside it. */
const ACROSS = {
  line: [
    [0.386, 0.884, 0.034],
    [0.381, 0.863, 0.05],
    [0.3615, 0.8375, 0.0605],
    [0.3475, 0.8125, 0.0455],
  ] as V3[],
  nail: [-0.86, -0.2, 0.48] as V3,
};
const ASIDE = {
  line: [
    [0.386, 0.884, 0.034],
    [0.3835, 0.863, 0.052],
    [0.3825, 0.8345, 0.0675],
    [0.3785, 0.8055, 0.0725],
  ] as V3[],
  nail: [-0.32, 0.1, 0.94] as V3,
};

/** One finger or thumb: rings of points and the outward direction at each, then the same for its nail. */
class Digit {
  position: number[] = [];
  normal: number[] = [];
  ring(at: THREE.Vector3, along: THREE.Vector3, back: THREE.Vector3, wide: number, thick: number, slope: number): void {
    side.crossVectors(along, back).normalize();
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      p.copy(at)
        .addScaledVector(back, c * thick)
        .addScaledVector(side, s * wide);
      n.copy(back)
        .multiplyScalar(c / thick)
        .addScaledVector(side, s / wide)
        .normalize()
        .addScaledVector(along, -slope)
        .normalize();
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
    }
  }
}
const side = new THREE.Vector3();
const p = new THREE.Vector3();
const n = new THREE.Vector3();
const at = new THREE.Vector3();
const along = new THREE.Vector3();
const back = new THREE.Vector3();

/** Where along a finger the rings go, 0..1: one either side of each joint and one on it, and four to round off the end. */
function stations(bends: number[], round: number): number[] {
  const out = [0, 0.07, 0.14, 0.21].slice(0, bends.length > 1 ? 4 : 1);
  for (const b of bends) out.push(b - 0.075, b - 0.03, b, b + 0.03, b + 0.075);
  return [...out, ...[0, 0.45, 0.78, 0.95, 1].map((k) => 1 - round * (1 - k))];
}

/** Thickness along it: fullest at the joints, a pad under the last bone, and a round end. */
function girth(u: number, bends: number[], round: number, base: number, tip: number): number {
  let r = lerp(base, tip, u);
  for (const b of bends) r += 0.00065 * Math.exp(-(((u - b) / 0.05) ** 2));
  r += 0.0004 * Math.exp(-(((u - 0.87) / 0.07) ** 2));
  const k = clamp((u - 1 + round) / round);
  return r * Math.sqrt(Math.max(1 - k * k, 0.0004));
}

/** Finger `f` of a left hand, `open` 0 shut and 1 held out. */
function finger(f: number, open: number): Digit {
  const bones = BONES.map((b) => b * LONG[f]);
  const whole = ROOT + bones[0] + bones[1] + bones[2];
  const bends = [(ROOT + bones[0]) / whole, (ROOT + bones[0] + bones[1]) / whole];
  const base = f === 3 ? 0.0089 : 0.0101;
  const tip = f === 3 ? 0.0073 : 0.0084;
  const round = 0.0085 / whole;
  // Fanned a little, and never quite straight.
  const fan = (1.5 - f) * 0.062 * open;
  const turn = [0, 1, 2].map((i) => lerp(SHUT[i], OUT[i], open));
  const z = 0.047 - f * 0.0175;
  const d = new Digit();
  const start = new THREE.Vector3(0.398, 0.853 + ROOT, z);
  const seek = (u: number) => {
    // Walked in small steps, turning over the width of each joint and not all at once.
    const N = 60;
    at.copy(start);
    let a = turn[0];
    for (let i = 0; i <= N; i++) {
      const w = (u * i) / N;
      a = turn[0];
      for (let j = 0; j < 2; j++) a += (turn[j + 1] - turn[j]) * smooth(bends[j] - 0.085, bends[j] + 0.085, w);
      along.set(-Math.sin(a), -Math.cos(a), fan * smooth(0.05, 0.3, w)).normalize();
      if (i < N) at.addScaledVector(along, (u * whole) / N);
    }
    back.set(Math.cos(a), -Math.sin(a), 0);
  };
  // Narrow where it leaves the palm, so that it comes up out of the knuckle and not through it.
  const size = (u: number) => girth(u, bends, round, base, tip) * lerp(0.5, 1, smooth(0, 0.25, u));
  for (const u of stations(bends, round)) {
    seek(u);
    const slope = clamp((size(Math.min(1, u + 0.01)) - size(u - 0.01)) / (whole * (Math.min(1, u + 0.01) - u + 0.01)), -9, 9);
    d.ring(at, along, back, size(u), size(u) * lerp(1, 0.9, smooth(0.6, 0.95, u)), slope);
  }
  const [from, to] = [1 - 0.0125 / whole, 1 - 0.0012 / whole];
  for (let i = 0; i < NAIL.along; i++) {
    const t = i / (NAIL.along - 1);
    seek(lerp(from, to, t));
    strip(d, i, 0.92, tip * lerp(0.93, 0.86, t));
  }
  return d;
}

/** A left thumb, `open` 0 across the first finger and 1 out beside it. */
function thumb(open: number): Digit {
  const pts = ACROSS.line.map((a, i) => new THREE.Vector3(...a).lerp(p.fromArray(ASIDE.line[i]), open));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const whole = curve.getLength();
  const up = new THREE.Vector3(...ACROSS.nail).lerp(new THREE.Vector3(...ASIDE.nail), open);
  const bends = [0.62];
  const round = 0.0105 / whole;
  const d = new Digit();
  // Thick where it comes out of the ball of the thumb.
  const size = (u: number) => girth(u, bends, round, 0.0128, 0.0099) + 0.0035 * smooth(0.5, 0, u);
  const seek = (u: number) => {
    curve.getPointAt(clamp(u), at);
    curve.getTangentAt(clamp(u), along);
    back.copy(up).addScaledVector(along, -up.dot(along)).normalize();
  };
  for (const u of stations(bends, round)) {
    seek(u);
    const slope = clamp((size(Math.min(1, u + 0.01)) - size(u - 0.01)) / (whole * (Math.min(1, u + 0.01) - u + 0.01)), -9, 9);
    d.ring(at, along, back, size(u), size(u) * lerp(1, 0.84, smooth(0.6, 0.95, u)), slope);
  }
  const [from, to] = [1 - 0.0155 / whole, 1 - 0.0013 / whole];
  for (let i = 0; i < NAIL.along; i++) {
    const t = i / (NAIL.along - 1);
    seek(lerp(from, to, t));
    strip(d, i, 0.95, 0.0099 * lerp(0.88, 0.8, t));
  }
  return d;
}

/** One row of a nail, where `at`, `along` and `back` have been left: sunk at its root and its sides, a little proud in the middle. */
function strip(d: Digit, row: number, half: number, r: number): void {
  side.crossVectors(along, back).normalize();
  for (let j = 0; j < NAIL.across; j++) {
    const s = (j / (NAIL.across - 1)) * 2 - 1;
    const a = s * half * (row === 0 ? 0.72 : 1);
    n.copy(back).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
    p.copy(at).addScaledVector(n, r + (row === 0 ? -0.0005 : 0.0006) - (Math.abs(s) === 1 ? 0.0007 : 0));
    d.position.push(p.x, p.y, p.z);
    d.normal.push(n.x, n.y, n.z);
  }
}

function tube(rings: number, around: number, first: number, out: number[]): void {
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < around; j++) {
      const a = first + i * around + j;
      const b = first + i * around + ((j + 1) % around);
      out.push(a, b, a + around, b, b + around, a + around);
    }
}

/** From inside the cuff to the roots of the fingers: how high, the middle of it, and half its width and thickness. */
const PALM = [
  [0.9, 0.3835, 0.0125, 0.012, 0.007],
  [0.895, 0.3835, 0.0132, 0.0245, 0.0135],
  [0.889, 0.3843, 0.0145, 0.0315, 0.0166],
  [0.881, 0.3865, 0.0165, 0.034, 0.0162],
  [0.87, 0.3897, 0.0188, 0.0358, 0.0148],
  [0.861, 0.3928, 0.0203, 0.0365, 0.0132],
  [0.853, 0.3955, 0.0208, 0.0364, 0.0116],
  [0.846, 0.397, 0.0208, 0.0355, 0.0098],
  [0.841, 0.3975, 0.0208, 0.0335, 0.0072],
  [0.838, 0.3975, 0.0208, 0.028, 0.0035],
] as const;
const AROUND = 28;
function palm(): Digit {
  const d = new Digit();
  const spot = (i: number, j: number, out: THREE.Vector3) => {
    const [y, x, z, wide, thick] = PALM[i];
    const a = (j / AROUND) * Math.PI * 2;
    // Squarer than an egg.
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (Math.abs(c) ** 2.6 + Math.abs(s) ** 2.6) ** (-1 / 2.6);
    out.set(x + c * k * thick, y, z + s * k * wide);
    if (c > 0) {
      // A knuckle over each finger, and the cord that runs back from it.
      for (let f = 0; f < 4; f++) {
        const off = (out.z - (0.047 - f * 0.0175) * lerp(0.75, 1, smooth(0.885, 0.855, y))) / 0.0052;
        out.x += c * Math.exp(-off * off) * (0.0034 * Math.exp(-(((y - 0.854) / 0.007) ** 2)) + 0.0007 * smooth(0.892, 0.872, y));
      }
    } else {
      // The ball of the thumb and the heel of the hand, with the hollow of the palm between them.
      out.x += c * 0.0068 * Math.exp(-(((out.z - 0.036) / 0.0125) ** 2) - ((y - 0.876) / 0.0145) ** 2);
      out.x += c * 0.0032 * Math.exp(-(((out.z + 0.001) / 0.011) ** 2) - ((y - 0.873) / 0.016) ** 2);
      out.x -= c * 0.0022 * Math.exp(-(((out.z - 0.016) / 0.01) ** 2) - ((y - 0.862) / 0.012) ** 2);
    }
    return out;
  };
  const last = PALM.length - 1;
  for (let i = 0; i <= last; i++)
    for (let j = 0; j < AROUND; j++) {
      spot(i, j, p);
      d.position.push(p.x, p.y, p.z);
      // From its neighbours, all round and up and down.
      spot(i, (j + 1) % AROUND, along).sub(spot(i, (j + AROUND - 1) % AROUND, at));
      spot(Math.min(last, i + 1), j, back).sub(spot(Math.max(0, i - 1), j, at));
      n.crossVectors(along, back).normalize();
      if (i === last) n.set(0, -1, 0);
      d.normal.push(n.x, n.y, n.z);
    }
  return d;
}

/** The triangles of a digit of that many points: a tube, and the nail at the end of it. */
function weave(points: number, first: number, nails: boolean, out: number[]): void {
  const rings = (points - NAIL.across * NAIL.along) / ROUND;
  tube(rings, ROUND, first, out);
  if (!nails) return;
  const top = first + rings * ROUND;
  for (let i = 0; i < NAIL.along - 1; i++)
    for (let j = 0; j < NAIL.across - 1; j++) {
      const a = top + i * NAIL.across + j;
      out.push(a, a + 1, a + NAIL.across, a + 1, a + NAIL.across + 1, a + NAIL.across);
    }
}

/** What a hand is covered with: skin, a glove, or skin with something worked into it. */
export interface Cover {
  skin: THREE.Color;
  glove?: boolean;
  stain?: number;
}

/** `S` is 1 for the left. */
export function handShape(S: 1 | -1, { skin, glove = false, stain }: Cover): THREE.BufferGeometry {
  const pose = (open: number) => [0, 1, 2, 3].map((f) => finger(f, open));
  const [shut, half, out] = [pose(0), pose(0.5), pose(1)];
  const digits = [...shut, thumb(0), palm()];
  const position = digits.flatMap((d) => d.position);
  const normal = digits.flatMap((d) => d.normal);
  const count = position.length / 3;
  const colour = new Float32Array(position.length);
  const index: number[] = [];
  const dye = stain === undefined ? null : new THREE.Color(stain);
  const c = new THREE.Color();
  const first: number[] = [];
  let v = 0;
  for (const [f, d] of digits.entries()) {
    first.push(v);
    const points = d.position.length / 3;
    const flat = f > THUMB;
    if (flat) tube(PALM.length, AROUND, v, index);
    else weave(points, v, !glove, index);
    const nails = flat ? points : points - NAIL.across * NAIL.along;
    for (let i = 0; i < points; i++, v++) {
      const [x, y, z] = [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]];
      // Knuckles and finger ends are pinker than the rest, and nails paler, with a white edge.
      const u = Math.min(1, Math.floor(i / ROUND) / (nails / ROUND - 1));
      const red = glove
        ? 0
        : (f !== THUMB ? 0.07 * Math.exp(-(((y - 0.853) / 0.009) ** 2)) : 0) +
          (flat ? 0.06 * smooth(0.388, 0.376, x) : 0.17 * smooth(0.55, 1, u));
      c.copy(skin);
      if (i >= nails) {
        const row = Math.floor((i - nails) / NAIL.across);
        c.r = lerp(c.r, 1, 0.28);
        c.g = lerp(c.g, 0.72, 0.18 + (row === NAIL.along - 1 ? 0.45 : 0));
        c.b = lerp(c.b, 0.62, 0.22 + (row === NAIL.along - 1 ? 0.4 : 0));
      } else {
        c.g *= 1 - red;
        c.b *= 1 - red;
      }
      if (dye) {
        // Worked in deepest at the finger ends and the knuckles, worn thin and blotched over the back of the hand, gone at the wrist.
        const blotch = 0.5 + 0.5 * Math.sin(x * 210 + 2.2 * Math.sin(z * 150 + y * 60)) * Math.sin(y * 190 + 1.7 * Math.sin(x * 130));
        const k = lerp(0.12, 0.95, smooth(0.885, 0.825, y)) * (1 - 0.42 * blotch * smooth(0.815, 0.86, y)) * smooth(0.915, 0.88, y);
        // A stain is on skin, and the skin still shows through it.
        c.setRGB(lerp(c.r, dye.r * (0.45 + c.r), k), lerp(c.g, dye.g * (0.45 + c.g), k), lerp(c.b, dye.b * (0.45 + c.b), k));
      }
      c.toArray(colour, v * 3);
    }
  }
  const attribute = (from: ArrayLike<number>): THREE.BufferAttribute => {
    const a = new Float32Array(from);
    if (S < 0) for (let i = 0; i < a.length; i += 3) a[i] = -a[i];
    return new THREE.BufferAttribute(a, 3);
  };
  if (S < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', attribute(position));
  g.setAttribute('normal', attribute(normal));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  const morphs = { position: [] as THREE.BufferAttribute[], normal: [] as THREE.BufferAttribute[] };
  /** The whole hand, with one digit moved. */
  const add = (f: number, move: (kind: 'position' | 'normal', i: number, rest: number) => number) => {
    for (const kind of ['position', 'normal'] as const) {
      const a = [...(kind === 'position' ? position : normal)];
      const from = first[f] * 3;
      const to = first[f + 1] * 3;
      for (let i = from; i < to; i++) a[i] = move(kind, i - from, a[i]);
      morphs[kind].push(attribute(a));
    }
  };
  for (let f = 0; f < 4; f++) add(f, (kind, i) => out[f][kind][i]);
  const aside = thumb(1);
  add(THUMB, (kind, i) => aside[kind][i]);
  for (let f = 0; f < 4; f++) add(f, (kind, i, rest) => rest + half[f][kind][i] - (rest + out[f][kind][i]) / 2);
  g.morphAttributes = morphs;
  return g;
}

/** Where a thumb goes when nothing is said about it: with the first two fingers, but shut if either of them is. */
export const easyThumb = (open: ArrayLike<number>): number => clamp(1.1 * Math.min(open[0], open[1]));

/** Once the first five say how far each finger and the thumb are out, this keeps the fingers their full length half way. */
export function fullLength(influences: number[]): void {
  for (let f = 0; f < 4; f++) {
    const k = clamp(influences[f]);
    influences[HALF + f] = 4 * k * (1 - k);
  }
}
/** How far each finger is out, and the thumb. */
export function setFingers(influences: number[], open: ArrayLike<number>, out: number): void {
  for (let f = 0; f < 4; f++) influences[f] = open[f];
  influences[THUMB] = out;
  fullLength(influences);
}
