/** Keeps the last few seconds of play, so that a goal can be seen again, slowly and from behind the net. */
import * as THREE from 'three';
import type { Runner } from './crowd';
import type { Play } from './play';
import { clamp, lerp, smooth } from '../core/math';
import { GOAL, type Ball } from './flight';

/** Seconds of play kept, and shown before the ball is struck and after it is in the net. */
const KEPT = 6;
const BEFORE = 0.22;
const AFTER = 0.42;
/** How slowly time runs as it goes in, and for how long before that. */
const SLOWEST = 0.3;
const CLOSING = 0.3;
/** Seconds the first part takes to watch, from the boot until then, whatever the distance. */
const COMING = 1;
/** Frames kept a second, however fast the screen is. */
const HERTZ = 75;

const HER = 18;
const EACH = 9;
const PLAYERS = 10;
const SIZE = HER + EACH * PLAYERS;
const FRAMES = KEPT * HERTZ;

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
  private last = -1;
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
    if (this.clock - this.last < 0.9 / HERTZ) return;
    this.last = this.clock;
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
      d[i++] = r.lean ?? 0;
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
    this.brisk = clamp((line - CLOSING - from) / COMING, SLOWEST, 1.25);
    if (first > from) return null;
    return { from, struck, line, to: Math.min(this.last, line + AFTER), dive: this.dive };
  }

  private brisk = 1;
  /** How fast time runs at that point of the story: slowest as the ball goes in. */
  rate(time: number): number {
    return lerp(this.brisk, SLOWEST, smooth(clamp((time - this.line + CLOSING + 0.1) / 0.2)));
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
      r.lean = d[a + o + 8];
      r.eyes.copy(ball.position);
    });
  }
}

const PITCH = THREE.MathUtils.degToRad(52);
const spots = [0, 1, 2, 3].map(() => new THREE.Vector3());

/**
 * Low down behind the goal, out past the post nearest to where it comes in, so that the ball flies at the lens. For one that goes `over`
 * the bar, in front of the wall and looking up. It turns and widens to hold the ball and that corner of the goal, however narrow the screen.
 * `cross` is where the ball goes over the line. Returns the lens, degrees.
 */
export function lowCamera(line: number, ball: THREE.Vector3, from: THREE.Vector3, cross: THREE.Vector3, aspect: number, over: boolean, eye: THREE.Vector3, target: THREE.Vector3): number {
  // The post it comes in beside, or for one down the middle the one away from whoever struck it.
  const side = Math.abs(cross.x) > 0.4 ? Math.sign(cross.x) : from.x > 0 ? -1 : 1;
  const post = side * GOAL.half;
  const away = (cross.x - from.x) / Math.max(4, line - from.z);
  eye.set(clamp(cross.x + away * 5 + side * 1.1, -5.4, 5.4), over ? 0.8 : 0.62, line + 4.9);
  const [b, c, p, q] = spots;
  // Once it is past the lens there is only the goal to look at.
  b.copy(ball);
  b.z = Math.min(b.z, line + (over ? 1 : 2));
  b.y = Math.max(0.2, b.y);
  c.set(cross.x, over ? GOAL.bar : 0.3, line);
  p.set(post, GOAL.bar + 0.15, line);
  // As much of the way to the other post as there is room for.
  q.set(aspect < 1 ? cross.x - side * 0.8 : -post, over ? GOAL.bar + 2.4 : 0, line);
  let [x0, x1, y0, y1] = [9, -9, 9, -9];
  for (const o of spots) {
    const x = Math.atan2(o.x - eye.x, eye.z - o.z);
    const y = Math.min(PITCH, Math.atan2(o.y - eye.y, Math.hypot(o.x - eye.x, eye.z - o.z)));
    [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  }
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  target.set(eye.x + Math.sin(x) * 10, eye.y + Math.tan(y) * 10, eye.z - Math.cos(x) * 10);
  // The film bars take a tenth above and a tenth below.
  const tall = (y1 - y0) * 1.42 + 0.06;
  const wide = 2 * Math.atan(Math.tan(((x1 - x0) * 1.2 + 0.07) / 2) / aspect);
  return clamp(THREE.MathUtils.radToDeg(Math.max(tall, wide)), 30, 74);
}
