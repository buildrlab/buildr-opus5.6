/**
 * Clothes with a thickness of their own. The body everybody is cut from is the block, and a garment is a second
 * surface a finger's breadth off it, cut along its real edges: an open front, a lapel turned back, a collar that
 * stands and falls, buttons sewn on where the cloth is.
 */
import * as THREE from 'three';
import { KNOT, hangFrom } from './necktie';
import { clamp, lerp, smooth } from '../rig';

/** What a piece is made of, as the cloth shader knows it. */
export const CLOTH = { cable: 1, knit: 0.5, jersey: 0.25, plain: 0, tweed: -2, twill: -3, oilskin: -4, serge: -5 } as const;
export type ClothKind = keyof typeof CLOTH;
export type Tag = 'body' | 'sleeve' | 'collar' | 'skin' | 'scalp' | 'leg' | 'sock' | 'boot';

interface Piece {
  /** Above nought is inside the garment, in metres to its nearest edge. Everything is in the resting body's space. */
  where(x: number, y: number, z: number, tag: Tag): number;
  /** How far it stands off the body. */
  out: number | ((x: number, y: number, z: number) => number);
  colour: number;
  kind: ClothKind;
  /** The body under it is left out where it can't be seen. */
  hides?: boolean;
  /** Seen from across a pitch: its edges are cut no finer than the body is. */
  coarse?: boolean;
  /** Thinner than the faces of the body it lies on, which are cut up finely enough to follow it: a number is how many times they are halved. */
  narrow?: boolean | number;
  /** Boots and belts shine. */
  leather?: boolean;
}
export type Garment = (t: Tailor) => void;

interface Corner {
  p: THREE.Vector3;
  n: THREE.Vector3;
  w: Map<number, number>;
  d: number;
  tag: Tag;
}
type Beside = Pick<Corner, 'p' | 'n' | 'w'>;
const SHADE = (ny: number) => 0.84 + 0.16 * clamp(ny * 0.6 + 0.6);

export class Tailor {
  readonly parts: THREE.BufferGeometry[] = [];
  /** There is a tie among them, which needs a bone of its own. */
  tied = false;
  /** How far off the body the coat is, once there is one. */
  over: ((x: number, y: number, z: number) => number) | null = null;
  /** Where each colour lies in what is made, so that it can be dyed again: part, first and how many corners. */
  readonly dyed: { colour: number; part: number }[] = [];
  private position: ArrayLike<number>;
  private normal: ArrayLike<number>;
  private si: ArrayLike<number>;
  private sw: ArrayLike<number>;
  private gone: Uint8Array;
  /** The edges of each part that lie on something, as points along them. */
  private readonly edges: { part: number; at: number[] }[] = [];

  constructor(
    private body: THREE.BufferGeometry,
    private tag: (i: number) => Tag,
    readonly fine: boolean,
    readonly bone: (name: string) => number,
  ) {
    const a = body.attributes;
    this.position = a.position.array;
    this.normal = a.normal.array;
    this.si = a.skinIndex.array;
    this.sw = a.skinWeight.array;
    this.gone = new Uint8Array(body.index!.count / 3);
  }

  /** The body without what the clothes hide. */
  under(): THREE.BufferGeometry {
    if (this.fine) this.shade();
    const index = this.body.index!.array;
    const left: number[] = [];
    for (let t = 0; t < this.gone.length; t++) if (!this.gone[t]) left.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
    this.body.setIndex(left);
    return this.body;
  }

