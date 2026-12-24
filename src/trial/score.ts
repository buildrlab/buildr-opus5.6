/** Points for each part of the work, taken off as the judge sees faults, as at a real trial. */
import { GATES, PEN, SET } from './course';
import type { Dog, Flock } from './flock';

export type Part = 'outrun' | 'lift' | 'fetch' | 'drive' | 'pen' | 'time';
export const FULL: Record<Part, number> = { outrun: 10, lift: 10, fetch: 25, drive: 25, pen: 20, time: 10 };
export const PARTS = Object.keys(FULL) as Part[];
export const TOTAL = 100;
export const CLOCK = 180;

export type News = 'behind' | 'lifted' | 'gate' | 'missed' | 'round' | 'penned';

const KEY = 'skerrylight:trial';
export function best(): number {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}
export function keepBest(points: number): boolean {
  if (points <= best()) return false;
  try {
    localStorage.setItem(KEY, String(points));
  } catch {
    /* private windows keep nothing */
  }
  return true;
}

export class Judge {
  part: Part = 'outrun';
  left = CLOCK;
  readonly points: Record<Part, number> = { ...FULL };
  /** Faults in each part, before rounding. */
  private lost: Record<Part, number> = { outrun: 0, lift: 0, fetch: 0, drive: 0, pen: 0, time: 0 };
  private was = { x: SET.x, z: SET.z };
  private age = 0;

  /** Returns what has just happened, if it is worth saying. */
  watch(dt: number, flock: Flock, dog: Dog, behind: boolean): News | null {
    this.left = Math.max(0, this.left - dt);
    this.age += dt;
    const { lost } = this;
    const near = Math.hypot(dog.x - flock.x, dog.z - flock.z);
    // Rattled sheep are a fault wherever it happens.
    const part = this.part;
    if (part !== 'time') lost[part] += Math.max(0, flock.fear - 0.35) * 5 * dt + Math.max(0, flock.spread - 3.8) * 0.5 * dt;
    let news: News | null = null;
    switch (part) {
      case 'outrun':
        // Too tight, and they are away before he is behind them.
        lost.outrun += Math.max(0, 9 - near) * 0.9 * dt + Math.hypot(flock.vx, flock.vz) * 0.6 * dt;
        if (behind || (this.age > 4 && dog.z > flock.z + 4 && Math.abs(dog.x - flock.x) < 6)) {
          this.part = 'lift';
          news = 'behind';
        }
        break;
      case 'lift':
        lost.lift += Math.max(0, Math.hypot(flock.vx, flock.vz) - 2.4) * 2 * dt;
        if (SET.z - flock.z > 5 || Math.hypot(flock.x - SET.x, flock.z - SET.z) > 9) {
          this.part = 'fetch';
          news = 'lifted';
        }
        break;
      case 'fetch':
        lost.fetch += this.stray(flock, SET, GATES[0], 1.6) * dt;
        news = this.through(0, flock, 'fetch', 'drive');
        break;
      case 'drive':
        lost.drive += this.stray(flock, GATES[0], GATES[1], 3.2) * dt;
        news = this.through(1, flock, 'drive', 'pen');
        break;
      case 'pen':
        // Every time they are brought to the mouth and slip by.
        if (flock.penned === flock.ewes.length) {
          this.part = 'time';
          news = 'penned';
        } else {
          const d = Math.hypot(flock.x - PEN.x, flock.z - PEN.z);
          // A good pen is a short one.
          this.penning += dt;
          if (this.penning > 20) lost.pen += 0.22 * dt;
          if (d < 5) this.close = true;
          else if (d > 9 && this.close) {
            this.close = false;
            lost.pen += 4;
          }
        }
        break;
      case 'time':
        break;
    }
    for (const p of PARTS) this.points[p] = Math.max(0, Math.round(FULL[p] - lost[p]));
    // Home inside seventy seconds keeps all ten.
    this.points.time = Math.round(10 * Math.min(1, this.left / (CLOCK - 70)));
    this.was.x = flock.x;
    this.was.z = flock.z;
    return news;
  }
  private close = false;
  private penning = 0;

  /** Points a second for being off the straight line between two marks. */
  private stray(flock: Flock, a: { x: number; z: number }, b: { x: number; z: number }, free: number): number {
    const lx = b.x - a.x;
    const lz = b.z - a.z;
    const off = Math.abs((flock.x - a.x) * lz - (flock.z - a.z) * lx) / Math.hypot(lx, lz);
    return Math.min(1.6, Math.max(0, off - free) * 0.4);
  }

  /** The flock's middle has crossed the line of a gate: through it, or past the end of a hurdle. */
  private through(i: number, flock: Flock, part: 'fetch' | 'drive', next: Part): News | null {
    const g = GATES[i];
    const now = (flock.x - g.x) * g.nx + (flock.z - g.z) * g.nz;
    const before = (this.was.x - g.x) * g.nx + (this.was.z - g.z) * g.nz;
    if (!(before < 0 && now >= 0)) return null;
    const off = (e: { x: number; z: number }) => Math.abs(-(e.x - g.x) * g.nz + (e.z - g.z) * g.nx);
    if (off(flock) > g.half + 9) return null;
    const out = flock.ewes.filter((e) => off(e) > g.half + 0.3).length;
    this.lost[part] += out * 2.4;
    this.part = next;
    return out > 2 ? 'missed' : 'gate';
  }

  /** What has been earned so far: work not reached yet earns nothing. */
  get total(): number {
    const reached = PARTS.indexOf(this.part);
    return PARTS.reduce((n, p, i) => n + (i < reached || (this.part === 'time' && p === 'time') ? this.points[p] : 0), 0);
  }
}
