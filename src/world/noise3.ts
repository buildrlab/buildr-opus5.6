import * as THREE from 'three';
import type { Rand } from './noise';

/**
 * A block of tiling noise for the clouds. r: heaped billows, round like cauliflower;
 * g: the same again but finer, for fraying their edges.
 */
export function makeCloudNoise(r: Rand, N = 64): THREE.Data3DTexture {
  // nearest-point distances on a jittered lattice that wraps
  const cellular = (cells: number) => {
    const n3 = cells * cells * cells, P = new Float32Array(n3 * 3), out = new Float32Array(N * N * N), s = N / cells;
    for (let i = 0; i < P.length; i++) P[i] = r();
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x + 0.5) / s, fy = (y + 0.5) / s, fz = (z + 0.5) / s, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      let m = 9;
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const i = (((iz + c + cells) % cells) * cells + ((iy + b + cells) % cells)) * cells + ((ix + a + cells) % cells);
        const dx = ix + a + P[i * 3] - fx, dy = iy + b + P[i * 3 + 1] - fy, dz = iz + c + P[i * 3 + 2] - fz, d = dx * dx + dy * dy + dz * dz;
        if (d < m) m = d;
      }
      out[(z * N + y) * N + x] = Math.max(0, 1 - Math.sqrt(m));
    }
    return out;
  };
  const a = cellular(4), b = cellular(8), c = cellular(16), n = N * N * N, data = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) {
    data[i * 2] = 255 * Math.min(1, a[i] * 0.62 + b[i] * 0.27 + c[i] * 0.13);
    data[i * 2 + 1] = 255 * Math.min(1, b[i] * 0.60 + c[i] * 0.42);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