  /** The narrow shadow an edge throws on whatever it lies on: the body, or a part that was put on before it. */
  private shade(): void {
    const reach = 0.015;
    const cell = (v: number) => Math.floor(v / reach) + 512;
    const key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z;
    const grid = new Map<number, number[]>();
    const had = new Set<string>();
    for (const { part, at } of this.edges)
      for (let i = 0; i < at.length; i += 3) {
        // The edges are cut far finer than a shadow this soft needs.
        const spot = `${part},${Math.round(at[i] / 0.004)},${Math.round(at[i + 1] / 0.004)},${Math.round(at[i + 2] / 0.004)}`;
        if (had.has(spot)) continue;
        had.add(spot);
        // In every cell it can reach, so that whoever asks has only one to look in.
        const [x, y, z] = [cell(at[i]), cell(at[i + 1]), cell(at[i + 2])];
        for (let n = 0; n < 27; n++) {
          const k = key(x - 1 + (n % 3), y - 1 + (Math.floor(n / 3) % 3), z - 1 + Math.floor(n / 9));
          const list = grid.get(k);
          if (list) list.push(part, at[i], at[i + 1], at[i + 2]);
          else grid.set(k, [part, at[i], at[i + 1], at[i + 2]]);
        }
      }
    for (let own = -1; own < this.parts.length; own++) {
      const { position: p, color: c } = (own < 0 ? this.body : this.parts[own]).attributes;
      if (!c) continue;
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        const list = grid.get(key(cell(x), cell(y), cell(z)));
        if (!list) continue;
        let near = reach * reach;
        for (let k = 0; k < list.length; k += 4)
          if (list[k] > own) near = Math.min(near, (list[k + 1] - x) ** 2 + (list[k + 2] - y) ** 2 + (list[k + 3] - z) ** 2);
        const much = lerp(0.58, 1, smooth(0.004, reach, Math.sqrt(near)));
        if (much < 1) c.setXYZ(i, c.getX(i) * much, c.getY(i) * much, c.getZ(i) * much);
      }
    }
  }

  private corner(i: number): Corner {
    const { position: p, normal: n, si, sw } = this;
    const w = new Map<number, number>();
    for (let k = 0; k < 4; k++) if (sw[i * 4 + k] > 0) w.set(si[i * 4 + k], (w.get(si[i * 4 + k]) ?? 0) + sw[i * 4 + k]);
    return {
      p: new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]),
      n: new THREE.Vector3(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]),
      w,
      d: 0,
      tag: this.tag(i),
    };
  }

  wrap(o: Piece): void {
    const index = this.body.index!.array;
    const seen = new Map<number, Corner>();
    const at = (i: number) => {
      let c = seen.get(i);
      if (!c) {
        c = this.corner(i);
        c.d = o.where(c.p.x, c.p.y, c.p.z, c.tag);
        seen.set(i, c);
      }
      return c;
    };
    const between = new Map<string, Corner>();
    const ids = new Map<Corner, number>();
    const idOf = (c: Corner) => {
      let k = ids.get(c);
      if (k === undefined) ids.set(c, (k = ids.size));
      return k;
    };
    const mix = (a: Corner, b: Corner, t: number, key: string): Corner => {
      const name = (idOf(a) < idOf(b) ? `${idOf(a)},${idOf(b)}` : `${idOf(b)},${idOf(a)}`) + key;
      let c = between.get(name);
      if (c) return c;
      const w = new Map<number, number>();
      for (const [k, v] of a.w) w.set(k, v * (1 - t));
      for (const [k, v] of b.w) w.set(k, (w.get(k) ?? 0) + v * t);
      const p = a.p.clone().lerp(b.p, t);
      const tag = t < 0.5 ? a.tag : b.tag;
      c = { p, n: a.n.clone().lerp(b.n, t), w, tag, d: key ? 0 : o.where(p.x, p.y, p.z, tag) };
      between.set(name, c);
      return c;
    };
    const out = new Skin(CLOTH[o.kind], o.leather ? 1 : 0, o.colour);
    const off = (c: Corner) => (typeof o.out === 'number' ? o.out : o.out(c.p.x, c.p.y, c.p.z));
    const emit = (a: Corner, b: Corner, c: Corner) => {
      if (a.d < 0 && b.d < 0 && c.d < 0) return;
      if (a.d >= 0 && b.d >= 0 && c.d >= 0) {
        out.face(a, b, c, off);
        return;
      }
      const ring: Corner[] = [];
      const cut: Corner[] = [];
      const list = [a, b, c];
      for (let i = 0; i < 3; i++) {
        const [p, q] = [list[i], list[(i + 1) % 3]];
        if (p.d >= 0) ring.push(p);
        if (p.d >= 0 !== q.d >= 0) {
          const m = mix(p, q, p.d / (p.d - q.d), 'x');
          ring.push(m);
          cut.push(m);
          if (p.d < 0) cut.reverse();
        }
      }
      for (let i = 1; i + 1 < ring.length; i++) out.face(ring[0], ring[i], ring[i + 1], off);
      // `cut` runs from where the outline goes out to where it comes back in.
      if (cut.length === 2) out.rim(ring, cut, off);
    };
    // Edges are halved near where it is cut. Whether one is goes by its own two ends, so the faces on both sides of it agree and no light gets through.
    const half = (p: Corner, q: Corner) => {
      const low = Math.min(p.d, q.d);
      return low < 0.02 && (!o.narrow || low > -0.02 - p.p.distanceTo(q.p)) ? mix(p, q, 0.5, '') : null;
    };
    const split = (a: Corner, b: Corner, c: Corner, times: number): void => {
      if (!times) return emit(a, b, c);
      const [p, q, r] = [half(a, b), half(b, c), half(c, a)];
      const ring = [a, p, b, q, c, r].filter((x) => x !== null);
      if (ring.length === 6) {
        split(a, p!, r!, times - 1);
        split(p!, b, q!, times - 1);
        split(r!, q!, c, times - 1);
        split(p!, q!, r!, times - 1);
        return;
      }
      // From a middle that is not in line with any two of the others.
      const from = Math.max(0, ring.length === 4 ? ring.indexOf((p ?? q ?? r)!) : ring.indexOf((!p ? q : !q ? r : p)!));
      for (let k = 1; k + 1 < ring.length; k++)
        split(ring[from], ring[(from + k) % ring.length], ring[(from + k + 1) % ring.length], times - 1);
    };
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [at(index[t]), at(index[t + 1]), at(index[t + 2])];
      const least = Math.min(a.d, b.d, c.d);
      const most = Math.max(a.d, b.d, c.d);
      if (o.hides && least > 0.024) this.gone[t / 3] = 1;
      // A narrow piece can cross a face without any corner of it being near.
      if (most < (o.narrow ? -0.07 : -0.02)) continue;
      split(a, b, c, o.narrow ? (o.narrow === true ? 1 : o.narrow) + (this.fine ? 0 : 1) : this.fine && !o.coarse ? 1 : 0);
    }
    this.push(out);
  }

  private push(s: Skin): void {
    if (!s.index.length) return;
    if (s.edge.length) this.edges.push({ part: this.parts.length, at: s.edge });
    this.dyed.push({ colour: s.colour, part: this.parts.length });
    this.parts.push(s.geometry());
  }

  /** The body's surface at x, y, in front (1) or behind (-1). */
  on(x: number, y: number, side: 1 | -1 = 1): Corner | null {
    const index = this.body.index!.array;
    const { position: p } = this;
    let best: Corner | null = null;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      if (Math.abs(p[a] - x) > 0.05 || Math.abs(p[a + 1] - y) > 0.05 || p[a + 2] * side < -0.02) continue;
      const det = (p[b + 1] - p[c + 1]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 1] - p[c + 1]);
      if (Math.abs(det) < 1e-9) continue;
      const u = ((p[b + 1] - p[c + 1]) * (x - p[c]) + (p[c] - p[b]) * (y - p[c + 1])) / det;
      const v = ((p[c + 1] - p[a + 1]) * (x - p[c]) + (p[a] - p[c]) * (y - p[c + 1])) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const z = u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2];
      if (best && z * side <= best.p.z * side) continue;
      const n = new THREE.Vector3();
      for (const [i, k] of [
        [a, u],
        [b, v],
        [c, 1 - u - v],
      ])
        n.addScaledVector(new THREE.Vector3().fromArray(this.normal, i), k);
      best = { ...this.corner((u > v ? a : b) / 3), p: new THREE.Vector3(x, y, z), n: n.normalize() };
    }
    return best;
  }

  /** The body as a smooth sheet close by: a place on it, which way it faces there and which bones carry it. */
  private beside(q: THREE.Vector3): Beside | null {
    const reach = 0.036;
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const w = new Map<number, number>();
    let all = 0;
    for (let i = 0; i < this.position.length; i += 3) {
      const [x, y, z] = [this.position[i], this.position[i + 1], this.position[i + 2]];
      if (Math.abs(y - q.y) > reach) continue;
      const near = 1 - ((x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.z) ** 2) / reach ** 2;
      if (near <= 0) continue;
      const much = near * near;
      all += much;
      p.x += x * much;
      p.y += y * much;
      p.z += z * much;
      n.x += this.normal[i] * much;
      n.y += this.normal[i + 1] * much;
      n.z += this.normal[i + 2] * much;
      for (let k = 0; k < 4; k++) {
        const j = (i / 3) * 4 + k;
        if (this.sw[j] > 0) w.set(this.si[j], (w.get(this.si[j]) ?? 0) + this.sw[j] * much);
      }
    }
    if (!all) return null;
    for (const [k, v] of w) w.set(k, v / all);
    return { p: p.divideScalar(all), n: n.normalize(), w };
  }

  /** Any small thing, sewn on where the cloth is: `g` faces +z with its middle at nought. */
  sew(g: THREE.BufferGeometry, at: Corner, off: number, colour: number, o: { kind?: ClothKind; leather?: boolean } = {}): void {
    const s = new Skin(CLOTH[o.kind ?? 'plain'], o.leather ? 1 : 0, colour);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), at.n);
    const flat = g.index ? g : g;
    const p = flat.attributes.position;
    const n = flat.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const q = new THREE.Vector3().fromBufferAttribute(p, i).applyQuaternion(turn).add(at.p).addScaledVector(at.n, off);
      s.corner(q, new THREE.Vector3().fromBufferAttribute(n, i).applyQuaternion(turn), at.w);
    }
    if (g.index) s.index.push(...(g.index.array as unknown as number[]));
    else for (let i = 0; i < p.count; i++) s.index.push(i);
    g.dispose();
    this.push(s);
  }

  /** Something already where it should be, carried by the same bones as this place. */
  sewAsItIs(g: THREE.BufferGeometry, at: Corner, colour: number, kind: ClothKind = 'plain'): void {
    const s = new Skin(CLOTH[kind], 0, colour);
    const { position: p, normal: n } = g.attributes;
    for (let i = 0; i < p.count; i++)
      s.corner(new THREE.Vector3().fromBufferAttribute(p, i), new THREE.Vector3().fromBufferAttribute(n, i), at.w);
    s.index.push(...(g.index!.array as unknown as number[]));
    g.dispose();
    this.push(s);
  }

  /** One that sits `more` above the coat, wherever its folds have taken it. */
  fasten(x: number, y: number, more: number, r: number, colour: number): void {
    const at = this.on(x, y);
    if (at) this.button(x, y, (this.over?.(at.p.x, at.p.y, at.p.z) ?? 0) + more, r, colour, true);
  }

  button(x: number, y: number, off: number, r: number, colour: number, metal = false): void {
    const at = this.on(x, y);
    if (!at) return;
    const N = this.fine ? 14 : 7;
    const g = new THREE.LatheGeometry(
      (
        [
          [0.0001, 0.0016],
          [0.62, 0.0014],
          [0.8, 0.0026],
          [1, 0.0016],
          [0.96, -0.001],
        ] as const
      ).map(([a, h]) => new THREE.Vector2(a * r, h)),
      N,
    ).rotateX(Math.PI / 2);
    // The lathe runs from the middle out, so it faces the other way.
    const i = g.index!.array;
    const nz = g.attributes.normal;
    if (nz.getZ(0) < 0) {
      for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
      g.computeVertexNormals();
    }
    this.sew(g, at, off, colour, { leather: metal });
  }

  /**
   * A collar that stands and falls. `open` is half the gap at the throat, as an angle; `tall` how high it stands;
   * `fall` how deep it turns over, and `point` how much deeper it is at the two points in front. `shut` is for one
   * that is buttoned: how much higher it meets at the throat than an open one lies.
   */
  collar(o: {
    colour: number;
    kind: ClothKind;
    open: number;
    round?: number;
    tall: number;
    fall: number;
    point?: number;
    out?: number;
    low?: number;
    thick?: number;
    shut?: number;
    /** Lies over a coat this far above it, and not only over the body. */
    above?: number;
  }): void {
    const N = this.fine ? 44 : 20;
    const { tall, fall, point = 0, round = 0.062, out = 0.016, low = 0, thick = 0.003, shut = 0, above } = o;
    const s = new Skin(CLOTH[o.kind], 0, o.colour);
    const chest = this.bone('chest');
    const neck = this.bone('neck');
    // Up the inside, over, down the outside, and back up under the fall.
    const turnOver = fall > 0;
    const M = turnOver ? 12 : 9;
    for (let i = 0; i <= N; i++) {
      // Closer together towards the ends, where the points are.
      const u = turnOver ? i / N - 0.11 * Math.sin((i / N) * Math.PI * 2) : i / N;
      const a = lerp(o.open, Math.PI * 2 - o.open, u);
      /** 1 at the front edge, straight down to 0 well round the side: it makes a corner, not a curve. */
      const tip = clamp(1 - Math.min(u, 1 - u) / 0.2);
      const ahead = Math.max(0, Math.cos(a));
      const near = smooth(0.32, 0, Math.min(u, 1 - u));
      const base = 1.452 - 0.034 * (0.5 + 0.5 * Math.cos(a)) - 0.012 * ahead - (low - shut) * (0.5 + 0.5 * Math.cos(a));
      const h = tall * (1 - (turnOver ? (shut ? 0.2 : 0.6) * tip : 0.25 * near));
      const drop = fall + point * tip;
      const spread = out + 0.004 * near;
      const row: [number, number][] = turnOver
        ? [
            [0, 0],
            [0.001, h * 0.55],
            [0.002, h * 0.95],
            [0.005, h + 0.003],
            [0.009, h * 0.98],
            [0.012 + spread * 0.3, h - drop * 0.3],
            [0.012 + spread * 0.75, h - drop * 0.7],
            [0.012 + spread, h - drop],
            [0.012 + spread - thick, h - drop - 0.0005],
            [0.009 + spread * 0.6, h - drop * 0.68],
            [0.008 + spread * 0.2, h - drop * 0.3],
            [0.007, h * 0.8],
            [0.006, 0],
          ]
        : [
            [0, 0],
            [-0.001, h * 0.4],
            [0, h * 0.8],
            [0.002, h],
            [0.006, h + 0.003],
            [0.01, h],
            [0.012, h * 0.8],
            [0.013, h * 0.4],
            [0.014, 0],
            [0.014, -0.006],
          ];
      const laid: Beside[] = [];
      for (const [k, [r, y]] of row.entries()) {
        const w = round + r;
        // The front edge slants away from the throat on its way down to the point.
        const deep = turnOver && k > 3 ? clamp((h - y) / drop) : 0;
        const b = a + (u < 0.5 ? 1 : -1) * 0.17 * tip * deep;
        // It lies on the slope of the shoulder, so further out is lower at the sides.
        const p = new THREE.Vector3(Math.sin(b) * w * 0.98, base + y, Math.cos(b) * w * 1.04 - 0.008 + 0.006 * ahead);
        // The points lie on whatever is under them.
        const under = above === undefined && deep > 0.25 && Math.cos(b) > 0.3 ? this.on(p.x, p.y) : null;
        if (under) {
          const rest = under.p.z + out * 0.55 + (k < 8 ? thick : 0);
          p.z = lerp(p.z, clamp(p.z, rest, rest + 0.004), smooth(0.25, 0.6, deep) * smooth(0.3, 0.6, Math.cos(b)));
        }
        let held = new Map([
          [chest, 1 - 0.35 * clamp(y / 0.05)],
          [neck, 0.35 * clamp(y / 0.05)],
        ]);
        // Over a coat it goes where the coat goes, when a shoulder is lifted or an arm.
        if (above !== undefined && k > 4 && k < 8) {
          const flat = this.beside(p);
          if (flat) {
            const rest = (this.over?.(flat.p.x, flat.p.y, flat.p.z) ?? 0) + above + thick;
            const off = side.subVectors(p, flat.p).dot(flat.n);
            p.addScaledVector(flat.n, (clamp(off, rest, rest + 0.004) - off) * smooth(0.1, 0.5, deep));
            laid[k] = { p: p.clone(), n: flat.n, w: flat.w };
            held = flat.w;
          }
        } else if (above !== undefined && (k === 3 || k === 4)) {
          // Where it turns over it only has to clear the coat.
          const flat = this.beside(p);
          if (flat) {
            const rest = (this.over?.(flat.p.x, flat.p.y, flat.p.z) ?? 0) + above + 0.003;
            p.addScaledVector(flat.n, Math.max(0, rest - side.subVectors(p, flat.p).dot(flat.n)));
            held = flat.w;
          }
        } else if (above !== undefined && laid[15 - k]) {
          // The underside goes with the top of it, a cloth's thickness below.
          const top = laid[15 - k];
          p.copy(top.p).addScaledVector(top.n, -thick);
          held = top.w;
        }
        s.corner(
          p,
          new THREE.Vector3(0, 1, 0),
          held,
          // Inside the fold it is always shade.
          turnOver && k > 7 ? 0.62 : 1,
        );
      }
      if (i)
        for (let k = 0; k < M; k++) {
          const p = (i - 1) * (M + 1) + k;
          const q = p + M + 1;
          s.index.push(p, p + 1, q, p + 1, q + 1, q);
        }
    }
    // The ends: the edge of a folded cloth, not a block.
    if (turnOver)
      for (const i of [0, N]) {
        const from = i * (M + 1);
        const copy = Array.from({ length: M + 1 }, (_, k) => s.again(from + k));
        const inner = [12, 12, 11, 11, 11, 10, 9, 8];
        for (let k = 0; k < 7; k++) {
          const [a, b, c, d] = [copy[k], copy[k + 1], copy[inner[k + 1]], copy[inner[k]]];
          if (i) s.index.push(a, b, c, a, c, d);
          else s.index.push(a, c, b, a, d, c);
        }
      }
    else
      for (const [i, turn] of [
        [0, 1],
        [N, 0],
      ])
        for (let k = 1; k < M - 1; k++) {
          const f = i * (M + 1);
          if (turn) s.index.push(f, f + k + 1, f + k);
          else s.index.push(f, f + k, f + k + 1);
        }
    // Only what is turned over has an edge that lies on something.
    if (turnOver) for (let i = 0; i <= N; i++) s.edge.push(...s.position.slice((i * (M + 1) + 7) * 3, (i * (M + 1) + 7) * 3 + 3));
    const g = s.geometry();
    g.computeVertexNormals();
    this.dyed.push({ colour: o.colour, part: this.parts.length });
    this.parts.push(g);
  }
}

