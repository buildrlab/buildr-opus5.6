/**
 * Ponies, red deer, goats and foxes: skeletons, bodies and hair, all from code.
 * Each faces +Z and stands with its feet at y 0. `Quad` moves them.
 */
import * as THREE from 'three';
import { clamp, smooth, type BoneDef } from '../rig';
import type { V3 } from '../sculpt';
import { Clay } from './beasts';
import type { Build } from './quad';

export interface Animal {
  build: Build;
  geometry: THREE.BufferGeometry;
}

/** Which of the animal's own colours a point takes: none, coat, or mane. */
const PLAIN = 0;
const COAT = 1;
const MANE = 2;

interface Frame {
  body: V3;
  fore: V3;
  rump: V3;
  neck: V3;
  nape: V3;
  head: V3;
  jaw: V3;
  ear: V3;
  tail: [V3, V3, V3];
  shoulder: V3;
  knee: V3;
  ffet: V3;
  fhoof: V3;
  hip: V3;
  stifle: V3;
  hock: V3;
  hfet: V3;
  hhoof: V3;
}
const other = (p: V3): V3 => [-p[0], p[1], p[2]];

function skeleton(f: Frame): BoneDef[] {
  const out: BoneDef[] = [
    { name: 'body', parent: null, at: f.body },
    { name: 'fore', parent: 'body', at: f.fore },
    { name: 'rump', parent: 'body', at: f.rump },
    { name: 'neck', parent: 'fore', at: f.neck },
    { name: 'nape', parent: 'neck', at: f.nape },
    { name: 'head', parent: 'nape', at: f.head },
    { name: 'jaw', parent: 'head', at: f.jaw },
    { name: 'earL', parent: 'head', at: f.ear },
    { name: 'earR', parent: 'head', at: other(f.ear) },
    { name: 'tail0', parent: 'rump', at: f.tail[0] },
    { name: 'tail1', parent: 'tail0', at: f.tail[1] },
    { name: 'tail2', parent: 'tail1', at: f.tail[2] },
  ];
  for (const [s, m] of [
    ['L', (p: V3) => p],
    ['R', other],
  ] as const) {
    out.push(
      { name: 'shoulder' + s, parent: 'fore', at: m(f.shoulder) },
      { name: 'knee' + s, parent: 'shoulder' + s, at: m(f.knee) },
      { name: 'ffet' + s, parent: 'knee' + s, at: m(f.ffet) },
      { name: 'fhoof' + s, parent: 'ffet' + s, at: m(f.fhoof) },
      { name: 'hip' + s, parent: 'rump', at: m(f.hip) },
      { name: 'stifle' + s, parent: 'hip' + s, at: m(f.stifle) },
      { name: 'hock' + s, parent: 'stifle' + s, at: m(f.hock) },
      { name: 'hfet' + s, parent: 'hock' + s, at: m(f.hfet) },
      { name: 'hhoof' + s, parent: 'hfet' + s, at: m(f.hhoof) },
    );
  }
  return out;
}

/** How far to bend neck and head so that the mouth meets the grass. */
function grazing(f: Frame, mouth: V3, face: number): [number, number, number] {
  const turn = (y: number, z: number, a: number): [number, number] => [
    y * Math.cos(a) - z * Math.sin(a),
    y * Math.sin(a) + z * Math.cos(a),
  ];
  const height = (a: number) => {
    const b = a * 1.35;
    const h = face;
    const p1 = turn(f.nape[1] - f.neck[1], f.nape[2] - f.neck[2], a);
    const p2 = turn(f.head[1] - f.nape[1], f.head[2] - f.nape[2], b);
    const p3 = turn(mouth[1] - f.head[1], mouth[2] - f.head[2], h);
    return f.neck[1] + p1[0] + p2[0] + p3[0];
  };
  let lo = 0;
  let hi = 1.7;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (height(m) > 0.015) lo = m;
    else hi = m;
  }
  return [lo, lo * 0.35, face - lo * 1.35];
}

interface LegSize {
  upper: [number, number];
  knee: number;
  cannon: number;
  fetlock: number;
  hoof: [number, number];
  thigh: [number, number];
  gaskin: [number, number];
  hock: number;
  shank: number;
}
function legs(c: Clay, f: Frame, r: LegSize, k: number) {
  const mid = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  c.pair('shoulderL', f.shoulder, mid(f.shoulder, f.knee, 0.9), r.upper[0], r.upper[1], k * 1.4, { soft: k });
  c.pair('kneeL', f.knee, mid(f.knee, f.ffet, 0.12), r.knee, r.knee * 0.85, k * 0.6);
  c.pair('kneeL', mid(f.knee, f.ffet, 0.15), mid(f.knee, f.ffet, 0.95), r.cannon * 1.08, r.cannon, k * 0.5);
  c.pair('ffetL', f.ffet, mid(f.ffet, f.fhoof, 0.3), r.fetlock, r.fetlock * 0.9, k * 0.4);
  c.pair('hipL', mid(f.hip, f.stifle, 0.05), mid(f.hip, f.stifle, 0.9), r.thigh[0], r.thigh[1], k * 1.8, { soft: k * 1.5 });
  c.pair('stifleL', mid(f.stifle, f.hock, 0.02), mid(f.stifle, f.hock, 0.92), r.gaskin[0], r.gaskin[1], k * 1.2, { soft: k });
  c.pair(
    'hockL',
    [f.hock[0], f.hock[1] + r.hock * 0.35, f.hock[2] - r.hock * 0.25],
    mid(f.hock, f.hfet, 0.12),
    r.hock,
    r.hock * 0.85,
    k * 0.6,
  );
  c.pair('hockL', mid(f.hock, f.hfet, 0.12), mid(f.hock, f.hfet, 0.95), r.shank * 1.1, r.shank, k * 0.5);
  c.pair('hfetL', f.hfet, mid(f.hfet, f.hhoof, 0.3), r.fetlock, r.fetlock * 0.9, k * 0.4);
  for (const [b, h, a] of [
    ['ffetL', f.fhoof, f.ffet],
    ['hfetL', f.hhoof, f.hfet],
  ] as const) {
    c.pair(b, mid(a, h, 0.35), mid(a, h, 0.62), r.fetlock * 0.85, r.hoof[0], k * 0.4);
    c.pair(b, [h[0], a[1] * 0.42, h[2]], [h[0], r.hoof[1] * 0.35, h[2] + r.hoof[1] * 0.22], r.hoof[0], r.hoof[1], k * 0.3);
  }
}

/** A muscle standing out along a line, or with `up` below 0 the hollow between two: from, to, how broad, how high. Metres, on the left side. */
type Sinew = [V3, V3, number, number];
/** Raises muscles, bones and hollows on a sculpted body, both sides alike, and turns the skin to match. */
function sinews(g: THREE.BufferGeometry, list: Sinew[]): void {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const c = g.attributes.color;
  const height = (x: number, y: number, z: number) => {
    let h = 0;
    for (const [a, b, w, up] of list) {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / Math.max(dx * dx + dy * dy + dz * dz, 1e-9));
      const q = ((x - a[0] - dx * t) ** 2 + (y - a[1] - dy * t) ** 2 + (z - a[2] - dz * t) ** 2) / (w * w);
      if (q < 6) h += up * 1.75 * Math.exp(-q);
    }
    return h;
  };
  const e = 0.003;
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) < 0 ? -1 : 1;
    const x = p.getX(i) * s;
    const y = p.getY(i);
    const z = p.getZ(i);
    const h = height(x, y, z);
    const gx = (height(x + e, y, z) - h) / e;
    const gy = (height(x, y + e, z) - h) / e;
    const gz = (height(x, y, z + e) - h) / e;
    if (!h && !gx && !gy && !gz) continue;
    const nx = n.getX(i) * s;
    const ny = n.getY(i);
    const nz = n.getZ(i);
    const along = gx * nx + gy * ny + gz * nz;
    p.setXYZ(i, (x + nx * h) * s, y + ny * h, z + nz * h);
    const mx = nx - gx + nx * along;
    const my = ny - gy + ny * along;
    const mz = nz - gz + nz * along;
    const l = Math.hypot(mx, my, mz) || 1;
    // Less of the sky reaches a hollow.
    const dark = clamp(1 + h * 17, 0.55, 1.12);
    c.setXYZ(i, c.getX(i) * dark, c.getY(i) * dark, c.getZ(i) * dark);
    n.setXYZ(i, (mx / l) * s, my / l, mz / l);
  }
}

