/**
 * What she does with herself when nobody is asking anything of her: small things, one at a time with
 * a rest between, picked by what she has just been doing and who is beside her.
 */
import { clamp, lerp, smooth } from '../rig';

type Kind = 'scan' | 'lantern' | 'scarf' | 'brow' | 'back' | 'sky' | 'hip' | 'dog' | 'winded' | 'pockets' | 'strap' | 'hair';
/** Seconds each takes, and how often it is chosen. */
const TABLE: Record<Kind, readonly [number, number]> = {
  scan: [5.2, 3],
  lantern: [4.2, 1.6],
  scarf: [3, 1.5],
  brow: [2.4, 1.6],
  back: [4.4, 1.3],
  sky: [4.6, 1.4],
  hip: [7.5, 2.2],
  dog: [4, 3],
  winded: [4.2, 0],
  pockets: [9.5, 3],
  strap: [2.8, 1.8],
  hair: [3.4, 1.6],
};
const KINDS = Object.keys(TABLE) as Kind[];
/** What she still does when somebody is dead. */
const GRAVE: Kind[] = ['scan', 'lantern', 'scarf', 'strap', 'winded'];
/** Those that need her head; in the others she may look at whatever she likes. */
const HEAD: Kind[] = ['scan', 'lantern', 'back', 'sky', 'winded', 'scarf', 'brow', 'strap', 'hair'];

/** The parts of a pose that this touches. */
export interface Loose {
  lean: number;
  curve: number;
  twist: number;
  drop: number;
  headPitch: number;
  headYaw: number;
  lx: number;
  ly: number;
  lz: number;
  lw: number;
  rx: number;
  ry: number;
  rz: number;
}

export class Idling {
  /** What she is at, or null between two of them. */
  kind: Kind | null = null;
  /** How far into it she is, 0..1. */
  w = 0;
  private t = 0;
  private wait = 2.4;
  /** Not the same little habit first every time. */
  private n = Math.floor(Math.random() * 400);
  private last: Kind | null = null;
  private side = 1;
  /** How much of her right hand it wants, when there is no lantern in it. */
  right = 0;
  /** True for the one frame in which she has patted her leg. */
  called = false;
  /** 0..1, the wind on her. It gets into her hair. Set by the owner. */
  wind = 0;

  private chance(k: number) {
    const r = Math.sin(this.n * 12.9898 + k * 78.233) * 43758.5453;
    return r - Math.floor(r);
  }

  /** Something terrible has happened: she stands and looks about her, holds on to her strap or her scarf, and does not fuss with her hair. */
  grave = false;
  /** 0..1: enough light in the sky to want a hand over her eyes. */
  sun = 1;

  /** True for what her hands do on her own body, and not to something beside it. */
  get near(): boolean {
    return this.kind !== null && this.kind !== 'dog' && this.kind !== 'lantern' && this.kind !== 'winded';
  }

  get head(): boolean {
    return this.kind !== null && HEAD.includes(this.kind);
  }

  /** `free` while she stands with nothing to do; `puffed` 0..1; `dog` how far off he is; `lit` whether there is a flame to look at. */
  step(dt: number, free: boolean, puffed: number, dog: number, lit: boolean): void {
    this.called = false;
    this.right = 0;
    if (!free) {
      this.kind = null;
      this.w = 0;
      // Out of breath she wants a hand on her knee at once; otherwise she just stands for a moment.
      this.wait = puffed > 0.55 ? 0.5 : 2.4;
      return;
    }
    if (!this.kind) {
      this.wait -= dt;
      if (this.wait < 0) this.next(puffed, dog, lit);
      return;
    }
    const was = this.t;
    this.t += dt;
    const long = TABLE[this.kind][0];
    this.w = smooth(0, 0.55, this.t) * smooth(long, long - 0.7, this.t);
    if (this.kind === 'dog' && was < 1.3 && this.t >= 1.3) this.called = true;
    if (this.t >= long) {
      this.kind = null;
      this.w = 0;
      this.wait = 1.2 + 3.2 * this.chance(3);
    }
  }

  private next(puffed: number, dog: number, lit: boolean) {
    this.n++;
    this.t = 0;
    this.side = this.chance(1) < 0.5 ? 1 : -1;
    if (puffed > 0.55 && this.last !== 'winded') {
      this.kind = this.last = 'winded';
      return;
    }
    const odds = (k: Kind) =>
      k === this.last || (this.grave && !GRAVE.includes(k))
        ? 0
        : k === 'dog'
          ? dog < 3.5
            ? TABLE.dog[1]
            : 0
          : k === 'lantern' && !lit
            ? 0.4
            : (k === 'pockets' || k === 'strap') && lit
              ? 0
              : k === 'brow'
                ? TABLE.brow[1] * (puffed > 0.15 ? 1 + 2 * puffed : 0.45 * this.sun)
                : k === 'hair'
                  ? TABLE.hair[1] * (1 + 9 * Math.min(0.5, this.wind))
                  : TABLE[k][1];
    let left = KINDS.reduce((s, k) => s + odds(k), 0) * this.chance(2);
    this.kind = 'scan';
    for (const k of KINDS) {
      left -= odds(k);
      if (left <= 0 && odds(k) > 0) {
        this.kind = k;
        break;
      }
    }
    this.last = this.kind;
  }

