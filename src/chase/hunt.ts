/**
 * The hunt: four guards with torches between her and where she is going, and what each of them knows.
 * No Three in here, so that hundreds of nights can be run in a second or two.
 */
import { angleTo, clamp, damp, dampAngle, lerp, smoothstep } from '../core/math';

/** What the guards walk on and what gets in the way of their eyes. */
export interface Ground {
  heightAt(x: number, z: number): number;
  /** Something solid at this point in the air. */
  solid(x: number, y: number, z: number): boolean;
  /** The top of whatever stands here, or -Infinity. */
  roof(x: number, z: number): number;
  /** Moves somebody out of the walls. */
  push(p: { x: number; y: number; z: number }): boolean;
  /** 0..1, how well what grows here hides somebody lying low. */
  cover(x: number, z: number): number;
  sea: number;
}

export interface Quarry {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** 0..1 */
  crouch: number;
  riding: boolean;
}

export interface Point {
  x: number;
  z: number;
}
/** A clump of long grass. */
export interface Clump extends Point {
  r: number;
}

/** What he is at: on his beat, gone to see what that was, after her, searching where he lost her, or gone to a dog barking. */
export type Mind = 'beat' | 'look' | 'run' | 'search' | 'dog';

/** A guard who is being told what to do: how far down he is sitting, and what his hands are at, each 0..1. */
export interface Rest {
  sat: number;
  /** The cigarette up at his mouth, and how hard he is pulling on it. */
  smoke: number;
  draw: number;
  /** The light of the match on his face. */
  match: number;
  breathing: boolean;
}

export interface Guard {
  readonly n: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Where his torch points: round, and up from level. */
  torch: number;
  tilt: number;
  mind: Mind;
  /** 0..1 how sure he is that he sees somebody. At 1 he shouts. */
  sure: number;
  /** He has her in sight now. */
  sees: boolean;
  /** Seconds in this frame of mind. */
  t: number;
  /** Where he is going, and the last he knew of her. */
  to: Point;
  /** Seconds since he saw her, once running. */
  blind: number;
  /** His beat: how far along her way it lies, and its two ends. */
  station: number;
  ends: [Point, Point];
  leg: 0 | 1;
  wait: number;
  /** Seconds he has been stuck against something, and which way round it he is trying. */
  stuck: number;
  side: number;
  /** Seconds since he shouted, or since he took hold of her: for his arms. */
  shouted: number;
  rest: Rest | null;
  /** While on his beat, he has been told to go this way instead, or to stand and shine his light over there. */
  order: { path: Point[]; pace: number; aim: Point | null; last?: boolean } | null;
  /** 0..1, his torch coming on. */
  lit: number;
}

export type HuntEvent = { kind: 'shout' | 'lost' | 'grab' | 'heard' | 'cut'; guard: Guard };

export const NOBODY: Quarry = { x: 9e4, y: 0, z: 9e4, vx: 0, vz: 0, crouch: 0, riding: false };
/** Steeper than this, up or down, and he goes round. */
const CLIFF = 1.15;
const STROLL = 1.5;
/** Seconds after which nobody more is sent on ahead of her: the night has gone on long enough. */
const LONG = 120;
/** Half the width of the light, radians. */
export const HALF = 0.24;
/** Her head, standing, crouched and on a pony. */
const HEAD = { up: 1.5, down: 0.8, pony: 2.3 };

export class Hunt {
  readonly guards: Guard[] = [];
  /** Her way there, a point every two metres or so, and how far along it she is. */
  route: Point[] = [];
  private lengths: number[] = [];
  along = 0;
  clumps: Clump[] = [];
  /** She is down in the long grass, out of sight of anybody who does not walk on her. */
  hidden = false;
  /** 0..1 for the music. */
  alert = 0;
  /** How much they notice, times this: less while she is being shown what to do. */
  dull = 1;
  /** How often she has been caught this time, which makes it easier. */
  mercy = 0;
  /** Nobody notices anything for this long after a start. */
  private grace = 0;
  private clock = 0;
  /** They have all seen her and it is a race: seconds of it, or -1. */
  rush = -1;
  /** The bark he is making, and how much longer it draws anybody. */
  readonly bark = { x: 0, z: 0, left: 0 };