/** Adds eyes, hair and horn to a sculpted body. */
class Dress {
  private pos: number[];
  private nor: number[];
  private col: number[];
  private si: number[];
  private sw: number[];
  private root: number[];
  private hair: number[];
  private idx: number[];
  private names: string[];
  private sculpted: number;
  constructor(
    private g: THREE.BufferGeometry,
    bones: BoneDef[],
    part: (x: number, y: number, z: number) => number,
  ) {
    this.names = bones.map((b) => b.name);
    const a = g.attributes;
    this.pos = Array.from(a.position.array);
    this.nor = Array.from(a.normal.array);
    this.col = Array.from(a.color.array);
    this.si = Array.from(a.skinIndex.array);
    this.sw = Array.from(a.skinWeight.array);
    this.sculpted = this.pos.length / 3;
    this.root = this.pos.slice();
    this.hair = [];
    for (let i = 0; i < this.pos.length; i += 3) this.hair.push(0, 0, part(this.pos[i], this.pos[i + 1], this.pos[i + 2]));
    this.idx = Array.from(g.index!.array);
  }
  private id(n: string) {
    const i = this.names.indexOf(n);
    if (i < 0) throw new Error(n);
    return i;
  }
  private skin(w: [string, number][]) {
    for (let i = 0; i < 4; i++) {
      this.si.push(w[i] ? this.id(w[i][0]) : 0);
      this.sw.push(w[i] ? w[i][1] : 0);
    }
  }
  private get count() {
    return this.pos.length / 3;
  }
  /** The nearest point of the skin, so that eyes stay in their sockets however the neck bends. */
  private like(x: number, y: number, z: number): number {
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < this.sculpted; i++) {
      const d = (this.pos[i * 3] - x) ** 2 + (this.pos[i * 3 + 1] - y) ** 2 + (this.pos[i * 3 + 2] - z) ** 2;
      if (d < least) {
        least = d;
        best = i;
      }
    }
    return best;
  }
  ball(at: V3, r: number, c: THREE.Color, squash: V3 = [1, 1, 1], both = true, rows = 8) {
    for (const s of both ? [1, -1] : [1]) {
      const b = new THREE.SphereGeometry(r, rows + 2, rows);
      const base = this.count;
      const p = b.attributes.position;
      const w = this.like(at[0] * s, at[1], at[2]);
      for (let i = 0; i < p.count; i++) {
        const x = at[0] * s + p.getX(i) * squash[0];
        const y = at[1] + p.getY(i) * squash[1];
        const z = at[2] + p.getZ(i) * squash[2];
        this.pos.push(x, y, z);
        this.root.push(x, y, z);
        this.nor.push(p.getX(i) / r, p.getY(i) / r, p.getZ(i) / r);
        this.col.push(c.r, c.g, c.b);
        this.hair.push(0, 0, PLAIN);
        for (let k = 0; k < 4; k++) {
          this.si.push(this.si[w * 4 + k]);
          this.sw.push(this.sw[w * 4 + k]);
        }
      }
      for (const k of b.index!.array) this.idx.push(base + k);
      b.dispose();
    }
    return this;
  }
  /** The lid over an eye: a cap that covers the top of it, and all of it when they blink. The second number of `hair` marks it. */
  lid(at: V3, r: number, squash: V3, c: THREE.Color, part: number) {
    const from = this.count;
    this.ball(at, r * 1.09, c, squash, true, 10);
    for (let i = from; i < this.count; i++) {
      this.root[i * 3] = Math.sign(this.pos[i * 3]) * at[0];
      this.root[i * 3 + 1] = at[1];
      this.root[i * 3 + 2] = at[2];
      this.hair[i * 3 + 1] = 2;
      this.hair[i * 3 + 2] = part;
    }
    return this;
  }
  /** A pair of ears like rolled leaves: the edges meet at the root, stand open in front and come together at the tip. The inside is darker. */
  ears(at: V3, up: V3, wide: number, part: number, N: number) {
    const M = N;
    const U = new THREE.Vector3(...up);
    const long = U.length();
    U.normalize();
    // They open forwards and a little outwards.
    const F = new THREE.Vector3(0.5, 0, 0.87);
    F.addScaledVector(U, -F.dot(U)).normalize();
    const W = new THREE.Vector3().crossVectors(U, F).normalize();
    const q = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (const s of [1, -1])
      for (const inside of [0, 1]) {
        const base = this.count;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const r = wide * Math.pow(Math.sin(Math.PI * Math.pow(0.16 + 0.84 * t, 0.8)), 0.75) * (1 - 0.25 * t) + 0.0012 - inside * 0.0022;
          // Nearly a whole roll at the root, a shallow trough by the tip.
          const round = 2.75 - 1.05 * smooth(0, 0.45, t);
          for (let k = 0; k <= M; k++) {
            const a = Math.PI + ((k / M) * 2 - 1) * round;
            n.copy(W).multiplyScalar(Math.sin(a)).addScaledVector(F, Math.cos(a));
            q.set(...at)
              .addScaledVector(U, t * long)
              .addScaledVector(F, 0.012 * Math.sin(Math.PI * t) - 0.004 + 0.018 * t * t)
              .addScaledVector(W, -0.012 * t * t)
              .addScaledVector(n, Math.max(0.0004, r));
            if (inside) n.negate();
            this.pos.push(q.x * s, q.y, q.z);
            this.root.push(q.x * s, q.y, q.z);
            this.nor.push(n.x * s, n.y, n.z);
            const edge = Math.abs((k / M) * 2 - 1);
            const v = inside ? 0.3 + 0.25 * edge * edge : 0.86 - 0.3 * smooth(0.75, 1, t) - 0.25 * smooth(0.8, 1, edge);
            this.col.push(v, v * 0.95, v * 0.9);
            this.hair.push(0, 0, part);
            this.skin([[s > 0 ? 'earL' : 'earR', 1]]);
          }
        }
        for (let i = 0; i < N; i++)
          for (let k = 0; k < M; k++) {
            const a = base + i * (M + 1) + k;
            const b = a + M + 1;
            if (s > 0 !== inside > 0) this.idx.push(a, a + 1, b, a + 1, b + 1, b);
            else this.idx.push(a, b, a + 1, a + 1, b, b + 1);
          }
      }
    return this;
  }
  /** Horn, antler: a round tapering tube through points. */
  horn(points: V3[], r0: number, r1: number, bone: string, c0: THREE.Color, c1: THREE.Color, rings = 0) {
    const n = points.length * 3;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const frames = curve.computeFrenetFrames(n);
    const p = new THREE.Vector3();
    const d = new THREE.Vector3();
    const c = new THREE.Color();
    for (const s of [1, -1]) {
      const base = this.count;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        curve.getPointAt(t, p);
        const r = (r0 + (r1 - r0) * t) * (rings ? 1 + 0.09 * Math.sin(t * rings) : 1);
        c.copy(c0).lerp(c1, t);
        if (rings) c.multiplyScalar(0.85 + 0.15 * Math.sin(t * rings));
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          d.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
          const x = (p.x + d.x * r) * s;
          this.pos.push(x, p.y + d.y * r, p.z + d.z * r);
          this.root.push(x, p.y + d.y * r, p.z + d.z * r);
          this.nor.push(d.x * s, d.y, d.z);
          this.col.push(c.r, c.g, c.b);
          this.hair.push(0, 0, PLAIN);
          this.skin([[bone, 1]]);
        }
      }
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 6; k++) {
          const a = base + i * 6 + k;
          const b = base + i * 6 + ((k + 1) % 6);
          if (s > 0) this.idx.push(a, b, a + 6, b, b + 6, a + 6);
          else this.idx.push(a, a + 6, b, b, a + 6, b + 6);
        }
    }
    return this;
  }
  /**
   * One lock of hair from `at`, falling along `fall` and curving away from `out`.
   * `hang` is how far it keeps hanging down whatever the bone it grows on does.
   */
  lock(
    at: V3,
    fall: V3,
    out: V3,
    width: number,
    skin: (t: number) => [string, number][],
    hang: number,
    part: number,
    shade: number,
    c = WHITE,
    bow = 0.2,
  ) {
    const rows = 4;
    const F = new THREE.Vector3(...fall);
    const O = new THREE.Vector3(...out).normalize();
    const len = F.length();
    const A = new THREE.Vector3().crossVectors(F, O).normalize();
    const p = new THREE.Vector3();
    const base = this.count;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      // Full in the middle, a point at the end.
      const w = width * (0.75 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (t > 0.7 ? 1 - ((t - 0.7) / 0.3) * 0.92 : 1);
      for (let k = -1; k <= 1; k++) {
        p.set(...at)
          .addScaledVector(F, t)
          .addScaledVector(O, len * bow * Math.sin(Math.PI * t * 0.8) + (k === 0 ? width * 0.35 * (1 - t) : 0))
          .addScaledVector(A, (k * w) / 2);
        this.pos.push(p.x, p.y, p.z);
        this.root.push(...at);
        const n = O.clone()
          .addScaledVector(A, k * 0.7)
          .add(new THREE.Vector3(0, 0.35, 0))
          .normalize();
        this.nor.push(n.x, n.y, n.z);
        const s = shade * (k === 0 ? 1.12 : 0.8) * (0.72 + 0.4 * t);
        this.col.push(Math.min(1, c.r * s), Math.min(1, c.g * s), Math.min(1, c.b * s));
        // The last number also says how far across the lock this is, for the strands.
        this.hair.push(Math.max(0.001, t), hang, part + k * 0.4);
        this.skin(skin(t));
      }
    }
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < 2; k++) {
        const a = base + i * 3 + k;
        this.idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
    return this;
  }
  done(): THREE.BufferGeometry {
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    o.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    o.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    o.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    o.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    o.setAttribute('aRoot', new THREE.Float32BufferAttribute(this.root, 3));
    o.setAttribute('aHair', new THREE.Float32BufferAttribute(this.hair, 3));
    o.setIndex(this.idx);
    this.g.dispose();
    return o;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const ASS_PALE = new THREE.Color(0.72, 0.66, 0.57);
const ASS_DARK = new THREE.Color(0.075, 0.055, 0.045);
const EYE = new THREE.Color(0.012, 0.009, 0.008);
const LASH = new THREE.Color(0.03, 0.022, 0.02);
/** Even, repeatable scatter. */
const scatter = (i: number, k: number) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** What shows under the coat of a pony: shoulder blade, breast, jugular groove, flank, quarters, and the bones of its face. */
const PONY: Sinew[] = [
  [[0.17, 1.1, 0.2], [0.19, 0.9, 0.39], 0.036, 0.011],
  [[0.19, 0.93, 0.25], [0.18, 0.82, 0.35], 0.055, 0.013],
  [[0.235, 1.08, 0.14], [0.22, 0.8, 0.21], 0.034, -0.013],
  [[0.07, 0.92, 0.56], [0.1, 0.78, 0.48], 0.05, 0.014],
  [[0, 0.98, 0.6], [0, 0.72, 0.5], 0.026, -0.015],
  [[0.09, 1.35, 0.79], [0.12, 0.98, 0.56], 0.032, -0.014],
  [[0.13, 1.24, 0.34], [0.12, 1.44, 0.62], 0.055, 0.009],
  [[0.235, 1.02, -0.17], [0.23, 0.84, -0.12], 0.045, -0.016],
  [[0.19, 1.11, -0.2], [0.18, 1.1, -0.23], 0.042, 0.013],
  [[0.17, 1.08, -0.34], [0.22, 0.96, -0.4], 0.062, 0.011],
  [[0.2, 1.0, -0.49], [0.21, 0.76, -0.43], 0.024, -0.014],
  [[0.22, 0.74, -0.24], [0.21, 0.7, -0.25], 0.045, 0.014],
  [[0.2, 0.66, -0.32], [0.18, 0.56, -0.42], 0.036, 0.009],
  [[0.17, 0.6, -0.49], [0.16, 0.51, -0.525], 0.022, -0.013],
  [[0.2, 0.62, 0.4], [0.19, 0.54, 0.4], 0.034, 0.008],
  [[0.18, 0.37, 0.385], [0.18, 0.2, 0.38], 0.013, -0.007],
  [[0.18, 0.39, -0.56], [0.18, 0.2, -0.565], 0.013, -0.007],
  [[0.085, 1.45, 0.92], [0.062, 1.355, 1.01], 0.018, 0.008],
  [[0.08, 1.41, 0.98], [0.066, 1.33, 1.05], 0.02, -0.007],
  [[0.045, 1.275, 1.135], [0.043, 1.268, 1.14], 0.013, -0.01],
  [[0.085, 1.55, 0.905], [0.08, 1.56, 0.9], 0.02, -0.008],
  [[0.09, 1.42, 0.87], [0.085, 1.4, 0.9], 0.042, 0.008],
  [[0.1, 1.44, 0.81], [0.08, 1.33, 0.88], 0.018, -0.009],
];
/** Its face, which has finer clay: the crest of the cheek, the brow, the hollows before and over the eye, and the nostrils. */
const FACE: Sinew[] = [
  [[0.084, 1.452, 0.93], [0.06, 1.37, 1.01], 0.013, 0.007],
  [[0.076, 1.405, 0.985], [0.06, 1.33, 1.045], 0.02, -0.006],
  [[0.09, 1.54, 0.935], [0.094, 1.537, 0.975], 0.013, 0.008],
  [[0.08, 1.565, 0.9], [0.076, 1.57, 0.895], 0.018, -0.008],
  [[0.084, 1.488, 1.0], [0.08, 1.478, 1.004], 0.011, -0.006],
  [[0.1, 1.44, 0.81], [0.08, 1.33, 0.88], 0.018, -0.009],
  [[0.03, 1.44, 1.03], [0.026, 1.35, 1.1], 0.014, 0.003],
  [[0.056, 1.268, 1.14], [0.05, 1.28, 1.146], 0.0085, -0.011],
  [[0.063, 1.258, 1.128], [0.062, 1.285, 1.13], 0.008, 0.005],
  [[0.03, 1.24, 1.15], [0, 1.24, 1.156], 0.01, 0.003],
];
const DEER: Sinew[] = [
  [[0.13, 1.12, 0.22], [0.15, 0.92, 0.35], 0.03, 0.009],
  [[0.15, 0.95, 0.24], [0.14, 0.84, 0.31], 0.042, 0.011],
  [[0.19, 1.08, 0.14], [0.17, 0.84, 0.19], 0.028, -0.011],
  [[0, 1.0, 0.52], [0, 0.78, 0.44], 0.022, -0.011],
  [[0.05, 0.93, 0.49], [0.075, 0.82, 0.43], 0.036, 0.01],
  [[0.07, 1.4, 0.66], [0.09, 1.06, 0.48], 0.026, -0.009],
  [[0.17, 1.05, -0.18], [0.165, 0.9, -0.13], 0.042, -0.016],
  [[0.13, 1.14, -0.24], [0.13, 1.13, -0.27], 0.034, 0.012],
  [[0.14, 1.09, -0.36], [0.17, 0.98, -0.4], 0.05, 0.01],
  [[0.15, 1.02, -0.5], [0.16, 0.8, -0.42], 0.022, -0.012],
  [[0.17, 0.79, -0.23], [0.16, 0.75, -0.24], 0.036, 0.011],
  [[0.13, 0.67, -0.47], [0.12, 0.57, -0.525], 0.018, -0.01],
  [[0.14, 0.62, 0.36], [0.135, 0.55, 0.365], 0.026, 0.006],
  [[0.055, 1.54, 0.82], [0.042, 1.49, 0.88], 0.013, 0.005],
  [[0.03, 1.455, 0.985], [0.029, 1.452, 0.99], 0.009, -0.006],
  [[0.06, 1.565, 0.72], [0.05, 1.5, 0.78], 0.014, -0.006],
];
const FOX: Sinew[] = [
  [[0.075, 0.36, 0.09], [0.075, 0.27, 0.15], 0.018, 0.005],
  [[0.08, 0.35, 0.045], [0.075, 0.26, 0.07], 0.016, -0.006],
  [[0.075, 0.33, -0.08], [0.07, 0.28, -0.06], 0.02, -0.008],
  [[0.065, 0.31, -0.17], [0.07, 0.25, -0.13], 0.024, 0.005],
  [[0.035, 0.445, 0.36], [0.028, 0.43, 0.38], 0.008, -0.003],
];

/** A sturdy hill pony, 1.32 m at the withers, with more mane than it knows what to do with. */
export function pony(cell: number, hair: number, ass = false): Animal {
  // On the lowest setting it must cost no more than it is worth: coarse clay all over and broad locks.
  const plain = cell > 0.034;
  const f: Frame = {
    body: [0, 0.95, 0],
    fore: [0, 1.0, 0.2],
    rump: [0, 1.02, -0.24],
    neck: [0, 1.0, 0.36],
    nape: [0, 1.28, 0.64],
    head: [0, 1.53, 0.82],
    jaw: [0, 1.45, 0.87],
    ear: [0.055, 1.62, 0.83],
    tail: [
      [0, 1.11, -0.62],
      [0, 0.92, -0.73],
      [0, 0.68, -0.78],
    ],
    shoulder: [0.145, 0.86, 0.4],
    knee: [0.15, 0.42, 0.415],
    ffet: [0.15, 0.135, 0.4],
    fhoof: [0.15, 0, 0.455],
    hip: [0.14, 0.98, -0.42],
    stifle: [0.165, 0.7, -0.27],
    hock: [0.15, 0.455, -0.545],
    hfet: [0.15, 0.135, -0.55],
    hhoof: [0.15, 0, -0.505],
  };
  const bones = skeleton(f);
  const c = new Clay(bones);
  c.add('body', [0, 0.95, 0.2], [0, 0.95, -0.2], 0.262, 0.268, 0.1, {
    soft: 0.14,
  });
  c.add('body', [0, 0.84, 0.08], [0, 0.85, -0.12], 0.25, 0.25, 0.1, {
    soft: 0.12,
  });
  c.add('fore', [0, 0.95, 0.28], [0, 0.94, 0.39], 0.265, 0.215, 0.1, {
    soft: 0.1,
  });
  c.add('fore', [0, 1.13, 0.3], [0, 1.13, 0.08], 0.12, 0.085, 0.2, {
    soft: 0.12,
  });
  c.add('rump', [0, 0.99, -0.26], [0, 0.96, -0.36], 0.25, 0.19, 0.12, {
    soft: 0.12,
  });
  c.pair('rump', [0.1, 0.96, -0.33], [0.1, 0.9, -0.46], 0.165, 0.138, 0.05, {
    soft: 0.08,
  });
  // The croup, high in the middle and sloping to the dock, and the points of the hips.
  c.add('rump', [0, 1.15, -0.2], [0, 1.1, -0.52], 0.07, 0.052, 0.09, {
    soft: 0.1,
  });
  c.pair('rump', [0.16, 1.1, -0.17], [0.13, 1.08, -0.24], 0.055, 0.06, 0.07, {
    soft: 0.08,
  });
  c.pair('rump', [0.1, 0.85, -0.22], [0.12, 0.8, -0.27], 0.155, 0.135, 0.1, {
    soft: 0.1,
  });
  // Haunch, the long muscle down the back of the thigh, and the shoulder blade, each with its edge showing.
  c.pair('rump', [0.1, 1.05, -0.3], [0.118, 0.97, -0.48], 0.118, 0.104, 0.028, {
    soft: 0.08,
  });
  c.pair('rump', [0.092, 0.98, -0.57], [0.112, 0.76, -0.54], 0.088, 0.066, 0.03, { soft: 0.08 });
  c.pair('fore', [0.1, 1.05, 0.27], [0.125, 0.86, 0.4], 0.14, 0.12, 0.1, {
    soft: 0.08,
  });
  c.pair('fore', [0.125, 1.08, 0.2], [0.17, 0.87, 0.36], 0.075, 0.085, 0.03, {
    soft: 0.08,
  });
  const thin = [{ n: [1, 0, 0] as V3, s: 0.76 }];
  c.add('neck', [0, 1.02, 0.34], [0, 1.28, 0.6], 0.25, 0.195, 0.14, {
    squash: thin,
    soft: 0.1,
  });
  c.add('nape', [0, 1.28, 0.6], [0, 1.49, 0.8], 0.195, 0.125, 0.09, {
    squash: thin,
    soft: 0.07,
  });
  c.add('head', [0, 1.535, 0.85], [0, 1.48, 0.93], 0.105, ass ? 0.102 : 0.095, 0.05);
  if (ass) {
    c.add('head', [0, 1.48, 0.94], [0, 1.29, 1.08], 0.094, 0.066, 0.05);
    c.add('head', [0, 1.275, 1.09], [0, 1.25, 1.1], 0.07, 0.068, 0.03);
    c.pair('head', [0.032, 1.265, 1.12], [0.034, 1.26, 1.128], 0.043, 0.038, 0.025);
    c.add('jaw', [0, 1.38, 0.93], [0, 1.21, 1.06], 0.064, 0.046, 0.02);
  } else {
    // A straight face that narrows to a soft square muzzle: two nostrils, a lip that hangs over, and a chin under it.
    c.add('head', [0, 1.485, 0.94], [0, 1.31, 1.075], 0.09, 0.058, 0.05);
    c.add('head', [0, 1.29, 1.09], [0, 1.262, 1.105], 0.056, 0.05, 0.03);
    c.pair('head', [0.03, 1.283, 1.112], [0.032, 1.262, 1.126], 0.036, 0.033, 0.02);
    c.pair('head', [0.014, 1.232, 1.118], [0.018, 1.222, 1.11], 0.03, 0.026, 0.02);
    c.add('jaw', [0, 1.38, 0.93], [0, 1.235, 1.045], 0.066, 0.036, 0.02);
    c.add('jaw', [0, 1.208, 1.078], [0, 1.202, 1.07], 0.03, 0.028, 0.02);
    c.pair('head', [0.04, 1.42, 0.885], [0.044, 1.395, 0.895], 0.082, 0.074, 0.025);
  }
  c.pair('head', [0.048, 1.43, 0.9], [0.036, 1.39, 0.94], 0.083, 0.066, 0.04);
  c.pair('head', [0.072, 1.512, 0.93], [0.066, 1.49, 0.95], 0.036, 0.03, 0.03);
  if (ass) {
    // Ears as long as its face, and a deeper, blunter head.
    c.pair('earL', [0.055, 1.6, 0.83], [0.092, 1.78, 0.815], 0.034, 0.05, 0.02, { squash: [{ n: [0.3, 0, 0.95], s: 0.55 }] });
    c.pair('earL', [0.092, 1.78, 0.815], [0.112, 1.95, 0.83], 0.05, 0.014, 0.03, { squash: [{ n: [0.3, 0, 0.95], s: 0.55 }] });
    c.add('head', [0, 1.5, 0.92], [0, 1.3, 1.07], 0.108, 0.082, 0.04);
  } else c.pair('earL', [0.052, 1.59, 0.83], [0.056, 1.622, 0.832], 0.03, 0.022, 0.02);
  c.add('tail0', [0, 1.1, -0.6], [0, 1.02, -0.67], 0.055, 0.04, 0.09);
  legs(
    c,
    f,
    {
      upper: [0.115, 0.064],
      knee: 0.06,
      cannon: 0.041,
      fetlock: 0.047,
      hoof: [0.054, 0.068],
      thigh: [0.19, 0.15],
      gaskin: [0.14, 0.068],
      hock: 0.066,
      shank: 0.047,
    },
    0.06,
  );
  const s = c.build(
    [
      [-0.42, -0.05, -0.8],
      [0.42, ass ? 2.02 : 1.78, 1.21],
    ],
    cell,
    (x, y, z, n, b, o) => {
      // Shades of the pony's own colour: darker along the back and down the legs, soft and pale at the nose.
      let v = 0.8 + 0.16 * n.y + 0.05 * Math.sin(z * 9 + y * 7) - 0.18 * smooth(0.62, 0.25, y);
      const groove = (d: number, w: number) => Math.exp(-(d * d) / (w * w));
      const ax = Math.abs(x);
      if (z < -0.3 && y > 0.6) {
        // Between the quarters, and the line down each side of the thigh.
        v -= 0.42 * groove(ax, 0.022) * smooth(-0.5, -0.6, z) * smooth(1.1, 1.0, y);
        v -= 0.3 * groove(z + 0.475 - 0.1 * (y - 0.85), 0.022) * smooth(0.09, 0.15, ax) * smooth(0.62, 0.72, y) * smooth(1.04, 0.95, y);
      }
      v -= 0.2 * groove(z - 0.2 - 0.55 * (1.05 - y), 0.022) * smooth(0.08, 0.16, ax) * smooth(0.75, 0.85, y) * smooth(1.15, 1.05, y);
      if (b === 'head' || b === 'jaw') v -= 0.35 * smooth(1.37, 1.25, y);
      if (b.startsWith('ear')) v *= n.z > 0.3 ? 0.55 : 0.95;
      o.setRGB(v, v * 0.97, v * 0.93);
      if (ass) {
        // Soft grey-brown with a pale nose, belly and spectacles, and the cross on its back.
        o.setRGB(0.36, 0.3, 0.25).multiplyScalar(v * 1.15);
        const pale = Math.max(
          b === 'head' || b === 'jaw' ? smooth(1.4, 1.31, y) : 0,
          smooth(-0.35, -0.75, n.y) * smooth(0.55, 0.75, y),
          Math.exp(-(((y - 1.502) / 0.05) ** 2) - ((z - 0.957) / 0.055) ** 2) * smooth(0.05, 0.075, ax),
          0.6 * smooth(0.1, 0.03, ax) * smooth(0.8, 0.6, y) * smooth(0.3, 0.5, y),
        );
        o.lerp(ASS_PALE, clamp(pale) * 0.9);
        const spine = (b === 'body' || b === 'rump' || b === 'fore') && y > 0.95 ? smooth(0.036, 0.02, ax) : 0;
        const yoke = y > 0.86 && z < 0.5 && b !== 'neck' ? smooth(0.036, 0.02, Math.abs(z - 0.17 - 0.12 * (1.15 - y))) : 0;
        o.lerp(ASS_DARK, 0.8 * Math.max(spine, yoke, b.startsWith('ear') ? smooth(1.86, 1.93, y) : 0));
        if (b.startsWith('ear') && n.z > 0.3) o.lerp(ASS_DARK, 0.45);
      }
      if (y < 0.075) o.setRGB(0.09, 0.075, 0.065);
      if (Math.abs(Math.abs(x) - 0.042) < 0.013 && Math.abs(y - 1.275) < 0.017 && z > 1.12) o.setRGB(0.1, 0.07, 0.07);
    },
    [],
    undefined,
    ass || plain
      ? undefined
      : {
          from: [-0.13, 1.17, 0.84],
          to: [0.13, 1.6, 1.21],
          cell: cell * (cell < 0.025 ? 0.5 : 0.6),
        },
  );
  sinews(s.geometry, ass ? PONY : [...PONY.slice(0, -6), ...FACE]);
  const d = new Dress(s.geometry, bones, (_x, y) => (y < 0.075 || ass ? PLAIN : COAT));
  const eye: V3 = [ass ? 0.097 : 0.088, 1.502, 0.957];
  d.ball(eye, ass ? 0.029 : 0.031, EYE, [0.8, 1, 1], true, ass ? 12 : 16);
  d.lid(eye, ass ? 0.029 : 0.031, [0.8, 1, 1], ass ? new THREE.Color(0.2, 0.16, 0.13) : new THREE.Color(0.042, 0.034, 0.032), PLAIN);
  if (!ass) {
    d.ears([0.054, 1.6, 0.832], [0.03, 0.142, 0.012], 0.034, COAT, plain ? 4 : 10);
    for (const e of plain ? [] : [1, -1])
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 1.7;
        d.lock(
          [(eye[0] + 0.021 * Math.cos(a)) * e, eye[1] + 0.017, eye[2] + 0.027 * Math.sin(a)],
          [0.014 * e, -0.004 - 0.004 * scatter(i, 1), 0.012 * Math.sin(a) + 0.003],
          [0.2 * e, 1, 0],
          0.0055,
          () => [['head', 1]],
          0,
          PLAIN,
          1,
          LASH,
        );
      }
  }
  // Mane: rooted along the crest, falling mostly to the right, forward over the brow.
  const crest = (u: number): V3 =>
    u < 0.5 ? mix3([0, 1.24, 0.22], [0, 1.45, 0.53], u * 2) : mix3([0, 1.45, 0.53], [0, 1.645, 0.8], u * 2 - 1);
  const on = (u: number) => (): [string, number][] => {
    const nape = smooth(0.35, 0.65, u);
    const head = smooth(0.92, 1, u) * 0.7;
    const fore = smooth(0.14, 0, u);
    return [
      ['nape', nape * (1 - head)],
      ['neck', (1 - nape) * (1 - fore)],
      ['fore', (1 - nape) * fore],
      ['head', nape * head],
    ];
  };
  const n = Math.round((ass ? 90 : 165) * hair);
  const mane = ass ? new THREE.Color(0.1, 0.075, 0.06) : WHITE;
  for (let i = 0; i < n; i++) {
    const u = (i + scatter(i, 1) * 0.8) / n;
    const side = i % 3 === 2 ? 1 : -1;
    const r = crest(u);
    if (ass) {
      // A brush, not a mane: it stands straight up.
      d.lock(
        [(scatter(i, 3) - 0.5) * 0.045, r[1] + 0.004, r[2]],
        [(scatter(i, 4) - 0.5) * 0.07, 0.085 + 0.035 * scatter(i, 2), 0.03 - 0.05 * u],
        [side, 0.2, 0],
        0.05 / Math.sqrt(hair),
        on(u),
        0,
        MANE,
        0.8 + 0.4 * scatter(i, 7),
        mane,
        0.05,
      );
      continue;
    }
    // Broad and dark underneath, close to the neck, so that no skin shows between what lies over it.
    const l = (0.24 + 0.13 * Math.sin(Math.PI * clamp(u * 1.05))) * (0.85 + 0.3 * scatter(i, 2)) * (side > 0 ? 0.6 : 1);
    d.lock(
      [-side * 0.02 * scatter(i, 3), r[1] + 0.008, r[2]],
      [side * (0.125 + 0.03 * scatter(i, 4)), -l, 0.04 * (scatter(i, 5) - 0.6)],
      [side, 0.45, 0],
      ((plain ? 0.09 : 0.055) + 0.025 * scatter(i, 6)) / Math.sqrt(hair),
      on(u),
      0.8,
      MANE,
      0.52 + 0.16 * scatter(i, 7),
    );
  }
  const strands = ass ? 0 : Math.round((plain ? 40 : 340) * hair);
  for (let i = 0; i < strands; i++) {
    const u = (i + scatter(i, 11)) / strands;
    const side = i % 7 === 3 ? 1 : -1;
    const r = crest(u);
    const l = (0.24 + 0.2 * Math.sin(Math.PI * clamp(u * 1.05)) + 0.2 * scatter(i, 12) ** 2) * (side > 0 ? 0.62 : 1);
    d.lock(
      [(scatter(i, 13) - 0.5) * 0.045, r[1] + 0.014, r[2]],
      [side * (0.135 + 0.05 * scatter(i, 14)), -l, 0.09 * (scatter(i, 15) - 0.55)],
      [side, 0.5, 0.3 * (scatter(i, 18) - 0.5)],
      (0.011 + 0.02 * scatter(i, 16) ** 2) / Math.sqrt(hair),
      on(u),
      0.8,
      MANE,
      0.7 + 0.42 * scatter(i, 17),
      WHITE,
      0.17 + 0.1 * scatter(i, 19),
    );
  }
  const fore = ass ? 0 : Math.round((plain ? 34 : 70) * hair);
  for (let i = 0; i < fore; i++) {
    const a = (scatter(i, 21) + scatter(i, 22) - 1) * 0.95;
    const down = 0.13 + 0.17 * scatter(i, 2) ** 1.4;
    d.lock(
      [a * 0.034, 1.632 + 0.006 * scatter(i, 24), 0.835 + 0.022 * scatter(i, 23)],
      [a * 0.075 + 0.012, -down, 0.112 + 0.55 * down + 0.02 * scatter(i, 25)],
      [a * 0.5, 0.5, 1],
      (0.012 + 0.022 * scatter(i, 26)) / Math.sqrt(hair),
      () => [['head', 1]],
      0.05,
      MANE,
      0.66 + 0.42 * scatter(i, 7),
      WHITE,
      0.2,
    );
  }
  const m = Math.round((ass ? 15 : plain ? 34 : 95) * hair);
  for (let i = 0; i < m; i++) {
    const a = scatter(i, 1) * 6.283;
    const r = Math.sqrt(scatter(i, 2));
    const l = (0.6 + 0.24 * scatter(i, 3)) * (ass ? 0.72 : 1);
    d.lock(
      [Math.sin(a) * 0.05 * r, 1.09 - 0.1 * scatter(i, 4), -0.63 - 0.045 * scatter(i, 5)],
      [Math.sin(a) * (ass ? 0.06 : 0.17) * r, -l, -0.07 + Math.cos(a) * 0.09 * r],
      [Math.sin(a) + 0.01, 0.25, Math.cos(a) * 0.7 - 0.6],
      (ass || plain ? 0.075 + 0.03 * scatter(i, 6) : 0.022 + 0.045 * scatter(i, 6) ** 2) / Math.sqrt(hair),
      (t) =>
        t < 0.35
          ? [
              ['tail0', 1 - t / 0.35],
              ['tail1', t / 0.35],
            ]
          : [
              ['tail1', 1 - (t - 0.35) / 0.65],
              ['tail2', (t - 0.35) / 0.65],
            ],
      0,
      MANE,
      0.68 + 0.34 * scatter(i, 7),
      mane,
      0.1,
    );
  }
  // Feathers over the hooves.
  const w = ass ? 0 : Math.round(12 * hair);
  for (const [b, p] of [
    ['ffet', f.ffet],
    ['hfet', f.hfet],
  ] as const)
    for (const k of [1, -1])
      for (let i = 0; i < w; i++) {
        const a = Math.PI + ((i + 0.5) / w - 0.5) * 4.2;
        const sx = Math.sin(a);
        const cz = Math.cos(a);
        d.lock(
          [p[0] * k + sx * 0.036, p[1] + 0.03 + 0.05 * scatter(i, 8), p[2] + cz * 0.036],
          [sx * 0.03, -0.11 - 0.05 * scatter(i, 2), cz * 0.032 + 0.012],
          [sx, 0.2, cz],
          0.04 / Math.sqrt(hair),
          () => [[b + (k > 0 ? 'L' : 'R'), 1]],
          0.3,
          MANE,
          0.7 + 0.3 * scatter(i, 7),
        );
      }
  const geometry = d.done();
  // Its eyes, nose and lips are drawn by the hide itself: see crowd.ts.
  geometry.userData.pony = !ass;
  return {
    geometry,
    build: {
      bones,
      scale: 1,
      gaits: [2.2, 6.2, 10.5],
      bounce: 1,
      flex: 0.16,
      graze: grazing(f, [0, 1.19, 1.12], 0.3),
      run: [0.3, 0.12, -0.42],
      tail: 1,
      back: 0.27,
    },
  };
}

