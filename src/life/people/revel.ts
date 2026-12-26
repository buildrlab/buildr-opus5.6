/**
 * A crowd round a band, each at something else: keeping time in a way of their own for a while, then only with a foot,
 * or swaying, or with their head over to whoever is beside them for a word about it. It is all worked out from the
 * time, so that whoever is spoken to knows it as soon as the one who speaks.
 */
import * as THREE from 'three';
import { clamp, smooth, wrapAngle } from '../rig';
import { eyesOf } from '../player/eyes';
import type { Pulse } from './clap';
import type { AnyId } from '../../story/people';
import type { Islander } from './index';

type What = 'own' | 'foot' | 'sway' | 'word';
/** How long they stay at one thing, in seconds. */
const SPELL = 10.5;
const REACH = 2.7;

/** A number from 0 to 1 that is always the same for the same two. */
const pick = (n: number, k: number) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const what = (spell: number, n: number): What => {
  const k = pick(spell, n + 61);
  return k < 0.4 ? 'own' : k < 0.6 ? 'foot' : k < 0.77 ? 'sway' : 'word';
};

export class Revel {
  private readonly head = new THREE.Vector3();
  constructor(
    private readonly everybody: readonly Islander<any>[],
    /** Whether somebody is there for the music, and has nothing else to do. */
    private readonly free: (p: Islander<any>) => boolean,
  ) {}

  private clock(p: Islander<AnyId>, now: number): number {
    return now / SPELL + p.n * 0.413;
  }
  /** What they are at, and for how many seconds they have been. */
  at(p: Islander<AnyId>, now: number): { what: What; since: number } {
    const turn = this.clock(p, now);
    const spell = Math.floor(turn);
    return { what: what(spell, p.n), since: (turn - spell) * SPELL };
  }
  /** Whoever is nearest beside them, or nobody. */
  private beside(p: Islander<AnyId>): Islander<AnyId> | null {
    let best: Islander<AnyId> | null = null;
    let near = REACH;
    for (const q of this.everybody) {
      if (q === p || !q.body || !this.free(q)) continue;
      const [x, z] = [q.position.x - p.position.x, q.position.z - p.position.z];
      const d = Math.hypot(x, z);
      if (d >= near) continue;
      // Neither has to look over a shoulder for the other.
      const a = Math.atan2(x, z);
      if (Math.abs(wrapAngle(a - p.yaw)) < 1.75 && Math.abs(wrapAngle(a + Math.PI - q.yaw)) < 1.75) [best, near] = [q, d];
    }
    return best;
  }

  /** On top of the way they stand. `feet` is false for somebody whose feet are busy already. */
  pose(p: Islander<AnyId>, now: number, pulse: Pulse, feet = true): void {
    if (pulse.still) return;
    const b = p.body!;
    const W = b.want;
    const { what: at, since } = this.at(p, now);
    const { on } = pulse;
    if (feet && on > 0.05 && at !== 'own') {
      // Each has a foot of their own, and some only mark every second beat.
      const slow = pick(p.n, 5) < 0.4;
      const beat = slow ? pulse.at / 2 : pulse.at;
      const u = beat % 1;
      if (at === 'sway') {
        const s = Math.sin((pulse.at * Math.PI) / 2) * on * smooth(0, 1.5, since) * smooth(SPELL, SPELL - 1.5, since);
        W.hips.x += 0.032 * s;
        W.pelvis.z += 0.035 * s;
        W.spine.z -= 0.075 * s;
        W.tip += 0.07 * s;
      } else {
        b.kick(pick(p.n, 6) < 0.5 ? 1 : -1, 0.075 * on * smooth(0.05, 0.4, u) * smooth(0.97, 0.68, u));
        W.nod += 0.06 * on * Math.exp(-u * 6);
      }
      b.glad = Math.max(b.glad, 0.7);
    }
    if (at === 'word') {
      const q = this.beside(p);
      if (q && (q.now?.pose === 'bun' || this.at(q, now).what !== 'word')) this.leans(p, q, since, true, now);
      return;
    }
    this.hear(p, now);
  }
  /** Is anybody saying something to them? */
  hear(p: Islander<AnyId>, now: number): void {
    for (const q of this.everybody) {
      if (q === p || !q.body || !this.free(q)) continue;
      const his = this.at(q, now);
      if (his.what !== 'word' || q.now?.pose === 'bun' || this.beside(q) !== p) continue;
      this.leans(p, q, his.since - 0.35, false, now);
      return;
    }
  }

  /** Heads together: `says` for the one with something to say. Then whatever it was is funny, and they go back to the band. */
  private leans(p: Islander<AnyId>, q: Islander<AnyId>, t: number, says: boolean, now: number): void {
    const b = p.body!;
    const W = b.want;
    const long = 2.4 + 2 * pick(p.n + q.n, 7);
    const k = smooth(0.4, 1.3, t) * smooth(long + 2.6, long + 1.6, t);
    if (k <= 0) return;
    const a = clamp(wrapAngle(Math.atan2(q.position.x - p.position.x, q.position.z - p.position.z) - p.yaw), -1.5, 1.5);
    const side = Math.sign(a);
    // A bit of a turn on their feet, and the rest from the waist.
    p.goal.yaw += 0.35 * a * k;
    W.hips.x += 0.045 * side * k;
    W.spine.z -= 0.13 * side * k;
    W.chest.z -= 0.07 * side * k;
    W.spine.y += 0.12 * a * k;
    W.chest.y += (says ? 0.24 : 0.12) * a * k;
    const talking = t > 1.2 && t < long;
    // The one who listens keeps his eyes on the players for some of it, and gives an ear.
    if (says ? k > 0.3 && Math.sin(now * 1.1 + p.n) > -0.75 : t > 2 + pick(p.n, 8) && k > 0.5) {
      eyesOf(q.body!.folk.rig.get('head'), this.head);
      b.look = p.eyes.copy(this.head);
      b.close = true;
    } else if (!says) W.tip -= 0.1 * side * k;
    if (says && talking) {
      p.mum = 0.34 * Math.abs(Math.sin(now * 9.7) * Math.sin(now * 3.9 + p.n)) + 0.05;
      b.brow = 0.4 * Math.max(0, Math.sin(now * 2.3));
    }
    if (!says && talking) W.nod += 0.07 * Math.max(0, Math.sin(now * 5)) * smooth(0.2, 0.8, Math.sin(now * 0.9 + q.n));
    b.mirth = 0.65 * smooth(long, long + 0.25, t) * smooth(long + 1.7, long + 0.8, t);
    b.glad = Math.max(b.glad, 0.6 + 0.4 * k);
  }
}