  constructor(
    private ground: Ground,
    private rng: () => number,
    /** 0 or 1: how stirred up they are. */
    readonly heat: number,
  ) {}

  get length(): number {
    return this.lengths[this.lengths.length - 1] ?? 0;
  }
  /** After the race: they go to the dog as fast as they came. */
  away = false;
  /** How far his torch shows her. */
  get range(): number {
    return (this.heat ? 23.5 : 22.5) * 0.8 ** this.mercy;
  }
  private get pace(): number {
    return 5.8 + this.heat * 0.15 - Math.min(1.6, this.mercy * 0.45);
  }
  /** Anybody running after her now. */
  get chased(): boolean {
    return this.guards.some((g) => g.mind === 'run');
  }

  /** Her way, worked out afresh. Those too far from it are given new beats. */
  setRoute(points: Point[]): void {
    this.route = points;
    this.lengths = [0];
    for (let i = 1; i < points.length; i++)
      this.lengths.push(this.lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
    this.along = 0;
  }

  at(s: number, out: Point = { x: 0, z: 0 }): Point {
    const { lengths, route } = this;
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < s) i++;
    const a = route[i - 1] ?? route[0];
    const b = route[i] ?? a;
    const k = clamp((s - lengths[i - 1]) / Math.max(0.01, lengths[i] - lengths[i - 1]));
    out.x = lerp(a.x, b.x, k);
    out.z = lerp(a.z, b.z, k);
    return out;
  }

  /** Sets the four of them out between her and the far end. */
  begin(from = 0): void {
    const L = this.length;
    // At the start of the night the first she meets is one who is sent to meet her, and she is told what to do.
    const first = from ? from + Math.min(52, (L - from) * 0.2) : 0.27 * L;
    const last = Math.max(first + 30, L - 60);
    const gap = Math.min((last - first) / 3, this.heat ? 108 : 115);
    this.guards.length = 0;
    for (let n = 0; n < 4; n++) {
      const g: Guard = {
        n, x: 0, y: 0, z: 0, yaw: 0, speed: 0, torch: 0, tilt: -0.12, mind: 'beat', sure: 0, sees: false, t: 0, to: { x: 0, z: 0 },
        blind: 0, station: 0, ends: [{ x: 0, z: 0 }, { x: 0, z: 0 }], leg: 0, wait: 0, stuck: 0, side: 1, shouted: 99, rest: null, order: null, lit: 1,
      }; // prettier-ignore
      this.guards.push(g);
      this.post(g, Math.min(first + gap * n, L));
    }
    this.grace = 3;
  }

  /** Gives him a beat across her way at `s`, and stands him on it. */
  private post(g: Guard, s: number): void {
    g.station = s;
    g.order = null;
    g.lit = 1;
    const p = this.at(s);
    const q = this.at(s + 4);
    const r = this.at(s - 4);
    const d = Math.hypot(q.x - r.x, q.z - r.z) || 1;
    const nx = -(q.z - r.z) / d;
    const nz = (q.x - r.x) / d;
    const slant = (this.rng() - 0.5) * 12;
    for (const e of [0, 1] as const) {
      const sign = e ? 1 : -1;
      const wide = this.reachable(p, nx * sign, nz * sign, 11 + this.rng() * 6);
      g.ends[e].x = p.x + nx * sign * wide + ((q.x - r.x) / d) * slant * sign;
      g.ends[e].z = p.z + nz * sign * wide + ((q.z - r.z) / d) * slant * sign;
      if (!this.stands(g.ends[e].x, g.ends[e].z)) {
        g.ends[e].x = p.x + nx * sign * wide;
        g.ends[e].z = p.z + nz * sign * wide;
      }
    }
    g.leg = this.rng() < 0.5 ? 0 : 1;
    const k = this.rng();
    g.x = lerp(g.ends[0].x, g.ends[1].x, k);
    g.z = lerp(g.ends[0].z, g.ends[1].z, k);
    g.y = this.ground.heightAt(g.x, g.z);
    g.yaw = g.torch = Math.atan2(g.ends[g.leg].x - g.x, g.ends[g.leg].z - g.z);
    g.wait = 0;
    this.turnTo(g, 'beat');
    g.sure = 0;
    g.sees = false;
  }

