/** For a phone on its side, which has few pixels from top to bottom, and for anything too small to follow. Shared by the island's games. */
import { clamp } from '../core/math';

/** A narrower view brings everything nearer. All of `by` at 390 px and under, and none of it on a screen of ordinary height. */
export const nearer = (fov: number, by = 0.2): number => fov * (1 - by * clamp((600 - innerHeight) / 210));

/** How many metres across something has to be, for each metre away it is, to show as `px` pixels. */
export const across = (px: number, fov: number): number => (px * 2 * Math.tan((fov * Math.PI) / 360)) / innerHeight;
