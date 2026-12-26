/** For a phone on its side, which has few pixels from top to bottom, and for anything too small to follow. Shared by the island's games. */
import type * as THREE from 'three';
import { clamp } from '../core/math';

/** A narrower view brings everything nearer. All of `by` at 390 px and under, and none of it on a screen of ordinary height. */
export const nearer = (fov: number, by = 0.2): number => fov * (1 - by * clamp((600 - innerHeight) / 210));

/** How many metres across something has to be, for each metre away it is, to show as `px` pixels. */
export const across = (px: number, fov: number): number => (px * 2 * Math.tan((fov * Math.PI) / 360)) / innerHeight;

/** Tips the view down, if it has to, until `it` is in the picture, `edge` of the way from the middle to the bottom at the most. */
export function keepIn(eye: THREE.Vector3, target: THREE.Vector3, it: THREE.Vector3, fov: number, edge = 0.84): void {
  const under = Math.atan2(eye.y - it.y, Math.hypot(it.x - eye.x, it.z - eye.z));
  const down = under - Math.atan(edge * Math.tan((fov * Math.PI) / 360));
  target.y = Math.min(target.y, eye.y - Math.tan(Math.min(down, 1.4)) * Math.hypot(target.x - eye.x, target.z - eye.z));
}
