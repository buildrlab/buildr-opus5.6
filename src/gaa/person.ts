/** The people in a throng, in one piece each and with no bones. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Which piece of a person a corner belongs to; the shader dyes and shapes by it. */
export const PART = { COAT: 0, SKIN: 1, HAIR: 2, LEGS: 3, SCARF: 4, LONG: 5, CAP: 6, SHOE: 7, SHORT: 8, BEARD: 9, EYE: 10 } as const;
const { COAT, SKIN, HAIR, LEGS, SCARF, LONG, CAP, SHOE } = PART;

/** One ring of a limb or a body: how high, how wide, how deep, and how far over it sits. */
export type Ring = [y: number, rx: number, rz: number, x?: number, z?: number];

/** A smooth skin over rings from top to bottom, with both ends closed. */
export function loft(rings: Ring[], round: number): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  const row = round + 1;
  const first = rings[0];
  const last = rings[rings.length - 1];
  const all: Ring[] = [[first[0], 1e-4, 1e-4, first[3], first[4]], ...rings, [last[0], 1e-4, 1e-4, last[3], last[4]]];
  all.forEach(([y, rx, rz, x = 0, z = 0], j) => {
    for (let i = 0; i <= round; i++) {
      const a = (i / round) * Math.PI * 2;
      at.push(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz);
      if (j && i) {
        const n = j * row + i;
        index.push(n - row - 1, n - 1, n - row, n - row, n - 1, n);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // The seam down the back is one line, not two.
  const n = g.attributes.normal;
  for (let j = 0; j < all.length; j++) {
    const [p, q] = [j * row, j * row + round];
    const [x, y, z] = [n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)];
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(p, x / l, y / l, z / l);
    n.setXYZ(q, x / l, y / l, z / l);
  }
  return g;
}

export function person(fine: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (o: THREE.BufferGeometry, part: number, arm = 0) => {
    const n = o.attributes.position.count;
    o.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? arm : part)), 2));
    parts.push(o);
  };
  const thin = <T>(rings: T[]): T[] => (fine ? rings : rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1));
  const r = fine ? 12 : 6;
  const limb = fine ? 8 : 5;
  for (const s of [1, -1]) {
    // One foot a little in front of the other, as people stand.
    const f = s * 0.025;
    add(loft(thin<Ring>([[0.96, 0.085, 0.08, 0.075 * s, 0], [0.82, 0.09, 0.094, 0.09 * s, f * 0.3], [0.66, 0.078, 0.085, 0.097 * s, f * 0.6], [0.52, 0.066, 0.072, 0.1 * s, 0.012 + f], [0.44, 0.064, 0.068, 0.1 * s, 0.008 + f], [0.3, 0.064, 0.072, 0.102 * s, f - 0.008], [0.14, 0.058, 0.062, 0.104 * s, f - 0.01], [0.06, 0.066, 0.076, 0.105 * s, f]]), limb), LEGS);
    add(loft(thin<Ring>([[0.105, 0.04, 0.055, 0.108 * s, f], [0.075, 0.047, 0.105, 0.112 * s, 0.035 + f], [0.03, 0.053, 0.135, 0.114 * s, 0.045 + f], [0, 0.05, 0.13, 0.114 * s, 0.045 + f]]), limb), SHOE);
    // Hanging from the shoulder and a little bent, for the shader to throw up in the air.
    add(loft(thin<Ring>([[1.435, 0.03, 0.04, 0.165 * s, -0.005], [1.4, 0.062, 0.07, 0.19 * s, -0.005], [1.3, 0.06, 0.066, 0.215 * s, -0.012], [1.18, 0.053, 0.058, 0.232 * s, -0.014], [1.1, 0.05, 0.056, 0.24 * s, -0.004], [1, 0.046, 0.05, 0.246 * s, 0.03], [0.88, 0.041, 0.044, 0.246 * s, 0.072]]), limb), COAT, s);
    add(loft(thin<Ring>([[0.885, 0.026, 0.03, 0.246 * s, 0.072], [0.845, 0.026, 0.038, 0.246 * s, 0.086], [0.8, 0.023, 0.04, 0.242 * s, 0.1], [0.755, 0.015, 0.026, 0.236 * s, 0.108]]), limb), SKIN, s);
  }
  // The coat: shoulders, chest, waist, and a hem that stands out from the legs.
  add(loft(thin<Ring>([[1.475, 0.066, 0.07, 0, -0.01], [1.445, 0.13, 0.088, 0, -0.012], [1.395, 0.182, 0.108, 0, -0.008], [1.3, 0.19, 0.124, 0, 0.002], [1.18, 0.178, 0.124, 0, 0.006], [1.08, 0.168, 0.118], [0.98, 0.178, 0.128], [0.88, 0.19, 0.14], [0.8, 0.196, 0.146]]), r), COAT);
  add(loft([[1.53, 0.052, 0.056, 0, 0], [1.42, 0.058, 0.062, 0, -0.008]], limb), SKIN);
  // The head: crown, brow, cheeks, jaw and chin, with a nose on it.
  add(loft(thin<Ring>([[1.752, 0.03, 0.035, 0, -0.005], [1.735, 0.062, 0.074, 0, -0.004], [1.69, 0.082, 0.098, 0, 0], [1.635, 0.086, 0.104, 0, 0.002], [1.59, 0.083, 0.1, 0, 0.005], [1.55, 0.075, 0.09, 0, 0.012], [1.515, 0.058, 0.07, 0, 0.024], [1.492, 0.032, 0.036, 0, 0.044]]), fine ? 14 : 8), SKIN);
  if (fine) {
    add(new THREE.ConeGeometry(0.017, 0.052, 5, 1).rotateX(-0.42).translate(0, 1.598, 0.108).deleteAttribute('uv'), SKIN);
    for (const s of [1, -1]) add(new THREE.SphereGeometry(0.021, 6, 4).scale(0.42, 1.2, 0.8).translate(0.086 * s, 1.602, -0.004).deleteAttribute('uv'), SKIN);
  }
  // Hair to the collar on everybody; the shader lets some of it down, and puts a cap or a woolly hat on others.
  add(loft(thin<Ring>([[1.776, 0.03, 0.034, 0, -0.012], [1.76, 0.068, 0.08, 0, -0.014], [1.715, 0.09, 0.106, 0, -0.014], [1.665, 0.096, 0.105, 0, -0.022], [1.62, 0.094, 0.082, 0, -0.045], [1.57, 0.085, 0.062, 0, -0.056], [1.53, 0.066, 0.04, 0, -0.062]]), r), HAIR);
  add(loft(thin<Ring>([[1.69, 0.092, 0.07, 0, -0.045], [1.6, 0.102, 0.068, 0, -0.056], [1.5, 0.108, 0.056, 0, -0.078], [1.4, 0.108, 0.044, 0, -0.1], [1.3, 0.085, 0.03, 0, -0.112], [1.24, 0.04, 0.016, 0, -0.114]]), limb), LONG);
  add(loft(thin<Ring>([[1.808, 0.03, 0.03, 0, -0.01], [1.792, 0.075, 0.085, 0, -0.008], [1.745, 0.1, 0.116, 0, 0], [1.7, 0.103, 0.12, 0, 0.002], [1.678, 0.102, 0.118, 0, 0.004]]), r), CAP);
  if (fine) add(new THREE.SphereGeometry(0.036, 7, 5).translate(0, 1.852, -0.012).deleteAttribute('uv'), CAP);
  add(loft([[1.505, 0.078, 0.084, 0, 0], [1.475, 0.096, 0.1, 0, 0.002], [1.435, 0.1, 0.106, 0, 0.004], [1.41, 0.084, 0.09, 0, 0.004]], limb), SCARF);
  add(new THREE.BoxGeometry(0.07, 0.36, 0.02, 1, 3, 1).rotateX(0.06).translate(0.045, 1.25, 0.132).deleteAttribute('uv'), SCARF);
  // Corners are shared between the triangles that meet at them: how somebody stands is worked out for every corner.
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}
