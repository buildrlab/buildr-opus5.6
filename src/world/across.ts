import * as THREE from 'three';
import type { Quality } from '../core/types';
import { CONE, country, errigal, farMaterial, relief } from './mainland/far';
import { Noise, mulberry, smooth } from './noise';
import { FROM, SIDE, STEP, skylineAt } from './skyline';

/** Where the middle of the mainland's map lies from the middle of the island: south over the water, as src/game/offing.ts has it from the other side */
export const ACROSS = { x: 60, z: 2350 };

/** The mainland as it is seen from the island all through the week: Slieve League, the gap of Glengesh, and the pale cone away to the east. Scenery only. */
export class Across {
  readonly object = new THREE.Group();
  constructor(quality: Quality) {
    const every = quality === 'low' ? 2 : 1, k = quality === 'low' ? 0.6 : 1, m = farMaterial(true);
    const at = Array.from({ length: Math.floor((SIDE - 1) / every) + 1 }, (_, i) => FROM + i * every * STEP);
    const pale = (x: number, z: number): [number, number] => [smooth(60, 200, errigal(x - CONE.x, z - CONE.z)), Math.abs(Math.atan2(z - CONE.z, x - CONE.x))];
    const run = (a: number, b: number, n: number, bend = 1) => Array.from({ length: Math.round(n * k) + 1 }, (_, i) => a + (b - a) * (i / Math.round(n * k)) ** bend);
    // the map ends square, so out there the coast wanders in and out and falls away to the sea
    const N1 = new Noise(mulberry(911)), near = (x: number, z: number) => {
      const h = skylineAt(x, z), e = Math.min(x + 766 - 70 - 130 * N1.at(z * 0.006, 2.7), z + 766 - 26 - 50 * N1.at(x * 0.008, 7.3), 766 - z) + 16 * N1.at(x * 0.03, z * 0.03), t = smooth(-10, 130, e);
      return h > -8 ? -8 + (h + 8) * t ** 0.7 : h;
    };
    for (const g of [relief(at, at, near), relief(run(764, 3300, 78, 1.5), run(-1500, 700, 84), (x, z) => country(x, z, (q) => skylineAt(764, q)), pale)]) { const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.renderOrder = 6; this.object.add(o); }
    this.object.position.set(ACROSS.x, 0, ACROSS.z); this.object.name = 'across'; this.object.visible = false;
  }
  dispose() { this.object.traverse((o) => { const q = o as THREE.Mesh; q.geometry?.dispose(); (q.material as THREE.Material)?.dispose(); }); }
}
