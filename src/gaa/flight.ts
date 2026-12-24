/**
 * How a football and a sliotar fly, bounce and come off the woodwork.
 * Everything here is in the field's own frame: x to the left, y up from the grass, z towards the main goal, middle of the field at 0.
 */
import * as THREE from 'three';

export type BallKind = 'football' | 'sliotar';

export interface Make {
  /** Drawn and collided radius, metres. A sliotar is really 3.5 cm; it is drawn larger so it can be followed. */
  r: number;
  /** Drag, 1/m: air density x drag coefficient x area / (2 x mass), for the real ball. */
  drag: number;
  /** Sideways and upward push from spin, per radian. */
  magnus: number;
  bounce: number;
  /** Speed lost along the ground at each bounce. */
  scrub: number;
  /** Rolling resistance, m/s2. */
  roll: number;
}

export const MAKES: Record<BallKind, Make> = {
  football: { r: 0.115, drag: 0.0098, magnus: 0.0058, bounce: 0.62, scrub: 0.24, roll: 2.6 },
  sliotar: { r: 0.05, drag: 0.0082, magnus: 0.0024, bounce: 0.46, scrub: 0.3, roll: 3.2 },
};

export const GRAVITY = 9.81;
/** Between the posts, inside to inside, and up to the crossbar: the rule book's sizes. */
export const GOAL = { half: 3.25, bar: 2.5, post: 0.065, height: 9, deepTop: 0.9, deep: 1.9 };

export interface Field {
  /** Half the length, goal line to goal line, and half the width. */
  halfLength: number;
  halfWidth: number;
  ground(x: number, z: number): number;
}

export class Ball {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  /** Radians a second about each axis. */
  readonly spin = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  live = false;
  resting = true;
  netted = false;
  /** It has struck the net since going in. */
  rung = false;
  constructor(public kind: BallKind) {}
}

export type Touch =
  | { what: 'bounce' | 'post' | 'net'; speed: number }
  /** Over the end line. `x` and `y` are where. */
  | { what: 'line'; x: number; y: number; end: 1 | -1 };

const rel = new THREE.Vector3();
const push = new THREE.Vector3();
const n = new THREE.Vector3();
const axis = new THREE.Vector3();
const dq = new THREE.Quaternion();
const STEP = 1 / 240;

/** Air, wind, spin and gravity for one short step. Shared by the ball and by the line that shows where it will go. */
export function fly(p: THREE.Vector3, v: THREE.Vector3, spin: THREE.Vector3, make: Make, wind: THREE.Vector3 | null, dt: number): void {
  rel.copy(v);
  // Less wind down at the grass.
  if (wind) rel.addScaledVector(wind, -Math.min(1, 0.45 + p.y * 0.11));
  const speed = rel.length();
  push.crossVectors(spin, rel).multiplyScalar(make.magnus);
  push.addScaledVector(rel, -make.drag * speed);
  push.y -= GRAVITY;
  v.addScaledVector(push, dt);
  p.addScaledVector(v, dt);
}

export class Flight {
  /** Metres a second. */
  readonly wind = new THREE.Vector3();
  private rest = 0;
  constructor(readonly field: Field, private touch: (ball: Ball, t: Touch) => void) {}

  update(ball: Ball, dt: number): void {
    if (!ball.live || ball.resting) return;
    this.rest += dt;
    while (this.rest >= STEP) {
      this.rest -= STEP;
      this.step(ball, STEP);
      if (ball.resting) break;
    }
    const w = ball.spin.length();
    if (w > 0.01) ball.turn.premultiply(dq.setFromAxisAngle(axis.copy(ball.spin).divideScalar(w), w * dt)).normalize();
  }

  private step(b: Ball, dt: number): void {
    const make = MAKES[b.kind];
    const { position: p, velocity: v } = b;
    const z0 = p.z;
    const x0 = p.x;
    const y0 = p.y;
    fly(p, v, b.spin, make, this.wind, dt);
    b.spin.multiplyScalar(1 - 0.12 * dt);

    const line = this.field.halfLength;
    for (const end of [1, -1] as const) {
      const a = z0 * end - line;
      const c = p.z * end - line;
      if (Math.abs(c) < 3) this.frame(b, make, end);
      if (a < make.r && c >= make.r && !b.netted) {
        const k = (make.r - a) / Math.max(1e-6, c - a);
        this.touch(b, { what: 'line', x: x0 + (p.x - x0) * k, y: y0 + (p.y - y0) * k, end });
      }
      if (c > 0 || (b.netted && p.z * end > 0)) this.net(b, make, end, a);
    }
    this.floor(b, make, dt);
  }

