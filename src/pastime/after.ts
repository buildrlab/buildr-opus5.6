/** What passes between her and whoever she played, in the few seconds between the end of a game and its card. */
import * as THREE from 'three';
import { Rival } from '../alley/rival';
import { clamp, lerp, smooth } from '../core/math';
import type { Borrowed, Ctx, GameState, Life, World } from '../core/types';
import { Hold } from '../life/player/figure';

/** shake: hand to hand. spit: the same, on a wet palm, for a bargain. shoulder: a hand on hers, for somebody who lost. give: something of their own, out of their hands into hers. */
export type Way = 'shake' | 'spit' | 'shoulder' | 'give';

/** Seconds from the cut until the card may come, for each. */
const LONG: Record<Way, number> = { shake: 2.7, spit: 3.2, shoulder: 2.8, give: 2.9 };
/** How far apart they stand for it, in metres. */
const APART: Record<Way, number> = { shake: 0.98, spit: 0.98, shoulder: 0.7, give: 1.02 };
const WALK = 1.5;

const hand = new THREE.Vector3();
const mid = new THREE.Vector3();
const way3 = new THREE.Vector3();
const rise = (a: number, b: number, t: number): number => smooth(clamp((t - a) / (b - a)));

/** An arm that hangs. */
export function hang(h: Hold, S: 1 | -1): void {
  h.at.set(0.24 * S, 0.785, 0.045);
  h.fingers.set(0.05 * S, -1, 0.15);
  h.palm.set(-S, 0, 0.1);
  h.pole.set(0.6, -0.3, -0.9);
  h.spread(0.5);
}

/** From the world to the frame of somebody standing at `at`. */
function local(p: THREE.Vector3, at: THREE.Vector3, yaw: number, tall: number): THREE.Vector3 {
  const x = p.x - at.x;
  const z = p.z - at.z;
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return p.set((x * c - z * s) / tall, (p.y - at.y) / tall, (x * s + z * c) / tall);
}

/** One of a pair of hands under a folded thing `at`, `k` of the way to it, `by` in from its middle. */
function hold(h: Hold, S: 1 | -1, k: number, at: THREE.Vector3, by: number): void {
  h.at.lerp(at.set(at.x + 0.115 * S, at.y - 0.035, at.z - 0.03 - by), k);
  h.fingers.lerp(way3.set(-0.25 * S, 0.05, 1), k);
  h.palm.lerp(way3.set(-0.25 * S, 1, 0), k);
  h.pole.lerp(way3.set(0.55, -1, -0.4), k);
  h.spread(lerp(0.5, 0.78, k));
}

/** Somebody a game made for itself, as if they had been borrowed from the island. */
export function lend(root: THREE.Object3D, rig: Borrowed['rig'], tall: number, each?: (dt: number) => void): Borrowed {
  return {
    rig,
    tall,
    stand: (at, yaw, dt) => {
      root.position.copy(at);
      root.rotation.set(0, yaw, 0);
      each?.(dt);
    },
    back: () => {},
  };
}

export class Moment {
  on = false;
  private t = 0;
  private way: Way = 'shake';
  private other: Rival | null = null;
  private readonly at = new THREE.Vector3();
  private yaw = 0;
  private far = 0;
  private side: 1 | -1 = 1;
  private thing: THREE.Object3D | null = null;
  private readonly eyes = new THREE.Vector3();
  private readonly meet = { L: new Hold(), R: new Hold(), lean: 0 };

  constructor(
    private state: GameState,
    private world: World,
    private life: Life,
    /** The floor, where it is not the island itself. */
    private floor = (x: number, z: number): number => world.heightAt(x, z),
  ) {}

  /** There has been enough of it for the card to come up. */
  get told(): boolean {
    return !this.on || this.t > LONG[this.way];
  }

