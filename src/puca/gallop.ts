/** How the Púca goes: always forwards, following its own road, while she leans it from side to side and picks the moment to leap. */
import { angleTo, clamp, damp } from '../core/math';
import type { Collider } from '../core/types';
import type { Hazard, Light, Mark, Run } from './run';

/** Metres a second with no light in it, and what a run of clean lights adds. */
export const COLD = 18.5;
export const FIRE = 7;
const LEAP = 8.7;
/** Weight going up with the leap held, going up with it let go, and coming down. */
const HELD = 12.5;
const LET = 25;
const FALL = 17;
/** How far from the middle of its road it will be steered. */
const VERGE = 10.5;
/** How near is through a light, and how near is clean through. */
const REACH = 3.1;
const CLEAN = 1.6;
export const POOL_WIDE = 5.5;
export const BANK_WIDE = 7.5;
export const BANK_HIGH = 1.25;

export type News =
  | { kind: 'leap' }
  | { kind: 'land'; fall: number }
  | { kind: 'light'; index: number; clean: boolean }
  | { kind: 'miss'; index: number }
  | { kind: 'stumble' }
  | { kind: 'through' }
  | { kind: 'thrown'; wet: boolean }
  | { kind: 'home' };

export interface Reins {
  /** -1 left .. 1 right. */
  steer: number;
  leap: boolean;
  held: boolean;
}

/** The ground, and whatever solid stands near a point. */
export interface Going {
  heightAt(x: number, z: number): number;
  near(x: number, z: number): readonly Collider[];
  tide: number;
}

export class Gallop {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  vy = 0;
  grounded = true;
  s = 0;
  side = 0;
  /** 0 cold .. 1 burning. */
  fire = 0;
  streak = 0;
  taken = 0;
  missed = 0;
  /** Turn of the reins, eased, -1 left .. 1 right. */
  lean = 0;
  /** Seconds since it last tripped. */
  tripped = 9;
  /** How far up the ground is going under it, metres per metre. */
  slope = 0;
  readonly gone: boolean[];
  private nextLight = 0;
  private buffer = 0;
  private sinceGround = 0;
  private up = 0;
  private held = false;
  /** Leaping of its own accord, for as long as it takes to get over. */
  private over = false;
  private mark: Mark = { x: 0, z: 0, yaw: 0 };
  private at = { s: 0, side: 0 };
  readonly news: News[] = [];
  /** 0 to 3, after a bad go: the lights are wider, it goes a little slower, and it won't be ridden into a bog. */
  help = 0;

  constructor(
    readonly run: Run,
    private going: Going,
  ) {
    this.gone = run.lights.map(() => false);
    const m = run.at(0, 0, this.mark);
    this.x = m.x;
    this.z = m.z;
    this.yaw = m.yaw;
    this.y = going.heightAt(m.x, m.z);
  }

  /** The leap coming up, and how far off its near edge is. */
  ahead(out: { hazard: Hazard | null; far: number }): void {
    out.hazard = null;
    out.far = Infinity;
    for (const h of this.run.hazards) {
      const far = h.s - h.long / 2 - this.s;
      if (far > -h.long && far < out.far) {
        out.hazard = h;
        out.far = far;
      }
    }
  }
  get light(): Light | null {
    return this.run.lights[this.nextLight] ?? null;
  }

  /** Skip on to `s`: whatever hung before it is lost. */
  pass(s: number): void {
    while (this.light && this.light.s <= s + 4) {
      this.nextLight++;
      this.missed++;
    }
    this.streak = 0;
  }

