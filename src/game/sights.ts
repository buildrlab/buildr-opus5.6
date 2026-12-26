/* What people come to Donegal to see, as it is shown before she has to walk it. */
import * as THREE from 'three';

const sight = (from: [number, number, number], to: [number, number, number], at: [number, number, number], on: [number, number, number], seconds: number, lens: number, irish: string, english: string) => ({
  from: new THREE.Vector3(...from), to: new THREE.Vector3(...to), at: new THREE.Vector3(...at), on: new THREE.Vector3(...on), seconds, lens, irish, english,
});
export const SIGHTS = {
  // Along the foot of the cliffs from out at sea, and up to the height she is standing at.
  slieveleague: sight([-905, 12, 20], [-740, 70, 470], [-430, 95, 90], [-400, 90, 470], 9.5, 46, 'Sliabh Liag', 'Slieve League'),
  // Down over the bends, to the sea at the end of the glen.
  glengesh: sight([60, 175, 390], [135, 128, 250], [150, 60, -80], [170, 15, -330], 7.5, 50, 'Gleann Gheis', 'Glengesh Pass'),
  // In over the water to the strand, and the headland the caves are under.
  maghera: sight([150, 9, -660], [20, 14, -600], [0, 18, -480], [-150, 14, -520], 7.5, 50, 'An Machaire', 'Maghera strand'),
};
export type Sight = keyof typeof SIGHTS;
