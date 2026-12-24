/* Places with a sound of their own: under the cliff, under the hill, between three walls. */
import type { Rng } from '../core/rng';
import type { GameState, World } from '../core/types';
import type { Mixer } from './mixer';
import { POOL_NOTE } from './dsp';

/** How far she is in under each, 0..1. */
export interface Cover { cave: number; tomb: number; alley: number }

const smooth = (a: number, b: number, v: number) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
/** The tomb, from the spot before its door: where the roof starts, where it has closed over, and the back stone. Then how wide it is. */
const ROOF = [4.4, 8, 21] as const, TOMB_WIDE = 2.7;
/** The alley, from the middle of its floor: how far to its open back and its front wall, and to each side. */
const BACK = -13, FRONT = 8, SIDE = 5;
/** Pools ring in the tune's own notes, lower down than on the open shore. */
const RINGS = [69, 74, 76, 81, 83] as const;

export class Places {
  readonly cover: Cover = { cave: 0, tomb: 0, alley: 0 };
  private nextDrip = 0;
  private nextSwell = 0;

  constructor(private mixer: Mixer, private rng: Rng, private world: World | undefined) {}

  /** Ten times a second. */
  update(state: GameState): Cover {
    const { cover, mixer, world } = this, p = state.player.position;
    cover.cave = state.inside ? 0 : (world?.inCave?.(p.x, p.z) ?? 0);
    cover.tomb = cover.alley = 0;
    const tomb = world?.sites.tomb, alley = world?.sites.alley;
    if (tomb && !state.inside) {
      const dx = p.x - tomb.position.x, dz = p.z - tomb.position.z, s = Math.sin(tomb.yaw), c = Math.cos(tomb.yaw);
      const along = dx * s + dz * c, across = Math.abs(dx * c - dz * s);
      if (along < ROOF[2] && across < TOMB_WIDE) cover.tomb = smooth(ROOF[0], ROOF[1], along);
    }
    if (alley && !state.inside) {
      const dx = p.x - alley.position.x, dz = p.z - alley.position.z, s = Math.sin(alley.yaw), c = Math.cos(alley.yaw);
      const along = dx * s + dz * c, across = Math.abs(dx * c - dz * s);
      if (along < FRONT) cover.alley = smooth(BACK - 6, 0, along) * (1 - smooth(SIDE, SIDE + 3, across));
    }
    mixer.space('cave', cover.cave);
    mixer.space('tomb', cover.tomb);
    mixer.space('alley', cover.alley);
    if (cover.cave > 0.15 || cover.tomb > 0.5) this.under(state, mixer.ac.currentTime);
    return cover;
  }

  private under(state: GameState, t: number) {
    const { mixer, rng, cover } = this, p = state.player.position;
    const near = (from: number, to: number, y: number) => { const a = rng() * Math.PI * 2, d = from + (to - from) * rng(); return { x: p.x + Math.sin(a) * d, y: p.y + y, z: p.z + Math.cos(a) * d }; };
    if (t > this.nextDrip) {
      const wet = cover.cave > 0.15;
      this.nextDrip = t + (wet ? 0.5 + 2.6 * rng() ** 2 : 5 + 11 * rng());
      const ring = wet && rng() < 0.3;
      mixer.place(ring ? 'pool' : 'drip', near(2, wet ? 13 : 5, 0), { gain: wet ? 0.1 + 0.16 * rng() * cover.cave : 0.08, reach: 9, rate: ring ? 2 ** ((rng.pick(RINGS) - POOL_NOTE) / 12) : 0.6 + 0.6 * rng(), room: 0 });
    }
    if (cover.cave > 0.15 && t > this.nextSwell) {
      this.nextSwell = t + (4.5 + 4 * rng()) * (1.1 - 0.4 * state.storm);
      const back = this.world?.sites.cave?.middle;
      mixer.place('slosh', back ? { x: back.x, y: state.tide, z: back.z } : near(6, 10, 0), { gain: (0.3 + 0.45 * state.storm) * cover.cave, reach: 14, rate: 0.8 + 0.35 * rng(), room: 0 });
    }
  }
}