/** A red deer: `stag` with a ruff and twelve points, or a hind. */
export function deer(cell: number, stag: boolean): Animal {
  const g = stag ? 1 : 0.88;
  const f: Frame = {
    body: [0, 0.98, 0],
    fore: [0, 1.02, 0.18],
    rump: [0, 1.04, -0.24],
    neck: [0, 0.99, 0.34],
    nape: [0, 1.36, 0.56],
    head: [0, 1.6, 0.68],
    jaw: [0, 1.55, 0.72],
    ear: [0.06, 1.66, 0.66],
    tail: [
      [0, 1.1, -0.6],
      [0, 1.05, -0.65],
      [0, 0.98, -0.68],
    ],
    shoulder: [0.11, 0.86, 0.36],
    knee: [0.11, 0.45, 0.375],
    ffet: [0.11, 0.13, 0.36],
    fhoof: [0.11, 0, 0.405],
    hip: [0.11, 1.0, -0.4],
    stifle: [0.125, 0.76, -0.25],
    hock: [0.11, 0.53, -0.55],
    hfet: [0.11, 0.13, -0.53],
    hhoof: [0.11, 0, -0.485],
  };
  const bones = skeleton(f);
  const c = new Clay(bones);
  c.add('body', [0, 0.98, 0.2], [0, 1.0, -0.2], 0.205 + 0.015 * g, 0.19, 0.1, {
    soft: 0.12,
  });
  c.add('body', [0, 0.92, 0.12], [0, 0.95, -0.1], 0.19, 0.17, 0.1, {
    soft: 0.12,
  });
  c.add('fore', [0, 1.02, 0.28], [0, 1.0, 0.36], 0.205 * (0.85 + 0.15 * g), 0.155, 0.1, { soft: 0.1 });
  c.add('fore', [0, 1.17, 0.25], [0, 1.16, 0.12], 0.075, 0.06, 0.12, {
    soft: 0.1,
  });
  c.add('rump', [0, 1.04, -0.31], [0, 1.0, -0.45], 0.178, 0.135, 0.1, {
    soft: 0.1,
  });
  c.pair('rump', [0.06, 1.05, -0.38], [0.08, 0.95, -0.48], 0.13, 0.115, 0.08, {
    soft: 0.08,
  });
  c.pair('fore', [0.075, 1.08, 0.27], [0.1, 0.89, 0.36], 0.105, 0.085, 0.08, {
    soft: 0.08,
  });
  const thin = [{ n: [1, 0, 0] as V3, s: 0.78 }];
  c.add('neck', [0, 1.08, 0.36], [0, 1.35, 0.55], 0.175 * g, 0.13 * g, 0.12, {
    squash: thin,
    soft: 0.1,
  });
  c.add('nape', [0, 1.35, 0.55], [0, 1.57, 0.66], 0.13 * g, 0.088 * (0.6 + 0.4 * g), 0.08, { squash: thin, soft: 0.06 });
  c.add('head', [0, 1.615, 0.7], [0, 1.585, 0.76], 0.078, 0.07, 0.04);
  c.add('head', [0, 1.58, 0.77], [0, 1.455, 0.95], 0.063, 0.038, 0.04);
  c.add('head', [0, 1.45, 0.955], [0, 1.442, 0.965], 0.041, 0.038, 0.02);
  c.pair('head', [0.03, 1.565, 0.74], [0.025, 1.54, 0.78], 0.052, 0.042, 0.03);
  c.add('jaw', [0, 1.52, 0.78], [0, 1.42, 0.93], 0.038, 0.026, 0.015);
  c.pair('earL', [0.06, 1.655, 0.655], [0.18, 1.745, 0.63], 0.044, 0.02, 0.02, {
    squash: [{ n: [0.1, 0.1, 0.98], s: 0.55 }],
  });
  c.add('tail0', [0, 1.1, -0.57], [0, 1.03, -0.64], 0.045, 0.036, 0.03);
  c.add('tail1', [0, 1.03, -0.64], [0, 0.97, -0.67], 0.036, 0.024, 0.02);
  legs(
    c,
    f,
    {
      upper: [0.078, 0.041],
      knee: 0.041,
      cannon: 0.026,
      fetlock: 0.032,
      hoof: [0.034, 0.04],
      thigh: [0.135, 0.095],
      gaskin: [0.088, 0.04],
      hock: 0.044,
      shank: 0.029,
    },
    0.05,
  );
  const top = new THREE.Color(stag ? 0x5c3a26 : 0x74503a);
  const side = new THREE.Color(stag ? 0x7b5238 : 0x936a4c);
  const under = new THREE.Color(0xb9a083);
  const leg = new THREE.Color(0x5d3c28);
  const cream = new THREE.Color(0xe8d3a8);
  const s = c.build(
    [
      [-0.27, -0.05, -0.74],
      [0.27, 1.82, 1.03],
    ],
    cell,
    (x, y, z, n, b, o) => {
      o.copy(side).lerp(top, smooth(0.1, 0.8, n.y));
      o.lerp(under, smooth(0.1, -0.7, n.y) * (y > 0.7 && y < 1 ? 0.85 : 0.2));
      o.lerp(leg, smooth(0.75, 0.4, y) * 0.7);
      // The pale rump that a herd follows when it runs.
      o.lerp(cream, smooth(0.17, 0.11, Math.hypot(x * 0.95, (y - 1.02) * 0.8)) * smooth(-0.5, -0.56, z) * smooth(0.82, 0.88, y));
      if (b === 'head' || b === 'jaw') {
        o.copy(side).lerp(top, 0.3 + 0.4 * n.y);
        if (Math.hypot(Math.abs(x) - 0.06, y - 1.585, z - 0.78) < 0.035) o.lerp(cream, 0.5);
        if (z > 0.9 && n.y < 0) o.lerp(cream, 0.7);
        if (z > 0.965) o.setRGB(0.025, 0.02, 0.02);
      }
      if (b.startsWith('ear') && n.z > 0.2) o.lerp(cream, 0.55);
      if (y < 0.055) o.setRGB(0.05, 0.04, 0.035);
      o.multiplyScalar(0.93 + 0.07 * Math.sin(z * 13 + y * 11));
    },
    [],
  );
  sinews(s.geometry, DEER);
  const d = new Dress(s.geometry, bones, () => PLAIN);
  d.ball([0.057, 1.6, 0.775], 0.0185, EYE, [0.75, 1, 1], true, 12);
  d.lid([0.057, 1.6, 0.775], 0.0185, [0.75, 1, 1], new THREE.Color(0x5a3420), PLAIN);
  if (stag) {
    const dark = new THREE.Color(0x4a3220);
    const tip = new THREE.Color(0xe9d9b4);
    const beam: V3[] = [
      [0.04, 1.67, 0.68],
      [0.14, 1.84, 0.62],
      [0.3, 2.02, 0.56],
      [0.37, 2.24, 0.58],
      [0.32, 2.42, 0.66],
    ];
    d.horn(beam, 0.026, 0.009, 'head', dark, tip);
    const tine = (a: V3, m: V3, b: V3) => d.horn([a, m, b], 0.017, 0.004, 'head', dark, tip);
    tine([0.06, 1.7, 0.68], [0.1, 1.72, 0.82], [0.13, 1.84, 0.93]);
    tine([0.12, 1.8, 0.635], [0.18, 1.85, 0.76], [0.2, 1.97, 0.85]);
    tine([0.28, 1.99, 0.565], [0.31, 2.04, 0.68], [0.32, 2.15, 0.76]);
    tine([0.37, 2.22, 0.575], [0.44, 2.32, 0.55], [0.45, 2.43, 0.56]);
    tine([0.36, 2.28, 0.6], [0.36, 2.38, 0.5], [0.34, 2.49, 0.48]);
    const ruff = new THREE.Color(0x5e3620);
    for (let i = 0; i < 90; i++) {
      const u = scatter(i, 1);
      const a = (scatter(i, 2) - 0.5) * 4.2;
      const r = 0.15 - 0.06 * u;
      const y = 1.05 + 0.42 * u;
      const z = 0.4 + 0.24 * u;
      const sx = Math.sin(a);
      const cz = Math.cos(a);
      d.lock(
        [sx * r * 0.72, y - 0.35 * cz * r, z + cz * r * 0.9],
        [sx * 0.03, -0.14 - 0.08 * scatter(i, 3), 0.02 * cz],
        [sx, 0.1, cz],
        0.06,
        () => [
          ['nape', smooth(0.3, 0.75, u)],
          ['neck', 1 - smooth(0.3, 0.75, u)],
        ],
        0.6,
        PLAIN,
        0.7 + 0.5 * scatter(i, 5),
        ruff,
        0.1,
      );
    }
  }
  return {
    geometry: d.done(),
    build: {
      bones,
      scale: 1,
      gaits: [1.9, 4.6, 8.5],
      bounce: 1.35,
      flex: 0.24,
      graze: grazing(f, [0, 1.41, 0.96], 0.5),
      run: [0.18, 0, -0.18],
      tail: 0.6,
      back: 0.24,
    },
  };
}