  /** She is at `at` facing `yaw`, and they come up to her from in front. `side` is where it is watched from: 1 is her left. `thing` is what is given, in the world. */
  begin(other: Rival, way: Way, at: THREE.Vector3, yaw: number, side: 1 | -1 = 1, thing: THREE.Object3D | null = null): void {
    const { player } = this.state;
    this.on = true;
    this.t = 0;
    this.other = other;
    this.way = way;
    this.at.copy(at);
    this.at.y = this.floor(at.x, at.z);
    this.yaw = yaw;
    this.side = side;
    this.far = APART[way] + 0.95;
    this.thing = thing;
    other.mood = 'play';
    other.live = false;
    other.t = 9;
    player.play = null;
    player.gesture = 'meet';
    player.meet = this.meet;
    player.eyes = this.eyes;
    this.place(0);
  }

  update(dt: number): void {
    if (!this.on) return;
    this.t += dt;
    this.place(dt);
  }

  private place(dt: number): void {
    const { t, way, at, yaw, meet, eyes, other: o } = this;
    const { player } = this.state;
    if (!o) return;
    player.position.copy(at);
    player.velocity.set(0, 0, 0);
    player.yaw = yaw;
    const near = APART[way];
    const before = this.far;
    this.far = Math.max(near, before - WALK * clamp((before - near) / 0.25 + 0.15) * dt);
    way3.set(Math.sin(yaw), 0, Math.cos(yaw));
    o.at.copy(at).addScaledVector(way3, this.far);
    o.at.y = this.floor(o.at.x, o.at.z);
    o.yaw = yaw + Math.PI;
    o.velocity.copy(way3).multiplyScalar(dt > 0 ? (this.far - before) / dt : 0);

    const { L, R } = o.hands;
    hang(meet.L, 1);
    hang(meet.R, -1);
    hang(L, 1);
    hang(R, -1);
    meet.lean = 0;
    o.lean = 0;
    // Into one another's faces, but down at the hands as they meet.
    eyes.copy(o.at).y += 1.55 * o.tall;
    o.eyes.copy(at).y += 1.55;

    if (way === 'shoulder') {
      // She has her head down, and then she hasn't.
      const on = rise(0.5, 1, t) * (1 - rise(2.5, 3, t));
      const pat = 0.055 * Math.abs(Math.sin((t - 1) * 6.6)) * rise(1, 1.1, t) * (1 - rise(1.9, 2, t));
      const low = 1 - rise(1.25, 1.8, t);
      eyes.addScaledVector(way3, -0.35 * low).y -= 1.2 * low;
      // The top of the shoulder that is across from their right hand.
      if (this.life.shoulder) this.life.shoulder(1, hand).y += 0.015 + pat;
      else hand.set(at.x + 0.165 * Math.cos(yaw), at.y + 1.42 + pat, at.z - 0.165 * Math.sin(yaw));
      local(hand, o.at, o.yaw, o.tall);
      this.reach(R, -1, on, hand);
      R.fingers.lerp(way3.set(0.05, -0.12, 1), on);
      R.palm.lerp(way3.set(0.15, -1, -0.1), on);
      R.pole.lerp(way3.set(0.7, -0.8, -0.2), on);
      R.spread(lerp(0.5, 0.8, on));
      o.lean = 0.05 * on;
      meet.lean = 0.07 * low;
      o.glad = 0.25 + 0.35 * on;
    } else if (way === 'give') {
      // Held out, taken, and brought in to be looked at.
      const out = rise(0.35, 0.85, t);
      const gone = rise(1.3, 1.65, t);
      const up = rise(0.6, 1.05, t);
      const had = rise(1.15, 1.7, t);
      way3.set(Math.sin(yaw), 0, Math.cos(yaw));
      mid.copy(at).lerp(o.at, 0.5).y += 1.06;
      // Where it is: in against them, then between the two, then in against her.
      hand.copy(o.at).addScaledVector(way3, -0.3).y += 1.02;
      hand.lerp(mid, out);
      mid.copy(at).addScaledVector(way3, 0.31).y += 1.08;
      hand.lerp(mid, had);
      this.thing?.position.copy(hand);
      if (this.thing) this.thing.rotation.set(0, yaw, 0);
      mid.copy(hand);
      for (const S of [1, -1] as const) {
        hold(S > 0 ? meet.L : meet.R, S, up, local(hand.copy(mid), at, yaw, 1), 0.02);
        hold(S > 0 ? L : R, S, 1 - gone, local(hand.copy(mid), o.at, o.yaw, o.tall), -0.02);
      }
      const look = rise(0.5, 0.8, t) * (1 - rise(1.9, 2.2, t));
      eyes.addScaledVector(way3, -0.45 * look).y -= 0.62 * look;
      o.glad = 0.3 + 0.4 * gone;
    } else {
      const spat = way === 'spit' ? 0.62 : 0;
      const s = t - spat;
      if (spat) {
        // The palm up to the mouth, and away again.
        const up = rise(0.02, 0.28, t) * (1 - rise(0.42, 0.62, t));
        R.at.lerp(way3.set(-0.015, 1.47, 0.215), up);
        R.fingers.lerp(way3.set(0.75, 0.45, 0.1), up);
        R.palm.lerp(way3.set(0, 0.55, -0.85), up);
        R.pole.lerp(way3.set(0.9, -0.6, 0), up);
        R.spread(lerp(0.5, 0.9, up));
        o.nod = 0.3 * rise(0.2, 0.3, t) * (1 - rise(0.34, 0.5, t));
        // She sees it, and there is nothing to be done about it.
        eyes.y -= 0.12 * up;
      }
      const hers = rise(0.4, 0.8, s) * (1 - rise(2.15, 2.6, s));
      const theirs = rise(0.32, 0.8, s) * (1 - rise(2.15, 2.6, s));
      const held = rise(0.74, 0.86, s) * (1 - rise(2.02, 2.15, s));
      const pump = 0.045 * Math.sin((s - 0.86) * 11.5) * rise(0.86, 0.95, s) * (1 - rise(1.75, 1.95, s));
      mid.copy(at).lerp(o.at, 0.5).y += 1.03 + pump;
      hand.copy(mid);
      local(hand, at, yaw, 1);
      this.reach(meet.R, -1, hers, hand);
      hand.copy(mid);
      local(hand, o.at, o.yaw, o.tall);
      this.reach(R, -1, theirs, hand);
      for (const [h, k] of [
        [meet.R, hers],
        [R, theirs],
      ] as const) {
        h.fingers.lerp(way3.set(0.12, 0.05, 1), k);
        h.palm.lerp(way3.set(1, 0, -0.05), k);
        h.pole.lerp(way3.set(0.55, -1, -0.3), k);
        h.spread(lerp(lerp(0.5, 0.92, k), 0.42, held), undefined, lerp(0.7, 0.55, held));
      }
      const look = rise(0.5, 0.7, s) * (1 - rise(0.85, 1.1, s));
      eyes.y -= 0.35 * look;
      meet.lean = 0.05 * hers;
      o.lean = 0.06 * theirs;
      o.glad = 0.3 + 0.5 * held;
    }
    o.handsW = 1;
  }

