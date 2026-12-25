/** How the bicycle goes, and what is in its way. Nothing here is drawn, so a ride can be run by itself. */
import { clamp, damp, lerp } from '../core/math';
import type { Mark, Road } from './road';

const G = 9.81;
/** The most of its weight a tyre can push sideways with: on dry tar, in the wet, and on grass. */
const GRIP = { dry: 0.7, wet: 0.43, grass: 0.56 };
/** Metres a second every second, off a pair of rod brakes. */
const BRAKE = { dry: 4.3, wet: 2.7 };
/** The hill pulls harder than it ought to: the glen is a quarter of its real length, and has to feel like all of it. */
const STEEP = 1.65;
export const LETTERS = 24;
/** Left of the crown, where anybody in Donegal ought to be. */
export const LANE = -1.05;

export interface Wish {
  /** -1 hard left .. 1 hard right. */
  steer: number;
  /** 0..1 */
  brake: number;
  pedal: number;
  bell: boolean;
}
export interface Hole {
  s: number;
  side: number;
  r: number;
  hit: boolean;
}
export interface Wet {
  from: number;
  to: number;
  side: number;
  half: number;
}
export interface Ewe {
  s: number;
  side: number;
  yaw: number;
  speed: number;
  /** Where on the grass she will go when she does go, and seconds until she takes the hint. */
  to: number;
  wait: number;
  moved: boolean;
  /** One that crosses late, for spite. */
  bolts: boolean;
  hit: boolean;
}
export interface Tractor {
  s: number;
  side: number;
  speed: number;
  met: boolean;
  /** Where they pass one another: on the straight, whatever speed she comes at. */
  meet: number;
}
export type Mishap = 'hole' | 'sheep' | 'tractor' | 'ditch';
export interface Happened {
  what: Mishap | 'bell' | 'moved' | 'passed' | 'skid';
  lost: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Ride {
  x = 0;
  z = 0;
  s = 0;
  side = 0;
  yaw = 0;
  speed = 0;
  /** Radians, positive to the right, and how fast she is coming round, positive to the left. */
  lean = 0;
  rate = 0;
  time = 0;
  letters = LETTERS;
  wet = false;
  grass = false;
  /** 0..1, how far past what the tyres can hold. */
  slide = 0;
  /** Seconds left of standing in the ditch, or getting over a fright. */
  down = 0;
  /** A knock through the saddle, dying away. */
  jolt = 0;
  braking = 0;
  pedalling = 0;
  readonly count: Record<Mishap, number> = { hole: 0, sheep: 0, tractor: 0, ditch: 0 };
  holes: Hole[] = [];
  wets: Wet[] = [];
  ewes: Ewe[] = [];
  tractor: Tractor | null = null;
  /** What has happened since the caller last looked. */
  readonly news: Happened[] = [];
  private spot = { s: 0, side: 0 };
  private mark: Mark = { x: 0, y: 0, z: 0, yaw: 0 };
  private slid = 0;
  /** 0..1, from the second fall on or once the postman is long gone: the road keeps hold of her, and the hill does the rest. */
  mercy = 0;
  /** How much of each bend she takes by herself, and how freely it runs. */
  private help: number;
  private drag: number;

  constructor(
    private road: Road,
    /** 0 the first time out .. 1. */
    readonly level: number,
    random: () => number,
    /** 0 to 3, for somebody it went badly for: she brakes sooner by herself, and there are fewer holes. */
    private readonly kind = 0,
  ) {
    this.help = lerp(0.95, 0.5, level);
    this.drag = lerp(0.0104, 0.0076, level);
    this.lay(random);
    if (kind) this.holes = this.holes.filter((_, i) => i % 4 >= kind);
    this.put(6, LANE);
  }

  private put(s: number, side: number): void {
    const at = this.road.at(s, side, this.mark);
    this.x = at.x;
    this.z = at.z;
    this.yaw = at.yaw;
    this.s = s;
    this.side = side;
    this.lean = this.rate = this.slide = 0;
  }

  /** Puts everything on the road: the first of each kind by itself and on a straight stretch, and then closer together. */
  private lay(random: () => number): void {
    const { road, level } = this;
    const { length: L } = road;
    const straight = (s: number, back = 22, on = 6) => {
      road.worst(s - back, s + on, worst);
      return worst.k < 1 / 45;
    };
    const taken: number[] = [];
    const clear = (s: number, room: number) => taken.every((t) => Math.abs(t - s) > room);
    /** The first good place at or after `s`. */
    const near = (s: number, room: number, ok: (s: number) => boolean): number | null => {
      for (let d = 0; d < 70; d += 2) {
        for (const q of [s + d, s - d]) if (q > 50 && q < L - 45 && clear(q, room) && ok(q)) return q;
      }
      return null;
    };
    const flocks = Math.round(lerp(3, 5, level));
    for (let i = 0; i < flocks; i++) {
      const s = near(L * ((i + 0.55 + (random() - 0.5) * 0.4) / flocks), 34, (q) => straight(q, 26, 4));
      if (s === null) continue;
      taken.push(s);
      // To begin with they leave her own side of the road open.
      const many = i === 0 ? 2 : 2 + Math.round(random() + level);
      const all = i > 0 && random() < level * 1.1;
      for (let j = 0; j < many; j++) {
        const side = all
          ? lerp(-1.7, 1.7, (j + 0.5) / many) + (random() - 0.5) * 0.5
          : lerp(0.75, 1.9, random()) * (i % 2 && level > 0.3 ? -1 : 1);
        this.ewes.push({
          s: s + (j - many / 2) * 1.5 + random(),
          side,
          yaw: random() * Math.PI * 2,
          speed: 0,
          to: (side > 0 ? 1 : -1) * (road.half + 0.7 + random() * 0.7),
          wait: 0.25 + random() * 0.5,
          moved: false,
          bolts: i > 1 && j === 0 && random() < level * 0.8,
          hit: false,
        });
      }
    }
    const holes = Math.round(lerp(7, 17, level));
    for (let i = 0; i < holes; i++) {
      const s = near(L * ((i + 0.3 + random() * 0.6) / holes), 11, (q) => level > 0.35 || straight(q, 8, 2));
      if (s === null) continue;
      taken.push(s);
      const lane = random() < 0.62 ? LANE : -LANE;
      const n = random() < 0.25 + level * 0.4 ? 2 : 1;
      for (let j = 0; j < n; j++)
        this.holes.push({ s: s + j * 1.3, side: lane + (random() - 0.5) * 1.1 + j * 0.5, r: 0.27 + random() * 0.2, hit: false });
    }
    // Wet where the bank drips on to it, which is in the bends.
    const pins: number[] = [];
    for (let s = 60; s < L - 50; s++) if (Math.abs(road.bend(s)) > 1 / 16 && (!pins.length || s - pins[pins.length - 1] > 45)) pins.push(s);
    pins.forEach((s, i) => {
      if (i === 0 || random() > lerp(0.35, 0.8, level)) return;
      this.wets.push({ from: s - 9, to: s + 15 + random() * 10, side: (random() - 0.5) * 1.2, half: 1.3 + random() * 0.9 });
    });
    for (let i = 0; i < 3; i++) {
      const s = 90 + random() * (L - 160);
      this.wets.push({ from: s, to: s + 6 + random() * 9, side: (random() - 0.5) * 2, half: 0.7 + random() * 0.7 });
    }
    // Coming up with a load of turf, and in no hurry. They meet about half way down.
    let meet = L * 0.7;
    for (let d = 0; d < 120; d += 3) {
      const q = [L * 0.7 + d, L * 0.7 - d].find((at) => straight(at, 46, 22) && this.ewes.every((e) => Math.abs(e.s - at) > 18));
      if (q === undefined) continue;
      meet = q;
      break;
    }
    this.tractor = { s: meet + 75, side: 1.12, speed: 0, met: false, meet };
  }

  /** The most she could take a bend at, in the dry. */
  safe(k: number): number {
    return Math.sqrt((GRIP.dry * 0.74 * G) / Math.max(0.004, k));
  }

  /** Where they have to be slowing for by now: how much too fast she is for what is coming, metres a second. Zero if all is well. */
  hurry(): number {
    const { road, speed } = this;
    let over = 0;
    for (let d = 0; d < 46; d += 2) {
      const k = Math.abs(road.bend(this.s + d));
      if (k < 1 / 30) continue;
      const v = Math.sqrt(this.safe(k) ** 2 + 2 * 1.75 * Math.max(0, d - speed * 0.75));
      over = Math.max(over, speed - v);
    }
    return over;
  }

  private lose(what: Mishap, letters: number, slow: number): void {
    const lost = Math.min(this.letters, letters);
    this.letters -= lost;
    this.count[what]++;
    this.speed *= slow;
    this.news.push({ what, lost });
  }

  step(dt: number, wish: Wish): void {
    const { road } = this;
    this.time += dt;
    this.jolt = damp(this.jolt, 0, 5, dt);
    if (wish.bell && this.down <= 0) {
      this.news.push({ what: 'bell', lost: 0 });
      let any = false;
      for (const e of this.ewes) if (!e.moved && e.s - this.s > -2 && e.s - this.s < 45) e.moved = any = true;
      if (any) this.news.push({ what: 'moved', lost: 0 });
    }
    this.flock(dt);
    const behind = this.time / par(road.length, this.level) - this.s / road.length;
    this.mercy = Math.max(this.mercy, clamp((behind - 0.07 - 0.08 * this.level) / 0.1));
    const { mercy } = this;
    if (mercy) {
      // The bars still answer, but they no longer take her over the edge, and the brake no longer stops her dead.
      const out = wish.steer * (this.side - LANE);
      wish = {
        ...wish,
        steer: wish.steer * (out > 0 ? 1 - mercy * clamp(Math.abs(this.side - LANE) / 1.1) : 1),
        brake: this.speed < 9 * mercy ? 0 : wish.brake,
      };
    }
    const { tractor } = this;
    if (tractor) {
      const mine = Math.max(1, tractor.meet - this.s) / Math.max(2.5, this.speed);
      const go =
        tractor.met || this.s > tractor.meet ? 3 : this.s < tractor.meet - 190 ? 0 : clamp((tractor.s - tractor.meet) / mine, 0.8, 4.2);
      tractor.speed = damp(tractor.speed, go, 2, dt);
      tractor.s -= tractor.speed * dt;
    }
    if (this.down > 0) {
      this.down -= dt;
      this.speed = damp(this.speed, 0, 6, dt);
      this.x += Math.sin(this.yaw) * this.speed * dt;
      this.z += Math.cos(this.yaw) * this.speed * dt;
      this.lean = damp(this.lean, 0, 8, dt);
      this.rate = this.slide = this.pedalling = 0;
      this.braking = 1;
      if (this.down <= 0) this.ready();
      return;
    }

    this.wet = this.wets.some((w) => this.s > w.from && this.s < w.to && Math.abs(this.side - w.side) < w.half);
    this.grass = Math.abs(this.side) > road.half;
    const held = this.grass ? GRIP.grass : this.wet ? GRIP.wet : GRIP.dry;

    // She turns the pedals by herself when it has nearly stopped.
    // The first few times out she touches them herself, if she is very late about it.
    const fright = clamp(1 - this.level * 2.5) * clamp((this.hurry() - 0.9 + 0.12 * this.kind) / 1.2);
    this.braking = damp(this.braking, Math.max(wish.brake, fright), 9, dt);
    const push = wish.brake > 0.1 ? 0 : Math.max(wish.pedal, clamp((this.s < 60 ? 6.5 : 4.6 + 4.5 * mercy) - this.speed));
    this.pedalling = damp(this.pedalling, this.speed > 9.5 ? 0 : push, 6, dt);
    const { speed: v } = this;
    let a = G * STEEP * road.slope(this.s) - 0.09 - this.drag * v * v;
    a += this.pedalling * Math.min(1.9, 7.5 / Math.max(1, v));
    a -= this.braking * (this.wet ? BRAKE.wet : BRAKE.dry);
    if (this.grass) a -= 1.5 + v * 0.12;
    this.speed = Math.max(wish.brake > 0.1 ? 0 : 0.6, v + a * dt);

    // Into the bend with the road, back in line with it, and wherever she is steered on top of that.
    const off = wrap(this.yaw - road.heading(this.s));
    const steering = Math.abs(wish.steer) > 0.08;
    let want = this.help * road.bend(this.s + this.speed * 0.12) * this.speed - 1.5 * off - wish.steer * (0.72 - 0.018 * this.speed);
    // Hands off, it drifts back to its own side of the road.
    if (mercy) want += mercy * 0.55 * clamp(this.side - LANE, -1.5, 1.5);
    else if (!steering) want += (1 - this.level) * 0.16 * clamp(this.side - LANE, -1.5, 1.5);
    const most = (held * G) / Math.max(1.6, this.speed);
    // It is the road that is too much for it. Leaning on the bars as well is no crime.
    const over = Math.abs(road.bend(this.s) * this.speed) / most - 1;
    this.slide = damp(this.slide, clamp(over * 2.2), 8, dt);
    if (this.slide > 0.35 && this.time - this.slid > 2.5) {
      this.slid = this.time;
      this.news.push({ what: 'skid', lost: 0 });
    }
    want = clamp(want, -most, most) * (1 - 0.12 * this.slide);
    this.rate = damp(this.rate, want, 9, dt);
    this.yaw = wrap(this.yaw + this.rate * dt);
    this.lean = -Math.atan((this.speed * this.rate) / G);
    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;
    road.find(this.x, this.z, this.s, this.spot);
    this.s = this.spot.s;
    this.side = this.spot.side;
    this.meet();
  }

  private meet(): void {
    const { s, side, speed, road } = this;
    for (const h of this.holes) {
      if (h.hit || Math.abs(h.s - s) > 0.7 || Math.abs(h.side - side) > h.r + 0.05) continue;
      h.hit = true;
      this.jolt = 1;
      this.lose('hole', speed > 11 ? 3 : speed > 7.5 ? 2 : speed > 3.2 ? 1 : 0, 0.86);
    }
    for (const e of this.ewes) {
      if (e.hit || Math.abs(e.s - s) > 1 || Math.abs(e.side - side) > 0.55) continue;
      e.hit = e.moved = true;
      e.wait = 0;
      this.jolt = 1;
      this.lose('sheep', 3, 0.2);
    }
    const t = this.tractor;
    if (t && !t.met) {
      if (t.s < s - 6) {
        t.met = true;
        this.news.push({ what: 'passed', lost: 0 });
      } else if (t.s - s < 2.4 && s - t.s < 6 && side > t.side - 1.35) {
        t.met = true;
        // In against the bank, out of its way.
        this.yaw = wrap(road.heading(s) + 0.5);
        this.down = 1.9;
        this.lose('tractor', 4, 0.45);
        return;
      }
    }
    if (Math.abs(side) > road.lip) {
      this.mercy = Math.max(this.mercy, clamp((this.count.ditch + this.count.tractor - 1) / 2));
      this.down = 1.7 - 0.6 * this.mercy;
      this.jolt = 1;
      this.lose('ditch', 4, 0.35);
    }
  }

  /** Out of the ditch and on her way again, from the side she went in. */
  private ready(): void {
    const { road, side, s } = this;
    if (this.mercy) {
      const behind = this.time / par(road.length, this.level) - s / road.length;
      // Up on the tar again, on her own side and past the worst of the bend.
      let on = s + 6 + 30 * clamp(behind * 6);
      while (on < s + 60 && Math.abs(road.bend(on)) > 1 / 30) on += 2;
      this.put(Math.min(on, road.length - 3), LANE);
      this.speed = 1.6 + 5 * this.mercy;
      return;
    }
    this.put(
      Math.min(s, road.length - 3),
      clamp(side, -road.half + 0.6, road.half - 0.6) * (this.tractor && !this.tractor.met && side > 0 ? -1 : 1),
    );
    this.speed = 1.6;
  }

  private flock(dt: number): void {
    for (const e of this.ewes) {
      const ahead = e.s - this.s;
      if (ahead > 60 || ahead < -40) continue;
      // Close enough, they go without being asked, though not always in good time.
      if (!e.moved && ahead < 7 + this.speed * 0.35 && ahead > -3) {
        e.moved = true;
        if (e.bolts) e.to = -e.to;
        e.wait = e.bolts ? 0 : 0.35;
      }
      if (!e.moved) continue;
      e.wait -= dt;
      const left = e.to - e.side;
      const go = e.wait > 0 || Math.abs(left) < 0.15 ? 0 : ahead < 14 ? 2.7 : 1.7;
      e.speed = damp(e.speed, go, 5, dt);
      const way = this.road.heading(e.s) - (Math.sign(left) * Math.PI) / 2;
      if (go) e.yaw = way;
      e.side += Math.sign(left) * Math.min(Math.abs(left), e.speed * dt);
    }
  }

  get done(): boolean {
    return this.s >= this.road.length - 4;
  }
}
const worst = { s: 0, k: 0 };

/** Seconds the postman takes over it. */
export const par = (length: number, level: number): number => length / lerp(7.8, 8.7, level);

/** Out of 100: seventy for the letters and thirty for the clock. */
export function score(letters: number, time: number, best: number): number {
  return Math.round((70 * letters) / LETTERS + 30 * clamp(1.6 - (0.6 * time) / best));
}
