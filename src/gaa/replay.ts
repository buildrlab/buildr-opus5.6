/** Keeps the last few seconds of play, so that a goal can be seen again, slowly and from behind the net. */
import * as THREE from 'three';
import type { Runner } from './crowd';
import type { Ball } from './flight';
import type { Play } from './play';
import { clamp, lerp, smooth } from '../core/math';

/** Time runs at this rate in a replay. */
export const RATE = 0.36;
/** Seconds of play kept, and shown before the ball is struck and after it is in the net. */
const KEPT = 6;
const BEFORE = 0.55;
const AFTER = 0.75;

const HER = 18;
const EACH = 8;
const PLAYERS = 10;
const SIZE = HER + EACH * PLAYERS;
const FRAMES = KEPT * 75;

const MOVES: (Play['move'] | Runner['move'])[] = [
  'address',
  'carry',
  'kick',
  'punt',
  'swing',
  'lift',
  'cut',
  'cheer',
  'rue',
  'keep',
  'dive',
  'free',
  'pass',
  'tackle',
  'block',
  'pick',
  'run',
  'catch',
];
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();

/** Her body as the tape has it, in the field's frame. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

export class Tape {
  private data = new Float32Array(FRAMES * SIZE);
  private next = 0;
  private count = 0;
  private clock = 0;
  /** When the ball was last struck and when it crossed the line. */
  private struck = -1;
  private line = -1;
  private dive: { at: THREE.Vector3; seconds: number; when: number } | null = null;

  wipe(): void {
    this.count = this.next = 0;
    this.struck = this.line = -1;
    this.dive = null;
  }
  strike(): void {
    this.struck = this.clock;
    this.line = -1;
    this.dive = null;
  }
  cross(): void {
    this.line = this.clock;
  }
  /** Bosun goes for it. */
  leap(at: THREE.Vector3, seconds: number): void {
    this.dive = { at: at.clone(), seconds, when: this.clock };
  }

  push(dt: number, her: Pose, play: Play, ball: Ball, runners: readonly Runner[]): void {
    this.clock += dt;
    const d = this.data;
    let i = this.next * SIZE;
    this.next = (this.next + 1) % FRAMES;
    this.count = Math.min(FRAMES, this.count + 1);
    const { position: p, turn: q } = ball;
    d[i++] = this.clock;
    d[i++] = p.x;
    d[i++] = p.y;
    d[i++] = p.z;
    d[i++] = q.x;
    d[i++] = q.y;
    d[i++] = q.z;
    d[i++] = q.w;
    d[i++] = her.x;
    d[i++] = her.y;
    d[i++] = her.z;
    d[i++] = her.yaw;
    d[i++] = her.vx;
    d[i++] = her.vz;
    d[i++] = MOVES.indexOf(play.move);
    d[i++] = play.t;
    d[i++] = play.load;
    d[i++] = play.power;
    for (const r of runners) {
      d[i++] = r.x;
      d[i++] = r.z;
      d[i++] = r.yaw;
      d[i++] = r.speed;
      d[i++] = MOVES.indexOf(r.move);
      d[i++] = r.t;
      d[i++] = r.carrying ? 1 : 0;
      d[i++] = r.solo;
    }
  }

  /** The start of a goal's story and its end, or null if there is not enough of it. */
  cue(): {
    from: number;
    struck: number;
    line: number;
    to: number;
    dive: { at: THREE.Vector3; seconds: number; when: number } | null;
  } | null {
    const { struck, line, count } = this;
    if (struck < 0 || line < struck || count < 30) return null;
    const first = this.time(0);
    const from = Math.max(struck - BEFORE, line - 3.2);
    if (first > from) return null;
    return { from, struck, line, to: Math.min(this.clock, line + AFTER), dive: this.dive };
  }

  /** When the nth frame still kept was taken. */
  private time(n: number): number {
    return this.data[this.index(n)];
  }
  private index(n: number): number {
    return ((this.next - this.count + n + FRAMES * 2) % FRAMES) * SIZE;
  }

  /** Puts everybody back where they were at that time. */
  read(time: number, her: Pose, play: Play, ball: Ball, runners: readonly Runner[]): void {
    let lo = 0;
    let hi = this.count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.time(mid) <= time) lo = mid;
      else hi = mid;
    }
    const d = this.data;
    const a = this.index(lo);
    const b = this.index(hi);
    const k = clamp((time - d[a]) / Math.max(1e-5, d[b] - d[a]));
    const mix = (o: number) => lerp(d[a + o], d[b + o], k);
    const turn = (o: number) => d[a + o] + Math.atan2(Math.sin(d[b + o] - d[a + o]), Math.cos(d[b + o] - d[a + o])) * k;
    ball.position.set(mix(1), mix(2), mix(3));
    ball.turn.slerpQuaternions(q1.fromArray(d, a + 4), q2.fromArray(d, b + 4), k);
    her.x = mix(8);
    her.y = mix(9);
    her.z = mix(10);
    her.yaw = turn(11);
    her.vx = mix(12);
    her.vz = mix(13);
    play.move = MOVES[d[a + 14]] as Play['move'];
    // The clock of a move starts again with each new one, so it is run on rather than mixed.
    const on = time - d[a];
    play.t = d[a + 15] + on;
    play.load = d[a + 16];
    play.power = d[a + 17];
    runners.forEach((r, n) => {
      const o = HER + n * EACH;
      r.x = mix(o);
      r.z = mix(o + 1);
      r.yaw = turn(o + 2);
      r.speed = mix(o + 3);
      r.move = MOVES[d[a + o + 4]] as Runner['move'];
      r.t = d[a + o + 5] + on;
      r.carrying = d[a + o + 6] > 0.5;
      r.solo = d[a + o + 7];
      r.eyes.copy(ball.position);
    });
  }
}

/** Low behind the net, or for one that goes `over` the bar high enough to see past the goalkeeper, looking out at whoever struck it, then up with the ball as it comes. Returns the lens, degrees. */
export function lowCamera(
  line: number,
  ball: THREE.Vector3,
  from: THREE.Vector3,
  tall: boolean,
  over: boolean,
  eye: THREE.Vector3,
  target: THREE.Vector3,
): number {
  const far = Math.max(4, line - from.z);
  const gone = clamp((ball.z - from.z) / far);
  const side = ball.x * 0.35 + (from.x > 0 ? -0.9 : 0.9);
  if (over) eye.set(side * 2, 4.6, line + 6.5);
  else eye.set(side, 0.55, line + 3.4);
  const k = smooth(gone);
  target.set(lerp(from.x, ball.x, k), lerp(1.1, Math.max(0.7, ball.y), k), lerp(from.z, line, k));
  // Tight on the kicker from far out, and wide by the time it lands.
  const wide = lerp(clamp((2 * Math.atan(2.4 / far) * 180) / Math.PI + 8, 16, 34), 50, k);
  return tall ? wide * 1.35 : wide;
}
