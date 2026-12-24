import * as THREE from 'three';
import { CELL, HALF, N, type Island } from './island';

const CHUNKS = 16;
const Q = (N - 1) / CHUNKS; // 64 quads per chunk side
const STRIDES = [1, 2, 4, 8];

/** Index buffer for one chunk at a given stride, with skirts that hide cracks between levels. */
function makeIndex(step: number): THREE.BufferAttribute {
  const W = Q + 1, idx: number[] = [];
  for (let j = 0; j < Q; j += step) for (let i = 0; i < Q; i += step) {
    const a = j * W + i, b = a + step, c = a + step * W, d = c + step;
    // same split as Island.heightAt: the diagonal runs b-c
    idx.push(a, c, b, b, c, d);
  }
  const S = W * W;
  const edge = (v: (k: number) => number, base: number, flip: boolean) => {
    for (let k = 0; k < Q; k += step) {
      const a = v(k), b = v(k + step), c = S + base + k, d = S + base + k + step;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  };
  edge((k) => k, 0, true);
  edge((k) => Q * W + k, W, false);
  edge((k) => k * W, 2 * W, false);
  edge((k) => k * W + Q, 3 * W, true);
  return new THREE.BufferAttribute(new Uint16Array(idx), 1);
}

interface Chunk { geo: THREE.BufferGeometry; x: number; z: number; r: number; lod: number; mesh: THREE.Mesh }

export class Terrain {
  readonly object = new THREE.Group();
  private chunks: Chunk[] = [];
  private index = STRIDES.map(makeIndex);
  /** Distance at which each coarser level takes over */
  private far: number[];

  constructor(island: Island, readonly material: THREE.Material, detail: number, shadows: boolean) {
    this.far = [110 * detail, 230 * detail, 460 * detail];
    this.object.name = 'terrain';
    const W = Q + 1, h = island.heights;
    for (let cj = 0; cj < CHUNKS; cj++) for (let ci = 0; ci < CHUNKS; ci++) {
      let top = -99;
      const pos = new Float32Array((W * W + 4 * W) * 3);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const gi = ci * Q + i, gj = cj * Q + j, y = h[gj * N + gi], o = (j * W + i) * 3;
        pos[o] = -HALF + gi * CELL; pos[o + 1] = y; pos[o + 2] = -HALF + gj * CELL;
        if (y > top) top = y;
      }
      if (top < -26) continue; // deep sea floor is never seen
      const skirt = (n: number, src: (k: number) => number) => {
        for (let k = 0; k < W; k++) {
          const s = src(k) * 3, o = (W * W + n * W + k) * 3;
          pos[o] = pos[s]; pos[o + 1] = pos[s + 1] - 5; pos[o + 2] = pos[s + 2];
        }
      };
      skirt(0, (k) => k); skirt(1, (k) => Q * W + k); skirt(2, (k) => k * W); skirt(3, (k) => k * W + Q);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(this.index[3]);
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = shadows;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      this.object.add(mesh);
      const c = geo.boundingSphere!.center;
      this.chunks.push({ geo, mesh, x: c.x, z: c.z, r: (Q * CELL) / 2, lod: 3 });
    }
  }

  update(cam: THREE.Vector3) {
    for (const c of this.chunks) {
      const dx = Math.max(0, Math.abs(cam.x - c.x) - c.r), dz = Math.max(0, Math.abs(cam.z - c.z) - c.r);
      const d = Math.hypot(dx, dz, Math.max(0, cam.y - 120));
      const f = this.far;
      const lod = d < f[0] ? 0 : d < f[1] ? 1 : d < f[2] ? 2 : 3;
      if (lod !== c.lod) { c.lod = lod; c.geo.setIndex(this.index[lod]); }
    }
  }

  dispose() { for (const c of this.chunks) c.geo.dispose(); }
}
