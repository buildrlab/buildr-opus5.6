/**
 * Sculpting with code. A creature is described as a list of soft clay lumps
 * ("prims"), each tied to a bone. They are blended into one signed distance
 * field, turned into a mesh with surface nets, and skinned to the bones they
 * came from. No model files anywhere.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];

export interface Prim {
  /** Round cone from a to b with radii ra and rb. a equal to b makes a ball. */
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  bone: number;
  /** Blend distance with everything sculpted before it. */
  k: number;
  /** Squash along these axes (1 = round, 0.5 = half as thick). */
  squash?: { n: V3; s: number }[];
  /** How far the influence of the bone fades past the lump. */
  soft?: number;
  /** Carves instead of adding. */
  cut?: boolean;
}

export interface Axis {
  /** Cell size as a function of position along the axis. */
  from: number;
  to: number;
  cell: (v: number) => number;
}

export interface Sculpt {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  /** Strongest bone for each vertex. */
  bone: Uint16Array;
  count: number;
}

const _g: V3 = [0, 0, 0];

/** First-order distance from a point to a (possibly squashed) round cone. */
export function primDistance(p: Prim, x: number, y: number, z: number): number {
  let px = x - p.a[0];
  let py = y - p.a[1];
  let pz = z - p.a[2];
  const sq = p.squash;
  if (sq) {
    for (const s of sq) {
      const d = (px * s.n[0] + py * s.n[1] + pz * s.n[2]) * (1 / s.s - 1);
      px += s.n[0] * d;
      py += s.n[1] * d;
      pz += s.n[2] * d;
    }
  }
  const bx = p.b[0] - p.a[0];
  const by = p.b[1] - p.a[1];
  const bz = p.b[2] - p.a[2];
  const bb = bx * bx + by * by + bz * bz;
  let t = bb > 1e-10 ? (px * bx + py * by + pz * bz) / bb : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = px - bx * t;
  const qy = py - by * t;
  const qz = pz - bz * t;
  const l = Math.sqrt(qx * qx + qy * qy + qz * qz);
  let d = l - (p.ra + (p.rb - p.ra) * t);
  if (sq && l > 1e-6) {
    _g[0] = qx / l;
    _g[1] = qy / l;
    _g[2] = qz / l;
    for (let i = sq.length - 1; i >= 0; i--) {
      const s = sq[i];
      const e = (_g[0] * s.n[0] + _g[1] * s.n[1] + _g[2] * s.n[2]) * (1 / s.s - 1);
      _g[0] += s.n[0] * e;
      _g[1] += s.n[1] * e;
      _g[2] += s.n[2] * e;
    }
    d /= Math.max(1, Math.hypot(_g[0], _g[1], _g[2]));
  }
  return d;
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function buildAxis(ax: Axis, scale: number): Float32Array {
  const out: number[] = [ax.from];
  let v = ax.from;
  while (v < ax.to) {
    v += ax.cell(v) * scale;
    out.push(v);
  }
  return new Float32Array(out);
}

const FAR = 1e3;

export function sculpt(
  prims: Prim[],
  axes: { x: Axis; y: Axis; z: Axis },
  boneParent: number[],
  scale = 1,
  /** Optional fine displacement of the field, in metres. */
  detail?: (x: number, y: number, z: number) => number,
): Sculpt {
  const X = buildAxis(axes.x, scale);
  const Y = buildAxis(axes.y, scale);
  const Z = buildAxis(axes.z, scale);
  const nx = X.length;
  const ny = Y.length;
  const nz = Z.length;
  const field = new Float32Array(nx * ny * nz).fill(FAR);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);

  const lower = (A: Float32Array, v: number) => {
    let lo = 0;
    let hi = A.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (A[m] < v) lo = m + 1;
      else hi = m;
    }
    return lo;
  };

  for (const p of prims) {
    const pad = Math.max(p.ra, p.rb) + p.k + 0.03;
    const i0 = Math.max(0, lower(X, Math.min(p.a[0], p.b[0]) - pad) - 1);
    const i1 = Math.min(nx - 1, lower(X, Math.max(p.a[0], p.b[0]) + pad));
    const j0 = Math.max(0, lower(Y, Math.min(p.a[1], p.b[1]) - pad) - 1);
    const j1 = Math.min(ny - 1, lower(Y, Math.max(p.a[1], p.b[1]) + pad));
    const k0 = Math.max(0, lower(Z, Math.min(p.a[2], p.b[2]) - pad) - 1);
    const k1 = Math.min(nz - 1, lower(Z, Math.max(p.a[2], p.b[2]) + pad));
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const o = at(i, j, k);
          const d = primDistance(p, X[i], Y[j], Z[k]);
          field[o] = p.cut ? -smin(-field[o], d, p.k) : smin(field[o], d, p.k);
        }
  }
  if (detail)
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const o = at(i, j, k);
          if (Math.abs(field[o]) < 0.06) field[o] -= detail(X[i], Y[j], Z[k]);
        }

  // Surface nets: one vertex for every cell the surface passes through.
  const cellVertex = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let n = 0; n < 8; n++) {
          const v = field[at(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2))];
          c[n] = v;
          if (v < 0) mask |= 1 << n;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (let e = 0; e < 12; e++) {
          const axis = e >> 2;
          const u = e & 1;
          const w = (e >> 1) & 1;
          let a = 0;
          if (axis === 0) a = (u << 1) | (w << 2);
          else if (axis === 1) a = u | (w << 2);
          else a = u | (w << 1);
          const b = a | (1 << axis);
          const fa = c[a];
          const fb = c[b];
          if (fa < 0 === fb < 0) continue;
          const t = fa / (fa - fb);
          sx += axis === 0 ? t : a & 1;
          sy += axis === 1 ? t : (a >> 1) & 1;
          sz += axis === 2 ? t : a >> 2;
          n++;
        }
        sx /= n;
        sy /= n;
        sz /= n;
        cellVertex[at(i, j, k)] = pos.length / 3;
        const hx = X[i + 1] - X[i];
        const hy = Y[j + 1] - Y[j];
        const hz = Z[k + 1] - Z[k];
        pos.push(X[i] + sx * hx, Y[j] + sy * hy, Z[k] + sz * hz);
        const mix = (a: number, b: number, t: number) => a + (b - a) * t;
        const gx = mix(mix(c[1] - c[0], c[3] - c[2], sy), mix(c[5] - c[4], c[7] - c[6], sy), sz) / hx;
        const gy = mix(mix(c[2] - c[0], c[3] - c[1], sx), mix(c[6] - c[4], c[7] - c[5], sx), sz) / hy;
        const gz = mix(mix(c[4] - c[0], c[5] - c[1], sx), mix(c[6] - c[2], c[7] - c[3], sx), sy) / hz;
        const l = Math.hypot(gx, gy, gz) || 1;
        nor.push(gx / l, gy / l, gz / l);
      }

  const idx: number[] = [];
  const quad = (a: number, b: number, d: number, e: number, flip: boolean) => {
    if (a < 0 || b < 0 || d < 0 || e < 0) return;
    if (flip) idx.push(a, d, b, a, e, d);
    else idx.push(a, b, d, a, d, e);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s = field[at(i, j, k)] < 0;
        if (s !== field[at(i + 1, j, k)] < 0)
          quad(cellVertex[at(i, j - 1, k - 1)], cellVertex[at(i, j, k - 1)], cellVertex[at(i, j, k)], cellVertex[at(i, j - 1, k)], !s);
        if (s !== field[at(i, j + 1, k)] < 0)
          quad(cellVertex[at(i - 1, j, k - 1)], cellVertex[at(i - 1, j, k)], cellVertex[at(i, j, k)], cellVertex[at(i, j, k - 1)], !s);
        if (s !== field[at(i, j, k + 1)] < 0)
          quad(cellVertex[at(i - 1, j - 1, k)], cellVertex[at(i, j - 1, k)], cellVertex[at(i, j, k)], cellVertex[at(i - 1, j, k)], !s);
      }

  const count = pos.length / 3;
  const skin = skinWeights(prims, pos, count, boneParent);
  return {
    position: new Float32Array(pos),
    normal: new Float32Array(nor),
    index: new Uint32Array(idx),
    count,
    ...skin,
  };
}

