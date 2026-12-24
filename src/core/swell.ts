/** The rolling swell of world/sea.ts, worked out again here so that things can float on it. Keep the two alike. */
import { smoothstep } from './math';
import type { GameState } from './types';

const WAVES = 6;

export interface Swell { height: number; slopeX: number; slopeZ: number }

/** Height above the tide, and slope, of the water at a point `depth` metres deep. */
export function swellAt(x: number, z: number, depth: number, state: GameState, out: Swell): Swell {
  const st = state.storm;
  const amp = 0.13 + 0.73 * (st * st * 0.75 + st * 0.25);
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
  return out;
}