  /** Lays what she is doing over the pose she would otherwise be in. */
  apply(W: Loose): void {
    if (!this.kind) return;
    const { t, w, side } = this;
    const to = (k: keyof Loose, v: number) => (W[k] = lerp(W[k], v, w));
    const left = (x: number, y: number, z: number) => {
      to('lx', x);
      to('ly', y);
      to('lz', z);
      W.lw = Math.max(W.lw, w);
    };
    switch (this.kind) {
      case 'scan': {
        // One way, a pause on what is there, and round to the other.
        const a = side * (smooth(0.2, 1.3, t) - 1.75 * smooth(2.3, 3.6, t));
        W.headYaw += 0.85 * a;
        W.twist += 0.4 * a;
        W.headPitch -= 0.04 * w;
        break;
      }
      case 'lantern':
        to('rx', -0.15);
        to('ry', 1.2 + 0.015 * Math.sin(t * 5));
        to('rz', 0.36);
        W.headPitch += 0.34 * w;
        W.headYaw -= 0.3 * w;
        W.curve += 0.05 * w;
        break;
      case 'scarf': {
        // Pulled up twice, chin out of the way.
        const tug = 0.022 * Math.sin(clamp((t - 0.7) / 1.4) * Math.PI * 4);
        left(0.07, 1.335 + tug, 0.19);
        W.headPitch -= 0.13 * w;
        W.headYaw -= 0.12 * w;
        break;
      }
      case 'brow': {
        // The back of the wrist across, from one temple to the other.
        const across = smooth(0.5, 1.5, t);
        left(lerp(0.08, 0.17, across), 1.57, lerp(0.175, 0.14, across));
        W.headPitch += 0.1 * w;
        W.headYaw -= 0.1 * w;
        break;
      }
      case 'back': {
        const k = Math.sin(clamp(t / 4.4) * Math.PI);
        left(0.13, 1.04, -0.17);
        W.curve -= 0.2 * k;
        W.lean -= 0.05 * k;
        W.headPitch -= 0.22 * k;
        W.twist += 0.12 * side * Math.sin(t * 1.5) * w;
        break;
      }
      case 'sky':
        W.headPitch -= 0.4 * w;
        W.headYaw += 0.4 * side * w * Math.sin(0.5 + t * 0.35);
        W.curve -= 0.07 * w;
        break;
      case 'pockets':
        // Both hands down in the coat, shoulders up a little, and a slow rock on her feet.
        left(0.158, 0.885, 0.035);
        to('rx', -0.158);
        to('ry', 0.885);
        to('rz', 0.035);
        this.right = w;
        W.curve += 0.05 * w;
        W.lean += 0.025 * Math.sin(t * 1.3) * w;
        W.headYaw += 0.35 * side * Math.sin(t * 0.55) * w;
        break;
      case 'strap': {
        // The bag has slipped: a thumb under the strap at her chest, and a shrug to settle it.
        const tug = Math.max(0, Math.sin(clamp((t - 0.8) / 1.1) * Math.PI * 2));
        to('rx', -0.045);
        to('ry', 1.235 + 0.035 * tug);
        to('rz', 0.2);
        this.right = w;
        W.twist -= 0.1 * tug;
        W.curve -= 0.05 * tug;
        W.headPitch += 0.16 * w;
        W.headYaw -= 0.18 * w;
        break;
      }
      case 'hair': {
        // Out from inside the collar at the back of her neck, and a shake of the head after it.
        const lift = smooth(0.8, 1.7, t);
        left(lerp(0.135, 0.18, lift), lerp(1.43, 1.47, lift), lerp(-0.07, -0.1, lift));
        W.headPitch += 0.14 * w;
        W.headYaw += 0.16 * w * Math.sin(t * 7) * smooth(1.7, 2.1, t);
        break;
      }
      case 'hip':
        left(0.235, 1.01, 0.035);
        W.twist += 0.1 * w;
        break;
      case 'dog': {
        // Pats her leg, twice and twice again.
        const pat = Math.max(0, Math.sin((t - 0.9) * 13)) * (t > 0.9 && t < 2.6 ? 1 : 0);
        left(0.225 + 0.05 * pat, 0.79 + 0.02 * pat, 0.13 + 0.05 * pat);
        W.lean += 0.13 * w;
        W.curve += 0.08 * w;
        W.drop += 0.015 * w;
        break;
      }
      case 'winded': {
        // Down on one arm till the breath comes back, and up again.
        const k = smooth(0, 0.7, t) * smooth(3.7, 2.7, t);
        left(0.16, 0.71, 0.2);
        W.lean += 0.42 * k;
        W.curve += 0.14 * k;
        W.drop += 0.05 * k;
        W.headPitch -= 0.12 * k;
        to('ry', 0.82);
        to('rx', -0.34);
        break;
      }
    }
  }
}
