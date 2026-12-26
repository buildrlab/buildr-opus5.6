/** What goes on over a sculpted body: eyes with lids, ears, horns and every lock of hair. */
import * as THREE from 'three';
import { smooth, type BoneDef } from '../rig';
import type { V3 } from '../sculpt';

/** Which of the animal's own colours a point takes: none, coat, or mane. */
export const PLAIN = 0;
export const COAT = 1;
export const MANE = 2;
export const WHITE = new THREE.Color(1, 1, 1);

/** Growth rings: each swells slowly and ends in a sharp lip. They are closer and lower towards the tip. */
const ridge = (a: number): number => {
  const f = (a / (2 * Math.PI)) % 1;
  return f < 0.75 ? f / 0.75 - 0.5 : 0.5 - (f - 0.75) / 0.25;
};

/** The colour of an ear `t` of the way up it and `edge` of the way from its middle to its rim. */
type Tone = (t: number, edge: number, inside: boolean) => V3;
const ponyEar: Tone = (t, edge, inside) => {
  const v = inside ? 0.3 + 0.25 * edge * edge : 0.86 - 0.3 * smooth(0.75, 1, t) - 0.25 * smooth(0.8, 1, edge);
  return [v, v * 0.95, v * 0.9];
};
/** An ear from three colours: its back, its inside, and its rim and tip; `rim` is how broad the edge is and `tip` where the tip begins. */
export const ear =
  (back: V3, inner: V3, dark: V3, rim: number, tip: number): Tone =>
  (t, edge, inside) => {
    const d = 0.92 * Math.max(smooth(1 - rim, 1 - rim * 0.35, edge) * smooth(0.12, 0.35, t), smooth(tip, tip + 0.12, t));
    // Deep down it is dark, and long pale hairs grow in from the sides.
    const deep = inside ? (0.45 + 0.55 * smooth(0, 0.4, t)) * (0.7 + 0.45 * edge) : 1;
    return (inside ? inner : back).map((v, i) => v * deep + (dark[i] - v * deep) * d) as V3;
  };
/** Adds eyes, hair and horn to a sculpted body. */
export class Dress {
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
  ears(
    at: V3,
    up: V3,
    wide: number,
    part: number,
    N: number,
    tone = ponyEar,
    bone: (s: number) => string = (s) => (s > 0 ? 'earL' : 'earR'),
  ) {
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
            this.col.push(...tone(t, edge, inside > 0));
            this.hair.push(0, 0, part);
            this.skin([[bone(s), 1]]);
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
  horn(points: V3[], r0: number, r1: number, bone: string, c0: THREE.Color, c1: THREE.Color, rings = 0, fine = 1, proud = 0.09) {
    const n = Math.round(points.length * 3 * fine);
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
        const r = (r0 + (r1 - r0) * t) * (rings ? 1 + proud * ridge(t * rings) : 1);
        c.copy(c0).lerp(c1, t);
        if (rings) c.multiplyScalar(0.82 + 0.34 * ridge(t * rings));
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
  /** While true, locks narrow all the way down to a point, as single tufts do. */
  wispy = false;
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
      const w =
        width *
        (0.75 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.15))) *
        (this.wispy ? 1.35 * (0.25 + 0.75 * smooth(0, 0.3, t)) * (1 - 0.95 * t ** 1.4) : t > 0.7 ? 1 - ((t - 0.7) / 0.3) * 0.92 : 1);
      for (let k = -1; k <= 1; k++) {
        p.set(...at)
          .addScaledVector(F, t)
          .addScaledVector(O, len * bow * Math.sin(Math.PI * t * 0.8) + (k === 0 ? width * 0.35 * (1 - t) : 0))
          .addScaledVector(A, (k * w) / 2);
        this.pos.push(p.x, p.y, p.z);
        this.root.push(...at);
        const n = O.clone()
          .addScaledVector(A, k * (this.wispy ? 0.25 : 0.7))
          .add(new THREE.Vector3(0, 0.35, 0))
          .normalize();
        this.nor.push(n.x, n.y, n.z);
        const s = shade * (this.wispy ? 1 : k === 0 ? 1.12 : 0.8) * (0.72 + 0.4 * t);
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
