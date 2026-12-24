/**
 * How the sheep think and how Bosun works them. No drawing here, and nothing of the island:
 * everything is on the flat, in the field's own frame (see course.ts).
 */
import { clamp, lerp, smoothstep } from '../core/math';
import { EWES, FIELD, FIXED, GATES, PEN, SET, inPen, pen, penGate, type Rail } from './course';

export type Order = 'come by' | 'away' | 'walk up' | 'lie down';

export interface Ewe {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  /** 0 easy .. 1 about to bolt. */
  fear: number;
  graze: number;
  /** Nerve: some look for a way out sooner than others. */
  flighty: number;
  /** While it lasts, she has broken from the rest. */
  broke: number;
  penned: boolean;
}

export interface Dog {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/** They mind him from this far. */
const FLIGHT = 13;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far they lean from the way the dog sends them, radians. */
const WILFUL = 0.34;

export class Flock {
  readonly ewes: Ewe[] = [];
  /** Middle of the flock, how spread it is and how it moves. */
  x = SET.x;
  z = SET.z;
  spread = 2;
  vx = 0;
  vz = 0;
  /** The worst fright among them. */
  fear = 0;
  private age = 0;
  private mood = 0;
  /** The pen's gate, 1 open. */
  gate = 1;
  private rails: Rail[] = [...FIXED, penGate(1)];

  /** `nerve` is how much mind of their own they have: 1 is a fair test of a good dog. */
  constructor(
    private rng: () => number,
    private nerve = 1,
  ) {
    this.mood = rng() * 6.283;
    for (let i = 0; i < EWES; i++) {
      const a = (i / EWES) * 6.283 + rng();
      const r = i ? 1.3 + rng() * 0.9 : 0;
      this.ewes.push({
        x: SET.x + Math.sin(a) * r,
        z: SET.z + Math.cos(a) * r,
        vx: 0,
        vz: 0,
        yaw: rng() * 6.283,
        speed: 0,
        fear: 0,
        graze: 1,
        flighty: (0.8 + rng() * 0.45) * (0.7 + 0.3 * nerve),
        broke: 0,
        penned: false,
      });
    }
    this.measure();
  }

  /** The middle of those he still has to bring: once some are in the pen, they are done with. */
  private measure(): void {
    const left = EWES - this.penned || EWES;
    const counts = (e: Ewe) => left === EWES || !e.penned;
    let x = 0,
      z = 0,
      vx = 0,
      vz = 0,
      fear = 0;
    for (const e of this.ewes) {
      if (!counts(e)) continue;
      x += e.x / left;
      z += e.z / left;
      vx += e.vx / left;
      vz += e.vz / left;
      fear = Math.max(fear, e.fear);
    }
    let s = 0;
    for (const e of this.ewes) if (counts(e)) s = Math.max(s, Math.hypot(e.x - x, e.z - z));
    Object.assign(this, { x, z, vx, vz, fear, spread: s });
  }
  get penned(): number {
    return this.ewes.reduce((n, e) => n + (e.penned ? 1 : 0), 0);
  }

