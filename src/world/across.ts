import * as THREE from 'three';
import type { Quality } from '../core/types';
import { country, errigal, farMaterial, relief } from './mainland/far';
import { Noise, mulberry, smooth } from './noise';
import { FROM, SIDE, STEP, skylineAt } from './skyline';

/** Where the middle of the mainland's map lies from the middle of the island: south over the water, as src/game/offing.ts has it from the other side */
export const ACROSS = { x: 60, z: 2350 };

/** The middle of the pale cone, on the mainland's map */
const PEAK = { x: 800, z: 1330 };
const R1 = new Noise(mulberry(921)), R2 = new Noise(mulberry(922));
/** A range along the back of the country: `mid` is the line it keeps to, `half` how broad it is, `top` how high. Spurs run down from its crest with glens between. */
function range(x: number, z: number, mid: number, half: number, top: number, seed: number): number {
  const w = z - mid - 90 * R1.at(x * 0.0016, seed), t = Math.max(0, 1 - Math.abs(w) / (half * (0.82 + 0.35 * R2.at(x * 0.0021, seed + 5))));
  const crest = top * (0.66 + 0.55 * R1.fbm(x * 0.0017 + seed, seed, 3)), spur = 1 - R2.ridged((x + 40 * R1.at(w * 0.006, x * 0.004)) * 0.0052 + seed, w * 0.0012, 3);
  return -14 + crest * t ** 1.15 * (1 - 0.42 * spur * smooth(1, 0.55, t)) + 14 * R1.fbm(x * 0.011, z * 0.011, 3) * t;
}
/** The mainland as it is seen from the island all through the week: Slieve League, the gap of Glengesh, and the pale cone away to the east. Scenery only. */
export class Across {
  readonly object = new THREE.Group();
  constructor(quality: Quality) {
    const every = quality === 'low' ? 2 : 1, k = quality === 'low' ? 0.6 : 1, m = farMaterial(true, quality === 'low');
    const at = Array.from({ length: Math.floor((SIDE - 1) / every) + 1 }, (_, i) => FROM + i * every * STEP);
    const run = (a: number, b: number, n: number, bend = 1) => Array.from({ length: Math.round(n * k) + 1 }, (_, i) => a + (b - a) * (i / Math.round(n * k)) ** bend);
    // the map ends square, so out there the coast wanders in and out and falls away to the sea
    const N1 = new Noise(mulberry(911)), near = (x: number, z: number) => {
      const h = skylineAt(x, z), e = Math.min(x + 766 - 70 - 130 * N1.at(z * 0.006, 2.7), z + 766 - 26 - 50 * N1.at(x * 0.008, 7.3), 766 - z) + 16 * N1.at(x * 0.03, z * 0.03), t = smooth(-10, 230, e);
      return h > -8 ? -8 + (h + 8) * t ** 0.7 : h;
    };
    for (const g of [relief(at, at, near), relief(run(764, 3300, 78, 1.5), run(-1500, 700, 84), (x, z) => country(x, z, (q) => skylineAt(764, q), false)),
      // behind it two more ranges, each higher than the last, and Errigal over the shoulder of the farther one: pushed nearer than it is, so as to be in sight from the pier
      relief(run(-1500, 2500, 130), run(700, 1250, 24), (x, z) => range(x, z, 960, 240, 285, 3.1)),
      relief(run(-1900, 3100, 140), run(960, 1640, 28), (x, z) => Math.max(range(x, z, 1370, 300, 430, 8.4), 1.62 * errigal((x - PEAK.x) / 1.1, (z - PEAK.z) / 1.1) + 20), (x, z) => [smooth(60, 230, errigal((x - PEAK.x) / 1.1, (z - PEAK.z) / 1.1)), Math.abs(Math.atan2(z - PEAK.z, x - PEAK.x))])]) { const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.renderOrder = 6; this.object.add(o); }
    this.object.position.set(ACROSS.x, 0, ACROSS.z); this.object.name = 'across'; this.object.visible = false;
  }
  dispose() { this.object.traverse((o) => { const q = o as THREE.Mesh; q.geometry?.dispose(); (q.material as THREE.Material)?.dispose(); }); }
}
