import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CELL, HALF, N, type Island } from './island';

/** Metres along one side of a piece */
const TILE = 24;
const st = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The rock of the shore as the sea has worked it: the hill itself is known only every stride and a half, which
 * leaves a rock with flat sides and straight corners. Where rock stands among sand a finer skin is laid over it,
 * rounded at the shoulders and stepped along its beds. The drawn hill is let down under it, and at its edges the two
 * are one surface. The ground that feet stand on is not moved: the ledges lie half above and half below it, and keep
 * within a hand's breadth of it wherever anyone could walk.
 */
export class Ledges {
  readonly object = new THREE.Group();
  private pieces: { mesh: THREE.Mesh; x: number; z: number }[] = [];
  private reach: number;

  constructor(ctx: Ctx, island: Island, ground: THREE.Material, sink: (nodes: readonly number[], by: readonly number[]) => void) {
    this.object.name = 'ledges';
    this.reach = ctx.quality === 'high' ? 90 : 65;
    if (ctx.quality === 'low') return; // there the paint alone has to do
    const step = CELL / 6, H = island.heights, seed = Math.floor(ctx.rng('world/ledges')() * 1e6);
    /** never asked for near the rim of the map, where all is deep water */
    const node = (i: number, j: number) => H[j * N + i];
    /** the hill as it is drawn: two flat triangles to a square */
    const flat = (x: number, z: number) => {
      const u = (x + HALF) / CELL, v = (z + HALF) / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      return a + b < 1 ? node(i, j) + (node(i + 1, j) - node(i, j)) * a + (node(i, j + 1) - node(i, j)) * b
        : node(i + 1, j + 1) + (node(i, j + 1) - node(i + 1, j + 1)) * (1 - a) + (node(i + 1, j) - node(i + 1, j + 1)) * (1 - b);
    };
    const cub = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    /** and with its corners rounded off */
    const round = (x: number, z: number) => {
      const u = (x + HALF) / CELL, v = (z + HALF) / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i;
      let o = (j - 1) * N + i;
      const p = cub(H[o - 1], H[o], H[o + 1], H[o + 2], a); o += N;
      const q = cub(H[o - 1], H[o], H[o + 1], H[o + 2], a); o += N;
      const r = cub(H[o - 1], H[o], H[o + 1], H[o + 2], a); o += N;
      return cub(p, q, r, cub(H[o - 1], H[o], H[o + 1], H[o + 2], a), v - j);
    };
    const hash = (i: number, j: number, k: number) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) + seed; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const noise = (x: number, y: number, k: number) => {
      const i = Math.floor(x), j = Math.floor(y), a = st(0, 1, x - i), b = st(0, 1, y - j);
      return (hash(i, j, k) * (1 - a) + hash(i + 1, j, k) * a) * (1 - b) + (hash(i, j + 1, k) * (1 - a) + hash(i + 1, j + 1, k) * a) * b;
    };
    /** how much there is at a place: none on level ground, none on the great cliffs, none away from the sand */
    const worth = (x: number, z: number, y: number, gx: number, gz: number) => {
      if (y < -0.7 || y > 6.8) return 0;
      const up = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      if (up > 0.91 || up < 0.38) return 0;
      const wander = (noise(x * 0.9, z * 0.9, 5) - 0.5) * 0.05; // so that the edge of it runs in no straight line
      let k = st(0.88, 0.80, up + wander) * st(0.40, 0.48, up) * st(6.8, 5.2, y) * st(-0.7, 0.5, y);
      if (k <= 0) return 0;
      k *= st(0.05, 0.30, Math.max(island.sandAt(x, z), island.sandAt(x + 6, z), island.sandAt(x - 6, z), island.sandAt(x, z + 6), island.sandAt(x, z - 6)));
      return k > 0 ? k * st(38, 46, island.caveAt(x, z)) * (island.pierAt(x, z) ? 0 : 1) * st(0.30, 0.15, island.pathAt(x, z)) : 0;
    };
    // which pieces have any
    const DOWN = 0.95, sunk = new Float32Array(N * N), near = new Uint8Array(N * N), low: number[] = [], drop: number[] = [], want = new Set<number>(), across = Math.ceil((2 * HALF) / TILE);
    for (let j = 4; j < N - 4; j++) for (let i = 4; i < N - 4; i++) {
      const y = H[j * N + i]; if (y < -0.7 || y > 6.8) continue;
      const gx = H[j * N + i + 1] - H[j * N + i - 1], gz = H[(j + 1) * N + i] - H[(j - 1) * N + i];
      if (gx * gx + gz * gz < 0.25 * CELL * CELL * 4 * 0.9) continue;
      const x = -HALF + i * CELL, z = -HALF + j * CELL;
      const k = worth(x, z, y, gx / (2 * CELL), gz / (2 * CELL));
      if (k < 0.12) continue;
      const o = j * N + i; sunk[o] = st(0.12, 0.5, k); low.push(o); drop.push(DOWN * sunk[o]);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) want.add(Math.floor((z + b * CELL + HALF) / TILE) * across + Math.floor((x + a * CELL + HALF) / TILE));
      for (let b = -2; b <= 2; b++) near.fill(1, (j + b) * N + i - 2, (j + b) * N + i + 3); // farther off than that the hill is left as it is
    }
    sink(low, drop);
    /** how much of that letting down there is at a place, on the two triangles there */
    const let1 = (x: number, z: number) => {
      const u = (x + HALF) / CELL, v = (z + HALF) / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * N + i;
      return a + b < 1 ? sunk[o] + (sunk[o + 1] - sunk[o]) * a + (sunk[o + N] - sunk[o]) * b
        : sunk[o + N + 1] + (sunk[o + N] - sunk[o + N + 1]) * (1 - a) + (sunk[o + 1] - sunk[o + N + 1]) * (1 - b);
    };
    const n = Math.round(TILE / step), W = n + 3, P = new Float32Array(W * W * 3), K = new Float32Array(W * W), M = Math.round(0.9 / step), RW = W + 2 * M, R = new Float32Array(RW * RW);
    for (const id of want) {
      const x0 = -HALF + (id % across) * TILE, z0 = -HALF + Math.floor(id / across) * TILE;
      for (let j = 0; j < RW; j++) for (let i = 0; i < RW; i++) {
        const x = x0 + (i - M - 1) * step, z = z0 + (j - M - 1) * step;
        R[j * RW + i] = near[Math.floor((z + HALF) / CELL) * N + Math.floor((x + HALF) / CELL)] ? round(x, z) : flat(x, z);
      }
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const o = j * W + i, q = (j + M) * RW + i + M, wide = 1 / (2 * M * step), gx = (R[q + M] - R[q - M]) * wide, gz = (R[q + M * RW] - R[q - M * RW]) * wide, x = x0 + (i - 1) * step, z = z0 + (j - 1) * step, here = near[Math.floor((z + HALF) / CELL) * N + Math.floor((x + HALF) / CELL)], y = here ? flat(x, z) : 0, k = here ? let1(x, z) : 0;
        K[o] = k;
        if (k <= 0) { P[o * 3] = x; P[o * 3 + 1] = y - 0.02; P[o * 3 + 2] = z; continue; }
        const y1 = R[q], l = 1 / Math.sqrt(1 + gx * gx + gz * gz);
        // beds that dip a little, as the paint has them; each split across into blocks, and some of the blocks are gone
        const along = x * 0.8 - z * 0.6, over = x * 0.6 + z * 0.8, bed = (y1 + x * 0.07 - z * 0.05 + 0.9 * (noise(along * 0.13, over * 0.13, 1) - 0.5)) / 1.25, b = Math.floor(bed), t = bed - b;
        const cut = 0.42 + 0.16 * hash(b, 0, 2), block = noise(along * 0.42 + b * 3.7, over * 0.42, 3), size = 0.14 + 0.26 * st(0.30, 0.62, block);
        const lip = st(0, cut, t) * (1 - st(cut, 1, t)) * size;
        // stepped boldly where it is steep, and hardly at all where feet might stand
        const s = st(0.10, 1, k), bold = s * (0.30 + 0.70 * st(0.80, 0.66, l)), d = bold * (lip + 0.10 * noise(x * 0.7, z * 0.7, 4) - 0.17) - 0.02 * (1 - st(0, 0.1, k));
        P[o * 3] = x - gx * l * d; P[o * 3 + 1] = y + Math.min(0.10, y1 - y) * s + l * d; P[o * 3 + 2] = z - gz * l * d;
      }
      const pos: number[] = [], nor: number[] = [], idx: number[] = [], at = new Int32Array(W * W).fill(-1);
      const put = (o: number) => {
        if (at[o] >= 0) return at[o];
        const a = (o - 1) * 3, b = (o + 1) * 3, c = (o - W) * 3, d = (o + W) * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
        const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux, l = st(0, 0.35, K[o]) / Math.max(1e-6, Math.hypot(nx, ny, nz)); // its length says how far it is to be believed
        pos.push(P[o * 3], P[o * 3 + 1], P[o * 3 + 2]); nor.push(nx * l, ny * l, nz * l);
        return (at[o] = pos.length / 3 - 1);
      };
      for (let j = 1; j <= n; j++) for (let i = 1; i <= n; i++) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        if (K[a] + K[b] + K[c] + K[d] <= 0) continue;
        const A = put(a), B = put(b), C = put(c), D = put(d);
        idx.push(A, C, B, B, C, D);
      }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aSkin', new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, ground);
      mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.visible = false;
      mesh.renderOrder = 3.9; // before the hill, so that what it covers is not painted twice
      this.object.add(mesh);
      this.pieces.push({ mesh, x: x0 + TILE / 2, z: z0 + TILE / 2 });
    }
  }

  update(cam: THREE.Vector3) {
    for (const p of this.pieces) p.mesh.visible = Math.hypot(p.x - cam.x, p.z - cam.z) < this.reach + TILE * 0.7 && cam.y < 90;
  }

  dispose() { for (const p of this.pieces) p.mesh.geometry.dispose(); }
}