/** A shaggy wild goat with long swept horns. */
export function goat(cell: number): Animal {
  const f: Frame = {
    body: [0, 0.58, 0],
    fore: [0, 0.61, 0.13],
    rump: [0, 0.62, -0.17],
    neck: [0, 0.59, 0.24],
    nape: [0, 0.81, 0.38],
    head: [0, 0.94, 0.45],
    jaw: [0, 0.9, 0.48],
    ear: [0.05, 0.97, 0.44],
    tail: [
      [0, 0.72, -0.4],
      [0, 0.76, -0.44],
      [0, 0.8, -0.47],
    ],
    shoulder: [0.085, 0.51, 0.24],
    knee: [0.09, 0.27, 0.25],
    ffet: [0.09, 0.085, 0.24],
    fhoof: [0.09, 0, 0.27],
    hip: [0.085, 0.58, -0.27],
    stifle: [0.1, 0.44, -0.17],
    hock: [0.09, 0.29, -0.36],
    hfet: [0.09, 0.085, -0.345],
    hhoof: [0.09, 0, -0.315],
  };
  const bones = skeleton(f);
  const c = new Clay(bones);
  c.add('body', [0, 0.58, 0.14], [0, 0.59, -0.14], 0.165, 0.17, 0.06, {
    soft: 0.08,
  });
  c.add('body', [0, 0.52, 0.04], [0, 0.53, -0.08], 0.16, 0.16, 0.06, {
    soft: 0.08,
  });
  c.add('fore', [0, 0.61, 0.18], [0, 0.6, 0.25], 0.155, 0.12, 0.06, {
    soft: 0.06,
  });
  c.add('rump', [0, 0.63, -0.22], [0, 0.61, -0.3], 0.145, 0.115, 0.06, {
    soft: 0.06,
  });
  const thin = [{ n: [1, 0, 0] as V3, s: 0.78 }];
  c.add('neck', [0, 0.67, 0.25], [0, 0.81, 0.37], 0.125, 0.095, 0.07, {
    squash: thin,
    soft: 0.06,
  });
  c.add('nape', [0, 0.81, 0.37], [0, 0.92, 0.43], 0.095, 0.066, 0.05, {
    squash: thin,
    soft: 0.04,
  });
  c.add('head', [0, 0.945, 0.46], [0, 0.925, 0.51], 0.059, 0.052, 0.03);
  c.add('head', [0, 0.92, 0.52], [0, 0.835, 0.62], 0.047, 0.033, 0.03);
  c.add('jaw', [0, 0.885, 0.51], [0, 0.812, 0.605], 0.03, 0.021, 0.012);
  c.pair('earL', [0.05, 0.965, 0.44], [0.135, 0.965, 0.425], 0.024, 0.013, 0.015, { squash: [{ n: [0, 0.3, 0.95], s: 0.6 }] });
  c.add('tail0', [0, 0.7, -0.38], [0, 0.76, -0.44], 0.035, 0.028, 0.02);
  c.add('tail1', [0, 0.76, -0.44], [0, 0.8, -0.46], 0.028, 0.02, 0.02);
  legs(
    c,
    f,
    {
      upper: [0.062, 0.034],
      knee: 0.034,
      cannon: 0.024,
      fetlock: 0.028,
      hoof: [0.029, 0.034],
      thigh: [0.105, 0.075],
      gaskin: [0.068, 0.034],
      hock: 0.036,
      shank: 0.026,
    },
    0.035,
  );
  const s = c.build(
    [
      [-0.24, -0.04, -0.52],
      [0.24, 1.03, 0.68],
    ],
    cell,
    (_x, y, z, n, b, o) => {
      const v = 0.82 + 0.15 * n.y + 0.04 * Math.sin(z * 21 + y * 15);
      o.setRGB(v, v * 0.97, v * 0.92);
      if ((b === 'head' || b === 'jaw') && z > 0.6) o.multiplyScalar(0.35);
      if (b.startsWith('ear') && n.z > 0.2) o.multiplyScalar(0.6);
      if (y < 0.04) o.setRGB(0.06, 0.05, 0.045);
    },
    [],
  );
  const d = new Dress(s.geometry, bones, (_x, y) => (y < 0.04 ? PLAIN : COAT));
  d.lid([0.047, 0.94, 0.52], 0.0142, [0.75, 1, 1], new THREE.Color(0.5, 0.48, 0.45), COAT);
  d.ball([0.046, 0.94, 0.52], 0.0135, new THREE.Color(0.32, 0.2, 0.05), [0.7, 1, 1]);
  d.ball([0.053, 0.94, 0.523], 0.0075, EYE, [0.6, 0.6, 1.2]);
  d.horn(
    [
      [0.026, 0.985, 0.465],
      [0.06, 1.14, 0.43],
      [0.12, 1.25, 0.31],
      [0.19, 1.27, 0.16],
      [0.25, 1.21, 0.05],
    ],
    0.025,
    0.007,
    'head',
    new THREE.Color(0x5b4a3a),
    new THREE.Color(0x2c241e),
    60,
  );
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2;
    d.lock(
      [a * 0.016, 0.82, 0.565 + 0.02 * scatter(i, 1)],
      [a * 0.02, -0.15 - 0.06 * scatter(i, 2), 0.0],
      [a, 0, 0.7],
      0.026,
      () => [['jaw', 1]],
      0.85,
      MANE,
      0.8 + 0.3 * scatter(i, 3),
      WHITE,
      0.06,
    );
  }
  // The long coat hangs in a skirt off the back.
  for (let i = 0; i < 120; i++) {
    const u = scatter(i, 1);
    const side = i % 2 ? 1 : -1;
    const z = 0.3 - 0.68 * u;
    const y = 0.6 - 0.09 * scatter(i, 2) + 0.03 * Math.sin(u * 6);
    const bone: [string, number][] =
      z > 0.05
        ? [
            ['fore', smooth(0.05, 0.2, z)],
            ['body', 1 - smooth(0.05, 0.2, z)],
          ]
        : [
            ['rump', smooth(-0.08, -0.24, z)],
            ['body', 1 - smooth(-0.08, -0.24, z)],
          ];
    const x = 0.158 * (1 - 0.55 * smooth(0.2, 0.31, z)) * (1 - 0.35 * smooth(-0.28, -0.4, z));
    d.lock(
      [side * x, y, z],
      [side * 0.012, -0.2 - 0.09 * scatter(i, 3), -0.03],
      [side, 0.15, 0],
      0.055,
      () => bone,
      0.35,
      COAT,
      0.72 + 0.35 * scatter(i, 5),
      WHITE,
      0.08,
    );
  }
  return {
    geometry: d.done(),
    build: {
      bones,
      scale: 0.6,
      gaits: [1.5, 3.4, 6],
      bounce: 1.4,
      flex: 0.24,
      graze: grazing(f, [0, 0.81, 0.62], 0.45),
      run: [0.2, 0.05, -0.25],
      tail: 0.1,
      back: 0.18,
    },
  };
}