function skinWeights(prims: Prim[], pos: number[], count: number, parent: number[]) {
  const nb = parent.length;
  // Bones only share a vertex when they are neighbours in the skeleton, so the
  // left leg never drags the right one.
  const near: boolean[][] = [];
  const chain = (b: number) => {
    const out: number[] = [];
    for (let i = b; i >= 0; i = parent[i]) out.push(i);
    return out;
  };
  for (let a = 0; a < nb; a++) {
    near.push([]);
    const ca = chain(a);
    for (let b = 0; b < nb; b++) {
      const cb = chain(b);
      let hops = 99;
      for (let i = 0; i < ca.length; i++) {
        const j = cb.indexOf(ca[i]);
        if (j >= 0) {
          hops = i + j;
          break;
        }
      }
      near[a].push(hops <= 2);
    }
  }
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const bone = new Uint16Array(count);
  const solid = prims.filter((p) => !p.cut);
  const w = new Float32Array(nb);
  const d = new Float32Array(solid.length);
  for (let v = 0; v < count; v++) {
    const x = pos[v * 3];
    const y = pos[v * 3 + 1];
    const z = pos[v * 3 + 2];
    let min = FAR;
    let best = 0;
    for (let i = 0; i < solid.length; i++) {
      d[i] = primDistance(solid[i], x, y, z);
      if (d[i] < min) {
        min = d[i];
        best = i;
      }
    }
    const main = solid[best].bone;
    w.fill(0);
    for (let i = 0; i < solid.length; i++) {
      const p = solid[i];
      if (!near[main][p.bone]) continue;
      const s = p.soft ?? 0.014;
      const q = Math.exp(-Math.max(0, d[i] - min) / s);
      if (q > w[p.bone]) w[p.bone] = q;
    }
    let sum = 0;
    const top = [0, 0, 0, 0];
    const topW = [0, 0, 0, 0];
    for (let b = 0; b < nb; b++) {
      const q = w[b];
      if (q < 0.01) continue;
      for (let s = 0; s < 4; s++)
        if (q > topW[s]) {
          for (let r = 3; r > s; r--) {
            topW[r] = topW[r - 1];
            top[r] = top[r - 1];
          }
          topW[s] = q;
          top[s] = b;
          break;
        }
    }
    for (let s = 0; s < 4; s++) sum += topW[s];
    for (let s = 0; s < 4; s++) {
      skinIndex[v * 4 + s] = top[s];
      skinWeight[v * 4 + s] = topW[s] / sum;
    }
    bone[v] = top[0];
  }
  return { skinIndex, skinWeight, bone };
}

