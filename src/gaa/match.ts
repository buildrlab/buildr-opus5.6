/**
 * Three-a-side on the one goal: her and two islanders against three others, for three minutes.
 *
 * Whoever wins the ball has to bring it out past the 20 metre line before they can score. Everything is in the field's own
 * frame: x to the left, z towards the goal, which is at `line`.
 */
import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp } from '../core/math';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Runner } from './crowd';
import type { Ball } from './flight';
import { LEAD, MEET, type Play } from './play';
import { BEHIND, holdHer, trail } from './astray';
import { Fresh, jog } from './jog';
import { worth, type Result, type Tally, add } from './score';

/** What the practice ground lends the game. */
export interface Host {
  line: number;
  half: number;
  rng: Rng;
  playing: Play;
  ball(): Ball;
  /** Puts her somewhere, moving like that. */
  put(x: number, z: number, yaw: number, vx: number, vz: number): void;
  /** Where the ball is in her hands. */
  held(out: THREE.Vector3): THREE.Vector3;
  solve(from: THREE.Vector3, speed: number, x: number, y: number, v: THREE.Vector3, spin: THREE.Vector3): void;
  foresee(from: THREE.Vector3, v: THREE.Vector3, spin: THREE.Vector3): void;
  ring(strength: number): void;
  trail(from: THREE.Vector3 | null): void;
  /** Sends Bosun after the ball just struck, and says if he has it when it gets there. */
  bosun(hers: boolean, power: number): void;
  saved(): boolean;
  guard(): void;
  flag(result: Result, hers: boolean): void;
  /** The ball has been knocked out of somebody's hands, by her or out of hers. */
  knocked(hers: boolean): void;
  /** As the game's own events, but with positions in the field's frame. */
  emit<K extends keyof GameEvents>(type: K, data: GameEvents[K]): void;
  shout(text: string, kind: string, hold: number): void;
  step(dt: number): void;
}

interface Body extends Runner {
  /** 0 is hers. */
  team: 0 | 1;
  vx: number;
  vz: number;
  /** Where to, and how fast. */
  tx: number;
  tz: number;
  pace: number;
  think: number;
  cool: number;
  since: number;
  /** Aimed at, once a kick has begun. */
  goalX: number;
  goalY: number;
  power: number;
  tried: boolean;
}

export const LENGTH = 180;
const FULL_STEPS = 4;
/** Metres carried for each of the four steps the rules allow. Generous. */
const STEP = 2.3;
const FILL = 0.95;
export const OUT = 20;
const FORM = [
  [0, 33],
  [-12, 26],
  [12, 26],
  [0, 28.5],
  [-10, 21],
  [10, 21],
];
const BIBS = [0xf2b21c, 0xf2b21c, 0x1f57c4, 0x1f57c4, 0x1f57c4];

const v = new THREE.Vector3();
const spin = new THREE.Vector3();
const from = new THREE.Vector3();
const at = new THREE.Vector3();

export class Match {
  readonly object = new THREE.Group();
  readonly bodies: Body[];
  readonly score: [Tally, Tally] = [
    { goals: 0, points: 0 },
    { goals: 0, points: 0 },
  ];
  clock = LENGTH;
  private extra = 0;
  state: 'play' | 'dead' | 'over' = 'dead';
  /** For the wall: what just happened, and how long ago. */
  mood: Result | null = null;
  since = 0;
  /** Set for one frame when the camera should jump rather than glide. */
  cut = true;
  tip = '';
  /** How far she has carried it, in steps, and 0..1 of a kick. */
  steps = 0;
  power = 0;
  over = 0;
  names: string[] = [];
  /** 0 to 3: how good the islanders are. At 0 she also looks after the ball on the run by herself. */
  level = 1;
  private holder: Body | null = null;
  /** The one a pass is meant for. */
  private to: Body | null = null;
  private last: Body | null = null;
  private shot: Body | null = null;
  private air = 0;
  cleared = true;
  private next: 0 | 1 = 0;
  private pressT = -1;
  private wasHeld = true;
  /** Seconds that her other button has been down. A tap of it is a solo, but somebody holding it means to shoot. */
  private other = 0;
  private byOther = false;
  private want = { x: 0, y: 5 };
  /** Where the stick was when the kick began: running on must not push the ring about. */
  private lean = { x: 0, y: 0 };
  private rings: THREE.InstancedMesh;
  private time = 0;
  private charge = false;
  private pick: { by: Body; t: number } | null = null;
  private pass: { by: Body; to: Body; t: number } | null = null;

  /** How a shot is struck: off the boot, or with the hurley. */
  private readonly hit: 'punt' | 'swing';
  private readonly ash: boolean;
  private drop = new THREE.Vector3();