  update(dt: number, dog: Dog, calm: number, handler: { x: number; z: number }): void {
    this.rails[FIXED.length] = penGate(this.gate);
    const cx = this.x - dog.x;
    const cz = this.z - dog.z;
    const cd = Math.hypot(cx, cz) || 1;
    // Sheep have ideas of their own about the way, and change them.
    this.age += dt;
    const whim = WILFUL * this.nerve * (Math.sin(this.age * 0.37 + this.mood) + Math.sin(this.age * 0.83 + this.mood * 2.3) * 0.6);
    const wc = Math.cos(whim);
    const ws = Math.sin(whim);
    const inside = this.penned;
    for (const e of this.ewes) {
      const dx = e.x - dog.x;
      const dz = e.z - dog.z;
      const d = Math.hypot(dx, dz) || 0.01;
      // Coming straight at her frightens her far more than going round.
      const closing = Math.max(0, (dog.vx * dx + dog.vz * dz) / d);
      const near = clamp((FLIGHT * e.flighty - d) / FLIGHT);
      const press = clamp(near ** 1.15 * (1 + 0.12 * closing) * calm * 1.35);
      // Lying still he is only a dog, unless he is all but on top of her.
      const still = Math.hypot(dog.vx, dog.vz) < 0.4;
      const fright = Math.max(0, (still ? 2.4 : 5.2) - d) * 0.3 + Math.max(0, closing - 2.6) * near * 0.42;
      e.fear = clamp(e.fear + (fright * e.flighty - 0.3) * dt);
      e.broke = Math.max(0, e.broke - dt);
      if (e.fear > 0.92 && e.broke === 0 && this.rng() < dt * 1.6) e.broke = 1.4 + this.rng() * 1.6;

      // Away from him, half her own way and half the flock's.
      let ax = 0.45 * (dx / d) + 0.55 * (cx / cd);
      let az = 0.45 * (dz / d) + 0.55 * (cz / cd);
      const sx = ax * wc - az * ws;
      az = ax * ws + az * wc;
      ax = sx;
      if (e.broke) {
        ax = dx / d;
        az = dz / d;
      }
      const pace = press < 0.05 ? 0 : lerp(0.35, 2.7, press) + 3.6 * smoothstep(0.45, 1, e.fear);
      let wx = ax * pace;
      let wz = az * pace;
      // Safety in numbers, the more so with a dog about.
      const mx = this.x - e.x;
      const mz = this.z - e.z;
      const m = Math.hypot(mx, mz) || 0.01;
      const pull = e.broke ? 0 : clamp((m - 1.1) / 3) * (0.35 + 1.5 * Math.min(1, press * 1.6) + 0.5 * e.fear);
      wx += (mx / m) * pull + (e.broke ? 0 : this.vx * 0.25 * press);
      wz += (mz / m) * pull + (e.broke ? 0 : this.vz * 0.25 * press);
      // Not too near her on the post, either.
      const hx = e.x - handler.x;
      const hz = e.z - handler.z;
      const h = Math.hypot(hx, hz) || 0.01;
      if (h < 3.2) {
        wx += (hx / h) * (3.2 - h) * 0.9;
        wz += (hz / h) * (3.2 - h) * 0.9;
      }
      // An opening ahead draws them, once they are being moved towards it.
      const speed = Math.hypot(wx, wz);
      if (speed > 0.4 && !e.penned) {
        for (const g of [...GATES, PEN]) {
          const ox = g.x - e.x;
          const oz = g.z - e.z;
          const ahead = ox * g.nx + oz * g.nz;
          const off = Math.abs(-ox * g.nz + oz * g.nx);
          if (ahead < -0.2 || ahead > 7 || off > g.half + ahead * 0.6) continue;
          if ((wx * g.nx + wz * g.nz) / speed < 0.35) continue;
          const o = Math.hypot(ox + g.nx * 1.5, oz + g.nz * 1.5) || 1;
          const k = (g === PEN ? 0.75 : 0.45) * (1 - ahead / 9);
          wx = lerp(wx, ((ox + g.nx * 1.5) / o) * speed, k);
          wz = lerp(wz, ((oz + g.nz * 1.5) / o) * speed, k);
        }
      }
      if (e.penned) {
        // In: they crowd to the back and settle.
        const p = pen(0, PEN.deep * 0.58);
        const bx = p.x - e.x;
        const bz = p.z - e.z;
        const b = Math.hypot(bx, bz) || 0.01;
        const k = clamp((b - 0.5) * 1.4) * 1.1;
        wx = (bx / b) * k;
        wz = (bz / b) * k;
      }
      // The last one or two hate to be alone. Left at the pen's side, they find their own way round to the mouth and in.
      if (!e.penned && !e.broke && inside >= EWES - 2) {
        const px = e.x - PEN.x;
        const pz = e.z - PEN.z;
        if (Math.hypot(px, pz) < 7) {
          const along = px * PEN.nx + pz * PEN.nz;
          const across = pz * PEN.nx - px * PEN.nz;
          const p = this.way(across, along);
          const o = Math.hypot(p.x - e.x, p.z - e.z) || 1;
          wx = ((p.x - e.x) / o) * 1.5;
          wz = ((p.z - e.z) / o) * 1.5;
        }
      }
      // Elbow room.
      for (const o of this.ewes) {
        if (o === e) continue;
        const sx = e.x - o.x;
        const sz = e.z - o.z;
        const s = Math.hypot(sx, sz) || 0.01;
        const room = e.penned ? 0.75 : 1.05;
        if (s < room) {
          wx += (sx / s) * (room - s) * 3;
          wz += (sz / s) * (room - s) * 3;
        }
      }
      // The field has a hedge's worth of sense at its edges.
      wx -= Math.sign(e.x) * Math.max(0, Math.abs(e.x) - FIELD.half + 2) * 0.8;
      wz -= Math.max(0, e.z - FIELD.far + 2) * 0.8 + Math.min(0, e.z - FIELD.back) * 0.8;

      const quick = Math.hypot(wx, wz);
      const top = e.fear > 0.5 || e.broke ? 6.2 : 3;
      const k = quick > top ? top / quick : 1;
      const ease = 1 - Math.exp(-(quick > e.speed ? 2.6 : 3.2) * dt);
      e.vx += (wx * k - e.vx) * ease;
      e.vz += (wz * k - e.vz) * ease;
      this.fence(e, dt);
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      e.speed = Math.hypot(e.vx, e.vz);
      if (e.speed > 0.18) {
        const turn = wrap(Math.atan2(e.vx, e.vz) - e.yaw);
        e.yaw = wrap(e.yaw + clamp(turn, -1, 1) * Math.min(1, dt * (3 + e.speed * 2)));
      } else if (press > 0.02) {
        // Standing, they turn and look at him.
        const turn = wrap(Math.atan2(-dx, -dz) - e.yaw);
        if (Math.abs(turn) > 0.6) e.yaw = wrap(e.yaw + clamp(turn, -1, 1) * dt * 1.4);
      }
      const grazing = press < 0.03 && e.fear < 0.1 && e.speed < 0.2 ? 1 : 0;
      e.graze += (grazing - e.graze) * (1 - Math.exp(-(grazing ? 0.5 : 5) * dt));
      if (inPen(e.x, e.z)) e.penned = true;
    }
    this.measure();
  }