  /** How far he could stroll that way over ordinary ground. */
  private reachable(p: Point, dx: number, dz: number, most: number): number {
    let last = this.ground.heightAt(p.x, p.z);
    for (let d = 1.5; d <= most; d += 1.5) {
      const h = this.ground.heightAt(p.x + dx * d, p.z + dz * d);
      if (Math.abs(h - last) > 0.95 || h < this.ground.sea + 0.2 || this.ground.roof(p.x + dx * d, p.z + dz * d) > h + 0.5)
        return Math.max(0.5, d - 2.5);
      last = h;
    }
    return most;
  }
  private stands(x: number, z: number): boolean {
    const h = this.ground.heightAt(x, z);
    return (
      h > this.ground.sea + 0.2 &&
      this.ground.roof(x, z) < h + 0.4 &&
      Math.abs(this.ground.heightAt(x + 1.5, z) - h) < 1.2 &&
      Math.abs(this.ground.heightAt(x, z + 1.5) - h) < 1.2
    );
  }

  private turnTo(g: Guard, mind: Mind): void {
    g.mind = mind;
    g.t = 0;
    g.stuck = 0;
  }

  /** Whether anything stands between his eyes and her. */
  clear(g: Guard, q: Quarry): boolean {
    const y0 = g.y + 1.6;
    const y1 = q.y + (q.riding ? HEAD.pony : lerp(HEAD.up, HEAD.down, q.crouch));
    const d = Math.hypot(q.x - g.x, q.z - g.z);
    const n = Math.ceil(d / 0.4);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const x = lerp(g.x, q.x, k);
      const z = lerp(g.z, q.z, k);
      const y = lerp(y0, y1, k);
      if (this.ground.solid(x, y, z)) return false;
      if (i % 4 === 0 && this.ground.heightAt(x, z) > y) return false;
    }
    return true;
  }

  /** How fast he is making her out, per second. 0 is not at all. */
  private noticing(g: Guard, q: Quarry, d: number): number {
    const range = this.range * (g.mind === 'run' ? 1.35 : 1) * (q.riding ? 1.25 : 1);
    if (d > range) return 0;
    const near = this.heat ? 2.3 : 2.1;
    if (this.hidden && d > near) return 0;
    const off = Math.abs(angleTo(g.torch, Math.atan2(q.x - g.x, q.z - g.z)));
    // In the light; or so close that he needs none.
    let lit = 1 - smoothstep(HALF * 0.95, HALF * 1.35, off);
    if (d < 4.5 && off < 1.5) lit = Math.max(lit, 0.8 - 0.35 * q.crouch);
    if (d < 1.6) lit = 1;
    if (lit < 0.01 || !this.clear(g, q)) return 0;
    const k = d / range;
    const pace = Math.hypot(q.vx, q.vz);
    return (
      lit *
      lerp(2.8, 0.5, k) *
      lerp(1, 0.5, q.crouch) *
      (pace > 5.4 ? 1.25 : 1) *
      // Sharper on the second night than on the first.
      (this.heat ? 1.06 : 0.72) *
      (g.mind === 'search' ? 0.6 : 1) *
      0.62 ** this.mercy *
      this.dull
    );
  }

  /** The dog has something to say, over there. Returns how many it drew. */
  distract(at: Point): number {
    Object.assign(this.bark, { x: at.x, z: at.z, left: 9 });
    let drawn = 0;
    for (const g of this.guards) {
      if (g.mind === 'run' && g.blind < 0.6) continue;
      if (Math.hypot(at.x - g.x, at.z - g.z) > 78) continue;
      this.turnTo(g, 'dog');
      // Not all to the one stone.
      const a = g.n * 1.9;
      g.to = { x: at.x + Math.sin(a) * 2.2, z: at.z + Math.cos(a) * 2.2 };
      g.sure *= 0.4;
      drawn++;
    }
    return drawn;
  }

  /** `aside` metres to the right of her way at `s`, or on it if he could not stand there. */
  beside(s: number, aside: number): Point {
    const p = this.at(s);
    const a = this.at(s - 3);
    const b = this.at(s + 3);
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const q = { x: p.x - ((b.z - a.z) / d) * aside, z: p.z + ((b.x - a.x) / d) * aside };
    return this.stands(q.x, q.z) && Math.abs(this.height(q.x, q.z) - this.height(p.x, p.z)) < 1.5 ? q : p;
  }
  /** Her way from `s` to `to`, whichever is further on, a step at a time. */
  stretch(s: number, to: number, aside = 0): Point[] {
    const out: Point[] = [];
    const n = Math.ceil(Math.abs(to - s) / 3);
    for (let i = 1; i <= n; i++) out.push(this.beside(lerp(s, to, i / n), aside));
    return out;
  }
  /** How far along her way this is. */
  where(q: Point): number {
    let best = Infinity;
    let s = 0;
    this.route.forEach((p, i) => {
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < best) [best, s] = [d, this.lengths[i]];
    });
    return s;
  }
  /** Ground that something on four legs would run over. */
  open(x: number, z: number): boolean {
    return this.stands(x, z);
  }
  /** Stands him somewhere, on his beat. */
  put(g: Guard, p: Point, s: number): void {
    this.post(g, s);
    Object.assign(g, { x: p.x, z: p.z, y: this.ground.heightAt(p.x, p.z), speed: 0 });
  }

  /** Nobody is looking for her: they go on strolling, all but whoever has something else to do. */
  idle(dt: number): void {
    this.clock += dt;
    for (const g of this.guards) if (!g.rest) this.think(g, dt, NOBODY, () => {});
  }

  height(x: number, z: number): number {
    return this.ground.heightAt(x, z);
  }
  /** How much stands about here to get in the way of a picture: trees, walls, a gable. */
  crowded(x: number, z: number): number {
    let n = 0;
    for (const r of [0, 0.8, 1.7, 2.6])
      for (let a = 0; a < (r ? 8 : 1); a++) {
        const px = x + Math.sin(a * 0.785) * r;
        const pz = z + Math.cos(a * 0.785) * r;
        if (this.ground.roof(px, pz) > this.ground.heightAt(px, pz) + 0.6) n += 3 - r;
      }
    return n;
  }
  /** Not within sight of this place, for now. */
  away30(g: Guard, from: Point): void {
    if (Math.hypot(g.x - from.x, g.z - from.z) > 40) return;
    const s = Math.min(this.along + 55 + g.n * 20, this.length - 20);
    this.post(g, s);
    this.turnTo(g, 'beat');
  }
  /** His beat is wherever he has got to. */
  private settle(g: Guard): void {
    const { x, z, y } = g;
    this.post(g, this.where(g));
    Object.assign(g, { x, z, y });
  }
  /** Done with whatever he was told to do. He strolls off well to the side of her, and then goes back to his beat. */
  off(g: Guard): void {
    this.turnTo(g, 'dog');
    g.to = { x: g.x + Math.sin(g.yaw) * 22, z: g.z + Math.cos(g.yaw) * 22 };
    Object.assign(this.bark, { x: g.to.x, z: g.to.z, left: 6 });
    g.sure = 0;
    this.grace = 5;
  }

  /** All four of them close behind her, and running. */
  chaseHer(q: Quarry, behind: number): void {
    this.rush = 0;
    this.cut = -1;
    this.follow(q);
    const p: Point = { x: 0, z: 0 };
    this.guards.forEach((g, i) => {
      // On her own track, where there is sure to be ground to stand on.
      const s = this.along - behind - i * 2.6;
      const on = this.at(Math.max(0, s) + 2);
      this.at(Math.max(0, s), p);
      const yaw = Math.atan2(on.x - p.x, on.z - p.z);
      const wide = [-1.5, 1.7, -3.4, 3.6][i];
      const x = p.x + Math.cos(yaw) * wide;
      const z = p.z - Math.sin(yaw) * wide;
      if (this.stands(x, z)) [p.x, p.z] = [x, z];
      this.turnTo(g, 'run');
      Object.assign(g, { x: p.x, z: p.z, y: this.ground.heightAt(p.x, p.z), sure: 1, sees: true, blind: 0, speed: 0, shouted: 99 });
      g.yaw = g.torch = Math.atan2(q.x - g.x, q.z - g.z);
    });
  }

  /** One of them has been told to cut her off, and the seconds since. */
  private cut = -1;
  /** The race. Whoever keeps going wins it, and hears them all the way. */
  private race(g: Guard, dt: number, q: Quarry, d: number, emit: (e: HuntEvent) => void): void {
    g.t += dt;
    g.shouted += dt;
    g.sees = true;
    g.sure = 1;
    const a = Math.atan2(q.x - g.x, q.z - g.z);
    // To either side of her until they are all but on top of her, or all there is to see is the back of a coat.
    const wide = clamp((d - 1.4) / 2.2) * [-1.8, 1.9, -3.2, 3.3][g.n];
    g.to = { x: q.x + Math.cos(a) * wide, z: q.z - Math.sin(a) * wide };
    const gap = 3.5 + g.n * 2.2;
    const own = (this.rush < 3 ? 4.4 : 5.1) - Math.min(1.5, this.mercy * 0.4);
    let pace = d < 1.15 ? 0 : own + clamp((d - gap) * 0.7, 0, 3);
    // Near the end of it one of them comes up past her on the outside to get in front, and has not the wind for it.
    if (g.n === 1 && this.cut >= 0 && this.cut < 5) {
      const v = Math.hypot(q.vx, q.vz);
      const on = this.at(Math.min(this.length, this.along + 9));
      const way = v > 2 ? Math.atan2(q.vx, q.vz) : Math.atan2(on.x - q.x, on.z - q.z);
      const [s, c] = [Math.sin(way), Math.cos(way)];
      const up = this.cut < 3 ? 3.5 : -8;
      g.to = { x: q.x + s * up + c * 3.6, z: q.z + c * up - s * 3.6 };
      pace = this.cut < 3 ? Math.max(own, v) + 2.6 : 2.2;
    }
    if (d < 1.15 && Math.abs(q.y - g.y) < 1.8) {
      g.shouted = 0;
      emit({ kind: 'grab', guard: g });
      return;
    }
    this.step(g, dt, pace, 9);
    g.torch = dampAngle(g.torch, a + Math.sin(this.clock * 7 + g.n * 2) * 0.1, 9, dt);
    g.tilt = damp(g.tilt, clamp((q.y + 0.9 - g.y - 1.2) / Math.max(4, d), -0.7, 0.6) + Math.sin(this.clock * 9 + g.n) * 0.03, 8, dt);
  }

  update(dt: number, q: Quarry, emit: (e: HuntEvent) => void): void {
    this.clock += dt;
    this.grace -= dt;
    this.bark.left -= dt;
    this.hidden =
      !q.riding &&
      q.crouch > 0.6 &&
      (this.clumps.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < c.r) || this.ground.cover(q.x, q.z) > 0.72);
    this.follow(q);
    if (this.rush >= 0) {
      this.rush += dt;
      if (this.cut >= 0) this.cut += dt;
      else if (this.length - this.along < 52 && this.rush > 3) {
        this.cut = 0;
        emit({ kind: 'cut', guard: this.guards[0] });
      }
    }
    let top = 0;
    for (const g of this.guards) {
      const d = Math.hypot(q.x - g.x, q.z - g.z);
      if (this.rush >= 0) this.race(g, dt, q, d, emit);
      else this.think(g, dt, q, emit);
      const near = clamp(1 - d / 45) * 0.35;
      top = Math.max(top, near, g.mind === 'run' ? 1 : g.mind === 'search' ? 0.55 : Math.max(near, g.sure * 0.7));
    }
    this.alert = damp(this.alert, top, top > this.alert ? 4 : 0.7, dt);
  }

  /** How far along her way she has come. */
  private follow(q: Quarry): void {
    let best = Infinity;
    for (let i = 0; i < this.route.length; i++) {
      const p = this.route[i];
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < best) [best, this.along] = [d, this.lengths[i]];
    }
    this.astray = best;
  }
  /** Metres between her and the nearest of her way. */
  astray = 0;

  private think(g: Guard, dt: number, q: Quarry, emit: (e: HuntEvent) => void): void {
    g.t += dt;
    g.shouted += dt;
    g.lit = clamp(g.lit + dt * 2.5);
    const dx = q.x - g.x;
    const dz = q.z - g.z;
    const d = Math.hypot(dx, dz);
    const rate = this.grace > 0 ? 0 : this.noticing(g, q, d);
    g.sees = rate > 0;
    g.sure = clamp(g.sure + (g.sees ? rate : -0.4) * dt);

    if (g.mind !== 'run') {
      if (g.sure >= 1) {
        this.turnTo(g, 'run');
        g.blind = 0;
        g.shouted = 0;
        emit({ kind: 'shout', guard: g });
        for (const o of this.guards) {
          if (o === g || o.mind === 'run' || Math.hypot(o.x - g.x, o.z - g.z) > (this.heat ? 55 : 48) || this.mercy > 1) continue;
          this.turnTo(o, 'look');
          o.to = { x: q.x, z: q.z };
          o.wait = 0;
        }
      } else if (g.sure > 0.34 && g.sees) {
        if (g.mind !== 'look' || g.t > 2) {
          if (g.mind !== 'look') emit({ kind: 'heard', guard: g });
          this.turnTo(g, 'look');
          g.wait = 0.7;
        }
        g.to = { x: q.x, z: q.z };
      } else if (g.mind === 'beat' && this.grace < 0 && d < (q.riding ? 30 : 11) && Math.hypot(q.vx, q.vz) > (q.riding ? 6 : 5.6)) {
        // Running feet, or hooves.
        emit({ kind: 'heard', guard: g });
        this.turnTo(g, 'look');
        g.to = { x: q.x, z: q.z };
        g.wait = 1;
      }
    }

    let aim = g.yaw;
    let pace = 0;
    const toX = () => g.to.x - g.x;
    const toZ = () => g.to.z - g.z;
    const far = () => Math.hypot(toX(), toZ());
    switch (g.mind) {
      case 'beat': {
        const { order } = g;
        if (order) {
          const { path } = order;
          while (path.length && (Math.hypot(path[0].x - g.x, path[0].z - g.z) < 1.3 || g.stuck > 0.9)) {
            path.shift();
            g.stuck = 0;
          }
          if (!path.length && order.last) {
            // That was all. He stays about there.
            this.settle(g);
            break;
          }
          if (path.length && order.pace > 0) {
            g.to = { ...path[0] };
            pace = order.pace;
          }
          if (order.aim) aim = Math.atan2(order.aim.x - g.x, order.aim.z - g.z);
          else aim = (path.length ? Math.atan2(toX(), toZ()) : g.yaw) + Math.sin(this.clock * 1.5 + g.n) * (path.length ? 0.32 : 0.9);
          break;
        }
        // Left well behind, out of her sight, he is sent on ahead.
        if (g.station < this.along - 48 && d > 62 && this.grace < 0 && this.clock < LONG) {
          const ahead = Math.max(this.along + 66, ...this.guards.filter((o) => o !== g).map((o) => o.station + (this.heat ? 88 : 95)));
          if (ahead < this.length - 60) {
            this.post(g, ahead);
            return;
          }
        }
        const end = g.ends[g.leg];
        g.to.x = end.x;
        g.to.z = end.z;
        if (g.wait > 0) {
          g.wait -= dt;
          aim = g.yaw + Math.sin(g.t * 1.25 + g.n) * 1.05;
          if (g.wait <= 0) g.leg = g.leg ? 0 : 1;
        } else if (far() < 1.2 || g.stuck > 1.2) {
          g.wait = 1.7 + this.rng() * 1.2;
          g.t = 0;
          g.stuck = 0;
        } else {
          pace = STROLL + this.heat * 0.15;
          aim = Math.atan2(toX(), toZ()) + Math.sin(this.clock * 0.9 + g.n * 2.1) * 0.55;
        }
        break;
      }
      case 'look':
        aim = Math.atan2(toX(), toZ()) + Math.sin(g.t * 1.6) * 0.16;
        if (g.t > g.wait) pace = g.sees ? 0.9 : this.heat ? 3 : 2.7;
        if (far() < 2 || g.stuck > 1.5) this.turnTo(g, 'search');
        break;
      case 'dog':
        aim = Math.atan2(this.bark.x - g.x, this.bark.z - g.z) + Math.sin(g.t * 2) * 0.12;
        if (far() > 1.4 && g.t > 0.5) pace = this.away ? 6 : 3.1;
        if ((this.bark.left < 0 && (far() < 6 || g.t > 14)) || g.stuck > 2.5) this.turnTo(g, 'beat');
        break;
      case 'run': {
        if (g.sees) {
          g.blind = 0;
          g.to = { x: q.x + q.vx * 0.12, z: q.z + q.vz * 0.12 };
        } else if ((g.blind += dt) < 0.7) g.to = { x: q.x, z: q.z }; // He heard which way she went.
        aim = Math.atan2(toX(), toZ());
        // Heavy boots: he cannot keep it up.
        pace = this.pace * (1 - 0.16 * smoothstep(8, 20, g.t));
        if (g.t < 0.35) pace = 0;
        if (d < (q.riding ? 1.9 : 1.15) && Math.hypot(q.vx, q.vz) < 9 && Math.abs(q.y - g.y) < 1.8) {
          g.shouted = 0;
          emit({ kind: 'grab', guard: g });
          return;
        }
        if (g.blind > 1.6 || d > 44 || g.t > 26 || (far() < 1.5 && !g.sees)) {
          emit({ kind: 'lost', guard: g });
          this.turnTo(g, 'search');
          g.sure = 0.3;
        }
        break;
      }
      case 'search': {
        // Round about where he lost her, a few steps and a look at a time.
        const leg = Math.floor(g.t / 2.6);
        const a = g.n * 2.4 + leg * 2.2;
        if (leg !== g.wait) {
          g.wait = leg;
          if (leg > 0) g.to = { x: g.x + Math.sin(a) * 6, z: g.z + Math.cos(a) * 6 };
        }
        aim = (far() > 1 ? Math.atan2(toX(), toZ()) : g.yaw) + Math.sin(g.t * 2.2) * 0.75;
        if (far() > 1.2 && g.t % 2.6 < 1.7) pace = 2.5;
        if (g.t > (this.heat ? 7.5 : 7)) {
          this.turnTo(g, 'beat');
          g.wait = 0;
        }
        break;
      }
    }
    this.step(g, dt, pace, g.mind === 'run' ? 9 : 4.5);
    g.torch = dampAngle(g.torch, aim, g.mind === 'run' ? 9 : g.mind === 'beat' && !g.order?.aim ? 2.6 : 5, dt);
    if (pace < 0.1 && (g.mind !== 'beat' || g.order)) g.yaw = dampAngle(g.yaw, g.torch, 4, dt);
    const drop = (this.ground.heightAt(g.x + Math.sin(g.torch) * 13, g.z + Math.cos(g.torch) * 13) - g.y - 0.5) / 13;
    g.tilt = damp(
      g.tilt,
      clamp((g.mind === 'run' && d < 25) || (g.order?.aim && d < 9) ? (q.y + 0.9 - g.y - 1.2) / Math.max(4, d) : drop, -0.7, 0.6),
      5,
      dt,
    );
  }

  /** How steep the ground is there. */
  private fall(x: number, z: number): number {
    const { ground } = this;
    return Math.hypot(ground.heightAt(x + 0.75, z) - ground.heightAt(x - 0.75, z), ground.heightAt(x, z + 0.75) - ground.heightAt(x, z - 0.75)) / 1.5;
  }

  /** Walks him towards where he is going, round what he cannot climb. */
  private step(g: Guard, dt: number, pace: number, turn: number): void {
    const { ground } = this;
    g.speed = damp(g.speed, pace, 6, dt);
    if (pace > 0.05) {
      let want = Math.atan2(g.to.x - g.x, g.to.z - g.z);
      if (g.stuck > 0.25) want += g.side * Math.min(1.9, 0.7 + g.stuck);
      g.yaw = dampAngle(g.yaw, want, turn, dt);
    }
    if (g.speed < 0.05) return;
    const h0 = ground.heightAt(g.x, g.z);
    const fx = Math.sin(g.yaw);
    const fz = Math.cos(g.yaw);
    const rise = (ground.heightAt(g.x + fx * 1.5, g.z + fz * 1.5) - h0) / 1.5;
    const go = g.speed * clamp(1 - rise * 0.6, 0.4, 1.1) * dt;
    const ox = g.x;
    const oz = g.z;
    g.x += fx * go;
    g.z += fz * go;
    // Up and over a field wall, as she can; round anything higher.
    const top = ground.roof(g.x, g.z);
    if (top > h0 + 0.45 && top < h0 + 1.4) g.y = damp(g.y, top, 14, dt);
    else {
      const p = { x: g.x, y: h0, z: g.z };
      if (top > h0 + 1.4 || g.y < h0 + 0.3) ground.push(p);
      g.x = p.x;
      g.z = p.z;
      const h = ground.heightAt(g.x, g.z);
      if (h < ground.sea - 0.3 || Math.abs(h - h0) > Math.max(0.3, go * 1.6) || (Math.abs(rise) > CLIFF && Math.abs(rise) > this.fall(ox, oz) * 0.9)) {
        g.x = ox;
        g.z = oz;
      }
      g.y = damp(g.y, ground.heightAt(g.x, g.z), 16, dt);
    }
    const gone = Math.hypot(g.x - ox, g.z - oz);
    if (gone < go * 0.35) {
      if (g.stuck === 0) g.side = this.rng() < 0.5 ? 1 : -1;
      g.stuck += dt;
    } else g.stuck = Math.max(0, g.stuck - dt * 0.7);
  }

  /** After she is caught: they go back to their beats, further off from where she stands. */
  scatter(q: Point): void {
    this.mercy++;
    // Let go again, she has a while before anybody is sharp.
    this.dull = 0.35;
    this.follow({ x: q.x, z: q.z } as Quarry);
    this.begin(this.along);
    this.alert = 0;
  }
}
