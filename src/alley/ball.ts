/**
 * The ball in the alley, and working out how to strike it. Everything here is in the alley's own frame:
 * x to the left, y up from the floor, z toward the front wall, metres, with the middle of the floor at nought.
 */
export interface V3 {
  x: number;
  y: number;
  z: number;
}

/** Half the width, and how far the front wall is from the middle. The floor is forty feet by twenty. */
export const HALF = 3.05;
export const FRONT = 6.1;
export const BACK = -6.1;
export const TALL = 5.2;
/** The side walls come down in a slope to here at the open end. */
const LOW = 2.3;
export const R = 0.045;
/** A ball that meets the foot of the wall under this height is a butt: it rolls out dead. */
export const BUTT = 0.15;
/** Behind this it is out of play. */
export const DEEP = -10;

const G = 9.81;
const DRAG = 0.011;
export const STEP = 1 / 240;
const WALL = 0.84;
const FLOOR = 0.76;

export const sideTop = (z: number): number => (z > 1 ? TALL : LOW + (TALL - LOW) * Math.max(0, (z - BACK) / (1 - BACK)));

export type Touch = 'front' | 'side' | 'floor' | 'over';

/** One step on. Says what it touched, if anything. `dead` comes back true for a butt. */
export function step(p: V3, v: V3): Touch | null {
  const k = DRAG * Math.hypot(v.x, v.y, v.z) * STEP;
  v.x -= v.x * k;
  v.y -= v.y * k + G * STEP;
  v.z -= v.z * k;
  p.x += v.x * STEP;
  p.y += v.y * STEP;
  p.z += v.z * STEP;
  let what: Touch | null = null;
  if (p.y < R) {
    p.y = R;
    v.y = v.y < -0.5 ? -v.y * FLOOR : 0;
    const rub = v.y ? 0.9 : 1 - 1.2 * STEP;
    v.x *= rub;
    v.z *= rub;
    if (v.y) what = 'floor';
  }
  if (p.z > FRONT - R) {
    if (p.y > TALL) return 'over';
    p.z = FRONT - R;
    if (v.z > 0) {
      const dead = p.y < BUTT;
      v.z *= dead ? -0.22 : -WALL;
      v.x *= dead ? 0.3 : 0.94;
      v.y *= dead ? 0 : 0.92;
      what = 'front';
    }
  }
  if (Math.abs(p.x) > HALF - R && p.z > BACK && Math.abs(p.x) < HALF + 0.5) {
    if (p.y > sideTop(p.z)) return 'over';
    p.x = Math.sign(p.x) * (HALF - R);
    if (v.x * p.x > 0) {
      v.x *= -0.8;
      v.z *= 0.95;
      what = 'side';
    }
  }
  return what;
}

/** Where it will be, a hundredth of a second apart, up to its second bounce. */
export interface Path {
  n: number;
  /** x, y, z and how many times it has bounced since the front wall, or -1 before that. */
  at: Float32Array;
}
export const EACH = 0.0125;
const MOST = 420;
export const makePath = (): Path => ({ n: 0, at: new Float32Array(MOST * 4) });

const p: V3 = { x: 0, y: 0, z: 0 };
const v: V3 = { x: 0, y: 0, z: 0 };

/** `bounces` as in Path. */
export function foresee(from: V3, speed: V3, bounces: number, out: Path): void {
  Object.assign(p, { x: from.x, y: from.y, z: from.z });
  Object.assign(v, { x: speed.x, y: speed.y, z: speed.z });
  out.n = 0;
  for (let i = 0; i < MOST; i++) {
    out.at.set([p.x, p.y, p.z, bounces], i * 4);
    out.n = i + 1;
    for (let k = 0; k < 3; k++) {
      const hit = step(p, v);
      if (hit === 'over') return;
      if (hit === 'front' && bounces < 0) bounces = 0;
      else if (hit === 'floor' && (bounces < 0 || ++bounces > 1)) return;
    }
  }
}

/** The speed that carries it from `from` to meet the front wall `high` up at `across`, going `pace` metres a second along the floor. */
function toWall(from: V3, across: number, high: number, pace: number, out: V3): void {
  const dz = FRONT - R - from.z;
  const dx = across - from.x;
  const far = Math.hypot(dx, dz);
  // The air takes a little off it on the way.
  const t = (Math.exp(DRAG * far) - 1) / (DRAG * pace);
  out.x = (dx / far) * pace;
  out.z = (dz / far) * pace;
  out.y = (high - from.y + 0.5 * G * t * t) / t + DRAG * pace * 0.5 * Math.max(0, high - from.y);
}

/** Straight at the front wall, a given height up it. */
export function low(from: V3, across: number, high: number, pace: number, out: V3): void {
  let aim = high;
  toWall(from, across, aim, pace, out);
  for (let i = 0; i < 4; i++) {
    Object.assign(p, { x: from.x, y: from.y, z: from.z });
    Object.assign(v, { x: out.x, y: out.y, z: out.z });
    let got = 0;
    for (let k = 0; k < 700; k++) {
      const y = p.y;
      const hit = step(p, v);
      if (hit === 'front' || hit === 'over') {
        got = y;
        break;
      }
      // Came down short of it.
      if (hit === 'floor') {
        got = R - (FRONT - p.z) * 0.25;
        break;
      }
    }
    aim += high - got;
    toWall(from, across, aim, pace, out);
  }
}

/** Off the front wall so as to land at (x, z), struck at `pace`, or harder if it would otherwise have to go more than `top` up the wall. */
export function place(from: V3, x: number, z: number, pace: number, out: V3, top = 2.5): void {
  let high = 1.7;
  // As if the floor went on behind the wall.
  let across = from.x + (x - from.x) * ((FRONT - from.z) / (FRONT - from.z + FRONT - z));
  for (let i = 0; i < 16; i++) {
    toWall(from, across, high, pace, out);
    Object.assign(p, { x: from.x, y: from.y, z: from.z });
    Object.assign(v, { x: out.x, y: out.y, z: out.z });
    let front = false;
    for (let k = 0; k < 1200; k++) {
      const hit = step(p, v);
      if (hit === 'over') break;
      if (hit === 'front') front = true;
      if (hit === 'floor') break;
    }
    if (!front) {
      if (high < top) high += 0.8;
      else pace *= 1.12;
      continue;
    }
    high = Math.max(0.4, high + (p.z - z) * 0.22);
    if (high > top) {
      pace *= 1 + 0.22 * Math.min(0.5, high - top);
      high = top;
    }
    across = Math.min(HALF - 0.15, Math.max(0.15 - HALF, across + (x - p.x) * 0.4));
  }
  toWall(from, across, high, pace, out);
}
