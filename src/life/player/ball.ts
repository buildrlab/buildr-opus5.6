/**
 * Kicking, striking and carrying, laid over the keeper's ordinary walk.
 *
 * Each move is a handful of drawn poses joined by smooth curves, timed so that boot or ash is where the ball is at t = 0.
 * Whatever is left over when one move becomes another is eased away, so nothing jumps.
 */
import { rodAt } from '../../fish/rod';
import { strike } from '../../alley/palm';
import * as THREE from 'three';
import { settle } from '../steady';
import { SWEET, type Play } from '../../gaa/play';
import { hurleyGeometry } from '../../gaa/hurley';
import { MAKES } from '../../gaa/flight';
import { clamp, lerp, smooth } from '../rig';

/** One pose. The first ten are added to what the body is already doing; the rest are places to go, each with a weight. */
export const AT = {
  /** Hips: across, up, forward, then pitch, roll and turn. */
  hx: 0,
  hy: 1,
  hz: 2,
  pitch: 3,
  roll: 4,
  turn: 5,
  /** Shoulders against hips. */
  twist: 6,
  nod: 7,
  look: 8,
  curve: 9,
  /** Hands in body space, and how much they obey. */
  handL: 10,
  holdL: 13,
  handR: 14,
  holdR: 17,
  /** Kicking leg: weight, thigh, knee, out to the side (degrees), toes pointed (radians). */
  kick: 18,
  thigh: 19,
  knee: 20,
  wide: 21,
  point: 22,
  /** Feet put down somewhere: weight, then place, then heel lift. Left, then right. */
  footL: 23,
  tipL: 27,
  footR: 28,
  tipR: 32,
  /** Hurley: top of the grip, which way it runs, which way its face looks. */
  grip: 33,
  along: 36,
  face: 39,
  count: 42,
} as const;
const ADDED = 10;
const WEIGHTS: number[] = [AT.holdL, AT.holdR, AT.kick, AT.footL, AT.footR];

/** Moves that only a game has. */
const GAME: Play['move'][] = ['free', 'pass', 'tackle', 'block', 'pick'];

export type Key = readonly number[];