const STEP = 0.004;
const side = new THREE.Vector3();
const over = new THREE.Vector3();
const tilt = new THREE.Vector3();

/** Corners as they are sewn. */
class Skin {
  position: number[] = [];
  normal: number[] = [];
  color: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  index: number[] = [];
  /** Points along its cut edges. */
  edge: number[] = [];
  private made = new Map<Corner, number>();
  private c = new THREE.Color();

  constructor(
    private kind: number,
    private leather: number,
    readonly colour: number,
  ) {}

  corner(p: THREE.Vector3, n: THREE.Vector3, w: Map<number, number>, dark = 1): number {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.c.set(this.colour).multiplyScalar(SHADE(n.y) * dark);
    this.color.push(this.c.r, this.c.g, this.c.b);
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      this.si.push(top[k]?.[0] ?? 0);
      this.sw.push((top[k]?.[1] ?? 0) / sum);
    }
    return this.position.length / 3 - 1;
  }
  /** The same corner once more, for an edge that is sharp. */
  again(i: number): number {
    const copy = (list: number[], n: number) => list.push(...list.slice(i * n, i * n + n));
    copy(this.position, 3);
    copy(this.normal, 3);
    copy(this.color, 3);
    copy(this.si, 4);
    copy(this.sw, 4);
    return this.position.length / 3 - 1;
  }
  private outer(c: Corner, off: (c: Corner) => number): number {
    let k = this.made.get(c);
    if (k === undefined) {
      const out = off(c);
      const n = c.n.clone().normalize();
      // Where the cloth stands off more on one side than on the other, it faces another way than the body under it.
      side.set(n.y, -n.x, 0);
      if (side.lengthSq() < 0.01) side.set(0, n.z, -n.y);
      side.normalize();
      const { x, y, z } = c.p;
      for (const way of [side, over.crossVectors(n, side)]) {
        c.p.set(x + way.x * STEP, y + way.y * STEP, z + way.z * STEP);
        const slope = clamp((off(c) - out) / STEP, -0.9, 0.9);
        tilt.addScaledVector(way, -slope);
      }
      c.p.set(x, y, z);
      n.add(tilt).normalize();
      tilt.set(0, 0, 0);
      k = this.corner(c.p.clone().addScaledVector(c.n, out), n, c.w);
      this.made.set(c, k);
    }
    return k;
  }
  face(a: Corner, b: Corner, c: Corner, off: (c: Corner) => number) {
    this.index.push(this.outer(a, off), this.outer(b, off), this.outer(c, off));
  }
  /** The thickness of the cloth along a cut edge, rounded off. */
  rim(ring: Corner[], cut: Corner[], off: (c: Corner) => number) {
    // As the face goes round, the cut edge runs from one to the other in one of the two orders.
    const i = ring.indexOf(cut[0]);
    const [p, q] = ring[(i + 1) % ring.length] === cut[1] ? [cut[0], cut[1]] : [cut[1], cut[0]];
    const along = q.p.clone().sub(p.p);
    const side = new THREE.Vector3().crossVectors(along, p.n);
    if (side.lengthSq() < 1e-14) return;
    side.normalize();
    const at = (c: Corner, t: number) => c.p.clone().addScaledVector(c.n, lerp(off(c), Math.min(0, off(c)) - 0.001, t));
    const a = this.corner(at(p, 0), side.clone().add(p.n).normalize(), p.w, 0.95);
    const b = this.corner(at(q, 0), side.clone().add(q.n).normalize(), q.w, 0.95);
    const c = this.corner(at(p, 1), side, p.w, 0.5);
    const d = this.corner(at(q, 1), side, q.w, 0.5);
    this.index.push(b, a, c, b, c, d);
    this.edge.push(...this.position.slice(a * 3, a * 3 + 3));
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const count = this.position.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setAttribute('aKnit', new THREE.BufferAttribute(new Float32Array(count).fill(this.kind), 1));
    const stuff = new Float32Array(count * 2);
    if (this.leather) for (let i = 0; i < count; i++) stuff[i * 2 + 1] = 1;
    g.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 2));
    g.setIndex(this.index);
    return g;
  }
}