/** A fox: low, neat and mostly tail. */
export function fox(cell: number): Animal {
  const f: Frame = {
    body: [0, 0.31, 0],
    fore: [0, 0.32, 0.09],
    rump: [0, 0.32, -0.1],
    neck: [0, 0.325, 0.155],
    nape: [0, 0.4, 0.24],
    head: [0, 0.45, 0.28],
    jaw: [0, 0.43, 0.31],
    ear: [0.035, 0.49, 0.275],
    tail: [
      [0, 0.33, -0.24],
      [0, 0.28, -0.4],
      [0, 0.22, -0.57],
    ],
    shoulder: [0.045, 0.27, 0.15],
    knee: [0.047, 0.135, 0.155],
    ffet: [0.047, 0.035, 0.145],
    fhoof: [0.047, 0, 0.17],
    hip: [0.048, 0.3, -0.17],
    stifle: [0.056, 0.215, -0.1],
    hock: [0.05, 0.13, -0.225],
    hfet: [0.05, 0.035, -0.205],
    hhoof: [0.05, 0, -0.18],
  };
  const bones = skeleton(f);
  const c = new Clay(bones);
  c.add('body', [0, 0.31, 0.09], [0, 0.315, -0.09], 0.078, 0.072, 0.04, {
    soft: 0.05,
  });
  c.add('fore', [0, 0.32, 0.11], [0, 0.315, 0.16], 0.08, 0.068, 0.04, {
    soft: 0.04,
  });
  c.add('rump', [0, 0.32, -0.14], [0, 0.315, -0.19], 0.073, 0.06, 0.04, {
    soft: 0.04,
  });
  c.add('neck', [0, 0.34, 0.16], [0, 0.39, 0.23], 0.074, 0.062, 0.05, {
    soft: 0.04,
  });
  c.add('nape', [0, 0.39, 0.23], [0, 0.435, 0.27], 0.063, 0.05, 0.04, {
    soft: 0.03,
  });
  c.add('head', [0, 0.452, 0.285], [0, 0.445, 0.31], 0.047, 0.042, 0.02);
  c.pair('head', [0.026, 0.435, 0.29], [0.02, 0.43, 0.31], 0.032, 0.024, 0.02);
  c.add('head', [0, 0.44, 0.33], [0, 0.42, 0.405], 0.026, 0.0125, 0.02);
  c.add('jaw', [0, 0.422, 0.33], [0, 0.409, 0.385], 0.014, 0.009, 0.008);
  c.pair('earL', [0.034, 0.485, 0.275], [0.046, 0.55, 0.268], 0.025, 0.006, 0.01, { squash: [{ n: [0.2, 0, 0.98], s: 0.5 }] });
  c.add('tail0', [0, 0.33, -0.22], [0, 0.285, -0.38], 0.03, 0.052, 0.03, {
    soft: 0.03,
  });
  c.add('tail1', [0, 0.28, -0.4], [0, 0.23, -0.54], 0.057, 0.052, 0.04, {
    soft: 0.04,
  });
  c.add('tail2', [0, 0.22, -0.57], [0, 0.19, -0.67], 0.047, 0.014, 0.03, {
    soft: 0.03,
  });
  legs(
    c,
    f,
    {
      upper: [0.033, 0.018],
      knee: 0.018,
      cannon: 0.0145,
      fetlock: 0.016,
      hoof: [0.017, 0.019],
      thigh: [0.052, 0.038],
      gaskin: [0.033, 0.018],
      hock: 0.0185,
      shank: 0.0145,
    },
    0.02,
  );
  const red = new THREE.Color(0xa9552a);
  const deep = new THREE.Color(0x733517);
  const white = new THREE.Color(0xf2e8d8);
  const sock = new THREE.Color(0x1d1614);
  const s = c.build(
    [
      [-0.12, -0.02, -0.72],
      [0.12, 0.58, 0.44],
    ],
    cell,
    (x, y, z, n, b, o) => {
      o.copy(red).lerp(deep, smooth(0.2, 0.9, n.y) * 0.6);
      if (z > -0.24) o.lerp(white, smooth(-0.35, -0.8, n.y) * smooth(0.2, 0.26, y));
      o.lerp(sock, smooth(0.185, 0.12, y) * (z > -0.27 ? 1 : 0));
      if (z > 0.17 && y > 0.22 && y < 0.42 && n.z > 0.15) o.lerp(white, smooth(0.15, 0.5, n.z));
      if (b === 'head' || b === 'jaw') {
        if (y < 0.432 + Math.abs(x) * 0.1 && z > 0.29) o.copy(white);
        if (z > 0.4) o.copy(sock);
      }
      if (b.startsWith('ear')) o.copy(n.z > 0.2 ? white : y > 0.51 ? sock : red);
      if (z < -0.6) o.lerp(white, smooth(-0.6, -0.625, z));
      else if (z < -0.42) o.lerp(deep, 0.5 * smooth(-0.42, -0.58, z));
    },
    [],
  );
  sinews(s.geometry, FOX);
  const d = new Dress(s.geometry, bones, () => PLAIN);
  d.lid([0.0295, 0.459, 0.334], 0.0112, [0.85, 1, 1], new THREE.Color(0x4a2010), PLAIN);
  d.ball([0.029, 0.459, 0.333], 0.0105, new THREE.Color(0.5, 0.26, 0.04), [0.8, 1, 1]);
  d.ball([0.032, 0.459, 0.339], 0.0066, EYE);
  return {
    geometry: d.done(),
    build: {
      bones,
      scale: 0.32,
      gaits: [1.1, 3, 5.5],
      bounce: 1.1,
      flex: 0.34,
      graze: grazing(f, [0, 0.41, 0.39], 0.3),
      run: [0.35, 0.1, -0.45],
      tail: 0.12,
      back: 0.09,
    },
  };
}
