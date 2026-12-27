/** Keeping her in the picture in a game, and pointing to the ball when it is out of it. */
import type * as THREE from 'three';
import { clamp } from '../core/math';

/** Metres behind her, and ahead of her, that the view will stretch for a ball. Any more and she is a speck. */
export const BEHIND = 11;
export const ONWARD = 22;

/** How far back the view goes for a ball this far behind her. Once it is too far to be seen, the view comes in to her again. */
export function trail(behind: number): number {
  if (behind <= BEHIND) return Math.max(0, behind);
  return Math.max(2, BEHIND - (behind - BEHIND) * 0.9);
}

/** Slides a view along so that she is well inside its sides. All in the field's frame, looking up it. */
export function holdHer(eye: THREE.Vector3, target: THREE.Vector3, x: number, z: number, fov: number, aspect: number): void {
  const [fz, fy] = [target.z - eye.z, target.y - eye.y];
  const l = Math.hypot(fz, fy) || 1;
  const deep = ((z - eye.z) * fz + (1 - eye.y) * fy) / l;
  const half = Math.tan((fov * Math.PI) / 360) * aspect * Math.max(4, deep);
  const off = x - eye.x;
  const by = off - clamp(off, -half * 0.6, half * 0.6);
  eye.x += by;
  target.x += by;
}

export interface Stray {
  /** Pixels from the top left. */
  x: number;
  y: number;
  /** 0 is up the screen, and it goes round with the clock. */
  deg: number;
  text: string;
}

/** Where on the glass a pointer goes: from her towards the ball, as far as the buttons and the score leave room. */
export function pointer(fromX: number, fromY: number, dx: number, dy: number, w: number, h: number, touch: boolean, ours: boolean): Stray {
  const tall = h > w;
  const flat = h <= 480;
  const [x0, x1] = tall ? [56, w - 56] : flat ? [w * 0.32, w - 210] : [90, w - 90];
  const [y0, y1] = tall ? [170, h - (touch ? 262 : 150)] : flat ? [118, h - 44] : [150, h - 70];
  const [sx, sy] = [clamp(fromX, x0, x1), clamp(fromY, y0, y1)];
  const d = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / d, dy / d];
  const across = ux > 0.001 ? (x1 - sx) / ux : ux < -0.001 ? (x0 - sx) / ux : Infinity;
  const down = uy > 0.001 ? (y1 - sy) / uy : uy < -0.001 ? (y0 - sy) / uy : Infinity;
  const far = Math.min(across, down);
  const way = Math.abs(uy) >= Math.abs(ux) ? (uy > 0 ? 'back' : 'on') : ux > 0 ? 'right' : 'left';
  return {
    x: Math.round(sx + ux * far),
    y: Math.round(sy + uy * far),
    deg: Math.round((Math.atan2(ux, -uy) * 180) / Math.PI / 5) * 5,
    text: ours ? 'The ball' : `Run ${way}`,
  };
}
