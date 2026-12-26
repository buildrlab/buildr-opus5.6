/** The rolling swell of world/sea.ts, worked out again here so that things can float on it. Keep the two alike. */
import { smoothstep } from './math';
import type { GameState, World } from './types';

const WAVES = 6;

export interface Swell { height: number; slopeX: number; slopeZ: number }

/**
 * The rollers of a gale, over and above the everyday swell. They come from the open sea and hold their
 * course whatever the wind does, because a long wave that turned with every gust would race and stall
 * far from the middle of the map. Each is: which way it runs, its length, half its height at full gale.
 */
export const ROLLERS = [
  { x: Math.cos(0.12), z: Math.sin(0.12), length: 54, high: 1.02, start: 0 },
  { x: Math.cos(-0.2), z: Math.sin(-0.2), length: 39, high: 0.44, start: 2.1 },
  { x: Math.cos(0.5), z: Math.sin(0.5), length: 25, high: 0.17, start: 4.4 },
] as const;
/** How much a crest is sharpened, and how far it leans the way it runs. */
export const SHARP = 0.16;
export const LEAN = 0.17;
/** Rollers need this much water: none at the first depth, whole at the second. */
export const DEEP = [2.6, 7.5] as const;
/** Storm at which they begin, and at which they are full grown. */
export const RISE = [0.4, 0.78] as const;
/** How much taller than a gale's the long waves are, set by a scene: 1 except in the tide race. */
export const race = { high: 1 };
/** One great sea, on its own: how far its crest has run (along the way the longest roller goes), its height, and half its width. */
export const great = { at: -1e4, high: 0, wide: 12 };
/** Sheltered water, set by the world: the mouth of the sea cave. No storm swell within `near`, all of it beyond `far`. */
export const lee = { x: 1e6, z: 1e6, near: 45, far: 115 };

/** Where her own boat lies. Waves that break on the shore are only drawn, so they die away round it. */
export const hull = { x: 1e6, z: 1e6 };

/** Height above the tide, and slope, of the water at a point `depth` metres deep. */
export function swellAt(x: number, z: number, depth: number, state: GameState, out: Swell): Swell {
  const st = state.storm;
  const open = st > 0 ? smoothstep(lee.near, lee.far, Math.hypot(x - lee.x, z - lee.z)) : 1;
  const gale = smoothstep(RISE[0], RISE[1], st) * open;
  const amp = 0.13 + (0.73 * (st * st * 0.75 + st * 0.25)) * open - 0.3 * gale;
  const blow = Math.hypot(state.wind.x, state.wind.z);
  const wx = blow > 0.01 ? state.wind.x / blow : 1;
  const wz = blow > 0.01 ? state.wind.z / blow : 0;
  const near = 0.12 + 0.88 * smoothstep(-0.3, 9, depth);
  out.height = out.slopeX = out.slopeZ = 0;
  let len = 58;
  let ang = 0;
  for (let i = 0; i < WAVES; i++) {
    const c = Math.cos(ang * 0.62);
    const s = Math.sin(ang * 0.62);
    const dx = c * wx - s * wz;
    const dz = s * wx + c * wz;
    const k = 6.2832 / len;
    const high = amp * len * 0.0165 * near;
    const at = (dx * x + dz * z) * k - Math.sqrt(9.8 * k) * 0.82 * state.time + i * 1.7;
    out.height += Math.sin(at) * high;
    const steep = Math.cos(at) * high * k;
    out.slopeX += dx * steep;
    out.slopeZ += dz * steep;
    len *= 0.64;
    ang = -ang + (ang > 0 ? -0.35 : 0.55);
  }
  const roll = gale * smoothstep(DEEP[0], DEEP[1], depth) * race.high;
  if (roll > 0) {
    for (const r of ROLLERS) {
      const k = 6.2832 / r.length;
      const at = (r.x * x + r.z * z) * k - Math.sqrt(9.8 * k) * 0.82 * state.time + r.start;
      const s2 = Math.sin(2 * at);
      const c2 = Math.cos(2 * at);
      out.height += roll * r.high * (Math.sin(at) - SHARP * c2 - LEAN * s2);
      const steep = roll * r.high * k * (Math.cos(at) + 2 * SHARP * s2 - 2 * LEAN * c2);
      out.slopeX += r.x * steep;
      out.slopeZ += r.z * steep;
    }
  }
  if (great.high > 0) {
    const [{ x: gx, z: gz }] = ROLLERS;
    const off = (gx * x + gz * z - great.at) / great.wide;
    const up = great.high * gale * smoothstep(DEEP[0], DEEP[1], depth) * Math.exp(-off * off);
    out.height += up;
    const steep = (-2 * off * up) / great.wide;
    out.slopeX += gx * steep;
    out.slopeZ += gz * steep;
  }
  return out;
}

const here: Swell = { height: 0, slopeX: 0, slopeZ: 0 };
/** How high the water stands at a place, waves and all. */
export const seaAt = (world: World, x: number, z: number, state: GameState): number => state.tide + swellAt(x, z, state.tide - world.heightAt(x, z), state, here).height;
