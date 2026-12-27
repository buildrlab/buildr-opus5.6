import * as THREE from 'three';
import { NEAR_COMMON, NEAR_SHAPE, REACH, WALL_COMMON, WALL_PROJECT } from './stones';
import { shared } from './atmosphere';
import { ATM, LAND } from './glsl';
import { GRAIN } from './grain';
import { CELL, N } from './island';
import { lerp, type Rand } from './noise';

/** What a surface is made of; the shader paints each differently. */
export const enum Surf { Paint = 0, Stone = 1, Wash = 2, Wood = 3, Metal = 4, Slate = 5, Glow = 6, Pane = 7, Thatch = 8, Lime = 9, Turf = 10, Paper = 11, Holly = 12 }

export const rgb = (hex: number): [number, number, number] => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
type RGB = [number, number, number];

/**
 * Numbers on their way to the graphics chip. A plain list of them took twice the room, and a phone has little: the walls and
 * boulders of the island alone came to over two hundred megabytes, kept until the page was closed.
 */
class Floats {
  private a = new Float32Array(3072);
  length = 0;
  push(x: number, y?: number, z?: number): void {
    if (this.length + 3 > this.a.length) {
      const a = new Float32Array(Math.ceil(this.a.length * 1.6));
      a.set(this.a);
      this.a = a;
    }
    this.a[this.length++] = x;
    if (y !== undefined) this.a[this.length++] = y;
    if (z !== undefined) this.a[this.length++] = z;
  }
  set(i: number, x: number): void { this.a[i] = x; }
  /** All of them, `size` to a corner, and nothing kept. */
  take(size: number): THREE.BufferAttribute {
    const out = new THREE.BufferAttribute(this.a.slice(0, this.length), size);
    this.a = new Float32Array(3);
    this.length = 0;
    return out;
  }
}

/** How far each corner is from the middle of its stone, a byte each way, and nothing where there is no stone */
class Int8s {
  private a = new Int8Array(4096); length = 0; private any = false;
  push(heart: number[] | null, x: number, y: number, z: number): void {
    if (this.length + 4 > this.a.length) { const a = new Int8Array(Math.ceil(this.a.length * 1.6)); a.set(this.a); this.a = a; }
    if (heart) { const k = 127 / REACH, i = this.length; this.a[i] = Math.round((heart[0] - x) * k); this.a[i + 1] = Math.round((heart[1] - y) * k); this.a[i + 2] = Math.round((heart[2] - z) * k); this.a[i + 3] = -127; this.any = true; }
    this.length += 4;
  }
  take(): THREE.BufferAttribute | null { const out = this.any ? new THREE.BufferAttribute(this.a.slice(0, this.length), 4, true) : null; this.a = new Int8Array(4); this.length = 0; this.any = false; return out; }
}

/** How much of a stone's left, its right and its top has nothing against it, 0 to 1 */
export type Bare = [number, number, number];
/** The eight corners a field stone is cut from */
const SIDES = [[1, -0.52], [1, 0.52], [0.68, 1], [-0.62, 1], [-1, 0.52], [-1, -0.52], [-0.70, -1], [0.62, -1]];
/** How dark the side of a stone is, well in between its faces, for each of its eight sides. stones.ts has the same. */
/** And at the corner where that side meets the one before it: half way between the two, or the edge would be drawn with a ruler */
const cornerDark = (i: number, bare: Bare, cope: boolean) => (sideDark(i % 8, bare, cope) + sideDark((i + 7) % 8, bare, cope)) / 2;
const sideDark = (i: number, [left, right, above]: Bare, cope: boolean) => {
  const end = i === 0 || i === 1 || i === 7 ? right : i === 2 || i === 6 ? 0 : left, e = i === 2 ? above : i === 1 || i === 3 ? Math.max(end, above * 0.75) : end;
  return (cope && (i === 0 || i === 4) ? 0.62 : i === 2 ? 0.95 : 0.85) * (1 - e) + [0.08, 0.1, 0, 0.1, 0.08, 0.4, 0.4, 0.4][i] * e;
};

/** A stone of a wall before it is built: where it lies along the wall and how high, and all that it is made from */
type Laid = {
  s: number; half: number; y0: number; y1: number; /** the ground under it */ g: number; row: number; broken: boolean; along: [number, number]; size: [number, number, number, number, number, number];
  how: { turn: number; tilt: number; roll: number; shade: number; worn: boolean; lid: number }; jit: number; color: [number, number, number]; run: number[]; on: boolean; cope?: boolean;
};

/** The stones of one wall together: which of them rests on what, and what stands beside each. */
class Courses {
  private bins = new Map<number, Laid[]>(); private wide: number;
  constructor(private all: Laid[], private size: number) { this.wide = size * 2; for (const q of all) this.file(q); }
  add(q: Laid) { this.all.push(q); this.file(q); }
  private file(q: Laid) { const k = Math.floor(q.s / this.wide), l = this.bins.get(k); if (l) l.push(q); else this.bins.set(k, [q]); }
  /** Those still standing that may reach a place along the wall. None is wider than a bin, and none is moved by as much as one. */
  private *by(s: number) { const k = Math.floor(s / this.wide); for (let i = k - 1; i <= k + 1; i++) for (const q of this.bins.get(i) ?? []) if (q.on) yield q; }

  /** From the bottom up: a stone with nothing under it has fallen, one that hangs out too far is pushed back over what holds it, and one with air beneath it comes down on to the next. */
  settle(rh: number, spanned: (q: Laid) => boolean, bound: (q: Laid) => boolean) {
    for (const q of this.all) {
      if (!q.row || spanned(q)) continue;
      let lo = Infinity, hi = -Infinity, top = -Infinity; const a = q.s - q.half, b = q.s + q.half;
      for (const u of this.by(q.s)) {
        if (u.row >= q.row || u.y1 < q.y0 - rh * 1.5) continue;
        const from = Math.max(a, u.s - u.half * 0.86), to = Math.min(b, u.s + u.half * 0.86); if (to - from < 0.04) continue;
        lo = Math.min(lo, from); hi = Math.max(hi, to); if (to - from > q.half * 0.3) top = Math.max(top, u.y1);
      }
      const most = q.half * 0.26, left = lo - a - most, right = b - hi - most, by = left > 0 ? left : right > 0 ? -right : 0;
      if (hi >= lo && bound(q)) continue;
      if (hi >= lo && left > 0 && right > 0 && !q.broken) continue; // balanced on its middle, with neighbours to steady it
      if (hi < lo || (left > 0 && right > 0) || Math.abs(by) > q.half) { q.on = false; continue; }
      q.s += by; q.size[0] += q.along[0] * by; q.size[2] += q.along[1] * by;
      const gap = q.y0 - top; if (top > -Infinity && gap > (q.broken ? 0 : rh * 0.2)) { const down = gap + 0.02; q.y0 -= down; q.y1 -= down; q.size[1] -= down; }
    }
  }
  /** Whether the course under a coping stone is still there */
  holds(q: Laid, rh: number) { for (const u of this.by(q.s)) if (!u.cope && Math.abs(u.s - q.s) < u.half + 0.02 && u.y1 > q.y0 - rh * 0.9) return true; return false; }
  /** The lowest that the top of the wall comes between two places along it */
  least(from: number, to: number) {
    let low = Infinity;
    for (let s = from; s <= to; s += 0.1) { let top = -Infinity; for (const u of this.by(s)) if (!u.cope && Math.abs(u.s - s) < u.half) top = Math.max(top, u.y1); low = Math.min(low, top); }
    return low;
  }
  bare(q: Laid, rh: number): Bare {
    const near: Laid[] = []; for (const u of this.by(q.s)) if (u !== q) near.push(u);
    const free = (s: number, y: number) => (y > q.g + 0.02 || q.cope) && !near.some((u) => Math.abs(u.s - s) < u.half + 0.01 && y > u.y0 - 0.02 && y < u.y1 + 0.02), y0 = q.row ? q.y0 : Math.max(q.y0, q.g), tall = q.y1 - y0, out = q.half + this.size * 0.14;
    const end = (m: number) => [0.25, 0.5, 0.8].filter((k) => free(q.s + m * out, y0 + tall * k)).length / 3;
    return [end(-1), end(1), [-0.64, -0.32, 0, 0.32, 0.64].filter((k) => free(q.s + k * q.half, q.y1 + rh * 0.3)).length / 5];
  }
}

/**
 * Collects flat-shaded shapes into one mesh. Shapes are placed in a local frame
 * (x right, y up, z forward) set by `at`.
 */
export class Builder {
  private pos = new Floats();
  private nor = new Floats();
  private col = new Floats();
  private sur = new Floats();
  private edge = new Floats();
  /** Every rounded stone in it, for stones.ts to draw again near the eye, and the middle of the one being made */
  private stones = new Floats(); private hearts = new Int8s(); private heart: number[] | null = null;
  private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0;
  color: RGB = [1, 1, 1];
  surf: Surf = Surf.Stone;
  /** For Surf.Glow: which tower lights it (0..4) */
  glow = 0;
  /** Stone that moss hardly takes to: the shader reads it from the surface number */
  basalt = false;
  /** Stone that feet pass over: bare, with moss only where it is seldom stepped on */
  trodden = false;

  /** `coarse` for phones: fewer sides to a boulder, and stones without their worn tops */
  constructor(public r: Rand, readonly coarse = false) {}
  /** Does something with other dice, so that whatever is built after it stays where it was */
  borrow(r: Rand, fn: () => void) { const own = this.r; this.r = r; fn(); this.r = own; }

  get triangles() { return this.pos.length / 9; }

  at(x: number, y: number, z: number, yaw = 0) {
    this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(yaw); this.s = Math.sin(yaw);
    return this;
  }
  /** Round a fire that never goes out: beach cobbles rather than quarried stone, and wood that chars where it is dark */
  hearth = false;
  set(surf: Surf, hex: number) { this.surf = surf; this.color = rgb(hex); return this; }
  /** Local point to world */
  /** Height of its own frame above the sea */
  get height() { return this.oy; }
  world(x: number, z: number): [number, number] { return [this.ox + x * this.c + z * this.s, this.oz - x * this.s + z * this.c]; }