/** Marks what is loose of something below the waist by how far below it is, for the wind. Hands and sleeves are not. */
export function hangs(g: THREE.BufferGeometry, wide = Infinity): void {
  const { position: p, aStuff } = g.attributes;
  if (!aStuff) return;
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) < 0.97 && Math.abs(p.getX(i)) < wide && aStuff.getX(i) === 0) aStuff.setX(i, p.getY(i) - 0.97);
}

/* ---- What there is to wear ---- */

/** How far a point is from the neck, less the size of the hole for it. */
const nape = (x: number, y: number, z: number, r: number) => (y > 1.36 ? Math.hypot(x, z + 0.006) - r : 1);
const isArm = (x: number, y: number) => Math.abs(x) > 0.19 && y < 1.33;
const tops = (tag: Tag) => tag === 'body' || tag === 'sleeve' || tag === 'collar' || tag === 'leg';

interface Coat {
  /** Only cut below this height, for one that is worn under something thick. */
  under?: number;
  colour: number;
  kind: ClothKind;
  /** Half the gap in front: at the bottom edge, where it is fastened and at the throat. */
  gap: [low: number, waist: number, throat: number];
  /** Where it is fastened highest: the front opens from there up. */
  shut: number;
  /** How low it comes. */
  to: number;
  thick?: number;
  /** `top` is where they end above, at the front edge. */
  lapels?: { colour?: number; wide: number; proud?: number; top?: number };
  buttons?: { colour: number; metal?: boolean; at: number[]; r?: number; across?: number };
  pockets?: { y: number; x: number; wide: number; deep: number; flap?: boolean }[];
  /** Colour of the bands at the cuffs and bottom edge. */
  bands?: number;
}