  /** Moves a hand towards a place, `k` of the way, out in front of the body and not through it. */
  private reach(h: Hold, S: 1 | -1, k: number, to: THREE.Vector3): void {
    const out = Math.sin(Math.PI * k);
    h.at.lerp(to, k);
    h.at.x += 0.05 * S * out;
  }

  /** From beside the two of them, moving in a little. Gives the angle of the view. */
  camera(tall: boolean, position: THREE.Vector3, target: THREE.Vector3): number {
    const { t, at, yaw, side } = this;
    // A little behind whoever has come up, so that it is her face that is seen.
    const a = yaw + side * (tall ? 1.05 : 1.15);
    const near = APART[this.way];
    target.set(at.x + Math.sin(yaw) * near * 0.5, at.y + (tall ? 1.12 : 1.2), at.z + Math.cos(yaw) * near * 0.5);
    const back = (tall ? 4 : 3.1) - 0.13 * Math.min(t, 6);
    position.set(target.x + Math.sin(a) * back, at.y + 1.5, target.z + Math.cos(a) * back);
    position.y = Math.max(position.y, this.world.heightAt(position.x, position.z) + 0.5);
    return tall ? 54 : 38;
  }

  end(): void {
    if (!this.on) return;
    this.on = false;
    const { player } = this.state;
    if (player.gesture === 'meet') player.gesture = 'none';
    player.meet = undefined;
    player.eyes = null;
    if (this.other) {
      this.other.handsW = this.other.lean = this.other.nod = this.other.glad = 0;
      this.other.live = true;
    }
    this.other = null;
  }
}