  /** Where a ewe outside heads for next to come in at the mouth, going round the open gate if she is behind it. */
  private way(across: number, along: number): { x: number; z: number } {
    if (Math.abs(across) < PEN.half - 0.3) return pen(0, 1.6);
    if (across < 0) return along < -1.2 ? pen(0, -1.5) : pen(-PEN.half - 1.3, -1.8);
    const g = penGate(this.gate);
    const [hx, hz, tx, tz] = [g.x1 - PEN.x, g.z1 - PEN.z, g.x2 - PEN.x, g.z2 - PEN.z];
    const flat = (x: number, z: number) => [z * PEN.nx - x * PEN.nz, x * PEN.nx + z * PEN.nz] as const;
    const [ha, hl] = flat(hx, hz);
    const [ta, tl] = flat(tx, tz);
    // Which side of the gate she is on.
    const behind = (across - ha) * (hl - tl) + (along - hl) * (ta - ha) > 0;
    if (behind && along > tl - 0.5) return pen(ta + 0.9, tl - 0.9);
    return behind ? pen(0.4, tl - 0.9) : pen(0, 0.4);
  }

  /** Hurdles turn them, and cannot be walked through. */
  private fence(e: Ewe, dt: number): void {
    for (const r of this.rails) {
      const lx = r.x2 - r.x1;
      const lz = r.z2 - r.z1;
      const t = clamp(((e.x - r.x1) * lx + (e.z - r.z1) * lz) / (lx * lx + lz * lz));
      const nx = e.x - (r.x1 + lx * t);
      const nz = e.z - (r.z1 + lz * t);
      const d = Math.hypot(nx, nz) || 0.001;
      const room = 0.42;
      if (d > 1) continue;
      const into = (e.vx * nx + e.vz * nz) / d;
      if (into < 0) {
        const k = clamp((1 - d) / (1 - room));
        e.vx -= (nx / d) * into * k;
        e.vz -= (nz / d) * into * k;
      }
      if (d < room) {
        const out = Math.min(room - d, 3 * dt);
        e.x += (nx / d) * out;
        e.z += (nz / d) * out;
      }
    }
  }
}

/** The order a good handler would give now, to bring them towards `goal`. */
export function advice(dog: Dog, flock: Flock, goal: { x: number; z: number }, order: Order): Order {
  if (flock.fear > 0.5 || (order === 'lie down' && flock.fear > 0.32)) return 'lie down';
  const at = Math.atan2(dog.x - flock.x, dog.z - flock.z);
  const off = wrap(Math.atan2(flock.x - goal.x, flock.z - goal.z) - at);
  // Once he is walking them on, small wanderings are let go.
  if (Math.abs(off) < (order === 'walk up' ? 0.42 : 0.16)) return 'walk up';
  // Already going round, and nearly there: keep going, sooner than turn back.
  return off < 0 ? 'come by' : 'away';
}

/** What Bosun does with an order: where to run to next, and how fast. */
export class Work {
  order: Order = 'lie down';
  /** Asked twice to walk up, he comes on faster. */
  brisk = false;
  /** The first cast, out and round behind them. It ends by itself when he is behind. */
  casting = false;
  readonly to = { x: 0, z: 0 };
  pace = 0;
  /** How much weight he has with the sheep: less when he is down. */
  calm = 0.6;