  /** One step. `most` 0..1 holds it back, for setting off and pulling up. */
  update(dt: number, reins: Reins, most = 1): void {
    const { run, going, news } = this;
    this.lean = damp(this.lean, clamp(reins.steer, -1, 1), this.grounded ? 8 : 4, dt);
    this.tripped += dt;

    // Its own road, bent by her weight.
    run.at(this.s + 6 + this.speed * 0.3, 0, this.mark);
    const stray = Math.abs(this.side) - VERGE;
    const back = stray > 0 ? Math.min(0.9, stray * 0.16) * Math.sign(this.side) : 0;
    // At the edge of its road it will not go further out, however hard she leans.
    const out = this.lean * this.side > 0 ? 1 - clamp((Math.abs(this.side) - VERGE + 3) / 3) : 1;
    const want = this.mark.yaw - this.lean * 0.52 * out + back;
    const turn = clamp((angleTo(this.yaw, want) + this.shy()) * 6, -2.1, 2.1) * (this.grounded ? 1 : 0.55);
    this.yaw += turn * dt;

    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const h = (d: number) => going.heightAt(this.x + fx * d, this.z + fz * d);
    const rise = clamp((h(3.5) - h(-1)) / 4.5, -1.2, 1.2);
    this.slope = damp(this.slope, rise, 9, dt);
    const wet = going.tide - h(0);
    const pace = (COLD + FIRE * this.fire) * clamp(1 - rise * (rise > 0 ? 0.42 : 0.16), 0.5, 1.12) * (1 - 0.35 * clamp(wet)) * (1 - 0.05 * this.help) * most;
    if (this.grounded) this.speed = damp(this.speed, pace, this.tripped < 1 ? 0.7 : pace > this.speed ? 1.5 : 1.1, dt);

    this.buffer = reins.leap ? 0.17 : this.buffer - dt;
    this.sinceGround = this.grounded ? 0 : this.sinceGround + dt;
    const wall = this.grounded && this.s > 14 && this.lowWall(fx, fz);
    const bog = this.help > 0 && this.grounded && this.brink();
    if ((this.buffer > 0 && this.sinceGround < 0.1 && this.vy <= 0.5) || wall || bog) {
      this.vy = (wall && this.buffer <= 0 ? 6.4 : LEAP + this.fire * 0.5) + clamp(this.up * 0.35, 0, 2.5);
      this.grounded = false;
      this.held = true;
      this.over = bog;
      this.buffer = 0;
      this.sinceGround = 1;
      news.push({ kind: 'leap' });
    }

    this.x += fx * this.speed * dt;
    this.z += fz * this.speed * dt;
    this.bump();
    // The road under four legs, not every tussock on it.
    const g = Math.max(h(0) * 0.5 + (h(1.6) + h(-1.6)) * 0.25, going.tide - 1.1);
    if (this.grounded) {
      const climb = (g - this.y) / dt;
      // Over a brow at this pace the ground is left behind.
      if (g < this.y - 0.1 && climb < this.up - 26 * dt - 3 && g < this.y + this.up * dt - 0.3) {
        this.grounded = false;
        this.held = false;
        this.vy = clamp(this.up, -6, 5);
        this.sinceGround = 0;
      } else {
        this.up = damp(this.up, climb, 10, dt);
        this.y = g;
        this.vy = 0;
      }
    }
    if (!this.grounded) {
      if (!reins.held && !this.over) this.held = wall && this.held;
      this.vy -= (this.vy > 0 ? (this.held ? HELD : LET) : FALL) * dt;
      this.y += this.vy * dt;
      if (this.y <= g && this.vy < Math.max(2, this.up)) {
        const fall = Math.max(0, -this.vy + Math.min(0, rise * this.speed) * -0.2);
        this.y = g;
        this.vy = 0;
        this.up = 0;
        this.grounded = true;
        this.over = false;
        news.push({ kind: 'land', fall });
      }
    }

    const before = this.s;
    run.nearest(this.x, this.z, this.s - 3, this.s + 9, this.at);
    this.s = Math.max(this.s, this.at.s);
    this.side = this.at.side;
    if (most > 0.5) this.meet(before, going.tide - h(0));
    if (this.s >= run.length - 34 && before < run.length - 34) news.push({ kind: 'home' });
  }

