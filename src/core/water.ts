import type { World } from './types';

/** Height of the water that could lie here: the lough's own inside it, the tide everywhere else. */
export function waterAt(world: World, tide: number, x: number, z: number): number {
  const { lough } = world.sites;
  return lough && Math.hypot(x - lough.centre.x, z - lough.centre.z) < lough.radius + 1 ? lough.level : tide;
}
