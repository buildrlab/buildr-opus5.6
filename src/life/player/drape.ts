/**
 * Skirts, and the tails of long coats. Cloth tied to the legs themselves points wherever they point, so that a
 * woman who sits down has a skirt like an open umbrella. It has bones of its own instead: one along each thigh,
 * which lets it settle on to the lap, and one from each knee, which goes with the shin at a walk and hangs
 * straight down over the edge of a seat.
 */
import * as THREE from 'three';
import { type BoneDef, type Rig, clamp, lerp, smooth } from '../rig';

export const drapeOf = (bones: BoneDef[]): BoneDef[] => {
  const at = (name: string) => bones.find((b) => b.name === name)!.at;
  return (['L', 'R'] as const).flatMap((n) => [
    { name: 'lap' + n, parent: 'hips', at: at('thigh' + n) },
    { name: 'drop' + n, parent: 'hips', at: at('knee' + n) },
  ]);
};

/** How deep the cloth is from front to back over the thighs, and below the knees, of somebody who is sitting. */
const FLAT = 0.6;
const HUNG = 0.6;
/** It lies on top of them, and in front of the shins. */
const OVER = 0.036;

const thigh = new THREE.Quaternion();
const shin = new THREE.Quaternion();
const down = new THREE.Quaternion();
const back = new THREE.Quaternion();
const v = new THREE.Vector3();
const SIDE = new THREE.Vector3(1, 0, 0);

/** After the leg on that side has been placed. `hips` is how they are turned in the body's own space. */
export function drape(rig: Rig, n: 'L' | 'R', hips: THREE.Quaternion): void {
  if (!rig.has('lap' + n)) return;
  const leg = rig.get('thigh' + n);
  const lap = rig.get('lap' + n);
  const drop = rig.get('drop' + n);
  thigh.copy(leg.quaternion);
  shin.copy(thigh).multiply(rig.get('knee' + n).quaternion);
  // How near level the thigh is: about 0.45 at the longest stride, and 1 on a stool.
  v.set(0, -1, 0).applyQuaternion(thigh).applyQuaternion(hips);
  const sits = smooth(0.58, 0.88, v.z);
  lap.position.copy(leg.position).add(v.set(0, 0, OVER * sits).applyQuaternion(thigh));
  lap.quaternion.copy(thigh);
  lap.scale.set(1, 1, lerp(1, FLAT, sits));
  const a = rig.rest[rig.id('thigh' + n)];
  drop.position
    .copy(rig.rest[rig.id('knee' + n)])
    .sub(a)
    .applyQuaternion(thigh)
    .add(leg.position);
  drop.scale.set(1, 1, lerp(1, HUNG, sits));
  drop.quaternion.copy(thigh).slerp(shin, 0.45);
  if (sits < 0.001) return;
  // Straight down, or lying against the shins if the feet are out in front.
  v.set(0, -1, 0).applyQuaternion(shin).applyQuaternion(hips);
  down.setFromAxisAngle(SIDE, -clamp(Math.atan2(v.z, -v.y), 0, 1.2));
  drop.quaternion.slerp(back.copy(hips).invert().multiply(down), sits);
  drop.position.add(v.set(0, 0, OVER * sits).applyQuaternion(thigh)).add(v.set(0, 0, OVER * sits).applyQuaternion(drop.quaternion));
}