/** With nobody else about, there is always Bosun. He comes to her, with the ball in his mouth if there is one to bring, and she gets down to him. */
export class Pat {
  on = false;
  private t = 0;
  private petted = 0;
  private stage: 'ball' | 'carry' | 'pet' = 'pet';
  private ball: THREE.Vector3 | null = null;
  private readonly at = new THREE.Vector3();
  private yaw = 0;
  private side: 1 | -1 = 1;
  private off: (() => void)[];

  constructor(
    ctx: Ctx,
    private state: GameState,
    private world: World,
    private life: Life,
  ) {
    this.off = [
      ctx.events.on('dog:pickup', () => {
        if (this.on && this.stage === 'ball') this.stage = 'carry';
      }),
      ctx.events.on('dog:drop', () => {
        if (!this.on || this.stage !== 'carry') return;
        const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
        const { at, ball } = this;
        ball!.set(at.x + s * 0.55 - c * 0.42, 0, at.z + c * 0.55 + s * 0.42);
        ball!.y = this.world.heightAt(ball!.x, ball!.z) + 0.045;
        this.pet();
      }),
    ];
  }

  get told(): boolean {
    return !this.on || this.petted > 1.6 || this.t > 6;
  }

  /** She is at `at` facing `yaw`. `ball` is moved as he brings it. */
  begin(at: THREE.Vector3, yaw: number, side: 1 | -1 = 1, ball: THREE.Vector3 | null = null): void {
    this.on = true;
    this.t = this.petted = 0;
    this.at.copy(at);
    this.at.y = this.world.heightAt(at.x, at.z);
    this.yaw = yaw;
    this.side = side;
    this.ball = ball;
    this.state.player.play = null;
    if (ball) {
      this.stage = 'ball';
      this.life.command({ do: 'fetch', ball, to: this.at });
    } else this.pet();
    this.update(0);
  }
  private pet(): void {
    this.stage = 'pet';
    this.life.command({ do: 'pet' });
  }

  update(dt: number): void {
    if (!this.on) return;
    this.t += dt;
    const { player, dog } = this.state;
    player.position.copy(this.at);
    player.velocity.set(0, 0, 0);
    player.yaw = this.yaw;
    if (this.stage === 'carry') this.life.dogMouth?.(this.ball!);
    const here = this.stage === 'pet' && dog.position.distanceTo(this.at) < 1.5;
    player.gesture = here ? 'pet' : 'none';
    if (here) this.petted += dt;
  }

  /** Low, and from in front of her. */
  camera(tall: boolean, position: THREE.Vector3, target: THREE.Vector3): number {
    const { at, yaw, side } = this;
    const a = yaw + side * 1.15;
    target.set(at.x + Math.sin(yaw) * 0.55, at.y + (tall ? 0.75 : 0.85), at.z + Math.cos(yaw) * 0.55);
    const back = tall ? 3.9 : 3.3;
    position.set(target.x + Math.sin(a) * back, at.y + 1.25, target.z + Math.cos(a) * back);
    position.y = Math.max(position.y, this.world.heightAt(position.x, position.z) + 0.5);
    return tall ? 52 : 40;
  }

  end(): void {
    if (!this.on) return;
    this.on = false;
    this.state.player.gesture = 'none';
    this.life.command({ do: 'follow' });
  }

  dispose(): void {
    for (const f of this.off) f();
  }
}
