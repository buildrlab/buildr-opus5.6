/** What there is to say in the sea cave, and what she does when she gets to the back of it. */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math';
import type { StoryLine, World } from '../core/types';

const line = (text: string, hold = 4): StoryLine => ({ text, hold });

export const CAVE_WORDS = {
  /** Rowing in from the title, with nobody having told her a thing. */
  door: [line('In there? In the dark? Grand, so.', 3.2)],
  /** After a while on the water. `where` is a wind, such as north-west. */
  told: (where: string) => [
    line(`Gran talked about a cave, round to the ${where}, under the cliff.`, 4.4),
    line('“Go in at night,” she said, “and bring the lamp.”', 4),
  ],
  day: [line('Listen. It breathes.', 3.2), line('Bosun is not sure about this. Bosun is right behind me.', 4)],
  night: [line('Put an oar in the water. Go on.', 3.4), line("It's on fire. It's on fire and it's freezing.", 3.8)],
  carving: [
    [line('Seven of them in a boat. And look what they put over it.', 4.2), line('Five lights.', 3), line('Four thousand years before anybody built a lighthouse.', 4.4)],
    [line('The one at the back is steering. The other six think they are.', 4.2), line("They'd have sat here where I'm standing, waiting for the weather to turn.", 4.6)],
    [line('Somebody held a lamp for whoever was cutting this.', 4), line("They never put her in the picture. That's the way of it.", 4.2)],
  ],
};

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Which way it is from `from` to `to`, on a chart with north at the top, where z is less. */
export const windFrom = (from: THREE.Vector3, to: THREE.Vector3): string =>
  WINDS[((Math.round((Math.atan2(to.x - from.x, from.z - to.z) / Math.PI) * 4) % 8) + 8) % 8];

/** The camera at the carving: over her shoulder, in along the boat with its lamps, and back to take in the two of them. */
export function carvingShot(world: World, thin: number): (t: number, position: THREE.Vector3, target: THREE.Vector3) => number {
  const { beach } = world.sites.cave!;
  const { carving } = world.object!.userData.cave as { carving: { x: number; y: number; z: number } };
  const ahead = new THREE.Vector3(Math.sin(beach.yaw), 0, Math.cos(beach.yaw));
  const right = new THREE.Vector3(-ahead.z, 0, ahead.x);
  return (t, position, target) => {
    const k = smooth(clamp(t / 7));
    const off = smooth(clamp((t - 8.5) / 5));
    const along = lerp(lerp(-7.4, -5.3, k), -8.2, off) - 1.6 * thin;
    const side = lerp(lerp(1.7, -0.9 + 0.12 * (t - 7), k), 1.5, off) * (1 - 0.7 * thin);
    position.set(carving.x, 0, carving.z).addScaledVector(ahead, along).addScaledVector(right, side);
    position.y = Math.max(carving.y - lerp(0.35, -0.1, k), world.heightAt(position.x, position.z) + 1);
    target.set(carving.x, carving.y - lerp(0.9, -0.2, k) - 0.55 * off, carving.z).addScaledVector(right, side * 0.35);
    return lerp(50, 46, k);
  };
}