/** Down the arm from the shoulder, in metres, as `armAt` in fabric.ts has it. */
const downArm = (x: number, y: number) => (Math.abs(x) - 0.172) * 0.42 + (1.352 - y) * 0.907;
const bell = (x: number, wide: number) => Math.exp(-((x / wide) ** 2));

/**
 * How far a sleeve stands off the arm. Its weight hangs: it lies on the top of the arm and the front of the shoulder, and
 * what is spare falls behind, which is below as soon as the arm is lifted. It breaks across the inside of the elbow,
 * stands out at the point of it, and lies in rings above the cuff. `folds` is how deep those are, 0 where the body is cut too coarsely for them.
 */
export function sleeve(thick: number, x: number, y: number, z: number, folds: number): number {
  const s = downArm(x, y);
  const way = x > 0 ? 0 : 1.9;
  const under = smooth(0.012, -0.04, z);
  const slack = lerp(0.12, 1.05, under) * smooth(0.03, 0.2, s);
  let out = thick * (0.3 + 0.55 * slack + 0.45 * smooth(0.3, 0.42, s));
  out += thick * 0.55 * bell(s - 0.252, 0.035) * under;
  if (folds) {
    const round = Math.atan2(z + 0.01, Math.abs(x) - 0.292);
    out +=
      folds *
      0.0052 *
      bell(s - 0.25, 0.055) *
      (0.35 + 0.65 * (1 - under)) *
      Math.sin(((s + 0.011 * Math.abs(round - 1.2)) / 0.041) * 6.283 + way);
    out += folds * 0.003 * bell(s - 0.395, 0.045) * Math.sin(((s + 0.005 * Math.sin(round * 2 + way)) / 0.036) * 6.283 + way);
  }
  return out;
}

/** The same for the trunk of it: drawn in rays from under the arm, and slack that settles in soft rolls above the waist. */
function drawn(x: number, y: number, z: number): number {
  const ax = Math.abs(x) - 0.178;
  const dy = y - 1.268;
  const far = Math.hypot(ax, dy);
  const way = (x > 0 ? 0.6 : 2.5) + (z > 0 ? 0 : 1.7);
  const rays = 0.0036 * smooth(0.02, 0.05, far) * smooth(0.15, 0.07, far) * Math.sin(Math.atan2(dy, -ax) * 5.2 + way);
  const rolls = 0.0026 * bell(y - 1.06, 0.05) * smooth(0.02, 0.07, Math.abs(x)) * Math.sin(((y + 0.24 * Math.abs(x)) / 0.05) * 6.283 + way);
  return rays + rolls;
}

/** A jacket, a cardigan or an oilskin: down the front, down the arms, open as far as it is worn open. */
export const coat =
  (o: Coat): Garment =>
  (t) => {
    const thick = o.thick ?? 0.011;
    const first = t.parts.length;
    const gap = (y: number) =>
      y > o.shut
        ? lerp(o.gap[1], o.gap[2], Math.pow(clamp((y - o.shut) / (1.4 - o.shut)), 0.85))
        : lerp(o.gap[1], o.gap[0], smooth(Math.min(o.shut, 0.97) - 0.02, o.to, y));
    const front = (x: number, y: number, z: number) => (z > 0 && Math.abs(x) < 0.17 && y > 0.8 ? Math.abs(x) - gap(y) : 1);
    const under = o.under ?? Infinity;
    const where = (x: number, y: number, z: number, tag: Tag) => Math.min(cut(x, y, z, tag), under - y);
    const cut = (x: number, y: number, z: number, tag: Tag) => {
      if (!tops(tag)) return isArm(x, y) && tag === 'skin' ? y - 0.918 : -1;
      if (isArm(x, y) && Math.abs(x) > 0.24) return y - 0.918;
      return Math.min(front(x, y, z), y - o.to, nape(x, y, z, 0.066));
    };
    const off = (x: number, y: number, z: number) => {
      // The seam of the armhole is where the one becomes the other.
      const arm = smooth(0.166, 0.2, Math.abs(x)) * smooth(1.352, 1.325, y);
      const on = arm > 0 ? sleeve(thick, x, y, z, t.fine ? 1 : 0) : 0;
      if (arm >= 1) return on;
      const trunk =
        thick * (1 + 0.5 * smooth(1.02, o.to, y)) + 0.014 * smooth(0.97, 0.82, y) - 0.4 * thick * smooth(0.02, 0, front(x, y, z));
      return lerp(trunk + (t.fine ? drawn(x, y, z) * smooth(0, 0.05, front(x, y, z)) : 0), on, arm);
    };
    t.over = off;
    t.wrap({ where, out: off, colour: o.colour, kind: o.kind, hides: true });
    if (o.bands !== undefined)
      t.wrap({
        where: (x, y, z, tag) => {
          const d = where(x, y, z, tag);
          const edge = isArm(x, y)
            ? 0.945 - y
            : Math.max(o.to + 0.035 - y, z > 0 && Math.abs(x) < 0.17 ? gap(y) + 0.022 - Math.abs(x) : -1);
          return Math.min(d, edge);
        },
        out: (x, y, z) => off(x, y, z) + 0.003,
        colour: o.bands,
        kind: o.kind,
      });
    if (o.lapels) {
      const { wide, colour, top = 1.332 } = o.lapels;
      const grow = (y: number) => wide * smooth(o.shut - 0.01, 1.31, y);
      t.wrap({
        where: (x, y, z, tag) => {
          if (tag !== 'body' && tag !== 'collar') return -1;
          if (z < 0) return -1;
          const a = Math.abs(x) - gap(y);
          return Math.min(a, grow(y) - a, top + (o.lapels!.top ? 0.2 : 0.5) * a - y, y - o.shut);
        },
        out: (x, y, z) => off(x, y, z) + (o.lapels!.proud ?? 0.006),
        narrow: true,
        colour: colour ?? o.colour,
        kind: o.kind,
      });
    }
    for (const p of o.pockets ?? [])
      t.wrap({
        where: (x, y, z, tag) =>
          z < 0 || !tops(tag) ? -1 : Math.min(p.wide / 2 - Math.abs(Math.abs(x) - p.x), p.deep / 2 - Math.abs(y - p.y)),
        // A flap hangs off the cloth at its lower edge.
        out: (x, y, z) => off(x, y, z) + 0.0035 + (p.flap ? 0.0045 * clamp(0.5 - (y - p.y) / p.deep) : 0),
        narrow: true,
        colour: o.colour,
        kind: o.kind,
      });
    for (const y of o.buttons?.at ?? [])
      t.button(
        o.buttons!.across ?? 0.011,
        y,
        thick * 1.05 + (o.bands !== undefined ? 0.003 : 0),
        o.buttons!.r ?? 0.0095,
        o.buttons!.colour,
        o.buttons!.metal,
      );
    for (const g of t.parts.slice(first)) hangs(g, 0.23);
  };

