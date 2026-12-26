/** Keeping time to the band: who claps, how, and who would rather tap a foot. All of it goes by the beats that are really being played. */
import type { PersonId } from '../../story/people';
import type { Ctx } from '../../core/types';
import { clamp, lerp, smooth } from '../rig';
import type { Body } from './body';

/** The beat as somebody listening has it: when the last one was, and how far apart they come. */
export class Pulse {
  private time = 0;
  private last = -9;
  private gap = 0.5;
  /** Beats counted, so that nobody skips one when the band pulls the time about. */
  private count = 0;
  private slow = false;
  /** 0..1, how far they have all taken it up. */
  on = 0;
  /** It broke off, and nobody stirs until it is taken up again. */
  still = false;
  readonly off: () => void;

  constructor(ctx: Ctx) {
    const offs = [
      ctx.events.on('music:beat', () => this.hear()),
      ctx.events.on('music:tune', ({ kind }) => (this.slow = kind === 'air')),
      // The tune has stopped short, and every hand with it.
      ctx.events.on('ending:gap', () => {
        this.last = -9;
        this.still = true;
      }),
    ];
    this.off = () => offs.forEach((f) => f());
  }
  private hear(): void {
    const gap = this.time - this.last;
    if (gap < 0.12) return;
    if (gap < 1.3) this.gap = lerp(this.gap, gap, 0.4);
    this.last = this.time;
    this.still = false;
    this.count++;
  }
  update(dt: number): void {
    this.time += dt;
    const heard = !this.slow && this.time - this.last < Math.max(0.9, this.gap * 2.2);
    this.on = clamp(this.on + (heard ? dt * 0.7 : -dt * 2.5));
  }
  /** Beats so far, with the part of the one that is going. */
  get at(): number {
    return this.count + Math.min(0.999, (this.time - this.last) / this.gap);
  }
}

/** How far apart the hands are, 0..1, `u` of the way from one clap to the next: they part at once, hang, and come together quickly, a hair early. */
const apart = (u: number) => smooth(0.02, 0.32, u) * smooth(0.93, 0.6, u);

/**
 * Two hands that meet palm to palm at x, y, z with the fingers up and forward, the elbows by the ribs.
 * `wide` is how far they part, `slant` tips the pair over, so that one comes down into the other.
 */
function together(b: Body, x: number, y: number, z: number, gap: number, wide: number, slant: number, up: number): void {
  const [c, s] = [Math.cos(slant), Math.sin(slant)];
  for (const S of [1, -1] as const) {
    const h = b.want.hand(S);
    // The lower hand holds still and the upper does the work, the more so the more they are tipped.
    const share = S > 0 ? lerp(0.5, 0.18, Math.abs(s)) : lerp(0.5, 0.82, Math.abs(s));
    const d = S * (0.01 + gap * wide * share);
    h.at.set(x + c * d, y - s * d, z);
    h.fingers.set(-0.12 * S * (1 - gap) + 0.16 * S * gap, up, 1 - 0.45 * up);
    h.palm.set(-S * c, S * s, 0);
    h.pole.set(0.22, -1, -0.35);
    h.spread(0.94);
  }
}

