import type { World } from '../../core/types';
import type { Lough } from './swans';

export { Swans } from './swans';

/** Not every island has one. */
export const lough = (world: World): Lough | undefined => (world.sites as { lough?: Lough }).lough;
