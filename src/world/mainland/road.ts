/*
 * The one road across the mainland, from the cliffs at Bunglass over the bog, down Glengesh and out to the strand and the quay.
 * It is laid like a real one, in straights and arcs, and the ground is cut to fit it. The same on every island.
 */
export interface P { x: number; y: number; z: number }
/** Metres of tarmac, and of level verge beyond it each side. */
export const TAR = 4.5, VERGE = 1.6;

/** Lays a line from a place and a heading (0 is south, toward +z), one point about every `STEP` metres. */
const STEP = 3;
class Line {
  readonly pts: { x: number; z: number }[]; private left = 0;
  constructor(private x: number, private z: number, private yaw: number) { this.pts = [{ x, z }]; }
  /** Straight on for `l` metres, turning by `turn` radians evenly along the way. Turning left is positive. */
  run(l: number, turn = 0) {
    const n = Math.max(1, Math.round(l * 4)), d = l / n;
    for (let k = 0; k < n; k++) {
      this.yaw += turn / n / 2; this.x += Math.sin(this.yaw) * d; this.z += Math.cos(this.yaw) * d; this.yaw += turn / n / 2;
      this.left += d; if (this.left >= STEP) { this.left -= STEP; this.pts.push({ x: this.x, z: this.z }); }
    }
    return this;
  }
  bend(r: number, turn: number) { return this.run(Math.abs(turn) * r, turn); }
  end() { const l = this.pts[this.pts.length - 1]; if (Math.hypot(l.x - this.x, l.z - this.z) > 0.6) this.pts.push({ x: this.x, z: this.z }); return this.pts; }
}
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where the glen begins and ends, metres above the sea. */
export const GLEN_TOP = 112, GLEN_FOOT = 20;
/** Down Glengesh in riding order: over the lip, six hairpins down the headwall, then swinging along the floor of the glen. */
function glen(): P[] {
  const l = new Line(95, 300, 2.85);
  l.run(45).bend(28, 1.20);
  //      leg before it, radius, side
  const pins: [number, number, number][] = [[52, 12, -1], [84, 10.5, 1], [76, 13, -1], [92, 10, 1], [70, 12, -1], [88, 11, 1]];
  pins.forEach(([leg, r, side], k) => { l.run(leg * 0.45, 0.10 * side * (k % 2 ? -1 : 1)).run(leg * 0.55, -0.10 * side * (k % 2 ? -1 : 1)).bend(r, side * (k ? 2.72 : 2.55)); });
  l.run(58).bend(34, -1.28).run(66, 0.12).bend(75, 0.42).run(52).bend(70, -0.66).run(60, 0.06).bend(90, 0.34).run(46);
  const p = l.end(), run = [0]; for (let k = 1; k < p.length; k++) run.push(run[k - 1] + Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z));
  // nearly level over the lip and at the bridge, steepest on the headwall
  const L = run[run.length - 1], steep = (d: number) => (0.25 + 0.75 * smooth(8, 50, d)) * (0.18 + 0.82 * smooth(8, 60, L - d)) * (0.80 + 0.32 * smooth(L * 0.80, L * 0.42, d));
  const fall = [0]; for (let k = 1; k < p.length; k++) fall.push(fall[k - 1] + steep((run[k] + run[k - 1]) / 2) * (run[k] - run[k - 1]));
  const F = fall[fall.length - 1];
  return p.map((q, k) => ({ x: q.x, y: GLEN_TOP + (GLEN_FOOT - GLEN_TOP) * (fall[k] / F), z: q.z }));
}
export const GLEN = glen();
