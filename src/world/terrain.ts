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

/** Four chunks at the coarsest stride as one mesh, for the far side of the island: a quarter of the draw calls. */
function makeBlock(h: Float32Array, ci: number, cj: number): THREE.BufferGeometry {
  const step = STRIDES[3], n = (Q * 2) / step, W = n + 1, pos: number[] = [], idx: number[] = [];
  const at = (i: number, j: number, drop: number) => { const gi = ci * Q + i * step, gj = cj * Q + j * step; return pos.push(-HALF + gi * CELL, h[gj * N + gi] - drop, -HALF + gj * CELL) / 3 - 1; };
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) at(i, j, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  const edge = (f: (k: number) => [number, number], flip: boolean) => {
    for (let k = 0; k < n; k++) {
      const [ai, aj] = f(k), [bi, bj] = f(k + 1), a = aj * W + ai, b = bj * W + bi, c = at(ai, aj, 5), d = at(bi, bj, 5);
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  };
  edge((k) => [k, 0], true); edge((k) => [k, n], false); edge((k) => [0, k], false); edge((k) => [n, k], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

interface Chunk { geo: THREE.BufferGeometry; x: number; z: number; r: number; top: number; lod: number; mesh: THREE.Mesh }

export class Terrain {
  readonly object = new THREE.Group();
  private chunks: Chunk[] = [];
  private blocks: { mesh: THREE.Mesh; parts: Chunk[] }[] = [];
  private index = STRIDES.map(makeIndex);
  /** Distance at which each coarser level takes over */
  private far: number[];

  /** `open` is for the few pieces the sea cave runs through: a material that can leave holes costs more, so no others have it */
  constructor(island: Island, readonly material: THREE.Material, detail: number, shadows: boolean, open?: THREE.Material) {
    const cave = island.cave && { x: island.cave.x + island.cave.s * 18, z: island.cave.z + island.cave.c * 18 };
    const skin = (ci: number, cj: number, n: number) => { const s = n * Q * CELL, x = -HALF + ci * Q * CELL, z = -HALF + cj * Q * CELL; return open && cave && cave.x > x - 34 && cave.x < x + s + 34 && cave.z > z - 34 && cave.z < z + s + 34 ? open : material; };
    this.far = [110 * detail, 230 * detail, 460 * detail];
    this.object.name = 'terrain';
    const W = Q + 1, h = island.heights, byKey = new Map<string, { mesh: THREE.Mesh; parts: Chunk[] }>();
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
      const mesh = new THREE.Mesh(geo, skin(ci, cj, 1));
      mesh.receiveShadow = shadows;
      mesh.castShadow = false;
      mesh.renderOrder = 4; // after everything that stands on it: what they hide of the dearest thing to paint is never painted
      mesh.matrixAutoUpdate = false;
      this.object.add(mesh);
      const c = geo.boundingSphere!.center;
      this.chunks.push({ geo, mesh, x: c.x, z: c.z, r: (Q * CELL) / 2, top: Math.max(120, geo.boundingBox!.max.y + 12), lod: 3 });
      const bi = ci >> 1, bj = cj >> 1, key = `${bi},${bj}`;
      let B = byKey.get(key);
      if (!B) {
        const m = new THREE.Mesh(makeBlock(h as Float32Array, bi * 2, bj * 2), skin(bi * 2, bj * 2, 2));
        m.receiveShadow = shadows; m.matrixAutoUpdate = false; m.renderOrder = 4;
        this.object.add(m);
        B = { mesh: m, parts: [] };
        byKey.set(key, B); this.blocks.push(B);
      }
      B.parts.push(this.chunks[this.chunks.length - 1]);
    }
  }

  /** Let the drawn ground down at some of its points, where something finer lies over it (see ledges.ts). Before the first frame. */
  sink(nodes: readonly number[], by: readonly number[]) {
    const W = Q + 1, down = new Map(nodes.map((o, i) => [o, by[i]]));
    if (!down.size) return;
    for (const c of this.chunks) {
      const p = c.geo.getAttribute('position') as THREE.BufferAttribute, a = p.array as Float32Array;
      const ci = Math.round((a[0] + HALF) / CELL), cj = Math.round((a[2] + HALF) / CELL);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const d = down.get((cj + j) * N + ci + i); if (d) a[(j * W + i) * 3 + 1] -= d; }
    }
  }

  update(cam: THREE.Vector3) {
    for (const c of this.chunks) {
      const dx = Math.max(0, Math.abs(cam.x - c.x) - c.r), dz = Math.max(0, Math.abs(cam.z - c.z) - c.r);
      const d = Math.hypot(dx, dz, Math.max(0, cam.y - c.top)) * (c.top > 140 ? 1.7 : 1); // from its own top: on Slieve League the ground underfoot counted as far off, and she stood in it to the waist. The next slopes over can still be coarser there
      const f = this.far;
      const lod = d < f[0] ? 0 : d < f[1] ? 1 : d < f[2] ? 2 : 3;
      if (lod !== c.lod) { c.lod = lod; c.geo.setIndex(this.index[lod]); }
    }
    for (const b of this.blocks) {
      let far = true;
      for (const c of b.parts) if (c.lod !== 3) { far = false; break; }
      b.mesh.visible = far;
      for (const c of b.parts) c.mesh.visible = !far;
    }
  }

  dispose() { for (const c of this.chunks) c.geo.dispose(); for (const b of this.blocks) b.mesh.geometry.dispose(); }
}