/** A smooth curve through rows of [time, ...values], written from `out[at]` on. */
export function curve(keys: readonly Key[], t: number, out: Float32Array, at: number): void {
  const n = keys.length;
  const width = keys[0].length - 1;
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b[0] - a[0];
  const u = clamp((t - a[0]) / h);
  const p = keys[Math.max(0, i - 1)];
  const q = keys[Math.min(n - 1, i + 2)];
  const u2 = u * u;
  const u3 = u2 * u;
  for (let k = 1; k <= width; k++) {
    const ma = i > 0 ? ((b[k] - p[k]) / (b[0] - p[0])) * h : 0;
    const mb = i < n - 2 ? ((q[k] - a[k]) / (q[0] - a[0])) * h : 0;
    out[at + k - 1] = (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * mb;
  }
}

/* Off the ground: hips and shoulders wind up against each other, the leg whips through from the hip, the opposite arm comes across. */
//                    time   across up    fwd    pitch  roll   turn   twist
export const KICK_BODY: Key[] = [
  [-0.6, 0, 0, 0, 0.06, 0, 0, 0],
  [-0.24, 0, -0.01, 0.0, 0.0, 0, -0.18, 0.2],
  [-0.11, 0.02, -0.035, -0.05, -0.1, 0.05, -0.5, 0.75],
  [0, 0.035, -0.035, -0.02, -0.1, 0.1, 0.12, 0.05],
  [0.09, 0.03, 0.0, 0.03, -0.02, 0.09, 0.42, -0.5],
  [0.2, 0.02, 0.015, 0.05, 0.08, 0.06, 0.5, -0.62],
  [0.42, 0, -0.01, 0.02, 0.08, 0.02, 0.18, -0.25],
  [0.68, 0, 0, 0, 0, 0, 0, 0],
];
//                    time   weight thigh knee wide point
const KICK_LEG: Key[] = [
  [-0.3, 0, -10, 30, 0, 0.1],
  [-0.19, 1, -30, 62, 8, 0.35],
  [-0.09, 1, -26, 106, 13, 0.55],
  [-0.035, 1, 12, 68, 9, 0.65],
  [0, 1, 37, 19, 3, 0.7],
  [0.055, 1, 62, 5, -3, 0.65],
  [0.15, 1, 92, 8, -8, 0.5],
  [0.28, 1, 82, 28, -6, 0.3],
  [0.44, 1, 44, 52, 0, 0.1],
  [0.6, 1, 14, 18, 0, 0],
  [0.68, 0, 6, 8, 0, 0],
];
export const KICK_ARMS: Key[] = [
  [-0.6, 0.32, 0.95, 0.12, 0, -0.32, 0.95, 0.12, 0],
  [-0.3, 0.42, 1.0, 0.0, 0.7, -0.34, 1.0, 0.18, 0.7],
  [-0.11, 0.66, 1.28, -0.16, 1, -0.4, 1.12, 0.26, 1],
  [0, 0.58, 1.24, 0.16, 1, -0.5, 1.08, -0.04, 1],
  [0.13, 0.2, 1.24, 0.42, 1, -0.52, 1.02, -0.34, 1],
  [0.32, 0.22, 1.12, 0.36, 1, -0.44, 0.96, -0.2, 1],
  [0.7, 0.3, 0.9, 0.12, 0, -0.32, 0.92, 0.08, 0],
];
/* From the hands: the same leg, met higher, with less of a wind-up. */
export const PUNT_BODY: Key[] = [
  [-0.42, 0, 0, 0, 0.1, 0, 0, 0],
  [-0.12, 0.02, -0.03, -0.04, -0.04, 0.04, -0.4, 0.5],
  [0, 0.03, -0.03, -0.03, -0.12, 0.08, 0.12, 0.0],
  [0.1, 0.03, 0.01, 0.02, -0.06, 0.08, 0.4, -0.45],
  [0.2, 0.02, 0.02, 0.04, 0.04, 0.05, 0.45, -0.55],
  [0.42, 0, 0, 0.02, 0.05, 0.02, 0.15, -0.2],
  [0.66, 0, 0, 0, 0, 0, 0, 0],
];
const PUNT_LEG: Key[] = [
  [-0.28, 0, -10, 30, 0, 0.1],
  [-0.18, 1, -26, 58, 6, 0.35],
  [-0.09, 1, -18, 100, 9, 0.5],
  [-0.035, 1, 30, 70, 6, 0.6],
  [0, 1, 61, 17, 2, 0.7],
  [0.055, 1, 86, 5, -3, 0.65],
  [0.15, 1, 106, 8, -8, 0.5],
  [0.28, 1, 88, 30, -6, 0.3],
  [0.44, 1, 44, 54, 0, 0.1],
  [0.6, 1, 14, 18, 0, 0],
  [0.68, 0, 6, 8, 0, 0],
];
export const PUNT_ARMS: Key[] = [
  [-0.42, 0.12, 1.08, 0.36, 1, -0.13, 1.08, 0.36, 1],
  [-0.22, 0.14, 0.98, 0.44, 1, -0.14, 0.94, 0.48, 1],
  [-0.1, 0.5, 1.12, 0.14, 1, -0.2, 0.92, 0.46, 1],
  [0, 0.6, 1.22, 0.14, 1, -0.38, 0.98, 0.18, 1],
  [0.13, 0.24, 1.26, 0.42, 1, -0.5, 1.02, -0.26, 1],
  [0.32, 0.24, 1.12, 0.36, 1, -0.44, 0.96, -0.16, 1],
  [0.68, 0.14, 1.06, 0.3, 0, -0.3, 0.92, 0.08, 0],
];

/* The hurley. Up behind the right shoulder, down and through the ball at arm's length, and round over the left. */
//                    time   grip              along               face
const SWING_ASH: Key[] = [
  [-0.5, -0.2, 1.0, 0.28, -0.1, 0.6, 0.79, 0.6, 0.6, -0.4],
  [-0.25, -0.32, 1.27, 0.03, -0.3, 0.87, -0.39, 0.2, 0.3, 0.9],
  [-0.12, -0.27, 1.13, 0.2, -0.93, 0.22, -0.12, 0.1, -0.2, 1],
  [-0.05, -0.12, 1.02, 0.33, -0.66, -0.42, 0.62, 0.75, -0.1, 0.75],
  [0, 0.02, 1.0, 0.36, 0.15, -0.5, 0.853, 1, 0, -0.15],
  [0.06, 0.2, 1.07, 0.34, 0.88, -0.1, 0.46, 0.5, 0.1, -0.86],
  [0.14, 0.3, 1.24, 0.2, 0.72, 0.66, -0.12, 0.2, -0.2, -0.95],
  [0.28, 0.27, 1.37, 0.06, 0.12, 0.6, -0.79, -0.4, -0.7, -0.6],
  [0.5, 0.12, 1.2, 0.24, 0.35, 0.85, 0.1, 0.2, 0, -0.9],
  [0.85, -0.18, 0.98, 0.28, -0.05, 0.62, 0.78, 0.3, 0.7, -0.5],
];
export const SWING_BODY: Key[] = [
  [-0.5, 0, 0, 0, 0.08, 0, 0, 0],
  [-0.25, -0.06, -0.03, 0, 0.1, -0.03, -0.3, -0.55],
  [-0.12, -0.01, -0.06, 0.02, 0.2, 0, -0.12, -0.45],
  [0, 0.06, -0.07, 0.03, 0.24, 0.02, 0.2, 0.05],
  [0.1, 0.09, -0.05, 0.02, 0.18, 0.02, 0.45, 0.55],
  [0.28, 0.09, -0.02, 0, 0.06, 0, 0.62, 0.8],
  [0.55, 0.05, 0, 0, 0.03, 0, 0.4, 0.3],
  [0.85, 0, 0, 0, 0, 0, 0, 0],
];
/** Bend, roll the ball back on to the hurley and flick it up, then swing. */
const LIFT_ASH: Key[] = [
  [-0.98, -0.06, 0.8, 0.4, 0.2, -0.76, 0.62, 1, 0, -0.3],
  [-0.76, 0.0, 0.53, 0.43, 0.18, -0.62, 0.765, 0.5, 0.8, 0.5],
  [-0.66, -0.01, 0.55, 0.4, 0.2, -0.64, 0.74, 0.1, 0.8, 0.6],
  [-0.55, -0.05, 0.82, 0.36, 0.2, -0.05, 0.98, 0, 1, 0.1],
  [-0.4, -0.18, 1.08, 0.22, 0.0, 0.75, 0.66, 0.1, 0.6, -0.6],
  ...SWING_ASH.slice(1),
];
const LIFT_BODY: Key[] = [
  [-0.98, 0, -0.04, 0, 0.24, 0, 0, 0],
  [-0.76, 0, -0.2, -0.04, 0.78, 0, 0.05, 0],
  [-0.64, 0, -0.19, -0.04, 0.74, 0, 0.05, 0],
  [-0.5, 0, -0.08, -0.01, 0.36, 0, 0, 0],
  ...SWING_BODY.slice(1),
];
/** A sideline ball: a chip shot with the whole body, taking the least turf with it. */
const CUT_ASH: Key[] = [
  [-0.5, -0.06, 0.8, 0.4, 0.2, -0.76, 0.62, 1, 0, -0.3],
  [-0.24, -0.34, 1.16, 0.1, -0.55, 0.8, -0.2, 0.3, 0.4, 0.85],
  [-0.12, -0.24, 0.98, 0.26, -0.96, -0.1, 0.24, 0.3, -0.3, 0.9],
  [-0.05, -0.1, 0.74, 0.38, -0.62, -0.66, 0.42, 0.8, -0.3, 0.6],
  [0, 0.02, 0.6, 0.42, 0.15, -0.71, 0.685, 1, 0.25, 0],
  [0.06, 0.18, 0.72, 0.42, 0.8, -0.34, 0.5, 0.55, 0.3, -0.75],
  [0.16, 0.33, 1.08, 0.26, 0.78, 0.6, 0.18, 0.1, 0.1, -1],
  [0.32, 0.3, 1.34, 0.1, 0.2, 0.86, -0.46, -0.2, -0.4, -0.9],
  [0.55, 0.12, 1.2, 0.24, 0.35, 0.85, 0.1, 0.2, 0, -0.9],
  [0.9, -0.18, 0.98, 0.28, -0.05, 0.62, 0.78, 0.3, 0.7, -0.5],
];
const CUT_BODY: Key[] = [
  [-0.5, 0, -0.04, 0, 0.24, 0, 0, 0],
  [-0.24, -0.07, -0.06, 0, 0.26, -0.03, -0.35, -0.6],
  [-0.1, 0, -0.14, -0.03, 0.5, 0, -0.1, -0.4],
  [0, 0.05, -0.17, -0.04, 0.6, 0.02, 0.2, 0],
  [0.1, 0.08, -0.12, -0.02, 0.46, 0.02, 0.45, 0.5],
  [0.32, 0.09, -0.02, 0, 0.12, 0, 0.62, 0.8],
  [0.55, 0.05, 0, 0, 0.03, 0, 0.4, 0.3],
  [0.9, 0, 0, 0, 0, 0, 0, 0],
];
/* Road bowling. The arm goes up, right round behind and through by the hip, off a leap at the end of the run. */
//                    time   across up    fwd    pitch  roll   turn   twist
const BOWL_BODY: Key[] = [
  [-1.0, 0, 0, 0, 0.05, 0, 0, 0],
  [-0.5, 0, 0.02, 0, 0.0, 0, 0, -0.1],
  [-0.3, 0, 0.17, 0, -0.14, 0.03, -0.35, -0.45],
  [-0.12, 0, 0.05, 0.02, 0.1, 0.05, -0.3, -0.5],
  [0, 0.02, -0.1, 0.05, 0.42, 0.08, 0.05, 0.05],
  [0.12, 0.02, -0.1, 0.06, 0.46, 0.06, 0.25, 0.4],
  [0.35, 0, -0.03, 0.03, 0.2, 0.02, 0.2, 0.3],
  [0.8, 0, 0, 0, 0, 0, 0, 0],
];
//                    time   left hand, weight          right hand, weight
const BOWL_ARMS: Key[] = [
  [-1.0, 0.1, 1.12, 0.36, 1, -0.12, 1.12, 0.36, 1],
  [-0.5, 0.2, 1.22, 0.42, 1, -0.18, 1.34, 0.4, 1],
  [-0.36, 0.42, 1.32, 0.4, 1, -0.26, 1.86, 0.16, 1],
  [-0.23, 0.5, 1.3, 0.34, 1, -0.36, 1.66, -0.4, 1],
  [-0.12, 0.52, 1.2, 0.3, 1, -0.36, 1.02, -0.6, 1],
  [-0.04, 0.52, 1.08, 0.1, 1, -0.31, 0.66, -0.2, 1],
  [0, 0.5, 1.02, -0.02, 1, -0.28, 0.6, 0.2, 1],
  [0.08, 0.5, 0.98, -0.16, 1, -0.2, 0.96, 0.62, 1],
  [0.2, 0.48, 0.96, -0.2, 1, -0.1, 1.5, 0.5, 1],
  [0.45, 0.4, 0.94, -0.06, 1, -0.1, 1.42, 0.38, 1],
  [0.85, 0.3, 0.9, 0.08, 0, -0.28, 0.95, 0.12, 0],
];
const CARRY_ASH = [-0.24, 0.97, 0.3, 0.2, 0.1, 0.97, 0, 1, -0.1];
const LOW_ASH = [-0.06, 0.8, 0.4, 0.2, -0.76, 0.62, 1, 0, -0.3];
const HIGH_ASH = [-0.24, 1.12, 0.16, -0.2, 0.9, 0.2, 0.3, 0.2, -0.9];

/* In a game. Trailed while running without the ball, stretched for a ball on somebody else's stick, and up in front of a swing. */
const TRAIL_ASH = [-0.27, 0.98, 0.06, 0.12, -0.3, 0.95, 1, 0.1, 0];
const REACH_ASH = [-0.12, 0.95, 0.5, 0.12, -0.42, 0.9, 1, 0, -0.1];
const BLOCK_ASH = [-0.14, 1.36, 0.42, 0.25, 0.9, 0.36, 0, -0.3, 1];

/** The hurley in a game, nine numbers from `out[at]` on: grip, along, face. Returns 0..1, how much the left hand is on it too. */
export function stick(move: Play['move'], t: number, load: number, out: Float32Array, at: number): number {
  let a: readonly number[] = TRAIL_ASH;
  let b: readonly number[] = TRAIL_ASH;
  let k = 0;
  let both = 0;
  if (move === 'swing') {
    curve(SWING_ASH, t, out, at);
    return smooth(-0.34, -0.2, t);
  }
  if (move === 'carry' || move === 'pass') {
    a = CARRY_ASH;
    b = HIGH_ASH;
    k = load * 0.8;
  } else if (move === 'tackle') {
    b = REACH_ASH;
    k = smooth(0, 0.12, t) * (1 - smooth(0.25, 0.5, t));
  } else if (move === 'block') {
    b = BLOCK_ASH;
    both = k = smooth(0, 0.12, t) * (1 - smooth(0.4, 0.65, t));
  } else if (move === 'pick') {
    b = LOW_ASH;
    k = smooth(0, 0.14, t) * (1 - smooth(0.18, 0.4, t));
  }
  for (let i = 0; i < 9; i++) out[at + i] = lerp(a[i], b[i], k);
  return both;
}

const g = new THREE.Vector3();
const d = new THREE.Vector3();
const f = new THREE.Vector3();
const x = new THREE.Vector3();
const m = new THREE.Matrix4();

export interface Frame {
  toLocal(w: THREE.Vector3, out: THREE.Vector3): THREE.Vector3;
  toWorld(l: THREE.Vector3, out: THREE.Vector3): THREE.Vector3;
  ground(x: number, z: number): number;
  /** Metres a second. */
  speed: number;
  /** 0..1 through the stride, left foot first. */
  phase: number;
}

export class BallPlay {
  /** The pose to lay over the walk. See AT. */
  readonly pose = new Float32Array(AT.count);
  on = false;
  private want = new Float32Array(AT.count);
  private slack = new Float32Array(AT.count);
  private move: string | null = null;
  private hurley: THREE.Mesh;
  private planted = new THREE.Vector3();
  private time = 0;
  private solo = -1;
  private taps = 0;
  private soloWait = 0.8;
  private lastPhase = 0;
  private atHand = 0;

  constructor(
    root: THREE.Object3D,
    shadows: boolean,
    private onSolo: (at: THREE.Vector3) => void,
  ) {
    this.hurley = new THREE.Mesh(hurleyGeometry(), settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
    this.hurley.castShadow = shadows;
    this.hurley.visible = false;
    this.hurley.frustumCulled = false;
    root.add(this.hurley);
  }

  update(dt: number, play: Play | null, frame: Frame): void {
    const { want, pose, slack } = this;
    this.time += dt;
    const move = play ? `${play.sport} ${play.move}` : null;
    // Everything stays where it was unless this move has a use for it.
    want.set(pose);
    want.fill(0, 0, ADDED);
    for (const i of WEIGHTS) want[i] = 0;
    if (play) this.draw(play, frame, dt);
    if (move !== this.move) {
      this.move = move;
      for (let i = 0; i < AT.count; i++) slack[i] = pose[i] - want[i];
    }
    // Quick for a blow already on its way, gentler for settling back.
    const quick = play && play.t < 0 && play.move !== 'address' && play.move !== 'carry' ? 17 : 8;
    const fade = Math.exp(-quick * dt);
    let any = 0;
    for (let i = 0; i < AT.count; i++) {
      slack[i] *= fade;
      pose[i] = want[i] + slack[i];
      if (i < ADDED || WEIGHTS.includes(i)) any = Math.max(any, Math.abs(pose[i]));
    }
    this.on = play !== null || any > 0.004;
    this.placeHurley(play);
    if (play) this.placeBall(play, frame);
  }

  private hands(l: number[], r: number[], wl = 1, wr = 1): void {
    const { want } = this;
    want.set(l, AT.handL);
    want.set(r, AT.handR);
    want[AT.holdL] = wl;
    want[AT.holdR] = wr;
  }
  private feet(lx: number, lz: number, rx: number, rz: number, tipL = 0, tipR = 0, lift = 0): void {
    const { want } = this;
    want.set([1, lx, lift, lz], AT.footL);
    want[AT.tipL] = tipL;
    want.set([1, rx, 0, rz], AT.footR);
    want[AT.tipR] = tipR;
  }
  private ash(a: readonly number[], b: readonly number[] = a, k = 0): void {
    for (let i = 0; i < 9; i++) this.want[AT.grip + i] = lerp(a[i], b[i], k);
  }
  /** Right hand at the top, left just below it. */
  private grasp(): void {
    const w = this.want;
    g.fromArray(w, AT.grip);
    d.fromArray(w, AT.along).normalize();
    x.copy(g).addScaledVector(d, 0.035).toArray(w, AT.handR);
    x.copy(g).addScaledVector(d, 0.16).toArray(w, AT.handL);
    w[AT.holdL] = w[AT.holdR] = 1;
  }

  /** Whether her feet are placed on the island itself, and not on a board or over a wall. */
  grounded = true;
  private draw(play: Play, frame: Frame, dt: number): void {
    this.grounded = play.move !== 'dance' && play.move !== 'vault';
    const w = this.want;
    const { t, load, power } = play;
    const breath = Math.sin(this.time * 1.9);
    const big = 0.72 + 0.28 * power;
    if (play.sport === 'hurling' && GAME.includes(play.move)) {
      const both = stick(play.move, t, 0, w, AT.grip);
      const on = play.move === 'free' ? 0 : smooth(0, 0.12, t) * (1 - smooth(0.25, 0.5, t));
      if (both > 0.01) {
        this.grasp();
        w[AT.holdL] = both;
      } else this.oneHand();
      if (play.move === 'pass') {
        // Up off the left palm.
        const hit = smooth(-0.08, 0.02, t);
        x.set(0.14, lerp(1.02, 1.3, hit), lerp(0.42, 0.56, hit)).toArray(w, AT.handL);
        w[AT.holdL] = smooth(-0.16, -0.1, t) * (1 - smooth(0.16, 0.36, t));
      } else {
        w[AT.pitch] = (play.move === 'pick' ? 0.8 : play.move === 'tackle' ? 0.35 : 0) * on;
        w[AT.hy] = (play.move === 'pick' ? -0.2 : 0) * on;
      }
      return;
    }
    switch (play.move) {
      case 'address': {
        this.solo = -1;
        w[AT.hy] = -0.03 - 0.03 * load + 0.004 * breath;
        w[AT.pitch] = 0.06 + 0.09 * load;
        w[AT.nod] = 0.2;
        if (play.sport === 'football') {
          // Weight on the back foot, eyes on the ball, ready to go.
          w[AT.hz] = -0.03 - 0.06 * load;
          this.feet(0.1, 0.12 + 0.05 * load, -0.12, -0.16, 0, 0.15 + 0.25 * load);
          this.hands([0.34, 0.9 + 0.05 * load, 0.06 - 0.12 * load], [-0.34, 0.9 + 0.05 * load, 0.1 + 0.08 * load]);
          return;
        }
        w[AT.pitch] += 0.18;
        w[AT.look] = 0.75 * smooth(-0.3, 0.6, Math.sin(this.time * 0.9)) * (1 - load);
        w[AT.twist] = -0.12 * load;
        this.ash(LOW_ASH, HIGH_ASH, load * 0.22);
        w[AT.grip + 1] += 0.008 * breath;
        this.grasp();
        this.feet(0.2, 0.02, -0.2, 0.0);
        return;
      }
      case 'carry':
        this.carry(play, frame, dt);
        return;
      case 'kick':
      case 'punt': {
        const kick = play.move === 'kick';
        curve(kick ? KICK_BODY : PUNT_BODY, t, w, AT.hx);
        curve(kick ? KICK_ARMS : PUNT_ARMS, t, w, AT.handL);
        curve(kick ? KICK_LEG : PUNT_LEG, t, w, AT.kick);
        for (const i of WEIGHTS) w[i] = clamp(w[i]);
        if (t > 0) w[AT.thigh] *= lerp(1, big, smooth(0, 0.12, t));
        w[AT.nod] = 0.42 * (1 - smooth(0.05, 0.3, t));
        // The standing foot comes down beside the ball and stays there while the leg goes through.
        if (t < -0.085) {
          if (kick) {
            frame.toLocal(play.ball, x);
            x.x += 0.215;
            x.z -= 0.33;
          } else x.set(0.105, 0, 0.18 + frame.speed * 0.1);
          x.y = 0;
          frame.toWorld(x, this.planted);
          this.planted.y = frame.ground(this.planted.x, this.planted.z);
        }
        frame.toLocal(this.planted, x);
        const down = smooth(-0.24, -0.09, t);
        w[AT.footL] = down * (1 - smooth(0.3, 0.5, t));
        w[AT.footL + 1] = x.x;
        w[AT.footL + 2] = x.y + 0.09 * Math.sin(Math.PI * down) * (t < 0 ? 1 : 0);
        w[AT.footL + 3] = x.z;
        // Up on the toes as the leg carries her on.
        w[AT.tipL] = -0.22 * (1 - smooth(-0.12, -0.06, t)) + 0.6 * smooth(0.02, 0.2, t);
        return;
      }
      case 'swing':
      case 'lift':
      case 'cut': {
        const [ash, body] =
          play.move === 'swing' ? [SWING_ASH, SWING_BODY] : play.move === 'lift' ? [LIFT_ASH, LIFT_BODY] : [CUT_ASH, CUT_BODY];
        curve(body, t, w, AT.hx);
        curve(ash, t, w, AT.grip);
        this.grasp();
        if (play.move === 'swing' && t < -0.2) {
          // The left hand throws the ball up, then joins the other on the handle.
          const k = smooth(-0.34, -0.2, t);
          const up = smooth(-0.5, -0.38, t);
          x.set(0.16, 1.02 + 0.2 * up, 0.46);
          for (let i = 0; i < 3; i++) w[AT.handL + i] = lerp(x.getComponent(i), w[AT.handL + i], k);
        }
        w[AT.nod] = 0.4 * (1 - smooth(0.02, 0.2, t));
        w[AT.look] = 1.1 * smooth(0.04, 0.3, t);
        // A step towards the target, and up on the back toe as she comes round.
        const step = smooth(-0.3, -0.12, t);
        const still = frame.speed < 1.2 ? 1 : 0;
        const stay = still * (1 - smooth(0.6, 0.85, t));
        this.feet(lerp(0.2, 0.38, step), 0.04, -0.2, 0.0, 0, 0.75 * smooth(0.02, 0.25, t), 0.06 * Math.sin(Math.PI * step));
        w[AT.footL] = stay;
        w[AT.footR] = stay;
        return;
      }
      case 'fish': {
        // Feet apart on the rock, and her weight back against the pull.
        rodAt(power, clamp(t, -1, 1), g, d);
        const k = load * load;
        w[AT.hy] = -0.03 - 0.07 * k + 0.004 * breath;
        w[AT.hz] = -0.05 - 0.13 * k;
        w[AT.pitch] = 0.03 - 0.24 * k;
        w[AT.twist] = 0.16 * t;
        w[AT.nod] = 0.05 + 0.2 * k;
        x.copy(g).addScaledVector(d, -0.04).toArray(w, AT.handL);
        x.copy(g).addScaledVector(d, 0.3).toArray(w, AT.handR);
        w[AT.holdL] = w[AT.holdR] = 1;
        this.feet(0.15, 0.2, -0.17, -0.13, 0, 0.1 * k);
        return;
      }
      case 'palm': {
        // The open hand: drawn back past the shoulder, through the ball wherever it is, and across her.
        const still = 1 - smooth(0.4, 1.6, frame.speed);
        frame.toLocal(play.ball, x);
        const P = strike(t, load > 0 ? 1 : -1, x.x, x.y, x.z, power, still);
        const sway = Math.sin(this.time * 3.4);
        w[AT.hy] = -P.drop - P.ready * (0.085 + 0.012 * Math.abs(sway));
        w[AT.hx] = 0.03 * sway * P.ready;
        w[AT.hz] = 0.05 * P.hit - 0.04 * P.ready;
        w[AT.pitch] = P.pitch + 0.22 * P.ready;
        w[AT.twist] = P.twist;
        w[AT.turn] = P.turn;
        w[AT.nod] = -0.12 * P.ready - 0.4 * P.pitch;
        const l = load > 0;
        for (let i = 0; i < 3; i++) {
          w[AT.handL + i] = l ? P.hand[i] : P.other[i];
          w[AT.handR + i] = l ? P.other[i] : P.hand[i];
        }
        w[AT.holdL] = l ? P.hit : P.off;
        w[AT.holdR] = l ? P.off : P.hit;
        if (P.ready > 0.01 && P.hit < 0.01) this.hands([0.27, 0.98, 0.32], [-0.27, 0.98, 0.32], P.ready, P.ready);
        // The foot across from the hand goes out in front.
        const ahead = 0.04 + P.step;
        const behind = -0.04 - 0.12 * P.hit;
        this.feet(lerp(0.2, 0.17, P.hit), l ? behind : ahead, lerp(-0.2, -0.17, P.hit), l ? ahead : behind, l ? 0.5 * P.hit : 0.1, l ? 0.1 : 0.5 * P.hit);
        w[AT.footL] = w[AT.footR] = Math.max(P.hit, P.ready) * still;
        return;
      }
      case 'show': {
        const up = smooth(0, 0.5, t);
        const wide = lerp(0.13, 0.32, load);
        w[AT.pitch] = -0.05 - 0.12 * load * up;
        w[AT.nod] = 0.22 - 0.2 * smooth(0.9, 1.5, t);
        w[AT.hy] = -0.01 + 0.004 * breath;
        this.hands([wide, lerp(0.8, 1.14, up), 0.36], [-wide, lerp(0.8, 1.17, up), 0.36], 1, 1);
        this.feet(0.12, 0.04, -0.12, -0.02);
        return;
      }
      case 'dance': {
        // Arms down, back straight, and everything from the knee down going like the clappers.
        const lift = Math.abs(Math.sin(Math.PI * power));
        const go = smooth(-0.02, 0.07, t) * (1 - smooth(0.2, 0.34, t));
        const snap = smooth(0.04, 0.12, t) * (1 - smooth(0.14, 0.27, t));
        // Up on her toes, so the hips ride high and the knees are all but straight.
        w[AT.hy] = 0.05 + 0.045 * lift;
        w[AT.pitch] = -0.05;
        w[AT.nod] = -0.06;
        this.hands([0.235, 0.86, 0.0], [-0.235, 0.86, 0.0]);
        // Turned out, one heel to the other instep, and up on the balls of her feet.
        const up = 0.03 + 0.05 * lift;
        let [lx, ly, lz, lt] = [0.05, up, 0.13, 0.55];
        let [rx, ry, rz, rt] = [-0.07, up, -0.07, 0.55];
        switch (load) {
          case 1:
            // The left foot cuts up across the other knee, and is kicked out in front.
            [lx, ly, lz] = [lerp(lx, lerp(-0.1, 0.1, snap), go), lerp(ly, lerp(0.5, 0.92, snap), go), lerp(lz, lerp(0.2, 0.72, snap), go)];
            lt = lerp(lt, 0.9, go);
            w[AT.hy] += 0.1 * go;
            ry += 0.1 * go;
            break;
          case 2:
            [rx, ry, rz] = [lerp(rx, lerp(0.1, -0.1, snap), go), lerp(ry, lerp(0.5, 0.92, snap), go), lerp(rz, lerp(0.2, 0.72, snap), go)];
            rt = lerp(rt, 0.9, go);
            w[AT.hy] += 0.1 * go;
            ly += 0.1 * go;
            break;
          case 3: {
            // Straight up, heels tucked under her.
            const air = Math.sin(Math.PI * clamp(t / 0.36));
            w[AT.hy] += 0.34 * air;
            [lx, ly, lz] = [0.07 - 0.16 * air, up + 0.5 * air, lerp(lz, -0.16, air)];
            [rx, ry, rz] = [-0.07 + 0.16 * air, up + 0.42 * air, lerp(rz, 0.1, air)];
            lt = rt = 0.55 + 0.5 * air;
            break;
          }
          case 4: {
            // Down on both, hard.
            const hard = smooth(-0.02, 0.03, t) * (1 - smooth(0.12, 0.3, t));
            w[AT.hy] -= 0.13 * hard;
            const k = t < 0.05 ? 0.2 * (1 - smooth(0, 0.05, t)) : 0;
            [lx, ly, lz] = [lerp(lx, 0.13, hard), k, lerp(lz, 0.05, hard)];
            [rx, ry, rz] = [lerp(rx, -0.13, hard), k, lerp(rz, 0.02, hard)];
            lt = rt = 0.55 * (1 - hard);
            break;
          }
        }
        w.set([1, lx, ly, lz], AT.footL);
        w[AT.tipL] = lt;
        w.set([1, rx, ry, rz], AT.footR);
        w[AT.tipR] = rt;
        return;
      }
      case 'vault': {
        // The right hand goes down on the wall, and both legs swing over to the left of it.
        const on = smooth(0.02, 0.2, t) * (1 - smooth(0.62, 0.8, t));
        const tuck = smooth(0.05, 0.35, t) * (1 - smooth(0.68, 0.98, t));
        frame.toLocal(play.ball, x);
        this.hands([0.55, 1.28, 0.05], [-0.34, x.y + 0.05, clamp(x.z, -0.5, 0.6)], tuck, on);
        w[AT.roll] = 0.42 * tuck;
        w[AT.pitch] = 0.3 * tuck;
        w[AT.turn] = -0.25 * tuck;
        w[AT.nod] = -0.15 * tuck;
        w[AT.hx] = 0.12 * tuck;
        const swing = lerp(-0.3, 0.45, smooth(0.2, 0.85, t));
        w.set([tuck, 0.52, 0.5, swing + 0.12], AT.footL);
        w[AT.tipL] = 0.4;
        w.set([tuck, 0.34, 0.42, swing - 0.12], AT.footR);
        w[AT.tipR] = 0.5;
        return;
      }
      case 'bowl': {
        curve(BOWL_BODY, t, w, AT.hx);
        curve(BOWL_ARMS, t, w, AT.handL);
        for (const i of WEIGHTS) w[i] = clamp(w[i]);
        // Drawn back a little further, the harder it is to be thrown.
        w[AT.pitch] += 0.12 * load * (t < -0.5 ? 1 : 0);
        w[AT.nod] = -0.1 + 0.25 * smooth(-0.2, 0, t) * (1 - smooth(0.1, 0.4, t));
        return;
      }
      case 'free':
        return;
      case 'pass': {
        // Held out on the left palm and struck with the right fist.
        const on = smooth(-0.2, -0.1, t) * (1 - smooth(0.16, 0.36, t));
        const hit = smooth(-0.08, 0.02, t);
        this.hands([0.1, 1.12, 0.36], [lerp(-0.3, -0.02, hit), lerp(0.95, 1.2, hit), lerp(-0.12, 0.52, hit)], on, on);
        w[AT.twist] = lerp(-0.25, 0.35, hit) * on;
        return;
      }
      case 'tackle': {
        const on = smooth(0, 0.12, t) * (1 - smooth(0.25, 0.5, t));
        this.hands([0.13, 1.06, 0.62], [-0.13, 1.06, 0.62], on, on);
        w[AT.pitch] = 0.3 * on;
        w[AT.hy] = -0.06 * on;
        return;
      }
      case 'block': {
        const on = smooth(0, 0.12, t) * (1 - smooth(0.4, 0.65, t));
        this.hands([0.12, 1.92, 0.26], [-0.12, 1.92, 0.26], on, on);
        w[AT.hy] = 0.12 * on;
        w[AT.nod] = -0.2 * on;
        return;
      }
      case 'pick': {
        const on = smooth(0, 0.14, t) * (1 - smooth(0.18, 0.4, t));
        w[AT.pitch] = 0.85 * on;
        w[AT.hy] = -0.24 * on;
        w[AT.hz] = -0.06 * on;
        this.hands([0.12, 0.3, 0.52], [-0.12, 0.3, 0.52], on, on);
        return;
      }
      case 'keep': {
        // Low, wide and never quite still, more so as the taker comes in.
        const hop = Math.abs(Math.sin(this.time * 4.6)) * (0.35 + 0.65 * load);
        const lean = Math.sin(this.time * 2.3) * (0.4 + 0.6 * load);
        w[AT.hy] = -0.13 - 0.05 * load + 0.025 * hop;
        w[AT.hx] = 0.035 * lean;
        w[AT.hz] = -0.05;
        w[AT.pitch] = 0.3 + 0.08 * load;
        w[AT.nod] = -0.12;
        this.feet(0.25, 0.03, -0.25, 0.03, 0.12 + 0.2 * hop, 0.12 + 0.2 * hop);
        const y = 0.98 + 0.05 * hop + 0.08 * load;
        this.hands([0.46 + 0.03 * lean, y, 0.36], [-0.46 + 0.03 * lean, y, 0.36]);
        if (play.sport === 'hurling') {
          this.ash([-0.4 + 0.03 * lean, y, 0.34, -0.25, 0.62, 0.6, 0.3, -0.5, 0.8]);
          this.oneHand();
        }
        return;
      }
      case 'dive': {
        // Long as she can make herself: both hands beyond the head, the lower leg straight and the upper one drawn up.
        const s = Math.sign(play.lean ?? 0) || 1;
        const k = play.load;
        w[AT.hy] = 0.05 * k;
        w[AT.pitch] = 0.1;
        w[AT.curve] = -0.1 * k;
        w[AT.roll] = -0.12 * s * k;
        w[AT.nod] = -0.25 * k;
        this.hands([0.14, lerp(1.2, 1.93, k), lerp(0.36, 0.14, k)], [-0.14, lerp(1.2, 1.93, k), lerp(0.36, 0.14, k)]);
        if (play.sport === 'hurling') {
          // The stick goes ahead of her, held well down it.
          this.ash([-0.12, lerp(1.02, 1.34, k), lerp(0.34, 0.2, k), 0.06, lerp(0.6, 1, k), lerp(0.6, 0.08, k), 0, -0.1, 1]);
          this.oneHand();
        }
        // The one underneath is on the side she goes to.
        const bend = 0.3 * k;
        this.feet(0.1, s > 0 ? 0.16 * k : -0.04, -0.1, s > 0 ? -0.04 : 0.16 * k, 0.7 * k, 0.7 * k);
        w[(s > 0 ? AT.footL : AT.footR) + 2] = bend;
        return;
      }
      case 'cheer': {
        const up = smooth(0, 0.25, t) * (1 - smooth(1.5, 2.0, t));
        const pump = Math.sin(t * 11) * 0.07 * up;
        w[AT.curve] = -0.12 * up;
        w[AT.nod] = -0.25 * up;
        w[AT.hy] = 0.02 * up + pump * 0.15;
        if (play.sport === 'football') this.hands([0.34, 1.74 + pump, 0.12], [-0.34, 1.74 - pump, 0.12], up, up);
        else {
          this.hands([0.36, 1.6 + pump, 0.18], [0, 0, 0], up, 1);
          this.ash([...CARRY_ASH], [-0.3, 1.62 + pump, 0.14, -0.15, 0.95, 0.1, 0.2, 0, 1], up);
          this.oneHand();
        }
        return;
      }
      case 'rue': {
        const k = smooth(0.05, 0.4, t) * (1 - smooth(1.4, 1.9, t));
        w[AT.curve] = 0.1 * k;
        w[AT.nod] = 0.35 * k;
        if (play.sport === 'football') this.hands([0.15, 1.7, 0.06], [-0.15, 1.7, 0.06], k, k);
        else {
          this.ash(CARRY_ASH, [-0.27, 0.9, 0.16, -0.1, -0.88, 0.46, 1, 0, 0], smooth(0, 0.5, t));
          this.oneHand();
          this.hands([0.15, 1.7, 0.06], [w[AT.handR], w[AT.handR + 1], w[AT.handR + 2]], k, 1);
        }
        return;
      }
    }
  }

  private oneHand(): void {
    const w = this.want;
    g.fromArray(w, AT.grip);
    d.fromArray(w, AT.along).normalize();
    x.copy(g).addScaledVector(d, 0.06).toArray(w, AT.handR);
    w[AT.holdR] = 1;
  }

  /** On the run: the football in both hands, toe-tapped every few strides; the sliotar balanced on the hurley. */
  private carry(play: Play, frame: Frame, dt: number): void {
    const w = this.want;
    const v = frame.speed;
    const bob = Math.sin(frame.phase * Math.PI * 4) * 0.014 * clamp(v / 3);
    const { load } = play;
    w[AT.nod] = 0.08;
    if (play.sport === 'hurling') {
      if (play.taps !== undefined && play.taps !== this.taps) {
        this.taps = play.taps;
        if (load < 0.05) this.solo = 0;
      }
      if (this.solo >= 0 && ((this.solo += dt / 0.56) >= 1 || load > 0.05)) this.solo = -1;
      this.ash(CARRY_ASH, HIGH_ASH, load * 0.8);
      w[AT.grip + 1] += bob * 0.6;
      this.oneHand();
      this.hands([0.16, 1.0, 0.46], [w[AT.handR], w[AT.handR + 1], w[AT.handR + 2]], load, 1);
      return;
    }
    // In a game she taps it when told to, not when she feels like it.
    if (play.taps !== undefined && play.taps !== this.taps) {
      this.taps = play.taps;
      if (load < 0.05) this.solo = 0;
    }
    // Start a toe-tap as the right foot leaves the ground.
    const right = (frame.phase + 0.5) % 1;
    this.soloWait -= dt;
    if (play.taps === undefined && this.solo < 0 && this.soloWait < 0 && v > 2.4 && load < 0.05 && this.lastPhase < 0.42 && right >= 0.42) this.solo = 0;
    this.lastPhase = right;
    if (this.solo >= 0) {
      const was = this.solo;
      this.solo += dt / 0.56;
      if (was < 0.5 && this.solo >= 0.5) this.onSolo(play.hold);
      if (this.solo >= 1 || load > 0.05) {
        this.solo = -1;
        this.soloWait = 1.5;
      }
    }
    const k = this.solo < 0 ? 0 : Math.sin(Math.PI * clamp(this.solo));
    const y = 1.1 + bob;
    this.hands([0.13 + 0.05 * k, y - 0.1 * k, 0.33 + 0.08 * k], [-0.13 - 0.05 * k, y - 0.1 * k, 0.33 + 0.08 * k]);
    w[AT.pitch] = 0.05 * k;
    if (k > 0) {
      w[AT.nod] += 0.3 * k;
      w[AT.kick] = smooth(0.15, 0.7, k);
      w[AT.thigh] = lerp(10, 52, k);
      w[AT.knee] = lerp(60, 34, k);
      w[AT.wide] = 0;
      w[AT.point] = 0.1;
    }
  }

  private placeHurley(play: Play | null): void {
    const h = this.hurley;
    h.visible = play?.sport === 'hurling';
    if (!h.visible) return;
    const p = this.pose;
    g.fromArray(p, AT.grip);
    d.fromArray(p, AT.along).normalize();
    f.fromArray(p, AT.face);
    f.addScaledVector(d, -f.dot(d));
    if (f.lengthSq() < 1e-4) f.set(1, 0, 0).addScaledVector(d, -d.x);
    f.normalize();
    x.crossVectors(d, f);
    h.position.copy(g).addScaledVector(d, -0.03);
    h.quaternion.setFromRotationMatrix(m.makeBasis(x, d, f));
  }

  /** Where a carried ball sits. */
  private placeBall(play: Play, frame: Frame): void {
    const p = this.pose;
    if (play.sport === 'hurling') {
      g.fromArray(p, AT.grip);
      d.fromArray(p, AT.along).normalize();
      f.fromArray(p, AT.face);
      f.addScaledVector(d, -f.dot(d)).normalize();
      x.copy(g)
        .addScaledVector(d, SWEET - 0.03)
        .addScaledVector(f, MAKES.sliotar.r + 0.01);
      x.y += 0.012 * Math.abs(Math.sin(this.time * 7)) * clamp(frame.speed / 3);
      // A hop, in a game.
      if (this.solo >= 0) x.y += 0.34 * Math.sin(Math.PI * clamp(this.solo));
      // Into the left hand for striking.
      const k = smooth(0, 0.6, play.load);
      this.atHand = play.move === 'carry' ? k : play.move === 'swing' || play.move === 'pass' ? 1 : 0;
      g.set(p[AT.handL], p[AT.handL + 1] + 0.06, p[AT.handL + 2] + 0.04);
      x.lerp(g, this.atHand);
      x.y += 0.2 * Math.sin(Math.PI * this.atHand);
    } else if (play.move === 'bowl') {
      // Between both hands until the arm goes up, then in the right.
      const k = smooth(-0.56, -0.42, play.t);
      x.set(lerp((p[AT.handL] + p[AT.handR]) / 2, p[AT.handR], k), lerp((p[AT.handL + 1] + p[AT.handR + 1]) / 2, p[AT.handR + 1] - 0.06, k), p[AT.handR + 2] + 0.05);
    } else {
      x.set(
        (p[AT.handL] + p[AT.handR]) / 2,
        (p[AT.handL + 1] + p[AT.handR + 1]) / 2 + 0.01,
        (p[AT.handL + 2] + p[AT.handR + 2]) / 2 + 0.05,
      );
      if (this.solo >= 0) {
        // Down to the toe and back up.
        const k = clamp(this.solo);
        const fall = 1 - (2 * k - 1) ** 2;
        x.y = lerp(x.y, 0.52, fall);
        x.z = lerp(x.z, 0.6, fall);
        x.x = lerp(x.x, -0.1, fall);
      }
    }
    frame.toWorld(x, play.hold);
  }

  dispose(): void {
    this.hurley.geometry.dispose();
    (this.hurley.material as THREE.Material).dispose();
  }
}