  give(order: Order, cast: boolean): void {
    this.brisk = order === 'walk up' && this.order === 'walk up' && !this.brisk;
    this.order = order;
    this.casting = cast && (order === 'come by' || order === 'away');
  }

  /** True when he has just come to the point behind them and lain down. */
  update(dt: number, dog: Dog, flock: Flock): boolean {
    const dx = dog.x - flock.x;
    const dz = dog.z - flock.z;
    const r = Math.hypot(dx, dz) || 0.01;
    const at = Math.atan2(dx, dz);
    let done = false;
    const { to } = this;
    switch (this.order) {
      case 'come by':
      case 'away': {
        const s = this.order === 'come by' ? -1 : 1;
        // Behind them, from where she stands.
        if (this.casting && Math.abs(wrap(at)) < 0.3 && r < 30) {
          this.casting = false;
          this.order = 'lie down';
          done = true;
          break;
        }
        const want = flock.spread + (this.casting ? 13 : 8);
        // Far off he swings wide; too close, he gives ground before he goes round.
        const wide = r < want - 1 ? 0.35 : r > want * 1.8 ? 0.95 : 0.6;
        const a = at + s * wide;
        const ring = r < want ? Math.min(want + 1.5, r + 4) : Math.max(want, r * (this.casting ? 0.62 : 0.8));
        to.x = flock.x + Math.sin(a) * ring;
        to.z = flock.z + Math.cos(a) * ring;
        this.pace = this.casting ? 9 : 6;
        break;
      }
      case 'walk up': {
        const stop = flock.spread + 2.6;
        to.x = flock.x + (dx / r) * Math.max(stop, r - 3);
        to.z = flock.z + (dz / r) * Math.max(stop, r - 3);
        this.pace = r < stop + 0.4 ? 0.4 : this.brisk ? 3.1 : r > 18 ? 3.4 : 1.7;
        break;
      }
      case 'lie down':
        break;
    }
    if (this.order === 'lie down') {
      to.x = dog.x;
      to.z = dog.z;
      this.pace = 0;
    }
    const calm = this.pace === 0 ? 0.35 : 1;
    this.calm += (calm - this.calm) * (1 - Math.exp(-3 * dt));
    return done;
  }
}
