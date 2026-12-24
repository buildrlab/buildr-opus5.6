/** Where the rod is in her hands, in her own frame: x left, y up, z ahead. The pose and the rod itself both ask here. */
import type * as THREE from 'three';
import { lerp } from '../core/math';

export const ROD = 3.5;

/** `swing` 0 is right back over the shoulder and 1 down along the water; `lean` -1..1 is over to her right or left. */
export function rodAt(swing: number, lean: number, grip: THREE.Vector3, along: THREE.Vector3): void {
  const a = lerp(-1.05, 1.32, swing);
  const back = Math.max(0, 0.45 - swing) / 0.45;
  grip.set(lerp(-0.07, -0.24, back) + lean * 0.1, lerp(0.93, 1.42, back), lerp(0.3, 0.02, back));
  along.set(lean * 0.55 * (1 - back), Math.cos(a), Math.sin(a)).normalize();
}