  private floor(b: Ball, make: Make, dt: number): void {
    const { position: p, velocity: v } = b;
    const g = this.field.ground(p.x, p.z);
    if (p.y > g + make.r) return;
    const e = 0.5;
    n.set(this.field.ground(p.x - e, p.z) - this.field.ground(p.x + e, p.z), 2 * e, this.field.ground(p.x, p.z - e) - this.field.ground(p.x, p.z + e)).normalize();
    // Out along the slope, not straight up it: off the field the ground can be a cliff.
    p.addScaledVector(n, (g + make.r - p.y) * n.y);
    const pace = v.length();
    const into = v.dot(n);
    if (into < -0.7) {
      v.addScaledVector(n, -into * (1 + make.bounce * Math.min(1, 0.55 + 4 / (4 - into))));
      // Grass takes some of the pace, and spin gives a little back.
      const k = 1 - make.scrub * Math.min(1, -into / 6);
      v.x = v.x * k - b.spin.z * make.r * 0.12;
      v.z = v.z * k + b.spin.x * make.r * 0.12;
      // The ground never gives back more than it was given.
      if (v.length() > pace) v.setLength(pace);
      b.spin.set(v.z / make.r, b.spin.y * 0.5, -v.x / make.r).multiplyScalar(0.8);
      if (-into > 1.1) this.touch(b, { what: 'bounce', speed: -into });
      return;
    }
    // Rolling.
    v.addScaledVector(n, -into);
    v.x += n.x * GRAVITY * 0.7 * dt;
    v.z += n.z * GRAVITY * 0.7 * dt;
    const s = Math.hypot(v.x, v.z);
    const slow = (make.roll * (b.netted ? 5 : 1)) * dt;
    if (s <= slow || s < 0.05) {
      if (n.y > 0.985) {
        v.set(0, 0, 0);
        b.spin.set(0, 0, 0);
        b.resting = true;
      }
      return;
    }
    v.multiplyScalar(1 - slow / s);
    b.spin.set(v.z / make.r, 0, -v.x / make.r);
  }

  /** Two posts and a bar. */
  private frame(b: Ball, make: Make, end: 1 | -1): void {
    const { position: p, velocity: v } = b;
    const z = this.field.halfLength * end;
    const reach = make.r + GOAL.post;
    const dz = p.z - z;
    let hit = false;
    for (const side of [1, -1]) {
      const dx = p.x - side * (GOAL.half + GOAL.post);
      const d = Math.hypot(dx, dz);
      if (d < reach && p.y < GOAL.height) {
        n.set(dx / d, 0, dz / d);
        p.addScaledVector(n, reach - d);
        hit = true;
      }
    }
    const dy = p.y - GOAL.bar;
    const d = Math.hypot(dy, dz);
    if (!hit && Math.abs(p.x) < GOAL.half && d < reach) {
      n.set(0, dy / d, dz / d);
      p.addScaledVector(n, reach - d);
      hit = true;
    }
    if (!hit) return;
    const into = v.dot(n);
    if (into >= 0) return;
    v.addScaledVector(n, -into * 1.62);
    b.spin.multiplyScalar(0.4);
    if (into < -0.8) this.touch(b, { what: 'post', speed: -into });
  }

  /** Cord hung from the bar and pegged out behind. It gives, then drops the ball. */
  private net(b: Ball, make: Make, end: 1 | -1, before: number): void {
    const { position: p, velocity: v } = b;
    const c = p.z * end - this.field.halfLength;
    if (c < 0 || c > GOAL.deep + 1.5) {
      if (b.netted && c < -0.2) b.netted = false;
      return;
    }
    if (!b.netted) {
      if (c < make.r || before > 0.4 || Math.abs(p.x) > GOAL.half || p.y > GOAL.bar) return;
      b.netted = true;
      b.rung = false;
    }
    const y = Math.max(0, Math.min(1, p.y / GOAL.bar));
    const deep = GOAL.deep + (GOAL.deepTop - GOAL.deep) * y - make.r;
    let speed = 0;
    if (c > deep) {
      speed = Math.max(0, v.z * end);
      p.z = (this.field.halfLength + deep + Math.min(0.35, (c - deep) * 0.9)) * end;
      v.z *= 0.86;
      v.z -= end * (c - deep) * 9;
      // Slack cord: it lets the ball down inside rather than throwing it back.
      if (v.z * end < -1.1) v.z = -1.1 * end;
      v.x *= 0.95;
      v.y *= 0.95;
    }
    const wide = GOAL.half - make.r;
    if (Math.abs(p.x) > wide) {
      speed = Math.max(speed, Math.abs(v.x));
      p.x = Math.sign(p.x) * wide;
      v.x *= -0.1;
    }
    if (p.y > GOAL.bar - make.r) {
      p.y = GOAL.bar - make.r;
      v.y *= -0.1;
    }
    if (speed < 2.5 || b.rung) return;
    b.rung = true;
    this.touch(b, { what: 'net', speed });
  }
}