/** Puts somebody who is standing in time with the music, `since` seconds after they began. Returns false when they would only stand there. */
export function keepTime(id: PersonId, b: Body, pulse: Pulse, since = 9): boolean {
  const { on } = pulse;
  if (on < 0.05) return false;
  const W = b.want;
  const { at } = pulse;
  const u = at % 1;
  const hit = Math.exp(-u * 7) * on;
  const which = Math.floor(at) % 2 ? 1 : -1;
  /** Hands still going up to where they clap move at the pace of hands; after that they must keep up. */
  const quick = lerp(7, 45, smooth(0.25, 0.7, on) * smooth(0.2, 0.9, since));
  b.busyHands = 1;
  b.glad = 0.85;
  W.nod = 0.05 * hit;
  // The whole body gives a little, from one foot to the other.
  W.hips.x += 0.016 * Math.sin((at * Math.PI) / 2);
  W.hips.y -= 0.006 * hit;
  switch (id) {
    case 'packie':
      // Thumbs in his belt, and a foot going.
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.165 * S, 0.985, 0.115);
        h.fingers.set(-0.75 * S, -0.62, 0.2);
        h.palm.set(-0.3 * S, 0, -1);
        h.pole.set(1, -0.25, -0.7);
        h.spread(0.35);
      }
      b.kick(1, 0.07 * apart(u) * on);
      W.nod = 0.1 * hit;
      return true;
    case 'delia':
      // A bit of her apron in each hand, and all of her going from side to side.
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.15 * S, 0.87 + 0.018 * Math.sin((at * Math.PI) / 2) * S * on, 0.21);
        h.fingers.set(-0.35 * S, -0.9, 0.2);
        h.palm.set(-0.35 * S, 0, -1);
        h.pole.set(0.9, -0.4, -0.6);
        h.spread(0.12);
      }
      W.hips.x += 0.024 * Math.sin((at * Math.PI) / 2) * on;
      W.chest.z -= 0.04 * Math.sin((at * Math.PI) / 2) * on;
      W.tip = 0.09 * Math.sin((at * Math.PI) / 2) * on;
      return true;
    case 'nora':
      // An arm round herself and a hand on her heart, where two fingers keep the time. She has heard it before.
      W.L.at.set(-0.12, 1.06, 0.205);
      W.L.fingers.set(-0.95, 0.12, -0.15);
      W.L.palm.set(0, 0, -1);
      W.L.pole.set(0.6, -1, -0.1);
      W.L.spread(0.55);
      W.R.at.set(0.035, 1.265, 0.185);
      W.R.fingers.set(0.8, 0.55, 0.05);
      W.R.palm.set(0, 0, -1);
      W.R.pole.set(0.55, -1, 0);
      W.R.spread(0.6);
      W.R.open[0] = W.R.open[1] = 0.6 + 0.35 * apart(u) * on;
      W.nod = 0.05 + 0.03 * hit;
      W.tip = 0.08;
      b.quick = quick;
      return true;
    case 'tadhg': {
      // Too fast, and he couldn't care less.
      const own = (at * 1.62) % 1;
      together(b, 0.0, 1.2, 0.25, apart(own), 0.3, 0.12, 0.75);
      W.hips.y += 0.02 * Math.sin(Math.PI * own) - 0.015;
      b.glad = 1;
      break;
    }
    case 'sorcha':
      // Up by her shoulder, where she can hear it.
      together(b, 0.13, 1.33, 0.2, apart(u), 0.2, 0.3, 1);
      W.tip = -0.09;
      W.chest.y += 0.12;
      break;
    case 'ingrid':
      // Arms folded, counting the bars on her sleeve, and a toe that she hasn't noticed.
      W.R.at.set(0.105, 1.115, 0.215);
      W.R.fingers.set(0.95, 0.22, -0.18);
      W.R.palm.set(0, -0.15, -1);
      W.L.at.set(-0.12, 1.085, 0.14);
      W.L.fingers.set(-0.85, 0.12, -0.55);
      W.L.palm.set(0, 0, -1);
      for (const S of [1, -1] as const) {
        W.hand(S).pole.set(0.75, -0.8, 0.05);
        W.hand(S).spread(0.5);
      }
      W.R.open[Math.floor(at) % 4] += 0.4 * apart(u) * on;
      b.kick(-1, 0.05 * apart(u) * on);
      b.glad = 0.6;
      b.quick = quick;
      return true;
    case 'grainne':
      together(b, -0.02, 1.26, 0.27, apart(u), 0.27, -0.1, 0.85);
      W.hips.y -= 0.022 * hit;
      b.kick(which, 0.07 * apart(u) * on);
      break;
    default: {
      // A thumb behind the strap, and the other hand playing it on the lid of his bag.
      const { L, R } = W;
      const up = apart(u) * on;
      R.at.set(-0.03, 1.275, 0.178);
      R.fingers.set(0.62, 0.5, -0.1);
      R.palm.set(0.25, 0, -1);
      R.pole.set(0.5, -1, 0);
      R.spread(0.14);
      L.at.set(0.3, 1.0 + 0.035 * up, 0.13);
      L.fingers.set(-0.25, -0.15 + 0.3 * up, 1);
      L.palm.set(-0.2, -1, 0);
      L.pole.set(0.7, -0.4, -0.8);
      L.spread(0.7);
      W.nod = 0.07 * Math.exp(-((at / 2) % 1) * 5) * on;
    }
  }
  b.quick = quick;
  return true;
}