  private vert(p: number[], n: number[], shade: number, eu = 0, ev = 0) {
    this.edge.push(eu, ev);
    if (!this.coarse) this.hearts.push(this.heart, this.ox + p[0] * this.c + p[2] * this.s, this.oy + p[1], this.oz - p[0] * this.s + p[2] * this.c);
    this.pos.push(this.ox + p[0] * this.c + p[2] * this.s, this.oy + p[1], this.oz - p[0] * this.s + p[2] * this.c);
    this.nor.push(n[0] * this.c + n[2] * this.s, n[1], -n[0] * this.s + n[2] * this.c);
    this.col.push(this.color[0] * shade, this.color[1] * shade, this.color[2] * shade);
    this.sur.push(this.surf + (this.surf === Surf.Glow || this.surf === Surf.Pane ? this.glow * 0.1 : this.surf === Surf.Wood ? (this.hearth ? 0.03 : 0) : this.surf !== Surf.Stone ? 0 : this.hearth ? 0.04 : this.basalt ? 0.03 : this.trodden ? 0.01 : 0));
  }
  tri(a: number[], b: number[], c: number[], shade = 1, na?: number[], nb?: number[], nc?: number[]) {
    let n = na;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = 1 / (Math.hypot(x, y, z) || 1);
      n = [x * l, y * l, z * l];
    }
    this.vert(a, n, shade); this.vert(b, nb ?? n, shade); this.vert(c, nc ?? n, shade);
  }
  quad(a: number[], b: number[], c: number[], d: number[], shade = 1) { this.tri(a, b, c, shade); this.tri(a, c, d, shade); }

  /**
   * A window you can see into: the shader paints the room behind it. Corners run round from bottom left. `what` is whose sill it is:
   * 0 a jug of flowers, 1 Nóra's, 2 Delia's, 3 Ingrid's, 4 Gráinne's, 5 the post, 6 Sorcha and Tadhg's, 7 Packie's, 8 nobody's for sixty years.
   */
  pane(a: number[], b: number[], c: number[], d: number[], id: number, door = false, what = 0) {
    const hold = this.glow, x = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), y = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), z = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const l = 1 / (Math.hypot(x, y, z) || 1), n = [x * l, y * l, z * l], E = [[-1, -1], [1, -1], [1, 1], [-1, 1]], P = [a, b, c, d];
    this.set(Surf.Pane, 0x050505); this.glow = id;
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[i], n, 1, E[i][0] + (door ? 20 : 0), E[i][1] + what * 4); // twenty over marks the open top of a half-door, and every four up another house
    this.glow = hold;
  }

  /** One limewashed face, bottom left round to top left: it knows how far along it the corners are, for the shader to chip them. */
  limed(a: number[], b: number[], c: number[], d: number[], shade = 1) {
    const x = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), y = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), z = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const l = 1 / (Math.hypot(x, y, z) || 1), n = [x * l, y * l, z * l], P = [a, b, c, d], h = Math.hypot(b[0] - a[0], b[2] - a[2]) / 2;
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[i], n, shade, i === 1 || i === 2 ? h : -h, h);
  }

  /** Thatch laid over a rib: smooth across the slope, coordinates in metres along the ridge and down the roof. */
  thatch(rib: [number, number][], x0: number, x1: number, sag = 0.05) {
    const n = rib.length, nor = rib.map((_, i) => { const a = rib[Math.max(0, i - 1)], b = rib[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [0, (b[0] - a[0]) / l, -(b[1] - a[1]) / l]; });
    const S = 8, down = rib.map((p) => p[0]);
    for (let k = 0; k < S; k++) for (let i = 0; i < n - 1; i++) {
      const X = (q: number) => x0 + ((x1 - x0) * q) / S, Y = (q: number) => -sag * Math.sin((q / S) * Math.PI) + 0.02 * Math.sin(q * 5.1);
      const P = [[k, i], [k, i + 1], [k + 1, i + 1], [k, i], [k + 1, i + 1], [k + 1, i]];
      for (const [q, j] of P) this.vert([X(q), rib[j][1] + Y(q), rib[j][0]], nor[j], 1, X(q), Math.abs(down[j]) * 1.35);
    }
  }

  /** Flat patch of thatch lying on a roof: a fan about the first point. */
  straw(P: number[][], n: number[], shade = 1) {
    for (let k = 1; k < P.length - 1; k++) for (const p of [P[0], P[k], P[k + 1]]) this.vert(p, n, shade, p[0], Math.abs(p[2]) * 1.35);
  }

  /** A roll of straw along a line of local points, for the eaves and gable ends of a thatch. */
  roll(path: number[][], rad: number, seg = 7) {
    let run = 0;
    const ring = path.map((p, k) => {
      const a = path[Math.max(0, k - 1)], c = path[Math.min(path.length - 1, k + 1)], d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map((q) => q / l);
      const t = Math.abs(w[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
      let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]];
      const ul = Math.hypot(...u); u = u.map((q) => q / ul);
      const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
      if (k) run += Math.hypot(p[0] - path[k - 1][0], p[1] - path[k - 1][1], p[2] - path[k - 1][2]);
      const R = rad * (0.92 + this.r() * 0.16), at = run;
      return Array.from({ length: seg + 1 }, (_, i) => { const q = (i / seg) * 6.28319, n = [0, 1, 2].map((m) => u[m] * Math.cos(q) + v[m] * Math.sin(q)); return { p: [0, 1, 2].map((m) => p[m] + n[m] * R), n, a: at, b: (i / seg) * rad * 6.28 }; });
    });
    for (let k = 0; k < ring.length - 1; k++) for (let i = 0; i < seg; i++) for (const q of [ring[k][i], ring[k][i + 1], ring[k + 1][i + 1], ring[k][i], ring[k + 1][i + 1], ring[k + 1][i]]) this.vert(q.p, q.n, 1, q.a, q.b);
  }

  /** One face of a hand-cut stone: normals lean out at the corners so it shades as rounded, and the shader sinks its edges. */
  private face(P: number[][], c: number[], k: number[], shade: number, lean = 0.5) {
    const [a, b, , d] = k.map((i) => P[i]);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = 1 / (Math.hypot(x, y, z) || 1); x *= l; y *= l; z *= l;
    const N = k.map((i) => {
      const p = P[i], m = lean / (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) || 1);
      const nx = x + (p[0] - c[0]) * m, ny = y + (p[1] - c[1]) * m, nz = z + (p[2] - c[2]) * m, q = 1 / Math.hypot(nx, ny, nz);
      return [nx * q, ny * q, nz * q];
    });
    const q = lean > 0.6 ? 0.3 : 1, E = [[-q, -q], [q, -q], [q, q], [-q, q]]; // no sunk joint along a worn edge
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[k[i]], N[i], shade, E[i][0], E[i][1]);
  }

  /** Slice of the top of a column: the shader darkens the joint along the far side, b to c */
  cap(a: number[], b: number[], c: number[], na: number[], nb: number[], nc: number[], shade: number) {
    const unit = (n: number[]) => { const l = 1 / Math.hypot(n[0], n[1], n[2]); return [n[0] * l, n[1] * l, n[2] * l]; };
    this.vert(a, na, shade * 1.06); this.vert(b, unit(nb), shade * 0.94, 0.97, 0); this.vert(c, unit(nc), shade * 0.94, 0.97, 0);
  }
  /** One hewn face, bottom left round to top left, of a stone about `mid`; `cut` shows the joints above and below it */
  stone(a: number[], b: number[], c: number[], d: number[], mid: number[], shade: number, cut = true) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1); n = n.map((q) => q * l);
    const P = [a, b, c, d], e = cut ? 1 : 0.4, E = [[-1, -e], [1, -e], [1, e], [-1, e]];
    const N = P.map((p) => { const m = [p[0] - mid[0], 0, p[2] - mid[2]], k = 0.55 / (Math.hypot(m[0], m[2]) || 1), q = [n[0] + m[0] * k, n[1], n[2] + m[2] * k], t = 1 / Math.hypot(q[0], q[1], q[2]); return q.map((w) => w * t); });
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[i], N[i], shade, E[i][0], E[i][1]);
  }

  /**
   * One living leaf from a stalk at `o`, going out along `turn`. It leaves the ground at slope `from` and ends at `to` (radians up from level),
   * is hollowed by `cup` and crimped along its edge by `frill`. Smooth, paler along the rib, dark where it goes in under the others.
   */
  leaf(o: number[], turn: number, long: number, wide: number, from: number, to: number, cup = 0.3, frill = 0.1, seg = this.coarse ? 2 : 4) {
    const P: number[][][] = [], s = Math.sin(turn), c = Math.cos(turn), f = this.r() * 6.28; let u = 0, y = 0;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, a = from + (to - from) * t, w = wide * 0.5 * Math.sin(Math.PI * (0.10 + 0.78 * t ** 0.8)), row: number[][] = [];
      if (i) { u += (Math.cos(a) * long) / seg; y += (Math.sin(a) * long) / seg; }
      for (let j = 0; j <= seg; j++) {
        const q = (j / seg) * 2 - 1, up = cup * w * q * q + frill * w * Math.abs(q) * Math.sin(f + t * 9 + q * 4), U = u - Math.sin(a) * up, X = q * w;
        row.push([o[0] + s * U + c * X, o[1] + y + Math.cos(a) * up, o[2] + c * U - s * X]);
      }
      P.push(row);
    }
    const N = P.map((row, i) => row.map((_, j) => {
      const a = P[Math.max(0, i - 1)][j], b = P[Math.min(seg, i + 1)][j], d = row[Math.max(0, j - 1)], e = row[Math.min(seg, j + 1)];
      const A = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], B = [e[0] - d[0], e[1] - d[1], e[2] - d[2]], n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1);
      return n.map((k) => k * l);
    }));
    const lit = (i: number, j: number) => (0.42 + 0.62 * Math.min(1, (i / seg) * 1.5)) * (j * 2 === seg ? 1.28 : 1);
    for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) for (const [k, m] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) this.vert(P[k][m], N[k][m], lit(k, m));
  }

  /** Box centred on x,z with its base at y. jit moves the corners, tilt/turn rotate it. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, o: { jit?: number; turn?: number; tilt?: number; roll?: number; shade?: number; taper?: number; round?: boolean; worn?: boolean; lid?: number; bare?: Bare; run?: number[] } = {}) {
    const { jit = 0, turn = 0, tilt = 0, roll = 0, shade = 1, taper = 1 } = o; let drawn = 0; const r = o.run ? () => o.run![drawn++] : this.r;
    const ct = Math.cos(turn), st = Math.sin(turn), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    const P: number[][] = [];
    for (let k = 0; k < 8; k++) {
      const top = k & 2 ? 1 : 0, tp = top ? taper : 1;
      let px = (k & 1 ? 0.5 : -0.5) * w * tp + (r() - 0.5) * jit * w, py = top * h + (r() - 0.5) * jit * h, pz = (k & 4 ? 0.5 : -0.5) * d * tp + (r() - 0.5) * jit * d;
      [py, pz] = [py * cx - pz * sx, py * sx + pz * cx];
      [px, py] = [px * cz - py * sz, px * sz + py * cz];
      P.push([x + px * ct + pz * st, y + py, z - px * st + pz * ct]);
    }
    const mid = [0, 1, 2].map((i) => P.reduce((s, p) => s + p[i], 0) / 8);
    if (o.worn && !this.coarse) {
      // the top is worn down: its corners are cut back and it bulges a little between them
      const cut = Math.min(w, d, h * 1.4) * 0.24, T = [2, 3, 6, 7].map((k) => P[k]), m = [0, 1, 2].map((i) => (T[0][i] + T[1][i] + T[2][i] + T[3][i]) / 4), up = [0, 1, 2].map((i) => m[i] - (P[0][i] + P[1][i] + P[4][i] + P[5][i]) / 4), ul = Math.hypot(...up) || 1;
      for (const k of [2, 3, 6, 7]) {
        const p = P[k], dl = Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) || 1, inn = Math.min(0.5, (cut * 1.5) / dl) * (0.75 + r() * 0.5), dn = cut * (0.7 + r() * 0.6);
        P.push([0, 1, 2].map((i) => p[i] + (m[i] - p[i]) * inn + (up[i] / ul) * cut * 0.12));
        P[k] = [0, 1, 2].map((i) => p[i] + (m[i] - p[i]) * inn * 0.12 - (up[i] / ul) * dn);
      }
      // 8..11 sit inside 2, 3, 6, 7
      const g = (a: number, b: number, c: number, e: number) => this.face(P, mid, [a, b, c, e], shade, 0.9);
      g(6, 7, 11, 10); g(3, 2, 8, 9); g(7, 3, 9, 11); g(2, 6, 10, 8); g(10, 11, 9, 8);
      for (const [a, b, c, e] of [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2]]) this.face(P, mid, [a, b, c, e], shade);
      return;
    }
    const lid = o.lid ?? 1, f = (a: number, b: number, c: number, d: number, k = 1) => (o.round ? this.face(P, mid, [a, b, c, d], shade * k) : this.quad(P[a], P[b], P[c], P[d], shade * k));
    const [left, right, above] = o.bare ? o.bare.map((q) => 0.34 + 0.66 * q) : [lid, lid, lid];
    f(4, 5, 7, 6); f(1, 0, 2, 3); f(5, 1, 3, 7, right); f(0, 4, 6, 2, left); f(6, 7, 3, 2, above); f(0, 1, 5, 4, o.bare ? 0.12 : lid);
  }

  /**
   * A field stone that ice and weather have rounded, its base at y: a blunt eight-sided outline swelling to the middle of each face.
   * `lid` is 1 for one with nothing on it, which is worn round over the top.
   * `bare` is how much of its left, its right and its top has no stone against it: what is bare is in the light like any face, and what is not grows dark between the two.
   * `run` is the chance it is made from, if that has been drawn already.
   * It draws from the same run of chance as `box`, so that nothing built after it moves.
   */
  cobble(x: number, y: number, z: number, w: number, h: number, d: number, o: { turn?: number; roll?: number; tilt?: number; shade?: number; lid?: number; worn?: boolean; bare?: Bare; run?: number[] } = {}) {
    const { turn = 0, roll = 0, tilt = 0, shade = 1, lid = 1, bare = [1, 1, 1] } = o, [left, right, above] = bare, cope = h > w && lid === 1, R = o.run ?? Array.from({ length: o.worn ? 32 : 24 }, () => this.r());
    const ct = Math.cos(turn), st = Math.sin(turn), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    const go = (px: number, py: number, pz: number) => { [py, pz] = [py * cx - pz * sx, py * sx + pz * cx]; [px, py] = [px * cz - py * sz, px * sz + py * cz]; return [px * ct + pz * st, py, -px * st + pz * ct]; };
    const at = (v: number[]) => [x + v[0], y + v[1], z + v[2]], dirOf = (a: number, b: number, c: number) => { const v = go(a, b, c), l = 1 / (Math.hypot(v[0], v[1], v[2]) || 1); return v.map((q) => q * l); };
    // blunt corners, each cut back by its own amount
    const S = SIDES, ring = S.map(([u, v], i) => {
      const k = 1.04 - 0.24 * R[i], e = (R[i + 8] - 0.5) * 0.44;
      return [(u * k + (Math.abs(u) < 1 ? e : 0)) * w * 0.5, h * 0.5 + (v * k + (Math.abs(v) < 1 ? e : 0)) * h * 0.5];
    });
    // which way its face looks, in sixty-fourths of a half turn, so that the picture on it is drawn along it; -100 is seen from above
    const crown = lid === 1 || Math.max(left, right, above) > 0.25;
    this.keep(x, y, z, w, h, d, turn, roll, tilt, shade, lid, bare, cope, crown, R);
    const looks = (more: number) => { const a = (turn + Math.atan2(this.s, this.c) + more) / Math.PI; return -60 - (Math.round((a - Math.floor(a)) * 64) % 64) * 0.25; }, face = looks(0), end = looks(Math.PI / 2);
    const mx = (R[16] - 0.5) * 0.3 * w, my = h * (0.5 + (R[17] - 0.5) * 0.3), up = (k: number) => { const [u, v] = S[k], own = v > 0 ? 0.50 + 0.48 * above : 0.44; return Math.abs(u) < 1 ? own : Math.max(own, 0.44 + (v > 0 ? 0.50 : 0.34) * (u > 0 ? right : left)); };
    // one with the sky on it is rounded over from face to face, and the rim of its top is worn lower than its back
    const rims: { P: number[][]; N: number[][] }[] = [], frac = (v: number) => v - Math.floor(v);
    for (const m of [1, -1]) {
      const deep = d * (0.36 + 0.10 * R[18 + (m > 0 ? 0 : 1)]) * m, P = ring.map((p, i) => at(go(p[0], p[1] - (lid === 1 && S[i][1] > 0 ? h * 0.10 * S[i][1] : 0), deep * (0.86 + 0.28 * R[(i + 3) % 8]))));
      const N = ring.map((p) => dirOf((p[0] / w) * 1.5, ((p[1] - h * 0.5) / h) * 1.5, m * 0.75)), c = at(go(mx, my, deep + d * 0.09 * m)), cn = dirOf((R[20] - 0.5) * 0.4, (R[21] - 0.5) * 0.4, m);
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8, [a, b] = m > 0 ? [i, j] : [j, i];
        this.vert(c, cn, shade, face, 0); this.vert(P[a], N[a], shade, face, 1 - up(a)); this.vert(P[b], N[b], shade, face, 1 - up(b));
      }
      rims.push({ P, N });
    }
    const swell = crown ? [0.24, -0.20].map((k, n) => {
      const out = 1.03 + 0.07 * frac(R[4 + n] * 7.3);
      return { P: ring.map((q, i) => at(go(q[0] * out, h * 0.5 + (q[1] - h * 0.5) * (out + 0.06 * (frac(R[(i + n * 3) % 8] * 11.7) - 0.5)), d * (k + 0.09 * (frac(R[i] * 5.1 + n * 0.37) - 0.5))))), N: ring.map((q) => dirOf(q[0] / w, (q[1] - h * 0.5) / h, k * 0.35)) };
    }) : [], bands = [rims[0], ...swell, rims[1]];
    // round the sides, where only the joints show them; nothing sees underneath
    for (const i of [0, 1, 2, 3, 4, ...(left > 0.25 ? [5] : []), ...(right > 0.25 ? [7] : [])]) {
      const way = end; // the paint shader goes over to the picture from above by how steep it really is, along a ragged line
      const dims = [cornerDark(i, bare, cope), cornerDark(i + 1, bare, cope)], last = bands.length - 1; // light comes in a little way from the front and from the back
      const n = (i + 1) % 8;
      for (let k = 1; k < bands.length; k++) for (const [e, c] of [[k - 1, i], [k, i], [k, n], [k - 1, i], [k, n], [k - 1, n]]) { const dim = dims[c === i ? 0 : 1]; this.vert(bands[e].P[c], bands[e].N[c], shade, way, e && e < last ? dim : crown ? Math.min(dim, 0.5) : dim); }
    }
    this.heart = null;
  }
  /**
   * The same stone for a phone, for no more than a box would cost. Shut in on every side it is only its front and its back, and the paint shader rounds them
   * and darkens the joint; what shows against the sky has its corners cut and its sides closed. `thin` is for a wall with nothing dark in the heart of it: there every side is closed.
   */
  pebble(x: number, y: number, z: number, w: number, h: number, d: number, o: { turn: number; roll: number; tilt: number; shade: number; bare: Bare; run: number[]; cope?: boolean; thin?: boolean; /** ends of the wall, built up square of the straightest stones */ cheek?: [boolean, boolean] }) {
    const { turn, roll, tilt, shade, run: R, cope = false } = o, [left, right, above] = o.bare.map((q) => (q > 0.15 ? q : 0)), open = left + right + above > 0;
    const ct = Math.cos(turn), st = Math.sin(turn), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    const go = (px: number, py: number, pz: number) => { [py, pz] = [py * cx - pz * sx, py * sx + pz * cx]; [px, py] = [px * cz - py * sz, px * sz + py * cz]; return [px * ct + pz * st, py, -px * st + pz * ct]; };
    const S = open ? SIDES : [[1.02, -1.02], [1.02, 1.02], [-1.02, 1.02], [-1.02, -1.02]], n = S.length;
    const ring = S.map(([u, v], i) => { const k = open ? 1.05 - 0.17 * R[i] : 1 + 0.05 * R[i]; if (open && o.cheek?.[u > 0 ? 1 : 0]) { u = Math.sign(u) * (0.86 + 0.14 * Math.abs(u)); v = Math.sign(v) * (0.80 + 0.20 * Math.abs(v)); } return [u * k * w * 0.5, h * 0.5 + v * k * h * 0.5 - (above && v > 0 ? h * 0.08 * v : 0)]; });
    const looks = (more: number) => { const a = (turn + Math.atan2(this.s, this.c) + more) / Math.PI; return -60 - (Math.round((a - Math.floor(a)) * 64) % 64) * 0.25; };
    // how far across it each corner is, for the rounding: less where nothing stands against it, for there is no joint there to be dark
    const at = S.map(([u, v]) => [Math.max(-1, Math.min(1, u)) * (1 - 0.24 * (u > 0 ? right : left)), Math.max(-1, Math.min(1, v)) * (v > 0 ? 1 - 0.24 * above : 1)]);
    const P = [1, -1].map((m) => { const deep = d * (0.37 + 0.10 * R[m > 0 ? 18 : 19]) * m; return ring.map((q) => { const v = go(q[0], q[1], deep); return [x + v[0], y + v[1], z + v[2]]; }); });
    for (const m of [0, 1]) { const N = go(0, 0, m ? -1 : 1), e = m ? -1 : 1; for (let k = 1; k < n - 1; k++) for (const i of m ? [0, k + 1, k] : [0, k, k + 1]) this.vert(P[m][i], N, shade, 30 + at[i][0] * e, at[i][1]); }
    if (!open && !o.thin) return;
    const end = looks(Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const side = open ? i : [0, 2, 4, 6][i], e = side < 2 || side === 7 ? right : side === 2 || side === 6 ? 0 : left; if (side === 6 || (!o.thin && !(side === 2 ? above : side === 1 || side === 3 ? above || e : e))) continue;
      const j = (i + 1) % n, a = ring[i], b = ring[j], N = [1, -1].map((m) => [a, b].map((q) => go(q[0] / w, (q[1] - h * 0.5) / h, m * 0.42))), // at its edges it leans half way to the face it meets, so that the light runs round the corner
        up = go(b[1] - a[1], a[0] - b[0], 0)[1] / Math.hypot(b[0] - a[0], b[1] - a[1]), way = up > 0.72 ? -100 : end, // laid from above only where it lies fairly level: on a steep side that would draw one speck out into a plain patch
        dims = [side, side + 1].map((k) => Math.min(side === 2 && above ? 1 : 0.8, open ? cornerDark(k, [left, right, above], cope) : sideDark(side, [left, right, above], cope)));
      for (const [f, c] of [[0, i], [1, i], [1, j], [0, i], [1, j], [0, j]]) this.vert(P[f][c], N[f][c === i ? 0 : 1], shade, way, dims[c === i ? 0 : 1]);
    }
  }
  /** What a rounded stone was made from, in the order stones.ts reads it, unless it is too big for the wall to say where its middle is */
  private keep(x: number, y: number, z: number, w: number, h: number, d: number, turn: number, roll: number, tilt: number, shade: number, lid: number, bare: Bare, cope: boolean, crown: boolean, R: number[]) {
    if (Math.hypot(w * 1.2, h * 1.2, d * 1.1) / 2 > REACH) return;
    const a = turn + Math.atan2(this.s, this.c), q = a / Math.PI, face = Math.round((q - Math.floor(q)) * 64) % 64, H = h * 0.5, c = Math.cos(tilt), px = -H * c * Math.sin(roll), pz = H * Math.sin(tilt);
    const X = this.ox + x * this.c + z * this.s, Y = this.oy + y, Z = this.oz - x * this.s + z * this.c, S = this.stones, b = (i: number) => Math.round(R[i] * 255);
    this.heart = [X + px * Math.cos(a) + pz * Math.sin(a), Y + H * c * Math.cos(roll), Z - px * Math.sin(a) + pz * Math.cos(a)];
    S.push(X, Y, Z); S.push(this.surf + (this.hearth ? 0.04 : this.basalt ? 0.03 : this.trodden ? 0.01 : 0));
    S.push(a, roll, tilt); S.push(bare.reduce((n, q, i) => n + Math.round(q * 15) * 16 ** i, 0)); S.push(w, h, d); S.push(lid);
    S.push(this.color[0] * shade, this.color[1] * shade, this.color[2] * shade); S.push((cope ? 1 : 0) + (crown ? 2 : 0) + face * 4);
    for (let i = 0; i < 24; i += 3) S.push(b(i) + b(i + 1) * 256 + b(i + 2) * 65536);
  }

  /**
   * A field stone lying by itself, its base about y: split along a few planes long ago and worn round since, so that its faces run into one another.
   * Seen from every side, underneath too.
   */
  loose(x: number, y: number, z: number, w: number, h: number, d: number, o: { turn?: number; roll?: number; tilt?: number; shade?: number; /** one of many, half in the grass */ small?: boolean; /** chance of its own */ r?: Rand } = {}) {
    const { turn = 0, roll = 0, tilt = 0, shade = 1 } = o, r = o.r ?? this.r, seg = this.coarse ? (o.small ? 6 : 8) : o.small ? 11 : 16, rings = this.coarse ? (o.small ? 4 : 5) : o.small ? 7 : 10, soft = 9;
    // the planes it is split along, each its own distance from the middle: six for the sides of a block, not quite square, and some that take off its corners
    const cuts = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0.4], [-1, 0.9, 0.7], [0.8, 0.8, -1], [-0.7, -0.8, 0.9], [0.9, -0.5, -0.9]].map((q, i) => {
      const n = q.map((v) => v + (r() - 0.5) * 0.42), l = Math.hypot(n[0], n[1], n[2]); return { n: n.map((v) => v / l), at: i < 6 ? 0.92 + r() * 0.16 : 0.98 + r() * 0.26 };
    }), phase = r() * 6.283;
    const ct = Math.cos(turn), st = Math.sin(turn), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    const P: number[][][] = [];
    for (let j = 0; j <= rings; j++) { const a = (j / rings) * Math.PI, row: number[][] = []; for (let i = 0; i < seg; i++) {
      const b = (i / seg) * 6.2832 + phase, v = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
      let sum = 0; for (const c of cuts) { const q = (v[0] * c.n[0] + v[1] * c.n[1] + v[2] * c.n[2]) / c.at; if (q > 0) sum += q ** soft; }
      const k = sum ** (-1 / soft) * (1 + 0.025 * Math.sin(b * 3 + phase * 2 + a * 4)); // the nearest plane that way, blended with its neighbours
      let px = v[0] * k * w * 0.5, py = v[1] * k * h * 0.5, pz = v[2] * k * d * 0.5;
      [py, pz] = [py * cx - pz * sx, py * sx + pz * cx]; [px, py] = [px * cz - py * sz, px * sz + py * cz];
      row.push([x + px * ct + pz * st, y + h * 0.5 + py, z - px * st + pz * ct]);
    } P.push(row); }
    const N = P.map((row, j) => row.map((_, i) => {
      const q = row[(i + 1) % seg], l = row[(i + seg - 1) % seg], u = P[Math.max(0, j - 1)][i], v = P[Math.min(rings, j + 1)][i], A = [q[0] - l[0], q[1] - l[1], q[2] - l[2]], B = [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
      let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const c = [P[j][i][0] - x, P[j][i][1] - y - h * 0.5, P[j][i][2] - z];
      if (j === 0 || j === rings) n = c; const m = (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < 0 ? -1 : 1) / (Math.hypot(n[0], n[1], n[2]) || 1); return n.map((e) => e * m);
    }));
    // one colour all over: the picture on a stone is placed by its colour, and a shade that changed across it would draw that out into stripes
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const n = (i + 1) % seg;
      if (j) for (const [a, b] of [[j, i], [j, n], [j + 1, n]]) this.vert(P[a][b], N[a][b], shade);
      if (j < rings - 1) for (const [a, b] of [[j, i], [j + 1, n], [j + 1, i]]) this.vert(P[a][b], N[a][b], shade);
    }
  }

  /** A great undressed slab, lumpy below and weathered smooth above, rising by `up` metres in each metre along z */
  slab(x: number, y: number, z: number, w: number, h: number, d: number, up: number) {
    const r = this.r, n = 14, rings: [number, number][] = [[0.0, 0.02], [0.72, 0.0], [0.97, 0.26], [1.0, 0.55], [0.86, 0.9], [0.5, 1.06], [0.0, 1.12]];
    const lump = Array.from({ length: n }, (_, i) => 1 + 0.11 * Math.sin(i * 1.7 + 1) + (r() - 0.5) * 0.13), P = rings.map(([k, v], j) => lump.map((l, i) => {
      const a = (i / n) * 6.2832, c = Math.cos(a), s = Math.sin(a), sq = 1 / Math.pow(c ** 4 + s ** 4, 0.25), Z = s * sq * l * k * d;
      return [x + c * sq * l * k * w, y + v * h + Z * up + (j > 0 && j < 6 ? (r() - 0.5) * 0.05 : 0), z + Z];
    }));
    const N = P.map((row, j) => row.map((_, i) => {
      if (j === 0) return [0, -1, 0]; if (j === 6) return [0, 1, 0];
      const q = row[(i + 1) % n], l = row[(i + n - 1) % n], u = P[j + 1][i], v = P[j - 1][i], A = [q[0] - l[0], q[1] - l[1], q[2] - l[2]], B = [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
      const m = [B[1] * A[2] - B[2] * A[1], B[2] * A[0] - B[0] * A[2], B[0] * A[1] - B[1] * A[0]], t = 1 / (Math.hypot(m[0], m[1], m[2]) || 1); return [m[0] * t, m[1] * t, m[2] * t];
    }));
    for (let j = 0; j < 6; j++) for (let i = 0; i < n; i++) {
      const k = (i + 1) % n, sh = [0.55, 0.62, 0.85, 1, 1, 1, 1];
      if (j < 5) { this.vert(P[j][i], N[j][i], sh[j]); this.vert(P[j + 1][i], N[j + 1][i], sh[j + 1]); this.vert(P[j + 1][k], N[j + 1][k], sh[j + 1]); } else { this.vert(P[j][i], N[j][i], 1); this.vert(P[6][0], N[6][0], 1); this.vert(P[j][k], N[j][k], 1); }
      if (j && j < 5) { this.vert(P[j][i], N[j][i], sh[j]); this.vert(P[j + 1][k], N[j + 1][k], sh[j + 1]); this.vert(P[j][k], N[j][k], sh[j]); }
    }
  }

  /**
   * A chimney from y0 to y1: rubble under limewash, a course of slates standing proud, a cap of mortar sloped to shed the rain and
   * a clay pot in it. Soot blackens the top and runs down with the wet. Returns the height of the pot's mouth.
   */
  chimney(x: number, y0: number, y1: number, z: number, w: number, d: number, wall: Surf, wash: number, pots = 1): number {
    const r = this.r, rows = this.coarse ? 3 : 7, cols = this.coarse ? 2 : 5, H = y1 - y0, seed = r() * 40;
    const wob = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233 + seed) * 43758.5453; return v - Math.floor(v); };
    // black at the lip, streaked below it, and clean again an arm's length down
    const soot = (i: number, t: number) => { const down = (1 - t) * H, run = 0.34 + 0.8 * wob(i, 1) ** 1.3; return lerp(1, 0.07, Math.exp(-((down / run) ** 1.3)) * (0.75 + 0.25 * wob(i, 3))); };
    this.set(wall, wash);
    [[1, 0, w, d], [-1, 0, w, d], [0, 1, d, w], [0, -1, d, w]].forEach(([nx, nz, off, wide], side) => {
      const P = (c: number, t: number) => { const a = (c / cols - 0.5) * wide, out = off / 2 + (wob(c + side * 9, Math.round(t * rows) + 5) - 0.5) * 0.035 * (t > 0 && c > 0 && c < cols ? 1 : 0); return [x + nx * out - nz * a, y0 + H * t, z + nz * out + nx * a]; };
      for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) for (const [a, b] of [[c, j], [c + 1, j + 1], [c + 1, j], [c, j], [c, j + 1], [c + 1, j + 1]]) { const q = (a / cols - 0.5) * 0.5; this.vert(P(a, b / rows), [nx - nz * q, 0, nz + nx * q], soot(a + side * 9, b / rows) * (0.96 + 0.08 * wob(a, b))); }
    });
    this.set(Surf.Stone, 0x4d4a47); this.box(x, y1 - 0.02, z, w + 0.16, 0.07, d + 0.16, { jit: 0.03, round: true });
    this.set(Surf.Lime, 0x55504a); this.box(x, y1 + 0.05, z, w + 0.02, 0.13, d + 0.02, { taper: 0.55, jit: 0.04, round: true });
    const top = y1 + 0.13, seg = this.coarse ? 8 : 14, X0 = x, gap = Math.min(0.42, w * 0.44);
    for (let k = 0; k < pots; k++) {
      const px = X0 + (k - (pots - 1) / 2) * gap, tall = k ? 0.44 : 0.52, grime = r() * 6;
      this.set(Surf.Lime, k ? 0x9c7a5e : 0x93664e); // clay, matt and salt-stained
      this.lathe(px, z, [[0.165, top - 0.06], [0.155, top + 0.05], [0.125, top + tall * 0.62], [0.122, top + tall * 0.80], [0.158, top + tall * 0.86], [0.160, top + tall * 0.97], [0.146, top + tall], [0.112, top + tall], [0.108, top + tall * 0.55], [0, top + tall * 0.55]], seg,
        { shade: (y, a) => { const t = (y - top) / tall; return t > 0.985 ? 0.22 : t < 0.6 && t > 0.5 ? 0.45 : lerp(0.92, 0.26, Math.min(1, Math.max(0, (t - 0.35 - 0.22 * Math.sin(a * 2 + grime)) * 1.5))); } });
      // the inside, black
      this.set(Surf.Lime, 0x0b0a09); this.lathe(px, z, [[0.111, top + tall - 0.004], [0.106, top + tall * 0.56], [0, top + tall * 0.56]], seg);
    }
    return top + (pots > 1 ? 0.48 : 0.52);
  }

  /** Surface of revolution. prof: [radius, y] from bottom to top. Smooth round the axis. */
  lathe(x: number, z: number, prof: [number, number][], seg: number, o: { flat?: boolean; from?: number; to?: number; shade?: (y: number, a: number) => number; color?: (k: number) => number | null } = {}) {
    const a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2, keep = this.color;
    // Painted walls carry their own coordinates, metres round and up, joined at the back. 100 marks them for the shader.
    const wide = Math.max(...prof.map((p) => p[0])), around = (Math.max(1, Math.round((wide * 2 * Math.PI) / 0.85)) * 0.85) / (2 * Math.PI);
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1];
      const l = Math.hypot(r0 - r1, y1 - y0) || 1, ny = (r0 - r1) / l, nr = (y1 - y0) / l;
      const c = o.color?.(k);
      if (c != null) this.color = rgb(c);
      for (let i = 0; i < seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg, b = a0 + ((a1 - a0) * (i + 1)) / seg;
        const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
        const p = [x + sa * r0, y0, z + ca * r0], q = [x + sb * r0, y0, z + cb * r0], u = [x + sb * r1, y1, z + cb * r1], v = [x + sa * r1, y1, z + ca * r1];
        const sh = o.shade ? o.shade((y0 + y1) / 2, (a + b) / 2) : 1;
        if (o.flat) { this.quad(p, q, u, v, sh); continue; }
        const na = [sa * nr, ny, ca * nr], nb = [sb * nr, ny, cb * nr], from = this.edge.length;
        if (r0 > 1e-3) this.tri(p, q, u, sh, na, nb, nb);
        if (r1 > 1e-3) this.tri(p, u, v, sh, na, nb, na);
        if (this.surf !== Surf.Wash) continue;
        const turn = (a + b) / 2 > Math.PI ? 2 * Math.PI : 0, A = 100 + (a - turn) * around, B = 100 + (b - turn) * around;
        const uv = [...(r0 > 1e-3 ? [A, y0, B, y0, B, y1] : []), ...(r1 > 1e-3 ? [A, y0, B, y1, A, y1] : [])];
        uv.forEach((q, m) => this.edge.set(from + m, q));
      }
      this.color = keep;
    }
  }

  /** Round bar between two points. */
  bar(a: number[], b: number[], rad: number, seg = 5, rad2 = rad) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1;
    const w = [d[0] / l, d[1] / l, d[2] / l], t = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]];
    const ul = Math.hypot(u[0], u[1], u[2]); u = u.map((q) => q / ul);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const N = (k: number) => { const q = (k / seg) * Math.PI * 2, x = Math.cos(q), y = Math.sin(q); return [u[0] * x + v[0] * y, u[1] * x + v[1] * y, u[2] * x + v[2] * y]; };
    const P = (c: number[], n: number[], r: number) => [c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r];
    for (let k = 0; k < seg; k++) {
      const m = N(k), n = N(k + 1), p = P(a, m, rad), q = P(a, n, rad), e = P(b, n, rad2), f = P(b, m, rad2);
      if (seg < 6) { this.quad(p, q, e, f); continue; } // sawn square, or too thin to see
      this.tri(p, q, e, 1, m, n, n); this.tri(p, e, f, 1, m, n, m);
      if (rad > 0.03) this.tri(a, q, p, 0.9);
      if (rad2 > 0.03) this.tri(b, f, e, 0.9);
    }
  }

  /** Rope through a line of local points. The paint shader draws the strands: x runs round it from 10, and y along it in metres. */
  cord(path: number[][], rad: number, seg = 5) {
    let run = 0;
    const ring = path.map((p, k) => {
      const a = path[Math.max(0, k - 1)], c = path[Math.min(path.length - 1, k + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) || 1, w = [0, 1, 2].map((m) => (c[m] - a[m]) / l);
      const t = Math.abs(w[0]) > 0.7 ? [0, 0, 1] : [1, 0, 0];
      let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]]; const ul = Math.hypot(u[0], u[1], u[2]) || 1; u = u.map((q) => q / ul);
      const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
      if (k) run += Math.hypot(p[0] - path[k - 1][0], p[1] - path[k - 1][1], p[2] - path[k - 1][2]);
      const at = run;
      return Array.from({ length: seg + 1 }, (_, i) => { const q = (i / seg) * 6.28319, n = [0, 1, 2].map((m) => u[m] * Math.cos(q) + v[m] * Math.sin(q)); return { p: [0, 1, 2].map((m) => p[m] + n[m] * rad), n, x: 10 + i / seg, y: at }; });
    });
    for (let k = 0; k < ring.length - 1; k++) for (let i = 0; i < seg; i++) for (const q of [ring[k][i], ring[k][i + 1], ring[k + 1][i + 1], ring[k][i], ring[k + 1][i + 1], ring[k + 1][i]]) this.vert(q.p, q.n, 1, q.x, q.y);
  }

  /** A bough through a line of local points, one skin from end to end: knotted, ridged along the grain, and broken off at both ends. `tint` darkens it along its length. */
  limb(path: number[][], radius: (t: number) => number, seg = 9, tint: (t: number, q: number) => number = () => 1) {
    const r = this.r, last = path.length - 1, ridge = [r() * 6, r() * 6, r() * 6];
    const P: number[][][] = [], N: number[][][] = [];
    let u = [1, 0, 0];
    path.forEach((p, k) => {
      const a = path[Math.max(0, k - 1)], c = path[Math.min(last, k + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) || 1, w = [0, 1, 2].map((m) => (c[m] - a[m]) / l);
      if (!k && Math.abs(w[0]) > 0.8) u = [0, 0, 1];
      // carried along from ring to ring, so the grain doesn't twist
      const off = u[0] * w[0] + u[1] * w[1] + u[2] * w[2]; u = u.map((q, m) => q - w[m] * off); const ul = Math.hypot(u[0], u[1], u[2]); u = u.map((q) => q / ul);
      const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], t = k / last, R = radius(t), end = k === 0 || k === last;
      const row: number[][] = [], nor: number[][] = [];
      for (let i = 0; i < seg; i++) {
        const q = (i / seg) * Math.PI * 2, x = Math.cos(q), y = Math.sin(q), n = [0, 1, 2].map((m) => u[m] * x + v[m] * y);
        const k2 = 1 + 0.10 * Math.sin(q * 3 + ridge[0]) + 0.05 * Math.sin(q * 5 + ridge[1] + t * 3) + 0.07 * Math.sin(t * 17 + ridge[2] + q) * (end ? 0 : 1);
        const torn = end ? (r() - 0.5) * R * 0.7 : 0;
        row.push([0, 1, 2].map((m) => p[m] + n[m] * R * k2 + w[m] * torn));
        nor.push(n);
      }
      P.push(row); N.push(nor);
    });
    const run = [0]; for (let k = 1; k <= last; k++) run.push(run[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1], path[k][2] - path[k - 1][2]));
    const from = this.edge.length, girth = 6.283 * radius(0.3), lay: number[] = [];
    for (let k = 0; k < last; k++) for (let i = 0; i < seg; i++) {
      const u0 = 100 + (i / seg) * girth, u1 = 100 + ((i + 1) / seg) * girth, v0 = run[k] + ridge[0], v1 = run[k + 1] + ridge[0]; lay.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      const n = (i + 1) % seg, A = tint(k / last, i / seg), B = tint((k + 1) / last, i / seg), g = 0.9 + 0.2 * Math.abs(Math.sin(i * 2.7 + ridge[0]));
      this.vert(P[k][i], N[k][i], A * g); this.vert(P[k][n], N[k][n], A * g); this.vert(P[k + 1][n], N[k + 1][n], B * g);
      this.vert(P[k][i], N[k][i], A * g); this.vert(P[k + 1][n], N[k + 1][n], B * g); this.vert(P[k + 1][i], N[k + 1][i], B * g);
    }
    if (this.surf === Surf.Wood) lay.forEach((q, m) => this.edge.set(from + m, q)); // grain runs along it, whichever way it lies
    for (const k of [0, last]) for (let i = 0; i < seg; i++) { const n = (i + 1) % seg; this.tri(path[k], P[k][k ? i : n], P[k][k ? n : i], tint(k / last, 0) * (0.80 + 0.05 * (i % 3))); }
  }

  /**
   * Dry stone wall along a line of local points, laid stone by stone.
   * ground gives local ground height; top(t) scales the height along the wall (ruined gaps).
   */
  wall(pts: [number, number][], height: number, thick: number, o: { size?: number; ground?: (x: number, z: number) => number; top?: (t: number, x: number, z: number) => number; hole?: (t: number, y: number, s: number) => boolean; cope?: boolean; trim?: boolean } = {}) {
    const r = this.r, size = o.size ?? 0.36, base = this.color, laid: Laid[] = [], draw = (n: number) => Array.from({ length: n }, () => r());
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const rows = Math.max(1, Math.round(height / (size * 0.62))), rh = height / rows;
    for (let row = 0; row < rows; row++) {
      let s = row % 2 ? -size * 0.5 : 0;
      while (s < total) {
        let w = size * (0.7 + r() * 0.8), m = Math.min(Math.max(s + w / 2, 0), total);
        s += w * 0.97;
        if (o.trim && o.hole && !o.hole(m / total, row * rh + rh / 2, m)) {
          // a stone beside a small window is cut to the edge of it, or a big one would lie across the half of it
          let lo = m, hi = m; const at = (q: number) => o.hole!(q / total, row * rh + rh / 2, q);
          while (lo > m - w / 2 && !at(lo - 0.02)) lo -= 0.02;
          while (hi < m + w / 2 && !at(hi + 0.02)) hi += 0.02;
          if (hi - lo < w - 0.05) { w = Math.max(hi - lo, 0.08); m = (lo + hi) / 2; }
        }
        let q = m, i = 1, l = 0;
        for (; i < pts.length; i++) {
          l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          if (q <= l || i === pts.length - 1) break;
          q -= l;
        }
        const a = pts[i - 1], b = pts[i], u = l ? q / l : 0, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u;
        const t = m / total, y = row * rh, lim = height * (o.top ? o.top(t, x, z) : 1);
        if (y > lim - rh * 0.4) continue;
        if (o.hole?.(t, y + rh / 2, m)) continue;
        const g = o.ground ? o.ground(x, z) : 0, turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        const sh = 0.66 + r() * 0.5, warm = (r() - 0.5) * 0.12;
        this.color = [base[0] * (1 + warm), base[1], base[2] * (1 - warm)];
        const narrow = 1 - 0.22 * (y / Math.max(height, 1.4));
        // where the wall has come down, what is left on top has settled anyhow: no two level, some gone
        const broken = !!o.cope && y + rh > lim - rh * 0.4 && lim < height * 0.92, luck = (k: number) => { const v = Math.sin((x * 12.9898 + z * 78.233) * k) * 43758.5453; return v - Math.floor(v); };
        const airy = o.cope && !broken, proud = airy ? (luck(9) - 0.5) * 0.11 : 0; // a field wall is one stone thick for much of its height: no two stand level, and the sky shows between them
        const deep = thick * narrow * (0.86 + r() * 0.26), yaw = turn + (r() - 0.5) * 0.07;
        if (broken && luck(1) < (row ? 0.22 : 0.3)) continue;
        const slump = broken ? 0.62 + 0.62 * luck(2) : 1;
        const open = y + rh > lim - rh * 0.4, how = { turn: yaw + (broken ? (luck(5) - 0.5) * 0.7 : 0), tilt: broken ? (luck(6) - 0.5) * 0.28 : 0, roll: broken ? (luck(7) - 0.5) * 0.34 : 0, shade: airy ? sh * (0.8 + 0.4 * luck(11)) : sh, worn: broken || (!o.cope && y + rh > lim - rh * 0.4), lid: open ? 1 : 0.12 };
        const size3: [number, number, number, number, number, number] = [x + Math.sin(turn) * proud, g + y - (row === 0 ? 0.25 + (broken ? 0.16 * luck(8) : 0) : broken ? 0.04 : 0), z + Math.cos(turn) * proud, w * (broken ? 0.72 + 0.34 * luck(3) : airy ? 1.0 : 1.08), rh * (airy ? 0.93 + 0.17 * luck(10) : 1.1) * slump + (row === 0 ? 0.25 : 0), deep * (broken ? 0.7 + 0.3 * luck(4) : 1)];
        if (!this.coarse && !broken) { const big = 0.84 + 0.44 * luck(12); size3[1] += rh * 0.16 * (luck(13) - 0.5); size3[4] *= big; } // no two the same height, so no course runs true
        laid.push({ s: m, half: size3[3] * 0.48, y0: size3[1], y1: size3[1] + size3[4] * 0.95, g, row, broken, along: [Math.cos(turn), -Math.sin(turn)], size: size3, how, jit: broken ? 0.3 : airy ? 0.2 : 0.16, color: this.color, run: draw(how.worn && !this.coarse ? 32 : 24), on: true });
      }
    }
    // where a wall ends whole, every other course reaches out past it, to bind with whatever it meets there
    const whole = [0, total].map((s) => { const p = pts[s ? pts.length - 1 : 0]; return !o.top || o.top(s ? 1 : 0, p[0], p[1]) >= 0.75; }), wall = new Courses(laid, size), bound = (q: Laid) => !q.broken && ((whole[0] && q.s < q.half * 1.7) || (whole[1] && q.s > total - q.half * 1.7)), under = (q: Laid) => !!o.hole && [-0.8, 0, 0.8].some((k) => o.hole!((q.s + k * q.half) / total, q.y0 - q.g - rh * 0.4, q.s + k * q.half));
    wall.settle(rh, under, bound);
    if (!o.hole) {
      // the heart of it: what shows between the stones low down is the dark, not the field beyond
      const G = (x: number, z: number) => (o.ground ? o.ground(x, z) : 0); let s0 = 0;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / (o.top && !this.coarse ? 0.8 : 1.6))), side = [-(bz - az) / l, 0, (bx - ax) / l], way = (Math.atan2(side[0], side[2]) + Math.atan2(this.s, this.c)) / Math.PI, looks = -60 - (Math.round((way - Math.floor(way)) * 64) % 64) * 0.25;
        for (let k = 0; k < n; k++) {
          const P = [k / n, (k + 1) / n].map((u) => { const x = ax + (bx - ax) * u, z = az + (bz - az) * u; return { x, z, g: G(x, z), t: height * (o.top ? o.top((s0 + l * u) / total, x, z) : 1) - rh * (this.coarse ? 1 : 1.5) }; }), [p, q] = P;
          // it stops well under the lowest stone left along here, or it would stand up black against the sky
          const full = wall.least(Math.max(s0 + (l * k) / n - 0.1, size * 0.3), Math.min(s0 + (l * (k + 1)) / n + 0.1, total - size * 0.3)) - rh * (this.coarse ? 0.45 : 0.75); p.t = Math.min(p.t, full - p.g); q.t = Math.min(q.t, full - q.g);
          if (p.t < 0.05 || q.t < 0.05) continue;
          for (const m of [1, -1]) { const N = side.map((v) => v * m), ox = N[0] * thick * 0.19, oz = N[2] * thick * 0.19, V = [[p.x + ox, p.g - 0.1, p.z + oz], [q.x + ox, q.g - 0.1, q.z + oz], [q.x + ox, q.g + q.t, q.z + oz], [p.x + ox, p.g + p.t, p.z + oz]]; for (const j of m > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) this.vert(V[j], N, 1, looks, 2); }
        }
        s0 += l;
      }
    }
    if (o.cope) {
      // a row of stones on edge along the top
      for (let s = 0; s < total; s += size * 0.42) {
        let q = s, i = 1, l = 0;
        for (; i < pts.length; i++) { l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (q <= l || i === pts.length - 1) break; q -= l; }
        const a = pts[i - 1], b = pts[i], u = l ? q / l : 0, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, t = s / total;
        // none where the stones under it have come away, or it would hang in the air
        const lim = o.top ? Math.min(o.top(t, x, z), o.top(Math.max(0, t - (size * 0.8) / total), x, z), o.top(Math.min(1, t + (size * 0.8) / total), x, z)) : 1;
        if (lim < 0.92 || o.hole?.(t, height, s)) continue;
        this.color = base;
        const tall = size * (0.5 + r() * 0.35), how = { turn: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), roll: (r() - 0.5) * 0.5, shade: 0.7 + r() * 0.5, worn: true }, foot = (o.ground ? o.ground(x, z) : 0) + height * 0.97;
        const run = draw(this.coarse ? 24 : 32), item: Laid = { s, half: size * 0.25, y0: foot - tall * 0.08, y1: foot + tall * 0.9, g: 0, row: rows, broken: false, along: [1, 0], size: this.coarse ? [x, foot - tall * 0.08, z, size * 0.52, tall * 1.08, thick * 0.95] : [x, foot - tall * 0.08, z, size * 0.50, tall * 1.08, thick * 1.0], how: { ...how, roll: how.roll * (this.coarse ? 0.6 : 1), tilt: 0, lid: 1 }, jit: 0.22, color: base, run, on: true, cope: true };
        if (wall.holds(item, rh)) wall.add(item);
      }
    }
    for (const q of laid) {
      if (!q.on) continue;
      this.color = q.color; const bare = wall.bare(q, rh);
      if (this.coarse) { this.pebble(...q.size, { ...q.how, bare, run: q.run, cope: q.cope, cheek: [whole[0] && q.s < q.half * 1.7 && !q.cope, whole[1] && q.s > total - q.half * 1.7 && !q.cope], thin: !!o.hole || (!q.cope && (q.broken || !!o.top && (bare[0] + bare[1] + bare[2] > 0 || q.y1 - q.g > (o.top(q.s / total, q.size[0], q.size[2]) * height - rh * 1.4)))) }); continue; }
      const open = q.how.lid === 1 || bare[2] >= 0.5; if (open && !q.cope) bare[2] = Math.max(bare[2], 0.7);
      this.cobble(...q.size, { ...q.how, lid: open ? 1 : 0.12, bare, run: q.run });
    }
    this.color = base;
  }

  /** A weathered boulder: bulges and worn ledges, rounded shading, dark where it beds into the ground. */
  /** `seat` wears the top of it nearly level at that height; `close` is for one the camera comes right up to. */
  rock(x: number, y: number, z: number, w: number, h: number, d: number, shade = 1, { seat = Infinity, close = false } = {}) {
    const r = this.r, big = Math.min(1, w / 1.6), huge = Math.max(0, Math.min(1, w - 1.1)), fine = (this.coarse ? 0.6 : 1) * (close ? 1.9 : 1), seg = Math.round((7 + 7 * big + 5 * huge) * fine), rings = Math.round((4 + 4 * big + 2 * huge) * fine), turn = r() * 6.28;
    const f = [r() * 6, r() * 6, r() * 6, r() * 6], cut = [r() * 6.28, r() * 6.28], P: number[][][] = [], N: number[][][] = [];
    for (let j = 0; j <= rings; j++) {
      const a = (j / rings) * Math.PI * 0.64, row: number[][] = [];
      for (let i = 0; i < seg; i++) {
        const b = (i / seg) * Math.PI * 2 + turn;
        let k = 1 + 0.13 * Math.sin(b * 2 + f[0] + a) + 0.08 * Math.sin(b * 3 + f[1] - a * 2) + 0.05 * Math.sin(a * 7 + f[2] + b) + (r() - 0.5) * 0.07 * (1 - 0.85 * big);
        // two broad faces where frost split it, and on a big one more, at every slant
        for (const c of cut) { const q = Math.cos(b - c) * Math.sin(a); if (q > 0.62) k *= 0.62 / q * 0.6 + 0.4; }
        if (big > 0.35) for (let e = 0; e < 7; e++) {
          const u = f[e & 3] * (1.7 + e) + e * 2.4, v = 0.35 + 0.95 * ((f[(e + 1) & 3] * (3.1 + e)) % 1), q = Math.sin(a) * Math.sin(v) * Math.cos(b - u) + Math.cos(a) * Math.cos(v), lim = 0.80 + 0.10 * ((f[(e + 2) & 3] * 5.3) % 1);
          if (q * k > lim) k = lerp(k, lim / q, 0.86);
        }
        row.push([x + Math.sin(a) * Math.cos(b) * w * 0.55 * k, y + (Math.cos(a) * 0.75 * (big > 0.35 ? 0.35 + 0.65 * k : 1) + 0.18) * h * (0.96 + 0.09 * Math.sin(b * 2 + f[3]) * Math.sin(a)), z + Math.sin(a) * Math.sin(b) * d * 0.55 * k]);
      }
      for (const p of row) if (p[1] > seat) p[1] = seat + (p[1] - seat) * 0.16;
      P.push(row);
    }
    // the crown is one point, or the noise tears a hole there
    const crown = P[0].reduce((s, p) => s + p[1], 0) / seg;
    for (const p of P[0]) p[1] = crown;
    const cy = y + h * 0.2;
    for (let j = 0; j <= rings; j++) N.push(P[j].map((p, i) => {
      if (!j) return [0, 1, 0];
      // slope from the neighbours, softened toward a ball
      const l = P[j][(i + seg - 1) % seg], q = P[j][(i + 1) % seg], u = P[Math.max(0, j - 1)][i], v = P[Math.min(rings, j + 1)][i];
      const A = [q[0] - l[0], q[1] - l[1], q[2] - l[2]], B = [v[0] - u[0], v[1] - u[1], v[2] - u[2]];
      let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
      const o = [p[0] - x, p[1] - cy, p[2] - z], s = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0 ? -1 : 1, m = s / (Math.hypot(n[0], n[1], n[2]) || 1), e = (0.35 + 0.35 * big) / (Math.hypot(o[0], o[1], o[2]) || 1);
      n = [n[0] * m + o[0] * e, n[1] * m + o[1] * e, n[2] * m + o[2] * e];
      const t = 1 / (Math.hypot(n[0], n[1], n[2]) || 1);
      return [n[0] * t, n[1] * t, n[2] * t];
    }));
    for (let i = 0; i < seg; i++) {
      const n = (i + 1) % seg;
      for (let j = 0; j < rings; j++) {
        const s = shade * (0.94 + r() * 0.12), lo = (q: number) => s * (0.55 + 0.45 * Math.min(1, ((rings - q) / rings) * 2.2));
        if (j) { this.vert(P[j][i], N[j][i], lo(j)); this.vert(P[j][n], N[j][n], lo(j)); this.vert(P[j + 1][n], N[j + 1][n], lo(j + 1)); }
        this.vert(P[j][i], N[j][i], lo(j)); this.vert(P[j + 1][n], N[j + 1][n], lo(j + 1)); this.vert(P[j + 1][i], N[j + 1][i], lo(j + 1));
      }
    }
  }

  /** What has been built so far, handed over: the builder starts again from nothing. */
  mesh(mat: THREE.Material, shadows: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos.take(3));
    g.setAttribute('normal', this.nor.take(3));
    g.setAttribute('color', this.col.take(3));
    g.setAttribute('aSurf', this.sur.take(1));
    g.setAttribute('aEdge', this.edge.take(2));
    const hearts = this.hearts.take(); if (hearts) { g.setAttribute('aHeart', hearts); g.userData.stones = this.stones.take(1).array; }
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadows; m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
}

