/*
 * Who plays along. A set out on the island is written for the whole table, and this decides how many of them are heard: one
 * player while she stands and looks, more as she walks, all of them when she runs or rides, and more again when a climb opens
 * out into a view. Nobody stops the tune for it. They lean in and lean out.
 */
import type { GameState } from '../core/types';
import type { Instrument } from './score';

export type Hush = 'easy' | 'still' | 'watch' | null;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** How much company it takes before each of the backers joins in. */
const JOINS: Partial<Record<Instrument, number>> = { harp: 0.12, bouzouki: 0.36, bodhran: 0.56, drones: 0.72 };

export class Company {
  /** 0 is one player alone, 1 is everybody. */
  size = 0.6;
  /** The top of a climb, 1 as it opens out, gone fifteen seconds later. */
  swell = 0;
  private idle = 0;
  private low = Infinity;
  private high = -Infinity;
  private since = 0;
  private lastView = -1e9;
  private hush: Hush = null;
  private cheer = 0;
  private was: { x: number; z: number } | undefined;
  /** How dark the weather has made it. */
  brooding = 0;

  onHush(hush: Hush) { this.hush = hush; }
  onScore() { this.cheer = 7; }

  /** Ten times a second or so. True at the moment a climb becomes a view. */
  update(state: GameState, time: number, dt: number, place: 'out' | 'match' | 'other'): boolean {
    const { player } = state;
    const { x, y, z } = player.position;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    // Set down somewhere else is not a climb.
    const moved = !this.was || Math.hypot(x - this.was.x, z - this.was.z) > 25;
    this.was = { x, z };
    if (moved || state.cinematic || place !== 'out') { this.low = y; this.high = y; this.since = 0; }
    this.low = Math.min(y, this.low + 0.14 * dt);
    if (y > this.high + 0.3) { this.high = y; this.since = 0; } else this.since += dt;
    const climbed = y - this.low;
    let view = false;
    if (player.grounded && climbed > 20 && this.high - y < 4 && this.since > 1.8 && time - this.lastView > 150) {
      view = true; this.lastView = time; this.swell = 1; this.low = y;
    }
    this.swell = Math.max(0, this.swell - dt / 15);
    this.cheer = Math.max(0, this.cheer - dt);
    this.idle = speed < 0.5 ? this.idle + dt : 0;
    const dark = clamp((state.storm - 0.45) / 0.3);
    this.brooding += (dark - this.brooding) * Math.min(1, dt / 3);

    let want = 1;
    if (place === 'match') want = this.cheer > 0 ? 1 : this.hush === 'still' || this.hush === 'watch' ? 0 : 1;
    else if (place === 'out') {
      const going = player.riding || player.mode === 'glide' ? 1 : this.idle > 4 ? 0 : speed < 0.5 ? 0.4 : 0.5 + 0.35 * clamp((speed - 3.5) / 3);
      want = Math.max(clamp(going + 0.45 * clamp((climbed - 7) / 14)) * (1 - 0.45 * dark), this.swell > 0.25 ? 1 : 0);
    }
    // They come in faster than they drift off, except when a ball is being placed. Then it is all at once.
    const pace = place === 'match' ? 0.35 : want > this.size ? 1.6 : 3.4;
    this.size += (want - this.size) * Math.min(1, dt / pace);
    return view;
  }

  /** How much of one player is heard, in a set led by the first of `melody`. */
  heard(who: Instrument, melody: readonly Instrument[], place: 'out' | 'match' | 'other'): number {
    if (place === 'other') return 1;
    const turn = melody.indexOf(who);
    // Over a placed ball there is a drum like a heartbeat, and the tune holds its breath.
    if (place === 'match' && who === 'bodhran') return 0.6 + 0.4 * this.size;
    if (place === 'match' && turn === 0) return 0.22 + 0.78 * this.size;
    // Whoever has it alone can be heard a little better for it.
    if (turn === 0) return 1.08 - 0.08 * this.size;
    const at = turn > 0 ? 0.12 + 0.24 * turn : JOINS[who] ?? 0.3;
    return clamp((this.size - at) / 0.22);
  }
}