/** A player's jersey: sleeves of another colour set in along a seam, a band at each wrist, and socks and shorts that end in a line. */
export const strip =
  (kit: { body: number; sleeve: number; collar: number; shorts: number; socks: number }): Garment =>
  (t) => {
    // Above nought is sleeve: past the armhole, and no further in than the arm is thick.
    const sleeve = (x: number, y: number) => {
      const ax = Math.abs(x);
      const down = (ax - 0.172) * 0.42 + (1.352 - y) * 0.907;
      return Math.min(down - 0.034, (ax - 0.172) * 0.907 - (1.352 - y) * 0.42 + 0.062);
    };
    const cloth = (x: number, y: number, z: number, tag: Tag) =>
      tops(tag) ? nape(x, y, z, 0.07) : isArm(x, y) && tag === 'skin' ? y - 0.922 : -1;
    const wear = (colour: number, where: Piece['where'], out: Piece['out'], hides = false) =>
      t.wrap({ where, out, colour, kind: 'plain', hides, coarse: true });
    wear(
      kit.body,
      (x, y, z, tag) => Math.min(cloth(x, y, z, tag), y - 0.905, -sleeve(x, y)),
      (_x, y) => 0.005 + 0.006 * smooth(1.05, 0.93, y),
      true,
    );
    wear(kit.sleeve, (x, y, z, tag) => Math.min(cloth(x, y, z, tag), y - 0.922, sleeve(x, y)), 0.005, true);
    wear(kit.collar, (x, y, z, tag) => Math.min(cloth(x, y, z, tag), 0.95 - y, y - 0.922, sleeve(x, y)), 0.0068);
    const leg = (from: number, to: number) => (_x: number, y: number, _z: number, tag: Tag) =>
      tag === 'leg' || tag === 'sock' ? Math.min(y - from, to - y) : -1;
    wear(kit.socks, leg(0.34, 0.4), 0.0022, true);
    wear(kit.collar, leg(0.396, 0.43), 0.0045);
  };

/** A plain jumper, with ribbing at the wrists and the hem. */
export const jersey =
  (colour: number, rib: number, to = 0.9): Garment =>
  (t) => {
    const where = (x: number, y: number, z: number, tag: Tag) => {
      if (!tops(tag)) return isArm(x, y) && tag === 'skin' ? y - 0.922 : -1;
      return isArm(x, y) && Math.abs(x) > 0.24 ? y - 0.922 : Math.min(y - to, nape(x, y, z, 0.07));
    };
    const cuff = (x: number, y: number) => (isArm(x, y) && Math.abs(x) > 0.24 ? 0.966 - y : to + 0.045 - y);
    // The ribbing draws it in, so the wool above hangs over a little.
    const out = (x: number, y: number) => 0.005 + 0.006 * smooth(0.0, -0.03, cuff(x, y)) * smooth(-0.14, -0.03, cuff(x, y));
    t.wrap({ where, out, colour, kind: 'jersey', hides: true });
    t.wrap({ where: (x, y, z, tag) => Math.min(where(x, y, z, tag), cuff(x, y)), out: 0.0095, colour: rib, kind: 'knit' });
  };

/** Trousers that hang from the knee and break over the boot. */
export const trousers =
  (colour: number, kind: ClothKind = 'twill', to = 0.075): Garment =>
  (t) => {
    t.wrap({
      where: (_x, y, _z, tag) => (tag === 'leg' || tag === 'sock' || tag === 'boot' ? Math.min(y - to, 0.8 - y) : -1),
      out: (_x, y) => 0.001 + 0.011 * smooth(0.8, 0.3, y) + 0.008 * smooth(0.3, 0.1, y),
      colour,
      kind,
      hides: true,
    });
  };
/** Rubber boots to under the knee, wide at the top. */
export const wellingtons =
  (colour: number, top = 0.375): Garment =>
  (t) => {
    t.wrap({
      where: (_x, y, _z, tag) => (tag === 'leg' || tag === 'sock' || tag === 'boot' ? Math.min(top - y, y - 0.06) : -1),
      out: (_x, y) => 0.004 + 0.011 * smooth(0.12, 0.3, y) + 0.006 * smooth(0.3, 0.37, y),
      colour,
      kind: 'plain',
      leather: true,
      hides: true,
    });
    t.wrap({
      where: (_x, y, _z, tag) => (tag === 'leg' ? Math.min(top - y, y - top + 0.018) : -1),
      out: 0.0235,
      colour: new THREE.Color(colour).multiplyScalar(0.7).getHex(),
      kind: 'plain',
      leather: true,
    });
  };