  constructor(private host: Host) {
    this.ash = host.playing.sport === 'hurling';
    this.hit = this.ash ? 'swing' : 'punt';
    this.bodies = FORM.map((_, i) => ({
      team: i < 3 ? 0 : 1,
      x: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      ash: this.ash,
      move: 'run',
      t: 0,
      carrying: false,
      solo: -1,
      eyes: new THREE.Vector3(),
      vx: 0,
      vz: 0,
      tx: 0,
      tz: 0,
      pace: 5,
      think: 0,
      cool: 0,
      since: 0,
      goalX: 0,
      goalY: 5,
      power: 0,
      tried: false,
    }));
    const g = new THREE.RingGeometry(0.42, 0.56, 28).rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(
      g,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -12,
      }),
      6,
    );
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 3;
    this.object.add(this.rings);
    this.restart(0);
  }

  get runners(): Runner[] {
    return this.bodies.slice(1);
  }
  static readonly BIBS = BIBS;

  get her(): Body {
    return this.bodies[0];
  }
  /** The other side have it. */
  get theirs(): boolean {
    return this.holder?.team === 1;
  }
  /** One of her own two has it. */
  get ours(): boolean {
    return this.holder?.team === 0;
  }
  /** A kick is under way, so the wind must hold. */
  get inFlight(): boolean {
    return this.shot !== null || this.bodies.some((b) => b.move === this.hit && b.t < 0);
  }
  /** She has it. */
  get mine(): boolean {
    return this.holder === this.her;
  }
  get aiming(): boolean {
    return this.charge || (this.her.move === this.hit && this.her.t < 0);
  }

  /* ---------------------------------------------------------------- starts and stops */

  private restart(team: 0 | 1): void {
    const { host } = this;
    this.bodies.forEach((b, i) => {
      // The side with the ball lines up outside, the other between it and the goal.
      const slot = b.team === team ? i % 3 : (i % 3) + 3;
      b.x = b.tx = FORM[slot][0];
      b.z = b.tz = host.line - FORM[slot][1];
      b.vx = b.vz = b.speed = 0;
      b.yaw = b.team === team ? 0 : Math.PI;
      b.move = 'run';
      b.t = 0;
      b.solo = -1;
      b.cool = 0.8;
      b.think = 0.5;
    });
    this.charge = false;
    this.power = this.over = 0;
    this.pick = this.pass = null;
    this.to = this.shot = this.last = null;
    this.cleared = true;
    this.give(this.bodies[team * 3]);
    host.trail(null);
    host.guard();
    this.state = 'play';
    this.since = 0;
    this.mood = null;
    this.cut = true;
  }

  private give(b: Body): void {
    const { host } = this;
    if (this.holder) this.holder.carrying = false;
    const changed = this.last !== null && this.last.team !== b.team;
    if (changed) this.cleared = host.line - b.z > OUT;
    this.holder = this.last = b;
    this.to = this.shot = null;
    this.pick = this.pass = null;
    b.carrying = true;
    b.solo = -1;
    b.since = 0;
    b.think = 0.35;
    this.steps = 0;
    const ball = host.ball();
    ball.live = ball.resting = true;
    ball.netted = false;
    ball.velocity.set(0, 0, 0);
    ball.spin.set(0, 0, 0);
    host.trail(null);
    if (b === this.her) this.charge = false;
  }

  /** Lets the ball go with some speed on it. */
  private free(by: Body, vel: THREE.Vector3): void {
    const ball = this.host.ball();
    if (this.holder) this.holder.carrying = false;
    this.holder = null;
    this.last = by;
    this.air = 0;
    ball.live = true;
    ball.resting = ball.netted = false;
    ball.velocity.copy(vel);
    for (const b of this.bodies) b.tried = b === by;
  }

  private dead(next: 0 | 1, mood: Result | null, wait = 2.3): void {
    this.state = 'dead';
    this.since = 0;
    this.next = next;
    this.mood = mood;
    this.deadFor = wait;
    this.fresh.begin();
    this.charge = false;
    if (this.holder) this.holder.carrying = false;
    this.holder = null;
  }
  private deadFor = 2;

  /** The ball has gone over the end line, or Bosun has stopped it. */
  settled(result: Result): void {
    if (this.state !== 'play') return;
    const { host } = this;
    if (result === 'saved') {
      host.shout('Bosun saves!', 'saved', 1.2);
      host.emit('gaa:score', { position: host.ball().position, kind: 'saved' });
      this.shot = this.to = null;
      this.air = 0;
      for (const b of this.bodies) b.tried = false;
      return;
    }
    const team = this.last?.team ?? 0;
    const good = worth(result) > 0;
    host.emit('gaa:score', { position: host.ball().position, kind: good ? (result as 'goal' | 'point' | 'two') : 'wide' });
    if (good) {
      add(this.score[team], result);
      host.flag(result, !team);
      host.shout(
        team
          ? result === 'goal'
            ? 'A goal for them'
            : 'A point for them'
          : result === 'goal'
            ? 'Goal!\n3 points'
            : result === 'two'
              ? 'Two points!\nFrom outside the arc'
              : 'Over the bar\n1 point',
        team ? 'wide' : result,
        1.8,
      );
    } else host.shout('Wide', 'wide', 1.4);
    this.dead(team ? 0 : 1, result, result === 'goal' ? 3 : 2.1);
    for (const b of this.bodies) {
      if (b.team === team || good) {
        b.move = b.team === team && good ? 'cheer' : 'rue';
        b.t = 0;
      }
    }
  }

  private total(team: 0 | 1): number {
    return this.score[team].goals * 3 + this.score[team].points;
  }

  /* ---------------------------------------------------------------- every frame */

  play(dt: number, input: Input, tapped: boolean): void {
    const { host, bodies, her } = this;
    this.time += dt;
    this.push.x = input.move.x;
    this.push.y = input.move.y;
    this.since += dt;
    const held = input.useHeld;
    const press = held && !this.wasHeld;
    const release = !held && this.wasHeld;
    this.wasHeld = held;
    const ball = host.ball();

    if (this.state === 'dead') {
      this.stroll(dt);
      for (const b of bodies) if (b !== her || !this.strolling) this.drift(b, dt);
      if (this.since > this.deadFor) {
        this.resume();
      }
    } else if (this.state === 'over') {
      for (const b of bodies) this.drift(b, dt);
    } else {
      this.clock = Math.max(0, this.clock - dt);
      this.steer(dt, input, press, release, tapped);
      for (const b of bodies) if (b !== her) this.mind(b, dt);
      for (const b of bodies) this.moveOn(b, dt);
      this.apart();
      this.contest(dt);
      // Time is up once somebody has it in hand, and a ball nobody can get to is no reason to stay out all night.
      this.extra = this.clock > 0 ? 0 : this.extra + dt;
      if ((this.clock <= 0 && this.holder && !this.aiming && this.holder.move !== this.hit) || this.extra > 9) {
        host.emit('gaa:whistle', { position: v.set(0, 1.6, host.line - 20) });
        this.finish();
      }
    }

    const h = this.holder;
    for (const b of bodies) {
      b.eyes.copy(ball.position);
      if (h === b) b.eyes.set(b.x + Math.sin(b.yaw) * 9, 1.4, b.z + Math.cos(b.yaw) * 9);
    }
    if (h) this.carry(h, ball);
    this.show();
    this.dress();
  }

  /** On with the game after a stoppage. */
  resume(): void {
    if (this.clock <= 0) this.finish();
    else this.restart(this.next);
  }

  private finish(): void {
    this.state = 'over';
    this.since = 0;
    const d = this.total(0) - this.total(1);
    const line = (t: 0 | 1) => `${this.score[t].goals}-${String(this.score[t].points).padStart(2, '0')}`;
    const sum = (a: 0 | 1, b: 0 | 1) => `${this.total(a)} points to ${this.total(b)}`;
    this.host.shout(
      d > 0
        ? `You win, ${line(0)} to ${line(1)}\n${sum(0, 1)}`
        : d < 0
          ? `They win, ${line(1)} to ${line(0)}\n${sum(1, 0)}`
          : `A draw\n${this.total(0)} points each`,
      'note',
      2.4,
    );
    this.mood = d >= 0 ? 'goal' : 'point';
    if (this.holder) this.holder.carrying = false;
    this.holder = null;
    for (const b of this.bodies) {
      b.move = (b.team === 0 ? d : -d) >= 0 ? 'cheer' : 'rue';
      b.t = 0;
    }
    // Her own two either side of her for the last picture, and the others behind.
    const { her } = this;
    her.x = clamp(her.x, -12, 12);
    her.z = clamp(her.z, 8, 30);
    this.bodies.forEach((b, i) => {
      if (b !== her) {
        b.x = her.x + [0, 1.5, -1.5, 3.4, 0.7, -3.2][i];
        b.z = her.z - [0, 0.5, 0.4, 4.2, 5, 4.6][i];
      }
      b.yaw = b === her ? 0 : -Math.sign(b.x - her.x) * 0.25;
      b.vx = b.vz = b.speed = 0;
    });
    this.host.ball().live = false;
    this.cut = true;
  }

  /** While the ball is out she can be run about all the same, and leaves off cheering for it. */
  private stroll(dt: number): void {
    const { her, push, fresh, host } = this;
    this.strolling = fresh.ask(Math.hypot(push.x, push.y), dt) && this.since > 0.3;
    if (!this.strolling) return;
    if (her.move !== 'run') {
      her.move = 'run';
      her.t = 0;
    }
    her.solo = -1;
    jog(her, push, host.half, host.line, dt);
  }
  private strolling = false;
  private fresh = new Fresh();

  private drift(b: Body, dt: number): void {
    b.t += dt;
    b.vx = damp(b.vx, 0, 4, dt);
    b.vz = damp(b.vz, 0, 4, dt);
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.speed = Math.hypot(b.vx, b.vz);
    b.solo = -1;
  }

  /** Where the ball sits when somebody has it. */
  private carry(b: Body, ball: Ball): void {
    const air = this.ash ? 0.4 : 0.2;
    if (b.move === this.hit && b.t > -air) {
      // Dropped on to the boot, or thrown up to be struck: there exactly when it is met.
      const k = clamp((b.t + air) / air);
      const [mx, my, mz] = MEET[this.hit];
      at.set(b.x + mx * Math.cos(b.yaw) + mz * Math.sin(b.yaw), my, b.z - mx * Math.sin(b.yaw) + mz * Math.cos(b.yaw));
      ball.position.lerpVectors(this.drop, at, k);
      ball.position.y += (this.ash ? 0.8 : 0.2) * k * (1 - k);
      return;
    }
    if (b === this.her && b.move !== 'pass') {
      this.host.held(ball.position);
      this.drop.copy(ball.position);
      return;
    }
    const s = b.solo >= 0 ? Math.sin(Math.PI * clamp(b.solo)) : 0;
    let [side, up, on] = [0, lerp(1.12, 0.6, s), 0.4 + 0.22 * s];
    if (this.ash) [side, up, on] = b.move === 'run' || b.move === 'catch' ? [-0.09, 1.1 + 0.34 * s, 1.04] : [0.15, 1.16, 0.47];
    const [sn, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    ball.position.set(b.x + side * c + on * sn, up, b.z - side * sn + on * c);
    this.drop.copy(ball.position);
    if (b.speed > 1) ball.turn.premultiply(turn.setFromAxisAngle(v.set(1, 0, 0), b.speed * 0.004));
  }

  /* ---------------------------------------------------------------- her */

  private steer(dt: number, input: Input, press: boolean, release: boolean, tapped: boolean): void {
    const { her, host } = this;
    const { x: mx, y: my } = input.move;
    const kicking = her.move === this.hit;
    const busy = her.move !== 'run';
    this.tip = '';
    let pace = input.run ? 6.7 : 5.6;
    if (this.mine) {
      if (press && !busy) this.pressT = 0;
      if (this.pressT >= 0 && input.useHeld) this.pressT += dt;
      this.other = input.jumpHeld ? this.other + dt : 0;
      if (this.pressT > 0.2 && !this.charge && !busy) {
        if (this.cleared) this.windUp();
        else {
          this.tip = 'Follow the dots out first, then you can shoot';
          this.pressT = 0.21;
        }
      }
      if (this.other > 0.25 && !this.charge && !busy && this.cleared) {
        this.windUp();
        this.byOther = true;
      }
      if (this.charge) {
        this.power = Math.min(1, this.power + dt / FILL);
        this.over = this.power >= 1 ? this.over + dt : 0;
        // Easing off the way she was running costs nothing. Any other push steers.
        const { lean } = this;
        lean.x = lean.x > 0 ? clamp(mx, 0, lean.x) : clamp(mx, lean.x, 0);
        lean.y = lean.y > 0 ? clamp(my, 0, lean.y) : clamp(my, lean.y, 0);
        this.want.x = clamp(this.want.x + input.look.x * 9 - (mx - lean.x) * 5.2 * dt, -5, 5);
        this.want.y = clamp(this.want.y + input.look.y * 9 + (my - lean.y) * 5 * dt, 0.4, 8.5);
        her.yaw = dampAngle(her.yaw, Math.atan2(this.want.x - her.x, host.line - her.z) - (this.ash ? 0.45 : 0), 10, dt);
        pace = 1.8;
        if (this.byOther ? !input.jumpHeld : release) {
          her.move = this.hit;
          her.t = -LEAD[this.hit];
          her.goalX = this.want.x + this.waver();
          her.goalY = this.want.y;
          her.power = this.power;
          this.charge = false;
        }
      } else if (release && this.pressT >= 0 && !busy) this.handOff(her, this.choose(mx, my));
      if (!input.useHeld) this.pressT = -1;
      if (this.level === 0 && this.steps > FULL_STEPS - 1.2) tapped = true;
      if (tapped && her.solo < 0 && !this.charge && !busy) {
        her.solo = 0;
        host.playing.taps = (host.playing.taps ?? 0) + 1;
        this.steps = 0;
      }
      if (!kicking) {
        this.steps += (her.speed * dt) / STEP + dt * 0.12;
        if (this.steps > FULL_STEPS + 1) this.foul();
        else if (this.steps > FULL_STEPS - 1) this.tip = 'tap';
      }
      pace = Math.min(pace, input.run ? 6.1 : 5.3);
      if (!this.cleared && !this.tip) this.tip = 'Follow the dots away from goal, then turn and attack';
    } else {
      this.charge = false;
      this.pressT = -1;
      if (press && !busy && her.cool <= 0) this.challenge(her);
    }
    if (kicking && her.t < 0) pace = 1.4;
    const amount = Math.min(1, Math.hypot(mx, my));
    // The camera always looks up the field, so left on the stick is left on the grass.
    const [wx, wz] = this.charge || kicking ? [0, 0.5] : [-mx, my];
    her.vx = damp(her.vx, wx * pace, 9, dt);
    her.vz = damp(her.vz, wz * pace, 9, dt);
    if (!this.charge && !kicking && amount > 0.1) her.yaw = dampAngle(her.yaw, Math.atan2(wx, wz), 12, dt);
    else if (!this.mine && amount < 0.1) {
      const b = host.ball().position;
      her.yaw = dampAngle(her.yaw, Math.atan2(b.x - her.x, b.z - her.z), 5, dt);
    }
  }

  /** Starts a kick, aimed at the middle: low from close in, over the bar from further out. */
  private windUp(): void {
    const { her, want, host } = this;
    this.charge = true;
    this.byOther = false;
    this.power = this.over = 0;
    this.lean.x = this.push.x;
    this.lean.y = this.push.y;
    want.x = 0;
    want.y = Math.hypot(her.x, host.line - her.z) < 14 ? 1.1 : 5;
    her.solo = -1;
  }

  /** The ring shakes more with somebody on top of her. */
  private waver(): number {
    const near = this.nearest(this.her, 1);
    const crowded = clamp((3 - near) / 2);
    return (0.12 + 0.75 * crowded) * Math.sin(this.time * 4.2) + clamp((this.over - 0.4) / 1) * 0.9 * Math.sin(this.time * 13);
  }

  /** Kicks it as hard as this, m/s. */
  private pow(power: number): number {
    return this.ash ? lerp(17, 36, power) : lerp(13, 28, power);
  }

  private show(): void {
    const { host, her } = this;
    if (this.state !== 'play') {
      host.ring(0);
      return;
    }
    if (this.charge) {
      const s = Math.sin(her.yaw);
      const c = Math.cos(her.yaw);
      const [mx, my, mz] = MEET[this.hit];
      from.set(her.x + mx * c + mz * s, my, her.z - mx * s + mz * c);
      host.solve(from, this.pow(this.power), this.want.x + this.waver(), this.want.y, v, spin);
      host.foresee(from, v, spin);
      host.ring(1);
    } else host.ring(this.shot === her || (her.move === this.hit && her.t < 0) ? 0.75 : 0);
  }

  /** Which team-mate a pass would go to: the one she is pushing towards, or else whoever has most room. */
  private choose(mx: number, my: number): Body {
    const { her } = this;
    let best = this.bodies[1];
    let top = -1e9;
    for (const b of [this.bodies[1], this.bodies[2]]) {
      const [dx, dz] = [b.x - her.x, b.z - her.z];
      const d = Math.hypot(dx, dz) || 1;
      const push = Math.hypot(mx, my) > 0.3 ? ((-mx * dx + my * dz) / d) * 6 : 0;
      const s = push + Math.min(6, this.nearest(b, 1)) - this.blocked(her, b) * 5 - d * 0.06;
      if (s > top) {
        top = s;
        best = b;
      }
    }
    return best;
  }

  private foul(): void {
    if (this.ash) {
      // Nobody blows for that. It just rolls off the end.
      const { her } = this;
      this.host.shout('It rolled off the stick', 'wide', 1.2);
      her.cool = 0.5;
      this.free(her, v.set(Math.sin(her.yaw) * 3 + her.vx * 0.6, 0.8, Math.cos(her.yaw) * 3 + her.vz * 0.6));
      return;
    }
    this.host.emit('gaa:whistle', { position: v.set(this.her.x, 1.6, this.her.z) });
    this.host.shout(
      this.ash ? 'Too many steps\nFour, then hop it on the stick' : 'Too many steps\nFour, then tap it on your toe',
      'wide',
      1.5,
    );
    this.dead(1, null, 1.4);
  }

  /** The islanders dig in when they are behind and ease off when they are ahead: -0.4 to 1.3. */
  private get grit(): number {
    const ahead = (this.total(0) - this.total(1)) / 6;
    // Against somebody who has never won they are only out for the exercise.
    if (this.level === 0) return clamp(ahead / 2 - 1, -1.4, -0.4);
    return clamp((this.ash ? 0.7 : 0.35) + [0, -0.2, 0.45, 0.95][this.level] + ahead, -0.4, [0, 1.1, 1.6, 2.1][this.level]);
  }

  /** She goes in for the ball: a hand in, or two hands up if it is about to be kicked. */
  private challenge(b: Body): void {
    const { holder, host } = this;
    b.cool = 0.65;
    b.t = 0;
    b.move = 'tackle';
    if (!holder || holder.team === b.team) return;
    const d = Math.hypot(holder.x - b.x, holder.z - b.z);
    if (holder.move === this.hit && holder.t < 0.02) {
      b.move = 'block';
      if (d < (this.ash ? 2.6 : 2.3)) this.spill(b, this.ash && b.z < holder.z ? 'Hooked!' : 'Blocked!');
      return;
    }
    if (d > 1.9) {
      if (b === this.her) host.shout('Too far away\nRun in close, then tackle', 'note', 1);
      return;
    }
    b.yaw = Math.atan2(holder.x - b.x, holder.z - b.z);
    // The ball is there to be won while it is down at the toe.
    const chance = holder.solo >= 0 ? 0.8 : b === this.her && !this.level ? 0.5 : 0.2;
    if (host.rng() < chance) this.spill(b, b === this.her ? 'Turned over!' : '');
    else if (b === this.her) host.shout('Held on to it\nGo again', 'note', 0.7);
  }

  /** Knocks it out of the holder's hands: sometimes into the tackler's own. */
  private spill(by: Body, word: string): void {
    const { host, holder } = this;
    if (!holder) return;
    if (word) host.shout(word, 'note', 0.9);
    holder.cool = 0.9;
    if (holder.move === this.hit) {
      holder.move = 'run';
      holder.t = 0;
    }
    const ball = host.ball();
    host.emit('gaa:catch', { position: ball.position });
    if (by === this.her || holder === this.her) host.knocked(by === this.her);
    if (by.move !== 'block' && host.rng() < (by === this.her ? 0.7 : 0.45)) {
      this.last = holder;
      this.give(by);
      return;
    }
    const a = host.rng() * Math.PI * 2;
    v.set(Math.sin(a) * 3.2, 2.4, Math.cos(a) * 3.2);
    this.free(holder, v);
    holder.tried = true;
  }

  /* ---------------------------------------------------------------- everybody else */

  private nearest(b: Body, team: 0 | 1): number {
    let d = 99;
    for (const o of this.bodies) if (o.team === team && o !== b) d = Math.min(d, Math.hypot(o.x - b.x, o.z - b.z));
    return d;
  }
  /** 0..1 how much somebody on the other side stands in the way of a pass from a to b. */
  private blocked(a: Body, b: Body): number {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const l = Math.hypot(dx, dz) || 1;
    let worst = 0;
    for (const o of this.bodies) {
      if (o.team === a.team) continue;
      const along = ((o.x - a.x) * dx + (o.z - a.z) * dz) / l;
      if (along < 0.6 || along > l) continue;
      const off = Math.abs((o.x - a.x) * dz - (o.z - a.z) * dx) / l;
      worst = Math.max(worst, clamp((2.2 - off) / 1.6));
    }
    return worst;
  }

  private mind(b: Body, dt: number): void {
    const { host, holder } = this;
    b.think -= dt;
    if (b.move === this.hit || (b.move === 'pass' && b.t < 0)) return;
    if (b === holder) {
      this.attack(b);
      return;
    }
    const ball = host.ball();
    if (!holder) {
      // A pass has an owner; anything else is for whoever is nearest on each side.
      const own = this.to === b;
      const chase =
        own ||
        (this.bodies.filter((o) => o.team === b.team).sort((p, q) => this.far(p, ball) - this.far(q, ball))[0] === b &&
          (!this.to || this.to.team !== b.team));
      if (chase && !this.shot) {
        const ahead = ball.position.y > 1 ? 0.45 : 0.25;
        b.tx = ball.position.x + ball.velocity.x * ahead;
        b.tz = ball.position.z + ball.velocity.z * ahead;
        b.pace = 6;
        return;
      }
      if (this.shot) {
        // In for the rebound.
        if (b.think < 0) {
          b.think = 0.6;
          b.tx = (host.rng() - 0.5) * 9;
          b.tz = host.line - 5 - host.rng() * 6;
          b.pace = 4.4;
        }
        return;
      }
    }
    if ((holder ?? this.last)?.team === b.team) this.support(b);
    else this.defend(b);
  }
  private far(b: Body, ball: Ball): number {
    return Math.hypot(b.x - ball.position.x, b.z - ball.position.z);
  }

  /** On the ball. */
  private attack(b: Body): void {
    const { host } = this;
    const { rng, line } = host;
    const out = Math.hypot(b.x, line - b.z);
    const near = this.nearest(b, b.team ? 0 : 1);
    if (this.cleared) {
      b.tx = b.x * 0.55;
      b.tz = line - 8;
    } else {
      b.tx = b.x * 1.05;
      b.tz = line - OUT - 5;
    }
    // Round a marker, not through one.
    let block: Body | null = null;
    for (const o of this.bodies)
      if (o.team !== b.team && Math.hypot(o.x - b.x, o.z - b.z) < 3.2 && (o.z - b.z) * (b.tz - b.z) > 0) block = o;
    if (block) b.tx = b.x + Math.sign(b.x - block.x || rng() - 0.5) * 5;
    b.pace = near < 2.5 ? 5.3 : 4.7;
    if (b.solo < 0 && b.since > 1.25) {
      b.solo = 0;
      b.since = 0;
      if (!this.ash) host.emit('gaa:solo', { position: v.set(b.x, 0.6, b.z) });
    }
    if (b.solo >= 0 || b.think > 0) return;
    b.think = 0.3 + rng() * 0.2;
    if (this.cleared && out < 29 && Math.abs(b.x) < 8 + out * 0.6) {
      const keen = out < 13 ? 0.95 : out < 21 ? 0.6 : 0.22;
      if (near > (out < 13 ? 0.9 : 1.3) && rng() < keen) {
        this.shoot(b, out);
        return;
      }
    }
    const pressed = near < 2.3;
    if (pressed ? rng() < 0.55 : rng() < 0.1) {
      let best: Body | null = null;
      let top = 2.4;
      for (const m of this.bodies) {
        if (m.team !== b.team || m === b) continue;
        const d = Math.hypot(m.x - b.x, m.z - b.z);
        if (d < 3 || d > 24) continue;
        // They like to give it to her.
        const s = Math.min(6, this.nearest(m, b.team ? 0 : 1)) - this.blocked(b, m) * 4 + (m === this.her ? 1.2 : 0) + (m.z - b.z) * 0.05;
        if (s > top) {
          top = s;
          best = m;
        }
      }
      if (best) this.handOff(b, best);
    }
  }

  private shoot(b: Body, out: number): void {
    const { rng } = this.host;
    b.move = this.hit;
    b.t = -LEAD[this.hit];
    const goal = out < 14 && rng() < 0.6;
    const off = (rng() + rng() - 1) * (goal ? 2.2 : 0.8 + out * 0.1) * (b.team ? 1 - 0.35 * this.grit : 1);
    b.goalX = off + (goal ? (rng() < 0.5 ? -1.7 : 1.7) : 0);
    b.goalY = goal ? 0.4 + rng() * 1.4 : 4 + rng() * 3;
    b.power = clamp(this.ash ? (18 + out * 0.42 - 17) / 19 : (14.5 + out * 0.42 - 13) / 15);
    b.yaw = Math.atan2(b.goalX - b.x, this.host.line - b.z) - (this.ash ? 0.45 : 0);
  }

  /** Without it, but on the side that has it: somewhere open. */
  private support(b: Body): void {
    if (b.think > 0) return;
    const { host } = this;
    const { rng, line } = host;
    b.think = 0.7 + rng() * 0.6;
    const other = b.team ? 0 : 1;
    const h = this.holder ?? this.last!;
    let top = -1e9;
    for (let i = 0; i < 9; i++) {
      const x = (rng() * 2 - 1) * Math.min(20, host.half - 3);
      const deep = this.cleared ? 9 + rng() * 20 : 22 + rng() * 9;
      const z = line - deep;
      let room = 9;
      for (const o of this.bodies) {
        const d = Math.hypot(o.x - x, o.z - z);
        if (o.team === other) room = Math.min(room, d);
        else if (o !== b) room = Math.min(room, d * 0.8);
      }
      const travel = Math.hypot(x - b.x, z - b.z);
      const reach = Math.hypot(x - h.x, z - h.z);
      const s = room - travel * 0.16 - Math.max(0, reach - 17) * 0.4 - Math.max(0, 6 - reach) * 0.6 - deep * 0.05;
      if (s > top) {
        top = s;
        b.tx = x;
        b.tz = z;
      }
    }
    b.pace = 4.6 + rng() * 1.2;
  }

  /** Goal side of somebody, always a moment behind. */
  private defend(b: Body): void {
    const { host, holder } = this;
    if (b.think <= 0) {
      b.think = 0.2 + host.rng() * 0.22;
      const i = this.bodies.indexOf(b) % 3;
      let man = this.bodies[(b.team ? 0 : 3) + i];
      // Whoever is nearest goes to the ball if its own marker has been beaten.
      if (holder && holder !== man) {
        const marker = this.bodies[(b.team ? 3 : 0) + (this.bodies.indexOf(holder) % 3)];
        const beaten = marker === this.her || marker.z < holder.z - 0.5;
        const d = Math.hypot(b.x - holder.x, b.z - holder.z);
        // One of them leaves their own man, and no more: that is what makes a pass worth giving.
        const next = !this.bodies.some(
          (o) => o !== b && o !== marker && o !== this.her && o.team === b.team && Math.hypot(o.x - holder.x, o.z - holder.z) < d,
        );
        if (beaten && next && d < 9 && b.z > holder.z - 1) man = holder;
      }
      const on = man === holder;
      const gap = on ? 0.95 : 2.2;
      const [gx, gz] = [-man.x, host.line - man.z];
      const l = Math.hypot(gx, gz) || 1;
      b.tx = man.x + (gx / l) * gap + man.vx * 0.2;
      b.tz = man.z + (gz / l) * gap + man.vz * 0.2;
      if (!on && holder) {
        b.tx = lerp(b.tx, holder.x, 0.12);
        b.tz = lerp(b.tz, holder.z, 0.12);
      }
      b.pace = (on ? 5.35 : 5) * (b.team ? 1 + 0.12 * this.grit : 1);
    }
    if (!holder || b.cool > 0 || b.move !== 'run') return;
    const d = Math.hypot(holder.x - b.x, holder.z - b.z);
    if (d > 1.45) return;
    b.cool = 1.0 + host.rng() * 0.8;
    b.t = 0;
    b.yaw = Math.atan2(holder.x - b.x, holder.z - b.z);
    if (holder === this.her && this.aiming) {
      // In front of the kick, and quick enough about it.
      b.move = 'block';
      if ((this.ash || b.z > holder.z + 0.3) && host.rng() < 0.32 + 0.3 * this.grit)
        this.spill(b, this.ash && b.z < holder.z ? 'Hooked' : 'Blocked down');
      return;
    }
    b.move = 'tackle';
    if (host.rng() < (holder.solo >= 0 ? 0.45 : 0.13) * (b.team ? 1 + 0.6 * this.grit : 1))
      this.spill(b, holder === this.her ? 'Dispossessed' : '');
  }

  /* ---------------------------------------------------------------- ball and bodies */

  private handOff(b: Body, to: Body): void {
    b.move = 'pass';
    b.t = -0.16;
    b.solo = -1;
    const d = Math.hypot(to.x - b.x, to.z - b.z);
    const [x, z] = [to.x + to.vx * d * 0.06, to.z + to.vz * d * 0.06];
    b.yaw = Math.atan2(x - b.x, z - b.z);
    this.pass = { by: b, to, t: 0 };
  }

  /** A fisted pass: enough of an arc to arrive chest high. */
  private fist(b: Body, to: Body): void {
    const { host } = this;
    const ball = host.ball();
    from.set(b.x + Math.sin(b.yaw) * 0.5, 1.2, b.z + Math.cos(b.yaw) * 0.5);
    ball.position.copy(from);
    let t = 0.3;
    for (let i = 0; i < 3; i++) t = Math.max(0.28, Math.hypot(to.x + to.vx * t - from.x, to.z + to.vz * t - from.z) / 13.5);
    // Not every one is on the money.
    const err = b === this.her ? 0.25 : 0.8;
    const x = to.x + to.vx * t + (host.rng() - 0.5) * err;
    const z = to.z + to.vz * t + (host.rng() - 0.5) * err;
    const slow = 1 + t * 0.07;
    v.set(((x - from.x) / t) * slow, 0.5 * 9.81 * t + 0.1 / t, ((z - from.z) / t) * slow);
    this.free(b, v);
    this.to = to;
    ball.spin.set(4, 0, 0);
    host.emit('gaa:solo', { position: ball.position });
  }

  private moveOn(b: Body, dt: number): void {
    const { host, her } = this;
    b.cool -= dt;
    b.since += dt;
    if (b.solo >= 0) {
      b.solo += dt / 0.56;
      if (b.solo >= 1) b.solo = -1;
    }
    // Side on to strike it.
    if (this.ash && b.move === 'swing' && b.t < 0) b.yaw = dampAngle(b.yaw, Math.atan2(b.goalX - b.x, host.line - b.z) - 1.25, 12, dt);
    const was = b.t;
    b.t += dt;
    if (b.move === 'pass' && was < 0 && b.t >= 0) {
      if (this.pass && this.holder === b) this.fist(b, this.pass.to);
      this.pass = null;
    }
    if (b.move === this.hit && was < 0 && b.t >= 0 && this.holder === b) this.strike(b);
    if (b.move !== 'run' && b.t > (b.move === this.hit ? (this.ash ? 0.8 : 0.6) : 0.42)) {
      b.move = 'run';
      b.t = 0;
    }
    if (b !== her) {
      const [dx, dz] = [b.tx - b.x, b.tz - b.z];
      const d = Math.hypot(dx, dz);
      const slow = b.move === this.hit ? 0.3 : b.move === 'run' || b.move === 'pass' ? 1 : 0.55;
      const s = Math.min(b.pace, d * 2.4) * slow;
      const l = d || 1;
      b.vx = damp(b.vx, (dx / l) * s, 5, dt);
      b.vz = damp(b.vz, (dz / l) * s, 5, dt);
      if (b.move === 'run') {
        const ball = host.ball().position;
        const face = Math.hypot(b.vx, b.vz) > 1.2 ? Math.atan2(b.vx, b.vz) : Math.atan2(ball.x - b.x, ball.z - b.z);
        b.yaw = dampAngle(b.yaw, face, 9, dt);
      }
    }
    b.x = clamp(b.x + b.vx * dt, -host.half - 0.5, host.half + 0.5);
    b.z = clamp(b.z + b.vz * dt, 1, host.line - 1.5);
    b.speed = Math.hypot(b.vx, b.vz);
    if (b === her) host.step(dt);
  }

  private strike(b: Body): void {
    const { host } = this;
    const ball = host.ball();
    const [mx, my, mz] = MEET[this.hit];
    from.set(b.x + mx * Math.cos(b.yaw) + mz * Math.sin(b.yaw), my, b.z - mx * Math.sin(b.yaw) + mz * Math.cos(b.yaw));
    ball.position.copy(from);
    host.solve(from, this.pow(b.power), b.goalX, b.goalY, v, spin);
    this.free(b, v);
    ball.spin.copy(spin);
    this.shot = b;
    for (const o of this.bodies) o.tried = true;
    host.trail(from);
    if (this.ash) host.emit('gaa:puck', { position: ball.position, power: b.power });
    else host.emit('gaa:kick', { position: ball.position, power: b.power, from: 'hands' });
    host.bosun(b === this.her, b.power);
  }

  /** Nobody stands in anybody else. */
  private apart(): void {
    const { bodies } = this;
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 6; j++) {
        const [a, b] = [bodies[i], bodies[j]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz);
        if (d > 0.75 || d < 1e-4) continue;
        const k = (0.75 - d) / d / 2;
        a.x -= dx * k;
        a.z -= dz * k;
        b.x += dx * k;
        b.z += dz * k;
      }
  }

  /** A ball in nobody's hands: caught, picked up, saved or gone. */
  private contest(dt: number): void {
    const { host, holder } = this;
    const ball = host.ball();
    const p = ball.position;
    if (holder) {
      if (!this.cleared && host.line - holder.z > OUT + 0.3) {
        this.cleared = true;
        if (holder.team === 0) host.shout('Now go for it', 'note', 0.9);
      }
      return;
    }
    this.air += dt;
    if (this.shot && host.saved()) return;
    if (this.state !== 'play') return;
    if (Math.abs(p.x) > host.half + 0.2 || p.z < 0) {
      const team = this.last?.team === 0 ? 1 : 0;
      host.shout(team ? 'Their sideline' : 'Your sideline', 'note', 1.2);
      this.dead(team, null, 1.2);
      return;
    }
    if (this.pick) {
      this.pick.t += dt;
      if (this.pick.t > 0.18) {
        host.emit('gaa:catch', { position: p });
        this.give(this.pick.by);
      }
      return;
    }
    // A shot that has dropped short is anybody's.
    if (this.shot && (this.air > 1.1 || ball.velocity.length() < 6) && p.y < 2.4) {
      this.shot = null;
      host.trail(null);
      for (const b of this.bodies) b.tried = false;
    }
    if (this.shot || this.air < 0.1) return;
    let best: Body | null = null;
    let near = 1.25;
    for (const b of this.bodies) {
      if (b.tried && this.air < 0.7) continue;
      if (b.cool > 0.4 && b !== this.to) continue;
      const reach = b === this.her ? 1.25 : b === this.to ? 1.1 : 0.9;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d > reach || p.y > 2.35 || d > near) continue;
      near = d;
      best = b;
    }
    if (!best) return;
    if (p.y > 0.55) {
      // Hands sometimes let you down, and cutting one out is harder than being given it.
      const sure = best === this.her ? (best === this.to || !this.to ? 1 : 0.75) : best === this.to ? 0.94 : this.to ? 0.42 : 0.8;
      best.move = 'catch';
      best.t = 0;
      if (host.rng() > sure) {
        best.tried = true;
        best.cool = 0.5;
        if (best === this.to) {
          ball.velocity.multiplyScalar(0.25);
          this.to = null;
        }
        return;
      }
      host.emit('gaa:catch', { position: p });
      this.give(best);
      return;
    }
    if (ball.velocity.length() > 9) return;
    best.move = 'pick';
    best.t = 0;
    this.pick = { by: best, t: 0 };
  }

  /* ---------------------------------------------------------------- what is seen */

  private m4 = new THREE.Matrix4();
  private hue = new THREE.Color();
  /** Tells her body what to do, and paints a ring under everybody. */
  private dress(): void {
    const { host, her, rings, m4, hue } = this;
    const { playing } = host;
    playing.taps ??= 0;
    if (this.mine && (her.move === 'run' || this.charge)) playing.move = 'carry';
    else playing.move = her.move === 'run' || her.move === 'catch' ? 'free' : her.move;
    playing.t = her.t;
    playing.load = this.charge ? 0.35 + this.power * 0.4 : 0;
    playing.power = her.power;
    host.put(her.x, her.z, her.yaw, her.vx, her.vz);

    const target = this.mine && !this.charge ? this.choose(this.push.x, this.push.y) : null;
    this.bodies.forEach((b, i) => {
      const pulse = b === target ? 1.35 + 0.12 * Math.sin(this.time * 9) : b === this.holder ? 1.25 : 1;
      rings.setMatrixAt(i, m4.makeScale(pulse, 1, pulse).setPosition(b.x, 0.035, b.z));
      rings.setColorAt(
        i,
        hue.setHex(
          b === her
            ? this.mine && this.steps > FULL_STEPS
              ? 0xff4a2e
              : this.mine && this.steps > FULL_STEPS - 1
                ? 0xff9a3c
                : 0xffffff
            : b.team
              ? 0x3f8cff
              : 0xffc62e,
        ),
      );
    });
    rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  }
  /** Which way the stick is being pushed, for showing where a pass would go. */
  readonly push = { x: 0, y: 0 };

  camera(tall: boolean, eye: THREE.Vector3, target: THREE.Vector3, aspect: number): number {
    const { her, host } = this;
    const b = host.ball().position;
    if (this.aiming || (this.shot === her && this.air < 0.5)) {
      const a = Math.atan2(this.want.x * 0.5 - her.x, host.line - her.z);
      const back = tall ? 7.5 : 6.6;
      eye.set(her.x - Math.sin(a) * back - Math.cos(a) * 1.1, 3.5, her.z - Math.cos(a) * back + Math.sin(a) * 1.1);
      target.set(her.x + Math.sin(a) * 12, 2.2, her.z + Math.cos(a) * 12);
      return tall ? 58 : 48;
    }
    if (this.state === 'over') {
      eye.set(her.x + 1.6, 1.7, her.z + (tall ? 7.5 : 6.5));
      target.set(her.x, 1.25, her.z);
      return tall ? 54 : 40;
    }
    // Once it is over the bar there is nothing more to follow: she is the one to look at.
    const share = this.state === 'dead' ? 0 : 0.4;
    const x = lerp(her.x, b.x, share);
    const z = Math.min(clamp(lerp(her.z, b.z, share), her.z - trail(her.z - b.z), her.z + BEHIND), host.line - 9);
    const [back, up] = tall ? [13, 11] : [11.5, 7.2];
    eye.set(x * 0.92, up, z - back);
    target.set(x * 0.9, 0.4, z + (tall ? 4.5 : 5));
    const fov = tall ? 56 : 46;
    holdHer(eye, target, her.x, her.z, fov, aspect);
    return fov;
  }

  /** The rings on the grass are for playing by, not for looking at. */
  /** Takes no notice of a button that is down already. */
  deaf(): void {
    this.wasHeld = true;
  }

  marks(on: boolean): void {
    this.object.visible = on;
  }

  dispose(): void {
    this.rings.geometry.dispose();
    (this.rings.material as THREE.Material).dispose();
    this.rings.dispose();
    this.object.removeFromParent();
  }
}

const turn = new THREE.Quaternion();