  /** Lights, banks and bog between where it was and where it is. */
  private meet(before: number, wet: number): void {
    const { run, news } = this;
    const light = run.lights[this.nextLight];
    if (light && this.s >= light.s) {
      const off = Math.hypot(this.side - light.side, Math.max(0, Math.abs(this.y + 1.7 - light.y) - 0.5));
      const index = this.nextLight++;
      if (off < REACH + 0.6 * this.help) {
        const clean = off < CLEAN;
        this.gone[index] = true;
        this.taken++;
        this.streak = clean ? this.streak + 1 : 0;
        this.fire = clamp(this.fire + (clean ? 0.2 : 0.1));
        news.push({ kind: 'light', index, clean });
      } else {
        this.missed++;
        this.streak = 0;
        this.fire = Math.max(0, this.fire - 0.3);
        news.push({ kind: 'miss', index });
      }
    }
    for (const h of run.hazards) {
      if (h.kind === 'bank' && before < h.s && this.s >= h.s && Math.abs(this.side) < BANK_WIDE) {
        if (this.y - run.height(h.s) > BANK_HIGH * 0.62) continue;
        this.tripped = 0;
        this.fire = this.streak = 0;
        this.speed *= 0.42;
        this.vy = 4.6;
        this.grounded = this.held = false;
        news.push({ kind: 'stumble' });
      }
      if (h.kind === 'pool' && this.grounded && Math.abs(this.s - h.s) < h.long / 2 - 0.9 && Math.abs(this.side) < POOL_WIDE - 0.6)
        news.push({ kind: 'thrown', wet: false });
    }
    if (this.grounded && wet > 0.75) news.push({ kind: 'thrown', wet: true });
  }

  /** At the edge of a bog, and about to go into it. */
  private brink(): boolean {
    return this.run.hazards.some((h) => {
      const far = h.s - h.long / 2 - this.s;
      return h.kind === 'pool' && far < 1.2 && far > -1 && Math.abs(this.side) < POOL_WIDE + 1;
    });
  }

  /** It goes round trees and rocks by itself, however she leans: how far to turn for what is ahead. */
  private shy(): number {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let turn = 0;
    for (const reach of [6, 14]) {
      for (const c of this.going.near(this.x + sin * reach, this.z + cos * reach)) {
        if (c.y1 < this.y + 0.9 || c.y0 > this.y + 6) continue;
        const dx = c.x - this.x;
        const dz = c.z - this.z;
        const on = dx * sin + dz * cos;
        if (on < 0.5 || on > 19) continue;
        // Metres to the left of its nose.
        const off = dx * cos - dz * sin;
        const room = (c.kind === 'cylinder' ? c.r : Math.min(c.hx, c.hz) + 0.6) + 1.5 - Math.abs(off);
        if (room <= 0) continue;
        const need = -Math.sign(off || 1) * Math.min(0.6, Math.atan2(room, on) * 1.3);
        if (Math.abs(need) > Math.abs(turn)) turn = need;
      }
    }
    return turn;
  }

  /** A field wall just in front. Anything that low it takes in its stride. */
  private lowWall(fx: number, fz: number): boolean {
    const d = 1 + this.speed * 0.2;
    const x = this.x + fx * d;
    const z = this.z + fz * d;
    return this.going.near(x, z).some((c) => {
      const tall = c.y1 - this.y;
      return tall > 0.45 && tall < 2 && c.y0 < this.y + 1 && inside(c, x, z, 0.8);
    });
  }

  /** Into something it can neither leap nor get round. It is only smoke when it wants to be: it checks, and then goes through. */
  private bump(): void {
    if (this.tripped < 1.4 || this.s < 14) return;
    for (const c of this.going.near(this.x, this.z)) {
      if (this.y + 0.9 > c.y1 || this.y + 2.2 < c.y0 || !inside(c, this.x, this.z, 0.6)) continue;
      this.tripped = 0;
      this.streak = 0;
      this.fire *= 0.5;
      this.speed *= 0.62;
      this.news.push({ kind: 'through' });
      return;
    }
  }
}

function inside(c: Collider, x: number, z: number, pad: number): boolean {
  const dx = x - c.x;
  const dz = z - c.z;
  if (c.kind === 'cylinder') return dx * dx + dz * dz < (c.r + pad) ** 2;
  const s = Math.sin(c.yaw);
  const o = Math.cos(c.yaw);
  return Math.abs(dx * o - dz * s) < c.hx + pad && Math.abs(dx * s + dz * o) < c.hz + pad;
}