/** How high whatever is worn next to the skin comes, lower at the throat than behind. */
export const neckline = (z: number) => 1.437 - 0.3 * z;
/** The top of a shirt, so that cloth ends in a line. */
export const opening =
  (colour: number, kind: ClothKind = 'plain'): Garment =>
  (t) =>
    t.wrap({
      where: (x, y, z, tag) =>
        tag === 'body' || tag === 'collar' || tag === 'skin' ? Math.min(neckline(z) - y, y - 1.37, 0.125 - Math.abs(x)) : -1,
      // It goes into the cloth at its other edges, so that nobody sees them.
      out: (x, y) => lerp(-0.004, 0.0026, Math.min(smooth(1.37, 1.4, y), smooth(0.122, 0.095, Math.abs(x)))),
      colour,
      kind,
    });
/** Bib, braces and all. */
export const dungarees =
  (colour: number, buckle = 0xb59a5a): Garment =>
  (t) => {
    t.wrap({
      where: (x, y, z, tag) => {
        if (tag !== 'body' && tag !== 'leg' && tag !== 'collar') return -1;
        const ax = Math.abs(x);
        if (ax > 0.25) return -1;
        const waist = 1.02 - y;
        const bib =
          z > 0
            ? Math.min(0.104 - 0.12 * Math.max(0, y - 1.1) - ax, 1.272 - y)
            : Math.min(0.115 - 0.55 * Math.max(0, y - 1.03) - ax, 1.13 - y);
        const at = z > 0 ? 0.082 : lerp(0.03, 0.085, smooth(1.1, 1.36, y));
        const brace = y > 1.08 ? 0.0165 - Math.abs(ax - at) : -1;
        return Math.min(Math.max(waist, bib, brace), y - 0.8);
      },
      out: (_x, y) => 0.006 + 0.01 * smooth(1.04, 0.97, y),
      colour,
      kind: 'twill',
      narrow: 2,
    });
    t.wrap({
      where: (x, y, z, tag) => (tag === 'body' && z > 0 ? Math.min(0.056 - Math.abs(x), 1.238 - y, y - 1.13) : -1),
      out: 0.0095,
      colour,
      kind: 'twill',
    });
    for (const e of [1, -1]) t.button(0.082 * e, 1.262, 0.0085, 0.0105, buckle, true);
  };
/** A strip or a panel lying on the front, such as a tie or a bib apron. `half` is half its width at each height. */
export const panel =
  (colour: number, from: number, to: number, half: (y: number) => number, off: number, kind: ClothKind = 'plain'): Garment =>
  (t) =>
    t.wrap({
      where: (x, y, z, tag) =>
        z > 0 && (tag === 'body' || tag === 'collar' || tag === 'leg') ? Math.min(half(y) - Math.abs(x), from - y, y - to) : -1,
      out: off,
      colour,
      kind,
    });
/** The top of an apron: a bib, a tape from each corner up round the neck, and a band at the waist. */
export const bib =
  (colour: number, top: number, off: number): Garment =>
  (t) =>
    t.wrap({
      where: (x, y, z, tag) => {
        if (tag !== 'body' && tag !== 'leg' && tag !== 'collar') return -1;
        const ax = Math.abs(x);
        const waist = Math.min(1.045 - y, y - 0.988);
        if (z < 0) return waist;
        const chest = Math.min(0.112 - Math.max(0, y - 1.1) * 0.12 - ax, top - y, y - 0.988);
        const tape = y > top - 0.02 ? Math.min(0.0075 - Math.abs(ax - lerp(0.085, 0.068, smooth(top, 1.42, y))), y - top + 0.02) : -1;
        return Math.max(waist, chest, tape);
      },
      // The tape goes in under the collar.
      out: (_x, y) => lerp(off, 0.005, smooth(1.368, 1.392, y)),
      colour,
      kind: 'plain',
    });
/** An apron that wraps round and crosses in front, with no sleeves: one side lies over the other, and tape is sewn along every edge. */
export const crossover =
  (colour: number, tape: number, off: number): Garment =>
  (t) => {
    const inside = (x: number, y: number, z: number, tag: Tag) => {
      if (tag !== 'body' && tag !== 'leg' && tag !== 'collar') return -1;
      const ax = Math.abs(x);
      // Cut away at the arms and in a deep V at the throat.
      const arm = lerp(0.2, 0.104, smooth(1.12, 1.3, y)) - ax;
      const neck = z > 0 ? (ax - 0.05 - Math.max(0, y - 1.2) * 0.2) * 0.98 : 1.4 - y;
      return Math.min(arm, y < 1.2 ? 1 : neck, y - 0.95, 1.43 - y);
    };
    t.wrap({ where: inside, out: off, colour, kind: 'plain' });
    t.wrap({
      where: (x, y, z, tag) => Math.min(inside(x, y, z, tag), 0.009 - inside(x, y, z, tag)),
      out: off + 0.0015,
      colour: tape,
      kind: 'plain',
    });
    // The edge that lies on top, from one side of the V down to the other hip.
    t.wrap({
      where: (x, y, z, tag) =>
        z > 0 && tag !== 'sleeve'
          ? Math.min(0.0048 - Math.abs((x - 0.05 + (1.2 - y) * 0.85) * 0.76), 1.204 - y, y - 0.95, inside(x, y, z, tag))
          : -1,
      out: off + 0.0015,
      colour: tape,
      kind: 'plain',
    });
  };
/** A strip down the front that covers the buttons, on whatever coat is under it. */
export const fly =
  (colour: number, from: number, to: number, half: number): Garment =>
  (t) => {
    const over = t.over;
    t.wrap({
      where: (x, y, z, tag) =>
        z > 0 && (tag === 'body' || tag === 'collar' || tag === 'leg') ? Math.min(half - Math.abs(x - 0.006), from - y, y - to) : -1,
      // The free edge stands off a little.
      out: (x, y, z) => (over?.(x, y, z) ?? 0) + 0.0065 + 0.003 * smooth(half * 0.3, -half, x),
      narrow: true,
      colour,
      kind: 'oilskin',
    });
  };
export const collar =
  (o: Parameters<Tailor['collar']>[0]): Garment =>
  (t) =>
    t.collar(o);
/** How much higher a collar meets at the throat when it is buttoned. */
const SHUT = 0.02;
/** A tie, knotted by a man who has better things to do. `held` is how high up a buttoned coat closes over it. */
export const tie =
  (colour: number, to = 1.12, held?: number): Garment =>
  (t) => {
    panel(colour, 1.4, to, (y) => 0.0125 + (1.4 - y) * 0.055, 0.0075)(t);
    hangFrom(t.bone(KNOT.name), t.parts[t.parts.length - 1], held);
    t.tied = true;
    const at = t.on(0, 1.402);
    if (!at) return;
    // Up between the two points of the collar, a little out from the throat.
    at.p.y += SHUT + 0.005;
    // A wedge, wide at the top and pulled a little to one side, with the last turn lying across it.
    const g = new THREE.BoxGeometry(2, 2, 2, 8, 8, 3);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const half = lerp(0.0105, 0.0175, smooth(-1, 1, y)) * (1 - 0.1 * z * z);
      const swell = 0.0075 * Math.sqrt(1 - 0.72 * x * x) * (1 - 0.35 * y ** 4);
      const turn = 0.0012 * smooth(-0.1, 0.1, y + 0.45 * x + 0.35);
      p.setXYZ(
        i,
        x * half + 0.0012 * y,
        (y > 0 ? 0.0165 : 0.027) * y - 0.0025 * x * x * (y > 0 ? -1 : 1),
        z > 0 ? z * swell + turn : z * 0.004,
      );
    }
    g.computeVertexNormals();
    t.sew(g, at, 0.011, colour);
  };
