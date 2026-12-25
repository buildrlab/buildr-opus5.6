/** The road as the bicycle knows it: a point every metre, with its fall and how hard it bends. `side` is metres to the right of the crown. */
export interface Mark {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Road {
  readonly length: number;
  /** To the edge of the tar, and to the lip of the ditch. */
  readonly half: number;
  readonly lip: number;
  private x: Float32Array;
  private y: Float32Array;
  private z: Float32Array;
  private yaw: Float32Array;
  /** 1 / radius, positive to the left. */
  private k: Float32Array;
  private fall: Float32Array;

  constructor(line: readonly { x: number; y: number; z: number }[], tar: number, verge: number) {
    this.half = tar / 2;
    this.lip = this.half + verge;
    const run = [0];
    for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
    const n = Math.floor(run[run.length - 1]) + 1;
    this.length = n - 1;
    const from = ([this.x, this.y, this.z, this.yaw, this.k, this.fall] = Array.from({ length: 6 }, () => new Float32Array(n)));
    for (let i = 0, j = 0; i < n; i++) {
      while (j < line.length - 2 && run[j + 1] < i) j++;
      const u = (i - run[j]) / (run[j + 1] - run[j]);
      const [a, b, c, d] = [line[Math.max(0, j - 1)], line[j], line[j + 1], line[Math.min(line.length - 1, j + 2)]];
      (['x', 'y', 'z'] as const).forEach((q, m) => {
        from[m][i] = b[q] + 0.5 * u * (c[q] - a[q] + u * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + u * (3 * (b[q] - c[q]) + d[q] - a[q])));
      });
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      this.yaw[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
      this.fall[i] = (this.y[a] - this.y[b]) / (b - a);
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2);
      const b = Math.min(n - 1, i + 2);
      this.k[i] = wrap(this.yaw[b] - this.yaw[a]) / (b - a);
    }
  }

  private read(of: Float32Array, s: number): number {
    const at = Math.min(this.length, Math.max(0, s));
    const i = Math.min(this.length - 1, Math.floor(at));
    return of[i] + (of[i + 1] - of[i]) * (at - i);
  }
  bend(s: number): number {
    return this.read(this.k, s);
  }
  /** Metres down for each metre on. */
  slope(s: number): number {
    return this.read(this.fall, s);
  }
  heading(s: number): number {
    const at = Math.min(this.length, Math.max(0, s));
    const i = Math.min(this.length - 1, Math.floor(at));
    return this.yaw[i] + wrap(this.yaw[i + 1] - this.yaw[i]) * (at - i);
  }
  /** Beyond either end it carries straight on. */
  at(s: number, side: number, out: Mark): Mark {
    const yaw = this.heading(s);
    const over = s < 0 ? s : s > this.length ? s - this.length : 0;
    out.x = this.read(this.x, s) + Math.sin(yaw) * over - Math.cos(yaw) * side;
    out.z = this.read(this.z, s) + Math.cos(yaw) * over + Math.sin(yaw) * side;
    out.y = this.read(this.y, s);
    out.yaw = yaw;
    return out;
  }
  /** Where on it a place is, looking only a few metres either way of `s`. */
  find(x: number, z: number, s: number, out: { s: number; side: number }): void {
    let at = s;
    // Each pass takes off what is left over along the road there.
    for (let i = 0; i < 4; i++) {
      this.at(at, 0, m);
      const dx = x - m.x;
      const dz = z - m.z;
      const on = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw);
      const side = -dx * Math.cos(m.yaw) + dz * Math.sin(m.yaw);
      at += on / Math.max(0.45, 1 + this.bend(at) * side);
      out.side = side;
    }
    out.s = Math.min(s + 6, Math.max(s - 6, at));
  }
  /** The most the road bends between two places, and where. */
  worst(from: number, to: number, out: { s: number; k: number }): void {
    out.k = 0;
    out.s = to;
    for (let s = Math.max(0, Math.ceil(from)); s <= Math.min(this.length, to); s++) {
      const k = Math.abs(this.k[s]);
      if (k > out.k) {
        out.k = k;
        out.s = s;
      }
    }
  }
}
const m: Mark = { x: 0, y: 0, z: 0, yaw: 0 };
