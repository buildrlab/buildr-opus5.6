import * as THREE from 'three';
import { clamp, type Rand } from './noise';

/** One tiling 256 x 256 texture that every shader shares.
 *  R soft clouds, G billows, B brush strokes (long along x), A fine grain. */
export function makeNoiseTexture(rand: Rand): THREE.DataTexture {
  const S = 256;
  const layer = (px: number, py: number) => {
    const gx = new Float32Array(px * py), gy = new Float32Array(px * py);
    for (let i = 0; i < gx.length; i++) { const a = rand() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const v = (y / S) * py, j = Math.floor(v), fy = v - j, j1 = (j + 1) % py, sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      for (let x = 0; x < S; x++) {
        const u = (x / S) * px, i = Math.floor(u), fx = u - i, i1 = (i + 1) % px, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const a = j * px + i, b = j * px + i1, c = j1 * px + i, d = j1 * px + i1;
        const n0 = gx[a] * fx + gy[a] * fy, n1 = gx[b] * (fx - 1) + gy[b] * fy;
        const n2 = gx[c] * fx + gy[c] * (fy - 1), n3 = gx[d] * (fx - 1) + gy[d] * (fy - 1);
        const m = n0 + (n1 - n0) * sx;
        out[y * S + x] = 1.5 * (m + (n2 + (n3 - n2) * sx - m) * sy);
      }
    }
    return out;
  };
  const A = [4, 8, 16, 32, 64].map((p) => layer(p, p)), B = [5, 10, 20, 40, 80].map((p) => layer(p, p));
  const C = [layer(5, 26), layer(11, 60), layer(24, 110)], D = [layer(32, 32), layer(64, 64), layer(128, 128)];
  const w = [0.5, 0.26, 0.13, 0.07, 0.04];
  const px = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    let r = 0, g = 0;
    for (let k = 0; k < 5; k++) { r += A[k][i] * w[k]; g += Math.abs(B[k][i]) * w[k]; }
    px[i * 4] = clamp((r * 1.35 + 0.5) * 255, 0, 255);
    px[i * 4 + 1] = clamp((1 - g * 2.6) * 255, 0, 255);
    px[i * 4 + 2] = clamp(((C[0][i] * 0.55 + C[1][i] * 0.3 + C[2][i] * 0.2) * 1.2 + 0.5) * 255, 0, 255);
    px[i * 4 + 3] = clamp(((D[0][i] * 0.5 + D[1][i] * 0.3 + D[2][i] * 0.25) * 1.2 + 0.5) * 255, 0, 255);
  }
  const t = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
