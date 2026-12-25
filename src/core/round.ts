import { angleTo } from './math';

/** Whether she could not walk on from (fromX, fromZ) to (x, z). */
type Shut = (x: number, z: number, fromX: number, fromZ: number) => boolean;

const STRIDE = 0.45;
const TURN = Math.PI / 9;
/** A way round longer than this, in strides, is left for the player to find. */
const LONGEST = 90;
/** Having gone along something, she tries this far back towards the way she was asked to go. */
const BACK = TURN * 5;

/**
 * Somebody who walks straight at a house wants to be on the other side of it. After a moment of pushing
 * at the same spot she looks for the shorter way round, and takes it for as long as they keep pushing.
 */
export class Round {
  /** 1 or -1 while she is on her way round something, and 0 when she goes where she is told. */
  side: -1 | 0 | 1 = 0;
  /** True when she has been pushing in a pocket that has no way out of it on either side. */
  boxed = false;
  private farthest = 0;
  private pushed = 0;
  private asked = 0;
  private t = 0;
  private clear = 0;
  private turned = 0;

  constructor(private shut: Shut) {}

  reset(): void {
    this.side = 0;
    this.pushed = 0;
    this.boxed = false;
  }

  /** `wish` is the way the stick points. Returns the way to walk. */
  heading(dt: number, x: number, z: number, wish: number): number {
    if (!this.side) return wish;
    this.t += dt;
    if (this.t > 14 || Math.abs(angleTo(this.asked, wish)) > 0.9) {
      this.reset();
      return wish;
    }
    // The turn is kept from frame to frame, so it eases back over a stride and not at once.
    const turned = this.bend(x, z, wish, this.side, this.turned);
    this.clear = turned === 0 ? this.clear + dt : 0;
    if (this.clear > 0.5 || Number.isNaN(turned)) {
      this.reset();
      return wish;
    }
    this.turned = turned;
    return wish + this.side * turned;
  }

  /** After she has moved: `went` metres of the `meant` she would have gone with nothing in front of her. */
  moved(dt: number, x: number, z: number, wish: number, went: number, meant: number): void {
    if (this.side) return;
    this.pushed = went < meant * 0.3 ? this.pushed + dt : 0;
    if (this.pushed < 0.3) return;
    this.pushed = -0.7;
    this.farthest = 0;
    const left = this.length(x, z, wish, 1);
    const right = this.length(x, z, wish, -1);
    if (left === Infinity && right === Infinity) {
      this.boxed = this.farthest < 2.2;
      return;
    }
    this.side = left <= right ? 1 : -1;
    this.asked = wish;
    this.turned = 0;
    this.t = 0;
    this.clear = 0;
  }

  /**
   * The first open way from here, feeling along the thing on her left or right. `last` is how far she has turned from the way
   * asked for, and can go past half a circle: out of a corner she has to walk away before she can walk on. NaN if there is none.
   */
  private bend(x: number, z: number, wish: number, side: number, last: number): number {
    for (let o = Math.max(0, last - BACK), i = 0; i < 18; i++, o += TURN) {
      const s = Math.sin(wish + side * o);
      const c = Math.cos(wish + side * o);
      if (!this.shut(x + s * STRIDE, z + c * STRIDE, x, z) && !this.shut(x + s * STRIDE * 2, z + c * STRIDE * 2, x + s * STRIDE, z + c * STRIDE)) return o;
    }
    return NaN;
  }

  /** Strides to get round on one side, or Infinity. */
  private length(x: number, z: number, wish: number, side: number): number {
    const x0 = x;
    const z0 = z;
    let open = 0;
    let turned = 0;
    for (let i = 0; i < LONGEST; i++) {
      turned = this.bend(x, z, wish, side, turned);
      if (Number.isNaN(turned)) return Infinity;
      open = turned === 0 ? open + 1 : 0;
      const a = wish + side * turned;
      x += Math.sin(a) * STRIDE;
      z += Math.cos(a) * STRIDE;
      this.farthest = Math.max(this.farthest, Math.hypot(x - x0, z - z0));
      if (open > 3 && (x - x0) * Math.sin(wish) + (z - z0) * Math.cos(wish) > 1.2) return i;
    }
    return Infinity;
  }
}