/** The same shirt with its top button done, for a tie. `point` is shorter under a coat that closes high, or it comes out through it. */
export const buttoned = (colour: number, point = 0.022): Garment =>
  collar({ colour, kind: 'plain', open: 0.012, round: 0.05, tall: 0.036, fall: 0.036, point, out: 0.012, shut: SHUT });
/**
 * An open shirt collar, as everybody wore under wool. `over` lifts it over something thick, and `snug` is for a slim neck. With `above` it is
 * laid on the coat or the straps that were put on before it, that far above them. */
export const shirt = (colour: number, open = 0.32, over = 0, snug = 0, above?: number): Garment =>
  collar({
    colour,
    kind: 'plain',
    open,
    round: 0.058 + over * 0.4 - snug,
    tall: 0.03 + over - snug * 0.6,
    fall: 0.034,
    point: 0.026,
    out: 0.015 + over,
    above,
  });
/** Darning, or leather, where the elbows went. */
export const elbows =
  (colour: number, kind: ClothKind = 'knit', leather = false): Garment =>
  (t) =>
    t.wrap({
      where: (x, y, z, tag) => (tag === 'sleeve' ? 0.036 - Math.hypot(Math.abs(x) - 0.292, y - 1.112, z < 0 ? 0 : z) : -1),
      out: 0.003,
      colour,
      kind,
      leather,
    });
/** Pockets sewn on trousers: how many is up to her. */
export const patchPockets =
  (colour: number, at: [x: number, y: number][], wide = 0.075, deep = 0.09): Garment =>
  (t) => {
    for (const [px, py] of at)
      t.wrap({
        where: (x, y, _z, tag) =>
          tag === 'leg' && x * px > 0
            ? Math.min(
                wide / 2 - Math.abs(Math.atan2(_z, Math.abs(x) - 0.095) - Math.sign(1) * Math.abs(px)) * 0.09,
                deep / 2 - Math.abs(y - py),
              )
            : -1,
        out: (_x, y) => 0.005 + 0.011 * smooth(0.8, 0.3, y),
        colour,
        kind: 'twill',
      });
  };
/** The strap of a bag, from one shoulder across to the other hip. */
export const sling =
  (colour: number, off: number, side: 1 | -1 = 1, neck = 0.108): Garment =>
  (t) =>
    t.wrap({
      where: (x, y, z, tag) => {
        if (tag !== 'body' && tag !== 'leg' && !(tag === 'collar' && y > 1.3)) return -1;
        // It ends out of sight, a little way in under the collar.
        const collar = Math.hypot(x, z + 0.008) - neck + 3 * Math.max(0, 1.41 - y);
        return Math.min(0.0155 - Math.abs((x * side + 0.085) * 0.859 + (y - 1.447) * 0.512), y - 0.94, 0.21 - Math.abs(x), collar);
      },
      out: (_x, y) => off + 0.012 * smooth(1.02, 0.95, y),
      colour,
      kind: 'plain',
      leather: true,
      narrow: true,
    });
/** Twine tied round a coat: it goes straight across the gaps, as anything pulled tight does, and its two ends hang from the knot. */
export const twine =
  (colour: number, y: number, off: number): Garment =>
  (t) => {
    // The outline of the coat from above, with the hollows left out.
    const round: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++)
      for (const side of [1, -1] as const) {
        const at = t.on(lerp(-0.24, 0.24, i / 24), y, side);
        if (at) round.push(new THREE.Vector2(at.p.x + at.n.x * off, at.p.z + at.n.z * off));
      }
    if (round.length < 12) return;
    const N = 48;
    const ring = (lift: number, lean: number) =>
      Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        // As far out this way as the tightest line round everything goes.
        let r = 0.4;
        for (let k = -8; k <= 8; k++) {
          const b = a + k * 0.09;
          const far = Math.max(...round.map((p) => p.x * Math.sin(b) + p.y * Math.cos(b)));
          r = Math.min(r, far / Math.cos(b - a));
        }
        return new THREE.Vector3(s * r, y + lift + lean * s, c * r);
      });
    const front = t.on(0, y)!;
    const cord = (line: THREE.CatmullRomCurve3, bits: number) => {
      const g = new THREE.TubeGeometry(line, bits, 0.0034, 6, line.closed);
      t.sewAsItIs(g, front, colour);
    };
    cord(new THREE.CatmullRomCurve3(ring(0.004, 0.003), true), 96);
    cord(new THREE.CatmullRomCurve3(ring(-0.0035, -0.004), true), 96);
    const z = Math.max(...round.map((p) => p.y)) + 0.003;
    const knot = new THREE.SphereGeometry(1, 10, 8).scale(0.0095, 0.008, 0.0075).translate(0.012, y, z);
    t.sewAsItIs(knot, front, colour);
    for (const [x, long] of [
      [-0.004, 0.085],
      [0.03, 0.062],
    ])
      cord(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.012, y, z),
          new THREE.Vector3(lerp(0.012, x, 0.6), y - 0.012, z + 0.007),
          new THREE.Vector3(x, y - long * 0.55, z + 0.004),
          new THREE.Vector3(x + 0.004, y - long, z + 0.003),
        ]),
        10,
      );
  };
/** The ribbing a jumper ends in, over the waist of whatever is worn below it. */
export const welt =
  (colour: number, y0: number, y1: number, off: number): Garment =>
  (t) =>
    t.wrap({
      where: (_x, y, _z, tag) => (tag === 'body' || tag === 'leg' ? Math.min(y1 - y, y - y0) : -1),
      out: off,
      colour,
      kind: 'knit',
    });
/** A band right round: a belt, twine, or the ribbing at the top of a sock. */
export const band =
  (colour: number, y0: number, y1: number, off: number, tags: Tag[], leather = false, side = 0): Garment =>
  (t) =>
    t.wrap({
      where: (x, y, _z, tag) => (tags.includes(tag) && Math.abs(x) < 0.2 && (!side || x * side > 0) ? Math.min(y1 - y, y - y0) : -1),
      out: off,
      colour,
      kind: 'plain',
      leather,
    });
