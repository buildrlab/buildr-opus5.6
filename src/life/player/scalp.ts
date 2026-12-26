/** The surface hair grows from: the face's own skin in front and the back of the head behind it, and the line where the hair begins. */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../rig';
import type { Skull } from './head';

/** Directions on the head are taken from here, in the body's space. */
export const CROWN = new THREE.Vector3(0, 1.6, 0);
/** The back of the head: its middle and half its size, in the same space. */
export const BACK = { y: 1.6, z: -0.018, size: new THREE.Vector3(0.0805, 0.101, 0.096) };
/** The face's own middle. */
const FACE = { y: 1.575, z: 0.034 };

/** How high the hair begins at a turn from straight ahead, both as angles. `back` is how far it has gone from the temples, 0..1. */
export function hairline(lon: number, back = 0): number {
  const a = Math.abs(lon);
  const bell = (at: number, w: number) => Math.exp(-(((a - at) / w) ** 2));
  return (
    0.45 -
    0.43 * smooth(0.55, 1.12, a) -
    0.68 * smooth(1.72, 2.5, a) -
    0.17 * bell(1.25, 0.13) -
    0.035 * bell(0, 0.2) +
    0.05 * bell(0.46, 0.17) +
    // Nobody's is even, or the same on both sides.
    smooth(1.3, 0.9, a) * (0.014 * Math.sin(lon * 12 + 1) + 0.009 * Math.sin(lon * 27 + 0.4)) +
    back * (0.3 * bell(0.5, 0.24) + 0.1 * bell(0, 0.4))
  );
}
/** The same for a shader: how far above the line a point of the face's skin is, as an angle. */
export const HAIRLINE = /* glsl */ `
float aboveHairline(vec3 p, float back) {
  vec3 d = vec3(p.x, p.y + ${(FACE.y - CROWN.y).toFixed(4)}, p.z + ${(FACE.z - CROWN.z).toFixed(4)});
  float lon = atan(d.x, d.z), a = abs(lon);
  float lat = atan(d.y, length(d.xz));
  float b1 = (a - 1.25) / 0.13, b2 = (a - 0.5) / 0.24, b3 = a / 0.4, b4 = a / 0.2, b5 = (a - 0.46) / 0.17;
  return lat - (0.45 - 0.43 * smoothstep(0.55, 1.12, a) - 0.68 * smoothstep(1.72, 2.5, a) - 0.17 * exp(-b1 * b1) - 0.035 * exp(-b4 * b4) + 0.05 * exp(-b5 * b5)
    + smoothstep(1.3, 0.9, a) * (0.014 * sin(lon * 12.0 + 1.0) + 0.009 * sin(lon * 27.0 + 0.4)) + back * (0.3 * exp(-b2 * b2) + 0.1 * exp(-b3 * b3)));
}`;

const LON = 48;
const LAT = 40;

export class Scalp {
  /** Pushes out whatever of a hat lies closer to the head than `room`. The hat is in the face's own space. */
  clear(g: THREE.BufferGeometry, room: (y: number) => number): void {
    const p = g.attributes.position;
    const off = new THREE.Vector3(0, FACE.y, FACE.z).sub(CROWN);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).add(off);
      const far = v.length();
      const least = this.reach(v.divideScalar(far)) + room(p.getY(i));
      if (far < least) p.setXYZ(i, v.x * least - off.x, v.y * least - off.y, v.z * least - off.z);
    }
  }

  private far = new Float32Array((LON + 1) * (LAT + 1));

  constructor(skull: Skull) {
    const inside = (x: number, y: number, z: number) => {
      if ((x / BACK.size.x) ** 2 + ((y - BACK.y) / BACK.size.y) ** 2 + ((z - BACK.z) / BACK.size.z) ** 2 < 1) return true;
      const [fy, fz] = [y - FACE.y, z - FACE.z];
      if (fy > 0.105) return false;
      const low = Math.max(fy, skull.chin);
      const w = skull.halfWidth(low);
      if (Math.abs(x) >= w) return false;
      return fz > 0 ? fz < skull.rest(x, low) : (x / w) ** 2 + (fz / 0.072) ** 2 < 1;
    };
    // Both sides are alike, so half of it is enough.
    for (let j = 0; j <= LAT; j++)
      for (let i = 0; i <= LON; i++) {
        const lon = (i / LON) * Math.PI;
        const lat = (j / LAT - 0.5) * Math.PI;
        const [x, y, z] = [Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)];
        let [a, b] = [0.05, 0.16];
        for (let k = 0; k < 9; k++) {
          const m = (a + b) / 2;
          if (inside(CROWN.x + x * m, CROWN.y + y * m, CROWN.z + z * m)) a = m;
          else b = m;
        }
        this.far[j * (LON + 1) + i] = a;
      }
  }

  /** How far the skin is from the middle, in a direction of length one. */
  reach(d: THREE.Vector3): number {
    const u = (Math.abs(Math.atan2(d.x, d.z)) / Math.PI) * LON;
    const v = (Math.asin(clamp(d.y, -1, 1)) / Math.PI + 0.5) * LAT;
    const [i, j] = [Math.min(LON - 1, Math.floor(u)), Math.min(LAT - 1, Math.floor(v))];
    const at = (p: number, q: number) => this.far[q * (LON + 1) + p];
    return lerp(lerp(at(i, j), at(i + 1, j), u - i), lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
  }
}