/** Relax the weights along the mesh so that bends stay round. */
export function smoothWeights(s: Sculpt, bones: number, passes: number) {
  const n = s.count;
  let full = new Float32Array(n * bones);
  for (let v = 0; v < n; v++) for (let i = 0; i < 4; i++) full[v * bones + s.skinIndex[v * 4 + i]] += s.skinWeight[v * 4 + i];
  for (let p = 0; p < passes; p++) {
    const next = full.slice();
    const deg = new Float32Array(n).fill(1);
    for (let t = 0; t < s.index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = s.index[t + e];
        const b = s.index[t + ((e + 1) % 3)];
        for (let i = 0; i < bones; i++) {
          next[a * bones + i] += full[b * bones + i];
          next[b * bones + i] += full[a * bones + i];
        }
        deg[a]++;
        deg[b]++;
      }
    for (let v = 0; v < n; v++) for (let i = 0; i < bones; i++) next[v * bones + i] /= deg[v];
    full = next;
  }
  for (let v = 0; v < n; v++) {
    const order: [number, number][] = [];
    for (let i = 0; i < bones; i++) if (full[v * bones + i] > 0.004) order.push([full[v * bones + i], i]);
    order.sort((a, b) => b[0] - a[0]);
    let sum = 0;
    for (let i = 0; i < 4; i++) sum += order[i]?.[0] ?? 0;
    for (let i = 0; i < 4; i++) {
      s.skinWeight[v * 4 + i] = (order[i]?.[0] ?? 0) / sum;
      s.skinIndex[v * 4 + i] = order[i]?.[1] ?? 0;
    }
    s.bone[v] = order[0][1];
  }
}

export function toGeometry(s: Sculpt): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(s.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(s.skinWeight, 4));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  return g;
}

export const evenAxis = (from: number, to: number, cell: number): Axis => ({ from, to, cell: () => cell });

/** The same lump on the other side of the body. */
export function mirror(p: Prim, bone: number): Prim {
  const m = (v: V3): V3 => [-v[0], v[1], v[2]];
  return { ...p, a: m(p.a), b: m(p.b), bone, squash: p.squash?.map((s) => ({ n: m(s.n), s: s.s })) };
}