/** One painted material for everything built by hand. uGlow: brightness of each tower's lit windows. */
/** Houses whose Christmas candle may still be waiting to be lit: x, z, and 0 dark .. 1 lit. */
/** The landward end of the pier, where sand blows over the paving: its x and z, and the way it runs out */
export const quayEnd = { value: new THREE.Vector4(1e6, 1e6, 0, 1) };
export const sills = { value: [0, 1, 2].map(() => new THREE.Vector3(1e6, 1e6, 1)) };

/** `near`: where the wall leaves its stones to stones.ts. With `table` it is the material of those stones themselves. */
export function makeBuiltMaterial(uGlow: { value: number[] }, uHome: { value: number[] }, near: { value: THREE.Vector4 } = { value: new THREE.Vector4(0, 0, 0, 0) }, table?: THREE.Texture): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => (table ? 'built near' : 'built');
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = uGlow;
    s.uniforms.uHome = uHome;
    s.uniforms.uSills = sills;
    s.uniforms.uQuay = quayEnd;
    s.uniforms.uNear = near;
    if (table) {
      s.uniforms.tStones = { value: table };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vEdge; varying float vSurf; varying vec3 vWP, vWN;\n${NEAR_COMMON}`)
        .replace('#include <color_vertex>', `${NEAR_SHAPE}\nvColor = vec4(kHue, 1.0); vSurf = kSurf; vEdge = kEdge; vWP = kAt; vWN = objectNormal;`)
        .replace('#include <beginnormal_vertex>', '')
        .replace('#include <begin_vertex>', 'vec3 transformed = kAt;')
        .replace('#include <shadowmap_vertex>', 'worldPosition.xyz += objectNormal * 0.05;\n#include <shadowmap_vertex>'); // what throws the shadow is still the wall's own stone, a little proud of this one in places
    } else s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aSurf; attribute vec2 aEdge; varying vec2 vEdge; varying float vSurf; varying vec3 vWP, vWN;\n${WALL_COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vEdge = aEdge; vWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = mat3(modelMatrix) * normal;')
      .replace('#include <project_vertex>', WALL_PROJECT);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vEdge; varying float vSurf; varying vec3 vWP, vWN; uniform float uGlow[10]; uniform float uHome[5]; uniform vec3 uSills[3]; uniform vec4 uQuay;\n${ATM}\n${LAND}\n${GRAIN}
        uniform sampler2D tHeight; float skTile = 0.5; vec2 roofAt = vec2(0.0); vec3 skDent, skTan = vec3(1.0, 0.0, 0.0);
        /** How a slope along and up a face leans in the world: from above there is no along */
        vec3 lvlDent(vec2 d, vec3 t) { return t.x == 0.0 && t.z == 0.0 ? vec3(d.x, 0.0, d.y) : t * d.x + vec3(0.0, d.y, 0.0); }
        float skFoot(vec3 p) { return p.y - dot(texture2D(tHeight, (p.xz / ${CELL.toFixed(4)} + ${((N - 1) / 2).toFixed(1)} + 0.5) / ${N}.0).rg, vec2(1.0)); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(normal + (viewMatrix * vec4(skDent, 0.0)).xyz);')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        skDent = vec3(0.0);
        vec3 bn = normalize(vWN);
        vec3 soft = bn;
        if (${table ? 'false' : 'vSurf > 0.95 && vSurf < 1.05'}) { vec3 fq = cross(dFdx(vViewPosition), dFdy(vViewPosition)); float fl = dot(fq, fq); if (fl > 1e-20) bn = normalize(fq * mat3(viewMatrix)) * (gl_FrontFacing ? 1.0 : -1.0); /* from the eye, where a millimetre still counts */ }
        vec2 tq = abs(bn.y) > 0.7 ? vWP.xz : vec2(vWP.x * bn.z - vWP.z * bn.x, vWP.y);
        // stone picks one of three flat projections: a normal from derivatives wavers from pixel to pixel and would print a grid
        // Where a boulder turns from one to the next they meet along a ragged line, not a straight one.
        vec2 wrap = vWP.xz + vWP.y * vec2(0.83, 0.61); 
        if (vSurf > 0.95 && vSurf < 1.05) { float rg = texture2D(tNoise, wrap * 0.55).r - 0.5; // a face is seen straight on, or its picture is drawn out into scratches: from above, or from whichever of eight ways round is nearest
          // (a boulder turns, and there the change is ragged; a hewn face changes only at its edge; and a rounded stone carries its own way with it)
          vec3 fc = abs(vEdge.x) + abs(vEdge.y) > 1e-4 ? bn : soft; if (fc == bn) rg = 0.0;
          float way = vEdge.x < -50.0 ? floor((-60.0 - vEdge.x) * 4.0 + 0.5) * 0.0490874 : floor(atan(fc.x, fc.z) * 1.27324 + 0.5 + rg * 0.6) * 0.785398;
          skTan = (vEdge.x < -50.0 ? vEdge.x < -90.0 || abs(bn.y) + (texture2D(tNoise, vWP.xz * 1.7 + vWP.y).a - 0.5) * 0.5 > 0.62 : abs(fc.y) + rg * 0.35 > 1.25 * length(fc.xz)) ? vec3(0.0) : vec3(cos(way), 0.0, -sin(way));
          tq = skTan.x == 0.0 && skTan.z == 0.0 ? vWP.xz : vec2(dot(vWP, skTan), vWP.y); }
        ${table ? '' : `float pebble = 0.0; if (vEdge.x > 28.0 && vEdge.x < 32.0) { // a flat front, made to look the round stone it stands for
          vec2 e = vec2(vEdge.x - 30.0, vEdge.y), odd = fract(vColor.r * vec2(913.7, 571.3)) - 0.5; float slab = max(abs(e.x), abs(e.y)); // no two the same: each leans its own way, with one end or one side fuller than the other
          e *= 1.0 + e.yx * odd * 0.42; e += (texture2D(tNoise, tq * 0.62 + odd).rg - 0.5) * 0.30; vec2 e2 = abs(e); e2 *= e2 * sqrt(e2); pebble = max(pow(e2.x + e2.y, 0.4), smoothstep(0.84, 0.99, slab)); soft = normalize(bn + (skTan * e.x + vec3(0.0, e.y, 0.0)) * smoothstep(0.35, 0.90, pebble) * 1.10); }`}
        if (vEdge.x > 50.0) tq = vEdge;
        float na = texture2D(tNoise, tq * 0.09).r, nb = texture2D(tNoise, tq * 0.42).a, nc = texture2D(tNoise, tq * vec2(0.35, 0.07)).r;
        vec3 bc = diffuseColor.rgb;
        // how far up from the ground this is, and how damp that makes it
        float out0 = 1.0 - aRoom.w, foot = aRoom.w > 0.5 ? 9.0 : skFoot(vWP), damp = smoothstep(1.1, 0.05, foot + (na - 0.5) * 1.6) * smoothstep(-1.5, -0.4, foot) * step(1.6, vWP.y) * out0;
        float sf = floor(vSurf + 0.05), glowing = 0.0;
        vec3 glowCol = vec3(0.0);
        if (sf < 0.5 && vEdge.x > 9.0) { // rope of twisted straw, some winters out in the rain
          float turn = (vEdge.x - 10.0) * 2.0 + vEdge.y * 13.0, seen = 1.0 - smoothstep(0.25, 0.9, fwidth(vEdge.y) * 13.0), lay = abs(sin(turn * 3.14159));
          float stalk = texture2D(tNoise, vec2(turn * 0.9, vEdge.y * 0.7)).a;
          bc *= mix(0.86, (0.42 + 0.70 * sqrt(lay)) * (0.72 + 0.56 * stalk), seen);
          bc = mix(bc, vec3(dot(bc, vec3(0.34, 0.5, 0.16))) * vec3(1.02, 0.98, 0.90), 0.35 + 0.4 * na);
          bc = mix(bc, vec3(0.11, 0.13, 0.06), smoothstep(0.58, 0.74, nb) * 0.45);
          skDent = normalize(vec3(bn.z, 0.0, -bn.x) + vec3(1e-4)) * cos(turn * 3.14159) * 0.35 * seen;
        } else if (sf < 0.5) { // old paint: runs, chips, salt
          float run = smoothstep(0.50, 0.72, nc) * 0.5;
          bc *= 0.90 + 0.18 * nb;
          bc = mix(bc, vec3(0.23, 0.19, 0.15), run * 0.35 * (1.0 - aRoom.w));
          float chip = nb * 0.6 + na * 0.4; // down to the bare wood in a few places, and thin round the edge of them
          bc = mix(bc, mix(bc * 0.72 + 0.03, vec3(0.19, 0.165, 0.14) * (0.8 + 0.4 * nc), smoothstep(0.835, 0.86, chip)), smoothstep(0.80, 0.835, chip) * 0.8 * (1.0 - aRoom.w));
        } else if (sf < 1.5) { // stone: lichen on top and to the weather
          float cob = step(1.035, vSurf), bas = step(1.015, vSurf) * (1.0 - cob), bare = 1.0 - 0.80 * step(1.005, vSurf) * (1.0 - bas); // basalt, and flags that feet keep clean
          if (abs(vEdge.x) + abs(vEdge.y) > 1e-4) wrap = tq + 0.37; // a dressed stone has faces, and on some walls the slanting picture below runs along them in stripes
          na = texture2D(tNoise, wrap * 0.09).r; nb = texture2D(tNoise, wrap * 0.42).a; // on a boulder, patches that run round a corner
          vec2 ed = (vEdge.x < -50.0 || vEdge.x > 28.0 ? vec2(0.0) : abs(vEdge)) + (texture2D(tNoise, tq * 0.20).r - 0.5) * 0.12;
          bc *= 1.0 - 0.72 * (1.0 - 0.8 * smoothstep(0.35, 0.8, soft.y) * (1.0 - bas)) * smoothstep(0.76, 1.06, length(pow(max(ed, 0.0), vec2(5.0))) * 0.9 + 0.12); // a joint is dark because it is shut in: not along a top open to the sky
          // a boulder darkens toward the ground: going by its colour there drew its grain out into ripples
          float own = abs(vEdge.x) + abs(vEdge.y) > 1e-4 ? vColor.r : 0.0;
          float fine = texture2D(tNoise, tq * 1.3).a;
          { // the same rock the hills are made of
            vec3 gx = dFdx(vWP), gy = dFdy(vWP); bool lvl = skTan.x == 0.0 && skTan.z == 0.0;
            vec2 gu = lvl ? gx.xz : vec2(dot(gx, skTan), gx.y), gv = lvl ? gy.xz : vec2(dot(gy, skTan), gy.y);
            Bit g = skGrain(tq + own * 37.0, gu, gv, 2.0, 3.1, 0.0); // each stone its own patch, by its own colour: before the seam and the weather, which change across it
            bc *= mix(vec3(1.0), g.c / vec3(0.189, 0.186, 0.176), mix(0.46, 0.12, cob)) * mix(0.82, 1.0, g.o); fine = mix(fine, g.h * 1.1, 0.5);
            float close = smoothstep(2.8, 1.0, distance(vWP, cameraPosition)); vec2 dl = g.s * mix(0.34, 0.05, cob);
            if (close > 0.01) { Bit g3 = skGrain(tq * 1.13 + own * 19.0, gu, gv, 2.0, 0.82, 1.0); bc *= mix(vec3(1.0), g3.c / vec3(0.189, 0.186, 0.176), 0.40 * close) * mix(1.0, g3.o, 0.4 * close); dl += g3.s * mix(0.12, 0.04, cob) * close; } // right beside the eye, the same again at a quarter the size
            skDent = lvl ? vec3(-dl.x, 0.0, -dl.y) : -skTan * dl.x - vec3(0.0, dl.y, 0.0);${table ? '' : ' if (pebble > 0.0) skDent += soft - bn;'}
          }
          float hand = smoothstep(1.25, 0.55, distance(vWP, cameraPosition)) * (1.0 - bas), crack = 0.0, chalk = 0.5; // held up to the eye, and nowhere else
          if (hand > 0.0) { // what the rock is made of: grains that locked together as it cooled, drawn out into bands, glassy or milky, and flakes of black mica that catch the light
            float lean = own * 90.0; vec2 bq = mat2(cos(lean), -sin(lean), sin(lean), cos(lean)) * tq, cq = bq * vec2(340.0, 540.0), ci = floor(cq), cf = cq - ci; float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), c = mod(ci + o, 233.0), h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453), v = o + h - cf; float d = dot(v, v); if (d < d1) { d2 = d1; d1 = d; id = h; } else d2 = min(d2, d); }
            crack = smoothstep(0.16, 0.0, sqrt(d2) - sqrt(d1)); chalk = id.x;
            float band = texture2D(tNoise, bq * vec2(0.9, 5.5) + 0.3).r, dark = step(id.x, 0.10 + 0.34 * smoothstep(0.50, 0.66, band)), glass = step(0.74, id.x);
            vec3 grain = dark > 0.5 ? vec3(0.60, 0.59, 0.60) : glass > 0.5 ? vec3(1.22, 1.21, 1.19) : mix(vec3(1.12, 1.02, 0.94), vec3(0.92, 0.94, 0.97), id.y);
            float seen = hand * smoothstep(0.9, 0.35, max(length(dFdx(cq)), length(dFdy(cq)))); bc *= mix(vec3(1.0), grain * (1.0 - 0.22 * crack), 0.60 * seen);
            skDent += (lvlDent(id - 0.5, skTan)) * (0.10 + 0.22 * dark) * seen;
            crack *= seen;
            if (vEdge.x < -50.0) { // knocked against its neighbours when it was set, and paler where a flake came off the rim
              float rim = vEdge.y + (texture2D(tNoise, tq * 3.1 + 0.6).r - 0.5) * 0.55 + (texture2D(tNoise, tq * 11.0).a - 0.5) * 0.12, flake = smoothstep(0.30, 0.325, rim) * smoothstep(0.62, 0.50, rim);
              bc = mix(bc, bc * 1.45 + 0.012, flake * 0.55 * hand); bc *= 1.0 - 0.35 * hand * smoothstep(0.265, 0.30, rim) * smoothstep(0.33, 0.30, rim);
            }
          }
          float dry = (1.0 - aRoom.w) * (1.0 - skTomb(vWP).z), ragged = hand * (0.10 * (texture2D(tNoise, tq * 4.7 + 0.2).r - 0.5) + 0.05 * (texture2D(tNoise, tq * 17.0).a - 0.5)), li = smoothstep(mix(0.55, 0.612, hand), mix(0.68, 0.622, hand), na * 0.7 + nb * 0.3 + ragged) * dry; // nothing grows on stone indoors
          bc = mix(bc, vec3(0.42, 0.42, 0.36) * (1.0 - 0.20 * crack + 0.22 * (chalk - 0.5) * hand), li * 0.32 * (1.0 - hand));
          float gold = texture2D(tNoise, wrap * 0.11 + 0.4).r * 0.75 + nb * 0.25; if (hand > 0.0) gold = mix(gold, 0.40 * gold + 0.60 * texture2D(tNoise, tq * 1.05 + 0.3).r + ragged, hand); float rind = smoothstep(mix(0.67, 0.665, hand), mix(0.75, 0.673, hand), gold); // held close it is small rounds of it, not a coat of paint
         
          float gather = hand > 0.0 ? smoothstep(0.30, 0.52, na) * smoothstep(0.30, 0.60, texture2D(tNoise, tq * 0.45 + 0.2).r) * dry : 0.0; if (gather > 0.08) { // held close it is colonies, each grown out from a speck: many small, a few as broad as a hand, crazed like old glaze, and thickest where the stone stays damp
            vec2 lq = tq * 10.0 + own * 53.0 + (vec2(texture2D(tNoise, tq * 1.9).r, texture2D(tNoise, tq * 1.9 + 0.37).r) - 0.5) * 1.5 + (vec2(texture2D(tNoise, tq * 7.0).r, texture2D(tNoise, tq * 7.0 + 0.37).r) - 0.5) * 0.45, li0 = floor(lq), lf = lq - li0;
            float grown = 0.0; vec3 who = vec3(0.0);
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), c = mod(li0 + o, 233.0); vec3 h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))) * 43758.5453);
              float wide = 0.06 + 0.86 * h.z * h.z * gather + 0.06 * h.x, in1 = 1.0 - length(o + 0.2 + 0.6 * h.xy - lf) / wide; if (in1 > grown) { grown = in1; who = h; } }
            float sharp = max(fwidth(grown), 0.02), on1 = smoothstep(0.0, 0.05 + sharp, grown - 0.10 * texture2D(tNoise, tq * 17.0).a), rim = smoothstep(0.30, 0.04, grown);
            float pock = smoothstep(0.62, 0.70, texture2D(tNoise, tq * 13.0 + who.xy).a) * smoothstep(0.12, 0.35, grown); // its fruits, dark specks in the middle of it
            vec3 kind = who.x < 0.20 ? vec3(0.42, 0.285, 0.085) : who.x < 0.60 ? vec3(0.44, 0.455, 0.40) : who.x < 0.82 ? vec3(0.31, 0.33, 0.30) : vec3(0.35, 0.37, 0.23);
            kind *= (0.72 + 0.34 * rim + 0.5 * (fine - 0.5)) * (1.0 - 0.45 * crack) * (0.86 + 0.28 * chalk) * (1.0 - 0.55 * pock);
            bc = mix(bc, kind, smoothstep(0.08, 0.16, gather) * on1 * hand * dry * (0.3 + 0.7 * bare) * (0.50 + 0.34 * who.y));
          }
          bc = mix(bc, vec3(0.43, 0.30, 0.11) * (1.0 - 0.24 * crack + 0.3 * (chalk - 0.5) * hand), rind * 0.42 * (1.0 - hand) * dry * (0.3 + 0.7 * bare));
          { // weed and wet below the tide line
            float hi = vWP.y + (nb - 0.5) * 0.7, weed = smoothstep(0.42, 0.02, hi) * smoothstep(0.30, 0.55, fine * 0.5 + nb * 0.5);
            bc *= mix(1.0, 0.50, smoothstep(0.85, 0.45, hi));
            bc = mix(bc, mix(vec3(0.055, 0.060, 0.018), vec3(0.085, 0.120, 0.022), fine), weed * 0.85); }
          bc = mix(bc, vec3(0.095, 0.125, 0.036) * (0.7 + 0.6 * nb), step(0.9, vWP.y) * smoothstep(0.45, 0.92, soft.y + (nb - 0.5) * 0.5) * smoothstep(0.38, 0.56, na) * mix(0.28, 0.85, smoothstep(1.7, 3.2, vWP.y)) * dry * bare * (1.0 - bas * 0.72) * smoothstep(0.25, 0.60, fine));
          bc = mix(bc, mix(vec3(0.060, 0.072, 0.030), vec3(0.120, 0.140, 0.045), fine), damp * dry * bare * (1.0 - bas) * smoothstep(0.35, 0.70, nb * 0.5 + fine * 0.5) * 0.75); bc *= 1.0 - 0.30 * damp * bare;
          float coin = texture2D(tNoise, tq * 0.7 + 0.7).a * 0.6 + na * 0.4;
          bc = mix(bc, vec3(0.40, 0.41, 0.38), bas * smoothstep(0.64, 0.76, coin) * smoothstep(0.5, 0.9, soft.y) * smoothstep(1.2, 2.4, vWP.y) * 0.5); // pale lichen in coins
          bc = mix(bc, vec3(0.43, 0.44, 0.38) * (0.25 + 0.75 * smoothstep(0.02, 0.25, vColor.g)), (1.0 - bas) * bare * dry * (1.0 - hand) * smoothstep(0.57, 0.63, coin) * (0.30 + 0.35 * smoothstep(0.2, -0.7, soft.x)) * smoothstep(1.2, 2.4, vWP.y) * (1.0 - damp)); // and crusts of it, most to the west where the rain comes from
          vec2 qd = vWP.xz - uQuay.xy, qa = vec2(dot(qd, uQuay.zw), dot(qd, vec2(uQuay.w, -uQuay.z)));
          if (qa.x > -3.0 && qa.x < 15.0 && abs(qa.y) < 3.9 && vWP.y > 1.0) { // sand blown over the end of the pier: over everything at first, then in drifts, along the joints last, and a dusting of it beyond
            float g1 = texture2D(tNoise, vWP.xz * 0.21).r, g2 = texture2D(tNoise, vWP.xz * 0.83 + 0.4).r, g3 = texture2D(tNoise, vWP.xz * 3.7).a, n1 = texture2D(tNoise, vWP.xz * 0.017).r, n2 = (texture2D(tNoise, vWP.xz * 0.061).r * 0.55 + texture2D(tNoise, vec2(vWP.x * 0.81 + vWP.z * 0.59, vWP.z * 0.81 - vWP.x * 0.59) * 0.041).r * 0.45 - 0.5) * 1.35 + 0.5;
            float joint = smoothstep(0.72, 1.0, max(abs(vEdge.x), abs(vEdge.y))) * step(abs(vEdge.x), 1.5), deep = 1.15 - qa.x * 0.20 + (g1 - 0.5) * 2.6 + (g2 - 0.5) * 0.8 + 0.30 * joint + 0.35 * smoothstep(2.2, 3.4, abs(qa.y)) * smoothstep(9.0, 4.0, qa.x);
            deep = max(deep, 1.0 - smoothstep(0.2, 1.3, qa.x + (g2 - 0.5) * 1.6)); float lies = smoothstep(0.30, 0.84, deep + (g3 - 0.5) * 0.55) * max(smoothstep(0.5, 0.8, bn.y), smoothstep(3.6, 1.6, qa.x + (g2 - 0.5) * 2.0));
            vec3 sand = mix(vec3(0.430, 0.372, 0.280), vec3(0.590, 0.530, 0.420), smoothstep(0.42, 0.60, n1 * 0.6 + n2 * 0.4)) * (0.86 + 0.28 * g3);
            bc = mix(bc, sand, max(lies * 0.96, 0.34 * smoothstep(14.0, 3.0, qa.x) * smoothstep(0.35, 0.65, g2 * 0.6 + g3 * 0.4) * smoothstep(0.5, 0.8, bn.y))); skDent = mix(skDent, vec3((g2 - 0.5) * 0.25, 0.0, (g1 - 0.5) * 0.25), lies);
          }
        } else if (sf < 2.5) { // coat over coat of whitewash on coursed blocks: the joints only ghost through it, and it has cracked and flaked
          vec2 wx = dFdx(tq), wy = dFdy(tq); float px = max(length(wx), length(wy)), close = smoothstep(0.022, 0.005, px);
          vec4 w0 = texture2D(tNoise, tq * 0.27 + 0.13), w1 = texture2D(tNoise, tq * 1.45 + 0.37);
          vec2 bk = vec2(tq.x / 0.85 + floor(tq.y / 0.42) * 0.5, tq.y / 0.42) + vec2(w1.g - 0.5, w1.r - 0.5) * vec2(0.05, 0.10);
          vec2 fb = abs(fract(bk) - 0.5);
          float hb = fract(sin(dot(floor(bk), vec2(12.99, 78.2))) * 43758.5), thin = smoothstep(0.40, 0.66, w0.g * 0.75 + w1.r * 0.25);
          float jx = smoothstep(0.462, 0.494, fb.x), jy = smoothstep(0.425, 0.485, fb.y), joint = max(jx, jy) * (0.10 + 0.90 * thin);
          bc *= (0.955 + 0.07 * hb) * (0.955 + 0.075 * nb) * (1.0 - joint * 0.24);
          bc = mix(bc, bc * vec3(0.76, 0.71, 0.61), smoothstep(0.52, 0.76, nc) * 0.50);
          // rain has drawn long grey streaks down it, and the damp has come up it
          float streak = texture2D(tNoise, tq * vec2(1.1, 0.045)).r * 0.65 + texture2D(tNoise, tq * vec2(3.7, 0.11) + 0.3).a * 0.35;
          bc *= mix(vec3(1.0), vec3(0.70, 0.69, 0.64), smoothstep(0.52, 0.78, streak) * 0.42 * out0);
          bc = mix(bc, bc * vec3(0.92, 0.60, 0.34), smoothstep(0.70, 0.84, texture2D(tNoise, tq * vec2(1.3, 0.052) + 0.61).r * 0.6 + w0.r * 0.4) * 0.45 * out0); // iron, weeping
          // where the coats have let go: the old stone, with the edge of the paint standing round it
          float low = smoothstep(3.2, 0.2, foot), peel = w0.r * 0.44 + texture2D(tNoise, tq * 0.62 + 0.55).r * 0.34 + w1.r * 0.13 + texture2D(tNoise, tq * 4.3 + 0.71).r * 0.09 + 0.075 * low + 0.03 * joint, gone = smoothstep(0.768, 0.780, peel) * out0;
          float rim = smoothstep(0.741, 0.768, peel) * (1.0 - gone) * out0;
          bc *= 1.0 + 0.10 * rim;
          bc = mix(bc, vec3(0.270, 0.252, 0.214) * (0.55 + 0.9 * w1.a) * (0.85 + 0.3 * hb) * (1.0 - 0.45 * max(jx, jy)), gone * 0.92);
          bc *= 1.0 - 0.34 * gone * smoothstep(0.806, 0.780, peel);
          bc = mix(bc, bc * vec3(0.62, 0.62, 0.47), damp * 0.8 * smoothstep(0.30, 0.72, nb * 0.6 + streak * 0.4));
          // lumps the brush went over, and the dints of the joints
          vec2 e = vec2(0.035, 0.0);
          float lx = texture2D(tNoise, (tq + e.xy) * 1.45 + 0.37).r - w1.r, ly = texture2D(tNoise, (tq + e.yx) * 1.45 + 0.37).r - w1.r;
          vec3 side = vec3(bn.z, 0.0, -bn.x), up = vec3(0.0, 1.0, 0.0);
          skDent = side * (jx * sign(fract(bk.x) - 0.5) * 0.12 * thin - lx * 0.36 * close) + up * (jy * sign(fract(bk.y) - 0.5) * 0.20 * thin - ly * 0.36 * close);
          bc *= 1.0 - clamp((lx + ly) * 0.18, -0.02, 0.03) * close;
        } else if (sf < 3.5) { // boards
          float gr = texture2D(tNoise, vec2(tq.y * 0.35 + tq.x * 0.05, tq.x * 0.9)).b;
          if (vEdge.x > 50.0) { // a log: checks open along the grain, and the light catches the ridges between
            float ck = smoothstep(0.62, 0.74, texture2D(tNoise, vec2(tq.y * 0.42, tq.x * 3.4) + 0.2).b), fib = texture2D(tNoise, vec2(tq.y * 1.4, tq.x * 5.0)).b;
            bc *= (0.78 + 0.44 * fib) * (1.0 - 0.45 * ck); gr = mix(gr, 0.55, 0.75);
          }
          bc *= 0.66 + 0.62 * gr; bc = mix(bc, bc * vec3(0.55, 0.58, 0.46), damp * 0.7);
          if (vSurf > 3.01) { // in the fire: charcoal, cracked across into little blocks, with the heat showing in the cracks and ash on the edges
            float burn = smoothstep(0.13, 0.045, vColor.r + (nb - 0.5) * 0.05);
            vec2 cq = vEdge.x > 50.0 ? vec2(tq.x * 2.6, tq.y * 1.7) : vWP.xz * 2.2 + vWP.y * vec2(1.3, -0.9);
            float ridge = texture2D(tNoise, cq).g, crack = smoothstep(0.90, 1.0, ridge), breath = 0.55 + 0.45 * sin(aTime * 1.7 + nb * 14.0) * sin(aTime * 0.9 + na * 20.0);
            bc = mix(bc, mix(vec3(0.016, 0.015, 0.015), vec3(0.24, 0.23, 0.22), smoothstep(0.45, 0.85, soft.y) * smoothstep(0.56, 0.74, nb) * 0.4), burn);
            totalEmissiveRadiance += mix(vec3(1.0, 0.11, 0.012), vec3(1.0, 0.42, 0.08), crack * breath) * burn * (crack * crack * 2.4 + 0.012) * breath * mix(1.0, 2.6, aNight) * smoothstep(0.30, 0.62, texture2D(tNoise, vWP.xz * 0.9).r + 0.12);
          }
        } else if (sf < 4.5) {
          bc *= 0.85 + 0.3 * nb;
          bc = mix(bc, vec3(0.27, 0.105, 0.04), smoothstep(0.58, 0.70, na) * 0.55 * (1.0 - 0.8 * aRoom.w));
        } else if (sf < 5.5) {
          // slates hung in courses, each over the joint of the two below, no two off the same split of rock
          vec2 along = normalize(vec2(bn.z, -bn.x) + 1e-5), sl = vec2(dot(vWP.xz, along), vWP.y) / vec2(0.30, 0.165);
          roofAt = sl;
          float course = floor(sl.y), cu = sl.x + course * 0.5 + 0.12 * fract(course * 0.618), up = fract(sl.y), far = smoothstep(0.55, 0.16, max(fwidth(sl.x), fwidth(sl.y)));
          skTile = fract(sin(dot(vec2(floor(cu), course), vec2(12.99, 78.2))) * 43758.5); float ht = fract(skTile * 57.3), side = fract(cu) - 0.5;
          float tail = smoothstep(0.80, 0.97, up), joint = smoothstep(0.445, 0.485, abs(side)), lip = smoothstep(0.13, 0.03, up);
          bc *= mix(1.0, (0.74 + 0.50 * skTile) * (1.0 - 0.55 * tail) * (1.0 - 0.45 * joint) * (1.0 + 0.30 * lip), far) * (0.86 + 0.28 * nb);
          bc *= mix(vec3(1.0), mix(vec3(1.10, 0.97, 1.06), vec3(0.94, 1.04, 0.98), ht), far);
          bc = mix(bc, vec3(0.36, 0.37, 0.32), smoothstep(0.60, 0.70, texture2D(tNoise, sl * 0.21).a * 0.7 + nb * 0.3) * 0.45); // lichen
          bc = mix(bc, vec3(0.075, 0.095, 0.030), smoothstep(0.50, 0.70, na * 0.6 + nb * 0.4 + 0.12 * tail) * 0.55);          // moss, where the wet sits
          skDent = (vec3(along.x, 0.0, along.y) * (ht - 0.5) * 0.10 + vec3(0.0, 1.0, 0.0) * ((skTile - 0.5) * 0.12 - 0.25 * lip)) * far;
        } else if (sf > 11.5) { // holly: waxy, so it sheds the snow and catches what light there is
          bc *= 1.25; totalEmissiveRadiance += bc * vec3(1.0, 0.72, 0.42) * 0.28 * aNight * (1.0 - aRoom.w);
        } else if (sf > 10.5) { // a paper lantern with a candle in it
          float face = pow(abs(dot(bn, normalize(vWP - cameraPosition))), 1.6);
          totalEmissiveRadiance += (bc * (0.22 + 0.62 * face) + vec3(1.0, 0.62, 0.22) * bc.r * 0.5 * pow(face, 5.0)) * (1.0 + 0.18 * sin(aTime * 7.0 + vWP.x * 9.0) * sin(aTime * 4.3 + vWP.z * 5.0));
        } else if (sf > 9.5) { // close turf over a mound
          float tb = texture2D(tNoise, vWP.xz * vec2(5.1, 1.9)).a * 0.6 + texture2D(tNoise, vWP.zx * vec2(4.3, 1.4) + 0.4).a * 0.4, tm = texture2D(tNoise, vWP.xz * 0.061).r, td = texture2D(tNoise, vWP.xz * 0.55 + 0.2).g;
          vec3 tc = mix(vec3(0.086, 0.128, 0.034), vec3(0.142, 0.182, 0.052), smoothstep(0.25, 0.75, tm * 0.8 + td * 0.2));
          tc *= 1.0 + smoothstep(48.0, 5.0, distance(vWP, cameraPosition)) * 1.5 * (tb - 0.5) + 0.16 * (td - 0.5);
          tc = mix(tc, vec3(0.62, 0.60, 0.50), smoothstep(0.775, 0.80, texture2D(tNoise, vWP.xz * 2.7).a) * smoothstep(26.0, 9.0, distance(vWP, cameraPosition)) * 0.8); // daisies
          bc *= tc;
        } else if (sf > 8.5) { // limewash, coat over coat on rubble: soft lumps, no joints
          float lump = texture2D(tNoise, tq * 0.30).r * 0.65 + texture2D(tNoise, tq * 0.75 + 0.3).r * 0.35, slope = lump - texture2D(tNoise, tq * 0.30 + vec2(0.012, 0.03)).r * 0.65 - texture2D(tNoise, tq * 0.75 + 0.3 + vec2(0.012, 0.03)).r * 0.35;
          bc *= (0.93 + 0.12 * lump) * (1.0 + clamp(slope * 1.1, -0.16, 0.10));
          bc = mix(bc, bc * vec3(0.80, 0.76, 0.66), smoothstep(0.56, 0.80, nc) * 0.40);
          if (vColor.r < 0.10 && vColor.r > vColor.b * 1.25) { // turf: crumbly, full of root and fibre, and grey where it has dried
            Bit g = skGrain(tq + vColor.g * 53.0, dFdx(tq), dFdy(tq), 0.0, 1.3, 0.0);
            bc *= 0.55 + 0.9 * smoothstep(0.15, 0.75, g.h); bc = mix(bc, vec3(dot(bc, vec3(0.45))) + 0.012, 0.35 * smoothstep(0.45, 0.65, nb)); skDent = vec3(bn.z, 0.0, -bn.x) * -g.s.x * 0.35 + vec3(0.0, -g.s.y * 0.35, 0.0);
          }
          if (bc.r > 0.30 && abs(bn.y) < 0.7) { // the rubble shows through the coats; rain streaks it from the eaves and green damp climbs from the ground
            vec3 tx = vec3(bn.z, 0.0, -bn.x), gx = dFdx(vWP), gy = dFdy(vWP);
            Bit g = skGrain(tq, vec2(dot(gx, tx), gx.y), vec2(dot(gy, tx), gy.y), 2.0, 3.2, 0.0);
            skDent = -(tx * g.s.x + vec3(0.0, 1.0, 0.0) * g.s.y) * 0.30; bc *= 0.93 + 0.07 * dot(g.c, vec3(1.8));
            float streak = texture2D(tNoise, tq * vec2(1.3, 0.05)).r * 0.6 + texture2D(tNoise, tq * vec2(4.1, 0.13) + 0.3).a * 0.4;
            bc *= mix(vec3(1.0), vec3(0.72, 0.71, 0.65), smoothstep(0.50, 0.72, streak) * 0.42 * out0);
            bc = mix(bc, bc * vec3(0.46, 0.53, 0.33), damp * smoothstep(0.15, 0.85, nb * 0.40 + streak * 0.45 + na * 0.2) * 0.80);
            if (vEdge.y > 0.5) { // the wall of a house: mud thrown up it by the rain, and the coats knocked off at its corners and low down, where carts and cattle go by
              float corner = vEdge.y - abs(vEdge.x), near1 = smoothstep(46.0, 14.0, distance(vWP, cameraPosition));
              bc = mix(bc, bc * vec3(0.66, 0.55, 0.40), smoothstep(1.15, 0.25, foot + (streak - 0.5) * 1.1) * 0.62);
              float bite = texture2D(tNoise, tq * 0.55 + 0.17).r * 0.66 + texture2D(tNoise, tq * 2.9 + 0.4).r * 0.22 + 0.12 * texture2D(tNoise, tq * 9.0).r - 0.11 * smoothstep(0.60, 0.44, texture2D(tNoise, tq * 0.13 + 0.7).r);
              bite += 0.21 * smoothstep(0.30, 0.0, corner) * smoothstep(1.9, 0.5, foot) + 0.055 * smoothstep(0.95, 0.25, foot) - 0.055 * smoothstep(0.8, 1.9, foot) - 0.006;
              float off1 = smoothstep(0.716, 0.726, bite), lip = smoothstep(0.690, 0.716, bite) * (1.0 - off1);
              bc *= 1.0 + 0.13 * lip * near1;
              bc = mix(bc, vec3(0.330, 0.295, 0.235) * (0.45 + 1.1 * smoothstep(0.1, 0.8, g.h)) * (0.75 + 0.5 * na), off1 * mix(0.60, 0.94, near1));
              bc *= 1.0 - 0.42 * off1 * smoothstep(0.748, 0.726, bite) * near1; // the shadow of the coats along the edge of the hole
            }
          }
        } else if (sf > 7.5) { // straw thatch, combed down the roof and gone grey and mossy to the weather
          vec2 st = vec2(vEdge.x, vEdge.y);
          na = texture2D(tNoise, st * 0.09).r; // weathering follows the roof, so it never breaks at a corner of the wall below
          float straw = texture2D(tNoise, st * vec2(2.6, 0.11)).a * 0.55 + texture2D(tNoise, st * vec2(6.1, 0.27) + 0.4).a * 0.45, course = fract(st.y / 0.62 + (texture2D(tNoise, st * vec2(0.5, 0.05)).r - 0.5) * 0.5);
          straw = clamp((straw - 0.5) * 1.7 + 0.5, 0.0, 1.0);
          bc *= (0.34 + 1.16 * straw) ; bc = mix(vec3(dot(bc, vec3(0.30, 0.59, 0.11))) * vec3(1.06, 0.99, 0.86), bc, 0.42) * 0.86;
          skDent = vec3(bn.z, 0.0, -bn.x) * (texture2D(tNoise, st * vec2(2.6, 0.11) + vec2(0.006, 0.0)).a - texture2D(tNoise, st * vec2(2.6, 0.11)).a) * 2.2;
          bc *= 1.0 - 0.13 * smoothstep(0.80, 1.0, course + (straw - 0.5) * 0.2);
          bc = mix(bc, vec3(dot(bc, vec3(0.4, 0.45, 0.15))) * vec3(1.02, 0.98, 0.90), 0.16 + smoothstep(0.38, 0.70, na) * 0.34);
          bc = mix(bc, vec3(0.13, 0.17, 0.05) * (0.6 + 0.8 * straw), smoothstep(0.54, 0.80, texture2D(tNoise, st * 0.13 + 0.2).r * 0.65 + straw * 0.35) * 0.50);
        } else if (sf > 6.5 && vEdge.x > 10.0) { // the open top of a half-door, and the kitchen beyond it
          int gi = int(floor(fract(vSurf + 0.001) * 10.0 + 0.5));
          float home = 0.0;
          for (int i = 0; i < 5; i++) if (i == gi) home = uHome[i];
          if (aYule > 0.5) for (int i = 0; i < 3; i++) if (distance(vWP.xz, uSills[i].xy) < 6.2) home *= mix(0.03, 1.0, uSills[i].z);
          // metres from the middle of the opening: x along the wall, y up, z into the house
          vec3 vv = normalize(vWP - cameraPosition), dv = vec3(dot(vv, normalize(vec3(bn.z, 0.0, -bn.x))), vv.y, max(dot(-vv, bn), 0.05)), p0 = vec3((vEdge.x - 20.0) * 0.40, (vEdge.y - 4.0 * floor((vEdge.y + 2.0) * 0.25)) * 0.38, 0.0);
          float who = floor((vEdge.y + 2.0) * 0.25); vec3 hue = 0.5 + 0.5 * cos(who * 2.4 + vec3(0.0, 2.1, 4.2)); // no two kitchens were painted from the one tin
          vec3 far = vec3(dv.x > 0.0 ? 1.9 : -1.9, dv.y > 0.0 ? 0.95 : -1.46, 3.0);
          vec3 th = abs(far - p0) / (abs(dv) + 1e-4);
          float t = min(th.x, min(th.y, th.z));
          vec3 q = p0 + dv * t, wall = mix(vec3(0.80, 0.70, 0.54), 0.45 + 0.4 * hue.gbr, who > 0.5 ? 0.45 : 0.0), face = vec3(0.0, 0.0, -1.0);
          float fire = 0.0, shine = 0.0;
          vec3 room = vec3(1.9 - abs(q.x), min(0.95 - q.y, q.y + 1.46), 3.0 - q.z); // how far to each corner: they hold the dark
          float nook = t == th.y ? min(room.x, room.z) : t == th.x ? min(room.y, room.z) : min(room.x, room.y);
          vec2 qw = t == th.y ? q.xz : t == th.x ? q.zy : q.xy; vec4 pn = texture2D(tNoise, qw * 0.21 + who * 0.17), pf = texture2D(tNoise, qw * 0.93 + 0.4);
          if (t != th.y) wall *= 0.74 + 0.30 * pn.r + 0.24 * pf.a; // limewash, put on with a wide brush over an uneven wall
          if (t == th.y) { // boards overhead, flags underfoot
            face = vec3(0.0, dv.y > 0.0 ? -1.0 : 1.0, 0.0);
            wall = dv.y > 0.0 ? vec3(0.26, 0.16, 0.09) * (0.75 + 0.25 * step(0.10, fract(q.x * 5.0))) * (1.0 - 0.55 * step(fract(q.z * 1.1), 0.14)) : vec3(0.24, 0.22, 0.20) * (0.7 + 0.6 * pn.r) * (1.0 - 0.5 * step(0.94, max(fract(q.x * 1.3), fract(q.z * 1.6 + 0.5 * floor(q.x * 1.3)))));
          } else if (t == th.x) { face = vec3(-sign(dv.x), 0.0, 0.0); wall *= 0.92 + 0.08 * sin(q.z * 9.0 + q.y * 4.0); }
          else { // the back wall: a painted dresser with its delft, and the hearth
            wall *= 0.92 + 0.08 * sin(q.x * 7.0 + 2.0 * sin(q.y * 5.0));
            vec2 dr = q.xy - vec2(-0.72, 0.0);
            if (abs(dr.x) < 0.62 && dr.y < 0.62) {
              wall = who > 0.5 ? vec3(0.07, 0.10, 0.09) + 0.24 * hue * hue : vec3(0.10, 0.26, 0.24);
              float row = fract((dr.y + 0.36) / 0.32), up = step(-0.36, dr.y) * step(dr.y, 0.60) * step(abs(dr.x), 0.56);
              float shelf = floor((dr.y + 0.36) / 0.32), at = floor(dr.x / 0.224), odd = fract(sin(at * 12.99 + shelf * 78.2 + who * 3.7) * 43758.5);
              vec2 pl = vec2(fract(dr.x / 0.224) - 0.5, (row - 0.42) * 1.43) * 0.224; float big = 0.078 + 0.017 * odd;
              pl += vec2((odd - 0.5) * 0.016, 0.092 - big); float rim = length(pl);
              wall *= 0.80 + 0.35 * texture2D(tNoise, q.xy * vec2(1.9, 0.16)).a; // paint over the grain
              // the back boards, darkest close under the shelf above, and the shelf's own bright edge
              wall = mix(wall, vec3(0.035, 0.07, 0.065) * (1.5 - 1.1 * row), up * smoothstep(0.09, 0.11, row));
              wall *= 1.0 + up * 0.7 * smoothstep(0.045, 0.085, row) * step(row, 0.095);
              if (odd > 0.17) {
                wall *= 1.0 - 0.6 * up * smoothstep(big + 0.022, big - 0.01, length(pl - vec2(-0.012, -0.012)));
                float blue = max(smoothstep(0.012, 0.004, abs(rim - big * 0.84)), step(rim, big * 0.52) * smoothstep(0.46, 0.60, texture2D(tNoise, q.xy * 2.7 + odd).a * 0.6 + texture2D(tNoise, q.xy * 1.1 + odd).r * 0.4));
                vec3 delft = mix(vec3(0.82, 0.84, 0.82), odd > 0.80 ? vec3(0.50, 0.24, 0.12) : vec3(0.16, 0.28, 0.52), blue * 0.80);
                delft *= 0.80 + 1.7 * dot(pl, vec2(0.6, 0.8)) + 0.20 * smoothstep(big * 0.55, big * 0.64, rim); // it leans back, and the well of it is lower than the rim
                float on = up * smoothstep(big, big - 0.005, rim);
                wall = mix(wall, delft, on); shine = on * smoothstep(0.020, 0.006, length(pl - vec2(0.034, 0.040)));
              } else { // a jug hung by its handle where a plate was broken
                float jug = abs(pl.x) - 0.036 - 0.012 * sin((pl.y + 0.05) * 30.0); float on = up * step(abs(pl.y + 0.012), 0.062) * smoothstep(0.004, -0.002, jug);
                wall = mix(wall, vec3(0.74, 0.66, 0.50) * (1.0 + 7.0 * pl.x) * (pl.y > 0.02 ? 0.55 : 1.0), on);
              }
            }
            vec2 he = q.xy - vec2(0.85, -1.46);
            { // on the mantel, two jugs and a clock, and over it a picture of somebody's boat
              vec2 m = he - vec2(0.0, 1.30); float side = abs(abs(m.x) - 0.50);
              float jw = 0.055 + 0.022 * sin(m.y * 22.0), jx = (abs(m.x) - 0.50) * sign(m.x); // round, with the lamp on the side of it nearest
              wall *= 1.0 - 0.45 * smoothstep(jw + 0.035, jw, abs(jx + 0.02 * sign(m.x))) * step(0.0, m.y) * step(m.y, 0.22);
              float jar = smoothstep(jw + 0.004, jw - 0.004, side) * step(0.0, m.y) * step(m.y, 0.24);
              wall = mix(wall, vec3(0.42, 0.20, 0.10) * (0.35 + 0.85 * sqrt(max(1.0 - side * side / (jw * jw), 0.0))) * (m.y > 0.16 ? 1.25 : 0.85), jar);
              shine = max(shine, 0.5 * jar * smoothstep(0.014, 0.003, abs(jx + 0.45 * jw)) * smoothstep(0.03, 0.0, abs(m.y - 0.10)));
              if (abs(m.x) < 0.10 && m.y > 0.0 && m.y < 0.25) wall = length(m - vec2(0.0, 0.15)) < 0.065 ? vec3(0.85, 0.80, 0.66) : vec3(0.17, 0.08, 0.04);
              vec2 f = abs(m - vec2(0.0, 0.58)) - vec2(0.27, 0.19); float edge = max(f.x, f.y);
              if (edge < 0.0) wall = edge > -0.035 ? vec3(0.16, 0.09, 0.04) : m.y > 0.56 ? vec3(0.48, 0.55, 0.56) : vec3(0.10, 0.20, 0.24);
              if (edge < -0.035 && m.y > 0.53 && m.y < 0.56 && abs(m.x) < 0.10) wall = vec3(0.05);
              if (edge < -0.035 && m.y > 0.56 && m.y < 0.70 - 1.6 * abs(m.x - 0.01)) wall = vec3(0.50, 0.22, 0.12);
            }
            if (abs(he.x) < 0.80 && he.y < 1.30) {
              // field stones, no two of a size, rounded at the edges and blackened over the fire
              vec2 hs = he + 0.022 * sin(he.yx * vec2(9.0, 7.0) + vec2(1.0, 2.4)) + (pn.rg - 0.5) * 0.05, br = vec2(hs.x * 2.7 + 0.37 * floor(hs.y * 5.0), hs.y * 5.0); float which = fract(sin(dot(floor(br), vec2(12.9, 78.2))) * 43758.5);
              vec2 bf = abs(fract(br) - 0.5); float dome = smoothstep(0.50, 0.30, max(bf.x, bf.y));
              wall = mix(vec3(0.34, 0.30, 0.26), vec3(0.25, 0.25, 0.26), which) * (0.65 + 0.5 * which) * (0.8 + 0.4 * texture2D(tNoise, q.xy * 0.7).a) * (0.30 + 0.70 * dome) * (1.0 + 0.35 * (fract(br.y) - 0.5));
              wall *= 1.0 - 0.6 * smoothstep(0.42, 0.0, abs(he.x)) * smoothstep(0.90, 1.0, he.y);
              if (he.y > 1.16) wall = vec3(0.30, 0.17, 0.08) * (0.65 + 0.7 * texture2D(tNoise, q.xy * vec2(0.18, 2.1)).a) * (he.y > 1.27 ? 1.5 : 1.0); else wall *= 1.0 - 0.5 * smoothstep(1.02, 1.16, he.y);
              if (abs(he.x) < 0.52 && he.y < 0.98) { wall = vec3(0.02); fire = exp(-dot(he - vec2(0.0, 0.22), he - vec2(0.0, 0.22)) * 9.0) * (0.85 + 0.15 * sin(aTime * 8.3) * sin(aTime * 5.1)); }
            }
          }
          vec3 lamp = vec3(0.05, 0.42, 1.75), tl = lamp - q; float dl = dot(tl, tl), al = max(dot(lamp - p0, dv), 0.0);
          float lum = (0.35 + 0.65 * max(dot(normalize(tl), face), 0.0)) / (0.55 + 0.85 * dl), globe = length(p0 + dv * al - lamp);
          wall *= 0.42 + 0.58 * smoothstep(0.0, 0.55, nook); shine *= 0.55;
          bc = wall * 0.05;
          totalEmissiveRadiance += ((wall + shine) * vec3(1.0, 0.60, 0.27) * lum * 1.25 + vec3(1.0, 0.36, 0.08) * fire * 1.6
            + step(al, t) * (vec3(1.0, 0.74, 0.40) * smoothstep(0.11, 0.07, globe) * 2.2 + vec3(1.0, 0.55, 0.20) * 0.10 * exp(-globe * 5.0))) * home * mix(0.55, 1.5, max(aNight, aStorm));
        } else if (sf > 6.5) { // a cottage window: curtains, a jug of flowers on the sill, and a lamp once someone is home
          int gi = int(floor(fract(vSurf + 0.001) * 10.0 + 0.5));
          float home = 0.0;
          for (int i = 0; i < 5; i++) if (i == gi) home = uHome[i];
          vec3 vv = normalize(vWP - cameraPosition), sideV = normalize(vec3(bn.z, 0.0, -bn.x));
          float into = max(dot(-vv, bn), 0.15);
          vec2 slide = vec2(dot(vv, sideV) / 0.42, vv.y / 0.5) / into; // window halves are 0.42 by 0.50 m
          float who = floor((vEdge.y + 2.0) * 0.25); vec2 wE = vec2(vEdge.x, vEdge.y - 4.0 * who);
          vec2 cu = wE + slide * 0.05, ju = wE + slide * 0.12, ro = wE + slide * 0.9;
          float seedW = fract(float(gi) * 0.37 + bn.x * 0.31 + bn.z * 0.17 + 0.2);
          float drape = 0.60 - 0.26 * smoothstep(0.9, -0.5, cu.y) * smoothstep(-1.2, -0.2, cu.y);
          float cur = smoothstep(drape - 0.02, drape + 0.02, abs(cu.x)) + smoothstep(0.80, 0.83, cu.y + 0.03 * sin(cu.x * 24.0));
          cur = min(cur, 1.0);
          vec3 cloth = who < 0.5 ? mix(vec3(0.62, 0.20, 0.15), vec3(0.72, 0.66, 0.52), step(0.5, seedW)) : who < 1.5 ? vec3(0.80, 0.78, 0.72) : who < 2.5 ? vec3(0.62, 0.30, 0.10) : who < 3.5 ? vec3(0.14, 0.22, 0.38)
            : who < 4.5 ? vec3(0.16, 0.42, 0.20) : who < 5.5 ? vec3(0.42, 0.34, 0.22) : who < 6.5 ? vec3(0.66, 0.60, 0.46) : who < 7.5 ? vec3(0.44, 0.30, 0.24) : vec3(0.30, 0.29, 0.26);
          if (who > 7.5) cur *= step(0.30, texture2D(tNoise, cu * vec2(0.21, 0.07)).r + 0.25 * step(-0.35, cu.y)); // in rags
          cloth *= 0.70 + 0.30 * sin(cu.x * 34.0) + 0.12 * step(0.5, fract(cu.y * 4.0));
          if (who > 3.5 && who < 4.5) cloth = mix(cloth, vec3(0.80, 0.58, 0.12) * dot(cloth, vec3(2.6)), step(0.72, fract(cu.y * 3.0))); // somebody ran them up out of the parish's own colours
          vec3 day = vec3(0.012, 0.012, 0.014) + vec3(0.030, 0.022, 0.014) * smoothstep(0.2, -0.8, ro.y), it = vec3(0.0);
          float on = 0.0; vec2 m = vec2(ju.x * 0.42, (ju.y + 1.0) * 0.44); // metres along the sill and up from it
          #define PUT(C, M) { float k = clamp(M, 0.0, 1.0); it = mix(it, C, k); on = max(on, k); }
          #define BOX(X, Y, W, H) (step(abs(m.x - (X)), W) * step(abs(m.y - (Y)), H))
          #define DISC(X, Y, R) step(length(m - vec2(X, Y)), R)
          if (who < 0.5) {
            vec2 j = ju - vec2(0.12, -1.0);
            float jug = step(abs(j.x), 0.15 + 0.05 * sin(j.y * 5.2)) * step(j.y, 0.55) + step(length((j - vec2(0.22, 0.30)) * vec2(1.0, 0.9)), 0.11) * step(0.07, length((j - vec2(0.22, 0.30)) * vec2(1.0, 0.9)));
            PUT(vec3(0.05, 0.09, 0.03), step(abs(j.x), 0.17) * step(0.5, j.y) * step(j.y, 0.85) * step(0.5, fract(j.x * 14.0)))
            for (int k = 0; k < 5; k++) { float fk = float(k); PUT(vec3(0.62, 0.45, 0.10), step(length((j - vec2(-0.20 + 0.10 * fk, 0.82 + 0.13 * sin(fk * 2.4))) * vec2(1.0, 0.85)), 0.075)) }
            PUT(vec3(0.10, 0.22, 0.42) * (0.7 + 0.5 * j.x), jug)
          } else if (who < 1.5) { // the wireless that is told the weather, and a glass float hung up to catch the light
            PUT(vec3(0.26, 0.12, 0.05), BOX(0.05, 0.11, 0.155, 0.11)) PUT(vec3(0.52, 0.42, 0.26) * (0.6 + 0.4 * step(0.4, fract(m.y * 60.0))), BOX(0.0, 0.12, 0.085, 0.075))
            PUT(vec3(0.80, 0.70, 0.45), DISC(0.145, 0.15, 0.036)) PUT(vec3(0.12, 0.06, 0.03), DISC(0.145, 0.06, 0.018))
            PUT(vec3(0.30, 0.26, 0.20), step(abs(m.x + 0.10), 0.004) * step(0.60, m.y)) PUT(vec3(0.07, 0.34, 0.24) * (0.7 + 7.0 * max(0.0, 0.08 - length(m - vec2(-0.12, 0.57)))), DISC(-0.10, 0.54, 0.075))
          } else if (who < 2.5) { // cones of dyed wool, and a cup put out for whoever is passing
            float n = clamp(floor((m.x + 0.24) / 0.105), 0.0, 3.0), c = m.x + 0.24 - (n + 0.5) * 0.105;
            PUT((0.15 + 0.09 * cos(n * 1.9 + vec3(0.2, 1.4, 3.6))) * (0.75 + 0.25 * step(0.4, fract(m.y * 42.0 + c * 6.0))), step(abs(c), 0.046 - 0.11 * m.y) * step(m.y, 0.23))
            PUT(vec3(0.75, 0.73, 0.68), BOX(0.225, 0.045, 0.034, 0.045)) PUT(vec3(0.16, 0.30, 0.52), BOX(0.225, 0.06, 0.034, 0.007))
          } else if (who < 3.5) { // a wooden curlew standing on its one leg beside the books on everything else that flies
            float n = floor((m.x + 0.03) / 0.036); vec3 back = 0.18 + 0.30 * fract(sin(n * vec3(12.9, 37.7, 61.3)) * 437.5);
            PUT(back * (0.8 + 0.4 * step(0.8, fract(m.y * 9.0))), step(0.0, m.x + 0.03) * step(m.x, 0.22) * step(m.y, 0.20 + 0.055 * fract(n * 0.618)))
            vec2 b = m - vec2(-0.155, 0.25); PUT(vec3(0.36, 0.24, 0.13), step(length(b * vec2(0.62, 1.25)), 0.050) + step(length(b - vec2(-0.068, 0.085)), 0.026) + step(abs(b.x + 0.055 + b.y * 0.2), 0.013) * step(0.0, b.y) * step(b.y, 0.09) + step(abs(b.x), 0.005) * step(b.y, 0.0))
            PUT(vec3(0.12, 0.08, 0.05), step(abs(b.y - 0.080 + 7.0 * (b.x + 0.09) * (b.x + 0.09)), 0.006) * step(b.x, -0.09) * step(-0.185, b.x))
          } else if (who < 4.5) { // a cup won before she was born, and the ball she will win the next with
            vec2 c = m - vec2(-0.13, 0.0); float side = 0.075 * smoothstep(0.07, 0.24, c.y) + 0.012 + 0.05 * step(c.y, 0.03);
            PUT(vec3(0.62, 0.62, 0.60) * (0.5 + 0.7 * smoothstep(0.05, -0.04, c.x)), step(abs(c.x), side) * step(c.y, 0.27) + step(abs(length((c - vec2(0.0, 0.19)) * vec2(0.85, 1.1)) - 0.088), 0.010))
            vec2 e = m - vec2(0.13, 0.11); PUT(vec3(0.70, 0.64, 0.52) * (1.0 - 0.55 * step(abs(e.y + 0.4 * e.x), 0.005) - 0.55 * step(abs(e.x - 0.35 * e.y), 0.005)), DISC(0.13, 0.11, 0.11))
          } else if (who < 5.5) { // seven pigeonholes for seven doors, and one more that he has swept out
            vec2 h = vec2((m.x + 0.28) / 0.14, m.y / 0.165), c = floor(h), f = fract(h); float has = fract(sin(dot(c, vec2(7.3, 3.1))) * 91.7);
            vec3 w = vec3(0.30, 0.18, 0.09); if (min(f.x, f.y) > 0.09) { w = vec3(0.03, 0.02, 0.015); float lean = f.x + (f.y - 0.1) * 0.25 * (has - 0.5); if (f.y < 0.45 + 0.35 * has && lean > 0.2 && lean < 0.35 + 0.55 * has) w = mix(vec3(0.72, 0.68, 0.56), vec3(0.52, 0.38, 0.22), step(0.5, fract(lean * 6.0))); }
            PUT(w, step(abs(m.x), 0.28) * step(m.y, 0.66))
          } else if (who < 6.5) { // a boat whittled for somebody small, and two jars with something alive in them
            vec2 b = m - vec2(-0.08, 0.05); PUT(vec3(0.55, 0.16, 0.10), step(abs(b.x), 0.15 - 0.6 * max(0.0, 0.05 - b.y)) * step(abs(b.y - 0.01), 0.04 + 0.6 * b.x * b.x))
            PUT(vec3(0.72, 0.66, 0.50), step(0.012, b.x) * step(b.x, 0.12 * (1.0 - (b.y - 0.07) / 0.30)) * step(0.07, b.y) + step(0.012, -b.x) * step(-b.x, 0.075 * (1.0 - (b.y - 0.07) / 0.24)) * step(0.07, b.y)) PUT(vec3(0.16, 0.09, 0.05), step(abs(b.x), 0.005) * step(0.04, b.y) * step(b.y, 0.39))
            for (int k = 0; k < 2; k++) { float X = 0.15 + 0.105 * float(k); PUT(vec3(0.16, 0.22, 0.20) + 0.25 * step(0.030, abs(m.x - X)), BOX(X, 0.055, 0.040, 0.055)) PUT(vec3(0.07, 0.13, 0.04), step(abs(m.x - X), 0.028) * step(m.y, 0.035)) PUT(vec3(0.55, 0.42, 0.14), BOX(X, 0.115, 0.042, 0.010)) }
          } else if (who < 7.5) { // two china dogs that have not spoken since they were bought, and a clock between them
            for (int k = 0; k < 2; k++) { float s = k == 0 ? -1.0 : 1.0; vec2 b = vec2((m.x - 0.17 * s) * s, m.y); vec3 w = vec3(0.72, 0.70, 0.66);
              PUT(w, step(length((b - vec2(0.0, 0.075)) * vec2(1.35, 0.95)), 0.078) + step(length(b - vec2(-0.022, 0.175)), 0.043)) PUT(vec3(0.40, 0.18, 0.08), step(length((b - vec2(0.010, 0.170)) * vec2(1.6, 0.9)), 0.030) + step(length(b - vec2(0.030, 0.085)), 0.024)) PUT(vec3(0.02), step(length(b - vec2(-0.038, 0.182)), 0.007)) }
            PUT(vec3(0.10, 0.20, 0.17), DISC(0.0, 0.085, 0.074)) PUT(vec3(0.74, 0.72, 0.62), DISC(0.0, 0.085, 0.056)) PUT(vec3(0.03), step(abs(m.x), 0.004) * step(0.085, m.y) * step(m.y, 0.13) + step(abs(m.y - 0.085), 0.004) * step(0.0, m.x) * step(m.x, 0.032))
          } else { // nothing but what the spiders have done with it
            vec2 c = vec2(1.0 - wE.x, 1.0 - wE.y); float a = atan(c.y, c.x), l = length(c);
            PUT(vec3(0.20, 0.20, 0.19), (step(abs(fract(a * 5.1) - 0.5), 0.030 / max(l, 0.08)) * 0.8 + step(abs(fract((l + 0.05 * cos(a * 32.0)) * 7.0) - 0.5), 0.07)) * step(l, 0.95) * 0.55)
            day += 0.045 * texture2D(tNoise, wE * 0.4).r;
          }
          #undef PUT
          #undef BOX
          #undef DISC
          day = mix(day, it * 0.75, on);
          day = mix(day, cloth * 0.55, cur);
          bc = day;
          float lampG = 1.0 / (1.0 + 2.2 * dot(ro - vec2(0.25, 0.15), ro - vec2(0.25, 0.15)));
          vec3 lit = vec3(1.0, 0.50, 0.17) * (0.30 + 1.5 * lampG);
          lit = mix(lit, it * vec3(1.0, 0.62, 0.30) * 0.35, on * (who < 0.5 ? 0.8 : 0.9));
          lit = mix(lit, cloth * vec3(1.0, 0.58, 0.28) * (0.35 + 0.9 * lampG), cur);
          float fr = 0.06 + 0.75 * pow(1.0 - min(into, 1.0), 3.0);
          vec3 mir = reflect(vv, bn); mir.y = abs(mir.y);
          if (aYule > 0.5) { // a candle on the sill, to light a stranger home; it burns whether or not anyone is in
            float eye = distance(vWP, cameraPosition), grow = clamp(1.0 + eye * 0.028, 1.0, 5.0), dark = max(max(aNight, aStorm), smoothstep(0.30, 0.02, aDiscDir.y)), q = seedW * 40.0 + vWP.x;
            vec2 k = wE + slide * 0.05 - vec2(-0.32, -1.0), fl = k - vec2(0.012 * sin(aTime * 5.3 + q), 0.86);
            float flick = 0.92 + 0.08 * sin(aTime * 9.1 + q) * sin(aTime * 5.7 + q), wax = step(abs(k.x), 0.05) * step(k.y, 0.70);
            float flame = smoothstep(1.0, 0.25, length(vec2(fl.x * (13.0 + 6.0 * clamp(fl.y * 6.0, 0.0, 1.0)), fl.y * 5.6) / grow));
            float candle = 1.0;
            for (int i = 0; i < 3; i++) if (distance(vWP.xz, uSills[i].xy) < 6.2) candle = uSills[i].z;
            lit *= mix(1.0, 0.26, dark) * mix(0.10, 1.0, candle);
            bc = mix(bc, vec3(0.70, 0.64, 0.50), wax);
            totalEmissiveRadiance += (vec3(1.0, 0.50, 0.15) * exp(-dot(fl, fl) * 2.2) * mix(0.18, 1.25, dark) * mix(cloth + 0.35, vec3(1.0), 1.0 - 0.6 * cur) + vec3(1.0, 0.74, 0.34) * flame * mix(2.2, 9.0, dark)
              + vec3(0.9, 0.55, 0.25) * wax * smoothstep(0.1, 0.7, k.y) * 0.8 * dark) * flick * candle;
          }
          totalEmissiveRadiance += lit * home * mix(0.55, 1.7, max(aNight, aStorm)) * (0.96 + 0.04 * sin(aTime * 5.0 + seedW * 40.0)) + skAir(mir) * fr * (1.0 - 0.5 * home * aNight);
        } else {
          int gi = int(floor(fract(vSurf + 0.001) * 10.0 + 0.5));
          for (int i = 0; i < 10; i++) if (i == gi) glowing = uGlow[i];
          if (aYule > 0.5) for (int i = 0; i < 3; i++) if (distance(vWP.xz, uSills[i].xy) < 6.2) glowing *= mix(0.03, 1.0, uSills[i].z);
          glowCol = gi < 5 || gi == 9 ? vec3(1.0, 0.56, 0.20) : gi == 5 ? vec3(1.0, 0.62, 0.20) : gi == 6 ? vec3(0.16, 0.95, 0.80) : gi == 7 ? vec3(0.62, 0.40, 1.0) : vec3(1.0, 0.34, 0.52);
        }
        if (aSnow > 0.01 && aRoom.w < 0.5 && (sf < 5.5 || sf > 7.5) && sf < 10.5) { // a dusting, thickest where nothing sheds it
          float fall = texture2D(tNoise, vWP.xz * 0.21).r * 0.55 + texture2D(tNoise, vWP.xz * 1.7).a * 0.45;
          if (sf > 4.5) { // on a roof it goes from the bottom of each slate, or in combed streaks down thatch, and slips near the eaves
            float near = smoothstep(70.0, 22.0, distance(vWP, cameraPosition));
            float comb = sf < 5.5 ? 0.55 * texture2D(tNoise, roofAt * vec2(0.22, 0.09)).a + 0.25 * nb + 0.20 * skTile : 0.6 * texture2D(tNoise, vEdge * vec2(0.85, 0.12)).a + 0.4 * texture2D(tNoise, vEdge * vec2(2.3, 0.21) + 0.3).a;
            fall = 0.34 + 0.52 * comb + (sf < 5.5 ? -0.34 * near * smoothstep(0.80, 0.95, fract(roofAt.y)) * (0.4 + 0.6 * nb) : 0.0);
          }
          float lie = smoothstep(0.34, 0.72, bn.y) * smoothstep(1.8, 3.4, vWP.y) * smoothstep(0.60 - 0.46 * aSnow - 0.4 * aDeep, 0.94 - 0.36 * aSnow - 0.4 * aDeep, fall + 0.10 * bn.y) * (1.0 - skTomb(vWP).z);
          float cold = sf < 4.5 ? max(aDeep, smoothstep(5.0, 24.0, vWP.y)) : 1.0; lie *= cold; // what stands on the shore is no whiter than the grass around it
          bc = mix(bc, vec3(0.95, 0.99, 1.02) * dot(bc, vec3(0.30, 0.58, 0.12)), 0.5 * cold * smoothstep(0.34, 0.72, bn.y) * smoothstep(1.8, 3.4, vWP.y));
          bc = mix(bc, vec3(0.80, 0.84, 0.90) * (0.92 + 0.16 * fall), lie * 0.92);
        }
        bool heart = vEdge.x < -50.0 && vEdge.y > 1.5; float open1 = heart ? 0.0 : vEdge.x < -50.0 ? (1.0 - vEdge.y) * (1.0 - vEdge.y) : 1.0;${table ? '' : ' open1 *= 1.0 - smoothstep(0.66, 0.94, pebble);'}
        if (aSoak > 0.02 && aRoom.w < 0.5 && ((sf > 0.95 && sf < 1.5) || (sf > 4.5 && sf < 5.5))) { // rain on stone and slate: darker, and what lies open to the sky holds a film of it
          float drench = aSoak * (1.0 - skTomb(vWP).z) * smoothstep(0.0, 0.6, vWP.y), film = smoothstep(0.25, 0.85, bn.y) * smoothstep(0.34, 0.62, na * 0.45 + nb * 0.55 + 0.10);
          if (sf > 4.5) film = 0.10 + 0.22 * skTile; // a pitched roof holds no puddles: every slate has its own thin shine
          vec3 vv = normalize(vWP - cameraPosition), wnn = normalize(soft + skDent * 0.7 + vec3(0.0, sf > 4.5 ? 0.0 : 0.8, 0.0) * film);
          bc *= mix(1.0, 0.70, drench);
          totalEmissiveRadiance += skAir(reflect(vv, wnn)) * (0.05 + 0.95 * pow(1.0 - max(dot(-vv, wnn), 0.0), 5.0)) * drench * (0.18 + 0.62 * film) * open1; // no sky reaches what is shut in between two stones
        }
        bc *= mix(1.0, 0.76, aStorm);
        if (heart) { // small stones packed in behind the big ones, each in the shade of the next
          vec2 hq = tq * vec2(8.0, 11.0), hi = floor(hq), hf = hq - hi; float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), c = mod(hi + o, 233.0), h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453), v = o + 0.12 + 0.76 * h - hf; float d = dot(v, v); if (d < d1) { d2 = d1; d1 = d; id = h; } else d2 = min(d2, d); }
          bc = vec3(0.150, 0.146, 0.136) * (0.30 + 0.60 * id.x + 0.30 * nb) * smoothstep(0.0, 0.17, sqrt(d2) - sqrt(d1)) * (1.0 - 0.8 * d1) * ${table ? '1.35' : '0.5'};
        } else if (vEdge.x < -50.0) bc *= 1.0 - vEdge.y; // how shut in a rounded stone is at its rim; not in its own colour, which the pictures on it are placed by
        ${table ? '' : 'bc *= 1.0 - 0.74 * smoothstep(0.82, 1.04, pebble + (nb - 0.5) * 0.12);'}
        diffuseColor.rgb = bc;
        totalEmissiveRadiance += glowCol * glowing * 2.6;`);
  };
  void shared;
  return m;
}
